import {InflateCapError,inflate} from '../genome/bgzf';
import {BrowserTrackError,FIX} from './errors';
import {QUERY_BYTES,REFS} from './limits';
import type {Reader} from './source';
const i32=(b:Uint8Array,p:number)=>b[p]|b[p+1]<<8|b[p+2]<<16|b[p+3]<<24;
const big=(what:string)=>new BrowserTrackError('too-large',`${what} is above the ${QUERY_BYTES} byte query cap.`,FIX.tooLarge);
export const badIndex=(why:string)=>new BrowserTrackError('format',`Not a valid BAI, TBI or CSI index: ${why}.`,FIX.format);
export const magic=(b:Uint8Array,m:string)=>b.length>=4&&b[0]===m.charCodeAt(0)&&b[1]===m.charCodeAt(1)&&b[2]===m.charCodeAt(2)&&b[3]===1;
/** A BAI, TBI or CSI file read whole and inflated once, both capped at QUERY_BYTES; anything else, a gzip inside a gzip included, is a format error. A CSI needs min_shift 0 to 31, depth 0 to 10 (32-bit bin ids) and an l_aux inside the file; every index lists no more references than its bytes can hold, and at most REFS. */
export async function indexBytes(r:Reader):Promise<Uint8Array>{
  const n=await r.size();if(n>QUERY_BYTES)throw big(`The ${n} byte index`);
  const raw=await r.read(0,n);let b:Uint8Array;
  try{b=await inflate(raw,QUERY_BYTES);}catch(e){throw e instanceof InflateCapError?big('The inflated index'):badIndex((e as Error).message);}
  let nr=0,room=0;
  if(magic(b,'CSI')){
    const sh=i32(b,4),dp=i32(b,8),la=i32(b,12);
    if(b.length<16||sh<0||sh>31||dp<0||dp>10)throw badIndex(`min_shift ${sh} with depth ${dp} is outside the supported range (min_shift 0 to 31, depth 0 to 10)`);
    if(la<0||20+la>b.length)throw badIndex('the index is cut short');nr=i32(b,16+la);room=(b.length-20-la)/4;
  }else if(b.length>=8&&(magic(b,'TBI')||magic(b,'BAI'))){nr=i32(b,4);room=(b.length-8)/8;}
  else throw badIndex('bad magic number');
  if(nr>room)throw badIndex(`${nr} references do not fit in ${b.length} bytes`);
  if(nr>REFS)throw new BrowserTrackError('too-large',`The index lists ${nr} references, above the ${REFS} cap.`,FIX.tooLarge);
  return b;
}
