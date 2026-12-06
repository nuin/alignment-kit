import type {SignalBins} from './bbi';
import {parseBedFields,type BedRecord} from './bed';
const data=(l:string)=>{l=l.replace(/\r$/,'');return l&&l[0]!=='#'&&!l.startsWith('track')&&!l.startsWith('browser')?l:undefined;};
/** bedGraph lines of one contig (`contig start end value`, tab or space separated) as raw bins sorted by start; malformed lines are skipped. mean, min and max are separate buffers, so a worker can transfer all three. */
export function parseBedGraph(lines:string[]):SignalBins{
  const r:[number,number,number][]=[];
  for(const l of lines){const t=data(l);if(!t)continue;const f=t.trim().split(/[\t ]+/),s=+f[1],e=+f[2],v=+f[3];if(f.length>=4&&Number.isFinite(s)&&Number.isFinite(e)&&Number.isFinite(v)&&e>s)r.push([s,e,v]);}
  r.sort((x,y)=>x[0]===y[0]?x[1]-y[1]:x[0]-y[0]);
  const m=Float32Array.from(r,x=>x[2]);
  return {start:Int32Array.from(r,x=>x[0]),end:Int32Array.from(r,x=>x[1]),mean:m,min:m.slice(),max:m.slice(),zoom:-1};
}
/** BED3 to BED12 lines as records sorted by start; track, browser and comment lines and malformed lines are skipped. */
export function bedRecords(lines:string[]):BedRecord[]{
  const r:BedRecord[]=[];
  for(const l of lines){const t=data(l);if(!t)continue;const f=t.includes('\t')?t.split('\t'):t.trim().split(/\s+/);if(f.length<3||!(+f[1]>=0)||!(+f[2]>=0)||f[1]===''||f[2]==='')continue;r.push(parseBedFields(f));}
  return r.sort((a,b)=>a.start-b.start||a.end-b.end);
}
