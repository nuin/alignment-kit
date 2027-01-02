import type {ReadBatch} from '../formats/bam';
import type {Input} from '../formats/source';
import type {Contig} from '../formats/types';
import type {VcfRecord} from '../formats/vcf';
import {featureKey} from './data/features';
import type {SourceFail} from './data/types';
import type {TrackConfig,TrackType} from './types';
export {featureKey};
/** A window to load, 0-based half-open and already padded. `contig` is the name the track's file uses. `center` is the position alignment rows sort at (the middle of the window when absent). `share` is the number of regions an alignment track loads side by side: its query stops at 1/`share` of the byte and record budget. The host works in whole bases: it floors `start` and `center` and ceils `end`. */
export interface FetchJob{track:string;contig:string;start:number;end:number;bpPerPx:number;options:TrackConfig;center?:number;share?:number}
/** The kind of index a track's file was read through, from the magic bytes of the index and never from its suffix. */
export type IndexType='CRAI'|'BAI'|'CSI'|'tabix';
/** `bad` lists the sources whose open failed; `i` is the 0-based source index. */
export interface TrackInfo{contigs:string[];lengths?:Contig[];index?:IndexType;bad?:SourceFail[];/** The `#CHROM` sample names of a VCF track. */samples?:string[]}
/** The assembly as the host sees it: `ref` is the ID of the open sequence track that gives reference bases for mismatch and allele colors; `aliases` are the alias table rows, each naming one contig. */
export interface HostAssembly{ref?:string;aliases?:string[][]}
/** Widest alignment window the host reads (ruling R11), whatever `visibilityWindow` says: coverage costs 29 bytes per base. A wider job comes back with `zoom` set and no reads. */
export const READS_MAX=1_000_000;
/** What `detail` looks up: the item's span and its key from `featureKey`, `variantKey` or `readKey`. `contig` is the file's name for the contig the item was drawn on; without it `detail` uses the contig of the track's last delivered fetch. */
export interface DetailItem{start:number;end:number;key:string;contig?:string;/** The `##FORMAT` descriptions of a variant, by key, which the detail of a VCF record carries beside `info`. */format?:Record<string,string>}
/** The window to fetch for the view [start,end), in whole bases (start floored, end ceiled): one view width more on each side, inside [0,length]. With `max`, the padding shrinks so the window stays at most `max` wide; a view wider than `max` gets none. A length of 0 means unknown and leaves the end open. */
export function padWindow(start:number,end:number,length:number,max=Infinity):[number,number]{
  const s=Math.floor(start),z=Math.ceil(end),v=Math.max(0,z-s),w=Math.max(0,Math.min(v,Math.floor((max-v)/2))),e=z+w;return [Math.max(0,s-w),length>0?Math.min(length,e):e];
}
/** True when the view leaves the fetched window, or, for data binned per pixel, when the scale moved by more than 2x either way. Signal data is always binned. Feature and variant data is binned only when the track draws it as density; the caller says so with `have.density`. */
export function needsFetch(have:{start:number;end:number;bpPerPx:number;density?:boolean}|undefined,view:{start:number;end:number;bpPerPx:number},type:TrackType):boolean{
  if(!have||view.start<have.start||view.end>have.end)return true;
  if(type!=='hic'&&type!=='signal'&&!((type==='feature'||type==='variant')&&have.density))return false;
  const r=view.bpPerPx/have.bpPerPx;return !(r<=2&&r>=0.5);
}
/** The buffers of the typed arrays in a result, each once, for the transfer list of postMessage. Arrays of records are not walked, and a view over part of a buffer is copied instead. */
export function transferList(v:unknown):ArrayBuffer[]{
  const s=new Set<ArrayBuffer>();
  const walk=(x:unknown,d:number)=>{
    if(!x||typeof x!=='object'||Array.isArray(x))return;
    if(ArrayBuffer.isView(x)){if(x.byteOffset===0&&x.byteLength===x.buffer.byteLength)s.add(x.buffer as ArrayBuffer);return;}
    if(d<4)for(const y of Object.values(x))walk(y,d+1);
  };
  walk(v,0);return [...s];
}
const dec=new TextDecoder();
/** The ends, strands and name of a BEDPE row, which `pos`, `ref` and `alt` leave out, so 2 rows on the same anchors keep 2 keys; empty for a VCF record. */
export const peKey=(v:VcfRecord):string=>{const a=v.sv?.anchors;return a?`:${a[0].end}${a[0].strand}${a[1].end}${a[1].strand}:${v.id}`:'';};
export const variantKey=(v:VcfRecord):string=>`${v.pos}:${v.ref}:${v.alt.join(',')}${peKey(v)}`;
/** The name of read `i`. */
export const readName=(b:ReadBatch,i:number)=>dec.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1]));
export const readKey=(b:ReadBatch,i:number):string=>`${readName(b,i)}:${b.flag[i]}`;
/** The data file and the `.idx` file of a name index. */
export interface NameSource{data:Input;index:Input}
