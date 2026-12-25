import type {Input,OpenOptions} from './source';
import {peRow,sameContig,TabixFile,type TabixOptions} from './tabix-file';
import type {QueryOptions} from './types';
import type {Anchor,Mate,VcfRecord} from './vcf';
const lead=(s:string)=>s==='+'?true:s==='-'?false:undefined,right=(s:string)=>s==='-'?true:s==='+'?false:undefined;
/** A BEDPE row as a record seen from anchor `k`; `o` is the other anchor when it is known. */
const view=(f:string[],ans:Anchor[],k:Anchor):VcfRecord=>{
  const o=ans.length>1?ans[ans[0]===k?1:0]:undefined,info:Record<string,string|true>=Object.create(null),sc=f[7];
  for(let i=6;i<f.length;i++)if(f[i]!=='.'&&(i<8||i>9))info[i===6?'name':i===7?'score':'field'+(i+1)]=f[i];
  const r:VcfRecord={contig:k.contig,pos:k.start+1,id:f[6]==='.'?'':f[6]??'',ref:'.',alt:o?[`${o.contig}:${o.start+1}${o.end-o.start>1?'-'+o.end:''}`]:[],qual:sc!==undefined&&sc!==''&&Number.isFinite(+sc)?+sc:null,filter:'.',info,start:k.start,end:Math.max(k.end,k.start+1),cls:'bnd',samples:''};
  if(o){const m:Mate={contig:o.contig,pos:o.start+1},l=lead(k.strand),x=right(o.strand);if(l!==undefined)m.lead=l;if(x!==undefined)m.right=x;r.mate=m;r.sv={anchors:ans as [Anchor,Anchor]};}
  return r;
};
/** BEDPE reader: a row is one variant record, class bnd, seen from the anchor in the window. Reads a bgzip file through a .tbi or .csi of `tabix -p bed`, which finds a row by anchor 1, or a whole plain or gzip file, which finds it by either anchor. */
export class BedpeReader{
  private f:TabixFile;private bd=new Set<string>();
  constructor(data:Input,index?:Input,o:Omit<TabixOptions,'format'>&OpenOptions={}){this.f=new TabixFile(data,index,{...o,format:'bedpe'});}
  /** Contig names from the index (anchor 1 only), or in file order from an unindexed file. */
  names(sig?:AbortSignal):Promise<string[]>{return this.f.names(sig);}
  /** Rows with an anchor in the 0-based half-open window, one record per row, built from the first of its sorted anchors in the window. `all` gives a record per anchor and per line. */
  async records(contig:string,start:number,end:number,o:QueryOptions&{all?:boolean}={}):Promise<VcfRecord[]>{
    const out:VcfRecord[]=[],seen=new Set<string>(),s0=Math.max(0,Math.floor(start)),e0=Math.ceil(end);
    for(const l of await this.f.lines(contig,start,end,o)){
      const f=l.split('\t'),p=peRow(f);
      if('why' in p){this.bd.add(l);continue;}
      const ans=p.k,hit=ans.filter(a=>sameContig(a.contig,contig)&&a.start<e0&&Math.max(a.end,a.start+1)>s0);if(!hit.length)continue;
      if(o.all){for(const a of hit)out.push(view(f,ans,a));continue;}
      const key=JSON.stringify([ans,f[6]]);if(seen.has(key))continue;seen.add(key);out.push(view(f,ans,hit[0]));
    }
    return out;
  }
  /** Malformed rows: in memory the lines the load skipped, with the line number of the first; on the indexed route the distinct lines read so far, without one. */
  bad():{n:number;why:string;line?:number}|undefined{
    const d=this.f.dropped(),b=[...this.bd],t=d?.text??b[0];
    if(t===undefined)return undefined;
    const p=peRow(t.split('\t')),why='why' in p?p.why:'';
    return d?{n:d.n,why,line:d.line}:{n:b.length,why};
  }
}
