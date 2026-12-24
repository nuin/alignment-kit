// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {budget} from '../src/formats/limits';
import {LIGHT as c,type Colors} from '../src/browser/colors';
import {ALLOWED,checkConfig,resolveTrack} from '../src/browser/config';
import {coverage,downsample,gather,keepReads,layoutReads,shared,subset} from '../src/browser/data/alignment';
import type {AlignmentData,Coverage,ReadGroup} from '../src/browser/data/types';
import {countsText,groupLabel,letter,markAlpha,qf} from '../src/browser/draw/alignment';
import {TrackHost} from '../src/browser/host';
import type {FetchJob} from '../src/browser/host-util';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {cleanState,readHash,STATE_KEYS,writeHash} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const planted=JSON.parse(readFileSync(dir+'reads/expected/planted.json','utf8'));
const fa=readFileSync(dir+'ref.fa','utf8'),CHR1=fa.slice(fa.indexOf('\n')+1,fa.indexOf('>chr2')).replace(/\n/g,'');
const want=(f:string)=>readFileSync(dir+'reads/expected/'+f,'utf8').trim().split('\n').map(l=>+l.split('\t')[2]);
const OPS='MIDNSHP=X',td=new TextDecoder();
interface R{start:number;cigar:string;seq?:string;flag?:number;mapq?:number;name?:string;qual?:number}
/** A ReadBatch from SAM-like fields; `seq` defaults to C for every query base. */
const mkb=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],ql:number[]=[],nm:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),tags:new Uint8Array(0),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;
    sq.push(...te.encode(r.seq??'C'.repeat(q)));ql.push(...new Array(sq.length-ql.length).fill(r.qual??255));nm.push(...te.encode(r.name??'r'+i));
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:Uint8Array.from(ql),names:Uint8Array.from(nm)};
};
const all=(b:ReadBatch)=>keepReads(b,{hideSecondary:false,hideSupplementary:false,minMapq:0});
/** `n` reads, the first `alt` of them made by `f(true)`. */
const pile=(n:number,alt:number,f:(a:boolean)=>R)=>mkb(Array.from({length:n},(_,i)=>f(i<alt)));
const cv=(b:ReadBatch,start:number,end:number,ref?:string)=>coverage(b,all(b),start,end,ref);
const rd=()=>new BamFile(raw('reads/reads.bam'),raw('reads/reads.bam.bai'));

describe('reads: coverage',()=>{
  const snv=(a:boolean):R=>({start:0,cigar:'3M',seq:a?'CTC':'CCC'}),ins=(a:boolean):R=>({start:0,cigar:a?'1M3I2M':'3M'}),del=(a:boolean):R=>({start:0,cigar:a?'1M1D1M':'3M'});
  it('the shared rule',()=>{
    expect([shared(2,20),shared(3,20),shared(3,40)]).toEqual([false,true,false]);
    const at=(n:number,k:number,f:(a:boolean)=>R,ref?:string)=>cv(pile(n,k,f),0,3,ref).shared[1];
    expect([at(20,2,snv,'CCC'),at(20,3,snv,'CCC'),at(40,3,snv,'CCC')]).toEqual([0,8,0]);
    expect([at(20,2,ins,'CCC'),at(20,3,ins,'CCC'),at(40,3,ins,'CCC')]).toEqual([0,16,0]);
    expect([at(20,2,del,'CCC'),at(20,3,del,'CCC'),at(40,3,del,'CCC')]).toEqual([0,32,0]);
    expect([at(20,3,snv),at(20,3,ins),at(20,3,del)]).toEqual([0,16,32]);
    // Every other column of the piles stays 0.
    expect([...cv(pile(20,3,snv),0,3,'CCC').shared]).toEqual([0,8,0]);expect([...cv(pile(20,3,ins),0,3,'CCC').shared]).toEqual([0,16,0]);
  });
  it('denominators are depth plus del',()=>{
    const mix=(n:number,t:number,d:number)=>mkb([...Array.from({length:n},(_,i)=>snv(i<t)),...Array.from({length:d},()=>del(true))]);
    const a=cv(mix(17,3,3),0,3,'CCC');expect([a.depth[1],a.del[1],a.shared[1]]).toEqual([17,3,8|32]);
    // 3 T of 27 aligned reads would pass on depth alone; 4 deleted reads make it 3 of 31.
    const b=cv(mix(27,3,4),0,3,'CCC');expect([b.depth[1],b.del[1],b.shared[1]]).toEqual([27,4,32]);
    // An insertion before column 5 divides by column 4: 3 of 31 there, though only its 3 reads reach column 5.
    const far=(n:number)=>mkb([...Array.from({length:n-3},()=>({start:0,cigar:'5M'})),...Array.from({length:3},()=>({start:0,cigar:'5M2I3M'}))]);
    const k=cv(far(31),0,8,'CCCCCCCC');expect([k.ins[5],k.depth[5],k.depth[4],k.shared[5]]).toEqual([3,3,31,0]);
    expect(cv(far(20),0,8).shared[5]).toBe(16);
    // In a window that starts at the insertion, column 0 is the denominator.
    const w=cv(far(31),5,8);expect([w.ins[0],w.depth[0],w.shared[0]]).toEqual([3,3,16]);
  });
  it('counts insertions, deletions and lengths',()=>{
    const b=mkb([{start:0,cigar:'2M3I3M'},{start:0,cigar:'2M2D3M'},{start:0,cigar:'4M'}]),k=cv(b,0,7);
    expect([...k.ins]).toEqual([0,0,1,0,0,0,0]);expect([...k.del]).toEqual([0,0,1,1,0,0,0]);expect([...k.depth]).toEqual([3,3,2,2,2,1,1]);
    expect(k.insAt.length).toBe(0);expect(k.insLen.length).toBe(0);
    const two=(p:number)=>mkb([...Array.from({length:p},()=>({start:0,cigar:'2M3I2M'})),...Array.from({length:10-p},()=>({start:0,cigar:'2M2I2M'})),...Array.from({length:10},()=>({start:0,cigar:'4M'}))]);
    const t=cv(two(5),0,4);expect([...t.insAt]).toEqual([2]);expect([...t.insLen]).toEqual([2]);expect(t.ins[2]).toBe(10);
    expect([...cv(two(6),0,4).insLen]).toEqual([3]);
    // A window wider than 65,536 columns keeps each length at its own column.
    const far=mkb([...Array.from({length:5},()=>({start:65998,cigar:'2M3I2M'})),...Array.from({length:15},()=>({start:65998,cigar:'4M'})),...Array.from({length:5},()=>({start:462,cigar:'2M7I2M'})),...Array.from({length:15},()=>({start:462,cigar:'4M'}))]),w=cv(far,0,70000);
    expect([...w.insAt]).toEqual([464,66000]);expect([...w.insLen]).toEqual([7,3]);
    expect(t.insAt).toBeInstanceOf(Int32Array);expect(t.insLen).toBeInstanceOf(Uint16Array);expect(t.insAt.byteLength).toBe(t.insAt.buffer.byteLength);
  });
  it('matches the planted fixture',async()=>{
    const f=rd(),at=async(a:number,z:number)=>{const b=await f.read('chr1',a,z,{budget:budget()});return cv(b,a,z,CHR1.slice(a,z));};
    const s=await at(2950,3050),p=planted.snv.pos-1-2950;expect([...s.depth]).toEqual(want('depth-snv.txt'));
    expect(CHR1[planted.snv.pos-1]).toBe(planted.snv.ref);expect(s.counts[4*p+3]).toBe(planted.snv.carriers);expect(s.depth[p]+s.del[p]).toBe(planted.snv.readsOver);expect(s.shared[p]).toBe(8);
    const i=await at(5950,6050),q=planted.insertions.before-1-5950;expect([...i.depth]).toEqual(want('depth-ins.txt'));
    expect(i.ins[q]).toBe(planted.insertions.len3.count+planted.insertions.len2.count);expect(i.shared[q]&16).toBe(16);expect(i.insLen[[...i.insAt].indexOf(q)]).toBe(3);
    const d=await at(8950,9064),r=planted.deletion.start-1-8950;expect([...d.depth]).toEqual(want('depth-del.txt'));
    for(let j=r;j<r+planted.deletion.length;j++){expect(d.del[j]).toBe(planted.deletion.carriers);expect(d.shared[j]&32).toBe(32);}
    expect(d.shared[r-1]&32).toBe(0);expect(d.shared[r+planted.deletion.length]&32).toBe(0);
  });
});

