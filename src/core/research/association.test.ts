import { describe, expect, it } from 'vitest';
import { evaluateProject } from '@/core/eval/projectEval';
import { buildColumnarTable } from '@/core/logs/parse';
import { createEmptyProject } from '@/core/model/factories';
import { parseProject } from '@/core/model/projectSchema';
import { validateProject } from '@/core/model/invariants';
import { useProjectStore } from '@/stores/projectStore';
import { analyzePair, axisLabels, compareEvidence, evidenceFrom } from './association';
import { saveAssociation, type AssociationDraft } from './record';
import { createTempoExample, tempoOrigin, tempoPair, tempoTable } from './tempoExample';

function ratio(rows: string[][]) {
  const table = buildColumnarTable([['numerator','denominator','y'], ...rows], { types: {0:'number',1:'number',2:'number'} });
  const [xColumnId, divisorColumnId, yColumnId] = table.columns.map(c => c.id);
  return analyzePair(table, { xColumnId: xColumnId!, divisorColumnId, yColumnId: yColumnId! });
}

function newRecord(): AssociationDraft {
  const stats = analyzePair(tempoTable, tempoPair);
  const evidence = evidenceFrom(tempoOrigin, tempoPair, axisLabels(tempoTable, tempoPair), stats);
  return {
    source: null, target: null, stage: 'fit', label: '模拟关联', note:'测试条件', author:'策划',
    sample: { evidence, meanX: stats.fit!.meanX, meanY: stats.fit!.meanY },
  };
}

describe('paired analysis', () => {
  it('uses finite pairs and records mutually exclusive exclusions', () => {
    const result = ratio([
      ['4','2','6'], ['6','2','4'], ['16','4','2'],
      ['12','0','5'], ['bad','1','10'], ['1','0',''], ['1e308','1e-300','1'],
    ]);
    expect(result).toMatchObject({ total: 7, count: 3, zeroDivisor: 1, missing: 2, overflow: 1 });
    expect(result.fit).toMatchObject({ slope: -2, intercept: 10, minX: 2, maxX: 4, meanX: 3, meanY: 4 });
    expect(result.fit!.r).toBeCloseTo(-1);
    expect(result.fit!.r2).toBeCloseTo(1);
    expect(result.points).toEqual([[2,6,1],[3,4,2],[4,2,3]]);
  });

  it('reports a zero coefficient when covariance vanishes and rejects undefined statistics', () => {
    const result = ratio([['-1','1','1'], ['0','1','0'], ['1','1','1']]);
    expect(result.fit!.r).toBeCloseTo(0);
    expect(result.fit!.r2).toBeCloseTo(0);
    const constant = ratio([['1','1','0'], ['2','2','1'], ['3','3','2']]);
    expect(constant.fit).toBeUndefined();
    expect(constant.problem).toMatch(/无定义/);
    const small = ratio([['1','1','-1'], ['0','1','1']]);
    expect(small.problem).toMatch(/少于/);
    expect(() => evidenceFrom(tempoOrigin, tempoPair, axisLabels(tempoTable,tempoPair), small)).toThrow();
  });

  it('prevents a missing column or a trivial self-correlation', () => {
    expect(() => analyzePair(tempoTable, {...tempoPair, divisorColumnId:'unknown'})).toThrow(/缺失/);
    expect(() => analyzePair(tempoTable, {
      xColumnId: tempoPair.xColumnId, yColumnId: tempoPair.xColumnId,
    })).toThrow(/不同/);
  });

  it('caps the plotted sample without dropping observations from the fit', () => {
    const rows = Array.from({ length: 12000 }, (_, i) => [String(i),'1',String(i * 3 + 2)]);
    const run = ratio(rows);
    expect(run.points).toHaveLength(1500);
    expect(run.points).toEqual(ratio(rows).points);
    expect(run.count).toBe(rows.length);
    expect(run.fit).toMatchObject({ slope: 3, intercept: 2, maxX: 11999 });
  });
});

