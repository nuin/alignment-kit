import { byteSource, type GenomeInput, type Net } from '../genome/source';
import { isGzip } from '../genome/bgzf';
import { SyntenyWorker } from './worker-client';
import type { OpenResult, SyntenySources, Win } from './load';
import type { PairSummary, Records } from './model';
import { fitFor, PER_PX, type LodLevel } from './lod';
import { RibbonRenderer, ribbonList, visibleRibbons, queryBandsH, targetTrackH, type RibbonView } from './renderer';
import { DotPlotRenderer, type DotView } from './dotplot';
import { queryRows, bandHeight, dotOrder, queryX, targetX, type QueryRow, type RowIn } from './layout';
import { parseBed9, matchContig, type BedFeature } from './bed';
import { ESTIMATE } from './types';
import { defaultState, parseRegion, type SyntenyDataset, type SyntenyState, type SyntenyViewerOptions } from './state';
import { readHash, writeHash, type HashState } from './hash';
import { pafOf, pngOf, svgOf, svgName } from './export';
import { chrome } from '../genome/colors';
import { ThemedSelects } from '../selects';
import { buildToolbar } from './controls';
import { emptyDetail, fillDetail, ribbonTip, featureTip } from './detail';
export type { SyntenyState, SyntenyViewerOptions };
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export type SyntenyLoad = SyntenySources & { targetBed?: GenomeInput[]; queryBed?: GenomeInput[]; targetFasta?: GenomeInput; queryFasta?: GenomeInput };
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface SyntenyRecord { line: number; target: string; tStart: number; tEnd: number; query: string; qStart: number; qEnd: number; strand: 1 | -1; identity: number; source: number; mapq: number; tp: number; estimate: boolean }
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface SyntenyEvents { load: OpenResult; regionchange: { target: string; start: number; end: number }; select: SyntenyRecord | null; blockclick: SyntenyRecord; warning: string[]; state: SyntenyState; error: Error }
type Ev = keyof SyntenyEvents;
const MM = 28, STRIP = 56, RIB = 160, ROWS_MAX = 160, MAX_ROWS = 30, DOT = 260, WIN_MAX = 20000;
const abort = (e: unknown) => (e as Error)?.name === 'AbortError';
const raf = (f: () => void): number => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(f, 16) as unknown as number);
const caf = (h: number) => typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(h) : clearTimeout(h);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
async function readText(i: GenomeInput, net: Net): Promise<string> {
  let b = await byteSource(i, net.fetchInit, { origin: net.pageOrigin, allow: net.allowOrigins }).all();
  if (isGzip(b)) b = new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return new TextDecoder().decode(b);
}
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export class SyntenyViewer {
  readonly element: HTMLElement;
  private root = document.createElement('div'); private stage = document.createElement('div'); private readout = document.createElement('div'); private warnBox = document.createElement('div'); private live = document.createElement('div'); private main = document.createElement('div'); private detailEl = document.createElement('div'); private tip = document.createElement('div');
  private tb!: ReturnType<typeof buildToolbar>; private menus!: ThemedSelects;
  private cv = { mm: document.createElement('canvas'), rb: document.createElement('canvas'), tk: document.createElement('canvas'), st: document.createElement('canvas'), dp: document.createElement('canvas') };
  private opts: SyntenyViewerOptions & { palette: 'default' | 'colorblind'; idFloor: number; theme: 'light' | 'dark' | 'auto' };
  private worker: SyntenyWorker; private rr = new RibbonRenderer(); private dr = new DotPlotRenderer();
  private st: SyntenyState; private info: OpenResult | null = null; private summary: PairSummary | null = null; private win: Win | null = null; private rows: QueryRow[] = []; private hiddenRows = 0; private H = MM + RIB + 40; private lw = 0; private lf = 0; private memo: Record<string, unknown[]> = {};
  private bed: { t: BedFeature[][]; q: BedFeature[][] } = { t: [], q: [] }; private src: SyntenyLoad | null = null; private dot: { key: string; sum: PairSummary } | null = null;
  private hover = -1; private hoverQ = ''; private selLine = -1; private frame = 0; private disposed = false; private rev = 0; private wrev = 0; private warnings: string[] = []; private pending: HashState | null = null; private hashUrl = ''; private hashTimer?: ReturnType<typeof setTimeout>;
  private ro?: ResizeObserver; private listeners = new Map<Ev, Set<(e: any) => void>>(); private off: (() => void)[] = [];
  constructor(element: HTMLElement, options: SyntenyViewerOptions = {}) {
    this.element = element; this.opts = { palette: 'default', idFloor: 0.9, theme: 'auto', ...options }; this.st = defaultState(options);
    this.worker = new SyntenyWorker(options.workerUrl, options.worker !== false, { fetchInit: options.fetchInit, allowOrigins: options.allowOrigins });
    const r = this.root; r.className = 'ak-viewer ak-synteny'; r.dataset.theme = this.opts.theme; r.dataset.palette = this.opts.palette; r.setAttribute('role', 'region'); r.setAttribute('aria-label', options.label ?? 'Synteny view');
    this.stage.className = 'ak-synteny-stage'; this.stage.style.cssText = `position:relative;transition:opacity ${typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750}ms;opacity:0`;
    this.cv.tk.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'; this.cv.rb.style.cssText = 'display:block;touch-action:none;cursor:grab';
    this.cv.rb.setAttribute('role', 'img'); this.cv.rb.setAttribute('aria-label', 'Synteny ribbons between the target and query contigs');
    for (const k of ['mm', 'tk', 'st', 'dp'] as const) this.cv[k].setAttribute('aria-hidden', 'true');
    this.stage.append(this.cv.rb, this.cv.tk); this.cv.mm.style.display = this.cv.st.style.display = this.cv.dp.style.display = 'block';
    this.readout.className = 'ak-synteny-readout'; this.readout.setAttribute('role', 'status'); this.warnBox.className = 'ak-synteny-warn'; this.warnBox.hidden = true; this.live.className = 'ak-live ak-sr-only'; this.live.setAttribute('aria-live', 'polite');
    this.main.className = 'ak-synteny-main'; this.main.tabIndex = 0; this.main.setAttribute('role', 'group'); this.main.setAttribute('aria-label', 'Synteny ribbons. Plus and minus zoom, arrow keys pan, Home shows the whole contig, Enter opens details, F flips a query, C copies the region, slash searches, Escape closes details.');
    this.tip.className = 'ak-synteny-tip'; this.tip.setAttribute('role', 'tooltip'); this.tip.hidden = true; this.detailEl.className = 'ak-synteny-detail'; this.detailEl.setAttribute('role', 'region'); this.detailEl.setAttribute('aria-label', 'Alignment details'); emptyDetail(this.detailEl);
    this.readout.title = 'Click to copy the region'; this.readout.setAttribute('aria-live', 'polite');
    this.tb = buildToolbar(this, options.label, () => this.menus?.sync()); this.tb.el.classList.add('ak-synteny-bar');
    this.main.append(this.cv.mm, this.stage, this.cv.st, this.readout, this.warnBox, this.cv.dp, this.live, this.tip); r.append(this.tb.el, this.main, this.detailEl); element.appendChild(r); this.menus = new ThemedSelects(r); this.tb.sync();
    this.on('state', () => this.tb.sync()); this.on('load', () => this.tb.sync());
    if (typeof matchMedia === 'function') { const mq = matchMedia('(prefers-color-scheme: dark)'), ch = () => this.schedule(); mq.addEventListener?.('change', ch); this.off.push(() => mq.removeEventListener?.('change', ch)); }
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(() => this.schedule()); this.ro.observe(this.main); }
    this.pointers();
    if (options.hash && typeof location !== 'undefined') this.fromHash();
  }
  on<K extends Ev>(type: K, fn: (e: SyntenyEvents[K]) => void): () => void { let s = this.listeners.get(type); if (!s) { s = new Set(); this.listeners.set(type, s); } s.add(fn); return () => { s!.delete(fn); }; }
  private emit<K extends Ev>(type: K, e: SyntenyEvents[K]) { for (const f of [...(this.listeners.get(type) || [])]) try { f(e); } catch { /* a listener must not break the viewer */ } }
  /** The host's --ak-syn-fwd and --ak-syn-rev values, if any. */
  private strandColors(): { fwd?: string; rev?: string } { if (typeof getComputedStyle !== 'function') return {}; const c = getComputedStyle(this.root), g = (k: string) => c.getPropertyValue(k).trim() || undefined; return { fwd: g('--ak-syn-fwd'), rev: g('--ak-syn-rev') }; }
  private get dark() { const t = this.opts.theme; return t === 'dark' || (t === 'auto' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches); }
  private get vw() { return this.main.clientWidth || 800; }
  getInfo(): OpenResult | null { return this.info; }
  /** Contig names of the chosen genome for the contig lists: target contigs in natural order, query contigs by aligned bases against the chosen target genome, descending. */
  contigNames(side: 't' | 'q'): string[] {
    const i = this.info; if (!i) return []; const tb = side === 't' ? i.target : i.query, g = side === 't' ? this.st.targetGenome : this.st.queryGenome, ix = tb.name.map((_, k) => k).filter(k => tb.genome[k] === g);
    if (side === 't') return ix.map(k => tb.name[k]).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const bases = new Map<number, number>(); for (const [k, c] of this.summary?.cells ?? []) { const [t, q] = k.split(':').map(Number); if (i.target.genome[t] === this.st.targetGenome) bases.set(q, (bases.get(q) ?? 0) + c.bases); }
    return ix.sort((a, b) => (bases.get(b) ?? 0) - (bases.get(a) ?? 0) || a - b).map(k => tb.name[k]);
  }
  getManifest(): SyntenyDataset[] { return this.opts.manifest ?? []; }
  private net(): Net { return { fetchInit: this.opts.fetchInit, allowOrigins: this.opts.allowOrigins, pageOrigin: typeof location !== 'undefined' ? location.origin : undefined }; }
  private warn(m: string) { if (!this.warnings.includes(m)) { this.warnings.push(m); this.warnBox.hidden = false; this.warnBox.textContent = this.warnings.join(' | '); this.emit('warning', [m]); } }
  private fromHash() {
    const h = readHash(location.hash); this.pending = h;
    if (h.maxBedItems) this.opts.maxBedItems = h.maxBedItems;
    if (h.layout) this.st.layout = h.layout; if (h.opacity) this.st.opacity = h.opacity;
    if (h.url) {
      let ok = false; try { const o = new URL(h.url, location.href).origin; ok = o === location.origin || !!this.opts.allowOrigins?.some(a => { try { return new URL(a).origin === o; } catch { return a === o; } }); } catch { /* not a URL */ }
      if (ok) queueMicrotask(() => { this.hashUrl = h.url as string; this.load({ alignments: { url: h.url as string } }).catch(() => {}); });
      else queueMicrotask(() => this.warn('URL not in allowed origins'));
    } else if (h.dataset && this.opts.manifest?.some(d => d.name === h.dataset)) queueMicrotask(() => { this.loadDataset(h.dataset as string).catch(() => {}); });
  }
  private tIdx(): number { const i = this.info; if (!i) return -1; for (let k = 0; k < i.target.name.length; k++) if (i.target.genome[k] === this.st.targetGenome && i.target.name[k] === this.st.target) return k; return -1; }
  private find(side: 't' | 'q', name: string): number {
    const i = this.info; if (!i) return -1; const tb = side === 't' ? i.target : i.query, g = side === 't' ? this.st.targetGenome : this.st.queryGenome;
    const idx = tb.name.map((_, k) => k).filter(k => tb.genome[k] === g), names = idx.map(k => tb.name[k]), m = matchContig(name, names);
    return m < 0 ? -1 : idx[m];
  }
  private bestTarget(tg: string): number {
    const i = this.info as OpenResult, bases = new Map<number, number>();
    for (const [k, c] of (this.summary as PairSummary).cells) { const t = +k.split(':')[0]; if (i.target.genome[t] === tg) bases.set(t, (bases.get(t) ?? 0) + c.bases); }
    let best = -1, b = -1; for (let k = 0; k < i.target.name.length; k++) if (i.target.genome[k] === tg) { const v = bases.get(k) ?? 0; if (v > b || (v === b && i.target.len[k] > i.target.len[best])) { best = k; b = v; } }
    return best;
  }
  /** Opens an alignment and shows the contig of the first genome pair with the most aligned bases. */
  async load(s: SyntenyLoad): Promise<void> {
    if (this.hashUrl && (s.alignments as { url?: string })?.url !== this.hashUrl) this.hashUrl = '';
    const rev = ++this.rev; this.wrev++; this.warnings = []; this.warnBox.hidden = true; this.warnBox.textContent = '';
    try {
      const res = await this.worker.open({ alignments: s.alignments, targetFai: s.targetFai, queryFai: s.queryFai, targetName: s.targetName, queryName: s.queryName });
      const sum = await this.worker.summary(), net = this.net(), bt = await Promise.all((s.targetBed ?? []).map(async i => parseBed9(await readText(i, net), this.warnings))), bq = await Promise.all((s.queryBed ?? []).map(async i => parseBed9(await readText(i, net), this.warnings)));
      if (rev !== this.rev || this.disposed) return;
      this.info = res; this.summary = sum; this.bed = { t: bt, q: bq }; this.src = s; this.win = null; this.rows = []; this.dot = null; this.hover = -1; this.selLine = -1;
      const p = res.pairs[0], st = this.st; st.targetGenome = p?.tGenome ?? res.target.genome[0] ?? ''; st.queryGenome = p?.qGenome ?? res.query.genome[0] ?? ''; st.queries = 'all'; st.flipped = []; st.inverted = false; st.dataset = st.dataset && this.opts.manifest?.some(d => d.name === st.dataset) ? st.dataset : null;
      const tc = this.bestTarget(st.targetGenome); st.target = tc >= 0 ? res.target.name[tc] : ''; st.start = 0; st.end = tc >= 0 ? res.target.len[tc] : 0;
      const pend = this.pending; this.pending = null; if (pend) this.merge(pend);
      for (const w of [...res.warnings, ...this.warnings.splice(0)]) this.warn(w);
      this.stage.style.opacity = '0'; await this.refresh(); this.emit('load', res); this.emit('state', this.getState()); this.hashSoon();
      if (pend?.pos) await this.goto(pend.pos).catch((e: Error) => this.warn(e.message));
      raf(() => { this.stage.style.opacity = '1'; });
    } catch (e) { if (abort(e)) return; this.emit('error', e as Error); throw e; }
  }
  async loadDataset(name: string): Promise<void> {
    const d = this.opts.manifest?.find(x => x.name === name); if (!d) throw new Error(`Unknown dataset "${name}".`);
    this.st.dataset = name; this.hashUrl = '';
    await this.load({ alignments: d.alignments, targetFai: d.targetFai, queryFai: d.queryFai, targetName: d.target, queryName: d.query, targetBed: d.targetBed, queryBed: d.queryBed, targetFasta: d.targetFasta, queryFasta: d.queryFasta });
  }
  getState(): SyntenyState { const s = this.st; return { ...s, queries: s.queries === 'all' ? 'all' : [...s.queries], flipped: [...s.flipped] }; }
  private merge(h: Partial<SyntenyState>) {
    const s = this.st, i = this.info; if (!i) return;
    if (h.targetGenome !== undefined && i.target.genome.includes(h.targetGenome)) s.targetGenome = h.targetGenome;
    if (h.queryGenome !== undefined && i.query.genome.includes(h.queryGenome)) s.queryGenome = h.queryGenome;
    if (h.target !== undefined || h.targetGenome !== undefined) { const t = h.target ?? s.target, k = this.find('t', t); if (k >= 0) { s.target = i.target.name[k]; s.start = 0; s.end = i.target.len[k]; } else { const b = this.bestTarget(s.targetGenome); if (b >= 0) { s.target = i.target.name[b]; s.start = 0; s.end = i.target.len[b]; } } }
    if (h.queries !== undefined) s.queries = h.queries === 'all' ? 'all' : [...h.queries];
    if (h.flipped !== undefined) s.flipped = [...h.flipped]; if (h.inverted !== undefined) s.inverted = !!h.inverted;
    if (h.layout) s.layout = h.layout; if (h.opacity) s.opacity = h.opacity;
    if (h.minId !== undefined) s.minId = clamp(+h.minId || 0, 0, 1); if (h.minLen !== undefined) s.minLen = Math.max(0, +h.minLen || 0); if (h.strand !== undefined) s.strand = h.strand === 1 ? 1 : h.strand === -1 ? -1 : 0;
    const len = i.target.len[this.tIdx()] ?? 0;
    if (h.start !== undefined || h.end !== undefined) { const a = clamp(Math.round(h.start ?? s.start), 0, len), b = clamp(Math.round(h.end ?? s.end), 0, len); if (b - a >= 1) { s.start = a; s.end = b; } }
  }
  /** Applies any subset of the state; the returned promise settles when the window data for the new view has arrived. */
  async setState(p: Partial<SyntenyState>): Promise<void> {
    if (!this.info) return; const before = `${this.st.target}:${this.st.start}-${this.st.end}`;
    if (p.dataset !== undefined) this.st.dataset = p.dataset;
    this.merge(p); this.afterChange(before); this.layoutRows(); await this.refresh();
  }
  private afterChange(before: string) {
    const s = this.st; this.hover = -1; this.schedule(); this.emit('state', this.getState()); this.hashSoon();
    if (before !== `${s.target}:${s.start}-${s.end}`) this.emit('regionchange', { target: s.target, start: s.start, end: s.end });
  }
  private setRange(start: number, end: number, wait = false): Promise<void> {
    const before = `${this.st.target}:${this.st.start}-${this.st.end}`; this.st.start = start; this.st.end = end; this.layoutRows(); this.afterChange(before);
    const p = this.refresh(); if (wait) return p; p.catch(() => {}); return Promise.resolve();
  }
  private tLen(): number { return this.info?.target.len[this.tIdx()] ?? 0; }
  zoom(factor: number, at = 0.5): void {
    const len = this.tLen(); if (!len || !(factor > 0)) return;
    const { start, end } = this.st, span = end - start, ns = clamp(span / factor, Math.min(len, this.vw), len), s = clamp(start + span * at - ns * at, 0, len - ns);
    this.setRange(s, s + ns);
  }
  pan(fraction: number): void {
    const len = this.tLen(); if (!len) return; const { start, end } = this.st, span = end - start, s = clamp(start + fraction * span, 0, len - span);
    this.setRange(s, s + span);
  }
  async setTarget(contig: string): Promise<void> {
    const k = this.find('t', contig); if (k < 0) throw new Error(`Unknown target contig "${contig}".`);
    const before = `${this.st.target}:${this.st.start}-${this.st.end}`; this.st.target = (this.info as OpenResult).target.name[k]; this.st.start = 0; this.st.end = (this.info as OpenResult).target.len[k]; this.win = null; this.rows = []; this.afterChange(before); await this.refresh();
  }
  async setQueries(q: string[] | 'all'): Promise<void> { if (q !== 'all') for (const n of q) if (this.find('q', n) < 0) throw new Error(`Unknown query contig "${n}".`); this.st.queries = q === 'all' ? 'all' : [...q]; this.layoutRows(); this.afterChange(`${this.st.target}:${this.st.start}-${this.st.end}`); this.schedule(); }
  flip(query: string): void { if (this.find('q', query) < 0) throw new Error(`Unknown query contig "${query}".`); const f = this.st.flipped, k = f.indexOf(query); if (k >= 0) f.splice(k, 1); else f.push(query); this.layoutRows(); this.afterChange(this.regionKey()); }
  invert(on?: boolean): void { this.st.inverted = on ?? !this.st.inverted; this.layoutRows(); this.afterChange(this.regionKey()); }
  private regionKey() { return `${this.st.target}:${this.st.start}-${this.st.end}`; }
  setFilters(f: { minId?: number; minLen?: number; strand?: 0 | 1 | -1 }): void {
    if (f.minId !== undefined) this.st.minId = clamp(+f.minId || 0, 0, 1); if (f.minLen !== undefined) this.st.minLen = Math.max(0, +f.minLen || 0); if (f.strand !== undefined) this.st.strand = f.strand === 1 ? 1 : f.strand === -1 ? -1 : 0;
    this.afterChange(this.regionKey());
  }
  setOptions(o: Partial<SyntenyViewerOptions>): void {
    const { worker: _w, workerUrl: _u, ...rest } = o; Object.assign(this.opts, rest);
    if (o.layout) { this.st.layout = o.layout; this.layoutRows(); } if (o.opacity) this.st.opacity = o.opacity;
    if (o.theme) this.root.dataset.theme = o.theme; const redo = o.detail !== undefined || o.ribbonsPerPx !== undefined;
    if (o.palette) this.root.dataset.palette = o.palette;
    if (o.label !== undefined) this.root.setAttribute('aria-label', o.label || 'Synteny view');
    if ('fetchInit' in o || 'allowOrigins' in o) this.worker.setNet({ fetchInit: this.opts.fetchInit, allowOrigins: this.opts.allowOrigins });
    this.afterChange(this.regionKey()); if (redo) void this.refresh().catch(() => {});
  }
  /** `chr:start-end` (1-based, commas allowed), a contig name, or a BED feature name, on either side; a name on both sides is read as the target unless prefixed `query:` (or `target:`). A query region moves the target to the aligned region. */
  async goto(region: string): Promise<void> {
    const pre = /^(target|query):(?=.)/.exec(region.trim()), r = parseRegion(pre ? region.trim().slice(pre[0].length) : region), i = this.info; if (!r) throw new Error(`Cannot read region "${region}".`); if (!i) throw new Error('No alignment is open.');
    let side: 't' | 'q' = pre?.[1] === 'query' ? 'q' : 't', k = this.find(side, r.name), s = r.start, e = r.end;
    if (k < 0 && !pre) { k = this.find('q', r.name); side = 'q'; }
    if (k < 0) {
      const low = r.name.toLowerCase(); for (const [sd, beds] of [['t', this.bed.t], ['q', this.bed.q]] as const) for (const fs of beds) { const f = fs.find(x => x.name.toLowerCase() === low); if (f && k < 0) { const c = this.find(sd, f.contig); if (c >= 0) { k = c; side = sd; s = f.start; e = f.end; } } }
    }
    if (k < 0) throw new Error(`Unknown region "${region}".`);
    const tb = side === 't' ? i.target : i.query, len = tb.len[k]; s = clamp(s ?? 0, 0, len); e = clamp(e ?? len, 0, len); if (!(e > s)) { s = 0; e = len; }
    if (side === 't') { const before = this.regionKey(); this.st.target = i.target.name[k]; this.st.start = s; this.st.end = e; if (this.st.target !== before.split(':')[0]) this.win = null; this.layoutRows(); this.afterChange(before); await this.refresh(); return; }
    const w = await this.worker.window('q', k, s, e, WIN_MAX), rec = w.rec, bases = new Map<number, { b: number; lo: number; hi: number }>();
    if (rec) for (let n = 0; n < rec.n; n++) {
      const t = rec.tc[n]; if (i.target.genome[t] !== this.st.targetGenome) continue;
      const ql = rec.qe[n] - rec.qs[n], span = rec.te[n] - rec.ts[n], a = (Math.max(rec.qs[n], s) - rec.qs[n]) / ql, c = (Math.min(rec.qe[n], e) - rec.qs[n]) / ql, fwd = rec.strand[n] >= 0;
      if (!(c > a)) continue; const lo = fwd ? rec.ts[n] + a * span : rec.te[n] - c * span, hi = fwd ? rec.ts[n] + c * span : rec.te[n] - a * span, x = bases.get(t) ?? { b: 0, lo: Infinity, hi: -Infinity };
      x.b += hi - lo; x.lo = Math.min(x.lo, lo); x.hi = Math.max(x.hi, hi); bases.set(t, x);
    }
    const best = [...bases].sort((x, y) => y[1].b - x[1].b || x[0] - y[0])[0];
    if (!best) throw new Error(`No alignment covers ${r.name}:${fmt(s + 1)}-${fmt(e)}.`);
    const before = this.regionKey(); this.st.target = i.target.name[best[0]]; this.st.start = Math.floor(best[1].lo); this.st.end = Math.max(this.st.start + 1, Math.ceil(best[1].hi)); this.win = null; this.layoutRows(); this.afterChange(before); await this.refresh();
  }
  private async refresh(): Promise<void> {
    if (!this.info || this.disposed) return; const rev = ++this.wrev, tc = this.tIdx();
    if (tc < 0) { this.win = null; this.rows = []; this.schedule(); return; }
    try {
      const fit = this.fit(), w = await this.worker.window('t', tc, this.st.start, this.st.end, WIN_MAX, true, fit); this.lf = fit; if (rev !== this.wrev || this.disposed) return;
      this.win = w; this.layoutRows(); this.schedule();
    } catch (e) { if (!abort(e)) { this.emit('error', e as Error); throw e; } }
  }
  /** Entries drawn before the view switches to a detail level: `ribbonsPerPx` per pixel of track width, at most 20,000; `detail: 'full'` keeps 20,000. */
  private fit(): number { const o = this.opts; return o.detail === 'full' ? WIN_MAX : fitFor(this.vw, WIN_MAX, (o.ribbonsPerPx ?? 0) > 0 ? o.ribbonsPerPx! : PER_PX); }
  private selIdx(): number { const r = this.win?.rec; if (!r || this.selLine < 0) return -1; for (let i = 0; i < r.n; i++) if (r.line[i] === this.selLine) return i; return -1; }
  private layoutRows() {
    const i = this.info, w = this.win, tc = this.tIdx(); this.lw = this.vw;
    if (!i || !w || tc < 0) { this.rows = []; this.hiddenRows = 0; return; }
    const d = (w.level ?? w.rec) as Records | LodLevel | null, hit = new Map<number, number>();
    if (d) for (let n = 0; n < d.n; n++) if (d.tc[n] === tc && i.query.genome[d.qc[n]] === this.st.queryGenome) hit.set(d.qc[n], (hit.get(d.qc[n]) ?? 0) + d.te[n] - d.ts[n]);
    let c = [...hit].sort((a, b) => i.query.len[b[0]] - i.query.len[a[0]] || b[1] - a[1] || a[0] - b[0]).map(x => x[0]); this.hiddenRows = 0;
    if (this.st.queries === 'all') { if (c.length > MAX_ROWS) { this.hiddenRows = c.length - MAX_ROWS; c = c.slice(0, MAX_ROWS); } } else { const want = new Set(this.st.queries); c = c.filter(k => want.has(i.query.name[k])); }
    const flipped = new Set(this.st.flipped), rin: RowIn[] = c.map(k => ({ contig: k, flipped: this.st.inverted !== flipped.has(i.query.name[k]), len: i.query.len[k] })), rowH = 22 + queryBandsH({ queryBed: this.bed.q }), rh = bandHeight(rin.length, rowH, ROWS_MAX);
    this.rows = queryRows({ contig: tc, start: this.st.start, end: this.st.end }, rin, w.level ? { level: w.level } : { rec: w.rec ?? undefined }, this.st.layout, this.lw, 0, rh);
    this.H = rh + RIB + targetTrackH({ targetBed: this.bed.t });
  }
  private view(): RibbonView {
    const i = this.info as OpenResult, w = this.win, s = this.st;
    return { target: i.target, query: i.query, win: { contig: this.tIdx(), start: s.start, end: s.end }, rows: this.rows, rec: w?.rec ?? null, level: w?.level ?? null, opacity: s.opacity, palette: this.opts.palette, minId: s.minId, minLen: s.minLen, strand: s.strand, idFloor: this.opts.idFloor, hover: this.hover, selected: this.selIdx(), dark: this.dark, targetBed: this.bed.t, queryBed: this.bed.q, maxBed: this.opts.maxBedItems, colors: this.strandColors(), qaxis: s.layout === 'own', batchAbove: this.opts.batchAbove };
  }
  private dotSummary(): PairSummary {
    const i = this.info as OpenResult, s = this.summary as PairSummary, key = `${this.st.targetGenome}\t${this.st.queryGenome}`; if (this.dot?.key === key) return this.dot.sum;
    const ok = (t: number, q: number) => i.target.genome[t] === this.st.targetGenome && i.query.genome[q] === this.st.queryGenome, cells = new Map([...s.cells].filter(([k]) => { const [t, q] = k.split(':').map(Number); return ok(t, q); }));
    const sum: PairSummary = { cells, ...(s.grid ? { grid: { tb: s.grid.tb, qb: s.grid.qb, cells: new Map([...s.grid.cells].filter(([k]) => { const [t, , q] = k.split(':').map(Number); return ok(t, q); })) } } : {}) };
    this.dot = { key, sum }; return sum;
  }
  private dotView(): DotView {
    const i = this.info as OpenResult, sum = this.dotSummary(), o = dotOrder(sum, i.target, i.query), r0 = this.rows[0];
    o.t = o.t.filter(k => i.target.genome[k] === this.st.targetGenome); o.q = o.q.filter(k => i.query.genome[k] === this.st.queryGenome);
    return { target: i.target, query: i.query, order: o, level: null, summary: sum, brush: r0 ? { tc: this.tIdx(), start: this.st.start, end: this.st.end, qc: r0.contig } : null, dark: this.dark, palette: this.opts.palette, colors: this.strandColors() };
  }
  /** True when the inputs of a canvas differ from its last drawing; the minimap, strip and dot plot skip redraws that would repaint the same pixels. */
  private fresh(k: string, ...v: unknown[]): boolean { const o = this.memo[k]; if (o && v.every((x, i) => x === o[i])) return false; this.memo[k] = v; return true; }
  private schedule() { if (this.disposed || this.frame) return; this.frame = raf(() => { this.frame = 0; this.draw(); }); }
  private draw() {
    if (this.disposed || !this.info) return; if (this.vw !== this.lw) { this.layoutRows(); if (this.info && this.fit() !== this.lf) void this.refresh().catch(() => {}); }
    const w = this.vw, v = this.view(), dw = Math.min(w, 360);
    const s = this.st, pal = this.opts.palette + JSON.stringify(v.colors ?? null) + this.dark, r0 = this.rows[0];
    if (this.fresh('mm', w, this.info, s.target, this.win, s.start, s.end, pal)) this.rr.minimap(this.cv.mm, v, w, MM);
    this.rr.ribbons(this.cv.rb, v, w, this.H); this.rr.tracks(this.cv.tk, v, w, this.H);
    if (this.fresh('st', w, this.info, s.target, this.win, this.rows, s.start, s.end, s.minId, s.minLen, s.strand, this.opts.idFloor, pal)) this.rr.idStrip(this.cv.st, v, w, STRIP);
    if (this.fresh('dp', dw, this.info, this.dotSummary(), this.tIdx(), s.start, s.end, r0?.contig, pal)) this.dr.draw(this.cv.dp, this.dotView(), dw, DOT);
    this.stage.style.height = this.H + 'px';
    const p = [`${s.target}:${fmt(s.start + 1)}-${fmt(s.end)} (${fmt(s.end - s.start)} bp)`], l = this.win?.level;
    p.push(l ? `${fmt(this.rr.stats.records)} records in ${fmt(this.rr.stats.drawn)} bins; zoom in for detail` : `${this.rr.stats.drawn} ribbons`);
    if (this.rr.stats.hiddenRecords) p.push(`${fmt(this.rr.stats.hiddenRecords)} records hidden by filters`);
    if (this.win?.hidden) p.push(`${fmt(this.win.hidden)} records not loaded in this window; zoom in`);
    if (this.rr.stats.hiddenFeatures) p.push(`${fmt(this.rr.stats.hiddenFeatures)} annotation features hidden; zoom in`);
    if (this.hiddenRows) p.push(`${this.hiddenRows} query contigs not shown`);
    this.readout.textContent = p.join(' | ');
  }
  private detail(i: number): SyntenyRecord | null {
    const r = this.win?.rec, n = this.info; if (!r || !n || i < 0 || i >= r.n) return null;
    return { line: r.line[i], target: n.target.name[r.tc[i]], tStart: r.ts[i], tEnd: r.te[i], query: n.query.name[r.qc[i]], qStart: r.qs[i], qEnd: r.qe[i], strand: r.strand[i] >= 0 ? 1 : -1, identity: r.id[i], source: r.src[i], mapq: r.mapq[i], tp: r.tp[i], estimate: ESTIMATE.has(r.src[i]) };
  }
  /** The record with PAF line `line` in the current window, its cigar and the FASTA sources, for `./synteny/msa`. */
  async blockData(line: number): Promise<{ rec: SyntenyRecord; cig: { cg?: string; cs?: string } | null; net: Net; targetFasta?: GenomeInput; queryFasta?: GenomeInput; targetFai?: GenomeInput; queryFai?: GenomeInput }> {
    const r = this.win?.rec; let i = -1; if (r) for (let k = 0; k < r.n; k++) if (r.line[k] === line) { i = k; break; }
    const rec = i >= 0 ? this.detail(i) : null; if (!rec) throw new Error(`Record at line ${line} is not in view.`);
    const s = this.src, rev = this.rev, cig = this.info?.cigar ? await this.worker.cigar(line) : null; if (rev !== this.rev || this.disposed) throw new Error('The alignment was reloaded; open the block again.');
    return { rec, cig, net: this.net(), targetFasta: s?.targetFasta, queryFasta: s?.queryFasta, targetFai: s?.targetFai, queryFai: s?.queryFai };
  }
  private select(i: number) {
    const d = this.detail(i); this.selLine = d ? d.line : -1; this.emit('select', d); this.schedule();
    if (d) { const s = this.src, why = !this.info?.cigar ? 'This alignment has no CIGAR strings.' : !s?.targetFasta || !s.queryFasta || !s.targetFai || !s.queryFai ? 'Load target and query FASTA files and their .fai indexes to open the alignment.' : ''; fillDetail(this.detailEl, d, why, () => this.emit('blockclick', d), () => this.select(-1)); } else emptyDetail(this.detailEl);
    if (d) this.live.textContent = `${d.query}:${fmt(d.qStart + 1)}-${fmt(d.qEnd)} aligned to ${d.target}:${fmt(d.tStart + 1)}-${fmt(d.tEnd)}, ${d.strand > 0 ? 'forward' : 'reverse'}, ${(d.identity * 100).toFixed(2)}% identity${d.estimate ? ' (estimate)' : ''}`;
  }
  private local(e: MouseEvent, el: HTMLElement) { const b = el.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  private pointers() {
    const rb = this.cv.rb, dp = this.cv.dp; let moved = false, drag: { x: number; start: number; end: number; moved: boolean } | null = null, dot: ReturnType<DotPlotRenderer['hit']> = null;
    const on = (el: HTMLElement, t: string, f: (e: any) => void, o?: AddEventListenerOptions) => { el.addEventListener(t, f, o); this.off.push(() => el.removeEventListener(t, f)); };
    on(rb, 'pointerdown', (e: PointerEvent) => { if (!this.info) return; moved = false; drag = { x: e.clientX, start: this.st.start, end: this.st.end, moved: false }; rb.setPointerCapture?.(e.pointerId); });
    on(rb, 'pointermove', (e: PointerEvent) => {
      if (!this.info) return;
      if (drag) { const dx = e.clientX - drag.x; if (Math.abs(dx) > 3) drag.moved = true; if (drag.moved) { const span = drag.end - drag.start, len = this.tLen(), s = clamp(drag.start - dx * span / this.vw, 0, len - span); this.setRange(s, s + span); } return; }
      const p = this.local(e, rb), v = this.view(), h = this.rr.hit(v, p.x, p.y), hr = this.rows.find(r => p.y >= r.y && p.y < r.y + r.h); this.hoverQ = hr && this.info ? this.info.query.name[hr.contig] : '';
      const ft = h < 0 ? this.rr.featureAt(v, p.x, p.y) : null; if (h !== this.hover) { this.hover = h; this.schedule(); }
      const d = this.detail(h), t = d ? ribbonTip(d) : ft ? featureTip(ft.f, ft.contig) : ''; rb.title = t; this.tip.hidden = !t; this.tip.textContent = t; if (t) { this.tip.style.left = Math.min(p.x + 12, Math.max(0, this.vw - 260)) + 'px'; this.tip.style.top = p.y + 14 + 'px'; }
    });
    const up = () => { moved = !!drag?.moved; drag = null; }; on(rb, 'pointerup', up); on(rb, 'pointercancel', up); on(rb, 'pointerleave', () => { this.tip.hidden = true; this.hoverQ = ''; if (this.hover >= 0) { this.hover = -1; this.schedule(); } });
    on(this.readout, 'click', () => this.copyRegion()); on(this.main, 'keydown', (e: KeyboardEvent) => this.key(e));
    on(rb, 'click', (e: MouseEvent) => { if (moved) { moved = false; return; } if (!this.info) return; const p = this.local(e, rb); this.select(this.rr.hit(this.view(), p.x, p.y)); });
    on(rb, 'dblclick', (e: MouseEvent) => { if (!this.info) return; const p = this.local(e, rb); this.zoom(2, clamp(p.x / this.vw, 0, 1)); });
    on(rb, 'wheel', (e: WheelEvent) => { if (!this.info) return; e.preventDefault(); const p = this.local(e, rb); this.zoom(Math.exp(-e.deltaY * 0.002), clamp(p.x / this.vw, 0, 1)); }, { passive: false });
    on(dp, 'pointerdown', (e: PointerEvent) => { if (!this.info) return; const p = this.local(e, dp); dot = this.dr.hit(this.dotView(), p.x, p.y); });
    on(dp, 'pointerup', (e: PointerEvent) => {
      const a = dot; dot = null; if (!a || !this.info) return; const p = this.local(e, dp), b = this.dr.hit(this.dotView(), p.x, p.y); if (!b || b.tc !== a.tc) return;
      const i = this.info, name = i.target.name[a.tc], span = this.st.end - this.st.start, len = i.target.len[a.tc]; let s = Math.min(a.t, b.t), t = Math.max(a.t, b.t);
      if (t - s < 2) { s = clamp(a.t - span / 2, 0, Math.max(0, len - span)); t = Math.min(len, s + span); }
      if (name !== this.st.target) { this.st.target = name; this.win = null; this.rows = []; }
      this.setRange(s, t);
    });
  }
  private copyRegion() { const s = this.st, t = `${s.target}:${fmt(s.start + 1).replace(/,/g, '')}-${Math.round(s.end)}`; const c = typeof navigator !== 'undefined' ? navigator.clipboard : undefined; if (c?.writeText) c.writeText(t).then(() => { this.live.textContent = `Copied ${t}`; }, () => { this.live.textContent = 'Copy failed'; }); else this.live.textContent = `Region ${t}`; }
  private key(e: KeyboardEvent) {
    if (!this.info || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key; let used = true;
    if (k === '+' || k === '=') this.zoom(2); else if (k === '-' || k === '_') this.zoom(0.5);
    else if (k === 'ArrowLeft') this.pan(-0.1); else if (k === 'ArrowRight') this.pan(0.1);
    else if (k === 'Home') this.setRange(0, this.tLen());
    else if (k === 'Enter') { const r = this.win?.rec; let i = this.selIdx(); if (i < 0) i = this.hover; if (i < 0 && r) { const v = this.view(); i = visibleRibbons({ ...v, level: null }).ids[0] ?? -1; } this.select(i); }
    else if (k === 'Escape') this.select(-1);
    else if (k === 'f' || k === 'F') { const d = this.detail(this.selIdx()), n = this.hoverQ || (d ? d.query : this.rows[0] ? this.info.query.name[this.rows[0].contig] : ''); if (n) this.flip(n); }
    else if (k === 'c' || k === 'C') this.copyRegion();
    else if (k === '/') this.tb.el.querySelector<HTMLInputElement>('[data-action=search]')?.focus();
    else used = false;
    if (used) e.preventDefault();
  }
  private hashSoon() {
    if (!this.opts.hash || typeof history === 'undefined' || this.disposed) return; clearTimeout(this.hashTimer);
    this.hashTimer = setTimeout(() => { try { history.replaceState(null, '', `${location.pathname}${location.search}#${writeHash(this.st, this.hashUrl)}`); } catch { /* replaceState can be blocked */ } }, 500);
  }
  private labels(w: number, h: number) {
    const i = this.info as OpenResult, bars: { x0: number; x1: number; y: number }[] = [], labels: { x: number; y: number; text: string }[] = [];
    for (const row of this.rows) { const len = i.query.len[row.contig], a = queryX(row, 0, len), b = queryX(row, len, len), y = row.y + row.h - 3; bars.push({ x0: clamp(Math.min(a, b), 0, w), x1: clamp(Math.max(a, b), 0, w), y }); labels.push({ x: 4, y: y - 6, text: i.query.name[row.contig] + (row.flipped ? ' (flipped)' : '') }); }
    const tc = this.tIdx(), y = h - targetTrackH({ targetBed: this.bed.t }) + 3, win = { contig: tc, start: this.st.start, end: this.st.end };
    bars.push({ x0: clamp(targetX(win, w, 0), 0, w), x1: clamp(targetX(win, w, i.target.len[tc]), 0, w), y }); labels.push({ x: 4, y: y + 16, text: this.st.target });
    return { bars, labels };
  }
  exportSvg(): string {
    if (!this.info || !this.win) throw new Error('No alignment is open.');
    const w = this.vw, h = this.H, v = this.view(), c = chrome(this.dark), { bars, labels } = this.labels(w, h);
    return svgOf(ribbonList(v, w, h), w, h, { dark: this.dark, palette: this.opts.palette, colors: this.strandColors(), bg: c.bg, ink: c.ink, bars, labels });
  }
  /** File name for an SVG export of the current view. */
  svgFileName(): string { return svgName(this.st.target, this.st.start, this.st.end); }
  exportPng(scale: 1 | 2 | 3 = 1): Promise<Blob> {
    if (!this.info || !this.win) return Promise.reject(new Error('No alignment is open.'));
    const w = this.vw, h = this.H, v = this.view(), rr = new RibbonRenderer();
    return pngOf(w, MM + h + STRIP, scale, chrome(this.dark).bg, [{ y: 0, h: MM, draw: c => rr.minimap(c, v, w, MM) }, { y: MM, h, draw: c => rr.ribbons(c, v, w, h) }, { y: MM, h, draw: c => rr.tracks(c, v, w, h) }, { y: MM + h, h: STRIP, draw: c => rr.idStrip(c, v, w, STRIP) }]);
  }
  /** PAF lines for the records drawn in the current view, with the filters and contig rows applied. */
  async exportPaf(): Promise<string> {
    const i = this.info; if (!i || !this.win) throw new Error('No alignment is open.');
    const w = await this.worker.window('t', this.tIdx(), this.st.start, this.st.end, Number.MAX_SAFE_INTEGER, false); if (!w.rec) throw new Error('Records are not available for this view.');
    const v = { ...this.view(), rec: w.rec, level: null, hover: -1, selected: -1 }, vis = visibleRibbons(v);
    return pafOf(w.rec, vis.ids, i.target, i.query);
  }
  destroy(): void {
    if (this.disposed) return; this.disposed = true; this.rev++; this.wrev++; if (this.frame) caf(this.frame); clearTimeout(this.hashTimer); this.ro?.disconnect();
    for (const f of this.off) f(); this.off = []; this.tb.destroy(); this.menus.destroy(); this.worker.destroy(); this.root.remove(); this.listeners.clear();
  }
}
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export const createSyntenyViewer = (el: HTMLElement, opts?: SyntenyViewerOptions) => new SyntenyViewer(el, opts);
