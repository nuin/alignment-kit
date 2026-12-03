// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buildModel } from '../src/synteny/model';
import { pickLevel } from '../src/synteny/lod';
import { queryRows, queryX } from '../src/synteny/layout';
import { RibbonRenderer, queryBandsH, BATCH_ABOVE, CHUNK, type RibbonView } from '../src/synteny/renderer';
import { syntenyColors, opacityFor, idClassOpacity } from '../src/synteny/colors';
import { chrome } from '../src/genome/colors';
import { buildIndex } from '../src/synteny/index';
import type { PafRecord } from '../src/synteny/types';
type Call = { fn: string; args: any[] };
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1e6, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1e6, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
function run(fn: (c: HTMLCanvasElement) => void): Call[] {
  const calls: Call[] = [], ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : (...args: any[]) => { calls.push({ fn: String(k), args }); }, set: () => true });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any); fn(document.createElement('canvas')); spy.mockRestore(); return calls;
}
function view(recs: PafRecord[], o: Partial<RibbonView> = {}, mode: 'centered' | 'own' = 'own'): RibbonView {
  const m = buildModel(recs), win = { contig: 0, start: 0, end: 1000 }, rows = queryRows(win, [{ contig: 0, flipped: false, len: m.query.len[0] }], { rec: m.rec }, mode, 1000, 0, 40);
  return { target: m.target, query: m.query, win, rows, rec: m.rec, level: null, opacity: 'relative', palette: 'default', minId: 0, minLen: 0, strand: 0, idFloor: 0.89, hover: -1, selected: -1, dark: false, targetBed: [], queryBed: [], ...o };
}
const bez = (c: Call[]) => c.filter(x => x.fn === 'bezierCurveTo');
describe('renderer', () => {
  it('draws a - record from target start to query end', () => {
    const v = view([rec({ tStart: 100, tEnd: 300, qStart: 50, qEnd: 250, strand: -1 })]), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, v, 1000, 100));
    const mv = c.find(x => x.fn === 'moveTo')!, b = bez(c);
    expect(mv.args[0]).toBe(100);
    expect(b[0].args[4]).toBeCloseTo(v.rows[0].offset + 250 * v.rows[0].scale, 6);
    expect(b[1].args[4]).toBe(300);
  });
  it('draws a + record from target start to query start', () => {
    const v = view([rec({ tStart: 100, tEnd: 300, qStart: 50, qEnd: 250 })]), c = run(cv => new RibbonRenderer().ribbons(cv, v, 1000, 100));
    expect(bez(c)[0].args[4]).toBeCloseTo(v.rows[0].offset + 50 * v.rows[0].scale, 6);
  });
  it('mirrors ribbon ends when the row is flipped', () => {
    const m = buildModel([rec({ tStart: 100, tEnd: 300, qStart: 50, qEnd: 250, strand: -1 })]), win = { contig: 0, start: 0, end: 1000 };
    const rows = queryRows(win, [{ contig: 0, flipped: true, len: 1e6 }], { rec: m.rec }, 'own', 1000, 0, 100);
    const v = { ...view([rec({ tStart: 100, tEnd: 300, qStart: 50, qEnd: 250, strand: -1 })]), rows }, c = run(cv => new RibbonRenderer().ribbons(cv, v, 1000, 100));
    expect(bez(c)[0].args[4]).toBeCloseTo(1e6 * rows[0].scale * 0 + (1e6 - 250) * rows[0].scale + rows[0].offset, 6);
  });
  it('draws level entries when 20,001 records are visible and a level is given', () => {
    const recs = Array.from({ length: 20001 }, (_, i) => rec({ tStart: i * 40, tEnd: i * 40 + 30, qStart: i * 40, qEnd: i * 40 + 30, line: i + 1 }));
    const m = buildModel(recs), win = { contig: 0, start: 0, end: 800040 }, lv = pickLevel(m, 0, win.start, win.end)!;
    expect(lv).not.toBeNull();
    const rows = queryRows(win, [{ contig: 0, flipped: false, len: 1e6 }], { level: lv }, 'own', 1000, 0, 100);
    const v: RibbonView = { ...view([rec({})]), target: m.target, query: m.query, win, rows, rec: m.rec, level: lv }, r = new RibbonRenderer();
    const c = run(cv => r.ribbons(cv, v, 1000, 100));
    expect(r.stats.level).toBe(true); expect(r.stats.drawn).toBeLessThanOrEqual(lv.n); expect(r.stats.fast).toBe(true); expect(c.filter(x => x.fn === 'moveTo').length).toBe(r.stats.drawn); expect(r.stats.drawn).toBeLessThan(20001);
  });
  it('hit returns the record under a point between the tracks and -1 elsewhere', () => {
    const v = view([rec({ tStart: 100, tEnd: 300, qStart: 100, qEnd: 300 }), rec({ tStart: 600, tEnd: 800, qStart: 600, qEnd: 800, line: 2 })]), r = new RibbonRenderer();
    expect(r.hit(v, 200, 60)).toBe(-1); run(cv => r.ribbons(cv, v, 1000, 100));
    const row = v.rows[0], ym = (row.y + row.h + 80) / 2, mid = (t: number, q: number) => (t + queryX(row, q, 1e6)) / 2;
    expect(r.hit(v, mid(200, 200), ym)).toBe(0); expect(r.hit(v, mid(700, 700), ym)).toBe(1); expect(r.hit(v, 450, ym)).toBe(-1); expect(r.hit(v, 200, 99)).toBe(-1); expect(r.hit(v, 200, 85)).toBe(-1); expect(r.hit(v, 200, 10)).toBe(-1);
    expect(r.hit({ ...v, level: {} as any }, 200, 50)).toBe(-1);
  });
  it('hit follows the twist of a - record', () => {
    const v = view([rec({ tStart: 100, tEnd: 300, qStart: 100, qEnd: 300, strand: -1 })]), r = new RibbonRenderer(); run(cv => r.ribbons(cv, v, 1000, 100));
    const row = v.rows[0], ym = (row.y + row.h + 80) / 2, qm = queryX(row, 200, 1e6);
    expect(r.hit(v, (200 + qm) / 2, ym)).toBe(0); expect(r.hit(v, (150 + queryX(row, 150, 1e6)) / 2 + 40, ym)).toBe(-1);
  });
  it('filters by strand, identity and length', () => {
    const recs = [rec({}), rec({ strand: -1, tStart: 2000, tEnd: 2100, line: 2 }), rec({ identity: Math.fround(0.5), tStart: 3000, tEnd: 3010, line: 3 })], big = { win: { contig: 0, start: 0, end: 5000 } };
    const n = (o: Partial<RibbonView>) => { const r = new RibbonRenderer(), v = view(recs, o); v.win = big.win; run(cv => r.ribbons(cv, v, 1000, 100)); return r.stats.drawn; };
    expect(n({})).toBe(3); expect(n({ strand: -1 })).toBe(1); expect(n({ minId: 0.8 })).toBe(2); expect(n({ minLen: 50 })).toBe(2);
  });
  it('dashes the outline of estimated identities and outlines hover', () => {
    const e = run(cv => new RibbonRenderer().ribbons(cv, view([rec({ source: 6 })]), 1000, 100));
    expect(e.some(x => x.fn === 'setLineDash' && x.args[0].length === 2)).toBe(true);
    const x = run(cv => new RibbonRenderer().ribbons(cv, view([rec({})]), 1000, 100));
    expect(x.some(c => c.fn === 'stroke')).toBe(false);
    const hv = run(cv => new RibbonRenderer().ribbons(cv, view([rec({})], { hover: 0, selected: 0 }), 1000, 100));
    expect(hv.filter(c => c.fn === 'stroke').length).toBe(1); expect(hv.filter(c => c.fn === 'fill').length).toBe(1);
  });
  it('hatches level entries with a pattern and draws nothing without data', () => {
    const recs = Array.from({ length: 30 }, (_, i) => rec({ tStart: i * 40, tEnd: i * 40 + 30, qStart: i * 40, qEnd: i * 40 + 30, line: i + 1 })), m = buildModel(recs);
    expect(m.lod.length).toBeGreaterThan(0);
    const lv = m.lod[0], rows = queryRows({ contig: 0, start: 0, end: 1200 }, [{ contig: 0, flipped: false, len: 1e6 }], { level: lv }, 'own', 1000, 0, 100);
    const c = run(cv => new RibbonRenderer().ribbons(cv, { ...view(recs), win: { contig: 0, start: 0, end: 1200 }, rows, level: lv }, 1000, 100));
    expect(c.filter(x => x.fn === 'fill').length).toBe(2 * bez(c).length / 2);
    expect(bez(run(cv => new RibbonRenderer().ribbons(cv, { ...view(recs), rec: null }, 1000, 100)))).toHaveLength(0);
  });
  it('draws tracks with dotted and solid bars, labels, scale and annotation bands', () => {
    const bed = [{ contig: 't1', start: 100, end: 400, name: 'g', score: 0, strand: 1 as const, color: '#ff0000' }, { contig: 't1', start: 500, end: 600, name: 'h', score: 0, strand: 0 as const, blocks: [[0, 30], [60, 100]] as [number, number][] }, { contig: 'other', start: 0, end: 5, name: 'x', score: 0, strand: 0 as const }];
    const v = view([rec({ tStart: 100, tEnd: 900, qStart: 100, qEnd: 900 })], { targetBed: [bed], queryBed: [[{ ...bed[0], contig: 'q1' }]] });
    const r = new RibbonRenderer(), c = run(cv => r.tracks(cv, v, 1000, 160));
    expect(c.filter(x => x.fn === 'setLineDash' && x.args[0].length).length).toBeGreaterThanOrEqual(2);
    expect(c.filter(x => x.fn === 'fillText').map(x => x.args[0])).toEqual(expect.arrayContaining(['q1', 't1']));
    expect(c.filter(x => x.fn === 'fillRect').length).toBeGreaterThan(6);
    const f = view([rec({ tStart: 100, tEnd: 900, qStart: 100, qEnd: 900 })]); f.rows = [{ ...f.rows[0], flipped: true }];
    expect(run(cv => r.tracks(cv, { ...f, queryBed: [[{ ...bed[0], contig: 'q1' }]], rec: null }, 1000, 160)).some(x => x.fn === 'fillText' && /flipped/.test(x.args[0]))).toBe(true);
  });
  it('counts hidden features', () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ contig: 't1', start: i * 5, end: i * 5 + 2, name: 'f' + i, score: 0, strand: 0 as const })), r = new RibbonRenderer();
    run(cv => r.tracks(cv, { ...view([rec({})], { targetBed: [many] }), win: { contig: 0, start: 0, end: 1e6 } }, 1000, 160)); expect(r.stats.hiddenFeatures).toBe(150);
  });
  it('draws the %ID strip with clamped ticks and the minimap with the window', () => {
    const v = view([rec({ identity: Math.fround(0.99) }), rec({ identity: Math.fround(0.5), tStart: 2000, tEnd: 2100, strand: -1, line: 2 })]); v.win = { contig: 0, start: 0, end: 3000 }; v.idFloor = 0.9;
    const s = run(cv => new RibbonRenderer().idStrip(cv, v, 1000, 60));
    expect(s.filter(x => x.fn === 'fillText').map(x => x.args[0])).toEqual(['99.0%', '90.0%']); expect(s.some(x => x.fn === 'closePath')).toBe(true);
    expect(run(cv => new RibbonRenderer().idStrip(cv, { ...v, rec: null }, 1000, 60)).some(x => x.fn === 'fillText')).toBe(false);
    const m = run(cv => new RibbonRenderer().minimap(cv, v, 800, 24));
    expect(m.filter(x => x.fn === 'strokeRect')).toHaveLength(1); expect(m.filter(x => x.fn === 'fillRect').length).toBeGreaterThan(1);
    expect(run(cv => new RibbonRenderer().minimap(cv, { ...v, rec: null }, 800, 24)).filter(x => x.fn === 'strokeRect')).toHaveLength(1);
  });
});
describe('renderer fixes', () => {
  const bed = (c: string) => ({ contig: c, start: 100, end: 400, name: 'g', score: 0, strand: 1 as const });
  it('puts the target label inside the canvas and above the bands and ribbons', () => {
    for (const k of [0, 2]) {
      const v = view([rec({})], { targetBed: Array.from({ length: k }, () => [bed('t1')]) }), r = new RibbonRenderer(), c = run(cv => r.tracks(cv, v, 1000, 160));
      const lab = c.find(x => x.fn === 'fillText' && x.args[0] === 't1')!, bands = c.filter(x => x.fn === 'fillRect' && x.args[3] === 14 && x.args[0] > 10);
      expect(lab.args[2]).toBeLessThan(160); expect(lab.args[2] + 7).toBeLessThanOrEqual(160 - k * 20);
      for (const b of bands) expect(b.args[1]).toBeGreaterThanOrEqual(lab.args[2] + 7);
    }
    const v = view([rec({})]), r = new RibbonRenderer();run(c => r.ribbons(c, v, 1000, 100));
    expect(r.hit(v, 150, 85)).toBe(-1);
  });
  it('keeps query annotation lanes clear of the row label', () => {
    const v = view([rec({})], { queryBed: [[bed('q1')], [bed('q1')]] }), c = run(cv => new RibbonRenderer().tracks(cv, v, 1000, 160));
    const lab = c.find(x => x.fn === 'fillText' && /^q1/.test(x.args[0]))!;
    expect(queryBandsH(v)).toBe(14); expect(lab.args[2] - 7).toBeGreaterThanOrEqual(v.rows[0].y + queryBandsH(v));
    const lanes = c.filter(x => x.fn === 'fillRect' && x.args[3] === 6); expect(lanes.map(x => x.args[1])).toEqual([v.rows[0].y, v.rows[0].y + 7]);
  });
  it('reads far fewer records with the target index and gives the same result', () => {
    const recs = Array.from({ length: 5000 }, (_, i) => rec({ tStart: i * 100, tEnd: i * 100 + 50, qStart: i * 100, qEnd: i * 100 + 50, line: i + 1 })), m = buildModel(recs);
    let reads = 0; const ts = new Proxy(m.rec.ts, { get: (t, k, rc) => { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k, t); } }) as Float64Array;
    const win = { contig: 0, start: 480000, end: 481000 }, rows = queryRows(win, [{ contig: 0, flipped: false, len: m.query.len[0] }], { rec: m.rec }, 'own', 1000, 0, 40);
    const base: RibbonView = { ...view(recs), target: m.target, query: m.query, win, rows, rec: { ...m.rec, ts } };
    const a = new RibbonRenderer(), b = new RibbonRenderer(); run(cv => a.ribbons(cv, base, 1000, 100)); const r0 = reads; reads = 0;
    run(cv => b.ribbons(cv, { ...base, tIndex: m.tIndex }, 1000, 100));
    expect(b.stats.drawn).toBe(a.stats.drawn); expect(a.stats.drawn).toBe(10); expect(r0).toBeGreaterThan(4000); expect(reads).toBeLessThan(100);
  });
  it('counts records hidden by strand, identity and length', () => {
    const recs = [rec({}), rec({ strand: -1, tStart: 2000, tEnd: 2100, line: 2 }), rec({ identity: Math.fround(0.5), tStart: 3000, tEnd: 3010, line: 3 })], r = new RibbonRenderer(), v = view(recs, { minId: 0.8, strand: 1 });
    v.win = { contig: 0, start: 0, end: 5000 }; run(cv => r.ribbons(cv, v, 1000, 100)); expect(r.stats.drawn).toBe(1); expect(r.stats.hiddenRecords).toBe(2);
    run(cv => r.ribbons(cv, { ...v, minId: 0, strand: 0 }, 1000, 100)); expect(r.stats.hiddenRecords).toBe(0);
  });
});
describe('batched drawing above the ribbon threshold', () => {
  const wide = (recs: PafRecord[], o: Partial<RibbonView> = {}) => { const v = view(recs, o), win = { contig: 0, start: 0, end: 500000 }; return { ...v, win, rows: queryRows(win, [{ contig: 0, flipped: false, len: 1e6 }], { rec: v.rec as any }, 'own', 1000, 0, 40), ...o }; };
  const tiles = (n: number, len: number, o: (i: number) => Partial<PafRecord> = () => ({})) => Array.from({ length: n }, (_, i) => rec({ tStart: i * 200, tEnd: i * 200 + len, qStart: i * 200, qEnd: i * 200 + len, line: i + 1, ...o(i) }));
  const count = (c: Call[], fn: string) => c.filter(x => x.fn === fn).length;
  it('keeps one fill per ribbon at or below the threshold', () => {
    const v = wide(tiles(BATCH_ABOVE, 3000)), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, v, 1000, 100));
    expect(r.stats.fast).toBe(false); expect(count(c, 'fill')).toBe(BATCH_ABOVE); expect(count(c, 'beginPath')).toBe(BATCH_ABOVE); expect(bez(c).length).toBe(2 * BATCH_ABOVE);
  });
  it('fills one path per style group and CHUNK ribbons above it, keeping the curves', () => {
    const n = BATCH_ABOVE + 1, v = wide(tiles(n, 3000, i => ({ strand: i % 2 ? -1 : 1 })), { opacity: 'absolute' }), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, v, 1000, 100));
    const fills = Math.ceil(Math.ceil(n / 2) / CHUNK) + Math.ceil(Math.floor(n / 2) / CHUNK);
    expect(r.stats.fast).toBe(true); expect(r.stats.drawn).toBe(n); expect(r.stats.groups).toBe(2);
    expect(count(c, 'fill')).toBe(fills); expect(count(c, 'beginPath')).toBe(fills); expect(fills).toBeLessThan(n / 10);
    expect(bez(c)).toHaveLength(2 * n); expect(count(c, 'closePath')).toBe(n);
  });
  it('strokes ribbons under 1 px wide at both ends as one segment each, in one path per style', () => {
    const v = wide(tiles(5, 40), { batchAbove: 1 }), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, v, 1000, 100));
    expect(count(c, 'fill')).toBe(0); expect(count(c, 'stroke')).toBe(1); expect(count(c, 'beginPath')).toBe(1); expect(count(c, 'moveTo')).toBe(5); expect(count(c, 'lineTo')).toBe(5); expect(count(c, 'closePath')).toBe(0); expect(bez(c)).toHaveLength(0);
    const seg = c.filter(x => x.fn === 'moveTo' || x.fn === 'lineTo').map(x => x.args), row = v.rows[0];
    expect(seg[0][0]).toBeCloseTo(0.04, 6); expect(seg[1][0]).toBeCloseTo(row.offset + 20 * row.scale, 6);
    const q = run(cv => new RibbonRenderer().ribbons(cv, wide(tiles(5, 40, () => ({ qEnd: 40 + 5000 })), { batchAbove: 1 }), 1000, 100));
    expect(count(q, 'stroke')).toBe(0); expect(count(q, 'fill')).toBe(1); expect(bez(q)).toHaveLength(10);
    const lines = run(cv => new RibbonRenderer().ribbons(cv, wide(tiles(5, 40, i => ({ strand: i % 2 ? -1 : 1, source: i === 4 ? 6 : 0 })), { batchAbove: 1 }), 1000, 100));
    expect(count(lines, 'stroke')).toBe(3); expect(lines.filter(x => x.fn === 'setLineDash' && x.args[0].length).length).toBe(1);
  });
  it('splits groups by strand, opacity class and estimate, and merges equal styles', () => {
    const recs = tiles(8, 3000, i => ({ strand: i % 2 ? -1 : 1, identity: Math.fround(i < 4 ? 0.9995 : 0.9), source: i % 4 > 1 ? 6 : 0 })), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, wide(recs, { batchAbove: 1, opacity: 'absolute' }), 1000, 100));
    expect(r.stats.groups).toBe(8); expect(count(c, 'fill')).toBe(8); expect(c.filter(x => x.fn === 'setLineDash' && x.args[0].length).length).toBe(4);
    const one = new RibbonRenderer(), same = run(cv => one.ribbons(cv, wide(recs.map(x => ({ ...x, identity: Math.fround(0.95), source: 0, strand: 1 })), { batchAbove: 1 }), 1000, 100));
    expect(one.stats.groups).toBe(1); expect(count(same, 'fill')).toBe(1);
  });
  it('groups close opacities together and keeps far ones apart', () => {
    const near = tiles(3, 3000, i => ({ identity: Math.fround(0.9 + i * 0.0001) })).concat(tiles(1, 3000, () => ({ identity: Math.fround(1) }))), r = new RibbonRenderer();
    run(cv => r.ribbons(cv, wide(near, { batchAbove: 1 }), 1000, 100)); expect(r.stats.groups).toBe(2);
  });
  it('winds every ribbon one way so overlaps in a group do not cancel', () => {
    const recs = [rec({ tStart: 100, tEnd: 600, qStart: 100, qEnd: 600 }), rec({ tStart: 200, tEnd: 700, qStart: 200, qEnd: 700, line: 2 })];
    const ends = (v: RibbonView) => run(cv => new RibbonRenderer().ribbons(cv, v, 1000, 100)).filter(x => x.fn === 'moveTo' || x.fn === 'lineTo').map(x => x.args);
    const twisted = [rec({ tStart: 100, tEnd: 600, qStart: 100, qEnd: 600, strand: -1 })], sign = (v: RibbonView) => { const p = ends(v), q = [p[0], p[1], p[2]]; return Math.sign((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])); };
    const a = wide(recs, { batchAbove: 1 }), c = run(cv => new RibbonRenderer().ribbons(cv, a, 1000, 100)), m = c.filter(x => x.fn === 'moveTo');
    expect(m).toHaveLength(2); expect(sign(a)).not.toBe(0);
    // a record whose ends cross reverses the traversal: its first move is followed by the target-side edge
    const t = wide(twisted, { batchAbove: 1 }), tc = run(cv => new RibbonRenderer().ribbons(cv, t, 1000, 100)), first = tc.filter(x => x.fn === 'moveTo' || x.fn === 'lineTo' || x.fn === 'bezierCurveTo');
    expect(first[0].fn).toBe('moveTo'); expect(first.filter(x => x.fn === 'bezierCurveTo')).toHaveLength(2);
  });
  it('draws hover and selection per ribbon on top of the batches', () => {
    const v = wide(tiles(6, 3000), { batchAbove: 1, hover: 2, selected: 3 }), r = new RibbonRenderer(), c = run(cv => r.ribbons(cv, v, 1000, 100));
    expect(count(c, 'fill')).toBe(1 + 2); expect(count(c, 'stroke')).toBe(2); expect(c[c.length - 1].fn).toBe('setLineDash');
  });
  it('hatches a batched level group', () => {
    const recs = Array.from({ length: 30 }, (_, i) => rec({ tStart: i * 40, tEnd: i * 40 + 30, qStart: i * 40, qEnd: i * 40 + 30, line: i + 1 })), m = buildModel(recs), lv = m.lod[0];
    const rows = queryRows({ contig: 0, start: 0, end: 1200 }, [{ contig: 0, flipped: false, len: 1e6 }], { level: lv }, 'own', 1000, 0, 100), r = new RibbonRenderer();
    const c = run(cv => r.ribbons(cv, { ...view(recs), win: { contig: 0, start: 0, end: 1200 }, rows, level: lv, batchAbove: 1 }, 1000, 100));
    expect(r.stats.level).toBe(true); expect(r.stats.fast).toBe(true); expect(count(c, 'fill')).toBe(2 * r.stats.groups); expect(r.stats.records).toBe(lv.count.reduce((x, y) => x + y, 0));
  });
});
describe('colors', () => {
  it('uses SafFire defaults and colorblind pair', () => {
    expect(syntenyColors(false, 'default')).toEqual({ fwd: '#2081f9', rev: '#f99820' }); expect(syntenyColors(true, 'colorblind')).toEqual({ fwd: '#0072B2', rev: '#D55E00' });
  });
  it('relative opacity is 0.5 at min and 0.7 at max', () => {
    expect(opacityFor(0.9, 'relative', 0.9, 0.99)).toBeCloseTo(0.5, 9); expect(opacityFor(0.99, 'relative', 0.9, 0.99)).toBeCloseTo(0.7, 9); expect(opacityFor(0.9, 'relative', 0.9, 0.9)).toBe(0.6);
  });
  it('absolute opacity follows the class', () => {
    expect([1, 0.995, 0.97, 0.5].map(i => opacityFor(i, 'absolute', 0, 1))).toEqual([0.85, 0.7, 0.55, 0.4]); expect(idClassOpacity(3)).toBe(0.4);
    expect([0.999, 0.99, 0.95, 0.9499].map(i => opacityFor(Math.fround(i), 'absolute', 0, 1))).toEqual([0.85, 0.7, 0.55, 0.4]);
  });
  it('chrome ink used for labels passes 4.5:1', () => {
    const L = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
    for (const d of [false, true]) { const t = chrome(d), a = L(t.ink), b = L(t.bg); expect((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toBeGreaterThanOrEqual(4.5); }
  });
  it('muted text and colorblind strip marks keep contrast on the chrome background', () => {
    const L = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return c[0] * .2126 + c[1] * .7152 + c[2] * .0722; };
    const cr = (p: string, q: string) => { const a = L(p), b = L(q); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
    for (const d of [false, true]) { const t = chrome(d), k = syntenyColors(d, 'colorblind'); expect(cr(t.muted, t.bg)).toBeGreaterThanOrEqual(4.5); expect(cr(k.fwd, t.bg)).toBeGreaterThanOrEqual(3); expect(cr(k.rev, t.bg)).toBeGreaterThanOrEqual(3); }
  });
});
