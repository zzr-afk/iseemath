import type { Project } from '@/core/model/types';
import { prepareEvaluation } from './projectEval';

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

export type ScanRange = Pick<ScanOptions, 'from' | 'to' | 'step'>;

// Both the live slider and the worker must visit exactly the same samples.
export function scanPoints({from, to, step}: ScanRange): number[] {
  if (![from, to, step].every(Number.isFinite) || step <= 0 || to < from) {
    throw Error('起点不能大于终点，步长须为正数');
  }
  const intervals = (to - from) / step;
  const count = Math.floor(intervals + 8 * Number.EPSILON * Math.max(1, intervals)) + 1;
  if (count > 501 || from + step === from) throw Error('最多 501 个采样点，请增大步长');
  const points: number[] = [];
  for (let i = 0; i < count; i++) {
    const raw = from + i * step;
    const rounded = Number(raw.toPrecision(15));
    const x = i === 0 ? from : Number.isFinite(rounded) ? rounded : raw;
    if (!Number.isFinite(x) || (i && x <= points[i-1]!)) throw Error('数字精度不足，请增大步长');
    points.push(x);
  }
  return points;
}

export function rangeAround(value: number): ScanRange {
  if (value === 0) return { from: -10, to: 10, step: 1 };
  const size = Math.abs(value);
  // Retain whole units for small integers. Keep fractional and large inputs usable.
  const exponent = Math.max(Number.isInteger(value) && size > 1 ? 0 : -323, Math.ceil(Math.log10(size) - Math.log10(200)));
  const step = 10 ** exponent;
  // Anchor the grid on the starting value, even when it is not a multiple of the step.
  const ticks = Math.max(1, Math.ceil(Number((size / step).toPrecision(14))));
  const near = Number((size - (ticks - 1) * step).toPrecision(14));
  const end = Number((size + ticks * step).toPrecision(15));
  const far = Number.isFinite(end) ? end : size;
  return value < 0 ? { from: -far, to: -near, step } : { from: near, to: far, step };
}

export function dependentOutputs(project: Project, input: string, edges: {source: string; target: string}[]) {
  const children = new Map<string, string[]>();
  for (const {source, target} of edges) {
    const list = children.get(source) ?? [];
    list.push(target);
    children.set(source, list);
  }
  const seen = new Set([input]);
  const direct: string[] = [], metrics: string[] = [];
  for (const from of seen) {
    for (const id of children.get(from) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      const n = project.nodes[id];
      if (n?.kind !== 'variable' || n.variableKind !== 'formula') continue;
      if (n.role === 'output') metrics.push(id);
      else if (from === input) direct.push(id);
    }
  }
  return [...metrics, ...direct].slice(0, 2);
}

export function scanProject(project: Project, options: ScanOptions): ScanResult {
  const { input, outputs } = options;
  const node = project.nodes[input];
  if (node?.kind !== 'variable' || node.variableKind !== 'constant' || node.observation || !Number.isFinite(node.value)) throw Error('请选择输入常量');
  if (!outputs.length || outputs.length > 6) throw Error('请选择 1 至 6 个输出公式');
  const points = scanPoints(options);
  const source = node;
  const compiled = prepareEvaluation(project);
  function sample(x: number): Sample {
    const r = compiled.run({id: input, value: x});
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
  const base = sample(node.value!);
  const rows: Sample[] = [];
  for (const x of points) {
    const prev = rows.at(-1);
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
