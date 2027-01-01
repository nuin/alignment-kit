import {createReadStream} from 'node:fs';
import {open} from 'node:fs/promises';
import {basename} from 'node:path';
import {pipeline} from 'node:stream';
import {createGunzip} from 'node:zlib';
import {formatOf} from '../browser/config';
import {LINE_MAX,REFS} from '../formats/limits';
import {vcfSpan} from '../genome/tabix';
import type {Msg} from '../browser/msg';
import {CliError,M,cut} from './msg';
/** @public */
export type PrepFormat='gff3'|'gtf'|'bed'|'bedgraph'|'vcf';
/** @public */
export interface Sorted{format:PrepFormat;header:Uint8Array[];contigs:string[];n:number;line(i:number):Uint8Array;tid:Int32Array;beg:Float64Array;end:Float64Array;warnings:Msg[]}
const FORMATS:PrepFormat[]=['gff3','gtf','bed','bedgraph','vcf'],td=new TextDecoder(),LABEL:Record<PrepFormat,string>={gff3:'GFF3',gtf:'GTF',bed:'BED',bedgraph:'bedGraph',vcf:'VCF'};
const COLS:Record<PrepFormat,[number,number,number,string,string]>={gff3:[0,3,4,'start','end'],gtf:[0,3,4,'start','end'],bed:[0,1,2,'start','end'],bedgraph:[0,1,2,'start','end'],vcf:[0,1,1,'position','position']};
const OPENS=new Set(['bam','cram','fasta','bigwig','bigbed','twobit']),SPAN=2**44,NEED:Record<PrepFormat,number>={gff3:9,gtf:9,bed:3,bedgraph:4,vcf:8};
/** The format of a file name; a # or ? in the name is part of the name, not a URL fragment or query. */
export const fmtOf=(name:string)=>formatOf(name.replace(/[#?]/g,'_'));
/** @public The format from a forced value, the suffix (after .gz or .bgz), then the first line. */
export function detect(path:string,first:string,forced?:PrepFormat,out='out'):PrepFormat{
  const f=basename(path);if(forced){if(!FORMATS.includes(forced))throw new CliError(M.format(forced,out,OPENS.has(forced)?path:undefined));return forced;}
  const s=fmtOf(f);if(s){if(!FORMATS.includes(s as PrepFormat))throw new CliError(M.format(s,out,path));return s as PrepFormat;}
  const h=first.replace(/^﻿/,'');if(/^##gff-version/.test(h))return 'gff3';if(/^##fileformat=VCF/i.test(h))return 'vcf';
  throw new CliError(M.needFormat(path,out));
}
/** @public Output file name: the base name with `.gz` or `.bgz`; a name with no format suffix gets `.<format>` after its last extension is dropped. */
export function outName(path:string,f:PrepFormat,ext:'gz'|'bgz'):string{
  const b=basename(path);return `${fmtOf(b)?b.replace(/\.b?gz$/i,''):`${b.replace(/\.[^.]*$/,'')}.${f}`}.${ext}`;
}
const grow=<T extends Int32Array|Float64Array>(a:T,n:number):T=>{if(n<a.length)return a;const b=new (a.constructor as new(n:number)=>T)(a.length*2);b.set(a);return b;};
async function bytes(path:string):Promise<{it:AsyncIterable<Uint8Array>;gz:boolean}>{
  const h=await open(path,'r'),m=Buffer.alloc(2);try{await h.read(m,0,2,0);}finally{await h.close();}
  const r=createReadStream(path);if(m[0]!==0x1f||m[1]!==0x8b)return {it:r,gz:false};
  const g=createGunzip();pipeline(r,g,()=>{});return {it:g,gz:true};
}
/** @public Reads the input, drops what prep does not keep and sorts by contig number, start and input order. */
/** `shown` is the path as typed and `out` the -o value; the messages and their commands use them. The format comes from --format or the suffix before the file is read. */
export async function readSorted(path:string,o:{format?:PrepFormat;maxBytes:number;shown?:string;out?:string}):Promise<Sorted>{
  const file=o.shown??basename(path),abs=o.shown??path,out=o.out??'out';let format:PrepFormat|undefined=o.format||fmtOf(basename(path))?detect(file,'',o.format,out):undefined;
  let gz=false;const L0=(n:number,c:string)=>M.line(file,n,c,gz);
  const chunks:Uint8Array[]=[];let co=new Int32Array(1024),of=new Int32Array(1024),ln=new Int32Array(1024),n=0,total=0,pend:Uint8Array[]=[],plen=0;
  const add=(c:number,off:number,len:number)=>{
    if(len>LINE_MAX)throw new CliError(L0(n+1,`line is ${len.toLocaleString('en-US')} bytes; prep reads lines of at most 16 MiB`));
    co=grow(co,n);of=grow(of,n);ln=grow(ln,n);co[n]=c;of[n]=off;ln[n]=len;n++;
  };
  // Strip a CR at the end of a line; a BOM at the start of the file is skipped by the first line.
  const put=(c:number,off:number,len:number)=>{const b=chunks[c];if(len&&b[off+len-1]===13)len--;if(n===0&&len>=3&&b[off]===0xef&&b[off+1]===0xbb&&b[off+2]===0xbf){off+=3;len-=3;}add(c,off,len);};
  try{const b=await bytes(path);gz=b.gz;for await(const raw of b.it){
    if(!format){const k=raw.indexOf(10);format=detect(file,td.decode(raw.subarray(0,k<0?Math.min(raw.length,4096):k)),undefined,out);}
    total+=raw.length;if(total>o.maxBytes)throw new CliError(M.tooLarge(file,o.maxBytes,format));
    let s=0;const k=raw.indexOf(10,s);
    if(plen&&k>=0){pend.push(raw.subarray(0,k));plen+=k;chunks.push(Buffer.concat(pend));pend=[];plen=0;put(chunks.length-1,0,chunks[chunks.length-1].length);s=k+1;}
    else if(plen){pend.push(raw);plen+=raw.length;if(plen>LINE_MAX)add(0,0,plen);continue;}
    const c=chunks.length;chunks.push(raw);let e:number;
    while(s<raw.length&&(e=raw.indexOf(10,s))>=0){put(c,s,e-s);s=e+1;}
    if(s<raw.length){pend=[raw.subarray(s)];plen=raw.length-s;if(plen>LINE_MAX)add(0,0,plen);}
  }}catch(e){
    if(e instanceof CliError)throw e;const c=(e as NodeJS.ErrnoException)?.code??'';
    if(c==='ENOENT')throw new CliError(M.noFile(abs));if(/^E[A-Z0-9]+$/.test(c))throw new CliError(M.noRead(abs,c,out));
    if(c.startsWith('Z_'))throw new CliError(M.badGzip(abs,(e as Error).message));throw e;
  }
  if(plen){chunks.push(Buffer.concat(pend));put(chunks.length-1,0,plen);}
  const L=(i:number)=>chunks[co[i]].subarray(of[i],of[i]+ln[i]);
  format??=detect(file,n?td.decode(L(0)):'',undefined,out);const [cc,sc,ec,sn,en]=COLS[format],need=NEED[format],lab=LABEL[format];
  const header:Uint8Array[]=[],warnings:Msg[]=[],cnt={'### lines':0,'##FASTA section':0,'track lines':0,'browser lines':0},rank=new Map<string,number>();
  const di=new Int32Array(n);let m=0,fasta=false;
  for(let i=0;i<n;i++){
    const l=L(i);if(!l.length)continue;
    if(fasta){cnt['##FASTA section']++;continue;}
    if(l[0]===35){
      if(format!=='bed'&&format!=='bedgraph'&&l[1]===35&&l[2]===35&&l.length===3){cnt['### lines']++;continue;}
      if((format==='gff3'||format==='gtf')&&td.decode(l).trim()==='##FASTA'){fasta=true;cnt['##FASTA section']++;continue;}
      header.push(l);if(format==='vcf'){const r=/^##contig=<ID=([^,>]+)/.exec(td.decode(l));if(r&&!rank.has(r[1]))rank.set(r[1],rank.size);}continue;
    }
    if(l[0]===116||l[0]===98){const t=td.decode(l);if(/^track(\s|$)/.test(t)){cnt['track lines']++;continue;}if(/^browser(\s|$)/.test(t)){cnt['browser lines']++;continue;}}
    di[m++]=i;
  }
  for(const k of Object.keys(cnt) as (keyof typeof cnt)[])if(cnt[k])warnings.push(M.dropped(file,k,cnt[k],gz));
  const ids=new Map<string,number>(),names:string[]=[],tid0=new Int32Array(m),beg0=new Float64Array(m),end0=new Float64Array(m);
  const num=(f:string[],c:number,i:number,w:string)=>{const v=f[c];if(!/^\d+$/.test(v))throw new CliError(L0(i+1,`column ${c+1} is "${cut(v)}"; ${lab} ${w} must be a whole number`));return +v;};
  for(let j=0;j<m;j++){
    const i=di[j],f=td.decode(L(i)).split('\t');
    if(f.length<need)throw new CliError(L0(i+1,`line has ${f.length} ${f.length===1?'column':'columns'}; ${lab} needs ${need}, separated by tabs`));
    let b:number,e:number;
    if(format==='vcf'){num(f,sc,i,sn);[b,e]=vcfSpan(f);}else{b=num(f,sc,i,sn);e=num(f,ec,i,en);if(format==='gff3'||format==='gtf'){if(b<1)throw new CliError(L0(i+1,`column ${sc+1} is "${cut(f[sc])}"; ${lab} start must be at least 1`));b--;}}
    let t=ids.get(f[cc]);
    if(t===undefined){if(names.length>=REFS)throw new CliError(L0(i+1,`more than ${REFS.toLocaleString('en-US')} contigs; prep reads at most 1,000,000`));t=names.length;ids.set(f[cc],t);names.push(f[cc]);}
    if(b<0)throw new CliError(L0(i+1,`column ${sc+1} is "${cut(f[sc])}"; ${lab} ${sn} must be at least 1`));
    e=Math.max(e,b+1);if(!(e<SPAN))throw new CliError(L0(i+1,`the record ends at ${e.toLocaleString('en-US')}; prep indexes ends up to 17,592,186,044,415 (2^44 minus 1)`));
    tid0[j]=t;beg0[j]=b;end0[j]=e;
  }
  const ord=names.map((_,k)=>k).sort((a,b)=>(rank.get(names[a])??1/0)-(rank.get(names[b])??1/0)||a-b),map=new Int32Array(names.length);ord.forEach((k,r)=>{map[k]=r;});
  for(let j=0;j<m;j++)tid0[j]=map[tid0[j]];
  const idx=Int32Array.from({length:m},(_,j)=>j).sort((a,b)=>tid0[a]-tid0[b]||beg0[a]-beg0[b]||a-b);
  const sc2=new Int32Array(m),so=new Int32Array(m),sl=new Int32Array(m),tid=new Int32Array(m),beg=new Float64Array(m),end=new Float64Array(m);
  for(let r=0;r<m;r++){const j=idx[r],i=di[j];sc2[r]=co[i];so[r]=of[i];sl[r]=ln[i];tid[r]=tid0[j];beg[r]=beg0[j];end[r]=end0[j];}
  return {format,header,contigs:ord.map(k=>names[k]),n:m,line:i=>chunks[sc2[i]].subarray(so[i],so[i]+sl[i]),tid,beg,end,warnings};
}

/** A VCF header can supply assembly lengths, unlike a tabix index alone. */
export const vcfLength=(line:string)=>line.startsWith('##contig=<')&&/[<,]\s*ID=[^,>]+/.test(line)&&/[<,]\s*length="?\d+"?[,>]/.test(line);
