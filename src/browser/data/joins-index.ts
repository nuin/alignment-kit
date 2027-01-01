import type {VcfRecord} from '../../formats/vcf';
import {variantKey} from '../host-util';
import {endsOf,normContig,type ArcClass} from './arcs';
export const ORDER:ArcClass[]=['del','dup','inv','bnd'];
/** One slot per key with a far end, in record order: the `Ends.key`, the `variantKey` of its first record (with the contig), the normalized contigs of the ends, the record index, the 2 end positions and the class index in `ORDER`. Flag bits of `f`: 1 end a on the column contig, 2 end b on it, 4 a breakend, 8 IMPRECISE. A records array is one fetch of one contig, so the bits stay. The worker builds it with the records, so the joins of a frame read no record. */
export interface JoinsIdx{key:string[];k:string[];na:string[];nb:string[];i:Uint32Array;a:Float64Array;b:Float64Array;f:Uint8Array;cl:Uint8Array}
export function joinsIndex(rs:VcfRecord[],contig:string):JoinsIdx{
  const cn=normContig(contig),s=new Set<string>(),key:string[]=[],k:string[]=[],na:string[]=[],nb:string[]=[],i:number[]=[],a:number[]=[],b:number[]=[],f:number[]=[],cl:number[]=[];
  for(let j=0;j<rs.length;j++){
    const e=endsOf(rs[j]);if(!e||s.has(e.key))continue;s.add(e.key);if(!e.b)continue;
    const x=normContig(e.a.contig),y=normContig(e.b.contig);
    key.push(e.key);k.push(`${rs[j].contig}:${variantKey(rs[j])}`);na.push(x);nb.push(y);i.push(j);a.push(e.a.at);b.push(e.b.at);cl.push(ORDER.indexOf(e.c));f.push((x===cn?1:0)|(y===cn?2:0)|(e.c==='bnd'?4:0)|(rs[j].sv?.imprecise?8:0));
  }
  return {key,k,na,nb,i:Uint32Array.from(i),a:Float64Array.from(a),b:Float64Array.from(b),f:Uint8Array.from(f),cl:Uint8Array.from(cl)};
}
