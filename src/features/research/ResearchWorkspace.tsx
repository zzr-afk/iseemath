import { useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Input, Popconfirm, Segmented, Select, Spin, Tag, message } from 'antd';
import { ApartmentOutlined, PlusOutlined } from '@ant-design/icons';
import { deleteInfluence } from '@/core/model/commands';
import type { DatasetColumn, Project, Relation, RelationEvidence, VariableNode } from '@/core/model/types';
import { compareEvidence, evidenceFrom, type PairColumns, type SampleStats } from '@/core/research/association';
import { pairedObservation, requiresRefresh, saveAssociation, type Stage } from '@/core/research/record';
import { TEMPO_ID, hasTempoSample, tempoOrigin, tempoPair, tempoTable } from '@/core/research/tempoExample';
import { useProjectStore } from '@/stores/projectStore';
import { useUiStore } from '@/stores/uiStore';
import { useStudy } from './useStudy';
import Scatter, { equation, fmt } from './Scatter';
import styles from './research.module.css';

const stages: Record<Stage, string> = { hypothesis: '假设', correlation: '统计关联', fit: '线性拟合' };
const search = { showSearch: true, optionFilterProp: 'label', popupMatchSelectWidth: false };

function numericColumns(fields: DatasetColumn[]) {
  return fields.filter(c => c.type === 'number');
}

function defaultPair(fields: DatasetColumn[]): PairColumns {
  const numeric = numericColumns(fields);
  return { xColumnId: numeric[0]?.id ?? '', yColumnId: numeric[1]?.id ?? '' };
}

function evidenceStatus(project: Project, e: RelationEvidence) {
  if (e.datasetId === TEMPO_ID) return tempoOrigin.datasetHash === e.datasetHash ? '' : '示例版本已变化';
  const dataset = project.datasets.find(d => d.id === e.datasetId);
  if (!dataset || dataset.dataUnavailable || !dataset.blobKey) return '缺少数据源';
  if (dataset.datasetHash !== e.datasetHash) return '数据已更新';
  const ids = [e.xColumnId, e.yColumnId, e.divisorColumnId].filter(Boolean);
  if (ids.some(id => !dataset.columns.some(c => c.id === id && c.type === 'number'))) return '字段已变更';
  return '';
}

function RecordDetails({ project, evidence: e, current }: {
  project: Project; evidence: RelationEvidence; current?: RelationEvidence;
}) {
  const comparison = current && compareEvidence(e, current);
  const status = evidenceStatus(project, e);
  return <div className={styles.snapshot}>
    <div className={styles.row}><strong>已存证据</strong>
      {status && <Tag color="warning">{status} · 待复核</Tag>}
      <small>{new Date(e.createdAt).toLocaleString('zh-CN')}</small>
    </div>
    <span>{e.datasetName} · {e.xLabel} 与 {e.yLabel}</span>
    <span>配对 {e.count} / {e.total}　r {fmt(e.r)}　R² {fmt(e.r2)}</span>
    <span>{equation(e)}　X ∈ [{fmt(e.minX)}, {fmt(e.maxX)}]</span>
    {comparison === 'match' && <span className={styles.match}>✓ 同版本、同字段，统计复算一致</span>}
    {comparison === 'different' && <span className={styles.warning}>当前数据或字段与已存配置不同</span>}
    {comparison === 'mismatch' && <span role="alert" className={styles.warning}>同一数据与字段的复算结果不一致，请核对已存证据。</span>}
    <small>数据指纹 {e.datasetHash}</small>
  </div>;
}

