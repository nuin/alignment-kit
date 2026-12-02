import type { SyntenyRecord } from './viewer';
import type { BedFeature } from './bed';
const n = (x: number) => Math.round(x).toLocaleString('en-US');
const SRC = ['CIGAR (=/X)', 'cs tag', 'gap-compressed (gi tag)', 'CIGAR (M)', 'divergence (de tag)', 'divergence (dv tag)', 'matches over block length'];
const PLACEHOLDER = 'Click a ribbon to see its alignment.';
export const idText = (r: Pick<SyntenyRecord, 'identity' | 'source' | 'estimate'>) => `${(r.identity * 100).toFixed(2)}%${r.estimate ? ' (estimate)' : ''}`;
export const span1 = (name: string, s: number, e: number) => `${name}:${n(s + 1)}-${n(e)}`;
/** Tooltip text for a ribbon: both spans, %ID and the exact aligned lengths in bp. */
export const ribbonTip = (r: SyntenyRecord) => `${span1(r.query, r.qStart, r.qEnd)} ${r.strand > 0 ? '+' : '-'} to ${span1(r.target, r.tStart, r.tEnd)}, ${idText(r)}, ${n(r.qEnd - r.qStart)} bp query, ${n(r.tEnd - r.tStart)} bp target`;
/** Tooltip text for a BED feature: name, 1-based coordinates, strand and score. */
export const featureTip = (f: BedFeature, contig: string) => `${f.name || '(unnamed)'} ${span1(contig, f.start, f.end)} strand ${f.strand > 0 ? '+' : f.strand < 0 ? '-' : '.'} score ${f.score}`;
function rows(r: SyntenyRecord): [string, string][] {
  return [['Query', span1(r.query, r.qStart, r.qEnd)], ['Query 0-based', `${r.query}:${n(r.qStart)}-${n(r.qEnd)}`], ['Target', span1(r.target, r.tStart, r.tEnd)], ['Target 0-based', `${r.target}:${n(r.tStart)}-${n(r.tEnd)}`],
    ['Length', `${n(r.qEnd - r.qStart)} bp query, ${n(r.tEnd - r.tStart)} bp target`], ['Strand', r.strand > 0 ? '+ (forward)' : '- (reverse)'], ['Identity', idText(r)], ['Identity source', SRC[r.source] ?? 'unknown'], ['Mapping quality', String(r.mapq)], ['PAF line', String(r.line)]];
}
const head = (el: HTMLElement) => { el.textContent = ''; const h = document.createElement('h3'); h.textContent = 'Alignment details'; el.appendChild(h); };
export function emptyDetail(el: HTMLElement) { head(el); const p = document.createElement('p'); p.className = 'ak-synteny-placeholder'; p.textContent = PLACEHOLDER; el.appendChild(p); }
/** Fills the panel; `why` is the reason Open alignment is unavailable, or '' when it is available. */
export function fillDetail(el: HTMLElement, r: SyntenyRecord, why: string, open: () => void, close: () => void) {
  head(el); const dl = document.createElement('dl');
  for (const [k, v] of rows(r)) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = k; d.textContent = v; dl.append(t, d); }
  const o = document.createElement('button'), c = document.createElement('button'); o.type = c.type = 'button'; o.dataset.action = 'open-alignment'; o.textContent = 'Open alignment'; c.dataset.action = 'detail-close'; c.textContent = 'Close';
  if (why) { o.disabled = true; o.title = why; } else o.addEventListener('click', open);
  c.addEventListener('click', close); el.append(dl, o, c);
}
