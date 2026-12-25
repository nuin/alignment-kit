// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {pack,rowOf} from '../src/browser/data/pack';
import {transferList} from '../src/browser/host-util';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {layoutOf,scaleOf,signalRange,styleOf,valText,drawSignal,rgbOf,lineTexts,TIP_MAX,OVERLAY_MAX} from '../src/browser/draw/signal';
import {LIGHT} from '../src/browser/colors';
import type {Drawn,Painter,TextOpts,ViewWindow} from '../src/browser/painter';
import {layoutForced,line,manySources,sourceFormat,sourcesMissing} from '../src/browser/msg';
import {TrackHost} from '../src/browser/host';
import type {SignalData} from '../src/browser/data/types';
import {TabixFile} from '../src/formats/tabix-file';
import {abortError,BrowserTrackError,FIX} from '../src/formats/errors';
import type {SourceConfig,TrackConfig} from '../src/browser/types';
import type {Budget} from '../src/formats/limits';
import {CanvasPainter,SvgPainter,SVG_CELLS,readout} from '../src/browser/painter';
import {exportDialog} from '../src/browser/dialogs';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {sigHeight} from '../src/browser/track-view';
import {footer,type LegendGroup} from '../src/browser/footer';
import {BrowserWorker} from '../src/browser/worker-client';
import {portable,readHash,writeHash} from '../src/browser/session';
import {figureSvg,labelWidth,type Figure} from '../src/browser/export';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
// jsdom has its own Uint8Array, so the node TextEncoder gives bytes that fail `instanceof Uint8Array` in `open`.
vi.stubGlobal('TextEncoder',class{encode(s:string){return new Uint8Array(Buffer.from(s));}});
const H='https://h.test/';
/** Seeded bedGraph of `chr`: n lines of 10 bp, value sin(i/37+k)*10 plus LCG noise in [-0.5,0.5). */
const bg=(k:number,n=2000,chr='chr1'):string=>{let s=k*7919+1,o='';for(let i=0;i<n;i++){s=(Math.imul(s,1103515245)+12345)>>>0;o+=`${chr}\t${i*10}\t${i*10+10}\t${(Math.sin(i/37+k)*10+s/4294967296-0.5).toFixed(3)}\n`;}return o;};
const srcs=(n:number,chr='chr1')=>Array.from({length:n},(_,k)=>({text:bg(k,2000,chr),format:'bedgraph' as const,name:`s${k+1}`}));
const bad10=()=>{const s:SourceConfig[]=srcs(10);s[3]={file:new File([new Uint8Array(64)],'bad.bw'),name:'bad'};return s;};
const S3=[{name:'a',color:'#111111'},{name:'b',color:'#222222'},{name:'c',color:'#333333'}];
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
    expect([4,5,12,13].map(n=>layoutOf(n))).toEqual(['overlay','stacked','stacked','heatmap']);expect(OVERLAY_MAX).toBe(4);expect(layoutOf(13,'overlay')).toBe('heatmap');expect(layoutOf(3,'heatmap')).toBe('heatmap');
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

