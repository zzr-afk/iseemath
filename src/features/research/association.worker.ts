import type { ColumnarTable } from '@/core/logs/parse';
import { analyzePair, type PairColumns } from '@/core/research/association';

self.onmessage = ({ data }: MessageEvent<{table: ColumnarTable; columns: PairColumns}>) => {
  try {
    self.postMessage({ stats: analyzePair(data.table, data.columns) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
