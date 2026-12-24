// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser,type Locus} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {drawTrack} from '../src/browser/painter';
import {signalRange} from '../src/browser/draw/signal';
import type {AlignmentData,SignalData} from '../src/browser/data/types';
import {drawRuler} from '../src/browser/draw/ruler';
import type {Cyto} from '../src/browser/cytobands';
import type {Cell,Pane} from '../src/browser/pane';
import type {TrackConfig} from '../src/browser/types';
import {fromLocus,pan,zoom} from '../src/browser/nav';
import {formatLocus,MAXTEXT} from '../src/browser/locus';
import {cols,PANES_MAX} from '../src/browser/pane';
import {writeNames,type NameRec} from '../src/browser-cli/names-write';
vi.mock('../src/browser/draw/ruler',async orig=>{const m=await orig<typeof import('../src/browser/draw/ruler')>();return {...m,drawRuler:vi.fn(m.drawRuler)};});
vi.mock('../src/browser/painter',async orig=>{const m=await orig<typeof import('../src/browser/painter')>();return {...m,drawTrack:vi.fn(m.drawTrack)};});
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',H='https://h.test/';
type Call=[string,unknown[]];
let made:{b:GenomeBrowser;el:HTMLElement}[]=[],W=870,logs=new Map<HTMLCanvasElement,Call[]>(),resize:(()=>void)[]=[];
/** A 2D context that records every call; `log(canvas)` gives the calls of the last frame. */
const ctx=(l:Call[])=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):(...a:unknown[])=>{l.push([k,a]);},set:(t,k:string,v)=>{t[k]=v;return true;}});
const log=(cv:HTMLCanvasElement):Call[]=>{const l=logs.get(cv)??[];return l.slice(l.map(x=>x[0]).lastIndexOf('setTransform'));};
const moves=(cv:HTMLCanvasElement)=>log(cv).filter(x=>x[0]==='translate').map(x=>x[1][0]),clips=(cv:HTMLCanvasElement)=>log(cv).filter(x=>x[0]==='rect').map(x=>x[1][2]);
beforeEach(()=>{
  W=870;logs=new Map();resize=[];vi.mocked(drawRuler).mockClear();vi.mocked(drawTrack).mockClear();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    let b:Uint8Array;try{b=new Uint8Array(readFileSync(dir+String(url).replace(H,'')));}catch{return new Response('',{status:404});}
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.stubGlobal('ResizeObserver',class{constructor(f:()=>void){resize.push(f);}observe(){}disconnect(){}});
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){let l=logs.get(this);if(!l)logs.set(this,l=[]);return ctx(l) as never;});
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:4000,interval:5});
interface TV{id:string;name:string;cells:Cell[];loading:boolean;el:HTMLElement;setTruncated(n?:number,z?:()=>void,i?:number,box?:{left:number;width:number}):void}
interface In{panes:Pane[];active:number;tracks:TV[];asm:{cyto:Map<string,Cyto>};head:HTMLCanvasElement;openLoci(list:(string|Locus)[],wide?:boolean):void;toggle(tv:TV,on:boolean):void;setOptions(tv:TV,p:Partial<TrackConfig>):void}
const genes={url:H+'genes.gff3.gz',name:'Genes'},bam={url:H+'reads.bam',name:'Sample A'},SIZES={assembly:{chromSizes:H+'chrom.sizes'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SIZES,...config});made.push({b,el});
  const x=b as unknown as In,root=el.querySelector<HTMLElement>('.ak-browser')!,$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const tv=(n:string)=>x.tracks.find(t=>t.name===n)!,cv=(n:string)=>tv(n).el.querySelector('canvas')!;
  return {b,x,root,$$,tv,cv,landed:(n:string)=>until(()=>tv(n).cells.every(c=>c.held)&&!tv(n).loading)};
}
/** Holds every fetch until its `go` runs. It passes the region key on, which the helpers of the 1-region tests drop. */
const holdFetch=()=>{const real=BrowserWorker.prototype.fetch,held:{job:Parameters<typeof real>[0];key?:object;go:()=>void}[]=[];vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p,k){return new Promise((ok,no)=>{held.push({job:j,key:k,go:()=>real.call(this,j,p,k).then(ok,no)});});});return held;};
const sizes=(t:string)=>{const f=globalThis.fetch;vi.stubGlobal('fetch',(u:string,i?:RequestInit)=>String(u)===H+'long.sizes'?Promise.resolve(new Response(t)):f(u,i));};
const A='chr1:1-800',B='chr2:1-500',L1={contig:'chr1',start:1,end:800},L2={contig:'chr2',start:1,end:500};

describe('setLoci and getLoci',()=>{
  it('opens the regions in order, with one loci event and one locus event',async()=>{
    const {b,x}=await mk(),loci:Locus[][]=[],locus:Locus[]=[];b.on('loci',l=>loci.push(l));b.on('locus',l=>locus.push(l));
    expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:40000}]);
    b.setLoci([A,B]);
    expect(b.getLoci()).toEqual([L1,L2]);expect(loci).toEqual([[L1,L2]]);expect(locus).toEqual([L1]);expect(b.getLocus()).toEqual(L1);expect(x.panes).toHaveLength(2);
    // A change of the second region alone is no `locus` event.
    b.setLoci([A,{contig:'chr2',start:900,end:501}]);
    expect(b.getLoci()).toEqual([L1,{contig:'chr2',start:501,end:900}]);expect(loci).toHaveLength(2);expect(locus).toHaveLength(1);expect(b.getLocus()).toEqual(L1);
    // The same list again changes nothing.
    b.setLoci([A,'chr2:501-900']);expect(loci).toHaveLength(2);
    // The first region keeps its pane; a shorter list drops the last ones.
    const p0=x.panes[0];b.setLoci(['chr2:1-100']);expect(x.panes).toEqual([p0]);expect(loci).toHaveLength(3);expect(locus).toEqual([L1,{contig:'chr2',start:1,end:100}]);
    b.setLocus('chr1:5-900');expect(loci[3]).toEqual([{contig:'chr1',start:5,end:900}]);expect(locus).toHaveLength(3);
  });
  it('refuses a 9th region and a token it cannot place, and changes nothing',async()=>{
    const {b,x,landed}=await mk({tracks:[genes],locus:'chr1:1-4,000'}),seen:unknown[]=[];await landed('Genes');b.on('loci',l=>seen.push(l));b.on('locus',l=>seen.push(l));
    const nine=Array.from({length:PANES_MAX+1},(_,i)=>`chr1:${i+1}-${i+100}`);
    expect(()=>b.setLoci(nine)).toThrow(new Error(`At most ${PANES_MAX} regions; remove 1.`));
    expect(()=>b.setLoci([...nine,'zz','zz','zz'])).toThrow(new Error(`At most ${PANES_MAX} regions; remove 4.`));
    expect(()=>b.setLoci([A,'zz'])).toThrow(new Error('zz is not a contig or a name; 1 of 2 regions found.'));
    expect(()=>b.setLoci([A,{contig:'nope',start:1,end:2},B,'zz'])).toThrow(new Error('nope is not a contig or a name; 2 of 4 regions found.'));
    expect(()=>b.setLoci(['zz'])).toThrow(new Error('No contig or feature named zz'));
    expect(()=>b.setLoci(['zz',{contig:'yy',start:1,end:2}])).toThrow(new Error('No contig or feature named zz yy'));
    expect(seen).toEqual([]);expect(x.panes).toHaveLength(1);expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:4000}]);
    // A name a shown track holds resolves as in `setLocus`.
    b.setLoci(['gene1_0',B]);expect(b.getLoci()).toEqual([{contig:'chr1',start:500,end:3414},L2]);
    b.setLoci(nine.slice(0,PANES_MAX));expect(x.panes).toHaveLength(PANES_MAX);for(const t of x.tracks)expect(t.cells).toHaveLength(8);
  });
});

