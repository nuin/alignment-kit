import {deflateRawSync} from 'node:zlib';
/** Uncompressed bytes per BGZF block. */
const MAX=65280,NL=new Uint8Array([10]);
const TAB=new Uint32Array(256).map((_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^c>>>1:c>>>1;return c;});
/** CRC-32 of `b` as gzip defines it; `c` continues an earlier value. */
export function crc32(b:Uint8Array,c=0):number {c=~c;for(let i=0;i<b.length;i++)c=TAB[(c^b[i])&255]^c>>>8;return ~c>>>0;}
// One BGZF block (SAMv1 4.1): gzip header with MTIME 0, OS 255 and the BC field holding the block size minus 1.
const pack=(d:Uint8Array):Uint8Array=>{
  const z=deflateRawSync(d,{level:6}),o=new Uint8Array(z.length+26),v=new DataView(o.buffer);
  o.set([31,139,8,4,0,0,0,0,0,255,6,0,66,67,2,0]);v.setUint16(16,o.length-1,true);o.set(z,18);v.setUint32(o.length-8,crc32(d),true);v.setUint32(o.length-4,d.length,true);return o;
};
/** The 28-byte empty block that ends a BGZF file (SAMv1 4.1.2). */
export const EOF:Uint8Array=pack(new Uint8Array(0));
/** Writes lines as BGZF blocks of at most 65,280 input bytes. A line that fits in a block is never split; a full block closes at once. `onBlock` gets each closed block's file offset, its compressed size and the first line with a byte in it. */
export class BgzfWriter{
  private buf=new Uint8Array(MAX);private n=0;private off=0;private first?:Uint8Array;
  constructor(private sink:(b:Uint8Array)=>void,private onBlock?:(off:number,size:number,first:Uint8Array)=>void){}
  /** Virtual offset of the next byte: block offset times 65,536 plus the offset in the block. */
  voff():number {return this.off*65536+this.n;}
  private flush():void {if(!this.n)return;const o=pack(this.buf.subarray(0,this.n)),f=this.first!;this.sink(o);this.onBlock?.(this.off,o.length,f);this.off+=o.length;this.n=0;this.first=undefined;}
  private put(b:Uint8Array,line:Uint8Array):void {for(let p=0;p<b.length;){this.first??=line;const k=Math.min(MAX-this.n,b.length-p);this.buf.set(b.subarray(p,p+k),this.n);this.n+=k;p+=k;if(this.n===MAX)this.flush();}}
  /** Appends `b` and a newline; returns the virtual offset of the line start. */
  line(b:Uint8Array):number {if(this.n&&this.n+b.length+1>MAX)this.flush();const v=this.voff();this.put(b,b);this.put(NL,b);return v;}
  end():void {this.flush();this.sink(EOF);}
}
/** `bytes` as one BGZF file: 65,280-byte blocks, then the EOF block. */
export function bgzf(bytes:Uint8Array):Uint8Array {
  const p:Uint8Array[]=[];let n=EOF.length;for(let i=0;i<bytes.length;i+=MAX){const b=pack(bytes.subarray(i,i+MAX));p.push(b);n+=b.length;}
  p.push(EOF);const o=new Uint8Array(n);let q=0;for(const b of p){o.set(b,q);q+=b.length;}return o;
}
