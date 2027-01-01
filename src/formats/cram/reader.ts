import {gather,noReads} from '../read-batch';
import type {ReadBatch} from '../bam';
import type {Reader} from '../source';
import type {Contig,QueryOptions} from '../types';
import {block,container,fields,requireField as check} from './blocks';
import {decodeCodec} from './codecs';
import {Cursor} from './cursor';
import {digest} from './digest';
import {decodeRecords} from './records';

type Reference=(name:string,start:number,end:number)=>Promise<string|undefined>;
type Block=ReturnType<typeof block>;
const MB=1<<20,MAX=64*MB,CAP=256*MB,N=1_000_000,decoder=new TextDecoder();

/** Bounded streaming inflate, including CRAI files where the output size isn't known. */
async function gzip(bytes:Uint8Array,cap:number,signal?:AbortSignal,index=false){
  const stream=new ReadableStream<Uint8Array<ArrayBuffer>>({start(c){c.enqueue(bytes.slice());c.close();}});
  const rd=stream.pipeThrough(new DecompressionStream('gzip')).getReader();
  let size=0;
  const parts:Uint8Array[]=[];
  try{
    for(;;){
      signal?.throwIfAborted();
      const {done,value}=await rd.read();
      if(done)break;
      size+=value.length;
      if(size>cap){await rd.cancel();throw new Error('too-large');}
      parts.push(value);
    }
  }catch(e){
    signal?.throwIfAborted();
    if((e as Error).message==='too-large')throw e;
    throw new Error(index?'index':'format');
  }
  const out=new Uint8Array(size);
  let at=0;for(const part of parts){out.set(part,at);at+=part.length;}
  return out;
}
async function unpack(b:Block,signal?:AbortSignal){
  signal?.throwIfAborted();
  check(b.raw<=MAX,'too-large');
  if(!b.raw)return new Uint8Array();
  const unsupported=['','','bzip2','LZMA','','','arithmetic','FQZComp'][b.method];
  if(unsupported)throw Error('codec:'+unsupported);
  if(b.method===8&&b.data[8]===1)throw Error('codec:arithmetic tok3');
  const out=b.method===0?b.data:b.method===1?await gzip(b.data,b.raw,signal):decodeCodec(b.method,b.data,b.raw);
  check(out.length===b.raw);
  return out;
}

/** Container landmarks can extend past the fixed header. Never fetch the entire container for a slice. */
async function header(r:Reader,offset:number,size:number,signal?:AbortSignal){
  let c=new Cursor(await r.read(offset,Math.min(offset+64,size),signal));
  const {n}=fields(c),max=c.pos+n*5+4;
  if(max>c.data.length)c=new Cursor(await r.read(offset,Math.min(offset+max,size),signal));
  else c.pos=0;
  const h=container(c),base=offset+c.pos;
  check(base+h.length<=size);
  return {...h,base};
}
async function metadata(r:Reader,size:number,signal?:AbortSignal){
  const def=await r.read(0,26,signal);
  check(def.length===26&&decoder.decode(def.subarray(0,4))==='CRAM');
  check(def[4]===3&&def[5]<=1,'version');
  const h=await header(r,26,size,signal);
  check(h.length<=MAX&&h.blocks<=N,'too-large');
  const end=h.base+h.length,c=new Cursor(await r.read(h.base,end,signal));
  const first=block(c);
  check(first.type===0&&first.method<=1);
  for(let i=1;i<h.blocks;i++)check(block(c).type===0);
  const sam=new Cursor(await unpack(first,signal)),text=decoder.decode(sam.take(sam.int32()));
  const refs:Contig[]=[],ids=new Map<string,number>(),groups:string[]=[];
  for(const m of text.matchAll(/^@(SQ|RG|HD)\t([^\r\n]*)/gm)){
    const value=(tag:string)=>m[2].split('\t').find(f=>f.startsWith(tag))?.slice(3);
    if(m[1]==='RG')groups.push(value('ID:')??'');
    else if(m[1]==='SQ'){
      const name=value('SN:'),length=Number(value('LN:'));
      check(!!name&&!ids.has(name)&&Number.isInteger(length)&&length>0&&length<=2147483647);
      ids.set(name,refs.length);refs.push({name,length});
    }else check(value('SO:')!=='queryname'&&value('SO:')!=='unsorted','slice');
    check(refs.length+groups.length<=N,'too-large');
  }
  return {end,refs,ids,groups};
}

