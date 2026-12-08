import {abortError,BrowserTrackError,fileName,isAbort} from '../formats/errors';
import {open,type Input,type OpenOptions,type Reader} from '../formats/source';
import {inflate,isGzip} from '../genome/bgzf';
import {badIdx,err,idxHtml,namesUnavailable} from './msg';
/** Where the gene-name index comes from: a URL, or an object with a URL or File and an optional index. The index of a URL defaults to that URL with `.idx` after its path. `local` is the file name of a names file of a session file, which the page must open again. */
export type NamesConfig=string|{url?:string;file?:File;index?:string|File;local?:string};
export const NAMES={HEAD:'#gb-names',VERSION:1,BLOCK:65280,IDX_BYTES:16777216,IDX_LINES:1e6,IDX_LINE:1000,NAME:200,BLOCKS:4,LIMIT:100};
export interface NameLine{key:string;name:string;contig:string;start:number;end:number;type:string;file:string}
/** @public */
export interface IdxBlock{key:string;off:number;size:number}
export interface NameIdx{blocks:IdxBlock[];names:number}
/** ASCII A to Z to a to z; every other character stays. */
export const fold=(s:string):string=>s.replace(/[A-Z]/g,c=>String.fromCharCode(c.charCodeAt(0)+32));
// UTF-16 order differs from UTF-8 byte order only for surrogates against U+E000 to U+FFFF; moving surrogates above that range fixes it.
const rk=(c:number)=>c>=0xd800?c>=0xe000?c-0x800:c+0x2000:c;
/** Compares by UTF-8 bytes, which equals code point order. */
export function cmpKey(a:string,b:string):number{
  const n=Math.min(a.length,b.length);
  for(let i=0;i<n;i++){const x=a.charCodeAt(i),y=b.charCodeAt(i);if(x!==y)return rk(x)-rk(y);}
  return a.length-b.length;
}
const int=(s:string)=>/^\d+$/.test(s)?+s:NaN;
/** One name line of 7 tab-separated columns; undefined when the count or a number is wrong. */
export function parseLine(l:string):NameLine|undefined{
  const f=l.split('\t');if(f.length!==7)return undefined;
  const start=int(f[3]),end=int(f[4]);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end))return undefined;
  return {key:f[0],name:f[1],contig:f[2],start,end,type:f[5],file:f[6]};
}
export const formatLine=(n:Omit<NameLine,'key'>):string=>`${fold(n.name)}\t${n.name}\t${n.contig}\t${n.start}\t${n.end}\t${n.type}\t${n.file}`;
const te=new TextEncoder(),bad0=(n:number,cause:string,f?:string):BrowserTrackError=>err('format',badIdx(n,cause,f),'names');
/** Reads the text of `names.tsv.bgz.idx`; throws a `format` error that names the line, and the file when `file` is given. */
export function parseIdx(text:string,file?:string):NameIdx{
  const bad=(n:number,cause:string)=>bad0(n,cause,file);
  const ls=text.split('\n');if(ls[ls.length-1]==='')ls.pop();for(let i=0;i<ls.length;i++)if(ls[i].endsWith('\r'))ls[i]=ls[i].slice(0,-1);
  if(ls.length>NAMES.IDX_LINES+1)throw bad(NAMES.IDX_LINES+2,`the index has more than ${NAMES.IDX_LINES.toLocaleString('en-US')} lines`);
  const h=ls[0]?.split('\t');
  if(!h||h[0]!==NAMES.HEAD||h.length!==4)throw bad(1,`the first line is not "${NAMES.HEAD}", a version, a block count and a name count separated by tabs`);
  if(int(h[1])!==NAMES.VERSION)throw bad(1,`version is "${h[1]}"; this reader opens version ${NAMES.VERSION}`);
  const nb=int(h[2]),names=int(h[3]);if(!Number.isSafeInteger(nb)||!Number.isSafeInteger(names))throw bad(1,`block count "${h[2]}" and name count "${h[3]}" must be whole numbers`);
  if(nb!==ls.length-1)throw bad(1,`header says ${nb} ${nb===1?'block':'blocks'}; the file has ${ls.length-1} block ${ls.length===2?'line':'lines'}`);
  const blocks:IdxBlock[]=[];
  for(let i=1;i<ls.length;i++){
    const f=ls[i].split('\t'),off=int(f[1]),size=int(f[2]);
    if(ls[i].length>NAMES.IDX_LINE||ls[i].length*3>NAMES.IDX_LINE&&te.encode(ls[i]).length>NAMES.IDX_LINE)throw bad(i+1,`line is longer than ${NAMES.IDX_LINE} bytes`);
    if(f.length!==3||!Number.isSafeInteger(off)||!Number.isSafeInteger(size)||!size)throw bad(i+1,`needs a key, a block offset and a block size separated by tabs; got "${ls[i].slice(0,40)}"`);
    const p=blocks[blocks.length-1];
    if(p&&cmpKey(f[0],p.key)<0)throw bad(i+1,`key "${f[0].slice(0,40)}" is below the key "${p.key.slice(0,40)}" on line ${i}; block keys must be in byte order`);
    if(p&&off<p.off)throw bad(i+1,`offset ${off} is below the offset ${p.off} on line ${i}; block offsets must rise`);
    blocks.push({key:f[0],off,size});
  }
  return {blocks,names};
}
/** The last block whose first key is below `k`, else 0: a key can start in the block before the first block that holds it. */
export function startBlock(idx:NameIdx,k:string):number{
  let lo=0,hi=idx.blocks.length;
  while(lo<hi){const m=lo+hi>>1;if(cmpKey(idx.blocks[m].key,k)<0)lo=m+1;else hi=m;}
  return Math.max(0,lo-1);
}
/** The index URL: `.idx` after the path, the query kept. */
export const idxUrl=(u:string):string=>{const i=u.search(/[?#]/);return i<0?`${u}.idx`:`${u.slice(0,i)}.idx${u.slice(i)}`;};
const td=new TextDecoder(),ISIZE=65536;
/**
 * Reads `names.tsv.bgz` through its `.idx`. The `.idx` loads on the first search and is kept; a `format` failure is kept too, and any other failure (http, cors, redirect, no-range, abort) is tried again on the next search. Each failure is a `BrowserTrackError` with `trackId` `names`.
 */
export class NameIndex{
  private d:Reader;private x:Reader;private idx?:Promise<NameIdx>;private file:string;private ifile:string;private iurl:string;
  constructor(data:Input,index:Input,o?:OpenOptions){this.d=open(data,o);this.x=open(index,o);this.file=fileName(data);this.ifile=fileName(index);this.iurl=typeof index==='string'||index instanceof URL?String(index):this.ifile;}
  private bad(cause:string):BrowserTrackError{return err('format',namesUnavailable(this.file,cause),'names');}
  private load():Promise<NameIdx>{
    if(this.idx)return this.idx;
    const p=this.idx=(async()=>{
      const b=await this.x.read(0,NAMES.IDX_BYTES+1);if(b.length>NAMES.IDX_BYTES)throw this.bad('its .idx file is larger than 16 MiB');
      if(b[0]===60)throw err('format',idxHtml(this.ifile,this.iurl),'names');
      return parseIdx(td.decode(b),this.ifile);
    })();
    // Only a file that is wrong stays wrong; a host that was down gets another try.
    p.catch(e=>{if(!(e instanceof BrowserTrackError&&e.code==='format')&&this.idx===p)this.idx=undefined;});
    return p;
  }
  /** Lines whose key starts with `q`, trimmed and folded: equal keys first, then the rest in file order, at most `limit` (1 to 100). Reads the block before the first key at or above `q` alone, and the next blocks whose first key starts with `q` (at most 3 more, adjacent ones as one range) only while fewer than `limit` lines matched. */
  async search(q:string,limit:number,signal?:AbortSignal):Promise<NameLine[]>{
    const k=fold(q.trim()),n=Math.min(NAMES.LIMIT,Math.max(1,Math.floor(limit)||1)),out:NameLine[]=[];if(!k)return out;
    try{
      const {blocks}=await this.load();if(signal?.aborted)throw abortError();
      const a=startBlock({blocks,names:0},k);let z=a+1;
      if(!blocks.length||cmpKey(blocks[a].key,k)>0&&!blocks[a].key.startsWith(k))return out;
      while(z<blocks.length&&z-a<NAMES.BLOCKS&&blocks[z].key.startsWith(k))z++;
      for(let i=a;i<z;i++)if(blocks[i].size>ISIZE)throw err('format',badIdx(i+2,`block size ${blocks[i].size} is above ${ISIZE}`,this.ifile),'names');
      for(let i=a,j:number;i<z;i=j){
        for(j=i+1;j<z&&i>a&&blocks[j].off===blocks[j-1].off+blocks[j-1].size;j++);
        const o=blocks[i].off,b=await this.d.read(o,blocks[j-1].off+blocks[j-1].size,signal);
        for(let m=i;m<j;m++){
          const at=`block ${m+1} at byte ${blocks[m].off}`,s=b.subarray(blocks[m].off-o,blocks[m].off-o+blocks[m].size);let t:Uint8Array;
          if(s.length<blocks[m].size)throw this.bad(`${at} ends before its ${blocks[m].size} bytes`);
          if(!isGzip(s))throw this.bad(`${at} is not gzip data`);
          try{t=await inflate(s,ISIZE);}catch(e){throw this.bad(`${at}: ${(e as Error)?.message||String(e)}`);}
          if(signal?.aborted)throw abortError();
          for(const l of td.decode(t).split('\n')){
            if(!l)continue;const r=parseLine(l);if(!r)throw this.bad(`${at} has a line without 7 columns and whole-number positions`);
            if(r.key.startsWith(k)){out.push(r);if(out.length>=n)return out;}else if(cmpKey(r.key,k)>0)return out;
          }
        }
      }
      return out;
    }catch(e){
      if(isAbort(e))throw e;if(e instanceof BrowserTrackError){e.trackId??='names';throw e;}
      throw this.bad((e as Error)?.message||String(e));
    }
  }
}