describe('hidden research edges', () => {
  it('checks saved evidence independently of the supplied coefficient', () => {
    const result = newRecord().sample!.evidence;
    expect(compareEvidence({ ...result, createdAt: 0 }, result)).toBe('match');
    expect(compareEvidence({ ...result, r: 0 }, result)).toBe('mismatch');
    expect(compareEvidence({ ...result, total: 600 }, result)).toBe('mismatch');
    expect(compareEvidence({ ...result, datasetHash: 'old' }, result)).toBe('different');
    expect(compareEvidence({ ...result, divisorColumnId: undefined }, result)).toBe('different');
  });

  it('keeps observations independent of formula edits and round-trips evidence', () => {
    const p = parseProject(JSON.parse(JSON.stringify(createTempoExample())));
    expect(validateProject(p)).toEqual([]);
    const relation = p.relations[0]!;
    const initial = evaluateProject(p);
    expect(initial.errors).toEqual({});
    expect(initial.values[relation.source]).toBeCloseTo(0.08);
    expect(relation.evidence).toMatchObject({ count: 36, datasetId: tempoOrigin.datasetId, ...tempoPair });
    expect(initial.dependencyEdges.some(edge => edge.target === relation.target)).toBe(false);
    Object.assign(Object.values(p.nodes).find(n => n.name === '单次伤害')!, { value: 180 });
    const after = evaluateProject(p);
    expect(after.values[relation.source]).toBeCloseTo(0.16);
    expect(after.values[relation.target]).toBe(initial.values[relation.target]);
  });

  it('creates and undoes paired snapshots and the evidence in one command', () => {
    const store = useProjectStore.getState();
    store.loadProject(createEmptyProject());
    store.runCommand('保存关联', draft => { saveAssociation(draft, newRecord()); });
    const p = useProjectStore.getState().project;
    expect(validateProject(parseProject(p))).toEqual([]);
    expect(p.relations).toHaveLength(1);
    expect(p.nodes[p.relations[0]!.source]).toMatchObject({
      observation: { metric:'avg', validCount:36, divisorColumnId:tempoPair.divisorColumnId, pairedColumnId:tempoPair.yColumnId },
    });
    expect(p.nodes[p.relations[0]!.target]).toMatchObject({
      observation: { metric:'avg', columnId:tempoPair.yColumnId, pairedDivisorColumnId:tempoPair.divisorColumnId },
    });
    store.undo();
    expect(useProjectStore.getState().project.relations).toEqual([]);
    expect(useProjectStore.getState().project.nodes).toEqual({});
    store.redo();
    expect(useProjectStore.getState().project).toEqual(p);
  });

  it('requires opt-in to refresh a snapshot and rejects a mismatched field', () => {
    const p = createEmptyProject();
    const record = newRecord();
    saveAssociation(p, record);
    const { id, source, target } = p.relations[0]!;
    record.sample!.evidence = { ...record.sample!.evidence, datasetHash: 'changed' };
    const edited = { ...record, id, source, target };
    expect(() => saveAssociation(p, edited)).toThrow(/确认/);
    saveAssociation(p, { ...edited, refresh:true });
    expect(p.nodes[source]).toMatchObject({observation:{datasetHash:'changed'}});
    record.sample!.evidence = { ...record.sample!.evidence, xColumnId: 'other' };
    expect(() => saveAssociation(p, { ...edited, refresh:true })).toThrow(/口径/);
  });

  it('keeps an untested hypothesis free of evidence and blocks duplicate pairs', () => {
    const p = createTempoExample();
    const { id, source, target } = p.relations[0]!;
    saveAssociation(p, { ...newRecord(), id, source, target, stage:'hypothesis' });
    expect(p.relations[0]!.evidence).toBeUndefined();
    expect(() => saveAssociation(p,{ ...newRecord(), source:target, target:source, stage:'hypothesis' })).toThrow(/已有/);
  });
});
