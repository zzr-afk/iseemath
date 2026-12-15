import { describe, expect, it } from 'vitest';
import { appendDependencyFormula } from './dependencyLink';

describe('appendDependencyFormula', () => {
  it('applies to both branches and preserves the order of operations', () => {
    expect(appendDependencyFormula('X > 0 ? 10 : 0','Y')).toBe('(X > 0 ? 10 : 0) + Y');
    expect(appendDependencyFormula('let t = X; t - 2','Y','*')).toBe('let t = X; (t - 2) * Y');
  });
  it('uses the source as the whole formula when empty', () => {
    expect(appendDependencyFormula('', '攻击力')).toBe('攻击力');
    expect(appendDependencyFormula(undefined, '攻击力')).toBe('攻击力');
  });

  it('replaces the default zero placeholder', () => {
    expect(appendDependencyFormula('0', '攻击力')).toBe('攻击力');
    expect(appendDependencyFormula(' 0 ', '攻击力')).toBe('攻击力');
  });

  it('appends a dependency to an existing formula', () => {
    expect(appendDependencyFormula('攻击力 * 倍率', '暴击率')).toBe('攻击力 * 倍率 + 暴击率');
  });

  it('appends after local bindings and the result expression', () => {
    expect(appendDependencyFormula('let a = 1; a * 2', '倍率')).toBe(
      'let a = 1; a * 2 + 倍率',
    );
  });
});
