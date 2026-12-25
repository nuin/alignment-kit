// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import type {ReadBatch} from '../src/formats/bam';
import {parseTagFilter} from '../src/formats/tags';
import {LIGHT as c,LIGHT} from '../src/browser/colors';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {coverage,junctions,keepReads,layoutReads} from '../src/browser/data/alignment';
import type {AlignmentData,Junctions} from '../src/browser/data/types';
import {arc,bandOn} from '../src/browser/draw/alignment';
import {TrackHost} from '../src/browser/host';
import {transferList,type FetchJob} from '../src/browser/host-util';
import {drawGlyph,drawTrack,lastHit,type DrawOpts,type Hit,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {cleanState,readHash,STATE_KEYS,writeHash} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const OPS='MIDNSHP=X';
interface R{start:number;cigar:string;flag?:number;mapq?:number;name?:string;tags?:string[]}
/** A ReadBatch from SAM-like fields; `tags` are `XS:A:+` or `HP:C:1` specs. */
const mkb=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],nm:number[]=[],tg:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;
    sq.push(...te.encode('C'.repeat(q)));nm.push(...te.encode(r.name??'r'+i));
    for(const t of r.tags??[]){const [k,ty,v]=t.split(':');tg.push(k.charCodeAt(0),k.charCodeAt(1),ty.charCodeAt(0),ty==='A'?v.charCodeAt(0):+v);}
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;b.tagOff[i+1]=tg.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:new Uint8Array(sq.length).fill(255),names:Uint8Array.from(nm),tags:Uint8Array.from(tg)};
};
const NOF={hideSecondary:false,hideSupplementary:false,minMapq:0},all=(b:ReadBatch)=>keepReads(b,NOF);
const arr=(j:Junctions)=>({start:[...j.start],end:[...j.end],count:[...j.count],strand:[...j.strand]});
const rep=(n:number,r:R):R[]=>Array.from({length:n},()=>({...r}));
// From start 0: 3 reads over 10-110 with XS:A:+ and 1 with no tag, 2 reads over 10-60 with TS:A:-.
const hand=():R[]=>[...rep(3,{start:0,cigar:'10M100N10M',tags:['XS:A:+']}),{start:0,cigar:'10M100N10M'},...rep(2,{start:0,cigar:'10M50N10M',tags:['TS:A:-']})];

describe('junctions: counts',()=>{
  it('counts junctions against hand-built batches',()=>{
    const b=mkb(hand());expect(arr(junctions(b,all(b)))).toEqual({start:[10,10],end:[60,110],count:[2,4],strand:[2,1]});
    // One read that says the other strand makes the entry `?`.
    const m=mkb([...hand(),{start:0,cigar:'10M100N10M',tags:['XS:A:-']}]);expect(arr(junctions(m,all(m)))).toEqual({start:[10,10],end:[60,110],count:[2,5],strand:[2,0]});
    // No tag at all is `?`; an XS that is a number (an alignment score) says nothing; 2 N operations of one read are 2 entries.
    const t=mkb([{start:5,cigar:'5M10N5M20N5M'},{start:5,cigar:'5M10N5M',tags:['XS:C:43']},{start:0,cigar:'30M'}]);expect(arr(junctions(t,all(t)))).toEqual({start:[10,25],end:[20,45],count:[2,1],strand:[0,0]});
    // A number in XS (the second-best score of BWA-style aligners) does not hide a TS strand.
    const u=mkb([{start:5,cigar:'5M10N5M',tags:['XS:C:5','TS:A:+']}]);expect(arr(junctions(u,all(u))).strand).toEqual([1]);
    expect(arr(junctions(mkb([{start:0,cigar:'30M'}]),Uint32Array.of(0)))).toEqual({start:[],end:[],count:[],strand:[]});
    const j=junctions(b,all(b));expect(j.start).toBeInstanceOf(Int32Array);expect(j.end).toBeInstanceOf(Int32Array);expect(j.count).toBeInstanceOf(Uint32Array);expect(j.strand).toBeInstanceOf(Uint8Array);
  });
  it('only the reads of keep count',()=>{
    const b=mkb(hand());expect(arr(junctions(b,Uint32Array.of(0,4)))).toEqual({start:[10,10],end:[60,110],count:[1,1],strand:[2,1]});expect(junctions(b,new Uint32Array(0)).start).toHaveLength(0);
  });
  it('with a window, an entry outside it is left out, because only reads that reach the window were read',()=>{
    const b=mkb(hand());expect(arr(junctions(b,all(b),60,200))).toEqual({start:[10],end:[110],count:[4],strand:[1]});expect(junctions(b,all(b),110,200).start).toHaveLength(0);expect(junctions(b,all(b),0,10).start).toHaveLength(0);expect(junctions(b,all(b),0,11).start).toHaveLength(2);
  });
  it('follows the filters: filterTag and minMapq lower the junction counts as they lower depth',()=>{
    const b=mkb([...rep(3,{start:0,cigar:'10M100N10M',tags:['XS:A:+']}),...rep(2,{start:0,cigar:'10M100N10M',mapq:5}),...rep(2,{start:0,cigar:'10M50N10M',tags:['TS:A:-'],flag:256})]);
    const of=(f:Partial<typeof NOF>&{tag?:ReturnType<typeof parseTagFilter>})=>{const k=keepReads(b,{...NOF,...f});return {j:arr(junctions(b,k)),depth:coverage(b,k,0,120).depth[5]};};
    expect(of({})).toEqual({j:{start:[10,10],end:[60,110],count:[2,5],strand:[2,1]},depth:7});
    expect(of({minMapq:10})).toEqual({j:{start:[10,10],end:[60,110],count:[2,3],strand:[2,1]},depth:5});
    expect(of({tag:parseTagFilter('XS:+')})).toEqual({j:{start:[10],end:[110],count:[3],strand:[1]},depth:3});
    expect(of({hideSecondary:true})).toEqual({j:{start:[10],end:[110],count:[5],strand:[1]},depth:5});
  });
  it('arc gives 1 px and 10 px for 1 read and 4 px and 36 px for the largest count',()=>{
    expect(arc(1,41)).toEqual({w:1,h:10});expect(arc(41,41)).toEqual({w:4,h:36});expect(arc(1,1)).toEqual({w:1,h:10});
    const m=arc(12,41);expect(m.w).toBeGreaterThan(1);expect(m.w).toBeLessThan(4);expect(m.h).toBeCloseTo(10+26*Math.log(12)/Math.log(41));
    // 2 reads are the largest count of a window: the full size.
    expect(arc(2,2)).toEqual({w:4,h:36});
  });
});

