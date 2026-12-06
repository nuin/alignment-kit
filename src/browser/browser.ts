import {prepareCanvas} from '../canvas';
import {BrowserTrackError,fileName,FIX,isAbort,startsWith} from '../formats/errors';
import {Assembly,sequenceTrack} from './assembly';
import {readColors,type Colors} from './colors';
import {fileOf,resolveTrack,resolveTracks} from './config';
import type {TrackData} from './data/types';
import {frame,h,num} from './dom';
import {drawRuler} from './draw/ruler';
import {footer,type Footer,type LegendGroup} from './footer';
import {needsFetch,padWindow,READS_MAX,type TrackInfo} from './host';
import {formatLocus,parseLocus} from './locus';
import {clampView,fromLocus,pan,scaleText,spanText,toLocus,zoom,type View} from './nav';
import {CanvasPainter} from './painter';
import {Panels,THEMES,toolbar,type Theme,type Toolbar} from './toolbar';
import {ITEMS,TrackView} from './track-view';
import type {BrowserConfig,BrowserState,Locus,ResolvedTrack,TrackInput,TrackType} from './types';
import {BrowserWorker} from './worker-client';
export interface BrowserEvents{locus:Locus;select:{trackId:string;item:Record<string,unknown>};error:BrowserTrackError;state:BrowserState}
/** Default visibility windows in bases: a wider view shows a zoom message in place of the data. */
const WINDOW:Partial<Record<TrackType,number>>={feature:5_000_000,variant:1_000_000,alignment:30_000};
/** Bases show at this many bases per pixel or closer. */
const SEQ_BP_PER_PX=2;
/** The center line is one base wide from this many pixels per base. */
const COL_PX=7;
/** The single keys of UI spec section 7 that this module handles. They act while focus is inside the root, outside a text field, with no panel open. Left and Right stay with a command box, which they scroll. */
const KEYS:Record<string,'left'|'right'|'in'|'out'|'locus'|'keys'>={ArrowLeft:'left',ArrowRight:'right','+':'in','-':'out','/':'locus','?':'keys'};
const media=(q:string):MediaQueryList|undefined=>typeof matchMedia==='function'?matchMedia(q):undefined;
const todo=():never=>{throw new Error('not implemented');};
type OnProgress=(read:number,total:number)=>void;
/** An open that started before its track had a view: the promise, the last progress it reported and where to send the next. */
interface Opening{p:Promise<TrackInfo>;at?:[number,number];on?:OnProgress}
/** What `createBrowser` loads before the view exists. */
interface Boot{worker:BrowserWorker;asm:Assembly;taken:Set<string>;tracks:{t:ResolvedTrack|BrowserTrackError;input?:TrackInput;open?:Opening}[]}
type Fn=(v:never)=>void;
/** A linear genome browser in one element. Make it with `createBrowser`. */
export class GenomeBrowser{
  private root:HTMLElement;private lane:HTMLElement;private list:HTMLElement;private ruler:HTMLElement;private head:HTMLCanvasElement;private center:HTMLElement;private tag:HTMLElement;
  private tb:Toolbar;private ft:Footer;private panels:Panels;private cursor?:[HTMLElement,HTMLElement,HTMLElement];
  private worker:BrowserWorker;private asm:Assembly;private taken:Set<string>;private tracks:TrackView[]=[];
  private view:View;private colors:Colors;private theme:Theme;
  private subs=new Map<string,Set<Fn>>();private early:BrowserTrackError[]|undefined=[];private queued=false;private dead=false;private off:(()=>void)[]=[];
  private depth=new WeakMap<TrackData,number>();private ptrs=new Map<number,number>();private drag?:{x:number;v:View};private pinch?:{d:number;at:number;v:View};
  /** @internal Use `createBrowser`. */
  constructor(private el:HTMLElement,private config:BrowserConfig,boot:Boot){
    this.worker=boot.worker;this.asm=boot.asm;this.taken=boot.taken;this.theme=config.theme??'auto';
    const c0=this.asm.contigs[0],first=(config.locus?parseLocus(config.locus,this.asm):undefined)??{contig:c0.name,start:1,end:Math.max(1,c0.length)};
    this.view=fromLocus(first);
    const root=this.root=h('div','ak-browser',{'data-theme':this.theme,'data-pointer':media('(pointer:coarse)')?.matches?'coarse':'fine'});
    this.panels=new Panels(root);
    this.tb=toolbar(this.panels,{go:t=>{const l=parseLocus(t,this.asm);if(l)this.setView(fromLocus(l));return !!l;},zoom:f=>this.zoomBy(f),panel:()=>{},theme:()=>this.setTheme(THEMES[(THEMES.indexOf(this.theme)+1)%THEMES.length])},this.theme);
    this.ft=footer();
    const name=h('span','gb:semibold gb:truncate'),len=h('span','gb:text-xs gb:text-muted gb:truncate');
    this.head=h('canvas','gb:absolute gb:left-0 gb:top-0 gb:pointer-events-none',{'aria-hidden':'true'}) as HTMLCanvasElement;
    this.tag=h('span','ak-tag');this.ruler=h('div','ak-ruler gb:relative gb:h-[24px] gb:bg-bg',undefined,this.tag);
    const hd=h('div','gb:grid gb:bd-t gb:bg-panel',undefined,
      h('div','gb:bd-r gb:flex gb:flex-col gb:justify-center gb:gap-0.5 gb:pl-3 gb:pr-1 gb:min-w-0 gb:overflow-hidden gb:@max-narrow:hidden',{'data-contig':true},h('span','gb:flex gb:items-center gb:gap-1.5 gb:min-w-0',undefined,name),len),
      h('div','gb:relative gb:min-w-0 gb:@max-narrow:col-span-2',undefined,h('div','ak-ruler gb:relative gb:h-[20px]'),this.ruler,this.head));
    hd.style.gridTemplateColumns='var(--ak-gutter) minmax(0,1fr)';this.list=h('div','');this.center=h('div','ak-center');
    this.lane=h('div','gb:relative gb:flex-1 gb:min-w-0',undefined,hd,this.list,this.center);
    root.append(this.tb.el,h('div','gb:flex gb:min-w-0',undefined,this.lane),this.ft.el);
    this.contigCell=()=>{const c=this.asm.contigs.find(x=>x.name===this.view.contig);name.textContent=this.view.contig;len.textContent=c?`${num(c.length)} bp`:'';};
    el.append(root);this.colors=readColors(root);this.wire();
    for(const x of boot.tracks){const tv=this.place(x.t,x.input);if(tv.t&&tv.shown)void this.open(tv,x.open);}
    this.view=clampView(this.view,this.length(),this.width());this.chrome();this.refresh();
    // Errors from before the caller could subscribe are emitted once it can.
    setTimeout(()=>{const q=this.early!;this.early=undefined;for(const e of q)this.emit('error',e);},0);
  }
  private contigCell:()=>void;
  private width():number{return this.ruler.clientWidth;}
  private length():number{return this.asm.contigs.find(c=>c.name===this.view.contig)?.length??0;}
  private emit<K extends keyof BrowserEvents>(type:K,v:BrowserEvents[K]):void{
    if(this.dead)return;if(type==='error'&&this.early){this.early.push(v as BrowserTrackError);return;}
    for(const f of [...this.subs.get(type)??[]])(f as (v:BrowserEvents[K])=>void)(v);
  }
  private listen<T extends EventTarget>(t:T|undefined,type:string,f:(e:never)=>void,o?:AddEventListenerOptions|boolean):void{
    if(!t)return;const a=(o===undefined?[type,f]:[type,f,o]) as [string,EventListener];t.addEventListener(...a);this.off.push(()=>t.removeEventListener(...a));
  }
  /** The x of a pointer in the data area, in px from its left edge. */
  private x(e:{clientX:number}):number{return e.clientX-this.ruler.getBoundingClientRect().left;}
  private wire():void{
    const root=this.root,lane=this.lane,ruler=this.ruler;
    this.listen(root,'pointerdown',(e:PointerEvent)=>{root.dataset.pointer=e.pointerType==='touch'?'coarse':'fine';if(e.pointerType==='touch')this.point();this.panels.outside(e.target);},true);
    this.listen(root,'keydown',(e:KeyboardEvent)=>{
      if(e.key==='Escape'){if(this.panels.close())e.preventDefault();return;}
      const t=e.target as HTMLElement,k=KEYS[e.key];
      if(!k||e.ctrlKey||e.metaKey||e.altKey||this.panels.has()||t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable||(k==='left'||k==='right')&&t.closest('.ak-cmd'))return;
      e.preventDefault();const s=this.view.end-this.view.start;
      if(k==='left'||k==='right')this.setView(pan(this.view,(k==='left'?-0.1:0.1)*s,this.length(),this.width()));
      else if(k==='in'||k==='out')this.zoomBy(k==='in'?2:0.5);
      else if(k==='locus'){this.tb.input.focus();this.tb.input.select();}
      else this.tb.keys();
    });
    // Drag pans; two pointers zoom around their first midpoint.
    this.listen(lane,'pointerdown',(e:PointerEvent)=>{
      const t=e.target as Element;if(e.button!==0||!t.closest('.ak-body')||t.closest('button,a,input,code,[role=alert]'))return;
      this.ptrs.set(e.pointerId,e.clientX);try{lane.setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}
      const xs=[...this.ptrs.values()];this.point();
      if(xs.length===1)this.drag={x:e.clientX,v:this.view};
      else if(xs.length===2){this.drag=undefined;this.pinch={d:Math.abs(xs[0]-xs[1])||1,at:this.x({clientX:(xs[0]+xs[1])/2})/this.width(),v:this.view};}
    });
    this.listen(lane,'pointermove',(e:PointerEvent)=>{
      if(!this.ptrs.has(e.pointerId)){if(!this.ptrs.size)this.point(e);return;}
      this.ptrs.set(e.pointerId,e.clientX);const W=this.width(),xs=[...this.ptrs.values()];
      if(this.pinch&&xs.length===2)this.setView(zoom(this.pinch.v,(Math.abs(xs[0]-xs[1])||1)/this.pinch.d,this.pinch.at,this.length(),W));
      else if(this.drag){const v=this.drag.v;this.setView(pan(v,(this.drag.x-e.clientX)*(v.end-v.start)/W,this.length(),W));}
    });
    const up=(e:PointerEvent)=>{this.ptrs.delete(e.pointerId);this.drag=this.pinch=undefined;};
    this.listen(lane,'pointerup',up);this.listen(lane,'pointercancel',up);this.listen(lane,'pointerleave',()=>this.point());
    this.listen(lane,'dblclick',(e:MouseEvent)=>{if((e.target as Element).closest('.ak-body')&&!(e.target as Element).closest('button,[role=alert]'))this.zoomBy(2,this.x(e)/this.width());});
    this.listen(lane,'wheel',(e:WheelEvent)=>{
      const W=this.width(),s=this.view.end-this.view.start;
      if(e.ctrlKey||e.metaKey){e.preventDefault();this.zoomBy(Math.exp(-e.deltaY*0.002),Math.max(0,Math.min(1,this.x(e)/W)));}
      else if(Math.abs(e.deltaX)>Math.abs(e.deltaY)&&!(e.target as Element).closest('.ak-cmd')){e.preventDefault();this.setView(pan(this.view,e.deltaX*s/W,this.length(),W));}
    },{passive:false});
    // A drag on the ruler zooms to the region under it.
    let from:number|undefined,sel:HTMLElement|undefined;const end=()=>{from=undefined;sel?.remove();sel=undefined;};
    this.listen(ruler,'pointerdown',(e:PointerEvent)=>{if(e.button!==0)return;from=this.x(e);try{ruler.setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}e.preventDefault();});
    this.listen(ruler,'pointermove',(e:PointerEvent)=>{
      if(from===undefined)return;const W=this.width(),x=Math.max(0,Math.min(W,this.x(e)));
      if(!sel)ruler.append(sel=h('div','gb:absolute gb:inset-y-0 gb:bg-accent-soft gb:bd-l gb:bd-r',{'data-sel':true}));
      sel.style.left=Math.min(from,x)+'px';sel.style.width=Math.abs(x-from)+'px';
    });
    this.listen(ruler,'pointerup',(e:PointerEvent)=>{
      if(from===undefined)return;const W=this.width(),x=Math.max(0,Math.min(W,this.x(e))),a=Math.min(from,x),z=Math.max(from,x),v=this.view,k=(v.end-v.start)/W;end();
      if(z-a>=3)this.setView({contig:v.contig,start:v.start+a*k,end:v.start+z*k});
    });
    this.listen(ruler,'pointercancel',end);
    this.listen(media('(prefers-color-scheme: dark)'),'change',()=>this.recolor());
    if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(()=>{this.setView(this.view);this.refresh();});ro.observe(this.ruler);this.off.push(()=>ro.disconnect());}
  }
  /** Moves the pointer line and its readout to the pointer, or removes them: without an event, with a touch pointer, with a coarse root, or outside the data area. */
  private point(e?:PointerEvent):void{
    const W=this.width(),x=e?this.x(e):-1;
    if(!e||e.pointerType==='touch'||this.root.dataset.pointer==='coarse'||x<0||x>W||!(W>0)){this.cursor?.forEach(c=>c.remove());this.cursor=undefined;this.ft.pos('');return;}
    if(!this.cursor){const b=h('b','');this.cursor=[h('div','ak-cursor gb:@max-narrow:hidden'),h('div','ak-tip gb:@max-narrow:hidden',{role:'tooltip'},b),b];this.lane.append(this.cursor[0],this.cursor[1]);}
    const at=String(x/W),v=this.view,p=num(Math.min(Math.floor(v.start+(v.end-v.start)*x/W),Math.ceil(v.end)-1)+1),[line,tip,b]=this.cursor;
    line.style.setProperty('--ak-at',at);tip.style.setProperty('--ak-at',at);tip.style.top=e.clientY-this.lane.getBoundingClientRect().top+12+'px';b.textContent=p;this.ft.pos(`${v.contig}:${p}`);
  }
  private zoomBy(f:number,at=0.5):void{this.setView(zoom(this.view,f,at,this.length(),this.width()));}
  private setView(v:View):void{
    if(this.dead)return;const n=clampView(v,v.contig===this.view.contig?this.length():this.asm.contigs.find(c=>c.name===v.contig)?.length??0,this.width()),o=this.view;
    if(n.contig===o.contig&&n.start===o.start&&n.end===o.end)return;
    this.view=n;this.chrome();this.emit('locus',toLocus(n));this.refresh();
  }
  private setTheme(t:Theme):Theme{this.theme=t;this.root.dataset.theme=t;this.tb.theme(t);this.recolor();return t;}
  private recolor():void{this.colors=readColors(this.root);this.refresh();}
  /** The text around the canvases, which follows the view at once: locus field, span chip, contig cell, center line and tag, scale. */
  private chrome():void{
    const v=this.view,W=this.width(),s=v.end-v.start,c=(v.start+v.end)/2,sort=this.tracks.find(t=>t.type==='alignment'&&t.options.sortBy)?.options.sortBy;
    this.tb.locus(formatLocus(toLocus(v)),spanText(Math.round(s)));this.contigCell();
    this.tag.textContent=num(Math.floor(c)+1)+(sort?`, sorted by ${sort}`:'');
    const col=W>0&&W/s>=COL_PX,st=this.center.style;
    if(col){this.center.setAttribute('data-col','');st.setProperty('--ak-cols',String(+s.toFixed(3)));st.setProperty('--ak-at',String(+((Math.floor(c)-v.start)/s).toFixed(6)));}
    else{this.center.removeAttribute('data-col');st.removeProperty('--ak-cols');st.removeProperty('--ak-at');}
    this.ft.scale(W>0?scaleText(s,W):'');
  }
  private refresh():void{if(this.queued||this.dead)return;this.queued=true;frame(()=>{this.queued=false;if(!this.dead)this.paint();});}
  /** One frame: the ruler, then each track from the data it holds, with a fetch for each track whose data no longer covers the view. */
  private paint():void{
    const W=this.width();if(!(W>0))return;
    const v=this.view,len=this.length(),win={contig:v.contig,start:v.start,end:v.end,width:W};
    drawRuler(new CanvasPainter(prepareCanvas(this.head,W,44)),win,44,this.colors,{contigLength:len});
    const groups:LegendGroup[]=[];
    for(const t of this.tracks){if(!t.shown)continue;this.update(t,W,len);if(t.legend.length)groups.push({name:t.name,keys:t.legend,unit:t.type==='variant'?'records':'features',how:t.options.summary??'mean'});}
    this.ft.legend(groups,this.colors);
  }
  private count(d:TrackData):number{
    const v=this.view,inn=(s:number,e:number)=>e>v.start&&s<v.end;let n=0;
    if(d.type==='feature'){for(const f of d.features)if(inn(f.start,f.end))n++;}
    else if(d.type==='variant'){for(let i=0;i<d.at.start.length;i++)if(inn(d.at.start[i],Math.max(d.at.end[i],d.at.start[i]+1)))n++;}
    else if(d.type==='alignment'){for(let i=0;i<d.batch.n;i++)if(inn(d.batch.start[i],d.batch.end[i]))n++;}
    return n;
  }
  private update(tv:TrackView,W:number,len:number):void{
    const v=this.view,span=v.end-v.start,bpp=span/W,type=tv.type,win={contig:v.contig,start:v.start,end:v.end,width:W};
    if(tv.nomap&&tv.errFor!==v.contig&&tv.t){
      const f=fileOf(tv.t);this.fail(tv,new BrowserTrackError('contig',startsWith(f,tv.info!.contigs),FIX.contig(v.contig,f,typeof this.config.assembly?.aliases==='string'),tv.id));tv.errFor=v.contig;
    }
    if(tv.err||!tv.t||!type)return;
    const idle=()=>{if(tv.loading){this.worker.cancel(tv.id);tv.job++;tv.loading=false;tv.pending=undefined;}tv.setLoading(false);};
    const none=type==='variant'?'0 records':type==='alignment'?'depth 0':'0 in view';
    const blank=(text:string,detail?:string,button?:[string,()=>void])=>{idle();tv.setTruncated();tv.setMessage(text,detail,button);tv.draw(undefined,win,this.colors);tv.setSub(detail===undefined?none:undefined);};
    if(tv.opening){tv.setLoading(true);tv.draw(undefined,win,this.colors);return;}
    const w=type==='alignment'?Math.min(tv.options.visibilityWindow??WINDOW.alignment!,READS_MAX):tv.options.visibilityWindow??WINDOW[type],what=ITEMS[type],What=what[0].toUpperCase()+what.slice(1);
    if(type==='sequence'&&bpp>SEQ_BP_PER_PX)return blank('Zoom in to see bases','Blocks show at 2 bp per px or closer, letters at 7 px per base.');
    if(w!==undefined&&span<=w)tv.forced=false;
    if(w!==undefined&&span>w&&!tv.forced||tv.capped===`${v.contig}:${v.start}:${v.end}`){
      const here=`This view is ${spanText(span)}. ${What} show at ${spanText(w??READS_MAX)} or less.`;
      return type==='alignment'?blank('Zoom in to see reads',here,[`Zoom to ${spanText(w!)}`,()=>{const c=(this.view.start+this.view.end)/2;this.setView({contig:this.view.contig,start:c-w!/2,end:c+w!/2});}])
        :blank(`Zoom in to see ${what}`,`${here} Load anyway reads up to 256 MiB.`,['Load anyway',()=>{tv.forced=true;this.refresh();}]);
    }
    tv.capped=undefined;
    const fc=this.asm.fileName(tv.id,v.contig),locus=formatLocus(toLocus(v));
    if(fc===undefined)return blank(`No ${what} in ${locus}`);
    const have=tv.held?.contig===v.contig?tv.held:undefined,now={start:v.start,end:v.end,bpPerPx:bpp};
    if(needsFetch(have,now,type)&&!(tv.pending?.contig===v.contig&&!needsFetch(tv.pending,now,type)))this.load(tv,fc,W,len);
    const d=have?tv.data:undefined;
    tv.setLoading(tv.loading);
    if(!d){tv.setMessage();tv.setTruncated();tv.draw(undefined,win,this.colors);return;}
    const dens=d.type==='feature'?d.mode==='density':d.type==='variant'&&!!d.density,n=this.count(d),counted=type==='feature'||type==='variant'||type==='alignment';
    tv.setMessage(counted&&!dens&&!n?`No ${what} in ${locus}`:undefined);
    tv.setTruncated(d.truncated?(d.type==='feature'?d.count??d.features.length:d.type==='variant'?d.at.start.length:d.type==='alignment'?d.batch.n:0):undefined,()=>this.zoomBy(2));
    tv.draw(d,win,this.colors);
    let more:string|undefined;
    if(dens)more='density';
    else if(d.type==='feature')more=`${num(n)} in view`;
    else if(d.type==='variant')more=`${num(n)} record${n===1?'':'s'}`;
    else if(d.type==='alignment'){let m=this.depth.get(d);if(m===undefined)this.depth.set(d,m=d.cov.depth.reduce((a,b)=>Math.max(a,b),0));more=tv.options.sortBy?`sorted by ${tv.options.sortBy}`:`depth ${num(m)}`;}
    else if(d.type==='signal')more=d.how;
    else more='both strands';
    if(!tv.loading)tv.setSub(more);
  }
  private load(tv:TrackView,contig:string,W:number,len:number):void{
    const v=this.view,bpPerPx=(v.end-v.start)/W,[start,end]=padWindow(v.start,v.end,len,tv.type==='alignment'?READS_MAX:undefined),n=++tv.job,key=`${v.contig}:${v.start}:${v.end}`;
    tv.loading=true;tv.progress=[0,0];tv.pending={contig:v.contig,start,end,bpPerPx};tv.setLoading(true);
    this.worker.fetch({track:tv.id,contig,start,end,bpPerPx,options:tv.options,center:(v.start+v.end)/2},(r,t)=>{if(tv.job===n&&!this.dead){tv.progress=[r,t];tv.setLoading(true);}}).then(d=>{
      if(this.dead||tv.job!==n)return;tv.loading=false;tv.pending=undefined;
      // A result that came back as a zoom request spans the whole job, so it is not held: a zoom-in inside it must fetch.
      if(d.type==='alignment'&&d.zoom){tv.capped=key;tv.data=tv.held=undefined;}
      else{tv.data=d;tv.held={contig:v.contig,start:d.start,end:d.end,bpPerPx,density:d.type==='feature'?d.mode==='density':d.type==='variant'&&!!d.density};}
      this.refresh();
    },e=>{if(this.dead||tv.job!==n||isAbort(e))return;tv.loading=false;tv.pending=undefined;this.fail(tv,e);});
  }
  private fail(tv:TrackView,e:unknown):void{
    const err=e instanceof BrowserTrackError?e:new BrowserTrackError('format',(e as Error)?.message||String(e),FIX.format,tv.id);err.trackId??=tv.id;
    tv.setError(err,this.view.contig,tv.t?fileOf(tv.t):tv.file??tv.name);this.emit('error',err);this.refresh();
  }
  /** Makes the view of a track and lists it. A track that could not be placed shows its error in place; one with `visible: false` is kept without a view in the page. */
  private place(t:ResolvedTrack|BrowserTrackError,input?:TrackInput):TrackView{
    const hooks={retry:(v:TrackView)=>this.retry(v),resized:()=>this.refresh(),menu:()=>{}};
    if(t instanceof BrowserTrackError){
      // An unplaced track is named, and its format error titled, by its file.
      const c=typeof input==='object'?input:{url:input},f=fileName(c.url??c.file),file=f==='<file>'?undefined:f,tv=new TrackView(t.trackId!,c.name??file??'Track',undefined,c,hooks);tv.file=file;this.tracks.push(tv);this.list.append(tv.el);this.fail(tv,t);return tv;
    }
    const tv=new TrackView(t.id,t.name,t,t.options,hooks);this.tracks.push(tv);tv.shown=t.options.visible!==false;
    if(tv.shown)this.list.append(tv.el);return tv;
  }
  private open(tv:TrackView,o?:Opening):Promise<void>{
    const n=++tv.job,on:OnProgress=(r,t)=>{if(tv.job===n&&tv.opening&&!this.dead){tv.progress=[r,t];tv.setLoading(true);}};
    tv.opening=true;tv.progress=o?.at??[0,0];tv.info=undefined;tv.data=tv.held=tv.pending=undefined;this.refresh();
    if(o)o.on=on;
    return (o?o.p:this.worker.open(tv.t!,on)).then(info=>{
      if(this.dead||tv.job!==n)return;tv.opening=false;tv.progress=[0,0];tv.info=info;this.asm.bind(tv.id,info.contigs);
      tv.nomap=info.contigs.length>0&&!info.contigs.some(c=>this.asm.canonical(c)!==undefined);this.refresh();
    },e=>{if(this.dead||tv.job!==n||isAbort(e))return;tv.opening=false;tv.progress=[0,0];this.fail(tv,e);});
  }
  private retry(tv:TrackView):void{tv.clearError();if(tv.info&&!tv.nomap){tv.held=tv.pending=undefined;this.refresh();}else void this.open(tv);}
  /** Adds a track and resolves with its ID once the file is open or its error shows. */
  async addTrack(t:TrackInput):Promise<string>{
    let r:ResolvedTrack|BrowserTrackError;try{r=resolveTrack(t,this.taken);}catch(e){r=e as BrowserTrackError;}
    const tv=this.place(r,t);if(tv.t&&tv.shown)await this.open(tv);
    this.chrome();return tv.id;
  }
  removeTrack(id:string):void{
    const i=this.tracks.findIndex(t=>t.id===id);if(i<0)return;const [tv]=this.tracks.splice(i,1);
    tv.job++;tv.el.remove();this.worker.close(id);this.taken.delete(id);this.chrome();this.refresh();
  }
  /** Moves the view. A string is a locus (`chr1:1,001-2,000`, `chr1:5000`, `chr1`); a `Locus` is 1-based inclusive. The view is clamped to the contig. Throws for a contig the assembly lacks. */
  setLocus(l:string|Locus):void{
    let x:Locus|undefined;
    if(typeof l==='string')x=parseLocus(l,this.asm);
    else{const c=this.asm.canonical(l.contig);if(c!==undefined){const a=Math.max(1,Math.min(l.start,l.end));x={contig:c,start:a,end:Math.max(a,l.start,l.end)};}}
    if(!x)throw new Error(`No contig or feature named ${typeof l==='string'?l:l.contig}`);
    this.setView(fromLocus(x));
  }
  /** The view as a 1-based inclusive locus in whole bases. */
  getLocus():Locus{return toLocus(this.view);}
  getState():BrowserState{return todo();}
  setState(_s:BrowserState):void{todo();}
  exportSession():BrowserConfig{return todo();}
  exportSvg():string{return todo();}
  exportPng(_o?:{ratio?:number}):Promise<Blob>{return todo();}
  /** Subscribes to an event and returns the function that unsubscribes. */
  on<K extends keyof BrowserEvents>(type:K,fn:(v:BrowserEvents[K])=>void):()=>void{
    let s=this.subs.get(type);if(!s)this.subs.set(type,s=new Set());s.add(fn as Fn);return ()=>{s.delete(fn as Fn);};
  }
  destroy():void{
    if(this.dead)return;this.panels.destroy();this.dead=true;for(const f of this.off)f();this.off=[];this.subs.clear();this.worker.destroy();this.root.remove();
  }
}
/**
 * Mounts a browser in `el`. Resolves once the contig list is known: from `assembly.sequence`, else `assembly.chromSizes`, else the first track that lists lengths.
 *
 * Rejects with a `BrowserTrackError` of code `contig` when nothing gives contig lengths, and with the error of the sequence or table that failed to load. Nothing is added to `el` before it resolves.
 */