describe('reads: groups',()=>{
  const REF='C'.repeat(60),label=(g:ReadGroup,k:'base'|'ins'|'del')=>groupLabel(g,k,'C');
  it('orders a base change: each alternate, the reference, then other, with the rest below',()=>{
    const one=(s:string):R=>({start:0,cigar:'3M',seq:'C'+s+'C'}),rs:R[]=[];
    // Mixed order, so the rows come from the groups and not from the input.
    for(let i=0;i<11;i++){rs.push(one('C'));if(i<9)rs.push(one('T'));if(i<2)rs.push(one('G'));if(i<1)rs.push(one('N'),{start:0,cigar:'1M1D1M'},{start:6,cigar:'3M'},{start:2,cigar:'3M'});}
    const b=mkb(rs),L=layoutReads(b,all(b),REF,0,undefined,{at:1,kind:'base'},all(b)),G=L.groups!;
    expect(G.map(g=>[g.kind,g.key,g.row,g.rows,g.n,g.total])).toEqual([['alt',4,0,9,9,9],['alt',3,9,2,2,2],['ref',2,11,11,11,11],['other',0,22,2,2,2]]);
    expect(L.groupAt).toBe(1);expect(L.groupKind).toBe('base');
    expect(G.map(g=>label(g,'base'))).toEqual(['T: 9 reads','G: 2 reads','reference C: 11 reads','other: 2 reads']);
    const base=(k:number)=>String.fromCharCode(b.seq[b.seqOff[L.idx[k]]+1]),rows=[...L.row].map((r,k)=>[r,b.start[L.idx[k]]?'-':b.cigarOff[L.idx[k]+1]-b.cigarOff[L.idx[k]]>1?'D':base(k)] as const).sort((x,y)=>x[0]-y[0]);
    expect(rows.slice(0,24).map(x=>x[1]).join('')).toBe('T'.repeat(9)+'GG'+'C'.repeat(11)+'ND');
    // Each read over the column has a row of its own; the 2 reads that miss it pack below the last group.
    expect(new Set(rows.slice(0,24).map(x=>x[0])).size).toBe(24);expect(rows.slice(24).map(x=>x[0])).toEqual([24,24]);expect(L.rows).toBe(25);
    // Equal totals order by key.
    const t=mkb([one('T'),one('A'),one('C')]),T=layoutReads(t,all(t),REF,0,undefined,{at:1,kind:'base'},all(t));expect(T.groups!.map(g=>g.key)).toEqual([1,4,2]);
  });
  it('groups an insertion by inserted length',()=>{
    const rs:R[]=[...Array.from({length:6},()=>({start:0,cigar:'4M'})),...Array.from({length:2},()=>({start:0,cigar:'2M2I2M'})),{start:0,cigar:'1M2D1M'},...Array.from({length:5},()=>({start:0,cigar:'2M3I2M'}))];
    const b=mkb(rs),L=layoutReads(b,all(b),REF,0,undefined,{at:2,kind:'ins'},all(b));
    expect(L.groups!.map(g=>label(g,'ins'))).toEqual(['+3 insertion: 5 reads','+2 insertion: 2 reads','reference C: 6 reads','other: 1 read']);expect(L.groupKind).toBe('ins');
  });
  it('groups a deletion by its length, wherever it starts',()=>{
    const d=(s:number):R=>({start:0,cigar:`${s}M14D10M`}),b=mkb([d(10),{start:0,cigar:'50M'},d(15),d(20),d(10),{start:0,cigar:'50M'},d(15),d(20),{start:0,cigar:'18M4D10M'}]);
    const L=layoutReads(b,all(b),REF,0,undefined,{at:20,kind:'del'},all(b));
    expect(L.groups!.map(g=>label(g,'del'))).toEqual(['14 bp deletion: 6 reads','4 bp deletion: 1 read','reference C: 2 reads']);
  });
  it('a read whose N skip spans the column does not count there: it packs below and the totals stay depth plus deletions', ()=>{
    // 3 reads with T, 2 with C, 1 with a deletion over column 10, and 6 spliced reads (5M20N5M from column 3) that span it with an N.
    const rs:R[]=[...Array.from({length:3},()=>({start:5,cigar:'10M',seq:'CCCCCTCCCC'})),...Array.from({length:2},()=>({start:5,cigar:'10M'})),{start:5,cigar:'5M1D4M'},...Array.from({length:6},()=>({start:3,cigar:'5M20N5M'}))];
    const b=mkb(rs),kp=all(b),c=coverage(b,kp,0,40,REF);
    for(const kind of ['base','ins','del'] as const){
      const L=layoutReads(b,kp,REF,0,undefined,{at:10,kind},kp),G=L.groups!,pinned=G.reduce((a,g)=>a+g.rows,0);
      expect(G.find(g=>g.kind==='other')?.total??0,kind).toBe(kind==='del'?0:1);expect(G.reduce((a,g)=>a+g.total,0),kind).toBe(6);expect(pinned,kind).toBe(6);
      // The spliced reads sit below the last group.
      for(let k=0;k<L.idx.length;k++)if(b.start[L.idx[k]]===3)expect(L.row[k]).toBeGreaterThanOrEqual(pinned);
    }
    // Depth plus deletions at column 10 is 6, the same as the group totals.
    expect(c.depth[10]+c.del[10]).toBe(6);
    // A column that only spliced reads cross has no group at all: `No reads at`.
    expect(layoutReads(b,kp,REF,0,undefined,{at:20,kind:'base'},kp).groups).toEqual([]);
  });
  it('a read with an insertion and a base change joins the group of the kind clicked',()=>{
    const b=mkb([{start:0,cigar:'2M3I2M',seq:'CCAAATC'},{start:0,cigar:'4M'}]),g=(kind:'base'|'ins')=>layoutReads(b,all(b),REF,0,undefined,{at:2,kind},all(b)).groups!.map(x=>label(x,kind));
    expect(g('base')).toEqual(['T: 1 read','reference C: 1 read']);expect(g('ins')).toEqual(['+3 insertion: 1 read','reference C: 1 read']);
  });
  it('counts the reads that downsampling dropped in the total',()=>{
    const b=mkb(Array.from({length:200},(_,i)=>({start:0,cigar:'3M',seq:i%10<3?'CTC':'CCC',name:'n'+i}))),keep=all(b),ds=downsample(b,keep);expect(ds.length).toBe(100);
    const L=layoutReads(b,ds,REF,0,undefined,{at:1,kind:'base'},keep),t=L.groups![0],k=coverage(b,keep,0,3,REF);
    expect(t.total).toBe(60);expect(t.total).toBe(k.counts[4+3]);expect(t.n).toBeLessThan(60);expect(t.n).toBeGreaterThan(0);expect(label(t,'base')).toBe(`T: ${t.n} of 60 reads`);
    expect(L.groups![1]).toMatchObject({kind:'ref',total:140,n:100-t.n});
    // Without `keep` the totals are the laid-out counts.
    expect(layoutReads(b,ds,REF,0,undefined,{at:1,kind:'base'}).groups![0].total).toBe(t.n);
  });
  it('lays out as before without a group',()=>{
    const b=mkb([{start:0,cigar:'3M'},{start:0,cigar:'3M'}]),L=layoutReads(b,all(b),REF,0);expect(L.groups).toBeUndefined();expect(L.groupAt).toBeUndefined();expect([...L.row]).toEqual([0,1]);
  });
});

type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'line';x1:number;y1:number;x2:number;y2:number;stroke:string}|{k:'path';pts:number[];stroke:string|null;fill:string|null;a?:number;w?:number}|{k:'text';s:string;x:number;y:number;o:TextOpts};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string){this.calls.push({k:'line',x1,y1,x2,y2,stroke});}
  path(pts:number[],stroke:string|null,fill:string|null,a?:number,w?:number){this.calls.push({k:'path',pts,stroke,fill,a,w});}
  text(s:string,x:number,y:number,o:TextOpts){this.calls.push({k:'text',s,x,y,o});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(){}
  curve(){}curves(){}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
  get paths(){return this.calls.filter((q):q is Extract<Call,{k:'path'}>=>q.k==='path');}
  get texts(){return this.calls.filter((q):q is Extract<Call,{k:'text'}>=>q.k==='text');}
  get lines(){return this.calls.filter((q):q is Extract<Call,{k:'line'}>=>q.k==='line');}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
interface Mk{read:number[];pos:number[];len:number[]}
const marks=(m?:Mk)=>({read:Uint32Array.from(m?.read??[]),pos:Int32Array.from(m?.pos??[]),len:Int32Array.from(m?.len??[])});
interface Opt{mm?:[number,number,number,number?][];ins?:Mk;del?:Mk;rows?:number;sh?:Record<number,number>;counts?:Record<number,number[]>;insN?:Record<number,number>;delN?:Record<number,number>;insLen?:Record<number,number>;depth?:number;groups?:ReadGroup[];at?:number;kind?:'base'|'ins'|'del';n?:number}
function aln(reads:{s:number;e:number;f?:number;q?:number;row?:number}[],o:Opt={}):AlignmentData{
  const n=o.n??100,cov:Coverage={start:0,depth:new Uint32Array(n).fill(o.depth??10),counts:new Uint32Array(4*n),ins:new Uint32Array(n),del:new Uint32Array(n),shared:new Uint8Array(n),insAt:Int32Array.from(Object.keys(o.insLen??{}),Number),insLen:Uint16Array.from(Object.values(o.insLen??{}))};
  for(const [j,v] of Object.entries(o.sh??{}))cov.shared[+j]=v;for(const [j,v] of Object.entries(o.counts??{}))cov.counts.set(v,4*+j);for(const [j,v] of Object.entries(o.insN??{}))cov.ins[+j]=v;for(const [j,v] of Object.entries(o.delN??{}))cov.del[+j]=v;
  return {type:'alignment',start:0,end:n,truncated:false,tid:0,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},cov,batch:{n:reads.length,start:Int32Array.from(reads,x=>x.s),end:Int32Array.from(reads,x=>x.e),flag:Uint16Array.from(reads,x=>x.f??0),mapq:Uint8Array.from(reads,x=>x.q??60)} as never,
    layout:{idx:Uint32Array.from(reads,(_,i)=>i),row:Int32Array.from(reads,(x,i)=>x.row??i),rows:o.rows??reads.length,mm:{read:Uint32Array.from(o.mm?.map(m=>m[0])??[]),pos:Int32Array.from(o.mm?.map(m=>m[1])??[]),base:Uint8Array.from(o.mm?.map(m=>m[2])??[]),q:Uint8Array.from(o.mm?.map(m=>m[3]??255)??[])},ins:marks(o.ins),del:marks(o.del),clip:marks(),skip:marks(),
      ...(o.groups?{groups:o.groups,groupAt:o.at,groupKind:o.kind??'base'}:{})}};
}
const draw=(d:AlignmentData,v:ViewWindow,h=100,o:TrackConfig={})=>{const p=new Rec(),r=drawTrack(p,d,v,h,o,c);return {p,r};};
const v2=win(0,100,200),v7=win(0,100,700),vs=win(0,1000,100),one=[{s:0,e:100}],al=(q:{a?:number})=>q.a??1;

describe('reads: marks',()=>{
  const row=(p:Rec,fill:string)=>p.rects.filter(q=>q.fill===fill&&q.y>=47&&q.h<=12&&q.a!==0.12&&q.a!==0.08);
  it('at 2 px per base a shared mark is 2 px at full color and a single-read mark 1 px at 0.3',()=>{
    const {p}=draw(aln(one,{mm:[[0,10,4],[0,20,4]],sh:{10:8}}),v2);
    expect(row(p,c.base.T).map(q=>[q.x,q.w,q.h,al(q)])).toEqual([[20,2,10,1],[40,1,10,0.3]]);
    // A base that is not the shared one of its column is a single-read mark.
    expect(row(draw(aln(one,{mm:[[0,10,3]],sh:{10:8}}),v2).p,c.base.G).map(q=>[q.w,al(q)])).toEqual([[1,0.3]]);
  });
  it('a view with a shared change in each of 200,000 columns draws, with one hit for each, where a spread push of the hits would throw',()=>{
    const N=200000,sh:Record<number,number>={},counts:Record<number,number[]>={};for(let j=0;j<N;j++){sh[j]=j%2?1:4;counts[j]=j%2?[5,0,0,0]:[0,0,5,0];}
    const {r}=draw(aln([{s:0,e:N}],{n:N,sh,counts}),win(0,N,1200),300);
    expect(r.hits.filter(q=>q.key.startsWith('@')).length).toBeGreaterThan(150000);
  });
  it('under 1 px per base a pixel that holds a shared mark draws it, and others draw 1 px at 0.3',()=>{
    const {p}=draw(aln([{s:0,e:1000}],{n:1000,mm:[[0,100,4],[0,101,3],[0,200,3],[0,201,1],[0,300,3]],sh:{100:8}}),vs);
    expect(row(p,c.base.T).map(q=>[q.x,q.w,al(q)])).toEqual([[10,2,1]]);expect(row(p,c.base.A).map(q=>[q.x,q.w,al(q)])).toEqual([[20,1,0.3]]);expect(row(p,c.mismatch)).toHaveLength(0);expect(row(p,c.base.G).map(q=>[q.x,q.w,al(q)])).toEqual([[30,1,0.3]]);
  });
  it('a shared insertion is 2 px wide and a shared deletion 2 px high at full color; others are 1 px at 0.3',()=>{
    const {p}=draw(aln(one,{ins:{read:[0,0],pos:[10,20],len:[3,1]},del:{read:[0,0],pos:[30,40],len:[2,2]},sh:{10:16,30:32,31:32}}),v2);
    expect(row(p,c.insertion).map(q=>[q.x,q.w,q.h,al(q)])).toEqual([[19,2,10,1],[39.5,1,10,0.3]]);
    expect(row(p,c.deletion).map(q=>[q.x,q.y,q.w,q.h,al(q)])).toEqual([[60,52,4,2,1],[80,52.5,4,1,0.3]]);
  });
  it('a deletion is shared or not column by column',()=>{
    const {p}=draw(aln(one,{del:{read:[0],pos:[30],len:[4]},sh:{30:32,31:32}}),v2);
    expect(row(p,c.deletion).map(q=>[q.x,q.w,q.h,al(q)])).toEqual([[60,4,2,1],[64,4,1,0.3]]);
  });
  it('tiles at 7 px per base keep their box; a shared tile has a c.bg letter and any other tile is at 0.3 with a c.ink letter',()=>{
    const {p}=draw(aln(one,{mm:[[0,10,4],[0,20,4]],sh:{10:8}}),v7);
    expect(row(p,c.base.T).map(q=>[q.x,q.w,q.h,al(q)])).toEqual([[70.5,6,10,1],[140.5,6,10,0.3]]);
    const l=p.texts.filter(q=>q.s==='T');expect(l.map(q=>[q.x,q.o.fill])).toEqual([[73.5,c.bg],[143.5,c.ink]]);expect(l[0].o.font).toMatch(/^600 9px/);
    // Insertions and deletions keep their size at 7 px per base, at 0.3 unless shared.
    const q=draw(aln(one,{ins:{read:[0,0],pos:[10,20],len:[3,1]},del:{read:[0],pos:[30],len:[2]},sh:{10:16}}),v7).p;
    expect(row(q,c.insertion).map(al)).toEqual([1,1,1,0.3,0.3,0.3]);expect(row(q,c.deletion).map(x=>[x.x,x.w,x.h,al(x)])).toEqual([[210,14,2,0.3]]);
  });
});

