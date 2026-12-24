// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import type {ReadBatch} from '../src/formats/bam';
import {LIGHT as c,readColors} from '../src/browser/colors';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {coverage,downsample,keepReads,layoutReads} from '../src/browser/data/alignment';
import {insertRange,orient,paired,pairClass} from '../src/browser/data/pairs';
import type {AlignmentData,Coverage,ReadGroup} from '../src/browser/data/types';
import {groupLabel} from '../src/browser/draw/alignment';
import {TrackHost} from '../src/browser/host';
import type {FetchJob} from '../src/browser/host-util';
import {drawTrack,type DrawOpts,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {cleanState,readHash,writeHash} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder(),td=new TextDecoder();
const OPS='MIDNSHP=X';
interface R{start:number;cigar:string;seq?:string;flag?:number;mapq?:number;name?:string;mref?:number;mpos?:number;tlen?:number}
/** A ReadBatch from SAM-like fields; `seq` defaults to C for every query base, and a read has no mate without `mref`. */
const mkb=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],nm:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),tags:new Uint8Array(0),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;b.mateRef[i]=r.mref??-1;b.matePos[i]=r.mpos??-1;b.tlen[i]=r.tlen??0;
    sq.push(...te.encode(r.seq??'C'.repeat(q)));nm.push(...te.encode(r.name??'r'+i));
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:new Uint8Array(sq.length).fill(255),names:Uint8Array.from(nm)};
};
/** The 2 mates of a pair on contig 0: the left one forward and first (99), the right one reverse and second (147), each `len` bases. */
const pair=(name:string,s1:number,s2:number,o:{len?:number;f1?:number;f2?:number;seq1?:string;seq2?:string;q2?:number;mref?:number}={}):R[]=>{
  const len=o.len??20,t=s2+len-s1;
  return [{name,start:s1,cigar:len+'M',flag:o.f1??99,mref:o.mref??0,mpos:s2,tlen:t,seq:o.seq1},{name,start:s2,cigar:len+'M',flag:o.f2??147,mref:o.mref??0,mpos:s1,tlen:-t,seq:o.seq2,mapq:o.q2}];
};
const all=(b:ReadBatch)=>keepReads(b,{hideSecondary:false,hideSupplementary:false,minMapq:0});
const name=(b:ReadBatch,i:number)=>td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1]));
const P0={tid:0};

describe('pairs: downsampling',()=>{
  it('pair downsampling keeps or drops both mates',()=>{
    // 300 pairs whose left mates start in bucket 0 and whose right mates start in bucket 3.
    const rs=Array.from({length:300},(_,i)=>pair('p'+i,i%100,300+(i*7)%100)).flat(),b=mkb(rs),ds=downsample(b,all(b),100,100,0);
    const by=new Map<string,number>();for(const i of ds)by.set(name(b,i),(by.get(name(b,i))??0)+1);
    expect(ds.length).toBe(100);expect(by.size).toBe(50);expect([...by.values()].every(n=>n===2)).toBe(true);expect([...ds]).toEqual([...ds].sort((x,y)=>x-y));
    // A window that holds only the right mates keeps the same names: each mate gives the key of its pair.
    const right=mkb(rs.filter(r=>r.start>=300)),dr=downsample(right,all(right),100,100,0);
    expect(dr.length).toBe(50);expect([...dr].map(i=>name(right,i)).sort()).toEqual([...by.keys()].sort());
    // The batch order does not change the choice.
    const rev=mkb([...rs].reverse()),dv=downsample(rev,all(rev),100,100,0);expect([...new Set([...dv].map(i=>name(rev,i)))].sort()).toEqual([...by.keys()].sort());
    // Without `tid` the mates are chosen one by one, by their own start.
    const old=downsample(b,all(b));expect(old.length).toBe(200);
  });
  it('a bucket keeps whole units, so it may end at max plus 1',()=>{
    const rs=[...Array.from({length:99},(_,i)=>({start:i,cigar:'5M',name:'s'+i})),...pair('p',10,40),...pair('q',11,41)],b=mkb(rs),ds=downsample(b,all(b),100,100,0);
    // 99 single reads and 2 pairs in bucket 0: the reads kept from it number 100 or 101, and each pair is whole or gone.
    const names=[...ds].map(i=>name(b,i)),n=(x:string)=>names.filter(y=>y===x).length;
    expect([0,2]).toContain(n('p'));expect([0,2]).toContain(n('q'));expect(n('p')+n('q')).toBeLessThanOrEqual(2);expect([100,101]).toContain(ds.length);
  });
  it('single-end reads and reads with 0x8 keep the release 1 choice with tid (Review Focus 7)',()=>{
    const single=mkb(Array.from({length:400},(_,i)=>({start:i%200,cigar:'10M',name:'n'+(i*13)%400,flag:i%2?16:0})));
    expect([...downsample(single,all(single),100,100,0)]).toEqual([...downsample(single,all(single))]);expect(downsample(single,all(single)).length).toBe(200);
    // Mate unmapped (0x8), and a mate on another contig: bucketed by their own start, one read each.
    const lone=mkb(Array.from({length:300},(_,i)=>({start:i%100,cigar:'10M',name:'m'+i,flag:i%2?73:65,mref:i%2?0:1,mpos:i%2?i%100:5000})));
    expect([...downsample(lone,all(lone),100,100,0)]).toEqual([...downsample(lone,all(lone))]);expect(downsample(lone,all(lone),100,100,0).length).toBe(100);
    const mates=mkb([{start:3,cigar:'5M',name:'q',flag:0},{start:3,cigar:'5M',name:'q',flag:16},{start:1,cigar:'5M',name:'q',flag:16}]);
    expect([...downsample(mates,all(mates),100,1,0)]).toEqual([...downsample(mates,all(mates),100,1)]);
  });
});

describe('pairs: secondary and supplementary reads are never pair units (C27)',()=>{
  it('paired is true for 0x1 with 0x8, 0x100 and 0x800 clear',()=>{
    expect([1,3,65,129,99,147].map(paired)).toEqual([true,true,true,true,true,true]);expect([0,8,9,0x101,0x801,0x901,0x100,0x800].map(paired)).toEqual([false,false,false,false,false,false,false,false]);
  });
  it('downsample counts a supplementary read with 0x1 and a mate on the contig as a unit of 1',()=>{
    // 3 reads in one bucket with a limit of 3: a unit of 2 each would keep 2, a unit of 1 keeps all 3.
    const sup=mkb(['a','b','c'].map((n,i)=>({name:n,start:10+i,cigar:'20M',flag:0x801,mref:0,mpos:200+i,tlen:210})));
    expect(downsample(sup,all(sup),100,3,0)).toHaveLength(3);
    // The same reads as primary mates of pairs are units of 2.
    const prim=mkb(['a','b','c'].map((n,i)=>({name:n,start:10+i,cigar:'20M',flag:99,mref:0,mpos:200+i,tlen:210})));expect(downsample(prim,all(prim),100,3,0)).toHaveLength(2);
  });
  it('pairClass is quiet and layout makes no mate or stub for a secondary or supplementary read with 0x1',()=>{
    for(const f of [0x101,0x801,0x103]){
      const rs=pair('p',0,50,{f1:f|0x40,f2:f|0x80|0x10}),b=mkb(rs),L=layoutReads(b,all(b),undefined,0,undefined,undefined,undefined,P0);
      expect([pairClass(b,0,0),pairClass(b,1,0)],String(f)).toEqual(['quiet','quiet']);expect([...L.mate!]).toEqual([-1,-1]);expect([...L.stub!]).toEqual([0,0]);
    }
    const ok=mkb(pair('p',0,50)),L=layoutReads(ok,all(ok),undefined,0,undefined,undefined,undefined,P0);expect([...L.mate!]).toEqual([1,0]);
  });
  it('insertRange keeps its own mask: 0x2 with 0x100 and 0x800 clear, whatever 0x8 says',()=>{
    const rs:R[]=Array.from({length:1000},(_,i)=>({name:'p'+i,start:0,cigar:'10M',flag:0x3,tlen:100+i,mref:0,mpos:0}));
    for(let i=0;i<50;i++)rs.push({name:'s'+i,start:0,cigar:'10M',flag:i%2?0x103:0x803,tlen:99999,mref:0,mpos:0});
    expect(insertRange(mkb(rs))).toEqual({min:104,max:1094,n:1000});
  });
});

