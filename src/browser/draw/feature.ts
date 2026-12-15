import type {Colors} from '../colors';
import type {FeatureData} from '../data/types';
import {featureKey} from '../data/features';
import type {BedRecord} from '../../formats/bed';
import type {Feature} from '../../formats/gff';
import type {Drawn,DrawOpts,Painter,ViewWindow} from '../painter';
import {ring} from './util';
type Seg=[number,number];
interface Parts{cds:Seg[];utr:Seg[];exon:Seg[]}
function gather(f:Feature,o:Parts,depth=0){
  const t=f.type;
  if(t==='CDS')o.cds.push(...f.parts);else if(/UTR/i.test(t))o.utr.push(...f.parts);else if(t==='exon')o.exon.push(...f.parts);
  if(depth<64)for(const k of f.children)gather(k,o,depth+1);
}
/** Blocks of one feature as [start,end,tall] with `tall` for coding parts. A feature without exons or CDS is one coding block. */
function blocks(f:Feature|BedRecord):[number,number,boolean][]{
  const o:[number,number,boolean][]=[];
  if('id' in f){
    const g:Parts={cds:[],utr:[],exon:[]};gather(f,g);
    if(!g.cds.length&&!g.utr.length&&!g.exon.length)return [[f.start,f.end,true]];
    for(const [s,e] of g.utr)o.push([s,e,false]);
    for(const [s,e] of g.exon)o.push([s,e,!g.cds.length]);
    for(const [s,e] of g.cds)o.push([s,e,true]);
    return o;
  }
  const th=f.thick;
  for(const [s,e] of f.blocks??[[f.start,f.end]]){
    if(!th){o.push([s,e,true]);continue;}
    const a=Math.max(s,th[0]),b=Math.min(e,th[1]);
    if(b<=a){o.push([s,e,false]);continue;}
    if(a>s)o.push([s,a,false]);o.push([a,b,true]);if(b<e)o.push([b,e,false]);
  }
  return o;
}
interface V{f:Feature|BedRecord;row:number;a:number;b:number;yc:number;key:string}
/** Density bars, or one row per feature: intron line, strand chevrons, 11 px coding blocks, 5 px UTR blocks and labels. */
export function drawFeatures(p:Painter,d:FeatureData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const W=v.width,s=W/(v.end-v.start),x=(q:number)=>(q-v.start)*s,cx=(q:number)=>Math.min(Math.max(x(q),0),W),gene=o.color??c.gene,cds=o.color??c.cds;
  if(d.mode==='density'||(!d.features.length&&d.density)){
    const dn=d.density,n=dn?.length??0;if(!dn||!n)return;let mx=o.featureMax??0;if(!mx)for(let i=0;i<n;i++)if(dn[i]>mx)mx=dn[i];if(!(mx>0))return;
    const by=h-6,bw=(d.end-d.start)*s/n,x0=x(d.start),pts=[x0,by],top:number[]=[];
    for(let i=0;i<n;i++){const yy=by-dn[i]/mx*(h-16),xl=x0+i*bw;pts.push(xl,yy,xl+bw,yy);top.push(xl,yy,xl+bw,yy);}
    pts.push(x0+n*bw,by);p.path(pts,null,gene,0.34);p.path(top,gene,null,1,1.5);p.line(0,by+0.5,W,by+0.5,c.line);r.legend.push('density');return;
  }
  const y0=Math.min(24,h/2),last=Math.max(0,Math.floor((h-9-y0)/18)),vis:V[]=[],rows=d.rows;let total=0;
  d.features.forEach((f,i)=>{
    const row=rows[i]??0,a=x(f.start),b=x(f.end);if(row+1>total)total=row+1;
    if(b<0||a>W||(row>last))return;
    vis.push({f,row,a,b,yc:y0+row*18,key:featureKey(f)});
  });
  r.hidden=Math.max(0,total-(last+1));
  let coding=false,utr=false;
  for(const q of vis){
    const {f,a,b,yc}=q,ca=cx(f.start),cb=cx(f.end);
    if(o.selected===q.key)ring(p,ca-4,yc-9,cb-ca+8,18,c);
    p.line(ca,yc+0.5,cb,yc+0.5,gene);
    if(f.strand){
      const dx=f.strand<0?3:-3;let X=a+18;if(X<0)X+=Math.ceil(-X/36)*36;
      for(;X<b-8&&X<W+3;X+=36)p.path([X+dx,yc-3,X,yc,X+dx,yc+3],gene,null,1,1);
    }
    const bl=blocks(f);
    for(const t of [false,true])for(const [s0,e0,tall] of bl){
      if(tall!==t||x(e0)<0||x(s0)>W)continue;
      const hh=tall?11:5,w=Math.max(x(e0)-x(s0),1.5);
      p.rect(x(s0),yc-hh/2+0.5,w,hh,tall?cds:(o.color??c.utr),tall||!o.color?undefined:0.6);if(tall)coding=true;else utr=true;
    }
    r.hits.push({x:Math.min(a,b-6),y:yc-9,w:Math.max(b-a,6),h:18,key:q.key});
  }
  if(coding)r.legend.push('cds');if(utr)r.legend.push('utr');
  if(vis.length>400)return;
  const font=`${c.textXs}px ${c.font}`,byRow=new Map<number,V[]>(),put=new Map<number,[number,number][]>(),clash=(q:V,l:number,rr:number)=>byRow.get(q.row)!.every(g=>g===q||cx(g.f.end)<l-4||cx(g.f.start)>rr+4)&&(put.get(q.row)??[]).every(([pl,pr])=>pr<l-4||pl>rr+4);
  for(const q of vis){let a=byRow.get(q.row);if(!a)byRow.set(q.row,a=[]);a.push(q);}
  for(const q of [...vis].sort((m,n)=>+(o.selected===n.key)-+(o.selected===m.key)||m.row-n.row||m.f.start-n.f.start)){
    const nm=('id' in q.f?q.f.name||q.f.id:q.f.name)??'';if(!nm)continue;
    const sel=o.selected===q.key,pad=sel?10:6,lw=p.measure(nm,font),ca=cx(q.f.start),cb=cx(q.f.end),yy=q.yc+4,mark=(l:number,rr:number)=>{let a=put.get(q.row);if(!a)put.set(q.row,a=[]);a.push([l,rr]);};
    if(ca-pad-lw>=0&&clash(q,ca-pad-lw,ca-pad)){p.text(nm,ca-pad,yy,{fill:c.ink,font,align:'right'});mark(ca-pad-lw,ca-pad);}
    else if(cb+pad+lw<=W&&clash(q,cb+pad,cb+pad+lw)){p.text(nm,cb+pad,yy,{fill:c.ink,font});mark(cb+pad,cb+pad+lw);}
    else if(sel)p.text(nm,ca+4,q.yc-12,{fill:c.ink,font});
  }
}
