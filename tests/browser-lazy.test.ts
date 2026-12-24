// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {BrowserTrackError} from '../src/formats/errors';
import type {Pane} from '../src/browser/pane';
import type {DetailFor} from '../src/browser/detail';
import {once} from '../src/browser/lazy';
import {panelLoaded,mods} from './lazy-helpers';
/** The text of a control without its key hints. */
const txt=(x:Element)=>[...x.childNodes].filter(n=>n.nodeName!=='KBD').map(n=>n.textContent).join('');
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
// Four transcripts of gene SYN4 to SYN6 on synth1, with exon and CDS children on the first.
const SYN=['##gff-version 3',
  'synth1\tsynth\tmRNA\t1206501\t1221000\t.\t-\t.\tID=SYN4-201;Parent=gene:SYN4;biotype=protein_coding',
  'synth1\tsynth\tCDS\t1206501\t1207300\t.\t-\t0\tID=cds1;Parent=SYN4-201',
  'synth1\tsynth\tCDS\t1208901\t1209051\t.\t-\t0\tID=cds2;Parent=SYN4-201',
  'synth1\tsynth\tthree_prime_UTR\t1220851\t1221000\t.\t-\t.\tID=u1;Parent=SYN4-201',
  'synth1\tsynth\tmRNA\t1206901\t1221000\t.\t-\t.\tID=SYN4-202;Parent=gene:SYN4',
  'synth1\tsynth\tmRNA\t1221901\t1223700\t.\t+\t.\tID=SYN6-AS1;Parent=gene:SYN6',
  'synth1\tsynth\tmRNA\t1224601\t1252000\t.\t+\t.\tID=SYN5-201;Parent=gene:SYN5',''].join('\n');
