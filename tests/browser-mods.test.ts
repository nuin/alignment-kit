// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,GenomeBrowser,type BrowserConfig} from '../src/genome-browser';
import {TrackHost} from '../src/browser/host';
import {budget,type Budget} from '../src/formats/limits';
import type {BrowserTrackError} from '../src/formats/errors';
import {checkConfig,okCut} from '../src/browser/config';
import {cleanState,writeHash} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
import {LIGHT,readColors} from '../src/browser/colors';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import type {AlignmentData} from '../src/browser/data/types';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const REAL=BrowserWorker.prototype.fetch,dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'chrom.sizes':'chrom.sizes','ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','md.bam':'mods/mods.bam','md.bam.bai':'mods/mods.bam.bai','mo.bam':'mods/mods-other.bam','mo.bam.bai':'mods/mods-other.bam.bai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai'};W=870;reset();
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

describe('mods: colors',()=>{
  const hex=(h:string)=>{const f=h.length===4?'#'+[...h.slice(1)].map(x=>x+x).join(''):h;return [1,3,5].map(i=>parseInt(f.slice(i,i+2),16));};
  const lum=(h:string)=>{const k=hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const css=readFileSync('src/browser/style.css','utf8'),get=(n:string,from:number)=>new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
  const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto'),MK=['m','h','a','other','low'] as const;
  it('the 5 mod tokens are 3:1 or more on read-fwd, read-rev and bg in light, dark and auto',()=>{
    for(const from of [0,dark,auto])for(const k of MK)for(const b of ['read-fwd','read-rev','bg'])expect(ratio(get('mod-'+k,from),get(b,from)),`mod-${k} on ${b} from ${from}`).toBeGreaterThanOrEqual(3);
    for(const k of MK){expect(get('mod-'+k,auto)).toBe(get('mod-'+k,dark));expect(get('mod-'+k,dark)).not.toBe(get('mod-'+k,0));}
  });
  it('the 5 mod colors are 11 or more apart in normal, deuteranopia and protanopia vision',()=>{
    const SIM:(number[][]|undefined)[]=[undefined,[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]];
    const lin=(h:string)=>hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    const lab=(h:string,M?:number[][])=>{
      const q=lin(h),[r,g,b]=M?M.map(m=>Math.min(1,Math.max(0,m[0]*q[0]+m[1]*q[1]+m[2]*q[2]))):q,l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
      return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s];
    };
    const least=(cols:string[],M?:number[][])=>{let d=Infinity;cols.forEach((a,i)=>cols.slice(i+1).forEach(b=>{const x=lab(a,M),y=lab(b,M);d=Math.min(d,100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]));}));return +d.toFixed(1);};
    expect(SIM.map(M=>least(MK.map(k=>get('mod-'+k,0)),M))).toEqual([13.5,11.7,15.1]);expect(SIM.map(M=>least(MK.map(k=>get('mod-'+k,dark)),M))).toEqual([21.5,18.6,18.8]);
  });
  it('Colors.mod holds the tokens, and readColors falls back to the light values',()=>{
    expect(LIGHT.mod).toEqual({m:'#8f1823',h:'#7438e9',a:'#469478',other:'#a85207',low:'#0c3a93'});
    for(const k of MK)expect(LIGHT.mod[k]).toBe(get('mod-'+k,0));
    const el=document.createElement('div');expect(readColors(el).mod).toEqual(LIGHT.mod);
    el.style.setProperty('--ak-mod-h','#010203');const k=readColors(el).mod;expect(k.h).toBe('#010203');expect(k.m).toBe(LIGHT.mod.m);
  });
});

