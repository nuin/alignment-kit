export type Flat=Float32Array|Float64Array|Int32Array|Uint32Array|Uint16Array|Uint8Array;
/**
 * n rows of equal length in one buffer, row k at [k*len,(k+1)*len).
 * Contract for 3d and 3e: rows cross the worker boundary as this one buffer, so `transferList` moves it whole. Read a row with `rowOf`, which returns a view; never copy rows out. Rows of unequal length throw a `RangeError`.
 */
export function pack<T extends Flat>(rows:T[],make:(n:number)=>T):T{
  const len=rows.length?rows[0].length:0;
  for(const r of rows)if(r.length!==len)throw new RangeError('pack: rows differ in length');
  const a=make(rows.length*len);
  rows.forEach((r,k)=>a.set(r as never,k*len));return a;
}
/** Row k of a packed array of `rows` rows, as a view. No copy. */
export function rowOf<T extends Flat>(a:T,rows:number,k:number):T{const w=a.length/rows;return a.subarray(k*w,(k+1)*w) as T;}
