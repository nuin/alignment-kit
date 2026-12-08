// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {parseTagFilter,tagEnd,tagText} from '../src/formats/tags';
import {LIGHT as c} from '../src/browser/colors';
import {checkConfig,resolveTrack} from '../src/browser/config';
import {coverage,downsample,keepReads,layoutReads} from '../src/browser/data/alignment';
import type {AlignmentData,ReadLayout} from '../src/browser/data/types';
import {rankTags,tagKey,tagLabel} from '../src/browser/draw/alignment';
import {TrackHost} from '../src/browser/host';
import type {FetchJob} from '../src/browser/host-util';
import {drawTrack,type DrawOpts,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {cleanState,readHash,writeHash} from '../src/browser/session';
import type {TrackConfig} from '../src/browser/types';
import {BrowserWorker} from '../src/browser/worker-client';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const OPS='MIDNSHP=X',TY:Record<string,[number,number]>={c:[1,1],C:[1,0],s:[2,1],S:[2,0],i:[4,1],I:[4,0]};
/** The BAM bytes of a tag spec such as `HP:C:1`, `ZS:s:-300`, `ZF:f:0.5` or `ZB:c:1,2` (a B array of type c). */
function enc(spec:string):number[]{
  const [t,ty,...rest]=spec.split(':'),v=rest.join(':'),o=[t.charCodeAt(0),t.charCodeAt(1)];
  if(ty==='Z'||ty==='H')return [...o,ty.charCodeAt(0),...te.encode(v),0];
  if(ty==='A')return [...o,65,v.charCodeAt(0)];
  const dv=new DataView(new ArrayBuffer(4));
  if(ty==='f'){dv.setFloat32(0,+v,true);return [...o,102,...new Uint8Array(dv.buffer)];}
  if(ty==='B'){const [sub,...xs]=v.split(','),[w,sg]=TY[sub];const out=[...o,66,sub.charCodeAt(0),xs.length,0,0,0];for(const x of xs){sg?dv.setInt32(0,+x,true):dv.setUint32(0,+x,true);out.push(...new Uint8Array(dv.buffer).subarray(0,w));}return out;}
  const [w,sg]=TY[ty];sg?dv.setInt32(0,+v,true):dv.setUint32(0,+v,true);return [...o,ty.charCodeAt(0),...new Uint8Array(dv.buffer).subarray(0,w)];
}
interface R{start:number;cigar:string;seq?:string;flag?:number;mapq?:number;name?:string;mref?:number;mpos?:number;tlen?:number;tags?:string[]}
/** A ReadBatch from SAM-like fields; `tags` are specs for `enc`. */
const mkb=(rs:R[]):ReadBatch=>{
  const n=rs.length,cg:number[]=[],sq:number[]=[],nm:number[]=[],tg:number[]=[],b={n,start:new Int32Array(n),end:new Int32Array(n),flag:new Uint16Array(n),mapq:new Uint8Array(n),cigarOff:new Uint32Array(n+1),seqOff:new Uint32Array(n+1),nameOff:new Uint32Array(n+1),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),truncated:false};
  rs.forEach((r,i)=>{
    let ref=0,q=0;for(const m of r.cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){const l=+m[1],op=OPS.indexOf(m[2]);cg.push(l<<4|op);if('MDN=X'.includes(m[2]))ref+=l;if('MIS=X'.includes(m[2]))q+=l;}
    b.start[i]=r.start;b.end[i]=r.start+Math.max(ref,1);b.flag[i]=r.flag??0;b.mapq[i]=r.mapq??60;b.mateRef[i]=r.mref??-1;b.matePos[i]=r.mpos??-1;b.tlen[i]=r.tlen??0;
    sq.push(...te.encode(r.seq??'C'.repeat(q)));nm.push(...te.encode(r.name??'r'+i));for(const t of r.tags??[])tg.push(...enc(t));
    b.cigarOff[i+1]=cg.length;b.seqOff[i+1]=sq.length;b.nameOff[i+1]=nm.length;b.tagOff[i+1]=tg.length;
  });
  return {...b,cigar:Uint32Array.from(cg),seq:Uint8Array.from(sq),qual:new Uint8Array(sq.length).fill(255),names:Uint8Array.from(nm),tags:Uint8Array.from(tg)};
};
const NOF={hideSecondary:false,hideSupplementary:false,minMapq:0},all=(b:ReadBatch)=>keepReads(b,NOF);
const tf=(s:string)=>parseTagFilter(s);
const one=(specs:string[])=>{const b=mkb([{start:0,cigar:'1M',tags:specs}]);return (t:string)=>tagText(b.tags,b.tagOff[0],b.tagOff[1],t);};

describe('tags: tagText and parseTagFilter',()=>{
  it('tagText reads each type',()=>{
    const t=one(['HP:C:1','HQ:Z:x','ZC:c:-1','ZS:s:-300','ZI:I:4000000000','XS:A:+','RG:Z:sample1','ZH:H:1AE3','ZF:f:0.5','ZB:B:c,1,2','ZU:S:65535','ZJ:i:-70000']);
    expect(['HP','ZC','ZS','ZI','XS','RG','ZH','ZF','ZU','ZJ'].map(x=>t(x))).toEqual(['1','-1','-300','4000000000','+','sample1','1AE3','0.5','65535','-70000']);
    expect(t('ZB')).toBeUndefined();expect(t('NM')).toBeUndefined();expect(t('HQ')).toBe('x');
    // `f` prints as %g does: 6 digits.
    expect(one(['ZF:f:0.1'])('ZF')).toBe('0.1');expect(one(['ZF:f:100000'])('ZF')).toBe('100000');expect(one(['ZF:f:1e7'])('ZF')).toBe('1e+07');
  });
  it('a tag behind a B array, and a malformed tag area, are handled',()=>{
    expect(one(['ZB:B:C,1,2,3','HP:C:2'])('HP')).toBe('2');
    const b=mkb([{start:0,cigar:'1M',tags:['HP:C:1']}]);expect(tagText(b.tags.subarray(0,3),0,3,'HP')).toBeUndefined();expect(tagText(new Uint8Array([72,80,63,1]),0,4,'HP')).toBeUndefined();
    expect(tagEnd(b.tags,0,b.tags.length)).toBe(4);expect(tagEnd(b.tags,0,3)).toBe(-1);
  });
  it('tagsText of the fixture still prints each tag, and tagText agrees with it',async()=>{
    const f=new BamFile(new File([raw('reads/reads.bam')],'reads.bam'),new File([raw('reads/reads.bam.bai')],'reads.bam.bai')),b=await f.read('chr1',4800,5200);
    expect(f.tagsText(b,0).length).toBeGreaterThan(0);let seen=0;
    for(let i=0;i<b.n;i++)for(const s of f.tagsText(b,i)){const [t,ty,...v]=s.split(':');if(ty==='i'||ty==='Z'){expect(tagText(b.tags,b.tagOff[i],b.tagOff[i+1],t),s).toBe(v.join(':'));seen++;}}
    expect(seen).toBeGreaterThan(0);expect(f.tagsText(b,0).some(x=>x.startsWith('RG:Z:'))).toBe(true);
  });
  it('parseTagFilter',()=>{
    expect(tf('RG:sample1')).toEqual({tag:'RG',values:['sample1']});expect(tf('HP:1,2')).toEqual({tag:'HP',values:['1','2']});expect(tf('HP: 1 , 2 ')).toEqual({tag:'HP',values:['1','2']});expect(tf('X1:a:b')).toEqual({tag:'X1',values:['a:b']});
    for(const s of ['HP','H:1','HP:','1P:2','HP:1,,2','HP:1,','H_:1','HPX:1',''])expect(tf(s),s).toBeUndefined();
  });
});

