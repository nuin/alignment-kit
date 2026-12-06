export type VirtualOffset={block:number;offset:number};
export interface BlockSource{read(start:number,end:number):Promise<Uint8Array>}
export const isGzip=(b:Uint8Array):boolean=>b.length>1&&b[0]===0x1f&&b[1]===0x8b;
/** One array holding `parts` in order; a single part comes back as is. */
export const concat=(parts:Uint8Array[]):Uint8Array=>{if(parts.length===1)return parts[0];const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let o=0;for(const x of parts){out.set(x,o);o+=x.length;}return out;};
/** Thrown when `inflate` is given a cap and the output would pass it. */
export class InflateCapError extends Error{constructor(cap:number){super(`gzip: output passes the cap of ${cap} bytes`);this.name='InflateCapError';}}
/** Inflates `b`; stops and throws once the output passes `cap` bytes. */
export async function run(fmt:'gzip'|'deflate-raw'|'deflate',b:Uint8Array,cap=Infinity):Promise<Uint8Array> {
  try{
    const rd=new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream(fmt)).getReader(),ch:Uint8Array[]=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap){await rd.cancel().catch(()=>{});throw fmt==='gzip'?new InflateCapError(cap):new Error(`block inflates past its ISIZE of ${cap} bytes`);}ch.push(value);}
    return ch.length?concat(ch):new Uint8Array(0);
  }catch(e){if(e instanceof InflateCapError)throw e;throw new Error(`${fmt==='gzip'?'gzip':'BGZF'}: ${(e as Error).message||'corrupt data'}`);}
}
/** Total size of the BGZF block at `p` (BSIZE+1), 0 when the bytes there are not a BGZF header; throws when the block is cut short. */
export function blockSize(b:Uint8Array,p:number):number {
  if(b.length-p<18)throw new Error('BGZF: truncated block header');
  if(b[p]!==0x1f||b[p+1]!==0x8b||b[p+2]!==8||!(b[p+3]&4))return 0;
  const xlen=b[p+10]|b[p+11]<<8;let q=p+12;const end=q+xlen;
  while(q+4<=end){const len=b[q+2]|b[q+3]<<8;if(b[q]===66&&b[q+1]===67&&len===2){const sz=(b[q+4]|b[q+5]<<8)+1;if(p+sz>b.length)throw new Error('BGZF: truncated block');return sz;}q+=4+len;}
  return 0;
}
export async function block(b:Uint8Array,p:number,sz:number):Promise<Uint8Array> {
  const xlen=b[p+10]|b[p+11]<<8,isize=(b[p+sz-4]|b[p+sz-3]<<8|b[p+sz-2]<<16|b[p+sz-1]<<24)>>>0;
  if(isize>65536)throw new Error(`BGZF: block ISIZE ${isize} is above 65536`);
  const out=await run('deflate-raw',b.subarray(p+12+xlen,p+sz-8),isize);
  if(out.length!==isize)throw new Error('BGZF: block size mismatch');return out;
}
/** Inflates gzip of any kind: BGZF block by block, other gzip through DecompressionStream. Bytes that are not gzip come back unchanged. With `cap`, output past that many bytes throws InflateCapError; BGZF input is checked by its summed ISIZE and its block count (at most cap/4096+64) before any block inflates, and its blocks inflate 8 at a time. */
export async function inflate(b:Uint8Array,cap=Infinity):Promise<Uint8Array> {
  if(!isGzip(b))return b;
  if(!blockSize(b,0))return run('gzip',b,cap);
  const at:[number,number][]=[];let n=0,o:Uint8Array[]=[];
  for(let p=0;p<b.length;){const sz=blockSize(b,p);if(!sz)throw new Error('BGZF: bad block header');n+=(b[p+sz-4]|b[p+sz-3]<<8|b[p+sz-2]<<16|b[p+sz-1]<<24)>>>0;if(n>cap||at.length>=cap/4096+64)throw new InflateCapError(cap);at.push([p,sz]);p+=sz;}
  for(let i=0;i<at.length;)o=o.concat(await Promise.all(at.slice(i,i+=cap<1/0?8:cap).map(([p,sz])=>block(b,p,sz))));
  return concat(o);
}
/** Bytes from virtual offset `start` up to (not including) `end`. Blocks are 64 KiB at most, so one read covers the range. */
export async function readBgzfRange(src:BlockSource,start:VirtualOffset,end:VirtualOffset):Promise<Uint8Array> {
  const b=await src.read(start.block,end.block+65536),parts:Uint8Array[]=[];
  for(let p=0;p<b.length;){
    const at=start.block+p;if(at>end.block||(at===end.block&&!end.offset))break;
    const sz=blockSize(b,p);if(!sz)throw new Error('BGZF: bad block header');
    let d=await block(b,p,sz);if(at===end.block)d=d.subarray(0,end.offset);if(at===start.block)d=d.subarray(start.offset);
    parts.push(d);p+=sz;
  }
  return concat(parts);
}
