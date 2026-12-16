import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseProject } from '@/core/model/projectSchema';
import { validateProject } from '@/core/model/invariants';
import { dependentOutputs, rangeAround, scanPoints, scanProject, scanCsv } from './scan';
import { createAttackExample } from '@/core/model/attackExample';
import { prepareEvaluation } from './projectEval';
import { formatNumber } from '@/utils/format';

const siege = parseProject(JSON.parse(readFileSync('projects/siege.numlab.json','utf8')).project);
const opts = {input:'var_前兵生命',outputs:['var_多拆塔血','var_多保生命'],from:0,to:32,step:1};
describe('parameter scan', () => {
  it('finds the two breakpoints without changing the original project', () => {
    expect(validateProject(siege)).toEqual([]);
    const snapshot = JSON.stringify(siege);
    const r = scanProject(siege,opts);
    expect(r.base.values).toEqual([7,6]);
    expect(r.rows[8]?.values).toEqual([-3,6]);
    expect(r.rows.filter(row=>row.crossings.length).map(row=>row.x)).toEqual([1,9]);
    expect(JSON.stringify(siege)).toBe(snapshot);
    expect(scanCsv(siege,opts,r).split('\r\n')).toHaveLength(35);
  });
  it('keeps small changes distinguishable from zero unless precision was explicitly set', () => {
    expect(formatNumber(1e-7)).toBe('1e-7');
    expect(formatNumber(-1e-7)).toBe('-1e-7');
    expect(formatNumber(1e-7, 2)).toBe('0.00');
  });
  it('uses identical points for dragging, charting and exporting a fractional range', () => {
    const options = {...opts, from:-0.2, to:0.35, step:0.1};
    const xs = scanPoints(options);
    expect(xs).toEqual([-0.2,-0.1,0,0.1,0.2,0.3]);
    const r = scanProject(siege, options);
    expect(r.rows.map(row => row.x)).toEqual(xs);
    expect(scanCsv(siege, options, r).split('\r\n').slice(2).map(s => Number(s.split('"')[3]))).toEqual(xs);
  });
  it.each([0, 1, 15, 0.35, 1e-7, -0.5, -60, 1234, -1234, 5000, 1e12])('offers a bounded range for %s', value => {
    const points = scanPoints(rangeAround(value));
    expect(points.length).toBeGreaterThan(1);
    expect(points.length).toBeLessThanOrEqual(501);
    expect(points).toContain(value);
  });
  it('chooses dependent metrics and intermediate formulas without changing the model', () => {
    const project = createAttackExample();
    const model = prepareEvaluation(project);
    const baseline = model.run();
    const id = (name: string) => Object.values(project.nodes).find(n => n.name === name)!.id;
    const input = id('攻击力');
    const outputs = dependentOutputs(project, input, baseline.dependencyEdges);
    expect(outputs).toEqual([id('回合伤害'), id('单次伤害')]);
    const result = scanProject(project, {input, outputs, ...rangeAround(15)});
    for (const row of result.rows) {
      const trial = model.run({id:input, value:row.x});
      expect(row.values).toEqual(outputs.map(n => trial.values[n]));
    }
    expect(model.run().values).toEqual(baseline.values);
  });
  it('includes the endpoint for a decimal step', () => {
    const r = scanProject(siege,{...opts,step:0.1,to:0.3});
    expect(r.rows.map(row=>row.x)).toEqual([0,0.1,0.2,0.3]);
  });
  it.each([{step:0},{step:-1},{step:NaN},{to:501},{outputs:[]},{from:55}])('rejects invalid or unbounded scans %o', patch=>{
    expect(()=>scanProject(siege,{...opts,...patch})).toThrow();
  });
});
