// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {mateOf,seen} from '../src/browser/data/arcs';
import {variantKey} from '../src/browser/draw/variant';
import {formatLocus} from '../src/browser/locus';
import {line,splitContig,splitFull,splitLong,splitNarrow,splitNone,splitShown,splitSingle} from '../src/browser/msg';
import type {Pane} from '../src/browser/pane';
import type {TrackView} from '../src/browser/track-view';
import {DetailPanel} from '../src/browser/detail';
import {panelLoaded} from './lazy-helpers';
import {BedpeReader} from '../src/formats/bedpe';
import {parseVcfLine} from '../src/formats/vcf';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const SPLIT='tests/fixtures/browser/split/',planted=JSON.parse(readFileSync(SPLIT+'planted.json','utf8'));
const enc=(t:string)=>new Uint8Array(Buffer.from(t));
const L=(alt:string,info:string,pos=5000)=>parseVcfLine(`chrA\t${pos}\tx1\tA\t${alt}\t.\t.\t${info}`)!;
const V={contig:'chrA',start:0,end:20000};
const DEL=()=>L('<DEL>','SVTYPE=DEL;END=6000;CIPOS=-650,50;CIEND=-600,200',1000);
describe('mateOf',()=>{
  it('opens the mate foot of each of the 4 bracket forms',()=>{
    const f:[string,number][]=[['A[chrB:9000[',8999],['A]chrB:9000]',9000],[']chrB:9000]A',9000],['[chrB:9000[A',8999]];
    for(const [alt,at] of f){const w=mateOf(L(alt,'SVTYPE=BND'),V)!;expect([w.contig,w.from,w.to,w.end.at],alt).toEqual(['chrB',8501,9500,at]);}
    const ls=gunzipSync(readFileSync(SPLIT+'bnd.vcf.gz')).toString().split('\n').filter(l=>l&&!l.startsWith('#'));
    expect(ls.length).toBe(planted.bnd.length);
    for(const l of ls){const r=parseVcfLine(l)!,w=mateOf(r,V)!;expect(w.contig).toBe(r.mate!.contig);expect(w.from).toBeLessThanOrEqual(r.mate!.pos);expect(r.mate!.pos).toBeLessThanOrEqual(w.to);}
  });
  it('opens anchor 2 of each BEDPE row, centered on its midpoint (R4)',async()=>{
    const open=async(row:string)=>{const rs=await new BedpeReader(enc('#h\n'+row+'\n')).records('chrA',0,1e6,{all:true});return mateOf(rs.find(r=>r.contig==='chrA')!,V)!;};
    const a=await open('chrA\t999\t1099\tchrB\t4999\t5199\tp1\t0\t+\t-');
    expect([a.contig,a.from,a.to]).toEqual(['chrB',4600,5599]);
    const b=await open('chrA\t999\t1099\tchrB\t4999\t6999\tp1\t0\t+\t-');
    expect([b.from,b.to]).toEqual([4900,7099]);
  });
  it('opens END of a DEL whose POS is in view, POS when END is in view, and END when both are out',()=>{
    const r=DEL(),at=(start:number,end:number)=>mateOf(r,{contig:'chrA',start,end})!.end.at;
    expect(at(900,1100)).toBe(6000);expect(at(5900,6100)).toBe(1000);expect(at(20000,20100)).toBe(6000);expect(at(0,20000)).toBe(6000);
  });
  it('widens by CIPOS for a breakend, by CIEND at END and by CIPOS at POS of a DEL',()=>{
    const w=mateOf(L('A[chrB:9000[','SVTYPE=BND;CIPOS=-700,300'),V)!;
    expect([w.from,w.to]).toEqual([8201,9800]);
    const r=DEL(),e=mateOf(r,V)!,p=mateOf(r,{contig:'chrA',start:5900,end:6100})!;
    expect([e.from,e.to]).toEqual([5301,6700]);expect([p.from,p.to]).toEqual([251,1750]);
  });
  it('clamps a mate at position 0 to a window from 1',()=>{
    const w=mateOf(L('A[chrB:0[','SVTYPE=BND'),V)!;expect([w.from,w.to]).toEqual([1,501]);
  });
  it('gives undefined for a single breakend',()=>{
    expect(mateOf(L('A.','SVTYPE=BND'),V)).toBeUndefined();
    expect(mateOf(L('<DEL>','SVTYPE=DEL;END=1001',1000),V)).toBeUndefined();
  });
  it('keeps the angle brackets of a <ctg> mate in contig',()=>{
    expect(mateOf(L('A[<ctg1>:5[','SVTYPE=BND'),V)!.contig).toBe('<ctg1>');
  });
  it('seen agrees with the in-view test of drawArcs at both edges',()=>{
    const v={contig:'chr1',start:100,end:200};
    expect(seen({contig:'chr1',at:100},v)).toBe(true);expect(seen({contig:'chr1',at:200},v)).toBe(true);
    expect(seen({contig:'chr1',at:99},v)).toBe(false);expect(seen({contig:'chr1',at:201},v)).toBe(false);
    expect(seen({contig:'1',at:150},v)).toBe(true);expect(seen({contig:'chr2',at:150},v)).toBe(false);
  });
});

