// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {pack,rowOf} from '../src/browser/data/pack';
import {transferList} from '../src/browser/host-util';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {layoutOf,scaleOf} from '../src/browser/draw/signal';
import {layoutForced,line,manySources} from '../src/browser/msg';
import type {TrackConfig} from '../src/browser/types';
const H='https://h.test/';
/** Seeded bedGraph of `chr`: n lines of 10 bp, value sin(i/37+k)*10 plus LCG noise in [-0.5,0.5). */
const bg=(k:number,n=2000,chr='chr1'):string=>{let s=k*7919+1,o='';for(let i=0;i<n;i++){s=(Math.imul(s,1103515245)+12345)>>>0;o+=`${chr}\t${i*10}\t${i*10+10}\t${(Math.sin(i/37+k)*10+s/4294967296-0.5).toFixed(3)}\n`;}return o;};
const srcs=(n:number,chr='chr1')=>Array.from({length:n},(_,k)=>({text:bg(k,2000,chr),format:'bedgraph' as const,name:`s${k+1}`}));
describe('pack',()=>{
  it('pack and rowOf round trip Float32Array and Uint8Array rows',()=>{
    const f=[Float32Array.of(1,2,3),Float32Array.of(4,5,6)],p=pack(f,n=>new Float32Array(n));
    expect([...p]).toEqual([1,2,3,4,5,6]);expect([...rowOf(p,2,1)]).toEqual([4,5,6]);expect(rowOf(p,2,1).buffer).toBe(p.buffer);
    const u=pack([Uint8Array.of(7),Uint8Array.of(8),Uint8Array.of(9)],n=>new Uint8Array(n));expect([...rowOf(u,3,2)]).toEqual([9]);
    expect(()=>pack([Float32Array.of(1),Float32Array.of(1,2)],n=>new Float32Array(n))).toThrow(RangeError);
  });
  it('transferList returns the one buffer of a packed signal result',()=>{
    const v=pack([new Float32Array(4),new Float32Array(4)],n=>new Float32Array(n));
    expect(transferList({type:'signal',start:0,end:4,truncated:false,how:'mean',values:v,series:2})).toEqual([v.buffer]);
  });
});
describe('config',()=>{
  it('a track takes exactly one of url, file, text or sources',()=>{
    for(const t of [{url:H+'a.bw',sources:srcs(2)},{}])expect(()=>resolveTrack(t)).toThrow('A track needs exactly one of url, file, text or sources.');
  });
  it('sources resolve each input, copy source 1 into data and format, and hash every source into the ID',()=>{
    const t=resolveTrack({sources:[{url:H+'a.bw'},{text:bg(1),format:'bedgraph'}]});
    expect(t.type).toBe('signal');expect(t.sources!.map(s=>[s.name,s.format])).toEqual([['a.bw','bigwig'],['text','bedgraph']]);
    expect(t.data).toBe(t.sources![0].data);expect(t.format).toBe('bigwig');expect(t.name).toBe('a.bw and 1 more');
    expect(t.id).not.toBe(resolveTrack({url:H+'a.bw'}).id);expect(t.id).toBe(resolveTrack({sources:[{url:H+'a.bw'},{text:bg(1),format:'bedgraph'}]}).id);
  });
  it('a repeated default name gets (k) from 1, and a given name stays',()=>{
    expect(resolveTrack({sources:[{url:H+'x/a.bw'},{url:H+'y/a.bw'},{url:H+'b.bw'},{url:H+'z/a.bw',name:'mine'}]}).sources!.map(s=>s.name)).toEqual(['a.bw (1)','a.bw (2)','b.bw','mine']);
  });
  it('one source resolves like url with its name and color, and has no sources',()=>{
    const t=resolveTrack({name:'T',color:'#fff',sources:[{url:H+'a.bw',name:'A',color:'#123456'}]});
    expect(t.sources).toBeUndefined();expect(t.name).toBe('A');expect(t.options.color).toBe('#123456');expect(t.options.url).toBe(H+'a.bw');expect('sources' in t.options).toBe(false);
    expect(t.id).toBe(resolveTrack({url:H+'a.bw'}).id);
  });
  it('65 sources load 64 and checkConfig reports manySources',()=>{
    expect(resolveTrack({sources:srcs(65)}).sources).toHaveLength(64);
    expect(checkConfig({tracks:[{sources:srcs(65)}]}).map(e=>e.message)).toEqual([line(manySources('tracks[0].sources',65))]);
  });
  it('a source of another format resolves and keeps its format for the host to refuse',()=>{
    expect(resolveTrack({sources:[{url:H+'a.bw'},{url:H+'r.bam'}]}).sources![1].format).toBe('bam');
  });
  it('a non-signal type and bad source keys are config errors',()=>{
    const at=(t:TrackConfig)=>checkConfig({tracks:[t]}).map(e=>e.message.split(':')[0]);
    expect(at({type:'feature',sources:srcs(2)})).toEqual(['tracks[0].type']);expect(()=>resolveTrack({type:'feature',sources:srcs(2)})).toThrow(/type/);
    expect(at({sources:'x' as never})).toEqual(['tracks[0].sources']);
    expect(at({sources:[{url:H+'a.bw',text:'x'},{url:H+'b.bw',name:5 as never},{url:H+'c.bw',color:'url(x)'}]})).toEqual(['tracks[0].sources[0]','tracks[0].sources[1].name','tracks[0].sources[2].color']);
    expect(at({sources:srcs(2),layout:'grid' as never,scale:'log' as never})).toEqual(['tracks[0].layout','tracks[0].scale']);
  });
  it('a source that holds only a local file name is not a config error',()=>{
    expect(checkConfig({tracks:[{name:'Set',sources:[{local:'a.bw'},{local:'b.bw'},{url:H+'c.bw'}]}]})).toEqual([]);
  });
  it('layout overlay or stacked above 12 sources reports layoutForced',()=>{
    expect(checkConfig({tracks:[{sources:srcs(13),layout:'stacked'}]}).map(e=>e.message)).toEqual([line(layoutForced('tracks[0].layout','stacked',13))]);
    expect(checkConfig({tracks:[{sources:srcs(13),layout:'heatmap'}]})).toEqual([]);
  });
  it('layoutOf and scaleOf give the defaults by count',()=>{
    expect([4,5,12,13].map(n=>layoutOf(n))).toEqual(['overlay','stacked','stacked','heatmap']);expect(layoutOf(13,'overlay')).toBe('heatmap');expect(layoutOf(3,'heatmap')).toBe('heatmap');
    expect([scaleOf('stacked'),scaleOf('overlay'),scaleOf('heatmap'),scaleOf('stacked','shared')]).toEqual(['each','shared','shared','shared']);
  });
});
