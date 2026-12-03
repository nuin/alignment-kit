import type { ByteSource } from '../genome/source';
import type { PafRecord } from './types';
import type { ContigTable, PairSummary, Records, SyntenyModel } from './model';
import type { LodLevel } from './lod';
// .syn layout: 64-byte preamble | header JSON | section index (60 bytes per entry) | contig tables (one gzip member) | gzip member per section | trailer (magic, f64 total length).
// Preamble: magic, u16 major, u16 minor, u32 flags (1 = f64 positions, 2 = cigars), u32 offset+length of header, index, contigs, 16-byte file id, u32 CRC of bytes 0..56, u32 CRC of the header JSON.
// Index entry: u8 kind, u8 flags (1 = required), u16 level, u32 contig start, u32 contig end, f64 first start, f64 last start, f64 max end, f64 prefix max end, u32 count, u32 packed length, u32 raw length, u32 CRC of the packed bytes.
// Column blocks hold typed columns in header schema order, each padded to 8 bytes. The schema stores name, dtype, offset (in a block of blockRecords rows) and length (bytes per row); a reader skips a column of an unknown dtype by its length, so minor versions may add columns. LOD sections key first/last start on bin numbers.
const MAGIC = 'MSASYN\0\0', MAJOR = 1, MINOR = 1, GZ_HEAD = 10, WHOLE = 262144, GAP = 65536, SEC = 1 << 20, MAXRAW = 1 << 28, MAXCONTIGS = 1 << 26;
export interface SynHeader { version: number; minor: number; inputName: string; inputSha256: string; tool: string; records: number; bigPos: boolean; blockRecords: number; schema: Record<string, { name: string; dtype: string; offset: number; length: number }[]>; levels: { bin: number; n: number }[]; indexCrc: number; contigsCrc: number }
export interface SynOpts { inputName: string; inputSha256: string; tool: string; keepCigar?: PafRecord[]; blockRecords?: number }
type Kind = 1 | 2 | 3 | 4 | 5 | 6; type DT = 'u8' | 'i8' | 'u32' | 'f32' | 'f64';
const KN: Record<number, string> = { 1: 'records', 2: 'qindex', 3: 'lod', 4: 'summary', 5: 'cigar', 6: 'grid' }, REQ: Record<number, number> = { 1: 1, 2: 1, 3: 0, 4: 1, 5: 0, 6: 0 };
const W: Record<string, number> = { u8: 1, i8: 1, u32: 4, f32: 4, f64: 8 }, CT: Record<DT, { new (b: ArrayBuffer): ArrayLike<number>; from(a: number[]): ArrayLike<number> }> = { u8: Uint8Array, i8: Int8Array, u32: Uint32Array, f32: Float32Array, f64: Float64Array };
const GET: Record<DT, 'getUint8' | 'getInt8' | 'getUint32' | 'getFloat32' | 'getFloat64'> = { u8: 'getUint8', i8: 'getInt8', u32: 'getUint32', f32: 'getFloat32', f64: 'getFloat64' };
const SET: Record<DT, 'setUint8' | 'setInt8' | 'setUint32' | 'setFloat32' | 'setFloat64'> = { u8: 'setUint8', i8: 'setInt8', u32: 'setUint32', f32: 'setFloat32', f64: 'setFloat64' };
const LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1, pad8 = (n: number) => (n + 7) & ~7, IDX = 60;
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array): number { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const ascii = (s: string) => Uint8Array.from(s, ch => ch.charCodeAt(0));
async function pipe(b: Uint8Array, s: CompressionStream | DecompressionStream, cap = Infinity): Promise<Uint8Array> {
  const w = s.writable.getWriter(); w.write(b as BufferSource).catch(() => {}); w.close().catch(() => {});
  const rd = s.readable.getReader(), parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n > cap) { rd.cancel().catch(() => {}); break; } }
  const o = new Uint8Array(n); let p = 0; for (const x of parts) { o.set(x, p); p += x.length; } return o;
}
/** One gzip member with a fixed header (mtime 0, OS 255) around a raw deflate stream, so equal input gives equal bytes. */
async function gz(raw: Uint8Array): Promise<Uint8Array> {
  const d = await pipe(raw, new CompressionStream('deflate-raw')), o = new Uint8Array(GZ_HEAD + d.length + 8), v = new DataView(o.buffer);
  o.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]); o.set(d, GZ_HEAD); v.setUint32(GZ_HEAD + d.length, crc32(raw), true); v.setUint32(GZ_HEAD + d.length + 4, raw.length >>> 0, true);
  return o;
}
/** Inflates at most `cap` bytes plus one chunk, so a caller comparing the length with the declared one rejects a bomb before it grows. */
const gunzip = (b: Uint8Array, cap?: number) => pipe(b, new DecompressionStream('gzip'), cap);
/** Inflates the contigs section, failing once it passes 64 MiB. */
export const inflateContigs = async (cg: Uint8Array): Promise<Uint8Array> => { const r = await gunzip(cg, MAXCONTIGS).catch(() => fail('contigs section is not valid gzip')); if (r.length > MAXCONTIGS) throw new Error('contigs section is too large'); return r; };
const lay = (cols: { name: string; dtype: DT }[], n: number) => { let o = 0; return cols.map(c => { const r = { name: c.name, dtype: c.dtype as string, offset: o, length: W[c.dtype] }; o += pad8(n * W[c.dtype]); return r; }); };
type Col = { name: string; dtype: DT; arr: ArrayLike<number> & { buffer?: ArrayBufferLike; byteOffset?: number } };
function enc(n: number, cols: Col[]): Uint8Array {
  const out = new Uint8Array(cols.reduce((a, c) => a + pad8(n * W[c.dtype]), 0)), v = new DataView(out.buffer); let off = 0;
  for (const c of cols) {
    const w = W[c.dtype];
    if (LE) out.set(new Uint8Array(c.arr.buffer as ArrayBuffer, c.arr.byteOffset, n * w), off);
    /* v8 ignore next */ else for (let i = 0; i < n; i++) (v[SET[c.dtype]] as (o: number, x: number, le: boolean) => void)(off + i * w, c.arr[i], true);
    off += pad8(n * w);
  }
  return out;
}
function dec(raw: Uint8Array, n: number, schema: { name: string; dtype: string; length: number }[]): Record<string, ArrayLike<number>> {
  const out: Record<string, ArrayLike<number>> = {}; let off = 0;
  for (const c of schema) {
    const w = W[c.dtype], k = CT[c.dtype as DT], step = pad8(n * (w || c.length));
    if (!w || !k) { if (!(c.length > 0)) throw new Error(`column ${c.name} has no length`); off += step; continue; }
    const b = raw.slice(off, off + n * w);
    if (b.length < n * w) throw new Error(`column ${c.name} is truncated`);
    if (LE) out[c.name] = new k(b.buffer as ArrayBuffer);
    /* v8 ignore next */
    else { const v = new DataView(b.buffer); out[c.name] = k.from(Array.from({ length: n }, (_, i) => (v[GET[c.dtype as DT]] as (o: number, le: boolean) => number)(i * w, true))); }
    off += step;
  }
  return out;
}
interface Ent { kind: number; req: number; level: number; cs: number; ce: number; first: number; last: number; maxEnd: number; prefix: number; count: number; clen: number; rlen: number; crc: number; off: number }
interface Sec { kind: Kind; level: number; cs: number; ce: number; first: number; last: number; maxEnd: number; prefix: number; count: number; raw: Uint8Array }
const OPS = 'MIDNSHP=X', CGR = /(\d+)([MIDNSHP=X])/g;
const recCols = (big: boolean): { name: string; dtype: DT }[] => { const p = big ? 'f64' : 'u32'; return [['tc', 'u32'], ['qc', 'u32'], ['ts', p], ['tl', p], ['qs', p], ['ql', p], ['strand', 'i8'], ['id', 'f32'], ['src', 'u8'], ['mapq', 'u8'], ['tp', 'u8'], ['line', 'u32']].map(([name, dtype]) => ({ name, dtype: dtype as DT })); };
const QCOLS = [['qc', 'u32'], ['id', 'u32'], ['qs', 'f64'], ['qe', 'f64']].map(([name, dtype]) => ({ name, dtype: dtype as DT }));
const LCOLS = [['tc', 'u32'], ['ts', 'f64'], ['te', 'f64'], ['qc', 'u32'], ['qs', 'f64'], ['qe', 'f64'], ['strand', 'i8'], ['id', 'f32'], ['bases', 'f64'], ['count', 'u32'], ['cls', 'u8']].map(([name, dtype]) => ({ name, dtype: dtype as DT }));
const num = (a: ArrayLike<number>, p: number, q: number) => { let m = -Infinity; for (let i = p; i < q; i++) m = Math.max(m, a[i]); return m; };
function cigarBlocks(recs: PafRecord[]): Sec[] {
  const rs = recs.filter(r => r.cg || r.cs).sort((a, b) => a.line - b.line), out: Sec[] = [];
  let cur: { r: PafRecord; cg?: number[]; cs?: Uint8Array }[] = [], size = 0;
  const flush = () => {
    if (!cur.length) return; const n = cur.length, parts: Uint8Array[] = [], offs = new Uint32Array(n + 1), flags = new Uint8Array(n), lines = new Uint32Array(n); let p = 0;
    cur.forEach((e, i) => {
      lines[i] = e.r.line; offs[i] = p; flags[i] = (e.cg ? 1 : 0) | (e.cs ? 2 : 0);
      if (e.cg) { const b = new Uint8Array(4 + e.cg.length * 4), v = new DataView(b.buffer); v.setUint32(0, e.cg.length, true); e.cg.forEach((x, k) => v.setUint32(4 + k * 4, x, true)); parts.push(b); p += b.length; }
      if (e.cs) { const b = new Uint8Array(4 + e.cs.length), v = new DataView(b.buffer); v.setUint32(0, e.cs.length, true); b.set(e.cs, 4); parts.push(b); p += b.length; }
    });
    offs[n] = p;
    const raw = new Uint8Array(4 + n * 4 + (n + 1) * 4 + n + p), v = new DataView(raw.buffer); v.setUint32(0, n, true); raw.set(new Uint8Array(lines.buffer), 4); raw.set(new Uint8Array(offs.buffer), 4 + n * 4); raw.set(flags, 4 + n * 4 + (n + 1) * 4);
    let q = 4 + n * 4 + (n + 1) * 4 + n; for (const b of parts) { raw.set(b, q); q += b.length; }
    out.push({ kind: 5, level: 0, cs: 0, ce: 0, first: lines[0], last: lines[n - 1], maxEnd: lines[n - 1], prefix: lines[n - 1], count: n, raw }); cur = []; size = 0;
  };
  for (const r of rs) {
    const e: { r: PafRecord; cg?: number[]; cs?: Uint8Array } = { r };
    if (r.cg) e.cg = [...r.cg.matchAll(CGR)].map(m => { if (+m[1] >= 2 ** 28) throw new Error(`CIGAR run of ${m[1]} bases on line ${r.line} is too long`); return +m[1] * 16 + OPS.indexOf(m[2]); });
    if (r.cs) e.cs = new TextEncoder().encode(r.cs);
    const add = (e.cg ? e.cg.length * 4 + 4 : 0) + (e.cs ? e.cs.length + 4 : 0) + 9;
    if (cur.length && size + add > SEC) flush();
    cur.push(e); size += add;
  }
  flush(); return out;
}
export async function writeSyn(m: SyntenyModel, o: SynOpts): Promise<Uint8Array> {
  const r = m.rec, n = r.n, blk = o.blockRecords ?? 8192, secs: Sec[] = [], big = [...m.target.len, ...m.query.len].some(x => x > 0xffffffff) || (n > 0 && Math.max(num(r.te, 0, n), num(r.qe, 0, n)) > 0xffffffff), schema = recCols(big);
  const P = (a: Float64Array) => big ? a : Uint32Array.from(a), sub = (a: Float64Array, p: number, q: number) => P(a.subarray(p, q));
  for (let li = 0; li < m.lod.length; li++) {
    const L = m.lod[li];
    for (let p = 0; p < L.n; p += blk) {
      const q = Math.min(L.n, p + blk), k = q - p, cols = LCOLS.map(c => ({ ...c, arr: (L[c.name as keyof LodLevel] as Float64Array).slice(p, q) }));
      secs.push({ kind: 3, level: li, cs: L.tc[p], ce: L.tc[q - 1], first: Math.floor(L.ts[p] / L.bin), last: Math.floor(L.ts[q - 1] / L.bin), maxEnd: L.te[q - 1], prefix: Math.floor(L.ts[q - 1] / L.bin), count: k, raw: enc(k, cols) });
    }
  }
  for (let p = 0; p < n; p += blk) {
    const q = Math.min(n, p + blk), k = q - p, ts = r.ts.slice(p, q), d = new Float64Array(k);
    for (let i = 0; i < k; i++) d[i] = ts[i] - (i > 0 && r.tc[p + i] === r.tc[p + i - 1] ? ts[i - 1] : 0);
    const tl = new Float64Array(k), ql = new Float64Array(k); for (let i = 0; i < k; i++) { tl[i] = r.te[p + i] - r.ts[p + i]; ql[i] = r.qe[p + i] - r.qs[p + i]; }
    const a: Record<string, ArrayLike<number>> = { tc: r.tc.subarray(p, q), qc: r.qc.subarray(p, q), ts: P(d), tl: P(tl), qs: sub(r.qs, p, q), ql: P(ql), strand: r.strand.subarray(p, q), id: r.id.subarray(p, q), src: r.src.subarray(p, q), mapq: r.mapq.subarray(p, q), tp: r.tp.subarray(p, q), line: r.line.subarray(p, q) };
    secs.push({ kind: 1, level: 0, cs: r.tc[p], ce: r.tc[q - 1], first: r.ts[p], last: r.ts[q - 1], maxEnd: num(r.te, p, q), prefix: m.tIndex.prefixMaxEnd[q - 1], count: k, raw: enc(k, schema.map(c => ({ ...c, arr: a[c.name] }))) });
  }
  const qo = m.qIndex.order;
  for (let p = 0; p < n; p += blk) {
    const q = Math.min(n, p + blk), k = q - p, qc = new Uint32Array(k), id = new Uint32Array(k), qs = new Float64Array(k), qe = new Float64Array(k);
    for (let i = 0; i < k; i++) { const j = qo[p + i]; qc[i] = r.qc[j]; id[i] = j; qs[i] = r.qs[j]; qe[i] = r.qe[j]; }
    secs.push({ kind: 2, level: 0, cs: qc[0], ce: qc[k - 1], first: qs[0], last: qs[k - 1], maxEnd: num(qe, 0, k), prefix: m.qIndex.prefixMaxEnd[q - 1], count: k, raw: enc(k, [qc, id, qs, qe].map((arr, i) => ({ ...QCOLS[i], arr }))) });
  }
  secs.push({ kind: 4, level: 0, cs: 0, ce: 0, first: 0, last: 0, maxEnd: 0, prefix: 0, count: m.summary.cells.size, raw: new TextEncoder().encode(JSON.stringify([...m.summary.cells].map(([k, c]) => [k, c.bases, c.id, c.fwd]))) });
  const g = m.summary.grid; if (g) secs.push({ kind: 6, level: 0, cs: 0, ce: 0, first: 0, last: 0, maxEnd: 0, prefix: 0, count: g.cells.size, raw: new TextEncoder().encode(JSON.stringify({ tb: g.tb, qb: g.qb, cells: [...g.cells].map(([k, c]) => [k, c.bases, c.fwd]) })) });
  if (o.keepCigar) secs.push(...cigarBlocks(o.keepCigar));
  const rank = (k: number) => k === 4 ? 0 : k === 6 ? 1 : 2; secs.sort((a, b) => rank(a.kind) - rank(b.kind));
  const packed = await Promise.all(secs.map(s => gz(s.raw))), idx = new Uint8Array(secs.length * IDX), iv = new DataView(idx.buffer);
  secs.forEach((s, i) => {
    const b = i * IDX, c = packed[i];
    iv.setUint8(b, s.kind); iv.setUint8(b + 1, REQ[s.kind]); iv.setUint16(b + 2, s.level, true); iv.setUint32(b + 4, s.cs, true); iv.setUint32(b + 8, s.ce, true);
    iv.setFloat64(b + 12, s.first, true); iv.setFloat64(b + 20, s.last, true); iv.setFloat64(b + 28, s.maxEnd, true); iv.setFloat64(b + 36, s.prefix, true);
    iv.setUint32(b + 44, s.count, true); iv.setUint32(b + 48, c.length, true); iv.setUint32(b + 52, s.raw.length, true); iv.setUint32(b + 56, crc32(c), true);
  });
  const contigs = await gz(new TextEncoder().encode(JSON.stringify({ target: { genome: m.target.genome, name: m.target.name, len: [...m.target.len] }, query: { genome: m.query.genome, name: m.query.name, len: [...m.query.len] } })));
  const head: SynHeader = { version: MAJOR, minor: MINOR, inputName: o.inputName, inputSha256: o.inputSha256, tool: o.tool, records: n, bigPos: big, blockRecords: blk, schema: { records: lay(schema, blk), qindex: lay(QCOLS, blk), lod: lay(LCOLS, blk) }, levels: m.lod.map(l => ({ bin: l.bin, n: l.n })), indexCrc: crc32(idx), contigsCrc: crc32(contigs) };
  const hj = new TextEncoder().encode(JSON.stringify(head)), total = 64 + hj.length + idx.length + contigs.length + packed.reduce((a, c) => a + c.length, 0) + 16, out = new Uint8Array(total), v = new DataView(out.buffer);
  let p = 64; out.set(hj, p); const ho = p; p += hj.length; out.set(idx, p); const io = p; p += idx.length; out.set(contigs, p); const co = p; p += contigs.length;
  for (const c of packed) { out.set(c, p); p += c.length; }
  out.set(ascii(MAGIC), 0); v.setUint16(8, MAJOR, true); v.setUint16(10, MINOR, true); v.setUint32(12, (big ? 1 : 0) | (o.keepCigar ? 2 : 0), true);
  [ho, hj.length, io, idx.length, co, contigs.length].forEach((x, i) => v.setUint32(16 + i * 4, x, true));
  const id = new Uint8Array(await crypto.subtle.digest('SHA-256', out.subarray(64, p))).subarray(0, 16); out.set(id, 40);
  v.setUint32(56, crc32(out.subarray(0, 56)), true); v.setUint32(60, crc32(hj), true);
  out.set(ascii(MAGIC), p); v.setFloat64(p + 8, total, true);
  return out;
}
const mkRec = (n: number): Records => ({ n, tc: new Uint32Array(n), ts: new Float64Array(n), te: new Float64Array(n), qc: new Uint32Array(n), qs: new Float64Array(n), qe: new Float64Array(n), strand: new Int8Array(n), id: new Float32Array(n), src: new Uint8Array(n), mapq: new Uint8Array(n), tp: new Uint8Array(n), line: new Uint32Array(n) });
const f64 = (a: ArrayLike<number>) => a instanceof Float64Array ? a : Float64Array.from(a);
function recOf(raw: Uint8Array, n: number, h: SynHeader): Records {
  const c = dec(raw, n, h.schema.records), tc = c.tc as Uint32Array, ts = f64(c.ts).slice(), tl = f64(c.tl), qs = f64(c.qs), ql = f64(c.ql), te = new Float64Array(n), qe = new Float64Array(n);
  for (let i = 0; i < n; i++) { if (i > 0 && tc[i] === tc[i - 1]) ts[i] += ts[i - 1]; te[i] = ts[i] + tl[i]; qe[i] = qs[i] + ql[i]; }
  return { n, tc, ts, te, qc: c.qc as Uint32Array, qs, qe, strand: c.strand as Int8Array, id: c.id as Float32Array, src: c.src as Uint8Array, mapq: c.mapq as Uint8Array, tp: c.tp as Uint8Array, line: c.line as Uint32Array };
}
function take(parts: { r: Records; i: number }[]): Records {
  const o = mkRec(parts.length);
  parts.forEach(({ r, i }, k) => { o.tc[k] = r.tc[i]; o.ts[k] = r.ts[i]; o.te[k] = r.te[i]; o.qc[k] = r.qc[i]; o.qs[k] = r.qs[i]; o.qe[k] = r.qe[i]; o.strand[k] = r.strand[i]; o.id[k] = r.id[i]; o.src[k] = r.src[i]; o.mapq[k] = r.mapq[i]; o.tp[k] = r.tp[i]; o.line[k] = r.line[i]; });
  return o;
}
const cand = (e: Ent, c: number, s: number, en: number) => e.cs <= c && c <= e.ce && (e.cs < e.ce || (e.first < en && e.prefix > s));
const fail = (what: string): never => { throw new Error(what); };
export type SynWindow = { level: LodLevel | null; rec: Records | null; hidden: number };
export class SynReader {
  header!: SynHeader; target!: ContigTable; query!: ContigTable;
  private ents: Ent[] = []; private full?: Uint8Array; private cache = new Map<Ent, Uint8Array>(); private starts: number[] = [];
  private constructor(private src: ByteSource) {}
  static async open(src: ByteSource): Promise<SynReader> { const r = new SynReader(src); await r.init(); return r; }
  private async rd(s: number, e: number): Promise<Uint8Array> {
    if (this.full) return this.full.subarray(s, e);
    const b = await this.src.read(s, e);
    if (b.length > e - s) { this.full = b; return b.subarray(s, e); }
    return b;
  }
  private async span(s: number, e: number, first: Uint8Array): Promise<Uint8Array> { return e <= first.length ? first.subarray(s, e) : this.rd(s, e); }
  private async init() {
    const first = await this.rd(0, WHOLE);
    if (first.length < 64 || String.fromCharCode(...first.subarray(0, 6)) !== 'MSASYN') throw new Error('not a .syn file: bad magic');
    const v = new DataView(first.buffer, first.byteOffset, 64), major = v.getUint16(8, true);
    if (major !== MAJOR) throw new Error(`unsupported .syn major version ${major}`);
    if (crc32(first.subarray(0, 56)) !== v.getUint32(56, true)) throw new Error('preamble CRC mismatch');
    const at = (i: number) => v.getUint32(16 + i * 4, true), [ho, hl, io, il, co, cl] = [0, 1, 2, 3, 4, 5].map(at);
    const hj = await this.span(ho, ho + hl, first); if (crc32(hj) !== v.getUint32(60, true)) throw new Error('header CRC mismatch');
    this.header = JSON.parse(new TextDecoder().decode(hj));
    const idx = await this.span(io, io + il, first); if (crc32(idx) !== this.header.indexCrc) throw new Error('index CRC mismatch');
    const cg = await this.span(co, co + cl, first); if (crc32(cg) !== this.header.contigsCrc) throw new Error('contigs CRC mismatch');
    const cj = JSON.parse(new TextDecoder().decode(await inflateContigs(cg)));
    const ct = (t: { genome: string[]; name: string[]; len: number[] }): ContigTable => ({ genome: t.genome, name: t.name, len: Float64Array.from(t.len) });
    this.target = ct(cj.target); this.query = ct(cj.query);
    const dv = new DataView(idx.buffer, idx.byteOffset, idx.length); let off = co + cl;
    for (let b = 0; b + IDX <= idx.length; b += IDX) {
      const e: Ent = { kind: dv.getUint8(b), req: dv.getUint8(b + 1), level: dv.getUint16(b + 2, true), cs: dv.getUint32(b + 4, true), ce: dv.getUint32(b + 8, true), first: dv.getFloat64(b + 12, true), last: dv.getFloat64(b + 20, true), maxEnd: dv.getFloat64(b + 28, true), prefix: dv.getFloat64(b + 36, true), count: dv.getUint32(b + 44, true), clen: dv.getUint32(b + 48, true), rlen: dv.getUint32(b + 52, true), crc: dv.getUint32(b + 56, true), off };
      off += e.clen;
      if (!KN[e.kind]) { if (e.req & 1) throw new Error(`unknown required section kind ${e.kind}`); continue; }
      this.ents.push(e);
    }
    const size = await this.src.size();
    if (size !== undefined) {
      const t = await this.rd(Math.max(0, size - 16), size), tv = new DataView(t.buffer, t.byteOffset, t.length);
      if (t.length < 16 || String.fromCharCode(...t.subarray(0, 6)) !== 'MSASYN' || tv.getFloat64(8, true) !== size || off + 16 !== size) throw new Error('trailer mismatch: the file is truncated or changed');
    }
    let s = 0; for (const e of this.of(1)) { this.starts.push(s); s += e.count; }
  }
  hasCigar(): boolean { return this.of(5).length > 0; }
  private of(kind: number, level?: number) { return this.ents.filter(e => e.kind === kind && (level === undefined || e.level === level)); }
  private async load(es: Ent[]): Promise<Uint8Array[]> {
    const got = new Map<Ent, Uint8Array>(), need = es.filter(e => { const c = this.cache.get(e); if (c) got.set(e, c); return !c; }).sort((a, b) => a.off - b.off);
    for (let i = 0; i < need.length;) {
      let j = i; while (j + 1 < need.length && need[j + 1].off - (need[j].off + need[j].clen) <= GAP) j++;
      const s = need[i].off, buf = await this.rd(s, need[j].off + need[j].clen);
      for (let k = i; k <= j; k++) {
        const e = need[k], c = buf.subarray(e.off - s, e.off - s + e.clen);
        if (c.length !== e.clen || crc32(c) !== e.crc) throw new Error(`${KN[e.kind]} section CRC mismatch`);
        if (e.rlen > MAXRAW) throw new Error(`${KN[e.kind]} section is too large`);
        const raw = await gunzip(c, e.rlen).catch(() => fail(`${KN[e.kind]} section is not valid gzip`));
        if (raw.length !== e.rlen) throw new Error(`${KN[e.kind]} section length mismatch`);
        if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value as Ent);
        this.cache.set(e, raw); got.set(e, raw);
      }
      i = j + 1;
    }
    return es.map(e => got.get(e) as Uint8Array);
  }
  private async lodPart(level: number, contig: number, start: number, end: number): Promise<LodLevel> {
    const bin = this.header.levels[level].bin, a = Math.floor(Math.max(0, start) / bin), z = Math.floor((end - 1) / bin);
    const es = this.of(3, level).filter(e => e.cs <= contig && contig <= e.ce && (e.cs < e.ce || (e.first <= z && e.last >= a))), raws = await this.load(es), pick: { c: Record<string, ArrayLike<number>>; i: number }[] = [];
    es.forEach((e, k) => { const c = dec(raws[k], e.count, this.header.schema.lod); for (let i = 0; i < e.count; i++) if (c.tc[i] === contig) { const b = Math.floor(c.ts[i] / bin); if (b >= a && b <= z) pick.push({ c, i }); } });
    const n = pick.length, L: LodLevel = { bin, n, tc: new Uint32Array(n), ts: new Float64Array(n), te: new Float64Array(n), qc: new Uint32Array(n), qs: new Float64Array(n), qe: new Float64Array(n), strand: new Int8Array(n), id: new Float32Array(n), bases: new Float64Array(n), count: new Uint32Array(n), cls: new Uint8Array(n) };
    pick.forEach(({ c, i }, k) => { L.tc[k] = c.tc[i]; L.ts[k] = c.ts[i]; L.te[k] = c.te[i]; L.qc[k] = c.qc[i]; L.qs[k] = c.qs[i]; L.qe[k] = c.qe[i]; L.strand[k] = c.strand[i]; L.id[k] = c.id[i]; L.bases[k] = c.bases[i]; L.count[k] = c.count[i]; L.cls[k] = c.cls[i]; });
    return L;
  }
  /** Records or a detail level for a window on one side; `max` caps the records returned and hidden counts those left out. */
  async window(side: 't' | 'q', contig: number, start: number, end: number, max = 20000, fit = max): Promise<SynWindow> {
    const cap = Math.min(max, fit); if (side === 'q') return this.qWindow(contig, start, end, max);
    const es = this.of(1).filter(e => cand(e, contig, start, end)), hasLod = this.header.levels.length > 0, hit: { r: Records; i: number }[] = [];
    for (let b = 0; b < es.length && !(hasLod && hit.length > cap); b += 16) {
      const part = es.slice(b, b + 16), raws = await this.load(part);
      part.forEach((e, k) => { const r = recOf(raws[k], e.count, this.header); for (let i = 0; i < e.count; i++) if (r.tc[i] === contig && r.ts[i] < end && r.te[i] > start) hit.push({ r, i }); });
    }
    if (hit.length <= cap || !hasLod && hit.length <= max) return { level: null, rec: take(hit), hidden: 0 };
    if (!hasLod) return { level: null, rec: take(hit.slice(0, max)), hidden: hit.length - max };
    let pick = await this.lodPart(0, contig, start, end);
    for (let l = 1; l < this.header.levels.length; l++) { const L = await this.lodPart(l, contig, start, end); if (L.n <= cap) pick = L; else break; }
    return { level: pick, rec: null, hidden: 0 };
  }
  private async qWindow(contig: number, start: number, end: number, max: number): Promise<SynWindow> {
    const es = this.of(2).filter(e => cand(e, contig, start, end)), ids: number[] = [], raws = await this.load(es);
    es.forEach((e, k) => { const c = dec(raws[k], e.count, this.header.schema.qindex); for (let i = 0; i < e.count; i++) if (c.qc[i] === contig && c.qs[i] < end && c.qe[i] > start) ids.push(c.id[i]); });
    const keep = ids.slice(0, max), blocks = this.of(1), by = new Map<number, number[]>();
    for (const id of keep) { let a = 0, z = this.starts.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (this.starts[m] <= id) a = m; else z = m - 1; } const b = a; (by.get(b) ?? by.set(b, []).get(b)!).push(id); }
    const rs = new Map<number, { r: Records; i: number }>(), bl = [...by.keys()], raw = await this.load(bl.map(b => blocks[b]));
    bl.forEach((b, k) => { const r = recOf(raw[k], blocks[b].count, this.header); for (const id of by.get(b)!) rs.set(id, { r, i: id - this.starts[b] }); });
    return { level: null, rec: take(keep.map(id => rs.get(id)!)), hidden: ids.length - keep.length };
  }
  async summary(): Promise<PairSummary> {
    const [e] = this.of(4); if (!e) return { cells: new Map() };
    const [raw] = await this.load([e]), out: PairSummary = { cells: new Map((JSON.parse(new TextDecoder().decode(raw)) as [string, number, number, number][]).map(([k, bases, id, fwd]) => [k, { bases, id, fwd }])) }, [ge] = this.of(6);
    if (ge) { const [gr] = await this.load([ge]), g = JSON.parse(new TextDecoder().decode(gr)) as { tb: number; qb: number; cells: [string, number, number][] }; out.grid = { tb: g.tb, qb: g.qb, cells: new Map(g.cells.map(([k, bases, fwd]) => [k, { bases, fwd }])) }; }
    return out;
  }
  /** The stored cg or cs of the PAF record on this 1-based line, or null when the file holds none for it. */
  async cigar(line: number): Promise<{ cg?: string; cs?: string } | null> {
    const e = this.of(5).find(x => x.first <= line && line <= x.last); if (!e) return null;
    const [raw] = await this.load([e]), v = new DataView(raw.buffer, raw.byteOffset, raw.length), n = v.getUint32(0, true), lo = 4, oo = lo + n * 4, fo = oo + (n + 1) * 4, po = fo + n;
    let a = 0, z = n - 1, i = -1; while (a <= z) { const m = (a + z) >> 1, x = v.getUint32(lo + m * 4, true); if (x === line) { i = m; break; } if (x < line) a = m + 1; else z = m - 1; }
    if (i < 0) return null;
    let p = po + v.getUint32(oo + i * 4, true); const fl = raw[fo + i], o: { cg?: string; cs?: string } = {};
    if (fl & 1) { const k = v.getUint32(p, true); let s = ''; for (let j = 0; j < k; j++) { const x = v.getUint32(p + 4 + j * 4, true); s += `${x >>> 4}${OPS[x & 15]}`; } o.cg = s; p += 4 + k * 4; }
    if (fl & 2) { const k = v.getUint32(p, true); o.cs = new TextDecoder().decode(raw.subarray(p + 4, p + 4 + k)); }
    return o;
  }
}
