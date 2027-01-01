/** A string is a URL when it starts with http:, https:, blob:, data:, / or ./ (never //), else it is the text itself; `{url}` and `{text}` say which without guessing. */
export type GenomeInput=File|Blob|string|ArrayBuffer|{url:string}|{text:string};
/** Origins that may receive `init`: `origin` is the page (a worker is told it), `allow` the caller's extra origins. */
export interface Trust{origin?:string;allow?:string[]}
export interface Net{fetchInit?:RequestInit;allowOrigins?:string[];pageOrigin?:string}
export interface ByteSource{size():Promise<number|undefined>;read(start:number,end:number):Promise<Uint8Array>;all():Promise<Uint8Array>}
export const URL_RE=/^(https?:|blob:|data:|\/|\.\/)/;
const base=()=>typeof document!=='undefined'?document.baseURI:typeof location!=='undefined'?location.href:undefined;
/** `u` against the page base; unchanged when it cannot be resolved (no page, as in Node). */
export function resolveUrl(u:string):string{try{return new URL(u,base()).href;}catch{return u;}}
const originOf=(u:string)=>{try{return new URL(u).origin;}catch{return undefined;}};
/** `init` only for the page origin or an allowed origin; a URL that cannot be resolved has no origin and counts as same-origin. */
function initFor(url:string,init:RequestInit|undefined,t?:Trust):RequestInit|undefined{
  if(!init)return init;const o=originOf(url);if(o===undefined)return init;
  const page=t?.origin??(typeof location!=='undefined'?location.origin:undefined);
  return o===page||(t?.allow||[]).some(a=>(originOf(a)??a)===o)?init:undefined;
}
const fromBytes=(b:Uint8Array):ByteSource=>({size:async()=>b.length,read:async(s,e)=>b.subarray(Math.min(s,b.length),Math.max(Math.min(e,b.length),Math.min(s,b.length))),all:async()=>b});
const fromBlob=(b:Blob):ByteSource=>({size:async()=>b.size,read:async(s,e)=>new Uint8Array(await b.slice(s,Math.max(s,e)).arrayBuffer()),all:async()=>new Uint8Array(await b.arrayBuffer())});
/** A 416 says the requested start was past EOF. Only a range starting at zero proves the file is empty. */
export function unsatisfiedSize(r:Response,fromZero:boolean):number|undefined{
  const m=/^bytes +\*\/(\d+)$/i.exec(r.headers.get('content-range')??'');
  return m&&Number.isSafeInteger(+m[1])?+m[1]:fromZero?0:undefined;
}
function fromUrl(url:string,fi?:RequestInit,t?:Trust):ByteSource {
  url=resolveUrl(url);const init=initFor(url,fi,t);
  let full:Uint8Array|undefined,total:number|undefined;
  const get=async(range?:string)=>{
    const h=new Headers(init?.headers);if(range)h.set('Range',range);
    const r=await fetch(url,init?{...init,headers:h,redirect:'error'}:{headers:h});if(r.status===416){total??=unsatisfiedSize(r,!!range?.startsWith('bytes=0-'));return new Uint8Array(0);}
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
export function byteSource(input:GenomeInput,fetchInit?:RequestInit,trust?:Trust):ByteSource {
  if(typeof input==='string'){
    if(input.startsWith('//'))throw new Error('Protocol-relative URL rejected. Use {url} for a cross-origin file or {text} for the text itself.');
    return URL_RE.test(input)?fromUrl(input,fetchInit,trust):fromBytes(new TextEncoder().encode(input));
  }
  if(input instanceof ArrayBuffer)return fromBytes(new Uint8Array(input));
  if('url' in input&&typeof input.url==='string')return fromUrl(input.url,fetchInit,trust);
  if('text' in input&&typeof input.text==='string')return fromBytes(new TextEncoder().encode(input.text));
  return fromBlob(input as Blob);
}
