import {BrowserTrackError,FIX} from './errors';
import {budget,take} from './limits';
import {open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig,QueryOptions} from './types';
interface Blocks{s:number[];z:number[]}
interface Rec{name:string;off:number;len:number;n:Blocks;m:Blocks;dna:number}
const SIG=0x1A412743,BASES=[84,67,65,71],dec=new TextDecoder();
const bad=(why:string)=>new BrowserTrackError('format',`Not a valid 2bit file: ${why}.`,FIX.format);
/** UCSC 2bit reader, version 0 or 1, either byte order. Ranges are 0-based half-open; masked bases come back lowercase, N blocks as N. */
export class TwoBit{
  private r:Reader;private idx?:Promise<{recs:Map<string,Rec>;le:boolean}>;private heads=new Map<string,Promise<Rec>>();private lens=new Map<string,Promise<number>>();
  constructor(input:Input,o:OpenOptions={}){this.r=open(input,o);}
  private index(sig?:AbortSignal){
    return this.idx??=(async()=>{
      const size=await this.r.size(sig),h=await this.r.read(0,16,sig);
      if(h.length<16)throw bad('shorter than the header');
      const v=new DataView(h.buffer,h.byteOffset,16),le=v.getUint32(0,true)===SIG;
      if(!le&&v.getUint32(0,false)!==SIG)throw bad('bad signature');
      const ver=v.getUint32(4,le),n=v.getUint32(8,le);
      if(ver>1)throw bad(`version ${ver}`);
      const osz=ver?8:4;
      if(n*(osz+2)>size-16)throw bad(`${n} sequences do not fit in ${size} bytes`);
      const b=await this.r.read(16,Math.min(size,16+n*(osz+255)),sig),d=new DataView(b.buffer,b.byteOffset,b.length),recs=new Map<string,Rec>();let p=0;
      for(let i=0;i<n;i++){
        if(p>=b.length)throw bad('index cut short');const k=b[p++];if(p+k+osz>b.length)throw bad('index cut short');
        const name=dec.decode(b.subarray(p,p+k));p+=k;
        const off=osz===8?d.getUint32(p+(le?4:0),le)*4294967296+d.getUint32(p+(le?0:4),le):d.getUint32(p,le);p+=osz;
        recs.set(name,{name,off,len:-1,n:{s:[],z:[]},m:{s:[],z:[]},dna:0});
      }
      return {recs,le};
    })();
  }
  private async u32(at:number,k:number,le:boolean,sig?:AbortSignal){const b=await this.r.read(at,at+k*4,sig);if(b.length<k*4)throw bad('record cut short');const v=new DataView(b.buffer,b.byteOffset,b.length);return Array.from({length:k},(_,i)=>v.getUint32(i*4,le));}
  private async head(r:Rec,le:boolean,sig?:AbortSignal):Promise<Rec>{
    const size=await this.r.size(sig),u32=(at:number,k:number)=>this.u32(at,k,le,sig);
    const [len,nc]=await u32(r.off,2);let p=r.off+8;if(nc*8>size)throw bad(`${nc} N blocks do not fit`);
    const nb=await u32(p,nc*2+1);p+=nc*8;const mc=nb[nc*2];p+=4;if(mc*8>size)throw bad(`${mc} mask blocks do not fit`);
    const mb=await u32(p,mc*2+1);p+=mc*8+4;
    return {...r,len,n:{s:nb.slice(0,nc),z:nb.slice(nc,nc*2)},m:{s:mb.slice(0,mc),z:mb.slice(mc,mc*2)},dna:p};
  }
  async contigs(sig?:AbortSignal):Promise<Contig[]>{
    const {recs,le}=await this.index(sig),out:Contig[]=[];
    for(const r of recs.values()){let l=this.lens.get(r.name);if(!l){l=this.u32(r.off,1,le,sig).then(a=>a[0]);l.catch(()=>this.lens.delete(r.name));this.lens.set(r.name,l);}out.push({name:r.name,length:await l});}
    return out;
  }
  private get(r:Rec,le:boolean,sig?:AbortSignal){let h=this.heads.get(r.name);if(!h){h=this.head(r,le,sig);h.catch(()=>this.heads.delete(r.name));this.heads.set(r.name,h);}return h;}
  async seq(contig:string,start:number,end:number,o:QueryOptions={}):Promise<string>{
    const {recs,le}=await this.index(o.signal),r0=recs.get(contig);
    if(!r0)throw new BrowserTrackError('contig',`No contig ${contig} in the 2bit file.`,FIX.contig([...recs.keys()]));
    const r=await this.get(r0,le,o.signal);start=Math.max(0,start);end=Math.min(r.len,end);if(end<=start)return '';
    end=start+take(o.budget??budget(),end-start);if(end<=start)return '';
    const a=start>>2,z=(end+3)>>2,pk=await this.r.read(r.dna+a,r.dna+z,o.signal);
    if(pk.length<z-a)throw bad('sequence data cut short');
    const out=new Uint8Array(end-start);
    for(let i=start;i<end;i++)out[i-start]=BASES[(pk[(i>>2)-a]>>(6-2*(i&3)))&3];
    const apply=(bl:Blocks,f:(i:number)=>void)=>{
      let lo=0,hi=bl.s.length;while(lo<hi){const m=(lo+hi)>>1;if(bl.s[m]+bl.z[m]<=start)lo=m+1;else hi=m;}
      for(let k=lo;k<bl.s.length&&bl.s[k]<end;k++)for(let i=Math.max(bl.s[k],start);i<Math.min(bl.s[k]+bl.z[k],end);i++)f(i-start);
    };
    apply(r.n,i=>{out[i]=78;});apply(r.m,i=>{out[i]|=32;});
    return dec.decode(out);
  }
}
