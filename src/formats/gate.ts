import {abortError} from './errors';
import {FETCH_MAX} from './limits';
import type {FetchGate} from './source';
/**
 * Contract: `take(origin,signal)` resolves a release function once fewer than `max` slots of that origin are held, else it queues FIFO per origin.
 * The release frees the slot once; a second call does nothing. A waiter whose signal aborts leaves the queue and rejects with an AbortError; a signal already aborted rejects at once.
 * One Gate per browser. Readers opened with `{gate}` take a slot per HTTP request, never for a File, Blob or bytes input.
 */
export class Gate implements FetchGate{
  private o=new Map<string,{n:number;q:(()=>void)[]}>();
  constructor(private max=FETCH_MAX){}
  take(origin:string,signal?:AbortSignal):Promise<()=>void>{
    if(signal?.aborted)return Promise.reject(abortError());
    let s=this.o.get(origin);if(!s)this.o.set(origin,s=({n:0,q:[]}));
    const st=s,free=()=>{let d=false;return()=>{if(d)return;d=true;const w=st.q.shift();if(w)w();else if(--st.n===0&&!st.q.length)this.o.delete(origin);};};
    if(st.n<this.max){st.n++;return Promise.resolve(free());}
    return new Promise((ok,bad)=>{
      const go=()=>{signal?.removeEventListener('abort',ab);ok(free());},
        ab=()=>{const i=st.q.indexOf(go);if(i>=0)st.q.splice(i,1);bad(abortError());};
      st.q.push(go);signal?.addEventListener('abort',ab,{once:true});
    });
  }
}
