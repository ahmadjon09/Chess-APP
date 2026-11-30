/** Compact presentation only; balances and purchases always use the original integer. */
export function formatCoins(value: number): string {
  if (!Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  if (abs < 10_000) return Math.trunc(value).toLocaleString('en-US');
  const units: Array<[number, string]> = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  const [scale, suffix] = units.find(([size]) => abs >= size)!;
  // Truncate rather than round up: 999,999 never appears to be 1M.
  const scaled = Math.trunc(abs / scale * 10) / 10;
  return `${value < 0 ? '-' : ''}${scaled.toFixed(1).replace(/\.0$/, '')}${suffix}`;
}
export function exactCoins(value: number): string { return Number.isFinite(value) ? Math.trunc(value).toLocaleString('en-US') : '-'; }
