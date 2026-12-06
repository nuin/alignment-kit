import type {VirtualOffset} from '../genome/bgzf';
import {makeIndex,readRef} from '../genome/tabix';
import {BrowserTrackError,FIX} from './errors';
import {REFS} from './limits';
export interface BamIndex{refs:number;chunksAt(tid:number,start:number,end:number):{start:VirtualOffset;end:VirtualOffset}[]}
const bad=(why:string)=>new BrowserTrackError('format',`Not a valid BAI index: ${why}.`,FIX.format);
/** Parses a .bai index (SAMv1 5.2): 16 kb linear windows under a 6-level binning scheme; bin 37450 holds metadata and is skipped. */
export function parseBai(b:Uint8Array):BamIndex{
  if(b.length<8||b[0]!==66||b[1]!==65||b[2]!==73||b[3]!==1)throw bad('bad magic number');
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=v.getInt32(4,true),bins=[],lin:number[][]=[];
  if(n<0||n>(b.length-8)/8)throw bad(`${n} references do not fit in ${b.length} bytes`);
  if(n>REFS)throw new BrowserTrackError('too-large',`The BAI index lists ${n} references, above the ${REFS} cap.`,FIX.tooLarge);
  try{for(let i=0,p=8;i<n;i++){const [h,l,q]=readRef(v,p,false,37450);bins.push(h);lin.push(l);p=q;}}catch{throw bad('the index is cut short');}
  return {refs:n,chunksAt:makeIndex({contigs:[],fmt:0,cols:[0,0,0],meta:0,bins,lin,shift:14,depth:5}).chunksAt};
}
