// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,GenomeBrowser,type BrowserConfig,type BrowserEvents,type BrowserState,type Locus,type TrackState} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {TrackHost} from '../src/browser/host';
import {BrowserTrackError,FIX,type ErrorCode} from '../src/formats/errors';
import {budget,type Budget} from '../src/formats/limits';
import {bytesText,clampView,pan,scaleText,spanText,toLocus,zoom} from '../src/browser/nav';
import {copier,h,icon} from '../src/browser/dom';
import {footer} from '../src/browser/footer';
import {LIGHT} from '../src/browser/colors';
import type {TrackData} from '../src/browser/data/types';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/';
/** Files served under https://h.test/ by name, with Range support. A name maps to a fixture name or to bytes. */
let files:Record<string,string|Uint8Array>={},calls:string[]=[],W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','bed3.bed':'bed3.bed','chrom.sizes':'chrom.sizes','big.sizes':te.encode('big\t5000000\n')};calls=[];W=870;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    calls.push(String(url));const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={},o:{attach?:boolean}={}){
  const el=document.createElement('div');if(o.attach!==false)document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const track=(name:string)=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name:string)=>track(name).querySelector('[data-sub]')!.textContent;
  return {b,el,root,$,$$,btn,track,sub};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number;id?:number;pt?:string;button?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:o.button??0});
  Object.defineProperties(e,{pointerId:{value:o.id??1},pointerType:{value:o.pt??'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const wheel=(el:Element,o:WheelEventInit&{x?:number})=>{const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:o.x??0,...o});el.dispatchEvent(e);return e;};
const span=(l:Locus)=>l.end-l.start+1;
const bam={url:H+'reads.bam',name:'Sample A'},genes={url:H+'genes.gff3.gz',name:'Genes'},vcf={url:H+'variants.vcf',name:'Variants'},bw={url:H+'signal.bw',name:'ATAC'};
/** Makes `open` of the track named `name` fail with `e`, `times` times. */
const failOpen=(name:string,e:()=>Error,times=Infinity)=>{const real=BrowserWorker.prototype.open;return vi.spyOn(BrowserWorker.prototype,'open').mockImplementation(function(this:BrowserWorker,t){if(t.name===name&&times-->0){const x=e();if(x instanceof BrowserTrackError)x.trackId=t.id;return Promise.reject(x);}return real.call(this,t);});};
/** Holds every fetch of the track named in `ids` until `go` runs. */
const holdFetch=()=>{const real=BrowserWorker.prototype.fetch,held:{job:Parameters<typeof real>[0];progress?:(r:number,n:number)=>void;go:()=>void}[]=[];vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p){return new Promise((ok,no)=>{held.push({job:j,progress:p,go:()=>real.call(this,j,p).then(ok,no)});});});return held;};

describe('startup',()=>{
  it('resolves after contigs load',async()=>{
    const {b,root}=await mk({tracks:[bam]});
    expect(b).toBeInstanceOf(GenomeBrowser);expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:40000});
    expect(root.parentElement).toBe(made[0].el);expect(root.querySelectorAll('section,h1,h2,h3,h4,h5,h6,select')).toHaveLength(0);
    const c=await mk({assembly:{chromSizes:H+'chrom.sizes'},locus:'chr2:101-600'});expect(c.b.getLocus()).toEqual({contig:'chr2',start:101,end:600});
    // Without an assembly the first track that lists lengths gives the contigs.
    const d=await mk({assembly:undefined,tracks:[genes,bam]});expect(d.b.getLocus()).toEqual({contig:'chr1',start:1,end:40000});
    const e=await mk({assembly:undefined,tracks:[bam],locus:'nope:1-5'});expect(e.b.getLocus().contig).toBe('chr1');
  });
  it('rejects without any contig lengths',async()=>{
    const el=document.createElement('div');document.body.append(el);
    await expect(createBrowser(el,{worker:false,tracks:[genes]})).rejects.toMatchObject({name:'BrowserTrackError',code:'contig'});
    expect(el.children).toHaveLength(0);
    await expect(createBrowser(el,{worker:false})).rejects.toMatchObject({code:'contig'});
    await expect(createBrowser(el,{worker:false,assembly:{sequence:H+'gone.2bit'}})).rejects.toMatchObject({code:'http'});
    await expect(createBrowser(el,{worker:false,assembly:{sequence:H+'reads.bam'}})).rejects.toMatchObject({code:'format'});expect(el.children).toHaveLength(0);
  });
  it('opens the assembly sequence once, as a track through the worker, and names it as the reference',async()=>{
    const asm=vi.spyOn(BrowserWorker.prototype,'assembly'),open=vi.spyOn(BrowserWorker.prototype,'open');
    const {track,b}=await mk({assembly:{sequence:H+'ref.2bit',aliases:{chr1:['1']}},tracks:[bam]});
    expect(open.mock.calls.filter(([t])=>t.format==='twobit')).toHaveLength(1);
    expect(asm).toHaveBeenCalledWith({ref:open.mock.calls.find(([t])=>t.format==='twobit')![0].id,aliases:[['chr1','1']]});
    expect(track('Sequence')).toBeTruthy();expect(b.getLocus().contig).toBe('chr1');
  });
  it('uses a module worker unless worker is false',async()=>{
    class FW{static made:FW[]=[];onmessage?:(e:{data:any})=>void;sent:any[]=[];terminate=vi.fn();constructor(public url:unknown){FW.made.push(this);}postMessage(m:any){this.sent.push(m);if(m.kind==='open')queueMicrotask(()=>this.onmessage!({data:{id:m.id,result:{contigs:['c'],lengths:[{name:'c',length:1000}]}}}));}}
    vi.stubGlobal('Worker',FW);
    const el=document.createElement('div'),b=await createBrowser(el,{worker:'https://h.test/w.js',fetchInit:{credentials:'include'},allowOrigins:['https://d.test'],assembly:{sequence:H+'ref.2bit'}});made.push({b,el});
    expect(FW.made).toHaveLength(1);expect(FW.made[0].url).toBe('https://h.test/w.js');expect(FW.made[0].sent[0]).toMatchObject({kind:'policy',policy:{fetchInit:{credentials:'include'},allowOrigins:['https://d.test']}});
    expect(b.getLocus()).toEqual({contig:'c',start:1,end:1000});b.destroy();expect(FW.made[0].terminate).toHaveBeenCalled();
  });
});