describe('fetches per column',()=>{
  it('runs one fetch per column with the pane as key, and shares the alignment budget',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{b,x,landed,tv}=await mk({assembly:{sequence:H+'ref.2bit'},tracks:[genes,bam],locus:'chr1:101-900'});
    await landed('Genes');await landed('Sample A');await landed('Sequence');
    // With 1 region no job has a `share` key, and the key is the one pane.
    expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(3);for(const c of fetch.mock.calls){expect('share' in c[0]).toBe(false);expect(c[2]).toBe(x.panes[0]);}
    fetch.mockClear();b.setLoci(['chr1:10,001-10,800','chr2:5,001-5,500']);await until(()=>x.tracks.every(t=>t.cells.every(c=>c.held?.contig===(c===t.cells[0]?'chr1':'chr2'))&&!t.loading));
    for(const t of x.tracks){const mine=fetch.mock.calls.filter(c=>c[0].track===t.id);expect(mine.map(c=>c[2])).toEqual(x.panes);expect(mine.map(c=>c[0].contig)).toEqual(['chr1','chr2']);expect(mine.map(c=>'share' in c[0]?c[0].share:0)).toEqual(t===tv('Sample A')?[2,2]:[0,0]);}
    expect(fetch.mock.calls[0][0].bpPerPx).toBeCloseTo(800/431);
    // A move of the second region fetches only its column.
    fetch.mockClear();b.setLoci(['chr1:10,001-10,800','chr2:9,001-9,500']);await until(()=>x.tracks.every(t=>t.cells[1].held!.start>=8000&&!t.loading));
    expect(fetch.mock.calls).toHaveLength(3);for(const c of fetch.mock.calls)expect(c[2]).toBe(x.panes[1]);
  });
  it('fetches the reads a region holds again when the number of regions changes, under the new share',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{b,x,tv}=await mk({tracks:[bam],locus:'chr1:101-900'}),t=tv('Sample A'),done=()=>until(()=>t.cells.every(c=>c.held)&&!t.loading);await done();
    fetch.mockClear();b.setLoci(['chr1:101-900',B]);await done();
    expect(fetch.mock.calls.map(c=>[c[2],c[0].share])).toEqual([[x.panes[0],2],[x.panes[1],2]]);
    fetch.mockClear();b.setLoci(['chr1:101-900']);await done();
    expect(fetch.mock.calls.map(c=>[c[2],'share' in c[0]])).toEqual([[x.panes[0],false]]);
  });
  it('shows the truncation line of a column in that column',async()=>{
    const real=BrowserWorker.prototype.fetch;let cut:object|undefined;
    vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p,k){return real.call(this,j,p,k).then(d=>k===cut?{...d,truncated:true}:d);});
    const {b,x,tv,landed}=await mk({tracks:[genes],locus:'chr1:1-4,000'}),t=tv('Genes');await landed('Genes');
    b.setLoci(['chr1:1-4,000','chr1:20,001-24,000']);cut=x.panes[1];await landed('Genes');await frame();
    const notes=[...t.el.querySelectorAll<HTMLElement>('.ak-body > div')].filter(n=>n.textContent!.includes('truncated'));
    expect(notes).toHaveLength(1);expect(notes[0].style.right).toBe('calc(100% - 866px)');expect(notes[0].style.maxWidth).toBe('423px');
    // Its button zooms the column the line is for.
    notes[0].querySelector('button')!.click();expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:4000},{contig:'chr1',start:21001,end:23000}]);
  });
  it('zooming one column past the reads window cancels its fetch alone',async()=>{
    const {b,x,tv}=await mk({tracks:[bam],locus:'chr1:1-800'}),t=tv('Sample A');await until(()=>t.cells[0].held&&!t.loading);
    const held=holdFetch(),cancel=vi.spyOn(BrowserWorker.prototype,'cancel');
    b.setLoci(['chr1:10,001-10,800','chr1:20,001-20,800']);await until(()=>held.length===2);expect(held.map(h=>h.key)).toEqual(x.panes);expect(t.cells.map(c=>c.loading)).toEqual([true,true]);
    b.setLoci(['chr1:1-40,000','chr1:20,001-20,800']);await frame();
    expect(cancel.mock.calls).toEqual([[t.id,x.panes[0]]]);expect(t.cells.map(c=>c.loading)).toEqual([false,true]);expect(t.el.querySelector('.ak-msg')!.textContent).toContain('Zoom in to see reads');
    held[1].go();await until(()=>t.cells[1].data&&!t.loading);expect(t.cells[1].held).toMatchObject({contig:'chr1'});expect(t.cells[1].last).toBe(t.cells[1].data);
    // The message clips at its column and its title ends in an ellipsis; with 1 region it is the node of 0.7.0.
    const m=()=>t.el.querySelector<HTMLElement>('.ak-msg')!;expect(m().style.overflow).toBe('hidden');expect(m().firstElementChild!.className).toBe('gb:text-ink gb:truncate');
    b.setLoci(['chr1:1-40,000']);await frame();expect(m().getAttribute('style')).toBeNull();expect(m().firstElementChild!.className).toBe('gb:text-ink gb:whitespace-nowrap');
  });
  it('a track hidden during 2 fetches and shown again fetches both columns',async()=>{
    const held=holdFetch(),{b,x,tv}=await mk({tracks:[genes],locus:A}),t=tv('Genes');
    b.setLoci([A,B]);await until(()=>held.filter(h=>h.job.contig==='chr2').length===1);const n=held.length;expect(t.cells.map(c=>c.loading)).toEqual([true,true]);
    x.toggle(t,false);expect(t.cells.map(c=>c.loading)).toEqual([false,false]);x.toggle(t,true);await until(()=>held.length===n+2);
    expect(held.slice(n).map(h=>h.key)).toEqual(x.panes);held.at(-1)!.go();held.at(-2)!.go();await until(()=>t.cells.every(c=>c.data)&&!t.loading);
  });
  it('a mode change fetches both columns again, and a track added at 2 regions draws in both',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{b,x,tv,landed,cv}=await mk({tracks:[genes],locus:A});b.setLoci([A,B]);await landed('Genes');
    fetch.mockClear();x.setOptions(tv('Genes'),{mode:'density'});await until(()=>tv('Genes').cells.every(c=>c.held?.density)&&!tv('Genes').loading);
    expect(fetch.mock.calls.map(c=>c[2])).toEqual(x.panes);
    await b.addTrack(bam);const t=tv('Sample A');expect(t.cells).toHaveLength(2);await until(()=>t.cells.every(c=>c.last?.type==='alignment'));
    expect(t.cells.map(c=>c.held!.contig)).toEqual(['chr1','chr2']);expect(moves(cv('Sample A'))).toEqual([0,439]);
  });
});

describe('drawing per column',()=>{
  it('draws each column on one canvas, translated and clipped, with hits in column coordinates',async()=>{
    const {b,tv,cv,landed}=await mk({tracks:[genes]});b.setLoci(['chr1:1-4,000','chr1:20,001-24,000']);await landed('Genes');await frame();
    const c=cv('Genes'),t=tv('Genes');expect(c.style.width).toBe('870px');expect(moves(c)).toEqual([0,439]);expect(clips(c)).toEqual([431,431]);
    for(const k of t.cells){expect(k.hits.length).toBeGreaterThan(0);expect(k.last).toBe(k.data);for(const q of k.hits)expect(q.x).toBeLessThan(431);}
    // GENE1_4 starts at the left edge of the second column.
    expect(Math.min(...t.cells[1].hits.map(q=>q.x))).toBeLessThan(5);
    // With 1 region the canvas keeps its width and draws at 0.
    b.setLoci(['chr1:1-4,000']);await frame();expect(t.cells).toHaveLength(1);expect(moves(c)).toEqual([0]);expect(clips(c)).toEqual([870]);
  });
  it('shows a message in the column it is for',async()=>{
    const {b,tv,landed}=await mk({tracks:[genes]}),t=tv('Genes'),msgs=()=>[...t.el.querySelectorAll<HTMLElement>('.ak-msg')].sort((a,b)=>parseFloat(a.style.left)-parseFloat(b.style.left));
    b.setLoci(['chr1:1-4,000','chr2:210-480']);await landed('Genes');await frame();
    expect(msgs()).toHaveLength(1);expect(msgs()[0].textContent).toBe('No features in chr2:210-480');expect(msgs()[0].style.left).toBe('439px');expect(msgs()[0].style.width).toBe('431px');expect(msgs()[0].style.overflow).toBe('hidden');
    b.setLoci(['chr1:38,001-39,000','chr2:210-480']);await landed('Genes');await until(()=>msgs().length===2);
    // The first column's node is the node of 0.7.0, in its column.
    expect(msgs()[0].className).toBe('ak-msg gb:text-muted');expect(msgs()[0].innerHTML).toBe('<span class="gb:bg-bg">No features in chr1:38,001-39,000</span>');expect(msgs()[0].style.left).toBe('0px');expect(msgs()[0].style.width).toBe('431px');
    expect(msgs()[1].textContent).toBe('No features in chr2:210-480');
    // With 1 region the node takes no box.
    b.setLoci(['chr2:210-480']);await landed('Genes');await until(()=>msgs().length===1&&msgs()[0].textContent==='No features in chr2:210-480');expect(msgs()[0].getAttribute('style')).toBeNull();
  });
  it('shows the truncation line per column and the largest hidden row count',async()=>{
    const {b,tv,landed}=await mk({tracks:[{...bam,height:40}]}),t=tv('Sample A'),notes=()=>[...t.el.querySelectorAll<HTMLElement>('.ak-body > div')].filter(x=>x.textContent!.includes('truncated'));
    b.setLoci(['chr1:38,001-38,100','chr1:10,001-10,800']);await landed('Sample A');await frame();
    const hid=t.cells.map(c=>c.hidden);expect(hid[1]).toBeGreaterThan(hid[0]);expect(t.el.querySelector('[data-hidden]')!.textContent).toContain(`+${hid[1].toLocaleString('en-US')} rows hidden`);
    t.setTruncated(5,()=>{},1,{left:439,width:431});t.setTruncated(7,()=>{},0,{left:0,width:431});
    expect(notes()).toHaveLength(2);const n1=notes().find(x=>x.textContent!.includes('5 records'))!,n0=notes().find(x=>x.textContent!.includes('7 records'))!;
    expect(n1.style.right).toBe('calc(100% - 866px)');expect(n1.style.maxWidth).toBe('423px');expect(n0.style.right).toBe('calc(100% - 427px)');
    t.setTruncated(undefined,undefined,0);expect(notes()).toEqual([n1]);
    // The 1-region note takes no box.
    t.setTruncated(undefined,undefined,1);t.setTruncated(3,()=>{});expect(notes()[0].getAttribute('style')).toBeNull();
  });
  it('gives each column its center line, its tag and its ruler with its highlights and bands',async()=>{
    const {b,x,$$}=await mk({assembly:{chromSizes:H+'chrom.sizes',cytobands:H+'cytoBand.txt'}});await until(()=>x.asm.cyto.size===2);
    expect($$('.ak-center')).toHaveLength(1);expect($$('.ak-tag')[0].getAttribute('style')).toBeNull();
    b.setHighlights(['chr1:100-200','chr2:50-60']);b.setLoci([A,B]);await frame();
    const cs=$$('.ak-center'),tags=$$('.ak-ruler .ak-tag');expect(cs).toHaveLength(2);expect(tags.map(t=>t.textContent)).toEqual(['401','251']);
    expect(tags.map(t=>t.style.getPropertyValue('--ak-at'))).toEqual(['215.5px','654.5px']);
    expect(cs.map(c=>c.style.getPropertyValue('--ak-at'))).toEqual([String(+(215.5/870).toFixed(6)),String(+(654.5/870).toFixed(6))]);
    const calls=vi.mocked(drawRuler).mock.calls.slice(-2);
    expect(calls.map(c=>c[1])).toEqual([{contig:'chr1',start:0,end:800,width:431},{contig:'chr2',start:0,end:500,width:431}]);
    expect(calls.map(c=>c[4]!.cyto)).toEqual([x.asm.cyto.get('chr1'),x.asm.cyto.get('chr2')]);expect(calls[0][4]!.cyto).not.toBe(calls[1][4]!.cyto);
    expect(calls.map(c=>c[4]!.highlights)).toEqual([[{start:99,end:200}],[{start:49,end:60}]]);expect(calls.map(c=>[c[4]!.contigLength,c[4]!.tag])).toEqual([[40000,'401'],[12000,'251']]);
    expect(x.head.style.width).toBe('870px');expect(moves(x.head)).toEqual([0,439]);expect(clips(x.head).filter(w=>w===431)).toHaveLength(2);
    // One base per 7 px or more: the center line is a column of the region's own width.
    b.setLoci(['chr1:101-140',B]);expect(cs[0].hasAttribute('data-col')).toBe(true);expect(cs[0].style.getPropertyValue('--ak-cols')).toBe(String(+(40*870/431).toFixed(3)));expect(cs[1].hasAttribute('data-col')).toBe(false);
    // Back at 1 region the second line and tag go, and the first take the 0.7.0 place.
    b.setLoci([A]);expect($$('.ak-center')).toEqual([cs[0]]);expect($$('.ak-tag')).toEqual([tags[0]]);expect(tags[0].getAttribute('style')).toBeNull();expect(cs[0].style.getPropertyValue('--ak-at')).toBe('');
  });
  it('keeps both regions at a resize to 200 px and draws them at the new widths',async()=>{
    const {b,x,cv,$$,landed}=await mk({tracks:[genes]});b.setLoci(['chr1:1-4,000','chr1:20,001-24,000']);await landed('Genes');await frame();
    W=200;for(const f of resize)f();await frame();
    expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:4000},{contig:'chr1',start:20001,end:24000}]);expect(x.panes).toHaveLength(2);
    expect(cv('Genes').style.width).toBe('200px');expect(moves(cv('Genes'))).toEqual([0,104]);expect(clips(cv('Genes'))).toEqual([96,96]);expect(moves(x.head)).toEqual([0,104]);
    expect($$('.ak-ruler .ak-tag').map(t=>t.style.getPropertyValue('--ak-at'))).toEqual(['48px','152px']);
    // A view closer than 20 px per base at the old width is refitted.
    W=870;for(const f of resize)f();b.setLoci(['chr1:101-110','chr1:20,001-24,000']);const s0=x.panes[0].view.end-x.panes[0].view.start;expect(s0).toBeCloseTo(431/20);
    W=2000;for(const f of resize)f();expect(x.panes[0].view.end-x.panes[0].view.start).toBeCloseTo(996/20);expect(x.panes).toHaveLength(2);
  });
});

