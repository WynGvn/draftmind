/**
 * A count at a glance: 940, 12.4k, 2.0M.
 *
 * Past a million the thousands form stops working — two million waiver adds came out as
 * "2002.0k", which is three characters longer than the real number and reads as a typo.
 */
export function compactCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}