describe('navigation',()=>{
  it('the locus box moves the view and emits locus',async()=>{
    const {b,$}=await mk({tracks:[genes]}),seen:Locus[]=[],off=b.on('locus',l=>seen.push(l)),inp=$<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
    expect(inp.value).toBe('chr1:1-40,000');
    inp.value='chr1:1,001-25,000';key(inp,'Enter');
    expect(b.getLocus()).toEqual({contig:'chr1',start:1001,end:25000});expect(seen).toEqual([{contig:'chr1',start:1001,end:25000}]);expect($('.ak-field .ak-chip')!.textContent).toBe('24 kb');
    // Enter leaves the field with the formatted locus, also when the view does not move.
    inp.focus();expect(document.activeElement).toBe(inp);inp.value='chr2';key(inp,'Enter');expect(b.getLocus()).toEqual({contig:'chr2',start:1,end:12000});expect(inp.value).toBe('chr2:1-12,000');expect(document.activeElement).not.toBe(inp);
    inp.focus();inp.value='chr2';key(inp,'Enter');expect(inp.value).toBe('chr2:1-12,000');expect(seen).toHaveLength(2);
    // Invalid input keeps its text and says so under the field.
    inp.value='nothing here';key(inp,'Enter');expect(inp.value).toBe('nothing here');expect(inp.getAttribute('aria-invalid')).toBe('true');
    const note=document.getElementById(inp.getAttribute('aria-describedby')!)!;expect(note.textContent).toBe('No contig or feature named nothing here');expect(b.getLocus().contig).toBe('chr2');
    inp.value='chr1:5-900';key(inp,'Enter');expect(inp.hasAttribute('aria-invalid')).toBe(false);expect(note.textContent).toBe('');
    off();b.setLocus({contig:'chr2',start:5,end:900});expect(seen).toHaveLength(3);
    b.setLocus('chr1:100-200000');expect(b.getLocus()).toEqual({contig:'chr1',start:100,end:40000});
    b.setLocus({contig:'chr1',start:0,end:50});expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:50});
    expect(()=>b.setLocus('zzz')).toThrow('No contig or feature named zzz');expect(()=>b.setLocus({contig:'zzz',start:1,end:2})).toThrow('No contig');
  });
  it('drag pans by dx times bases per pixel',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),body=$('.ak-body')!;
    ptr(body,'pointerdown',{x:400});ptr(body,'pointermove',{x:300});
    expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:19700});
    ptr(body,'pointermove',{x:500});expect(b.getLocus().start).toBe(9001);ptr(body,'pointerup',{x:500});
    ptr(body,'pointermove',{x:100});expect(b.getLocus().start).toBe(9001);
    // A drag past the contig start stops there; a press on a control or with another button starts no drag.
    ptr(body,'pointerdown',{x:0});ptr(body,'pointermove',{x:5000});expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:8700});ptr(body,'pointercancel');
    ptr(body,'pointerdown',{x:0,button:2});ptr(body,'pointermove',{x:-100});expect(b.getLocus().start).toBe(1);
  });
  it('Left and Right pan by 10% of the width',async()=>{
    const {b,root,track}=await mk({tracks:[genes],locus:'chr1:10001-20000'});
    key(track('Genes'),'ArrowRight');expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:21000});
    key(root,'ArrowLeft');key(root,'ArrowLeft');expect(b.getLocus()).toEqual({contig:'chr1',start:9001,end:19000});
  });
  it('+ and - zoom 2x',async()=>{
    const {b,root,btn}=await mk({locus:'chr1:10001-20000'});
    key(root,'+');expect(b.getLocus()).toEqual({contig:'chr1',start:12501,end:17500});
    key(root,'-');expect(b.getLocus()).toEqual({contig:'chr1',start:10001,end:20000});
    // UI spec section 7 lists + and - only.
    key(root,'=');key(root,'_');expect(span(b.getLocus())).toBe(10000);key(root,'+');expect(span(b.getLocus())).toBe(5000);
    btn('Zoom out').click();expect(span(b.getLocus())).toBe(10000);btn('Zoom in').click();expect(b.getLocus()).toEqual({contig:'chr1',start:12501,end:17500});
    expect(key(root,'+',{ctrlKey:true}).defaultPrevented).toBe(false);expect(span(b.getLocus())).toBe(5000);
  });
  it('double-click zooms 2x at the point',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'});
    $('.ak-body')!.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:0}));expect(b.getLocus()).toEqual({contig:'chr1',start:10001,end:14350});
    $('.ak-body')!.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:870}));expect(b.getLocus()).toEqual({contig:'chr1',start:12176,end:14350});
  });
  it('Ctrl or Cmd plus wheel zooms',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),body=$('.ak-body')!;
    const e=wheel(body,{deltaY:-100,ctrlKey:true,x:435});expect(e.defaultPrevented).toBe(true);const s1=span(b.getLocus());expect(s1).toBeLessThan(8700);
    expect(Math.abs((b.getLocus().start+b.getLocus().end)/2-14350)).toBeLessThan(2);
    wheel(body,{deltaY:300,metaKey:true,x:435});expect(span(b.getLocus())).toBeGreaterThan(s1);
  });
  it('horizontal wheel pans',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'});
    const e=wheel($('.ak-body')!,{deltaX:50,deltaY:10});expect(e.defaultPrevented).toBe(true);expect(b.getLocus()).toEqual({contig:'chr1',start:10501,end:19200});
  });
  it('a plain vertical wheel is not prevented',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'});
    const e=wheel($('.ak-body')!,{deltaY:120,deltaX:3});expect(e.defaultPrevented).toBe(false);expect(b.getLocus().start).toBe(10001);
  });
  it('drag on the ruler zooms to the region',async()=>{
    const {b,$$}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),ruler=$$('.ak-ruler')[1];
    ptr(ruler,'pointerdown',{x:100});ptr(ruler,'pointermove',{x:300});
    const sel=ruler.querySelector<HTMLElement>('[data-sel]')!;expect(sel.style.left).toBe('100px');expect(sel.style.width).toBe('200px');
    ptr(ruler,'pointerup',{x:300});expect(ruler.querySelector('[data-sel]')).toBeNull();expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:13000});
    // Right to left works the same; a press without a drag changes nothing.
    ptr(ruler,'pointerdown',{x:435});ptr(ruler,'pointermove',{x:0});ptr(ruler,'pointerup',{x:0});expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:12000});
    ptr(ruler,'pointerdown',{x:50});ptr(ruler,'pointerup',{x:51});expect(span(b.getLocus())).toBe(1000);
    ptr(ruler,'pointerdown',{x:50});ptr(ruler,'pointermove',{x:400});ptr(ruler,'pointercancel');expect(span(b.getLocus())).toBe(1000);expect(ruler.querySelector('[data-sel]')).toBeNull();
  });
  it('two pointers on a track zoom around their midpoint',async()=>{
    const {b,$}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),body=$('.ak-body')!;
    ptr(body,'pointerdown',{x:335,id:1,pt:'touch'});ptr(body,'pointerdown',{x:535,id:2,pt:'touch'});
    ptr(body,'pointermove',{x:235,id:1,pt:'touch'});ptr(body,'pointermove',{x:635,id:2,pt:'touch'});
    expect(b.getLocus()).toEqual({contig:'chr1',start:12176,end:16525});
    ptr(body,'pointerup',{id:2,pt:'touch'});ptr(body,'pointermove',{x:135,id:1,pt:'touch'});ptr(body,'pointerup',{id:1,pt:'touch'});expect(span(b.getLocus())).toBe(4350);
  });
  it('zoom stops at 20 px per base and at the whole contig',async()=>{
    const {b,root}=await mk({locus:'chr1:10001-10100'});
    expect(span(b.getLocus())).toBe(100);key(root,'+');key(root,'+');key(root,'+');
    const l=b.getLocus();expect(l.end-l.start+1).toBeGreaterThanOrEqual(43);expect(l.end-l.start+1).toBeLessThanOrEqual(45);
    for(let i=0;i<14;i++)key(root,'-');expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:40000});
    b.setLocus('chr1:39999');expect(b.getLocus()).toEqual({contig:'chr1',start:39901,end:40000});b.setLocus('chr1:10');expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:100});
  });
  it('the navigation math holds its limits',()=>{
    const v={contig:'c',start:100,end:200};
    expect(zoom(v,2,0.5,1000,400)).toEqual({contig:'c',start:125,end:175});expect(zoom(v,2,0,1000,400)).toEqual({contig:'c',start:100,end:150});
    expect(zoom(v,1000,0.5,1000,400)).toEqual({contig:'c',start:140,end:160});expect(zoom(v,0.001,0.5,1000,400)).toEqual({contig:'c',start:0,end:1000});
    expect(zoom(v,0.5,0.5,0,400)).toEqual({contig:'c',start:50,end:250});
    expect(pan(v,-500,1000,400)).toEqual({contig:'c',start:0,end:100});expect(pan(v,5000,1000,400)).toEqual({contig:'c',start:900,end:1000});expect(pan(v,5000,0,400).start).toBe(5100);
    expect(clampView({contig:'c',start:-50,end:5000},1000,400)).toEqual({contig:'c',start:0,end:1000});expect(clampView({contig:'c',start:500,end:501},1000,400)).toEqual({contig:'c',start:490.5,end:510.5});
    expect(clampView({contig:'c',start:0,end:1},8,400)).toEqual({contig:'c',start:0,end:8});
    expect(toLocus({contig:'c',start:9.6,end:10.2})).toEqual({contig:'c',start:11,end:11});
    expect([80,999,1000,24000,24500,1234567,5e6,2.5e9].map(spanText)).toEqual(['80 bp','999 bp','1 kb','24 kb','24.5 kb','1.23 Mb','5 Mb','2500 Mb']);
    expect(scaleText(24000,870)).toBe('27.6 bp/px');expect(scaleText(80,1208)).toBe('15.1 px/bp');expect(scaleText(5e6,870)).toBe('5,747.1 bp/px');
    expect(bytesText(1.4*1048576,3.1*1048576)).toBe('1.4 of 3.1 MiB');expect(bytesText(2048,4096)).toBe('2.0 of 4.0 KiB');expect(bytesText(1073741824,2*1073741824)).toBe('1.0 of 2.0 GiB');
  });
});

