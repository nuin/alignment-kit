/** The row pitch, row height and shown rows of `rows` rows in `avail` px. Auto: 10 px rows on a 12 px pitch when they fit, else the pitch `floor(avail/rows)` down to 2 (rows of pitch - 1 px, 2 px at pitch 2, at most 10), else 1 px rows on a 1 px pitch. A fixed 10, 4 or 1 keeps its pitch 12, 5 or 1. `hidden` counts the rows past the track. */
export function rowFit(rows:number,avail:number,mode:'auto'|10|4|1='auto'):{px:number;pitch:number;fit:number;hidden:number}{
  const a=Math.max(0,Math.floor(avail)),f=mode===10?12:mode===4?5:mode===1?1:rows*12<=a?12:Math.min(11,Math.floor(a/rows)),pitch=f<2?1:f,fit=Math.min(rows,Math.floor(a/pitch));
  return {px:pitch>=11?10:pitch>=3?pitch-1:pitch,pitch,fit,hidden:rows-fit};
}
