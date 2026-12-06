import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {inflate} from '../src/genome/bgzf';
import {parseTbi,parseCsi,readIndex,queryLines} from '../src/genome/tabix';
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
  it('chunks prefers the exact contig name',()=>{
    const names=new TextEncoder().encode('chr1\x001\x00'),n=names.length,b=new Uint8Array(36+n+2*(4+4+4+16+4+8));
    const v=new DataView(b.buffer);b.set([84,66,73,1]);v.setInt32(4,2,true);v.setInt32(8,2,true);v.setInt32(12,1,true);v.setInt32(16,2,true);v.setInt32(24,35,true);v.setInt32(32,n,true);b.set(names,36);
    let p=36+n;for(const blk of [3,5]){v.setInt32(p,1,true);v.setUint32(p+4,4681,true);v.setInt32(p+8,1,true);v.setBigUint64(p+12,BigInt(blk*65536),true);v.setBigUint64(p+20,BigInt((blk+1)*65536),true);v.setInt32(p+28,1,true);v.setBigUint64(p+32,0n,true);p+=40;}
    const t=parseTbi(b);expect(t.contigs).toEqual(['chr1','1']);
    expect(t.chunks('1',0,100)[0].start.block).toBe(5);expect(t.chunks('chr1',0,100)[0].start.block).toBe(3);expect(t.chunks('Chr1',0,100)[0].start.block).toBe(3);
  });
  it('queryLines ends a symbolic record at SVLEN when END is absent',async()=>{
    const b=raw('variants.vcf.gz'),idx=await parseTbi(await inflate(raw('variants.vcf.gz.tbi'))),s=src(b),ids=async(a:number,z:number)=>(await queryLines(s,idx,'1',a,z)).map(l=>l.split('\t')[2]);
    const line=(await queryLines(s,idx,'1',7999,8000))[0],p=+line.split('\t')[1];expect(line).toContain('<DUP>');
    expect(await ids(p+400,p+401)).toContain('dup1');expect(await ids(p+598,p+599)).toContain('dup1');expect(await ids(p+599,p+600)).not.toContain('dup1');
    expect(await ids(9050,9051)).not.toContain('ins2');expect(await ids(8999,9000)).toContain('ins2');
  });
  it('queryLines matches an exact contig name before the normalized one',async()=>{
    const b=raw('variants.vcf.gz'),idx=await parseTbi(await inflate(raw('variants.vcf.gz.tbi')));
    expect((await queryLines(src(b),idx,'1',0,100000)).length).toBeGreaterThan(5);expect((await queryLines(src(b),idx,'chr1',0,100000)).length).toBeGreaterThan(5);
  });
});
