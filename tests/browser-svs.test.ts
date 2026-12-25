// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
import type {TrackView} from '../src/browser/track-view';
import type {Pane} from '../src/browser/pane';
import {variantKey as hostKey} from '../src/browser/host-util';
import type {VcfRecord} from '../src/formats/vcf';
import {panelLoaded} from './lazy-helpers';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  files={'ref.2bit':'ref.2bit','variants.vcf':'variants.vcf','svs.vcf.gz':'svs/svs.vcf.gz','svs.vcf.gz.tbi':'svs/svs.vcf.gz.tbi','svs.bedpe':'svs/svs.bedpe','svs.bedpe.gz':'svs/svs.bedpe.gz','svs.bedpe.gz.tbi':'svs/svs.bedpe.gz.tbi','svs.mirror.bedpe.gz':'svs/svs.mirror.bedpe.gz','svs.mirror.bedpe.gz.tbi':'svs/svs.mirror.bedpe.gz.tbi'};W=870;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const tv=(name:string)=>(b as unknown as {tracks:TrackView[]}).tracks.find(t=>t.name===name)!;
  const set=(name:string,p:Record<string,unknown>)=>{const s=b.getState(),id=tv(name).id;b.setState({...s,tracks:s.tracks.map(t=>{if(t.id!==id)return t;const r={...t,...p} as Record<string,unknown>;for(const k of Object.keys(p))if(p[k]===undefined)delete r[k];return r as typeof t;})});};
  return {b,el,tv,set};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const sv={url:H+'svs.vcf.gz',name:'SV'},plain={url:H+'variants.vcf',name:'Variants'};
const marks=(t:TrackView)=>t.cells[0].hits.filter(h=>h.i===undefined);
const withBreakends=(t:TrackView)=>()=>{const d=t.cells[0].last;return d?.type==='variant'&&(d.breakends??0)>0;};
const noBreakends=(t:TrackView)=>()=>{const d=t.cells[0].last;return d?.type==='variant'&&d.breakends===0;};

describe('the arc band',()=>{
  it('shows the band over a window with a breakend and keeps it after a pan to a window without one',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));
    expect(t.cells[0].drawn!.band).toBe(true);expect(marks(t).length).toBeGreaterThan(0);expect(marks(t).every(h=>h.y===22)).toBe(true);
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));
    expect(t.cells[0].drawn!.band).toBe(true);
  });
  it('drops the band under arcs off and does not latch again on Auto until a breakend is fetched',async()=>{
    const {b,tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));expect(t.cells[0].drawn!.band).toBe(true);
    set('SV',{arcs:'off'});await until(()=>t.cells[0].drawn!.band===undefined);expect(marks(t).every(h=>h.y===13)).toBe(true);
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));expect(t.cells[0].drawn!.band).toBeUndefined();
    set('SV',{arcs:undefined});await until(()=>t.options.arcs===undefined);await frame();
    expect(t.cells[0].drawn!.band).toBeUndefined();
    b.setLocus('chr1:1-6000');await until(withBreakends(t));await until(()=>t.cells[0].drawn!.band===true);
  });
  it('shows the band under arcs on for a VCF without mates',async()=>{
    const {tv}=await mk({tracks:[{...plain,arcs:'on'}],locus:'chr1:4000-7000'}),t=tv('Variants');
    await until(()=>t.cells[0].last?.type==='variant'&&t.cells[0].drawn?.band===true);expect(t.height).toBe(70);
  });
  it('shows no band under 34 px and shows it again at 70 px',async()=>{
    const {tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));
    set('SV',{height:30});await until(()=>t.cells[0].drawn!.band===undefined);expect(marks(t).every(h=>h.y===8)).toBe(true);
    set('SV',{height:70});await until(()=>t.cells[0].drawn!.band===true);expect(marks(t).every(h=>h.y===44)).toBe(true);
  });
  it('redraws an arcs change from data in hand',async()=>{
    const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),{tv,set}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(withBreakends(t));await until(()=>t.cells[0].drawn!.band===true);
    const n=fetch.mock.calls.length;set('SV',{arcs:'off'});await until(()=>t.cells[0].drawn!.band===undefined);await frame();expect(fetch.mock.calls.length).toBe(n);
  });
  it('sets Cell.arcs from the last draw',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(()=>t.cells[0].arcs);
    // The true arc of the pair dl1 and dl2 once, and the stub of far1, whose mate lies 32,000 bases away.
    expect(t.cells[0].arcs).toEqual({cls:['bnd'],drawn:2,omitted:0});
    b.setLocus('chr1:34001-35000');await until(noBreakends(t));await until(()=>t.cells[0].arcs?.drawn===0);
  });
  it('exports one Q path per drawn arc at 1 region',async()=>{
    const {b,tv}=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=tv('SV');await until(()=>t.cells[0].arcs);
    expect(t.cells[0].arcs!.drawn).toBeGreaterThan(0);expect(b.exportSvg().split(' Q ').length-1).toBe(t.cells[0].arcs!.drawn);
  });
});

