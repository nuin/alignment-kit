// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {gzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import type {BrowserTrackError} from '../src/formats/errors';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
import {mergeMeta,okMeta,okPath,parseTrackMeta} from '../src/browser/trackmeta';
import {keys,match,tree,under,type SelRow,type SelView} from '../src/browser/folders';
describe('trackmeta rules',()=>{
  it('okPath takes 1 to 8 names of 1 to 64 characters without a slash',()=>{
    expect(okPath(['Reads','Tumor'])).toBe(true);expect(okPath(Array(8).fill('a'))).toBe(true);expect(okPath(['x'.repeat(64)])).toBe(true);
    for(const x of [[],Array(9).fill('a'),['x'.repeat(65)],['a/b'],[''],['  '],['a',1],'Reads',undefined])expect(okPath(x),JSON.stringify(x)).toBe(false);
  });
  it('okMeta keeps text values and names the first dropped entry',()=>{
    expect(okMeta({tissue:'liver',empty:''})).toEqual({meta:{tissue:'liver'}});
    expect(okMeta({a:'x',n:5,b:'y'})).toEqual({meta:{a:'x',b:'y'},bad:['.n',5,'a text of at most 200 characters']});
    expect(okMeta({a:'v'.repeat(201)}).bad).toEqual(['.a','v'.repeat(201),'a text of at most 200 characters']);
    expect(okMeta({['k'.repeat(65)]:'x'}).bad).toEqual(['','k'.repeat(65),'a key of 1 to 64 characters']);
    expect(okMeta('x').bad).toEqual(['','x','an object of text values']);expect(okMeta([1]).bad?.[2]).toBe('an object of text values');
    const many=Object.fromEntries(Array.from({length:33},(_,i)=>['k'+i,'v']));const r=okMeta(many);
    expect(Object.keys(r.meta)).toHaveLength(32);expect(r.bad).toEqual(['.k32','v','one of the first 32 keys']);
  });
  it('okMeta keeps __proto__ and constructor as plain keys',()=>{       // Review Focus 2
    const r=okMeta(JSON.parse('{"__proto__":"x","constructor":"y"}'));
    expect(Object.keys(r.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(r.meta)).toBe(Object.prototype);expect(({} as Record<string,unknown>).x).toBeUndefined();
  });
  it('mergeMeta: inline wins per key, an empty or dropped inline value shows the table value, 32 keys in all',()=>{
    const row={path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}};
    expect(mergeMeta({category:['Mine'],metadata:{tissue:'lung',assay:''}},row)).toEqual({path:['Mine'],meta:{tissue:'lung',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({category:['a/b'],metadata:{donor:5 as never}},row)).toEqual({path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({},undefined)).toEqual({path:[],meta:{}});
    const in32=Object.fromEntries(Array.from({length:32},(_,i)=>['k'+i,'v']));expect(Object.keys(mergeMeta({metadata:in32},row).meta)).toHaveLength(32);
  });
});
describe('parseTrackMeta',()=>{
  const FX=readFileSync('tests/fixtures/browser/trackmeta.tsv','utf8');
  it('reads the fixture: paths, metadata, and one warning per kind',()=>{
    const {rows,warn}=parseTrackMeta(FX,'trackmeta.tsv');
    expect([...rows.keys()]).toEqual(['t01','t02','t03','t04','t05','t06','t07','unknown-9','t08']);
    expect(rows.get('t01')).toEqual({path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}});
    expect(rows.get('t02')!.path).toEqual(['Reads','Normal']);expect(rows.get('t03')!.path).toEqual(['Signal','ChIP','H3K27ac']);
    expect(rows.get('t04')).toEqual({path:['Reads'],meta:{assay:'RNA-seq',tissue:'brain'}});
    expect(rows.get('t05')!.meta).toEqual({assay:'WGS'});expect(rows.get('t06')!.path).toBeUndefined();
    expect(rows.get('t07')).toEqual({meta:{assay:'RNA-seq'}});
    expect(warn.map(m=>m.what)).toEqual([6,7,8,9,10].map(n=>`trackmeta.tsv line ${n}`));
  });
  it('drops a byte order mark and reads CRLF',()=>{
    const a=parseTrackMeta('\uFEFF'+FX.replace(/\n/g,'\r\n'),'trackmeta.tsv'),b=parseTrackMeta(FX,'trackmeta.tsv');
    expect([...a.rows]).toEqual([...b.rows]);expect(a.warn).toEqual(b.warn);
  });
  it('takes a category column in any case and skips bad header columns with one warning',()=>{
    const head=['id','Category','','x','x','k'.repeat(65),...Array.from({length:33},(_,i)=>'m'+i)].join('\t');
    const {rows,warn}=parseTrackMeta(head+'\nr1\tA/B\t1\t2\t3\t4\t'+Array(33).fill('v').join('\t')+'\n','h.tsv');
    expect(rows.get('r1')!.path).toEqual(['A','B']);expect(Object.keys(rows.get('r1')!.meta)).toEqual(['x',...Array.from({length:31},(_,i)=>'m'+i)]);
    expect(warn.map(m=>m.what)).toEqual(['h.tsv line 1']);expect(warn[0].cause).toMatch(/column 3.*4 more columns/);
  });
  it('keeps __proto__ and constructor headers as plain keys',()=>{        // Review Focus 2
    const {rows}=parseTrackMeta('id\t__proto__\tconstructor\nr1\tx\ty\n','p.tsv');
    expect(Object.keys(rows.get('r1')!.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(rows.get('r1')!.meta)).toBe(Object.prototype);
  });
  it('reads 10,000 data rows and warns once at the 10,001st',()=>{
    const t='id\tx\n'+Array.from({length:10001},(_,i)=>`r${i}\tv`).join('\n');const {rows,warn}=parseTrackMeta(t,'big.tsv');
    expect(rows.size).toBe(10000);expect(warn.map(m=>m.what)).toEqual(['big.tsv line 10002']);expect(warn[0].cause).toContain('10,000');
  });
  it('throws metaRead for a file with no header line',()=>{
    for(const t of ['','\n\n','## a\n## b\n'])expect(()=>parseTrackMeta(t,'e.tsv')).toThrow('Track metadata unavailable for e.tsv: the file has no header line');
  });
});
const P=[['Reads','Tumor'],['Reads','Normal'],['Variants','Somatic'],['Signal','ChIP','H3K27ac']];
const gen=(n:number):SelRow[]=>Array.from({length:n},(_,i)=>({id:'t'+String(i).padStart(4,'0'),name:`Track ${i}`,kind:'BigWig',swatch:'#888',shown:false,path:i%20?P[i%4]:[],meta:{assay:`assay${i%6}`,tissue:`tissue${i%12}`,donor:`donor${i%40}`,status:`status${i%3}`}}));
const R=(id:string,meta:Record<string,string>,path:string[]=[],name=id):SelRow=>({id,name,kind:'BigWig',swatch:'#888',shown:false,path,meta});
describe('folder functions',()=>{
  it('tree: loose tracks at the root, folders in order of first use, counts at every depth',()=>{
    const t=tree(gen(500));
    expect(t.rows).toHaveLength(25);expect(t.subs.map(f=>f.name)).toEqual(['Reads','Variants','Signal']);
    expect(t.subs[0].subs.map(f=>[f.key,f.n])).toEqual([['Reads/Normal',125],['Reads/Tumor',100]]);expect(t.subs.map(f=>f.n)).toEqual([225,125,125]);
    expect(t.subs[2].subs[0].subs[0].key).toBe('Signal/ChIP/H3K27ac');
  });
  it('a fresh view is an empty object',()=>{const v:SelView={};expect(Object.keys(v)).toEqual([]);});
  it('under lists every depth in list order',()=>{expect(under(gen(500),['Reads']).slice(0,3).map(r=>r.id)).toEqual(['t0001','t0004','t0005']);expect(under(gen(500),['Reads'])).toHaveLength(225);});
  it('keys: most held first, ties by first use; values most held first, ties in text order',()=>{
    expect(keys([R('a',{tissue:'lung',assay:'WGS'}),R('b',{assay:'RNA',tissue:'liver'}),R('c',{tissue:'liver',donor:'D1'})])).toEqual([{key:'tissue',values:['liver','lung']},{key:'assay',values:['RNA','WGS']},{key:'donor',values:['D1']}]);
    expect(keys(gen(500)).map(f=>[f.key,f.values.length])).toEqual([['assay',6],['tissue',12],['donor',24],['status',3]]);
    expect(keys([R('a',{Tissue:'x'}),R('b',{tissue:'x'})]).map(f=>f.key)).toEqual(['Tissue','tissue']);
    const nine=Array.from({length:9},(_,j)=>Array.from({length:9-j},(_,k)=>R(`k${j}-${k}`,{['k'+j]:'v'}))).flat();expect(keys(nine).map(f=>f.key)).toEqual(['k0','k1','k2','k3','k4','k5','k6','k7']);
  });
  it('match: every word in the name, the path or a value; keys are not searched',()=>{
    const rs=[R('a',{tissue:'liver',assay:'WGS'},['Reads','Tumor'],'Tumor reads'),R('b',{tissue:'lung',assay:'WGS'},['Reads','Normal'],'Normal reads'),R('c',{tissue:'liver',assay:'ChIP-seq'},['Signal','ChIP'],'H3K27ac'),R('d',{},[],'Loose')],no=new Map<string,Set<string>>();
    const ids=(q:string,p=no)=>match(rs,q,p,keys(rs)).hits.map(r=>r.id);
    expect(ids('reads TUMOR')).toEqual(['a']);expect(ids('reads/tumor')).toEqual(['a']);expect(ids('liver chip')).toEqual(['c']);expect(ids('tissue')).toEqual([]);expect(ids('')).toEqual(['a','b','c','d']);
    expect(ids('',new Map([['tissue',new Set(['liver','lung'])]]))).toEqual(['a','b','c']);
    expect(ids('',new Map([['tissue',new Set(['liver','lung'])],['assay',new Set(['WGS'])]]))).toEqual(['a','b']);
  });
  it('match: a chip count ignores the picks of its own key',()=>{
    const rs=gen(500),fs=keys(rs),p=new Map([['tissue',new Set(['tissue4','tissue5'])],['assay',new Set(['assay4'])]]),m=match(rs,'',p,fs);
    expect(m.hits).toHaveLength(42);expect(m.counts.get('tissue')!.get('tissue4')).toBe(42);expect(m.counts.get('assay')!.get('assay5')).toBe(42);
    expect(match(rs,'tissue4 tumor',new Map(),fs).hits).toHaveLength(34);
  });
});

const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder(),FX=readFileSync(dir+'trackmeta.tsv','utf8'),H='https://h.test/';
let files:Record<string,Uint8Array>={},gate:Promise<void>|undefined,calls:string[]=[],made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  files={'chrom.sizes':raw('chrom.sizes'),'trackmeta.tsv':raw('trackmeta.tsv'),'empty.tsv':te.encode('## x\n')};calls=[];gate=undefined;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const u=new URL(String(url)),b=files[u.pathname.slice(1)];calls.push(u.href);
    if(u.pathname.startsWith('/slow/'))await gate;
    if(b===undefined)return new Response('',{status:404});
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const D='https://data.example.org/',tk=(id:string,o:object={})=>({url:D+id+'.bw',id,visible:false,...o});
/** A browser over chrom.sizes; the errors are those emitted after createBrowser resolves. */
async function mk(config:BrowserConfig){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,assembly:{chromSizes:H+'chrom.sizes'},...config});made.push({b,el});
  const errors:BrowserTrackError[]=[];b.on('error',e=>errors.push(e));await new Promise(r=>setTimeout(r,5));
  const rows=()=>(b as any).selRows() as SelRow[],row=(id:string)=>rows().find(r=>r.id===id)!;
  return {b,el,errors,rows,row};
}
const T8=Array.from({length:8},(_,i)=>tk('t0'+(i+1))),mine=(e:BrowserTrackError[])=>e.filter(x=>x.trackId==='trackMeta');
const ready=(d:{row(id:string):SelRow})=>vi.waitFor(()=>{if(!d.row('t01').path.length)throw new Error('no table yet');},{timeout:30000,interval:5});
describe('browser trackMeta',()=>{
  it('reads trackMeta from a URL and merges it with inline values',async()=>{
    const d=await mk({trackMeta:H+'trackmeta.tsv',tracks:[...T8.slice(0,2),tk('t03',{metadata:{tissue:'lung',assay:''}}),tk('t04',{category:['a/b']}),...T8.slice(4)]});
    await ready(d);
    expect(d.row('t01')).toMatchObject({path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}});
    expect(d.row('t03').meta).toEqual({tissue:'lung',assay:'ChIP-seq'});expect(d.row('t04').path).toEqual(['Reads']);
  });
  it('reads trackMeta from a gzip File with a byte order mark and CRLF',async()=>{
    const f=new File([gzipSync(Buffer.from('\uFEFF'+FX.replace(/\n/g,'\r\n')))],'trackmeta.tsv.gz'),d=await mk({trackMeta:f,tracks:T8});
    await ready(d);
    expect(d.row('t01')).toMatchObject({path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}});expect(d.row('t03').meta).toEqual({assay:'ChIP-seq',tissue:'liver'});
  });
  it('emits one trackMeta error per kind and none for an unknown ID',async()=>{
    const d=await mk({trackMeta:H+'trackmeta.tsv',tracks:T8});await ready(d);
    const e=mine(d.errors);expect(e).toHaveLength(5);
    e.forEach((x,i)=>expect(x.message.startsWith(`trackmeta.tsv line ${i+6}`)).toBe(true));
    expect(e.some(x=>x.message.includes('unknown-9'))).toBe(false);
  });
  it('a track added later picks up its row, and a wrong inline value added at run time is dropped with no error',async()=>{
    const d=await mk({trackMeta:H+'trackmeta.tsv',tracks:T8});await ready(d);const n=d.errors.length;
    await d.b.addTrack(tk('unknown-9'));expect(d.row('unknown-9').path).toEqual(['Reads']);
    await d.b.addTrack({url:D+'v.bw',id:'v1',visible:false,category:['a/b'],metadata:{k:5 as never}});
    expect(d.row('v1')).toMatchObject({path:[],meta:{}});expect(d.errors.length).toBe(n);
  });
  it('a failed read keeps its code, emits one error and shows its line in the selector',async()=>{
    const d=await mk({trackMeta:H+'missing.tsv',tracks:T8});
    await vi.waitFor(()=>{if(!mine(d.errors).length)throw new Error('no error yet');},{timeout:30000,interval:5});
    expect(mine(d.errors)).toHaveLength(1);expect(mine(d.errors)[0]).toMatchObject({code:'http',trackId:'trackMeta'});
    d.el.querySelector<HTMLElement>('button[aria-label="Tracks"]')?.click();
    const ul=d.el.querySelector('[role=dialog][aria-label=Tracks] ul')!,p=ul.previousElementSibling!;
    expect(p.tagName).toBe('P');expect(p.textContent).toBe(mine(d.errors)[0].message);
  });
  it('a file with no header line fails with metaRead',async()=>{
    const d=await mk({trackMeta:H+'empty.tsv',tracks:T8});
    await vi.waitFor(()=>{if(!mine(d.errors).length)throw new Error('no error yet');},{timeout:30000,interval:5});
    expect(mine(d.errors)).toHaveLength(1);expect(mine(d.errors)[0]).toMatchObject({code:'format',trackId:'trackMeta',message:'Track metadata unavailable for empty.tsv: the file has no header line'});
  });
  it('a bad trackMeta starts no read and takes no ID; a good one takes trackMeta',async()=>{
    const a=await mk({trackMeta:5 as never,tracks:[tk('trackMeta')]});
    expect(calls.filter(u=>u.includes('trackmeta'))).toEqual([]);expect(a.rows().map(r=>r.id)).toEqual(['trackMeta']);
    const b=await mk({trackMeta:H+'trackmeta.tsv',tracks:[tk('trackMeta')]});expect(b.rows().map(r=>r.id)).toEqual(['trackMeta-2']);
  });
  it('hidden tracks are never fetched',async()=>{
    await mk({tracks:Array.from({length:500},(_,i)=>tk('h'+i))});
    expect(calls.filter(u=>u.startsWith(D))).toHaveLength(0);
  });
  it('showAll toggles the tracks on with one state event',async()=>{
    const d=await mk({tracks:T8});let n=0;d.b.on('state',()=>n++);
    (d.b as any).showAll(['t01','t02']);
    const on=d.b.getState().tracks.filter(t=>t.visible).map(t=>t.id);expect(on).toEqual(expect.arrayContaining(['t01','t02']));expect(on).toHaveLength(2);expect(n).toBe(1);
  });
  it('a read that ends after destroy emits nothing',async()=>{
    let go!:()=>void;gate=new Promise<void>(r=>{go=r;});files['slow/trackmeta.tsv']=raw('trackmeta.tsv');
    const {b,errors}=await mk({trackMeta:H+'slow/trackmeta.tsv',tracks:[tk('t01')]});
    b.destroy();go();await new Promise(r=>setTimeout(r,5));
    expect(errors).toEqual([]);expect((b as unknown as {meta:Map<string,unknown>}).meta.size).toBe(0);
  });
});