describe('reads: bodies, bands and groups',()=>{
  const fills=(p:Rec,...f:string[])=>p.rects.filter(q=>f.includes(q.fill)&&q.y>=48);
  it('bodies are quiet with a 1.5 px cap at the 3\' end in rows of 10 and 4 px, and no point',()=>{
    const d=aln([{s:0,e:50},{s:0,e:50,f:16},{s:60,e:61}]),{p,r}=draw(d,v7,200);
    expect(fills(p,c.read.fwd,c.read.rev).map(q=>[q.fill,q.x,q.w,q.h])).toEqual([[c.read.fwd,0,350,10],[c.read.rev,0,350,10],[c.read.fwd,420,7,10]]);
    expect(fills(p,c.strand.fwdEdge,c.strand.revEdge).map(q=>[q.fill,q.x,q.w,q.h])).toEqual([[c.strand.fwdEdge,348.5,1.5,10],[c.strand.revEdge,0,1.5,10],[c.strand.fwdEdge,425.5,1.5,10]]);
    expect(p.paths.filter(q=>q.fill===c.strand.fwdEdge||q.fill===c.strand.revEdge)).toHaveLength(0);expect(fills(p,c.strand.fwd,c.strand.rev)).toHaveLength(0);
    expect(r.legend).toEqual(['quiet-fwd','quiet-rev']);
    const four=draw(aln(Array.from({length:15},(_,i)=>({s:0,e:50,row:i}))),v7,148,{readHeight:4}).p;expect(fills(four,c.strand.fwdEdge).map(q=>[q.w,q.h])).toEqual(Array.from({length:15},()=>[1.5,4]));
    const px1=draw(aln(Array.from({length:200},(_,i)=>({s:0,e:50,row:i}))),v7,148).p;expect(fills(px1,c.read.fwd)[0].h).toBe(1);expect(fills(px1,c.strand.fwdEdge)).toHaveLength(0);
  });
  it('a read narrower than 6 px keeps its cap, and one under 1.5 px wide is all cap',()=>{
    const edge=(p:Rec)=>fills(p,c.strand.fwdEdge,c.strand.revEdge).map(q=>[q.fill,q.x,q.w,q.h]);
    // 2 px per base: reads of 2 bases are 4 px wide, as a 150 bp read is at 30 kb.
    expect(edge(draw(aln([{s:10,e:12},{s:10,e:12,f:16}]),v2,200).p)).toEqual([[c.strand.fwdEdge,22.5,1.5,10],[c.strand.revEdge,20,1.5,10]]);
    const four=draw(aln(Array.from({length:15},(_,i)=>({s:10,e:12,row:i,f:i%2?16:0}))),v2,148,{readHeight:4}).p;
    expect(edge(four)).toEqual(Array.from({length:15},(_,i)=>[i%2?c.strand.revEdge:c.strand.fwdEdge,i%2?20:22.5,1.5,4]));
    // 0.1 px per base: a 5-base read draws 1 px wide, and its cap covers it.
    expect(edge(draw(aln([{s:100,e:105},{s:100,e:105,f:16}],{n:1000}),vs,200).p)).toEqual([[c.strand.fwdEdge,10,1,10],[c.strand.revEdge,10,1,10]]);
    expect(edge(draw(aln([{s:10,e:12}]),v2,200,{colorBy:'strand'}).p)).toEqual([[c.strand.fwdEdge,22.5,1.5,10]]);
    const px1=draw(aln(Array.from({length:200},(_,i)=>({s:10,e:12,row:i}))),v2,148).p;expect(edge(px1)).toHaveLength(0);
  });
  it('colorBy strand keeps the strand tints with the same cap',()=>{
    const {p,r}=draw(aln([{s:0,e:50},{s:0,e:50,f:16}]),v7,200,{colorBy:'strand'});
    expect(fills(p,c.strand.fwd,c.strand.rev).map(q=>q.fill)).toEqual([c.strand.fwd,c.strand.rev]);expect(fills(p,c.read.fwd,c.read.rev)).toHaveLength(0);
    expect(fills(p,c.strand.fwdEdge,c.strand.revEdge).map(q=>[q.x,q.w])).toEqual([[348.5,1.5],[0,1.5]]);expect(r.legend).toEqual(['fwd','rev']);
  });
  it('MAPQ 0 reads draw hollow, except under colorBy mapq, which draws as before',()=>{
    const d=()=>aln([{s:0,e:50,q:0},{s:0,e:50,q:5}]);
    for(const o of [{},{colorBy:'strand'}] as TrackConfig[]){
      const p=draw(d(),v7,200,o).p,hollow=p.paths.filter(q=>q.fill===c.bg);
      expect(hollow.map(q=>[q.stroke,q.w,q.pts])).toEqual([[c.softclip,1,[0.5,48.5,349.5,48.5,349.5,57.5,0.5,57.5]]]);expect(fills(p,c.read.fwd,c.strand.fwd)).toHaveLength(1);
    }
    const m=draw(d(),v7,200,{colorBy:'mapq'}).p;expect(m.paths.filter(q=>q.fill===c.bg).map(q=>q.stroke)).toEqual([c.softclip,c.strand.fwdEdge]);
    // In 1 px rows a hollow read is a line in c.softclip.
    const px1=draw(aln(Array.from({length:200},(_,i)=>({s:0,e:50,row:i,q:i?60:0}))),v7,148).p;expect(px1.rects.filter(q=>q.fill===c.softclip&&q.y===48)).toHaveLength(1);
  });
  it('each shared column draws a band over the read area and a 3 px coverage bar with its share in the change color',()=>{
    const d=()=>aln(one,{sh:{10:8,30:16,50:32},counts:{10:[0,7,0,3],20:[0,5,0,5]},insN:{30:4},delN:{50:5},depth:10});
    const {p}=draw(d(),v2,100),band=p.rects.filter(q=>q.a===0.12);
    expect(band.map(q=>[q.fill,q.x,q.y,q.w,q.h])).toEqual([[c.base.T,19.5,48,3,52],[c.insertion,58.5,48,3,52],[c.deletion,99.5,48,3,52]]);
    const bar=(x:number)=>p.rects.filter(q=>q.x===x&&q.y<40&&q.w===3).map(q=>[q.fill,+q.y.toFixed(2),+q.h.toFixed(2)]);
    expect(bar(19.5)).toEqual([[c.coverage,6,23.8],[c.base.T,29.8,10.2]]);expect(bar(58.5)).toEqual([[c.coverage,6,20.4],[c.insertion,26.4,13.6]]);
    // A deletion column spans depth plus del: 5 of 15 here, drawn to the height of the tallest column.
    expect(bar(99.5)).toEqual([[c.coverage,6,22.67],[c.deletion,28.67,11.33]]);
    // A column that is not shared stacks no base colors.
    expect(p.rects.filter(q=>q.y<40&&(q.fill===c.base.C||q.x===40||q.x===39.5))).toHaveLength(0);
    const wide=draw(d(),v7,100).p;expect(wide.rects.filter(q=>q.a===0.12).map(q=>[q.x,q.w])).toEqual([[70,7],[206.5,7],[350,7]]);
    // The bar stays 3 px at 7 px per base, centered on its column or on the boundary of an insertion.
    expect(wide.rects.filter(q=>q.y<40&&q.fill!==c.coverage&&q.fill!==c.bg).map(q=>[q.fill,q.x,q.w])).toEqual([[c.base.T,72,3],[c.insertion,208.5,3],[c.deletion,352,3]]);
    expect(wide.rects.filter(q=>q.y<40&&q.fill===c.coverage).map(q=>q.w)).toEqual([3,3,3]);
    // Coverage only: bars and no bands.
    const dn=draw(d(),v2,100,{mode:'density'});expect(dn.p.rects.filter(q=>q.a===0.12)).toHaveLength(0);expect(dn.p.rects.filter(q=>q.fill===c.base.T)).toHaveLength(1);expect(dn.r.legend).toEqual(['shared']);
  });
  it('a column with a base bit and the insertion bit draws its bar in the base color',()=>{
    const {p,r}=draw(aln(one,{sh:{10:24},counts:{10:[0,6,0,4]},insN:{10:4}}),v2,100);
    expect(p.rects.filter(q=>q.y<40&&q.fill===c.base.T)).toHaveLength(1);expect(p.rects.filter(q=>q.y<40&&q.fill===c.insertion)).toHaveLength(0);
    expect(r.hits.filter(x=>x.key[0]==='@').map(x=>x.key)).toEqual(['@10:b']);
  });
  it('under 7 px per base shared insertions and deletions get a size label on a c.bg chip at the top of the coverage area',()=>{
    const sh:Record<number,number>={40:16};for(let j=60;j<74;j++)sh[j]=32;
    const d=()=>aln(one,{sh,insN:{40:4,25:1},insLen:{40:3},ins:{read:[0],pos:[25],len:[7]}}),{p}=draw(d(),v2,100),t=p.texts.filter(q=>q.s==='+3'||q.s==='14 bp');
    expect(t.map(q=>[q.s,q.x,q.o.align])).toEqual([['+3',80,'center'],['14 bp',134,'center']]);expect(t.every(q=>q.y<=14&&q.o.fill===c.ink)).toBe(true);
    for(const q of t){const w=q.s.length*5+6;expect(p.rects.some(x=>x.fill===c.bg&&x.x===q.x-w/2&&x.w===w&&x.y<q.y)).toBe(true);}
    expect(p.texts.some(q=>q.s==='+7')).toBe(false);expect(draw(d(),v7,100).p.texts.some(q=>q.s==='+3'||q.s==='14 bp')).toBe(false);
  });
  it('groups draw hairlines 120 px each side of the column, a band per group and a label at the column',()=>{
    const G:ReadGroup[]=[{kind:'alt',key:4,row:0,rows:2,n:2,total:2},{kind:'ref',key:2,row:2,rows:1,n:1,total:5},{kind:'other',key:0,row:3,rows:1,n:1,total:1}];
    const d=aln([0,1,2,3].map(row=>({s:0,e:100,row})),{groups:G,at:50,sh:{50:8}}),{p}=draw(d,v7,200),X=353.5;
    expect(p.rects.filter(q=>q.a===0.08).map(q=>[q.fill,q.x,q.y,q.w,q.h])).toEqual([[c.base.T,X-120,47,240,24]]);
    expect(p.rects.filter(q=>q.fill===c.accentSoft).map(q=>[q.x,q.y,q.w,q.h])).toEqual([[X-120,71,240,12]]);
    expect(p.lines.filter(q=>q.stroke===c.line&&q.x1===X-120&&q.x2===X+120).map(q=>q.y1)).toEqual([71.5,83.5,95.5]);
    expect(p.texts.filter(q=>/read/.test(q.s)).map(q=>q.s)).toEqual(['T: 2 reads','reference C: 1 of 5 reads','other: 1 read']);
    // An insertion sits on the boundary before its column.
    const i=draw(aln([{s:0,e:100,row:0}],{groups:[{kind:'alt',key:3,row:0,rows:1,n:1,total:1}],at:50,kind:'ins',sh:{50:16}}),v7,200).p;
    expect(i.rects.filter(q=>q.a===0.08).map(q=>[q.fill,q.x])).toEqual([[c.insertion,230]]);expect(i.texts.map(q=>q.s)).toContain('+3 insertion: 1 read');
    // A group column outside the view draws none of it.
    expect(draw(d,win(60,100,280),200).p.rects.filter(q=>q.a===0.08)).toHaveLength(0);
  });
  it('hits run the coverage area, then the reads, then the shared columns',()=>{
    const {r}=draw(aln(one,{sh:{10:8,30:16,50:32,51:32}}),v7,100);
    expect(r.hits.map(x=>x.key)).toEqual(['c','0','@10:b','@30:i','@50:d','@51:d']);
    expect(r.hits[0]).toEqual({x:0,y:0,w:700,h:44,key:'c'});expect(r.hits[2]).toEqual({x:69,y:0,w:9,h:100,key:'@10:b'});expect(r.hits[3]).toMatchObject({x:205.5,w:9});
    // A hit is at least 9 px wide. Under 3 px per base a run of shared columns is one hit, at its column with the most reads.
    const low=draw(aln(one,{sh:{50:32,51:32,52:32},delN:{50:3,51:5,52:4}}),v2,100).r.hits.filter(x=>x.key[0]==='@');
    expect(low).toEqual([{x:98.5,y:0,w:9,h:100,key:'@51:d'}]);
    expect(draw(aln(one,{sh:{10:8}}),v7,100,{mode:'density'}).r.hits.map(x=>x.key)).toEqual(['c']);
  });
  it('a point on a read inside the hit of a shared column finds the column, and the read 1 px outside it',()=>{
    // The lookup of browser.ts: the last hit that holds the point.
    const {r}=draw(aln(one,{sh:{10:8}}),v7,100),at=(x:number,y:number)=>[...r.hits].reverse().find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.key;
    // The read spans x 0 to 700 in the row at y 48 to 58; the hit of column 10 spans x 69 to 78.
    expect([at(69,53),at(73.5,53),at(78,53)]).toEqual(['@10:b','@10:b','@10:b']);expect([at(68,53),at(79,53),at(400,53)]).toEqual(['0','0','0']);
    expect([at(73.5,20),at(400,20),at(400,90)]).toEqual(['@10:b','c',undefined]);
  });
  it('countsText gives the depth and the 6 counts of a column',()=>{
    const d=aln(one,{counts:{10:[1,2,3,4]},insN:{10:5},delN:{10:6}});expect(countsText(d.cov,10)).toBe('depth 10, A 1, C 2, G 3, T 4, ins 5, del 6');
  });
});

