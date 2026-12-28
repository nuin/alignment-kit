import {GT_CELLS} from './limits';
import type {QueryOptions} from './types';
import {parseVcfLine,tabixOf,type VcfReader,type VcfRecord} from './vcf';
// GT text to one byte. Leading phase mark and GT syntax: VCF 4.4 and 4.5 section 1.6.2 (Genotype fields); mixed phase: VCF 4.3 section 6.3.3.
// byte: bits 0-2 class (0 none, 1 hom ref, 2 het ref/alt, 3 hom alt, 4 het alt/alt, 5 partial), bit 3 phased, bit 4 haploid
export function decodeGT(s:string):number{
  const n=s.length;
  if(!n)return 0;
  let alle=0,called=0,zero=0,first=0,diff=0,sep=0,pipes=0,cur=0,dig=0,bad=0;
  for(let i=0;i<=n;i++){
    const c=i<n?s.charCodeAt(i):0;
    if(i<n&&c!==47&&c!==124){if(c>=48&&c<=57){dig=1;cur=cur*10+c-48}else bad=1;continue}
    if(i<n){sep++;if(c===124)pipes++;if(!i)continue}
    alle++;
    if(dig&&!bad){called++;if(!cur)zero=1;else if(!first)first=cur;else if(cur!==first)diff=1}
    cur=dig=bad=0;
  }
  const k=!called?0:called<alle?5:!first?1:zero?2:diff?4:3;
  return k|(alle>1&&pipes===sep?8:0)|(alle===1?16:0);
}
export function gtIndex(f:string):number{
  let i=0,k=0;
  for(;;){const e=f.indexOf(':',i),t=e<0?f.length:e;if(t-i===2&&f.charCodeAt(i)===71&&f.charCodeAt(i+1)===84)return k;if(e<0)return -1;i=e+1;k++}
}
/** The calls of a window, one byte per cell (`decodeGT`), record r and sample k at `cells[r*n+k]`. `cells` is empty when the window has too many lines or cells. `seen` ORs 1<<class of every cell. `none` marks a window of records with no GT field. @public */
export interface GtCells{n:number;rows:number;cells:Uint8Array;seen:number;none?:true}
/** The records of a window with their sample calls decoded in place of the sample text, which is blanked. Cells are made when the window holds at most `max` lines and `lines x n` is at most GT_CELLS. */
export async function gtWindow(v:VcfReader,contig:string,start:number,end:number,o:{n:number;max:number;q?:QueryOptions}):Promise<{records:VcfRecord[];gt:GtCells}>{
  const ls=await tabixOf.get(v)!.lines(contig,start,end,o.q),n=o.n,on=n>0&&ls.length<=o.max&&ls.length*n<=GT_CELLS,records:VcfRecord[]=[];
  let cells=new Uint8Array(on?ls.length*n:0),seen=0,gts=0;
  for(const l of ls){
    o.q?.signal?.throwIfAborted();
    const r=parseVcfLine(l);if(!r)continue;
    if(on){
      const t=r.samples,e=t.indexOf('\t'),gi=e<0?-1:gtIndex(t.slice(0,e)),b=records.length*n;
      if(gi>=0)gts++;
      for(let k=0,i=e;k<n;k++){
        const a=i<0?-1:i+1;if(a<0||a>t.length)break;
        let z=t.indexOf('\t',a);if(z<0)z=t.length;
        if(gi>=0){let f=a;for(let j=0;j<gi;j++){while(f<z&&t.charCodeAt(f)!==58)f++;if(f>=z){f=-1;break;}f++;}
          if(f>=0){let g=f;while(g<z&&t.charCodeAt(g)!==58)g++;cells[b+k]=decodeGT(t.slice(f,g));}}
        i=z;
      }
    }
    r.samples='';records.push(r);
  }
  if(on){
    if(records.length<ls.length)cells=cells.slice(0,records.length*n);
    for(let i=0;i<cells.length;i++)seen|=1<<(cells[i]&7);
  }
  return {records,gt:{n,rows:records.length,cells,seen,...(on&&records.length&&!gts?{none:true as const}:{})}};
}