describe('tracks',()=>{
  it('addTrack returns the id and removeTrack drops it',async()=>{
    const {b,$$,track}=await mk({tracks:[genes]}),close=vi.spyOn(BrowserWorker.prototype,'close');
    const id=await b.addTrack({...bam,id:'reads'});expect(id).toBe('reads');expect(track('Sample A').dataset.id).toBe('reads');
    expect($$('.ak-track').map(t=>t.getAttribute('aria-label'))).toEqual(['Sequence track','Genes track','Sample A track']);
    // The same ID again gets a suffix, and a removed ID is free again.
    expect(await b.addTrack({...bam,id:'reads',name:'Sample B'})).toBe('reads-2');
    b.removeTrack('reads');expect(close).toHaveBeenCalledWith('reads');expect($$('.ak-track')).toHaveLength(3);expect(track('Sample A')).toBeUndefined();
    expect(await b.addTrack({...bam,id:'reads',name:'Sample C'})).toBe('reads');b.removeTrack('nope');expect($$('.ak-track')).toHaveLength(4);
    // A track that cannot be placed shows its error in place and still has an ID.
    const errs:BrowserTrackError[]=[];b.on('error',e=>errs.push(e));
    const bad=await b.addTrack({url:H+'what.xyz',name:'Odd'});expect(bad).toMatch(/^[0-9a-f]{8}$/);expect(errs).toHaveLength(1);expect(errs[0]).toMatchObject({code:'format',trackId:bad});
    expect(track('Odd').getAttribute('aria-label')).toBe('Odd track, error format');expect(track('Odd').querySelector('[role=alert]')!.textContent).toContain('Cannot tell the format of what.xyz');
    expect([...track('Odd').querySelectorAll('button')].map(x=>x.textContent)).not.toContain('Retry');expect(track('Odd').querySelector('.ak-cmd')).toBeNull();
    b.removeTrack(bad);expect(track('Odd')).toBeUndefined();
    // An unplaced track is named by its file, and a format error is titled with the file.
    files['odd.bam']=te.encode('not a bam');const o=await b.addTrack(H+'what.xyz?sig=1');expect(track('what.xyz').getAttribute('aria-label')).toBe('what.xyz track, error format');b.removeTrack(o);
    failOpen('Named',()=>new BrowserTrackError('format','m','f'));await b.addTrack({url:H+'odd.bam',name:'Named'});expect(track('Named').querySelector('[data-title]')!.textContent).toBe('Cannot read odd.bam');
    const none=await b.addTrack({name:'Bare'});expect(track('Bare').getAttribute('aria-label')).toBe('Bare track, error format');b.removeTrack(none);
  });
  it('a hidden track is kept and not drawn',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{$$}=await mk({tracks:[{...genes,visible:false},bw],locus:'chr1:1-1000'});await until(()=>fetch.mock.calls.length>=2);
    expect($$('.ak-track').map(t=>t.getAttribute('aria-label'))).toEqual(['Sequence track','ATAC track']);
  });
  it('tracks are focusable and labelled',async()=>{
    failOpen('Sample C',()=>new BrowserTrackError('no-index','Tried a.',FIX.noIndex('c.bam','bam')));
    const {$$,track}=await mk({tracks:[genes,{...bam,name:'Sample C'}]});
    for(const t of $$('.ak-track')){expect(t.getAttribute('role')).toBe('group');expect(t.getAttribute('tabindex')).toBe('0');expect(t.dataset.id).toBeTruthy();}
    expect(track('Genes').getAttribute('aria-label')).toBe('Genes track');expect(track('Sample C').getAttribute('aria-label')).toBe('Sample C track, error no-index');
    for(const c of $$('canvas'))expect(c.getAttribute('aria-hidden')).toBe('true');
    const more=track('Genes').querySelector('.ak-more')!;expect(more.getAttribute('aria-label')).toBe('Genes track menu');expect(more.getAttribute('aria-haspopup')).toBe('dialog');expect(more.getAttribute('aria-expanded')).toBe('false');
    const edge=track('Genes').querySelector('.ak-edge')!;expect(edge.getAttribute('role')).toBe('separator');expect(edge.getAttribute('aria-orientation')).toBe('horizontal');expect(edge.getAttribute('aria-label')).toBe('Resize Genes');
  });
  it('dragging the edge resizes a track between 24 and 1,000 px',async()=>{
    const {track}=await mk({tracks:[{...genes,height:70}]}),t=track('Genes'),edge=t.querySelector('.ak-edge')!;
    expect(t.style.getPropertyValue('--h')).toBe('70px');
    ptr(edge,'pointerdown',{y:100});ptr(edge,'pointermove',{y:130});expect(t.style.getPropertyValue('--h')).toBe('100px');expect(edge.textContent).toBe('100 px');
    ptr(edge,'pointermove',{y:5000});expect(t.style.getPropertyValue('--h')).toBe('1000px');ptr(edge,'pointermove',{y:-500});expect(t.style.getPropertyValue('--h')).toBe('24px');
    ptr(edge,'pointerup',{y:-500});expect(edge.textContent).toBe('');ptr(edge,'pointermove',{y:300});expect(t.style.getPropertyValue('--h')).toBe('24px');
  });
  it('a loading track keeps its height',async()=>{
    const held=holdFetch(),{track,sub}=await mk({tracks:[{...bam,height:64}],locus:'chr1:5001-6000'});await until(()=>held.some(x=>x.job.options.name==='Sample A'));
    const t=track('Sample A'),body=t.querySelector<HTMLElement>('.ak-body')!,bar=()=>body.querySelector('[role=progressbar]')!;
    expect(t.style.getPropertyValue('--h')).toBe('64px');expect(body.hasAttribute('data-auto')).toBe(false);
    // Total unknown: no value, the bar is full at 40% opacity and the sub line says Loading.
    expect(bar().hasAttribute('aria-valuenow')).toBe(false);expect(bar().getAttribute('aria-label')).toBe('Sample A loading');expect(sub('Sample A')).toBe('Loading');
    expect((bar().firstElementChild as HTMLElement).style.width).toBe('100%');expect((bar().firstElementChild as HTMLElement).style.opacity).toBe('0.4');
    expect(body.querySelector('.ak-skel')).toBeTruthy();expect(body.textContent).toContain('Loading reads');
    const j=held.find(x=>x.job.options.name==='Sample A')!;j.progress!(1.4*1048576,3.1*1048576);
    expect(bar().getAttribute('aria-valuenow')).toBe('45');expect(bar().getAttribute('aria-valuemin')).toBe('0');expect(bar().getAttribute('aria-valuemax')).toBe('100');
    expect((bar().firstElementChild as HTMLElement).style.width).toBe('45%');expect((bar().firstElementChild as HTMLElement).style.opacity).toBe('');expect(sub('Sample A')).toBe('Loading 1.4 of 3.1 MiB');
    j.progress!(0,0);expect(bar().hasAttribute('aria-valuenow')).toBe(false);expect(sub('Sample A')).toBe('Loading');
    j.go();await until(()=>!body.querySelector('[role=progressbar]'));expect(body.querySelector('.ak-skel')).toBeNull();expect(sub('Sample A')).toMatch(/^BAM, depth \d+$/);expect(t.style.getPropertyValue('--h')).toBe('64px');
  });
  it('a file that loads whole shows its bytes while it opens',async()=>{
    // The open of Peaks is held: it reported once before the view existed and reports again after.
    const real=BrowserWorker.prototype.open;let say:((r:number,n:number)=>void)|undefined,go=()=>{};
    vi.spyOn(BrowserWorker.prototype,'open').mockImplementation(function(this:BrowserWorker,t,p){if(t.name!=='Peaks')return real.call(this,t,p);say=p;p?.(1048576,2*1048576);return new Promise((ok,no)=>{go=()=>real.call(this,t).then(ok,no);});});
    const {track,sub}=await mk({tracks:[{url:H+'bed3.bed',name:'Peaks'}],locus:'chr1:1-1000'}),bar=()=>track('Peaks').querySelector('[role=progressbar]')!;
    await until(()=>bar());expect(bar().getAttribute('aria-valuenow')).toBe('50');expect(sub('Peaks')).toBe('Loading 1.0 of 2.0 MiB');
    say!(1.5*1048576,2*1048576);expect(bar().getAttribute('aria-valuenow')).toBe('75');expect(sub('Peaks')).toBe('Loading 1.5 of 2.0 MiB');
    go();await until(()=>/^BED, \d+ in view$/.test(sub('Peaks')!));say!(1,2);expect(track('Peaks').querySelector('[role=progressbar]')).toBeNull();
  });
  it('sub lines read 1 record and both strands at base zoom',async()=>{
    const {sub}=await mk({tracks:[vcf],locus:'chr1:1901-2100'});await until(()=>/record/.test(sub('Variants')!)&&/strands/.test(sub('Sequence')!));
    expect(sub('Variants')).toBe('VCF, 1 record');expect(sub('Sequence')).toBe('2bit, both strands');
  });
  it('an empty window shows No features in <locus>',async()=>{
    // big.bam holds one read on chr2, at 500.
    files['sparse.bam']='big.bam';files['sparse.bam.csi']='big.bam.csi';
    const {track,sub,b}=await mk({tracks:[genes,vcf,{url:H+'sparse.bam',name:'Sample A'},{url:H+'bed3.bed',name:'Peaks'}],locus:'chr2:11001-11100'});
    await until(()=>track('Genes').querySelector('.ak-msg'));expect(track('Genes').querySelector('.ak-msg')!.textContent).toBe('No features in chr2:11,001-11,100');expect(sub('Genes')).toBe('GFF3, 0 in view');
    // A message alone is muted text on a bg chip, which keeps it readable over a highlight.
    expect([...track('Genes').querySelector('.ak-msg')!.children].map(x=>x.className)).toEqual(['gb:bg-bg']);expect(track('Genes').querySelector('.ak-msg')!.className).toBe('ak-msg gb:text-muted');
    await until(()=>track('Variants').querySelector('.ak-msg')&&track('Sample A').querySelector('.ak-msg'));
    expect(track('Variants').querySelector('.ak-msg')!.textContent).toBe('No variants in chr2:11,001-11,100');expect(track('Sample A').querySelector('.ak-msg')!.textContent).toBe('No reads in chr2:11,001-11,100');
    b.setLocus('chr1:1-40000');await until(()=>/^GFF3, [1-9]\d* in view$/.test(sub('Genes')!));expect(track('Genes').querySelector('.ak-msg')).toBeNull();
  });
  it('views wider than the visibility window show the zoom message',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{track,b,sub}=await mk({tracks:[bam,{...vcf,visibilityWindow:1000},{...genes,visibilityWindow:500}]});
    const m=(n:string)=>track(n).querySelector('.ak-msg')!;await until(()=>m('Sample A')&&m('Variants')&&m('Genes'));
    expect(m('Sample A').textContent).toBe('Zoom in to see readsThis view is 40 kb. Reads show at 30 kb or less.Zoom to 30 kb');
    expect(m('Variants').firstElementChild!.className).toContain('gb:text-ink');
    expect(m('Variants').textContent).toBe('Zoom in to see variantsThis view is 40 kb. Variants show at 1 kb or less. Load anyway reads up to 256 MiB.Load anyway');
    expect(m('Genes').textContent).toBe('Zoom in to see featuresThis view is 40 kb. Features show at 500 bp or less. Load anyway reads up to 256 MiB.Load anyway');
    expect(m('Sequence').textContent).toBe('Zoom in to see basesBlocks show at 2 bp per px or closer, letters at 7 px per base.');expect(sub('Sample A')).toBe('BAM');
    expect(fetch.mock.calls.map(([j])=>j.options.name)).toEqual([]);
    m('Variants').querySelector('button')!.click();await until(()=>!track('Variants').querySelector('.ak-msg'));expect(fetch.mock.calls.map(([j])=>j.options.name)).toEqual(['Variants']);await until(()=>/^VCF, \d+ records$/.test(sub('Variants')!));
    m('Sample A').querySelector('button')!.click();expect(b.getLocus()).toEqual({contig:'chr1',start:5001,end:35000});await until(()=>!track('Sample A').querySelector('.ak-msg'));
    // Load anyway lasts until the view is back inside the window.
    b.setLocus('chr1:1001-1400');await until(()=>!track('Genes').querySelector('.ak-msg'));b.setLocus('chr1:1-40000');await until(()=>m('Variants')&&m('Genes'));
  });
  it('alignment views never load past the 1 Mb read cap',async()=>{
    files['big.bam']='reads.bam';files['big.bam.bai']='reads.bam.bai';
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{track,b}=await mk({assembly:{chromSizes:H+'big.sizes',aliases:{big:['chr1']}},tracks:[{url:H+'big.bam',name:'Deep',visibilityWindow:4e6}],locus:'big:1-2000000'});
    await until(()=>track('Deep').querySelector('.ak-msg'));expect(track('Deep').querySelector('.ak-msg')!.textContent).toContain('Reads show at 1 Mb or less.');expect(track('Deep').querySelector('.ak-msg button')!.textContent).toBe('Zoom to 1 Mb');expect(fetch).not.toHaveBeenCalled();
    // Inside the window the padding shrinks, so the job stays at most 1 Mb wide.
    b.setLocus('big:1000001-1800000');await until(()=>fetch.mock.calls.length>0);const j=fetch.mock.calls[0][0];expect(j.end-j.start).toBeLessThanOrEqual(1e6);expect(j.contig).toBe('chr1');expect(j.center).toBe(1400000);
  });
  it('a truncated result shows the truncation note in the track',async()=>{
    // The host stops each query at a budget of 10 records.
    let records=10;vi.spyOn(TrackHost.prototype as unknown as {quota():Budget},'quota').mockImplementation(()=>({...budget(),records}));
    const {track,b,sub}=await mk({tracks:[vcf]});await until(()=>track('Variants').querySelector('.ak-chip[data-tone=warn]'));expect(sub('Variants')).toBe('VCF, 10 records');
    const t=track('Variants'),n=t.querySelector('.ak-chip[data-tone=warn]')!.parentElement!;expect(t.querySelector('.ak-chip[data-tone=warn]')!.textContent).toBe('truncated');
    expect(n.textContent).toContain('10 records drawn. One query stops at 1,000,000 records or 256 MiB.');
    const z=[...n.querySelectorAll('button')].find(x=>x.textContent==='Zoom in')!;z.click();expect(b.getLocus()).toEqual({contig:'chr1',start:10001,end:30000});
    // A feature query cut above 5,000 records sends no features; the note counts what the query returned.
    records=5500;files['many.bed']=te.encode(Array.from({length:6000},(_,i)=>`chr1\t${i*6}\t${i*6+5}\n`).join(''));
    const m=await mk({tracks:[{url:H+'many.bed',name:'Many'}]});await until(()=>m.track('Many').querySelector('.ak-chip[data-tone=warn]'));
    expect(m.track('Many').querySelector('.ak-chip[data-tone=warn]')!.parentElement!.textContent).toContain('5,500 records drawn.');expect(m.sub('Many')).toBe('BED, density');
  });
  it('rows that do not fit are counted in a pill',async()=>{
    const {track}=await mk({tracks:[{...bam,height:40}],locus:'chr1:5001-6000'});
    await until(()=>/^\+[\d,]+ rows hidden/.test(track('Sample A').querySelector('[data-hidden]')?.textContent??''));
    expect(track('Sample A').querySelector('[data-hidden]')!.textContent).toMatch(/^\+[\d,]+ rows hidden at 1 px per row\. Drag the track edge to show more\.$/);
  });
  it('a fixed read height names its own px in the hidden rows pill',async()=>{
    const {track}=await mk({tracks:[{...bam,height:60,readHeight:4}],locus:'chr1:5001-6000'});
    await until(()=>/^\+[\d,]+ rows hidden/.test(track('Sample A').querySelector('[data-hidden]')?.textContent??''));
    expect(track('Sample A').querySelector('[data-hidden]')!.textContent).toMatch(/^\+[\d,]+ rows hidden at 4 px per row\. Drag the track edge to show more\.$/);
  });
  it('a pan inside the held window draws without a fetch and one outside fetches',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{b,track}=await mk({assembly:{chromSizes:H+'chrom.sizes'},tracks:[genes],locus:'chr1:10001-11000'});
    await until(()=>fetch.mock.calls.length===1);expect(fetch.mock.calls[0][0]).toMatchObject({contig:'chr1',start:9000,end:12000,center:10500});expect(fetch.mock.calls[0][0].bpPerPx).toBeCloseTo(1000/870);
    await until(()=>track('Genes').querySelector('[data-sub]')!.textContent!.startsWith('GFF3,'));
    b.setLocus('chr1:10501-11500');await frame();await frame();expect(fetch.mock.calls).toHaveLength(1);
    b.setLocus('chr1:20001-21000');await until(()=>fetch.mock.calls.length===2);
  });
  it('a result from an older job never draws over a newer one',async()=>{
    const held=holdFetch(),{b,track,sub}=await mk({assembly:{chromSizes:H+'chrom.sizes'},tracks:[genes],locus:'chr1:1-1000'});await until(()=>held.length===1);
    b.setLocus('chr2:11001-11100');await until(()=>held.length===2);held[1].go();await until(()=>track('Genes').querySelector('.ak-msg'));
    held[0].go();await frame();await frame();expect(sub('Genes')).toBe('GFF3, 0 in view');expect(track('Genes').querySelector('[role=progressbar]')).toBeNull();
  });
  it('tracks draw through one canvas each with the palette of the theme',async()=>{
    const {track,btn,root}=await mk({tracks:[genes,bw,{url:H+'bed3.bed',name:'Peaks'}],locus:'chr1:1-2000'});
    await until(()=>['Genes','ATAC','Peaks','Sequence'].every(n=>track(n).querySelectorAll('canvas').length===1));
    const before=(HTMLCanvasElement.prototype.getContext as any).mock.calls.length;
    root.style.setProperty('--ak-gene','#123456');btn('Theme: auto').click();await until(()=>(HTMLCanvasElement.prototype.getContext as any).mock.calls.length>before);
  });
});

