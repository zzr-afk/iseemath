import type { DatasetMeta } from '@/core/model/types';
import type { ColumnTypeOverride, ColumnarTable } from '@/core/logs/parse';
import { importDataset, type ImportDatasetOptions } from '@/core/logs/importDataset';
import { replaceDatasetMeta } from '@/core/model/commands';
import { revalidateCollectionFields } from '@/core/model/collection';
import { parseInWorker, WORKER_PARSE_THRESHOLD } from './logImportClient';
import { revalidateAnalysisViews } from '@/core/model/analysisViews';
import { getBlobBytes } from '@/platform/storage/idbBlob';
import { useProjectStore } from '@/stores/projectStore';
import { useRuntimeStore, type DatasetRuntime } from '@/stores/runtimeStore';
import { cacheTable, dropTableCache, getCachedTable, tableBinding } from './tableCache';

function findMeta(datasetId: string): DatasetMeta | undefined {
  return useProjectStore.getState().project.datasets.find((dataset) => dataset.id === datasetId);
}

function fileNameFor(meta: DatasetMeta): string {
  return `${meta.name}.${meta.format === 'jsonl' ? 'jsonl' : 'csv'}`;
}

/** Stored column types are authoritative so rebuilds reproduce the same schema. */
function typeOverrides(meta: DatasetMeta): ColumnTypeOverride {
  const types: ColumnTypeOverride = {};
  for (const column of meta.columns) types[column.sourceIndex] = column.type;
  return types;
}

function markRuntime(datasetId: string, update: Partial<DatasetRuntime>): void {
  const current = useRuntimeStore.getState().datasetRuntime[datasetId] ?? {
    blobPresent: false,
    rowsLoaded: false,
    rebuildState: 'pending' as const,
  };
  useRuntimeStore.getState().setDatasetRuntime(datasetId, { ...current, ...update });
}

const rebuilds = new Map<string, Promise<ColumnarTable | null>>();

/** Bumped when parse settings change so in-flight rebuilds become stale. */
const rebuildEpochs = new Map<string, number>();

export function invalidateDatasetRebuild(datasetId: string): void {
  rebuildEpochs.set(datasetId, (rebuildEpochs.get(datasetId) ?? 0) + 1);
}

/** Clear project-scoped UI state and invalidate callbacks even on A → B → A. */
let generation = 0;
export function resetDatasetRuntime(): void {
  generation++;
  rebuilds.clear();
  rebuildEpochs.clear();
  dropTableCache();
  useRuntimeStore.setState({ datasetRuntime: {}, replaceState: undefined });
}

/** Only a bound local source can supply data to a preview, analysis or table. */
export function ensureDatasetTable(datasetId: string): Promise<ColumnarTable | null> {
  const projectId = useProjectStore.getState().project.id;
  const meta = findMeta(datasetId);
  if (!meta) return Promise.resolve(null);
  if (useRuntimeStore.getState().replaceState?.datasetId === datasetId) return Promise.resolve(null);

  const binding = tableBinding(projectId, meta);
  if (!binding || !meta.blobKey) {
    markRuntime(datasetId, {
      blobPresent: false, rowsLoaded: false, loadedDatasetHash: undefined,
      rebuildState: 'error', error: '数据源缺失，请重新导入或替换数据',
    });
    return Promise.resolve(null);
  }
  const cached = getCachedTable(projectId, meta);
  if (cached) {
    const state = useRuntimeStore.getState();
    const flags = state.datasetRuntime[datasetId];
    if (flags?.rebuildState !== 'idle' || flags.loadedDatasetHash !== meta.datasetHash) {
      state.setDatasetRuntime(datasetId, {
        blobPresent: true, rowsLoaded: true, loadedDatasetHash: meta.datasetHash, rebuildState: 'idle',
      });
    }
    return Promise.resolve(cached);
  }

  const currentGeneration = generation;
  const epoch = rebuildEpochs.get(datasetId) ?? 0;
  const key = JSON.stringify([binding, epoch, generation]);
  const running = rebuilds.get(key);
  if (running) return running;

  // Guard every await boundary, including failed reads and parser exceptions.
  function current(): boolean {
    const latest = findMeta(datasetId);
    return !!latest && currentGeneration === generation &&
      (rebuildEpochs.get(datasetId) ?? 0) === epoch &&
      useRuntimeStore.getState().replaceState?.datasetId !== datasetId &&
      tableBinding(useProjectStore.getState().project.id, latest) === binding;
  }
  const task = rebuildDatasetTable(projectId, meta, meta.blobKey, current);
  rebuilds.set(key, task);
  const clear = () => {
    if (rebuilds.get(key) === task) rebuilds.delete(key);
  };
  void task.then(clear, clear);
  return task;
}

