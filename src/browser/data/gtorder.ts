/** The sample rows of a genotype track: the listed sample indexes in row order, the first visible row, the row height in px and the cursor's listed row. @public */
export interface GtView{order:Int32Array;first:number;rh:number;cursor?:number}
const RANK=[5,4,2,0,1,3];
/** The row height, the rows that fit under `free` px and the first row clamped to `0 .. listed - rows`, 0 when no row fits. Auto picks 8, 4 or 1 px by what fits. */
export function gtRows(h:number,free:number,listed:number,sh:'auto'|8|4|1|undefined,first:number):{rh:number;rows:number;first:number}{
  const area=Math.max(0,h-free),rh=sh===8||sh===4||sh===1?sh:listed*8<=area?8:listed*4<=area?4:1,rows=Math.min(listed,Math.floor(area/rh));
  return {rh,rows,first:rows?Math.min(Math.max(0,first),listed-rows):0};
}
/** The listed sample indexes in row order: names holding the first 100 characters of `filter` (case ignored), sorted by file order, numeric name or call class of `calls`; ties keep file order. */
export function gtOrder(names:readonly string[],sort:'file'|'name'|'call',filter?:string,calls?:Uint8Array):Int32Array{
  const f=filter?.slice(0,100).toLowerCase(),a:number[]=[];
  for(let i=0;i<names.length;i++)if(!f||names[i].toLowerCase().includes(f))a.push(i);
  if(sort==='name'){const c=new Intl.Collator(undefined,{numeric:true});a.sort((x,y)=>c.compare(names[x],names[y])||x-y);}
  else if(sort==='call'&&calls){const r=(i:number)=>RANK[calls[i]&7]??5;a.sort((x,y)=>r(x)-r(y)||x-y);}
  return Int32Array.from(a);
}
/** The thumb of the row scrollbar in an `area` px strip: its height, at least 4 px, and its top for the first row `first` of `listed` rows with `rows` shown. */
export function gtThumb(area:number,rows:number,listed:number,first:number):{h:number;top:number}{
  const th=Math.min(area,Math.max(4,area*rows/listed));return {h:th,top:listed>rows?(area-th)*first/(listed-rows):0};
}
/** The first row for a pointer at `y` px in the scrollbar strip, with the thumb centered on it: in proportion to the thumb position. */
export function gtRowAt(y:number,area:number,rows:number,listed:number):number{
  const th=gtThumb(area,rows,listed,0).h,p=area>th?Math.min(1,Math.max(0,(y-th/2)/(area-th))):0;return Math.round(p*Math.max(0,listed-rows));
}
