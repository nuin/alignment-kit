import {pixelRatio,prepareCanvas} from '../canvas';
import type {BrowserTrackError,ErrorCode} from '../formats/errors';
import type {Colors} from './colors';
import type {SourceFail,TrackData} from './data/types';
import {copier,h,icon,num,type Copier} from './dom';
import type {TrackInfo} from './host-util';
import {bytesText} from './nav';
import {bands} from './draw/util';
import {cell,type Cell} from './pane';
import {CanvasPainter,drawTrack,shift,type DrawOpts,type Drawn,type Hit,type LegendItem,type LegendKey,type SeriesInfo,type ViewWindow} from './painter';
import {layoutOf,styleOf} from './draw/signal';
import {GT_KEYS,GT_WORDS} from './draw/genotypes';
import {gtThumb} from './data/gtorder';
import {bandOn,JKEYS} from './draw/alignment';
import {crossPass,crossPlan,type Col,type Cross} from './draw/links';
import {variantRows,type ArcClass} from './data/arcs';
import {drawArcs} from './draw/arcs';
import {ALLOWED,okContig,okCut,okFilter,okGroup,okInsert,okTag,READ_H,SAMPLE_H} from './config';
import {line,type Msg} from './msg';
import type {Format,ResolvedTrack,SignalLayout,TrackConfig,TrackType} from './types';
// Retain one local raster per dense variant column. Joins are always painted on
// the track canvas and append their own hits, so restore the local count first.
interface Layer{canvas:HTMLCanvasElement;data:TrackData;palette:Colors;key:string;links?:Set<string>;result:Drawn;hits:number;marks?:Hit[]}
const layers=new WeakMap<Cell,Layer>();
function sameLinks(a?:Set<string>,b?:Set<string>):boolean{
  if(!a||!b)return a===b;
  if(a.size!==b.size)return false;
  for(const k of a)if(!b.has(k))return false;
  return true;
}
function drawColumn(p:CanvasPainter,k:Cell,d:TrackData,v:ViewWindow,h:number,q:DrawOpts,c:Colors,split:boolean):Drawn{
  const ratio=pixelRatio();
  if(!split||!q.band||d.type!=='variant'||d.records.length<100||q.gtv||q.mode==='density'||q.highlights?.length||
    !Number.isInteger(ratio)||v.width*h*ratio*ratio>1_000_000){
    layers.delete(k);
    return drawTrack(p,d,v,h,q,c);
  }
  const key=JSON.stringify([v.contig,v.start,v.end,v.width,v.len,h,ratio,q.arcs,q.selected]);
  let l=layers.get(k);
  const same=l&&l.data===d&&l.palette===c&&l.key===key;
  if(!l||!same||!sameLinks(l.links,q.links)){
    const band=variantRows(h,true).band;
    if(l&&same&&band&&!q.selected&&!d.truncated){
      // Only the keys that crossed into other columns changed. Unselected
      // strokes and CI bars end before band+2, the glyphs start at band+3.
      const ctx=l.canvas.getContext('2d')!,local=new CanvasPainter(ctx),r=l.result;
      l.marks??=r.hits.slice(0,l.hits).filter(b=>b.i===undefined);
      ctx.clearRect(0,0,v.width,band+2);
      r.hits=[];
      local.clip(0,0,v.width,band+2,()=>drawArcs(local,d,v,h,q,c,r));
      r.hits=r.hits.concat(l.marks);
      l.hits=r.hits.length;l.links=q.links;
    }else{
      const canvas=l?.canvas??document.createElement('canvas');
      const result=drawTrack(new CanvasPainter(prepareCanvas(canvas,v.width,h)),d,v,h,q,c);
      layers.set(k,l={canvas,data:d,palette:c,key,links:q.links,result,hits:result.hits.length});
    }
  }
  p.ctx.drawImage(l.canvas,0,0,v.width,h);
  l.result.hits.length=l.hits;
  return l.result;
}
/** The range of a track's data height in px (UI spec section 4, resize edge). */
export const HEIGHT_MIN=24,HEIGHT_MAX=1000;
/** Default data heights by type: compact, then large (1.25 times, in whole px). */
const HEIGHT:Record<TrackType,number>={hic:200,sequence:24,feature:70,alignment:196,signal:58,variant:40},HEIGHT_LG:Record<TrackType,number>={hic:250,sequence:30,feature:88,alignment:245,signal:72,variant:50};
/** The default data height of a multi-signal track of `n` sources: 36 px a band stacked, 6 px a row of a heatmap (58 px at least), else the signal height; 1.25 times large. */
export const sigHeight=(n:number,l:SignalLayout,large:boolean):number=>l==='overlay'?(large?HEIGHT_LG:HEIGHT).signal:Math.min(1000,Math.round((l==='stacked'?n*36:Math.max(58,Math.min(1000,n*6)))*(large?1.25:1)));
/** The default height of a variant track: 70, or 88 large, when `arcs` is 'on' or the format is bedpe; else 40 or 50. */
export const varHeight=(arcs:TrackConfig['arcs'],f:Format|undefined,large:boolean,gt?:boolean):number=>(arcs==='on'||f==='bedpe'?large?88:70:large?50:40)+(gt?GT_H:0);
/** The px a genotype matrix adds to the default height of a variant track. */
export const GT_H=160;
/** The default height of a sequence track: 24 px, or 30 px large; with `frames` 3 or 6 the rows of the frames, the forward and the reverse strand at 16 px each, or 18 px large. */
export const seqHeight=(frames:0|3|6|undefined,large:boolean):number=>frames?(2+frames)*(large?18:16):large?30:24;
/** The legend keys of each type, then of its density display: fixed, so the footer does not follow what the view or the loading holds. An alignment track adds its read bodies in front, by `colorBy`, and the 3 junction keys at the end while its junction band shows; under Auto that follows the data in hand. */
const PAIR:LegendKey[]=['pair-short','pair-long','pair-rl','pair-ll','pair-rr','pair-other'];
const KEYS:Record<TrackType,[LegendKey[],LegendKey[]]>={hic:[[],[]],sequence:[['seq'],['seq']],feature:[['cds','utr'],['density']],variant:[['snv','mnv','ins','del','sv','bnd'],['density']],alignment:[['shared','single','insertion','deletion','softclip'],['shared']],signal:[['signal-pos','signal-neg'],['signal-pos','signal-neg']]};
const SWATCH:Record<TrackType,string>={hic:'var(--ak-accent)',sequence:'var(--ak-base-n)',feature:'var(--ak-gene)',alignment:'var(--ak-strand-fwd-edge)',signal:'var(--ak-signal-pos)',variant:'var(--ak-var-snv)'};
const FORMAT:Record<Format,string>={hic:'Hi-C',cram:'CRAM',bam:'BAM',vcf:'VCF',gff3:'GFF3',gtf:'GTF',bed:'BED',bedpe:'BEDPE',bedgraph:'bedGraph',bigbed:'BigBed',bigwig:'BigWig',fasta:'FASTA',twobit:'2bit'};
/** What a track holds, for its messages: `Loading reads`, `No features in <locus>`. */
export const ITEMS:Record<TrackType,string>={hic:'contacts',sequence:'bases',feature:'features',alignment:'reads',signal:'signal',variant:'variants'};
const TITLE:Record<ErrorCode,string>={cors:'Request blocked','no-range':'Byte ranges are off',redirect:'Redirect not followed','no-index':'No index found','too-large':'File too large to load whole',contig:'No contig named ',format:'Cannot read ',http:'Request failed'};
/** A window of data a track holds or has asked for. */
export interface Held{contig:string;start:number;end:number;bpPerPx:number;density?:boolean;
  /** The job carried the allele grouping of the track, because its position was in view. */
  grouped?:boolean}
