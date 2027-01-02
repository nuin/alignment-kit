import type {Colors} from './colors';
import type {Cyto} from './cytobands';
import type {TrackData} from './data/types';
import {num} from './dom';
import {drawRuler} from './draw/ruler';
import {bands,type Band} from './draw/util';
import {crossPass,crossPlan,type Col} from './draw/links';
import {CanvasPainter,drawTrack,shift,SvgPainter,type DrawOpts,type Drawn,type Painter} from './painter';
import type {Locus,TrackType} from './types';
/** The height of the ruler head: the overview, then the ruler; 20 px more for the region headers at 2 or more regions. */
const HEAD=44;
/** The largest side of a PNG in px, and its largest area: browsers refuse a canvas above these. */
const SIDE=16384,AREA=268_435_456;
/** What an export draws: the view, the label column and the tracks that show, top to bottom. A track has its label, its height and what it drew; `gt` is the sample rows of a genotype track: the shown order as sample indexes, the first row and the row height, with no names; `note` is the title line of a message or an error; at 2 or more regions each column holds its own in `notes`, in `tracks` order, and an error title draws once, in the first column. `danger` is the label stripe of a track that could not be placed. `highlights` are the highlighted regions of the contig, 0-based half-open: they draw on the ruler and under each track but an error row (`err`), as on screen. `cyto` are the bands of the contig, drawn as the ideogram. `cols` is set at 2 or more regions: each column with its contig, its box in the data area, its header `title`, and the data of each track in `tracks` order; `tracks[].data` and the fields of the first region are then not read. `active` is the active region, set with `cols`: the joins of a variant track fill from it first, as on screen. `names` are the BAM contig names of an alignment track in header order, set with `cols`. */
export interface Figure{flipped?:boolean;contig:string;length:number;start:number;end:number;label:number;width:number;tracks:{name:string;sub:string;type?:TrackType;h:number;data?:TrackData;opts:DrawOpts;note?:string;err?:boolean;gt?:{order:Int32Array;first:number;rh:number};names?:string[]}[];colors:Colors;danger:string;highlights?:Band[];cyto?:Cyto;cols?:{contig:string;length:number;start:number;end:number;left:number;width:number;title:string;highlights?:Band[];cyto?:Cyto;data:(TrackData|undefined)[];notes:(string|undefined)[]}[];active?:number}
type FigTrack=Figure['tracks'][number];
/** The label column in px for a root of `w` px: the gutter of UI spec section 6, and 152 where the column is hidden. */
export const labelWidth=(w:number):number=>w>=560&&w<768?120:152;
const hd=(f:Figure):number=>HEAD+(f.cols?20:0);
/** The figure in CSS px: the label column and the data area wide, the head and each track with its 1 px line high. */
export const figureSize=(f:Figure):[number,number]=>[f.label+f.width,hd(f)+f.tracks.reduce((a,t)=>a+t.h+1,0)];
/** `1,332 x 782 px`. */
export const sizeText=(w:number,h:number):string=>`${num(w)} x ${num(h)} px`;
const swatch=(t:FigTrack,c:Colors,danger:string)=>!t.type?danger:t.type==='hic'?c.accent:t.type==='sequence'?c.base.N:t.type==='feature'?c.gene:t.type==='alignment'?c.strand.fwdEdge:t.type==='signal'?c.signal.pos:c.variant.snv;
/** Text cut to `w` px with an ellipsis. */
const fit=(p:Painter,s:string,font:string,w:number):string=>{
  if(p.measure(s,font)<=w)return s;let n=s.length;while(n>1&&p.measure(s.slice(0,n)+'…',font)>w)n--;return s.slice(0,n)+'…';
};
/** Draws the figure: background, the ruler head of each column, then each track with its 1 px line and its label, once per column. Not drawn: toolbar, footer, legend, center and pointer lines, selection, pills and buttons. */
function paintFigure(p:SvgPainter|CanvasPainter,f:Figure,skipped:string[]=[],runs:number[]=[]):void{
  const c=f.colors,[W,H]=figureSize(f),L=f.label,T=hd(f),cs=f.cols??[{...f,left:0,title:'',data:f.tracks.map(t=>t.data),notes:f.tracks.map(t=>t.note)}],bold=`600 13px ${c.font}`,name=`600 12px ${c.font}`,small=`11px ${c.font}`;
  const win=(x:(typeof cs)[number])=>({...x,len:x.length});
  p.rect(0,0,W,H,c.bg);
  cs.forEach((x,i)=>shift(p,0,0,()=>{
    if(!i)p.rect(0,0,W,T,c.panel);
    p.rect(L+x.left,T-24,x.width,24,c.bg);
    if(!i){
      p.line(L-0.5,0,L-0.5,T,c.line);
      if(!f.cols){p.text(fit(p,f.contig,bold,L-16),12,20,{fill:c.ink,font:bold});p.text(`${num(f.length)} bp`,12,35,{fill:c.muted,font:small});}
    }
    if(f.cols)p.text(fit(p,x.title,bold,x.width-8),L+x.left+4,14,{fill:c.ink,font:bold});
    const rl=()=>drawRuler(p,win(x),44,c,{contigLength:x.length,highlights:x.highlights,cyto:x.cyto});
    shift(p,L+x.left,T-44,()=>f.flipped?p.flip(x.width,rl):f.cols?p.clip(0,0,x.width,44,rl):rl());
  },'ruler'));
  let y=T;
  f.tracks.forEach((t,k)=>{
    const y0=y;y+=t.h+1;
    shift(p,0,y0,()=>{
      p.rect(0,0,W,1,c.line);
      p.clip(0,1,W,t.h,()=>shift(p,0,1,()=>{
        p.rect(0,0,L,t.h,c.panel);p.rect(0,0,3,t.h,swatch(t,c,f.danger));p.line(L-0.5,0,L-0.5,t.h,c.line);
        p.text(fit(p,t.name,name,L-20),12,16,{fill:c.ink,font:name});p.text(fit(p,t.sub,small,L-20),12,31,{fill:c.muted,font:small});
        const sr=t.opts.series;
        if(sr&&sr.length>1){
          const n=sr.length,g=c.textXs+4,sw=(k:number,b:number)=>{p.rect(12,b-8,8,8,sr[k].color);p.text(fit(p,sr[k].name,small,L-32),24,b,{fill:c.ink,font:small});};
          // Row names beside a heatmap would print over the track name and sub line (y 0 to 36), so every layout lists.
          {const m=Math.floor((t.h-4-31)/g);for(let j=0;j<Math.min(n,m);j++){if(n>m&&j===m-1){p.text(`and ${n-j} more`,24,31+(j+1)*g,{fill:c.muted,font:small});break;}sw(j,31+(j+1)*g);}}
        }
        const col:(Col&{q?:DrawOpts;r?:Drawn})[]=f.cols?cs.map(x=>({d:x.data[k],v:win(x),left:x.left})):[],pl=f.cols?crossPlan(col,t.opts,f.active??0):undefined;
        cs.forEach((x,i0)=>shift(p,L+x.left,0,()=>{
          const column=()=>{
          if(x.data[k]){const q:DrawOpts={...t.opts,selected:undefined,highlights:x.highlights,...(t.gt&&{gtv:t.gt}),...(pl?.links[i0]&&{links:pl.links[i0]})},r=drawTrack(p,x.data[k]!,win(x),t.h,q,c);
            if(f.cols){col[i0].q=q;col[i0].r=r;}
            if(r.gtSkip){const q=skipped.indexOf(t.name);if(q<0){skipped.push(t.name);runs.push(r.gtRuns??0);}else runs[q]+=r.gtRuns??0;}
          }else if(!t.err)bands(p,win(x),0,t.h,x.highlights,c);
          const n=t.err?i0===0?t.note:undefined:x.notes[k];
          // Muted text keeps a `bg` plate over a highlight.
          const nt=()=>{if(n&&x.highlights?.length&&!t.err)p.rect(4,7,Math.ceil(p.measure(n,small))+8,15,c.bg);if(n)p.text(n,8,18,{fill:c.muted,font:small});};
          if(n&&f.cols&&!t.err)p.clip(0,0,x.width,t.h,nt);else nt();
          };if(f.flipped)p.flip(x.width,column);else column();
        }));
        if(pl||col.some(x=>x.d?.type==='alignment'))shift(p,L,0,()=>{crossPass(p,col,t.h,pl,c,f.active??0,t.names);});
      }));
    },t.name);
  });
}
/** The figure as an SVG document: text stays text, colors and the font family are resolved values. The name of each track whose sample rows would pass the 200,000 cells of an SVG goes into `skipped` and its cell count into `runs`, and that track draws a line of text in their place. */
export function figureSvg(f:Figure,skipped:string[]=[],runs:number[]=[]):string{const [w,h]=figureSize(f),p=new SvgPainter(w,h);paintFigure(p,f,skipped,runs);return p.toString();}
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
