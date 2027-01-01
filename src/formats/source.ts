import {concat} from '../genome/bgzf';
import {resolveUrl,unsatisfiedSize} from '../genome/source';
import {abortError,BrowserTrackError,FIX,isAbort} from './errors';
import {BLOCK_CACHE,PAGE,PAGE_CACHE,PLAIN_CAP,QUERY_BYTES} from './limits';
import {Lru} from './lru';
export type Input=string|URL|Blob|ArrayBuffer|Uint8Array;
export interface FetchPolicy{fetchInit?:RequestInit;allowOrigins?:string[];pageOrigin?:string}
export class PageCache extends Lru<Uint8Array>{constructor(max=PAGE_CACHE){super(max,v=>v.length);}}
export class BlockCache extends Lru<Uint8Array>{constructor(max=BLOCK_CACHE){super(max,v=>v.length);}}
export interface FetchGate{take(origin:string,signal?:AbortSignal):Promise<()=>void>}
export interface OpenOptions{policy?:FetchPolicy;pages?:PageCache;blocks?:BlockCache;gate?:FetchGate}
export interface Reader{readonly key:string;size(signal?:AbortSignal):Promise<number>;read(start:number,end:number,signal?:AbortSignal):Promise<Uint8Array>}
const originOf=(u:string)=>{try{return new URL(u).origin;}catch{return undefined;}};
function initFor(url:string,p?:FetchPolicy):RequestInit|undefined{
  const init=p?.fetchInit;if(!init)return undefined;const o=originOf(url);if(o===undefined)return init;
  const page=p?.pageOrigin??(typeof location!=='undefined'?location.origin:undefined);
  return o===page||(p?.allowOrigins||[]).some(a=>(originOf(a)??a)===o)?init:undefined;
}
const EMPTY=new Uint8Array(0);
let uid=0,cid=0;
const creds=new WeakMap<RequestInit,number>();
/** Reader key: the bare URL without credentials, else the URL plus an id for this RequestInit object, so readers with different credentials share no cached bytes. */
const keyOf=(url:string,init?:RequestInit)=>{if(!init)return url;let t=creds.get(init);if(t===undefined)creds.set(init,t=++cid);return `${url}\0cred${t}`;};
function memory(key:string,len:number,slice:(s:number,e:number)=>Uint8Array|Promise<Uint8Array>):Reader{
  return {key,size:async()=>len,read:async(s,e,sig)=>{if(sig?.aborted)throw abortError();s=Math.min(Math.max(s,0),len);e=Math.min(Math.max(e,s),len);return e>s?await slice(s,e):EMPTY;}};
}
interface Run{ctrl:AbortController;waiters:number;done:Promise<Map<number,Uint8Array>>;pages:number[]}
function remote(raw:string|URL,o:OpenOptions):Reader{
  const url=resolveUrl(String(raw)),init=initFor(url,o.policy),key=keyOf(url,init),cache=o.pages??new PageCache();
  const ck=(i:number)=>key+'\0'+i;
  let full:Uint8Array|undefined,total:number|undefined;
  const inflight=new Map<number,Run>();
  const page=(i:number)=>full?full.subarray(i*PAGE,(i+1)*PAGE):undefined;
  const noRange=()=>new BrowserTrackError('no-range',`The server ignored the Range request for ${url} and the file is above 64 MiB.`,FIX.noRange(url));
  async function body(r:Response,cap:number):Promise<Uint8Array>{
    const cl=r.headers.get('content-length');
    if(cl!==null&&+cl>cap){await r.body?.cancel();throw noRange();}
    if(!r.body){const a=new Uint8Array(await r.arrayBuffer());if(a.length>cap)throw noRange();return a;}
    const rd=r.body.getReader(),ch:Uint8Array[]=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap){await rd.cancel();throw noRange();}ch.push(value);}
    return concat(ch);
  }
  async function fetchRun(first:number,last:number,signal:AbortSignal):Promise<Map<number,Uint8Array>>{
    if(!o.gate)return fetchGated(first,last,signal);
    const free=await o.gate.take(originOf(url)??url,signal);
    try{return await fetchGated(first,last,signal);}finally{free();}
  }
  async function fetchGated(first:number,last:number,signal:AbortSignal):Promise<Map<number,Uint8Array>>{
    const h=new Headers(init?.headers);h.set('Range',`bytes=${first*PAGE}-${(last+1)*PAGE-1}`);
    let r:Response;
    try{r=await fetch(url,{...init,headers:h,redirect:'manual',signal});}
    catch(e){if(isAbort(e))throw e;throw new BrowserTrackError('cors',`Could not fetch ${url}. The host blocked the request or the network failed.`,FIX.cors);}
    if(r.type==='opaqueredirect'||(r.status>=300&&r.status<400))throw new BrowserTrackError('redirect',`${url} answered with a redirect.`,FIX.redirect(url));
    const out=new Map<number,Uint8Array>();
    if(r.status===416){total??=unsatisfiedSize(r,first===0);return out;}
    if(!r.ok)throw new BrowserTrackError('http',`Request failed (${r.status}): ${url}`,FIX.http(url));
    if(r.status===200){
      const f=await body(r,PLAIN_CAP);full??=f;total=full.length;
      for(let i=first;i<=last;i++)out.set(i,page(i)!);return out;
    }
    const b=await body(r,(last-first+1)*PAGE),cr=r.headers.get('content-range')||'',st=/bytes\s+(\d+)-/.exec(cr),m=/\/(\d+)\s*$/.exec(cr);
    if(st&&+st[1]!==first*PAGE)throw noRange();
    if(m)total=+m[1];
    for(let i=first;i<=last;i++){
      const p=b.slice((i-first)*PAGE,(i-first+1)*PAGE);out.set(i,p);
      if(p.length)cache.set(ck(i),p);
      if(p.length<PAGE&&total===undefined)total=i*PAGE+p.length;
    }
    return out;
  }
  function start(first:number,last:number):Run{
    const ctrl=new AbortController(),pages:number[]=[];for(let i=first;i<=last;i++)pages.push(i);
    const run:Run={ctrl,waiters:0,pages,done:undefined as never};
    run.done=fetchRun(first,last,ctrl.signal).finally(()=>{for(const i of pages)if(inflight.get(i)===run)inflight.delete(i);});
    run.done.catch(()=>{});
    for(const i of pages)inflight.set(i,run);return run;
  }
  async function read(s:number,e:number,signal?:AbortSignal):Promise<Uint8Array>{
    if(signal?.aborted)throw abortError();
    if(total!==undefined)e=Math.min(e,total);
    if(e-s>QUERY_BYTES)throw new BrowserTrackError('too-large',`A read of ${e-s} bytes exceeds the ${QUERY_BYTES} byte query cap for ${url}.`,FIX.query);
    if(e<=s)return EMPTY;
    const a=Math.floor(s/PAGE),z=Math.floor((e-1)/PAGE),got=new Map<number,Uint8Array>(),waits=new Set<Run>();
    let miss:number[]=[];
    const flush=()=>{if(miss.length){waits.add(start(miss[0],miss[miss.length-1]));miss=[];}};
    for(let i=a;i<=z;i++){
      const p=page(i)??cache.get(ck(i));
      if(p){flush();got.set(i,p);continue;}
      const f=inflight.get(i);
      if(f){flush();waits.add(f);continue;}
      if(miss.length&&miss[miss.length-1]!==i-1)flush();
      miss.push(i);
    }
    flush();
    if(waits.size){
      const rs=[...waits];for(const r of rs)r.waiters++;
      let off:(()=>void)|undefined;
      const abort=new Promise<never>((_,rej)=>{if(!signal)return;const f=()=>rej(abortError());signal.addEventListener('abort',f,{once:true});off=()=>signal.removeEventListener('abort',f);});
      abort.catch(()=>{});
      try{
        const res=await Promise.race([Promise.all(rs.map(r=>r.done)),abort]);
        for(const m of res)for(const [i,p] of m)got.set(i,p);
      }finally{
        off?.();
        for(const r of rs){if(--r.waiters===0){for(const i of r.pages)if(inflight.get(i)===r)inflight.delete(i);r.ctrl.abort();}}
      }
    }
    if(total!==undefined)e=Math.min(e,total);
    if(e<=s)return EMPTY;
    const out=new Uint8Array(e-s),z2=Math.floor((e-1)/PAGE);let n=0;
    for(let i=a;i<=z2;i++){
      const p=got.get(i)??page(i)??cache.get(ck(i))??EMPTY,lo=Math.max(s,i*PAGE)-i*PAGE,hi=Math.min(e,(i+1)*PAGE)-i*PAGE;
      const part=p.subarray(Math.min(lo,p.length),Math.min(hi,p.length));out.set(part,i*PAGE+lo-s);n=i*PAGE+lo-s+part.length;
      if(part.length<hi-lo)break;
    }
    return n===out.length?out:out.slice(0,n);
  }
  async function size(signal?:AbortSignal):Promise<number>{
    for(let i=0;total===undefined;i++){const p=await read(i*PAGE,(i+1)*PAGE,signal);if(p.length<PAGE&&total===undefined)total=i*PAGE+p.length;}
    return total;
  }
  return {key,size,read};
}
export function open(input:Input,o:OpenOptions={}):Reader{
  if(typeof input==='string'||input instanceof URL)return remote(input,o);
  const key=`mem:${++uid}`;
  if(input instanceof Uint8Array)return memory(key,input.length,(s,e)=>input.subarray(s,e));
  if(input instanceof ArrayBuffer){const b=new Uint8Array(input);return memory(key,b.length,(s,e)=>b.subarray(s,e));}
  return memory(key,input.size,async(s,e)=>new Uint8Array(await input.slice(s,e).arrayBuffer()));
}