type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'other'};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(){this.calls.push({k:'other'});}
  path(){this.calls.push({k:'other'});}
  text(_s:string,_x:number,_y:number,_o:TextOpts){this.calls.push({k:'other'});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(){}
  curve(){}curves(){}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
}
describe('mods: legend and tiles',()=>{
  const lg=(m:Awaited<ReturnType<typeof mk>>)=>(m.b as unknown as {tracks:{id:string;legend:(c:typeof LIGHT)=>string[]}[]}).tracks.find(t=>t.id===m.track().dataset.id)!.legend(LIGHT);
  it('draws no base-change tiles in the mode',async()=>{
    const m=await mk({tracks:[rdt],locus:'chr1:2,901-3,100'}),id=m.track().dataset.id,i=m.fetch.mock.calls.findIndex(x=>x[0].track===id),d=await m.fetch.mock.results[i].value as AlignmentData;
    const v:ViewWindow={contig:'chr1',start:2900,end:3100,width:1600},one=(o:object)=>{const p=new Rec(),r=drawTrack(p,d,v,300,o,LIGHT),y=Math.min(...r.hits.filter(x=>/^\d+$/.test(x.key)).map(x=>x.y));return {p,y};};
    const a=one({}),b=one({colorBy:'modifications'});
    expect(a.p.rects.filter(q=>q.fill===LIGHT.base.T&&q.y>=a.y&&q.h<=10).length).toBeGreaterThan(0);
    expect(b.p.rects.filter(q=>q.fill===LIGHT.base.T&&q.y>=b.y&&q.h<=10)).toEqual([]);
  });
  it('lists the legend keys of the mode, of one code and of Coverage only',async()=>{
    const Q=['quiet-fwd','quiet-rev'],M=['mod-m','mod-h','mod-a','mod-other','mod-low'],R=['shared','insertion','deletion','softclip'];
    let m=await mk({tracks:[{...mdt,colorBy:'modifications',junctions:'off'}],locus:MODS});
    expect(lg(m)).toEqual([...Q,...M,...R]);
    m.b.destroy();m.el.remove();made=[];
    m=await mk({tracks:[{...mdt,colorBy:'modifications',modCode:'h',junctions:'off'}],locus:MODS});
    expect(lg(m)).toEqual([...Q,'mod-h','mod-low',...R]);
    m.b.destroy();m.el.remove();made=[];
    m=await mk({tracks:[{...mdt,colorBy:'modifications',mode:'density',junctions:'off'}],locus:MODS});
    expect(lg(m)).toEqual([...M,'shared']);
    m.b.destroy();m.el.remove();made=[];
    m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});
    expect(lg(m)).toEqual([...Q,...M,...R,'junction-fwd','junction-rev','junction-none']);
  });
  it('the footer labels the 5 keys',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications',junctions:'off'}],locus:MODS}),t=m.$('.ak-legend')!.textContent!;
    for(const s of ['5mC','5hmC','6mA','other modification','under the cutoff'])expect(t).toContain(s);
    expect(t).not.toContain('single-read change');
  });
});

