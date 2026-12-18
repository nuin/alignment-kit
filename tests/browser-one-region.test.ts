// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {readFileSync,writeFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {TrackHost} from '../src/browser/host';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',F=dir+'one-region.json',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
const files:Record<string,string>={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf'};
const r3=(v:unknown):unknown=>typeof v==='number'?Math.round(v*1000)/1000:v;
let calls:unknown[][]=[],jobs:{track:unknown;contig:unknown;start:unknown;end:unknown;bpPerPx:unknown}[]=[],made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ids=new WeakMap<object,number>();let nid=0;
beforeEach(()=>{
  nid=0;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=raw(f),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(function(this:HTMLCanvasElement){
    if(!ids.has(this))ids.set(this,nid++);const i=ids.get(this)!,store:Record<string,unknown>={globalAlpha:1,lineWidth:1,textAlign:'left',font:'10px sans-serif'};
    return new Proxy(store,{
      get:(t,k:string)=>{
        if(k==='measureText')return (s:string)=>({width:s.length*6});
        if(k in t)return t[k];
        return (...a:unknown[])=>{calls.push([i,k,...a.map(r3)]);};
      },
      set:(t,k:string,v)=>{t[k]=v;calls.push([i,'=',k,r3(v)]);return true;},
    }) as never;
  });
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
  const orig=TrackHost.prototype.fetch;
  vi.spyOn(TrackHost.prototype,'fetch').mockImplementation(function(this:TrackHost,job,signal,progress){
    jobs.push({track:job.track,contig:job.contig,start:job.start,end:job.end,bpPerPx:r3(job.bpPerPx)});
    return orig.call(this,job,signal,progress);
  });
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();history.replaceState(null,'',location.pathname+location.search);});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:8000,interval:5});
const CFG:BrowserConfig={worker:false,assembly:{sequence:H+'ref.2bit'},tracks:[{url:H+'genes.gff3.gz',name:'Genes'},{url:H+'reads.bam',name:'Sample A'},{url:H+'signal.bw',name:'ATAC'},{url:H+'variants.vcf',name:'Variants'}],locus:'chr1:5,001-6,000'};
it('a config without sources draws, fetches and saves state as at 9f33f33',async()=>{
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,CFG);made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!;
  await until(()=>{const s=[...root.querySelectorAll('[data-sub]')];return s.length>0&&s.every(x=>!(x.textContent||'').includes('oading'))&&!root.querySelector('[role=progressbar]');});
  await frame();await frame();
  const settled=jobs.length;calls=[];(b as unknown as {refresh():void}).refresh();await frame();await frame();
  expect(jobs.length).toBe(settled);
  const now={calls,jobs:[...jobs].sort((x,y)=>String(x.track).localeCompare(String(y.track))||Number(x.start)-Number(y.start)),state:b.getState()};
  if(process.env.UPDATE_BASELINE)writeFileSync(F,JSON.stringify(now));
  expect(now.calls.length).toBeGreaterThan(0);expect(now.jobs.length).toBeGreaterThan(0);
  expect(JSON.parse(JSON.stringify(now))).toEqual(JSON.parse(readFileSync(F,'utf8')));
});