describe('pairs: orient, insertRange and pairClass',()=>{
  it('orient',()=>{
    expect(orient(99,100,300)).toBe('LR');expect(orient(147,300,100)).toBe('LR');
    // A reverse leftmost mate with a forward mate.
    expect(orient(81,100,300)).toBe('RL');expect(orient(161,300,100)).toBe('RL');
    expect(orient(65,100,300)).toBe('LL');expect(orient(129,300,100)).toBe('LL');expect(orient(113,100,300)).toBe('RR');expect(orient(177,300,100)).toBe('RR');
    // Equal positions: the 0x40 mate is the leftmost.
    expect(orient(99,100,100)).toBe('LR');expect(orient(147,100,100)).toBe('LR');expect(orient(83,100,100)).toBe('RL');expect(orient(163,100,100)).toBe('RL');
  });
  const tl=(rs:[number,number][])=>({n:rs.length,flag:Uint16Array.from(rs,r=>r[0]),tlen:Int32Array.from(rs,r=>r[1])}) as unknown as ReadBatch;
  it('insertRange',()=>{
    const both=(n:number)=>Array.from({length:n},(_,i)=>[[99,i+1],[147,-(i+1)]] as [number,number][]).flat();
    expect(insertRange(tl(both(1000)))).toEqual({min:5,max:995,n:1000});expect(insertRange(tl(both(999)))).toBeUndefined();
    // Reads without 0x2, and mates with TLEN of 0 or below, are not counted; neither are secondary and supplementary reads.
    expect(insertRange(tl([...both(999),[97,500],[99,0],[147,-500],[99+256,500],[99+2048,500]]))).toBeUndefined();
    expect(insertRange(tl([...both(999).reverse(),[99,2000]]))).toEqual({min:5,max:995,n:1000});
    expect(insertRange(tl(Array.from({length:1200},()=>[99,350] as [number,number])))).toEqual({min:350,max:350,n:1200});
  });
  it('pairClass',()=>{
    const b=mkb([...pair('a',0,330),...pair('s',0,180),...pair('l',0,980),...pair('rl',0,330,{f1:81,f2:161}),...pair('ll',0,330,{f1:65,f2:129}),...pair('rr',0,330,{f1:113,f2:177}),...pair('oc',0,3000,{f1:65,f2:129,mref:1}),
      {start:0,cigar:'20M',flag:0},{start:0,cigar:'20M',flag:73,mref:0,mpos:0},{start:0,cigar:'20M',flag:97,mref:0,mpos:300,tlen:0},{start:0,cigar:'20M',flag:65}]),r={min:250,max:450};
    const cls=(q?:{min:number;max:number})=>Array.from({length:b.n},(_,i)=>pairClass(b,i,0,q));
    expect(cls(r)).toEqual(['quiet','quiet','short','short','long','long','rl','rl','ll','ll','rr','rr','other','other','quiet','quiet','quiet','quiet']);
    // A read with 0x1 and no mate contig (RNEXT *) is quiet, as the layout gives it no stub. No range leaves size quiet.
    expect(cls()).toEqual(['quiet','quiet','quiet','quiet','quiet','quiet','rl','rl','ll','ll','rr','rr','other','other','quiet','quiet','quiet','quiet']);
    expect([...layoutReads(b,all(b),undefined,0,undefined,undefined,undefined,P0).stub!].slice(-1)).toEqual([0]);
    // The limits are inside the range.
    expect(pairClass(mkb(pair('e',0,230)),0,0,r)).toBe('quiet');expect(pairClass(mkb(pair('e',0,229)),0,0,r)).toBe('short');expect(pairClass(mkb(pair('e',0,430)),0,0,r)).toBe('quiet');expect(pairClass(mkb(pair('e',0,431)),0,0,r)).toBe('long');
  });
});