describe('errors',()=>{
  it('a missing index shows no-index in place with the URLs tried and the command',async()=>{
    files['a.bam']='reads.bam';const write=vi.fn(async()=>{});vi.stubGlobal('navigator',{clipboard:{writeText:write}});
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,...SEQ,tracks:[{url:H+'a.bam?sig=secret',name:'Sample C'}],locus:'chr1:5001-6000'});made.push({b,el});
    const errs:BrowserTrackError[]=[];b.on('error',e=>errs.push(e));await until(()=>errs.length===1);
    const t=el.querySelector<HTMLElement>('.ak-track[aria-label^="Sample C"]')!,row=t.querySelector('[role=alert]')!;
    expect(errs[0]).toMatchObject({code:'no-index',message:'Tried a.bam.bai, a.bai and a.bam.csi.',fix:"Create one next to the file:\nsamtools index 'a.bam'",trackId:t.dataset.id});
    expect(calls.filter(u=>/\.(bai|csi)\?/.test(u)).map(u=>u.replace(H,''))).toEqual(['a.bam.bai?sig=secret','a.bai?sig=secret','a.bam.csi?sig=secret']);
    expect(row.querySelector('[data-title]')!.textContent).toBe('No index found');
    const chip=row.querySelector('.ak-chip[data-tone=danger]')!;expect(chip.textContent).toBe('no-index');
    expect(row.querySelector('[data-message]')!.textContent).toBe('Tried a.bam.bai, a.bai and a.bam.csi.');expect(row.querySelector('[data-fix]')!.textContent).toBe('Create one next to the file:');
    const code=row.querySelector('.ak-cmd code')!;expect(code.textContent).toBe("samtools index 'a.bam'");expect(code.getAttribute('tabindex')).toBe('0');expect([...code.querySelectorAll('span')].map(s=>s.textContent)).toEqual(['samtools','index',"'a.bam'"]);
    expect(t.querySelector('[data-sub]')!.textContent).toBe('BAM, not loaded');expect(t.getAttribute('aria-label')).toBe('Sample C track, error no-index');expect(t.querySelector('.ak-body')!.hasAttribute('data-auto')).toBe(true);
    // The error body is 80 px, whatever the track's height.
    expect(t.style.getPropertyValue('--h')).toBe('80px');ptr(t.querySelector('.ak-edge')!,'pointerdown',{y:0});ptr(t.querySelector('.ak-edge')!,'pointermove',{y:4});ptr(t.querySelector('.ak-edge')!,'pointerup',{y:4});expect(t.style.getPropertyValue('--h')).toBe('80px');
    expect(row.textContent).not.toContain('secret');
    const copy=row.querySelector<HTMLElement>('button[aria-label="Copy command"]')!;vi.useFakeTimers();
    try{
      // Copied shows once the write settles.
      copy.click();expect(write).toHaveBeenCalledWith("samtools index 'a.bam'");expect(copy.textContent).toBe('Copy');await vi.advanceTimersByTimeAsync(0);expect(copy.textContent).toBe('Copied');expect(row.querySelector('[role=status]')!.textContent).toBe('Copied');vi.advanceTimersByTime(2000);expect(copy.textContent).toBe('Copy');
      // A refused write never says Copied.
      write.mockRejectedValueOnce(new Error('denied'));copy.click();await vi.advanceTimersByTimeAsync(0);expect(copy.textContent).toBe('Copy');expect(row.querySelector('[role=status]')!.textContent).toBe('Press Ctrl+C or Cmd+C to copy.');
    }finally{vi.useRealTimers();}
    // Retry opens the track again and fetches.
    files['a.bam.bai']='reads.bam.bai';const retry=[...row.querySelectorAll('button')].find(x=>x.textContent==='Retry')!;retry.click();
    await until(()=>!t.querySelector('[role=alert]')&&/^BAM, depth/.test(t.querySelector('[data-sub]')!.textContent!));expect(t.getAttribute('aria-label')).toBe('Sample C track');expect(t.querySelector('.ak-body')!.hasAttribute('data-auto')).toBe(false);expect(errs).toHaveLength(1);expect(t.style.getPropertyValue('--h')).toBe('200px');
  });
  it('copier shows nothing and starts no timer when dispose runs while the write is pending',async()=>{
    const st=h('p',''),on:boolean[]=[];let done!:()=>void;vi.stubGlobal('navigator',{clipboard:{writeText:()=>new Promise<void>(r=>{done=r;})}});vi.useFakeTimers();
    try{const cp=copier(st,v=>on.push(v));cp.copy('abc');cp.dispose();done();await vi.advanceTimersByTimeAsync(0);expect(on).toEqual([]);expect(vi.getTimerCount()).toBe(0);}
    finally{vi.useRealTimers();vi.unstubAllGlobals();}
  });
  it('copier writes the text, shows the copied state for 2 s, selects without a clipboard and stops on dispose',async()=>{
    const st=h('p',''),on:boolean[]=[],sel=vi.fn(),write=vi.fn(async()=>{});vi.stubGlobal('navigator',{clipboard:{writeText:write}});vi.useFakeTimers();
    try{
      const cp=copier(st,v=>on.push(v),sel);cp.copy('abc');await vi.advanceTimersByTimeAsync(0);expect(write).toHaveBeenCalledWith('abc');expect(on).toEqual([true]);
      await vi.advanceTimersByTimeAsync(2000);expect(on).toEqual([true,false]);
      cp.copy('abc');await vi.advanceTimersByTimeAsync(0);const n=vi.getTimerCount();cp.dispose();expect(vi.getTimerCount()).toBe(n-1);await vi.advanceTimersByTimeAsync(3000);expect(on).toEqual([true,false,true]);
      // A refused write while Copied shows ends the copied state first.
      cp.copy('abc');await vi.advanceTimersByTimeAsync(0);write.mockRejectedValueOnce(new Error('denied'));cp.copy('abc');await vi.advanceTimersByTimeAsync(0);
      expect(on).toEqual([true,false,true,true,false]);expect(sel).toHaveBeenCalledOnce();expect(st.textContent).toBe('Press Ctrl+C or Cmd+C to copy.');
      vi.stubGlobal('navigator',{});cp.copy('abc');expect(sel).toHaveBeenCalledTimes(2);
    }finally{vi.useRealTimers();}
  });
  it('the Copy command timer stops when its track is removed or the browser is destroyed',async()=>{
    const u=H+'x.bam';failOpen('T',()=>new BrowserTrackError('redirect','m',FIX.redirect(u)));const write=vi.fn(async()=>{});vi.stubGlobal('navigator',{clipboard:{writeText:write}});
    const {b,track}=await mk(),add=async()=>{const id=await b.addTrack({url:u,name:'T',format:'bam'}),c=track('T').querySelector<HTMLElement>('button[aria-label="Copy command"]')!;await frame();return {id,c};};
    let {id,c}=await add();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    try{
      c.click();await vi.advanceTimersByTimeAsync(0);expect(c.textContent).toBe('Copied');let n=vi.getTimerCount();b.removeTrack(id);expect(vi.getTimerCount()).toBe(n-1);
      vi.useRealTimers();({id,c}=await add());vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
      c.click();await vi.advanceTimersByTimeAsync(0);expect(c.textContent).toBe('Copied');n=vi.getTimerCount();b.destroy();expect(vi.getTimerCount()).toBe(n-1);
    }finally{vi.useRealTimers();}
  });
  it('Left, Right and a horizontal wheel over a command box scroll the box',async()=>{
    const u=H+'long.bam?X-Amz-Signature='+'a'.repeat(300);failOpen('T',()=>new BrowserTrackError('http','m',FIX.http(u)));
    const {b,track}=await mk({locus:'chr1:10001-20000'});await b.addTrack({url:u,name:'T',format:'bam'});
    const code=track('T').querySelector<HTMLElement>('.ak-cmd code')!,word=code.querySelector('span:last-child')!,at=b.getLocus();
    for(const el of [code,word]){expect(key(el,'ArrowRight').defaultPrevented).toBe(false);expect(key(el,'ArrowLeft').defaultPrevented).toBe(false);expect(wheel(el,{deltaX:50,deltaY:0}).defaultPrevented).toBe(false);}
    expect(b.getLocus()).toEqual(at);
    // The other keys and the rest of the track still act.
    expect(key(track('T'),'ArrowRight').defaultPrevented).toBe(true);expect(b.getLocus().start).toBe(at.start+1000);key(code,'+');expect(span(b.getLocus())).toBe(5000);
  });
  it('each error code has its title',async()=>{
    const want:[ErrorCode,string][]=[['cors','Request blocked'],['no-range','Byte ranges are off'],['redirect','Redirect not followed'],['no-index','No index found'],['too-large','File too large to load whole'],['contig','No contig named chr1'],['format','Cannot read reads.bam'],['http','Request failed']];
    let code:ErrorCode='cors';failOpen('T',()=>new BrowserTrackError(code,'m','f'));
    const {b,track}=await mk();
    for(const [c,title] of want){code=c;const id=await b.addTrack({...bam,name:'T'}),row=track('T').querySelector('[role=alert]')!;expect(row.querySelector('[data-title]')!.textContent).toBe(title);expect(row.querySelector('.ak-chip')!.textContent).toBe(c);expect(track('T').getAttribute('aria-label')).toBe(`T track, error ${c}`);
      expect(row.querySelector('.ak-cmd')).toBeNull();expect(row.querySelector('[data-fix]')!.textContent).toBe('f');b.removeTrack(id);}
  });
  it('commands quote and never guess',async()=>{
    const u=H+"it's.bam?a=1&b=2";let e=()=>new BrowserTrackError('no-range','m',FIX.noRange(u));failOpen('T',()=>e());
    const {b,track}=await mk(),cmd=async()=>{const id=await b.addTrack({url:u,name:'T',format:'bam'}),c=track('T').querySelector('.ak-cmd code')!.textContent!;b.removeTrack(id);return c;};
    const nr=await cmd();expect(nr).toBe("curl -s -o /dev/null -w '%{http_code}\\n' -r 0-99 'https://h.test/it'\\''s.bam?a=1&b=2'");expect(nr).not.toContain('-I');
    e=()=>new BrowserTrackError('http','m',FIX.http(u));const ht=await cmd();expect(ht).toBe(nr);
    e=()=>new BrowserTrackError('cors','m',FIX.cors);expect(await cmd()).toBe('Access-Control-Allow-Origin: *\nAccess-Control-Allow-Headers: Range\nAccess-Control-Expose-Headers: Content-Range, Content-Length');
    e=()=>new BrowserTrackError('too-large','m',FIX.tooLarge('a.gff3','gff3'));expect((await cmd()).startsWith("(grep '^#' 'a.gff3';")).toBe(true);
    e=()=>new BrowserTrackError('too-large','m',FIX.tooLarge('a.vcf','vcf'));expect((await cmd()).startsWith('bcftools sort')).toBe(true);
    // Copy writes the command string, not the DOM text, and says so when the clipboard is missing.
    e=()=>new BrowserTrackError('redirect','m',FIX.redirect(u));const id=await b.addTrack({url:u,name:'T',format:'bam'}),copy=track('T').querySelector<HTMLElement>('button[aria-label="Copy command"]')!;
    copy.click();expect(track('T').querySelector('[role=status]')!.textContent).toBe('Press Ctrl+C or Cmd+C to copy.');b.removeTrack(id);
  });
  it('a track with no matching contig shows the file\'s first 5 contig names',async()=>{
    files['calls.vcf.gz']=te.encode('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n'+['I','II','III','IV','V','VI'].map(c=>`${c}\t10\t.\tA\tG\t.\t.\t.\n`).join(''));
    const errs:BrowserTrackError[]=[],{b,track,sub}=await mk({tracks:[{url:H+'calls.vcf.gz',name:'Calls'},genes],locus:'chr1:1-1000'});b.on('error',e=>errs.push(e));await until(()=>errs.length>0);
    const row=track('Calls').querySelector('[role=alert]')!;expect(row.querySelector('[data-title]')!.textContent).toBe('No contig named chr1');expect(row.querySelector('.ak-chip')!.textContent).toBe('contig');
    expect(row.querySelector('[data-message]')!.textContent).toBe('calls.vcf.gz starts with contigs I, II, III, IV, V.');expect(row.querySelector('[data-fix]')!.textContent).toBe('Add the name this file uses for chr1 to the assembly aliases:');
    const c=row.querySelector('.ak-cmd code')!.textContent!;expect(c).toBe("assembly: { aliases: { chr1: ['<contig name in calls.vcf.gz>'] } }");for(const n of ['I','II','III','IV','V','VI'])expect(c).not.toContain(`'${n}'`);
    expect(sub('Calls')).toBe('VCF, not loaded');expect(errs[0]).toMatchObject({code:'contig',trackId:track('Calls').dataset.id});expect(track('Genes').querySelector('[role=alert]')).toBeNull();
    // The row follows the contig in view, and one error object is emitted per contig.
    b.setLocus('chr2:1-100');await until(()=>track('Calls').querySelector('[data-title]')!.textContent==='No contig named chr2');expect(errs).toHaveLength(2);
    // With the alias table given as a file, the command is a line for that file.
    files['alias.tsv']=te.encode('chr1\tone\n');const d=await mk({assembly:{sequence:H+'ref.2bit',aliases:H+'alias.tsv'},tracks:[{url:H+'calls.vcf.gz',name:'Calls'}]});
    await until(()=>d.track('Calls').querySelector('.ak-cmd code'));expect(d.track('Calls').querySelector('.ak-cmd code')!.textContent).toBe('chr1\t<contig name in calls.vcf.gz>');
  });
  it('a failed fetch shows its error and Retry fetches again',async()=>{
    let n=0;const real=BrowserWorker.prototype.fetch;vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p){return j.options.name==='Genes'&&n++<1?Promise.reject(new BrowserTrackError('http','h.test answered 403 Forbidden.',FIX.http(H+'genes.gff3.gz'),j.track)):real.call(this,j,p);});
    const errs:BrowserTrackError[]=[],{b,track}=await mk({tracks:[genes],locus:'chr1:1-2000'});b.on('error',e=>errs.push(e));await until(()=>track('Genes').querySelector('[role=alert]'));
    expect(track('Genes').querySelector('[data-title]')!.textContent).toBe('Request failed');expect(errs).toHaveLength(1);
    [...track('Genes').querySelectorAll('button')].find(x=>x.textContent==='Retry')!.click();await until(()=>!track('Genes').querySelector('[role=alert]')&&/in view$/.test(track('Genes').querySelector('[data-sub]')!.textContent!));
    // A plain error keeps the track alive with the format code.
    vi.spyOn(BrowserWorker.prototype,'fetch').mockRejectedValue(new Error('boom'));b.setLocus('chr2:1-100');await until(()=>track('Genes').querySelector('[role=alert]'));expect(track('Genes').querySelector('[data-message]')!.textContent).toBe('boom');expect(track('Genes').querySelector('.ak-chip')!.textContent).toBe('format');
  });
});

