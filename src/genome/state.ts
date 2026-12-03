import {sampleStats} from './cohort';
import type {Cohort} from './types';
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export type SortKey='name'|'mean'|'covered'|'family'|'affected';
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeState{genes:string[]|null;mode:'depth'|'variant';thresholds:number[];sort:SortKey;descending:boolean;filter:string;pinned:string|null;selected:string[];x:number;y:number}
export const defaultState=():GenomeState=>({genes:null,mode:'depth',thresholds:[10,20],sort:'name',descending:false,filter:'',pinned:null,selected:[],x:0,y:0});
/** Descending is the default for keys where the largest value is the interesting end. */
export const defaultDescending=(k:SortKey)=>k==='mean'||k==='covered'||k==='affected';
export const cleanThresholds=(t:number[]):number[]=>[...new Set(t.filter(v=>Number.isFinite(v)&&v>0))].sort((a,b)=>a-b);
const byName=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true})||(a<b?-1:a>b?1:0);
/** Cohort sample indexes in display order: filter by name substring, sort, then the pinned sample first. */
export function order(c:Cohort,st:GenomeState,stats:{mean:Float32Array;covered:Float32Array}):number[]{
  const q=st.filter.trim().toLowerCase(),n=c.samples,sign=st.descending?-1:1;
  const key=(i:number):number|string=>st.sort==='mean'?stats.mean[i]:st.sort==='covered'?stats.covered[i]:st.sort==='family'?c.ped.get(n[i])?.family??'￿':st.sort==='affected'?c.ped.get(n[i])?.affected??-1:n[i];
  const rows=n.map((_,i)=>i).filter(i=>!q||n[i].toLowerCase().includes(q)||n[i]===st.pinned);
  rows.sort((a,b)=>{const x=key(a),y=key(b),d=typeof x==='number'?x-(y as number):byName(String(x),String(y));return d?d*sign:byName(n[a],n[b]);});
  const p=st.pinned===null?-1:rows.findIndex(i=>n[i]===st.pinned);
  if(p>0)rows.unshift(...rows.splice(p,1));
  return rows;
}
const topThreshold=(t:number[])=>t[t.length-1]??1;
export const statsFor=(c:Cohort,t:number[])=>sampleStats(c,topThreshold(t));
