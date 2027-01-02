// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {LIGHT} from '../src/browser/colors';
import {drawTrack,SvgPainter} from '../src/browser/painter';
import {cleanState,readHash,stateText,STATE_KEYS,writeHash} from '../src/browser/session';
import {Assembly} from '../src/browser/assembly';
import {ALLOWED,checkConfig,HL_MAX,READ_H} from '../src/browser/config';
import {HEIGHT_MAX,HEIGHT_MIN} from '../src/browser/track-view';
import {MAXTEXT,parseLocus} from '../src/browser/locus';
import {cols} from '../src/browser/pane';
import type {FeatureData} from '../src/browser/data/types';
import type {Feature} from '../src/formats/gff';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
let files:Record<string,string>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','secret-NA12878.bam':'reads.bam','secret-NA12878.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','bed3.bed':'bed3.bed','cytoBand.txt':'cytoBand.txt'};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=raw(f),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.useRealTimers();vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();delete (URL as any).createObjectURL;delete (URL as any).revokeObjectURL;document.body.replaceChildren();reset();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const order=()=>$$('.ak-track').map(x=>x.getAttribute('aria-label')!.replace(/ track.*$/,''));
  return {b,el,root,$,$$,btn,order};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const bam={url:H+'reads.bam',name:'Sample A'},genes={url:H+'genes.gff3.gz',name:'Genes'},vcf={url:H+'variants.vcf',name:'Variants'},bw={url:H+'signal.bw',name:'ATAC'};
/** The 5 tracks of the export figure: 24, 70, 150, 58 and 40 px. */
const five={tracks:[genes,{...bam,height:150},bw,vcf]};
/** The split view of release 3f: a read track first, so `assembly: {}` takes the contigs from its header, and a BND track. */
const SPLIT=JSON.parse(readFileSync(dir+'split/planted.json','utf8')) as {sentinels:string[];bnd:{id:string;mate:string}[];windows:{file:string;locus:string;ids:string[]}[]};
const SPLIT_IDS=SPLIT.bnd.flatMap(x=>[x.id,x.mate]),SPLIT_WIN=SPLIT.windows.find(w=>w.file==='bnd.vcf.gz'&&w.ids.includes(SPLIT.bnd[0].id))!;
const splitTracks=()=>{for(const n of readdirSync(dir+'split'))files['split/'+n]='split/'+n;return [{url:H+'split/reads.bam',name:'Reads'},{url:H+'split/bnd.vcf.gz',name:'SV'}];};
/** Records every object URL, every blob behind it and every download name. */
function saves(){
  const blobs:Blob[]=[],names:string[]=[];(URL as any).createObjectURL=(b:Blob)=>{blobs.push(b);return 'blob:x';};(URL as any).revokeObjectURL=()=>{};
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){names.push(this.download);});
  return {blobs,names};
}
const svgOf=(s:string)=>new DOMParser().parseFromString(s,'image/svg+xml');
const parts=(d:Document)=>[...d.documentElement.children].filter(x=>x.tagName==='g');

describe('state',()=>{
  it('getState returns {v:1,locus,tracks} with every track in order',async()=>{
    const {b}=await mk({tracks:[genes,bam],locus:'chr1:101-600'}),s=b.getState();
    expect(s.v).toBe(1);expect(s.locus).toBe('chr1:101-600');expect(s.tracks).toHaveLength(3);
    expect(s.tracks.every(t=>typeof t.id==='string'&&typeof t.visible==='boolean'&&t.height>0)).toBe(true);
  });
  it('setState applies locus, order, visibility, height and mode',async()=>{
    const {b,order}=await mk({tracks:[genes,bam,vcf]}),[s0,g,a,v]=b.getState().tracks;
    b.setState({v:1,locus:'chr1:101-600',tracks:[v,{...a,visible:false,height:300,mode:'density'},{...g,mode:'collapsed',height:90},s0]});
    expect(b.getLocus()).toEqual({contig:'chr1',start:101,end:600});
    const t=b.getState().tracks;expect(t.map(x=>x.id)).toEqual([v.id,a.id,g.id,s0.id]);
    expect(t[1]).toMatchObject({visible:false,height:300,mode:'density'});expect(t[2]).toMatchObject({visible:true,height:90,mode:'collapsed'});
    expect(order()).toEqual(['Variants','Genes','Sequence']);
  });
  it('setState ignores unknown track ids, clamps heights and rejects a value that is not a state',async()=>{
    const {b}=await mk({tracks:[genes]}),s=b.getState();
    b.setState({...s,tracks:[{id:'nope',visible:false,height:90},{...s.tracks[1],height:5000}]});
    const t=b.getState().tracks;expect(t).toHaveLength(2);expect(t.find(x=>x.id==='nope')).toBeUndefined();expect(t.find(x=>x.id===s.tracks[1].id)!.height).toBe(1000);
    expect(()=>b.setState({v:2} as never)).toThrow();
  });
});

