import {describe,expect,expectTypeOf,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import type {BedRecord} from '../src/formats/bed';
import type {SignalBins} from '../src/formats/bbi';
import type {Feature} from '../src/formats/gff';
import {budget} from '../src/formats/limits';
import type {VcfRecord} from '../src/formats/vcf';
import {coverage,downsample,keepReads,layoutReads} from '../src/browser/data/alignment';
import {rowFit} from '../src/browser/draw/rowfit';
import {chooseMode,density,layoutFeatures} from '../src/browser/data/features';
import {summarize} from '../src/browser/data/signal';
import type {ReadFilter,SequenceData,TrackData} from '../src/browser/data/types';
import {VARIANT_CLASSES,variantArrays} from '../src/browser/data/variants';
import {BedpeReader} from '../src/formats/bedpe';
import {VcfReader} from '../src/formats/vcf';
import {endsOf,joinText,strands,variantRows,ARC_MAX,BAND_MAX,STRIP,BAND_H_MIN} from '../src/browser/data/arcs';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
const want=(f:string)=>readFileSync(fx+'expected/'+f,'utf8').trim().split('\n').map(l=>+l.split('\t')[2]);
const bam=(n:string)=>new BamFile(raw(n+'.bam'),raw(n+'.bam.bai'));
const ALL:ReadFilter={hideSecondary:false,hideSupplementary:false,minMapq:0};
const OPS='MIDNSHP=X',te=new TextEncoder(),td=new TextDecoder();
interface R{start:number;cigar:string;seq?:string;flag?:number;mapq?:number;name?:string}
/** A ReadBatch from SAM-like fields; `seq` defaults to A for every query base, '' means SEQ `*`. */
const mk=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],nm:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),tags:new Uint8Array(0),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;
    sq.push(...te.encode(r.seq??'A'.repeat(q)));nm.push(...te.encode(r.name??'r'+i));
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:new Uint8Array(sq.length).fill(255),names:Uint8Array.from(nm)};
};
const all=(b:ReadBatch)=>keepReads(b,ALL);
const name=(b:ReadBatch,i:number)=>td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1]));
/** Reads of a layout grouped by row as [start,end) pairs. */
const byRow=(b:ReadBatch,l:{idx:Uint32Array;row:Int32Array;rows:number})=>{const o:[number,number][][]=Array.from({length:l.rows},()=>[]);l.idx.forEach((r,k)=>o[l.row[k]].push([b.start[r],b.end[r]]));return o;};
const overlaps=(rows:[number,number][][])=>rows.some(r=>{const s=[...r].sort((x,y)=>x[0]-y[0]);return s.some((x,i)=>i>0&&x[0]<s[i-1][1]);});

describe('read filter',()=>{
  const b=mk([0,0x4,0x200,0x400,0x100,0x800,0x10].map((flag,i)=>({start:10*i,cigar:'10M',flag,mapq:i===6?5:60})));
  it('default filter drops 0x4, 0x200 and 0x400 and keeps 0x100 and 0x800',()=>{
    expect([...keepReads(b,ALL)]).toEqual([0,4,5,6]);
  });
  it('applies hideSecondary, hideSupplementary and minMapq',()=>{
    expect([...keepReads(b,{...ALL,hideSecondary:true})]).toEqual([0,5,6]);
    expect([...keepReads(b,{...ALL,hideSupplementary:true})]).toEqual([0,4,6]);
    expect([...keepReads(b,{...ALL,minMapq:5})]).toEqual([0,4,5,6]);
    expect([...keepReads(b,{...ALL,minMapq:6})]).toEqual([0,4,5]);
    expect([...keepReads(b,{hideSecondary:true,hideSupplementary:true,minMapq:60})]).toEqual([0]);
  });
});

