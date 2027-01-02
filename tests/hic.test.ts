import {describe,expect,it} from 'vitest';
import {openHic} from '../src/formats/hic';
import {open} from '../src/formats/source';
import {budget} from '../src/formats/limits';
import {hicFile} from './hic-fixture';

const reader=(bytes:Uint8Array)=>openHic(open(bytes));
describe('observed Hi-C contacts',()=>{
  for(const version of [8,9])for(const dense of [true,false])for(const float of [true,false]){
    it(`v${version} ${dense?'dense':'sparse'} ${float?'float':'short'}`,async()=>{
      const f=await reader(hicFile(version,{dense,float,wideX:float,wideY:!float}));
      expect(f.lengths).toEqual([{name:'chr1',length:100000},{name:'chr2',length:100000}]);
      const d=await f.query('chr1',1000,6000,10,budget());
      expect([d.first,d.bin,d.n,d.max]).toEqual([1,1000,5,11]);
      expect(d.values[1*5+2]).toBe(7);
      expect(d.values[2*5+1]).toBe(7);
      expect(d.values[2*5+3]).toBe(11);
      expect(d.values.reduce((a,b)=>a+b,0)).toBe(36);
      expect((await f.query('chr2',0,100,1,budget())).n).toBe(0);
      expect((await f.query('chr1',22000,24000,1,budget())).max).toBe(0);
    });
  }
  it.each([[8,31],[9,12]])('uses v%d block coordinates on a window away from the origin',async(version,block)=>{
    const f=await reader(hicFile(version,{x0:13,y0:34,block,wideX:true,wideY:true}));
    const d=await f.query('chr1',13000,37000,5,budget());
    expect(d.values[21]).toBe(7);
    expect(d.values[22*d.n+1]).toBe(11);
    const distant=await reader(hicFile(version,{x0:13,y0:34,block,corrupt:true}));
    expect((await distant.query('chr1',70000,71000,5,budget())).max).toBe(0);
  });
  it('refuses damaged and unsupported inputs and excessive queries',async()=>{
    await expect(reader(hicFile(7))).rejects.toThrow('version');
    await expect(reader(hicFile().slice(0,70))).rejects.toThrow();
    for(const o of [{invalid:true},{corrupt:true},{bin:0}]){
      await expect(reader(hicFile(9,o)).then(f=>f.query('chr1',0,9000,2,budget()))).rejects.toThrow();
    }
    const f=await reader(hicFile());
    await expect(f.query('chr1',0,9000,2,{...budget(),records:1})).rejects.toThrow('too-large');
    await expect(f.query('chr1',0,9000,2,{...budget(),bytes:1})).rejects.toThrow('too-large');
    await expect(f.query('chr1',0,9000,2,budget(),AbortSignal.abort())).rejects.toMatchObject({name:'AbortError'});
  });
});

import {LIGHT} from '../src/browser/colors';
import {drawTrack,readout,SvgPainter,type Painter} from '../src/browser/painter';
import {formatOf,indexCandidates} from '../src/browser/config';
import {needsFetch,transferList} from '../src/browser/host-util';

it('discovers a self-indexed track and exports mirrored contacts at the hovered locations',async()=>{
  expect(formatOf('https://x/data.HIC?key=1')).toBe('hic');
  expect(indexCandidates('a.hic','hic')).toEqual([]);
  const r=await reader(hicFile()),d={type:'hic' as const,truncated:false,start:0,end:5000,...await r.query('chr1',0,5000,10,budget())};
  const v={start:0,end:5000,contig:'chr1',width:500};
  const svg=new SvgPainter(500,100);
  drawTrack(svg,d,v,100,{},LIGHT);
  expect(svg.toString()).toContain('x="200" y="60"');
  expect(svg.toString()).toContain('x="300" y="40"');
  expect(readout(d,v,100,{},LIGHT,250,70).map(l=>l.text)).toEqual(['chr1 2001–3000 × 3001–4000','Observed contacts: 7']);
  expect(readout(d,v,100,{},LIGHT,250,101)).toEqual([]);
  expect(transferList(d)).toEqual([d.values.buffer]);
  expect(needsFetch({...v,bpPerPx:10},{...v,bpPerPx:2},'hic')).toBe(true);
  const calls:Uint8ClampedArray[]=[];
  const p={clip(_x:number,_y:number,_w:number,_h:number,f:()=>void){f();},pixels(...a:Parameters<Painter['pixels']>){calls.push(a[6]);}} as Painter;
  drawTrack(p,d,v,100,{},LIGHT);
  drawTrack(p,d,{...v,start:5},100,{},LIGHT);
  drawTrack(p,d,v,100,{},{...LIGHT,accent:'#0ff'});
  expect(calls[0]).toBe(calls[1]);
  expect(calls[2]).not.toBe(calls[1]);
});
