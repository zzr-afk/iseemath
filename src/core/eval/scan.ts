import type { Project } from '@/core/model/types';
import { evaluateProject } from './projectEval';

export interface ScanOptions {
  input: string;
  outputs: string[];
  from: number;
  to: number;
  step: number;
}

export interface Sample {
  x: number;
  values: number[];
  crossings: number[];
}

export interface ScanResult {
  base: Sample;
  rows: Sample[];
}

export function scanProject(project: Project, options: ScanOptions): ScanResult {
  const { input, outputs, from, to, step } = options;
  const node = project.nodes[input];
  if (node?.kind !== 'variable' || node.variableKind !== 'constant') throw Error('请选择输入常量');
  if (!outputs.length || outputs.length > 6) throw Error('请选择 1 至 6 个输出公式');
  if (![from, to, step].every(Number.isFinite) || step <= 0 || to < from) {
    throw Error('起点不能大于终点，步长须为正数');
  }
  const intervals = (to - from) / step;
  const count = Math.floor(intervals + 8 * Number.EPSILON * Math.max(1, intervals)) + 1;
  if (count > 501 || from + step === from) throw Error('最多 501 个采样点，请增大步长');
  // Only replace one input in a private node map. Never patch the editor or undo history.
  const source = node;
  const scratch = { ...project, nodes: { ...project.nodes } };
  function sample(x: number): Sample {
    scratch.nodes[input] = { ...source, value: x };
    const r = evaluateProject(scratch);
    const values = outputs.map(id => {
      const output = project.nodes[id];
      const y = r.values[id];
      if (output?.kind !== 'variable' || output.variableKind !== 'formula') throw Error('输出公式已失效');
      if (y === undefined || !Number.isFinite(y)) {
        throw Error(source.name + '=' + x + ' 时，' + output.name + ' 无法求值。' + (r.errors[id] ?? ''));
      }
      return y;
    });
    return {x, values, crossings: []};
  }
  const base = sample(node.value ?? 0);
  const rows: Sample[] = [];
  for (let i = 0; i < count; i++) {
    const x = i === 0 ? from : Number((from + i * step).toPrecision(15));
    const prev = rows.at(-1);
    if (prev && x <= prev.x) throw Error('数字精度不足，请增大步长');
    const row = sample(x);
    row.values.forEach((value, j) => {
      if (prev && Math.sign(value) !== Math.sign(prev.values[j]!)) row.crossings.push(j);
    });
    rows.push(row);
  }
  return {base, rows};
}

export function scanCsv(project: Project, options: ScanOptions, result: ScanResult) {
  const names = options.outputs.map(id => project.nodes[id]!.name);
  const header = ['类型',project.nodes[options.input]!.name,...names.flatMap(n => [n, n+'相对基准差值']), '过零指标'];
  const lines = [header, ...[result.base,...result.rows].map((row,i) => [
    i ? '采样' : '基准', row.x, ...row.values.flatMap((v,j) => [v, v-result.base.values[j]!]),
    row.crossings.map(j => names[j]).join('、'),
  ])];
  // Prevent labels imported from external projects from becoming spreadsheet formulas.
  return '\ufeff' + lines.map(line => line.map(value => {
    const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value);
    return '"' + safe.replaceAll('"','""') + '"';
  }).join(',')).join('\r\n');
}