const BND=['##fileformat=VCFv4.2','##contig=<ID=1,length=40000>','##contig=<ID=2,length=12000>','##INFO=<ID=SVTYPE,Number=1,Type=String,Description="SV type">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO','1\t100\tbnd1\tA\tA]2:500]\t.\tPASS\tSVTYPE=BND',''].join('\n');
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','amp.bam':'amp.bam','amp.bam.csi':'amp.bam.csi','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','crlf.vcf.bgz':'crlf.vcf.bgz','crlf.vcf.bgz.tbi':'crlf.vcf.bgz.tbi','bed3.bed':'bed3.bed','chrom.sizes':'chrom.sizes','syn.sizes':te.encode('synth1\t2000000\n'),'syn.gff3':te.encode(SYN),'bnd.vcf':te.encode(BND)};W=870;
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
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const track=(name:string)=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name:string)=>track(name).querySelector('[data-sub]')!.textContent!;
  const menu=(name:string)=>$<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;
  const open=async(name:string)=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return menu(name);};
  const states:BrowserState[]=[];b.on('state',s=>states.push(s));
  return {b,el,root,$,$$,btn,track,sub,menu,open,states};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number;id?:number;pt?:string;button?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:o.button??0});
  Object.defineProperties(e,{pointerId:{value:o.id??1},pointerType:{value:o.pt??'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const bam={url:H+'reads.bam',name:'Sample A'},genes={url:H+'genes.gff3.gz',name:'Genes'},vcf={url:H+'variants.vcf',name:'Variants'},bw={url:H+'signal.bw',name:'ATAC'};
const syn={assembly:{chromSizes:H+'syn.sizes'},tracks:[{url:H+'syn.gff3',name:'Genes'}],locus:'synth1:1,204,001-1,228,000'};
const drop=(el:Element,fs:File[],type='drop')=>{
  const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{files:fs,items:fs.map(f=>({kind:'file',getAsFile:()=>f})),types:['Files']}});el.dispatchEvent(e);return e;
};
const file=(n:string,from=n)=>new File([raw(from)],n);
const ready=(sub:()=>string)=>until(()=>!/^Loading/.test(sub()));
it('opens the selector after its chunk loads, not in the click tick',async()=>{
  const {btn,$}=await mk({tracks:[genes]});btn('Tracks').click();expect($('[role=dialog][aria-label="Tracks"]')).toBeNull();await panelLoaded();expect($('[role=dialog][aria-label="Tracks"]')).not.toBeNull();
});
it('a double click loads the selector chunk once and opens one selector',async()=>{
  const {b,btn,$$}=await mk({tracks:[genes]}),f=vi.fn(()=>import('../src/browser/selector'));mods(b).selector=once(f);
  btn('Tracks').click();btn('Tracks').click();await panelLoaded();expect(f).toHaveBeenCalledOnce();expect($$('[role=dialog][aria-label="Tracks"]')).toHaveLength(1);
});
it('a rejected load emits one panelLoad error, writes its what to the live region, and each later click emits it again without a new load',async()=>{   // Review Focus 6
  const {b,btn,$,root}=await mk({tracks:[genes]}),errs:BrowserTrackError[]=[];await frame();b.on('error',e=>errs.push(e));
  let n=0;mods(b).selector=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  btn('Tracks').click();btn('Tracks').click();await panelLoaded();
  expect(errs).toHaveLength(1);expect(errs[0].code).toBe('http');expect(errs[0].message).toBe('Track selector could not load: Failed to fetch dynamically imported module');
  expect(errs[0].fix.split('\n')[0]).toBe('Check the connection to the server that serves the package files, then reload the page and open it again:');
  const say='Track selector could not load. Reload the page to try again.',line=()=>[...root.querySelectorAll<HTMLElement>('[aria-live=polite]')].find(x=>!x.classList.contains('ak-sr')&&x.id.startsWith('ak-locus-'))!;   // the toolbar status line, as browser-highlights.test.ts:216 reads it
  expect(root.querySelector('.ak-sr')!.textContent).toBe(say);expect(line().textContent).toBe(say);expect(line().hidden).toBe(false);expect($('[role=dialog]')).toBeNull();
  btn('Tracks').click();await panelLoaded();expect($('[role=dialog]')).toBeNull();expect(errs).toHaveLength(2);expect(errs[1].message).toBe(errs[0].message);expect(n).toBe(1);
});
it('with no error listener, a failed load still shows the status line and throws nothing',async()=>{   // Review Focus 6
  const {b,btn,root}=await mk({tracks:[genes]});await frame();mods(b).selector=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));
  btn('Tracks').click();await panelLoaded();expect([...root.querySelectorAll<HTMLElement>('[aria-live=polite]')].find(x=>x.id.startsWith('ak-locus-'))!.textContent).toBe('Track selector could not load. Reload the page to try again.');
});
it('destroy() during a load opens nothing and emits nothing',async()=>{
  const {b,btn,el}=await mk({tracks:[genes]}),errs:unknown[]=[];await frame();b.on('error',e=>errs.push(e));btn('Tracks').click();b.destroy();await panelLoaded();expect(el.querySelector('[role=dialog]')).toBeNull();expect(errs).toEqual([]);
});
it('the menu of a second track wins over a first menu that is still loading',async()=>{      // Review Focus 2
  const {track,$$}=await mk({tracks:[genes,bw]});track('Genes').querySelector<HTMLElement>('.ak-more')!.click();track('ATAC').querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();
  expect($$('[role=dialog]').map(x=>x.getAttribute('aria-label'))).toEqual(['ATAC track menu']);
});
it('a track removed while its menu loads opens no menu',async()=>{                           // Review Focus 1
  const {b,track,$$}=await mk({tracks:[genes]}),id=track('Genes').dataset.id!;track('Genes').querySelector<HTMLElement>('.ak-more')!.click();b.removeTrack(id);await panelLoaded();expect($$('[role=dialog]')).toHaveLength(0);
});
it('Esc during a menu load cancels it and is consumed, and the next click opens the menu',async()=>{   // Review Focus 3
  const {root,track,$$}=await mk({tracks:[genes]}),more=()=>track('Genes').querySelector<HTMLElement>('.ak-more')!;
  more().click();const e=key(root,'Escape');await panelLoaded();expect(e.defaultPrevented).toBe(true);expect($$('[role=dialog]')).toHaveLength(0);
  more().click();await panelLoaded();expect($$('[role=dialog]')).toHaveLength(1);
});
it('a menu that arrives after focus moved to the locus field still opens and takes focus',async()=>{
  const {root,track,$}=await mk({tracks:[genes]});track('Genes').querySelector<HTMLElement>('.ak-more')!.click();
  root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!.focus();await panelLoaded();expect($('[role=dialog]')!.contains(document.activeElement)).toBe(true);
});
interface TV{id:string}
interface In{panes:Pane[];tracks:TV[];dseq:number;dwait:boolean;dctx?:{f:{name:string}};hp?:unknown;bandAt(x:number,p:Pane):void;openDetail(tv:TV,it:{name:string;kind:string;start:number;end:number;di:number},focus:boolean,p:Pane):void;showDetail(tv:TV,f:DetailFor,focus:boolean,p:Pane):Promise<[unknown,number]|undefined>}
const F:DetailFor={name:'SYN4-201',what:'feature',kind:'mRNA',contig:'synth1',file:'syn.gff3',start:1206500,end:1221000,canonical:n=>n};
it('the shortcuts sheet loads after ?, and a failed load emits one panelLoad error per ? without a new load',async()=>{
  const {b,root,$}=await mk(),errs:BrowserTrackError[]=[];await frame();b.on('error',e=>errs.push(e));let n=0;
  key(root,'?');await panelLoaded();expect($('[role=dialog][aria-label="Keyboard shortcuts"]')).not.toBeNull();key(root,'Escape');
  mods(b).dialogs=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  key(root,'?');await panelLoaded();expect(errs.map(e=>e.message)).toEqual(['Shortcuts sheet could not load: Failed to fetch dynamically imported module']);expect($('[role=dialog]')).toBeNull();
  key(root,'?');await panelLoaded();expect($('[role=dialog]')).toBeNull();expect(errs).toHaveLength(2);expect(n).toBe(1);
});
it('Tracks and Export clicked in one tick both open',async()=>{
  const {btn,$}=await mk({tracks:[genes]});btn('Tracks').click();btn('Export').click();await panelLoaded();
  expect($('[role=dialog][aria-label="Tracks"]')).not.toBeNull();expect($('[role=dialog][aria-label="Export figure"]')).not.toBeNull();
});
it('a failed highlight popover load leaves no span in the ruler and no hp',async()=>{          // Review Focus 1
  const {b,$$}=await mk({...syn,highlights:['synth1:1,204,001-1,228,000']}),x=b as unknown as In,r=$$('.ak-ruler')[1],n=r.children.length;   // the first .ak-ruler is the overview
  mods(b).dialogs=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));x.bandAt(50,x.panes[0]);await panelLoaded();
  expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
});
it('a region closed, or a highlight removed, while the popover chunk loads opens no popover and leaves no span',async()=>{   // Review Focus 1
  const {b,$$}=await mk({...syn,highlights:['synth1:1,204,001-1,228,000']}),x=b as unknown as In,r=$$('.ak-ruler')[1],n=r.children.length;
  b.setLoci(['synth1:1-9,000','synth1:1,204,001-1,228,000']);await frame();x.bandAt(50,x.panes[1]);b.setLoci(['synth1:1-9,000']);await panelLoaded();
  expect($$('[role=dialog]')).toHaveLength(0);expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
  b.setLoci(['synth1:1,204,001-1,228,000']);await frame();x.bandAt(50,x.panes[0]);b.setHighlights([]);await panelLoaded();
  expect($$('[role=dialog]')).toHaveLength(0);expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
});
it('an Export dialog describes the view at arrival, not at the click',async()=>{                 // Review Focus 5
  const {b,btn,$}=await mk(syn);btn('Export').click();b.setLocus('synth1:1-9,000');await panelLoaded();
  const d=$('[role=dialog][aria-label="Export figure"]')!,l=b.getLoci()[0],nm=d.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;
  expect(nm.value).toBe(`${l.contig}_${l.start}-${l.end}`);expect(d.textContent).toContain(`${l.contig}:`);
});
it('Enter starts worker.detail at once, opens the panel and fires select once both have arrived, and moves focus into the panel',async()=>{
  const detail=vi.spyOn(BrowserWorker.prototype,'detail'),{b,track,$,sub}=await mk(syn),sel:unknown[]=[];b.on('select',v=>sel.push(v));await ready(()=>sub('Genes'));
  const t=track('Genes');t.focus();key(t,'Enter');expect(detail).toHaveBeenCalledOnce();expect($('.ak-detail')).toBeNull();expect(sel).toHaveLength(0);expect(document.activeElement).toBe(t);
  await panelLoaded();await until(()=>sel.length===1);expect($('.ak-detail')!.contains(document.activeElement)).toBe(true);
});
it('Esc before the detail chunk arrives cancels the open',async()=>{
  const {b,root,track,$,sub}=await mk(syn),sel:unknown[]=[];b.on('select',v=>sel.push(v));await ready(()=>sub('Genes'));
  const t=track('Genes');t.focus();key(t,'Enter');key(root,'Escape');await panelLoaded();await frame();expect($('.ak-detail')).toBeNull();expect(sel).toHaveLength(0);
});
it('with the Export dialog open, the first Esc cancels a pending detail open and the second closes the dialog',async()=>{   // Review Focus 3
  const {b,btn,root,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));btn('Export').click();await panelLoaded();
  void x.showDetail(x.tracks[0],F,false,x.panes[0]);key(root,'Escape');await panelLoaded();expect($('.ak-detail')).toBeNull();expect($('[role=dialog][aria-label="Export figure"]')).not.toBeNull();
  key(root,'Escape');expect($('[role=dialog][aria-label="Export figure"]')).toBeNull();
});
it('a stale detail open resolves undefined and the newer one opens',async()=>{
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));const a=x.showDetail(x.tracks[0],{...F,name:'A'},false,x.panes[0]),c=x.showDetail(x.tracks[0],{...F,name:'B'},false,x.panes[0]);
  expect(await a).toBeUndefined();expect((await c)![1]).toBe(x.dseq);expect($('.ak-detail')).not.toBeNull();expect(x.dctx!.f.name).toBe('B');expect(x.dwait).toBe(false);
});
it('a region closed while the detail chunk loads opens no detail',async()=>{                  // Review Focus 1
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));b.setLoci(['synth1:1-9,000','synth1:20,001-29,000']);await frame();
  const r=x.showDetail(x.tracks[0],F,false,x.panes[1]);b.setLoci(['synth1:1-9,000']);expect(await r).toBeUndefined();expect($('.ak-detail')).toBeNull();expect(x.dctx).toBeUndefined();
});
it('a track removed while the detail chunk loads opens no detail',async()=>{                   // Review Focus 1
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));
  const r=x.showDetail(x.tracks[0],F,false,x.panes[0]);b.removeTrack(x.tracks[0].id);expect(await r).toBeUndefined();expect($('.ak-detail')).toBeNull();
});
it('destroy() while the detail chunk loads opens nothing and emits nothing',async()=>{
  const {b,sub}=await mk(syn),x=b as unknown as In,errs:unknown[]=[];await ready(()=>sub('Genes'));b.on('error',e=>errs.push(e));
  const r=x.showDetail(x.tracks[0],F,false,x.panes[0]);b.destroy();expect(await r).toBeUndefined();expect(document.querySelector('.ak-detail')).toBeNull();expect(errs).toEqual([]);
});
it('a failed detail load emits one panelLoad error, leaves dwait unset so one Esc closes the Export dialog, and the next open fails the same way',async()=>{   // Review Focus 4
  const {b,btn,root,$,sub}=await mk(syn),x=b as unknown as In,errs:BrowserTrackError[]=[];await ready(()=>sub('Genes'));b.on('error',e=>errs.push(e));let n=0;
  mods(b).detail=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  expect(await x.showDetail(x.tracks[0],F,false,x.panes[0])).toBeUndefined();expect(errs.map(e=>e.message)).toEqual(['Detail panel could not load: Failed to fetch dynamically imported module']);
  expect(x.dwait).toBe(false);btn('Export').click();await panelLoaded();key(root,'Escape');expect($('[role=dialog][aria-label="Export figure"]')).toBeNull();
  expect(await x.showDetail(x.tracks[0],F,false,x.panes[0])).toBeUndefined();expect(errs).toHaveLength(2);expect(n).toBe(1);expect($('.ak-detail')).toBeNull();
});
it('Esc during a menu load leaves a detail fill that waits for no chunk alone',async()=>{
  const orig=BrowserWorker.prototype.detail;let gate:()=>void=()=>{},hold=false;
  vi.spyOn(BrowserWorker.prototype,'detail').mockImplementation(function(this:BrowserWorker,...a:Parameters<typeof orig>){const r=orig.apply(this,a);return hold?new Promise<Awaited<typeof r>>((ok,no)=>{gate=()=>r.then(ok,no);}) as typeof r:r;});
  const {b,root,track,$,sub}=await mk(syn),x=b as unknown as In,sel:unknown[]=[];b.on('select',v=>sel.push(v));await ready(()=>sub('Genes'));
  const t=track('Genes');t.focus();key(t,'Enter');await panelLoaded();await until(()=>sel.length===1&&$('.ak-detail'));
  hold=true;x.openDetail(x.tracks[0],{name:'SYN4-202',kind:'mRNA',start:1206900,end:1221000,di:1},false,x.panes[0]);await frame();
  track('Genes').querySelector<HTMLElement>('.ak-more')!.click();key(root,'Escape');await panelLoaded();
  gate();await until(()=>sel.length===2);expect(sel).toHaveLength(2);expect($('.ak-detail')!.textContent).not.toMatch(/Loading/);
});
it('a failed detail chunk still fires select once when worker.detail resolves, and opens no panel',async()=>{   // Review Focus 6, R16
  const {b,track,$,sub}=await mk(syn),sel:unknown[]=[],errs:unknown[]=[];b.on('select',v=>sel.push(v));b.on('error',e=>errs.push(e));await ready(()=>sub('Genes'));
  mods(b).detail=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));
  const t=track('Genes');t.focus();key(t,'Enter');await panelLoaded();await until(()=>sel.length===1);await frame();expect(sel).toHaveLength(1);expect($('.ak-detail')).toBeNull();expect(errs).toHaveLength(1);
});
