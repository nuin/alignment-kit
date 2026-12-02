/** About `n` round tick positions inside [a, b], at 1, 2 or 5 times a power of 10. */
export function ticks(a: number, b: number, n = 10): number[] {
  const span = b - a; if (!(span > 0) || n < 1) return [];
  const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out: number[] = [];
  if (!Number.isFinite(step) || step <= Math.abs(b) * Number.EPSILON * 16) return out;
  for (let k = Math.ceil(a / step - 1e-9), z = 0; k * step <= b + step * 1e-9 && z < n * 4; k++, z++) out.push(Math.round(k * step * 1e6) / 1e6 || 0);
  return out;
}
/** A tick label sized to the tick spacing: bp, kb or Mb. */
export const tickLabel = (v: number, step: number): string => step >= 1e5 ? `${+(v / 1e6).toFixed(3)} Mb` : step >= 1e3 ? `${+(v / 1e3).toFixed(3)} kb` : `${v} bp`;
export const tickStep = (t: number[]): number => t.length > 1 ? t[1] - t[0] : 1;
