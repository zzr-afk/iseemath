import { projectWarnings } from '@/core/model/health';
import { prepareEvaluation } from '@/core/eval/projectEval';
import { rangeAround, scanPoints } from '@/core/eval/scan';
import ParameterSlider, { type ChartRequest } from '@/features/compare/ParameterSlider';
import { computeEvalHash } from '@/core/eval/hash';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Tooltip } from 'antd';
import {
  ApartmentOutlined,
  ExperimentFilled,
  DiffOutlined,
  BarChartOutlined,
  UnorderedListOutlined,
  DeploymentUnitOutlined,
  ExperimentOutlined,
  RedoOutlined,
  UndoOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { editorOwnsKey } from '@/utils/keyboard';
import CalculationPanel from '@/features/canvas/CalculationPanel';
import CanvasWorkspace from '@/features/canvas/CanvasWorkspace';
import DataListWorkspace from '@/features/list/DataListWorkspace';
import VariableTree from '@/features/tree/VariableTree';
import InspectorPanel from '@/features/inspector/InspectorPanel';
import ProjectMenu from '@/features/project/ProjectMenu';
import BundlePanel from '@/features/bundle/BundlePanel';
import CollectionEditor from '@/features/collection/CollectionEditor';
import { useProjectStore } from '@/stores/projectStore';
import { deleteNode, dissolveBundle } from '@/core/model/commands';
import { useRuntimeStore } from '@/stores/runtimeStore';
import { useViewStore } from '@/stores/viewStore';
import { useUiStore, type WorkspaceTab } from '@/stores/uiStore';
import styles from './WorkspaceShell.module.css';

const ReviewWorkspace = lazy(() => import('@/features/review/ReviewWorkspace'));
const ResearchWorkspace = lazy(() => import('@/features/research/ResearchWorkspace'));
const LogWorkspace = lazy(() => import('@/features/logs/LogWorkspace'));
const CompareWorkspace = lazy(() => import('@/features/compare/CompareWorkspace'));
const RelationsPanel = lazy(() => import('@/features/relations/RelationsPanel'));
const TABS: { key: WorkspaceTab; label: string; icon: ReactNode }[] = [
  { key: 'canvas', label: '建模画布', icon: <ApartmentOutlined /> },
  { key: 'data', label: '数据列表', icon: <UnorderedListOutlined /> },
  { key: 'relations', label: '关系结构', icon: <DeploymentUnitOutlined /> },
  { key: 'logs', label: '日志分析', icon: <BarChartOutlined /> },
  { key: 'research', label: '关联研究', icon: <ExperimentFilled /> },
  { key: 'compare', label: '对比分析', icon: <ExperimentOutlined /> },
  { key: 'review', label: '变更审查', icon: <DiffOutlined /> },
];

export default function WorkspaceShell() {
  const project = useProjectStore((state) => state.project);
  const undoStack = useProjectStore((state) => state.undoStack);
  const redoStack = useProjectStore((state) => state.redoStack);
  const undo = useProjectStore((state) => state.undo);
  const redo = useProjectStore((state) => state.redo);
  const selectedNodeIds = useUiStore((state) => state.selectedNodeIds);
  const selectedBundleId = useUiStore((state) => state.selectedBundleId);
  const selectNodes = useUiStore((state) => state.selectNodes);
  const selectBundle = useUiStore((state) => state.selectBundle);
  const setBundleCollapsed = useViewStore((state) => state.setBundleCollapsed);
  const activeTab = useUiStore((state) => state.activeTab);
  const setActiveTab = useUiStore((state) => state.setActiveTab);
  const focusedRelationId = useUiStore((state) => state.focusedRelationId);
  const relationFocusNonce = useUiStore((state) => state.relationFocusNonce);
  const runCommand = useProjectStore((state) => state.runCommand);
  const model = useMemo(() => prepareEvaluation(project), [project]);
  const evaluation = useMemo(() => model.run(), [model]);
  const errors = evaluation.errors;
  useEffect(() => {
    useRuntimeStore.getState().publishEvaluation(computeEvalHash(project), evaluation.values, evaluation.errors);
  }, [project, evaluation]);
  const readOnly = useProjectStore((state) => state.readOnly);

  const nodes = Object.values(project.nodes);
  const quantityCount = nodes.filter((node) => node.kind === 'variable').length;
  const relationCount = nodes.filter(
    (node) => node.kind === 'variable' && node.variableKind === 'formula',
  ).length;
  const problemEntries = Object.entries(errors).filter(([, message]) => Boolean(message));
  const warnings = useMemo(() => projectWarnings(project), [project]);
  const problemCount = problemEntries.length + warnings.length;
  const observedCount = nodes.filter(node => node.kind === 'variable' && node.observation).length;
  const freeCount = nodes.filter(node => node.kind === 'variable' && node.variableKind === 'constant' && !node.observation).length;
  const [baseline, setBaseline] = useState<{id: string; values: typeof evaluation.values}>();
  const [pendingReviewId, setPendingReviewId] = useState<string>();
  const reference = baseline?.id === project.id ? baseline.values : undefined;
  // The override is local to the active selection. Published values and exports stay committed.
  const selected = activeTab === 'canvas' && !selectedBundleId && selectedNodeIds.length === 1
    ? project.nodes[selectedNodeIds[0]!] : undefined;
  const input = selected?.kind === 'variable' && selected.variableKind === 'constant'
    && !selected.observation && Number.isFinite(selected.value) ? selected : undefined;
  const [trial, setTrial] = useState<{project: typeof project; id: string; value: number}>();
  const [chart, setChart] = useState<ChartRequest & {project: typeof project}>();
  useEffect(() => { setTrial(undefined); }, [project, input?.id]);
  useEffect(() => { if (activeTab !== 'compare') setChart(undefined); }, [activeTab, project.id]);
  const points = useMemo(() => {
    if (!input) return [];
    const preset = project.scanPreset;
    if (preset?.input === input.id) {
      try {
        const grid = scanPoints(preset);
        if (grid.length > 1) return grid;
      } catch { /* An obsolete preset should not disable canvas preview. */ }
    }
    return scanPoints(rangeAround(input.value!));
  }, [project.scanPreset, input]);
  const activeTrial = trial && trial.project === project && trial.id === input?.id ? trial : undefined;
  const canvasEvaluation = useMemo(() => activeTrial ? model.run(activeTrial) : evaluation,
    [activeTrial, model, evaluation]);
  const canvasReference = activeTrial ? evaluation.values : reference;
  const slider = input && <ParameterSlider project={project} input={input.id} points={points} x={activeTrial?.value}
    onChange={value => setTrial(value !== undefined && value !== input.value
      ? {project, id:input.id, value} : undefined)}
    onChart={() => {
      setChart({project, input:input.id, x:activeTrial?.value});
      setActiveTab('compare');
    }} />;
  useEffect(() => {
    setBaseline(undefined);
    setPendingReviewId(undefined);
    useUiStore.setState({selectedNodeIds: [], selectedBundleId: null, focusedRelationId: null, focusedResearchId: null, editingCollectionId: null});
  }, [project.id]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (editorOwnsKey(event) || readOnly || document.querySelector('.ant-modal-wrap:not([style*="display: none"])')) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        activeTab === 'canvas' && (selectedNodeIds.length > 0 || selectedBundleId)
      ) {
        event.preventDefault();
        if (selectedBundleId) {
          runCommand('解散折叠包', (draft) => dissolveBundle(draft, selectedBundleId));
          setBundleCollapsed(selectedBundleId, false);
          selectBundle(null);
          return;
        }
        runCommand('删除节点', (draft) => {
          for (const nodeId of selectedNodeIds) deleteNode(draft, nodeId);
        });
        selectNodes([]);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    activeTab,
    readOnly,
    undo,
    redo,
    selectedNodeIds,
    selectedBundleId,
    runCommand,
    selectNodes,
    selectBundle,
    setBundleCollapsed,
  ]);

  // Clicking a dependency arrow focuses its row; make sure the relations
  // workspace is the one on screen when that happens.
  useEffect(() => {
    if (focusedRelationId) setActiveTab('relations');
  }, [focusedRelationId, relationFocusNonce, setActiveTab]);

  const tabCount = (key: WorkspaceTab): string | null => {
    if (key === 'research' && project.relations.length) return project.relations.length + ' 条';
    if (key === 'canvas') return quantityCount + ' 个量';
    if (key === 'relations') return `${relationCount} 条关系`;
    if (key === 'logs') return project.datasets.length > 0 ? `${project.datasets.length} 个数据集` : null;
    return null;
  };

  return (
    <div className={styles.shell}>
      <div className={styles.page}>
        <header className={styles.topbar}>
          <div className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">∑</span>
            <div>
              <h1>iseemath</h1>
            </div>
          </div>

          <div className={styles.topActions}>
            <span className={styles.projectName} title="当前项目">
              {project.name}
            </span>
            <ProjectMenu />
            <Tooltip title="撤销 Ctrl+Z">
              <Button
                type="text"
                size="small"
                icon={<UndoOutlined />}
                disabled={undoStack.length === 0 || readOnly}
                onClick={undo}
              />
            </Tooltip>
            <Tooltip title="重做 Ctrl+Shift+Z">
              <Button
                type="text"
                size="small"
                icon={<RedoOutlined />}
                disabled={redoStack.length === 0 || readOnly}
                onClick={redo}
              />
            </Tooltip>
            <button
              type="button"
              className={`${styles.problemPill} ${problemCount > 0 ? styles.problemPillBad : ''}`}
              title={problemCount > 0 ? '查看问题' : '标量通过'}
              onClick={() => setActiveTab('relations')}
            >
              {problemCount > 0 ? <WarningOutlined /> : <span className={styles.okDot} />}
              {problemCount > 0 ? `${problemCount} 个问题` : '标量通过'}
            </button>
          </div>
        </header>

        {readOnly && (
          <div className={styles.readOnlyBar}>
            本页为只读：另一个标签页正在编辑该项目。关闭对方标签页后本页会自动接管。
          </div>
        )}

        <nav className={styles.tabs}>
          {TABS.map((tab) => {
            const count = tabCount(tab.key);
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                className={`${styles.tab} ${active ? styles.tabActive : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.icon}
                {tab.label}
                {count ? <span className={styles.tabCount}>{count}</span> : null}
                {tab.key === 'relations' && problemCount > 0 ? (
                  <span className={`${styles.tabCount} ${styles.tabCountBad}`}>{problemCount}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <main className={styles.main}>
          <Suspense fallback={<div className={styles.emptyNote}>加载中…</div>}>
          {activeTab === 'canvas' && (
            <div className={styles.stack}>
              <section className={styles.panel}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>建模画布</h2>
                  </div>
                  <div className={styles.panelActions}>
                    <span className={styles.badge}>输入 {freeCount}</span>
                    <span className={styles.badge}>派生 {relationCount}</span>
                    <span className={styles.badge}>观测 {observedCount}</span>
                    <Button size="small" onClick={() => setActiveTab('research')}>研究关联</Button>
                    <Button type="primary" size="small" onClick={() => setActiveTab('review')}>审查修改</Button>
                  </div>
                </div>
                <div className={styles.modelGrid}>
                  <div className={styles.canvasStage}>
                    <CanvasWorkspace key={project.id} evaluation={canvasEvaluation} reference={canvasReference}
                      previewing={!!activeTrial}
                      onBaseline={enabled => setBaseline(enabled ? {id: project.id, values: evaluation.values} : undefined)} />
                  </div>
                  <aside className={styles.modelSidebar}>
                    <CalculationPanel project={project} evaluation={canvasEvaluation} reference={canvasReference} slider={slider} />
                    {(selectedNodeIds.length > 0 || selectedBundleId) && <details key={selectedNodeIds.join(',') || selectedBundleId}
                      open={!!selectedBundleId || selectedNodeIds.length !== 1 || project.nodes[selectedNodeIds[0]!]?.kind !== 'variable'}>
                      <summary>编辑属性</summary>
                      <InspectorPanel />
                    </details>}
                    <details><summary>变量与分组</summary><VariableTree /></details>
                    <details><summary>折叠包 · {project.bundles.length}</summary><BundlePanel /></details>
                  </aside>
                </div>
              </section>


            </div>
          )}

          {activeTab === 'data' && (
            <div className={styles.stack}>
              <section className={styles.panel}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>数据列表与局域关系</h2>
                  </div>
                </div>
                <div className={styles.panelBody}>
                  <DataListWorkspace />
                </div>
              </section>
            </div>
          )}

          {activeTab === 'relations' && (
            <div className={styles.stack}>
              <section className={`${styles.panel} ${styles.panelTall}`}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>关系结构</h2>
                  </div>
                  <div className={styles.panelActions}>
                    <span className={styles.badge}>{relationCount} 条关系</span>
                    <span className={styles.badge}>
                      {freeCount} 个输入 · {observedCount} 个观测
                    </span>
                  </div>
                </div>
                <div className={styles.fillBody}>
                  <RelationsPanel />
                </div>
              </section>

              <section className={styles.panel}>
                <div className={styles.panelHead}>
                  <div>
                    <h2>问题</h2>
                  </div>
                  <span className={styles.badge}>{problemCount} 个</span>
                </div>
                {problemCount === 0 ? (
                  <div className={styles.emptyNote}>标量求值通过。数据表的逐行检查可在表内运行。</div>
                ) : (
                  <ul className={styles.problemList}>
                    {warnings.map((item, i) => <li key={'warning-' + i}>
                      <button type="button" onClick={() => {
                        if (item.table) useUiStore.getState().setEditingCollectionId(item.table);
                        else if (item.relation) useUiStore.getState().focusResearch(item.relation);
                        else setActiveTab('logs');
                      }}>{item.message}</button>
                    </li>)}
                    {problemEntries.map(([nodeId, message]) => {
                      const node = project.nodes[nodeId];
                      return (
                        <li key={nodeId}>
                          <button
                            type="button"
                            onClick={() => {
                              selectNodes([nodeId]);
                              setActiveTab('canvas');
                            }}
                          >
                            <span className={styles.problemName}>{node?.label ?? nodeId}</span>
                            <span className={styles.problemMessage}>{message}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {activeTab === 'logs' && (
            <section className={`${styles.panel} ${styles.panelTall}`}>
              <div className={styles.panelHead}>
                <div>
                  <h2>日志分析</h2>
                </div>
              </div>
              <div className={styles.logsBody}>
                <LogWorkspace key={project.id} />
              </div>
            </section>
          )}

          {activeTab === 'research' && <section className={styles.panel}><ResearchWorkspace key={project.id} /></section>}
          {(activeTab === 'review' || pendingReviewId === project.id) && (
            <section className={styles.panel} style={activeTab === 'review' ? undefined : {display: 'none'}}>
              <ReviewWorkspace key={project.id} onPendingChange={setPendingReviewId} />
            </section>
          )}
          {activeTab === 'compare' && (
            <section className={styles.panel}>
              <CompareWorkspace key={project.id} project={project} request={chart?.project === project ? chart : undefined} edges={evaluation.dependencyEdges} />
            </section>
          )}
          </Suspense>
        </main>
      </div>
      <CollectionEditor />
    </div>
  );
}
