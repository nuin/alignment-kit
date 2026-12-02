import {it,expect} from 'vitest';
import {buildCohort,sampleStats,cohortStats,depthClass,columnsFor,MAX_CELLS} from '../src/genome/cohort';
import type {Interval,Transcript,SampleInput} from '../src/genome/types';
const iv=(c:string,s:number,e:number):Interval=>({contig:c,start:s,end:e});
const IV=[iv('chr1',100,200),iv('chr1',300,400),iv('chr2',100,200)];
const smp=(name:string,d:number[],ivs=IV):SampleInput=>({name,regions:{intervals:ivs,depth:Float32Array.from(d)}});
const tx=(gene:string,contig:string,strand:'+'|'-',exons:[number,number][]):Transcript=>({gene,id:gene+'.1',contig,strand,exons,mane:true,coding:0});
it('drops mismatched samples with a warning naming them',()=>{
  const c=buildCohort([smp('a',[1,2,3]),smp('b',[4,5,6]),smp('odd',[1,2],IV.slice(0,2))],{});
  expect(c.samples).toEqual(['a','b']);expect(c.warnings.join()).toMatch(/odd/);expect(c.columns.length).toBe(3);
});
it('picks the interval list shared by most samples, ties to the first',()=>{
  const o=IV.slice(1);
  expect(buildCohort([smp('x',[1,2],o),smp('a',[1,2,3]),smp('b',[1,2,3])],{}).samples).toEqual(['a','b']);
  expect(buildCohort([smp('x',[1,2],o),smp('a',[1,2,3])],{}).samples).toEqual(['x']);
});
it('matches chr1 targets with 1 regions and keeps contig order',()=>{
  const r=[iv('1',100,200),iv('1',300,400),iv('2',100,200)];
  const c=buildCohort([smp('a',[1,2,3],r)],{targets:[iv('chr2',100,200),iv('chr1',100,200),iv('chr1',300,400)]});
  expect(c.samples).toEqual(['a']);expect(Array.from(c.depth)).toEqual([3,1,2]);
  const c2=buildCohort([smp('a',[1,2,3],r)],{targets:IV});
  expect(c2.samples).toEqual(['a']);expect(c2.columns.map(x=>x.interval.contig)).toEqual(['chr1','chr1','chr2']);
});
it('orders columns by first-appearing contig then position',()=>{
  const r=[iv('chr2',100,200),iv('chr1',300,400),iv('chr1',100,200)];
  const c=buildCohort([smp('a',[7,8,9],r)],{});
  expect(c.columns.map(x=>x.interval.start)).toEqual([100,100,300]);expect(c.columns[0].interval.contig).toBe('chr2');
  expect(Array.from(c.depth)).toEqual([7,9,8]);
});
it('labels exons by transcript order',()=>{
  const ex:[number,number][]=[[100,200],[300,400],[500,600],[700,800]];
  const g=new Map([['AAA',tx('Aaa','chr1','+',ex)],['BBB',tx('Bbb','chr2','-',[[100,200],[500,600]])]]);
  const ivs=[iv('chr1',150,350),iv('chr1',520,560),iv('chr1',900,950),iv('chr2',100,200),iv('chr2',500,600)];
  const c=buildCohort([smp('a',[1,1,1,1,1],ivs)],{genes:g});
  expect(c.columns.map(x=>x.exons)).toEqual([[1,2],[3],[],[2],[1]]);
  expect(c.columns[2].gene).toBeUndefined();expect(c.columns[3].strand).toBe('-');expect(c.columns[0].group).toBe(0);
  expect(c.columns[2].group).toBe(1);expect(c.columns[3].group).toBe(2);
  expect(c.columns[3].exons[0]).toBeGreaterThan(c.columns[4].exons[0]);
});
it('spans exons 3 and 4',()=>{
  const g=new Map([['A',tx('A','chr1','+',[[0,10],[20,30],[100,200],[300,400]])]]);
  expect(buildCohort([smp('a',[1],[iv('chr1',150,350)])],{genes:g}).columns[0].exons).toEqual([3,4]);
});
it('throws above the cell cap with both sizes',()=>{
  const t=new Array(MAX_CELLS+1) as Interval[];
  expect(()=>buildCohort([{name:'a',regions:{intervals:t,depth:new Float32Array(0)}}],{targets:t})).toThrow(/1 samples.*50000001/);
});
it('warns about pedigree and gene-model gaps',()=>{
  const c=buildCohort([smp('a',[1,2,3])],{genes:new Map([['A',tx('A','chr1','+',[[100,200]])]]),ped:[{family:'f',sample:'a',sex:1,affected:2},{family:'f',sample:'zz',sex:0,affected:0}]});
  expect(c.ped.get('a')?.sex).toBe(1);expect(c.warnings.join('|')).toMatch(/pedigree.*zz/);expect(c.warnings.join('|')).toMatch(/gene model.*2/);
});
it('keeps threshold bases aligned to reordered columns',()=>{
  const r=[iv('chr1',300,400),iv('chr1',100,200)];
  const s:SampleInput={name:'a',regions:{intervals:r,depth:Float32Array.from([1,2])},thresholds:{thresholds:[10,20],bases:Uint32Array.from([1,2,3,4])}};
  const c=buildCohort([s],{});expect(Array.from(c.depth)).toEqual([2,1]);expect(Array.from(c.bases!)).toEqual([3,4,1,2]);expect(c.thresholds).toEqual([10,20]);
  const bad:SampleInput={...s,name:'b',thresholds:{thresholds:[10],bases:Uint32Array.from([1,2])}};
  const c2=buildCohort([s,bad],{});expect(c2.bases).toBeUndefined();expect(c2.warnings.join()).toMatch(/thresholds/);
});
const fx=()=>buildCohort([smp('a',[5,15,25]),smp('b',[10,20,30])],{});
it('computes sample and cohort stats exactly',()=>{
  const c=fx(),s=sampleStats(c,20);
  expect(Array.from(s.mean)).toEqual([15,20]);expect(Array.from(s.covered)).toEqual([1/3,2/3].map(Math.fround));
  expect(Array.from(cohortStats(c,[10,20]))).toEqual([0.5,0,1,0.5,1,1]);
});
it('keeps an all-zero sample without NaN',()=>{
  const c=buildCohort([smp('dead',[0,0,0]),smp('ok',[30,30,30])],{}),s=sampleStats(c,20);
  expect(s.mean[0]).toBe(0);expect(s.covered[0]).toBe(0);expect(c.samples).toContain('dead');
  expect([...s.mean,...s.covered,...cohortStats(c,[10,20])].every(Number.isFinite)).toBe(true);
  expect(Array.from(sampleStats(buildCohort([],{}),20).mean)).toEqual([]);
  expect(Array.from(cohortStats(buildCohort([],{targets:IV}),[10]))).toEqual([0,0,0]);
});
it('classes depth',()=>{expect([0,9.9,10,19,20,99].map(d=>depthClass(d,[10,20]))).toEqual([0,0,1,1,2,2]);expect(depthClass(5,[])).toBe(0);});
it('selects columns by gene, case-insensitively',()=>{
  const g=new Map([['BRCA1',tx('Brca1','chr1','+',[[100,200],[300,400]])]]),c=buildCohort([smp('a',[1,2,3])],{genes:g});
  expect(columnsFor(c,['brca1','nope'])).toEqual({cols:[0,1],unknown:['nope']});
  expect(columnsFor(c,null).cols).toEqual([0,1,2]);
});
it('accepts targets in a different order and maps depth and bases by interval',()=>{
  const t=[iv('chr2',100,200),iv('chr1',300,400),iv('chr1',100,200)],th={thresholds:[10],bases:Uint32Array.from([1,2,3]),intervals:IV};
  const c=buildCohort([{...smp('a',[1,2,3]),thresholds:th},smp('b',[4,5,6])],{targets:t});
  expect(c.samples).toEqual(['a','b']);expect(c.columns.map(x=>x.interval.start)).toEqual([100,100,300]);
  expect(Array.from(c.depth)).toEqual([3,1,2,6,4,5]);expect(c.bases).toBeUndefined();
  const d=buildCohort([{...smp('a',[1,2,3]),thresholds:th}],{targets:t});expect(Array.from(d.bases!)).toEqual([3,1,2]);
  const e=buildCohort([{...smp('a',[1,2,3]),thresholds:{...th,intervals:[iv('chr1',1,2),IV[1],IV[2]]}}],{});expect(e.bases).toBeUndefined();expect(e.warnings.join()).toMatch(/thresholds/);
});