describe('reads: tokens',()=>{
  const lum=(hex:string)=>{const h=hex.length===4?'#'+[...hex.slice(1)].map(x=>x+x).join(''):hex,k=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const css=readFileSync('src/browser/style.css','utf8');
  it('every mark is at least 3:1 on --ak-read-fwd and --ak-read-rev in light, dark and auto',()=>{
    const get=(name:string,from:number)=>new RegExp('--ak-'+name+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
    const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto');expect(dark).toBeGreaterThan(0);expect(auto).toBeGreaterThan(dark);
    for(const from of [0,dark,auto])for(const body of ['read-fwd','read-rev'])for(const m of ['base-a','base-c','base-g','base-t','base-n','insertion','deletion','mismatch'])expect(ratio(get(m,from),get(body,from)),`${m} on ${body} from ${from}`).toBeGreaterThanOrEqual(3);
    expect(get('read-fwd',dark)).not.toBe(get('read-fwd',0));expect(get('read-fwd',auto)).toBe(get('read-fwd',dark));
    expect(c.read.fwd).toBe(get('read-fwd',0));expect(c.read.rev).toBe(get('read-rev',0));
  });
});

const H='https://h.test/',VCF=['##fileformat=VCFv4.2','##contig=<ID=chr1,length=40000>','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO','chr1\t3001\tsnv1\tC\tT\t.\tPASS\t.','chr1\t6000\tins1\tA\tAGGG\t.\tPASS\t.','chr1\t9000\tdel1\tACGTACGTACGTACG\tA\t.\tPASS\t.',''].join('\n');
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai','chrom.sizes':'chrom.sizes','v.vcf':te.encode(VCF)};W=870;reset();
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
const key=(el:Element,k:string)=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true});el.dispatchEvent(e);return e;};
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},SNV='chr1:2,901-3,100',INS='chr1:5,901-6,100',DEL='chr1:8,901-9,100';
const P=planted,T_SNV=`T ${P.snv.carriers} reads, reference ${P.snv.readsOver-P.snv.carriers} reads`;
/** The counts of a column as `countsText` gives them: `base` holds every read of `depth`, less the `alt` reads of another base. */
const col=(pos0:number,depth:number,o:{alt?:[string,number];ins?:number;del?:number}={})=>`depth ${depth}, ${[...'ACGT'].map(b=>`${b} ${b===CHR1[pos0]?depth-(o.alt?.[1]??0):b===o.alt?.[0]?o.alt[1]:0}`).join(', ')}, ins ${o.ins??0}, del ${o.del??0}`;
const C_SNV=`depth ${P.snv.readsOver}, A 0, C ${P.snv.readsOver-P.snv.carriers}, G 0, T ${P.snv.carriers}, ins 0, del 0`,C_INS=col(6000,P.insertions.readsOver,{ins:P.insertions.len3.count+P.insertions.len2.count});
const T_INS=`+3 insertion ${P.insertions.len3.count} reads, +2 insertion ${P.insertions.len2.count} reads, reference ${P.insertions.readsOver-P.insertions.len3.count-P.insertions.len2.count} reads`;
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!,body=(name='Reads')=>track(name).querySelector('.ak-body')!;
  const states:BrowserState[]=[];b.on('state',s=>states.push(s));
  /** The state of the track named `name`. */
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const live=()=>$('div.ak-sr[aria-live=polite]')!.textContent!;
  /** Waits for the fetch of the view to settle. */
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const click=(x:number,y:number,name='Reads')=>{ptr(body(name),'pointerdown',{x,y});ptr(body(name),'pointerup',{x,y});};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const go=async(l:string)=>{b.setLocus(l);await settle();};
  await settle(track()?'Reads':'Sequence');
  return {b,el,root,$,$$,track,sub,body,states,st,live,settle,click,open,go};
}
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));

describe('reads: clicks',()=>{
  it('a click on a shared change groups there and says the counts; the same click clears it',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV}),n=m.states.length;
    // Column 3,000 (0-based) spans x 435 to 439.35 at 4.35 px per base; y 20 is in the coverage bar.
    m.click(437,20);expect(m.st().group).toBe(3001);expect('groupKind' in m.st()).toBe(false);expect(m.states.length).toBe(n+1);expect(m.states[n].tracks.some(t=>t.group===3001)).toBe(true);
    await until(()=>m.live().startsWith('Grouped at'));expect(m.live()).toBe(`Grouped at chr1:3,001: ${T_SNV}; ${C_SNV}`);expect(m.live()).toBe('Grouped at chr1:3,001: T 12 reads, reference 19 reads; depth 31, A 0, C 19, G 0, T 12, ins 0, del 0');
    await m.settle();m.click(437,20);expect('group' in m.st()).toBe(false);expect(m.states.length).toBe(n+2);
    // A click on the band, in the read area, groups too.
    await m.settle();m.click(437,150);expect(m.st().group).toBe(3001);
  });
  it('a click on a read outside the hit of a shared column opens the read',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV});
    // The hit of column 3,000 spans x 432.7 to 441.7; x 450 is on a read of the first row, past it.
    m.click(450,53);await until(()=>m.$('.ak-detail'));expect('group' in m.st()).toBe(false);expect(m.$('.ak-detail')!.textContent).not.toContain('Coverage');
  });
  it('a click on another shared change moves the grouping, with its kind',async()=>{
    const m=await mk({tracks:[{...rdt,group:3001}],locus:SNV});await m.go(INS);expect(m.st().group).toBe(3001);
    m.click(435,150);expect(m.st()).toMatchObject({group:6001,groupKind:'ins'});
    await until(()=>m.live().startsWith('Grouped at chr1:6'));expect(m.live()).toBe(`Grouped at chr1:6,001: ${T_INS}; ${C_INS}`);
    await m.go(DEL);m.click((9005-8900)*4.35+2,20);expect(m.st()).toMatchObject({group:9006,groupKind:'del'});
    await until(()=>m.live().startsWith('Grouped at chr1:9'));expect(m.live()).toBe(`Grouped at chr1:9,006: 14 bp deletion ${P.deletion.carriers} reads, reference ${want('depth-del.txt')[9005-8950]} reads; ${col(9005,want('depth-del.txt')[9005-8950],{del:P.deletion.carriers})}`);
  });
  it('Esc clears the grouping when no panel is open and no item is current; Clear in the menu clears it',async()=>{
    const m=await mk({tracks:[{...rdt,group:3001}],locus:SNV}),t=m.track();
    t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();expect(m.$('.ak-detail')).not.toBeNull();
    key(m.root,'Escape');expect(m.$('.ak-detail')).toBeNull();expect(m.st().group).toBe(3001);
    key(m.root,'Escape');expect(m.st().group).toBe(3001);expect(m.live()).toBe('');
    // Esc in the locus field leaves the grouping and says nothing.
    const input=m.$<HTMLInputElement>('input')!;input.focus();key(input,'Escape');expect(m.st().group).toBe(3001);expect(m.live()).toBe('');
    key(m.root,'Escape');expect('group' in m.st()).toBe(false);expect(m.live()).toBe('Grouping cleared');
    // With no grouping left, Esc says nothing more.
    m.$('div.ak-sr[aria-live=polite]')!.textContent='x';key(m.root,'Escape');expect(m.live()).toBe('x');
    m.click(437,20);expect(m.st().group).toBe(3001);const menu=await m.open();expect(menu.textContent).toContain('Grouped at chr1:3,001');
    [...menu.querySelectorAll('button')].find(x=>x.textContent==='Clear')!.click();expect('group' in m.st()).toBe(false);expect(menu.textContent).not.toContain('Grouped at');
  });
  it('a move to another contig ends the grouping with one state event; setState keeps the group it carries',async()=>{
    const m=await mk({tracks:[{...rdt,group:6001,groupKind:'ins'}],locus:INS});await sleep(200);const n=m.states.length;
    // The move says nothing: the live region keeps the text it had.
    const sr=m.$('div.ak-sr[aria-live=polite]')!;expect(m.live()).toBe('');sr.textContent='x';
    m.b.setLocus('chr2:2,900-3,100');expect('group' in m.st()).toBe(false);expect('groupKind' in m.st()).toBe(false);
    await sleep(250);expect(m.states.length).toBe(n+1);expect(m.live()).toBe('x');await m.settle();expect(m.live()).toBe('x');sr.textContent='';expect(m.states[n].locus).toBe('chr2:2,900-3,100');expect(JSON.stringify(m.states[n])).not.toContain('group');
    const s=m.b.getState();m.b.setState({...s,locus:SNV,tracks:s.tracks.map(t=>t.id===m.track().dataset.id?{...t,group:3001}:t)});
    expect(m.st().group).toBe(3001);expect(m.b.getLocus()).toEqual({contig:'chr1',start:2901,end:3100});expect(m.states.length).toBe(n+2);
    // A grouping that setState brings is not announced: only a click, `g` and the panel button say the groups.
    await m.settle();expect(m.st().group).toBe(3001);expect(m.live()).toBe('');
  });
});

