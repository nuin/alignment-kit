import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {readBgzfRange,inflate} from '../src/genome/bgzf';
import {parseTbi} from '../src/genome/tabix';
import {BgzfReader} from '../src/formats/bgzf-reader';
import {BlockCache,open} from '../src/formats/source';
import {budget} from '../src/formats/limits';
import {BrowserTrackError} from '../src/formats/errors';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
const src=(b:Uint8Array)=>{const r=open(b);return {read:(s:number,e:number)=>r.read(s,e)};};
describe('BgzfReader',()=>{
  const tbi=async()=>parseTbi(await inflate(raw('variants.vcf.gz.tbi')));
  it('returns the same bytes as readBgzfRange',async()=>{
    const b=raw('variants.vcf.gz'),idx=await tbi(),br=new BgzfReader(open(b),new BlockCache());
    for(const [s,e] of [[0,100000],[5000,6000],[8000,9100]])for(const c of idx.chunks('1',s,e)){
      expect(await br.read(c.start,c.end)).toEqual(await readBgzfRange(src(b),c.start,c.end));
    }
    const all=await br.read({block:0,offset:0},{block:b.length,offset:0});
    expect(all).toEqual(await inflate(b));
  });
  it('inflates nothing on a second read',async()=>{
    const b=raw('variants.vcf.gz'),br=new BgzfReader(open(b),new BlockCache()),a={block:0,offset:0},z={block:b.length,offset:0};
    await br.read(a,z);const real=globalThis.DecompressionStream,n=vi.fn();
    vi.stubGlobal('DecompressionStream',class extends real{constructor(f:CompressionFormat){super(f);n();}});
    try{expect((await br.read(a,z)).length).toBeGreaterThan(0);expect(n).not.toHaveBeenCalled();}finally{vi.unstubAllGlobals();}
  });
  it('charges the budget and sets truncated',async()=>{
    const b=raw('variants.vcf.gz'),br=new BgzfReader(open(b),new BlockCache()),bd=budget();
    const full=(await br.read({block:0,offset:0},{block:b.length,offset:0},{budget:bd})).length;
    expect(bd.bytes).toBe(256*1048576-full);expect(bd.truncated).toBe(false);
    const small={...budget(),bytes:10},got=await br.read({block:0,offset:0},{block:b.length,offset:0},{budget:small});
    expect(got.length).toBe(10);expect(small.truncated).toBe(true);
  });
  it('honors abort and rejects corrupt blocks',async()=>{
    const b=raw('variants.vcf.gz'),br=new BgzfReader(open(b),new BlockCache()),ac=new AbortController();ac.abort();
    await expect(br.read({block:0,offset:0},{block:b.length,offset:0},{signal:ac.signal})).rejects.toMatchObject({name:'AbortError'});
    const bad=b.slice();bad[0]=0;await expect(new BgzfReader(open(bad),new BlockCache()).read({block:0,offset:0},{block:99,offset:0})).rejects.toBeInstanceOf(BrowserTrackError);
    const cut=b.slice(0,40);await expect(new BgzfReader(open(cut),new BlockCache()).read({block:0,offset:0},{block:99,offset:0})).rejects.toMatchObject({code:'format'});
  });
  it('throws too-large when a read without a budget passes the query cap',async()=>{
    vi.resetModules();vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),budget:()=>({bytes:1000,records:10,truncated:false})}));
    try{
      const {BgzfReader:B}=await import('../src/formats/bgzf-reader'),{BlockCache:C,open:op}=await import('../src/formats/source');
      const b=raw('variants.vcf.gz'),br=new B(op(b),new C()),a={block:0,offset:0};
      await expect(br.read(a,{block:b.length,offset:0})).rejects.toMatchObject({code:'too-large'});
      await expect(br.span(0,0,5000)).rejects.toMatchObject({code:'too-large'});
      expect((await br.read(a,{block:0,offset:500})).length).toBe(500);expect((await br.span(0,0,500)).length).toBe(500);
    }finally{vi.doUnmock('../src/formats/limits');vi.resetModules();}
  });
  it('reads a span from a compressed offset',async()=>{
    const b=raw('variants.vcf.gz'),br=new BgzfReader(open(b),new BlockCache()),all=await inflate(b);
    expect(await br.span(0,5,100)).toEqual(all.subarray(5,105));
    expect((await br.span(0,0,all.length+50)).length).toBe(all.length);
  });
});