describe('pairs: layout',()=>{
  const lay=(b:ReadBatch,idx=all(b),o:{sort?:{by:'base'|'strand'|'mapq';at:number};group?:{at:number;kind:'base'|'ins'|'del'};keep?:Uint32Array;ref?:string}={})=>layoutReads(b,idx,o.ref,0,o.sort,o.group,o.keep,P0);
  it('packs a pair on one row',()=>{
    // A spans 0 to 250. B (60 to 170) starts before C (100 to 150) and crosses it, so each unit has a row.
    const b=mkb([...pair('A',0,230),{start:100,cigar:'50M',name:'C'},...pair('B',60,150)]),L=lay(b);
    expect([...L.row]).toEqual([0,0,2,1,1]);expect([...L.mate!]).toEqual([1,0,-1,4,3]);expect([...L.stub!]).toEqual([0,0,0,0,0]);expect(L.rows).toBe(3);
    // Without `pairs` each read packs alone and the layout has no mates.
    const old=layoutReads(b,all(b),undefined,0);expect([...old.row]).toEqual([0,0,0,0,1]);expect(old.mate).toBeUndefined();expect(old.stub).toBeUndefined();
    // A pair that starts where another unit of the row ends needs a free base, as a read does.
    const t=mkb([...pair('A',0,40),...pair('B',60,100),...pair('D',121,160)]);expect([...lay(t).row]).toEqual([0,0,1,1,0,0]);
    // Batch order does not matter: the right mate first.
    const r=mkb([pair('A',0,230)[1],pair('A',0,230)[0]]),R=lay(r,Uint32Array.from([0,1]));expect([...R.row]).toEqual([0,0]);expect([...R.mate!]).toEqual([1,0]);
  });
  it('joins mates only on one contig, both primary, and by name and position',()=>{
    const b=mkb([...pair('A',0,100,{mref:1}),...pair('B',0,100,{f2:147+256}),...pair('D',0,100,{f2:147+2048}),{...pair('E',0,100)[0]},{...pair('F',0,100)[1]},{...pair('G',0,100)[0],mpos:500},pair('G',0,100)[1]]),L=lay(b);
    expect([...L.mate!]).toEqual(new Array(b.n).fill(-1));
    // Mate on another contig: toward the 3' end. Secondary and supplementary reads draw alone, without a stub; their mates point at them. A mate that is not in the batch: toward its position.
    expect([...L.stub!]).toEqual([1,-1, 1,0, 1,0, 1,-1, 1,-1]);
  });
  it('gives a stub toward a mate outside the window or removed by a filter',()=>{
    const b=mkb([...pair('A',0,100,{q2:0}),...pair('B',200,300,{f2:147+256}),...pair('D',400,500,{f2:147+2048}),pair('E',700,600,{f1:83,f2:163})[0]]);
    const f=(o:Partial<{hideSecondary:boolean;hideSupplementary:boolean;minMapq:number}>)=>keepReads(b,{hideSecondary:false,hideSupplementary:false,minMapq:0,...o});
    const st=(idx:Uint32Array)=>{const L=lay(b,idx);return [...idx].map((i,k)=>[name(b,i)+(b.flag[i]&64?1:2),L.stub![k],L.mate![k]] as [string,number,number]);};
    expect(st(f({minMapq:10}))).toEqual([['A1',1,-1],['B1',1,-1],['B2',0,-1],['D1',1,-1],['D2',0,-1],['E1',-1,-1]]);
    expect(st(f({hideSecondary:true})).filter(x=>x[0][0]==='B')).toEqual([['B1',1,-1]]);expect(st(f({hideSupplementary:true})).filter(x=>x[0][0]==='D')).toEqual([['D1',1,-1]]);
    // With no filter A joins, and its row holds both mates.
    expect(st(f({})).slice(0,2)).toEqual([['A1',0,1],['A2',0,0]]);
  });
  it('single-end reads and reads with 0x8 lay out alone, without a stub (Review Focus 7)',()=>{
    const b=mkb([{start:0,cigar:'20M',name:'x'},{start:100,cigar:'20M',name:'x',flag:16},{start:200,cigar:'20M',name:'y',flag:73,mref:0,mpos:200},{start:300,cigar:'20M',name:'z',flag:137,mref:0,mpos:300}]),L=lay(b);
    expect([...L.mate!]).toEqual([-1,-1,-1,-1]);expect([...L.stub!]).toEqual([0,0,0,0]);expect([...L.row]).toEqual([...layoutReads(b,all(b),undefined,0).row]);
  });
  const REF='C'.repeat(200),T='CCCCCCCCCCTCCCCCCCCC',T5='CCCCCTCCCCCCCCCCCCCC',lab=(L:{groups?:ReadGroup[]})=>L.groups!.map(g=>groupLabel(g,'base',g.kind==='ref'?'C':undefined));
  it('groups with pairs: a pair joins alt when either mate carries the change, and ref when a mate covers the column without it',()=>{
    // 5 pairs with both mates over column 10 carrying T, 3 pairs with one mate over it, and 4 reference pairs with one mate over it.
    const rs=[...Array.from({length:5},(_,i)=>pair('b'+i,0,5,{seq1:T,seq2:T5})),...Array.from({length:3},(_,i)=>pair('o'+i,0,100,{seq1:T})),...Array.from({length:4},(_,i)=>pair('r'+i,0,100))].flat();
    const b=mkb(rs),L=lay(b,all(b),{group:{at:10,kind:'base'},keep:all(b),ref:REF}),G=L.groups!;
    expect(lab(L)).toEqual(['T: 13 reads','reference C: 4 reads']);expect(G.map(g=>[g.kind,g.key,g.row,g.rows,g.n,g.total])).toEqual([['alt',4,0,8,13,13],['ref',2,8,4,4,4]]);
    // A unit has one row, and both mates are on it.
    expect(new Set(L.row).size).toBe(12);expect([...L.mate!].every((m,k)=>m>=0&&L.row[m]===L.row[k])).toBe(true);expect(L.rows).toBe(12);
    // Mates that disagree over the column: the pair is in the alt group and both reads count there, in `n` and in `total`.
    const d=mkb([...rs,...pair('d',0,5,{seq1:T})]),D=lay(d,all(d),{group:{at:10,kind:'base'},keep:all(d),ref:REF});
    expect(lab(D)).toEqual(['T: 15 reads','reference C: 4 reads']);
    const e=mkb([...rs,...pair('d',0,5,{seq2:T5})]);expect(lab(lay(e,all(e),{group:{at:10,kind:'base'},keep:all(e),ref:REF}))).toEqual(['T: 15 reads','reference C: 4 reads']);
    // Without `pairs` the same reads group one by one.
    expect(lab(layoutReads(d,all(d),REF,0,undefined,{at:10,kind:'base'},all(d)))).toEqual(['T: 14 reads','reference C: 5 reads']);
  });
  it('groups with pairs count the reads that downsampling dropped',()=>{
    const b=mkb(Array.from({length:120},(_,i)=>pair('n'+i,0,50,{len:3,seq1:i%10<3?'CTC':'CCC'})).flat()),keep=all(b),ds=downsample(b,keep,100,100,0);expect(ds.length).toBe(100);
    const L=lay(b,ds,{group:{at:1,kind:'base'},keep,ref:REF}),t=L.groups![0];
    expect(t.total).toBe(36);expect(t.total).toBe(coverage(b,keep,0,3,REF).counts[4+3]);expect(t.n).toBeLessThan(36);expect(t.n).toBeGreaterThan(0);expect(t.rows).toBe(t.n);expect(lab(L)[0]).toBe(`T: ${t.n} of 36 reads`);
    expect(L.groups![1]).toMatchObject({kind:'ref',total:84,n:50-t.n});
  });
  it('Sort at center takes one row per pair, by the mate over the column',()=>{
    const b=mkb([...pair('a',0,100),...pair('g',0,5,{seq1:'CCCCCCCCCCGCCCCCCCCC'}),...pair('t',50,5,{f1:83,f2:163,seq2:T5})]),L=lay(b,all(b),{sort:{by:'base',at:10},ref:REF});
    // g (base G) sorts before t (base T), and a (base C) first; each pair is one row.
    expect([...L.row]).toEqual([0,0,1,1,2,2]);expect(L.rows).toBe(3);
  });
});

