import type { Records, ContigTable, PairSummary, SyntenyModel } from './model';
import type { LodLevel } from './lod';
export interface QueryRow { contig: number; flipped: boolean; y: number; h: number; offset: number; scale: number }
export interface QueryWin { contig: number; start: number; end: number }
export interface RowIn { contig: number; flipped: boolean; len: number }
const PAD = 10e6, MINH = 12;
type Piece = { qc: number; ts: number; te: number; qlo: number; qhi: number };
function pieces(d: { rec?: Records; level?: LodLevel }, win: QueryWin, s: number, e: number): Piece[] {
  const r = d.level ?? d.rec, out: Piece[] = [];
  if (!r) return out;
  const n = d.level ? d.level.n : (d.rec as Records).n;
  for (let i = 0; i < n; i++) {
    if (r.tc[i] !== win.contig) continue;
    const ts = r.ts[i], te = r.te[i]; if (te <= s || ts >= e) continue;
    const span = te - ts, a = (Math.max(ts, s) - ts) / span, c = (Math.min(te, e) - ts) / span, qs = r.qs[i], qe = r.qe[i], ql = qe - qs, fwd = r.strand[i] >= 0;
    out.push({ qc: r.qc[i], ts: Math.max(ts, s), te: Math.min(te, e), qlo: fwd ? qs + a * ql : qe - c * ql, qhi: fwd ? qs + c * ql : qe - a * ql });
  }
  return out;
}
/** Height of the query row band for `n` rows of up to `rowH` px: shrinks toward 12 px per row to fit `cap`, then grows so no row overflows. */
export const bandHeight = (n: number, rowH: number, cap: number): number => Math.max(rowH, n * Math.max(MINH, Math.min(rowH, cap / Math.max(1, n))));
export function queryRows(win: QueryWin, rows: RowIn[], data: { rec?: Records; level?: LodLevel }, mode: 'centered' | 'own', width: number, top: number, height: number): QueryRow[] {
  const span = Math.max(1, win.end - win.start), ts = width / span, ps = pieces(data, win, mode === 'centered' ? win.start - PAD : win.start, mode === 'centered' ? win.end + PAD : win.end);
  const h = Math.max(MINH, rows.length ? height / rows.length : height);
  const out = rows.map(rw => {
    const mine = ps.filter(p => p.qc === rw.contig), len = rw.len, d = (q: number) => rw.flipped ? len - q : q;
    let off = 0, scale = ts, first = Infinity;
    for (const p of mine) first = Math.min(first, p.ts);
    if (mode === 'centered') {
      let sw = 0, sd = 0; for (const p of mine) { const w = p.te - p.ts; sw += w; sd += w * ((p.ts + p.te) / 2 - d((p.qlo + p.qhi) / 2)); }
      off = sw ? ((sd / sw) - win.start) * ts : 0;
    } else if (mine.length) {
      let lo = Infinity, hi = -Infinity; for (const p of mine) { const a = d(p.qlo), b = d(p.qhi); lo = Math.min(lo, a, b); hi = Math.max(hi, a, b); }
      const pad = (hi - lo) * 0.05, l0 = lo - pad, w = hi - lo + 2 * pad;
      scale = w * ts <= width ? ts : width / Math.max(1, w); off = -l0 * scale;
    }
    return { row: { contig: rw.contig, flipped: rw.flipped, y: 0, h, offset: off, scale } as QueryRow, first };
  });
  out.sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  return out.map((o, i) => { o.row.y = top + i * h; return o.row; });
}
export const queryX = (row: QueryRow, q: number, len: number): number => (row.flipped ? len - q : q) * row.scale + row.offset;
export const targetX = (win: QueryWin, width: number, t: number): number => (t - win.start) / Math.max(1, win.end - win.start) * width;
export function defaultQueryContigs(m: Pick<SyntenyModel, 'rec' | 'query'>, tc: number): { all: boolean; contigs: number[] } {
  const hit = new Map<number, number>(), r = m.rec;
  for (let i = 0; i < r.n; i++) if (r.tc[i] === tc) hit.set(r.qc[i], (hit.get(r.qc[i]) ?? 0) + r.te[i] - r.ts[i]);
  const l = [...hit].sort((a, b) => m.query.len[b[0]] - m.query.len[a[0]] || b[1] - a[1] || a[0] - b[0]).map(x => x[0]);
  return l.length <= 30 ? { all: true, contigs: l } : { all: false, contigs: l.slice(0, 30) };
}
export function dotOrder(summary: PairSummary, target: ContigTable, query: ContigTable): { t: number[]; q: number[]; flip: Set<number> } {
  const nt = target.name.length, nq = query.name.length, best = new Map<number, { t: number; b: number }>(), fw = new Map<number, [number, number]>();
  for (const [k, c] of summary.cells) {
    const [t, q] = k.split(':').map(Number), f = fw.get(q) ?? [0, 0]; f[0] += c.fwd; f[1] += c.bases; fw.set(q, f);
    const b = best.get(q); if (!b || c.bases > b.b || (c.bases === b.b && t < b.t)) best.set(q, { t, b: c.bases });
  }
  const flip = new Set<number>(); for (const [q, f] of fw) if (f[0] * 2 < f[1]) flip.add(q);
  const q = [...Array(nq).keys()].sort((a, b) => (best.get(a)?.t ?? nt) - (best.get(b)?.t ?? nt) || (best.get(b)?.b ?? 0) - (best.get(a)?.b ?? 0) || a - b);
  return { t: [...Array(nt).keys()], q, flip };
}
