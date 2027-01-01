// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {mkdtempSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser,type Locus} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import {drawTrack} from '../src/browser/painter';
import {DetailPanel} from '../src/browser/detail';
import {writeNames,type NameRec} from '../src/browser-cli/names-write';
import {tokens} from '../src/browser/locus';
import type {Cell,Pane} from '../src/browser/pane';
import type {TrackConfig} from '../src/browser/types';
vi.mock('../src/browser/painter',async orig=>{const m=await orig<typeof import('../src/browser/painter')>();return {...m,drawTrack:vi.fn(m.drawTrack)};});
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',H='https://h.test/',te=new TextEncoder();
let made:{b:GenomeBrowser;el:HTMLElement}[]=[],W=870,files:Record<string,Uint8Array>={};
beforeEach(()=>{
  W=870;files={};
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const k=String(url).replace(H,'').replace(/\?.*$/,'');let b:Uint8Array;
    try{b=files[k]??new Uint8Array(readFileSync(dir+k));}catch{return new Response('',{status:404});}
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}}) as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:4000,interval:5});
const settle=()=>new Promise(r=>setTimeout(r,220));
interface TV{id:string;name:string;cells:Cell[];loading:boolean;options:TrackConfig;el:HTMLElement}
interface In{panes:Pane[];active:number;tracks:TV[];sel?:unknown;showDetail(tv:TV,f:unknown,focus:boolean,p:Pane):Promise<[{hk:{zoom():void;jump(c:string,p:number):void;group(p:number):void}},number]|undefined>;groupAt(tv:TV,pos:number,kind:string,toggle:boolean,p:Pane):void}
const genes={url:H+'genes.gff3.gz',name:'Genes'},rd={url:H+'reads/reads.bam',name:'Reads'},SIZES={assembly:{chromSizes:H+'chrom.sizes'}},SEQ={assembly:{...SIZES.assembly,sequence:H+'ref.fa'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SIZES,...config});made.push({b,el});
  const x=b as unknown as In,root=el.querySelector<HTMLElement>('.ak-browser')!,$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const tv=(n:string)=>x.tracks.find(t=>t.name===n)!,field=root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
  return {b,x,root,$$,tv,field,sr:()=>root.querySelector('.ak-sr')!.textContent,note:()=>document.getElementById(field.getAttribute('aria-describedby')!)!.textContent,landed:(n:string)=>until(()=>tv(n).cells.every(c=>c.held)&&!tv(n).loading)};
}
const type=(i:HTMLInputElement,t:string)=>{i.focus();i.value=t;i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));};
const key=(el:Element,k:string)=>{el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));};
const holdFetch=()=>{const real=BrowserWorker.prototype.fetch,held:{job:Parameters<typeof real>[0];go:()=>void}[]=[];vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p,k){return new Promise((ok,no)=>{held.push({job:j,go:()=>real.call(this,j,p,k).then(ok,no)});});});return held;};
const names=(recs:NameRec[])=>{const n=writeNames(recs);files['names.tsv.bgz']=n.data;files['names.tsv.bgz.idx']=te.encode(n.idx);};
const rec=(name:string,contig:string,start:number,end:number,type='gene'):NameRec=>({name,contig,start,end,type,file:'genes.gff3.gz'});
const R1='chr1:2,901-3,100',R2='chr2:2,901-3,100',NM=H+'names.tsv.bgz';
const groupG=(t:HTMLElement)=>{t.focus();t.dispatchEvent(new KeyboardEvent('keydown',{key:'g',bubbles:true,cancelable:true}));};
const readsTrack=(m:{$$:(s:string)=>HTMLElement[]})=>m.$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith('Reads track'))!;