function Analysis({ stats, x, y, fit }: { stats: SampleStats; x: string; y: string; fit: boolean }) {
  const values = stats.fit;
  return <>
    <div className={styles.metrics} aria-live="polite">
      <div><small>有效配对</small><b>{stats.count.toLocaleString()} <small>/ {stats.total.toLocaleString()}</small></b></div>
      <div><small>Pearson r</small><b>{values ? fmt(values.r) : '—'}</b></div>
      {fit && <div><small>样本内 R²</small><b>{values ? fmt(values.r2) : '—'}</b></div>}
      <div><small>样本 X 范围</small><b>{values ? fmt(values.minX) + ' – ' + fmt(values.maxX) : '—'}</b></div>
    </div>
    <div className={styles.quality}>按行配对 · 排除 {stats.total - stats.count} 行
      <span>空值或坏值 {stats.missing}　分母为零 {stats.zeroDivisor}　溢出 {stats.overflow}</span>
    </div>
    {stats.problem && <Alert type="warning" showIcon message={stats.problem}/>}
    {stats.points.length > 0 && <div className={styles.figure}>
      <div className={styles.axis}><strong>Y　{y}</strong>
        {fit && values && <span className={styles.lineText}>{equation(values)}</span>}
      </div>
      <Scatter stats={stats} showFit={fit}/>
      <div className={styles.axis}>
        <small>{stats.points.length < stats.count
          ? '散点抽样 ' + stats.points.length + ' 行，统计使用全部有效配对'
          : '每个点对应一行数据'}</small>
        <strong>X　{x}</strong>
      </div>
    </div>}
    <p>相关性不能证明因果。{fit ? '拟合采用普通最小二乘法，仅描述当前样本，未做独立验证。' : 'r 衡量线性关联，接近 0 也可能存在非线性关系。'}</p>
  </>;
}