const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string)=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true});el.dispatchEvent(e);return e;};
type In={panes:Pane[];box:(p:Pane)=>{left:number;width:number}};
const arcBox=(b:GenomeBrowser,t:TrackView,col:number,id:number)=>{const h=t.cells[col].hits.find(x=>x.i===id)!,l=(b as unknown as In).box((b as unknown as In).panes[col]).left;return {x:l+h.x+h.w/2,y:h.y+h.h/2};};
const lines=(el:HTMLElement)=>[...el.querySelectorAll('.ak-tip [data-read] > div')].map(x=>x.textContent);
const recs=(t:TrackView)=>(t.cells[0].last as {records:{id:string}[]}).records;

describe('arc readout and keys',()=>{
  const DL1=['dl1: chr1:1,000 to chr1:5,001','4,000 bp apart','Join: after this base: chr1:5,001 and the bases to its right'];
  const ready=async(t:TrackView,col=0)=>{await until(()=>t.cells[col].arcs);await frame();};
  const open=(c:{el:HTMLElement})=>({track:[...c.el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith('SV track'))!,sr:c.el.querySelector('.ak-sr')!});
  it('reads the arc of dl1 and no line over a glyph',async()=>{
    const m=await mk({tracks:[sv],locus:'chr1:1-6000'}),{b,el,tv}=m,t=tv('SV');await ready(t);
    const i=recs(t).findIndex(r=>r.id==='dl1'),{x,y}=arcBox(b,t,0,i);ptr(t.body,'pointermove',{x,y});expect(lines(el)).toEqual(DL1);
    const g=t.cells[0].hits.find(h=>h.i===undefined)!;ptr(t.body,'pointermove',{x:g.x+g.w/2,y:g.y+g.h/2});expect(lines(el)).toEqual([]);
  });
  it('reaches with ] a record whose arc shows and whose glyph is outside the view, and opens it with Enter and with a click on the arc',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),m=await mk({tracks:[sv],locus:'chr1:37001-37999'}),{b,tv}=m,t=tv('SV'),{track,sr}=open(m);
    await ready(t);const far='38000:T:]chr1:1000]T';
    track.focus();key(track,']');expect(sr.textContent).toBe('far2, bnd, chr1:38,000-38,000, mate chr1:1,000, item 1 of 1');
    key(track,'Enter');expect(detail).toHaveBeenCalledTimes(1);expect((detail.mock.calls[0][1] as {key:string}).key).toBe(far);
    const i=recs(t).findIndex(r=>r.id==='far2'),{x,y}=arcBox(b,t,0,i);ptr(t.body,'pointerdown',{x,y});ptr(t.body,'pointerup',{x,y});
    expect(detail).toHaveBeenCalledTimes(2);expect((detail.mock.calls[1][1] as {key:string}).key).toBe(far);
  });
  it('reads and opens an arc in column 2 of 2 regions',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),{b,el,tv}=await mk({tracks:[sv],locus:'chr2:1-6000 chr1:1-6000'}),t=tv('SV');await ready(t,1);
    const i=(t.cells[1].last as {records:{id:string}[]}).records.findIndex(r=>r.id==='dl1'),{x,y}=arcBox(b,t,1,i);
    ptr(t.body,'pointermove',{x,y});expect(lines(el)).toEqual(DL1);
    ptr(t.body,'pointerdown',{x,y});ptr(t.body,'pointerup',{x,y});expect(detail).toHaveBeenCalledTimes(1);expect((detail.mock.calls[0][1] as {key:string}).key).toBe('1000:C:C[chr1:5001[');
  });
  it('says the mate or single breakend',async()=>{
    const m=await mk({tracks:[sv],locus:'chr1:1-1500'}),{track,sr}=open(m);await ready(m.tv('SV'));
    track.focus();key(track,']');expect(sr.textContent).toMatch(/^dl1, bnd, chr1:1,000-1,000, mate chr1:5,001, item 1 of \d+$/);
    const l=await mk({tracks:[sv],locus:'chr1:21001-22000'}),u=l.tv('SV'),o=open(l);await until(()=>u.cells[0].last?.type==='variant'&&recs(u).some(r=>r.id==='sL1'));await frame();
    o.track.focus();key(o.track,']');expect(o.sr.textContent).toMatch(/^sL1, bnd, chr1:21,500-21,500, single breakend, item 3 of 4$/);
  });
});

