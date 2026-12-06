// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {openAsBlob,readFileSync} from 'node:fs';
import {BamFile,BigBed,BigWig,GffReader,IndexedFasta,TabixFile,TwoBit,VcfReader} from '../src/formats';
const fx='tests/fixtures/browser/',blob=(f:string)=>openAsBlob(fx+f),exp=(n:string)=>readFileSync(fx+'expected/'+n,'utf8').split('\n').filter(Boolean);
const seqOf=(n:string)=>exp(n).filter(l=>l[0]!=='>').join('');
describe('formats entry in Node (fs.openAsBlob)',()=>{
  it('IndexedFasta',async()=>{const f=new IndexedFasta(await blob('ref.fa'),await blob('ref.fa.fai'));expect((await f.seq('chr1',1000,1300)).toUpperCase()).toBe(seqOf('ref.v0.chr1_1000-1300.txt').toUpperCase());});
  it('TwoBit',async()=>{const t=new TwoBit(await blob('ref.2bit'));expect(await t.seq('chr1',1000,1300)).toBe(seqOf('ref.v0.chr1_1000-1300.txt'));});
  it('TabixFile',async()=>{const t=new TabixFile(await blob('blocks.bed.gz'),await blob('blocks.bed.gz.tbi'));expect((await t.lines('chr1',0,5000)).length).toBe(exp('blocks.chr1_1-5000.txt').length);});
  it('VcfReader',async()=>{const v=new VcfReader(await blob('variants.vcf.gz'),await blob('variants.vcf.gz.tbi')),r=await v.records('1',0,6000);expect(r.map(x=>x.pos)).toEqual(exp('variants.1_1-6000.txt').map(l=>+l.split('\t')[1]));});
  it('GffReader',async()=>{const g=new GffReader(await blob('genes.gff3.gz'),await blob('genes.gff3.gz.tbi')),f=await g.features('chr1',0,3000);expect(f[0].start).toBe(499);expect(f[0].end).toBe(3414);});
  it('BamFile',async()=>{const b=new BamFile(await blob('reads.bam'),await blob('reads.bam.bai')),r=await b.read('chr1',5000,6000);expect(r.n).toBe(exp('reads.chr1_5001-6000.txt').length);});
  it('BigWig',async()=>{const w=new BigWig(await blob('signal.bw')),b=await w.values('chr1',0,2000,0.5);expect(b.start[0]).toBe(0);expect(b.mean[1]).toBeCloseTo(0.544,3);});
  it('BigBed',async()=>{const b=new BigBed(await blob('extra.bb')),r=await b.features('chr1',0,5000);expect(r.map(x=>x.name)).toEqual(exp('extra.bb.txt').map(l=>l.split('\t')[3]).slice(0,r.length));expect(r.length).toBe(2);});
});
