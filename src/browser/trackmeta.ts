import {err,metaLine,metaRead,type Msg} from './msg';
import type {TrackConfig} from './types';
const CAT_MAX=8,NAME_MAX=64,VAL_MAX=200,KEYS_MAX=32,ROWS_MAX=10000;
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
/** The rows of a trackMeta table by track id, and one warning per kind of problem. Column 1 is the id; the first `category` column (any case) holds the path; the other columns are metadata keys. Throws when no header line exists. */
export function parseTrackMeta(text:string,file:string):{rows:Map<string,MetaRow>;warn:Msg[]}{
  const ls=text.replace(/^\uFEFF/,'').split(/\r?\n/),hi=ls.findIndex(l=>l.trim()!==''&&!l.startsWith('##'));
  if(hi<0)throw err('format',metaRead(file,'the file has no header line'));
  if(ls[hi].split('\t').length<2)throw err('format',metaRead(file,`the header has 1 column; separate columns with tabs`));
  const kinds=new Map<string,{line:number;cause:string;n:number;unit:string}>(),bad=(k:string,line:number,cause:string,unit='lines')=>{const e=kinds.get(k);if(e)e.n++;else kinds.set(k,{line,cause,n:1,unit});};
  const head=ls[hi].replace(/^#/,'').split('\t').map(c=>c.trim()),rows=new Map<string,MetaRow>(),firstAt=new Map<string,number>(),keys:(string|undefined)[]=[],seen=new Map<string,number>();
  let cat=-1,nk=0;
  for(let c=1;c<head.length;c++){
    const h=head[c],n=c+1;
    if(cat<0&&h.toLowerCase()==='category'){cat=c;continue;}
    if(h==='')bad('h',hi+1,`column ${n} has no name, so it is skipped`,'columns');
    else if(h.length>NAME_MAX)bad('h',hi+1,`column ${n} has a name over 64 characters, so it is skipped`,'columns');
    else if(seen.has(h))bad('h',hi+1,`column ${n} repeats the name of column ${seen.get(h)}, so it is skipped`,'columns');
    else if(nk>=KEYS_MAX)bad('h',hi+1,`column ${n} has 32 metadata columns before it, so it is skipped`,'columns');
    else{seen.set(h,n);keys[c]=h;nk++;}
  }
  let nd=0;
  for(let i=hi+1;i<ls.length;i++){
    const l=ls[i],ln=i+1;if(l.trim()===''||l[0]==='#')continue;
    if(++nd>ROWS_MAX){bad('rows',ln,'the file has more than 10,000 rows, so the rows from here on are skipped');break;}
    const cells=l.split('\t').map(c=>c.trim()),id=cells[0];
    if(!id){bad('id',ln,'the row has no track id in column 1, so it is skipped');continue;}
    const at=firstAt.get(id);if(at!==undefined){bad('dup',ln,`the id ${id} repeats line ${at}, so the row is skipped`);continue;}
    firstAt.set(id,ln);
    if(cells.length>head.length)bad('extra',ln,`the row has ${cells.length} cells and the header ${head.length}, so the extra cells are skipped`);
    const row:MetaRow={meta:{}},ent:[string,string][]=[];
    for(let c=1;c<head.length&&c<cells.length;c++){
      const v=cells[c];if(v==='')continue;
      if(c===cat){const p=v.split('/').map(n=>n.trim()).filter(Boolean);if(okPath(p))row.path=p;else bad('cat',ln,'the category cell is not 1 to 8 names of 1 to 64 characters, so the cell is skipped');}
      else if(keys[c]!==undefined){if(v.length>VAL_MAX)bad('val',ln,`the ${keys[c]} value has ${v.length} characters, more than 200, so the cell is skipped`);else ent.push([keys[c]!,v]);}
    }
    row.meta=Object.fromEntries(ent);rows.set(id,row);
  }
  return {rows,warn:[...kinds.values()].map(e=>metaLine(file,e.line,e.n>1?`${e.cause}; ${e.n-1} more ${e.unit}`:e.cause))};
}
