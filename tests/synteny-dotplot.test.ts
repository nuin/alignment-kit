// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buildModel } from '../src/synteny/model';
import { dotOrder } from '../src/synteny/layout';
import { DotPlotRenderer, type DotView } from '../src/synteny/dotplot';
import { syntenyColors } from '../src/synteny/colors';
import { SynReader, writeSyn } from '../src/synteny/syn';
import type { PafRecord } from '../src/synteny/types';
type Call = { fn: string; args: any[]; style?: string };
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1000, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1000, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
function run(fn: (c: HTMLCanvasElement) => void): Call[] {
  const calls: Call[] = [], st: Record<string, any> = {}, ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : (...args: any[]) => { calls.push({ fn: String(k), args, style: st.strokeStyle }); }, set: (_, k, x) => { st[String(k)] = x; return true; } });
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any); fn(document.createElement('canvas')); spy.mockRestore(); return calls;
}
function view(recs: PafRecord[], o: Partial<DotView> = {}): DotView {
  const m = buildModel(recs);
  return { target: m.target, query: m.query, order: dotOrder(m.summary, m.target, m.query), level: null, summary: m.summary, brush: null, dark: false, ...o };
}
const two = [rec({ tName: 't1', qName: 'q1' }), rec({ tName: 't2', qName: 'q2', line: 2 })];
describe('dot plot', () => {
  it('draws contigs + 1 grid lines per axis', () => {
    const v = view(two, { summary: { cells: new Map() } }), c = run(cv => new DotPlotRenderer().draw(cv, v, 200, 100));
    expect(c.filter(x => x.fn === 'moveTo').length).toBe(3 + 3);
  });
  const seg = (v: DotView) => { const c = run(cv => new DotPlotRenderer().draw(cv, v, 200, 100)), mv = c.filter(x => x.fn === 'moveTo'), ln = c.filter(x => x.fn === 'lineTo'), n = mv.length - 1; return { a: mv[n].args, b: ln[n].args, style: c.filter(x => x.fn === 'stroke').pop()!.style }; };
  it('a forward segment rises left to right', () => {
    const v = view([rec({ tEnd: 500, qEnd: 500 })]), s = seg(v);
    expect(s.b[0]).toBeGreaterThan(s.a[0]); expect(s.b[1]).toBeLessThan(s.a[1]); expect(s.style).toBe(syntenyColors(false, 'default').fwd);
  });
  it('a flipped query contig reverses it', () => {
    const v = view([rec({ tEnd: 500, qEnd: 500 })]); v.order.flip.add(0);
    const s = seg(v); expect(s.b[0]).toBeGreaterThan(s.a[0]); expect(s.b[1]).toBeGreaterThan(s.a[1]);
  });
  it('a - record falls left to right and a level draws its entries', () => {
    const m = buildModel([rec({ strand: -1 })]), lv = { n: 1, tc: Uint32Array.of(0), ts: Float64Array.of(0), te: Float64Array.of(1000), qc: Uint32Array.of(0), qs: Float64Array.of(0), qe: Float64Array.of(1000), strand: Int8Array.of(-1) } as any;
    const v = view([rec({ strand: -1 })], { level: lv, summary: m.summary }); expect(v.order.flip.has(0)).toBe(true); v.order.flip.clear(); const s = seg(v); expect(s.b[1]).toBeGreaterThan(s.a[1]); expect(s.style).toBe(syntenyColors(false, 'default').rev);
  });
  it('uses the coarse grid, and the contig cells when the grid is absent', () => {
    const m = buildModel([rec({ tEnd: 400, qEnd: 400 })]), count = (v: DotView) => run(cv => new DotPlotRenderer().draw(cv, v, 200, 100)).filter(x => x.fn === 'lineTo').length;
    expect(m.summary.grid!.cells.size).toBeGreaterThan(0);
    const withGrid = count(view([rec({ tEnd: 400, qEnd: 400 })])), noGrid = count(view([rec({ tEnd: 400, qEnd: 400 })], { summary: { cells: m.summary.cells } }));
    expect(withGrid).toBeGreaterThan(noGrid); expect(noGrid).toBe(2 + 2 + 1);
  });
  it('draws the brush rectangle', () => {
    const c = run(cv => new DotPlotRenderer().draw(cv, view(two, { brush: { tc: 1, start: 100, end: 300, qc: 1 } }), 200, 100));
    const r = c.filter(x => x.fn === 'strokeRect'); expect(r.length).toBe(1); expect(r[0].args[0]).toBeCloseTo((1000 + 100) / 2000 * 200, 6);
    expect(run(cv => new DotPlotRenderer().draw(cv, view(two, { brush: { tc: 9, start: 0, end: 1, qc: 9 } }), 200, 100)).some(x => x.fn === 'strokeRect')).toBe(false);
  });
  it('hit maps a point to contig coordinates, mirroring flipped contigs', () => {
    const v = view(two), r = new DotPlotRenderer(); expect(r.hit(v, 10, 10)).toBeNull();
    run(cv => r.draw(cv, v, 200, 100));
    expect(r.hit(v, 150, 75)).toEqual({ tc: 1, t: 500, qc: 0, q: 500 }); expect(r.hit(v, 150, 25)).toMatchObject({ tc: 1, qc: 1, t: 500 });
    v.order.flip.add(0); expect(r.hit(v, 150, 75)).toEqual({ tc: 1, t: 500, qc: 0, q: 500 }); expect(r.hit(v, 150, 90)!.q).toBe(800);
    expect(r.hit(v, -1, 5)).toBeNull(); expect(r.hit(v, 5, 500)).toBeNull();
    expect(r.hit(view([], { summary: { cells: new Map() } }), 5, 5)).toBeNull();
  });
  it('round-trips the grid through .syn 1.1 and falls back for 1.0 files', async () => {
    const m = buildModel([rec({ tEnd: 400, qEnd: 400 }), rec({ strand: -1, tName: 't2', qName: 'q2', line: 2 })]), o = { inputName: 'x', inputSha256: '0', tool: 't' };
    const buf = await writeSyn(m, o), mem = (b: Uint8Array) => ({ size: async () => b.length, read: async (s: number, e: number) => b.slice(s, e) } as any);
    const r = await SynReader.open(mem(buf)), s = await r.summary(); expect(r.header.minor).toBe(1);
    expect(s.grid!.tb).toBe(m.summary.grid!.tb); expect([...s.grid!.cells]).toEqual([...m.summary.grid!.cells]);
    const old = await writeSyn({ ...m, summary: { cells: m.summary.cells } }, o), s0 = await (await SynReader.open(mem(old))).summary();
    expect(s0.grid).toBeUndefined(); expect(s0.cells.size).toBe(2);
  });
});
