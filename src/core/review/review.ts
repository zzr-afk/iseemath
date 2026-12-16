import { nanoid } from 'nanoid';
import { z } from 'zod';
import { analyzeCollectionFields } from '@/core/model/collection';
import { hashString, stableStringify, EVAL_VERSION } from '@/core/eval/hash';
import { evaluateProject, type ProjectEvaluation } from '@/core/eval/projectEval';
import { buildDependencyGraph } from '@/core/graph/dependency';
import { validateProject } from '@/core/model/invariants';
import { evidenceWarning } from '@/core/model/health';
import { MAX_FORMULA_LENGTH, MAX_IMPORT_BYTES, parseProject } from '@/core/model/projectSchema';
import type { Project, VariableNode } from '@/core/model/types';

const MAX_CHANGES = 1000;
const identity = { nodeId: z.string().min(1).max(64), group: z.string().trim().min(1).max(120).optional() };
const formula = z.string().max(MAX_FORMULA_LENGTH);
const description = z.string().max(4096);
const number = z.number().finite();
const changeSchema = z.discriminatedUnion('field', [
  z.object({ ...identity, field: z.literal('value'), before: number, after: number }).strict(),
  z.object({ ...identity, field: z.literal('formula'), before: formula, after: formula }).strict(),
  z.object({ ...identity, field: z.literal('description'), before: description, after: description }).strict(),
]);
const proposalSchema = z.object({
  format: z.literal('iseemath-proposal'),
  version: z.literal(1),
  projectId: z.string().min(1),
  baseHash: z.string().min(1),
  summary: z.string().trim().max(400).optional(),
  changes: z.array(changeSchema).min(1).max(MAX_CHANGES),
}).strict();

export type Change = z.infer<typeof changeSchema>;
export interface ChangeGroup {
  id: string;
  name: string;
  changes: Change[];
}
export interface Review {
  base: Project;
  baseHash: string;
  source: string;
  kind: 'proposal' | 'snapshot';
  summary: string;
  groups: ChangeGroup[];
  excluded: string[];
}

// The cache hash alone does not cover units, descriptions, symbols or data sources.
// This token detects stale edits. It is not an authentication mechanism.
export function reviewHash(project: Project): string {
  return hashString(stableStringify({ version: EVAL_VERSION, project }));
}

function checkChange(project: Project, change: Change) {
  const node = project.nodes[change.nodeId];
  if (!Object.hasOwn(project.nodes, change.nodeId) || node?.kind !== 'variable') {
    throw Error('找不到数值节点 ' + change.nodeId);
  }
  if (change.field === 'value' && (node.variableKind !== 'constant' || node.observation)) {
    throw Error(node.name + ' 不是可修改的输入常量');
  }
  if (change.field === 'formula' && node.variableKind !== 'formula') {
    throw Error(node.name + ' 不是可修改的派生公式');
  }
  const current = change.field === 'description' ? node.description ?? '' : node[change.field];
  if (current !== change.before) throw Error(node.name + ' 的旧值不匹配，请重新导出上下文');
}

function makeGroups(project: Project, changes: Change[]) {
  const groups = new Map<string, ChangeGroup>();
  const seen = new Set<string>();
  for (const change of changes) {
    checkChange(project, change);
    const key = change.nodeId + '/' + change.field;
    if (seen.has(key)) throw Error('提案重复修改同一字段 ' + key);
    seen.add(key);
    if (change.before === change.after) continue;
    const id = change.group ? 'group/' + change.group : 'node/' + change.nodeId;
    const group = groups.get(id) ?? { id, name: change.group ?? project.nodes[change.nodeId]!.name, changes: [] };
    group.changes.push(change);
    groups.set(id, group);
  }
  return Array.from(groups.values());
}

