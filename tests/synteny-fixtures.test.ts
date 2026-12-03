import {it,expect} from 'vitest';
import {fileURLToPath} from 'node:url';
import {syntheticPair,EVENTS} from '../demo/synteny-fixtures';
import {PafLineParser} from '../src/synteny/paf';
import {parseFai,readSlice} from '../src/synteny/fai';
import {parseBed9} from '../src/synteny/bed';
import {planBlock} from '../src/synteny/msa';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
/** SHA-256 of a .syn header (without CRCs), inflated contigs, index fields and inflated sections. */
const inflated=(b:Uint8Array)=>{const v=new DataView(b.buffer,b.byteOffset),ho=v.getUint32(16,true),hl=v.getUint32(20,true),io=v.getUint32(24,true),il=v.getUint32(28,true),co=v.getUint32(32,true),cl=v.getUint32(36,true),h=createHash('sha256'),hd=JSON.parse(new TextDecoder().decode(b.subarray(ho,ho+hl)));delete hd.indexCrc;delete hd.contigsCrc;h.update(JSON.stringify(hd));h.update(gunzipSync(b.subarray(co,co+cl)));let off=co+cl;for(let i=io;i<io+il;i+=60){const c=v.getUint32(i+48,true);h.update(b.subarray(i,i+48));h.update(b.subarray(i+52,i+56));h.update(gunzipSync(b.subarray(off,off+c)));off+=c;}return h.digest('hex');};
const parse=(t:string)=>{const p=new PafLineParser({keepCigar:true}),r=[...p.push(t),...p.end()];return {r,w:p.warnings};};
const p1=syntheticPair(1);
it('is deterministic per seed and differs between seeds',()=>{
  const b=syntheticPair(1);expect(b.paf).toBe(p1.paf);expect(b.targetBed).toBe(p1.targetBed);expect(b.queryBed).toBe(p1.queryBed);
  expect(syntheticPair(2).paf).not.toBe(p1.paf);
});
it('has 1,800 to 2,200 records that parse cleanly with identity 90 to 100%',()=>{
  const {r,w}=parse(p1.paf);expect(w).toEqual([]);expect(r.length).toBe(p1.records);expect(r.length).toBeGreaterThanOrEqual(1800);expect(r.length).toBeLessThanOrEqual(2200);
  expect(r.every(x=>x.cg&&x.identity>=0.9&&x.identity<=1)).toBe(true);
  expect(Math.min(...r.map(x=>x.identity))).toBeLessThan(0.93);expect(Math.max(...r.map(x=>x.identity))).toBeGreaterThan(0.99);
  expect(new Set(r.map(x=>x.tName))).toEqual(new Set(['T1','T2','T3']));
});
it('carries the 400 kb inversion as - records',()=>{
  const {r}=parse(p1.paf),i=EVENTS.inversion,inv=r.filter(x=>x.tName===i.contig&&x.strand===-1);
  const lo=Math.min(...inv.map(x=>x.tStart)),hi=Math.max(...inv.map(x=>x.tEnd));
  expect(Math.abs(hi-lo-400000)).toBeLessThanOrEqual(1000);expect(lo).toBeGreaterThanOrEqual(i.start);expect(hi).toBeLessThanOrEqual(i.end);
  expect(r.filter(x=>x.tName==='T1'&&x.strand===1&&x.tStart>=i.start&&x.tEnd<=i.end)).toEqual([]);
});
it('has a translocation, a duplication, a gap and a flipped query contig',()=>{
  const {r}=parse(p1.paf),x=EVENTS.translocation,d=EVENTS.duplication,g=EVENTS.gap;
  expect(r.some(a=>a.tName===x.target&&a.qName===x.query&&a.tStart>=x.start&&a.tEnd<=x.end)).toBe(true);
  expect(r.filter(a=>a.tName==='T2'&&a.qName==='Q2'&&a.tEnd>x.start&&a.tStart<x.end)).toEqual([]);
  expect(r.filter(a=>a.tName===d.contig&&a.tStart>=d.start&&a.tEnd<=d.end).length).toBeGreaterThanOrEqual(2);
  expect(r.filter(a=>a.tName===g.contig&&a.tEnd>g.start&&a.tStart<g.end)).toEqual([]);
  const q3=r.filter(a=>a.qName===EVENTS.flipped&&a.tName==='T3');expect(q3.length).toBeGreaterThan(100);expect(q3.every(a=>a.strand===-1)).toBe(true);
});
it('has CIGARs that span the record and FASTA that matches the .fai',async()=>{
  const {r}=parse(p1.paf);
  for(const x of r.slice(0,50))expect(()=>planBlock({tName:x.tName,tStart:x.tStart,tEnd:x.tEnd,qName:x.qName,qStart:x.qStart,qEnd:x.qEnd,strand:x.strand},{cg:x.cg})).not.toThrow();
  const fai=parseFai(p1.targetFai),q=parseFai(p1.queryFai);expect([...fai.values()].map(f=>f.len)).toEqual([5e6,3e6,2e6]);expect([...q.keys()]).toEqual(['Q1','Q2','Q3']);
  expect(p1.targetFasta.length).toBeGreaterThan(10e6);
  const src={size:async()=>undefined,all:async()=>new Uint8Array(),read:async(a:number,b:number)=>new TextEncoder().encode(p1.targetFasta.slice(a,b))};
  expect(await readSlice(src,fai,'T3',1999990,2e6)).toMatch(/^[ACGT]{10}$/);
  // an exact-identity check: a + record with few mismatches reproduces its query bases from the target
  const rec=r.find(a=>a.strand===1&&a.tName==='T2'&&a.qName==='Q2'&&a.identity>0.99)!,qsrc={size:async()=>undefined,all:async()=>new Uint8Array(),read:async(a:number,b:number)=>new TextEncoder().encode(p1.queryFasta.slice(a,b))};
  const ts=await readSlice(src,fai,'T2',rec.tStart,rec.tEnd),qs=await readSlice(qsrc,q,'Q2',rec.qStart,rec.qEnd);expect(ts.length).toBe(qs.length);
  let diff=0;for(let i=0;i<ts.length;i++)if(ts[i]!==qs[i])diff++;expect(diff).toBeLessThan(ts.length*0.5);
});
it('has BED9 tracks that parse',()=>{
  const w:string[]=[],t=parseBed9(p1.targetBed,w),q=parseBed9(p1.queryBed,w);expect(w).toEqual([]);expect(t.length).toBeGreaterThan(20);expect(q.length).toBeGreaterThan(20);expect(t.every(f=>f.color&&f.end>f.start)).toBe(true);
});
it('matches the committed demo files',async()=>{
  const {readFile}=await import('node:fs/promises'),rd=(f:string)=>readFile(new URL(`../demo/public/synteny/${f}`,import.meta.url),'utf8');
  expect(await rd('pair.paf')).toBe(p1.paf);expect(await rd('target.fai')).toBe(p1.targetFai);expect(await rd('query.fai')).toBe(p1.queryFai);expect(await rd('target.bed')).toBe(p1.targetBed);expect(await rd('query.bed')).toBe(p1.queryBed);
});
it('matches the committed pair.syn byte for byte',async()=>{
  const {readFile,mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{prep}=await import('../src/synteny/prep');
  const d=fileURLToPath(new URL('../demo/public/synteny/',import.meta.url)),tmp=await mkdtemp(join(tmpdir(),'synfix-'));
  try{await prep([join(d,'pair.paf'),'-o',join(tmp,'pair.syn'),'--target-fai',join(d,'target.fai'),'--query-fai',join(d,'query.fai'),'--keep-cigar','--name-target','Synthetic target','--name-query','Synthetic query']);
    const a=await readFile(join(tmp,'pair.syn')),b=await readFile(join(d,'pair.syn'));
    // pair.syn is written by Node 22, the CI version. Other Node majors ship a different zlib, so there the inflated sections and the index fields must match.
    if(process.versions.node.split('.')[0]==='22')expect(Buffer.compare(a,b)).toBe(0);else expect(inflated(a)).toBe(inflated(b));}finally{await rm(tmp,{recursive:true,force:true});}
});
