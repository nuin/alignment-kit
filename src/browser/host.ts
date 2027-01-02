import {noReads} from '../formats/read-batch';
import {BamFile,tagsText,type ReadBatch} from '../formats/bam';
import {emptyBins,type SignalBins} from '../formats/bbi';
import type {BedRecord} from '../formats/bed';
import {bedRecords,parseBedGraph} from '../formats/bedgraph';
import {BigBed} from '../formats/bigbed';
import {BigWig} from '../formats/bigwig';
import {abortError,BrowserTrackError,FIX,isAbort} from '../formats/errors';
import {IndexedFasta} from '../formats/fasta';
import {Gate} from '../formats/gate';
import {GffReader,type Feature} from '../formats/gff';
import {budget,MOD_CALLS,type Budget} from '../formats/limits';
import {indexBytes,magic} from '../formats/hts-index';
import {BlockCache,open,PageCache,type FetchPolicy,type Input,type OpenOptions} from '../formats/source';
import {TabixFile,type TabixOptions} from '../formats/tabix-file';
import {BedpeReader} from '../formats/bedpe';
import {TwoBit} from '../formats/twobit';
import type {Contig,Progress,QueryOptions} from '../formats/types';
import {gtWindow} from '../formats/gt';
import {VcfReader,type VcfRecord} from '../formats/vcf';
import {parseTagFilter} from '../formats/tags';
import {normContig} from '../genome/contigs';
import {parseMods,readMods} from './data/mods';
import {parseSa} from './data/sa';
import {coverage,downsample,junctions,keepReads,layoutReads,gather,subset} from './data/alignment';
import {chooseMode,density,DENSITY_ABOVE,featureKey,layoutFeatures} from './data/features';
import {summarize} from './data/signal';
import type {GtCells} from '../formats/gt';
import type {AlignmentData,FeatureData,SignalData,SourceFail,TrackData,VariantData} from './data/types';
import {variantArrays} from './data/variants';
import {joinsIndex} from './data/joins-index';
import {fileOf,isGzi,leaf} from './config';
import {hicFailure,cramFailure,err,sourceFormat} from './msg';
import {NameIndex} from './names-index';
import type {NameLine} from './names';
import {pack} from './data/pack';
import type {ResolvedTrack} from './types';
import {READS_MAX,variantKey,readName,readKey,type FetchJob,type TrackInfo,type HostAssembly,type DetailItem,type IndexType,type NameSource} from './host-util';
interface Ctx{signal:AbortSignal;budget:Budget;mods:number;progress?:Progress;rows?:Map<string,number>;ref:(contig:string,start:number,end:number,length?:number)=>Promise<string|undefined>}
type Detail=Record<string,unknown>;
/** One open file. `get` loads a window, `none` is the same window without records, `one` finds an item again for the detail panel. */
interface Rd{info:TrackInfo;get(j:FetchJob,c:Ctx):Promise<TrackData>;none(j:FetchJob,c:Ctx):TrackData;one(contig:string,i:DetailItem,c:Ctx):Promise<Detail|undefined>;seq?:(contig:string,start:number,end:number,o:QueryOptions)=>Promise<string>}
/** The index type of the index `ix`, read whole once; undefined when it does not load. */
const kindOf=async(ix:Input|undefined,o:OpenOptions):Promise<IndexType|undefined>=>{
  if(ix===undefined)return undefined;
  try{const b=await indexBytes(open(ix,o));return magic(b,'BAI')?'BAI':magic(b,'CSI')?'CSI':magic(b,'TBI')?'tabix':undefined;}catch{return undefined;}
};
const q=(c:Ctx):QueryOptions=>({signal:c.signal,budget:c.budget,progress:c.progress});
const px=(j:FetchJob)=>j.bpPerPx>0?Math.max(1,Math.min(65536,Math.ceil((j.end-j.start)/j.bpPerPx))):1;
/** The window of a result. Every data builder calls it first, so a cancelled job stops here, before it lays out data or writes rows to the track's cache. */
const span=(j:FetchJob,c:Ctx)=>{if(c.signal.aborted)throw abortError();return {start:j.start,end:j.end,truncated:c.budget.truncated};};
const wide=(i:DetailItem):[number,number]=>[i.start,Math.max(i.end,i.start+1)];
/** Above DENSITY_ABOVE items a result carries density and typed arrays only: no record objects to clone. */
function featureData(list:Feature[]|BedRecord[],j:FetchJob,c:Ctx):FeatureData{
  const f:(Feature|BedRecord)[]=list,mode=chooseMode(f.length,0,Infinity,j.options.mode??'expanded'),d=density(Int32Array.from(f,x=>x.start),Int32Array.from(f,x=>x.end),j.start,j.end,px(j));
  if(f.length>DENSITY_ABOVE)return {type:'feature',...span(j,c),mode,count:f.length,features:[],rows:new Int32Array(0),density:d};
  return {type:'feature',...span(j,c),mode,count:f.length,features:list,rows:layoutFeatures(list,c.rows!,mode==='collapsed'?'collapsed':'expanded'),density:d};
}
function variantData(r:VcfRecord[],j:FetchJob,c:Ctx,bad?:VariantData['bad'],gt?:GtCells):VariantData{
  const at=variantArrays(r);for(const x of r)x.samples='';const rs=r.length>DENSITY_ABOVE?[]:r;
  return {type:'variant',...span(j,c),...(gt?{gt}:{}),records:rs,...(rs.length&&j.options.arcs!=='off'?{jx:joinsIndex(rs,j.contig)}:{}),at,breakends:r.filter(x=>x.mate||x.sv?.single).length,...(bad?{bad}:{}),...(chooseMode(r.length,0,Infinity,j.options.mode??'expanded')==='density'?{density:density(at.start,at.end,j.start,j.end,px(j))}:{})};
}
function signalData(s:SignalBins,j:FetchJob,c:Ctx):SignalData{const how=j.options.summary??'mean';return {type:'signal',...span(j,c),how,values:summarize(s,j.start,j.end,px(j),how)};}
/** Downsamples the padded batch `b`, then keeps the reads that overlap the window: the result's batch, coverage, junctions and layout hold those only. `ref` is undefined when no reference bases were read, which sets `noRef`; a window without reads passes ''. `tid` is the contig's index in the file; with `pairs` both mates of a pair are kept or dropped, and laid out on one row. */
function readData(b:ReadBatch,ref:string|undefined,j:FetchJob,c:Ctx,tid=-1):AlignmentData{
  const o=j.options,tg=o.groupBy==='tag'?o.groupTag:undefined,f={hideSecondary:!!o.hideSecondary,hideSupplementary:!!o.hideSupplementary,minMapq:o.minMapq??0,tag:o.filterTag?parseTagFilter(o.filterTag):undefined},pr=o.pairs?{tid}:undefined,ds=downsample(b,keepReads(b,f),100,100,pr?.tid);
  const to=new Int32Array(b.n).fill(-1),inn:number[]=[];for(let i=0;i<b.n;i++)if(b.end[i]>j.start&&b.start[i]<j.end)to[i]=inn.push(i)-1;
  const w=inn.length===b.n?b:subset(b,Uint32Array.from(inn)),kp=keepReads(w,f),idx=Uint32Array.from(Array.from(ds,i=>to[i]).filter(i=>i>=0));
  return {type:'alignment',...span(j,c),tid,cov:coverage(w,kp,j.start,j.end,ref),layout:layoutReads(w,idx,ref,j.start,o.sortBy&&!tg?{by:o.sortBy,at:j.center??Math.floor((j.start+j.end)/2)}:undefined,tg?{tag:tg}:o.group?{at:o.group-1,kind:o.groupKind??'base'}:undefined,kp,pr),batch:{...w,qual:new Uint8Array(0)},keep:kp,junctions:junctions(w,kp,j.start,j.end),...(sa(w,idx,j)),...(ref===undefined?{noRef:true as const}:{}),...((o.colorBy as string|undefined)==='modifications'&&j.end>j.start?{mods:parseMods(w,kp,c.mods,j.start,j.end)}:{})};
}
const sa=(w:ReadBatch,idx:Uint32Array,j:FetchJob)=>{const s=(j.share??0)>1&&j.options.mateLinks!==false?parseSa(w,idx):undefined;return s?{sa:s}:{};};
/** The zoom-in state: the window of the job without reads, coverage or a reference read. */
const zoomed=(j:FetchJob,c:Ctx):AlignmentData=>({...readData(noReads(),'',{...j,end:j.start},c),end:j.end,zoom:true});
/** The largest number of 100 bp buckets left of an alignment query that `whole` reads. */
const EDGE=16;
/** Adds to `b`, the reads of job `j` from `a` on, the reads it lacks from each 100 bp bucket left of `a` where a read of the window starts, so downsampling sees those buckets whole: the bucket's reads that end by `a`. Each bucket is a query of its own 100 bp, nearest the window first. At most EDGE of them run, on one budget of their own; a bucket that budget cuts short is left out, with every bucket past it. */
async function whole(bf:Pick<BamFile,'read'>,b:ReadBatch,a:number,j:FetchJob,c:Ctx):Promise<ReadBatch>{
  const ks=new Set<number>(),p:[ReadBatch,Uint32Array][]=[[b,Uint32Array.from(b.start,(_,i)=>i)]],bd=budget();
  for(let i=0;i<b.n;i++)if(b.start[i]<a&&b.end[i]>j.start)ks.add(Math.floor(b.start[i]/100));
  for(const k of [...ks].sort((x,y)=>y-x).slice(0,EDGE)){
    const r=await bf.read(j.contig,k*100,k*100+100,{signal:c.signal,budget:bd}),x:number[]=[];if(r.truncated)break;
    for(let i=0;i<r.n;i++)if(r.start[i]>=k*100&&r.end[i]<=a)x.push(i);
    if(x.length)p.push([r,Uint32Array.from(x)]);
  }
  return p.length>1?gather(p):b;
}
// SAMv1 1.4, the FLAG bits from 0x1 up.
const FLAGS=['paired','proper pair','unmapped','mate unmapped','reverse strand','mate reverse strand','first in pair','second in pair','secondary','QC fail','duplicate','supplementary'];
const and=(a:string[])=>a.length>1?`${a.slice(0,-1).join(', ')} and ${a[a.length-1]}`:a.join('');
const noIndex=(t:ResolvedTrack)=>new BrowserTrackError('no-index',t.indexTried.length?`Tried ${and(t.indexTried.map(leaf))}.`:`${fileOf(t)} came without an index.`,FIX.noIndex(fileOf(t),t.format));
const coded=(e:unknown,code:string)=>e instanceof BrowserTrackError&&e.code===code;
/** An error that ends the search for an index: a cancelled load, a too-large file, or any failure of an index the caller named. */
const final=(e:unknown,t:ResolvedTrack)=>isAbort(e)||coded(e,'too-large')||t.index!==undefined;
const cands=(t:ResolvedTrack):Input[]=>t.index!==undefined?[t.index]:t.indexTried;
/** The first reader whose index loads. */
async function pick<T>(t:ResolvedTrack,list:Input[],mk:(ix:Input)=>T,probe:(r:T)=>Promise<unknown>):Promise<T|undefined>{
  for(const ix of list){const r=mk(ix);try{await probe(r);return r;}catch(e){if(final(e,t))throw e;}}
  return undefined;
}
async function bam(t:ResolvedTrack,o:OpenOptions):Promise<Rd>{
  // Index names are tried by their first 4 bytes (BAI, CSI or gzip magic) and only a match is read whole, so the BAM itself opens once: a host without Range support sends its whole body to every reader of the URL.
  let ix=t.index;
  if(ix===undefined)for(const u of t.indexTried){
    try{const r=open(u,o),h=await r.read(0,4),m=String.fromCharCode(...h);if(m==='BAI\x01'||m==='CSI\x01'||(h[0]===0x1f&&h[1]===0x8b)){ix=await r.read(0,await r.size());break;}}
    catch(e){if(final(e,t))throw e;}
  }
  // With no index, an unreachable BAM reports its own error.
  if(ix===undefined){await open(t.data,o).read(0,4);throw noIndex(t);}
  const bf=new BamFile(t.data,ix,o),refs=await bf.contigs();
  // An empty range loads the index and reads no records.
  try{await bf.read(refs[0]?.name??'',0,0);}catch(e){if(!coded(e,'contig'))throw e;}
  return alignment(refs,await kindOf(ix,o),()=>bf);
}

