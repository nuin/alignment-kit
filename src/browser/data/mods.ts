import type {ReadBatch} from '../../formats/bam';
import {tagArray,tagText} from '../../formats/tags';
import type {ModCalls} from './types';
/** pos: 0-based reference position, -1 for an inserted or soft-clipped base. e: the MM entry index. code: the code as written.
 * p: the ML byte; 0 for a base that a '.' entry skips; -1 when the read has no ML. k: the bits of ModCalls.k. */
export type Emit=(pos:number,e:number,code:string,p:number,k:number)=>void;
const FORM=/([ACGTUN])([-+])([a-zA-Z]+|[0-9]+)([.?]?)((?:,[0-9]+)*);/y,CLS:Record<string,number>={m:0,'27551':0,h:1,'76792':1,a:2,'28871':2},COMP:Record<number,number>={65:84,84:65,67:71,71:67};
const NOB='ML is not a B:C array',LISTED=200;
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
const LI:Record<number,number>={65:0,67:1,71:2,84:3};
const IX:Int32Array[]=[0,1,2,3].map(()=>new Int32Array(256)),WX:Int32Array[]=[0,1,2,3,4].map(()=>new Int32Array(256));
const put=(a:Int32Array,n:number,v:number)=>{if(n>=a.length){const g=new Int32Array(a.length*2);g.set(a);a=g;}a[n]=v;return a;};
const big=<T extends Int32Array|Uint8Array>(a:T,n:number):T=>{if(n<=a.length)return a;const g=new (a.constructor as new(n:number)=>T)(Math.max(n,a.length*2));g.set(a);return g;};
let TP=new Int32Array(256),TV=new Uint8Array(256),TK=new Uint8Array(256),TS=new Uint32Array(256);
/** Emits the base modification calls of read `i` through `f`, in MM order, after the whole read validates (SAMtags 1.7: MM and ML, or the draft names Mm and Ml when MM is absent). Returns undefined without MM and Mm, `[]` for SEQ `*`, a cause text for a bad read, else each entry's head as written with its listed call count.
 * o a window: only calls with start<=pos<end are emitted, counted first; over `limit` it emits nothing and returns the count. o 'listed': the listed calls only, no implicit loop. */
