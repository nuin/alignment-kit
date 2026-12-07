import {TabixFile,type TabixOptions} from './tabix-file';
import type {Input,OpenOptions} from './source';
import {TREE_DEPTH} from './limits';
import type {QueryOptions} from './types';
export interface Feature{id:string;contig:string;start:number;end:number;strand:1|-1|0;type:string;name:string;attrs:Record<string,string>;parts:[number,number][];children:Feature[]}
interface Ln{contig:string;type:string;s:number;e:number;strand:1|-1|0;attrs:Record<string,string>;parents:string[]}
export const dc=(s:string)=>{try{return decodeURIComponent(s);}catch{return s;}};
const dict=():Record<string,string>=>Object.create(null);
/** GTF attributes `key value; key "value";` in one pass: a key, then spaces, then a quoted value or a word; repeated keys join with commas. */
export function gtfAttrs(s:string,a:Record<string,string>){
  const n=s.length,sp=(c:string)=>c===' '||c==='\t';
  for(let i=0;i<n;){
    while(i<n&&(sp(s[i])||s[i]===';'))i++;let j=i;while(j<n&&!sp(s[j])&&s[j]!==';')j++;const k=s.slice(i,j);i=j;
    while(i<n&&sp(s[i]))i++;if(!k||i>=n||s[i]===';')continue;
    let v:string;if(s[i]==='"'){j=s.indexOf('"',i+1);if(j<0)j=n;v=s.slice(i+1,j);i=j+1;}else{j=i;while(j<n&&!sp(s[j])&&s[j]!==';')j++;v=s.slice(i,j);i=j;}
    a[k]=k in a?a[k]+','+v:v;
  }
}
/** GFF3 attributes `key=value;` into `a`, each value through `f` (percent-decoding by default); returns the decoded Parent list. */
export function gff3Attrs(s:string,a:Record<string,string>,f:(v:string)=>string=dc):string[]{
  let parents:string[]=[];
  for(const x of s.split(';')){const i=x.indexOf('=');if(i<1)continue;const k=x.slice(0,i).trim(),v=x.slice(i+1);a[k]=f(v);if(k==='Parent')parents=v.split(',').map(dc).filter(Boolean);}
  return parents;
}
function parse(l:string,gtf:boolean):Ln|undefined{
  const f=l.split('\t');if(f.length<8)return undefined;
  const s=+f[3]-1,e=+f[4];if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<s+1)return undefined;
  const attrs=dict();let parents:string[]=[];
  if(gtf)gtfAttrs(f[8]||'',attrs);
  else if(f[8]&&f[8]!=='.')parents=gff3Attrs(f[8],attrs);
  return {contig:f[0],type:f[2],s,e,strand:f[6]==='+'?1:f[6]==='-'?-1:0,attrs,parents};
}
const mk=(id:string,l:Ln,name=''):Feature=>({id,contig:l.contig,start:l.s,end:l.e,strand:l.strand,type:l.type,name,attrs:l.attrs,parts:[[l.s,l.e]],children:[]});
/** Ids for lines without one: a prefix, type, contig, 1-based start, end and name, so the same line gets the same id in any window; exact duplicates add _2, _3 in file order. */
const anon=()=>{const used=new Set<string>(),next=new Map<string,number>();return (l:Ln,name:string,pre='')=>{const k=`${pre}${l.type}_${l.contig}_${l.s+1}_${l.e}${name?'_'+name:''}`;let n=next.get(k)??1,id=n>1?`${k}_${n}`:k;while(used.has(id))id=`${k}_${++n}`;next.set(k,n+1);used.add(id);return id;};};
const order=(f:Feature)=>{f.parts.sort((a,b)=>a[0]-b[0]);f.children.sort((a,b)=>a.start-b.start);};
function gff3(ls:Ln[]):Feature[]{
  const byId=new Map<string,number>(),all:Feature[]=[],up:string[][]=[],id0=anon();
  for(const l of ls){
    const id=l.attrs.ID,i=id?byId.get(id):undefined;
    if(i!==undefined){const f=all[i];f.parts.push([l.s,l.e]);f.start=Math.min(f.start,l.s);f.end=Math.max(f.end,l.e);for(const p of l.parents)up[i].push(p);continue;}
    const name=l.attrs.Name||l.attrs.gene_name||id||'';all.push(mk(id||id0(l,name),l,name));up.push([...l.parents]);if(id)byId.set(id,all.length-1);
  }
  // One iterative depth-first pass over child-to-parent edges, O(nodes+edges): an edge to a node still on the stack closes a cycle and is dropped.
  const n=all.length,ps=up.map((u,i)=>[...new Set(u)].map(p=>byId.get(p)).filter((j):j is number=>j!==undefined&&j!==i)),st=new Uint8Array(n),keep:number[][]=ps.map(()=>[]),ord:number[]=[];
  for(let r=0;r<n;r++){
    if(st[r])continue;st[r]=1;const stack:[number,number][]=[[r,0]];
    while(stack.length){
      const t=stack[stack.length-1],u=t[0];
      if(t[1]<ps[u].length){const p=ps[u][t[1]++];if(st[p]===1)continue;keep[u].push(p);if(!st[p]){st[p]=1;stack.push([p,0]);}}
      else{st[u]=2;stack.pop();ord.push(u);}
    }
  }
  // ord lists parents before children. A parent at depth TREE_DEPTH takes no children, so no tree is deeper than TREE_DEPTH+1 levels.
  const dep=new Int32Array(n);
  for(const u of ord){keep[u]=keep[u].filter(p=>dep[p]<TREE_DEPTH);for(const p of keep[u])dep[u]=Math.max(dep[u],dep[p]+1);}
  const roots:Feature[]=[];
  for(let u=0;u<n;u++){for(const p of keep[u])all[p].children.push(all[u]);if(!keep[u].length)roots.push(all[u]);}
  for(const f of all)order(f);
  return roots;
}
const DROP=['exon_number','exon_id','protein_id','ccds_id'];
function gtf(ls:Ln[]):Feature[]{
  interface G{line?:Ln;items:Ln[];tx:Map<string,T>}interface T{line?:Ln;items:Ln[];gid:string}
  const genes=new Map<string,G>(),txs=new Map<string,T>(),roots:Feature[]=[],id0=anon(),gOf=(id:string)=>{let g=genes.get(id);if(!g)genes.set(id,g={items:[],tx:new Map()});return g;};
  const span=(f:Feature,xs:Feature[])=>{for(const x of xs){f.start=Math.min(f.start,x.start);f.end=Math.max(f.end,x.end);}};
  for(const l of ls){
    const g=l.attrs.gene_id,t=l.attrs.transcript_id;
    if(t){let x=txs.get(t);if(!x){txs.set(t,x={items:[],gid:g||''});if(g)gOf(g).tx.set(t,x);}if(l.type==='transcript'||l.type==='mRNA')x.line=l;else x.items.push(l);}
    else if(g){const x=gOf(g);if(l.type==='gene')x.line=l;else x.items.push(l);}
    else{const name=l.attrs.gene_name||'';roots.push(mk(id0(l,name),l,name));}
  }
  const clean=(l:Ln)=>{const a=dict();for(const k in l.attrs)if(!DROP.includes(k))a[k]=l.attrs[k];return a;};
  const kids=(id:string,items:Ln[])=>{
    const out:Feature[]=[];let cds:Feature|undefined;
    for(const l of items){
      if(l.type==='CDS'&&cds){cds.parts.push([l.s,l.e]);cds.start=Math.min(cds.start,l.s);cds.end=Math.max(cds.end,l.e);continue;}
      const f=mk(l.attrs.exon_id||id0(l,'',id+'.'),l,l.attrs.exon_id||'');f.attrs=l.attrs;out.push(f);if(l.type==='CDS')cds=f;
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
  constructor(data:Input,index?:Input,o:Omit<TabixOptions,'format'>&{format?:'gff3'|'gtf'}={}){this.f=new TabixFile(data,index,{...o,format:'gff'});this.fmt=o.format;}
  /** Contig names from the index, or in file order from an unindexed file. Neither gives lengths, so GffReader has no `contigs()`. */
  names(sig?:AbortSignal):Promise<string[]>{return this.f.names(sig);}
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
