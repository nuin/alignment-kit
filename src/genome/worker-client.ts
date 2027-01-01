import {URL_RE,resolveUrl} from './source';
import {loadCohort,queryVariants,newSession,type GenomeSources,type CoverageEntry,type VariantResult} from './load';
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
const abs=<T>(x:T):T=>typeof x==='string'?(URL_RE.test(x)&&!x.startsWith('//')?resolveUrl(x) as T:x):x&&typeof x==='object'&&typeof (x as {url?:unknown}).url==='string'?{url:resolveUrl((x as unknown as {url:string}).url)} as unknown as T:x;
const absE=(e:CoverageEntry):CoverageEntry=>e&&typeof e==='object'&&!(typeof Blob!=='undefined'&&e instanceof Blob)?{...e,regions:abs(e.regions),...(e.thresholds?{thresholds:abs(e.thresholds)}:{})}:e;
/** The copy of the sources sent to a worker: URLs resolved against the page, fetch options reduced to cloneable fields. */
export function workerSources(s:GenomeSources):GenomeSources{
  const c=s.coverage,o:GenomeSources={...s,coverage:Array.isArray(c)?(c as CoverageEntry[]).map(absE):abs(c)};
  for(const k of ['targets','genes','pedigree'] as const)if(s[k]!==undefined)o[k]=abs(s[k]);
  if(s.variants)o.variants={...s.variants,vcf:abs(s.variants.vcf),...(s.variants.index!==undefined?{index:abs(s.variants.index)}:{})};
  if(typeof location!=='undefined')o.pageOrigin=location.origin;
  if(s.fetchInit){const {signal:_s,headers,...r}=s.fetchInit;o.fetchInit={...r,...(headers?{headers:Object.fromEntries(new Headers(headers))}:{})};}
  return o;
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
          w.onmessage=({data})=>{
            const p=this.pending.get(data.id);
            // A load can be cancelled after the worker posts its reply.
            if(data.staged)w.postMessage({kind:'settle',id:data.id,accept:!!p});
            if(!p)return;
            this.pending.delete(data.id);if(data.error)p.reject(new Error(data.error));else p.resolve(data.result);
          };
          w.onerror=()=>{const all=[...this.pending.values()];this.pending.clear();this.worker=undefined;w.terminate?.();for(const p of all)p.reject(new Error('The genome worker could not start. Check the worker URL and your Content Security Policy, or use worker: false.'));};
        }
        this.worker.postMessage({id,kind,...payload});
      } catch(e){done(()=>reject(e as Error));}
    });
  }
  load(src:GenomeSources):Promise<Cohort> {
    const c=src.coverage,sources={...src,coverage:typeof FileList!=='undefined'&&c instanceof FileList?Array.from(c):c} as GenomeSources;
    const next=newSession();
    return this.job<Cohort>('load',{sources:this.enabled?workerSources(sources):sources,stage:true},()=>loadCohort(sources,next)).then(r=>{
      this.ses=next;this.samples=r.samples;return r;
    });
  }
  variants(contig:string,start:number,end:number,limit=5000):Promise<VariantResult> {
    const samples=this.samples;
    return this.job<VariantResult>('variants',{samples,contig,start,end,limit},()=>queryVariants(this.ses,samples,contig,start,end,limit));
  }
  /** Rejects pending jobs of `kind` (all when omitted) with an AbortError; their late replies are dropped. */
  cancel(kind?:Kind) {
    for(const [id,p] of [...this.pending])if(!kind||p.kind===kind){this.pending.delete(id);p.reject(abort());}
  }
  destroy() {this.cancel();this.ses=newSession();this.samples=[];this.worker?.terminate();this.worker=undefined;}
}
