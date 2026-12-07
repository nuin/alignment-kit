import type {ReadBatch} from '../../formats/bam';
import type {Coverage,GroupKind,Marks,ReadFilter,ReadGroup,ReadLayout} from './types';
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
/** The shared rule: `k` reads carry the change, of `span` reads over the column; true at 3 or more reads and 10% or more. @public */
export const shared=(k:number,span:number):boolean=>k>2&&k*10>=span;
/** Counts of the reads `keep` over [start,end). `depth` is M, = and X bases only, so the default filter gives `samtools depth -a -g SECONDARY`. `ref` is the sequence of exactly [start,end); without it no base bit of `shared` is set. */
export function coverage(b:ReadBatch,keep:Uint32Array,start:number,end:number,ref?:string):Coverage{
  const n=Math.max(0,end-start),depth=new Uint32Array(n),counts=new Uint32Array(4*n),ins=new Uint32Array(n),del=new Uint32Array(n),sh=new Uint8Array(n),len=new Map<number,number>(),cols:number[]=[],il:number[]=[];
  for(const i of keep){
    let p=b.start[i],q=b.seqOff[i];const se=b.seqOff[i+1];
    for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++){
      const op=b.cigar[k]&15,l=b.cigar[k]>>>4;
      if(ALIGNED[op])for(let x=Math.max(p,start),e=Math.min(p+l,end);x<e;x++){
        const j=x-start,at=q+x-p;depth[j]++;if(at>=se)continue;
        const c=b.seq[at],code=c===61?ref?CODE[ref.charCodeAt(j)]:0:CODE[c];if(code)counts[4*j+code-1]++;
      }
      else if(op===2)for(let x=Math.max(p,start),e=Math.min(p+l,end);x<e;x++)del[x-start]++;
      // One count per column and length: the key holds lengths up to 65,535, and is past 32 bits from column 65,536 on.
      else if(op===1&&p>=start&&p<end){const key=(p-start)*65536+Math.min(l,65535);ins[p-start]++;len.set(key,(len.get(key)??0)+1);}
      if(REF[op])p+=l;if(QRY[op])q+=l;
    }
  }
  for(let j=0;j<n;j++){
    const sp=depth[j]+del[j],r=ref?CODE[ref.charCodeAt(j)]:0,k=j?j-1:0;let m=shared(del[j],sp)?32:0;
    if(r)for(let c=0;c<4;c++)if(c!==r-1&&shared(counts[4*j+c],sp))m|=1<<c;
    if(shared(ins[j],depth[k]+del[k])){m|=16;cols.push(j);il.push(0);}
    sh[j]=m;
  }
  // The most frequent length of each shared insertion, the shorter on a tie.
  if(cols.length){const top=new Map<number,number>();for(const [key,v] of len){const j=Math.floor(key/65536),t=top.get(j);if(t===undefined||v>len.get(t)!||v===len.get(t)&&key<t)top.set(j,key);}cols.forEach((j,i)=>{il[i]=top.get(j)!&65535;});}
  return {start,depth,counts,ins,del,shared:sh,insAt:Int32Array.from(cols),insLen:Uint16Array.from(il)};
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
  const [cigarOff,cigar]=runs(b=>b.cigarOff,b=>b.cigar),[seqOff,seq]=runs(b=>b.seqOff,b=>b.seq),[,qual]=runs(b=>b.seqOff,b=>b.qual),[nameOff,names]=runs(b=>b.nameOff,b=>b.names),[tagOff,tags]=runs(b=>b.tagOff,b=>b.tags);
  return {n,start:one('start'),end:one('end'),flag:one('flag'),mapq:one('mapq'),cigarOff,cigar,seqOff,seq,qual,nameOff,names,mateRef:one('mateRef'),matePos:one('matePos'),tlen:one('tlen'),tagOff,tags,truncated:p[0][0].truncated};
}
class Mk{
  r:number[]=[];p:number[]=[];v:number[]=[];
  add(r:number,p:number,v:number){this.r.push(r);this.p.push(p);this.v.push(v);}
  get marks():Marks{return {read:Uint32Array.from(this.r),pos:Int32Array.from(this.p),len:Int32Array.from(this.v)};}
}
/** What read `i` has at position `at`. Kind 0: its base there as a code 1 to 4, 5 for any other base, 6 for a deletion or a skip. Kind 1 the length of its insertion before `at`, kind 2 the length of its deletion over `at`; for both 0 is an aligned base without that change and -1 any other gap. */
function seen(b:ReadBatch,i:number,at:number,kind:number,ref:string|undefined,refStart:number):number{
  let p=b.start[i],q=b.seqOff[i];
  for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++){
    const op=b.cigar[k]&15,l=b.cigar[k]>>>4;
    if(kind===1&&op===1&&p===at)return l;
    if(REF[op]){
      if(at<p+l){
        if(kind===2&&op===2)return l;if(!ALIGNED[op])return kind?-1:6;if(kind)return 0;
        const x=q+at-p,c=x<b.seqOff[i+1]?b.seq[x]:0;return (c===61?CODE[ref?.charCodeAt(at-refStart)??0]:CODE[c])||5;
      }
      p+=l;
    }
    if(QRY[op])q+=l;
  }
  return kind?-1:6;
}
const KIND:GroupKind[]=['base','ins','del'];
/**
 * Packs the reads `idx` into rows, first fit in start order with one free base between reads of a row. `ref` is the reference from `refStart` on; without it only X operations give mismatches.
 *
 * With `sort`, the reads over `sort.at` take the top rows, one each, in key order (base A, C, G, T, other base, then deletion or skip; forward strand first; MAPQ descending), and the rest pack around them.
 *
 * With `group`, the reads over `group.at` take the top rows, one each, by group: each alternate allele with the most reads first (equal totals by key), then the reference, then other. The rest pack below the last group. `total` counts the reads `keep` (the reads that pass the filter, before downsampling), and the laid-out reads without it.
 */