function StudyEditor({ project, relation }: { project: Project; relation?: Relation }) {
  const readOnly = useProjectStore(s => s.readOnly);
  const runCommand = useProjectStore(s => s.runCommand);
  const original = relation?.evidence;
  const available = project.datasets.find(d => !d.dataUnavailable && d.blobKey && numericColumns(d.columns).length >= 2);
  const hasDemo = hasTempoSample(project);
  const [datasetId, setDatasetId] = useState(original?.datasetId ?? available?.id ?? (hasDemo ? TEMPO_ID : ''));
  const demo = hasDemo && datasetId === TEMPO_ID;
  const dataset = demo ? undefined : project.datasets.find(d => d.id === datasetId);
  const [columns, setColumns] = useState<PairColumns>(() => original
    ? { xColumnId: original.xColumnId, yColumnId: original.yColumnId, divisorColumnId: original.divisorColumnId }
    : demo ? tempoPair : defaultPair(dataset?.columns ?? []));
  const [stage, setStage] = useState<Stage>(relation ? relation.stage ?? 'hypothesis' : datasetId ? 'fit' : 'hypothesis');
  const [source, setSource] = useState(relation?.source ?? '');
  const [target, setTarget] = useState(relation?.target ?? '');
  const [label, setLabel] = useState(relation?.label ?? '');
  const [author, setAuthor] = useState(relation?.author ?? '');
  const [note, setNote] = useState(relation?.note ?? '');
  const [confirm, setConfirm] = useState(false);

  const hypothesis = stage === 'hypothesis';
  const fields = numericColumns(demo ? tempoTable.columns : dataset?.columns ?? []);
  const fieldOptions = fields.map(c => ({ value: c.id, label: c.name }));
  const origin = demo ? tempoOrigin : dataset && {
    datasetId: dataset.id, datasetName: dataset.name, datasetHash: dataset.datasetHash,
  };
  const field = (id: string) => fields.find(c => c.id === id)?.name ?? '字段已缺失';
  const xLabel = field(columns.xColumnId) + (columns.divisorColumnId ? ' / ' + field(columns.divisorColumnId) : '');
  const yLabel = field(columns.yColumnId);
  const question = useMemo(() => hypothesis || !datasetId ? null : {
    columns, builtin: demo ? tempoTable : undefined, meta: dataset,
  }, [hypothesis, datasetId, dataset, demo, columns]);
  const { stats, error } = useStudy(question);
  const sample = stats?.fit && origin && {
    evidence: evidenceFrom(origin, columns, { xLabel, yLabel }, stats),
    meanX: stats.fit.meanX, meanY: stats.fit.meanY,
  };
  const scalars = Object.values(project.nodes).filter((n): n is VariableNode =>
    n.kind === 'variable' && (n.variableKind === 'constant' || n.variableKind === 'formula'));
  const nodes = scalars.map(n => ({
    value: n.id, label: n.label === n.name ? n.name : n.label + ' · ' + n.name,
  }));
  const endpoints = hypothesis ? nodes : [{ value: '', label: '新建观测量 · 配对均值' }, ...nodes];

  function changeDataset(id: string) {
    setConfirm(false);
    setDatasetId(id);
    setColumns(id === TEMPO_ID ? tempoPair : defaultPair(project.datasets.find(d => d.id === id)?.columns ?? []));
  }
  function changeFields(patch: Partial<PairColumns>) {
    setConfirm(false);
    setColumns({ ...columns, ...patch });
  }
  function mapping(axis: 'x'|'y') {
    const id = axis === 'x' ? source : target;
    const mean = axis === 'x' ? sample?.meanX : sample?.meanY;
    const formLabel = axis === 'x' ? 'X 对应量' : 'Y 对应量';
    return <label>{formLabel}
      {relation ? <strong>{project.nodes[id]?.label ?? '缺少节点'}</strong> :
        <Select {...search} aria-label={formLabel} options={endpoints} placeholder="选择已有数值"
          value={hypothesis && !id ? undefined : id}
          onChange={(chosen: string) => { setConfirm(false); (axis === 'x' ? setSource : setTarget)(chosen); }}/>}
      {!hypothesis && mean !== undefined && <small>{axis === 'x' ? xLabel : yLabel}　均值 {fmt(mean)}</small>}
    </label>;
  }

  const pending: string[] = [];
  let problem = '';
  if (sample) {
    for (const axis of ['x', 'y'] as const) {
      const endpoint = project.nodes[axis === 'x' ? source : target];
      if (endpoint && (endpoint.kind !== 'variable' || !['constant','formula'].includes(endpoint.variableKind))) {
        problem = '只有两个数值量之间的假设可以添加统计证据。';
      }
      if (endpoint?.kind !== 'variable' || !endpoint.observation) continue;
      const value = axis === 'x' ? sample.meanX : sample.meanY;
      try {
        if (requiresRefresh(endpoint, pairedObservation(sample.evidence, axis), value)) {
          pending.push(endpoint.label + ' ' + fmt(endpoint.value!) + ' → ' + fmt(value));
        }
      } catch (e) { problem = e instanceof Error ? e.message : String(e); }
    }
  }
  if (hypothesis && (!source || !target)) problem = '选择两个已有量来记录假设。';
  if (source && source === target) problem = '请选择两个不同的量。';
  const downgrade = Boolean(hypothesis && original);
  const needsConfirmation = pending.length > 0 || downgrade;

  function save(notesOnly = false) {
    try {
      let id = '';
      runCommand(relation ? '更新隐藏关联' : '创建隐藏关联', draft => {
        if (draft.id !== project.id) throw new Error('项目已切换。');
        if (notesOnly) {
          const current = draft.relations.find(r => r.id === relation?.id);
          if (!current) throw new Error('关联已删除。');
          Object.assign(current, { label: label.trim(), author: author.trim(), note: note.trim() });
          draft.updatedAt = Date.now();
          id = current.id;
        } else {
          const live = draft.datasets.find(d => d.id === datasetId);
          if (!hypothesis && !demo && (!live || live.dataUnavailable || live.datasetHash !== sample?.evidence.datasetHash)) {
            throw new Error('数据集已变更，请刷新分析。');
          }
          id = saveAssociation(draft, {
            id: relation?.id, source: source || null, target: target || null, stage,
            author, label, note, sample, refresh: confirm,
          });
        }
      });
      if (!id) return;
      useUiStore.getState().focusResearch(id);
      setConfirm(false);
      message.success(notesOnly ? '已更新说明，保留原有证据' : '隐藏关联已保存，可在画布查看');
    } catch (e) { message.error(e instanceof Error ? e.message : String(e)); }
  }

  function locate() {
    const ui = useUiStore.getState();
    ui.selectNodes([source, target]);
    ui.setEdgeFilter('all');
    ui.setActiveTab('canvas');
  }

  const sourceOptions = [
    ...project.datasets.map(d => ({ value: d.id, label: d.name + (d.dataUnavailable ? ' · 缺少源文件' : '') })),
    ...(hasDemo ? [{ value: TEMPO_ID, label: tempoOrigin.datasetName }] : []),
  ];
  return <div className={styles.grid}>
    <section className={styles.study}>
      <div className={styles.row}>
        <Segmented<Stage> aria-label="关联阶段"
          options={(['hypothesis', 'correlation', 'fit'] as const).map(value => ({value,label:stages[value]}))}
          value={stage} onChange={value => { setConfirm(false); setStage(value); }}/>
        {hasDemo && !hypothesis && !demo && <Button type="link" size="small" onClick={() => changeDataset(TEMPO_ID)}>使用本示例的模拟数据</Button>}
      </div>
      {hypothesis ? <div className={styles.hypothesis}>
        <div className={styles.sketch}>
          <strong>{project.nodes[source]?.label ?? '量 X'}</strong>
          <span>待验证</span>
          <strong>{project.nodes[target]?.label ?? '量 Y'}</strong>
        </div>
        <h3>记录一个可检验的假设</h3>
        <p>选择两个量，说明可能存在的关联和验证条件。假设不参与数值计算。</p>
        <p>获得逐行配对的数据后，在这里切换到「统计关联」或「线性拟合」。</p>
        {!datasetId && <p>当前项目暂无可配对的数值列。可以先保存假设，再导入本项目的日志。</p>}
      </div> : !datasetId ? <div className={styles.hypothesis}>
        <h3>需要当前项目的样本</h3>
        <p>请导入含至少两列数值的 CSV 或 JSONL，每行对应同一对象和同一观察范围。保存到项目后再选择 X 和 Y。</p>
        <Button type="primary" onClick={() => useUiStore.getState().setActiveTab('logs')}>导入日志</Button>
      </div> : <>
        <div className={styles.fields}>
          <label>数据集<Select {...search} aria-label="研究数据集" options={sourceOptions}
            value={!demo && !dataset ? undefined : datasetId} placeholder="原数据集已删除" onChange={changeDataset}/></label>
          <label>X 数值列<Select {...search} aria-label="X 数值列" options={fieldOptions}
            value={columns.xColumnId || undefined} onChange={(xColumnId: string) => changeFields({ xColumnId })}/></label>
          <label>除数（可选）<Select {...search} aria-label="除数列" allowClear placeholder="不相除" options={fieldOptions}
            value={columns.divisorColumnId} onChange={(divisorColumnId?: string) => changeFields({ divisorColumnId })}/></label>
          <label>Y 数值列<Select {...search} aria-label="Y 数值列" options={fieldOptions}
            value={columns.yColumnId || undefined} onChange={(yColumnId: string) => changeFields({ yColumnId })}/></label>
        </div>
        <div className={styles.row}>
          <small>{demo ? '即时制示例的模拟数据。两个量都可能随对局时间变化。' : '使用数据集全部记录，按同行数值配对。'}</small>
          <Button size="small" type="link" onClick={() => useUiStore.getState().setActiveTab('logs')}>导入日志</Button>
        </div>
        {columns.divisorColumnId && [columns.xColumnId, columns.divisorColumnId].includes(columns.yColumnId) &&
          <Alert type="warning" showIcon message="Y 同时参与 X 的计算，关联可能由算式本身产生。"/>}
        {error ? <Alert type="warning" showIcon message={error}/>
          : stats ? <Analysis stats={stats} x={xLabel} y={yLabel} fit={stage === 'fit'}/>
            : <Spin/>}
      </>}
    </section>
    <section className={styles.record}>
      <div className={styles.row}><h3>{relation ? '编辑隐藏关联' : '保存到画布'}</h3>
        {relation && <Button size="small" icon={<ApartmentOutlined/>} onClick={locate}>画布定位</Button>}
      </div>
      {original && <RecordDetails project={project} evidence={original} current={sample?.evidence}/>}
      <div className={styles.mapping}>{mapping('x')}{mapping('y')}</div>
      {!hypothesis && <small>新观测量取有效配对均值。映射已有设计量仅记录对应关系，不修改其公式或数值。</small>}
      <div className={styles.named}>
        <label>关联名称<Input value={label} placeholder="给这条关联命名" maxLength={256} onChange={e => setLabel(e.target.value)}/></label>
        <label>提出者<Input value={author} placeholder="策划 / AI" maxLength={128} onChange={e => setAuthor(e.target.value)}/></label>
      </div>
      <label>假设与适用条件<Input.TextArea rows={3} maxLength={2048} value={note}
        placeholder="记录预期、观察范围及可能同时变化的因素。" onChange={e => setNote(e.target.value)}/></label>
      {problem && <small className={styles.warning}>{problem}</small>}
      {needsConfirmation && <Checkbox checked={confirm} onChange={e => setConfirm(e.target.checked)}>
        {downgrade ? '移除已有统计证据，仅保留假设' : '刷新观测量及其下游计算。' + pending.join('，')}
      </Checkbox>}
      <div className={styles.actions}>
        {relation && <Popconfirm title="删除这条隐藏关联？" description="保留两端的数值节点。"
          okText="删除" cancelText="取消" onConfirm={() => {
            runCommand('删除隐藏关联', draft => deleteInfluence(draft, relation.id));
            useUiStore.getState().focusResearch(null);
          }}><Button danger type="text" disabled={readOnly}>删除</Button></Popconfirm>}
        {original && <Button disabled={readOnly} onClick={() => save(true)}>只改说明</Button>}
        <Button type="primary" onClick={() => save()}
          disabled={readOnly || Boolean(problem) || (!hypothesis && !sample) || (needsConfirmation && !confirm)}>
          {relation ? '更新关联' : '保存隐藏关联'}
        </Button>
      </div>
    </section>
  </div>;
}

