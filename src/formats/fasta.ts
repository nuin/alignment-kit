import {BgzfReader} from './bgzf-reader';
import {BrowserTrackError,FIX} from './errors';
import {locate,parseGzi,type GziEntry} from './gzi';
import {budget,QUERY_BYTES,take} from './limits';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig,QueryOptions} from './types';
interface Fai extends Contig{off:number;lb:number;lw:number}
const dec=new TextDecoder();
export const slurp=async(r:Reader,sig?:AbortSignal)=>r.read(0,await r.size(sig),sig);
/** Random-access FASTA through a .fai, plain or bgzip-compressed with a .gzi. Ranges are 0-based half-open. */
export class IndexedFasta{
  private r:Reader;private fai:Promise<Map<string,Fai>>;private gz?:Promise<{b:BgzfReader;g:GziEntry[]}|undefined>;
  constructor(fa:Input,fai:Input,private gzi?:Input,private o:OpenOptions={}){
    this.r=open(fa,o);const fr=open(fai,o);
    this.fai=slurp(fr).then(b=>{
      const m=new Map<string,Fai>();
      for(const l of dec.decode(b).split('\n')){const f=l.replace(/\r$/,'').split('\t');if(f.length<5)continue;const [n,len,off,lb,lw]=[f[0],+f[1],+f[2],+f[3],+f[4]];
        if(![len,off,lb,lw].every(Number.isSafeInteger)||len<0||off<0||lb<=0||lw<lb||lw-lb>2)throw new BrowserTrackError('format',`Bad .fai line for ${n}.`,FIX.format);m.set(n,{name:n,length:len,off,lb,lw});}
      return m;
    });
    this.fai.catch(()=>{});
  }
  async contigs():Promise<Contig[]>{return [...(await this.fai).values()].map(c=>({name:c.name,length:c.length}));}
  private async z(){
    return this.gz??=(async()=>{
      const h=await this.r.read(0,2);if(h[0]!==0x1f||h[1]!==0x8b)return undefined;
      if(!this.gzi)throw new BrowserTrackError('no-index','This FASTA is bgzip-compressed and no .gzi index was given.',FIX.noIndex('the .gzi file (samtools faidx writes it for bgzip FASTA)'));
      return {b:new BgzfReader(this.r,this.o.blocks??new BlockCache()),g:parseGzi(await slurp(open(this.gzi,this.o)))};
    })();
  }
  async seq(contig:string,start:number,end:number,o:QueryOptions={}):Promise<string>{
    const m=await this.fai,c=m.get(contig);
    if(!c)throw new BrowserTrackError('contig',`No contig ${contig} in the FASTA index.`,FIX.contig([...m.keys()]));
    start=Math.max(0,start);end=Math.min(c.length,end);if(end<=start)return '';
    end=start+take(o.budget??budget(),end-start);if(end<=start)return '';
    const at=(p:number)=>c.off+Math.floor(p/c.lb)*c.lw+p%c.lb,a=at(start),z=at(end-1)+1;
    if(z-a>QUERY_BYTES)throw new BrowserTrackError('too-large',`${contig}:${start}-${end} spans ${z-a} bytes of FASTA, above the ${QUERY_BYTES} byte query cap.`,FIX.tooLarge);
    const z0=await this.z();
    let raw:Uint8Array;
    if(z0){const e=locate(z0.g,a);raw=await z0.b.span(e.c,a-e.u,z-a,{signal:o.signal});}else raw=await this.r.read(a,z,o.signal);
    const out=new Uint8Array(raw.length);let n=0;for(const x of raw)if(x!==10&&x!==13)out[n++]=x;
    return dec.decode(out.subarray(0,n));
  }
}
