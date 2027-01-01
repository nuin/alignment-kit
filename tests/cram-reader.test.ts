// @vitest-environment node
import {createHash} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {Cursor} from '../src/formats/cram/cursor';
import {digest} from '../src/formats/cram/digest';
import {readFileSync} from 'node:fs';
import {crc32,gzipSync,gunzipSync} from 'node:zlib';
import {block,container} from '../src/formats/cram/blocks';
import {openCram} from '../src/formats/cram/reader';
import {open} from '../src/formats/source';
import {BamFile} from '../src/formats/bam';
import {IndexedFasta} from '../src/formats/fasta';

describe('CRAM byte fields',()=>{
  it('handles ITF8 signed values, the final nibble, long counters and little-endian int32',()=>{
    const c=new Cursor(Uint8Array.of(0x7f,0x80,0xc8,0xc1,0,0,0xe0,0x4f,0x51,0x5a,0xff,0xff,0xff,0xff,0x0f,0xf9,0,0,0,0,0,0x12,0x34,0x56,0x78));
    expect(Array.from({length:5},()=>c.itf8())).toEqual([127,200,65536,0x4f515a,-1]);
    expect(c.ltf8()).toBe(2**40);expect(c.int32()).toBe(0x78563412);
    expect(()=>c.byte()).toThrow('format');expect(()=>c.take(-1)).toThrow('format');
    expect(()=>new Cursor(new Uint8Array(9).fill(255)).ltf8()).toThrow('too-large');
  });
  it('checks reference bytes across MD5 padding boundaries',()=>{
    for(const n of [1,55,56,63,64,128,39936]){
      const s='ACTGN'.repeat(n).slice(0,n);
      expect(Buffer.from(digest(s))).toEqual(createHash('md5').update(s).digest());
    }
  });
});

const root='tests/fixtures/browser/';
const file=(n:string)=>new Uint8Array(readFileSync(root+n));
const cram=(minor:number)=>file('cram/reads3.'+minor+'.cram'),crai=(minor:number)=>file('cram/reads3.'+minor+'.cram.crai');

describe('CRAM structure',()=>{
  it('validates both container and block CRCs',()=>{
    const data=cram(1),c=new Cursor(data);c.pos=26;
    const h=container(c),first=c.pos;
    expect(h.blocks).toBe(2);expect(block(c)).toMatchObject({type:0,method:1});
    data[first+10]^=1;c.pos=first;expect(()=>block(c)).toThrow('format');
    data[first-1]^=1;c.pos=26;expect(()=>container(c)).toThrow('format');
  });
});


const fasta=new IndexedFasta(file('ref.fa'),file('ref.fa.fai'));
const ref=fasta.seq.bind(fasta);
const bam=new BamFile(file('reads.bam'),file('reads.bam.bai'));
const read=(minor=1)=>openCram(open(cram(minor)),open(crai(minor)));
const rows=()=>gunzipSync(crai(1)).toString();

