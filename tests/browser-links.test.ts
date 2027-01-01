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
import {LINK_MAX,linkIndex,mateLinks,type LinkCol} from '../src/browser/draw/alignment';
import {crossPass} from '../src/browser/draw/links';
import {layoutReads} from '../src/browser/data/alignment';
import type {TrackView} from '../src/browser/track-view';
import {mkb} from './bam-helpers';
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

describe('read links',()=>{
  interface LR{s:number;e:number;f?:number;mref?:number;mpos?:number;name?:string;row?:number}
  interface LO{contig:string;left:number;start:number;end:number;tid?:number;sa?:{read:number[];ctg:number[];pos:number[];names:string[]};fit?:number}
  const NM=['chrA','chrB','chrC'];
  const lcol=(reads:LR[],o:LO):LinkCol=>{
    const b=mkb(reads.map((r,i)=>({start:r.s,cigar:`${r.e-r.s}M`,flag:r.f??0,mref:r.mref,mpos:r.mpos,name:r.name??'r'+i})));
    const d={type:'alignment',tid:o.tid??0,batch:b,layout:{idx:Uint32Array.from(reads,(_,i)=>i),row:Int32Array.from(reads,(r,i)=>r.row??i),rows:Math.max(1,...reads.map((r,i)=>(r.row??i)+1))},...(o.sa?{sa:{read:Uint32Array.from(o.sa.read),ctg:Uint16Array.from(o.sa.ctg),pos:Int32Array.from(o.sa.pos),names:o.sa.names}}:{})} as unknown as AlignmentData;
    return {d,v:{contig:o.contig,start:o.start,end:o.end,width:400},left:o.left,rg:{rt:88,pitch:11,px:10,fit:o.fit??10}};
  };
  const A=(r:LR[]=[],o:Partial<LO>={})=>lcol(r,{contig:'chrA',left:0,start:0,end:2000,tid:0,...o}),B=(r:LR[]=[],o:Partial<LO>={})=>lcol(r,{contig:'chrB',left:408,start:4000,end:6000,tid:1,...o}),C2=(r:LR[]=[],o:Partial<LO>={})=>lcol(r,{contig:'chrA',left:816,start:10000,end:12000,tid:0,...o});
  const run=(cs:(LinkCol|undefined)[],active=0,names:readonly string[]|undefined=NM,col=c)=>{const p=new Rec(),r=mateLinks(p,cs,names,col,active);return {p,r,ls:p.lines.map(({k:_k,...l})=>l)};};
  const M=(n:number,o:{name?:string;mref:number;mpos:number;f?:number;at?:number})=>Array.from({length:n},(_,i)=>({s:(o.at??100)+i,e:(o.at??100)+50+i,f:o.f??1,row:i%10,name:`${o.name??'a'}${i}`,mref:o.mref,mpos:o.mpos+i}));
  it('a mate in another column draws one 1 px --ak-muted line; an SA segment a dash [3, 3] line',()=>{
    const m={s:1000,e:1100,f:65,mref:1,mpos:5000,row:0},x=run([A([m,{...m,f:9,row:1},{...m,f:321,row:2}]),B(),C2()]);
    expect(x.ls).toEqual([{x1:220,y1:93,x2:608,y2:93,stroke:c.muted,w:1,dash:undefined}]);expect(x.r).toEqual({mate:1,split:0,cut:0});
    const y=run([A([{s:1000,e:1100,f:0,row:0}],{sa:{read:[0],ctg:[0],pos:[5000],names:['chrB']}}),B(),C2()]);
    expect(y.ls).toEqual([{x1:220,y1:93,x2:608,y2:93,stroke:c.muted,w:1,dash:[3,3]}]);expect(y.r).toEqual({mate:0,split:1,cut:0});
  });
  it('a link starts inside its source column when the read runs past the view edge (review 2)',()=>{
    const r=run([A([{s:1900,e:2100,f:65,mref:1,mpos:5000,row:0}]),B()]);expect(r.ls.map(l=>l.x1)).toEqual([400]);
    const l=run([A(),B([{s:3900,e:4100,f:65,mref:0,mpos:500,row:0}])],1);expect(l.ls.map(x=>x.x1)).toEqual([408]);
    const far=run([A([{s:1900,e:25000,f:65,mref:1,mpos:5000,row:0}]),B()]);expect(far.ls.map(x=>x.x1)).toEqual([400]);
  });
  it('a target in the own column draws no link, with pairs on or off',()=>{
    const m={s:1000,e:1100,f:65,mref:0,mpos:1500,row:0};
    expect(run([A([m]),B()]).ls).toHaveLength(0);
    for(const pairs of [true,false]){
      const a=A([m]),b=B(),p=new Rec(),rg=a.rg,x=crossPass(p,[a,b].map(z=>({d:z.d,v:z.v,left:z.left,q:{pairs} as DrawOpts,r:{hidden:0,hits:[],legend:[],rg}})),200,undefined,c,0,NM);
      expect([p.lines.length,x.links]).toEqual([0,0]);
    }
  });
  it('a target held by the own column draws no link to an earlier overlapping column of the same contig',()=>{
    const m={s:1200,e:1300,f:65,mref:0,mpos:1500,row:0},o=(r:LR[])=>lcol(r,{contig:'chrA',left:408,start:1000,end:3000,tid:0});
    expect(run([A(),o([m])],0).ls).toHaveLength(0);expect(run([A(),o([m])],1).ls).toHaveLength(0);
    expect(run([A(),o([{...m,mpos:500}])],1).ls).toHaveLength(1);
  });
  it('a source overlaps its own column view and sits in a row under fit',()=>{
    const m={s:2500,e:2600,f:65,mref:1,mpos:5000,row:0};
    expect(run([A([m]),B()]).ls).toHaveLength(0);
    expect(run([A([{...m,s:1000,e:1100,row:10}],{fit:10}),B()]).ls).toHaveLength(0);expect(run([A([{...m,s:1000,e:1100,row:9}]),B()]).ls).toHaveLength(1);
  });
  it('the row match takes the read of equal start and name among 2 pairs at one start',()=>{
    const src={s:1000,e:1100,f:65,mref:1,mpos:5000,name:'ZZ_READ_B',row:0},t=(name:string,row:number)=>({s:5000,e:5050,f:129,mref:0,mpos:1000,name,row});
    expect(run([A([src]),B([t('ZZ_READ_A',2),t('ZZ_READ_B',3)])]).ls[0].y2).toBe(126);
  });
  it('an SA link ends on the same read row',()=>{
    const src={s:1000,e:1100,f:0,name:'sp',row:0};
    const x=run([A([src],{sa:{read:[0],ctg:[0],pos:[5000],names:['chrB']}}),B([{s:5000,e:5050,name:'other',row:3},{s:5000,e:5050,name:'sp',row:4,f:2048}])]);
    expect(x.ls[0].y2).toBe(137);expect(x.ls[0].dash).toEqual([3,3]);
  });
  it('a drawn link marks its target, so each pair draws once',()=>{
    const a={s:1000,e:1100,f:65,mref:1,mpos:5000,name:'p1',row:0},b={s:5000,e:5100,f:129,mref:0,mpos:1000,name:'p1',row:0};
    for(const act of [0,1]){const x=run([A([a]),B([b])],act);expect([x.ls.length,x.r]).toEqual([1,{mate:1,split:0,cut:0}]);}
    const y=run([B([b],{left:0}),A([a],{left:408})],0);expect([y.ls.length,y.r.cut]).toEqual([1,0]);
  });
  it('a later frame on the same data draws the same lines, and a column with new data finds its own target row',()=>{
    const src={s:1000,e:1100,f:65,mref:1,mpos:5000,name:'p1',row:0},mt=(row:number)=>({s:5000,e:5050,f:129,mref:0,mpos:1000,name:'p1',row}),zz={s:5000,e:5050,name:'zz',row:1},a=A([src]),b=B([mt(2)]);
    for(const act of [0,1,0]){const x=run([a,b],act),y=run([a,b],act);expect([y.ls,y.r]).toEqual([x.ls,x.r]);expect(x.ls.map(l=>[l.y1,l.y2])).toEqual([act?[115,93]:[93,115]]);}
    expect(run([a,B([zz,mt(4)])]).ls.map(l=>l.y2)).toEqual([137]);expect(run([a,B([zz])]).ls.map(l=>l.y2)).toEqual([93]);
  });
  it('the 4 ranks fill the 500 cap in order, and the note counts each pair once',()=>{
    const cs=()=>[A(M(300,{mref:1,mpos:4500})),B(M(300,{name:'b',mref:0,mpos:10500,at:4100})),C2([...M(100,{name:'c',mref:0,mpos:500,at:10100}),...M(50,{name:'d',f:3,mref:0,mpos:600,at:10300})])];
    const x=run(cs(),0);expect(x.r).toEqual({mate:500,split:0,cut:250});
    expect(x.ls.slice(0,300).every(l=>l.x1<408)).toBe(true);expect(x.ls.slice(300).every(l=>l.x1>=408&&l.x1<=816)).toBe(true);
    const y=run(cs(),1);expect(y.r).toEqual({mate:500,split:0,cut:250});expect(y.ls.slice(0,300).every(l=>l.x1>=408&&l.x1<=816)).toBe(true);
    const z=run([A([]),lcol(M(1,{name:'p',mref:0,mpos:500,at:10100}),{contig:'chrA',left:408,start:10000,end:12000,tid:0}),lcol(M(1,{name:'q',mref:0,mpos:10500,at:4100}),{contig:'chrB',left:816,start:4000,end:6000,tid:1})],0);
    expect(z.ls).toHaveLength(2);expect(z.ls[0].x1).toBeGreaterThanOrEqual(816);expect(z.ls[1].x1).toBeLessThan(816);
  });
  it('no target row: the line ends at the target x at the source row height',()=>{
    const x=run([A([{s:1000,e:1100,f:65,mref:1,mpos:5000,row:3}]),B([{s:5100,e:5150,row:0,name:'zz'}])]);expect(x.ls).toHaveLength(1);expect(x.ls[0].y2).toBe(x.ls[0].y1);expect(x.ls[0].y1).toBe(88+33+5);
  });
  it('no link from or to a column in Coverage only or past 1 Mb',()=>{
    const m={s:1000,e:1100,f:65,mref:1,mpos:5000,row:0};
    expect(run([A([m]),undefined,C2()]).r).toEqual({mate:0,split:0,cut:0});expect(run([undefined,B([{s:5000,e:5100,f:129,mref:0,mpos:1000,row:0}])]).r).toEqual({mate:0,split:0,cut:0});
  });
  it('a BAM whose header lists chrB first links to the right column (Review Focus 3)',()=>{
    const m={s:1000,e:1100,f:65,mref:0,mpos:5000,row:0};
    expect(run([A([m]),B()],0,['chrB','chrA']).ls.map(l=>l.x2)).toEqual([608]);
    expect(run([A([m]),B()],0,['chrA','chrB']).r).toEqual({mate:0,split:0,cut:0});
    expect(run([A([m],{tid:1}),B([],{tid:0})],0,['chrB','chrA']).ls.map(l=>l.x2)).toEqual([608]);
    expect(run([A([m]),B()],0,undefined).r).toEqual({mate:0,split:0,cut:0});
  });
  it(', and . at the cap refill links from the new active column and recount',()=>{
    const cs=()=>[A(M(600,{mref:1,mpos:4500})),B(M(300,{name:'b',mref:0,mpos:500,at:4100}))],x=run(cs(),0),y=run(cs(),1);
    expect(x.r).toEqual({mate:500,split:0,cut:400});expect(x.ls[0].x1).toBeLessThan(408);
    expect(y.r).toEqual({mate:500,split:0,cut:400});expect(y.ls.slice(0,300).every(l=>l.x1>=408)).toBe(true);
  });
  it('a light to dark theme switch redraws links in the dark --ak-muted',()=>{
    const dark={...c,muted:'dark '+c.muted},cs=()=>[A([{s:1000,e:1100,f:65,mref:1,mpos:5000,row:0}]),B()];
    expect(run(cs(),0,NM,c).ls[0].stroke).toBe(c.muted);expect(run(cs(),0,NM,dark).ls[0].stroke).toBe('dark '+c.muted);
  });
  it('mateLinks:false draws no link, and 1 region draws none',()=>{
    const m={s:1000,e:1100,f:65,mref:1,mpos:5000,row:0},pass=(o:DrawOpts)=>{const a=A([m]),b=B(),p=new Rec(),x=crossPass(p,[a,b].map(z=>({d:z.d,v:z.v,left:z.left,q:o,r:{hidden:0,hits:[],legend:[],rg:z.rg}})),200,undefined,c,0,NM);return [p.lines.length,x.links,x.mate];};
    expect(pass({})).toEqual([1,1,1]);expect(pass({mateLinks:false})).toEqual([0,0,0]);
  });
});
describe('read links on screen',()=>{
  const SPL='chrA:4,001-6,000 chrB:11,001-13,000',strokes:{s:string;dash:string;w:number}[]=[];
  const recCtx=()=>{const t:Record<string,unknown>={};let dash:number[]=[];return new Proxy(t,{get:(o,k:string)=>k in o?o[k]:k==='measureText'?(s:string)=>({width:s.length*6}):k==='setLineDash'?(d:number[])=>{dash=d;}:k==='stroke'?()=>{strokes.push({s:String(o.strokeStyle),dash:dash.join(','),w:+(o.lineWidth as number)});}:()=>{},set:(o,k:string,v)=>{o[k]=v;return true;}});};
  const spl=async(file='split/reads.bam',extra:BrowserConfig={})=>{
    files={...files,'sref.fa':'split/ref.fa','sref.fa.fai':'split/ref.fa.fai','sp.bam':file,'sp.bam.bai':file+'.bai','chrom.sizes':'split/ref.fa.fai'};
    const m=await mk({assembly:{sequence:H+'sref.fa'},tracks:[{url:H+'sp.bam',name:'Reads'}],locus:SPL,...extra}),tv=(m.b as unknown as {tracks:TrackView[]}).tracks.find(t=>t.name==='Reads')!;
    return {...m,tv,x:m.b as unknown as {active:number;setTheme(t:string):void;root:HTMLElement}};
  };
  const lnk=()=>strokes.filter(x=>x.w===1&&(x.dash===''||x.dash==='3,3'));
  it('each legend key shows only when its kind drew, and the dash swatch draws',async()=>{
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>recCtx() as never);
    const m=await spl();await until(()=>m.tv.cross&&m.tv.cross.mate>0&&m.tv.cross.split>0);
    const lab=m.tv.legend(c).map(k=>typeof k==='string'?k:k.label);expect(lab).toContain('mate link');expect(lab).toContain('split read link');
    await until(()=>m.root.querySelector('[data-tag][data-mark=dash]'));const sp=m.root.querySelector('[data-tag][data-mark=dash]')!;expect(sp.textContent).toContain('split read link');
    expect(m.root.querySelector('[data-tag][data-mark=line]')!.textContent).toContain('mate link');
    m.tv.cross={...m.tv.cross!,mate:0,split:0};expect(m.tv.legend(c).map(k=>typeof k==='string'?k:k.label)).not.toContain('mate link');
    expect(m.tv.legend(c).map(k=>typeof k==='string'?k:k.label)).not.toContain('split read link');
  });
  it('a BAM with chrB first in its header draws the same links as reads.bam (Review Focus 3)',async()=>{
    const a=await spl();await until(()=>a.tv.cross&&a.tv.cross.mate>0);const n=[a.tv.cross!.mate,a.tv.cross!.split];a.b.destroy();a.el.remove();made=[];
    const r=await spl('split/rev.bam');await until(()=>r.tv.cross&&r.tv.cross.mate>0);expect([r.tv.cross!.mate,r.tv.cross!.split]).toEqual(n);
  });
  it('mateLinks:false and 1 region give no links',async()=>{
    const m=await spl('split/reads.bam',{tracks:[{url:H+'sp.bam',name:'Reads',mateLinks:false}]});expect(m.tv.cross?.links).toBe(0);
    const o=await spl('split/reads.bam',{locus:'chrA:4,001-6,000'});expect(o.tv.cross).toBeUndefined();
  });
  it('a light to dark theme switch redraws links in the dark --ak-muted with no fetch',async()=>{
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>recCtx() as never);
    const m=await spl();await until(()=>m.tv.cross&&m.tv.cross.split>0);const f=vi.spyOn(BrowserWorker.prototype,'fetch'),n=f.mock.calls.length;
    strokes.length=0;m.x.root.style.setProperty('--ak-muted','#112233');m.x.setTheme('dark');await until(()=>strokes.some(x=>x.dash==='3,3'&&x.s==='#112233'));
    expect(f.mock.calls.length).toBe(n);
  });
  it(', and . refill links from the new active column, start no fetch, and keep the note (Review Focus 5)',async()=>{
    const REAL=BrowserWorker.prototype.fetch;
    vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(async function(this:BrowserWorker,...a:Parameters<BrowserWorker['fetch']>){
      const d=await REAL.apply(this,a);
      if(d.type==='alignment'&&!d.zoom&&a[0].contig==='chrA'){
        const b=mkb(Array.from({length:600},(_,i)=>({start:4010+i*3,cigar:'30M',flag:1,mref:1,mpos:12000+i%900,name:'s'+i}))),idx=Uint32Array.from({length:600},(_,i)=>i);
        return {...d,batch:b,layout:layoutReads(b,idx,undefined,d.start),keep:undefined,sa:undefined} as AlignmentData;
      }
      return d;
    } as never);
    const m=await spl();await until(()=>m.tv.cross&&m.tv.cross.linksCut>0);const cut=m.tv.cross!.linksCut,f=vi.spyOn(BrowserWorker.prototype,'fetch'),n=f.mock.calls.length;
    const note=()=>[...m.root.querySelectorAll('[data-note]')].map(x=>x.textContent).join('|');
    await until(()=>note().includes(`${cut} read ${cut===1?'link':'links'} not drawn: 500 draw per track`));
    m.root.dispatchEvent(new KeyboardEvent('keydown',{key:'.',bubbles:true}));await frame();await frame();
    expect(m.x.active).toBe(1);expect(f.mock.calls.length).toBe(n);expect(m.tv.cross!.linksCut).toBeGreaterThan(0);expect(note()).toContain('read links not drawn: 500 draw per track');
  });
});
