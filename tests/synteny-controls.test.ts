// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyntenyViewer, type SyntenyViewer } from '../src/synteny/viewer';
import { buildToolbar } from '../src/synteny/controls';
import { ribbonList } from '../src/synteny/renderer';
const row = (q: string, qs: number, qe: number, st: string, t: string, ts: number, te: number, i: number) => [q, 200000, qs, qe, st, t, 200000, ts, te, 70, 80, 60, 'tp:A:P', `cg:Z:${te - ts}M`, `NM:i:${i}`].join('\t');
const paf = [
  ...Array.from({ length: 8 }, (_, i) => row('q1', i * 10000, i * 10000 + 8000, '+', 'chr1', i * 10000, i * 10000 + 8000, 10)),
  row('q2', 100000, 108000, '-', 'chr1', 100000, 108000, 20), row('q3', 5000, 9000, '+', 'chr2', 5000, 9000, 5),
].join('\n') + '\n';
const src = { alignments: { text: paf }, targetName: 'T', queryName: 'Q' };
const fa = { text: '>a\nACGT\n' };
let spy: any, dl: string[];
beforeEach(() => {
  const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true });
  spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any);
  dl = []; (URL as any).createObjectURL = () => 'blob:x'; (URL as any).revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { dl.push(this.download); });
});
afterEach(() => { spy.mockRestore(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const mk = async (o = {}, s: any = src) => { const el = document.createElement('div'); document.body.appendChild(el); const v = createSyntenyViewer(el, { worker: false, ...o }); await v.load(s); await tick(); return { v, el }; };
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const act = (el: HTMLElement, a: string) => el.querySelector(`[data-action="${a}"]`) as any;
const change = (e: any, v: string) => { e.value = v; e.dispatchEvent(new Event('change')); };
const key = (el: HTMLElement, k: string) => el.querySelector('.ak-synteny-main')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const rb = (el: HTMLElement) => el.querySelector('canvas[role=img]') as HTMLCanvasElement;
const mid = (v: any) => { const s = ribbonList(v.view(), 800, v.H)[0]; return { clientX: (s.tx0 + s.tx1) / 2, clientY: (s.y0 + s.y1) / 2 }; };
describe('toolbar', () => {
  it('has every action and is disabled before a load', () => {
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false, label: 'Synthetic data' });
    for (const a of ['dataset', 'target-genome', 'query-genome', 'target', 'query', 'search', 'layout', 'opacity', 'min-id', 'min-len', 'strand', 'invert', 'export', 'zoom-in', 'zoom-out']) expect(act(el, a), a).toBeTruthy();
    expect(act(el, 'zoom-in').disabled).toBe(true); expect(act(el, 'dataset').closest('label').hidden).toBe(true);
    expect(el.querySelector('.ak-synteny-label')!.textContent).toBe('Synthetic data'); v.destroy();
  });
  it('lists genomes, contigs and datasets and mirrors state', async () => {
    const { v, el } = await mk({ manifest: [{ name: 'demo', target: 'T', query: 'Q', alignments: 'x' }] });
    expect([...act(el, 'target-genome').options].map((o: any) => o.value)).toEqual(['T']); expect(act(el, 'target').value).toBe('chr1');
    expect([...el.querySelectorAll('datalist')[0].children].map((o: any) => o.value)).toEqual(['chr1', 'chr2']); expect(act(el, 'dataset').closest('label').hidden).toBe(false);
    expect(act(el, 'zoom-in').disabled).toBe(false); v.destroy();
  });
  it('filters, layout, opacity, strand and invert update the state', async () => {
    const { v, el } = await mk(), ev: any[] = []; v.on('state', e => ev.push(e));
    change(act(el, 'min-id'), '95'); expect(v.getState().minId).toBeCloseTo(0.95); change(act(el, 'min-len'), '5000'); expect(v.getState().minLen).toBe(5000);
    change(act(el, 'strand'), '-1'); expect(v.getState().strand).toBe(-1); change(act(el, 'layout'), 'own'); expect(v.getState().layout).toBe('own'); change(act(el, 'opacity'), 'absolute'); expect(v.getState().opacity).toBe('absolute');
    act(el, 'invert').click(); expect(v.getState().inverted).toBe(true); expect(act(el, 'invert').getAttribute('aria-pressed')).toBe('true'); expect(ev.length).toBeGreaterThan(4);
    change(act(el, 'min-id'), 'x'); expect(v.getState().minId).toBe(0); v.destroy();
  });
  it('zoom buttons change the span', async () => {
    const { v, el } = await mk(); act(el, 'zoom-in').click(); expect(v.getState().end - v.getState().start).toBe(100000); act(el, 'zoom-out').click(); expect(v.getState().end - v.getState().start).toBe(200000); v.destroy();
  });
  it('search, target and query inputs navigate and flag errors', async () => {
    const { v, el } = await mk(); change(act(el, 'search'), 'chr2:1,001-2,000'); await tick(); expect(v.getState()).toMatchObject({ target: 'chr2', start: 1000, end: 2000 });
    change(act(el, 'search'), 'nope'); await tick(); expect(act(el, 'search').getAttribute('aria-invalid')).toBe('true'); expect(act(el, 'search').title).toContain('Unknown'); act(el, 'search').dispatchEvent(new Event('input')); expect(act(el, 'search').hasAttribute('aria-invalid')).toBe(false);
    change(act(el, 'search'), '  '); change(act(el, 'target'), 'chr1'); await tick(); expect(v.getState().target).toBe('chr1'); change(act(el, 'target'), 'zz'); await tick(); expect(act(el, 'target').getAttribute('aria-invalid')).toBe('true');
    change(act(el, 'query'), 'q1, q2'); await tick(); expect(v.getState().queries).toEqual(['q1', 'q2']); change(act(el, 'query'), 'all'); await tick(); expect(v.getState().queries).toBe('all'); change(act(el, 'query'), 'zz'); await tick(); expect(act(el, 'query').getAttribute('aria-invalid')).toBe('true');
    change(act(el, 'target-genome'), 'T'); change(act(el, 'query-genome'), 'Q'); await tick(); expect(v.getState().targetGenome).toBe('T'); v.destroy();
  });
  it('loads a dataset from the manifest select', async () => {
    const { v, el } = await mk({ manifest: [{ name: 'demo', target: 'T', query: 'Q', alignments: { text: paf } as any }] }); change(act(el, 'dataset'), 'demo'); await tick(60); expect(v.getState().dataset).toBe('demo'); v.destroy();
  });
  it('exports with the viewer file names', async () => {
    const { v, el } = await mk(); await v.setState({ start: 0, end: 10000 }); await tick();
    change(act(el, 'export'), 'svg'); expect(dl).toEqual(['synteny_chr1_1-10000.svg']); expect(act(el, 'export').value).toBe('');
    change(act(el, 'export'), 'paf'); await tick(); expect(dl.at(-1)).toBe('synteny_chr1_1-10000.paf');
    vi.spyOn(v, 'exportPng').mockResolvedValue(new Blob(['x'])); change(act(el, 'export'), 'png'); await tick(); expect(dl.at(-1)).toBe('synteny_chr1_1-10000.png');
    vi.spyOn(v, 'exportPaf').mockRejectedValue(new Error('no paf')); change(act(el, 'export'), 'paf'); await tick(); expect(act(el, 'export').title).toBe('no paf');
    vi.spyOn(v, 'exportSvg').mockImplementation(() => { throw new Error('no svg'); }); change(act(el, 'export'), 'svg'); expect(act(el, 'export').title).toBe('no svg'); v.destroy();
  });
  it('escapes the label and tears down', () => {
    const el = document.createElement('div'), v = createSyntenyViewer(el, { worker: false }), t = buildToolbar(v, '<b>x</b>'); expect(t.el.querySelector('b')).toBeNull(); t.destroy(); v.destroy();
  });
});
describe('detail panel and tooltips', () => {
  it('shows spans, identity and source, and disables Open alignment without FASTA', async () => {
    const { v, el } = await mk(), p = el.querySelector('.ak-synteny-detail') as HTMLElement; expect(p.getAttribute('role')).toBe('region'); expect(p.getAttribute('aria-label')).toBe('Alignment details'); expect(p.textContent).toContain('Click a ribbon');
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('click', mid(v)));
    expect(p.textContent).toContain('q1:1-8,000'); expect(p.textContent).toContain('q1:0-8,000'); expect(p.textContent).toContain('chr1:1-8,000'); expect(p.textContent).toContain('CIGAR (M)'); expect(p.textContent).toContain('Mapping quality');
    const o = act(p, 'open-alignment'); expect(o.disabled).toBe(true); expect(o.title).toContain('FASTA'); act(p, 'detail-close').click(); expect(p.textContent).toContain('Click a ribbon'); v.destroy();
  });
  it('enables Open alignment with both FASTA inputs and emits blockclick', async () => {
    const { v, el } = await mk({}, { ...src, targetFasta: fa, queryFasta: fa, targetFai: fa, queryFai: fa }), bc: any[] = []; v.on('blockclick', e => bc.push(e));
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('click', mid(v))); const o = act(el, 'open-alignment'); expect(o.disabled).toBe(false); o.click(); expect(bc).toHaveLength(1); v.destroy();
  });
  it('disables Open alignment and names the .fai indexes when they are missing', async () => {
    const { v, el } = await mk({}, { ...src, targetFasta: fa, queryFasta: fa });
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('click', mid(v))); const o = act(el, 'open-alignment'); expect(o.disabled).toBe(true); expect(o.title).toContain('.fai'); v.destroy();
  });
  it('explains a missing CIGAR', async () => {
    const { v, el } = await mk({}, { ...src, alignments: { text: paf.replace(/cg:Z:\d+M\t/g, '') }, targetFasta: fa, queryFasta: fa });
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('click', mid(v))); expect(act(el, 'open-alignment').title).toContain('CIGAR'); v.destroy();
  });
  it('marks estimated identity', async () => {
    const { v, el } = await mk({}, { ...src, alignments: { text: paf.replace(/cg:Z:\d+M\t/g, '').replace(/\tNM:i:\d+/g, '') } });
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('click', mid(v))); expect(el.querySelector('.ak-synteny-detail')!.textContent).toContain('(estimate)'); v.destroy();
  });
  it('shows a ribbon tooltip and hides it on leave', async () => {
    const { v, el } = await mk(), tip = el.querySelector('.ak-synteny-tip') as HTMLElement; expect(tip.hidden).toBe(true);
    await v.setState({ start: 0, end: 10000 }); await tick(); rb(el).dispatchEvent(new MouseEvent('pointermove', mid(v))); expect(tip.hidden).toBe(false); expect(tip.textContent).toContain('q1:1-8,000'); expect(tip.textContent).toContain('8,000 bp'); expect(tip.textContent).toMatch(/\d+\.\d+%/);
    rb(el).dispatchEvent(new MouseEvent('pointerleave')); expect(tip.hidden).toBe(true); v.destroy();
  });
  it('shows a BED tooltip with name, coordinates, strand and score', async () => {
    const { v, el } = await mk({}, { ...src, targetBed: [{ text: 'chr1\t1000\t9000\tgeneA\t500\t+\n' }], queryBed: [{ text: 'q1\t0\t8000\tfeatQ\t7\t-\n' }] }), tip = el.querySelector('.ak-synteny-tip') as HTMLElement;
    await v.setState({ start: 0, end: 10000 }); await tick(); (v as any).draw(); const h = (v as any).H, y = h - (20 + 14) - 6 + 6 + 14 + 2 + 3;
    rb(el).dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: y })); expect(tip.textContent).toBe('geneA chr1:1,001-9,000 strand + score 500');
    const r0 = (v as any).rows[0], qy = r0.y + 2; rb(el).dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: qy })); expect(tip.textContent).toContain('featQ q1:1-8,000 strand - score 7');
    rb(el).dispatchEvent(new MouseEvent('pointermove', { clientX: 400, clientY: 15 })); expect(tip.hidden).toBe(true); v.destroy();
  });
  it('copies the region on readout click and with c', async () => {
    const w = vi.fn().mockResolvedValue(undefined); vi.stubGlobal('navigator', { clipboard: { writeText: w } });
    const { v, el } = await mk(); await v.setState({ start: 999, end: 2000 }); (el.querySelector('.ak-synteny-readout') as HTMLElement).click(); expect(w).toHaveBeenCalledWith('chr1:1000-2000'); key(el, 'c'); expect(w).toHaveBeenCalledTimes(2); await tick();
    expect(el.querySelector('.ak-live')!.textContent).toBe('Copied chr1:1000-2000');
    w.mockRejectedValue(new Error('x')); key(el, 'c'); await tick(); expect(el.querySelector('.ak-live')!.textContent).toBe('Copy failed');
    vi.stubGlobal('navigator', {}); key(el, 'c'); expect(el.querySelector('.ak-live')!.textContent).toContain('Region'); v.destroy();
  });
});
describe('keyboard', () => {
  it('zooms, pans, resets and escapes', async () => {
    const { v, el } = await mk(), span = () => v.getState().end - v.getState().start;
    key(el, '+'); expect(span()).toBe(100000); key(el, '-'); expect(span()).toBe(200000); key(el, '='); key(el, '_'); expect(span()).toBe(200000);
    key(el, '+'); key(el, 'ArrowRight'); expect(v.getState().start).toBe(60000); key(el, 'ArrowLeft'); expect(v.getState().start).toBe(50000); key(el, 'Home'); expect(v.getState()).toMatchObject({ start: 0, end: 200000 });
    const ev = new KeyboardEvent('keydown', { key: '+', ctrlKey: true, bubbles: true, cancelable: true }); el.querySelector('.ak-synteny-main')!.dispatchEvent(ev); expect(ev.defaultPrevented).toBe(false); key(el, 'q'); expect(span()).toBe(200000); v.destroy();
  });
  it('Enter selects the first ribbon, f flips its query, Escape clears', async () => {
    const { v, el } = await mk(), sel: any[] = []; v.on('select', e => sel.push(e)); await v.setState({ start: 0, end: 10000 }); await tick();
    key(el, 'Enter'); expect(sel.at(-1)).toMatchObject({ query: 'q1' }); expect(el.querySelector('.ak-synteny-detail')!.textContent).toContain('q1:1-');
    key(el, 'f'); expect(v.getState().flipped).toEqual(['q1']); key(el, 'F'); expect(v.getState().flipped).toEqual([]); key(el, 'Escape'); expect(sel.at(-1)).toBeNull(); key(el, 'f'); expect(v.getState().flipped).toEqual(['q1']);
    key(el, 'Enter'); key(el, 'Enter'); v.destroy();
  });
  it('slash focuses the search box; keys do nothing before a load', () => {
    const el = document.createElement('div'); document.body.appendChild(el); const v = createSyntenyViewer(el, { worker: false }); key(el, '+'); key(el, '/'); expect(document.activeElement).not.toBe(act(el, 'search')); v.destroy();
  });
  it('slash focuses the search box after a load', async () => {
    const { v, el } = await mk(); key(el, '/'); expect(document.activeElement).toBe(act(el, 'search')); v.destroy();
  });
  it('reports hidden record counts in the readout', async () => {
    const { v, el } = await mk(); v.setFilters({ minId: 0.999 }); (v as any).draw(); expect(el.querySelector('.ak-synteny-readout')!.textContent).toMatch(/hidden by filters/); v.destroy();
  });
});
