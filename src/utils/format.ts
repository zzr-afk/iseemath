export function formatNumber(value: number | undefined, precision?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (precision !== undefined) return value.toFixed(precision);
  if (Number.isInteger(value)) return String(value);
  if (Math.abs(value) < 0.0001) return String(Number(value.toPrecision(5)));
  return value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}
