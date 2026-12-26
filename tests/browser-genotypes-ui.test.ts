// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import '../src/genome-browser-element';
import type {MsaBrowserElement} from '../src/genome-browser-element';
import {BrowserWorker} from '../src/browser/worker-client';
import {CanvasPainter} from '../src/browser/painter';
import {LIGHT} from '../src/browser/colors';
import {decodeGT} from '../src/formats/gt';
import {GT_WORDS} from '../src/browser/draw/genotypes';
import {variantKey} from '../src/browser/host-util';
import type {TrackView} from '../src/browser/track-view';
import type {VariantData} from '../src/browser/data/types';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/',GT=['gt/gt.vcf.gz','gt/gt.vcf.gz.tbi','gt/gt.vcf','gt/none.vcf'];
let W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[],fetched=0;
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  fetched=0;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    fetched++;const n=String(url).replace(H,'').replace(/\?.*$/,'');if(n!=='ref.2bit'&&!GT.includes(n))return new Response('',{status:404});
    const b=raw(n),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
type In={tracks:TrackView[];panes:{view:unknown}[];colors:typeof LIGHT;setOptions(tv:TrackView,p:object):void;setTheme(t:string):void;box(p:unknown):{left:number;width:number}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,x=b as unknown as In;
  const tv=(name:string)=>x.tracks.find(t=>t.name===name)!,track=(name:string)=>tv(name).el;
  return {b,el,root,x,tv,track};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const gt={url:H+'gt/gt.vcf.gz',name:'Cohort',genotypes:true},L1='chr1:1-12000';
const data=(t:TrackView,i=0)=>{const d=t.cells[i].last;return d?.type==='variant'?d:undefined;};
const loaded=(t:TrackView,i=0)=>until(()=>data(t,i)?.gt?.n===12&&t.cells[i].drawn?.gtv);
const lines=(f:string)=>readFileSync(dir+f,'utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split('\t'));
const R=[5,4,2,0,1,3];
const rows=lines('gt/gt.vcf'),byId=(id:string)=>rows.find(r=>r[2]===id)!;
const classes=(id:string)=>byId(id).slice(9).map(f=>decodeGT(f.split(':')[0])&7);
const ranked=(cls:number[])=>[...cls.keys()].sort((a,b)=>R[cls[a]]-R[cls[b]]||a-b);
/** The CSS px column of record `id` and the y of listed row `r`, from the last drawing. */
const at=(t:TrackView,id:string,r:number,i=0)=>{
  const d=data(t,i)!,k=t.cells[i],g=k.gt!,w=k.drawn!.gtv!,rec=d.records.findIndex(q=>q.id===id);let c=-1;
  for(let j=0;j<g.cols&&c<0;j++)for(let q=0;q<g.len[j];q++)if(g.list[j*8+q]===rec){c=j;break;}
  expect(c,id).toBeGreaterThanOrEqual(0);return {x:c+0.5,y:22+(r-w.first)*w.rh+w.rh/2};
};
const click=(t:TrackView,id:string,r:number,i=0,left=0)=>{const p=at(t,id,r,i),body=t.body;ptr(body,'pointerdown',{x:left+p.x,y:p.y});ptr(body,'pointerup',{x:left+p.x,y:p.y});};

describe('genotype rows in the view',()=>{
  it('draws the rows of a genotype track and leaves options alone',async()=>{
    const px=vi.spyOn(CanvasPainter.prototype,'pixels'),{b,x,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    expect(data(t)!.gt!.n).toBe(12);const before=Object.keys(t.options).sort(),opts=JSON.stringify(t.options);
    px.mockClear();b.setSize('compact');await frame();expect(px).toHaveBeenCalledTimes(1);
    b.genotypeView(t.id,{sort:'name',filter:'ZZ'});expect(Array.from(t.gtOrder!)).toEqual([0,1]);expect(t.gtRow).toBe(0);expect(t.gtCursor).toBe(0);
    expect(Object.keys(t.options).sort()).toEqual(before);expect(JSON.stringify(t.options)).toBe(opts);expect(x.tracks).toContain(t);
    expect(JSON.stringify(b.getState())).not.toMatch(/ZZ|SENTINEL/);
  });
  it('does nothing on a track without genotypes or an unknown id',async()=>{
    const {b,tv}=await mk({tracks:[{...gt,genotypes:undefined}],locus:L1}),t=tv('Cohort');await until(()=>data(t));
    b.genotypeView(t.id,{sort:'name',filter:'x'});b.genotypeView('nope',{sort:'name'});expect([t.gtSort,t.gtFilter,t.gtOrder]).toEqual(['file','',undefined]);
  });
  it('cuts the filter to 100 characters',async()=>{
    const {b,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);b.genotypeView(t.id,{filter:'S'.repeat(150)});expect(t.gtFilter).toHaveLength(100);expect(t.gtOrder!.length).toBe(0);
  });
  it('lists the seen classes in the legend',async()=>{
    const {b,tv,root}=await mk({tracks:[gt],locus:'chr1:1-3000'}),t=tv('Cohort');await loaded(t);
    const words=['no call','hom ref','het ref/alt','hom alt','het alt/alt','partial call'],labels=()=>[...root.querySelectorAll('[data-tag]')].map(e=>e.textContent!).filter(s=>words.includes(s));
    await until(()=>labels().length);expect(labels().sort()).toEqual(['hom alt','hom ref','het ref/alt','no call'].sort());
    const ks=t.legend(LIGHT).filter(k=>typeof k!=='string');expect(ks.find(k=>(k as {label:string}).label==='no call')).toMatchObject({color:LIGHT.bg,mark:'box'});
    expect(ks.find(k=>(k as {label:string}).label==='hom alt')).toMatchObject({color:LIGHT.gt.alt});
    b.setLocus('chr1:12001-20000');await until(()=>data(t)!.gt!.seen&32);await until(()=>labels().length===6);expect(labels().sort()).toEqual([...words].sort());
  });
  it('clicks a cell: selection, cursor and detail',async()=>{
    const {b,root,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort'),sel:{trackId:string;item:{kind:string;record:{id:string}}}[]=[];b.on('select',v=>sel.push(v as never));await loaded(t);
    click(t,'g03',3);await panelLoaded();await until(()=>sel.length);
    expect(sel[0].item.kind).toBe('variant');expect(variantKey(sel[0].item.record as never)).toBe('4000:A:C,G');
    expect(Object.keys(sel[0])).toEqual(['trackId','item']);expect('sample' in sel[0].item).toBe(false);
    expect(t.gtCursor).toBe(3);expect(root.querySelector('.ak-detail')).not.toBeNull();
  });
  it('resorts on a new selection under sort by call',async()=>{
    const {b,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);b.genotypeView(t.id,{sort:'call'});await frame();
    expect(Array.from(t.gtOrder!)).toEqual([...Array(12).keys()]);
    click(t,'g00',2);await panelLoaded();await until(()=>t.gtOrder!.join()===ranked(classes('g00')).join());
    expect(Array.from(t.gtOrder!)).toEqual(ranked(classes('g00')));expect(t.gtOrder![t.gtCursor]).toBe(2);
    click(t,'g01',5);await until(()=>Array.from(t.gtOrder!).join()===ranked(classes('g01')).join());
    const w=t.cells[0].drawn!.gtv!;expect(t.gtOrder![t.gtCursor]).toBe(ranked(classes('g00')).at(5));expect(t.gtCursor).toBeGreaterThanOrEqual(w.first);expect(t.gtCursor).toBeLessThan(w.first+12);
  });
  it('keeps file order without a selection in the pane (Review Focus 4)',async()=>{
    const {b,x,tv,track,root}=await mk({tracks:[gt],locus:'chr1:1-6000 chr1:6001-12000'}),t=tv('Cohort');await loaded(t,0);await loaded(t,1);
    b.genotypeView(t.id,{sort:'call'});await frame();const note='Select a variant to sort by its calls';
    expect(root.textContent).toContain(note);
    click(t,'g07',3,1,x.box(x.panes[1]).left);await panelLoaded();await until(()=>t.gtOrder!.join()===ranked(classes('g07')).join());
    expect(Array.from(t.gtOrder!)).toEqual(ranked(classes('g07')));expect(root.textContent).not.toContain(note);
    key(track('Cohort'),',');await until(()=>Array.from(t.gtOrder!).join()===[...Array(12).keys()].join());expect(root.textContent).toContain(note);
  });
  it('keeps file order when . leaves the selection in an inactive region (Review Focus 4)',async()=>{
    const {b,x,tv,track,root}=await mk({tracks:[gt],locus:'chr1:1-6000 chr1:6001-12000'}),t=tv('Cohort'),act=()=>(x as unknown as {active:number}).active;await loaded(t,0);await loaded(t,1);
    const note='Select a variant to sort by its calls',file=[...Array(12).keys()].join();
    click(t,'g00',2);await panelLoaded();await until(()=>t.gtCursor===2);expect(act()).toBe(0);
    key(track('Cohort'),'.');await until(()=>act()===1);
    b.genotypeView(t.id,{sort:'call'});await until(()=>root.textContent!.includes(note));expect(Array.from(t.gtOrder!).join()).toBe(file);
    key(track('Cohort'),',');await until(()=>act()===0&&t.gtOrder!.join()===ranked(classes('g00')).join());await until(()=>!root.textContent!.includes(note));
    key(track('Cohort'),'.');await until(()=>Array.from(t.gtOrder!).join()===file);await until(()=>root.textContent!.includes(note));
  });
  it('clamps the rows when the height changes (Review Focus 3)',async()=>{
    const px=vi.spyOn(CanvasPainter.prototype,'pixels'),{tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    t.gtRow=10;t.setHeight(1000);await until(()=>t.gtRow===0);expect(t.gtRow).toBe(0);
    const o=await mk({tracks:[{...gt,arcs:'on'}],locus:L1}),u=o.tv('Cohort');await loaded(u);
    px.mockClear();u.setHeight(50);await frame();await frame();await frame();expect(px).not.toHaveBeenCalled();expect(u.gtRow).toBe(0);
  });
  it('redraws in dark tokens without a fetch (Review Focus 5)',async()=>{
    const px=vi.spyOn(CanvasPainter.prototype,'pixels'),{x,root,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    const has=(c:string)=>{const m=px.mock.calls.at(-1)?.[6] as Uint8ClampedArray|undefined;if(!m)return false;const r=parseInt(c.slice(1,3),16),g=parseInt(c.slice(3,5),16),b=parseInt(c.slice(5,7),16);for(let i=0;i<m.length;i+=4)if(m[i]===r&&m[i+1]===g&&m[i+2]===b&&m[i+3]===255)return true;return false;};
    await frame();const n=fetched;expect(has('#112233')).toBe(false);
    px.mockClear();root.style.setProperty('--ak-gt-het','#112233');x.setTheme('dark');await until(()=>px.mock.calls.length);expect(has('#112233')).toBe(true);expect(fetched).toBe(n);
  });
  it('refetches on genotypes and only redraws on sampleHeight',async()=>{
    const f=vi.spyOn(BrowserWorker.prototype,'fetch'),{x,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    f.mockClear();x.setOptions(t,{genotypes:false});await until(()=>f.mock.calls.length&&!t.loading);expect(f).toHaveBeenCalledTimes(1);
    f.mockClear();x.setOptions(t,{genotypes:true});await until(()=>f.mock.calls.length&&!t.loading&&data(t)?.gt);expect(f).toHaveBeenCalledTimes(1);
    f.mockClear();x.setOptions(t,{sampleHeight:4});await frame();await frame();expect(f).not.toHaveBeenCalled();expect(t.cells[0].drawn!.gtv!.rh).toBe(4);
  });
  it('emits gtNone once on a file without samples',async()=>{
    const errs:{message:string}[]=[],el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,...SEQ,tracks:[{url:H+'gt/none.vcf',name:'None',genotypes:true}],locus:'chr1:1-12000'});made.push({b,el});b.on('error',e=>errs.push(e));
    const t=(b as unknown as In).tracks.find(x=>x.name==='None')!;await until(()=>t.info&&data(t));await frame();
    expect(errs.filter(e=>/Genotypes of none\.vcf/.test(e.message))).toHaveLength(1);
    b.setLocus('chr1:2001-9000');await frame();await frame();expect(errs.filter(e=>/Genotypes of none\.vcf/.test(e.message))).toHaveLength(1);
  });
  it('reaches genotypeView through the element (R2)',async()=>{
    const el=document.createElement('msa-browser') as MsaBrowserElement,ready=vi.fn();el.addEventListener('browser-ready',ready);
    el.config={worker:false,...SEQ,tracks:[gt],locus:L1};document.body.append(el);await vi.waitFor(()=>expect(ready).toHaveBeenCalled(),{timeout:4000});
    expect(typeof el.browser!.genotypeView).toBe('function');el.remove();
  });
  it('labels the track with its sample count and shows the notes',async()=>{
    const {b,tv,root,track}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    expect(track('Cohort').getAttribute('aria-label')).toBe('Cohort track, 12 samples');
    b.genotypeView(t.id,{filter:'nobody'});await until(()=>root.textContent!.includes('No sample name holds "nobody"'));expect(t.gtOrder!.length).toBe(0);expect(t.gtRow).toBe(0);
  });
  it('shows no GT field in view',async()=>{
    const {root,tv}=await mk({tracks:[{url:H+'gt/gt.vcf.gz',name:'Cohort',genotypes:true}],locus:'chr1:31900-32100'}),t=tv('Cohort');
    await until(()=>(data(t) as VariantData|undefined)?.gt?.none);await until(()=>root.textContent!.includes('No GT field in view'));
  });
});

describe('genotype rows input',()=>{
  const wheel=(el:Element,dy:number,y=24,o:WheelEventInit={})=>{const e=new WheelEvent('wheel',{deltaY:dy,clientX:5,clientY:y,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
  const sr=(root:HTMLElement)=>root.querySelector('.ak-sr')!.textContent!;
  const comma=(n:string)=>Number(n).toLocaleString('en-US');
  /** 1 px rows under a 30 px track: 8 of the 12 samples show. */
  async function small(config:BrowserConfig={tracks:[gt],locus:L1}){
    const m=await mk(config),t=m.tv('Cohort');await loaded(t);m.x.setOptions(t,{sampleHeight:1});t.setHeight(30);await until(()=>t.cells[0].drawn?.gtv?.rh===1);return {...m,t};
  }
  it('scrolls rows by wheel and passes the wheel at an end',async()=>{
    const {t}=await small();expect(t.gtRow).toBe(0);
    let e=wheel(t.body,3);expect(t.gtRow).toBe(3);expect(e.defaultPrevented).toBe(true);
    e=wheel(t.body,3);expect(t.gtRow).toBe(4);expect(e.defaultPrevented).toBe(true);
    e=wheel(t.body,3);expect(t.gtRow).toBe(4);expect(e.defaultPrevented).toBe(false);
    e=wheel(t.body,-8);expect(t.gtRow).toBe(0);expect(e.defaultPrevented).toBe(true);
    e=wheel(t.body,-1);expect(e.defaultPrevented).toBe(false);
    e=wheel(t.body,3,10);expect(e.defaultPrevented).toBe(false);expect(t.gtRow).toBe(0);
    e=wheel(t.el,3);expect(e.defaultPrevented).toBe(false);expect(t.gtRow).toBe(0);
    e=wheel(t.body,3,24+9);expect(e.defaultPrevented).toBe(false);expect(t.gtRow).toBe(0);
  });
  it('moves the cursor by keys and passes them at an end',async()=>{
    const {b,t}=await small(),k=(n:string)=>key(t.el,n);expect(t.gtCursor).toBe(-1);
    expect(k('ArrowDown').defaultPrevented).toBe(true);expect(t.gtCursor).toBe(0);
    b.genotypeView(t.id,{});expect(t.gtCursor).toBe(0);k('ArrowDown');k('ArrowDown');expect(t.gtCursor).toBe(2);
    expect(k('End').defaultPrevented).toBe(true);expect(t.gtCursor).toBe(11);expect(t.gtRow).toBe(4);
    expect(k('ArrowDown').defaultPrevented).toBe(false);expect(t.gtCursor).toBe(11);
    expect(k('Home').defaultPrevented).toBe(true);expect(t.gtCursor).toBe(0);expect(t.gtRow).toBe(0);
    expect(k('ArrowUp').defaultPrevented).toBe(false);
    k('PageDown');expect(t.gtCursor).toBe(7);k('PageDown');expect(t.gtCursor).toBe(11);k('PageUp');expect(t.gtCursor).toBe(4);
    expect(key(t.el,'ArrowDown',{ctrlKey:true}).defaultPrevented).toBe(false);
  });
  it('keeps Alt with the arrows for moving tracks and lists the keys',async()=>{
    const {t}=await small();expect(t.el.getAttribute('aria-keyshortcuts')).toBe('ArrowUp ArrowDown PageUp PageDown Home End s');
    key(t.el,'ArrowDown',{altKey:true});expect(t.gtCursor).toBe(-1);
  });
  it('cycles the sort with s and resets the rows',async()=>{
    const {t,root}=await small();t.gtRow=3;
    expect(key(t.el,'s').defaultPrevented).toBe(true);expect(t.gtSort).toBe('name');expect(t.gtRow).toBe(0);expect(t.gtCursor).toBe(0);expect(sr(root)).toBe('Genotypes of Cohort: rows 1 to 8 of 12 samples, sorted by name');
    key(t.el,'s');expect(t.gtSort).toBe('call');key(t.el,'s');expect(t.gtSort).toBe('file');expect(sr(root)).toContain('sorted by file order');
  });
  it('says the cursor sample',async()=>{
    const {t,root}=await small(),names=t.info!.samples!;
    key(t.el,'ArrowDown');key(t.el,'ArrowDown');expect(sr(root)).toBe(`${names[1]}, sample 2 of 12`);
    click(t,'g00',2);await panelLoaded();await until(()=>t.gtCursor===2);const r=byId('g00'),cls=GT_WORDS[classes('g00')[1]];
    key(t.el,'ArrowUp');expect(t.gtCursor).toBe(1);expect(sr(root)).toBe(`${names[1]}, ${cls}, chr1:${comma(r[1])}, sample 2 of 12`);
    key(t.el,'Enter');expect(sr(root)).toBe(`${names[1]}, ${cls}, chr1:${comma(r[1])} ${r[3]}>${r[4]}`);
  });
  it('drags the scrollbar and keeps it off the lane drag',async()=>{
    const {t,x}=await small(),bar=t.body.querySelector<HTMLElement>('.ak-gtbar')!;expect(bar).not.toBeNull();expect(bar.hidden).toBe(false);expect(bar.getAttribute('aria-hidden')).toBe('true');
    const v=JSON.stringify(x.panes[0].view);ptr(bar,'pointerdown',{x:5,y:22});expect(t.gtRow).toBe(0);
    ptr(bar,'pointermove',{x:60,y:26});expect(Math.abs(t.gtRow-2)).toBeLessThanOrEqual(1);ptr(bar,'pointermove',{x:90,y:40});expect(t.gtRow).toBe(4);
    ptr(bar,'pointerup',{x:90,y:40});ptr(bar,'pointermove',{x:200,y:22});expect(t.gtRow).toBe(4);expect(JSON.stringify(x.panes[0].view)).toBe(v);
  });
  it('hides the scrollbar when every row shows',async()=>{
    const {t}=await small();t.setHeight(60);await until(()=>t.body.querySelector<HTMLElement>('.ak-gtbar')!.hidden);
  });
  it('does nothing on zero listed rows (Review Focus 2)',async()=>{
    const {b,t}=await small();b.genotypeView(t.id,{filter:'nobody'});expect(t.gtOrder!.length).toBe(0);
    for(const k of ['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'])expect(key(t.el,k).defaultPrevented).toBe(false);
    expect(wheel(t.body,3).defaultPrevented).toBe(false);expect(t.gtRow).toBe(0);expect(t.gtCursor).toBe(0);
  });
  it('gives density no scrollbar, wheel or keys',async()=>{
    const {t,x,root}=await small({tracks:[{...gt,mode:'density'}],locus:L1}),names=t.info!.samples!;
    await until(()=>data(t)?.density);expect(t.cells[0].gt).toBeUndefined();
    const off=()=>{
      expect(t.body.querySelector<HTMLElement>('.ak-gtbar')?.hidden??true).toBe(true);expect(t.el.hasAttribute('aria-keyshortcuts')).toBe(false);
      expect(wheel(t.body,3).defaultPrevented).toBe(false);expect(t.gtRow).toBe(0);
      for(const k of ['ArrowDown','ArrowUp','PageDown','PageUp','Home','End','s'])expect(key(t.el,k).defaultPrevented,k).toBe(false);
      expect(t.gtCursor).toBe(-1);expect(t.gtSort).toBe('file');for(const nm of names)expect(sr(root)).not.toContain(nm);
    };
    off();
    x.setOptions(t,{mode:'expanded'});await until(()=>t.cells[0].gt);
    expect(t.body.querySelector<HTMLElement>('.ak-gtbar')!.hidden).toBe(false);expect(t.el.getAttribute('aria-keyshortcuts')).toBe('ArrowUp ArrowDown PageUp PageDown Home End s');
    expect(wheel(t.body,3).defaultPrevented).toBe(true);expect(t.gtRow).toBe(3);
    x.setOptions(t,{mode:'density'});await until(()=>data(t)?.density&&!t.cells[0].gt);t.gtRow=0;off();
  });
  it('leaves a track without genotypes alone',async()=>{
    const {t}=await mk({tracks:[{...gt,genotypes:undefined}],locus:L1}).then(m=>({t:m.tv('Cohort')}));await until(()=>data(t));
    expect(key(t.el,'ArrowDown').defaultPrevented).toBe(false);expect(key(t.el,'s').defaultPrevented).toBe(false);expect(wheel(t.body,3).defaultPrevented).toBe(false);
    expect(t.el.hasAttribute('aria-keyshortcuts')).toBe(false);expect(t.body.querySelector('.ak-gtbar')).toBeNull();
  });
});

describe('genotype menu and detail',()=>{
  const off={...gt,genotypes:undefined},L2='chr1:30001-32000';
  const openMenu=async(t:TrackView)=>{t.el.querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return t.el.ownerDocument.querySelector<HTMLElement>(`[role=dialog][aria-label="${t.name} track menu"]`)!;};
  const boxes=(m:HTMLElement)=>[...m.querySelectorAll<HTMLElement>('[role=checkbox]')],groups=(m:HTMLElement)=>[...m.querySelectorAll('[role=radiogroup]')].map(g=>g.getAttribute('aria-label'));
  const radio=(m:HTMLElement,g:string,v:string)=>m.querySelector<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [data-value="${v}"]`)!;
  const detailText=(root:HTMLElement)=>root.querySelector('.ak-detail')?.textContent??'';
  it('shows the genotype rows of the variant menu',async()=>{
    const {b,tv}=await mk({tracks:[off],locus:L1}),t=tv('Cohort');await until(()=>data(t)&&t.info?.samples?.length);
    const m=await openMenu(t);expect(boxes(m).map(x=>x.textContent)).toEqual(['Genotypes']);expect(groups(m)).toEqual(['Arcs']);
    boxes(m)[0].click();await until(()=>t.options.genotypes);expect(groups(m)).toEqual(['Arcs','Sample height','Sort samples']);
    expect(m.querySelector<HTMLInputElement>('input[aria-label="Filter samples"]')!.getAttribute('maxlength')).toBe('100');
    expect([...m.querySelectorAll('[role=radiogroup][aria-label="Sample height"] [role=radio]')].map(x=>x.textContent)).toEqual(['Auto','8 px','4 px','1 px']);
    expect([...m.querySelectorAll('[role=radiogroup][aria-label="Sort samples"] [role=radio]')].map(x=>x.textContent)).toEqual(['File order','Name','Call at the selected variant']);
    await loaded(t);const keys=Object.keys(t.options).sort(),spy=vi.spyOn(b,'genotypeView');
    radio(m,'Sort samples','name').click();expect(spy).toHaveBeenCalledWith(t.id,{sort:'name'});expect(t.gtSort).toBe('name');expect(radio(m,'Sort samples','name').getAttribute('aria-checked')).toBe('true');
    const f=m.querySelector<HTMLInputElement>('input[aria-label="Filter samples"]')!;f.value='S03';f.dispatchEvent(new Event('change'));
    expect(t.gtFilter).toBe('S03');expect(Array.from(t.gtOrder!)).toEqual([2]);expect(Object.keys(t.options).sort()).toEqual(keys);expect(JSON.stringify(b.getState())).not.toMatch(/S03/);
    radio(m,'Sample height','4').click();expect(t.options.sampleHeight).toBe(4);radio(m,'Sample height','auto').click();expect('sampleHeight' in t.options).toBe(false);
    boxes(m)[0].click();await until(()=>!t.options.genotypes);expect(groups(m)).toEqual(['Arcs']);
  });
  it('sets the default height with the Genotypes check and keeps a dragged one',async()=>{
    const {tv}=await mk({tracks:[off],locus:L1}),t=tv('Cohort');await until(()=>data(t)&&t.info?.samples?.length);const h0=t.height,m=await openMenu(t),c=boxes(m)[0];
    c.click();expect(t.height).toBe(h0+160);c.click();expect(t.height).toBe(h0);c.click();t.setHeight(120);c.click();expect(t.height).toBe(120);
  });
  it('offers no Genotypes check on a VCF without sample columns',async()=>{
    const {tv}=await mk({tracks:[{url:H+'gt/none.vcf',name:'None'}],locus:L1}),t=tv('None');await until(()=>data(t)&&t.info);expect(boxes(await openMenu(t))).toHaveLength(0);
  });
  it('opens the Sample section of the clicked sample',async()=>{
    const {root,tv}=await mk({tracks:[gt],locus:L2}),t=tv('Cohort'),sel:{item:object}[]=[];await loaded(t);
    (root as unknown as {__:1}).__=1;click(t,'gtnot1st',3);await panelLoaded();await until(()=>/Sample S04/.test(detailText(root)));
    const txt=detailText(root);expect(txt).not.toContain('Samples, as given');expect(txt).not.toContain('Click a sample row');
    const sec=[...root.querySelectorAll('.ak-detail tr')].map(r=>[...r.children].map(c=>c.textContent));
    expect(sec).toContainEqual(['AD','8,1,0','Allele depth']);expect(sec).toContainEqual(['GT','1|0','Genotype']);expect(sec.map(r=>r[0]).filter(k=>k==='AD'||k==='GT')).toEqual(['AD','GT']);
    expect(root.querySelector('.ak-detail code')).not.toBeNull();void sel;
  });
  it('keeps the select item as it was',async()=>{
    const {b,tv}=await mk({tracks:[gt],locus:L2}),t=tv('Cohort'),sel:{item:Record<string,unknown>}[]=[];b.on('select',v=>sel.push(v as never));await loaded(t);
    click(t,'gtnot1st',3);await panelLoaded();await until(()=>sel.length);expect(Object.keys(sel[0].item).sort()).toEqual(['info','kind','record']);
  });
  it('reads the prompt without a clicked sample',async()=>{
    const {root,tv}=await mk({tracks:[gt],locus:L2}),t=tv('Cohort');await loaded(t);expect(t.gtCursor).toBe(-1);
    key(t.el,'Enter');await panelLoaded();await until(()=>/Click a sample row to show its fields/.test(detailText(root)));expect(detailText(root)).not.toContain('Samples, as given');
  });
  it('keeps Samples, as given with genotypes off',async()=>{
    const {root,tv}=await mk({tracks:[off],locus:L2}),t=tv('Cohort');await until(()=>data(t)?.records.length);
    key(t.el,'Enter');await panelLoaded();await until(()=>/Samples, as given/.test(detailText(root)));expect(detailText(root)).not.toContain('Click a sample row');
  });
  it('lists the new keys and the Never line',async()=>{
    const {root}=await mk({tracks:[gt],locus:L1,hash:true});
    key(root,'?');await panelLoaded();const ks=root.querySelector('[role=dialog][aria-label="Keyboard shortcuts"]')!;
    const row=(t:string)=>[...ks.querySelectorAll('li')].find(l=>l.firstElementChild!.textContent===t)!;
    expect([...row('Move the sample cursor').querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(['↑','↓']);
    expect([...row('Move one page of samples').querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(['PageUp','PageDown']);
    expect([...row('First or last sample').querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(['Home','End']);
    expect([...row('Sort the samples').querySelectorAll('kbd')].map(k=>k.textContent)).toEqual(['s']);key(root,'Escape');
    [...root.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Share'||x.textContent==='Share')!.click();await panelLoaded();
    const sp=root.querySelector('[role=dialog][aria-label="Share this view"]')!,never=[...sp.querySelectorAll('ul')][1],items=[...never.querySelectorAll('li')].map(l=>l.textContent);
    expect(items).toEqual(['Track URLs','File names','Sample columns of VCF files','Sample names, the sample filter, the sort and the row position']);
    expect(sp.textContent).toContain('They are never in the link.');
  });
});

describe('genotype rows in an export',()=>{
  it('follows the shown order without names or filter',async()=>{
    const {b,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);
    b.genotypeView(t.id,{sort:'name',filter:'ZZ_FILTER'});b.genotypeView(t.id,{sort:'name',filter:'ZZ'});await until(()=>Array.from(t.cells[0].drawn?.gtv?.order??[]).join()==='0,1');
    const f=(b as unknown as {figure():{tracks:{name:string;gt?:{order:Int32Array;first:number;rh:number}}[]}}).figure(),g=f.tracks.find(q=>q.name==='Cohort')!.gt!;
    expect(Array.from(g.order)).toEqual(Array.from(t.gtOrder!));expect(g.first).toBe(t.gtRow);expect(g.rh).toBe(t.cells[0].drawn!.gtv!.rh);expect(Object.keys(g).sort()).toEqual(['first','order','rh']);
    b.genotypeView(t.id,{sort:'name',filter:'ZZ_FILTER'});await frame();const svg=b.exportSvg();
    expect(svg).not.toContain('ZZ_FILTER');for(const nm of t.info!.samples!)expect(svg).not.toContain(nm);
  });
  it('emits gtSvg once per export',async()=>{
    const {b,tv}=await mk({tracks:[gt],locus:L1}),t=tv('Cohort');await loaded(t);const errs:string[]=[];b.on('error',e=>errs.push(e.message));
    const free=22,n=2504,v=2000,start=Int32Array.from({length:v},(_,i)=>i*50),d={type:'variant',start:0,end:100000,truncated:false,records:[],at:{start,end:start.map(x=>x+30),cls:new Uint8Array(v)},gt:{n,rows:v,cells:Uint8Array.from({length:v*n},(_,i)=>1+i%5),seen:0}};
    const fig=(b as unknown as {figure():{tracks:Record<string,unknown>[]}}).figure(),f0=fig.tracks[0];
    vi.spyOn(b as unknown as {figure():unknown},'figure').mockReturnValue({...fig,tracks:[{...f0,name:'Cohort',h:free+n,data:d,gt:{order:Int32Array.from({length:n},(_,i)=>i),first:0,rh:1}}]} as never);
    const svg=b.exportSvg();expect(svg).toContain('Genotype rows are not in this SVG; export PNG');
    const m=errs.filter(x=>x.startsWith('Genotypes of'));expect(m).toHaveLength(1);expect(m[0]).toContain('gt.vcf.gz');b.exportSvg();expect(errs.filter(x=>x.startsWith('Genotypes of'))).toHaveLength(2);
  });
});