type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'line';x1:number;y1:number;x2:number;y2:number;stroke:string;w?:number;dash?:number[]}|{k:'path';pts:number[];stroke:string|null;fill:string|null;a?:number;w?:number}|{k:'text';s:string;x:number;y:number;o:TextOpts};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string,w?:number,dash?:number[]){this.calls.push({k:'line',x1,y1,x2,y2,stroke,w,dash});}
  path(pts:number[],stroke:string|null,fill:string|null,a?:number,w?:number){this.calls.push({k:'path',pts,stroke,fill,a,w});}
  text(s:string,x:number,y:number,o:TextOpts){this.calls.push({k:'text',s,x,y,o});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(){}
  curve(){}curves(){}
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
  get paths(){return this.calls.filter((q):q is Extract<Call,{k:'path'}>=>q.k==='path');}
  get texts(){return this.calls.filter((q):q is Extract<Call,{k:'text'}>=>q.k==='text');}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
/** The data of a window over `b` as `readData` builds it. */
function dat(b:ReadBatch,start=0,end=200):AlignmentData{
  const keep=all(b);return {type:'alignment',start,end,truncated:false,tid:0,cov:coverage(b,keep,start,end),layout:layoutReads(b,keep,undefined,start),batch:b,keep,junctions:junctions(b,keep,start,end)};
}
const draw=(d:AlignmentData,v:ViewWindow,h=400,o:DrawOpts={})=>{const p=new Rec();return {p,r:drawTrack(p,d,v,h,o,c)};};
// 4 px per base.
const v4=win(0,200,800);
/** The arcs of a drawing: the open paths of 17 points. */
const arcs=(p:Rec)=>p.paths.filter(q=>q.fill===null&&q.pts.length===34);
const readY=(r:{hits:Hit[]})=>Math.min(...r.hits.filter(x=>/^\d+$/.test(x.key)).map(x=>x.y));
const jkeys=(r:{hits:Hit[]})=>[...new Set(r.hits.map(x=>x.key).filter(k=>k[0]==='j'))];

describe('junctions: the band',()=>{
  const b=mkb([...hand(),{start:150,cigar:'10M5N10M'},{start:120,cigar:'10M6N10M',tags:['XS:A:+']}]),d=dat(b),plain=dat(mkb([{start:0,cigar:'50M'},{start:20,cigar:'50M',flag:16}]));
  it('Auto shows the 40 px band only when the fetched window holds a junction, on always and off never',()=>{
    expect(arr(d.junctions)).toEqual({start:[10,10,130,160],end:[60,110,136,165],count:[2,4,1,1],strand:[2,1,1,0]});
    expect(bandOn({},d)).toBe(true);expect(bandOn({},plain)).toBe(false);expect(bandOn({junctions:'on'},plain)).toBe(true);expect(bandOn({junctions:'off'},d)).toBe(false);expect(bandOn({junctions:'on'},undefined)).toBe(true);expect(bandOn({},undefined)).toBe(false);
    // The reads start 40 px lower when it shows.
    expect(readY(draw(plain,v4).r)).toBe(48);expect(readY(draw(d,v4).r)).toBe(88);expect(readY(draw(plain,v4,400,{junctions:'on'}).r)).toBe(88);expect(readY(draw(d,v4,400,{junctions:'off'}).r)).toBe(48);
    expect(arcs(draw(plain,v4).p)).toHaveLength(0);expect(arcs(draw(plain,v4,400,{junctions:'on'}).p)).toHaveLength(0);expect(arcs(draw(d,v4,400,{junctions:'off'}).p)).toHaveLength(0);expect(jkeys(draw(d,v4,400,{junctions:'off'}).r)).toEqual([]);
    // The legend of the drawing lists the 3 keys whenever the band shows.
    const J=['junction-fwd','junction-rev','junction-none'];
    expect(draw(d,v4).r.legend.filter(k=>k.startsWith('junction'))).toEqual(J);expect(draw(plain,v4,400,{junctions:'on'}).r.legend.filter(k=>k.startsWith('junction'))).toEqual(J);expect(draw(plain,v4).r.legend.some(k=>k.startsWith('junction'))).toBe(false);
  });
  it('the band moves the row fit, the shared band and the hidden row count with the reads',()=>{
    // 20 rows of 10 px fit in 300 px without the band (48 + 240 + 6) and take 9 px rows on a 10 px pitch with it.
    const many=dat(mkb(rep(20,{start:0,cigar:'50M'}))),hs=(o:DrawOpts)=>draw(many,v4,300,o).r.hits.filter(x=>/^\d+$/.test(x.key));
    expect(hs({}).every(x=>x.h===10)).toBe(true);expect(hs({junctions:'on'}).every(x=>x.h===9)).toBe(true);expect(hs({junctions:'on'})[0].y).toBe(88);
    const sh:AlignmentData={...plain,cov:{...plain.cov,shared:Uint8Array.from(plain.cov.shared,(_,i)=>i===30?32:0),del:Uint32Array.from(plain.cov.del,(_,i)=>i===30?2:0)}};
    const band=(o:DrawOpts)=>draw(sh,v4,400,o).p.rects.find(q=>q.fill===c.deletion&&q.a===0.12)!;
    expect(band({})).toMatchObject({y:48,h:352});expect(band({junctions:'on'})).toMatchObject({y:88,h:312});
  });
  it('arcs run from start to end in the strand edge colors and c.muted, with height and width from arc()',()=>{
    const {p}=draw(d,v4),a=arcs(p);expect(a).toHaveLength(4);
    const by=(x0:number,x1:number)=>a.find(q=>q.pts[0]===x0&&q.pts[32]===x1)!;
    const minus=by(40,240),plus=by(40,440),one=by(520,544),none=by(640,660);
    expect(minus.stroke).toBe(c.strand.revEdge);expect(plus.stroke).toBe(c.strand.fwdEdge);expect(one.stroke).toBe(c.strand.fwdEdge);expect(none.stroke).toBe(c.muted);
    // The feet sit on the base line of the band, 4 px above the reads, and the top is arc().h above it.
    for(const q of a){expect(q.pts[1]).toBe(84);expect(q.pts[33]).toBe(84);for(let i=1;i<34;i+=2){expect(q.pts[i]).toBeLessThanOrEqual(84);expect(q.pts[i]).toBeGreaterThanOrEqual(48);}}
    expect(plus.pts[17]).toBe(84-36);expect(plus.w).toBe(4);expect(plus.pts[16]).toBe(240);
    expect(minus.pts[17]).toBeCloseTo(84-arc(2,4).h);expect(minus.w).toBeCloseTo(arc(2,4).w);expect(one.pts[17]).toBe(74);expect(one.w).toBe(1);
    // 16 segments, x rising evenly.
    for(let i=2;i<34;i+=2)expect(plus.pts[i]-plus.pts[i-2]).toBeCloseTo(25);
  });
  it('the count label draws when an arc is 24 px wide or more',()=>{
    const {p}=draw(d,v4),t=p.texts.filter(q=>q.o.align==='center'&&q.y>40&&q.y<88);
    // 10-60 (200 px), 10-110 (400 px) and 130-136 (24 px) have a label; 160-165 (20 px) has none.
    expect(t.map(q=>[q.s,q.x]).sort((x,y)=>+x[1]-+y[1])).toEqual([['2',140],['4',240],['1',532]]);
    for(const q of t){expect(q.o.fill).toBe(c.ink);expect(q.o.font).toBe(`${c.textXs}px ${c.font}`);expect(p.rects.some(x=>x.fill===c.bg&&x.x<q.x&&x.x+x.w>q.x&&x.y<q.y&&x.y+x.h>=q.y)).toBe(true);}
  });
  it('a count label sits at the middle of the part of its arc in view, clamped to the view',()=>{
    const lab=(v:ViewWindow,s:string)=>draw(d,v).p.texts.filter(q=>q.o.align==='center'&&q.y>40&&q.y<88&&q.s===s).map(q=>q.x);
    // 10-110 spans -160 to 240 px: its label is at 120 (the middle of 0 to 240), not at 40.
    expect(lab(win(50,200,600),'4')).toEqual([120]);
    // An arc wider than the view: 10-110 and 10-60 over 40-60 in 100 px both label at 50.
    expect(lab(win(40,60,100),'4')).toEqual([50]);expect(lab(win(40,60,100),'2')).toEqual([50]);
    // Under 24 px in view: no label.
    expect(lab(win(105,200,380),'4')).toEqual([]);
    // The label lies low on the arc where its visible middle is near an end: 10-110 over 60-200, middle of 0 to 200 is 100, 3/4 of the way along.
    const t=draw(d,win(0,200,200)).p.texts.find(q=>q.s==='4'&&q.y>40&&q.y<88)!;expect(t.x).toBe(60);
  });
  it('an arc has at most 8 hit boxes however wide it is, and a click finds the last hit without copying the list',()=>{
    const w=dat(mkb([{start:0,cigar:'10M100000N10M'},{start:0,cigar:'10M60N10M'}])),{r}=draw(w,v4);
    expect(r.hits.filter(x=>x.key==='j0')).toHaveLength(8);expect(r.hits.filter(x=>x.key==='j1').length).toBeLessThanOrEqual(8);
    // 2,000 junctions: at most 8 boxes each.
    const big=dat(mkb(Array.from({length:2000},(_,i)=>({start:0,cigar:`10M${50+i}N10M`}))),0,3000),h=draw(big,win(0,3000,3000)).r.hits.filter(x=>x.key[0]==='j'),per=new Map<string,number>();for(const x of h)per.set(x.key,(per.get(x.key)??0)+1);expect(per.size).toBeGreaterThan(1000);expect(Math.max(...per.values())).toBe(8);
    const l=[{x:0,y:0,w:10,h:10,key:'a'},{x:5,y:5,w:10,h:10,key:'b'}],rv=vi.spyOn(Array.prototype,'reverse');
    expect(lastHit(l,6,6)!.key).toBe('b');expect(lastHit(l,1,1)!.key).toBe('a');expect(lastHit(l,50,50)).toBeUndefined();expect(rv).not.toHaveBeenCalled();rv.mockRestore();
  });
  it('each arc has a j<i> hit, after every other hit, the wider arc first',()=>{
    const {r}=draw(d,v4);expect(jkeys(r).sort()).toEqual(['j0','j1','j2','j3']);expect(r.hits[0].key).toBe('c');
    const first=r.hits.findIndex(x=>x.key[0]==='j');expect(r.hits.slice(first).every(x=>x.key[0]==='j')).toBe(true);
    // The widest arc comes first, so a narrower one over it is found first from the end.
    expect(jkeys(r)).toEqual(['j1','j0','j2','j3']);
    // The boxes of an arc follow its line: each lies in the band and holds a point of the path.
    const a=arcs(draw(d,v4).p),plus=a.find(q=>q.pts[32]===440)!,hs=r.hits.filter(x=>x.key==='j1');expect(hs.length).toBe(8);
    for(const x of hs){expect(x.y).toBeGreaterThanOrEqual(40);expect(x.y+x.h).toBeLessThanOrEqual(88);let on=false;for(let i=0;i<34;i+=2)if(plus.pts[i]>=x.x&&plus.pts[i]<=x.x+x.w&&plus.pts[i+1]>=x.y&&plus.pts[i+1]<=x.y+x.h)on=true;expect(on).toBe(true);}
    // The middle under the arc is no hit of it: a click there falls to no junction.
    const at=(px:number,py:number)=>[...r.hits].reverse().find(q=>px>=q.x&&px<=q.x+q.w&&py>=q.y&&py<=q.y+q.h)?.key;
    expect(at(240,49)).toBe('j1');expect(at(140,84-arc(2,4).h)).toBe('j0');expect(at(330,80)).toBeUndefined();expect(at(42,82)).toBe('j0');
    // An arc under 16 px wide is one box at least 9 px wide.
    const n=dat(mkb([{start:0,cigar:'10M2N10M'}])),h2=draw(n,v4).r.hits.filter(x=>x.key==='j0');expect(h2).toHaveLength(1);expect(h2[0]).toMatchObject({x:39.5,w:9});
  });
  it('an arc outside the view draws nothing, and one that crosses its edge draws whole',()=>{
    const {p,r}=draw(d,win(115,200,340));expect(arcs(p)).toHaveLength(2);expect(jkeys(r).sort()).toEqual(['j2','j3']);
    const q=draw(d,win(50,200,600));expect(arcs(q.p)).toHaveLength(4);expect(Math.min(...arcs(q.p).map(x=>x.pts[0]))).toBe(-160);
    // Its boxes left of the view are left out.
    expect(q.r.hits.filter(x=>x.key[0]==='j').every(x=>x.x+x.w>=0)).toBe(true);
  });
  it('Coverage only keeps the band and draws no reads',()=>{
    const {p,r}=draw(d,v4,400,{mode:'density'});expect(arcs(p)).toHaveLength(4);expect(r.hits.some(x=>/^\d+$/.test(x.key))).toBe(false);expect(jkeys(r)).toHaveLength(4);
  });
  it('the zoom-in state draws no band',()=>{
    const {p,r}=draw({...d,zoom:true},v4,400,{junctions:'on'});expect(p.calls).toHaveLength(0);expect(r.legend).toEqual([]);
  });
  it('the 3 legend glyphs are arcs in the 3 colors',()=>{
    const cols=(['junction-fwd','junction-rev','junction-none'] as const).map(k=>{const p=new Rec();drawGlyph(p,k,0,8,c);expect(p.paths).toHaveLength(1);expect(p.paths[0].fill).toBeNull();return p.paths[0].stroke;});
    expect(cols).toEqual([c.strand.fwdEdge,c.strand.revEdge,c.muted]);
  });
});

describe('junctions: First-of-pair strand',()=>{
  // 99 and 147 are the 2 mates of a pair whose first mate is forward; 83 and 163 of one whose first mate is reverse.
  const b=mkb([{start:0,cigar:'20M',flag:99},{start:30,cigar:'20M',flag:147},{start:60,cigar:'20M',flag:83},{start:90,cigar:'20M',flag:163},{start:120,cigar:'20M',flag:99,mapq:0},{start:150,cigar:'20M',flag:16}]),d=dat(b),o:DrawOpts={colorBy:'firstOfPair'};
  const body=(p:Rec,x:number)=>p.rects.find(q=>q.x===x&&q.h===10&&q.w===80)?.fill,cap=(p:Rec,x:number)=>p.rects.find(q=>q.x===x&&q.h===10&&q.w===1.5)?.fill;
  it('flags 99 and 147 draw forward tints, 83 and 163 reverse tints',()=>{
    const {p,r}=draw(d,v4,400,o);
    expect([0,120,240,360].map(x=>body(p,x))).toEqual([c.strand.fwd,c.strand.fwd,c.strand.rev,c.strand.rev]);
    // The cap stays at the 3' end of the read and takes the edge color of the tint.
    expect(cap(p,78.5)).toBe(c.strand.fwdEdge);expect(cap(p,120)).toBe(c.strand.fwdEdge);expect(cap(p,240)).toBe(c.strand.revEdge);expect(cap(p,438.5)).toBe(c.strand.revEdge);
    // A read that is not paired keeps its own strand.
    expect(body(p,600)).toBe(c.strand.rev);
    expect(r.legend.filter(k=>k==='fwd'||k==='rev'||k.startsWith('quiet'))).toEqual(['fwd','rev']);
  });
  it('a MAPQ 0 read draws hollow',()=>{
    const {p}=draw(d,v4,400,o);expect(body(p,480)).toBeUndefined();expect(p.paths.filter(q=>q.fill===c.bg).map(q=>[q.stroke,q.pts[0]])).toEqual([[c.softclip,480.5]]);
  });
  it('Strand colors by the strand of the read itself',()=>{
    const {p}=draw(d,v4,400,{colorBy:'strand'});expect([0,120,240,360].map(x=>body(p,x))).toEqual([c.strand.fwd,c.strand.rev,c.strand.rev,c.strand.fwd]);
  });
});

const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'ref.fa':'ref.fa','ref.fa.fai':'ref.fa.fai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai'};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const bb=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(bb as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,bb.length);if(s>=bb.length)return new Response('',{status:416});
    return new Response(bb.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${bb.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:0});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},SPLICE='chr1:15,001-19,000';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!,body=(name='Reads')=>track(name).querySelector('.ak-body')!;
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const click=(x:number,y:number,name='Reads')=>{ptr(body(name),'pointerdown',{x,y});ptr(body(name),'pointerup',{x,y});};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const jobs=()=>fetch.mock.calls.map((x,i)=>({j:x[0],i})).filter(x=>x.j.track===track().dataset.id),data=async(k:number)=>await fetch.mock.results[jobs().at(k)!.i].value as AlignmentData;
  const tv=()=>(b as unknown as {tracks:{id:string;options:TrackConfig;hits:Hit[];legend:(c:typeof LIGHT)=>(string|object)[]}[]}).tracks.find(t=>t.id===track().dataset.id)!;
  const go=async(l:string)=>{b.setLocus(l);await settle();};
  /** The legend keys of the footer that are junction keys, and the y of the first read row. */
  const jk=()=>$$('.ak-legend [data-key]').filter(x=>x.dataset.key!.startsWith('junction')).map(x=>x.textContent),top=()=>readY(tv());
  await settle();
  return {b,el,root,$,$$,track,sub,st,settle,click,open,jobs,data,tv,go,jk,top};
}
const radios=(menu:HTMLElement,g:string)=>[...menu.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)],pick=(menu:HTMLElement,g:string,t:string)=>radios(menu,g).find(x=>x.textContent===t)!.click();
const KEYS3=['junction, plus strand','junction, minus strand','junction, no strand tag'];

