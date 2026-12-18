import {LIGHT,rgb,type Colors} from '../colors';
import type {SignalData} from '../data/types';
import type {Drawn,DrawOpts,Painter,ReadLine,ViewWindow} from '../painter';
import {plate,scaleLabel,num} from './util';
import {rowOf} from '../data/pack';
import type {SignalLayout} from '../types';
export const OVERLAY_MAX=4,STACK_MAX=12;
export const layoutOf=(n:number,l?:SignalLayout):SignalLayout=>n>STACK_MAX?'heatmap':l??(n<=OVERLAY_MAX?'overlay':'stacked');
export const scaleOf=(l:SignalLayout,s?:'shared'|'each'):'shared'|'each'=>s??(l==='stacked'?'each':'shared');
/** The style a signal track draws: overlay defaults to line, the rest to bars (P11). */
export const styleOf=(l:SignalLayout|undefined,s?:'bars'|'line'|'points'):'bars'|'line'|'points'=>s??(l==='overlay'?'line':'bars');
/** A value as the tip and the Enter text give it (P12). */
export const valText=(x:number):string=>x===x?String(+x.toPrecision(3)):'no data';
/** Lowest and highest value in the window: of row `row` only when given, else of every row. */
export function signalRange(d:SignalData,v:ViewWindow,row?:number):[number,number]{
  const m=d.series??1,all=d.values,w=all.length/m,vals=row===undefined?all:rowOf(all,m,row),n=vals.length,s=v.width/(v.end-v.start),x0=(d.start-v.start)*s,sx=(d.end-d.start)*s/Math.max(w,1);let lo=Infinity,hi=-Infinity;
  for(let i=0;i<n;i++){const y=vals[i],x=x0+(i%w)*sx;if(y!==y||x+sx<0||x>=v.width)continue;if(y<lo)lo=y;if(y>hi)hi=y;}
  return [lo,hi];
}
const rgbs=new Map<string,[number,number,number]>();
/** RGB bytes of a color: hex through rgb(), else one 1 x 1 fillRect and getImageData on a scratch canvas, cached per string; `d` (hex) without a 2D context. */
export function rgbOf(col:string,d:string):[number,number,number]{
  const h=rgb(col);if(h)return h as [number,number,number];
  let r=rgbs.get(col);if(r)return r;
  const cv=typeof document==='undefined'?null:document.createElement('canvas'),g=cv?.getContext('2d',{willReadFrequently:true});
  if(g){g.fillStyle=col;g.fillRect(0,0,1,1);const b=g.getImageData(0,0,1,1).data;r=[b[0],b[1],b[2]];rgbs.set(col,r);return r;}
  return rgb(d) as [number,number,number];
}
type Style='bars'|'line'|'points';
const alpha=(c:string)=>c.length===7&&c[0]==='#'?c+'59':`color-mix(in srgb,${c} 35%,transparent)`;
/** The range of a row: `min` and `max` when set, else 0 or the lowest value in view up to 0 or the highest, so 0 is always in an automatic range; a range with no height gets 1 on top. */
function span(o:DrawOpts,lo:number,hi:number):[number,number]{
  const mn=o.min??Math.min(0,lo===Infinity?0:lo),top=o.max??Math.max(0,hi===-Infinity?0:hi);return [mn,o.max===undefined&&top<=mn?mn+1:top];
}
/** One row of values in a box: `top` plus `pt` is the y of `mx`, `ph` the height of the range. Returns whether a positive and a negative value drew. */
function drawRow(p:Painter,vals:Float32Array,d:SignalData,v:ViewWindow,w:number,mn:number,mx:number,top:number,pt:number,ph:number,col:string,neg:string,style:Style,fill:string,c:Colors,zero=true):[boolean,boolean]{
  const s=v.width/(v.end-v.start),x0=(d.start-v.start)*s,sx=(d.end-d.start)*s/Math.max(w,1),n=vals.length,sp=mx>mn?mx-mn:1;
  const yv=(y:number)=>top+pt+(mx-Math.min(Math.max(y,mn),mx))/sp*ph,z=yv(0);
  if(zero&&mn<0)p.line(0,z+0.5,v.width,z+0.5,c.line);
  let usePos=false,useNeg=false;
  const flush=(run:number[],y0:number,color:string)=>{if(run.length<2)return;if(style==='line')p.path(run,color,null,1,1.5);else p.path([run[0],y0,...run,run[run.length-2],y0],null,color===col?fill:color);};
  let run:number[]=[],sign=0;
  const end=()=>{if(run.length)flush(run,z,sign<0?neg:col);run=[];};
  for(let i=0;i<n;i++){
    const y=vals[i],xl=x0+i*sx,xr=xl+sx;
    if(y!==y||xr<0||xl>v.width||(y===0&&mn>=0&&style==='bars')){end();continue;}
    const sg=y<0?-1:1;if(sg<0)useNeg=true;else usePos=true;if(run.length&&sg!==sign)end();sign=sg;
    const yy=yv(y);
    if(style==='points'){p.rect(xl+sx/2-1,yy-1,2,2,sg<0?neg:col);continue;}
    if(style==='line')run.push(xl+sx/2,yy);else run.push(xl,yy,xr,yy);
  }
  end();
  return [usePos,useNeg];
}
const scaleText=([a,b]:[number,number])=>`${num(a)} to ${num(b)}`;
/** Bars, line or points of one value per pixel. One source draws as a single track; `d.series` above 1 draws a row per source as overlay or stacked bands (heatmap draws in Task 9). */
export function drawSignal(p:Painter,d:SignalData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const m=d.series??1;if(!d.values.length)return;
  if(m<2){
    const [lo,hi]=o.range?[o.range.min,o.range.max]:signalRange(d,v),[mn,mx]=span(o,lo,hi),pt=h>=40?18:2,col=o.color??c.signal.pos;
    const [a,b]=drawRow(p,d.values,d,v,d.values.length,mn,mx,0,pt,Math.max(h-pt-6,1),col,c.signal.neg,o.style??'bars',col,c);
    scaleLabel(p,mn,mx,c);
    if(a)r.legend.push('signal-pos');if(b)r.legend.push('signal-neg');return;
  }
  const lay=layoutOf(m,o.layout),each=scaleOf(lay,o.scale)==='each',w=d.values.length/m,rng=(k:number)=>{
    const g=each?o.ranges?.[k]:o.range,[lo,hi]=g?[g.min,g.max]:signalRange(d,v,each?k:undefined);return span(o,lo,hi);
  },colr=(k:number)=>o.series?.[k]?.color??c.series[k%8];
  if(lay==='overlay'){
    const style=styleOf('overlay',o.style),pt=h>=40?18:2,ph=Math.max(h-pt-6,1),rs=Array.from({length:m},(_,k)=>rng(k));
    if(!each&&rs[0][0]<0){const z=pt+rs[0][1]/(rs[0][1]-rs[0][0])*ph;p.line(0,z+0.5,v.width,z+0.5,c.line);}
    for(let k=0;k<m;k++){const col=colr(k);drawRow(p,rowOf(d.values,m,k),d,v,w,rs[k][0],rs[k][1],0,pt,ph,col,col,style,alpha(col),c,each);}
    if(each)plate(p,'scaled per source',0,0,c);else scaleLabel(p,rs[0][0],rs[0][1],c);
    return;
  }
  if(lay==='heatmap'){
    const W=Math.ceil(v.width),sc=v.width/(v.end-v.start),x0=(d.start-v.start)*sc,sx=(d.end-d.start)*sc/Math.max(w,1),rgba=new Uint8ClampedArray(W*m*4),P=rgbOf(c.signal.pos,LIGHT.signal.pos),N=rgbOf(c.signal.neg,LIGHT.signal.neg);
    for(let k=0;k<m;k++){
      const row=rowOf(d.values,m,k),[mn,mx]=rng(k);
      for(let i=0;i<W;i++){
        const b=Math.floor((i+0.5-x0)/sx);if(b<0||b>=w)continue;
        const y=row[b];if(y!==y)continue;
        const u=Math.min(Math.max(y,mn),mx),t=u>0?u/mx:u<0?u/mn:0,q=Math.ceil(t*32);if(!q)continue;
        const col=u<0?N:P,j=(k*W+i)*4;rgba[j]=col[0];rgba[j+1]=col[1];rgba[j+2]=col[2];rgba[j+3]=Math.round(q*255/32);
      }
    }
    p.pixels(0,0,W,h,W,m,rgba);plate(p,each?'scaled per source':scaleText(rng(0)),0,0,c);
    return;
  }
  if(lay!=='stacked')return;
  const style=styleOf('stacked',o.style);
  for(let k=0;k<m;k++){
    const y0=Math.floor(k*h/m),y1=Math.floor((k+1)*h/m),bh=y1-y0,top=y0+(bh>=28?c.textXs+3:2),[mn,mx]=rng(k),col=colr(k);
    drawRow(p,rowOf(d.values,m,k),d,v,w,mn,mx,top,1,Math.max(y1-top-3,1),col,col,style,col,c);
    p.rect(0,y1-1,v.width,1,c.line);
    const nm=o.series?.[k]?.name??'';
    if(bh>=28)plate(p,`${nm}  ${num(mn)} to ${num(mx)}`,0,y0,c);else if(bh>=16)plate(p,nm,0,y0,c);
  }
}
/** The most lines a readout returns (the limit of the spec's Limits table). */
export const TIP_MAX=12;
/** `<name> <value>` of every source at bin i, in config order: valText, or `not loaded` for a failed source. */
export function lineTexts(d:SignalData,o:DrawOpts,i:number):string[]{
  const m=d.series??1,w=d.values.length/m;
  return Array.from({length:m},(_,k)=>{const s=o.series?.[k];return `${s?.name??''} ${s?.bad?'not loaded':valText(i>=0&&i<w?d.values[k*w+i]:NaN)}`;});
}
/** The lines of `readout` for signal data of 2 or more series: one per source up to `TIP_MAX`, else the row under y. `readout` calls it, so `painter.ts` imports it as it imports `drawSignal`. Same contract as `readout` in `painter.ts`: `x` from the column's left edge and `y` from the track body's top before scroll, in CSS px; `d` and `o` are `Cell.last` and `Cell.drawn`; synchronous, no fetch, no record scan; at most `TIP_MAX` lines; `color` resolved. */
export function readSignal(d:SignalData,v:ViewWindow,h:number,o:DrawOpts,x:number,y:number):ReadLine[]{
  const m=d.series??1,w=d.values.length/m,s=v.width/(v.end-v.start),x0=(d.start-v.start)*s,sx=(d.end-d.start)*s/Math.max(w,1),i=Math.floor((x-x0)/sx),t=lineTexts(d,o,i);
  if(m<=TIP_MAX)return t.map((text,k)=>({text,color:o.series?.[k]?.color}));
  const k=Math.max(0,Math.min(m-1,Math.floor(y*m/h)));return [{text:t[k],color:o.series?.[k]?.color}];
}
