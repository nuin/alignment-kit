// Aiden Lab HiCFormatV8.md and HiCFormatV9.md. Only observed, same-contig BP matrices.
import {run} from '../genome/bgzf';
import type {Budget} from './limits';
import type {Reader} from './source';

const MiB=1048576,MAX_BINS=1024;
const fail=(why='data'):never=>{throw new Error(why);};
const check=(ok:boolean,why?:string)=>{if(!ok)fail(why);};
const more=new Error('short read');
const decoder=new TextDecoder();
class Cursor{
  p=0;
  view:DataView;
  constructor(readonly bytes:Uint8Array){this.view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);}
  take(n:number){const p=this.p;this.p+=n;if(this.p>this.bytes.length)throw more;return p;}
  u8(){return this.view.getUint8(this.take(1));}
  i16(){return this.view.getInt16(this.take(2),true);}
  i32(){return this.view.getInt32(this.take(4),true);}
  f32(){return this.view.getFloat32(this.take(4),true);}
  offset(){const n=Number(this.view.getBigInt64(this.take(8),true));check(Number.isSafeInteger(n)&&n>=0);return n;}
  count(max=1_000_000){const n=this.i32();check(n>=0);check(n<=max,'too-large');return n;}
  str(){const end=this.bytes.indexOf(0,this.p);if(end<0)throw more;const s=decoder.decode(this.bytes.subarray(this.p,end));this.p=end+1;return s;}
}
// Files can have long attribute lists or many contig pairs. Grow only as
// needed and stop before the expected-value and normalization sections.
async function prefix<T>(rd:Reader,start:number,size:number,parse:(c:Cursor)=>T):Promise<T>{
  for(let length=65536;length<=8*MiB;length*=2){
    const end=Math.min(size,start+length);
    const bytes=await rd.read(start,end);
    try{return parse(new Cursor(bytes));}catch(e){if(e!==more)throw e;if(end===size)fail();}
  }
  return fail('too-large');
}
function header(c:Cursor){
  check(c.str()==='HIC');
  const v=c.i32();check(v===8||v===9,'version');
  const footer=c.offset();c.str();
  if(v===9)c.take(16);
  for(let i=c.count();i--;){c.str();c.str();}
  const ids=new Map<string,number>(),lengths=[];
  for(let i=0,n=c.count(100000);i<n;i++){
    const name=c.str(),length=v===9?c.offset():c.i32();
    if(/^all$/i.test(name))continue;
    check(!!name&&length>0&&!ids.has(name));
    ids.set(name,i);lengths.push({name,length});
  }
  check(lengths.length>0);
  return {v,footer,ids,lengths};
}
interface Entry{at:number;bytes:number}
function entry(c:Cursor,size:number){
  const at=c.offset(),bytes=c.i32();
  check(bytes>0&&at<=size-bytes);
  return {at,bytes};
}
function index(c:Cursor,v:number,size:number){
  const length=v===9?c.offset():c.count(2147483647),start=c.p;
  const result=new Map<number,Entry>();
  for(let i=c.count();i--;){
    const key=c.str(),e=entry(c,size),id=Number(key.split('_',1)[0]);
    if(key===id+'_'+id)result.set(id,e);
  }
  check(c.p-start<=length);
  return result;
}
function matrix(c:Cursor,id:number,bp:number,span:number){
  check(c.i32()===id&&c.i32()===id);
  let best:{bin:number;side:number;columns:number;at:number;count:number}|undefined;
  for(let i=c.count(4096);i--;){
    const unit=c.str();c.take(20);
    const bin=c.i32(),side=c.i32(),columns=c.i32(),count=c.count(),at=c.take(count*16);
    if(unit!=='BP')continue;
    check(bin>0&&side>0&&columns>0);
    if(!best||best.bin<bp&&bin>best.bin||bin>=bp&&bin<best.bin)best={bin,side,columns,at,count};
  }
  if(!best)return fail('resolution');
  check(Math.ceil(span/best.bin)<=MAX_BINS,'too-large');
  return best;
}
function decode(c:Cursor,v:number,budget:Budget,put:(x:number,y:number,n:number)=>void){
  const expected=c.count(16*MiB),x0=c.i32(),y0=c.i32();
  check(x0>=0&&y0>=0);
  check(expected<=budget.records,'too-large');budget.records-=expected;
  const flag=()=>{const n=c.u8();check(n<=1);return !!n;};
  const float=flag(),wideX=v===9&&flag(),wideY=v===9&&flag(),kind=c.u8();
  const pos=(wide:boolean)=>{const n=wide?c.i32():c.i16();check(n>=0);return n;};
  let seen=0;
  const emit=(x:number,y:number)=>{
    const value=float?c.f32():c.i16();
    if(kind===2&&(float?Number.isNaN(value):value===-32768))return;
    seen++;
    check(Number.isFinite(value)&&value>=0&&seen<=expected);
    put(x0+x,y0+y,value);
  };
  if(kind===1){
    for(let rows=pos(wideY);rows--;){
      const y=pos(wideY);
      for(let n=pos(wideX);n--;)emit(pos(wideX),y);
    }
  }else if(kind===2){
    const n=c.count(16*MiB),width=c.i16();check(width>0);
    for(let j=0;j<n;j++)emit(j%width,Math.floor(j/width));
  }else fail();
  check(seen===expected&&c.p===c.bytes.length);
}
export const emptyMap=()=>({first:0,n:0,bin:0,max:0,values:new Float32Array()});
export async function openHic(rd:Reader){
  const size=await rd.size(),{v,footer,ids,lengths}=await prefix(rd,0,size,header);
  check(footer<size);
  const entries=await prefix(rd,footer,size,c=>index(c,v,size));
  async function query(name:string,start:number,end:number,bpPerPx:number,budget:Budget,signal?:AbortSignal){
    signal?.throwIfAborted();
    const id=ids.get(name),e=id===undefined?undefined:entries.get(id);
    if(id===undefined||!e||start>=end)return emptyMap();
    const read=async(x:Entry)=>{
      check(x.bytes<=32*MiB&&x.bytes<=budget.bytes,'too-large');budget.bytes-=x.bytes;
      return rd.read(x.at,x.at+x.bytes,signal);
    };
    const c=new Cursor(await read(e)),span=end-start;
    const {bin,side,columns,at,count}=matrix(c,id,Math.max(bpPerPx*2,span/(MAX_BINS-1)),span);
    const first=Math.floor(start/bin),last=Math.ceil(end/bin)-1,n=last-first+1;
    check(n<=MAX_BINS,'too-large');
    const values=new Float32Array(n*n);
    let max=0;
    const put=(x:number,y:number,value:number)=>{
      if(x<first||y<first||x>last||y>last)return;
      const i=x-first,j=y-first;
      values[i*n+j]=values[j*n+i]=value;
      max=Math.max(max,value);
    };
    // v9 groups bins by midpoint along the diagonal and log distance from it.
    const lo=Math.floor(first/side),hi=Math.floor(last/side);
    const depth=Math.floor(Math.log2(1+(last-first)/(Math.SQRT2*side)));
    c.p=at;
    let blocks=0,previous=-1;
    for(let i=0;i<count;i++){
      const block=c.count(2147483647),x=block%columns,y=Math.floor(block/columns);
      check(block>previous);previous=block;
      if(x<lo||x>hi||(v===9?y>depth:y<lo||y>hi)){c.take(12);continue;}
      check(++blocks<=4096,'too-large');
      const raw=await read(entry(c,size));
      const bytes=await run('deflate',raw,Math.min(32*MiB,budget.bytes)).catch(e=>{
        if((e as Error).message.includes('inflates past'))fail('too-large');
        throw e;
      });
      signal?.throwIfAborted();budget.bytes-=bytes.length;
      decode(new Cursor(bytes),v,budget,put);
    }
    return {bin,first,n,max,values};
  }
  return {lengths,query};
}
