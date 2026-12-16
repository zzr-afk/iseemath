import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Pagination, Table, Tag, message } from 'antd';
import { DiffOutlined, DownloadOutlined, ExperimentOutlined, FileAddOutlined } from '@ant-design/icons';
import { MAX_IMPORT_BYTES } from '@/core/model/projectSchema';
import type { Project, ReviewRecord } from '@/core/model/types';
import {
  applyReview, exampleProposal, previewReview, readReview, reviewContext,
  type Change, type Preview, type Review,
} from '@/core/review/review';
import { useProjectStore } from '@/stores/projectStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import styles from './review.module.css';

const ReviewScan = lazy(() => import('./ReviewScan'));
const PAGE_SIZE = 25;
const fields: Record<string, string> = { value: '输入', formula: '公式', description: '说明' };
const showError = (e: unknown) => e instanceof Error ? e.message : String(e);

function downloadContext(project: Project) {
  const bytes = JSON.stringify(reviewContext(project), null, 2);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
  link.download = 'iseemath-context.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

type Edit = Change | ReviewRecord['changes'][number];

// Highlight only the differing span; compare Unicode code points to avoid splitting a glyph.
function revisionText(value: Edit['before'], other: Edit['before']) {
  if (value === '') return '（空）';
  if (typeof value !== 'string' || typeof other !== 'string' || value === other) return value;
  const text = Array.from(value);
  const compare = Array.from(other);
  const common = Math.min(text.length, compare.length);
  let start = 0;
  let end = 0;
  while (start < common && text[start] === compare[start]) start++;
  while (end < common - start && text[text.length - end - 1] === compare[compare.length - end - 1]) end++;
  const stop = text.length - end;
  return <>
    {text.slice(0, start).join('')}
    {stop > start && <mark>{text.slice(start, stop).join('')}</mark>}
    {text.slice(stop).join('')}
  </>;
}

function Difference({ name, edit }: { name: string; edit: Edit }) {
  return (
    <div className={styles.difference}>
      <div><strong>{name}</strong>　{Object.hasOwn(fields, edit.field) ? fields[edit.field] : edit.field}</div>
      <div><span>原</span><samp>{revisionText(edit.before, edit.after)}</samp></div>
      <div><span>新</span><samp>{revisionText(edit.after, edit.before)}</samp></div>
    </div>
  );
}

function HistoryEntry({ entry }: { entry: ReviewRecord }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <details onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary>
        <time>{new Date(entry.at).toLocaleString('zh-CN')}</time>　{entry.summary}
        <small> · {entry.source} · {entry.changes.length} 项</small>
      </summary>
      {expanded && entry.changes.map((edit, i) => <Difference key={i} edit={edit} name={edit.name} />)}
    </details>
  );
}

function History({ project }: { project: Project }) {
  const records = project.reviewHistory ?? [];
  if (!records.length) return null;
  return (
    <section className={styles.history}>
      <h3>采纳记录 · {records.length}</h3>
      {records.map(entry => <HistoryEntry key={entry.id} entry={entry} />)}
    </section>
  );
}

function Details({ label, items }: { label: string; items: string[] }) {
  const [expanded, setExpanded] = useState(false);
  return items.length ? (
    <details onToggle={e => setExpanded(e.currentTarget.open)}>
      <summary>{label} · {items.length}</summary>
      {expanded && <ul className={styles.list}>{items.map((v, i) => <li key={i}>{v}</li>)}</ul>}
    </details>
  ) : null;
}