const H='https://h.test/';
let W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[],extra:Record<string,Uint8Array>={};
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const n=String(url).replace(H,'').replace(/\?.*$/,'');let b=extra[n];
    if(!b){try{b=new Uint8Array(readFileSync(SPLIT+n));}catch{return new Response('',{status:404});}}
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];extra={};W=870;vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.fa'},...config});made.push({b,el});
  return {b,el,x:b as unknown as {panes:Pane[];tracks:TrackView[];sel?:unknown;mrec?:unknown;sr:HTMLElement;box(p:Pane):{left:number;width:number}}};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const entry=(id:string)=>planted.windows.find((w:{ids:string[]})=>w.ids.includes(id)),win=(id:string):string=>entry(id).locus,mate=(n:string):string=>planted.mates[n];
type Rec={id:string;contig:string;pos:number;ref:string;alt:string[]};
/** Waits for the glyph hit of record `id` in column `col`, then presses and releases on it. */
async function clickRec(m:Awaited<ReturnType<typeof mk>>,id:string,col:number){
  const t=m.x.tracks.find(q=>q.name==='SV')!,h=()=>{const d=t.cells[col].last,r=d?.type==='variant'?(d.records as unknown as Rec[]).find(q=>q.id===id):undefined;return r&&t.cells[col].hits.find(q=>q.i===undefined&&q.key===variantKey(r as never));};
  await until(h);const g=h()!,x=m.x.box(m.x.panes[col]).left+g.x+g.w/2,y=g.y+g.h/2;
  ptr(t.body,'pointerdown',{x,y});ptr(t.body,'pointerup',{x,y});await panelLoaded();await frame();
}
/** Mounts the file of the window that holds `id` at `loci` (its own locus by default), clicks the record in the first column that holds it and waits for its detail rows. */
async function openRec(id:string,loci=win(id),config:BrowserConfig={}){
  const m=await mk({tracks:[{url:H+entry(id).file,name:'SV'}],locus:loci,...config});
  const t=m.x.tracks.find(q=>q.name==='SV')!,at=()=>m.x.panes.findIndex((_,i)=>{const d=t.cells[i].last;return d?.type==='variant'&&(d.records as unknown as Rec[]).some(q=>q.id===id);});
  await until(()=>at()>=0);const col=at();
  await clickRec(m,id,col);await until(()=>m.el.querySelector('.ak-detail dl'));return {...m,t};
}
const sr=(m:{el:HTMLElement})=>m.el.querySelector('.ak-sr')!.textContent;
const same=(m:{b:GenomeBrowser},msg:ReturnType<typeof splitNone>)=>{const s=JSON.stringify(m.b.getLoci());expect(()=>m.b.openMate()).toThrow(new Error(line(msg)));expect(JSON.stringify(m.b.getLoci())).toBe(s);};
const A='chrA:1-1,000';
describe('openMate',()=>{
  it('opens the mate right of the detail region and keeps the active region',async()=>{
    const m=await openRec('bnd1',win('bnd1')+' '+A);m.b.openMate();
    expect(formatLocus(m.b.getLoci()[1])).toBe(mate('bnd1'));expect(m.x.panes).toHaveLength(3);expect((m.b as unknown as {active:number}).active).toBe(0);
  });
  it('refuses in check order 1 to 7, each with getLoci unchanged',async()=>{
    same(await mk({tracks:[{url:H+'svs.vcf.gz',name:'SV'}],locus:win('sgl1')}),splitNone());
    same(await openRec('sgl1',[win('sgl1'),...Array(7).fill(A)].join(' ')),splitFull(8));
    W=200;
    same(await openRec('sgl1'),splitSingle('sgl1'));
    same(await openRec('ctg1'),splitContig('<ctg1>'));
    const s=await openRec('sdel1');same(s,splitShown('sdel1',1,1,formatLocus(s.b.getLoci()[0])));
    same(await openRec('bnd1'),splitNarrow(2,200));
    W=870;
    const ln=(i:number)=>'c'+'x'.repeat(378)+i,names=[0,1,2,3,4,5].map(ln);
    extra['long.sizes']=new Uint8Array(Buffer.from(['chrA\t20000','chrB\t20000',...names.map(n=>n+'\t10000')].join('\n')));
    const l=await openRec('bnd1',[names[0],names[1],win('bnd1'),...names.slice(2)].join(' '),{assembly:{chromSizes:H+'long.sizes'}});
    expect(l.b.getLoci()).toHaveLength(7);same(l,splitLong(8,6*(380+':10,000-10,000'.length)+2*'chrA:20,000-20,000'.length+7));
  });
  it('throws an Error whose message is line() of the Msg',async()=>{
    const m=await mk({tracks:[{url:H+'svs.vcf.gz',name:'SV'}],locus:win('sgl1')});
    expect(()=>m.b.openMate()).toThrow(new Error(line(splitNone())));
    W=200;const c=await openRec('ctg1');expect(()=>c.b.openMate()).toThrow(new Error(line(splitContig('<ctg1>'))));
  });
  it('writes the success text in the live region',async()=>{
    const m=await openRec('bnd1');m.b.openMate();expect(sr(m)).toBe(`Opened region 2 of 2, ${mate('bnd1')}, the mate of bnd1.`);
    const d=await openRec('.');d.b.openMate();expect(sr(d)).toBe(`Opened region 2 of 2, ${mate('chrA:16,000')}, the mate of chrA:16,000.`);
  });
  it('keeps the detail open on its record and keeps the selection after a success',async()=>{
    const m=await openRec('bnd1'),sel=m.x.sel,rec=m.x.mrec;expect(rec).toBeDefined();m.b.openMate();
    expect(m.el.querySelector('.ak-detail')).not.toBeNull();expect(m.x.sel).toBe(sel);expect(m.x.mrec).toBe(rec);
  });
  it('after the Mate row jump a BND refuses with splitShown naming the detail region',async()=>{
    const m=await openRec('bnd1'),row=[...m.el.querySelectorAll('.ak-detail dl > dt')].find(t=>t.textContent==='Mate')!;
    (row.nextElementSibling!.querySelector('a') as HTMLElement).click();await frame();
    expect(()=>m.b.openMate()).toThrow(new Error(line(splitShown('bnd1',1,1,formatLocus(m.b.getLoci()[0])))));
    const n=await openRec('bnd1');n.b.openMate();
    expect(()=>n.b.openMate()).toThrow(new Error(line(splitShown('bnd1',2,2,mate('bnd1')))));
  });
  it('a short DEL whose ends share one view refuses with splitShown',async()=>{
    const m=await openRec('sdel1');same(m,splitShown('sdel1',1,1,formatLocus(m.b.getLoci()[0])));
  });
  it('throws splitNone when called before the reply of a second detail lands (Review Focus 1)',async()=>{
    const m=await openRec('bnd1',win('del1')+' '+win('bnd1'));
    (m.b as unknown as {worker:{detail:()=>Promise<never>}}).worker.detail=()=>new Promise(()=>{});
    await clickRec(m,'del1',0);
    same(m,splitNone());expect(m.b.getLoci()).toHaveLength(2);
  });
  it('adds one locus token to getState().locus',async()=>{
    const m=await openRec('bnd1');expect(m.b.getState().locus.split(' ')).toHaveLength(1);m.b.openMate();expect(m.b.getState().locus.split(' ')).toHaveLength(2);
  });
  it('emits no error event on a refusal',async()=>{
    const m=await openRec('sdel1'),spy=vi.fn();m.b.on('error',spy);expect(()=>m.b.openMate()).toThrow(new Error(line(splitShown('sdel1',1,1,formatLocus(m.b.getLoci()[0])))));expect(spy).not.toHaveBeenCalled();
  });
});

