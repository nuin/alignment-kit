import type {ReadBatch} from '../src/formats/bam';
const te=new TextEncoder();
const OPS='MIDNSHP=X',TY:Record<string,[number,number]>={c:[1,1],C:[1,0],s:[2,1],S:[2,0],i:[4,1],I:[4,0]};
/** The BAM bytes of a tag spec such as `HP:C:1`, `ZS:s:-300`, `ZF:f:0.5` or `ZB:c:1,2` (a B array of type c). */
export function enc(spec:string):number[]{
  const [t,ty,...rest]=spec.split(':'),v=rest.join(':'),o=[t.charCodeAt(0),t.charCodeAt(1)];
  if(ty==='Z'||ty==='H')return [...o,ty.charCodeAt(0),...te.encode(v),0];
  if(ty==='A')return [...o,65,v.charCodeAt(0)];
  const dv=new DataView(new ArrayBuffer(4));
  if(ty==='f'){dv.setFloat32(0,+v,true);return [...o,102,...new Uint8Array(dv.buffer)];}
  if(ty==='B'){const [sub,...xs]=v.split(','),[w,sg]=sub==='f'?[4,0]:TY[sub];const out=[...o,66,sub.charCodeAt(0),xs.length&255,xs.length>>8&255,xs.length>>16&255,xs.length>>>24];for(const x of xs){sub==='f'?dv.setFloat32(0,+x,true):sg?dv.setInt32(0,+x,true):dv.setUint32(0,+x,true);out.push(...new Uint8Array(dv.buffer).subarray(0,w));}return out;}
  const [w,sg]=TY[ty];sg?dv.setInt32(0,+v,true):dv.setUint32(0,+v,true);return [...o,ty.charCodeAt(0),...new Uint8Array(dv.buffer).subarray(0,w)];
}
export interface R{start:number;cigar:string;seq?:string;flag?:number;mapq?:number;name?:string;mref?:number;mpos?:number;tlen?:number;tags?:string[]}
/** A ReadBatch from SAM-like fields; `tags` are specs for `enc`. */
export const mkb=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],nm:number[]=[],tg:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;b.mateRef[i]=r.mref??-1;b.matePos[i]=r.mpos??-1;b.tlen[i]=r.tlen??0;
    sq.push(...te.encode(r.seq??'C'.repeat(q)));nm.push(...te.encode(r.name??'r'+i));for(const t of r.tags??[])tg.push(...enc(t));
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;b.tagOff[i+1]=tg.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:new Uint8Array(sq.length).fill(255),names:Uint8Array.from(nm),tags:Uint8Array.from(tg)};
};
