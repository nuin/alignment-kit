import {Bbi,BW_MAGIC,bad,emptyBins,type SignalBins} from './bbi';
import {count,quota} from './quota';
import type {Input,OpenOptions} from './source';
import type {QueryOptions} from './types';
export type {SignalBins} from './bbi';
/** BigWig reader. `values` returns the coarsest zoom level whose bins are no wider than bpPerPx, or raw data (zoom -1) below the finest level. A caller's budget truncates; without one, passing the query cap throws too-large. */
export class BigWig extends Bbi{
  constructor(input:Input,o:OpenOptions={}){super(input,BW_MAGIC,o);}
  async zooms():Promise<number[]>{return (await this.head()).zooms.map(z=>z.level);}
  async values(contig:string,start:number,end:number,bpPerPx:number,o:QueryOptions={}):Promise<SignalBins>{
    const c=await this.chrom(contig,o.signal),h=await this.head(o.signal);
    start=Math.max(0,Math.floor(start));end=Math.min(c.length,Math.ceil(end));
    let z=-1,idx=h.indexOff;for(const x of h.zooms)if(x.level<=bpPerPx){z=x.level;idx=x.indexOff;}
    if(end<=start)return emptyBins(z);
    const S:number[]=[],E:number[]=[],M:number[]=[],L:number[]=[],X:number[]=[],bd=quota(o.budget);
    const push=(s:number,e:number,m:number,lo:number,hi:number)=>{if(e>start&&s<end&&count(bd)){S.push(s);E.push(e);M.push(m);L.push(lo);X.push(hi);}};
    const bl=await this.search(idx,c.id,start,end,o.signal);o.progress?.plan(bl.reduce((n,b)=>n+b.size,0));
    for(const {off,size} of bl){
      const d=await this.block(off,size,bd,o.signal);if(!d)break;o.progress?.got(size);const v=new DataView(d.buffer,d.byteOffset,d.length),le=h.le;
      if(z>=0){
        for(let p=0;p+32<=d.length;p+=32){
          if(v.getUint32(p,le)!==c.id)continue;const n=v.getUint32(p+12,le);if(!n)continue;
          push(v.getUint32(p+4,le),v.getUint32(p+8,le),v.getFloat32(p+16+8,le)/n,v.getFloat32(p+16,le),v.getFloat32(p+20,le));
        }
        continue;
      }
      if(d.length<24)throw bad('raw data block shorter than its header');
      const cid=v.getUint32(0,le),bs=v.getUint32(4,le),step=v.getUint32(12,le),span=v.getUint32(16,le),ty=d[20],n=v.getUint16(22,le);
      if(cid!==c.id)continue;
      const w=ty===1?12:ty===2?8:ty===3?4:0;if(!w)throw bad(`unknown section type ${ty}`);
      if(24+n*w>d.length)throw bad('section item count does not fit in its block');
      for(let i=0;i<n;i++){
        const p=24+i*w;let s:number,e:number,x:number;
        if(ty===1){s=v.getUint32(p,le);e=v.getUint32(p+4,le);x=v.getFloat32(p+8,le);}
        else if(ty===2){s=v.getUint32(p,le);e=s+span;x=v.getFloat32(p+4,le);}
        else{s=bs+i*step;e=s+span;x=v.getFloat32(p,le);}
        push(s,e,x,x,x);
      }
    }
    const ix=S.map((_,i)=>i).sort((a,b)=>S[a]-S[b]);
    return {start:Int32Array.from(ix,i=>S[i]),end:Int32Array.from(ix,i=>E[i]),mean:Float32Array.from(ix,i=>M[i]),min:Float32Array.from(ix,i=>L[i]),max:Float32Array.from(ix,i=>X[i]),zoom:z};
  }
}
