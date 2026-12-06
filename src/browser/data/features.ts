import type {BedRecord} from '../../formats/bed';
import type {Feature} from '../../formats/gff';
/** Above this many items a window draws as density. */
export const DENSITY_ABOVE=5000;
/** The row cache and detail key: `Feature.id`, or contig, start, end and name of a BED record. */
export const featureKey=(f:Feature|BedRecord):string=>'id' in f?f.id:`${f.contig}:${f.start}:${f.end}:${f.name??''}`;
/** One row per feature. Expanded mode reads rows from `cache` and adds the new ones, first fit in start order, so a feature keeps its row while panning; a cached row that is taken in this window is assigned again. A repeated key gets `#1`, `#2` in start order. Collapsed mode gives row 0 and leaves the cache alone. So does a list of more than 5,000 features, which `chooseMode` draws as density: first fit is quadratic in the features of a row. */
export function layoutFeatures(list:Feature[]|BedRecord[],cache:Map<string,number>,mode:'expanded'|'collapsed'):Int32Array{
  const f:(Feature|BedRecord)[]=list,n=f.length,row=new Int32Array(n);if(mode==='collapsed'||n>DENSITY_ABOVE)return row;
  const occ:number[][]=[],end=(i:number)=>Math.max(f[i].end,f[i].start+1),seen=new Map<string,number>(),later:[number,string][]=[];
  const free=(r:number,i:number)=>{const o=occ[r],s=f[i].start,e=end(i);if(o)for(let j=0;j<o.length;j+=2)if(s<o[j+1]&&o[j]<e)return false;return true;};
  const put=(i:number,r:number)=>{(occ[r]??=[]).push(f[i].start,end(i));row[i]=r;};
  for(const i of f.map((_,j)=>j).sort((a,b)=>f[a].start-f[b].start||a-b)){
    let k=featureKey(f[i]);const c=seen.get(k)??0;seen.set(k,c+1);if(c)k+='#'+c;
    const r=cache.get(k);if(r!==undefined&&free(r,i))put(i,r);else later.push([i,k]);
  }
  for(const[i,k]of later){let r=0;while(!free(r,i))r++;put(i,r);cache.set(k,r);}
  return row;
}
/** Count of the items [starts[i],ends[i]) that overlap each of `bins` equal bins of [start,end). An empty item counts as one base. An item that ends on a bin boundary does not count in the next bin. */
export function density(starts:Int32Array,ends:Int32Array,start:number,end:number,bins:number):Float32Array{
  const n=Math.max(0,Math.floor(bins)),o=new Float32Array(n),w=end-start;if(!n||!(w>0))return o;
  const d=new Int32Array(n+1);
  for(let i=0;i<starts.length;i++){
    const s=Math.max(starts[i],start),e=Math.min(Math.max(ends[i],starts[i]+1),end);if(e<=s)continue;
    const a=Math.min(n-1,Math.floor((s-start)*n/w));d[a]++;d[Math.max(a,Math.min(n-1,Math.ceil((e-start)*n/w)-1))+1]--;
  }
  for(let i=0,c=0;i<n;i++)o[i]=c+=d[i];
  return o;
}
/** Density above 5,000 items, or when expanded rows pass the rows that fit; else the asked mode (expanded when it is not collapsed). */
export function chooseMode(count:number,rows:number,fitRows:number,mode:string):'expanded'|'collapsed'|'density'{
  return mode==='density'||count>DENSITY_ABOVE||(mode!=='collapsed'&&rows>fitRows)?'density':mode==='collapsed'?'collapsed':'expanded';
}
