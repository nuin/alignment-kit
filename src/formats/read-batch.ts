import type {ReadBatch} from './bam';
export const noReads=():ReadBatch=>{
  const i=()=>new Int32Array(0),o=()=>new Uint32Array(1),b=()=>new Uint8Array(0);
  return {n:0,start:i(),end:i(),flag:new Uint16Array(0),mapq:b(),cigarOff:o(),cigar:new Uint32Array(0),seqOff:o(),seq:b(),qual:b(),nameOff:o(),names:b(),mateRef:i(),matePos:i(),tlen:i(),tagOff:o(),tags:b(),truncated:false};
};
type Col='start'|'end'|'flag'|'mapq'|'mateRef'|'matePos'|'tlen';
/** The reads `idx` of each batch, batch after batch, as one batch. `truncated` comes from the first. */
export function gather(p:[ReadBatch,Uint32Array][]):ReadBatch{
  let n=0;for(const x of p)n+=x[1].length;
  const one=<K extends Col>(k:K):ReadBatch[K]=>{const o=new (p[0][0][k].constructor as new(n:number)=>ReadBatch[K])(n);let m=0;for(const [b,x] of p){const a=b[k];for(const i of x)o[m++]=a[i];}return o;};
  const runs=<T extends Uint8Array|Uint32Array>(off:(b:ReadBatch)=>Uint32Array,d:(b:ReadBatch)=>T):[Uint32Array,T]=>{
    const o=new Uint32Array(n+1);let m=0;for(const [b,x] of p){const f=off(b);for(const i of x){o[m+1]=o[m]+f[i+1]-f[i];m++;}}
    const v=new (d(p[0][0]).constructor as new(n:number)=>T)(o[n]);m=0;for(const [b,x] of p){const f=off(b),a=d(b);for(const i of x)v.set(a.subarray(f[i],f[i+1]),o[m++]);}return [o,v];
  };
  const [cigarOff,cigar]=runs(b=>b.cigarOff,b=>b.cigar),[seqOff,seq]=runs(b=>b.seqOff,b=>b.seq),[,qual]=runs(b=>b.seqOff,b=>b.qual),[nameOff,names]=runs(b=>b.nameOff,b=>b.names),[tagOff,tags]=runs(b=>b.tagOff,b=>b.tags);
  return {n,start:one('start'),end:one('end'),flag:one('flag'),mapq:one('mapq'),cigarOff,cigar,seqOff,seq,qual,nameOff,names,mateRef:one('mateRef'),matePos:one('matePos'),tlen:one('tlen'),tagOff,tags,truncated:p[0][0].truncated};
}
