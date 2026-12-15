import type {Colors} from '../colors';
import type {Cyto} from '../cytobands';
import type {Painter,ViewWindow} from '../painter';
import {ticks,tickLabel,tickStep} from '../../synteny/axis';
import {band,bands,rrect,type Band} from './util';
/** The rank of each stain of `STAINS` when a run picks its stain: the shades by darkness, `gvar` and `stalk` with `gpos50`, `acen` with `gpos100`. */
const RANK=[0,1,2,3,4,5,6,6,3,3],ALPHA=[0,.25,.33,.5,.66,.75,1];
/** One drawing operation of the ideogram. It holds a stain index, never a color: `a` an arm (its outline points), `r` a rect (x, y, w, h, stain), `t` an acen triangle (points, stain), `w` a corner wedge (points). */
export type Op=['a',number[]]|['r',number,number,number,number,number]|['t',number[],number]|['w',number[]];
const CACHE=new WeakMap<Cyto,Map<string,Op[]>>();
/**
 * The operations of the ideogram of a contig of `L` bp at width `W`: the body from x 8 to `W`-8 and y 5 to 12, in 2 arms when a `p` `acen` row has an `acen` row after it; the 2 rows draw as triangles when each is 1 px wide or more.
 *
 * A band of 1 px or more draws in its own stain. Bands under 1 px, less than 1 px apart, merge into a run until it is 1 px wide. The run takes the darkest stain of its bands, the first of a tie, and draws as a plain rect. A run still under 1 px before a wide band, a gap or the end draws 1 px wide, to the end of the body at most, and the band after it starts where the run ends; what is left of that band under 1 px starts the next run. So each rect starts at or after the end of the one before and all but the last are 1 px wide or more: at most `W`-15 rects.
 *
 * A rect within 3.5 px of the round end of an arm squares it: the 2 corners of that end get a wedge that follows the arc. The 2 inner ends of the arms get wedges only when the acen rows draw as rects. The result is cached per `cy`, `L` and `W`, 16 keys at most, the oldest first out.
 */
export function runs(cy:Cyto,L:number,W:number):Op[]{
  const k=`${L} ${W}`,K=CACHE.get(cy)??CACHE.set(cy,new Map()).get(cy)!,h=K.get(k);if(h)return h;
  const X=(q:number)=>Math.min(q,L)/L*(W-16)+8,n=cy.start.length,T=cy.stain,wd=(i:number)=>X(cy.end[i])-X(cy.start[i])>=1,o:Op[]=[];let ce=-2,a=0,e=0,s=-1,z=8;
  for(let i=0;i+1<n;i++)if(T[i]===7&&T[i+1]===7&&cy.name[i][0]==='p')ce=i;
  const m=ce<0?8:X(cy.end[ce]),tri=ce>=0&&wd(ce)&&wd(ce+1),out=()=>{if(s>0){if(e-a<1)e=Math.min(a+1,W-8);o.push(['r',a,5,e-a,7,s]);z=Math.max(z,e);}s=-1;};
  const arms=(ce<0?[[8,W-8]]:[[8,m],[m,W-8]]);
  for(const [l,r] of arms)o.push(['a',rrect(l,5,r-l,7,3.5)]);
  for(let i=0;i<n;i++){
    const t=T[i],x1=X(cy.end[i]),P=tri&&(i===ce||i===ce+1);let x0=Math.max(X(cy.start[i]),z);
    if(!P&&!(x1>x0))continue;
    // An open run ends before a triangle, a gap and a wide band; a wide band of the run's stain takes the run in.
    if(s>=0&&(P||x0-e>=1||x1-x0>=1)){if(!P&&s===t&&t<9&&x0-e<1){x0=a;s=-1;}else{out();x0=Math.max(x0,z);}}
    if(P){z=Math.max(z,x1);o.push(['t',i===ce?[x0,5,m,8.5,x0,12]:[m,8.5,z,5,z,12],7]);}
    else if(x1-x0>=1){z=x1;if(t)o.push(['r',x0,t>8?7:5,x1-x0,t>8?3:7,t]);}
    else if(x1>x0){if(s<0){a=x0;s=t;}else if(RANK[t]>RANK[s])s=t;e=z=x1;if(e-a>=1)out();}
  }
  out();
  // An end whose corner a rect reaches is squared: the corners outside the arc repaint in the row color, then the outlines draw again.
  const rs=o.filter((q):q is Extract<Op,{0:'r'}>=>q[0]==='r'),seen=new Set<string>(),ends:[number,number][]=[];
  arms.forEach(([l,r],j)=>{if(j===0||(!tri&&r>l))ends.push([l,1]);if(j===arms.length-1||(!tri&&r>l))ends.push([r,-1]);});
  for(const [x,u] of ends)if(!seen.has(x+' '+u)&&rs.some(q=>u>0?q[1]<x+3.5&&q[1]+q[3]>x:q[1]<x&&q[1]+q[3]>x-3.5)){
    seen.add(x+' '+u);
    for(const [y,v] of [[5,1],[12,-1]]){const w=[x,y],cx=x+3.5*u,cy=y+3.5*v;for(let i=0;i<=6;i++){const g=i*Math.PI/12;w.push(cx-3.5*u*Math.sin(g),cy-3.5*v*Math.cos(g));}o.push(['w',w]);}
  }
  if(K.size>=16)K.delete(K.keys().next().value!);K.set(k,o);return o;
}
function ideo(p:Painter,cy:Cyto,L:number,W:number,c:Colors):void{
  const o=runs(cy,L,W),col=(t:number)=>t>7?c.bandVar:t>6?c.bandAcen:c.band;
  for(const q of o)if(q[0]==='a')p.path(q[1],null,c.bg);else if(q[0]==='r')p.rect(q[1],q[2],q[3],q[4],col(q[5]),ALPHA[q[5]]);else if(q[0]==='t')p.path(q[1],null,col(q[2]));else p.path(q[1],null,c.panel);
  for(const q of o)if(q[0]==='a')p.path(q[1],c.lineStrong,null,1,1);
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
