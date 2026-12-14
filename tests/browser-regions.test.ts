// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser,type Locus} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {drawRuler} from '../src/browser/draw/ruler';
import type {Cyto} from '../src/browser/cytobands';
import type {Cell,Pane} from '../src/browser/pane';
import type {TrackConfig} from '../src/browser/types';
vi.mock('../src/browser/draw/ruler',async orig=>{const m=await orig<typeof import('../src/browser/draw/ruler')>();return {...m,drawRuler:vi.fn(m.drawRuler)};});
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',H='https://h.test/';
type Call=[string,unknown[]];
let made:{b:GenomeBrowser;el:HTMLElement}[]=[],W=870,logs=new Map<HTMLCanvasElement,Call[]>(),resize:(()=>void)[]=[];
/** A 2D context that records every call; `log(canvas)` gives the calls of the last frame. */
const ctx=(l:Call[])=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):(...a:unknown[])=>{l.push([k,a]);},set:(t,k:string,v)=>{t[k]=v;return true;}});
const log=(cv:HTMLCanvasElement):Call[]=>{const l=logs.get(cv)??[];return l.slice(l.map(x=>x[0]).lastIndexOf('setTransform'));};
const moves=(cv:HTMLCanvasElement)=>log(cv).filter(x=>x[0]==='translate').map(x=>x[1][0]),clips=(cv:HTMLCanvasElement)=>log(cv).filter(x=>x[0]==='rect').map(x=>x[1][2]);
beforeEach(()=>{
  W=870;logs=new Map();resize=[];vi.mocked(drawRuler).mockClear();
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
    const nine=Array.from({length:9},(_,i)=>`chr1:${i+1}-${i+100}`);
    expect(()=>b.setLoci(nine)).toThrow(new Error('At most 8 regions; remove 1.'));
    expect(()=>b.setLoci([...nine,'zz','zz','zz'])).toThrow(new Error('At most 8 regions; remove 4.'));
    expect(()=>b.setLoci([A,'zz'])).toThrow(new Error('zz is not a contig or a name; 1 of 2 regions found.'));
    expect(()=>b.setLoci([A,{contig:'nope',start:1,end:2},B,'zz'])).toThrow(new Error('nope is not a contig or a name; 2 of 4 regions found.'));
    expect(()=>b.setLoci(['zz'])).toThrow(new Error('No contig or feature named zz'));
    expect(()=>b.setLoci(['zz',{contig:'yy',start:1,end:2}])).toThrow(new Error('No contig or feature named zz yy'));
    expect(seen).toEqual([]);expect(x.panes).toHaveLength(1);expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:4000}]);
    // A name a shown track holds resolves as in `setLocus`.
    b.setLoci(['gene1_0',B]);expect(b.getLoci()).toEqual([{contig:'chr1',start:500,end:3414},L2]);
    b.setLoci(nine.slice(0,8));expect(x.panes).toHaveLength(8);for(const t of x.tracks)expect(t.cells).toHaveLength(8);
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
    // A list that keeps the views and drops the name shows the locus.
    W=870;for(const f of resize)f();expect(spans(c[1])).toEqual(['gene1_0','chr1:500-3,414']);b.setLoci(['chr1:101-900','chr1:500-3,414']);expect(spans(c[1])).toEqual(['chr1:500-3,414','']);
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
    expect(z.b.getLoci()).toEqual(want);expect(z.x.head.style.height).toBe('64px');expect(clips(z.x.head).map(w=>Math.round(w as number))).toEqual([285,285,285]);
    expect(cells(z.$$).map(e=>e.textContent)).toEqual([A,B,C3]);
  });
});
