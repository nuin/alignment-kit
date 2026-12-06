import {BrowserTrackError} from '../formats/errors';
import {IndexedFasta} from '../formats/fasta';
import {TwoBit} from '../formats/twobit';
import {open,type OpenOptions} from '../formats/source';
import type {Contig} from '../formats/types';
import {normContig} from '../genome/contigs';
import {resolveTracks} from './config';
import type {AssemblyConfig,TrackConfig} from './types';
export interface ContigSource{contigs():Promise<Contig[]>}
const dec=new TextDecoder();
const text=async(u:string,o?:OpenOptions)=>{const r=open(new URL(u,typeof location!=='undefined'?location.href:undefined).href,o);return dec.decode(await r.read(0,await r.size())).replace(/\r/g,'');};
const sizes=(t:string):Contig[]=>t.split('\n').filter(l=>l&&l[0]!=='#').map(l=>{const f=l.split(/\s+/);return {name:f[0],length:+f[1]};}).filter(c=>c.name&&Number.isSafeInteger(c.length)&&c.length>=0);
async function sequenceContigs(s:NonNullable<AssemblyConfig['sequence']>,o?:OpenOptions):Promise<Contig[]>{
  const c:TrackConfig=typeof s==='string'?{url:s}:s instanceof Blob?{file:s as File}:s;
  const [t]=resolveTracks([c]);
  if(t.format==='twobit')return new TwoBit(t.data,o).contigs();
  if(t.format!=='fasta')throw new BrowserTrackError('format',`${t.name} is not a sequence file.`,'Give a .fa, .fa.gz or .2bit file as assembly.sequence.');
  const tried=t.index!==undefined?[t.index]:t.indexTried.filter(x=>!/\.gzi(\?|$)/.test(x)),gzi=t.gzi??t.indexTried.find(x=>/\.gzi(\?|$)/.test(x));
  let err:unknown;
  for(const ix of tried){try{return await new IndexedFasta(t.data,ix,gzi,o).contigs();}catch(e){err=e;}}
  throw err??new BrowserTrackError('no-index','No .fai index for the assembly sequence.','Give the .fai through assembly.sequence.index.');
}
export class Assembly{
  contigs:Contig[]=[];name?:string;
  private exact=new Map<string,string>();private norm=new Map<string,string>();private groups=new Map<string,string[]>();
  private maps=new Map<string,{to:Map<string,string>;from:Map<string,string>}>();
  static async load(c:AssemblyConfig|undefined,tracks:ContigSource[],o?:OpenOptions):Promise<Assembly>{
    const a=new Assembly();a.name=c?.name;let list:Contig[]|undefined;
    if(c?.sequence)list=await sequenceContigs(c.sequence,o);
    else if(c?.chromSizes)list=sizes(await text(c.chromSizes,o));
    else for(const t of tracks){try{const l=await t.contigs();if(l.length){list=l;break;}}catch{/* next track */}}
    a.contigs=list??[];
    for(const x of a.contigs){a.exact.set(x.name,x.name);const k=normContig(x.name);if(!a.norm.has(k))a.norm.set(k,x.name);}
    const al=c?.aliases;
    if(al!==undefined){
      const rows:string[][]=typeof al==='string'?(await text(al,o)).split('\n').filter(l=>l&&l[0]!=='#').map(l=>l.split('\t').filter(Boolean)):Object.entries(al).map(([k,v])=>[k,...v]);
      for(const r of rows)for(const n of r)a.groups.set(n,r);
    }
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
