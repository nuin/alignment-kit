import {loadCohort,queryVariants,newSession,type GenomeSources,type VariantResult} from './load';
import type {Cohort} from './types';
import type {WorkerSource} from '../types';
/** Worker code as text. Single-file builds set it with a build-time define; it is undeclared everywhere else. */
declare const __MSA_GENOME_WORKER__:string|undefined;
let inlineUrl:string|undefined;
/** A factory result, a module worker at `source`, the inlined worker from a blob URL, or the sibling genome-worker.js, in that order. */
export function spawnGenomeWorker(source?:WorkerSource):Worker {
  if(typeof source==='function')return source();
  if(source)return new Worker(source,{type:'module'});
  return typeof __MSA_GENOME_WORKER__==='string' ? new Worker(inlineUrl??=URL.createObjectURL(new Blob([__MSA_GENOME_WORKER__],{type:'text/javascript'}))) : new Worker(new URL('./genome-worker.js',import.meta.url),{type:'module'});
}
type Kind='load'|'variants';
interface Pending{kind:Kind;resolve:(v:any)=>void;reject:(e:Error)=>void}
const abort=()=>new DOMException('Operation cancelled','AbortError');
/** One worker for the viewer's life. It keeps the open VCF and its index between `variants` calls; `cancel` ignores late replies by job id and leaves the worker running. */
export class GenomeWorker {
  private worker?:Worker;
  private pending=new Map<number,Pending>();
  private next=0;
  private samples:string[]=[];
  private ses=newSession();
  constructor(private source?:WorkerSource, private enabled=true) {}
  private job<T>(kind:Kind,payload:Record<string,unknown>,fallback:()=>Promise<T>):Promise<T> {
    this.cancel(kind);
    return new Promise<T>((resolve,reject)=>{
      const id=++this.next;this.pending.set(id,{kind,resolve,reject});
      const done=(f:()=>void)=>{if(this.pending.delete(id))f();};
      if(!this.enabled||typeof Worker==='undefined'){fallback().then(r=>done(()=>resolve(r)),e=>done(()=>reject(e)));return;}
      try {
        if(!this.worker){
          const w=this.worker=spawnGenomeWorker(this.source);
          w.onmessage=({data})=>{const p=this.pending.get(data.id);if(!p)return;this.pending.delete(data.id);if(data.error)p.reject(new Error(data.error));else p.resolve(data.result);};
          w.onerror=()=>{const all=[...this.pending.values()];this.pending.clear();this.worker=undefined;w.terminate?.();for(const p of all)p.reject(new Error('The genome worker could not start. Check the worker URL and your Content Security Policy, or use worker: false.'));};
        }
        this.worker.postMessage({id,kind,...payload});
      } catch(e){done(()=>reject(e as Error));}
    });
  }
  load(src:GenomeSources):Promise<Cohort> {
    const c=src.coverage,sources={...src,coverage:typeof FileList!=='undefined'&&c instanceof FileList?Array.from(c):c} as GenomeSources;
    return this.job<Cohort>('load',{sources},()=>loadCohort(sources,this.ses)).then(r=>{this.samples=r.samples;return r;});
  }
  variants(contig:string,start:number,end:number,limit=5000):Promise<VariantResult> {
    const samples=this.samples;
    return this.job<VariantResult>('variants',{samples,contig,start,end,limit},()=>queryVariants(this.ses,samples,contig,start,end,limit));
  }
  /** Rejects pending jobs of `kind` (all when omitted) with an AbortError; their late replies are dropped. */
  cancel(kind?:Kind) {
    if(!kind||kind==='load')this.ses.gen++;
    for(const [id,p] of [...this.pending])if(!kind||p.kind===kind){this.pending.delete(id);p.reject(abort());}
  }
  destroy() {this.cancel();this.worker?.terminate();this.worker=undefined;}
}
