import { syntenyColors, type Palette, type Strands } from './colors';
import type { ContigTable, Records } from './model';
import type { RibbonShape } from './renderer';
export interface SvgLabel { x: number; y: number; text: string }
export interface SvgBar { x0: number; x1: number; y: number }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v: number) => Math.round(v * 100) / 100;
/** SVG of the ribbons the canvas draws: one path per ribbon, then contig bars and labels. */
export function svgOf(shapes: RibbonShape[], w: number, h: number, o: { dark: boolean; palette: Palette; colors?: Strands; bg: string; ink: string; bars: SvgBar[]; labels: SvgLabel[] }): string {
  const c = syntenyColors(o.dark, o.palette, o.colors), p: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="system-ui, sans-serif" font-size="11">`, `<rect width="${w}" height="${h}" fill="${o.bg}"/>`];
  for (const s of shapes) {
    const ym = (s.y0 + s.y1) / 2, d = `M${n2(s.tx0)} ${n2(s.y1)}C${n2(s.tx0)} ${n2(ym)} ${n2(s.qa)} ${n2(ym)} ${n2(s.qa)} ${n2(s.y0)}L${n2(s.qb)} ${n2(s.y0)}C${n2(s.qb)} ${n2(ym)} ${n2(s.tx1)} ${n2(ym)} ${n2(s.tx1)} ${n2(s.y1)}Z`, col = s.fwd ? c.fwd : c.rev;
    p.push(`<path d="${d}" fill="${col}" fill-opacity="${n2(s.alpha)}"${s.est ? ` stroke="${col}" stroke-dasharray="3 2"` : ''}${s.lod ? ' data-bin="1"' : ''}/>`);
  }
  for (const b of o.bars) p.push(`<line x1="${n2(b.x0)}" x2="${n2(b.x1)}" y1="${n2(b.y)}" y2="${n2(b.y)}" stroke="${o.ink}" stroke-width="3"/>`);
  for (const l of o.labels) p.push(`<text x="${n2(l.x)}" y="${n2(l.y)}" fill="${o.ink}">${esc(l.text)}</text>`);
  return p.join('\n') + '\n</svg>\n';
}
export const svgName = (target: string, start: number, end: number) => `synteny_${target.replace(/[^\w.-]+/g, '_')}_${start + 1}-${end}.svg`;
const TP = ['P', 'S', 'I', 'i'];
/** PAF lines for the given record indexes. Match count and block length are rebuilt from the identity and the target span, so a re-parsed file takes its identity from those two columns and a gapped record gets a block length equal to its target span, not the original value. */
export function pafOf(r: Records, ids: ArrayLike<number>, target: ContigTable, query: ContigTable): string {
  const nm = (t: ContigTable, c: number) => t.genome[c].includes('#') ? `${t.genome[c]}#${t.name[c]}` : t.name[c], out: string[] = [];
  for (let k = 0; k < ids.length; k++) {
    const i = ids[k], len = r.te[i] - r.ts[i];
    out.push([nm(query, r.qc[i]), query.len[r.qc[i]], r.qs[i], r.qe[i], r.strand[i] >= 0 ? '+' : '-', nm(target, r.tc[i]), target.len[r.tc[i]], r.ts[i], r.te[i], Math.round(r.id[i] * len), len, r.mapq[i], `tp:A:${TP[r.tp[i]] ?? 'P'}`].join('\t'));
  }
  return out.length ? out.join('\n') + '\n' : '';
}
/** Largest canvas area in pixels; Safari refuses canvases above 16,777,216 pixels. */
const PNG_MAX_PIXELS = 16777216;
export interface PngLayer { y: number; h: number; draw: (c: HTMLCanvasElement) => void }
/** Draws each layer on its own canvas at `scale` device pixels per CSS pixel, stacks them on one canvas and encodes it. */
export function pngOf(w: number, h: number, scale: 1 | 2 | 3, bg: string, layers: PngLayer[]): Promise<Blob> {
  if (w * scale * h * scale > PNG_MAX_PIXELS) return Promise.reject(new Error(`PNG export at ${scale}x would be ${w * scale}x${h * scale} pixels; use a smaller scale or a narrower window.`));
  const out = document.createElement('canvas'), ctx = out.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Canvas is not available.'));
  out.width = w * scale; out.height = h * scale; ctx.fillStyle = bg; ctx.fillRect(0, 0, out.width, out.height);
  const old = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
  Object.defineProperty(window, 'devicePixelRatio', { value: scale, configurable: true });
  try { for (const l of layers) { const c = document.createElement('canvas'); l.draw(c); ctx.drawImage(c, 0, l.y * scale, w * scale, l.h * scale); } }
  finally { if (old) Object.defineProperty(window, 'devicePixelRatio', old); else delete (window as { devicePixelRatio?: number }).devicePixelRatio; }
  return new Promise((res, rej) => out.toBlob(b => b ? res(b) : rej(new Error('PNG export failed.')), 'image/png'));
}
