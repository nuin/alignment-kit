import {vcfSpan} from '../genome/tabix';
import {once} from './once';
import {TabixFile,type TabixOptions} from './tabix-file';
import type {Input,OpenOptions} from './source';
import type {Contig,QueryOptions} from './types';
export type VariantClass='snv'|'mnv'|'ins'|'del'|'sv'|'bnd';
/** The other end of a breakend (VCF 4.3 section 5.4) or of a BEDPE row. `pos` is 1-based. */
export interface Mate{contig:string;pos:number;
  /** true when this record's bases come first in the join: `t[p[`, `t]p]`, BEDPE strand1 '+'. Unset when not known. */ lead?:boolean;
  /** true when the mate piece runs right of `pos`: `[`, BEDPE strand2 '-'. Unset when not known. */ right?:boolean}
/** One BEDPE anchor: 0-based half-open, with its own strand as given. */
export interface Anchor{contig:string;start:number;end:number;strand:'+'|'-'|'.'}
/** SV fields as given, read from the first ALT. */
export interface Sv{
  /** INFO SVTYPE, else the ALT tag: `<DEL:ME:ALU>` gives DEL. */ type?:string;
  /** INFO END. */ end?:number;
  /** |SVLEN| of the first ALT. */ len?:number;
  /** CIPOS and CIEND: the first 2 values, offsets from POS and from END. */ ci?:[number,number];ce?:[number,number];
  /** MATEID split on commas, EVENT as given, IMPRECISE present. */ mateId?:string[];event?:string;imprecise?:true;
  /** A single breakend (VCF 4.3 section 5.4.9): the side its unknown bases join. */ single?:'left'|'right';
  /** BEDPE rows only: both anchors, sorted by `normContig` then start, so every lookup route gives the same pair. */ anchors?:[Anchor,Anchor]}
