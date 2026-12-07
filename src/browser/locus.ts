import type {Assembly} from './assembly';
import type {Locus} from './types';
const num=(s:string)=>{const m=/^(\d+(?:\.\d+)?)([kmg])?$/i.exec(s);return m?Math.round(+m[1]*({k:1e3,m:1e6,g:1e9}[(m[2]||'').toLowerCase() as 'k']||1)):undefined;};
const WIN=100;
/** 1-based inclusive locus clamped to the contig; a single position centers a 100 bp window. */
function clampLocus(contig:string,s:number,e:number,len:number):Locus{
  if(s>e)[s,e]=[e,s];
  s=Math.max(1,s);e=Math.max(1,e);
  if(len>0){e=Math.min(e,len);s=Math.min(s,len);}
  return {contig,start:s,end:e};
}
export function parseLocus(text:string,a:Assembly,names?:(q:string)=>Locus|undefined):Locus|undefined{
  const t=text.trim().replace(/,/g,''),len=(c:string)=>a.contigs.find(x=>x.name===c)?.length??0;
  const whole=a.canonical(t);if(whole!==undefined)return {contig:whole,start:1,end:Math.max(1,len(whole))};
  const i=t.lastIndexOf(':');
  if(i>0){
    const c=a.canonical(t.slice(0,i)),r=t.slice(i+1);
    if(c!==undefined){
      const L=len(c),m=/^([^-.]+\.?\d*[kmg]?)(?:-|\.\.)(.+)$/i.exec(r);
      if(m){const s=num(m[1]),e=num(m[2]);if(s!==undefined&&e!==undefined)return clampLocus(c,s,e,L);}
      else{const p=num(r);if(p!==undefined){let s=Math.max(1,p-50);if(L>0)s=Math.max(1,Math.min(s,L-WIN+1));return clampLocus(c,s,s+WIN-1,L);}}
      return undefined;
    }
  }
  const n=names?.(text.trim());return n?clampLocus(n.contig,n.start,n.end,len(n.contig)):undefined;
}
/** True when `text` has the form of a locus in coordinates: a contig name, or a position or a range after the last colon. With `a`, a contig name of the assembly that holds a colon passes too. */
export function isLocus(text:string,a?:Assembly):boolean{
  const t=text.trim().replace(/,/g,''),i=t.lastIndexOf(':');if(!t)return false;if(i<0||a?.canonical(t)!==undefined)return true;
  const r=t.slice(i+1),m=/^([^-.]+\.?\d*[kmg]?)(?:-|\.\.)(.+)$/i.exec(r);
  return i>0&&(m?num(m[1])!==undefined&&num(m[2])!==undefined:num(r)!==undefined);
}
export const formatLocus=(l:Locus):string=>{const f=(n:number)=>String(n).replace(/\B(?=(\d{3})+$)/g,',');return `${l.contig}:${f(l.start)}-${f(l.end)}`;};
