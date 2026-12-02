import { prepareCanvas } from '../canvas';
import { chrome } from '../genome/colors';
import { syntenyColors, type Palette, type Strands } from './colors';
import type { LodLevel } from './lod';
import type { ContigTable, PairSummary } from './model';
export interface DotView { target: ContigTable; query: ContigTable; order: { t: number[]; q: number[]; flip: Set<number> }; level: LodLevel | null; summary: PairSummary; brush: { tc: number; start: number; end: number; qc: number } | null; dark: boolean; palette?: Palette; colors?: Strands }
export interface DotHit { tc: number; t: number; qc: number; q: number }
interface Geo { ot: number[]; oq: number[]; sx: number; sy: number }
function geo(v: DotView, w: number, h: number): Geo {
  const off = (ord: number[], len: Float64Array) => { const o: number[] = []; let s = 0; for (const c of ord) { o[c] = s; s += len[c]; } return { o, s }; };
  const t = off(v.order.t, v.target.len), q = off(v.order.q, v.query.len);
  return { ot: t.o, oq: q.o, sx: t.s > 0 ? w / t.s : 0, sy: q.s > 0 ? h / q.s : 0 };
}
const qpos = (v: DotView, g: Geo, c: number, p: number) => g.oq[c] + (v.order.flip.has(c) ? v.query.len[c] - p : p);
export class DotPlotRenderer {
  private last = { w: 0, h: 0 };
  draw(canvas: HTMLCanvasElement, v: DotView, w: number, h: number): void {
    const ctx = prepareCanvas(canvas, w, h), t = chrome(v.dark), col = syntenyColors(v.dark, v.palette ?? 'default', v.colors), g = geo(v, w, h); this.last = { w, h };
    ctx.strokeStyle = t.line; ctx.lineWidth = 1; ctx.globalAlpha = 1;
    let x = 0; for (let i = 0; i <= v.order.t.length; i++) { ctx.beginPath(); ctx.moveTo(x * g.sx, 0); ctx.lineTo(x * g.sx, h); ctx.stroke(); if (i < v.order.t.length) x += v.target.len[v.order.t[i]]; }
    let y = 0; for (let i = 0; i <= v.order.q.length; i++) { ctx.beginPath(); ctx.moveTo(0, h - y * g.sy); ctx.lineTo(w, h - y * g.sy); ctx.stroke(); if (i < v.order.q.length) y += v.query.len[v.order.q[i]]; }
    const seg = (fwd: boolean, tc: number, ts: number, te: number, qc: number, qs: number, qe: number) => {
      const fl = v.order.flip.has(qc), up = fwd !== fl, a = qpos(v, g, qc, qs), b = qpos(v, g, qc, qe), lo = Math.min(a, b), hi = Math.max(a, b);
      ctx.strokeStyle = fwd ? col.fwd : col.rev; ctx.beginPath(); ctx.moveTo((g.ot[tc] + ts) * g.sx, h - (up ? lo : hi) * g.sy); ctx.lineTo((g.ot[tc] + te) * g.sx, h - (up ? hi : lo) * g.sy); ctx.stroke();
    };
    ctx.lineWidth = 1.5; ctx.globalAlpha = 0.85;
    const L = v.level, G = v.summary.grid;
    if (L) for (let i = 0; i < L.n; i++) seg(L.strand[i] >= 0, L.tc[i], L.ts[i], L.te[i], L.qc[i], L.qs[i], L.qe[i]);
    else if (G) for (const [k, c] of v.summary.grid!.cells) { const [tc, tb, qc, qb] = k.split(':').map(Number); seg(c.fwd * 2 >= c.bases, tc, tb * G.tb, Math.min(v.target.len[tc], (tb + 1) * G.tb), qc, qb * G.qb, Math.min(v.query.len[qc], (qb + 1) * G.qb)); }
    else for (const [k, c] of v.summary.cells) { const [tc, qc] = k.split(':').map(Number); seg(c.fwd * 2 >= c.bases, tc, 0, v.target.len[tc], qc, 0, v.query.len[qc]); }
    ctx.globalAlpha = 1;
    const b = v.brush;
    if (b && g.ot[b.tc] !== undefined && g.oq[b.qc] !== undefined) {
      const x0 = (g.ot[b.tc] + b.start) * g.sx, x1 = (g.ot[b.tc] + b.end) * g.sx, y0 = h - (g.oq[b.qc] + v.query.len[b.qc]) * g.sy, y1 = h - g.oq[b.qc] * g.sy;
      ctx.fillStyle = t.accent; ctx.globalAlpha = 0.18; ctx.fillRect(x0, y0, Math.max(2, x1 - x0), y1 - y0); ctx.globalAlpha = 1; ctx.strokeStyle = t.accent; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y0, Math.max(2, x1 - x0), y1 - y0);
    }
  }
  hit(v: DotView, x: number, y: number): DotHit | null {
    const { w, h } = this.last; if (!w || !h || x < 0 || y < 0 || x > w || y > h) return null;
    const g = geo(v, w, h); if (!g.sx || !g.sy) return null;
    const px = x / g.sx, py = (h - y) / g.sy, pick = (ord: number[], o: number[], len: Float64Array, p: number) => { for (const c of ord) if (p >= o[c] && p < o[c] + len[c]) return c; return -1; };
    const tc = pick(v.order.t, g.ot, v.target.len, px), qc = pick(v.order.q, g.oq, v.query.len, py); if (tc < 0 || qc < 0) return null;
    const q = py - g.oq[qc];
    return { tc, t: Math.floor(px - g.ot[tc]), qc, q: Math.floor(v.order.flip.has(qc) ? v.query.len[qc] - q : q) };
  }
}
