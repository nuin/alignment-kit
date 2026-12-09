import type {Colors} from './colors';
import type {Cyto} from './cytobands';
import type {TrackData} from './data/types';
import {num} from './dom';
import {drawRuler} from './draw/ruler';
import {bands,type Band} from './draw/util';
import {CanvasPainter,drawTrack,SvgPainter,type DrawOpts,type Painter} from './painter';
import type {Locus,TrackType} from './types';
/** The height of the ruler head: the overview, then the ruler. */
const HEAD=44;
/** The largest side of a PNG in px, and its largest area: browsers refuse a canvas above these. */
const SIDE=16384,AREA=268_435_456;
/** What an export draws: the view, the label column and the tracks that show, top to bottom. A track has its label, its height and what it drew; `note` is the title line of a message or an error. `danger` is the label stripe of a track that could not be placed. `highlights` are the highlighted regions of the contig, 0-based half-open: they draw on the ruler and under each track but an error row (`err`), as on screen. `cyto` are the bands of the contig, drawn as the ideogram. */
export interface Figure{contig:string;length:number;start:number;end:number;label:number;width:number;tracks:{name:string;sub:string;type?:TrackType;h:number;data?:TrackData;opts:DrawOpts;note?:string;err?:boolean}[];colors:Colors;danger:string;highlights?:Band[];cyto?:Cyto}
type FigTrack=Figure['tracks'][number];
/** The label column in px for a root of `w` px: the gutter of UI spec section 6, and 152 where the column is hidden. */
export const labelWidth=(w:number):number=>w>=560&&w<768?120:152;
/** The figure in CSS px: the label column and the data area wide, the head and each track with its 1 px line high. */
export const figureSize=(f:Figure):[number,number]=>[f.label+f.width,HEAD+f.tracks.reduce((a,t)=>a+t.h+1,0)];
/** `1,332 x 782 px`. */
export const sizeText=(w:number,h:number):string=>`${num(w)} x ${num(h)} px`;
const at=(p:SvgPainter|CanvasPainter,x:number,y:number,fn:()=>void,tag?:string)=>{
  if(p instanceof SvgPainter){p.group(x,y,fn,tag);return;}
  const c=p.ctx;c.save();c.translate(x,y);fn();c.restore();
};
const swatch=(t:FigTrack,c:Colors,danger:string)=>!t.type?danger:t.type==='sequence'?c.base.N:t.type==='feature'?c.gene:t.type==='alignment'?c.strand.fwdEdge:t.type==='signal'?c.signal.pos:c.variant.snv;
/** Text cut to `w` px with an ellipsis. */
const fit=(p:Painter,s:string,font:string,w:number):string=>{
  if(p.measure(s,font)<=w)return s;let n=s.length;while(n>1&&p.measure(s.slice(0,n)+'…',font)>w)n--;return s.slice(0,n)+'…';
};
/** Draws the figure: background, the ruler head, then each track with its 1 px line and its label. Not drawn: toolbar, footer, legend, center and pointer lines, selection, pills and buttons. */
function paintFigure(p:SvgPainter|CanvasPainter,f:Figure):void{
  const c=f.colors,[W,H]=figureSize(f),L=f.label,win={contig:f.contig,start:f.start,end:f.end,width:f.width,len:f.length},bold=`600 13px ${c.font}`,name=`600 12px ${c.font}`,small=`11px ${c.font}`;
  p.rect(0,0,W,H,c.bg);
  at(p,0,0,()=>{
    p.rect(0,0,W,HEAD,c.panel);p.rect(L,HEAD-24,f.width,24,c.bg);p.line(L-0.5,0,L-0.5,HEAD,c.line);
    p.text(fit(p,f.contig,bold,L-16),12,20,{fill:c.ink,font:bold});p.text(`${num(f.length)} bp`,12,35,{fill:c.muted,font:small});
    at(p,L,0,()=>drawRuler(p,win,HEAD,c,{contigLength:f.length,highlights:f.highlights,cyto:f.cyto}));
  },'ruler');
  let y=HEAD;
  for(const t of f.tracks){
    const y0=y;y+=t.h+1;
    at(p,0,y0,()=>{
      p.rect(0,0,W,1,c.line);
      p.clip(0,1,W,t.h,()=>at(p,0,1,()=>{
        p.rect(0,0,L,t.h,c.panel);p.rect(0,0,3,t.h,swatch(t,c,f.danger));p.line(L-0.5,0,L-0.5,t.h,c.line);
        p.text(fit(p,t.name,name,L-20),12,16,{fill:c.ink,font:name});p.text(fit(p,t.sub,small,L-20),12,31,{fill:c.muted,font:small});
        at(p,L,0,()=>{
          if(t.data)drawTrack(p,t.data,win,t.h,{...t.opts,selected:undefined,highlights:f.highlights},c);else if(!t.err)bands(p,win,0,t.h,f.highlights,c);
          // Muted text keeps a `bg` plate over a highlight.
          if(t.note&&f.highlights?.length&&!t.err)p.rect(4,7,Math.ceil(p.measure(t.note,small))+8,15,c.bg);
          if(t.note)p.text(t.note,8,18,{fill:c.muted,font:small});
        });
      }));
    },t.name);
  }
}
/** The figure as an SVG document: text stays text, colors and the font family are resolved values. */
export function figureSvg(f:Figure):string{const [w,h]=figureSize(f),p=new SvgPainter(w,h);paintFigure(p,f);return p.toString();}
/** The figure as a PNG at `ratio` times its size. Rejects for a ratio that is not positive, a canvas past 16,384 px a side or 268,435,456 px, and a browser that cannot encode. */
export function figurePng(f:Figure,ratio:number):Promise<Blob>{
  if(!(ratio>0)||!Number.isFinite(ratio))return Promise.reject(new RangeError('The pixel ratio must be a positive number.'));
  const [w,h]=figureSize(f),pw=Math.round(w*ratio),ph=Math.round(h*ratio);
  if(pw>SIDE||ph>SIDE||pw*ph>AREA)return Promise.reject(new RangeError(`A PNG of ${sizeText(pw,ph)} is too large. Use a lower pixel ratio, or SVG.`));
  const cv=document.createElement('canvas');cv.width=pw;cv.height=ph;const ctx=cv.getContext('2d');
  if(!ctx)return Promise.reject(new Error('This browser has no canvas to draw the figure on.'));
  ctx.scale(ratio,ratio);paintFigure(new CanvasPainter(ctx),f);
  return new Promise((ok,no)=>cv.toBlob(b=>b?ok(b):no(new Error('This browser could not encode the PNG.')),'image/png'));
}
/** A file name from the field: path separators and characters that file systems refuse become `_`; empty text gives `fallback`. */
export const cleanName=(s:string,fallback:string):string=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+/,'').trim().slice(0,120)||fallback;
/** The default file name for a view, without its suffix: `chr1_1204001-1228000`. */
export const stem=(l:Locus):string=>`${l.contig}_${l.start}-${l.end}`;
/** Saves `blob` as `name` through a link. */
export function download(blob:Blob,name:string):void{
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),0);
}
