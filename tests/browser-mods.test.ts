// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {checkConfig,okCut} from '../src/browser/config';
import {cleanState} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
import {LIGHT,readColors} from '../src/browser/colors';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import type {AlignmentData} from '../src/browser/data/types';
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
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
}
describe('mods: legend and tiles',()=>{
  const lg=(m:Awaited<ReturnType<typeof mk>>)=>(m.b as unknown as {tracks:{id:string;legend:string[]}[]}).tracks.find(t=>t.id===m.track().dataset.id)!.legend;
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