export function readCalls(b:ReadBatch,i:number,f:Emit,o?:{start:number;end:number;limit:number}|'listed'):[entry:string,listed:number][]|string|number|undefined{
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
  const rev=(b.flag[i]&16)!==0,sq=b.seq,at=ar?ar.at:0,w=typeof o==='object'?o:undefined,lo=w?w.start:-2,hi=w?w.end:2147483647;
  seqPos(b,i,n);
  const pos=(j:number)=>SP[rev?n-1-j:j],cn=[0,0,0,0],wn=[0,0,0,0,0];
  for(let j=0;j<n;j++){
    const s=sq[sb+(rev?n-1-j:j)],k=LI[rev?COMP[s]??s:s],p=pos(j);
    if(k!==undefined)IX[k]=put(IX[k],cn[k]++,j);
    if(p>=lo&&p<hi){WX[4]=put(WX[4],wn[4]++,j);if(k!==undefined)WX[k]=put(WX[k],wn[k]++,j);}
  }
  const lists:number[][]=[];let listed=0;
  for(let e=0;e<ents.length;e++){
    const en=ents[e],N=en.base===78,li=LI[en.base],ls=N?undefined:IX[li],len=N?n:cn[li],L:number[]=[];let k=0;
    for(const s of en.nums){
      k+=s;if(k>=len)return `MM entry ${e+1} lists a position past the end of SEQ`;
      L.push(ls?ls[k]:k);k++;
    }
    lists.push(L);listed+=L.length*en.codes.length;
  }
  if(ar&&ar.n!==listed)return `the counts differ: ML ${ar.n}, MM ${listed}`;
  const ret=()=>ents.map((en,e)=>[en.head,lists[e].length*en.codes.length] as [string,number]);
  if(w&&!ar){if(listed)f(-1,0,'',-1,0);return ret();}
  const imp=(en:Ent)=>ar&&o!=='listed'&&en.flag!=='?',wi=(en:Ent)=>en.base===78?4:LI[en.base];
  if(w){let tot=0;
    ents.forEach((en,e)=>{let lw=0;for(const j of lists[e]){const p=pos(j);if(p>=lo&&p<hi)lw++;}
      tot+=(imp(en)?wn[wi(en)]:lw)*en.codes.length;});
    if(tot>w.limit)return tot;}
  let q=0,em=0;
  ents.forEach((en,e)=>{
    const L=lists[e],kb=rev!==en.minus?4:0,cl=en.codes.map(c=>CLS[c]??3);
    for(const j of L){if(o==='listed'&&em>=LISTED)break;const p=pos(j),x=p>=lo&&p<hi;en.codes.forEach((c,y)=>{if(o==='listed'&&em>=LISTED)return;const v=ar?t[at+q++]:-1;if(x){f(p,e,c,v,kb|cl[y]);em++;}});}
    if(imp(en)){const wl=WX[wi(en)],wc=wn[wi(en)];let li=0;
      for(let z=0;z<wc;z++){const j=wl[z];while(li<L.length&&L[li]<j)li++;if(li<L.length&&L[li]===j){li++;continue;}en.codes.forEach((c,y)=>f(pos(j),e,c,0,kb|8|cl[y]));}}
  });
  return ret();
}
/** The calls of the reads `keep` (ascending batch indices) with `start<=pos<end`, at most `cap` of them, whole reads only, counted before any call is stored: the first read that would pass the cap and every later one are left out, and `cut` takes its start. */
export function parseMods(b:ReadBatch,keep:Uint32Array,cap:number,start:number,end:number):ModCalls{
  const cnt=new Uint32Array(b.n),m:ModCalls={off:new Uint32Array(b.n+1),pos:new Int32Array(0),p:new Uint8Array(0),k:new Uint8Array(0),tagged:0,bad:0,noML:0};
  let P=new Int32Array(1024),V=new Uint8Array(1024),K=new Uint8Array(1024),nc=0,tn=0,miss=false;
  const f:Emit=(pos,_e,_c,p,k)=>{if(p<0)miss=true;else if(pos>=start&&pos<end){if(tn===TP.length){TP=big(TP,tn+1);TV=big(TV,tn+1);TK=big(TK,tn+1);}TP[tn]=pos;TV[tn]=p;TK[tn++]=k;}};
  const rank=(k:number)=>(k&4)<<1|(k&8)>>1|k&3;
  for(const i of keep){
    tn=0;miss=false;const r=readCalls(b,i,f,{start,end,limit:cap-nc});if(r===undefined)continue;m.tagged++;
    if(typeof r==='number'){m.cut=b.start[i];break;}
    if(typeof r==='string'){m.bad++;m.why??=r;continue;}
    if(miss){m.noML++;continue;}
    if(TS.length<tn)TS=new Uint32Array(Math.max(tn,TS.length*2));
    const ix=TS.subarray(0,tn);for(let x=0;x<tn;x++)ix[x]=x;
    const lt=(x:number,y:number)=>TP[x]-TP[y]||rank(TK[x])-rank(TK[y])||x-y;let z=1;while(z<tn&&lt(z-1,z)<0)z++;
    if(z<tn)ix.sort(lt);
    P=big(P,nc+tn);V=big(V,nc+tn);K=big(K,nc+tn);
    for(let x=0;x<tn;x++){const y=ix[x];P[nc]=TP[y];V[nc]=TV[y];K[nc++]=TK[y];}cnt[i]=tn;
  }
  if(TP.length>1<<20){TP=new Int32Array(256);TV=new Uint8Array(256);TK=new Uint8Array(256);}if(TS.length>1<<20)TS=new Uint32Array(256);
  for(let i=0;i<b.n;i++)m.off[i+1]=m.off[i]+cnt[i];
  return {...m,pos:P.slice(0,nc),p:V.slice(0,nc),k:K.slice(0,nc)};
}
export interface ReadMods{ent:[entry:string,listed:number][];calls:[pos:number,minus:boolean,code:string,byte:number][];total:number;why?:string}
/** Undefined without MM and Mm; runs no implicit loop. calls: the listed calls in MM order, at most 200; pos -1 inserted or clipped; byte -1 without ML. A bad read gives ent [], calls [], total 0 and why. */
export function readMods(b:ReadBatch,i:number):ReadMods|undefined{
  const calls:ReadMods['calls']=[];let total=0;
  const r=readCalls(b,i,(pos,_e,code,p,k)=>{calls.push([pos,(k&4)!==0,code,p]);},'listed');
  if(r===undefined||typeof r==='number')return undefined;
  if(typeof r==='string')return {ent:[],calls:[],total:0,why:r};
  for(const [,n] of r)total+=n;
  return {ent:r,calls,total};
}