describe('coverage',()=>{
  it('coverage equals samtools depth -a -g SECONDARY',async()=>{
    const r=await bam('reads').read('chr1',5000,6000,{budget:budget()}),c=coverage(r,all(r),5000,6000);
    expect(r.truncated).toBe(false);expect(c.start).toBe(5000);expect(c.depth.length).toBe(1000);expect(c.counts.length).toBe(4000);
    expect([...c.depth]).toEqual(want('depth.reads.txt'));
    const a=await bam('amp').read('chr1',10000,12000,{budget:budget()}),d=coverage(a,all(a),10000,12000);
    expect([...d.depth]).toEqual(want('depth.amp.txt'));
    expect(Math.max(...d.depth)).toBeGreaterThan(500);
  });
  it('coverage equals samtools depth where reads carry 0x4, 0x100, 0x200, 0x400 and 0x800',async()=>{
    const r=await bam('reads').read('chr1',6000,7200,{budget:budget()}),w=want('depth.reads.flagged.txt'),every=Uint32Array.from({length:r.n},(_,i)=>i);
    // Mapped reads of each flag, so a wrong filter changes the depth.
    for(const f of [0x100,0x200,0x400,0x800])expect(r.flag.some(x=>x&f&&!(x&4)),'0x'+f.toString(16)).toBe(true);
    expect(r.flag.some(x=>x&4)).toBe(true);
    expect([...coverage(r,all(r),6000,7200).depth]).toEqual(w);
    expect([...coverage(r,every,6000,7200).depth]).not.toEqual(w);
    expect([...coverage(r,keepReads(r,{...ALL,hideSecondary:true}),6000,7200).depth]).not.toEqual(w);
    expect([...coverage(r,every.filter(i=>!(r.flag[i]&0x604)||(r.flag[i]&0x604)===0x200),6000,7200).depth]).not.toEqual(w);
    expect([...coverage(r,every.filter(i=>!(r.flag[i]&0x604)||(r.flag[i]&0x604)===0x400),6000,7200).depth]).not.toEqual(w);
  });
  it('counts M, = and X only, both mates, and clips to the window',()=>{
    const b=mk([{start:10,cigar:'2S3M1I2M2D2=1X3N2M2H',seq:'TTACGTAACCGAC',name:'p'},{start:12,cigar:'4M',seq:'gGNA',name:'p'},{start:0,cigar:'5M',seq:''}]);
    const c=coverage(b,all(b),8,26);
    //                 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25
    expect([...c.depth]).toEqual([0,0,1,1,2,2,2,1,0,1,1,1,0,0,0,1,1,0]);
    const at=(p:number)=>[...c.counts.subarray(4*(p-8),4*(p-8)+4)];
    expect(at(10)).toEqual([1,0,0,0]);expect(at(11)).toEqual([0,1,0,0]);expect(at(12)).toEqual([0,0,2,0]);
    expect(at(13)).toEqual([1,0,1,0]);expect(at(14)).toEqual([1,0,0,0]);expect(at(15)).toEqual([1,0,0,0]);
    expect(at(17)).toEqual([0,1,0,0]);expect(at(18)).toEqual([0,1,0,0]);expect(at(19)).toEqual([0,0,1,0]);expect(at(23)).toEqual([1,0,0,0]);expect(at(24)).toEqual([0,1,0,0]);expect(at(16)).toEqual([0,0,0,0]);
    expect([...c.shared]).toEqual(new Array(18).fill(0));
    const e=coverage(b,all(b),0,3);expect([...e.depth]).toEqual([1,1,1]);expect([...e.counts]).toEqual(new Array(12).fill(0));
    expect(coverage(b,all(b),5,5).depth.length).toBe(0);
  });
  it('marks a base shared at 3 of 20 reads and not at 2 of 20 or 3 of 40',()=>{
    const pile=(alt:number,n:number,base='G')=>mk(Array.from({length:n},(_,i)=>({start:0,cigar:'3M',seq:i<alt?'A'+base+'A':'AAA'})));
    const sh=(alt:number,n:number,ref?:string)=>{const b=pile(alt,n);return [...coverage(b,all(b),0,3,ref).shared];};
    expect(sh(3,20,'AAA')).toEqual([0,4,0]);expect(sh(2,20,'AAA')).toEqual([0,0,0]);expect(sh(3,40,'AAA')).toEqual([0,0,0]);
    expect(sh(3,20,'aaa')).toEqual([0,4,0]);
    expect(sh(3,20)).toEqual([0,0,0]);expect(sh(3,20,'ANA')).toEqual([0,0,0]);expect(sh(3,20,'A')).toEqual([0,0,0]);
    // Each shared base other than the reference sets its bit; '=' counts as the reference base.
    const m=mk([...Array.from({length:6},()=>({start:0,cigar:'1M',seq:'='})),...['C','C','C','T','T','T','A','N'].map(seq=>({start:0,cigar:'1M',seq}))]),k=coverage(m,all(m),0,1,'G');
    expect([...k.counts]).toEqual([1,3,6,3]);expect(k.depth[0]).toBe(14);expect(k.shared[0]).toBe(2|8);
  });
});

