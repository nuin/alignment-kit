import {byteSource,type ByteSource,type GenomeInput,type Net} from './source';
import {inflate,readBgzfRange} from './bgzf';
import {readIndex,queryLines,type TabixIndex} from './tabix';
import {parseRegions,parseThresholds,parseWide,parseBed,parseGenes,parsePed} from './parsers';
import {parseVcfHeader,parseVcfLines,type VcfHeader,type VariantBlock} from './vcf';
import {buildCohort} from './cohort';
import {normContig} from './contigs';
import type {Cohort,SampleInput} from './types';
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface CoverageEntry{name?:string;regions:GenomeInput;thresholds?:GenomeInput}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeSources{coverage:CoverageEntry[]|FileList|GenomeInput;targets?:GenomeInput;genes?:GenomeInput;variants?:{vcf:GenomeInput;index?:GenomeInput};pedigree?:GenomeInput;fetchInit?:RequestInit;/** Origins besides the page's that also receive `fetchInit`. */allowOrigins?:string[];/** Set by the viewer for the worker. */pageOrigin?:string}
export interface VariantResult{block:VariantBlock;total:number;warnings:string[]}
interface Vcf{header:VcfHeader;src?:ByteSource;index?:TabixIndex;lines?:string[]}
/** Open VCF state of one GenomeWorker (or of the worker script); `gen` numbers loads so a superseded or cancelled load installs nothing. */
export interface Session{vcf?:Vcf;gen:number}
export const newSession=():Session=>({gen:0});
const isBlob=(x:unknown):x is Blob=>typeof Blob!=='undefined'&&x instanceof Blob;
const src_=(i:GenomeInput,n?:Net)=>byteSource(i,n?.fetchInit,{origin:n?.pageOrigin,allow:n?.allowOrigins});
const txt=async(i:GenomeInput,n?:Net)=>new TextDecoder().decode(await inflate(await src_(i,n).all()));
const list=(a:string[])=>a.length>5?a.slice(0,5).join(', ')+` and ${a.length-5} more`:a.join(', ');
const KEY=/^(.*?)\.(regions|thresholds)\.bed(\.gz)?$/i;
function pair(files:File[]):{entries:CoverageEntry[];warnings:string[]}{
  const m=new Map<string,{name:string;regions?:File;thresholds?:File}>(),warnings:string[]=[];
  for(const f of files){
    const k=KEY.exec(f.name);if(!k){warnings.push(`coverage file ignored, name is not *.regions.bed[.gz] or *.thresholds.bed[.gz]: ${f.name}`);continue;}
    let e=m.get(k[1]);if(!e){e={name:k[1]};m.set(k[1],e);}e[k[2].toLowerCase() as 'regions'|'thresholds']=f;
  }
  const entries:CoverageEntry[]=[];
  for(const e of m.values()){if(e.regions)entries.push({name:e.name,regions:e.regions,...(e.thresholds?{thresholds:e.thresholds}:{})});else warnings.push(`thresholds file without a regions file: ${e.name}`);}
  return {entries,warnings};
}
/** Pairs `<sample>.regions.bed[.gz]` with `<sample>.thresholds.bed[.gz]` by prefix; a thresholds file with no regions file is dropped. */
export const pairCoverage=(files:File[]):CoverageEntry[]=>pair(files).entries;
const header=(n:string,ws:string[],w:string[])=>{if(ws.length)w.push(`${n}: ${ws.length} line(s) skipped, first ${ws[0]}`);};
async function minStart(index:TabixIndex){
  let m:{block:number;offset:number}|undefined;
  for(const c of index.contigs)for(const k of index.chunks(c,0,2**29))if(!m||k.start.block<m.block||(k.start.block===m.block&&k.start.offset<m.offset))m=k.start;
  return m;
}
async function openVcf(v:{vcf:GenomeInput;index?:GenomeInput},n?:Net):Promise<Vcf>{
  const src=src_(v.vcf,n);
  if(v.index){
    const index=await readIndex(await src_(v.index,n).all()),m=await minStart(index);
    const text=new TextDecoder().decode(m?await readBgzfRange(src,{block:0,offset:0},m):await inflate(await src.all()));
    return {src,index,header:parseVcfHeader(text)};
  }
  const lines=new TextDecoder().decode(await inflate(await src.all())).split('\n'),h=parseVcfHeader(lines.filter(l=>l[0]==='#').join('\n'));
  return {header:h,lines:lines.filter(l=>l&&l[0]!=='#')};
}
export async function loadCohort(src:GenomeSources,ses:Session=newSession()):Promise<Cohort>{
  const my=++ses.gen,w:string[]=[],inputs:SampleInput[]=[],c=src.coverage;ses.vcf=undefined;
  if(Array.isArray(c)&&c.length&&c.every(isBlob)||(typeof FileList!=='undefined'&&c instanceof FileList)){
    const p=pair(Array.from(c as ArrayLike<File>));w.push(...p.warnings);
    return finish(ses,my,src,w,await entries(p.entries,w,src));
  }
  if(Array.isArray(c))return finish(ses,my,src,w,await entries(c as CoverageEntry[],w,src));
  const ws:string[]=[],t=parseWide(await txt(c as GenomeInput,src),ws),ni=t.intervals.length;header('coverage table',ws,w);
  t.samples.forEach((name,i)=>inputs.push({name,regions:{intervals:t.intervals,depth:t.depth.subarray(i*ni,(i+1)*ni)}}));
  return finish(ses,my,src,w,inputs);
}
async function entries(es:CoverageEntry[],w:string[],f?:Net):Promise<SampleInput[]>{
  const out:SampleInput[]=[];
  for(let i=0;i<es.length;i++){
    const e=es[i],fn=isBlob(e.regions)&&'name' in e.regions?KEY.exec(String((e.regions as File).name)):null,name=e.name??(fn?fn[1]:`sample${i+1}`),ws:string[]=[];
    const s:SampleInput={name,regions:parseRegions(await txt(e.regions,f),ws)};header(name,ws,w);
    if(e.thresholds){const wt:string[]=[];s.thresholds=parseThresholds(await txt(e.thresholds,f),wt);header(name,wt,w);}
    out.push(s);
  }
  return out;
}
async function finish(ses:Session,my:number,src:GenomeSources,w:string[],inputs:SampleInput[]):Promise<Cohort>{
  const pw:string[]=[],targets=src.targets?parseBed(await txt(src.targets,src),pw):undefined,genes=src.genes?parseGenes(await txt(src.genes,src),undefined,pw):undefined,ped=src.pedigree?parsePed(await txt(src.pedigree,src),pw):undefined;
  header('annotation input',pw,w);
  const cohort=buildCohort(inputs,{targets,genes,ped});cohort.warnings.push(...w);if(genes)cohort.genes=genes;
  let v:Vcf|undefined;
  if(src.variants){
    v=await openVcf(src.variants,src);const have=new Set(cohort.samples),extra=v.header.samples.filter(s=>!have.has(s));
    if(extra.length)cohort.warnings.push(`${extra.length} VCF sample(s) not in coverage: ${list(extra)}`);
  }
  if(my===ses.gen)ses.vcf=v;
  return cohort;
}
const span=(f:string[])=>{const s=+f[1]-1,m=/(?:^|;)END=(\d+)/.exec(f[7]||'');return [s,Math.max(m?+m[1]:s+(f[3]?.length||1),s+1)];};
/** Genotypes of the cohort samples for records overlapping the 0-based half-open range; at most `limit` records, `total` counts all of them. */
export async function queryVariants(ses:Session,samples:string[],contig:string,start:number,end:number,limit:number):Promise<VariantResult>{
  const v=ses.vcf;if(!v)throw new Error('No variants loaded');
  let lines:string[];
  if(v.index)lines=await queryLines(v.src!,v.index,contig,start,end);
  else{const want=normContig(contig);lines=v.lines!.filter(l=>{const f=l.replace(/\r$/,'').split('\t');if(normContig(f[0])!==want)return false;const [s,e]=span(f);return s<end&&e>start;});}
  const total=lines.length,w:string[]=[],at=new Map(v.header.samples.map((s,i)=>[s,i])),cols=samples.map(s=>at.get(s)??-1),miss=cols.filter(x=>x<0).length;
  if(miss)w.push(`${miss} of ${samples.length} cohort sample(s) not found in the VCF`);
  if(total>limit){lines=lines.slice(0,limit);w.push(`${total} variants in range, showing the first ${limit}`);}
  return {block:parseVcfLines(lines,v.header,cols,w),total,warnings:w};
}
