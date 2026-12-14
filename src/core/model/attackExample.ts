import { addNode, createEmptyProject, createVariableNode } from './factories';
import type { Project } from './types';

export function createAttackExample(compact = false): Project {
  const project = createEmptyProject('普攻伤害模型');
  const gap = compact ? 132 : 338;
  const step = compact ? 100 : 107;
  const add = (name: string, level: number, row: number, expression: string | number) => {
    const node = createVariableNode(name, { x: gap * level, y: step * row },
      typeof expression === 'number' ? { value: expression } : {
        variableKind: 'formula', role: level === 2 ? 'output' : 'intermediate', formula: expression,
      });
    if (compact) node.tags.push('compact');
    addNode(project, node);
  };
  add('攻击力', 0, 0, 15);
  add('目标防御', 0, 1, 4);
  add('行动点', 0, 2, 6);
  add('普攻消耗', 0, 3, 2);
  add('单次伤害', 1, 0.5, 'max(1, 攻击力 - 目标防御)');
  add('普攻次数', 1, 2.5, 'floor(行动点 / 普攻消耗)');
  add('回合伤害', 2, 1.5, '单次伤害 * 普攻次数');
  return project;
}

// Preserve any previous project, even a user-created blank one. Only replace the
// old untouched starter on screen, leaving its IndexedDB record available.
export function needsStarter(project?: Project): boolean {
  if (!project) return true;
  return project.name === '我的数值模型' && project.createdAt === project.updatedAt &&
    !Object.keys(project.nodes).length && !project.datasets.length && !project.views.length &&
    !project.comparisons.length && !project.tombstones.length && !project.bundles.length &&
    !project.relations.length;
}
