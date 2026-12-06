import {BrowserTrackError,FIX} from './errors';
export interface GziEntry{c:number;u:number}
/** A .gzi index: a uint64 count, then (compressed, uncompressed) uint64 pairs for every block after the first. */
export function parseGzi(b:Uint8Array):GziEntry[]{
  const bad=()=>new BrowserTrackError('format','The .gzi index is truncated.',FIX.format);
  if(b.length<8)throw bad();
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u=(p:number)=>{const hi=v.getUint32(p+4,true);if(hi>=2097152)throw new BrowserTrackError('format','The .gzi index holds an offset above 2^53.',FIX.format);return hi*4294967296+v.getUint32(p,true);},n=u(0);
  if(n>(b.length-8)/16)throw bad();
  const out:GziEntry[]=[{c:0,u:0}];for(let i=0;i<n;i++){const e={c:u(8+i*16),u:u(16+i*16)},l=out[out.length-1];if(e.c<=l.c||e.u<=l.u)throw new BrowserTrackError('format','The .gzi index is not in ascending order.',FIX.format);out.push(e);}return out;
}
/** The last entry whose uncompressed offset is at most `pos`. */
export function locate(g:GziEntry[],pos:number):GziEntry{
  let lo=0,hi=g.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(g[m].u<=pos)lo=m;else hi=m-1;}return g[lo];
}