describe('hash',()=>{
  it('the hash holds no URL or file name',async()=>{
    const {b}=await mk({hash:true,tracks:[{url:H+'secret-NA12878.bam',name:'Sample NA12878'}]});
    b.setLocus('chr1:101-600');
    await vi.waitFor(()=>expect(location.hash).toContain('gb='));
    expect(location.hash).not.toMatch(/secret|NA12878/);
    const s=readHash(location.hash)!;expect(s).toEqual(b.getState());expect(JSON.stringify(s)).not.toMatch(/secret|NA12878|https|h\.test/);
  });
  it('hash:false never writes the page address',async()=>{
    const {b}=await mk({hash:false,tracks:[genes]});b.setLocus('chr1:101-600');await new Promise(r=>setTimeout(r,400));expect(location.hash).toBe('');
  });
  it('without hash:true two browsers on one page leave the address alone and ignore a link in it',async()=>{
    const a=await mk({tracks:[genes]}),c=await mk({tracks:[genes]});a.b.setLocus('chr1:101-600');c.b.setLocus('chr1:2001-2600');await new Promise(r=>setTimeout(r,400));expect(location.hash).toBe('');
    history.replaceState(null,'',writeHash({...a.b.getState(),locus:'chr1:201-800'},''));
    const d=await mk({tracks:[genes],locus:'chr1:1001-1500'});expect(d.b.getLocus()).toEqual({contig:'chr1',start:1001,end:1500});
    d.b.setLocus('chr1:3001-3500');await new Promise(r=>setTimeout(r,400));expect(readHash(location.hash)!.locus).toBe('chr1:201-800');expect(d.b.exportSession().hash).toBeUndefined();
  });
  it('the hash keeps other keys and replaces its own',()=>{
    const s:BrowserState={v:1,locus:'chr1:1-10',tracks:[{id:'a',visible:true,height:40}]},h1=writeHash(s,'#x=1&gb=old&y=2');
    expect(h1.startsWith('#x=1&y=2&gb=')).toBe(true);expect(h1.match(/gb=/g)).toHaveLength(1);expect(readHash(h1)).toEqual(s);
    expect(writeHash(s,'')).toMatch(/^#gb=[\w-]+$/);expect(readHash(writeHash({...s,locus:'ünï:1-2'},'x=1'))!.locus).toBe('ünï:1-2');
  });
  it('readHash gives undefined for what is not a state and cleans what is',()=>{
    const enc=(v:unknown)=>'#gb='+btoa(JSON.stringify(v)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    expect(readHash('')).toBeUndefined();expect(readHash('#gb=%%%')).toBeUndefined();expect(readHash('#gb='+btoa('{'))).toBeUndefined();expect(readHash(enc({v:2,locus:'a',tracks:[]}))).toBeUndefined();
    expect(readHash('#gb='+'A'.repeat(70000))).toBeUndefined();expect(readHash(enc({v:1,locus:'a',tracks:[{id:'a',visible:'yes',height:5}]}))).toBeUndefined();
    const s=readHash(enc({v:1,locus:'chr1:1-9',tracks:[{id:'a',visible:true,height:5000,mode:'bad',summary:'max',minMapq:'x',min:3,color:'url(javascript:x)',url:'https://x',__proto__:{evil:1}}]}))!;
    expect(s.tracks[0]).toEqual({id:'a',visible:true,height:1000,summary:'max',min:3});expect(({} as any).evil).toBeUndefined();
    for(const c of ['url(a.png)','url(#x)','URL (a.png)'])expect(cleanState({v:1,locus:'a',tracks:[{id:'a',visible:true,height:9,color:c}]})!.tracks[0].color).toBeUndefined();
    expect(cleanState({v:1,locus:'a',tracks:[{id:'a',visible:true,height:1,color:'#ff00aa'}]})!.tracks[0]).toMatchObject({height:24,color:'#ff00aa'});
  });
  it('a link restores the locus, the order and the options',async()=>{
    const a=await mk({tracks:[genes,bam,vcf]}),[s0,g,m,v]=a.b.getState().tracks;
    history.replaceState(null,'',writeHash({v:1,locus:'chr1:201-800',tracks:[v,{...g,height:90,mode:'collapsed'},{...m,visible:false},s0]},''));
    const c=await mk({hash:true,tracks:[genes,bam,vcf]});
    expect(c.b.getLocus()).toEqual({contig:'chr1',start:201,end:800});expect(c.order()).toEqual(['Variants','Genes','Sequence']);
    expect(c.b.getState().tracks.map(t=>t.id)).toEqual([v.id,g.id,m.id,s0.id]);expect(c.b.getState().tracks[1]).toMatchObject({height:90,mode:'collapsed'});expect(c.b.getState().tracks[2].visible).toBe(false);
  });
  it('config.state applies when there is no link, and a link wins over it',async()=>{
    const a=await mk({tracks:[genes]}),s=a.b.getState();
    const c=await mk({hash:false,tracks:[genes],state:{...s,locus:'chr1:1001-1500'}});expect(c.b.getLocus().start).toBe(1001);
    history.replaceState(null,'',writeHash({...s,locus:'chr1:2001-2500'},''));
    const d=await mk({hash:true,tracks:[genes],state:{...s,locus:'chr1:1001-1500'}});expect(d.b.getLocus().start).toBe(2001);expect(d.b.exportSession().hash).toBe(true);
  });
  it('a link whose locus this assembly cannot place falls back to config.locus',async()=>{
    const a=await mk({tracks:[genes]}),s=a.b.getState();history.replaceState(null,'',writeHash({...s,locus:'chrZ:1-100'},''));
    const c=await mk({hash:true,tracks:[genes],locus:'chr1:1001-1500'});expect(c.b.getLocus()).toEqual({contig:'chr1',start:1001,end:1500});
    const d=await mk({hash:true,tracks:[genes]});expect(d.b.getLocus().start).toBe(1);
    const e=await mk({hash:true,tracks:[genes],state:{...s,locus:'chr1:3001-3500'},locus:'chr1:1001-1500'});expect(e.b.getLocus().start).toBe(3001);
  });
});

describe('session file',()=>{
  it('exportSession keeps inline category and metadata and a trackMeta URL, and drops a trackMeta File',async()=>{
    files['t.tsv']='trackmeta.tsv';
    const a=await mk({tracks:[{url:H+'signal.bw',id:'a',category:['Reads'],metadata:{tissue:'liver'}}],trackMeta:H+'t.tsv'}),s=a.b.exportSession();
    expect(s.tracks![0]).toMatchObject({category:['Reads'],metadata:{tissue:'liver'}});expect(s.trackMeta).toBe(H+'t.tsv');
    const c=await mk({tracks:[{url:H+'signal.bw',id:'a'}],trackMeta:new File(['id\n'],'t.tsv')});expect('trackMeta' in c.b.exportSession()).toBe(false);
  });
  it('exportSession never carries a value from the trackMeta table',async()=>{
    files['trackmeta.tsv']='trackmeta.tsv';
    const d=await mk({trackMeta:H+'trackmeta.tsv',tracks:[{url:H+'signal.bw',id:'t01',visible:false}]});
    await until(()=>((d.b as any).selRows() as {id:string;path:string[]}[]).find(r=>r.id==='t01')?.path.join('/')==='Reads/Tumor');
    const t=d.b.exportSession().tracks!.find(x=>(x as {id?:string}).id==='t01') as Record<string,unknown>;expect('category' in t).toBe(false);expect('metadata' in t).toBe(false);
  });
  it('exportSession includes URLs and gives File tracks as {local:name}',async()=>{
    const file=new File([raw('bed3.bed')],'peaks.bed'),{b}=await mk({tracks:[genes,{file,name:'Peaks',height:90}],fetchInit:{headers:{Authorization:'Bearer abc'}},allowOrigins:['https://x.test']});
    b.setLocus('chr1:101-600');const s=b.exportSession(),j=JSON.stringify(s);
    expect(s.locus).toBe('chr1:101-600');expect(s.assembly?.sequence).toMatchObject({url:H+'ref.2bit'});
    expect(s.tracks![0]).toMatchObject({url:H+'genes.gff3.gz',name:'Genes',visible:true});
    const p=s.tracks![1] as Record<string,unknown>;expect(p).toMatchObject({local:'peaks.bed',name:'Peaks',height:90});expect('file' in p).toBe(false);
    expect(j).not.toMatch(/Authorization|Bearer|allowOrigins/);expect(JSON.parse(j)).toEqual(s);
  });
  it('createBrowser(el,exportSession()) restores locus and order and lists local files',async()=>{
    const file=new File([raw('bed3.bed')],'peaks.bed'),a=await mk({tracks:[genes,bam,{file,name:'Peaks'}]}),t=a.b.getState().tracks;
    a.b.setState({v:1,locus:'chr1:301-900',tracks:[t[1],t[2],t[0],t[3]]});
    const ses=a.b.exportSession(),c=await mk(ses);
    expect(c.b.getLocus()).toEqual({contig:'chr1',start:301,end:900});
    expect(c.order()).toEqual(a.order().filter(n=>n!=='Peaks'));
    c.btn('Tracks').click();await panelLoaded();await frame();expect(c.root.textContent).toContain('peaks.bed');expect(c.$$('button').some(x=>x.textContent==='Choose file')).toBe(true);
  });
});

describe('selector state',()=>{
  it('selector state stays out of getState and the hash',async()=>{
    const m={category:['Reads','Tumor'],metadata:{tissue:'liver'},visible:false},d=await mk({tracks:[{url:H+'signal.bw',id:'a',...m},{url:H+'signal.bw',id:'b',...m}]});
    d.el.querySelector<HTMLElement>('button[aria-label="Tracks"]')!.click();await panelLoaded();
    const p=d.el.querySelector<HTMLElement>('[role=dialog][aria-label=Tracks]')!,f=p.querySelector<HTMLInputElement>('[aria-label="Filter tracks"]')!;
    f.value='liver';f.dispatchEvent(new Event('input',{bubbles:true}));
    p.querySelector<HTMLElement>('[aria-label="Metadata"]')!.click();p.querySelector<HTMLElement>('[aria-label="tissue: liver"]')!.click();p.querySelector<HTMLElement>('[aria-label="Reads folder"]')?.click();
    const s=JSON.stringify(d.b.getState()),t=JSON.stringify(readHash(writeHash(d.b.getState(),'')));
    for(const w of ['liver','Reads','Tumor','tissue']){expect(s).not.toContain(w);expect(t).not.toContain(w);}
  });
});
describe('several regions in the state, the link and the session',()=>{
  const L3='chr1:101-600 chr1:1,001-1,500 chr2:1-300',regs=(r:HTMLElement)=>[...r.querySelectorAll<HTMLElement>('[data-regions]>*')];
  it('3 regions round-trip through the hash and setState, and one region keeps the 0.7.0 locus text',async()=>{
    const a=await mk({tracks:[genes],locus:'chr1:101-600'});expect(a.b.getState().locus).toBe('chr1:101-600');
    a.b.setLoci(L3.split(' '));const s=a.b.getState();expect(s.locus).toBe(L3);
    const r=readHash(writeHash(s,''))!,c=await mk({tracks:[genes]});c.b.setState(r);
    expect(c.b.getLoci().map(l=>`${l.contig}:${l.start}-${l.end}`)).toEqual(['chr1:101-600','chr1:1001-1500','chr2:1-300']);expect(c.b.getState().locus).toBe(L3);
    c.b.setState({...r,locus:'chr1:5-50'});expect(c.b.getLoci()).toHaveLength(1);expect(c.b.getState().locus).toBe('chr1:5-50');
  });
  it('a link with 3 loci opens 3 regions, and a second locus on a missing contig falls through to config.state, then config.locus',async()=>{
    const a=await mk({tracks:[genes]}),s=a.b.getState();
    history.replaceState(null,'',writeHash({...s,locus:L3},''));
    const c=await mk({hash:true,tracks:[genes],locus:'chr1:7-70'});expect(c.b.getLoci()).toHaveLength(3);expect(c.b.getState().locus).toBe(L3);
    history.replaceState(null,'',writeHash({...s,locus:'chr1:101-600 chrZ:1-9'},''));
    const d=await mk({hash:true,tracks:[genes],state:{...s,locus:'chr1:3001-3500 chr1:4001-4500'},locus:'chr1:7-70'});expect(d.b.getState().locus).toBe('chr1:3,001-3,500 chr1:4,001-4,500');
    const e=await mk({hash:true,tracks:[genes],state:{...s,locus:'chr1:1-9 chrZ:1-9'},locus:'chr1:7-70'});expect(e.b.getState().locus).toBe('chr1:7-70');
  });
  it('createBrowser(el,exportSession()) restores 3 regions',async()=>{
    const a=await mk({tracks:[genes]});a.b.setLoci(L3.split(' '));const ses=a.b.exportSession();expect(ses.locus).toBe(L3);
    const c=await mk(ses);expect(c.b.getState().locus).toBe(L3);
  });
  it('setState with a spaced locus emits one state event and one loci event',async()=>{
    const {b}=await mk({tracks:[genes]}),s=b.getState(),n={state:0,loci:0};b.on('state',()=>n.state++);b.on('loci',()=>n.loci++);
    b.setState({...s,locus:L3});expect(n).toEqual({state:1,loci:1});
  });
  it('a narrow view keeps every region of a state, and setState keeps them too',async()=>{
    W=250;const a=await mk({tracks:[genes],state:{v:1,locus:L3,tracks:[]}});expect(a.b.getLoci()).toHaveLength(3);
    a.b.setState({v:1,locus:'chr1:1-90 chr1:101-190 chr1:201-290 chr2:1-90',tracks:[]});expect(a.b.getLoci()).toHaveLength(4);
  });
  it('a 0 px view opens 3 regions and draws them after a resize',async()=>{
    let cb=()=>{};vi.stubGlobal('ResizeObserver',class{constructor(f:()=>void){cb=f;}observe(){}disconnect(){}});
    W=0;const a=await mk({tracks:[genes],state:{v:1,locus:L3,tracks:[]}});expect(a.b.getLoci()).toHaveLength(3);
    W=870;cb();await frame();expect(a.b.getLoci()).toHaveLength(3);expect(regs(a.root).map(x=>x.style.width)).toEqual(cols(870,3).map(c=>c.width+'px'));expect(regs(a.root).length).toBe(3);
  });
  it('a pan of region 2 gives a state event 150 ms later with its new locus',async()=>{
    const {b}=await mk({tracks:[genes]});b.setLoci(L3.split(' ').slice(0,2));vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    const seen:string[]=[];b.on('state',s=>seen.push(s.locus));
    (b as any).setView({contig:'chr1',start:2001,end:2500},(b as any).panes[1]);expect(seen).toEqual([]);await vi.advanceTimersByTimeAsync(150);
    expect(seen).toHaveLength(1);expect(seen[0]).toMatch(/^chr1:101-600 chr1:2,00\d-2,500$/);
  });
  it('goTo with 2 names leaves coordinates only in the state, the hash and the session, and a browser made from it opens both regions',async()=>{
    const a=await mk({tracks:[genes],hash:true});
    // The track row can appear before the indexed features are searchable.
    const tracks=(a.b as unknown as {tracks:import('../src/browser/track-view').TrackView[]}).tracks;
    await until(()=>tracks.find(t=>t.name==='Genes')?.cells[0].data?.type==='feature');
    expect(await a.b.goTo('GENE1_0 GENE1_1')).toBeDefined();expect(a.b.getLoci()).toHaveLength(2);
    const t=a.b.getState().locus;expect(t).toMatch(/^chr1:[\d,]+-[\d,]+ chr1:[\d,]+-[\d,]+$/);expect(t).not.toMatch(/GENE/);
    expect(a.b.exportSession().locus).toBe(t);expect(a.b.exportSession().state!.locus).toBe(t);
    await until(()=>readHash(location.hash)?.locus===t);
    expect(JSON.stringify(readHash(location.hash))).not.toMatch(/GENE/);
    const c=await mk({tracks:[genes],state:a.b.getState()});expect(c.b.getLoci()).toHaveLength(2);
  });
  it('a split view round trips through getState and setState',async()=>{
    const tracks=splitTracks(),a=await mk({tracks,assembly:{},locus:SPLIT_WIN.locus});a.b.setLoci([SPLIT_WIN.locus,'chrB:5001-6000']);
    const st=a.b.getState();a.b.setState({...st,tracks:st.tracks.map((t,i)=>i===0?{...t,mateLinks:false}:t)});
    const s=a.b.getState();expect(s.locus.split(' ')).toHaveLength(2);expect(JSON.stringify(s).match(/"mateLinks":false/g)).toHaveLength(1);
    expect(readHash(writeHash(s,''))).toEqual(s);
    const c=await mk(a.b.exportSession());expect(c.b.getState()).toEqual(s);expect(c.b.getLoci()).toHaveLength(2);
    a.b.setState({...s,tracks:s.tracks.map(t=>{const {mateLinks,...r}=t as typeof t&{mateLinks?:boolean};void mateLinks;return r;})});
    expect(JSON.stringify(a.b.getState())).not.toContain('mateLinks');
    const x=JSON.stringify(a.b.exportSession());for(const n of [...SPLIT.sentinels,...SPLIT_IDS])expect(x,n).not.toContain(n);
  });
});

describe('figure',()=>{
  it('exportSvg parses as SVG and has one group per visible track and the ruler',async()=>{
    W=514;const {b}=await mk({...five});
    const d=svgOf(b.exportSvg());expect(d.querySelector('parsererror')).toBeNull();
    const g=parts(d);expect(g).toHaveLength(6);expect(g[0].getAttribute('data-part')).toBe('ruler');
    expect(g.slice(1).map(x=>x.getAttribute('data-part'))).toEqual(['Sequence','Genes','Sample A','ATAC','Variants']);
    b.setState({...b.getState(),tracks:b.getState().tracks.map((t,i)=>i===3?{...t,visible:false}:t)});
    expect(parts(svgOf(b.exportSvg()))).toHaveLength(5);
  });
  it('exportSvg draws resolved colors, a font-family, the label column and the ruler head, and no legend or toolbar',async()=>{
    W=514;const {b}=await mk({...five}),s=b.exportSvg(),d=svgOf(s);
    expect(s).not.toContain('var(');expect(s).toContain('font-family=');expect(s).toContain(LIGHT.bg);
    const g=parts(d);for(const x of g.slice(1))expect([...x.querySelectorAll('text')].map(t=>t.textContent)).toContain(x.getAttribute('data-part'));
    const head=[...g[0].querySelectorAll('text')].map(t=>t.textContent);expect(head).toContain('chr1');expect(head.some(t=>/bp$/.test(t!))).toBe(true);
    for(const w of ['Keyboard shortcuts','Export','Share','Tracks','Zoom'])expect(s).not.toContain(`>${w}<`);
    expect(d.querySelectorAll('foreignObject,button,input')).toHaveLength(0);
  });
  it('exportSvg is 666 x 391 px for a 152 px column, a 514 px data area and tracks of 24, 70, 150, 58 and 40 px',async()=>{
    W=514;const {b}=await mk({...five}),r=svgOf(b.exportSvg()).documentElement;
    expect(r.getAttribute('width')).toBe('666');expect(r.getAttribute('height')).toBe('391');expect(r.getAttribute('viewBox')).toBe('0 0 666 391');
    // 560 to 767 px: the column is 120 px.
    W=700;expect(svgOf(b.exportSvg()).documentElement.getAttribute('width')).toBe('820');W=900;expect(svgOf(b.exportSvg()).documentElement.getAttribute('width')).toBe('1052');
  });
  it('exportSvg of 1 region is byte for byte the 0.7.0 figure of the 5 tracks',async()=>{
    // The sha1 and length were made by this fixture on the v0.7.0 merge commit (b23c1e4), with no cytobands set; 29,274 characters and 2ab996ed... until 3d. The window of the Variants track holds bnd1 of variants.vcf, so the arc band shows and the marks move from 20 to 29 (the same figure with arcs 'off' is the 0.7.0 one).
    W=514;const {b}=await mk({...five}),tv=(b as unknown as {tracks:{name:string;loading:boolean;opening?:boolean;cells:{last?:unknown}[]}[]}).tracks;
    await until(()=>tv.length===5&&tv.every(t=>!t.loading&&!t.opening)&&['Genes','ATAC','Variants'].every(n=>tv.find(t=>t.name===n)!.cells[0].last));await frame();await frame();
    const s=b.exportSvg();expect(s).toContain('>-2.59 to 2.54</text>');expect(s).toHaveLength(29536);expect(createHash('sha1').update(s).digest('hex')).toBe('6abc9066a94cb95a6c67e54dbf14727e9d17b60c');
  });
  it('exportSvg escapes text',async()=>{
    W=514;const {b}=await mk({tracks:[{...genes,name:'A<b>&"x\''}]}),s=b.exportSvg(),d=svgOf(s);
    expect(d.querySelector('parsererror')).toBeNull();expect(s).not.toContain('<b>');expect([...d.querySelectorAll('text')].some(t=>t.textContent==='A<b>&"x\'')).toBe(true);
  });
  it('a track with a message draws its title line in muted text',async()=>{
    W=514;const {b}=await mk({tracks:[bam]});await until(()=>b.exportSvg().includes('Zoom in to see reads'));
    const d=svgOf(b.exportSvg()),t=[...d.querySelectorAll('text')].find(x=>x.textContent==='Zoom in to see reads')!;expect(t.getAttribute('fill')).toBe(LIGHT.muted);
  });
  it('exportPng gives image/png at the chosen ratio',async()=>{
    W=514;const {b}=await mk({...five}),sizes:number[][]=[];
    vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,cb){sizes.push([this.width,this.height]);cb(new Blob(['x'],{type:'image/png'}));});
    expect((await b.exportPng({ratio:1})).type).toBe('image/png');await b.exportPng({ratio:2});await b.exportPng();
    expect(sizes).toEqual([[666,391],[1332,782],[1332,782]]);
    await expect(b.exportPng({ratio:0})).rejects.toThrow(/ratio/);await expect(b.exportPng({ratio:40})).rejects.toThrow(/too large/);
  });
  describe('regions',()=>{
    const R=['chr1:1-1,000','chr1:2,500-3,500'],tvs=(b:GenomeBrowser)=>(b as unknown as {tracks:{loading:boolean;opening:boolean}[]}).tracks;
    const settled=async(b:GenomeBrowser)=>{await until(()=>tvs(b).every(t=>!t.loading&&!t.opening));await frame();await frame();};
    const two=async()=>{W=870;const m=await mk({tracks:[genes,bw],assembly:{...SEQ.assembly,cytobands:H+'cytoBand.txt'}});await settled(m.b);const one=svgOf(m.b.exportSvg()).documentElement;m.b.setLoci(R);await settled(m.b);return {...m,one};};
    it('at 2 regions the SVG is 20 px taller and holds one ruler group per column, each header locus and each track twice in clips of 431 px',async()=>{
      const {b,one}=await two(),d=svgOf(b.exportSvg()),r=d.documentElement,g=parts(d),rulers=g.filter(x=>x.getAttribute('data-part')==='ruler');
      expect(r.getAttribute('width')).toBe('1022');expect(+r.getAttribute('height')!).toBe(+one.getAttribute('height')!+20);
      expect(rulers).toHaveLength(2);expect(rulers.map(x=>x.querySelector(':scope > g')!.getAttribute('transform'))).toEqual(['translate(152 20)','translate(591 20)']);
      expect(rulers.map(x=>[...x.querySelectorAll('text')].map(t=>t.textContent).filter(t=>/^chr1:/.test(t!)))).toEqual([[R[0]],[R[1]]]);
      expect(g.slice(2).map(x=>x.getAttribute('data-part'))).toEqual(['Sequence','Genes','ATAC']);
      expect(g.at(-1)!.querySelectorAll('clipPath rect[width="431"]')).toHaveLength(2);
      expect(['translate(152 0)','translate(591 0)'].map(t=>g.at(-1)!.querySelectorAll(`g[transform="${t}"]`).length)).toEqual([1,1]);
      expect(rulers[0].querySelector(`[fill="${LIGHT.bandAcen}"]`)).not.toBeNull();expect(rulers[1].querySelector(`[fill="${LIGHT.bandAcen}"]`)).not.toBeNull();
    });
    it('at 1 region the figure is unchanged: 1 ruler group, no header locus and the 44 px head',async()=>{
      const {b,one}=await two();b.setLoci([R[0]]);await settled(b);const d=svgOf(b.exportSvg()),g=parts(d);
      expect(g[0].getAttribute('data-part')).toBe('ruler');expect(g.filter(x=>x.getAttribute('data-part')==='ruler')).toHaveLength(1);expect(d.documentElement.getAttribute('height')).toBe(one.getAttribute('height'));
      expect([...g[0].querySelectorAll('text')].map(t=>t.textContent)).toEqual(expect.arrayContaining(['chr1','40,000 bp']));
    });
    it('exportPng at 2 regions has the size of the SVG times the ratio',async()=>{
      const {b}=await two(),sizes:number[][]=[];
      vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(this:HTMLCanvasElement,cb){sizes.push([this.width,this.height]);cb(new Blob(['x'],{type:'image/png'}));});
      const r=svgOf(b.exportSvg()).documentElement,w=+r.getAttribute('width')!,h=+r.getAttribute('height')!;await b.exportPng({ratio:1});await b.exportPng({ratio:2});expect(sizes).toEqual([[w,h],[2*w,2*h]]);
    });
    it('the export panel shows the joined loci and the size of the 2-region figure',async()=>{
      const {b,root,btn}=await two();btn('Export').click();await panelLoaded();const d=root.querySelector<HTMLElement>('[role=dialog][aria-label="Export figure"]')!,r=svgOf(b.exportSvg()).documentElement;
      expect(d.textContent).toContain(R.join(' '));expect(d.textContent).toContain(`1,022 x ${r.getAttribute('height')} px`);
    });
  });
  it('feature labels do not overlap: two labels that would meet give one',()=>{
    const gf=(id:string,name:string,start:number,end:number):Feature=>({id,contig:'c',start,end,strand:1,type:'gene',name,attrs:{},parts:[[start,end]],children:[]});
    const win={contig:'c',start:0,end:1000,width:1000},data=(fs:Feature[]):FeatureData=>({type:'feature',start:0,end:1000,truncated:false,mode:'expanded',features:fs,rows:Int32Array.from(fs,()=>0)});
    const draw=(fs:Feature[])=>{const p=new SvgPainter(1000,100);drawTrack(p,data(fs),win,100,{},LIGHT);return {p,t:[...svgOf(p.toString()).querySelectorAll('text')]};};
    // B has A's body on its left and the page edge on its right, so only one of the two labels fits.
    const {t}=draw([gf('a','AAAAAAAAAA',900,935),gf('b','BBBBBBBBBB',940,990)]);
    expect(t).toHaveLength(1);expect(t[0].textContent).toBe('AAAAAAAAAA');
    // Two features 500 px apart each keep their label.
    expect(draw([gf('a','AAAAAA',100,200),gf('b','BBBBBB',600,700)]).t).toHaveLength(2);
    // Every pair of labels on one row sits 4 px or more apart.
    const names=['AAAAAAAAAA','BBBBBBBBBB','CCCCCCCCCC','DDDDDDDDDD','EEEEEEEEEE','FFFFFFFFFF'],fs=names.map((n,i)=>gf('f'+i,n,150+i*90,190+i*90));
    const {p,t:ts}=draw(fs),font='11px '+LIGHT.font,box=ts.map(x=>{const w=p.measure(x.textContent!,font),X=+x.getAttribute('x')!,r=x.getAttribute('text-anchor')==='end';return [r?X-w:X,r?X:X+w];}).sort((m,n)=>m[0]-n[0]);
    expect(box.length).toBeGreaterThan(1);for(let i=1;i<box.length;i++)expect(box[i][0]-box[i-1][1]).toBeGreaterThanOrEqual(4);
  });
});

