import type { SyntenyState } from './state';
export type HashState = Partial<SyntenyState> & { url?: string; pos?: string; maxBedItems?: number; save?: boolean; view?: string };
const num = (s: string | null, min: number, max = Infinity) => { if (s === null || s === '') return undefined; const v = +s; return Number.isFinite(v) && v >= min && v <= max ? v : undefined; };
const list = (s: string): string[] | undefined => { try { return s.split(',').filter(Boolean).map(decodeURIComponent); } catch { return undefined; } };
/** Reads the view state from a URL hash (with or without the leading #); unknown or invalid fields are dropped. SafFire names `ref`, `query` and `max_bed_items` are read, and the older `t`, `q` and `mbi` still work. */
export function readHash(h: string): HashState {
  const p = new URLSearchParams(h.replace(/^#/, '')), o: HashState = {}, g = (k: string) => p.get(k);
  if (g('dataset')) o.dataset = g('dataset');
  if (g('tg') !== null) o.targetGenome = g('tg') as string;
  if (g('qg') !== null) o.queryGenome = g('qg') as string;
  const rf = g('ref') ?? g('t'), qy = g('query') ?? g('q');
  if (rf) o.target = rf;
  if (qy) { const l = qy === 'all' ? 'all' : list(qy); if (l) o.queries = l; }
  const s = num(g('s'), 0), e = num(g('e'), 0); if (s !== undefined) o.start = s; if (e !== undefined) o.end = e;
  if (g('layout') === 'centered' || g('layout') === 'own') o.layout = g('layout') as 'centered' | 'own';
  if (g('op') === 'relative' || g('op') === 'absolute') o.opacity = g('op') as 'relative' | 'absolute';
  const id = num(g('id'), 0, 1), ml = num(g('ml'), 0), st = g('st'); if (id !== undefined) o.minId = id; if (ml !== undefined) o.minLen = ml;
  if (st === '1' || st === '-1' || st === '0') o.strand = +st as 0 | 1 | -1;
  if (g('fl')) { const l = list(g('fl') as string); if (l) o.flipped = l; }
  if (g('inv') === '1') o.inverted = true;
  if (g('url')) o.url = g('url') as string;
  if (g('pos')) o.pos = g('pos') as string;
  const mb = num(g('max_bed_items') ?? g('mbi'), 1); if (mb !== undefined) o.maxBedItems = Math.floor(mb);
  if (g('save') === '1') o.save = true;
  if (g('view')) o.view = g('view') as string;
  return o;
}
/** The hash text, without #, for the non-empty fields; `url` keeps a data source that was loaded from the address. */
export function writeHash(s: SyntenyState, url?: string): string {
  const p = new URLSearchParams(), put = (k: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== '') p.set(k, String(v)); };
  put('dataset', s.dataset); put('tg', s.targetGenome); put('qg', s.queryGenome); put('ref', s.target);
  if (s.queries !== 'all' && s.queries.length) put('query', s.queries.map(encodeURIComponent).join(','));
  if (s.end > s.start) { put('s', s.start); put('e', s.end); }
  put('layout', s.layout); put('op', s.opacity);
  if (s.minId) put('id', s.minId); if (s.minLen) put('ml', s.minLen); if (s.strand) put('st', s.strand);
  if (s.flipped.length) put('fl', s.flipped.map(encodeURIComponent).join(',')); if (s.inverted) put('inv', 1);
  put('url', url);
  return p.toString();
}
