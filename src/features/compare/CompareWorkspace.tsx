import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, InputNumber, Select, Table, Tag, message } from 'antd';
import type { Project, VariableNode } from '@/core/model/types';
import type { AggregateResult } from '@/core/logs/aggregate';
import { dependentOutputs, rangeAround, scanCsv, type ScanOptions, type ScanResult, type Sample } from '@/core/eval/scan';
import { useProjectStore } from '@/stores/projectStore';
import { formatNumber } from '@/utils/format';
import ChartPanel from '@/features/logs/ChartPanel';
import ParameterSlider, { type ChartRequest } from './ParameterSlider';
import styles from './compare.module.css';

const label = (v: VariableNode) => (v.label || v.name) + (v.unit ? ' · ' + v.unit : '');
const choices = (nodes: VariableNode[]) => nodes.map(n => ({label: label(n), value:n.id, search: label(n)+' '+n.name}));
const findOption = (q: string, o?: {search:string}) => !!o?.search.toLowerCase().includes(q.toLowerCase());
const signed = (x: number) => (x>0 ? '+' : '') + formatNumber(x);

interface Props {
  project: Project;
  request?: ChartRequest;
  edges: {source: string; target: string}[];
}

export default function CompareWorkspace({project, request, edges}: Props) {
  // An undo or project switch restores its own saved choices, not a stale local selection.
  return <ScanWorkspace key={JSON.stringify([project.id, project.scanPreset])}
    project={project} request={request} edges={edges}/>;
}

