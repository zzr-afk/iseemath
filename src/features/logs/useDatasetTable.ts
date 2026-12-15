import { useEffect } from 'react';
import type { DatasetMeta } from '@/core/model/types';
import { useProjectStore } from '@/stores/projectStore';
import { useRuntimeStore } from '@/stores/runtimeStore';
import { ensureDatasetTable } from './datasetRuntime';
import { getCachedTable, tableBinding } from './tableCache';

/**
 * Never keep an unkeyed table copy in React state. Selection, replacement,
 * undo and project switches must hide the previous rows in the same render.
 */
export function useDatasetTable(meta?: DatasetMeta | null) {
  const projectId = useProjectStore(state => state.project.id);
  const id = meta?.id;
  const runtime = useRuntimeStore(state => id ? state.datasetRuntime[id] : undefined);
  const replacing = useRuntimeStore(state => !!id && state.replaceState?.datasetId === id);
  const key = meta && tableBinding(projectId, meta);
  useEffect(() => {
    if (id && !replacing) void ensureDatasetTable(id);
  }, [projectId, id, key, replacing]);

  const table = meta && !replacing ? getCachedTable(projectId, meta) ?? null : null;
  const loadError = meta && !key ? '数据源缺失，请重新导入或替换数据'
    : runtime?.integrityError ?? runtime?.error;
  const loading = !!meta && !table && !loadError;
  return { table, loading, loadError };
}
