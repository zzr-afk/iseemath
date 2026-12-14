import { parseProject } from '@/core/model/projectSchema';
import { scanProject } from '@/core/eval/scan';
import template from '../../../projects/siege.numlab.json?raw';

const source = parseProject(JSON.parse(template).project);

export function siegeModel(attack: number, hp: number) {
  const nodes = { ...source.nodes };
  for (const [key, value] of [['var_前兵生命',hp], ['var_外塔攻击',attack]] as const) {
    const n = nodes[key];
    if (n?.kind !== 'variable' || n.variableKind !== 'constant') throw Error('推塔模板缺少输入');
    nodes[key] = {...n, value};
  }
  return {...source, nodes};
}

export function siegeScan(attack: number) {
  const project = siegeModel(attack, 9);
  const tower = project.nodes.var_外塔生命;
  if (tower?.kind !== 'variable' || !tower.value) throw Error('推塔模板缺少外塔生命');
  const initial = tower.value;
  const result = scanProject(project, {
    input:'var_前兵生命', from:1, to:16, step:1,
    outputs:['var_原地塔余血','var_让路塔余血','var_前兵余血','var_多保生命','var_多拆塔血'],
  });
  return result.rows.map(({x, values:v}) => ({
    hp:x, stand:initial-v[0]!, move:initial-v[1]!, survivor:v[2]!, saved:v[3]!, gain:v[4]!,
  }));
}
