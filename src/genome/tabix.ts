import {inflate,readBgzfRange,type BlockSource,type VirtualOffset} from './bgzf';
import {normContig} from './contigs';
export interface TabixIndex{contigs:string[];format:'vcf'|'bed'|'generic';cols:[number,number,number];zero:boolean;meta:number;chunks(contig:string,start:number,end:number):{start:VirtualOffset;end:VirtualOffset}[];chunksAt(tid:number,start:number,end:number):{start:VirtualOffset;end:VirtualOffset}[]}
type Bin={loff:number;chunks:[number,number][]};
// A virtual offset is block*65536+offset, exact below 2^53, so files up to 2^37 compressed bytes.
const vo=(n:number):VirtualOffset=>({block:Math.floor(n/65536),offset:n%65536});
const u64=(v:DataView,p:number)=>v.getUint32(p+4,true)*4294967296+v.getUint32(p,true);
const cmp=(a:number[],b:number[])=>a[0]-b[0]||a[1]-b[1];
// x>>s without the 32-bit wrap: a CSI for references above 512 Mb has min_shift+3*depth of 32.
const at=(x:number,s:number)=>Math.floor(x/2**s);
function names(b:Uint8Array):string[] {const s=new TextDecoder().decode(b).split('\0');if(s[s.length-1]==='')s.pop();return s;}
interface Raw{contigs:string[];fmt:number;cols:[number,number,number];meta:number;bins:Map<number,Bin>[];lin:number[][]|null;shift:number;depth:number}
export function makeIndex({contigs,fmt,cols,meta,bins,lin,shift,depth}:Raw):TabixIndex {
  const exact=new Map(contigs.map((c,i)=>[c,i])),ids=new Map<string,number>();
  contigs.forEach((c,i)=>{const k=normContig(c);if(!ids.has(k))ids.set(k,i);});
  const chunksAt=(tid:number,start:number,end:number)=>{
      const hash=bins[tid];if(!hash||end<=start)return [];const out:[number,number][]=[];end--;
      let min=0;
      if(lin){const a=lin[tid];min=a.length?a[Math.min(at(start,shift),a.length-1)]:0;}
      else for(let l=depth;l>=0;l--){const h=hash.get((8**l-1)/7+at(start,shift+3*(depth-l)));if(h){min=h.loff;break;}}
      const add=(h?:Bin)=>{if(h)for(const c of h.chunks)if(c[1]>min)out.push(c);};
      // A level with more candidate bins than the index holds is answered from the index keys, so a small min_shift cannot list one bin per base.
      for(let l=0,t=0,s=shift+depth*3;l<=depth;s-=3,t+=8**l,l++){const a=t+at(start,s),z=t+at(end,s);if(z-a<hash.size)for(let k=a;k<=z;k++)add(hash.get(k));else for(const [k,h] of hash)if(k>=a&&k<=z)add(h);}
      out.sort(cmp);const m:[number,number][]=[];
      for(const c of out){const last=m[m.length-1];if(last&&c[0]<=last[1])last[1]=Math.max(last[1],c[1]);else m.push([c[0],c[1]]);}
      return m.map(c=>({start:vo(c[0]),end:vo(c[1])}));
    };
  return {contigs,cols,meta,zero:!!(fmt&0x10000),format:(fmt&0xffff)===2?'vcf':fmt===0x10000&&cols[0]===1&&cols[1]===2&&cols[2]===3?'bed':'generic',chunksAt,
    chunks(contig,start,end){const tid=exact.get(contig)??ids.get(normContig(contig));return tid===undefined?[]:chunksAt(tid,start,end);}};
}
/** One reference of a TBI, CSI or BAI index at `p`: its bins without the pseudo-bin `top`, its linear index (empty for CSI) and the next position. */
export function readRef(v:DataView,p:number,csi:boolean,top:number):[Map<number,Bin>,number[],number] {
  const bins=new Map<number,Bin>(),nb=v.getInt32(p,true);p+=4;
  for(let i=0;i<nb;i++){
    const k=v.getUint32(p,true);p+=4;let loff=0;if(csi){loff=u64(v,p);p+=8;}
    const nc=v.getInt32(p,true);p+=4;const chunks:[number,number][]=[];
    for(let j=0;j<nc;j++){chunks.push([u64(v,p),u64(v,p+8)]);p+=16;}
    if(k!==top)bins.set(k,{loff,chunks});
  }
  const lin:number[]=[];
  if(!csi){const ni=v.getInt32(p,true);p+=4;for(let i=0;i<ni;i++){lin.push(u64(v,p));p+=8;}}
  return [bins,lin,p];
}
const view=(b:Uint8Array)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const magic=(b:Uint8Array,s:string)=>b.length>=4&&s.split('').every((c,i)=>b[i]===c.charCodeAt(0))&&b[3]===1;
/** Parses an inflated tabix (.tbi) index. */
export function parseTbi(b:Uint8Array):TabixIndex {
  if(!magic(b,'TBI'))throw new Error('Not a TBI index');
  const v=view(b),n=v.getInt32(4,true),fmt=v.getInt32(8,true),cols:[number,number,number]=[v.getInt32(12,true),v.getInt32(16,true),v.getInt32(20,true)],meta=v.getInt32(24,true),lnm=v.getInt32(32,true);
  const cn=names(b.subarray(36,36+lnm)),bins:Map<number,Bin>[]=[],lin:number[][]=[];let p=36+lnm;
  for(let i=0;i<n;i++){const [h,l,q]=readRef(v,p,false,37450);bins.push(h);lin.push(l);p=q;}
  return makeIndex({contigs:cn,fmt,cols,meta,bins,lin,shift:14,depth:5});
}
/** Parses an inflated CSI index that carries tabix header data; min_shift must be 0 to 31 and depth 0 to 10. */
export function parseCsi(b:Uint8Array):TabixIndex {
  if(!magic(b,'CSI'))throw new Error('Not a CSI index');
  const v=view(b),shift=v.getInt32(4,true),depth=v.getInt32(8,true),laux=v.getInt32(12,true);
  // Bin ids are 32-bit, which holds depth 10; larger values would make chunksAt loop for minutes.
  if(shift<0||shift>31||depth<0||depth>10)throw new Error('CSI min_shift or depth is out of range');
  if(laux!==0&&laux<28)throw new Error('CSI index has no tabix header data');
  const aux=laux>=28,fmt=aux?v.getInt32(16,true):0,cols:[number,number,number]=aux?[v.getInt32(20,true),v.getInt32(24,true),v.getInt32(28,true)]:[0,0,0],meta=aux?v.getInt32(32,true):0,lnm=aux?v.getInt32(40,true):0;
  const cn=aux?names(b.subarray(44,44+lnm)):[],n=v.getInt32(16+laux,true),bins:Map<number,Bin>[]=[],top=(8**(depth+1)-1)/7+1;let p=20+laux;
  for(let i=0;i<n;i++){const [h,,q]=readRef(v,p,true,top);bins.push(h);p=q;}
  return makeIndex({contigs:cn,fmt,cols,meta,bins,lin:null,shift,depth});
}
/** Inflates and parses a .tbi or .csi file, chosen by its magic bytes. `cap` bounds the inflated size (see `inflate`). */
export async function readIndex(bytes:Uint8Array,cap=Infinity):Promise<TabixIndex> {
  const b=await inflate(bytes,cap);if(magic(b,'CSI'))return parseCsi(b);if(magic(b,'TBI'))return parseTbi(b);throw new Error('Not a tabix or CSI index');
}
/** 0-based half-open span of VCF fields: END when past POS, then POS+|SVLEN| for a symbolic DEL, DUP, INV or CNV (SVTYPE, else the ALT tag), else the REF length. */
export const vcfSpan=(f:string[]):[number,number]=>{
  const s=+f[1]-1,i=f[7]||'',m=/(?:^|;)END=(\d+)/.exec(i),a=(f[4]||'').split(',')[0],l=/(?:^|;)SVLEN=-?(\d+)/.exec(i);let e=s+(f[3]?.length||1);
  if(m){if(+m[1]>s)e=+m[1];}else if(a[0]==='<'&&l&&+l[1]&&/^(DEL|DUP|INV|CNV)$/.test(/(?:^|;)SVTYPE=([A-Z]+)/.exec(i)?.[1]??/^<([A-Z]+)/.exec(a)?.[1]??''))e=s+1+ +l[1];
  return [s,Math.max(e,s+1)];
};
const rec=(f:string[],idx:TabixIndex):[number,number]=>{
  if(idx.format==='vcf')return vcfSpan(f);const [,cb,ce]=idx.cols,s=+f[cb-1]-(idx.zero?0:1),e=ce?+f[ce-1]:s+1;
  return [s,Math.max(e,s+1)];
};
/** Whole lines overlapping the 0-based half-open range `start`..`end`; `chr1` and `1` name the same contig. */
export async function queryLines(src:BlockSource,index:TabixIndex,contig:string,start:number,end:number):Promise<string[]> {
  const exact=index.contigs.includes(contig),want=normContig(contig),out:string[]=[],[cs]=index.cols;
  for(const c of index.chunks(contig,start,end)){
    const text=new TextDecoder().decode(await readBgzfRange(src,c.start,c.end));
    for(let line of text.split('\n')){
      if(line.endsWith('\r'))line=line.slice(0,-1);
      if(!line||line.charCodeAt(0)===index.meta)continue;
      const f=line.split('\t');if(exact?f[cs-1]!==contig:normContig(f[cs-1])!==want)continue;
      const [s,e]=rec(f,index);if(s<end&&e>start)out.push(line);
    }
  }
  return out;
}