declare const __AK_HIC__:()=>typeof import('../formats/hic');
function hicError(e:unknown):never{
  if(isAbort(e))throw e;
  if(e instanceof BrowserTrackError)throw err(e.code,hicFailure('source'));
  const why=(e as Error).message;
  throw err(why==='too-large'?'too-large':'format',hicFailure(why));
}
async function hic(t:ResolvedTrack,o:OpenOptions):Promise<Rd>{
  const mod=typeof __AK_EMBEDDED__!=='undefined'&&__AK_EMBEDDED__?__AK_HIC__():await import('../formats/hic').catch(()=>{
    throw err('format',hicFailure('module'));
  });
  const f=await mod.openHic(open(t.data,o)).catch(hicError),lengths=f.lengths;
  return {
    info:{contigs:lengths.map(c=>c.name),lengths},
    get:async(j,c)=>({type:'hic',...span(j,c),...await f.query(j.contig,j.start,j.end,j.bpPerPx,c.budget,c.signal).catch(hicError)}),
    none:(j,c)=>({type:'hic',...span(j,c),...mod.emptyMap()}),one:async()=>undefined
  };
}
declare const __AK_EMBEDDED__:boolean,__AK_CRAM__:()=>typeof import('../formats/cram/reader');
function cramError(e:unknown):never{
  if(isAbort(e))throw e;
  if(e instanceof BrowserTrackError)throw new BrowserTrackError(e.code,'Could not read CRAM data or its index.','Check permissions and byte range access for both files.');
  const why=(e as Error).message;
  throw err(why==='too-large'?'too-large':why==='contig'?'contig':'format',cramFailure(why));
}
async function cram(t:ResolvedTrack,o:OpenOptions):Promise<Rd>{
  const data=open(t.data,o);
  const {openCram}=typeof __AK_EMBEDDED__!=='undefined'&&__AK_EMBEDDED__?__AK_CRAM__():await import('../formats/cram/reader').catch(()=>{
    throw err('format',cramFailure('module'));
  });
  let broken:unknown;
  for(const ix of cands(t)){
    const index=open(ix,o);
    try{
      if(!t.index)await index.read(0,2);
    }catch(e){if(final(e,t))cramError(e);continue;}
    try{
      const file=await openCram(data,index);
      const lengths=new Map(file.refs.map(r=>[r.name,r.length]));
      return alignment(file.refs,'CRAI',c=>{
        const read=file.query((n,a,b)=>c.ref(n,a,b,lengths.get(n)));
        return {read:(...args)=>read(...args).catch(cramError)};
      });
    }catch(e){if((e as Error).message!=='index'||t.index)cramError(e);broken=e;}
  }
  if(broken)cramError(broken);
  throw noIndex(t);
}

