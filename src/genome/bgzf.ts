export type VirtualOffset={block:number;offset:number};
export interface BlockSource{read(start:number,end:number):Promise<Uint8Array>}
export const isGzip=(b:Uint8Array):boolean=>b.length>1&&b[0]===0x1f&&b[1]===0x8b;
async function run(fmt:'gzip'|'deflate-raw',b:Uint8Array):Promise<Uint8Array> {
  try{return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream(fmt))).arrayBuffer());}
  catch(e){throw new Error(`${fmt==='gzip'?'gzip':'BGZF'}: ${(e as Error).message||'corrupt data'}`);}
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
  const xlen=b[p+10]|b[p+11]<<8,out=await run('deflate-raw',b.subarray(p+12+xlen,p+sz-8));
  if(out.length!==(b[p+sz-4]|b[p+sz-3]<<8|b[p+sz-2]<<16|b[p+sz-1]<<24)>>>0)throw new Error('BGZF: block size mismatch');return out;
}
const concat=(parts:Uint8Array[]):Uint8Array=>{const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let o=0;for(const x of parts){out.set(x,o);o+=x.length;}return out;};
/** Inflates gzip of any kind: BGZF block by block, other gzip through DecompressionStream. Bytes that are not gzip come back unchanged. */
export async function inflate(b:Uint8Array):Promise<Uint8Array> {
  if(!isGzip(b))return b;
  if(!blockSize(b,0))return run('gzip',b);
  const jobs:Promise<Uint8Array>[]=[];
  for(let p=0;p<b.length;){const sz=blockSize(b,p);if(!sz)throw new Error('BGZF: bad block header');jobs.push(block(b,p,sz));p+=sz;}
  return concat(await Promise.all(jobs));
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