describe('chrome',()=>{
  it('the root carries data-theme and data-pointer',async()=>{
    const {root,btn}=await mk({theme:'dark'});expect(root.dataset.theme).toBe('dark');expect(root.dataset.pointer).toBe('fine');
    const t=btn('Theme: dark');t.click();expect(root.dataset.theme).toBe('auto');expect(t.getAttribute('aria-label')).toBe('Theme: auto');t.click();expect(root.dataset.theme).toBe('light');t.click();expect(root.dataset.theme).toBe('dark');
    ptr(root,'pointerdown',{pt:'touch'});expect(root.dataset.pointer).toBe('coarse');ptr(root,'pointerdown',{pt:'mouse'});expect(root.dataset.pointer).toBe('fine');ptr(root,'pointerdown',{pt:'touch'});ptr(root,'pointerdown',{pt:'pen'});expect(root.dataset.pointer).toBe('fine');
    const mm=vi.fn((q:string)=>({matches:q==='(pointer:coarse)',addEventListener:vi.fn(),removeEventListener:vi.fn()}));vi.stubGlobal('matchMedia',mm);
    const d=await mk();expect(d.root.dataset.theme).toBe('auto');expect(d.root.dataset.pointer).toBe('coarse');expect(mm).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    const lis=mm.mock.results.find((_,i)=>mm.mock.calls[i][0]==='(prefers-color-scheme: dark)')!.value;expect(lis.addEventListener).toHaveBeenCalledWith('change',expect.any(Function));d.b.destroy();expect(lis.removeEventListener).toHaveBeenCalled();
  });
  it('the toolbar holds 12 labelled controls',async()=>{
    const {$,$$,b,btn,root}=await mk({assembly:{chromSizes:H+'big.sizes'},locus:'big:1001-25000'}),tb=$('[role=toolbar]')!;
    expect([...tb.querySelectorAll('input,button')].map(x=>x.getAttribute('aria-label'))).toEqual(['Locus or feature name','Zoom presets','Zoom out','Zoom level','Zoom in','Tracks','Export','Share','Highlights','Theme: auto','Keyboard shortcuts','More: export, share, highlights, theme, shortcuts']);
    expect(tb.getAttribute('aria-label')).toBe('Genome browser');const chip=$('.ak-field .ak-chip')!;expect(chip.textContent).toBe('24 kb');
    b.setLocus('big:1001-1080');expect(chip.textContent).toBe('80 bp');b.setLocus('big');expect(chip.textContent).toBe('5 Mb');
    for(const n of ['Tracks','Export','Share','Highlights']){expect(btn(n).getAttribute('aria-haspopup')).toBe('dialog');expect(btn(n).getAttribute('aria-expanded')).toBe('false');if(n!=='Tracks'){btn(n).click();await panelLoaded();expect(btn(n).getAttribute('aria-expanded')).toBe('true');key(root,'Escape');expect(btn(n).getAttribute('aria-expanded')).toBe('false');}}
    const more=btn('More: export, share, highlights, theme, shortcuts');more.click();await panelLoaded();
    const menu=$('[role=menu]')!;expect(menu.classList.contains('ak-pop')&&menu.classList.contains('ak-sheet')).toBe(true);expect(more.getAttribute('aria-expanded')).toBe('true');
    const items=[...menu.querySelectorAll<HTMLElement>('[role=menuitem]')];expect(items.map(x=>x.textContent)).toEqual(['Export','Share','Highlights','Theme: auto','Keyboard shortcuts']);expect([...menu.children].filter(x=>x.tagName==='BUTTON')).toHaveLength(5);
    expect(document.activeElement).toBe(items[0]);key(items[0],'ArrowDown');expect(document.activeElement).toBe(items[1]);key(items[1],'ArrowUp');key(items[0],'ArrowUp');expect(document.activeElement).toBe(items[4]);key(items[4],'ArrowDown');expect(document.activeElement).toBe(items[0]);
    expect(root.style.getPropertyValue('--ak-vh')).not.toBe('');
    items[3].click();expect(root.dataset.theme).toBe('light');expect($('[role=menu]')).toBeNull();expect(more.getAttribute('aria-expanded')).toBe('false');expect(root.style.getPropertyValue('--ak-vh')).toBe('');
    more.click();await panelLoaded();[...$$('[role=menuitem]')].find(x=>x.textContent==='Keyboard shortcuts')!.click();await panelLoaded();expect($('[role=menu]')).toBeNull();expect($('[role=dialog][aria-label="Keyboard shortcuts"]')).toBeTruthy();
  });
  it('/ focuses the locus field',async()=>{
    const {$,root,track}=await mk({tracks:[genes]}),inp=$<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
    track('Genes').focus();const e=key(track('Genes'),'/');expect(e.defaultPrevented).toBe(true);expect(document.activeElement).toBe(inp);expect([inp.selectionStart,inp.selectionEnd]).toEqual([0,inp.value.length]);
    // Single keys do nothing while a text field has focus.
    const l=made[0].b.getLocus();for(const k of ['+','-','ArrowLeft','ArrowRight','?','/'])expect(key(inp,k).defaultPrevented).toBe(false);expect(made[0].b.getLocus()).toEqual(l);expect(root.querySelector('[role=dialog]')).toBeNull();
    key(inp,'Escape');expect(document.activeElement).toBe(inp);
  });
  it('? opens the shortcuts sheet',async()=>{
    const {$,root,btn}=await mk();key(root,'?');await panelLoaded();
    const d=$('[role=dialog][aria-label="Keyboard shortcuts"]')!;expect(d.getAttribute('aria-modal')).toBe('true');expect(d.classList.contains('ak-modal')).toBe(true);expect(d.parentElement!.className).toContain('gb:bg-scrim');
    expect([...d.querySelectorAll('[role=heading]')].map(x=>x.textContent)).toEqual(['Keyboard shortcuts','Move','Tracks','Panels']);expect([...d.querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(expect.arrayContaining(['/','?','Esc','+','-','[',']','Enter','Tab','Alt']));
    const close=d.querySelector<HTMLElement>('button[aria-label="Close shortcuts"]')!;expect(document.activeElement).toBe(close);
    // Focus stays inside the modal sheet, and a second ? opens no second sheet.
    expect(key(close,'Tab').defaultPrevented).toBe(true);expect(document.activeElement).toBe(close);key(close,'Tab',{shiftKey:true});expect(document.activeElement).toBe(close);
    key(root,'?');await panelLoaded();expect(root.querySelectorAll('[role=dialog]')).toHaveLength(1);
    close.click();expect($('[role=dialog]')).toBeNull();expect(btn('Keyboard shortcuts').getAttribute('aria-expanded')).toBe('false');
    btn('Keyboard shortcuts').click();await panelLoaded();expect($('[role=dialog]')).toBeTruthy();expect(btn('Keyboard shortcuts').getAttribute('aria-expanded')).toBe('true');
    $('[role=dialog]')!.parentElement!.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true}));expect($('[role=dialog]')).toBeNull();
  });
  it('Esc closes the top panel and returns focus to its opener',async()=>{
    const {$,root,btn,track}=await mk({tracks:[genes]}),keys=btn('Keyboard shortcuts');
    keys.focus();keys.click();await panelLoaded();expect(document.activeElement).not.toBe(keys);key(document.activeElement!,'Escape');expect($('[role=dialog]')).toBeNull();expect(document.activeElement).toBe(keys);
    // Opened by key, focus goes back to where it was.
    track('Genes').focus();key(track('Genes'),'?');await panelLoaded();key(document.activeElement!,'Escape');expect(document.activeElement).toBe(track('Genes'));
    const more=btn('More: export, share, highlights, theme, shortcuts');more.focus();more.click();await panelLoaded();key(document.activeElement!,'Escape');expect($('[role=menu]')).toBeNull();expect(document.activeElement).toBe(more);
    expect(key(root,'Escape').defaultPrevented).toBe(false);
    // A press outside a menu closes it.
    more.click();await panelLoaded();ptr(track('Genes'),'pointerdown');expect($('[role=menu]')).toBeNull();
  });
  it('sheets follow the visible part of the root',async()=>{
    const {root,btn}=await mk();vi.spyOn(root,'getBoundingClientRect').mockReturnValue({top:-200,bottom:800,height:1000,left:0,right:400,width:400,x:0,y:-200,toJSON:()=>({})});
    const vv=Object.assign(new EventTarget(),{offsetTop:0,height:640});vi.stubGlobal('visualViewport',vv);const into=vi.fn();btn('Keyboard shortcuts').scrollIntoView=into;
    btn('Keyboard shortcuts').click();await panelLoaded();expect(into).toHaveBeenCalledWith({block:'nearest'});
    expect(['--ak-vt','--ak-vb','--ak-vh'].map(p=>root.style.getPropertyValue(p))).toEqual(['200px','160px','640px']);
    vv.height=500;vv.dispatchEvent(new Event('resize'));await until(()=>root.style.getPropertyValue('--ak-vh')==='500px');
    key(root,'Escape');expect(root.style.getPropertyValue('--ak-vt')).toBe('');vv.height=300;window.dispatchEvent(new Event('resize'));await frame();expect(root.style.getPropertyValue('--ak-vh')).toBe('');
  });
  it('the pointer line follows pointermove',async()=>{
    const {$,$$,root}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),body=$('.ak-body')!;
    ptr(body,'pointermove',{x:348,y:30});const c=$('.ak-cursor')!,tip=$('.ak-tip')!;
    expect(c.style.getPropertyValue('--ak-at')).toBe('0.4');expect(tip.style.getPropertyValue('--ak-at')).toBe('0.4');expect(tip.getAttribute('role')).toBe('tooltip');expect(tip.querySelector('b')!.textContent).toBe('13,481');expect($('[data-pos]')!.textContent).toBe('chr1:13,481');
    ptr(body,'pointermove',{x:0,y:30});expect($$('.ak-cursor')).toHaveLength(1);expect($('.ak-tip b')!.textContent).toBe('10,001');
    ptr(body,'pointerleave');expect($('.ak-cursor')).toBeNull();expect($('.ak-tip')).toBeNull();expect($('[data-pos]')!.textContent).toBe('');
    ptr(body,'pointermove',{x:100});expect($('.ak-cursor')).toBeTruthy();ptr(body,'pointermove',{x:-40});expect($('.ak-cursor')).toBeNull();
    ptr(body,'pointermove',{x:100});ptr(root,'pointerdown',{pt:'touch'});expect(root.dataset.pointer).toBe('coarse');expect($('.ak-cursor')).toBeNull();expect($('.ak-tip')).toBeNull();
    ptr(body,'pointermove',{x:100,pt:'touch'});expect($('.ak-cursor')).toBeNull();
  });
  it('a press and release on the overview row centers the view on the contig position and keeps the span',async()=>{
    const {b,$$}=await mk({locus:'chr1:1001-2000'}),ov=$$('.ak-ruler')[0];
    // (435-8)/(870-16)*40,000 is 20,000.
    const d=ptr(ov,'pointerdown',{x:435});expect(d.defaultPrevented).toBe(true);ptr(ov,'pointerup',{x:437});expect(b.getLocus()).toEqual({contig:'chr1',start:19501,end:20500});
    ptr(ov,'pointerdown',{x:0});ptr(ov,'pointerup',{x:0});expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:1000});
    ptr(ov,'pointerdown',{x:435,button:2});ptr(ov,'pointerup',{x:435});expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:1000});
  });
  it('a drag on the overview row zooms to the contig range under it, clamped to the contig',async()=>{
    const {b,$$}=await mk({locus:'chr1:1001-2000'}),ov=$$('.ak-ruler')[0];
    // 92/854*40,000 is 4,309.1 and 292/854*40,000 is 13,676.8.
    ptr(ov,'pointerdown',{x:100,y:5});ptr(ov,'pointermove',{x:300});const sel=ov.querySelector<HTMLElement>('[data-sel]')!;expect(sel.style.left).toBe('100px');expect(sel.style.width).toBe('200px');expect(sel.style.background).toBe('');
    ptr(ov,'pointerup',{x:300});expect(ov.querySelector('[data-sel]')).toBeNull();expect(b.getLocus()).toEqual({contig:'chr1',start:4310,end:13677});
    // A drag from past the right end: 40,000 down to the 20,000 under x 435.
    ptr(ov,'pointerdown',{x:900});ptr(ov,'pointerup',{x:435});expect(b.getLocus()).toEqual({contig:'chr1',start:20001,end:40000});
    ptr(ov,'pointerdown',{x:100});ptr(ov,'pointercancel');ptr(ov,'pointerup',{x:300});expect(b.getLocus()).toEqual({contig:'chr1',start:20001,end:40000});
  });
  it('the pointer over the overview row gives the contig position in the footer, with no pointer line',async()=>{
    const {$,$$,root}=await mk({tracks:[genes],locus:'chr1:1001-2000'}),ov=$$('.ak-ruler')[0],pos=()=>$('[data-pos]')!.textContent;
    ptr(ov,'pointermove',{x:435});expect(pos()).toBe('chr1:20,001');expect($('.ak-cursor')).toBeNull();expect($('.ak-tip')).toBeNull();
    ptr(ov,'pointermove',{x:0});expect(pos()).toBe('chr1:1');ptr(ov,'pointermove',{x:870});expect(pos()).toBe('chr1:40,000');
    ptr($$('.ak-ruler')[1],'pointermove',{x:435});expect(pos()).toBe('chr1:1,501');expect($('.ak-cursor')).toBeTruthy();
    ptr(ov,'pointermove',{x:435});expect(pos()).toBe('chr1:20,001');expect($('.ak-cursor')).toBeNull();
    ptr(ov,'pointerleave');expect(pos()).toBe('');
    ptr(ov,'pointermove',{x:435,pt:'touch'});expect(pos()).toBe('');ptr(root,'pointerdown',{pt:'touch'});ptr(ov,'pointermove',{x:435});expect(pos()).toBe('');
  });
  it('the contig cell has 2 lines without cytobands',async()=>{
    const {$}=await mk({locus:'chr1:1001-2000'});expect([...$('[data-contig]')!.children].map(c=>c.textContent)).toEqual(['chr1','40,000 bp']);
  });
  it('the center line is one base wide at 7 px per base or more',async()=>{
    W=1208;const {$,b}=await mk({tracks:[{...bam,sortBy:'base'}],locus:'chr1:1001-1080'}),c=$('.ak-center')!;
    expect(c.hasAttribute('data-col')).toBe(true);expect(c.style.getPropertyValue('--ak-cols')).toBe('80');expect(c.style.getPropertyValue('--ak-at')).toBe('0.5');
    expect($('.ak-tag')!.textContent).toBe('1,041, sorted by base');
    b.setLocus('chr1:1001-1200');expect(c.hasAttribute('data-col')).toBe(false);expect(c.style.getPropertyValue('--ak-cols')).toBe('');expect(c.style.getPropertyValue('--ak-at')).toBe('');expect($('.ak-tag')!.textContent).toBe('1,101, sorted by base');
    const d=await mk({tracks:[bam],locus:'chr1:1001-1200'});expect(d.$('.ak-tag')!.textContent).toBe('1,101');
  });
  it('the footer lists the fixed legend keys of each track type, in track order, then the scale',async()=>{
    const {$,$$,b,track}=await mk({tracks:[genes,bam,bw,vcf],locus:'chr1:1001-25000'});
    await until(()=>$$('.ak-legend [data-key]').length>=5&&!track('Sample A').querySelector('[role=progressbar]')&&!track('Variants').querySelector('[role=progressbar]'));
    const keys=$$('.ak-legend [data-key]').map(x=>x.dataset.key!),at=(k:string)=>keys.indexOf(k);
    expect(new Set(keys).size).toBe(keys.length);expect(at('cds')).toBeGreaterThanOrEqual(0);expect(at('cds')).toBeLessThan(at('quiet-fwd'));expect(at('quiet-fwd')).toBeLessThan(at('signal-pos'));expect(at('signal-pos')).toBeLessThan(at('snv'));
    const leg=$('.ak-legend')!;expect(leg.getAttribute('role')).toBe('group');expect(leg.getAttribute('aria-label')).toBe('Legend');
    // A group name sits inside the first item of its track.
    expect(leg.querySelector('[data-key=cds] b')!.textContent).toBe('Genes');expect(leg.querySelector('[data-key=cds]')!.textContent).toBe('GenesCDS');expect(leg.querySelector('[data-key=quiet-fwd] b')!.textContent).toBe('Sample A');expect(leg.querySelector('[data-key=quiet-rev] b')).toBeNull();
    expect(leg.querySelector('[data-key=signal-pos]')!.textContent).toBe('ATACmean signal');
    expect(leg.querySelector('[data-key=snv]')!.textContent).toBe('VariantsSNV');for(const s of $$('.ak-legend [data-key]'))expect(s.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
    expect(leg.nextElementSibling!.hasAttribute('data-pos')).toBe(true);expect($('[data-scale]')!.textContent).toBe('27.6 bp/px');expect($('[data-scale]')!.previousElementSibling!.hasAttribute('data-pos')).toBe(true);
    W=1208;b.setLocus('chr1:1001-1080');await until(()=>$('[data-scale]')!.textContent==='15.1 px/bp');
    b.removeTrack(track('Genes').dataset.id!);await until(()=>!$('.ak-legend [data-key=cds]'));
    const mx=await mk({tracks:[{...bw,summary:'max'}],locus:'chr1:1001-25000'});await until(()=>mx.$('.ak-legend [data-key=signal-pos]'));expect(mx.$('.ak-legend [data-key=signal-pos]')!.textContent).toBe('ATACmax signal');
  });
  it('a sequence track lists its bases under its own key, so the mismatch key stays with the reads',async()=>{
    const f=footer();f.legend([{name:'Sequence',keys:['seq']},{name:'Sample A',keys:['fwd','bases','insertion']}],LIGHT);
    const item=(k:string)=>f.el.querySelector(`[data-key=${k}]`)!;
    expect(item('seq').textContent).toBe('Sequencebases');expect(item('fwd').textContent).toBe('Sample Aforward');expect(item('bases').textContent).toBe('mismatch by base');expect(item('bases').querySelector('b')).toBeNull();
    const {$}=await mk({locus:'chr1:1001-1200'});await until(()=>$('.ak-legend [data-key=seq]'));expect($('.ak-legend [data-key=seq]')!.textContent).toBe('Sequencebases');expect($('.ak-legend [data-key=bases]')).toBeNull();
  });
  it('destroy removes the root, the listeners and the worker',async()=>{
    const off=vi.spyOn(window,'removeEventListener'),kill=vi.spyOn(BrowserWorker.prototype,'destroy'),{b,el,root}=await mk({tracks:[genes]});
    const seen:Locus[]=[];b.on('locus',l=>seen.push(l));key(root,'?');await panelLoaded();b.destroy();expect(el.children).toHaveLength(0);expect(kill).toHaveBeenCalled();expect(off).toHaveBeenCalled();
    b.destroy();b.setLocus('chr1:1-10');await frame();expect(seen).toEqual([]);
  });
  it('the state types and events exist',()=>{
    const s:TrackState={id:'a',visible:true,height:1},ev:keyof BrowserEvents='state';expect([s.id,ev]).toEqual(['a','state']);
  });
});

