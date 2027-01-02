import type {Colors} from './colors';
import type {ArcClass} from './data/arcs';
import type {GtView} from './data/gtorder';
import type {GtCols} from './draw/genotypes';
import type {TrackData} from './data/types';
import type {TrackConfig} from './types';
import {drawAlignment} from './draw/alignment';
import {drawFeatures} from './draw/feature';
import {drawSequence} from './draw/sequence';
import {drawSignal,readSignal} from './draw/signal';
import {bands,type Band} from './draw/util';
import {readArc} from './draw/arcs';
import {readGt} from './draw/genotypes';
import {drawHic,readHic} from './draw/hic';
import {variantRows} from './data/arcs';
import {drawVariants,variantGlyph} from './draw/variant';
/** `alpha` is 1 when absent. `font` is a CSS font shorthand: `600 12px family`. */
export interface TextOpts{fill:string;font?:string;align?:CanvasTextAlign;alpha?:number}
/** Drawing target of the track code: a canvas, or an SVG document for export. */
export interface Painter{
  rect(x:number,y:number,w:number,h:number,fill:string,alpha?:number):void;
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]):void;
  /** A quadratic Bézier from x1,y1 to x2,y2 with control cx,cy, stroked, never filled. `dash` as in `line`. */
  curve(x1:number,y1:number,cx:number,cy:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]):void;
  /** Quadratics in one stroke: `q` holds x1,y1,cx,cy,x2,y2 of each, as in `curve`. A canvas strokes them as one path; SVG writes one path each. */
  curves(q:number[],stroke:string,width?:number,dash?:number[]):void;
  /** `pts` is x,y pairs. The path closes when `fill` is set. */
  path(pts:number[],stroke:string|null,fill:string|null,alpha?:number,width?:number):void;
  text(s:string,x:number,y:number,o:TextOpts):void;
  clip(x:number,y:number,w:number,h:number,fn:()=>void):void;
  measure(s:string,font:string):number;
  /** cols x rows RGBA cells, cell (i,j) at rgba[(j*cols+i)*4], stretched over x,y,w,h without smoothing. Alpha 0 draws nothing. `keep` keys a kept upload; the SVG painter ignores it. */
  pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray,keep?:object):void;
}
/** The most rects an SVG document may hold for `Painter.pixels` cells. */
export const SVG_CELLS=200000;
type Surf=OffscreenCanvas|HTMLCanvasElement;
let scratch:Surf|undefined;const kept=new WeakMap<object,{c:Surf;rgba:Uint8ClampedArray;cols:number;rows:number}>();
const surf=(w:number,h:number):Surf=>{const c:Surf=typeof OffscreenCanvas==='undefined'?document.createElement('canvas'):new OffscreenCanvas(w,h);c.width=w;c.height=h;return c;};
const up=(c:Surf,cols:number,rows:number,rgba:Uint8ClampedArray)=>{const g=c.getContext('2d') as CanvasRenderingContext2D|null;if(!g)return false;g.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>,cols,rows),0,0);return true;};
/** A legend entry that draws a color: a resolved color, never `var()`. `mark` is `box` (the default, also for an unknown value), `line` or `ramp`. A color key never dedupes in the footer, and a `box` in the background color draws as a dashed outline. */
export interface ColorKey{label:string;color:string;mark?:'box'|'line'|'ramp'|'dash'}
export type LegendItem=LegendKey|ColorKey;
/** A window in CSS pixels: `start` and `end` are 0-based half-open positions on `contig`, `width` the pixels they span. `len` is the contig length, which the reverse frames of a translation need. */
export interface ViewWindow{contig:string;start:number;end:number;width:number;len?:number}
/** A clickable box in track coordinates. `key` is `featureKey` for features, `variantKey` for variants and the read's batch index for reads. An alignment track also gives `c` for its coverage area and `@<0-based position>:<b|i|d>` for a shared base change, insertion or deletion, and `j<index>` for the arc of entry `index` of its junctions. */
export interface Hit{x:number;y:number;w:number;h:number;key:string;i?:number}
export type LegendKey='cds'|'utr'|'density'|'fwd'|'rev'|'quiet-fwd'|'quiet-rev'|'pair-short'|'pair-long'|'pair-rl'|'pair-ll'|'pair-rr'|'pair-other'|'mod-m'|'mod-h'|'mod-a'|'mod-other'|'mod-low'|'junction-fwd'|'junction-rev'|'junction-none'|'shared'|'single'|'seq'|'bases'|'insertion'|'deletion'|'softclip'|'signal-pos'|'signal-neg'|'start'|'stop'|'snv'|'mnv'|'ins'|'del'|'sv'|'bnd';
/** The last hit (the one drawn on top) that holds the point, without copying the list. */
export const lastHit=(l:Hit[],px:number,py:number):Hit|undefined=>{for(let i=l.length-1;i>=0;i--){const b=l[i];if(px>=b.x&&px<=b.x+b.w&&py>=b.y&&py<=b.y+b.h)return b;}return undefined;};
/** `rg` is the row geometry of the drawn reads: the top of the rows, the row pitch and read height in px, and the rows that fit. */
export interface Drawn{hidden:number;rg?:{rt:number;pitch:number;px:number;fit:number};hits:Hit[];legend:LegendKey[];arcs?:{cls:ArcClass[];drawn:number;omitted:number};gt?:GtCols;gtSkip?:true;gtRuns?:number}
/** `highlights` are the highlighted regions on the contig of the window, in its 0-based half-open positions. `range`, `depthMax`, `densityMax`, `featureMax` and `arcMax` are the y range shared by the columns of a track; the draw functions read them in place of their own. Of an alignment track: `mate` is the key of the mate of the selected read, and `insert` the expected insert range in bp that `colorBy: 'pairs'` colors sizes by; without it no size is colored. */
export interface SeriesInfo{name:string;color:string;bad?:boolean}
export type DrawOpts=TrackConfig&{selected?:string;mate?:string;highlights?:Band[];insert?:{min:number;max:number};range?:{min:number;max:number};depthMax?:number;densityMax?:number;featureMax?:number;arcMax?:number;series?:SeriesInfo[];ranges?:{min:number;max:number}[];band?:true;gtv?:GtView;/** The `Ends.key` values that join in this frame: `drawArcs` draws no arc for them. */links?:Set<string>};
const reflected=(align:CanvasTextAlign='left')=>align==='center'?align:align==='right'||align==='end'?'left':'right';
export class CanvasPainter implements Painter{
  flipped=false;
  flip(width:number,fn:()=>void){
    const c=this.ctx;c.save();c.translate(width,0);c.scale(-1,1);this.flipped=true;
    try{fn();}finally{this.flipped=false;c.restore();}
  }
  constructor(readonly ctx:CanvasRenderingContext2D){}
  private a(alpha:number|undefined,fn:()=>void){const c=this.ctx,o=c.globalAlpha;if(alpha!==undefined&&alpha!==1)c.globalAlpha=o*alpha;fn();c.globalAlpha=o;}
  rect(x:number,y:number,w:number,h:number,fill:string,alpha?:number){this.a(alpha,()=>{this.ctx.fillStyle=fill;this.ctx.fillRect(x,y,w,h);});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,width=1,dash?:number[]){const c=this.ctx;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=stroke;c.lineWidth=width;if(dash)c.setLineDash(dash);c.stroke();if(dash)c.setLineDash([]);}
  curve(x1:number,y1:number,cx:number,cy:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]){this.curves([x1,y1,cx,cy,x2,y2],stroke,width,dash);}
  curves(q:number[],stroke:string,width=1,dash?:number[]){const c=this.ctx;c.beginPath();for(let i=0;i<q.length;i+=6){c.moveTo(q[i],q[i+1]);c.quadraticCurveTo(q[i+2],q[i+3],q[i+4],q[i+5]);}c.strokeStyle=stroke;c.lineWidth=width;if(dash)c.setLineDash(dash);c.stroke();if(dash)c.setLineDash([]);}
  path(pts:number[],stroke:string|null,fill:string|null,alpha?:number,width=1){
    const c=this.ctx;c.beginPath();c.moveTo(pts[0],pts[1]);for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    this.a(alpha,()=>{if(fill){c.closePath();c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.stroke();}});
  }
  text(s:string,x:number,y:number,o:TextOpts){const c=this.ctx;this.a(o.alpha,()=>{c.font=o.font??'11px sans-serif';c.textAlign=this.flipped?reflected(o.align):o.align??'left';c.fillStyle=o.fill;
    if(this.flipped){c.save();c.scale(-1,1);c.fillText(s,-x,y);c.restore();}else c.fillText(s,x,y);});}
  clip(x:number,y:number,w:number,h:number,fn:()=>void){const c=this.ctx;c.save();c.beginPath();c.rect(x,y,w,h);c.clip();fn();c.restore();}
  measure(s:string,font:string){this.ctx.font=font;return this.ctx.measureText(s).width;}
  pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray,keep?:object){
    if(!(cols>=1&&rows>=1&&cols<=16384&&rows<=16384)||typeof ImageData==='undefined')return;
    let c:Surf,k=keep&&kept.get(keep);
    if(keep){
      if(!k||k.rgba!==rgba||k.cols!==cols||k.rows!==rows){const n=k?.cols===cols&&k.rows===rows?k.c:surf(cols,rows);if(!up(n,cols,rows,rgba))return;k={c:n,rgba,cols,rows};kept.set(keep,k);}
      c=k.c;
    }else{
      if(!scratch)scratch=surf(cols,rows);else if(scratch.width<cols||scratch.height<rows){scratch.width=Math.max(scratch.width,cols);scratch.height=Math.max(scratch.height,rows);}
      if(!up(scratch,cols,rows,rgba))return;c=scratch;
    }
    const g=this.ctx,o=g.imageSmoothingEnabled;g.imageSmoothingEnabled=false;g.drawImage(c as CanvasImageSource,0,0,cols,rows,x,y,w,h);g.imageSmoothingEnabled=o;
  }
}
const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const f=(n:number)=>String(+n.toFixed(2)),ANCHOR:Record<string,string>={left:'start',start:'start',center:'middle',right:'end',end:'end'};
let mctx:CanvasRenderingContext2D|null|undefined;
/** SVG document back end. Colors and the font family are written as given: pass resolved values, never `var()`. */
export class SvgPainter implements Painter{
  private o:string[]=[];private n=0;private cells=0;
  /** The rect cells this document can still take. */
  get cellsLeft(){return SVG_CELLS-this.cells;}
  constructor(readonly w:number,readonly h:number){}
  flipped=false;
  flip(width:number,fn:()=>void){
    this.o.push('<g transform="translate('+f(width)+' 0) scale(-1 1)">');this.flipped=true;
    try{fn();}finally{this.flipped=false;this.o.push('</g>');}
  }
  private at(fill:string|null,alpha?:number,a='fill'){return `${a}="${fill?esc(fill):'none'}"${alpha!==undefined&&alpha!==1?` ${a}-opacity="${f(alpha)}"`:''}`;}
  group(x:number,y:number,fn:()=>void,tag?:string){this.o.push(`<g transform="translate(${f(x)} ${f(y)})"${tag===undefined?'':` data-part="${esc(tag)}"`}>`);fn();this.o.push('</g>');}
  rect(x:number,y:number,w:number,h:number,fill:string,alpha?:number){this.o.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${this.at(fill,alpha)}/>`);}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,width=1,dash?:number[]){this.o.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${esc(stroke)}" stroke-width="${f(width)}"${dash?` stroke-dasharray="${dash.map(f).join(' ')}"`:''}/>`);}
  curve(x1:number,y1:number,cx:number,cy:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]){this.curves([x1,y1,cx,cy,x2,y2],stroke,width,dash);}
  curves(q:number[],stroke:string,width=1,dash?:number[]){const a=` fill="none" stroke="${esc(stroke)}" stroke-width="${f(width)}"${dash?` stroke-dasharray="${dash.map(f).join(' ')}"`:''}/>`;for(let i=0;i<q.length;i+=6)this.o.push(`<path d="M ${f(q[i])} ${f(q[i+1])} Q ${f(q[i+2])} ${f(q[i+3])} ${f(q[i+4])} ${f(q[i+5])}"${a}`);}
  path(pts:number[],stroke:string|null,fill:string|null,alpha?:number,width=1){
    let d='';for(let i=0;i<pts.length;i+=2)d+=`${i?'L':'M'}${f(pts[i])} ${f(pts[i+1])}`;
    this.o.push(`<path d="${d}${fill?'z':''}" ${this.at(fill,alpha)}${stroke?` stroke="${esc(stroke)}" stroke-width="${f(width)}" stroke-linejoin="round"${alpha!==undefined&&alpha!==1?` stroke-opacity="${f(alpha)}"`:''}`:''}/>`);
  }
  text(s:string,x:number,y:number,o:TextOpts){
    const m=/^(?:(\w+)\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(o.font??'11px sans-serif'),fam=m?m[3]:'sans-serif';
    if(this.flipped){x=-x;o={...o,align:reflected(o.align)};this.o.push('<g transform="scale(-1 1)">');}
    this.o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="${ANCHOR[o.align??'left']??'start'}" font-family="${esc(fam)}" font-size="${m?m[2]:'11'}"${m?.[1]&&m[1]!=='normal'?` font-weight="${esc(m[1])}"`:''} ${this.at(o.fill,o.alpha)}>${esc(s)}</text>`);
    if(this.flipped)this.o.push('</g>');
  }
  clip(x:number,y:number,w:number,h:number,fn:()=>void){const id='gbc'+this.n++;this.o.push(`<clipPath id="${id}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/></clipPath><g clip-path="url(#${id})">`);fn();this.o.push('</g>');}
  measure(s:string,font:string){
    if(mctx===undefined)try{mctx=typeof document==='undefined'?null:document.createElement('canvas').getContext('2d');}catch{mctx=null;}
    if(mctx){mctx.font=font;return mctx.measureText(s).width;}
    return s.length*(+(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]??11))*0.56;
  }
  pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray){
    const cw=w/cols,ch=h/rows;
    for(let j=0;j<rows;j++){
      const b=j*cols*4;let i=0;
      while(i<cols){
        const q=b+i*4,a=rgba[q+3];let e=i+1;
        if(a)while(e<cols){const r=b+e*4;if(rgba[r]!==rgba[q]||rgba[r+1]!==rgba[q+1]||rgba[r+2]!==rgba[q+2]||rgba[r+3]!==a)break;e++;}
        if(a){
          if(++this.cells>SVG_CELLS)throw new RangeError('The figure needs more than 200,000 SVG cells. Export it as PNG.');
          this.o.push(`<rect x="${f(x+i*cw)}" y="${f(y+j*ch)}" width="${f((e-i)*cw)}" height="${f(ch)}" fill="#${[0,1,2].map(d=>rgba[q+d].toString(16).padStart(2,'0')).join('')}"${a===255?'':` fill-opacity="${+(a/255).toFixed(3)}"`}/>`);
        }else while(e<cols&&!rgba[b+e*4+3])e++;
        i=e;
      }
    }
  }
  toString(){return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(this.w)}" height="${f(this.h)}" viewBox="0 0 ${f(this.w)} ${f(this.h)}">${this.o.join('')}</svg>`;}
}
/** Runs `fn` with the origin moved to `x`,`y`: a translate on a canvas, a group on an SVG document, which takes `tag` as its `data-part`. */
export function shift(p:Painter,x:number,y:number,fn:()=>void,tag?:string):void{
  if(p instanceof SvgPainter){p.group(x,y,fn,tag);return;}
  const c=(p as CanvasPainter).ctx;c.save();c.translate(x,y);fn();c.restore();
}
export interface ReadLine{text:string;color?:string}
/**
 * The values under x,y of one drawn cell, for the pointer tip. [] for a type without a readout.
 * Contract for 3d and 3e:
 * - `x` is CSS px from the column's left edge. `y` is CSS px from the track body's top, before any scroll. `h` is the track height.
 * - `d` and `o` are the data and options of the last draw (`Cell.last`, `Cell.drawn`), so the numbers match the pixels.
 * - A type that scrolls rows inside the track puts its scroll offset in `DrawOpts`; `readout` maps `y` to a row as the draw did.
 * - Runs on every pointer move: synchronous, sends no fetch, scans no records (one index per row, or one binary search).
 * - Returns at most `TIP_MAX` (12) lines. A type with many rows returns the line of the row under the pointer.
 * - `color` is a resolved color (`ColorKey` rule). `c` is the same `Colors` that `drawTrack` takes, so a type reads its own tokens there.
 * - A type with hit boxes passes the hits of the last draw; a box with `i` names the record at that index.
 * - The Enter text of the Keyboard section is 3c's alone. 3e writes its own.
 * - `gt` (a genotype track): below the strip it returns the 3 lines of the cell under the pointer, from the candidate lists of the last draw and the sample names, which never enter `o`.
 */