interface Entry{start:number;end:number;max:number;offset:number;landmark:number;size:number}
async function indexRows(index:Reader,refs:number,first:number,limit:number,signal?:AbortSignal){
  const n=await index.size(signal);
  check(n<=MAX,'too-large');
  const text=decoder.decode(await gzip(await index.read(0,n,signal),MAX,signal,true));
  const byId=new Map<number,Entry[]>();
  let count=0;
  for(const m of text.matchAll(/[^\n]+/g)){
    check(++count<=N,'too-large');
    const line=m[0].replace(/\r$/,'');
    check(line.length<=110&&/^-?\d+(?:\t\d+){5}$/.test(line),'index');
    const f=line.split('\t').map(Number),[id,start,span,offset,landmark,size]=f;
    check(f.every(Number.isSafeInteger)&&id>=-1&&id<refs&&offset>=first&&landmark>0&&size>0&&offset+landmark+size<=limit,'index');
    if(id<0)continue;
    check(start>0&&start<=2147483647&&span>0&&span<=2147483647,'index');
    const entries=byId.get(id)??[];
    entries.push({start:start-1,end:start-1+span,max:0,offset,landmark,size});
    byId.set(id,entries);
  }
  check(count>0,'index');
  for(const entries of byId.values()){
    entries.sort((a,b)=>a.offset-b.offset||a.landmark-b.landmark);
    let last:Entry|undefined,i=0;
    for(const x of entries){
      if(last&&last.offset===x.offset&&last.landmark===x.landmark){
        check(x.start===last.start&&x.end===last.end&&x.size===last.size,'index');continue;
      }
      check(!last||last.start<=x.start,'index');
      x.max=Math.max(last?.max??0,x.end);
      entries[i++]=last=x;
    }
    entries.length=i;
  }
  return byId;
}
function matches(entries:Entry[],start:number,end:number){
  const hits:Entry[]=[];
  let lo=0,hi=entries.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(entries[mid].max<=start)lo=mid+1;else hi=mid;
  }
  for(;lo<entries.length&&entries[lo].start<end;lo++)if(entries[lo].end>start)hits.push(entries[lo]);
  return hits;
}

async function compression(r:Reader,x:Entry,size:number,id:number,signal?:AbortSignal){
  const h=await header(r,x.offset,size,signal);
  check(h.id!==-2,'slice');
  check(h.id===id&&h.marks.length>0&&h.marks[0]>0,'index');
  check(h.marks[0]<=MAX,'too-large');
  const c=new Cursor(await r.read(h.base,h.base+h.marks[0],signal)),b=block(c);
  check(b.type===1&&c.pos===c.data.length);
  return {...h,offset:x.offset,bytes:await unpack(b,signal)};
}

function slice(c:Cursor,h:Awaited<ReturnType<typeof compression>>,x:Entry){
  const b=block(c);
  check(b.type===2&&b.method===0);
  const fields=new Cursor(b.data);
  const id=fields.itf8(),start=fields.itf8(),span=fields.itf8(),count=fields.itf8(),counter=fields.ltf8();
  check(id===h.id&&start-1===x.start&&span===x.end-x.start,'index');
  check(start>=h.start&&start+span<=h.start+h.span&&count>0&&count<=h.count&&counter>=h.counter&&counter+count<=h.counter+h.count);
  const n=fields.itf8(),k=fields.itf8(),ids=new Set<number>();
  check(n>=1&&n<h.blocks&&k===n-1);
  check(k<=65536&&count<=N&&span<=MAX,'too-large');
  for(let i=0;i<k;i++)ids.add(fields.itf8());
  check(fields.itf8()===-1,'slice');
  const md5=fields.take(16);
  check(md5.some(Boolean),'slice');
  const core=block(c),external:Block[]=[];
  check(core.type===5);
  let bytes=core.raw;
  for(let i=0;i<k;i++){
    const v=block(c);check(v.type===4&&ids.delete(v.id));
    external.push(v);bytes+=v.raw;
  }
  check(c.pos===c.data.length);
  check(bytes<=CAP,'too-large');
  return {info:{id,start,span,count,counter},core,external,md5,bytes};
}