describe('dom',()=>{
  it('h builds elements with text children and custom properties',()=>{
    const e=h('div','a b',{'data-x':1,hidden:true,title:undefined,'aria-hidden':false,'--h':'5px'},'<b>',h('span',''));
    expect(e.className).toBe('a b');expect(e.getAttribute('data-x')).toBe('1');expect(e.getAttribute('hidden')).toBe('');expect(e.hasAttribute('title')).toBe(false);expect(e.hasAttribute('aria-hidden')).toBe(false);
    expect(e.style.getPropertyValue('--h')).toBe('5px');expect(e.firstChild!.nodeType).toBe(3);expect(e.textContent).toBe('<b>');expect(e.children).toHaveLength(1);expect(e.children[0].hasAttribute('class')).toBe(false);
  });
  it('icons are inline SVG hidden from assistive technology',()=>{
    for(const n of ['search','minus','plus','layers','export','link','theme','keys','more','grip','x','check','copy','alert','file','retry','target'] as const){
      const s=icon(n);expect(s.getAttribute('aria-hidden')).toBe('true');expect(s.getAttribute('viewBox')).toBe('0 0 16 16');expect(s.getAttribute('stroke')).toBe('currentColor');expect(s.getAttribute('stroke-width')).toBe('1.5');expect(s.children.length).toBeGreaterThan(0);
    }
    expect(icon('copy',12).getAttribute('width')).toBe('12');expect(icon('more').querySelectorAll('circle[fill=currentColor]')).toHaveLength(3);expect(icon('search').querySelector('circle')!.hasAttribute('fill')).toBe(false);expect(icon('keys').querySelector('rect')!.getAttribute('rx')).toBe('1.5');expect(icon('theme').querySelector('path')!.getAttribute('fill')).toBe('currentColor');
  });
});

