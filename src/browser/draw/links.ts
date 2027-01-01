import type {Colors} from '../colors';
import {endsOf} from '../data/arcs';
import type {TrackData} from '../data/types';
import type {DrawOpts,Drawn,Painter,ViewWindow} from '../painter';
import {mateLinks,type LinkCol} from './alignment';
import {drawJoins,joins,type Join} from './arcs';
import {variantKey} from './variant';
/** One column of a track for the cross-column pass: its data (absent while loading), its view and its left edge in track px. */
export interface Col{d?:TrackData;v:ViewWindow;left:number}
/** The joins planned for a frame and, per column, the `Ends.key` values that join there. @public */
export interface Plan{js:Join[];cut:number;links:Set<string>[]}
/** The counts of the last frame of a track at 2 or more columns. `joined` maps `<column>:<variantKey>` to the column at the other end of its join; `crossPass` makes it on its first read, since only the live text reads it. The read-link fields stay 0 until read links draw. */
export interface Cross{joins:number;joinsCut:number;joined:Map<string,number>;links:number;linksCut:number;mate:number;split:number}
/** The joins of a frame, planned before the columns draw so that `drawArcs` can skip the keys that join. Undefined below 2 columns or without the arc band. */
export function crossPlan(cs:Col[],o:DrawOpts,active:number):Plan|undefined{
  if(cs.length<2||!o.band)return undefined;
  const {js,cut}=joins(cs.map(x=>({d:x.d?.type==='variant'?x.d:undefined,v:x.v,left:x.left})),o.arcs==='on',active),links=cs.map(()=>new Set<string>());
  for(const j of js)for(const c of j.c)links[c].add(j.key);
  return {js,cut,links};
}
/** Draws the planned joins over the columns on the unshifted painter and counts them. Each column's `q` holds its draw options and `r` what it drew. */
export function crossPass(p:Painter,cs:(Col&{q?:DrawOpts;r?:Drawn})[],h:number,plan:Plan|undefined,c:Colors,active:number,names?:readonly string[]):Cross{
  const lc=cs.some(x=>x.d?.type==='alignment')&&cs.find(x=>x.q)?.q?.mateLinks!==false?cs.map((x):LinkCol|undefined=>x.d?.type==='alignment'&&!x.d.zoom&&x.r?.rg?{d:x.d,v:x.v,left:x.left,rg:x.r.rg}:undefined):undefined,k=lc?mateLinks(p,lc,names,c,active):undefined,lk=k?{links:k.mate+k.split,linksCut:k.cut,mate:k.mate,split:k.split}:{links:0,linksCut:0,mate:0,split:0};
  if(!plan)return {joins:0,joinsCut:0,joined:new Map(),...lk};
  let sel:string|undefined;
  for(const x of cs){const s=x.q?.selected,d=x.d;if(s&&d?.type==='variant'){const r=d.records.find(q=>variantKey(q)===s);if(r){sel=endsOf(r)?.key;break;}}}
  const js=plan.js;let m:Map<string,number>|undefined;drawJoins(p,js,h,sel,c,cs.map(x=>x.r?.hits),cs.map(x=>x.left));
  return {joins:js.length,joinsCut:plan.cut,get joined(){if(!m){m=new Map();for(const j of js){m.set(`${j.c[0]}:${j.k[0]}`,j.c[1]);if(j.k[1]!=='')m.set(`${j.c[1]}:${j.k[1]}`,j.c[0]);}}return m;},...lk};
}