function ScanWorkspace({project, request, edges}: Props) {
  const readOnly = useProjectStore(s => s.readOnly);
  const runCommand = useProjectStore(s => s.runCommand);
  const vars = Object.values(project.nodes).filter((n): n is VariableNode => n.kind === 'variable');
  const inputs = vars.filter(n => n.variableKind === 'constant' && !n.observation && Number.isFinite(n.value));
  const formulas = vars.filter(n => n.variableKind === 'formula');
  const saved = project.scanPreset;
  const preset = saved && inputs.some(n => n.id === saved.input) &&
    saved.outputs.every(id => formulas.some(n => n.id === id)) &&
    new Set(saved.outputs).size === saved.outputs.length ? saved : undefined;
  const metrics = formulas.filter(n => n.role === 'output');
  function defaults(id: string): ScanOptions {
    if (preset && preset.input === id) return preset;
    const x = inputs.find(n => n.id === id)?.value ?? 0;
    const related = dependentOutputs(project, id, edges);
    return { input: id, ...rangeAround(x),
      outputs: related.length ? related : (metrics.length ? metrics : formulas).slice(0,2).map(n => n.id) };
  }
  const [initial] = useState(() => defaults(request?.input ?? preset?.input ?? inputs[0]?.id ?? ''));
  const [input, setInput] = useState(initial.input);
  const [outputs, setOutputs] = useState(initial.outputs);
  const [from, setFrom] = useState<number|null>(initial.from);
  const [to, setTo] = useState<number|null>(initial.to);
  const [step, setStep] = useState<number|null>(initial.step);
  function changeInput(id: string) {
    const next = defaults(id);
    setInput(id);
    setOutputs(next.outputs);
    setFrom(next.from);
    setTo(next.to);
    setStep(next.step);
  }
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [answer, setAnswer] = useState<{result?: ScanResult; error?:string; options:ScanOptions; project:Project}>();
  const options = useMemo(() => ({input, outputs, from:from??NaN, to:to??NaN, step:step??NaN}),
    [input,outputs,from,to,step]);
  useEffect(() => {
    if (!options.input) return;
    let worker: Worker | undefined;
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('../../workers/scan.worker.ts', import.meta.url), {type:'module'});
        worker.onmessage = ({data}) => setAnswer({...data, options, project});
        worker.onerror = () => setAnswer({error:'扫描任务失败，请刷新后重试', options, project});
        worker.postMessage({ project, options });
      } catch (err) { setAnswer({error: String(err), options, project}); }
    },180);
    return () => { clearTimeout(timer); worker?.terminate(); };
  },[options, project]);

  const [pick, setPick] = useState(() => ({project, options, x:request?.x}));
  const active = answer?.options === options && answer.project === project ? answer : undefined;
  const result = active?.result;
  const points = useMemo(() => result?.rows.map(row => row.x) ?? [], [result]);
  const x = pick.project === project && pick.options === options ? pick.x : undefined;
  const cursor = points.indexOf(x ?? result?.base.x ?? NaN);
  const selected = result?.rows[cursor] ?? result?.base;
  const choose = (next?: number) => setPick({project, options, x: next});
  const names = useMemo(() => outputs.map(id => {
    const node = project.nodes[id];
    return node?.kind === 'variable' ? label(node) : id;
  }), [outputs, project]);
  const node = project.nodes[input];
  const inputName = node?.name ?? input;
  const axis = node?.kind === 'variable' ? label(node) : inputName;
  const chart = useMemo<AggregateResult | undefined>(() => result && ({
    columns: [
      {id:'input', name:axis, type:'number'},
      ...names.map((name,j) => ({id:'metric:'+j,name,type:'number' as const})),
    ],
    rows: result.rows.map(r=>[r.x,...r.values]),
    totalRows: result.rows.length, filteredRows: result.rows.length, truncated:false,
  }), [result, axis, names]);
  const changes = useMemo(() => result?.rows.filter(row => row.crossings.length) ?? [], [result]);
  const rows = onlyChanges ? changes : result?.rows;
  const pageSize = 12;
  const [page, setPage] = useState(1);
  const selectedRow = selected ? rows?.indexOf(selected) ?? -1 : -1;
  useEffect(() => {
    setPage(selectedRow < 0 ? 1 : Math.floor(selectedRow / pageSize) + 1);
  }, [rows, selectedRow]);
  const difference = (row: Sample) => row.values[0]! - row.values[1]!;
  const firstHigher = result?.rows.find(row => difference(row) > 0);
  const units = outputs.slice(0,2).map(id => {
    const node = project.nodes[id];
    return node?.kind === 'variable' ? node.unit : undefined;
  });
  const mismatched = units[0] && units[1] && units[0] !== units[1];
  const compare = outputs.length >= 2 && !mismatched;
  function savePreset() {
    if (!result || readOnly) return;
    runCommand('保存扫描预设', draft => {
      draft.scanPreset = { ...options, outputs: [...outputs] };
      draft.updatedAt = Date.now();
    });
    message.success('已保存当前项目的扫描预设');
  }
  function download() {
    if (!result) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([scanCsv(project, options, result)],{type:'text/csv;charset=utf-8'}));
    a.download = 'iseemath-'+inputName+'.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),1000);
  }
  return <div className={styles.root}>
    <div className={styles.heading}>
      <h2>参数扫描</h2>
      <Button disabled={readOnly || !result} onClick={savePreset}>保存为预设</Button>
    </div>
    {saved && !preset && <Alert type="warning" message="预设引用的量已变化，当前使用默认选择。"/>}
    {!inputs.length || !formulas.length ? <Alert type="info" message="缺少输入常量或输出公式"/> :
    <>
      <div className={styles.options}>
        <label>扫描输入<Select showSearch filterOption={findOption} options={choices(inputs)} value={input} onChange={changeInput}/></label>
        <label>起点<InputNumber value={from} onChange={setFrom}/></label>
        <label>终点<InputNumber value={to} onChange={setTo}/></label>
        <label>步长<InputNumber value={step} onChange={setStep}/></label>
        <label>输出公式（最多 6 个）<Select mode="multiple" showSearch maxCount={6} filterOption={findOption}
          options={choices(formulas)} value={outputs} onChange={setOutputs}/></label>
      </div>
      {!active && <p>计算中…</p>}
      {active?.error && <Alert type="warning" showIcon message={active.error}/>}
      {result && chart && selected && <>
        <ParameterSlider project={project} input={input} points={points} x={selected.x} onChange={choose}/>
        <div className={styles.stats} aria-live="polite">
          {names.map((name,j) => {
            const y = selected.values[j]!;
            const delta = y - result.base.values[j]!;
            return <Tag key={outputs[j]}>{name}　<b>{formatNumber(y)}</b>
              {selected.x !== result.base.x && <span>　Δ {signed(delta)}</span>}</Tag>;
          })}
        </div>
        {mismatched && <p>前两个输出的单位不同，未计算差值。</p>}
        {compare && <div className={styles.stats} style={{marginTop: 12}}>
          <span>{names[0]} − {names[1]}</span>
          <Tag>当前差值 {signed(difference(selected))}</Tag>
          <Tag color="cyan">{firstHigher
            ? '前者首次超过后者的采样点　' + inputName + ' = ' + String(firstHigher.x) + '　差值 ' + signed(difference(firstHigher))
            : '当前采样点中前者未超过后者'}</Tag>
        </div>}
        <ChartPanel result={chart} chartType="line" exportName={'参数扫描-'+inputName}
          cursor={cursor} onPick={index => choose(points[index])}/>
        <div className={styles.heading}>
          <p>{inputName}　·　样本数 {result.rows.length}</p>
          <div className={styles.stats}>
            <Button onClick={()=>setOnlyChanges(!onlyChanges)}>{onlyChanges ? '显示全部' : '仅看过零点'} · {changes.length}</Button>
            <Button type="primary" onClick={download}>导出 CSV</Button>
          </div>
        </div>
        <Table<Sample> size="small" rowKey="x" scroll={{x:'max-content'}} pagination={{current:page,onChange:setPage,pageSize,showSizeChanger:false}}
          dataSource={rows}
          rowClassName={row => row === selected ? styles.selected! : ''}
          onRow={row => ({onClick: () => choose(row.x), style: {cursor:'pointer'}})}
          locale={{emptyText:'当前区间没有符号变化'}}
          columns={[
            {title: inputName, dataIndex:'x',render:(value:number)=>formatNumber(value)},
            ...names.map((title,j) => ({title: title + '（Δ 基准）',key:outputs[j],render:(_:unknown,row:Sample)=>
              <span>{formatNumber(row.values[j])}　<small>({signed(row.values[j]!-result.base.values[j]!)})</small></span>})),
            ...(compare ? [{title: '第 1 项 − 第 2 项', key:'difference',
              render:(_:unknown, row:Sample) => signed(difference(row))}] : []),
            {title:'过零区间', render:(_,row) => row.crossings.map(j =>
              <Tag color="gold" key={j}>{names[j]}　{formatNumber(result.rows[result.rows.indexOf(row)-1]?.x)} → {formatNumber(row.x)}</Tag>)},
          ]}/>
      </>}
    </>}
  </div>;
}
