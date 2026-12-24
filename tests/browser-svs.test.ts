// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import type {TrackView} from '../src/browser/track-view';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  files={'ref.2bit':'ref.2bit','variants.vcf':'variants.vcf','svs.vcf.gz':'svs/svs.vcf.gz','svs.vcf.gz.tbi':'svs/svs.vcf.gz.tbi'};W=870;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const tv=(name:string)=>(b as unknown as {tracks:TrackView[]}).tracks.find(t=>t.name===name)!;
  const set=(name:string,p:Record<string,unknown>)=>{const s=b.getState(),id=tv(name).id;b.setState({...s,tracks:s.tracks.map(t=>{if(t.id!==id)return t;const r={...t,...p} as Record<string,unknown>;for(const k of Object.keys(p))if(p[k]===undefined)delete r[k];return r as typeof t;})});};
  return {b,tv,set};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const sv={url:H+'svs.vcf.gz',name:'SV'},plain={url:H+'variants.vcf',name:'Variants'};
const marks=(t:TrackView)=>t.cells[0].hits.filter(h=>h.i===undefined);
const withBreakends=(t:TrackView)=>()=>{const d=t.cells[0].last;return d?.type==='variant'&&(d.breakends??0)>0;};
const noBreakends=(t:TrackView)=>()=>{const d=t.cells[0].last;return d?.type==='variant'&&d.breakends===0;};

describe('the arc band',()=>{
  it('shows the band over a window with a breakend and keeps it after a pan to a window without one',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));
    expect(t.cells[0].drawn!.band).toBe(true);expect(marks(t).length).toBeGreaterThan(0);expect(marks(t).every(h=>h.y===22)).toBe(true);
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));
    expect(t.cells[0].drawn!.band).toBe(true);
  });
  it('drops the band under arcs off and does not latch again on Auto until a breakend is fetched',async()=>{
    const {b,tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));expect(t.cells[0].drawn!.band).toBe(true);
    set('SV',{arcs:'off'});await until(()=>t.cells[0].drawn!.band===undefined);expect(marks(t).every(h=>h.y===13)).toBe(true);
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));expect(t.cells[0].drawn!.band).toBeUndefined();
    set('SV',{arcs:undefined});await until(()=>t.options.arcs===undefined);await frame();
    expect(t.cells[0].drawn!.band).toBeUndefined();
    b.setLocus('chr1:1-6000');await until(withBreakends(t));await until(()=>t.cells[0].drawn!.band===true);
  });
  it('shows the band under arcs on for a VCF without mates',async()=>{
    const {tv}=await mk({tracks:[{...plain,arcs:'on'}],locus:'chr1:4000-7000'}),t=tv('Variants');
    await until(()=>t.cells[0].last?.type==='variant'&&t.cells[0].drawn?.band===true);expect(t.height).toBe(70);
  });
  it('shows no band under 34 px and shows it again at 70 px',async()=>{
    const {tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));
    set('SV',{height:30});await until(()=>t.cells[0].drawn!.band===undefined);expect(marks(t).every(h=>h.y===8)).toBe(true);
    set('SV',{height:70});await until(()=>t.cells[0].drawn!.band===true);expect(marks(t).every(h=>h.y===44)).toBe(true);
  });
  it('redraws an arcs change from data in hand',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));await until(()=>t.cells[0].drawn!.band===true);
    const n=fetch.mock.calls.length;set('SV',{arcs:'off'});await until(()=>t.cells[0].drawn!.band===undefined);await frame();expect(fetch.mock.calls.length).toBe(n);
  });
  it('sets Cell.arcs from the last draw',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(()=>t.cells[0].arcs);
    // The true arc of the pair dl1 and dl2 once, and the stub of far1, whose mate lies 32,000 bases away.
    expect(t.cells[0].arcs).toEqual({cls:['bnd'],drawn:2,omitted:0});
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));await until(()=>t.cells[0].arcs?.drawn===0);
  });
  it('exports one Q path per drawn arc at 1 region',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(()=>t.cells[0].arcs);
    expect(t.cells[0].arcs!.drawn).toBeGreaterThan(0);expect(b.exportSvg().split(' Q ').length-1).toBe(t.cells[0].arcs!.drawn);
  });
});
