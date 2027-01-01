// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {ARC_MAX,endsOf} from '../src/browser/data/arcs';
import type {VariantData} from '../src/browser/data/types';
import {joins,type Join,type JoinCol} from '../src/browser/draw/arcs';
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
