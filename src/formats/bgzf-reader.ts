import {block,blockSize,type VirtualOffset} from '../genome/bgzf';
import {abortError,BrowserTrackError,FIX,isAbort} from './errors';
import {budget,QUERY_BYTES,take} from './limits';
import type {BlockCache,Reader} from './source';
import type {QueryOptions} from './types';
const BMAX=65536;
const cap=()=>new BrowserTrackError('too-large',`A BGZF read without a budget passed the ${QUERY_BYTES} byte query cap.`,FIX.tooLarge);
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
      if(hit&&known)return {d:hit,sz:known};
      const b=await this.r.read(off,off+BMAX,o?.signal);if(!b.length)return undefined;
      const sz=blockSize(b,0);if(!sz)fail();
      const d=hit??await block(b,0,sz);this.cache.set(k,d);if(this.sizes.size>=1<<16)this.sizes.clear();this.sizes.set(k,sz);return {d,sz};
    }catch(e){return fmt(e,off);}
  }
  /** Bytes from virtual offset `start` up to, not including, `end`. */
  async read(start:VirtualOffset,end:VirtualOffset,o?:QueryOptions):Promise<Uint8Array>{
    const parts:Uint8Array[]=[],bd=o?.budget??budget();let off=start.block;
    while(off<end.block||(off===end.block&&end.offset)){
      const x=await this.blk(off,o);if(!x)break;let d=x.d;
      if(off===end.block)d=d.subarray(0,end.offset);if(off===start.block)d=d.subarray(start.offset);
      const n=take(bd,d.length);if(n<d.length){if(!o?.budget)throw cap();parts.push(d.subarray(0,n));break;}
      parts.push(d);off+=x.sz;
    }
    return cat(parts);
  }
  /** Up to `n` inflated bytes starting `skip` bytes into the block at compressed offset `block`. */
  async span(block:number,skip:number,n:number,o?:QueryOptions):Promise<Uint8Array>{
    const parts:Uint8Array[]=[],bd=o?.budget??budget();let got=0,off=block;
    while(got<n){
      const x=await this.blk(off,o);if(!x)break;let d=x.d;if(skip){d=d.subarray(Math.min(skip,d.length));skip=Math.max(0,skip-x.d.length);}
      d=d.subarray(0,n-got);const k=take(bd,d.length);if(k<d.length){if(!o?.budget)throw cap();parts.push(d.subarray(0,k));break;}
      parts.push(d);got+=d.length;off+=x.sz;
    }
    return cat(parts);
  }
}
const fail=():never=>{throw new Error('Bad BGZF block header');};
/** The result may share memory with the block cache: callers must not modify it. */
const cat=(p:Uint8Array[]):Uint8Array=>{if(p.length===1)return p[0];const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let i=0;for(const x of p){o.set(x,i);i+=x.length;}return o;};
