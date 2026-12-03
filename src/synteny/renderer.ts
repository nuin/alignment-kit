import { prepareCanvas } from '../canvas';
import { chrome } from '../genome/colors';
import { lodRange, type LodLevel } from './lod';
import { ESTIMATE } from './types';
import { queryX, targetX, type QueryRow } from './layout';
import { visibleFeatures, matchContig, type BedFeature } from './bed';
import { syntenyColors, opacityFor, idClassOpacity, type Palette, type Strands } from './colors';
import { ticks, tickLabel, tickStep } from './axis';
import type { ContigTable, Records } from './model';
import type { SideIndex } from './index';
export interface RibbonView { target: ContigTable; query: ContigTable; win: { contig: number; start: number; end: number }; rows: QueryRow[]; rec: Records | null; level: LodLevel | null; opacity: 'relative' | 'absolute'; palette: Palette; minId: number; minLen: number; strand: 0 | 1 | -1; idFloor: number; hover: number; selected: number; dark: boolean; targetBed: BedFeature[][]; queryBed: BedFeature[][]; tIndex?: SideIndex; maxBed?: number; colors?: Strands; qaxis?: boolean; batchAbove?: number }
type Cols = Records | LodLevel;
/** Above this many ribbons the renderer fills ribbons of one style together, in paths of at most CHUNK. */
export const BATCH_ABOVE = 2000;
export const CHUNK = 16;
const ALPHAS = 16, BAR = 6, BAND = 20, LANE = 7, LBL = 14, MONO = 'system-ui, sans-serif';
// query features keep their file coordinates: queryX already mirrors a flipped row, so only the strand arrow turns
const turn = (f: BedFeature, flip: boolean): BedFeature => flip ? { ...f, strand: (f.strand ? -f.strand : 0) as 1 | -1 | 0 } : f;
const LEG = ['>=99.9', '99-99.9', '95-99', '<95'];
const nTop = (v: RibbonView) => v.targetBed.length * BAND + LBL;
export const queryBandsH = (v: Pick<RibbonView, 'queryBed'>) => v.queryBed.length * LANE;
const lb = (a: ArrayLike<number>, n: number, key: number) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < key) lo = m + 1; else hi = m; } return lo; };
const crange = (r: Cols, contig: number): [number, number] => { const n = r.n; return [lb(r.tc, n, contig), lb(r.tc, n, contig + 1)]; };
const yT = (v: RibbonView, h: number) => h - nTop(v) - BAR;
const bez = (t: number) => 3 * t * t - 2 * t * t * t;
interface Vis { r: Cols; ids: number[]; lod: boolean; rowOf: Map<number, QueryRow>; hidden: number }
function collect(v: RibbonView): Vis {
  const lod = !!v.level, r: Cols | null = v.level ?? v.rec, rowOf = new Map(v.rows.map(x => [x.contig, x])), ids: number[] = [];
  if (!r) return { r: v.rec as unknown as Cols, ids, lod, rowOf, hidden: 0 };
  const { contig, start, end } = v.win, id0 = Math.fround(v.minId);
  let a = 0, b = r.n, hidden = 0;
  if (lod) [a, b] = lodRange(r as LodLevel, contig, start, end);
  else if (v.tIndex && contig + 1 < v.tIndex.contigStart.length) { const ix = v.tIndex, e0 = ix.contigStart[contig + 1]; let lo = ix.contigStart[contig], hi = e0; while (lo < hi) { const m = (lo + hi) >> 1; if (ix.prefixMaxEnd[m] > start) hi = m; else lo = m + 1; } a = lo; b = e0; }
  else a = lb(r.tc, b, contig);
  for (let i = a; i < b; i++) {
    if (r.tc[i] !== contig) { if (r.tc[i] > contig) break; continue; }
    if (r.ts[i] >= end && !lod) break;
    if (r.te[i] <= start || r.ts[i] >= end || !rowOf.has(r.qc[i])) continue;
    if ((v.strand && r.strand[i] !== v.strand) || r.id[i] < id0 || r.te[i] - r.ts[i] < v.minLen) { hidden++; continue; }
    ids.push(i);
  }
  return { r, ids, lod, rowOf, hidden };
}
interface Geo { tx0: number; tx1: number; qa: number; qb: number; y0: number; y1: number }
function geo(v: RibbonView, vis: Vis, i: number, w: number, h: number): Geo {
  const r = vis.r, row = vis.rowOf.get(r.qc[i]) as QueryRow, len = v.query.len[r.qc[i]], f = r.strand[i] >= 0;
  const xs = queryX(row, r.qs[i], len), xe = queryX(row, r.qe[i], len);
  return { tx0: targetX(v.win, w, r.ts[i]), tx1: targetX(v.win, w, r.te[i]), qa: f ? xs : xe, qb: f ? xe : xs, y0: row.y + row.h, y1: yT(v, h) };
}
export const targetTrackH = (v: Pick<RibbonView, 'targetBed'>) => v.targetBed.length * BAND + LBL + BAR;
/** Records or bins drawn for a view, in drawing order, with the filters and row set applied. */
export function visibleRibbons(v: RibbonView): { r: Cols; ids: number[]; hidden: number } { const { r, ids, hidden } = collect(v); return { r, ids, hidden }; }
export interface RibbonShape { i: number; tx0: number; tx1: number; qa: number; qb: number; y0: number; y1: number; fwd: boolean; alpha: number; lod: boolean; est: boolean }
/** The ribbon geometry the canvas draws, for SVG export. */
export function ribbonList(v: RibbonView, w: number, h: number): RibbonShape[] {
  const vis = collect(v), { r, ids, lod } = vis; let mn = Infinity, mx = -Infinity; for (const i of ids) { mn = Math.min(mn, r.id[i]); mx = Math.max(mx, r.id[i]); }
  return ids.map(i => { const g = geo(v, vis, i, w, h); return { i, ...g, tx1: Math.max(g.tx1, g.tx0 + 1), fwd: r.strand[i] >= 0, alpha: opacityFor(r.id[i], v.opacity, mn, mx), lod, est: !lod && ESTIMATE.has((r as Records).src[i]) }; });
}
export class RibbonRenderer {
  stats = { drawn: 0, level: false, hiddenFeatures: 0, hiddenRecords: 0, fast: false, groups: 0, records: 0 };
  private last = { w: 0, h: 0 };
  private pat = new Map<string, CanvasPattern | null>();
  private hatch(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | string {
    if (typeof document === 'undefined') return color;
    let p = this.pat.get(color);
    if (p === undefined) {
      const t = document.createElement('canvas'); t.width = t.height = 6; const c = t.getContext('2d');
      if (c) { c.strokeStyle = color; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 6); c.lineTo(6, 0); c.stroke(); }
      p = c ? ctx.createPattern(t, 'repeat') : null; this.pat.set(color, p ?? null);
    }
    return p ?? color;
  }
  ribbons(canvas: HTMLCanvasElement, v: RibbonView, w: number, h: number): void {
    const ctx = prepareCanvas(canvas, w, h), vis = collect(v), { r, ids, lod } = vis, col = syntenyColors(v.dark, v.palette, v.colors);
    this.last = { w, h }; this.stats.drawn = ids.length; this.stats.level = lod; this.stats.hiddenRecords = vis.hidden; this.stats.records = lod ? ids.reduce((s, i) => s + (r as LodLevel).count[i], 0) : ids.length;
    const batch = ids.length > (v.batchAbove ?? BATCH_ABOVE); this.stats.fast = batch; this.stats.groups = 0;
    if (!ids.length) return;
    let mn = Infinity, mx = -Infinity; for (const i of ids) { mn = Math.min(mn, r.id[i]); mx = Math.max(mx, r.id[i]); }
    const one = (i: number, a: number, hot: boolean) => {
      const g = geo(v, vis, i, w, h), x1 = Math.max(g.tx1, g.tx0 + 1), lo = Math.min(g.tx0, x1, g.qa, g.qb), hi = Math.max(g.tx0, x1, g.qa, g.qb);
      if (hi < 0 || lo > w) return;
      const fwd = r.strand[i] >= 0, color = fwd ? col.fwd : col.rev, ym = (g.y0 + g.y1) / 2, est = !lod && ESTIMATE.has((r as Records).src[i]);
      ctx.beginPath(); ctx.moveTo(g.tx0, g.y1); ctx.bezierCurveTo(g.tx0, ym, g.qa, ym, g.qa, g.y0); ctx.lineTo(g.qb, g.y0); ctx.bezierCurveTo(g.qb, ym, x1, ym, x1, g.y1); ctx.closePath();
      ctx.globalAlpha = hot ? 1 : a; ctx.fillStyle = color; ctx.fill();
      if (lod) { ctx.fillStyle = this.hatch(ctx, color); ctx.globalAlpha = Math.min(1, a + 0.2); ctx.fill(); }
      if (est || hot) { ctx.globalAlpha = 1; ctx.strokeStyle = hot ? chrome(v.dark).ink : color; ctx.lineWidth = hot ? 1.5 : 1; ctx.setLineDash(est && !hot ? [3, 2] : []); ctx.stroke(); ctx.setLineDash([]); }
    };
    const skip = new Set([v.hover, v.selected]);
    if (batch) {
      // per (strand, quantized alpha, estimate): ribbons under 1 px wide at both ends are one stroked path of line segments, the rest are filled CHUNK at a time (one path of 20,000 overlapping ribbons took 216 to 400 ms to fill)
      const grp = new Map<number, number[]>(), q = (a: number) => Math.round(a * ALPHAS);
      for (const i of ids) {
        if (!lod && skip.has(i)) continue; const g = geo(v, vis, i, w, h), x1 = Math.max(g.tx1, g.tx0 + 1);
        if (Math.max(g.tx0, x1, g.qa, g.qb) < 0 || Math.min(g.tx0, x1, g.qa, g.qb) > w) continue;
        const est = !lod && ESTIMATE.has((r as Records).src[i]), line = g.tx1 - g.tx0 < 1 && Math.abs(g.qb - g.qa) < 1, k = (((q(opacityFor(r.id[i], v.opacity, mn, mx)) * 2 + (r.strand[i] >= 0 ? 1 : 0)) * 2) + (est ? 1 : 0)) * 2 + (line ? 1 : 0);
        let l = grp.get(k); if (!l) grp.set(k, l = []); l.push(i);
      }
      this.stats.groups = grp.size;
      const ord = (k: number) => (k >> 3) * 2 + ((k >> 2 & 1) ^ (k >> 3 & 1)); // low to high opacity, the strand on top alternating by step so neither covers the other
      for (const [k, l] of [...grp].sort((x, y) => ord(x[0]) - ord(y[0]) || x[0] - y[0])) {
        const line = !!(k & 1), est = !!(k >> 1 & 1), fwd = !!(k >> 2 & 1), a = (k >> 3) / ALPHAS, color = fwd ? col.fwd : col.rev; let m = 0;
        const flush = () => { ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fill(); if (lod) { ctx.fillStyle = this.hatch(ctx, color); ctx.globalAlpha = Math.min(1, a + 0.2); ctx.fill(); } if (est) { ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]); } m = 0; };
        if (line) { // ribbons under 1 px wide at both ends: one segment each, stroked together
          ctx.beginPath(); for (const i of l) { const g = geo(v, vis, i, w, h); ctx.moveTo((g.tx0 + g.tx1) / 2, g.y1); ctx.lineTo((g.qa + g.qb) / 2, g.y0); }
          ctx.globalAlpha = lod ? Math.min(1, a + 0.2) : a; ctx.strokeStyle = color; ctx.lineWidth = 0.5; ctx.setLineDash(est ? [3, 2] : []); ctx.stroke(); ctx.setLineDash([]); continue;
        }
        for (const i of l) {
          const g = geo(v, vis, i, w, h), x1 = Math.max(g.tx1, g.tx0 + 1), ym = (g.y0 + g.y1) / 2; if (!m) ctx.beginPath();
          // one winding for every ribbon, so overlaps in a path add instead of cancelling
          ctx.moveTo(g.tx0, g.y1);
          if ((g.qb - g.qa) + (x1 - g.tx0) >= 0) { ctx.bezierCurveTo(g.tx0, ym, g.qa, ym, g.qa, g.y0); ctx.lineTo(g.qb, g.y0); ctx.bezierCurveTo(g.qb, ym, x1, ym, x1, g.y1); } else { ctx.lineTo(x1, g.y1); ctx.bezierCurveTo(x1, ym, g.qb, ym, g.qb, g.y0); ctx.lineTo(g.qa, g.y0); ctx.bezierCurveTo(g.qa, ym, g.tx0, ym, g.tx0, g.y1); }
          ctx.closePath(); if (++m >= CHUNK) flush();
        }
        if (m) flush();
      }
    } else for (const i of ids) { if (!lod && skip.has(i)) continue; one(i, opacityFor(r.id[i], v.opacity, mn, mx), false); }
    if (!lod) for (const i of new Set([v.selected, v.hover])) if (i >= 0 && ids.includes(i)) one(i, 1, true);
    ctx.globalAlpha = 1;
  }
  tracks(canvas: HTMLCanvasElement, v: RibbonView, w: number, h: number): void {
    const ctx = prepareCanvas(canvas, w, h), t = chrome(v.dark), r = v.rec ?? v.level, { contig, start, end } = v.win, ts = w / Math.max(1, end - start);
    ctx.font = `11px ${MONO}`; ctx.textBaseline = 'middle'; this.stats.hiddenFeatures = 0;
    const span = new Map<number, [number, number]>(); let ta = Infinity, tb = -Infinity;
    if (r) { const [a0, b0] = crange(r, contig); for (let i = a0; i < b0; i++) { ta = Math.min(ta, r.ts[i]); tb = Math.max(tb, r.te[i]); const s = span.get(r.qc[i]) ?? [Infinity, -Infinity]; s[0] = Math.min(s[0], r.qs[i]); s[1] = Math.max(s[1], r.qe[i]); span.set(r.qc[i], s); } }
    const bar = (x0: number, x1: number, y: number, a: [number, number] | undefined, tx: (p: number) => number) => {
      ctx.strokeStyle = t.muted; ctx.lineWidth = BAR; ctx.globalAlpha = 0.45; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(x0, y + BAR / 2); ctx.lineTo(x1, y + BAR / 2); ctx.stroke(); ctx.setLineDash([]);
      if (a) { ctx.globalAlpha = 1; ctx.strokeStyle = t.ink; ctx.beginPath(); ctx.moveTo(tx(a[0]), y + BAR / 2); ctx.lineTo(tx(a[1]), y + BAR / 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
    };
    const label = (s: string, x: number, y: number) => { const m = ctx.measureText(s).width; ctx.fillStyle = t.bg; ctx.globalAlpha = 0.85; ctx.fillRect(x - 2, y - 7, m + 4, 14); ctx.globalAlpha = 1; ctx.fillStyle = t.ink; ctx.fillText(s, x, y); };
    const feats = (fs: BedFeature[], name: string, len: number, flip: boolean, s: number, e: number, x: (p: number) => number, y: number, hh: number) => {
      const own = fs.filter(f => matchContig(f.contig, [name]) === 0).map(f => turn(f, flip)), sh = visibleFeatures(own, s, e, v.maxBed); this.stats.hiddenFeatures += sh.hidden;
      for (const f of sh.shown) {
        const a = Math.min(x(f.start), x(f.end)), b = Math.max(x(f.start), x(f.end)), bw = Math.max(1, b - a); ctx.fillStyle = f.color ?? t.accent;
        if (f.blocks?.length) { ctx.fillRect(a, y + hh / 2 - 0.5, bw, 1); for (const [bs, be] of f.blocks) { const p = Math.min(x(bs), x(be)), q = Math.max(x(bs), x(be)); ctx.fillRect(p, y, Math.max(1, q - p), hh); } } else ctx.fillRect(a, y, bw, hh);
        if (f.strand && bw > 8) { ctx.fillStyle = t.bg; ctx.fillText(f.strand > 0 ? '›' : '‹', a + bw / 2 - 2, y + hh / 2); }
      }
    };
    for (const row of v.rows) {
      const len = v.query.len[row.contig], y = row.y + row.h - BAR, qx = (p: number) => queryX(row, p, len), a = span.get(row.contig);
      bar(Math.max(0, Math.min(qx(0), qx(len))), Math.min(w, Math.max(qx(0), qx(len))), y, a, qx);
      if (v.qaxis && row.scale > 0) {
        const d0 = -row.offset / row.scale, d1 = (w - row.offset) / row.scale, lo = Math.max(0, Math.min(d0, d1)), hi = Math.min(len, Math.max(d0, d1)), tk = ticks(row.flipped ? len - hi : lo, row.flipped ? len - lo : hi, 6), st = tickStep(tk);
        ctx.strokeStyle = t.muted; ctx.fillStyle = t.muted; ctx.lineWidth = 1; ctx.font = `9px ${MONO}`;
        for (const p of tk) { const px = qx(p); ctx.beginPath(); ctx.moveTo(px, y - 3); ctx.lineTo(px, y); ctx.stroke(); if (row.h >= 26 && px > 120) ctx.fillText(tickLabel(p, st), px + 2, y - 7); }
        ctx.font = `11px ${MONO}`;
      }
      const nm = v.query.name[row.contig], sc = Math.abs(row.scale - ts) > 1e-9 * ts ? ` ${Math.round(1 / row.scale * 100) / 100} bp/px` : '';
      const qh = queryBandsH(v); label(nm + (row.flipped ? ' (flipped)' : '') + sc, 4, row.y + qh + Math.max(7, (row.h - BAR - qh) / 2));
      v.queryBed.forEach((fs, k) => { const yy = row.y + k * LANE; if (yy + LANE <= y) feats(fs, nm, len, row.flipped, 0, len, qx, yy, LANE - 1); });
    }
    const y = yT(v, h), tx = (p: number) => targetX(v.win, w, p), len = v.target.len[contig];
    bar(Math.max(0, tx(0)), Math.min(w, tx(len)), y, ta <= tb ? [ta, tb] : undefined, tx);
    label(v.target.name[contig] ?? '', 4, y + BAR + 7);
    const tk = ticks(start, Math.min(end, len), 10), st = tickStep(tk), nw = ctx.measureText(v.target.name[contig] ?? '').width + 12;
    ctx.strokeStyle = t.muted; ctx.fillStyle = t.muted; ctx.lineWidth = 1; ctx.font = `10px ${MONO}`;
    for (const p of tk) { const px = tx(p); if (px < 0 || px > w) continue; ctx.beginPath(); ctx.moveTo(px, y + BAR); ctx.lineTo(px, y + BAR + 3); ctx.stroke(); if (px > nw) ctx.fillText(tickLabel(p, st), px + 2, y + BAR + 9); }
    ctx.font = `11px ${MONO}`;
    if (v.opacity === 'absolute') {
      const col = syntenyColors(v.dark, v.palette, v.colors); let x = w - 4; ctx.font = `10px ${MONO}`;
      for (let c = 3; c >= 0; c--) { x -= ctx.measureText(LEG[c]).width; ctx.globalAlpha = 1; ctx.fillStyle = t.muted; ctx.fillText(LEG[c], x, 8); x -= 12; ctx.globalAlpha = idClassOpacity(c); ctx.fillStyle = col.fwd; ctx.fillRect(x, 3, 10, 10); x -= 8; }
      ctx.globalAlpha = 1; ctx.font = `11px ${MONO}`;
    }
    v.targetBed.forEach((fs, k) => feats(fs, v.target.name[contig] ?? '', len, false, start, end, tx, y + BAR + LBL + k * BAND + 2, BAND - 6));
  }
  idStrip(canvas: HTMLCanvasElement, v: RibbonView, w: number, h: number): void {
    const ctx = prepareCanvas(canvas, w, h), t = chrome(v.dark), vis = collect(v), { r, ids } = vis, col = syntenyColors(v.dark, v.palette, v.colors);
    ctx.font = `10px ${MONO}`; ctx.textBaseline = 'middle'; if (!ids.length) return;
    let mn = Infinity, mx = -Infinity; for (const i of ids) { mn = Math.min(mn, r.id[i]); mx = Math.max(mx, r.id[i]); }
    const lo = Math.max(Math.fround(v.idFloor), mn), hi = Math.max(mx, lo + 1e-4), pad = 4, y = (id: number) => h - pad - (Math.min(hi, Math.max(lo, id)) - lo) / (hi - lo) * (h - 2 * pad);
    ctx.strokeStyle = t.line; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    for (const i of ids) {
      const x0 = targetX(v.win, w, r.ts[i]), x1 = Math.max(targetX(v.win, w, r.te[i]), x0 + 1), yy = y(r.id[i]);
      ctx.fillStyle = r.strand[i] >= 0 ? col.fwd : col.rev; ctx.fillRect(x0, yy - 1, x1 - x0, 2);
      if (r.id[i] < lo) { ctx.beginPath(); ctx.moveTo(x0, yy - 4); ctx.lineTo(x0 + 3, yy - 1); ctx.lineTo(x0 - 3, yy - 1); ctx.closePath(); ctx.fill(); }
    }
    ctx.fillStyle = t.muted; ctx.fillText((hi * 100).toFixed(1) + '%', 4, 8); ctx.fillText((lo * 100).toFixed(1) + '%', 4, h - 8);
  }
  minimap(canvas: HTMLCanvasElement, v: RibbonView, w: number, h: number): void {
    const ctx = prepareCanvas(canvas, w, h), t = chrome(v.dark), r = v.rec ?? v.level, { contig, start, end } = v.win, len = Math.max(1, v.target.len[contig] ?? 1), col = syntenyColors(v.dark, v.palette, v.colors);
    const f = new Int32Array(w + 2), q = new Int32Array(w + 2), px = (p: number) => Math.max(0, Math.min(w, Math.floor(p / len * w)));
    if (r) { const [a0, b0] = crange(r, contig); for (let i = a0; i < b0; i++) { const d = r.strand[i] >= 0 ? f : q; d[px(r.ts[i])]++; d[Math.max(px(r.ts[i]) + 1, px(r.te[i]) + 1)]--; } }
    let a = 0, b = 0; const mid = h / 2, bh = Math.max(2, h - 8);
    for (let x = 0; x < w; x++) { a += f[x]; b += q[x]; if (a > 0 || b > 0) { ctx.fillStyle = a >= b ? col.fwd : col.rev; ctx.globalAlpha = 0.7; ctx.fillRect(x, mid - bh / 2, 1, bh); } }
    ctx.globalAlpha = 1; const x0 = start / len * w, x1 = Math.max(x0 + 2, end / len * w);
    ctx.fillStyle = t.accent; ctx.globalAlpha = 0.18; ctx.fillRect(x0, 0, x1 - x0, h); ctx.globalAlpha = 1; ctx.strokeStyle = t.accent; ctx.lineWidth = 1.5; ctx.strokeRect(x0, 0.5, x1 - x0, h - 1);
  }
  /** The annotation feature under a point, as read from the BED file (not mirrored), with its side and track. */
  featureAt(v: RibbonView, x: number, y: number): { f: BedFeature; side: 't' | 'q'; track: number; contig: string } | null {
    const { h } = this.last; if (!h) return null; const { contig, start, end } = v.win, w = this.last.w;
    const find = (fs: BedFeature[], name: string, len: number, flip: boolean, s: number, e: number, px: (p: number) => number, y0: number, hh: number): BedFeature | null => {
      if (y < y0 || y > y0 + hh) return null;
      const src = fs.filter(f => matchContig(f.contig, [name]) === 0), own = src.map(f => turn(f, flip)), sh = visibleFeatures(own, s, e, v.maxBed);
      for (let k = sh.shown.length - 1; k >= 0; k--) { const f = sh.shown[k], a = Math.min(px(f.start), px(f.end)), b = Math.max(px(f.start), px(f.end), a + 1); if (x >= a - 0.5 && x <= b + 0.5) return src[own.indexOf(f)]; }
      return null;
    };
    for (const row of v.rows) {
      const len = v.query.len[row.contig], by = row.y + row.h - BAR, nm = v.query.name[row.contig];
      for (let k = 0; k < v.queryBed.length; k++) { const yy = row.y + k * LANE; if (yy + LANE > by) continue; const f = find(v.queryBed[k], nm, len, row.flipped, 0, len, p => queryX(row, p, len), yy, LANE - 1); if (f) return { f, side: 'q', track: k, contig: nm }; }
    }
    const nm = v.target.name[contig] ?? '', len = v.target.len[contig], y0 = yT(v, h) + BAR + LBL;
    for (let k = 0; k < v.targetBed.length; k++) { const f = find(v.targetBed[k], nm, len, false, start, end, p => targetX(v.win, w, p), y0 + k * BAND + 2, BAND - 6); if (f) return { f, side: 't', track: k, contig: nm }; }
    return null;
  }
  hit(v: RibbonView, x: number, y: number): number {
    if (v.level || !v.rec || !this.last.h) return -1;
    const vis = collect(v), { w, h } = this.last;
    for (let k = vis.ids.length - 1; k >= 0; k--) {
      const i = vis.ids[k], g = geo(v, vis, i, w, h);
      if (y < Math.min(g.y0, g.y1) || y > Math.max(g.y0, g.y1)) continue;
      const f = (y - g.y0) / Math.max(1e-9, g.y1 - g.y0); let lo = 0, hi = 1;
      for (let s = 0; s < 30; s++) { const m = (lo + hi) / 2; if (1.5 * m - 1.5 * m * m + m * m * m < f) lo = m; else hi = m; }
      const e = bez(lo), xa = g.qa + (g.tx0 - g.qa) * e, xb = g.qb + (Math.max(g.tx1, g.tx0 + 1) - g.qb) * e;
      if (x >= Math.min(xa, xb) - 0.5 && x <= Math.max(xa, xb) + 0.5) return i;
    }
    return -1;
  }
}