function compareSnapshot(project: Project, other: Project) {
  const changes: Change[] = [];
  const excluded: string[] = [];
  const invalid = validateProject(other);
  if (invalid.length) throw Error(invalid[0]);
  const names = new Map<string, string>();
  for (const node of Object.values(project.nodes)) {
    if (node.kind === 'variable') names.set(node.name.toLowerCase(), node.id);
  }
  const candidate = buildDependencyGraph(other);
  for (const [key, node] of Object.entries(other.nodes)) {
    if (key !== node.id) throw Error('节点 ID 与字典键不一致 ' + key);
    if (node.kind === 'variable' && node.variableKind === 'constant' && !Number.isFinite(node.value)) {
      throw Error('候选常量缺少数值 ' + node.name);
    }
    const local = project.nodes[key];
    if (!Object.hasOwn(project.nodes, key) || !local) {
      excluded.push('新增 ' + node.name + ' · ' + key);
      continue;
    }
    const keys = new Set<string>(['position', 'createdAt', 'updatedAt']);
    if (local.kind === 'variable' && node.kind === 'variable' &&
        local.variableKind === node.variableKind && local.name === node.name) {
      keys.add('description');
      if ((node.description ?? '') !== (local.description ?? '')) {
        changes.push({ nodeId: key, field: 'description', before: local.description ?? '', after: node.description ?? '' });
      }
      // A partial merge must never silently redirect a symbol to a different ID.
      if (node.unit === local.unit && !local.observation && !node.observation) {
        if (node.variableKind === 'formula' && node.formula !== local.formula) {
          const rebound = candidate.dependencies.get(key)?.some(id => {
            const target = other.nodes[id]!;
            const current = project.nodes[id];
            return names.get(target.name.toLowerCase()) !== id || target.kind !== 'variable' ||
              current?.kind !== 'variable' || current.unit !== target.unit || current.variableKind !== target.variableKind;
          });
          if (!rebound && !candidate.unresolved.has(key)) {
            changes.push({ nodeId: key, field: 'formula', before: local.formula ?? '', after: node.formula ?? '' });
            keys.add('formula');
          } else {
            excluded.push('公式引用未对齐或单位、类型有变化 · ' + node.name);
            keys.add('formula');
          }
        } else if (node.variableKind === 'constant' && local.value !== node.value && local.value !== undefined) {
          changes.push({ nodeId: key, field: 'value', before: local.value, after: node.value! });
          keys.add('value');
        }
      }
    }
    const fields = Object.keys({ ...node, ...local }).filter(k =>
      !keys.has(k) && stableStringify(node[k as keyof typeof node]) !== stableStringify(local[k as keyof typeof local]));
    if (fields.length) excluded.push(local.name + ' · ' + fields.join('、'));
  }
  for (const node of Object.values(project.nodes)) {
    if (!Object.hasOwn(other.nodes, node.id)) excluded.push('删除 ' + node.name + ' · ' + node.id);
  }
  const skipped = new Set(['id', 'nodes', 'createdAt', 'updatedAt', 'reviewHistory']);
  for (const key of Object.keys({ ...project, ...other }) as (keyof Project)[]) {
    if (!skipped.has(key) && stableStringify(project[key]) !== stableStringify(other[key])) {
      excluded.push('项目字段 · ' + key);
    }
  }
  return { changes, excluded };
}

export function readReview(project: Project, text: string, source: string): Review {
  if (text.length > MAX_IMPORT_BYTES || new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    throw Error('文件超过 50 MB');
  }
  let raw;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw Error('无法解析 JSON，请检查格式'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('需要项目或提案 JSON 对象');
  const baseHash = reviewHash(project);
  const base = { base: project, baseHash, source: source.slice(0, 160) };
  if (raw.format === 'iseemath-proposal') {
    const parsed = proposalSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      throw Error('提案格式错误 · ' + (issue.path.join('.') || '根对象') + ' · ' + issue.message);
    }
    const input = parsed.data;
    if (input.projectId !== project.id || input.baseHash !== baseHash) {
      throw Error('基线冲突，项目已更改或属于其他项目。请重新导出 AI 上下文。');
    }
    return { ...base, kind: 'proposal', summary: input.summary || '局部修改提案',
      groups: makeGroups(project, input.changes), excluded: [] };
  }
  if (raw.format === 'iseemath-context') throw Error('这是导出的上下文，请粘贴 AI 返回的提案或完整项目');
  if (raw.format !== undefined && raw.format !== 'numlab') throw Error('未知文件格式');
  const other = parseProject(raw.project ?? raw);
  const result = compareSnapshot(project, other);
  return { ...base, kind: 'snapshot', summary: ('对照项目 · ' + other.name).slice(0, 400),
    groups: makeGroups(project, result.changes), excluded: result.excluded };
}

function setChange(node: VariableNode, edit: Change) {
  if (edit.field === 'value') node.value = edit.after;
  else if (edit.field === 'formula') node.formula = edit.after;
  else node.description = edit.after;
}

function edgeDelta(before: ProjectEvaluation, after: ProjectEvaluation, project: Project) {
  const key = (edge: { source: string; target: string }) => JSON.stringify([edge.source, edge.target]);
  const previous = new Set(before.dependencyEdges.map(key));
  const label = (edge: { source: string; target: string }) =>
    project.nodes[edge.source]!.name + ' → ' + project.nodes[edge.target]!.name;
  return after.dependencyEdges.filter(edge => !previous.has(key(edge))).map(label);
}