/** Opens the detail of `id` in the window that holds it and finds its buttons by text. */
async function det(id:string){
  const m=await openRec(id),d=m.el.querySelector('.ak-detail') as HTMLElement;
  return {...m,d,btn:(n:string)=>[...d.querySelectorAll('button')].find(q=>q.textContent===n) as HTMLButtonElement};
}
const OFF='Open mate is off at 8 regions, the most the browser shows.';
describe('Open mate button',()=>{
  it('shows Open mate after Open beside for a BND with a mate, a DEL, a DUP, an INV and a BEDPE row',async()=>{
    const ids=[planted.bnd[0].id,planted.svs.del,planted.svs.dup,planted.svs.inv,planted.bedpe.find((i:string)=>entry(i))];
    for(const id of ids){const d=await det(id);expect(d.btn('Open mate').hidden,id).toBe(false);expect(d.btn('Open beside').nextElementSibling,id).toBe(d.btn('Open mate'));}
  });
  it('hides it for a single breakend, a read, a feature, coverage and a junction',async()=>{
    expect((await det(planted.svs.single)).btn('Open mate').hidden).toBe(true);
    for(const what of ['feature','read','coverage','junction']){
      const d=new DetailPanel({close(){},zoom(){},beside(){},split(){},off:()=>undefined,mateOff:()=>undefined} as never);
      d.loading({name:'x',what,kind:'k',contig:'c',file:'f',start:0,end:5,canonical:()=>undefined} as never);
      expect([...d.el.querySelectorAll('button')].find(q=>q.textContent==='Open mate')!.hidden,what).toBe(true);
    }
  });
  it('disables it at 8 regions with the title, and enables it again at 7',async()=>{
    W=2000;const m=await det(planted.svs.del);
    for(let i=0;i<7;i++){m.btn('Open beside').click();await frame();if(i===5)expect(m.btn('Open mate').disabled).toBe(false);}
    expect(m.x.panes).toHaveLength(8);expect(m.btn('Open mate').disabled).toBe(true);expect(m.btn('Open mate').title).toBe(OFF);
    const hs=m.x.panes[7].head!.querySelectorAll('button');(hs[hs.length-1] as HTMLElement).click();await frame();
    expect(m.btn('Open mate').disabled).toBe(false);expect(m.btn('Open mate').title).toBe('');
  });
  it('a click opens the mate and focus stays on the button',async()=>{
    const m=await det(planted.bnd[0].id),b=m.btn('Open mate');b.focus();b.click();await frame();
    expect(m.b.getLoci()).toHaveLength(2);expect(document.activeElement).toBe(b);expect(m.el.querySelector('.ak-detail')).not.toBeNull();
  });
  it('a refused click writes the status line and the live region and emits no error event',async()=>{
    const m=await det(planted.svs.ctg),spy=vi.fn();m.b.on('error',spy);m.btn('Open mate').click();await frame();
    expect(sr(m)).toContain('the mate lies on');
    const inp=m.el.querySelector('input[aria-describedby]') as HTMLInputElement;
    expect(document.getElementById(inp.getAttribute('aria-describedby')!.split(' ').find(i=>document.getElementById(i)?.textContent?.includes('the mate lies on'))!)).not.toBeNull();
    expect(m.b.getLoci()).toHaveLength(1);expect(spy).not.toHaveBeenCalled();
  });
  it('closing the region it opened lets a second click open the mate again with no splitShown',async()=>{
    const m=await det(planted.bnd[0].id);m.btn('Open mate').click();await frame();expect(m.b.getLoci()).toHaveLength(2);
    const hs=m.x.panes[1].head!.querySelectorAll('button');(hs[hs.length-1] as HTMLElement).click();await frame();expect(m.b.getLoci()).toHaveLength(1);
    m.btn('Open mate').click();await frame();expect(m.b.getLoci()).toHaveLength(2);expect(sr(m)).not.toContain('lies in region');
  });
});