describe('host limits',()=>{
  class Low extends TrackHost{constructor(private q:Budget){super();}protected quota(){return {...this.q};}}
  const J=(t:{id:string})=>({track:t.id,contig:'chr1',start:0,end:30000,bpPerPx:30,options:{}}),sig=()=>new AbortController().signal;
  const text=(k:number,n:number)=>({text:bg(k,n),format:'bedgraph' as const,name:'s'+k});
  const low=(bytes:number,records:number)=>new Low({bytes,records,truncated:false});
  const get=async(h:TrackHost,src:TrackConfig)=>{const t=resolveTrack(src);await h.open(t,{});return (await h.fetch(J(t),sig())) as SignalData;};
  const F0=globalThis.fetch;afterEach(()=>{vi.restoreAllMocks();vi.stubGlobal('fetch',F0);});
  it('a source past its share truncates the track although the total fits',async()=>{
    const d=await get(low(2**30,3600),{sources:[text(0,3000),text(1,500)]}),e=await get(low(2**30,3600),{sources:[text(1,500),text(1,500)]});
    expect(d.truncated).toBe(true);expect(e.truncated).toBe(false);
    expect([...rowOf(d.values,2,1)]).toEqual([...rowOf(e.values,2,1)]);
  });
  it('the per-source budget is floor(quota/n)',async()=>{
    const seen:{bytes:number;records:number}[]=[],orig=TabixFile.prototype.lines;
    vi.spyOn(TabixFile.prototype,'lines').mockImplementation(function(this:TabixFile,...a:any[]){const b=a[3].budget;seen.push({bytes:b.bytes,records:b.records});return orig.apply(this,a as never);});
    await get(low(2**30,99),{sources:[text(0,100),text(1,100)]});
    expect(seen).toEqual([{bytes:2**29,records:49},{bytes:2**29,records:49}]);
  });
  it('whole-file bedGraph loads of one track share one pool of quota bytes',async()=>{
    const a=text(0,1000),b=text(1,1000),n=new TextEncoder().encode(a.text).length+new TextEncoder().encode(b.text).length;
    const t=resolveTrack({sources:[a,b]}),info=await low(n-1,1e6).open(t,{});
    expect(info.bad).toHaveLength(1);expect(info.bad![0]).toMatchObject({code:'too-large'});
    expect(info.bad![0].fix.split('\n')[0]).toBe('Compress and index each file, or convert it to BigWig:');
    expect(info.bad![0].message).toBe(`the files without an index of this track pass ${n-1} bytes in all`);
    for(const s of [a,b])await expect(low(n-1,1e6).open(resolveTrack(s),{})).resolves.toBeDefined();
    await expect(low(n,1e6).open(resolveTrack({sources:[a,b]}),{})).resolves.toMatchObject({contigs:['chr1']});
  });
  it('a track with sources fetches through the gate and a track without sources takes no slot',async()=>{
    const bw=new Uint8Array(readFileSync('tests/fixtures/browser/signal.bw')),held:{url:string;go:()=>void}[]=[];
    vi.stubGlobal('fetch',(url:string,init?:RequestInit)=>new Promise<Response>(ok=>{
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'')!;
      held.push({url,go:()=>{const s=+m[1],e=Math.min(+m[2]+1,bw.length);ok(s>=bw.length?new Response('',{status:416}):new Response(bw.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${bw.length}`}}));}});
    }));
    const h=new TrackHost(),m=resolveTrack({sources:Array.from({length:8},(_,i)=>({url:H+'signal.bw?k='+i}))}),s=resolveTrack({url:H+'signal.bw?k=99'});
    let n=0;const all=Promise.all([h.open(m,{}),h.open(s,{})]).then(r=>{n=1;return r;}),tick=()=>new Promise(r=>setTimeout(r,0));
    await tick();await tick();
    expect(held.filter(x=>!x.url.endsWith('k=99'))).toHaveLength(6);expect(held.some(x=>x.url.endsWith('k=99'))).toBe(true);expect(n).toBe(0);
    while(!n){held.splice(0).forEach(x=>x.go());await tick();}
    await all;
  });
});
describe('pixels',()=>{
  afterEach(()=>{vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);});
  const A=[10,20,30,255],B=[200,100,0,128],Z=[0,0,0,0];
  it('SvgPainter.pixels merges equal runs of a row into one rect and writes nothing at alpha 0',()=>{
    const p=new SvgPainter(40,20);p.pixels(0,0,40,20,4,2,Uint8ClampedArray.from([...A,...A,...B,...Z,...Z,...Z,...Z,...Z]));
    const s=p.toString(),r=s.match(/<rect [^>]*>/g)!;expect(r).toHaveLength(2);
    expect(r[0]).toContain('x="0"');expect(r[0]).toContain('width="20"');expect(r[0]).toContain('height="10"');expect(r[0]).toContain('fill="#0a141e"');expect(r[0]).not.toContain('fill-opacity');
    expect(r[1]).toContain('x="20"');expect(r[1]).toContain('width="10"');expect(r[1]).toContain('height="10"');expect(r[1]).toContain('fill="#c86400"');expect(r[1]).toContain('fill-opacity="0.502"');
  });
  it('an SVG document past 200,000 pixels rects throws a RangeError that names PNG',()=>{
    const cols=1000,rows=201,a=new Uint8ClampedArray(cols*rows*4);for(let i=0;i<cols*rows;i++){a[i*4]=i%2?255:0;a[i*4+3]=255;}
    expect(SVG_CELLS).toBe(200000);const p=new SvgPainter(1000,201);
    expect(()=>p.pixels(0,0,1000,201,cols,rows,a)).toThrow(RangeError);expect(()=>new SvgPainter(1000,201).pixels(0,0,1000,201,cols,rows,a)).toThrow(/PNG/);
  });
  const stub=()=>{
    const put=vi.fn(),mk=vi.fn(()=>({putImageData:put})),made:any[]=[];
    vi.stubGlobal('ImageData',class{constructor(public data:Uint8ClampedArray,public width:number,public height:number){}});
    vi.stubGlobal('OffscreenCanvas',class{constructor(public width:number,public height:number){made.push(this);}getContext(){return mk();}});
    const seen:boolean[]=[],ctx:any={drawImage:vi.fn(()=>{seen.push(ctx.imageSmoothingEnabled);}),imageSmoothingEnabled:true};
    return {put,ctx,seen,made};
  };
  it('CanvasPainter.pixels draws through a scratch canvas with smoothing off and restores it',()=>{
    const {put,ctx,seen}=stub(),rgba=new Uint8ClampedArray(4*2*4).fill(9);new CanvasPainter(ctx).pixels(10,20,100,50,4,2,rgba);
    expect(put).toHaveBeenCalledTimes(1);expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    const a=ctx.drawImage.mock.calls[0];expect(a.slice(1)).toEqual([0,0,4,2,10,20,100,50]);expect(a[0]).toBeDefined();expect(seen).toEqual([false]);expect(ctx.imageSmoothingEnabled).toBe(true);
  });
  it('with keep it uploads once per data and again when rgba changes',()=>{
    const {put,ctx}=stub(),k={},a=new Uint8ClampedArray(16).fill(1),p=new CanvasPainter(ctx);
    p.pixels(0,0,10,10,2,2,a,k);p.pixels(0,0,10,10,2,2,a,k);expect(put).toHaveBeenCalledTimes(1);expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    p.pixels(0,0,10,10,2,2,new Uint8ClampedArray(16).fill(2),k);expect(put).toHaveBeenCalledTimes(2);
  });
  it('without a 2D context or ImageData it draws nothing',()=>{
    const ctx:any={drawImage:vi.fn(),imageSmoothingEnabled:true},p=new CanvasPainter(ctx),a=new Uint8ClampedArray(16);
    expect(()=>p.pixels(0,0,10,10,2,2,a)).not.toThrow();expect(ctx.drawImage).not.toHaveBeenCalled();
    stub();p.pixels(0,0,10,10,0,2,a);p.pixels(0,0,10,10,2,16385,a);expect(ctx.drawImage).not.toHaveBeenCalled();
  });
  it('the export dialog shows the SVG error in its status line',()=>{
    const urls=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:x'),close=vi.fn();
    const d=exportDialog({name:'f',locus:'chr1:1-2',tracks:1,size:[100,50],svg:()=>{throw new RangeError('The figure needs more than 200,000 SVG cells. Export it as PNG.');},png:()=>Promise.resolve(new Blob(['x'])),close});
    document.body.append(d);const go=[...d.querySelectorAll('button')].find(x=>x.textContent==='Export SVG')!;go.click();
    expect(d.querySelector('[role=alert]')!.textContent).toBe('The figure needs more than 200,000 SVG cells. Export it as PNG.');expect(urls).not.toHaveBeenCalled();expect(close).not.toHaveBeenCalled();
    urls.mockRestore();d.remove();
  });
});

describe('draw',()=>{
  class Rec implements Painter{
    rects:{x:number;y:number;w:number;h:number;fill:string;a?:number}[]=[];paths:{pts:number[];stroke:string|null;fill:string|null}[]=[];texts:{s:string;x:number;y:number;o:TextOpts}[]=[];
    rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.rects.push({x,y,w,h,fill,a});}
    line(){}
    curve(){}curves(){}
    path(pts:number[],stroke:string|null,fill:string|null){this.paths.push({pts,stroke,fill});}
    text(s:string,x:number,y:number,o:TextOpts){this.texts.push({s,x,y,o});}
    clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
    measure(s:string){return s.length*5;}
    px:{x:number;y:number;w:number;h:number;cols:number;rows:number;rgba:Uint8ClampedArray}[]=[];
    pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray){this.px.push({x,y,w,h,cols,rows,rgba});}
  }
  const sd=(rows:number[][]):SignalData=>({type:'signal',start:0,end:rows[0].length,truncated:false,how:'mean',values:pack(rows.map(r=>Float32Array.from(r)),n=>new Float32Array(n)),series:rows.length});
  const w=5,v:ViewWindow={contig:'chr1',start:0,end:w,width:w},R=()=>({hidden:0,hits:[],legend:[]}) as Drawn;
  const go=(d:SignalData,h:number,o:any,vv=v)=>{const p=new Rec();drawSignal(p,d,vv,h,o,LIGHT,R());return p;};
  const rows3=[[1,2,3,4,5],[1,2,3,4,5],[1,2,3,4,5]];
  it('overlay of 3 sources draws one line path per source in its color, source 1 first',()=>{
    const p=go(sd(rows3),60,{series:S3});
    expect(p.paths.map(x=>x.stroke)).toEqual(['#111111','#222222','#333333']);expect(p.paths.map(x=>x.fill)).toEqual([null,null,null]);
  });
  it('overlay bars fill at 35% alpha, color-mix for a color that is not hex',()=>{
    expect(go(sd(rows3),60,{series:S3,style:'bars'}).paths.map(x=>x.fill)).toEqual(['#11111159','#22222259','#33333359']);
    expect(go(sd(rows3),60,{series:[{name:'a',color:'red'},S3[1],S3[2]],style:'bars'}).paths[0].fill).toBe('color-mix(in srgb,red 35%,transparent)');
  });
  it('the overlay plate reads lo to hi when shared and scaled per source when each',()=>{
    expect(go(sd(rows3),60,{series:S3}).texts[0].s).toBe('0 to 5');
    expect(go(sd(rows3),60,{series:S3,scale:'each'}).texts[0].s).toBe('scaled per source');
  });
  it('stacked plates at band heights 28, 27, 16 and 15 px',()=>{
    const d=sd([[0,10,5,5,5],[0,10,5,5,5]]),o={series:S3,layout:'stacked'},t=(h:number)=>go(d,h,o).texts.map(x=>x.s);
    expect(t(56)).toEqual(['a  0 to 10','b  0 to 10']);expect(t(54)).toEqual(['a','b']);expect(t(32)).toEqual(['a','b']);expect(t(30)).toEqual([]);
  });
  it('stacked bands draw a 1 px rule at each band bottom and data from 14 px or 2 px below the top',()=>{
    const d=sd([[0,10,5,5,5],[0,10,5,5,5]]),o={series:S3,layout:'stacked'},p=go(d,56,o);
    expect(p.rects.filter(x=>x.fill===LIGHT.line&&x.h===1).map(x=>x.y)).toEqual([27,55]);
    expect(Math.min(...p.paths[1].pts.filter((_,i)=>i%2))).toBeGreaterThanOrEqual(28+14);
    expect(Math.min(...go(d,40,o).paths[1].pts.filter((_,i)=>i%2))).toBeGreaterThanOrEqual(20+2);
  });
  it('signalRange scans one row or all rows',()=>{
    const d=sd([[1,2],[-3,4]]),vv={contig:'c',start:0,end:2,width:2};
    expect([signalRange(d,vv,0),signalRange(d,vv,1),signalRange(d,vv)]).toEqual([[1,2],[-3,4],[-3,4]]);
  });
  it('valText gives no data for NaN and 3 digits else',()=>{expect([valText(NaN),valText(12345),valText(0.012345)]).toEqual(['no data','12300','0.0123']);});
  it('styleOf defaults to line in overlay and bars elsewhere',()=>{expect([styleOf('overlay'),styleOf('stacked'),styleOf(undefined),styleOf('overlay','points')]).toEqual(['line','bars','bars','points']);});
  describe('heatmap',()=>{
    const hm=(rows:number[][],h:number,o:any,width=rows[0].length)=>go(sd(rows),h,{layout:'heatmap',...o},{contig:'chr1',start:0,end:rows[0].length,width});
    const at=(p:Rec,i:number,k=0)=>[...p.px[0].rgba.slice((k*p.px[0].cols+i)*4,(k*p.px[0].cols+i)*4+4)];
    it('heatmap passes one pixels call of the view width by n rows',()=>{
      const p=hm([Array(100).fill(1),Array(100).fill(2),Array(100).fill(3)],60,{},100);
      expect(p.px).toHaveLength(1);expect({...p.px[0],rgba:0}).toEqual({x:0,y:0,w:100,h:60,cols:100,rows:3,rgba:0});expect(p.px[0].rgba.length).toBe(1200);
    });
    it('a value maps to level ceil(t*32) of its sign color, and NaN and 0 to alpha 0',()=>{
      const p=hm([[10,5,0.01,-10,0,NaN],[0,0,0,0,0,0]],60,{min:-10,max:10});
      expect([0,1,2,3,4,5].map(i=>at(p,i))).toEqual([[22,127,140,255],[22,127,140,128],[22,127,140,8],[176,94,24,255],[0,0,0,0],[0,0,0,0]]);
    });
    it('min and max clamp t, and a fixed range above 0 maps its low end to min over max',()=>{
      const p=hm([[3,20],[0,0]],60,{min:5,max:10});
      expect([at(p,0)[3],at(p,1)[3]]).toEqual([128,255]);
    });
    it("each takes each row's own range",()=>{
      const p=hm([[10,10],[10,100]],60,{scale:'each'});
      expect([at(p,0,0)[3],at(p,0,1)[3]]).toEqual([255,32]);
    });
    it('heatmap ignores style and draws the plate at the top left',()=>{
      const p=hm([[1,2],[3,4]],60,{style:'line'});
      expect(p.paths).toHaveLength(0);expect(p.texts[0].x).toBe(6);expect(p.texts[0].s).toBe('0 to 4');
      expect(hm([[1,2],[3,4]],60,{scale:'each'}).texts[0].s).toBe('scaled per source');
    });
    it('a non-hex ramp token resolves once on a scratch canvas, and LIGHT applies without a context',()=>{
      const gd=vi.fn(()=>({data:[1,2,3,255]})),ctx={fillStyle:'',fillRect(){},getImageData:gd},gc=vi.fn(()=>ctx),orig=document.createElement.bind(document);
      const sp=vi.spyOn(document,'createElement').mockImplementation(((t:string)=>t==='canvas'?{getContext:gc}:orig(t)) as never);
      expect(rgbOf('rgb(1 2 3)','#000000')).toEqual([1,2,3]);expect(rgbOf('rgb(1 2 3)','#000000')).toEqual([1,2,3]);expect(gd).toHaveBeenCalledTimes(1);
      gc.mockReturnValue(null as never);expect(rgbOf('rgb(9 9 9)','#167f8c')).toEqual([22,127,140]);sp.mockRestore();
    });
  });
});

// Browser harness: the stubs of tests/browser-frames.test.ts, with a chr1 of 20,000 bp.
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
let files:Record<string,string|Uint8Array>={},made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
function stubDom(){
  vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.stubGlobal('TextEncoder',class{encode(s:string){return new Uint8Array(Buffer.from(s));}});
  files={'chr1.sizes':te.encode('chr1\t20000\n'),'signal.bw':'signal.bw'};reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
}
function unstubDom(){for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.stubGlobal('TextEncoder',class{encode(s:string){return new Uint8Array(Buffer.from(s));}});vi.restoreAllMocks();document.body.replaceChildren();reset();}
const SEQ={assembly:{chromSizes:H+'chr1.sizes'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,locus:'chr1:1-20,000',...config}),errors:BrowserTrackError[]=[];b.on('error',e=>errors.push(e));made.push({b,el});return {b,el,errors};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:15000,interval:5});
const tvOf=(m:{b:GenomeBrowser},name:string)=>(m.b as any).tracks.find((t:any)=>t.name===name);
const drawn=async(m:{b:GenomeBrowser},name:string)=>{const tv=tvOf(m,name);await until(()=>tv.cells[0].drawn);return tv;};
const minmax=(a:ArrayLike<number>)=>{let lo=Infinity,hi=-Infinity;for(let i=0;i<a.length;i++){const v=a[i];if(v!==v)continue;if(v<lo)lo=v;if(v>hi)hi=v;}return {min:lo,max:hi};};
describe('track view',{timeout:30000},()=>{
  beforeEach(stubDom);afterEach(unstubDom);
  it('shared gives one range over all rows and columns, each one range per source',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3),layout:'overlay',scale:'shared'}]}),tv=await drawn(m,'Set'),d=tv.cells[0].last as SignalData;
    expect(tv.cells[0].drawn.range).toEqual(minmax(d.values));expect(tv.cells[0].drawn.ranges).toBeUndefined();
    const n=await mk({tracks:[{name:'Each',sources:srcs(3),layout:'overlay',scale:'each'}]}),tw=await drawn(n,'Each'),e=tw.cells[0].last as SignalData,r=tw.cells[0].drawn.ranges;
    expect(r).toHaveLength(3);for(let k=0;k<3;k++)expect(r[k]).toEqual(minmax(rowOf(e.values,3,k)));expect(tw.cells[0].drawn.range).toBeUndefined();
  });
  it('a track with sources runs trackScale at 1 column, a track without sources does not',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)},{url:H+'signal.bw',name:'One'}]}),a=await drawn(m,'Set'),b=await drawn(m,'One');
    expect(a.cells[0].drawn.range).toBeDefined();expect(b.cells[0].drawn.range).toBeUndefined();
  });
  it('series takes each source color, else series[k mod 8]',async()=>{
    const ss=srcs(10);(ss[2] as any).color='#123456';
    const m=await mk({tracks:[{name:'Set',sources:ss}]}),tv=await drawn(m,'Set'),s=tv.cells[0].drawn.series;
    expect(s).toHaveLength(10);expect(s[0]).toMatchObject({name:'s1',color:LIGHT.series[0]});expect(s[1].color).toBe(LIGHT.series[1]);expect(s[2].color).toBe('#123456');
    expect(s[8].color).toBe(LIGHT.series[0]);expect(s[9].color).toBe(LIGHT.series[1]);
  });
  it('default heights by layout, and 1.25 times for size large',async()=>{
    const h=async(n:number,size?:'large')=>{const m=await mk({size,tracks:[{name:'Set',sources:srcs(n)}]});return tvOf(m,'Set').height;};
    expect([await h(3),await h(12),await h(50),await h(64)]).toEqual([58,432,300,384]);
    expect([await h(12,'large'),await h(50,'large')]).toEqual([540,375]);
    expect([sigHeight(3,'overlay',false),sigHeight(3,'overlay',true),sigHeight(30,'stacked',false),sigHeight(40,'stacked',true)]).toEqual([58,72,1000,1000]);
  });
  it('a heatmap track is at least n px high',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(50),height:30}]}),tv=tvOf(m,'Set');
    expect(tv.height).toBe(50);tv.setHeight(10);expect(tv.height).toBe(50);
    const st=(m.b as any).getState();m.b.setState({...st,tracks:st.tracks.map((t:any)=>t.id===tv.id?{...t,height:24}:t)});expect(tv.height).toBe(50);
    tv.setHeight(300);const e=tv.el.querySelector('.ak-edge') as HTMLElement,ev=(t:string,y:number)=>e.dispatchEvent(new MouseEvent(t,{clientY:y,bubbles:true}));
    ev('pointerdown',0);ev('pointermove',-290);expect(tv.height).toBe(50);ev('pointerup',-290);
    const k=await mk({tracks:[{name:'Few',sources:srcs(3)}]}),f=tvOf(k,'Few');f.setHeight(10);expect(f.height).toBe(24);
  });
  it('layout and scale are dropped on a track without sources',async()=>{
    const m=await mk({tracks:[{url:H+'signal.bw',name:'One',layout:'heatmap',scale:'each'},{name:'Bad',sources:srcs(3),layout:'wide' as any,scale:'x' as any}]});
    expect(tvOf(m,'One').options).not.toHaveProperty('layout');expect(tvOf(m,'One').options).not.toHaveProperty('scale');
    expect(tvOf(m,'Bad').options).not.toHaveProperty('layout');expect(tvOf(m,'Bad').options).not.toHaveProperty('scale');
  });
  it('a layout or scale change sends 0 fetches',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),sp=vi.spyOn(TrackHost.prototype,'fetch'),n=sp.mock.calls.length;
    (m.b as any).setOptions(tv,{layout:'stacked'});await frame();await frame();expect(sp.mock.calls.length).toBe(n);expect(tv.cells[0].drawn.layout).toBe('stacked');
    (m.b as any).setOptions(tv,{scale:'each'});await frame();await frame();expect(sp.mock.calls.length).toBe(n);expect(tv.cells[0].drawn.ranges).toHaveLength(3);
  });
  it('figure() uses the same scale at 1 region',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),f=(m.b as any).figure();
    expect(f.tracks.find((t:any)=>t.name==='Set').opts.range).toEqual(tv.cells[0].drawn.range);
  });
});

describe('partial failure',{timeout:30000},()=>{
  beforeEach(stubDom);afterEach(unstubDom);
  const loaded=(tv:any,s:number,e:number)=>until(()=>{const c=tv.cells[0],h=c.held;return h&&h.start<=s-1&&h.end>=e&&!tv.loading;});
  const chip=(tv:any)=>tv.el.querySelector('[data-sources] .ak-chip') as HTMLElement|null;
  it('when 1 of 10 sources fails, 9 rows draw, 1 error event fires across 5 pans, and the chip reads 1 source not loaded',async()=>{
    const m=mk({tracks:[{name:'Set',sources:bad10()}],locus:'chr1:1-2,000'}),{b,errors}=await m,tv=await drawn({b},'Set');
    for(let k=1;k<=5;k++){const s=k*2000+1,e=s+1999;b.setLocus(`chr1:${s.toLocaleString('en-US')}-${e.toLocaleString('en-US')}`);await loaded(tv,s,e);}
    const ev=errors.filter(e=>e.trackId===tv.id);expect(ev).toHaveLength(1);expect(ev[0].code).toBe('format');expect(ev[0].message.startsWith('Set source 4 (bad):')).toBe(true);
    expect(chip(tv)!.textContent).toBe('1 source not loaded');expect(tv.err).toBeUndefined();
    const d=tv.cells[0].last as SignalData,w=d.values.length/10;expect(d.series).toBe(10);
    for(let k=0;k<10;k++){const r=rowOf(d.values,10,k);expect(r.length).toBe(w);expect(r.every(Number.isNaN)).toBe(k===3);if(k!==3)expect(r.some(x=>!Number.isNaN(x))).toBe(true);}
  });
  it('a query failure fires one event per source until the track reopens',async()=>{
    const orig=TabixFile.prototype.lines;let seen:object[]=[];
    vi.spyOn(TabixFile.prototype,'lines').mockImplementation(function(this:TabixFile,...a:any[]){
      if(!seen.includes(this))seen.push(this);
      if(seen.indexOf(this)===1&&a[0]!==undefined&&on)return Promise.reject(new BrowserTrackError('http','Request failed (500): '+H+'b.bw',FIX.http(H+'b.bw')));
      return orig.apply(this,a as never);
    });
    let on=false;
    const {b,errors}=await mk({tracks:[{name:'Set',sources:srcs(2).map((s,k)=>({...s,name:'ab'[k]}))}],locus:'chr1:1-2,000'}),tv=await drawn({b},'Set');
    on=true;seen=[];
    const go=async(s:number,e:number)=>{b.setLocus(`chr1:${s.toLocaleString('en-US')}-${e.toLocaleString('en-US')}`);await loaded(tv,s,e);};
    const n=()=>errors.filter(e=>e.trackId===tv.id&&e.code==='http').length;
    await go(8001,10000);await go(16001,18000);await go(1,2000);expect(n()).toBe(1);
    (b as any).open(tv);seen=[];await until(()=>tv.info&&!tv.opening);
    await go(8001,10000);await go(16001,18000);expect(n()).toBe(2);
  });
  it('the label reads N sources and K not loaded',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:bad10()}]}),tv=await drawn(m,'Set');
    expect(tv.el.getAttribute('aria-label')).toBe('Set track, 10 sources, 1 not loaded');
    const n=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tw=await drawn(n,'Set');expect(tw.el.getAttribute('aria-label')).toBe('Set track, 3 sources');
  });
  it('every source failing shows the track error',async()=>{
    const bad=()=>({file:new File([new Uint8Array(64)],'bad.bw')}),m=await mk({tracks:[{name:'Set',sources:[bad(),bad()]}]}),tv=tvOf(m,'Set');
    await until(()=>tv.err);expect(tv.err.code).toBe('format');expect(tv.el.getAttribute('aria-label')).toBe('Set track, error format');expect(chip(tv)).toBeNull();
  });
  it('the chip moves down when the last column shows a truncation note',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:bad10()}]}),tv=await drawn(m,'Set'),c=tv.el.querySelector('[data-sources]') as HTMLElement;
    tv.setTruncated(5,()=>{},0);expect(c.style.top).toBe('32px');tv.setTruncated(undefined,undefined,0);expect(c.style.top).toBe('');
  });
});

describe('legend',{timeout:30000},()=>{
  beforeEach(stubDom);afterEach(unstubDom);
  /** Draws `groups` into a footer with a recording 2d context per canvas; returns the spans and the calls of each canvas. */
  const run=(groups:LegendGroup[])=>{
    const rec:{fill:[number,number,number,number,number][];dash:number[][];lines:number}[]=[];
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){
      const r={fill:[] as [number,number,number,number,number][],dash:[] as number[][],lines:0};rec.push(r);
      const g:any={globalAlpha:1,fillStyle:'',setTransform(){},clearRect(){},save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){r.lines++;},setLineDash(d:number[]){r.dash.push(d);},fillRect(x:number,y:number,w:number,hh:number){r.fill.push([x,y,w,hh,g.globalAlpha]);}};
      return g;
    } as never);
    const f=footer();document.body.append(f.el);f.legend(groups,LIGHT);return {f,rec,tags:()=>[...f.el.querySelectorAll<HTMLElement>('[data-tag]')]};
  };
  it('box, line and ramp marks draw on the 16 px canvas',()=>{
    const {rec,tags}=run([{name:'T',keys:[{label:'a',color:'#111111'},{label:'b',color:'#222222',mark:'line'},{label:'c',color:'#333333',mark:'ramp'}]}]);
    expect(tags().map(x=>x.dataset.mark)).toEqual(['box','line','ramp']);expect(rec[0].fill).toEqual([[0,4,16,8,1]]);expect(rec[1].fill).toEqual([[0,7,16,2,1]]);
    expect(rec[2].fill).toEqual(Array.from({length:8},(_,k)=>[k*2,4,2,8,(k+1)/8]));
  });
  it('color keys never dedupe across groups, legend keys still do',()=>{
    const g=(n:string)=>({name:n,keys:['signal-pos' as const,{label:'a',color:'#111111'}]}),{f,tags}=run([g('A'),g('B')]);
    expect(f.el.querySelectorAll('[data-key=signal-pos]')).toHaveLength(1);expect(tags()).toHaveLength(2);
  });
  it('a box in c.bg draws dashed and an unknown mark draws as box',()=>{
    const {rec}=run([{name:'T',keys:[{label:'a',color:LIGHT.bg},{label:'b',color:'#222222',mark:'arc' as never}]}]);
    expect(rec[0].dash).toContainEqual([2,2]);expect(rec[0].lines).toBe(4);expect(rec[1].fill).toEqual([[0,4,16,8,1]]);
  });
  it('a multi-signal track lists one key per source, line in overlay, box in stacked, 2 ramps in heatmap, and not loaded for a failed source',async()=>{
    const keys=async(name:string,sources:SourceConfig[],layout?:'overlay'|'stacked'|'heatmap')=>{
      const m=await mk({tracks:[{name,sources,...(layout?{layout}:{})}]}),tv=await drawn(m,name);await until(()=>tv.legend(LIGHT).length);
      const ks=tv.legend(LIGHT) as {label:string;mark:string}[];return {ks,m};
    };
    const a=await keys('Over',srcs(3));expect(a.ks.map(k=>k.label)).toEqual(['s1','s2','s3']);expect(a.ks.map(k=>k.mark)).toEqual(['line','line','line']);
    expect([...a.m.el.querySelectorAll<HTMLElement>('[data-tag]')].map(x=>x.dataset.mark)).toEqual(['line','line','line']);
    const b=await keys('Stack',srcs(3),'stacked');expect(b.ks.map(k=>k.mark)).toEqual(['box','box','box']);
    const c=await keys('Heat',srcs(13));expect(c.ks.map(k=>[k.label,k.mark])).toEqual([['above zero','ramp'],['below zero','ramp']]);
    const d=await keys('Bad',bad10(),'stacked');expect(d.ks.map(k=>k.label)[3]).toBe('bad, not loaded');
    expect([...d.m.el.querySelectorAll<HTMLElement>('.ak-legend [data-tag]')].map(x=>x.textContent)[3]).toBe('bad, not loaded');
  });
});

describe('readout',{timeout:30000},()=>{
  const sd=(rows:number[][]):SignalData=>({type:'signal',start:0,end:rows[0].length,truncated:false,how:'mean',values:pack(rows.map(r=>Float32Array.from(r)),n=>new Float32Array(n)),series:rows.length});
  const v:ViewWindow={contig:'chr1',start:0,end:5,width:50};
  it('readout lists one line per source up to 12, with color, in config order',()=>{
    const d=sd([[1,1,1,1,1],[2,2,2,2,2],[3,3,3,3,3]]);
    expect(readout(d,v,60,{series:S3} as any,LIGHT,5,30)).toEqual([{text:'a 1',color:'#111111'},{text:'b 2',color:'#222222'},{text:'c 3',color:'#333333'}]);
    expect(lineTexts(d,{series:S3} as any,0)).toEqual(['a 1','b 2','c 3']);
  });
  it('above 12 it gives the line of the row under the pointer',()=>{
    const rows=Array.from({length:13},(_,k)=>[k,k,k,k,k]),d=sd(rows),o={series:rows.map((_,k)=>({name:'r'+k,color:'#'+String(k).padStart(2,'0').repeat(3)}))} as any;
    expect(TIP_MAX).toBe(12);
    expect(readout(d,v,130,o,LIGHT,5,15).map(x=>x.text)).toEqual(['r1 1']);
    expect(readout(d,v,130,o,LIGHT,5,129.9).map(x=>x.text)).toEqual(['r12 12']);
    expect(readout(d,v,130,o,LIGHT,5,0).map(x=>x.text)).toEqual(['r0 0']);
  });
  it('NaN reads no data and a failed source not loaded',()=>{
    const d=sd([[NaN,NaN,NaN,NaN,NaN],[2,2,2,2,2]]);
    expect(readout(d,v,60,{series:[{name:'a',color:'#111111'},{name:'b',color:'#222222',bad:true}]} as any,LIGHT,5,30).map(x=>x.text)).toEqual(['a no data','b not loaded']);
    expect(readout(sd([[1,1,1,1,1],[2,2,2,2,2]]),v,60,{series:S3.slice(0,2)} as any,LIGHT,-5,30).map(x=>x.text)).toEqual(['a no data','b no data']);
  });
  it('readout gives [] for a single-source signal track and other types',()=>{
    const one:SignalData={type:'signal',start:0,end:5,truncated:false,how:'mean',values:new Float32Array([1,2,3,4,5])};
    expect(readout(one,v,60,{} as any,LIGHT,5,30)).toEqual([]);
    expect(readout({type:'feature',start:0,end:5,truncated:false,items:[]} as any,v,60,{} as any,LIGHT,5,30)).toEqual([]);
  });
  beforeEach(stubDom);afterEach(unstubDom);
  const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
    const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
    Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
  };
  it('the tip shows the readout lines after the position, each with an 8 x 8 swatch',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set');
    ptr(tv.body,'pointermove',{x:400,y:20});
    const tip=m.el.querySelector('.ak-tip')!,rows=tip.querySelectorAll('[data-read] > div');
    expect(rows.length).toBe(3);const sw=rows[0].querySelector('span') as HTMLElement;
    expect(sw.className).toBe('gb:inline-block gb:size-2 gb:mr-1');expect(sw.style.background).not.toBe('');
    expect(rows[1].textContent).toMatch(/^s2 /);
    ptr(tv.body,'pointermove',{x:400,y:20});expect(tip.querySelectorAll('[data-read] > div').length).toBe(3);
    const one=await mk({tracks:[{url:H+'signal.bw',name:'One'}]}),t1=await drawn(one,'One');ptr(t1.body,'pointermove',{x:400,y:20});
    expect(one.el.querySelectorAll('.ak-tip [data-read] > div').length).toBe(0);
  });
  it('Enter on a focused multi-signal track writes every value to the live region',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}],locus:'chr1:1-2,000'}),tv=await drawn(m,'Set');
    tv.el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    expect(m.el.querySelector('.ak-sr')!.textContent).toMatch(/^Set at chr1:1,001: s1 (-?[\d.]+|no data), s2 .+, s3 .+$/);
  });
  it('Enter on a single-source signal track writes nothing',async()=>{
    const m=await mk({tracks:[{url:H+'signal.bw',name:'One'}],locus:'chr1:1-2,000'}),tv=await drawn(m,'One');
    tv.el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    expect(m.el.querySelector('.ak-sr')!.textContent).toBe('');
  });
  it('the shortcuts sheet names the multi-signal Enter',()=>{
    expect(readFileSync('src/browser/dialogs.ts','utf8')).toContain("'Open the detail of that item, or read the values of a multi-signal track'");
  });
});
describe('menu',{timeout:30000},()=>{
  beforeEach(stubDom);afterEach(unstubDom);
  const open=async(m:{el:HTMLElement},name='Set')=>{[...m.el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!.querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return m.el.querySelector<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const rg=(d:HTMLElement,g:string)=>[...d.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)];
  const groups=(d:HTMLElement)=>[...d.querySelectorAll('[role=radiogroup]')].map(x=>x.getAttribute('aria-label'));
  const by=(d:HTMLElement,t:string)=>rg(d,'Layout').concat(rg(d,'Scale'),rg(d,'Style')).find(x=>x.textContent===t)!;
  it('a track with 3 sources shows Layout, Summary, Style, Scale and Sources, and a single-source track keeps Auto and Fixed',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)},{name:'One',sources:[{url:H+'signal.bw',name:'One'}]}]}),d=await open(m);
    expect(groups(d)).toEqual(['Layout','Summary','Style','Scale']);expect(rg(d,'Scale').map(x=>x.textContent)).toEqual(['Shared','Each','Fixed']);expect(rg(d,'Layout').map(x=>x.textContent)).toEqual(['Overlay','Stacked','Heatmap']);
    expect(d.querySelectorAll('ul li')).toHaveLength(3);
    const e=await open(m,'One');expect(groups(e)).toEqual(['Summary','Style','Scale']);expect(rg(e,'Scale').map(x=>x.textContent)).toEqual(['Auto','Fixed']);
  });
  it('Layout writes layout and the default height, and sends no fetch',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),d=await open(m),sp=vi.spyOn(TrackHost.prototype,'fetch'),n=sp.mock.calls.length;
    by(d,'Stacked').click();expect(tv.options.layout).toBe('stacked');expect(tv.height).toBe(108);expect(sp.mock.calls.length).toBe(n);
  });
  it('above 12 sources Overlay and Stacked are aria-disabled with the note as description',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(13)}]}),tv=tvOf(m,'Set'),d=await open(m);
    const id=[...d.querySelectorAll('p')].find(p=>p.textContent==='Heatmap above 12 sources')!.id;expect(id).not.toBe('');
    for(const t of ['Overlay','Stacked']){const b=by(d,t);expect(b.getAttribute('aria-disabled')).toBe('true');expect(b.getAttribute('aria-describedby')).toBe(id);b.click();}
    expect(tv.options.layout).toBeUndefined();expect(by(d,'Heatmap').getAttribute('aria-disabled')).toBeNull();
    by(d,'Heatmap').focus();by(d,'Heatmap').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));expect(by(d,'Heatmap').getAttribute('aria-checked')).toBe('true');
  });
  it('Style hides in heatmap',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3),layout:'heatmap'}]}),d=await open(m);expect(groups(d)).toEqual(['Layout','Summary','Scale']);
  });
  it('Scale Shared, Each and Fixed write scale, min and max',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),d=await open(m);
    by(d,'Each').click();expect(tv.options.scale).toBe('each');
    by(d,'Fixed').click();expect(tv.options.min).toBe(0);expect(tv.options.max).toBeGreaterThan(0);expect(d.querySelector('input[aria-label="Scale maximum"]')).not.toBeNull();
    by(d,'Shared').click();expect(tv.options.scale).toBe('shared');expect('min' in tv.options).toBe(false);expect('max' in tv.options).toBe(false);expect(d.querySelector('input[aria-label="Scale maximum"]')).toBeNull();
  });
  it('Sources lists each source with its swatch, a failed one with its code and message, and the list scrolls past 12',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:bad10()}]}),tv=await drawn(m,'Set');await until(()=>tv.bad.size);const d=await open(m),li=[...d.querySelectorAll('ul li')];
    expect(li).toHaveLength(10);expect(li[3].querySelector('.ak-chip')!.textContent).toBe('format');expect(li[3].textContent).toContain('bad');expect(li[0].querySelector('.ak-chip')).toBeNull();
    expect(li[0].querySelector<HTMLElement>('span')!.style.background).not.toBe('');expect(d.querySelector('ul')!.className).toContain('gb:overflow-y-auto');
  });
  it('Retry failed sources reopens the whole track',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:bad10()}]}),tv=await drawn(m,'Set');await until(()=>tv.bad.size);const d=await open(m),sp=vi.spyOn(BrowserWorker.prototype,'open'),n=sp.mock.calls.length;
    [...d.querySelectorAll<HTMLElement>('button')].find(b=>b.textContent==='Retry failed sources')!.click();expect(sp.mock.calls.length).toBe(n+1);
    const ok=await mk({tracks:[{name:'Set',sources:srcs(3)}]});expect([...(await open(ok)).querySelectorAll('button')].some(b=>b.textContent==='Retry failed sources')).toBe(false);
  });
  it('an open menu shows a source that fails, and Retry updates the rows and moves focus to the menu',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),d=await open(m),retry=()=>[...d.querySelectorAll<HTMLElement>('button')].find(b=>b.textContent==='Retry failed sources'),li=()=>[...d.querySelectorAll('ul li')];
    expect(retry()).toBeUndefined();expect(d.querySelector('ul .ak-chip')).toBeNull();
    (m.b as any).srcFail(tv,[{i:1,code:'http',message:'Request failed (500)',fix:'Retry'}]);
    expect(li()[1].querySelector('.ak-chip')!.textContent).toBe('http');expect(li()[1].textContent).toContain('Request failed (500)');expect(retry()).toBeDefined();
    const by1=by(d,'Overlay');by1.focus();expect(document.activeElement).toBe(by1);
    (m.b as any).srcFail(tv,[{i:2,code:'format',message:'bad bytes',fix:'Fix'}]);
    expect(li()[2].querySelector('.ak-chip')!.textContent).toBe('format');expect(document.activeElement).toBe(by1);
    retry()!.focus();retry()!.click();
    expect(retry()).toBeUndefined();expect(d.querySelector('ul .ak-chip')).toBeNull();expect(document.activeElement).toBe(d);
  });
  it('a repeat failure of the same source keeps the focused Retry row and the list scroll; a second failing source keeps the focus',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(14)}]}),tv=await drawn(m,'Set'),d=await open(m),retry=()=>[...d.querySelectorAll<HTMLElement>('button')].find(b=>b.textContent==='Retry failed sources')!,ul=()=>d.querySelector('ul')!;
    const f=(i:number)=>({i,code:'http',message:'Request failed (500)',fix:'Retry'});
    (m.b as any).srcFail(tv,[f(1)]);const r=retry();r.focus();ul().scrollTop=40;
    (m.b as any).srcFail(tv,[f(1)]);
    expect(retry()).toBe(r);expect(document.activeElement).toBe(r);expect(ul().scrollTop).toBe(40);
    (m.b as any).srcFail(tv,[f(2)]);
    expect(document.activeElement).toBe(retry());expect(d.querySelectorAll('ul .ak-chip')).toHaveLength(2);
  });
  it('a Layout pick shows the new height in the Height field and keeps focus on the Layout control',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3)}]}),tv=await drawn(m,'Set'),d=await open(m),hf=d.querySelector<HTMLInputElement>('input[aria-label="Height in px"]')!,st=by(d,'Stacked');
    const was=hf.value;st.focus();st.click();
    expect(tv.height).toBe(108);expect(was).not.toBe('108');expect(hf.value).toBe('108');expect(document.activeElement).toBe(st);
    by(d,'Heatmap').click();expect(hf.value).toBe(String(tv.height));
  });
});
describe('session',{timeout:30000},()=>{
  beforeEach(stubDom);afterEach(unstubDom);
  it('a malformed sources value resolves createBrowser, reports an error track and exports without throwing',async()=>{
    for(const bad of ['x',{},[null,{url:H+'a.bw'}]] as never[]){
      const m=await mk({tracks:[{name:'Bad',sources:bad}]});expect(m.b.getState().tracks[0]).toBeDefined();
      expect(()=>m.b.exportSession()).not.toThrow();
    }
    const m=await mk({tracks:[{name:'Bad',sources:'x' as never}]});expect(m.b.getState().tracks).toHaveLength(1);
    await m.b.addTrack({name:'Bad2',sources:'abc' as never}).catch(()=>{});expect(()=>m.b.exportSession()).not.toThrow();
  });
  const L4=()=>[{local:'a.bw'},{local:'b.bw'},{local:'c.bw'},{local:'d.bw'},{url:H+'signal.bw'}];
  const fl=(n:string)=>new File([new Uint8Array(raw('signal.bw'))],n);
  const tracksBtn=async(m:{el:HTMLElement})=>{m.el.querySelector<HTMLElement>('button[aria-label="Tracks"]')!.click();await panelLoaded();await frame();};
  it('layout and scale round trip in the hash and the state holds no source data',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(3),layout:'stacked',scale:'shared'}]});await drawn(m,'Set');
    const st=m.b.getState();expect(st.tracks[0]).toMatchObject({layout:'stacked',scale:'shared'});
    expect(readHash(writeHash(st,''))).toEqual(st);
    const j=JSON.stringify(st);expect(j).not.toContain('s1');expect(j).not.toContain('text');expect(j).not.toContain('chr1\t');
  });
  it('exportSession turns File sources into local names and drops File indexes',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:[{file:new File([bg(0)],'a.bedgraph'),name:'a'},{text:bg(1),format:'bedgraph',name:'b',index:new File([''],'b.tbi')}]}]});
    const s=(m.b.exportSession().tracks![0] as TrackConfig).sources!;
    expect(s).toEqual([{local:'a.bedgraph',name:'a'},{text:bg(1),format:'bedgraph',name:'b'}]);
    expect(portable({sources:[{url:'u'}]} as TrackConfig).sources).toEqual([{url:'u'}]);
  });
  it('a restored track with local sources waits as one row listing 3 names, then and N more',async()=>{
    const config:BrowserConfig={tracks:[{name:'Set',sources:L4()}]},m=await mk(config);
    await tracksBtn(m);const rows=m.el.querySelectorAll('[data-local]');expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('p:nth-of-type(2)')!.textContent).toBe('a.bw, b.bw, c.bw and 1 more');
    expect(tvOf(m,'Set')).toBeUndefined();expect(checkConfig(config)).toEqual([]);expect(m.errors).toEqual([]);
  });
  it('setState with layout overlay on 50 sources keeps the value and draws heatmap',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:srcs(50)}]}),tv=await drawn(m,'Set'),sp=vi.spyOn(CanvasPainter.prototype,'pixels');
    const st=m.b.getState();m.b.setState({...st,tracks:st.tracks.map(t=>t.id===tv.id?{...t,layout:'overlay'}:t)});
    expect(tv.options.layout).toBe('overlay');await frame();await frame();
    expect(sp.mock.calls.some(c=>c[5]===50)).toBe(true);
  });
  it('a pick with every named file opens the track, and one missing shows sourcesMissing and opens nothing',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:L4()}]}),id=(m.b as any).locals[0].id;
    (m.b as any).reopen(id,[fl('a.bw'),fl('b.bw'),fl('c.bw')]);await tracksBtn(m);
    expect(m.el.querySelector('[data-local] [data-note]')!.textContent).toBe(line(sourcesMissing('Set',['d.bw'])));expect(tvOf(m,'Set')).toBeUndefined();
    (m.b as any).reopen(id,['a.bw','b.bw','c.bw','d.bw'].map(fl));await until(()=>tvOf(m,'Set'));
    expect(tvOf(m,'Set').options.sources).toHaveLength(5);expect(m.el.querySelector('[data-local]')).toBeNull();
  });
  it('a pick for a session whose sources hold a null entry does not throw (reopen guard)',async()=>{
    const m=await mk({tracks:[{name:'Set',sources:[null,{local:'a.bw'}] as never}]}),loc=(m.b as any).locals;
    expect(loc).toHaveLength(1);
    expect(()=>(m.b as any).reopen(loc[0].id,[fl('a.bw')])).not.toThrow();
    await until(()=>!(m.b as any).locals.length);
    expect((m.b as any).locals).toHaveLength(0);expect(m.errors.some((e:any)=>/is not a list of sources/.test(e.message??e))).toBe(true);
  });
});

describe('export',()=>{
  const fig=(n:number,h:number,layout?:string):Figure=>({contig:'chr1',length:20000,start:0,end:1000,label:labelWidth(1280),width:800,colors:LIGHT,danger:'#900',
    tracks:[{name:'Set',sub:'signal',type:'signal',h,opts:{type:'signal',layout,series:Array.from({length:n},(_,k)=>({name:'abcdefghijklmnopqrstuvwxyz'[k]??'s'+k,color:`#${String(k+1).padStart(2,'0').repeat(3)}`}))} as any}]});
  const texts=(svg:string)=>[...svg.matchAll(/<text [^>]*y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)].map(m=>[+m[1],m[2]] as [number,string]);
  const sw=(svg:string)=>[...svg.matchAll(/<rect x="12" y="([\d.]+)" width="8" height="8"/g)].map(m=>+m[1]);
  it('the label column lists the sources under the track name with a swatch each',()=>{
    const svg=figureSvg(fig(3,80)),t=texts(svg).filter(x=>['a','b','c'].includes(x[1]));
    expect(t).toEqual([[46,'a'],[61,'b'],[76,'c']]);expect(sw(svg)).toHaveLength(3);
  });
  it('lines stop at the track height and the last reads and N more',()=>{
    const svg=figureSvg(fig(10,80)),t=texts(svg).filter(x=>/^([a-j]|and \d+ more)$/.test(x[1]));
    expect(t.map(x=>x[1])).toEqual(['a','b','and 8 more']);expect(sw(svg)).toHaveLength(2);
  });
  it('a heatmap lists its sources below the sub line, none over the track name',()=>{
    const t=texts(figureSvg(fig(3,58,'heatmap'))).filter(x=>/^([abc]|and \d+ more)$/.test(x[1]));
    expect(t.length).toBeGreaterThan(0);expect(t.every(x=>x[0]>36)).toBe(true);
    const big=texts(figureSvg(fig(13,156,'heatmap'))).filter(x=>/^[a-m]$/.test(x[1]));expect(big.every(x=>x[0]>36)).toBe(true);
  });
  it('the 3 px stripe keeps the signal swatch',()=>{
    expect(figureSvg(fig(3,80))).toMatch(new RegExp(`<rect x="0" y="[\\d.]+" width="3" height="80" fill="${LIGHT.signal.pos}"`,'i'));
  });
});
