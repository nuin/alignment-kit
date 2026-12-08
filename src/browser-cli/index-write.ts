export type Preset='gff'|'bed'|'vcf';
// x>>s without the 32-bit wrap, as `at` in src/genome/tabix.ts.
const at=(x:number,s:number)=>Math.floor(x/2**s);
/** Bin of the 0-based half-open range `beg`..`end` (tabix.pdf, CSIv1.pdf). */
export function reg2bin(beg:number,end:number,minShift=14,depth=5):number {
  end--;for(let l=depth,s=minShift,t=(8**depth-1)/7;l>0;s+=3){if(at(beg,s)===at(end,s))return t+at(beg,s);l--;t-=8**l;}
  return 0;
}
/** Number of the metadata pseudo-bin: 37450 at depth 5. */
export const metaBin=(depth:number):number=>(8**(depth+1)-1)/7+1;
/** Smallest depth of at least 5 whose range, 2^(14+3*depth), is above `maxEnd`. */
export function depthFor(maxEnd:number):number {let d=5;while(2**(14+3*d)<=maxEnd)d++;return d;}
// [format, sequence column, start column, end column] of the tabix header.
const HEAD:Record<Preset,[number,number,number,number]>={gff:[0,1,4,5],bed:[0x10000,1,2,3],vcf:[2,1,2,0]};
// A bin is filed as level*K+offset, level 0 being the 16,384-base bins, so its number can wait for the depth.
const K=2**40;
// re, rv: the last 16,384-base window and the offset of each record that reached a new window.
interface Ref{bins:Map<number,number[]>;re:number[];rv:number[];n:number;v0:number;v1:number;last:number}
class Out{
  private b=new Uint8Array(4096);private v=new DataView(this.b.buffer);private n=0;
  private need(k:number):number {if(this.n+k>this.b.length){const b=new Uint8Array(Math.max(this.b.length*2,this.n+k));b.set(this.b);this.b=b;this.v=new DataView(b.buffer);}const p=this.n;this.n+=k;return p;}
  i32(...a:number[]):this {for(const x of a){const p=this.need(4);this.v.setUint32(p,x,true);}return this;}
  u64(x:number):this {const p=this.need(8);this.v.setUint32(p,x%4294967296,true);this.v.setUint32(p+4,Math.floor(x/4294967296),true);return this;}
  bytes(a:Uint8Array):this {const p=this.need(a.length);this.b.set(a,p);return this;}
  done():Uint8Array {return this.b.slice(0,this.n);}
}
/** Builds a tabix (TBI) or CSI index, min_shift 14, from records added in file order: by contig number, then start. Positions are 0-based half-open; `voff` and `vend` are the virtual offsets of the line start and end. */
export class IndexBuilder{
  private top=0;private refs:Ref[];private tid=0;private names:Uint8Array;
  /** Largest end added so far. */
  get maxEnd():number {return this.top;}
  constructor(private preset:Preset,contigs:string[]){
    this.refs=contigs.map(()=>({bins:new Map(),re:[],rv:[],n:0,v0:0,v1:0,last:0}));this.names=new TextEncoder().encode(contigs.map(c=>`${c}\0`).join(''));
  }
  add(tid:number,beg:number,end:number,voff:number,vend:number):void {
    const r=this.refs[tid];if(!r)throw new Error(`The contig number ${tid} is outside the list of ${this.refs.length} contigs.`);
    if(tid<this.tid||beg<r.last)throw new Error('Records must be sorted by contig number, then start.');
    this.tid=tid;r.last=beg;if(end<=beg)end=beg+1;if(end>this.top)this.top=end;
    let j=0,s=14;while(at(beg,s)!==at(end-1,s)){j++;s+=3;}
    const k=j*K+at(beg,s),c=r.bins.get(k);if(!c)r.bins.set(k,[voff,vend]);else if(c[c.length-1]===voff)c[c.length-1]=vend;else c.push(voff,vend);
    const z=at(end-1,14);if(!r.re.length||z>r.re[r.re.length-1]){r.re.push(z);r.rv.push(voff);}
    if(!r.n++)r.v0=voff;r.v1=vend;
  }
  private head(o:Out):Out {const h=HEAD[this.preset];return o.i32(h[0],h[1],h[2],h[3],35,0,this.names.length).bytes(this.names);}
  private body(o:Out,depth:number,csi:boolean):Uint8Array {
    if(depth<depthFor(this.maxEnd)||depth>10)throw new Error(depth>10?`A CSI index of depth ${depth} is not written. Use a depth of 10 or less.`:`An index of depth ${depth} holds ends up to ${2**(14+3*depth)-1} and the largest end is ${this.maxEnd}. Write a CSI index of depth ${depthFor(this.maxEnd)}.`);
    for(const r of this.refs){
      // [bin number, bin start in 16,384-base windows, chunks]. The depth check keeps every level at or below the depth.
      const bins=[...r.bins].map(([k,c]):[number,number,number[]]=>{const j=Math.floor(k/K),x=k%K;return [(8**(depth-j)-1)/7+x,x*8**j,c];}).sort((a,b)=>a[0]-b[0]);
      // The offset of the first record that ends above a window: the first record that reached that window or a later one.
      const low=(w:number)=>{let a=0,b=r.re.length-1;while(a<b){const h=a+b>>1;if(r.re[h]<w)a=h+1;else b=h;}return r.rv[a];};
      o.i32(bins.length+(r.n?1:0));
      for(const [id,w,c] of bins){o.i32(id);if(csi)o.u64(low(w));o.i32(c.length/2);for(const x of c)o.u64(x);}
      if(r.n){o.i32(metaBin(depth));if(csi)o.u64(0);o.i32(2).u64(r.v0).u64(r.v1).u64(r.n).u64(0);}
      if(!csi){const top=r.re.length?r.re[r.re.length-1]+1:0;o.i32(top);for(let i=0,w=0;i<r.re.length;i++)for(;w<=r.re[i];w++)o.u64(r.rv[i]);}
    }
    return o.u64(0).done();
  }
  /** Uncompressed TBI bytes; throws when an end passes 536,870,911. */
  tbi():Uint8Array {return this.body(this.head(new Out().bytes(new Uint8Array([84,66,73,1])).i32(this.refs.length)),5,false);}
  /** Uncompressed CSI bytes with the tabix header as aux data; `depth` defaults to `depthFor(maxEnd)`. */
  csi(depth=depthFor(this.maxEnd)):Uint8Array {return this.body(this.head(new Out().bytes(new Uint8Array([67,83,73,1])).i32(14,depth,28+this.names.length)).i32(this.refs.length),depth,true);}
}
