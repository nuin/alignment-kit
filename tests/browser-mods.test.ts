// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {checkConfig,okCut} from '../src/browser/config';
import {cleanState} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','md.bam':'mods/mods.bam','md.bam.bai':'mods/mods.bam.bai','mo.bam':'mods/mods-other.bam','mo.bam.bai':'mods/mods-other.bam.bai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai'};W=870;reset();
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
export const SEQ={assembly:{sequence:H+'ref.fa'}},mdt:TrackConfig={url:H+'md.bam',name:'Reads'},mot:TrackConfig={url:H+'mo.bam',name:'Reads'},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},MODS='chr1:19,926-20,125';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!;
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  await settle(track()?'Reads':'Sequence');
  return {b,el,root,$,$$,track,sub,st,settle,fetch};
}
const B="Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', ";
describe('mods: options',()=>{
  const chk=(t:object)=>checkConfig({tracks:[{url:'x.bam',...t}]} as never);
  it('checkConfig reports a wrong modThreshold and modCode with the example',()=>{
    const e=chk({modThreshold:0.55,modCode:'x'});
    expect(e.map(x=>x.message)).toEqual(['tracks[0].modThreshold: 0.55 is not 0.1 to 0.9 in steps of 0.1','tracks[0].modCode: "x" is not \'m\' or \'h\' or \'a\' or \'other\'']);
    expect(e[0].fix).toBe(B+"colorBy: 'modifications', modThreshold: 0.7 }]");expect(e[1].fix).toBe(B+"colorBy: 'modifications', modCode: 'm' }]");
    for(const v of [0.1,0.3,0.5,0.7,0.9])expect(chk({modThreshold:v}),String(v)).toEqual([]);
    for(const v of [0,0.05,0.55,0.95,1,'0.5',NaN])expect(okCut(v),String(v)).toBe(false);for(const v of [0.1,0.5,0.9])expect(okCut(v)).toBe(true);
    expect(chk({colorBy:'modifications'})).toEqual([]);expect(chk({colorBy:'red'})[0].message).toBe('tracks[0].colorBy: "red" is not \'strand\' or \'firstOfPair\' or \'mapq\' or \'pairs\' or \'tag\' or \'modifications\'');
  });
  it('keeps both keys on a track without the mode',()=>{expect(checkConfig({tracks:[{url:'x.bam',modThreshold:0.7,modCode:'m'}]})).toEqual([]);});
  it('cleanState keeps a valid modThreshold and modCode and drops wrong ones',()=>{
    const tr=(o:object)=>({id:'a',visible:true,height:80,...o}),run=(...t:object[])=>cleanState({v:1,locus:'chr1:1-5',tracks:t.map(tr)})!.tracks;
    expect(run({colorBy:'modifications',modThreshold:0.7,modCode:'h'})[0]).toEqual(tr({colorBy:'modifications',modThreshold:0.7,modCode:'h'}));
    const [a,b]=run({modThreshold:0.55,modCode:'x'},{modThreshold:'0.5'});
    for(const t of [a,b]){expect('modThreshold' in t).toBe(false);expect('modCode' in t).toBe(false);}
  });
  it('the TrackView drops a modThreshold or modCode that checkConfig reports',async()=>{
    let m=await mk({tracks:[{...mdt,modThreshold:0.55,modCode:'x' as 'm'}],locus:MODS});expect('modThreshold' in m.st()).toBe(false);expect('modCode' in m.st()).toBe(false);
    m.b.destroy();m.el.remove();made=[];
    m=await mk({tracks:[{...mdt,modThreshold:0.7,modCode:'h'}],locus:MODS});expect(m.st()).toMatchObject({modThreshold:0.7,modCode:'h'});
  });
});