function Impacts({ preview }: { preview: Preview }) {
  const [scan, setScan] = useState(false);
  const { impacts, problems, added, removed, unverified } = preview;
  const changed = impacts.filter(i => i.changed);
  const hasOutput = impacts.some(i => {
    const node = preview.next.nodes[i.id];
    return node?.kind === 'variable' && node.variableKind === 'formula';
  });
  return (
    <section className={styles.impact}>
      <header className={styles.bar}>
        <h3>本地试算</h3>
        <div className={styles.actions}>
          <Tag color="blue">数值变化 {changed.length}</Tag>
          <Tag color="gold">其中输出 {changed.filter(i => i.output).length}</Tag>
        </div>
      </header>
      {problems.length > 0 && <Alert type="error" showIcon message={problems[0]}
        description={<Details items={problems.slice(1)} label="其余问题" />} />}
      <div className={styles.notes}>
        <Details items={added} label="新增计算依赖" />
        <Details items={removed} label="移除计算依赖" />
        {!!unverified.length && <Alert type="warning" showIcon
          message="涉及派生列，尚未逐行验证"
          description={<Details label="受影响的数据表与字段" items={unverified} />} />}
      </div>
      {impacts.length > 0 ? <>
        <Table size="small" rowKey="id" dataSource={impacts}
          pagination={{pageSize: 10, hideOnSinglePage: true, showSizeChanger: false}}
          scroll={{ x: 460 }} columns={[
            { title: '数值', dataIndex: 'name', render: (_, item) =>
              <div>{item.name}{item.unit && <small> · {item.unit}</small>}{item.output && <small> · 输出</small>}</div> },
            { title: '范围', width: 72, render: (_, item) => item.direct ? '直接' : '下游' },
            { title: '当前', align: 'right', render: (_, item) => item.oldError || String(item.oldValue ?? '—') },
            { title: '试算', align: 'right', render: (_, item) =>
              <span className={item.changed ? styles.highlight : undefined}>{item.newError || String(item.newValue ?? '—')}</span> },
            { title: '差值', align: 'right', render: (_, item) => {
              if (item.newValue === undefined || item.oldValue === undefined) return '—';
              const diff = item.newValue - item.oldValue;
              return (diff > 0 ? '+' : '') + Number(diff.toPrecision(10));
            } },
          ]} />
        <p>保留当前输入下结果不变的下游项。换一组输入，结果可能不同。</p>
        {hasOutput && !problems.length && <Button icon={<ExperimentOutlined />}
          onClick={() => setScan(!scan)}>{scan ? '收起扫描' : '比较不同输入下的结果'}</Button>}
        {scan && hasOutput && !problems.length &&
          <Suspense fallback={<p>加载扫描…</p>}><ReviewScan preview={preview} /></Suspense>}
      </> : <p>{preview.changes.length ? '只修改说明，不影响数值。' : '勾选左侧修改组后，在这里检查结果。'}</p>}
    </section>
  );
}

