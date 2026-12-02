import {download} from '../controls';
import type {GenomeViewer} from './viewer';
let nid=0;
const NEED='Variant mode needs a gene selection. Enter a gene symbol first.';
const SORTS:[string,string][]=[['name','Sample name'],['mean','Mean depth'],['covered','Fraction covered'],['family','Family'],['affected','Affected']];
const opts=(a:[string,string][])=>a.map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
/** Builds the toolbar bound to a viewer. Returns the element, a sync that mirrors viewer state into the controls, and a teardown. */
export function buildToolbar(v:GenomeViewer,label?:string,after?:()=>void):{el:HTMLElement;sync:()=>void;destroy:()=>void}{
  const el=document.createElement('div'),ac=new AbortController(),sg={signal:ac.signal};
  const id=`ak-genome-genes-${++nid}`;el.className='ak-toolbar ak-genome-toolbar';
  const tpl=document.createElement('template');
  tpl.innerHTML=`<label>Gene <input type="text" data-action="gene" list="${id}" aria-label="Gene symbols" placeholder="BRCA1, TP53" autocomplete="off"><datalist id="${id}"></datalist></label>
<label>View <select data-action="mode" aria-label="Matrix mode"><option value="depth">Depth</option><option value="variant">Genotype</option></select></label>
<label>Thresholds <input type="text" data-action="thresholds" aria-label="Depth thresholds" value="10, 20" title="Comma-separated depths used to color cells"></label>
<label>Color <select data-action="color" aria-label="Cell color"><option value="class">By threshold</option><option value="continuous">Continuous</option></select></label>
<label class="ak-export-columns"><input type="checkbox" data-action="proportional" aria-label="Column width by interval length"> Proportional</label>
<label>Sort <select data-action="sort" aria-label="Sort samples">${opts(SORTS)}</select></label>
<label class="ak-search"><input type="search" data-action="filter" aria-label="Filter samples" placeholder="Filter samples…"></label>
<button type="button" data-action="export-tsv">TSV</button><button type="button" data-action="export-png">PNG</button>${label?`<span class="ak-genome-label" role="note">${label.replace(/[<>&]/g,c=>`&#${c.charCodeAt(0)};`)}</span>`:''}`;el.append(tpl.content);
  const q=<T extends HTMLElement>(a:string)=>el.querySelector<T>(`[data-action="${a}"]`)!;
  const gene=q<HTMLInputElement>('gene'),mode=q<HTMLSelectElement>('mode'),th=q<HTMLInputElement>('thresholds'),color=q<HTMLSelectElement>('color'),prop=q<HTMLInputElement>('proportional'),sort=q<HTMLSelectElement>('sort'),filt=q<HTMLInputElement>('filter'),list=el.querySelector('datalist')!;
  const on=(e:HTMLElement,t:string,f:()=>void)=>e.addEventListener(t,f,sg);
  const genes=()=>{const g=gene.value.split(/[\s,;]+/).filter(Boolean);v.showGenes(g.length?g:null).then(sync,()=>sync());};
  on(gene,'change',genes);on(gene,'blur',()=>sync());
  on(mode,'change',()=>{v.setMode(mode.value as 'depth'|'variant').then(sync,()=>sync());});
  const thr=()=>{
    const p=th.value.split(/[\s,;]+/).filter(Boolean).map(Number);
    if(!p.length||p.some(x=>!Number.isFinite(x)||x<=0)){th.setAttribute('aria-invalid','true');return;}
    th.removeAttribute('aria-invalid');v.setThresholds(p);th.value=v.getState().thresholds.join(', ');
  };
  on(th,'change',thr);on(th,'input',()=>th.removeAttribute('aria-invalid'));
  on(color,'change',()=>v.setOptions({color:color.value as 'class'|'continuous'}));
  on(prop,'change',()=>v.setOptions({proportional:prop.checked}));
  on(sort,'change',()=>v.sortSamples(sort.value as any));
  on(filt,'input',()=>v.filterSamples(filt.value));
  on(q('export-tsv'),'click',()=>download(v.exportTsv(),'genome-matrix.tsv','text/tab-separated-values'));
  on(q('export-png'),'click',()=>{v.exportPng().then(b=>download(b,'genome-matrix.png','image/png'),()=>{});});
  function sync(){
    const s=v.getState(),c=v.getCohort(),h=el.ownerDocument.activeElement;
    if(h!==gene)gene.value=s.genes?s.genes.join(', '):'';
    if(h!==th&&!th.hasAttribute('aria-invalid'))th.value=s.thresholds.join(', ');
    mode.value=s.mode;sort.value=s.sort;if(h!==filt)filt.value=s.filter;
    const nog=!s.genes&&s.mode==='depth';mode.disabled=nog;if(nog)mode.title=NEED;else mode.removeAttribute('title');
    const gs=c?[...new Set(c.columns.map(x=>x.gene).filter((x):x is string=>!!x))]:[];
    if(list.childElementCount!==gs.length){list.textContent='';for(const g of gs){const o=document.createElement('option');o.value=g;list.appendChild(o);}}
    after?.();
    const b=mode.nextElementSibling;if(b instanceof HTMLButtonElement){if(nog)b.title=NEED;else b.removeAttribute('title');}
  }
  sync();
  return {el,sync,destroy:()=>ac.abort()};
}