type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'line';x1:number;y1:number;x2:number;y2:number;stroke:string;w?:number}|{k:'path';pts:number[];stroke:string|null;fill:string|null;a?:number;w?:number}|{k:'text';s:string;x:number;y:number;o:TextOpts};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,w?:number){this.calls.push({k:'line',x1,y1,x2,y2,stroke,w});}
  path(pts:number[],stroke:string|null,fill:string|null,a?:number,w?:number){this.calls.push({k:'path',pts,stroke,fill,a,w});}
  text(s:string,x:number,y:number,o:TextOpts){this.calls.push({k:'text',s,x,y,o});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(){}
  curve(){}curves(){}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
  get paths(){return this.calls.filter((q):q is Extract<Call,{k:'path'}>=>q.k==='path');}
  get lines(){return this.calls.filter((q):q is Extract<Call,{k:'line'}>=>q.k==='line');}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
const none=()=>({read:new Uint32Array(0),pos:new Int32Array(0),len:new Int32Array(0)});
interface Rd{s:number;e:number;f?:number;q?:number;row?:number;mr?:number;mp?:number;tl?:number}
/** Alignment data over [0,n) on contig 0 with one row per read unless `row` says otherwise. */
function aln(reads:Rd[],o:{mate?:number[];stub?:number[];n?:number;rows?:number}={}):AlignmentData{
  const n=o.n??100,cov:Coverage={start:0,depth:new Uint32Array(n).fill(10),counts:new Uint32Array(4*n),ins:new Uint32Array(n),del:new Uint32Array(n),shared:new Uint8Array(n),insAt:new Int32Array(0),insLen:new Uint16Array(0)};
  return {type:'alignment',start:0,end:n,truncated:false,tid:0,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},cov,batch:{n:reads.length,start:Int32Array.from(reads,x=>x.s),end:Int32Array.from(reads,x=>x.e),flag:Uint16Array.from(reads,x=>x.f??0),mapq:Uint8Array.from(reads,x=>x.q??60),mateRef:Int32Array.from(reads,x=>x.mr??-1),matePos:Int32Array.from(reads,x=>x.mp??-1),tlen:Int32Array.from(reads,x=>x.tl??0)} as never,
    layout:{idx:Uint32Array.from(reads,(_,i)=>i),row:Int32Array.from(reads,(x,i)=>x.row??i),rows:o.rows??reads.length,mm:{read:new Uint32Array(0),pos:new Int32Array(0),base:new Uint8Array(0),q:new Uint8Array(0)},ins:none(),del:none(),clip:none(),skip:none(),
      ...(o.mate?{mate:Int32Array.from(o.mate),stub:Int8Array.from(o.stub??o.mate.map(()=>0))}:{})}};
}
const draw=(d:AlignmentData,v:ViewWindow,h=200,o:DrawOpts={})=>{const p=new Rec(),r=drawTrack(p,d,v,h,o,c);return {p,r};};
const v7=win(0,100,700),v2=win(0,100,200),IN={min:250,max:450};
/** The lines of the read rows: the coverage base line is at y 40.5. */
const rowLines=(p:Rec)=>p.lines.filter(l=>l.y1>=48).map(l=>[l.x1,l.y1,l.x2,l.y2,l.stroke,l.w??1]);
const bodies=(p:Rec,...f:string[])=>p.rects.filter(q=>f.includes(q.fill)&&q.y>=48);

describe('pairs: drawing',()=>{
  it('packs a pair on one row: a 1 px c.lineStrong line joins the mates',()=>{
    const d=aln([{s:0,e:20,f:99,mr:0,mp:40,tl:60},{s:40,e:60,f:147,mr:0,mp:0,tl:-60,row:0}],{mate:[1,0]}),{p}=draw(d,v7);
    expect(rowLines(p)).toEqual([[140,53,280,53,c.lineStrong,1]]);
    // Both bodies are quiet and keep their caps.
    expect(bodies(p,c.read.fwd,c.read.rev).map(q=>[q.fill,q.x,q.w])).toEqual([[c.read.fwd,0,140],[c.read.rev,280,140]]);
    // Rows of 4 px and of 1 px put the line at the middle of the row.
    const four=aln(Array.from({length:30},(_,i)=>i%2?{s:40,e:60,f:147,row:(i-1)/2}:{s:0,e:20,f:99,row:i/2}),{mate:Array.from({length:30},(_,i)=>i^1),rows:15});
    expect(rowLines(draw(four,v7,148,{readHeight:4}).p).slice(0,2)).toEqual([[140,50,280,50,c.lineStrong,1],[140,55,280,55,c.lineStrong,1]]);
    const one=aln(Array.from({length:400},(_,i)=>i%2?{s:40,e:60,f:147,row:(i-1)/2}:{s:0,e:20,f:99,row:i/2}),{mate:Array.from({length:400},(_,i)=>i^1),rows:200});
    expect(rowLines(draw(one,v7,148).p)[1]).toEqual([140,49.5,280,49.5,c.lineStrong,1]);
    // Mates that overlap or touch have no line, and a layout without mates none.
    expect(rowLines(draw(aln([{s:0,e:20,f:99},{s:10,e:30,f:147,row:0}],{mate:[1,0]}),v7).p)).toEqual([]);expect(rowLines(draw(aln([{s:0,e:20,f:99},{s:40,e:60,f:147,row:0}]),v7).p)).toEqual([]);
    // The line draws when only one mate is in view.
    expect(rowLines(draw(d,win(30,130,700)).p)).toEqual([[-70,53,70,53,c.lineStrong,1]]);
  });
  it('draws a 6 px stub toward a mate outside the window, with no pair line',()=>{
    const d=aln([{s:10,e:30,f:99,mr:0,mp:900},{s:50,e:70,f:147,mr:0,mp:-500}],{mate:[-1,-1],stub:[1,-1]}),{p}=draw(d,v7);
    expect(rowLines(p)).toEqual([[210,53,216,53,c.lineStrong,1],[344,65,350,65,c.lineStrong,1]]);
    expect(rowLines(draw(aln([{s:10,e:30},{s:50,e:70}],{mate:[-1,-1],stub:[0,0]}),v7).p)).toEqual([]);
  });
  it('colorBy pairs: quiet LR bodies in range, tinted bodies with caps and lines in the pair colors',()=>{
    const rd=(s:number,f:number,mp:number,tl:number,row:number,mr=0):Rd=>({s,e:s+10,f,mr,mp,tl,row});
    // One pair per class, 2 mates each on one row: in range, short, long, RL, LL, RR, other contig.
    const d=aln([rd(0,99,40,350,0),rd(40,147,0,-350,0),rd(0,99,40,200,1),rd(40,147,0,-200,1),rd(0,99,40,1000,2),rd(40,147,0,-1000,2),rd(0,81,40,350,3),rd(40,161,0,-350,3),rd(0,65,40,350,4),rd(40,129,0,-350,4),rd(0,113,40,350,5),rd(40,177,0,-350,5),rd(0,65,900,0,6,1),rd(40,145,800,0,7,1)],
      {mate:[1,0,3,2,5,4,7,6,9,8,11,10,-1,-1],stub:[0,0,0,0,0,0,0,0,0,0,0,0,1,-1],rows:8});
    const {p,r}=draw(d,v2,300,{colorBy:'pairs',insert:IN}),K=['short','long','rl','ll','rr','other'] as const,body=(k:number)=>p.rects.find(q=>q.y===48+12*d.layout.row[k]&&q.x===2*d.batch.start[k]&&q.w===20&&q.h===10)!.fill;
    expect([body(0),body(1)]).toEqual([c.read.fwd,c.read.rev]);
    expect([2,4,6,8,10,12].map(body)).toEqual(K.map(k=>c.pairBody[k]));expect([3,5,7,9,11,13].map(body)).toEqual(K.map(k=>c.pairBody[k]));
    // Caps of 1.5 px at the 3' end: the edge colors for the quiet pair, the pair color for the rest.
    const cap=(k:number)=>p.rects.find(q=>q.y===48+12*d.layout.row[k]&&q.w===1.5&&q.x>=2*d.batch.start[k]&&q.x<=2*d.batch.end[k])!.fill;
    expect([cap(0),cap(1)]).toEqual([c.strand.fwdEdge,c.strand.revEdge]);expect([2,4,6,8,10,12].map(cap)).toEqual(K.map(k=>c.pair[k]));expect(cap(13)).toBe(c.pair.other);
    // Pair lines and stubs in the pair color, c.lineStrong for the quiet pair.
    expect(rowLines(p).map(l=>l[4])).toEqual([c.lineStrong,c.pair.short,c.pair.long,c.pair.rl,c.pair.ll,c.pair.rr,c.pair.other,c.pair.other]);
    expect(rowLines(p).slice(6)).toEqual([[20,125,26,125,c.pair.other,1],[74,137,80,137,c.pair.other,1]]);
    expect(r.legend).toEqual(['quiet-fwd','quiet-rev','pair-short','pair-long','pair-rl','pair-ll','pair-rr','pair-other']);
    // Without a range only orientation and other-contig mates are colored (Review Focus 8).
    const q=draw(d,v2,300,{colorBy:'pairs'}),qb=(k:number)=>q.p.rects.find(x=>x.y===48+12*d.layout.row[k]&&x.x===2*d.batch.start[k]&&x.w===20&&x.h===10)!.fill;
    expect([0,2,4].map(qb)).toEqual([c.read.fwd,c.read.fwd,c.read.fwd]);expect([6,8,10,12].map(qb)).toEqual([c.pairBody.rl,c.pairBody.ll,c.pairBody.rr,c.pairBody.other]);
    expect(q.r.legend).toEqual(['quiet-fwd','quiet-rev','pair-rl','pair-ll','pair-rr','pair-other']);
    // Other color modes draw no pair color.
    const pc=new Set([...Object.values(c.pair),...Object.values(c.pairBody)]);
    for(const o of [{},{colorBy:'strand'},{colorBy:'mapq'}] as DrawOpts[])expect(draw(d,v2,300,{...o,insert:IN}).p.calls.some(x=>x.k==='rect'&&pc.has(x.fill)||x.k==='line'&&pc.has(x.stroke))).toBe(false);
  });
  it('a MAPQ 0 read draws hollow under colorBy pairs and with pairs',()=>{
    const d=()=>aln([{s:0,e:20,f:99,q:0,mr:0,mp:40,tl:200},{s:40,e:60,f:147,mr:0,mp:0,tl:-200,row:0}],{mate:[1,0]});
    for(const o of [{colorBy:'pairs',insert:IN},{pairs:true},{colorBy:'pairs',pairs:true}] as DrawOpts[]){
      const p=draw(d(),v7,200,o).p;expect(p.paths.filter(q=>q.fill===c.bg).map(q=>[q.stroke,q.pts])).toEqual([[c.softclip,[0.5,48.5,139.5,48.5,139.5,57.5,0.5,57.5]]]);
      expect(bodies(p,c.pairBody.short,c.read.fwd,c.read.rev)).toHaveLength(1);
    }
  });
  it('single-end reads and reads with 0x8 are quiet under colorBy pairs, with no stub and no line (Review Focus 7)',()=>{
    const d=aln([{s:0,e:20},{s:30,e:50,f:16},{s:60,e:80,f:73,mr:0,mp:60},{s:0,e:20,f:89,mr:0,mp:0,row:3}],{mate:[-1,-1,-1,-1],stub:[0,0,0,0]}),{p,r}=draw(d,v7,200,{colorBy:'pairs',pairs:true,insert:IN});
    expect(rowLines(p)).toEqual([]);expect(bodies(p,c.read.fwd,c.read.rev)).toHaveLength(4);expect(r.legend).toEqual(['quiet-fwd','quiet-rev']);
  });
  it('a clicked read outlines its mate in c.accent when the mate is in view',()=>{
    const d=aln([{s:0,e:20,f:99},{s:40,e:60,f:147,row:1}]),box=(p:Rec)=>p.paths.filter(q=>q.stroke===c.accent&&q.fill===null).map(q=>[q.pts,q.fill,q.w]);
    expect(box(draw(d,v7,200,{selected:'0',mate:'1'}).p)).toEqual([[[278,58,422,58,422,72,278,72,278,58],null,1.5]]);
    expect(box(draw(d,v7,200,{selected:'0'}).p)).toEqual([]);
    // A mate in a row that is not drawn has no outline.
    expect(box(draw(aln([{s:0,e:20},{s:40,e:60,row:5000}],{rows:5001}),v7,100,{selected:'0',mate:'1'}).p)).toEqual([]);
  });
});