describe('reads: g',()=>{
  it('groups at the shared change nearest the center line, and clears on the next press',async()=>{
    const m=await mk({tracks:[rdt],locus:INS}),t=m.track();t.focus();
    const e=key(t,'g');expect(e.defaultPrevented).toBe(true);expect(m.st()).toMatchObject({group:6001,groupKind:'ins'});
    await until(()=>m.live().startsWith('Grouped at'));expect(m.live()).toBe(`Grouped at chr1:6,001: ${T_INS}; ${C_INS}`);
    key(t,'g');expect('group' in m.st()).toBe(false);expect('groupKind' in m.st()).toBe(false);expect(m.live()).toBe('Grouping cleared');
    await m.go(SNV);key(t,'g');expect(m.st().group).toBe(3001);expect('groupKind' in m.st()).toBe(false);
  });
  it('says so when the view holds no shared change, and types a g in the locus field',async()=>{
    const m=await mk({tracks:[rdt],locus:P.noShared.locus}),t=m.track();t.focus();
    key(t,'g');expect('group' in m.st()).toBe(false);expect(m.live()).toBe('No shared change in view');
    const input=m.$<HTMLInputElement>('input')!;input.focus();expect(key(input,'g').defaultPrevented).toBe(false);expect('group' in m.st()).toBe(false);
    // The key acts on a focused alignment track only.
    expect(key(m.track('Sequence'),'g').defaultPrevented).toBe(false);
  });
});

describe('reads: the grouping holds while panning',()=>{
  it('the fetch job carries group only while the position is in view',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),m=await mk({tracks:[{...rdt,group:3001}],locus:SNV}),id=m.track().dataset.id;
    const jobs=()=>fetch.mock.calls.map((x,i)=>({j:x[0],i})).filter(x=>x.j.track===id),data=async(k:number)=>await fetch.mock.results[jobs()[k].i].value as AlignmentData;
    expect(jobs()).toHaveLength(1);expect(jobs()[0].j.options.group).toBe(3001);expect([jobs()[0].j.start,jobs()[0].j.end]).toEqual([2700,3300]);
    expect((await data(0)).layout.groups!.map(g=>g.kind)).toEqual(['alt','ref']);expect((await data(0)).layout.groupAt).toBe(3000);
    // Inside the held window, with chr1:3,001 out of view: one fetch, laid out without groups.
    await m.go('chr1:3,051-3,250');expect(jobs()).toHaveLength(2);expect('group' in jobs()[1].j.options).toBe(false);expect('groupKind' in jobs()[1].j.options).toBe(false);
    expect((await data(1)).layout.groups).toBeUndefined();expect(m.st().group).toBe(3001);
    await m.go('chr1:3,061-3,260');expect(jobs()).toHaveLength(2);
    // Back in view: one fetch, grouped again.
    await m.go(SNV);expect(jobs()).toHaveLength(3);expect(jobs()[2].j.options.group).toBe(3001);expect((await data(2)).layout.groups).toHaveLength(2);expect(m.st().group).toBe(3001);
    await m.go('chr1:2,911-3,110');expect(jobs()).toHaveLength(3);
  });
});

describe('reads: readout and panels',()=>{
  it('the pointer readout over the coverage gives the counts, and over the reads the position only',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV}),tip=()=>m.$('.ak-tip')!;
    ptr(m.body(),'pointermove',{x:437,y:20});expect(tip().querySelector('b')!.textContent).toBe('3,001');
    expect(tip().querySelector('span')!.textContent).toBe(`depth ${P.snv.readsOver}, A 0, C ${P.snv.readsOver-P.snv.carriers}, G 0, T ${P.snv.carriers}, ins 0, del 0`);
    ptr(m.body(),'pointermove',{x:437,y:100});expect(tip().querySelector('b')!.textContent).toBe('3,001');expect(tip().querySelector('span')!.textContent).toBe('');
    ptr(m.body('Sequence'),'pointermove',{x:437,y:10});expect(tip().querySelector('span')!.textContent).toBe('');
  });
  it('the variant panel groups the reads at an SNV, an insertion and a deletion',async()=>{
    const m=await mk({tracks:[rdt,{url:H+'v.vcf',name:'Calls'}],locus:SNV}),t=m.track('Calls'),btn=()=>[...m.root.querySelectorAll<HTMLElement>('.ak-detail button')].find(x=>x.textContent==='Group reads here');
    for(const [l,want] of [[SNV,{group:3001}],[INS,{group:6001,groupKind:'ins'}],[DEL,{group:9001,groupKind:'del'}]] as const){
      await m.go(l);await m.settle('Calls');t.focus();key(t,'Enter');await until(btn);btn()!.click();
      expect(m.st()).toMatchObject(want);expect('groupKind' in m.st()).toBe('groupKind' in want);
    }
  });
  it('the variant panel has no group button where no alignment track holds the position',async()=>{
    const m=await mk({tracks:[{...rdt,visible:false},{url:H+'v.vcf',name:'Calls'}],locus:SNV}),t=m.track('Calls');await m.settle('Calls');
    t.focus();key(t,'Enter');await until(()=>/QUAL/.test(m.$('.ak-detail')!.textContent!));expect(m.$('.ak-detail')!.textContent).not.toContain('Group reads here');
  });
  it('the variant panel has no group button at a position of the loaded window that no read covers; a grouping there says No reads',async()=>{
    // The first read of chr1 starts at position 7: chr1:3 is in the window and has depth 0, and chr1:60 has reads.
    files['v.vcf']=te.encode(VCF.replace('chr1\t3001',`chr1\t3\tsnv0\t${CHR1[2]}\t${CHR1[2]==='T'?'G':'T'}\t.\tPASS\t.\nchr1\t3001`));
    const m=await mk({tracks:[rdt,{url:H+'v.vcf',name:'Calls'}],locus:'chr1:1-200'}),t=m.track('Calls');await m.settle('Calls');
    const br=m.b as unknown as {tracks:{id:string;data:AlignmentData}[];groupAt(t:unknown,pos:number,kind:string,toggle:boolean):void},tv=br.tracks.find(x=>x.id===m.track().dataset.id)!;
    expect([tv.data.start,tv.data.cov.depth[2]+tv.data.cov.del[2]]).toEqual([0,0]);expect(tv.data.cov.depth[59]).toBeGreaterThan(0);
    t.focus();key(t,'Enter');await until(()=>/QUAL/.test(m.$('.ak-detail')!.textContent!));expect(m.$('.ak-detail [role=heading]')!.textContent).toBe('snv0');expect(m.$('.ak-detail')!.textContent).not.toContain('Group reads here');
    // A grouping that still lands on a column without reads: no groups to list.
    br.groupAt(tv,2,'base',false);expect(m.st().group).toBe(3);await until(()=>m.live()!=='');expect(m.live()).toBe('No reads at chr1:3');
    br.groupAt(tv,59,'base',false);await until(()=>m.live().startsWith('Grouped at'));expect(m.live()).toMatch(/^Grouped at chr1:60: reference \d+ reads; depth \d+, A \d+, C \d+, G \d+, T \d+, ins 0, del 0$/);
  });
  it('a click on the coverage of a column that is not shared opens the coverage panel without a detail call',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),m=await mk({tracks:[rdt],locus:'chr1:1,901-2,100'}),n=m.states.length;
    m.click(437,20);await panelLoaded();const d=m.$('.ak-detail')!;expect(d).not.toBeNull();expect(d.getAttribute('aria-label')).toBe('Coverage detail');
    expect(d.querySelector('[role=heading]')!.textContent).toBe('Coverage chr1:2,001');expect([...d.querySelectorAll('dt')].map(x=>x.textContent)).toEqual(['Depth','A','C','G','T','Insertions','Deletions']);
    expect([...d.querySelectorAll('dd')].map(x=>+x.textContent!).slice(1,5).reduce((a,x)=>a+x,0)).toBe(+d.querySelector('dd')!.textContent!);
    expect(detail).not.toHaveBeenCalled();expect('group' in m.st()).toBe(false);expect(m.states.length).toBe(n);
  });
});