// 12 reads with HP 1, 7 with HP 2, 4 without HP and 2 with HP stored as a B array, over chr1:3,001; the RG tag splits them in 2 samples.
const plant=()=>{
  const rs:R[]=[];let k=0;
  const add=(n:number,hp:string|undefined,rg:string)=>{for(let i=0;i<n;i++){rs.push({start:2990-(k%5),cigar:'30M',name:'r'+k,flag:k%2?16:0,tags:[...(hp?[hp]:[]),'RG:Z:'+rg]});k++;}};
  add(12,'HP:C:1','sample1');add(7,'HP:C:2','sample2');add(4,undefined,'sample2');add(2,'HP:B:C,1','sample1');
  return mkb(rs);
};
describe('tags: the filter',()=>{
  it('the tag filter applies to coverage, so depth at chr1:3,001 is the planted count',()=>{
    const b=plant(),f=(s:string)=>keepReads(b,{...NOF,tag:tf(s)}),depth=(k:Uint32Array)=>coverage(b,k,2980,3040).depth[20];
    expect(depth(all(b))).toBe(25);expect(depth(f('HP:1'))).toBe(12);expect(depth(f('HP:2'))).toBe(7);expect(depth(f('HP:1,2'))).toBe(19);expect(f('HP:3')).toHaveLength(0);
    // RG:sample2 keeps only sample2 reads.
    const k=f('RG:sample2');expect(k).toHaveLength(11);for(const i of k)expect(tagText(b.tags,b.tagOff[i],b.tagOff[i+1],'RG')).toBe('sample2');
    // Junction counts and insertions follow the same list: coverage counts only the kept reads.
    expect(coverage(b,f('HP:1'),2980,3040).depth.reduce((a,x)=>a+x,0)).toBe(12*30);
  });
  it('with no tag filter the keep list is unchanged, and the other filters still apply with it',()=>{
    const b=mkb([{start:0,cigar:'5M',tags:['HP:C:1']},{start:0,cigar:'5M',tags:['HP:C:1'],mapq:5},{start:0,cigar:'5M',tags:['HP:C:1'],flag:256},{start:0,cigar:'5M',tags:['HP:C:2']}]);
    expect([...keepReads(b,NOF)]).toEqual([0,1,2,3]);expect([...keepReads(b,{...NOF,tag:tf('HP:1'),minMapq:10,hideSecondary:true})]).toEqual([0]);
  });
  it('a B array never passes the tag filter (Review Focus 9)',()=>{
    const b=mkb([{start:0,cigar:'5M',tags:['ZB:B:c,1,1']},{start:0,cigar:'5M',tags:['ZB:B:C,1']}]);
    expect(keepReads(b,{...NOF,tag:tf('ZB:1')})).toHaveLength(0);expect(keepReads(b,{...NOF,tag:tf('ZB:1,c')})).toHaveLength(0);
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
  get rects(){return this.calls.filter((q):q is Extract<Call,{k:'rect'}>=>q.k==='rect');}
  get paths(){return this.calls.filter((q):q is Extract<Call,{k:'path'}>=>q.k==='path');}
  get lines(){return this.calls.filter((q):q is Extract<Call,{k:'line'}>=>q.k==='line');}
  get texts(){return this.calls.filter((q):q is Extract<Call,{k:'text'}>=>q.k==='text');}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
/** The data of a window over `b` as `readData` builds it: coverage and `keep` from the filter, the layout of the downsampled reads. */
function dat(b:ReadBatch,o:{f?:string;group?:string;pairs?:boolean;ds?:boolean;start?:number;end?:number}={}):AlignmentData{
  const start=o.start??0,end=o.end??300,f={...NOF,tag:o.f?tf(o.f):undefined},keep=keepReads(b,f),idx=o.ds?downsample(b,keep,100,100,o.pairs?0:undefined):keep;
  return {type:'alignment',start,end,truncated:false,tid:0,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},cov:coverage(b,keep,start,end),layout:layoutReads(b,idx,undefined,start,undefined,o.group?{tag:o.group}:undefined,keep,o.pairs?{tid:0}:undefined),batch:b,keep};
}
const draw=(d:AlignmentData,v:ViewWindow,h=2000,o:DrawOpts={})=>{const p=new Rec();return {p,r:drawTrack(p,d,v,h,o,c)};};
const v7=win(0,100,700);
const yOf=(d:AlignmentData,i:number)=>48+12*d.layout.row[d.layout.idx.indexOf(i)];
const body=(p:Rec,y:number)=>p.rects.find(q=>q.y===y&&q.h===10&&q.w>3)?.fill;

describe('tags: Color by Tag',()=>{
  // 10 values of ZV held by 10 down to 1 reads, 3 reads without ZV (one of them MAPQ 0) and 2 with ZV as a B array.
  const rs:R[]=[];for(let v=0;v<10;v++)for(let i=0;i<10-v;i++)rs.push({start:0,cigar:'20M',name:`v${v}_${i}`,tags:['ZV:Z:v'+v]});
  rs.push({start:0,cigar:'20M',name:'n0'},{start:0,cigar:'20M',name:'n1',flag:16},{start:0,cigar:'20M',name:'n2',mapq:0},{start:0,cigar:'20M',name:'b0',tags:['ZV:B:c,1,2']},{start:0,cigar:'20M',name:'b1',tags:['ZV:B:C,3']});
  const b=mkb(rs),d=dat(b),o:DrawOpts={colorBy:'tag',colorTag:'ZV'},nameOf=(i:number)=>new TextDecoder().decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1])),at=(n:string)=>Array.from({length:b.n},(_,i)=>i).find(i=>nameOf(i)===n)!;
  it('rankTags orders values by read count over keep, ties by text order',()=>{
    expect(rankTags(b,d.keep!,'ZV')).toEqual(['v0','v1','v2','v3','v4','v5','v6','v7','v8','v9']);
    const t=mkb([{start:0,cigar:'1M',tags:['HP:C:2']},{start:0,cigar:'1M',tags:['HP:C:1']},{start:0,cigar:'1M',tags:['HP:C:10']},{start:0,cigar:'1M',tags:['HP:C:2']},{start:0,cigar:'1M'}]);
    expect(rankTags(t,all(t),'HP')).toEqual(['2','1','10']);expect(rankTags(t,all(t),'ZZ')).toEqual([]);
  });
  it('the top 8 values take c.tag, the rest a gray body, and a read without the tag a dashed outline',()=>{
    expect(c.tag).toHaveLength(8);const {p}=draw(d,v7,2000,o);
    for(let v=0;v<10;v++)expect(body(p,yOf(d,at(`v${v}_0`))),'v'+v).toBe(v<8?c.tag[v]:c.tagOther);
    // The B array reads are not colored: they draw like a read without the tag.
    for(const n of ['n0','n1','b0','b1']){
      const y=yOf(d,at(n));expect(body(p,y),n).toBeUndefined();
      const dashes=p.lines.filter(l=>l.dash&&Math.min(l.y1,l.y2)>=y&&Math.max(l.y1,l.y2)<=y+10);expect(dashes,n).toHaveLength(4);expect(dashes.every(l=>l.stroke===c.softclip&&l.dash!.length===2),n).toBe(true);
    }
    // A read with a tag draws no dashes; the cap stays.
    const y0=yOf(d,at('v0_0'));expect(p.lines.filter(l=>l.dash&&l.y1>=y0&&l.y1<=y0+10)).toHaveLength(0);expect(p.rects.some(q=>q.y===y0&&q.w===1.5)).toBe(true);
    expect(c.tagOther).not.toBe(c.read.fwd);
  });
  it('a MAPQ 0 read without the tag draws hollow, not dashed',()=>{
    const {p}=draw(d,v7,2000,o),y=yOf(d,at('n2'));
    expect(p.paths.filter(q=>q.fill===c.bg&&q.pts[1]===y+0.5).map(q=>q.stroke)).toEqual([c.softclip]);expect(p.lines.filter(l=>l.dash&&l.y1>=y&&l.y1<=y+10)).toHaveLength(0);
  });
  it('a MAPQ 0 read with the tag draws hollow too',()=>{
    const m=mkb([{start:0,cigar:'20M',mapq:0,tags:['ZV:Z:a']},{start:0,cigar:'20M',tags:['ZV:Z:a']}]),e=dat(m),{p}=draw(e,v7,200,o);
    expect(p.paths.filter(q=>q.fill===c.bg)).toHaveLength(1);expect(p.rects.filter(q=>q.fill===c.tag[0]&&q.h===10)).toHaveLength(1);
  });
  it('a value whose reads downsampling dropped still ranks by its count in keep',()=>{
    // B holds 160 reads of bucket 0 and A 100, so downsampling to 100 of the 260 keeps part of each; the layout here holds only A.
    const m=mkb([...Array.from({length:100},(_,i)=>({start:i%50,cigar:'20M',name:'a'+i,tags:['ZV:Z:A']})),...Array.from({length:160},(_,i)=>({start:i%50,cigar:'20M',name:'b'+i,tags:['ZV:Z:B']}))]);
    const e=dat(m,{ds:true});expect(e.layout.idx.length).toBe(100);expect(e.keep!.length).toBe(260);expect(rankTags(m,e.keep!,'ZV')).toEqual(['B','A']);
    const only=Uint32Array.from({length:100},(_,i)=>i),f={...e,layout:layoutReads(m,only,undefined,0)},px=(d2:AlignmentData,col:string)=>draw(d2,v7,3000,o).p.rects.filter(q=>q.fill===col&&q.h===10).length;
    // A ranks second by keep, so it takes c.tag[1] although it is the only value drawn.
    expect(px(f,c.tag[1])).toBe(100);expect(px(f,c.tag[0])).toBe(0);
    // Without `keep` every read of the batch counts.
    expect(px({...f,keep:undefined},c.tag[1])).toBe(100);
  });
  it('colorTag on a B array colors no read, and no colorTag colors none (Review Focus 9)',()=>{
    const m=mkb([{start:0,cigar:'20M',tags:['ZB:B:c,1,2']},{start:0,cigar:'20M',tags:['ZB:B:C,1,2']}]),e=dat(m),{p}=draw(e,v7,200,{colorBy:'tag',colorTag:'ZB'});
    expect(p.rects.filter(q=>c.tag.includes(q.fill)||q.fill===c.tagOther)).toHaveLength(0);expect(p.lines.filter(l=>l.dash)).toHaveLength(8);
    expect(rankTags(m,e.keep!,'ZB')).toEqual([]);
    const q=draw(d,v7,2000,{colorBy:'tag'}).p;expect(q.rects.filter(x=>c.tag.includes(x.fill)).length).toBe(0);
  });
  it('a read of a value draws its body at px 1 and 4 too',()=>{
    const {p}=draw(d,v7,150,o);expect(p.rects.some(q=>q.fill===c.tag[0]&&q.h===4||q.fill===c.tag[0]&&q.h===1)).toBe(true);
  });
  it('the legend lists 8 values, other values and no ZV, from textContent',async()=>{
    const m=await mk({tracks:[{...rdt,colorBy:'tag',colorTag:'RG'}],locus:'chr1:12,001-14,000'});
    const items=m.$$('.ak-legend [data-tag]');expect(items.map(x=>x.textContent)).toEqual(['sample1','sample2','no RG']);expect(items[0].querySelector('canvas')).not.toBeNull();expect(m.$$('.ak-legend [data-note]').length).toBe(0);
    for(const x of items)expect(x.children.length).toBeLessThanOrEqual(2);
  });
});
describe('tags: the legend of many values',()=>{
  it('lists the top 8, then other values and no tag',async()=>{
    const {tagKey}=await import('../src/browser/draw/alignment');
    const rs:R[]=[];for(let v=0;v<10;v++)for(let i=0;i<10-v;i++)rs.push({start:0,cigar:'20M',tags:['ZV:Z:v'+v]});rs.push({start:0,cigar:'20M'});
    const d=dat(mkb(rs)),k=tagKey(d,'ZV',c);expect(k.map(x=>x.label)).toEqual(['v0','v1','v2','v3','v4','v5','v6','v7','other values','no ZV']);
    expect(k.slice(0,8).map(x=>x.color)).toEqual(c.tag);expect(k[8].color).toBe(c.tagOther);
    const few=dat(mkb([{start:0,cigar:'20M',tags:['ZV:Z:a']}]));expect(tagKey(few,'ZV',c).map(x=>x.label)).toEqual(['a','no ZV']);
  });
});