describe('pairs: tokens',()=>{
  const hex=(h:string)=>{const f=h.length===4?'#'+[...h.slice(1)].map(x=>x+x).join(''):h;return [1,3,5].map(i=>parseInt(f.slice(i,i+2),16));};
  const lum=(h:string)=>{const k=hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  /** `a` mixed 25% into `bg`, per sRGB channel. */
  const tint=(a:string,bg:string)=>'#'+hex(a).map((v,i)=>Math.round(.25*v+.75*hex(bg)[i]).toString(16).padStart(2,'0')).join('');
  const css=readFileSync('src/browser/style.css','utf8'),get=(n:string,from:number)=>new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
  const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto'),K=['short','long','rl','ll','rr','other'] as const;
  it('the marks are at least 3:1 on each pair body tint in light, dark and auto',()=>{
    for(const from of [0,dark,auto])for(const k of K){
      const body=tint(get('pair-'+k,from),get('bg',from));
      for(const m of ['base-a','base-c','base-g','base-t','base-n','insertion','deletion','mismatch'])expect(ratio(get(m,from),body),`${m} on pair-${k} from ${from}`).toBeGreaterThanOrEqual(3);
      // The cap and the pair line are the full color: 3:1 on the background.
      expect(ratio(get('pair-'+k,from),get('bg',from)),`pair-${k} on bg from ${from}`).toBeGreaterThanOrEqual(3);
    }
    for(const k of K){expect(get('pair-'+k,auto)).toBe(get('pair-'+k,dark));expect(get('pair-'+k,dark)).not.toBe(get('pair-'+k,0));}
  });
  it('Colors.pair holds the tokens and Colors.pairBody each color mixed 25% into the background',()=>{
    for(const k of K){expect(c.pair[k]).toBe(get('pair-'+k,0));expect(c.pairBody[k]).toBe(tint(c.pair[k],'#ffffff'));}
    expect(new Set([...Object.values(c.pair),...Object.values(c.pairBody)]).size).toBe(12);
  });
  it('readColors reads the pair tokens and mixes the bodies into --ak-bg; a color that is not hex goes to color-mix()',()=>{
    const el=document.createElement('div');el.style.setProperty('--ak-pair-short','#ff0000');el.style.setProperty('--ak-pair-long','rgb(10 20 30)');el.style.setProperty('--ak-bg','#000');
    const k=readColors(el);expect(k.pair.short).toBe('#ff0000');expect(k.pairBody.short).toBe('#400000');expect(k.pair.rl).toBe(c.pair.rl);expect(k.pairBody.rl).toBe(tint(c.pair.rl,'#000000'));
    expect(k.pairBody.long).toBe('color-mix(in srgb,rgb(10 20 30) 25%,#000)');
    const e2=document.createElement('div');e2.style.setProperty('--ak-pair-short','#ff0000');e2.style.setProperty('--ak-bg','Canvas');expect(readColors(e2).pairBody.short).toBe('color-mix(in srgb,#ff0000 25%,Canvas)');
  });
  // Smallest pairwise distance of the 6 pair colors, OKLab x 100, after Machado 2009 simulation at severity 1: the method of UI spec section 1, Color vision.
  it('the 6 pair colors are 11 or more apart in normal, deuteranopia and protanopia vision, light and dark',()=>{
    const SIM:(number[][]|undefined)[]=[undefined,[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]];
    const lin=(h:string)=>hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    const lab=(h:string,M?:number[][])=>{
      const q=lin(h),[r,g,b]=M?M.map(m=>Math.min(1,Math.max(0,m[0]*q[0]+m[1]*q[1]+m[2]*q[2]))):q,l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
      return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s];
    };
    const least=(cols:string[],M?:number[][])=>{let d=Infinity;cols.forEach((a,i)=>cols.slice(i+1).forEach(b=>{const x=lab(a,M),y=lab(b,M);d=Math.min(d,100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]));}));return +d.toFixed(1);};
    // The method gives the UI spec's row for the strand edges in light.
    expect(SIM.map(M=>least(['#6583b4','#b0764f'],M))).toEqual([16.9,16.4,14.9]);
    expect(SIM.map(M=>least(K.map(k=>get('pair-'+k,0)),M))).toEqual([15.5,14.5,13]);expect(SIM.map(M=>least(K.map(k=>get('pair-'+k,dark)),M))).toEqual([13.6,13.3,13.2]);
  });
});