describe('dialogs',()=>{
  const dialog=(root:HTMLElement,label:string)=>root.querySelector<HTMLElement>(`[role=dialog][aria-label="${label}"]`)!;
  const radios=(d:HTMLElement,g:string)=>[...d.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)];
  it('the export dialog is modal, with Format, Pixel ratio for PNG, File name and the size',async()=>{
    W=514;const {b,root,btn}=await mk({...five}),dl=saves();vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(cb=>cb(new Blob(['x'],{type:'image/png'})));
    btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure');expect(d.getAttribute('aria-modal')).toBe('true');expect(d.matches('[role=dialog][aria-modal=true]')).toBe(true);
    expect(radios(d,'Format').map(x=>x.textContent)).toEqual(['SVG','PNG']);expect(radios(d,'Pixel ratio')).toHaveLength(0);
    const name=d.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;expect(name.value).toBe('chr1_1-40000');expect(d.textContent).toContain('666 x 391 px');
    const svg=vi.spyOn(b,'exportSvg'),png=vi.spyOn(b,'exportPng');
    const go=()=>[...d.querySelectorAll('button')].find(x=>/^Export (SVG|PNG)$/.test(x.textContent!))!;
    expect(go().textContent).toBe('Export SVG');go().click();expect(svg).toHaveBeenCalledOnce();expect(dl.names).toEqual(['chr1_1-40000.svg']);expect(dl.blobs[0].type).toBe('image/svg+xml');expect(dialog(root,'Export figure')).toBeNull();
    btn('Export').click();await panelLoaded();const e=dialog(root,'Export figure');radios(e,'Format')[1].click();
    expect(radios(e,'Pixel ratio').map(x=>x.textContent)).toEqual(['1x','2x','3x']);expect(radios(e,'Pixel ratio').find(x=>x.getAttribute('aria-checked')==='true')!.textContent).toBe('2x');
    expect(e.textContent).toContain('1,332 x 782 px');radios(e,'Pixel ratio')[2].click();expect(e.textContent).toContain('1,998 x 1,173 px');radios(e,'Pixel ratio')[1].click();
    const nm=e.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;nm.value='my/fig:1';
    const g2=[...e.querySelectorAll('button')].find(x=>x.textContent==='Export PNG')!;g2.click();await until(()=>dl.names.length===2);
    expect(png).toHaveBeenCalledWith({ratio:2});expect(dl.names[1]).toBe('my_fig_1.png');
  });
  it('switching to SVG while a Pixel ratio radio has focus moves focus to the checked Format radio',async()=>{
    W=514;const {root,btn}=await mk({...five});btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure');radios(d,'Format')[1].click();
    radios(d,'Pixel ratio')[2].focus();expect(document.activeElement!.textContent).toBe('3x');radios(d,'Format')[0].click();
    expect(radios(d,'Pixel ratio')).toHaveLength(0);expect(document.activeElement!.textContent).toBe('SVG');expect(d.contains(document.activeElement)).toBe(true);
  });
  it('Export PNG is disabled while the PNG encodes, so a second click starts no second download',async()=>{
    W=514;const {b,root,btn}=await mk({...five}),dl=saves();btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure');radios(d,'Format')[1].click();
    let done!:(v:Blob)=>void;const png=vi.spyOn(b,'exportPng').mockReturnValue(new Promise<Blob>(r=>{done=r;}));
    const go=[...d.querySelectorAll('button')].find(x=>x.textContent==='Export PNG')!;go.click();go.click();
    expect(png).toHaveBeenCalledOnce();expect(go.disabled).toBe(true);done(new Blob(['x'],{type:'image/png'}));await until(()=>dl.names.length===1);expect(dl.names).toHaveLength(1);
  });
  it('the Copy link reset timer is cleared when the share panel closes',async()=>{
    W=514;const {b,root,btn}=await mk({...five,hash:true}),tv=(b as unknown as {tracks:{loading:boolean;opening?:boolean}[]}).tracks;Object.assign(navigator,{clipboard:{writeText:()=>Promise.resolve()}});
    // The 5 tracks load first and their state and hash timers (150 ms) run out, so the count below holds the copy timer alone.
    await until(()=>tv.length===5&&tv.every(t=>!t.loading&&!t.opening));await new Promise(r=>setTimeout(r,200));
    btn('Share').click();await panelLoaded();const p=dialog(root,'Share this view');vi.useFakeTimers();
    try{const n0=vi.getTimerCount();[...p.querySelectorAll('button')].find(x=>x.textContent==='Copy link')!.click();await vi.advanceTimersByTimeAsync(0);
      expect(vi.getTimerCount()).toBe(n0+1);const clr=vi.spyOn(globalThis,'clearTimeout');key(p,'Escape');expect(dialog(root,'Share this view')).toBeNull();expect(clr).toHaveBeenCalled();clr.mockRestore();}
    finally{vi.useRealTimers();}
  });
  it('Tab stays inside the export dialog',async()=>{
    W=514;const {root,btn}=await mk({...five});btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure');
    for(let i=0;i<12;i++){key(document.activeElement!,'Tab',{shiftKey:i%5===4});expect(d.contains(document.activeElement)).toBe(true);}
    key(d,'Escape');expect(dialog(root,'Export figure')).toBeNull();
  });
  it('a Format or Pixel ratio change keeps focus in the export dialog, a segmented control is one Tab stop, and Esc closes',async()=>{
    W=514;const {root,btn}=await mk({...five});btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure'),[svg,png]=radios(d,'Format');
    svg.focus();key(svg,'ArrowRight');expect(document.activeElement).toBe(png);expect(png.getAttribute('aria-checked')).toBe('true');expect(radios(d,'Pixel ratio')).toHaveLength(3);
    const r2=radios(d,'Pixel ratio')[1];r2.focus();key(r2,'ArrowRight');expect(document.activeElement).toBe(radios(d,'Pixel ratio')[2]);expect(d.textContent).toContain('1,998 x 1,173 px');
    // Close, Format, Pixel ratio, File name, Cancel and Export PNG: 6 stops, then round again.
    const start=document.activeElement,seen=new Set<Element>();for(let i=0;i<6;i++){key(document.activeElement!,'Tab');seen.add(document.activeElement!);}
    expect(document.activeElement).toBe(start);expect(seen.size).toBe(6);expect([...seen].filter(x=>x.getAttribute('role')==='radio').map(x=>x.textContent)).toEqual(['PNG','3x']);
    png.focus();key(png,'ArrowLeft');expect(document.activeElement).toBe(svg);expect(radios(d,'Pixel ratio')).toHaveLength(0);expect(d.textContent).toContain('666 x 391 px');
    key(document.activeElement!,'Escape');expect(dialog(root,'Export figure')).toBeNull();expect(document.activeElement).toBe(btn('Export'));
  });
  it('a PNG that is too large says so and stays open',async()=>{
    W=514;const {b,root,btn}=await mk({...five});btn('Export').click();await panelLoaded();const d=dialog(root,'Export figure');radios(d,'Format')[1].click();
    vi.spyOn(b,'exportPng').mockRejectedValue(new RangeError('A PNG of 99,999 x 99,999 px is too large. Use a lower pixel ratio, or SVG.'));
    [...d.querySelectorAll('button')].find(x=>x.textContent==='Export PNG')!.click();await until(()=>d.querySelector('[role=alert]')!.textContent);
    expect(d.querySelector('[role=alert]')!.textContent).toContain('too large');expect(dialog(root,'Export figure')).toBe(d);
  });
  it('the share panel shows the link, what is in it, and the decoded state with hidden tracks',async()=>{
    const {b,root,btn}=await mk({hash:true,tracks:[genes,bam]});const s0=b.getState().tracks;b.setState({...b.getState(),tracks:s0.map((t,i)=>i===2?{...t,visible:false}:t)});
    btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');expect(d.getAttribute('aria-modal')).toBeNull();
    const link=d.querySelector<HTMLInputElement>('input[aria-label="Link to this view"]')!;expect(link.readOnly).toBe(true);
    expect(link.value).toBe(location.href.replace(/#.*$/,'')+writeHash(b.getState(),location.hash));expect(readHash(link.value.slice(link.value.indexOf('#')))).toEqual(b.getState());
    const lists=[...d.querySelectorAll('ul')];expect([...lists[0].children].map(x=>x.textContent)).toEqual(['The locus','The ID of every track, shown or hidden, in order','Height and display options','Highlights','Read filters and tag values']);expect([...lists[1].children].map(x=>x.textContent)).toEqual(['Track URLs','File names','Sample columns of VCF files','Sample names, the sample filter, the sort and the row position']);
    expect(d.textContent).toContain('In the link');expect(d.textContent).toContain('Never in the link');
    const pre=d.querySelector<HTMLElement>('pre[tabindex="0"]')!;expect(pre.getAttribute('aria-label')).toBe('Decoded link');expect(pre.getAttribute('role')).toBe('group');
    const st=b.getState();expect(pre.textContent).toBe(stateText(st));expect(pre.textContent).toBe('{"v":1,"locus":'+JSON.stringify(st.locus)+',"tracks":[\n'+st.tracks.map(t=>' '+JSON.stringify(t)).join(',\n')+'],\n"highlights":[]}');
    expect(JSON.parse(pre.textContent!)).toEqual(st);expect(pre.textContent!.split('\n')).toHaveLength(st.tracks.length+2);expect(JSON.parse(pre.textContent!).tracks.some((t:{visible:boolean})=>!t.visible)).toBe(true);
  });
  it('the share link holds the mate locus token and the Never list stays',async()=>{
    const {b,root,btn}=await mk({hash:true,tracks:splitTracks(),assembly:{},locus:SPLIT_WIN.locus});b.setLoci([SPLIT_WIN.locus,'chrB:5001-6000']);
    btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');
    const link=d.querySelector<HTMLInputElement>('input[aria-label="Link to this view"]')!;
    expect(readHash(link.value.slice(link.value.indexOf('#')))!.locus.split(' ')).toHaveLength(2);expect(readHash(link.value.slice(link.value.indexOf('#')))!.locus).toContain('chrB:5,001-6,000');expect(d.querySelector('pre')!.textContent).toContain('chrB:5,001-6,000');
    const lists=[...d.querySelectorAll('ul')];
    expect([...lists[1].children].map(x=>x.textContent)).toEqual(['Track URLs','File names','Sample columns of VCF files','Sample names, the sample filter, the sort and the row position']);
    expect([...lists[0].children].map(x=>x.textContent)).toEqual(['The locus','The ID of every track, shown or hidden, in order','Height and display options','Highlights','Read filters and tag values']);
    for(const n of [...SPLIT.sentinels,...SPLIT_IDS,'split/'])expect(d.textContent,n).not.toContain(n);
  });
  it('Copy link writes the link to the clipboard and reads Copied for 2 s',async()=>{
    const {root,btn}=await mk({hash:true,tracks:[genes]}),writeText=vi.fn(async()=>{});vi.stubGlobal('navigator',{...navigator,clipboard:{writeText}});
    btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');vi.useFakeTimers({toFake:['setTimeout']});
    const copy=[...d.querySelectorAll('button')].find(x=>x.textContent==='Copy link')!;copy.click();await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(d.querySelector<HTMLInputElement>('input[aria-label="Link to this view"]')!.value);
    expect(copy.textContent).toBe('Copied');expect(d.querySelector('[role=status]')!.textContent).toBe('The link is on the clipboard.');
    await vi.advanceTimersByTimeAsync(2000);expect(copy.textContent).toBe('Copy link');expect(d.querySelector('[role=status]')!.textContent).toBe('');
  });
  it('Copy link without a clipboard selects the link and says how to copy',async()=>{
    const {root,btn}=await mk({hash:true,tracks:[genes]});vi.stubGlobal('navigator',{...navigator,clipboard:undefined});
    btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');[...d.querySelectorAll('button')].find(x=>x.textContent==='Copy link')!.click();
    expect(d.querySelector('[role=status]')!.textContent).toBe('Press Ctrl+C or Cmd+C to copy.');
  });
  it('without hash:true the share panel hides the link and says the page does not show the view in its address',async()=>{
    for(const hash of [false,undefined]){
      const {root,btn}=await mk({hash,tracks:[genes]});btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');
      expect(d.querySelector('input')).toBeNull();expect([...d.querySelectorAll('button')].some(x=>x.textContent==='Copy link')).toBe(false);expect(d.querySelector('pre')).toBeNull();
      expect(d.textContent).toContain('This page does not put the view in its address.');expect([...d.querySelectorAll('button')].some(x=>x.textContent==='Save session.json')).toBe(true);
    }
  });
  it('Save session.json downloads exportSession() beside a contains URLs chip',async()=>{
    const {b,root,btn}=await mk({tracks:[genes]}),dl=saves(),spy=vi.spyOn(b,'exportSession');
    btn('Share').click();await panelLoaded();const d=dialog(root,'Share this view');expect(d.querySelector('.ak-chip[data-tone=warn]')!.textContent).toBe('contains URLs');
    [...d.querySelectorAll('button')].find(x=>x.textContent==='Save session.json')!.click();
    expect(spy).toHaveBeenCalled();expect(dl.names).toEqual(['session.json']);expect(dl.blobs[0].type).toBe('application/json');expect(JSON.parse(await dl.blobs[0].text())).toEqual(b.exportSession());
  });
  it('the share panel closes on Esc and returns focus to Share',async()=>{
    const {root,btn}=await mk({tracks:[genes]});btn('Share').click();await panelLoaded();key(dialog(root,'Share this view'),'Escape');
    expect(dialog(root,'Share this view')).toBeNull();expect(document.activeElement).toBe(btn('Share'));
  });
  it('the shortcuts sheet lists 19 rows in 3 groups and closes on Esc',async()=>{
    const {root,btn}=await mk({tracks:[genes]});btn('Keyboard shortcuts').click();await panelLoaded();const d=dialog(root,'Keyboard shortcuts');
    expect(d.getAttribute('aria-modal')).toBe('true');expect([...d.querySelectorAll('[role=heading][aria-level="3"]')].map(x=>x.textContent)).toEqual(['Move','Tracks','Panels']);expect(d.querySelectorAll('li')).toHaveLength(19);expect([...d.querySelectorAll('li')].map(x=>x.textContent)).toEqual(expect.arrayContaining(['Highlight the selected item, or the viewh','Highlight a regionShiftdrag on the ruler','Group reads at the nearest shared changeg']));
    expect([...d.querySelectorAll('[role=heading][aria-level="3"]')][1].parentElement!.textContent).toContain('Group reads at the nearest shared changeg');
    key(d,'Escape');expect(dialog(root,'Keyboard shortcuts')).toBeNull();
  });
  it('Export and Share open from the More menu under 560 px',async()=>{
    W=400;const {root,btn,$$}=await mk({tracks:[genes]});btn('More: export, share, highlights, theme, shortcuts').click();await panelLoaded();
    $$('[role=menuitem]').find(x=>x.textContent==='Export')!.click();await panelLoaded();expect(dialog(root,'Export figure')).not.toBeNull();expect(dialog(root,'Export figure').textContent).toContain('552 x');
  });
});

/** `cleanState` as 0.7.0 ships it (`src/browser/session.ts` at the `v0.7.0` tag), pinned here so a 2b state is read the way an older build reads it. Every bound and predicate is a literal of that tag, so a later widening of the live ones cannot move this copy. */
function clean070(x:any):BrowserState|undefined{
  const READ_H070=[10,4,1],HL_MAX070=100,H_MIN070=24,H_MAX070=1000;
  // The 0.7.0 rule of `parseTagFilter`: a letter and a letter or digit, a colon, then values split at commas, each trimmed and not empty.
  const tagFilter070=(v:string)=>/^[A-Za-z][A-Za-z0-9]:/.test(v)&&!v.slice(3).split(',').map(x=>x.trim()).some(x=>!x);
  const okGroup=(v:unknown):v is number=>Number.isInteger(v)&&(v as number)>0,okInsert=(v:unknown):v is number=>Number.isInteger(v)&&(v as number)>=0,okTag=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9]$/.test(v);
  const okFilter=(v:unknown):v is string=>typeof v==='string'&&v.length<=200&&tagFilter070(v),okColor=(c:unknown):c is string=>typeof c==='string'&&c.length<=64&&/^[\w#(),.%\s-]+$/.test(c)&&!/url\s*\(/i.test(c);
  const ENUM:Record<string,readonly string[]>={mode:['expanded','collapsed','density'],summary:['mean','max','min'],style:['bars','line','points'],colorBy:['strand','firstOfPair','mapq','pairs','tag'],junctions:['on','off'],groupBy:['tag'],sortBy:['base','strand','mapq'],groupKind:['ins','del']},FRAMES=[0,3,6],BOOL=['hideSecondary','hideSupplementary','softClips','quality','pairs'],NUM=['min','max','minMapq','visibilityWindow'];
  const obj=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
  if(!obj(x)||x.v!==1||typeof x.locus!=='string'||x.locus.length>500||!Array.isArray(x.tracks)||x.tracks.length>1000)return undefined;
  const tracks:BrowserState['tracks']=[];
  for(const t of x.tracks){
    if(!obj(t)||typeof t.id!=='string'||!t.id||t.id.length>200||typeof t.visible!=='boolean'||typeof t.height!=='number'||!Number.isFinite(t.height))return undefined;
    const o:BrowserState['tracks'][number]={id:t.id,visible:t.visible,height:Math.max(H_MIN070,Math.min(H_MAX070,Math.round(t.height)))};
    for(const k in ENUM)if(typeof t[k]==='string'&&ENUM[k].includes(t[k] as string))o[k]=t[k];
    for(const k of BOOL)if(typeof t[k]==='boolean')o[k]=t[k];
    for(const k of NUM)if(typeof t[k]==='number'&&Number.isFinite(t[k]))o[k]=t[k];
    if(typeof t.readHeight==='number'&&READ_H070.includes(t.readHeight))o.readHeight=t.readHeight;
    if(typeof t.frames==='number'&&FRAMES.includes(t.frames))o.frames=t.frames;
    for(const k of ['insertMin','insertMax'])if(okInsert(t[k]))o[k]=t[k];
    if((o.insertMin as number)>(o.insertMax as number)){delete o.insertMin;delete o.insertMax;}
    if(okGroup(t.group))o.group=t.group;else delete o.groupKind;
    for(const k of ['colorTag','groupTag'])if(okTag(t[k]))o[k]=t[k];
    if(okFilter(t.filterTag))o.filterTag=t.filterTag;
    if(o.groupBy==='tag'){delete o.group;delete o.groupKind;delete o.sortBy;}else delete o.groupTag;
    if(okColor(t.color))o.color=t.color;
    tracks.push(o);
  }
  const hl:NonNullable<BrowserState['highlights']>=[];
  if(Array.isArray(x.highlights))for(const q of x.highlights){
    if(hl.length>=HL_MAX070)break;
    if(obj(q)&&typeof q.locus==='string'&&q.locus&&q.locus.length<=500)hl.push({locus:q.locus,...(okColor(q.color)?{color:q.color}:{})});
  }
  return {v:1,locus:x.locus,tracks,...(Array.isArray(x.highlights)?{highlights:hl}:{})};
}
describe('3e state: genotypes and sampleHeight',()=>{
  it('cleans genotypes and sampleHeight, and nothing of the rows',()=>{
    expect(STATE_KEYS).toContain('genotypes');expect(STATE_KEYS).toContain('sampleHeight');
    for(const k of ['gtFilter','gtSort','gtRow','gtCursor','gtOrder','samples'])expect(STATE_KEYS).not.toContain(k);
    const one=(o:object)=>cleanState({v:1,locus:'chr1:1-5',tracks:[{id:'v',visible:true,height:150,...o}]})!.tracks[0];
    expect(one({genotypes:true,sampleHeight:4,gtFilter:'ZZ_FILTER'})).toEqual({id:'v',visible:true,height:150,genotypes:true,sampleHeight:4});
    expect(one({genotypes:'x',sampleHeight:3})).toEqual({id:'v',visible:true,height:150});
    expect(one({sampleHeight:'auto'}).sampleHeight).toBe('auto');
  });
  it('saves and links a genotype track without its sample names, filter or sort',async()=>{
    files={...files,'gt/gt.vcf.gz':'gt/gt.vcf.gz','gt/gt.vcf.gz.tbi':'gt/gt.vcf.gz.tbi'};
    const {b}=await mk({assembly:undefined,tracks:[{url:H+'gt/gt.vcf.gz',name:'Cohort',genotypes:true,sampleHeight:4}],locus:'chr1:1-12000',hash:true}),t=(b as unknown as {tracks:{id:string;cells:{drawn?:{gtv?:object}}[]}[]}).tracks[0];
    await until(()=>t.cells[0].drawn?.gtv);b.genotypeView(t.id,{sort:'name',filter:'ZZ_FILTER'});b.genotypeView(t.id,{sort:'call',filter:'ZZ_SENTINEL'});await new Promise(r=>setTimeout(r,250));
    const st=b.getState(),ses=b.exportSession();
    expect(st.tracks[0]).toMatchObject({genotypes:true,sampleHeight:4});expect(Object.keys(st.tracks[0]).sort()).toEqual(['genotypes','height','id','sampleHeight','visible']);
    for(const txt of [JSON.stringify(st),JSON.stringify(ses),stateText(st),decodeURIComponent(location.hash),writeHash(st,'')])expect(txt).not.toMatch(/ZZ_|SENTINEL|gtFilter|gtSort|gtRow|gtCursor/);
    expect(ses.tracks![0]).toMatchObject({genotypes:true,sampleHeight:4});
  });
});
describe('2b state: locus cap and groupContig',()=>{
  const tr=(o:object)=>({id:'a',visible:true,height:150,...o}),one=(o:object)=>cleanState({v:1,locus:'chr1:1-5',tracks:[tr(o)]})!.tracks[0];
  it('cleanState accepts a locus of 2,400 characters and rejects 2,401',()=>{
    expect(MAXTEXT).toBe(2400);
    for(const n of [501,2400])expect(cleanState({v:1,locus:'a'.repeat(n),tracks:[]})).toEqual({v:1,locus:'a'.repeat(n),tracks:[]});
    expect(cleanState({v:1,locus:'a'.repeat(2401),tracks:[]})).toBeUndefined();
    // A highlight locus keeps its 500 cap.
    expect(cleanState({v:1,locus:'chr1',tracks:[],highlights:[{locus:'a'.repeat(501)},{locus:'a'.repeat(500)}]})!.highlights).toEqual([{locus:'a'.repeat(500)}]);
  });
  it('groupContig stays as a string of 1 to 200 characters beside a kept group, and drops otherwise',()=>{
    expect(STATE_KEYS).toContain('groupContig');
    expect(one({group:5,groupContig:'chr2'})).toEqual(tr({group:5,groupContig:'chr2'}));
    expect(one({group:5,groupKind:'ins',groupContig:'c'.repeat(200)})).toEqual(tr({group:5,groupKind:'ins',groupContig:'c'.repeat(200)}));
    for(const g of ['','c'.repeat(201),5,null,['chr2'],{}])expect(one({group:5,groupContig:g})).toEqual(tr({group:5}));
    // Without a kept group: no group, a group that is no position, and a tag grouping, which takes the place of group.
    expect(one({groupContig:'chr2'})).toEqual(tr({}));expect(one({group:0,groupContig:'chr2'})).toEqual(tr({}));
    expect(one({groupBy:'tag',groupTag:'HP',group:5,groupContig:'chr2'})).toEqual(tr({groupBy:'tag',groupTag:'HP'}));
    const s:BrowserState={v:1,locus:'chr1:1-5 chr2:1-9',tracks:[tr({group:5,groupContig:'chr2'})]};expect(readHash(writeHash(s,''))).toEqual(s);expect(JSON.parse(stateText(s))).toEqual(s);
  });
  it('STATE_KEYS holds mateLinks after quality and slice(-3) stays arcs, genotypes, sampleHeight',()=>{
    expect(STATE_KEYS).toHaveLength(35);expect(STATE_KEYS.indexOf('mateLinks')).toBe(STATE_KEYS.indexOf('quality')+1);expect(STATE_KEYS.slice(-3)).toEqual(['arcs','genotypes','sampleHeight']);
  });
  it('cleanState drops a non-boolean mateLinks; mateLinks:false round trips through the hash and stateText',()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    expect(t({mateLinks:false}).mateLinks).toBe(false);expect('mateLinks' in t({mateLinks:'no'})).toBe(false);
    const s:BrowserState={v:1,locus:'chr1:1-5 chr2:1-9',tracks:[tr({mateLinks:false})]};
    expect(readHash(writeHash(s,''))).toEqual(s);expect(stateText(s)).toContain('"mateLinks":false');
  });
  it('every 0.7.0 state deep-equals its cleanState output, with no new key',async()=>{
    const {b}=await mk({tracks:[genes,{...bam,group:120,groupKind:'del',colorBy:'pairs',insertMin:100,insertMax:900,readHeight:4,pairs:true,softClips:true,minMapq:20,filterTag:'HP:1,2'},{...bam,id:'t',groupBy:'tag',groupTag:'HP',colorBy:'tag',colorTag:'RG',junctions:'on'},{...bw,summary:'max',style:'line',min:0,max:9,color:'#c33'},vcf],locus:'chr1:101-600',highlights:['chr1:100-200',{locus:'chr1:300-400',color:'#c33'}]}),s=b.getState();
    const {highlights:_h,...bare}=s,states=[s,bare,{v:1,locus:'a'.repeat(500),tracks:[]},{v:1,locus:'chr1',tracks:[tr({mode:'collapsed',frames:3,sortBy:'base',visibilityWindow:5000,hideSecondary:true,hideSupplementary:false,quality:true})],highlights:[]}];
    for(const x of states){
      const c=cleanState(JSON.parse(JSON.stringify(x)));expect(c).toEqual(x);expect(c).toEqual(clean070(JSON.parse(JSON.stringify(x))));
      expect(JSON.stringify(c)).not.toContain('groupContig');
    }
    expect(s.tracks[2]).toMatchObject({group:120,groupKind:'del'});
  });
  it('a 0.7.0 build reads a 2b link: it keeps the tracks and highlights, and start-up falls to config.locus',async()=>{
    const a=await Assembly.load(undefined,[{contigs:async()=>[{name:'chr1',length:10000},{name:'chr2',length:5000}]}]);
    const tracks=[tr({group:5,groupKind:'ins',groupContig:'chr2',minMapq:20}),{id:'b',visible:false,height:40}],highlights=[{locus:'chr1:100-200'},{locus:'chr2:1-50',color:'#c33'}];
    const link={v:1,locus:'chr1:1-1,000 chr2:1-500 chr1:5,001-6,000',tracks,highlights},boot=clean070(JSON.parse(JSON.stringify(link)))!;
    // 0.7.0 drops `groupContig` as an unknown key and keeps the rest.
    expect(boot).toEqual({v:1,locus:link.locus,tracks:[tr({group:5,groupKind:'ins',minMapq:20}),tracks[1]],highlights});
    // The start-up locus path of 0.7.0 (`browser.ts`): the link, then `config.state`, then `config.locus`.
    const config:BrowserConfig={locus:'chr2:101-200'},at=(t?:string)=>t?parseLocus(t,a):undefined,placed=at(boot.locus)??at(config.state?.locus)??at(config.locus);
    expect(at(boot.locus)).toBeUndefined();expect(placed).toEqual({contig:'chr2',start:101,end:200});
    // The 2b build keeps the key of the same link.
    expect(cleanState(link)!.tracks[0]).toEqual(tracks[0]);
    // Every value the 2b build accepts is one the pinned 0.7.0 reads the same way, so a later widening of a list or bound shows here.
    const live=[...Object.entries(ALLOWED).filter(([k])=>k!=='layout'&&k!=='scale'&&k!=='arcs').flatMap(([k,vs])=>vs.filter(v=>k!=='modCode'&&v!=='modifications').map(v=>tr({id:`${k}-${v}`,[k]:v,...k==='groupKind'?{group:5}:{}}))),...READ_H.map(n=>tr({id:`rh${n}`,readHeight:n})),...[HEIGHT_MIN-1,HEIGHT_MAX+1].map(h=>tr({id:`h${h}`,height:h}))];
    // 0.7.0 knows neither 'modifications' nor modCode, so it drops all 3 keys of a 3b link (P22).
    expect(clean070(JSON.parse(JSON.stringify({v:1,locus:'chr1:1-5',tracks:[tr({colorBy:'modifications',modThreshold:0.7,modCode:'m'})]})))!.tracks[0]).toEqual(tr({}));
    const wide={v:1,locus:'chr1:1-5',tracks:live,highlights:Array.from({length:HL_MAX+1},(_,i)=>({locus:`chr1:${i+1}-${i+2}`}))};
    expect(cleanState(JSON.parse(JSON.stringify(wide)))).toEqual(clean070(JSON.parse(JSON.stringify(wide))));
    // 0.7.0 opens a 3c link with the default layout and scale.
    expect(clean070({v:1,locus:'chr1:1-5',tracks:[tr({id:'ms',layout:'heatmap',scale:'each'})]})!.tracks[0]).toEqual({id:'ms',visible:true,height:tr({id:'ms'}).height});expect(clean070(wide)!.highlights).toHaveLength(100);
    // 0.7.0 opens a 3d link with the default arcs.
    expect(clean070({v:1,locus:'chr1:1-5',tracks:[tr({id:'av',arcs:'on'})]})!.tracks[0]).toEqual({id:'av',visible:true,height:tr({id:'av'}).height});
    // A link of 8 regions is past the 500 characters 0.7.0 reads, so that build opens with its own config.
    const long={...link,locus:Array.from({length:8},(_,i)=>`chr1:${i+1},000,001-${i+1},100,000`.padEnd(70,' ')).join(' ').trim()};
    expect(long.locus.length).toBeGreaterThan(500);expect(clean070(long)).toBeUndefined();expect(cleanState(long)!.tracks).toHaveLength(2);
  });
  it('a track drops a groupContig that is no contig name, and one beside no group',async()=>{
    const {b}=await mk({tracks:[{...bam,group:120,groupContig:5 as never},{...bam,id:'t',groupContig:'chr1'},{...bam,id:'u',group:0,groupContig:'chr1'},{...bam,id:'w',groupBy:'tag',groupTag:'HP',group:120,groupContig:'chr1'},{...bam,id:'x',group:120,groupKind:'del',groupContig:'chr1'}],locus:'chr1:101-600'});
    const o=(b as unknown as {tracks:{type:string;options:Record<string,unknown>}[]}).tracks.filter(t=>t.type==='alignment').map(t=>t.options);
    expect(o[0].group).toBe(120);for(const i of [0,1,2,3])expect('groupContig' in o[i],String(i)).toBe(false);
    expect(o[4]).toMatchObject({group:120,groupKind:'del',groupContig:'chr1'});
  });
  it('with 1 region getState leaves groupContig out, and the end of the grouping clears it',async()=>{
    const {b}=await mk({tracks:[{...bam,group:120,groupKind:'del',groupContig:'chr1'},{...bam,id:'t',group:130,groupContig:'chr1'},{...bam,id:'u',group:140,groupContig:'chr1'},{...bam,id:'w',group:150,groupContig:'chr1'}],locus:'chr1:101-600'});
    const I=b as unknown as {tracks:{type:string;options:Record<string,unknown>}[];ungroup(t:unknown):void;setOptions(t:unknown,p:object):void},T=I.tracks.filter(t=>t.type==='alignment'),o=T.map(t=>t.options);
    expect(o[0].groupContig).toBe('chr1');
    const s=b.getState();expect(s.tracks.find(t=>t.group===120)).toMatchObject({group:120,groupKind:'del'});expect(JSON.stringify(s)).not.toContain('groupContig');expect(JSON.stringify(b.exportSession().state)).not.toContain('groupContig');
    // Each way a grouping ends: cleared, replaced by a tag grouping or by a sort, and a move to another contig.
    I.ungroup(T[0]);expect('group' in o[0]||'groupKind' in o[0]||'groupContig' in o[0]).toBe(false);
    I.setOptions(T[1],{groupBy:'tag',groupTag:'HP'});expect('group' in o[1]||'groupContig' in o[1]).toBe(false);
    I.setOptions(T[2],{sortBy:'base'});expect('group' in o[2]||'groupContig' in o[2]).toBe(false);
    expect(o[3].groupContig).toBe('chr1');b.setLocus('chr2:1-500');expect('group' in o[3]||'groupContig' in o[3]).toBe(false);
  });
  it('checkConfig reports a groupContig that is no contig name, with an example',()=>{
    const [e,...rest]=checkConfig({tracks:[{url:H+'reads.bam',group:5,groupContig:5 as never}]});
    expect(rest).toEqual([]);expect(e).toMatchObject({code:'format',trackId:'config'});expect(e.message).toBe('tracks[0].groupContig: 5 is not a contig name of 1 to 200 characters');
    expect(e.fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', group: 3001, groupContig: 'chr17' }]");
    for(const g of ['','c'.repeat(201)])expect(checkConfig({tracks:[{url:H+'reads.bam',group:5,groupContig:g}]})).toHaveLength(1);
    expect(checkConfig({tracks:[{url:H+'reads.bam',group:5,groupContig:'chr17'},{url:H+'reads.bam',group:5}]})).toEqual([]);
  });
  it('arcs on and off round trip through the hash, and the key is written only when set',()=>{
    for(const a of ['on','off'] as const){const s:BrowserState={v:1,locus:'chr1:1-5',tracks:[tr({arcs:a})]};expect(readHash(writeHash(s,''))).toEqual(s);expect(JSON.parse(stateText(s))).toEqual(s);expect(one({arcs:a})).toEqual(tr({arcs:a}));}
    expect(one({arcs:'auto'})).toEqual(tr({}));expect(JSON.stringify(readHash(writeHash({v:1,locus:'chr1:1-5',tracks:[tr({})]},'')))).not.toContain('arcs');expect(STATE_KEYS.slice(-3)).toEqual(['arcs','genotypes','sampleHeight']);
  });
});

describe('session recovery',()=>{
  it('saves the active reference instead of a removed one, even with the same id',async()=>{
    const {b}=await mk({assembly:{sequence:{url:H+'ref.2bit',id:'ref'}}});
    b.removeTrack('ref');
    expect(b.exportSession().assembly?.sequence).toBeUndefined();
    await b.addTrack({url:H+'ref.2bit?new',id:'ref'});
    const s=b.exportSession();
    expect(s.assembly?.sequence).toMatchObject({url:H+'ref.2bit?new',id:'ref'});
    expect(s.tracks).toEqual([]);
    expect((await mk(JSON.parse(JSON.stringify(s)))).b.exportSession().assembly?.sequence).toEqual(s.assembly?.sequence);
  });
  it('reopens a local-only session and retains unresolved files when saved again',async()=>{
    const a=await mk({assembly:{sequence:new File([raw('ref.2bit')],'local.2bit')},tracks:[{file:new File([raw('bed3.bed')],'a.bed')}],locus:'chr1:30-80'});
    const s=JSON.parse(JSON.stringify(a.b.exportSession()));
    vi.stubGlobal('fetch',vi.fn());
    const d=await mk(s);
    expect(d.b.getLocus()).toEqual(a.b.getLocus());
    const again=d.b.exportSession();
    expect(again.assembly?.sequence).toMatchObject({local:'local.2bit'});
    expect(again.tracks).toMatchObject([{local:'a.bed'}]);
    d.btn('Tracks').click();await panelLoaded();await frame();
    expect(d.root.textContent).toContain('local.2bit');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('reports the original file failure if no track can provide lengths',async()=>{
    await expect(mk({assembly:{},tracks:[{file:new File([raw('reads.bam')],'a.bam')}]})).rejects.toMatchObject({code:'no-index'});
    await expect(mk({assembly:{},tracks:[H+'missing.bam']})).rejects.toMatchObject({code:'http'});
    expect((await mk({assembly:{},tracks:[H+'missing.bam',bw]})).b.getLocus().contig).toBeTruthy();
  });
});
