import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {IndexedFasta} from '../src/formats/fasta';
import {TwoBit} from '../src/formats/twobit';
import {parseGzi} from '../src/formats/gzi';
import {budget} from '../src/formats/limits';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n)),exp=(n:string)=>readFileSync(fx+'expected/'+n,'utf8').split('\n').filter(l=>l&&l[0]!=='>').join('');
const fai=readFileSync(fx+'ref.fa.fai','utf8').trim().split('\n').map(l=>{const f=l.split('\t');return {name:f[0],length:+f[1]};});
describe('IndexedFasta',()=>{
  it('reads plain and bgzip FASTA',async()=>{
    const want=exp('ref.gz.chr2_100-400.txt');
    expect(want.length).toBe(301);
    const a=new IndexedFasta(raw('ref.fa'),raw('ref.fa.fai')),b=new IndexedFasta(raw('ref.fa.gz'),raw('ref.fa.gz.fai'),raw('ref.fa.gz.gzi'));
    expect(await a.seq('chr2',99,400)).toBe(want);expect(await b.seq('chr2',99,400)).toBe(want);
    expect(await a.contigs()).toEqual(fai);expect(await b.contigs()).toEqual(fai);
  });
  it('clamps ranges and reports unknown contigs',async()=>{
    const a=new IndexedFasta(raw('ref.fa'),raw('ref.fa.fai'));
    expect(await a.seq('chr2',11990,13000)).toHaveLength(10);expect(await a.seq('chr2',-5,3)).toHaveLength(3);expect(await a.seq('chr2',5,5)).toBe('');
    expect((await a.seq('chr1',0,40000)).length).toBe(40000);
    await expect(a.seq('chrZ',0,10)).rejects.toMatchObject({code:'contig'});
    const tr={...budget(),bytes:7},t=await a.seq('chr1',0,100,{budget:tr});expect(t).toHaveLength(7);expect(tr.truncated).toBe(true);
  });
  it('charges the budget once for bgzip FASTA',async()=>{
    const b=new IndexedFasta(raw('ref.fa.gz'),raw('ref.fa.gz.fai'),raw('ref.fa.gz.gzi')),bd=budget(),t=await b.seq('chr2',99,400,{budget:bd});
    expect(t).toHaveLength(301);expect(bd.bytes).toBe(256*1048576-301);expect(bd.truncated).toBe(false);
    const tight={...budget(),bytes:301},u=await b.seq('chr2',99,400,{budget:tight});expect(u).toHaveLength(301);expect(tight.bytes).toBe(0);expect(tight.truncated).toBe(false);
  });
  it('rejects out-of-range .fai fields without an unhandled rejection',async()=>{
    const e=(l:string)=>new TextEncoder().encode(l+'\n');
    for(const l of ['c\t-5\t0\t60\t61','c\t10\t-1\t60\t61','c\t10.5\t0\t60\t61','c\t10\t0.5\t60\t61'])await expect(new IndexedFasta(raw('ref.fa'),e(l)).seq('c',0,5)).rejects.toMatchObject({code:'format'});
    new IndexedFasta(raw('ref.fa'),e('c\t-5\t0\t60\t61'));await new Promise(r=>setTimeout(r,10));
  });
  it('a .fai with a line width far above line bases is a format error',async()=>{
    const e=(l:string)=>new TextEncoder().encode(l+'\n');
    await expect(new IndexedFasta(raw('ref.fa'),e('c\t100\t0\t60\t1000000')).contigs()).rejects.toMatchObject({code:'format'});
    await expect(new IndexedFasta(raw('ref.fa'),e('c\t100\t0\t60\t63')).contigs()).rejects.toMatchObject({code:'format'});
    expect(await new IndexedFasta(raw('ref.fa'),e('c\t100\t0\t60\t62')).contigs()).toEqual([{name:'c',length:100}]);
  });
  it('a FASTA range whose byte span exceeds the query cap fails with too-large',async()=>{
    const f=new IndexedFasta(raw('ref.fa'),new TextEncoder().encode('c\t300000000\t0\t1\t3\n'));
    await expect(f.seq('c',0,100000000)).rejects.toMatchObject({code:'too-large'});
    const g=new IndexedFasta(raw('ref.fa.gz'),raw('ref.fa.gz.fai'),raw('ref.fa.gz.gzi'));
    expect((await g.seq('chr1',0,40000)).length).toBe(40000);
  });
  it('needs a gzi for bgzip FASTA',async()=>{
    await expect(new IndexedFasta(raw('ref.fa.gz'),raw('ref.fa.gz.fai')).seq('chr1',0,10)).rejects.toMatchObject({code:'no-index'});
  });
  it('handles CRLF line endings',async()=>{
    const t=new TextDecoder().decode(raw('ref.fa')).replace(/\n/g,'\r\n'),offs=[...t.matchAll(/>[^\n]*\n/g)].map(m=>m.index!+m[0].length);
    const f=new IndexedFasta(new TextEncoder().encode(t),new TextEncoder().encode(fai.map((c,i)=>`${c.name}\t${c.length}\t${offs[i]}\t60\t62\n`).join('')));
    expect(await f.seq('chr2',99,400)).toBe(exp('ref.gz.chr2_100-400.txt'));
  });
});
describe('parseGzi',()=>{
  it('reads entries and rejects short files',()=>{
    expect(parseGzi(raw('ref.fa.gz.gzi'))).toEqual([{c:0,u:0}]);
    const b=new Uint8Array(24),v=new DataView(b.buffer);v.setBigUint64(0,1n,true);v.setBigUint64(8,100n,true);v.setBigUint64(16,200n,true);
    expect(parseGzi(b)).toEqual([{c:0,u:0},{c:100,u:200}]);b[0]=5;expect(()=>parseGzi(b)).toThrow(/gzi/);b[0]=1;
    const big=b.slice(),bv=new DataView(big.buffer);bv.setUint32(12,2097152,true);expect(()=>parseGzi(big)).toThrow(/2\^53/);
    const ok=b.slice(),ov=new DataView(ok.buffer);ov.setUint32(12,2097151,true);expect(parseGzi(ok)[1].c).toBe(2097151*4294967296+100);
    const two=new Uint8Array(40),tv=new DataView(two.buffer);tv.setBigUint64(0,2n,true);tv.setBigUint64(8,100n,true);tv.setBigUint64(16,200n,true);tv.setBigUint64(24,100n,true);tv.setBigUint64(32,300n,true);
    expect(()=>parseGzi(two)).toThrow(/ascending/);tv.setBigUint64(24,150n,true);tv.setBigUint64(32,200n,true);expect(()=>parseGzi(two)).toThrow(/ascending/);tv.setBigUint64(8,0n,true);tv.setBigUint64(24,150n,true);tv.setBigUint64(32,300n,true);expect(()=>parseGzi(two)).toThrow(/ascending/);expect(()=>parseGzi(new Uint8Array(3))).toThrow(/gzi/);
  });
});
function build(be:boolean,v1:boolean,seqs:{name:string;bases:string;n?:[number,number][];m?:[number,number][]}[]){
  const w=(n:number,sz=4)=>{const a=new Uint8Array(sz),d=new DataView(a.buffer);if(sz===4)d.setUint32(0,n,!be);else d.setBigUint64(0,BigInt(n),!be);return [...a];};
  const recs=seqs.map(s=>{const p=new Uint8Array(Math.ceil(s.bases.length/4));[...s.bases.toUpperCase()].forEach((c,i)=>{p[i>>2]|='TCAG'.indexOf(c===('N')?'T':c)<<(6-2*(i&3));});
    const n=s.n||[],m=s.m||[];return [...w(s.bases.length),...w(n.length),...n.flatMap(x=>w(x[0])),...n.flatMap(x=>w(x[1])),...w(m.length),...m.flatMap(x=>w(x[0])),...m.flatMap(x=>w(x[1])),...w(0),...p];});
  const osz=v1?8:4,head=16+seqs.reduce((a,s)=>a+1+s.name.length+osz,0);let off=head;
  const out=[...w(0x1A412743),...w(v1?1:0),...w(seqs.length),...w(0)];
  seqs.forEach((s,i)=>{out.push(s.name.length,...[...s.name].map(c=>c.charCodeAt(0)),...w(off,osz));off+=recs[i].length;});
  for(const r of recs)out.push(...r);return new Uint8Array(out);
}
describe('TwoBit',()=>{
  it('contigs reads only record lengths; blocks are parsed in seq',async()=>{
    const b=build(false,false,[{name:'a',bases:'ACGTACGTAC'}]),off=16+1+1+4;new DataView(b.buffer).setUint32(off+4,0xffffffff,true);
    const t=new TwoBit(b);expect(await t.contigs()).toEqual([{name:'a',length:10}]);await expect(t.seq('a',0,5)).rejects.toMatchObject({code:'format'});
    const ac=new AbortController();ac.abort();await expect(new TwoBit(build(false,false,[{name:'a',bases:'ACGT'}])).contigs(ac.signal)).rejects.toBeTruthy();
  });
  it('v0 and v1 match twoBitToFa',async()=>{
    const want=exp('ref.v0.chr1_1000-1300.txt');expect(want).toBe(exp('ref.v1.chr1_1000-1300.txt'));
    for(const n of ['ref.2bit','ref.long.2bit']){const t=new TwoBit(raw(n));expect(await t.seq('chr1',1000,1300)).toBe(want);expect(await t.contigs()).toEqual(fai);}
  });
  it('reads whole contigs with blocks, both byte orders',async()=>{
    const t=new TwoBit(raw('ref.2bit')),all=await t.seq('chr2',0,12000);expect(all).toHaveLength(12000);
    expect(await t.seq('chr2',-4,5)).toBe(all.slice(0,5));expect(await t.seq('chr2',11995,99999)).toBe(all.slice(11995));expect(await t.seq('chr2',9,9)).toBe('');
    await expect(t.seq('nope',0,1)).rejects.toMatchObject({code:'contig'});
    const tr={...budget(),bytes:9},cut=await t.seq('chr1',0,50,{budget:tr});expect(cut).toHaveLength(9);expect(tr.truncated).toBe(true);
    const s=[{name:'a',bases:'ACGTACGTAC',n:[[4,2]] as [number,number][],m:[[0,3],[8,2]] as [number,number][]},{name:'b',bases:'GGTTAACC'}];
    for(const [be,v1] of [[false,false],[true,false],[true,true],[false,true]] as const){
      const x=new TwoBit(build(be,v1,s));expect(await x.seq('a',0,10)).toBe('acgTNNGTac');expect(await x.seq('a',3,9)).toBe('TNNGTa');
      expect(await x.seq('b',1,7)).toBe('GTTAAC');expect(await x.contigs()).toEqual([{name:'a',length:10},{name:'b',length:8}]);
    }
  });
  it('rejects counts the file cannot hold',async()=>{
    const b=raw('ref.2bit').slice();new DataView(b.buffer).setUint32(8,0xffffffff,true);
    await expect(new TwoBit(b).contigs()).rejects.toMatchObject({code:'format'});
    const c=raw('ref.2bit').slice(),dv=new DataView(c.buffer);dv.setUint32(0x22+4,0xffffff,true);await expect(new TwoBit(c).seq('chr1',0,5)).rejects.toMatchObject({code:'format'});
    await expect(new TwoBit(new Uint8Array(20)).contigs()).rejects.toMatchObject({code:'format'});
    const d=raw('ref.2bit').slice();d[4]=9;await expect(new TwoBit(d).contigs()).rejects.toMatchObject({code:'format'});
  });
});
