// @vitest-environment jsdom
import {describe,expect,it,vi} from 'vitest';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {pack,rowOf} from '../src/browser/data/pack';
import {transferList} from '../src/browser/host-util';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {layoutOf,scaleOf} from '../src/browser/draw/signal';
import {layoutForced,line,manySources,sourceFormat} from '../src/browser/msg';
import {TrackHost} from '../src/browser/host';
import type {SignalData} from '../src/browser/data/types';
import {TabixFile} from '../src/formats/tabix-file';
import {abortError,BrowserTrackError,FIX} from '../src/formats/errors';
import type {TrackConfig} from '../src/browser/types';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
// jsdom has its own Uint8Array, so the node TextEncoder gives bytes that fail `instanceof Uint8Array` in `open`.
vi.stubGlobal('TextEncoder',class{encode(s:string){return new Uint8Array(Buffer.from(s));}});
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

describe('host',()=>{
  const J=(t:{id:string},contig='chr1')=>({track:t.id,contig,start:0,end:20000,bpPerPx:20,options:{}}),sig=()=>new AbortController().signal;
  const one=async(src:TrackConfig,contig='chr1')=>{const h=new TrackHost(),s=resolveTrack(src);await h.open(s,{});return (await h.fetch(J(s,contig),sig())) as SignalData;};
  const open=async(src:TrackConfig)=>{const h=new TrackHost(),t=resolveTrack(src);return {h,t,info:await h.open(t,{})};};
  const rows=(d:SignalData,n:number,k:number)=>[...rowOf(d.values,n,k)];
  it('3, 10 and 50 text sources give px*n values in series n, each row as its source alone',async()=>{
    for(const n of [3,10,50]){
      const {h,t}=await open({sources:srcs(n)}),d=(await h.fetch(J(t),sig())) as SignalData;
      expect(d.values.length).toBe(1000*n);expect(d.series).toBe(n);
      expect(rows(d,n,0)).toEqual([...(await one(srcs(n)[0])).values]);expect(rows(d,n,n-1)).toEqual([...(await one(srcs(n)[n-1])).values]);
    }
  });
  it('union contigs keep source order and map chr1 to a source named 1',async()=>{
    const a={text:bg(0),format:'bedgraph' as const},b={text:bg(1,2000,'1'),format:'bedgraph' as const},{h,t,info}=await open({sources:[a,b]});
    expect(info.contigs).toEqual(['chr1','1']);
    const d=(await h.fetch(J(t,'chr1'),sig())) as SignalData;expect(rows(d,2,1)).toEqual([...(await one(b,'1')).values]);
  });
  it('a source without the contig gives a NaN row and no bad entry',async()=>{
    const {h,t}=await open({sources:[{text:bg(0),format:'bedgraph'},{text:bg(1,2000,'chr2'),format:'bedgraph'}]}),d=(await h.fetch(J(t),sig())) as SignalData;
    expect(rows(d,2,1).every(Number.isNaN)).toBe(true);expect(rows(d,2,0).some(x=>!Number.isNaN(x))).toBe(true);expect(d.bad).toBeUndefined();
  });
  it('a source of another format fails alone at open with sourceFormat',async()=>{
    const {h,t,info}=await open({sources:[...srcs(2),{text:'x',format:'bam' as never,name:'r'}]});
    expect(info.bad).toEqual([{i:2,code:'format',message:'bam is not a signal format, so this source does not load',fix:sourceFormat('sources[2]','bam').fix}]);
    const d=(await h.fetch(J(t),sig())) as SignalData;expect(d.series).toBe(3);expect(d.values.length).toBe(3000);expect(rows(d,3,2).every(Number.isNaN)).toBe(true);
  });
  it('a File with a wrong BigWig magic fails alone and the 9 others fetch',async()=>{
    const l=srcs(10) as TrackConfig[] as any[];l[3]={file:new File([new Uint8Array(64)],'bad.bw')};
    const {h,t,info}=await open({sources:l}),d=(await h.fetch(J(t),sig())) as SignalData;
    expect(info.bad!.map(b=>b.i)).toEqual([3]);expect(rows(d,10,3).every(Number.isNaN)).toBe(true);
    for(const k of [0,1,2,4,5,6,7,8,9])expect(rows(d,10,k).some(x=>!Number.isNaN(x))).toBe(true);
  });
  it('every source failing rejects open with the error of source 1',async()=>{
    const t=resolveTrack({sources:[{file:new File([new Uint8Array(64)],'a.bw')},{file:new File([new Uint8Array(64)],'b.bw')}]});
    await expect(new TrackHost().open(t,{})).rejects.toMatchObject({code:'format',trackId:t.id});
  });
  it('a query that throws gives a NaN row and a bad entry, and an abort rethrows',async()=>{
    const {h,t}=await open({sources:[{text:bg(0),format:'bedgraph',name:'a'},{text:bg(1),format:'bedgraph',name:'b'}]});
    const orig=TabixFile.prototype.lines,seen:object[]=[];let on=true,abort=false;
    vi.spyOn(TabixFile.prototype,'lines').mockImplementation(function(this:TabixFile,...a:any[]){
      if(!seen.includes(this))seen.push(this);
      if(on&&seen.indexOf(this)===1)return Promise.reject(abort?abortError():new BrowserTrackError('http','Request failed (500): '+H+'b.bw',FIX.http(H+'b.bw')));
      return orig.apply(this,a as never);
    });
    try{
      const d=(await h.fetch(J(t),sig())) as SignalData;
      expect(rows(d,2,1).every(Number.isNaN)).toBe(true);expect(rows(d,2,0).some(x=>!Number.isNaN(x))).toBe(true);
      expect(d.bad).toEqual([{i:1,code:'http',message:'Request failed (500): '+H+'b.bw',fix:FIX.http(H+'b.bw')}]);
      on=false;const e=(await h.fetch({...J(t),start:0,end:10000},sig())) as SignalData;
      expect(rows(e,2,1).some(x=>!Number.isNaN(x))).toBe(true);expect(e.bad).toBeUndefined();
      on=true;abort=true;await expect(h.fetch({...J(t),start:10000,end:20000},sig())).rejects.toMatchObject({name:'AbortError'});
    }finally{vi.restoreAllMocks();}
  });
  it('closing the composite releases each source reader once, and a standalone track of source 1 keeps its reader',async()=>{
    const f=new File([bg(0)],'a.bedgraph'),g=new File([bg(1)],'b.bedgraph'),a=resolveTrack({file:f}),m=resolveTrack({sources:[{file:f},{file:g}]}),h=new TrackHost(),sh=()=>(h as any).shared.size;
    const p={};await h.open(a,p);await h.open(m,p);expect(sh()).toBe(3);
    h.close(m.id);expect(sh()).toBe(1);await expect(h.fetch(J(a),sig())).resolves.toBeDefined();
    h.close(a.id);expect(sh()).toBe(0);
  });
});
