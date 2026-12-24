import {normContig} from '../../formats/tabix-file';
import type {Colors} from '../colors';
import {ARC_MAX,endsOf,variantRows,type ArcClass,type End,type Ends} from '../data/arcs';
import type {VariantData} from '../data/types';
import type {Drawn,DrawOpts,Painter,ViewWindow} from '../painter';
import {variantKey} from './variant';
const ORDER:ArcClass[]=['del','dup','inv','bnd'];
interface Cand{e:Ends;i:number;d:number;a:number;b?:number}
/** The arcs of one column: candidates by `endsOf`, one per key, at most ARC_MAX longest first, drawn widest first in the band of `variantRows(h,true)`. Sets `r.arcs`; pushes arc and stub hits (Task 8) before the glyphs push theirs. */
export function drawArcs(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const band=variantRows(h,true).band;if(!band)return;
  const on=o.arcs==='on',cn=normContig(v.contig),s=v.width/(v.end-v.start),seen=new Set<string>(),cs:Cand[]=[];
  const x=(e:End)=>(Math.max(0,v.len===undefined?e.at:Math.min(e.at,v.len))-v.start)*s,here=(e:End)=>normContig(e.contig)===cn,inv=(e:End)=>here(e)&&v.start<=e.at&&e.at<=v.end;
  d.records.forEach((q,i)=>{
    const e=endsOf(q);if(!e||(!on&&e.c!=='bnd')||seen.has(e.key))return;
    const ia=inv(e.a),ib=!!e.b&&inv(e.b);if(!ia&&!ib)return;seen.add(e.key);
    const xa=x(e.a),xb=e.b&&here(e.b)?x(e.b):undefined,far=ia?xb:xa;
    if(e.b&&xb!==undefined&&here(e.a)&&far!==undefined&&far>=-v.width&&far<=2*v.width)cs.push({e,i,d:Math.abs(xb-xa),a:Math.min(xa,xb),b:Math.max(xa,xb)});
    else cs.push({e,i,d:Infinity,a:ia?xa:xb!});
  });
  cs.sort((m,n)=>n.d-m.d);
  const use=cs.slice(0,ARC_MAX),sel=o.selected===undefined?undefined:d.records.find(q=>variantKey(q)===o.selected),sk=sel&&endsOf(sel)?.key,got=new Set<ArcClass>();
  for(const m of use){
    got.add(m.e.c);if(m.b===undefined)continue;
    const ah=Math.min(band-6,6+0.35*(m.b-m.a)),col=c.variant[m.e.c==='dup'?'ins':m.e.c==='inv'?'sv':m.e.c];
    p.curve(m.a,band,(m.a+m.b)/2,band-2*ah,m.b,band,col,m.e.key===sk?3:1.5,d.records[m.i].sv?.imprecise?[4,3]:undefined);
  }
  r.arcs={cls:ORDER.filter(k=>got.has(k)),drawn:use.length,omitted:cs.length-use.length};
}