export interface VcfRecord{contig:string;pos:number;id:string;ref:string;alt:string[];qual:number|null;filter:string;info:Record<string,string|true>;start:number;end:number;cls:VariantClass;mate?:Mate;sv?:Sv;samples:string}
export interface VcfHeader{contigs:{name:string;length?:number}[];info:Map<string,{number:string;type:string;description:string}>;format:Map<string,{number:string;type:string;description:string}>;samples:string[]}
/** `ID=x,Description="a, b"` as a map, split on commas outside quotes (a backslash escapes the next character) in one pass. */
const kv=(s:string)=>{
  const m=new Map<string,string>(),put=(x:string)=>{const i=x.indexOf('=');if(i<1)return;const v=x.slice(i+1);m.set(x.slice(0,i).trim(),v[0]==='"'?v.slice(1,v.endsWith('"')?-1:undefined).replace(/\\(.)/g,'$1'):v);};
  let q=false,a=0,i=0;while(i<s.length){const c=s.charAt(i);if(c==='\\'&&q)i++;else if(c==='"')q=!q;else if(c===','&&!q){put(s.slice(a,i));a=i+1;}i++;}
  put(s.slice(a));return m;
};
const BND=/[[\]]/;
const MATE=/^([^[\]]*)([[\]])([^[\]]+):(\d+)\2([^[\]]*)$/,INT=/^-?\d+$/;
const int=(v:string|true|undefined)=>typeof v==='string'&&INT.test(v)?+v:undefined;
const two=(v:string|true|undefined):[number,number]|undefined=>{if(typeof v!=='string')return;const a=v.split(',',2).map(int);return a.length===2&&a[0]!==undefined&&a[1]!==undefined?[a[0],a[1]]:undefined;};
const svFields=(cls:VariantClass,a0:string,info:Record<string,string|true>):Sv|undefined=>{
  const t=info.SVTYPE,sym=/^<([^>:]+)/.exec(a0),l=int(typeof info.SVLEN==='string'?info.SVLEN.split(',',1)[0]:undefined),m=info.MATEID,e=info.EVENT,x:Sv={};
  const type=typeof t==='string'?t:sym?.[1];if(type!==undefined)x.type=type;
  const end=int(info.END);if(end!==undefined)x.end=end;if(l!==undefined)x.len=Math.abs(l);
  const ci=two(info.CIPOS),ce=two(info.CIEND);if(ci)x.ci=ci;if(ce)x.ce=ce;
  if(typeof m==='string')x.mateId=m.split(',');if(typeof e==='string')x.event=e;if(info.IMPRECISE===true)x.imprecise=true;
  if(cls==='bnd'&&!BND.test(a0))x.single=a0[0]==='.'?'left':'right';
  return Object.keys(x).length?x:undefined;
};
const classOf=(ref:string,a:string):VariantClass=>{
  if(BND.test(a)||(a.length>1&&(a[0]==='.'||a[a.length-1]==='.')))return 'bnd';
  if(a[0]==='<')return 'sv';
  if(a==='*')return 'del';
  if(a==='.'||a.length===ref.length)return ref.length>1?'mnv':'snv';
  return a.length>ref.length?'ins':'del';
};
function head(ls:string[]):VcfHeader{
  const r:VcfHeader={contigs:[],info:new Map(),format:new Map(),samples:[]};
  for(const l of ls){
    if(l.startsWith('##contig=<')){const m=kv(l.slice(10,-1)),n=m.get('ID');if(n!==undefined){const len=+(m.get('length')??NaN);r.contigs.push(Number.isFinite(len)?{name:n,length:len}:{name:n});}}
    else if(l.startsWith('##INFO=<')){const m=kv(l.slice(8,-1)),n=m.get('ID');if(n!==undefined)r.info.set(n,{number:m.get('Number')??'',type:m.get('Type')??'',description:m.get('Description')??''});}
    else if(l.startsWith('##FORMAT=<')){const m=kv(l.slice(10,-1)),n=m.get('ID');if(n!==undefined)r.format.set(n,{number:m.get('Number')??'',type:m.get('Type')??'',description:m.get('Description')??''});}
    else if(l.startsWith('#CHROM'))r.samples=l.split('\t').slice(9);
  }
  return r;
}
/** One data line as a record, or undefined for a line with fewer than 8 fields or no valid POS. Only the first 8 fields are split; `samples` is the text after the 8th tab. */
export function parseVcfLine(l:string):VcfRecord|undefined{
  let i=0,n=0;while(n<8){i=l.indexOf('\t',i);if(i<0)break;i++;n++;}
  const f=n<7?l.split('\t'):l.slice(0,i<0?l.length:i-1).split('\t');if(f.length<8||f[1]===''||!(+f[1]>=1))return;
  const alt=f[4]==='.'||f[4]===''?[]:f[4].split(','),a0=alt[0]??'.',info:Record<string,string|true>=Object.create(null);
  for(const x of f[7].split(';')){if(!x||x==='.')continue;const j=x.indexOf('=');if(j<0)info[x]=true;else if(j>0)info[x.slice(0,j)]=x.slice(j+1);}
  const [s,e]=vcfSpan(f),r:VcfRecord={contig:f[0],pos:+f[1],id:f[2],ref:f[3],alt,qual:f[5]==='.'||f[5]===''?null:+f[5],filter:f[6],info,start:s,end:e,cls:classOf(f[3],a0),samples:i<0||n<8?'':l.slice(i)};
  if(r.cls==='bnd'){const m=MATE.exec(a0);if(m)r.mate={contig:m[3],pos:+m[4],lead:m[1]!=='',right:m[2]==='['};}
  if(r.cls==='bnd'||r.cls==='sv'||info.SVTYPE!==undefined){const v=svFields(r.cls,a0,info);if(v)r.sv=v;}
  return r;
}
/** The tabix file behind a reader, for gt.ts. @public */
export const tabixOf=new WeakMap<VcfReader,TabixFile>();
/** VCF reader over a bgzip file with a .tbi or .csi index, or a whole plain or gzip file. Values show as given; nothing is classified beyond the variant shape. */
export class VcfReader{
  private f:TabixFile;readonly header:(sig?:AbortSignal)=>Promise<VcfHeader>;
  constructor(data:Input,index?:Input,o:Omit<TabixOptions,'format'>={}){this.f=new TabixFile(data,index,{...o,format:'vcf'});tabixOf.set(this,this.f);this.header=once(()=>this.f.meta().then(head));}
  /** `##contig` lines that carry a length, in header order. A contig without a length, or a file without `##contig` lines, is left out: see `names`. */
  async contigs(sig?:AbortSignal):Promise<Contig[]>{return (await this.header(sig)).contigs.filter((c):c is Contig=>c.length!==undefined);}
  /** Contig names from the index, or in file order from an unindexed file. */
  names(sig?:AbortSignal):Promise<string[]>{return this.f.names(sig);}
  async records(contig:string,start:number,end:number,o:QueryOptions={}):Promise<VcfRecord[]>{
    const out:VcfRecord[]=[];
    for(const l of await this.f.lines(contig,start,end,o)){const r=parseVcfLine(l);if(r)out.push(r);}
    return out;
  }
}
