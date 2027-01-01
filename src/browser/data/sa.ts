import type {ReadBatch} from '../../formats/bam';
import {tagText} from '../../formats/tags';
/** The most SA segments kept per window; a valid segment past it sets `cut`. */
export const SA_MAX=4096;
/** The SA segments of the laid-out reads: `read` indexes the batch, `ctg` indexes `names`, `pos` is 0-based. `cut` is set when a valid segment past SA_MAX was dropped. */
export interface SaLinks{read:Uint32Array;ctg:Uint16Array;pos:Int32Array;names:string[];cut?:true}
/** The SA segments of reads `idx` of `b`: rname kept, pos made 0-based; strand, CIGAR, MAPQ and NM dropped. An element with fewer than 6 fields or a pos below 1 is skipped. Undefined when no read carries one. */
export function parseSa(b:ReadBatch,idx:Uint32Array):SaLinks|undefined{
  const read:number[]=[],ctg:number[]=[],pos:number[]=[],ids=new Map<string,number>(),names:string[]=[];let cut=false;
  for(const i of idx){
    const t=tagText(b.tags,b.tagOff[i],b.tagOff[i+1],'SA');if(t===undefined)continue;
    for(const e of t.split(';')){
      const f=e.split(',');if(f.length<6||!(+f[1]>=1))continue;
      if(read.length>=SA_MAX){cut=true;break;}
      let c=ids.get(f[0]);if(c===undefined){c=names.push(f[0])-1;ids.set(f[0],c);}
      read.push(i);ctg.push(c);pos.push(+f[1]-1);
    }
    if(cut)break;
  }
  return read.length?{read:Uint32Array.from(read),ctg:Uint16Array.from(ctg),pos:Int32Array.from(pos),names,...(cut?{cut:true as const}:{})}:undefined;
}
