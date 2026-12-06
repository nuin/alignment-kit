import {Bbi,BB_MAGIC} from './bbi';
import {parseBedFields,type BedRecord} from './bed';
import {once} from './once';
import {count,quota} from './quota';
import type {Input,OpenOptions} from './source';
import type {QueryOptions} from './types';
export type {BedRecord} from './bed';
const names=(as?:string)=>{const m=/^\s*table\s+\S+\s*(?:"(?:[^"\\]|\\.)*"\s*)?\(([\s\S]*)\)/.exec(as||'');return m?m[1].split('\n').map(l=>/^\s*\S+\s+(\w+)\s*;/.exec(l)?.[1]).filter((x):x is string=>!!x):[];};
const dec=new TextDecoder();
/** BigBed reader; fields past the defined BED columns land in `extra` under their autoSql names. A caller's budget truncates; without one, passing the query cap throws too-large. */
export class BigBed extends Bbi{
  private fieldNames:(sig?:AbortSignal)=>Promise<string[]>;
  constructor(input:Input,o:OpenOptions={}){super(input,BB_MAGIC,o);this.fieldNames=once(()=>this.autoSql().then(names));}
  async features(contig:string,start:number,end:number,o:QueryOptions={}):Promise<BedRecord[]>{
    const c=await this.chrom(contig,o.signal),h=await this.head(o.signal);
    start=Math.max(0,Math.floor(start));end=Math.min(c.length,Math.ceil(end));if(end<=start)return [];
    const ex=(await this.fieldNames(o.signal)).slice(h.defined),nd=Math.min(Math.max(h.defined,3),12),out:BedRecord[]=[],bd=quota(o.budget);
    const bl=await this.search(h.indexOff,c.id,start,end,o.signal);o.progress?.plan(bl.reduce((n,b)=>n+b.size,0));
    scan:for(const {off,size} of bl){
      const d=await this.block(off,size,bd,o.signal);if(!d)break;o.progress?.got(size);const v=new DataView(d.buffer,d.byteOffset,d.length);
      for(let p=0;p+13<=d.length;){
        let e=p+12;while(e<d.length&&d[e])e++;
        const id=v.getUint32(p,h.le),s=v.getUint32(p+4,h.le),z=v.getUint32(p+8,h.le),rest=dec.decode(d.subarray(p+12,e));p=e+1;
        if(id!==c.id||!(s<end&&(z>start||(z===s&&s>=start))))continue;
        if(!count(bd))break scan;
        const f=[contig,''+s,''+z,...(rest?rest.split('\t'):[])],r=parseBedFields(f.slice(0,nd));
        for(let i=nd;i<f.length;i++)r.extra[ex[i-nd]??`field${i+1}`]=f[i];
        out.push(r);
      }
    }
    return out.sort((a,b)=>a.start-b.start||a.end-b.end);
  }
}