const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai'};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},PAIRS='chr1:12,001-14,000',ALL='chr1:1-12,000';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!,body=(name='Reads')=>track(name).querySelector('.ak-body')!;
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const click=(x:number,y:number,name='Reads')=>{ptr(body(name),'pointerdown',{x,y});ptr(body(name),'pointerup',{x,y});};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const go=async(l:string)=>{b.setLocus(l);await settle();};
  /** The fetch jobs of the reads track, and the data of each. */
  const jobs=()=>fetch.mock.calls.map((x,i)=>({j:x[0],i})).filter(x=>x.j.track===track().dataset.id),data=async(k:number)=>await fetch.mock.results[jobs()[k].i].value as AlignmentData;
  /** The view of the reads track, for what the page API does not show. */
  const tv=()=>(b as unknown as {tracks:{id:string;mate?:string;selected?:string;insert?:{min:number;max:number;n:number}}[]}).tracks.find(t=>t.id===track().dataset.id)!;
  await settle(track()?'Reads':'Sequence');
  return {b,el,root,$,$$,track,sub,body,st,settle,click,open,go,jobs,data,tv};
}
const radios=(menu:HTMLElement,g:string)=>[...menu.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)],pick=(menu:HTMLElement,g:string,t:string)=>radios(menu,g).find(x=>x.textContent===t)!.click();
const box=(menu:HTMLElement,t:string)=>[...menu.querySelectorAll<HTMLElement>('[role=checkbox]')].find(x=>x.textContent===t)!;
const NEED='Insert size needs 1,000 proper pairs in view, or insertMin and insertMax';

describe('pairs: the fixture through the host',()=>{
  const file=(n:string,as=n)=>new File([raw(n)],as),sig=()=>new AbortController().signal;
  const job=(track:string,start:number,end:number,options:TrackConfig={},contig='chr1'):FetchJob=>({track,contig,start,end,bpPerPx:1,options});
  const host=async()=>{const h=new TrackHost(),t=resolveTrack({file:file('reads/reads.bam','reads.bam'),index:file('reads/reads.bam.bai','reads.bam.bai')});await h.open(t,{});return {h,t};};
  const cls=(n:string)=>n.replace(/_\d+$/,'');
  it('tid is the contig index in the BAM header, and mates join only with pairs',async()=>{
    const {h,t}=await host(),d=await h.fetch(job(t.id,12000,14000,{pairs:true}),sig()) as AlignmentData,L=d.layout,b=d.batch;
    expect(d.tid).toBe(0);expect((await h.fetch(job(t.id,0,12000,{},'chr2'),sig()) as AlignmentData).tid).toBe(1);
    const off=await h.fetch(job(t.id,12000,14000),sig()) as AlignmentData;expect(off.tid).toBe(0);expect(off.layout.mate).toBeUndefined();expect(off.layout.stub).toBeUndefined();
    // The 60 pairs of the 6 classes on chr1 join, each on one row; the 10 reads with a mate on chr2 get a stub toward their 3' end.
    const by=new Map<string,number[]>();L.idx.forEach((i,k)=>{const n=name(b,i);if(!n.startsWith('p'))by.set(n,[...(by.get(n)??[]),k]);});
    expect(by.size).toBe(70);
    for(const [n,ks] of by){
      if(cls(n)==='oc'){expect(ks).toHaveLength(1);expect(L.mate![ks[0]]).toBe(-1);expect(L.stub![ks[0]]).toBe(b.flag[L.idx[ks[0]]]&16?-1:1);expect(b.mateRef[L.idx[ks[0]]]).toBe(1);continue;}
      expect(ks).toHaveLength(2);expect([L.mate![ks[0]],L.mate![ks[1]]]).toEqual([ks[1],ks[0]]);expect(L.row[ks[0]]).toBe(L.row[ks[1]]);expect([L.stub![ks[0]],L.stub![ks[1]]]).toEqual([0,0]);expect(b.mateRef[L.idx[ks[0]]]).toBe(0);
    }
    // No 2 units of a row overlap.
    const span=new Map<number,[number,number][]>();L.idx.forEach((i,k)=>{const m=L.mate![k];if(m>=0&&m<k)return;const s=b.start[i],e=m<0?b.end[i]:Math.max(b.end[i],b.end[L.idx[m]]);span.set(L.row[k],[...(span.get(L.row[k])??[]),[s,e]]);});
    for(const a of span.values()){a.sort((x,y)=>x[0]-y[0]);for(let i=1;i<a.length;i++)expect(a[i][0]).toBeGreaterThan(a[i-1][1]);}
  });
  it('colorBy pairs with insertMin 250 and insertMax 450 colors the classes of chr1:12,001-14,000; without a range only orientation and other contig (Review Focus 8)',async()=>{
    const {h,t}=await host(),d=await h.fetch(job(t.id,12000,14000,{pairs:true}),sig()) as AlignmentData,L=d.layout,b=d.batch,v=win(12000,14000,2000);
    expect(insertRange(b)).toBeUndefined();expect(Array.from({length:b.n},(_,i)=>i).filter(i=>b.flag[i]&2&&b.tlen[i]>0&&name(b,i).startsWith('lr350'))).toHaveLength(10);
    const WANT:Record<string,string>={lr350:'quiet',lrShort200:'short',lrLong1000:'long',rl350:'rl',ll350:'ll',rr350:'rr',oc:'other'};
    const look=(o:DrawOpts,want:Record<string,string>)=>{
      const {p}=draw(d,v,4000,o),seen=new Map<string,Set<string>>();
      L.idx.forEach((i,k)=>{
        const n=cls(name(b,i));if(!(n in want))return;const w=want[n],re=(b.flag[i]&16)!==0,y=48+12*L.row[k],x=b.start[i]-12000;
        const body=p.rects.find(q=>q.x===x&&q.y===y&&q.w===150&&q.h===10)!,cap=p.rects.find(q=>q.y===y&&q.w===1.5&&q.x===(re?x:x+148.5))!;
        expect(body.fill,name(b,i)).toBe(w==='quiet'?re?c.read.rev:c.read.fwd:c.pairBody[w as 'short']);expect(cap.fill,name(b,i)).toBe(w==='quiet'?re?c.strand.revEdge:c.strand.fwdEdge:c.pair[w as 'short']);
        const m=L.mate![k],ln=p.lines.filter(l=>l.y1===y+5&&(m>=0?l.x1===Math.min(b.end[i],b.end[L.idx[m]])-12000:l.x1===(L.stub![k]<0?x-6:x+150)));
        seen.set(n,(seen.get(n)??new Set()).add(ln.map(l=>l.stroke).join()));
      });
      return Object.fromEntries([...seen].map(([n,s])=>[n,[...s].join('|')]));
    };
    // The mates of lrShort200 overlap, so they have no line.
    expect(look({colorBy:'pairs',insert:IN},WANT)).toEqual({lr350:c.lineStrong,lrShort200:'',lrLong1000:c.pair.long,rl350:c.pair.rl,ll350:c.pair.ll,rr350:c.pair.rr,oc:c.pair.other});
    expect(look({colorBy:'pairs'},{...WANT,lrShort200:'quiet',lrLong1000:'quiet'})).toEqual({lr350:c.lineStrong,lrShort200:'',lrLong1000:c.lineStrong,rl350:c.pair.rl,ll350:c.pair.ll,rr350:c.pair.rr,oc:c.pair.other});
  });
});

