import { describe, expect, it } from 'vitest';
import { createAttackExample } from '@/core/model/attackExample';
import { createTempoExample } from '@/core/research/tempoExample';
import { createCollectionNode, createEmptyProject, createVariableNode } from '@/core/model/factories';
import { evaluateProject } from '@/core/eval/projectEval';
import { parseProject } from '@/core/model/projectSchema';
import type { Project, VariableNode } from '@/core/model/types';
import { useProjectStore } from '@/stores/projectStore';
import { applyReview, exampleProposal, previewReview, readReview, reviewContext, reviewHash } from './review';

function byName(project: Project, name: string) {
  return Object.values(project.nodes).find(n => n.name === name) as VariableNode;
}
function all(project: Project, input: unknown) {
  const review = readReview(project, JSON.stringify(input), 'test');
  return previewReview(review, new Set(review.groups.map(g => g.id)));
}

describe('变更审查', () => {
  it('同名内置函数和自由变量分开追踪，不依赖节点插入顺序', () => {
    const p = createEmptyProject('计价');
    const input = createVariableNode('Min', {x:0,y:0}, {value:10});
    const output = createVariableNode('总价', {x:0,y:0}, {
      variableKind:'formula', role:'output', formula:'min * 2 + min(0, 3)',
    });
    const literal = createVariableNode('下限', {x:0,y:0}, {
      variableKind:'formula', formula:'let min = 5; min(7, min)',
    });
    p.nodes[output.id] = output;
    p.nodes[literal.id] = literal;
    p.nodes[input.id] = input;
    const edge = {source:input.id, target:output.id};
    const context = reviewContext(p);
    expect(context.dependencies).toEqual([edge]);
    expect(evaluateProject(p).values[literal.id]).toBe(5);
    const preview = all(p, context.example);
    expect(preview.problems).toEqual([]);
    expect(preview.impacts.find(i => i.output)).toMatchObject({
      oldValue:20, newValue:22, changed:true, direct:false,
    });
    expect(preview.impacts.map(i => i.id)).not.toContain(literal.id);
    const store = useProjectStore.getState();
    store.loadProject(p);
    store.runCommand('采纳', draft => applyReview(draft, preview));
    expect(evaluateProject(useProjectStore.getState().project).values[output.id]).toBe(22);
    store.undo();
    expect(evaluateProject(useProjectStore.getState().project).values[output.id]).toBe(20);
  });

  it('导出可复核的曲线和行公式，并标明作用域及间接影响，不导出原始行', () => {
    const p = createEmptyProject('计价');
    const input = createVariableNode('Max', {x:0,y:0}, {value:10});
    const rate = createVariableNode('费率', {x:0,y:0}, {variableKind:'curve'});
    rate.curve = {points:[{x:0,y:1},{x:1,y:2}], interpolation:'step', extrapolation:'clamp'};
    const lookup = createVariableNode('系数表', {x:0,y:0}, {variableKind:'table'});
    lookup.table = {keyColumn:'private-key', lookup:'exact', rows:[['private-row',3]], columns:[
      {id:'private-key', name:'类别', type:'string'}, {id:'private-id', name:'系数', type:'number'},
    ]};
    const items = createCollectionNode('费用', {x:0,y:0}, 'private-dataset', [
      {id:'private-index', name:'数量', label:'数量', role:'input', type:'number', sourceColumnId:'private-column'},
      {id:'private-fee', name:'单价', label:'单价', role:'derived', type:'number', unit:'元', formula:'费率(数量) * max'},
      {id:'private-total', name:'总价', label:'总价', role:'derived', type:'number', formula:'单价 * 数量'},
    ]);
    for (const node of [input, rate, lookup, items]) p.nodes[node.id] = node;
    const context = reviewContext(p);
    expect(context.nodes.find(n => n.id === rate.id)?.curve).toEqual(rate.curve);
    expect(context.nodes.find(n => n.id === lookup.id)?.table).toMatchObject({lookup:'exact',keyColumn:'类别',rowCount:1});
    const f = context.collections[0]!.fields[1]!;
    expect(f).toMatchObject({name:'单价', formula:'费率(数量) * max', unit:'元', fieldDependencies:['数量']});
    expect(new Set(f.globalDependencies)).toEqual(new Set([input.id, rate.id]));
    expect(context.collections[0]!.fields[2]!.fieldDependencies).toEqual(['单价','数量']);
    expect(JSON.stringify(context)).not.toContain('private-');
    const preview = all(p, context.example);
    expect(preview.unverified).toEqual(['费用 · 单价、总价']);
  });

  it('保留变量与函数同名时的新增和移除依赖', () => {
    const p = createEmptyProject();
    const x = createVariableNode('Max', {x:0,y:0}, {value:1});
    const y = createVariableNode('价格', {x:0,y:0}, {variableKind:'formula', formula:'max(3, 4)'});
    p.nodes[x.id] = x;
    p.nodes[y.id] = y;
    const next = structuredClone(p);
    byName(next,'价格').formula = 'max(3, max)';
    expect(all(p, next).added).toEqual(['Max → 价格']);
    expect(all(next, p).removed).toEqual(['Max → 价格']);
  });

  it('同组试算，取消无副作用，影响保留不变的下游项', () => {
    const p = createAttackExample();
    const demo = exampleProposal(p);
    const source = JSON.stringify(p);
    const both = all(p, demo);
    expect(both.impacts.find(i => i.output)).toMatchObject({ oldValue: 33, newValue: 33, changed: false });
    const first = previewReview(both.review, new Set([both.review.groups[0]!.id]));
    expect(first.impacts.find(i => i.output)).toMatchObject({ oldValue: 33, newValue: 36, direct: false });
    expect(previewReview(both.review, new Set()).impacts).toEqual([]);
    expect(JSON.stringify(p)).toBe(source);
    demo.changes.forEach(change => { change.group = '一起改'; });
    expect(all(p, demo).review.groups).toHaveLength(1);
  });

  it('旧基线、错项目、漏字段、重复项、观测值和额外字段均拒绝', () => {
    const p = createAttackExample();
    const demo = exampleProposal(p);
    const action = demo.changes[0]!;
    for (const changes of [
      [{ ...action, before: 33 }], [{ ...action, after: undefined }], [{ ...action, after: '7' }],
      [{ ...action, field: 'formula' }], [action, action], [{ ...action, unrelated: true }],
      [{ ...action, nodeId: 'no-such-node' }], [{ ...action, nodeId: 'constructor' }],
    ]) expect(() => all(p, { ...demo, changes })).toThrow();
    expect(() => all(p, { ...demo, projectId: 'other' })).toThrow(/基线/);
    const n = byName(p, '攻击力');
    n.name = '输出';
    expect(() => all(p, demo)).toThrow(/基线/);
    n.observation = { datasetId: 'ds', datasetHash: 'h', columnId: 'c', metric: 'avg', validCount: 3, totalCount: 4 };
    expect(() => all(p, { ...demo, baseHash: reviewHash(p) })).toThrow(/输入常量/);
    expect(reviewContext(p).nodes.find(node => node.id === n.id)?.editable).toEqual(['description']);
  });

  it('整文件只读取支持的修改，保留本地变量身份、数据源与视图', () => {
    const p = createAttackExample();
    p.datasets.push({
      id: 'ds', name: 'test.csv', format: 'csv', storage: 'blob', blobKey: 'local-blob',
      parserVersion: '1', rawBytesHash: 'a', parseParamsHash: 'b', contentHash: 'c',
      outputDigest: 'd', columns: [], rowCount: 3, datasetHash: 'e', createdAt: 1,
    });
    p.views.push({ id: 'mv', name: '总数', datasetId: 'ds', filters: [], groupBy: [], metrics: [],
      schemaHash: 'hash', status: 'active', createdAt: 1, updatedAt: 1 });
    const other = structuredClone(p);
    other.id = 'another';
    const change = byName(other, '单次伤害');
    change.description = '新计算';
    change.formula = '攻击力 * 2 + 行动点';
    change.position.x += 100;
    byName(other, '目标防御').value = 0;
    other.datasets = [];
    other.views = [];
    const extra = createVariableNode('新增', { x: 0, y: 0 });
    other.nodes[extra.id] = extra;
    const preview = all(p, { format: 'numlab', project: other });
    expect(preview.review.excluded).toEqual(expect.arrayContaining([
      expect.stringContaining('新增'), '项目字段 · datasets', '项目字段 · views',
    ]));
    expect(preview.added).toContain('行动点 → 单次伤害');
    expect(preview.removed).toContain('目标防御 → 单次伤害');
    expect(preview.impacts.find(i => i.output)?.newValue).toBe(108);
    const store = useProjectStore;
    store.getState().loadProject(p);
    store.getState().runCommand('采纳', draft => applyReview(draft, preview));
    const result = store.getState().project;
    expect(result.id).toBe(p.id);
    expect(result.datasets).toBe(p.datasets);
    expect(result.views).toBe(p.views);
    expect(result.nodes[extra.id]).toBeUndefined();
    expect(result.nodes[change.id]?.position.x).toBe(p.nodes[change.id]!.position.x);
    expect(result.reviewHistory?.[0]?.changes).toHaveLength(3);
    expect(parseProject(JSON.parse(JSON.stringify(result))).reviewHistory).toEqual(result.reviewHistory);
    expect(store.getState().undoStack).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().project).toEqual(p);
    store.getState().redo();
    expect(store.getState().project).toEqual(result);
    expect(evaluateProject(result).values[byName(p, '回合伤害').id]).toBe(108);
  });

  it('不能通过同名新 ID 改绑公式；单位不一致时不覆盖常量', () => {
    const p = createAttackExample();
    const candidate = structuredClone(p);
    const attack = byName(candidate, '攻击力');
    delete candidate.nodes[attack.id];
    candidate.nodes.id2 = { ...attack, id: 'id2' };
    byName(candidate, '单次伤害').formula = '攻击力 * 2';
    byName(candidate, '目标防御').unit = '%';
    byName(candidate, '目标防御').value = 7;
    const preview = all(p, candidate);
    expect(preview.changes).toEqual([]);
    expect(preview.review.excluded.join(' ')).toMatch(/新增.*引用未对齐|引用未对齐.*新增/);
    expect(preview.review.excluded.join(' ')).toContain('删除');
  });

  it('环、非法表达式和除零均只显示错误，禁止提交', () => {
    const p = createAttackExample();
    const target = byName(p, '单次伤害');
    for (const after of ['回合伤害', 'max(', '不存在的名称 + 1', '1/0']) {
      const preview = all(p, { ...exampleProposal(p), changes: [
        { nodeId: target.id, field: 'formula', before: target.formula, after },
      ] });
      expect(preview.problems.length).toBeGreaterThan(0);
      expect(() => applyReview(p, preview)).toThrow();
    }
  });

  it('即使预览后只改说明，也会在应用时检查基线', () => {
    const project = createAttackExample();
    const preview = all(project, exampleProposal(project));
    project.description = '新的设计';
    expect(() => applyReview(project, preview)).toThrow(/基线/);
    expect(byName(project, '攻击力').value).toBe(15);
    expect(project.reviewHistory).toBeUndefined();
  });

  it('单独导出计算方向和非因果的样本摘要，不输出文件名、列标识或关联笔记', () => {
    const p = createTempoExample();
    const r = p.relations[0]!;
    r.evidence!.datasetName = 'private.csv';
    r.evidence!.xColumnId = 'private_column';
    r.note = 'private_note';
    const result = reviewContext(p);
    expect(result.dependencies).toContainEqual({source: r.source, target: byName(p, '理论TTK').id});
    expect(result.dependencies).not.toContainEqual({source: r.source, target: r.target});
    expect(result.associations).toMatchObject([{
      x: r.source, y: r.target, stage: 'fit',
      sample: { origin: 'simulation', valid: 36, fit: { r2: r.evidence!.r2 } },
    }]);
    expect(JSON.stringify(result)).not.toContain('private');
    r.evidence!.datasetId = 'missing-source';
    expect(reviewContext(p).associations[0]!.sample!.warning).toContain('未绑定');
  });

  it('导出的示例可直接试算，且不输出数据源和历史详情', () => {
    const p = createAttackExample();
    p.reviewHistory = [{ id: 'abc', source: 'sensitive', summary: '私有', at: 10, changes: [] }];
    const context = reviewContext(p);
    expect(context.baseHash).toBe(reviewHash(p));
    expect(JSON.stringify(context)).not.toContain('sensitive');
    expect(context).not.toHaveProperty('datasets');
    expect(all(p, context.example).problems).toEqual([]);
  });
});
