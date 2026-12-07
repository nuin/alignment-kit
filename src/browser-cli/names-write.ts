import {NAMES,cmpKey,fold,formatLine} from '../browser/names';
import {BgzfWriter} from './bgzf-write';
import type {Sorted} from './input';
export interface NameRec{name:string;contig:string;start:number;end:number;type:string;file:string}
/** GFF3 attributes that give names, in the order they are tried. */
const ATTRS=['Name','ID','Alias','gene','gene_name','gene_id','transcript_id','transcript_name','locus_tag'];
const SKIP=new Set(['exon','CDS','five_prime_UTR','three_prime_UTR','UTR','start_codon','stop_codon','intron']),td=new TextDecoder(),te=new TextEncoder();
const dc=(s:string)=>{try{return decodeURIComponent(s);}catch{return s;}};
const ok=(n:string)=>n.length>0&&te.encode(n).length<=NAMES.NAME&&!/[\x00-\x1f]/.test(n);
interface Ft{contig:string;type:string;s:number;e:number;attrs:Map<string,string>;parents:Set<string>;id?:string}
function gff3(s:Sorted,file:string,attrs:string[]):NameRec[]{
  const by=new Map<string,Ft>(),all:Ft[]=[];
  for(let i=0;i<s.n;i++){
    const f=td.decode(s.line(i)).split('\t'),contig=f[0],at=new Map<string,string>(),par:string[]=[];
    if(f[8]&&f[8]!=='.')for(const x of f[8].split(';')){const j=x.indexOf('=');if(j<1)continue;const k=x.slice(0,j).trim(),v=x.slice(j+1);at.set(k,v);if(k==='Parent')for(const p of v.split(','))if(p)par.push(dc(p));}
    const id=at.has('ID')?dc(at.get('ID')!):undefined,key=id?`${contig}\0${id}`:undefined,o=key?by.get(key):undefined;
    if(o){o.s=Math.min(o.s,s.beg[i]+1);o.e=Math.max(o.e,s.end[i]);for(const p of par)o.parents.add(p);continue;}
    const t:Ft={contig,type:f[2],s:s.beg[i]+1,e:s.end[i],attrs:at,parents:new Set(par),id};all.push(t);if(key)by.set(key,t);
  }
  const out:NameRec[]=[];
  for(const t of all){
    if(SKIP.has(t.type))continue;
    // Level 1 has no Parent; level 2 has a Parent that has none. A Parent that is not in the file counts as having none.
    if(t.parents.size&&![...t.parents].some(p=>!by.get(`${t.contig}\0${p}`)?.parents.size))continue;
    const names=new Set<string>();
    for(const a of attrs){
      const v=t.attrs.get(a);if(v===undefined)continue;
      if(a==='Alias')for(const x of v.split(','))names.add(dc(x));else names.add(dc(v));
      if(a==='ID'&&t.id){const c=t.id.indexOf(':');if(c>0&&[t.type,'gene','transcript'].includes(t.id.slice(0,c)))names.add(t.id.slice(c+1));}
    }
    for(const n of names)if(ok(n))out.push({name:n,contig:t.contig,start:t.s,end:t.e,type:t.type,file});
  }
  return out;
}
const AT=/(\w+)\s+(?:"([^"]*)"|([^;\s]+))/g;
function gtf(s:Sorted,file:string):NameRec[]{
  const g=new Map<string,{contig:string;s:number;e:number;names:Set<string>;type:string}>();
  const add=(contig:string,type:string,id:string,names:(string|undefined)[],b:number,e:number)=>{
    const k=`${type}\0${contig}\0${id}`;let r=g.get(k);if(!r){r={contig,s:b,e,names:new Set(),type};g.set(k,r);}
    r.s=Math.min(r.s,b);r.e=Math.max(r.e,e);for(const n of names)if(n)r.names.add(n);
  };
  for(let i=0;i<s.n;i++){
    const f=td.decode(s.line(i)).split('\t'),a:Record<string,string>={};let m:RegExpExecArray|null;AT.lastIndex=0;
    while(m=AT.exec(f[8]??''))a[m[1]]=m[2]??m[3];
    if(a.gene_id)add(f[0],'gene',a.gene_id,[a.gene_name,a.gene_id],s.beg[i]+1,s.end[i]);
    if(a.transcript_id)add(f[0],'transcript',a.transcript_id,[a.transcript_name,a.transcript_id],s.beg[i]+1,s.end[i]);
  }
  const out:NameRec[]=[];
  for(const r of g.values())for(const n of r.names)if(ok(n))out.push({name:n,contig:r.contig,start:r.s,end:r.e,type:r.type,file});
  return out;
}
function bed(s:Sorted,file:string):NameRec[]{
  const out:NameRec[]=[];
  for(let i=0;i<s.n;i++){const f=td.decode(s.line(i)).split('\t'),n=f[3];if(n!==undefined&&n!=='.'&&ok(n))out.push({name:n,contig:f[0],start:s.beg[i]+1,end:s.end[i],type:'bed',file});}
  return out;
}
/** Name records of one sorted input; VCF and bedGraph give none. */
export function extract(s:Sorted,file:string,attrs:string[]=ATTRS):NameRec[]{
  return s.format==='gff3'?gff3(s,file,attrs):s.format==='gtf'?gtf(s,file):s.format==='bed'?bed(s,file):[];
}
/** The sorted, deduplicated name file as BGZF and its `.idx` text. Each block starts at a line start. */
export function writeNames(recs:NameRec[]):{data:Uint8Array;idx:string;names:number;blocks:number}{
  const rs=recs.map(r=>({r,k:fold(r.name)})).sort((a,b)=>cmpKey(a.k,b.k)||cmpKey(a.r.contig,b.r.contig)||a.r.start-b.r.start||a.r.end-b.r.end||cmpKey(a.r.type,b.r.type)||cmpKey(a.r.name,b.r.name)||cmpKey(a.r.file,b.r.file));
  const parts:Uint8Array[]=[],bl:string[]=[],w=new BgzfWriter(b=>{parts.push(b);},(off,size,first)=>{const t=td.decode(first);bl.push(`${t.slice(0,t.indexOf('\t'))}\t${off}\t${size}`);});
  let prev='',names=0;
  for(const {r} of rs){const l=formatLine(r);if(l===prev)continue;prev=l;names++;w.line(te.encode(l));}
  w.end();const data=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let q=0;for(const p of parts){data.set(p,q);q+=p.length;}
  return {data,idx:`${NAMES.HEAD}\t${NAMES.VERSION}\t${bl.length}\t${names}\n${bl.map(x=>x+'\n').join('')}`,names,blocks:bl.length};
}
