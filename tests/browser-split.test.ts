// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {describe,expect,it} from 'vitest';
import {mateOf,seen} from '../src/browser/data/arcs';
import {BedpeReader} from '../src/formats/bedpe';
import {parseVcfLine} from '../src/formats/vcf';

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