describe('region header row',()=>{
  type Q=(s:string)=>HTMLElement[];
  const row=($$:Q)=>$$('[data-regions]')[0],cells=($$:Q)=>[...row($$).children] as HTMLElement[],shut=($$:Q,i:number)=>cells($$)[i].querySelector<HTMLElement>('.ak-btn')!;
  const spans=(e:HTMLElement)=>[...e.querySelectorAll('span')].map(s=>s.textContent),labels=($$:Q)=>cells($$).map(e=>e.querySelector('.ak-btn')!.getAttribute('aria-label'));
  const shifts=(cv:HTMLCanvasElement)=>log(cv).filter(c=>c[0]==='translate').map(c=>c[1]);
  const C3='chr1:1,001-2,000',L3={contig:'chr1',start:1001,end:2000};
  it('has no header row at 1 region: the head is 44 px tall and the 24 px row is the second ruler',async()=>{
    const {x,$$}=await mk();await frame();
    expect($$('[data-regions]')).toEqual([]);expect(x.head.style.height).toBe('44px');expect(shifts(x.head)).toEqual([[0,0]]);
    const r=$$('.ak-ruler');expect(r).toHaveLength(2);expect(r[1].className).toContain('gb:h-[24px]');
  });
  it('shows a 20 px row above the overview with the locus or the name and a close button per column',async()=>{
    const {b,x,$$,landed}=await mk({tracks:[genes],locus:'chr1:1-4,000'});await landed('Genes');
    b.setLoci(['chr1:1-1,000','gene1_0']);await frame();
    const r=row($$),c=cells($$);expect(r.nextElementSibling).toBe($$('.ak-ruler')[0]);expect(r.classList.contains('ak-ruler')).toBe(false);expect($$('.ak-ruler')).toHaveLength(2);
    expect(c).toHaveLength(2);expect(c.map(e=>[e.style.left,e.style.width])).toEqual([['0px','431px'],['439px','431px']]);expect(c).toEqual(x.panes.map(p=>p.head));
    expect(c[0].textContent).toBe('chr1:1-1,000');expect(spans(c[1])).toEqual(['gene1_0','chr1:500-3,414']);
    expect(labels($$)).toEqual(['Close region 1','Close region 2']);for(const e of c)expect(e.querySelectorAll('button')).toHaveLength(2);
    expect(x.head.style.height).toBe('64px');expect(shifts(x.head)).toEqual([[0,20],[439,20]]);
    // The header follows the view.
    b.setLoci(['chr1:101-900','gene1_0']);expect(c[0].textContent).toBe('chr1:101-900');
    // Under 160 px the name gives way to the locus.
    W=300;for(const f of resize)f();expect(c[1].style.width).toBe('146px');expect(spans(c[1])).toEqual(['chr1:500-3,414','']);
    // A list that keeps the views keeps the name; one that moves the region drops it.
    W=870;for(const f of resize)f();expect(spans(c[1])).toEqual(['gene1_0','chr1:500-3,414']);b.setLoci(['chr1:101-900','chr1:500-3,414']);expect(spans(c[1])).toEqual(['gene1_0','chr1:500-3,414']);b.setLoci(['chr1:101-900','chr1:600-3,414']);expect(spans(c[1])).toEqual(['chr1:600-3,414','']);
  });
  it('close on region 1 leaves the others alone, numbers them again and removes the row at 1 region',async()=>{
    const {b,x,root,$$}=await mk(),loci:Locus[][]=[],locus:Locus[]=[];b.setLoci([A,B,C3]);await frame();
    const [,p1,p2]=x.panes;b.on('loci',l=>loci.push(l));b.on('locus',l=>locus.push(l));
    const x0=shut($$,0);x0.focus();x0.click();
    expect(x.panes).toEqual([p1,p2]);expect(b.getLoci()).toEqual([L2,L3]);expect(loci).toEqual([[L2,L3]]);expect(locus).toEqual([L2]);
    expect(labels($$)).toEqual(['Close region 1','Close region 2']);expect(cells($$).map(e=>e.style.left)).toEqual(['0px','439px']);
    expect(document.activeElement).toBe(root);expect($$('.ak-center')).toHaveLength(2);
    // Closing the last of 2 is no `locus` event.
    shut($$,1).click();await frame();
    expect(x.panes).toEqual([p1]);expect($$('[data-regions]')).toEqual([]);expect(loci).toHaveLength(2);expect(locus).toHaveLength(1);expect(x.head.style.height).toBe('44px');expect($$('.ak-ruler')).toHaveLength(2);
  });
  it('keeps the active region on its pane when a region left of it closes',async()=>{
    const {b,x,$$}=await mk();b.setLoci([A,B,C3]);const p2=x.panes[2];x.active=2;
    shut($$,0).click();expect(x.panes[x.active]).toBe(p2);
  });
  it('drops the result of a fetch that lands after its region closed',async()=>{
    const held=holdFetch(),{b,x,$$,tv}=await mk({tracks:[genes],locus:'chr1:1-4,000'});await until(()=>held.length);
    b.setLoci(['chr1:1-4,000','chr1:20,001-24,000']);await until(()=>held.some(q=>q.key===x.panes[1]));
    const p0=x.panes[0],c0=tv('Genes').cells[0],c1=tv('Genes').cells[1];
    shut($$,0).click();await frame();await frame();
    expect(tv('Genes').cells).toEqual([c1]);vi.mocked(drawRuler).mockClear();
    for(const q of held)if(q.key===p0)q.go();
    await new Promise(r=>setTimeout(r,60));await frame();
    expect(c0.data).toBeUndefined();expect(c0.held).toBeUndefined();expect(c1.data).toBeUndefined();expect(drawRuler).not.toHaveBeenCalled();
    // The fetch of the region that stays still lands.
    for(const q of held)if(q.key===x.panes[0])q.go();await until(()=>c1.held);expect(c1.held).toMatchObject({contig:'chr1'});
  });
  it('a press on the locus text of region 2 makes it the only region',async()=>{
    const {b,x,$$}=await mk(),loci:Locus[][]=[],locus:Locus[]=[];b.setLoci([A,B,C3]);const p1=x.panes[1];b.on('loci',l=>loci.push(l));b.on('locus',l=>locus.push(l));
    cells($$)[1].querySelector<HTMLElement>('button')!.click();await frame();
    expect(x.panes).toEqual([p1]);expect(b.getLoci()).toEqual([L2]);expect(loci).toEqual([[L2]]);expect(locus).toEqual([L2]);expect($$('[data-regions]')).toEqual([]);expect($$('.ak-center')).toHaveLength(1);
  });
  it('refuses regions that would make columns under 100 px, and keeps the regions at a resize',async()=>{
    W=250;const {b,x,$$}=await mk(),seen:unknown[]=[];b.on('loci',l=>seen.push(l));
    expect(()=>b.setLoci([A,B,C3])).toThrow(new Error('3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.'));
    expect(seen).toEqual([]);expect(x.panes).toHaveLength(1);expect($$('[data-regions]')).toEqual([]);
    // A token it cannot place is named first.
    expect(()=>b.setLoci([A,B,'zz'])).toThrow(new Error('zz is not a contig or a name; 2 of 3 regions found.'));
    b.setLoci([A,B]);expect(x.panes).toHaveLength(2);
    W=200;for(const f of resize)f();await frame();expect(x.panes).toHaveLength(2);expect(clips(x.head)).toEqual([96,96]);
    // Moving the regions in hand opens none, so nothing is refused; a third is.
    b.setLoci(['chr1:5-700','chr2:5-400']);expect(b.getLoci()).toEqual([{contig:'chr1',start:5,end:700},{contig:'chr2',start:5,end:400}]);
    expect(()=>b.setLoci([A,B,A])).toThrow(new Error('3 regions need 316 px; the view is 200 px wide. Close a region or widen the view.'));expect(x.panes).toHaveLength(2);
  });
  it('opens regions at any width through openLoci with wide, and draws them after a resize',async()=>{
    W=250;const a=await mk(),three=[A,B,C3],want=[L1,L2,L3];
    expect(()=>a.x.openLoci(three)).toThrow('3 regions need 316 px');a.x.openLoci(three,true);expect(a.x.panes).toHaveLength(3);expect(a.b.getLoci()).toEqual(want);
    W=0;const z=await mk();z.x.openLoci(three,true);expect(z.x.panes).toHaveLength(3);expect(z.b.getLoci()).toEqual(want);await frame();
    W=870;for(const f of resize)f();await frame();
    expect(z.b.getLoci()).toEqual(want);expect(z.x.head.style.height).toBe('64px');expect(clips(z.x.head).map(w=>Math.round(w as number))).toEqual([284,284,286]);
    expect(cells(z.$$).map(e=>e.textContent)).toEqual([A,B,C3]);
  });
});

