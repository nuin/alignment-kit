import {abortError,BrowserTrackError} from './errors';
/** `p` for one caller: `sig` rejects this caller with AbortError and leaves `p` running for the others. */
const share=<T>(p:Promise<T>,sig?:AbortSignal):Promise<T>=>sig?.aborted?Promise.reject(abortError()):!sig?p:new Promise((ok,no)=>{const f=()=>no(abortError());sig.addEventListener('abort',f,{once:true});p.then(ok,no).finally(()=>sig.removeEventListener('abort',f));});
/** One shared load: `f` runs without a signal on the first call, each caller's signal rejects only that caller, and a failure other than a format error is dropped so the next call retries. */
export function once<T>(f:()=>Promise<T>):(sig?:AbortSignal)=>Promise<T>{
  let c:Promise<T>|undefined;
  return sig=>{if(sig?.aborted)return Promise.reject(abortError());if(!c){const p=c=f();p.catch(e=>{if(c===p&&!(e instanceof BrowserTrackError&&e.code==='format'))c=undefined;});}return share(c,sig);};
}
/** `once` per key. */
export function onceBy<T>(f:(k:string)=>Promise<T>):(k:string,sig?:AbortSignal)=>Promise<T>{
  const m=new Map<string,(sig?:AbortSignal)=>Promise<T>>();
  return (k,sig)=>{let g=m.get(k);if(!g)m.set(k,g=once(()=>f(k)));return g(sig);};
}
