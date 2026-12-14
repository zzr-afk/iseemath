import { expect, it } from 'vitest';
import { formatTimeLabel } from './ChartPanel';
it('uses the grouping timezone across midnight', () => {
  const at = Date.parse('2026-12-14T00:00:00+09:00');
  expect(formatTimeLabel(at,'day','Asia/Tokyo')).toBe('12-14');
  expect(formatTimeLabel(at,'hour','Asia/Shanghai')).toBe('12-13 23:00');
});
