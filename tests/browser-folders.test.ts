// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {gzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import type {BrowserTrackError} from '../src/formats/errors';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
import {mergeMeta,okMeta,okPath,parseTrackMeta} from '../src/browser/trackmeta';
import {keys,match,tree,under,type SelRow,type SelView} from '../src/browser/folders';
import {selector} from '../src/browser/selector';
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
  it('throws metaRead for a header with one column (CSV or HTML)',()=>{
    for(const t of ['id,category,assay\nt01,Reads,WGS\n','<!doctype html>\n<p>x</p>'])expect(()=>parseTrackMeta(t,'e.csv')).toThrow('Track metadata unavailable for e.csv: the header has 1 column; separate columns with tabs');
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
    d.el.querySelector<HTMLElement>('button[aria-label="Tracks"]')?.click();await panelLoaded();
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

type Hk=Parameters<typeof selector>[0];
/** A selector over plain hooks: toggle and showAll set `shown` and refresh; `ids` records each showAll call; `bump` raises the metadata generation. */
const mkSel=(rows:SelRow[],o:Partial<Hk>={})=>{
  const view:SelView={},ids:string[][]=[];let g=0;
  const hk:Hk={rows:()=>rows,locals:()=>[],toggle:(id,on)=>{rows.find(r=>r.id===id)!.shown=on;s.refresh();},menu:()=>{},addUrl:()=>{},addFiles:()=>{},reopen:()=>{},close:()=>{},
    view,gen:()=>g,warn:()=>undefined,showAll:l=>{ids.push(l);for(const id of l)rows.find(r=>r.id===id)!.shown=true;s.refresh();},...o};
  const s=selector(hk);document.body.append(s.el);return {...s,hk,view,ids,bump:()=>{g++;}};
};
const cb=(el:HTMLElement)=>[...el.querySelectorAll('li')].filter(l=>l.querySelector(':scope > [role=checkbox]'));
const folds=(el:HTMLElement)=>[...el.querySelectorAll<HTMLElement>('[data-fold][aria-label$=" folder"]')];
const q=(el:HTMLElement,label:string)=>el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const status=(el:HTMLElement)=>el.querySelector('[data-find] p[aria-live]')!.textContent;
const expanded=(el:HTMLElement)=>folds(el).map(f=>f.getAttribute('aria-expanded'));
const many=(n:number)=>Array.from({length:n},(_,i)=>R('r'+i,{}));
describe('selector tree',()=>{
  afterEach(()=>{document.body.replaceChildren();});
  it('keeps the 0.8.0 DOM below 10 tracks with no path or metadata',()=>{
    const {el}=mkSel(many(9));
    expect(el.querySelector('[data-find]')).toBeNull();expect(el.querySelector('[data-fold]')).toBeNull();expect(cb(el)).toHaveLength(9);
  });
  it('makes the find block at 10 tracks and keeps it below 10',()=>{
    const rs=many(10),s=mkSel(rs),f=s.el.querySelector('[data-find]');
    expect(f).not.toBeNull();rs.pop();s.refresh();expect(s.el.querySelector('[data-find]')).toBe(f);
    const one=many(9);one[0].path=['X'];expect(mkSel(one).el.querySelector('[data-find]')).not.toBeNull();
  });
  it('opens every folder at 50 tracks',()=>{
    const {el}=mkSel(gen(50));expect(cb(el)).toHaveLength(50);expect(folds(el)).toHaveLength(8);expect(new Set(expanded(el))).toEqual(new Set(['true']));
  });
  it('closes the folders at 500 tracks',()=>{
    const {el}=mkSel(gen(500));expect(cb(el)).toHaveLength(25);
    expect(folds(el).map(f=>f.getAttribute('aria-label'))).toEqual(['Reads folder','Variants folder','Signal folder']);expect(new Set(expanded(el))).toEqual(new Set(['false']));
    expect(document.getElementById(q(el,'Reads folder').getAttribute('aria-describedby')!)!.textContent).toBe('225 tracks');
  });
  it('at 5,000 tracks the root shows 200 loose rows, Show more, then the 3 folders',()=>{      // R16
    const {el}=mkSel(gen(5000)),more=q(el,'Show 200 more tracks');
    expect(cb(el)).toHaveLength(200);expect(more.textContent).toBe('Show 200 more');expect(folds(el)).toHaveLength(3);
    for(const f of folds(el))expect(more.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    more.click();
    expect(cb(el)).toHaveLength(250);expect(folds(el)).toHaveLength(3);expect(el.querySelector('[aria-label="Show 200 more tracks"]')).toBeNull();
    expect(document.activeElement).toBe(q(el,'Show Track 4000'));
  });
  it('an open folder of 1,250 rows renders 200 rows and Show more',()=>{
    const {el}=mkSel(gen(5000));q(el,'Reads folder').click();q(el,'Reads/Normal folder').click();
    const ul=q(el,'Reads/Normal folder').closest('li')!.querySelector(':scope > ul')!;
    expect(cb(ul as HTMLElement)).toHaveLength(200);expect(ul.querySelector('[aria-label="Show 200 more in Reads/Normal"]')!.textContent).toBe('Show 200 more');
  });
  it('a toggle keeps the same li element',()=>{
    const {el}=mkSel(gen(500));q(el,'Reads folder').click();q(el,'Reads/Normal folder').click();
    const li=q(el,'Show Track 1').closest('li')!;q(el,'Show Track 1').click();
    const now=q(el,'Show Track 1').closest('li')!;expect(now).toBe(li);expect(q(el,'Show Track 1').getAttribute('aria-checked')).toBe('true');
    expect(now.querySelector('[data-name]')!.hasAttribute('data-off')).toBe(false);expect(el.textContent).toContain('1 of 500 shown');
  });
  it('Show all opens at most 24 tracks under a folder and writes the notice',()=>{
    const rs=gen(500),{el,ids}=mkSel(rs),all=under(rs,['Reads']).map(r=>r.id);
    q(el,'Show all in Reads').click();expect(ids[0]).toEqual(all.slice(0,24));
    expect(status(el)).toBe('Opened 24 of 225 hidden tracks in Reads. Press Show all again for the next 24.');
    q(el,'Show all in Reads').click();expect(ids[1]).toEqual(all.slice(24,48));
    expect(status(el)).toBe('Opened 24 of 201 hidden tracks in Reads. Press Show all again for the next 24.');
  });
  it('Show all with 24 or fewer hidden opens them all and writes no notice',()=>{
    const {el,ids}=mkSel(gen(50));q(el,'Show all in Variants').click();expect(ids[0]).toHaveLength(12);expect(status(el)).toBe('');
  });
  it('a folder opened after a change builds its rows from fresh row objects',()=>{
    const rs=gen(500),{el}=mkSel(rs,{rows:()=>rs.map(r=>({...r}))});
    q(el,'Show all in Reads').click();expect(el.textContent).toContain('24 of 500 shown');
    q(el,'Reads folder').click();q(el,'Reads/Normal folder').click();
    const row=q(el,'Show Track 1').closest('li')!;expect(q(el,'Show Track 1').getAttribute('aria-checked')).toBe('true');expect(row.querySelector('[data-name]')!.hasAttribute('data-off')).toBe(false);
  });
  it('a folder button keeps focus when it opens its folder',()=>{
    const {el}=mkSel(gen(500)),b=q(el,'Reads folder');b.focus();b.click();
    expect(b.getAttribute('aria-expanded')).toBe('true');expect(document.activeElement).toBe(b);expect(q(el,'Reads folder')).toBe(b);
  });
  it('a new metadata generation rebuilds the list',()=>{
    const s=mkSel(gen(50)),a=cb(s.el)[0];
    s.refresh();expect(cb(s.el)[0]).toBe(a);s.bump();s.refresh();expect(cb(s.el)[0]).not.toBe(a);expect(cb(s.el)).toHaveLength(50);
  });
  it('the open or closed choice of the folders is made once',()=>{
    const rs=gen(50),s=mkSel(rs);
    rs.push(...gen(500).map(r=>({...r,id:'x'+r.id,name:'X '+r.name})));s.bump();s.refresh();
    expect(folds(s.el)).toHaveLength(8);expect(new Set(expanded(s.el))).toEqual(new Set(['true']));expect(s.view.closed).not.toBe(true);
  });
  it('every aria-label is unique, and description ids stay unique across 2 selectors',()=>{
    const a=mkSel(gen(50)),b=mkSel(gen(50)),ds:string[]=[];
    for(const s of [a,b]){
      const ls=[...s.el.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label'));expect(new Set(ls).size).toBe(ls.length);
      ds.push(...[...s.el.querySelectorAll('[aria-describedby]')].map(e=>e.getAttribute('aria-describedby')!));
    }
    expect(ds).toHaveLength(18);expect(new Set(ds).size).toBe(18);
  });
});
describe('selector filter and facets',()=>{
  afterEach(()=>{document.body.replaceChildren();});
  const type=(el:HTMLElement,t:string)=>{const f=q(el,'Filter tracks') as HTMLInputElement;f.value=t;f.dispatchEvent(new Event('input',{bubbles:true}));return f;};
  const desc=(b:HTMLElement)=>document.getElementById(b.getAttribute('aria-describedby')!)!.textContent;
  it('filters by every word and says how many match',()=>{
    const {el}=mkSel(gen(500));type(el,'tissue4 tumor');
    expect(cb(el)).toHaveLength(34);for(const l of cb(el))expect([...l.querySelectorAll('span')].some(s=>s.textContent==='Reads/Tumor')).toBe(true);
    expect(status(el)).toBe('34 of 500 tracks match');
  });
  it('result rows stop at 200 with Show 200 more results',()=>{
    const {el}=mkSel(gen(5000));type(el,'donor1');
    expect(cb(el)).toHaveLength(200);expect(q(el,'Show 200 more results')).not.toBeNull();expect(status(el)).toBe('1,375 of 5,000 tracks match');
    q(el,'Show 200 more results').click();expect(cb(el)).toHaveLength(400);expect(status(el)).toBe('1,375 of 5,000 tracks match');
  });
  it('Show all results opens at most 24 and writes the notice',()=>{
    const {el,ids}=mkSel(gen(500));type(el,'tissue4 tumor');
    expect(desc(q(el,'Show all results'))).toBe('34');q(el,'Show all results').click();
    expect(ids[0]).toHaveLength(24);expect(status(el)).toBe('Opened 24 of 34 hidden results. Press Show all again for the next 24.');
    expect(desc(q(el,'Show all results'))).toBe('10');q(el,'Show all results').click();expect(ids[1]).toHaveLength(10);
    expect(status(el)).toBe('34 of 500 tracks match');expect(q(el,'Show all results').closest('li')!.hidden).toBe(true);
  });
  it('Show all results keeps focus inside the panel when the last batch hides the button',()=>{
    const {el}=mkSel(gen(500));type(el,'tissue4 tumor');
    q(el,'Show all results').focus();q(el,'Show all results').click();q(el,'Show all results').focus();q(el,'Show all results').click();
    expect(q(el,'Show all results').closest('li')!.hidden).toBe(true);
    const a=document.activeElement!;expect(el.contains(a)).toBe(true);expect(a.getAttribute('role')).toBe('checkbox');
  });
  it('chips: OR within a key, AND across keys, counts ignore their own key',()=>{
    const {el}=mkSel(gen(500));q(el,'Metadata').click();
    expect(el.querySelectorAll('[data-facets] [role=group]')).toHaveLength(4);expect(el.querySelectorAll('[data-facets] button')).toHaveLength(45);
    q(el,'tissue: tissue4').click();q(el,'tissue: tissue5').click();
    expect(status(el)).toBe('84 of 500 tracks match');expect(desc(q(el,'tissue: tissue4'))).toBe('42');
    q(el,'assay: assay4').click();
    expect(status(el)).toBe('42 of 500 tracks match');expect(desc(q(el,'assay: assay5'))).toBe('42');
    const m=q(el,'Metadata');expect(document.getElementById(m.getAttribute('aria-describedby')!)!.textContent).toBe('3 picked');
    q(el,'assay: assay4').click();expect(q(el,'assay: assay4').getAttribute('aria-pressed')).toBe('false');expect(status(el)).toBe('84 of 500 tracks match');
  });
  it('Esc in the filter with text clears it and keeps the picks and focus; Esc with no text reaches the root',()=>{
    const {el}=mkSel(gen(50));q(el,'Metadata').click();q(el,'tissue: tissue4').click();const f=type(el,'liv');
    let n=0;const on=()=>n++;document.addEventListener('keydown',on);f.focus();
    const esc=()=>f.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    esc();expect(f.value).toBe('');expect(q(el,'tissue: tissue4').getAttribute('aria-pressed')).toBe('true');expect(document.activeElement).toBe(f);expect(n).toBe(0);
    esc();document.removeEventListener('keydown',on);expect(n).toBe(1);
  });
  it('Clear empties the text and picks and focuses the field; it is hidden while nothing is active',()=>{
    const {el}=mkSel(gen(50));const c=q(el,'Clear filter and facets');
    expect(c.hasAttribute('hidden')).toBe(true);const f=type(el,'a');q(el,'Metadata').click();q(el,'tissue: tissue4').click();expect(c.hasAttribute('hidden')).toBe(false);
    c.click();expect(f.value).toBe('');expect(el.querySelector('[aria-pressed=true]')).toBeNull();expect(document.activeElement).toBe(f);expect(c.hasAttribute('hidden')).toBe(true);
  });
  it('the filter input and the status line are the same elements after 3 redraws',()=>{
    const {el}=mkSel(gen(500)),f=q(el,'Filter tracks'),p=el.querySelector('[data-find] p[aria-live]');
    type(el,'a');type(el,'ab');q(el,'Metadata').click();q(el,'tissue: tissue4').click();
    expect(q(el,'Filter tracks')).toBe(f);expect(el.querySelector('[data-find] p[aria-live]')).toBe(p);
  });
  it('Metadata and the facet block exist only when a track holds metadata',()=>{
    const {el}=mkSel(Array.from({length:12},(_,i)=>R('a'+i,{},['A'])));
    expect(el.querySelector('[data-find]')).not.toBeNull();expect(el.querySelector('[aria-label="Metadata"]')).toBeNull();expect(el.querySelector('[data-facets]')).toBeNull();
  });
  it('a second selector over the same view keeps the text, the picks and the open folders',()=>{
    const rs=gen(500),view:SelView={},a=mkSel(rs,{view});q(a.el,'Reads folder').click();q(a.el,'Metadata').click();q(a.el,'tissue: tissue4').click();type(a.el,'donor1');
    a.el.remove();const {el}=mkSel(rs,{view});
    expect((q(el,'Filter tracks') as HTMLInputElement).value).toBe('donor1');expect(q(el,'Metadata').getAttribute('aria-expanded')).toBe('true');expect(q(el,'tissue: tissue4').getAttribute('aria-pressed')).toBe('true');
    q(el,'Clear filter and facets').click();expect(q(el,'Reads folder').getAttribute('aria-expanded')).toBe('true');
    expect(mkSel(rs).el.querySelector('[aria-label=Metadata]')!.getAttribute('aria-expanded')).toBe('false');
  });
  it('metadata markup reaches the page as text',()=>{                 // Review Focus 1
    const x='<img src=x onerror=alert(1)>',k='<b>k</b>',{el}=mkSel([R('x',{[k]:x},['<i>F</i>']),...gen(10)]);
    q(el,'Metadata').click();expect(el.querySelector('img,b,i')).toBeNull();expect(q(el,`${k}: ${x}`).textContent).toContain(x);
    type(el,'img');expect(el.querySelector('img,b,i')).toBeNull();expect(el.textContent).toContain('<i>F</i>');expect(status(el)).toBe('1 of 11 tracks match');
  });
  it('a new table while the user types keeps the input, its caret and the picks',()=>{   // Review Focus 3
    const m=mkSel(gen(500)),{el}=m;q(el,'Metadata').click();q(el,'tissue: tissue4').click();
    const f=type(el,'trac');f.focus();f.setSelectionRange(2,2);m.bump();m.refresh();
    expect(q(el,'Filter tracks')).toBe(f);expect(f.value).toBe('trac');expect(f.selectionStart).toBe(2);expect(document.activeElement).toBe(f);
    expect(q(el,'tissue: tissue4').getAttribute('aria-pressed')).toBe('true');
  });
  it('Esc while an input method composes leaves the text and the panel',()=>{   // Review Focus 4
    const {el}=mkSel(gen(50)),seen:string[]=[],on=(e:KeyboardEvent)=>seen.push(e.key);document.addEventListener('keydown',on);
    const f=type(el,'liv');f.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true}));document.removeEventListener('keydown',on);
    expect(f.value).toBe('liv');expect(seen).toEqual([]);
  });
});
describe('label in name (R17)',()=>{
  afterEach(()=>{document.body.replaceChildren();});
  const type=(el:HTMLElement,t:string)=>{const f=q(el,'Filter tracks') as HTMLInputElement;f.value=t;f.dispatchEvent(new Event('input',{bubbles:true}));};
  const ws=(s:string)=>s.replace(/\s+/g,' ').trim().toLowerCase();
  /** Every labeled button of the selector holds its visible text in its aria-label (WCAG 2.5.3). */
  const bad=(el:HTMLElement)=>[...el.querySelectorAll<HTMLElement>('button[aria-label]')].filter(b=>!ws(b.getAttribute('aria-label')!).includes(ws(b.textContent??''))).map(b=>`${b.getAttribute('aria-label')} | ${b.textContent}`);
  it('tree mode: a root over 200 rows and an open folder over 200 rows',()=>{
    const {el}=mkSel(gen(5000));q(el,'Reads folder').click();q(el,'Reads/Normal folder').click();
    expect(el.querySelectorAll('button[aria-label]').length).toBeGreaterThan(5);expect(q(el,'Show 200 more tracks')).not.toBeNull();expect(q(el,'Show 200 more in Reads/Normal')).not.toBeNull();expect(bad(el)).toEqual([]);
  });
  it('result mode with hidden hits',()=>{
    const {el}=mkSel(gen(5000));type(el,'donor1');
    expect(q(el,'Show all results').textContent).toBe('Show all');expect(desc(q(el,'Show all results'))).toBe('1,375');expect(q(el,'Show 200 more results')).not.toBeNull();expect(bad(el)).toEqual([]);
  });
  it('Metadata open, with picks',()=>{
    const {el}=mkSel(gen(500));q(el,'Metadata').click();q(el,'tissue: tissue4').click();q(el,'assay: assay4').click();
    expect(el.querySelectorAll('[data-facets] button').length).toBeGreaterThan(40);expect(bad(el)).toEqual([]);
  });
  const desc=(b:HTMLElement)=>document.getElementById(b.getAttribute('aria-describedby')!)!.textContent;
  it('folder and chip counts sit beside the button, described by it',()=>{
    const {el}=mkSel(gen(500));const f=q(el,'Reads folder');expect(f.textContent).toBe('Reads');expect(f.nextElementSibling!.id).toBe(f.getAttribute('aria-describedby'));expect(desc(f)).toBe('225 tracks');
    q(el,'Metadata').click();const c=q(el,'tissue: tissue4');expect(c.textContent).toBe('tissue4');expect(c.nextElementSibling!.id).toBe(c.getAttribute('aria-describedby'));expect(c.parentElement!.tagName).toBe('SPAN');
  });
});
