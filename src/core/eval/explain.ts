import { evaluateProject } from './projectEval';
import type { Project } from '@/core/model/types';
import type { Value } from '@/core/formula/evaluator';
import type { Expr } from '@/core/formula/ast';

export type TraceStep = { expression: string; result: string };

export function explainCalculation(project: Project, nodeId: string) {
  const known = new Map<Expr, Value>();
  const reads = new Set<string>();
  const steps: TraceStep[] = [];
  const text = (value: Value) => typeof value === 'number'
    ? String(+value.toPrecision(12)) : typeof value === 'string' ? JSON.stringify(value) : String(value);
  const term = (e: Expr) => known.has(e) ? text(known.get(e)!) : '跳过';
  function visit(e: Expr, value: Value) {
    known.set(e, value);
    let expression: string;
    switch (e.type) {
      case 'let': return;
      case 'call':
        expression = e.callee === 'if'
          ? 'if · ' + (known.get(e.args[0]!) ? '条件成立' : '条件不成立')
          : e.callee + '(' + e.args.map(term).join(', ') + ')';
        break;
      case 'binary':
        expression = term(e.left) + ' ' + (e.op === '*' ? '×' : e.op === '/' ? '÷' : e.op) + ' ' + term(e.right);
        break;
      case 'ternary': expression = known.get(e.test) ? '条件成立 · 取前项' : '条件不成立 · 取后项'; break;
      case 'unary': expression = e.op + '(' + term(e.operand) + ')'; break;
      default: return;
    }
    steps.push({expression, result: text(value)});
  }
  evaluateProject(project, {nodeId, visit, read: id => reads.add(id)});
  return {steps, reads};
}
