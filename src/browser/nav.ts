import type {Locus} from './types';
/** The part of a contig in view, 0-based half-open. The ends are fractions of a base while the view moves. */
export interface View{contig:string;start:number;end:number}
/** The closest zoom, in CSS pixels per base. */
export const MAX_PX_PER_BASE=20;
/** `v` moved and narrowed to fit: at least `width`/20 bases wide (20 px per base), at most the contig, and inside [0,`length`]. A `length` of 0 leaves the right side open. */
export function clampView(v:View,length:number,width:number):View{
  const max=length>0?length:Infinity,span=Math.min(max,Math.max(v.end-v.start,width/MAX_PX_PER_BASE,1e-6)),c=(v.start+v.end)/2,s=Math.max(0,Math.min(c-span/2,max-span));
  return {contig:v.contig,start:s,end:s+span};
}
/** `v` moved right by `bases` (left when negative). */
export const pan=(v:View,bases:number,length:number,width:number):View=>{
  const span=v.end-v.start,s=Math.max(0,Math.min(v.start+bases,(length>0?length:Infinity)-span));return clampView({contig:v.contig,start:s,end:s+span},length,width);
};
/** `v` zoomed in by `factor` (out when under 1) around the point `at`, a fraction of the width from the left. The base under that point stays there unless a limit moves it. */
export function zoom(v:View,factor:number,at:number,length:number,width:number):View{
  const span=v.end-v.start,max=length>0?length:Infinity,n=Math.min(max,Math.max(span/factor,width/MAX_PX_PER_BASE)),p=v.start+span*at,s=Math.max(0,Math.min(p-n*at,max-n));
  return {contig:v.contig,start:s,end:s+n};
}
/** The 1-based inclusive locus of a view, in whole bases. */
export const toLocus=(v:View):Locus=>{const s=Math.round(v.start)+1;return {contig:v.contig,start:s,end:Math.max(s,Math.round(v.end))};};
export const fromLocus=(l:Locus):View=>({contig:l.contig,start:l.start-1,end:l.end});
const sig=(n:number)=>String(+n.toPrecision(3));
/** A width in bases: `80 bp`, `24 kb`, `5 Mb`, 3 significant digits. */
export const spanText=(bp:number):string=>bp>=1e6?`${sig(bp/1e6)} Mb`:bp>=1e3?`${sig(bp/1e3)} kb`:`${Math.round(bp)} bp`;
const one=(n:number)=>n.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
/** The scale of the footer: `27.6 bp/px`, or `15.1 px/bp` under 1 base per pixel. */
export const scaleText=(bp:number,px:number):string=>bp>=px?`${one(bp/px)} bp/px`:`${one(px/bp)} px/bp`;
/** A byte count against its total in the unit of the total: `1.4 of 3.1 MiB`. */
export function bytesText(read:number,total:number):string{
  const [d,u]=total>=1073741824?[1073741824,'GiB']:total>=1048576?[1048576,'MiB']:[1024,'KiB'] as const;return `${(read/d).toFixed(1)} of ${(total/d).toFixed(1)} ${u}`;
}
