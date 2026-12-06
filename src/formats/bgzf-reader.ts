import {block,blockSize,concat,type VirtualOffset} from '../genome/bgzf';
import {abortError,BrowserTrackError,FIX,isAbort} from './errors';
import {quota,take} from './quota';
import type {BlockCache,Reader} from './source';
import type {QueryOptions} from './types';
const BMAX=65536;
const fmt=(e:unknown,at:number):never=>{if(e instanceof BrowserTrackError||isAbort(e))throw e;throw new BrowserTrackError('format',`${(e as Error).message||'Corrupt BGZF data'} at byte ${at}.`,FIX.format);};
/** Inflates BGZF blocks from a Reader through a shared block cache; each block is read, inflated and cached once. */
export class BgzfReader{
  private sizes=new Map<string,number>();
  constructor(private r:Reader,private cache:BlockCache){}
  /** The inflated block at compressed offset `off` and its compressed size; undefined at the end of the file. Charges no budget. */
  async blk(off:number,o?:QueryOptions):Promise<{d:Uint8Array;sz:number}|undefined>{
    if(o?.signal?.aborted)throw abortError();
    const k=`${this.r.key}:${off}`;
    try{
      const hit=this.cache.get(k),known=this.sizes.get(k);
      if(hit&&known){o?.progress?.got(known);return {d:hit,sz:known};}
      const b=await this.r.read(off,off+BMAX,o?.signal);if(!b.length)return undefined;
      const sz=blockSize(b,0);if(!sz)fail();
      const d=hit??await block(b,0,sz);this.cache.set(k,d);if(this.sizes.size>=1<<16)this.sizes.clear();this.sizes.set(k,sz);o?.progress?.got(sz);return {d,sz};
    }catch(e){return fmt(e,off);}
  }
  /** Bytes from virtual offset `start` up to, not including, `end`. A caller's budget truncates; without one, passing the query cap throws too-large. The result may share memory with the block cache: callers must not modify it. */
  async read(start:VirtualOffset,end:VirtualOffset,o?:QueryOptions):Promise<Uint8Array>{
    const parts:Uint8Array[]=[],bd=quota(o?.budget);let off=start.block;
    while(off<end.block||(off===end.block&&end.offset)){
      const x=await this.blk(off,o);if(!x)break;let d=x.d;
      if(off===end.block)d=d.subarray(0,end.offset);if(off===start.block)d=d.subarray(start.offset);
      const n=take(bd,d.length);if(n<d.length){parts.push(d.subarray(0,n));break;}
      parts.push(d);off+=x.sz;
    }
    return concat(parts);
  }
  /** Up to `n` inflated bytes starting `skip` bytes into the block at compressed offset `block`; budget as in `read`. */
  async span(block:number,skip:number,n:number,o?:QueryOptions):Promise<Uint8Array>{
    const parts:Uint8Array[]=[],bd=quota(o?.budget);let got=0,off=block;
    while(got<n){
      const x=await this.blk(off,o);if(!x)break;let d=x.d;if(skip){d=d.subarray(Math.min(skip,d.length));skip=Math.max(0,skip-x.d.length);}
      d=d.subarray(0,n-got);const k=take(bd,d.length);if(k<d.length){parts.push(d.subarray(0,k));break;}
      parts.push(d);got+=d.length;off+=x.sz;
    }
    return concat(parts);
  }
}
/** The file bytes between the first blocks of each chunk's ends: what a query of `chunks` plans to read, short of each last block. */
export const chunkSpan=(chunks:{start:VirtualOffset;end:VirtualOffset}[]):number=>chunks.reduce((n,c)=>n+Math.max(0,c.end.block-c.start.block),0);
const fail=():never=>{throw new Error('Bad BGZF block header');};
