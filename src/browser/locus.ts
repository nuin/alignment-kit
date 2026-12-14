import type {Assembly} from './assembly';
import type {Locus} from './types';
const num=(s:string)=>{const m=/^(\d+(?:\.\d+)?)([kmg])?$/i.exec(s);return m?Math.round(+m[1]*({k:1e3,m:1e6,g:1e9}[(m[2]||'').toLowerCase() as 'k']||1)):undefined;};
const WIN=100;
export const MAXLOC=500;
/** A range after the last colon: `[start, end]` as numbers when both parse, `null` for a range of the wrong shape, `undefined` when `r` is no range. */
const range=(r:string):[number,number]|null|undefined=>{const m=/^([^-.]+\.?\d*[kmg]?)(?:-|\.\.)(.+)$/i.exec(r);if(!m)return undefined;const s=num(m[1]),e=num(m[2]);return s!==undefined&&e!==undefined?[s,e]:null;};
/** 1-based inclusive locus clamped to the contig; a single position centers a 100 bp window. */
function clampLocus(contig:string,s:number,e:number,len:number):Locus{
  if(s>e)[s,e]=[e,s];
  s=Math.max(1,s);e=Math.max(1,e);
  if(len>0){e=Math.min(e,len);s=Math.min(s,len);}
  return {contig,start:s,end:e};
}
export function parseLocus(text:string,a:Assembly,names?:(q:string)=>Locus|undefined):Locus|undefined{
  if(text.length>MAXLOC)return undefined;
  const t=text.trim().replace(/,/g,''),len=(c:string)=>a.contigs.find(x=>x.name===c)?.length??0;
  const whole=a.canonical(t);if(whole!==undefined)return {contig:whole,start:1,end:Math.max(1,len(whole))};
  const i=t.lastIndexOf(':');
  if(i>0){
    const c=a.canonical(t.slice(0,i)),r=t.slice(i+1);
    if(c!==undefined){
      const L=len(c),m=range(r);
      if(m)return clampLocus(c,m[0],m[1],L);
      if(m===undefined){const p=num(r);if(p!==undefined){let s=Math.max(1,p-50);if(L>0)s=Math.max(1,Math.min(s,L-WIN+1));return clampLocus(c,s,s+WIN-1,L);}}
      return undefined;
    }
  }
  const n=names?.(text.trim());return n?clampLocus(n.contig,n.start,n.end,len(n.contig)):undefined;
}
/** True when `text` has the form of a locus in coordinates: a contig name, or a position or a range after the last colon. With `a`, a contig name of the assembly that holds a colon passes too. */
export function isLocus(text:string,a?:Assembly):boolean{
  if(text.length>MAXLOC)return false;
  const t=text.trim().replace(/,/g,''),i=t.lastIndexOf(':');if(!t)return false;if(i<0||a?.canonical(t)!==undefined)return true;
  const r=t.slice(i+1),m=range(r);
  return i>0&&(m===undefined?num(r)!==undefined:m!==null);
}
export const formatLocus=(l:Locus):string=>{const f=(n:number)=>String(n).replace(/\B(?=(\d{3})+$)/g,',');return `${l.contig}:${f(l.start)}-${f(l.end)}`;};
export const MAXTEXT=2400;
/** `[start, end)` of each token of `t`, in one pass: a run without whitespace, or a double-quoted run with its quotes; an unclosed quote runs to the end. */
const spans=(t:string):[number,number][]=>{
  const o:[number,number][]=[],n=t.length,ws=(k:number)=>{const c=t.charCodeAt(k);return c<=32||c===160;};
  for(let i=0;i<n;){
    if(ws(i)){i++;continue;}
    const s=i;
    if(t[i]==='"'){const e=t.indexOf('"',i+1);i=e<0?n:e+1;}else while(i<n&&!ws(i)&&t[i]!=='"')i++;
    o.push([s,i]);
  }
  return o;
};
/** The tokens of a locus text: split on whitespace, a double-quoted run kept whole without its quotes. `undefined` above `MAXTEXT` characters. The caller counts the tokens before any lookup. */
export function tokens(text:string):string[]|undefined{
  if(text.length>MAXTEXT)return undefined;
  return spans(text).map(([s,e])=>text[s]==='"'?text.slice(s+1,e-s>1&&text[e-1]==='"'?e-1:e):text.slice(s,e)).filter(Boolean);
}
/** Start and exclusive end of the token that holds or touches `caret`, quotes included; `[caret, caret]` in whitespace. */
export const tokenAt=(text:string,caret:number):[number,number]=>spans(text).find(([s,e])=>s<=caret&&caret<=e)||[caret,caret];
