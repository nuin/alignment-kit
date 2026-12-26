// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import type {TrackView} from '../src/browser/track-view';
import type {VariantData} from '../src/browser/data/types';
import type {FetchJob} from '../src/browser/host-util';
import {GT_CELLS} from '../src/formats/limits';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/',GT=['gt/gt.vcf.gz','gt/gt.vcf.gz.tbi'];
let made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const n=String(url).replace(H,'').replace(/\?.*$/,'');if(!GT.includes(n))return new Response('',{status:404});
    const b=raw(n),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
interface Call{i:number;j:FetchJob;res:(d:VariantData)=>void;done:boolean}
type In={tracks:TrackView[];panes:{view:{contig:string;start:number;end:number}}[];worker:{fetch:(j:FetchJob,p:unknown,k:object)=>Promise<VariantData>};active:number;setView(v:object,p:object):void;setOptions(tv:TrackView,p:object):void;activate(p:object):void};
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!(await f()))throw new Error('not yet');},{timeout:4000,interval:5});
const SPANS=Array.from({length:8},(_,i)=>`chr1:${i*1000+1}-${i*1000+900}`).join(' ');
/** A browser of 8 regions with a genotype track whose fetches the test resolves, each with `cells` bytes of calls (12 samples per row). */
async function mk(n=8){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,tracks:[{url:H+'gt/gt.vcf.gz',name:'Cohort',genotypes:true}],locus:SPANS.split(' ').slice(0,n).join(' ')} as BrowserConfig);made.push({b,el});
  const x=b as unknown as In,calls:Call[]=[],errs:string[]=[];b.on('error',e=>errs.push(e.message));
  x.worker.fetch=(j,_p,k)=>new Promise<VariantData>(res=>{calls.push({i:x.panes.indexOf(k as never),j,res,done:false});});
  const tv=x.tracks[0],cap=()=>errs.filter(m=>m.startsWith('Genotypes of'));
  await until(()=>calls.length>=n);
  const give=async(i:number,cells:number)=>{
    const c=calls.filter(q=>q.i===i&&!q.done).pop();expect(c,`call of pane ${i}`).toBeTruthy();c!.done=true;
    c!.res({type:'variant',contig:'chr1',start:c!.j.start,end:c!.j.end,records:[],at:{start:new Int32Array(0),end:new Int32Array(0),cls:new Uint8Array(0)},gt:{n:12,rows:cells/12,cells:new Uint8Array(cells),seen:1}} as unknown as VariantData);await frame();await frame();
  };
  const held=()=>tv.cells.map(c=>c.data?.type==='variant'?c.data.gt?.cells.length??0:0);
  const away=(i:number,at:number)=>x.setView({contig:'chr1',start:at,end:at+899},x.panes[i]);
  return {b,x,tv,calls,errs,cap,give,held,away};
}
const M3=3_000_000,M1=1_000_000;
const drawn=(h:number[])=>h.flatMap((c,i)=>c>0?[i]:[]);
describe('genotype cells across regions',()=>{
  it('keeps the same pane set in any arrival order',async()=>{
    for(const order of [[0,1,2,3,4,5,6,7],[7,6,5,4,3,2,1,0],[4,0,7,2,5,1,6,3],[6,3,5,0,7,4,1,2]]){
      const m=await mk();m.x.activate(m.x.panes[5]);
      for(const i of order)await m.give(i,M3);
      expect(drawn(m.held())).toEqual([0,1,2,3,5]);expect(m.held().reduce((a,b)=>a+b,0)).toBe(15_000_000);
      expect((m.tv.cells[4].data as VariantData).gt).toMatchObject({n:12,rows:M3/12});
      expect(m.tv.gtOver).toBe(true);expect(m.cap()).toHaveLength(1);
      m.b.destroy();
    }
  });
  it('keeps the matrix of the active pane',async()=>{
    for(const order of [[0,1,2,3,4,5,6,7],[7,6,5,4,3,2,1,0],[2,7,0,6,1,5,3,4]]){
      const m=await mk();m.x.activate(m.x.panes[7]);
      for(const i of order)await m.give(i,M3);
      expect(m.held()[7]).toBe(M3);expect(drawn(m.held())).toEqual([0,1,2,3,7]);
      m.b.destroy();
    }
  });
  it('lets a pending pane keep its slot',async()=>{
    const m=await mk();
    for(const i of [0,1,2,3,4])await m.give(i,M3);
    expect(drawn(m.held())).toEqual([0,1,2,3,4]);
    m.away(1,9001);await until(()=>m.calls.some(c=>c.i===1&&!c.done));
    await m.give(6,M3);
    expect(m.held()[6]).toBe(0);expect(m.held()[1]).toBe(M3);
    await m.give(1,M3);
    expect(drawn(m.held())).toEqual([0,1,2,3,4]);
  });
  it('brings rows back after a zoom and reports a second overflow',async()=>{
    const m=await mk();
    for(let i=0;i<8;i++)await m.give(i,M3);
    expect(m.cap()).toHaveLength(1);expect(m.cap()[0]).toContain('regions draw no rows');
    for(let i=0;i<8;i++)m.away(i,10001+i*100);
    await until(()=>m.calls.filter(c=>!c.done).length>=8);
    for(let i=0;i<8;i++)await m.give(i,M1);
    expect(drawn(m.held())).toEqual([0,1,2,3,4,5,6,7]);expect(m.tv.gtOver).toBe(false);expect(m.cap()).toHaveLength(1);
    for(let i=0;i<8;i++)m.away(i,8001+i*100);
    await until(()=>m.calls.filter(c=>!c.done).length>=8);
    for(let i=0;i<8;i++)await m.give(i,M3);
    expect(m.tv.gtOver).toBe(true);expect(m.cap()).toHaveLength(2);
  });
  it('clears the flag when genotypes turn off',async()=>{
    const m=await mk();
    for(let i=0;i<8;i++)await m.give(i,M3);
    expect(m.tv.gtOver).toBe(true);expect(m.cap()).toHaveLength(1);
    m.x.setOptions(m.tv,{genotypes:false});expect(m.tv.gtOver).toBe(false);
    m.x.setOptions(m.tv,{genotypes:true});
    await until(()=>m.calls.filter(c=>!c.done).length>=8);
    for(let i=0;i<8;i++)await m.give(i,M3);
    expect(m.tv.gtOver).toBe(true);expect(m.cap()).toHaveLength(2);
  });
  it('gives a region without drawn rows no scrollbar, wheel or keys',async()=>{
    const m=await mk(1),t=m.tv;m.x.setOptions(t,{sampleHeight:1});t.setHeight(30);
    const wheel=()=>{const e=new WheelEvent('wheel',{deltaY:3,clientX:5,clientY:24,bubbles:true,cancelable:true});t.body.dispatchEvent(e);return e.defaultPrevented;};
    const down=()=>{const e=new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true});t.el.dispatchEvent(e);return e.defaultPrevented;};
    const bar=()=>!(t.body.querySelector<HTMLElement>('.ak-gtbar')?.hidden??true);
    const off=()=>{expect(t.cells[0].gt).toBeUndefined();expect(bar()).toBe(false);expect(t.el.hasAttribute('aria-keyshortcuts')).toBe(false);expect(wheel()).toBe(false);expect(down()).toBe(false);expect(t.gtRow).toBe(0);expect(t.gtCursor).toBe(-1);};
    // one region past the cap: its bytes are dropped and it draws no rows
    await m.give(0,GT_CELLS+12);expect(m.held()).toEqual([0]);expect(t.gtOver).toBe(true);off();
    // above 5,000 records the window comes as density, without cells
    m.away(0,9001);await until(()=>m.calls.some(c=>!c.done));
    const c=m.calls.find(q=>!q.done)!;c.done=true;c.res({type:'variant',contig:'chr1',start:c.j.start,end:c.j.end,records:[],at:{start:new Int32Array(0),end:new Int32Array(0),cls:new Uint8Array(0)},density:Float32Array.of(1,2,3)} as unknown as VariantData);await frame();await frame();
    expect((t.cells[0].data as VariantData).density).toBeTruthy();off();
    // a window that fits draws its rows, and the bar, the wheel and the keys come back
    m.away(0,10001);await until(()=>m.calls.some(c=>!c.done));await m.give(0,120);
    expect(t.cells[0].gt).toBeDefined();expect(bar()).toBe(true);expect(t.el.getAttribute('aria-keyshortcuts')).toContain('ArrowDown');expect(wheel()).toBe(true);expect(t.gtRow).toBe(3);expect(down()).toBe(true);expect(t.gtCursor).toBe(0);
  });
  it('shows the note of the drawn regions',async()=>{
    const m=await mk();
    for(let i=0;i<8;i++)await m.give(i,M3);
    await until(()=>document.body.textContent?.includes('Genotypes drawn in 5 of 8 regions'));
  });
});
