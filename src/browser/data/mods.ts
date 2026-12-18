import type {ReadBatch} from '../../formats/bam';
import {tagArray,tagText} from '../../formats/tags';
import type {ModCalls} from './types';
/** pos: 0-based reference position, -1 for an inserted or soft-clipped base. e: the MM entry index. code: the code as written.
 * p: the ML byte; 0 for a base that a '.' entry skips; -1 when the read has no ML. k: the bits of ModCalls.k. */
export type Emit=(pos:number,e:number,code:string,p:number,k:number)=>void;
const FORM=/([ACGTUN])([-+])([a-zA-Z]+|[0-9]+)([.?]?)((?:,[0-9]+)*);/y,CLS:Record<string,number>={m:0,'27551':0,h:1,'76792':1,a:2,'28871':2},COMP:Record<number,number>={65:84,84:65,67:71,71:67};
const NOB='ML is not a B:C array';
let SP=new Int32Array(256);
/** SP[q]: the reference position of SEQ index q, -1 for an inserted or soft-clipped base. */
function seqPos(b:ReadBatch,i:number,n:number){
  if(SP.length<n)SP=new Int32Array(Math.max(n,SP.length*2));
  let q=0,r=b.start[i];
  for(let c=b.cigarOff[i];c<b.cigarOff[i+1];c++){const v=b.cigar[c],l=v>>>4,op=v&15;
    if(op===0||op===7||op===8){for(let t=0;t<l&&q<n;t++)SP[q++]=r+t;r+=l;}
    else if(op===1||op===4){for(let t=0;t<l&&q<n;t++)SP[q++]=-1;}
    else if(op===2||op===3)r+=l;}
  while(q<n)SP[q++]=-1;
}
interface Ent{base:number;minus:boolean;codes:string[];flag:string;nums:number[];head:string}
/** Emits the base modification calls of read `i` through `f`, in MM order, after the whole read validates (SAMtags 1.7: MM and ML, or the draft names Mm and Ml when MM is absent). Returns undefined without MM and Mm, `[]` for SEQ `*`, a cause text for a bad read, else each entry's head as written with its listed call count. */
export function readCalls(b:ReadBatch,i:number,f:Emit):[entry:string,listed:number][]|string|undefined{
  const t=b.tags,from=b.tagOff[i],to=b.tagOff[i+1];
  let mm=tagText(t,from,to,'MM'),ml='ML';
  if(mm===undefined){mm=tagText(t,from,to,'Mm');ml='Ml';}
  if(mm===undefined)return undefined;
  const sb=b.seqOff[i],n=b.seqOff[i+1]-sb;if(!n)return [];
  const mn=tagText(t,from,to,'MN');if(mn!==undefined&&+mn!==n)return `MN is ${mn} and SEQ holds ${n} bases`;
  const ents:Ent[]=[];
  for(let p=0;p<mm.length;){
    FORM.lastIndex=p;const m=FORM.exec(mm);if(!m)return `MM does not follow the SAMtags form at character ${p+1}`;
    ents.push({base:m[1]==='U'?84:m[1].charCodeAt(0),minus:m[2]==='-',codes:/^\d/.test(m[3])?[m[3]]:m[3].split(''),flag:m[4],nums:m[5]?m[5].slice(1).split(',').map(Number):[],head:m[1]+m[2]+m[3]+m[4]});
    p=FORM.lastIndex;
  }
  const ar=tagArray(t,from,to,ml);
  if(ar?ar.type!=='C':tagText(t,from,to,ml)!==undefined)return NOB;
  const rev=(b.flag[i]&16)!==0,sq=b.seq,at=ar?ar.at:0,ob=(j:number)=>{const s=sq[sb+(rev?n-1-j:j)];return rev?COMP[s]??s:s;};
  const lists:number[][]=[];let listed=0;
  for(let e=0;e<ents.length;e++){
    const en=ents[e],N=en.base===78,L:number[]=[],mt=(j:number)=>N||ob(j)===en.base;let j=0;
    for(const s of en.nums){
      let skip=s;for(;j<n;j++)if(mt(j)){if(!skip)break;skip--;}
      if(j>=n)return `MM entry ${e+1} lists a position past the end of SEQ`;
      L.push(j++);
    }
    lists.push(L);listed+=L.length*en.codes.length;
  }
  if(ar&&ar.n!==listed)return `the counts differ: ML ${ar.n}, MM ${listed}`;
  seqPos(b,i,n);
  const pos=(j:number)=>SP[rev?n-1-j:j];let o=0;
  ents.forEach((en,e)=>{
    const L=lists[e],kb=rev!==en.minus?4:0,cl=en.codes.map(c=>CLS[c]??3);
    for(const j of L)en.codes.forEach((c,x)=>f(pos(j),e,c,ar?t[at+o++]:-1,kb|cl[x]));
    if(ar&&en.flag!=='?'){const N=en.base===78;let li=0;
      for(let j=0;j<n;j++){if(li<L.length&&L[li]===j){li++;continue;}if(N||ob(j)===en.base)en.codes.forEach((c,x)=>f(pos(j),e,c,0,kb|8|cl[x]));}}
  });
  return ents.map((en,e)=>[en.head,lists[e].length*en.codes.length]);
}
/** The calls of the reads `keep` (ascending batch indices) with `start<=pos<end`, at most `cap` of them, whole reads only: the first read that would pass the cap and every later one are left out, and `cut` takes its start. */
export function parseMods(b:ReadBatch,keep:Uint32Array,cap:number,start:number,end:number):ModCalls{
  const cnt=new Uint32Array(b.n),P:number[]=[],V:number[]=[],K:number[]=[],m:ModCalls={off:new Uint32Array(b.n+1),pos:new Int32Array(0),p:new Uint8Array(0),k:new Uint8Array(0),tagged:0,bad:0,noML:0};
  let tp:number[]=[],tv:number[]=[],tk:number[]=[],miss=false;
  const f:Emit=(pos,_e,_c,p,k)=>{if(p<0)miss=true;else if(pos>=start&&pos<end){tp.push(pos);tv.push(p);tk.push(k);}};
  const rank=(k:number)=>(k&4)<<1|(k&8)>>1|k&3;
  for(const i of keep){
    tp=[];tv=[];tk=[];miss=false;const r=readCalls(b,i,f);if(r===undefined)continue;m.tagged++;
    if(typeof r==='string'){m.bad++;m.why??=r;continue;}
    if(miss){m.noML++;continue;}
    if(P.length+tp.length>cap){m.cut=b.start[i];break;}
    const ix=tp.map((_,x)=>x).sort((x,y)=>tp[x]-tp[y]||rank(tk[x])-rank(tk[y])||x-y);
    for(const x of ix){P.push(tp[x]);V.push(tv[x]);K.push(tk[x]);}cnt[i]=ix.length;
  }
  for(let i=0;i<b.n;i++)m.off[i+1]=m.off[i]+cnt[i];
  return {...m,pos:Int32Array.from(P),p:Uint8Array.from(V),k:Uint8Array.from(K)};
}
export interface ReadMods{ent:[entry:string,listed:number][];calls:[pos:number,minus:boolean,code:string,byte:number][];total:number;why?:string}
/** Undefined without MM and Mm. calls: the listed calls in MM order, at most 200; pos -1 inserted or clipped; byte -1 without ML. A bad read gives ent [], calls [], total 0 and why. */
export function readMods(b:ReadBatch,i:number):ReadMods|undefined{
  const calls:ReadMods['calls']=[];let total=0;
  const r=readCalls(b,i,(pos,_e,code,p,k)=>{if(k&8)return;total++;if(calls.length<200)calls.push([pos,(k&4)!==0,code,p]);});
  if(r===undefined)return undefined;
  return typeof r==='string'?{ent:[],calls:[],total:0,why:r}:{ent:r,calls,total};
}
