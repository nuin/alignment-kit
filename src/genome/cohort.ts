import {normContig} from './contigs';
import type {Interval,Transcript,PedRow,SampleInput,Column,Cohort,BuildOpts} from './types';
export const MAX_CELLS=50_000_000;
const key=(x:Interval)=>`${normContig(x.contig)}:${x.start}:${x.end}`;
/** For each interval of `ref`, the index of the same interval (contig, start, end) in `a`; null when the sets differ. Duplicates pair in order. */
const align=(a:Interval[],ref:Interval[]):number[]|null=>{
  if(a.length!==ref.length)return null;
  const m=new Map<string,number[]>();
  for(let i=a.length-1;i>=0;i--){const k=key(a[i]),q=m.get(k);if(q)q.push(i);else m.set(k,[i]);}
  const o:number[]=[];
  for(const r of ref){const i=m.get(key(r))?.pop();if(i===undefined)return null;o.push(i);}
  return o;
};
const list=(a:string[])=>a.length>5?a.slice(0,5).join(', ')+` and ${a.length-5} more`:a.join(', ');
interface Ex{s:number;e:number;t:Transcript;i:number}
function exonIndex(genes:Map<string,Transcript>){
  const m=new Map<string,{a:Ex[];max:number}>();
  for(const t of genes.values()){
    const k=normContig(t.contig);let o=m.get(k);if(!o){o={a:[],max:0};m.set(k,o);}
    t.exons.forEach(([s,e],i)=>{o!.a.push({s,e,t,i});if(e-s>o!.max)o!.max=e-s;});
  }
  for(const o of m.values())o.a.sort((x,y)=>x.s-y.s);
  return m;
}
function annotate(iv:Interval,idx:ReturnType<typeof exonIndex>):{gene?:string;exons:number[];strand?:'+'|'-'}{
  const o=idx.get(normContig(iv.contig));if(!o)return {exons:[]};
  const a=o.a;let lo=0,hi=a.length;
  while(lo<hi){const m=(lo+hi)>>1;if(a[m].s<iv.end)lo=m+1;else hi=m;}
  const by=new Map<Transcript,{b:number;x:number[]}>();
  for(let j=lo-1;j>=0&&a[j].s>iv.start-o.max-1;j--){
    const x=a[j],b=Math.min(x.e,iv.end)-Math.max(x.s,iv.start);
    if(b<=0)continue;
    let r=by.get(x.t);if(!r){r={b:0,x:[]};by.set(x.t,r);}r.b+=b;r.x.push(x.t.strand==='+'?x.i+1:x.t.exons.length-x.i);
  }
  let best:Transcript|undefined,br:{b:number;x:number[]}|undefined;
  for(const[t,r]of by)if(!br||r.b>br.b||(r.b===br.b&&t.gene<best!.gene)){best=t;br=r;}
  return best?{gene:best.gene,exons:br!.x.sort((p,q)=>p-q),strand:best.strand}:{exons:[]};
}
export function buildCohort(samples:SampleInput[],opts:BuildOpts={}):Cohort{
  const warnings:string[]=[];let ref:Interval[]|undefined=opts.targets;
  if(!ref){
    const g:{rep:Interval[];n:number}[]=[];
    for(const s of samples){const iv=s.regions.intervals,f=g.find(x=>align(iv,x.rep));if(f)f.n++;else g.push({rep:iv,n:1});}
    for(const x of g)if(!ref||x.n>g.find(y=>y.rep===ref)!.n)ref=x.rep;
  }
  ref=ref||[];const cand=samples.filter(s=>s.regions.intervals.length===ref!.length).length;
  if(cand*ref.length>MAX_CELLS)throw new Error(`Cohort too large: ${cand} samples x ${ref.length} columns = ${cand*ref.length} cells, limit ${MAX_CELLS}`);
  const kept:SampleInput[]=[],maps:number[][]=[],dropped:string[]=[];
  for(const s of samples){const m=s.regions.depth.length===ref.length?align(s.regions.intervals,ref):null;if(m){kept.push(s);maps.push(m);}else dropped.push(s.name);}
  if(dropped.length)warnings.push(`${dropped.length} sample(s) dropped, intervals differ from the reference: ${list(dropped)}`);
  const nc=ref.length,ns=kept.length,rank=new Map<string,number>();
  for(const v of ref){const k=normContig(v.contig);if(!rank.has(k))rank.set(k,rank.size);}
  const perm=Array.from({length:nc},(_,i)=>i).sort((a,b)=>rank.get(normContig(ref![a].contig))!-rank.get(normContig(ref![b].contig))!||ref![a].start-ref![b].start||ref![a].end-ref![b].end||a-b);
  const depth=new Float32Array(ns*nc);
  kept.forEach((s,i)=>{const d=s.regions.depth;for(let j=0;j<nc;j++)depth[i*nc+j]=d[maps[i][perm[j]]];});
  const th=kept.find(s=>s.thresholds)?.thresholds?.thresholds||[];let bases:Uint32Array|undefined;
  const hasT=kept.some(s=>s.thresholds);
  if(hasT){
    const nt=th.length,tm:number[][]=[],ok=ns>0&&kept.every((s,i)=>{
      const x=s.thresholds;if(!x||x.thresholds.length!==nt||!x.thresholds.every((v,q)=>v===th[q])||x.bases.length!==nc*nt)return false;
      const m=x.intervals?align(x.intervals,s.regions.intervals):s.regions.intervals.map((_,q)=>q);if(!m)return false;tm[i]=m;return true;
    });
    if(ok&&nt){bases=new Uint32Array(ns*nc*nt);kept.forEach((s,i)=>{const b=s.thresholds!.bases;for(let j=0;j<nc;j++){const r=tm[i][maps[i][perm[j]]];for(let t=0;t<nt;t++)bases![(i*nc+j)*nt+t]=b[r*nt+t];}});}
    else warnings.push('thresholds files differ between samples or from the intervals; base fractions omitted');
  }
  const idx=opts.genes?exonIndex(opts.genes):undefined,columns:Column[]=[];let grp=-1,pk:string|undefined;
  for(let j=0;j<nc;j++){
    const interval=ref[perm[j]],a=idx?annotate(interval,idx):{exons:[]} as ReturnType<typeof annotate>,k=a.gene?a.gene.toUpperCase():'';
    if(k!==pk||(j>0&&normContig(interval.contig)!==normContig(columns[j-1].interval.contig))){grp++;pk=k;}
    const c:Column={interval,exons:a.exons,group:grp};if(a.gene){c.gene=a.gene;c.strand=a.strand;}columns.push(c);
  }
  if(opts.genes){
    const gc=new Set([...opts.genes.values()].map(t=>normContig(t.contig))),miss=[...rank.keys()].filter(k=>!gc.has(k));
    if(miss.length)warnings.push(`contig(s) missing from the gene model: ${list(miss)}`);
  }
  const names=kept.map(s=>s.name),ped=new Map<string,PedRow>();
  if(opts.ped){
    const ns2=new Set(names),un:string[]=[];
    for(const r of opts.ped){if(ns2.has(r.sample))ped.set(r.sample,r);else un.push(r.sample);}
    if(un.length)warnings.push(`${un.length} pedigree sample(s) not in coverage: ${list(un)}`);
  }
  return {samples:names,columns,depth,thresholds:th,...(bases?{bases}:{}),ped,warnings};
}
export function sampleStats(c:Cohort,top:number):{mean:Float32Array;covered:Float32Array}{
  const ns=c.samples.length,nc=c.columns.length,mean=new Float32Array(ns),covered=new Float32Array(ns);
  if(!nc)return {mean,covered};
  for(let i=0;i<ns;i++){let s=0,k=0;for(let j=0;j<nc;j++){const d=c.depth[i*nc+j];s+=d;if(d>=top)k++;}mean[i]=s/nc;covered[i]=k/nc;}
  return {mean,covered};
}
export function cohortStats(c:Cohort,thresholds:number[]):Float32Array{
  const ns=c.samples.length,nc=c.columns.length,nt=thresholds.length,o=new Float32Array(nc*nt);
  if(!ns)return o;
  for(let j=0;j<nc;j++)for(let t=0;t<nt;t++){let k=0;for(let i=0;i<ns;i++)if(c.depth[i*nc+j]>=thresholds[t])k++;o[j*nt+t]=k/ns;}
  return o;
}
export function depthClass(d:number,thresholds:number[]):number{let k=0;for(const t of thresholds)if(d>=t)k++;return k;}
export function columnsFor(c:Cohort,genes:string[]|null):{cols:number[];unknown:string[]}{
  if(!genes)return {cols:c.columns.map((_,i)=>i),unknown:[]};
  const want=new Set(genes.map(g=>g.toUpperCase())),seen=new Set<string>(),cols:number[]=[];
  c.columns.forEach((x,i)=>{const g=x.gene?.toUpperCase();if(g&&want.has(g)){cols.push(i);seen.add(g);}});
  return {cols,unknown:genes.filter(g=>!seen.has(g.toUpperCase()))};
}
