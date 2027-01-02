import {BrowserTrackError,fileName} from '../formats/errors';
import type {Input} from '../formats/source';
import type {Assembly} from './assembly';
import {isLocus,parseLocus} from './locus';
import {parseTagFilter} from '../formats/tags';
import {badKey,badLocus,CYTO,err,layoutForced,manyHighlights,manySources,namesAlone,unknownLocus} from './msg';
import {STACK_MAX} from './draw/signal';
import {idxUrl,type NamesConfig} from './names';
import {okMeta,okPath} from './trackmeta';
import type {BrowserConfig,Format,Highlight,ResolvedSource,ResolvedTrack,SourceConfig,TrackConfig,TrackInput,TrackType} from './types';
const FMT:[RegExp,Format][]=[[/\.hic$/,'hic'],[/\.cram$/,'cram'],[/\.bam$/,'bam'],[/\.vcf(\.b?gz)?$/,'vcf'],[/\.gff3?(\.b?gz)?$/,'gff3'],[/\.gtf(\.b?gz)?$/,'gtf'],[/\.bed(\.b?gz)?$/,'bed'],[/\.bedpe(\.b?gz)?$/,'bedpe'],[/\.bedgraph(\.b?gz)?$/,'bedgraph'],[/\.(bb|bigbed)$/,'bigbed'],[/\.(bw|bigwig)$/,'bigwig'],[/\.(fa|fasta|fna)(\.b?gz)?$/,'fasta'],[/\.2bit$/,'twobit']];
const TYPE:Record<Format,TrackType>={hic:'hic',cram:'alignment',bam:'alignment',vcf:'variant',gff3:'feature',gtf:'feature',bed:'feature',bedpe:'variant',bigbed:'feature',bedgraph:'signal',bigwig:'signal',fasta:'sequence',twobit:'sequence'};
const path=(u:string)=>u.replace(/[?#].*$/,''),query=(u:string)=>{const i=u.search(/[?#]/);return i<0?'':u.slice(i);};
export const formatOf=(name:string):Format|undefined=>{const p=path(name).toLowerCase();return FMT.find(([r])=>r.test(p))?.[1];};
/** Index names to try, in order; the query string of a signed URL stays on each. */
export function indexCandidates(url:string,format:Format):string[]{
  const p=path(url),q=query(url),gz=/\.b?gz$/i.test(p);
  if(format==='cram')return [p+'.crai',.../\.cram$/i.test(p)?[p.slice(0,-5)+'.crai']:[]].map(x=>x+q);
  if(format==='bam')return [p+'.bai',p.replace(/\.bam$/i,'.bai'),p+'.csi'].map(x=>x+q);
  if(format==='fasta')return [p+'.fai',...gz?[p+'.gzi']:[]].map(x=>x+q);
  if(format==='hic'||format==='bigbed'||format==='bigwig'||format==='twobit'||!gz)return [];
  return [p+'.tbi',p+'.csi'].map(x=>x+q);
}
/** FNV-1a 32 bit as 8 hex digits. */
export function fnv8(s:string):string{let h=0x811c9dc5;for(const b of new TextEncoder().encode(s)){h^=b;h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');}
const base=()=>typeof location!=='undefined'?location.href:undefined;
const abs=(u:string)=>{try{return new URL(u,base()).href;}catch{throw new BrowserTrackError('format',`${u} is not a valid URL.`,'Give an absolute URL, or a path relative to the page.');}};
/** The file name of a URL or path, without its query and decoded. */
export const leaf=(u:string)=>{const q=path(u);let n=q.length;while(n>0&&q[n-1]==='/')n--;const p=q.slice(0,n);try{return decodeURIComponent(p.slice(p.lastIndexOf('/')+1))||p;}catch{return p.slice(p.lastIndexOf('/')+1)||p;}};
const ext=(x:string|File|undefined,ab=abs):Input|undefined=>x===undefined?undefined:typeof x==='string'?ab(x):x;
/** What the default ID hashes: the URL without its query, a file's name and size, or the start of a text. */
const keyOf=(c:TrackConfig):string=>{if(c.sources!==undefined)return Array.isArray(c.sources)?c.sources.map(x=>typeof x==='object'&&x?keyOf(x as TrackConfig):'').join('\0'):'';if(c.url!==undefined){try{return path(abs(c.url));}catch{return c.url;}}return c.file?`${c.file.name}:${c.file.size}`:c.text!==undefined?`text:${c.text.length}:${c.text.slice(0,64)}`:'';};
/** The most sources one track loads. */
export const SRC_MAX=64;
const S1="tracks: [{ name: 'Set 1', sources: [{ url: 'https://data.example.org/a.bw' }, { url: 'https://data.example.org/b.bw' }] }]";
const isObj=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
const nIn=(s:{url?:unknown;file?:unknown;text?:unknown})=>[s.url,s.file,s.text].filter(x=>x!==undefined).length;
/** A track with `sources`: one source is a plain track, 2 or more join in `sources` with source 1 in `data`. */
function multi(c:TrackConfig,id:string):ResolvedTrack{
  const ss:unknown=c.sources,bad=(p:string,v:unknown,a:string)=>err('format',badKey(p,v,a,S1));
  if(!Array.isArray(ss)||!ss.length||!ss.every(isObj))throw bad('sources',ss,'a list of sources, each { url }');
  if(c.type!==undefined&&c.type!=='signal')throw bad('type',c.type,"'signal' when sources is set");
  const list=(ss as SourceConfig[]).slice(0,SRC_MAX);
  list.forEach((s,k)=>{if(nIn(s)!==1)throw bad(`sources[${k}]`,s,'a source with exactly one of url, file or text');});
  const src:ResolvedSource[]=list.map(s=>{
    let data:Input,label:string,url:string|undefined;
    if(s.url!==undefined){url=abs(s.url);data=url;label=leaf(url);}else if(s.file){data=s.file;label=s.file.name;}else{data=new TextEncoder().encode(s.text);label='text';}
    const format=s.format??formatOf(label),index=ext(s.index);
    return {data,index,format,name:typeof s.name==='string'?s.name:label,color:okColor(s.color)?s.color:undefined,indexTried:url&&index===undefined&&format?indexCandidates(url,format):[]};
  });
  const seen=new Map<string,number>(),dup=new Map<string,number>();
  list.forEach((s,k)=>{if(typeof s.name!=='string')dup.set(src[k].name,(dup.get(src[k].name)??0)+1);});
  list.forEach((s,k)=>{if(typeof s.name==='string'||dup.get(src[k].name)!<2)return;const r=(seen.get(src[k].name)??0)+1;seen.set(src[k].name,r);src[k].name+=` (${r})`;});
  if(src.length===1){
    const s=list[0],{sources:_,...o}=c,r:TrackConfig={...o};
    for(const k of ['url','file','text','index','format'] as const)if(s[k]!==undefined)(r as Record<string,unknown>)[k]=s[k];
    const nm=s.name??c.name,co=src[0].color??c.color;if(nm!==undefined)r.name=nm;if(co!==undefined)r.color=co;
    return place(r,id);
  }
  return {id,type:'signal',format:src[0].format??'bigwig',name:c.name??`${src[0].name} and ${src.length-1} more`,data:src[0].data,index:src[0].index,indexTried:src[0].indexTried,options:c,sources:src};
}
function place(c:TrackConfig,id:string):ResolvedTrack{
  const n=[c.url,c.file,c.text,c.sources].filter(x=>x!==undefined).length;
  if(n!==1)throw new BrowserTrackError('format',`A track needs exactly one of url, file, text or sources${c.name?` (${c.name})`:''}.`,'Give each track one url, file, text or sources.');
  if(c.sources!==undefined)return multi(c,id);
  let data:Input,label:string,url:string|undefined;
  if(c.url!==undefined){url=abs(c.url);data=url;label=leaf(url);}
  else if(c.file){data=c.file;label=c.file.name;}
  else{data=new TextEncoder().encode(c.text);label=c.name??'text';}
  const format=c.format??formatOf(label);
  if(!format&&NAMEFILE.test(label))throw err('format',namesAlone(label));
  if(!format)throw new BrowserTrackError('format',`Cannot tell the format of ${label}.`,'Use a known suffix (.hic, .cram, .bam, .vcf.gz, .gff3, .bed, .bedpe, .bb, .bw, .fa, .2bit) or set format.');
  const index=ext(c.index),gzi=ext(c.gzi);
  return {id,type:c.type??TYPE[format],format,name:c.name??label,data,index,gzi,indexTried:url&&index===undefined?indexCandidates(url,format):[],options:c};
}
/** The file name of a track for messages and commands: the URL's last path part, the File's name, else the track name. */
export const fileOf=(t:ResolvedTrack):string=>{const f=fileName(t.data);return f==='<file>'?t.name:f;};
/** One track. `taken` holds the IDs in use: a repeated ID gets `-2`, `-3` and so on, the first one free, and the ID joins `taken`. A track that cannot be placed throws a BrowserTrackError whose `trackId` is that ID. */
export function resolveTrack(t:TrackInput,taken=new Set<string>()):ResolvedTrack{
  const c:TrackConfig=typeof t==='string'?{url:t}:t,b=c.id??fnv8(keyOf(c));let id=b;for(let k=2;taken.has(id);k++)id=`${b}-${k}`;taken.add(id);
  try{return place(c,id);}catch(e){if(e instanceof BrowserTrackError)e.trackId=id;throw e;}
}
/** Every track in order. A track that cannot be placed comes back as its BrowserTrackError and the others still resolve; its ID stays in `taken`. */
export function resolveTracks(tracks:TrackInput[],taken=new Set<string>()):(ResolvedTrack|BrowserTrackError)[]{
  return tracks.map(t=>{try{return resolveTrack(t,taken);}catch(e){return e as BrowserTrackError;}});
}
const IDX=/\.(bai|crai|csi|tbi|fai|gzi)$/i,NAMEFILE=/\.tsv\.bgz(\.idx)?$/i;
/** The name index among dropped files: the first `.tsv.bgz` file whose `.idx` came with it. `rest` holds the other files in order. */
export function pairNames(files:File[]):{names?:{file:File;index:File};rest:File[]}{
  for(const f of files){
    if(!/\.tsv\.bgz$/i.test(f.name))continue;const index=files.find(x=>x.name.toLowerCase()===f.name.toLowerCase()+'.idx');
    if(index)return {names:{file:f,index},rest:files.filter(x=>x!==f&&x!==index)};
  }
  return {rest:files};
}
/** The inputs of a name index. `url` is the absolute data URL, which column 7 resolves against; `name` is the file name. */
export interface ResolvedNames{data:Input;index:Input;url?:string;name:string}
type Bad=[path:string,value:unknown,accepted:string,example:string];
const EX="names: 'https://data.example.org/names.tsv.bgz'",isFile=(x:unknown):x is File=>typeof Blob!=='undefined'&&x instanceof Blob;
/** What `names` gives: the inputs to read, the file name a session waits for, or the key that is wrong. */
function namesOf(n:unknown,abs0=abs):{names?:ResolvedNames;local?:string;bad?:Bad}{
  const no=(...b:Bad|[])=>({bad:b.length?b:['names',n,'a URL or file',EX] as Bad});
  if(typeof n==='string'){if(!n.trim())return no();try{const url=abs0(n);return {names:{data:url,index:idxUrl(url),url,name:leaf(url)}};}catch{return no();}}
  if(typeof n!=='object'||n===null||Array.isArray(n)||isFile(n))return no();
  const c=n as Record<string,unknown>,{url,file,local,index}=c;
  if([url,file,local].filter(x=>x!==undefined).length!==1)return no();
  if(index!==undefined&&(typeof index==='string'?!index.trim():!isFile(index)))return no('names.index',index,'a URL or file',"names: { url: 'https://data.example.org/names.tsv.bgz', index: 'https://data.example.org/names.tsv.bgz.idx' }");
  if(local!==undefined)return typeof local==='string'&&local?{local}:no('names.local',local,'a file name',"names: { local: 'names.tsv.bgz' }");
  try{
    const ix=index===undefined?undefined:ext(index as string|File,abs0);
    if(url!==undefined){if(typeof url!=='string'||!url.trim())return no('names.url',url,'a URL',EX);const u=abs0(url);return {names:{data:u,index:ix??idxUrl(u),url:u,name:leaf(u)}};}
    if(!isFile(file))return no('names.file',file,'a File','names: { file: namesFile, index: idxFile }');
    return ix===undefined?no('names.index',index,'a URL or file','names: { file: namesFile, index: idxFile }'):{names:{data:file,index:ix,name:file.name}};
  }catch{return no();}
}
/** The key of `names` that is wrong, by the browser's own rules, for a caller with no page: a relative URL passes. */
export const namesBad=(n:unknown):Bad|undefined=>namesOf(n,u=>new URL(u,'https://page.invalid/').href).bad;
/** The name index of a config, or the file name a session waits for. A `names` value that `checkConfig` reports gives neither. */
export const resolveNames=(n:NamesConfig|undefined):{names?:ResolvedNames;local?:string}=>n===undefined?{}:namesOf(n);
/** The allowed values of the enumerated track options, one table for the config check, the track view, the saved state and the menu. */
export const READ_H:readonly number[]=[10,4,1];
/** The fixed heights of a sample row of a genotype matrix, in px. */
export const SAMPLE_H:readonly number[]=[8,4,1];
export const ALLOWED={colorBy:['strand','firstOfPair','mapq','pairs','tag','modifications'],junctions:['on','off'],groupBy:['tag'],sortBy:['base','strand','mapq'],groupKind:['ins','del'],modCode:['m','h','a','other'],layout:['overlay','stacked','heatmap'],scale:['shared','each'],arcs:['on','off']} as const satisfies Record<string,readonly string[]>;
/** True for the `group` of an alignment track: a whole number of 1 or more. */
export const okGroup=(x:unknown):x is number=>Number.isInteger(x)&&(x as number)>0;
/** True for the `groupContig` of an alignment track: a contig name of 1 to 200 characters. */
export const okContig=(x:unknown):x is string=>typeof x==='string'&&!!x&&x.length<=200;
/** True for the `insertMin` or `insertMax` of an alignment track: a whole number of 0 or more. */
export const okInsert=(x:unknown):x is number=>Number.isInteger(x)&&(x as number)>=0;
/** True for the `modThreshold` of an alignment track: 0.1 to 0.9 in steps of 0.1. */
export const okCut=(x:unknown):x is number=>typeof x==='number'&&x>=0.1&&x<=0.9&&Math.round(x*10)/10===x;
/** True for the `colorTag` or `groupTag` of an alignment track: a letter and a letter or digit. */
export const okTag=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9]$/.test(x);
/** True for the `filterTag` of an alignment track: a tag, a colon and 1 or more values split at commas, as `parseTagFilter` takes them, in at most 200 characters. */
export const okFilter=(x:unknown):x is string=>typeof x==='string'&&x.length<=200&&!!parseTagFilter(x);
/** The most highlights a browser holds. */
export const HL_MAX=100;
/** The track color rule: at most 64 characters of names, numbers and CSS function punctuation, and no `url(`. */
export const okColor=(c:unknown):c is string=>typeof c==='string'&&c.length<=64&&/^[\w#(),.%\s-]+$/.test(c)&&!/url\s*\(/i.test(c);
/** A `highlights` entry by its shape: a string is the locus, and a color that breaks the color rule is left out. Undefined for any other value. */
export function highlightOf(x:unknown):Highlight|undefined{
  if(typeof x==='string')return {locus:x};if(typeof x!=='object'||x===null)return undefined;
  const {locus,color}=x as Record<string,unknown>;return typeof locus==='string'?{locus,...(okColor(color)?{color}:{})}:undefined;
}
const EXH="highlights: ['chr1:1,000-2,000']",EXC="highlights: [{ locus: 'chr1:1,000-2,000', color: '#c33' }]";
/** The 2a config values that are wrong, each as a `format` error with `trackId` `config` that names the key path, the value and an example. The rest of the config still loads. With `a`, a highlight may name a contig of the assembly that holds a colon. */
export function checkConfig(c:BrowserConfig,a?:Assembly):BrowserTrackError[]{
  const out:BrowserTrackError[]=[],b=c.names===undefined?undefined:namesOf(c.names).bad,hl:unknown=c.highlights,no=(...k:Bad)=>out.push(err('format',badKey(...k),'config'));
  if(b)no(...b);
  const cy:unknown=c.assembly?.cytobands;if(cy!==undefined&&typeof cy!=='string'&&!(cy instanceof File))no('assembly.cytobands',cy,'a URL or a File',CYTO);
  const tm:unknown=c.trackMeta;if(tm!==undefined&&!(typeof tm==='string'&&tm.trim()!=='')&&!(tm instanceof File))no('trackMeta',tm,'a URL or a File',"trackMeta: 'https://data.example.org/tracks.tsv'");
  if(hl!==undefined&&!Array.isArray(hl))no('highlights',hl,'a list of loci',EXH);
  else if(hl){
    if(hl.length>HL_MAX)out.push(err('format',manyHighlights(hl.length),'config'));
    hl.slice(0,HL_MAX).forEach((x:unknown,i)=>{
      const p=`highlights[${i}]`,o=typeof x==='object'&&x!==null&&!Array.isArray(x)?x as Record<string,unknown>:undefined,l=o?o.locus:x;
      if(typeof x!=='string'&&!o){no(p,x,'a locus or { locus, color }',EXC);return;}
      if(typeof l!=='string'||!isLocus(l,a))out.push(err('format',badLocus(o?p+'.locus':p,l),'config'));
      else if(a&&!parseLocus(l,a))out.push(err('format',unknownLocus(o?p+'.locus':p,l),'config'));
      if(o&&o.color!==undefined&&!okColor(o.color))no(p+'.color',o.color,'a CSS color of at most 64 characters',EXC);
    });
  }
  const U="'https://data.example.org/ref.2bit'",fr=(x:unknown,p:string,e=`tracks: [{ url: ${U}, frames: 3 }]`)=>{if(x!==undefined&&x!==0&&x!==3&&x!==6)no(p,x,'0, 3 or 6',e);};
  const B="tracks: [{ url: 'https://data.example.org/reads.bam', ",V="tracks: [{ url: 'https://data.example.org/calls.vcf.gz', ",en=(x:unknown,p:string,ok:readonly string[],e:string)=>{if(x!==undefined&&!ok.includes(x as string))no(p,x,ok.map(v=>`'${v}'`).join(' or '),B+e+' }]');};
  if(Array.isArray(c.tracks))c.tracks.forEach((t,i)=>{
    if(typeof t!=='object'||t===null)return;const p=`tracks[${i}].`;fr(t.frames,p+'frames');
    if(t.category!==undefined&&!okPath(t.category))no(p+'category',t.category,'a list of 1 to 8 names of 1 to 64 characters without a slash',"tracks: [{ url: 'https://data.example.org/reads.bam', category: ['Reads', 'Tumor'] }]");
    if(t.metadata!==undefined){const b=okMeta(t.metadata).bad;if(b)no(p+'metadata'+b[0],b[1],b[2],"tracks: [{ url: 'https://data.example.org/reads.bam', metadata: { tissue: 'liver' } }]");}
    const ens=(x:unknown,k:'layout'|'scale',e:string)=>{if(x!==undefined&&!(ALLOWED[k] as readonly string[]).includes(x as string))no(p+k,x,ALLOWED[k].map(v=>`'${v}'`).join(' or '),S1.slice(0,-3)+e+' }]');};
    ens(t.layout,'layout',", layout: 'stacked'");ens(t.scale,'scale',", scale: 'each'");
    if(t.sources!==undefined){
      const ss:unknown=t.sources,S=(q:string,v:unknown,a:string)=>no(p+q,v,a,S1);
      if(!Array.isArray(ss)||!ss.length||!ss.every(isObj))S('sources',ss,'a list of sources, each { url }');
      else{
        if(t.type!==undefined&&t.type!=='signal')S('type',t.type,"'signal' when sources is set");
        if(ss.length>SRC_MAX)out.push(err('format',manySources(p+'sources',ss.length),'config'));
        if((t.layout==='overlay'||t.layout==='stacked')&&ss.length>STACK_MAX)out.push(err('format',layoutForced(p+'layout',t.layout,ss.length),'config'));
        (ss as Record<string,unknown>[]).slice(0,SRC_MAX).forEach((s,k)=>{
          const q=`sources[${k}]`,m=nIn(s);
          if(m!==1&&!(m===0&&typeof s.local==='string'))S(q,s,'a source with exactly one of url, file or text');
          if(s.name!==undefined&&typeof s.name!=='string')S(q+'.name',s.name,'a name text');
          if(s.color!==undefined&&!okColor(s.color))S(q+'.color',s.color,'a CSS color of at most 64 characters');
        });
      }
    }
    if(t.group!==undefined&&!okGroup(t.group))no(p+'group',t.group,'a whole number of 1 or more',B+'group: 3001 }]');
    if(t.groupContig!==undefined&&!okContig(t.groupContig))no(p+'groupContig',t.groupContig,'a contig name of 1 to 200 characters',B+"group: 3001, groupContig: 'chr17' }]");
    en(t.groupKind,p+'groupKind',ALLOWED.groupKind,"group: 3001, groupKind: 'ins'");en(t.colorBy,p+'colorBy',ALLOWED.colorBy,"colorBy: 'strand'");if(t.readHeight!==undefined&&t.readHeight!=='auto'&&!READ_H.includes(t.readHeight as number))no(p+'readHeight',t.readHeight,"'auto', 10, 4 or 1",B+"readHeight: 4 }]");en(t.junctions,p+'junctions',ALLOWED.junctions,"junctions: 'on'");en(t.arcs,p+'arcs',ALLOWED.arcs,"arcs: 'off'");if(t.modThreshold!==undefined&&!okCut(t.modThreshold))no(p+'modThreshold',t.modThreshold,'0.1 to 0.9 in steps of 0.1',B+"colorBy: 'modifications', modThreshold: 0.7 }]");en(t.modCode,p+'modCode',ALLOWED.modCode,"colorBy: 'modifications', modCode: 'm'");en(t.groupBy,p+'groupBy',ALLOWED.groupBy,"groupBy: 'tag', groupTag: 'HP'");
    // A grouping takes the place of the one after it: tag grouping, then allele grouping, then Sort at center.
    const tg=t.groupBy==='tag',GT=" which takes the place of ";
    if(t.groupKind!==undefined&&t.group===undefined&&ALLOWED.groupKind.includes(t.groupKind))no(p+'groupKind',t.groupKind,'used without a group position',B+"group: 3001, groupKind: 'ins' }]");
    if(tg&&t.group!==undefined)no(p+'group',t.group,"used beside groupBy: 'tag',"+GT+'an allele grouping',B+'group: 3001 }]');
    if((tg||t.group!==undefined)&&t.sortBy!==undefined)no(p+'sortBy',t.sortBy,tg?"used beside groupBy: 'tag',"+GT+'Sort at center':'used beside group,'+GT+'Sort at center',B+"sortBy: 'base' }]");
    for(const k of ['colorTag','groupTag'] as const)if(t[k]!==undefined&&!okTag(t[k]))no(p+k,t[k],'a tag of 2 characters, a letter and a letter or digit',B+(k==='colorTag'?"colorBy: 'tag', colorTag: 'HP' }]":"groupBy: 'tag', groupTag: 'HP' }]"));
    if(t.filterTag!==undefined&&!okFilter(t.filterTag))no(p+'filterTag',t.filterTag,'a tag and its values, as TAG:value or TAG:value1,value2, in at most 200 characters',B+"filterTag: 'RG:sample1' }]");
    if(t.quality!==undefined&&typeof t.quality!=='boolean')no(p+'quality',t.quality,'true or false',B+'quality: false }]');
    if(t.mateLinks!==undefined&&typeof t.mateLinks!=='boolean')no(p+'mateLinks',t.mateLinks,'true or false',B+'mateLinks: false }]');
    if(t.pairs!==undefined&&typeof t.pairs!=='boolean')no(p+'pairs',t.pairs,'true or false',B+'pairs: true }]');
    if(t.genotypes!==undefined){
      const f=t.format??formatOf(typeof t.url==='string'?t.url:t.file?.name??t.local??t.name??''),ty=t.type??(f&&TYPE[f]);
      if(typeof t.genotypes!=='boolean')no(p+'genotypes',t.genotypes,'true or false',V+'genotypes: true }]');
      else if(f==='bedpe'||(ty&&ty!=='variant'))no(p+'genotypes',t.genotypes,'set on a VCF track only',V+'genotypes: true }]');
    }
    if(t.sampleHeight!==undefined&&t.sampleHeight!=='auto'&&!SAMPLE_H.includes(t.sampleHeight as number))no(p+'sampleHeight',t.sampleHeight,"'auto', 8, 4 or 1",V+'sampleHeight: 4 }]');
    const IE=B+'insertMin: 250, insertMax: 450 }]',a=t.insertMin,z=t.insertMax;let ok=true;
    for(const k of ['insertMin','insertMax'] as const)if(t[k]!==undefined&&!okInsert(t[k])){no(p+k,t[k],'a whole number of 0 or more',IE);ok=false;}
    if(ok&&a!>z!)no(p+'insertMin',a,`at most the insertMax of ${z}`,IE);
  });
  const sq=c.assembly?.sequence;if(typeof sq==='object'&&sq!==null&&!(typeof Blob!=='undefined'&&sq instanceof Blob))fr((sq as TrackConfig).frames,'assembly.sequence.frames',`assembly: { sequence: { url: ${U}, frames: 3 } }`);
  return out;
}
/** True for a URL or file name that ends in .gzi, the query aside. */
export const isGzi=(x:unknown):boolean=>typeof x==='string'&&/\.gzi$/i.test(path(x));
/** Group dropped files into tracks: each data file takes the index files named for it, in any drop order. */
export function pairFiles(files:File[]):TrackConfig[]{
  const idx=new Map<string,File>();for(const f of files)if(IDX.test(f.name))idx.set(f.name.toLowerCase(),f);
  const out:TrackConfig[]=[];
  for(const f of files){
    if(IDX.test(f.name))continue;
    const fm=formatOf(f.name),c:TrackConfig={file:f};
    if(fm)for(const cand of indexCandidates(f.name,fm)){const x=idx.get(cand.toLowerCase());if(!x)continue;if(isGzi(x.name))c.gzi=x;else if(!c.index)c.index=x;}
    out.push(c);
  }
  return out;
}
