import { useEffect, useMemo, useRef, useState } from 'react';
import { aggregateTable, type AggregateOptions, type AggregateResult } from '@/core/logs/aggregate';
import type { ColumnarTable } from '@/core/logs/parse';

interface Response { result?: AggregateResult; error?: string; pending?: boolean }

export function useAggregation(table: ColumnarTable | null, options: AggregateOptions | null): Response {
  const largeTable = options && table && table.rowCount >= 50000 && typeof Worker !== 'undefined' ? table : null;
  const worker = useRef<Worker | null>(null);
  const sequence = useRef(0);
  const [answer, setAnswer] = useState<{ options: AggregateOptions; response: Response }>();
  useEffect(() => {
    if (!largeTable) return;
    const client = new Worker(new URL('../../workers/aggregate.worker.ts', import.meta.url), {type:'module'});
    worker.current = client;
    // Keep buffers in the UI table for previews. Clone only on dataset changes.
    client.postMessage({table: largeTable});
    return () => { client.terminate(); worker.current = null; };
  }, [largeTable]);

  useEffect(() => {
    const client = worker.current;
    if (!client || !options) return;
    const id = ++sequence.current;
    client.onmessage = ({data}) => { if (data.id === id) setAnswer({ options, response: data }); };
    client.onerror = () => setAnswer({ options, response: {error: '后台聚合失败，请重新载入数据集'} });
    const timer = setTimeout(() => client.postMessage({id, options}), 100);
    return () => { clearTimeout(timer); client.onmessage = null; client.onerror = null; };
  }, [largeTable, options]);

  return useMemo(() => {
    if (!table || !options) return {};
    if (largeTable) return answer?.options === options ? answer.response : {pending: true};
    try { return {result: aggregateTable(table, options)}; }
    catch (error) { return {error: String(error)}; }
  }, [table, options, largeTable, answer]);
}
