import type {AlignmentData,ModCalls,ModCode} from '../data/types';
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