export function layoutReads(b:ReadBatch,idx:Uint32Array,ref:string|undefined,refStart:number,sort?:{by:'base'|'strand'|'mapq';at:number},group?:{at:number;kind:GroupKind},keep?:Uint32Array):ReadLayout{
  const n=idx.length,row=new Int32Array(n).fill(-1),last:number[]=[],ps:number[]=[],pe:number[]=[],at=(group??sort)?.at??0,gk=group?KIND.indexOf(group.kind):0,rc=CODE[ref?.charCodeAt(at-refStart)??0];
  const over=(i:number)=>b.start[i]<=at&&at<b.end[i];
  // The group of a read over the column: an alternate's key, 0 for the reference, -1 for other.
  const cls=(i:number)=>{const v=seen(b,i,at,gk,ref,refStart);return gk?v:v>4?-1:v===rc?0:v;};
  let groups:ReadGroup[]|undefined,low=0;
  if(group||sort){
    const pin:number[]=[],key=new Float64Array(n),tot=new Map<number,number>(),rank=(g:number)=>g<0?2:g?0:1;
    for(let k=0;k<n;k++){const i=idx[k];if(over(i)){key[k]=group?cls(i):sort!.by==='strand'?b.flag[i]&16:sort!.by==='mapq'?-b.mapq[i]:seen(b,i,at,0,ref,refStart);pin.push(k);}}
    if(group)for(const i of keep??pin.map(k=>idx[k]))if(over(i)){const g=cls(i);tot.set(g,(tot.get(g)??0)+1);}
    const cmp=group?(x:number,y:number)=>rank(key[x])-rank(key[y])||tot.get(key[y])!-tot.get(key[x])!||key[x]-key[y]||x-y:(x:number,y:number)=>key[x]-key[y]||x-y;
    pin.sort(cmp).forEach((k,r)=>{row[k]=r;ps[r]=b.start[idx[k]];pe[r]=b.end[idx[k]];last[r]=-Infinity;});
    if(group){
      low=pin.length;groups=[];
      for(const [g,total] of [...tot].sort((x,y)=>rank(x[0])-rank(y[0])||y[1]-x[1]||x[0]-y[0]))groups.push({kind:g<0?'other':g?'alt':'ref',key:g<0?0:g||rc,row:0,rows:0,n:0,total});
      let r=0;for(const g of groups){const want=g.kind==='other'?-1:g.kind==='ref'?0:g.key;g.row=r;for(const k of pin)if(key[k]===want)g.n++;g.rows=g.n;r+=g.n;}
    }
  }
  const ord=Array.from(idx,(_,k)=>k);if(ord.some((k,j)=>j>0&&b.start[idx[k]]<b.start[idx[k-1]]))ord.sort((x,y)=>b.start[idx[x]]-b.start[idx[y]]||x-y);
  for(const k of ord){
    if(row[k]>=0)continue;const s=b.start[idx[k]],e=b.end[idx[k]];let r=low;
    while(r<last.length&&!(s>last[r]&&(r>=ps.length||e<ps[r]||s>pe[r])))r++;
    row[k]=r;last[r]=e;
  }
  const mr:number[]=[],mp:number[]=[],mb:number[]=[],mq:number[]=[],ins=new Mk(),del=new Mk(),clip=new Mk(),skip=new Mk();
  for(let k=0;k<n;k++){
    const i=idx[k],se=b.seqOff[i+1];let p=b.start[i],q=b.seqOff[i],lead=true;
    for(let c=b.cigarOff[i];c<b.cigarOff[i+1];c++){
      const op=b.cigar[c]&15,l=b.cigar[c]>>>4;
      if(ALIGNED[op])for(let j=0;j<l&&q+j<se;j++){
        const x=b.seq[q+j],at=p+j-refStart;if(x===61)continue;
        if(ref&&at>=0&&at<ref.length){const r=CODE[ref.charCodeAt(at)];if(!r||r===CODE[x])continue;}else if(op!==8)continue;
        mr.push(k);mp.push(p+j);mb.push(CODE[x]||5);mq.push(b.qual[q+j]);
      }
      else if(op===1)ins.add(k,p,l);else if(op===2)del.add(k,p,l);else if(op===3)skip.add(k,p,l);else if(op===4)clip.add(k,lead?p-l:p,l);
      if(REF[op]){p+=l;lead=false;}if(QRY[op])q+=l;
    }
  }
  return {idx,row,rows:last.length,mm:{read:Uint32Array.from(mr),pos:Int32Array.from(mp),base:Uint8Array.from(mb),q:Uint8Array.from(mq)},ins:ins.marks,del:del.marks,clip:clip.marks,skip:skip.marks,...(groups?{groups,groupAt:at,groupKind:group!.kind}:{})};
}
/** Row height for `rows` rows in `avail` px: 10, then 4, then 1; `hidden` counts the rows that do not fit at 1 px. */
export function rowFit(rows:number,avail:number):{px:10|4|1;hidden:number}{
  return rows*10<=avail?{px:10,hidden:0}:rows*4<=avail?{px:4,hidden:0}:{px:1,hidden:Math.max(0,rows-Math.floor(avail))};
}
