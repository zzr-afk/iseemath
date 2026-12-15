import { useEffect, useMemo, useState } from 'react';
import { Alert, InputNumber, Select } from 'antd';
import type { Preview } from '@/core/review/review';
import type { ScanOptions, ScanResult } from '@/core/eval/scan';
import type { VariableNode } from '@/core/model/types';
import { buildDependencyGraph } from '@/core/graph/dependency';
import ChartPanel from '@/features/logs/ChartPanel';
import styles from './review.module.css';

interface Answer {
  preview: Preview;
  options: ScanOptions;
  before?: ScanResult;
  after?: ScanResult;
  error?: string;
}

function numericVariables(preview: Preview) {
  const variables = Object.values(preview.next.nodes).filter((n): n is VariableNode => n.kind === 'variable');
  const inputs = variables.filter(n => n.variableKind === 'constant' && !n.observation);
  const affected = new Set(preview.impacts.map(i => i.id));
  const outputs = variables.filter(n => n.variableKind === 'formula')
    .sort((a,b) => Number(affected.has(b.id)) - Number(affected.has(a.id)) ||
      Number(b.role === 'output') - Number(a.role === 'output'));
  const preset = preview.next.scanPreset;
  const output = outputs.find(n => preset?.outputs.includes(n.id) && affected.has(n.id)) ?? outputs[0];
  const changed = new Set(preview.changes.filter(c => c.field === 'value').map(c => c.nodeId));
  const graph = buildDependencyGraph(preview.next);
  const upstream = new Set(output ? [output.id] : []);
  for (const id of upstream) {
    for (const dep of graph.dependencies.get(id) ?? []) upstream.add(dep);
  }
  const input = inputs.find(n => n.id === preset?.input && upstream.has(n.id)) ??
    inputs.find(n => upstream.has(n.id) && !changed.has(n.id)) ?? inputs.find(n => upstream.has(n.id)) ?? inputs[0];
  const reference = outputs.find(n => n !== output && preset?.outputs.includes(n.id));
  return { inputs, outputs, input, output, reference, preset, changed };
}

export default function ReviewScan({ preview }: { preview: Preview }) {
  const { inputs, outputs, input, output, reference, preset, changed } = useMemo(() => numericVariables(preview), [preview]);
  const [x, setX] = useState(input?.id ?? '');
  const [y, setY] = useState(output?.id ?? '');
  const [ref, setRef] = useState<string | undefined>(reference?.id);
  const activePreset = preset?.input === x ? preset : undefined;
  const [from, setFrom] = useState<number | null>(activePreset?.from ?? 1);
  const [to, setTo] = useState<number | null>(activePreset?.to ?? Math.max(12, input?.value ?? 0));
  const [step, setStep] = useState<number | null>(activePreset?.step ?? 1);
  const [result, setResult] = useState<Answer>();
  const options = useMemo<ScanOptions>(() => ({
    input: x, outputs: ref ? [y, ref] : [y], from: from ?? NaN, to: to ?? NaN, step: step ?? NaN,
  }), [x, y, ref, from, to, step]);

  useEffect(() => {
    if (!x || !y) return;
    let worker: Worker | undefined;
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('./reviewScan.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => setResult({ ...data, options, preview });
        worker.onerror = () => setResult({ error: '无法运行扫描，请重新载入', preview, options });
        worker.postMessage({
          base: { ...preview.review.base, reviewHistory: undefined },
          next: { ...preview.next, reviewHistory: undefined }, options,
        });
      } catch (error) { setResult({ preview, options, error: String(error) }); }
    }, 220);
    return () => { clearTimeout(timer); worker?.terminate(); };
  }, [preview, options, x, y]);

  if (!inputs.length || !outputs.length) return <p>需至少一个可编辑输入和一条公式。</p>;
  const active = result?.preview === preview && result.options === options ? result : undefined;
  const { before, after } = active ?? {};
  const rows = before && after && before.rows.map((row, i) => [
    row.x, row.values[0]!, after.rows[i]!.values[0]!,
    ...(ref ? [row.values[1]!, after.rows[i]!.values[1]!] : []),
  ]);
  const up = rows?.filter(r => r[2]! > r[1]!).length ?? 0;
  const down = rows?.filter(r => r[2]! < r[1]!).length ?? 0;
  const firstHigher = (scan: ScanResult) => scan.rows.find(r => r.values[0]! > r.values[1]!)?.x ?? '无';
  const names = [preview.next.nodes[x]!.name, '当前', '试算', ...(ref ? ['当前参照', '试算参照'] : [])];
  const list = (nodes: VariableNode[]) => nodes.map(n => ({ label: n.name, value: n.id }));
  return (
    <div className={styles.scan}>
      <div className={styles.options}>
        <label>扫描输入<Select value={x} options={list(inputs)} showSearch optionFilterProp="label" onChange={setX} /></label>
        <label>比较的公式<Select value={y} options={list(outputs)} showSearch optionFilterProp="label"
          onChange={id => { setY(id); if (id === ref) setRef(undefined); }} /></label>
        <label>参照公式<Select value={ref} options={list(outputs.filter(n => n.id !== y))} showSearch
          optionFilterProp="label" allowClear placeholder="可选" onChange={setRef} /></label>
        <label>起点<InputNumber value={from} onChange={setFrom} /></label>
        <label>终点<InputNumber value={to} onChange={setTo} /></label>
        <label>步长<InputNumber value={step} onChange={setStep} /></label>
      </div>
      {changed.has(x) && <Alert type="warning" showIcon message="此项在提案中有改动。扫描时两版都使用同一采样值，会覆盖这一项的差异。" />}
      {!active && <p>正在重新计算两个版本…</p>}
      {active?.error && <Alert type="warning" showIcon message={active.error} />}
      {rows && before && after && <>
        <p>{rows.length} 个采样点　·　升高 {up}　相等 {rows.length - up - down}　降低 {down}</p>
        {ref && <p>首次超过各自参照的采样值　当前 {firstHigher(before)}　→　试算 {firstHigher(after)}</p>}
        <ChartPanel chartType="line" exportName="双版本扫描" result={{
          columns: names.map((name, i) => ({ id: i ? 'metric:' + i : 'x', name, type: 'number' })),
          rows, totalRows: rows.length, filteredRows: rows.length, truncated: false,
        }} />
      </>}
    </div>
  );
}
