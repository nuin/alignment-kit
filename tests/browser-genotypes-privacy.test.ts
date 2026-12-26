// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {checkConfig} from '../src/browser/config';
import type {TrackView} from '../src/browser/track-view';
import type {VariantData} from '../src/browser/data/types';
import type {FetchJob} from '../src/browser/host-util';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/',FILES=['gt/gt.vcf.gz','gt/gt.vcf.gz.tbi','gt/dup.vcf'];
let made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const n=String(url).replace(H,'').replace(/\?.*$/,'');if(!FILES.includes(n))return new Response('',{status:404});
    const b=raw(n),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(cb=>cb(new Blob(['x'],{type:'image/png'})));
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();history.replaceState(null,'',location.pathname+location.search);document.body.replaceChildren();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!(await f()))throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,x:number,y:number)=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);
};
const key=(el:Element,k:string)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
const wheel=(el:Element,dy:number)=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:dy,clientX:5,clientY:30,bubbles:true,cancelable:true}));
type In={tracks:TrackView[];panes:unknown[];worker:{fetch:(j:FetchJob,p:unknown,k:object)=>Promise<VariantData>};setOptions(tv:TrackView,p:object):void};
const GTU={url:H+'gt/gt.vcf.gz',name:'Cohort',genotypes:true},TWO='chr1:1-6000 chr1:6001-12000';
const mk=async(config:BrowserConfig)=>{const el=document.createElement('div');document.body.append(el);const b=await createBrowser(el,{worker:false,...config});made.push({b,el});return {b,el,x:b as unknown as In,root:el.querySelector<HTMLElement>('.ak-browser')!};};

/** One 8-region browser whose fetches the test answers with 3,000,000 cells each, to overflow the 16 MiB of a track. */
async function overflow(errs:string[]){
  const m=await mk({tracks:[GTU],locus:Array.from({length:8},(_,i)=>`chr1:${i*1000+1}-${i*1000+900}`).join(' ')}),res:((d:VariantData)=>void)[]=[];
  m.b.on('error',e=>errs.push(e.message,e.fix??''));
  m.x.worker.fetch=(j)=>new Promise<VariantData>(r=>{res.push(d=>r({...d,start:j.start,end:j.end}));});
  await until(()=>res.length>=8);
  for(const r of res){r({type:'variant',contig:'chr1',start:0,end:0,records:[],at:{start:new Int32Array(0),end:new Int32Array(0),cls:new Uint8Array(0)},gt:{n:12,rows:250_000,cells:new Uint8Array(3_000_000),seen:1}} as unknown as VariantData);await frame();await frame();}
  await until(()=>errs.some(e=>e.startsWith('Genotypes of')));
}