export function readout(d:TrackData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,x:number,y:number,hits:Hit[]=[],gt?:{cols:GtCols;names:readonly string[]}):ReadLine[]{
  if(d.type==='variant'&&gt&&o.gtv&&y>=variantRows(h,!!o.band,true).free)return readGt(d,o,c,gt.cols,gt.names,x,y,h);
  return d.type==='hic'?readHic(d,v,h,x,y):d.type==='signal'&&(d.series??1)>1?readSignal(d,v,h,o,x,y):d.type==='variant'?readArc(d,o,c,lastHit(hits,x,y)):[];
}
/** Draws one track's data into the box 0,0 to `v.width`,`h`, over the highlights of `o`. `hidden` counts the rows below the box; `hits` are the clickable boxes; `legend` lists the marks drawn. An alignment track with `options.mode==='density'` draws coverage only. */
export function drawTrack(p:Painter,d:TrackData,v:ViewWindow,h:number,o:DrawOpts,c:Colors):Drawn{
  const r:Drawn={hidden:0,hits:[],legend:[]};
  p.clip(0,0,v.width,h,()=>{
    bands(p,v,0,h,o.highlights,c);
    if(d.type==='sequence')drawSequence(p,d,v,h,c,r,o.frames);
    else if(d.type==='feature')drawFeatures(p,d,v,h,o,c,r);
    else if(d.type==='variant')drawVariants(p,d,v,h,o,c,r);
    else if(d.type==='hic')drawHic(p,d,v,h,c);
    else if(d.type==='signal')drawSignal(p,d,v,h,o,c,r);
    else drawAlignment(p,d,v,h,o,c,r);
    const X=Math.round((d.end-v.start)*v.width/(v.end-v.start))-0.5;
    if(d.truncated&&X>=0&&X<=v.width)p.line(X,0,X,h,c.warn,1,[4,3]);
  });
  return r;
}
/** A legend swatch of `key` centered on `y` with its left edge at `x`. */
export function drawGlyph(p:Painter,key:LegendKey,x:number,y:number,c:Colors):void{
  const sw=(col:string,a?:number)=>p.rect(x,y-5,10,10,col,a);
  if(key==='cds')sw(c.cds);else if(key==='utr')sw(c.utr);else if(key==='signal-pos')sw(c.signal.pos);else if(key==='signal-neg')sw(c.signal.neg);
  else if(key==='density'){sw(c.gene,0.34);p.rect(x,y-5,10,1.5,c.gene);}
  else if(key==='fwd'){p.rect(x,y-4,11,8,c.strand.fwd);p.path([x+11,y-4,x+16,y,x+11,y+4],null,c.strand.fwdEdge);}
  else if(key==='rev'){p.rect(x+5,y-4,11,8,c.strand.rev);p.path([x+5,y-4,x,y,x+5,y+4],null,c.strand.revEdge);}
  else if(key==='quiet-fwd'){p.rect(x,y-4,16,8,c.read.fwd);p.rect(x+14.5,y-4,1.5,8,c.strand.fwdEdge);}
  else if(key==='quiet-rev'){p.rect(x,y-4,16,8,c.read.rev);p.rect(x,y-4,1.5,8,c.strand.revEdge);}
  else if(key.startsWith('pair-')){const k=key.slice(5) as 'short';p.rect(x,y-4,16,8,c.pairBody[k]);p.rect(x+14.5,y-4,1.5,8,c.pair[k]);}
  else if(key.startsWith('mod-'))p.rect(x,y-4,8,8,c.mod[key.slice(4) as 'm']);
  else if(key.startsWith('junction-'))p.path([x,y+4,x+2,y-1,x+5,y-4,x+8,y-5,x+11,y-4,x+14,y-1,x+16,y+4],key==='junction-fwd'?c.strand.fwdEdge:key==='junction-rev'?c.strand.revEdge:c.muted,null,1,1.5);
  else if(key==='shared'){p.rect(x+3,y-5,3,10,c.base.T,0.12);p.rect(x+3.5,y-4,2,8,c.base.T);}
  else if(key==='single')p.rect(x+4,y-4,1,8,c.base.T,0.3);
  else if(key==='seq'||key==='bases')(['A','C','G','T'] as const).forEach((b,i)=>p.rect(x+i*5,y-4,4,8,c.base[b]));
  else if(key==='start')sw(c.codon.start);else if(key==='stop')sw(c.codon.stop);
  else if(key==='insertion'){p.rect(x+4,y-5,2,10,c.insertion);p.rect(x+1,y-5,8,2,c.insertion);p.rect(x+1,y+3,8,2,c.insertion);}
  else if(key==='deletion')p.rect(x,y-1,12,2,c.deletion);
  else if(key==='softclip')p.rect(x,y-4,12,8,c.softclip);
  else variantGlyph(p,key,key==='del'?x+0.5:key==='sv'?x:key==='bnd'?x+2.5:x+6,y,key==='del'?11:16,c);
}
