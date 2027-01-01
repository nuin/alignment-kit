// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/',VCF=['##fileformat=VCFv4.2','##contig=<ID=chr1,length=40000>','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO','chr1\t3001\tsnv1\tC\tT\t.\tPASS\t.','chr1\t6000\tins1\tA\tAGGG\t.\tPASS\t.','chr1\t9000\tdel1\tACGTACGTACGTACG\tA\t.\tPASS\t.',''].join('\n');
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai','chrom.sizes':'chrom.sizes','v.vcf':te.encode(VCF)};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},SNV='chr1:2,901-3,100',INS='chr1:5,901-6,100',DEL='chr1:8,901-9,100';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!,body=(name='Reads')=>track(name).querySelector('.ak-body')!;
  const states:BrowserState[]=[];b.on('state',s=>states.push(s));
  /** The state of the track named `name`. */
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const live=()=>$('div.ak-sr[aria-live=polite]')!.textContent!;
  /** Waits for the fetch of the view to settle. */
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  await settle(track()?'Reads':'Sequence');
  return {b,el,root,$,$$,track,sub,body,states,st,live,settle,open};
}

const ONE='chr1:2,901-3,100',TWO='chr1:2,901-3,100 chr1:5,901-6,100',LINK='Link reads across regions';
const rowsOf=(menu:HTMLElement)=>[...menu.querySelectorAll('[role=radiogroup],[role=checkbox],input,button:not([role])')].map(x=>x.getAttribute('aria-label')??x.textContent);
const chk=(menu:HTMLElement)=>[...menu.querySelectorAll<HTMLElement>('[role=checkbox]')].find(x=>(x.getAttribute('aria-label')??x.textContent)===LINK)!;
const closeMenu=async(m:{b:GenomeBrowser;root:HTMLElement})=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));m.root.querySelector<HTMLElement>('[role=dialog]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await frame();await frame();};

describe('mateLinks option',()=>{
  it('TrackView drops a non-boolean mateLinks',async()=>{
    const a=await mk({tracks:[{...rdt,mateLinks:'no' as never}],locus:SNV});expect('mateLinks' in a.st()).toBe(false);
    const b=await mk({tracks:[{...rdt,mateLinks:false}],locus:SNV});expect(b.st().mateLinks).toBe(false);
  });
  it('the menu holds no Link reads row at 1 region, and the 3 order pins pass unchanged',async()=>{
    const m=await mk({tracks:[rdt],locus:ONE}),rows=rowsOf(await m.open());
    expect(rows).not.toContain(LINK);const i=rows.indexOf('View as pairs');
    expect(rows.slice(i,i+5)).toEqual(['View as pairs','Shade by base quality','Show junctions','Read height','Hide secondary reads']);
  });
  it('at 2 regions the check sits right after Shade by base quality',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO}),menu=await m.open(),rows=rowsOf(menu);
    expect(rows.indexOf(LINK)).toBe(rows.indexOf('Shade by base quality')+1);expect(chk(menu).getAttribute('aria-checked')).toBe('true');
  });
  it('the check writes mateLinks:false, deletes the key when on, and refetches each alignment column',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO}),f=vi.spyOn(BrowserWorker.prototype,'fetch'),n0=f.mock.calls.length,menu=await m.open();
    chk(menu).click();await m.settle();
    expect(m.st().mateLinks).toBe(false);expect(chk(menu).getAttribute('aria-checked')).toBe('false');expect(f.mock.calls.length-n0).toBe(2);
    chk(menu).click();await m.settle();
    expect('mateLinks' in m.st()).toBe(false);expect(f.mock.calls.length-n0).toBe(4);
  });
  it('mateLinks:false survives a close to 1 region and a reopen to 2: row hidden, then unchecked, key kept (Review Focus 4)',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO});let menu=await m.open();
    chk(menu).click();await m.settle();await closeMenu(m);
    m.root.querySelector<HTMLElement>('[aria-label="Close region 2"]')!.click();await until(()=>m.b.getState().locus.split(' ').length===1);await m.settle();
    menu=await m.open();expect(rowsOf(menu)).not.toContain(LINK);expect(m.st().mateLinks).toBe(false);await closeMenu(m);
    m.b.setState({...m.b.getState(),locus:TWO});await m.settle();
    menu=await m.open();expect(chk(menu).getAttribute('aria-checked')).toBe('false');expect(m.st().mateLinks).toBe(false);
  });
});