describe('pairs: the insert range',()=>{
  const noteOf=(menu:HTMLElement)=>[...menu.querySelectorAll('p')].map(x=>x.textContent!).filter(x=>/insert/i.test(x));
  it('the first fetch with 1,000 or more pairs sets the range, which stays across a contig change',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'pairs'}],locus:PAIRS});
    // 10 proper pairs in view: no range, and the note asks for 1,000.
    expect(m.tv().insert).toBeUndefined();let menu=await m.open();expect(noteOf(menu)).toEqual([NEED]);m.track().querySelector<HTMLElement>('.ak-more')!.click();
    await m.go(ALL);const d=await m.data(m.jobs().length-1),r=insertRange(d.batch)!;
    expect(r.n).toBeGreaterThanOrEqual(1200);expect(m.tv().insert).toEqual(r);expect(r.min).toBeGreaterThan(200);expect(r.max).toBeLessThan(500);
    const text=`Expected insert ${r.min} to ${r.max} bp, from ${r.n.toLocaleString('en-US')} pairs`;
    menu=await m.open();expect(noteOf(menu)).toEqual([text]);m.track().querySelector<HTMLElement>('.ak-more')!.click();
    await m.go('chr2:1-2,000');expect(m.tv().insert).toEqual(r);await m.go(PAIRS);expect(m.tv().insert).toEqual(r);menu=await m.open();expect(noteOf(menu)).toEqual([text]);
    // The exported figure draws with it: lrLong1000 is past the range, lrShort200 under it.
    const svg=m.b.exportSvg();expect(svg).toContain(`fill="${c.pairBody.long}"`);expect(svg).toContain(`fill="${c.pairBody.short}"`);expect(svg).toContain(`fill="${c.pairBody.rl}"`);
  });
  it('an open menu shows the range as soon as a fetch sets it',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'pairs'}],locus:PAIRS}),menu=await m.open();expect(noteOf(menu)).toEqual([NEED]);
    await m.go(ALL);const r=m.tv().insert!;expect(r.n).toBeGreaterThanOrEqual(1200);expect(menu.isConnected).toBe(true);
    expect(noteOf(menu)).toEqual([`Expected insert ${r.min} to ${r.max} bp, from ${r.n.toLocaleString('en-US')} pairs`]);
    // Under Color by Tag the fetch leaves the field as it is typed in.
    const t=await mk({tracks:[{...rdt,colorBy:'tag'}],locus:PAIRS}),tm=await t.open(),f=tm.querySelector<HTMLInputElement>('input[aria-label="Color tag"]')!;f.value='H';
    await t.go(ALL);expect(t.tv().insert).toBeDefined();expect(tm.querySelector('input[aria-label="Color tag"]')).toBe(f);expect(f.value).toBe('H');
  });
  it('insertMin and insertMax override it, and the menu note says so',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'pairs',insertMin:250,insertMax:450}],locus:PAIRS}),menu=await m.open();
    expect(noteOf(menu)).toEqual(['Expected insert 250 to 450 bp, from insertMin and insertMax']);
    const svg=m.b.exportSvg();expect(svg).toContain(`fill="${c.pairBody.long}"`);expect(svg).toContain(`fill="${c.pairBody.short}"`);
    // One key bounds one side.
    const lo=await mk({tracks:[{...rdt,colorBy:'pairs',insertMin:250}],locus:PAIRS});expect(noteOf(await lo.open())).toEqual(['Expected insert 250 bp or more, from insertMin']);
    const s2=lo.b.exportSvg();expect(s2).toContain(`fill="${c.pairBody.short}"`);expect(s2).not.toContain(`fill="${c.pairBody.long}"`);
    const hi=await mk({tracks:[{...rdt,colorBy:'pairs',insertMax:450}],locus:PAIRS});expect(noteOf(await hi.open())).toEqual(['Expected insert 450 bp or less, from insertMax']);
    const s3=hi.b.exportSvg();expect(s3).toContain(`fill="${c.pairBody.long}"`);expect(s3).not.toContain(`fill="${c.pairBody.short}"`);
  });
  it('under 1,000 proper pairs and without the keys only orientation and other-contig mates are colored, and the note asks for 1,000 pairs (Review Focus 8)',async()=>{
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open();
    // The note shows with the mode only.
    expect(noteOf(menu)).toEqual([]);pick(menu,'Color by','Insert size and orientation');expect(noteOf(menu)).toEqual([NEED]);
    const svg=m.b.exportSvg();for(const k of ['rl','ll','rr','other'] as const)expect(svg).toContain(`fill="${c.pairBody[k]}"`);expect(svg).not.toContain(`fill="${c.pairBody.long}"`);expect(svg).not.toContain(`fill="${c.pairBody.short}"`);
    pick(menu,'Color by','MAPQ');expect(noteOf(menu)).toEqual([]);expect(m.b.exportSvg()).not.toContain(`fill="${c.pairBody.rl}"`);
  });
});