describe('downsample',()=>{
  it('keeps at most 100 reads starting in each 100 bp bucket',async()=>{
    const a=await bam('amp').read('chr1',10000,12000,{budget:budget()}),keep=all(a),d=downsample(a,keep);
    const per=(ix:Uint32Array)=>{const m=new Map<number,number>();for(const i of ix)m.set(Math.floor(a.start[i]/100),(m.get(Math.floor(a.start[i]/100))??0)+1);return m;};
    expect(Math.max(...per(keep).values())).toBeGreaterThan(500);
    const got=per(d);for(const[k,n]of per(keep))expect(got.get(k)).toBe(Math.min(n,100));
    expect([...d]).toEqual([...d].sort((x,y)=>x-y));expect(d.every(i=>keep.includes(i))).toBe(true);
    const s=downsample(a,keep,50,7);expect(Math.max(...[...s].reduce((m,i)=>m.set(Math.floor(a.start[i]/50),(m.get(Math.floor(a.start[i]/50))??0)+1),new Map<number,number>()).values())).toBe(7);
    const few=mk([{start:5,cigar:'10M'},{start:7,cigar:'10M'}]);expect([...downsample(few,all(few))]).toEqual([0,1]);
  });
  it('keeps the same reads for overlapping windows',async()=>{
    const f=bam('amp'),a=await f.read('chr1',10000,11200,{budget:budget()}),b=await f.read('chr1',10650,12000,{budget:budget()});
    const names=(r:ReadBatch,lo:number,hi:number)=>[...downsample(r,all(r))].filter(i=>r.start[i]>=lo&&r.start[i]<hi).map(i=>name(r,i)+':'+r.start[i]+':'+r.flag[i]).sort();
    // Buckets seen whole by both windows: starts in [10700,11200).
    const x=names(a,10700,11200);expect(x.length).toBe(500);expect(names(b,10700,11200)).toEqual(x);
  });
  it('breaks hash ties of mates by start and flag, not by batch order',()=>{
    const rs:R[]=[{start:3,cigar:'5M',name:'q',flag:99},{start:3,cigar:'5M',name:'q',flag:147},{start:1,cigar:'5M',name:'q',flag:147}];
    const a=mk(rs),b=mk([rs[2],rs[1],rs[0]]),ka=downsample(a,all(a),100,1),kb=downsample(b,all(b),100,1);
    expect([...ka]).toEqual([2]);expect([...kb]).toEqual([0]);
    const c=mk([rs[0],rs[1]]),e=mk([rs[1],rs[0]]);expect(c.flag[downsample(c,all(c),100,1)[0]]).toBe(99);expect(e.flag[downsample(e,all(e),100,1)[0]]).toBe(99);
  });
  it('coverage counts reads before downsampling',async()=>{
    const a=await bam('amp').read('chr1',10000,12000,{budget:budget()}),keep=all(a),d=downsample(a,keep);
    expect(d.length).toBeLessThan(keep.length);
    expect([...coverage(a,keep,10000,12000).depth]).toEqual(want('depth.amp.txt'));
    expect(Math.max(...coverage(a,d,10000,12000).depth)).toBeLessThan(Math.max(...want('depth.amp.txt')));
  });
});

