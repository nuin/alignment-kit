import type {ReadBatch} from '../../formats/bam';
/** True for a read that can be one of a pair: 0x1 set, 0x8 (mate unmapped), 0x100 (secondary) and 0x800 (supplementary) clear. */
export const paired=(flag:number):boolean=>(flag&0x909)===1;
/** The orientation of a pair from the FLAG of one mate (SAMv1 1.4): the strand of the leftmost mate, then of the other, `L` forward and `R` reverse. The leftmost mate is the one at the lower position, and the 0x40 mate when both are at one position. `start` and `matePos` are the positions of the read and of its mate. */
export function orient(flag:number,start:number,matePos:number):'LR'|'RL'|'LL'|'RR'{
  const first=start<matePos||start===matePos&&(flag&64)!==0,a=flag&16?'R':'L',b=flag&32?'R':'L';
  return (first?a+b:b+a) as 'LR';
}
/** The expected insert size of a library: the 0.5th and 99.5th percentiles of TLEN over the `n` proper pairs of the batch, one read each (0x2, TLEN above 0, neither secondary nor supplementary). Undefined under 1,000 pairs. */
export function insertRange(b:ReadBatch):{min:number;max:number;n:number}|undefined{
  const v:number[]=[];for(let i=0;i<b.n;i++)if((b.flag[i]&0x902)===2&&b.tlen[i]>0)v.push(b.tlen[i]);
  const n=v.length;if(n<1000)return undefined;v.sort((x,y)=>x-y);
  return {min:v[Math.ceil(0.005*n)-1],max:v[Math.ceil(0.995*n)-1],n};
}
export type PairClass='quiet'|'short'|'long'|'rl'|'ll'|'rr'|'other';
/** What Color by insert size and orientation shows of read `i`, on the contig of index `tid`: `quiet` without 0x1, with 0x8, 0x100 or 0x800, or with no mate contig, then a mate on another contig, then an orientation other than LR, then a TLEN outside `r`. No `r`, or a TLEN of 0, leaves the size quiet. */
export function pairClass(b:ReadBatch,i:number,tid:number,r?:{min:number;max:number}):PairClass{
  const f=b.flag[i],t=Math.abs(b.tlen[i]);if(!paired(f)||b.mateRef[i]<0)return 'quiet';if(b.mateRef[i]!==tid)return 'other';
  const o=orient(f,b.start[i],b.matePos[i]);
  return o!=='LR'?o.toLowerCase() as 'rl':r&&t?t<r.min?'short':t>r.max?'long':'quiet':'quiet';
}
