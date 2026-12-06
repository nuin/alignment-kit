// @vitest-environment node
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import type {Budget} from '../src/formats/limits';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
type Run=(o:{budget?:Budget})=>Promise<unknown>;
/** Ruling R8 for every reader: without a budget a query that passes the cap throws too-large; with a caller budget it truncates and sets `truncated`. The default cap is shrunk through the `budget` export. */
const check=(name:string,cap:Budget,runs:(M:typeof import('../src/formats'))=>Record<string,Run>)=>describe(name,()=>{
  let M:typeof import('../src/formats');
  beforeAll(async()=>{vi.resetModules();vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),budget:()=>({...cap})}));M=await import('../src/formats');});
  afterAll(()=>{vi.doUnmock('../src/formats/limits');vi.resetModules();});
  it('throws too-large without a budget and truncates with one',async()=>{
    for(const [n,run] of Object.entries(runs(M))){
      await expect(run({}),n).rejects.toMatchObject({code:'too-large'});
      const b={...cap};await run({budget:b});expect(b.truncated,n).toBe(true);
    }
  });
});
check('record cap',{bytes:1<<24,records:2,truncated:false},M=>({
  bam:o=>new M.BamFile(raw('reads.bam'),raw('reads.bam.bai')).read('chr1',5000,6000,o),
  bigwig:o=>new M.BigWig(raw('signal.bw')).values('chr1',0,40000,0.5,o),
  bigbed:o=>new M.BigBed(raw('extra.bb')).features('chr1',0,40000,o),
  'tabix indexed':o=>new M.TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')).lines('1',0,40000,o),
  'tabix in memory':o=>new M.TabixFile(raw('variants.vcf')).lines('1',0,40000,o),
  vcf:o=>new M.VcfReader(raw('variants.vcf')).records('1',0,40000,o),
  gff:o=>new M.GffReader(raw('genes.gff3.gz'),raw('genes.gff3.gz.tbi')).features('chr1',0,40000,o)
}));
check('byte cap',{bytes:1000,records:1e6,truncated:false},M=>({
  twobit:o=>new M.TwoBit(raw('ref.2bit')).seq('chr1',0,5000,o),
  fasta:o=>new M.IndexedFasta(raw('ref.fa'),raw('ref.fa.fai')).seq('chr1',0,5000,o),
  'bgzip fasta':o=>new M.IndexedFasta(raw('ref.fa.gz'),raw('ref.fa.gz.fai'),raw('ref.fa.gz.gzi')).seq('chr1',0,5000,o),
  bigwig:o=>new M.BigWig(raw('signal.bw')).values('chr1',0,40000,0.5,o),
  'tabix indexed':o=>new M.TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')).lines('1',0,40000,o)
}));
