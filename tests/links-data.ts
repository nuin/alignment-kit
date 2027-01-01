import type {AlignmentData} from '../src/browser/data/types';
const te=new TextEncoder();
/** `n` paired reads named `${pre}<i>` on contig index `tid`, each with its mate on contig index `mateTid`, in one row over 0 to 20,000: read i spans 100+60i to 150+60i, and its mate sits at 1000+50i ('asc') or 16000-50i ('desc'). The spans do not overlap, so the layout has 1 row. Flag 0x41. */
export function pairData(n:number,tid:number,mateTid:number,order:'asc'|'desc',pre:string):AlignmentData{
  const W=20000,nm=Array.from({length:n},(_,i)=>te.encode(pre+i)),nameOff=new Uint32Array(n+1);
  nm.forEach((b,i)=>{nameOff[i+1]=nameOff[i]+b.length;});
  const names=new Uint8Array(nameOff[n]);nm.forEach((b,i)=>names.set(b,nameOff[i]));
  const batch={n,start:Int32Array.from({length:n},(_,i)=>100+60*i),end:Int32Array.from({length:n},(_,i)=>150+60*i),flag:new Uint16Array(n).fill(0x41),mapq:new Uint8Array(n).fill(60),cigarOff:new Uint32Array(n+1),cigar:new Uint32Array(0),seqOff:new Uint32Array(n+1),seq:new Uint8Array(0),qual:new Uint8Array(0),nameOff,names,mateRef:new Int32Array(n).fill(mateTid),matePos:Int32Array.from({length:n},(_,i)=>order==='asc'?1000+50*i:16000-50*i),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),tags:new Uint8Array(0),truncated:false};
  const z=()=>({read:new Uint32Array(0),pos:new Int32Array(0),len:new Int32Array(0)});
  return {type:'alignment',start:0,end:W,truncated:false,tid,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},
    cov:{start:0,depth:new Uint32Array(W).fill(1),counts:new Uint32Array(4*W),ins:new Uint32Array(W),del:new Uint32Array(W),shared:new Uint8Array(W),insAt:new Int32Array(0),insLen:new Uint16Array(0)},
    batch,layout:{idx:Uint32Array.from({length:n},(_,i)=>i),row:new Int32Array(n),rows:1,mm:{read:new Uint32Array(0),pos:new Int32Array(0),base:new Uint8Array(0),q:new Uint8Array(0)},ins:z(),del:z(),clip:z(),skip:z()}} as AlignmentData;
}
