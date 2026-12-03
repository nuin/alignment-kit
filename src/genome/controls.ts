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
<span class="ak-genome-mode" role="group" aria-label="Matrix mode"><button type="button" data-action="mode-depth" aria-pressed="true">Depth</button><button type="button" data-action="mode-variant" aria-pressed="false">Variants</button></span>
<label>Thresholds <input type="text" data-action="thresholds" aria-label="Depth thresholds" value="10, 20" title="Comma-separated depths used to color cells"></label>
<label>Color <select data-action="color" aria-label="Cell color"><option value="class">By threshold</option><option value="continuous">Continuous</option></select></label>
<label class="ak-export-columns"><input type="checkbox" data-action="proportional" aria-label="Column width by interval length"> Proportional</label>
<label>Sort <select data-action="sort" aria-label="Sort samples">${opts(SORTS)}</select></label>
<label class="ak-search"><input type="search" data-action="filter" aria-label="Filter samples" placeholder="Filter samples…"></label>
<button type="button" data-action="export-tsv">TSV</button><button type="button" data-action="export-png">PNG</button>${label?`<span class="ak-genome-label" role="note">${label.replace(/[<>&]/g,c=>`&#${c.charCodeAt(0)};`)}</span>`:''}`;el.append(tpl.content);
  const q=<T extends HTMLElement>(a:string)=>el.querySelector<T>(`[data-action="${a}"]`)!;
  const gene=q<HTMLInputElement>('gene'),md=q<HTMLButtonElement>('mode-depth'),mv=q<HTMLButtonElement>('mode-variant'),th=q<HTMLInputElement>('thresholds'),color=q<HTMLSelectElement>('color'),prop=q<HTMLInputElement>('proportional'),sort=q<HTMLSelectElement>('sort'),filt=q<HTMLInputElement>('filter'),list=el.querySelector('datalist')!;
  const on=(e:HTMLElement,t:string,f:()=>void)=>e.addEventListener(t,f,sg);
  const genes=()=>{const g=gene.value.split(/[\s,;]+/).filter(Boolean);v.showGenes(g.length?g:null).then(sync,()=>sync());};
  // WebKit fires no change event on Enter in an input with a datalist, so Enter applies the genes too; a repeated value is skipped.
  let applied:string|null=null;const apply=()=>{if(gene.value!==applied){applied=gene.value;genes();}};
  on(gene,'change',apply);gene.addEventListener('keydown',e=>{if(e.key==='Enter')apply();},sg);on(gene,'input',()=>{applied=null;});on(gene,'blur',()=>sync());
  on(md,'click',()=>{v.setMode('depth').then(sync,()=>sync());});on(mv,'click',()=>{v.setMode('variant').then(sync,()=>sync());});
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
    if(h!==gene)applied=gene.value=s.genes?s.genes.join(', '):'';
    if(h!==th&&!th.hasAttribute('aria-invalid'))th.value=s.thresholds.join(', ');
    md.setAttribute('aria-pressed',String(s.mode==='depth'));mv.setAttribute('aria-pressed',String(s.mode==='variant'));sort.value=s.sort;if(h!==filt)filt.value=s.filter;
    const nog=!s.genes&&s.mode==='depth';mv.disabled=nog;if(nog)mv.title=NEED;else mv.removeAttribute('title');
    const gs=c?[...new Set(c.columns.map(x=>x.gene).filter((x):x is string=>!!x))]:[];
    gene.placeholder=gs.length?gs.slice(0,2).join(', '):'BRCA1, TP53';
    if(list.childElementCount!==gs.length){list.textContent='';for(const g of gs){const o=document.createElement('option');o.value=g;list.appendChild(o);}}
    after?.();
  }
  sync();
  return {el,sync,destroy:()=>ac.abort()};
}