/** Export model definitions, never source mappings, filenames or data rows. */
function collectionStructure(project: Project) {
  const nodes = Object.values(project.nodes);
  const globalIds = new Map(nodes.filter(n => n.kind === 'variable')
    .map(n => [n.name.toLocaleLowerCase(), n.id]));
  return nodes.filter(n => n.kind === 'collection').map(node => {
    const analysis = analyzeCollectionFields(node);
    const fieldNames = new Map(node.fields.map(f => [f.id, f.name]));
    const fields = node.fields.map(field => {
      const globalDependencies = new Set<string>();
      const unresolved: string[] = [];
      for (const name of analysis.unresolved.get(field.id) ?? []) {
        const id = globalIds.get(name.toLocaleLowerCase());
        if (id !== undefined) globalDependencies.add(id);
        else unresolved.push(name);
      }
      return {
        name: field.name, label: field.label, role: field.role, type: field.type, unit: field.unit,
        formula: field.role === 'derived' ? field.formula : undefined,
        fieldDependencies: (analysis.dependencies.get(field.id) ?? []).map(id => fieldNames.get(id)!),
        globalDependencies: [...globalDependencies],
        unresolved: unresolved.length ? unresolved : undefined,
        error: analysis.fieldErrors.get(field.id), missing: field.missing,
      };
    });
    return { id: node.id, name: node.name, dataMissing: node.dataMissing, fields };
  });
}

function affectedCollections(project: Project, affected: Set<string>) {
  if (!affected.size) return [];
  const unverified: string[] = [];
  for (const table of collectionStructure(project)) {
    const downstream = new Map<string, string[]>();
    const impacted = new Set<string>();
    for (const field of table.fields) {
      if (field.globalDependencies.some(id => affected.has(id))) impacted.add(field.name);
      for (const source of field.fieldDependencies) {
        const targets = downstream.get(source) ?? [];
        targets.push(field.name);
        downstream.set(source, targets);
      }
    }
    for (const name of impacted) {
      for (const target of downstream.get(name) ?? []) impacted.add(target);
    }
    if (impacted.size) unverified.push(table.name + ' · ' + [...impacted].join('、'));
  }
  return unverified;
}

export function previewReview(review: Review, selected: Set<string>) {
  const base = review.base;
  const next: Project = { ...base, nodes: { ...base.nodes } };
  const changes = review.groups.filter(group => selected.has(group.id)).flatMap(group => group.changes);
  const direct = new Set<string>();
  for (const change of changes) {
    const node = next.nodes[change.nodeId]!;
    if (node.kind !== 'variable') throw Error('找不到变更对象');
    const copy = { ...node };
    setChange(copy, change);
    next.nodes[node.id] = copy;
    if (change.field !== 'description') direct.add(node.id);
  }

  const before = evaluateProject(base);
  const after = evaluateProject(next);
  const problems = validateProject(next);
  if (changes.length > MAX_CHANGES) problems.push('单次最多采纳 1000 项，请减少勾选项');
  for (const [id, error] of Object.entries(after.errors)) {
    if (error) problems.push((next.nodes[id]?.name ?? id) + ' · ' + error);
  }

  const descendants = new Map<string, Set<string>>();
  for (const { source, target } of [...before.dependencyEdges, ...after.dependencyEdges]) {
    if (!descendants.has(source)) descendants.set(source, new Set());
    descendants.get(source)!.add(target);
  }
  const affected = new Set(direct);
  for (const id of affected) {
    for (const child of descendants.get(id) ?? []) affected.add(child);
  }

  const unverified = affectedCollections(next, affected);
  const impacts = [...affected].map(id => {
    const node = next.nodes[id] as VariableNode;
    const oldValue = before.values[id];
    const newValue = after.values[id];
    return { id, name: node.name, unit: node.unit, output: node.role === 'output', direct: direct.has(id),
      oldValue, newValue, oldError: before.errors[id], newError: after.errors[id],
      changed: oldValue !== newValue || before.errors[id] !== after.errors[id] };
  }).sort((a, b) => Number(b.changed) - Number(a.changed) || Number(b.output) - Number(a.output));

  return { review, next, changes, problems, impacts, unverified,
    added: edgeDelta(before, after, next), removed: edgeDelta(after, before, base) };
}

export type Preview = ReturnType<typeof previewReview>;

/** Called synchronously inside a single runCommand, never replace unrelated document fields. */
export function applyReview(draft: Project, preview: Preview) {
  const { review, changes, problems } = preview;
  if (!changes.length) throw Error('没有勾选修改');
  if (problems.length) throw Error(problems[0]);
  if (draft.id !== review.base.id || reviewHash(draft) !== review.baseHash) {
    throw Error('基线冲突，项目已更新。请重新审查。');
  }
  const at = Date.now();
  const entries = changes.map(edit => {
    checkChange(draft, edit);
    const node = draft.nodes[edit.nodeId] as VariableNode;
    setChange(node, edit);
    node.updatedAt = at;
    return { nodeId: node.id, name: node.name, field: edit.field,
      before: String(edit.before), after: String(edit.after) };
  });
  draft.updatedAt = at;
  draft.reviewHistory = [{ id: nanoid(), at, source: review.source, summary: review.summary, changes: entries },
    ...(draft.reviewHistory ?? []).slice(0, 49)];
}

