import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {inflate} from '../src/genome/bgzf';
import {parseTbi,parseCsi,readIndex,queryLines,vcfSpan} from '../src/genome/tabix';
import {TabixFile} from '../src/formats/tabix-file';
import {open} from '../src/formats/source';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
const src=(b:Uint8Array)=>{const r=open(b);return {read:(s:number,e:number)=>r.read(s,e)};};
describe('tabix index changes',()=>{
  it('parseCsi accepts an empty aux field',async()=>{
    const c=await readIndex(raw('reads.bam.csi'));
    expect(c.contigs).toEqual([]);expect(c.format).toBe('generic');expect(c.chunksAt(0,5000,6000).length).toBeGreaterThan(0);
    expect(c.chunksAt(9,0,10)).toEqual([]);expect(c.chunksAt(0,10,10)).toEqual([]);
    const bad=new Uint8Array(32);bad.set([67,83,73,1]);bad[12]=8;expect(()=>parseCsi(bad)).toThrow(/tabix header/);
  });
  it('parseCsi rejects min_shift outside 0 to 31 and depth outside 0 to 10',()=>{
    const csi=(sh:number,dp:number)=>{const b=new Uint8Array(20),v=new DataView(b.buffer);b.set([67,83,73,1]);v.setInt32(4,sh,true);v.setInt32(8,dp,true);return b;};
    for(const [a,d] of [[14,11],[-1,5],[32,5],[14,-1],[14,0x7fffffff]])expect(()=>parseCsi(csi(a,d))).toThrow(/out of range/);
    expect(parseCsi(csi(31,10)).chunksAt(0,0,10)).toEqual([]);expect(parseCsi(csi(0,0)).contigs).toEqual([]);
  });
  it('chunks prefers the exact contig name',()=>{
    const names=new TextEncoder().encode('chr1\x001\x00'),n=names.length,b=new Uint8Array(36+n+2*(4+4+4+16+4+8));
    const v=new DataView(b.buffer);b.set([84,66,73,1]);v.setInt32(4,2,true);v.setInt32(8,2,true);v.setInt32(12,1,true);v.setInt32(16,2,true);v.setInt32(24,35,true);v.setInt32(32,n,true);b.set(names,36);
    let p=36+n;for(const blk of [3,5]){v.setInt32(p,1,true);v.setUint32(p+4,4681,true);v.setInt32(p+8,1,true);v.setBigUint64(p+12,BigInt(blk*65536),true);v.setBigUint64(p+20,BigInt((blk+1)*65536),true);v.setInt32(p+28,1,true);v.setBigUint64(p+32,0n,true);p+=40;}
    const t=parseTbi(b);expect(t.contigs).toEqual(['chr1','1']);
    expect(t.chunks('1',0,100)[0].start.block).toBe(5);expect(t.chunks('chr1',0,100)[0].start.block).toBe(3);expect(t.chunks('Chr1',0,100)[0].start.block).toBe(3);
  });
  it('queryLines ends a symbolic record at POS+|SVLEN| when END is absent',async()=>{
    const b=raw('variants.vcf.gz'),idx=await parseTbi(await inflate(raw('variants.vcf.gz.tbi'))),s=src(b),ids=async(a:number,z:number)=>(await queryLines(s,idx,'1',a,z)).map(l=>l.split('\t')[2]);
    const line=(await queryLines(s,idx,'1',7999,8000))[0],p=+line.split('\t')[1];expect(line).toContain('<DUP>');
    expect(await ids(p+400,p+401)).toContain('dup1');expect(await ids(p+599,p+600)).toContain('dup1');expect(await ids(p+600,p+601)).not.toContain('dup1');
    expect(await ids(9050,9051)).not.toContain('ins2');expect(await ids(8999,9000)).toContain('ins2');
  });
  it('queryLines and TabixFile keep the same last base of every symbolic record',async()=>{
    const b=raw('variants.vcf.gz'),idx=await parseTbi(await inflate(raw('variants.vcf.gz.tbi'))),s=src(b),t=new TabixFile(b,raw('variants.vcf.gz.tbi'));
    for(const x of [5998,5999,6499,6500,7999,8599,8600,8999,9000]){const a=await queryLines(s,idx,'1',x,x+1);expect(a,`window ${x}`).toEqual(await t.lines('1',x,x+1));}
  });
  it('vcfSpan: END past POS, then POS+|SVLEN| for symbolic DEL, DUP, INV and CNV, else the REF length',()=>{
    const sp=(alt:string,info:string,ref='A')=>vcfSpan(['c','10','.',ref,alt,'.','.',info]);
    expect(sp('<DEL>','SVLEN=-5')).toEqual([9,15]);expect(sp('<DUP:TANDEM>','SVLEN=5')).toEqual([9,15]);expect(sp('<INV>','SVLEN=5;END=30')).toEqual([9,30]);
    expect(sp('<CN0>','SVTYPE=CNV;SVLEN=5')).toEqual([9,15]);expect(sp('<INS>','SVLEN=50')).toEqual([9,10]);expect(sp('<DEL>','SVTYPE=INS;SVLEN=5')).toEqual([9,10]);
    expect(sp('G','SVLEN=5')).toEqual([9,10]);expect(sp('<DEL>','SVLEN=0')).toEqual([9,10]);expect(sp('<DEL>','SVLEN=0','ACGT')).toEqual([9,13]);expect(sp('<DEL>','SVLEN=-500,-300')).toEqual([9,510]);expect(sp('<DEL>','END=5',)).toEqual([9,10]);expect(sp('A','END=5','ACGT')).toEqual([9,13]);
  });
  it('queryLines matches an exact contig name before the normalized one',async()=>{
    const bgz=(t:string)=>{const g=gzipSync(Buffer.from(t)),d=g.subarray(10,g.length-8),h=Buffer.from([31,139,8,4,0,0,0,0,0,255,6,0,66,67,2,0,0,0]);h.writeUInt16LE(h.length+d.length+8-1,16);return Buffer.concat([h,d,g.subarray(g.length-8)]);};
    const A=bgz('chr1\t10\t.\tA\tC\t.\t.\t.\n'),B=bgz('1\t10\t.\tG\tT\t.\t.\t.\n'),data=new Uint8Array(Buffer.concat([A,B]));
    const names=new TextEncoder().encode('chr1\x001\x00'),n=names.length,t=new Uint8Array(36+n+2*40),v=new DataView(t.buffer);
    t.set([84,66,73,1]);v.setInt32(4,2,true);v.setInt32(8,2,true);v.setInt32(12,1,true);v.setInt32(16,2,true);v.setInt32(24,35,true);v.setInt32(32,n,true);t.set(names,36);
    let p=36+n;for(const [a,z] of [[0,A.length],[A.length,A.length+B.length]]){v.setInt32(p,1,true);v.setUint32(p+4,4681,true);v.setInt32(p+8,1,true);v.setBigUint64(p+12,BigInt(a)<<16n,true);v.setBigUint64(p+20,BigInt(z)<<16n,true);v.setInt32(p+28,1,true);v.setBigUint64(p+32,0n,true);p+=40;}
    const idx=parseTbi(t),s=src(data),ref=async(c:string)=>(await queryLines(s,idx,c,0,100)).map(l=>l.split('\t')[3]);
    expect(await ref('1')).toEqual(['G']);expect(await ref('chr1')).toEqual(['A']);expect(await ref('Chr1')).toEqual(['A']);
  });
});