interface Seen{state:string[];errors:string[];select:string[];console:number;hash:string;share:string;session:string;current:string;options:string[][];live:string[]}
/** The use script of the spec, run once. Every channel that leaves the track comes back as text. */
async function run():Promise<Seen>{
  const spies=(['log','info','warn','error','debug','trace'] as const).map(k=>vi.spyOn(console,k).mockImplementation(()=>{}));
  const seen:Seen={state:[],errors:[],select:[],console:0,hash:'',share:'',session:'',current:'',options:[],live:[]};
  const {b,x,root}=await mk({tracks:[GTU,{url:H+'gt/dup.vcf',name:'Twins',format:'vcf',genotypes:true}],locus:TWO,hash:true});
  b.on('state',s=>seen.state.push(JSON.stringify(s)));b.on('error',e=>seen.errors.push(e.message+'\n'+(e.fix??'')));b.on('select',e=>seen.select.push(JSON.stringify(e)));
  const t=x.tracks.find(q=>q.name==='Cohort')!,snap=()=>{seen.options.push(x.tracks.map(q=>Object.keys(q.options)).flat());seen.live=x.tracks.map(q=>JSON.stringify(q.options));};
  await until(()=>t.cells[0].last?.type==='variant'&&(t.cells[0].last as VariantData).gt?.n===12&&t.cells[0].drawn?.gtv);snap();
  for(const o of [{sort:'name',filter:'ZZ_FILTER'},{filter:'ZZ_SENTINEL'},{sort:'call'}] as const){b.genotypeView(t.id,o);await frame();snap();}
  wheel(t.body,3);wheel(t.body,-3);for(const k of ['ArrowDown','ArrowDown','PageDown','Home','End','ArrowUp','s','s','s']){key(t.el,k);}await frame();snap();
  const d=t.cells[0].last as VariantData,w=t.cells[0].drawn!.gtv!,g=t.cells[0].gt!,rec=d.records.findIndex(r=>r.id==='v1')>=0?d.records.findIndex(r=>r.id==='v1'):0;
  let c=-1;for(let j=0;j<g.cols&&c<0;j++)for(let q=0;q<g.len[j];q++)if(g.list[j*8+q]===rec){c=j;break;}
  expect(c).toBeGreaterThanOrEqual(0);const px=c+0.5,py=22+(0-w.first)*w.rh+w.rh/2;
  ptr(t.body,'pointerdown',px,py);ptr(t.body,'pointerup',px,py);await until(()=>seen.select.length>0);key(t.el,'Enter');await frame();snap();
  b.exportSvg();await b.exportPng({ratio:1});snap();
  x.setOptions(t,{genotypes:false});await frame();snap();x.setOptions(t,{genotypes:true});await frame();snap();
  await until(()=>t.cells[0].drawn?.gtv);
  await overflow(seen.errors);
  await new Promise(r=>setTimeout(r,250));
  seen.session=JSON.stringify(b.exportSession());seen.current=JSON.stringify(b.getState());seen.hash=decodeURIComponent(location.href);
  [...root.querySelectorAll('button')].find(q=>q.getAttribute('aria-label')==='Share'||q.textContent==='Share')!.click();await panelLoaded();
  const sp=root.querySelector('[role=dialog][aria-label="Share this view"]')!;seen.share=sp.textContent+[...sp.querySelectorAll('input,textarea')].map(i=>(i as HTMLInputElement).value).join('\n');
  seen.console=spies.reduce((a,s)=>a+s.mock.calls.length,0);return seen;
}
const chan:[string,(s:Seen)=>string][]=[
  ['the exported session',s=>s.session],['every state payload',s=>s.state.join('\n')],['getState and its text and hash',s=>s.current+s.hash],
  ['every error event',s=>s.errors.join('\n')],['the select item',s=>s.select.join('\n')],['the share link and its panel',s=>s.share],
];
describe('no sample name, filter, sort or row position leaves a track',()=>{
  for(const [name,pick] of chan)it(`keeps ZZ_ out of ${name}`,async()=>{
    const s=await run();const txt=pick(s);expect(txt.length).toBeGreaterThan(20);expect(txt).not.toContain('ZZ_');
  });
  it('calls no console method',async()=>{expect((await run()).console).toBe(0);});
  it('reaches every channel, so a clean result is not an empty one',async()=>{
    const s=await run();expect(s.state.length).toBeGreaterThan(1);expect(s.select.length).toBeGreaterThan(0);
    expect(s.errors.some(e=>e.startsWith('Genotypes of'))).toBe(true);expect(s.session).toContain('"genotypes":true');expect(s.hash).toContain('gb=');
  });
  it('keeps tv.options to keys that checkConfig accepts after every call',async()=>{
    const s=await run(),ok=new Set(['url','name','format','genotypes']);
    for(const ks of s.options)for(const k of ks)expect(ok.has(k),k).toBe(true);
    expect(s.options.length).toBeGreaterThan(5);expect(checkConfig({tracks:s.live.map(o=>JSON.parse(o))},undefined)).toEqual([]);
  });
});
