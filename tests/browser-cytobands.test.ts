// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {checkConfig} from '../src/browser/config';
import {cytoAt,parseCytobands,STAINS,type Cyto} from '../src/browser/cytobands';
import {cytobandNone,line} from '../src/browser/msg';
import {readColors} from '../src/browser/colors';
import {PLAIN_CAP} from '../src/formats/limits';
import type {BrowserTrackError} from '../src/formats/errors';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder(),BAND=readFileSync(dir+'cytoBand.txt','utf8');
const H='https://h.test/',same=(n:string)=>n;
/** cytoBandIdeo rows out of start order, with the row UCSC writes for an unbanded contig. */
const IDEO='chr1\t14000\t40000\tq\tgpos\nchr1\t0\t14000\tp\tgneg\nchr2\t0\t12000\t\tgneg\n';
let files:Record<string,Uint8Array>={},gate:Promise<void>|undefined,total:number|undefined,calls:{url:string;auth:string|null}[]=[],made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  files={'chrom.sizes':raw('chrom.sizes'),'cytoBand.txt':raw('cytoBand.txt'),'cytoBandIdeo.txt.gz':gzipSync(IDEO)};total=undefined;calls=[];gate=undefined;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const u=new URL(String(url)),hd=new Headers(init?.headers),b=files[u.pathname.slice(1)];calls.push({url:u.href,auth:hd.get('Authorization')});
    // A path under /slow/ answers once `gate` settles.
    if(u.pathname.startsWith('/slow/'))await gate;
    if(b===undefined)return new Response('',{status:404});
    const m=/bytes=(\d+)-(\d+)/.exec(hd.get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${(u.pathname==='/chrom.sizes'?undefined:total)??b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
/** A browser over chr1 (40,000) and chr2 (12,000) with `cytobands` on the assembly; the errors are those of start-up. */
async function mk(cytobands:unknown,config:BrowserConfig={},assembly:Record<string,unknown>={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...config,assembly:{chromSizes:H+'chrom.sizes',...assembly,...(cytobands===undefined?{}:{cytobands})} as BrowserConfig['assembly']});made.push({b,el});
  const errors:BrowserTrackError[]=[];b.on('error',e=>errors.push(e));await new Promise(r=>setTimeout(r,5));
  const cyto=()=>(b as unknown as {asm:{cyto:Map<string,Cyto>}}).asm.cyto;
  // The read of a cytoband file ends after start-up, with bands or with an error; a file under /slow/ ends when the test says.
  if((cytobands instanceof File||(typeof cytobands==='string'&&cytobands&&!cytobands.includes('/slow/'))))await vi.waitFor(()=>{if(!errors.length&&!cyto().size)throw new Error('the cytoband read has not ended');},{timeout:30000,interval:5});
  return {b,el,errors,get cyto(){return cyto();}};
}
/** The palette a browser draws with: the stylesheet tokens of its root, the light values in jsdom. */
const palette=(el:HTMLElement)=>readColors(el.querySelector<HTMLElement>('.ak-browser')!);
const rowsOf=(c:Cyto)=>c.name.map((n,i)=>[c.start[i],c.end[i],STAINS[c.stain[i]],n]);

describe('parseCytobands',()=>{
  it('reads the 5 UCSC columns into typed arrays sorted by start',()=>{
    const {bands,warn}=parseCytobands(BAND,'cytoBand.txt',same),c=bands.get('chr1')!;
    expect(warn).toBeUndefined();expect([...bands.keys()]).toEqual(['chr1','chr2']);
    expect(c.start).toBeInstanceOf(Float64Array);expect(c.end).toBeInstanceOf(Float64Array);expect(c.stain).toBeInstanceOf(Uint8Array);
    expect(rowsOf(c)).toEqual([[0,8000,'gneg','p12'],[8000,12000,'gpos50','p11.2'],[12000,14000,'acen','p11.1'],[14000,16000,'acen','q11'],[16000,19000,'gvar','q21.1'],[19000,24000,'gpos75','q21.31'],[24000,30000,'gneg','q21.32'],[30000,32000,'stalk','q22'],[32000,40000,'gpos100','q23']]);
    expect(rowsOf(bands.get('chr2')!)).toEqual([[0,12000,'gneg','p1']]);
  });
  it('sorts rows by start, skips # and blank lines, and takes CRLF-free text',()=>{
    const {bands,warn}=parseCytobands('#chrom\tchromStart\n\nchr1\t500\t900\tb\tgpos25\nchr1\t0\t500\ta\tgpos33\n\n','c.txt',same);
    expect(warn).toBeUndefined();expect(rowsOf(bands.get('chr1')!)).toEqual([[0,500,'gpos33','a'],[500,900,'gpos25','b']]);
  });
  it('reads gpos as gpos100 and an unknown or missing stain as gneg, and cuts a name at 64 characters',()=>{
    const long='q'.repeat(70),{bands}=parseCytobands(`chr1\t0\t10\ta\tgpos\nchr1\t10\t20\tb\tfoo\nchr1\t20\t30\t${long}\tgpos66\nchr1\t30\t40\td\n`,'c.txt',same),c=bands.get('chr1')!;
    expect([...c.stain].map(i=>STAINS[i])).toEqual(['gpos100','gneg','gpos66','gneg']);expect(c.name[2]).toBe('q'.repeat(64));expect(c.name[3]).toBe('d');
  });
  it('gives no entry to a cytoBandIdeo contig whose only row has an empty name and gneg',()=>{
    const {bands,warn}=parseCytobands(IDEO,'cytoBandIdeo.txt',same);
    expect(warn).toBeUndefined();expect(bands.has('chr2')).toBe(false);expect(rowsOf(bands.get('chr1')!)).toEqual([[0,14000,'gneg','p'],[14000,40000,'gpos100','q']]);
  });
  it('maps names through canon and drops rows on a contig it does not know',()=>{
    const {bands,warn}=parseCytobands('1\t0\t10\ta\tgneg\nchrUn_x\t0\t10\tu\tgneg\n','c.txt',n=>n==='1'?'chr1':undefined);
    expect(warn).toBeUndefined();expect([...bands.keys()]).toEqual(['chr1']);
  });
  it('a file with no row on an assembly contig warns with cytobandNone',()=>{
    const {bands,warn}=parseCytobands('chrZ\t0\t10\tp1\tgneg\nchrY\t0\t10\tp2\tgneg\n','b.txt',()=>undefined);
    expect(warn).toEqual(cytobandNone('b.txt','chrZ'));expect(bands.size).toBe(0);
  });
  it('unbanded cytoBandIdeo rows on assembly contigs give no warning',()=>{
    const {bands,warn}=parseCytobands('chr1\t0\t1000\t\tgneg\n','b.txt',n=>n==='chr1'?'chr1':undefined);
    expect(warn).toBeUndefined();expect(bands.size).toBe(0);
  });
  it('a file with comments only or no rows gives no warning',()=>{
    expect(parseCytobands('#c\n\n','b.txt',same).warn).toBeUndefined();expect(parseCytobands('','b.txt',same).warn).toBeUndefined();
  });
  it('skips a row with a start or end that is not a whole number, or an end below its start, and warns once for the first',()=>{
    const t='chr1\t0\t10\ta\tgneg\n#c\nchr1\tx\t20\tb\tgneg\nchr1\t20\t30\tc\tgneg\nchr1\t40\t30\td\tgneg\nchr1\t40\t4.5\te\tgneg\nchr1\t\t9\tf\tgneg\nchr1\n';
    const {bands,warn}=parseCytobands(t,'cytoBand.txt',same);
    expect(bands.get('chr1')!.name).toEqual(['a','c']);
    expect(warn!.what).toBe('cytoBand.txt line 3 column 2');expect(warn!.cause).toBe('start and end must be whole numbers, the end at or above the start; rows skipped: 5');
    const w=parseCytobands('chr1\t40\t30\td\tgneg\n','b.txt',same).warn!;expect(w.what).toBe('b.txt line 1 column 3');expect(w.cause).toContain('; rows skipped: 1');
  });
  it('keeps 1,000,000 of 1,000,005 rows with no warning',()=>{
    let t='';for(let i=0;i<1000005;i++)t+=`chr1\t${i}\t${i+1}\tb\tgneg\n`;
    const {bands,warn}=parseCytobands(t,'c.txt',same);expect(t.length).toBeLessThan(PLAIN_CAP);
    expect(warn).toBeUndefined();expect(bands.get('chr1')!.start.length).toBe(1000000);expect(bands.get('chr1')!.name.length).toBe(1000000);
  },30000);
});

describe('cytoAt',()=>{
  it('names the band under a 0-based position',()=>{
    const c=parseCytobands(BAND,'cytoBand.txt',same).bands.get('chr1')!;
    expect(cytoAt(c,20000)).toBe('q21.31');expect(cytoAt(c,1500)).toBe('p12');expect(cytoAt(c,14000)).toBe('q11');expect(cytoAt(c,13999)).toBe('p11.1');expect(cytoAt(c,0)).toBe('p12');expect(cytoAt(c,39999)).toBe('q23');
    expect(cytoAt(c,40000)).toBeUndefined();expect(cytoAt(c,-1)).toBeUndefined();expect(cytoAt(undefined,5)).toBeUndefined();
    const gap=parseCytobands('chr1\t0\t10\ta\tgneg\nchr1\t20\t30\tb\tgneg\n','c.txt',same).bands.get('chr1')!;expect(cytoAt(gap,15)).toBeUndefined();expect(cytoAt(gap,20)).toBe('b');
  });
});

describe('ideogram in the view and in exports',()=>{
  /** The fill of every fillRect, per canvas context, as highlights do. */
  const fills=()=>{const all:string[]=[];vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((()=>{const x=ctx();return new Proxy(x,{get:(t,k:string)=>k==='fillRect'?()=>{all.push(String(t.fillStyle));}:Reflect.get(t,k),set:(t,k:string,v)=>Reflect.set(t,k,v)});}) as never);return all;};
  const frame=()=>new Promise(r=>setTimeout(r,40));
  it('paint draws the bands of the contig in view on the head canvas, and the plain bar without them',async()=>{
    const f=fills(),a=await mk(H+'cytoBand.txt',{locus:'chr1:1-40000'}),k=palette(a.el);await frame();expect(a.errors).toEqual([]);
    expect(f).toContain(k.band);expect(f).toContain(k.bandVar);expect(f).not.toContain(k.lineStrong);
    f.length=0;a.b.setLocus('chr2:1-12000');await frame();expect(f).not.toContain(k.band);expect(f).not.toContain(k.lineStrong);
    const g=fills();await mk(undefined,{locus:'chr1:1-40000'});await frame();expect(g).toContain(k.lineStrong);expect(g).not.toContain(k.band);
  });
  it('exportSvg holds the band rects and the 2 triangles, then the arm outlines, before the closed lens path, inside the ruler group',async()=>{
    const {b,el}=await mk(H+'cytoBand.txt',{locus:'chr1:10001-20000'}),k=palette(el),bd=`fill="${k.band}"`;await frame();
    const svg=b.exportSvg(),g=svg.slice(svg.indexOf('data-part="ruler"')),ruler=g.slice(0,g.indexOf('</g></g>'));
    const body=ruler.indexOf(`stroke="${k.lineStrong}"`),band=ruler.lastIndexOf(bd),acen=ruler.lastIndexOf(`fill="${k.bandAcen}"`),lens=ruler.indexOf(`stroke="${k.accent}" stroke-width="1.5"`);
    expect(band).toBeGreaterThan(0);expect(body).toBeGreaterThan(band);expect(body).toBeGreaterThan(acen);expect(lens).toBeGreaterThan(body);
    expect(ruler.match(new RegExp(`<rect[^>]*${bd}`,'g'))).toHaveLength(3);expect(ruler).toContain(`${bd} fill-opacity="0.5"`);expect(ruler.match(new RegExp(`<path[^>]*fill="${k.bandAcen}"`,'g'))).toHaveLength(2);expect(ruler.match(new RegExp(`<rect[^>]*height="3" fill="${k.bandVar}"`,'g'))).toHaveLength(1);
    // The lens has no fill and ends on its first point.
    const d=new RegExp(`<path d="(M[^"]*)" fill="none" stroke="${k.accent}" stroke-width="1.5"`).exec(ruler)![1],first=/^M([\d.]+ [\d.]+)L/.exec(d)![1];expect(d.endsWith('L'+first)).toBe(true);
    expect(ruler).not.toContain('fill-opacity="0.35"');
    const plain=(await mk(undefined,{locus:'chr1:10001-20000'})).b.exportSvg();expect(plain).toContain('fill-opacity="0.35"');expect(plain).not.toContain(bd);
  });
});
describe('overview row with cytobands',()=>{
  const ptr=(el:Element,type:string,x=0)=>{const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:x});Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'}});el.dispatchEvent(e);};
  const parts=(el:HTMLElement)=>({ov:el.querySelectorAll<HTMLElement>('.ak-ruler')[0],pos:()=>el.querySelector('[data-pos]')!.textContent,cell:()=>[...el.querySelector('[data-contig]')!.children].map(c=>c.textContent)});
  it('centers on a press and release and zooms on a drag, as without cytobands',async()=>{
    const {b}=await mk(H+'cytoBand.txt',{locus:'chr1:1001-2000'}),{ov}=parts(made[0].el);
    ptr(ov,'pointerdown',435);ptr(ov,'pointerup',435);expect(b.getLocus()).toEqual({contig:'chr1',start:19501,end:20500});
    ptr(ov,'pointerdown',100);ptr(ov,'pointermove',300);ptr(ov,'pointerup',300);expect(b.getLocus()).toEqual({contig:'chr1',start:4310,end:13677});
  });
  it('the footer names the band under the pointer, and the position alone where no band lies',async()=>{
    files['gap.txt']=te.encode('chr1\t0\t10000\tp1\tgneg\nchr1\t30000\t40000\tq1\tgpos50\n');
    await mk(H+'cytoBand.txt',{locus:'chr1:1001-2000'});const a=parts(made[0].el);
    ptr(a.ov,'pointermove',435);expect(a.pos()).toBe('chr1:20,001 q21.31');ptr(a.ov,'pointermove',8);expect(a.pos()).toBe('chr1:1 p12');ptr(a.ov,'pointermove',870);expect(a.pos()).toBe('chr1:40,000 q23');
    ptr(a.ov,'pointerleave');expect(a.pos()).toBe('');
    await mk(H+'gap.txt',{locus:'chr1:1001-2000'});const g=parts(made[1].el);ptr(g.ov,'pointermove',435);expect(g.pos()).toBe('chr1:20,001');
    await mk(undefined,{locus:'chr1:1001-2000'});const n=parts(made[2].el);ptr(n.ov,'pointermove',435);expect(n.pos()).toBe('chr1:20,001');
  });
  it('the contig cell names the band at the view center on a third line, and has 2 lines where no band lies',async()=>{
    const {b}=await mk(H+'cytoBandIdeo.txt.gz',{locus:'chr1:1001-2000'}),a=parts(made[0].el);expect(a.cell()).toEqual(['chr1','40,000 bp','p']);
    b.setLocus('chr1:20001-21000');expect(a.cell()).toEqual(['chr1','40,000 bp','q']);
    // data-band is on the cell while it has 3 lines: the stylesheet then keeps it 44 px tall.
    const cc=made[0].el.querySelector('[data-contig]')!;expect(cc.hasAttribute('data-band')).toBe(true);
    b.setLocus('chr2:1-1000');expect(a.cell()).toEqual(['chr2','12,000 bp']);expect(cc.hasAttribute('data-band')).toBe(false);
    b.setLocus('chr1:1-100');expect(a.cell()).toEqual(['chr1','40,000 bp','p']);
    await mk(H+'cytoBand.txt',{locus:'chr1:1001-2000'});expect(parts(made[1].el).cell()).toEqual(['chr1','40,000 bp','p12']);
    await mk(undefined,{locus:'chr1:1001-2000'});expect(parts(made[2].el).cell()).toEqual(['chr1','40,000 bp']);
  });
});
describe('assembly.cytobands',()=>{
  const frame=()=>new Promise(r=>setTimeout(r,40)),cell=(el:HTMLElement)=>[...el.querySelector('[data-contig]')!.children].map(c=>c.textContent);
  /** `mk`, or 'pending' when createBrowser has not resolved after 5,000 ms. */
  const soon=(...a:Parameters<typeof mk>)=>Promise.race([mk(...a),new Promise<'pending'>(r=>setTimeout(()=>r('pending'),5000))]);
  it('a file whose host never answers leaves createBrowser resolved, with no bands and no error',async()=>{
    gate=new Promise(()=>{});files['slow/cytoBand.txt']=raw('cytoBand.txt');
    const m=await soon(H+'slow/cytoBand.txt',{locus:'chr1:1001-2000'});if(m==='pending')throw new Error('createBrowser waits for the cytoband file');
    expect(m.cyto.size).toBe(0);expect(m.errors).toEqual([]);expect(cell(m.el)).toEqual(['chr1','40,000 bp']);expect(m.b.getLocus()).toEqual({contig:'chr1',start:1001,end:2000});
    // The ID is taken while the read runs.
    expect(calls.map(x=>x.url)).toContain(H+'slow/cytoBand.txt');m.b.destroy();
  });
  it('a file that arrives after start-up draws its bands and names the band in the contig cell',async()=>{
    let go=()=>{};gate=new Promise(r=>{go=r;});files['slow/cytoBand.txt']=raw('cytoBand.txt');
    const all:string[]=[];vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation((()=>{const x=ctx();return new Proxy(x,{get:(t,k:string)=>k==='fillRect'?()=>{all.push(String(t.fillStyle));}:Reflect.get(t,k),set:(t,k:string,v)=>Reflect.set(t,k,v)});}) as never);
    const m=await soon(H+'slow/cytoBand.txt',{locus:'chr1:1-40000'});if(m==='pending')throw new Error('createBrowser waits for the cytoband file');
    const k=palette(m.el);await frame();expect(m.cyto.size).toBe(0);expect(all).toContain(k.lineStrong);expect(all).not.toContain(k.band);expect(cell(m.el)).toEqual(['chr1','40,000 bp']);
    all.length=0;go();await frame();
    expect(m.cyto.get('chr1')!.name).toHaveLength(9);expect(all).toContain(k.band);expect(all).not.toContain(k.lineStrong);expect(cell(m.el)).toEqual(['chr1','40,000 bp','q21.31']);expect(m.errors).toEqual([]);
    expect(m.b.exportSvg()).toContain(`fill="${k.band}"`);
  });
  it('a file that fails after start-up is one error with trackId cytobands, and none after destroy',async()=>{
    let go=()=>{};gate=new Promise(r=>{go=r;});
    const m=await soon(H+'slow/gone.txt');if(m==='pending')throw new Error('createBrowser waits for the cytoband file');
    expect(m.errors).toEqual([]);go();await frame();
    expect(m.errors).toHaveLength(1);expect(m.errors[0]).toMatchObject({code:'http',trackId:'cytobands'});expect(m.cyto.size).toBe(0);
    gate=new Promise(r=>{go=r;});files['slow/cytoBand.txt']=raw('cytoBand.txt');
    const d=await soon(H+'slow/cytoBand.txt');if(d==='pending')throw new Error('createBrowser waits for the cytoband file');
    d.b.destroy();go();await frame();expect(d.errors).toEqual([]);expect(d.cyto.size).toBe(0);
  });
  it('an empty cytobands string is no file: no fetch, no error and no ID taken',async()=>{
    files['genes.gff3.gz']=raw('genes.gff3.gz');files['genes.gff3.gz.tbi']=raw('genes.gff3.gz.tbi');
    const {b,cyto,errors}=await mk('',{tracks:[{url:H+'genes.gff3.gz',id:'cytobands'}]});
    expect(errors).toEqual([]);expect(cyto.size).toBe(0);expect(calls.map(x=>x.url).filter(u=>!u.includes('genes.gff3.gz'))).toEqual([H+'chrom.sizes']);expect(b.getState().tracks.map(t=>t.id)).toEqual(['cytobands']);
  });
  it('has no bands without a file',async()=>{const {cyto,errors}=await mk(undefined);expect(cyto.size).toBe(0);expect(errors).toEqual([]);});
  it('loads a cytoBand.txt URL and a gzip cytoBandIdeo.txt onto chr1, sorted by start',async()=>{
    const a=await mk(H+'cytoBand.txt');expect(a.errors).toEqual([]);expect(a.cyto.get('chr1')!.name).toEqual(['p12','p11.2','p11.1','q11','q21.1','q21.31','q21.32','q22','q23']);expect(a.cyto.get('chr2')!.name).toEqual(['p1']);
    const g=await mk(H+'cytoBandIdeo.txt.gz');expect(g.errors).toEqual([]);expect([...g.cyto.get('chr1')!.start]).toEqual([0,14000]);expect(g.cyto.has('chr2')).toBe(false);
  });
  it('maps a file naming 1 onto chr1 through the alias table and drops contigs the assembly lacks',async()=>{
    files['num.txt']=te.encode('1\t0\t40000\tp1\tgpos50\nchrUn_x\t0\t500\tu1\tgneg\n');
    const {cyto,errors}=await mk(H+'num.txt',{},{aliases:{chr1:['1']}});
    expect(errors).toEqual([]);expect([...cyto.keys()]).toEqual(['chr1']);expect(cyto.get('chr1')!.name).toEqual(['p1']);
  });
  it('loads a File, skips its bad rows and emits one format warning naming the file, the line and the column',async()=>{
    const f=new File(['chr1\t0\t100\ta\tgneg\nchr1\t100\t200\tb\tgneg\nchr1\tx\t300\tc\tgneg\nchr1\t300\t400\td\tgneg\nchr1\t500\t400\te\tgneg\nchr2\t0\t9\tf\tgneg\n'],'cytoBand.txt');
    const {cyto,errors,b}=await mk(f);
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'format',trackId:'cytobands'});
    expect(errors[0].message).toContain('cytoBand.txt');expect(errors[0].message).toContain('line 3');expect(errors[0].message).toContain('column 2');expect(errors[0].message).toBe('cytoBand.txt line 3 column 2: start and end must be whole numbers, the end at or above the start; rows skipped: 2');expect(errors[0].fix).toMatch(/:\n/);
    expect(cyto.get('chr1')!.name).toEqual(['a','b','d']);expect(cyto.get('chr2')!.name).toEqual(['f']);
    expect('cytobands' in b.exportSession().assembly!).toBe(false);expect(b.exportSession().assembly!.chromSizes).toBe(H+'chrom.sizes');
  });
  it('the browser emits one error with trackId cytobands for a file of 0 matching rows',async()=>{
    const {errors,cyto}=await mk(new File(['chrZ\t0\t10\tp1\tgneg\n'],'b.txt'));
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'format',trackId:'cytobands'});expect(errors[0].message).toBe(line(cytobandNone('b.txt','chrZ')));expect(errors[0].fix).toMatch(/:\n/);expect(cyto.size).toBe(0);
  });
  it('keeps a URL in exportSession',async()=>{const {b}=await mk(H+'cytoBand.txt');expect(b.exportSession().assembly!.cytobands).toBe(H+'cytoBand.txt');});
  it('reports a 404 once with trackId cytobands and still starts',async()=>{
    const {b,cyto,errors}=await mk(H+'gone.txt');
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'http',trackId:'cytobands'});expect(errors[0].message).toContain('gone.txt');expect(cyto.size).toBe(0);expect(b.getLocus().contig).toBe('chr1');
  });
  it('reports a cut gzip file once, and a File that cannot be read as the cytobandRead message',async()=>{
    files['bad.txt.gz']=gzipSync(BAND).subarray(0,40);
    const {cyto,errors}=await mk(H+'bad.txt.gz');
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'format',trackId:'cytobands'});expect(errors[0].message).toContain('bad.txt.gz');expect(cyto.size).toBe(0);
    const f=new File([BAND],'moved.txt');f.slice=()=>{throw new Error('the file moved after it was chosen');};
    const m=await mk(f);expect(m.errors).toHaveLength(1);expect(m.errors[0]).toMatchObject({code:'format',trackId:'cytobands',message:'Ideogram unavailable for moved.txt: the file moved after it was chosen'});
    expect(m.errors[0].fix).toBe("Give a UCSC cytoBand.txt or cytoBandIdeo.txt, plain or gzip:\nassembly: { cytobands: 'https://data.example.org/cytoBand.txt.gz' }");expect(m.cyto.size).toBe(0);
  });
  it('refuses a file above PLAIN_CAP with the too-large message',async()=>{
    total=PLAIN_CAP+1;const {cyto,errors}=await mk(H+'cytoBand.txt');
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'too-large',trackId:'cytobands'});expect(errors[0].message).toContain('cytoBand.txt');expect(cyto.size).toBe(0);
  });
  it('refuses a small gzip file that inflates past PLAIN_CAP',async()=>{
    files['bomb.txt.gz']=gzipSync(Buffer.alloc(65*1048576));expect(files['bomb.txt.gz'].length).toBeLessThan(200000);
    const {cyto,errors}=await mk(H+'bomb.txt.gz');
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'too-large',trackId:'cytobands'});expect(errors[0].message).toContain('bomb.txt.gz');expect(cyto.size).toBe(0);
  },60000);
  it('gives a track with the ID cytobands another ID',async()=>{
    files['genes.gff3.gz']=raw('genes.gff3.gz');files['genes.gff3.gz.tbi']=raw('genes.gff3.gz.tbi');
    const {b}=await mk(H+'cytoBand.txt',{tracks:[{url:H+'genes.gff3.gz',id:'cytobands'}]});expect(b.getState().tracks.map(t=>t.id)).toEqual(['cytobands-2']);
    const n=await mk(undefined,{tracks:[{url:H+'genes.gff3.gz',id:'cytobands'}]});expect(n.b.getState().tracks.map(t=>t.id)).toEqual(['cytobands']);
  });
  it('checkConfig names a cytobands value that is not a URL or a File, and the read does not start',async()=>{
    const [e]=checkConfig({assembly:{cytobands:5 as never}});
    expect(e).toMatchObject({code:'format',trackId:'config'});expect(e.message).toBe('assembly.cytobands: 5 is not a URL or a File');expect(e.fix).toBe("Set assembly like this:\nassembly: { cytobands: 'https://data.example.org/cytoBand.txt.gz' }");
    expect(checkConfig({assembly:{cytobands:H+'cytoBand.txt'}})).toEqual([]);expect(checkConfig({assembly:{cytobands:new File(['x'],'cytoBand.txt')}})).toEqual([]);expect(checkConfig({assembly:{}})).toEqual([]);
    const {errors,cyto}=await mk(5);expect(errors.map(x=>x.trackId)).toEqual(['config']);expect(cyto.size).toBe(0);
  });
  it('refuses a Blob with no name through checkConfig, starts no read and takes no ID',async()=>{
    files['genes.gff3.gz']=raw('genes.gff3.gz');files['genes.gff3.gz.tbi']=raw('genes.gff3.gz.tbi');
    const bl=new Blob(['chr1\t0\t100\ta\tgneg\n']),[e]=checkConfig({assembly:{cytobands:bl as never}});
    expect(e).toMatchObject({code:'format',trackId:'config',message:'assembly.cytobands: a Blob is not a URL or a File'});
    const {b,errors,cyto}=await mk(bl,{tracks:[{url:H+'genes.gff3.gz',id:'cytobands'}]});
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'format',trackId:'config',message:'assembly.cytobands: a Blob is not a URL or a File'});
    expect(cyto.size).toBe(0);expect(b.getState().tracks.map(t=>t.id)).toEqual(['cytobands']);expect('cytobands' in b.exportSession().assembly!).toBe(false);
  });
  it('sends fetchInit with the cytoband URL only to the page origin and allowOrigins, and fetches only URLs of the config',async()=>{
    const policy={fetchInit:{headers:{Authorization:'Bearer x'}},allowOrigins:['https://ok.test']},seen:Record<string,(string|null)[]>={};
    for(const u of [location.origin+'/cytoBand.txt','https://ok.test/cytoBand.txt','https://other.test/cytoBand.txt']){
      calls=[];const {cyto,errors}=await mk(u,policy);expect(errors).toEqual([]);expect(cyto.get('chr1')!.name).toHaveLength(9);
      seen[u]=calls.filter(c=>c.url===u).map(c=>c.auth);expect(seen[u].length).toBeGreaterThan(0);
      expect([...new Set(calls.map(c=>c.url))].sort()).toEqual([H+'chrom.sizes',u].sort());
    }
    expect(new Set(seen[location.origin+'/cytoBand.txt'])).toEqual(new Set(['Bearer x']));expect(new Set(seen['https://ok.test/cytoBand.txt'])).toEqual(new Set(['Bearer x']));expect(new Set(seen['https://other.test/cytoBand.txt'])).toEqual(new Set([null]));
  });
});
