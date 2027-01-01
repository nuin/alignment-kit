import { byteSource, type ByteSource, type GenomeInput, type Net } from '../genome/source';
import { isGzip } from '../genome/bgzf';
import { buildModel, pickLevel, rangeQuery, type ContigTable, type PairSummary, type Records, type SyntenyModel } from './model';
import type { LodLevel } from './lod';
import { PafLineParser } from './paf';
import type { PafRecord } from './types';
import { SynReader } from './syn';
export interface SyntenySources { alignments: GenomeInput; targetFai?: GenomeInput; queryFai?: GenomeInput; targetName?: string; queryName?: string }
export interface OpenResult { target: ContigTable; query: ContigTable; pairs: { tGenome: string; qGenome: string }[]; records: number; format: 'paf' | 'syn'; cigar: boolean; warnings: string[] }
export interface Limits { records: number; bytes: number }
export interface Win { level: LodLevel | null; rec: Records | null; hidden: number }
type Cig = { cg?: string; cs?: string };
/** Open alignment of one SyntenyWorker (or of the worker script); `gen` numbers opens so a superseded or cancelled open installs nothing. */
export interface Session { gen: number; model?: SyntenyModel; reader?: SynReader; cig?: Map<number, Cig> }
export const newSession = (): Session => ({ gen: 0 });
const LIMITS: Limits = { records: 500_000, bytes: 200 * 2 ** 20 };
const abort = () => new DOMException('Operation cancelled', 'AbortError'), CHUNK = 1 << 20;
const src_ = (i: GenomeInput, n?: Net) => byteSource(i, n?.fetchInit, { origin: n?.pageOrigin, allow: n?.allowOrigins });
function chunks(src: ByteSource, gz: boolean, end: number, live: () => void) {
  let offset = 0;
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      live();
      if (offset >= end) return controller.close();
      const chunk = await src.read(offset, Math.min(offset + (gz ? 65536 : CHUNK), end));
      if (!chunk.length) return controller.close();
      offset += chunk.length;
      controller.enqueue(chunk as Uint8Array<ArrayBuffer>);
    },
  }, { highWaterMark: 0 });
  return (gz ? stream.pipeThrough(new DecompressionStream('gzip')) : stream).getReader();
}
/** The file name without .gz and .paf, as `synteny-canvas prep` names genomes of non-PanSN contigs; '' for text and buffers. */
export function stemOf(i: GenomeInput): string {
  const raw = i instanceof Blob ? ((i as File).name ?? '') : typeof i === 'string' ? i : typeof i === 'object' && 'url' in i ? i.url : '';
  let p = raw; try { p = new URL(raw, 'http://x').pathname; } catch { /* a plain path */ }
  const f = p.split('/').pop() ?? ''; let d = f; try { d = decodeURIComponent(f); } catch { /* keep the raw name */ }
  return d.replace(/\.gz$/i, '').replace(/\.paf$/i, '');
}
const text = async (i: GenomeInput | undefined, n?: Net) => i === undefined ? undefined : new TextDecoder().decode(await src_(i, n).all());
const pairsOf = (t: ContigTable, q: ContigTable, cells: Iterable<string>) => {
  const seen = new Set<string>(), out: OpenResult['pairs'] = [];
  for (const k of cells) { const [a, b] = k.split(':'), tGenome = t.genome[+a], qGenome = q.genome[+b]; if (tGenome === undefined || qGenome === undefined || seen.has(`${tGenome}\t${qGenome}`)) continue; seen.add(`${tGenome}\t${qGenome}`); out.push({ tGenome, qGenome }); }
  return out;
};
/** Opens a PAF (plain or gzip) or a .syn file chosen by magic bytes. Counts omitted PAF records only when EOF was reached. */
export async function openSynteny(s: SyntenySources, ses: Session, net?: Net, onProgress?: (bytes: number) => void, lim: Limits = LIMITS): Promise<OpenResult> {
  const g = ++ses.gen, live = () => { if (ses.gen !== g) throw abort(); };
  const src: ByteSource = src_(s.alignments, net), head = await src.read(0, 6); live();
  if (head.length === 6 && String.fromCharCode(...head) === 'MSASYN') {
    const reader = await SynReader.open(src); live();
    const summary = await reader.summary(); live();
    ses.model = undefined; ses.cig = undefined; ses.reader = reader;
    return { target: reader.target, query: reader.query, pairs: pairsOf(reader.target, reader.query, summary.cells.keys()), records: reader.header.records, format: 'syn', cigar: reader.hasCigar(), warnings: [] };
  }
  const gz = isGzip(head), size = await src.size(); live();
  // For unknown lengths, one extra byte distinguishes a cutoff from true EOF.
  const end = gz ? size ?? Infinity : size === undefined ? lim.bytes + 1 : Math.min(size, lim.bytes);
  const reader = chunks(src, gz, end, live);
  const p = new PafLineParser({ keepCigar: true }), dc = new TextDecoder(), recs: PafRecord[] = [];
  let bytes = 0, total = 0, stopped = false;
  const add = (rs: PafRecord[]) => { total += rs.length; for (const r of rs) if (recs.length < lim.records) recs.push(r); };
  try {
    for (;;) {
      const full = recs.length >= lim.records || bytes >= lim.bytes;
      if (full && !gz && size !== undefined) { stopped = bytes < size; break; }
      const { done, value } = await reader.read(); live();
      if (done) break;
      if (full) { stopped = true; break; }
      const chunk = value.subarray(0, lim.bytes - bytes);
      add(p.push(dc.decode(chunk, { stream: true })));
      bytes += chunk.length; onProgress?.(bytes);
      if (chunk.length < value.length) { stopped = true; break; }
    }
  } finally { await reader.cancel().catch(() => {}); }
  if (!stopped) { add(p.push(dc.decode())); add(p.end()); } live();
  const [tf, qf] = [await text(s.targetFai, net), await text(s.queryFai, net)]; live();
  const m = buildModel(recs, { targetName: s.targetName ?? stemOf(s.alignments), queryName: s.queryName ?? stemOf(s.alignments), targetFai: tf, queryFai: qf }), warnings = [...p.warnings];
  const hidden = total - recs.length;
  if (hidden > 0 || stopped) {
    const count = stopped ? `${recs.length} PAF records loaded, total unknown` : `${hidden} of ${total} PAF records not loaded`;
    const cap = lim.bytes % CHUNK ? `${lim.bytes} bytes` : `${lim.bytes / CHUNK} MiB`;
    warnings.push(`${count} (limit ${lim.records} records or ${cap} uncompressed). Run synteny-canvas prep to make a .syn file.`);
  }
  const cig = new Map<number, Cig>(); for (const r of recs) if (r.cg || r.cs) cig.set(r.line, { ...(r.cg ? { cg: r.cg } : {}), ...(r.cs ? { cs: r.cs } : {}) });
  ses.reader = undefined; ses.model = m; ses.cig = cig;
  return { target: m.target, query: m.query, pairs: pairsOf(m.target, m.query, m.summary.cells.keys()), records: recs.length, format: 'paf', cigar: cig.size > 0, warnings: [...warnings, ...m.warnings] };
}
const copy = (l: LodLevel): LodLevel => ({ ...l, tc: l.tc.slice(), ts: l.ts.slice(), te: l.te.slice(), qc: l.qc.slice(), qs: l.qs.slice(), qe: l.qe.slice(), strand: l.strand.slice(), id: l.id.slice(), bases: l.bases.slice(), count: l.count.slice(), cls: l.cls.slice() });
function pick(r: Records, ids: ArrayLike<number>): Records {
  const n = ids.length, o: Records = { n, tc: new Uint32Array(n), ts: new Float64Array(n), te: new Float64Array(n), qc: new Uint32Array(n), qs: new Float64Array(n), qe: new Float64Array(n), strand: new Int8Array(n), id: new Float32Array(n), src: new Uint8Array(n), mapq: new Uint8Array(n), tp: new Uint8Array(n), line: new Uint32Array(n) };
  for (let i = 0; i < n; i++) { const k = ids[i]; o.tc[i] = r.tc[k]; o.ts[i] = r.ts[k]; o.te[i] = r.te[k]; o.qc[i] = r.qc[k]; o.qs[i] = r.qs[k]; o.qe[i] = r.qe[k]; o.strand[i] = r.strand[k]; o.id[i] = r.id[k]; o.src[i] = r.src[k]; o.mapq[i] = r.mapq[k]; o.tp[i] = r.tp[k]; o.line[i] = r.line[k]; }
  return o;
}
const none = (): never => { throw new Error('No alignment is open.'); };
/** Records or a detail level for a window on one side; `max` caps the records returned and `hidden` counts those left out. */
export async function windowOf(ses: Session, side: 't' | 'q', contig: number, start: number, end: number, max = 20000, fit = max): Promise<Win> {
  if (ses.reader) return ses.reader.window(side, contig, start, end, max, fit);
  const m = ses.model ?? none();
  const lv = side === 't' ? pickLevel(m, contig, start, end, max, fit) : null;
  if (lv) return { level: copy(lv), rec: null, hidden: 0 };
  const ids = rangeQuery(m, side, contig, start, end), keep = ids.subarray(0, max);
  return { level: null, rec: pick(m.rec, keep), hidden: ids.length - keep.length };
}
export async function summaryOf(ses: Session): Promise<PairSummary> { return ses.reader ? ses.reader.summary() : (ses.model ?? none()).summary; }
export async function cigarOf(ses: Session, line: number): Promise<Cig | null> { return ses.reader ? ses.reader.cigar(line) : (ses.model ?? none(), ses.cig?.get(line) ?? null); }
