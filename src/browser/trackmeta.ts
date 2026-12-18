import type {TrackConfig} from './types';
const CAT_MAX=8,NAME_MAX=64,VAL_MAX=200,KEYS_MAX=32;
export interface MetaRow{path?:string[];meta:Record<string,string>}
/** True for a list of 1 to 8 names of 1 to 64 characters each, with a character other than a space and no slash. */
export const okPath=(x:unknown):x is string[]=>Array.isArray(x)&&x.length>=1&&x.length<=CAT_MAX&&x.every(n=>typeof n==='string'&&n.length>=1&&n.length<=NAME_MAX&&n.trim()!==''&&!n.includes('/'));
/** The kept entries of a metadata object, at most 32, and the first dropped one as [sub path, value, what is accepted]. An empty text is dropped without a report. */
export function okMeta(x:unknown):{meta:Record<string,string>;bad?:[sub:string,value:unknown,accepted:string]}{
  if(typeof x!=='object'||x===null||Array.isArray(x))return {meta:{},bad:['',x,'an object of text values']};
  const kept:[string,string][]=[];let bad:[string,unknown,string]|undefined;
  for(const [k,v] of Object.entries(x)){
    if(k.length<1||k.length>NAME_MAX){bad??=['',k,'a key of 1 to 64 characters'];continue;}
    if(v==='')continue;
    if(typeof v!=='string'||v.length>VAL_MAX){bad??=['.'+k,v,'a text of at most 200 characters'];continue;}
    if(kept.length>=KEYS_MAX){bad??=['.'+k,v,'one of the first 32 keys'];continue;}
    kept.push([k,v]);
  }
  return bad?{meta:Object.fromEntries(kept),bad}:{meta:Object.fromEntries(kept)};
}
/** The folder path and metadata of a track: the inline `category` when it passes, else the table row's path; inline `metadata` keys first, then the row's other keys, 32 in all. */
export function mergeMeta(c:TrackConfig,row?:MetaRow):{path:string[];meta:Record<string,string>}{
  const inl=Object.entries(okMeta(c.metadata).meta),seen=new Set(inl.map(e=>e[0])),more=Object.entries(row?.meta??{}).filter(e=>!seen.has(e[0]));
  return {path:okPath(c.category)?c.category:row?.path??[],meta:Object.fromEntries([...inl,...more].slice(0,KEYS_MAX))};
}