describe('read layout',()=>{
  it('rows never overlap',async()=>{
    const r=await bam('reads').read('chr1',5000,6000,{budget:budget()}),keep=all(r),l=layoutReads(r,keep,undefined,5000);
    expect([...l.idx]).toEqual([...keep]);expect(l.row.length).toBe(keep.length);expect(l.rows).toBe(Math.max(...l.row)+1);
    expect(overlaps(byRow(r,l))).toBe(false);expect(l.mm.read.length).toBe(0);
    const a=await bam('amp').read('chr1',10000,12000,{budget:budget()}),d=downsample(a,all(a)),m=layoutReads(a,d,undefined,10000,{by:'strand',at:11000});
    expect(overlaps(byRow(a,m))).toBe(false);expect(m.rows).toBeGreaterThan(100);
    const e=layoutReads(a,new Uint32Array(0),undefined,0);expect(e.rows).toBe(0);expect(e.idx.length).toBe(0);
  });
  it('packs first-fit and leaves one base between reads of a row',()=>{
    const b=mk([{start:0,cigar:'10M'},{start:5,cigar:'10M'},{start:10,cigar:'10M'},{start:11,cigar:'4M'},{start:15,cigar:'5M'},{start:16,cigar:'5M'}]);
    expect([...layoutReads(b,all(b),undefined,0).row]).toEqual([0,1,2,0,3,0]);
    // Input that is not in start order gets the same rows.
    const u=mk([{start:10,cigar:'10M'},{start:0,cigar:'10M'},{start:5,cigar:'10M'}]);expect([...layoutReads(u,all(u),undefined,0).row]).toEqual([2,0,1]);
  });
  it('sort by base at the center puts A, C, G, T rows in that order',()=>{
    const b=mk([{start:0,cigar:'9M',seq:'AAAATAAAA'},{start:1,cigar:'9M',seq:'AAAGAAAAA'},{start:2,cigar:'2M3D4M',seq:'AAAAAA'},{start:3,cigar:'9M',seq:'ACAAAAAAA'},{start:4,cigar:'9M',seq:'AAAAAAAAA'},{start:4,cigar:'9M',seq:'NAAAAAAAA'},{start:4,cigar:'9M',seq:''},{start:20,cigar:'5M'},{start:4,cigar:'1M2I3M',seq:'TTTAAA'}]);
    const l=layoutReads(b,all(b),undefined,0,{by:'base',at:4}),order=[...l.idx].map((r,k)=>[l.row[k],r]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);
    // A (4), C (3), G (1), T (0, then 8), other (5 N, 6 no SEQ), deletion (2); read 7 does not cover and packs into row 0.
    expect([...l.row]).toEqual([3,2,7,1,0,5,6,0,4]);expect(order.slice(0,2).sort()).toEqual([4,7]);expect(l.rows).toBe(8);
    expect(overlaps(byRow(b,l))).toBe(false);
    // A '=' base sorts as the reference base, or as an other base without a reference.
    const q=mk([{start:0,cigar:'3M',seq:'T=T'},{start:0,cigar:'3M',seq:'TGT'},{start:0,cigar:'3M',seq:'TAT'}]);
    expect([...layoutReads(q,all(q),'nnnC',-2,{by:'base',at:1}).row]).toEqual([1,2,0]);expect([...layoutReads(q,all(q),undefined,0,{by:'base',at:1}).row]).toEqual([2,1,0]);
  });
  it('sort by strand puts forward first and MAPQ sorts descending',()=>{
    const b=mk([{start:0,cigar:'9M',flag:16,mapq:10},{start:1,cigar:'9M',flag:0,mapq:30},{start:2,cigar:'9M',flag:16,mapq:60},{start:3,cigar:'9M',flag:0,mapq:20},{start:30,cigar:'9M',flag:0,mapq:0}]);
    expect([...layoutReads(b,all(b),undefined,0,{by:'strand',at:5}).row]).toEqual([2,0,3,1,0]);
    expect([...layoutReads(b,all(b),undefined,0,{by:'mapq',at:5}).row]).toEqual([3,1,0,2,0]);
    expect([...layoutReads(b,all(b),undefined,0,{by:'mapq',at:500}).row]).toEqual([0,1,2,3,0]);
  });
  it('rowFit under Auto: 10 px on a 12 px pitch, then the pitch that fills, then 1 px rows',()=>{
    const f=(r:number,a:number,m?:'auto'|10|4|1)=>{const {px,pitch,hidden}=rowFit(r,a,m);return [px,pitch,hidden];};
    expect(f(11,142)).toEqual([10,12,0]);expect(f(12,142)).toEqual([10,11,0]);expect(f(33,142)).toEqual([3,4,0]);expect(f(15,142)).toEqual([8,9,0]);
    expect(f(47,142)).toEqual([2,3,0]);expect(f(71,142)).toEqual([2,2,0]);expect(f(72,142)).toEqual([1,1,0]);expect(f(200,142)).toEqual([1,1,58]);expect(f(0,0)).toEqual([10,12,0]);expect(f(5,0)).toEqual([1,1,5]);
  });
  it('rowFit with a fixed height keeps the pitch 12, 5 or 1 and hides the rows past the track',()=>{
    const f=(r:number,a:number,m:10|4|1)=>{const {px,pitch,hidden}=rowFit(r,a,m);return [px,pitch,hidden];};
    expect(f(33,142,10)).toEqual([10,12,22]);expect(f(33,142,4)).toEqual([4,5,5]);expect(f(33,142,1)).toEqual([1,1,0]);expect(f(10,200,10)).toEqual([10,12,0]);expect(f(40,200,4)).toEqual([4,5,0]);expect(f(300,200,1)).toEqual([1,1,100]);
  });
  it('mismatches, insertions, deletions and soft clips land at reference positions',()=>{
    //            clip  M 100..109  ins  M 110..119  del 120..122  M 123..132
    const seq='TTTTT'+'ACGTACGTAC'+'GG'+'ACGTACGTAC'+'ACGTACGTAC',ref='NN'+'ACGTACGTAC'+'ACGTACGTAC'+'TTT'+'ACGTACGTAC'+'NN';
    const hit=seq.split('');hit[5+3]='A';hit[5+10+2+9]='g';hit[5+10+2+10+0]='N';hit[36]='T';
    const b=mk([{start:50,cigar:'4M'},{start:100,cigar:'5S10M2I10M3D10M',seq:hit.join('')},{start:100,cigar:'3H4=1X2N3M4S2H',seq:'ACGTT'+'TAC'+'AAAA'},{start:98,cigar:'40M',seq:''},{start:90,cigar:'12M',seq:'C'.repeat(12)}]);
    expect(b.end[1]).toBe(133);
    const l=layoutReads(b,Uint32Array.of(1,2,3,4),ref.toLowerCase(),98);
    const rows=(x:{read:Uint32Array;pos:Int32Array},v:Uint8Array|Int32Array)=>[...x.read].map((r,k)=>[r,x.pos[k],v[k]]);
    expect(rows(l.mm,l.mm.base)).toEqual([[0,103,1],[0,119,3],[0,123,5],[0,132,4],[1,104,4],[3,100,2]]);
    expect(rows(l.ins,l.ins.len)).toEqual([[0,110,2]]);
    expect(rows(l.del,l.del.len)).toEqual([[0,120,3]]);
    expect(rows(l.skip!,l.skip!.len)).toEqual([[1,105,2]]);
    expect(rows(l.clip,l.clip.len)).toEqual([[0,95,5],[1,110,4]]);
    expect([...l.idx]).toEqual([1,2,3,4]);
    // Without a reference only X operations give mismatches.
    const n=layoutReads(b,Uint32Array.of(1,2),undefined,98);expect(rows(n.mm,n.mm.base)).toEqual([[1,104,4]]);expect(n.ins.len[0]).toBe(2);
  });
});