describe('junctions: the fixture through the host',()=>{
  const sig=()=>new AbortController().signal,job=(track:string,options:TrackConfig,start=15000,end=19000):FetchJob=>({track,contig:'chr1',start,end,bpPerPx:1,options});
  const host=async()=>{const h=new TrackHost(),t=resolveTrack({file:new File([raw('reads/reads.bam')],'reads.bam'),index:new File([raw('reads/reads.bam.bai')],'reads.bam.bai')});await h.open(t,{});return {h,t};};
  const planted=JSON.parse(readFileSync(dir+'reads/expected/planted.json','utf8')).junctions as {start:number;end:number;strand:string;count:number}[];
  it('matches the planted fixture',async()=>{
    const {h,t}=await host(),d=await h.fetch(job(t.id,{}),sig()) as AlignmentData;
    // chr1:15,901-17,400 is 0-based 15,900 to 17,400.
    expect(arr(d.junctions)).toEqual({start:[15900,16000,18000],end:[17400,16500,18200],count:[41,12,5],strand:[1,2,0]});
    expect(arr(d.junctions)).toEqual({start:planted.map(j=>j.start-1),end:planted.map(j=>j.end),count:planted.map(j=>j.count),strand:planted.map(j=>'?+-'.indexOf(j.strand))});
    // The worker transfers the 4 arrays.
    for(const k of ['start','end','count','strand'] as const)expect(transferList(d)).toContain(d.junctions[k].buffer);
  });
  it('counts every passing read, before downsampling, and follows the filters',async()=>{
    const {h,t}=await host(),w=(o:TrackConfig,s=15000,e=19000)=>h.fetch(job(t.id,o,s,e),sig()) as Promise<AlignmentData>,plain=await w({});
    const plus=await w({filterTag:'XS:+'});expect(arr(plus.junctions)).toEqual({start:[15900],end:[17400],count:[41],strand:[1]});expect(plus.keep!.length).toBeLessThan(plain.keep!.length);
    expect(arr((await w({filterTag:'TS:-'})).junctions)).toEqual({start:[16000],end:[16500],count:[3],strand:[2]});
    expect((await w({minMapq:61})).junctions.start).toHaveLength(0);
    // A window with no spliced read has none; one that a junction only reaches keeps its whole count.
    expect((await w({},2900,3100)).junctions.start).toHaveLength(0);expect(arr((await w({},16600,16700)).junctions)).toEqual({start:[15900],end:[17400],count:[41],strand:[1]});
    // The zoom-in state and a contig the file lacks have none.
    expect((await h.fetch({...job(t.id,{},0,2e6),contig:'chr1'},sig()) as AlignmentData).junctions.start).toHaveLength(0);
  });
});

