import { addInfluence, addVariableNode } from '@/core/model/commands';
import { createVariableNode } from '@/core/model/factories';
import type { Observation, Project, Relation, RelationEvidence, VariableNode } from '@/core/model/types';

export type Stage = NonNullable<Relation['stage']>;
export type AssociationDraft = {
  id?: string;
  source: string | null;
  target: string | null;
  stage: Stage;
  label: string;
  note: string;
  author: string;
  sample?: { evidence: RelationEvidence; meanX: number; meanY: number };
  refresh?: boolean;
};

export function pairedObservation(e: RelationEvidence, axis: 'x' | 'y'): Observation {
  return {
    datasetId: e.datasetId, datasetName: e.datasetName, datasetHash: e.datasetHash,
    columnId: axis === 'x' ? e.xColumnId : e.yColumnId,
    divisorColumnId: axis === 'x' ? e.divisorColumnId : undefined,
    pairedColumnId: axis === 'x' ? e.yColumnId : e.xColumnId,
    pairedDivisorColumnId: axis === 'y' ? e.divisorColumnId : undefined,
    metric: 'avg', validCount: e.count, totalCount: e.total,
  };
}

function uniqueName(project: Project, label: string) {
  const prefix = '观测_' + label.replace(/[^\p{L}\p{N}_]+/gu, '_').slice(0, 25);
  const used = new Set<string>();
  for (const node of Object.values(project.nodes)) {
    used.add(node.name.toLocaleLowerCase());
    if (node.kind === 'collection') {
      for (const field of node.fields) used.add(field.name.toLocaleLowerCase());
    }
  }
  let name = prefix, index = 1;
  while (used.has(name.toLocaleLowerCase())) name = prefix + '_' + ++index;
  return name;
}

export function requiresRefresh(
  node: VariableNode, observation: Observation, value: number,
): boolean {
  const old = node.observation;
  if (!old) return false;
  if (old.datasetId !== observation.datasetId ||
      old.columnId !== observation.columnId ||
      old.divisorColumnId !== observation.divisorColumnId ||
      old.pairedColumnId !== observation.pairedColumnId ||
      old.pairedDivisorColumnId !== observation.pairedDivisorColumnId ||
      old.metric !== 'avg') {
    throw new Error('观测量的原始字段或配对方式与所选数据不同，请为新口径另建关联。');
  }
  return old.datasetHash !== observation.datasetHash || old.totalCount !== observation.totalCount ||
    old.validCount !== observation.validCount || node.value !== value;
}

function endpoint(
  project: Project, draft: AssociationDraft, axis: 'x' | 'y', y: number,
): string {
  const id = axis === 'x' ? draft.source : draft.target;
  const node = id ? project.nodes[id] : undefined;
  if (id && !node) throw new Error('关联端点已删除，请重新选择。');
  if (!draft.sample || draft.stage === 'hypothesis') {
    if (!node) throw new Error('请为假设选择两个已有节点。');
    return node.id;
  }
  const { evidence: e, meanX, meanY } = draft.sample;
  const value = axis === 'x' ? meanX : meanY;
  if (!Number.isFinite(value)) throw new Error('观测均值超出范围。');
  const observation = pairedObservation(e, axis);
  if (node) {
    if (node.kind !== 'variable' || !['constant', 'formula'].includes(node.variableKind)) {
      throw new Error('统计关联只支持已有标量或新建观测量。');
    }
    if (requiresRefresh(node, observation, value)) {
      if (!draft.refresh) throw new Error('请确认是否刷新观测量。');
      node.value = value;
      node.observation = observation;
      node.updatedAt = Date.now();
    }
    return node.id;
  }
  const name = uniqueName(project, axis === 'x' ? e.xLabel : e.yLabel);
  const created = createVariableNode(name, { x: axis === 'x' ? 0 : 354, y }, { value, role: 'output' });
  created.label = ((axis === 'x' ? e.xLabel : e.yLabel) + ' · 均值').slice(0, 256);
  created.observation = observation;
  created.description = ('按 ' + e.datasetName + ' 的有效配对取均值。X 为 ' + e.xLabel + '，Y 为 ' + e.yLabel).slice(0, 4096);
  addVariableNode(project, created);
  return created.id;
}

/** Run inside one store command so new observations and their edge undo together. */
export function saveAssociation(project: Project, draft: AssociationDraft): string {
  let relation = draft.id ? project.relations.find(r => r.id === draft.id) : undefined;
  if (draft.id && (!relation || relation.source !== draft.source || relation.target !== draft.target)) {
    throw new Error('关联已删除或端点已变更，请重新选择。');
  }
  if (draft.stage !== 'hypothesis' && !draft.sample) throw new Error('请先完成统计。');
  if (!draft.source || !draft.target) {
    const e = draft.sample?.evidence;
    if (!e || draft.stage === 'hypothesis') throw new Error('请先选择两个端点。');
  }
  const y = Object.values(project.nodes).reduce((v, n) => Math.max(v, n.position.y + 180), 0);
  const source = endpoint(project, draft, 'x', y);
  const target = endpoint(project, draft, 'y', y);
  if (source === target) throw new Error('请选择两个不同的端点。');
  if (!relation) {
    if (project.relations.some(r => r.source === target && r.target === source)) {
      throw new Error('同一对节点已有隐藏关联，请在已有记录上继续研究。');
    }
    relation = addInfluence(project, source, target);
  }
  relation.stage = draft.stage;
  relation.label = draft.label.trim().slice(0, 256) || undefined;
  relation.note = draft.note.trim().slice(0, 2048) || undefined;
  relation.author = draft.author.trim().slice(0, 128) || undefined;
  relation.evidence = draft.stage === 'hypothesis' ? undefined : draft.sample?.evidence;
  project.updatedAt = Date.now();
  return relation.id;
}