describe('tags: Group by Tag',()=>{
  const b=plant(),d=dat(b,{group:'HP',start:2900,end:3100}),L=d.layout;
  it('makes the groups HP 1 and HP 2 largest first and no HP last, labelled by tagLabel',()=>{
    expect(L.groups!.map(g=>[g.kind,g.value,g.n,g.total])).toEqual([['tag','1',12,12],['tag','2',7,7],['none',undefined,6,6]]);
    expect(L.groups!.map(g=>tagLabel(g,'HP'))).toEqual(['HP 1: 12 reads','HP 2: 7 reads','no HP: 6 reads']);expect(L.groupTag).toBe('HP');expect(L.groupAt).toBeUndefined();
    // Each group takes its own rows, one after the other, and no read leaves them.
    let at=0;for(const g of L.groups!){expect(g.row).toBe(at);at+=g.rows;}expect(at).toBe(L.rows);
    L.idx.forEach((i,k)=>{const v=tagText(b.tags,b.tagOff[i],b.tagOff[i+1],'HP'),g=L.groups!.find(x=>x.value===v)!;expect(L.row[k]).toBeGreaterThanOrEqual(g.row);expect(L.row[k]).toBeLessThan(g.row+g.rows);});
    // Reads of a row do not overlap.
    const by=new Map<number,[number,number][]>();L.idx.forEach((i,k)=>by.set(L.row[k],[...(by.get(L.row[k])??[]),[b.start[i],b.end[i]]]));
    for(const a of by.values()){a.sort((x,y)=>x[0]-y[0]);for(let i=1;i<a.length;i++)expect(a[i][0]).toBeGreaterThan(a[i-1][1]);}
  });
  it('labels each group at the left edge and draws a hairline under it',()=>{
    const {p}=draw(d,win(2900,3100,700),400,{groupBy:'tag',groupTag:'HP'});
    const t=p.texts.filter(x=>/reads?$/.test(x.s));expect(t.map(x=>x.s)).toEqual(['HP 1: 12 reads','HP 2: 7 reads','no HP: 6 reads']);expect(t.every(x=>x.x===4)).toBe(true);
    const ys=t.map(x=>x.y);expect(ys).toEqual([...ys].sort((x,y)=>x-y));expect(ys[0]).toBeGreaterThanOrEqual(48);
    expect(p.lines.filter(l=>l.stroke===c.line&&l.y1>=48&&l.x1===0&&l.x2===700)).toHaveLength(3);
  });
  it('a group whose reads downsampling dropped reads `n of total`',()=>{
    const rs=Array.from({length:150},(_,i)=>({start:i%50,cigar:'20M',name:'r'+i,tags:['HP:C:'+(i%3?'1':'2')]})),m=mkb(rs),e=dat(m,{group:'HP',ds:true,end:100}),g=e.layout.groups!;
    expect(g[0].total).toBe(100);expect(g[1].total).toBe(50);expect(g[0].n+g[1].n).toBe(100);expect(tagLabel(g[0],'HP')).toBe(`HP 1: ${g[0].n} of 100 reads`);
    expect(tagLabel({kind:'tag',key:0,row:0,rows:1,n:1,total:1,value:'7'},'HP')).toBe('HP 7: 1 read');expect(tagLabel({kind:'none',key:0,row:0,rows:1,n:3,total:3},'HP')).toBe('no HP: 3 reads');
  });
  it('5,000 unique values make 64 groups, one other values group and no tag, in linear time',()=>{
    const n=5000,rs=Array.from({length:n+3},(_,i)=>i<n?{start:i%200,cigar:'20M',name:'u'+i,tags:['XI:Z:u'+i]}:{start:i%200,cigar:'20M',name:'u'+i}),m=mkb(rs),t0=performance.now(),e=dat(m,{group:'XI',end:300}),ms=performance.now()-t0,L=e.layout,g=L.groups!;
    expect(ms).toBeLessThan(2000);expect(g).toHaveLength(66);expect(g.slice(0,64).every(x=>x.kind==='tag'&&x.total===1&&x.n===1)).toBe(true);
    expect(g[64]).toMatchObject({kind:'other',n:n-64,total:n-64});expect(g[65]).toMatchObject({kind:'none',n:3,total:3});expect(tagLabel(g[64],'XI')).toBe(`other values: ${n-64} reads`);
    // Ties are in text order; the groups follow each other from row 0 and every read sits in the rows of its group.
    expect(g.slice(0,3).map(x=>x.value)).toEqual(['u0','u1','u10']);let at=0;for(const x of g){expect(x.row).toBe(at);at+=x.rows;}expect(at).toBe(L.rows);
    expect(g.reduce((a,x)=>a+x.n,0)).toBe(n+3);expect(L.row.every(r=>r>=0&&r<L.rows)).toBe(true);
    const by=new Map<number,[number,number][]>();L.idx.forEach((i,k)=>by.set(L.row[k],[...(by.get(L.row[k])??[]),[m.start[i],m.end[i]]]));
    for(const a of by.values()){a.sort((x,y)=>x[0]-y[0]);for(let i=1;i<a.length;i++)expect(a[i][0]).toBeGreaterThan(a[i-1][1]);}
  });
  it('65 values keep the 65th in the other values group; 64 have none',()=>{
    const mk2=(k:number)=>mkb(Array.from({length:k},(_,i)=>({start:i,cigar:'5M',tags:['ZV:Z:v'+i]})));
    expect(dat(mk2(64),{group:'ZV'}).layout.groups!.map(g=>g.kind)).not.toContain('other');
    expect(dat(mk2(65),{group:'ZV'}).layout.groups!.slice(63).map(g=>[g.kind,g.n])).toEqual([['tag',1],['other',1]]);
  });
  it('a value past 32 characters shows cut with an ellipsis in the label and the legend, and the whole value stays in the group',()=>{
    const v='A'.repeat(300),m=mkb([{start:0,cigar:'5M',tags:['ZV:Z:'+v]},{start:1,cigar:'5M',tags:['ZV:Z:'+v]}]),e=dat(m,{group:'ZV'}),g=e.layout.groups![0];
    expect(g.value).toBe(v);expect(tagLabel(g,'ZV')).toBe(`ZV ${'A'.repeat(31)}\u2026: 2 reads`);expect(tagLabel({...g,value:'B'.repeat(32)},'ZV')).toBe(`ZV ${'B'.repeat(32)}: 2 reads`);
    expect(tagKey(e,'ZV',c)[0].label).toBe('A'.repeat(31)+'\u2026');
  });
  it('a B array groups as no tag (Review Focus 9)',()=>{
    const m=mkb([{start:0,cigar:'5M',tags:['ZB:B:c,1']},{start:0,cigar:'5M',tags:['ZB:B:C,1,2']}]),e=dat(m,{group:'ZB'});
    expect(e.layout.groups!.map(g=>[g.kind,g.n])).toEqual([['none',2]]);expect(tagLabel(e.layout.groups![0],'ZB')).toBe('no ZB: 2 reads');
  });
  it('an unused tag gives one group of no tag; the layout without a tag group has none',()=>{
    expect(dat(b,{group:'ZZ'}).layout.groups!.map(g=>[g.kind,g.n])).toEqual([['none',25]]);expect(dat(b).layout.groups).toBeUndefined();
    expect(dat(mkb([]),{group:'HP'}).layout.groups).toEqual([]);
  });
  it('with pairs a unit follows its first mate and both mates sit on one row',()=>{
    const m=mkb([{start:0,cigar:'20M',name:'p',flag:99,mref:0,mpos:40,tlen:60,tags:['HP:C:2']},{start:40,cigar:'20M',name:'p',flag:147,mref:0,mpos:0,tlen:-60,tags:['HP:C:2']},{start:0,cigar:'20M',name:'q',flag:99,mref:0,mpos:40,tlen:60,tags:['HP:C:1']},{start:40,cigar:'20M',name:'q',flag:147,mref:0,mpos:0,tlen:-60,tags:['HP:C:1']},{start:10,cigar:'20M',name:'q2',flag:99,mref:0,mpos:50,tlen:60,tags:['HP:C:1']},{start:50,cigar:'20M',name:'q2',flag:147,mref:0,mpos:10,tlen:-60}]),e=dat(m,{group:'HP',pairs:true}),L2=e.layout;
    expect(L2.groups!.map(g=>[g.value??'-',g.rows,g.n,g.total])).toEqual([['1',2,3,3],['2',1,2,2],['-',0,1,1]]);
    for(let k=0;k<6;k++)expect(L2.row[L2.mate![k]]).toBe(L2.row[k]);
  });
});