describe('active region and routing',()=>{
  const ptr=(el:Element,type:string,o:{x?:number;y?:number;id?:number;button?:number}={})=>{
    const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:o.button??0});
    Object.defineProperties(e,{pointerId:{value:o.id??1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
  };
  const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
  const wheel=(el:Element,o:WheelEventInit)=>{const e=new WheelEvent('wheel',{bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
  const sr=(root:HTMLElement)=>root.querySelector('.ak-sr')!.textContent;
  const G1='chr1:1-1,000',G2='chr2:1-4,310',V2={contig:'chr2',start:1,end:4310};
  const two=async(config:BrowserConfig={})=>{const m=await mk({tracks:[genes],locus:'chr1:1-4,000',...config});await m.landed('Genes');m.b.setLoci([G1,G2]);await frame();return {...m,body:m.tv('Genes').el.querySelector<HTMLElement>('.ak-body')!,heads:m.x.panes.map(p=>p.head!)};};
  const events=(b:GenomeBrowser)=>{const e={loci:[] as Locus[][],locus:[] as Locus[],state:[] as unknown[]};b.on('loci',l=>e.loci.push(l));b.on('locus',l=>e.locus.push(l));b.on('state',s=>e.state.push(s));return e;};
  const settle=()=>new Promise(r=>setTimeout(r,200));
  it('a press in column 2 makes region 2 active, and a drag there pans region 2 by its own span',async()=>{
    const {b,x,body,heads}=await two(),e=events(b);
    expect(x.active).toBe(0);expect(heads.map(h=>h.getAttribute('aria-current'))).toEqual(['true',null]);
    // Column 2 comes from the column rects, 50 px in from its right edge.
    const c2=cols(W,2)[1],x0=c2.left+c2.width-50;
    ptr(body,'pointerdown',{x:x0});expect(x.active).toBe(1);expect(heads.map(h=>h.getAttribute('aria-current'))).toEqual([null,'true']);
    ptr(body,'pointermove',{x:x0-50});ptr(body,'pointerup',{x:x0-50});
    const v=pan(fromLocus(V2),50*4310/c2.width,12000,c2.width);expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:1000},{contig:'chr2',start:Math.round(v.start)+1,end:Math.round(v.end)}]);
    expect(e.loci).toHaveLength(1);expect(e.loci[0]).toEqual(b.getLoci());expect(e.locus).toEqual([]);
    await settle();expect(e.state).toHaveLength(1);
    // A pan of region 1 fires both.
    ptr(body,'pointerdown',{x:300});ptr(body,'pointermove',{x:250});ptr(body,'pointerup',{x:250});expect(e.loci).toHaveLength(2);expect(e.locus).toHaveLength(1);
  });
  it('ctrl-wheel, a double click and a pinch in column 2 zoom region 2 at the fraction of column 2',async()=>{
    const {b,x,body}=await two(),e=events(b),c1=b.getLoci()[0];
    const w=wheel(body,{deltaY:-100,ctrlKey:true,clientX:439+107.75});expect(w.defaultPrevented).toBe(true);
    const z=zoom(fromLocus(V2),Math.exp(0.2),0.25,12000,431);expect(b.getLoci()[1]).toEqual({contig:'chr2',start:Math.round(z.start)+1,end:Math.round(z.end)});expect(b.getLoci()[0]).toEqual(c1);expect(e.loci).toHaveLength(1);expect(e.locus).toEqual([]);
    await settle();expect(e.state).toHaveLength(1);
    const s1=b.getLoci()[1],span1=s1.end-s1.start+1;body.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,cancelable:true,clientX:439+215.5}));
    const s2=b.getLoci()[1];expect(s2.end-s2.start+1).toBeLessThan(span1);expect(b.getLoci()[0]).toEqual(c1);
    ptr(body,'pointerdown',{x:600,id:1});ptr(body,'pointerdown',{x:700,id:2});ptr(body,'pointermove',{x:500,id:1});ptr(body,'pointermove',{x:800,id:2});ptr(body,'pointerup',{x:800,id:2});ptr(body,'pointerup',{x:500,id:1});
    const s3=b.getLoci()[1];expect(s3.end-s3.start+1).toBeLessThan(s2.end-s2.start+1);expect(b.getLoci()[0]).toEqual(c1);expect(x.active).toBe(1);
  });
  it('the ruler drag and the overview click in column 2 act on region 2 with column-local x',async()=>{
    const {b,$$}=await two(),[ov,ruler]=$$('.ak-ruler'),c1=b.getLoci()[0];
    // Column 2 starts at 439: a drag from 539 to 639 is 100 to 200 px of the column.
    ptr(ruler,'pointerdown',{x:539});ptr(ruler,'pointermove',{x:639});ptr(ruler,'pointerup',{x:639});
    expect(b.getLoci()[1]).toEqual({contig:'chr2',start:Math.round(100*4310/431)+1,end:Math.round(200*4310/431)});expect(b.getLoci()[0]).toEqual(c1);
    // The overview: x 8 is the contig start, so a click at 439+8 centers on base 0 of chr2.
    ptr(ov,'pointerdown',{x:439+8+(431-16)/2});ptr(ov,'pointerup',{x:439+8+(431-16)/2});const l=b.getLoci()[1];expect(Math.round((l.start+l.end)/2)).toBeGreaterThan(5900);expect(Math.round((l.start+l.end)/2)).toBeLessThan(6100);expect(b.getLoci()[0]).toEqual(c1);
  });
  it('keys act on the active region only',async()=>{
    const {b,x,root}=await two(),c1=b.getLoci()[0],e=events(b);
    x.active=1;key(root,'ArrowRight');const r1=b.getLoci()[1];expect(r1.start).toBeGreaterThan(1);expect(b.getLoci()[0]).toEqual(c1);expect(e.loci).toHaveLength(1);expect(e.locus).toEqual([]);
    await settle();expect(e.state).toHaveLength(1);
    key(root,'+');const r2=b.getLoci()[1];expect(r2.end-r2.start).toBeLessThan(r1.end-r1.start);key(root,'-');expect(b.getLoci()[0]).toEqual(c1);
    key(root,'h');expect(b.getHighlights()).toEqual([expect.objectContaining({locus:formatLocus(b.getLoci()[1])})]);
    await settle();expect(e.state).toHaveLength(2);
  });
  it('the comma and period keys move the active region and say which, and leave 1 region alone',async()=>{
    const {b,x,root,tv,heads}=await two(),e=events(b);
    const d=key(root,'.');expect(d.defaultPrevented).toBe(true);expect(x.active).toBe(1);expect(sr(root)).toBe('Region 2 of 2, chr2:1-4,310');expect(heads.map(h=>h.getAttribute('aria-current'))).toEqual([null,'true']);
    key(root,'.');expect(x.active).toBe(1);key(root,',');expect(x.active).toBe(0);expect(sr(root)).toBe('Region 1 of 2, chr1:1-1,000');expect(e.loci).toEqual([]);expect(heads.map(h=>h.getAttribute('aria-current'))).toEqual(['true',null]);
    // From a focused track the keys still move, and [ and ] still step items.
    const t=tv('Genes').el;key(t,'.');expect(x.active).toBe(1);key(t,',');expect(x.active).toBe(0);key(t,']');expect(sr(root)).toBe('GENE1_0, gene, chr1:500-3,414, item 1 of 1');
    // Gated: the locus field, a modifier, a blocking panel.
    const input=root.querySelector('input')!;key(input,'.');expect(x.active).toBe(0);key(root,'.',{ctrlKey:true});key(root,'.',{altKey:true});key(root,'.',{metaKey:true});expect(x.active).toBe(0);
    key(root,'?');await panelLoaded();expect(root.querySelector('[role=dialog]')).not.toBeNull();key(root,'.');expect(x.active).toBe(0);
  });
  it('at 1 region the comma and period keys change nothing and are not prevented',async()=>{
    const {b,x,root}=await mk({tracks:[genes],locus:'chr1:1-4,000'}),e=events(b);await frame();
    const before=sr(root);for(const k of [',','.']){expect(key(root,k).defaultPrevented).toBe(false);}
    expect(sr(root)).toBe(before);expect(x.active).toBe(0);expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:4000}]);expect(e.loci).toEqual([]);expect(e.locus).toEqual([]);
  });
  it('the span chip, the scale, the contig cell and the locus field follow the active region',async()=>{
    const {x,root,$$}=await two();const field=root.querySelector('input')!,cc=$$('[data-contig]')[0];
    expect(field.value).toBe('chr1:1-1,000 chr2:1-4,310');expect(cc.textContent).toContain('chr1');
    const sc=()=>$$('[data-scale]')[0].textContent;const s0=sc();
    key(root,'.');expect(cc.textContent).toContain('chr2');expect(field.value).toBe('chr1:1-1,000 chr2:1-4,310');expect(sc()).not.toBe(s0);expect(x.active).toBe(1);
  });
  it('the hover line and tip show only in the column under the pointer, with its contig in the footer',async()=>{
    const {$$,body}=await two();
    ptr(body,'pointermove',{x:600,y:5});expect($$('.ak-cursor')).toHaveLength(1);
    expect($$('.ak-cursor')[0].style.getPropertyValue('--ak-at')).toBe(String(600/870));expect($$('[data-pos]')[0].textContent).toBe('chr2:1,611');
    ptr(body,'pointermove',{x:100,y:5});expect($$('[data-pos]')[0].textContent).toBe('chr1:233');
    // In the 8 px gap: no line.
    ptr(body,'pointermove',{x:435,y:5});expect($$('.ak-cursor')).toHaveLength(0);
  });
  it('the shortcuts sheet lists 15 rows in 3 groups with the comma and period in Move',async()=>{
    const {root,$$}=await mk({tracks:[genes]});$$('button').find(x=>x.getAttribute('aria-label')==='Keyboard shortcuts')!.click();await panelLoaded();
    const d=root.querySelector('[role=dialog]')!;expect(d.querySelectorAll('li')).toHaveLength(15);
    const move=[...d.querySelectorAll('[role=heading][aria-level="3"]')][0].parentElement!;expect(move.textContent).toContain('Previous or next region');expect([...move.querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(expect.arrayContaining([',','.']));
  });
});