describe('features',()=>{
  const F=(id:string,start:number,end:number):Feature=>({id,contig:'chr1',start,end,strand:1,type:'gene',name:id,attrs:{},parts:[],children:[]});
  const B=(start:number,end:number,name?:string):BedRecord=>({contig:'chr1',start,end,strand:0,extra:{},...(name===undefined?{}:{name})});
  it('features keep their rows across windows',()=>{
    const c=new Map<string,number>(),a=F('a',0,100),b=F('b',50,150),d=F('d',120,300),e=F('e',160,400),g=F('g',0,40);
    expect([...layoutFeatures([a,b,d],c,'expanded')]).toEqual([0,1,0]);
    // Window 2 has no `a`: b and d keep their rows, e takes the first free one.
    expect([...layoutFeatures([b,d,e],c,'expanded')]).toEqual([1,0,1]);
    expect([...layoutFeatures([e,g,d],c,'expanded')]).toEqual([1,0,0]);
    expect(Object.fromEntries(c)).toEqual({a:0,b:1,d:0,e:1,g:0});
    // Unsorted input is placed in start order.
    expect([...layoutFeatures([F('z',10,20),F('y',0,15),F('x',20,30)],new Map(),'expanded')]).toEqual([1,0,0]);
  });
  it('re-places a cached feature whose row is taken and updates the cache',()=>{
    const c=new Map<string,number>(),a=F('a',90,110),b=F('b',108,150);
    layoutFeatures([a],c,'expanded');layoutFeatures([b],c,'expanded');expect(c.get('b')).toBe(0);
    expect([...layoutFeatures([a,b],c,'expanded')]).toEqual([0,1]);expect(c.get('b')).toBe(1);expect(c.get('a')).toBe(0);
  });
  it('keys BED records by contig, start, end and name',()=>{
    const c=new Map<string,number>();
    expect([...layoutFeatures([B(0,10,'x'),B(5,20),B(5,20,'y')],c,'expanded')]).toEqual([0,1,2]);
    expect([...c.keys()]).toEqual(['chr1:0:10:x','chr1:5:20:','chr1:5:20:y']);
    expect([...layoutFeatures([],c,'expanded')]).toEqual([]);
    // Records with the same key keep their rows on the next call; a zero-length record still takes room.
    const d=new Map<string,number>(),dup=[B(0,10,'x'),B(0,10,'x'),B(5,5,'p')];
    expect([...layoutFeatures(dup,d,'expanded')]).toEqual([0,1,2]);expect([...layoutFeatures(dup,d,'expanded')]).toEqual([0,1,2]);expect([...d.keys()]).toEqual(['chr1:0:10:x','chr1:0:10:x#1','chr1:5:5:p']);
  });
  it('collapsed uses one row',()=>{
    const c=new Map<string,number>([['b',3]]);
    expect([...layoutFeatures([F('a',0,100),F('b',50,150)],c,'collapsed')]).toEqual([0,0]);expect(Object.fromEntries(c)).toEqual({b:3});
  });
  it('density applies above 5,000 features or when rows exceed the fit',()=>{
    expect(chooseMode(5000,3,10,'expanded')).toBe('expanded');expect(chooseMode(5001,3,10,'expanded')).toBe('density');
    expect(chooseMode(10,11,10,'expanded')).toBe('density');expect(chooseMode(10,10,10,'expanded')).toBe('expanded');
    expect(chooseMode(10,1,10,'collapsed')).toBe('collapsed');expect(chooseMode(5001,1,10,'collapsed')).toBe('density');expect(chooseMode(10,30,10,'collapsed')).toBe('collapsed');
    expect(chooseMode(1,1,10,'density')).toBe('density');expect(chooseMode(1,1,10,'')).toBe('expanded');
  });
  it('density counts the features that overlap each bin',()=>{
    const d=density(Int32Array.of(0,10,25,95,-50,200,40),Int32Array.of(10,30,26,300,5,210,40),0,100,10);
    expect([...d]).toEqual([2,1,2,0,1,0,0,0,0,1]);
    expect([...density(new Int32Array(0),new Int32Array(0),0,100,4)]).toEqual([0,0,0,0]);
    expect(density(Int32Array.of(1),Int32Array.of(2),0,0,0).length).toBe(0);
    expect([...density(Int32Array.of(3),Int32Array.of(4),0,4,8)]).toEqual([0,0,0,0,0,0,1,1]);
  });
  it('density keeps an item that ends or starts on a bin boundary out of the next bin',()=>{
    const hit=(v:Float32Array)=>[...v].flatMap((y,x)=>y?[[x,y]]:[]);
    // 110 bins over [0,1000): bin 11 starts at 100. 122 bins: bin 61 starts at 500.
    expect(hit(density(Int32Array.of(100),Int32Array.of(110),0,1000,110))).toEqual([[11,1],[12,1]]);
    expect(hit(density(Int32Array.of(495),Int32Array.of(500),0,1000,122))).toEqual([[60,1]]);
    expect(hit(density(Int32Array.of(495,500),Int32Array.of(500,505),0,1000,122))).toEqual([[60,1],[61,1]]);
  });
  it('lays out nothing above 5,000 features',()=>{
    const many=(n:number)=>Array.from({length:n},(_,i)=>F('f'+i,i,i+5)),c=new Map<string,number>();
    expect(Math.max(...layoutFeatures(many(5001),c,'expanded'))).toBe(0);expect(c.size).toBe(0);
    expect(Math.max(...layoutFeatures(many(5000),c,'expanded'))).toBe(4);expect(c.size).toBe(5000);
  });
});

