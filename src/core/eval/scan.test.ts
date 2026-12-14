import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseProject } from '@/core/model/projectSchema';
import { validateProject } from '@/core/model/invariants';
import { scanProject, scanCsv } from './scan';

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
  it('includes the endpoint for a decimal step', () => {
    const r = scanProject(siege,{...opts,step:0.1,to:0.3});
    expect(r.rows.map(row=>row.x)).toEqual([0,0.1,0.2,0.3]);
  });
  it.each([{step:0},{step:-1},{step:NaN},{to:501},{outputs:[]},{from:55}])('rejects invalid or unbounded scans %o', patch=>{
    expect(()=>scanProject(siege,{...opts,...patch})).toThrow();
  });
});
