// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,BrowserTrackError,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {checkConfig,pairNames} from '../src/browser/config';
import {NAMES} from '../src/browser/names';
import {NameIndex,parseIdx} from '../src/browser/names-index';
import {BrowserWorker} from '../src/browser/worker-client';
import {readSorted} from '../src/browser-cli/input';
import {extract,writeNames,type NameRec} from '../src/browser-cli/names-write';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/',PAGE=65536,SIZES='chr1\t40000\nchr2\t40000\nchrX\t40000\nchrY\t40000\n';
let files:Record<string,Uint8Array>={},log:{url:string;range:string}[]=[],plain=new Set<string>(),made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
const rec=(name:string,contig='chr1',start=100,end=200,file='genes.gff3.gz',type='gene'):NameRec=>({name,contig,start,end,type,file});
/** Puts a name index on the fake host under `names.tsv.bgz` and `names.tsv.bgz.idx`. */
const serve=(recs:NameRec[])=>{const r=writeNames(recs);files['names.tsv.bgz']=r.data;files['names.tsv.bgz.idx']=te.encode(r.idx);return r;};
const rng=(s:number)=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
/** `n` names that start with `prefix` and compress badly, so the file spans many blocks. */
const noisy=(prefix:string,n:number,seed:number):NameRec[]=>{const r=rng(seed);return Array.from({length:n},(_,i)=>rec(prefix+Array.from({length:40},()=>Math.floor(r()*36).toString(36)).join(''),'chr1',i+1,i+10));};
let fromGff:NameRec[]=[];
const gff=async()=>fromGff.length?fromGff:fromGff=extract(await readSorted(join(__dirname,'fixtures/browser/r2a/unsorted.gff3'),{maxBytes:2**31}),'unsorted.gff3.gz');
beforeEach(()=>{
  files={'chrom.sizes':te.encode(SIZES),'genes.gff3.gz':raw('genes.gff3.gz'),'genes.gff3.gz.tbi':raw('genes.gff3.gz.tbi'),'bed3.bed':raw('bed3.bed')};log=[];plain=new Set();reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const k=String(url).replace(H,'').replace(/\?.*$/,''),b=files[k],range=new Headers(init?.headers).get('Range')||'';log.push({url:String(url),range});
    if(b===undefined)return new Response('',{status:404});
    const m=/bytes=(\d+)-(\d+)/.exec(range);if(!m||plain.has(k))return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const NM=H+'names.tsv.bgz';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,assembly:{chromSizes:H+'chrom.sizes'},names:NM,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,errors:BrowserTrackError[]=[];b.on('error',e=>errors.push(e));
  const input=root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!,note=()=>document.getElementById(input.getAttribute('aria-describedby')!)!.textContent;
  return {b,el,root,errors,input,note};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const key=(el:Element,k:string)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
const file=(name:string,b:Uint8Array)=>new File([b as BlobPart],name);
const got=(name:string)=>log.filter(x=>x.url.replace(/\?.*$/,'')===H+name);
const fail=async(p:Promise<unknown>)=>{try{await p;}catch(e){return e as BrowserTrackError;}throw new Error('no throw');};

describe('name search',()=>{
  it('finds a gene that no loaded track holds',async()=>{
    serve(await gff());const {b}=await mk(),hits=await b.search('gene1');
    expect(hits.length).toBeGreaterThan(0);expect(hits[0]).toEqual({name:'GENE1',type:'gene',contig:'chr1',start:5000,end:6000});
    expect(await b.search('  ')).toEqual([]);expect(await b.search('nosuchname')).toEqual([]);
  });
  it('orders exact keys first, then prefixes in file order',async()=>{
    serve([rec('ABD'),rec('ab','chr2'),rec('ABC'),rec('AB','chr1'),rec('A'),rec('B')]);const {b}=await mk();
    expect((await b.search('ab')).map(h=>`${h.name} ${h.contig}`)).toEqual(['AB chr1','ab chr2','ABC chr1','ABD chr1']);
    expect((await b.search(' AB ',1)).map(h=>h.name)).toEqual(['AB']);
  });
  it('caps limit at 100',async()=>{
    serve(Array.from({length:150},(_,i)=>rec('n'+String(i).padStart(3,'0'))));const {b}=await mk();
    expect(await b.search('n',1000)).toHaveLength(100);expect(await b.search('n')).toHaveLength(10);expect(await b.search('n',0)).toHaveLength(1);
  });
  it('returns 2 SHOX hits in contig byte order',async()=>{
    serve(await gff());const {b}=await mk(),hits=await b.search('SHOX');
    expect(hits.slice(0,2).map(h=>`${h.name} ${h.contig}`)).toEqual(['SHOX chrX','SHOX chrY']);expect(hits.filter(h=>h.name==='SHOX')).toHaveLength(2);
    expect(await b.goTo('shox')).toEqual({contig:'chrX',start:1000,end:2000});expect(b.getLocus()).toEqual({contig:'chrX',start:1000,end:2000});
  });
  it('marks hits on contigs outside the assembly missing',async()=>{
    serve([rec('ZED','chrZ',5,50),rec('ONE','1',7,70)]);const {b}=await mk(),at=b.getLocus();
    expect(await b.search('zed')).toEqual([{name:'ZED',type:'gene',contig:'chrZ',start:5,end:50,missing:true}]);
    expect(await b.goTo('zed')).toBeUndefined();expect(await b.goToHit((await b.search('zed'))[0])).toBeUndefined();expect(b.getLocus()).toEqual(at);
  });
  it('maps 1 to chr1 through the chr rule',async()=>{
    serve([rec('ZED','chrZ',5,50),rec('ONE','1',7,70)]);const {b}=await mk(),[h]=await b.search('one');
    expect(h.contig).toBe('chr1');expect('missing' in h).toBe(false);expect(await b.goTo('ONE')).toEqual({contig:'chr1',start:7,end:70});
  });
  it('goToHit moves to that hit\'s extent and shows its hidden track',async()=>{
    serve([rec('DUP','chr1',100,900,'other.gff3.gz'),rec('DUP','chr2',2000,3000)]);
    const {b}=await mk({tracks:[{url:H+'genes.gff3.gz',id:'g',visible:false}]}),hits=await b.search('dup');
    expect(hits.map(h=>h.track)).toEqual([undefined,'g']);expect(b.getState().tracks[0].visible).toBe(false);
    expect(await b.goToHit(hits[1])).toEqual({contig:'chr2',start:2000,end:3000});expect(b.getLocus()).toEqual({contig:'chr2',start:2000,end:3000});expect(b.getState().tracks[0].visible).toBe(true);
    expect(await b.goToHit({...hits[1],contig:'nope'})).toBeUndefined();
    // An extent past the contig end is clamped to it.
    expect(await b.goToHit({name:'x',type:'gene',contig:'chr2',start:39000,end:99000})).toEqual({contig:'chr2',start:39000,end:40000});
  });
  it('resolves column 7 to a configured track id',async()=>{
    serve([rec('GA','chr1',100,900,'genes.gff3.gz'),rec('GB','chr1',100,900,'sub/genes.gff3.gz')]);
    const {b}=await mk({tracks:[{url:H+'genes.gff3.gz?sig=1',id:'signed',visible:false}]});
    expect((await b.search('ga'))[0].track).toBe('signed');expect((await b.search('gb'))[0].track).toBeUndefined();
  });
  it('shows that track when hidden',async()=>{
    serve([rec('GA','chr1',100,900,'genes.gff3.gz')]);const {b,root}=await mk({tracks:[{url:H+'genes.gff3.gz?sig=1',id:'signed',name:'Genes',visible:false}]});
    expect(root.querySelector('.ak-track')).toBeNull();expect(await b.goTo('ga')).toEqual({contig:'chr1',start:100,end:900});
    expect(b.getState().tracks[0]).toMatchObject({id:'signed',visible:true});expect(root.querySelector('.ak-track')).not.toBeNull();
  });
  it('matches column 7 to a local track file by its name',async()=>{
    const r=writeNames([rec('LB','chr1',10,20,'bed3.bed')]);
    const {b}=await mk({names:{file:file('names.tsv.bgz',r.data),index:file('names.tsv.bgz.idx',te.encode(r.idx))},tracks:[{file:file('bed3.bed',raw('bed3.bed')),id:'bed'}]});
    expect((await b.search('lb'))[0].track).toBe('bed');
  });
  it('derives the idx URL with the signed query kept',async()=>{
    serve([rec('GA','chr1',100,900,'genes.gff3.gz')]);const {b}=await mk({names:NM+'?X-Amz-Signature=a',tracks:[{url:H+'genes.gff3.gz?X-Amz-Signature=b',id:'signed',visible:false}]});
    const [h]=await b.search('ga');expect(h.track).toBe('signed');
    expect(log.map(x=>x.url)).toContain(H+'names.tsv.bgz.idx?X-Amz-Signature=a');expect(log.map(x=>x.url)).toContain(NM+'?X-Amz-Signature=a');
  });
  it('takes an index URL from the config',async()=>{
    const r=serve([rec('GA')]);files['other.idx']=te.encode(r.idx);delete files['names.tsv.bgz.idx'];
    const {b}=await mk({names:{url:NM,index:H+'other.idx'}});expect(await b.search('ga')).toHaveLength(1);expect(got('other.idx')).toHaveLength(1);
  });
  it('works when the host ignores Range',async()=>{
    const r=serve(noisy('gx',900,1));expect(r.data.length).toBeGreaterThan(30000);expect(r.data.length).toBeLessThan(60000);plain.add('names.tsv.bgz');plain.add('names.tsv.bgz.idx');
    const {b}=await mk();expect(await b.search('gx',5)).toHaveLength(5);expect(await b.search('gxz',100)).not.toHaveLength(0);
    expect(got('names.tsv.bgz')).toHaveLength(1);expect(got('names.tsv.bgz.idx')).toHaveLength(1);
  });
  it('reads the first block alone and the next ones, at most 4 in all, only while fewer than limit lines matched', async()=>{
    const r=serve([...noisy('gx',20000,2),...noisy('zz',20000,3)]),idx=parseIdx(r.idx),nb=idx.blocks.length;expect(nb).toBeGreaterThan(12);
    const span=(a:number,n:number)=>{const z=idx.blocks[Math.min(nb,a+n)-1];return [Math.floor(idx.blocks[a].off/PAGE)*PAGE,Math.ceil((z.off+z.size)/PAGE)*PAGE-1];};
    const zz=idx.blocks.findIndex(x=>x.key.startsWith('zz'))-1;expect(idx.blocks[zz].off-idx.blocks[0].off).toBeGreaterThan(8*PAGE);
    const {b}=await mk(),range=()=>/bytes=(\d+)-(\d+)/.exec(got('names.tsv.bgz').at(-1)!.range)!.slice(1).map(Number);
    // The first block of gx holds 100 lines: one block is read, the other 3 stay unread.
    expect(await b.search('gx',100)).toHaveLength(100);expect(got('names.tsv.bgz.idx')).toHaveLength(1);expect(got('names.tsv.bgz')).toHaveLength(1);expect(log.filter(x=>x.url.includes('names'))).toHaveLength(2);
    expect(range()).toEqual(span(0,1));
    // The block before the first zz line holds none: it is read alone, then the next block, which holds the 100 lines, and the other 2 stay unread (the cache fetches whole 64 KiB pages).
    expect(await b.search('zz',100)).toHaveLength(100);expect(got('names.tsv.bgz')).toHaveLength(2);expect(range()).toEqual(span(zz,2));
    expect(await b.search('gx',3)).toHaveLength(3);expect(got('names.tsv.bgz')).toHaveLength(2);
  });
  it('reports a broken idx once',async()=>{
    serve([rec('GA')]);files['names.tsv.bgz.idx']=te.encode('#gb-names\t1\t2\t9\naa\t0\t100\n');
    const {b,errors,input,note}=await mk();expect(await b.search('ga')).toEqual([]);expect(await b.search('gb')).toEqual([]);await until(()=>errors.length);
    expect(errors).toHaveLength(1);expect(errors[0]).toBeInstanceOf(BrowserTrackError);expect(errors[0]).toMatchObject({code:'format',trackId:'names'});expect(errors[0].message).toContain('names.tsv.bgz.idx line 1');expect(got('names.tsv.bgz.idx')).toHaveLength(1);
    input.focus();input.value='ga';key(input,'Enter');expect(input.getAttribute('aria-busy')).toBe('true');
    await until(()=>note()==='Name search unavailable');expect(input.getAttribute('aria-invalid')).toBe('true');expect(input.hasAttribute('aria-busy')).toBe(false);expect(errors).toHaveLength(1);
  });
  it('an HTML page in place of the idx says the idx is probably missing',async()=>{
    serve([rec('GA')]);files['names.tsv.bgz.idx']=te.encode('<!doctype html><html><body>app</body></html>');
    const {b,errors}=await mk();expect(await b.search('ga')).toEqual([]);await until(()=>errors.length);
    expect(errors[0]).toMatchObject({code:'format',trackId:'names'});expect(errors[0].message).toContain('HTML page');expect(errors[0].message).toContain('names.tsv.bgz.idx is probably missing');
    expect(errors[0].fix).toContain('Upload names.tsv.bgz.idx next to names.tsv.bgz,');expect(errors[0].fix).toContain(`curl -s -r 0-99 '${NM}.idx'`);
    // A format failure stays cached: the idx is read once.
    expect(await b.search('ga')).toEqual([]);expect(got('names.tsv.bgz.idx')).toHaveLength(1);
  });
  it('a 503 on the idx is tried again, and a later outage is reported again',async()=>{
    const r=serve([...noisy('gx',20000,2),...noisy('zz',20000,3)]);expect(r.blocks).toBeGreaterThan(12);
    const f=globalThis.fetch;let idxDown=true,dataDown=false,idxTries=0;
    vi.stubGlobal('fetch',(u:string,i?:RequestInit)=>(u.includes('names.tsv.bgz.idx')&&idxTries++,idxDown&&u.includes('names.tsv.bgz.idx')||dataDown&&/names\.tsv\.bgz(\?|$)/.test(u))?Promise.resolve(new Response('',{status:503})):f(u,i));
    const {b,errors,input,note}=await mk();
    expect(await b.search('gx',5)).toEqual([]);await until(()=>errors.length);expect(errors[0]).toMatchObject({code:'http',trackId:'names'});
    // The suggestion list says the search is down, with no '0 names found'.
    input.focus();input.value='gx';input.dispatchEvent(new Event('input',{bubbles:true}));await until(()=>note()==='Name search unavailable');
    // The host is back: the next search reads the idx again and works.
    idxDown=false;expect((await b.search('gx',5)).length).toBe(5);expect(idxTries).toBeGreaterThan(1);expect(got('names.tsv.bgz.idx')).toHaveLength(1);expect(errors).toHaveLength(1);
    // A second outage after the success is reported again.
    dataDown=true;expect(await b.search('zz',5)).toEqual([]);await until(()=>errors.length===2);expect(errors[1]).toMatchObject({code:'http',trackId:'names'});
  });
  it('reports a names file the host does not have',async()=>{
    const {b,errors}=await mk();expect(await b.search('ga')).toEqual([]);expect(await b.search('ga')).toEqual([]);await until(()=>errors.length);
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({code:'http',trackId:'names'});
  });
  it('the locus field goes to an index name and names an unknown one',async()=>{
    serve(await gff());const {b,input,note}=await mk();
    input.focus();input.value='yonly';key(input,'Enter');await until(()=>b.getLocus().contig==='chrY');expect(b.getLocus()).toEqual({contig:'chrY',start:3000,end:3500});expect(input.hasAttribute('aria-invalid')).toBe(false);expect(input.value).toBe('chrY:3,000-3,500');
    input.focus();input.value='nosuch';key(input,'Enter');await until(()=>note()==='No contig or feature named nosuch');expect(input.value).toBe('nosuch');
    // Typing drops a pending result.
    input.value='shox';key(input,'Enter');input.value='sho';input.dispatchEvent(new Event('input',{bubbles:true}));expect(input.hasAttribute('aria-busy')).toBe(false);
    await b.search('shox');await frame();expect(b.getLocus().contig).toBe('chrY');expect(note()).toBe('');
    // A locus still resolves at once.
    input.value='chr2:5-900';key(input,'Enter');expect(b.getLocus()).toEqual({contig:'chr2',start:5,end:900});
  });
  it('config.locus may be a name',async()=>{
    serve(await gff());const {b}=await mk({locus:'GENE1'});await until(()=>b.getLocus().start===5000);expect(b.getLocus()).toEqual({contig:'chr1',start:5000,end:6000});
    const u=await mk({locus:'NOPE'});await until(()=>got('names.tsv.bgz').length>1);await frame();expect(u.b.getLocus()).toEqual({contig:'chr1',start:1,end:40000});
    // A state locus wins over a name in `locus`.
    const s=await mk({locus:'GENE1',state:{v:1,locus:'chr2:10-500',tracks:[]}});await s.b.search('gene1');await frame();expect(s.b.getLocus()).toEqual({contig:'chr2',start:10,end:500});
  });
  it('checkConfig names each bad key',async()=>{
    const [e]=checkConfig({names:5 as never});expect(e).toBeInstanceOf(BrowserTrackError);expect(e).toMatchObject({code:'format',trackId:'config',message:'names: 5 is not a URL or file'});
    expect(e.fix.split('\n')[1]).toBe("names: 'https://data.example.org/names.tsv.bgz'");
    expect(checkConfig({})).toEqual([]);expect(checkConfig({names:NM})).toEqual([]);expect(checkConfig({names:{url:NM,index:NM+'.idx'}})).toEqual([]);expect(checkConfig({names:{local:'names.tsv.bgz'}})).toEqual([]);
    const f=file('names.tsv.bgz',new Uint8Array(1));expect(checkConfig({names:{file:f,index:f}})).toEqual([]);
    expect(checkConfig({names:''})[0].message).toBe('names: "" is not a URL or file');expect(checkConfig({names:null as never})[0].message).toBe('names: null is not a URL or file');
    expect(checkConfig({names:{} as never})[0].message).toBe('names: {} is not a URL or file');expect(checkConfig({names:{url:NM,file:f}})[0].message).toContain('names: ');
    expect(checkConfig({names:{url:7 as never}})[0].message).toBe('names.url: 7 is not a URL');expect(checkConfig({names:{file:'x' as never}})[0].message).toBe('names.file: "x" is not a File');
    expect(checkConfig({names:{local:1 as never}})[0].message).toBe('names.local: 1 is not a file name');
    expect(checkConfig({names:{file:f}})[0].message).toBe('names.index: undefined is not a URL or file');expect(checkConfig({names:{url:NM,index:true as never}})[0].message).toBe('names.index: true is not a URL or file');
    for(const x of [5,'',null,{},{file:f},{url:7}])for(const m of checkConfig({names:x as never}))expect(m.fix.split('\n').length).toBeGreaterThan(1);
    // The rest of the config loads.
    const {b,errors}=await mk({names:5 as never,tracks:[{url:H+'genes.gff3.gz',id:'g'}],locus:'GENE1'});await until(()=>errors.length);
    expect(errors).toHaveLength(1);expect(errors[0]).toMatchObject({trackId:'config',message:'names: 5 is not a URL or file'});expect(b.getState().tracks.map(t=>t.id)).toEqual(['g']);
    expect(await b.search('gene1')).toEqual([]);expect(b.exportSession().names).toBeUndefined();
  });
  it('exportSession keeps the names URL and writes a local names file as { local }',async()=>{
    const r=serve(await gff()),u=await mk();expect(u.b.exportSession().names).toBe(NM);
    const o=await mk({names:{url:NM,index:H+'names.tsv.bgz.idx'}});expect(o.b.exportSession().names).toEqual({url:NM,index:H+'names.tsv.bgz.idx'});
    const pair=()=>[file('names.tsv.bgz',r.data),file('names.tsv.bgz.idx',te.encode(r.idx))],[d,i]=pair();
    const l=await mk({names:{file:d,index:i}});expect(await l.b.search('yonly')).toHaveLength(1);
    const s=l.b.exportSession();expect(s.names).toEqual({local:'names.tsv.bgz'});expect(JSON.stringify(s)).not.toContain('.idx');
    // The session opens again without a config error and waits for the names files.
    const again=await mk(s);await frame();expect(again.errors).toEqual([]);expect(await again.b.search('yonly')).toEqual([]);expect(again.b.exportSession().names).toEqual({local:'names.tsv.bgz'});
    again.root.querySelector<HTMLElement>('button[aria-label="Tracks"]')!.click();await panelLoaded();
    const row=again.root.querySelector<HTMLElement>('[data-local="names"]')!;expect(row.textContent).toContain('names.tsv.bgz with names.tsv.bgz.idx');
    const pick=row.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(pick,'files',{value:[pair()[0]],configurable:true});pick.dispatchEvent(new Event('change',{bubbles:true}));expect(again.root.querySelector('[data-local="names"]')).not.toBeNull();
    Object.defineProperty(pick,'files',{value:pair(),configurable:true});pick.dispatchEvent(new Event('change',{bubbles:true}));
    expect(again.root.querySelector('[data-local="names"]')).toBeNull();expect(await again.b.search('yonly')).toHaveLength(1);expect(again.b.getState().tracks).toEqual([]);
  });
  it('the hash never holds the names URL',async()=>{
    serve(await gff());const {b}=await mk({hash:true,names:NM+'?X-Amz-Signature=a'});expect(await b.goTo('GENE2')).toBeTruthy();
    await until(()=>location.hash.includes('gb='));const text=atob(location.hash.replace(/^.*gb=/,'').replace(/-/g,'+').replace(/_/g,'/'));
    expect(text).toContain('chr2:3,000-4,000');expect(text).not.toMatch(/names|tsv|Signature|h\.test/);expect(location.hash).not.toMatch(/names|tsv|Signature/);expect(JSON.stringify(b.getState())).not.toMatch(/names|tsv|Signature/);
  });
  it('a dropped names.tsv.bgz and its .idx become the name index',async()=>{
    const r=writeNames(await gff()),{b,root,errors}=await mk({names:undefined});expect(await b.search('gene1')).toEqual([]);
    const fs=[file('names.tsv.bgz.idx',te.encode(r.idx)),file('bed3.bed',raw('bed3.bed')),file('names.tsv.bgz',r.data)];
    expect(pairNames(fs)).toEqual({names:{file:fs[2],index:fs[0]},rest:[fs[1]]});expect(pairNames([fs[1],fs[2]])).toEqual({rest:[fs[1],fs[2]]});
    const e=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{files:fs,types:['Files']}});root.dispatchEvent(e);
    await until(async()=>(await b.search('gene1')).length);expect(b.getState().tracks).toHaveLength(1);expect(b.exportSession().names).toEqual({local:'names.tsv.bgz'});expect(errors).toEqual([]);
    // The drop zone counts the names pair apart from the tracks.
    root.querySelector<HTMLElement>('button[aria-label="Tracks"]')!.click();await panelLoaded();const z=root.querySelector<HTMLElement>('.ak-drop')!;
    const over=new Event('dragover',{bubbles:true,cancelable:true});Object.defineProperty(over,'dataTransfer',{value:{files:fs,types:['Files']}});z.dispatchEvent(over);
    expect(z.textContent).toContain('Drop to add 1 track');expect(z.textContent).toContain('names.tsv.bgz with names.tsv.bgz.idx as the name index');
  });
  it('a local track with the ID names still reopens when the config has no name index',async()=>{
    const r=writeNames(await gff()),{b,root}=await mk({names:undefined,tracks:[{local:'bed3.bed',id:'names',name:'Peaks'}]});
    root.querySelector<HTMLElement>('button[aria-label="Tracks"]')!.click();await panelLoaded();expect(root.querySelector('[data-local="names"]')!.textContent).toContain('bed3.bed');
    // A names drop leaves the row of that track.
    const e=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{files:[file('names.tsv.bgz',r.data),file('names.tsv.bgz.idx',te.encode(r.idx))],types:['Files']}});root.dispatchEvent(e);
    await until(async()=>(await b.search('gene1')).length);expect(root.querySelector('[data-local="names"]')).not.toBeNull();
    const pick=root.querySelector<HTMLInputElement>('[data-local="names"] input[type=file]')!;Object.defineProperty(pick,'files',{value:[file('bed3.bed',raw('bed3.bed'))],configurable:true});pick.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>b.getState().tracks.length===1);expect(b.getState().tracks[0].id).toBe('names');expect(root.querySelector('[data-local="names"]')).toBeNull();expect(await b.search('gene1')).not.toHaveLength(0);
  });
  it('a names file added alone shows what to do',async()=>{
    const {b,errors}=await mk({names:undefined});await b.addTrack({file:file('names.tsv.bgz',new Uint8Array(4))});await until(()=>errors.length);
    expect(errors).toHaveLength(1);expect(errors[0].message).toBe('names.tsv.bgz: a name index is not a track');expect(errors[0].fix.split('\n')[1]).toBe("names: 'names.tsv.bgz'");
  });
});

