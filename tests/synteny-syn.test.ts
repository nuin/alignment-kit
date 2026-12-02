import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { ByteSource } from '../src/genome/source';
import { buildModel, hitTest, pickLevel, rangeQuery } from '../src/synteny/model';
import { lodRange } from '../src/synteny/lod';
import { crc32, SynReader, writeSyn } from '../src/synteny/syn';
import type { PafRecord } from '../src/synteny/types';
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1e6, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1e6, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
const fixture = (n: number): PafRecord[] => {
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  return Array.from({ length: n }, (_, i) => { const t = Math.floor(rnd() * 3), ts = Math.floor(rnd() * 900000), len = 50 + Math.floor(rnd() * 400), qs = Math.floor(rnd() * 900000); return rec({ tName: `t${t}`, qName: `q${i % 4}`, tStart: ts, tEnd: ts + len, qStart: qs, qEnd: qs + len, strand: rnd() < 0.3 ? -1 : 1, identity: Math.fround(0.9 + rnd() * 0.1), line: i + 1, mapq: i % 61, tp: i % 4, source: (i % 7) as PafRecord['source'] }); });
};
const mem = (b: Uint8Array): ByteSource => ({ size: async () => b.length, read: async (s, e) => b.slice(s, Math.min(e, b.length)), all: async () => b });
const opts = { inputName: 'x.paf', inputSha256: 'ab'.repeat(32), tool: 'test' };
const model = buildModel(fixture(3000));
const dense = (() => { let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; return buildModel(Array.from({ length: 40000 }, (_, i) => { const ts = Math.floor(rnd() * 999000), len = 50 + Math.floor(rnd() * 400); return rec({ tStart: ts, tEnd: ts + len, qStart: ts, qEnd: ts + len, identity: Math.fround(0.97), line: i + 1 }); })); })();
const contentHash = (b: Uint8Array) => {
  const v = new DataView(b.buffer, b.byteOffset), ho = v.getUint32(16, true), hl = v.getUint32(20, true), io = v.getUint32(24, true), il = v.getUint32(28, true), co = v.getUint32(32, true), cl = v.getUint32(36, true), h = createHash('sha256');
  const hd = JSON.parse(new TextDecoder().decode(b.subarray(ho, ho + hl))); delete hd.indexCrc; delete hd.contigsCrc; h.update(JSON.stringify(hd)); h.update(gunzipSync(b.subarray(co, co + cl)));
  let off = co + cl; for (let i = io; i < io + il; i += 60) { const c = v.getUint32(i + 48, true); h.update(b.subarray(i, i + 48)); h.update(b.subarray(i + 52, i + 56)); h.update(gunzipSync(b.subarray(off, off + c))); off += c; }
  return h.digest('hex');
};
/** Rewrites the header JSON and index of a file with `edit`, fixing offsets, CRCs and the trailer. */
const rebuild = (b: Uint8Array, edit: (h: any, idx: Uint8Array) => void) => {
  const v = new DataView(b.buffer), ho = v.getUint32(16, true), hl = v.getUint32(20, true), io = v.getUint32(24, true), il = v.getUint32(28, true), idx = b.slice(io, io + il), h = JSON.parse(new TextDecoder().decode(b.subarray(ho, ho + hl)));
  edit(h, idx); h.indexCrc = crc32(idx);
  const hj = new TextEncoder().encode(JSON.stringify(h)), d = hj.length - hl, o = new Uint8Array(b.length + d), ov = new DataView(o.buffer);
  o.set(b.subarray(0, ho)); o.set(hj, ho); o.set(idx, ho + hj.length); o.set(b.subarray(io + il), ho + hj.length + il);
  ov.setUint32(20, hj.length, true); ov.setUint32(24, io + d, true); ov.setUint32(32, v.getUint32(32, true) + d, true); ov.setFloat64(o.length - 8, o.length, true);
  ov.setUint32(56, crc32(o.subarray(0, 56)), true); ov.setUint32(60, crc32(hj), true); return o;
};
const entries = (b: Uint8Array, kind: number) => { const v = new DataView(b.buffer), io = v.getUint32(24, true), il = v.getUint32(28, true), r: number[] = []; for (let i = io; i < io + il; i += 60) if (b[i] === kind) r.push(i); return r; };
const same = (a: object, b: object, ids: number[]) => { for (const [k, x] of Object.entries(a)) { if (typeof x !== 'object') continue; const y = (b as Record<string, ArrayLike<number>>)[k]; expect(Array.from(x as ArrayLike<number>), k).toEqual(ids.map(i => y[i])); } };
describe('.syn round trip', () => {
  it('matches the in-memory records, levels and summary', async () => {
    const r = await SynReader.open(mem(await writeSyn(model, { ...opts, blockRecords: 256 }))), d = await SynReader.open(mem(await writeSyn(dense, { ...opts, blockRecords: 256 })));
    expect(r.header.records).toBe(3000); expect(d.header.levels.length).toBe(dense.lod.length); expect(dense.lod.length).toBeGreaterThan(1);
    expect(r.target.name).toEqual(model.target.name); expect([...r.query.len]).toEqual([...model.query.len]);
    let lods = 0, recs = 0;
    for (const [rd, m, c, s, e, mx] of [[d, dense, 0, 0, 1e6, 100], [d, dense, 0, 1e5, 1.1e5, 100], [d, dense, 0, 5e5, 5e5 + 3000, 100], [d, dense, 0, 5e5, 5e5 + 300, 100], [d, dense, 0, 0, 1e6, 20000], [r, model, 1, 1e5, 2e5, 100], [r, model, 0, 1e4, 3e4, 20000], [r, model, 1, 0, 1e6, 20000], [r, model, 2, 0, 50, 5]] as const) {
      const w = await rd.window('t', c, s, e, mx), lv = pickLevel(m, c, s, e, mx), model = m;
      if (lv) { lods++; const [a, z] = lodRange(lv, c, s, e), ids = Array.from({ length: z - a }, (_, i) => a + i); expect(w.rec).toBeNull(); expect(w.level!.bin).toBe(lv.bin); expect(w.level!.n).toBe(z - a); same({ ...w.level!, bin: 0, n: 0 }, { ...lv, bin: 0, n: 0 }, ids); } else {
        recs++; const all = [...rangeQuery(m, 't', c, s, e)], ids = all.slice(0, mx); expect(w.level).toBeNull(); expect(w.rec!.n).toBe(ids.length); expect(w.hidden).toBe(all.length - ids.length); same(w.rec!, m.rec, ids);
      }
    }
    expect(lods).toBeGreaterThan(1); expect(recs).toBeGreaterThan(1);
    const sm = await r.summary(); expect([...sm.cells]).toEqual([...model.summary.cells]);
  });
  it('query side windows match the query index', async () => {
    const r = await SynReader.open(mem(await writeSyn(model, { ...opts, blockRecords: 256 })));
    for (const [c, s, e] of [[0, 0, 1e6], [2, 4e5, 4.5e5], [3, 0, 10]] as const) {
      const ids = [...rangeQuery(model, 'q', c, s, e)], w = await r.window('q', c, s, e);
      expect(w.hidden).toBe(0); same(w.rec!, model.rec, ids);
    }
    const cut = await r.window('q', 0, 0, 1e6, 10); expect(cut.rec!.n).toBe(10); expect(cut.hidden).toBe(rangeQuery(model, 'q', 0, 0, 1e6).length - 10);
  });
  it('finds a record spanning 50 Mb from a 10 kb window in its middle, on both sides', async () => {
    const m = buildModel([rec({ tStart: 0, tEnd: 50e6, tLen: 50e6, qEnd: 50e6, qLen: 50e6 }), ...fixture(40).map((x, i) => ({ ...x, tName: 'other', line: i + 2 }))]);
    const r = await SynReader.open(mem(await writeSyn(m, { ...opts, blockRecords: 8 })));
    const w = await r.window('t', 0, 25e6, 25e6 + 1e4); expect([...w.rec!.line]).toEqual([1]);
    const q = await r.window('q', 0, 25e6, 25e6 + 1e4); expect([...q.rec!.line]).toEqual([1]);
    expect(hitTest(m, 't', 0, 25e6)).toBe(0);
  });
  it('shows hidden records when no detail level exists', async () => {
    const m = buildModel(fixture(6).map(x => ({ ...x, tName: 't0', tStart: 10, tEnd: 20 })));
    const w = await (await SynReader.open(mem(await writeSyn(m, opts)))).window('t', 0, 0, 100, 4);
    expect(m.lod.length).toBe(0); expect(w.rec!.n).toBe(4); expect(w.hidden).toBe(2); expect(w.level).toBeNull();
  });
  it('stores positions as float64 when a contig exceeds 2^32', async () => {
    const m = buildModel([rec({ tLen: 5e9, tStart: 4.5e9, tEnd: 4.5e9 + 100, qStart: 4.6e9, qEnd: 4.6e9 + 100, qLen: 5e9 }), rec({ tLen: 5e9, tStart: 10, tEnd: 20, line: 2 })]);
    const r = await SynReader.open(mem(await writeSyn(m, opts)));
    expect(r.header.bigPos).toBe(true); const w = await r.window('t', 0, 4.5e9, 4.5e9 + 50); expect([...w.rec!.ts]).toEqual([4.5e9]); expect([...w.rec!.qe]).toEqual([4.6e9 + 100]);
  });
  it('an empty model round trips', async () => {
    const r = await SynReader.open(mem(await writeSyn(buildModel([]), opts)));
    expect((await r.window('t', 0, 0, 10)).rec!.n).toBe(0); expect((await r.summary()).cells.size).toBe(0); expect(await r.cigar(1)).toBeNull();
  });
});
describe('.syn bytes', () => {
  it('is reproducible and matches the golden hash', async () => {
    const a = await writeSyn(model, opts), b = await writeSyn(model, opts);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(contentHash(a)).toBe('fdb7f2ea238e9c47396aac8d3a41f5708342e0b8b31116e20555ee96e0dfff8b'); // hashes the inflated sections and index fields, so a zlib change cannot move it
  });
  it('reads a source that ignores Range and returns the whole body', async () => {
    const b = await writeSyn(model, { ...opts, blockRecords: 256 }), reads: number[] = [];
    const whole: ByteSource = { size: async () => b.length, read: async (s, e) => { reads.push(e - s); return b; }, all: async () => b };
    const r = await SynReader.open(whole), w = await r.window('t', 1, 1e5, 2e5, 20000);
    expect(w.rec!.n).toBe(rangeQuery(model, 't', 1, 1e5, 2e5).length);
    expect(reads.length).toBeLessThanOrEqual(2);
  });
  it('merges reads closer than 64 KiB', async () => {
    const b = await writeSyn(model, { ...opts, blockRecords: 256 }); let reads = 0;
    const src: ByteSource = { size: async () => b.length, read: async (s, e) => { reads++; return b.slice(s, e); }, all: async () => b };
    const r = await SynReader.open(src), before = reads; await r.window('t', 0, 0, 1e6, 20000);
    expect(reads - before).toBeLessThanOrEqual(2);
  });
  it('rejects bad input by naming the part', async () => {
    const b = await writeSyn(model, { ...opts, blockRecords: 256 }), v = new DataView(b.buffer), io = v.getUint32(24, true), ho = v.getUint32(16, true);
    const bad = (f: (c: Uint8Array) => void) => { const c = b.slice(); f(c); return SynReader.open(mem(c)); };
    await expect(bad(c => { c[io + 20] ^= 1; })).rejects.toThrow(/index/);
    await expect(bad(c => { c[ho + 5] ^= 1; })).rejects.toThrow(/header/);
    await expect(bad(c => { new DataView(c.buffer).setUint16(8, 2, true); })).rejects.toThrow(/major version 2/);
    await expect(bad(c => { c[0] = 0x41; })).rejects.toThrow(/bad magic/);
    await expect(bad(c => { c[10] ^= 0xff; c[8] = 1; c[20] ^= 1; })).rejects.toThrow(/preamble CRC/);
    await expect(SynReader.open(mem(b.subarray(0, b.length - 20)))).rejects.toThrow(/trailer/);
    await expect(SynReader.open(mem(new Uint8Array(10)))).rejects.toThrow(/bad magic/);
    const co = v.getUint32(32, true);
    await expect(bad(c => { c[co + 12] ^= 1; })).rejects.toThrow(/contigs/);
    const r = await bad(c => { c[b.length - 16 - 30] ^= 1; }); await expect(r.window('q', 3, 0, 1e6)).rejects.toThrow(/qindex section CRC/);
  });
  it('rejects an unknown required section and skips an unknown optional one', async () => {
    const b = await writeSyn(model, opts), v = new DataView(b.buffer), ho = v.getUint32(16, true), hl = v.getUint32(20, true), io = v.getUint32(24, true), il = v.getUint32(28, true);
    const patch = async (flags: number) => {
      for (let t = 0; t < 256; t++) {
        const c = b.slice(), dv = new DataView(c.buffer); c[io] = 99; c[io + 1] = flags; c[io + 3] = t;
        const h = JSON.parse(new TextDecoder().decode(c.subarray(ho, ho + hl))); h.indexCrc = crc32(c.subarray(io, io + il));
        const s = new TextEncoder().encode(JSON.stringify(h)); if (s.length !== hl) continue;
        c.set(s, ho); dv.setUint32(60, crc32(s), true); return c;
      }
      throw new Error('no patch fits');
    };
    await expect(SynReader.open(mem(await patch(1)))).rejects.toThrow(/unknown required section kind 99/);
    const ok = await SynReader.open(mem(await patch(0)));
    expect(ok.header.version).toBe(1);
  });
});
describe('.syn review fixes', () => {
  it('stores name, dtype, offset and length per column and skips a column of an unknown dtype', async () => {
    const b = await writeSyn(model, { ...opts, blockRecords: 256 }), r0 = await SynReader.open(mem(b));
    const cols = r0.header.schema.records; expect(cols.map(c => c.offset)).toEqual(cols.map((_, i) => cols.slice(0, i).reduce((a, c) => a + ((256 * c.length + 7) & ~7), 0))); expect(cols.find(c => c.name === 'ts')!.length).toBe(4);
    const f = rebuild(b, h => { h.schema.records.push({ name: 'future', dtype: 'q16', offset: 0, length: 16 }); h.schema.lod.push({ name: 'future', dtype: 'q16', offset: 0, length: 16 }); h.schema.qindex.push({ name: 'future', dtype: 'q16', offset: 0, length: 16 }); });
    const r = await SynReader.open(mem(f)), w = await r.window('t', 1, 1e5, 2e5, 20000), q = await r.window('q', 0, 0, 1e6);
    expect(w.rec!.n).toBe(rangeQuery(model, 't', 1, 1e5, 2e5).length); expect(q.rec!.n).toBe(rangeQuery(model, 'q', 0, 0, 1e6).length);
  });
  it('maps query ids to blocks across every block boundary', async () => {
    const m = buildModel(fixture(200)), r = await SynReader.open(mem(await writeSyn(m, { ...opts, blockRecords: 7 })));
    for (const c of [0, 1, 2, 3]) { const ids = [...rangeQuery(m, 'q', c, 0, 1e6)], w = await r.window('q', c, 0, 1e6, 1e6); same(w.rec!, m.rec, ids); }
  });
  it('rejects a section that inflates past its declared length, or declares an absurd one', async () => {
    const b = await writeSyn(model, { ...opts, blockRecords: 256 }), [e] = entries(b, 1);
    await expect((await SynReader.open(mem(rebuild(b, (_, i) => new DataView(i.buffer).setUint32(e - new DataView(b.buffer).getUint32(24, true) + 52, 10, true))))).window('t', 0, 0, 1e6)).rejects.toThrow(/records section length mismatch/);
    await expect((await SynReader.open(mem(rebuild(b, (_, i) => new DataView(i.buffer).setUint32(e - new DataView(b.buffer).getUint32(24, true) + 52, 2 ** 30, true))))).window('t', 0, 0, 1e6)).rejects.toThrow(/records section is too large/);
  });
});
describe('.syn cigars', () => {
  it('returns the stored cg and cs for a line', async () => {
    const recs = fixture(50).map((x, i) => ({ ...x, line: i + 1, ...(i % 3 === 0 ? { cg: `${10 + i}=1X3I${i + 1}D5M` } : i % 3 === 1 ? { cs: `:10*ag+ac:${i}` } : {}), ...(i === 4 ? { cg: '5=', cs: ':5' } : {}) }));
    const r = await SynReader.open(mem(await writeSyn(buildModel(recs), { ...opts, blockRecords: 16, keepCigar: recs })));
    expect(await r.cigar(1)).toEqual({ cg: '10=1X3I1D5M' }); expect(await r.cigar(2)).toEqual({ cs: ':10*ag+ac:1' }); expect(await r.cigar(5)).toEqual({ cg: '5=', cs: ':5' });
    expect(await r.cigar(3)).toBeNull(); expect(await r.cigar(9999)).toBeNull(); expect(await r.cigar(49)).toEqual({ cg: '58=1X3I49D5M' });
  });
  it('cuts cigar sections at 1 MiB and rejects a run over 2^28', async () => {
    const big = Array.from({ length: 6 }, (_, i) => rec({ line: i + 1, tStart: i * 10, tEnd: i * 10 + 5, cs: ':5' + '+a'.repeat(120000) }));
    const b = await writeSyn(buildModel(big), { ...opts, keepCigar: big }), r = await SynReader.open(mem(b));
    expect((await r.cigar(6))!.cs!.length).toBe(2 + 240000); expect((await r.cigar(1))!.cs!.length).toBe(240002);
    const sizes = entries(b, 5).map(i => new DataView(b.buffer).getUint32(i + 52, true)); expect(sizes.length).toBeGreaterThan(1); expect(Math.max(...sizes)).toBeLessThanOrEqual(1 << 20);
    await expect(writeSyn(buildModel([rec({ cg: '300000000M' })]), { ...opts, keepCigar: [rec({ cg: '300000000M' })] })).rejects.toThrow(/too long/);
  });
});
