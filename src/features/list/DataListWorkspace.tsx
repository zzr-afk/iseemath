import { useEffect, useMemo, useState } from 'react';
import { Button, Empty, Input, Tag, Segmented } from 'antd';
import { AimOutlined, MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import {
  Background,
  Controls,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useProjectStore } from '@/stores/projectStore';
import { useViewStore } from '@/stores/viewStore';
import { useRuntimeStore } from '@/stores/runtimeStore';
import { useUiStore } from '@/stores/uiStore';
import { buildDependencyGraph } from '@/core/graph/dependency';
import { formatNumber } from '@/utils/format';
import { evidenceWarning } from '@/core/model/health';
import { quantityKind } from '@/features/canvas/CalculationPanel';
import type { NodeId, VariableNode } from '@/core/model/types';


const NODE_W = 210;
const COL_GAP = 285;
const ROW_GAP = 118;

function collect(
  start: NodeId,
  graph: Map<NodeId, NodeId[]>,
  maxDepth: number,
): Map<NodeId, number> {
  const seen = new Map<NodeId, number>();
  let frontier = [start];
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const next: NodeId[] = [];
    for (const id of frontier) {
      for (const linked of graph.get(id) ?? []) {
        if (linked === start || seen.has(linked)) continue;
        seen.set(linked, depth);
        next.push(linked);
      }
    }
    frontier = next;
  }
  return seen;
}