describe('names in the worker',()=>{
  class FakeWorker{
    static made:FakeWorker[]=[];
    onmessage?:(e:{data:any})=>void;onerror?:()=>void;sent:any[]=[];terminate=vi.fn();
    constructor(){FakeWorker.made.push(this);}
    postMessage(m:any){this.sent.push(m);}
  }
  it('sends the name index to a worker that starts later and runs each search as its own job',async()=>{
    FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
    const w=new BrowserWorker(),src={data:NM,index:NM+'.idx'};w.nameIndex(src);expect(FakeWorker.made).toHaveLength(0);
    const a=w.names('ge',10),fw=FakeWorker.made[0],b=w.names('gen',5);
    expect(fw.sent.map(m=>m.kind)).toEqual(['policy','index','names','names']);expect(fw.sent[1]).toEqual({kind:'index',names:src});expect(fw.sent[2]).toMatchObject({kind:'names',q:'ge',limit:10});expect(fw.sent[3]).toMatchObject({kind:'names',q:'gen',limit:5});
    const line={key:'gene1',name:'GENE1',contig:'chr1',start:1,end:2,type:'gene',file:'f'};
    fw.onmessage!({data:{id:fw.sent[3].id,result:[]}});fw.onmessage!({data:{id:fw.sent[2].id,result:[line]}});expect(await a).toEqual([line]);expect(await b).toEqual([]);
    w.nameIndex();expect(fw.sent.at(-1)).toEqual({kind:'index',names:undefined});
    const c=w.names('x',1);fw.onmessage!({data:{id:fw.sent.at(-1).id,error:{name:'BrowserTrackError',message:'m',code:'format',fix:'f',trackId:'names'}}});
    expect(await fail(c)).toMatchObject({code:'format',trackId:'names'});w.destroy();
  });
  it('the worker script searches the name index it was given',async()=>{
    const r=serve([rec('GA'),rec('GB')]),out:any[]=[],me:any={postMessage:(m:any)=>out.push(m)};
    vi.stubGlobal('self',me);vi.resetModules();await import('../src/browser-worker.js');
    await me.onmessage({data:{kind:'policy',policy:{}}});await me.onmessage({data:{id:1,kind:'names',q:'g',limit:5}});expect(out[0]).toEqual({id:1,result:[]});
    await me.onmessage({data:{kind:'index',names:{data:NM,index:NM+'.idx'}}});await me.onmessage({data:{id:2,kind:'names',q:'g',limit:5}});
    expect(out[1].id).toBe(2);expect(out[1].result.map((x:{name:string})=>x.name)).toEqual(['GA','GB']);
    files['names.tsv.bgz']=r.data.slice(0,30);await me.onmessage({data:{kind:'index',names:{data:NM+'?v=2',index:NM+'.idx'}}});await me.onmessage({data:{id:3,kind:'names',q:'g',limit:5}});
    expect(out[2]).toMatchObject({id:3,error:{name:'BrowserTrackError',code:'format',trackId:'names'}});
    await me.onmessage({data:{kind:'index'}});await me.onmessage({data:{id:4,kind:'names',q:'g',limit:5}});expect(out[3]).toEqual({id:4,result:[]});
  });
});

