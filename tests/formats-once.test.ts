// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {BamFile,BigBed,BigWig,BrowserTrackError,GffReader,IndexedFasta,TabixFile,TwoBit,VcfReader} from '../src/formats';
import {once} from '../src/formats/once';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
type Run=(s?:AbortSignal)=>Promise<unknown>;
/** Each case builds a fresh reader over its inputs (bytes, or https://h.test/<fixture> URLs) and returns one query on it. */
const cases:[string,(i:(n:string)=>Uint8Array|string)=>Run][]=[
  ['TwoBit seq',i=>{const t=new TwoBit(i('ref.2bit'));return s=>t.seq('chr1',0,100,{signal:s});}],
  ['TwoBit contigs',i=>{const t=new TwoBit(i('ref.2bit'));return s=>t.contigs(s);}],
  ['IndexedFasta',i=>{const f=new IndexedFasta(i('ref.fa'),i('ref.fa.fai'));return s=>f.seq('chr1',0,100,{signal:s});}],
  ['bgzip IndexedFasta',i=>{const f=new IndexedFasta(i('ref.fa.gz'),i('ref.fa.gz.fai'),i('ref.fa.gz.gzi'));return s=>f.seq('chr1',0,100,{signal:s});}],
  ['TabixFile indexed',i=>{const t=new TabixFile(i('variants.vcf.gz'),i('variants.vcf.gz.tbi'));return s=>t.lines('1',0,6000,{signal:s});}],
  ['TabixFile in memory',i=>{const t=new TabixFile(i('variants.vcf.gz'));return s=>t.lines('1',0,6000,{signal:s});}],
  ['VcfReader header',i=>{const v=new VcfReader(i('variants.vcf.gz'),i('variants.vcf.gz.tbi'));return s=>v.header(s);}],
  ['GffReader',i=>{const g=new GffReader(i('genes.gff3.gz'),i('genes.gff3.gz.tbi'));return s=>g.features('chr1',0,3000,{signal:s});}],
  ['BamFile',i=>{const b=new BamFile(i('reads.bam'),i('reads.bam.bai'));return s=>b.read('chr1',5000,6000,{signal:s});}],
  ['BigWig',i=>{const w=new BigWig(i('signal.bw'));return s=>w.values('chr1',0,2000,0.5,{signal:s});}],
  ['BigBed',i=>{const b=new BigBed(i('extra.bb'));return s=>b.features('chr1',0,40000,{signal:s});}]
];
const files=['ref.2bit','ref.fa','ref.fa.fai','ref.fa.gz','ref.fa.gz.fai','ref.fa.gz.gzi','variants.vcf.gz','variants.vcf.gz.tbi','genes.gff3.gz','genes.gff3.gz.tbi','reads.bam','reads.bam.bai','signal.bw','extra.bb'];
/** A Range host for the fixtures whose first request fails like a blocked CORS fetch. */
const flakyHost=()=>{
  let down=true;
  return vi.fn(async(u:string,init:RequestInit={})=>{
    if(down){down=false;throw new TypeError('Failed to fetch');}
    const f=raw(new URL(u).pathname.slice(1)),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init.headers).get('Range')||'')!,s=+m[1],e=Math.min(+m[2],f.length-1);
    if(s>=f.length)return new Response(null,{status:416});
    return new Response(f.slice(s,e+1) as BodyInit,{status:206,headers:{'Content-Range':`bytes ${s}-${e}/${f.length}`}});
  });
};
afterEach(()=>vi.unstubAllGlobals());
describe('shared loads and per-caller abort',()=>{
  for(const [n,make] of cases){
    it(`${n}: an aborted call leaves the next call working`,async()=>{
      const run=make(raw),c=new AbortController();c.abort();
      await expect(run(c.signal)).rejects.toMatchObject({name:'AbortError'});await expect(run()).resolves.toBeDefined();
    });
    it(`${n}: one caller's abort during the load rejects only that caller`,async()=>{
      const run=make(raw),c=new AbortController(),a=run(c.signal),b=run();c.abort();
      await expect(a).rejects.toMatchObject({name:'AbortError'});await expect(b).resolves.toBeDefined();await expect(run()).resolves.toBeDefined();
    });
    it(`${n}: a failed fetch is not cached, so the next call retries`,async()=>{
      let hit=0;
      for(const f of files){
        vi.stubGlobal('fetch',flakyHost());
        const run=make(x=>x===f?'https://h.test/'+x:raw(x)),e=await run().then(()=>undefined,x=>x);
        if(e===undefined)continue;
        hit++;expect(e,`${f}: ${e}`).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('cors');await expect(run(),f).resolves.toBeDefined();
      }
      expect(hit).toBeGreaterThan(0);
    });
  }
  it('once keeps a format failure and drops any other failure',async()=>{
    let n=0;const fmt=once(async()=>{n++;throw new BrowserTrackError('format','bad','fix');}),net=once(async()=>{n++;throw new BrowserTrackError('cors','down','fix');});
    await expect(fmt()).rejects.toMatchObject({code:'format'});await expect(fmt()).rejects.toMatchObject({code:'format'});expect(n).toBe(1);
    await expect(net()).rejects.toMatchObject({code:'cors'});await expect(net()).rejects.toMatchObject({code:'cors'});expect(n).toBe(3);
    let k=0;const ok=once(async()=>++k);expect(await ok()).toBe(1);expect(await ok()).toBe(1);
  });
});
