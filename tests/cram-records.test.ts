import {expect,it} from 'vitest';
import {decodeRecords} from '../src/formats/cram/records';
import {BamFile} from '../src/formats/bam';

const bytes=(s:string)=>Array.from(new TextEncoder().encode(s));
const text=(a:Uint8Array)=>new TextDecoder().decode(a);
const int=(n:number)=>n<0?[255,255,255,255,15]:n<128?[n]:[128|(n>>8),n&255];
const map=(items:number[][])=>{const data=[...int(items.length),...items.flat()];return [...int(data.length),...data];};
const ext=[1,1,1],stop=[5,2,0,1];
function header(names=true,dict=[0],tags:number[][]=[],overrides:Record<string,number[]>={}){
  const fields:Record<string,number[]>={...Object.fromEntries('BF CF RL AP RG MF NS NP TS NF TL FN FC FP DL RS HC PD BA BS MQ QS'.split(' ').map(k=>[k,ext])),RN:stop,IN:stop,SC:stop,BB:stop,QQ:[4,6,...ext,...ext],...overrides};
  return Uint8Array.from([
    ...map([[...bytes('SM'),27,27,27,27,27],[...bytes('TD'),dict.length,...dict],[...bytes('RN'),+names]]),
    ...map(Object.entries(fields).map(([k,e])=>[...bytes(k),...e])),...map(tags)
  ]);
}
const slice={id:2,start:5,span:16,count:1,counter:90},ref='ACGTACGTACGTACGT';
const run=(data:number[],h=header(),count=1,core:number[]=[])=>decodeRecords(h,Uint8Array.from(core),new Map([[1,Uint8Array.from(data)]]),{...slice,count},ref,['grp']);
const tags=(batch:ReturnType<typeof run>,i=0)=>BamFile.prototype.tagsText(batch,i);
it('reconstructs mapped features in stream order, preserving clips, skips, qualities and edit tags',()=>{
  const b=run([0,1,8,0,0,114,0,0,7,
    72,1,2,83,0,84,0,88,2,1,105,1,65,68,1,1,78,1,2,80,1,1,60,1,2,3,4,5,6,7,8]);
  // 2H 1S AC->AG 1I 1D T 2N G 1P TA
  expect(text(b.seq)).toBe('TAGATGTA');expect([...b.cigar]).toEqual([37,20,32,17,18,16,35,16,22,32]);
  expect([...b.qual]).toEqual([1,2,3,4,5,6,7,8]);expect(b.mapq[0]).toBe(60);
  expect([b.start[0],b.end[0]]).toEqual([4,13]);
  expect(tags(b)).toEqual(['MD:Z:1C0^G4','NM:i:3','RG:Z:grp']);
});
it('resolves downstream and detached mates before filtering, sharing omitted names',()=>{
  const b=run([65,4,3,0,...int(-1),1,0,0,60, 1,2,2,1,0,3,120,0,4,33,19,0,0,20,
    ...int(145),0,4,2,0,0,0,40],header(false),3);
  expect([...b.matePos]).toEqual([7,32,4]);expect([...b.mateRef]).toEqual([2,4,2]);
  expect([...b.flag]).toEqual([97,41,145]);expect([...b.tlen]).toEqual([7,19,-7]);
  const names=[0,1,2].map(i=>text(b.names.subarray(b.nameOff[i],b.nameOff[i+1])));
  expect(names[0]).toBeTruthy();expect(names).toEqual([names[0],'x',names[0]]);
  expect([...b.qual]).toEqual(Array(9).fill(255));
});
it('keeps binary auxiliary tags, explicit edit tags and sparse feature qualities',()=>{
  const codes=['SAZ','MMZ','MLB','NMC','MDZ'];
  const h=header(true,[...bytes(codes.join('')),0],codes.map(k=>[224,...bytes(k),4,6,...ext,...ext]));
  const field=(s:string)=>[s.length,...bytes(s)];
  const b=run([0,0,4,0,...int(-1),114,0,0,...field('chr2,8,+,4M,42,1;\0'),...field('C+m,0;\0'),6,67,1,0,0,0,240,1,8,...field('4\0'),
    3,66,1,65,50,81,1,25,113,1,2,60,35,42],h);
  expect(tags(b)).toEqual(['SA:Z:chr2,8,+,4M,42,1;','MM:Z:C+m,0;','ML:B:C,240','NM:i:8','MD:Z:4']);
  expect([...b.qual]).toEqual([50,25,60,35]);
});
it('decodes canonical Huffman, beta, gamma and subexponential codes from a shared core block',()=>{
  const h=header(true,[0],[],{BF:[3,6,2,4,0,2,1,1],RL:[6,2,0,3],AP:[7,2,0,1],MQ:[9,1,0]});
  // BF=0, RL=3, AP=1, MQ=5, padding.
  const b=run([0,0,97,0,0,0],h,1,[0b00110100,0b10100000]);
  expect(text(b.seq)).toBe('CGT');expect(b.mapq[0]).toBe(5);
});
it('rejects unsupported encodings, broken streams and unsafe lengths before allocation',()=>{
  expect(()=>run([],header(true,[0],[],{BF:[13,0]}))).toThrow('codec');
  expect(()=>run([0,1,2,0,0,114])).toThrow('format');
  expect(()=>run([0,0,241,0,0,0,0])).toThrow('too-large');
  expect(()=>run([0,0,4,0,0,114,0,0,1,68,1,40,60])).toThrow('format');
  expect(()=>run([65,4,4,0,0,114,0,9,0,0,60])).toThrow('format');
});
it('keeps missing sequence empty while reconstructing CIGAR and placed unmapped reads',()=>{
  const b=run([0,8,5,0,...int(-1),120,0,0,0,60,4,1,2,3,0,121,0,0,65,67,11,12],header(),2);
  expect([...b.seqOff]).toEqual([0,0,2]);expect(text(b.seq)).toBe('AC');expect([...b.qual]).toEqual([11,12]);
  expect([...b.end]).toEqual([9,8]);expect([...b.cigarOff]).toEqual([0,1,1]);expect([...b.cigar]).toEqual([80]);
  expect(tags(b)).toEqual([]);expect(tags(b,1)).toEqual(['RG:Z:grp']);
});
it('checks the consumption of interleaved external and core blocks against the slice count',()=>{
  const data=[0,0,2,0,0,114,0,0,0,60];
  expect(()=>run([...data,123])).toThrow('format');
  expect(()=>run(data,header(),1,[1])).toThrow('format');
});
it('rejects malformed embedded tags, invalid feature positions and oversized byte arrays',()=>{
  const h=header(true,[...bytes('MLB'),0],[[224,...bytes('MLB'),4,6,...ext,...ext]]);
  expect(()=>run([0,0,1,0,0,114,0,0,6,67,5,0,0,0,240,0,60],h)).toThrow('format');
  expect(()=>run([0,0,1,0,0,114,0,0,241,0,0,0,0],h)).toThrow('too-large');
  expect(()=>run([0,0,1,0,0,114,0,0,1,88,2,1,60])).toThrow('format');
});
it('treats out-of-range bases as N only beyond a verified chromosome end',()=>{
  const data=[0,0,4,14,0,114,0,0,0,60];
  expect(()=>run(data)).toThrow('format');
  const b=decodeRecords(header(),new Uint8Array(),new Map([[1,Uint8Array.from(data)]]),{...slice,atEnd:true},ref,['grp']);
  expect(text(b.seq)).toBe('GTNN');expect(b.end[0]).toBe(22);
});
