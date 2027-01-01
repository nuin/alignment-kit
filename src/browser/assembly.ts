import {InflateCapError,inflate} from '../genome/bgzf';
import {BrowserTrackError,FIX} from '../formats/errors';
import {PLAIN_CAP,REFS} from '../formats/limits';
import {open,type OpenOptions} from '../formats/source';
import type {Contig} from '../formats/types';
import {normContig} from '../genome/contigs';
import {leaf,resolveTrack} from './config';
import type {Cyto} from './cytobands';
import type {AssemblyConfig,ResolvedTrack} from './types';
export interface ContigSource{contigs():Promise<Contig[]>}
/** `sequence` gives the contigs of the assembly sequence, which the caller opens as a track through the host (`sequenceTrack`, then `BrowserWorker.open`), so the file is read in one place. */
export interface AssemblyLoad extends OpenOptions{sequence?:ContigSource}
const dec=new TextDecoder();
const big=(f:string)=>new BrowserTrackError('too-large',`${f} is above the ${PLAIN_CAP} byte cap for tables read whole.`,'Give a table under 64 MiB, plain or gzip.');
/** A chromSizes, alias or cytoband table read whole, plain or gzip, at most PLAIN_CAP bytes before and after inflating. */
async function text(u:string|File,o?:OpenOptions):Promise<string>{
  const s=typeof u==='string',f=s?leaf(u):u.name,r=open(s?new URL(u,typeof location!=='undefined'?location.href:undefined).href:u,o),n=await r.size();if(n>PLAIN_CAP)throw big(f);
  const raw=await r.read(0,n);let d:Uint8Array;try{d=await inflate(raw,PLAIN_CAP);}catch(e){throw e instanceof InflateCapError?big(f):new BrowserTrackError('format',`${f} is not a readable gzip file.`,FIX.format);}
  return dec.decode(d).replace(/\r/g,'');
}
/** The whole text of a table read whole (cytobands, trackMeta), a URL or a File. */
export const loadTable:(src:string|File,o:OpenOptions)=>Promise<string>=text;
/** The data rows of a table split on `sep`, the first REFS of them. */
const rows=(t:string,sep:RegExp):string[][]=>{const o:string[][]=[];for(const l of t.split('\n')){if(o.length>=REFS)break;if(l&&l[0]!=='#')o.push(l.split(sep).filter(Boolean));}return o;};
const sizes=(t:string):Contig[]=>rows(t,/\s+/).map(f=>({name:f[0],length:+f[1]})).filter(c=>c.name&&Number.isSafeInteger(c.length)&&c.length>=0);
/** The assembly sequence as a track for the host: a URL, a File or a track config, FASTA or 2bit. */
export function sequenceTrack(s:NonNullable<AssemblyConfig['sequence']>,taken?:Set<string>):ResolvedTrack{
  const t=resolveTrack(typeof s==='string'?{url:s}:s instanceof Blob?{file:s as File}:s,taken);
  if(t.format!=='fasta'&&t.format!=='twobit')throw new BrowserTrackError('format',`${t.name} is not a sequence file.`,'Give a .fa, .fa.gz or .2bit file as assembly.sequence.',t.id);
  return t;
}
/** `cyto` holds the cytobands of each contig that has any, from `assembly.cytobands`; it is empty without a file. */
export class Assembly{
  contigs:Contig[]=[];name?:string;
  /** The rows of the alias table: each row names one contig. `BrowserWorker.assembly` takes them for the reference lookup. */
  aliases:string[][]=[];
  cyto=new Map<string,Cyto>();
  private exact=new Map<string,string>();private norm=new Map<string,string>();private groups=new Map<string,string[]>();
  private maps=new Map<string,{to:Map<string,string>;from:Map<string,string>}>();
  /** Contigs from the assembly sequence (`o.sequence`, required when `c.sequence` is set; its errors reject), else chromSizes, else the first track that lists any. */
  static async load(c:AssemblyConfig|undefined,tracks:ContigSource[],o:AssemblyLoad={}):Promise<Assembly>{
    const a=new Assembly();a.name=c?.name;let list:Contig[]|undefined;
    if(c?.sequence!==undefined&&!o.sequence)throw new Error('Open assembly.sequence through the host and pass it as the sequence option.');
    if(o.sequence)list=await o.sequence.contigs();
    else if(c?.chromSizes)list=sizes(await text(c.chromSizes,o));
    else if(Array.isArray(c?.contigs)&&c.contigs.length&&c.contigs.length<=REFS&&c.contigs.every(x=>typeof x?.name==='string'&&x.name&&Number.isSafeInteger(x.length)&&x.length>0)){
      list=c.contigs.map(({name,length})=>({name,length}));
    }else{
      let failure:unknown;
      for(const t of tracks){
        try{const l=await t.contigs();if(l.length){list=l;break;}}
        catch(e){failure??=e;}
      }
      if(!list&&failure instanceof BrowserTrackError)throw failure;
    }
    a.contigs=list??[];
    for(const x of a.contigs){a.exact.set(x.name,x.name);const k=normContig(x.name);if(!a.norm.has(k))a.norm.set(k,x.name);}
    const al=c?.aliases;
    if(al!==undefined)a.aliases=typeof al==='string'?rows(await text(al,o),/\t/):Object.entries(al).map(([k,v])=>[k,...v]);
    for(const r of a.aliases)for(const n of r)a.groups.set(n,r);
    return a;
  }
  /** The canonical contig for a file's name: exact, then aliases, then the chr prefix rule. */
  canonical(n:string):string|undefined{
    const e=this.exact.get(n);if(e!==undefined)return e;
    for(const m of this.groups.get(n)??[]){const x=this.exact.get(m);if(x!==undefined)return x;}
    return this.norm.get(normContig(n));
  }
  fileName(track:string,canonical:string):string|undefined{return this.maps.get(track)?.from.get(canonical);}
  bind(track:string,fileContigs:string[]):void{
    const to=new Map<string,string>(),from=new Map<string,string>();
    for(const f of [...fileContigs].sort((a,b)=>+(this.exact.has(b))-+(this.exact.has(a)))){const c=this.canonical(f);if(c===undefined)continue;to.set(f,c);if(!from.has(c))from.set(c,f);}
    this.maps.set(track,{to,from});
  }
}