describe('tags: a mate the tag filter removed',()=>{
  it('draws alone with the 6 px stub, with pairs on',()=>{
    const m=mkb([{start:10,cigar:'20M',name:'p',flag:99,mref:0,mpos:60,tlen:70,tags:['HP:C:1']},{start:60,cigar:'20M',name:'p',flag:147,mref:0,mpos:10,tlen:-70,tags:['HP:C:2']},{start:10,cigar:'20M',name:'q',flag:99,mref:0,mpos:60,tlen:70,tags:['HP:C:1']},{start:60,cigar:'20M',name:'q',flag:147,mref:0,mpos:10,tlen:-70,tags:['HP:C:1']}]);
    const e=dat(m,{f:'HP:1',pairs:true}),L=e.layout;
    expect(L.idx.length).toBe(3);const k=L.idx.indexOf(0);expect(L.mate![k]).toBe(-1);expect(L.stub![k]).toBe(1);
    const {p}=draw(e,v7,200,{pairs:true,filterTag:'HP:1'}),y=yOf(e,0)+5;
    // Read 0 ends at base 30 (x 210): the stub runs 6 px right of it; the pair q has a full line.
    expect(p.lines.filter(l=>l.y1===y&&l.x1===210&&l.x2===216)).toHaveLength(1);expect(p.lines.filter(l=>l.y1===yOf(e,2)+5&&l.x1===210&&l.x2===420)).toHaveLength(1);
  });
});

