import type { ColumnarTable } from '@/core/logs/parse';
import type { DatasetMeta } from '@/core/model/types';

/** Parse settings can change before the next rebuild updates the dataset hash. */
export function parseSettingsKey(meta: DatasetMeta): string {
  return JSON.stringify([
    meta.format, meta.encoding, meta.delimiter, meta.hasHeader ?? true,
    meta.timeZone, meta.dateFormat, meta.inferredColumns,
  ]);
}

/** Exports retain dataset IDs and content hashes but never transfer local blobs. */
export function tableBinding(projectId: string, meta: DatasetMeta): string | null {
  if (meta.dataUnavailable || !meta.blobKey) return null;
  return JSON.stringify([
    projectId, meta.id, meta.blobKey, meta.datasetHash, parseSettingsKey(meta),
  ]);
}

const cache = new Map<string, { binding: string; table: ColumnarTable }>();

export function cacheTable(projectId: string, meta: DatasetMeta, table: ColumnarTable): void {
  const binding = tableBinding(projectId, meta);
  if (binding) cache.set(meta.id, { binding, table });
}

export function getCachedTable(projectId: string, meta: DatasetMeta): ColumnarTable | undefined {
  const entry = cache.get(meta.id);
  return entry && entry.binding === tableBinding(projectId, meta) ? entry.table : undefined;
}

export function dropTableCache(datasetId?: string): void {
  if (datasetId !== undefined) cache.delete(datasetId);
  else cache.clear();
}
