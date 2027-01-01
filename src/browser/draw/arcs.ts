import {normContig} from '../../genome/contigs';
import type {Colors} from '../colors';
import {ARC_MAX,endsOf,joinText,variantRows,type ArcClass,type End,type Ends} from '../data/arcs';
import {joinsIndex,ORDER,type JoinsIdx} from '../data/joins-index';
import type {VariantData} from '../data/types';
import type {VcfRecord} from '../../formats/vcf';
import type {Drawn,DrawOpts,Hit,Painter,ReadLine,ViewWindow} from '../painter';
import {variantKey} from './variant';
interface Cand{e:Ends;i:number;k:string;d:number;a:number;b?:number;ia:boolean;sd:1|-1}
/** One entry per `endsOf` key, from its first record: the ends, their normalized contigs and the record key. Records of one key have equal ends, so they are in view together, and a pan redraws the same records array. */
interface Pre{e:Ends;i:number;k:string;na:string;nb?:string}
const PRE=new WeakMap<VcfRecord[],Pre[]>();
const pre=(rs:VcfRecord[]):Pre[]=>{
  let l=PRE.get(rs);if(l)return l;const s=new Set<string>();l=[];
  for(let i=0;i<rs.length;i++){const e=endsOf(rs[i]);if(e&&!s.has(e.key)){s.add(e.key);l.push({e,i,k:variantKey(rs[i]),na:normContig(e.a.contig),nb:e.b&&normContig(e.b.contig)});}}
  PRE.set(rs,l);return l;
};
/** The joins index of a column: the one the worker built and sent with the data, else one built from the records on first use (a records array is one fetch of one contig). */
const JX=new WeakMap<VcfRecord[],JoinsIdx>();
const jx=(d:VariantData,contig:string):JoinsIdx=>{
  if(d.jx)return d.jx;let x=JX.get(d.records);if(!x){x=joinsIndex(d.records,contig);JX.set(d.records,x);}return x;
};
interface Grp{s:string;w:number;dash?:number[];q:number[]}
const vcol=(c:Colors,k:ArcClass)=>c.variant[k==='dup'?'ins':k==='inv'?'sv':k];
/** The stroke group of a class, width and dash in `G`, made on first use and listed in `L`. */
const grp=(G:Grp[],L:Grp[],k:ArcClass,s:string,w:number,dash?:number[]):Grp=>{const gi=ORDER.indexOf(k)*4+(w>2?2:0)+(dash?1:0);let g=G[gi];if(!g)L.push(G[gi]=g={s,w,dash,q:[]});return g;};
const flush=(p:Painter,L:Grp[])=>{for(const g of L.sort((a,b)=>a.w-b.w))p.curves(g.q,g.s,g.w,g.dash);};
const num=(n:number)=>String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g,',');
/** The arcs of one column: candidates by `endsOf`, one per key, at most ARC_MAX longest first, in the band of `variantRows(h,true)`. Strokes go in one batch per color, width and dash, widest first, the selected arc last; CI bars and labels draw over them. Sets `r.arcs`; a stub with a mate label for an end whose far end is out of reach, CI bars, and the arc and stub hits, widest first, pushed before the glyphs push theirs. */
export function drawArcs(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const band=variantRows(h,true).band;if(!band)return;
  const on=o.arcs==='on',cn=normContig(v.contig),s=v.width/(v.end-v.start),cs:Cand[]=[],lc=new Set<ArcClass>();
  const xe=(at:number)=>(Math.max(0,v.len===undefined?at:Math.min(at,v.len))-v.start)*s,x=(e:End)=>xe(e.at),inv=(e:End)=>v.start<=e.at&&e.at<=v.end;
  for(const {e,i,k,na,nb} of pre(d.records)){
    if(!on&&e.c!=='bnd')continue;
    if(o.links?.has(e.key)){lc.add(e.c);continue;}
    const ha=na===cn,hb=nb===cn,ia=ha&&inv(e.a),ib=!!e.b&&hb&&inv(e.b);if(!ia&&!ib)continue;
    const xa=x(e.a),xb=e.b&&hb?x(e.b):undefined,far=ia?xb:xa,fo=ia?e.a:e.b!,mine=ia?e.b:e.a;
    if(e.b&&xb!==undefined&&ha&&far!==undefined&&far>=-v.width&&far<=2*v.width)cs.push({e,i,k,d:Math.abs(xb-xa),a:Math.min(xa,xb),b:Math.max(xa,xb),ia,sd:1});
    else{
      const sd:1|-1=e.open?(e.open==='right'?1:-1):mine&&(ia?hb:ha)?(mine.at<fo.at?-1:1):ia&&d.records[i].mate?.lead===false?-1:1;
      cs.push({e,i,k,d:Infinity,a:ia?xa:xb!,ia,sd});
    }
  }
  // Longest first, ties in record order: one numeric sort of keys that pack d (to 1/64 px; a stub's Infinity packs as the longest) above the candidate index.
  const K=new Float64Array(cs.length),use:Cand[]=[];for(let j=0;j<cs.length;j++)K[j]=(2**24-Math.round(Math.min(cs[j].d,2**18)*64))*2**22+j;K.sort();
  for(let j=0;j<K.length&&j<ARC_MAX;j++){const z=K[j];use.push(cs[z-2**22*Math.floor(z/2**22)]);}
  const sel=o.selected===undefined?undefined:d.records.find(q=>variantKey(q)===o.selected),sk=sel&&endsOf(sel)?.key,got=new Set<ArcClass>(lc),spans:[number,number][]=[],font=`${Math.min(c.textXs,11)}px ${c.font}`,sh=Math.min(16,band-6);
  const G:Grp[]=[],L:Grp[]=[],post:(()=>void)[]=[];
  const bar=(a:number,b:number,col:string)=>post.push(()=>p.rect(a,band-1,Math.max(b-a,1),2,col)),hit=(m:Cand,hx:number,hy:number,hw:number,hh:number)=>r.hits.push({x:hx,y:hy,w:hw,h:hh,key:m.k,i:m.i});
  for(const m of use){
    got.add(m.e.c);const q=d.records[m.i],col=vcol(c,m.e.c),g=grp(G,L,m.e.c,col,m.e.key===sk?3:1.5,q.sv?.imprecise?[4,3]:undefined);
    const mb=m.b;
    if(mb!==undefined){
      const ah=Math.min(band-6,6+0.35*(mb-m.a)),cx=(m.a+mb)/2;
      g.q.push(m.a,band,cx,band-2*ah,mb,band);
      if(mb-m.a<16)hit(m,m.a-4,band-ah-4,mb-m.a+8,ah+6);
      else{let x0=m.a,y0=band;for(let k=1;k<=8;k++){const t=k/8,x1=(1-t)*(1-t)*m.a+2*t*(1-t)*cx+t*t*mb,y1=band-2*ah*2*t*(1-t);hit(m,Math.min(x0,x1)-3,Math.min(y0,y1)-3,Math.abs(x1-x0)+6,Math.abs(y1-y0)+6);x0=x1;y0=y1;}}
      if(q.sv?.ci&&m.ia)bar(xe(m.e.a.at+q.sv.ci[0]),xe(m.e.a.at+q.sv.ci[1]),col);
      if(q.sv?.ce&&m.e.c!=='bnd'&&m.e.b)bar(xe(m.e.b.at+q.sv.ce[0]),xe(m.e.b.at+q.sv.ce[1]),col);
      continue;
    }
    const xf=m.a,sd=m.sd;g.q.push(xf,band,xf+5*sd,band-sh,xf+14*sd,band-sh);
    hit(m,sd>0?xf:xf-14,band-sh-2,14,sh+4);
    if(q.sv?.ci&&m.ia)bar(xe(m.e.a.at+q.sv.ci[0]),xe(m.e.a.at+q.sv.ci[1]),col);
    const mt=m.e.b&&(m.ia?(q.mate??{contig:m.e.b.contig,pos:m.e.b.at}):{contig:m.e.a.contig,pos:m.e.a.at});
    if(mt){
      const t=`${mt.contig}:${num(mt.pos)}`,lx=xf+17*sd,tw=p.measure(t,font),sp:[number,number]=sd>0?[lx,lx+tw]:[lx-tw,lx];
      if(!spans.some(z=>sp[0]<z[1]&&z[0]<sp[1])){spans.push(sp);post.push(()=>p.text(t,lx,band-sh,{fill:c.muted,font,align:sd>0?'left':'right'}));}
    }
  }
  flush(p,L);
  for(const f of post)f();
  r.arcs={cls:ORDER.filter(k=>got.has(k)),drawn:use.length,omitted:cs.length-use.length};
}
/** One column of a track for `joins`: its data (absent while loading), its view and its left edge in track px. */
export interface JoinCol{d?:VariantData;v:ViewWindow;left:number}
/** One curve between the 2 ends of a key. `c` holds ascending column indexes, `i` the record index per end (-1 for a source b far end), `k` the `variantKey` per end ('' there), `x` the end x in track px. */
export interface Join{key:string;cls:ArcClass;dash:boolean;c:[number,number];i:[number,number];k:[string,string];x:[number,number]}
/** The joins of a track: a key with one end in view in 2 columns (source a), else a key with one end in view whose far end lies in the view of another column (source b). `on` true joins every class, false BND and BEDPE only. At most ARC_MAX, halves of column `active` first, then columns left to right, then record order; `cut` counts the keys left out, once each. */
export function joins(cs:JoinCol[],on:boolean,active:number):{js:Join[];cut:number}{
  const js:Join[]=[],n=cs.length,ord:number[]=[active];for(let c=0;c<n;c++)if(c!==active)ord.push(c);
  const X:(JoinsIdx|undefined)[]=[],hc:number[]=[],hs:number[]=[],hd:number[]=[];
  for(const c of ord){
    const {d,v}=cs[c],x=d&&jx(d,v.contig);X[c]=x;if(!x)continue;const {a,b,f}=x,lo=v.start,hi=v.end;
    for(let s=0;s<f.length;s++){const g=f[s];if(!on&&!(g&4))continue;const ia=(g&1)!==0&&lo<=a[s]&&a[s]<=hi,ib=(g&2)!==0&&lo<=b[s]&&b[s]<=hi;if(ia!==ib){hc.push(c);hs.push(s);hd.push(ia?0:1);}}
  }
  if(!hc.length)return {js,cut:0};
  const by=new Map<string,number>(),nx=new Int32Array(hc.length).fill(-1),tl=new Int32Array(hc.length),done=new Set<string>(),cn=cs.map(x=>normContig(x.v.contig));let cut=0;
  for(let h=0;h<hc.length;h++){const key=X[hc[h]]!.key[hs[h]],f=by.get(key);if(f===undefined){by.set(key,h);tl[h]=h;}else{nx[tl[f]]=h;tl[f]=h;}}
  const xe=(c:number,at:number)=>{const {v,left}=cs[c];return (Math.max(0,v.len===undefined?at:Math.min(at,v.len))-v.start)*v.width/(v.end-v.start)+left;};
  for(let h=0;h<hc.length;h++){
    const c=hc[h],s=hs[h],q=X[c]!,key=q.key[s];if(done.has(key))continue;
    const nat=hd[h]?q.b[s]:q.a[s],fat=hd[h]?q.a[s]:q.b[s],fc=hd[h]?q.na[s]:q.nb[s],nn=hd[h]?q.nb[s]:q.na[s];let o=-1,oi=-1,ok='',ox=0;
    for(let g=by.get(key)!;g>=0;g=nx[g]){
      const c2=hc[g];if(c2===c)continue;const q2=X[c2]!,s2=hs[g],en=hd[g]?q2.b[s2]:q2.a[s2];
      if(en===nat&&(hd[g]?q2.nb[s2]:q2.na[s2])===nn)continue;o=c2;oi=q2.i[s2];ok=q2.k[s2];ox=xe(c2,en);break;
    }
    if(o<0)for(let c2=0;c2<n;c2++){const w=cs[c2].v;if(c2!==c&&cn[c2]===fc&&w.start<=fat&&fat<=w.end){o=c2;ox=xe(c2,fat);break;}}
    if(o<0)continue;done.add(key);
    if(js.length>=ARC_MAX){cut++;continue;}
    const fl=q.f[s],mine=xe(c,nat),r=c<o;
    js.push({key,cls:ORDER[q.cl[s]],dash:(fl&8)!==0,c:r?[c,o]:[o,c],i:r?[q.i[s],oi]:[oi,q.i[s]],k:r?[q.k[s],ok]:[ok,q.k[s]],x:r?[mine,ox]:[ox,mine]});
  }
  return {js,cut};
}
/** The joins of one frame: a quadratic per join on the floor of the band of `variantRows(h,true)`, as `drawArcs` makes its band. `sel` is the `Ends.key` of the selected record. A 12 px box from y 2 to the floor at each end with a record index goes into the hits of its column (`hits[col]`, column px; `lefts[col]` is the column's left edge in track px). Strokes go in one batch per class, width and dash, the selected one last, clipped to the band. */
export function drawJoins(p:Painter,js:Join[],h:number,sel:string|undefined,c:Colors,hits:(Hit[]|undefined)[],lefts:number[]):void{
  const band=variantRows(h,true).band;if(!band||!js.length)return;
  const G:Grp[]=[],L:Grp[]=[];let xm=0;
  for(const j of js){
    const a=Math.min(j.x[0],j.x[1]),b=Math.max(j.x[0],j.x[1]),ah=Math.min(band-6,6+0.35*(b-a));xm=Math.max(xm,b);
    grp(G,L,j.cls,vcol(c,j.cls),j.key===sel?3:1.5,j.dash?[4,3]:undefined).q.push(a,band,(a+b)/2,band-2*ah,b,band);
    for(let t=0;t<2;t++){const hc=hits[j.c[t]];if(j.i[t]>=0&&hc)hc.push({x:j.x[t]-lefts[j.c[t]]-6,y:2,w:12,h:band-2,key:j.k[t],i:j.i[t]});}
  }
  p.clip(0,0,xm+2,band,()=>flush(p,L));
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