describe('variants',()=>{
  it('variantArrays gives start, end and class code',()=>{
    const V=(start:number,end:number,cls:VcfRecord['cls']):VcfRecord=>({contig:'chr1',pos:start+1,id:'.',ref:'A',alt:['C'],qual:null,filter:'.',info:{},start,end,cls,samples:''});
    const a=variantArrays([V(5,6,'snv'),V(7,9,'mnv'),V(9,10,'ins'),V(10,14,'del'),V(20,900,'sv'),V(30,31,'bnd')]);
    expect([...a.start]).toEqual([5,7,9,10,20,30]);expect([...a.end]).toEqual([6,9,10,14,900,31]);expect([...a.cls]).toEqual([0,1,2,3,4,5]);
    expect(VARIANT_CLASSES).toEqual(['snv','mnv','ins','del','sv','bnd']);expect(variantArrays([]).cls.length).toBe(0);
  });
});

describe('signal',()=>{
  const bins=(r:[number,number,number,number?,number?][]):SignalBins=>({start:Int32Array.from(r,x=>x[0]),end:Int32Array.from(r,x=>x[1]),mean:Float32Array.from(r,x=>x[2]),min:Float32Array.from(r,x=>x[3]??x[2]),max:Float32Array.from(r,x=>x[4]??x[2]),zoom:0});
  it('summarize gives mean, max and min per pixel, with negative values',()=>{
    const s=bins([[0,10,2],[10,15,-4],[15,20,6],[30,40,-1,-5,3],[90,200,7]]);
    // 10 px of 10 bp over [0,100).
    expect([...summarize(s,0,100,10,'mean')]).toEqual([2,1,NaN,-1,NaN,NaN,NaN,NaN,NaN,7]);
    expect([...summarize(s,0,100,10,'max')]).toEqual([2,6,NaN,3,NaN,NaN,NaN,NaN,NaN,7]);
    expect([...summarize(s,0,100,10,'min')]).toEqual([2,-4,NaN,-5,NaN,NaN,NaN,NaN,NaN,7]);
  });
  it('summarize handles pixels narrower than a bin, empty input and bins outside the window',()=>{
    const s=bins([[0,2,-3],[2,4,5],[50,60,9]]);
    expect([...summarize(s,1,3,4,'mean')]).toEqual([-3,-3,5,5]);expect([...summarize(s,1,3,4,'min')]).toEqual([-3,-3,5,5]);
    expect([...summarize(bins([]),0,10,3,'max')]).toEqual([NaN,NaN,NaN]);
    expect(summarize(s,0,10,0,'mean').length).toBe(0);expect([...summarize(s,10,10,2,'mean')]).toEqual([NaN,NaN]);
    // A weighted mean: 2.5 bp per pixel over [0,5).
    const w=summarize(bins([[0,2,2],[2,5,6]]),0,5,2,'mean');expect(w[0]).toBeCloseTo((2*2+0.5*6)/2.5,5);expect(w[1]).toBe(6);
  });
  it('summarize keeps a bin that ends or starts on a pixel boundary out of the next pixel',()=>{
    const hit=(v:Float32Array)=>[...v].flatMap((y,x)=>y===y?[[x,y]]:[]);
    for(const how of ['mean','max','min'] as const){
      // 110 px over [0,1000): pixel 11 starts at 100, so [100,110) fills pixels 11 and 12 and leaves 10 empty.
      expect(hit(summarize(bins([[100,110,50]]),0,1000,110,how))).toEqual([[11,50],[12,50]]);
      // 122 px: pixel 61 starts at 500, so [495,500) fills pixel 60 only.
      expect(hit(summarize(bins([[495,500,9]]),0,1000,122,how))).toEqual([[60,9]]);
    }
    // The mean weights by overlap: pixel 12 of 110 holds 10/11 bp of [100,110) and 100/11 bp of [110,120).
    const m=summarize(bins([[100,110,50],[110,120,6]]),0,1000,110,'mean');expect(m[10]).toBeNaN();expect(m[11]).toBe(50);expect(m[12]).toBeCloseTo((10*50+90*6)/100,4);expect(m[13]).toBe(6);
  });
});

