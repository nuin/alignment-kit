// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {readHash} from '../src/browser/session';
import {variantKey} from '../src/browser/draw/variant';
import type {TrackView} from '../src/browser/track-view';
import type {Pane} from '../src/browser/pane';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/',FILES=readdirSync(dir+'split').map(n=>'split/'+n);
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
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!(await f()))throw new Error('not yet');},{timeout:6000,interval:5});
const ptr=(el:Element,type:string,x:number,y:number)=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);
};
const key=(el:Element,k:string)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
interface In{tracks:TrackView[];panes:Pane[];box(p:Pane):{left:number};setOptions(tv:TrackView,p:object):void}
const mk=async(config:BrowserConfig)=>{const el=document.createElement('div');document.body.append(el);const b=await createBrowser(el,{worker:false,...config});made.push({b,el});return {b,el,x:b as unknown as In,root:el.querySelector<HTMLElement>('.ak-browser')!};};

const P=JSON.parse(readFileSync(dir+'split/planted.json','utf8')) as {sentinels:string[];bnd:{id:string;mate:string}[];windows:{file:string;locus:string;ids:string[]}[]};
const ID=P.bnd[0].id,IDS=P.bnd.flatMap(x=>[x.id,x.mate]),WIN=P.windows.find(w=>w.file==='bnd.vcf.gz'&&w.ids.includes(ID))!;
const recs=(t:TrackView)=>(t.cells[0].last as {records:{id:string}[]}).records;
interface Seen{state:string[];loci:string[];errors:string[];select:string[];live:string[];console:number;session:string;current:string;href:string;hash:string;svg:string;joins:number;loaded:boolean}

/** The use script of the spec, run once. Every channel that leaves the track comes back as text. */
async function run(hash:boolean):Promise<Seen>{
  const spies=(['log','info','warn','error','debug','trace'] as const).map(k=>vi.spyOn(console,k).mockImplementation(()=>{}));
  const s:Seen={state:[],loci:[],errors:[],select:[],live:[],console:0,session:'',current:'',href:'',hash:'',svg:'',joins:0,loaded:false};
  const {b,el,x,root}=await mk({tracks:[{url:H+'split/reads.bam',name:'Reads'},{url:H+'split/bnd.vcf.gz',name:'SV'}],locus:WIN.locus,assembly:{},hash});
  b.on('state',v=>s.state.push(JSON.stringify(v)));b.on('loci',v=>s.loci.push(JSON.stringify(v)));
  b.on('error',e=>s.errors.push(e.message+'\n'+(e.fix??'')));b.on('select',e=>s.select.push(JSON.stringify(e)));
  const mo=new MutationObserver(()=>{for(const n of el.querySelectorAll('[aria-live]')){const t=n.textContent;if(t)s.live.push(t);}});mo.observe(el,{subtree:true,childList:true,characterData:true});
  const reads=x.tracks.find(q=>q.name==='Reads')!,sv=x.tracks.find(q=>q.name==='SV')!;
  const hit=()=>{const d=sv.cells[0].last,r=d?.type==='variant'?recs(sv).find(q=>q.id===ID):undefined;return r&&sv.cells[0].hits.find(q=>q.i===undefined&&q.key===variantKey(r as never));};
  await until(hit);const g=hit()!,px=x.box(x.panes[0]).left+g.x+g.w/2,py=g.y+g.h/2;
  ptr(sv.body,'pointerdown',px,py);ptr(sv.body,'pointerup',px,py);await panelLoaded();
  const open=()=>[...root.querySelectorAll('button')].find(q=>q.textContent==='Open mate');
  await until(()=>open());open()!.click();await until(()=>b.getLoci().length===2&&(sv.cross?.joins??0)>0);
  key(sv.el,']');key(sv.el,'[');await frame();open()!.click();await frame();await panelLoaded();
  x.setOptions(reads,{mateLinks:false});await frame();x.setOptions(reads,{mateLinks:undefined});await frame();
  s.svg=b.exportSvg();await b.exportPng({ratio:1});await new Promise(r=>setTimeout(r,250));
  s.session=JSON.stringify(b.exportSession());s.current=JSON.stringify(b.getState());s.href=decodeURIComponent(location.href);s.hash=location.hash;
  s.joins=sv.cross?.joins??0;s.loaded=reads.cells.some(c=>c.last?.type==='alignment');
  b.setLoci([b.getState().locus.split(' ')[0]]);await new Promise(r=>setTimeout(r,250));
  mo.disconnect();s.console=spies.reduce((a,q)=>a+q.mock.calls.length,0);return s;
}
const SENT=/ZZ_READ_/,chan:[string,(s:Seen)=>string][]=[['exportSession()',s=>s.session],['any state or loci payload',s=>s.state.join('\n')+s.loci.join('\n')+s.current+s.href],
  ['any error event, message or fix',s=>s.errors.join('\n')],['the select item',s=>s.select.join('\n')],['the live region or the status line',s=>s.live.join('\n')],['the SVG',s=>s.svg]];
describe('no read name or variant ID of the split view leaves a track',()=>{
  for(const [n,pick] of chan)it(`no ZZ_READ_ in ${n}`,async()=>{const s=await run(false);expect(pick(s)).not.toMatch(SENT);});
  it('no variant ID of bnd.vcf.gz in exportSession(), state, loci or error payloads',async()=>{
    const s=await run(false),t=s.session+s.state.join('\n')+s.loci.join('\n')+s.current+s.errors.join('\n');
    for(const id of IDS)expect(t,id).not.toContain(id);
  });
  it('zero calls under spies on every console method',async()=>{expect((await run(false)).console).toBe(0);});
  it('the mate locus enters the hash only under hash:true',async()=>{
    const off=await run(false);for(const m of made.splice(0)){m.b.destroy();m.el.remove();}history.replaceState(null,'',location.pathname+location.search);
    const on=await run(true);
    expect(off.hash).toBe('');expect(off.href).not.toContain('gb=');expect(JSON.parse(off.current).locus.split(' ')).toHaveLength(2);
    expect(readHash(on.hash)!.locus).toBe(JSON.parse(on.current).locus);expect(JSON.parse(on.current).locus.split(' ')[1]).toMatch(/^chrB:/);
  });
  it('reaches every channel, so a clean result is not an empty one',async()=>{
    const s=await run(false);expect(s.state.length).toBeGreaterThan(1);expect(s.loci.some(l=>JSON.parse(l).length===2)).toBe(true);
    expect(s.select.length).toBeGreaterThan(0);expect(s.joins).toBeGreaterThan(0);expect(s.loaded).toBe(true);
    const i=s.live.findIndex(l=>/^Opened region 2 of 2, /.test(l));expect(i).toBeGreaterThanOrEqual(0);expect(s.live.slice(i+1).some(l=>/lies in region/.test(l))).toBe(true);
    const bam=gunzipSync(raw('split/reads.bam'));for(const n of P.sentinels)expect(bam.includes(Buffer.from(n)),n).toBe(true);
  });
});
