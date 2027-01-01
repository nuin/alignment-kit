import {formatOf,okColor,SRC_MAX} from './config';
import {STACK_MAX} from './draw/signal';
import {okMeta,okPath} from './trackmeta';
import type {AssemblyConfig,BrowserConfig,Format,SourceConfig,TrackConfig,TrackType} from './types';
export interface Skip{what:string;reason:string}
const KEEP=(w:string)=>`${w} have no counterpart in the browser; keep this track in JBrowse 2`;
const TYPES:Record<string,string>={...Object.fromEntries(Object.entries({HicTrack:'Hi-C tracks',GWASTrack:'GWAS tracks',LDTrack:'linkage disequilibrium tracks',MafTrack:'MAF alignment tracks',GCContentTrack:'GC content tracks'}).map(([k,v])=>[k,KEEP(v)])),SyntenyTrack:'synteny tracks have no counterpart in the browser; open the PAF file in @nuin/synteny-canvas'};
/** Why a part of a JBrowse 2 config is skipped, one entry per kind. Each reason ends with what the user can do. */
export const SKIP:Record<string,string>={
  LocalPathLocation:'a local path, a drive letter or a non-http scheme cannot load in a page; upload the file and use its URL',
  BlobLocation:'a browser blob lasts one session; upload the file and use its URL',
  internetAccountId:'the file needs a JBrowse internet account and the browser sends no login; use a public URL or set fetchInit in the browser config',
  ...TYPES,
  unknownSequence:'the browser reads indexed FASTA, bgzipped FASTA, 2bit and chrom.sizes sequences; convert the sequence to FASTA and run samtools faidx on it',
  unknownAliases:'the browser reads a tab-separated alias file; set assembly.aliases to the url of one',
  badView:'the session view belongs to another assembly than the one imported; set locus in browser.json to the region to open, for example chr1:100-200',
  unknownAdapter:'the browser has no reader for this adapter; convert the data to BAM, VCF, GFF3, GTF, BED, bedGraph, BigWig or BigBed',
  textSearching:'names are searched through an index file; run genome-browser prep -o out genes.gff3',
  aggregateTextSearchAdapters:'names are searched through an index file; run genome-browser prep -o out genes.gff3',
  cytobands:'the ideogram reads one UCSC cytoBand file by URL, from a CytobandAdapter of the assembly; set assembly.cytobands in browser.json to the url of the file',
  geneticCodes:'translation uses the standard code, NCBI table 1; open the contig in JBrowse 2 and pick the genetic code in its track menu',
  plugins:'the browser has no plugins; load the plugin in JBrowse 2 when you need it',
  connections:'track hubs are not read; add the files of the hub as tracks by URL',
  internetAccounts:'logins are not supported; use public URLs or set fetchInit in the browser config',
  configuration:'JBrowse theme and settings do not map; set theme and size in the browser config',
  category:'the category is not a list of 1 to 8 names of 1 to 64 characters without a slash; set category on the track in browser.json, for example ["Reads", "Tumor"]',
  metadata:'null, lists, objects, keys over 64 characters, values over 200 characters and keys past the 32nd do not map; set them as text in metadata of the track in browser.json',
  subadapterType:'a multi-signal track reads BigWig and bedGraph sources only; convert the other files to BigWig and add them to the sources of the track in browser.json',
  samplesTsvLocation:'a sample sheet does not map; set name on each source of a multi-signal track in browser.json, and a VCF track takes its sample names from the file header',
  genotypeSettings:'the browser draws one sample row per VCF sample, with no grouping, filter, layout or color setting from JBrowse; set genotypes on the track in browser.json',
  group:'source groups do not map and the sources draw in config order; split each group into its own track in browser.json',
  manySubadapters:'a track holds at most 64 sources and the first 64 are imported; split the rest into more tracks in browser.json',
  rowsField:'rows grouped by a metadata field do not map and the sources draw stacked in config order; split each group into its own track in browser.json',
  columnNames:'column names do not map; the browser names columns 7 to 10 name, score, strand1 and strand2, and later ones field11 and on',
  displays:'display settings do not map; set color, height and mode on each track of the browser config',
  displayDefaults:'display settings do not map; set color, height and mode on each track of the browser config',
  sessionState:'the browser opens at a locus only and drops displayed regions and offsets; set locus in browser.json to the region to open, for example chr1:100-200',
  view:'the browser has one linear view; keep the other views in JBrowse 2 and set locus in browser.json for the linear view',
  assembly:'the browser shows one assembly; pass --assembly',
  badAssembly:'no assembly has this name or alias, so the first one is used; pass one of the assembly names',
  otherAssembly:'the track belongs to another assembly; pass --assembly to import that one',
  tooManyTracks:'the importer reads 10,000 tracks; split the config.json into parts and run genome-browser import on each',
  noAdapter:'the track has no adapter and no uri; add a uri to it',
  noAdapterType:'the adapter has no type; set adapter.type to BamAdapter or another adapter that reads the file, as JBrowse 2 names it',
  noAssemblies:'the config lists no assemblies, so there is nothing to match; check that this is the config.json of JBrowse 2, or leave out --assembly',
  noFormat:'the suffix of the uri names no format; use a typed adapter in JBrowse 2 or name the format in the browser config',
  noLocation:'the adapter has no readable location; add its uri',
  notObject:'is not a JSON object; pass the config.json of JBrowse 2',
  notList:'is not a list; check that it holds an array in the config.json of JBrowse 2'
};
const GSET=['rows','facet','filter','encoding','legend','records','variantLayout','connectors','runClustering','clusterRegion','height','heightMode','growMaxHeight','renderingMode','showReferenceAlleles','referenceDrawingMode','rowHeight','colorBy','groupBy','showTree','featureColor'],MULTI=['LinearMultiSampleVariantDisplay','LinearMultiSampleVariantMatrixDisplay'],CAP=10000,ABS=/^[a-z][a-z0-9+.-]*:/i,WEB=/^https?:\/\//i;
type O=Record<string,unknown>;
const obj=(v:unknown):O|undefined=>v&&typeof v==='object'&&!Array.isArray(v)?v as O:undefined,str=(v:unknown)=>typeof v==='string'&&v?v:undefined;
const suf=(u:string,s:string)=>{const i=u.search(/[?#]/);return i<0?u+s:u.slice(0,i)+s+u.slice(i);};
interface Ctx{base?:string;rel:number}
type Loc={u:string}|{skip:string}|undefined;
/** A file location: a string, `{uri,baseUri}` or a kind that cannot load. `bu` is the baseUri of the adapter. */
function loc(v:unknown,bu:unknown,x:Ctx):Loc{
  const o=obj(v),s=typeof v==='string'?v:str(o?.uri);
  if(o){
    if(o.locationType==='LocalPathLocation'||o.localPath!==undefined)return {skip:'LocalPathLocation'};
    if(o.locationType==='BlobLocation'||o.blobId!==undefined)return {skip:'BlobLocation'};
    if(o.internetAccountId!==undefined)return {skip:'internetAccountId'};
  }
  if(!s)return undefined;
  if(WEB.test(s))return {u:s};
  if(ABS.test(s))return {skip:'LocalPathLocation'};
  const b=str(o?.baseUri)??str(bu)??x.base;
  if(b)try{const h=new URL(s,b);return /^https?:$/.test(h.protocol)?{u:h.href}:{skip:'LocalPathLocation'};}catch{/* stays relative */}
  x.rel++;return {u:s};
}
/** The location slot `key` of an adapter, else its `uri` shorthand. */
const at=(a:O,key:string,x:Ctx):Loc=>a[key]!==undefined?loc(a[key],a.baseUri,x):a.uri!==undefined?loc({uri:a.uri,baseUri:a.baseUri},undefined,x):undefined;
interface Ad{key:string;type:TrackType;format:Format;idx?:boolean}
const ADS:Record<string,Ad>={
  CramAdapter:{key:'cramLocation',type:'alignment',format:'cram',idx:true},BamAdapter:{key:'bamLocation',type:'alignment',format:'bam',idx:true},VcfTabixAdapter:{key:'vcfGzLocation',type:'variant',format:'vcf',idx:true},VcfAdapter:{key:'vcfLocation',type:'variant',format:'vcf'},
  Gff3TabixAdapter:{key:'gffGzLocation',type:'feature',format:'gff3',idx:true},Gff3Adapter:{key:'gffLocation',type:'feature',format:'gff3'},
  GtfTabixAdapter:{key:'gtfGzLocation',type:'feature',format:'gtf',idx:true},GtfAdapter:{key:'gtfLocation',type:'feature',format:'gtf'},
  BedTabixAdapter:{key:'bedGzLocation',type:'feature',format:'bed',idx:true},BedAdapter:{key:'bedLocation',type:'feature',format:'bed'},
  BigBedAdapter:{key:'bigBedLocation',type:'feature',format:'bigbed'},BigWigAdapter:{key:'bigWigLocation',type:'signal',format:'bigwig'},
  BedGraphTabixAdapter:{key:'bedGraphGzLocation',type:'signal',format:'bedgraph',idx:true},BedGraphAdapter:{key:'bedGraphLocation',type:'signal',format:'bedgraph'},BedpeAdapter:{key:'bedpeLocation',type:'variant',format:'bedpe'}
};
const FMT_AD:Partial<Record<Format,string>>={bam:'BamAdapter',vcf:'VcfAdapter',gff3:'Gff3Adapter',gtf:'GtfAdapter',bed:'BedAdapter',bigbed:'BigBedAdapter',bigwig:'BigWigAdapter',bedgraph:'BedGraphAdapter',bedpe:'BedpeAdapter'};
const TABIX:Partial<Record<Format,string>>={vcf:'VcfTabixAdapter',gff3:'Gff3TabixAdapter',gtf:'GtfTabixAdapter',bed:'BedTabixAdapter',bedgraph:'BedGraphTabixAdapter'};
/** The adapter a bare `uri` implies, from the suffix. */
const infer=(u:string):string|undefined=>{if(/\.cram(?:[?#]|$)/i.test(u))return 'CramAdapter';if(/\.hic(?:[?#]|$)/i.test(u))return 'HicTrack';const f=formatOf(u);return f&&(/\.b?gz(?:[?#]|$)/i.test(u)&&TABIX[f]?TABIX[f]:FMT_AD[f]);};
const SEQ=(t:string|undefined,u:string|undefined)=>t??(u&&(/\.sizes(?:[?#]|$)/i.test(u)?'ChromSizesAdapter':formatOf(u)==='twobit'?'TwoBitAdapter':/\.b?gz(?:[?#]|$)/i.test(u)?'BgzipFastaAdapter':formatOf(u)==='fasta'?'IndexedFastaAdapter':undefined));
function sequence(a:AssemblyConfig,sa:O,x:Ctx,sk:(w:string,k:string)=>void):void{
  const t=SEQ(str(sa.type),str(sa.uri));
  const pick=(k:string)=>{const l=at(sa,k,x);if(l&&'skip' in l){sk('assembly sequence',l.skip);return undefined;}return l?.u;};
  if(t==='IndexedFastaAdapter'||t==='BgzipFastaAdapter'){
    const u=pick('fastaLocation'),i=sa.faiLocation!==undefined?pick('faiLocation'):u&&suf(u,'.fai'),g=t==='BgzipFastaAdapter'?(sa.gziLocation!==undefined?pick('gziLocation'):u&&suf(u,'.gzi')):undefined;
    if(u){const q:TrackConfig={url:u,format:'fasta'};if(i)q.index=i;if(g)q.gzi=g;a.sequence=q;}
  }else if(t==='TwoBitAdapter'){
    const u=pick('twoBitLocation'),c=!u&&sa.chromSizesLocation!==undefined?pick('chromSizesLocation'):undefined;
    if(u)a.sequence=formatOf(u)==='twobit'?u:{url:u,format:'twobit'};else if(c)a.chromSizes=c;
  }else if(t==='ChromSizesAdapter'){const u=pick('chromSizesLocation');if(u)a.chromSizes=u;}
  else if(t||sa.uri!==undefined||Object.keys(sa).some(k=>/Location$/.test(k)))sk('assembly sequence','unknownSequence');
}
/** A MultiWiggleAdapter track: `subadapters` then `bigWigs`, at most SRC_MAX sources. The layout comes from the first wiggle display. */
function multi(t:O,a:O,id:string,x:Ctx,sk:(w:string,k:string)=>void,many:(k:string,id:string)=>void):TrackConfig|undefined{
  const sub=Array.isArray(a.subadapters)?a.subadapters:[],bws=Array.isArray(a.bigWigs)?a.bigWigs.filter((v):v is string=>typeof v==='string'&&!!v):[],n=sub.length+bws.length,src:SourceConfig[]=[];
  if(a.samplesTsvLocation!==undefined)many('samplesTsvLocation',id);
  sub.forEach((v,k)=>{
    const o=obj(v),ty=str(o?.type),d=ty&&Object.hasOwn(ADS,ty)&&ADS[ty].type==='signal'?ADS[ty]:undefined,w=`track ${id} source ${k+1}`;
    if(!o||!d){sk(`${w} (${ty??'no type'})`,'subadapterType');return;}
    const l=at(o,d.key,x);if(!l){sk(w,'noLocation');return;}if('skip' in l){sk(`${w} (${l.skip})`,l.skip);return;}
    const ix=obj(o.index),il=d.format==='cram'&&a.craiLocation!==undefined?loc(a.craiLocation,a.baseUri,x):ix&&ix.location!==undefined?loc(ix.location,o.baseUri,x):undefined;
    if(il&&'skip' in il){sk(`${w} (${il.skip})`,il.skip);return;}
    if(o.group!==undefined)many('group',id);
    if(src.length>=SRC_MAX)return;
    const c:SourceConfig={url:l.u};if(d.idx){if(il)c.index=il.u;else if(o.csi===true||ix?.indexType==='CSI')c.index=suf(l.u,'.csi');}
    c.format=d.format as 'bigwig'|'bedgraph';const nm=str(o.name);if(nm)c.name=nm;if(okColor(o.color))c.color=o.color;src.push(c);
  });
  bws.forEach((u,k)=>{const l=loc(u,a.baseUri,x);if(!l)return;if('skip' in l){sk(`track ${id} source ${sub.length+k+1} (${l.skip})`,l.skip);return;}if(src.length<SRC_MAX)src.push({url:l.u,format:'bigwig'});});
  if(n>SRC_MAX)sk(`track ${id} (${n} sources)`,'manySubadapters');
  if(!src.length)return undefined;
  const dp=(Array.isArray(t.displays)?t.displays:[]).map(obj).find(d=>d?.type==='LinearWiggleDisplay'||d?.type==='MultiLinearWiggleDisplay'),rw=dp?.rows,c:TrackConfig={type:'signal',sources:src};
  if(obj(rw))sk(`rows of track ${id}`,'rowsField');
  if(src.length<=STACK_MAX)c.layout=dp?.mark==='rect'?'heatmap':rw===''?'overlay':'stacked';
  const st=({line:'line',point:'points',bar:'bars'} as Record<string,'line'|'points'|'bars'>)[dp?.mark as string];if(st)c.style=st;
  return c;
}
const IDS=(l:string[])=>l.length>1?`${l.length} tracks`:`track ${l[0]}`;
/**
 * Turns a JBrowse 2 `config.json` into a browser config. It reads the shapes of the jbrowse.org/jb2/docs pages and never throws: a part it cannot map becomes an entry of `skipped`. `notes` holds lines about what it left as written.
 * `opts.assembly` matches an assembly name or alias; `opts.base` resolves relative URLs that carry no baseUri.
 */
export function fromJBrowseConfig(json:unknown,opts:{assembly?:string;base?:string;baseFlag?:string}={}):{config:BrowserConfig;skipped:Skip[];notes:string[]}{
  const config:BrowserConfig={},skipped:Skip[]=[],notes:string[]=[],x:Ctx={base:opts.base,rel:0},seen=new Set<string>(),sk=(what:string,kind:string)=>{if(!seen.has(what+kind)){seen.add(what+kind);skipped.push({what,reason:Object.hasOwn(SKIP,kind)?SKIP[kind]:SKIP.unknownAdapter});}};
  const kinds=new Map<string,string[]>(),many=(kind:string,id:string)=>{const l=kinds.get(kind)??[];l.push(id);kinds.set(kind,l);};
  const r=obj(json);
  if(!r){sk('config','notObject');return {config,skipped,notes};}
  for(const k of ['cytobands','geneticCodes','plugins','connections','internetAccounts','configuration','aggregateTextSearchAdapters'])if(r[k]!==undefined)sk(k,k);
  let names=new Set<string>();
  if(r.assemblies!==undefined&&!Array.isArray(r.assemblies))sk('assemblies','notList');
  const as=(Array.isArray(r.assemblies)?r.assemblies:[]).map(obj).filter((a):a is O=>!!a);
  if(!as.length&&opts.assembly!==undefined&&(r.assemblies===undefined||Array.isArray(r.assemblies)))sk(`${opts.assembly} (no assemblies in the config)`,'noAssemblies');
  if(as.length){
    let i=0;
    if(opts.assembly!==undefined){const j=as.findIndex(a=>a.name===opts.assembly||(Array.isArray(a.aliases)&&a.aliases.includes(opts.assembly)));if(j>=0)i=j;else sk(`${opts.assembly} (assemblies: ${as.map((o,j)=>str(o.name)??`#${j+1}`).join(', ')})`,'badAssembly');}
    const a=as[i],out:AssemblyConfig={},nm=str(a.name);
    names=new Set([...nm?[nm]:[],...(Array.isArray(a.aliases)?a.aliases.filter((v):v is string=>typeof v==='string'):[])]);
    if(nm)out.name=nm;
    const sq=obj(a.sequence),sa=obj(sq?.adapter)??(a.uri!==undefined?{uri:a.uri,baseUri:a.baseUri}:undefined);
    if(sa)sequence(out,sa,x,(w,k)=>sk(w,k));
    const ra=obj(a.refNameAliases);
    if(ra){
      const ad=obj(ra.adapter),t=str(ad?.type),l=ra.uri!==undefined?loc(ra,undefined,x):ad?loc(ad.location??(ad.uri!==undefined?{uri:ad.uri,baseUri:ad.baseUri}:undefined),ad.baseUri,x):undefined;
      if(t&&t!=='RefNameAliasAdapter')sk('refNameAliases','unknownAliases');else if(l&&'u' in l)out.aliases=l.u;else if(l)sk('refNameAliases',l.skip);
    }
    if(a.cytobands!==undefined){
      const cy=obj(a.cytobands),ad=obj(cy?.adapter),t=str(ad?.type),l=t&&t!=='CytobandAdapter'?undefined:cy?.uri!==undefined?loc(cy,undefined,x):ad&&at(ad,'cytobandLocation',x);
      if(l&&'u' in l)out.cytobands=l.u;else sk('cytobands',l?l.skip:'cytobands');
    }
    if(a.geneticCodes!==undefined)sk('geneticCodes','geneticCodes');
    as.forEach((o,j)=>{if(j!==i)sk(`assembly ${str(o.name)??j+1}`,'assembly');});
    if(Object.keys(out).length)config.assembly=out;
  }
  const ts=r.tracks;if(ts!==undefined&&!Array.isArray(ts))sk('tracks','notList');
  const list=Array.isArray(ts)?ts:[],out:TrackConfig[]=[],ids:string[]=[];
  if(list.length>CAP)sk('tracks','tooManyTracks');
  for(const [n,v] of list.slice(0,CAP).entries()){
    const t=obj(v);if(!t){sk(`track ${n+1}`,'notObject');continue;}
    const id=str(t.trackId),w=`track ${id??n+1}`,an=Array.isArray(t.assemblyNames)?t.assemblyNames:undefined;
    // Every imported track, a multi-signal one included, takes its category and metadata and names its display and search parts.
    const fin=(c:TrackConfig)=>{
      if(t.category!==undefined){if(okPath(t.category))c.category=t.category;else many('category',id??`${n+1}`);}
      if(t.metadata!==undefined){
        const m=obj(t.metadata),f=m?Object.fromEntries(Object.entries(m).map(([k,v])=>[k,typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'?String(v):v])):t.metadata,{meta,bad}=okMeta(f);
        if(Object.keys(meta).length)c.metadata=meta;if(bad)many('metadata',id??`${n+1}`);
      }
      for(const k of ['displays','displayDefaults','textSearching'])if(t[k]!==undefined)many(k,id??`${n+1}`);
      out.push(c);ids.push(id??'');
    };
    if(names.size&&an?.length&&!an.some(a=>names.has(a as string))){sk(w,'otherAssembly');continue;}
    const ty=str(t.type);if(ty&&Object.hasOwn(TYPES,ty)){sk(`${w} (${ty})`,ty);continue;}
    const ad=obj(t.adapter);let an2=str(ad?.type),a:O|undefined=ad;
    if(t.adapter!==undefined&&!ad){sk(w,'noAdapter');continue;}
    if(!ad){
      const u=str(t.uri);if(!u){sk(w,'noAdapter');continue;}
      an2=infer(u);if(!an2){sk(w,'noFormat');continue;}a={uri:u,baseUri:t.baseUri};
    }else if(!an2&&str(ad.uri))an2=infer(ad.uri as string);
    if(an2==='HicTrack'){sk(`${w} (HicTrack)`,'HicTrack');continue;}
    if(an2==='MultiWiggleAdapter'&&a){
      const m=multi(t,a,id??`${n+1}`,x,sk,many);if(!m){sk(w,'noLocation');continue;}
      const c:TrackConfig={};if(id)c.id=id;const nm=str(t.name);if(nm)c.name=nm;Object.assign(c,m);fin(c);continue;
    }
    const d=an2&&Object.hasOwn(ADS,an2)&&ADS[an2];
    if(!d||!a){sk(an2?`${w} (${an2})`:w,an2?'unknownAdapter':ad?'noAdapterType':'noAdapter');continue;}
    const l=at(a,d.key,x);
    if(!l){sk(w,'noLocation');continue;}
    if('skip' in l){sk(`${w} (${l.skip})`,l.skip);continue;}
    const c:TrackConfig={};if(id)c.id=id;const nm=str(t.name);if(nm)c.name=nm;c.type=d.type;c.format=d.format;c.url=l.u;
    const ix=obj(a.index),il=d.format==='cram'&&a.craiLocation!==undefined?loc(a.craiLocation,a.baseUri,x):ix&&ix.location!==undefined?loc(ix.location,a.baseUri,x):undefined;
    if(il&&'skip' in il){sk(`${w} (${il.skip})`,il.skip);continue;}
    if(d.idx){if(il)c.index=il.u;else if(d.format!=='cram'&&(a.csi===true||ix?.indexType==='CSI'))c.index=suf(l.u,'.csi');}
    if(an2==='BedpeAdapter'&&a.columnNames!==undefined)many('columnNames',id??`${n+1}`);
    if(d.type==='variant'&&(Array.isArray(t.displays)?t.displays:[]).some(v=>/^Linear(Paired)?ArcDisplay$/.test(str(obj(v)?.type)??'')))c.arcs='on';
    if(d.format==='vcf'){
      let on=false,set=a.samplesTsvLocation!==undefined||a.pedigreeLocation!==undefined;
      for(const o of (Array.isArray(t.displays)?t.displays:[]).map(obj)){if(!o)continue;const g=obj(o.genotypes),ty=str(o.type);if(ty&&MULTI.includes(ty)||ty==='LinearVariantDisplay'&&g?.show===true)on=true;if(g?.reference!==undefined||GSET.some(k=>o[k]!==undefined))set=true;}
      if(on)c.genotypes=true;if(set)many('genotypeSettings',id??`${n+1}`);
    }
    fin(c);
  }
  for(const [k,l] of kinds)sk(`${k} of ${IDS(l)}`,k);
  const ds=obj(r.defaultSession),vs=ds?(Array.isArray(ds.views)?ds.views:ds.view!==undefined?[ds.view]:[]):[];
  if(ds&&vs.length){
    const lgs=vs.map(obj).filter((v):v is O=>v?.type==='LinearGenomeView'),lg=lgs.find(v=>{const a=str(v.assembly);return !a||!names.size||names.has(a);});
    if(lgs.length&&!lg)sk('defaultSession','badView');
    vs.forEach((v,j)=>{const o=obj(v);if(!o||o.type!=='LinearGenomeView')sk(`defaultSession view ${str(o?.type)??'of unknown type'}`,'view');else if(lg&&o!==lg)sk(`defaultSession view LinearGenomeView ${j+1}`,'view');});
    if(lg){
      const lc=str(lg.loc);if(lc)config.locus=lc;
      if(lg.displayedRegions!==undefined||lg.offsetPx!==undefined||lg.bpPerPx!==undefined)sk('defaultSession','sessionState');
      if(Array.isArray(lg.tracks)){
        const on=new Set(lg.tracks.map(v=>typeof v==='string'?v:str(obj(v)?.trackId)??str(obj(v)?.configuration)).filter(Boolean));
        out.forEach((c,j)=>{if(!ids[j]||!on.has(ids[j]))c.visible=false;});
      }
    }
  }
  if(x.rel)notes.push(`${x.rel} relative ${x.rel===1?'URL stays':'URLs stay'} as written, so the page URL resolves ${x.rel===1?'it':'them'}; pass ${opts.baseFlag??'base'} to resolve ${x.rel===1?'it':'them'} now`);
  if(Array.isArray(ts)||config.assembly)config.tracks=out;
  return {config,skipped,notes};
}
const ORD={top:['assembly','names','locus','tracks'],asm:['name','sequence','chromSizes','aliases','cytobands'],trk:['id','name','type','sources','layout','scale','arcs','genotypes','format','url','index','category','metadata'],src:['url','index','format','name','color'],seq:['url','format','index','gzi']};
const ord=<T extends object>(o:T,keys:string[]):T=>{const r:Record<string,unknown>={},s=o as Record<string,unknown>;for(const k of [...keys,...Object.keys(s)])if(k in s&&!(k in r))r[k]=s[k];return r as T;};
/** The config with keys in the fixed order `assembly`, `names`, `locus`, `tracks`; a track starts `id`, `name`, `type`, `format`, `url`, `index`. Two imports then diff cleanly. */
export function orderConfig(c:BrowserConfig):BrowserConfig{
  const o=ord(c,ORD.top);
  if(o.assembly){const a=ord(o.assembly,ORD.asm),s=a.sequence;if(s&&typeof s==='object'&&!(typeof File!=='undefined'&&s instanceof File))a.sequence=ord(s as TrackConfig,ORD.seq);o.assembly=a;}
  if(o.tracks)o.tracks=o.tracks.map(t=>{if(typeof t==='string')return t;const r=ord(t,ORD.trk);if(Array.isArray(r.sources))r.sources=r.sources.map(q=>q&&typeof q==='object'&&!(typeof File!=='undefined'&&q instanceof File)?ord(q,ORD.src):q);return r;});
  return o;
}
