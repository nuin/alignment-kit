/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface Interval{contig:string;start:number;end:number;name?:string}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface Transcript{gene:string;id:string;contig:string;strand:'+'|'-';exons:[number,number][];mane:boolean;coding:number}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface PedRow{family:string;sample:string;sex:0|1|2;affected:0|1|2}
type W=string[]|undefined;
const SKIP=/^(#|track\b|browser\b)/;
function rows(text:string,keep?:(s:string)=>boolean):{n:number;c:string[]}[]{
  const o:{n:number;c:string[]}[]=[],ls=text.split('\n');
  for(let i=0;i<ls.length;i++){const s=ls[i].replace(/\r$/,'');if(!s.trim()||(SKIP.test(s)&&!(keep&&keep(s))))continue;o.push({n:i+1,c:s.split('\t')});}
  return o;
}
const iv=(c:string[],n:number,w:W,name?:string):Interval|null=>{
  const s=Number(c[1]),e=Number(c[2]);
  if(c.length<3||!c[1]||!c[2]||!Number.isInteger(s)||!Number.isInteger(e)||s<0||e<s){w?.push(`line ${n}: bad interval`);return null;}
  const r:Interval={contig:c[0],start:s,end:e};if(name)r.name=name;return r;
};
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parseBed(text:string,w?:W):Interval[]{
  const o:Interval[]=[];for(const{n,c}of rows(text)){const r=iv(c,n,w,c[3]);if(r)o.push(r);}return o;
}
const dec=(v:string)=>{try{return decodeURIComponent(v);}catch{return v;}};
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parseRegions(text:string,w?:W):{intervals:Interval[];depth:Float32Array}{
  const intervals:Interval[]=[],d:number[]=[];
  for(const{n,c}of rows(text)){
    const m=c[c.length-1]===''?NaN:Number(c[c.length-1]);
    if(c.length<4||!Number.isFinite(m)){w?.push(`line ${n}: bad regions line`);continue;}
    const r=iv(c,n,w,c.length>4?c[3]:undefined);if(r){intervals.push(r);d.push(m);}
  }
  return {intervals,depth:Float32Array.from(d)};
}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parseThresholds(text:string,w?:W):{thresholds:number[];bases:Uint32Array;intervals:Interval[]}{
  const rs=rows(text,s=>/^#?chrom\t/i.test(s));let th:number[]|undefined;const b:number[]=[],ivs:Interval[]=[];
  for(const{n,c}of rs){
    if(!th){if(/^#?chrom$/i.test(c[0])){th=c.slice(4).map(x=>parseInt(x,10)).filter(x=>x>=0);}else w?.push(`line ${n}: thresholds header missing`);continue;}
    const v=c.slice(4).map(Number);
    if(v.length!==th.length||v.some(x=>!Number.isInteger(x)||x<0)){w?.push(`line ${n}: bad thresholds line`);continue;}
    const r=iv(c,n,w);if(!r)continue;
    ivs.push(r);b.push(...v);
  }
  return {thresholds:th||[],bases:Uint32Array.from(b),intervals:ivs};
}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parseWide(text:string,w?:W):{samples:string[];intervals:Interval[];depth:Float32Array}{
  const rs=rows(text,s=>/^#?chrom\t/i.test(s)),h=rs.shift();
  if(!h||h.c.length<5){w?.push('wide table: header needs chrom, start, end, name and at least one sample');return {samples:[],intervals:[],depth:new Float32Array(0)};}
  const samples=h.c.slice(4).map(s=>s.trim()),ns=samples.length,intervals:Interval[]=[],vals:number[][]=[];
  for(const{n,c}of rs){
    const v=c.slice(4).map(Number);
    if(c.length<4+ns||v.some(x=>!Number.isFinite(x))){w?.push(`line ${n}: bad wide line`);continue;}
    const r=iv(c,n,w,c[3]);if(r){intervals.push(r);vals.push(v);}
  }
  const ni=intervals.length,depth=new Float32Array(ns*ni);
  for(let i=0;i<ni;i++)for(let s=0;s<ns;s++)depth[s*ni+i]=vals[i][s];
  return {samples,intervals,depth};
}
const unq=(s:string)=>s.trim().replace(/^"|"$/g,'');
function attrs(s:string):Map<string,string[]>{
  const m=new Map<string,string[]>(),add=(k:string,v:string)=>{const a=m.get(k);a?a.push(v):m.set(k,[v]);};
  if(/^\s*[\w.-]+=/.test(s)){for(const p of s.split(';')){const i=p.indexOf('=');if(i>0){const k=p.slice(0,i).trim();for(const v of p.slice(i+1).split(','))add(k,dec(unq(v)).trim());}}}
  else for(const p of s.split(';')){const t=p.trim(),i=t.search(/\s/);if(i>0)add(t.slice(0,i),unq(t.slice(i)));}
  return m;
}
interface Tx{id:string;gene:string;ref:string;contig:string;strand:'+'|'-';exons:[number,number][];coding:number;mane:boolean}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parseGenes(text:string,format?:'gtf'|'gff3',w?:W):Map<string,Transcript>{
  const tx=new Map<string,Tx>(),genes=new Map<string,string>(),gff=format?format==='gff3':/^##gff-version\s+3/m.test(text)||/^[^#\n][^\t\n]*(\t[^\t\n]*){7}\t\s*[\w.-]+=/m.test(text);
  const get=(id:string,c:string,st:string,g:string,ref:string)=>{let t=tx.get(id);if(!t){t={id,gene:g,ref,contig:c,strand:st==='-'?'-':'+',exons:[],coding:0,mane:false};tx.set(id,t);}return t;};
  for(const{n,c}of rows(text)){
    const s=Number(c[3]),e=Number(c[4]);
    if(c.length<9||!Number.isInteger(s)||!Number.isInteger(e)||s<1||e<s){w?.push(`line ${n}: bad gene line`);continue;}
    const a=attrs(c[8]),f=c[2],one=(k:string)=>a.get(k)?.[0]||'',mane=(a.get('tag')||[]).some(x=>/^MANE[ _]Select$/.test(x));
    if(gff){
      if(f==='gene'||f==='ncRNA_gene'||f==='pseudogene'){const id=one('ID');if(id)genes.set(id,one('gene_name')||one('Name')||id);continue;}
      if(f==='exon'||f==='CDS'){for(const p of a.get('Parent')||[]){const t=get(p,c[0],c[6],'',one('gene_name'));if(f==='exon')t.exons.push([s-1,e]);else t.coding+=e-s+1;}continue;}
      const id=one('ID');if(id&&/RNA$|^transcript$|^mRNA$|^lnc_RNA$/.test(f)){const t=get(id,c[0],c[6],'',one('gene_name'));t.ref=t.ref||one('gene_name');if(!t.gene)t.gene=one('Parent');if(mane)t.mane=true;}
    }else{
      const id=one('transcript_id'),g=one('gene_name')||one('gene_id');
      if(!id||!g||!(f==='exon'||f==='CDS'||f==='transcript')){continue;}
      const t=get(id,c[0],c[6],g,g);if(mane)t.mane=true;
      if(f==='exon')t.exons.push([s-1,e]);else if(f==='CDS')t.coding+=e-s+1;
    }
  }
  const best=new Map<string,Transcript&{len:number}>();
  for(const t of tx.values()){
    const g=t.ref||genes.get(t.gene)||t.gene;
    if(!g||!t.exons.length){continue;}
    t.exons.sort((x,y)=>x[0]-y[0]);
    const len=t.exons.reduce((q,x)=>q+x[1]-x[0],0),k=g.toUpperCase(),b=best.get(k),
      better=!b||(t.mane!==b.mane?t.mane:t.coding!==b.coding?t.coding>b.coding:len>b.len);
    if(better)best.set(k,{gene:g,id:t.id,contig:t.contig,strand:t.strand,exons:t.exons,mane:t.mane,coding:t.coding,len});
  }
  const o=new Map<string,Transcript>();
  for(const[k,{len,...v}]of best)o.set(k,v);
  return o;
}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export function parsePed(text:string,w?:W):PedRow[]{
  const o:PedRow[]=[],ls=text.split('\n');
  for(let i=0;i<ls.length;i++){
    const s=ls[i].replace(/\r$/,'').trim();if(!s||s[0]==='#')continue;
    const c=s.split(/\s+/),sx=Number(c[4]),af=Number(c[5]);
    if(c.length<6||!Number.isFinite(sx)||!Number.isFinite(af)){w?.push(`line ${i+1}: bad PED line`);continue;}
    o.push({family:c[0],sample:c[1],sex:sx===1||sx===2?sx:0,affected:af===1||af===2?af:0});
  }
  return o;
}