describe('locus text and the echo rule',()=>{
  const C='chr1:1-100',T3=`${A} ${B} ${C}`;
  const field=(root:HTMLElement)=>root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
  const type=(i:HTMLInputElement,t:string)=>{i.focus();i.value=t;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));};
  const note=(i:HTMLInputElement)=>document.getElementById(i.getAttribute('aria-describedby')!)!.textContent;
  it('refuses 3 regions at 250 px in the field, setLocus and goTo, and changes nothing',async()=>{
    W=250;const {b,root}=await mk(),i=field(root),text=`${A} ${B} ${C}`,msg='3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.',before=b.getLoci();
    type(i,text);expect(note(i)).toBe(msg);expect(i.value).toBe(text);expect(b.getLoci()).toEqual(before);
    expect(()=>b.setLocus(text)).toThrow(new Error(msg));expect(await b.goTo(text)).toBeUndefined();expect(b.getLoci()).toEqual(before);
  });
  it('opens the loci of the field, setLocus and goTo in token order',async()=>{
    const {b,root}=await mk(),i=field(root);
    type(i,T3);expect(b.getLoci()).toEqual([L1,L2,{contig:'chr1',start:1,end:100}]);expect(i.getAttribute('aria-invalid')).toBeNull();
    b.setLocus(`${B} ${A}`);expect(b.getLoci()).toEqual([L2,L1]);
    expect(await b.goTo(T3)).toEqual(L1);expect(b.getLoci()).toHaveLength(3);
    type(i,'chr1:1-100 zz');expect(note(i)).toBe('zz is not a contig or a name; 1 of 2 regions found.');expect(b.getLoci()).toHaveLength(3);
  });
  it('keeps the regions when the first locus is set again, also at fractional bases, and collapses for another locus',async()=>{
    const {b,x}=await mk();b.setLoci([A,B,'chr1:5-700']);const n=()=>b.getLoci().length,seen:unknown[]=[];b.on('loci',l=>seen.push(l));
    x.panes[0].view={...x.panes[0].view,start:9.4,end:808.6};
    const t=formatLocus(b.getLocus());
    b.setLocus(t);expect(n()).toBe(3);expect(await b.goTo(t)).toEqual(b.getLocus());expect(n()).toBe(3);expect(seen).toEqual([]);
    b.setLocus({...b.getLocus()});expect(n()).toBe(3);
    b.setLocus('chr2:1-300');expect(b.getLoci()).toEqual([{contig:'chr2',start:1,end:300}]);
    b.setLoci([A,B]);expect(await b.goTo('chr1:1-400')).toEqual({contig:'chr1',start:1,end:400});expect(n()).toBe(1);
  });
  it('opens the regions of config.locus at any width, and of a link-like state',async()=>{
    W=250;const a=await mk({locus:'chr1:1-1,000 chr2:1-500 chr1:1-100'});
    expect(a.b.getLoci()).toEqual([{contig:'chr1',start:1,end:1000},L2,{contig:'chr1',start:1,end:100}]);expect(a.x.panes).toHaveLength(3);
    W=870;const s=await mk({state:{v:1,locus:'chr2:1-500 chr1:1-800',tracks:[],highlights:[]}});expect(s.b.getLoci()).toEqual([L2,L1]);
    const z=await mk({locus:'chr1:1-100 nothing'});expect(z.b.getLoci()).toEqual([{contig:'chr1',start:1,end:40000}]);
  });
  it('shows the line of 0 placed tokens as 0.7.0 does',async()=>{
    const {b,root}=await mk(),i=field(root);type(i,'nothing here');expect(note(i)).toBe('No contig or feature named nothing here');
    expect(()=>b.setLoci([])).toThrow(new Error('No regions given; the list takes 1 to '+PANES_MAX+' entries.'));expect(()=>b.setLoci(['zz','yy'])).toThrow(new Error('No contig or feature named zz yy'));
  });
});

