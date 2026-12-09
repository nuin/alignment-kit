import type {Colors} from '../colors';
import type {Cyto} from '../cytobands';
import type {Painter,ViewWindow} from '../painter';
import {ticks,tickLabel,tickStep} from '../../synteny/axis';
import {band,bands,rrect,type Band} from './util';
/** The merge rank of each stain of `STAINS`: the shades by darkness, `gvar` with `gpos50`. `stalk` (8) and `acen` (9) merge only with their own stain. */
const RANK=[0,1,2,3,4,5,6,9,3,8],ALPHA=[0,.25,.33,.5,.66,.75,1];
/** The ideogram of a contig of `L` bp: the body from x 8 to `W`-8 and y 5 to 12, in 2 arms when a `p` `acen` row has an `acen` row after it. Bands merge into a run until it is 1 px wide, and the run takes its darkest stain. A stain change to or from `acen` or `stalk`, and a gap of 1 px, end a run. */
function ideo(p:Painter,cy:Cyto,L:number,W:number,c:Colors):void{
  const X=(q:number)=>Math.min(q,L)/L*(W-16)+8,n=cy.start.length,T=cy.stain,K=(t:number)=>RANK[t]>7?t:0;let ce=-2,a=0,e=0,s=-1,z=8;
  for(let i=0;i+1<n;i++)if(T[i]===7&&T[i+1]===7&&cy.name[i][0]==='p')ce=i;
  const m=ce<0?8:X(cy.end[ce]),out=()=>{if(s>0)p.rect(a,s>8?7:5,e-a,s>8?3:7,s>7?c.bandVar:s>6?c.bandAcen:c.band,ALPHA[s]);s=-1;};
  for(const [l,r] of ce<0?[[8,W-8]]:[[8,m],[m,W-8]])p.path(rrect(l,5,r-l,7,3.5),c.lineStrong,c.bg,1,1);
  for(let i=0;i<n;i++){
    const t=T[i],x0=Math.max(X(cy.start[i]),z),x1=X(cy.end[i]);
    if(i===ce||i===ce+1){out();z=Math.max(z,x1);p.path(i===ce?[x0,5,m,8.5,x0,12]:[m,8.5,z,5,z,12],null,c.bandAcen);continue;}
    if(!(x1>x0))continue;
    if(s>=0&&(K(t)!==K(s)||x0-e>=1))out();
    if(s<0){a=x0;s=t;}else if(RANK[t]>RANK[s])s=t;
    e=z=x1;if(e-a>=1)out();
  }
  out();
}
/** The overview (top `h`-24 px) and the ruler (bottom 24 px). `h` is 44. Without `contigLength` the overview is left out. `selected` is a feature extent as 0-based positions. `tag` is the text of the center tag the view lays over the middle of the ruler; a tick label under it is left out. `highlights` are the highlighted regions of the contig: each draws first, as a mark on the overview and as a band on the ruler, and a tick label over a band is ink. With `cyto`, the bands of the contig, the ideogram replaces the contig bar and draws before the highlights, and the lens is its outline with no fill. */
export function drawRuler(p:Painter,v:ViewWindow,h:number,c:Colors,o?:{contigLength:number;selected?:[number,number];tag?:string;highlights?:Band[];cyto?:Cyto}):void{
  const W=v.width,oy=h-24,sp=v.end-v.start,x=(q:number)=>(q-v.start)/sp*W;if(!(sp>0)||!(W>0))return;
  const cy=o&&o.contigLength>0?o.cyto:undefined;if(cy)ideo(p,cy,o!.contigLength,W,c);
  for(const b of o?.highlights??[]){
    if(o!.contigLength>0){const L=o!.contigLength,X=(q:number)=>Math.max(0,Math.min(q,L))/L*(W-16)+8,a=X(b.start);band(p,a,2,Math.max(X(b.end)-a,2),13,b,c);}
    bands(p,v,oy,24,[b],c);
  }
  if(o&&o.contigLength>0){
    const X=(q:number)=>q/o.contigLength*(W-16)+8,xa=X(v.start),w=Math.max(X(v.end)-xa,7),l=Math.max(Math.min(xa-(w===7?3.5:0),W-w-1),1),r=l+w;
    p.path([l,13.5,0,oy,W,oy,r,13.5],null,c.accentSoft);
    p.path([l,13.5,0.5,oy],c.selection,null,0.45,1);p.path([r,13.5,W-0.5,oy],c.selection,null,0.45,1);
    // Over an ideogram the lens is its outline only, closed by hand: a path with no fill stays open.
    if(cy){const z=rrect(l,3.5,w,10,2);p.path([...z,z[0],z[1]],c.selection,null,1,1.5);}
    else{p.rect(8,6,W-16,5,c.lineStrong);p.path(rrect(l,3.5,w,10,2),c.selection,c.bg,1,1.5);p.rect(l+1.5,6,Math.max(w-3,0),5,c.selection,0.35);}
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