describe('arc detail',()=>{
  const rows=(d:Element)=>Object.fromEntries([...d.querySelectorAll('dl > dt')].map(t=>[t.textContent,t.nextElementSibling as HTMLElement]));
  const text=(d:Element)=>Object.fromEntries(Object.entries(rows(d)).map(([k,v])=>[k,v.textContent]));
  /** Opens the detail of the record that `pick` finds in the first column, by a click on its arc or glyph. */
  const open=async(config:BrowserConfig,name:string,pick:(r:{id:string;start:number}[])=>number)=>{
    const m=await mk(config),t=m.tv(name);await until(()=>t.cells[0].last?.type==='variant'&&t.cells[0].arcs);await frame();
    const i=pick(recs(t) as {id:string;start:number}[]),h=t.cells[0].hits.find(x=>x.i===i)??t.cells[0].hits[0],{x,y}=arcBox(m.b,t,0,h.i??0);
    ptr(t.body,'pointerdown',{x,y});ptr(t.body,'pointerup',{x,y});await panelLoaded();await frame();
    const d=m.el.querySelector<HTMLElement>('.ak-detail')!;await until(()=>d.querySelector('dl'));return {...m,d};
  };
  const id=(s:string)=>(r:{id:string}[])=>r.findIndex(x=>x.id===s);
  it('shows Join and Strands for a bracket form, and Breakend for a single breakend',async()=>{
    const a=await open({tracks:[sv],locus:'chr1:10900-11800'},'SV',id('fB1')),r=text(a.d);
    expect(r.Join).toBe('after this base: chr1:11,700 and the bases to its left, reverse complemented');expect(r.Strands).toBe('+ +');expect(r.Breakend).toBeUndefined();
    const b=await open({tracks:[sv],locus:'chr1:21801-22200'},'SV',id('sL2')),q=text(b.d);
    expect(q.Breakend).toBe('single, open to the left');expect(q.Join).toBeUndefined();expect(q.Strands).toBeUndefined();
  });
  it('shows both anchors and the pair subtitle for a BEDPE row, alike from the in-memory and the mirrored file',async()=>{
    const want={'This anchor':'chr1:1,000 (+)','Other anchor':'chr1:5,001 (-)'};
    for(const t of [{url:H+'svs.bedpe',name:'P'},{url:H+'svs.mirror.bedpe.gz',name:'P'}]){
      const a=await open({tracks:[t],locus:'chr1:900-5200'},'P',r=>r.findIndex(x=>x.start===999)),r=text(a.d);
      expect(a.d.textContent).toContain('pair, chr1:1,000 (+) to chr1:5,001 (-)');expect(r['This anchor']).toBe(want['This anchor']);expect(r['Other anchor']).toBe(want['Other anchor']);
      expect(rows(a.d)['Other anchor'].querySelector('a')).not.toBeNull();
    }
  });
  it('gives 2 BEDPE rows on the same anchors 2 items and 2 panels, when the names or the strands differ',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),A='chr1\t1000\t1100\tchr1\t5000\t5100';
    for(const [two,item,want] of [[[`${A}\ta\t.\t+\t-`,`${A}\tb\t.\t+\t-`],/^b, bnd, chr1:1,001-1,100, mate chr1:5,001, item 2 of 2$/,{ID:'b','This anchor':'chr1:1,001-1,100 (+)'}],[[`${A}\tc\t.\t+\t-`,`${A}\tc\t.\t-\t+`],/^c, bnd, chr1:1,001-1,100, mate chr1:5,001, item 2 of 2$/,{ID:'c','This anchor':'chr1:1,001-1,100 (-)'}]] as [string[],RegExp,Record<string,string>][]){
      files['twin.bedpe']=new TextEncoder().encode(two.join('\n')+'\n');detail.mockClear();
      const m=await mk({tracks:[{url:H+'twin.bedpe',name:'T'}],locus:'chr1:900-1200'}),t=m.tv('T');await until(()=>t.cells[0].last?.type==='variant'&&recs(t).length===2);await frame();
      expect(new Set(t.cells[0].hits.filter(h=>h.i===undefined).map(h=>h.key)).size).toBe(2);
      const tr=[...m.el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith('T track'))!,sr=m.el.querySelector('.ak-sr')!;
      tr.focus();key(tr,']');expect(sr.textContent).toMatch(/item 1 of 2$/);key(tr,']');expect(sr.textContent).toMatch(item);
      key(tr,'Enter');await panelLoaded();expect(detail).toHaveBeenCalledTimes(1);
      await until(()=>{const d=m.el.querySelector<HTMLElement>('.ak-detail');return d&&rows(d)['This anchor']?.textContent===want['This anchor'];});
      const r=text(m.el.querySelector<HTMLElement>('.ak-detail')!);for(const k of Object.keys(want))expect(r[k],k).toBe(want[k]);
    }
  });
  it('renders a mate on a contig the assembly lacks as text',async()=>{
    const a=await open({tracks:[sv],locus:'chr1:24300-24700'},'SV',id('unplaced')),m=rows(a.d).Mate;
    expect(m.textContent).toContain('chrUn');expect(m.querySelector('a')).toBeNull();
  });
  it('names no derived type and no pathogenicity',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),m=await mk({tracks:[sv],locus:'chr1:1-40000'}),t=m.tv('SV');await until(()=>t.cells[0].last?.type==='variant'&&t.cells[0].arcs);await frame();
    const seen=new Set<string>();for(const id of ['dl1','fB1','sL2','del1','x1','far2']){
      const rs=recs(t) as unknown as VcfRecord[],i=rs.findIndex(r=>r.id===id);if(!t.cells[0].hits.some(h=>h.i===i))continue;
      const {x,y}=arcBox(m.b,t,0,i),n=detail.mock.calls.length;ptr(t.body,'pointerdown',{x,y});ptr(t.body,'pointerup',{x,y});await panelLoaded();expect(detail.mock.calls.length).toBe(n+1);
      // The click opens the record whose hit is on top at that point; the panel before it stays until that record's subtitle and ID row arrive.
      const r=rs.find(q=>hostKey(q)===(detail.mock.calls[n][1] as {key:string}).key)!,want=`${r.cls}, ${r.ref} to ${r.alt.join(',')||'.'}`;
      await until(()=>{const d=m.el.querySelector<HTMLElement>('.ak-detail');return d&&d.querySelector('[role=heading] + p')?.textContent===want&&rows(d).ID?.textContent===r.id;});seen.add(r.id);
      expect(m.el.querySelector<HTMLElement>('.ak-detail')!.textContent).not.toMatch(/pathogenic|benign|deletion of|inversion of/i);
    }
    expect(seen.size).toBeGreaterThan(2);
  });
});

