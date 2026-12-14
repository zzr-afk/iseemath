import { expect, it } from 'vitest';
import { createAttackExample, needsStarter } from './attackExample';
import { evaluateProject } from '@/core/eval/projectEval';
import { validateProject } from './invariants';
import { parseProject } from './projectSchema';
import { createEmptyProject } from './factories';

it.each([false,true])('loads an editable, connected example (compact=%s)', compact => {
  const p = parseProject(createAttackExample(compact));
  const byName = (name: string) => Object.values(p.nodes).find(n => n.name === name)!;
  expect(validateProject(p)).toEqual([]);
  expect(needsStarter(p)).toBe(false);
  const initial = evaluateProject(p);
  expect(initial.errors).toEqual({});
  expect(initial.dependencyEdges).toHaveLength(6);
  const total = byName('回合伤害').id;
  expect(initial.values[total]).toBe(33);
  Object.assign(byName('攻击力'),{value:18});
  expect(evaluateProject(p).values[total]).toBe(42);
  Object.assign(byName('行动点'),{value:5});
  expect(evaluateProject(p).values[total]).toBe(28);
});

it('preserves existing projects and creates independent examples', () => {
  expect(needsStarter()).toBe(true);
  expect(needsStarter(createEmptyProject('我的数值模型'))).toBe(true);
  expect(needsStarter(createEmptyProject('自己的空模型'))).toBe(false);
  expect(createAttackExample().id).not.toBe(createAttackExample().id);
  const p = createEmptyProject('我的数值模型');
  p.updatedAt += 1;
  expect(needsStarter(p)).toBe(false);
});
