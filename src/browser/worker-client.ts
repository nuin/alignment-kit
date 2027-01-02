import {abortError,BrowserTrackError,type ErrorCode} from '../formats/errors';
import type {FetchPolicy} from '../formats/source';
import type {WorkerSource} from '../types';
import type {TrackData} from './data/types';
import type {TrackHost} from './host';
import type {DetailItem,FetchJob,HostAssembly,NameSource,TrackInfo} from './host-util';
import type {NameLine} from './names';
import type {ResolvedTrack,TrackConfig} from './types';
/** Worker code as text. Single-file builds set it with a build-time define; it is undeclared everywhere else. */
declare const __MSA_BROWSER_WORKER__:string|undefined;
/** Private, self-contained decoder factory supplied only by the global build. */
declare const __AK_CRAM__:()=>unknown,__AK_HIC__:()=>unknown;
let inlineUrl:string|undefined;
/** A factory result, a module worker at `source`, the inlined worker from a blob URL, or the sibling browser-worker.js, in that order. */
export function spawnBrowserWorker(source?:WorkerSource):Worker{
  if(typeof source==='function')return source();
  if(source)return new Worker(source,{type:'module'});
  return typeof __MSA_BROWSER_WORKER__==='string'?new Worker(inlineUrl??=URL.createObjectURL(new Blob(['const __AK_CRAM__=',__AK_CRAM__.toString(),',__AK_HIC__=',__AK_HIC__.toString(),';\n',__MSA_BROWSER_WORKER__],{type:'text/javascript'}))):new Worker(new URL('./browser-worker.js',import.meta.url),{type:'module'});
}
/** The policy both paths use and a worker can clone: no signal, headers as a plain object, the page origin filled in. One object for the browser's life, because readers key cached bytes by the identity of `fetchInit`. */
function plainPolicy(p:FetchPolicy={}):FetchPolicy{
  const o:FetchPolicy={...p};
  if(p.fetchInit){const {signal:_s,headers,...r}=p.fetchInit;o.fetchInit={...r,...(headers?{headers:Object.fromEntries(new Headers(headers))}:{})};}
  if(o.pageOrigin===undefined&&typeof location!=='undefined')o.pageOrigin=location.origin;
  return o;
}
type Kind='open'|'fetch'|'detail'|'names';
type OnProgress=(read:number,total:number)=>void;
interface Pending{kind:Kind;track:string;key?:object;resolve:(v:any)=>void;reject:(e:unknown)=>void;stop:()=>void;progress?:OnProgress}
interface WireError{name:string;message:string;code?:ErrorCode;fix?:string;trackId?:string}
/** Track options without the data inputs. The worker gets the data through `ResolvedTrack.data`, `index` and `gzi`, so a text track is not cloned twice on open and never on fetch. */
const lean=(o:TrackConfig):TrackConfig=>{const {url:_u,file:_f,text:_t,index:_i,gzi:_g,sources:_s,...r}=o;return r;};
const fromWire=(e:WireError):Error=>e.name==='AbortError'?abortError():e.code?new BrowserTrackError(e.code,e.message,e.fix??'',e.trackId):new Error(e.message);
/**
 * One worker for the browser's life; it holds the open files, the caches and the parsed indexes. With `enabled` false, or where `Worker` is missing, the same `TrackHost` runs on the main thread.
 *
 * A new `fetch` for a track rejects that track's previous `fetch` with the same `key` with an AbortError and aborts its reads, so each region of a track fetches under a key of its own; `detail` does the same among detail requests, and `open` among all three whatever their key. A reply reaches its caller only while its job ID is pending, so a cancelled job whose reads finish later delivers nothing.
 */
