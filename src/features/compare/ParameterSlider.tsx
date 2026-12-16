import { Button, message } from 'antd';
import { LineChartOutlined } from '@ant-design/icons';
import { prepareEvaluation } from '@/core/eval/projectEval';
import { updateNode } from '@/core/model/commands';
import type { Project } from '@/core/model/types';
import { useProjectStore } from '@/stores/projectStore';
import styles from './ParameterSlider.module.css';

export interface ChartRequest {
  input: string;
  x?: number;
}

interface Props {
  project: Project;
  input: string;
  points: number[];
  x?: number;
  onChange: (x?: number) => void;
  onChart?: () => void;
}

export default function ParameterSlider({ project, input, points, x, onChange, onChart }: Props) {
  const readOnly = useProjectStore(s => s.readOnly);
  const node = project.nodes[input];
  const base = node?.kind === 'variable' ? node.value : undefined;
  const current = x ?? base;
  if (node?.kind !== 'variable' || node.variableKind !== 'constant' || node.observation ||
      base === undefined || current === undefined || !points.length) return null;
  const index = points.reduce((best, value, i) =>
    Math.abs(value - current) < Math.abs(points[best]! - current) ? i : best, 0);
  const dirty = current !== base;
  const title = node.label || node.name;
  const exact = points[index] === current;
  function apply() {
    const store = useProjectStore.getState();
    if (store.readOnly || store.project !== project || current === undefined || !dirty || !exact) return;
    const model = prepareEvaluation(project);
    const original = model.run();
    const candidate = model.run({id: input, value: current});
    const failed = Object.keys(candidate.errors).find(id => !original.errors[id]);
    if (failed) {
      message.error((project.nodes[failed]?.label ?? failed) + ' · ' + candidate.errors[failed]);
      return;
    }
    store.runCommand('应用试算值', draft => updateNode(draft, input, {value: current}));
    onChange();
  }
  return <div className={styles.control} data-testid="parameter-slider">
    <div className={styles.summary}>
      <span>{dirty ? '试算' : '基准'}{!onChart && <> · {title} {dirty && <>{base} → </>}<b>{current}</b> {node.unit}</>}</span>
      <div className={styles.actions}>
        {dirty && <Button size="small" type="text" onClick={() => onChange()}>复位</Button>}
        {dirty && !readOnly && <Button size="small" type="primary" aria-label="应用试算值" onClick={apply}>应用</Button>}
        {onChart && <Button type="text" size="small" icon={<LineChartOutlined />} onClick={onChart}>曲线</Button>}
      </div>
    </div>
    <div className={styles.track}>
      <span>{points[0]}</span>
      <input type="range" aria-label={title + '试算'} aria-valuetext={String(current) + (node.unit ?? '')}
        min={0} max={points.length - 1} step={1} value={index} disabled={points.length < 2}
        title={exact ? String(current) : '基准不在采样点上'}
        onKeyDown={e => { if (e.key === 'Escape') onChange(); }}
        onClick={e => { if (!exact) onChange(points[e.currentTarget.valueAsNumber]); }}
        onChange={e => onChange(points[e.currentTarget.valueAsNumber])} />
      <span>{points.at(-1)}</span>
    </div>
  </div>;
}
