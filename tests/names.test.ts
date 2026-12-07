// @vitest-environment node
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {inflateRawSync} from 'node:zlib';
import {describe,expect,it} from 'vitest';
import {NAMES,cmpKey,fold,formatLine,idxUrl,parseIdx,parseLine,startBlock} from '../src/browser/names';
import {BrowserTrackError} from '../src/formats/errors';
import {readSorted} from '../src/browser-cli/input';
import {extract,writeNames} from '../src/browser-cli/names-write';
import {blockSize} from '../src/genome/bgzf';

const fx=join(__dirname,'fixtures/browser/r2a'),sorted=(f:string)=>readSorted(join(fx,f),{maxBytes:2**31}),td=new TextDecoder();
const key=(r:{name:string;contig:string;type:string}[])=>r.map(x=>`${x.name}|${x.contig}|${x.type}`);
const inflate=(b:Uint8Array)=>{const o:string[]=[];for(let p=0;p<b.length;){const z=blockSize(b,p);o.push(td.decode(inflateRawSync(b.subarray(p+18,p+z-8))));p+=z;}return o.filter(Boolean);};
const fail=(f:()=>unknown)=>{try{f();}catch(e){return e as BrowserTrackError;}throw new Error('no throw');};

describe('name index format',()=>{
  it('fold lowers ASCII only',()=>{expect(fold('BRCA1-Ä')).toBe('brca1-Ä');});
  it('cmpKey orders by UTF-8 bytes',()=>{expect('￿'<'𝔸').toBe(false);expect(cmpKey('￿','𝔸')).toBeLessThan(0);expect(cmpKey('a','ab')).toBeLessThan(0);expect(cmpKey('b','a')).toBeGreaterThan(0);expect(cmpKey('x','x')).toBe(0);});
  it('formatLine and parseLine round-trip',()=>{
    const n={name:'BRCA1',contig:'chr17',start:43044295,end:43125483,type:'gene',file:'genes.gff3.gz'},l=formatLine(n);
    expect(l).toBe('brca1\tBRCA1\tchr17\t43044295\t43125483\tgene\tgenes.gff3.gz');expect(parseLine(l)).toEqual({key:'brca1',...n});
  });
  it('parseLine rejects 6 columns or a non-numeric start',()=>{expect(parseLine('a\tA\tc\t1\t2\tgene')).toBeUndefined();expect(parseLine('a\tA\tc\tx\t2\tgene\tf')).toBeUndefined();});
  it('parseIdx reads the header and blocks',()=>{expect(parseIdx('#gb-names\t1\t2\t9\naa\t0\t100\nmm\t100\t80\n')).toEqual({blocks:[{key:'aa',off:0,size:100},{key:'mm',off:100,size:80}],names:9});});
  it('a header that says 2 blocks over 1 block line',()=>{
    const e=fail(()=>parseIdx('#gb-names\t1\t2\t9\naa\t0\t100\n'));expect(e.code).toBe('format');expect(e.message).toContain('line 1');expect(e.message).toContain('2 blocks');expect(e.message).toContain('1 block line');
  });
  it('a block line with a non-numeric offset',()=>{const e=fail(()=>parseIdx('#gb-names\t1\t2\t9\naa\t0\t100\nmm\tx\t80\n'));expect(e.code).toBe('format');expect(e.message).toContain('line 3');});
  it('parseIdx rejects a missing header, a version and a long line',()=>{
    expect(fail(()=>parseIdx('')).message).toContain('line 1');expect(fail(()=>parseIdx('#gb-names\t2\t0\t0\n')).message).toContain('version');
    expect(fail(()=>parseIdx('#gb-names\t1\tx\ty\n')).message).toContain('whole numbers');expect(fail(()=>parseIdx(`#gb-names\t1\t1\t1\n${'a'.repeat(1001)}\t0\t5\n`)).message).toContain('line 2');
    expect(fail(()=>parseIdx('#gb-names\t1\t0\t0\n'+'a\t0\t1\n'.repeat(NAMES.IDX_LINES+1))).message).toContain('more than');
  });
  it('startBlock catches an exact key split across a block boundary',()=>{
    const idx={blocks:[{key:'a',off:0,size:1},{key:'tp53',off:1,size:1},{key:'tp53',off:2,size:1}],names:3};
    expect(startBlock(idx,'tp53')).toBe(0);expect(startBlock(idx,'zz')).toBe(2);expect(startBlock(idx,'0')).toBe(0);expect(startBlock(idx,'b')).toBe(0);
  });
  it('idxUrl keeps the query',()=>{
    expect(idxUrl('https://h.test/names.tsv.bgz?X-Amz-Signature=a')).toBe('https://h.test/names.tsv.bgz.idx?X-Amz-Signature=a');expect(idxUrl('names.tsv.bgz')).toBe('names.tsv.bgz.idx');
  });
});
describe('name extraction',()=>{
  it('GFF3 keeps the top 2 levels',async()=>{
    const r=extract(await sorted('unsorted.gff3'),'unsorted.gff3.gz'),k=key(r),has=(n:string,c?:string)=>k.some(x=>x.startsWith(`${n}|${c??''}`));
    for(const n of ['GENE1','GENE2','g1','t1','t2','SHOX','DUPNAME','AL1','AL2','ENSG00000000001','ENST00000000001','gene:ENSG00000000001','transcript:ENST00000000001','A,B','𝔸BC','YONLY'])expect(has(n),n).toBe(true);
    expect(k.some(x=>x.startsWith('ex1|')||x.startsWith('cds1|')||x.startsWith('rs1|'))).toBe(false);
    expect(r.some(x=>x.name.startsWith('Nxxx'))).toBe(false);
    expect(r.filter(x=>x.name==='dup1').map(x=>x.contig).sort()).toEqual(['chr1','chr2']);expect(r.filter(x=>x.name==='SHOX').map(x=>x.contig).sort()).toEqual(['chrX','chrY']);
    expect(r.find(x=>x.name==='GENE1'&&x.contig==='chr1'&&x.type==='gene'&&x.start===5000)).toMatchObject({end:6000,file:'unsorted.gff3.gz'});
  });
  it('a child before its parent is still level 2',async()=>{
    const f=join(__dirname,'fixtures/browser/r2a/unsorted.gff3'),s=await sorted('unsorted.gff3');void f;
    expect(extract(s,'f').some(x=>x.name==='t1'&&x.type==='mRNA')).toBe(true);
  });
  it('GTF gives one gene and one transcript record per id',async()=>{
    const r=extract(await sorted('unsorted.gtf'),'f'),by=(n:string)=>r.filter(x=>x.name===n);
    expect(by('GA')).toEqual([{name:'GA',contig:'chr1',start:2000,end:2600,type:'gene',file:'f'}]);expect(by('ALPHA')).toHaveLength(1);
    expect(by('TA1')[0]).toMatchObject({type:'transcript',start:2000,end:2600});expect(by('TA2')[0]).toMatchObject({start:2000,end:2300});expect(by('ALPHA-201')).toHaveLength(1);
    expect(r.filter(x=>x.contig==='chr2'&&x.type==='gene').map(x=>x.name)).toEqual(['GB']);
  });
  it('BED gives column 4',async()=>{
    const r=extract(await sorted('unsorted.bed'),'b.bed.gz');expect(r.map(x=>x.name).sort()).toEqual(['b1','b1b','b2','b9','bx']);expect(r.every(x=>x.type==='bed')).toBe(true);expect(r.find(x=>x.name==='b2')).toMatchObject({contig:'chr2',start:3001,end:3400});
  });
  it('VCF and bedGraph give none',async()=>{expect(extract(await sorted('unsorted.vcf'),'f')).toEqual([]);expect(extract(await sorted('unsorted.bedgraph'),'f')).toEqual([]);});
  it('--name-attrs replaces the list',async()=>{
    const r=extract(await sorted('unsorted.gff3'),'f',['Name']);expect(r.some(x=>x.name==='g1')).toBe(false);expect(r.some(x=>x.name==='GENE1')).toBe(true);expect(r.some(x=>x.name==='ENSG00000000001')).toBe(false);
  });
});
describe('writeNames',()=>{
  it('sorts by key, contig, start, drops duplicates and aligns blocks',()=>{
    const recs=[];for(let i=0;i<20000;i++)recs.push({name:`Gene${(i*7919)%20000}`,contig:`chr${i%3}`,start:i+1,end:i+50,type:'gene',file:'g.gff3.gz'});
    recs.push({...recs[5]},{name:'gene5',contig:'chr1',start:3,end:9,type:'gene',file:'g.gff3.gz'});
    const w=writeNames(recs),texts=inflate(w.data),all=texts.join(''),lines=all.split('\n').slice(0,-1);
    expect(texts.length).toBe(w.blocks);expect(w.blocks).toBeGreaterThan(1);expect(w.names).toBe(lines.length);expect(lines.length).toBe(20001);
    expect(texts.every(t=>t.endsWith('\n'))).toBe(true);
    const ks=lines.map(l=>parseLine(l)!);for(let i=1;i<ks.length;i++)expect(cmpKey(ks[i-1].key,ks[i].key)<=0).toBe(true);
    const idx=parseIdx(w.idx);expect(idx.names).toBe(lines.length);expect(idx.blocks).toHaveLength(w.blocks);
    let off=0;idx.blocks.forEach((b,i)=>{expect(b.off).toBe(off);expect(b.key).toBe(texts[i].slice(0,texts[i].indexOf('\t')));expect(blockSize(w.data,b.off)).toBe(b.size);off+=b.size;});
  });
  it('an empty list writes only the end block',()=>{const w=writeNames([]);expect(w.names).toBe(0);expect(w.blocks).toBe(0);expect(w.idx).toBe('#gb-names\t1\t0\t0\n');});
  it('reads back names from the fixture',async()=>{
    const w=writeNames(extract(await sorted('unsorted.gff3'),'unsorted.gff3.gz')),ls=inflate(w.data).join('').split('\n').filter(Boolean).map(l=>parseLine(l)!);
    expect(ls.filter(l=>l.key==='shox').map(l=>l.contig)).toEqual(['chrX','chrY']);expect(readFileSync(join(fx,'unsorted.gff3')).length).toBeGreaterThan(0);
  });
});
