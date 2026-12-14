import { aggregateTable, type AggregateOptions } from '@/core/logs/aggregate';
import type { ColumnarTable } from '@/core/logs/parse';

let table: ColumnarTable | undefined;
self.onmessage = ({ data }: MessageEvent<{table?: ColumnarTable; options?: AggregateOptions; id: number}>) => {
  if (data.table) table = data.table;
  if (!data.options || !table) return;
  try {
    self.postMessage({ id: data.id, result: aggregateTable(table, data.options) });
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) });
  }
};