export class BrowserWorker{
  private worker?:Worker;private host?:TrackHost;private hp?:Promise<TrackHost>;
  private pending=new Map<number,Pending>();private next=0;private policy:FetchPolicy;private asm?:HostAssembly;private nm?:NameSource;
  constructor(private source?:WorkerSource,private enabled=true,policy?:FetchPolicy){this.policy=plainPolicy(policy);}
  /** The main-thread host, loaded on first use so a bundle that runs the worker never carries it. Settings sent before it loads are applied when it does. */
  private mkHost():Promise<TrackHost>{if(this.hp)return this.hp;const p:Promise<TrackHost>=this.hp=import('./host').then(({TrackHost:T})=>{const h=new T();if(this.hp===p){this.host=h;if(this.asm)h.assembly(this.asm);if(this.nm)h.names(this.nm,this.policy);}return h;},e=>{if(this.hp===p)this.hp=undefined;throw e;});return p;}
  private drop(match:(p:Pending)=>boolean):void{for(const [id,p] of [...this.pending])if(match(p)){this.pending.delete(id);p.stop();p.reject(abortError());}}
  private job<T>(kind:Kind,track:string,payload:Record<string,unknown>,local:(h:TrackHost,s:AbortSignal,progress?:OnProgress)=>Promise<T>,progress?:OnProgress,key?:object):Promise<T>{
    this.drop(p=>p.track===track&&(kind==='open'||p.kind===kind&&p.key===key));
    return new Promise<T>((resolve,reject)=>{
      const id=++this.next,done=(f:()=>void)=>{if(this.pending.delete(id))f();};
      if(!this.enabled||typeof Worker==='undefined'){
        const c=new AbortController();this.pending.set(id,{kind,track,key,resolve,reject,stop:()=>c.abort()});
        this.mkHost().then(h=>c.signal.aborted?Promise.reject(abortError()):local(h,c.signal,progress&&((r,n)=>{if(this.pending.has(id))progress(r,n);}))).then(r=>done(()=>resolve(r)),e=>done(()=>reject(e)));return;
      }
      this.pending.set(id,{kind,track,key,resolve,reject,progress,stop:()=>this.worker?.postMessage({kind:'cancel',id})});
      try{
        if(!this.worker){
          const w=this.worker=spawnBrowserWorker(this.source);
          w.onmessage=({data})=>{const p=this.pending.get(data.id);if(!p)return;if(data.kind==='progress'){p.progress?.(data.read,data.total);return;}this.pending.delete(data.id);if(data.error)p.reject(fromWire(data.error));else p.resolve(data.result);};
          w.onerror=()=>{const all=[...this.pending.values()];this.pending.clear();this.worker=undefined;w.terminate?.();for(const p of all)p.reject(new Error('The browser worker could not start. Check the worker URL and your Content Security Policy, or use worker: false.'));};
          w.postMessage({kind:'policy',policy:this.policy});if(this.asm)w.postMessage({kind:'assembly',assembly:this.asm});if(this.nm)w.postMessage({kind:'index',names:this.nm});
        }
        this.worker.postMessage({id,kind,...payload});
      }catch(e){done(()=>reject(e));}
    });
  }
  /** `progress` gets the bytes read and the file size while a text file without an index loads whole. */
  open(t:ResolvedTrack,progress?:OnProgress):Promise<TrackInfo>{return this.job('open',t.id,{track:{...t,options:lean(t.options)},progress:!!progress},(h,_s,p)=>h.open(t,this.policy,p),progress);}
  /** `j` is 0-based half-open and already padded (`padWindow`). `progress` gets the bytes read and the bytes planned (0 while unknown) until the job settles or is cancelled; see `TrackHost.fetch`. `key` names the region the fetch is for. */
  fetch(j:FetchJob,progress?:OnProgress,key?:object):Promise<TrackData>{return this.job('fetch',j.track,{job:{...j,options:lean(j.options)},progress:!!progress},(h,s,p)=>h.fetch(j,s,p),progress,key);}
  detail(track:string,item:DetailItem):Promise<Record<string,unknown>>{return this.job('detail',track,{track,item},(h,s)=>h.detail(track,item,s));}
  /** Sets the name index that `names` searches, or clears it. Kept, and sent again to a worker that starts later. */
  nameIndex(n?:NameSource):void{this.nm=n;this.host?.names(n,this.policy);this.worker?.postMessage({kind:'index',names:n});}
  /** Name lines whose key starts with `q`, at most `limit`. Each search is its own job: a later one does not cancel it. */
  names(q:string,limit:number):Promise<NameLine[]>{return this.job('names',`\0names${this.next}`,{q,limit},(h,s)=>h.search(q,limit,s));}
  /** Names the reference track (an open FASTA or 2bit, the assembly sequence) and the alias rows for later fetches. Kept, and sent again to a worker that starts later. */
  assembly(a:HostAssembly):void{this.asm={...(a.ref!==undefined?{ref:a.ref}:{}),aliases:(a.aliases??[]).map(r=>[...r])};this.host?.assembly(this.asm);this.worker?.postMessage({kind:'assembly',assembly:this.asm});}
  /** Rejects the track's pending jobs with an AbortError; their late replies are dropped. With `key`, only the fetches under that key. */
  cancel(track:string,key?:object):void{this.drop(p=>p.track===track&&(!key||p.key===key));}
  /** Cancels the track's jobs and frees its reader. */
  close(track:string):void{this.cancel(track);this.host?.close(track);this.worker?.postMessage({kind:'close',track});}
  destroy():void{this.drop(()=>true);this.worker?.terminate();this.worker=this.host=this.hp=undefined;}
}