async function rebuildDatasetTable(
  projectId: string, meta: DatasetMeta, blobKey: string, current: () => boolean,
): Promise<ColumnarTable | null> {
  const datasetId = meta.id;
  markRuntime(datasetId, {
    blobPresent: true,
    rowsLoaded: false,
    rebuildState: 'rebuilding',
    error: undefined,
    integrityError: undefined,
  });

  try {
    const bytes = await getBlobBytes(blobKey);
    if (!current()) return null;
    if (!bytes) {
      markRuntime(datasetId, {
        blobPresent: false,
        rowsLoaded: false,
        rebuildState: 'error',
        error: '原始文件中不存在或已损坏',
      });
      return null;
    }

    const options: ImportDatasetOptions = {
      datasetId: meta.id,
      name: meta.name,
      fileName: fileNameFor(meta),
      bytes,
      blobKey: meta.blobKey,
      encoding: (meta.encoding as 'utf-8' | 'gb18030' | 'utf-16le' | undefined) ?? 'auto',
      delimiter: meta.delimiter,
      hasHeader: meta.hasHeader ?? true,
      types: typeOverrides(meta),
      timeZone: meta.timeZone,
      dateFormat: meta.dateFormat,
      createdAt: meta.createdAt,
    };

    // Large rebuilds run off the main thread so the canvas and UI stay usable.
    const result =
      typeof Worker !== 'undefined' && bytes.byteLength > WORKER_PARSE_THRESHOLD
        ? await parseInWorker(options)
        : importDataset(options);

    const latest = findMeta(datasetId);
    if (!latest || !current()) return null;

    if (result.meta.rawBytesHash !== meta.rawBytesHash) {
      markRuntime(datasetId, {
        blobPresent: true,
        rowsLoaded: false,
        rebuildState: 'error',
        integrityError: '原始文件内容与元数据不一致',
      });
      return null;
    }

    // Same bytes, same parser, same parse params but a different output digest:
    // the parser is non-deterministic or the stored output drifted. A settings
    // change or parser upgrade legitimately changes the digest, so skip those.
    const runtimeBefore = useRuntimeStore.getState().datasetRuntime[datasetId];
    const drift =
      Boolean(runtimeBefore && !runtimeBefore.expectOutputChange) &&
      latest.datasetHash !== result.meta.datasetHash &&
      latest.parserVersion === result.meta.parserVersion &&
      latest.rawBytesHash === result.meta.rawBytesHash &&
      latest.parseParamsHash === result.meta.parseParamsHash &&
      latest.outputDigest !== result.meta.outputDigest;

    let nextMeta = latest;
    if (result.meta.datasetHash !== latest.datasetHash) {
      if (useProjectStore.getState().readOnly) {
        throw Error('数据重新解析后发生变化，请在可编辑的标签页重建');
      }
      nextMeta = {
        ...latest,
        columns: result.meta.columns,
        rowCount: result.meta.rowCount,
        parserVersion: result.meta.parserVersion,
        outputDigest: result.meta.outputDigest,
        datasetHash: result.meta.datasetHash,
        parseParamsHash: result.meta.parseParamsHash,
        contentHash: result.meta.contentHash,
        hasHeader: result.meta.hasHeader,
        encoding: result.meta.encoding,
        delimiter: result.meta.delimiter,
        dataUnavailable: undefined,
      };
      useProjectStore.getState().runCommand(
        '重建数据集',
        (draft) => {
          replaceDatasetMeta(draft, nextMeta);
          revalidateCollectionFields(draft, datasetId);
          revalidateAnalysisViews(draft, datasetId);
        },
        { system: true, datasetIds: [datasetId] },
      );
    }

    cacheTable(projectId, nextMeta, result.table);
    markRuntime(datasetId, {
      blobPresent: true,
      rowsLoaded: true,
      loadedDatasetHash: nextMeta.datasetHash,
      rebuildState: 'idle',
      error: undefined,
      integrityError: undefined,
      progress: 1,
      expectOutputChange: undefined,
      driftWarning: drift
        ? '重新解析的输出与上次不一致：解析器行为可能已变化或数据被外部改动，已采用新结果。'
        : undefined,
    });
    return result.table;
  } catch (error) {
    // A failed rebuild of the outgoing source must not stomp the replacement's
    // runtime state.
    if (!current()) return null;
    markRuntime(datasetId, {
      blobPresent: true,
      rowsLoaded: false,
      rebuildState: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