/** Both formats use the same coverage, filtering, sampling, layout and detail paths. */
function alignment(refs:Contig[],index:IndexType|undefined,reader:(c:Ctx)=>Pick<BamFile,'read'>):Rd{
  const tid=(j:FetchJob)=>refs.findIndex(r=>r.name===j.contig);
  return {
    info:{contigs:refs.map(r=>r.name),lengths:refs,...index?{index}:{}},
    get:async(j,c)=>{
      const bf=reader(c);
      if(j.end-j.start>READS_MAX)return zoomed(j,c);
      // Downsampling keeps the same reads in every window only for the 100 bp buckets it sees whole: the query runs from and to a multiple of 100, and `whole` fills the buckets left of it.
      const a=Math.floor(j.start/100)*100,[b,ref]=await Promise.all([bf.read(j.contig,a,Math.ceil(j.end/100)*100,q(c)),c.ref(j.contig,j.start,j.end)]);
      return readData(await whole(bf,b,a,j,c),ref,j,c,tid(j));
    },
    none:(j,c)=>readData(noReads(),'',j,c,tid(j)),
    one:async(contig,it,c)=>{
      const b=await reader(c).read(contig,...wide(it),q(c));
      for(let i=0;i<b.n;i++){
        if(b.start[i]!==it.start||readKey(b,i)!==it.key)continue;
        let cigar='';for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++)cigar+=(b.cigar[k]>>>4)+('MIDNSHP=X'[b.cigar[k]&15]??'?');
        const m=refs[b.mateRef[i]],mods=readMods(b,i);
        return {kind:'alignment',name:readName(b,i),flag:b.flag[i],flags:FLAGS.filter((_,k)=>b.flag[i]>>k&1),contig,start:b.start[i],end:b.end[i],mapq:b.mapq[i],cigar,mate:m?{contig:m.name,pos:b.matePos[i]+1}:null,tlen:b.tlen[i],tags:tagsText(b,i),...(mods?{mods}:{})};
      }
      return undefined;
    }
  };
}
/** A reader over tabix text: the index the caller named, else the first index name that loads, else the whole file in memory. */
async function tabixed<T extends {names():Promise<string[]>}>(t:ResolvedTrack,mk:(ix?:Input)=>T,o:OpenOptions):Promise<[T,string[],{index?:IndexType}]>{
  let used:Input|undefined;const r=await pick(t,cands(t),ix=>mk(used=ix),x=>x.names())??(used=undefined,mk()),index=await kindOf(used,o);
  return [r,await r.names(),index?{index}:{}];
}
const found=(list:(Feature|BedRecord)[],it:DetailItem):Detail|undefined=>{
  const f=list.find(x=>featureKey(x)===it.key)??list.find(x=>'id' in x&&x.start===it.start&&x.end===it.end);return f&&{kind:'feature',feature:f};
};
async function make(t:ResolvedTrack,o:Omit<TabixOptions,'format'>):Promise<Rd>{
  const fm=t.format;
  if(fm==='hic')return hic(t,o);
  if(fm==='bam')return bam(t,o);
  if(fm==='cram')return cram(t,o);
  if(fm==='vcf'){
    const [f,contigs,ix]=await tabixed(t,ix=>new VcfReader(t.data,ix,o),o),lengths=await f.contigs(),samples=(await f.header()).samples;
    return {
      info:{contigs,...(lengths.length?{lengths}:{}),...ix,samples},
      get:async(j,c)=>{if(!j.options.genotypes)return variantData(await f.records(j.contig,j.start,j.end,q(c)),j,c);const w=await gtWindow(f,j.contig,j.start,j.end,{n:samples.length,max:DENSITY_ABOVE,q:q(c)});return variantData(w.records,j,c,undefined,w.gt);},none:(j,c)=>variantData([],j,c),
      one:async(contig,it,c)=>{
        const r=(await f.records(contig,...wide(it),q(c))).find(x=>variantKey(x)===it.key);if(!r)return undefined;
        const h=await f.header(c.signal),info:Record<string,string>={};for(const k of Object.keys(r.info))info[k]=h.info.get(k)?.description??'';
        const format:Record<string,string>={};if(r.samples)for(const k of r.samples.split('\t',1)[0].split(':'))format[k]=h.format.get(k)?.description??'';
        return {kind:'variant',record:r,info,format};
      }
    };
  }
  if(fm==='bedpe'){
    const [f,contigs,ix]=await tabixed(t,ix=>new BedpeReader(t.data,ix,o),o);
    return {
      info:{contigs,...ix},get:async(j,c)=>variantData(await f.records(j.contig,j.start,j.end,q(c)),j,c,f.bad()),none:(j,c)=>variantData([],j,c),
      one:async(contig,it,c)=>{const r=(await f.records(contig,...wide(it),{...q(c),all:true})).find(x=>variantKey(x)===it.key);return r&&{kind:'variant',record:r,info:{}};}
    };
  }
  if(fm==='gff3'||fm==='gtf'){
    const [f,contigs,ix]=await tabixed(t,ix=>new GffReader(t.data,ix,{...o,format:fm}),o);
    return {info:{contigs,...ix},get:async(j,c)=>featureData(await f.features(j.contig,j.start,j.end,q(c)),j,c),none:(j,c)=>featureData([],j,c),one:async(contig,it,c)=>found(await f.features(contig,...wide(it),q(c)),it)};
  }
  if(fm==='bed'||fm==='bedgraph'){
    const [f,contigs,ix]=await tabixed(t,ix=>new TabixFile(t.data,ix,{...o,format:'bed'}),o);
    if(fm==='bedgraph')return {info:{contigs,...ix},get:async(j,c)=>signalData(parseBedGraph(await f.lines(j.contig,j.start,j.end,q(c))),j,c),none:(j,c)=>signalData(emptyBins(-1),j,c),one:async()=>undefined};
    return {info:{contigs,...ix},get:async(j,c)=>featureData(bedRecords(await f.lines(j.contig,j.start,j.end,q(c))),j,c),none:(j,c)=>featureData([],j,c),one:async(contig,it,c)=>found(bedRecords(await f.lines(contig,...wide(it),q(c))),it)};
  }
  if(fm==='bigbed'){
    const f=new BigBed(t.data,o),lengths=await f.contigs();
    return {info:{contigs:lengths.map(c=>c.name),lengths},get:async(j,c)=>featureData(await f.features(j.contig,j.start,j.end,q(c)),j,c),none:(j,c)=>featureData([],j,c),one:async(contig,it,c)=>found(await f.features(contig,...wide(it),q(c)),it)};
  }
  if(fm==='bigwig'){
    const f=new BigWig(t.data,o),lengths=await f.contigs();
    return {info:{contigs:lengths.map(c=>c.name),lengths},get:async(j,c)=>signalData(await f.values(j.contig,j.start,j.end,j.bpPerPx,q(c)),j,c),none:(j,c)=>signalData(emptyBins(-1),j,c),one:async()=>undefined};
  }
  let f:TwoBit|IndexedFasta|undefined;
  if(fm==='twobit')f=new TwoBit(t.data,o);
  else{
    f=await pick(t,cands(t).filter(x=>!isGzi(x)),ix=>new IndexedFasta(t.data,ix,t.gzi??t.indexTried.find(isGzi),o),x=>x.contigs());
    if(!f)throw noIndex(t);
  }
  const s=f,lengths=await s.contigs();
  return {info:{contigs:lengths.map(c=>c.name),lengths},get:async(j,c)=>{const seq=await s.seq(j.contig,j.start,j.end,q(c));return {type:'sequence',...span(j,c),seq};},none:(j,c)=>({type:'sequence',...span(j,c),seq:''}),one:async()=>undefined,seq:(n,a,z,qo)=>s.seq(n,a,z,qo)};
}
/** `p` for a caller whose signal rejects it at once; `p` itself runs on. */
const until=<T>(p:Promise<T>,sig:AbortSignal):Promise<T>=>new Promise((ok,no)=>{const f=()=>no(abortError());if(sig.aborted)f();sig.addEventListener('abort',f,{once:true});p.then(ok,no).finally(()=>sig.removeEventListener('abort',f));});
/** A copy of a track error that carries the track ID. The original may belong to a load shared with other tracks. */
const tag=(e:unknown,id:string):unknown=>e instanceof BrowserTrackError?new BrowserTrackError(e.code,e.message,e.fix,id):e;
type OnProgress=(read:number,total:number)=>void;
/** A `Progress` that reports to `f`: `read` never falls and never passes `total`, and `total` is 0 while nothing is planned. Silent once `off` is true. */
const meter=(f:OnProgress|undefined,off?:()=>boolean):Progress|undefined=>{
  if(!f)return undefined;let plan=0,got=0,last=0;const say=()=>{if(off?.())return;last=Math.max(last,plan?Math.min(got,plan):got);f(last,plan&&Math.max(plan,last));};
  return {plan:n=>{plan+=n;say();},got:n=>{got+=n;say();}};
};
/** `sub` is the source entries of a composite reader. */
interface Shared{p:Promise<Rd>;n:number;sub?:{key:string;sh:Shared}[]}
/** `rows` holds one row cache per contig, for the 8 contigs fetched last; `shown` is the contig of the last fetch whose result was delivered. */
interface Slot{t:ResolvedTrack;key:string;sh:Shared;rows:Map<string,Map<string,number>>;shown?:string;bad?:unknown}
/**
 * The open files of one browser, on the worker or on the main thread. One page cache and one block cache serve every track.
 *
 * Tracks with the same format, data, index and fetch policy share one reader, so a host without Range support has its 200 answer body held once however many tracks open the URL. The reader goes when its last track closes.
 *
 * A track whose `open` fails with code `too-large` rejects every later query with that error and reads nothing, until `open` runs for it again. A `too-large` error from a query rejects that query only.
 */
