import {BrowserTrackError} from '../formats/errors';
import {err,MSG} from './msg';
/** Where the gene-name index comes from: a URL, or an object with a URL or File and an optional index. */
export type NamesConfig=string|{url?:string;file?:File;index?:string|File};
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
const te=new TextEncoder(),bad=(n:number,cause:string):BrowserTrackError=>err('format',MSG.badIdx(n,cause),'names');
/** Reads the text of `names.tsv.bgz.idx`; throws a `format` error that names the line. */
export function parseIdx(text:string):NameIdx{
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
