import {BgzfReader} from './bgzf-reader';
import {BrowserTrackError,fileName,FIX,noContig} from './errors';
import {locate,parseGzi,type GziEntry} from './gzi';
import {QUERY_BYTES} from './limits';
import {once} from './once';
import {quota,take} from './quota';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig,QueryOptions} from './types';
interface Fai extends Contig{off:number;lb:number;lw:number}
const dec=new TextDecoder();
const slurp=async(r:Reader)=>r.read(0,await r.size());
/** Random-access FASTA through a .fai, plain or bgzip-compressed with a .gzi. Ranges are 0-based half-open. */
export class IndexedFasta{
  private src:Input;private r:Reader;private fai:(sig?:AbortSignal)=>Promise<Map<string,Fai>>;private gz:(sig?:AbortSignal)=>Promise<{b:BgzfReader;g:GziEntry[]}|undefined>;
  constructor(fa:Input,fai:Input,gzi?:Input,o:OpenOptions={}){this.src=fa;
    this.r=open(fa,o);const fr=open(fai,o);
    this.fai=once(async()=>{
      const m=new Map<string,Fai>();
      for(const l of dec.decode(await slurp(fr)).split('\n')){const f=l.replace(/\r$/,'').split('\t');if(f.length<5)continue;const [n,len,off,lb,lw]=[f[0],+f[1],+f[2],+f[3],+f[4]];
        if(![len,off,lb,lw].every(Number.isSafeInteger)||len<0||off<0||lb<=0||lw<lb||lw-lb>2)throw new BrowserTrackError('format',`Bad .fai line for ${n}.`,FIX.format);m.set(n,{name:n,length:len,off,lb,lw});}
      return m;
    });
    this.gz=once(async()=>{
      const h=await this.r.read(0,2);if(h[0]!==0x1f||h[1]!==0x8b)return undefined;
      if(!gzi)throw new BrowserTrackError('no-index','This FASTA is bgzip-compressed and no .gzi index was given.',FIX.noIndex(fileName(this.src),'fasta'));
      return {b:new BgzfReader(this.r,o.blocks??new BlockCache()),g:parseGzi(await slurp(open(gzi,o)))};
    });
  }
  async contigs(sig?:AbortSignal):Promise<Contig[]>{return [...(await this.fai(sig)).values()].map(c=>({name:c.name,length:c.length}));}
  async seq(contig:string,start:number,end:number,o:QueryOptions={}):Promise<string>{
    const m=await this.fai(o.signal),c=m.get(contig);
    if(!c)throw noContig(contig,this.src,m.keys());
    start=Math.max(0,start);end=Math.min(c.length,end);if(end<=start)return '';
    end=start+take(quota(o.budget),end-start);if(end<=start)return '';
    const at=(p:number)=>c.off+Math.floor(p/c.lb)*c.lw+p%c.lb,a=at(start),z=at(end-1)+1;
    if(z-a>QUERY_BYTES)throw new BrowserTrackError('too-large',`${contig}:${start}-${end} spans ${z-a} bytes of FASTA, above the ${QUERY_BYTES} byte query cap.`,FIX.query);
    const z0=await this.gz(o.signal);
    let raw:Uint8Array;
    // The query budget was charged per base above; the byte span is bounded by the check above, so the span gets a budget of exactly its size.
    // The plan of a bgzip read runs from the first block to the start of the block after the last one (the file size after the final block).
    if(z0){const e=locate(z0.g,a);if(o.progress)o.progress.plan((z0.g[z0.g.indexOf(locate(z0.g,z-1))+1]?.c??await this.r.size(o.signal))-e.c);raw=await z0.b.span(e.c,a-e.u,z-a,{signal:o.signal,budget:{bytes:z-a,records:0,truncated:false},progress:o.progress});}else{o.progress?.plan(z-a);raw=await this.r.read(a,z,o.signal);o.progress?.got(raw.length);}
    const out=new Uint8Array(raw.length);let n=0;for(const x of raw)if(x!==10&&x!==13)out[n++]=x;
    return dec.decode(out.subarray(0,n));
  }
}