describe('final review fixes: region state',()=>{
  it('core-1: setState of the state after an allele grouping fetches nothing at 1 region',async()=>{
    const m=await mk({...SEQ,tracks:[rd],locus:R1});await m.landed('Reads');groupG(readsTrack(m));
    await until(()=>m.tv('Reads').cells[0].held?.grouped&&!m.tv('Reads').loading);
    const f=vi.spyOn(BrowserWorker.prototype,'fetch');m.b.setState(m.b.getState());await frame();await frame();expect(f).not.toHaveBeenCalled();
  });
  it('core-4: opening a hidden-track name at 1 region shows the track before the view moves',async()=>{
    names([rec('GENEZ','chr2',1000,2000)]);
    const m=await mk({names:NM,tracks:[{...genes,id:'g',visible:false}],locus:'chr1:1-1,000'}),ev:string[]=[];
    m.b.on('state',s=>ev.push('state '+s.locus));m.b.on('locus',()=>ev.push('locus'));m.b.on('loci',()=>ev.push('loci'));
    expect(await m.b.goTo('GENEZ')).toEqual({contig:'chr2',start:1000,end:2000});await settle();
    expect(ev).toEqual(['state chr1:1-1,000','locus','loci','state chr2:1,000-2,000']);
  });
  it('api-8: goTo moves a plain locus before it returns, and a later setLocus wins',async()=>{
    const {b}=await mk();void b.goTo('chr1:1-100');expect(b.getLocus()).toEqual({contig:'chr1',start:1,end:100});
    void b.goTo('chr1:1-100');b.setLocus('chr2:1-50');await frame();await frame();expect(b.getLocus()).toEqual({contig:'chr2',start:1,end:50});
  });
  it('input-1: the field takes the locus of region 1 alone and keeps 1 region, setLocus keeps 3',async()=>{
    const {b,x,field}=await mk();b.setLoci(['chr1:1-95','chr2:1-500','chr1:1-100']);
    b.setLocus('chr1:1-95');expect(x.panes).toHaveLength(3);
    type(field,'chr1:1-95');expect(b.getLoci()).toEqual([{contig:'chr1',start:1,end:95}]);
  });
  it('input-3: a typeahead pick at 2 regions opens the hit alone, as Enter does',async()=>{
    files['chrom.sizes']=te.encode('chr1\t40000\nchr2\t12000\nchrY\t40000\n');names([rec('YONLY','chrY',3000,3500)]);
    const m=await mk({names:NM,tracks:[{...genes,id:'g',visible:false}]});m.b.setLoci(['chr1:1-800','chr2:1-500']);
    m.field.focus();m.field.value='yon';m.field.dispatchEvent(new Event('input',{bubbles:true}));
    await until(()=>m.$$('[role=option]').length);m.$$('[role=option]')[0].click();
    await until(()=>m.b.getLoci().length===1);expect(m.b.getLoci()).toEqual([{contig:'chrY',start:3000,end:3500}]);
  });
  it('core-5: a region takes the name of the hit it moved to, keeps names on an echo and loses them on another contig',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000'}),{b,x}=m;await m.landed('Genes');
    const head=(i:number)=>x.panes[i].head!.children[0].children[0].textContent;
    b.setLoci(['gene1_0','chr2:1-500']);expect(head(0)).toBe('gene1_0');
    await b.goToHit({name:'HIT',type:'gene',contig:'chr2',start:100,end:400});expect(head(0)).toBe('HIT');
    b.setLoci(['gene1_0','chr2:1-500']);b.setLocus(b.getLoci().map(l=>`${l.contig}:${l.start}-${l.end}`).join(' '));expect(head(0)).toBe('gene1_0');
    b.setLocus('chr1:1-100');await b.goToHit({name:'H1',type:'gene',contig:'chr1',start:10,end:50});b.setLocus('chr2:1-500');b.setLocus('chr2:1-500 chr1:1-100');expect(head(0)).toBe('chr2:1-500');
  });
  it('core-2: the detail panel hooks act on the region of the detail',async()=>{
    const m=await mk({...SEQ,tracks:[rd],locus:R1}),{b,x}=m;await m.landed('Reads');b.setLoci([R1,R2]);await m.landed('Reads');
    const tv=m.tv('Reads'),f={name:'v',what:'variant',kind:'snv',contig:'chr1',file:'f',start:3000,end:3001,canonical:(n:string)=>n};
    const [d]=(await x.showDetail(tv,f,false,x.panes[0]))!;key(m.root,'.');expect(x.active).toBe(1);
    const hk=d.hk,l1=b.getLoci()[1];hk.group(3001);expect(tv.options.groupContig).toBe('chr1');
    hk.zoom();expect(b.getLoci()[1]).toEqual(l1);expect(b.getLoci()[0]).toEqual({contig:'chr1',start:2991,end:3011});
    hk.jump('chr1',500);expect(b.getLoci()[1]).toEqual(l1);expect(b.getLoci()[0].start).toBeLessThan(500);expect(b.getLoci()[0].end).toBeGreaterThan(499);
  });
  it('core-3: a wheel over column 2 makes it active, a vertical wheel does not',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000'}),{b,x}=m;await m.landed('Genes');b.setLoci(['chr1:1-1,000','chr2:1-4,310']);await frame();
    const body=m.tv('Genes').el.querySelector<HTMLElement>('.ak-body')!,wheel=(o:WheelEventInit)=>body.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,clientX:600,...o}));
    wheel({deltaY:30});expect(x.active).toBe(0);
    wheel({deltaY:-100,ctrlKey:true});expect(x.active).toBe(1);key(m.root,',');expect(x.active).toBe(0);
    wheel({deltaX:50,deltaY:0});expect(x.active).toBe(1);
  });
  it('core-6: the grouping announcement waits for the column that groups',async()=>{
    const m=await mk({...SEQ,tracks:[rd],locus:'chr2:3,901-4,100'}),{b,x}=m;await m.landed('Reads');b.setLoci(['chr2:3,901-4,100',R1]);await m.landed('Reads');
    const h=holdFetch();x.groupAt(m.tv('Reads'),3000,'base',false,x.panes[1]);await frame();await frame();
    const by=(c:string)=>h.filter(q=>q.job.contig===c);expect(h).toHaveLength(2);by('chr2')[0].go();await settle();by('chr1')[0].go();
    await until(()=>m.sr()!=='');expect(m.sr()).toMatch(/^Grouped at chr1:3,001/);
  });
  it('draw-5: the center line keeps an exact 0, and a ruler of width 0 gives 0.5',async()=>{
    files['chrom.sizes']=te.encode('tiny\t1\nchr2\t12000\n');
    const a=await mk();expect(a.x.panes[0].center.style.getPropertyValue('--ak-at')).toBe('0');
    W=0;const z=await mk({locus:'chr2:1-800 chr2:1-500'});expect(z.x.panes.map(p=>p.center.style.getPropertyValue('--ak-at'))).toEqual(['0.5','0.5']);
  });
  it('input-6: a config grouping on a contig no region shows ends, one without a contig stays',async()=>{
    const a=await mk({...SEQ,tracks:[{...rd,group:300,groupContig:'chr2'}],locus:'chr1:1-800'});expect(a.b.getState().tracks[1]).not.toHaveProperty('group');
    const c=await mk({...SEQ,tracks:[{...rd,group:300}],locus:'chr1:1-800'});expect(c.b.getState().tracks[1]).toMatchObject({group:300});
  });
  it('core-11: start-up regions fire no state event after createBrowser resolves',async()=>{
    const m=await mk({locus:'chr1:1-800 chr2:1-500'}),ev:unknown[]=[];m.b.on('state',s=>ev.push(s));await settle();expect(ev).toEqual([]);
  });
  it('core-8: h marks the extent of a selection held in another column',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000'}),{b,x}=m;await m.landed('Genes');b.setLoci(['chr1:1-1,000','chr2:1-4,310']);await m.landed('Genes');
    (x as unknown as {sel:unknown}).sel={tv:m.tv('Genes'),it:{start:99,end:400,key:'k'},pane:x.panes[1],contig:'chr2'};
    key(m.root,',');expect(x.active).toBe(0);key(m.root,'h');expect(b.getHighlights()).toEqual([{locus:'chr2:100-400'}]);
  });
  it('core-9: a track with no contig in common emits one error across regions on 2 contigs',async()=>{
    files['chrom.sizes']=te.encode('a1\t40000\na2\t40000\n');const m=await mk({tracks:[genes],locus:'a1:1-800 a2:1-500'}),errs:unknown[]=[];m.b.on('error',e=>errs.push(e));
    await until(()=>errs.length);key(m.root,'.');await frame();await frame();key(m.root,',');await frame();await frame();await frame();expect(errs).toHaveLength(1);
  });
  it('input-7: a quoted name is looked up in the index',async()=>{
    names([rec('heat shock protein','chr1',100,200)]);const {b}=await mk({names:NM});
    expect(await b.goTo('"heat shock protein"')).toEqual({contig:'chr1',start:100,end:200});expect(await b.goTo('heat shock protein')).toEqual({contig:'chr1',start:100,end:200});
  });
  it('input-8: an unreadable name index gives its own line, not a token refusal',async()=>{
    const m=await mk({names:NM});type(m.field,'chr1:1-100 BRCA2');await until(()=>m.note()==='Name search unavailable');expect(m.b.getLoci()).toHaveLength(1);
  });
  it('input-8: at one region with no token placed the live region stays empty',async()=>{
    const m=await mk({names:NM});type(m.field,'ga');await until(()=>m.note()==='Name search unavailable');
    expect(m.root.querySelector('.ak-sr')!.textContent).toBe('');
  });
  it('L-W3B-VD: the density scale counts only the variant columns that draw density',async()=>{
    const m=await mk({tracks:[{url:H+'variants.vcf',name:'Variants'}],locus:'chr1:1-1,000'});await m.landed('Variants');m.b.setLoci(['chr1:1-1,000','chr1:1-2,000']);await m.landed('Variants');await frame();
    const cs=m.tv('Variants').cells;expect((cs[0].data as unknown as {records:unknown[]}).records.length).toBeGreaterThan(0);
    cs[0].data={...cs[0].data,density:Float32Array.of(50)} as never;cs[1].data={...cs[1].data,records:[],density:Float32Array.of(5,2)} as never;
    (m.b as unknown as {refresh():void}).refresh();await frame();await frame();
    expect(vi.mocked(drawTrack).mock.calls.slice(-2).map(q=>(q[4] as {densityMax?:number}).densityMax)).toEqual([5,5]);
  });
  it('input-9: tokens splits on any whitespace',()=>{expect(tokens('BRCA1　BRCA2')).toEqual(['BRCA1','BRCA2']);});
  it('draw-1: each column draws its own message, and a message only column 2 holds shows once, in column 2',async()=>{
    for(const [a,b,col] of [['chr1:1-4,000','chr2:210-480',1],['chr2:210-480','chr1:1-4,000',0]] as const){
      const m=await mk({tracks:[genes],locus:a});await m.landed('Genes');m.b.setLoci([a,b]);await m.landed('Genes');await frame();
      const d=new DOMParser().parseFromString(m.b.exportSvg(),'image/svg+xml'),hit=[...d.querySelectorAll('text')].filter(t=>t.textContent==='No features in chr2:210-480');
      expect(hit).toHaveLength(1);const g=hit[0].closest('g[transform^="translate("]')!;expect(g.getAttribute('transform')).toBe(col?'translate(591 0)':'translate(152 0)');
      m.b.destroy();
    }
  });
  it('draw-4: a column ruler sits in a clip as wide as the column',async()=>{
    W=208;files['chrom.sizes']=te.encode('chr1\t248956422\n');const m=await mk({tracks:[genes]});m.b.setLoci(['chr1:248,930,001-248,931,000','chr1:1-1,000']);await frame();
    const d=new DOMParser().parseFromString(m.b.exportSvg(),'image/svg+xml');for(const r of d.querySelectorAll('g[data-part=ruler]'))expect(r.querySelector('clipPath rect[width="100"]')).not.toBeNull();
  });
  it('draw-4: a named region heads its column with the name before the locus',async()=>{
    const m=await mk({tracks:[genes],locus:'chr1:1-4,000'});await m.landed('Genes');m.b.setLoci(['gene1_0','chr2:1-500']);await frame();
    const d=new DOMParser().parseFromString(m.b.exportSvg(),'image/svg+xml');expect([...d.querySelectorAll('text')].some(t=>/^gene1_0 chr1:/.test(t.textContent!))).toBe(true);
  });

  it('L-W3B-OB: Open beside shows on feature details only, not on coverage or junction details',()=>{
    const d=new DetailPanel({close(){},zoom(){},beside(){},split(){},off:()=>undefined,mateOff:()=>undefined} as never),side=()=>[...d.el.querySelectorAll('button')].find(b=>b.textContent==='Open beside')!;
    const f=(what:string)=>({name:'x',what,kind:'k',contig:'c',file:'f',start:0,end:5,canonical:()=>undefined}) as never;
    for(const w of ['coverage','junction'])d.loading(f(w)),expect(side().hidden,w).toBe(true);
    for(const w of ['feature','variant','read'])d.loading(f(w)),expect(side().hidden,w).toBe(false);
  });
  it('L-W3B-OB: the compiled stylesheet hides a button with the hidden attribute under the root',()=>{
    const out=join(mkdtempSync(join(tmpdir(),'gbfix-')),'out.css');execFileSync('npx',['--no-install','@tailwindcss/cli','-i','src/browser/style.css','-o',out,'--minify'],{stdio:'ignore'});
    const st=document.createElement('style');st.textContent=readFileSync(out,'utf8');document.head.append(st);
    const root=document.createElement('div');root.className='ak-browser';const d=new DetailPanel({close(){},zoom(){},beside(){},split(){},off:()=>undefined,mateOff:()=>undefined} as never);root.append(d.el);document.body.append(root);
    const side=[...d.el.querySelectorAll('button')].find(b=>b.textContent==='Open beside')!;
    side.hidden=true;expect(getComputedStyle(side).display).toBe('none');side.hidden=false;expect(getComputedStyle(side).display).not.toBe('none');st.remove();
  },60000);
});
