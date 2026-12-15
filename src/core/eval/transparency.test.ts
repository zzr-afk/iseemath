import { describe, expect, it } from 'vitest';
import { createAttackExample } from '@/core/model/attackExample';
import { createTempoExample } from '@/core/research/tempoExample';
import { updateNode } from '@/core/model/commands';
import { validateProject } from '@/core/model/invariants';
import { parseProject } from '@/core/model/projectSchema';
import type { Project, VariableNode } from '@/core/model/types';
import { evaluateProject, prepareEvaluation } from './projectEval';
import { explainCalculation } from './explain';
import { computeEvalHash } from './hash';
import { scanProject } from './scan';

function variable(p: Project, name: string) {
  return Object.values(p.nodes).find((n): n is VariableNode =>
    n.kind === 'variable' && n.name === name)!;
}

describe('traceable model evaluation', () => {
  it('distinguishes structural dependencies from reads on the active branch', () => {
    const p = createAttackExample();
    const damage = variable(p, '单次伤害');
    const attack = variable(p, '攻击力');
    const defense = variable(p, '目标防御');
    damage.formula = '攻击力 > 0 ? floor(攻击力 / 2) : 目标防御';
    const before = evaluateProject(p);
    expect(before.dependencyEdges).toContainEqual({source: defense.id, target: damage.id});
    expect(before.values[damage.id]).toBe(7);
    const trace = explainCalculation(p, damage.id);
    expect([...trace.reads]).toEqual([attack.id]);
    expect(trace.steps).toContainEqual({expression: 'floor(7.5)', result: '7'});
    attack.value = 0;
    const other = explainCalculation(p, damage.id);
    expect(other.reads.has(defense.id)).toBe(true);
    expect(other.steps.some(step => step.expression.includes('floor'))).toBe(false);
    expect(evaluateProject(p).values[damage.id]).toBe(4);
  });

  it('rejects missing and non-finite inputs without confusing them with zero', () => {
    const p = createAttackExample();
    const input = variable(p, '攻击力');
    for (const invalid of [undefined, NaN, Infinity]) {
      input.value = invalid;
      expect(validateProject(p).join()).toContain('缺少有效数值');
      const result = evaluateProject(p);
      expect(result.values[input.id]).toBeUndefined();
      expect(result.errors[input.id]).toBeTruthy();
    }
    input.value = 0;
    expect(validateProject(p)).toEqual([]);
    expect(evaluateProject(p).values[input.id]).toBe(0);
  });

  it('invalidates the cached model on symbol changes and reports mismatched IDs', () => {
    const p = createAttackExample();
    const hash = computeEvalHash(p);
    const attack = variable(p, '攻击力');
    attack.position.x += 10;
    expect(computeEvalHash(p)).toBe(hash);
    attack.name = '基础攻击';
    expect(computeEvalHash(p)).not.toBe(hash);
    expect(evaluateProject(p).errors[variable(p, '单次伤害').id]).toContain('攻击力');
    attack.id += '_wrong';
    expect(validateProject(p).join()).toContain('节点键与 ID 不一致');
  });

  it('prevents a new name from being captured by a local binding without partial rewrites', () => {
    const p = createAttackExample();
    variable(p, '回合伤害').formula = 'let 基础 = 2; 攻击力 * 基础';
    const snapshot = JSON.stringify(p);
    expect(() => updateNode(p, variable(p, '攻击力').id, { name: '基础' })).toThrow('引用');
    expect(JSON.stringify(p)).toBe(snapshot);
  });

  it('round trips research evidence without treating an observation as a tunable input', () => {
    const p = parseProject(JSON.parse(JSON.stringify(createTempoExample())));
    const rate = variable(p, '团战频率');
    const x = variable(p, '生命消耗率');
    const ttk = variable(p, '理论TTK');
    const damage = variable(p, '单次伤害');
    expect(validateProject(p)).toEqual([]);
    expect(p.relations[0]!.evidence).toBeDefined();
    expect(rate.observation).toBeDefined();
    const compiled = prepareEvaluation(p);
    expect(compiled.run().dependencyEdges).not.toContainEqual({source: x.id, target: rate.id});
    expect(compiled.run().values[ttk.id]).toBeCloseTo(12.5);
    const adjusted = compiled.run({id: damage.id, value: 180});
    expect(adjusted.values[ttk.id]).toBeCloseTo(6.25);
    expect(adjusted.values[rate.id]).toBe(rate.value);
    expect(compiled.run({id: rate.id, value: 42}).values[rate.id]).toBe(rate.value);
    expect(() => updateNode(p, rate.id, {value: 42})).toThrow('观测');
    expect(() => scanProject(p, {
      input: rate.id, outputs: [ttk.id], from: 0, to: 2, step: 1,
    })).toThrow('输入常量');
    expect(damage.value).toBe(90);
  });
});
