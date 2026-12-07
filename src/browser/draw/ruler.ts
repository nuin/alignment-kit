import type {Colors} from '../colors';
import type {Painter,ViewWindow} from '../painter';
import {ticks,tickLabel,tickStep} from '../../synteny/axis';
import {band,bands,rrect,type Band} from './util';
/** The overview (top `h`-24 px) and the ruler (bottom 24 px). `h` is 44. Without `contigLength` the overview is left out. `selected` is a feature extent as 0-based positions. `tag` is the text of the center tag the view lays over the middle of the ruler; a tick label under it is left out. `highlights` are the highlighted regions of the contig: each draws first, as a mark on the overview and as a band on the ruler, and a tick label over a band is ink. */
export function drawRuler(p:Painter,v:ViewWindow,h:number,c:Colors,o?:{contigLength:number;selected?:[number,number];tag?:string;highlights?:Band[]}):void{
  const W=v.width,oy=h-24,sp=v.end-v.start,x=(q:number)=>(q-v.start)/sp*W;if(!(sp>0)||!(W>0))return;
  for(const b of o?.highlights??[]){
    if(o!.contigLength>0){const L=o!.contigLength,X=(q:number)=>Math.max(0,Math.min(q,L))/L*(W-16)+8,a=X(b.start);band(p,a,2,Math.max(X(b.end)-a,2),13,b,c);}
    bands(p,v,oy,24,[b],c);
  }
  if(o&&o.contigLength>0){
    const X=(q:number)=>q/o.contigLength*(W-16)+8,xa=X(v.start),w=Math.max(X(v.end)-xa,7),l=Math.max(Math.min(xa-(w===7?3.5:0),W-w-1),1),r=l+w;
    p.path([l,13.5,0,oy,W,oy,r,13.5],null,c.accentSoft);
    p.path([l,13.5,0.5,oy],c.selection,null,0.45,1);p.path([r,13.5,W-0.5,oy],c.selection,null,0.45,1);
    p.rect(8,6,W-16,5,c.lineStrong);p.path(rrect(l,3.5,w,10,2),c.selection,c.bg,1,1.5);p.rect(l+1.5,6,Math.max(w-3,0),5,c.selection,0.35);
  }
  const t=ticks(v.start,v.end,Math.max(2,Math.floor(W/124))),st=tickStep(t),mn=st/(String(st)[0]==='2'?4:5),font=`${c.textXs}px ${c.font}`,hx=(o?.highlights??[]).filter(b=>b.end>v.start&&b.start<v.end).map(b=>[x(b.start),Math.max(x(b.end),x(b.start)+1)]),gap=o?.tag?p.measure(o.tag,font)/2+10:undefined;
  if(t.length>1&&mn>0)for(let q=Math.ceil(v.start/mn)*mn,z=0;q<=v.end&&z<400;q+=mn,z++){const X=Math.round(x(q))+0.5;p.line(X,oy+20,X,oy+24,c.lineStrong);}
  for(const q of t){
    const X=Math.round(x(q))+0.5,s=tickLabel(q,st);p.line(X,oy+9,X,oy+24,c.controlLine);
    const tw=p.measure(s,font);
    if(X<W-58&&(gap===undefined||X+5>W/2+gap||X+5+tw<W/2-gap))p.text(s,X+5,oy+17,{fill:hx.some(([a,z])=>X+5<z&&X+5+tw>a)?c.ink:c.muted,font});
  }
  if(o?.selected){const a=x(o.selected[0]);p.rect(a,oy,Math.max(x(o.selected[1])-a,2),2,c.selection);}
}
