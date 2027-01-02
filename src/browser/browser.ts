import {commandBar,ViewHistory} from './workspace';
import {prepareCanvas} from '../canvas';
import {BrowserTrackError,fileName,FIX,isAbort,startsWith} from '../formats/errors';
import {Assembly,loadTable,sequenceTrack} from './assembly';
import {cytoAt,parseCytobands} from './cytobands';
import {LIGHT,readColors,type Colors} from './colors';
import {checkConfig,fileOf,highlightOf,HL_MAX,leaf,pairFiles,pairNames,resolveNames,resolveTrack,resolveTracks,type ResolvedNames} from './config';
import {gtOrder,gtRowAt,gtRows,type GtView} from './data/gtorder';
import {GT_WORDS,gtName} from './draw/genotypes';
import {insertRange,paired} from './data/pairs';
import type {AlignmentData,FeatureData,GroupKind,SourceFail,TrackData,VariantData} from './data/types';
import type {Feature} from '../formats/gff';
import type {VcfRecord} from '../formats/vcf';
import {frame,h,icon,num} from './dom';
import {download,figurePng,figureSvg,figureSize,labelWidth,stem,type Figure} from './export';
import type {DetailPanel,DetailFor} from './detail';
import {bandOn,changeAt,countsText,groupLabel,maxDepth,tagKey} from './draw/alignment';
import {modsNote,modsText,modView} from './draw/mods';
import {layoutOf,lineTexts,scaleOf,signalRange} from './draw/signal';
import {gtAt} from './draw/genotypes';
import {drawRuler} from './draw/ruler';
import {variantKey as drawKey} from './draw/variant';
import type {Band} from './draw/util';
import {footer,type Footer,type LegendGroup} from './footer';
import {needsFetch,padWindow,READS_MAX,readKey,readName,type TrackInfo} from './host-util';
import {itemsOf,nearest,type Item} from './items';
import {formatLocus,MAXLOC,MAXTEXT,parseLocus,tokens} from './locus';
import {clampView,fromLocus,pan,scaleText,spanText,toLocus,zoom,type View} from './nav';
import {bedpeBad,cytobandRead,err,gtCap,gtNone,gtSvg,line,metaRead,modsBad,modsCut,namesUnavailable,panelLoad,saCut,sourceFailed,sourcesMissing,splitContig,splitFull,splitLong,splitNarrow,splitNone,splitShown,splitSingle,type Msg} from './msg';
import {fold,NAMES,type NamesConfig} from './names';
import {CanvasPainter,drawTrack,lastHit,shift,readout,type DrawOpts,type ViewWindow} from './painter';
import {GT_CELLS} from '../formats/limits';
import {cell,cols,need,PANES_MAX,type Cell,type Pane} from './pane';
import {filesOf,isFiles} from './drop';
import type {SelRow,SelView} from './folders';
import type {LocalFile} from './selector';
import {panelMods,type Loaded,type PanelMods} from './lazy';
import {mergeMeta,parseTrackMeta,type MetaRow} from './trackmeta';
import {applyState,cleanState,localNames,localOf,portable,portableNames,readHash,STATE_KEYS,writeHash} from './session';
import {Panels,THEMES,toolbar,type Theme,type Toolbar} from './toolbar';
import {ITEMS,seqHeight,sigHeight,TrackView,varHeight,type Held} from './track-view';
import {BAND_H_MIN,mateOf,seen,variantRows} from './data/arcs';
import type {BrowserConfig,BrowserState,Highlight,Locus,NameHit,ResolvedTrack,TrackConfig,TrackInput,TrackState,TrackType} from './types';
import {BrowserWorker} from './worker-client';
/** `locus` fires on every view change of the first region, `loci` on every view change of any region, with the locus of each. `state` fires at once when a track changes, 150 ms after the last of a run of view changes, and once per `setState`. */
export interface BrowserEvents{locus:Locus;loci:Locus[];select:{trackId:string;item:Record<string,unknown>};error:BrowserTrackError;state:BrowserState}
/** Default visibility windows in bases: a wider view shows a zoom message in place of the data. */
const WINDOW:Partial<Record<TrackType,number>>={feature:5_000_000,variant:1_000_000,alignment:30_000};
/** Bases show at this many bases per pixel or closer. */
const SEQ_BP_PER_PX=2;
/** The center line is one base wide from this many pixels per base. */
const COL_PX=7;
/** The single keys of UI spec section 7 that this module handles. They act while focus is inside the root, outside a text field, with no panel open. Left and Right stay with a command box, which they scroll. */
const KEYS:Record<string,'left'|'right'|'in'|'out'|'locus'|'keys'|'mark'>={ArrowLeft:'left',ArrowRight:'right','+':'in','-':'out','/':'locus','?':'keys',h:'mark'};
/** The options that only change how the data in hand is drawn; any other change loads the window again. */
const DRAWN=new Set<string>(['colorBy','colorTag','style','min','max','color','softClips','quality','junctions','readHeight','insertMin','insertMax','height','frames','groupContig','modThreshold','modCode','layout','scale','arcs','sampleHeight']);
const media=(q:string):MediaQueryList|undefined=>typeof matchMedia==='function'?matchMedia(q):undefined;
type OnProgress=(read:number,total:number)=>void;
/** An open that started before its track had a view: the promise, the last progress it reported and where to send the next. */
interface Opening{p:Promise<TrackInfo>;at?:[number,number];on?:OnProgress}
/** A highlight as the browser holds it: the locus on a contig of the assembly, and a custom color. */
interface Mark{l:Locus;color?:string}
/** What `createBrowser` loads before the view exists. `marks` is the highlight list to apply: that of the state when there is one, else that of the config. */
/** `cyto` is the read of `assembly.cytobands` and the name of its file: the text, or the error of a read that failed. It never rejects. */
interface Boot{cyto?:[Promise<string|BrowserTrackError>,string];meta?:[Promise<string|BrowserTrackError>,string];marks?:unknown;worker:BrowserWorker;asm:Assembly;taken:Set<string>;ref?:string;locus?:string;locals:LocalFile[];errors:BrowserTrackError[];names?:ResolvedNames;ncfg?:NamesConfig;tracks:{t:ResolvedTrack|BrowserTrackError;input?:TrackInput;open?:Opening}[]}
type Fn=(v:never)=>void;
/** A locus text as regions: one entry per token, `undefined` for a token nothing placed yet; or the refusal line of a text too long to read. */
type Plan={ls:(Locus|undefined)[];toks:string[]}|string;
/** Regions that every token placed, with the name index hits among them. */
interface Land{ls:Locus[];toks:string[];hits:NameHit[]}
/** Whether the variant track `tv` draws its band in every column: arcs not 'off', the track 34 px or taller, and arcs 'on', the latch, or breakends in a column's data. Sets the latch under no arcs option; clears it under 'on' and 'off'. */
const arcBand=(tv:TrackView,cs:{d?:TrackData}[]):boolean=>{
  const a=tv.options.arcs;if(a!==undefined)tv.band=false;else if(cs.some(c=>c.d?.type==='variant'&&(c.d.breakends??0)>0))tv.band=true;
  return a!=='off'&&tv.height>=BAND_H_MIN&&(a==='on'||tv.band);
};
/** The one y range of a track across its columns, and the junction band on in every column when it is on in any. A column without data adds nothing. */
const trackScale=(tv:TrackView,cs:{d?:TrackData;v:ViewWindow}[]):Partial<DrawOpts>=>{
  let lo=1/0,hi=-lo,dp=0,dn=0,fm=0,am=0,jn=false;const ns=tv.t?.sources?.length,rs=ns&&scaleOf(layoutOf(ns,tv.options.layout),tv.options.scale)==='each'?Array.from({length:ns},()=>({min:1/0,max:-1/0})):undefined;
  for(const{d,v}of cs)if(d?.type==='signal'){if(rs)rs.forEach((g,k)=>{const r=signalRange(d,v,k);g.min=Math.min(g.min,r[0]);g.max=Math.max(g.max,r[1]);});else{const r=signalRange(d,v);lo=Math.min(lo,r[0]);hi=Math.max(hi,r[1]);}}
  else if(d?.type==='alignment'){dp=Math.max(dp,maxDepth(d,v));if(bandOn(tv.options,d)){jn=true;for(const n of d.junctions.count)if(n>am)am=n;}}
  else if(d?.type==='feature'){if(tv.options.mode==='density'||d.mode==='density'||!d.features.length)for(const n of d.density??[])if(n>fm)fm=n;}
  else if(d?.type==='variant'&&(tv.options.mode==='density'||!d.records.length))dn=Math.max(dn,...d.density??[]);
  return {range:hi>=lo?{min:lo,max:hi}:undefined,ranges:rs,depthMax:dp||undefined,densityMax:dn||undefined,featureMax:fm||undefined,arcMax:am||undefined,...jn&&{junctions:'on' as const},...tv.type==='variant'&&arcBand(tv,cs)&&{band:true as const}};
};
/** The refusal of `n` regions whose locus text, at its widest, takes `len` characters. */
const longText=(n:number,len:number):string=>`${n} regions need ${num(len)} characters of locus text; a link holds at most ${num(MAXTEXT)}. Close a region or open fewer.`;
/** The refusal of `n` regions in a view `w` px wide, where a column would be under 100 px. */
const narrowText=(n:number,w:number):string=>`${n} regions need ${need(n)} px; the view is ${w} px wide. Close a region or widen the view.`;
/** A linear genome browser in one element. Make it with `createBrowser`. */
export class GenomeBrowser{
  private root:HTMLElement;private lane:HTMLElement;private list:HTMLElement;private ruler:HTMLElement;private ov:HTMLElement;private head:HTMLCanvasElement;
  /** The region header row: in the page above the overview row while there are 2 or more regions. */
  private regs:HTMLElement;
  private tb:Toolbar;private ft:Footer;private panels:Panels;private cursor?:[HTMLElement,HTMLElement,HTMLElement,HTMLElement,HTMLElement];
  private worker:BrowserWorker;private asm:Assembly;private taken:Set<string>;private tracks:TrackView[]=[];
  /** The windows side by side, and the index of the one that keys, the toolbar and the chrome act on. */
  private panes:Pane[];private active=0;private colors:Colors;private theme:Theme;private large:boolean;
  private subs=new Map<string,Set<Fn>>();private early:BrowserTrackError[]|undefined=[];private queued=false;private dead=false;private off:(()=>void)[]=[];
  private row:HTMLElement;private sr:HTMLElement;private ref?:string;private locals:LocalFile[]=[];private hashOn:boolean;private hashTimer?:ReturnType<typeof setTimeout>;private moved?:ReturnType<typeof setTimeout>;private hold=false;private meta=new Map<string,MetaRow>();private mgen=0;private metaErr?:string;private sv:SelView={};private sel?:{tv:TrackView;it:Item;pane:Pane;contig:string};private menuFor?:TrackView;private picker?:{refresh():void};private mods:PanelMods=panelMods();private opens=new Map<string,number>();private pend=new Set<string>();private down?:{tv:TrackView;x:number;y:number;p:Pane};private hp?:Pane;
  private detail?:DetailPanel;private dctx?:{tv:TrackView;f:DetailFor;p:Pane};/** The record of the variant detail's reply, for Open mate; cleared when a detail opens or closes. */private mrec?:VcfRecord;private dseq=0;private dwait=false;private moving?:{tv:TrackView;at:number;others:TrackView[];gap:number;line:HTMLElement;y:number};
  /** The name index in use, the config it came from, whether its error was emitted and whether its last search failed. */
  private nsrc?:ResolvedNames;private ncfg?:NamesConfig;private nsaid=false;private mbad=new Set<string>();private pbad=new Set<string>();private gnone=new Set<string>();
  /** What each genotype track's row order was built from: the sample names and, under sort by call, the data and record of the selected variant; and the record index found for a selection. */
  private gtb=new WeakMap<TrackView,{names:readonly string[];d?:VariantData;rec?:number}>();private gtr=new WeakMap<TrackView,{d:VariantData;it:Item;rec:number}>();private ndown=false;
  private hls:Mark[]=[];private hpanel?:{refresh():void};
  /** The track whose next grouped data the live region announces. */
  private gsay?:{tv:TrackView;p?:Pane};
  /** Draws the insert note of the open track menu again. */
  private mnote?:()=>void;private mref?:()=>void;
  private depth=new WeakMap<TrackData,number>();private ptrs=new Map<number,number>();private drag?:{x:number;v:View;p:Pane};private pinch?:{d:number;at:number;v:View;p:Pane};
  /** @internal Use `createBrowser`. */
  constructor(private el:HTMLElement,private config:BrowserConfig,boot:Boot){
    this.worker=boot.worker;this.asm=boot.asm;this.taken=boot.taken;this.ref=boot.ref;this.locals=[...boot.locals];this.nsrc=boot.names;this.ncfg=boot.ncfg;this.hls=this.marksOf(boot.marks);this.theme=config.theme??'auto';this.large=config.size==='large';this.hashOn=config.hash===true&&typeof history!=='undefined'&&typeof location!=='undefined';
    // The locus of a link or a state, else `config.locus`, else the whole first contig: a locus this assembly cannot place falls through.
    const c0=this.asm.contigs[0],at=(t?:string)=>{const p=t?this.plan(t):'';return typeof p==='string'||!p.ls.length||p.ls.includes(undefined)?undefined:p.ls as Locus[];},placed=at(boot.locus)??at(config.state?.locus)??at(config.locus),first=placed?.[0]??{contig:c0.name,start:1,end:Math.max(1,c0.length)};
    const p0=this.pane(fromLocus(first));this.panes=[p0];
    // tabindex -1: Safari gives a pressed button no focus, so focus would fall to the body and Escape and the single keys would stop. A focusable root takes it instead.
    const root=this.root=h('div','ak-browser',{'data-theme':this.theme,'data-size':this.large?'large':'compact','data-pointer':media('(pointer:coarse)')?.matches?'coarse':'fine',tabindex:-1});
    this.panels=new Panels(root);
    // The name list of the locus field: the hooks exist while a name index does. A locus is not searched; a loaded name is.
    const has=()=>!!this.nsrc,sg=(q:string)=>parseLocus(q,this.asm)?undefined:this.found(q,10).then(a=>{if(this.ndown)throw new Error('Name search unavailable');return a.map(x=>({...x.hit,label:this.tracks.find(t=>t.id===x.hit.track)?.name??x.file}));}),pk=(x:NameHit)=>{if(this.panes.length<2)return this.goToHit(x).then(l=>!!l);const l=this.hitLocus(x);if(l)this.land({ls:[l],toks:[x.name],hits:[x]},false,false);return Promise.resolve(!!l);};
    this.tb=toolbar(this.panels,{get suggest(){return has()?sg:undefined;},get pick(){return has()?pk:undefined;},go:(t,live,picks)=>{
      // A locus or a loaded name answers at once; only a name index lookup waits.
      const p=this.plan(t),hs:NameHit[]=[];
      if(typeof p!=='string'&&picks?.length===p.toks.length&&p.toks.length<=PANES_MAX)picks.forEach((x,i)=>{const l=x&&this.hitLocus(x);if(x&&l){p.ls[i]=l;hs.push(x);}});
      const w=typeof p!=='string'&&!!this.nsrc&&(p.ls.includes(undefined)||p.toks.length>PANES_MAX);
      return w?this.resolve(p,t,live,hs).then(r=>live()?this.shown(r,this.ndown?'Name search unavailable':false):false):this.shown(this.form(p,hs),false);
    },zoom:f=>this.zoomBy(f),
      menu:(name,open)=>this.openPanel(name,name+' menu','menu',({toolbarMenu})=>open(toolbarMenu)),
      panel:(n,o)=>{if(n==='tracks')this.tracksPanel(o);else if(n==='export')this.exportPanel(o);else if(n==='highlights')this.marksPanel(o);else if(n==='keys')this.keysPanel(o);else this.sharePanel(o);},theme:()=>this.setTheme(THEMES[(THEMES.indexOf(this.theme)+1)%THEMES.length])},this.theme);
    this.ft=footer();
    const lc='gb:text-xs gb:text-muted gb:truncate',name=h('span','gb:semibold gb:truncate'),len=h('span',lc),bd=h('span',lc);
    this.head=h('canvas','gb:absolute gb:left-0 gb:top-0 gb:pointer-events-none',{'aria-hidden':'true'}) as HTMLCanvasElement;
    this.ruler=h('div','ak-ruler gb:relative gb:h-[24px] gb:bg-bg',undefined,p0.tag);
    this.ov=h('div','ak-ruler gb:relative gb:h-[20px]');this.regs=h('div','',{'data-regions':true});
    const cc=h('div','gb:bd-r gb:flex gb:flex-col gb:justify-center gb:gap-0.5 gb:pl-3 gb:pr-1 gb:min-w-0 gb:overflow-hidden gb:@max-narrow:hidden',{'data-contig':true},h('span','gb:flex gb:items-center gb:gap-1.5 gb:min-w-0',undefined,name),len);
    const hd=h('div','gb:grid gb:bd-t gb:bg-panel',undefined,cc,h('div','gb:relative gb:min-w-0 gb:@max-narrow:col-span-2',undefined,this.ov,this.ruler,this.head));
    hd.style.gridTemplateColumns='var(--ak-gutter) minmax(0,1fr)';this.list=h('div','gb:relative');
    this.lane=h('div','gb:relative gb:flex-1 gb:min-w-0',undefined,hd,this.list,p0.center);
    this.row=h('div','gb:flex gb:min-w-0',undefined,this.lane);this.sr=h('div','ak-sr',{'aria-live':'polite'});
    root.append(commandBar((n,o)=>this.commands(n,o)),this.tb.el,this.row,this.ft.el,this.sr);
    // The third line, the band at the view center, is in the cell only while there is one.
    this.contigCell=()=>{const v=this.cur.view,n=v.contig,c=this.asm.contigs.find(x=>x.name===n),t=cytoAt(this.asm.cyto.get(n),Math.floor((v.start+v.end)/2));name.textContent=n;len.textContent=c?`${num(c.length)} bp`:'';bd.textContent=t??'';cc.toggleAttribute('data-band',!!t);if(t)cc.append(bd);else bd.remove();};
    el.append(root);this.colors=readColors(root);this.wire();
    // The regions of a link, a state or `config.locus` open at any width, as a resize keeps them.
    if(placed&&placed.length>1){this.openLoci(placed,true);clearTimeout(this.moved);}
    for(const x of boot.tracks){const tv=this.place(x.t,x.input);if(tv.t&&(tv.shown||x.open))void this.open(tv,x.open);}
    // A name locus still being looked up holds the grouping on the contig it will land on.
    const pend=!placed&&!!config.locus&&!!this.nsrc;if(!pend)this.ends();
    p0.view=clampView(p0.view,this.length(p0),this.width(p0));this.chrome();this.refresh();
    for(const e of boot.errors)this.emit('error',e);
    // The cytoband file never holds start-up back: its bands draw when its read ends.
    void boot.cyto?.[0].then(r=>{
      if(this.dead)return;let e:BrowserTrackError|undefined;
      if(typeof r==='string'){const p=parseCytobands(r,boot.cyto![1],n=>this.asm.canonical(n));this.asm.cyto=p.bands;e=p.warn&&err('format',p.warn);this.contigCell();this.refresh();}else e=r;
      if(e){e.trackId='cytobands';this.emit('error',e);}
    });
    // The trackMeta table never holds start-up back either: the selector rows change when its read ends.
    void boot.meta?.[0].then(r=>{
      if(this.dead)return;let e:BrowserTrackError|undefined;
      if(typeof r==='string'){
        try{const p=parseTrackMeta(r,boot.meta![1]);this.meta=p.rows;this.mgen++;for(const m of p.warn)this.emit('error',err('format',m,'trackMeta'));this.picker?.refresh();}
        catch(x){e=x instanceof BrowserTrackError?x:err('format',metaRead(boot.meta![1],(x as Error)?.message||String(x)));}
      }else e=r;
      if(e){this.metaErr=e.message;e.trackId='trackMeta';this.emit('error',e);this.picker?.refresh();}
    });
    // `config.locus` as a name from the index: it applies when no link, state or locus placed the view and the view has not moved since.
    if(!placed&&config.locus&&this.nsrc){const v0=this.view,t=config.locus,p=this.plan(t);void this.resolve(p,t).then(r=>{if(r&&typeof r==='object'&&this.view===v0)this.land(r,true);const g=this.tracks.some(x=>x.options.group!==undefined);this.ends();if(g&&!this.tracks.some(x=>x.options.group!==undefined))this.state();});}
    this.history.record(this.getState());
    // Errors from before the caller could subscribe are emitted once it can.
    setTimeout(()=>{const q=this.early!;this.early=undefined;for(const e of q)this.emit('error',e);},0);
  }
  private flipped=false;
  private localX(x:number,p:Pane){return this.flipped?this.width(p)-x:x;}
  private history=new ViewHistory();
  private undo(redo:boolean){
    this.history.record(this.getState());
    const state=this.history.step(redo);if(state)this.setState(state);
  }
  private commands(name:string,o:HTMLElement,track?:TrackView){
    if(this.panels.close('commands'))return;
    this.openPanel('commands','Genome commands','commands',({commands})=>{
      this.history.record(this.getState());
      commands(name,o,{
        browser:this,root:this.root,panels:this.panels,tracks:track?[track]:this.tracks,assembly:this.asm,worker:this.worker,
        flip:()=>{this.flipped=!this.flipped;this.chrome();this.refresh();},flipped:this.flipped,
        reference:this.ref,active:this.active,history:this.history,host:this.config.commands,
        undo:r=>this.undo(r),theme:t=>this.setTheme(t),files:fs=>this.addFiles(fs),
        tracksPanel:()=>this.tracksPanel(o),share:()=>this.sharePanel(o),image:()=>this.exportPanel(o),
        highlights:()=>this.marksPanel(o),keys:()=>this.keysPanel(o),error:t=>this.refuse(t)
      });
    });
  }
  private contigCell:()=>void;
  private get cur():Pane{return this.panes[this.active];}
  /** The view of pane 0. The benchmark reads it too. */
  private get view():View{return this.panes[0].view;}
  /** The first feature named `q`, by name or ID in any case, in the data of a shown feature track: its extent, 1-based, on the assembly's contig. */
  private named(q:string):Locus|undefined{
    const k=q.toLowerCase();if(!k)return undefined;
    for(const tv of this.tracks)for(const c of tv.cells){
      const d=c.data;if(!tv.shown||!c.held||d?.type!=='feature')continue;
      for(const f of d.features)if(f.name?.toLowerCase()===k||'id' in f&&f.id.toLowerCase()===k)return {contig:this.asm.canonical(f.contig)??c.held.contig,start:f.start+1,end:Math.max(f.end,f.start+1)};
    }
    return undefined;
  }
  private pane(view:View):Pane{return {view,center:h('div','ak-center'),tag:h('span','ak-tag'),head:h('div','',undefined,h('button','',{type:'button',title:'Show only this region'},h('span',''),h('span','')),h('button','ak-btn',{type:'button','data-icon':true},icon('x',12)))};}
  /** The left edge and the width of a pane's column in px: with 1 pane, the whole data area. A pane that closed reads as the first. */
  private box(p=this.cur):{left:number;width:number}{return cols(this.ruler.clientWidth,this.panes.length)[Math.max(0,this.panes.indexOf(p))];}
  private width(p?:Pane):number{return this.box(p).width;}
  private length(p=this.cur):number{return this.asm.contigs.find(c=>c.name===p.view.contig)?.length??0;}
  private emit<K extends keyof BrowserEvents>(type:K,v:BrowserEvents[K]):void{
    if(this.dead)return;if(type==='error'&&this.early){this.early.push(v as BrowserTrackError);return;}
    if(type==='state')this.history.record(v as BrowserState);
    for(const f of [...this.subs.get(type)??[]])(f as (v:BrowserEvents[K])=>void)(v);
  }
  private listen<T extends EventTarget>(t:T|undefined,type:string,f:(e:never)=>void,o?:AddEventListenerOptions|boolean):void{
    if(!t)return;const a=(o===undefined?[type,f]:[type,f,o]) as [string,EventListener];t.addEventListener(...a);this.off.push(()=>t.removeEventListener(...a));
  }
  /** The x of a pointer in a pane's column, in px from its left edge: with 1 pane, that of the data area. */
  private x(e:{clientX:number},p=this.cur):number{return this.localX(e.clientX-this.ruler.getBoundingClientRect().left-this.box(p).left,p);}
  /** The pane whose column is nearest a clientX: that of a point in a gap or past an edge goes to the column beside it. */
  private at(cx:number):Pane{
    const px=cx-this.ruler.getBoundingClientRect().left,b=cols(this.ruler.clientWidth,this.panes.length);let k=0,m=Infinity;
    b.forEach((c,i)=>{const d=px<c.left?c.left-px:px>c.left+c.width?px-c.left-c.width:0;if(d<m){m=d;k=i;}});
    return this.panes[k];
  }
  /** Makes `p` the region the keys, the toolbar and the chrome act on; with `say`, the live region names it. */
  private activate(p:Pane,say=false):void{
    const i=this.panes.indexOf(p);if(i<0)return;
    if(i!==this.active){this.active=i;this.chrome();this.refresh();}
    if(say)this.sr.textContent=`Region ${i+1} of ${this.panes.length}, ${formatLocus(toLocus(p.view))}`;
  }
  private wire():void{
    const root=this.root,lane=this.lane,ruler=this.ruler;
    this.listen(root,'pointerdown',(e:PointerEvent)=>{root.dataset.pointer=e.pointerType==='touch'?'coarse':'fine';if(e.pointerType==='touch')this.point();this.panels.outside(e.target);},true);
    this.listen(root,'keydown',(e:KeyboardEvent)=>{
      if(e.key==='Escape'){if(this.dwait||this.pend.size){this.cancelLoads();e.preventDefault();}else if(this.panels.close())e.preventDefault();else if(this.sel){this.sel=undefined;this.sr.textContent='';this.refresh();}else if((e.target as Element).tagName!=='INPUT'&&this.tracks.some(t=>t.options.group!==undefined)){for(const t of this.tracks)this.ungroup(t);this.sr.textContent='Grouping cleared';}return;}
      const t=e.target as HTMLElement,k=KEYS[e.key],tv=t.classList?.contains('ak-track')?this.tracks.find(x=>x.el===t):undefined,txt=t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable;
      if(!txt&&!this.panels.blocking()&&(e.ctrlKey||e.metaKey)&&!e.altKey){
        const key=e.key.toLowerCase();
        if(key==='z'||key==='y'){e.preventDefault();this.undo(e.shiftKey||key==='y');return;}
        if(key==='k'){e.preventDefault();root.querySelector<HTMLButtonElement>('.ak-actions button:last-child')!.click();return;}
      }
      // `,` and `.` move the active region; at 1 region they are left alone.
      if((e.key===','||e.key==='.')&&this.panes.length>1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!this.panels.blocking()&&!txt){e.preventDefault();this.activate(this.panes[Math.max(0,Math.min(this.panes.length-1,this.active+(e.key==='.'?1:-1)))],true);return;}
      // On a focused track: Alt with Up or Down moves it; `]` and `[` step through its items and Enter opens the current one; `g` groups the reads of an alignment track.
      if(tv&&!e.ctrlKey&&!e.metaKey){
        if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();this.move(tv,e.key==='ArrowUp'?-1:1);tv.el.focus();return;}
        if(!e.altKey&&(e.key==='['||e.key===']')){e.preventDefault();this.step(tv,e.key===']'?1:-1);return;}
        if(!e.altKey&&e.key==='Enter'){e.preventDefault();this.enter(tv);return;}
        if(!e.altKey&&this.gtKey(tv,e))return;
        if(!e.altKey&&e.key==='g'&&tv.type==='alignment'){e.preventDefault();this.groupKey(tv);return;}
      }
      if(!k||e.ctrlKey||e.metaKey||e.altKey||this.panels.blocking()||txt||(k==='left'||k==='right')&&t.closest('.ak-cmd'))return;
      e.preventDefault();const v=this.cur.view,s=v.end-v.start;
      if(k==='left'||k==='right')this.setView(pan(v,((k==='left')!==this.flipped?-0.1:0.1)*s,this.length(),this.width()));
      else if(k==='in'||k==='out')this.zoomBy(k==='in'?2:0.5);
      else if(k==='locus'){this.tb.input.focus();this.tb.input.select();}
      else if(k==='mark'){const q=this.sel,c=q?.pane.view.contig,it=q&&q.tv.cells[this.panes.indexOf(q.pane)].held?.contig===c?q.it:undefined;this.mark(it?{contig:c!,start:it.start+1,end:Math.max(it.end,it.start+1)}:toLocus(v));}
      else this.tb.keys();
    });
    // Drag pans; two pointers zoom around their first midpoint.
    this.listen(lane,'pointerdown',(e:PointerEvent)=>{
      const t=e.target as Element;if(e.button!==0||!t.closest('.ak-body')||t.closest('button,a,input,code,[role=alert],.ak-gtbar'))return;
      this.ptrs.set(e.pointerId,e.clientX);try{lane.setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}
      const xs=[...this.ptrs.values()],mid=(xs[0]+xs[xs.length-1])/2,p=this.at(xs.length===2?mid:e.clientX);this.activate(p);this.point();
      if(xs.length===1){this.drag={x:e.clientX,v:p.view,p};const k=this.tracks.find(x=>x.el===t.closest('.ak-track'));this.down=k&&{tv:k,x:e.clientX,y:e.clientY,p};}
      else if(xs.length===2){this.drag=this.down=undefined;this.pinch={d:Math.abs(xs[0]-xs[1])||1,at:this.x({clientX:mid},p)/this.width(p),v:p.view,p};}
    });
    // The scrollbar of the sample rows: a press or drag on it sets the first row in proportion to the thumb position.
    let bar:TrackView|undefined;
    const barTo=(e:PointerEvent)=>{
      const k=bar,g=k&&this.gtGeom(k),n=k?.gtOrder?.length;if(!k||!g||!n)return;
      const free=variantRows(k.height,!!k.cells.find(c=>c.drawn)?.drawn?.band,true).free;
      k.gtRow=gtRowAt(e.clientY-k.body.getBoundingClientRect().top-free,k.height-free,g.rows,n);this.refresh();
    };
    this.listen(lane,'pointerdown',(e:PointerEvent)=>{
      const t=e.target as Element,k=e.button===0&&t.closest('.ak-gtbar')?this.tracks.find(x=>x.el===t.closest('.ak-track')):undefined;if(!k)return;
      bar=k;try{(t.closest('.ak-gtbar') as HTMLElement).setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}e.preventDefault();barTo(e);
    });
    this.listen(lane,'pointermove',(e:PointerEvent)=>{if(bar)barTo(e);});
    for(const n of ['pointerup','pointercancel'])this.listen(lane,n,()=>{bar=undefined;});
    this.listen(lane,'pointermove',(e:PointerEvent)=>{
      if(!this.ptrs.has(e.pointerId)){if(!this.ptrs.size)this.point(e);return;}
      this.ptrs.set(e.pointerId,e.clientX);const xs=[...this.ptrs.values()],z=this.pinch,d=this.drag;
      if(z&&xs.length===2)this.setView(zoom(z.v,(Math.abs(xs[0]-xs[1])||1)/z.d,z.at,this.length(z.p),this.width(z.p)),z.p);
      else if(d){const W=this.width(d.p),v=d.v;this.setView(pan(v,(d.x-e.clientX)*(this.flipped?-1:1)*(v.end-v.start)/W,this.length(d.p),W),d.p);}
    });
    const up=(e:PointerEvent)=>{
      const n=this.ptrs.size,d=this.down;this.ptrs.delete(e.pointerId);this.drag=this.pinch=this.down=undefined;
      // A press and release in place on an item selects it.
      if(e.type==='pointerup'&&d&&n===1&&Math.abs(e.clientX-d.x)<4&&Math.abs(e.clientY-d.y)<4)this.click(d.tv,d.x,d.y,d.p);
    };
    this.listen(lane,'pointerup',up);this.listen(lane,'pointercancel',up);this.listen(lane,'pointerleave',()=>this.point());
    this.listen(lane,'dblclick',(e:MouseEvent)=>{if((e.target as Element).closest('.ak-body')&&!(e.target as Element).closest('button,[role=alert]')){const p=this.at(e.clientX);this.zoomBy(2,this.x(e,p)/this.width(p),p);}});
    this.listen(lane,'wheel',(e:WheelEvent)=>{
      const p=this.at(e.clientX),W=this.width(p),v=p.view,s=v.end-v.start;
      if(e.ctrlKey||e.metaKey){e.preventDefault();this.activate(p);this.zoomBy(Math.exp(-e.deltaY*0.002),Math.max(0,Math.min(1,this.x(e,p)/W)),p);}
      else if(Math.abs(e.deltaX)>Math.abs(e.deltaY)&&!(e.target as Element).closest('.ak-cmd')){e.preventDefault();this.activate(p);this.setView(pan(v,(this.flipped?-1:1)*e.deltaX*s/W,this.length(p),W),p);}
      else if(e.deltaY&&!e.shiftKey)this.gtWheel(e);
    },{passive:false});
    // A drag on the ruler zooms to the region under it; with Shift held at the press it highlights that region. A press and release in place opens the popover of the highlight there.
    // On the overview row a press and release in place centers the view on the contig position under the press, and a drag zooms to the contig range under it.
    let from:number|undefined,sel:HTMLElement|undefined,mark=false,on=ruler,rp=this.cur;const end=()=>{from=undefined;sel?.remove();sel=undefined;};
    for(const el of [ruler,this.ov]){
      this.listen(el,'pointerdown',(e:PointerEvent)=>{if(e.button!==0)return;on=el;rp=this.at(e.clientX);this.activate(rp);from=this.x(e,rp);mark=e.shiftKey&&el===ruler;try{el.setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}e.preventDefault();});
      this.listen(el,'pointermove',(e:PointerEvent)=>{
        if(from===undefined)return;const W=this.width(rp),x=Math.max(0,Math.min(W,this.x(e,rp))),l=this.box(rp).left;
        if(!sel){on.append(sel=h('div','gb:absolute gb:inset-y-0 gb:bg-accent-soft gb:bd-l gb:bd-r',{'data-sel':true,'data-mark':mark}));if(mark)sel.style.background='var(--ak-highlight)';}
        sel.style.left=l+(this.flipped?W-Math.max(from,x):Math.min(from,x))+'px';sel.style.width=Math.abs(x-from)+'px';
      });
      this.listen(el,'pointerup',(e:PointerEvent)=>{
        if(from===undefined)return;const q=rp,W=this.width(q),f=from,x=Math.max(0,Math.min(W,this.x(e,q))),a=Math.min(f,x),z=Math.max(f,x),v=q.view,s=v.end-v.start,k=s/W,c=this.ovAt(f,q);end();
        const r={contig:v.contig,start:v.start+a*k,end:v.start+z*k};
        if(on!==ruler)this.setView(z-a<3?{...r,start:c-s/2,end:c+s/2}:{...r,start:this.ovAt(a,q),end:this.ovAt(z,q)},q);
        else if(z-a<3)this.bandAt(x,q);else if(mark)this.mark(toLocus(r));else this.setView(r,q);
      });
      this.listen(el,'pointercancel',end);
    }
    // A header cell: its locus text makes its region the only one, its close button removes the region.
    this.listen(this.regs,'click',(e:MouseEvent)=>{const b=(e.target as Element).closest('button'),p=this.panes.find(q=>q.head!.contains(b));if(b&&p)this.keep(b.nextSibling?[p]:this.panes.filter(q=>q!==p));});
    // Files dropped anywhere on the browser become tracks.
    this.listen(root,'dragover',(e:DragEvent)=>{if(isFiles(e.dataTransfer))e.preventDefault();});
    this.listen(root,'drop',(e:DragEvent)=>{if(e.defaultPrevented||!isFiles(e.dataTransfer))return;const f=filesOf(e.dataTransfer);if(!f.length)return;e.preventDefault();void this.addFiles(f);});
    this.listen(media('(prefers-color-scheme: dark)'),'change',()=>this.recolor());
    if(typeof ResizeObserver==='function'){const ro=new ResizeObserver(()=>{for(const p of this.panes)this.setView(p.view,p);this.chrome();this.refresh();});ro.observe(this.ruler);this.off.push(()=>ro.disconnect());}
  }
  /** The contig position, in bases from 0 to the contig length, under an x of a pane's overview row: the bar runs from x 8 to the width less 8. */
  private ovAt(x:number,p=this.cur):number{return Math.max(0,Math.min(1,(x-8)/(this.width(p)-16)||0))*this.length(p);}
  /** Moves the pointer line and its readout to the pointer, or removes them: without an event, with a touch pointer, with a coarse root, or outside the data area. Over the overview row there is no line, and the footer gives the contig position under the pointer and its band. */
  private point(e?:PointerEvent):void{
    const q=e?this.at(e.clientX):this.cur,W=this.width(q),x=e?this.x(e,q):-1,off=!e||e.pointerType==='touch'||this.root.dataset.pointer==='coarse'||!(W>0),o=e?.target===this.ov;
    if(off||o||x<0||x>W){
      this.cursor?.forEach(c=>c.remove());this.cursor=undefined;let t='';
      if(o&&!off){const n=q.view.contig,r=Math.min(Math.floor(this.ovAt(x,q)),this.length(q)-1),b=cytoAt(this.asm.cyto.get(n),r);t=`${n}:${num(r+1)}${b?' '+b:''}`;}
      this.ft.pos(t);return;
    }
    if(!this.cursor){const b=h('b',''),n=h('span','gb:text-muted'),r=h('div','',{'data-read':true});this.cursor=[h('div','ak-cursor gb:@max-narrow:hidden'),h('div','ak-tip gb:@max-narrow:hidden',{role:'tooltip'},b,n,r),b,n,r];this.lane.append(this.cursor[0],this.cursor[1]);}
    const at=String((this.box(q).left+this.localX(x,q))/this.ruler.clientWidth),v=q.view,p0=Math.min(Math.floor(v.start+(v.end-v.start)*x/W),Math.ceil(v.end)-1),p=num(p0+1),[line,tip,b,n,rd]=this.cursor;
    line.style.setProperty('--ak-at',at);tip.style.setProperty('--ak-at',at);tip.style.top=e.clientY-this.lane.getBoundingClientRect().top+12+'px';b.textContent=p;this.ft.pos(`${v.contig}:${p}`);
    // Over the coverage of an alignment track: the depth and the A, C, G, T, insertion and deletion counts of the column.
    const tv=this.tracks.find(t=>t.el===(e.target as Element).closest?.('.ak-track')),d=tv&&this.reads(tv,q),c=tv?.cells[this.panes.indexOf(q)].hits[0],j=d?p0-d.cov.start:-1;
    const md=!!d&&d.mods&&tv.options.colorBy==='modifications';n.textContent=d&&c?.key==='c'&&e.clientY-tv.body.getBoundingClientRect().top<=(md?58:c.h)&&j>=0&&j<d.cov.depth.length?countsText(d.cov,j)+(md?'; '+modsText(d,j,modView(tv.options)):''):'';
    const ci=tv?this.panes.indexOf(q):-1,k=tv?.cells[ci],ls=k?.last&&k.drawn?readout(k.last,{...v,width:W,...k.last.type==='hic'&&{len:this.length(q)}},tv!.height,k.drawn,this.colors,x,e.clientY-tv!.body.getBoundingClientRect().top,k.hits,k.gt?{cols:k.gt,names:tv!.info?.samples??[]}:undefined):[];
    rd.replaceChildren(...ls.map(l=>h('div','',undefined,...(l.color?[(()=>{const s=h('span','gb:inline-block gb:size-2 gb:mr-1');s.style.background=l.color;return s;})()]:[]),l.text)));
  }
  /** The highlights of a list that this assembly can place, in order: of its first 100 entries, each with a locus in coordinates on a contig of the assembly, without exact duplicates. */
  private marksOf(list:unknown):Mark[]{
    const out:Mark[]=[],seen=new Set<string>();
    for(const x of Array.isArray(list)?list.slice(0,HL_MAX):[]){
      const e=highlightOf(x),l=e&&parseLocus(e.locus,this.asm);if(!l)continue;
      const k=formatLocus(l)+' '+(e.color??'');if(!seen.has(k)){seen.add(k);out.push({l,...(e.color?{color:e.color}:{})});}
    }
    return out;
  }
  /** The highlights on the contig a pane shows, as the painter takes them. */
  private bands(p:Pane):Band[]{const c=p.view.contig;return this.hls.filter(x=>x.l.contig===c).map(x=>({start:x.l.start-1,end:x.l.end,...(x.color?{color:x.color}:{})}));}
  /** The highlight list changed: the open panel, the drawing, the `state` event and the link follow. */
  private marked():void{this.hpanel?.refresh();this.refresh();this.state();}
  /** A refusal reaches the screen reader region and the line under the locus field. */
  private refuse(t:string):void{this.sr.textContent=t;this.tb.status(t);}
  /** Adds a highlight over `l` in the token color and says so. The same locus again, and a 101st highlight, add nothing and say why. */
  private mark(l:Locus):void{
    const t=formatLocus(l);
    if(this.hls.some(x=>!x.color&&formatLocus(x.l)===t)){this.refuse(`${t} is highlighted already`);return;}
    if(this.hls.length>=HL_MAX){this.refuse(`${HL_MAX} highlights is the most a view holds. Remove one first.`);return;}
    this.hls.push({l});this.sr.textContent=`Highlighted ${t}`;this.marked();
  }
  /** A press and release at `x` px of the ruler: the popover of the highlight there, the last of the list when several overlap, with 2 px to spare at each side. */
  private bandAt(x:number,p=this.cur):void{
    const v=p.view,k=this.width(p)/(v.end-v.start),m=[...this.hls].reverse().find(q=>q.l.contig===v.contig&&x>=(q.l.start-1-v.start)*k-2&&x<=(q.l.end-v.start)*k+2);
    this.panels.close('highlight');if(!m)return;
    this.openPanel('highlight','Highlight popover','dialogs',({highlightPopover})=>{
      if(!this.panes.includes(p)||!this.hls.includes(m))return;this.hp=p;
      // The popover hangs from a mark at the press, so the ruler takes no `aria-expanded`.
      const at=h('span','gb:absolute gb:inset-y-0',{'aria-hidden':'true'}),done=()=>{this.panels.close('highlight');};at.style.left=this.box(p).left+this.localX(x,p)+'px';this.ruler.append(at);
      this.panels.show('highlight',highlightPopover(formatLocus(m.l),()=>{done();this.setView(fromLocus(m.l),p);},()=>{done();this.hls=this.hls.filter(q=>q!==m);this.marked();}),undefined,false,
        {anchor:true,at,onClose:()=>{at.remove();this.hp=undefined;if(!this.root.contains(document.activeElement))this.root.focus();}});
    });
  }
  private marksPanel(opener:HTMLElement):void{
    if(this.panels.has('highlights')){this.panels.close('highlights');return;}
    this.openPanel('highlights','Highlights panel','dialogs',({highlightsPanel})=>{
      const p=highlightsPanel({list:()=>this.getHighlights(),zoom:i=>{const m=this.hls[i];if(m)this.setView(fromLocus(m.l));},remove:i=>{this.hls.splice(i,1);this.marked();},clear:()=>{this.hls=[];this.marked();},close:()=>{this.panels.close('highlights');}});
      this.hpanel=p;this.panels.show('highlights',p.el,opener,false,{anchor:true,scrim:true,focus:'opener',onClose:()=>{this.hpanel=undefined;}});
    });
  }
  private zoomBy(f:number,at=0.5,p=this.cur):void{this.setView(zoom(p.view,f,at,this.length(p),this.width(p)),p);}
  /** Puts `v`, clamped to its contig and the pane's width, in a pane. True when the view of the pane changed. */
  private put(v:View,p:Pane):boolean{
    const o=p.view,n=clampView(v,this.asm.contigs.find(c=>c.name===v.contig)?.length??0,this.width(p));
    if(n.contig===o.contig&&n.start===o.start&&n.end===o.end)return false;
    // An allele grouping is a position on one contig, which a move to another pins first (a grouping with none reads the contig of region 1).
    if(n.contig!==o.contig&&!this.hold)for(const t of this.tracks)if(t.options.group!==undefined)t.options.groupContig??=this.panes[0].view.contig;
    if(n.contig!==o.contig)p.name=undefined;
    p.view=n;this.gtMoved(p);
    return true;
  }
  /** Ends the allele grouping of a track when no region shows its contig; the `state` event of the move tells. A state being applied carries its own. */
  private ends():void{if(!this.hold)for(const t of this.tracks){const q=t.options,c=q.groupContig??this.panes[0].view.contig;if(q.group!==undefined&&!this.panes.some(x=>x.view.contig===c)){delete q.group;delete q.groupKind;delete q.groupContig;}}}
  /** A view changed: the chrome, the events, the drawing and the link follow. `first` is true when the first region changed. */
  private went(first:boolean):void{
    this.chrome();if(first)this.emit('locus',toLocus(this.view));this.emit('loci',this.getLoci());this.refresh();this.link();
    // `state` follows a moved view a moment after the last move, so a pan is one event.
    clearTimeout(this.moved);this.moved=setTimeout(()=>{this.moved=undefined;this.emit('state',this.getState());},150);
  }
  /** The locus text length of regions on `cs` at its widest: start and end at the contig length. */
  private widest(cs:string[]):number{return cs.map(c=>{const L=this.asm.contigs.find(x=>x.name===c)?.length??0;return formatLocus({contig:c,start:L,end:L});}).join(' ').length;}
  /** False, with the refusal line, when moving `p` to `contig` passes 2,400 characters at 2 or more regions. */
  private fits(p:Pane,contig:string):boolean{
    if(this.panes.length<2||contig===p.view.contig)return true;
    const w=this.widest(this.panes.map(q=>q===p?contig:q.view.contig));if(w<=MAXTEXT)return true;this.refuse(longText(this.panes.length,w));return false;
  }
  private setView(v:View,p=this.cur):void{if(!this.dead&&this.panes.includes(p)&&this.fits(p,v.contig)&&this.put(v,p)){this.ends();this.went(p===this.panes[0]);}}
  /** Makes `ps` the panes. Each track keeps the cell of a pane that stays and takes an empty one for a new pane; the fetches of a pane that left are cancelled, and its center line and tag go. Alignment tracks fetch again. */
  private setPanes(ps:Pane[]):void{
    if(ps.length>1)this.flipped=false;
    const old=this.panes,a=this.cur;this.panes=ps;this.active=Math.max(0,ps.indexOf(a));
    // The messages go by column index, so every column draws its own again.
    for(const tv of this.tracks){const m=new Map(old.map((p,i)=>[p,tv.cells[i]]));tv.clear();tv.cells=ps.map(p=>m.get(p)??cell());for(const p of old)if(!ps.includes(p))this.worker.cancel(tv.id,p);}
    for(const p of old)if(!ps.includes(p)){p.center.remove();p.tag.remove();}
    // The selection, the detail panel and the highlight popover of a region that closed go with it.
    if(this.sel&&!ps.includes(this.sel.pane)){this.sel=undefined;this.sr.textContent='';}
    if(this.dctx&&!ps.includes(this.dctx.p))this.panels.close('detail');
    if(this.hp&&!ps.includes(this.hp))this.panels.close('highlight');
    this.detail?.sync();
    for(const p of ps)if(!old.includes(p)){this.lane.append(p.center);this.ruler.append(p.tag);}
    this.regs.replaceChildren(...ps.map(p=>p.head!));if(ps.length>1)this.ov.before(this.regs);else this.regs.remove();
    // An alignment job stops at its share of the budget, so the reads in hand load again under the new share.
    this.stale();for(const tv of this.tracks)this.gtFit(tv);
  }
  /** Leaves `ps` of the panes open, each refitted to its wider column, and puts the focus a removed button held on the root. */
  private keep(ps:Pane[]):void{
    const f=ps[0]!==this.panes[0];this.setPanes(ps);const ch=ps.map(p=>this.put(p.view,p));this.ends();this.went(f||ch[0]);
    if(!this.root.contains(document.activeElement))this.root.focus();
  }
  private setTheme(t:Theme):Theme{this.theme=t;this.root.dataset.theme=t;this.tb.theme(t);this.recolor();return t;}
  /** Sets the root's `data-size`, reads the palette and the text sizes again and redraws every track. Any other value than `large` gives `compact`. Track heights stay, except a sequence track with `frames` at the default height of the old size, which takes the default of the new one; a track added later takes the default height of this size. Not part of the state or the session. */
  setSize(size:'compact'|'large'):void{
    if(this.dead)return;const was=this.large;this.large=size==='large';this.root.dataset.size=this.large?'large':'compact';
    // A sequence track with frames sits at the default height of the old size: its rows take the pitch of the new size, so it follows.
    if(was!==this.large){let n=0;for(const t of this.tracks){const f=t.options.frames;if(t.type==='sequence'&&f&&t.height===seqHeight(f,was)){t.setHeight(seqHeight(f,this.large));n++;}}if(n)this.state();}
    this.recolor();
  }
  private recolor():void{this.colors=readColors(this.root);this.refresh();}
  /** The text around the canvases, which follows the view at once: locus field, span chip, contig cell, center line and tag, scale. */
  private chrome():void{
    const p=this.cur,v=p.view,W=this.width(p),s=v.end-v.start,T=this.ruler.clientWidth,n=this.panes.length,sort=this.tracks.find(t=>t.type==='alignment'&&t.options.sortBy)?.options.sortBy;
    this.tb.locus(this.panes.map(q=>formatLocus(toLocus(q.view))).join(' '),spanText(Math.round(s)));this.contigCell();
    // Each pane's tag and center line sit at the middle of its column; with 1 pane they keep the places the stylesheet gives.
    for(const q of this.panes){
      const v=q.view,b=this.box(q),s=v.end-v.start,c=(v.start+v.end)/2,st=q.center.style,w=b.width,col=w>0&&w/s>=COL_PX;
      q.tag.textContent=(this.flipped?'← ':'')+num(Math.floor(c)+1)+(sort?`, sorted by ${sort}`:'');
      // The header cell: the locus, or from 160 px the name the region was opened from and then the locus.
      if(n>1){const e=q.head!,[t,x]=e.children,[a,m]=t.children,l=formatLocus(toLocus(v)),nm=w<160?undefined:q.name;e.style.left=b.left+'px';e.style.width=w+'px';if(q===p)e.setAttribute('aria-current','true');else e.removeAttribute('aria-current');a.textContent=nm??l;m.textContent=nm?l:'';x.setAttribute('aria-label',`Close region ${this.panes.indexOf(q)+1}`);}
      if(n>1)q.tag.style.setProperty('--ak-at',b.left+w/2+'px');else q.tag.removeAttribute('style');
      q.center.toggleAttribute('data-col',col);
      if(col)st.setProperty('--ak-cols',String(+(s*T/w).toFixed(3)));else st.removeProperty('--ak-cols');
      if(col||n>1)st.setProperty('--ak-at',String(+(T>0?(b.left+(col?(this.flipped?v.end-Math.floor(c)-1:Math.floor(c)-v.start)/s:.5)*w)/T:.5).toFixed(6)));else st.removeProperty('--ak-at');
    }
    this.ft.scale(W>0?scaleText(s,W):'');const len=this.length(p);this.tb.scale(s,len,W);this.ft.widest(len>0?`${v.contig}:${num(len)}`:'');
  }
  private refresh():void{if(this.queued||this.dead)return;this.queued=true;frame(()=>{this.queued=false;if(!this.dead)this.paint();});}
  /** One frame: the ruler of each column on the one head canvas, 20 px lower under the region header row, then each track from the data it holds, with a fetch for each column whose data no longer covers its view. */
  private paint():void{
    const W=this.ruler.clientWidth;if(!(W>0))return;
    const se=this.sel?.tv.type==='feature'?this.sel.it:undefined,sc=this.sel?.contig,y=this.panes.length>1?20:0,hp=new CanvasPainter(prepareCanvas(this.head,W,44+y));
    this.panes.forEach(p=>{
      const v=p.view,b=this.box(p);
      const draw=()=>shift(hp,b.left,y,()=>hp.clip(0,0,b.width,44,()=>drawRuler(hp,{...v,width:b.width},44,this.colors,{contigLength:this.length(p),tag:p.tag.textContent??'',highlights:this.bands(p),cyto:this.asm.cyto.get(v.contig),...(se&&v.contig===sc?{selected:[se.start,se.end] as [number,number]}:{})})));
      if(this.flipped)hp.flip(W,draw);else draw();
    });
    const groups:LegendGroup[]=[];
    for(const t of this.tracks){if(!t.shown)continue;this.update(t);const rd=this.reads(t);const keys=[...t.legend(this.colors),...(rd&&t.options.colorBy==='tag'&&t.options.colorTag?tagKey(rd,t.options.colorTag,this.colors).map(v=>({...v,mark:'box' as const})):[])];if(keys.length)groups.push({name:t.name,keys,...(t.options.colorBy==='firstOfPair'?{first:true}:{}),unit:t.type==='variant'?'records':'features',how:t.options.summary??'mean',...this.legendNote(t,rd)});}
    this.ft.legend(groups,this.colors);
  }
  private count(d:TrackData,p:Pane):number{
    const v=p.view,inn=(s:number,e:number)=>e>v.start&&s<v.end;let n=0;
    if(d.type==='feature'){for(const f of d.features)if(inn(f.start,f.end))n++;}
    else if(d.type==='variant'){for(let i=0;i<d.at.start.length;i++)if(inn(d.at.start[i],Math.max(d.at.end[i],d.at.start[i]+1)))n++;}
    else if(d.type==='alignment'){for(let i=0;i<d.batch.n;i++)if(inn(d.batch.start[i],d.batch.end[i]))n++;}
    return n;
  }
  /** One track of a frame: its error or its opening, else every column drawn on its canvas. */
  private update(tv:TrackView):void{
    const n=this.cur.view.contig,k=this.panes.map(p=>p.view.contig).join(' ');
    if(tv.nomap&&tv.errFor!==k&&tv.t){
      const f=fileOf(tv.t);this.fail(tv,new BrowserTrackError('contig',startsWith(f,tv.info!.contigs),FIX.contig(n,f,typeof this.config.assembly?.aliases==='string'),tv.id));tv.errFor=k;
    }
    if(tv.err||!tv.t||!tv.type)return;
    if(tv.opening)tv.setLoading(true);
    const cs=this.panes.map((p,i)=>{
      const v=p.view,b=this.box(p),len=this.length(p);tv.cells[i].bands=this.bands(p);
      return {d:tv.opening?undefined:this.col(tv,p,i,b,len),v:{...v,width:b.width,len},left:b.left};
    }),o0=cs.length>1||tv.t?.sources?trackScale(tv,cs):tv.type==='variant'&&arcBand(tv,cs)?{band:true as const}:undefined,gtv=this.gtView(tv,!!o0?.band),o=gtv?{...o0,gtv}:o0;
    tv.draw(cs.map(x=>({...x,o})),this.colors,this.active,this.flipped);
    if(gtv){const free=variantRows(tv.height,!!o0?.band,true).free,g=this.gtGeom(tv,!!o0?.band),on=this.gtDrawn(tv);tv.gtShow(on,on?{top:free,area:tv.height-free,rows:g.rows,listed:tv.gtOrder!.length,first:g.first}:undefined);}
  }
  /** One column of a track: its fetch when the data no longer covers the view, its message and its truncation line. Returns the data to draw, if any. The sub line follows the active pane. */
  private col(tv:TrackView,p:Pane,i:number,b:{left:number;width:number},len:number):TrackData|undefined{
    const v=p.view,c=tv.cells[i],W=b.width,span=v.end-v.start,bpp=span/W,type=tv.type!,act=p===this.cur,bx=this.panes.length>1?b:undefined;
    const msg=(t?:string,d?:string,k?:[string,()=>void])=>tv.setMessage(t,d,k,i,bx),cut=(n?:number,z?:()=>void,m?:Msg)=>tv.setTruncated(n,z,i,bx,m);
    const idle=()=>{if(c.loading){this.worker.cancel(tv.id,p);c.job++;c.loading=false;c.pending=undefined;}tv.setLoading(tv.loading);};
    const none=type==='variant'?'0 records':type==='alignment'?'depth 0':'0 in view';
    const blank=(text:string,detail?:string,button?:[string,()=>void]):undefined=>{idle();cut();msg(text,detail,button);if(act)tv.setSub(detail===undefined?none:undefined);};
    const w=type==='alignment'?Math.min(tv.options.visibilityWindow??WINDOW.alignment!,READS_MAX):tv.options.visibilityWindow??WINDOW[type],what=ITEMS[type],What=what[0].toUpperCase()+what.slice(1);
    if(tv.t?.format==='cram'&&!this.ref)return blank('Choose a reference','Add a matching indexed FASTA or 2bit file in Tracks.');
    if(type==='sequence'&&bpp>SEQ_BP_PER_PX)return blank('Zoom in to see bases','Blocks show at 2 bp per px or closer, letters at 7 px per base.');
    if(w!==undefined&&span<=w)c.forced=false;
    if(w!==undefined&&span>w&&!c.forced||c.capped===`${v.contig}:${v.start}:${v.end}`){
      const here=`This view is ${spanText(span)}. ${What} show at ${spanText(w??READS_MAX)} or less.`;
      return type==='alignment'?blank('Zoom in to see reads',here,[`Zoom to ${spanText(w!)}`,()=>{const q=p.view,at=(q.start+q.end)/2;this.setView({contig:q.contig,start:at-w!/2,end:at+w!/2},p);}])
        :blank(`Zoom in to see ${what}`,`${here} Load anyway reads up to 256 MiB.`,['Load anyway',()=>{c.forced=true;this.refresh();}]);
    }
    c.capped=undefined;
    const fc=this.asm.fileName(tv.id,v.contig),locus=formatLocus(toLocus(v));
    if(fc===undefined)return blank(`No ${what} in ${locus}`);
    const have=c.held?.contig===v.contig?c.held:undefined,now={start:v.start,end:v.end,bpPerPx:bpp};
    // Data loads again when the view leaves it, and when its allele grouping no longer matches whether the position is in view.
    const gin=this.grouped(tv,p),stale=(x?:Held)=>needsFetch(x,now,type)||!!x!.grouped!==gin;
    if(stale(have)&&!(c.pending?.contig===v.contig&&!stale(c.pending)))this.load(tv,p,c,fc,W,len);
    const d=have?c.data:undefined;
    tv.setLoading(tv.loading);
    if(!d){msg();cut();return;}
    const dens=d.type==='feature'?d.mode==='density':d.type==='variant'&&!!d.density,n=this.count(d,p),counted=type==='feature'||type==='variant'||type==='alignment';
    msg(d.type==='hic'&&!d.n?'No contact map for '+fc:counted&&!dens&&!n?`No ${what} in ${locus}`:undefined);
    const mm=d.type==='alignment'&&tv.options.colorBy==='modifications'?d.mods:undefined;
    cut(d.truncated?(d.type==='feature'?d.count??d.features.length:d.type==='variant'?d.at.start.length:d.type==='alignment'?d.batch.n:0):undefined,()=>this.zoomBy(2,0.5,p),mm?.cut!==undefined?modsCut(`${v.contig}:${num(mm.cut+1)}`):d.type==='alignment'&&d.sa?.cut?saCut(locus):undefined);
    if(mm?.bad&&!this.mbad.has(tv.id)){this.mbad.add(tv.id);this.emit('error',err('format',modsBad(tv.t?fileOf(tv.t):tv.file??tv.name,mm.bad,mm.why!),tv.id));}
    if(d.type==='variant'&&d.bad&&!this.pbad.has(tv.id)){this.pbad.add(tv.id);this.emit('error',err('format',bedpeBad(tv.t?fileOf(tv.t):tv.file??tv.name,d.bad.n,d.bad.why,d.bad.line),tv.id));}
    c.selected=this.selKey(tv,d,p);c.mate=this.mateKey(d,c.selected);
    let more:string|undefined;
    if(dens)more='density';
    else if(d.type==='feature')more=`${num(n)} in view`;
    else if(d.type==='variant')more=`${num(n)} record${n===1?'':'s'}`;
    else if(d.type==='alignment'){let m=this.depth.get(d);if(m===undefined)this.depth.set(d,m=d.cov.depth.reduce((a,b)=>Math.max(a,b),0));more=tv.options.sortBy?`sorted by ${tv.options.sortBy}`:`depth ${num(m)}`;}
    else if(d.type==='hic')more=d.bin?num(d.bin)+' bp bins, max '+d.max:'No contact map';
    else if(d.type==='signal')more=d.how;
    else more='both strands';
    if(act&&!tv.loading)tv.setSub(more);
    return d;
  }
  private load(tv:TrackView,p:Pane,c:Cell,contig:string,W:number,len:number):void{
    const v=p.view,ps=this.panes.length,bpPerPx=(v.end-v.start)/W,[start,end]=padWindow(v.start,v.end,len,tv.type==='alignment'?READS_MAX:undefined),n=++c.job,key=`${v.contig}:${v.start}:${v.end}`;
    // A result is dropped once a newer fetch of the cell started or its pane closed.
    const gone=()=>this.dead||c.job!==n||!this.panes.includes(p);
    // The job carries the allele grouping only while its position is in view: out of view the rows lay out ungrouped.
    const grouped=this.grouped(tv,p),options={...tv.options};delete options.groupContig;if(!grouped){delete options.group;delete options.groupKind;}
    c.loading=true;tv.progress=c.progress=[0,0];c.pending={contig:v.contig,start,end,bpPerPx,grouped};tv.setLoading(true);
    this.worker.fetch({track:tv.id,contig,start,end,bpPerPx,options,center:(v.start+v.end)/2,...(tv.type==='alignment'&&ps>1?{share:ps}:{})},(r,t)=>{if(!gone()){tv.progress=c.progress=[r,t];tv.setLoading(true);}},p).then(d=>{
      if(gone())return;c.loading=false;c.pending=undefined;c.cut=undefined;if(d.type==='signal'&&d.bad)this.srcFail(tv,d.bad);
      // A result that came back as a zoom request spans the whole job, so it is not held: a zoom-in inside it must fetch.
      if(d.type==='alignment'&&d.zoom){c.capped=key;c.data=c.held=undefined;}
      // The insert range of the library comes from the first fetch with 1,000 proper pairs.
      else{if(d.type==='alignment'&&!tv.insert&&(tv.insert=insertRange(d.batch))&&this.menuFor===tv)this.mnote?.();c.data=d;c.held={contig:v.contig,start:d.start,end:d.end,bpPerPx,grouped,density:d.type==='feature'?d.mode==='density':d.type==='variant'&&!!d.density};}
      if(this.gsay?.tv===tv&&(!this.gsay.p||this.gsay.p===p)){
        const a=d.type==='alignment'?d:undefined,L=a?.layout,G=L?.groups,tag=options.groupBy==='tag'?options.groupTag:undefined;this.gsay=undefined;
        // An allele grouping says its groups and the counts of its column, which the pointer readout gives too; a tag grouping says the tag and the number of groups, never a value.
        if(G&&L!.groupAt!==undefined){const at=`${v.contig}:${num(L!.groupAt+1)}`;this.sr.textContent=G.length?`Grouped at ${at}: ${G.map(g=>groupLabel(g,L!.groupKind!).replace(': ',' ')).join(', ')}; ${countsText(a!.cov,L!.groupAt-a!.cov.start)}${a!.mods&&tv.options.colorBy==='modifications'?'; '+modsText(a!,L!.groupAt-a!.cov.start,modView(options)):''}`:`No reads at ${at}`;}
        else if(G&&tag)this.sr.textContent=`Grouped by ${tag}: ${G.length} group${G.length===1?'':'s'}`;
      }
      this.gtFit(tv);this.refresh();
    },e=>{if(gone()||isAbort(e))return;c.loading=false;c.pending=undefined;this.fail(tv,e);});
  }
  /** Keeps the failed sources of a multi-signal track and fires one `error` event for each source not yet reported since the track opened. */
  private srcFail(tv:TrackView,list:SourceFail[]):void{
    for(const f of list){tv.bad.set(f.i,f);if(!tv.said.has(f.i)){tv.said.add(f.i);this.emit('error',err(f.code,sourceFailed(tv.name,f.i+1,tv.t!.sources![f.i].name,f),tv.id));}}
    tv.setSources();if(this.menuFor===tv)this.mref?.();this.refresh();
  }
  private fail(tv:TrackView,e:unknown):void{
    const err=e instanceof BrowserTrackError?e:new BrowserTrackError('format',(e as Error)?.message||String(e),FIX.format,tv.id);err.trackId??=tv.id;
    tv.setError(err,this.cur.view.contig,tv.t?fileOf(tv.t):tv.file??tv.name);this.emit('error',err);this.refresh();
  }
  /** Makes the view of a track and lists it. A track that could not be placed shows its error in place; one with `visible: false` is kept without a view in the page. */
  private place(t:ResolvedTrack|BrowserTrackError,input?:TrackInput):TrackView{
    const hooks={retry:(v:TrackView)=>this.retry(v),resized:(v:TrackView)=>{if(this.menuFor===v)this.mref?.();this.refresh();},menu:(v:TrackView,o:HTMLElement)=>this.menu(v,o),changed:()=>this.state()};
    if(t instanceof BrowserTrackError){
      // An unplaced track is named, and its format error titled, by its file.
      const c=typeof input==='object'?input:{url:input},f=fileName(c.url??c.file),file=f==='<file>'?undefined:f,tv=new TrackView(t.trackId!,c.name??file??'Track',undefined,c,hooks,this.large);tv.cells=this.panes.map(cell);tv.file=file;this.tracks.push(tv);this.list.append(tv.el);this.grab(tv);this.fail(tv,t);return tv;
    }
    const tv=new TrackView(t.id,t.name,t,t.options,hooks,this.large);tv.cells=this.panes.map(cell);
    // The row cursor of a genotype track draws while the track has focus.
    for(const e of ['focus','blur'])tv.el.addEventListener(e,()=>{if(tv.options.genotypes)this.refresh();});this.tracks.push(tv);tv.shown=t.options.visible!==false;
    if(tv.shown)this.list.append(tv.el);this.grab(tv);return tv;
  }
  private open(tv:TrackView,o?:Opening):Promise<void>{
    const n=++tv.job,on:OnProgress=(r,t)=>{if(tv.job===n&&tv.opening&&!this.dead){tv.progress=[r,t];tv.setLoading(true);}};
    tv.opening=true;tv.bad.clear();tv.said.clear();tv.progress=o?.at??[0,0];tv.info=undefined;tv.resetCells(c=>{c.job++;c.data=c.held=c.pending=undefined;});if(this.menuFor===tv)this.mref?.();this.refresh();
    if(o)o.on=on;
    return (o?o.p:this.worker.open(tv.t!,on)).then(info=>{
      if(this.dead||tv.job!==n)return;tv.opening=false;tv.progress=[0,0];tv.info=info;tv.setLabel();this.gtNoted(tv);this.srcFail(tv,info.bad??[]);this.asm.bind(tv.id,info.contigs);
      tv.nomap=info.contigs.length>0&&!info.contigs.some(c=>this.asm.canonical(c)!==undefined);this.picker?.refresh();this.refresh();
    },e=>{if(this.dead||tv.job!==n||isAbort(e))return;tv.opening=false;tv.progress=[0,0];this.fail(tv,e);});
  }
  private retry(tv:TrackView):void{tv.clearError();if(tv.info&&!tv.nomap){tv.resetCells(c=>{c.held=c.pending=undefined;});this.refresh();}else void this.open(tv);}
  /** Adds a track and resolves with its ID once the file is open or its error shows. A sequence file becomes the assembly's reference when there is none. */
  async addTrack(t:TrackInput):Promise<string>{
    let r:ResolvedTrack|BrowserTrackError;try{r=resolveTrack(t,this.taken);}catch(e){r=e as BrowserTrackError;}
    const tv=this.place(r,t);this.state();if(tv.t&&tv.shown)await this.open(tv);
    if(tv.type==='sequence'&&tv.info&&!tv.err&&this.ref===undefined&&!this.dead&&this.tracks.includes(tv)){this.ref=tv.id;this.worker.assembly({ref:tv.id,aliases:this.asm.aliases});this.stale(true);}
    this.chrome();return tv.id;
  }
  /** Drops the data every alignment track holds, after the reference sequence changed: its shared base marks and the `Load a sequence` note follow the sequence of the worker, so the tracks in view fetch again. */
  private stale(referenceChanged=false):void{
    for(const t of this.tracks)if(t.type==='alignment'){
      if(referenceChanged&&t.t?.format==='cram'&&t.info){
        this.drop(t);t.clearError();t.insert=undefined;
        t.cells.forEach((c,i)=>{this.worker.cancel(t.id,this.panes[i]);c.job++;c.loading=false;c.data=c.held=c.pending=c.capped=undefined;});
        t.setLoading(false);
      }else t.resetCells(c=>{if(c.held)c.held={...c.held,start:Infinity,end:-Infinity};c.pending=undefined;});
    }
    this.refresh();
  }
  removeTrack(id:string):void{
    const i=this.tracks.findIndex(t=>t.id===id);if(i<0)return;const [tv]=this.tracks.splice(i,1);
    this.drop(tv);if(this.menuFor===tv)this.panels.close('menu');
    tv.job++;tv.resetCells(c=>{c.job++;});tv.dispose();tv.el.remove();this.worker.close(id);this.taken.delete(id);this.gnone.delete(id);
    if(id===this.ref){this.ref=undefined;this.worker.assembly({aliases:this.asm.aliases});this.stale(true);}
    this.chrome();this.refresh();this.state();
  }
  /** Lets go of a track's selection and its detail panel. */
  private drop(tv:TrackView):void{if(this.sel?.tv===tv){this.sel=undefined;this.sr.textContent='';this.panels.close('detail');}}
  /** Makes `n` the name index, or clears it. The row of a local names file that waited goes. */
  private setNames(n?:NamesConfig):void{
    const r=resolveNames(n);this.ncfg=r.names||r.local?n:undefined;this.nsrc=r.names;this.nsaid=this.ndown=false;this.worker.nameIndex(r.names&&{data:r.names.data,index:r.names.index});
    if(r.names)this.locals=this.locals.filter(x=>!x.names);this.picker?.refresh();this.tb.names();
  }
  private async addFiles(fs:File[]):Promise<void>{const p=pairNames(fs);if(p.names)this.setNames(p.names);await Promise.all(pairFiles(p.rest).map(c=>this.addTrack(c)));}
  private reopen(id:string,fs:File[]):void{
    const l=this.locals.find(x=>x.id===id);
    if(l?.names){const p=pairNames(fs).names;if(p)this.setNames(p);return;}
    const cs=l?.config?.sources,ls=Array.isArray(cs)?cs.flatMap(s=>s&&typeof s==='object'&&s.local!==undefined?[s.local]:[]):undefined;
    if(l&&ls?.length){
      const miss=ls.filter(n=>!fs.some(f=>f.name===n));
      if(miss.length){l.note=line(sourcesMissing(l.name,miss));this.picker?.refresh();return;}
      this.locals=this.locals.filter(x=>x!==l);this.taken.delete(id);
      void this.addTrack({...l.config,id:l.id,name:l.name,sources:l.config!.sources!.map(s=>{if(!s||typeof s!=='object'||s.local===undefined)return s;const {local,...r}=s;return {...r,file:fs.find(f=>f.name===local)!};})});return;
    }
    const c=pairFiles(fs)[0];if(!l||!c)return;
    this.locals=this.locals.filter(x=>x!==l);this.taken.delete(id);void this.addTrack({...l.config,...c,id:l.id,name:l.name});
  }
  /** The tracks that show, in order, back into the page. */
  private sync():void{this.list.append(...this.tracks.filter(t=>t.shown).map(t=>t.el));}
  /** Moves a track by one place among the tracks that show. */
  private move(tv:TrackView,d:-1|1):void{
    const sh=this.tracks.filter(t=>t.shown),i=sh.indexOf(tv),n=sh[i+d];if(!n)return;
    this.tracks.splice(this.tracks.indexOf(tv),1);this.tracks.splice(this.tracks.indexOf(n)+(d>0?1:0),0,tv);this.sync();this.state();
  }
  private toggle(tv:TrackView,on:boolean):void{
    if(tv.shown===on)return;tv.shown=on;tv.options.visible=on;
    if(on){this.sync();if(tv.t&&!tv.info&&!tv.opening&&!tv.err)void this.open(tv);}
    else{tv.el.remove();this.worker.cancel(tv.id);tv.job++;tv.opening=false;tv.resetCells(c=>{c.job++;c.loading=false;c.pending=undefined;});tv.setLoading(false);this.drop(tv);}
    this.chrome();this.refresh();this.state();
  }
  /** Writes options to a track; a value of undefined deletes the key. The data loads again unless the change only alters the drawing. */
  private setOptions(tv:TrackView,p:Partial<TrackConfig>):void{
    const o=tv.options as Record<string,unknown>,was=o.colorBy;let load=false;if('arcs' in p)tv.band=false;
    for(const [k,v] of Object.entries(p)){if(v===undefined)delete o[k];else o[k]=v;if(!DRAWN.has(k)&&!(k==='mode'&&tv.type==='alignment'))load=true;}
    // The calls come with the fetch, so a switch into the mode loads; the cutoff and the code redraw from the data in hand.
    if(p.colorBy==='modifications'&&was!=='modifications')load=true;
    // An allele grouping, a tag grouping and Sort at center are one at a time: the one that was set stays.
    if(p.groupBy!==undefined){delete o.group;delete o.sortBy;}else if(p.group!==undefined||p.sortBy!==undefined){delete o.groupBy;delete o.groupTag;if(p.group!==undefined)delete o.sortBy;else delete o.group;}
    if(o.group===undefined){delete o.groupKind;delete o.groupContig;}
    // The data in hand stays on screen until the new window arrives.
    if(load)tv.resetCells(c=>{if(c.held)c.held={...c.held,start:Infinity,end:-Infinity};if(c.pending)c.job++;c.pending=undefined;});
    if('genotypes' in p){tv.setLabel();this.gtNoted(tv);this.gtFit(tv);}
    this.chrome();this.refresh();this.state();
  }
  private menu(tv:TrackView,opener:HTMLElement):void{
    const same=this.menuFor===tv&&this.panels.has('menu');this.panels.close('menu');if(same)return;
    this.openPanel('menu','Track menu','menu',({trackMenu})=>{
      if(!this.tracks.includes(tv))return;
      const file=tv.t?fileOf(tv.t):tv.file??tv.name,el=trackMenu(tv,file,{data:()=>{this.panels.close('menu');this.commands('Track data',opener,tv);},set:p=>{if(('arcs' in p||'genotypes' in p)&&tv.type==='variant'&&tv.options.height===undefined&&tv.height===varHeight(tv.options.arcs,tv.t?.format,this.large,tv.options.genotypes))tv.setHeight(varHeight('arcs' in p?p.arcs:tv.options.arcs,tv.t?.format,this.large,'genotypes' in p?p.genotypes:tv.options.genotypes));if('frames' in p&&tv.type==='sequence')tv.setHeight(seqHeight(p.frames,this.large));if('layout' in p&&tv.t?.sources){const n=tv.t.sources.length;tv.setHeight(sigHeight(n,layoutOf(n,p.layout),this.large));}if(p.groupBy==='tag'||p.groupTag)this.gsay={tv};this.setOptions(tv,p);},height:n=>{tv.setHeight(n);this.state();},move:d=>this.move(tv,d),remove:()=>this.removeTrack(tv.id),group:()=>this.groupKey(tv),ungroup:()=>this.ungroup(tv),genotypeView:g=>this.genotypeView(tv.id,g),retry:()=>{void this.open(tv);}},this.cur.view.contig,this.colors,this.panes.length);
      this.menuFor=tv;this.mnote=el.renote;this.mref=el.refresh;this.panels.show('menu',el,opener,false,{anchor:true,scrim:true,focus:'opener',onClose:()=>{if(this.menuFor===tv)this.menuFor=this.mnote=this.mref=undefined;}});
    });
  }
  /** Resolves a panel module. A failure is reported once, by the latest click on its panel, and resolves undefined; a failed `import()` stays failed until a page reload. */
  private async loadMod<K extends keyof PanelMods>(k:K,label:string,current:()=>boolean):Promise<Loaded<K>|undefined>{
    try{return await this.mods[k]() as Loaded<K>;}catch(e){
      if(current()&&!this.dead){const m=panelLoad(label,(e as Error)?.message||String(e));this.emit('error',err('http',m));this.refuse(`${m.what}. Reload the page to try again.`);}
      return undefined;
    }
  }
  /** Opens panel `key` once its module has loaded. The latest click wins; the late panel is dropped when the browser is gone, a newer click took over, Esc cancelled it or the panel is open. */
  private openPanel<K extends keyof PanelMods>(key:string,label:string,k:K,show:(m:Loaded<K>)=>void):void{
    const n=(this.opens.get(key)??0)+1,cur=()=>this.opens.get(key)===n;this.opens.set(key,n);this.pend.add(key);
    void this.loadMod(k,label,cur).then(m=>{if(!cur())return;this.pend.delete(key);if(m&&!this.dead&&!this.panels.has(key))show(m);});
  }
  /** Esc: every open that still waits for its module becomes stale. */
  private cancelLoads():void{for(const k of this.pend)this.opens.set(k,(this.opens.get(k)??0)+1);this.pend.clear();if(this.dwait){this.dwait=false;this.dseq++;}}
  /** The rows of the track selector: each track with its folder path and metadata, the inline values over the trackMeta row. */
  private selRows():SelRow[]{return this.tracks.map(t=>({id:t.id,name:t.name,kind:t.kind,swatch:t.swatch,shown:t.shown,...mergeMeta(t.options,this.meta.get(t.id))}));}
  /** Shows the tracks of `ids`, with one `state` event. */
  private showAll(ids:string[]):void{
    this.hold=true;
    try{for(const id of ids){const t=this.tracks.find(x=>x.id===id);if(t)this.toggle(t,true);}}finally{this.hold=false;}
    this.state();
  }
  private tracksPanel(opener:HTMLElement):void{
    if(this.panels.has('tracks')){this.panels.close('tracks');return;}
    this.openPanel('tracks','Track selector','selector',({selector})=>{
      const p=selector({
        rows:()=>this.selRows(),locals:()=>this.locals,view:this.sv,gen:()=>this.mgen,warn:()=>this.metaErr,showAll:ids=>this.showAll(ids),
        toggle:(id,on)=>{const t=this.tracks.find(x=>x.id===id);if(t)this.toggle(t,on);},
        menu:(id,o)=>{const t=this.tracks.find(x=>x.id===id);if(t)this.menu(t,o);},
        addUrl:u=>{void this.addTrack(u);},addFiles:f=>{void this.addFiles(f);},reopen:(id,f)=>this.reopen(id,f),close:()=>{this.panels.close('tracks');}
      });
      this.picker=p;this.panels.show('tracks',p.el,opener,false,{anchor:true,scrim:true,focus:'opener',onClose:()=>{this.picker=undefined;}});
    });
  }
  /** Drag of a label by its grip: the track follows the pointer, a line marks the gap it would land in, and the drop reorders. */
  private grab(tv:TrackView):void{
    const g=tv.grip,lay=(y:number)=>{
      const m=this.moving;if(!m)return;const dy=y-m.at,others=m.others;tv.el.style.setProperty('--ak-dy',dy+'px');tv.el.style.opacity='1';tv.el.setAttribute('data-drag','');g.style.opacity='1';
      m.gap=others.filter(o=>{const r=o.el.getBoundingClientRect();return r.top+r.height/2<y;}).length;m.y=y;
      const top=this.list.getBoundingClientRect().top,r=m.gap<others.length?others[m.gap].el.getBoundingClientRect().top:others.length?others[others.length-1].el.getBoundingClientRect().bottom:top;
      m.line.style.top=r-top+'px';if(!m.line.isConnected)this.list.append(m.line);
    };
    const end=()=>{
      const m=this.moving;this.moving=undefined;if(!m)return;
      m.line.remove();tv.el.removeAttribute('data-drag');tv.el.style.removeProperty('--ak-dy');tv.el.style.removeProperty('opacity');g.style.removeProperty('opacity');
      return m;
    };
    g.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;try{g.setPointerCapture?.(e.pointerId);}catch{/* no capture for a synthetic pointer */}e.preventDefault();
      this.moving={tv,at:e.clientY,others:this.tracks.filter(t=>t.shown&&t!==tv),gap:0,line:h('div','ak-dropline'),y:e.clientY};
    });
    g.addEventListener('pointermove',e=>{if(this.moving?.tv===tv)lay(e.clientY);});
    g.addEventListener('pointerup',()=>{
      const m=end();if(!m||m.tv!==tv)return;
      const next=[...m.others.slice(0,m.gap),tv,...m.others.slice(m.gap)],now=this.tracks.filter(t=>t.shown);
      if(next.every((t,i)=>t===now[i]))return;
      let k=0;this.tracks=this.tracks.map(t=>t.shown?next[k++]:t);this.sync();this.state();
    });
    g.addEventListener('pointercancel',()=>{end();});
  }
  /** The items of a track in view that its last drawing can outline, in order: an item in a row under the track's height, or in a 1 px read row, is left out. */
  private itemsFor(tv:TrackView,p:Pane):Item[]{
    const v=p.view,c=tv.cells[this.panes.indexOf(p)];if(c.held?.contig!==v.contig)return [];const drawn=new Set(c.hits.map(x=>x.key));
    return itemsOf(c.data,v.start,v.end,this.asm.fileName(tv.id,v.contig)).filter(x=>drawn.has(x.key));
  }
  private say(it:Item,i:number,n:number,p:Pane,tv:TrackView):void{const k=tv.cross?.joined.get(`${this.panes.indexOf(p)}:${it.key}`);this.sr.textContent=`${it.name}, ${it.kind}, ${p.view.contig}:${num(it.start+1)}-${num(it.end)}${it.mate?`, mate ${it.mate}`:it.single?', single breakend':''}${k!==undefined&&k<this.panes.length?`, linked to region ${k+1}`:''}, item ${i+1} of ${n}`;}
  private same=(a:Item,b:Item)=>a.di.key===b.di.key&&a.start===b.start;
  private pick(tv:TrackView,it:Item,i:number,n:number,p:Pane):void{this.sel={tv,it,pane:p,contig:p.view.contig};this.say(it,i,n,p,tv);this.refresh();}
  /** The region a step or Enter on `tv` works in: that of its selection, else the active one. */
  private selAt(tv:TrackView):Pane{return this.sel?.tv===tv?this.sel.pane:this.cur;}
  /** `]` and `[`: the next or previous item in view becomes the current one; the first press takes the item nearest the center line. The view stays. */
  private step(tv:TrackView,d:1|-1):void{
    const p=this.selAt(tv),list=this.itemsFor(tv,p);if(!list.length){this.sr.textContent='';return;}
    let i=this.sel?.tv===tv?list.findIndex(x=>this.same(x,this.sel!.it)):-1;
    i=i<0?nearest(list,(p.view.start+p.view.end)/2):Math.max(0,Math.min(list.length-1,i+d));
    this.pick(tv,list[i],i,list.length,p);
  }
  /** Enter on a focused multi-signal track: the value of every source at the center of the active region, in the live region. */
  private readAt(tv:TrackView):void{
    const p=this.cur,v=p.view,k=tv.cells[this.panes.indexOf(p)],d=k?.last,o=k?.drawn;if(d?.type!=='signal'||!o||(d.series??1)<2)return;
    const c=Math.floor((v.start+v.end)/2),w=d.values.length/d.series!,i=Math.floor((c-d.start)*w/Math.max(d.end-d.start,1));
    this.sr.textContent=`${tv.name} at ${v.contig}:${num(c+1)}: ${lineTexts(d,o,i).join(', ')}`;
  }
  /** Enter on a focused track: the detail of the current item, or of the first item in view. */
  private enter(tv:TrackView):void{
    if(tv.t?.sources){this.readAt(tv);return;}
    const p=this.selAt(tv),list=this.itemsFor(tv,p);if(!list.length)return;
    let i=this.sel?.tv===tv?list.findIndex(x=>this.same(x,this.sel!.it)):-1;if(i<0)i=0;
    this.pick(tv,list[i],i,list.length,p);this.openDetail(tv,list[i],true,p);this.gtSay(tv,true);
  }
  /** A press and release at one point of a track: the item under it becomes current and its detail opens. */
  private click(tv:TrackView,x:number,y:number,p:Pane):void{
    const i=this.panes.indexOf(p);if(i<0)return;
    const r=tv.body.getBoundingClientRect(),px=this.localX(x-r.left-this.box(p).left,p),py=y-r.top,hit=lastHit(tv.cells[i].hits,px,py);if(!hit)return;
    const d=this.reads(tv,p),at=/^@(\d+):(.)/.exec(hit.key);
    if(d&&at){this.groupAt(tv,+at[1],at[2]==='i'?'ins':at[2]==='d'?'del':'base',true,p);return;}
    const jn=/^j(\d+)$/.exec(hit.key);if(d&&jn){this.junction(tv,d,+jn[1],p);return;}
    if(d&&hit.key==='m'){const pos=Math.floor(p.view.start+px/this.width(p)*(p.view.end-p.view.start)),j=pos-d.cov.start;if(j>=0&&j<d.cov.depth.length)this.coverage(tv,d,j,p);return;}
    // The coverage area: a shared column groups there, any other opens its counts.
    if(d&&hit.key==='c'){
      const v=p.view,pos=Math.floor(v.start+px/this.width(p)*(v.end-v.start)),j=pos-d.cov.start,g=j>=0&&j<d.cov.depth.length?changeAt(d.cov,j):undefined;
      if(g&&tv.options.mode!=='density')this.groupAt(tv,pos,g.kind,true,p);else if(j>=0&&j<d.cov.depth.length)this.coverage(tv,d,j,p);
      return;
    }
    if(hit.key==='g'){this.gtClick(tv,p,i,px,py);return;}
    const list=this.itemsFor(tv,p),k=list.findIndex(it=>it.key===hit.key);if(k<0)return;
    this.pick(tv,list[k],k,list.length,p);this.openDetail(tv,list[k],false,p);
  }
  /** A press on a cell of the sample rows: the variant of that column becomes current and opens its detail, and the row cursor goes to the sample of that row. */
  private gtClick(tv:TrackView,p:Pane,i:number,x:number,y:number):void{
    const k=tv.cells[i],d=k.last,w=k.drawn?.gtv,g=k.gt;if(d?.type!=='variant'||!d.gt||!w||!g)return;
    const a=gtAt(g,d.gt,w,x,y,variantRows(tv.height,!!k.drawn!.band,true).free),r=a&&d.records[a.rec];if(!a||!r)return;
    const key=drawKey(r),list=itemsOf(d,p.view.start,p.view.end,this.asm.fileName(tv.id,p.view.contig)),j=list.findIndex(it=>it.key===key);if(j<0)return;
    tv.gtCursor=w.order.indexOf(a.sample);this.pick(tv,list[j],j,list.length,p);this.openDetail(tv,list[j],false,p);
  }
  /** The cells and record index of the variant selected on `tv`, when it sits in the data of the active region: the calls that sort by call ranks by. */
  private gtSrc(tv:TrackView):{d:VariantData;rec:number}|undefined{
    const s=this.sel;if(!s||s.tv!==tv||s.pane!==this.cur)return;
    const c=tv.cells[this.panes.indexOf(s.pane)],d=c?.data;if(d?.type!=='variant'||!d.gt?.cells.length||c.held?.contig!==s.pane.view.contig)return;
    let m=this.gtr.get(tv);if(!m||m.d!==d||m.it!==s.it){m={d,it:s.it,rec:d.records.findIndex(r=>drawKey(r)===s.it.key)};this.gtr.set(tv,m);}
    return m.rec>=0?m:undefined;
  }
  /** The row height, row count and clamped first row of a genotype track; `band` is whether the arc band shows, by the last drawing when not given. */
  private gtGeom(tv:TrackView,band=!!tv.cells.find(c=>c.drawn)?.drawn?.band):ReturnType<typeof gtRows>{
    return gtRows(tv.height,variantRows(tv.height,band,true).free,tv.gtOrder?.length??0,tv.options.sampleHeight,tv.gtRow);
  }
  /** Lists the samples of `tv` in row order from its sort and filter. With `keep` the cursor follows its sample to the new row and scrolls into view; without it the rows and the cursor go back to the start. */
  private gtBuild(tv:TrackView,keep:boolean,band?:boolean):void{
    const names=tv.info!.samples!,n=names.length,s=tv.gtSort==='call'?this.gtSrc(tv):undefined,was=keep&&tv.gtCursor>=0?tv.gtOrder?.[tv.gtCursor]:undefined;
    tv.gtOrder=gtOrder(names,tv.gtSort,tv.gtFilter,s&&s.d.gt!.cells.subarray(s.rec*n,s.rec*n+n));this.gtb.set(tv,{names,d:s?.d,rec:s?.rec});
    if(!keep){tv.gtRow=0;tv.gtCursor=-1;return;}
    const c=was===undefined?-1:tv.gtOrder.indexOf(was),g=this.gtGeom(tv,band);tv.gtCursor=c;
    if(c>=0&&g.rows)tv.gtRow=c<g.first?c:c>=g.first+g.rows?c-g.rows+1:g.first;
  }
  /** The sample rows a genotype track draws now, or undefined for a track with no genotypes or no samples. The order is made again when the samples changed and, under sort by call, when the selected variant did. The scrollbar and the keys follow the drawing, in `update`. */
  private gtView(tv:TrackView,band:boolean):GtView|undefined{
    if(tv.type!=='variant'||!tv.options.genotypes||!tv.info?.samples?.length){tv.gtShow(false);return;}
    const m=this.gtb.get(tv),s=tv.gtSort==='call'?this.gtSrc(tv):undefined;
    if(!tv.gtOrder||m?.names!==tv.info.samples||tv.gtSort==='call'&&(m.d!==s?.d||m.rec!==s?.rec))this.gtBuild(tv,m?.names===tv.info.samples,band);
    const g=this.gtGeom(tv,band);tv.gtRow=g.first;
    return {order:tv.gtOrder!,first:g.first,rh:g.rh,...tv.gtCursor>=0&&(tv.el.getRootNode() as Document).activeElement===tv.el&&{cursor:tv.gtCursor}};
  }
  /** Orders and filters the sample rows of a genotype track, in memory: `sort` is file order, `name` or `call` (the calls at the variant selected on the track); `filter` keeps the names that hold its first 100 characters, case ignored. The rows and the cursor go to row 0. Nothing is written to the track options or the state. A track without genotypes does nothing. */
  genotypeView(id:string,o:{sort?:'file'|'name'|'call';filter?:string}):void{
    const tv=this.tracks.find(t=>t.id===id);if(!tv||this.dead||tv.type!=='variant'||!tv.options.genotypes||!tv.info?.samples?.length)return;
    if(o.sort==='file'||o.sort==='name'||o.sort==='call')tv.gtSort=o.sort;if(typeof o.filter==='string')tv.gtFilter=o.filter.slice(0,100);
    this.gtBuild(tv,false);tv.gtCursor=0;const m=Math.min(this.gtGeom(tv).rows,tv.gtOrder!.length);
    this.sr.textContent=tv.gtOrder!.length?`Genotypes of ${tv.name}: rows 1 to ${m} of ${tv.gtOrder!.length} samples${`, sorted by ${tv.gtSort==='file'?'file order':tv.gtSort}`}`:`Genotypes of ${tv.name}: no samples listed`;
    this.refresh();
  }
  /** What the detail panel shows of the samples of `tv`: undefined with genotypes off, null with no row cursor, else the name and column of the cursor sample. */
  private gtSample(tv:TrackView):{name:string;index:number}|null|undefined{
    if(!this.gtOn(tv))return undefined;const c=tv.gtCursor,i=c>=0?tv.gtOrder![c]:undefined;
    return i===undefined?null:{name:gtName(tv.info!.samples!,i),index:i};
  }
  /** The `Figure` entry of the sample rows as drawn: the shown order, the first row and the row height. No names, no filter text. */
  private gtFig(tv:TrackView):{gt?:{order:Int32Array;first:number;rh:number}}{const w=this.gtOn(tv)&&!tv.err?tv.cells[0].drawn?.gtv:undefined;return w?{gt:{order:w.order,first:w.first,rh:w.rh}}:{};}
  /** True for a variant track with genotypes on, sample columns and a row order (a filter may leave it empty). */
  private gtOn(tv:TrackView):boolean{return tv.type==='variant'&&!!tv.options.genotypes&&!!tv.info?.samples?.length&&!!tv.gtOrder;}
  /** True when a column of `tv` drew its sample rows last frame: none in density, in a pane cut by the cell cap or under a track too short for one row. */
  private gtDrawn(tv:TrackView):boolean{return this.gtOn(tv)&&tv.cells.some(c=>c.gt);}
  /** The live text of the row cursor: the sample, its call class at the selected variant when that sits in the active region, its locus (with the alleles on `enter`) and the row. */
  private gtSay(tv:TrackView,enter=false):void{
    if(!this.gtOn(tv)||tv.gtCursor<0||tv.gtCursor>=tv.gtOrder!.length)return;
    const o=tv.gtOrder!,c=tv.gtCursor,s=o[c],nm=gtName(tv.info!.samples!,s),m=this.gtSrc(tv);
    if(!m){if(!enter)this.sr.textContent=`${nm}, sample ${c+1} of ${o.length}`;return;}
    const r=m.d.records[m.rec],w=GT_WORDS[m.d.gt!.cells[m.rec*m.d.gt!.n+s]&7],at=`${r.contig}:${num(r.pos)}`;
    this.sr.textContent=enter?`${nm}, ${w}, ${at} ${r.ref}>${r.alt.join(',')}`:`${nm}, ${w}, ${at}, sample ${c+1} of ${o.length}`;
  }
  /** A vertical wheel over the sample rows (inside the body, between the first row and the last drawn row) of a genotype track moves the first row by the rows the delta spans, at least 1. At an end nothing moves and the page gets the wheel. */
  private gtWheel(e:WheelEvent):void{
    const tv=this.tracks.find(x=>x.el===(e.target as Element).closest?.('.ak-track'));if(!tv||!this.gtDrawn(tv))return;
    const g=this.gtGeom(tv),n=tv.gtOrder!.length,free=variantRows(tv.height,!!tv.cells.find(c=>c.drawn)?.drawn?.band,true).free;
    const y=e.clientY-tv.body.getBoundingClientRect().top;
    if(!(n>g.rows)||!tv.body.contains(e.target as Node)||y<free||y>=free+g.rows*g.rh)return;
    const to=Math.min(n-g.rows,Math.max(0,g.first+Math.sign(e.deltaY)*Math.max(1,Math.round(Math.abs(e.deltaY)/g.rh))));
    if(to===g.first)return;e.preventDefault();tv.gtRow=to;this.refresh();
  }
  /** The keys of a focused genotype track: Up, Down, PageUp, PageDown, Home and End move the row cursor and scroll it into view, `s` cycles the sort. At an end of the list the key passes to the page. */
  private gtKey(tv:TrackView,e:KeyboardEvent):boolean{
    if(!this.gtDrawn(tv))return false;
    if(e.key==='s'){e.preventDefault();this.genotypeView(tv.id,{sort:tv.gtSort==='file'?'name':tv.gtSort==='name'?'call':'file'});return true;}
    const n=tv.gtOrder!.length,c=tv.gtCursor,g=this.gtGeom(tv),pg=Math.max(1,g.rows-1);
    const to=e.key==='ArrowDown'?c+1:e.key==='ArrowUp'?Math.max(c-1,0):e.key==='PageDown'?c+pg:e.key==='PageUp'?Math.max(c-pg,0):e.key==='Home'?0:e.key==='End'?n-1:undefined;
    if(to===undefined||!n)return false;
    const k=Math.min(n-1,to);if(k===c)return false;
    e.preventDefault();tv.gtCursor=k;if(g.rows)tv.gtRow=k<g.first?k:k>=g.first+g.rows?k-g.rows+1:g.first;
    this.gtSay(tv);this.refresh();return true;
  }
  /** Fires the `error` event of a VCF track with `genotypes` and no sample columns, once for the track. */
  private gtNoted(tv:TrackView):void{
    if(tv.type!=='variant'||tv.t?.format!=='vcf'||!tv.options.genotypes||!tv.info||tv.info.samples?.length||this.gnone.has(tv.id))return;
    this.gnone.add(tv.id);this.emit('error',err('format',gtNone(tv.t?fileOf(tv.t):tv.file??tv.name),tv.id));
  }
  /** The key the painter outlines in `tv` for the current item, if it is in `d`. A read is found again by name and flag, because its index belongs to one fetch. */
  private selKey(tv:TrackView,d:TrackData,p:Pane):string|undefined{
    const s=this.sel;if(!s||s.tv!==tv||s.contig!==p.view.contig)return undefined;
    if(d.type!=='alignment')return s.it.key;
    const b=d.batch;for(let i=0;i<b.n;i++)if(b.start[i]===s.it.start&&readKey(b,i)===s.it.di.key)return String(i);
    return undefined;
  }
  /** The key of the mate of the read `key`, when the data lays it out: the primary read of that name at its mate position. */
  private mateKey(d:TrackData,key?:string):string|undefined{
    if(d.type!=='alignment'||key===undefined)return undefined;
    const b=d.batch,i=+key,n=readName(b,i);if(!paired(b.flag[i])||b.mateRef[i]!==d.tid)return undefined;
    for(const j of d.layout.idx)if(j!==i&&b.start[j]===b.matePos[i]&&b.matePos[j]===b.start[i]&&!(b.flag[j]&0x900)&&readName(b,j)===n)return String(j);
    return undefined;
  }
  /** The legend note of an alignment track: the no-sequence note, then in the mode the note of the calls in hand. Cells with no calls, or a zoom request, add none. */
  private legendNote(t:TrackView,rd?:AlignmentData):{note?:string}{
    const ms=t.options.colorBy==='modifications'?t.cells.flatMap(c=>{const d=c.data;return d?.type==='alignment'&&d.mods&&!d.zoom?[d.mods]:[];}):[],mn=ms.length?modsNote(ms,modView(t.options).k):undefined,n=[rd?.noRef?'Load a sequence to mark shared base changes':undefined,mn,...this.linkNote(t),...this.arcNotes(t),...this.gtNotes(t)].filter(Boolean).join('. ');
    return n?{note:n}:{};
  }
  /** The note of the read links an alignment track left out at the cap. */
  private linkNote(t:TrackView):string[]{const n=t.cross?.linksCut??0;return n>0?[`${num(n)} read ${n===1?'link':'links'} not drawn: 500 draw per track`]:[];}
  /** The notes of the arcs of a variant track: the count left out, the density cut and a track too short for the band. */
  private arcNotes(t:TrackView):string[]{
    if(t.type!=='variant')return [];
    const a=t.options.arcs,ds=t.cells.flatMap(c=>c.data?.type==='variant'?[c.data]:[]),be=ds.some(d=>(d.breakends??0)>0),om=t.cells.reduce((s,c)=>s+(c.arcs?.omitted??0),0),jn=t.cross?.joinsCut??0;
    return [om>0?`${num(om)} ${om===1?'arc':'arcs'} not drawn: 500 draw per region, longest first`:'',jn>0?`${num(jn)} ${jn===1?'join':'joins'} not drawn: 500 draw per track`:'',ds.some(d=>d.density&&((d.breakends??0)>0||a==='on'))?'Arcs show at 5,000 records or fewer in the window':'',a!=='off'&&t.height<BAND_H_MIN&&(a==='on'||t.band||be)?'Arcs need a track 34 px or taller':''];
  }
  /** Decides which panes of a genotype track keep their cells: the active pane first, then left to right, while the running sum stays within `GT_CELLS`. A pane that does not fit drops its bytes and keeps `rows` and `n`; a pane that fits again is taken in and fetches again. A pane counts its held cells, 0 while reset, and the cells it would need while its bytes are dropped. Runs on an arrival and on a layout change, not on a change of the active pane. */
  private gtFit(tv:TrackView):void{
    if(tv.type!=='variant'||!tv.options.genotypes){tv.gtOver=false;tv.resetCells(c=>{c.cut=undefined;});return;}
    const cs=tv.cells;let s=0,j=0,k=0,n=0;
    for(const i of [this.active,...cs.keys()].filter((i,x,a)=>cs[i]&&a.indexOf(i)===x)){
      const c=cs[i],d=c.data,g=d?.type==='variant'?d.gt:undefined,need=g?g.rows*g.n:0,reset=!c.held||c.held.start===Infinity;
      const m=c.cut?need:reset||!g?0:g.cells.length||(need>GT_CELLS?need:0);
      if(m)k++,n+=m;
      if(s+m<=GT_CELLS){s+=m;if(m)j++;if(c.cut&&!reset)c.held={...c.held!,start:Infinity,end:-Infinity};}
      else if(g?.cells.length){(d as VariantData).gt={...g,cells:new Uint8Array(0)};c.cut=true;}
    }
    const over=j<k;tv.gtJK=[j,k];
    if(over&&!tv.gtOver)this.emit('error',err('format',gtCap(tv.t?fileOf(tv.t):tv.file??tv.name,n,k,j),tv.id));
    tv.gtOver=over;
  }
  /** A view change of a pane whose bytes were dropped fetches it again, since a view inside the held window would not; every genotype track then decides its set again. */
  private gtMoved(p:Pane):void{
    const i=this.panes.indexOf(p);
    for(const tv of this.tracks){
      if(tv.type!=='variant'||!tv.options.genotypes)continue;
      const c=tv.cells[i];if(c?.cut&&c.held){c.held={...c.held,start:Infinity,end:-Infinity};c.cut=undefined;}
      this.gtFit(tv);
    }
  }
  /** The notes of the sample rows of a variant track: a window in density, a window with no GT field, a filter that lists no sample, and sort by call without a selected variant in the active region. The filter text stays in the DOM. */
  private gtNotes(t:TrackView):string[]{
    if(t.type!=='variant'||!t.options.genotypes||!t.info?.samples?.length)return [];
    const ds=t.cells.flatMap(c=>c.data?.type==='variant'?[c.data]:[]);
    return [ds.some(d=>d.density&&(t.options.mode==='density'||!d.records.length))?'Genotypes show at 5,000 records or fewer in the window':'',ds.some(d=>d.gt?.none)?'No GT field in view':'',t.gtOver?`Genotypes drawn in ${t.gtJK[0]} of ${t.gtJK[1]} regions`:'',t.gtOrder&&!t.gtOrder.length&&t.gtFilter?`No sample name holds "${t.gtFilter}"`:'',t.gtSort==='call'&&!this.gtSrc(t)?'Select a variant to sort by its calls':''];
  }
  /** The alignment data a track holds for the contig in view. */
  private reads(tv:TrackView,p=this.panes[0]):AlignmentData|undefined{const c=tv.cells[this.panes.indexOf(p)],d=c.data;return c.held?.contig===p.view.contig&&d?.type==='alignment'&&!d.zoom?d:undefined;}
  /** True while the position of a track's allele grouping is in the view of a pane. */
  private grouped(tv:TrackView,p:Pane):boolean{const o=tv.options,g=o.group,v=p.view;return tv.type==='alignment'&&g!==undefined&&v.contig===(o.groupContig??this.panes[0].view.contig)&&g>v.start&&g-1<v.end;}
  private ungroup(tv:TrackView):void{if(tv.options.group!==undefined)this.setOptions(tv,{group:undefined,groupKind:undefined});}
  /** Groups the reads of a track by allele at the 0-based position `pos`; the live region says the groups and the counts of the column once they load, or `No reads at chr1:51` when no read is over it. With `toggle`, the same position and kind again ends the grouping. */
  private groupAt(tv:TrackView,pos:number,kind:GroupKind,toggle:boolean,p=this.cur):void{
    const o=tv.options,k=kind==='base'?undefined:kind,c=p.view.contig;
    if(toggle&&o.group===pos+1&&o.groupKind===k&&(o.groupContig??this.panes[0].view.contig)===c){this.ungroup(tv);this.sr.textContent='Grouping cleared';return;}
    this.gsay={tv,p};this.setOptions(tv,{group:pos+1,groupKind:k,groupContig:c});
  }
  /** `g` on a focused alignment track: groups at the shared change nearest the center line in view, or ends the grouping. */
  private groupKey(tv:TrackView):void{
    if(tv.options.group!==undefined){this.ungroup(tv);this.sr.textContent='Grouping cleared';return;}
    const p=this.cur,d=this.reads(tv,p),v=p.view,mid=(v.start+v.end)/2;let best:[number,GroupKind]|undefined,bd=Infinity;
    if(d)for(let c=d.cov,j=Math.max(0,Math.floor(v.start)-c.start),z=Math.min(c.shared.length,Math.ceil(v.end)-c.start);j<z;j++){
      const g=changeAt(c,j),far=g?Math.abs(c.start+j+(g.kind==='ins'?0:0.5)-mid):Infinity;if(far<bd){bd=far;best=[c.start+j,g!.kind];}
    }
    if(best)this.groupAt(tv,best[0],best[1],false,p);else this.sr.textContent='No shared change in view';
  }
  /** The detail panel, made on first use. */
  private panel(DP:typeof import('./detail').DetailPanel):DetailPanel{
    return this.detail??=new DP({
      close:()=>{this.panels.close('detail');},
      zoom:()=>{const c=this.dctx;if(c)this.setView(fromLocus(this.extent(c.f)),c.p);},
      beside:()=>this.beside(),off:()=>this.panes.length>=PANES_MAX?`Open beside is off at ${PANES_MAX} regions, the most the browser shows.`:undefined,
      split:()=>{try{this.openMate();}catch(e){this.refuse((e as Error).message);}},mateOff:()=>this.panes.length>=PANES_MAX?`Open mate is off at ${PANES_MAX} regions, the most the browser shows.`:undefined,
      jump:(contig,pos)=>{const q=this.dctx?.p??this.cur,v=q.view,s=v.end-v.start;this.setView({contig,start:pos-0.5-s/2,end:pos-0.5+s/2},q);},
      glyph:(cv,x)=>{
        const w=cv.parentElement?.clientWidth||272,data:FeatureData={type:'feature',start:x.start,end:x.end,truncated:false,mode:'expanded',count:1,features:[x] as Feature[],rows:Int32Array.of(0)};
        drawTrack(new CanvasPainter(prepareCanvas(cv,w,18)),data,{contig:this.dctx?.f.contig??'',start:x.start,end:x.end,width:w},18,{},this.colors);
      },
      holds:pos=>this.over(pos).length>0,group:(pos,kind)=>{for(const t of this.over(pos))this.groupAt(t,pos-1,kind??'base',false,this.dctx!.p);}
    });
  }
  /** The shown alignment tracks whose data holds a read over the 1-based position `pos` of the contig of the open detail, while that contig is in view: a column whose depth plus deletions is above 0. */
  private over(pos:number):TrackView[]{const q=this.dctx?.p;return q&&this.dctx!.f.contig===q.view.contig?this.tracks.filter(t=>{const c=t.shown?this.reads(t,q)?.cov:undefined,j=c?pos-1-c.start:-1;return !!c&&c.depth[j]+c.del[j]>0;}):[];}
  /** Shows the detail panel for `f`, an item or a coverage column of `tv`, once its module has loaded. Resolves undefined when the module is missing, the open went stale or Esc cancelled it, or the track or the region left. A fill that is still on its way is dropped. */
  private async showDetail(tv:TrackView,f:DetailFor,focus:boolean,p:Pane):Promise<[DetailPanel,number]|undefined>{
    this.mrec=undefined;const n=++this.dseq;this.dwait=true;
    const m=await this.loadMod('detail','Detail panel',()=>n===this.dseq);
    if(n===this.dseq)this.dwait=false;
    if(!m||this.dead||n!==this.dseq||!this.tracks.includes(tv)||!this.panes.includes(p))return undefined;
    const d=this.panel(m.DetailPanel);this.dctx={tv,f,p};
    if(!this.panels.has('detail'))this.panels.show('detail',d.el,undefined,false,{mount:this.row,sticky:true,quiet:!focus,onClose:()=>{this.dctx=undefined;this.mrec=undefined;this.dseq++;d.dispose();}});
    else if(focus)d.el.querySelector<HTMLElement>('button')?.focus();
    return [d,n];
  }
  /** The counts of coverage column `j`, from the data in hand: no item becomes current and nothing is read. */
  private coverage(tv:TrackView,d:AlignmentData,j:number,p:Pane):void{
    const v=p.view,pos=d.cov.start+j,f:DetailFor={name:`Coverage ${v.contig}:${num(pos+1)}`,what:'coverage',kind:tv.name,contig:v.contig,file:'',start:pos,end:pos+1,canonical:n=>this.asm.canonical(n)};
    const m=d.mods&&tv.options.colorBy==='modifications'?{d,m:modView(tv.options)}:undefined;void this.showDetail(tv,f,false,p).then(r=>{r?.[0].coverage(f,d.cov,j,m);});
  }
  /** Junction `i` of the data in hand: no item becomes current and nothing is read. */
  private junction(tv:TrackView,d:AlignmentData,i:number,p:Pane):void{
    const v=p.view,J=d.junctions,s=J.start[i],e=J.end[i],f:DetailFor={name:`Junction ${v.contig}:${num(s+1)}-${num(e)}`,what:'junction',kind:tv.name,contig:v.contig,file:'',start:s,end:e,canonical:n=>this.asm.canonical(n)};
    void this.showDetail(tv,f,false,p).then(r=>{r?.[0].junction(f,J.count[i],J.strand[i]);});
  }
  /** The 1-based locus of a detail's item. */
  private extent(c:DetailFor):Locus{return {contig:c.contig,start:c.start+1,end:Math.max(c.end,c.start+1)};}
  /** Open beside: a region on the item extent, right of the region of the detail. Too narrow a view, or too long a text, refuses. */
  private beside():void{
    const c=this.dctx,n=this.panes.length+1,W=this.ruler.clientWidth;if(!c||n>PANES_MAX)return;const i=this.panes.indexOf(c.p);
    if(W<need(n)){this.refuse(narrowText(n,W));return;}
    const e=this.extent(c.f),w=this.widest([...this.panes.map(q=>q.view.contig),e.contig]);if(w>MAXTEXT){this.refuse(longText(n,w));return;}
    const ps=[...this.panes];ps.splice(i+1,0,this.pane(fromLocus(e)));this.keep(ps);
  }
  /**
   * Open mate: a region on the far end of the variant in the detail, right of the detail's region. The active region stays.
   * A refusal changes nothing and throws the `line` of its `Msg`; the checks run in the order of the spec.
   */
  openMate():void{
    const c=this.dctx,r=this.mrec,n=this.panes.length+1,no=(m:Msg):never=>{throw new Error(line(m));};
    if(!c||!r)return no(splitNone());if(n>PANES_MAX)return no(splitFull(PANES_MAX));
    const nm=r.id&&r.id!=='.'?r.id:`${r.contig}:${num(r.pos)}`,w=mateOf(r,c.p.view);if(!w)return no(splitSingle(nm));
    const k=this.asm.canonical(w.contig);if(k===undefined)return no(splitContig(w.contig));
    const j=this.panes.findIndex(q=>seen({...w.end,contig:k},q.view));if(j>=0)return no(splitShown(nm,j+1,this.panes.length,formatLocus(toLocus(this.panes[j].view))));
    const W=this.ruler.clientWidth;if(W<need(n))return no(splitNarrow(n,W));
    const x=this.widest([...this.panes.map(q=>q.view.contig),k]);if(x>MAXTEXT)return no(splitLong(n,x));
    const i=this.panes.indexOf(c.p),p=this.pane(fromLocus({contig:k,start:w.from,end:w.to})),ps=[...this.panes];ps.splice(i+1,0,p);this.keep(ps);
    this.sr.textContent=`Opened region ${i+2} of ${ps.length}, ${formatLocus(toLocus(p.view))}, the mate of ${nm}.`;
  }
  private openDetail(tv:TrackView,it:Item,focus:boolean,p:Pane):void{
    const v=p.view,f:DetailFor={name:it.name,what:tv.type==='feature'?'feature':tv.type==='variant'?'variant':'read',kind:it.kind,contig:v.contig,file:tv.t?fileOf(tv.t):tv.name,start:it.start,end:it.end,canonical:n=>this.asm.canonical(n)};
    const w=this.worker.detail(tv.id,it.di);w.catch(()=>{});const gs=this.gtSample(tv);
    const sd=this.showDetail(tv,f,focus,p),n=this.dseq;
    void sd.then(r=>{if(r&&n===this.dseq)r[0].loading(f);});
    void Promise.all([sd,w.then(res=>({res}),e=>({e}))]).then(([r,o])=>{
      if(this.dead||n!==this.dseq)return;
      if('res' in o){this.mrec=r&&o.res.kind==='variant'?o.res.record as VcfRecord:undefined;r?.[0].fill(f,o.res,gs);if(this.tracks.includes(tv)){let item=o.res;if('format' in item){item={...item};delete item.format;}this.emit('select',{trackId:tv.id,item});}}
      else if(r&&!isAbort(o.e))r[0].message((o.e as Error)?.message||String(o.e));
    });
  }
  /** Tells the page the state changed, and the track list. It waits while `setState` applies a state, which ends in one call. */
  private state():void{if(this.hold)return;clearTimeout(this.moved);this.moved=undefined;this.picker?.refresh();this.emit('state',this.getState());this.link();}
  /** Writes the state to the page address a moment after the last change, so a pan is one write. The address gets the `gb` key only; other keys stay. */
  private link():void{
    if(!this.hashOn||this.dead)return;clearTimeout(this.hashTimer);
    this.hashTimer=setTimeout(()=>{try{history.replaceState(history.state,'',location.pathname+location.search+writeHash(this.getState(),location.hash));}catch{/* a sandboxed frame refuses */}},150);
  }

  /** Moves the view. A string is a locus (`chr1:1,001-2,000`, `chr1:5000`, `chr1`) or the name or ID of a feature a shown track holds, or several of them separated by spaces, one region each; a `Locus` is 1-based inclusive. The view is clamped to the contig. It never reads the name index. Setting the first region's own locus again keeps every region. Throws for a name it cannot place (`No contig or feature named BRCA3`), for more than 8 regions, for a text over 2,400 characters and for columns under 100 px (`3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.`). */
  setLocus(l:string|Locus):void{
    const p:Plan=typeof l==='string'?this.plan(l):{ls:[this.locusOf(l)],toks:[l.contig]},r=this.form(p,[],true);
    if(typeof r==='string')throw new Error(r);if(!r)throw new Error(`No contig or feature named ${typeof l==='string'?l:l.contig}`);
    this.land(r);
  }
  /** A text as regions without the name index: the contigs, loci and names a shown track holds. A text over 2,400 characters has no regions. */
  private plan(text:string):Plan{
    if(text.length>MAXTEXT)return `Locus text has ${num(text.length)} characters; the field takes at most ${num(MAXTEXT)}.`;
    const t=text.trim(),at=(q:string)=>parseLocus(q,this.asm,x=>this.named(x)),w=at(t);if(w)return {ls:[w],toks:[t]};
    const k=tokens(t)!;return {ls:k.length>PANES_MAX?[]:k.map(at),toks:k};
  }
  /** `plan` with the name index: the whole text first (at most 500 characters), then each token the plan left open, 2 to 8 of them. Resolves with `undefined` once `live` ends. */
  private async resolve(p:Plan,text:string,live=()=>true,hits0:NameHit[]=[]):Promise<string|Land|undefined>{
    if(typeof p==='string'||!this.nsrc)return this.form(p);
    const {ls,toks}=p,t=text.trim(),hits:NameHit[]=[...hits0];
    if(ls.includes(undefined)||toks.length>PANES_MAX){
      if(t.length<=MAXLOC){const h=await this.byName(t),l=h&&this.hitLocus(h);if(!live()||this.dead)return undefined;if(h&&l)return {ls:[l],toks:[t],hits:[h]};}
      if((toks.length>1||toks[0]!==t)&&toks.length<=PANES_MAX){
        const hs=await Promise.all(toks.map((q,i)=>ls[i]?undefined:this.byName(q)));if(!live()||this.dead)return undefined;
        hs.forEach((h,i)=>{const l=h&&this.hitLocus(h);if(h&&l){ls[i]=l;hits.push(h);}});
      }
      if(this.ndown&&toks.length<=PANES_MAX&&ls.includes(undefined)&&ls.some(x=>x))return 'Name search unavailable';
    }
    return this.form(p,hits);
  }
  /** The verdict on a plan: the regions, a refusal line, or `undefined` when no token placed. With `one`, a token that fails gives the `setLocus` text. */
  private form(p:Plan,hits:NameHit[]=[],one=false):string|Land|undefined{
    if(typeof p==='string')return p;
    const {ls,toks}=p,n=toks.length;if(n>PANES_MAX)return `At most ${PANES_MAX} regions; remove ${n-PANES_MAX}.`;
    const found=ls.filter(x=>x).length,bad=ls.indexOf(undefined);if(!found)return undefined;
    if(bad>=0)return one?`No contig or feature named ${toks[bad]}`:`${toks[bad]} is not a contig or a name; ${found} of ${n} regions found.`;
    return {ls:ls as Locus[],toks,hits};
  }
  /** Opens the regions of a verdict. One locus that is the first region's own keeps every region: a host that echoes the `locus` event into the `locus` prop would otherwise collapse them. */
  private land(r:Land,wide=false,echo=true):void{
    const one=r.ls.length===1;
    if(echo&&one&&this.panes.length>1&&formatLocus(r.ls[0])===formatLocus(toLocus(this.view)))return;
    if(one&&this.panes.length===1){const p=this.cur,t=r.toks[0];for(const h of r.hits)this.showHit(h);const b=this.locText();this.setView(fromLocus(r.ls[0]),p);if(!parseLocus(t,this.asm)){p.name=t;this.chrome();}else if(p.name&&this.locText()!==b){p.name=undefined;this.chrome();}}
    else{this.openLoci(r.ls,wide,r.toks.map(t=>parseLocus(t,this.asm)?undefined:t));for(const h of r.hits)this.showHit(h);}
  }
  /** The answer of the locus field to a verdict: the line of a refusal, `none` for no token placed, else true once the regions opened. */
  private shown(r:string|Land|undefined,none:string|false):boolean|string{
    if(typeof r==='string'){this.sr.textContent=r;return r;}if(!r)return none;
    try{this.land(r,false,false);}catch(e){const m=(e as Error).message;this.sr.textContent=m;return m;}return true;
  }
  /** A locus text, the name or ID of a feature a shown track holds, or a `Locus`, as a locus on a contig of the assembly. */
  private locusOf(l:string|Locus):Locus|undefined{
    if(typeof l==='string')return parseLocus(l,this.asm,q=>this.named(q));
    const c=this.asm.canonical(l.contig),a=Math.max(1,Math.min(l.start,l.end));return c===undefined?c:{contig:c,start:a,end:Math.max(a,l.start,l.end)};
  }
  /** The view of every region, in order, each as a 1-based inclusive locus in whole bases. */
  getLoci():Locus[]{return this.panes.map(p=>toLocus(p.view));}
  /**
   * Shows the regions of `list` side by side, in order, 1 to 8 of them. An entry is what `setLocus` takes: a locus text, the name or ID of a feature a shown track holds, or a `Locus`. Each view is clamped to its contig. Emits `loci`, and `locus` when the first region changed.
   *
   * Throws and changes nothing for more than 8 entries (`At most 8 regions; remove 1.`), for an entry the browser cannot place (`zz is not a contig or a name; 1 of 2 regions found.`), when it can place none, with the text of `setLocus`, for a list that opens regions in a view too narrow for 100 px columns (`3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.`), and for 2 or more regions whose widest locus text passes 2,400 characters.
   */
  setLoci(list:(string|Locus)[]):void{this.openLoci(list);}
  /** `setLoci`. With `wide`, a list that opens regions is taken at any width, as a resize keeps the regions it finds. A region takes the name of an entry that is no locus text. */
  private openLoci(list:(string|Locus)[],wide=false,names?:(string|undefined)[]):void{
    if(this.dead)return;let n=list.length;const W=this.ruler.clientWidth,nm=(l:string|Locus)=>typeof l==='string'?l:l.contig;
    if(!n)throw new Error(`No regions given; the list takes 1 to ${PANES_MAX} entries.`);
    if(n>PANES_MAX)throw new Error(`At most ${PANES_MAX} regions; remove ${n-PANES_MAX}.`);
    const ls=list.map(l=>this.locusOf(l)),bad=ls.indexOf(undefined),found=ls.filter(x=>x).length;
    if(!found)throw new Error(`No contig or feature named ${list.map(nm).join(' ')}`);
    if(bad>=0)throw new Error(`${nm(list[bad])} is not a contig or a name; ${found} of ${n} regions found.`);
    const w=n>1?this.widest((ls as Locus[]).map(l=>l.contig)):0;
    if(w>MAXTEXT){if(!wide)throw new Error(longText(n,w));list=list.slice(0,1);ls.length=1;names=names?.slice(0,1);n=1;}
    const old=this.panes;if(!wide&&n>old.length&&W<need(n))throw new Error(narrowText(n,W));
    const vs=(ls as Locus[]).map(fromLocus),ps=vs.map((v,i)=>old[i]??this.pane(v)),grew=n!==old.length;if(grew)this.setPanes(ps);
    const ch=ps.map((p,i)=>{const l=list[i],t=formatLocus(toLocus(p.view)),m=this.put(vs[i],p),k=names?names[i]:typeof l==='string'&&!parseLocus(l,this.asm)?l:undefined;if(k!==undefined)p.name=k;else if(m&&formatLocus(toLocus(p.view))!==t)p.name=undefined;return m;});this.ends();if(grew||ch.includes(true))this.went(ch[0]);else this.chrome();
  }
  /** The first hit of the name index whose name equals `text` in any ASCII case and whose contig the assembly has. */
  private async byName(text:string):Promise<NameHit|undefined>{const k=fold(text.trim());return k?(await this.search(k,NAMES.LIMIT)).find(x=>fold(x.name)===k&&!x.missing):undefined;}
  /**
   * Names from the name index (`names` in the config) that start with `query`, in any ASCII case: equal names first, then the rest in the order of the index, at most `limit` (default 10, at most 100). It finds features of tracks that are hidden or not loaded.
   *
   * Resolves `[]` without a name index and when the index cannot be read; that error is emitted once through `on('error')` with `trackId` `names`.
   */
  async search(query:string,limit=10):Promise<NameHit[]>{return (await this.found(query,limit)).map(x=>x.hit);}
  /** The hits of `search`, each with the file name of its index line. */
  private async found(query:string,limit:number):Promise<{hit:NameHit;file:string}[]>{
    const s=this.nsrc;if(this.dead||!s||!query.trim())return [];
    let ls;
    try{ls=await this.worker.names(query,limit);if(s===this.nsrc)this.ndown=this.nsaid=false;}
    catch(e){
      if(isAbort(e)||this.dead||s!==this.nsrc)return [];this.ndown=true;
      if(!this.nsaid){this.nsaid=true;const x=e instanceof BrowserTrackError?e:err('format',namesUnavailable(s.name,(e as Error)?.message||String(e)));x.trackId??='names';this.emit('error',x);}
      return [];
    }
    // Column 7 is relative to the names file: it names a track by that track's URL without its query, or a local track by its file name.
    const cut=(u:string)=>u.replace(/[?#].*$/,''),by=new Map<string,string>();
    for(const tv of this.tracks){const d=tv.t?.data,k=typeof d==='string'?cut(d):d instanceof Blob?'\0'+(d as File).name:undefined;if(k!==undefined&&!by.has(k))by.set(k,tv.id);}
    const trackOf=(f:string)=>{if(!s.url)return by.get('\0'+f);try{return by.get(cut(new URL(f,s.url).href));}catch{return undefined;}};
    return ls.map(l=>{const c=this.asm.canonical(l.contig),t=trackOf(l.file);return {file:l.file,hit:{name:l.name,type:l.type,contig:c??l.contig,start:l.start,end:l.end,...(t!==undefined?{track:t}:{}),...(c===undefined?{missing:true as const}:{})}};});
  }
  /** Moves the view to `text`: a locus, else the name or ID of a feature a shown track holds, else the first name of the name index that equals it in any ASCII case and lies on a contig of the assembly. The text may hold several, separated by spaces, one region each. Resolves with the first region's locus, or `undefined` when nothing matches or any token fails, and then changes nothing; the same refusals as `setLocus` apply (8 regions, 2,400 characters, columns under 100 px). A locus or a loaded name moves the view before the promise settles. */
  async goTo(text:string):Promise<Locus|undefined>{
    if(this.dead)return undefined;const p=this.plan(text);let r=this.form(p);
    if(!r||typeof r==='string')r=await this.resolve(p,text);
    if(!r||typeof r==='string'||this.dead)return undefined;try{this.land(r);}catch{return undefined;}return r.ls[0];
  }
  /** Moves the view to the extent of a `search` hit, clamped to its contig, and shows its track when that is hidden. Resolves with the locus, or `undefined` for a `missing` hit and for a contig the assembly lacks. It also resolves `undefined` when the move would pass 2,400 characters of locus text. */
  async goToHit(h:NameHit):Promise<Locus|undefined>{
    const l=this.dead?undefined:this.hitLocus(h);if(!l)return undefined;
    const p=this.cur;if(!this.fits(p,l.contig))return undefined;this.showHit(h);this.setView(fromLocus(l),p);p.name=h.name;this.chrome();return l;
  }
  /** The extent of a hit clamped to its contig, or `undefined` for a `missing` hit and a contig the assembly lacks. */
  private hitLocus(h:NameHit):Locus|undefined{
    const c=this.asm.contigs.find(x=>x.name===h.contig);if(h.missing||!c)return undefined;
    const top=c.length>0?c.length:Infinity,start=Math.max(1,Math.min(h.start,h.end,top));return {contig:c.name,start,end:Math.max(start,Math.min(Math.max(h.start,h.end),top))};
  }
  private showHit(h:NameHit):void{const tv=h.track===undefined?undefined:this.tracks.find(t=>t.id===h.track);if(tv&&!tv.shown)this.toggle(tv,true);}
  /** The highlights in order, each with its locus on the assembly's contig as `chr1:1,001-2,000` and its color when it has one. */
  getHighlights():Highlight[]{return this.hls.map(x=>({locus:formatLocus(x.l),...(x.color?{color:x.color}:{})}));}
  /** Replaces every highlight. An entry is a locus in coordinates or `{locus, color}`; the first 100 entries count. Left out: an entry that is not a locus, one on a contig the assembly lacks, and an exact duplicate (same locus and color). A color that breaks the track color rule gives the token color. Emits `state`. */
  setHighlights(list:(string|Highlight)[]):void{if(this.dead)return;this.hls=this.marksOf(list);this.marked();}
  /** Every region as coordinates, joined by spaces: the 0.7.0 text at 1 region, and never a name. */
  private locText():string{return this.getLoci().map(formatLocus).join(' ');}
  /** The view of the first region as a 1-based inclusive locus in whole bases. `getLoci` gives every region. */
  getLocus():Locus{return toLocus(this.view);}
  /** The locus, every track in order with its ID, visibility, height and display options and the highlights, an empty list included. Hidden tracks are in; no URL or file name is. `groupContig` is in only with 2 or more regions. */
  getState():BrowserState{
    return {v:1,locus:this.locText(),tracks:this.tracks.map(tv=>{
      const o:Record<string,unknown>={};for(const k of STATE_KEYS)if(tv.options[k]!==undefined&&(k!=='groupContig'||this.panes.length>1))o[k]=tv.options[k];
      return {id:tv.id,visible:tv.shown,height:tv.height,...o} as TrackState;
    }),highlights:this.getHighlights()};
  }
  /** Applies a state: the locus, the order, visibility, height and options of each track it lists, and its highlights, none when it has no `highlights`. Tracks it lists that the browser lacks are ignored, and tracks it leaves out follow the listed ones. Emits one `state` event. Throws for a value that is not a state of version 1. */
  setState(s:BrowserState):void{
    const st=cleanState(s);if(!st)throw new Error('Not a browser state: expected {v:1,locus,tracks}.');
    const by=new Map(this.tracks.map(t=>[t.id,t])),seen=new Set<TrackView>(),order:[TrackView,TrackState][]=[];
    for(const e of st.tracks){const tv=by.get(e.id);if(tv&&!seen.has(tv)){seen.add(tv);order.push([tv,e]);}}
    this.tracks=[...order.map(x=>x[0]),...this.tracks.filter(t=>!seen.has(t))];
    this.hold=true;
    try{
      for(const [tv,e] of order){
        if(tv.height!==e.height)tv.setHeight(e.height);
        const p:Record<string,unknown>={};for(const k of STATE_KEYS)if(tv.options[k]!==e[k])p[k]=e[k];
        if(Object.keys(p).length)this.setOptions(tv,p as Partial<TrackConfig>);
        this.toggle(tv,e.visible);
      }
      this.sync();const w=parseLocus(st.locus,this.asm),ls=w?[w]:tokens(st.locus)!.map(t=>parseLocus(t,this.asm));if(ls.length&&ls.length<=PANES_MAX&&ls.every(x=>x))this.openLoci(ls as Locus[],true);
      this.hls=this.marksOf(st.highlights);this.hpanel?.refresh();this.refresh();
    }finally{this.hold=false;}
    this.ends();this.state();
  }
  /** The browser as a config that opens the same view again: the locus, the theme, the name index and every track in order with its URL, ID, visibility, height and options. A `File` track is `{local: name}` and waits for its file, and so is a names file. The session holds URLs, so treat the file as you treat the links. It leaves out `fetchInit` and `allowOrigins`, which the page supplies again. */
  exportSession():BrowserConfig{
    const c=this.config,sv=this.tracks.find(t=>t.id===this.ref);
    const saved=(tv:TrackView)=>({...portable(tv.options),id:tv.id,visible:tv.shown,height:tv.height});
    const tracks:TrackConfig[]=this.tracks.filter(t=>t!==sv).map(tv=>({...saved(tv),name:tv.name}));
    const as={...c.assembly};
    delete as.sequence;delete as.contigs;
    if(sv)as.sequence=saved(sv);
    if(typeof as.cytobands!=='string')delete as.cytobands;
    for(const l of this.locals){
      if(l.names)continue;
      const file={...l.config,id:l.id,...(l.config?.sources?{}:{local:l.local})};
      if(l.reference){if(!sv)as.sequence=file;}
      else tracks.push(file);
    }
    // The user may have to reselect every file before any track can supply lengths.
    if(!as.chromSizes&&(as.sequence?.local||(!as.sequence&&(c.assembly?.sequence||c.assembly?.contigs||tracks.some(t=>t.local||t.sources?.some(s=>s.local))))))as.contigs=this.asm.contigs.map(({name,length})=>({name,length}));
    if(this.panes.length<2)for(const t of tracks)delete t.groupContig;
    return {...(c.assembly||Object.keys(as).length?{assembly:as}:{}),...(typeof c.trackMeta==='string'&&c.trackMeta.trim()?{trackMeta:c.trackMeta}:{}),...(this.ncfg!==undefined?{names:portableNames(this.ncfg)}:{}),tracks,locus:this.locText(),state:this.getState(),theme:this.theme,...(c.hash===true?{hash:true}:{})};
  }
  /** What an export draws: the view and the tracks that show, as they are now, at the current size. */
  private figure():Figure{
    const p=this.panes[0],v=p.view,c=this.colors,danger=getComputedStyle(this.root).getPropertyValue('--ak-danger').trim()||'#9b2843',ts=this.tracks.filter(t=>t.shown),many=this.panes.length>1;
    const cols=many?this.panes.map((q,i)=>{const w=q.view,b=this.box(q);return {contig:w.contig,length:this.length(q),start:w.start,end:w.end,left:b.left,width:b.width,title:(q.name?q.name+' ':'')+formatLocus(toLocus(w)),highlights:this.bands(q),cyto:this.asm.cyto.get(w.contig),data:ts.map(t=>t.err?undefined:t.cells[i].last),notes:ts.map(t=>t.title(i))};}):undefined;
    return {flipped:this.flipped,contig:v.contig,length:this.length(p),start:v.start,end:v.end,label:labelWidth(this.root.clientWidth),width:many?this.ruler.clientWidth:this.width(p),colors:c,danger,highlights:this.bands(p),cyto:this.asm.cyto.get(v.contig),...(cols&&{cols,active:this.active}),
      tracks:ts.map((tv,k)=>({...this.gtFig(tv),...(cols&&tv.type==='alignment'&&tv.info&&{names:tv.info.contigs}),name:tv.name,sub:tv.subText,type:tv.type,h:tv.err?80:tv.height,data:tv.err?undefined:tv.cells[0].last,opts:{...tv.options,insert:tv.range,...cols?trackScale(tv,cols.map(x=>({d:x.data[k],v:{...x,len:x.length}}))):tv.t?.sources?trackScale(tv,[{d:tv.cells[0].last,v:{...v,width:this.box(p).width,len:this.length(p)}}]):tv.type==='variant'&&arcBand(tv,[{d:tv.cells[0].last}])?{band:true as const}:undefined,...(tv.t?.sources?{series:tv.series(c)}:{})},note:tv.title(),err:!!tv.err}))};
  }
  /** The ruler and the tracks that show, with the track names at the left, as an SVG document. Text stays text. */
  exportSvg():string{
    const sk:string[]=[],rn:number[]=[],s=figureSvg(this.figure(),sk,rn);
    sk.forEach((n,i)=>{const tv=this.tracks.find(t=>t.shown&&t.name===n);if(tv)this.emit('error',err('format',gtSvg(tv.t?fileOf(tv.t):tv.file??tv.name,rn[i]),tv.id));});
    return s;
  }
  /** The same figure as a PNG at `ratio` times its size (default 2). Rejects for a ratio that is not positive and for a canvas the browser refuses. */
  async exportPng(o?:{ratio?:number}):Promise<Blob>{return figurePng(this.figure(),o?.ratio??2);}
  private exportPanel(opener:HTMLElement):void{
    if(this.panels.has('export')){this.panels.close('export');return;}
    this.openPanel('export','Export dialog','dialogs',({exportDialog})=>{
      const f=this.figure(),l=toLocus(this.view);
      this.panels.show('export',exportDialog({name:stem(l),locus:this.locText(),tracks:f.tracks.length,size:figureSize(f),svg:()=>this.exportSvg(),png:ratio=>this.exportPng({ratio}),close:()=>{this.panels.close('export');}}),opener,true,{focus:'opener'});
    });
  }
  private sharePanel(opener:HTMLElement):void{
    if(this.panels.has('share')){this.panels.close('share');return;}
    this.openPanel('share','Share panel','dialogs',({sharePanel})=>{
      const state=this.getState();
      const sp=sharePanel({state,link:this.hashOn?location.href.replace(/#.*$/,'')+writeHash(state,location.hash):undefined,
        save:()=>download(new Blob([JSON.stringify(this.exportSession(),null,2)],{type:'application/json'}),'session.json'),close:()=>{this.panels.close('share');}});
      this.panels.show('share',sp.el,opener,false,{anchor:true,focus:'opener',onClose:sp.dispose});
    });
  }
  private keysPanel(opener:HTMLElement):void{
    this.openPanel('keys','Shortcuts sheet','dialogs',({keysSheet})=>{this.panels.show('keys',keysSheet(()=>this.panels.close()),opener,true);});
  }
  /** Subscribes to an event and returns the function that unsubscribes. */
  on<K extends keyof BrowserEvents>(type:K,fn:(v:BrowserEvents[K])=>void):()=>void{
    let s=this.subs.get(type);if(!s)this.subs.set(type,s=new Set());s.add(fn as Fn);return ()=>{s.delete(fn as Fn);};
  }
  destroy():void{
    if(this.dead)return;clearTimeout(this.hashTimer);clearTimeout(this.moved);this.panels.destroy();for(const t of this.tracks)t.dispose();this.detail?.dispose();this.dead=true;for(const f of this.off)f();this.off=[];this.subs.clear();this.worker.destroy();this.root.remove();
  }
}
/**
 * Mounts a browser in `el`. Resolves once the contig list is known: from `assembly.sequence`, else `assembly.chromSizes`, else the first track that lists lengths. It does not wait for `assembly.cytobands`: the bands draw when that file has loaded, and a file that fails is one `error` event with `trackId` `cytobands`.
 *
 * Rejects with a `BrowserTrackError` of code `contig` when nothing gives contig lengths, and with the error of the sequence or table that failed to load. Nothing is added to `el` before it resolves.
 */
export async function createBrowser(el:HTMLElement,config:BrowserConfig):Promise<GenomeBrowser>{
  const policy={fetchInit:config.fetchInit,allowOrigins:config.allowOrigins},worker=new BrowserWorker(typeof config.worker==='boolean'?undefined:config.worker,config.worker!==false,policy),taken=new Set<string>();
  try{
    // A link wins over `state`, which wins over `locus`. Tracks of a session file that hold only a file name wait for it.
    const state=(config.hash===true&&typeof location!=='undefined'?readHash(location.hash):undefined)??(config.state?cleanState(config.state):undefined),locals:LocalFile[]=[];
    const wait=(c:TrackConfig,reference=false)=>{const l=localOf(c);if(reference)l.reference=true;taken.add(l.id);locals.push(l);};
    // `names` is the ID of the name index in errors and in the list of local files, so no track takes it.
    const nm=resolveNames(config.names);
    if(nm.names||nm.local!==undefined)taken.add('names');if(nm.local!==undefined)locals.push(localNames(nm.local));
    if(nm.names)worker.nameIndex({data:nm.names.data,index:nm.names.index});
    // `cytobands` is the ID of the cytoband file in errors, so no track takes it. The read starts here and never rejects; an empty string is no file.
    const cb=config.assembly?.cytobands||undefined,cn=typeof cb==='string'?leaf(cb):cb instanceof File?cb.name:undefined;
    const cy=cn===undefined?undefined:loadTable(cb!,{policy}).catch((e:unknown)=>e instanceof BrowserTrackError?e:err('format',cytobandRead(cn,(e as Error)?.message||String(e))));
    if(cy)taken.add('cytobands');
    // `trackMeta` is the ID of the metadata table in errors. A value `checkConfig` reports starts no read and takes no ID.
    const tm=config.trackMeta,tn=typeof tm==='string'&&tm.trim()?leaf(tm):tm instanceof File?tm.name:undefined;
    const tr=tn===undefined?undefined:loadTable(tm!,{policy}).catch((e:unknown)=>e instanceof BrowserTrackError?e:err('format',metaRead(tn,(e as Error)?.message||String(e))));
    if(tr)taken.add('trackMeta');
    let s=config.assembly?.sequence;if(typeof s==='object'&&!(s instanceof Blob)&&s.local!==undefined){wait(s,true);s=undefined;}
    const seq=s===undefined?undefined:sequenceTrack(s,taken);
    if(seq&&!(typeof s==='object'&&!(s instanceof Blob)&&s.name))seq.name='Sequence';
    const inputs=(config.tracks??[]).filter(t=>{if(typeof t==='object'&&(t.local!==undefined||(Array.isArray(t.sources)&&t.sources.some(s=>s&&typeof s==='object'&&s.local!==undefined)))){wait(t);return false;}return true;});
    const open=(t:ResolvedTrack):Opening=>{const o={} as Opening;o.p=worker.open(t,(r,n)=>{o.at=[r,n];o.on?.(r,n);});o.p.catch(()=>{});return o;};
    const all:{t:ResolvedTrack|BrowserTrackError;input?:TrackInput}[]=[...(seq?[{t:seq}]:[]),...resolveTracks(inputs,taken).map((t,i)=>({t,input:inputs[i]}))];
    // The assembly sequence always opens: the contigs come from it.
    const tracks:Boot['tracks']=(state?applyState(all,state):all).map(x=>({...x,...(x.t instanceof BrowserTrackError||(x.t.options.visible===false&&x.t.id!==seq?.id)?{}:{open:open(x.t)})}));
    const lengths=(o:Opening)=>({contigs:async()=>(await o.p).lengths??[]}),sx=seq&&tracks.find(x=>!(x.t instanceof BrowserTrackError)&&x.t.id===seq.id);
    const asm=await Assembly.load(config.assembly&&{...config.assembly,sequence:seq?config.assembly.sequence:undefined},tracks.flatMap(x=>x!==sx&&x.open?[lengths(x.open)]:[]),{policy,...(sx?{sequence:lengths(sx.open!)}:{})});
    if(!asm.contigs.length)throw new BrowserTrackError('contig','Neither the assembly nor a track lists contig lengths.','Give assembly.sequence or assembly.chromSizes, or add a track whose file lists contig lengths (BAM, BigWig, BigBed, 2bit, indexed FASTA).');
    worker.assembly({...(seq?{ref:seq.id}:{}),aliases:asm.aliases});
    return new GenomeBrowser(el,config,{worker,asm,taken,tracks,locals,errors:checkConfig(config,asm),...(cy?{cyto:[cy,cn!]}:{}),...(tr?{meta:[tr,tn!]}:{}),marks:state?.highlights??config.highlights,...(nm.names?{names:nm.names}:{}),...(nm.names||nm.local!==undefined?{ncfg:config.names}:{}),...(seq?{ref:seq.id}:{}),...(state?{locus:state.locus}:{})});
  }catch(e){worker.destroy();throw e;}
}