const hex=(h:string)=>{const f=h.length===4?'#'+[...h.slice(1)].map(x=>x+x).join(''):h;return [1,3,5].map(i=>parseInt(f.slice(i,i+2),16));};
const lum=(h:string)=>{const k=hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
const ratio=(a:string,b2:string)=>{const x=lum(a),y=lum(b2);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const tint=(a:string,bg:string)=>'#'+hex(a).map((v,i)=>Math.round(.25*v+.75*hex(bg)[i]).toString(16).padStart(2,'0')).join('');
describe('tags: tokens',()=>{
  const css=readFileSync('src/browser/style.css','utf8'),get=(n:string,from:number)=>new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
  const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto');
  it('the marks are at least 3:1 on each of the 8 tag tints and the gray body in light, dark and auto',()=>{
    for(const from of [0,dark,auto]){
      const bodies=[...Array.from({length:8},(_,i)=>get('tag-'+(i+1),from)),tint(get('coverage',from),get('bg',from))];
      for(const body2 of bodies)for(const m of ['base-a','base-c','base-g','base-t','base-n','insertion','deletion','mismatch'])expect(ratio(get(m,from),body2),`${m} on ${body2} from ${from}`).toBeGreaterThanOrEqual(3);
      expect(new Set(bodies).size).toBe(9);
    }
    for(let i=1;i<=8;i++){expect(get('tag-'+i,auto)).toBe(get('tag-'+i,dark));expect(get('tag-'+i,dark)).not.toBe(get('tag-'+i,0));}
  });
  it('Colors.tag holds the 8 tokens and Colors.tagOther the gray body',()=>{
    expect(c.tag).toEqual(Array.from({length:8},(_,i)=>get('tag-'+(i+1),0)));expect(c.tagOther).toBe(tint(c.coverage,c.bg));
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
const SEQ={assembly:{sequence:H+'ref.fa'}},rdt:TrackConfig={url:H+'rd.bam',name:'Reads'},PAIRS='chr1:12,001-14,000';
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const fetch=vi.spyOn(BrowserWorker.prototype,'fetch'),b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const track=(name='Reads')=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name='Reads')=>track(name).querySelector('[data-sub]')!.textContent!;
  const st=(name='Reads')=>{const i=$$('.ak-track').indexOf(track(name));return b.getState().tracks[i] as Record<string,unknown>;};
  const settle=async(name='Reads')=>{await frame();await until(()=>!/Loading/.test(sub(name)));await frame();};
  const open=async(name='Reads')=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await frame();return $<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;};
  const jobs=()=>fetch.mock.calls.map((x,i)=>({j:x[0],i})).filter(x=>x.j.track===track().dataset.id),data=async(k:number)=>await fetch.mock.results[jobs()[k].i].value as AlignmentData;
  const tv=()=>(b as unknown as {tracks:{id:string;options:TrackConfig}[]}).tracks.find(t=>t.id===track().dataset.id)!;
  await settle();
  return {b,el,root,$,$$,track,sub,st,settle,open,jobs,data,tv};
}
const radios=(menu:HTMLElement,g:string)=>[...menu.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${g}"] [role=radio]`)],pick=(menu:HTMLElement,g:string,t:string)=>radios(menu,g).find(x=>x.textContent===t)!.click();
const input=(menu:HTMLElement,l:string)=>menu.querySelector<HTMLInputElement>(`input[aria-label="${l}"]`);
const type=(i:HTMLInputElement,v:string)=>{i.value=v;i.dispatchEvent(new Event('change',{bubbles:true}));};

describe('tags: the fixture through the host',()=>{
  const sig=()=>new AbortController().signal,job=(track:string,options:TrackConfig,start=12000,end=14000):FetchJob=>({track,contig:'chr1',start,end,bpPerPx:1,options});
  const host=async()=>{const h=new TrackHost(),t=resolveTrack({file:new File([raw('reads/reads.bam')],'reads.bam'),index:new File([raw('reads/reads.bam.bai')],'reads.bam.bai')});await h.open(t,{});return {h,t};};
  const planted=JSON.parse(readFileSync(dir+'reads/expected/planted.json','utf8')),val=(b:ReadBatch,i:number,t:string)=>tagText(b.tags,b.tagOff[i],b.tagOff[i+1],t);
  it('filterTag gives the planted HP counts as depth at chr1:3,001 and keeps only sample2 reads over chr1:1-12,000',async()=>{
    const {h,t}=await host(),at=(d:AlignmentData)=>d.cov.depth[3000-d.start],w=(o:TrackConfig)=>h.fetch(job(t.id,o,2900,3100),sig()) as Promise<AlignmentData>;
    const plain=await w({});expect(at(plain)).toBe(planted.snv.readsOver);expect(plain.keep).toBeInstanceOf(Uint32Array);expect(plain.keep!.length).toBeGreaterThanOrEqual(planted.snv.readsOver);expect(plain.layout.groups).toBeUndefined();
    expect(at(await w({filterTag:'HP:1'}))).toBe(planted.snv.hp1);expect(at(await w({filterTag:'HP:2'}))).toBe(planted.snv.hp2);expect(at(await w({filterTag:'HP:1,2'}))).toBe(planted.snv.hp1+planted.snv.hp2);expect(at(await w({filterTag:'HP:3'}))).toBe(0);
    const s2=await h.fetch(job(t.id,{filterTag:'RG:sample2'},0,12000),sig()) as AlignmentData,all2=await h.fetch(job(t.id,{},0,12000),sig()) as AlignmentData;
    expect(s2.keep!.length).toBeGreaterThan(0);expect(s2.keep!.length).toBeLessThan(all2.keep!.length);for(const i of s2.keep!)expect(val(s2.batch,i,'RG')).toBe('sample2');
    expect(s2.keep!.length).toBe(Array.from(all2.keep!).filter(i=>val(all2.batch,i,'RG')==='sample2').length);
    // The coverage follows the same list.
    expect(s2.cov.depth.reduce((a,x)=>a+x,0)).toBeLessThan(all2.cov.depth.reduce((a,x)=>a+x,0));
    expect((await w({filterTag:'RG:nope'})).keep!.length).toBe(0);
    // A filter that does not parse is no filter.
    expect((await w({filterTag:'HP'})).keep!.length).toBe(plain.keep!.length);
  });
  it('groupBy tag with HP over chr1:2,901-3,100 gives the HP groups largest first and no HP last, with the labels of tagLabel',async()=>{
    const {h,t}=await host(),d=await h.fetch(job(t.id,{groupBy:'tag',groupTag:'HP'},2900,3100),sig()) as AlignmentData,L=d.layout,G=L.groups!;
    const n=new Map<string|undefined,number>();for(const i of d.keep!){const v=val(d.batch,i,'HP');n.set(v,(n.get(v)??0)+1);}
    expect(G.map(g=>g.value)).toEqual([...n].sort((x,y)=>+(x[0]===undefined)-+(y[0]===undefined)||y[1]-x[1]||(x[0]!<y[0]!?-1:1)).map(x=>x[0]));
    expect(G.filter(g=>g.value!==undefined).map(g=>g.value).sort()).toEqual(['1','2']);
    expect(G.map(g=>tagLabel(g,'HP'))).toEqual(G.map(g=>`${g.kind==='none'?'no HP':'HP '+g.value}: ${g.total} read${g.total===1?'':'s'}`));
    expect(G.reduce((a,g)=>a+g.n,0)).toBe(L.idx.length);expect(L.groupTag).toBe('HP');
    // Over chr1:3,001 the HP 1 and HP 2 reads are the planted ones.
    const over=(v:string)=>L.idx.filter(i=>d.batch.start[i]<=3000&&d.batch.end[i]>3000&&val(d.batch,i,'HP')===v).length;expect([over('1'),over('2')]).toEqual([planted.snv.hp1,planted.snv.hp2]);
    const g=await h.fetch(job(t.id,{groupBy:'tag',groupTag:'RG'},0,12000),sig()) as AlignmentData;expect(g.layout.groups!.map(x=>x.value).filter(v=>v!==undefined)).toEqual(['sample1','sample2']);
    const x=await h.fetch(job(t.id,{groupBy:'tag',groupTag:'XX'},12000,14000),sig()) as AlignmentData;expect(x.layout.groups!.map(y=>y.kind)).toEqual(['none']);
    // groupBy without a tag lays out as without it, and a tag grouping takes the place of a sort.
    expect((await h.fetch(job(t.id,{groupBy:'tag'}),sig()) as AlignmentData).layout.groups).toBeUndefined();
    expect((await h.fetch(job(t.id,{groupBy:'tag',groupTag:'RG',sortBy:'base'},0,12000),sig()) as AlignmentData).layout.groups!.map(y=>y.value).filter(v=>v!==undefined)).toEqual(['sample1','sample2']);
  });
  it('keep is a whole buffer, so the worker transfers it',async()=>{
    const {transferList}=await import('../src/browser/host-util'),{h,t}=await host(),d=await h.fetch(job(t.id,{}),sig()) as AlignmentData;
    expect(transferList(d)).toContain(d.keep!.buffer);
  });
});

describe('tags: menu, state, config, share',()=>{
  it('the menu: Color by gains Tag last with a Color tag field, Group by gains Tag with Group tag, the filters a Tag field',async()=>{
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open();
    expect(radios(menu,'Color by').map(x=>x.textContent)).toEqual(['None','Strand','First-of-pair strand','MAPQ','Insert size and orientation','Tag']);expect(radios(menu,'Group by').map(x=>x.textContent)).toEqual(['None','Allele at a position','Tag']);
    expect(input(menu,'Color tag')).toBeNull();expect(input(menu,'Group tag')).toBeNull();
    const ft=input(menu,'Tag')!;expect(ft.placeholder).toBe('RG:sample1');expect(ft.value).toBe('');
    // Color by Tag shows its field; a 2-character tag is stored.
    pick(menu,'Color by','Tag');expect(m.st().colorBy).toBe('tag');const ct=input(menu,'Color tag')!;expect(ct).not.toBeNull();expect(ct.maxLength).toBe(2);
    type(ct,'RG');expect(m.st().colorTag).toBe('RG');expect(ct.value).toBe('RG');
    // Not 2 characters: refused, and the field shows the stored value.
    for(const bad of ['R','RGX','1G','R-'])  {type(ct,bad);expect(m.st().colorTag,bad).toBe('RG');expect(ct.value).toBe('RG');}
    type(ct,'');expect('colorTag' in m.st()).toBe(false);type(ct,'rg');expect(m.st().colorTag).toBe('rg');pick(menu,'Color by','None');expect('colorBy' in m.st()).toBe(false);expect(input(menu,'Color tag')).toBeNull();
    // Color by is a drawing change: no fetch.
    expect(m.jobs()).toHaveLength(1);
    // Group by Tag loads again with the tag.
    pick(menu,'Group by','Tag');expect(m.st().groupBy).toBe('tag');const gt=input(menu,'Group tag')!;type(gt,'RG');expect(m.st().groupTag).toBe('RG');await m.settle();
    const last=m.jobs().length-1;expect(m.jobs()[last].j.options).toMatchObject({groupBy:'tag',groupTag:'RG'});expect((await m.data(last)).layout.groups!.map(g=>g.value).filter(v=>v!==undefined)).toEqual(['sample1','sample2']);
    type(gt,'bad');expect(m.st().groupTag).toBe('RG');pick(menu,'Group by','None');expect('groupBy' in m.st()||'groupTag' in m.st()).toBe(false);
    // The filter: valid text is stored, anything else is refused and the field shows the stored value.
    const ft2=input(menu,'Tag')!;type(ft2,'RG:rg1');expect(m.st().filterTag).toBe('RG:rg1');await m.settle();expect(m.jobs()[m.jobs().length-1].j.options.filterTag).toBe('RG:rg1');
    for(const bad of ['RG','R:1','RG:'])  {type(ft2,bad);expect(m.st().filterTag,bad).toBe('RG:rg1');expect(ft2.value).toBe('RG:rg1');}
    type(ft2,'');expect('filterTag' in m.st()).toBe(false);
  });
  it('setting Group by Tag says the tag and the number of groups, and never a value',async()=>{
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open(),live=()=>m.$('div.ak-sr[aria-live=polite]')!.textContent!;
    // Without a tag there are no groups, and nothing to say.
    pick(menu,'Group by','Tag');await m.settle();expect(live()).toBe('');
    type(input(menu,'Group tag')!,'RG');await until(()=>live()!=='');const G=(await m.data(m.jobs().length-1)).layout.groups!;
    expect(G.map(g=>g.value??g.kind)).toEqual(['sample1','sample2','none']);expect(live()).toBe('Grouped by RG: 3 groups');
    // A tag no read has gives the one group of the reads without it.
    type(input(menu,'Group tag')!,'XX');await until(()=>live()!=='Grouped by RG: 3 groups');expect(live()).toBe('Grouped by XX: 1 group');
    // A tag grouping that setState brings is not announced.
    m.$('div.ak-sr[aria-live=polite]')!.textContent='';const s=m.b.getState();m.b.setState({...s,tracks:s.tracks.map(t=>t.groupBy?{...t,groupTag:'RG'}:t)});await m.settle();expect(m.st().groupTag).toBe('RG');expect(live()).toBe('');
  });
  it('under Color by Tag the legend lists the tag values and no quiet body; the other keys stay',async()=>{
    const k=(m:{$$:(s:string)=>HTMLElement[]})=>m.$$('.ak-legend [data-key]').map(x=>x.dataset.key).filter(x=>x!=='seq'&&!x!.startsWith('junction'));
    const m=await mk({tracks:[{...rdt,colorBy:'tag',colorTag:'RG'}],locus:PAIRS});expect(k(m)).toEqual(['shared','single','mismatch','insertion','deletion','softclip']);expect(m.$$('.ak-legend [data-tag]').map(x=>x.textContent)).toEqual(['sample1','sample2','no RG']);
    // Without a color tag every body is quiet, as the drawing has it.
    const n=await mk({tracks:[{...rdt,colorBy:'tag'}],locus:PAIRS});expect(k(n)).toEqual(['quiet-fwd','quiet-rev','shared','single','mismatch','insertion','deletion','softclip']);
  });
  it('the filter hides every read the tag lacks, and the state keeps the keys',async()=>{
    const m=await mk({tracks:[{...rdt,filterTag:'RG:nope'}],locus:PAIRS});expect((await m.data(0)).keep!.length).toBe(0);expect((await m.data(0)).layout.idx.length).toBe(0);
    expect(m.sub()).not.toMatch(/Loading/);
  });
  it('the 3 groupings clear each other',async()=>{
    const m=await mk({tracks:[{...rdt,groupBy:'tag',groupTag:'RG'}],locus:PAIRS}),set=(p:Partial<TrackConfig>)=>(m.b as unknown as {setOptions(t:unknown,p:unknown):void}).setOptions(m.tv(),p);
    expect(m.st()).toMatchObject({groupBy:'tag',groupTag:'RG'});
    // Sort at center, or an allele grouping, ends the tag grouping.
    set({sortBy:'base'});expect(m.st().sortBy).toBe('base');expect('groupBy' in m.st()||'groupTag' in m.st()).toBe(false);
    set({groupBy:'tag',groupTag:'RG'});expect(m.st()).toMatchObject({groupBy:'tag',groupTag:'RG'});expect('sortBy' in m.st()).toBe(false);
    set({group:12100,groupKind:'ins'});expect(m.st()).toMatchObject({group:12100,groupKind:'ins'});expect('groupBy' in m.st()||'groupTag' in m.st()).toBe(false);
    set({groupBy:'tag',groupTag:'RG'});expect('group' in m.st()||'groupKind' in m.st()||'sortBy' in m.st()).toBe(false);expect(m.st()).toMatchObject({groupBy:'tag',groupTag:'RG'});
    // A config with a tag grouping and another grouping keeps the tag grouping.
    const n=await mk({tracks:[{...rdt,groupBy:'tag',groupTag:'RG',group:5,sortBy:'base'}],locus:PAIRS});expect(n.st()).toMatchObject({groupBy:'tag',groupTag:'RG'});expect('group' in n.st()||'sortBy' in n.st()).toBe(false);
  });
  it('the 5 keys round-trip through getState, the hash and setState',async()=>{
    const cfg={...rdt,colorBy:'tag' as const,colorTag:'HP',groupBy:'tag' as const,groupTag:'RG',filterTag:'RG:rg1,rg2'},m=await mk({tracks:[cfg],locus:PAIRS}),s=m.b.getState();
    expect(s.tracks[1]).toMatchObject({colorBy:'tag',colorTag:'HP',groupBy:'tag',groupTag:'RG',filterTag:'RG:rg1,rg2'});
    expect(readHash(writeHash(s,''))).toEqual(s);expect(cleanState(JSON.parse(JSON.stringify(s)))).toEqual(s);
    m.b.setState({...s,tracks:s.tracks.map((t,i)=>i===1?{...t,colorTag:'ZV'}:t)});expect(m.st().colorTag).toBe('ZV');
    // The share link carries the 3 values.
    const link=location.href;expect(link).toBeTruthy();expect(atob(writeHash(s,'').split('=')[1].replace(/-/g,'+').replace(/_/g,'/'))).toContain('"filterTag":"RG:rg1,rg2"');
  });
  it('cleanState drops values that are not tags',()=>{
    const t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    const o=t({colorTag:'HPX',groupBy:'x',filterTag:'HP',groupTag:'1P',colorBy:'tag'});expect(o).toEqual({id:'a',visible:true,height:100,colorBy:'tag'});
    expect(t({colorTag:'HP',groupBy:'tag',groupTag:'RG',filterTag:'RG:a,b'})).toMatchObject({colorTag:'HP',groupBy:'tag',groupTag:'RG',filterTag:'RG:a,b'});
    expect(t({colorTag:5,filterTag:5,groupTag:[]})).toEqual({id:'a',visible:true,height:100});
    expect(t({groupBy:'tag',groupTag:'HP',group:5,groupKind:'ins',sortBy:'base'})).toEqual({id:'a',visible:true,height:100,groupBy:'tag',groupTag:'HP'});
  });
  it('checkConfig reports a bad tag key with an example',()=>{
    const r=(t:object)=>checkConfig({tracks:[{url:'https://h.test/a.bam',...t}]}).map(e=>e.message);
    const f=r({filterTag:'HP'});expect(f).toHaveLength(1);expect(f[0]).toContain('tracks[0].filterTag: "HP" is not');
    const e=checkConfig({tracks:[{url:'https://h.test/a.bam',filterTag:'HP'}]})[0];expect(e.fix).toContain("filterTag: 'RG:sample1'");
    expect(r({colorTag:'HPX'})[0]).toContain('tracks[0].colorTag');expect(r({groupTag:'1'})[0]).toContain('tracks[0].groupTag');expect(r({groupBy:'x'})[0]).toContain('tracks[0].groupBy');expect(r({colorBy:'x'})[0]).toContain('tracks[0].colorBy');
    expect(r({colorBy:'tag',colorTag:'HP',groupBy:'tag',groupTag:'RG',filterTag:'RG:a,b'})).toEqual([]);
  });
  it('a filterTag past 200 characters is refused by the state, the config check and the menu field',async()=>{
    const ok='RG:'+'a'.repeat(197),long='RG:'+'a'.repeat(198),t=(o:Record<string,unknown>)=>cleanState({v:1,locus:'chr1',tracks:[{id:'a',visible:true,height:100,...o}]})!.tracks[0];
    expect(ok).toHaveLength(200);expect(t({filterTag:ok})).toMatchObject({filterTag:ok});expect('filterTag' in t({filterTag:long})).toBe(false);
    const e=checkConfig({tracks:[{url:'https://h.test/a.bam',filterTag:long}]});expect(e).toHaveLength(1);expect(e[0].message).toContain('tracks[0].filterTag');
    expect(checkConfig({tracks:[{url:'https://h.test/a.bam',filterTag:ok}]})).toEqual([]);
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open(),ft=input(menu,'Tag')!;expect(ft.maxLength).toBe(200);type(ft,long);expect('filterTag' in m.st()).toBe(false);type(ft,ok);expect(m.st().filterTag).toBe(ok);
  });
  it('the TrackView drops a tag value checkConfig reports',async()=>{
    const m=await mk({tracks:[{...rdt,colorTag:'HPX',groupBy:'x' as 'tag',filterTag:'HP',groupTag:'??'}],locus:PAIRS});
    expect(['colorTag','groupBy','filterTag','groupTag'].some(k=>k in m.st())).toBe(false);
  });
  it('the Share panel lists Read filters and tag values last in the link',async()=>{
    const m=await mk({hash:true,tracks:[{...rdt,filterTag:'RG:rg1'}],locus:PAIRS});
    [...m.root.querySelectorAll<HTMLElement>('button')].find(x=>x.getAttribute('aria-label')==='Share'||x.textContent==='Share')!.click();await frame();
    const d=m.root.querySelector('[role=dialog][aria-label="Share this view"]')!,lists=[...d.querySelectorAll('ul')];
    expect([...lists[0].children].map(x=>x.textContent)).toEqual(['The locus','The ID of every track, shown or hidden, in order','Height and display options','Highlights','Read filters and tag values']);
    expect([...lists[1].children].map(x=>x.textContent)).toEqual(['Track URLs','File names','Sample columns of VCF files']);expect(d.querySelector('pre')!.textContent).toContain('"filterTag":"RG:rg1"');
  });
  it('Color by Tag draws on the data in hand with no fetch, and the legend lists the values',async()=>{
    const m=await mk({tracks:[rdt],locus:PAIRS}),menu=await m.open();pick(menu,'Color by','Tag');type(input(menu,'Color tag')!,'RG');await frame();
    expect(m.jobs()).toHaveLength(1);expect(m.$$('.ak-legend [data-tag]').map(x=>x.textContent)).toEqual(['sample1','sample2','no RG']);
    pick(menu,'Color by','Strand');await frame();expect(m.$$('.ak-legend [data-tag]')).toHaveLength(0);
  });
});
