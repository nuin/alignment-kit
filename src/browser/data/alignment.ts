import type {ReadBatch} from '../../formats/bam';
import type {Coverage,Marks,ReadFilter,ReadLayout} from './types';
// Base codes: A 1, C 2, G 3, T 4, either case; 0 for anything else.
const CODE=new Uint8Array(256);'ACGT'.split('').forEach((c,i)=>{CODE[c.charCodeAt(0)]=CODE[c.toLowerCase().charCodeAt(0)]=i+1;});
// CIGAR operations M I D N S H P = X: which consume the reference and the query (SAMv1 1.4).
const REF=[1,0,1,1,0,0,0,1,1],QRY=[1,1,0,0,1,0,0,1,1],ALIGNED=[1,0,0,0,0,0,0,1,1];
/** Indices of the reads that pass the filter. Reads with 0x4, 0x200 or 0x400 never pass. */
export function keepReads(b:ReadBatch,f:ReadFilter):Uint32Array{
  const drop=0x604|(f.hideSecondary?0x100:0)|(f.hideSupplementary?0x800:0),o=new Uint32Array(b.n);let n=0;
  for(let i=0;i<b.n;i++)if(!(b.flag[i]&drop)&&b.mapq[i]>=f.minMapq)o[n++]=i;
  return o.slice(0,n);
}
/** Depth of the reads `keep` over [start,end): M, = and X bases only, so the default filter gives `samtools depth -a -g SECONDARY`. `ref` is the sequence of exactly [start,end); without it `allele` stays 0. The allele fraction is the A, C, G, T bases that differ from the reference over the depth, and `allele` stores the most frequent of them. */
export function coverage(b:ReadBatch,keep:Uint32Array,start:number,end:number,ref?:string):Coverage{
  const n=Math.max(0,end-start),depth=new Uint32Array(n),counts=new Uint32Array(4*n),allele=new Uint8Array(n);
  for(const i of keep){
    let p=b.start[i],q=b.seqOff[i];const se=b.seqOff[i+1];
    for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++){
      const op=b.cigar[k]&15,l=b.cigar[k]>>>4;
      if(ALIGNED[op])for(let x=Math.max(p,start),e=Math.min(p+l,end);x<e;x++){
        const j=x-start,at=q+x-p;depth[j]++;if(at>=se)continue;
        const c=b.seq[at],code=c===61?ref?CODE[ref.charCodeAt(j)]:0:CODE[c];if(code)counts[4*j+code-1]++;
      }
      if(REF[op])p+=l;if(QRY[op])q+=l;
    }
  }
  if(ref)for(let j=0;j<n&&j<ref.length;j++){
    const r=CODE[ref.charCodeAt(j)];if(!r)continue;let non=0,best=0,top=0;
    for(let c=1;c<5;c++)if(c!==r){const v=counts[4*j+c-1];non+=v;if(v>top){top=v;best=c;}}
    if(best&&non*5>=depth[j])allele[j]=best;
  }
  return {start,depth,counts,allele};
}
const fnv=(b:ReadBatch,i:number)=>{let h=0x811c9dc5;for(let p=b.nameOff[i];p<b.nameOff[i+1];p++)h=Math.imul(h^b.names[p],0x01000193);return h>>>0;};
/** Keeps at most `max` of the reads that start in each `bucket` bp (buckets count from position 0): those with the lowest FNV-1a hash of the read name, ties by start, then flag. The choice for a bucket is the same in every window that holds all of the bucket's reads. Indices come back ascending. */
export function downsample(b:ReadBatch,keep:Uint32Array,bucket=100,max=100):Uint32Array{
  const by=new Map<number,number[]>(),out:number[]=[];
  for(const i of keep){const k=Math.floor(b.start[i]/bucket),a=by.get(k);if(a)a.push(i);else by.set(k,[i]);}
  for(const a of by.values()){
    if(a.length>max){const h=new Map(a.map(i=>[i,fnv(b,i)]));a.sort((x,y)=>h.get(x)!-h.get(y)!||b.start[x]-b.start[y]||b.flag[x]-b.flag[y]||x-y);a.length=max;}
    for(const i of a)out.push(i);
  }
  return Uint32Array.from(out).sort();
}
/** The reads `idx` (ascending batch indices) as a batch of their own. */
export const subset=(b:ReadBatch,idx:Uint32Array):ReadBatch=>gather([[b,idx]]);
type Col='start'|'end'|'flag'|'mapq'|'mateRef'|'matePos'|'tlen';
/** The reads `idx` of each batch, batch after batch, as one batch. `truncated` comes from the first. */
export function gather(p:[ReadBatch,Uint32Array][]):ReadBatch{
  let n=0;for(const x of p)n+=x[1].length;
  const one=<K extends Col>(k:K):ReadBatch[K]=>{const o=new (p[0][0][k].constructor as new(n:number)=>ReadBatch[K])(n);let m=0;for(const [b,x] of p){const a=b[k];for(const i of x)o[m++]=a[i];}return o;};
  const runs=<T extends Uint8Array|Uint32Array>(off:(b:ReadBatch)=>Uint32Array,d:(b:ReadBatch)=>T):[Uint32Array,T]=>{
    const o=new Uint32Array(n+1);let m=0;for(const [b,x] of p){const f=off(b);for(const i of x){o[m+1]=o[m]+f[i+1]-f[i];m++;}}
    const v=new (d(p[0][0]).constructor as new(n:number)=>T)(o[n]);m=0;for(const [b,x] of p){const f=off(b),a=d(b);for(const i of x)v.set(a.subarray(f[i],f[i+1]),o[m++]);}return [o,v];
  };
  const [cigarOff,cigar]=runs(b=>b.cigarOff,b=>b.cigar),[seqOff,seq]=runs(b=>b.seqOff,b=>b.seq),[nameOff,names]=runs(b=>b.nameOff,b=>b.names),[tagOff,tags]=runs(b=>b.tagOff,b=>b.tags);
  return {n,start:one('start'),end:one('end'),flag:one('flag'),mapq:one('mapq'),cigarOff,cigar,seqOff,seq,nameOff,names,mateRef:one('mateRef'),matePos:one('matePos'),tlen:one('tlen'),tagOff,tags,truncated:p[0][0].truncated};
}
class Mk{
  r:number[]=[];p:number[]=[];v:number[]=[];
  add(r:number,p:number,v:number){this.r.push(r);this.p.push(p);this.v.push(v);}
  get marks():Marks{return {read:Uint32Array.from(this.r),pos:Int32Array.from(this.p),len:Int32Array.from(this.v)};}
}
/** Sort key of read `i` at position `at`: base A, C, G, T, other base, then deletion or skip; forward strand first; MAPQ descending. */
function keyAt(b:ReadBatch,i:number,by:'base'|'strand'|'mapq',at:number,ref:string|undefined,refStart:number):number{
  if(by==='strand')return b.flag[i]&16?1:0;
  if(by==='mapq')return -b.mapq[i];
  let p=b.start[i],q=b.seqOff[i];
  for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++){
    const op=b.cigar[k]&15,l=b.cigar[k]>>>4;
    if(REF[op]){
      if(at<p+l){if(!ALIGNED[op])return 6;const x=q+at-p,c=x<b.seqOff[i+1]?b.seq[x]:0;return (c===61?CODE[ref?.charCodeAt(at-refStart)??0]:CODE[c])||5;}
      p+=l;
    }
    if(QRY[op])q+=l;
  }
  return 6;
}
/** Packs the reads `idx` into rows, first fit in start order with one free base between reads of a row. `ref` is the reference from `refStart` on; without it only X operations give mismatches. With `sort`, the reads over `sort.at` take the top rows, one each, in key order, and the rest pack around them. */
export function layoutReads(b:ReadBatch,idx:Uint32Array,ref:string|undefined,refStart:number,sort?:{by:'base'|'strand'|'mapq';at:number}):ReadLayout{
  const n=idx.length,row=new Int32Array(n).fill(-1),last:number[]=[],ps:number[]=[],pe:number[]=[];
  if(sort){
    const pin:number[]=[],key=new Float64Array(n);
    for(let k=0;k<n;k++){const i=idx[k];if(b.start[i]<=sort.at&&sort.at<b.end[i]){key[k]=keyAt(b,i,sort.by,sort.at,ref,refStart);pin.push(k);}}
    pin.sort((x,y)=>key[x]-key[y]||x-y).forEach((k,r)=>{row[k]=r;ps[r]=b.start[idx[k]];pe[r]=b.end[idx[k]];last[r]=-Infinity;});
  }
  const ord=Array.from(idx,(_,k)=>k);if(ord.some((k,j)=>j>0&&b.start[idx[k]]<b.start[idx[k-1]]))ord.sort((x,y)=>b.start[idx[x]]-b.start[idx[y]]||x-y);
  for(const k of ord){
    if(row[k]>=0)continue;const s=b.start[idx[k]],e=b.end[idx[k]];let r=0;
    while(r<last.length&&!(s>last[r]&&(r>=ps.length||e<ps[r]||s>pe[r])))r++;
    row[k]=r;last[r]=e;
  }
  const mr:number[]=[],mp:number[]=[],mb:number[]=[],ins=new Mk(),del=new Mk(),clip=new Mk(),skip=new Mk();
  for(let k=0;k<n;k++){
    const i=idx[k],se=b.seqOff[i+1];let p=b.start[i],q=b.seqOff[i],lead=true;
    for(let c=b.cigarOff[i];c<b.cigarOff[i+1];c++){
      const op=b.cigar[c]&15,l=b.cigar[c]>>>4;
      if(ALIGNED[op])for(let j=0;j<l&&q+j<se;j++){
        const x=b.seq[q+j],at=p+j-refStart;if(x===61)continue;
        if(ref&&at>=0&&at<ref.length){const r=CODE[ref.charCodeAt(at)];if(!r||r===CODE[x])continue;}else if(op!==8)continue;
        mr.push(k);mp.push(p+j);mb.push(CODE[x]||5);
      }
      else if(op===1)ins.add(k,p,l);else if(op===2)del.add(k,p,l);else if(op===3)skip.add(k,p,l);else if(op===4)clip.add(k,lead?p-l:p,l);
      if(REF[op]){p+=l;lead=false;}if(QRY[op])q+=l;
    }
  }
  return {idx,row,rows:last.length,mm:{read:Uint32Array.from(mr),pos:Int32Array.from(mp),base:Uint8Array.from(mb)},ins:ins.marks,del:del.marks,clip:clip.marks,skip:skip.marks};
}
/** Row height for `rows` rows in `avail` px: 10, then 4, then 1; `hidden` counts the rows that do not fit at 1 px. */
export function rowFit(rows:number,avail:number):{px:10|4|1;hidden:number}{
  return rows*10<=avail?{px:10,hidden:0}:rows*4<=avail?{px:4,hidden:0}:{px:1,hidden:Math.max(0,rows-Math.floor(avail))};
}
