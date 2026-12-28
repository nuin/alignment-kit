import type {Colors} from '../colors';
import type {VariantData} from '../data/types';
import type {VcfRecord,VariantClass} from '../../formats/vcf';
import type {Drawn,DrawOpts,LegendKey,Painter,ViewWindow} from '../painter';
import {variantRows} from '../data/arcs';
import {peKey} from '../host-util';
import {drawArcs} from './arcs';
import {drawMatrix} from './genotypes';
import {ring} from './util';
/** The key of a variant in `Hit` and `DrawOpts.selected`. */
export const variantKey=(r:VcfRecord):string=>`${r.contig}:${r.pos}:${r.ref}:${r.alt.join(',')}${peKey(r)}`;
const len=(n:number)=>n<1e3?`${n} bp`:n<1e6?`${+(n/1e3).toFixed(1)} kb`:`${+(n/1e6).toFixed(2)} Mb`;
/** One 14 px glyph per class. `X` is the center of a snv, mnv or insertion and the left edge of a deletion, sv or bnd; `w` is the width of a deletion or sv. */
export function variantGlyph(p:Painter,k:LegendKey,X:number,y:number,w:number,c:Colors):void{
  const col=c.variant[k as VariantClass];
  if(k==='snv')p.rect(X-1.5,y-7,3,14,col);
  else if(k==='mnv'){p.rect(X-3.5,y-7,3,14,col);p.rect(X+0.5,y-7,3,14,col);}
  else if(k==='ins'){p.path([X-5,y-7,X+5,y-7,X,y-1],null,col);p.rect(X-0.75,y-2,1.5,9,col);}
  else if(k==='del'){p.rect(X,y+3,w,3,col);p.rect(X,y-5,2.5,8,col);p.rect(X+w-2.5,y-5,2.5,8,col);}
  else if(k==='sv'){p.rect(X,y-5,w,10,col,0.2);p.path([X+0.75,y-4.25,X+w-0.75,y-4.25,X+w-0.75,y+4.25,X+0.75,y+4.25,X+0.75,y-4.25],col,null,1,1.5);}
  else if(k==='bnd')p.path([X,y+7,X,y-7,X+7,y-7,X+4,y-3.5,X+7,y,X,y],col,null,1,2);
}
/** Glyphs by class, or density bars in the SNV color. Colors mark the class only, whatever FILTER and INFO hold. */
export function drawVariants(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const s=v.width/(v.end-v.start),x=(q:number)=>(q-v.start)*s;
  if(d.density&&(o.mode==='density'||!d.records.length)){
    const n=d.density.length,bw=(d.end-d.start)*s/Math.max(n,1),by=h-6,mx=o.densityMax??Math.max(0,...d.density);
    if(n&&mx>0){const pts=[x(d.start),by];for(let i=0;i<n;i++){const yy=by-d.density[i]/mx*(h-16),xl=x(d.start)+i*bw;pts.push(xl,yy,xl+bw,yy);}pts.push(x(d.end),by);p.path(pts,null,o.color??c.variant.snv);p.line(0,by+0.5,v.width,by+0.5,c.line);r.legend.push('snv');}
    return;
  }
  if(o.band)drawArcs(p,d,v,h,o,c,r);
  const y=variantRows(h,!!o.band,!!o.gtv).mark,seen=new Set<string>();
  for(const q of d.records){
    const xs=x(q.start),xe=x(q.end),cx=(xs+xe)/2;if(xe<-8||xs>v.width+8)continue;
    const k=q.cls,key=variantKey(q),pt=k==='snv'||k==='mnv'||k==='ins';let bx=xs,bw=Math.max(xe-xs,1);
    if(o.selected===key)ring(p,pt?cx-8:xs-4,y-10,pt?16:Math.max(xe-xs,11)+8,20,c);
    if((k==='snv'||k==='mnv')&&xe-xs>3.5)p.rect(xs+0.5,y-7,xe-xs-1,14,c.variant[k]);
    else if(pt){variantGlyph(p,k,cx,y,0,c);bx=cx-5;bw=10;}
    else if(k==='del'){bw=Math.max(xe-xs,11);variantGlyph(p,k,xs,y,bw,c);}
    else if(k==='sv'){bw=Math.max(xe-xs,6);variantGlyph(p,k,xs,y,bw,c);if(bw>=70){const t=`${q.info.SVTYPE===true||q.info.SVTYPE===undefined?'SV':q.info.SVTYPE} ${len(Math.abs(+(q.info.SVLEN as string))||q.end-q.start)}`;p.text(t,xs+bw/2,y+4,{fill:c.ink,font:`${Math.min(c.textXs,11)}px ${c.font}`,align:'center'});}}
    else{variantGlyph(p,k,xs,y,0,c);bw=7;}
    seen.add(k);r.hits.push({x:bx,y:y-7,w:Math.max(bw,6),h:14,key});
  }
  for(const k of ['snv','mnv','ins','del','sv','bnd'] as const)if(seen.has(k))r.legend.push(k);
  if(o.gtv&&d.gt)drawMatrix(p,d,v,h,o,c,r);
}
