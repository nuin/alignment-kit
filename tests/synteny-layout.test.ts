import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/synteny/model';
import { queryRows, queryX, targetX, defaultQueryContigs, dotOrder } from '../src/synteny/layout';
import type { PafRecord } from '../src/synteny/types';
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1e6, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1e6, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
const win = { contig: 0, start: 0, end: 1000 };
describe('layout', () => {
  it('centered offset equals the hand computation for 3 records', () => {
    const m = buildModel([rec({ tStart: 100, tEnd: 200, qStart: 1100, qEnd: 1200 }), rec({ tStart: 300, tEnd: 500, qStart: 1350, qEnd: 1550, line: 2 }), rec({ tStart: 600, tEnd: 700, qStart: 1650, qEnd: 1750, line: 3 })]);
    const [r] = queryRows(win, [{ contig: 0, flipped: false, len: 1e6 }], { rec: m.rec }, 'centered', 1000, 0, 100);
    expect(r.offset).toBeCloseTo((100 * -1000 + 200 * -1050 + 100 * -1050) / 400, 9); expect(r.scale).toBe(1);
    expect(queryX(r, 1150, 1e6)).toBeCloseTo(112.5, 9);
  });
  it('flipped row mirrors query midpoints', () => {
    const m = buildModel([rec({ tStart: 100, tEnd: 200, qStart: 800, qEnd: 900, strand: -1 }), rec({ tStart: 300, tEnd: 400, qStart: 600, qEnd: 700, strand: -1, line: 2 })]);
    const [r] = queryRows(win, [{ contig: 0, flipped: true, len: 1000 }], { rec: m.rec }, 'centered', 1000, 0, 100);
    expect(r.offset).toBeCloseTo(0, 9);
    expect(queryX(r, 850, 1000)).toBeCloseTo(150, 9); expect(queryX(r, 650, 1000)).toBeCloseTo(350, 9);
  });
  it('own mode keeps true query coordinates and the target scale when it fits', () => {
    const m = buildModel([rec({ tStart: 0, tEnd: 100, qStart: 5000, qEnd: 5100 })]);
    const [r] = queryRows(win, [{ contig: 0, flipped: false, len: 1e6 }], { rec: m.rec }, 'own', 1000, 0, 100);
    expect(r.scale).toBe(1); expect(queryX(r, 5000, 1e6) - queryX(r, 5100, 1e6)).toBe(-100);
    expect(queryX(r, 5000, 1e6)).toBeCloseTo(5, 9);
    const [s] = queryRows({ ...win, end: 100000 }, [{ contig: 0, flipped: false, len: 1e6 }], { rec: m.rec }, 'own', 1000, 0, 100);
    expect(s.scale).toBe(0.01);
  });
  it('orders rows by smallest target start and sets height and y', () => {
    const m = buildModel([rec({ qName: 'a', tStart: 500, tEnd: 600 }), rec({ qName: 'b', tStart: 100, tEnd: 200, line: 2 })]);
    const rows = queryRows(win, [{ contig: 0, flipped: false, len: 1e6 }, { contig: 1, flipped: false, len: 1e6 }], { rec: m.rec }, 'own', 1000, 20, 10);
    expect(rows.map(r => r.contig)).toEqual([1, 0]); expect(rows[0].h).toBe(12); expect(rows[1].y).toBe(32);
    expect(targetX({ contig: 0, start: 100, end: 200 }, 1000, 150)).toBe(500);
  });
  it('reads detail levels too', () => {
    const m = buildModel(Array.from({ length: 4000 }, (_, i) => rec({ tStart: i * 10, tEnd: i * 10 + 8, qStart: i * 10, qEnd: i * 10 + 8, line: i + 1, identity: Math.fround(0.9995) })));
    const [r] = queryRows({ contig: 0, start: 0, end: 40000 }, [{ contig: 0, flipped: false, len: 1e6 }], { level: m.lod[0] }, 'centered', 1000, 0, 100);
    expect(Math.abs(r.offset)).toBeLessThan(1e-6);
  });
  it('lists all contigs up to 30 and the largest 30 above', () => {
    const mk = (n: number) => buildModel(Array.from({ length: n }, (_, i) => rec({ qName: `c${i}`, qLen: 1000 + i, tStart: i, tEnd: i + 1, line: i + 1 })));
    const a = defaultQueryContigs(mk(30), 0); expect(a.all).toBe(true); expect(a.contigs.length).toBe(30);
    const m = mk(31), b = defaultQueryContigs(m, 0); expect(b.all).toBe(false); expect(b.contigs.length).toBe(30); expect(b.contigs[0]).toBe(30); expect(b.contigs).not.toContain(0);
  });
  it('dot order puts a reversed contig in flip and aligns queries to targets', () => {
    const m = buildModel([rec({ tName: 'A', qName: 'x', strand: -1, tStart: 0, tEnd: 900 }), rec({ tName: 'B', qName: 'y', tStart: 0, tEnd: 100, line: 2 }), rec({ tName: 'A', qName: 'z', tStart: 0, tEnd: 50, line: 3 }), rec({ tName: 'B', qName: 'z', tStart: 0, tEnd: 500, line: 4 })]);
    const o = dotOrder(m.summary, m.target, m.query);
    expect(o.flip.has(m.query.name.indexOf('x'))).toBe(true); expect(o.flip.has(m.query.name.indexOf('y'))).toBe(false);
    expect(o.q.map(i => m.query.name[i])).toEqual(['x', 'z', 'y']); expect(o.t).toEqual([0, 1]);
  });
  it('own mode mirrors a flipped row and offsets by the mirrored low end', () => {
    const m = buildModel([rec({ tStart: 100, tEnd: 200, qStart: 800, qEnd: 900, strand: -1 })]);
    const [r] = queryRows(win, [{ contig: 0, flipped: true, len: 1000 }], { rec: m.rec }, 'own', 1000, 0, 100);
    expect(r.scale).toBe(1); expect(r.offset).toBeCloseTo(-95, 9);
    expect(queryX(r, 900, 1000)).toBeCloseTo(5, 9); expect(queryX(r, 800, 1000)).toBeCloseTo(105, 9);
  });
  it('own mode row with no pieces keeps zero offset and sorts last without NaN', () => {
    const m = buildModel([rec({ qName: 'a', tStart: 500, tEnd: 600 })]);
    const rows = queryRows(win, [{ contig: 1, flipped: false, len: 1e6 }, { contig: 2, flipped: false, len: 1e6 }, { contig: 0, flipped: false, len: 1e6 }], { rec: m.rec }, 'own', 1000, 0, 100);
    expect(rows.map(r => r.contig)).toEqual([0, 1, 2]); expect(rows[1].offset).toBe(0); expect(rows[1].scale).toBe(1);
  });
  it('empty rows and empty data give no rows or pieces', () => {
    const m = buildModel([rec({})]);
    expect(queryRows(win, [], { rec: m.rec }, 'own', 1000, 0, 100)).toEqual([]);
    const [r] = queryRows(win, [{ contig: 0, flipped: false, len: 10 }], {}, 'centered', 1000, 0, 100);
    expect(r.offset).toBe(0);
  });
});
