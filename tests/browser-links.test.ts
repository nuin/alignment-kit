// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
import {LIGHT as c} from '../src/browser/colors';
import type {AlignmentData,Coverage} from '../src/browser/data/types';
import {LINK_MAX,linkIndex} from '../src/browser/draw/alignment';
import {drawTrack,type DrawOpts,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/',VCF=['##fileformat=VCFv4.2','##contig=<ID=chr1,length=40000>','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO','chr1\t3001\tsnv1\tC\tT\t.\tPASS\t.','chr1\t6000\tins1\tA\tAGGG\t.\tPASS\t.','chr1\t9000\tdel1\tACGTACGTACGTACG\tA\t.\tPASS\t.',''].join('\n');
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai','chrom.sizes':'chrom.sizes','v.vcf':te.encode(VCF)};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},SNV='chr1:2,901-3,100',INS='chr1:5,901-6,100',DEL='chr1:8,901-9,100';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!,body=(name='Reads')=>track(name).querySelector('.ak-body')!;
  const states:BrowserState[]=[];b.on('state',s=>states.push(s));
  /** The state of the track named `name`. */
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const live=()=>$('div.ak-sr[aria-live=polite]')!.textContent!;
  /** Waits for the fetch of the view to settle. */
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  await settle(track()?'Reads':'Sequence');
  return {b,el,root,$,$$,track,sub,body,states,st,live,settle,open};
}

const ONE='chr1:2,901-3,100',TWO='chr1:2,901-3,100 chr1:5,901-6,100',LINK='Link reads across regions';
const rowsOf=(menu:HTMLElement)=>[...menu.querySelectorAll('[role=radiogroup],[role=checkbox],input,button:not([role])')].map(x=>x.getAttribute('aria-label')??x.textContent);
const chk=(menu:HTMLElement)=>[...menu.querySelectorAll<HTMLElement>('[role=checkbox]')].find(x=>(x.getAttribute('aria-label')??x.textContent)===LINK)!;
const closeMenu=async(m:{b:GenomeBrowser;root:HTMLElement})=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));m.root.querySelector<HTMLElement>('[role=dialog]')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await frame();await frame();};

