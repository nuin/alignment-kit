import {pixelRatio} from '../canvas';
import {GenomeWorker} from './worker-client';
import {columnsFor,cohortStats} from './cohort';
import {MatrixRenderer,columnX,SW,GH,CH,type MatrixView} from './renderer';
import {chrome,depthColors,genotypeColors,GT_NAMES,type Chrome} from './colors';
import {normContig} from './contigs';
import {buildToolbar} from './controls';
import {fillDetail,emptyDetail} from './detail';
import {ThemedSelects} from '../selects';
import {defaultState,defaultDescending,cleanThresholds,order,statsFor,type GenomeState,type SortKey} from './state';
import type {GenomeSources} from './load';
import type {VariantBlock} from './vcf';
import type {Cohort,Column} from './types';
import type {WorkerSource} from '../types';
export type {GenomeState,SortKey};
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeViewerOptions{worker?:boolean;workerUrl?:WorkerSource;thresholds?:number[];mode?:'depth'|'variant';color?:'class'|'continuous';proportional?:boolean;cellWidth?:number;rowHeight?:number;theme?:'light'|'dark'|'auto';fetchInit?:RequestInit;allowOrigins?:string[];label?:string}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeCell{sample:string;column:Column;depth:number;bases?:{threshold:number;fraction:number}[];variant?:{pos:number;ref:string;alt:string;id:string;gt:number;gts:string;dp:number;gq:number;ad:string}}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeEvents{load:Cohort;cellclick:GenomeCell;selectionchange:string[];warning:string[];state:GenomeState;error:Error}
type Ev=keyof GenomeEvents;
interface Vars{block:VariantBlock;contigs:string[]}
const CAP=5000;
const abort=(e:unknown)=>(e as Error)?.name==='AbortError';
const cat=<T>(d:T[],a:ArrayLike<T>)=>{for(let i=0;i<a.length;i++)d.push(a[i]);};
const dedupe=(a:string[])=>[...new Set(a)];
function concat(parts:Vars[],ns:number):Vars{
  const n=parts.reduce((s,p)=>s+p.block.pos.length,0),pos=new Int32Array(n),gt=new Uint8Array(n*ns),dp=new Int32Array(n*ns),gq=new Int32Array(n*ns),gts:string[]=[],ref:string[]=[],alt:string[]=[],id:string[]=[],ad:string[]=[],contigs:string[]=[];
  let o=0;
  for(const p of parts){const b=p.block;pos.set(b.pos,o);gt.set(b.gt,o*ns);cat(gts,b.gts);dp.set(b.dp,o*ns);gq.set(b.gq,o*ns);cat(ref,b.ref);cat(alt,b.alt);cat(id,b.id);cat(ad,b.ad);cat(contigs,p.contigs);o+=b.pos.length;}
  return {block:{pos,ref,alt,id,gt,gts,dp,gq,ad},contigs};
}
const raf=(f:()=>void):number=>typeof requestAnimationFrame==='function'?requestAnimationFrame(f):(setTimeout(f,16) as unknown as number);
const caf=(h:number)=>typeof cancelAnimationFrame==='function'?cancelAnimationFrame(h):clearTimeout(h);
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export class GenomeViewer {
  readonly element:HTMLElement;
  private root=document.createElement('div');private scroll=document.createElement('div');private spacer=document.createElement('div');
  private cv={m:document.createElement('canvas'),g:document.createElement('canvas'),s:document.createElement('canvas'),c:document.createElement('canvas'),h:document.createElement('canvas'),f:document.createElement('canvas')};private legend=document.createElement('div');private open_=false;
  private opts:Required<Pick<GenomeViewerOptions,'color'|'proportional'|'cellWidth'|'rowHeight'|'theme'>>&GenomeViewerOptions;
  private worker:GenomeWorker;private renderer=new MatrixRenderer();private st=defaultState();
  private cohort:Cohort|null=null;private stats:{mean:Float32Array;covered:Float32Array}={mean:new Float32Array(0),covered:new Float32Array(0)};private cstats:Float32Array=new Float32Array(0);
  private rows:number[]=[];private cols:number[]=[];private vars?:Vars;private frame=0;private disposed=false;private rev=0;private lrev=0;
  private tb!:ReturnType<typeof buildToolbar>;private menus:ThemedSelects;private detail=document.createElement('div');private focus=document.createElement('div');private live=document.createElement('div');private scrolling=false;private fr=-1;private fc=-1;
  private ro?:ResizeObserver;private listeners=new Map<Ev,Set<(e:any)=>void>>();private off:(()=>void)[]=[];
  constructor(element:HTMLElement,options:GenomeViewerOptions={}){
    this.element=element;
    this.opts={color:'class',proportional:false,cellWidth:12,rowHeight:16,theme:'auto',...options};
    this.st.thresholds=cleanThresholds(options.thresholds??[10,20]);if(!this.st.thresholds.length)this.st.thresholds=[10,20];
    this.worker=new GenomeWorker(options.workerUrl,options.worker!==false);
    const r=this.root,main=document.createElement('div'),cell=(c:HTMLElement,cls:string)=>{const d=document.createElement('div');d.className='ak-genome-cell '+cls;d.appendChild(c);main.appendChild(d);return d;};
    r.className='ak-viewer ak-genome';r.dataset.theme=this.opts.theme;r.setAttribute('role','region');r.setAttribute('aria-label','Cohort exon matrix');
    main.className='ak-genome-main';main.style.cssText=`grid-template-columns:${SW}px minmax(0,1fr);grid-template-rows:${GH}px minmax(0,1fr) ${CH}px`;
    this.tb=buildToolbar(this,options.label,()=>this.menus?.sync());this.tb.el.classList.add('ak-genome-bar');r.appendChild(this.tb.el);
    cell(this.cv.h,'ak-genome-corner');
    cell(this.cv.g,'ak-genome-genes');
    cell(this.cv.s,'ak-genome-samples');
    this.scroll.className='ak-genome-scroll';this.scroll.tabIndex=0;this.scroll.setAttribute('role','group');this.scroll.setAttribute('aria-label','Matrix cells. Arrow keys move, Enter opens details, Escape closes them.');
    this.cv.m.style.cssText='position:sticky;top:0;left:0;display:block';this.cv.m.setAttribute('role','img');this.cv.m.setAttribute('aria-label','Depth matrix, samples by target intervals');
    this.spacer.style.cssText='position:relative;width:0;height:0';this.spacer.appendChild(this.cv.m);this.focus.className='ak-genome-focus';this.focus.hidden=true;this.focus.setAttribute('aria-hidden','true');this.spacer.appendChild(this.focus);this.scroll.appendChild(this.spacer);main.appendChild(this.scroll);
    cell(this.cv.f,'ak-genome-corner');
    cell(this.cv.c,'ak-genome-cohort');
    for(const k of ['g','s','c','h','f'] as const)this.cv[k].setAttribute('aria-hidden','true');
    r.appendChild(main);
    this.detail.className='ak-genome-detail';this.detail.setAttribute('role','region');this.detail.setAttribute('aria-label','Cell details');emptyDetail(this.detail);r.appendChild(this.detail);
    this.legend.className='ak-genome-legend';this.legend.setAttribute('aria-label','Legend');r.appendChild(this.legend);
    this.live.className='ak-live ak-sr-only';this.live.setAttribute('aria-live','polite');r.appendChild(this.live);
    element.appendChild(r);this.menus=new ThemedSelects(r);this.tb.sync();
    if(typeof matchMedia==='function'){const mq=matchMedia('(prefers-color-scheme: dark)'),ch=()=>this.schedule();mq.addEventListener?.('change',ch);this.off.push(()=>mq.removeEventListener?.('change',ch));}
    this.off.push(this.on('state',()=>{if(!this.scrolling)this.tb.sync();}),this.on('load',()=>this.tb.sync()));
    const sc=()=>{this.st.x=this.scroll.scrollLeft;this.st.y=this.scroll.scrollTop;this.schedule();this.scrolling=true;this.emit('state',this.getState());this.scrolling=false;};
    this.scroll.addEventListener('scroll',sc);this.off.push(()=>this.scroll.removeEventListener('scroll',sc));
    const ck=(e:MouseEvent)=>this.click(e);this.scroll.addEventListener('click',ck);this.off.push(()=>this.scroll.removeEventListener('click',ck));
    const kd=(e:KeyboardEvent)=>this.key(e);this.scroll.addEventListener('keydown',kd);this.off.push(()=>this.scroll.removeEventListener('keydown',kd));
    if(typeof ResizeObserver!=='undefined'){this.ro=new ResizeObserver(()=>this.schedule());this.ro.observe(this.scroll);}
  }
  on<K extends Ev>(type:K,fn:(e:GenomeEvents[K])=>void):()=>void{let s=this.listeners.get(type);if(!s){s=new Set();this.listeners.set(type,s);}s.add(fn);return ()=>{s!.delete(fn);};}
  private emit<K extends Ev>(type:K,e:GenomeEvents[K]){for(const f of [...(this.listeners.get(type)||[])])try{f(e);}catch{}}
  private get dark(){const t=this.opts.theme;return t==='dark'||(t==='auto'&&typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches);}
  private get vw(){return this.scroll.clientWidth||600;}
  private get vh(){return this.scroll.clientHeight||300;}
  private view():MatrixView{
    const c=this.cohort!,sel=new Set<number>(),n=c.samples,p=this.st.pinned===null?-1:n.indexOf(this.st.pinned);
    for(const s of this.st.selected){const i=n.indexOf(s);if(i>=0)sel.add(i);}
    return {cohort:c,rows:this.rows,cols:this.cols,mode:this.st.mode,color:this.opts.color,thresholds:this.st.thresholds,variants:this.vars?.block,x:this.st.x,y:this.st.y,cw:this.opts.cellWidth,rh:this.opts.rowHeight,proportional:this.opts.proportional,dark:this.dark,selected:sel,pinned:p,theme:this.theme()};
  }
  private theme():Chrome{
    const d=chrome(this.dark),cs=typeof getComputedStyle==='function'?getComputedStyle(this.root):undefined;if(!cs)return d;
    const g=(k:string,f:string)=>cs.getPropertyValue(k).trim()||f;
    return {bg:g('--ak-bg',d.bg),ink:g('--ak-ink',d.ink),muted:g('--ak-muted',d.muted),line:g('--ak-line',d.line),accent:g('--ak-accent',d.accent),font:cs.fontFamily||d.font};
  }
  private schedule(){if(this.disposed||this.frame)return;this.frame=raf(()=>{this.frame=0;this.draw();});}
  private draw(){
    if(this.disposed||!this.cohort)return;
    try{
      const v=this.view(),w=this.vw,h=this.vh,xs=columnX(v);
      this.spacer.style.width=xs[xs.length-1]+'px';this.spacer.style.height=Math.max(h,this.rows.length*v.rh)+'px';
      const r=this.renderer;r.matrix(this.cv.m,v,w,h);r.genes(this.cv.g,v,w,GH);r.samples(this.cv.s,v,SW,h,this.stats);r.cohort(this.cv.c,v,w,CH,this.cstats);r.corner(this.cv.h,v,SW,GH,true);r.corner(this.cv.f,v,SW,CH,false);this.place(v,xs);this.legendFor(v);
    }catch(e){this.emit('error',e as Error);}
  }
  private legendKey='';
  private legendFor(v:MatrixView){
    const d=v.mode==='depth',t=v.thresholds,k=`${d}${v.dark}${t}`;if(k===this.legendKey)return;this.legendKey=k;
    const pal=d?depthColors(v.dark,t.length+1):genotypeColors(v.dark),names=d?[`< ${t[0]}x`,...t.slice(0,-1).map((x,i)=>`${x} to ${t[i+1]}x`),`≥ ${t[t.length-1]}x`]:GT_NAMES;
    this.legend.textContent='';
    names.forEach((n,i)=>{const s=document.createElement('span'),sw=document.createElement('i');sw.style.background=pal[i];s.append(sw,n);this.legend.appendChild(s);});
    if(d){const s=document.createElement('span');s.textContent='| black tick: affected (PED)';this.legend.appendChild(s);}
  }
  private reorder(){if(this.cohort){const o=this.rows.join();this.rows=order(this.cohort,this.st,this.stats);if(o!==this.rows.join()&&this.fr>=0){this.fr=-1;this.closeDetail();}if(this.fr>=this.rows.length)this.fr=this.rows.length-1;if(this.fr<0)this.closeDetail();}}
  private refresh(emit=true){this.reorder();this.schedule();if(emit)this.emit('state',this.getState());}
  private restats(){if(!this.cohort)return;this.stats=statsFor(this.cohort,this.st.thresholds);this.cstats=cohortStats(this.cohort,this.st.thresholds);}
  async load(src:GenomeSources):Promise<void>{
    const my=++this.lrev;++this.rev;let c:Cohort;
    try{c=await this.worker.load({...src,...(this.opts.fetchInit&&!src.fetchInit?{fetchInit:this.opts.fetchInit}:{}),...(this.opts.allowOrigins&&!src.allowOrigins?{allowOrigins:this.opts.allowOrigins}:{})});}
    catch(e){if(abort(e)||my!==this.lrev||this.disposed)return;this.emit('error',e as Error);throw e;}
    if(my!==this.lrev||this.disposed)return;
    this.cohort=c;this.vars=undefined;this.st={...defaultState(),thresholds:this.st.thresholds,sort:this.st.sort,descending:this.st.descending};
    this.fr=this.fc=-1;this.closeDetail();this.cols=c.columns.map((_,i)=>i);this.restats();this.reorder();this.scroll.scrollLeft=0;this.scroll.scrollTop=0;
    this.emit('load',c);if(c.warnings.length)this.emit('warning',[...c.warnings]);
    if(this.opts.mode==='variant')this.emit('warning',['Variant mode needs a gene selection.']);
    this.refresh();
  }
  /** Shows the columns of the named genes (case-insensitive); unknown names raise a warning and an all-unknown list leaves the view unchanged. */
  showGenes(symbols:string[]|null):Promise<void>{return this.apply(symbols,this.st.mode);}
  setMode(m:'depth'|'variant'):Promise<void>{return this.apply(this.st.genes,m);}
  private async apply(symbols:string[]|null,mode:'depth'|'variant'):Promise<void>{
    const c=this.cohort;if(symbols&&!symbols.length)symbols=null;
    if(mode==='variant'&&!symbols){
      if(this.st.mode==='variant'&&symbols===null&&this.st.genes){this.emit('warning',['Variant mode needs a gene selection; back to depth mode.']);mode='depth';symbols=null;}
      else throw new Error('Variant mode needs a gene selection.');
    }
    if(!c){this.st.genes=symbols;this.st.mode=mode;return;}
    let cols:number[],names:string[]|null=null;
    if(symbols){
      const r=columnsFor(c,symbols);
      if(r.unknown.length)this.emit('warning',[`Unknown gene(s): ${r.unknown.join(', ')}`]);
      if(!r.cols.length)return;
      cols=r.cols;const have=new Map<string,string>();for(const j of cols){const g=c.columns[j].gene!;have.set(g.toUpperCase(),g);}
      names=[];for(const s of symbols){const g=have.get(s.toUpperCase());if(g&&!names.includes(g))names.push(g);}
    }else cols=c.columns.map((_,i)=>i);
    const my=++this.rev;let vars:Vars|undefined;
    if(mode==='variant'){
      try{vars=await this.query(names!,cols,my);}catch(e){if(abort(e)||my!==this.rev)return;this.emit('error',e as Error);throw e;}
      if(!vars||my!==this.rev||this.disposed)return;
      this.cols=Array.from({length:vars.block.pos.length},(_,i)=>i);
    }else this.cols=cols;
    this.fr=this.fc=-1;this.closeDetail();this.vars=vars;this.st.genes=names;this.st.mode=mode;this.st.x=this.st.y=0;this.scroll.scrollLeft=0;this.scroll.scrollTop=0;this.refresh();
  }
  private async query(genes:string[],cols:number[],my:number):Promise<Vars|undefined>{
    const c=this.cohort!,parts:Vars[]=[],w:string[]=[];let total=0;
    for(const g of genes){
      const t=c.genes?.get(g.toUpperCase());let contig:string,s:number,e:number;
      if(t){contig=t.contig;s=Math.min(...t.exons.map(x=>x[0]));e=Math.max(...t.exons.map(x=>x[1]));}
      else{const own=cols.filter(j=>c.columns[j].gene===g).map(j=>c.columns[j].interval);contig=own[0].contig;s=Math.min(...own.map(x=>x.start));e=Math.max(...own.map(x=>x.end));}
      const r=await this.worker.variants(contig,s,e,CAP);if(my!==this.rev)return undefined;
      total+=r.total;cat(w,r.warnings);parts.push({block:r.block,contigs:Array.from(r.block.pos,()=>contig)});
    }
    let v=concat(parts,c.samples.length);
    if(v.block.pos.length>CAP){const k=CAP,ns=c.samples.length,b=v.block;v={block:{pos:b.pos.slice(0,k),ref:b.ref.slice(0,k),alt:b.alt.slice(0,k),id:b.id.slice(0,k),gt:b.gt.slice(0,k*ns),gts:b.gts.slice(0,k*ns),dp:b.dp.slice(0,k*ns),gq:b.gq.slice(0,k*ns),ad:b.ad.slice(0,k*ns)},contigs:v.contigs.slice(0,k)};}
    if(total>CAP)w.push(`${total} variants in range, showing the first ${CAP}`);
    if(w.length)this.emit('warning',dedupe(w));
    return v;
  }
  setThresholds(t:number[]):void{
    const n=cleanThresholds(t);if(!n.length){this.emit('warning',['Thresholds need at least one positive number.']);return;}
    this.st.thresholds=n;this.restats();this.refresh();
  }
  setOptions(o:Partial<GenomeViewerOptions>):void{
    const {thresholds,mode,worker:_w,workerUrl:_u,...rest}=o;Object.assign(this.opts,rest);
    if(o.theme)this.root.dataset.theme=o.theme;
    if(thresholds)this.setThresholds(thresholds);
    if(mode&&mode!==this.st.mode)this.setMode(mode).catch(()=>{});
    this.schedule();
  }
  sortSamples(k:SortKey,descending=defaultDescending(k)):void{this.st.sort=k;this.st.descending=descending;this.refresh();}
  filterSamples(text:string):void{this.st.filter=text;this.refresh();}
  pinSample(name:string|null):void{this.st.pinned=name!==null&&this.cohort?.samples.includes(name)?name:null;this.refresh();}
  selectSamples(names:string[]):void{
    const have=new Set(this.cohort?.samples||[]);this.st.selected=dedupe(names).filter(n=>have.has(n));
    this.emit('selectionchange',[...this.st.selected]);this.refresh();
  }
  getState():GenomeState{const s=this.st;return {...s,genes:s.genes&&[...s.genes],thresholds:[...s.thresholds],selected:[...s.selected]};}
  async setState(s:Partial<GenomeState>):Promise<void>{
    const st=this.st;
    if(s.genes!==undefined||s.mode)await this.apply(s.genes!==undefined?s.genes:st.genes,s.mode??st.mode);
    if(s.thresholds){const n=cleanThresholds(s.thresholds);if(n.length)st.thresholds=n;}
    if(s.sort)st.sort=s.sort;if(s.descending!==undefined)st.descending=s.descending;if(s.filter!==undefined)st.filter=s.filter;
    if(s.pinned!==undefined)st.pinned=s.pinned!==null&&this.cohort?.samples.includes(s.pinned)?s.pinned:null;
    if(s.selected){const have=new Set(this.cohort?.samples||[]),n=dedupe(s.selected).filter(x=>have.has(x));if(n.join('\0')!==st.selected.join('\0')){st.selected=n;this.emit('selectionchange',[...n]);}}
    this.restats();this.reorder();
    if(s.x!==undefined||s.y!==undefined){if(s.x!==undefined)st.x=s.x;if(s.y!==undefined)st.y=s.y;this.scroll.scrollLeft=st.x;this.scroll.scrollTop=st.y;}
    this.refresh();
  }
  getCohort():Cohort|null{return this.cohort;}
  private click(e:MouseEvent){
    const c=this.cohort;if(!c)return;
    const b=this.cv.m.getBoundingClientRect(),h=this.renderer.hit(this.view(),e.clientX-b.left,e.clientY-b.top);if(!h)return;
    this.fr=this.rows.indexOf(h.row);this.fc=this.cols.indexOf(h.col);this.scroll.focus({preventScroll:true});
    const cell=this.cell(h.row,h.col);if(cell){this.emit('cellclick',cell);this.open(cell);}this.schedule();
  }
  private open(cell:GenomeCell){fillDetail(this.detail,cell,this.cohort?.ped.get(cell.sample),()=>this.closeDetail());this.open_=true;}
  private closeDetail(){this.open_=false;emptyDetail(this.detail);}
  private place(v:MatrixView,xs:Float64Array){
    const f=this.focus,ok=this.fr>=0&&this.fc>=0&&this.fr<this.rows.length&&this.fc<this.cols.length;f.hidden=!ok;if(!ok)return;
    f.style.cssText=`left:${xs[this.fc]}px;top:${this.fr*v.rh}px;width:${Math.max(1,xs[this.fc+1]-xs[this.fc])}px;height:${v.rh}px`;
  }
  private key(e:KeyboardEvent){
    if(!this.cohort)return;
    if(e.key==='Escape'){if(this.open_){this.closeDetail();e.preventDefault();}return;}
    const nr=this.rows.length,nc=this.cols.length,d:Record<string,[number,number]>={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
    if(e.key==='Enter'){if(this.fr<0||this.fc<0)return;const c=this.cell(this.rows[this.fr],this.cols[this.fc]);if(c){this.emit('cellclick',c);this.open(c);}e.preventDefault();return;}
    const m=d[e.key];if(!m||!nr||!nc)return;e.preventDefault();
    if(this.fr<0||this.fc<0){this.fr=Math.min(nr-1,Math.max(0,Math.floor(this.st.y/this.opts.rowHeight)));this.fc=0;const xs=columnX(this.view());while(this.fc<nc-1&&xs[this.fc+1]<=this.st.x)this.fc++;}
    else{this.fr=Math.max(0,Math.min(nr-1,this.fr+m[0]));this.fc=Math.max(0,Math.min(nc-1,this.fc+m[1]));}
    const v=this.view(),xs=columnX(v),x0=xs[this.fc],x1=xs[this.fc+1],y0=this.fr*v.rh,y1=y0+v.rh,sc=this.scroll;
    if(x0<sc.scrollLeft)sc.scrollLeft=x0;else if(x1>sc.scrollLeft+this.vw)sc.scrollLeft=x1-this.vw;
    if(y0<sc.scrollTop)sc.scrollTop=y0;else if(y1>sc.scrollTop+this.vh)sc.scrollTop=y1-this.vh;
    const c=this.cell(this.rows[this.fr],this.cols[this.fc]);
    if(c){this.live.textContent=`${c.sample}, ${c.column.gene?c.column.gene+(c.column.exons.length?' exon '+c.column.exons.join(','):''):`${c.column.interval.contig}:${c.column.interval.start+1}`}, ${c.variant?'GT '+(c.variant.gts||'.'):'depth '+(Number.isFinite(c.depth)?c.depth.toFixed(1):'n/a')}`;if(this.open_)this.open(c);}
    this.schedule();
  }
  private cell(r:number,j:number):GenomeCell|null{
    const c=this.cohort!,sample=c.samples[r],nc=c.columns.length;
    if(this.st.mode==='variant'){
      const v=this.vars!,b=v.block,ns=c.samples.length,k=j*ns+r,pos=b.pos[j];if(pos===undefined)return null;
      const contig=v.contigs[j],col=c.columns.find(x=>normContig(x.interval.contig)===normContig(contig)&&x.interval.start<pos&&x.interval.end>=pos);
      const column:Column=col??{interval:{contig,start:pos-1,end:pos-1+Math.max(1,b.ref[j].length)},exons:[],group:0};
      const ci=col?c.columns.indexOf(col):-1;
      return {sample,column,depth:ci>=0?c.depth[r*nc+ci]:NaN,variant:{pos,ref:b.ref[j],alt:b.alt[j],id:b.id[j],gt:b.gt[k],gts:b.gts[k],dp:b.dp[k],gq:b.gq[k],ad:b.ad[k]}};
    }
    const column=c.columns[j];if(!column)return null;
    const out:GenomeCell={sample,column,depth:c.depth[r*nc+j]};
    if(c.bases&&c.thresholds.length){const nt=c.thresholds.length,len=Math.max(1,column.interval.end-column.interval.start);out.bases=c.thresholds.map((threshold,t)=>({threshold,fraction:c.bases![(r*nc+j)*nt+t]/len}));}
    return out;
  }
  exportTsv():string{
    const c=this.cohort;if(!c)return 'sample\n';
    const v=this.view(),nc=c.columns.length,ns=c.samples.length,lines:string[]=[];
    const lab=(j:number)=>{
      if(v.mode==='variant'){const b=this.vars!.block,ct=this.vars!.contigs[j];return `var:${b.id[j]&&b.id[j]!=='.'?b.id[j]:b.ref[j]+'>'+b.alt[j]} ${ct}:${b.pos[j]}-${b.pos[j]+Math.max(1,b.ref[j].length)-1}`;}
      const x=c.columns[j],i=x.interval;return `${x.gene??'-'}:ex${x.exons.length?x.exons.join(','):'-'} ${i.contig}:${i.start+1}-${i.end}`;
    };
    lines.push(['sample',...v.cols.map(lab)].join('\t'));
    for(const r of v.rows)lines.push([c.samples[r],...v.cols.map(j=>v.mode==='variant'?this.vars!.block.gts[j*ns+r]||'.':c.depth[r*nc+j].toFixed(1))].join('\t'));
    return lines.join('\n')+'\n';
  }
  async exportPng():Promise<Blob>{
    if(!this.cohort)throw new Error('Nothing loaded.');
    this.draw();
    const d=pixelRatio(),w=SW+this.vw,h=GH+this.vh+CH,cv=document.createElement('canvas');cv.width=Math.round(w*d);cv.height=Math.round(h*d);
    const ctx=cv.getContext('2d');if(!ctx)throw new Error('PNG export failed.');
    ctx.scale(d,d);ctx.fillStyle=this.theme().bg;ctx.fillRect(0,0,w,h);
    const put=(c:HTMLCanvasElement,x:number,y:number,cw:number,ch:number)=>ctx.drawImage(c,x,y,cw,ch);
    put(this.cv.h,0,0,SW,GH);put(this.cv.f,0,GH+this.vh,SW,CH);put(this.cv.g,SW,0,this.vw,GH);put(this.cv.s,0,GH,SW,this.vh);put(this.cv.m,SW,GH,this.vw,this.vh);put(this.cv.c,SW,GH+this.vh,this.vw,CH);
    return new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('PNG export failed.')),'image/png'));
  }
  destroy():void{
    if(this.disposed)return;this.disposed=true;
    if(this.frame)caf(this.frame);this.frame=0;this.ro?.disconnect();for(const f of this.off)f();this.off=[];
    this.worker.destroy();this.tb.destroy();this.menus.destroy();this.listeners.clear();this.root.remove();this.cohort=null;this.vars=undefined;
  }
}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export const createGenomeViewer=(el:HTMLElement,opts?:GenomeViewerOptions):GenomeViewer=>new GenomeViewer(el,opts);
