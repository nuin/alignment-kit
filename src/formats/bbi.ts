import {run} from '../genome/bgzf';
import {abortError,BrowserTrackError,FIX} from './errors';
import {TREE_DEPTH,TREE_NODES,QUERY_BYTES,type Budget} from './limits';
import {once} from './once';
import {take} from './quota';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig} from './types';
export interface SignalBins{start:Int32Array;end:Int32Array;mean:Float32Array;min:Float32Array;max:Float32Array;zoom:number}
interface Zoom{level:number;indexOff:number}
interface Head{le:boolean;size:number;ctOff:number;dataOff:number;indexOff:number;fields:number;defined:number;asOff:number;buf:number;zooms:Zoom[];chroms:Map<string,{id:number;length:number}>;byId:Map<number,Contig>}
export const BW_MAGIC=0x888FFC26,BB_MAGIC=0x8789F2EB;
const CT_MAGIC=0x78CA8C91,R_MAGIC=0x2468ACE0,dec=new TextDecoder();
export const bad=(why:string)=>new BrowserTrackError('format',`Not a valid bigWig or bigBed file: ${why}.`,FIX.format);
const u64=(d:DataView,p:number,le:boolean)=>le?d.getUint32(p,true)+d.getUint32(p+4,true)*4294967296:d.getUint32(p,false)*4294967296+d.getUint32(p+4,false);
const dv=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.length);
const inflateZ=async(b:Uint8Array,cap:number)=>{try{return await run('deflate',b,cap);}catch{throw bad(`a zlib block is corrupt or inflates past ${cap} bytes`);}};
/** Shared bigWig and bigBed reader core: header, zoom headers, chromosome B+ tree, R-tree search and block inflation. Byte order comes from the magic. */
export class Bbi{
  protected r:Reader;private blocks:BlockCache;readonly head:(sig?:AbortSignal)=>Promise<Head>;
  constructor(input:Input,private magic:number,o:OpenOptions={}){this.r=open(input,o);this.blocks=o.blocks??new BlockCache();this.head=once(()=>this.load());}
  private async rd(a:number,b:number,sig?:AbortSignal){if(sig?.aborted)throw abortError();return this.r.read(a,b,sig);}
  /** Header, zoom headers and chromosome tree; runs once per file without a signal (see `once`). */
  private async load():Promise<Head>{
    const size=await this.r.size(),b=await this.rd(0,64);
    if(b.length<64)throw bad('shorter than the header');
    const v=dv(b),m=v.getUint32(0,true),sw=((m&255)<<24|(m>>>8&255)<<16|(m>>>16&255)<<8|m>>>24)>>>0;
    const le=m===this.magic;if(!le&&sw!==this.magic)throw bad('bad magic number');
    const nz=v.getUint16(6,le),ctOff=u64(v,8,le),dataOff=u64(v,16,le),indexOff=u64(v,24,le),fields=v.getUint16(32,le),defined=v.getUint16(34,le),asOff=u64(v,36,le),buf=v.getUint32(52,le);
    if(ctOff>=size||dataOff>=size||indexOff>=size||64+nz*24>size)throw bad('header offsets point past the end of the file');
    if(buf>QUERY_BYTES)throw bad(`block buffer size ${buf} is too large`);
    const zooms:Zoom[]=[];
    if(nz){const zb=await this.rd(64,64+nz*24);if(zb.length<nz*24)throw bad('zoom headers cut short');const zv=dv(zb);
      for(let i=0;i<nz;i++){const indexOff=u64(zv,i*24+16,le);if(indexOff>=size)throw bad('zoom index offset past the end of the file');zooms.push({level:zv.getUint32(i*24,le),indexOff});}}
    zooms.sort((a,b)=>a.level-b.level);
    const h:Head={le,size,ctOff,dataOff,indexOff,fields,defined,asOff,buf,zooms,chroms:new Map(),byId:new Map()};
    await this.chromTree(h);return h;
  }
  private async chromTree(h:Head){
    const t=await this.rd(h.ctOff,h.ctOff+32);if(t.length<32)throw bad('chromosome tree cut short');
    const v=dv(t);if(v.getUint32(0,h.le)!==CT_MAGIC)throw bad('bad chromosome tree magic');
    const key=v.getUint32(8,h.le),val=v.getUint32(12,h.le),n=u64(v,16,h.le);
    if(val!==8||key===0||key>4096)throw bad('unsupported chromosome tree item size');
    if(n>h.size)throw bad(`${n} chromosomes do not fit in ${h.size} bytes`);
    let nodes=0;
    const walk=async(off:number,depth:number):Promise<void>=>{
      if(depth>TREE_DEPTH||++nodes>TREE_NODES)throw bad('chromosome tree is too deep or too large');
      if(off<0||off+4>h.size)throw bad('chromosome tree node past the end of the file');
      const hd=await this.rd(off,off+4);if(hd.length<4)throw bad('chromosome tree node cut short');
      const leaf=hd[0]===1,c=dv(hd).getUint16(2,h.le),isz=key+8;if(off+4+c*isz>h.size)throw bad('chromosome tree node past the end of the file');const body=await this.rd(off+4,off+4+c*isz);
      if(body.length<c*isz)throw bad('chromosome tree node cut short');
      const bv=dv(body),kids:number[]=[];
      for(let i=0;i<c;i++){
        const p=i*isz;
        if(leaf){let e=p;while(e<p+key&&body[e])e++;const name=dec.decode(body.subarray(p,e)),id=bv.getUint32(p+key,h.le),length=bv.getUint32(p+key+4,h.le);if(id>=n)throw bad(`chromosome id ${id} is not below the chromosome count ${n}`);h.chroms.set(name,{id,length});h.byId.set(id,{name,length});}
        else{const k=u64(bv,p+key,h.le);if(k===off)throw bad('chromosome tree points at itself');kids.push(k);}
      }
      for(const k of kids)await walk(k,depth+1);
    };
    await walk(h.ctOff+32,0);
  }
  /** The chromosomes in id order with their lengths. */
  async contigs(sig?:AbortSignal):Promise<Contig[]>{return [...(await this.head(sig)).byId].sort((a,b)=>a[0]-b[0]).map(([,c])=>({...c}));}
  async chrom(name:string,sig?:AbortSignal){
    const h=await this.head(sig),c=h.chroms.get(name);
    if(!c)throw new BrowserTrackError('contig',`The file has no contig named ${name}.`,FIX.contig([...h.chroms.keys()]));
    return c;
  }
  /** Offsets and sizes of the data blocks whose R-tree boxes overlap [start,end) on chromosome id `cid`. */
  async search(indexOff:number,cid:number,start:number,end:number,sig?:AbortSignal):Promise<{off:number;size:number}[]>{
    const h=await this.head(sig),hd=await this.rd(indexOff,indexOff+48,sig);
    if(hd.length<48||dv(hd).getUint32(0,h.le)!==R_MAGIC)throw bad('bad R-tree magic');
    const out:{off:number;size:number}[]=[];let nodes=0;
    const walk=async(off:number,depth:number):Promise<void>=>{
      if(depth>TREE_DEPTH||++nodes>TREE_NODES)throw bad('R-tree is deeper than 64 levels or has too many nodes');
      if(off<0||off+4>h.size)throw bad('R-tree node past the end of the file');
      const nh=await this.rd(off,off+4,sig);if(nh.length<4)throw bad('R-tree node cut short');
      const leaf=nh[0]===1,c=dv(nh).getUint16(2,h.le),isz=leaf?32:24;if(off+4+c*isz>h.size)throw bad('R-tree node past the end of the file');const body=await this.rd(off+4,off+4+c*isz,sig);
      if(body.length<c*isz)throw bad('R-tree node cut short');
      const v=dv(body),kids:number[]=[];
      for(let i=0;i<c;i++){
        const p=i*isz,sc=v.getUint32(p,h.le),sb=v.getUint32(p+4,h.le),ec=v.getUint32(p+8,h.le),eb=v.getUint32(p+12,h.le);
        if(!((sc<cid||(sc===cid&&sb<end))&&(ec>cid||(ec===cid&&eb>start))))continue;
        const x=u64(v,p+16,h.le);
        if(leaf)out.push({off:x,size:u64(v,p+24,h.le)});
        else{if(x===off)throw bad('R-tree node points at itself');kids.push(x);}
      }
      await Promise.all(kids.map(k=>walk(k,depth+1)));
    };
    await walk(indexOff+48,0);
    return out.sort((a,b)=>a.off-b.off);
  }
  /** One data block, inflated when the file uses compression, cached by offset and charged to the query budget (see `quota`); undefined when a caller's budget ran out. */
  async block(off:number,size:number,bud:Budget,sig?:AbortSignal):Promise<Uint8Array|undefined>{
    const h=await this.head(sig);if(off+size>h.size)throw bad('data block past the end of the file');
    const k=`${this.r.key}:${off}`;let d=this.blocks.get(k);
    if(!d){const raw=await this.rd(off,off+size,sig);if(raw.length<size)throw bad('data block cut short');d=h.buf>0?await inflateZ(raw,h.buf):raw;this.blocks.set(k,d);}
    return take(bud,d.length)<d.length?undefined:d;
  }
  async autoSql(sig?:AbortSignal):Promise<string|undefined>{
    const h=await this.head(sig);if(!h.asOff||h.asOff>=h.size)return undefined;
    const b=await this.rd(h.asOff,Math.min(h.size,h.asOff+(1<<20)),sig),e=b.indexOf(0);
    return dec.decode(e<0?b:b.subarray(0,e));
  }
}
export const emptyBins=(zoom:number):SignalBins=>({start:new Int32Array(0),end:new Int32Array(0),mean:new Float32Array(0),min:new Float32Array(0),max:new Float32Array(0),zoom});
