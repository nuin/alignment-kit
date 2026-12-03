import { createAlignment } from '../model';
import type { Alignment } from '../types';
import type { SyntenyViewer } from './viewer';
import { byteSource } from '../genome/source';
import { parseFai, readSlice, type FaiEntry } from './fai';
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface BlockRec { tName: string; tStart: number; tEnd: number; qName: string; qStart: number; qEnd: number; strand: 1 | -1 }
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface BlockCig { cg?: string; cs?: string }
/**
 * What openBlock needs from the alignment viewer: any object with setAlignment, such as an AlignmentViewer from @nuin/msa-canvas.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export interface BlockTarget { setAlignment(alignment: Alignment): Promise<void> }
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface BlockOpts { max?: number; center?: number }
type Op = [kind: 'M' | 'I' | 'D', n: number];
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export const MAX_COLS = 200000;
const PAIR: Record<string, string> = { A: 'T', T: 'A', U: 'A', C: 'G', G: 'C', R: 'Y', Y: 'R', K: 'M', M: 'K', B: 'V', V: 'B', D: 'H', H: 'D' };
/**
 * Reverse complement keeping case; IUPAC pairs swap, S, W, N and other symbols stay.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export function revComp(s: string): string {
  let o = ''; for (let i = s.length - 1; i >= 0; i--) { const c = s[i], u = c.toUpperCase(), p = PAIR[u]; o += p ? (c === u ? p : p.toLowerCase()) : c; }
  return o;
}
function opsOf(c: BlockCig): Op[] {
  const o: Op[] = [];
  if (c.cg) for (const [, n, k] of c.cg.matchAll(/(\d+)([MIDNSHP=X])/g)) { if (k === 'I') o.push(['I', +n]); else if (k === 'D' || k === 'N') o.push(['D', +n]); else if (k === 'M' || k === '=' || k === 'X') o.push(['M', +n]); }
  else if (c.cs) for (const [, k, b] of c.cs.matchAll(/([:*+\-=~])([^:*+\-=~]*)/g)) {
    if (k === ':') o.push(['M', +b]); else if (k === '*') o.push(['M', 1]); else if (k === '=') o.push(['M', b.length]); else if (k === '+') o.push(['I', b.length]); else if (k === '-') o.push(['D', b.length]); else o.push(['D', +(/\d+/.exec(b)?.[0] ?? 0)]);
  } else throw new Error('This record has no CIGAR to rebuild the alignment from.');
  return o.filter(x => x[1] > 0);
}
export interface BlockPlan { ops: Op[]; total: number; c0: number; c1: number; t0: number; t1: number; q0: number; q1: number }
const eat = (k: Op[0], n: number): [number, number] => [k === 'I' ? 0 : n, k === 'D' ? 0 : n];
/** Column window and the bases it consumes from the left of the oriented alignment. */
export function planBlock(rec: BlockRec, cig: BlockCig, opts: BlockOpts = {}): BlockPlan {
  const ops = opsOf(cig); let total = 0, tl = 0, ql = 0;
  for (const [k, n] of ops) { total += n; const [a, b] = eat(k, n); tl += a; ql += b; }
  if (tl !== rec.tEnd - rec.tStart || ql !== rec.qEnd - rec.qStart) throw new Error(`The CIGAR spans ${tl} target and ${ql} query bases; the record spans ${rec.tEnd - rec.tStart} and ${rec.qEnd - rec.qStart}.`);
  const max = Math.max(1, opts.max ?? MAX_COLS); let c0 = 0, c1 = total;
  if (total > max) { c0 = Math.min(total - max, Math.max(0, Math.floor((opts.center ?? total / 2) - max / 2))); c1 = c0 + max; }
  let col = 0, t0 = 0, q0 = 0, t1 = 0, q1 = 0;
  for (const [k, n] of ops) {
    const s = Math.min(Math.max(c0 - col, 0), n), e = Math.min(Math.max(c1 - col, 0), n);
    t0 += k === 'I' ? 0 : s; q0 += k === 'D' ? 0 : s; t1 += k === 'I' ? 0 : e; q1 += k === 'D' ? 0 : e; col += n;
  }
  return { ops, total, c0, c1, t0, t1, q0, q1 };
}
/** Alignment column holding target base `t` (0-based, relative to the record start); the nearest end when outside. */
export function targetColumn(rec: BlockRec, cig: BlockCig, t: number): number {
  let col = 0, ti = 0; for (const [k, n] of opsOf(cig)) { if (k !== 'I') { if (t < ti + n) return col + (k === 'M' ? t - ti : 0); ti += n; } col += n; } return col;
}
/** Builds the two rows for the window of `p`; `tS` and `qS` are the window slices with the query already oriented. */
function buildBlock(rec: BlockRec, p: BlockPlan, tS: string, qS: string): Alignment {
  if (tS.length !== p.t1 - p.t0 || qS.length !== p.q1 - p.q0) throw new Error('Sequence slices do not match the alignment window.');
  const T: string[] = [], Q: string[] = []; let col = 0, ti = 0, qi = 0;
  for (const [k, n] of p.ops) {
    const s = Math.min(Math.max(p.c0 - col, 0), n), e = Math.min(Math.max(p.c1 - col, 0), n), m = e - s; col += n; if (m <= 0) continue;
    if (k !== 'I') { T.push(tS.slice(ti, ti + m)); ti += m; } else T.push('-'.repeat(m));
    if (k !== 'D') { Q.push(qS.slice(qi, qi + m)); qi += m; } else Q.push('-'.repeat(m));
  }
  const fwd = rec.strand > 0, ts = rec.tStart + 1 + p.t0, qs = fwd ? rec.qStart + 1 + p.q0 : rec.qEnd - p.q0;
  return createAlignment([
    { id: 'target', name: `${rec.tName}:${ts}-${rec.tStart + p.t1}`, sequence: T.join(''), metadata: { start: ts } },
    { id: 'query', name: `${rec.qName}:${fwd ? `${qs}-${rec.qStart + p.q1}` : `${rec.qEnd - p.q1 + 1}-${qs}`} (${fwd ? '+' : '-'})`, sequence: Q.join(''), metadata: { start: qs } }],
  { name: `${rec.tName} vs ${rec.qName}${p.total > p.c1 - p.c0 ? ` (columns ${p.c0 + 1}-${p.c1} of ${p.total})` : ''}`, metadata: { format: 'synteny-block', synteny: { ...rec, columns: p.total, firstColumn: p.c0 + 1, lastColumn: p.c1, truncated: p.total > p.c1 - p.c0 } } });
}
/**
 * The 2-row alignment of a record from full target and query slices (query as in the forward genome); capped at 200,000 columns around `center`.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export function blockToAlignment(rec: BlockRec, tSeq: string, qSeq: string, cig: BlockCig, opts: BlockOpts = {}): Alignment {
  if (tSeq.length !== rec.tEnd - rec.tStart || qSeq.length !== rec.qEnd - rec.qStart) throw new Error('Sequence lengths do not match the record span.');
  const p = planBlock(rec, cig, opts), q = rec.strand > 0 ? qSeq : revComp(qSeq);
  return buildBlock(rec, p, tSeq.slice(p.t0, p.t1), q.slice(p.q0, p.q1));
}
const dec = (b: Uint8Array) => new TextDecoder().decode(b);
function contigOf(fai: Map<string, FaiEntry>, n: string) { if (fai.has(n)) return n; const m = [...fai.keys()].filter(k => k.endsWith('#' + n)); return m.length === 1 ? m[0] : n; }
/**
 * Reads both slices for record `line` of the viewer and sets the 2-row alignment on `target`.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export async function openBlock(viewer: SyntenyViewer, record: number, target: BlockTarget): Promise<void> {
  const d = await viewer.blockData(record); if (!d.cig) throw new Error('This alignment has no CIGAR strings.');
  if (!d.targetFasta || !d.queryFasta || !d.targetFai || !d.queryFai) throw new Error('Load target and query FASTA files and their .fai indexes to open the alignment.');
  const r = d.rec, rec: BlockRec = { tName: r.target, tStart: r.tStart, tEnd: r.tEnd, qName: r.query, qStart: r.qStart, qEnd: r.qEnd, strand: r.strand }, st = viewer.getState();
  const p = planBlock(rec, d.cig, { center: targetColumn(rec, d.cig, Math.min(Math.max((st.start + st.end) / 2, r.tStart), r.tEnd) - r.tStart) });
  const open = (i: Parameters<typeof byteSource>[0]) => byteSource(i, d.net.fetchInit, { origin: d.net.pageOrigin, allow: d.net.allowOrigins });
  const [ts, qs, tf, qf] = [open(d.targetFasta), open(d.queryFasta), parseFai(dec(await open(d.targetFai).all())), parseFai(dec(await open(d.queryFai).all()))];
  for (const s of [ts, qs]) { const h = await s.read(0, 2); if (h[0] === 0x1f && h[1] === 0x8b) throw new Error('Gzipped FASTA cannot be read by range. Use plain FASTA.'); }
  const fwd = rec.strand > 0, ql = fwd ? [r.qStart + p.q0, r.qStart + p.q1] : [r.qEnd - p.q1, r.qEnd - p.q0];
  const [tSeq, qRaw] = await Promise.all([readSlice(ts, tf, contigOf(tf, r.target), r.tStart + p.t0, r.tStart + p.t1), readSlice(qs, qf, contigOf(qf, r.query), ql[0], ql[1])]);
  await target.setAlignment(buildBlock(rec, p, tSeq, fwd ? qRaw : revComp(qRaw)));
}
