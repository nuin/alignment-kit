import {Bbi,BB_MAGIC,recs} from './bbi';
import {parseBedFields,type BedRecord} from './bed';
import type {Input,OpenOptions} from './source';
import type {QueryOptions} from './types';
export type {BedRecord} from './bed';
const names=(as?:string)=>{const m=/^\s*table\s+\S+\s*(?:"(?:[^"\\]|\\.)*"\s*)?\(([\s\S]*)\)/.exec(as||'');return m?m[1].split('\n').map(l=>/^\s*\S+\s+(\w+)\s*;/.exec(l)?.[1]).filter((x):x is string=>!!x):[];};
const dec=new TextDecoder();
/** BigBed reader; fields past the defined BED columns land in `extra` under their autoSql names. */
export class BigBed extends Bbi{
  private ex?:Promise<string[]>;
  constructor(input:Input,o:OpenOptions={}){super(input,BB_MAGIC,o);}
  private fieldNames(sig?:AbortSignal){return this.ex??=this.autoSql(sig).then(names,e=>{this.ex=undefined;throw e;});}
  async features(contig:string,start:number,end:number,o:QueryOptions={}):Promise<BedRecord[]>{
    const c=await this.chrom(contig,o.signal),h=await this.head(o.signal);
    start=Math.max(0,Math.floor(start));end=Math.min(c.length,Math.ceil(end));if(end<=start)return [];
    const ex=(await this.fieldNames(o.signal)).slice(h.defined),nd=Math.min(Math.max(h.defined,3),12),out:BedRecord[]=[];
    for(const {off,size} of await this.search(h.indexOff,c.id,start,end,o.signal)){
      const d=await this.block(off,size,o.budget,o.signal);if(!d)break;const v=new DataView(d.buffer,d.byteOffset,d.length);
      for(let p=0;p+13<=d.length;){
        let e=p+12;while(e<d.length&&d[e])e++;
        const id=v.getUint32(p,h.le),s=v.getUint32(p+4,h.le),z=v.getUint32(p+8,h.le),rest=dec.decode(d.subarray(p+12,e));p=e+1;
        if(id!==c.id||!(s<end&&(z>start||(z===s&&s>=start))))continue;
        if(!recs(o.budget))return out;
        const f=[contig,''+s,''+z,...(rest?rest.split('\t'):[])],r=parseBedFields(f.slice(0,nd));
        for(let i=nd;i<f.length;i++)r.extra[ex[i-nd]??`field${i+1}`]=f[i];
        out.push(r);
      }
    }
    return out.sort((a,b)=>a.start-b.start||a.end-b.end);
  }
}
