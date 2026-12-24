// @vitest-environment jsdom
import {describe,expect,it,vi} from 'vitest';
import {LIGHT as c,readColors} from '../src/browser/colors';
import {CanvasPainter,drawGlyph,drawTrack,SvgPainter,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {tickLabel} from '../src/synteny/axis';
import {drawRuler} from '../src/browser/draw/ruler';
import {parseCytobands,type Cyto} from '../src/browser/cytobands';
import {runs} from '../src/browser/draw/ruler';
import {rrect} from '../src/browser/draw/util';
import {arc,maxDepth} from '../src/browser/draw/alignment';
import {signalRange} from '../src/browser/draw/signal';
import type {AlignmentData,FeatureData,SequenceData,SignalData,TrackData,VariantData} from '../src/browser/data/types';
import type {BedRecord} from '../src/formats/bed';
import type {Feature} from '../src/formats/gff';
import type {VcfRecord} from '../src/formats/vcf';
import {variantKey} from '../src/browser/draw/variant';
import {lastHit,readout} from '../src/browser/painter';
import {readArc} from '../src/browser/draw/arcs';
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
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
const draw=(d:TrackData,v:ViewWindow,h=100,o:any={},p=new Rec())=>{const r=drawTrack(p,d,v,h,o,c);return {p,r};};
const seq=(s:string,start=0):SequenceData=>({type:'sequence',start,end:start+s.length,truncated:false,seq:s});
const bb=(fs:{s:number;e:number;f?:number;q?:number}[])=>({n:fs.length,start:Int32Array.from(fs,x=>x.s),end:Int32Array.from(fs,x=>x.e),flag:Uint16Array.from(fs,x=>x.f??0),mapq:Uint8Array.from(fs,x=>x.q??60)});
interface Marks{read:number[];pos:number[];len:number[]}
const mk=(m?:Marks)=>({read:Uint32Array.from(m?.read??[]),pos:Int32Array.from(m?.pos??[]),len:Int32Array.from(m?.len??[])});
function aln(reads:{s:number;e:number;f?:number;q?:number;row?:number}[],o:{mm?:[number,number,number,number?][];ins?:Marks;del?:Marks;clip?:Marks;rows?:number;cov?:Partial<AlignmentData['cov']>;start?:number;end?:number;junctions?:[number,number,number,number][]}={}):AlignmentData{
  const start=o.start??0,end=o.end??100,n=end-start;
  const jn=o.junctions??[];
  return {type:'alignment',start,end,truncated:false,tid:0,batch:bb(reads) as any,junctions:{start:Int32Array.from(jn,x=>x[0]),end:Int32Array.from(jn,x=>x[1]),count:Uint32Array.from(jn,x=>x[2]),strand:Uint8Array.from(jn,x=>x[3])},
    cov:{start,depth:new Uint32Array(n).fill(10),counts:new Uint32Array(4*n),ins:new Uint32Array(n),del:new Uint32Array(n),shared:new Uint8Array(n),insAt:new Int32Array(0),insLen:new Uint16Array(0),...o.cov},
    layout:{idx:Uint32Array.from(reads,(_,i)=>i),row:Int32Array.from(reads,(x,i)=>x.row??i),rows:o.rows??reads.length,mm:{read:Uint32Array.from(o.mm?.map(m=>m[0])??[]),pos:Int32Array.from(o.mm?.map(m=>m[1])??[]),base:Uint8Array.from(o.mm?.map(m=>m[2])??[]),q:Uint8Array.from(o.mm?.map(m=>m[3]??255)??[])},ins:mk(o.ins),del:mk(o.del),clip:mk(o.clip),skip:mk()}};
}
describe('truncation',()=>{
  it('draws a dashed c.warn line at the data end when truncated',()=>{
    const d={...seq('ACGTACGTAC'),truncated:true},p=draw(d,win(0,20,200),50).p,l=p.lines.filter(q=>q.stroke===c.warn);
    expect(l).toHaveLength(1);expect(l[0]).toMatchObject({x1:99.5,x2:99.5,y1:0,y2:50,w:1,dash:[4,3]});
    expect(draw(seq('ACGTACGTAC'),win(0,20,200),50).p.lines.some(q=>q.stroke===c.warn)).toBe(false);
    expect(draw({...seq('ACGTACGTAC'),truncated:true},win(0,10,100),50).p.lines.filter(q=>q.stroke===c.warn)).toHaveLength(1);
    expect(draw({...seq('ACGTACGTAC'),truncated:true},win(0,5,100),50).p.lines.some(q=>q.stroke===c.warn)).toBe(false);
  });
});
describe('painters',()=>{
  it('SvgPainter escapes text',()=>{
    const s=new SvgPainter(50,20);s.text('<b>&"',1,2,{fill:'#000'});
    expect(s.toString()).toContain('&lt;b&gt;&amp;&quot;');expect(s.toString()).not.toContain('<b>');
  });
  it('SvgPainter writes resolved colors and a font family, no var()',()=>{
    const s=new SvgPainter(50,20);s.rect(0,0,5,5,'#123456',0.3);s.text('x',1,2,{fill:'#fff',font:`600 12px ${c.mono}`});
    const t=s.toString();expect(t).toContain('fill="#123456" fill-opacity="0.3"');expect(t).toContain('font-family="ui-monospace,&quot;SF Mono&quot;,Menlo,Consolas,monospace"');expect(t).toContain('font-weight="600"');expect(t).not.toContain('var(');
  });
  it('canvas and SVG draws issue the same primitives',()=>{
    const feats:Feature[]=[{id:'g',contig:'c',start:10,end:90,strand:1,type:'gene',name:'G',attrs:{},parts:[[10,90]],children:[{id:'e',contig:'c',start:10,end:90,strand:1,type:'exon',name:'',attrs:{},parts:[[10,90]],children:[]}]}];
    const vr:VcfRecord={contig:'c',pos:20,id:'.',ref:'A',alt:['G'],qual:null,filter:'.',info:{},start:19,end:20,cls:'snv',samples:''};
    const sets:TrackData[]=[seq('ACGTACGTAC'.repeat(5)),{type:'feature',start:0,end:100,truncated:false,mode:'expanded',features:feats,rows:Int32Array.of(0)},
      {type:'variant',start:0,end:100,truncated:false,records:[vr],at:{start:Int32Array.of(19),end:Int32Array.of(20),cls:Uint8Array.of(0)}},
      {type:'signal',start:0,end:100,truncated:false,how:'mean',values:Float32Array.from({length:100},(_,i)=>i%7)},
      aln([{s:5,e:60},{s:10,e:70,f:16}],{mm:[[0,20,1]],ins:{read:[1],pos:[30],len:[2]},del:{read:[0],pos:[40],len:[3]}})];
    for(const d of sets){
      const rec=new Rec();draw(d,win(0,100,700),100,{},rec);
      const tally:Record<string,number>={};const ctx=new Proxy({},{get:(_,k:string)=>k==='measureText'?()=>({width:5}):(...a:unknown[])=>{tally[k]=(tally[k]??0)+1;void a;},set:()=>true});
      const cp=new CanvasPainter(ctx as any);drawTrack(cp,d,win(0,100,700),100,{},c);
      const sp=new SvgPainter(700,100),m=(re:RegExp)=>(sp.toString().match(re)??[]).length;drawTrack(sp,d,win(0,100,700),100,{},c);
      expect(tally.fillRect??0).toBe(rec.rects.length);expect(tally.fillText??0).toBe(rec.texts.length);expect(tally.beginPath-1).toBe(rec.paths.length+rec.lines.length);
      expect(m(/<rect/g)-m(/<clipPath/g)).toBe(rec.rects.length);expect(m(/<text/g)).toBe(rec.texts.length);expect(m(/<path/g)).toBe(rec.paths.length);expect(m(/<line/g)).toBe(rec.lines.length);
    }
  });
});
describe('sequence',()=>{
  const s='ACGTAC'.repeat(2);
  it('shows letters at 7 px per base, blocks at 0.5, nothing at 0.4',()=>{
    let q=draw(seq(s),win(0,12,84)).p;expect(q.texts).toHaveLength(24);expect(q.rects).toHaveLength(0);
    q=draw(seq(s),win(0,12,6)).p;expect(q.texts).toHaveLength(0);expect(q.rects).toHaveLength(24);
    q=draw(seq(s),win(0,12,4.8)).p;expect(q.calls).toHaveLength(0);
  });
  it('draws the complement under the forward row and soft-masks lowercase',()=>{
    const {p,r}=draw(seq('Ac'),win(0,2,14));
    expect(p.texts.map(t=>t.s)).toEqual(['A','C','T','G']);
    expect(p.texts[0].o).toMatchObject({fill:c.base.A,alpha:undefined});expect(p.texts[1].o.alpha).toBe(0.5);expect(p.texts[2].o.fill).toBe(c.base.T);
    expect(p.texts[0].o.font).toMatch(/^600 12px/);expect(p.texts[2].o.font).toMatch(/^400 12px/);expect(r.legend).toEqual(['seq']);
  });
});
describe('features',()=>{
  const bed=(o:Partial<BedRecord>):BedRecord=>({contig:'c',start:0,end:100,strand:0,extra:{},...o});
  const fd=(features:any[],rows:number[],mode:FeatureData['mode']='expanded',density?:Float32Array):FeatureData=>({type:'feature',start:0,end:1000,truncated:false,mode,features,rows:Int32Array.from(rows),density});
  const gf=(o:Partial<Feature>):Feature=>({id:'g1',contig:'c',start:100,end:900,strand:1,type:'gene',name:'GENE',attrs:{},parts:[[100,900]],children:[],...o});
  it('BED12 draws blocks with thick parts taller than thin parts',()=>{
    const {p}=draw(fd([bed({start:100,end:500,blocks:[[100,200],[300,500]],thick:[150,400]})],[0]),win(0,1000,1000));
    const bl=p.rects.filter(r=>r.fill===c.cds||r.fill===c.utr);
    expect(bl.filter(r=>r.fill===c.cds).map(r=>[r.x,r.w,r.h])).toEqual([[150,50,11],[300,100,11]]);
    expect(bl.filter(r=>r.fill===c.utr).map(r=>[r.x,r.w,r.h])).toEqual([[100,50,5],[400,100,5]]);
  });
  it('CDS is 11 px high in c.cds and UTR 5 px high in c.utr',()=>{
    const e=gf({id:'e',type:'exon',parts:[[100,900]]}),cd=gf({id:'c1',type:'CDS',parts:[[300,600]]});
    const {p,r}=draw(fd([gf({children:[gf({id:'t',type:'mRNA',children:[e,cd]})]})],[0]),win(0,1000,1000));
    expect(p.rects.filter(q=>q.h===11).map(q=>q.fill)).toEqual([c.cds]);expect(p.rects.filter(q=>q.h===5).map(q=>q.fill)).toEqual([c.utr]);expect(r.legend).toEqual(['cds','utr']);
  });
  it('feature density draws a fill in c.gene at alpha 0.34 and a 1.5 px line',()=>{
    const {p,r}=draw(fd([],[],'density',Float32Array.from([1,3,2,0,4])),win(0,1000,500));
    expect(p.paths.some(q=>q.fill===c.gene&&q.a===0.34)).toBe(true);expect(p.paths.some(q=>q.stroke===c.gene&&q.w===1.5&&q.fill===null)).toBe(true);expect(r.legend).toEqual(['density']);
  });
  it('the selected feature gets a 1.5 px outline in c.selection over c.accentSoft',()=>{
    const {p}=draw(fd([gf({})],[0]),win(0,1000,1000),100,{selected:'g1'});
    expect(p.paths.some(q=>q.stroke===c.selection&&q.fill===c.accentSoft&&q.w===1.5)).toBe(true);
    expect(draw(fd([gf({})],[0]),win(0,1000,1000)).p.paths.some(q=>q.fill===c.accentSoft)).toBe(false);
  });
  it('labels the selected feature first, left of it, and drops a label that collides',()=>{
    const a=gf({id:'a',name:'AAA',start:300,end:400}),b=gf({id:'b',name:'BBB',start:420,end:520});
    const {p}=draw(fd([a,b],[0,0]),win(0,1000,1000),100,{selected:'b'});
    const bt=p.texts.find(t=>t.s==='BBB')!,at=p.texts.find(t=>t.s==='AAA')!;expect(bt).toMatchObject({x:530,y:28});expect(bt.o.align).toBeUndefined();expect(at).toMatchObject({x:294});expect(at.o.align).toBe('right');
  });
  it('options.color replaces the gene and CDS colors and draws UTR at alpha 0.6',()=>{
    const e=gf({id:'e',type:'exon',parts:[[100,900]]}),cd=gf({id:'c1',type:'CDS',parts:[[300,600]]});
    const {p}=draw(fd([gf({children:[gf({id:'t',type:'mRNA',children:[e,cd]})]})],[0]),win(0,1000,1000),100,{color:'#ff0000'});
    expect(p.rects.filter(q=>q.h===11).map(q=>q.fill)).toEqual(['#ff0000']);expect(p.rects.filter(q=>q.h===5).map(q=>[q.fill,q.a])).toEqual([['#ff0000',0.6]]);
  });
  it('reports hits and hidden rows',()=>{
    const {r}=draw(fd([gf({id:'a'}),gf({id:'b'}),gf({id:'c'}),gf({id:'d'})],[0,1,2,3]),win(0,1000,1000),60);
    expect(r.hits.map(x=>x.key)).toEqual(['a','b']);expect(r.hidden).toBe(2);
  });
});
describe('variants',()=>{
  const vr=(cls:VcfRecord['cls'],start:number,end:number,info:VcfRecord['info']={},filter='.'):VcfRecord=>({contig:'c',pos:start+1,id:'.',ref:'A',alt:['G'],qual:null,filter,info,start,end,cls,samples:''});
  const vd=(records:VcfRecord[]):VariantData=>({type:'variant',start:0,end:1000,truncated:false,records,at:{start:Int32Array.from(records,x=>x.start),end:Int32Array.from(records,x=>x.end),cls:new Uint8Array(records.length)}});
  const at=(cls:VcfRecord['cls'],end=1,info:VcfRecord['info']={})=>draw(vd([vr(cls,100,100+end,info,'q10')]),win(0,1000,1000),40).p;
  it('colors by class only',()=>{
    const cl=['snv','mnv','ins','del','sv','bnd'] as const,cols=new Set<string>(Object.values(c.variant));
    for(const k of cl){
      const p=at(k,k==='del'||k==='sv'?30:1,{SVTYPE:'DEL',AF:'0.9'});const used=new Set([...p.rects.map(q=>q.fill),...p.paths.flatMap(q=>[q.fill,q.stroke])].filter(Boolean) as string[]);
      expect([...used].every(u=>u===c.variant[k]||!cols.has(u))).toBe(true);expect(used.has(c.variant[k])).toBe(true);
    }
  });
  it('each variant class draws its own glyph',()=>{
    const s=at('snv');expect(s.rects.filter(r=>r.w===3&&r.h===14)).toHaveLength(1);expect(s.rects).toHaveLength(1);
    expect(at('mnv').rects).toHaveLength(2);
    const i=at('ins');expect(i.paths.filter(q=>q.fill)).toHaveLength(1);expect(i.rects).toHaveLength(1);
    const d=at('del',3);expect(d.rects).toHaveLength(3);expect(d.rects.reduce((m,r)=>Math.max(m,r.w),0)).toBeGreaterThanOrEqual(11);
    const sv=at('sv',30);expect(sv.rects).toHaveLength(1);expect(sv.rects[0].a).toBe(0.2);expect(sv.paths.filter(q=>q.stroke&&q.w===1.5)).toHaveLength(1);expect(sv.texts).toHaveLength(0);
    const b=at('bnd');expect(b.paths).toHaveLength(1);expect(b.paths[0].w).toBe(2);expect(b.paths[0].stroke).toBe(c.variant.bnd);
  });
  it('writes the type and length inside an SV 70 px or wider',()=>{
    expect(at('sv',70,{SVTYPE:'DEL',SVLEN:'-1800'}).texts.map(t=>t.s)).toEqual(['DEL 1.8 kb']);
    expect(at('sv',69,{SVTYPE:'DEL',SVLEN:'-1800'}).texts).toHaveLength(0);
  });
  it('draws density bars in the SNV color',()=>{
    const d:VariantData={...vd([]),density:Float32Array.from([1,2,0,5])},{p,r}=draw(d,win(0,1000,400),50);
    expect(p.paths.some(q=>q.fill===c.variant.snv)).toBe(true);expect(r.legend).toEqual(['snv']);
  });
  it('returns hits and the classes drawn',()=>{
    const {r}=draw(vd([vr('del',100,130),vr('snv',200,201)]),win(0,1000,1000),40);
    expect(r.legend).toEqual(['snv','del']);expect(r.hits).toHaveLength(2);
  });
});
describe('signal',()=>{
  const sd=(values:number[],start=0,end=values.length):SignalData=>({type:'signal',start,end,truncated:false,how:'mean',values:Float32Array.from(values)});
  it('draws a zero line only when min < 0 and writes the scale range at the top left',()=>{
    const {p}=draw(sd([-2,-1,2,4]),win(0,4,40),60);
    const z=p.lines.find(l=>l.stroke===c.line)!;expect(z.y1).toBeCloseTo(18+4/6*36+0.5,5);
    expect(p.texts[0]).toMatchObject({s:'-2 to 4',x:6});expect(p.texts[0].y).toBeLessThan(14);
    expect(draw(sd([1,2]),win(0,2,20),60).p.lines.find(l=>l.stroke===c.line)).toBeUndefined();
  });
  it('draws bars, line and points, above and below zero',()=>{
    const v=win(0,4,40);
    const bars=draw(sd([-2,-1,2,4]),v,60).p;expect(bars.paths.map(q=>q.fill)).toEqual([c.signal.neg,c.signal.pos]);
    const line=draw(sd([1,2,3]),win(0,3,30),60,{style:'line'}).p;expect(line.paths).toHaveLength(1);expect(line.paths[0]).toMatchObject({stroke:c.signal.pos,fill:null,w:1.5});
    const pts=draw(sd([1,2,3]),win(0,3,30),60,{style:'points'}).p;expect(pts.rects.filter(q=>q.w===2&&q.h===2)).toHaveLength(3);
  });
  it('an all-negative window keeps 0 at the top of the range, and bars hang from it',()=>{
    const {p}=draw(sd([-3,-2,-1]),win(0,3,30),60);expect(p.texts[0].s).toBe('-3 to 0');
    expect(p.lines.find(l=>l.stroke===c.line)!.y1).toBe(18.5);
    const ys=p.paths[0].pts.filter((_,i)=>i%2===1);expect(p.paths[0].fill).toBe(c.signal.neg);expect(Math.min(...ys)).toBe(18);expect(ys).toContain(30);expect(Math.max(...ys)).toBe(54);
    // Small positive values get their own top, and a flat zero window gets 0 to 1.
    expect(draw(sd([0.2,0.5]),win(0,2,20),60).p.texts[0].s).toBe('0 to 0.5');expect(draw(sd([0,0]),win(0,2,20),60).p.texts[0].s).toBe('0 to 1');
  });
  it('autoscales to the visible maximum',()=>{
    const {p}=draw(sd([1,2,9,3],0,4),win(0,2,20),60);expect(p.texts[0].s).toBe('0 to 2');
  });
  it('uses fixed min and max when set',()=>{
    const {p}=draw(sd([1,2,9,3]),win(0,4,40),60,{min:0,max:5});expect(p.texts[0].s).toBe('0 to 5');
    expect(p.paths[0].pts.some(y=>y===18)).toBe(true);
  });
  it('returns the signs drawn',()=>{
    expect(draw(sd([1,-1]),win(0,2,20),60).r.legend).toEqual(['signal-pos','signal-neg']);expect(draw(sd([1,2]),win(0,2,20),60).r.legend).toEqual(['signal-pos']);
  });
});
describe('alignment',()=>{
  const v7=win(0,100,700),v=win(0,1000,1000);
  const one=(o:Parameters<typeof aln>[1],opts:any={},vw=v7)=>draw(aln([{s:0,e:100}],o),vw,100,opts);
  const body=(p:Rec)=>p.rects.filter(r=>r.fill===c.strand.fwd||r.fill===c.strand.rev||r.fill===c.read.fwd||r.fill===c.read.rev);
  const shG=()=>{const a=new Uint8Array(100);a[10]=4;return {shared:a};};
  it('draws a shared mismatch as a tile in c.base[b] with a 9px letter in c.bg at 7 px per base and above',()=>{
    const {p,r}=one({mm:[[0,10,3]],cov:shG()});
    const t=p.rects.find(q=>q.fill===c.base.G&&q.y===48)!;expect(t).toMatchObject({x:70.5,w:6,h:10,a:1});
    const l=p.texts.find(q=>q.s==='G')!;expect(l.o).toMatchObject({fill:c.bg,align:'center'});expect(l.o.font).toMatch(/^600 9px/);expect(r.legend).toContain('shared');
    // A 30% G tile over the quiet body has its letter in c.ink: 7.22:1, and bg is far under (ruling C29).
    const q=one({mm:[[0,10,3]]});expect(q.p.rects.find(x=>x.fill===c.base.G)).toMatchObject({x:70.5,w:6,h:10,a:0.3});expect(q.p.texts.find(x=>x.s==='G')!.o.fill).toBe(c.ink);expect(q.r.legend).toContain('single');
  });
  it('draws a mismatch as a tick in c.base[b] from 1 to 7 px per base: shared at least 2 px wide, any other 1 px at 0.3',()=>{
    const tick=(vw:ViewWindow,cov?:{shared:Uint8Array})=>one({mm:[[0,10,3]],cov},{},vw).p.rects.filter(q=>q.fill===c.base.G&&q.y===48);
    expect(tick(win(0,100,300),shG())).toEqual([expect.objectContaining({x:30,w:3,h:10})]);expect(tick(win(0,100,100),shG())[0].w).toBe(2);
    expect(tick(win(0,100,300))).toEqual([expect.objectContaining({x:30,w:1,h:10,a:0.3})]);expect(one({mm:[[0,10,3]]},{},win(0,100,300)).p.texts.filter(q=>q.s==='G')).toHaveLength(0);
  });
  it('under 1 px per base uses c.base[b] for a pixel with one mismatch base and the base color of the lowest base for 2 or more, never c.mismatch',()=>{
    const {p,r}=one({mm:[[0,100,3],[0,101,3],[0,200,3],[0,201,1]]},{},win(0,1000,100));
    expect(p.rects.filter(q=>q.fill===c.base.G&&q.w===1&&q.a===0.3)).toHaveLength(1);expect(p.rects.filter(q=>q.fill===c.base.A&&q.a===0.3)).toHaveLength(1);expect(p.rects.some(q=>q.fill===c.mismatch)).toBe(false);
    expect(r.legend).toContain('single');expect(r.legend).not.toContain('mismatch');
  });
  it('draws a deletion as a 2 px line in c.deletion with the length when the gap is 12 px or wider',()=>{
    const {p}=one({del:{read:[0],pos:[10],len:[2]}});
    expect(p.rects.find(q=>q.fill===c.deletion)).toMatchObject({x:70,w:14,h:2});expect(p.texts.map(t=>t.s)).toContain('2');
    expect(one({del:{read:[0],pos:[10],len:[1]}}).p.texts.map(t=>t.s)).not.toContain('1');
  });
  it('draws an insertion in c.insertion',()=>{
    const p=one({ins:{read:[0],pos:[10],len:[3]}}).p;expect(p.rects.filter(q=>q.fill===c.insertion)).toHaveLength(3);
    expect(one({ins:{read:[0],pos:[10],len:[3]}},{},win(0,100,700)).r.legend).toContain('insertion');
  });
  it('returns hidden: N for rows beyond the height and draws no pill, on screen or in an SVG',()=>{
    const reads=Array.from({length:200},(_,i)=>({s:0,e:100,row:i})),d=aln(reads),vw=win(0,100,700);
    const r=drawTrack(new Rec(),d,vw,100,{},c);expect(r.hidden).toBe(200-46);
    const s=new SvgPainter(700,100);expect(drawTrack(s,d,vw,100,{},c).hidden).toBe(154);expect(s.toString()).not.toContain('rows hidden');
    const q=new Rec();drawTrack(q,d,vw,100,{},c);expect(q.texts.some(t=>/rows hidden/.test(t.s))).toBe(false);
  });
  it('readHeight: Auto fills the track, 10, 4 and 1 keep their pitch and hide the rest',()=>{
    const reads=(n:number,o:any={},h=148)=>{const {p,r}=draw(aln(Array.from({length:n},(_,i)=>({s:0,e:100,row:i}))),v7,h,o),b=body(p);return {h:b[0].h,pitch:b.length>1?b[1].y-b[0].y:0,hidden:r.hidden,n:b.length};};
    // 12 rows fit at 10 px, 34 rows (Sample B at 196 px) take a 4 px pitch and 3 px rows, 200 rows take 1 px rows.
    expect(reads(12,{},200)).toMatchObject({h:10,pitch:12,hidden:0});expect(reads(34,{},196)).toMatchObject({h:3,pitch:4,hidden:0,n:34});expect(reads(200,{},196)).toMatchObject({h:1,pitch:1});
    expect(reads(15)).toMatchObject({h:5,pitch:6});expect(reads(46,{},148)).toMatchObject({h:2,pitch:2,hidden:0});
    // Fixed values keep today's pitches and hide the rows past the track.
    expect(reads(33,{readHeight:10},196)).toMatchObject({h:10,pitch:12,hidden:33-11});expect(reads(33,{readHeight:4},196)).toMatchObject({h:4,pitch:5,hidden:33-28});expect(reads(33,{readHeight:1},196)).toMatchObject({h:1,pitch:1,hidden:0});
    expect(reads(5,{readHeight:'auto'})).toMatchObject({h:10});
  });
  it('the hits follow the Auto pitch',()=>{
    const d=aln(Array.from({length:33},(_,i)=>({s:0,e:100,row:i}))),{r}=draw(d,v7,196),hs=r.hits.filter(x=>/^\d+$/.test(x.key));
    expect(hs.map(x=>x.h)).toEqual(Array(33).fill(3));expect(hs[1].y-hs[0].y).toBe(4);
  });
  it('reads in 1 px rows get hits, so the keyboard reaches them',()=>{
    const r=draw(aln(Array.from({length:200},(_,i)=>({s:0,e:100,row:i}))),v7,148).r.hits.filter(x=>x.key!=='c');expect(r.length).toBeGreaterThan(50);expect(r.every(x=>x.h===1)).toBe(true);
  });
  it('coverage draws a fill in c.coverage at alpha 0.3 and a 1.25 px top line',()=>{
    const {p}=draw(aln([]),v7);
    expect(p.paths.some(q=>q.fill===c.coverage&&q.a===0.3)).toBe(true);expect(p.paths.some(q=>q.stroke===c.coverage&&q.w===1.25&&q.fill===null)).toBe(true);
  });
  it('draws a bar with the share in the base color where cov.shared is set (the rule is in the data layer)',()=>{
    const cov=(bits:number)=>{const counts=new Uint32Array(400),a=new Uint8Array(100);counts.set([8,0,2,0],4*10);a[10]=bits;return {counts,shared:a};};
    const hit=(f:number)=>draw(aln([],{cov:cov(f)}),v7).p.rects.filter(q=>q.y<40&&(q.fill===c.base.A||q.fill===c.base.G||q.fill===c.coverage));
    expect(hit(4).map(q=>[q.fill,q.x,q.w,+q.h.toFixed(1)])).toEqual([[c.coverage,72,3,27.2],[c.base.G,72,3,6.8]]);expect(hit(0)).toHaveLength(0);
  });
  it('reads draw quiet by default and in the strand tints on request, with a 1.5 px cap at the 3\' end, also on a 5 px read',()=>{
    const d=aln([{s:0,e:50},{s:0,e:50,f:16},{s:60,e:61}]),a=draw(d,v7,200).p;
    expect(body(a).map(q=>q.fill)).toEqual([c.read.fwd,c.read.rev,c.read.fwd]);expect(body(draw(d,v7,200,{colorBy:'strand'}).p).map(q=>q.fill)).toEqual([c.strand.fwd,c.strand.rev,c.strand.fwd]);
    expect(a.paths.filter(q=>q.fill===c.strand.fwdEdge||q.fill===c.strand.revEdge)).toHaveLength(0);
    expect(a.rects.filter(q=>q.w===1.5&&(q.fill===c.strand.fwdEdge||q.fill===c.strand.revEdge)).map(q=>q.x)).toEqual([348.5,0,425.5]);
    const sm=draw(aln([{s:0,e:1}]),win(0,100,500),200).p;expect(sm.paths.filter(q=>q.fill&&q.fill!==c.coverage)).toHaveLength(0);expect(sm.rects.filter(q=>q.fill===c.strand.fwdEdge).map(q=>[q.x,q.w,q.h])).toEqual([[3.5,1.5,10]]);
    const four=draw(aln(Array.from({length:8},(_,i)=>({s:0,e:50,row:i}))),v7,100).p;expect(four.rects.filter(q=>q.fill===c.strand.fwdEdge&&q.w===1.5&&q.h===4)).toHaveLength(8);
  });
  it('reads color by MAPQ on request',()=>{
    const d=aln([{s:0,e:50,q:30,f:16},{s:0,e:50,q:5},{s:0,e:50,q:0}]),p=draw(d,v7,200,{colorBy:'mapq'}).p;
    expect(body(p).map(q=>q.fill)).toEqual([c.strand.fwd]);
    const o=p.paths.filter(q=>q.fill===c.bg);expect(o.map(q=>q.stroke)).toEqual([c.strand.fwdEdge,c.softclip]);expect(o.every(q=>q.w===1)).toBe(true);
  });
  it('soft clips stay hidden unless softClips is true',()=>{
    const o={clip:{read:[0],pos:[-5],len:[5]}};
    expect(one(o).p.rects.some(q=>q.fill===c.softclip)).toBe(false);
    const q=one(o,{softClips:true});expect(q.p.rects.filter(r=>r.fill===c.softclip)[0]).toMatchObject({x:-35,w:35});expect(q.r.legend).toContain('softclip');
  });
  it('density mode draws coverage only',()=>{
    const {p,r}=draw(aln([{s:0,e:100}],{mm:[[0,10,3]]}),v7,100,{mode:'density'});
    expect(body(p)).toHaveLength(0);expect(p.rects.some(q=>q.fill===c.base.G)).toBe(false);expect(r.hits.map(x=>x.key)).toEqual(['c']);expect(p.paths.some(q=>q.fill===c.coverage)).toBe(true);
  });
  it('skipped bases draw a bg gap and a 1 px controlLine line',()=>{
    const d=aln([{s:0,e:100}]);d.layout.skip={read:Uint32Array.of(0),pos:Int32Array.of(20),len:Int32Array.of(10)};
    const p=draw(d,v7).p;expect(p.rects.filter(q=>q.fill===c.bg&&q.x===140&&q.w===70)).toHaveLength(1);expect(p.rects.filter(q=>q.fill===c.controlLine&&q.x===140&&q.w===70&&q.h===1)).toHaveLength(1);
  });
  it('draws nothing for a zoomed-out window',()=>{expect(draw({...aln([]),zoom:true},v7).p.calls).toHaveLength(0);});
  it('returns the legend keys it drew',()=>{
    const d=aln([{s:0,e:100},{s:0,e:100,f:16}],{mm:[[0,10,3]],ins:{read:[0],pos:[20],len:[1]},del:{read:[1],pos:[30],len:[2]}});
    expect(draw(d,v7,100).r.legend).toEqual(['quiet-fwd','quiet-rev','single','insertion','deletion']);
  });
  it('hits cover reads in rows of 4 px or more',()=>{
    const r=draw(aln([{s:0,e:50}]),v7,100).r;expect(r.hits).toEqual([{x:0,y:0,w:700,h:44,key:'c'},{x:0,y:48,w:350,h:10,key:'0'}]);
  });
});
describe('ruler',()=>{
  const rv=win(43e6,44e6,800);
  it('labels use tickLabel in 11px font and c.muted',()=>{
    const p=new Rec();drawRuler(p,win(43e6,43.5e6,800),44,c);
    expect(p.texts.map(t=>t.s)).toEqual(['43 Mb','43.1 Mb','43.2 Mb','43.3 Mb','43.4 Mb']);expect(p.texts.every(t=>t.o.fill===c.muted&&/^11px /.test(t.o.font!))).toBe(true);
    const q=new Rec();drawRuler(q,win(43e6,43.1e6,800),44,c);expect(q.texts.map(t=>t.s)).toEqual(['43000 kb','43020 kb','43040 kb','43060 kb','43080 kb']);
    expect(tickLabel(43.05e6,1e5)).toBe('43.05 Mb');
  });
  it('major ticks use c.controlLine and minor ticks c.lineStrong',()=>{
    const p=new Rec();drawRuler(p,rv,44,c);
    expect(p.lines.filter(l=>l.stroke===c.controlLine).every(l=>l.y1===29&&l.y2===44)).toBe(true);expect(p.lines.filter(l=>l.stroke===c.lineStrong).every(l=>l.y1===40&&l.y2===44)).toBe(true);
    expect(p.lines.filter(l=>l.stroke===c.controlLine).length).toBeGreaterThan(2);expect(p.lines.filter(l=>l.stroke===c.lineStrong).length).toBeGreaterThan(5);
  });
  it('the overview draws the contig bar, the lens and 2 lens lines to the ruler ends',()=>{
    const p=new Rec();drawRuler(p,win(1e6,1.024e6,1000),44,c,{contigLength:5e6});
    expect(p.rects.find(r=>r.fill===c.lineStrong&&r.h===5)).toMatchObject({x:8,w:984});
    const lens=p.paths.find(q=>q.fill===c.bg&&q.stroke===c.selection)!,xs=lens.pts.filter((_,i)=>i%2===0);expect(Math.max(...xs)-Math.min(...xs)).toBeCloseTo(7,5);
    const ln=p.paths.filter(q=>q.a===0.45);expect(ln).toHaveLength(2);expect(ln[0].pts.slice(2)).toEqual([0.5,20]);expect(ln[1].pts.slice(2)).toEqual([999.5,20]);
    expect(p.paths.some(q=>q.fill===c.accentSoft)).toBe(true);
  });
  it('leaves out a tick label under the center tag and keeps the rest',()=>{
    // 5,200 sits 40 px left of the center: its label runs into the tag 5,251.
    const v=win(4750,5750,800),a=new Rec(),b=new Rec();drawRuler(a,v,44,c,{contigLength:1e4});drawRuler(b,v,44,c,{contigLength:1e4,tag:'5,251'});
    const half=b.measure('5,251')/2+10,clear=(t:{s:string;x:number})=>t.x>400+half||t.x+b.measure(t.s)<400-half,under=a.texts.filter(t=>!clear(t));
    expect(under.map(t=>t.s)).toEqual(['5200 bp']);expect(b.texts.map(t=>t.s)).toEqual(a.texts.filter(clear).map(t=>t.s));expect(b.texts.length).toBeGreaterThan(2);
  });
  it('draws the extent bar of a selected feature',()=>{
    const p=new Rec();drawRuler(p,win(0,1000,1000),44,c,{contigLength:5000,selected:[100,200]});
    expect(p.rects.find(r=>r.fill===c.selection&&r.h===2)).toMatchObject({x:100,y:20,w:100});
  });
});
describe('ruler: ideogram',()=>{
  // 984,000 bp on 984 px from x 8: 1,000 bp per px.
  const L=984e3,v=win(1e5,1.5e5,1000),cy=(rows:string):Cyto=>parseCytobands(rows.split('\n').map(r=>'c\t'+r.split(' ').join('\t')).join('\n'),'f',n=>n).bands.get('c')!;
  const full=cy('0 100000 p13 gneg\n100000 200000 p12 gpos50\n200000 300000 p11.2 gvar\n300000 350000 p11.1 acen\n350000 400000 q11 acen\n400000 500000 q12 stalk\n500000 600000 q21 gpos25\n600000 700000 q22 gpos100\n700000 984000 q23 gneg');
  const go=(c0:Cyto|undefined,o:object={},len=L,w=v)=>{const p=new Rec();drawRuler(p,w,44,c,{contigLength:len,cyto:c0,...o});return p;};
  /** The rects of the overview row, x and w to 6 decimals. */
  const top=(p:Rec)=>p.rects.filter(r=>r.y<20).map(r=>({...r,x:+r.x.toFixed(6),w:+r.w.toFixed(6)})),ok=(p:Rec)=>{for(const q of p.calls)for(const n of q.k==='rect'?[q.x,q.y,q.w,q.h]:q.k==='path'?q.pts:[])expect(Number.isFinite(n)).toBe(true);for(const r of p.rects)expect(r.w).toBeGreaterThanOrEqual(0);};
  it('draws the 0.7.0 calls without cyto',()=>{
    const a=new Rec(),o={contigLength:L,highlights:[{start:2e5,end:3e5}],selected:[1.1e5,1.2e5] as [number,number],tag:'125,001'};drawRuler(a,v,44,c,o);
    expect(go(undefined,o).calls).toEqual(a.calls);expect(a.rects.find(r=>r.fill===c.lineStrong&&r.h===5)).toMatchObject({x:8,y:6,w:984});expect(a.rects.some(r=>r.a===0.35)).toBe(true);
  });
  it('draws the body in 2 rounded arms that meet at the end of the last p acen row, and each stain',()=>{
    const p=go(full),arms=p.paths.filter(q=>q.stroke===c.lineStrong);
    expect(arms).toEqual([{k:'path',pts:rrect(8,5,350,7,3.5),stroke:c.lineStrong,fill:null,a:1,w:1},{k:'path',pts:rrect(358,5,634,7,3.5),stroke:c.lineStrong,fill:null,a:1,w:1}]);
    // gneg is the bg of the arm: no rect. The plain bar is gone.
    expect(top(p)).toEqual([{k:'rect',x:108,y:5,w:100,h:7,fill:c.band,a:0.5},{k:'rect',x:208,y:5,w:100,h:7,fill:c.bandVar,a:undefined},{k:'rect',x:408,y:7,w:100,h:3,fill:c.bandVar,a:undefined},{k:'rect',x:508,y:5,w:100,h:7,fill:c.band,a:0.25},{k:'rect',x:608,y:5,w:100,h:7,fill:c.band,a:1}]);
    expect(p.paths.filter(q=>q.fill===c.bandAcen).map(q=>[q.pts,q.stroke])).toEqual([[[308,5,358,8.5,308,12],null],[[358,8.5,408,5,408,12],null]]);
  });
  it('repaints the corners of the round ends in the row color, then strokes the arms again over an end band',()=>{
    const p=go(cy('0 100000 p13 gvar\n100000 984000 p12 gpos50')),i=(f:(q:Call)=>boolean)=>p.calls.findIndex(f),w=p.paths.filter(q=>q.fill===c.panel);
    expect(w.map(q=>q.pts.slice(0,2))).toEqual([[8,5],[8,12],[992,5],[992,12]]);expect(w[0].pts).toHaveLength(16);expect(w[0].pts.slice(0,4)).toEqual([8,5,11.5,5]);expect(w[0].pts.slice(-2)).toEqual([8,8.5]);
    const o=i(q=>q.k==='path'&&q.stroke===c.lineStrong);expect(o).toBeGreaterThan(i(q=>q.k==='rect'&&q.fill===c.bandVar));expect(o).toBeGreaterThan(p.calls.indexOf(w[3]));
    expect(p.paths.filter(q=>q.stroke===c.lineStrong).map(q=>q.pts)).toEqual([rrect(8,5,984,7,3.5)]);
  });
  it('gives every gpos shade its alpha',()=>{
    const p=go(cy(['gpos25','gpos33','gpos50','gpos66','gpos75','gpos100','gpos'].map((t,i)=>`${i*1e5} ${(i+1)*1e5} q${i} ${t}`).join('\n')));
    expect(top(p).map(r=>[r.fill,r.a])).toEqual([.25,.33,.5,.66,.75,1,1].map(a=>[c.band,a]));
  });
  it('draws one rounded body and an acen rect when the acen pair is missing',()=>{
    for(const rows of ['0 300000 p1 gneg\n300000 350000 p11 acen\n350000 984000 q1 gneg','0 300000 a gneg\n300000 350000 b acen\n350000 400000 c acen\n400000 984000 d gneg']){
      const p=go(cy(rows));expect(p.paths.filter(q=>q.stroke===c.lineStrong).map(q=>q.pts)).toEqual([rrect(8,5,984,7,3.5)]);
      expect(p.paths.some(q=>q.fill===c.bandAcen)).toBe(false);expect(top(p).every(r=>r.fill===c.bandAcen&&r.y===5&&r.h===7)).toBe(true);expect(top(p).reduce((a,r)=>a+r.w,0)).toBe(rows.includes('c acen')?100:50);
    }
  });
  it('merges 20,000 bands into at most 984 rects of the darker stain',()=>{
    const st=['gneg','gpos25','gpos100','gpos50'],p=go(cy(Array.from({length:20000},(_,i)=>`${i*50} ${i*50+50} b${i} ${st[i%4]}`).join('\n')),{},1e6),r=top(p);
    expect(r.length).toBeGreaterThan(900);expect(r.length).toBeLessThanOrEqual(984);expect(r.every(q=>q.fill===c.band&&q.a===1&&q.y===5&&q.h===7)).toBe(true);
    expect(r.slice(0,-1).every(q=>q.w>=1)).toBe(true);expect(r[0].x).toBe(8);expect(r[r.length-1].x+r[r.length-1].w).toBeCloseTo(992,6);
  });
  it('merges by rank into one plain rect: gvar and stalk tie with gpos50, acen with gpos100, and the first of a tie stays',()=>{
    // 0.4 px bands at 1,000 bp per px.
    const run=(a:string,b:string,d='gneg')=>top(go(cy(`0 400 x ${a}\n400 800 y ${b}\n800 1200 z ${d}\n1200 984000 r gneg`))).map(r=>[r.fill,r.a,r.y,+r.w.toFixed(3)]);
    expect(run('gpos25','gpos75')).toEqual([[c.band,0.75,5,1.2]]);expect(run('gvar','gpos33')).toEqual([[c.bandVar,undefined,5,1.2]]);expect(run('gvar','gpos66')).toEqual([[c.band,0.66,5,1.2]]);
    expect(run('gvar','gpos50')).toEqual([[c.bandVar,undefined,5,1.2]]);expect(run('gpos50','gvar')).toEqual([[c.band,0.5,5,1.2]]);
    // A stalk or an acen in a run draws as a plain rect, 7 px tall, in its own color.
    expect(run('gpos100','stalk','stalk')).toEqual([[c.band,1,5,1.2]]);expect(run('stalk','gpos33','stalk')).toEqual([[c.bandVar,undefined,5,1.2]]);expect(run('stalk','gpos66')).toEqual([[c.band,0.66,5,1.2]]);
    expect(run('acen','gpos100','gpos75')).toEqual([[c.bandAcen,undefined,5,1.2]]);expect(run('gpos100','acen')).toEqual([[c.band,1,5,1.2]]);expect(run('gpos75','acen')).toEqual([[c.bandAcen,undefined,5,1.2]]);
  });
  it('a run under 1 px draws 1 px wide, and the wide band after it keeps its stain on the rest',()=>{
    const xs=(rows:string)=>top(go(cy(rows))).map(r=>[r.x,r.w,r.a,r.y]);
    // 0.8 px of gpos100 beside 983.2 px of gneg: 1 px is dark and the rest stays gneg, which draws no rect.
    const p=go(cy('0 400 x gpos100\n400 800 y gpos100\n800 984000 r gneg'));expect(top(p).map(r=>[r.x,r.w,r.a])).toEqual([[8,1,1]]);expect(984-top(p).reduce((a,r)=>a+r.w,0)).toBeGreaterThanOrEqual(981);
    expect(xs('0 400 x gpos25\n400 984000 r gneg')).toEqual([[8,1,0.25,5]]);
    // A wide band gives up at most 1 px: 0.4 px of gpos100, then gpos25 from x 9 to its own end.
    expect(xs('0 400 x gpos100\n400 100400 y gpos25')).toEqual([[8,1,1,5],[9,99.4,0.25,5]]);expect(xs('0 400 x gpos100\n400 100400 y stalk')).toEqual([[8,1,1,5],[9,99.4,undefined,7]]);
    // A gneg run takes nothing, and a run of the stain of the wide band after it draws with it as one rect.
    expect(xs('0 400 x gneg\n400 100400 y gpos25')).toEqual([[8.4,100,0.25,5]]);expect(xs('0 400 x gpos25\n400 100400 y gpos25')).toEqual([[8,100.4,0.25,5]]);
    // At the end of the contig the run stops at the end of the body.
    expect(xs('0 983600 a gneg\n983600 984000 b gpos100')).toEqual([[991.6,0.4,1,5]]);
  });
  it('a band of 1 to 2 px after a padded run starts the next run with its rest, so a darker sub-pixel band after it gives the stain',()=>{
    const xs=(rows:string)=>top(go(cy(rows))).map(r=>[+r.x.toFixed(3),+r.w.toFixed(3),r.a]);
    // 0.4 px of gpos25 draws from x 8 to 9. The 1.5 px of gpos50 keeps 0.9 px, from x 9 to 9.9, and 0.4 px of gpos100 joins it: 1 rect of gpos100.
    expect(xs('0 400 x gpos25\n400 1900 y gpos50\n1900 2300 z gpos100\n2300 984000 r gneg')).toEqual([[8,1,0.25],[9,1.3,1]]);
    // A lighter sub-pixel band after it leaves the stain of the band.
    expect(xs('0 400 x gpos25\n400 1900 y gpos50\n1900 2300 z gpos33\n2300 984000 r gneg')).toEqual([[8,1,0.25],[9,1.3,0.5]]);
    // With a wide band after it, the rest draws 1 px wide in the stain of the band.
    expect(xs('0 400 x gpos25\n400 1900 y gpos50\n1900 984000 r gneg')).toEqual([[8,1,0.25],[9,1,0.5]]);
    // A band of 2 px or more keeps its stain and gives up at most 1 px: 2.5 px of gpos50 draws from x 9 to 10.9.
    expect(xs('0 400 x gpos25\n400 2900 y gpos50\n2900 3300 z gpos100\n3300 984000 r gneg')).toEqual([[8,1,0.25],[9,1.9,0.5],[10.9,1,1]]);
  });
  it('a gap of 1 px ends a run',()=>{
    expect(top(go(cy('0 400 x gpos100\n5000 5400 y gpos25\n5400 6400 z gpos25'))).map(r=>[r.x,+r.w.toFixed(3),r.a])).toEqual([[8,1,1],[13,1.4,0.25]]);
  });
  it('an acen pair under 1 px a side joins the run, and the 2 arms stay',()=>{
    const p=go(cy('0 300000 a gneg\n300000 300400 p1 acen\n300400 300800 q1 acen\n300800 984000 d gneg'));
    expect(p.paths.some(q=>q.fill===c.bandAcen)).toBe(false);expect(top(p).map(r=>[r.x,r.w,r.y,r.h,r.fill])).toEqual([[308,1,5,7,c.bandAcen]]);expect(p.paths.filter(q=>q.stroke===c.lineStrong)).toHaveLength(2);
  });
  /** Every wedge of a recording as its corner, its inward direction and its points. */
  const wedges=(p:Rec)=>p.paths.filter(q=>q.fill===c.panel).map(q=>({x:q.pts[0],y:q.pts[1],u:q.pts[0]<500?1:-1,v:q.pts[1]===5?1:-1,pts:q.pts}));
  it('the centromere ends stay round when the acen rows are under 1 px',()=>{
    // 248 Mb on 584 px: the 2 acen rows of 100 bp are 0.0002 px each, so they draw as a run and the 2 inner ends of the arms need wedges as the 2 outer ends do.
    const rows='0 100000000 p1 gpos50\n100000000 100000100 p11 acen\n100000100 100000200 q11 acen\n100000200 248000000 q1 gpos50',w=win(0,248e6,600),p=go(cy(rows),{},248e6,w);
    expect(p.paths.some(q=>q.fill===c.bandAcen)).toBe(false);expect(wedges(p)).toHaveLength(8);
    expect(wedges(p).map(q=>q.x).sort((a,b)=>a-b).map(x=>+x.toFixed(1))).toEqual([8,8,243.5,243.5,243.5,243.5,592,592]);
  });
  it('a corner wedge draws only at an end whose band is stained, outside the 3.5 px arc',()=>{
    expect(wedges(go(cy('0 100000 p13 gneg\n100000 200000 p12 gpos50\n200000 984000 q gneg')))).toEqual([]);
    const one=wedges(go(cy('0 100000 p13 gpos50\n100000 984000 q gneg')));expect(one.map(q=>[q.x,q.y])).toEqual([[8,5],[8,12]]);
    const all=wedges(go(cy('0 100000 p13 gvar\n100000 984000 p12 gpos50')));expect(all).toHaveLength(4);
    for(const q of [...all,...wedges(go(cy('0 100000000 p1 gpos50\n100000000 100000100 p11 acen\n100000100 100000200 q11 acen\n100000200 248000000 q1 gpos50'),{},248e6,win(0,248e6,600)))])
      for(let i=0;i<q.pts.length;i+=2)expect(Math.hypot(q.pts[i]-(q.x+3.5*q.u),q.pts[i+1]-(q.y+3.5*q.v))).toBeGreaterThanOrEqual(3.5-1e-9);
  });
  it('runs is cached per contig length and width, and a new width, contig or file computes again',()=>{
    const a=cy('0 100000 p13 gpos50\n100000 984000 q gneg'),b=cy('0 100000 p13 gpos50\n100000 984000 q gneg'),r=runs(a,L,600);
    expect(runs(a,L,600)).toBe(r);expect(runs(a,L,601)).not.toBe(r);expect(runs(a,L+1,600)).not.toBe(r);expect(runs(b,L,600)).not.toBe(r);expect(runs(b,L,600)).toEqual(r);
    // 16 keys at most: the oldest goes.
    for(let i=0;i<16;i++)runs(a,L,700+i);expect(runs(a,L,600)).not.toBe(r);
    const k=runs(a,L,715);expect(runs(a,L,715)).toBe(k);
  });
  it('the cached drawing equals the uncached drawing',()=>{
    const rows='0 100000 p13 gvar\n100000 150000 p12 gpos25\n150000 150300 x gpos100\n150300 150600 y gpos50\n150600 300000 p11 acen\n300000 350000 q11 acen\n350000 984000 q12 gpos75';
    const a=cy(rows),cold=go(a),warm=go(a),fresh=go(cy(rows));expect(warm.calls).toEqual(cold.calls);expect(fresh.calls).toEqual(cold.calls);expect(cold.paths.some(q=>q.fill===c.panel)).toBe(true);
  });
  it('a theme switch with a warm cache draws in the new colors',()=>{
    const dark={...c,...Object.fromEntries(Object.entries(c).filter(([,x])=>typeof x==='string').map(([k,x])=>[k,'dark '+x]))} as typeof c,fills=(p:Rec)=>new Set(p.calls.map(q=>q.k==='rect'||q.k==='path'?q.fill:null));
    const a=new Rec(),b=new Rec();drawRuler(a,v,44,c,{contigLength:L,cyto:full});drawRuler(b,v,44,dark,{contigLength:L,cyto:full});
    expect(fills(a)).toContain(c.band);expect(fills(b)).toContain(dark.band);expect(fills(b)).toContain(dark.bandVar);expect(fills(b)).toContain(dark.bandAcen);
    for(const k of [c.band,c.bandVar,c.bandAcen,c.panel,c.bg])expect(fills(b)).not.toContain(k);
    expect(b.calls.filter(q=>q.k==='path'&&q.stroke===c.lineStrong)).toEqual([]);
  });
  it('every rect starts at or after the end of the one before and all but the last are 1 px wide or more, so the width bounds the count',()=>{
    // 1 px of gpos25 and 0.01 px of gpos100 in turn: 974 wide bands and 974 runs.
    const r=top(go(cy(Array.from({length:974},(_,i)=>`${i*1010} ${i*1010+1000} w${i} gpos25\n${i*1010+1000} ${i*1010+1010} n${i} gpos100`).join('\n'))));
    expect(r.length).toBeGreaterThan(900);expect(r.length).toBeLessThanOrEqual(984);expect(r.slice(0,-1).filter(q=>q.w<1-1e-6)).toEqual([]);expect(r.filter((q,i)=>i&&q.x<r[i-1].x+r[i-1].w-1e-6)).toEqual([]);
  });
  it('20,000 sub-pixel rows draw at most W rects in the canvas painter and in the SVG export',()=>{
    for(const st of [['stalk','gpos50'],['gneg','gpos25','gpos100','gpos50'],['acen','gvar','stalk','gpos75']]){
      const b=cy(Array.from({length:20000},(_,i)=>`${i*50} ${i*50+50} b${i} ${st[i%st.length]}`).join('\n')),o={contigLength:1e6,cyto:b},rec=go(b,{},1e6);
      let n=0;const ctx=new Proxy({},{get:(_,k:string)=>k==='measureText'?()=>({width:5}):k==='fillRect'?()=>{n++;}:()=>{},set:()=>true});
      drawRuler(new CanvasPainter(ctx as any),v,44,c,o);
      const sp=new SvgPainter(1000,44),m=(re:RegExp)=>(sp.toString().match(re)??[]).length;drawRuler(sp,v,44,c,o);
      expect(rec.rects.length,st[0]).toBeGreaterThan(900);expect(rec.rects.length,st[0]).toBeLessThanOrEqual(984);expect(n,st[0]).toBe(rec.rects.length);expect(m(/<rect/g)-m(/<clipPath/g),st[0]).toBe(rec.rects.length);
      expect(rec.rects.every(q=>q.y===5&&q.h===7)).toBe(true);
    }
  });
  it('draws the body and bands first, then the highlight marks, then the lens as a closed outline with no fill',()=>{
    const p=go(full,{highlights:[{start:1.2e5,end:1.3e5}],selected:[1.1e5,1.2e5]}),i=(f:(q:Call)=>boolean)=>p.calls.findIndex(f),last=(f:(q:Call)=>boolean)=>p.calls.length-1-[...p.calls].reverse().findIndex(f);
    const band=last(q=>q.k==='rect'&&q.fill===c.band),acen=last(q=>q.k==='path'&&q.fill===c.bandAcen),mark=i(q=>q.k==='rect'&&q.fill===c.highlight),lens=i(q=>q.k==='path'&&q.stroke===c.selection&&q.w===1.5);
    expect(i(q=>q.k==='path'&&q.fill===c.bg&&q.stroke===null)).toBe(0);expect(i(q=>q.k==='path'&&q.stroke===c.lineStrong)).toBeGreaterThan(Math.max(band,acen));expect(band).toBeLessThan(mark);expect(acen).toBeLessThan(mark);expect(mark).toBeLessThan(lens);expect(p.calls[mark]).toMatchObject({y:2,h:13});
    const ln=p.calls[lens] as Extract<Call,{k:'path'}>,z=rrect(8+100,3.5,50,10,2);expect(ln.fill).toBeNull();expect(ln.pts).toEqual([...z,z[0],z[1]]);
    expect(p.paths.some(q=>q.fill===c.bg&&q.stroke===c.selection)).toBe(false);expect(p.rects.some(r=>r.a===0.35)).toBe(false);expect(p.rects.some(r=>r.fill===c.lineStrong&&r.h===5)).toBe(false);
    // The lens lines, the soft trapezoid and the selected extent stay.
    expect(p.paths.filter(q=>q.a===0.45)).toHaveLength(2);expect(p.paths.some(q=>q.fill===c.accentSoft)).toBe(true);expect(p.rects.find(r=>r.fill===c.selection&&r.h===2)).toMatchObject({y:20});
  });
  it('clamps a band past the contig end, skips empty and covered rows, and keeps every number finite',()=>{
    const p=go(cy('0 500000 a gpos50\n100000 300000 b gpos100\n300000 300000 c gpos100\n400000 600000 d gpos25\n900000 999999999999999 e gpos75\n999999999999990 999999999999999 f stalk'));ok(p);
    expect(top(p).map(r=>[r.x,r.w,r.a])).toEqual([[8,500,0.5],[508,100,0.25],[908,84,0.75]]);
    // An acen pair at either end of the contig gives an arm of 0 px.
    for(const rows of ['0 0 p acen\n0 50000 q acen\n50000 984000 r gpos50','0 900000 r gpos50\n900000 984000 p acen\n984000 990000 q acen','2000000 3000000 p acen\n3000000 4000000 q acen']){const q=go(cy(rows));ok(q);expect(q.paths.filter(x=>x.stroke===c.lineStrong)).toHaveLength(2);}
    ok(go(full,{},L,win(0,10,3)));
  });
  it('draws the plain bar for a contig with no bands or no length',()=>{
    expect(go(undefined).rects.some(r=>r.fill===c.lineStrong&&r.h===5)).toBe(true);const p=new Rec();drawRuler(p,v,44,c,{contigLength:0,cyto:full});expect(top(p)).toEqual([]);expect(p.paths).toEqual([]);
  });
});
describe('legend glyphs and colors',()=>{
  it('drawGlyph draws every key',()=>{
    for(const k of ['cds','utr','density','fwd','rev','seq','bases','insertion','deletion','softclip','signal-pos','signal-neg','snv','mnv','ins','del','sv','bnd'] as const){const p=new Rec();drawGlyph(p,k,0,8,c);expect(p.calls.length).toBeGreaterThan(0);}
  });
  it('readColors falls back to the light values',()=>{const e=document.createElement('div');document.body.append(e);expect(readColors(e)).toEqual(c);expect(readColors(e).base.A).toBe('#098474');});
  it('readColors reads a host override',()=>{
    const e=document.createElement('div');document.body.append(e);e.style.setProperty('--ak-base-a','#123456');e.style.setProperty('--ak-gene',' #abcdef ');
    expect(readColors(e).base.A).toBe('#123456');expect(readColors(e).gene).toBe('#abcdef');expect(readColors(e).base.C).toBe(c.base.C);
  });
});
describe('one y range across columns',()=>{
  const v7=win(0,100,700),body=(p:Rec)=>p.rects.filter(r=>r.fill===c.strand.fwd||r.fill===c.strand.rev||r.fill===c.read.fwd||r.fill===c.read.rev);
  const sd=(values:number[]):SignalData=>({type:'signal',start:0,end:values.length,truncated:false,how:'mean',values:Float32Array.from(values)});
  const vdn=(density?:number[]):VariantData=>({type:'variant',start:0,end:1000,truncated:false,records:[],at:{start:new Int32Array(0),end:new Int32Array(0)},density:density&&Float32Array.from(density)} as unknown as VariantData);
  it('keeps the 0.7.0 calls when none of the 3 fields is set',()=>{
    const a=draw(sd([0,5,10]),win(0,3,30),60,{}).p.calls,b=draw(sd([0,5,10]),win(0,3,30),60,{range:undefined,depthMax:undefined,densityMax:undefined}).p.calls;expect(b).toEqual(a);
    const k=aln([{s:0,e:100}]);expect(draw(k,v7,100,{depthMax:undefined}).p.calls).toEqual(draw(k,v7,100).p.calls);
  });
  it('labels a signal with the shared range, and min and max on the track still win',()=>{
    expect(draw(sd([0,5,10]),win(0,3,30),60,{range:{min:0,max:100}}).p.texts[0].s).toBe('0 to 100');
    expect(draw(sd([0,5,10]),win(0,3,30),60,{range:{min:-3,max:100}}).p.texts[0].s).toBe('-3 to 100');
    expect(draw(sd([0,5,10]),win(0,3,30),60,{range:{min:0,max:100},min:2,max:50}).p.texts[0].s).toBe('2 to 50');
  });
  it('signalRange gives the in-view extent, and an empty one for no value in view',()=>{
    expect(signalRange(sd([4,-2,9,3]),win(1,3,20))).toEqual([-2,9]);expect(signalRange(sd([4,-2,9,3]),win(10,12,20))).toEqual([Infinity,-Infinity]);
  });
  it('scales coverage by depthMax and measures the deepest column in view',()=>{
    const d=aln([{s:0,e:100}],{cov:{depth:Uint32Array.from({length:100},(_,i)=>i<50?10:30)}});
    expect(maxDepth(d,win(0,100,100))).toBe(30);expect(maxDepth(d,win(0,40,100))).toBe(10);expect(maxDepth(aln([]),win(0,100,100))).toBe(10);
    expect(draw(d,win(0,100,100),100,{depthMax:60}).p.texts[0].s).toBe('0 to 60');expect(draw(d,win(0,100,100),100).p.texts[0].s).toBe('0 to 30');
  });
  it('scales variant density bars by densityMax',()=>{
    const d=vdn([3,1,2]),top=(o:any)=>Math.min(...draw(d,win(0,1000,300),50,o).p.paths[0].pts.filter((_,i)=>i%2===1));
    expect(top({})).toBe(10);expect(top({densityMax:12})).toBe(35.5);
  });
  it('feature density scales to featureMax when it is given',()=>{
    const d:FeatureData={type:'feature',start:0,end:1000,truncated:false,mode:'density',features:[],rows:new Int32Array(0),density:Float32Array.from([1,2])},top=(o:any)=>{const q=draw(d,win(0,1000,200),100,o).p.paths.find(x=>x.stroke===c.gene&&x.fill===null)!.pts;return Math.min(q[3],q[7]);};
    expect(94-top({})).toBe(84);expect(94-top({featureMax:4})).toBe(42);
  });
  it('junction arcs scale to arcMax when it is given',()=>{
    const d=aln([{s:0,e:100}],{junctions:[[10,90,10,1]]}),h=(o:any)=>{const q=draw(d,v7,196,o).p.paths.find(x=>x.stroke===c.strand.fwdEdge&&x.fill===null)!.pts.filter((_,i)=>i%2===1);return Math.max(...q)-Math.min(...q);};
    expect(h({arcMax:100})).toBeCloseTo(arc(10,100).h,6);expect(h({})).toBeCloseTo(arc(10,10).h,6);expect(h({arcMax:100})).toBeLessThan(h({}));
  });
  it('draws the 40 px junction band in a column with no junctions when the options say on, and pitches follow each column',()=>{
    const reads=(n:number)=>aln(Array.from({length:n},(_,i)=>({s:0,e:100,row:i}))),y0=(n:number,o:any)=>body(draw(reads(n),v7,196,o).p)[0].y,pitch=(n:number)=>{const b=body(draw(reads(n),v7,196,{junctions:'on'}).p);return b[1].y-b[0].y;};
    expect(y0(3,{junctions:'on'})-y0(3,{})).toBe(40);expect(pitch(3)).toBe(12);expect(pitch(40)).toBe(2);
  });
});
describe('curve',()=>{
  it('strokes a quadratic on the canvas and restores the dash',()=>{
    const log:string[]=[],ctx=new Proxy({lineWidth:0,strokeStyle:''} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:(...a:unknown[])=>{log.push(`${k}(${a.map(x=>JSON.stringify(x)).join(',')})`);},set:(t,k:string,v)=>{t[k]=v;if(k==='lineWidth')log.push(`lineWidth=${v}`);return true;}});
    new CanvasPainter(ctx as any).curve(1,2,3,4,5,6,'#123456',1.5,[4,3]);
    expect(log).toContain('moveTo(1,2)');expect(log).toContain('quadraticCurveTo(3,4,5,6)');expect(log).toContain('lineWidth=1.5');
    expect(log.filter(l=>l.startsWith('stroke(')).length).toBe(1);expect(log.some(l=>l.startsWith('fill'))).toBe(false);
    const a=log.indexOf('setLineDash([4,3])'),s=log.indexOf('stroke()'),b=log.indexOf('setLineDash([])');expect(a).toBeGreaterThan(-1);expect(a).toBeLessThan(s);expect(b).toBeGreaterThan(s);
  });
  it('writes one M Q path in SVG with fill none and the dash',()=>{
    const s=new SvgPainter(10,10);s.curve(1,2,3,4,5,6,'#123456',1.5,[4,3]);const t=s.toString();
    expect(t).toContain('d="M 1 2 Q 3 4 5 6"');expect(t).toContain('fill="none"');expect(t).toContain('stroke="#123456"');expect(t).toContain('stroke-width="1.5"');expect(t).toContain('stroke-dasharray="4 3"');expect((t.match(/<path/g)??[]).length).toBe(1);
  });
  it('writes no dasharray without a dash',()=>{
    const s=new SvgPainter(10,10);s.curve(1,2,3,4,5,6,'#123456');expect(s.toString()).not.toContain('stroke-dasharray');expect(s.toString()).toContain('stroke-width="1"');
  });
  it('strokes a batch of quadratics as one path on the canvas and restores the dash',()=>{
    const log:string[]=[],ctx=new Proxy({lineWidth:0,strokeStyle:''} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:(...a:unknown[])=>{log.push(`${k}(${a.map(x=>JSON.stringify(x)).join(',')})`);},set:(t,k:string,v)=>{t[k]=v;log.push(`${k}=${v}`);return true;}});
    new CanvasPainter(ctx as any).curves([1,2,3,4,5,6,7,8,9,10,11,12],'#123456',1.5,[4,3]);
    const n=(p:string)=>log.filter(l=>l.startsWith(p)).length;
    expect(n('beginPath(')).toBe(1);expect(n('stroke(')).toBe(1);expect(n('strokeStyle=')).toBe(1);expect(n('fill')).toBe(0);
    expect(log.filter(l=>/^(moveTo|quadraticCurveTo)\(/.test(l))).toEqual(['moveTo(1,2)','quadraticCurveTo(3,4,5,6)','moveTo(7,8)','quadraticCurveTo(9,10,11,12)']);
    expect(log).toContain('lineWidth=1.5');expect(log).toContain('strokeStyle=#123456');
    const a=log.indexOf('setLineDash([4,3])'),s=log.indexOf('stroke()'),b=log.indexOf('setLineDash([])');expect(a).toBeGreaterThan(-1);expect(a).toBeLessThan(s);expect(b).toBeGreaterThan(s);
  });
  it('writes one M Q path per curve of a batch in SVG',()=>{
    const s=new SvgPainter(10,10);s.curves([1,2,3,4,5,6,7,8,9,10,11,12],'#123456',1.5,[4,3]);const t=s.toString();
    expect(t.match(/d="[^"]*"/g)).toEqual(['d="M 1 2 Q 3 4 5 6"','d="M 7 8 Q 9 10 11 12"']);expect((t.match(/stroke-dasharray="4 3"/g)??[]).length).toBe(2);expect((t.match(/fill="none"/g)??[]).length).toBe(2);
  });
});
describe('arcs',()=>{
  const rec=(id:string,pos:number,alt:string,x:Partial<VcfRecord>={}):VcfRecord=>({contig:'chr1',pos,id,ref:'A',alt:[alt],qual:60,filter:'PASS',info:{},start:pos-1,end:pos,cls:'bnd',samples:'',...x});
  const mt=(id:string,pos:number,contig:string,mp:number,lead:boolean,right:boolean,x:Partial<VcfRecord>={}):VcfRecord=>rec(id,pos,'N',{mate:{contig,pos:mp,lead,right},...x});
  const sym=(id:string,pos:number,end:number,type:string):VcfRecord=>rec(id,pos,`<${type}>`,{cls:'sv',start:pos,end,sv:{type,end}});
  const all:VcfRecord[]=[mt('dl1',1000,'chr1',5001,true,true,{sv:{mateId:['dl2']}}),mt('dl2',5001,'chr1',1000,false,false,{sv:{mateId:['dl1']}}),
    mt('far1',1000,'chr1',38000,true,true),mt('far2',38000,'chr1',1000,false,false),sym('del1',3000,3500,'DEL'),sym('dup1',4000,4400,'DUP'),sym('inv1',4500,4900,'INV'),
    mt('fA1',2000,'chr1',2600,true,true),mt('impbnd',1900,'chr1',2700,true,false,{sv:{imprecise:true}}),mt('alias',1000,'1',5001,true,true)];
  const pick=(...ids:string[])=>ids.map(i=>all.find(x=>x.id===i)!);
  const vd=(records:VcfRecord[]):VariantData=>({type:'variant',start:0,end:6000,truncated:false,records,at:{start:Int32Array.from(records,x=>x.start),end:Int32Array.from(records,x=>x.end),cls:new Uint8Array(records.length)}});
  const v1=(a=0,b=6000,w=600):ViewWindow=>({contig:'chr1',start:a,end:b,width:w});
  const run=(recs:VcfRecord[],o:any={},h=70,v=v1())=>draw(vd(recs),v,h,{band:true,...o});
  const cv=(p:Rec)=>p.calls.filter((q):q is Extract<Call,{k:'curve'}>=>q.k==='curve');
  const bnd=(a:number,b:number):VcfRecord=>mt(`s${a}-${b}`,a,'chr1',b+1,true,true);
  it('draws one bnd arc for the 2 lines of a pair and one when only 1 line is in hand',()=>{
    const both=cv(run(pick('dl1','dl2')).p),one=cv(run(pick('dl1')).p);
    expect(both).toHaveLength(1);expect(one).toHaveLength(1);
    expect([both[0].x1,both[0].x2]).toEqual([100,500]);expect([one[0].x1,one[0].x2]).toEqual([100,500]);
    expect(run(pick('dl2')).p.calls.filter(q=>q.k==='curve').map((q:any)=>[q.x1,q.x2])).toEqual([[100,500]]);
  });
  it('draws all 4 classes under arcs on, each in its token, and bnd only without it',()=>{
    const rs=pick('del1','dup1','inv1','fA1');
    expect(cv(run(rs,{arcs:'on'}).p).map(q=>q.stroke).sort()).toEqual([c.variant.del,c.variant.ins,c.variant.sv,c.variant.bnd].sort());
    const u=cv(run(rs).p);expect(u).toHaveLength(1);expect(u[0].stroke).toBe(c.variant.bnd);
  });
  it('puts the apex 6 px under the top at most',()=>{
    const far=cv(run([bnd(1,4001)]).p)[0],near=cv(run([bnd(1,201)]).p)[0];
    expect(far.x2-far.x1).toBeCloseTo(400,9);expect(far).toMatchObject({y1:40,y2:40,cy:40-2*34});expect(far.cx).toBeCloseTo((far.x1+far.x2)/2,9);
    expect(near.x2-near.x1).toBeCloseTo(20,9);expect(near.cy).toBeCloseTo(14,9);
  });
  it('caps at 500, longest first, counts the rest, and draws widest first',()=>{
    const recs=Array.from({length:600},(_,i)=>bnd(1,10*(i+1)+1));
    const {p,r}=run(recs),cs=cv(p),w=cs.map(q=>Math.abs(q.x2-q.x1));
    expect(cs).toHaveLength(500);expect(r.arcs).toMatchObject({drawn:500,omitted:100});
    expect(Math.min(...w)).toBeCloseTo(101,9);for(let i=1;i<w.length;i++)expect(w[i]).toBeLessThanOrEqual(w[i-1]);
    expect(w[0]).toBeCloseTo(600,9);
  });
  it('strokes one batch per color, width and dash, widest first, the selected arc last, and keeps the hits widest first',()=>{
    const rs=[bnd(1,4001),bnd(2,2002),bnd(3,1003),pick('impbnd')[0],pick('del1')[0],mt('x1',1000,'chr2',3000,true,true)];
    const {p,r}=run(rs,{arcs:'on',selected:variantKey(rs[2])}),cg=p.calls.filter((q):q is Extract<Call,{k:'curves'}>=>q.k==='curves');
    expect(cg.map(({stroke,width,dash,n})=>({stroke,width,dash,n}))).toEqual([{stroke:c.variant.bnd,width:1.5,dash:undefined,n:3},{stroke:c.variant.bnd,width:1.5,dash:[4,3],n:1},{stroke:c.variant.del,width:1.5,dash:undefined,n:1},{stroke:c.variant.bnd,width:3,dash:undefined,n:1}]);
    expect(cv(p).slice(0,3).map(q=>Math.round(Math.abs(q.x2-q.x1)))).toEqual([14,400,200]);
    const order=r.hits.filter(h=>h.i!==undefined).map(h=>h.i).filter((i,k,a)=>i!==a[k-1]);expect(order).toEqual([5,0,1,2,3,4]);
    const last=p.calls.lastIndexOf(cg[cg.length-1]),txt=p.calls.findIndex(q=>q.k==='text'&&q.o.fill===c.muted);expect(txt).toBeGreaterThan(last);
  });
  it('draws arcs of equal width in record order, and the same records array drawn at a second view as a fresh one',()=>{
    expect(cv(run([bnd(1001,2001),bnd(1,1001),bnd(3001,4001)]).p).map(q=>Math.round(q.x1))).toEqual([100,0,300]);
    const rs=[...pick('dl1','dl2','far1','far2','del1','dup1','fA1','impbnd'),mt('x1',1000,'chr2',3000,true,true)],d=vd(rs),o={band:true,arcs:'on'},a=v1(0,6000,600),b=v1(2000,8000,600);
    draw(d,a,70,o);const again=draw(d,b,70,o),fresh=draw(vd([...rs]),b,70,o);
    expect(again.p.calls).toEqual(fresh.p.calls);expect(again.r).toEqual(fresh.r);expect(cv(again.p).length).toBeGreaterThan(3);
  });
  it('dashes an IMPRECISE arc 4 3',()=>{
    expect(cv(run(pick('impbnd')).p)[0].dash).toEqual([4,3]);expect(cv(run(pick('dl1')).p)[0].dash).toBeUndefined();
  });
  it('strokes 3 px when either line of the pair is selected',()=>{
    const [d1,d2]=pick('dl1','dl2');
    expect(cv(run([d1,d2],{selected:variantKey(d2)}).p)[0].width).toBe(3);expect(cv(run([d1,d2],{selected:variantKey(d1)}).p)[0].width).toBe(3);
    expect(cv(run([d1,d2]).p)[0].width).toBe(1.5);expect(cv(run([d1],{selected:variantKey(d2)}).p)[0].width).toBe(1.5);
  });
  it('matches a mate named 1 on a chr1 view',()=>{
    expect(cv(run(pick('alias')).p).map(q=>[q.x1,q.x2])).toEqual([[100,500]]);
    expect(cv(run(pick('alias'),{},70,{...v1(),contig:'1'}).p)).toHaveLength(1);
    expect(cv(run(pick('alias'),{},70,{...v1(),contig:'chr2'}).p)).toHaveLength(0);
  });
  it('draws a stub, not a true arc, when the far foot lies past 2 column widths',()=>{
    const v=v1(37000,40000,600),{p,r}=run(pick('far1','far2'),{},70,v),w=(q:Extract<Call,{k:'curve'}>)=>q.x2-q.x1;
    expect(cv(p).map(w)).toEqual([-14]);expect(r.arcs).toMatchObject({cls:['bnd'],drawn:1,omitted:0});
    const a=run(pick('far1'),{},70,v1(0,6000,600));expect(cv(a.p).map(w)).toEqual([14]);expect(a.r.arcs?.drawn).toBe(1);
  });
  it('places glyphs at mark 51 with a band and at h/2 without, and draws no arc under 34 px',()=>{
    const s:VcfRecord={...bnd(1,2),cls:'snv',mate:undefined,start:2999,end:3000,pos:3000},mid=(p:Rec)=>p.rects.filter(q=>q.w===3&&q.h===14).map(q=>q.y+q.h/2);
    expect(mid(run([s]).p)).toEqual([51]);expect(mid(draw(vd([s]),v1(),70,{}).p)).toEqual([35]);
    const t=run([bnd(1,2001),s],{},30);expect(cv(t.p)).toHaveLength(0);expect(mid(t.p)).toEqual([15]);expect(t.r.arcs).toBeUndefined();
  });
  it('keeps the glyph calls of the base without o.band',()=>{
    const rs=pick('del1','dup1','fA1'),a=draw(vd(rs),v1(),70,{}),b=draw(vd(rs),v1(),70,{band:undefined});
    expect(a.p.calls).toEqual(b.p.calls);expect(cv(a.p)).toHaveLength(0);expect(a.r.arcs).toBeUndefined();
    expect(a.p.calls.some(q=>q.k==='rect'&&Math.abs(q.y+7-35)<20)).toBe(true);
  });
  it('sets r.arcs with the classes drawn',()=>{
    const {r}=run(pick('del1','dup1','inv1','fA1'),{arcs:'on'});expect(r.arcs).toEqual({cls:['del','dup','inv','bnd'],drawn:4,omitted:0});
    expect(run(pick('del1')).r.arcs).toEqual({cls:[],drawn:0,omitted:0});
  });
  const stubs=(p:Rec)=>cv(p).filter(q=>q.cy===q.y1-16&&Math.abs(q.cx-q.x1)===5);
  const lbl=(p:Rec)=>p.texts.filter(q=>q.o.fill===c.muted);
  it('draws a stub toward the mate on the same contig and by lead on another contig',()=>{
    const v=v1(0,3000,600),far=cv(run(pick('far1'),{},70,v).p)[0];
    expect(far).toMatchObject({x1:200,y1:40,cx:205,cy:24,x2:214,y2:24});
    const f2=cv(run(pick('far2'),{},70,v1(36000,40000,800)).p)[0];expect(f2.x2-f2.x1).toBe(-14);expect(f2.cx-f2.x1).toBe(-5);
    const o=(lead:boolean|undefined)=>{const q=mt('o',1000,'chr2',3000,true,true);q.mate!.lead=lead;return cv(run([q]).p)[0];};
    expect(o(true).x2-o(true).x1).toBe(14);expect(o(false).x2-o(false).x1).toBe(-14);expect(o(undefined).x2-o(undefined).x1).toBe(14);
  });
  it('points a single breakend stub to its open side with no label',()=>{
    const sg=(id:string,side:'left'|'right')=>rec(id,1000,side==='right'?'A[.':'.]A',{sv:{single:side}});
    const {p}=run([sg('sR1','right')]),l=run([sg('sL1','left')]).p;
    expect(cv(p)[0].x2-cv(p)[0].x1).toBe(14);expect(cv(l)[0].x2-cv(l)[0].x1).toBe(-14);expect(p.texts.length).toBe(0);expect(l.texts.length).toBe(0);
  });
  it('labels a stub with the mate locus in muted text and skips an overlapping label',()=>{
    const {p}=run([mt('x1',1000,'chr2',3000,true,true)]);expect(lbl(p).map(q=>q.s)).toEqual(['chr2:3,000']);
    expect(lbl(p)[0]).toMatchObject({x:100+17,y:24,o:{align:'left',fill:c.muted,font:`11px ${c.font}`}});
    const l=run([mt('x1',1000,'chr2',3000,true,true),mt('x2',1020,'chr2',4000,true,true)]).p;expect(cv(l)).toHaveLength(2);expect(lbl(l)).toHaveLength(1);
    const m=run([mt('y1',1000,'chr2',3000,false,true)]).p;expect(lbl(m)[0].o.align).toBe('right');
  });
  it('labels <ctg1> and chrUn mates as given, and puts a mate at position 0 at the contig edge',()=>{
    const {p}=run([mt('u1',1000,'<ctg1>',12,true,true),mt('u2',2000,'chrUn',1234567,true,true)]);
    expect(lbl(p).map(q=>q.s)).toEqual(['<ctg1>:12','chrUn:1,234,567']);
    const z=run([mt('z1',1000,'chr1',0,false,false)]).p;expect(cv(z)).toHaveLength(1);expect(cv(z)[0].x1).toBe(0);expect(cv(z)[0].x2).toBeCloseTo(99.9,9);expect(lbl(z)).toHaveLength(0);
  });
  it('draws CIPOS and CIEND as 2 px bars on the baseline',()=>{
    const q=sym('del2imp',3000,3500,'DEL');q.sv!.ci=[-50,50];q.sv!.ce=[-20,30];
    const bars=(p:Rec)=>p.rects.filter(r=>r.h===2&&r.y===39);
    const b=bars(run([q],{arcs:'on'}).p);expect(b).toHaveLength(2);expect([b[0].x,b[0].w,b[1].x,b[1].w].map(n=>+n.toFixed(6))).toEqual([295.1,10,348,5]);expect(b[0].fill).toBe(c.variant.del);
    expect(bars(run([q]).p)).toHaveLength(0);
  });
  it('gives an arc under 16 px 1 hit box, a wider one 8, and a stub 1 box 14 px wide, each with the record index',()=>{
    const nq=bnd(100,201),near=run([rec('g',1,'N'),nq]),a=near.r.hits.filter(h=>h.i!==undefined),ah=6+0.35*10.1;
    expect(a).toHaveLength(1);expect(a[0]).toMatchObject({i:1,key:variantKey(nq)});expect(a[0].x).toBeCloseTo(6,9);expect(a[0].w).toBeCloseTo(18.1,9);expect(a[0].y).toBeCloseTo(40-ah-4,9);expect(a[0].h).toBeCloseTo(ah+6,9);
    const wq=bnd(1,4001),wh=run([wq]).r.hits.filter(h=>h.i===0);expect(wh).toHaveLength(8);expect(wh[0].key).toBe(variantKey(wq));
    expect(wh[0].x).toBeCloseTo(-2.9,9);expect(wh[0].w).toBeCloseTo(56,9);expect(wh[0].y).toBeCloseTo(22.125,9);expect(wh[0].h).toBeCloseTo(20.875,9);
    const st=run([mt('x1',1000,'chr2',3000,true,true)]),sh=st.r.hits.filter(h=>h.i===0);expect(sh).toEqual([{x:100,y:22,w:14,h:20,key:variantKey(mt('x1',1000,'chr2',3000,true,true)),i:0}]);
    const sl=run([mt('x1',1000,'chr2',3000,false,true)]).r.hits[0];expect(sl.x).toBeCloseTo(85.9,9);
  });
  it('lets a glyph win over the arc at its foot',()=>{
    const q=mt('x1',1000,'chr2',3000,true,true),{r}=run([q]),g=r.hits.find(h=>h.i===undefined)!;
    expect(g).toBeDefined();const cx=g.x+g.w/2,cy=g.y+g.h/2;expect(lastHit(r.hits,cx,cy)).toBe(g);
  });
  it('writes one Q path per drawn arc and stub in SVG',()=>{
    const d=vd(pick('dl1','far1','impbnd')),sp=new SvgPainter(600,70),r=drawTrack(sp,d,v1(0,6000,600),70,{band:true},c),t=sp.toString();
    expect((t.match(/ Q /g)??[]).length).toBe(r.arcs!.drawn);expect(r.arcs!.drawn).toBe(3);expect(t).toContain('stroke-dasharray="4 3"');
  });
  const hitAt=(i:number)=>({x:0,y:0,w:1,h:1,key:'k',i});
  const rd=(rs:VcfRecord[],o:any={arcs:'on'})=>readArc(vd(rs),o,c,hitAt(0)).map(l=>l.text);
  it('reads the 4 lines of an arc box in the arc color',()=>{
    const q=pick('dl1'),{r}=run(q),a=r.hits.find(h=>h.i!==undefined)!,ls=readout(vd(q),v1(),70,{band:true},c,a.x+a.w/2,a.y+a.h/2,r.hits);
    expect(ls.map(l=>l.text)).toEqual(['dl1: chr1:1,000 to chr1:5,001','4,000 bp apart','Join: after this base: chr1:5,001 and the bases to its right']);
    expect(ls.every(l=>l.color===c.variant.bnd)).toBe(true);expect(readArc(vd(q),{},c,{...a,i:0})).toEqual(ls);
  });
  it('reads a symbolic DEL, an imprecise breakend, a single breakend and a mate on another contig',()=>{
    const del=rec('delboth',20000,'<DEL>',{cls:'sv',start:19999,end:21000,sv:{type:'DEL',end:21000}});
    expect(rd([del])).toEqual(['delboth: chr1:20,001 to chr1:21,000','1,000 bp']);expect(readArc(vd([del]),{},c,hitAt(0))[0].color).toBe(c.variant.del);
    const ib=mt('impbnd',19000,'chr1',27000,true,false,{sv:{imprecise:true,ci:[-20,20]}});
    expect(rd([ib])).toEqual(['impbnd: chr1:19,000 to chr1:27,000','8,000 bp apart','IMPRECISE, CIPOS -20,20','Join: after this base: chr1:27,000 and the bases to its left, reverse complemented']);
    const ce=rec('d2',100,'<DEL>',{cls:'sv',start:99,end:600,sv:{type:'DEL',end:600,imprecise:true,ci:[-5,5],ce:[-3,4]}});expect(rd([ce])[2]).toBe('IMPRECISE, CIPOS -5,5, CIEND -3,4');
    const sr=rec('sR1',21000,'A.',{sv:{single:'right'}});expect(rd([sr])).toEqual(['sR1: chr1:21,000, single breakend, open to the right']);
    expect(rd([rec('.',21000,'.A',{sv:{single:'left'}})])).toEqual(['BND: chr1:21,000, single breakend, open to the left']);
    expect(rd([mt('x1',15000,'chr2',3000,true,true)])).toEqual(['x1: chr1:15,000 to chr2:3,000','other contig','Join: after this base: chr2:3,000 and the bases to its right']);
    const al=rec('b',1000,'N',{mate:{contig:'1',pos:5001,lead:true}});expect(rd([al])).toEqual(['b: chr1:1,000 to 1:5,001','4,000 bp apart']);
  });
  it('gives no lines over a glyph without an arc box, as on the base',()=>{
    const q=pick('dl1'),{r}=run(q),g=r.hits.find(h=>h.i===undefined)!;
    expect(readout(vd(q),v1(),70,{band:true},c,g.x+g.w/2,g.y+g.h/2,r.hits)).toEqual([]);expect(readout(vd(q),v1(),70,{band:true},c,5,5)).toEqual([]);
    expect(readArc(vd(q),{},c,undefined)).toEqual([]);expect(readArc(vd(q),{},c,hitAt(7))).toEqual([]);expect(readArc(vd([rec('p',5,'C')]),{},c,hitAt(0))).toEqual([]);
  });
  it('keeps the signal readout with hits',()=>{
    const s:SignalData={type:'signal',start:0,end:2,truncated:false,how:'mean',values:new Float32Array([1,2,3,4]),series:2};
    expect(readout(s,v1(0,2,100),60,{} as any,c,10,30)).toEqual(readout(s,v1(0,2,100),60,{} as any,c,10,30,[]));
  });
});