describe('pairs: legend, menu and clicks',()=>{
  const keys=(m:{$$:(s:string)=>HTMLElement[]})=>m.$$('.ak-legend [data-key]').map(x=>x.dataset.key).filter(k=>k!=='seq');
  it('colorBy pairs lists the 6 pair colors after the quiet bodies, and other modes none of them',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'pairs'}],locus:PAIRS});
    // The fetch of chr1:12,001-14,000 reaches chr1:16,000 and its first junction, so the junction band and its 3 keys show.
    expect(keys(m)).toEqual(['quiet-fwd','quiet-rev','pair-short','pair-long','pair-rl','pair-ll','pair-rr','pair-other','shared','single','insertion','deletion','softclip','junction-fwd','junction-rev','junction-none']);
    expect(m.$$('.ak-legend [data-key^=pair-]').map(x=>x.textContent)).toEqual(['shorter insert','longer insert','RL orientation','LL orientation','RR orientation','mate on another contig']);
    for(const o of [{},{colorBy:'strand'},{colorBy:'mapq'},{pairs:true},{colorBy:'pairs',mode:'density'}] as TrackConfig[])expect(keys(await mk({tracks:[{...rdt,...o}],locus:PAIRS})).some(k=>k!.startsWith('pair-')),JSON.stringify(o)).toBe(false);
  });
  it('View as pairs is a checkbox before Shade by base quality and loads again; Insert size and orientation follows MAPQ and makes no fetch',async()=>{
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open();
    const rows=[...menu.querySelectorAll('[role=radiogroup],[role=checkbox]')].map(x=>x.getAttribute('aria-label')??x.textContent);
    expect(rows.indexOf('View as pairs')).toBe(rows.indexOf('Sort at center')+1);expect(rows.indexOf('Shade by base quality')).toBe(rows.indexOf('View as pairs')+1);
    expect(radios(menu,'Color by').map(x=>x.textContent)).toEqual(['None','Strand','First-of-pair strand','MAPQ','Insert size and orientation','Tag','Base modifications']);
    const vp=box(menu,'View as pairs');expect(vp.getAttribute('aria-checked')).toBe('false');expect(m.jobs()).toHaveLength(1);expect('pairs' in m.jobs()[0].j.options).toBe(false);expect((await m.data(0)).layout.mate).toBeUndefined();
    vp.click();expect(m.st().pairs).toBe(true);expect(vp.getAttribute('aria-checked')).toBe('true');await m.settle();expect(m.jobs()).toHaveLength(2);expect(m.jobs()[1].j.options.pairs).toBe(true);expect((await m.data(1)).layout.mate).toBeDefined();
    pick(menu,'Color by','Insert size and orientation');expect(m.st().colorBy).toBe('pairs');await m.settle();expect(m.jobs()).toHaveLength(2);
    vp.click();expect('pairs' in m.st()).toBe(false);await m.settle();expect(m.jobs()).toHaveLength(3);expect((await m.data(2)).layout.mate).toBeUndefined();
  });
  it('a clicked read outlines its mate when the mate is in view',async()=>{
    const m=await mk({tracks:[{...rdt,height:1000}],locus:PAIRS}),d=await m.data(0),b=d.batch,L=d.layout,at=(n:string,f:number)=>{const i=Array.from({length:b.n},(_,k)=>k).find(k=>name(b,k)===n&&b.flag[k]===f)!;return {i,k:L.idx.indexOf(i)};};
    expect(L.rows*12).toBeLessThan(900);
    // The reads start at 88: the fetched window holds a junction, so the 40 px junction band shows.
    expect(d.junctions.start.length).toBeGreaterThan(0);
    const tap=async(q:{i:number;k:number})=>{m.click((b.start[q.i]+75-12000)*870/2000,88+12*L.row[q.k]+5);await until(()=>m.tv().selected===String(q.i));};
    const a=at('lr350_0',99),z=at('lr350_0',147);await tap(a);expect(m.tv().mate).toBe(String(z.i));await tap(z);expect(m.tv().mate).toBe(String(a.i));
    // A mate on another contig is not in view.
    await tap(at('oc_0',65));expect(m.tv().mate).toBeUndefined();
    // The mate is found again after a fetch, with pairs on.
    await tap(a);(await m.open()).querySelectorAll<HTMLElement>('[role=checkbox]').forEach(x=>{if(x.textContent==='View as pairs')x.click();});await m.settle();
    const d2=await m.data(m.jobs().length-1),i2=Array.from({length:d2.batch.n},(_,k)=>k).find(k=>name(d2.batch,k)==='lr350_0'&&d2.batch.flag[k]===147)!;await until(()=>m.tv().mate===String(i2));
    // A mate outside the fetched window is not in view: the right mate of lrLong1000_0 starts 850 bp on.
    const n=await mk({tracks:[{...rdt,height:1000}],locus:'chr1:12,601-12,800'}),d1=await n.data(n.jobs().length-1),far=Array.from({length:d1.batch.n},(_,k)=>k).find(k=>name(d1.batch,k)==='lrLong1000_0'&&d1.batch.flag[k]===97)!;
    expect(d1.end).toBeLessThan(d1.batch.matePos[far]);n.click((d1.batch.start[far]+75-12600)*870/200,48+12*d1.layout.row[d1.layout.idx.indexOf(far)]+5);await until(()=>n.tv().selected===String(far));expect(n.tv().mate).toBeUndefined();
  });
});

describe('pairs: state and config',()=>{
  it('pairs, colorBy pairs, insertMin and insertMax round-trip through getState, the hash and setState',async()=>{
    const m=await mk({tracks:[{...rdt,pairs:true,colorBy:'pairs',insertMin:250,insertMax:450}],locus:PAIRS}),s=m.b.getState();
    expect(m.st()).toMatchObject({pairs:true,colorBy:'pairs',insertMin:250,insertMax:450});expect(readHash(writeHash(s,''))).toEqual(s);
    const bare={...s,tracks:s.tracks.map(({pairs:_p,colorBy:_c,insertMin:_a,insertMax:_z,...t})=>t)};m.b.setState(bare as BrowserState);expect(m.b.getState()).toEqual(bare);
    m.b.setState(s);expect(m.b.getState()).toEqual(s);
  });
  it('cleanState drops pairs: 1, insertMin: "x" and insertMin: -5',()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    expect('pairs' in t({pairs:1})).toBe(false);expect('insertMin' in t({insertMin:'x'})).toBe(false);expect('insertMin' in t({insertMin:-5})).toBe(false);expect('insertMax' in t({insertMax:1.5})).toBe(false);
    expect(t({pairs:true,colorBy:'pairs',insertMin:0,insertMax:450})).toEqual({id:'a',visible:true,height:100,pairs:true,colorBy:'pairs',insertMin:0,insertMax:450});expect(t({pairs:false}).pairs).toBe(false);
    // An insertMin above insertMax drops both.
    expect(t({insertMin:500,insertMax:450})).toEqual({id:'a',visible:true,height:100});expect(t({insertMin:450,insertMax:450})).toMatchObject({insertMin:450,insertMax:450});
  });
  it('checkConfig reports a bad pairs, insertMin and insertMax, and an insertMin above insertMax; the track does not apply them',async()=>{
    const e=checkConfig({tracks:[{url:'a.bam',pairs:1 as never,insertMin:-5,insertMax:1.5},{url:'b.bam',insertMin:500,insertMax:450},{url:'c.bam',pairs:true,colorBy:'pairs',insertMin:0,insertMax:0},{url:'d.bam',insertMin:'x' as never}]});
    expect(e.map(x=>x.message)).toEqual(['tracks[0].pairs: 1 is not true or false','tracks[0].insertMin: -5 is not a whole number of 0 or more','tracks[0].insertMax: 1.5 is not a whole number of 0 or more','tracks[1].insertMin: 500 is not at most the insertMax of 450','tracks[3].insertMin: "x" is not a whole number of 0 or more']);
    expect(e.every(x=>x.code==='format'&&x.trackId==='config')).toBe(true);
    expect(e[0].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', pairs: true }]");expect(e[1].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', insertMin: 250, insertMax: 450 }]");expect(e[3].fix).toBe(e[1].fix);
    const m=await mk({tracks:[{...rdt,pairs:1 as never,insertMin:-5,insertMax:450}],locus:PAIRS});expect('pairs' in m.st()).toBe(false);expect('insertMin' in m.st()).toBe(false);expect(m.st().insertMax).toBe(450);
    const k=await mk({tracks:[{...rdt,insertMin:500,insertMax:450}],locus:PAIRS});expect('insertMin' in k.st()).toBe(false);expect('insertMax' in k.st()).toBe(false);
  });
});
