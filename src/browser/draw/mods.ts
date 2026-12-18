import type {Colors} from '../colors';
import type {AlignmentData,ModCalls,ModCode} from '../data/types';
import type {LegendKey,Painter,ViewWindow} from '../painter';
/** k: the cutoff in tenths, 1 to 9. code: one shown code, or all 4. */
export interface ModView{k:number;code?:ModCode}
const CODES:ModCode[]=['m','h','a','other'];
/** The view of a track's options: k is `modThreshold` in tenths (5 without it), code is `modCode`, absent without it. */
export const modView=(o:{modThreshold?:number;modCode?:ModCode}):ModView=>{const v:ModView={k:o.modThreshold===undefined?5:Math.round(o.modThreshold*10)};if(o.modCode)v.code=o.modCode;return v;};
export const cutByte=(k:number):number=>Math.ceil(k*256/10);
export const MOD_NAME={m:'5mC',h:'5hmC',a:'6mA',other:'Other codes'} as const;
const memo=new WeakMap<ModCalls,{k:number;code?:ModCode;r:{n:Uint32Array;at:Uint32Array}}>();
/** Walks the bases of read `i`, runs of one position and strand bit; `f` gets the best call of the shown set: its position, strand bit, byte and class. */
function bases(m:ModCalls,i:number,code:ModCode|undefined,f:(pos:number,s:number,p:number,c:number)=>void){
  const only=code?CODES.indexOf(code):-1,e=m.off[i+1];
  for(let x=m.off[i];x<e;){
    const pos=m.pos[x],s=m.k[x]&4;let bp=-1,bc=0;
    for(;x<e&&m.pos[x]===pos&&(m.k[x]&4)===s;x++){const c=m.k[x]&3;if(only>=0&&c!==only)continue;if(m.p[x]>bp||m.p[x]===bp&&c<bc){bp=m.p[x];bc=c;}}
    if(bp>=0)f(pos,s,bp,bc);
  }
}
/** Per column j=pos-d.cov.start of the coverage window: n called bases, at[4*j+class] bases at or above the cutoff. Memoized in a WeakMap keyed by d.mods with its last (k, code). */
export function modCols(d:AlignmentData,m:ModView):{n:Uint32Array;at:Uint32Array}{
  const ms=d.mods!,h=memo.get(ms);if(h&&h.k===m.k&&h.code===m.code)return h.r;
  const W=d.cov.depth.length,n=new Uint32Array(W),at=new Uint32Array(4*W),cb=cutByte(m.k);
  for(let i=0;i<ms.off.length-1;i++)bases(ms,i,m.code,(pos,_s,p,c)=>{const j=pos-d.cov.start;if(j<0||j>=W)return;n[j]++;if(p>=cb)at[4*j+c]++;});
  const r={n,at};memo.set(ms,{k:m.k,code:m.code,r});return r;
}
export function modsText(d:AlignmentData,j:number,m:ModView):string{
  const ms=d.mods;if(!ms)return '';
  if(ms.cut!==undefined&&d.cov.start+j>=ms.cut)return 'calls not read here';
  const {n,at}=modCols(d,m),t=n[j];if(!t)return 'no calls';
  return `${m.code?MOD_NAME[m.code]+': ':''}${at[4*j]+at[4*j+1]+at[4*j+2]+at[4*j+3]} of ${t} called bases at or above ${(m.k/10).toFixed(1)}`;
}
/** Column j by read strand (flag 0x10): [bases at or above, bases under, reads with an aligned base there and no call in S]; cls: the class of each base at or above. */
export function modCount(d:AlignmentData,j:number,m:ModView):{fwd:[number,number,number];rev:[number,number,number];cls:[number,number,number,number]}{
  const ms=d.mods,b=d.batch,pos=d.cov.start+j,cb=cutByte(m.k),fwd:[number,number,number]=[0,0,0],rev:[number,number,number]=[0,0,0],cls:[number,number,number,number]=[0,0,0,0];
  const ks=d.keep,N=ks?ks.length:b.n;
  for(let q=0;q<N;q++){
    const i=ks?ks[q]:q;if(b.start[i]>pos||b.end[i]<=pos||!aligned(b,i,pos))continue;
    const t=b.flag[i]&16?rev:fwd;let any=false;
    if(ms)bases(ms,i,m.code,(p,_s,v,c)=>{if(p!==pos)return;any=true;if(v>=cb){t[0]++;cls[c]++;}else t[1]++;});
    if(!any)t[2]++;
  }
  return {fwd,rev,cls};
}
/** Whether read `i` has an aligned base (CIGAR M, = or X) at the 0-based position `pos`. */
function aligned(b:AlignmentData['batch'],i:number,pos:number):boolean{
  let r=b.start[i];
  for(let c=b.cigarOff[i];c<b.cigarOff[i+1];c++){const v=b.cigar[c],l=v>>>4,op=v&15;
    if(op===0||op===7||op===8){if(pos>=r&&pos<r+l)return true;r+=l;}else if(op===2||op===3)r+=l;
    if(r>pos)return false;}
  return false;
}
export function modsNote(ms:ModCalls[],k:number):string|undefined{
  if(!ms.length)return undefined;
  let tagged=0,bad=0,noML=0;for(const m of ms){tagged+=m.tagged;bad+=m.bad;noML+=m.noML;}
  if(!tagged)return 'No read in view has MM and ML tags.';
  let s=`Cutoff ${(k/10).toFixed(1)} picks colors only. Reads without MM and ML draw plain.`;
  if(bad)s+=bad===1?' 1 read has MM and ML that cannot be read.':` ${bad} reads have MM and ML that cannot be read.`;
  if(noML)s+=noML===1?' 1 read lists calls without ML probabilities and draws plain.':` ${noML} reads list calls without ML probabilities and draw plain.`;
  return s;
}
/** The view of a strip draw: the cutoff and code, the colors, and the legend keys the draw adds. */
export interface ModDraw extends ModView{c:Colors;used:Set<LegendKey>}
const CL=['m','h','a','other'] as const,SY=44,SH=14;
/** The strip at y 44 to 58 and the cut line, which runs to the track height `h`. Per column, from the bottom, one bar per class (m, h, a, other) of 14*at/n px in its color, the rest in `mod.low`; a column with no calls draws nothing, and under 1 px per base a pixel sums its columns. Columns from `cut` draw nothing. */
export function drawStrip(p:Painter,d:AlignmentData,v:ViewWindow,h:number,m:ModDraw):void{
  const ms=d.mods;if(!ms)return;
  const {n,at}=modCols(d,m),cov=d.cov,W=v.width,s=W/(v.end-v.start),N=n.length,e=ms.cut===undefined?N:Math.min(N,Math.max(0,ms.cut-cov.start));
  const i0=Math.max(0,Math.floor(v.start-cov.start)),i1=Math.min(e,Math.ceil(v.end-cov.start));
  const col=(xl:number,w:number,a:number,b:number)=>{
    let t=0;const q=[0,0,0,0];
    for(let j=a;j<b;j++){t+=n[j];for(let k=0;k<4;k++)q[k]+=at[4*j+k];}
    if(!t)return;let y=SY+SH;
    for(let k=0;k<4;k++){const g=SH*q[k]/t;if(g>0){y-=g;p.rect(xl,y,w,g,m.c.mod[CL[k]]);}}
    if(y-SY>1e-9)p.rect(xl,SY,w,y-SY,m.c.mod.low);
  };
  if(s>=1)for(let j=i0;j<i1;j++)col((cov.start+j-v.start)*s,s,j,j+1);
  else for(let k=0;k<Math.ceil(W);k++){const a=Math.max(i0,Math.floor(v.start-cov.start+k/s)),b=Math.min(i1,Math.max(a+1,Math.ceil(v.start-cov.start+(k+1)/s)));if(a<b)col(k,1,a,b);}
  if(ms.cut!==undefined){const X=(ms.cut-v.start)*s;if(X>=0&&X<=W)p.line(X,SY,X,h,m.c.warn,1,[4,3]);}
}
const KEY=['mod-m','mod-h','mod-a','mod-other','mod-low'] as const;
/** The marks of read `row.i` (a batch index) over its row `row.y` and `row.h`. A position with a listed call in the shown set gets one mark, colored by its best call over both strand bits: its class color at or above the cutoff, `mod.low` under. A mark is `s-1` px wide from 3 px per base and `s` from 1; under 1 px a read gives one cell per pixel in the color with the most marks, ties in the order m, h, a, other, low. A read that starts at `cut` or later draws none. */
export function drawMarks(p:Painter,d:AlignmentData,v:ViewWindow,row:{i:number;y:number;h:number},m:ModDraw):void{
  const ms=d.mods,i=row.i;if(!ms||ms.cut!==undefined&&d.batch.start[i]>=ms.cut)return;
  const W=v.width,s=W/(v.end-v.start),cb=cutByte(m.k),only=m.code?CODES.indexOf(m.code):-1,e=ms.off[i+1],tally=[0,0,0,0,0];let cell=-1;
  const put=(x:number,w:number,b:number)=>{p.rect(x,row.y,w,row.h,b<4?m.c.mod[CL[b]]:m.c.mod.low);m.used.add(KEY[b]);};
  const flush=()=>{if(cell<0)return;let b=0;for(let k=1;k<5;k++)if(tally[k]>tally[b])b=k;put(cell,1,b);tally.fill(0);cell=-1;};
  for(let x=ms.off[i];x<e;){
    const pos=ms.pos[x];let bp=-1,bc=0;
    for(;x<e&&ms.pos[x]===pos;x++){if(ms.k[x]&8)continue;const c=ms.k[x]&3;if(only>=0&&c!==only)continue;if(ms.p[x]>bp||ms.p[x]===bp&&c<bc){bp=ms.p[x];bc=c;}}
    const xa=(pos-v.start)*s;if(bp<0||xa+Math.max(s,1)<0||xa>W)continue;
    const b=bp>=cb?bc:4;
    if(s>=1)put(xa,s>=3?s-1:s,b);else{const X=Math.floor(xa);if(X!==cell)flush();cell=X;tally[b]++;}
  }
  flush();
}
