import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject } from '@/core/model/factories';
import { importDataset } from '@/core/logs/importDataset';
import { useProjectStore } from '@/stores/projectStore';
import { useRuntimeStore } from '@/stores/runtimeStore';
import { getBlobBytes } from '@/platform/storage/idbBlob';
import { cacheTable, getCachedTable } from './tableCache';
import { ensureDatasetTable, resetDatasetRuntime } from './datasetRuntime';

vi.mock('@/platform/storage/idbBlob', () => ({ getBlobBytes: vi.fn() }));

const bytes = new TextEncoder().encode('value\n1\n2\n');
const { meta, table } = importDataset({
  datasetId: 'shared', name: 'test', fileName: 'test.csv',
  bytes, blobKey: 'alpha:one',
});

describe('dataset binding isolation', () => {
  beforeEach(() => {
    resetDatasetRuntime();
    vi.mocked(getBlobBytes).mockReset();
  });

  it('matches the owning project, binding and parse settings, not just ID and hash', () => {
    cacheTable('alpha', meta, table);
    expect(getCachedTable('alpha', meta)).toBe(table);
    expect(getCachedTable('beta', meta)).toBeUndefined();
    for (const change of [
      { dataUnavailable: true }, { blobKey: undefined }, { blobKey: 'alpha:two' },
      { datasetHash: 'other' }, { hasHeader: false }, { timeZone: 'Asia/Tokyo' },
    ]) expect(getCachedTable('alpha', { ...meta, ...change })).toBeUndefined();
  });

  it('cannot use rows from another project after a JSON round trip', async () => {
    cacheTable('alpha', meta, table);
    const project = { ...createEmptyProject(), id: 'beta',
      datasets: [{ ...meta, blobKey: undefined, dataUnavailable: true }] };
    useProjectStore.getState().loadProject(project);
    expect(await ensureDatasetTable(meta.id)).toBeNull();
    expect(getBlobBytes).not.toHaveBeenCalled();
    expect(useRuntimeStore.getState().datasetRuntime[meta.id]?.rowsLoaded).toBe(false);
  });

  it('ignores a late read after project switch even with identical metadata', async () => {
    const alpha = { ...createEmptyProject(), id: 'alpha', datasets: [meta] };
    useProjectStore.getState().loadProject(alpha);
    vi.mocked(getBlobBytes).mockResolvedValueOnce(bytes);
    const pending = ensureDatasetTable(meta.id);
    useProjectStore.getState().loadProject({ ...alpha, id: 'beta' });
    resetDatasetRuntime();
    expect(await pending).toBeNull();
    expect(useRuntimeStore.getState().datasetRuntime).toEqual({});
    expect(getCachedTable('beta', meta)).toBeUndefined();
  });

  it('does not reuse an outdated read after undoing replacement with the same hash', async () => {
    const alpha = { ...createEmptyProject(), id: 'alpha', datasets: [meta] };
    useProjectStore.getState().loadProject(alpha);
    vi.mocked(getBlobBytes).mockResolvedValueOnce(null).mockResolvedValueOnce(bytes);
    const old = ensureDatasetTable(meta.id);
    useProjectStore.getState().loadProject({
      ...alpha, datasets: [{ ...meta, blobKey: 'alpha:new' }],
    });
    const next = ensureDatasetTable(meta.id);
    expect(await old).toBeNull();
    expect((await next)?.rowCount).toBe(2);
    expect(getBlobBytes).toHaveBeenCalledTimes(2);
    expect(useRuntimeStore.getState().datasetRuntime[meta.id]?.rebuildState).toBe('idle');
  });
});
