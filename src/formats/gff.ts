import {TabixFile} from './tabix-file';
import type {Input,OpenOptions} from './source';
import {TREE_DEPTH} from './limits';
import type {QueryOptions} from './types';
export interface Feature{id:string;contig:string;start:number;end:number;strand:1|-1|0;type:string;name:string;attrs:Record<string,string>;parts:[number,number][];children:Feature[]}
interface Ln{contig:string;type:string;s:number;e:number;strand:1|-1|0;attrs:Record<string,string>;parents:string[]}
const dc=(s:string)=>{try{return decodeURIComponent(s);}catch{return s;}};
const dict=():Record<string,string>=>Object.create(null);
function parse(l:string,gtf:boolean):Ln|undefined{
  const f=l.split('\t');if(f.length<8)return undefined;
  const s=+f[3]-1,e=+f[4];if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<s+1)return undefined;
  const attrs=dict();let parents:string[]=[];
  if(gtf){for(const m of (f[8]||'').matchAll(/(\w+)\s+(?:"([^"]*)"|([^;\s]+))\s*;?/g)){const v=m[2]??m[3];attrs[m[1]]=m[1] in attrs?attrs[m[1]]+','+v:v;}}
  else if(f[8]&&f[8]!=='.')for(const x of f[8].split(';')){const i=x.indexOf('=');if(i<1)continue;const k=x.slice(0,i).trim(),v=x.slice(i+1);attrs[k]=dc(v);if(k==='Parent')parents=v.split(',').map(dc).filter(Boolean);}
  return {contig:f[0],type:f[2],s,e,strand:f[6]==='+'?1:f[6]==='-'?-1:0,attrs,parents};
}
const mk=(id:string,l:Ln,name=''):Feature=>({id,contig:l.contig,start:l.s,end:l.e,strand:l.strand,type:l.type,name,attrs:l.attrs,parts:[[l.s,l.e]],children:[]});
const reaches=(from:Feature,to:Feature)=>{const seen=new Set<Feature>(),st:[Feature,number][]=[[from,0]];while(st.length){const [x,d]=st.pop()!;if(x===to||d>=TREE_DEPTH)return true;if(seen.has(x))continue;seen.add(x);for(const c of x.children)st.push([c,d+1]);}return false;};
const order=(f:Feature)=>{f.parts.sort((a,b)=>a[0]-b[0]);f.children.sort((a,b)=>a.start-b.start);};
function gff3(ls:Ln[]):Feature[]{
  const byId=new Map<string,Feature>(),all:Feature[]=[],up=new Map<Feature,string[]>();
  for(const l of ls){
    const id=l.attrs.ID;let f=id?byId.get(id):undefined;
    if(f){f.parts.push([l.s,l.e]);f.start=Math.min(f.start,l.s);f.end=Math.max(f.end,l.e);up.get(f)!.push(...l.parents);continue;}
    f=mk(id||`${l.type}_${l.contig}_${l.s+1}_${l.e}_${all.length}`,l,l.attrs.Name||l.attrs.gene_name||id||'');all.push(f);up.set(f,[...l.parents]);if(id)byId.set(id,f);
  }
  const roots:Feature[]=[];
  for(const f of all){
    let hung=false;
    for(const p of new Set(up.get(f))){const P=byId.get(p);if(!P||P===f||reaches(f,P))continue;P.children.push(f);hung=true;}
    if(!hung)roots.push(f);
  }
  for(const f of all)order(f);
  return roots;
}
const DROP=['exon_number','exon_id','protein_id','ccds_id'];
function gtf(ls:Ln[]):Feature[]{
  interface G{line?:Ln;items:Ln[];tx:Map<string,T>}interface T{line?:Ln;items:Ln[];gid:string}
  const genes=new Map<string,G>(),txs=new Map<string,T>(),roots:Feature[]=[],gOf=(id:string)=>{let g=genes.get(id);if(!g)genes.set(id,g={items:[],tx:new Map()});return g;};
  const span=(f:Feature,xs:Feature[])=>{for(const x of xs){f.start=Math.min(f.start,x.start);f.end=Math.max(f.end,x.end);}};
  for(const l of ls){
    const g=l.attrs.gene_id,t=l.attrs.transcript_id;
    if(t){let x=txs.get(t);if(!x){txs.set(t,x={items:[],gid:g||''});if(g)gOf(g).tx.set(t,x);}if(l.type==='transcript'||l.type==='mRNA')x.line=l;else x.items.push(l);}
    else if(g){const x=gOf(g);if(l.type==='gene')x.line=l;else x.items.push(l);}
    else roots.push(mk(`${l.type}_${l.contig}_${l.s+1}_${l.e}_${roots.length}`,l,l.attrs.gene_name||''));
  }
  const clean=(l:Ln)=>{const a=dict();for(const k in l.attrs)if(!DROP.includes(k))a[k]=l.attrs[k];return a;};
  const kids=(id:string,items:Ln[])=>{
    const out:Feature[]=[];let cds:Feature|undefined,n=0;
    for(const l of items){
      if(l.type==='CDS'&&cds){cds.parts.push([l.s,l.e]);cds.start=Math.min(cds.start,l.s);cds.end=Math.max(cds.end,l.e);continue;}
      const f=mk(l.attrs.exon_id||`${id}.${l.type}.${n++}`,l,l.attrs.exon_id||'');f.attrs=l.attrs;out.push(f);if(l.type==='CDS')cds=f;
    }
    out.forEach(order);return out;
  };
  const tfeat=(id:string,x:T):Feature|undefined=>{
    const first=x.line??x.items[0];if(!first)return undefined;
    const f=mk(id,{...first,type:'transcript',attrs:clean(first)},first.attrs.transcript_name||id);
    if(x.line){f.start=x.line.s;f.end=x.line.e;f.parts=[[f.start,f.end]];f.type=x.line.type;}
    f.children=kids(id,x.items);if(!x.line){f.start=Infinity;f.end=-Infinity;span(f,f.children);f.parts=[[f.start,f.end]];}
    return f;
  };
  for(const [id,x] of txs)if(!x.gid){const f=tfeat(id,x);if(f)roots.push(f);}
  for(const [id,g] of genes){
    const ch:Feature[]=[];for(const [tid,x] of g.tx){const f=tfeat(tid,x);if(f)ch.push(f);}
    ch.push(...kids(id,g.items));
    const first=g.line??[...g.tx.values()].map(x=>x.line??x.items[0]).find(Boolean)??g.items[0];if(!first)continue;
    const f=mk(id,{...first,type:'gene',attrs:clean(first)},first.attrs.gene_name||id);f.children=ch;
    if(g.line){f.start=g.line.s;f.end=g.line.e;f.type=g.line.type;}else{f.start=Infinity;f.end=-Infinity;span(f,ch);}
    f.parts=[[f.start,f.end]];order(f);roots.push(f);
  }
  return roots;
}
/** GFF3 and GTF reader: lines become features nested gene, transcript, exon and CDS. A query returns every feature that overlaps the range, complete with children that lie outside it. */
export class GffReader{
  private f:TabixFile;private fmt?:'gff3'|'gtf';
  constructor(data:Input,index?:Input,o:OpenOptions&{format?:'gff3'|'gtf'}={}){this.f=new TabixFile(data,index,{...o,format:'gff'});this.fmt=o.format;}
  async features(contig:string,start:number,end:number,o:QueryOptions={}):Promise<Feature[]>{
    start=Math.max(0,Math.floor(start));end=Math.ceil(end);let lo=start,hi=end,roots:Feature[]=[];const base=o.budget&&{...o.budget};
    for(let i=0;i<4;i++){
      const bd=base&&{...base},lines=await this.f.lines(contig,lo,hi,bd?{...o,budget:bd}:o);
      if(bd)Object.assign(o.budget!,bd);
      if(!this.fmt){const a=lines.map(l=>l.split('\t')[8]).find(x=>x&&x!=='.');if(a)this.fmt=/^\s*\w+\s+"/.test(a)?'gtf':'gff3';}
      const ls:Ln[]=[];for(const l of lines){const x=parse(l,this.fmt==='gtf');if(x)ls.push(x);}
      roots=(this.fmt==='gtf'?gtf(ls):gff3(ls)).filter(r=>r.start<end&&r.end>start);
      let a=lo,b=hi;for(const r of roots){if(r.start<a)a=r.start;if(r.end>b)b=r.end;}
      if(a>=lo&&b<=hi)break;lo=Math.min(a,lo);hi=Math.max(b,hi);
    }
    return roots.sort((a,b)=>a.start-b.start);
  }
}