export interface TrackHooks{
  /** Open or fetch the track again after an error. */
  retry(tv:TrackView):void;
  /** The height changed. */
  resized(tv:TrackView):void;
  /** The track menu button was pressed. */
  menu(tv:TrackView,opener:HTMLElement):void;
  /** The height changed for good: a drag of the edge ended, or the menu set it. */
  changed(tv:TrackView):void;
}
const clamp=(n:number)=>Math.max(HEIGHT_MIN,Math.min(HEIGHT_MAX,Math.round(n)));
export const sm=(text:string,run:()=>void,label?:string):HTMLElement=>{const b=h('button','ak-btn',{type:'button','data-variant':'outline','data-size':'sm','aria-label':label},text);b.addEventListener('click',run);return b;};
/**
 * One track: its label, its canvas and the DOM states over the canvas (loading, message, truncation note, hidden rows, error row).
 *
 * The browser owns the data flow and sets the fields; the view shows them. `t` is absent for a track that could not be placed, which only ever shows its error.
 */
export class TrackView{
  readonly el:HTMLElement;readonly body:HTMLElement;readonly options:TrackConfig;readonly type?:TrackType;height:number;
  /** The least data height: n px for a heatmap of n sources, so every row keeps 1 px, else 24. */
  get min():number{const n=this.t?.sources?.length;return n&&layoutOf(n,this.options.layout)==='heatmap'?n:HEIGHT_MIN;}
  /** The drag handle of the label. */
  readonly grip:HTMLElement;
  /** What the track holds for each pane, in pane order. */
  cells:Cell[]=[cell()];
  /** The expected insert size of an alignment track's library, from its first fetch with 1,000 or more proper pairs. It stays for the life of the track. */
  insert?:{min:number;max:number;n:number};
  /** The insert range that `colorBy: 'pairs'` colors sizes by: `insertMin` and `insertMax`, each alone bounding one side, else `insert`. */
  get range():{min:number;max:number}|undefined{const o=this.options;return o.insertMin!==undefined||o.insertMax!==undefined?{min:o.insertMin??0,max:o.insertMax??Infinity}:this.insert;}
  info?:TrackInfo;err?:BrowserTrackError;
  /** The joins and read links of the last frame at 2 or more columns; undefined at 1. */
  cross?:Cross;
  /** The sources of a multi-signal track that failed, by 0-based index, and the indexes whose `error` event fired. Both clear when the track opens. */
  bad=new Map<number,SourceFail>();said=new Set<number>();
  /** The number of the newest open; a result of an older one is dropped. A fetch counts in its cell. */
  job=0;opening=false;
  /** The arc band of a variant track on Auto stays on once a breakend was fetched, until `arcs` is set. */
  band=false;
  /** Bytes read and bytes planned of the running open, or of the fetch that reported last; a total of 0 is unknown. The sub line and the bar show it. */
  progress:[number,number]=[0,0];
  /** The sample rows, in memory only: the first row shown, the row cursor (a listed row, -1 for none), the listed sample indexes in row order, the sort and the name filter. They never reach `options`, the state or an event. */
  gtbar?:HTMLElement;
  gtRow=0;gtCursor=-1;gtOrder?:Int32Array;gtSort:'file'|'name'|'call'='file';gtFilter='';
  /** True while the cells of the regions pass `GT_CELLS`; the regions drawn and the regions with cells, for the note. */
  gtOver=false;gtJK:[number,number]=[0,0];
  /** True while a fetch runs for any pane. */
  get loading():boolean{return this.cells.some(c=>c.loading);}
  /** Pane 0 of the cells, for the tests alone; `last` for the benchmark. No production path reads these. */
  get data():TrackData|undefined{return this.cells[0].data;}
  get held():Held|undefined{return this.cells[0].held;}
  get hits():Hit[]{return this.cells[0].hits;}
  get selected():string|undefined{return this.cells[0].selected;}
  get mate():string|undefined{return this.cells[0].mate;}
  get last():TrackData|undefined{return this.cells[0].last;}
  /** Applies `f` to the cell of every pane. */
  resetCells(f:(c:Cell)=>void):void{this.cells.forEach(f);}
  /** False for a track with `visible: false`: it is kept and neither shown nor loaded. */
  shown=true;
  /** No contig of the file is a contig of the assembly. `errFor` is the contigs of all regions joined by a space, the key of the shown contig error, which names the contig of the active region. */
  nomap=false;errFor?:string;
  /** The file name of a track that could not be placed, when its input names one. */
  file?:string;
  /** The legend keys of the footer, from the type, the display mode and the `frames` of a sequence track alone: the drawing in view, the loading and an error leave them as they are. The one exception is the junction band of an alignment track, whose 3 keys show with the band (`bandOn`) of the last drawing of any region: a track that drew a message or nothing, as after a contig change or zoomed out, lists none. Color by Tag with a color tag lists no quiet body, since its bodies take the tag tints. */
  legend(c:Colors):LegendItem[]{
    if(this.type==='hic')return [{label:'Observed contacts · log scale',color:c.accent,mark:'ramp'}];
    const o=this.options,n=this.t?.sources?.length;
    if(n){const l=layoutOf(n,o.layout);return l==='heatmap'?[{label:'above zero',color:c.signal.pos,mark:'ramp'},{label:'below zero',color:c.signal.neg,mark:'ramp'}]:this.series(c)!.map(s=>({label:s.name+(s.bad?', not loaded':''),color:s.color,mark:styleOf(l,o.style)==='line'?'line':'box'}));}
    const k=this.keys_(),x=this.cross;if(this.type!=='variant')return this.type==='alignment'&&x?[...k,...(x.mate>0?[{label:'mate link',color:c.muted,mark:'line' as const}]:[]),...(x.split>0?[{label:'split read link',color:c.muted,mark:'dash' as const}]:[])]:k;
    const cs=new Set(this.cells.flatMap(x=>x.arcs?.cls??[])),V=c.variant,A:[ArcClass,string,string][]=[['del','DEL arc',V.del],['dup','DUP arc',V.ins],['inv','INV arc',V.sv],['bnd',this.t?.format==='bedpe'?'BEDPE pair':'BND arc',V.bnd]];
    const seen=o.genotypes?this.cells.reduce((m,x)=>m|(x.last?.type==='variant'?x.last.gt?.seen??0:0),0):0,G:LegendItem[]=[];
    for(let i=1;i<6;i++)if(seen>>i&1)G.push({label:GT_WORDS[i],color:c.gt[GT_KEYS[i-1]],mark:'box'});
    if(seen&1)G.push({label:GT_WORDS[0],color:c.bg,mark:'box'});
    return [...k,...A.filter(a=>cs.has(a[0])).map(([,label,color])=>({label,color,mark:'line' as const})),...G];
  }
  private keys_():LegendKey[]{
    const o=this.options,md=this.type==='alignment'&&o.colorBy==='modifications',mk:LegendKey[]=md?o.modCode?['mod-'+o.modCode as LegendKey,'mod-low']:['mod-m','mod-h','mod-a','mod-other','mod-low']:[],k=this.type?md?[...mk,...KEYS.alignment[o.mode==='density'?1:0].filter(x=>x!=='single')]:KEYS[this.type][o.mode==='density'?1:0]:[],j=!this.err&&this.cells.some(x=>{const d=x.last;return d?.type==='alignment'&&!d.zoom&&bandOn(o,d);})?JKEYS:[];
    return this.type==='sequence'&&o.frames?['seq','start','stop']:this.type==='alignment'&&o.mode!=='density'&&o.colorBy!=='mapq'?[...(o.colorBy==='strand'||o.colorBy==='firstOfPair'?['fwd','rev'] as const:o.colorBy==='tag'&&o.colorTag?[]:['quiet-fwd','quiet-rev'] as const),...(o.colorBy==='pairs'?PAIR:[]),...k,...j]:[...k,...j];
  }
  private canvas:HTMLCanvasElement;private sub:HTMLElement;private edge:HTMLElement;
  private bar?:HTMLElement;private skel?:HTMLElement[];private pill?:HTMLElement;private alert?:HTMLElement;private cp?:Copier;private chip?:HTMLElement;
  /** The message and the truncation note of each column, and the key of what each message shows. */
  private msgs:(HTMLElement|undefined)[]=[];private notes:(HTMLElement|undefined)[]=[];private keys:string[]=[];
  /** `large` picks the default height of `size: 'large'` for a track with no `height`. */
  constructor(readonly id:string,readonly name:string,readonly t:ResolvedTrack|undefined,options:TrackConfig,private hk:TrackHooks,large=false){
    const o=this.options={...options};if(![0,3,6].includes(options.frames as number))delete o.frames;
    // A value that `checkConfig` reports is not applied; a grouping takes the place of a sort, and a tag grouping of an allele grouping.
    if(!okGroup(o.group))delete o.group;if(o.group===undefined||!ALLOWED.groupKind.includes(o.groupKind!))delete o.groupKind;if(!ALLOWED.colorBy.includes(o.colorBy!))delete o.colorBy;if(!ALLOWED.junctions.includes(o.junctions!))delete o.junctions;if(!ALLOWED.arcs.includes(o.arcs!))delete o.arcs;if(!okCut(o.modThreshold))delete o.modThreshold;if(!ALLOWED.modCode.includes(o.modCode!))delete o.modCode;if(o.readHeight==='auto'||!READ_H.includes(o.readHeight as number))delete o.readHeight;if(!okTag(o.colorTag))delete o.colorTag;if(!okTag(o.groupTag)||o.groupBy!=='tag')delete o.groupTag;if(o.groupBy!=='tag')delete o.groupBy;if(!okFilter(o.filterTag))delete o.filterTag;if(typeof o.quality!=='boolean')delete o.quality;if(typeof o.pairs!=='boolean')delete o.pairs;if(typeof o.mateLinks!=='boolean')delete o.mateLinks;if(typeof o.genotypes!=='boolean')delete o.genotypes;if(o.sampleHeight!=='auto'&&!SAMPLE_H.includes(o.sampleHeight as number))delete o.sampleHeight;
    if(!okInsert(o.insertMin))delete o.insertMin;if(!okInsert(o.insertMax))delete o.insertMax;if(o.insertMin!>o.insertMax!){delete o.insertMin;delete o.insertMax;}
    if(o.groupBy==='tag'){delete o.group;delete o.groupKind;delete o.sortBy;}else if(o.group!==undefined)delete o.sortBy;
    if(o.group===undefined||!okContig(o.groupContig))delete o.groupContig;
    if(!t?.sources||!ALLOWED.layout.includes(o.layout!))delete o.layout;if(!t?.sources||!ALLOWED.scale.includes(o.scale!))delete o.scale;
    this.type=t?.type;const n=t?.sources?.length;this.height=Math.max(this.min,clamp(options.height??(n?sigHeight(n,layoutOf(n,o.layout),large):t?t.type==='sequence'?seqHeight(this.options.frames,large):t.type==='variant'?varHeight(o.arcs,t.format,large,o.genotypes):(large?HEIGHT_LG:HEIGHT)[t.type]:80)));
    const more=h('button','ak-btn ak-more gb:text-muted gb:@max-narrow:order-1',{type:'button','data-size':'sm','data-icon':true,'aria-label':`${name} track menu`,'aria-haspopup':'dialog','aria-expanded':'false'},icon('more',14));
    more.addEventListener('click',()=>hk.menu(this,more));
    // Enter acts on the key press itself, so the click the browser would add after it is not a second opening.
    more.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();hk.menu(this,more);}});
    this.grip=h('span','ak-grip gb:text-muted gb:-ml-2',{title:'Drag to reorder','aria-hidden':'true'},icon('grip',12));
    this.sub=h('span','gb:text-xs gb:text-muted gb:truncate gb:pl-1 gb:@max-narrow:pl-0 gb:@max-narrow:flex-1',{'data-sub':true});
    const label=h('div','ak-label',{'--ak-swatch':t?SWATCH[t.type]:'var(--ak-danger)'},
      h('div','gb:flex gb:items-center gb:min-w-0 gb:@max-narrow:contents',undefined,this.grip,h('span','gb:semibold gb:truncate gb:flex-1 gb:@max-narrow:flex-none',undefined,name),more),this.sub);
    this.canvas=h('canvas','gb:absolute gb:left-0 gb:top-0',{'aria-hidden':'true'}) as HTMLCanvasElement;
    this.body=h('div','ak-body',undefined,this.canvas);
    this.edge=h('div','ak-edge',{role:'separator','aria-orientation':'horizontal','aria-label':`Resize ${name}`});
    this.el=h('div','ak-track',{role:'group',tabindex:0,'aria-label':this.lab(),'data-id':id,'--h':this.height+'px'},label,this.body,this.edge);
    this.resize();this.setSub();
  }
  /** Shows the scrollbar of the sample rows over the `area` px under the variant strip (from `top`) when `listed` rows do not all show, and lists the row keys on the track; without `b` it hides the bar and drops the keys. The bar is made on first use, so a track without genotypes keeps its DOM. */
  gtShow(on:boolean,b?:{top:number;area:number;rows:number;listed:number;first:number}):void{
    if(on)this.el.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown PageUp PageDown Home End s');else this.el.removeAttribute('aria-keyshortcuts');
    const show=!!b&&b.rows>0&&b.listed>b.rows;if(!this.gtbar){if(!show)return;this.gtbar=h('div','ak-gtbar',{'aria-hidden':'true'},h('i','ak-gtthumb'));this.body.append(this.gtbar);}
    const e=this.gtbar;e.hidden=!show;if(!show||!b)return;const t=gtThumb(b.area,b.rows,b.listed,b.first),k=e.firstElementChild as HTMLElement;
    e.style.top=b.top+'px';e.style.height=b.area+'px';k.style.top=t.top+'px';k.style.height=t.h+'px';
  }
  /** The format as the sub line names it. */
  get format():string{return this.t?FORMAT[this.t.format]:'Track';}
  /** The format and the index type as the track list names them: `BAM, BAI`, `VCF, tabix`, `BigWig`. */
  get kind():string{return this.info?.index?`${this.format}, ${this.info.index}`:this.format;}
  /** The sub line as it shows. */
  get subText():string{return this.sub.textContent??'';}
  /** The title line of the error, or of the message of column `i`, that shows in place of the data, for the export figure. */
  title(i=0):string|undefined{
    if(this.err)return this.alert?.querySelector('[data-title]')?.textContent||undefined;
    const m=this.msgs[i];return m?(m.firstElementChild??m).textContent||undefined:undefined;
  }
  /** The color of the label stripe. */
  get swatch():string{return this.t?SWATCH[this.t.type]:'var(--ak-danger)';}
  /** Sets the data height, within 24 and 1,000 px. */
  setHeight(n:number):void{this.height=Math.max(this.min,clamp(n));if(!this.err)this.el.style.setProperty('--h',this.height+'px');this.hk.resized(this);}
  private resize():void{
    let from:{y:number;h:number}|undefined,tag:HTMLElement|undefined;const e=this.edge;
    const end=()=>{from=undefined;tag?.remove();tag=undefined;};
    e.addEventListener('pointerdown',ev=>{from={y:ev.clientY,h:this.height};try{e.setPointerCapture?.(ev.pointerId);}catch{/* no capture for a synthetic pointer */}ev.preventDefault();});
    e.addEventListener('pointermove',ev=>{
      if(!from)return;this.height=Math.max(this.min,clamp(from.h+ev.clientY-from.y));if(!this.err)this.el.style.setProperty('--h',this.height+'px');
      if(!tag)e.append(tag=h('span','gb:absolute gb:right-1 gb:bottom-[7px] gb:bg-accent gb:text-on-accent gb:rounded-sm gb:px-1.5 gb:text-xs'));
      tag.textContent=`${this.height} px`;this.hk.resized(this);
    });
    e.addEventListener('pointerup',()=>{if(from&&from.h!==this.height)this.hk.changed(this);end();});e.addEventListener('pointercancel',end);
  }
  /** The sub line: the load progress, `<format>, not loaded` for an error, else the format and `more`. */
  setSub(more?:string):void{
    const [read,total]=this.progress;
    this.sub.textContent=this.err?`${this.format}, not loaded`:this.loading||this.opening?(total>0?`Loading ${bytesText(read,total)}`:'Loading'):more?`${this.format}, ${more}`:this.format;
  }
  /** Shows or hides the loading state. The bar is determinate while `total` is known. The skeleton and the pill show only while the track has nothing to draw. */
  setLoading(on:boolean):void{
    const [read,total]=this.progress;
    if(!on){this.bar?.remove();this.bar=undefined;this.skel?.forEach(x=>x.remove());this.skel=undefined;return;}
    if(!this.bar)this.body.append(this.bar=h('div','ak-bar gb:absolute gb:inset-x-0 gb:top-0',{role:'progressbar','aria-valuemin':0,'aria-valuemax':100,'aria-label':`${this.name} loading`},h('i','')));
    const i=this.bar.firstElementChild as HTMLElement,pc=total>0?Math.round(Math.min(1,read/total)*100):-1;
    if(pc<0){this.bar.removeAttribute('aria-valuenow');i.style.width='100%';i.style.opacity='0.4';}else{this.bar.setAttribute('aria-valuenow',String(pc));i.style.width=pc+'%';i.style.opacity='';}
    const bare=!this.cells.some(c=>c.data)&&!this.msgs.some(x=>x);
    if(bare&&!this.skel)this.body.append(...this.skel=[h('div','ak-skel gb:absolute gb:inset-x-0 gb:top-[10px] gb:bottom-[28px]'),
      h('span','gb:absolute gb:left-1 gb:bottom-1 gb:bg-bg gb:bd gb:rounded-sm gb:px-1.5 gb:text-xs gb:text-muted gb:max-w-[calc(100%-8px)] gb:truncate',undefined,`Loading ${this.type?ITEMS[this.type]:'track'}`)]);
    if(!bare&&this.skel){this.skel.forEach(x=>x.remove());this.skel=undefined;}
    this.setSub();
  }
  /** A message over the data area of column `i`: muted text alone, or a line in ink with a line of detail and a button. Muted text sits on a `bg` chip, so it reads over a highlight. Nothing removes it. `box` is the column, which the message of one of several takes: the node clips at the column's width and the line in ink ends in an ellipsis. Without it the message spans the data area. */
  setMessage(text?:string,detail='',button?:[string,()=>void],i=0,box?:{left:number;width:number}):void{
    const k=text===undefined?'':[text,detail,button?.[0],box?.left,box?.width].join('\0');if(k===(this.keys[i]??''))return;this.keys[i]=k;this.msgs[i]?.remove();this.msgs[i]=undefined;if(text===undefined)return;
    const m=this.msgs[i]=detail||button?h('div','ak-msg gb:text-muted',undefined,h('span',box?'gb:text-ink gb:truncate':'gb:text-ink gb:whitespace-nowrap',undefined,text),h('span','gb:truncate gb:flex-1 gb:@max-narrow:hidden',undefined,h('span','gb:bg-bg',undefined,detail)),...(button?[sm(...button)]:[])):h('div','ak-msg gb:text-muted',undefined,h('span','gb:bg-bg',undefined,text));
    if(box){m.style.left=box.left+'px';m.style.width=box.width+'px';m.style.overflow='hidden';}
    this.body.append(m);
  }
  /** The truncation note of column `i` for `n` records drawn, or for the message `m` (with its fix as the title) when `n` is unset; `zoomIn` runs from its button. With `box` it sits in that column. */
  setTruncated(n?:number,zoomIn?:()=>void,i=0,box?:{left:number;width:number},m?:Msg):void{
    this.notes[i]?.remove();this.notes[i]=undefined;
    if(n!==undefined||m)this.note(n,zoomIn!,i,box,m);
    this.setSources();
  }
  private note(n:number|undefined,zoomIn:()=>void,i:number,box?:{left:number;width:number},m?:Msg):void{
    const t=this.notes[i]=h('div','gb:absolute gb:right-1 gb:top-1 gb:flex gb:items-center gb:gap-2 gb:bg-bg gb:bd gb:rounded-sm gb:pl-1 gb:pr-0.5 gb:py-0.5 gb:max-w-[calc(100%-8px)]',undefined,
      h('span','ak-chip',{'data-tone':'warn'},'truncated'),h('span','gb:truncate gb:@max-narrow:hidden',n===undefined?{title:m!.fix}:undefined,n===undefined?line(m!):`${num(n)} records drawn. One query stops at 1,000,000 records or 256 MiB.`),sm('Zoom in',zoomIn));
    if(box){t.style.right=`calc(100% - ${box.left+box.width-4}px)`;t.style.maxWidth=box.width-8+'px';}
    this.body.append(t);
  }
  private lab():string{const n=this.t?.sources?.length,k=this.bad.size,m=this.type==='variant'&&this.options.genotypes?this.info?.samples?.length:0;return n?`${this.name} track, ${n} sources${k?`, ${k} not loaded`:''}`:m?`${this.name} track, ${m} sample${m===1?'':'s'}`:`${this.name} track`;}
  /** Sets the label again, after the samples of a genotype track or its `genotypes` option changed. */
  setLabel():void{if(!this.err)this.el.setAttribute('aria-label',this.lab());}
  /** Shows or removes the chip of the failed sources and sets the label. The chip sits at the top right of the body, 32 px down while the last column shows a truncation note. */
  setSources():void{
    const k=this.bad.size;if(!this.t?.sources)return;
    if(!this.err)this.el.setAttribute('aria-label',this.lab());
    if(!k||this.err){this.chip?.remove();this.chip=undefined;return;}
    if(!this.chip)this.body.append(this.chip=h('div','gb:absolute gb:right-1 gb:top-1 gb:flex gb:items-center gb:gap-2 gb:bg-bg gb:bd gb:rounded-sm gb:pl-1 gb:pr-0.5 gb:py-0.5 gb:max-w-[calc(100%-8px)]',{'data-sources':true},h('span','ak-chip',{'data-tone':'warn'})));
    (this.chip.firstElementChild as HTMLElement).textContent=k===1?'1 source not loaded':`${k} sources not loaded`;
    this.chip.style.top=this.notes[this.cells.length-1]?'32px':'';
  }
  /** Removes the message and the truncation note of every column. */
  clear():void{this.keys.forEach((_,i)=>this.setMessage(undefined,'',undefined,i));this.notes.forEach((_,i)=>this.setTruncated(undefined,undefined,i));}
  private setHidden(n:number,px:number=1):void{
    if(!n){this.pill?.remove();this.pill=undefined;return;}
    if(!this.pill)this.body.append(this.pill=h('span','gb:absolute gb:left-1 gb:bottom-1 gb:bg-bg gb:bd gb:rounded-sm gb:px-1.5 gb:text-xs gb:text-muted gb:max-w-[calc(100%-8px)] gb:truncate',{'data-hidden':true}));
    // Under Auto read rows are hidden only once they are 1 px high; a fixed height hides them at its own.
    this.pill.replaceChildren(`+${num(n)} rows hidden`,...(this.type==='alignment'?[h('span','gb:@max-narrow:hidden',undefined,` at ${px} px per row. Drag the track edge to show more.`)]:[]));
  }
  /** Puts the track in its error state: the row of UI spec section 4 in place of the data. `contig` is the contig in view, for the title of a contig error; `file` the file name, for the title of a format error. */
  setError(e:BrowserTrackError,contig:string,file:string):void{
    this.clearError();this.err=e;this.setLoading(false);this.clear();this.setHidden(0);this.setSources();
    const nl=e.fix.indexOf('\n'),fix=nl<0?e.fix:e.fix.slice(0,nl),cmd=nl<0?'':e.fix.slice(nl+1),status=h('span','ak-sr',{role:'status'});
    const title=TITLE[e.code]+(e.code==='contig'?contig:e.code==='format'?file:'');
    const acts:HTMLElement[]=[];
    if(cmd){
      // Each word is a span, so the box wraps between words only.
      const code=h('code','',{tabindex:0}),label=h('span','gb:@max-narrow:hidden',undefined,'Copy'),copy=h('button','ak-btn gb:text-muted',{type:'button','data-size':'sm','aria-label':'Copy command'},icon('copy',12),label);
      cmd.split('\n').forEach((l,i)=>{if(i)code.append('\n');l.split(' ').forEach((w,j)=>{if(j)code.append(' ');code.append(h('span','',undefined,w));});});
      // `Copied` shows once the write settles; without a clipboard, or when the write is refused, the command is selected for the keyboard.
      const cp=this.cp=copier(status,on=>{label.textContent=on?'Copied':'Copy';status.textContent=on?'Copied':'';},()=>getSelection?.()?.selectAllChildren(code));
      copy.addEventListener('click',()=>cp.copy(cmd));
      acts.push(h('div','ak-cmd gb:flex-1',undefined,code,copy));
    }
    if(this.t){const r=h('button','ak-btn gb:@max-narrow:self-start',{type:'button','data-variant':'outline','data-size':'sm'},icon('retry',12),'Retry');r.addEventListener('click',()=>this.hk.retry(this));acts.push(r);}
    this.alert=h('div','gb:flex gb:gap-2 gb:px-2 gb:py-1.5 gb:min-w-0',{role:'alert'},
      h('span','gb:grid gb:place-items-center gb:w-5 gb:h-5 gb:rounded-sm gb:bg-danger-bg gb:text-danger gb:shrink-0',undefined,icon('alert',12)),
      h('div','gb:flex gb:flex-col gb:gap-1 gb:min-w-0 gb:flex-1',undefined,
        h('p','gb:flex gb:flex-wrap gb:items-center gb:gap-x-2 gb:gap-y-0.5 gb:min-h-[20px]',undefined,h('span','gb:semibold',{'data-title':true},title),h('span','ak-chip',{'data-tone':'danger'},e.code),h('span','gb:min-w-0',{'data-message':true},e.message)),
        h('p','gb:text-muted',{'data-fix':true},fix),
        ...(acts.length?[h('div','gb:flex gb:items-start gb:gap-2 gb:min-w-0 gb:@max-narrow:flex-col gb:@max-narrow:items-stretch',undefined,...acts)]:[]),status));
    // The error body is 80 px and grows when its text wraps (UI spec section 4).
    this.canvas.hidden=true;this.el.style.setProperty('--h','80px');this.body.setAttribute('data-auto','');this.body.append(this.alert);
    this.el.setAttribute('aria-label',`${this.name} track, error ${e.code}`);this.setSub();
  }
  /** Stops the timer of the error row's Copy button. */
  dispose():void{this.cp?.dispose();this.cp=undefined;}
  clearError():void{
    this.dispose();if(!this.err)return;this.err=this.errFor=undefined;this.alert?.remove();this.alert=undefined;this.canvas.hidden=false;this.el.style.setProperty('--h',this.height+'px');this.body.removeAttribute('data-auto');
    this.el.setAttribute('aria-label',this.lab());this.setSources();this.setSub();
  }
  /** The series of a multi-signal track: each source's name and its color, else the token `series[k mod 8]`. */
  series(c:Colors):SeriesInfo[]|undefined{return this.t?.sources?.map((s,k)=>({name:s.name,color:s.color??c.series[k%8],...(this.bad.has(k)?{bad:true}:{})}));}
  /** Draws the columns on the one canvas, each from its left edge `left` and inside the width of its window `v`: its data `d`, or its highlights alone without data. `o` adds draw options of the column. Each cell keeps the hits of its drawing, in column coordinates; the pill shows the largest hidden row count. */
  draw(cs:{d?:TrackData;v:ViewWindow;left:number;o?:Partial<DrawOpts>}[],c:Colors,active=0,flip=false):void{
    const z=cs[cs.length-1],H=this.height,ser=this.series(c),p=new CanvasPainter(prepareCanvas(this.canvas,z.left+z.v.width,H));let n=0;
    const plan=cs.length>1?crossPlan(cs.map((x):Col=>({d:x.d,v:x.v,left:x.left})),{...this.options,...cs[0].o} as DrawOpts,active):undefined,qs:(DrawOpts|undefined)[]=[],rs:(Drawn|undefined)[]=[];
    const draw=()=>cs.forEach((x,i)=>shift(p,x.left,0,()=>{
      const k=this.cells[i],d=k.last=x.d;
      if(!d){layers.delete(k);k.hits=[];k.hidden=0;k.arcs=undefined;k.gt=undefined;p.clip(0,0,x.v.width,H,()=>bands(p,x.v,0,H,k.bands,c));return;}
      const q:DrawOpts={...this.options,selected:k.selected,mate:k.mate,highlights:k.bands,insert:this.range,series:ser,...x.o,...plan&&plan.links[i].size>0&&{links:plan.links[i]}},r=drawColumn(p,k,d,x.v,H,q,c,cs.length>1);
      k.drawn=q;k.hits=r.hits;k.arcs=r.arcs;k.gt=r.gt;n=Math.max(n,k.hidden=r.hidden);qs[i]=q;rs[i]=r;
    }));
    if(flip)p.flip(z.v.width,draw);else draw();
    this.cross=cs.length>1?crossPass(p,cs.map((x,i)=>({d:x.d,v:x.v,left:x.left,q:qs[i],r:rs[i]})),H,plan,c,active,this.info?.contigs):undefined;
    this.setHidden(n,typeof this.options.readHeight==='number'?this.options.readHeight:1);
  }
}