describe('reads: legend and menu',()=>{
  const keys=(m:{$$:(s:string)=>HTMLElement[]})=>m.$$('.ak-legend [data-key]').map(x=>x.dataset.key).filter(k=>k!=='seq');
  it('the legend lists the quiet bodies and the shared and single-read marks; strand puts its bodies first; coverage only gives shared',async()=>{
    expect(keys(await mk({tracks:[rdt],locus:SNV}))).toEqual(['quiet-fwd','quiet-rev','shared','single','insertion','deletion','softclip']);
    expect(keys(await mk({tracks:[{...rdt,colorBy:'strand'}],locus:SNV}))).toEqual(['fwd','rev','shared','single','insertion','deletion','softclip']);
    const d=await mk({tracks:[{...rdt,mode:'density'}],locus:SNV});expect(keys(d)).toEqual(['shared']);
    expect(d.$('.ak-legend')!.textContent).toContain('shared change');expect(d.$('.ak-legend')!.textContent).not.toContain('Load a sequence');
  });
  it('Color by and Group by are radio lists; Group by acts as g and shows the position with Clear',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV});let menu=await m.open();
    const radios=(g:string)=>[...menu.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)],on=(g:string)=>radios(g).filter(x=>x.getAttribute('aria-checked')==='true').map(x=>x.textContent),pick=(g:string,t:string)=>radios(g).find(x=>x.textContent===t)!.click();
    expect(radios('Color by').map(x=>x.textContent)).toEqual(['None','Strand','First-of-pair strand','MAPQ','Insert size and orientation','Tag','Base modifications']);expect(on('Color by')).toEqual(['None']);expect(radios('Color by').every(x=>x.classList.contains('ak-item')&&x.querySelector('.ak-check'))).toBe(true);
    pick('Color by','Strand');expect(m.st().colorBy).toBe('strand');expect(on('Color by')).toEqual(['Strand']);pick('Color by','None');expect('colorBy' in m.st()).toBe(false);
    // Up and Down move, select and wrap; one radio is a Tab stop.
    const cb=radios('Color by');cb[0].focus();key(cb[0],'ArrowUp');expect(document.activeElement).toBe(cb[6]);expect(m.st().colorBy).toBe('modifications');key(cb[6],'ArrowDown');expect(document.activeElement).toBe(cb[0]);expect('colorBy' in m.st()).toBe(false);
    expect(cb.map(x=>x.tabIndex)).toEqual([0,-1,-1,-1,-1,-1,-1]);
    expect(radios('Group by').map(x=>x.textContent)).toEqual(['None','Allele at a position','Tag']);expect(on('Group by')).toEqual(['None']);expect(menu.textContent).not.toContain('Grouped at');
    pick('Group by','Allele at a position');expect(m.st().group).toBe(3001);expect(on('Group by')).toEqual(['Allele at a position']);expect(menu.textContent).toContain('Grouped at chr1:3,001');
    // Sort at center and the grouping are one at a time.
    const sort=(t:string)=>[...menu.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label="Sort at center"] [role=radio]')].find(x=>x.textContent===t)!;
    sort('Base').click();expect(m.st().sortBy).toBe('base');expect('group' in m.st()).toBe(false);expect(on('Group by')).toEqual(['None']);expect(menu.textContent).not.toContain('Grouped at');
    pick('Group by','Allele at a position');expect(m.st().group).toBe(3001);expect('sortBy' in m.st()).toBe(false);expect(sort('None').getAttribute('aria-checked')).toBe('true');
    pick('Group by','None');expect('group' in m.st()).toBe(false);
    m.click(437,20);menu=await m.open();menu=menu??await m.open();expect(on('Group by')).toEqual(['Allele at a position']);
    [...menu.querySelectorAll('button')].find(x=>x.textContent==='Clear')!.click();expect('group' in m.st()).toBe(false);expect(on('Group by')).toEqual(['None']);
    // With no shared change in view the radio goes back to None.
    await m.go(P.noShared.locus);pick('Group by','Allele at a position');expect('group' in m.st()).toBe(false);expect(on('Group by')).toEqual(['None']);expect(m.live()).toBe('No shared change in view');
  });
  it('with no shared change in view, Down from None reaches Allele at a position and then Tag',async()=>{
    const m=await mk({tracks:[rdt],locus:P.noShared.locus}),menu=await m.open(),rs=()=>[...menu.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label="Group by"] [role=radio]')],on=()=>rs().filter(x=>x.getAttribute('aria-checked')==='true').map(x=>x.textContent);
    rs()[0].focus();key(rs()[0],'ArrowDown');
    // Nothing to group at: None stays checked and focus stays on the radio that was reached.
    expect(document.activeElement).toBe(rs()[1]);expect(document.activeElement!.textContent).toBe('Allele at a position');expect('group' in m.st()).toBe(false);expect(on()).toEqual(['None']);expect(m.live()).toBe('No shared change in view');
    key(document.activeElement!,'ArrowDown');expect(document.activeElement).toBe(rs()[2]);expect(document.activeElement!.textContent).toBe('Tag');expect(m.st().groupBy).toBe('tag');expect(on()).toEqual(['Tag']);
    // Up from Tag: still nothing to group at, so the tag grouping stays until None is reached.
    key(document.activeElement!,'ArrowUp');expect(document.activeElement).toBe(rs()[1]);expect(m.st().groupBy).toBe('tag');expect(on()).toEqual(['Tag']);
    key(document.activeElement!,'ArrowUp');expect(document.activeElement).toBe(rs()[0]);expect('groupBy' in m.st()).toBe(false);expect(on()).toEqual(['None']);
  });
});

describe('reads: state and config',()=>{
  it('group, groupKind and colorBy round-trip through getState, the hash and setState',async()=>{
    const m=await mk({tracks:[{...rdt,group:6001,groupKind:'ins',colorBy:'mapq'}],locus:INS}),s=m.b.getState();
    expect(m.st()).toMatchObject({group:6001,groupKind:'ins',colorBy:'mapq'});expect(readHash(writeHash(s,''))).toEqual(s);
    const bare={...s,tracks:s.tracks.map(({group:_g,groupKind:_k,colorBy:_c,...t})=>t)};m.b.setState(bare as BrowserState);expect(m.b.getState()).toEqual(bare);
    m.b.setState(s);expect(m.b.getState()).toEqual(s);
  });
  it('cleanState drops a group that is not a whole number of 1 or more and an unknown groupKind',()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    for(const g of [0,1.5,'3001',-3,NaN])expect('group' in t({group:g}),String(g)).toBe(false);
    expect(t({group:3001,groupKind:'snv'})).toEqual({id:'a',visible:true,height:100,group:3001});expect(t({group:3001,groupKind:'del'})).toMatchObject({group:3001,groupKind:'del'});
    expect('groupKind' in t({groupKind:'ins'})).toBe(false);expect('colorBy' in t({colorBy:'x'})).toBe(false);expect(t({colorBy:'strand'}).colorBy).toBe('strand');
  });
  it('checkConfig reports a bad group, groupKind and colorBy, and the track does not apply them',async()=>{
    const e=checkConfig({tracks:[{url:'a.bam',group:-1,colorBy:'x' as never,groupKind:'snv' as never},{url:'b.bam',group:3001,groupKind:'del',colorBy:'mapq'}]});
    expect(e.map(x=>x.message)).toEqual(['tracks[0].group: -1 is not a whole number of 1 or more','tracks[0].groupKind: "snv" is not \'ins\' or \'del\'','tracks[0].colorBy: "x" is not \'strand\' or \'firstOfPair\' or \'mapq\' or \'pairs\' or \'tag\' or \'modifications\'']);
    expect(e.every(x=>x.code==='format'&&x.trackId==='config')).toBe(true);expect(e[0].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', group: 3001 }]");
    const m=await mk({tracks:[{...rdt,group:1.5,colorBy:'x' as never}],locus:SNV});expect('group' in m.st()).toBe(false);expect('colorBy' in m.st()).toBe(false);
    const k=await mk({tracks:[{...rdt,group:3001,sortBy:'base'}],locus:SNV});expect(k.st().group).toBe(3001);expect('sortBy' in k.st()).toBe(false);
  });
});

describe('reads: without reference bases (Review Focus 10)',()=>{
  const file=(n:string,as=n)=>new File([raw(n)],as),sig=()=>new AbortController().signal;
  const job=(track:string,start:number,end:number,options:TrackConfig={}):FetchJob=>({track,contig:'chr1',start,end,bpPerPx:1,options});
  const bits=(d:AlignmentData,from:number,to:number)=>[...d.cov.shared.subarray(from-d.start,to-d.start)];
  const check=(i:AlignmentData,d:AlignmentData)=>{
    expect(i.noRef).toBe(true);expect(d.noRef).toBe(true);expect(i.cov.shared.some(x=>x&15)).toBe(false);expect(d.cov.shared.some(x=>x&15)).toBe(false);
    expect(i.cov.shared[6000-i.start]).toBe(16);expect(bits(d,9000,9014)).toEqual(new Array(14).fill(32));expect(i.layout.groups!.map(g=>groupLabel(g,'ins'))).toEqual(['+3 insertion: 9 reads','+2 insertion: 3 reads','reference: 19 reads']);
  };
  it('a host with no reference track sets no base bits and keeps shared insertions and deletions',async()=>{
    const h=new TrackHost(),t=resolveTrack({file:file('reads/reads.bam','reads.bam'),index:file('reads/reads.bam.bai','reads.bam.bai')});await h.open(t,{});
    check(await h.fetch(job(t.id,5900,6100,{group:6001,groupKind:'ins'}),sig()) as AlignmentData,await h.fetch(job(t.id,8950,9064),sig()) as AlignmentData);
  });
  it('a reference that holds only chr2 does the same for chr1, and a full one sets the base bit',async()=>{
    const h=new TrackHost(),t=resolveTrack({file:file('reads/reads.bam','reads.bam'),index:file('reads/reads.bam.bai','reads.bam.bai')});await h.open(t,{});
    const two=fa.slice(fa.indexOf('>chr2')),f2=resolveTrack({file:new File([two],'two.fa'),index:new File(['chr2\t12000\t6\t60\t61\n'],'two.fa.fai')});await h.open(f2,{});h.assembly({ref:f2.id});
    check(await h.fetch(job(t.id,5900,6100,{group:6001,groupKind:'ins'}),sig()) as AlignmentData,await h.fetch(job(t.id,8950,9064),sig()) as AlignmentData);
    const on2=await h.fetch({...job(t.id,100,200),contig:'chr2'},sig()) as AlignmentData;expect(on2.noRef).toBeUndefined();
    const f=resolveTrack({file:file('ref.fa'),index:file('ref.fa.fai')});await h.open(f,{});h.assembly({ref:f.id});
    const s=await h.fetch(job(t.id,2950,3050),sig()) as AlignmentData;expect(s.noRef).toBeUndefined();expect(s.cov.shared[3000-2950]).toBe(8);
    // A contig the file lacks is not a missing reference.
    expect((await h.fetch({...job(t.id,0,100),contig:'chrZ'},sig()) as AlignmentData).noRef).toBeUndefined();
  });
  it('with no assembly sequence the legend asks for one and g groups at the shared insertion',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),m=await mk({assembly:{chromSizes:H+'chrom.sizes'},tracks:[rdt],locus:INS}),d=await fetch.mock.results[0].value as AlignmentData;
    expect(d.noRef).toBe(true);expect(d.cov.shared.some(x=>x&15)).toBe(false);expect(d.cov.shared[6000-d.start]).toBe(16);
    expect(m.$('.ak-legend')!.textContent).toContain('Load a sequence to mark shared base changes');
    const t=m.track();t.focus();key(t,'g');expect(m.st()).toMatchObject({group:6001,groupKind:'ins'});
    await until(()=>m.live().startsWith('Grouped at'));expect(m.live()).toBe(`Grouped at chr1:6,001: ${T_INS}; ${C_INS}`);
    // With a sequence the note is absent.
    expect((await mk({tracks:[rdt],locus:INS})).$('.ak-legend')!.textContent).not.toContain('Load a sequence');
  });
  it('adding or removing the sequence track refetches the reads in view, so the shared marks and the note follow',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),m=await mk({assembly:{chromSizes:H+'chrom.sizes'},tracks:[{...rdt,id:'reads'}],locus:INS}),note=()=>m.$('.ak-legend')!.textContent!.includes('Load a sequence');
    const last=async()=>await fetch.mock.results.filter((_,k)=>fetch.mock.calls[k][0].track==='reads').at(-1)!.value as AlignmentData,n=()=>fetch.mock.calls.filter(c=>c[0].track==='reads').length;
    const n0=n();expect(note()).toBe(true);expect((await last()).noRef).toBe(true);
    const id=await m.b.addTrack({url:H+'ref.fa',name:'Seq'});await m.settle();
    expect(n()).toBe(n0+1);expect((await last()).noRef).toBeFalsy();expect(note()).toBe(false);
    m.b.removeTrack(id);await m.settle();
    expect(n()).toBe(n0+2);expect((await last()).noRef).toBe(true);expect(note()).toBe(true);
  });
});

