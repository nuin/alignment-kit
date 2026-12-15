// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type GenomeBrowser} from '../src/genome-browser';
import {cell,cols,need,PANES_MAX,type Cell,type Pane} from '../src/browser/pane';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',H='https://h.test/';
let made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const n=String(url).replace(H,'');if(!/^(ref\.2bit|genes\.gff3\.gz(\.tbi)?)$/.test(n))return new Response('',{status:404});
    const b=new Uint8Array(readFileSync(dir+n)),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:4000,interval:5});
interface TV{name:string;cells:Cell[];held?:Cell['held'];data?:Cell['data'];hits:Cell['hits'];last?:Cell['last'];loading:boolean}
describe('pane geometry',()=>{
  it('gives one column the whole width',()=>{expect(cols(870,1)).toEqual([{left:0,width:870}]);});
  it('puts columns on whole pixels, the last one taking the remainder',()=>{
    const m=(W:number,n:number)=>cols(W,n).map(c=>[c.left,c.width]);
    expect(m(870,3)).toEqual([[0,284],[292,284],[584,286]]);
    expect(m(871,2)).toEqual([[0,431],[439,432]]);
    expect(m(250,3)).toEqual([[0,78],[86,78],[172,78]]);
    for(let W=200;W<=2000;W++)for(let n=1;n<=8;n++){const c=cols(W,n);for(const x of c)expect(Number.isInteger(x.left)&&Number.isInteger(x.width),`width ${W}, ${n} columns: left ${x.left}, width ${x.width}`).toBe(true);expect(c[n-1].left+c[n-1].width).toBe(W);}
  });
  it('needs 100 px per column and 8 px per gap, for at most 8 columns',()=>{expect(need(1)).toBe(100);expect(need(3)).toBe(316);expect(need(8)).toBe(856);expect(PANES_MAX).toBe(8);});
  it('starts a cell idle and empty, with its own lists',()=>{
    expect(cell()).toEqual({job:0,loading:false,progress:[0,0],forced:false,hits:[],hidden:0});
    const a=cell(),b=cell();expect(a.hits).not.toBe(b.hits);expect(a.progress).not.toBe(b.progress);
  });
});
describe('a browser with 1 pane',()=>{
  it('holds 1 pane and 1 cell per track, and a fetch after a pan out of the held window lands in that cell',async()=>{
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.2bit'},tracks:[{url:H+'genes.gff3.gz',name:'Genes'}],locus:'chr1:1-1000'});made.push({b,el});
    const x=b as unknown as {panes:Pane[];active:number;tracks:TV[]},tv=x.tracks.find(t=>t.name==='Genes')!;
    expect(x.panes).toHaveLength(1);expect(x.active).toBe(0);for(const t of x.tracks)expect(t.cells).toHaveLength(1);
    expect(x.panes[0].view).toEqual({contig:'chr1',start:0,end:1000});
    expect(x.panes[0].center.className).toBe('ak-center');expect(x.panes[0].tag.className).toBe('ak-tag');
    await until(()=>tv.cells[0].held&&!tv.loading);
    const first=tv.cells[0].held!;expect(first.contig).toBe('chr1');expect(tv.held).toBe(first);
    b.setLocus('chr1:20001-21000');expect(x.panes[0].view).toEqual({contig:'chr1',start:20000,end:21000});
    await until(()=>tv.cells[0].held!==first&&!tv.loading);
    const c=tv.cells[0],held=c.held!;
    expect(held.start).toBeLessThanOrEqual(20000);expect(held.end).toBeGreaterThanOrEqual(21000);
    expect(tv.held).toBe(held);expect(tv.data).toBe(c.data);expect(c.data!.type).toBe('feature');
    expect(c.pending).toBeUndefined();expect(c.loading).toBe(false);expect(c.job).toBeGreaterThanOrEqual(2);
    await frame();expect(c.last).toBe(c.data);expect(tv.last).toBe(c.last);expect(tv.hits).toBe(c.hits);
  });
});