export async function createBrowser(el:HTMLElement,config:BrowserConfig):Promise<GenomeBrowser>{
  const policy={fetchInit:config.fetchInit,allowOrigins:config.allowOrigins},worker=new BrowserWorker(typeof config.worker==='boolean'?undefined:config.worker,config.worker!==false,policy),taken=new Set<string>();
  try{
    const s=config.assembly?.sequence,seq=s===undefined?undefined:sequenceTrack(s,taken);
    if(seq&&!(typeof s==='object'&&!(s instanceof Blob)&&s.name))seq.name='Sequence';
    const inputs=config.tracks??[],open=(t:ResolvedTrack):Opening=>{const o={} as Opening;o.p=worker.open(t,(r,n)=>{o.at=[r,n];o.on?.(r,n);});o.p.catch(()=>{});return o;};
    const tracks:Boot['tracks']=[...(seq?[{t:seq,open:open(seq)}]:[]),...resolveTracks(inputs,taken).map((t,i)=>({t,input:inputs[i],...(t instanceof BrowserTrackError||t.options.visible===false?{}:{open:open(t)})}))];
    const lengths=(o:Opening)=>({contigs:async()=>(await o.p).lengths??[]});
    const asm=await Assembly.load(config.assembly,tracks.slice(seq?1:0).flatMap(x=>x.open?[lengths(x.open)]:[]),{policy,...(seq?{sequence:lengths(tracks[0].open!)}:{})});
    if(!asm.contigs.length)throw new BrowserTrackError('contig','Neither the assembly nor a track lists contig lengths.','Give assembly.sequence or assembly.chromSizes, or add a track whose file lists contig lengths (BAM, BigWig, BigBed, 2bit, indexed FASTA).');
    worker.assembly({...(seq?{ref:seq.id}:{}),aliases:asm.aliases});
    return new GenomeBrowser(el,config,{worker,asm,taken,tracks});
  }catch(e){worker.destroy();throw e;}
}
