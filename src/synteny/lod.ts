import type { Records, ContigTable, PairSummary, SummaryGrid } from './model';
import type { SideIndex } from './index';
export interface LodLevel { bin: number; n: number; tc: Uint32Array; ts: Float64Array; te: Float64Array; qc: Uint32Array; qs: Float64Array; qe: Float64Array; strand: Int8Array; id: Float32Array; bases: Float64Array; count: Uint32Array; cls: Uint8Array }
const T = [Math.fround(0.999), Math.fround(0.99), Math.fround(0.95)];
export const idClass = (id: number) => id >= T[0] ? 0 : id >= T[1] ? 1 : id >= T[2] ? 2 : 3;
type E = { b: number; tc: number; ts: number; te: number; qc: number; qs: number; qe: number; strand: number; cls: number; w: number; idw: number; count: number };
const MAXBINS = 1 << 20;
const clampTo = (t: ContigTable | undefined, c: number, v: number) => { const l = t?.len[c]; return l === undefined ? v : Math.min(v, l); };
function level(r: Records, bin: number, cap: number, target?: ContigTable, query?: ContigTable): LodLevel | null {
  const mp = new Map<string, E>();
  for (let i = 0; i < r.n; i++) {
    const ts = r.ts[i], te = clampTo(target, r.tc[i], r.te[i]), qs = r.qs[i], qe = clampTo(query, r.qc[i], r.qe[i]); if (!(te > ts) || !(qe > qs)) continue;
    const span = te - ts, ql = qe - qs, st = r.strand[i], cls = idClass(r.id[i]);
    const b0 = Math.floor(ts / bin), z = Math.floor((te - 1) / bin); if (z - b0 >= MAXBINS) return null;
    for (let b = b0; b <= z; b++) {
      const ps = Math.max(ts, b * bin), pe = Math.min(te, (b + 1) * bin), a = (ps - ts) / span, c = (pe - ts) / span;
      const lo = st > 0 ? qs + a * ql : qe - c * ql, hi = st > 0 ? qs + c * ql : qe - a * ql, k = `${r.tc[i]}:${b}:${r.qc[i]}:${st}:${cls}`;
      let e = mp.get(k);
      if (!e) { if (mp.size >= cap) return null; mp.set(k, e = { b, tc: r.tc[i], ts: ps, te: pe, qc: r.qc[i], qs: lo, qe: hi, strand: st, cls, w: 0, idw: 0, count: 0 }); }
      else { e.ts = Math.min(e.ts, ps); e.te = Math.max(e.te, pe); e.qs = Math.min(e.qs, lo); e.qe = Math.max(e.qe, hi); }
      e.w += pe - ps; e.idw += (pe - ps) * r.id[i]; e.count++;
    }
  }
  const es = [...mp.values()].sort((x, y) => x.tc - y.tc || x.b - y.b || x.qc - y.qc || x.strand - y.strand || x.cls - y.cls), n = es.length;
  const L: LodLevel = { bin, n, tc: new Uint32Array(n), ts: new Float64Array(n), te: new Float64Array(n), qc: new Uint32Array(n), qs: new Float64Array(n), qe: new Float64Array(n), strand: new Int8Array(n), id: new Float32Array(n), bases: new Float64Array(n), count: new Uint32Array(n), cls: new Uint8Array(n) };
  es.forEach((e, i) => { L.tc[i] = e.tc; L.ts[i] = e.ts; L.te[i] = e.te; L.qc[i] = e.qc; L.qs[i] = e.qs; L.qe[i] = e.qe; L.strand[i] = e.strand; L.id[i] = e.idw / e.w; L.bases[i] = e.w; L.count[i] = e.count; L.cls[i] = e.cls; });
  return L;
}
export function buildLod(r: Records, target: ContigTable, query?: ContigTable): LodLevel[] {
  if (!r.n) return [];
  let mx = 1; for (const l of target.len) mx = Math.max(mx, l);
  let bin = 1; while (mx / bin > 4096) bin *= 10;
  const out: LodLevel[] = [], cap = Math.ceil(r.n / 2) - 1;
  for (; bin >= 1; bin /= 10) { const L = cap > 0 ? level(r, bin, cap, target, query) : null; if (!L) break; out.push(L); }
  return out;
}
export function lodRange(l: LodLevel, contig: number, start: number, end: number): [number, number] {
  const f = (b0: number) => { let lo = 0, hi = l.n; while (lo < hi) { const m = (lo + hi) >> 1; if (l.tc[m] < contig || (l.tc[m] === contig && Math.floor(l.ts[m] / l.bin) < b0)) lo = m + 1; else hi = m; } return lo; };
  const a = f(Math.floor(Math.max(0, start) / l.bin)), z = f(Math.floor((end - 1) / l.bin) + 1);
  return [a, Math.max(a, z)];
}
/** Entries per pixel of track width above which the view draws a detail level, and the cap it implies for a width. */
export const PER_PX = 2;
export const fitFor = (px: number, max = 20000, per = PER_PX) => Math.max(1, Math.min(max, Math.round(px * per)));
/** `fit` is the entry count above which a level is drawn; `max` bounds it. Without levels the records are all kept. */
export function pickLevel(m: { lod: LodLevel[]; rec: Records; tIndex: SideIndex }, contig: number, start: number, end: number, max = 20000, fit = max): LodLevel | null {
  const cap = Math.min(max, fit);
  if (!m.lod.length || visible(m.rec, m.tIndex, contig, start, end, cap) <= cap) return null;
  let pick = m.lod[0];
  for (const l of m.lod) { const [a, b] = lodRange(l, contig, start, end); if (b - a <= cap) pick = l; else break; }
  return pick;
}
function visible(r: Records, ix: SideIndex, contig: number, start: number, end: number, cap: number): number {
  let lo = ix.contigStart[contig], hi = ix.contigStart[contig + 1], n = 0; const e = hi;
  while (lo < hi) { const m = (lo + hi) >> 1; if (ix.prefixMaxEnd[m] > start) hi = m; else lo = m + 1; }
  for (let i = lo; i < e; i++) { const k = ix.order[i]; if (r.ts[k] >= end) break; if (r.te[k] > start && ++n > cap) break; }
  return n;
}
const GRID = 512;
const gridOf = (r: Records, target?: ContigTable, query?: ContigTable): SummaryGrid => {
  const sum = (t: ContigTable | undefined, c: Uint32Array, e: Float64Array) => { if (t) { let s = 0; for (const l of t.len) s += l; return s; } const m = new Map<number, number>(); for (let i = 0; i < r.n; i++) m.set(c[i], Math.max(m.get(c[i]) ?? 0, e[i])); let s = 0; for (const v of m.values()) s += v; return s; };
  const tb = Math.max(1, Math.ceil(sum(target, r.tc, r.te) / GRID)), qb = Math.max(1, Math.ceil(sum(query, r.qc, r.qe) / GRID)), cells = new Map<string, { bases: number; fwd: number }>();
  for (let i = 0; i < r.n; i++) {
    const ts = r.ts[i], te = clampTo(target, r.tc[i], r.te[i]), span = te - ts, qs = r.qs[i], ql = clampTo(query, r.qc[i], r.qe[i]) - qs, st = r.strand[i]; if (!(span > 0) || !(ql > 0)) continue;
    for (let b = Math.floor(ts / tb), z = Math.min(Math.floor((te - 1) / tb), Math.floor(ts / tb) + GRID); b <= z; b++) {
      const ps = Math.max(ts, b * tb), pe = Math.min(te, (b + 1) * tb), m = ((ps + pe) / 2 - ts) / span, q = st > 0 ? qs + m * ql : qs + (1 - m) * ql, k = `${r.tc[i]}:${b}:${r.qc[i]}:${Math.floor(q / qb)}`;
      let c = cells.get(k); if (!c) { if (cells.size >= GRID * GRID) continue; cells.set(k, c = { bases: 0, fwd: 0 }); }
      c.bases += pe - ps; if (st > 0) c.fwd += pe - ps;
    }
  }
  return { tb, qb, cells };
};
export function buildSummary(r: Records, target?: ContigTable, query?: ContigTable): PairSummary {
  const cells = new Map<string, { bases: number; id: number; fwd: number }>();
  for (let i = 0; i < r.n; i++) {
    const k = `${r.tc[i]}:${r.qc[i]}`, w = r.te[i] - r.ts[i]; let c = cells.get(k);
    if (!c) cells.set(k, c = { bases: 0, id: 0, fwd: 0 });
    if (c.bases + w > 0) c.id = (c.id * c.bases + r.id[i] * w) / (c.bases + w); c.bases += w; if (r.strand[i] > 0) c.fwd += w;
  }
  return { cells, grid: gridOf(r, target, query) };
}
