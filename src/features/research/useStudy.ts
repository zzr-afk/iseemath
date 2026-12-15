import { useEffect, useState } from 'react';
import type { ColumnarTable } from '@/core/logs/parse';
import type { DatasetMeta } from '@/core/model/types';
import { analyzePair, type PairColumns, type SampleStats } from '@/core/research/association';
import { useDatasetTable } from '@/features/logs/useDatasetTable';

interface Question {
  meta?: DatasetMeta;
  builtin?: ColumnarTable;
  columns: PairColumns;
}
interface Answer {
  stats?: SampleStats;
  error?: string;
}

/** Revoke stale results on every data, column or project switch. */
export function useStudy(question: Question | null): Answer {
  const source = useDatasetTable(question?.meta);
  const table = question?.builtin ?? source.table;
  const [reply, setReply] = useState<{ question: Question; table: ColumnarTable; answer: Answer }>();
  useEffect(() => {
    if (!question || !table) { setReply(undefined); return; }
    const { columns } = question;
    let worker: Worker | undefined;
    function finish(answer: Answer) {
      worker?.terminate();
      if (question && table) setReply({ question, table, answer });
    }
    try {
      if (table.rowCount < 50000 || typeof Worker === 'undefined') {
        setReply({ question, table, answer: { stats: analyzePair(table, columns) } });
        return;
      }
      worker = new Worker(new URL('./association.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<Answer>) => finish(event.data);
      worker.onerror = () => finish({ error: '后台统计失败，请重试。' });
      // Clone only the participating columns, never the full set of log fields.
      const names = new Set([columns.xColumnId, columns.yColumnId, columns.divisorColumnId]);
      const selected = table.columns.flatMap((c,i) => names.has(c.id) ? [i] : []);
      worker.postMessage({
        table: {
          ...table, header: [], columns: selected.map(i => table.columns[i]), vectors: selected.map(i => table.vectors[i]),
        },
        columns,
      });
    } catch (err) {
      finish({ error: err instanceof Error ? err.message : String(err) });
    }
    return () => { worker?.terminate(); };
  }, [question, table]);
  if (question && !question.meta && !question.builtin) return { error: '数据源不可用，请选择其他数据集。' };
  if (source.loadError) return { error: source.loadError };
  return question && reply?.question === question && reply.table === table ? reply.answer : {};
}
