import { parseLocalProgram, buildLocalProgram } from '../relations/locals';
import { parseFormula } from '@/core/formula/parser';

export type LinkOperator = '+' | '-' | '*' | '/' | '=';

/** Preserve let bindings and apply the operation to the whole result, including conditionals. */
export function appendDependencyFormula(
  existingFormula: string | undefined, sourceName: string, op: LinkOperator = '+',
): string {
  const trimmed = existingFormula?.trim();
  if (op === '=' || !trimmed || (trimmed === '0' && op === '+')) return sourceName;
  const program = parseLocalProgram(trimmed);
  if (!program) return trimmed;
  const result = parseFormula(program.result);
  const wrap = result.type === 'ternary' || (result.type === 'binary' && op !== '+' && op !== '-');
  const left = wrap ? '(' + program.result + ')' : program.result;
  return buildLocalProgram({bindings:program.bindings, result:left + ' ' + op + ' ' + sourceName});
}
