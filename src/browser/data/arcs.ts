import {normContig} from '../../genome/contigs';
import type {Anchor,Mate,VcfRecord} from '../../formats/vcf';
/** The normalized contig name, for `joins-index.ts`, which takes it here so the files that import `src/genome/` stay as CLAUDE.md counts them. */
export {normContig};
/** @public */
export type ArcClass='del'|'dup'|'inv'|'bnd';
/** One end of an arc: a 0-based boundary between 2 bases on a contig of the file. @public */
export interface End{contig:string;at:number}
/** What an arc joins. `b` is missing for a single breakend, whose `open` side points its stub. `key` is equal for both lines of a breakend pair and for each view of a BEDPE row. @public */
export interface Ends{c:ArcClass;a:End;b?:End;open?:'left'|'right';key:string}
/** The rows of a variant track of height h: the band from y 0 to `band`, the 22 px marks strip with glyphs centered at `mark`, and the area from `free` down. Without a band: band 0, mark h/2, free h. @public */
export interface VariantRows{band:number;mark:number;free:number}
export const ARC_MAX=500,BAND_MAX=40,STRIP=22,BAND_H_MIN=34;
const BY:Record<string,ArcClass>={DEL:'del',DUP:'dup',INV:'inv'};
const foot=(a:Anchor)=>{const e=Math.max(a.end,a.start+1);return a.strand==='+'?e:a.strand==='-'?a.start:Math.floor((a.start+e)/2);};
const mk=(c:ArcClass,a:End,b?:End,open?:'left'|'right'):Ends=>({c,a,...(b?{b}:{}),...(open?{open}:{}),key:[c,...(b?[a,b].map(x=>`${normContig(x.contig)}:${x.at}`).sort():[`${normContig(a.contig)}:${a.at}`,open])].join('|')});
/** The ends an arc joins, or nothing for a record with one end and no `single`. A BEDPE row joins its 2 anchor feet, a breakend with a mate joins its own foot and the mate's, a DEL, DUP or INV with a span joins its 2 boundaries. */
export function endsOf(r:VcfRecord):Ends|undefined{
  const s=r.sv,m=r.mate,an=s?.anchors;
  if(an){const i=an[0].contig===r.contig&&an[0].start===r.start?0:1;return mk('bnd',{contig:an[i].contig,at:foot(an[i])},{contig:an[1-i].contig,at:foot(an[1-i])});}
  if(m)return mk('bnd',{contig:r.contig,at:m.lead?r.pos:r.pos-1},{contig:m.contig,at:Math.max(0,m.right===false?m.pos:m.pos-1)});
  if(s?.single)return mk('bnd',{contig:r.contig,at:s.single==='right'?r.pos:r.pos-1},undefined,s.single);
  const c=BY[s?.type?.split(':',1)[0]??''];
  return c&&r.end-r.start-1>1?mk(c,{contig:r.contig,at:r.start+1},{contig:r.contig,at:r.end}):undefined;
}
const MATE_HALF=500,MATE_PAD=100;
/** The window of the far end: `end` is the far `End`, `contig` its file contig, `from` and `to` the 1-based inclusive window. @public */
export interface MateWin{end:End;contig:string;from:number;to:number}
/** True when the end lies in the view: equal `normContig` and `v.start<=e.at<=v.end`, the arc test of `drawArcs`. */
export const seen=(e:End,v:{contig:string;start:number;end:number}):boolean=>normContig(e.contig)===normContig(v.contig)&&v.start<=e.at&&e.at<=v.end;
/** The far end of a record and its window, centered on the mate POS of a breakend, on the midpoint of the other BEDPE anchor, else on POS or END of a DEL, DUP or INV (the one not in view `v`, END when both or neither). Undefined without a far end. */
export function mateOf(r:VcfRecord,v:{contig:string;start:number;end:number}):MateWin|undefined{
  const e=endsOf(r);if(!e?.b)return;
  const s=r.sv,an=s?.anchors;let end=e.b,at:number,u:[number,number];
  if(an){const o=an[an[0].contig===r.contig&&an[0].start===r.start?1:0],h=Math.ceil((o.end-o.start)/2);at=Math.floor((o.start+o.end)/2);u=[h,h];}
  else if(r.mate){at=r.mate.pos;u=s?.ci??[0,0];}
  else{const a=seen(e.b,v)&&!seen(e.a,v);if(a)end=e.a;at=end.at;u=(a?s?.ci:s?.ce)??[0,0];}
  at=Math.max(1,at);const half=Math.max(MATE_HALF,Math.max(Math.abs(u[0]),Math.abs(u[1]))+MATE_PAD);
  return {end,contig:end.contig,from:Math.max(1,at-half+1),to:at+half};
}
/** `+ -` for this side and the mate side, `.` for an unset side: this is `+` when `lead`, the mate `-` when `right`. Undefined when both are unset. */
export function strands(m:Mate):string|undefined{
  if(m.lead===undefined&&m.right===undefined)return undefined;
  return `${m.lead===undefined?'.':m.lead?'+':'-'} ${m.right===undefined?'.':m.right?'-':'+'}`;
}
/** The join of the bracket form, with `mate` the mate locus text. Undefined unless `lead` and `right` are both set. */
export function joinText(m:Mate,mate:string):string|undefined{
  const {lead,right}=m;if(lead===undefined||right===undefined)return undefined;
  return `${lead?'after':'before'} this base: ${mate} and the bases to its ${right?'right':'left'}${lead===right?'':', reverse complemented'}`;
}
export function variantRows(h:number,on:boolean,gt?:boolean):VariantRows{
  if(gt){const band=on?BAND_MAX:0;return {band,mark:band+11,free:band+STRIP};}
  if(!on||h<BAND_H_MIN)return {band:0,mark:h/2,free:h};
  const band=Math.min(BAND_MAX,h-STRIP);return {band,mark:band+11,free:band+STRIP};
}
