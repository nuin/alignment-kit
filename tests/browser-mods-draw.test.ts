import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import type {ReadBatch} from '../src/formats/bam';
import {coverage,junctions,layoutReads} from '../src/browser/data/alignment';
import {parseMods} from '../src/browser/data/mods';
import type {AlignmentData,ModCalls} from '../src/browser/data/types';
import {cutByte,modCols,modCount,modsNote,modsText,modView,MOD_NAME,type ModView} from '../src/browser/draw/mods';
import {TrackHost} from '../src/browser/host';
import {resolveTrack} from '../src/browser/config';
import type {FetchJob} from '../src/browser/host-util';
import type {TrackConfig} from '../src/browser/types';
import {mkb} from './bam-helpers';
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const sig=()=>new AbortController().signal,MOD={colorBy:'modifications'} as unknown as TrackConfig;
const job=(track:string,start:number,end:number,options:TrackConfig={}):FetchJob=>({track,contig:'chr1',start,end,bpPerPx:1,options});
const open=async(H:typeof TrackHost=TrackHost)=>{const h=new H(),t=resolveTrack({file:new File([raw('mods/mods.bam')],'mods.bam'),index:new File([raw('mods/mods.bam.bai')],'mods.bam.bai')});await h.open(t,{});return {h,t};};
const fix=async(H:typeof TrackHost=TrackHost)=>{const {h,t}=await open(H);return await h.fetch(job(t.id,20000,20200,MOD),sig()) as AlignmentData;};
const all=(b:ReadBatch)=>Uint32Array.from({length:b.n},(_,i)=>i);
function dat(b:ReadBatch,start=0,end=200):AlignmentData{
  const keep=all(b);return {type:'alignment',start,end,truncated:false,tid:0,cov:coverage(b,keep,start,end),layout:layoutReads(b,keep,undefined,start),batch:b,keep,junctions:junctions(b,keep,start,end),mods:parseMods(b,keep,1e6,start,end)};
}
const V=(k:number,code?:ModView['code']):ModView=>({k,code});
describe('mods: column counts and texts',()=>{
  it('cutByte gives 26, 52, 77, 103, 128, 154, 180, 205, 231 for 1 to 9',()=>{
    expect([1,2,3,4,5,6,7,8,9].map(cutByte)).toEqual([26,52,77,103,128,154,180,205,231]);
  });
  it('modView gives {k:5} for no options, and {k:7,code:\'h\'} for 0.7 and h',()=>{
    expect(modView({})).toEqual({k:5});expect(modView({modThreshold:0.7,modCode:'h'})).toEqual({k:7,code:'h'});
    expect(MOD_NAME).toEqual({m:'5mC',h:'5hmC',a:'6mA',other:'Other codes'});
  });
  it('modCols matches expected/columns.json at 0.5 and 0.8, all codes and one code',async()=>{
    const d=await fix(),ex=JSON.parse(readFileSync(dir+'mods/expected/columns.json','utf8')).columns as {pos:number;code?:ModView['code'];n:number;at:Record<string,number[]>}[];
    for(const e of ex){
      const j=e.pos-1-d.cov.start;
      for(const [key,at] of Object.entries(e.at)){
        const c=modCols(d,V(Math.round(+key*10),e.code));
        expect(c.n[j],`${e.pos} ${e.code} n`).toBe(e.n);expect([...c.at.slice(4*j,4*j+4)],`${e.pos} ${e.code} ${key}`).toEqual(at);
      }
    }
  });
  it('modCols returns the same arrays for the same cutoff and code, and new ones after a change',async()=>{
    const d=await fix(),a=modCols(d,V(5));
    expect(modCols(d,V(5))).toBe(a);expect(modCols(d,V(5)).n).toBe(a.n);
    const b=modCols(d,V(8));expect(b).not.toBe(a);expect(modCols(d,V(8,'m'))).not.toBe(b);
    expect(modCols(d,V(8,'m')).at).toHaveLength(4*d.cov.depth.length);expect(a.n).toHaveLength(d.cov.depth.length);
  });
  it('modsText gives the share, no calls, and the code name first',async()=>{
    const d=await fix(),j=(p:number)=>p-1-d.cov.start;
    expect(modsText(d,j(20026),V(5))).toBe('2 of 3 called bases at or above 0.5');
    expect(modsText(d,j(20026),V(5,'h'))).toBe('5hmC: 1 of 1 called bases at or above 0.5');
    expect(modsText(d,j(20025),V(5))).toBe('no calls');
    expect(modsText({...d,mods:undefined},j(20026),V(5))).toBe('');
  });
  it('modsText says calls not read here at and after cut',async()=>{
    class Low extends TrackHost{protected modCalls(){return 20;}}
    const d=await fix(Low),j=(p:number)=>p-1-d.cov.start;
    expect(d.mods!.cut).toBeDefined();
    expect(modsText(d,j(20031),V(5))).toBe('calls not read here');
    expect(modsText(d,j(20030),V(5))).toMatch(/of \d+ called bases at or above 0\.5$/);
  });
  it('modCount splits 20,026 by read strand: forward 2, 1, 0; reverse 0, 0, 1; by code 5mC 1 and 5hmC 1',async()=>{
    const d=await fix(),j=20026-1-d.cov.start,c=modCount(d,j,V(5));
    expect(c.fwd).toEqual([2,1,0]);expect(c.rev).toEqual([0,0,1]);expect(c.cls).toEqual([1,1,0,0]);
    const e=modCount(d,j,V(8));expect(e.fwd).toEqual([0,3,0]);expect(e.rev).toEqual([0,0,1]);
  });
  it('a read with calls on both strands at one column adds 2 bases (Review Focus 4)',()=>{
    const d=dat(mkb([{start:100,cigar:'5M',seq:'ACGTA',tags:['MM:Z:N+m?,2;N-m?,2;','ML:B:C,200,100']}]));
    const c=modCols(d,V(5));expect(c.n[102]).toBe(2);expect([...c.at.slice(408,412)]).toEqual([1,0,0,0]);
    expect(modCount(d,102,V(5)).fwd).toEqual([1,1,0]);
  });
  it('modsNote counts tagged, bad and noML reads, in the singular for 1',()=>{
    const m=(o:Partial<ModCalls>):ModCalls=>({off:new Uint32Array(1),pos:new Int32Array(0),p:new Uint8Array(0),k:new Uint8Array(0),tagged:0,bad:0,noML:0,...o});
    expect(modsNote([],5)).toBeUndefined();
    expect(modsNote([m({})],5)).toBe('No read in view has MM and ML tags.');
    expect(modsNote([m({tagged:3})],7)).toBe('Cutoff 0.7 picks colors only. Reads without MM and ML draw plain.');
    expect(modsNote([m({tagged:3,bad:1,noML:1})],5)).toBe('Cutoff 0.5 picks colors only. Reads without MM and ML draw plain. 1 read has MM and ML that cannot be read. 1 read lists calls without ML probabilities and draws plain.');
    expect(modsNote([m({tagged:3,bad:2,noML:1}),m({tagged:1,bad:1,noML:2})],5)).toBe('Cutoff 0.5 picks colors only. Reads without MM and ML draw plain. 3 reads have MM and ML that cannot be read. 3 reads list calls without ML probabilities and draw plain.');
  });
});
