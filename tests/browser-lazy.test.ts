// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {BrowserTrackError} from '../src/formats/errors';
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