describe('indexed CRAM reader',()=>{
  it('lists references without opening slices or dereferencing SQ UR',async()=>{
    const data=open(cram(1)),calls:number[]=[];
    const r=await openCram({...data,read:(s,e,signal)=>{calls.push(e);return data.read(s,e,signal);}},open(crai(1)));
    expect(r.refs).toEqual(await bam.contigs());expect(Math.max(...calls)).toBeLessThanOrEqual(+rows().split('\t')[3]);
    const n=calls.length;
    expect((await r.read('chr1',0,4,{},ref)).n).toBe(0);expect(calls).toHaveLength(n);
  });
  it('refuses damaged headers, versions and indexes',async()=>{
    const b=cram(1);b[34]^=1;await expect(openCram(open(b),open(crai(1)))).rejects.toThrow('format');
    b[5]=2;await expect(openCram(open(b),open(crai(1)))).rejects.toThrow('version');
    for(const i of [new Uint8Array(20),gzipSync('1\t2\n'),gzipSync('1\t2\t10\t9999999999\t1\t100\n')])
      await expect(openCram(open(cram(1)),open(i))).rejects.toThrow('index');
    const wrong=await openCram(open(cram(1)),open(gzipSync(rows().replace(/^0\t5\t/,'0\t6\t'))));
    await expect(wrong.read('chr1',15,16,{},ref)).rejects.toThrow('index');
  });
  it('validates the entire slice on each query and propagates cancellation',async()=>{
    const reader=await read(),seen:number[][]=[];
    await expect(reader.read('chr1',500,501,{},async()=>undefined)).rejects.toThrow('reference');
    await expect(reader.read('chr1',500,501,{},async(_,s,e)=>{seen.push([s,e]);return 'N'.repeat(e-s);})).rejects.toThrow('digest');
    expect(seen).toEqual([[4,39940]]);
    await expect(reader.read('chr1',500,501,{signal:AbortSignal.abort()},ref)).rejects.toMatchObject({name:'AbortError'});
  });
  it('checks only reference bases inside the contig for a read that extends past it',async()=>{
    const r=await openCram(open(file('cram/edge.cram')),open(file('cram/edge.cram.crai')));
    const x=await r.read('chr1',39995,40000,{},ref);
    expect(x.n).toBe(1);expect(x.end[0]).toBe(40004);
    expect(new TextDecoder().decode(x.seq)).toBe('ACCGTTNNNN');
  });
  it('rejects a zero checksum and a corrupted payload',async()=>{
    const data=cram(1),[,,,offset,mark,size]=rows().split('\n')[0].split('\t').map(Number);
    const c=new Cursor(data);c.pos=offset;container(c);
    const p=c.pos+mark;c.pos=p;
    const h=block(c),checksum=c.pos-4;
    h.data.fill(0,h.raw-16);
    new DataView(data.buffer).setUint32(checksum,crc32(data.subarray(p,checksum)),true);
    const query=async(d:Uint8Array)=>(await openCram(open(d),open(crai(1)))).read('chr1',40,100,{},ref);
    await expect(query(data)).rejects.toThrow('slice');
    const copy=cram(1);copy[p+size-1]^=1;
    await expect(query(copy)).rejects.toThrow('format');
  });
  it.each([0,1])('matches BAM windows for 3.%i with case-normalized references',async minor=>{
    const r=await read(minor);
    for(const [name,s,e] of [['chr1',0,minor===0?8000:40000],['chr2',3750,3810]] as const){
      const b=await bam.read(name,s,e),x=await r.read(name,s,e,{},async(n,a,z)=>(await ref(n,a,z)).toLowerCase());
      expect(x.n).toBe(b.n);
      for(const k of ['start','end','flag','mapq','seq','qual','names','mateRef','matePos','tlen','cigar'] as const)
        expect(Buffer.from(x[k].buffer,x[k].byteOffset,x[k].byteLength).equals(Buffer.from(b[k].buffer,b[k].byteOffset,b[k].byteLength)),k).toBe(true);
    }
  });
  it('decodes the first slice once per window and discards it before the next query',async()=>{
    const r=await read(),seen:string[]=[];
    const run=r.query((n,s,e)=>{seen.push(n);return ref(n,s,e);});
    await run('chr1',1500,3000);
    await run('chr1',1400,1500);
    expect(seen).toEqual(['chr1']);
    await expect(r.query(async()=>undefined)('chr1',1500,3000)).rejects.toThrow('reference');
  });
  it('deduplicates matching slices and respects both byte and record limits',async()=>{
    const r=await openCram(open(cram(1)),open(gzipSync(rows()+rows())));
    const region=(bytes:number,records:number)=>r.read('chr1',0,40000,{budget:{bytes,records,truncated:false}},ref);
    expect(await region(1,10)).toMatchObject({n:0,truncated:true});
    expect(await region(1e7,2)).toMatchObject({n:2,truncated:true});
    expect((await region(1e7,1e5)).n).toBe((await bam.read('chr1',0,40000)).n);
  });
});
