// Tag value widths by type letter: A c C s S i I f.
const W:Record<number,number>={65:1,99:1,67:1,115:2,83:2,105:4,73:4,102:4};
const dec=new TextDecoder(),u32=(b:Uint8Array,p:number)=>(b[p]|b[p+1]<<8|b[p+2]<<16|b[p+3]<<24)>>>0;
/** The value width in bytes of each tag type letter (A c C s S i I f) by char code; `B` arrays and strings are not listed. */
export const TAG_W=W;
/** A float as C `%g` prints it, which is what samtools view shows: 6 digits, `1e-07`, `nan`, `inf`. */
export const floatText=(x:number):string=>{
  if(!isFinite(x))return x!==x?'nan':x<0?'-inf':'inf';const [m,e]=x.toExponential(5).split('e'),k=+e;
  return k<-4||k>5?`${+m}e${k<0?'-':'+'}${String(Math.abs(k)).padStart(2,'0')}`:Object.is(x,-0)?'-0':String(+x.toPrecision(6));
};
/** End of the tag that starts at `p`, or -1 when it is malformed or passes `e`. */
export function tagEnd(t:Uint8Array,p:number,e:number):number{
  if(p+3>e)return -1;const ty=t[p+2];let q=p+3;
  if(ty===90||ty===72){while(q<e&&t[q])q++;q++;}
  else if(ty===66){const w=t[q]===65?0:W[t[q]];if(!w||q+5>e)return -1;q+=5+u32(t,q+1)*w;}
  else if(W[ty])q+=W[ty];else return -1;
  return q>e?-1:q;
}
/** The value of tag `tag` among the BAM tag bytes `t[from..to)`, as text: A, Z and H as they are, c, C, s, S, i and I as integer text and f as `floatText` prints it. A `B` array and an absent or malformed tag give undefined. */
export function tagText(t:Uint8Array,from:number,to:number,tag:string):string|undefined{
  const a=tag.charCodeAt(0),b=tag.charCodeAt(1);
  for(let p=from;p<to;){
    const z=tagEnd(t,p,to);if(z<0)return undefined;const ty=t[p+2];
    if(t[p]===a&&t[p+1]===b){
      if(ty===66)return undefined;if(ty===90||ty===72)return dec.decode(t.subarray(p+3,z-1));if(ty===65)return String.fromCharCode(t[p+3]);
      const v=new DataView(t.buffer,t.byteOffset+p+3,W[ty]);
      return ty===99?String(v.getInt8(0)):ty===67?String(v.getUint8(0)):ty===115?String(v.getInt16(0,true)):ty===83?String(v.getUint16(0,true)):ty===105?String(v.getInt32(0,true)):ty===73?String(v.getUint32(0,true)):floatText(v.getFloat32(0,true));
    }
    p=z;
  }
  return undefined;
}
/** The B array tag `tag` among the BAM tag bytes t[from..to) (SAMv1 4.2.4): its subtype letter, element count and the offset in t of element 0. Undefined when the tag is absent, malformed or not a B array. Undefined also when the elements pass `to`. It copies nothing; callers read elements little-endian with the widths of `TAG_W`. */
export function tagArray(t:Uint8Array,from:number,to:number,tag:string):{type:string;n:number;at:number}|undefined{
  const a=tag.charCodeAt(0),b=tag.charCodeAt(1);
  for(let p=from;p<to;){
    const z=tagEnd(t,p,to);if(z<0)return undefined;
    if(t[p]===a&&t[p+1]===b)return t[p+2]===66?{type:String.fromCharCode(t[p+3]),n:u32(t,p+4),at:p+8}:undefined;
    p=z;
  }
  return undefined;
}
/** A tag filter such as `RG:sample1` or `HP:1,2`: a tag of a letter and a letter or digit, then values split at commas, each trimmed and not empty. Anything else gives undefined. */
export function parseTagFilter(s:string):{tag:string;values:string[]}|undefined{
  if(!/^[A-Za-z][A-Za-z0-9]:/.test(s))return undefined;const values=s.slice(3).split(',').map(x=>x.trim());
  return values.some(x=>!x)?undefined:{tag:s.slice(0,2),values};
}