describe('mateLinks option',()=>{
  it('TrackView drops a non-boolean mateLinks',async()=>{
    const a=await mk({tracks:[{...rdt,mateLinks:'no' as never}],locus:SNV});expect('mateLinks' in a.st()).toBe(false);
    const b=await mk({tracks:[{...rdt,mateLinks:false}],locus:SNV});expect(b.st().mateLinks).toBe(false);
  });
  it('the menu holds no Link reads row at 1 region, and the 3 order pins pass unchanged',async()=>{
    const m=await mk({tracks:[rdt],locus:ONE}),rows=rowsOf(await m.open());
    expect(rows).not.toContain(LINK);const i=rows.indexOf('View as pairs');
    expect(rows.slice(i,i+5)).toEqual(['View as pairs','Shade by base quality','Show junctions','Read height','Hide secondary reads']);
  });
  it('at 2 regions the check sits right after Shade by base quality',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO}),menu=await m.open(),rows=rowsOf(menu);
    expect(rows.indexOf(LINK)).toBe(rows.indexOf('Shade by base quality')+1);expect(chk(menu).getAttribute('aria-checked')).toBe('true');
  });
  it('the check writes mateLinks:false, deletes the key when on, and refetches each alignment column',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO}),f=vi.spyOn(BrowserWorker.prototype,'fetch'),n0=f.mock.calls.length,menu=await m.open();
    chk(menu).click();await m.settle();
    expect(m.st().mateLinks).toBe(false);expect(chk(menu).getAttribute('aria-checked')).toBe('false');expect(f.mock.calls.length-n0).toBe(2);
    chk(menu).click();await m.settle();
    expect('mateLinks' in m.st()).toBe(false);expect(f.mock.calls.length-n0).toBe(4);
  });
  it('mateLinks:false survives a close to 1 region and a reopen to 2: row hidden, then unchecked, key kept (Review Focus 4)',async()=>{
    const m=await mk({tracks:[rdt],locus:TWO});let menu=await m.open();
    chk(menu).click();await m.settle();await closeMenu(m);
    m.root.querySelector<HTMLElement>('[aria-label="Close region 2"]')!.click();await until(()=>m.b.getState().locus.split(' ').length===1);await m.settle();
    menu=await m.open();expect(rowsOf(menu)).not.toContain(LINK);expect(m.st().mateLinks).toBe(false);await closeMenu(m);
    m.b.setState({...m.b.getState(),locus:TWO});await m.settle();
    menu=await m.open();expect(chk(menu).getAttribute('aria-checked')).toBe('false');expect(m.st().mateLinks).toBe(false);
  });
});
type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'line';x1:number;y1:number;x2:number;y2:number;stroke:string;w?:number;dash?:number[]}|{k:'path';pts:number[];stroke:string|null;fill:string|null;a?:number;w?:number}|{k:'text';s:string;x:number;y:number;o:TextOpts}|{k:'pixels';x:number;y:number;w:number;h:number;cols:number;rows:number;rgba:Uint8ClampedArray}|{k:'curve';x1:number;y1:number;cx:number;cy:number;x2:number;y2:number;stroke:string;width?:number;dash?:number[]}|{k:'curves';n:number;stroke:string;width?:number;dash?:number[]};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,w?:number,dash?:number[]){this.calls.push({k:'line',x1,y1,x2,y2,stroke,w,dash});}
  curve(x1:number,y1:number,cx:number,cy:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]){this.calls.push({k:'curve',x1,y1,cx,cy,x2,y2,stroke,width,dash});}
  /** Records the batch, then each of its curves as a `curve` call. */
  curves(q:number[],stroke:string,width?:number,dash?:number[]){this.calls.push({k:'curves',n:q.length/6,stroke,width,dash});for(let i=0;i<q.length;i+=6)this.curve(q[i],q[i+1],q[i+2],q[i+3],q[i+4],q[i+5],stroke,width,dash);}
  path(pts:number[],stroke:string|null,fill:string|null,a?:number,w?:number){this.calls.push({k:'path',pts,stroke,fill,a,w});}
  text(s:string,x:number,y:number,o:TextOpts){this.calls.push({k:'text',s,x,y,o});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray){this.calls.push({k:'pixels',x,y,w,h,cols,rows,rgba});}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
  get paths(){return this.calls.filter((q):q is Extract<Call,{k:'path'}>=>q.k==='path');}
  get texts(){return this.calls.filter((q):q is Extract<Call,{k:'text'}>=>q.k==='text');}
  get lines(){return this.calls.filter((q):q is Extract<Call,{k:'line'}>=>q.k==='line');}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
const none=()=>({read:new Uint32Array(0),pos:new Int32Array(0),len:new Int32Array(0)});
interface Rd{s:number;e:number;f?:number;q?:number;row?:number;mr?:number;mp?:number;tl?:number}
function aln(reads:Rd[],o:{mate?:number[];stub?:number[];n?:number;rows?:number}={}):AlignmentData{
  const n=o.n??100,cov:Coverage={start:0,depth:new Uint32Array(n).fill(10),counts:new Uint32Array(4*n),ins:new Uint32Array(n),del:new Uint32Array(n),shared:new Uint8Array(n),insAt:new Int32Array(0),insLen:new Uint16Array(0)};
  return {type:'alignment',start:0,end:n,truncated:false,tid:0,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},cov,batch:{n:reads.length,start:Int32Array.from(reads,x=>x.s),end:Int32Array.from(reads,x=>x.e),flag:Uint16Array.from(reads,x=>x.f??0),mapq:Uint8Array.from(reads,x=>x.q??60),mateRef:Int32Array.from(reads,x=>x.mr??-1),matePos:Int32Array.from(reads,x=>x.mp??-1),tlen:Int32Array.from(reads,x=>x.tl??0)} as never,
    layout:{idx:Uint32Array.from(reads,(_,i)=>i),row:Int32Array.from(reads,(x,i)=>x.row??i),rows:o.rows??reads.length,mm:{read:new Uint32Array(0),pos:new Int32Array(0),base:new Uint8Array(0),q:new Uint8Array(0)},ins:none(),del:none(),clip:none(),skip:none(),
      ...(o.mate?{mate:Int32Array.from(o.mate),stub:Int8Array.from(o.stub??o.mate.map(()=>0))}:{})}};
}
const draw=(d:AlignmentData,v:ViewWindow,h=200,o:DrawOpts={})=>{const p=new Rec(),r=drawTrack(p,d,v,h,o,c);return {p,r};};
const v7=win(0,100,700);

