// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {budget} from '../src/formats/limits';
import {parseSa,SA_MAX} from '../src/browser/data/sa';
import {TrackHost} from '../src/browser/host';
import {resolveTrack} from '../src/browser/config';
import {readName,transferList,type FetchJob} from '../src/browser/host-util';
import type {AlignmentData} from '../src/browser/data/types';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
import {mkb} from './bam-helpers';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const SPLIT='tests/fixtures/browser/split/',raw=(n:string)=>new Uint8Array(readFileSync(SPLIT+n)),H='https://h.test/',REAL=BrowserWorker.prototype.fetch;
const all=(b:ReadBatch)=>Uint32Array.from({length:b.n},(_,i)=>i);
const bam=()=>new BamFile(raw('reads.bam'),raw('reads.bam.bai')),win=(c:string)=>bam().read(c,0,20000,{budget:budget()});
const SA=(n:number)=>Array.from({length:n},(_,i)=>`chrB,${i+100},+,10M,60,0;`).join('');
describe('parseSa',()=>{
  it('parseSa matches the SA tags of reads.view.txt: rname kept, pos made 0-based, strand, CIGAR, MAPQ and NM dropped',async()=>{
    const got:string[]=[];
    for(const c of ['chrA','chrB']){const b=await win(c),s=parseSa(b,all(b))!;for(let k=0;k<s.read.length;k++)got.push(`${readName(b,s.read[k])} ${s.names[s.ctg[k]]} ${s.pos[k]}`);}
    const want:string[]=[];
    for(const l of readFileSync(SPLIT+'reads.view.txt','utf8').split('\n')){
      const f=l.split('\t'),sa=f.find(x=>x.startsWith('SA:Z:'));if(!sa)continue;
      for(const e of sa.slice(5).split(';').filter(Boolean)){const g=e.split(',');want.push(`${f[0]} ${g[0]} ${+g[1]-1}`);}
    }
    expect(want.length).toBeGreaterThanOrEqual(12);expect(got.sort()).toEqual(want.sort());
    for(const g of got)expect(g).not.toMatch(/[+-]|\dM/);
  });
  it('skips an element under 6 fields',()=>{
    const b=mkb([{start:100,cigar:'10M',tags:['SA:Z:chrB,100,+,10M,60,0;chrB,200,+,10M,60;chrB,300,-,10M,60,1;']}]),s=parseSa(b,all(b))!;
    expect([...s.pos]).toEqual([99,299]);expect(s.names).toEqual(['chrB']);expect('cut' in s).toBe(false);
  });
  it('stops at SA_MAX segments and sets cut',()=>{
    const s=parseSa(...((b)=>[b,all(b)] as const)(mkb([{start:100,cigar:'10M',tags:['SA:Z:'+SA(SA_MAX+1)]}])))!;
    expect(s.read.length).toBe(4096);expect(s.cut).toBe(true);
    const e=mkb([{start:100,cigar:'10M',tags:['SA:Z:'+SA(SA_MAX)]}]),x=parseSa(e,all(e))!;
    expect(x.read.length).toBe(4096);expect('cut' in x).toBe(false);
  });
});
describe('the host',()=>{
  const sig=()=>new AbortController().signal,job=(track:string,options:TrackConfig={},share?:number,contig='chrA',start=4000,end=6000):FetchJob=>({track,contig,start,end,bpPerPx:1,options,...(share?{share}:{})});
  const open=async()=>{const h=new TrackHost(),t=resolveTrack({file:new File([raw('reads.bam')],'reads.bam'),index:new File([raw('reads.bam.bai')],'reads.bam.bai')});await h.open(t,{});return {h,t};};
  it('no sa at 1 region and none with mateLinks:false',async()=>{
    const {h,t}=await open();
    expect('sa' in await h.fetch(job(t.id),sig())).toBe(false);expect('sa' in await h.fetch(job(t.id,{},1),sig())).toBe(false);
    expect('sa' in await h.fetch(job(t.id,{mateLinks:false},2),sig())).toBe(false);
  });
  it('the 3 sa arrays ride the transfer list',async()=>{
    const {h,t}=await open(),d=await h.fetch(job(t.id,{},2),sig()) as AlignmentData,l=transferList(d);
    expect(d.sa).toBeDefined();for(const k of ['read','ctg','pos'] as const)expect(l).toContain(d.sa![k].buffer);
  });
  it('sa arrives at 2 regions in the worker and under worker:false',async()=>{
    const {h,t}=await open(),d=await h.fetch(job(t.id,{},2),sig()) as AlignmentData;
    expect(d.sa!.names.length).toBeGreaterThan(0);expect(d.sa!.read.length).toBeGreaterThan(0);
    const spy=vi.spyOn(BrowserWorker.prototype,'fetch'),m=await mk({tracks:[{url:H+'reads.bam',name:'Reads'}],locus:'chrA:4,001-6,000 chrB:11,001-13,000'});
    await until(()=>spy.mock.results.length>=2);const rs=await Promise.all(spy.mock.results.map(r=>r.value)).then(x=>x.filter(d=>d.type==='alignment'));
    expect(rs.length).toBeGreaterThan(0);for(const r of rs)expect(r.sa).toBeDefined();
    m.b.setLocus('chrA:13,001-15,000');const n0=spy.mock.calls.length;await until(()=>spy.mock.calls.length>n0);await frame();
    const last=spy.mock.calls[spy.mock.calls.length-1][0],r1=await spy.mock.results[spy.mock.results.length-1].value;
    expect(last.share).toBeUndefined();expect('sa' in r1).toBe(false);
  });
});
let W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const n=String(url).replace(H,'').replace(/\?.*$/,'');let b:Uint8Array;try{b=raw(n);}catch{return new Response('',{status:404});}
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.fa'},...config});made.push({b,el});
  const track=()=>[...el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith('Reads track'))!;
  const settle=async()=>{await frame();await until(()=>!/Loading/.test(track().querySelector('[data-sub]')!.textContent!));await frame();};
  await settle();return {b,el,track,settle};
}
describe('the column chip',()=>{
  it('the column chip shows saCut with the view locus, and modsCut when both cut',async()=>{
    let mods=false;
    vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(async function(this:BrowserWorker,...a:Parameters<BrowserWorker['fetch']>){
      const d=await REAL.apply(this,a);
      if(d.type==='alignment'&&d.sa){d.sa.cut=true;if(mods)d.mods={off:new Uint32Array(d.batch.n+1),pos:new Int32Array(0),p:new Uint8Array(0),k:new Uint8Array(0),tagged:0,bad:0,noML:0,cut:d.start};}
      return d;
    } as never);
    const m=await mk({tracks:[{url:H+'reads.bam',name:'Reads'}],locus:'chrA:4,001-6,000 chrB:11,001-13,000'});
    const warn=()=>[...m.track().querySelectorAll<HTMLElement>('.ak-chip[data-tone=warn]')].map(c=>c.parentElement!);
    await until(()=>warn().some(n=>n.textContent!.includes('Split read links from chrA:4,001-6,000: the window holds more than 4,096 SA segments')));
    const n=warn().find(x=>x.textContent!.includes('Split read links from chrA:4,001-6,000'))!;
    expect(n.querySelector('[title]')!.getAttribute('title')).toBe('Zoom in, or narrow the reads window:\nvisibilityWindow: 20000');
    expect([...n.querySelectorAll('button')].map(x=>x.textContent)).toContain('Zoom in');
    mods=true;m.b.setState({...m.b.getState(),tracks:m.b.getState().tracks.map(t=>({...t,colorBy:'modifications'}))} as never);await m.settle();
    await until(()=>warn().some(x=>x.textContent!.includes('Base modifications from')));
    expect(warn().some(x=>x.textContent!.includes('Split read links'))).toBe(false);
  });
});