const pairs=(n:number)=>Array.from({length:n},(_,i)=>`chr1\t${1000+i*5}\t${1001+i*5}\tchr1\t${20000+i*5}\t${20001+i*5}`).join('\n');
describe('arc menu, legend and messages',()=>{
  const open=async(m:Awaited<ReturnType<typeof mk>>,name:string)=>{const t=[...m.el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;t.querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return m.el.querySelector<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const labels=(m:HTMLElement,g:string)=>[...m.querySelectorAll(`[role=radiogroup][aria-label="${g}"] [role=radio]`)].map(x=>x.textContent);
  const keys=(el:HTMLElement)=>[...el.querySelectorAll('.ak-legend [data-key],.ak-legend [data-tag]')].map(x=>x.getAttribute('data-key')??`${x.textContent}:${x.getAttribute('data-mark')}`);
  const notes=(el:HTMLElement)=>[...el.querySelectorAll('.ak-legend [data-note]')].map(x=>x.textContent);
  const NOTE='Auto joins breakend pairs and BEDPE rows. On adds deletions, duplications and inversions. Up to 500 per region, at 5,000 records or fewer in the window.';
  it('adds the Arcs row and its note to a variant menu only',async()=>{
    const m=await mk({tracks:[sv,{url:H+'variants.vcf',name:'V2'}],locus:'chr1:1-6000'});await until(()=>m.tv('SV').cells[0].last);
    const v=await open(m,'SV');expect(labels(v,'Arcs')).toEqual(['Auto','On','Off']);expect(v.querySelector('[role=radiogroup][aria-label=Arcs] [aria-checked=true]')!.textContent).toBe('Auto');expect(v.textContent).toContain(NOTE);
  });
  it('sets arcs from the menu and the default height of the new value',async()=>{
    const m=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=m.tv('SV');await until(()=>t.cells[0].last);const v=await open(m,'SV');
    const pick=(x:string)=>[...v.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label=Arcs] [role=radio]')].find(y=>y.textContent===x)!.click();
    expect(t.height).toBe(40);pick('On');expect(t.options.arcs).toBe('on');expect(t.height).toBe(70);
    pick('Off');expect(t.options.arcs).toBe('off');expect(t.height).toBe(40);
    pick('On');pick('Auto');expect(t.options.arcs).toBeUndefined();expect(t.height).toBe(40);
    const f=await mk({tracks:[{...sv,height:55}],locus:'chr1:1-6000'}),u=f.tv('SV'),w=await open(f,'SV');
    [...w.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label=Arcs] [role=radio]')].find(y=>y.textContent==='On')!.click();expect(u.height).toBe(55);
  });
  it('keeps a dragged height on a menu change of arcs',async()=>{
    const m=await mk({tracks:[sv],locus:'chr1:1-6000'}),t=m.tv('SV');await until(()=>t.cells[0].last);
    const edge=[...m.el.querySelectorAll<HTMLElement>('.ak-track')].find(x=>x.getAttribute('aria-label')!.startsWith('SV track'))!.querySelector<HTMLElement>('.ak-edge')!;
    ptr(edge,'pointerdown',{y:100});ptr(edge,'pointermove',{y:155});ptr(edge,'pointerup',{y:155});expect(t.height).toBe(95);expect(t.options.height).toBeUndefined();
    const v=await open(m,'SV'),pick=(x:string)=>[...v.querySelectorAll<HTMLElement>('[role=radiogroup][aria-label=Arcs] [role=radio]')].find(y=>y.textContent===x)!.click();
    pick('On');expect(t.options.arcs).toBe('on');expect(t.height).toBe(95);pick('Off');expect(t.height).toBe(95);pick('Auto');expect(t.height).toBe(95);
  });
  it('lists the arc keys drawn after the glyph keys, BEDPE pair on a BEDPE track',async()=>{
    const m=await mk({tracks:[{...sv,arcs:'on'}],locus:'chr1:1-6000'}),t=m.tv('SV');await until(()=>t.cells[0].arcs&&t.cells[0].arcs.drawn>0);await frame();
    const k=keys(m.el).slice(1);expect(k.slice(0,6)).toEqual(['snv','mnv','ins','del','sv','bnd']);expect(k.slice(6)).toEqual(t.cells[0].arcs!.cls.map(c=>`${{del:'DEL',dup:'DUP',inv:'INV',bnd:'BND'}[c]} arc:line`));
    expect(k.slice(6)[0]).toBe('DEL arc:line');expect(k.at(-1)).toBe('BND arc:line');
    const p=await mk({tracks:[{url:H+'svs.bedpe',name:'P'}],locus:'chr1:900-5200'}),q=p.tv('P');await until(()=>q.cells[0].arcs&&q.cells[0].arcs.drawn>0);await frame();
    expect(keys(p.el).slice(7)).toEqual(['BEDPE pair:line']);
  });
  it('notes omitted arcs, density and a short track',async()=>{
    const enc=(n:number)=>new TextEncoder().encode(pairs(n));files['p600.bedpe']=enc(600);files['p6000.bedpe']=enc(6000);
    const a=await mk({tracks:[{url:H+'p600.bedpe',name:'P'}],locus:'chr1:1-30000'}),t=a.tv('P');await until(()=>t.cells[0].arcs&&t.cells[0].arcs.drawn>0);await frame();
    expect(notes(a.el)).toContain('100 arcs not drawn: 500 draw per region, longest first');
    const d=await mk({tracks:[{url:H+'p6000.bedpe',name:'D'}],locus:'chr1:1-40000'}),u=d.tv('D');await until(()=>{const x=u.cells[0].last;return x?.type==='variant'&&!!x.density;});await frame();
    expect(notes(d.el)).toContain('Arcs show at 5,000 records or fewer in the window');
    const s=await mk({tracks:[{...sv,height:30}],locus:'chr1:1-6000'}),w=s.tv('SV');await until(withBreakends(w));await frame();
    expect(notes(s.el)).toContain('Arcs need a track 34 px or taller');
    const n=await mk({tracks:[sv],locus:'chr1:1-6000'});await until(withBreakends(n.tv('SV')));await frame();expect(notes(n.el).join()).not.toMatch(/Arcs need|Arcs show|not drawn/);
  });
  it('reports bedpeBad once per track across pans and regions',async()=>{
    const errs:{code:string;message:string;fix:string;trackId?:string}[]=[],m0=await mk({tracks:[{url:H+'svs.bedpe',name:'P'}],locus:'chr1:900-5200'}),t0=m0.tv('P');m0.b.on('error',e=>errs.push(e as never));
    await until(()=>t0.cells[0].last?.type==='variant');await frame();
    const bad=(t0.cells[0].last as {bad?:{n:number;line?:number}}).bad!;
    for(const l of ['chr1:20000-26000','chr1:1-6000','chr2:1-6000'])m0.b.setLocus(l),await frame(),await frame();
    const e=errs.filter(x=>x.code==='format');expect(e).toHaveLength(1);expect(e[0].trackId).toBe(t0.id);expect(e[0].message).toContain('2 rows of svs.bedpe');expect(e[0].message).toContain('cannot be read as BEDPE');
    expect(e[0].fix).toContain('chrom1, start1, end1, chrom2, start2, end2');expect(e[0].fix.endsWith(`sed -n '${bad.line}p' 'svs.bedpe'`)).toBe(true);
    const errs3:{fix:string;code:string;message:string}[]=[],m2=await mk({tracks:[{url:H+'svs.bedpe.gz',name:'P'}],locus:'chr1:17000-22000'}),t2=m2.tv('P');m2.b.on('error',e=>errs3.push(e as never));
    await until(()=>t2.cells[0].last?.type==='variant');await frame();
    for(const l of ['chr1:1-6000','chr1:17000-22000 chr2:1-6000'])m2.b.setLocus(l),await frame(),await frame();
    const f3=errs3.filter(x=>x.code==='format');expect(f3).toHaveLength(1);expect(f3[0].message).toContain('2 rows of svs.bedpe.gz');expect(f3[0].fix).not.toContain('sed -n');
    const errs2:{fix:string;code:string}[]=[],m1=await mk({tracks:[{url:H+'svs.mirror.bedpe.gz',name:'P'}],locus:'chr1:900-5200 chr2:1-6000'});m1.b.on('error',e=>errs2.push(e as never));
    for(const l of ['chr1:20000-26000 chr2:1-6000','chr1:1-6000 chr1:9001-9400'])m1.b.setLocus(l),await frame(),await frame();
    expect(errs2.filter(x=>x.code==='format').every(x=>!x.fix.includes('sed -n'))).toBe(true);expect(errs2.filter(x=>x.code==='format').length).toBeLessThanOrEqual(1);
  });
});