describe('read-link index',()=>{
  const names=['chrA','chrB','chrC'],ks=(d:AlignmentData,n:readonly string[]|undefined=names)=>linkIndex(d,n).rank.map(x=>[...x.k]);
  it('rg is set in a reads view and unset in Coverage only and past 1 Mb',()=>{
    expect(draw(aln([{s:10,e:30}]),v7).r.rg).toEqual({rt:48,pitch:12,px:10,fit:1});
    expect(draw(aln([{s:10,e:30}]),v7,200,{mode:'density'}).r.rg).toBeUndefined();
    expect(draw({...aln([{s:10,e:30}]),zoom:true},v7).r.rg).toBeUndefined();
  });
  it('a read with 0x1, without 0x8, 0x100, 0x400 and 0x800 (mask 0xd08), and mateRef >= 0 is a mate candidate',()=>{
    const d=aln([{s:10,e:30,f:1,mr:1,mp:500},{s:10,e:30,f:1|8,mr:1},{s:10,e:30,f:1|0x100,mr:1},{s:10,e:30,f:1|0x400,mr:1},{s:10,e:30,f:1|0x800,mr:1},{s:10,e:30,f:0,mr:1},{s:10,e:30,f:1,mr:-1},{s:10,e:30,f:1,mr:1,row:-1}]);
    expect(linkIndex(d,names).rank.flatMap(x=>[...x.k])).toEqual([0]);
    expect(linkIndex(d,undefined).rank.map(x=>x.k.length)).toEqual([0,0,0]);
  });
  it('each SA segment of a read without 0x100 is a candidate',()=>{
    const d=aln([{s:10,e:30,f:0},{s:10,e:30,f:0x100}]);
    d.sa={read:Uint32Array.of(0,1),ctg:Uint16Array.of(1,0),pos:Int32Array.of(700,5),names:['chrA','chrB']};
    const x=linkIndex(d,names),r=x.rank[0];
    expect([...r.k]).toEqual([0]);expect([...r.sa]).toEqual([1]);expect(x.cn[r.ctg[0]]).toBe('B');expect(r.pos[0]).toBe(700);
  });
  it('cross-contig mates and SA go to rank 2, same-contig pairs without 0x2 to rank 3, the rest to rank 4',()=>{
    const d=aln([{s:10,e:30,f:1,mr:1,mp:50},{s:10,e:30,f:1,mr:0,mp:900},{s:10,e:30,f:3,mr:0,mp:800}]);
    d.sa={read:Uint32Array.of(1),ctg:Uint16Array.of(1),pos:Int32Array.of(900),names:['chrA','chrB']};
    expect(ks(d)).toEqual([[0,1],[1],[2]]);expect([...linkIndex(d,names).rank[0].sa]).toEqual([0,1]);
  });
  it('each list is sorted by target contig and position',()=>{
    const m:[number,number][]=[[2,50],[1,900],[1,20],[2,10],[1,20]],d=aln(m.map(([mr,mp])=>({s:10,e:30,f:1,mr,mp}))),x=linkIndex(d,names),r=x.rank[0];
    expect(x.cn).toEqual(['B','C']);expect([...r.k]).toEqual([2,4,1,3,0]);expect([...r.pos]).toEqual([20,20,900,10,50]);expect([...r.ctg]).toEqual([0,0,0,1,1]);
  });
  it('the index is built once per AlignmentData',()=>{
    const d=aln([{s:10,e:30,f:1,mr:1,mp:50}]);
    expect(linkIndex(d,names)).toBe(linkIndex(d,names));expect(linkIndex(aln([{s:10,e:30,f:1,mr:1,mp:50}]),names)).not.toBe(linkIndex(d,names));expect(LINK_MAX).toBe(500);
  });
});
