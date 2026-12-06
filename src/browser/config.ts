import {BrowserTrackError} from '../formats/errors';
import type {Input} from '../formats/source';
import type {Format,ResolvedTrack,TrackConfig,TrackInput,TrackType} from './types';
const FMT:[RegExp,Format][]=[[/\.bam$/,'bam'],[/\.vcf(\.b?gz)?$/,'vcf'],[/\.gff3?(\.b?gz)?$/,'gff3'],[/\.gtf(\.b?gz)?$/,'gtf'],[/\.bed(\.b?gz)?$/,'bed'],[/\.bedgraph(\.b?gz)?$/,'bedgraph'],[/\.(bb|bigbed)$/,'bigbed'],[/\.(bw|bigwig)$/,'bigwig'],[/\.(fa|fasta|fna)(\.b?gz)?$/,'fasta'],[/\.2bit$/,'twobit']];
const TYPE:Record<Format,TrackType>={bam:'alignment',vcf:'variant',gff3:'feature',gtf:'feature',bed:'feature',bigbed:'feature',bedgraph:'signal',bigwig:'signal',fasta:'sequence',twobit:'sequence'};
const path=(u:string)=>u.replace(/[?#].*$/,''),query=(u:string)=>{const i=u.search(/[?#]/);return i<0?'':u.slice(i);};
export const formatOf=(name:string):Format|undefined=>{const p=path(name).toLowerCase();return FMT.find(([r])=>r.test(p))?.[1];};
/** Index names to try, in order; the query string of a signed URL stays on each. */
export function indexCandidates(url:string,format:Format):string[]{
  const p=path(url),q=query(url),gz=/\.b?gz$/i.test(p);
  if(format==='bam')return [p+'.bai',p.replace(/\.bam$/i,'.bai'),p+'.csi'].map(x=>x+q);
  if(format==='fasta')return [p+'.fai',...gz?[p+'.gzi']:[]].map(x=>x+q);
  if(format==='bigbed'||format==='bigwig'||format==='twobit'||!gz)return [];
  return [p+'.tbi',p+'.csi'].map(x=>x+q);
}
/** FNV-1a 32 bit as 8 hex digits. */
export function fnv8(s:string):string{let h=0x811c9dc5;for(const b of new TextEncoder().encode(s)){h^=b;h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');}
const base=()=>typeof location!=='undefined'?location.href:undefined;
const abs=(u:string)=>new URL(u,base()).href;
const leaf=(u:string)=>{const p=path(u).replace(/\/+$/,'');try{return decodeURIComponent(p.slice(p.lastIndexOf('/')+1))||p;}catch{return p.slice(p.lastIndexOf('/')+1)||p;}};
const ext=(x:string|File|undefined):Input|undefined=>x===undefined?undefined:typeof x==='string'?abs(x):x;
export function resolveTracks(tracks:TrackInput[]):ResolvedTrack[]{
  const seen=new Map<string,number>();
  return tracks.map(t=>{
    const c:TrackConfig=typeof t==='string'?{url:t}:t;
    const n=[c.url,c.file,c.text].filter(x=>x!==undefined).length;
    if(n!==1)throw new BrowserTrackError('format',`A track needs exactly one of url, file or text${c.name?` (${c.name})`:''}.`,'Give each track one url, file or text.');
    let data:Input,label:string,key:string,url:string|undefined;
    if(c.url!==undefined){url=abs(c.url);data=url;label=leaf(url);key=path(url);}
    else if(c.file){data=c.file;label=c.file.name;key=`${c.file.name}:${c.file.size}`;}
    else{data=new TextEncoder().encode(c.text);label=c.name??'text';key=`text:${c.text!.length}:${c.text!.slice(0,64)}`;}
    const format=c.format??formatOf(label);
    if(!format)throw new BrowserTrackError('format',`Cannot tell the format of ${label}.`,'Use a known suffix (.bam, .vcf.gz, .gff3, .bed, .bb, .bw, .fa, .2bit) or set format.');
    let id=c.id??fnv8(key);const k=seen.get(id)??0;seen.set(id,k+1);if(k)id=`${id}-${k+1}`;
    const index=ext(c.index),gzi=ext(c.gzi);
    return {id,type:c.type??TYPE[format],format,name:c.name??label,data,index,gzi,indexTried:url&&index===undefined?indexCandidates(url,format):[],options:c};
  });
}
const IDX=/\.(bai|csi|tbi|fai|gzi)$/i;
/** Group dropped files into tracks: each data file takes the index files named for it, in any drop order. */
export function pairFiles(files:File[]):TrackConfig[]{
  const idx=new Map<string,File>();for(const f of files)if(IDX.test(f.name))idx.set(f.name.toLowerCase(),f);
  const out:TrackConfig[]=[];
  for(const f of files){
    if(IDX.test(f.name))continue;
    const fm=formatOf(f.name),c:TrackConfig={file:f};
    if(fm)for(const cand of indexCandidates(f.name,fm)){const x=idx.get(cand.toLowerCase());if(!x)continue;if(/\.gzi$/i.test(x.name))c.gzi=x;else if(!c.index)c.index=x;}
    out.push(c);
  }
  return out;
}
