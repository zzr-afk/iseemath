import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { evaluateProject } from '@/core/eval/projectEval';
import { createTempoExample, hasTempoSample } from '@/core/research/tempoExample';
import { useViewStore } from '@/stores/viewStore';
import { validateProject } from './invariants';
import { parseProject } from './projectSchema';

function model() {
  const raw = readFileSync('projects/date_晨昏之战_v6.numlab.json', 'utf8');
  return parseProject(JSON.parse(raw).project);
}

describe('晨昏之战', () => {
  it('按回合、行动点和攻击次数推演，隔离即时制示例数据', () => {
    const project = model();
    expect(hasTempoSample(project)).toBe(false);
    expect(hasTempoSample(createTempoExample())).toBe(true);
    expect(project.nodes.var_复活回合).toMatchObject({unit: '回合'});
    expect(project.nodes.var_剩余行动点).toMatchObject({unit: 'AP'});
    expect(project.nodes.var_同类击杀所需攻击).toMatchObject({unit: '次'});
    expect(Object.values(project.nodes).some(n => n.kind === 'variable' &&
      /秒|分钟|DPS/.test([n.name, n.unit, n.formula].join(' ')))).toBe(false);
  });

  it('校验默认值和旋转坐标', () => {
    const project = model();
    expect(validateProject(project)).toEqual([]);
    const result = evaluateProject(project);
    expect(result.errors).toEqual({});
    expect(result.values).toMatchObject({
      var_两塔距离: 3, var_间隔格数: 2, var_塔距达标: 1,
      var_暮影高地列: 12, var_暮影高地行: 4, var_暮影外塔行: 3,
      var_剩余行动点: 2, var_还能移动: 1, var_满覆盖格数: 7,
      var_两段原始伤害: 27, var_纯天火通关次数: 7,
      var_塑星者攻击: 9, var_远光攻击: 13, var_凤凰攻击: 11, var_午夜精灵攻击: 12,
      var_每波总生命: 64, var_每波总攻击: 32, var_单兵阵亡所需塔击: 4, var_同类击杀所需攻击: 2, var_回城消耗: 6, var_远光回城回血上限: 48, var_远光回城回蓝上限: 10,
      var_塔攻击: 8, var_天火伤害: 45, var_逐日者生命: 120, var_逐日者移速: 6,
      var_剑气碎空斩原伤: 44, var_星辉治疗: 42, var_改写后单次普攻: 18, var_复活回合: 7,
    });
  });

  it.each([[5, 44], [7, 48], [9, 48], [11, 48]])('防御 %d 对应碎空斩双击原伤 %d', (def, total) => {
    const project = model();
    Object.assign(project.nodes.var_逐日者防御!, { value: def });
    expect(evaluateProject(project).values.var_剑气碎空斩原伤).toBe(total);
  });

  it('区分环路和下游变量', () => {
    const project = model();
    Object.assign(project.nodes.var_技能与普攻开销!, { formula: '剩余行动点' });
    const result = evaluateProject(project);
    expect(result.errors.var_剩余行动点).toBe('循环引用');
    expect(result.errors.var_还能移动).toMatch(/^上游/);
  });

  it('相邻塔、加速和离开火区', () => {
    const project = model();
    for (const [id, value] of Object.entries({
      var_高地列: 4, var_高地行: 10, var_当前速度: 8, var_留在火区: 0,
    })) Object.assign(project.nodes[id]!, { value });
    expect(evaluateProject(project).values).toMatchObject({
      var_两塔距离: 1, var_塔距达标: 0, var_还能移动: 2, var_两段原始伤害: 18,
    });
  });

  it('旧文件空视图可展开分组', () => {
    useViewStore.getState().replaceViewState(JSON.parse('{}'));
    useViewStore.getState().toggleGroup('map');
    expect(useViewStore.getState().viewState.groupCollapsed.map).toBe(true);
  });
});
