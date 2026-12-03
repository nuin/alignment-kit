import { describe, expect, it } from 'vitest';
import { buildModel, rangeQuery, hitTest, pickLevel } from '../src/synteny/model';
import { idClass, lodRange, fitFor, PER_PX } from '../src/synteny/lod';
import type { PafRecord } from '../src/synteny/types';
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1e6, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1e6, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
const many = (n: number, step = 100): PafRecord[] => Array.from({ length: n }, (_, i) => rec({ tStart: i * step, tEnd: i * step + 80, qStart: i * step, qEnd: i * step + 80, line: i + 1, qName: i % 2 ? 'q2' : 'q1', strand: i % 3 ? 1 : -1, identity: Math.fround([0.9995, 0.995, 0.97, 0.5][i % 4]) }));
const dense = (n: number): PafRecord[] => Array.from({ length: n }, (_, i) => rec({ tStart: i * 10, tEnd: i * 10 + 8, qStart: i * 10, qEnd: i * 10 + 8, line: i + 1, identity: Math.fround(0.9995) }));
describe('model', () => {
  it('sorts by target contig and start, keeps line numbers', () => {
    const m = buildModel([rec({ tName: 'b', tStart: 5, tEnd: 9, line: 1 }), rec({ tName: 'a', tStart: 50, tEnd: 90, line: 2 }), rec({ tName: 'a', tStart: 10, tEnd: 20, line: 3 })]);
    expect(m.target.name).toEqual(['b', 'a']);
    expect([...m.rec.tc]).toEqual([0, 1, 1]); expect([...m.rec.ts]).toEqual([5, 10, 50]); expect([...m.rec.line]).toEqual([1, 3, 2]);
  });
  it('splits PanSN names and applies default genome names and fai order', () => {
    const m = buildModel([rec({ tName: 'HG002#1#chr1', qName: 'scaffold#12' })], { targetFai: 'z\t10\t0\t1\t2\nHG002#1#chr1\t99\t0\t1\t2\n', queryName: 'qq' });
    expect(m.target.genome).toEqual(['', 'HG002#1']); expect(m.target.name).toEqual(['z', 'chr1']); expect(m.target.len[1]).toBe(1e6);
    expect(m.query.genome).toEqual(['qq']); expect(m.query.name).toEqual(['scaffold#12']);
  });
  it('throws above the limit only when set', () => {
    expect(() => buildModel(many(5), { limit: 4 })).toThrow(/5 records/);
    expect(buildModel(many(5)).rec.n).toBe(5);
  });
  it('range query finds a record spanning 50 Mb inside a 10 kb window', () => {
    const m = buildModel([rec({ tStart: 0, tEnd: 50e6, tLen: 50e6, qEnd: 50e6, qLen: 50e6 }), rec({ tStart: 100, tEnd: 200, line: 2 }), rec({ tStart: 40e6, tEnd: 40e6 + 10, line: 3 })]);
    expect([...rangeQuery(m, 't', 0, 25e6, 25e6 + 1e4)]).toEqual([0]);
    expect([...rangeQuery(m, 't', 0, 150, 160)].sort()).toEqual([0, 1]);
    expect(rangeQuery(m, 't', 0, 200, 300).includes(1)).toBe(false);
    expect(rangeQuery(m, 't', 5, 0, 1).length).toBe(0);
    expect(hitTest(m, 't', 0, 150)).toBe(1); expect(hitTest(m, 't', 0, 25e6)).toBe(0); expect(hitTest(m, 't', 1, 0)).toBe(-1);
  });
  it('indexes the query side by query range', () => {
    const m = buildModel([rec({ qName: 'a', qStart: 500, qEnd: 600, tStart: 0, tEnd: 100 }), rec({ qName: 'a', qStart: 0, qEnd: 100, tStart: 200, tEnd: 300, line: 2 }), rec({ qName: 'b', qStart: 0, qEnd: 1000, tStart: 400, tEnd: 500, line: 3 })]);
    const ids = [...rangeQuery(m, 'q', 0, 50, 550)].map(i => m.rec.line[i]).sort();
    expect(ids).toEqual([1, 2]); expect(hitTest(m, 'q', 1, 10)).toBeGreaterThanOrEqual(0);
  });
  it('conserves aligned bases in every detail level and cuts at bin edges', () => {
    const m = buildModel(dense(4000));
    expect(m.lod.map(l => l.bin)).toEqual([1000, 100]);
    const total = m.rec.te.reduce((a, b, i) => a + b - m.rec.ts[i], 0);
    for (const l of m.lod) {
      expect(l.bases.reduce((a, b) => a + b, 0)).toBeCloseTo(total, 6);
      for (let i = 0; i < l.n; i++) expect(Math.floor(l.ts[i] / l.bin)).toBe(Math.floor((l.te[i] - 1) / l.bin));
      expect(l.n).toBeLessThan(2000);
    }
    for (let i = 1; i < m.lod.length; i++) expect(m.lod[i].bin).toBe(m.lod[i - 1].bin / 10);
  });
  it('splits entries by identity class and orients query for minus strand', () => {
    const m = buildModel([rec({ tStart: 0, tEnd: 100, qStart: 0, qEnd: 100, strand: -1, identity: Math.fround(0.9995) }), rec({ tStart: 0, tEnd: 100, qStart: 200, qEnd: 300, line: 2, identity: Math.fround(0.5) }), ...dense(4000).map((r, i) => ({ ...r, tStart: 1e5 + i * 10, tEnd: 1e5 + i * 10 + 8, line: 9 + i }))]);
    const l = m.lod[0], e = [...Array(l.n).keys()].filter(i => l.ts[i] === 0);
    expect(new Set(e.map(i => l.cls[i]))).toEqual(new Set([0, 3]));
  });
  it('drops levels with half as many entries as records, yielding none for tiny sets', () => {
    expect(buildModel(many(1)).lod).toEqual([]);
    expect(buildModel([]).lod).toEqual([]);
  });
  it('pickLevel returns null under 20,000 records and a level above', () => {
    const m = buildModel(dense(4000));
    expect(pickLevel(m, 0, 0, 1e6)).toBeNull();
    const big = pickLevel(m, 0, 0, 1e6, 100);
    expect(big).not.toBeNull(); expect(m.lod).toContain(big);
    expect(pickLevel({ ...m, lod: [] }, 0, 0, 1e6, 10)).toBeNull();
    expect(pickLevel(m, 0, 0, 1e6, 1)).toBe(m.lod[0]);
    expect(pickLevel(m, 0, 0, 40000, 1000)).toBe(m.lod[1]);
  });
  it('fitFor allows about 2 entries per pixel and never more than max', () => {
    expect(PER_PX).toBe(2); expect(fitFor(1440)).toBe(2880); expect(fitFor(1440, 1000)).toBe(1000); expect(fitFor(1440, 20000, 4)).toBe(5760); expect(fitFor(0)).toBe(1); expect(fitFor(100000)).toBe(20000);
  });
  it('pickLevel switches to a level once a window holds more than fit entries, and max stays an upper bound', () => {
    const m = buildModel(dense(4000)), w = 40000;
    expect(pickLevel(m, 0, 0, w, 20000, 4000)).toBeNull(); expect(pickLevel(m, 0, 0, w, 20000, 3999)).not.toBeNull();
    expect(pickLevel(m, 0, 0, w, 20000, 2 * 400)).not.toBeNull(); expect(pickLevel(m, 0, 0, w, 100, 20000)).not.toBeNull();
    expect(pickLevel(m, 0, 0, w, 20000, 20000)).toBeNull(); expect(pickLevel(m, 0, 0, w)).toBeNull();
    const a = pickLevel(m, 0, 0, w, 20000, 1000)!, b = pickLevel(m, 0, 0, w, 20000, 100)!, [a0, a1] = lodRange(a, 0, 0, w), [b0, b1] = lodRange(b, 0, 0, w);
    expect(a1 - a0).toBeLessThanOrEqual(1000); expect(b1 - b0).toBeLessThanOrEqual(100); expect(a.bin).toBeLessThanOrEqual(b.bin);
  });
  it('classifies identity at float32 thresholds and locates level ranges', () => {
    expect([0.9995, Math.fround(0.999), 0.995, 0.99, 0.96, 0.95, 0.9, 0].map(Math.fround).map(idClass)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    const l = buildModel(dense(4000)).lod[0], [a, b] = lodRange(l, 0, 5000, 7000);
    expect(l.ts[a]).toBe(5000); expect(l.ts[b - 1]).toBe(6000); expect(lodRange(l, 0, -5, 1)).toEqual([0, 1]);
  });
  it('summary cells equal the sum of records', () => {
    const rs = many(40); const m = buildModel(rs);
    let b = 0, f = 0; for (let i = 0; i < m.rec.n; i++) { b += m.rec.te[i] - m.rec.ts[i]; if (m.rec.strand[i] > 0) f += m.rec.te[i] - m.rec.ts[i]; }
    let sb = 0, sf = 0; for (const c of m.summary.cells.values()) { sb += c.bases; sf += c.fwd; expect(c.id).toBeGreaterThan(0.5); }
    expect(sb).toBe(b); expect(sf).toBe(f); expect(m.summary.cells.size).toBe(2);
  });
  it('lodRange keeps every entry of the end bin when several query contigs share it', () => {
    const l = { bin: 1000, n: 3, tc: Uint32Array.of(0, 0, 0), ts: Float64Array.of(0, 500, 0), te: Float64Array.of(10, 600, 10), qc: Uint32Array.of(0, 0, 1) } as unknown as import('../src/synteny/lod').LodLevel;
    expect(lodRange(l, 0, 0, 100)).toEqual([0, 3]); expect(lodRange(l, 0, 1000, 2000)).toEqual([3, 3]); expect(lodRange(l, 1, 0, 100)).toEqual([3, 3]);
  });
  it('summary identity stays finite when the first record has zero span', () => {
    const m = buildModel([rec({ tStart: 5, tEnd: 5, qStart: 5, qEnd: 5 }), rec({ tStart: 10, tEnd: 110, line: 2 })]);
    for (const c of m.summary.cells.values()) expect(Number.isNaN(c.id)).toBe(false);
  });
});
