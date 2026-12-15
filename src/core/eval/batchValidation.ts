import { evaluateCollectionColumns } from './batch';
import { evaluateProject } from './projectEval';
import { sliceTable, type ColumnarTable } from '@/core/logs/parse';
import type { CollectionNode, Project } from '@/core/model/types';

export interface FieldValidation {
  id: string;
  valid: number;
  empty: number;
  bad: number;
  failures: number;
  blocked?: string;
  first?: { row: number; reason: string };
}

export interface BatchValidation {
  rows: number;
  errorRows: number;
  fields: FieldValidation[];
}

export type ValidationRequest =
  | { project: Project; nodeId: string }
  | { table: ColumnarTable };

export type ValidationResponse = { report: BatchValidation } | { error: string };

/**
 * A validation job keeps only the scalar results and cumulative counters.
 * Chunks follow input order, so the first failure is a stable data row number.
 */
export function createValidationJob(project: Project, node: CollectionNode) {
  const global = evaluateProject(project);
  const fields: FieldValidation[] = node.fields.map(field => ({
    id: field.id, valid: 0, empty: 0, bad: 0, failures: 0,
  }));
  const report: BatchValidation = { rows: 0, errorRows: 0, fields };
  return (table: ColumnarTable): BatchValidation => {
    const result = evaluateCollectionColumns(project, node, table, global);
    const errors = new Uint8Array(table.rowCount);
    fields.forEach((stats, index) => {
      const field = node.fields[index]!;
      const data = result.fields[stats.id]!;
      const blocked = result.fieldErrors[stats.id];
      if (blocked) {
        stats.blocked = blocked;
        return;
      }
      stats.empty += data.nullRows;
      stats.bad += data.badRows;
      stats.failures += data.errorRows;
      stats.valid += table.rowCount - data.nullRows - data.badRows - data.errorRows;
      if (!data.nullRows && !data.badRows && !data.errorRows) return;
      const source = field.role === 'input'
        ? table.vectors[table.columns.findIndex(c => c.id === field.sourceColumnId)]
        : undefined;
      for (let row = 0; row < table.rowCount; row++) {
        if (data.valid[row] === 1) continue;
        errors[row] = 1;
        if (!stats.first) {
          const bad = source && 'bad' in source && source.bad?.[row];
          stats.first = {
            row: report.rows + row + 1,
            reason: data.firstError?.message ?? (bad ? '无法解析的输入' : '空值'),
          };
        }
      }
    });
    report.rows += table.rowCount;
    report.errorRows += errors.reduce((sum, item) => sum + item, 0);
    return report;
  };
}

/** Avoid transferring unrelated columns or materializing an entire derived table. */
export function validationChunks(node: CollectionNode, table: ColumnarTable) {
  const ids = new Set(node.fields.map(field => field.sourceColumnId));
  const selected = table.columns.flatMap((col, i) => ids.has(col.id) ? [i] : []);
  const inputs = {
    ...table,
    columns: selected.map(i => table.columns[i]!),
    vectors: selected.map(i => table.vectors[i]!),
    header: selected.map(i => table.header[i]!),
  };
  const size = Math.min(16384, Math.floor(262144 / Math.max(1, node.fields.length)));
  return (start: number) => sliceTable(inputs, size, start);
}
