import {normContig} from '../formats/tabix-file';
import {endsOf} from './data/arcs';
import type {TrackData} from './data/types';
import {variantKey as drawKey} from './draw/variant';
import {num} from './dom';
import {featureKey,readKey,readName,variantKey,type DetailItem} from './host-util';
/** One feature, variant or read of a track as the keyboard and the detail panel see it. `key` is the key the painter draws the selection outline for; `di` is what the worker needs to read the item again. `start` and `end` are 0-based half-open. */
export interface Item{key:string;name:string;kind:string;start:number;end:number;row:number;di:DetailItem;mate?:string;single?:true}
/** The items of `d` that overlap [`from`,`to`), ordered by start, then row. `file` is the contig name the track's file uses. Density data and sequences have none. */
export function itemsOf(d:TrackData|undefined,from:number,to:number,file?:string):Item[]{
  const out:Item[]=[],inn=(s:number,e:number)=>e>from&&s<to;
  if(d?.type==='feature'){
    d.features.forEach((f,i)=>{
      if(!inn(f.start,f.end))return;const key=featureKey(f),id='id' in f;
      out.push({key,name:(id?f.name||f.id:f.name)||`${f.contig}:${f.start+1}-${f.end}`,kind:id?f.type:'feature',start:f.start,end:f.end,row:d.rows[i]??0,di:{start:f.start,end:f.end,key,contig:file}});
    });
  }else if(d?.type==='variant'){
    for(const r of d.records){
      if(!inn(r.start,Math.max(r.end,r.start+1))){const e=endsOf(r),n=normContig(r.contig);if(![e?.a,e?.b].some(x=>x&&normContig(x.contig)===n&&x.at>=from&&x.at<=to))continue;}
      out.push({key:drawKey(r),...r.mate&&{mate:`${r.mate.contig}:${num(r.mate.pos)}`},...r.sv?.single&&{single:true as const},name:r.id&&r.id!=='.'?r.id:`${r.ref} to ${r.alt.join(',')||'.'}`,kind:r.cls,start:r.start,end:r.end,row:0,di:{start:r.start,end:r.end,key:variantKey(r),contig:file}});
    }
  }else if(d?.type==='alignment'){
    const b=d.batch,L=d.layout;
    for(let k=0;k<L.idx.length;k++){
      const i=L.idx[k];if(L.row[k]<0||!inn(b.start[i],b.end[i]))continue;
      out.push({key:String(i),name:readName(b,i),kind:'read',start:b.start[i],end:b.end[i],row:L.row[k],di:{start:b.start[i],end:b.end[i],key:readKey(b,i),contig:file}});
    }
  }
  return out.sort((a,b)=>a.start-b.start||a.row-b.row);
}
/** The index in `list` of the item nearest the point `at`: 0 where `at` lies inside it, the first of equals. */
export function nearest(list:Item[],at:number):number{
  let best=0,bd=Infinity;list.forEach((x,i)=>{const d=at<x.start?x.start-at:at>x.end?at-x.end:0;if(d<bd){bd=d;best=i;}});return best;
}