describe('reads: base quality',()=>{
  it('markAlpha: the floors, the ramp and 0xFF',()=>{
    const f=(sh:boolean,q:number,on=true)=>markAlpha(sh,q,on);
    for(const [q,s,o] of [[2,0.6,0.1],[11,0.6,0.12],[17,0.8,0.24],[20,1,0.3],[255,1,0.3]]){expect(f(true,q)).toBeCloseTo(s,6);expect(f(false,q)).toBeCloseTo(o,6);}
    expect([f(true,2,false),f(false,2,false)]).toEqual([1,0.3]);expect([qf(255),qf(0),qf(5),qf(40)]).toEqual([1,0.2,0.2,1]);expect(qf(12.5)).toBeCloseTo(0.5,6);
  });
  it('gather, subset and whole keep qual per read; the batch of AlignmentData has an empty qual',async()=>{
    const f=rd(),wide=await f.read('chr1',5000,6000),nm=(b:ReadBatch,i:number)=>td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1])),q=(b:ReadBatch,i:number)=>Array.from(b.qual.subarray(b.seqOff[i],b.seqOff[i+1]));
    const by=new Map(Array.from({length:wide.n},(_,i)=>[nm(wide,i)+'@'+wide.start[i],q(wide,i)]));expect(wide.qual.some(x=>x!==255)).toBe(true);
    const nar=await f.read('chr1',5500,6000),left=await f.read('chr1',5300,5500),pick=Uint32Array.from(Array.from({length:left.n},(_,i)=>i).filter(i=>left.start[i]>=5300&&left.end[i]<=5500)),g=gather([[nar,Uint32Array.from(nar.start,(_,i)=>i)],[left,pick]]);
    expect(g.qual.length).toBe(g.seq.length);expect(g.n).toBeGreaterThan(nar.n);
    for(let i=0;i<g.n;i++)expect(q(g,i),nm(g,i)).toEqual(by.get(nm(g,i)+'@'+g.start[i]));
    const s=subset(wide,Uint32Array.from([0,1,3]));for(let i=0;i<3;i++)expect(q(s,i)).toEqual(q(wide,[0,1,3][i]));
    const h=new TrackHost(),t=resolveTrack({file:new File([raw('reads/reads.bam')],'reads.bam'),index:new File([raw('reads/reads.bam.bai')],'reads.bam.bai')});await h.open(t,{});
    const fr=resolveTrack({file:new File([raw('ref.fa')],'ref.fa'),index:new File([raw('ref.fa.fai')],'ref.fa.fai')});await h.open(fr,{});h.assembly({ref:fr.id});
    const d=await h.fetch({track:t.id,contig:'chr1',start:2950,end:3050,bpPerPx:1,options:{}},new AbortController().signal) as AlignmentData;
    expect(d.batch.qual.length).toBe(0);expect(d.layout.mm.q.length).toBe(d.layout.mm.base.length);expect(d.layout.mm.q.length).toBeGreaterThan(0);expect(d.layout.mm.q.some(x=>x!==255)).toBe(true);
  });
  it('layoutReads stores the quality of each mismatch in mm.q',()=>{
    const b=mkb([{start:0,cigar:'4M',seq:'CTCA',qual:9},{start:0,cigar:'3M',seq:'CCC',qual:30}]),L=layoutReads(b,all(b),'CCCC',0);
    expect([...L.mm.pos]).toEqual([1,3]);expect([...L.mm.q]).toEqual([9,9]);
    const s=mkb([{start:0,cigar:'4M',seq:'CTCA'}]);expect([...layoutReads(s,all(s),'CCCC',0).mm.q]).toEqual([255,255]);
  });
  it('quality never changes counts or the shared rule',()=>{
    const f=(q:number)=>pile(20,5,a=>({start:0,cigar:'3M',seq:a?'CTC':'CCC',qual:q})),lo=cv(f(2),0,3,'CCC'),hi=cv(f(40),0,3,'CCC');
    for(const k of ['depth','counts','ins','del','shared'] as const)expect([...lo[k]],k).toEqual([...hi[k]]);expect(lo.shared[1]).toBe(8);
  });
  // No alpha filter: a single-read mark at q 11 has alpha 0.12, the alpha of a shared-column band.
  const row=(p:Rec,fill:string)=>p.rects.filter(q=>q.fill===fill&&q.y>=47&&q.h<=12);
  it('a single-read mark at q 11 draws at 0.12, at 2 px per base and at 7 px per base',()=>{
    const d=aln(one,{mm:[[0,10,4,11]]});
    expect(row(draw(d,v2).p,c.base.T).map(q=>[q.x,q.w,+q.a!.toFixed(6)])).toEqual([[20,1,0.12]]);expect(row(draw(d,v7).p,c.base.T).map(q=>+q.a!.toFixed(6))).toEqual([0.12]);
  });
  it('under 1 px per base a cell takes the lowest quality of its marks: q 5 and q 40 draw at 0.1 and 0.3, shared at 0.6 and 1',()=>{
    const v=win(0,200,100),two=[{s:0,e:200,row:0},{s:0,e:200,row:1}];
    expect(row(draw(aln(two,{n:200,mm:[[0,10,4,5],[1,10,4,40]]}),v).p,c.base.T).map(q=>[q.y,q.w,+q.a!.toFixed(6)])).toEqual([[48,1,0.1],[60,1,0.3]]);
    expect(row(draw(aln(two,{n:200,mm:[[0,10,4,5],[1,10,4,40]],sh:{10:8}}),v).p,c.base.T).map(q=>[q.y,q.w,+q.a!.toFixed(6)])).toEqual([[48,2,0.6],[60,2,1]]);
    // Two marks in one cell: the lower quality sets the alpha, in either order; with shading off it is 0.3.
    for(const m of [[[0,10,4,40],[0,11,4,5]],[[0,10,4,5],[0,11,4,40]]] as [number,number,number,number][][])expect(row(draw(aln(one,{n:200,mm:m}),v).p,c.base.T).map(q=>+q.a!.toFixed(6))).toEqual([0.1]);
    expect(row(draw(aln(one,{n:200,mm:[[0,10,4,5],[0,11,4,40]]}),v,100,{quality:false}).p,c.base.T).map(q=>q.a)).toEqual([0.3]);
    // Two bases in one cell draw the base color of the lowest base (G before T) with the same alpha rule, and no pixel uses c.mismatch.
    const two2=draw(aln(one,{n:200,mm:[[0,10,4,5],[0,11,3,40]]}),v).p;expect(row(two2,c.base.G).map(q=>+q.a!.toFixed(6))).toEqual([0.1]);expect(row(two2,c.mismatch)).toEqual([]);expect(row(two2,c.base.T)).toEqual([]);
  });
  it('at 2 px per base a shared mismatch of q 2 draws at 0.6 and a single-read one at 0.1; shading off gives 1 and 0.3',()=>{
    const d=aln(one,{mm:[[0,10,4,2],[0,20,4,2]],sh:{10:8}});
    expect(row(draw(d,v2).p,c.base.T).map(q=>[q.x,q.w,q.a])).toEqual([[20,2,0.6],[40,1,0.1]]);
    expect(row(draw(d,v2,100,{quality:false}).p,c.base.T).map(q=>[q.x,q.w,q.a])).toEqual([[20,2,1],[40,1,0.3]]);
  });
  it('at 7 px per base the tile alpha follows markAlpha; the 0.6 T on the quiet body is bg, 0.1 and 0.3 are ink and 0.8 is bg (no tile loses its letter)',()=>{
    const {p}=draw(aln(one,{mm:[[0,10,4,2],[0,20,4,2],[0,30,4,17],[0,40,4]],sh:{10:8,30:8}}),v7),a=row(p,c.base.T).map(q=>q.a!);
    expect(a.map(x=>+x.toFixed(6))).toEqual([0.6,0.1,0.8,0.3]);
    expect(p.texts.filter(q=>q.s==='T').map(q=>[q.x,q.o.fill])).toEqual([[73.5,c.bg],[143.5,c.ink],[213.5,c.bg],[283.5,c.ink]]);
    const full=draw(aln(one,{mm:[[0,10,4,255]],sh:{10:8}}),v7).p;expect(full.texts.find(q=>q.s==='T')!.o.fill).toBe(c.bg);
  });
  // User decision of 21:00: the letter of a tile below alpha 1 is the better of ink and bg against the tile over the read body, with no lowest ratio.
  const hex=(n:string)=>[...readFileSync('src/browser/style.css','utf8').matchAll(new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})\\b','g'))][1][1];
  const dark=():Colors=>({...c,ink:hex('ink'),bg:hex('bg'),base:{A:hex('base-a'),C:hex('base-c'),G:hex('base-g'),T:hex('base-t'),N:hex('base-n')},read:{fwd:hex('read-fwd'),rev:hex('read-rev')},strand:{...c.strand,fwd:hex('strand-fwd'),rev:hex('strand-rev')}});
  const lets=(d:AlignmentData,o:TrackConfig={},k:Colors=c)=>{const p=new Rec();drawTrack(p,d,v7,100,o,k);return p.texts.filter(q=>/^600 9px/.test(q.o.font??'')).map(q=>[q.s,q.x,q.o.fill]);};
  it('letters, light: a 60% shared C tile over read-fwd has a bg letter, a 30% tile an ink letter and an alpha 1 tile a bg letter',()=>{
    const d=aln(one,{mm:[[0,10,2,2],[0,20,2],[0,30,2,255]],sh:{10:2,30:2}});
    expect(row(draw(d,v7).p,c.base.C).map(q=>q.a)).toEqual([0.6,0.3,1]);
    expect(lets(d)).toEqual([['C',73.5,c.bg],['C',143.5,c.ink],['C',213.5,c.bg]]);
    // Every base has a letter at the 60% floor on the quiet forward body: ink for A and G, bg for C and T.
    expect(lets(aln(one,{mm:[[0,10,1,2],[0,20,2,2],[0,30,3,2],[0,40,4,2]],sh:{10:1,20:2,30:4,40:8}}))).toEqual([['A',73.5,c.ink],['C',143.5,c.bg],['G',213.5,c.ink],['T',283.5,c.bg]]);
  });
  it('letters: the body under the tile decides, read by read, and bg is taken when it is the better color',()=>{
    // Color by strand: a 60% A is 4.58:1 in ink on strand-fwd and 4.31:1 at best on strand-rev, and both keep their letter; a 60% T is 4.66:1 in bg on strand-fwd.
    const d=aln([{s:0,e:50,row:0},{s:0,e:50,f:16,row:1}],{mm:[[0,10,1,2],[1,10,1,2],[0,20,4,2],[1,30,4,2]],sh:{10:1,20:8,30:8}});
    expect(lets(d,{colorBy:'strand'})).toEqual([['A',73.5,c.ink],['A',73.5,c.ink],['T',143.5,c.bg],['T',213.5,c.bg]]);
    // The same marks on the quiet bodies: A is ink on both, and T is bg.
    expect(lets(d)).toEqual([['A',73.5,c.ink],['A',73.5,c.ink],['T',143.5,c.bg],['T',213.5,c.bg]]);
    // A hollow MAPQ 0 read has the background under its tiles: a 60% T is 3.81:1 at best there, in bg, and a 60% A 5.33:1 in ink.
    expect(lets(aln([{s:0,e:50,q:0}],{mm:[[0,10,4,2],[0,20,1,2]],sh:{10:8,20:1}}))).toEqual([['T',73.5,c.bg],['A',143.5,c.ink]]);
    expect(lets(aln([{s:0,e:50,q:0}],{mm:[[0,10,5]]}))).toEqual([['N',73.5,c.ink]]);
    // Color by MAPQ: a read of MAPQ 20 or more has strand-fwd under its tiles, so the 60% T is bg; a read under 20 is hollow and its T is bg too.
    expect(lets(aln([{s:0,e:50},{s:0,e:50,q:5}],{mm:[[0,10,4,2],[1,10,4,2]],sh:{10:8}}),{colorBy:'mapq'})).toEqual([['T',73.5,c.bg],['T',73.5,c.bg]]);
  });
  it('letters, dark: a 60% shared G tile over read-fwd has a bg letter, a 60% A a bg letter, a 30% G an ink letter and an alpha 1 G a bg letter',()=>{
    const k=dark();expect([k.bg,k.ink,k.base.G,k.read.fwd]).toEqual(['#172333','#e3ecf5','#fbaf29','#26303f']);
    expect(lets(aln(one,{mm:[[0,10,3,2],[0,20,1,2],[0,30,3],[0,40,3,255]],sh:{10:4,20:1,40:4}}),{},k)).toEqual([['G',73.5,k.bg],['A',143.5,k.bg],['G',213.5,k.ink],['G',283.5,k.bg]]);
  });
  it('letter: measured from the given colors, bg at alpha 1, never no letter, ink for a color it cannot read',()=>{
    const k={ink:'#000',bg:'#fff'};
    expect(letter('#777',1,'#fff',k)).toBe('#fff');expect(letter('rgb(1 2 3)',1,'#fff',k)).toBe('#fff');
    // #000 at 50% over #fff is #808080: 5.32:1 for black, 3.95:1 for white.
    expect(letter('#000',0.5,'#fff',k)).toBe('#000');expect(letter('#000',0.5,'#fff',k)).toBe('#000');
    // #000 at 80% over #fff is #333333: 12.63:1 for white.
    expect(letter('#000',0.8,'#ffffff',k)).toBe('#fff');
    // #000 at 55% over #fff is #737373: 4.43:1 for black and 4.74:1 for white.
    expect(letter('#000',0.55,'#fff',k)).toBe('#fff');
    // A themed host: #808080 is 3.20:1 against #333 and 2.88:1 against #ddd, so the tile keeps its letter, in the better #333.
    expect(letter('#000',0.5,'#fff',{ink:'#333',bg:'#ddd'})).toBe('#333');
    // rgb() and rgba() are measured like hex, in either syntax; the alpha channel is ignored.
    expect(letter('rgb(0 0 0)',0.5,'rgb(255, 255, 255)',{ink:'rgb(0,0,0)',bg:'rgba(255,255,255,0.9)'})).toBe('rgb(0,0,0)');
    expect(letter('rgba(0, 0, 0, 1)',0.8,'rgb(255 255 255)',{ink:'rgb(0 0 0)',bg:'rgb(255 255 255 / 50%)'})).toBe('rgb(255 255 255 / 50%)');
    // A color it cannot read gives c.ink, where the bg would win at 80%.
    for(const [t,b,i,g] of [['color-mix(in srgb,red 50%,blue)','#fff','#000','#fff'],['#000','color-mix(in srgb,#000 25%,#fff)','#000','#fff'],['#000','#fff','black','#fff'],['#000','#fff','#000','white'],['#000','#fff','#000','hsl(0 0% 100%)']])expect(letter(t,0.8,b,{ink:i,bg:g}),t+b+i+g).toBe(i);
    // Past 512 answers the cache starts again and gives the same answers.
    for(let j=0;j<600;j++)letter('#000',0.3+j/1e4,'#fff',k);expect(letter('#000',0.5,'#fff',k)).toBe('#000');
  });
  it('insertion and deletion marks keep their alpha with any quality',()=>{
    const d=aln(one,{ins:{read:[0,0],pos:[10,20],len:[3,1]},del:{read:[0],pos:[30],len:[2]},mm:[[0,50,4,2]],sh:{10:16}});
    for(const o of [{},{quality:false}]){const p=draw(d,v2,100,o).p;expect(row(p,c.insertion).map(q=>al(q))).toEqual([1,0.3]);expect(row(p,c.deletion).map(q=>al(q))).toEqual([0.3]);}
  });
  it('a batch whose reads all have QUAL * draws shared marks at 1 and others at 0.3 with shading on (Review Focus 6)',()=>{
    const b=mkb(Array.from({length:20},(_,i)=>({start:0,cigar:'3M',seq:i<5?'CTC':'CCC'}))),L=layoutReads(b,all(b),'CCC',0),cov=cv(b,0,3,'CCC');
    expect(L.mm.q.length).toBe(5);expect(L.mm.q.every(x=>x===255)).toBe(true);expect(cov.shared[1]).toBe(8);
    const p=draw(aln(one,{mm:[[0,1,4,255],[0,2,4,255]],sh:{1:8}}),v7).p;expect(row(p,c.base.T).map(q=>q.a)).toEqual([1,0.3]);
  });
  it('Shade by base quality is a checkbox after Sort at center and View as pairs, on by default; it sets quality false, deletes the key and makes no fetch',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV}),menu=await m.open(),fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),n0=fetch.mock.calls.length;
    const rows=[...menu.querySelectorAll('[role=radiogroup],[role=checkbox]')].map(x=>x.getAttribute('aria-label')??x.textContent);expect(rows.indexOf('Shade by base quality')).toBe(rows.indexOf('Sort at center')+2);
    const c1=[...menu.querySelectorAll<HTMLElement>('[role=checkbox]')].find(x=>x.textContent==='Shade by base quality')!;
    expect(c1.getAttribute('aria-checked')).toBe('true');c1.click();expect(m.st().quality).toBe(false);expect(c1.getAttribute('aria-checked')).toBe('false');
    c1.click();expect('quality' in m.st()).toBe(false);await frame();expect(fetch.mock.calls.length).toBe(n0);
  });
  it('quality false survives cleanState, the hash and setState; a bad value is dropped and reported',async()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    expect(t({quality:false}).quality).toBe(false);expect('quality' in t({quality:'no'})).toBe(false);
    const m=await mk({tracks:[{...rdt,quality:false}],locus:SNV}),s=m.b.getState();expect(m.st().quality).toBe(false);expect(readHash(writeHash(s,''))).toEqual(s);
    const bare={...s,tracks:s.tracks.map(({quality:_q,...x})=>x)};m.b.setState(bare as BrowserState);expect('quality' in m.st()).toBe(false);m.b.setState(s);expect(m.b.getState()).toEqual(s);
    const e=checkConfig({tracks:[{url:'a.bam',quality:'no' as never}]});expect(e.map(x=>x.message)).toEqual(['tracks[0].quality: "no" is not true or false']);expect(e[0].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', quality: false }]");
    expect('quality' in (await mk({tracks:[{...rdt,quality:'no' as never}],locus:SNV})).st()).toBe(false);
  });
});

