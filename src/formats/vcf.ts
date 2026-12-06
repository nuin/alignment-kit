import {TabixFile,vcfSpan} from './tabix-file';
import type {Input,OpenOptions} from './source';
import type {QueryOptions} from './types';
export type VariantClass='snv'|'mnv'|'ins'|'del'|'sv'|'bnd';
export interface VcfRecord{contig:string;pos:number;id:string;ref:string;alt:string[];qual:number|null;filter:string;info:Record<string,string|true>;start:number;end:number;cls:VariantClass;mate?:{contig:string;pos:number};samples:string}
export interface VcfHeader{contigs:{name:string;length?:number}[];info:Map<string,{number:string;type:string;description:string}>;samples:string[]}
const kv=(s:string)=>{const m=new Map<string,string>();for(const x of s.matchAll(/([A-Za-z_][\w.]*)=("(?:[^"\\]|\\.)*"|[^,]*)/g))m.set(x[1],x[2][0]==='"'?x[2].slice(1,-1).replace(/\\(.)/g,'$1'):x[2]);return m;};
const BND=/[[\]]/;
const classOf=(ref:string,a:string):VariantClass=>{
  if(BND.test(a)||(a.length>1&&(a[0]==='.'||a[a.length-1]==='.')))return 'bnd';
  if(a[0]==='<')return 'sv';
  if(a==='*')return 'del';
  if(a==='.'||a.length===ref.length)return ref.length>1?'mnv':'snv';
  return a.length>ref.length?'ins':'del';
};
/** VCF reader over a bgzip file with a .tbi or .csi index, or a whole plain or gzip file. Values show as given; nothing is classified beyond the variant shape. */
export class VcfReader{
  private f:TabixFile;private h?:Promise<VcfHeader>;
  constructor(data:Input,index?:Input,o:OpenOptions={}){this.f=new TabixFile(data,index,{...o,format:'vcf'});}
  header():Promise<VcfHeader>{
    const p=this.h??=this.f.meta().then(ls=>{
      const r:VcfHeader={contigs:[],info:new Map(),samples:[]};
      for(const l of ls){
        if(l.startsWith('##contig=<')){const m=kv(l.slice(10,-1)),n=m.get('ID');if(n!==undefined){const len=+(m.get('length')??NaN);r.contigs.push(Number.isFinite(len)?{name:n,length:len}:{name:n});}}
        else if(l.startsWith('##INFO=<')){const m=kv(l.slice(8,-1)),n=m.get('ID');if(n!==undefined)r.info.set(n,{number:m.get('Number')??'',type:m.get('Type')??'',description:m.get('Description')??''});}
        else if(l.startsWith('#CHROM'))r.samples=l.split('\t').slice(9);
      }
      return r;
    });
    p.catch(()=>{if(this.h===p)this.h=undefined;});return p;
  }
  async records(contig:string,start:number,end:number,o:QueryOptions={}):Promise<VcfRecord[]>{
    const out:VcfRecord[]=[];
    for(const l of await this.f.lines(contig,start,end,o)){
      const f=l.split('\t');if(f.length<8||f[1]===''||!(+f[1]>=1))continue;
      const alt=f[4]==='.'||f[4]===''?[]:f[4].split(','),a0=alt[0]??'.',info:Record<string,string|true>=Object.create(null);
      for(const x of f[7].split(';')){if(!x||x==='.')continue;const i=x.indexOf('=');if(i<0)info[x]=true;else if(i>0)info[x.slice(0,i)]=x.slice(i+1);}
      const [s,e]=vcfSpan(f),r:VcfRecord={contig:f[0],pos:+f[1],id:f[2],ref:f[3],alt,qual:f[5]==='.'||f[5]===''?null:+f[5],filter:f[6],info,start:s,end:e,cls:classOf(f[3],a0),samples:f.slice(8).join('\t')};
      if(r.cls==='bnd'){const m=/[[\]](.+):(\d+)[[\]]/.exec(a0);if(m)r.mate={contig:m[1],pos:+m[2]};}
      out.push(r);
    }
    return out;
  }
}
