import {normContig} from '../../formats/tabix-file';
import type {Colors} from '../colors';
import {ARC_MAX,endsOf,joinText,variantRows,type ArcClass,type End,type Ends} from '../data/arcs';
import type {VariantData} from '../data/types';
import type {Drawn,DrawOpts,Hit,Painter,ReadLine,ViewWindow} from '../painter';
import {variantKey} from './variant';
const ORDER:ArcClass[]=['del','dup','inv','bnd'];
interface Cand{e:Ends;i:number;d:number;a:number;b?:number;ia:boolean;sd:1|-1;fa:End}
const num=(n:number)=>String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g,',');
/** The arcs of one column: candidates by `endsOf`, one per key, at most ARC_MAX longest first, drawn widest first in the band of `variantRows(h,true)`. Sets `r.arcs`; a stub with a mate label for an end whose far end is out of reach, CI bars, and the arc and stub hits, pushed before the glyphs push theirs. */
export function drawArcs(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const band=variantRows(h,true).band;if(!band)return;
  const on=o.arcs==='on',cn=normContig(v.contig),s=v.width/(v.end-v.start),seen=new Set<string>(),cs:Cand[]=[];
  const xe=(at:number)=>(Math.max(0,v.len===undefined?at:Math.min(at,v.len))-v.start)*s,x=(e:End)=>xe(e.at),here=(e:End)=>normContig(e.contig)===cn,inv=(e:End)=>here(e)&&v.start<=e.at&&e.at<=v.end;
  d.records.forEach((q,i)=>{
    const e=endsOf(q);if(!e||(!on&&e.c!=='bnd')||seen.has(e.key))return;
    const ia=inv(e.a),ib=!!e.b&&inv(e.b);if(!ia&&!ib)return;seen.add(e.key);
    const xa=x(e.a),xb=e.b&&here(e.b)?x(e.b):undefined,far=ia?xb:xa,fo=ia?e.a:e.b!,mine=ia?e.b:e.a;
    if(e.b&&xb!==undefined&&here(e.a)&&far!==undefined&&far>=-v.width&&far<=2*v.width)cs.push({e,i,d:Math.abs(xb-xa),a:Math.min(xa,xb),b:Math.max(xa,xb),ia,sd:1,fa:fo});
    else{
      const sd:1|-1=e.open?(e.open==='right'?1:-1):mine&&here(mine)?(mine.at<fo.at?-1:1):ia&&q.mate?.lead===false?-1:1;
      cs.push({e,i,d:Infinity,a:ia?xa:xb!,ia,sd,fa:fo});
    }
  });
  cs.sort((m,n)=>n.d-m.d);
  const use=cs.slice(0,ARC_MAX),sel=o.selected===undefined?undefined:d.records.find(q=>variantKey(q)===o.selected),sk=sel&&endsOf(sel)?.key,got=new Set<ArcClass>(),spans:[number,number][]=[],font=`${Math.min(c.textXs,11)}px ${c.font}`,sh=Math.min(16,band-6);
  const bar=(a:number,b:number,col:string)=>p.rect(a,band-1,Math.max(b-a,1),2,col);
  for(const m of use){
    got.add(m.e.c);const q=d.records[m.i],col=c.variant[m.e.c==='dup'?'ins':m.e.c==='inv'?'sv':m.e.c],w=m.e.key===sk?3:1.5,dash=q.sv?.imprecise?[4,3]:undefined,hit=(bx:number,by:number,bw:number,bh:number)=>r.hits.push({x:bx,y:by,w:bw,h:bh,key:variantKey(q),i:m.i});
    const mb=m.b;
    if(mb!==undefined){
      const ah=Math.min(band-6,6+0.35*(mb-m.a)),cx=(m.a+mb)/2;
      p.curve(m.a,band,cx,band-2*ah,mb,band,col,w,dash);
      if(mb-m.a<16)hit(m.a-4,band-ah-4,mb-m.a+8,ah+6);
      else{const pt=(t:number)=>[(1-t)*(1-t)*m.a+2*t*(1-t)*cx+t*t*mb,band-2*ah*2*t*(1-t)];for(let k=0;k<8;k++){const [x0,y0]=pt(k/8),[x1,y1]=pt((k+1)/8);hit(Math.min(x0,x1)-3,Math.min(y0,y1)-3,Math.abs(x1-x0)+6,Math.abs(y1-y0)+6);}}
      if(q.sv?.ci&&m.ia)bar(xe(m.e.a.at+q.sv.ci[0]),xe(m.e.a.at+q.sv.ci[1]),col);
      if(q.sv?.ce&&m.e.c!=='bnd'&&m.e.b)bar(xe(m.e.b.at+q.sv.ce[0]),xe(m.e.b.at+q.sv.ce[1]),col);
      continue;
    }
    const xf=m.a,sd=m.sd;p.curve(xf,band,xf+5*sd,band-sh,xf+14*sd,band-sh,col,w,dash);
    hit(sd>0?xf:xf-14,band-sh-2,14,sh+4);
    if(q.sv?.ci&&m.ia)bar(xe(m.e.a.at+q.sv.ci[0]),xe(m.e.a.at+q.sv.ci[1]),col);
    const mt=m.e.b&&(m.ia?(q.mate??{contig:m.e.b.contig,pos:m.e.b.at}):{contig:m.e.a.contig,pos:m.e.a.at});
    if(mt){
      const t=`${mt.contig}:${num(mt.pos)}`,lx=xf+17*sd,tw=p.measure(t,font),sp:[number,number]=sd>0?[lx,lx+tw]:[lx-tw,lx];
      if(!spans.some(z=>sp[0]<z[1]&&z[0]<sp[1])){spans.push(sp);p.text(t,lx,band-sh,{fill:c.muted,font,align:sd>0?'left':'right'});}
    }
  }
  r.arcs={cls:ORDER.filter(k=>got.has(k)),drawn:use.length,omitted:cs.length-use.length};
}
/** The tip lines of the arc whose hit box `b` lies under the pointer: at most 4, in the arc color. [] when `b` has no `i`. */
export function readArc(d:VariantData,_o:DrawOpts,c:Colors,b:Hit|undefined):ReadLine[]{
  const r=b?.i===undefined?undefined:d.records[b.i],e=r&&endsOf(r);if(!r||!e)return [];
  const color=c.variant[e.c==='dup'?'ins':e.c==='inv'?'sv':e.c],s=r.sv,m=r.mate,mt=m&&`${m.contig}:${num(m.pos)}`,name=r.id&&r.id!=='.'?r.id:e.c.toUpperCase(),at=`${r.contig}:${num(r.pos)}`;
  const t:(string|undefined)[]=e.c==='bnd'
    ?e.b&&mt?[`${name}: ${at} to ${mt}`,normContig(e.a.contig)===normContig(e.b.contig)?`${num(Math.abs(e.b.at-e.a.at))} bp apart`:'other contig']:[`${name}: ${at}, single breakend, open to the ${e.open}`]
    :[`${name}: ${r.contig}:${num(r.start+2)} to ${r.contig}:${num(r.end)}`,`${num(Math.abs(e.b!.at-e.a.at))} bp`];
  t.push([s?.imprecise&&'IMPRECISE',s?.ci&&`CIPOS ${s.ci[0]},${s.ci[1]}`,s?.ce&&`CIEND ${s.ce[0]},${s.ce[1]}`].filter(Boolean).join(', ')||undefined,m&&mt?joinText(m,mt)&&`Join: ${joinText(m,mt)}`:undefined);
  return t.filter((x):x is string=>!!x).map(text=>({text,color}));
}
