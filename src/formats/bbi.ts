import {abortError,BrowserTrackError,FIX} from './errors';
import {take,TREE_DEPTH,TREE_NODES,QUERY_BYTES,type Budget} from './limits';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig,QueryOptions} from './types';
export interface SignalBins{start:Int32Array;end:Int32Array;mean:Float32Array;min:Float32Array;max:Float32Array;zoom:number}
interface Zoom{level:number;indexOff:number}
interface Head{le:boolean;size:number;ctOff:number;dataOff:number;indexOff:number;fields:number;defined:number;asOff:number;buf:number;zooms:Zoom[];chroms:Map<string,{id:number;length:number}>;byId:Contig[]}
export const BW_MAGIC=0x888FFC26,BB_MAGIC=0x8789F2EB;
const CT_MAGIC=0x78CA8C91,R_MAGIC=0x2468ACE0,dec=new TextDecoder();
export const bad=(why:string)=>new BrowserTrackError('format',`Not a valid bigWig or bigBed file: ${why}.`,FIX.format);
const u64=(d:DataView,p:number,le:boolean)=>le?d.getUint32(p,true)+d.getUint32(p+4,true)*4294967296:d.getUint32(p,false)*4294967296+d.getUint32(p+4,false);
const dv=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.length);
async function inflateZ(b:Uint8Array,cap:number):Promise<Uint8Array>{
  try{
    const rd=new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),ch:Uint8Array[]=[];let n=0;
    for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap){await rd.cancel();throw bad(`a block inflates past ${cap} bytes`);}ch.push(value);}
    const out=new Uint8Array(n);let p=0;for(const c of ch){out.set(c,p);p+=c.length;}return out;
  }catch(e){if(e instanceof BrowserTrackError)throw e;throw bad(`corrupt zlib block (${(e as Error).message})`);}
}
/** Shared bigWig and bigBed reader core: header, zoom headers, chromosome B+ tree, R-tree search and block inflation. Byte order comes from the magic. */
export class Bbi{
  protected r:Reader;private blocks:BlockCache;private h?:Promise<Head>;
  constructor(input:Input,private magic:number,o:OpenOptions={}){this.r=open(input,o);this.blocks=o.blocks??new BlockCache();}
  private async rd(a:number,b:number,sig?:AbortSignal){if(sig?.aborted)throw abortError();return this.r.read(a,b,sig);}
  head(sig?:AbortSignal):Promise<Head>{
    if(sig?.aborted)return Promise.reject(abortError());
    const p=this.h??=this.load();p.catch(e=>{if(this.h===p&&!(e instanceof BrowserTrackError&&e.code==='format'))this.h=undefined;});
    if(!sig)return p;
    return new Promise((ok,no)=>{const f=()=>no(abortError());sig.addEventListener('abort',f,{once:true});p.then(ok,no).finally(()=>sig.removeEventListener('abort',f));});
  }
  private async load(sig?:AbortSignal):Promise<Head>{
    const size=await this.r.size(sig),b=await this.rd(0,64,sig);
    if(b.length<64)throw bad('shorter than the header');
    const v=dv(b),m=v.getUint32(0,true),sw=((m&255)<<24|(m>>>8&255)<<16|(m>>>16&255)<<8|m>>>24)>>>0;
    const le=m===this.magic;if(!le&&sw!==this.magic)throw bad('bad magic number');
    const nz=v.getUint16(6,le),ctOff=u64(v,8,le),dataOff=u64(v,16,le),indexOff=u64(v,24,le),fields=v.getUint16(32,le),defined=v.getUint16(34,le),asOff=u64(v,36,le),buf=v.getUint32(52,le);
    if(ctOff>=size||dataOff>=size||indexOff>=size||64+nz*24>size)throw bad('header offsets point past the end of the file');
    if(buf>QUERY_BYTES)throw bad(`block buffer size ${buf} is too large`);
    const zooms:Zoom[]=[];
    if(nz){const zb=await this.rd(64,64+nz*24,sig);if(zb.length<nz*24)throw bad('zoom headers cut short');const zv=dv(zb);
      for(let i=0;i<nz;i++){const indexOff=u64(zv,i*24+16,le);if(indexOff>=size)throw bad('zoom index offset past the end of the file');zooms.push({level:zv.getUint32(i*24,le),indexOff});}}
    zooms.sort((a,b)=>a.level-b.level);
    const h:Head={le,size,ctOff,dataOff,indexOff,fields,defined,asOff,buf,zooms,chroms:new Map(),byId:[]};
    await this.chromTree(h,sig);return h;
  }
  private async chromTree(h:Head,sig?:AbortSignal){
    const t=await this.rd(h.ctOff,h.ctOff+32,sig);if(t.length<32)throw bad('chromosome tree cut short');
    const v=dv(t);if(v.getUint32(0,h.le)!==CT_MAGIC)throw bad('bad chromosome tree magic');
    const key=v.getUint32(8,h.le),val=v.getUint32(12,h.le),n=u64(v,16,h.le);
    if(val!==8||key===0||key>4096)throw bad('unsupported chromosome tree item size');
    if(n>h.size)throw bad(`${n} chromosomes do not fit in ${h.size} bytes`);
    let nodes=0;
    const walk=async(off:number,depth:number):Promise<void>=>{
      if(depth>TREE_DEPTH||++nodes>TREE_NODES)throw bad('chromosome tree is too deep or too large');
      if(off<0||off+4>h.size)throw bad('chromosome tree node past the end of the file');
      const hd=await this.rd(off,off+4,sig);if(hd.length<4)throw bad('chromosome tree node cut short');
      const leaf=hd[0]===1,c=dv(hd).getUint16(2,h.le),isz=key+8;if(off+4+c*isz>h.size)throw bad('chromosome tree node past the end of the file');const body=await this.rd(off+4,off+4+c*isz,sig);
      if(body.length<c*isz)throw bad('chromosome tree node cut short');
      const bv=dv(body),kids:number[]=[];
      for(let i=0;i<c;i++){
        const p=i*isz;
        if(leaf){let e=p;while(e<p+key&&body[e])e++;const name=dec.decode(body.subarray(p,e)),id=bv.getUint32(p+key,h.le),length=bv.getUint32(p+key+4,h.le);h.chroms.set(name,{id,length});h.byId[id]={name,length};}
        else{const k=u64(bv,p+key,h.le);if(k===off)throw bad('chromosome tree points at itself');kids.push(k);}
      }
      for(const k of kids)await walk(k,depth+1);
    };
    await walk(h.ctOff+32,0);
  }
  async contigs():Promise<Contig[]>{const h=await this.head();return h.byId.filter(Boolean).map(c=>({...c}));}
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
  /** One data block, inflated when the file uses compression, cached by offset and charged to the query budget; returns undefined when the budget ran out. */
  async block(off:number,size:number,bud?:Budget,sig?:AbortSignal):Promise<Uint8Array|undefined>{
    const h=await this.head(sig);if(off+size>h.size)throw bad('data block past the end of the file');
    const k=`${this.r.key}:${off}`;let d=this.blocks.get(k);
    if(!d){const raw=await this.rd(off,off+size,sig);if(raw.length<size)throw bad('data block cut short');d=h.buf>0?await inflateZ(raw,h.buf):raw;this.blocks.set(k,d);}
    if(bud){const n=take(bud,d.length);if(n<d.length)return undefined;}
    return d;
  }
  async autoSql(sig?:AbortSignal):Promise<string|undefined>{
    const h=await this.head(sig);if(!h.asOff||h.asOff>=h.size)return undefined;
    const b=await this.rd(h.asOff,Math.min(h.size,h.asOff+(1<<20)),sig),e=b.indexOf(0);
    return dec.decode(e<0?b:b.subarray(0,e));
  }
}
export const recs=(bud?:Budget,n=1):boolean=>{if(!bud)return true;if(bud.records<n){bud.truncated=true;return false;}bud.records-=n;return true;};
export const emptyBins=(zoom:number):SignalBins=>({start:new Int32Array(0),end:new Int32Array(0),mean:new Float32Array(0),min:new Float32Array(0),max:new Float32Array(0),zoom});