describe('selection column, Open beside and highlights per column',()=>{
  const ptr=(el:Element,type:string,o:{x?:number;y?:number;shift?:boolean}={})=>{
    const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0,shiftKey:o.shift});
    Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
  };
  const key=(el:Element,k:string)=>{el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));};
  const sr=(root:HTMLElement)=>root.querySelector('.ak-sr')!.textContent;
  interface Sel{tv:TV;it:{name:string;start:number;end:number};pane:Pane}
  const S=(x:In)=>(x as unknown as {sel?:Sel}).sel,P=(x:In)=>x as unknown as {panels:{has(n:string):boolean}};
  const OFF=`Open beside is off at ${PANES_MAX} regions, the most the browser shows.`;
  const open=async(loci:string[],config:BrowserConfig={},ready?:(m:{tv:(n:string)=>TV})=>unknown)=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000',...config});await m.landed('Genes');m.b.setLoci(loci);await frame();await until(()=>ready?ready(m):m.tv('Genes').cells.every(c=>c.held)&&!m.tv('Genes').loading);await frame();
    const body=m.tv('Genes').el.querySelector<HTMLElement>('.ak-body')!,btn=()=>m.$$('button').find(q=>q.textContent==='Open beside') as HTMLButtonElement|undefined;
    /** A press and release on an item of column `i` (the first, or the one of `key`), at the middle of its part inside the column. */
    const click=async(i:number,key?:string)=>{
      const b=(m.b as unknown as {box(p:Pane):{left:number;width:number}}).box(m.x.panes[i]),h=m.tv('Genes').cells[i].hits.find(q=>key?q.key===key:q.w>2)!,x=b.left+h.x+Math.min(h.w,b.width-h.x)/2,y=h.y+h.h/2;
      ptr(body,'pointerdown',{x,y});ptr(body,'pointerup',{x,y});await panelLoaded();return h;
    };
    return {...m,body,btn,click,heads:m.x.panes.map(p=>p.head!)};
  };
  it('a click in column 2 selects from column 2 hits, and [, ] and Enter step in the selection column',async()=>{
    // Column 1 holds GENE1_0 at x 215 to 431; column 2 holds both genes, GENE1_1 at x 290 to 400, which column 1's hits would read as GENE1_0.
    const {x,root,tv,click}=await open(['chr1:1-1,000','chr1:1-8,000']);
    await click(1,'chr1g1');const s=S(x)!;expect(s.pane).toBe(x.panes[1]);expect(s.it.name).toBe('GENE1_1');expect(x.active).toBe(1);expect(sr(root)).toBe('GENE1_1, gene, chr1:5,375-7,540, item 2 of 2');
    // Active is column 1 again, the selection stays in column 2: column 1 has 1 item, column 2 has 2.
    x.active=0;key(tv('Genes').el,'[');expect(S(x)!.pane).toBe(x.panes[1]);expect(sr(root)).toBe('GENE1_0, gene, chr1:500-3,414, item 1 of 2');
    key(tv('Genes').el,']');expect(S(x)!.it.name).toBe('GENE1_1');expect(S(x)!.pane).toBe(x.panes[1]);
    key(tv('Genes').el,'Enter');await panelLoaded();expect(S(x)!.pane).toBe(x.panes[1]);expect(P(x).panels.has('detail')).toBe(true);
  });
  it('without a selection the keys step in the active column',async()=>{
    const {x,root,tv}=await open(['chr1:1-1,000','chr1:5,000-8,000']);x.active=1;
    key(tv('Genes').el,']');expect(S(x)!.pane).toBe(x.panes[1]);expect(sr(root)).toBe('GENE1_1, gene, chr1:5,375-7,540, item 1 of 1');
  });
  it('Open beside adds a region right of the selection column on the item extent',async()=>{
    const {b,x,btn,click}=await open(['chr1:1-1,000','chr1:5,000-8,000']);
    await click(1);expect(btn()!.disabled).toBe(false);btn()!.click();
    expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:1000},{contig:'chr1',start:5000,end:8000},{contig:'chr1',start:5375,end:7540}]);expect(x.panes).toHaveLength(3);expect(x.active).toBe(1);
    // From column 1 the new region lands second.
    await click(0);const it=S(x)!.it;btn()!.click();expect(b.getLoci()[1]).toEqual({contig:'chr1',start:it.start+1,end:it.end});expect(b.getLoci()).toHaveLength(4);
  });
  it('at 1 region the detail panel offers Open beside, and it opens region 2 on the item extent',async()=>{
    const {b,x,tv,btn}=await open(['chr1:1-1,000']);
    key(tv('Genes').el,'Enter');await panelLoaded();const it=S(x)!.it;expect(btn()).toBeTruthy();btn()!.click();
    expect(x.panes).toHaveLength(2);expect(b.getLoci()[1]).toEqual({contig:'chr1',start:it.start+1,end:it.end});expect(b.getLoci()[0]).toEqual({contig:'chr1',start:1,end:1000});
  });
  it('disables Open beside at the most regions with the reason, and enables it again one below',async()=>{
    const {b,x,tv,btn,heads}=await open(Array.from({length:PANES_MAX},()=>'chr1:1-1,000'));
    key(tv('Genes').el,'Enter');await panelLoaded();expect(btn()!.disabled).toBe(true);expect(btn()!.title).toBe(OFF);
    heads[PANES_MAX-1].querySelector<HTMLElement>('button:last-child')!.click();expect(x.panes).toHaveLength(PANES_MAX-1);expect(btn()!.disabled).toBe(false);expect(btn()!.title).toBe('');
    expect(b.getLoci()).toHaveLength(PANES_MAX-1);
  });
  it('refuses Open beside in a view too narrow for another column, and adds no region',async()=>{
    W=250;const {b,x,root,tv,btn}=await open(['chr1:1-1,000','chr1:5,000-8,000']);
    key(tv('Genes').el,'Enter');await panelLoaded();btn()!.click();
    expect(sr(root)).toBe('3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.');expect(x.panes).toHaveLength(2);expect(b.getLoci()).toHaveLength(2);
  });
  it('Open beside refuses past MAXTEXT characters of locus text',async()=>{
    const ln=(i:number)=>'c'+'x'.repeat(378)+i,names=[0,1,2,3,4,5].map(ln);sizes(['chr1\t40000',...names.map(n=>n+'\t10000')].join('\n'));
    const {b,x,root,btn,click}=await open([names[0],names[1],'chr1:1-1,000',...names.slice(2)],{assembly:{chromSizes:H+'long.sizes'}},m=>m.tv('Genes').cells[2].held);
    expect(b.getLoci()).toHaveLength(7);await click(2);btn()!.click();
    const len=6*(380+':10,000-10,000'.length)+2*'chr1:40,000-40,000'.length+7,msg=`${PANES_MAX} regions need ${len.toLocaleString('en-US')} characters of locus text; a link holds at most ${MAXTEXT.toLocaleString('en-US')}. Close a region or open fewer.`;
    expect(b.getLoci()).toHaveLength(7);expect(x.panes).toHaveLength(7);expect(sr(root)).toBe(msg);
    const inp=root.querySelector('input[aria-label="Locus or feature name"]')!;expect(document.getElementById(inp.getAttribute('aria-describedby')!)!.textContent).toBe(msg);
  });
  it('draws the selected extent bar on the ruler of every column on the item contig and no other',async()=>{
    const {x,click}=await open(['chr1:1-1,000','chr2:1-500','chr1:400-3,500']);
    await click(0);const it=S(x)!.it;await frame();await frame();
    const calls=vi.mocked(drawRuler).mock.calls.slice(-3).map(c=>(c[4] as {selected?:[number,number]}).selected);
    expect(calls).toEqual([[it.start,it.end],undefined,[it.start,it.end]]);
  });
  it('at 1 region the extent bar goes when the view moves to another contig',async()=>{
    const {b,x,click}=await open(['chr1:1-1,000']);
    await click(0);const it=S(x)!.it;await frame();await frame();
    expect((vi.mocked(drawRuler).mock.calls.at(-1)![4] as {selected?:[number,number]}).selected).toEqual([it.start,it.end]);
    b.setLocus('chr2:1-5,000');await frame();await frame();
    expect(vi.mocked(drawRuler).mock.calls.at(-1)![4]).not.toHaveProperty('selected');
  });
  it('keeps the extent bar on the item contig when the selection pane moves to another contig',async()=>{
    const {x,click}=await open(['chr1:1-1,000','chr2:1-500','chr1:400-3,500']);
    await click(0);const it=S(x)!.it;x.panes[0].view={...x.panes[0].view,contig:'chr2'};(x as unknown as {paint():void}).paint();
    const calls=vi.mocked(drawRuler).mock.calls.slice(-3).map(c=>(c[4] as {selected?:[number,number]}).selected);
    expect(calls).toEqual([undefined,undefined,[it.start,it.end]]);
  });
  it('a shift-drag on the ruler of column 2 highlights region 2, each column draws its own, and Zoom to moves the active region',async()=>{
    const {b,x,root,$$}=await open(['chr1:1-1,000','chr2:1-4,310']);const ruler=$$('.ak-ruler')[1];
    ptr(ruler,'pointerdown',{x:539,shift:true});ptr(ruler,'pointermove',{x:639});ptr(ruler,'pointerup',{x:639});
    const hl=b.getHighlights();expect(hl).toHaveLength(1);expect(hl[0].locus).toBe('chr2:1,001-2,000');expect(x.active).toBe(1);
    await frame();await frame();const bands=vi.mocked(drawRuler).mock.calls.slice(-2).map(c=>(c[4] as {highlights:unknown[]}).highlights.length);expect(bands).toEqual([0,1]);
    // A click on the mark opens its popover; Zoom to moves region 2 to the mark and leaves region 1.
    ptr(ruler,'pointerdown',{x:439+150});ptr(ruler,'pointerup',{x:439+150});await panelLoaded();expect(P(x).panels.has('highlight')).toBe(true);
    const z=[...root.querySelectorAll('button')].find(q=>/^Zoom to/.test(q.textContent??''))!;z.click();
    expect(formatLocus(b.getLoci()[1])).toBe(b.getHighlights()[0].locus);expect(P(x).panels.has('highlight')).toBe(false);expect(b.getLoci()[0]).toEqual({contig:'chr1',start:1,end:1000});
  });
  it('closing the region of the selection clears it and the detail panel; closing another keeps both',async()=>{
    const {x,click,heads}=await open(['chr1:1-1,000','chr1:5,000-8,000']);
    await click(0);expect(P(x).panels.has('detail')).toBe(true);heads[1].querySelector<HTMLElement>('button:last-child')!.click();
    expect(x.panes).toHaveLength(1);expect(S(x)?.pane).toBe(x.panes[0]);expect(P(x).panels.has('detail')).toBe(true);
    const m=await open(['chr1:1-1,000','chr1:5,000-8,000']);await m.click(1);expect(S(m.x)).toBeTruthy();expect(P(m.x).panels.has('detail')).toBe(true);
    m.heads[1].querySelector<HTMLElement>('button:last-child')!.click();expect(S(m.x)).toBeUndefined();expect(P(m.x).panels.has('detail')).toBe(false);expect(sr(m.root)).toBe('');
  });
  it('closing the region whose highlight popover is open closes it; closing another keeps it',async()=>{
    for(const [at,gone] of [[439+150,true],[150,false]] as const){
      const {b,x,$$,heads}=await open(['chr1:1-1,000','chr2:1-4,310']);b.setHighlights(['chr1:100-900','chr2:100-4,000']);await frame();
      const ruler=$$('.ak-ruler')[1];ptr(ruler,'pointerdown',{x:at});ptr(ruler,'pointerup',{x:at});await panelLoaded();expect(P(x).panels.has('highlight')).toBe(true);
      heads[1].querySelector<HTMLElement>('button:last-child')!.click();expect(P(x).panels.has('highlight')).toBe(!gone);
    }
  });
});
describe('one y range across columns of a track',()=>{
  const bw={url:H+'signal.bw',name:'ATAC'},calls=()=>vi.mocked(drawTrack).mock.calls,sig=(c:ReturnType<typeof calls>[number])=>c[1] as SignalData;
  const lastFrame=(n:number)=>calls().slice(-n);
  it('draws a signal track at 1 region with none of the 3 fields',async()=>{
    const m=await mk({tracks:[bw],locus:'chr1:1-1,000'});await m.landed('ATAC');await frame();
    const o=calls().map(c=>c[4]);expect(o.length).toBeGreaterThan(0);for(const x of o){expect(x).not.toHaveProperty('range');expect(x).not.toHaveProperty('depthMax');expect(x).not.toHaveProperty('densityMax');}
  });
  it('gives 2 columns of one signal track the same range, the union of their values',async()=>{
    const m=await mk({tracks:[bw],locus:'chr1:1-1,000'});await m.landed('ATAC');m.b.setLoci(['chr1:1-1,000','chr1:2,500-3,500']);await m.landed('ATAC');await frame();
    const f=lastFrame(2),own=f.map(c=>signalRange(sig(c),c[2])),r=f[0][4].range!;
    expect(f.map(c=>c[4].range)).toEqual([r,r]);expect(own[0]).not.toEqual(own[1]);expect(r).toEqual({min:Math.min(own[0][0],own[1][0]),max:Math.max(own[0][1],own[1][1])});
  });
  it('keeps a track min and max over the shared range',async()=>{
    const m=await mk({tracks:[{...bw,min:-5,max:7}],locus:'chr1:1-1,000'});await m.landed('ATAC');m.b.setLoci(['chr1:1-1,000','chr1:2,500-3,500']);await m.landed('ATAC');await frame();
    const g=lastFrame(2);expect(g).toHaveLength(2);expect(g[1][4].range).toEqual(g[0][4].range);
    expect([...m.b.exportSvg().matchAll(/>([^<>]* to [^<>]*)<\/text>/g)].map(x=>x[1])).toEqual(['-5 to 7','-5 to 7']);
  });
  it('leaves the range to the columns with data while one loads, and widens it when it arrives',async()=>{
    const held=holdFetch(),m=await mk({tracks:[bw],locus:'chr1:1-1,000'});await until(()=>held.length);held.splice(0).forEach(q=>q.go());await m.landed('ATAC');
    m.b.setLoci(['chr1:1-1,000','chr1:2,500-3,500']);await frame();await until(()=>held.length);await frame();
    const one=lastFrame(1)[0],a=signalRange(sig(one),one[2]);
    expect(m.tv('ATAC').cells[1].held).toBeUndefined();expect(one[4].range).toEqual({min:a[0],max:a[1]});
    vi.mocked(drawTrack).mockClear();held.splice(0).forEach(q=>q.go());await m.landed('ATAC');await frame();
    const f=lastFrame(2),b=signalRange(sig(f[1]),f[1][2]);expect(f[0][4].range).toEqual(f[1][4].range);expect(f[0][4].range!.min).toBeLessThanOrEqual(Math.min(a[0],b[0]));expect(f[0][4].range!.max).toBeGreaterThanOrEqual(Math.max(a[1],b[1]));
  });
  it('starts the Fixed scale of the menu from the largest value across columns',async()=>{
    const m=await mk({tracks:[bw],locus:'chr1:1-1,000'});await m.landed('ATAC');m.b.setLoci(['chr1:1-1,000','chr1:2,500-3,500']);await m.landed('ATAC');await frame();
    m.tv('ATAC').cells[1].data={...m.tv('ATAC').cells[1].data,values:Float32Array.of(0,40)} as never;
    const top=(c:Cell)=>{let t=0;for(const v of (c.data as SignalData).values)if(v>t)t=v;return t;},both=Math.max(...m.tv('ATAC').cells.map(top));
    const tvx=m.tv('ATAC') as unknown as {el:HTMLElement};tvx.el.querySelector<HTMLButtonElement>('button[aria-label*=enu]')?.click();await panelLoaded();await frame();
    const fixed=[...m.root.querySelectorAll<HTMLButtonElement>('[role=radio]')].find(q=>q.textContent==='Fixed');fixed?.click();await frame();
    const f=m.root.querySelector<HTMLInputElement>('input[aria-label="Scale maximum"]')!;expect(both).toBeGreaterThan(top(m.tv('ATAC').cells[0]));expect(Number(f.value)).toBe(+both.toPrecision(3));
  });
  it('turns the junction band on in every column when any column has junctions, and takes the deepest coverage',async()=>{
    const m=await mk({tracks:[bam],locus:'chr1:1-1,000'});await m.landed('Sample A');m.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await m.landed('Sample A');await frame();
    expect(lastFrame(2).every(q=>q[4].junctions===undefined)).toBe(true);
    const cs=m.tv('Sample A').cells,d=cs[0].data as AlignmentData;cs[0].data={...d,junctions:{start:Int32Array.of(10),end:Int32Array.of(90),count:Uint32Array.of(5),strand:Uint8Array.of(1)}};
    (m.b as unknown as {refresh():void}).refresh();await frame();await frame();
    const f=lastFrame(2);expect(f.map(q=>q[4].junctions)).toEqual(['on','on']);expect(f[0][4].depthMax).toBe(f[1][4].depthMax);expect(f.map(q=>q[4].arcMax)).toEqual([5,5]);
  });
  it('exports 2 signal columns on one range and draws the junction band in every column',async()=>{
    const m=await mk({tracks:[bw],locus:'chr1:1-1,000'});await m.landed('ATAC');m.b.setLoci(['chr1:1-1,000','chr1:2,500-3,500']);await m.landed('ATAC');await frame();
    const cs=m.tv('ATAC').cells,sg=(i:number,v:number)=>{const d=cs[i].data as SignalData;return {...d,values:new Float32Array(d.values.length).fill(v)};};
    cs[0].last=sg(0,10);cs[1].last=sg(1,100);vi.mocked(drawTrack).mockClear();
    const labels=(s:string)=>[...s.matchAll(/>([^<>]* to [^<>]*)<\/text>/g)].map(x=>x[1]);
    expect(labels(m.b.exportSvg())).toEqual(['0 to 100','0 to 100']);
    const q=await mk({tracks:[bam],locus:'chr1:1-1,000'});await q.landed('Sample A');q.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await q.landed('Sample A');await frame();
    const ls=q.tv('Sample A').cells,a=ls[0].data as AlignmentData;ls[0].last={...a,junctions:{start:Int32Array.of(10),end:Int32Array.of(90),count:Uint32Array.of(5),strand:Uint8Array.of(1)}};ls[1].last=ls[1].data;
    vi.mocked(drawTrack).mockClear();q.b.exportSvg();expect(lastFrame(2).map(c=>c[4].junctions)).toEqual(['on','on']);
  });
  it('scales the density of 2 variant columns by the densest bin',async()=>{
    const m=await mk({tracks:[{url:H+'variants.vcf',name:'Variants'}],locus:'chr1:1-1,000'});await m.landed('Variants');m.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await m.landed('Variants');await frame();
    const cs=m.tv('Variants').cells;cs[0].data={...cs[0].data,records:[],density:Float32Array.of(3,1)} as never;cs[1].data={...cs[1].data,records:[],density:Float32Array.of(12,2)} as never;
    (m.b as unknown as {refresh():void}).refresh();await frame();await frame();
    expect(lastFrame(2).map(q=>q[4].densityMax)).toEqual([12,12]);
  });
  const dens=(m:{b:unknown;tv:(n:string)=>TV},v:number[][])=>{m.tv('Genes').cells.forEach((c,i)=>{c.data={...c.data,mode:'density',features:[],rows:new Int32Array(0),density:Float32Array.from(v[i])} as never;});(m.b as unknown as {refresh():void}).refresh();};
  const peak=(c:ReturnType<typeof calls>[number])=>Math.max(...(c[1] as {density:Float32Array}).density)/(c[4].featureMax??Math.max(...(c[1] as {density:Float32Array}).density));
  it('2 columns of a feature density track share one maximum',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-1,000'});await m.landed('Genes');m.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await m.landed('Genes');await frame();
    dens(m,[[1,3],[2,6]]);await frame();await frame();
    const f=lastFrame(2);expect(f.map(q=>q[4].featureMax)).toEqual([6,6]);expect(peak(f[0])).toBe(0.5);expect(peak(f[1])).toBe(1);
  });
  it('a loading column adds nothing to the shared maxima, and 1 column draws as before',async()=>{
    const held=holdFetch(),m=await mk({tracks:[genes],locus:'chr1:1-1,000'});await until(()=>held.length);held.splice(0).forEach(q=>q.go());await m.landed('Genes');
    dens(m,[[1,3]]);await frame();await frame();expect(lastFrame(1)[0][4]).not.toHaveProperty('featureMax');
    m.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await frame();await until(()=>held.length);await frame();
    expect(m.tv('Genes').cells[1].held).toBeUndefined();(m.b as unknown as {refresh():void}).refresh();await frame();
    expect(lastFrame(1)[0][4].featureMax).toBe(3);expect(lastFrame(2).every(q=>q[4].arcMax===undefined)).toBe(true);
  });
});

