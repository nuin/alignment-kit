export interface BedFeature { contig: string; start: number; end: number; name: string; score: number; strand: 1 | -1 | 0; color?: string; blocks?: [number, number][] }
const nums = (s: string | undefined) => (s ?? '').split(',').filter(x => x !== '').map(Number);
function blocksOf(c: string[], start: number, end: number): [number, number][] | undefined {
  const n = +c[9]; if (!(n > 0) || c.length < 12) return undefined;
  const ok = (sz: number[], st: number[]) => sz.length === n && st.length === n && sz.every(v => v > 0) && st[0] === 0 && st.every((v, i) => (i === 0 || v >= st[i - 1] + sz[i - 1]) && start + v + sz[i] <= end);
  let sz = nums(c[10]), st = nums(c[11]);
  if (!ok(sz, st)) { const a = nums(c[11]), b = nums(c[10]); if (ok(a, b)) { sz = a; st = b; } else return undefined; }
  return st.map((v, i) => [start + v, start + v + sz[i]]);
}
export function parseBed9(text: string, warnings: string[] = []): BedFeature[] {
  const out: BedFeature[] = []; let bad = 0;
  for (const raw of text.split('\n')) {
    const l = raw.replace(/\r$/, ''); if (!l.trim() || /^(#|track\s|browser\s)/.test(l)) continue;
    const c = l.split('\t').length > 2 ? l.split('\t') : l.trim().split(/\s+/), start = +c[1], end = +c[2];
    if (c.length < 3 || !c[0] || c[1] === '' || c[2] === '' || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) { bad++; continue; }
    const f: BedFeature = { contig: c[0], start, end, name: c[3] ?? '', score: Number.isFinite(+c[4]) && c[4] !== '' ? +c[4] : 0, strand: c[5] === '+' ? 1 : c[5] === '-' ? -1 : 0 };
    const rgb = /^(\d{1,3}),(\d{1,3}),(\d{1,3})$/.exec((c[8] ?? '').trim());
    if (rgb && [rgb[1], rgb[2], rgb[3]].every(v => +v <= 255)) f.color = `rgb(${rgb[1]},${rgb[2]},${rgb[3]})`;
    const b = blocksOf(c, start, end); if (b) f.blocks = b;
    out.push(f);
  }
  if (bad) warnings.push(`${bad} BED line${bad > 1 ? 's' : ''} skipped (bad coordinates)`);
  return out;
}
export function visibleFeatures(f: BedFeature[], start: number, end: number, max = 500): { shown: BedFeature[]; hidden: number } {
  const inv = f.filter(x => x.end > start && x.start < end);
  let k = inv; if (inv.length >= 100) { const min = (end - start) / 3000; k = inv.filter(x => x.end - x.start > min); }
  if (k.length > max) k = [...k].sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start).slice(0, max).sort((a, b) => a.start - b.start || a.end - b.end);
  return { shown: k, hidden: inv.length - k.length };
}
export const mirrorFeature = (f: BedFeature, len: number): BedFeature => ({ ...f, start: len - f.end, end: len - f.start, strand: (f.strand ? -f.strand : 0) as 1 | -1 | 0, ...(f.blocks ? { blocks: f.blocks.map(([a, b]) => [len - b, len - a] as [number, number]).reverse() } : {}) });
// a trailing +/- is dropped for matching, so the strand suffix is ignored
const base = (s: string) => s.replace(/[+-]$/, '');
export function matchContig(name: string, contigs: string[]): number {
  let i = contigs.indexOf(name); if (i >= 0) return i;
  const b = base(name); i = contigs.indexOf(b); if (i >= 0) return i;
  return contigs.findIndex(c => base(c) === b);
}

interface OverlayRows {
  rows: BedFeature[];
  last?: { start: number; end: number; max: number; view: ReturnType<typeof visibleFeatures> };
}
// A load replaces each parsed BED array. Keep one window per contig with it,
// so drawing and pointer hit tests use exactly the same rows in file order.
const overlays = new WeakMap<BedFeature[], Map<string, OverlayRows>>();
export function overlayWindow(files: BedFeature[], name: string, start: number, end: number, max = 500) {
  let groups = overlays.get(files);
  if (!groups) {
    groups = new Map<string, OverlayRows>();
    for (const feature of files) {
      const key = base(feature.contig);
      let group = groups.get(key);
      if (!group) groups.set(key, group = { rows: [] });
      group.rows.push(feature);
    }
    overlays.set(files, groups);
  }
  const group = groups.get(base(name));
  if (!group) return { shown: [], hidden: 0 };
  const last = group.last;
  if (last && last.start === start && last.end === end && last.max === max) return last.view;
  const view = visibleFeatures(group.rows, start, end, max);
  group.last = { start, end, max, view };
  return view;
}
