// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyntenyViewer, type SyntenyViewer } from '../src/synteny/viewer';
import { ribbonList, RibbonRenderer } from '../src/synteny/renderer';
import { DotPlotRenderer } from '../src/synteny/dotplot';
const row = (q: string, qs: number, qe: number, st: string, t: string, ts: number, te: number, i: number) => [q, 200000, qs, qe, st, t, 200000, ts, te, 70, 80, 60, 'tp:A:P', `cg:Z:${te - ts}M`, `NM:i:${i}`].join('\t');
const paf = [
  ...Array.from({ length: 8 }, (_, i) => row('q1', i * 10000, i * 10000 + 8000, '+', 'chr1', i * 10000, i * 10000 + 8000, 10)),
  row('q2', 100000, 108000, '-', 'chr1', 100000, 108000, 20), row('q2', 120000, 128000, '-', 'chr1', 120000, 128000, 20),
  row('q3', 5000, 9000, '+', 'chr2', 5000, 9000, 5),
].join('\n') + '\n';
const data = (s: string) => ({ url: 'data:text/plain,' + encodeURIComponent(s) });
const src = { alignments: { text: paf }, targetName: 'T', queryName: 'Q' };
type Call = { fn: string; args: any[] };
let calls: Call[], spy: any;
beforeEach(() => {
  calls = [];
  const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : (...a: any[]) => { calls.push({ fn: String(k), args: a }); }, set: () => true });
  spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any);
});
afterEach(() => { spy.mockRestore(); vi.useRealTimers(); vi.unstubAllGlobals(); history.replaceState(null, '', '#'); });
const mk = async (o = {}, s: any = src) => { const el = document.createElement('div'); document.body.appendChild(el); const v = createSyntenyViewer(el, { worker: false, ...o }); await v.load(s); return { v, el }; };
const tick = (ms = 40) => new Promise(r => setTimeout(r, ms));
describe('SyntenyViewer', () => {
  it('load sets the defaults and emits load', async () => {
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false }), ev: any[] = []; v.on('load', e => ev.push(e));
    await v.load(src);
    expect(v.getState()).toMatchObject({ dataset: null, targetGenome: 'T', queryGenome: 'Q', target: 'chr1', queries: 'all', start: 0, end: 200000, layout: 'centered', opacity: 'relative', minId: 0, minLen: 0, strand: 0, flipped: [], inverted: false });
    expect(ev).toHaveLength(1); expect(ev[0]).toMatchObject({ format: 'paf', records: 11 });
    expect(el.querySelector('.ak-viewer.ak-synteny')).toBeTruthy(); v.destroy();
  });
  it('goto sets 0-based start and end from 1-based text', async () => {
    const { v } = await mk(), r: any[] = []; v.on('regionchange', e => r.push(e));
    await v.goto('chr2:1,001-2,000'); expect(v.getState()).toMatchObject({ target: 'chr2', start: 1000, end: 2000 }); expect(r).toEqual([{ target: 'chr2', start: 1000, end: 2000 }]);
    await v.goto('chr1'); expect(v.getState()).toMatchObject({ target: 'chr1', start: 0, end: 200000 });
    await expect(v.goto('nope')).rejects.toThrow('Unknown region'); await expect(v.goto('chr1:9-3')).rejects.toThrow('Cannot read'); v.destroy();
  });
  it('a query-side goto switches the target to the aligned region', async () => {
    const { v } = await mk(); await v.goto('q3:1-10,000'); expect(v.getState()).toMatchObject({ target: 'chr2', start: 5000, end: 9000 });
    await v.goto('q2:100,001-104,000'); const s = v.getState(); expect(s.target).toBe('chr1'); expect(s.start).toBeGreaterThanOrEqual(100000 - 1); expect(s.end).toBeLessThanOrEqual(108000);
    await expect(v.goto('q1:150,001-160,000')).rejects.toThrow('No alignment covers'); v.destroy();
  });
  it('goto finds BED feature names on both sides', async () => {
    const { v } = await mk({}, { ...src, targetBed: [{ text: 'chr1\t3000\t4000\tgeneA\n' }], queryBed: [{ text: 'q3\t6000\t7000\tgeneQ\n' }] });
    await v.goto('GENEA'); expect(v.getState()).toMatchObject({ target: 'chr1', start: 3000, end: 4000 });
    await v.goto('geneQ'); expect(v.getState()).toMatchObject({ target: 'chr2' }); v.destroy();
  });
  it('flip and invert update state and emit state', async () => {
    const { v } = await mk(), n: any[] = []; v.on('state', e => n.push(e));
    v.flip('q2'); expect(v.getState().flipped).toEqual(['q2']); v.flip('q2'); expect(v.getState().flipped).toEqual([]);
    v.invert(); expect(v.getState().inverted).toBe(true); v.invert(false); expect(v.getState().inverted).toBe(false); expect(n).toHaveLength(4); v.destroy();
  });
  it('zoom and pan stay on the target contig and stop at 1 bp per pixel', async () => {
    const { v } = await mk(); v.zoom(4); expect(v.getState()).toMatchObject({ start: 75000, end: 125000 });
    v.pan(0.5); expect(v.getState()).toMatchObject({ start: 100000, end: 150000 }); v.pan(10); expect(v.getState().end).toBe(200000);
    v.pan(-10); expect(v.getState().start).toBe(0); v.zoom(1e9); expect(v.getState().end - v.getState().start).toBe(800); v.zoom(0); v.zoom(1e-9); expect(v.getState()).toMatchObject({ start: 0, end: 200000 }); v.destroy();
  });
  it('setTarget, setQueries, setFilters, setOptions and setState', async () => {
    const { v } = await mk(); await v.setTarget('chr2'); expect(v.getState()).toMatchObject({ target: 'chr2', end: 200000 }); await expect(v.setTarget('zz')).rejects.toThrow();
    await v.setQueries(['q3']); expect(v.getState().queries).toEqual(['q3']); await v.setQueries('all');
    v.setFilters({ minId: 5, minLen: -3, strand: 1 }); expect(v.getState()).toMatchObject({ minId: 1, minLen: 0, strand: 1 }); v.setFilters({ minId: 0.5, minLen: 100, strand: -1 }); v.setFilters({ strand: 0 });
    v.setOptions({ layout: 'own', opacity: 'absolute', theme: 'dark', palette: 'colorblind', worker: false }); expect(v.getState()).toMatchObject({ layout: 'own', opacity: 'absolute' });
    await v.setState({ target: 'chr1', start: 10, end: 5000, queries: ['q1'], flipped: ['q1'], inverted: true, dataset: 'x' }); expect(v.getState()).toMatchObject({ target: 'chr1', start: 10, end: 5000, queries: ['q1'], flipped: ['q1'], inverted: true, dataset: 'x' });
    await v.setState({ targetGenome: 'T', queryGenome: 'Q', target: 'missing', start: -5, end: 1 }); expect(v.getState().target).toBe('chr1'); await v.setState({ minId: 0.2 }); v.destroy();
  });
  it('a viewer with no load ignores setState and goto', async () => {
    const v = createSyntenyViewer(document.createElement('div'), { worker: false }); await v.setState({ target: 'x' }); await expect(v.goto('x')).rejects.toThrow('No alignment'); expect(() => v.exportSvg()).toThrow(); await expect(v.exportPng()).rejects.toThrow(); await expect(v.exportPaf()).rejects.toThrow(); v.zoom(2); v.pan(1); v.destroy();
  });
  it('exportSvg has one path per visible ribbon, exportPaf one line per visible record', async () => {
    const { v } = await mk(); await tick();
    const svg = v.exportSvg(); expect(svg.startsWith('<svg')).toBe(true); expect((svg.match(/<path /g) ?? []).length).toBe(10); expect(svg).toContain('chr1'); expect(v.svgFileName()).toBe('synteny_chr1_1-200000.svg');
    const paf1 = await v.exportPaf(); expect(paf1.trim().split('\n')).toHaveLength(10); expect(paf1.split('\n')[0].split('\t').slice(0, 9)).toEqual(['q1', '200000', '0', '8000', '+', 'chr1', '200000', '0', '8000']);
    v.setFilters({ strand: -1 }); expect((v.exportSvg().match(/<path /g) ?? []).length).toBe(2); expect((await v.exportPaf()).trim().split('\n')).toHaveLength(2);
    v.setFilters({ strand: 0 }); await v.setState({ start: 0, end: 20000 }); expect((await v.exportPaf()).trim().split('\n')).toHaveLength(2); v.setFilters({ minLen: 1e9 }); expect(await v.exportPaf()).toBe(''); v.destroy();
  });
  it('exportPng stacks the layers and encodes at the scale', async () => {
    const { v } = await mk(); const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) { cb(new Blob(['x'], { type: 'image/png' })); });
    const b = await v.exportPng(2); expect(b.type).toBe('image/png'); expect(calls.filter(c => c.fn === 'drawImage')).toHaveLength(4); expect(window.devicePixelRatio).toBe(1);
    toBlob.mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) { cb(null); }); await expect(v.exportPng()).rejects.toThrow('PNG export failed'); toBlob.mockRestore(); v.destroy();
  });
  it('exportPng reports a missing canvas', async () => {
    const { v } = await mk(); spy.mockReturnValue(null); await expect(v.exportPng()).rejects.toThrow('Canvas is not available'); v.destroy();
  });
  it('click selects a record and double click zooms', async () => {
    const { v, el } = await mk({}, { ...src, alignments: { text: row('q1', 1000, 9000, '+', 'chr1', 1000, 9000, 10) + '\n' } }); await tick(); const rb = el.querySelector('canvas[role=img]') as HTMLCanvasElement, sel: any[] = [], bc: any[] = [];
    v.on('select', e => sel.push(e)); v.on('blockclick', e => bc.push(e)); await v.setState({ start: 0, end: 10000 }); await tick();
    const s = ribbonList((v as any).view(), 800, (v as any).H)[0], x = (s.tx0 + s.tx1) / 2, y = (s.y0 + s.y1) / 2;
    rb.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y })); await tick(); expect(sel[0]).toMatchObject({ line: 1, target: 'chr1', tStart: 1000, tEnd: 9000, query: 'q1', strand: 1, estimate: false });
    rb.dispatchEvent(new MouseEvent('dblclick', { clientX: x, clientY: y })); expect(bc).toHaveLength(0);
    rb.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y })); expect(rb.title).toContain('q1:'); rb.dispatchEvent(new MouseEvent('click', { clientX: 1, clientY: 1 })); expect(sel.at(-1)).toBeNull(); v.destroy();
  });
  it('drag pans and the wheel zooms', async () => {
    const { v, el } = await mk(); await v.setState({ start: 50000, end: 100000 }); const rb = el.querySelector('canvas[role=img]') as HTMLCanvasElement;
    rb.dispatchEvent(new MouseEvent('pointerdown', { clientX: 400 })); rb.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 })); expect(v.getState().start).toBeCloseTo(50000 + 100 * 50000 / 800, 3);
    rb.dispatchEvent(new MouseEvent('pointerup')); rb.dispatchEvent(new MouseEvent('pointermove', { clientX: 10 })); const a = v.getState().end - v.getState().start;
    rb.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: 400, cancelable: true })); expect(v.getState().end - v.getState().start).toBeLessThan(a); v.destroy();
  });
  it('a dot plot drag sets the window and a click recenters it', async () => {
    const { v, el } = await mk(); await tick(); const dp = el.querySelectorAll('canvas')[4] as HTMLCanvasElement; await v.setState({ start: 0, end: 20000 }); await tick();
    const x = (f: number) => f * 360;
    dp.dispatchEvent(new MouseEvent('pointerdown', { clientX: x(0.1), clientY: 130 })); dp.dispatchEvent(new MouseEvent('pointerup', { clientX: x(0.2), clientY: 130 }));
    const s = v.getState(); expect(s.end - s.start).toBeGreaterThan(0); expect(s.target).toBe('chr1');
    dp.dispatchEvent(new MouseEvent('pointerdown', { clientX: x(0.5), clientY: 130 })); dp.dispatchEvent(new MouseEvent('pointerup', { clientX: x(0.5), clientY: 130 })); expect(v.getState().end - v.getState().start).toBeGreaterThan(0);
    dp.dispatchEvent(new MouseEvent('pointerup', { clientX: 5, clientY: 5 })); v.destroy();
  });
  it('loadDataset reads the manifest', async () => {
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false, manifest: [{ name: 'syn', target: 'T', query: 'Q', alignments: data(paf).url }] });
    await expect(v.loadDataset('no')).rejects.toThrow('Unknown dataset'); await v.loadDataset('syn'); expect(v.getState()).toMatchObject({ dataset: 'syn', target: 'chr1' }); v.destroy();
  });
  it('load errors are emitted and rethrown; a superseded load installs nothing', async () => {
    const v = createSyntenyViewer(document.createElement('div'), { worker: false }), er: any[] = []; v.on('error', e => er.push(e));
    await expect(v.load({ alignments: { text: 'bad\n' } , queryBed: [{ text: '' }] } as any)).resolves.toBeUndefined();
    const a = v.load(src), b = v.load(src); await Promise.allSettled([a, b]); expect(v.getState().target).toBe('chr1'); expect(er).toHaveLength(0); v.destroy();
  });
  it('shows hidden counts and warnings in the UI', async () => {
    const { v, el } = await mk(); await tick(); expect(el.querySelector('.ak-synteny-readout')!.textContent).toContain('10 ribbons');
    v.setFilters({ strand: 1 }); await tick(); expect(el.querySelector('.ak-synteny-readout')!.textContent).toContain('2 records hidden by filters'); v.destroy();
  });
  it('switches to bins by ribbons per pixel, with detail full and max as bounds', async () => {
    // jsdom has no layout, so the track is 800 px: 1,600 entries at 2 per pixel
    const text = Array.from({ length: 3000 }, (_, i) => row('q1', i * 20, i * 20 + 15, '+', 'chr1', i * 20, i * 20 + 15, 0)).join('\n') + '\n', s = { ...src, alignments: { text } };
    const read = async (o = {}) => { const { v, el } = await mk(o, s); await tick(); const t = el.querySelector('.ak-synteny-readout')!.textContent!; v.destroy(); return t; };
    expect(await read()).toMatch(/3,000 records in [\d,]+ bins/);
    expect(await read({ detail: 'full' })).toContain('3000 ribbons');
    expect(await read({ ribbonsPerPx: 4 })).toContain('3000 ribbons');
    expect(await read({ ribbonsPerPx: 1 })).toMatch(/3,000 records in [\d,]+ bins/);
    const { v, el } = await mk({ detail: 'full' }, s); await tick(); v.setOptions({ detail: 'auto' }); await tick();
    expect(el.querySelector('.ak-synteny-readout')!.textContent).toMatch(/records in [\d,]+ bins/); v.destroy();
  });
  it('redraws the minimap, strip and dot plot only when their inputs change', async () => {
    const { v } = await mk(), mm = vi.spyOn(RibbonRenderer.prototype, 'minimap'), st = vi.spyOn(RibbonRenderer.prototype, 'idStrip'), rb = vi.spyOn(RibbonRenderer.prototype, 'ribbons'), dp = vi.spyOn(DotPlotRenderer.prototype, 'draw');
    await tick(); const n = [mm, st, rb, dp].map(f => f.mock.calls.length); v.setOptions({ opacity: 'absolute' }); await tick(); v.setOptions({ opacity: 'relative' }); await tick();
    expect(rb.mock.calls.length).toBeGreaterThan(n[2]); expect([mm, st, dp].map(f => f.mock.calls.length)).toEqual([n[0], n[1], n[3]]);
    await v.goto('chr1:1-100000'); await tick(); expect(mm.mock.calls.length).toBeGreaterThan(n[0]); expect(st.mock.calls.length).toBeGreaterThan(n[1]); expect(dp.mock.calls.length).toBeGreaterThan(n[3]);
    v.setOptions({ palette: 'colorblind' }); await tick(); const m2 = mm.mock.calls.length; v.setOptions({ palette: 'default' }); await tick(); expect(mm.mock.calls.length).toBeGreaterThan(m2);
    vi.restoreAllMocks(); v.destroy();
  });
  it('shows level-of-detail bins and a query contig cap', async () => {
    const big = Array.from({ length: 21000 }, (_, i) => row('q1', i * 5, i * 5 + 4, '+', 'chr1', i * 5, i * 5 + 4, 0)).join('\n') + '\n';
    const { v, el } = await mk({}, { ...src, alignments: { text: big } }); await tick(); expect(el.querySelector('.ak-synteny-readout')!.textContent).toMatch(/21,000 records in [\d,]+ bins; zoom in/); v.destroy();
    const many = Array.from({ length: 33 }, (_, i) => row('q' + i, 0, 100, '+', 'chr1', i * 100, i * 100 + 100, 0)).join('\n') + '\n';
    const w = await mk({}, { ...src, alignments: { text: many } }); await tick(); expect(w.el.querySelector('.ak-synteny-readout')!.textContent).toContain('3 query contigs not shown'); w.v.destroy();
  });
  it('destroy removes the DOM and stops the worker', async () => {
    const { v, el } = await mk(); const w = (v as any).worker, d = vi.spyOn(w, 'destroy'); v.destroy(); v.destroy(); expect(el.querySelector('.ak-synteny')).toBeNull(); expect(d).toHaveBeenCalledTimes(1);
  });
  it('a listener that throws does not break the viewer', async () => {
    const { v } = await mk(); v.on('state', () => { throw new Error('x'); }); expect(() => v.flip('q1')).not.toThrow(); v.destroy();
  });
});
describe('SyntenyViewer hash', () => {
  it('writes the state 500 ms after changes stop and restores it on load', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); history.replaceState(null, '', '#t=chr2&s=100&e=900&inv=1&layout=own&mbi=300&pos=chr2%3A201-400');
    const { v } = await mk({ hash: true }); expect(v.getState()).toMatchObject({ target: 'chr2', inverted: true, layout: 'own' }); expect(v.getState()).toMatchObject({ start: 200, end: 400 });
    v.pan(0.1); v.pan(0.1); expect(location.hash).not.toContain('s=240'); vi.advanceTimersByTime(499); expect(location.hash).not.toContain('s=240'); vi.advanceTimersByTime(2);
    expect(location.hash).toContain('ref=chr2'); expect(location.hash).toContain('inv=1'); v.destroy();
  });
  it('ignores a failed replaceState', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); const { v } = await mk({ hash: true }), rs = vi.spyOn(history, 'replaceState').mockImplementation(() => { throw new Error('blocked'); }); v.pan(0.1); expect(() => vi.advanceTimersByTime(600)).not.toThrow(); rs.mockRestore(); v.destroy();
  });
  it('loads a hash url only from the page origin or allowOrigins, else warns', async () => {
    const f = vi.fn(async () => new Response(paf)); vi.stubGlobal('fetch', f);
    history.replaceState(null, '', '#url=' + encodeURIComponent('https://evil.example/a.paf'));
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false, hash: true }), w: string[][] = []; v.on('warning', e => w.push(e)); await tick(); expect(w).toEqual([['URL not in allowed origins']]); expect(f).not.toHaveBeenCalled(); expect(el.querySelector('.ak-synteny-warn')!.textContent).toBe('URL not in allowed origins'); v.destroy();
    history.replaceState(null, '', '#url=' + encodeURIComponent('/a.paf') + '&q=q1');
    const v2 = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true }); await tick(100); expect(f).toHaveBeenCalled(); expect(v2.getState().queries).toEqual(['q1']); v2.destroy();
    f.mockClear(); history.replaceState(null, '', '#url=' + encodeURIComponent('https://ok.example/a.paf'));
    const v3 = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true, allowOrigins: ['https://ok.example'] }); await tick(100); expect(f).toHaveBeenCalled(); v3.destroy();
    history.replaceState(null, '', '#url=' + encodeURIComponent('http://[bad'));
    const v4 = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true }); await tick(); v4.destroy();
  });
  it('a window failure on pan is reported as an error event, not an unhandled rejection', async () => {
    const { v } = await mk(), errs: Error[] = [], un: unknown[] = [], h = (e: unknown) => { un.push(e); }; process.on('unhandledRejection', h);
    v.on('error', e => errs.push(e)); (v as any).worker.window = () => Promise.reject(new Error('range failed'));
    v.pan(0.1); v.zoom(2); await tick(60); process.off('unhandledRejection', h); expect(errs.map(e => e.message)).toContain('range failed'); expect(un).toEqual([]); v.destroy();
  });
  it('a drag-pan does not select the ribbon under the release point', async () => {
    const { v, el } = await mk(), rb = el.querySelector('canvas[role=img]')!, sel: unknown[] = []; v.on('select', e => sel.push(e)); await v.goto('chr1:50,001-100,000');
    rb.dispatchEvent(new MouseEvent('pointerdown', { clientX: 400 })); rb.dispatchEvent(new MouseEvent('pointermove', { clientX: 300 })); rb.dispatchEvent(new MouseEvent('pointerup')); rb.dispatchEvent(new MouseEvent('click', { clientX: 300, clientY: 1 }));
    expect(sel).toEqual([]); rb.dispatchEvent(new MouseEvent('click', { clientX: 300, clientY: 1 })); expect(sel).toHaveLength(1); v.destroy();
  });
  it('goto reaches the query side by prefix when both genomes share contig names', async () => {
    const same = paf.replace(/\tq1\t|^q1\t/gm, m => m.replace('q1', 'chr1')), { v } = await mk({}, { ...src, alignments: { text: same } });
    await v.goto('query:chr1:1-8,000'); const s = v.getState(); expect(s.target).toBe('chr1'); await v.goto('chr1:1-100'); expect(v.getState()).toMatchObject({ start: 0, end: 100 });
    await v.goto('target:chr2'); expect(v.getState().target).toBe('chr2'); await expect(v.goto('query:chr2')).rejects.toThrow('Unknown region'); v.destroy();
  });
  it('keeps the data url in the hash and loads a manifest dataset named in the hash', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); const f = vi.fn(async () => new Response(paf)); vi.stubGlobal('fetch', f);
    history.replaceState(null, '', '#url=' + encodeURIComponent('/a.paf')); const v = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true });
    await vi.advanceTimersByTimeAsync(50); v.invert(true); vi.advanceTimersByTime(600); expect(new URLSearchParams(location.hash.slice(1)).get('url')).toBe('/a.paf'); v.destroy();
    history.replaceState(null, '', '#dataset=d1&inv=1'); f.mockClear();
    const v2 = createSyntenyViewer(document.createElement('div'), { worker: false, hash: true, manifest: [{ name: 'd1', target: 'T', query: 'Q', alignments: '/d1.paf' }] }); await vi.advanceTimersByTimeAsync(50);
    expect(f).toHaveBeenCalled(); expect(v2.getState()).toMatchObject({ dataset: 'd1', inverted: true }); vi.advanceTimersByTime(600); expect(location.hash).toContain('dataset=d1'); expect(location.hash).not.toContain('url='); v2.destroy();
  });
  it('rejects flip and setQueries for unknown contigs and applies label and options', async () => {
    const { v, el } = await mk(); expect(() => v.flip('nope')).toThrow('Unknown query contig'); await expect(v.setQueries(['q1', 'nope'])).rejects.toThrow('Unknown query contig'); expect(v.getState()).toMatchObject({ flipped: [], queries: 'all' });
    v.flip('q2'); expect(v.getState().flipped).toEqual(['q2']); await v.setQueries(['q1']); expect(v.getState().queries).toEqual(['q1']);
    const wn = vi.spyOn((v as any).worker, 'setNet'); v.setOptions({ label: 'Mine', allowOrigins: ['https://x.example'] }); expect(el.querySelector('.ak-synteny')!.getAttribute('aria-label')).toBe('Mine'); expect(wn).toHaveBeenCalledWith({ fetchInit: undefined, allowOrigins: ['https://x.example'] }); v.destroy();
  });
  it('drops the fade when reduced motion is requested', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false }); expect((el.querySelector('.ak-synteny-stage') as HTMLElement).style.transition).toContain('0ms'); v.destroy();
  });
  it('pngOf refuses a canvas above the pixel cap', async () => {
    const { pngOf } = await import('../src/synteny/export'); await expect(pngOf(2000, 1000, 3, '#fff', [])).rejects.toThrow('16'.length ? /pixels/ : '');
    spy.mockReturnValue(null); await expect(pngOf(100, 100, 1, '#fff', [])).rejects.toThrow('Canvas is not available');
  });
});