function ReviewPane({ review, project, dismiss }: { review: Review; project: Project; dismiss: () => void }) {
  const [selected, setSelected] = useState(() => new Set(review.groups.map(g => g.id)));
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [commitError, setCommitError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const readOnly = useProjectStore(s => s.readOnly);
  const status = usePersistenceStore(s => s.status);
  const stale = project !== review.base;
  const result = useMemo(() => {
    try { return { preview: previewReview(review, selected) }; }
    catch (error) { return { error: showError(error) }; }
  }, [review, selected]);
  const preview = result.preview;
  const needsConfirmation = review.kind === 'snapshot';
  const blocked = readOnly || stale || status === 'conflict' || status === 'loading' ||
    !preview?.changes.length || preview.problems.length > 0 || (needsConfirmation && !confirmed);
  const visible = review.groups.filter(group => {
    const q = query.trim().toLowerCase();
    return !q || group.name.toLowerCase().includes(q) ||
      group.changes.some(c => review.base.nodes[c.nodeId]!.name.toLowerCase().includes(q));
  });

  function updateGroups(ids: Set<string>) {
    setSelected(ids);
    setConfirmed(false);
    setCommitError('');
  }

  function accept() {
    if (blocked || !preview) return;
    try {
      const store = useProjectStore.getState();
      if (store.project !== review.base || store.readOnly) throw Error('基线变化或只读，无法采纳');
      store.runCommand('采纳修改 · ' + review.summary, draft => applyReview(draft, preview));
      message.success('已采纳 ' + preview.changes.length + ' 项，撤销一次即可整组还原');
      dismiss();
    } catch (e) { setCommitError(showError(e)); }
  }

  return (
    <div className={styles.pane}>
      <div className={styles.bar}>
        <div>
          <div className={styles.eyebrow}>{review.source}　·　{needsConfirmation ? '完整项目' : '局部提案'}</div>
          <h3>{review.summary}</h3>
        </div>
        <div className={styles.actions}>
          <Button onClick={dismiss}>{review.groups.length ? '拒绝并关闭' : '关闭对照'}</Button>
          <Button type="primary" onClick={accept} disabled={blocked}>采纳所选 · {preview?.changes.length ?? 0} 项</Button>
        </div>
      </div>
      {needsConfirmation && <div className={styles.notice}>
        完整项目不含提案基线，仅按节点 ID 对照。布局、时间及历史不参与比较，本地数据绑定保持原样。
        <Details items={review.excluded} label="不采纳的差异" />
        {!!review.groups.length && <Checkbox checked={confirmed} onChange={e => setConfirmed(e.target.checked)}>
          已核对版本，只采纳勾选的输入、公式与说明
        </Checkbox>}
      </div>}
      {stale && <Alert showIcon type="warning" message="审查期间项目已变化，当前为旧基线。请重新载入提案。" />}
      {status === 'conflict' && <Alert type="warning" message="请先处理项目保存冲突。" />}
      {(commitError || result.error) && <Alert type="error" message={commitError || result.error} showIcon />}
      {!review.groups.length ? <p>未找到可以采纳的差异。请检查节点 ID、类型、单位及引用是否一致。</p> :
        <div className={styles.grid}>
          <section>
            <header className={styles.bar}>
              <h3>直接修改 · {selected.size} / {review.groups.length} 组</h3>
              <div className={styles.actions}>
                <Button size="small" onClick={() => updateGroups(new Set(review.groups.map(g => g.id)))}>全选</Button>
                <Button size="small" onClick={() => updateGroups(new Set())}>清空</Button>
              </div>
            </header>
            {review.groups.length > 5 &&
              <Input.Search allowClear value={query} onChange={e => { setQuery(e.target.value); setPage(1); }}
                placeholder="按名称筛选，不改变勾选" />}
            {visible.length > PAGE_SIZE && <Pagination size="small" simple current={page} pageSize={PAGE_SIZE}
              total={visible.length} onChange={setPage} showSizeChanger={false} />}
            <div key={page} className={styles.groups}>
              {!visible.length && <p>没有匹配的修改组</p>}
              {visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(group =>
                <div className={styles.group} key={group.id} data-active={selected.has(group.id)}>
                  <Checkbox checked={selected.has(group.id)} onChange={e => {
                    const ids = new Set(selected);
                    if (e.target.checked) ids.add(group.id);
                    else ids.delete(group.id);
                    updateGroups(ids);
                  }}>{group.name}</Checkbox>
                  {group.changes.map((edit, i) =>
                    <Difference edit={edit} key={i} name={review.base.nodes[edit.nodeId]!.name} />)}
                </div>)}
            </div>
          </section>
          {preview && <Impacts preview={preview} />}
        </div>}
    </div>
  );
}

export default function ReviewWorkspace({onPendingChange}: {onPendingChange: (projectId?: string) => void}) {
  const project = useProjectStore(s => s.project);
  const picker = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [candidate, setCandidate] = useState<Review>();
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const demo = useMemo(() => candidate ? undefined : exampleProposal(project), [project, candidate]);
  const empty = !Object.values(project.nodes).some(n => n.kind === 'variable' || n.kind === 'collection');

  function inspect(json: string, source: string) {
    try {
      const value = readReview(project, json, source);
      setCandidate(value);
      onPendingChange(project.id);
      setOpen(false);
      setText('');
      setError('');
    } catch (err) { setError(showError(err)); }
  }

  return (
    <div className={styles.root}>
      <header className={styles.bar}>
        <div>
          <h2>变更审查</h2>
          <p>对照当前项目，在副本中试算。只在采纳后写入。</p>
        </div>
        <Button icon={<DownloadOutlined />} disabled={empty} onClick={() => downloadContext(project)}>导出 AI 上下文</Button>
      </header>
      {error && !open && <Alert type="error" showIcon message={error} />}
      {candidate ? <ReviewPane review={candidate} project={project} dismiss={() => { setCandidate(undefined); onPendingChange(); }} /> :
        <div className={styles.intro}>
          <DiffOutlined className={styles.icon} />
          <h3>查看外部提案或比较两个版本</h3>
          <p>选择一个项目 JSON 或局部提案，按组检查公式、输入和实际影响。</p>
          <div className={styles.actions}>
            <Button type="primary" loading={reading} icon={<FileAddOutlined />} onClick={() => picker.current?.click()}>
              选择 JSON 文件
            </Button>
            <Button disabled={reading} onClick={() => { setError(''); setOpen(true); }}>粘贴提案</Button>
            {!!demo?.changes.length && <Button disabled={reading}
              onClick={() => inspect(JSON.stringify(demo), '本地示例')}>试用示例</Button>}
          </div>
          <p>导出包含公式、依赖、曲线点、表结构和统计摘要。原始数据行留在本地。</p>
        </div>}
      <input ref={picker} type="file" accept=".json,application/json" hidden onChange={async e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) { setError('文件超过 50 MB'); return; }
        setReading(true);
        try { inspect(await file.text(), file.name); }
        catch (err) { setError(showError(err)); }
        finally { setReading(false); }
      }} />
      <Modal title="粘贴提案或完整项目" open={open} okText="预览修改" cancelText="取消"
        okButtonProps={{ disabled: !text.trim() }} onCancel={() => { setOpen(false); setError(''); }}
        onOk={() => inspect(text, '粘贴 JSON')}>
        <Input.TextArea autoSize={{minRows: 9, maxRows: 16}} value={text}
          placeholder="粘贴 AI 返回的 JSON" onChange={e => { setText(e.target.value); setError(''); }} />
        {error && <Alert type="error" message={error} showIcon />}
        {!!demo?.changes.length &&
          <Button type="link" onClick={() => { setText(JSON.stringify(demo, null, 2)); setError(''); }}>填入本项目的示例提案</Button>}
      </Modal>
      <History project={project} />
    </div>
  );
}
