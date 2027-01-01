import {BrowserTrackError} from '../formats/errors';
import {ALLOWED,fnv8,formatOf,HL_MAX,indexCandidates,okColor,okCut,okContig,okFilter,okGroup,okInsert,okTag,READ_H,SAMPLE_H} from './config';
import {MAXTEXT} from './locus';
import type {LocalFile} from './selector';
import {HEIGHT_MAX,HEIGHT_MIN} from './track-view';
import type {NamesConfig} from './names';
import type {BrowserState,Highlight,ResolvedTrack,TrackConfig,TrackState} from './types';
/** The options of a track that `getState` keeps. */
export const STATE_KEYS=['mode','color','visibilityWindow','summary','style','min','max','hideSecondary','hideSupplementary','minMapq','colorBy','colorTag','groupBy','groupTag','filterTag','sortBy','group','groupKind','groupContig','softClips','quality','mateLinks','pairs','junctions','readHeight','insertMin','insertMax','frames','modThreshold','modCode','layout','scale','arcs','genotypes','sampleHeight'] as const;
/** The hash key of the state, and the longest hash `readHash` decodes. */
const KEY='gb',MAX=65536;
const ENUM:Record<string,readonly string[]>={mode:['expanded','collapsed','density'],summary:['mean','max','min'],style:['bars','line','points'],...ALLOWED};
const FRAMES=[0,3,6],BOOL=['hideSecondary','hideSupplementary','softClips','quality','mateLinks','pairs','genotypes'],NUM=['min','max','minMapq','visibilityWindow'];
const obj=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
/** A state from untrusted input (a link, a page's `state`): only the known keys with the right types stay, a height is clamped to 24 to 1,000 px, and anything else is dropped; `locus` holds at most 2,400 characters, the regions split by spaces; `groupContig` is a contig name of 1 to 200 characters and stays only beside a `group`; an `insertMin` above `insertMax` drops both. Of `highlights`, when it is a list, the first 100 entries with a locus of 1 to 500 characters stay, each without a color that breaks the color rule; whether a locus lies on the assembly is for the browser to check. Undefined when it is not a state of version 1. */
export function cleanState(x:unknown):BrowserState|undefined{
  if(!obj(x)||x.v!==1||typeof x.locus!=='string'||x.locus.length>MAXTEXT||!Array.isArray(x.tracks)||x.tracks.length>1000)return undefined;
  const tracks:TrackState[]=[];
  for(const t of x.tracks){
    if(!obj(t)||typeof t.id!=='string'||!t.id||t.id.length>200||typeof t.visible!=='boolean'||typeof t.height!=='number'||!Number.isFinite(t.height))return undefined;
    const o:TrackState={id:t.id,visible:t.visible,height:Math.max(HEIGHT_MIN,Math.min(HEIGHT_MAX,Math.round(t.height)))};
    for(const k in ENUM)if(typeof t[k]==='string'&&ENUM[k].includes(t[k] as string))o[k]=t[k];
    for(const k of BOOL)if(typeof t[k]==='boolean')o[k]=t[k];
    for(const k of NUM)if(typeof t[k]==='number'&&Number.isFinite(t[k]))o[k]=t[k];
    if(typeof t.readHeight==='number'&&READ_H.includes(t.readHeight))o.readHeight=t.readHeight;
    if(t.sampleHeight==='auto'||(typeof t.sampleHeight==='number'&&SAMPLE_H.includes(t.sampleHeight)))o.sampleHeight=t.sampleHeight;
    if(okCut(t.modThreshold))o.modThreshold=t.modThreshold;
    if(typeof t.frames==='number'&&FRAMES.includes(t.frames))o.frames=t.frames;
    // An insert range is whole numbers of 0 or more, the minimum at most the maximum.
    for(const k of ['insertMin','insertMax'])if(okInsert(t[k]))o[k]=t[k];
    if((o.insertMin as number)>(o.insertMax as number)){delete o.insertMin;delete o.insertMax;}
    // `group` is a 1-based position; a kind without a position says nothing.
    if(okGroup(t.group))o.group=t.group;else delete o.groupKind;
    // The tag keys: a tag is 2 characters, a filter parses, and a tag grouping takes the place of the other groupings.
    for(const k of ['colorTag','groupTag'])if(okTag(t[k]))o[k]=t[k];
    if(okFilter(t.filterTag))o.filterTag=t.filterTag;
    if(o.groupBy==='tag'){delete o.group;delete o.groupKind;delete o.sortBy;}else delete o.groupTag;
    // The contig of an allele grouping says nothing without the position.
    if(o.group!==undefined&&okContig(t.groupContig))o.groupContig=t.groupContig;
    if(okColor(t.color))o.color=t.color;
    tracks.push(o);
  }
  const hl:Highlight[]=[];
  if(Array.isArray(x.highlights))for(const q of x.highlights){
    if(hl.length>=HL_MAX)break;
    if(obj(q)&&typeof q.locus==='string'&&q.locus&&q.locus.length<=500)hl.push({locus:q.locus,...(okColor(q.color)?{color:q.color}:{})});
  }
  return {v:1,locus:x.locus,tracks,...(Array.isArray(x.highlights)?{highlights:hl}:{})};
}
const b64=(s:string)=>{let b='';for(const c of new TextEncoder().encode(s))b+=String.fromCharCode(c);return btoa(b).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const unb64=(s:string)=>{const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(b,c=>c.charCodeAt(0)));};
/** The decoded text of a state as the share panel shows it: one track per line, then the highlights on one line when the state has the key, an empty list included. It parses to the same value as `s`. */
export const stateText=(s:BrowserState):string=>'{"v":1,"locus":'+JSON.stringify(s.locus)+',"tracks":[\n'+s.tracks.map(t=>' '+JSON.stringify(t)).join(',\n')+']'+(s.highlights?',\n"highlights":'+JSON.stringify(s.highlights):'')+'}';
/** `hash` with its `gb` key set to `s` as base64url JSON, as `#` and the keys. The other keys stay as they are. The state holds track IDs and the loci and colors of highlights, never a URL or a file name. */
export function writeHash(s:BrowserState,hash:string):string{
  const rest=hash.replace(/^#/,'').split('&').filter(p=>p&&p.split('=')[0]!==KEY);
  return '#'+[...rest,`${KEY}=${b64(JSON.stringify(s))}`].join('&');
}
/** The state in the `gb` key of `hash`, cleaned, or undefined when there is none or it is not a state. */
export function readHash(hash:string):BrowserState|undefined{
  if(hash.length>MAX)return undefined;
  const p=hash.replace(/^#/,'').split('&').find(q=>q.startsWith(KEY+'='));if(!p)return undefined;
  try{return cleanState(JSON.parse(unb64(p.slice(KEY.length+1))));}catch{return undefined;}
}
/** The tracks of a start-up list in the order of `s`, tracks it does not list after them in their own order. Each placed track takes the visibility, height and options of its entry; an ID that no track has is ignored. */
export function applyState<T extends {t:ResolvedTrack|BrowserTrackError}>(list:T[],s:BrowserState):T[]{
  const id=(x:T)=>x.t instanceof BrowserTrackError?x.t.trackId:x.t.id,at=new Map<string,number>();
  s.tracks.forEach((e,i)=>{if(!at.has(e.id))at.set(e.id,i);});
  for(const x of list){
    const e=s.tracks[at.get(id(x)!)??-1];if(!e||x.t instanceof BrowserTrackError)continue;
    const o:Record<string,unknown>={...x.t.options,visible:e.visible,height:e.height};
    for(const k of STATE_KEYS){if(e[k]===undefined)delete o[k];else o[k]=e[k];}
    x.t={...x.t,options:o as TrackConfig};
  }
  return list.map((x,i)=>[at.get(id(x)!)??Infinity,i,x] as const).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2]);
}
/** A track config for a session file: a `File` becomes `local: <name>`, and index files are left out because only the page can reopen them. */
export function portable(c:TrackConfig):TrackConfig{
  const o:Record<string,unknown>={...c};
  if(c.file){delete o.file;o.local=c.file.name;}
  for(const k of ['index','gzi'] as const)if(typeof c[k]==='object')delete o[k];
  if(Array.isArray(c.sources))o.sources=c.sources.map(s=>{if(!s||typeof s!=='object')return s;const {file,...r}=s;if(file)r.local=file.name;if(typeof r.index==='object')delete r.index;return r;});
  return o as TrackConfig;
}
/** A track of a restored session that has only a file name, or sources with file names: the row that waits for `Choose file`. */
export function localOf(c:TrackConfig):LocalFile{
  const ls=Array.isArray(c.sources)?c.sources.flatMap(s=>s&&typeof s==='object'&&s.local!==undefined?[s.local]:[]):undefined;
  if(ls?.length)return {id:c.id??fnv8('local:'+ls.join('\0')),name:c.name??ls[0],files:ls.slice(0,3).join(', ')+(ls.length>3?` and ${ls.length-3} more`:''),config:c};
  const {local,...config}=c,name=local!,f=formatOf(name),idx=f?indexCandidates(name,f)[0]:undefined;
  return {local,id:c.id??fnv8('local:'+name),name:c.name??name,files:idx?`${name} with ${idx}`:`${name}, no index needed`,config};
}
/** `names` for a session file: a URL stays, with its index URL when one was given; a `File` becomes `local: <name>`. */
export function portableNames(n:NamesConfig):NamesConfig{
  if(typeof n==='string')return n;
  return n.file?{local:n.file.name}:n.local!==undefined?{local:n.local}:{url:n.url,...(typeof n.index==='string'?{index:n.index}:{})};
}
/** The row of a session's local names file, which waits for `Choose file`. Its ID is `names`. */
export const localNames=(name:string):LocalFile=>({id:'names',name,files:`${name} with ${name}.idx`,names:true});