const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string)=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true});el.dispatchEvent(e);return e;};
describe('mods: browser',()=>{
  const body=(m:Awaited<ReturnType<typeof mk>>)=>m.track().querySelector('.ak-body')!,tip=(m:Awaited<ReturnType<typeof mk>>)=>m.$('.ak-tip span')!.textContent!;
  const live=(m:Awaited<ReturnType<typeof mk>>)=>m.$('div.ak-sr[aria-live=polite]')!.textContent!,legend=(m:Awaited<ReturnType<typeof mk>>)=>m.$('.ak-legend')!.textContent!;
  const jobs=(m:Awaited<ReturnType<typeof mk>>)=>{const id=m.track().dataset.id;return m.fetch.mock.calls.filter(x=>x[0].track===id).map(x=>x[0]);};
  const menu=async(m:Awaited<ReturnType<typeof mk>>)=>{m.track().querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return m.$<HTMLElement>('[role=dialog][aria-label="Reads track menu"]')!;};
  const pick=(mn:HTMLElement,g:string,t:string)=>[...mn.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)].find(x=>x.textContent===t)!.click();
  const click=(m:Awaited<ReturnType<typeof mk>>,x:number,y:number)=>{ptr(body(m),'pointerdown',{x,y});ptr(body(m),'pointerup',{x,y});};
  it('switching Color by to Base modifications fetches once; each modThreshold or modCode change fetches 0 times',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);expect(jobs(m)).toHaveLength(1);
    pick(mn,'Color by','Base modifications');await m.settle();expect(jobs(m)).toHaveLength(2);expect(jobs(m)[1].options.colorBy).toBe('modifications');
    const s=m.b.getState(),tr=(o:object)=>({...s,tracks:s.tracks.map(t=>({...t,...o}))});
    m.b.setState(tr({modThreshold:0.7}) as never);await m.settle();expect(jobs(m)).toHaveLength(2);
    m.b.setState(tr({modThreshold:0.7,modCode:'h'}) as never);await m.settle();expect(jobs(m)).toHaveLength(2);
    pick(mn,'Color by','Strand');await m.settle();expect(jobs(m)).toHaveLength(2);
    pick(mn,'Color by','Base modifications');await m.settle();expect(jobs(m)).toHaveLength(3);
  });
  const inp=(mn:HTMLElement)=>mn.querySelector<HTMLInputElement>('input[aria-label="Cutoff, 0.1 to 0.9"]')!,btn=(mn:HTMLElement,l:string)=>mn.querySelector<HTMLElement>(`button[aria-label="${l}"]`)!;
  const type=(mn:HTMLElement,v:string)=>{const i=inp(mn);i.value=v;i.dispatchEvent(new Event('change'));return i.value;};
  const NOTE='The cutoff picks the color of each call. It hides no read and no call.';
  it('shows Cutoff, Modification and the note under Color by while the mode is on',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);
    expect(inp(mn)).toBeNull();expect(btn(mn,'Lower cutoff')).toBeNull();expect(mn.textContent).not.toContain(NOTE);
    pick(mn,'Color by','Base modifications');await m.settle();
    expect(btn(mn,'Lower cutoff')).not.toBeNull();expect(btn(mn,'Raise cutoff')).not.toBeNull();expect(inp(mn).value).toBe('0.5');expect(inp(mn).closest('label')!.style.width).toBe('52px');
    expect([...mn.querySelectorAll('[role=radiogroup][aria-label=Modification] [role=radio]')].map(x=>x.textContent)).toEqual(['All codes','5mC','5hmC','6mA','Other codes']);
    expect(mn.textContent).toContain(NOTE);
    pick(mn,'Color by','Strand');await m.settle();
    expect(inp(mn)).toBeNull();expect(mn.querySelector('[aria-label=Modification]')).toBeNull();expect(mn.textContent).not.toContain(NOTE);
  });
  it('steps the cutoff by 0.1 within 0.1 to 0.9, and 0.5 stores as undefined',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);pick(mn,'Color by','Base modifications');await m.settle();
    const go=(l:string,n:number)=>{for(let i=0;i<n;i++)btn(mn,l).click();};
    go('Raise cutoff',1);expect(m.st().modThreshold).toBe(0.6);expect(inp(mn).value).toBe('0.6');
    go('Lower cutoff',2);expect(m.st().modThreshold).toBe(0.4);expect(inp(mn).value).toBe('0.4');
    go('Lower cutoff',5);expect(m.st().modThreshold).toBe(0.1);expect(inp(mn).value).toBe('0.1');
    go('Raise cutoff',4);expect('modThreshold' in m.st()).toBe(false);expect(inp(mn).value).toBe('0.5');
    go('Raise cutoff',9);expect(m.st().modThreshold).toBe(0.9);expect(inp(mn).value).toBe('0.9');
  });
  it('rounds a typed cutoff to the nearest tenth and reverts outside 0.1 to 0.9 (Review Focus 5)',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);pick(mn,'Color by','Base modifications');await m.settle();
    expect(type(mn,'0.55')).toBe('0.6');expect(m.st().modThreshold).toBe(0.6);
    expect(type(mn,'abc')).toBe('0.6');expect(m.st().modThreshold).toBe(0.6);
    expect(type(mn,'0.95')).toBe('0.6');expect(m.st().modThreshold).toBe(0.6);
    expect(type(mn,'0.04')).toBe('0.6');expect(m.st().modThreshold).toBe(0.6);
    expect(type(mn,'0.06')).toBe('0.1');expect(m.st().modThreshold).toBe(0.1);
    expect(type(mn,'0.5')).toBe('0.5');expect('modThreshold' in m.st()).toBe(false);
  });
  it('the Modification radios set modCode, and All codes stores undefined',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);pick(mn,'Color by','Base modifications');await m.settle();
    for(const [t,c] of [['5mC','m'],['5hmC','h'],['6mA','a'],['Other codes','other']]){pick(mn,'Modification',t);expect(m.st().modCode,t).toBe(c);}
    pick(mn,'Modification','All codes');expect('modCode' in m.st()).toBe(false);expect(jobs(m)).toHaveLength(2);
  });
  it('the Modification radios are one Tab stop',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),mn=await menu(m);pick(mn,'Color by','Base modifications');await m.settle();
    const tabs=()=>[...mn.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label=Modification] [role=radio]')].map(x=>x.tabIndex);
    expect(tabs()).toEqual([0,-1,-1,-1,-1]);pick(mn,'Modification','6mA');expect(tabs()).toEqual([-1,-1,-1,0,-1]);
  });
  it('setState into the mode fetches once, and a hash link into the mode fetches once at start',async()=>{
    const m=await mk({tracks:[rdt],locus:MODS}),n=jobs(m).length,s=m.b.getState();
    m.b.setState({...s,tracks:s.tracks.map(t=>({...t,colorBy:'modifications'}))} as never);await m.settle();expect(jobs(m)).toHaveLength(n+1);expect(jobs(m)[n].options.colorBy).toBe('modifications');
    m.b.destroy();m.el.remove();made=[];
    const id='reads',g=await mk({tracks:[{...rdt,id}],locus:MODS}),st=g.b.getState();g.b.destroy();g.el.remove();made=[];
    history.replaceState(null,'',location.pathname+location.search+writeHash({...st,tracks:st.tracks.map(t=>({...t,colorBy:'modifications'}))} as never,''));
    const spy=vi.spyOn(BrowserWorker.prototype,'fetch'),k=spy.mock.calls.length;await mk({hash:true,tracks:[{...rdt,id}],locus:MODS});const js=spy.mock.calls.slice(k).map(x=>x[0]).filter(x=>x.track===id);expect(js).toHaveLength(1);expect(js[0].options.colorBy).toBe('modifications');
  });
  it('setState into the mode during the first fetch sends a second fetch with the mode',async()=>{
    const el=document.createElement('div');document.body.append(el);
    let b:GenomeBrowser|undefined,hit=false;
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,...a:Parameters<BrowserWorker['fetch']>){
      if(a[0].options.colorBy===undefined&&!hit){hit=true;const go=()=>{if(!b)return void setTimeout(go,0);const s=b.getState();b.setState({...s,tracks:s.tracks.map(t=>({...t,colorBy:'modifications'}))} as never);};setTimeout(go,0);}
      return REAL.apply(this,a);
    } as never);
    b=await createBrowser(el,{worker:false,...SEQ,tracks:[rdt],locus:MODS});made.push({b,el});
    const sub=()=>el.querySelector('.ak-track[aria-label^="Reads track"] [data-sub]')?.textContent??'';
    await vi.waitFor(()=>{if(!hit)throw new Error('no fetch');});await frame();await until(()=>!/Loading/.test(sub()));await frame();
    const id=(b as unknown as {tracks:{id:string;name:string}[]}).tracks.find(t=>t.name==='Reads')!.id,js=fetch.mock.calls.filter(x=>x[0].track===id).map(x=>x[0]);
    expect(js[js.length-1].options.colorBy).toBe('modifications');
  });
  it('the readout over the coverage and the strip adds the share at 20,026',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),want='depth 4, A 0, C 4, G 0, T 0, ins 0, del 0; 2 of 3 called bases at or above 0.5';
    for(const y of [20,50]){ptr(body(m),'pointermove',{x:437,y});expect(tip(m),String(y)).toBe(want);}
    ptr(body(m),'pointermove',{x:437,y:100});expect(tip(m)).toBe('');
    m.b.setState({...m.b.getState(),tracks:m.b.getState().tracks.map(t=>({...t,modCode:'h'}))} as never);await m.settle();
    ptr(body(m),'pointermove',{x:437,y:50});expect(tip(m)).toBe('depth 4, A 0, C 4, G 0, T 0, ins 0, del 0; 5hmC: 1 of 1 called bases at or above 0.5');
    const q=await mk({tracks:[mdt],locus:MODS});ptr(body(q),'pointermove',{x:437,y:50});expect(tip(q)).toBe('');
  });
  it('after Base modifications then Strand, the readout and g carry no share',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),mn=await menu(m);
    pick(mn,'Color by','Strand');await m.settle();
    ptr(body(m),'pointermove',{x:437,y:50});expect(tip(m)).not.toContain('called bases');expect(tip(m)).toBe('');
    const g=await mk({tracks:[{...rdt,colorBy:'modifications'}],locus:'chr1:2,901-3,100'}),gm=await menu(g);
    pick(gm,'Color by','Strand');await g.settle();const t=g.track();t.focus();key(t,'g');
    await until(()=>live(g).startsWith('Grouped at'));expect(live(g)).not.toContain('no calls');expect(live(g)).not.toContain('called bases');
  });
  it('a click on the strip opens the coverage detail, also at a shared column (P12)',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'modifications'}],locus:'chr1:2,901-3,100'});
    click(m,437,50);await until(()=>m.$('.ak-detail'));expect(m.$('.ak-detail')!.textContent).toContain('Coverage');expect('group' in m.st()).toBe(false);
  });
  it('g in the mode appends the readout part',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'modifications'}],locus:'chr1:2,901-3,100'}),t=m.track();t.focus();key(t,'g');
    await until(()=>live(m).startsWith('Grouped at'));expect(live(m).endsWith('; no calls')).toBe(true);
  });
  it('the legend note says the cutoff picks colors only and counts bad and noML reads',async()=>{
    const at=(o:object,t=mdt,x:BrowserConfig={})=>mk({tracks:[{...t,colorBy:'modifications',...o}],locus:MODS,...x});
    let m=await at({});expect(legend(m)).toContain('Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.');m.b.destroy();m.el.remove();made=[];
    m=await at({modThreshold:0.7});expect(legend(m)).toContain('Cutoff 0.7 picks colors only.');m.b.destroy();m.el.remove();made=[];
    m=await at({},mot);expect(legend(m)).toContain('Cutoff 0.5 picks colors only. Reads without MM and ML draw plain. 5 reads have MM and ML that cannot be read. 1 read lists calls without ML probabilities and draws plain.');m.b.destroy();m.el.remove();made=[];
    m=await at({},rdt);expect(legend(m)).toContain('No read in view has MM and ML tags.');m.b.destroy();m.el.remove();made=[];
    m=await at({},mdt,{assembly:{chromSizes:H+'chrom.sizes'}});expect(legend(m)).toContain('Load a sequence to mark shared base changes. Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.');
  });
  it('shows no mods note before the calls arrive (Review Focus 1)',async()=>{
    const m=await mk({tracks:[mdt],locus:MODS});let go!:()=>void;const gate=new Promise<void>(r=>{go=r;}),orig=REAL;
    vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(async function(this:BrowserWorker,...a:Parameters<typeof orig>){await gate;return orig.apply(this,a);});
    pick(await menu(m),'Color by','Base modifications');await frame();await frame();
    expect(legend(m)).not.toContain('No read in view');go();await m.settle();expect(legend(m)).toContain('Cutoff 0.5 picks colors only.');
  });
  it('shows no mods note while the track asks to zoom in',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications',visibilityWindow:100}],locus:MODS});
    expect(m.track().textContent).toContain('Zoom in to see reads');expect(legend(m)).not.toContain('Cutoff');expect(legend(m)).not.toContain('No read in view');
    const t=m.b.getState();m.b.setState({...t,tracks:t.tracks.map(({visibilityWindow:_w,...x}:Record<string,unknown>)=>x)} as never);await m.settle();expect(legend(m)).toContain('Cutoff 0.5 picks colors only.');
  });
  it('modsCut shows in the column note, the fix as its title, Zoom in kept',async()=>{
    vi.spyOn(TrackHost.prototype as unknown as {modCalls():number},'modCalls').mockReturnValue(20);
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),n=m.track().querySelector('.ak-chip[data-tone=warn]')!.parentElement!;
    expect(n.querySelector('.ak-chip')!.textContent).toBe('truncated');expect(n.textContent).toContain('Base modifications from chr1:20,031: the window holds more calls');
    expect(n.querySelector('[title]')!.getAttribute('title')).toBe('Zoom in, or narrow the reads window:\nvisibilityWindow: 20000');expect([...n.querySelectorAll('button')].map(x=>x.textContent)).toContain('Zoom in');
  });
  it('a records truncation takes the note when both apply',async()=>{
    vi.spyOn(TrackHost.prototype as unknown as {modCalls():number},'modCalls').mockReturnValue(20);
    vi.spyOn(TrackHost.prototype as unknown as {quota():Budget},'quota').mockImplementation(()=>({...budget(),records:5}));
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),n=m.track().querySelector('.ak-chip[data-tone=warn]')!.parentElement!;
    expect(n.textContent).toContain('5 records drawn');expect(n.textContent).not.toContain('Base modifications from');
  });
  it('modsBad goes out once per track, as format with the track id',async()=>{
    const errs:BrowserTrackError[]=[],emit=GenomeBrowser.prototype['emit' as never] as (t:string,v:unknown)=>void;
    vi.spyOn(GenomeBrowser.prototype as unknown as {emit:typeof emit},'emit').mockImplementation(function(this:unknown,t,v){if(t==='error')errs.push(v as BrowserTrackError);return emit.call(this,t,v);});
    const bad=()=>errs.filter(e=>e.message.includes('their MM and ML cannot be read'));
    const m=await mk({tracks:[{...mot,colorBy:'modifications'}],locus:MODS});
    expect(bad()).toHaveLength(1);expect(bad()[0].code).toBe('format');expect(bad()[0].trackId).toBe(m.track().dataset.id);
    expect(bad()[0].message).toBe('5 reads of mo.bam: their MM and ML cannot be read (MN is 21 and SEQ holds 20 bases), so they draw without calls');
    m.b.setLocus('chr1:19,927-20,126');await m.settle();expect(bad()).toHaveLength(1);
    const d=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),o=await mk({tracks:[mot],locus:MODS});expect(d.b&&o.b&&bad()).toHaveLength(1);
  });
  const sect=(m:Awaited<ReturnType<typeof mk>>,t:string)=>[...m.$$('.ak-detail p')].find(x=>x.textContent===t)?.parentElement as HTMLElement|undefined;
  const trs=(e:HTMLElement)=>[...e.querySelectorAll('tbody tr')].map(r=>[...r.querySelectorAll('td')].map(c=>c.textContent));
  const CT='Base modifications, cutoff 0.5';
  const cover=async(m:Awaited<ReturnType<typeof mk>>,x=437,y=50)=>{click(m,x,y);await until(()=>m.$('.ak-detail')?.textContent?.includes('Coverage'));};
  const open=async(m:Awaited<ReturnType<typeof mk>>,name:string)=>{
    const t=m.track();t.focus();for(let i=0;i<30&&!live(m).startsWith(name+',');i++)key(t,']');expect(live(m).startsWith(name+',')).toBe(true);key(t,'Enter');
    await until(()=>m.$('.ak-detail')?.textContent?.includes('Tags, as given')&&m.$('.ak-detail [role=heading]')?.textContent===name);
  };
  it('the coverage detail at 20,026 counts by read strand',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});await cover(m);
    const s=sect(m,CT)!;expect(s).toBeDefined();
    expect([...s.querySelectorAll('thead th')].map(x=>x.textContent)).toEqual(['','At or above 0.5','Under 0.5','No call']);
    expect(trs(s)).toEqual([['Forward reads','2','1','0'],['Reverse reads','0','0','1']]);
    expect(s.textContent).toContain('By code, at or above 0.5: 5mC 1, 5hmC 1, 6mA 0, Other codes 0');expect(s.textContent).toContain('2 of 3 called bases at or above 0.5');
    expect(m.$('.ak-detail')!.textContent!.indexOf('Depth')).toBeLessThan(m.$('.ak-detail')!.textContent!.indexOf(CT));
    m.b.setState({...m.b.getState(),tracks:m.b.getState().tracks.map(t=>({...t,modCode:'h',modThreshold:0.8}))} as never);await m.settle();await cover(m);
    const h=sect(m,'Base modifications, cutoff 0.8')!;expect(h.textContent).toContain('By code, at or above 0.8: 5hmC 0');expect(h.textContent).not.toContain('6mA');expect(h.textContent).toContain('5hmC: 0 of 1 called bases at or above 0.8');
    const q=await mk({tracks:[mdt],locus:MODS});await cover(q,437,20);expect(sect(q,CT)).toBeUndefined();
  });
  it('the coverage detail says the cap stopped before a column at or after cut',async()=>{
    vi.spyOn(TrackHost.prototype as unknown as {modCalls():number},'modCalls').mockReturnValue(20);
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});await cover(m,460);
    const s=sect(m,CT)!;expect(s).toBeDefined();expect(s.querySelector('table')).toBeNull();
    expect(s.textContent).toBe(CT+'The call cap stopped before this column, so its calls were not read.');
  });
  it('the read detail of m03 lists its entry and 4 calls with byte ranges',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});await open(m,'m03');
    const s=sect(m,'Base modifications, from MM and ML')!;expect(s).toBeDefined();expect(s.querySelector('code')!.textContent).toBe('C+m. 4');
    expect([...s.querySelectorAll('thead th')].map(x=>x.textContent)).toEqual(['Position','Strand','Code','Probability']);
    expect(trs(s)).toEqual([['20,026','+','m','0.781 to 0.785'],['insertion or clip','+','m','0.352 to 0.355'],['insertion or clip','+','m','0.547 to 0.551'],['20,053','+','m','0.234 to 0.238']]);
    expect(s.textContent).not.toContain('First 200');
    const t=m.$('.ak-detail')!.textContent!;expect(t.indexOf('Base modifications, from')).toBeLessThan(t.indexOf('Tags, as given'));
  });
  it('the read detail shows Not read for a bad read and none without ML',async()=>{
    const m=await mk({tracks:[{...mot,colorBy:'modifications'}],locus:MODS});await open(m,'x1');
    let s=sect(m,'Base modifications, from MM and ML')!;expect(s.textContent).toBe('Base modifications, from MM and MLNot read: MN is 21 and SEQ holds 20 bases');expect(s.querySelector('table')).toBeNull();
    await open(m,'y1');s=sect(m,'Base modifications, from MM and ML')!;expect(trs(s).map(r=>r[3])).toContain('none');
  });
  it('the read detail notes the first 200 calls',async()=>{
    const real=BrowserWorker.prototype.detail;
    vi.spyOn(BrowserWorker.prototype,'detail').mockImplementationOnce(async function(this:BrowserWorker,...a:Parameters<typeof real>){
      const r=await real.apply(this,a) as {mods:{calls:unknown[];total:number}};return {...r,mods:{...r.mods,calls:Array.from({length:200},(_,i)=>[20000+i,false,'m',i%256]),total:250}};
    } as never);
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});await open(m,'m03');
    const s=sect(m,'Base modifications, from MM and ML')!;expect(trs(s)).toHaveLength(200);expect(s.textContent).toContain('First 200 of 250 calls');
  });
  it('only pixels change across the 9 cutoffs',async()=>{
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),t=m.track(),n0=jobs(m).length;
    const snap=async()=>{
      const res=await m.fetch.mock.results[m.fetch.mock.results.length-1].value as AlignmentData,pill=t.querySelector('[data-hidden]')?.textContent??'';
      t.focus();key(t,']');const of=/of (\d+)$/.exec(live(m))?.[1];
      await cover(m);const title=[...m.$$('.ak-detail p')].map(x=>x.textContent!).find(x=>x.startsWith('Base modifications, cutoff'))!;
      return {sub:m.sub(),pill,of,rows:res.layout.rows,tab:trs(sect(m,title)!).map(r=>[+r[1]+ +r[2],r[3]])};
    };
    const base=await snap();expect(base.of).toBeDefined();expect(base.tab).toHaveLength(2);
    for(let k=1;k<=9;k++){
      m.b.setState({...m.b.getState(),tracks:m.b.getState().tracks.map(({modThreshold:_x,...x}:Record<string,unknown>)=>k===5?x:{...x,modThreshold:k/10})} as never);await m.settle();
      expect(jobs(m)).toHaveLength(n0);expect(await snap(),String(k)).toEqual(base);
    }
  });
  it('no text of the mode says pass, fail or filter',async()=>{
    const BAD=/\b(pass|passes|passed|fail|fails|failed|filter|filters|filtered)\b/i;
    const m=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS}),mn=await menu(m);
    ptr(body(m),'pointermove',{x:437,y:50});
    const row=btn(mn,'Lower cutoff').parentElement!.parentElement!,texts=[m.$('.ak-legend')!.textContent!,tip(m),row.textContent!,mn.querySelector('[role=radiogroup][aria-label=Modification]')!.textContent!,NOTE,legend(m)];
    expect(row.textContent).toContain('Cutoff');
    await cover(m);texts.push(sect(m,CT)!.textContent!);m.b.destroy();m.el.remove();made=[];
    const r=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});await open(r,'m03');texts.push(sect(r,'Base modifications, from MM and ML')!.textContent!);r.b.destroy();r.el.remove();made=[];
    const b=await mk({tracks:[{...mot,colorBy:'modifications'}],locus:MODS});await open(b,'x1');texts.push(sect(b,'Base modifications, from MM and ML')!.textContent!);b.b.destroy();b.el.remove();made=[];
    vi.spyOn(TrackHost.prototype as unknown as {modCalls():number},'modCalls').mockReturnValue(20);
    const c=await mk({tracks:[{...mdt,colorBy:'modifications'}],locus:MODS});texts.push(c.track().textContent!);await cover(c,460);texts.push(sect(c,CT)!.textContent!);
    for(const x of texts)expect(x).not.toMatch(BAD);expect(texts.every(x=>x.length>0)).toBe(true);
  });
});
