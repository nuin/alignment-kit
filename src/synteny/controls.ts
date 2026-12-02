import { download } from '../controls';
import type { SyntenyViewer } from './viewer';
let nid = 0;
const esc = (s: string) => s.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`);
const opt = (v: string, l: string) => `<option value="${esc(v)}">${esc(l)}</option>`;
const fill = (s: HTMLSelectElement | HTMLDataListElement, vals: string[], mk: (v: string) => string) => { const k = vals.join('\n'); if (s.dataset.key === k) return false; s.dataset.key = k; s.innerHTML = vals.map(mk).join(''); return true; };
/** Builds the toolbar bound to a viewer. Returns the element, a sync that mirrors viewer state into the controls, and a teardown. */
export function buildToolbar(v: SyntenyViewer, label?: string, after?: () => void): { el: HTMLElement; sync: () => void; destroy: () => void } {
  const el = document.createElement('div'), ac = new AbortController(), sg = { signal: ac.signal }, id = ++nid; el.className = 'ak-toolbar ak-synteny-toolbar';
  const tpl = document.createElement('template');
  tpl.innerHTML = `<label>Dataset <select data-action="dataset" aria-label="Dataset"></select></label>
<label>Target genome <select data-action="target-genome" aria-label="Target genome"></select></label>
<label>Query genome <select data-action="query-genome" aria-label="Query genome"></select></label>
<label>Target <input type="text" data-action="target" list="ak-syn-t-${id}" aria-label="Target contig" autocomplete="off"><datalist id="ak-syn-t-${id}"></datalist></label>
<label>Query <input type="text" data-action="query" list="ak-syn-q-${id}" aria-label="Query contigs, all or a comma list" placeholder="all" autocomplete="off"><datalist id="ak-syn-q-${id}"></datalist></label>
<label>Go to <input type="search" data-action="search" aria-label="Go to a region or feature" placeholder="chr1:1,000-5,000 or gene" autocomplete="off"></label>
<label>Layout <select data-action="layout" aria-label="Query layout">${opt('centered', 'Centered')}${opt('own', 'Own scale')}</select></label>
<label>Opacity <select data-action="opacity" aria-label="Ribbon opacity">${opt('relative', 'Relative %ID')}${opt('absolute', 'Absolute %ID')}</select></label>
<label>Min %ID <input type="number" data-action="min-id" aria-label="Minimum percent identity" min="0" max="100" step="0.1" value="0"></label>
<label>Min length <input type="number" data-action="min-len" aria-label="Minimum alignment length in bp" min="0" step="100" value="0"></label>
<label>Strand <select data-action="strand" aria-label="Strand filter">${opt('0', 'Both')}${opt('1', '+ only')}${opt('-1', '- only')}</select></label>
<button type="button" data-action="invert" aria-pressed="false" title="Show the query genome inverted">Invert</button>
<button type="button" data-action="zoom-out" aria-label="Zoom out">-</button><button type="button" data-action="zoom-in" aria-label="Zoom in">+</button>
<label>Export <select data-action="export" aria-label="Export">${opt('', 'Choose...')}${opt('svg', 'SVG')}${opt('png', 'PNG')}${opt('paf', 'PAF of view')}</select></label>${label ? `<span class="ak-synteny-label" role="note">${esc(label)}</span>` : ''}`;
  el.append(tpl.content);
  const q = <T extends HTMLElement>(a: string) => el.querySelector<T>(`[data-action="${a}"]`)!, on = (e: HTMLElement, t: string, f: () => void) => e.addEventListener(t, f, sg);
  const ds = q<HTMLSelectElement>('dataset'), tg = q<HTMLSelectElement>('target-genome'), qg = q<HTMLSelectElement>('query-genome'), tc = q<HTMLInputElement>('target'), qc = q<HTMLInputElement>('query'), se = q<HTMLInputElement>('search'), lay = q<HTMLSelectElement>('layout'), op = q<HTMLSelectElement>('opacity'), mi = q<HTMLInputElement>('min-id'), ml = q<HTMLInputElement>('min-len'), st = q<HTMLSelectElement>('strand'), inv = q<HTMLButtonElement>('invert'), ex = q<HTMLSelectElement>('export'), tl = el.querySelectorAll('datalist');
  const bad = (e: HTMLElement, m: string) => { e.setAttribute('aria-invalid', 'true'); e.title = m; }, ok = (e: HTMLElement) => { e.removeAttribute('aria-invalid'); e.removeAttribute('title'); };
  const run = (e: HTMLElement, p: Promise<unknown>) => p.then(() => { ok(e); sync(); }, (x: Error) => { bad(e, x.message); sync(); });
  on(ds, 'change', () => { run(ds, v.loadDataset(ds.value)); });
  on(tg, 'change', () => { run(tg, v.setState({ targetGenome: tg.value })); }); on(qg, 'change', () => { run(qg, v.setState({ queryGenome: qg.value })); });
  on(tc, 'change', () => { run(tc, v.setTarget(tc.value.trim())); });
  on(qc, 'change', () => { const t = qc.value.trim(), l = t.split(/[\s,;]+/).filter(Boolean); run(qc, v.setQueries(!l.length || /^all$/i.test(t) ? 'all' : l)); });
  on(se, 'change', () => { if (se.value.trim()) run(se, v.goto(se.value)); }); on(se, 'input', () => ok(se));
  on(lay, 'change', () => v.setOptions({ layout: lay.value as 'centered' | 'own' })); on(op, 'change', () => v.setOptions({ opacity: op.value as 'relative' | 'absolute' }));
  on(mi, 'change', () => v.setFilters({ minId: (+mi.value || 0) / 100 })); on(ml, 'change', () => v.setFilters({ minLen: +ml.value || 0 }));
  on(st, 'change', () => v.setFilters({ strand: +st.value as 0 | 1 | -1 })); on(inv, 'click', () => v.invert());
  on(q('zoom-in'), 'click', () => v.zoom(2)); on(q('zoom-out'), 'click', () => v.zoom(0.5));
  on(ex, 'change', () => {
    const k = ex.value; ex.value = ''; after?.(); if (!k) return;
    const n = v.svgFileName().replace(/\.svg$/, ''), fail = (e: Error) => bad(ex, e.message);
    try { if (k === 'svg') download(v.exportSvg(), n + '.svg', 'image/svg+xml'); else if (k === 'png') v.exportPng().then(b => download(b, n + '.png', 'image/png'), fail); else v.exportPaf().then(t => download(t, n + '.paf', 'text/plain'), fail); ok(ex); } catch (e) { fail(e as Error); }
  });
  function sync() {
    const s = v.getState(), i = v.getInfo(), man = v.getManifest(), h = el.ownerDocument.activeElement, has = !!i;
    ds.closest('label')!.hidden = !man.length; fill(ds, man.map(d => d.name), n => opt(n, n)); if (man.length) ds.value = s.dataset ?? '';
    const uniq = (a: string[]) => [...new Set(a)];
    fill(tg, uniq(i?.target.genome ?? []), n => opt(n, n || '(target)')); fill(qg, uniq(i?.query.genome ?? []), n => opt(n, n || '(query)')); tg.value = s.targetGenome; qg.value = s.queryGenome;
    const names = (t: { genome: string[]; name: string[] } | undefined, g: string) => t ? t.name.filter((_, k) => t.genome[k] === g) : [];
    fill(tl[0], names(i?.target, s.targetGenome), n => `<option value="${esc(n)}"></option>`); fill(tl[1], names(i?.query, s.queryGenome), n => `<option value="${esc(n)}"></option>`);
    if (h !== tc) tc.value = s.target; if (h !== qc) qc.value = s.queries === 'all' ? '' : s.queries.join(', ');
    lay.value = s.layout; op.value = s.opacity; if (h !== mi) mi.value = String(Math.round(s.minId * 1000) / 10); if (h !== ml) ml.value = String(s.minLen); st.value = String(s.strand); inv.setAttribute('aria-pressed', String(s.inverted));
    for (const e of el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input,select,button')) e.disabled = !has && e !== ds;
    after?.();
  }
  sync();
  return { el, sync, destroy: () => ac.abort() };
}