describe('allele grouping across regions',()=>{
  const rd={url:H+'reads/reads.bam',name:'Reads'},SEQ={assembly:{...SIZES.assembly,sequence:H+'ref.fa'}},R1='chr1:2,901-3,100',R2='chr2:2,901-3,100';
  const opts=(m:{tv:(n:string)=>TV})=>(m.tv('Reads') as unknown as {options:TrackConfig}).options;
  const st=(b:GenomeBrowser)=>b.getState().tracks.find(t=>t.group!==undefined||t.id.includes('reads'))! as unknown as Record<string,unknown>;
  const grp=(h:ReturnType<typeof holdFetch>,c:string)=>h.filter(q=>q.job.contig===c).at(-1)!.job.options.group;
  it('g groups at the active region center and records its contig',async()=>{
    const m=await mk({...SEQ,tracks:[rd],locus:R1});await m.landed('Reads');m.b.setLoci([R1,R2]);await m.landed('Reads');
    const t=m.$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith('Reads track'))!;t.focus();t.dispatchEvent(new KeyboardEvent('keydown',{key:'g',bubbles:true,cancelable:true}));
    expect(opts(m)).toMatchObject({group:3001,groupContig:'chr1'});expect(st(m.b)).toMatchObject({group:3001,groupContig:'chr1'});
  });
  it('a grouping reaches the fetch of the column on its contig and no other',async()=>{
    const h=holdFetch(),m=await mk({tracks:[{...rd,group:5001,groupContig:'chr1'}],locus:'chr1:4,901-5,100'});await until(()=>h.length);h.splice(0);
    m.b.setLoci(['chr1:4,901-5,100','chr2:4,901-5,100']);await until(()=>h.some(q=>q.job.contig==='chr2'));
    expect(grp(h,'chr2')).toBeUndefined();h.splice(0);m.b.setLoci(['chr2:4,901-5,100','chr1:4,901-5,100']);await until(()=>h.length>=1);
    expect(h.filter(q=>q.job.contig==='chr1').every(q=>q.job.options.group===5001)).toBe(true);
  });
  it('the grouping stays while one region shows its contig, and ends with one state event when none does',async()=>{
    const m=await mk({tracks:[{...rd,group:3001,groupContig:'chr1'}],locus:R1});await m.landed('Reads');m.b.setLoci([R1,R2]);await frame();
    const ev:unknown[]=[];m.b.on('state',s=>ev.push(s));
    m.b.setLoci([R1,'chr1:1-500']);expect(opts(m)).toMatchObject({group:3001,groupContig:'chr1'});await until(()=>ev.length===1);
    m.b.setLoci(['chr2:1-500','chr2:1-400']);expect('group' in opts(m)||'groupContig' in opts(m)).toBe(false);
    await until(()=>ev.length===2);await new Promise(r=>setTimeout(r,200));expect(ev.length).toBe(2);expect(JSON.stringify(ev.at(-1))).not.toContain('group');
  });
  it('writes groupContig to getState and the session at 2 regions, at 1 region neither',async()=>{
    const m=await mk({tracks:[{...rd,group:3001,groupContig:'chr1'}],locus:R1});await m.landed('Reads');
    const ses=()=>m.b.exportSession().tracks!.find(t=>(t as TrackConfig).name==='Reads') as unknown as Record<string,unknown>;
    expect('groupContig' in st(m.b)).toBe(false);expect('groupContig' in ses()).toBe(false);expect(ses().group).toBe(3001);
    m.b.setLoci([R1,R2]);expect(st(m.b).groupContig).toBe('chr1');expect(ses().groupContig).toBe('chr1');
  });
  it('setState with a group and no groupContig reads the contig of pane 0',async()=>{
    const m=await mk({tracks:[rd],locus:R1}),id=m.x.tracks[0].id;m.b.setLoci([R2,R1]);
    m.b.setState({v:1,locus:`${R2} ${R1}`,tracks:[{id,visible:true,height:100,group:3001} as never],highlights:[]});
    const h=holdFetch();m.b.setLoci([R2,R1]);m.b.setState({v:1,locus:`${R2} ${R1}`,tracks:[{id,visible:true,height:100,group:3001} as never],highlights:[]});
    await until(()=>h.length>=2);expect(grp(h,'chr2')).toBe(3001);expect(grp(h,'chr1')).toBeUndefined();
  });
  it('setState that moves pane 0 to another contig does not pin the contig it leaves',async()=>{
    const m=await mk({tracks:[rd],locus:R1}),id=m.x.tracks[0].id;
    m.b.setState({v:1,locus:R2,tracks:[{id,visible:true,height:100,group:3001} as never],highlights:[]});
    expect(opts(m)).toMatchObject({group:3001});expect(opts(m).groupContig).toBeUndefined();
    m.b.setState({v:1,locus:R1,tracks:[{id,visible:true,height:100,group:3001,groupContig:'chr1'} as never],highlights:[]});
    m.b.setState({v:1,locus:R2,tracks:[{id,visible:true,height:100,group:3001,groupContig:'chr1'} as never],highlights:[]});
    expect('group' in opts(m)).toBe(false);
  });
  it('setState with an empty or blank locus keeps the regions and emits one state event',async()=>{
    const m=await mk({tracks:[rd],locus:R1});m.b.setLoci([R1,R2]);const l=m.b.getLoci(),s=m.b.getState(),ev:unknown[]=[];m.b.on('state',x=>ev.push(x));
    for(const locus of ['','   ']){const n=ev.length;m.b.setState({...s,locus});expect(m.b.getLoci()).toEqual(l);expect(ev.length).toBe(n+1);}
  });
});