describe('track data types',()=>{
  it('narrows by type',()=>{
    expectTypeOf<Extract<TrackData,{type:'sequence'}>>().toEqualTypeOf<SequenceData>();
    expectTypeOf<TrackData['type']>().toEqualTypeOf<'alignment'|'feature'|'variant'|'signal'|'sequence'|'hic'>();
    expectTypeOf<TrackData['truncated']>().toEqualTypeOf<boolean>();
  });
});

const SV='tests/fixtures/browser/svs/',planted=JSON.parse(readFileSync(SV+'planted.json','utf8')),svText=readFileSync(SV+'svs.vcf','utf8'),peText=readFileSync(SV+'svs.bedpe','utf8');
const enc=(t:string)=>new TextEncoder().encode(t),vall=async()=>{const v=new VcfReader(enc(svText));return [...await v.records('chr1',0,1e6),...await v.records('chr2',0,1e6)];};
const vrec=async(id:string)=>(await vall()).find(r=>r.id===id)!;
const brow=async(line:string,contig:string,all=true)=>new BedpeReader(enc(`#h\n${line}\n`)).records(contig,0,1e6,{all});
const bfeet=(e:ReturnType<typeof endsOf>)=>e&&[e.a.at,...(e.b?[e.b.at]:[])].sort((x,y)=>x-y);
describe('arc ends',()=>{
  it('puts the feet of every planted svs.vcf record where planted.json does',async()=>{
    const all=await vall();expect(all.length).toBe(planted.vcf.length);
    for(const p of planted.vcf){
      const r=all.find(x=>x.id===p.id)!,e=endsOf(r);
      if(p.arc===null){expect(e,p.id).toBeUndefined();continue;}
      expect(e?.c,p.id).toBe(p.arc);expect(bfeet(e),p.id).toEqual([...p.feet].sort((x:number,y:number)=>x-y));
      if(p.single)expect(e?.open).toBe(p.single);else expect(e?.open).toBeUndefined();
      expect(e?.a.contig).toBe(p.contig);
    }
  });
  it('puts BEDPE feet by the strand table, and the midpoint for "."',async()=>{
    const f=async(s1:string,s2:string)=>{const [r]=await brow(`chr1\t100\t110\tchr1\t500\t520\tn\t.\t${s1}\t${s2}`,'chr1',false);return bfeet(endsOf(r));};
    expect(await f('+','+')).toEqual([110,520]);expect(await f('+','-')).toEqual([110,500]);
    expect(await f('-','+')).toEqual([100,520]);expect(await f('-','-')).toEqual([100,500]);
    expect(await f('.','.')).toEqual([105,510]);expect(await f('.','+')).toEqual([105,520]);
    const [z]=await brow('chr1\t300\t300\tchr1\t900\t910\tz\t.\t+\t-','chr1',false);expect(bfeet(endsOf(z))).toEqual([301,900]);
    const [w]=await brow('chr1\t300\t300\tchr1\t900\t910\tz\t.\t-\t-','chr1',false);expect(bfeet(endsOf(w))).toEqual([300,900]);
    const two=await brow('chr1\t100\t110\tchr2\t500\t520\tn\t.\t+\t-','chr2');expect(two).toHaveLength(1);
    const e=endsOf(two[0])!;expect(e.a).toEqual({contig:'chr2',at:500});expect(e.b).toEqual({contig:'chr1',at:110});
  });
  it('gives both lines of each pair one key, with or without MATEID, and the BEDPE row the key of the VCF pair dl1/dl2',async()=>{
    for(const [x,y] of [['fA1','fA2'],['fB1','fB2'],['fC1','fC2'],['fD1','fD2'],['far1','far2'],['x1','x2'],['dl1','dl2']])expect(endsOf(await vrec(x))!.key,x).toBe(endsOf(await vrec(y))!.key);
    const l=(await vall()).filter(r=>r.id==='fA1'||r.id==='fA2').map(r=>({...r,sv:{...r.sv,mateId:undefined}}));expect(endsOf(l[0])!.key).toBe(endsOf(l[1])!.key);
    const row=peText.split('\n').find(l=>l.startsWith('chr1\t999\t1000'))!,[b1,b2]=await brow(row,'chr1');
    expect(b1.pos).not.toBe(b2.pos);expect(endsOf(b1)!.key).toBe(endsOf(b2)!.key);expect(endsOf(b1)!.key).toBe(endsOf(await vrec('dl1'))!.key);
    expect(bfeet(endsOf(b1))).toEqual([1000,5000]);
  });
  it('keeps 2 keys for a <DEL> and a breakend pair with equal feet',async()=>{
    const d=(await vrec('del1')),b={...(await vrec('dl1')),contig:'chr1',pos:3000,mate:{contig:'chr1',pos:3501,lead:true,right:true}};
    expect(bfeet(endsOf(d))).toEqual(bfeet(endsOf(b)));expect(endsOf(d)!.key).not.toBe(endsOf(b)!.key);
  });
  it('matches a mate named 1 to chr1 by normContig',async()=>{
    const a=endsOf(await vrec('alias'))!,r=await vrec('alias'),same={...r,mate:{...r.mate!,contig:'chr1'}};
    expect(a.b!.contig).toBe('1');expect(a.key).toBe(endsOf(same)!.key);
    const [v]=await brow('1\t999\t1000\tchr1\t5000\t5001\tn\t.\t+\t-','chr1',false),[u]=await brow('chr1\t999\t1000\tchr1\t5000\t5001\tn\t.\t+\t-','chr1',false);
    expect(endsOf(v)!.key).toBe(endsOf(u)!.key);
  });
  it('gives no ends for a 1-base symbolic span, CNV, INS, a one-anchor BEDPE row and a bracket that does not parse',async()=>{
    expect(endsOf(await vrec('delneg'))).toBeUndefined();expect(endsOf(await vrec('ins1'))).toBeUndefined();expect(endsOf(await vrec('ins2'))).toBeUndefined();
    const t=await vrec('del1');expect(endsOf({...t,end:t.start+2})).toBeUndefined();expect(endsOf({...t,end:t.start+3})).toBeDefined();
    expect(endsOf({...t,sv:{type:'CNV'}})).toBeUndefined();expect(endsOf({...t,sv:{type:'DEL:ME:ALU'}})!.c).toBe('del');
    const half=await brow('chr1\t17000\t17100\t.\t-1\t-1\thalf\t5\t+\t.','chr1');expect(half).toHaveLength(1);expect(endsOf(half[0])).toBeUndefined();
    const plain=(await vrec('nomate')),bad={...plain,mate:undefined};expect(endsOf(bad)).toBeUndefined();
  });
  it('reads the strands of the 3 figure 1 pairs alike from both lines',async()=>{
    const s=async(id:string)=>strands((await vrec(id)).mate!)!;
    expect([await s('fA1'),await s('fC1'),await s('fB1'),await s('fB2'),await s('fD1'),await s('fD2')]).toEqual(['+ -','- +','+ +','+ +','- -','- -']);
    for(const [x,y] of [['fA1','fA2'],['fB1','fB2'],['fC1','fC2'],['fD1','fD2']])expect((await s(y)).split(' ').reverse().join(' ')).toBe(await s(x));
    const m=(lead?:boolean,right?:boolean)=>({contig:'c',pos:1,...(lead===undefined?{}:{lead}),...(right===undefined?{}:{right})});
    expect(strands(m(true))).toBe('+ .');expect(strands(m(undefined,true))).toBe('. -');expect(strands(m())).toBeUndefined();
  });
  it('writes the 4 join texts',()=>{
    const m=(lead?:boolean,right?:boolean)=>({contig:'2',pos:321682,...(lead===undefined?{}:{lead}),...(right===undefined?{}:{right})});
    expect(joinText(m(true,true),'2:321,682')).toBe('after this base: 2:321,682 and the bases to its right');
    expect(joinText(m(true,false),'2:321,682')).toBe('after this base: 2:321,682 and the bases to its left, reverse complemented');
    expect(joinText(m(false,false),'2:321,682')).toBe('before this base: 2:321,682 and the bases to its left');
    expect(joinText(m(false,true),'2:321,682')).toBe('before this base: 2:321,682 and the bases to its right, reverse complemented');
    expect(joinText(m(undefined,true),'x')).toBeUndefined();expect(joinText(m(true),'x')).toBeUndefined();
  });
  it('lays out the variant rows at 24, 34, 40, 50, 70 and 88 px',()=>{
    expect([24,34,40,50,70,88].map(h=>variantRows(h,true))).toEqual([{band:0,mark:12,free:24},{band:12,mark:23,free:34},{band:18,mark:29,free:40},{band:28,mark:39,free:50},{band:40,mark:51,free:62},{band:40,mark:51,free:62}]);
    expect(variantRows(70,false)).toEqual({band:0,mark:35,free:70});expect([ARC_MAX,BAND_MAX,STRIP,BAND_H_MIN]).toEqual([500,40,22,34]);
  });
});