export function exampleProposal(project: Project) {
  const inputs = Object.values(project.nodes).filter((n): n is VariableNode =>
    n.kind === 'variable' && n.variableKind === 'constant' && !n.observation && Number.isFinite(n.value));
  const sources = new Set(evaluateProject(project).dependencyEdges.map(e => e.source));
  const used = inputs.filter(n => sources.has(n.id));
  const examples = (used.length ? used : inputs).slice(0, 2);
  const changes = examples.map(n => {
    const after = n.value! + 1;
    return { nodeId: n.id, field: 'value', before: n.value!,
      after: after === n.value ? n.value! / 2 : after, group: '试调 ' + n.name };
  });
  return { format: 'iseemath-proposal', version: 1, projectId: project.id,
    baseHash: reviewHash(project), summary: '示例 · 试调输入并比较下游结果', changes };
}

export function reviewContext(project: Project) {
  const proposal = exampleProposal(project);
  const result = evaluateProject(project);
  const nodes = Object.values(project.nodes).filter(n => n.kind === 'variable').map(node => ({
    id: node.id, name: node.name, label: node.label, role: node.role, unit: node.unit,
    kind: node.observation ? 'observation' : node.variableKind, description: node.description ?? '',
    value: node.variableKind === 'constant' ? node.value : undefined,
    formula: node.variableKind === 'formula' ? node.formula : undefined,
    curve: node.variableKind === 'curve' ? node.curve : undefined,
    table: node.variableKind === 'table' && node.table ? {
      keyColumn: node.table.columns.find(c => c.id === node.table!.keyColumn)?.name,
      lookup: node.table.lookup, rowCount: node.table.rows.length,
      columns: node.table.columns.map(({ name, type }) => ({ name, type })),
    } : undefined,
    result: result.values[node.id], error: result.errors[node.id],
    editable: [node.variableKind === 'constant' && !node.observation ? 'value' :
      node.variableKind === 'formula' ? 'formula' : null, 'description'].filter(Boolean),
  }));
  const sharedIds = new Set(nodes.map(n => n.id));
  const associations = project.relations
    .filter(r => sharedIds.has(r.source) && sharedIds.has(r.target))
    .map(({source, target, stage = 'hypothesis', evidence: e}) => ({
      x: source, y: target, stage,
      // Keep file names, field identifiers, free-form notes and raw rows local.
      sample: !e || stage === 'hypothesis' ? undefined : {
        valid: e.count, total: e.total, r: e.r,
        origin: e.datasetId === 'builtin:tempo' ? 'simulation' : 'dataset',
        warning: evidenceWarning(project, e) ?? undefined,
        fit: stage === 'fit' ? {
          slope: e.slope, intercept: e.intercept, r2: e.r2, minX: e.minX, maxX: e.maxX,
        } : undefined,
      },
    }));
  const context = {
    format: 'iseemath-context', version: 1, projectId: project.id, baseHash: proposal.baseHash, nodes,
    dependencies: result.dependencyEdges, associations, collections: collectionStructure(project),
    instructions: '仅返回与 example 同格式的 JSON。将 example.changes 替换为用户要求的修改。'
      + '每项指定原 nodeId、field、精确 before、after、可选 group。同组一起审查。'
      + 'dependencies 是公式依赖，source 指向计算结果 target。associations 是假设或样本关联，不代表因果，不参与求值。'
      + 'collections 只读。fieldDependencies 是表内字段名，globalDependencies 是全局节点 ID。行数据和查找表内容未导出，无法据此验证各行结果。'
      + 'simulation 表示模拟样本。有 warning 的快照需复核。只改 editable 字段，观测值只读。'
      + '保留基线，避免额外字段。仅返回 JSON，勿用代码围栏。',
  };
  const fallback = nodes[0];
  if (!proposal.changes.length && fallback) {
    return { ...context, example: { ...proposal, summary: '示例 · 修改说明',
      changes: [{ nodeId: fallback.id, field: 'description', before: fallback.description, after: '补充说明' }] } };
  }
  if (!fallback) return {
    ...context, example: undefined, instructions: '仅有表结构可供分析，没有可提案修改的数值节点。',
  };
  return { ...context, example: proposal };
}