describe('NameIndex',()=>{
  // jsdom has its own Uint8Array; a TextEncoder result is of the Node realm, which `open` does not take for bytes.
  const te={encode:(t:string)=>Uint8Array.from(new TextEncoder().encode(t))};
  const ix=(recs:NameRec[])=>{const r=writeNames(recs);return {r,n:new NameIndex(r.data,te.encode(r.idx))};};
  it('a block that inflates past 65,536 bytes gives a BrowserTrackError with code format',async()=>{
    const z=new Uint8Array(gzipSync(te.encode('a\tA\tchr1\t1\t2\tgene\tf\n'.repeat(4000))));expect(z.length).toBeLessThan(65536);
    const e=await fail(new NameIndex(z,te.encode(`#gb-names\t1\t1\t4000\na\t0\t${z.length}\n`)).search('a',10));
    expect(e).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('format');expect(e.trackId).toBe('names');expect(e.message).toContain('65536');expect(e.fix).toContain('genome-browser prep');
  });
  it('finds an exact key split across a block boundary and a prefix that spans blocks',async()=>{
    // 3,000 lines of one key fill more than one block.
    const {r,n}=ix([...Array.from({length:3000},(_,i)=>rec('SAME','chr1',i+1,i+2)),rec('AAA'),rec('SAMEX'),rec('ZZZ')]),idx=parseIdx(r.idx);
    expect(idx.blocks.length).toBeGreaterThan(1);expect(idx.blocks[1].key).toBe('same');
    const all=await n.search('same',100);expect(all).toHaveLength(100);expect(all[0]).toMatchObject({key:'same',name:'SAME',start:1});
    expect((await n.search('samex',5)).map(x=>x.name)).toEqual(['SAMEX']);expect((await n.search('zzz',5)).map(x=>x.name)).toEqual(['ZZZ']);expect(await n.search('a',5)).toHaveLength(1);
    expect(await n.search('0',5)).toEqual([]);expect(await n.search('samd',5)).toEqual([]);expect(await n.search('zzzz',5)).toEqual([]);expect(await n.search(' ',5)).toEqual([]);
  });
  it('reads blocks that are not adjacent one by one',async()=>{
    const {r}=ix(noisy('gx',4000,5)),idx=parseIdx(r.idx),b0=idx.blocks[0],gap=new Uint8Array(r.data.length+10);expect(idx.blocks.length).toBeGreaterThan(2);
    gap.set(r.data.subarray(0,b0.size));gap.set(r.data.subarray(b0.size),b0.size+10);
    const text=r.idx.split('\n').map((l,i)=>{const f=l.split('\t');return i>1&&f.length===3?`${f[0]}\t${+f[1]+10}\t${f[2]}`:l;}).join('\n');
    const last=idx.blocks[1].key,hits=await new NameIndex(gap,te.encode(text)).search(last.slice(0,6),100);expect(hits.length).toBeGreaterThan(0);expect(hits.every(h=>h.key.startsWith(last.slice(0,6)))).toBe(true);
  });
  it('an index with no blocks finds nothing',async()=>{expect(await new NameIndex(new Uint8Array(0),te.encode('#gb-names\t1\t0\t0\n')).search('a',5)).toEqual([]);});
  it('rejects bad blocks, bad lines and an oversized index with a format error',async()=>{
    const {r}=ix([rec('GA'),rec('GB')]),idx=te.encode(r.idx),sz=parseIdx(r.idx).blocks[0].size,head=(size:number,off=0)=>te.encode(`#gb-names\t1\t1\t2\nga\t${off}\t${size}\n`);
    for(const [d,i,want] of [
      [r.data,head(70000),'line 2'],[r.data,head(sz+40),'ends before'],[te.encode('plain text, no gzip here'),head(20),'is not gzip'],[r.data.map((x,j)=>j>20&&j<30?255:x),head(sz),'block 1'],
      [new Uint8Array(gzipSync(te.encode('ga\tGA\tchr1\n'))),undefined,'7 columns']
    ] as [Uint8Array,Uint8Array|undefined,string][]){
      const e=await fail(new NameIndex(d,i??head(d.length)).search('ga',5));expect(e,want).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('format');expect(e.trackId).toBe('names');expect(e.message,want).toContain(want);
    }
    const big=new Uint8Array(NAMES.IDX_BYTES+1).fill(97),e=await fail(new NameIndex(r.data,big).search('ga',5));expect(e.code).toBe('format');expect(e.message).toContain('16 MiB');
    // The failure of the index is kept: the same error comes back.
    const n=new NameIndex(r.data,te.encode('nope')),e1=await fail(n.search('ga',5));expect(await fail(n.search('gb',5))).toBe(e1);expect(idx.length).toBeGreaterThan(0);
  });
  it('stops for an aborted signal',async()=>{
    const {n}=ix([rec('GA')]),c=new AbortController();c.abort();const e=await fail(n.search('ga',5,c.signal));expect((e as Error).name).toBe('AbortError');expect(await n.search('ga',5)).toHaveLength(1);
  });
});

