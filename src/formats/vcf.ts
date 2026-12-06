import {vcfSpan} from '../genome/tabix';
import {once} from './once';
import {TabixFile,type TabixOptions} from './tabix-file';
import type {Input,OpenOptions} from './source';
import type {Contig,QueryOptions} from './types';
export type VariantClass='snv'|'mnv'|'ins'|'del'|'sv'|'bnd';
export interface VcfRecord{contig:string;pos:number;id:string;ref:string;alt:string[];qual:number|null;filter:string;info:Record<string,string|true>;start:number;end:number;cls:VariantClass;mate?:{contig:string;pos:number};samples:string}
export interface VcfHeader{contigs:{name:string;length?:number}[];info:Map<string,{number:string;type:string;description:string}>;samples:string[]}
/** `ID=x,Description="a, b"` as a map, split on commas outside quotes (a backslash escapes the next character) in one pass. */
const kv=(s:string)=>{
  const m=new Map<string,string>(),put=(x:string)=>{const i=x.indexOf('=');if(i<1)return;const v=x.slice(i+1);m.set(x.slice(0,i).trim(),v[0]==='"'?v.slice(1,v.endsWith('"')?-1:undefined).replace(/\\(.)/g,'$1'):v);};
  let q=false,a=0,i=0;while(i<s.length){const c=s.charAt(i);if(c==='\\'&&q)i++;else if(c==='"')q=!q;else if(c===','&&!q){put(s.slice(a,i));a=i+1;}i++;}
  put(s.slice(a));return m;
};
const BND=/[[\]]/;
const classOf=(ref:string,a:string):VariantClass=>{
  if(BND.test(a)||(a.length>1&&(a[0]==='.'||a[a.length-1]==='.')))return 'bnd';
  if(a[0]==='<')return 'sv';
  if(a==='*')return 'del';
  if(a==='.'||a.length===ref.length)return ref.length>1?'mnv':'snv';
  return a.length>ref.length?'ins':'del';
};
function head(ls:string[]):VcfHeader{
  const r:VcfHeader={contigs:[],info:new Map(),samples:[]};
  for(const l of ls){
    if(l.startsWith('##contig=<')){const m=kv(l.slice(10,-1)),n=m.get('ID');if(n!==undefined){const len=+(m.get('length')??NaN);r.contigs.push(Number.isFinite(len)?{name:n,length:len}:{name:n});}}
    else if(l.startsWith('##INFO=<')){const m=kv(l.slice(8,-1)),n=m.get('ID');if(n!==undefined)r.info.set(n,{number:m.get('Number')??'',type:m.get('Type')??'',description:m.get('Description')??''});}
    else if(l.startsWith('#CHROM'))r.samples=l.split('\t').slice(9);
  }
  return r;
}
/** VCF reader over a bgzip file with a .tbi or .csi index, or a whole plain or gzip file. Values show as given; nothing is classified beyond the variant shape. */
export class VcfReader{
  private f:TabixFile;readonly header:(sig?:AbortSignal)=>Promise<VcfHeader>;
  constructor(data:Input,index?:Input,o:Omit<TabixOptions,'format'>={}){this.f=new TabixFile(data,index,{...o,format:'vcf'});this.header=once(()=>this.f.meta().then(head));}
  /** `##contig` lines that carry a length, in header order. A contig without a length, or a file without `##contig` lines, is left out: see `names`. */
  async contigs(sig?:AbortSignal):Promise<Contig[]>{return (await this.header(sig)).contigs.filter((c):c is Contig=>c.length!==undefined);}
  /** Contig names from the index, or in file order from an unindexed file. */
  names(sig?:AbortSignal):Promise<string[]>{return this.f.names(sig);}
  async records(contig:string,start:number,end:number,o:QueryOptions={}):Promise<VcfRecord[]>{
    const out:VcfRecord[]=[];
    for(const l of await this.f.lines(contig,start,end,o)){
      const f=l.split('\t');if(f.length<8||f[1]===''||!(+f[1]>=1))continue;
      const alt=f[4]==='.'||f[4]===''?[]:f[4].split(','),a0=alt[0]??'.',info:Record<string,string|true>=Object.create(null);
      for(const x of f[7].split(';')){if(!x||x==='.')continue;const i=x.indexOf('=');if(i<0)info[x]=true;else if(i>0)info[x.slice(0,i)]=x.slice(i+1);}
      const [s,e]=vcfSpan(f),r:VcfRecord={contig:f[0],pos:+f[1],id:f[2],ref:f[3],alt,qual:f[5]==='.'||f[5]===''?null:+f[5],filter:f[6],info,start:s,end:e,cls:classOf(f[3],a0),samples:f.slice(8).join('\t')};
      if(r.cls==='bnd'){const m=/^[^[\]]*[[\]]([^[\]]+):(\d+)[[\]]/.exec(a0);if(m)r.mate={contig:m[1],pos:+m[2]};}
      out.push(r);
    }
    return out;
  }
}
