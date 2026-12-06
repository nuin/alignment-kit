import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {byteSource} from '../src/genome/source';
import {block,inflate,InflateCapError,isGzip,readBgzfRange} from '../src/genome/bgzf';
import {parseTbi,parseCsi,queryLines,readIndex} from '../src/genome/tabix';
import {normContig} from '../src/genome/contigs';
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),buf=(n:string)=>{const b=raw(n);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength) as ArrayBuffer;};
const text=(b:Uint8Array)=>new TextDecoder().decode(b),pad=(n:number,w:number)=>String(n).padStart(w,'0');
const blocks=(b:Uint8Array)=>{let n=0;for(let p=0;p<b.length;){const sz=(b[p+16]|b[p+17]<<8)+1;if((b[p+sz-4]|b[p+sz-3]|b[p+sz-2]|b[p+sz-1])!==0)n++;p+=sz;}return n;};
afterEach(()=>vi.unstubAllGlobals());
it('inflates plain gzip and BGZF to the same text',async()=>{
  expect(text(await inflate(raw('plain.bed.gz')))).toBe(text(await inflate(raw('s1.regions.bed.gz'))));
  expect(text(await inflate(raw('plain.bed.gz')))).toBe('chr1\t900\t1100\tt1\t25.00\nchr1\t1900\t2100\tt2\t30.00\nchr1\t3000\t3200\tt3\t5.00\nchr2\t100\t300\tt4\t12.00\n');
  expect(isGzip(raw('plain.bed.gz'))).toBe(true);expect(isGzip(new TextEncoder().encode('chr1'))).toBe(false);
  expect(text(await inflate(new TextEncoder().encode('chr1')))).toBe('chr1');
});
it('inflates a three-block BGZF file to the original text',async()=>{
  const b=raw('blocks3.bed.gz'),want=Array.from({length:7000},(_,i)=>`chr1\t${i*10}\t${i*10+5}\tr${pad(i,5)}\n`).join('');
  expect(blocks(b)).toBe(3);expect(text(await inflate(b))).toBe(want);
});
it('rejects truncated BGZF with a BGZF message',async()=>{
  const b=raw('blocks3.bed.gz');
  await expect(inflate(b.slice(0,20000))).rejects.toThrow(/BGZF/);await expect(inflate(b.slice(0,10))).rejects.toThrow(/BGZF/);
  await expect(readBgzfRange(byteSource(b.slice(0,20000).buffer as ArrayBuffer),{block:0,offset:0},{block:b.length-28,offset:0})).rejects.toThrow(/BGZF/);
  await expect(readBgzfRange(byteSource(buf('plain.bed.gz')),{block:0,offset:0},{block:10,offset:0})).rejects.toThrow(/BGZF/);
});
it('reads a virtual-offset range across blocks',async()=>{
  const b=raw('blocks3.bed.gz'),all=text(await inflate(b)),sizes:number[]=[],isz:number[]=[];for(let p=0;p<b.length;){const sz=(b[p+16]|b[p+17]<<8)+1;sizes.push(p);isz.push((b[p+sz-4]|b[p+sz-3]<<8|b[p+sz-2]<<16)>>>0);p+=sz;}const u1=isz[0],u2=isz[0]+isz[1];
  const src=byteSource(buf('blocks3.bed.gz'));
  expect(text(await readBgzfRange(src,{block:0,offset:100},{block:sizes[2],offset:50}))).toBe(all.slice(100,u2+50));
  expect(text(await readBgzfRange(src,{block:sizes[1],offset:5},{block:sizes[1],offset:30}))).toBe(all.slice(u1+5,u1+30));
  expect(text(await readBgzfRange(src,{block:sizes[1],offset:0},{block:sizes[2],offset:0}))).toBe(all.slice(u1,u2));
});
it('parses TBI and CSI with the same contigs and format',async()=>{
  for(const n of ['small','multi']){
    const t=parseTbi(await inflate(raw(`${n}.vcf.gz.tbi`))),c=parseCsi(await inflate(raw(`${n}.vcf.gz.csi`)));
    expect(t.contigs).toEqual(['chr1','chr2']);expect(c.contigs).toEqual(t.contigs);expect(t.format).toBe('vcf');expect(c.format).toBe('vcf');
    expect((await readIndex(raw(`${n}.vcf.gz.csi`))).contigs).toEqual(t.contigs);
  }
  await expect(readIndex(raw('plain.bed.gz'))).rejects.toThrow(/index/);expect(()=>parseTbi(new Uint8Array(8))).toThrow(/TBI/);expect(()=>parseCsi(new Uint8Array(8))).toThrow(/CSI/);
});
const pos=(lines:string[])=>lines.map(l=>+l.split('\t')[1]);
it('queries lines by region for TBI and CSI, with chr1 and 1 equal',async()=>{
  const src=byteSource(buf('small.vcf.gz'));
  for(const p of ['tbi','csi']){
    const idx=await readIndex(raw(`small.vcf.gz.${p}`));
    expect(pos(await queryLines(src,idx,'chr1',999,2000))).toEqual([1000,1500,2000]);
    expect(pos(await queryLines(src,idx,'1',999,2000))).toEqual([1000,1500,2000]);
    expect(pos(await queryLines(src,idx,'chr1',1000,2000))).toEqual([1500,2000]);
    expect(pos(await queryLines(src,idx,'chr2',0,100000))).toEqual([150,250]);
    expect(await queryLines(src,idx,'chr3',0,100)).toEqual([]);expect(await queryLines(src,idx,'chr1',2000,2000)).toEqual([]);
  }
});
it('queries a BED index in 0-based half-open coordinates',async()=>{
  const idx=await readIndex(raw('blocks3.bed.gz.tbi')),src=byteSource(buf('blocks3.bed.gz'));
  expect(idx.format).toBe('bed');expect(idx.zero).toBe(true);
  expect((await queryLines(src,idx,'1',30000,30010)).map(l=>l.split('\t')[3])).toEqual(['r03000']);
  expect((await queryLines(src,idx,'chr1',30005,30011)).map(l=>l.split('\t')[3])).toEqual(['r03001']);
  expect((await queryLines(src,idx,'chr1',69995,80000)).length).toBe(0);
});
it('queries across many blocks and agrees with a full scan',async()=>{
  const all=text(await inflate(raw('multi.vcf.gz'))).split('\n').filter(l=>l&&l[0]!=='#'),src=byteSource(buf('multi.vcf.gz'));
  for(const p of ['tbi','csi']){
    const idx=await readIndex(raw(`multi.vcf.gz.${p}`));
    for(const [c,s,e] of [['chr1',0,100],['chr1',20000,30000],['chr1',59990,70000],['chr2',12345,22345],['chr2',29000,29999]] as [string,number,number][]){
      const want=all.filter(l=>{const f=l.split('\t'),p0=+f[1]-1;return f[0]===c&&p0<e&&p0+f[3].length>s;});
      expect(await queryLines(src,idx,c,s,e),`${p} ${c}:${s}-${e}`).toEqual(want);
    }
  }
});
it('reads a URL source that ignores Range and fetches the body once',async()=>{
  const body=raw('small.vcf.gz'),f=vi.fn(async()=>new Response(body,{status:200}));vi.stubGlobal('fetch',f);
  const src=byteSource('https://example.test/small.vcf.gz'),idx=await readIndex(raw('small.vcf.gz.tbi'));
  expect(pos(await queryLines(src,idx,'chr1',999,2000))).toEqual([1000,1500,2000]);expect(await src.size()).toBe(body.length);expect([...await src.read(0,4)]).toEqual([...body.slice(0,4)]);expect((await src.all()).length).toBe(body.length);
  expect(f).toHaveBeenCalledOnce();
});
it('sends Range for URL sources and reads Content-Range totals',async()=>{
  const body=raw('small.vcf.gz'),seen:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async(_u:string,init:RequestInit)=>{const r=new Headers(init.headers).get('range');if(!r)return new Response(body,{status:200});const m=/bytes=(\d+)-(\d+)/.exec(r)!;seen.push(r+'|'+new Headers(init.headers).get('x-a'));const s=+m[1],e=Math.min(+m[2]+1,body.length);return new Response(body.slice(s,e),{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${body.length}`}});}));
  const src=byteSource('/data/small.vcf.gz',{headers:{'x-a':'1'}});
  expect(await src.size()).toBe(body.length);expect([...await src.read(10,20)]).toEqual([...body.slice(10,20)]);expect(seen).toContain('bytes=10-19|1');
  expect((await src.all()).length).toBe(body.length);expect((await src.read(5,5)).length).toBe(0);
});
it('reports empty and failing URL sources',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('',{status:416})));expect(await byteSource('./x').size()).toBe(0);
  vi.stubGlobal('fetch',vi.fn(async()=>new Response('no',{status:404})));await expect(byteSource('./x').read(0,4)).rejects.toThrow(/404/);await expect(byteSource('./x').all()).rejects.toThrow(/404/);
});
it('wraps blobs, buffers and text',async()=>{
  const b=raw('plain.bed.gz');
  for(const input of [new Blob([b]),buf('plain.bed.gz')]){const s=byteSource(input);expect(await s.size()).toBe(b.length);expect([...await s.read(2,6)]).toEqual([...b.slice(2,6)]);expect((await s.all()).length).toBe(b.length);}
  const t=byteSource('chr1\t1\t2');expect(text(await t.all())).toBe('chr1\t1\t2');expect(await t.size()).toBe(8);
});
it('normalizes contig names',()=>{
  expect(normContig('chr1')).toBe('1');expect(normContig('chrM')).toBe(normContig('MT'));expect(normContig('M')).toBe('MT');expect(normContig('chrX')).toBe('X');
});
const deflate=async(d:Uint8Array)=>new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
const bgzfBlock=(c:Uint8Array,isize:number)=>{const n=26+c.length,b=new Uint8Array(n),v=new DataView(b.buffer);b.set([0x1f,0x8b,8,4,0,0,0,0,0,0xff,6,0,66,67,2,0]);v.setUint16(16,n-1,true);b.set(c,18);v.setUint32(n-4,isize,true);return b;};
it('a block whose ISIZE exceeds 65536 is a format error',async()=>{
  const b=bgzfBlock(await deflate(new Uint8Array(70000)),70000);
  await expect(block(b,0,b.length)).rejects.toThrow(/BGZF: block ISIZE 70000 is above 65536/);await expect(inflate(b)).rejects.toThrow(/ISIZE/);
});
it('a block that inflates past its ISIZE is a format error before full inflation',async()=>{
  const b=bgzfBlock(await deflate(new Uint8Array(200000)),100);
  await expect(block(b,0,b.length)).rejects.toThrow(/BGZF: block inflates past its ISIZE of 100 bytes/);
  const ok=bgzfBlock(await deflate(new Uint8Array(100).fill(65)),100);expect(await block(ok,0,ok.length)).toEqual(new Uint8Array(100).fill(65));
});
it('a capped inflate with more blocks than its cap needs fails before any block inflates, and capped blocks keep their order',async()=>{
  const eof=bgzfBlock(Uint8Array.from([3,0]),0),many=new Uint8Array(eof.length*1e5);for(let i=0;i<1e5;i++)many.set(eof,i*eof.length);
  const t0=performance.now();await expect(inflate(many,64*2**20)).rejects.toBeInstanceOf(InflateCapError);expect(performance.now()-t0).toBeLessThan(1000);
  const te=new TextEncoder(),parts=await Promise.all(Array.from({length:40},async(_,i)=>{const d=te.encode(`block ${i}\n`);return bgzfBlock(await deflate(d),d.length);}));
  const b=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));parts.reduce((o,x)=>(b.set(x,o),o+x.length),0);
  expect(text(await inflate(b,1e6))).toBe(Array.from({length:40},(_,i)=>`block ${i}\n`).join(''));
});
