// @vitest-environment node
import {chmodSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe,expect,it} from 'vitest';
import {detect,outName,readSorted,type Sorted} from '../src/browser-cli/input';
import {CliError,M} from '../src/browser-cli/msg';
import {FIX} from '../src/formats/errors';
const FX='tests/fixtures/browser/r2a/',fx=(n:string)=>FX+n,td=new TextDecoder();
const tmp=mkdtempSync(join(tmpdir(),'cli-input-')),w=(n:string,d:string|Uint8Array)=>{const p=join(tmp,n);writeFileSync(p,d);return p;};
const lines=(s:Sorted)=>Array.from({length:s.n},(_,i)=>td.decode(s.line(i)));
const rej=async(p:Promise<unknown>):Promise<CliError>=>{try{await p;}catch(e){expect(e).toBeInstanceOf(CliError);return e as CliError;}throw new Error('did not throw');};
describe('detect',()=>{
  it('detects by suffix after .gz and .bgz',()=>{
    expect(detect('a.gff3.gz','x')).toBe('gff3');expect(detect('a.gtf.bgz','x')).toBe('gtf');expect(detect('a.bed','x')).toBe('bed');
    expect(detect('a.bedgraph.gz','x')).toBe('bedgraph');expect(detect('a.vcf.gz','x')).toBe('vcf');expect(detect('a.txt','x','bed')).toBe('bed');
  });
  it('detects by ##gff-version and ##fileformat=VCF',()=>{
    expect(detect('a.txt','##gff-version 3')).toBe('gff3');expect(detect('a.txt','﻿##gff-version 3')).toBe('gff3');expect(detect('a.txt','##fileformat=VCFv4.2')).toBe('vcf');
  });
  it('stops on an unknown suffix with no header',()=>{
    try{detect('noheader.txt','chr1\tx');throw new Error('no');}catch(e){
      expect(e).toBeInstanceOf(CliError);expect((e as CliError).m).toEqual(M.needFormat('noheader.txt'));
      expect((e as CliError).m.fix.split('\n')).toContain('genome-browser prep --format gff3 -o out noheader.txt');
    }
  });
  it('stops on a format prep does not read',()=>{expect(()=>detect('a.bam','')).toThrow(CliError);});
});
describe('readSorted',()=>{
  const names:[string,'gff3'|'gtf'|'bed'|'bedgraph'|'vcf'|undefined][]=[['unsorted.gff3',undefined],['unsorted.gtf',undefined],['unsorted.bed',undefined],['unsorted.bedgraph',undefined],['unsorted.vcf',undefined],['long.bed',undefined],['long.vcf',undefined],['noheader.txt','gff3']];
  it.each(names)('sorts like the reference: %s',async(n,format)=>{
    const s=await readSorted(fx(n),{format,maxBytes:2**31}),exp=readFileSync(FX+`expected/sorted-${n}.txt`,'utf8').split('\n').filter(Boolean);
    expect([...s.header.map(h=>td.decode(h)),...lines(s)]).toEqual(exp);
  });
  it('orders VCF contigs by ##contig, then first appearance',async()=>{
    expect((await readSorted(fx('unsorted.vcf'),{maxBytes:1e9})).contigs).toEqual(['chr2','chr1']);
    const p=w('o.vcf','##fileformat=VCFv4.2\n##contig=<ID=b>\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nz\t5\t.\tA\tC\t.\t.\t.\nb\t5\t.\tA\tC\t.\t.\t.\na\t5\t.\tA\tC\t.\t.\t.\n');
    expect((await readSorted(p,{maxBytes:1e9})).contigs).toEqual(['b','z','a']);
  });
  it('orders other contigs by first appearance and fills tid, beg and end',async()=>{
    const s=await readSorted(fx('unsorted.bed'),{maxBytes:1e9});
    expect(s.contigs).toEqual(['chr2','chr1','chrX']);expect(s.format).toBe('bed');
    expect(Array.from(s.tid)).toEqual([0,1,1,1,1,2]);expect(s.beg[0]).toBe(3000);expect(s.end[0]).toBe(3400);
  });
  it('drops ###, the ##FASTA section, track and browser lines with a warning each',async()=>{
    const g=await readSorted(fx('unsorted.gff3'),{maxBytes:1e9});
    expect(g.warnings).toContainEqual(M.dropped('unsorted.gff3','##FASTA section',3));expect(g.warnings).toContainEqual(M.dropped('unsorted.gff3','### lines',2));
    const b=await readSorted(fx('unsorted.bed'),{maxBytes:1e9});
    expect(b.warnings).toEqual([M.dropped('unsorted.bed','track lines',1),M.dropped('unsorted.bed','browser lines',1)]);
  });
  it('strips CRLF and a leading BOM',async()=>{
    const s=await readSorted(fx('unsorted.gff3'),{maxBytes:1e9});
    expect(td.decode(s.header[0])).toBe('##gff-version 3');for(const l of lines(s))expect(l).not.toMatch(/\r|﻿/);
  });
  it('reads every member of a multi-member gzip',async()=>{
    const a=await readSorted(fx('multi.gff3.gz'),{maxBytes:1e9}),b=await readSorted(fx('unsorted.gff3'),{maxBytes:1e9});
    expect(a.n).toBe(b.n);expect(lines(a)).toEqual(lines(b));
  });
  it('names the file and line of a bad coordinate',async()=>{
    const r='chr1\ts\tgene\t10\t20\t.\t+\t.\tID=x\n',p=w('bad.gff3','##gff-version 3\n'+r.repeat(1202)+'chr1\ts\tgene\tabc\t20\t.\t+\t.\tID=x\n'),e=await rej(readSorted(p,{maxBytes:1e9}));
    expect(e.m.what).toBe('bad.gff3 line 1,204');expect(e.m.cause).toBe('column 4 is "abc"; GFF3 start must be a whole number');
    expect(e.m.fix.split('\n').slice(1)).toEqual(["sed -n '1204p' 'bad.gff3'"]);expect(e.m.fix).toBe(FIX.line('bad.gff3',1204));
  });
  it('names a line with too few columns',async()=>{
    const e=await rej(readSorted(w('few.bed','chr1\t5\n'),{maxBytes:1e9}));expect(e.m.what).toBe('few.bed line 1');expect(e.m.cause).toContain('2 columns');
  });
  it('stops at a line over 16 MiB',async()=>{
    const e=await rej(readSorted(w('wide.bed','chr1\t1\t2\t'+'x'.repeat(16*1024*1024+1)+'\n'),{maxBytes:1e10}));
    expect(e.m.what).toBe('wide.bed line 1');expect(e.m.cause).toContain('16 MiB');
  });
  it('stops at more than 1,000,000 contigs',async()=>{
    const p=w('refs.bed',Array.from({length:1_000_001},(_,i)=>`c${i}\t1\t2`).join('\n')+'\n'),e=await rej(readSorted(p,{maxBytes:1e10}));
    expect(e.m.what).toBe('refs.bed line 1,000,001');expect(e.m.cause).toContain('1,000,000 contigs');
  });
  it('stops at --max-bytes with the sort pipeline',async()=>{
    const e=await rej(readSorted(fx('unsorted.bed'),{maxBytes:50}));
    expect(e.m).toEqual(M.tooLarge('unsorted.bed',50,'bed'));expect(e.m.fix).toContain('LC_ALL=C sort -k1,1 -k2,2n');expect(e.m.fix).toContain('bgzip');
  });
  it('clamps spans to one base',async()=>{
    const s=await readSorted(w('z.bed','chr1\t10\t10\n'),{maxBytes:1e9});expect([s.beg[0],s.end[0]]).toEqual([10,11]);
  });
  it('uses vcfSpan for VCF records',async()=>{
    const s=await readSorted(fx('unsorted.vcf'),{maxBytes:1e9}),i=lines(s).findIndex(l=>l.includes('\tdel\t'));
    expect([s.beg[i],s.end[i]]).toEqual([5999,6500]);
  });
});
describe('readSorted input errors',()=>{
  it('stops on a GFF3 or GTF start of 0 with the file and line',async()=>{
    for(const [n,ext] of [['z.gff3','ID=x'],['z.gtf','gene_id "x"']]){
      const e=await rej(readSorted(w(n,`##gff-version 3\nchr1\ts\tgene\t0\t20\t.\t+\t.\t${ext}\n`),{maxBytes:1e9}));
      expect(e.m).toEqual(M.line(n,2,`column 4 is "0"; ${n.endsWith('gff3')?'GFF3':'GTF'} start must be at least 1`));
    }
  });
  it('names a missing file, the cause and a fix',async()=>{
    const p=join(tmp,'missing.bed'),e=await rej(readSorted(p,{maxBytes:1e9}));
    expect(e.m).toEqual(M.noFile(p));expect(e.m.fix.split('\n')[1]).toContain(p);
  });
  it('names a file without read permission',async()=>{
    const p=w('locked.bed','chr1\t1\t2\n');chmodSync(p,0);
    try{if(process.getuid?.()===0)return;const e=await rej(readSorted(p,{maxBytes:1e9}));expect(e.m).toEqual(M.noRead(p,'EACCES'));expect(e.m.fix).toContain('chmod u+r');}finally{chmodSync(p,0o644);}
  });
  it('names a folder given as input',async()=>{const e=await rej(readSorted(tmp,{maxBytes:1e9}));expect(e.m).toEqual(M.noRead(tmp,'EISDIR'));});
  it('names a truncated gzip',async()=>{
    const z=gzipSync('chr1\t1\t2\n'.repeat(5000)),p=w('cut.bed.gz',z.subarray(0,z.length-20)),e=await rej(readSorted(p,{maxBytes:1e9}));
    expect(e.m.what).toBe(p);expect(e.m.cause).toContain('gzip data ends early');expect(e.m.fix).toContain('gzip -t');
  });
  it('names damaged gzip data',async()=>{
    const z=Buffer.from(gzipSync('chr1\t1\t2\n'));z[12]^=255;z[13]^=255;const e=await rej(readSorted(w('bad.bed.gz',z),{maxBytes:1e9}));expect(e.m.cause).toContain('gzip data');
  });
});
describe('outName',()=>{
  it('names the output',()=>{
    expect(outName('genes.gff3','gff3','gz')).toBe('genes.gff3.gz');expect(outName('genes.gff3.gz','gff3','gz')).toBe('genes.gff3.gz');
    expect(outName('x.bed.bgz','bed','bgz')).toBe('x.bed.bgz');expect(outName('annot.txt','gff3','gz')).toBe('annot.gff3.gz');
    expect(outName('/a/b/genes.gff3','gff3','bgz')).toBe('genes.gff3.bgz');
  });
});
describe('readSorted range and format checks',()=>{
  it('stops on a VCF POS of 0 with the file and line',async()=>{
    const e=await rej(readSorted(w('p0.vcf','##fileformat=VCFv4.2\nchr1\t0\t.\tA\tC\t.\t.\t.\n'),{maxBytes:1e9}));
    expect(e.m).toEqual(M.line('p0.vcf',2,'column 2 is "0"; VCF position must be at least 1'));
  });
  it('stops on an end past 2^44 in GFF3, BED, VCF END and VCF SVLEN',async()=>{
    const cases:[string,string,number][]=[['big.gff3','##gff-version 3\nchr1\ts\tgene\t5\t99999999999999\t.\t+\t.\tID=x\n',2],['big.bed','chr1\t5\t99999999999999\n',1],
      ['end.vcf','##fileformat=VCFv4.2\nchr1\t5\t.\tA\t<DEL>\t.\t.\tEND=99999999999999\n',2],['len.vcf','##fileformat=VCFv4.2\nchr1\t5\t.\tA\t<DEL>\t.\t.\tSVTYPE=DEL;SVLEN=-99999999999999\n',2]];
    for(const [n,t,l] of cases){const e=await rej(readSorted(w(n,t),{maxBytes:1e9}));expect(e.m.what,n).toBe(`${n} line ${l}`);expect(e.m.cause,n).toContain('(2^44 minus 1)');expect(e.m.fix,n).toBe(FIX.line(n,l));}
  });
  it('accepts an end of 2^44 - 1',async()=>{const s=await readSorted(w('ok.bed',`chr1\t5\t${2**44-1}\n`),{maxBytes:1e9});expect(s.end[0]).toBe(2**44-1);});
  it('stops a .bam on its suffix before reading it',async()=>{
    const e=await rej(readSorted(join(tmp,'absent.bam'),{maxBytes:10}));expect(e.m).toEqual(M.format('bam','out','absent.bam'));
  });
  it('stops a gzip .bam on its suffix before it is unpacked, not at --max-bytes',async()=>{
    const e=await rej(readSorted(w('big.bam',gzipSync('x'.repeat(5000))),{maxBytes:10}));expect(e.m.cause).toBe('bam loads in the browser without prep');
  });
  it('knows the format of a file with no suffix before --max-bytes stops it',async()=>{
    const e=await rej(readSorted(w('plain.txt','##gff-version 3\nchr1\ts\tgene\t1\t2\t.\t+\t.\tID=x\n'),{maxBytes:10}));
    expect(e.m).toEqual(M.tooLarge('plain.txt',10,'gff3'));expect(e.m.fix).toContain('tabix -p gff');
  });
  it('gives M.tooLarge a command for every format',async()=>{
    for(const [n,k] of [['a.gff3','tabix -p gff'],['a.gtf','tabix -p gff'],['a.bed','tabix -p bed'],['a.bedgraph','tabix -p bed'],['a.vcf','tabix -p vcf']]){
      const e=await rej(readSorted(w(n,'chr1\t1\t2\t3\t4\t5\t6\t7\t8\n'),{maxBytes:5}));expect(e.m.fix.split('\n').length,n).toBe(2);expect(e.m.fix,n).toContain(k);
    }
  });
  it('uses the path as typed in messages',async()=>{
    const p=w('t.bed','chr1\tx\t5\n'),e=await rej(readSorted(p,{maxBytes:1e9,shown:'data/t.bed'}));expect(e.m.what).toBe('data/t.bed line 1');expect(e.m.fix).toContain("'data/t.bed'");
    const m=await rej(readSorted(join(tmp,'none.bed'),{maxBytes:1e9,shown:'data/none.bed'}));expect(m.m).toEqual(M.noFile('data/none.bed'));
  });
});