describe('junctions: the browser',()=>{
  it('a click on an arc opens the junction panel',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail'),m=await mk({tracks:[rdt],locus:SPLICE}),d=await m.data(0);
    expect(arr(d.junctions).count).toEqual([41,12,5]);
    // The top of the widest arc: the box of j0 with the smallest y.
    const hs=m.tv().hits.filter(x=>x.key==='j0'),hit=hs.reduce((a,x)=>x.y<a.y?x:a);expect(hs.length).toBeGreaterThan(1);
    m.click(hit.x+hit.w/2,hit.y+hit.h/2);await panelLoaded();const p=m.$('.ak-detail')!;expect(p).not.toBeNull();
    expect(p.getAttribute('aria-label')).toBe('Junction detail');expect(p.querySelector('[role=heading]')!.textContent).toBe('Junction chr1:15,901-17,400');
    expect([...p.querySelectorAll('dt')].map((x,i)=>`${x.textContent} ${p.querySelectorAll('dd')[i].textContent}`)).toEqual(['Reads 41','Strand +','Intron 1,500 bp']);
    expect([...p.querySelectorAll('button')].some(x=>x.textContent==='Zoom to junction')).toBe(true);
    // The rows come from the data in hand: no detail call, no fetch, no state change.
    expect(detail).not.toHaveBeenCalled();expect(m.jobs()).toHaveLength(1);
    // Zoom goes to the intron.
    [...p.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent==='Zoom to junction')!.click();expect(m.b.getState().locus).toBe('chr1:15,901-17,400');
  });
  it('the panel of a minus junction and of one with no strand tag',async()=>{
    const m=await mk({tracks:[rdt],locus:SPLICE}),rows=()=>[...m.$('.ak-detail')!.querySelectorAll('dd')].map(x=>x.textContent),head=()=>m.$('.ak-detail [role=heading]')!.textContent;
    const top=(k:string)=>m.tv().hits.filter(x=>x.key===k).reduce((a,x)=>x.y<a.y?x:a),cl=async(k:string)=>{const q=top(k);m.click(q.x+q.w/2,q.y+q.h/2);await panelLoaded();};
    await cl('j1');expect(head()).toBe('Junction chr1:16,001-16,500');expect(rows()).toEqual(['12','-','500 bp']);
    await cl('j2');expect(head()).toBe('Junction chr1:18,001-18,200');expect(rows()).toEqual(['5','not known: no XS or TS tag, or the tags differ','200 bp']);
  });
  it('the legend lists the 3 keys whenever the band shows, whatever strands the window holds',async()=>{
    // chr1:18,001-18,200 holds only the junction without a strand tag.
    const m=await mk({tracks:[rdt],locus:'chr1:17,801-18,300'});expect(arr((await m.data(0)).junctions).strand).toEqual([1,0]);expect(m.jk()).toEqual(KEYS3);expect(m.top()).toBe(88);
    const n=await mk({tracks:[rdt],locus:'chr1:1,901-2,100'});expect((await n.data(-1)).junctions.start).toHaveLength(0);expect(n.jk()).toEqual([]);expect(n.top()).toBe(48);
    const on=await mk({tracks:[{...rdt,junctions:'on'}],locus:'chr1:1,901-2,100'});expect(on.jk()).toEqual(KEYS3);expect(on.top()).toBe(88);expect(on.st().junctions).toBe('on');
    const off=await mk({tracks:[{...rdt,junctions:'off'}],locus:SPLICE});expect(off.jk()).toEqual([]);expect(off.top()).toBe(48);expect(off.tv().hits.some(x=>x.key[0]==='j')).toBe(false);
    // Coverage only keeps the band and its keys.
    const dn=await mk({tracks:[{...rdt,mode:'density'}],locus:SPLICE});expect(dn.jk()).toEqual(KEYS3);expect(dn.tv().hits.some(x=>x.key==='j0')).toBe(true);
  });
  it('under Auto the band and the keys follow the fetched window, so a pan inside it changes neither',async()=>{
    // The fetch of chr1:15,001-16,000 is chr1:14,001-17,000, which holds 2 junctions.
    const m=await mk({tracks:[rdt],locus:'chr1:15,001-16,000'});expect(m.jobs()).toHaveLength(1);expect(m.jobs()[0].j).toMatchObject({start:14000,end:17000});expect(m.jk()).toEqual(KEYS3);expect(m.top()).toBe(88);
    // chr1:14,901-15,890 lies in that window and holds reads and no junction: no fetch, the band and the keys stay.
    await m.go('chr1:14,901-15,890');expect(m.jobs()).toHaveLength(1);expect(m.jk()).toEqual(KEYS3);expect(m.top()).toBe(88);expect(m.tv().hits.some(x=>x.key[0]==='j')).toBe(false);
    // The other way: chr1:13,001-14,000 fetches chr1:12,001-15,000, with no junction, and a pan inside it shows none.
    const n=await mk({tracks:[rdt],locus:'chr1:13,001-14,000'});expect(n.jk()).toEqual([]);expect(n.top()).toBe(48);const k=n.jobs().length;await n.go('chr1:13,801-14,800');expect(n.jobs()).toHaveLength(k);expect(n.jk()).toEqual([]);expect(n.top()).toBe(48);
  });
  it('after a contig change the keys leave with the old contig and follow the new fetch; zoomed out, On shows none',async()=>{
    const real=BrowserWorker.prototype.fetch,fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),m=await mk({tracks:[rdt],locus:SPLICE});expect(m.jk()).toEqual(KEYS3);
    /** Holds the next fetch until the function it gives is called. */
    const hold=()=>{let go!:()=>void;const gate=new Promise<void>(r=>{go=r;});fetch.mockImplementationOnce(function(this:BrowserWorker,...a:Parameters<typeof real>){return gate.then(()=>real.apply(this,a));} as typeof real);return go;};
    // While the fetch of chr2 is out, the data in hand is of chr1 and it draws nothing: no band, no keys.
    let go=hold();m.b.setLocus('chr2:1-2,000');await frame();await frame();expect(m.jobs().at(-1)!.j.contig).toBe('chr2');expect(m.sub()).toMatch(/Loading/);expect(m.jk()).toEqual([]);expect(m.tv().legend(LIGHT).some(k=>typeof k==='string'&&k.startsWith('junction'))).toBe(false);
    // chr2 holds no junction, so Auto lists none once the fetch is back; chr1 lists them again.
    go();await m.settle();expect((await m.data(-1)).junctions.start).toHaveLength(0);expect(m.jk()).toEqual([]);await m.go(SPLICE);expect(m.jk()).toEqual(KEYS3);
    // On: none while the fetch is out, the 3 keys with the band once chr2 draws.
    const on=await mk({tracks:[{...rdt,junctions:'on'}],locus:SPLICE});expect(on.jk()).toEqual(KEYS3);
    go=hold();on.b.setLocus('chr2:1-2,000');await frame();await frame();expect(on.sub()).toMatch(/Loading/);expect(on.jk()).toEqual([]);go();await on.settle();expect(on.jk()).toEqual(KEYS3);
    // chr1:1-40,000 is past the 30,000 bp the reads show at: the track asks for a zoom and draws no band.
    const out=await mk({tracks:[{...rdt,junctions:'on'}],locus:SPLICE});out.b.setLocus('chr1:1-40,000');await frame();await frame();expect(out.track().textContent).toContain('Zoom in to see reads');expect(out.jk()).toEqual([]);
    await out.go('chr1:1,901-2,100');expect(out.jk()).toEqual(KEYS3);
  });
  it('First-of-pair strand labels its keys so, beside a track colored by strand',async()=>{
    const lab=(m:{$$:(s:string)=>HTMLElement[]})=>m.$$('.ak-legend [data-key=fwd],.ak-legend [data-key=rev]').map(x=>x.lastChild!.textContent);
    expect(lab(await mk({tracks:[{...rdt,colorBy:'firstOfPair'}],locus:SPLICE}))).toEqual(['first-of-pair forward','first-of-pair reverse']);
    expect(lab(await mk({tracks:[{...rdt,colorBy:'strand'}],locus:SPLICE}))).toEqual(['forward','reverse']);
    // 2 tracks: each keeps its own labels.
    const two=await mk({tracks:[{...rdt,colorBy:'strand'},{...rdt,name:'Second',colorBy:'firstOfPair'}],locus:SPLICE});await two.settle('Second');expect(lab(two)).toEqual(['forward','reverse','first-of-pair forward','first-of-pair reverse']);
  });
  it('the menu: Show junctions comes after Shade by base quality, and Color by gains First-of-pair strand',async()=>{
    const m=await mk({tracks:[rdt],locus:SPLICE}),menu=await m.open();
    const rows=[...menu.querySelectorAll('[role=radiogroup],[role=checkbox],input,button:not([role])')].map(x=>x.getAttribute('aria-label')??x.textContent);
    expect(rows.slice(rows.indexOf('View as pairs'),rows.indexOf('View as pairs')+5)).toEqual(['View as pairs','Shade by base quality','Show junctions','Read height','Hide secondary reads']);
    expect(radios(menu,'Show junctions').map(x=>x.textContent)).toEqual(['Auto','On','Off']);expect(menu.querySelector('[role=radiogroup][aria-label="Show junctions"]')!.classList.contains('ak-seg')).toBe(true);
    expect(menu.querySelector('[role=radiogroup][aria-label="Show junctions"] [aria-checked=true]')!.textContent).toBe('Auto');
    expect(radios(menu,'Color by').map(x=>x.textContent)).toEqual(['None','Strand','First-of-pair strand','MAPQ','Insert size and orientation','Tag','Base modifications']);
    // Off hides the band, On shows it, Auto deletes the key; none of them fetches.
    pick(menu,'Show junctions','Off');await frame();expect(m.st().junctions).toBe('off');expect(m.top()).toBe(48);expect(m.jk()).toEqual([]);
    pick(menu,'Show junctions','On');await frame();expect(m.st().junctions).toBe('on');expect(m.top()).toBe(88);expect(m.jk()).toEqual(KEYS3);
    pick(menu,'Show junctions','Auto');await frame();expect('junctions' in m.st()).toBe(false);expect(m.top()).toBe(88);
    pick(menu,'Color by','First-of-pair strand');await frame();expect(m.st().colorBy).toBe('firstOfPair');expect(m.$$('.ak-legend [data-key]').map(x=>x.dataset.key).filter(k=>k==='fwd'||k==='rev'||k!.startsWith('quiet'))).toEqual(['fwd','rev']);
    expect(m.jobs()).toHaveLength(1);
    expect(menu.querySelector('[role=radiogroup][aria-label="Color by"] [aria-checked=true]')!.textContent).toBe('First-of-pair strand');
  });
  it('junctions and colorBy firstOfPair round-trip through getState, the hash and setState',async()=>{
    expect(STATE_KEYS).toContain('junctions');
    for(const v of ['on','off'] as const){
      const m=await mk({tracks:[{...rdt,junctions:v,colorBy:'firstOfPair'}],locus:SPLICE}),s=m.b.getState();
      expect(s.tracks[1]).toMatchObject({junctions:v,colorBy:'firstOfPair'});expect(readHash(writeHash(s,''))).toEqual(s);expect(cleanState(JSON.parse(JSON.stringify(s)))).toEqual(s);
      m.b.setState({...s,tracks:s.tracks.map((t,i)=>i===1?{...t,junctions:v==='on'?'off':'on'}:t)});expect(m.st().junctions).toBe(v==='on'?'off':'on');
      // A state without the key is Auto.
      const {junctions:_,...rest}=s.tracks[1];m.b.setState({...s,tracks:[s.tracks[0],rest as typeof s.tracks[1]]});expect('junctions' in m.st()).toBe(false);
    }
  });
  it('cleanState drops junctions: auto and any other value',()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    expect(t({junctions:'auto'})).toEqual({id:'a',visible:true,height:100});expect(t({junctions:true})).toEqual({id:'a',visible:true,height:100});expect(t({junctions:'on',colorBy:'firstOfPair'})).toEqual({id:'a',visible:true,height:100,junctions:'on',colorBy:'firstOfPair'});expect(t({junctions:'off'})).toMatchObject({junctions:'off'});
  });
  it('checkConfig reports tracks[0].junctions: yes with an example, and the TrackView drops it',async()=>{
    const e=checkConfig({tracks:[{url:'https://h.test/a.bam',junctions:'yes' as 'on'}]});expect(e).toHaveLength(1);
    expect(e[0].message).toBe(`tracks[0].junctions: "yes" is not 'on' or 'off'`);expect(e[0].fix).toBe("Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', junctions: 'on' }]");
    expect(checkConfig({tracks:[{url:'https://h.test/a.bam',junctions:'on',colorBy:'firstOfPair'},{url:'https://h.test/b.bam',junctions:'off'}]})).toEqual([]);
    expect(checkConfig({tracks:[{url:'https://h.test/a.bam',colorBy:'first' as 'strand'}]})[0].message).toContain("'firstOfPair'");
    const m=await mk({tracks:[{...rdt,junctions:'yes' as 'on'}],locus:SPLICE});expect('junctions' in m.st()).toBe(false);expect(m.top()).toBe(88);
    const a=await mk({tracks:[{...rdt,junctions:'auto' as 'on'}],locus:SPLICE});expect('junctions' in a.st()).toBe(false);
  });
});
