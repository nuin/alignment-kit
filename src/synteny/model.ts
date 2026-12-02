import { splitPanSN, type PafRecord } from './paf';
import { buildIndex, type SideIndex } from './index';
import { buildLod, buildSummary, type LodLevel } from './lod';
export interface ContigTable { genome: string[]; name: string[]; len: Float64Array }
export interface Records { n: number; tc: Uint32Array; ts: Float64Array; te: Float64Array; qc: Uint32Array; qs: Float64Array; qe: Float64Array; strand: Int8Array; id: Float32Array; src: Uint8Array; mapq: Uint8Array; tp: Uint8Array; line: Uint32Array }
export interface SummaryGrid { tb: number; qb: number; cells: Map<string, { bases: number; fwd: number }> }
export interface PairSummary { cells: Map<string, { bases: number; id: number; fwd: number }>; grid?: SummaryGrid }
export interface SyntenyModel { target: ContigTable; query: ContigTable; rec: Records; tIndex: SideIndex; qIndex: SideIndex; lod: LodLevel[]; summary: PairSummary; warnings: string[] }
export interface ModelOpts { targetName?: string; queryName?: string; targetFai?: string; queryFai?: string; limit?: number }
type Tab = { ids: Map<string, number>; genome: string[]; name: string[]; len: number[]; dflt: string };
const tab = (dflt: string, fai?: string): Tab => {
  const t: Tab = { ids: new Map(), genome: [], name: [], len: [], dflt };
  if (fai) for (const l of fai.split(/\r?\n/)) { const c = l.split('\t'), n = +c[1]; if (c[0] && n > 0) add(t, c[0], n); }
  return t;
};
function add(t: Tab, raw: string, len: number): number {
  let i = t.ids.get(raw);
  if (i === undefined) { const p = splitPanSN(raw); i = t.name.length; t.ids.set(raw, i); t.genome.push(p.genome ?? t.dflt); t.name.push(p.contig); t.len.push(len); } else t.len[i] = Math.max(t.len[i], len);
  return i;
}
const done = (t: Tab): ContigTable => ({ genome: t.genome, name: t.name, len: Float64Array.from(t.len) });
export function buildModel(recs: PafRecord[], opts: ModelOpts = {}): SyntenyModel {
  const n = recs.length;
  if (opts.limit !== undefined && n > opts.limit) throw new Error(`${n} records exceed the ${opts.limit} record limit`);
  const T = tab(opts.targetName ?? '', opts.targetFai), Q = tab(opts.queryName ?? '', opts.queryFai), tc = new Uint32Array(n), qc = new Uint32Array(n);
  for (let i = 0; i < n; i++) { tc[i] = add(T, recs[i].tName, recs[i].tLen); qc[i] = add(Q, recs[i].qName, recs[i].qLen); }
  const ord = new Uint32Array(n); for (let i = 0; i < n; i++) ord[i] = i;
  ord.sort((a, b) => tc[a] - tc[b] || recs[a].tStart - recs[b].tStart || recs[a].tEnd - recs[b].tEnd || recs[a].line - recs[b].line);
  const rec: Records = { n, tc: new Uint32Array(n), ts: new Float64Array(n), te: new Float64Array(n), qc: new Uint32Array(n), qs: new Float64Array(n), qe: new Float64Array(n), strand: new Int8Array(n), id: new Float32Array(n), src: new Uint8Array(n), mapq: new Uint8Array(n), tp: new Uint8Array(n), line: new Uint32Array(n) };
  for (let i = 0; i < n; i++) {
    const r = recs[ord[i]]; rec.tc[i] = tc[ord[i]]; rec.ts[i] = r.tStart; rec.te[i] = r.tEnd; rec.qc[i] = qc[ord[i]]; rec.qs[i] = r.qStart; rec.qe[i] = r.qEnd;
    rec.strand[i] = r.strand; rec.id[i] = r.identity; rec.src[i] = r.source; rec.mapq[i] = Math.min(255, r.mapq); rec.tp[i] = r.tp; rec.line[i] = r.line;
  }
  const target = done(T), query = done(Q);
  return { target, query, rec, tIndex: buildIndex(n, target.name.length, rec.tc, rec.ts, rec.te, true), qIndex: buildIndex(n, query.name.length, rec.qc, rec.qs, rec.qe), lod: buildLod(rec, target, query), summary: buildSummary(rec, target, query), warnings: [] };
}
export { rangeQuery, hitTest } from './index';
export { pickLevel } from './lod';
