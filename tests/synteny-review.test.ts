// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildModel } from '../src/synteny/model';
import { queryRows, queryX, bandHeight } from '../src/synteny/layout';
import { RibbonRenderer, type RibbonView } from '../src/synteny/renderer';
import { readHash, writeHash } from '../src/synteny/hash';
import { defaultState } from '../src/synteny/state';
import { ticks, tickLabel } from '../src/synteny/axis';
import { openSynteny, newSession, stemOf } from '../src/synteny/load';
import { SyntenyWorker } from '../src/synteny/worker-client';
import { syntenyColors } from '../src/synteny/colors';
import { createSyntenyViewer } from '../src/synteny/viewer';
import type { PafRecord } from '../src/synteny/types';
import type { BedFeature } from '../src/synteny/bed';
type Call = { fn: string; args: any[] };
const rec = (o: Partial<PafRecord>): PafRecord => ({ qName: 'q1', qLen: 1000, qStart: 0, qEnd: 1000, strand: 1, tName: 't1', tLen: 1000, tStart: 0, tEnd: 1000, matches: 900, blockLen: 1000, mapq: 60, tp: 0, identity: Math.fround(0.9), blast: Math.fround(0.9), source: 0, line: 1, ...o });
let calls: Call[], spy: any;
beforeEach(() => {
  calls = [];
  const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : (...a: any[]) => { calls.push({ fn: String(k), args: a }); }, set: () => true });
  spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any);
});
afterEach(() => { spy.mockRestore(); history.replaceState(null, '', '#'); vi.unstubAllGlobals(); });
const feat = (o: Partial<BedFeature>): BedFeature => ({ contig: 'q1', start: 100, end: 200, name: 'g', score: 0, strand: 1, ...o });
function view(flipped: boolean, queryBed: BedFeature[][], o: Partial<RibbonView> = {}, mode: 'own' | 'centered' = 'own'): RibbonView {
  const m = buildModel([rec({})]), win = { contig: 0, start: 0, end: 1000 }, rows = queryRows(win, [{ contig: 0, flipped, len: 1000 }], { rec: m.rec }, mode, 1000, 0, 40);
  return { target: m.target, query: m.query, win, rows, rec: m.rec, level: null, opacity: 'relative', palette: 'default', minId: 0, minLen: 0, strand: 0, idFloor: 0.89, hover: -1, selected: -1, dark: false, targetBed: [], queryBed, ...o };
}
const rects = (h: number) => calls.filter(c => c.fn === 'fillRect' && c.args[3] === h);
describe('query BED features on a flipped row', () => {
  it('draw where the ribbons for the same coordinates draw', () => {
    for (const flipped of [false, true]) {
      calls = []; const v = view(flipped, [[feat({})]]), row = v.rows[0]; new RibbonRenderer().tracks(document.createElement('canvas'), v, 1000, 100);
      const r = rects(6)[0], a = Math.min(queryX(row, 100, 1000), queryX(row, 200, 1000));
      expect(r.args[0]).toBeCloseTo(a, 6); expect(r.args[2]).toBeCloseTo(100 * row.scale, 6);
    }
  });
  it('keeps the file coordinates and turns the strand arrow', () => {
    const v = view(true, [[feat({ strand: 1 })]]); new RibbonRenderer().tracks(document.createElement('canvas'), v, 1000, 100);
    expect(calls.some(c => c.fn === 'fillText' && c.args[0] === '‹')).toBe(true);
  });
  it('finds the feature under the mirrored position', () => {
    const v = view(true, [[feat({})]]), r = new RibbonRenderer(); r.ribbons(document.createElement('canvas'), v, 1000, 100); r.tracks(document.createElement('canvas'), v, 1000, 100);
    const row = v.rows[0], x = (queryX(row, 100, 1000) + queryX(row, 200, 1000)) / 2;
    expect(r.featureAt(v, x, row.y + 2)?.f.start).toBe(100); expect(r.featureAt(v, queryX(row, 150, 1000) + 400, row.y + 2)).toBeNull();
  });
});
describe('BED blocks', () => {
  it('are absolute positions, drawn inside the feature', () => {
    const v = view(false, [[feat({ blocks: [[100, 130], [180, 200]] })]]), row = v.rows[0]; new RibbonRenderer().tracks(document.createElement('canvas'), v, 1000, 100);
    const r = rects(6); expect(r).toHaveLength(2);
    expect(r[0].args[0]).toBeCloseTo(queryX(row, 100, 1000), 6); expect(r[0].args[2]).toBeCloseTo(30 * row.scale, 6);
    expect(r[1].args[0]).toBeCloseTo(queryX(row, 180, 1000), 6);
  });
});
describe('query row band', () => {
  it('holds every row at 12 px or more', () => {
    for (const n of [1, 3, 14, 30]) {
      const band = bandHeight(n, 22, 160), m = buildModel([rec({})]), rows = queryRows({ contig: 0, start: 0, end: 1000 }, Array.from({ length: n }, () => ({ contig: 0, flipped: false, len: 1000 })), { rec: m.rec }, 'own', 1000, 0, band);
      const last = rows[rows.length - 1]; expect(last.y + last.h).toBeLessThanOrEqual(band + 1e-9); expect(last.h).toBeGreaterThanOrEqual(12);
    }
    expect(bandHeight(30, 22, 160)).toBe(360); expect(bandHeight(2, 22, 160)).toBe(44); expect(bandHeight(0, 22, 160)).toBe(22);
  });
});
describe('axes and legend', () => {
  it('ticks are round and about ten', () => {
    expect(ticks(0, 1000, 10)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]); expect(ticks(1234, 5678, 10).every(t => t % 500 === 0)).toBe(true); expect(ticks(5, 5)).toEqual([]);
    expect(tickLabel(2500000, 500000)).toBe('2.5 Mb'); expect(tickLabel(1500, 1000)).toBe('1.5 kb'); expect(tickLabel(300, 100)).toBe('300 bp');
  });
  const texts = () => calls.filter(c => c.fn === 'fillText').map(c => c.args[0] as string);
  it('draws target ticks', () => {
    new RibbonRenderer().tracks(document.createElement('canvas'), view(false, []), 1000, 100); expect(texts()).toContain('500 bp'); expect(texts().filter(t => /bp$/.test(t)).length).toBeGreaterThanOrEqual(8);
  });
  it('draws query ticks in own-coordinates layout only', () => {
    const n = () => calls.filter(c => c.fn === 'fillText' && /9px/.test('')).length; void n;
    new RibbonRenderer().tracks(document.createElement('canvas'), view(false, []), 1000, 100); const base = texts().length; calls = [];
    new RibbonRenderer().tracks(document.createElement('canvas'), view(false, [], { qaxis: true }), 1000, 100); expect(texts().length).toBeGreaterThan(base);
  });
  it('draws the identity legend in absolute opacity only', () => {
    new RibbonRenderer().tracks(document.createElement('canvas'), view(false, []), 1000, 100); expect(texts()).not.toContain('95-99'); calls = [];
    new RibbonRenderer().tracks(document.createElement('canvas'), view(false, [], { opacity: 'absolute' }), 1000, 100); expect(texts()).toEqual(expect.arrayContaining(['>=99.9', '99-99.9', '95-99', '<95']));
  });
});
describe('hash names', () => {
  it('reads and writes the SafFire names', () => {
    expect(readHash('ref=chr2&query=a,b&max_bed_items=20')).toEqual({ target: 'chr2', queries: ['a', 'b'], maxBedItems: 20 });
    expect(readHash('t=chr2&q=a&mbi=30')).toEqual({ target: 'chr2', queries: ['a'], maxBedItems: 30 });
    const h = new URLSearchParams(writeHash({ ...defaultState(), target: 'chr2', queries: ['a', 'b'] })); expect(h.get('ref')).toBe('chr2'); expect(h.get('query')).toBe('a,b'); expect(h.has('t')).toBe(false); expect(h.has('q')).toBe(false);
  });
});
describe('genome names from the file', () => {
  if (!Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer = function (this: Blob) { return new Promise<ArrayBuffer>(r => { const fr = new FileReader(); fr.onload = () => r(fr.result as ArrayBuffer); fr.readAsArrayBuffer(this); }); };
  const line = 'q1\t100\t0\t100\t+\tt1\t100\t0\t100\t90\t100\t60\n';
  it('stemOf drops the folder, .gz and .paf', () => { expect(stemOf('/a/b/pair.paf.gz')).toBe('pair'); expect(stemOf({ url: 'https://h.org/x/y.paf?z=1' })).toBe('y'); expect(stemOf({ text: 'x' })).toBe(''); expect(stemOf(new File(['x'], 'my%.paf'))).toBe('my%'); });
  it('a PAF file names its genomes like prep does', async () => {
    const r = await openSynteny({ alignments: new File([line], 'pair.paf') }, newSession()); expect(r.target.genome[0]).toBe('pair'); expect(r.query.genome[0]).toBe('pair');
    const n = await openSynteny({ alignments: new File([line], 'pair.paf'), targetName: 'T', queryName: 'Q' }, newSession()); expect([n.target.genome[0], n.query.genome[0]]).toEqual(['T', 'Q']);
  });
});
describe('windows', () => {
  it('a one-off window does not cancel the refresh window', async () => {
    const w = new SyntenyWorker(undefined, false); await w.open({ alignments: { text: 'q1\t100\t0\t100\t+\tt1\t100\t0\t100\t90\t100\t60\tcg:Z:100M\n' } });
    const a = w.window('t', 0, 0, 100), b = w.window('t', 0, 0, 100, 1e9, false); await expect(Promise.all([a, b])).resolves.toHaveLength(2);
    const c = w.window('t', 0, 0, 100), d = w.window('t', 0, 0, 100); await expect(c).rejects.toMatchObject({ name: 'AbortError' }); await d; w.destroy();
  });
});
const row = (q: string, qs: number, qe: number, st: string, t: string, ts: number, te: number) => [q, 200000, qs, qe, st, t, 200000, ts, te, 70, 80, 60, 'tp:A:P', `cg:Z:${te - ts}M`].join('\t');
const paf = [row('q1', 0, 8000, '+', 'chr1', 0, 8000), row('q2', 100000, 108000, '+', 'chr1', 100000, 108000)].join('\n') + '\n', src = { alignments: { text: paf }, targetName: 'T', queryName: 'Q' };
const mk = async (o = {}, s: any = src) => { const el = document.createElement('div'); document.body.appendChild(el); const v = createSyntenyViewer(el, { worker: false, ...o }); await v.load(s); await new Promise(r => setTimeout(r, 40)); return { v, el, rb: el.querySelector('canvas[role=img]') as HTMLCanvasElement }; };
describe('viewer interaction', () => {
  it('double-click zooms 2x and does not open a block', async () => {
    const { v, rb } = await mk(); await v.setState({ start: 0, end: 10000 }); const bc: any[] = []; v.on('blockclick', e => bc.push(e));
    rb.dispatchEvent(new MouseEvent('dblclick', { clientX: 400, clientY: 50 })); const s = v.getState(); expect(s.end - s.start).toBeCloseTo(5000, 3); expect(bc).toHaveLength(0); v.destroy();
  });
  it('arrow keys pan 10% of the window', async () => {
    const { v, rb } = await mk(); await v.setState({ start: 10000, end: 20000 }); rb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); expect(v.getState().start).toBeCloseTo(11000, 3);
    rb.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); expect(v.getState().start).toBeCloseTo(10000, 3); v.destroy();
  });
  it('f flips the hovered query row', async () => {
    const { v, rb } = await mk(); const rows = (v as any).rows as { y: number; h: number }[], names = (v as any).info.query.name as string[], r = rows[1], c = (v as any).rows[1].contig;
    rb.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: r.y + 2 })); rb.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true })); expect(v.getState().flipped).toEqual([names[c]]); v.destroy();
  });
  it('a hash url passes when allowOrigins has a trailing slash', async () => {
    const f = vi.fn(async () => new Response(paf)); vi.stubGlobal('fetch', f); history.replaceState(null, '', '#url=' + encodeURIComponent('https://ok.example/a.paf'));
    const v = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true, allowOrigins: ['https://ok.example/'] }); await new Promise(r => setTimeout(r, 100)); expect(f).toHaveBeenCalled(); v.destroy();
  });
  it('the export menu offers PNG at 1x, 2x and 3x', async () => {
    const { v, el } = await mk(), ex = el.querySelector<HTMLSelectElement>('[data-action=export]')!; expect([...ex.options].map(o => o.value)).toEqual(['', 'svg', 'png', 'png2', 'png3', 'paf']);
    const p = vi.spyOn(v, 'exportPng').mockResolvedValue(new Blob(['x'])); ex.value = 'png3'; ex.dispatchEvent(new Event('change')); expect(p).toHaveBeenCalledWith(3); v.destroy();
  });
  it('lists target contigs in natural order and query contigs by aligned bases', async () => {
    const l = (q: string, qs: number, qe: number, t: string) => [q, 200000, qs, qe, '+', t, 200000, qs, qe, 70, 80, 60].join('\t'), p = [l('small', 0, 500, 'chr10'), l('big', 0, 9000, 'chr2'), l('mid', 0, 3000, 'chr1')].join('\n') + '\n';
    const { v } = await mk({}, { ...src, alignments: { text: p } }); expect(v.contigNames('t')).toEqual(['chr1', 'chr2', 'chr10']); expect(v.contigNames('q')).toEqual(['big', 'mid', 'small']); v.destroy();
  });
  it('takes strand colors from --ak-syn-fwd and --ak-syn-rev', async () => {
    const { v, el } = await mk(); (el.querySelector('.ak-synteny') as HTMLElement).style.setProperty('--ak-syn-fwd', '#123456'); expect(v.exportSvg()).toContain('fill="#123456"');
    expect(syntenyColors(false, 'default', { fwd: '#abcdef' }).fwd).toBe('#abcdef'); expect(syntenyColors(false, 'default', {}).fwd).toBe('#2081f9'); v.destroy();
  });
});