export default function ResearchWorkspace() {
  const project = useProjectStore(s => s.project);
  const focus = useUiStore(s => s.focusResearch);
  const focusedId = useUiStore(s => s.focusedResearchId);
  const relation = project.relations.find(r => r.id === focusedId);
  const [sequence, setSequence] = useState(0);
  const records = project.relations.map(r => {
    const endpoints = project.nodes[r.source]?.label + ' · ' + project.nodes[r.target]?.label;
    const stale = r.evidence && evidenceStatus(project, r.evidence);
    const name = (r.label ? r.label + '　' : '') + endpoints;
    return { value: r.id, label: (stale ? '待复核 · ' : '') + stages[r.stage ?? 'hypothesis'] + '　' + name };
  });
  return <div className={styles.root}>
    <div className={styles.header}>
      <h2>关联研究</h2>
      <Select {...search} aria-label="已存隐藏关联" value={relation?.id} className={styles.saved}
        placeholder={'已有隐藏关联 · ' + records.length + ' 条'} options={records}
        onChange={focus} notFoundContent="尚无匹配的隐藏关联"/>
      <Button icon={<PlusOutlined/>} onClick={() => { focus(null); setSequence(v => v + 1); }}>新建研究</Button>
    </div>
    <StudyEditor key={JSON.stringify([project.id, relation, sequence])} project={project} relation={relation}/>
  </div>;
}
