import {inflate,InflateCapError,type VirtualOffset} from '../genome/bgzf';
import {parseCsi} from '../genome/tabix';
import {parseBai} from './bai';
import {BgzfReader} from './bgzf-reader';
import {abortError,BrowserTrackError,FIX} from './errors';
import {BAM_RECORD,budget,CIGAR_OPS,QUERY_BYTES,REFS,take,type Budget} from './limits';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Contig,QueryOptions} from './types';
/** Reads of one query as flat arrays. Offsets have n+1 entries; `seq` holds ASCII bases, `cigar` holds len<<4|op, `tags` holds the BAM tag bytes, `start` and `end` are 0-based half-open. */
export interface ReadBatch{n:number;start:Int32Array;end:Int32Array;flag:Uint16Array;mapq:Uint8Array;cigarOff:Uint32Array;cigar:Uint32Array;seqOff:Uint32Array;seq:Uint8Array;nameOff:Uint32Array;names:Uint8Array;mateRef:Int32Array;matePos:Int32Array;tlen:Int32Array;tagOff:Uint32Array;tags:Uint8Array;truncated:boolean}
interface Head{text:string;refs:Contig[];ids:Map<string,number>}
type Arr=Uint8Array|Uint16Array|Int32Array|Uint32Array;
type Chunks=(tid:number,start:number,end:number)=>{start:VirtualOffset;end:VirtualOffset}[];
const dec=new TextDecoder(),BASES=Uint8Array.from('=ACMGRSVTWYHKDBN',c=>c.charCodeAt(0));
// Tag value widths by type letter: A c C s S i I f.
const W:Record<number,number>={65:1,99:1,67:1,115:2,83:2,105:4,73:4,102:4};
const i32=(b:Uint8Array,p:number)=>b[p]|b[p+1]<<8|b[p+2]<<16|b[p+3]<<24,u32=(b:Uint8Array,p:number)=>i32(b,p)>>>0,u16=(b:Uint8Array,p:number)=>b[p]|b[p+1]<<8;
const bad=(why:string,at?:VirtualOffset)=>new BrowserTrackError('format',`Not a valid BAM file: ${why}${at?` at byte ${at.block} (offset ${at.offset} in that BGZF block)`:''}.`,FIX.format);
const manyRefs=(n:number)=>new BrowserTrackError('too-large',`The BAM index lists ${n} references, above the ${REFS} cap.`,FIX.tooLarge);
const big=(what:string)=>new BrowserTrackError('too-large',`${what} is above the ${QUERY_BYTES} byte query cap.`,FIX.tooLarge);
const fit=<T extends Arr>(a:T,n:number):T=>{if(n<=a.length)return a;const b=new (a.constructor as new(n:number)=>T)(Math.max(n,a.length*2));b.set(a);return b;};
const share=<T>(p:Promise<T>,sig?:AbortSignal):Promise<T>=>!sig?p:new Promise((ok,no)=>{const f=()=>no(abortError());sig.addEventListener('abort',f,{once:true});p.then(ok,no).finally(()=>sig.removeEventListener('abort',f));});
/** One shared load per file. A caller's abort rejects only that caller; a failure other than a format error is not kept, so a later call retries. */
function memo<T>(f:()=>Promise<T>):(sig?:AbortSignal)=>Promise<T>{
  let c:Promise<T>|undefined;
  return sig=>{if(sig?.aborted)return Promise.reject(abortError());const p=c??=f();p.catch(e=>{if(c===p&&!(e instanceof BrowserTrackError&&e.code==='format'))c=undefined;});return share(p,sig);};
}
/** A float as C `%g` prints it, which is what samtools view shows: 6 digits, `1e-07`, `nan`, `inf`. */
const g=(x:number):string=>{
  if(!isFinite(x))return x!==x?'nan':x<0?'-inf':'inf';const [m,e]=x.toExponential(5).split('e'),k=+e;
  return k<-4||k>5?`${+m}e${k<0?'-':'+'}${String(Math.abs(k)).padStart(2,'0')}`:Object.is(x,-0)?'-0':String(+x.toPrecision(6));
};
/** End of the tag that starts at `p`, or -1 when it is malformed or passes `e`. */
function tagEnd(t:Uint8Array,p:number,e:number):number{
  if(p+3>e)return -1;const ty=t[p+2];let q=p+3;
  if(ty===90||ty===72){while(q<e&&t[q])q++;q++;}
  else if(ty===66){const w=t[q]===65?0:W[t[q]];if(!w||q+5>e)return -1;q+=5+u32(t,q+1)*w;}
  else if(W[ty])q+=W[ty];else return -1;
  return q>e?-1:q;
}
/** Sequential bytes over BGZF blocks from a virtual offset. `b` and `p` are the buffer and cursor; `b` may share memory with the block cache. */
class Stream{
  b:Uint8Array=new Uint8Array(0);p=0;private base=0;private segs:{off:number;skip:number;at:number;n:number}[]=[];private next:number;private skip:number;
  constructor(private z:BgzfReader,v:VirtualOffset,private bd:Budget,private o?:QueryOptions){this.next=v.block;this.skip=v.offset;}
  get left():number{return this.b.length-this.p;}
  /** Virtual offset of the cursor. */
  vo():VirtualOffset{const x=this.base+this.p;for(const s of this.segs)if(x<s.at+s.n)return {block:s.off,offset:s.skip+x-s.at};return {block:this.next,offset:this.skip};}
  /** Makes `n` bytes available at the cursor; false at the end of the file or of the byte budget. */
  async need(n:number):Promise<boolean>{
    if(this.left>=n)return true;
    const parts=this.left?[this.b.subarray(this.p)]:[];let have=this.left;this.base+=this.p;this.p=0;this.segs=this.segs.filter(s=>s.at+s.n>this.base);
    while(have<n){
      const x=await this.z.blk(this.next,this.o);if(!x)break;
      const d=x.d.subarray(Math.min(this.skip,x.d.length));if(take(this.bd,d.length)<d.length)break;
      if(d.length){this.segs.push({off:this.next,skip:this.skip,at:this.base+have,n:d.length});parts.push(d);have+=d.length;}
      this.next+=x.sz;this.skip=0;
    }
    if(parts.length===1)this.b=parts[0];else{this.b=new Uint8Array(have);let i=0;for(const x of parts){this.b.set(x,i);i+=x.length;}}
    return have>=n;
  }
}
/** BAM reader (SAMv1 4.2) over a BAI or CSI index, chosen by the index magic. Positions are 0-based half-open. */
export class BamFile{
  private z:BgzfReader;private head:(sig?:AbortSignal)=>Promise<Head>;private index:(sig?:AbortSignal)=>Promise<Chunks>;
  constructor(bam:Input,index:Input,o:OpenOptions={}){
    this.z=new BgzfReader(open(bam,o),o.blocks??new BlockCache());const ir=open(index,o);
    this.head=memo(()=>this.loadHead());this.index=memo(()=>loadIndex(ir));
  }
  private async loadHead():Promise<Head>{
    const bd=budget(),s=new Stream(this.z,{block:0,offset:0},bd);
    const get=async(n:number)=>{if(s.left<n&&!await s.need(n))throw bd.truncated?big('The BAM header'):bad('the header is cut short');const p=s.p;s.p+=n;return p;};
    let p=await get(8);if(s.b[p]!==66||s.b[p+1]!==65||s.b[p+2]!==77||s.b[p+3]!==1)throw bad('bad magic number');
    const lt=i32(s.b,p+4);if(lt<0)throw bad('negative header text length');
    p=await get(lt+4);let e=p;while(e<p+lt&&s.b[e])e++;
    const text=dec.decode(s.b.subarray(p,e)),n=i32(s.b,p+lt),refs:Contig[]=[],ids=new Map<string,number>();if(n<0)throw bad('negative reference count');
    if(n>REFS)throw new BrowserTrackError('too-large',`The BAM header lists ${n} references, above the ${REFS} cap.`,FIX.tooLarge);
    for(let i=0;i<n;i++){
      p=await get(4);const ln=i32(s.b,p);if(ln<1)throw bad(`reference ${i} has no name`);
      p=await get(ln+4);const name=dec.decode(s.b.subarray(p,p+ln-1)),length=i32(s.b,p+ln);if(length<0)throw bad(`reference ${name} has a negative length`);
      refs.push({name,length});if(!ids.has(name))ids.set(name,i);
    }
    return {text,refs,ids};
  }
  /** The SAM header text and the reference list (`@SQ` order). */
  async header():Promise<{text:string;refs:Contig[]}>{const h=await this.head();return {text:h.text,refs:h.refs.map(c=>({...c}))};}
  /** Reads on `contig` that overlap [start,end), in file order. A budget that runs out stops the read and sets `truncated`. */
  async read(contig:string,start:number,end:number,o:QueryOptions={}):Promise<ReadBatch>{
    const [h,ix]=await Promise.all([this.head(o.signal),this.index(o.signal)]),tid=h.ids.get(contig);
    if(tid===undefined)throw new BrowserTrackError('contig',`The BAM file has no contig named ${contig}.`,FIX.contig(h.refs.map(c=>c.name)));
    start=Math.max(0,Math.floor(start));end=Math.min(h.refs[tid].length,Math.ceil(end));
    const bd=o.budget??budget();let n=0,cap=64,nc=0,ns=0,nn=0,nt=0;
    let S=new Int32Array(cap),E=new Int32Array(cap),F=new Uint16Array(cap),Q=new Uint8Array(cap),MR=new Int32Array(cap),MP=new Int32Array(cap),TL=new Int32Array(cap),CO=new Uint32Array(cap+1),SO=new Uint32Array(cap+1),NO=new Uint32Array(cap+1),TO=new Uint32Array(cap+1);
    let C=new Uint32Array(256),SQ=new Uint8Array(4096),N=new Uint8Array(1024),T=new Uint8Array(1024);
    scan:for(const c of end>start?ix(tid,start,end):[]){
      const s=new Stream(this.z,c.start,bd,o);
      for(;;){
        const at=s.vo();if(at.block>c.end.block||(at.block===c.end.block&&at.offset>=c.end.offset))break;
        if(s.left<4&&!await s.need(4)){if(bd.truncated)break scan;throw bad('the file is cut short',at);}
        const bs=i32(s.b,s.p);if(bs<32||bs>BAM_RECORD)throw bad(`a record of ${bs} bytes is outside the 32 to ${BAM_RECORD} byte range`,at);
        if(s.left<4+bs&&!await s.need(4+bs)){if(bd.truncated)break scan;throw bad('a record is cut short',at);}
        const b=s.b,p=s.p+4,eor=p+bs,ref=i32(b,p),pos=i32(b,p+4);s.p=eor;
        if(ref!==tid){if(ref<0||ref>tid)break scan;continue;}
        if(pos>=end)break scan;
        const ln=b[p+8],k=u16(b,p+12),ls=u32(b,p+16),cq=p+32+ln,sq=cq+4*k,tq=sq+Math.floor((ls+1)/2)+ls;
        if(tq>eor)throw bad('the field lengths of a record pass its size',at);
        // SAMv1 4.2.2: above 65535 operations the CIGAR field is <l_seq>S<ref length>N and the real one is the CG:B,I tag.
        let co=cq,ck=k,g0=0,g1=0;
        if(k===2&&u32(b,cq)===(ls<<4|4)>>>0&&(b[cq+4]&15)===3)for(let t=tq;t<eor;){
          const cg=t+8<=eor&&b[t]===67&&b[t+1]===71&&b[t+2]===66&&b[t+3]===73;
          if(cg&&u32(b,t+4)>CIGAR_OPS)throw bad(`a record with ${u32(b,t+4)} CIGAR operations, above the ${CIGAR_OPS} cap,`,at);
          const z=tagEnd(b,t,eor);if(z<0)break;
          if(cg){ck=u32(b,t+4);co=t+8;g0=t;g1=z;break;}
          t=z;
        }
        // SAMv1 4.2.1: an unmapped read with a position counts as one base, whatever its CIGAR says.
        let len=0;if(!(b[p+14]&4))for(let i=0;i<ck;i++){const x=u32(b,co+4*i),op=x&15;if(op===0||op===2||op===3||op===7||op===8)len+=x>>>4;}
        const stop=Math.min(pos+Math.max(len,1),2147483647);if(stop<=start)continue;
        if(bd.records<1){bd.truncated=true;break scan;}bd.records--;
        if(n===cap){cap*=2;S=fit(S,cap);E=fit(E,cap);F=fit(F,cap);Q=fit(Q,cap);MR=fit(MR,cap);MP=fit(MP,cap);TL=fit(TL,cap);CO=fit(CO,cap+1);SO=fit(SO,cap+1);NO=fit(NO,cap+1);TO=fit(TO,cap+1);}
        S[n]=pos;E[n]=stop;Q[n]=b[p+9];F[n]=u16(b,p+14);MR[n]=i32(b,p+20);MP[n]=i32(b,p+24);TL[n]=i32(b,p+28);
        const nl=Math.max(0,ln-1);N=fit(N,nn+nl);N.set(b.subarray(p+32,p+32+nl),nn);nn+=nl;
        C=fit(C,nc+ck);for(let i=0;i<ck;i++)C[nc++]=u32(b,co+4*i);
        SQ=fit(SQ,ns+ls);for(let i=0;i<ls;i++){const x=b[sq+(i>>1)];SQ[ns++]=BASES[i&1?x&15:x>>4];}
        const tl=eor-tq-(g1-g0);T=fit(T,nt+tl);T.set(b.subarray(tq,g0||eor),nt);if(g1)T.set(b.subarray(g1,eor),nt+g0-tq);nt+=tl;
        n++;CO[n]=nc;SO[n]=ns;NO[n]=nn;TO[n]=nt;
      }
    }
    return {n,start:S.slice(0,n),end:E.slice(0,n),flag:F.slice(0,n),mapq:Q.slice(0,n),cigarOff:CO.slice(0,n+1),cigar:C.slice(0,nc),seqOff:SO.slice(0,n+1),seq:SQ.slice(0,ns),nameOff:NO.slice(0,n+1),names:N.slice(0,nn),mateRef:MR.slice(0,n),matePos:MP.slice(0,n),tlen:TL.slice(0,n),tagOff:TO.slice(0,n+1),tags:T.slice(0,nt),truncated:bd.truncated};
  }
  /** The tags of read `i` as SAM text fields, such as `NM:i:2`. Every integer type prints as `i`. */
  tagsText(b:ReadBatch,i:number):string[]{
    const t=b.tags,e=b.tagOff[i+1],v=new DataView(t.buffer,t.byteOffset,t.byteLength),out:string[]=[];
    const num=(ty:number,p:number)=>ty===99?v.getInt8(p):ty===67?t[p]:ty===115?v.getInt16(p,true):ty===83?v.getUint16(p,true):ty===105?v.getInt32(p,true):ty===73?v.getUint32(p,true):g(v.getFloat32(p,true));
    for(let p=b.tagOff[i];p<e;){
      const z=tagEnd(t,p,e),ty=t[p+2];if(z<0)throw new BrowserTrackError('format',`Read ${i} has a malformed tag field.`,FIX.format);
      let s:string;
      if(ty===90||ty===72)s=String.fromCharCode(ty)+':'+dec.decode(t.subarray(p+3,z-1));
      else if(ty===65)s='A:'+String.fromCharCode(t[p+3]);
      else if(ty===66){const sub=t[p+3],w=W[sub];s='B:'+String.fromCharCode(sub);for(let q=p+8;q<z;q+=w)s+=','+num(sub,q);}
      else s=(ty===102?'f:':'i:')+num(ty,p+3);
      out.push(String.fromCharCode(t[p],t[p+1])+':'+s);p=z;
    }
    return out;
  }
}
async function loadIndex(r:Reader):Promise<Chunks>{
  const n=await r.size();if(n>QUERY_BYTES)throw big(`The ${n} byte BAM index`);
  const raw=await r.read(0,n);if(raw[0]===66&&raw[1]===65&&raw[2]===73)return parseBai(raw).chunksAt;
  let b:Uint8Array;
  try{b=await inflate(raw,QUERY_BYTES);}catch(e){throw e instanceof InflateCapError?big('The inflated BAM index'):new BrowserTrackError('format',`Not a valid BAI or CSI index: ${(e as Error).message}.`,FIX.format);}
  const no=(why:string)=>new BrowserTrackError('format',`Not a valid BAI or CSI index: ${why}.`,FIX.format);
  if(b[0]!==67||b[1]!==83||b[2]!==73||b[3]!==1)throw no('bad magic number');
  // Bin ids are 32-bit, which holds up to depth 10. samtools index -c writes depth 6 for a reference above 512 Mb.
  const sh=i32(b,4),dp=i32(b,8),la=i32(b,12);if(b.length<16||sh<0||sh>31||dp<0||dp>10)throw no(`min_shift ${sh} with depth ${dp} is outside the supported range (min_shift 0 to 31, depth 0 to 10)`);
  if(la<0||20+la>b.length)throw no('the index is cut short');
  const nr=i32(b,16+la);if(nr>REFS)throw manyRefs(nr);
  try{return parseCsi(b).chunksAt;}catch{throw no('the index is cut short');}
}
