import {REFS} from '../formats/limits';
import {cytobandNone,cytobandRow,type Msg} from './msg';
/** The stains a band can have, in the order of `Cyto.stain`. `gpos` reads as `gpos100` and any other text as `gneg`. */
export const STAINS=['gneg','gpos25','gpos33','gpos50','gpos66','gpos75','gpos100','acen','gvar','stalk'] as const;
/** The bands of one contig sorted by start, 0-based half-open as the file gives them. `stain` indexes `STAINS`. */
export interface Cyto{start:Float64Array;end:Float64Array;stain:Uint8Array;name:string[]}
const INT=/^\d{1,15}$/;
/**
 * A UCSC `cytoBand.txt` or `cytoBandIdeo.txt`: chrom, chromStart, chromEnd, name and gieStain in tab-separated columns, the first REFS rows. `canon` gives the assembly's contig for a file's name; rows on a contig it does not know are dropped.
 *
 * A row whose start or end is not a whole number, or whose end is below its start, is skipped, and `warn` names the line and the column of the first of them, with the count. A row with no name and the `gneg` stain is the `cytoBandIdeo` row of an unbanded contig and adds no band. Names keep 64 characters.
 */
export function parseCytobands(text:string,file:string,canon:(n:string)=>string|undefined):{bands:Map<string,Cyto>;warn?:Msg}{
  const by=new Map<string,[number,number,number,string][]>(),bands=new Map<string,Cyto>();let n=0,bad=0,at=0,col=0,ok=0,rows=0,first='';
  text.split('\n').some((l,i)=>{
    if(!l||l[0]==='#')return false;
    const f=l.split('\t'),c=canon(f[0]),s=+f[1],e=+f[2],k=INT.test(f[1])?INT.test(f[2])&&e>=s?0:3:2,t=f[4]==='gpos'?6:Math.max(0,STAINS.indexOf(f[4] as never)),nm=(f[3]||'').slice(0,64);
    rows++;if(c!==undefined)ok++;else if(!first)first=f[0];
    if(c!==undefined&&k){if(!bad++){at=i+1;col=k;}}
    else if(c!==undefined&&(nm||t))(by.get(c)??by.set(c,[]).get(c)!).push([s,e,t,nm]);
    return ++n>=REFS;
  });
  for(const [c,r] of by){r.sort((a,b)=>a[0]-b[0]);bands.set(c,{start:Float64Array.from(r,x=>x[0]),end:Float64Array.from(r,x=>x[1]),stain:Uint8Array.from(r,x=>x[2]),name:r.map(x=>x[3])});}
  if(rows&&!ok)return{bands,warn:cytobandNone(file,first)};
  return bad?{bands,warn:cytobandRow(file,at,col,`start and end must be whole numbers, the end at or above the start; rows skipped: ${bad}`)}:{bands};
}
/** The name of the band under a 0-based position, by binary search on `start`. */
export const cytoAt=(c:Cyto|undefined,pos:number):string|undefined=>{
  if(!c)return undefined;let lo=0,hi=c.start.length;
  while(lo<hi){const m=(lo+hi)>>1;if(c.start[m]<=pos)lo=m+1;else hi=m;}
  return lo&&pos<c.end[lo-1]?c.name[lo-1]:undefined;
};