describe('reads: readHeight',()=>{
  const chk=(t:object)=>checkConfig({tracks:[{url:'a.bam',...t}]}).map(x=>[x.message,x.fix]);
  it('checkConfig takes auto, 10, 4 and 1 and reports anything else with an example',()=>{
    for(const v of ['auto',10,4,1])expect(chk({readHeight:v})).toEqual([]);
    expect(chk({readHeight:'tall'})).toEqual([['tracks[0].readHeight: "tall" is not \'auto\', 10, 4 or 1',"Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', readHeight: 4 }]"]]);
    expect(chk({readHeight:5})[0][0]).toBe('tracks[0].readHeight: 5 is not \'auto\', 10, 4 or 1');
  });
  it('the track does not apply a bad value, auto is no key, and the state keeps 10, 4 and 1 only',async()=>{
    const t=async(v:unknown)=>(await mk({tracks:[{...rdt,readHeight:v as never}],locus:SNV})).st();
    expect('readHeight' in await t('tall')).toBe(false);expect('readHeight' in await t('auto')).toBe(false);expect((await t(4)).readHeight).toBe(4);
    const s=(v:unknown)=>cleanState({v:1,locus:'chr1:1-5',tracks:[{id:'a',visible:true,height:80,readHeight:v}]})!.tracks[0].readHeight;
    expect([s(10),s(4),s(1),s(5),s('auto'),s('4')]).toEqual([10,4,1,undefined,undefined,undefined]);
    expect(STATE_KEYS).toContain('readHeight');
  });
  it('the menu row Read height writes 10, 4 or 1, and Auto deletes the key, with no fetch',async()=>{
    const m=await mk({tracks:[rdt],locus:SNV}),menu=await m.open(),fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),n0=fetch.mock.calls.length;
    const g=menu.querySelector('[role=radiogroup][aria-label="Read height"]')!,b=(t:string)=>[...g.querySelectorAll<HTMLElement>('[role=radio]')].find(x=>x.textContent===t)!;
    expect([...g.querySelectorAll('[role=radio]')].map(x=>x.textContent)).toEqual(['Auto','10 px','4 px','1 px']);expect(b('Auto').getAttribute('aria-checked')).toBe('true');
    b('4 px').click();expect(m.st().readHeight).toBe(4);b('1 px').click();expect(m.st().readHeight).toBe(1);b('10 px').click();expect(m.st().readHeight).toBe(10);
    b('Auto').click();expect('readHeight' in m.st()).toBe(false);await frame();expect(fetch.mock.calls.length).toBe(n0);
  });
});

describe('reads: config checks of the groupings',()=>{
  const B="tracks: [{ url: 'https://data.example.org/reads.bam', ",chk=(t:object)=>checkConfig({tracks:[{url:'a.bam',...t}]}).map(x=>[x.message,x.fix]);
  it('groupKind without group is reported with an example',()=>{
    expect(chk({groupKind:'ins'})).toEqual([["tracks[0].groupKind: \"ins\" is not used without a group position",`Set tracks like this:\n${B}group: 3001, groupKind: 'ins' }]`]]);
    expect(chk({group:3001,groupKind:'ins'})).toEqual([]);
  });
  it("group beside groupBy: 'tag' is reported, then sortBy, and sortBy beside group",()=>{
    const t={groupBy:'tag',groupTag:'HP'};
    expect(chk({...t,group:3001})).toEqual([["tracks[0].group: 3001 is not used beside groupBy: 'tag', which takes the place of an allele grouping",`Set tracks like this:\n${B}group: 3001 }]`]]);
    expect(chk({...t,sortBy:'base'})).toEqual([["tracks[0].sortBy: \"base\" is not used beside groupBy: 'tag', which takes the place of Sort at center",`Set tracks like this:\n${B}sortBy: 'base' }]`]]);
    expect(chk({group:3001,sortBy:'base'})).toEqual([["tracks[0].sortBy: \"base\" is not used beside group, which takes the place of Sort at center",`Set tracks like this:\n${B}sortBy: 'base' }]`]]);
    expect(chk({...t,group:3001,sortBy:'base'})).toHaveLength(2);expect(chk({...t})).toEqual([]);expect(chk({sortBy:'base'})).toEqual([]);
  });
  it('the allowed values come from one table that the track view, the state and the menu share',()=>{
    expect(ALLOWED).toEqual({colorBy:['strand','firstOfPair','mapq','pairs','tag','modifications'],junctions:['on','off'],groupBy:['tag'],sortBy:['base','strand','mapq'],groupKind:['ins','del'],modCode:['m','h','a','other'],layout:['overlay','stacked','heatmap'],scale:['shared','each'],arcs:['on','off']});
    expect(chk({colorBy:'x'})[0][0]).toBe('tracks[0].colorBy: "x" is not \'strand\' or \'firstOfPair\' or \'mapq\' or \'pairs\' or \'tag\' or \'modifications\'');
  });
});