describe('setState with a bad token',()=>{
  it('keeps the old regions, throws nothing and emits one state event',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000'});m.b.setLoci([A,B]);const l=m.b.getLoci(),s=m.b.getState(),ev:unknown[]=[];m.b.on('state',x=>ev.push(x));
    expect(()=>m.b.setState({...s,locus:'chr1:1-100 zz'})).not.toThrow();
    expect(m.b.getLoci()).toEqual(l);expect(m.x.panes).toHaveLength(2);expect(ev).toHaveLength(1);expect(m.b.getState().locus).toBe(s.locus);
  });
});

describe('a lookup that a later Enter passed',()=>{
  const NM=H+'names.tsv.bgz',rec=(name:string,contig:string,start:number,end:number):NameRec=>({name,contig,start,end,type:'gene',file:'genes.gff3.gz'});
  const field=(root:HTMLElement)=>root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
  const enter=(i:HTMLInputElement,t:string)=>{i.focus();i.value=t;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));};
  it('a second Enter before the first lookup ends: only the second lands, and the first looks up nothing more',async()=>{
    const n=writeNames([rec('GB','chr2',100,300)]),f=globalThis.fetch,idx=new TextEncoder().encode(n.idx);
    vi.stubGlobal('fetch',(u:string,i?:RequestInit)=>{const k=String(u);const b=k===NM?n.data:k===NM+'.idx'?idx:undefined;if(!b)return f(u,i);
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(i?.headers).get('Range')||'');if(!m)return Promise.resolve(new Response(b as BlobPart,{status:200}));
      const s=+m[1],e=Math.min(+m[2]+1,b.length);return Promise.resolve(new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}}));});
    const {b,root}=await mk({names:NM}),real=b.search.bind(b),held:(()=>void)[]=[];let calls=0;
    // The first lookup waits for the test; every later one runs.
    const spy=vi.spyOn(b,'search').mockImplementation((q,l)=>calls++?real(q,l):new Promise(ok=>held.push(()=>ok(real(q,l)))));
    const before=b.getLoci(),i=field(root);
    enter(i,'zq zr');await until(()=>held.length);expect(spy).toHaveBeenCalledTimes(1);
    enter(i,'GB');await until(()=>b.getLoci()[0].contig==='chr2');expect(b.getLoci()).toEqual([{contig:'chr2',start:100,end:300}]);expect(before[0].contig).toBe('chr1');
    const n2=spy.mock.calls.length;held.splice(0).forEach(g=>g());await new Promise(r=>setTimeout(r,100));
    expect(spy).toHaveBeenCalledTimes(n2);expect(b.getLoci()).toEqual([{contig:'chr2',start:100,end:300}]);
  });
});

describe('locus text cap and region names',()=>{
  const cap=(n:number,len:number)=>`${n} regions need ${len.toLocaleString('en-US')} characters of locus text; a link holds at most ${MAXTEXT.toLocaleString('en-US')}. Close a region or open fewer.`;
  const LS={assembly:{chromSizes:H+'long.sizes'}};
  it('refuses regions whose widest locus text passes MAXTEXT characters and keeps the old regions',async()=>{
    const ns=Array.from({length:PANES_MAX},(_,i)=>'c'+'x'.repeat(299)+i);sizes(ns.map(n=>n+'\t10000').join('\n'));
    const {b}=await mk(LS);const before=b.getLoci();
    expect(()=>b.setLoci(ns)).toThrow(cap(PANES_MAX,PANES_MAX*(300+':10,000-10,000'.length)+PANES_MAX-1+PANES_MAX));expect(b.getLoci()).toEqual(before);
  });
  it('goToHit refuses to move a region to a contig that takes the text past MAXTEXT',async()=>{
    const ln=(i:number)=>'L'+String(i).repeat(399),B1='B'.repeat(400),L=[0,1,2,3,4].map(ln);sizes(['chr1\t10000','chr2\t10000',...L,B1].map(x=>x.includes('\t')?x:x+'\t10000').join('\n'));
    const {b,x,root}=await mk(LS);b.setLoci([L[0],'chr1:1-100',L[1],L[2],L[3],L[4],'chr2:1-100','chr1:1-100']);expect(b.getLoci()).toHaveLength(PANES_MAX);
    const before=b.getLoci();x.active=1;
    expect(await b.goToHit({name:'H',type:'gene',contig:B1,start:1,end:50})).toBeUndefined();
    expect(b.getLoci()).toEqual(before);expect(root.querySelector('.ak-sr')!.textContent).toBe(cap(PANES_MAX,6*(400+':10,000-10,000'.length)+2*'chr1:10,000-10,000'.length+PANES_MAX-1));
  });
  it('a link whose regions pass the widest text opens its first region alone',async()=>{
    const ns=Array.from({length:PANES_MAX},(_,i)=>'c'+'x'.repeat(289)+i);sizes(ns.map(n=>n+'\t10000').join('\n'));
    const locus=ns.map(n=>n+':1-100').join(' ');expect(locus.length).toBeLessThan(MAXTEXT);
    const {b}=await mk({...LS,state:{v:1,locus,tracks:[],highlights:[]}});
    expect(b.getLoci()).toEqual([{contig:ns[0],start:1,end:100}]);
  });
  it('the most regions of 250-character contig names survive pans and setState(getState())',async()=>{
    const ns=Array.from({length:PANES_MAX},(_,i)=>'c'+'x'.repeat(248)+i);sizes(ns.map(n=>n+'\t10000').join('\n'));
    const {b,x}=await mk(LS);b.setLoci(ns.map(n=>n+':1-100'));expect(b.getLoci()).toHaveLength(PANES_MAX);
    for(let i=0;i<PANES_MAX;i++){x.active=i;(b as unknown as {setView(v:unknown,p:unknown):void}).setView(pan(x.panes[i].view,0.5,10000,800),x.panes[i]);}
    const l=b.getLoci();expect(l.every(q=>q.start>1)).toBe(true);b.setState(b.getState());expect(b.getLoci()).toEqual(l);
  });
  const head=(x:In)=>x.panes[0].head!.children[0].children[0].textContent;
  it('a coordinate move at 1 region clears the name of the region',async()=>{
    const {b,x}=await mk();await b.goToHit({name:'U6',type:'gene',contig:'chr1',start:10,end:50});
    b.setLocus('chr1:100-200');b.setLoci([...b.getLoci(),'chr2:1-100']);expect(head(x)).toBe('chr1:100-200');
  });
  it('an echo of the same locus at 1 region keeps the name',async()=>{
    const {b,x}=await mk();await b.goToHit({name:'U6',type:'gene',contig:'chr1',start:10,end:50});
    b.setLocus(b.getLocus());b.setLoci([...b.getLoci(),'chr2:1-100']);
    // The header row draws on a frame after the second region opens; the text is read when it holds the name.
    await until(()=>x.panes[0].head?.children[0]?.children[0]?.textContent?.startsWith('U6'));expect(head(x)).toBe('U6');
  });
});