describe('several regions from one text',()=>{
  const recs=()=>[rec('GENE1','chr1',100,200),rec('GENE2','chr2',300,400),rec('heat shock protein','chrX',500,900)];
  const type=(input:HTMLInputElement,t:string)=>{input.focus();input.value=t;key(input,'Enter');};
  const spyNames=()=>vi.spyOn(BrowserWorker.prototype,'names');
  it('opens 3 regions in token order from the field and from goTo, with names by index',async()=>{
    serve(recs());const {b,input}=await mk(),T='GENE1 GENE2 chr1:1-1,000';
    type(input,T);await until(()=>b.getLoci().length===3);
    expect(b.getLoci()).toEqual([{contig:'chr1',start:100,end:200},{contig:'chr2',start:300,end:400},{contig:'chr1',start:1,end:1000}]);
    expect(input.getAttribute('aria-invalid')).toBeNull();
    b.setLoci(['chr2']);expect(b.getLoci()).toHaveLength(1);
    expect(await b.goTo(T)).toEqual({contig:'chr1',start:100,end:200});expect(b.getLoci()).toHaveLength(3);expect(b.getLoci()[1]).toEqual({contig:'chr2',start:300,end:400});
  });
  it('reads a name with spaces from the whole text, and a quoted run as one token',async()=>{
    serve(recs());const {b,input}=await mk();
    type(input,'heat shock protein');await until(()=>b.getLocus().contig==='chrX');expect(b.getLoci()).toEqual([{contig:'chrX',start:500,end:900}]);
    type(input,'"heat shock protein" GENE2');await until(()=>b.getLoci().length===2);
    expect(b.getLoci()).toEqual([{contig:'chrX',start:500,end:900},{contig:'chr2',start:300,end:400}]);
  });
  it('changes nothing for a token that places nowhere, and says which',async()=>{
    serve(recs());const {b,input,note}=await mk(),T='GENE1 BRCA3 chr1:1-100',before=b.getLoci();
    type(input,T);await until(()=>input.getAttribute('aria-invalid')==='true');
    expect(note()).toBe('BRCA3 is not a contig or a name; 2 of 3 regions found.');expect(input.value).toBe(T);expect(b.getLoci()).toEqual(before);
    expect(await b.goTo(T)).toBeUndefined();expect(b.getLoci()).toEqual(before);
    type(input,'zz yy');await until(()=>note()==='No contig or feature named zz yy');expect(b.getLoci()).toEqual(before);
  });
  it('Enter keeps an open name list when another token places, and closes it for a refusal that names another token',async()=>{
    serve([...recs(),rec('BRCA1','chr1',100,200),rec('BRCA2','chrX',300,400)]);const {b,root,input,note}=await mk();
    const list=()=>root.querySelector<HTMLElement>('[role=listbox]')!,rows=()=>[...list().querySelectorAll('[role=option]')].map(o=>o.textContent);
    input.focus();input.value='BRCA1 BRC';input.setSelectionRange(9,9);input.dispatchEvent(new Event('input',{bubbles:true}));
    await until(()=>!list().hidden&&rows().length===2);
    key(input,'Enter');await frame();await frame();await new Promise(r=>setTimeout(r,50));
    expect(list().hidden).toBe(false);expect(input.hasAttribute('aria-invalid')).toBe(false);expect(note()).not.toMatch(/is not a contig/);expect(b.getLoci()).toHaveLength(1);
    // A token elsewhere that fails closes the list and shows its line.
    input.value='zzz BRCA1';input.setSelectionRange(9,9);input.dispatchEvent(new Event('input',{bubbles:true}));
    await until(()=>!list().hidden);key(input,'Enter');await until(()=>input.getAttribute('aria-invalid')==='true');
    expect(list().hidden).toBe(true);expect(note()).toBe('zzz is not a contig or a name; 1 of 2 regions found.');
  });
  it('refuses a 9th token before any per-token lookup',async()=>{
    serve(recs());const {b,input,note}=await mk(),s=spyNames();
    for(const [n,rest] of [[9,1],[12,4]] as const){
      s.mockClear();const T=Array.from({length:n},(_,i)=>'GENE'+(i+1)).join(' ');
      type(input,T);await until(()=>note()===`At most 8 regions; remove ${rest}.`);
      expect(s.mock.calls.length).toBeLessThanOrEqual(1);expect(s.mock.calls.every(c=>c[0]===T.toLowerCase())).toBe(true);expect(await b.goTo(T)).toBeUndefined();expect(b.getLoci()).toHaveLength(1);
    }
  });
  it('refuses a text over 2,400 characters before any lookup',async()=>{
    serve(recs());const {b,input,note}=await mk(),s=spyNames(),T=Array(10000).fill('ABCD').join(' ');
    expect(T).toHaveLength(49999);type(input,T);expect(note()).toBe('Locus text has 49,999 characters; the field takes at most 2,400.');
    expect(await b.goTo(T)).toBeUndefined();expect(()=>b.setLocus(T)).toThrow('Locus text has 49,999 characters; the field takes at most 2,400.');expect(s).not.toHaveBeenCalled();
  });
  it('setLocus places by contig and shown names only and never reads the index',async()=>{
    serve(recs());const {b}=await mk(),s=spyNames();
    expect(()=>b.setLocus('chr1:1-100 zz')).toThrow(new Error('No contig or feature named zz'));expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:40000}]);
    expect(()=>b.setLocus('GENE1 GENE2')).toThrow(new Error('No contig or feature named GENE1 GENE2'));
    b.setLocus('chr1:1-100 chr2:5-50');expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:100},{contig:'chr2',start:5,end:50}]);expect(s).not.toHaveBeenCalled();
    expect(()=>b.setLocus(Array(9).fill('chr1').join(' '))).toThrow('At most 8 regions; remove 1.');
  });
  it('opens the regions of config.locus once the index answers, at any width',async()=>{
    serve(recs());const {b}=await mk({locus:'GENE1 GENE2'});await until(()=>b.getLoci().length===2);
    expect(b.getLoci()).toEqual([{contig:'chr1',start:100,end:200},{contig:'chr2',start:300,end:400}]);
  });
  it('goToHit moves the active region and leaves the other',async()=>{
    serve(recs());const {b}=await mk();b.setLoci(['chr1:1-1,000','chr2:1-1,000']);
    await b.goToHit({name:'GENE2',type:'gene',contig:'chrX',start:10,end:90});
    expect(b.getLoci()).toEqual([{contig:'chrX',start:10,end:90},{contig:'chr2',start:1,end:1000}]);
  });
});
describe('start-up grouping with a name locus',()=>{
  const rd={url:H+'reads/reads.bam',name:'Reads'};
  const opts=(b:GenomeBrowser)=>((b as unknown as {tracks:{name:string;options:Record<string,unknown>}[]}).tracks.find(t=>t.name==='Reads')!).options;
  const setup=()=>{files['chrom.sizes']=te.encode(SIZES+'chr17\t40000\n');files['reads/reads.bam']=raw('reads/reads.bam');files['reads/reads.bam.bai']=raw('reads/reads.bam.bai');};
  it('a config name locus keeps the grouping of its contig through start-up',async()=>{
    setup();serve([rec('BRCA1','chr17',1000,2000)]);
    const {b}=await mk({locus:'BRCA1',tracks:[{...rd,group:3001,groupContig:'chr17'}]});expect(opts(b)).toMatchObject({group:3001,groupContig:'chr17'});
    await until(()=>b.getLocus().contig==='chr17');expect(opts(b)).toMatchObject({group:3001,groupContig:'chr17'});
  });
  it('a config name locus that fails ends a grouping on a contig no region shows',async()=>{
    setup();serve([rec('BRCA1','chr17',1000,2000)]);
    const gate=BrowserWorker.prototype.names;vi.spyOn(BrowserWorker.prototype,'names').mockRejectedValue(new Error('down'));void gate;
    const {b}=await mk({locus:'BRCA1',tracks:[{...rd,group:3001,groupContig:'chr17'}]}),ev:unknown[]=[];b.on('state',s=>ev.push(s));
    expect(opts(b)).toMatchObject({group:3001});
    await until(()=>!('group' in opts(b)));expect('groupContig' in opts(b)).toBe(false);await until(()=>ev.length>=1);expect(ev).toHaveLength(1);
  });
});