export default function DataListWorkspace() {
  const project = useProjectStore((state) => state.project);
  const values = useRuntimeStore((state) => state.values);
  const errors = useRuntimeStore((state) => state.errors);
  const selectNodes = useUiStore((state) => state.selectNodes);
  const setActiveTab = useUiStore((state) => state.setActiveTab);
  const [query, setQuery] = useState('');
  const [depth, setDepth] = useState(2);
  const [selectedId, setSelectedId] = useState<NodeId | null>(()=>useUiStore.getState().selectedNodeIds[0] ?? null);
  const [listOpen, setListOpen] = useState(true);

  const variables = useMemo(
    () =>
      Object.values(project.nodes)
        .filter((node): node is VariableNode => node.kind === 'variable')
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN')),
    [project.nodes],
  );

  useEffect(() => {
    if (selectedId && project.nodes[selectedId]?.kind === 'variable') return;
    setSelectedId(variables[0]?.id ?? null);
  }, [project.nodes, selectedId, variables]);

  const selected = selectedId ? project.nodes[selectedId] : undefined;
  const graph = useMemo(() => buildDependencyGraph(project), [project]);
  const children = useMemo(() => {
    const map = new Map<NodeId, NodeId[]>();
    for (const [source, deps] of graph.dependencies) {
      for (const target of deps) {
        const list = map.get(target) ?? [];
        list.push(source);
        map.set(target, list);
      }
    }
    return map;
  }, [graph.dependencies]);

  const local = useMemo(() => {
    if (!selectedId) return null;
    const up = collect(selectedId, graph.dependencies,depth);
    const down = collect(selectedId, children,depth);
    const hidden = project.relations.filter(r => r.source===selectedId || r.target===selectedId);
    for (const id of up.keys()) down.delete(id);
    return { up, down, hidden };
  }, [children, graph.dependencies, selectedId, depth, project.relations]);

  const filtered = useMemo(() => {
    const text = query.trim().toLocaleLowerCase();
    if (!text) return variables;
    return variables.filter(
      (node) =>
        node.label.toLocaleLowerCase().includes(text) ||
        node.name.toLocaleLowerCase().includes(text),
    );
  }, [query, variables]);

  const groups = useMemo(
    () =>
      Object.values(project.nodes)
        .filter((node) => node.kind === 'group')
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN')),
    [project.nodes],
  );

  const sections = useMemo(() => {
    const result = groups.map((group) => ({
      id: group.id,
      label: group.label,
      nodes: filtered.filter((node) => node.parentId === group.id),
    }));
    const root = filtered.filter(node => !node.parentId || project.nodes[node.parentId]?.kind !== 'group');
    return [...result.filter((section) => section.nodes.length > 0), { id: 'root', label: '未分组', nodes: root }]
      .filter((section) => section.nodes.length > 0);
  }, [filtered, groups, project.nodes]);

  const flow = useMemo(() => {
    if (!selectedId || !selected || !local) return { nodes: [] as Node[], edges: [] as Edge[] };
    const byColumn = new Map<number, NodeId[]>();
    const place = (id: NodeId, column: number) => {
      const list = byColumn.get(column) ?? [];
      if (!list.includes(id)) list.push(id);
      byColumn.set(column, list);
    };
    for (const [id, depth] of local.up) place(id, -depth);
    place(selectedId, 0);
    for (const [id, depth] of local.down) place(id, depth);

    const nodes: Node[] = [];
    const ids = new Set<NodeId>([selectedId, ...local.up.keys(), ...local.down.keys()]);
    for (const r of local.hidden) {
      const other = r.source === selectedId ? r.target : r.source;
      if (ids.has(other) || project.nodes[other]?.kind !== 'variable') continue;
      ids.add(other);
      place(other,1);
    }
    for (const [column, columnIds] of byColumn) {
      columnIds.sort((a, b) => {
        const na = project.nodes[a];
        const nb = project.nodes[b];
        return (na?.label ?? '').localeCompare(nb?.label ?? '', 'zh-CN');
      });
      columnIds.forEach((id, index) => {
        const node = project.nodes[id];
        if (!node || node.kind !== 'variable') return;
        const isCenter = id === selectedId;
        const isUp = local.up.has(id);
        const isDown = local.down.has(id);
        const border = isCenter ? '#58c4ff' : isUp ? '#7f93a8' : isDown ? '#8b7bff' : '#3a4658';
        nodes.push({
          id,
          targetPosition: Position.Left, sourcePosition: Position.Right,
          position: {
            x: 360 + column * COL_GAP,
            y: (index - (columnIds.length - 1) / 2) * ROW_GAP,
          },
          data: {
            label: quantityKind(node) + ' · ' +
              node.label + '\n' + (errors[id] ?? formatNumber(values[id],node.precision)) + (node.unit ?? ''),
          },
          style: {
            width: NODE_W,
            whiteSpace: 'pre-line',
            textAlign: 'left',
            fontSize: 12,
            lineHeight: 1.45,
            padding: '9px 11px',
            borderRadius: 9,
            border: `1px solid ${border}`,
            background: isCenter ? 'rgba(88,196,255,.16)' : isUp ? 'rgba(127,147,168,.12)' : 'rgba(139,123,255,.10)',
            color: 'var(--text-primary)',
          },
        });
      });
    }

    const edges: Edge[] = [];
    for (const [source, deps] of graph.dependencies) {
      if (!ids.has(source)) continue;
      for (const target of deps) {
        if (!ids.has(target)) continue;
        edges.push({
          id: 'd:' + target + '->' + source,
          source: target,
          target: source,
          markerEnd: { type: MarkerType.ArrowClosed, color:'#58c4ff' },
          style: { stroke: '#58c4ff', strokeWidth: 1.5 },
        });
      }
    }
    for (const r of local.hidden) {
      const other = r.source === selectedId ? r.target : r.source;
      if (!ids.has(other)) continue;
      const left = local.up.has(other);
      const stale = r.evidence && evidenceWarning(project, r.evidence);
      const color = stale ? '#ffc978' : r.evidence ? '#be9bff' : '#9faac0';
      edges.push({
        id:'i:' + r.id,source:left ? other : selectedId,target:left ? selectedId : other,
        label:stale ? '待复核' : r.stage === 'fit' ? '拟合' : r.stage === 'correlation' ? '相关' : '假设',
        style:{stroke:color,strokeWidth:2,strokeDasharray:r.stage === 'fit' && !stale ? '' : '4 4'},
        labelStyle:{fill:color},labelBgStyle:{fill:'#151327'}
      });
    }
    return { nodes, edges };
  }, [graph.dependencies, local, project.nodes, selected, selectedId, values, errors]);

  function choose(id: NodeId) {
    setSelectedId(id);
    selectNodes([id]);
  }

  function locateInCanvas() {
    if (!selectedId) return;
    const view = useViewStore.getState();
    let group = project.nodes[selectedId]?.parentId;
    const seen = new Set<string>();
    while (group && !seen.has(group)) {
      seen.add(group);
      if (view.viewState.groupCollapsed[group]) view.toggleGroup(group);
      group = project.nodes[group]?.parentId;
    }
    for (const b of project.bundles) if (b.memberIds.includes(selectedId)) view.setBundleCollapsed(b.id,false);
    selectNodes([selectedId]);
    setActiveTab('canvas');
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: listOpen ? 'min(32%,230px) minmax(0,1fr)' : 'minmax(0,1fr)', gap: 14, width: '100%', maxWidth: 1180, margin: '0 auto', height: 'calc(100vh - 260px)', minHeight: 520, maxHeight: 760 }}>
      {listOpen && (
      <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 12, background: 'var(--bg-panel)', overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: 10, borderBottom: '1px solid var(--border-subtle)', display: 'flex', gap: 6, alignItems: 'center' }}>
          <Button size="small" type="text" icon={<MenuFoldOutlined />} onClick={() => setListOpen(false)} title="收起列表" />
          <Input.Search
            allowClear
            style={{ flex: 1 }}
            placeholder="搜索量名 / 变量名"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div style={{ overflow: 'auto', padding: 8, flex: 1, minHeight: 0 }}>
          {sections.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的量" />
          ) : (
            sections.map((section) => (
              <div key={section.id} style={{ marginBottom: 10 }}>
                <div style={{ padding: '6px 8px', color: 'var(--text-muted)', fontSize: 11 }}>{section.label}</div>
                {section.nodes.map((node) => {
                  const active = node.id === selectedId;
                  const error = errors[node.id];
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => choose(node.id)}
                      style={{
                        width: '100%',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0,1fr) auto',
                        gap: 8,
                        alignItems: 'center',
                        padding: '7px 9px',
                        marginBottom: 2,
                        borderRadius: 7,
                        border: active ? '1px solid rgba(88,196,255,.55)' : '1px solid transparent',
                        background: active ? 'var(--accent-soft)' : 'transparent',
                        color: error ? 'var(--danger)' : 'var(--text-primary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ overflow: 'hidden' }}>
                        <span style={{ display: 'block', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.label}</span>
                        <span style={{ display: 'block', fontSize: 10, color: 'var(--text-muted)', fontFamily: 'ui-monospace, Menlo, monospace' }}>{node.name}</span>
                      </span>
                      <span style={{ fontSize: 11, fontFamily: 'ui-monospace, Menlo, monospace', color: error ? 'var(--danger)' : 'var(--text-secondary)' }}>
                        {error ? '错误' : formatNumber(values[node.id])}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </section>
      )}

      <section style={{ border: '1px solid var(--border-subtle)', borderRadius: 12, background: 'var(--bg-panel)', overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '11px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {selected ? selected.label : '选择一个量'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
              {selected ? `${selected.name} = ${formatNumber(values[selected.id])}` : '未选择变量'}
            </div>
          </div>
          <Segmented size="small" options={[1,2,3,5].map(value=>({value,label:value+' 层'}))}
            value={depth} onChange={value=>setDepth(Number(value))} />
          <Tag color="blue">上游</Tag>
          <Tag color="purple">下游</Tag>
          {!listOpen && (
            <Button size="small" type="text" icon={<MenuUnfoldOutlined />} onClick={() => setListOpen(true)} title="显示列表" />
          )}
          <Button size="small" icon={<AimOutlined />} disabled={!selectedId} onClick={locateInCanvas}>
            在画布中定位
          </Button>
        </div>
        {selected?.kind === 'variable' && selected.formula &&
          <div style={{padding:'8px 14px',overflowWrap:'anywhere',maxHeight:90,overflow:'auto'}}><code>{selected.formula}</code></div>}
        <div style={{ flex: 1, minHeight: 0 }}>
          {flow.nodes.length === 0 ? (
            <Empty style={{ marginTop: 90 }} description="选择一个量" />
          ) : (
            <ReactFlow
              key={selectedId + ':' + depth}
              nodes={flow.nodes}
              edges={flow.edges}
              fitView
              fitViewOptions={{ padding: 0.28 }}
              nodesDraggable={false}
              nodesConnectable={false}
              elementsSelectable
              onNodeClick={(_, node) => choose(node.id)}
              onEdgeClick={(_,edge)=>edge.id.startsWith('i:') ? useUiStore.getState().focusResearch(edge.id.slice(2))
                : useUiStore.getState().focusRelation(edge.target)}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
            </ReactFlow>
          )}
        </div>
      </section>
    </div>
  );
}