describe('css',()=>{
  const names=readdirSync('src/browser').filter(f=>f.endsWith('.ts')),src=names.map(f=>readFileSync('src/browser/'+f,'utf8'));
  it('no class is assembled',()=>{
    let n=0;
    src.forEach((s,i)=>{
      // Every gb: token ends at a space or at the quote that closes its literal, and its literal holds no interpolation and is not joined to another string.
      for(const m of s.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*gb:(?:(?!\1)[^\\\n]|\\.)*)\1/g)){
        n++;expect(m[2],names[i]).not.toMatch(/\$\{/);expect(m[2],names[i]).not.toMatch(/gb:(\s|$)/);
        const after=s.slice(m.index+m[0].length).trimStart(),before=s.slice(0,m.index).trimEnd();expect(after[0],`${names[i]}: ${m[0]}`).not.toBe('+');expect(before[before.length-1],`${names[i]}: ${m[0]}`).not.toBe('+');
      }
      expect(s.replace(/(['"`])(?:(?!\1)[^\\\n]|\\.)*\1/g,''),names[i]).not.toContain('gb:');
    });
    expect(n).toBeGreaterThan(40);
    for(const d of ['draw','data'])for(const f of readdirSync('src/browser/'+d))expect(readFileSync(`src/browser/${d}/${f}`,'utf8'),f).not.toContain('gb:');
  });
  it('the compiled CSS holds every class used, stays inside the root and under the budget',()=>{
    const out=join(mkdtempSync(join(tmpdir(),'gbcss-')),'out.css');execFileSync('npx',['--no-install','@tailwindcss/cli','-i','src/browser/style.css','-o',out,'--minify'],{stdio:'ignore'});
    const css=readFileSync(out,'utf8').replace(/^\/\*![^*]*\*\/\n?/,''),used=new Set<string>();
    for(const s of src)for(const m of s.matchAll(/gb:[^\s'"`]+/g))used.add(m[0]);
    const esc=(c:string)=>'.'+c.replace(/[^\w-]/g,x=>'\\'+x);
    for(const c of used)expect(css.includes(esc(c)),c).toBe(true);
    for(const bad of ['@property','@layer',':root','--tw-','color-mix','&'])expect(css.includes(bad),bad).toBe(false);
    for(const m of src.join('\n').matchAll(/['" ]ak-([a-z]+)['" ]/g))expect(css.includes('.ak-'+m[1]),m[0]).toBe(true);
    // The 3-line contig cell: no gap, and the 2 muted lines at the xs size plus 1 px.
    expect(css).toContain('.ak-browser [data-contig][data-band]{gap:0}');expect(css).toContain('.ak-browser [data-contig][data-band]>:not(:first-child){line-height:calc(var(--ak-text-xs) + 1px)}');
    // The active region header cell: a 2 px line of the accent color along its top.
    expect(css).toMatch(/\.ak-browser \[data-regions\]>div\[aria-current=true\]:before\{[^}]*var\(--ak-accent\)[^}]*height:2px[^}]*inset:0 0 auto/);
    expect(execFileSync('gzip',['-c',out]).length).toBeLessThanOrEqual(14336);
  },60000);
});
