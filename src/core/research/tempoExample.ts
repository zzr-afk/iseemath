import { computeOutputDigest } from '@/core/logs/datasetHash';
import { buildColumnarTable } from '@/core/logs/parse';
import { createEmptyProject, createVariableNode } from '@/core/model/factories';
import { addInfluence } from '@/core/model/commands';
import type { Project } from '@/core/model/types';
import { analyzePair, axisLabels, evidenceFrom } from './association';
import { pairedObservation } from './record';

export const TEMPO_ID = 'builtin:tempo';

// Tutorial data only. Fixed noise allows repeatable fits across sessions.
const rows = Array.from({ length: 36 }, (_, i) => {
  const hp = 800 + 100 * i;
  const dps = 40 + 9 * i + Math.round(0.55 * i * i);
  const rate = Math.round(100 * (0.12 + i * 0.034 + ((i * 17 + 3) % 11 - 5) / 28)) / 100;
  return [String(i + 1), String(dps), String(hp), String(rate)];
});

export const tempoTable = buildColumnarTable([
  ['对局分钟', 'DPS', '有效生命', '团战频率'], ...rows,
], { hasHeader: true });
export const tempoOrigin = {
  datasetId: TEMPO_ID, datasetName: '模拟 · 即时制对局节奏', datasetHash: computeOutputDigest(tempoTable),
};
export const tempoPair = {
  xColumnId: tempoTable.columns[1]!.id,
  divisorColumnId: tempoTable.columns[2]!.id,
  yColumnId: tempoTable.columns[3]!.id,
};

/** Only models that already reference the tutorial may reuse its synthetic rows. */
export function hasTempoSample(project: Project) {
  return project.relations.some(r => r.evidence?.datasetId === TEMPO_ID) ||
    Object.values(project.nodes).some(n => n.kind === 'variable' && n.observation?.datasetId === TEMPO_ID);
}

export function createTempoExample(): Project {
  const project = createEmptyProject('即时制对局节奏 · 模拟样本');
  project.description = '独立的即时制示例，假想 36 分钟的对局。更改输入只重算显式公式，观测量来自固定模拟数据。';
  const add = (name: string, x: number, y: number, expression: string | number, unit: string) => {
    const node = createVariableNode(name, { x, y }, typeof expression === 'number'
      ? { value: expression }
      : { variableKind: 'formula', role: 'intermediate', formula: expression });
    node.unit = unit;
    project.nodes[node.id] = node;
    return node;
  };
  add('单次伤害', 0, 0, 90, '点');
  add('攻击间隔', 0, 142, 0.75, '秒');
  add('DPS', 320, 71, '单次伤害 / 攻击间隔', '点/秒');
  add('有效生命', 320, 260, 1500, '点');
  const x = add('生命消耗率', 640, 146, 'DPS / 有效生命', '每秒');
  add('理论TTK', 960, 0, '1 / 生命消耗率', '秒').role = 'output';
  const stats = analyzePair(tempoTable, tempoPair);
  const labels = axisLabels(tempoTable, tempoPair);
  const evidence = evidenceFrom(tempoOrigin, tempoPair, labels, stats);
  const y = add('团战频率', 960, 275, stats.fit!.meanY, '次/分钟');
  y.role = 'output';
  y.observation = pairedObservation(evidence, 'y');
  y.description = '固定模拟记录中有效配对的团战频率均值，不随设计参数自动变化。';
  Object.assign(addInfluence(project, x.id, y.id), {
    stage: 'fit', label: '节奏与输出', author: '内置模拟示例',
    note: '两个指标都随时间变化。正相关可能由共同趋势造成，不能证明提高生命消耗率会引发更多团战。',
    evidence,
  });
  return project;
}
