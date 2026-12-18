import type {Colors} from '../colors';
import type {SignalData} from '../data/types';
import type {Drawn,DrawOpts,Painter,ViewWindow} from '../painter';
import {scaleLabel} from './util';
import type {SignalLayout} from '../types';
export const OVERLAY_MAX=4,STACK_MAX=12;
export const layoutOf=(n:number,l?:SignalLayout):SignalLayout=>n>STACK_MAX?'heatmap':l??(n<=OVERLAY_MAX?'overlay':'stacked');
export const scaleOf=(l:SignalLayout,s?:'shared'|'each'):'shared'|'each'=>s??(l==='stacked'?'each':'shared');
/** The lowest and highest value of `d` in the window, `[Infinity,-Infinity]` with none. */
export function signalRange(d:SignalData,v:ViewWindow):[number,number]{
  const n=d.values.length,s=v.width/(v.end-v.start),x0=(d.start-v.start)*s,sx=(d.end-d.start)*s/Math.max(n,1);let lo=Infinity,hi=-Infinity;
  for(let i=0;i<n;i++){const y=d.values[i],x=x0+i*sx;if(y!==y||x+sx<0||x>=v.width)continue;if(y<lo)lo=y;if(y>hi)hi=y;}
  return [lo,hi];
}
/** Bars, line or points of one value per pixel. The range is `min` and `max` when set, else 0 or the lowest value in view up to 0 or the highest, so 0 is always in an automatic range; a range with no height gets 1 on top. */
export function drawSignal(p:Painter,d:SignalData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const n=d.values.length,s=v.width/(v.end-v.start),x0=(d.start-v.start)*s,sx=(d.end-d.start)*s/Math.max(n,1),vals=d.values;if(!n)return;
  const [lo,hi]=o.range?[o.range.min,o.range.max]:signalRange(d,v);
  const mn=o.min??Math.min(0,lo===Infinity?0:lo),top=o.max??Math.max(0,hi===-Infinity?0:hi),mx=o.max===undefined&&top<=mn?mn+1:top,pt=h>=40?18:2,ph=Math.max(h-pt-6,1),span=mx>mn?mx-mn:1;
  const yv=(y:number)=>pt+(mx-Math.min(Math.max(y,mn),mx))/span*ph,z=yv(0),pos=c.signal.pos,neg=c.signal.neg,col=o.color??pos,style=o.style??'bars';
  if(mn<0)p.line(0,z+0.5,v.width,z+0.5,c.line);
  let usePos=false,useNeg=false;
  const flush=(run:number[],y0:number,color:string)=>{if(run.length<2)return;if(style==='line')p.path(run,color,null,1,1.5);else p.path([run[0],y0,...run,run[run.length-2],y0],null,color);};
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
  scaleLabel(p,mn,mx,c);
  if(usePos)r.legend.push('signal-pos');if(useNeg)r.legend.push('signal-neg');
}
