import type { SyntenyModel } from './model';
export interface SideIndex { order: Uint32Array; contigStart: Uint32Array; prefixMaxEnd: Float64Array }
type Cols = { c: Uint32Array; s: Float64Array; e: Float64Array };
export function buildIndex(n: number, nc: number, c: Uint32Array, s: Float64Array, e: Float64Array, sorted = false): SideIndex {
  const o = new Uint32Array(n); for (let i = 0; i < n; i++) o[i] = i;
  if (!sorted) o.sort((a, b) => c[a] - c[b] || s[a] - s[b] || e[a] - e[b] || a - b);
  const cs = new Uint32Array(nc + 1), pm = new Float64Array(n);
  for (let i = 0; i < n; i++) cs[c[o[i]] + 1]++;
  for (let k = 0; k < nc; k++) cs[k + 1] += cs[k];
  for (let k = 0; k < nc; k++) { let m = -Infinity; for (let i = cs[k]; i < cs[k + 1]; i++) { m = Math.max(m, e[o[i]]); pm[i] = m; } }
  return { order: o, contigStart: cs, prefixMaxEnd: pm };
}
const cols = (m: SyntenyModel, side: 't' | 'q'): Cols => side === 't' ? { c: m.rec.tc, s: m.rec.ts, e: m.rec.te } : { c: m.rec.qc, s: m.rec.qs, e: m.rec.qe };
export function rangeQuery(m: SyntenyModel, side: 't' | 'q', contig: number, start: number, end: number): Uint32Array {
  const ix = side === 't' ? m.tIndex : m.qIndex, { s, e } = cols(m, side);
  if (contig < 0 || contig + 1 >= ix.contigStart.length) return new Uint32Array(0);
  let lo = ix.contigStart[contig], hi = ix.contigStart[contig + 1];
  const end0 = hi;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (ix.prefixMaxEnd[mid] > start) hi = mid; else lo = mid + 1; }
  const out: number[] = [];
  for (let i = lo; i < end0; i++) { const r = ix.order[i]; if (s[r] >= end) break; if (e[r] > start) out.push(r); }
  return Uint32Array.from(out);
}
export function hitTest(m: SyntenyModel, side: 't' | 'q', contig: number, pos: number): number {
  const { s, e } = cols(m, side); let best = -1, w = Infinity;
  for (const r of rangeQuery(m, side, contig, pos, pos + 1)) { const d = e[r] - s[r]; if (d < w || (d === w && r < best)) { w = d; best = r; } }
  return best;
}
