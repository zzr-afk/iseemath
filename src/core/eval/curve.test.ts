import { describe, it, expect } from 'vitest';
import type { CurveData } from '@/core/model/types';
import { curveValue } from './projectEval';

describe('curve knots', () => {
  const curve: CurveData = {
    points:[{x:3,y:30},{x:1,y:10},{x:2,y:20}], interpolation:'step', extrapolation:'clamp',
  };
  it('uses the new step exactly at each knot including the last one', () => {
    expect([0,1,1.99,2,2.01,3,4].map(x=>curveValue(curve,x))).toEqual([10,10,10,20,20,30,30]);
    expect(curve.points[0]!.x).toBe(3);
  });
  it('keeps extrapolation and linear interpolation independent of step boundaries', () => {
    expect(curveValue({...curve,interpolation:'linear'},1.5)).toBe(15);
    expect(curveValue({...curve,interpolation:'linear'},4)).toBe(30);
    expect(curveValue({...curve,interpolation:'linear',extrapolation:'extend'},0)).toBe(0);
    expect(curveValue({...curve,interpolation:'linear',extrapolation:'extend'},4)).toBe(40);
    expect(curveValue({...curve,extrapolation:'extend'},4)).toBe(30);
    expect(()=>curveValue({...curve,extrapolation:'error'},4)).toThrow(/超出范围/);
    expect(curveValue({...curve,points:[{x:1,y:7}]},1)).toBe(7);
  });
});
