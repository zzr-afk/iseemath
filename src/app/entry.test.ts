import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluateProject } from '@/core/eval/projectEval';
import { scanProject } from '@/core/eval/scan';
import { parseProject } from '@/core/model/projectSchema';
import { validateProject } from '@/core/model/invariants';
import { exampleOnEntry, templates } from './entry';

async function load(id: string) {
  const template = exampleOnEntry('?demo=' + id)!;
  const p = parseProject(JSON.parse(await template.load()).project);
  expect(validateProject(p)).toEqual([]);
  expect(evaluateProject(p).errors).toEqual({});
  return p;
}

describe('示例使用普通项目', () => {
  it('只打开登记过的本地模板', () => {
    expect(new Set(templates.map(t => t.id)).size).toBe(templates.length);
    expect(exampleOnEntry('?demo=../unexpected')).toBeUndefined();
    expect(exampleOnEntry('?demo=https://example.com/file')).toBeUndefined();
    expect(exampleOnEntry('?demo=constructor')).toBeUndefined();
  });

  it('输入与派生节点可独立求值，站位差取决于费用和目标上限', async () => {
    const p = await load('position');
    const e = evaluateProject(p);
    expect(e.values).toMatchObject({ var_原地次数: 3, var_回位后次数: 2, var_站位实伤差: 2 });
    expect(scanProject(p, p.scanPreset!).rows.map(row => row.values[2])).toEqual([0, 2, 2, 4, 4, 6, 6]);
    const hp = p.nodes.var_目标余血!;
    if (hp.kind !== 'variable') throw Error('缺少输入');
    hp.value = 3;
    expect(evaluateProject(p).values.var_站位实伤差).toBe(0);
  });

  it('扫描只改变输入，按余血截断且不修改基线', async () => {
    const p = await load('skyfire');
    const rows = scanProject(p, p.scanPreset!).rows;
    expect(rows.find(r => r.x === 36)?.values).toEqual([45, 36, 51]);
    expect(rows.find(r => r.x === 45)?.values).toEqual([45, 45, 51]);
    expect(rows.find(r => r.x === 55)?.values).toEqual([45, 51, 51]);
    expect(evaluateProject(p).values.var_天火伤害).toBe(45);
  });

  it('下载样本中的同一时点能复核模型默认值', async () => {
    const csv = readFileSync('projects/samples/choices.csv', 'utf8').split(/\r?\n/);
    const inputs = csv.filter(line => line.startsWith('41016,0,6,4,')).map(row => row.split(','));
    const a = evaluateProject(await load('position')).values;
    expect(inputs.slice(0,2).map(row => +row[41]!)).toEqual([a.var_原地实伤, a.var_回位后实伤]);
    const b = await load('skyfire');
    const e = evaluateProject(b);
    const nets = csv.filter(line => line.startsWith('41402,0,6,9,')).map(row => {
      const cols = row.split(',');
      return Number(cols[25]) - Number(cols[26]);
    });
    expect(nets).toEqual(b.scanPreset!.outputs.map(id => e.values[id]));
  });
});
