export type GenomeInput=File|Blob|string|ArrayBuffer;
export interface ByteSource{size():Promise<number|undefined>;read(start:number,end:number):Promise<Uint8Array>;all():Promise<Uint8Array>}
export const URL_RE=/^(https?:|blob:|data:|\/|\.\/)/;
const fromBytes=(b:Uint8Array):ByteSource=>({size:async()=>b.length,read:async(s,e)=>b.subarray(Math.min(s,b.length),Math.max(Math.min(e,b.length),Math.min(s,b.length))),all:async()=>b});
const fromBlob=(b:Blob):ByteSource=>({size:async()=>b.size,read:async(s,e)=>new Uint8Array(await b.slice(s,Math.max(s,e)).arrayBuffer()),all:async()=>new Uint8Array(await b.arrayBuffer())});
function fromUrl(url:string,init?:RequestInit):ByteSource {
  let full:Uint8Array|undefined,total:number|undefined;
  const get=async(range?:string)=>{
    const h=new Headers(init?.headers);if(range)h.set('Range',range);
    const r=await fetch(url,{...init,headers:h});if(r.status===416){total=0;return new Uint8Array(0);}
    if(!r.ok)throw new Error(`Request failed (${r.status}): ${url}`);
    const b=new Uint8Array(await r.arrayBuffer());
    if(r.status===206){const m=/\/(\d+)\s*$/.exec(r.headers.get('content-range')||'');if(m)total=+m[1];}else{full=b;total=b.length;}
    return b;
  };
  return {
    size:async()=>{if(total===undefined)await get('bytes=0-0');return total;},
    read:async(s,e)=>{if(e<=s)return new Uint8Array(0);if(full)return full.subarray(s,e);const b=await get(`bytes=${s}-${e-1}`);const f=full as Uint8Array|undefined;return f?f.subarray(s,e):b;},
    all:async()=>full||await get()
  };
}
export function byteSource(input:GenomeInput,fetchInit?:RequestInit):ByteSource {
  if(typeof input==='string')return URL_RE.test(input)?fromUrl(input,fetchInit):fromBytes(new TextEncoder().encode(input));
  if(input instanceof ArrayBuffer)return fromBytes(new Uint8Array(input));
  return fromBlob(input);
}