async function reference(entry:Entry,contig:Contig,md5:Uint8Array,ref:Reference,signal?:AbortSignal){
  const end=Math.min(contig.length,entry.end),bases=await ref(contig.name,entry.start,end);
  signal?.throwIfAborted();
  check(bases!==undefined,'reference');
  check(bases.length===end-entry.start,'digest');
  const normalized=bases.toUpperCase();
  check(digest(normalized).every((v,i)=>md5[i]===v),'digest');
  return normalized.padEnd(entry.end-entry.start,'N');
}

/** Metadata never needs an assembly. Each read verifies the requested slices against the caller's live reference. */
export async function openCram(data:Reader,index:Reader,signal?:AbortSignal){
  const size=await data.size(signal),{refs,ids,groups,end:first}=await metadata(data,size,signal);
  const entries=await indexRows(index,refs.length,first,size,signal);
  type Cache={first?:{entry:Entry;batch:ReadBatch;cost:number}};
  async function read(name:string,start:number,end:number,o:QueryOptions,ref:Reference,cache?:Cache){
    const {signal,progress}=o;
    signal?.throwIfAborted();
    const id=ids.get(name);
    check(id!==undefined,'contig');
    const bd=o.budget??{bytes:CAP,records:N,truncated:false};
    const truncate=()=>{check(!!o.budget,'too-large');bd.truncated=true;};
    const parts:[ReadBatch,Uint32Array][]=[];
    const hits=end>start?matches(entries.get(id)??[],start,end):[];
    progress?.plan(hits.reduce((sum,x)=>sum+x.size,0));
    let h:Awaited<ReturnType<typeof compression>>|undefined,mark=0;
    for(const x of hits){
      signal?.throwIfAborted();
      // The same leftmost slice can answer up to 16 adjacent downsampling
      // buckets. Its cache belongs to this job only, never to a track or assembly.
      const hit=cache?.first;
      let b:ReadBatch,cost:number;
      if(hit?.entry===x){
        b=hit.batch;cost=hit.cost;progress?.got(x.size);
      }else{
        check(x.size<=CAP,'too-large');
        if(!h||h.offset!==x.offset){h=await compression(data,x,size,id,signal);mark=0;}
        const i=h.marks.indexOf(x.landmark,mark);
        mark=i+1;
        check(i>=0&&x.landmark+x.size===(h.marks[i+1]??h.length),'index');
        const a=h.base+x.landmark,c=new Cursor(await data.read(a,a+x.size,signal));
        progress?.got(c.data.length);
        const s=slice(c,h,x);
        if(s.bytes>bd.bytes){bd.bytes=0;truncate();break;}
        const bases=await reference(x,refs[id],s.md5,ref,signal);
        const core=await unpack(s.core,signal),external=new Map<number,Uint8Array>();
        for(const b of s.external)external.set(b.id,await unpack(b,signal));
        signal?.throwIfAborted();
        b=decodeRecords(h.bytes,core,external,{...s.info,atEnd:x.end>=refs[id].length},bases,groups);
        const decoded=b.seq.length*2+b.names.length+b.tags.length+b.cigar.byteLength+43*b.n;
        cost=Math.max(decoded,s.bytes);
        if(cache&&!cache.first&&cost<=32*MB)cache.first={entry:x,batch:b,cost};
      }
      if(cost>bd.bytes){bd.bytes=0;truncate();break;}
      bd.bytes-=cost;
      const rows:number[]=[];
      for(let j=0;j<b.n;j++)if(b.start[j]<end&&b.end[j]>start){
        if(!bd.records){truncate();break;}
        bd.records--;rows.push(j);
      }
      if(rows.length)parts.push([b,Uint32Array.from(rows)]);
      if(bd.truncated)break;
    }
    // Resolve all mate links before gathering rows, even across window edges.
    if(parts.length===1&&parts[0][0].n===parts[0][1].length)return {...parts[0][0],truncated:bd.truncated};
    const selected=parts.length?gather(parts):noReads();
    selected.truncated=bd.truncated;
    return selected;
  }
  function query(ref:Reference){
    const cache:Cache={};
    return (name:string,start:number,end:number,o:QueryOptions={})=>read(name,start,end,o,ref,cache);
  }
  return {refs,read,query};
}
