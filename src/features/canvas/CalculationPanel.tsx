import { useMemo, type ReactNode } from 'react';
import { Button, Tooltip } from 'antd';
import { ArrowRightOutlined, NodeIndexOutlined } from '@ant-design/icons';
import type { Project, VariableNode } from '@/core/model/types';
import type { ProjectEvaluation } from '@/core/eval/projectEval';
import { explainCalculation } from '@/core/eval/explain';
import { evidenceWarning } from '@/core/model/health';
import { formatNumber } from '@/utils/format';
import { useUiStore } from '@/stores/uiStore';
import styles from './CalculationPanel.module.css';

type Props = {project: Project; evaluation: ProjectEvaluation; reference?: ProjectEvaluation['values']; slider?: ReactNode};

export function quantityKind(n: VariableNode) {
  if (n.observation) return '观测';
  return {constant:'输入',formula:'派生',curve:'曲线',table:'查表'}[n.variableKind];
}

export default function CalculationPanel({project, evaluation, reference, slider}: Props) {
  const {selectedNodeIds: selected, selectedBundleId, selectNodes, focusRelation, setActiveTab, focusResearch} = useUiStore();
  const variables = Object.values(project.nodes).filter((n): n is VariableNode => n.kind === 'variable');
  const fallback = variables.find(n => n.role === 'output' && !n.observation) ?? variables.at(-1);
  const node = selected.length ? project.nodes[selected[0]!] : fallback;
  const calc = node?.kind === 'variable' && node.variableKind === 'formula' ? node.id : null;
  const trace = useMemo(() => calc ? explainCalculation(project, calc) : null, [project, calc]);
  if (selectedBundleId || selected.length > 1 || (selected.length && node?.kind !== 'variable')) return null;
  if (!node || node.kind !== 'variable') return <div className={styles.body}>新建一个输入量，或在「关联研究」中导入观测量。</div>;
  const v = evaluation.values[node.id];
  const obs = node.observation;
  const warning = obs && evidenceWarning(project, obs);
  const upstream = evaluation.dependencyEdges.filter(e => e.target === node.id).map(e => e.source);
  const downstream = evaluation.dependencyEdges.filter(e => e.source === node.id).map(e => e.target);
  const adjacent = project.relations.filter(r => r.source === node.id || r.target === node.id);
  const select = (id: string) => selectNodes([id]);
  const values = (ids: string[], label: string, showRead = false) => ids.length ? <section>
    <h4>{label} · {ids.length}</h4>
    {ids.map(id => <button className={styles.row} key={id} onClick={() => select(id)}>
      <span>{project.nodes[id]?.label}</span>
      {showRead && !trace?.reads.has(id) && !evaluation.errors[node.id] ? <small>分支未读取</small>
        : <strong>{formatNumber(evaluation.values[id])}</strong>}
    </button>)}
  </section> : null;
  return <div className={styles.body}>
    <div className={styles.info}><span>{selected.length ? '当前选择' : '关注指标'} · {quantityKind(node)}</span>
      <Tooltip title="定位局域关系"><Button size="small" icon={<NodeIndexOutlined/>} type="text"
        onClick={() => { select(node.id); setActiveTab('data'); }}>局域图</Button></Tooltip>
    </div>
    <h3>{node.label}</h3>
    <div className={styles.total}>
      {reference && reference[node.id] !== v && <small>{formatNumber(reference[node.id])} → </small>}
      <strong>{formatNumber(v,node.precision)}</strong> {node.unit}
    </div>
    {slider}
    {evaluation.errors[node.id] && <p className={styles.warning}>{evaluation.errors[node.id]}</p>}
    {node.description && <p>{node.description}</p>}
    {node.formula && <div className={styles.formula}>{node.formula}</div>}
    {obs && <section>
      <h4>观测快照 · {({avg:'均值',median:'中位数',p90:'P90',min:'最小',max:'最大',sum:'合计'})[obs.metric]}</h4>
      <p>{obs.datasetName ?? obs.datasetId} · 有效 {obs.validCount} / {obs.totalCount}</p>
      {warning && <p className={styles.warning}>{warning}</p>}
    </section>}
    {values(upstream, '公式来源', true)}
    {trace && trace.steps.length > 0 && <section><h4>代入计算</h4>
      {trace.steps.map((step,i) => <div className={styles.step} key={i}>
        <span>{step.expression}</span><b>= {step.result}</b>
      </div>)}
    </section>}
    {values(downstream,'直接下游')}
    {adjacent.length > 0 && <section><h4>隐藏关联 · 不参与求值</h4>
      {adjacent.map(r => <button key={r.id} className={styles.row} onClick={() => focusResearch(r.id)}>
        <span>{project.nodes[r.source === node.id ? r.target : r.source]?.label}</span>
        <small>{r.stage === 'fit' ? '拟合' : r.stage === 'correlation' ? '相关' : '假设'} <ArrowRightOutlined/></small>
      </button>)}
    </section>}
    {node.variableKind === 'formula' || (node.variableKind === 'constant' && !obs) ?
      <Button block onClick={() => focusRelation(node.id)}>{calc ? '编辑公式' : '编辑输入或定义公式'}</Button>
      : obs ? <Button block onClick={() => focusResearch(adjacent[0]?.id ?? null)}>查看关联研究</Button> : null}
  </div>;
}