export class TrackHost{
  private pages=new PageCache();private blocks=new BlockCache();private gate=new Gate();
  private tracks=new Map<string,Slot>();private shared=new Map<string,Shared>();
  private ids=new WeakMap<object,number>();private nid=0;
  private refId?:string;private alias=new Map<string,string[]>();private ni?:NameIndex;
  /** Per reference reader: its contig names, the first contig index of each normContig key, and the names resolved since the last `assembly` call. */
  private generation=0;
  private look=new WeakMap<Rd,{has:Set<string>;norm:Map<string,number>;hit:Map<string,string|undefined>}>();
  private idOf(x:unknown):string{
    if(x===undefined)return '';if(typeof x==='string'||x instanceof URL)return String(x);
    let i=this.ids.get(x as object);if(!i)this.ids.set(x as object,i=++this.nid);return '#'+i;
  }
  /** Opens the track's file. `progress` gets the bytes read and the file size while a text file without an index loads whole; a track that joins a reader another track opened gets none. */
  async open(t:ResolvedTrack,policy:FetchPolicy,progress?:OnProgress):Promise<TrackInfo>{
    this.close(t.id);
    const kk=(f:unknown,d:unknown,i:unknown,g:unknown)=>[f,d,i,g,policy].map(x=>this.idOf(x)).join('\0'),pages=this.pages,blocks=this.blocks;
    const key=t.sources?'multi\0'+t.sources.map(x=>kk(x.format,x.data,x.index,undefined)).join('\x01'):kk(t.format,t.data,t.index,t.gzi);
    const sh=this.join(key,()=>{
      if(!t.sources)return {p:make(t,{policy,pages,blocks,progress:meter(progress)}),n:0};
      // The whole-file loads of the sources count against one pool of `max` bytes; a source counts once, and one that would pass the pool fails without adding.
      const max=this.quota().bytes,mt=meter(progress);let tot=0;
      const pool=(st:ResolvedTrack):Progress=>{let on=false;return {plan:n=>{
        if(!on){
          if(tot+n>max){const f=FIX.tooLarge(fileOf(st),'bedgraph').split('\n');f[0]='Compress and index each file, or convert it to BigWig:';throw new BrowserTrackError('too-large',`the files without an index of this track pass ${max} bytes in all`,f.join('\n'));}
          on=true;tot+=n;
        }
        mt?.plan(n);
      },got:n=>mt?.got(n)};};
      const sub:{key:string;sh:Shared}[]=[],ps=t.sources.map((x,k):Promise<Rd>=>{
        if(x.format!=='bigwig'&&x.format!=='bedgraph'){const m=sourceFormat(`sources[${k}]`,x.format??x.name);return Promise.reject(new BrowserTrackError('format',m.cause,m.fix));}
        const st:ResolvedTrack={...t,id:t.id+'#'+k,data:x.data,index:x.index,gzi:undefined,format:x.format,indexTried:x.indexTried,sources:undefined},sk=kk(x.format,x.data,x.index,undefined),e=this.join(sk,()=>({p:make(st,{policy,pages,blocks,gate:this.gate,progress:pool(st)}),n:0}));
        sub.push({key:sk,sh:e});return e.p;
      });
      return {p:this.multi(ps),n:0,sub};
    });
    const s:Slot={t,key,sh,rows:new Map()};this.tracks.set(t.id,s);
    try{const i=(await sh.p).info;return {contigs:[...i.contigs],...(i.lengths?{lengths:i.lengths.map(c=>({...c}))}:{}),...(i.index?{index:i.index}:{}),...(i.bad?{bad:i.bad.map(x=>({...x}))}:{}),...(i.samples?{samples:[...i.samples]}:{})};}
    catch(e){const x=tag(e,t.id);if(this.tracks.get(t.id)===s){if(coded(e,'too-large'))s.bad=x;else this.close(t.id);}throw x;}
  }
  /** The entry under `key`, made by `mk` when absent, with its count raised by 1. A failed entry leaves the map. */
  private join(key:string,mk:()=>Shared):Shared{
    let sh=this.shared.get(key);
    if(!sh){const n:Shared=sh=mk();this.shared.set(key,n);n.p.catch(()=>{if(this.shared.get(key)===n)this.shared.delete(key);});}
    sh.n++;return sh;
  }
  private drop(key:string,sh:Shared):void{
    if(--sh.n>0)return;
    if(this.shared.get(key)===sh)this.shared.delete(key);
    for(const x of sh.sub??[])this.drop(x.key,x.sh);
  }
  /** The contig of `rd` that answers to `name`: the exact name, then a name of its alias row, then the first contig with the same `normContig` key. */
  private nameIn(rd:Rd,name:string):string|undefined{
    const cs=rd.info.contigs,l=this.look.get(rd)??{has:new Set(cs),norm:new Map(),hit:new Map()};
    if(!this.look.has(rd)){this.look.set(rd,l);cs.forEach((c,i)=>{const k=normContig(c);if(!l.norm.has(k))l.norm.set(k,i);});}
    // Of the contigs that match a name of the row by the chr prefix rule, the first in the file wins.
    let n=l.hit.get(name);
    if(!l.hit.has(name)){const k=[name,...this.alias.get(name)??[]];n=k.find(x=>l.has.has(x));if(n===undefined){let m=Infinity;for(const x of k)m=Math.min(m,l.norm.get(normContig(x))??m);n=cs[m];}l.hit.set(name,n);}
    return n;
  }
  /** One reader over the source readers `ps`: contigs and lengths are the union in source order, and a window gives one row per source in one packed array. A source that fails to open or to answer gives a NaN row and a `bad` entry; the failure is not kept. */
  private async multi(ps:Promise<Rd>[]):Promise<Rd>{
    const r=await Promise.allSettled(ps),rds=r.map(x=>x.status==='fulfilled'?x.value:undefined),n=ps.length,bad:SourceFail[]=[];
    r.forEach((x,i)=>{if(x.status==='rejected'){const e=x.reason as {code?:SourceFail['code'];message?:string;fix?:string};bad.push({i,code:e.code??'format',message:e.message??String(e),fix:e.fix??''});}});
    if(bad.length===n)throw (r[0] as PromiseRejectedResult).reason;
    const contigs=new Set<string>(),lens=new Map<string,number>();
    for(const rd of rds)if(rd){for(const c of rd.info.contigs)contigs.add(c);for(const c of rd.info.lengths??[])if(!lens.has(c.name))lens.set(c.name,c.length);}
    const none=(j:FetchJob,c:Ctx):SignalData=>({type:'signal',...span(j,c),how:j.options.summary??'mean',values:new Float32Array(px(j)*n).fill(NaN),series:n});
    return {
      info:{contigs:[...contigs],...(lens.size?{lengths:[...lens].map(([name,length])=>({name,length}))}:{}),...(bad.length?{bad}:{})},
      get:async(j,c)=>{
        const fail:SourceFail[]=[],thrown:unknown[]=[],bs:Budget[]=rds.map(()=>({bytes:Math.floor(c.budget.bytes/n),records:Math.floor(c.budget.records/n),truncated:false})),out=await Promise.all(rds.map(async(rd,i)=>{
          const nm=rd&&this.nameIn(rd,j.contig);if(!rd||nm===undefined)return undefined;
          try{return ((await rd.get({...j,contig:nm},{...c,budget:bs[i]})) as SignalData).values;}
          catch(e){
            if(isAbort(e)||c.signal.aborted)throw e;
            if(!coded(e,'contig')){thrown[i]=e;fail.push({i,code:(e as BrowserTrackError).code??'format',message:(e as Error).message,fix:(e as BrowserTrackError).fix??''});}
            return undefined;
          }
        }));
        fail.sort((a,b)=>a.i-b.i);
        if(!out.some(x=>x)&&fail.length)throw thrown[fail[0].i];
        c.budget.truncated=bs.some(b=>b.truncated);const w=px(j);return {type:'signal',...span(j,c),how:j.options.summary??'mean',values:pack(out.map(x=>x??new Float32Array(w).fill(NaN)),k=>new Float32Array(k)),series:n,...(fail.length?{bad:fail}:{})};
      },
      none,one:async()=>undefined
    };
  }
  /** Runs `f` on the track's reader. A result for a track that was closed or opened again meanwhile is dropped as an abort. `ok` runs only for a result that is delivered. */
  private async run<T>(track:string,signal:AbortSignal,f:(rd:Rd,s:Slot,c:Ctx)=>Promise<T>,ok?:(s:Slot)=>void,progress?:Progress):Promise<T>{
    const s=this.tracks.get(track);
    if(!s)throw new BrowserTrackError('format',`Track ${track} is not open.`,'Open the track before querying it.',track);
    if(s.bad)throw s.bad;
    if(signal.aborted)throw abortError();
    const generation=this.generation;
    const c:Ctx={signal,budget:this.quota(),mods:this.modCalls(),progress,ref:(n,a,z,l)=>this.ref(n,a,z,signal,l)};
    try{
      const r=await until(s.sh.p.then(rd=>f(rd,s,c)),signal);
      if(signal.aborted||this.tracks.get(track)!==s||(s.t.format==='cram'&&generation!==this.generation))throw abortError();
      ok?.(s);return r;
    }catch(e){if(s.t.format==='cram'&&generation!==this.generation)throw abortError();throw isAbort(e)?e:tag(e,track);}
  }
  /** Sets the name index, or clears it. It reads through this host's page cache. */
  names(n:NameSource|undefined,policy:FetchPolicy):void{this.ni=n&&new NameIndex(n.data,n.index,{policy,pages:this.pages});}
  /** Name lines for `q` from the name index; none without one. */
  async search(q:string,limit:number,signal?:AbortSignal):Promise<NameLine[]>{return this.ni?this.ni.search(q,limit,signal):[];}
  /** The budget of one query. Tests lower it. */
  protected quota():Budget{return budget();}
  /** The call cap of one base modification parse. Tests lower it. */
  protected modCalls():number{return MOD_CALLS;}
  /** Sets the reference track and the alias rows. Later alignment fetches read reference bases from that track only. */
  assembly(a:HostAssembly):void{this.generation++;this.refId=a.ref;this.alias=new Map();this.look=new WeakMap();for(const r of a.aliases??[])for(const n of r)this.alias.set(n,r);}
  /** Reference bases of [start,end) from the assembly's reference track. The file's contig name matches exactly, then through its alias row, then by the chr prefix rule, as in `Assembly.canonical`. Undefined without a reference track, when it is closed, failed or not a sequence, or when the read fails. */
  private async ref(name:string,start:number,end:number,signal:AbortSignal,length?:number):Promise<string|undefined>{
    const s=this.refId===undefined?undefined:this.tracks.get(this.refId);if(!s||s.bad)return undefined;
    try{
      const rd=await until(s.sh.p,signal);
      const n=this.nameIn(rd,name);
      if(length!==undefined&&n){
        if(n!==name){
          const alias=this.alias.get(name)??[],keys=new Set([name,...alias].map(normContig));
          const exact=rd.info.contigs.filter(x=>alias.includes(x));
          if((exact.length||rd.info.contigs.filter(x=>keys.has(normContig(x))).length)!==1)return undefined;
        }
        if(rd.info.lengths?.find(x=>x.name===n)?.length!==length)throw Error('digest');
      }
      return n===undefined||!rd.seq?undefined:await rd.seq(n,start,end,{signal,budget:budget()});
    }catch(e){if(isAbort(e)||(e as Error).message==='digest')throw e;return undefined;}
  }
  /** The data of a window. A contig the file lacks gives the same result as a window without records. `progress` gets the file bytes read so far and the bytes the job plans to read, from the main query of the track's reader: `read` never falls and never passes `total`, and `total` is 0 while the plan is unknown. The plan is the span of the index chunks or data blocks, or the file size for a text file held whole in memory. An alignment job with `share` above 1 gets 1/`share` of the query budget; the bucket reads left of its window and the reference read keep their own. */
  fetch(job:FetchJob,signal:AbortSignal,progress?:OnProgress):Promise<TrackData>{
    const pr=meter(progress,()=>signal.aborted);
    const j:FetchJob={...job,start:Math.floor(job.start),end:Math.ceil(job.end),...(job.center!==undefined?{center:Math.floor(job.center)}:{})};
    return this.run(j.track,signal,async(rd,s,c)=>{
      // A job cancelled before its reader was ready leaves the row cache alone.
      if(c.signal.aborted)throw abortError();
      const m=s.rows,r=m.get(j.contig);m.delete(j.contig);m.set(j.contig,c.rows=r&&r.size<=100000?r:new Map());if(m.size>8)m.delete(m.keys().next().value!);
      if(j.share!>1&&s.t.type==='alignment'){const b=c.budget;b.bytes=Math.floor(b.bytes/j.share!);b.records=Math.floor(b.records/j.share!);c.mods=Math.floor(c.mods/j.share!);}
      try{return await rd.get(j,c);}catch(e){if(!coded(e,'contig'))throw e;return rd.none(j,c);}
    },s=>{s.shown=j.contig;},pr);
  }
  /** The full record behind a drawn item, read again from the file on `item.contig`, or on the contig of the track's last delivered fetch: `{kind:'feature',feature}`, `{kind:'variant',record,info}` (INFO descriptions by key) or `{kind:'alignment',...}`. Empty when the item is not found. */
  detail(track:string,item:DetailItem,signal:AbortSignal):Promise<Detail> {
    return this.run(track,signal,async(rd,s,c)=>{
      const n=item.contig??s.shown;if(n===undefined)return {};
      try{return await rd.one(n,item,c)??{};}catch(e){if(!coded(e,'contig'))throw e;return {};}
    });
  }
  close(track:string):void{
    const s=this.tracks.get(track);if(!s)return;this.tracks.delete(track);
    this.drop(s.key,s.sh);
  }
}
