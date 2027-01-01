// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {LIGHT as c} from '../src/browser/colors';
import {ARC_MAX,endsOf,variantRows} from '../src/browser/data/arcs';
import type {VariantData} from '../src/browser/data/types';
import {drawArcs,drawJoins,joins,readArc,type Join,type JoinCol} from '../src/browser/draw/arcs';
import {lastHit,type Drawn,type Hit,type Painter} from '../src/browser/painter';
import {variantKey} from '../src/browser/draw/variant';
import {BedpeReader} from '../src/formats/bedpe';
import {parseVcfLine,type VcfRecord} from '../src/formats/vcf';

const enc=(t:string)=>new Uint8Array(Buffer.from(t)),brow=async(line:string,contig:string,all=true)=>new BedpeReader(enc(`#h\n${line}\n`)).records(contig,0,1e6,{all});
const rec=(l:string)=>parseVcfLine(l)!,vd=(rs:VcfRecord[])=>({records:rs}) as unknown as VariantData;
const col=(contig:string,start:number,end:number,left:number,rs?:VcfRecord[]):JoinCol=>({d:rs&&vd(rs),v:{contig,start,end,width:end-start},left});
const bnd=(c:string,pos:number,id:string,alt:string,mate='',extra='')=>rec(`${c}\t${pos}\t${id}\tN\t${alt}\t.\tPASS\tSVTYPE=BND${mate&&`;MATEID=${mate}`}${extra}`);
const B1=()=>rec('chr1\t1000\tb1\tA\tA]chr2:5000]\t.\tPASS\tSVTYPE=BND;MATEID=b2'),B2=()=>rec('chr2\t5000\tb2\tG\tG]chr1:1000]\t.\tPASS\tSVTYPE=BND;MATEID=b1');
const ONE1=()=>rec('chr1\t1100\tone1\tA\tA]chr2:5100]\t.\tPASS\tSVTYPE=BND');
const C0=(rs?:VcfRecord[])=>col('chr1',800,1300,0,rs),C1=(rs?:VcfRecord[])=>col('chr2',4800,5300,508,rs);
describe('joins',()=>{
  it('source a: halves of one key in 2 columns give one join with a record index at each end',()=>{
    const b1=B1(),b2=B2(),{js,cut}=joins([C0([b1]),C1([b2])],false,0);
    expect(js.length).toBe(1);const j=js[0] as Join;
    expect(j.c).toEqual([0,1]);expect(j.i).toEqual([0,0]);expect(j.k).toEqual([variantKey(b1),variantKey(b2)]);expect(j.x).toEqual([200,708]);expect(j.key).toBe(endsOf(b1)!.key);expect(cut).toBe(0);
  });
  it('source b: an indexed BEDPE row, a one-line BND and a dense far column join from the near end',async()=>{
    const [row]=await brow('chr1\t999\t1000\tchr2\t4999\t5000\te1\t0\t+\t-','chr1',false),one=ONE1(),{js}=joins([C0([row,one]),C1([])],false,0);
    expect(js.length).toBe(2);expect(js.map(j=>j.i)).toEqual([[0,-1],[1,-1]]);expect(js.map(j=>j.k[1])).toEqual(['','']);expect(js.map(j=>j.x[1])).toEqual([707,808]);
  });
  it('source b joins toward a far column with no data in hand (R11)',()=>{
    const one=ONE1(),a=joins([C0([one]),C1()],false,0);expect(a.js.length).toBe(1);expect(a.js[0].i).toEqual([0,-1]);
    expect(joins([C0([one]),col('chr3',4800,5300,508)],false,0).js).toEqual([]);
  });
  it('a key with both ends in the view of one column gives no join',async()=>{
    const [row]=await brow('chr1\t999\t1000\tchr1\t1049\t1050\tsame\t0\t+\t-','chr1',false),r=joins([C0([row]),C1([])],false,0);
    expect(r.js).toEqual([]);expect(r.cut).toBe(0);
  });
  it('the cap takes the active column first, then columns left to right, then record order',()=>{
    const cs=[0,1,2].map(k=>{const n=`chr${(k+1)%3+1}`,rs=Array.from({length:200},(_,j)=>bnd(`chr${k+1}`,1000+10*j,`k${k}_${j}`,`A]${n}:${1000+10*j}]`));return col(`chr${k+1}`,0,100000,k*1008,rs);});
    const {js,cut}=joins(cs,false,1);expect(js.length).toBe(ARC_MAX);expect(cut).toBe(100);
    const o=js.map(j=>j.i[0]>=0?j.c[0]:j.c[1]);expect(o.slice(0,200)).toEqual(Array(200).fill(1));expect(o.slice(200,400)).toEqual(Array(200).fill(0));expect(o.slice(400)).toEqual(Array(100).fill(2));
    for(const [a,b] of [[0,200],[200,400],[400,500]])for(let q=a+1;q<b;q++)expect(js[q].i[js[q].i[0]>=0?0:1]).toBeGreaterThan(js[q-1].i[js[q-1].i[0]>=0?0:1]);
  });
  it('cut counts each key left out once',()=>{
    const r0:VcfRecord[]=[],r1:VcfRecord[]=[];for(let n=0;n<520;n++){const p=1000+10*n;r0.push(bnd('chr1',p,`p${n}a`,`A]chr2:${p}]`,`p${n}b`));r1.push(bnd('chr2',p,`p${n}b`,`G]chr1:${p}]`,`p${n}a`));}
    const {js,cut}=joins([col('chr1',0,100000,0,r0),col('chr2',0,100000,508,r1)],false,0);expect(js.length).toBe(500);expect(cut).toBe(20);
  });
  it('under on, a DEL with END, a DUP with SVLEN only and an INV join; otherwise only BND and BEDPE',()=>{
    const rs=[rec('chr1\t1000\tdel1\tN\t<DEL>\t.\tPASS\tSVTYPE=DEL;END=5000'),rec('chr1\t1010\tdup1\tN\t<DUP>\t.\tPASS\tSVTYPE=DUP;SVLEN=4000'),rec('chr1\t1020\tinv1\tN\t<INV>\t.\tPASS\tSVTYPE=INV;END=5100'),bnd('chr1',1100,'one2','A]chr1:5100]')];
    const cs=()=>[col('chr1',800,1300,0,rs),col('chr1',4800,5300,508)];
    expect(joins(cs(),true,0).js.map(j=>j.cls)).toEqual(['del','dup','inv','bnd']);expect(joins(cs(),false,0).js.map(j=>j.cls)).toEqual(['bnd']);
  });
  it('a key joins once per track; a third column with the key gets none (R12)',()=>{
    const b1=B1(),b2=B2(),c2=(rs:VcfRecord[])=>col('chr2',4800,5300,1016,rs);
    expect(joins([C0([b1]),C1([b2]),c2([b2])],false,0).js.map(j=>j.c)).toEqual([[0,1]]);
    expect(joins([C0([b1]),c2([b2]),C1([b2])],false,0).js.map(j=>j.c)).toEqual([[0,1]]);
  });
  it('builds the index once per records array',()=>{
    const a=[rec('chr1\t1000\tb1\tA\tA]chr2:5000]\t.\tPASS\tSVTYPE=BND;MATEID=b2;IMPRECISE')],b=[B2()],cs=[C0(a),C1(b)],first=joins(cs,false,0);
    expect(first.js.length).toBe(1);expect(first.js[0].dash).toBe(true);a.length=0;b.length=0;expect(joins(cs,false,0)).toEqual(first);
  });
});
const jn=(x:[number,number],o:Partial<Join>={}):Join=>({key:'k',cls:'bnd',dash:false,c:[0,1],i:[3,-1],k:['a',''],x,...o});
const rp=()=>{
  const o={curves:[] as {q:number[];stroke:string;w?:number;dash?:number[]}[],clips:[] as number[][]};
  const p={curves:(q:number[],stroke:string,w?:number,dash?:number[])=>{o.curves.push({q:[...q],stroke,w,dash});},clip:(x:number,y:number,w:number,h:number,fn:()=>void)=>{o.clips.push([x,y,w,h]);fn();}} as unknown as Painter;
  return {p,o};
};
const bndRec=(id:string,pos:number,mc:string,mp:number):VcfRecord=>({contig:'chr1',pos,id,ref:'A',alt:['N'],qual:60,filter:'PASS',info:{},start:pos-1,end:pos,cls:'bnd',samples:'',mate:{contig:mc,pos:mp,lead:true,right:true}});
const vdata=(records:VcfRecord[]):VariantData=>({type:'variant',start:0,end:6000,truncated:false,records,at:{start:Int32Array.from(records,x=>x.start),end:Int32Array.from(records,x=>x.end),cls:new Uint8Array(records.length)}});
describe('drawJoins',()=>{
  it('draws one quadratic per join on the band floor, apex min(band - 6, 6 + 0.35 dx)',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,140]),jn([400,100],{key:'k2'})],70,undefined,c,[[],[]],[0,300]);
    const q=o.curves.flatMap(z=>z.q);
    expect(q).toEqual([100,40,120,0,140,40,100,40,250,-28,400,40]); // dx 40: apex 20; dx 300: apex 34, ends sorted
  });
  it('colors by class with --ak-var-bnd, -del, -ins for DUP and -sv for INV; 1.5 px, 3 px selected, dash [4, 3] IMPRECISE',()=>{
    const js=[jn([10,60],{key:'b'}),jn([10,60],{key:'d',cls:'del'}),jn([10,60],{key:'u',cls:'dup'}),jn([10,60],{key:'v',cls:'inv'}),jn([10,60],{key:'i',dash:true}),jn([10,60],{key:'s'})];
    const {p,o}=rp();drawJoins(p,js,70,'s',c,[[],[]],[0,0]);
    const g=(s:string,w:number,d?:number[])=>o.curves.some(z=>z.stroke===s&&z.w===w&&String(z.dash)===String(d));
    expect([g(c.variant.bnd,1.5),g(c.variant.del,1.5),g(c.variant.ins,1.5),g(c.variant.sv,1.5),g(c.variant.bnd,1.5,[4,3]),g(c.variant.bnd,3)]).toEqual(Array(6).fill(true));
    expect(o.curves.at(-1)!.w).toBe(3); // the selected join draws last
  });
  it('clips to the band, y 0 to the band floor',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,400])],70,undefined,c,[[],[]],[0,300]);
    expect(o.clips).toEqual([[0,0,402,40]]);
  });
  it('pushes a 12 px box from y 2 to the band floor at each end into that column hits, with key and i',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420],{i:[3,5],k:['a','b']})],70,undefined,c,h,[0,300]);
    expect(h).toEqual([[{x:94,y:2,w:12,h:38,key:'a',i:3}],[{x:114,y:2,w:12,h:38,key:'b',i:5}]]);
  });
  it('pushes the near end box only under source b',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420])],70,undefined,c,h,[0,300]); // i [3,-1], k ['a','']
    expect(h[0]).toHaveLength(1);expect(h[1]).toEqual([]);
    expect(()=>drawJoins(rp().p,[jn([100,420],{i:[3,5]})],70,undefined,c,[[],undefined],[0,300])).not.toThrow();
  });
  it('readArc reads a source a join from either end',()=>{
    const r0=bndRec('n1',1000,'chr1',2000),r1=bndRec('n2',2000,'chr2',1000),ds=[vdata([r0]),vdata([r1])],h:Hit[][]=[[],[]];
    drawJoins(rp().p,[jn([100,420],{i:[0,0],k:['k0','k1']})],70,undefined,c,h,[0,300]);
    const t=(col:number)=>readArc(ds[col],{},c,lastHit(h[col],h[col][0].x+6,10)).map(z=>z.text)[0];
    expect([t(0).startsWith('n1:'),t(1).startsWith('n2:')]).toEqual([true,true]);
  });
  it('drawArcs skips a key in o.links and keeps its class in r.arcs.cls',()=>{
    const a=bndRec('n1',1000,'chr1',2000),b=bndRec('n2',3000,'chr1',4000),k=endsOf(a)!.key,r={hidden:0,hits:[],legend:[]} as Drawn;
    const {p,o}=rp();drawArcs(p,vdata([a,b]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([k])},c,r);
    expect(o.curves.flatMap(z=>z.q)).toHaveLength(6); // only the second key draws
    expect(r.hits.every(z=>z.key===variantKey(b))).toBe(true);
    const only=bndRec('d1',1000,'chr1',2000),r2={hidden:0,hits:[],legend:[]} as Drawn;
    drawArcs(rp().p,vdata([only]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([endsOf(only)!.key])},c,r2);
    expect(r2.arcs).toEqual({cls:['bnd'],drawn:0,omitted:0});
  });
  it('the arc note count leaves joined keys out',()=>{
    const rs=Array.from({length:501},(_,i)=>bndRec(`s${i}`,100+i,'chr1',3000+3*i)),w={contig:'chr1',start:0,end:6000,width:600};
    const run=(l?:Set<string>)=>{const r={hidden:0,hits:[],legend:[]} as Drawn;drawArcs(rp().p,vdata(rs),w,70,{band:true,arcs:'on',links:l},c,r);return r.arcs!;};
    expect(run()).toMatchObject({drawn:500,omitted:1});
    expect(run(new Set([endsOf(rs[0])!.key]))).toMatchObject({drawn:500,omitted:0});
  });
});
