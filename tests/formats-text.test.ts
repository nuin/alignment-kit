import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {inflate} from '../src/genome/bgzf';
import {BrowserTrackError} from '../src/formats/errors';
import {budget} from '../src/formats/limits';
import {parseBedGraph,bedRecords} from '../src/formats/bedgraph';
import {GffReader} from '../src/formats/gff';
import {TabixFile} from '../src/formats/tabix-file';
import {BedpeReader} from '../src/formats/bedpe';
import {VcfReader,type VcfRecord} from '../src/formats/vcf';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n)),exp=(n:string)=>readFileSync(fx+'expected/'+n,'utf8').split('\n').filter(Boolean);
const te=new TextEncoder(),big=1e9;
describe('TabixFile',()=>{
  const cases:[string,string,string,string,number,number][]=[
    ['variants.vcf.gz','variants.vcf.gz.tbi','1','variants.1_1-6000.txt',0,6000],
    ['variants.vcf.gz','variants.vcf.gz.csi','1','variants.1_1-6000.txt',0,6000],
    ['genes.gff3.gz','genes.gff3.gz.tbi','chr1','genes.gff3.chr1_1-3000.txt',0,3000],
    ['genes.gtf.gz','genes.gtf.gz.tbi','chr1','genes.gtf.chr1_1-3000.txt',0,3000],
    ['blocks.bed.gz','blocks.bed.gz.tbi','chr1','blocks.chr1_1-5000.txt',0,5000],
    ['signal.bedgraph.gz','signal.bedgraph.gz.tbi','chr1','signal.chr1_1-2000.txt',0,2000]
  ];
  it('lines match tabix',async()=>{
    for(const [d,i,c,e,s,z] of cases){
      const want=exp(e);expect(want.length).toBeGreaterThan(1);
      expect(await new TabixFile(raw(d),raw(i)).lines(c,s,z)).toEqual(want);
    }
  });
  it('gives the same lines without an index, plain and gzip',async()=>{
    for(const [d,,c,e,s,z] of cases){
      const want=exp(e),p=d.replace(/\.gz$/,'');
      expect(await new TabixFile(raw(p)).lines(c,s,z)).toEqual(want);
      expect(await new TabixFile(new Uint8Array(gzipSync(raw(p)))).lines(c,s,z)).toEqual(want);
      expect(await new TabixFile(raw(d)).lines(c,s,z)).toEqual(want);
    }
  });
  it('lists contigs and header lines, indexed and not',async()=>{
    const a=new TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),b=new TabixFile(raw('variants.vcf'));
    expect(await a.names()).toEqual(['1','2']);expect(await b.names()).toEqual(['1','2']);
    const m=await a.meta();expect(m[0]).toBe('##fileformat=VCFv4.2');expect(m[m.length-1].startsWith('#CHROM')).toBe(true);
    expect(await b.meta()).toEqual(m);
    expect(await new TabixFile(raw('genes.gff3.gz'),raw('genes.gff3.gz.tbi')).meta()).toEqual(['##gff-version 3']);
    expect(await new TabixFile(raw('bed3.bed.gz'),raw('bed3.bed.gz.tbi')).meta()).toEqual([]);
    expect(await new TabixFile(te.encode('#a\n#b')).meta()).toEqual(['#a','#b']);
  });
  it('matches chr1 and 1, and throws contig for a missing name',async()=>{
    const a=new TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),b=new TabixFile(raw('variants.vcf'));
    for(const t of [a,b]){expect((await t.lines('chr1',0,6000)).length).toBe(exp('variants.1_1-6000.txt').length);await expect(t.lines('chrZ',0,10)).rejects.toMatchObject({code:'contig'});}
    expect(await new TabixFile(new Uint8Array(0)).lines('x',0,10)).toEqual([]);
  });
  it('loads unindexed plain and gzip files whole',async()=>{
    const t=new TabixFile(te.encode('chr1\t5\t10\nchr1\t0\t3\nchr2\t1\t2\n'));
    expect(await t.lines('chr1',0,100)).toEqual(['chr1\t0\t3','chr1\t5\t10']);expect(await t.lines('chr1',3,5)).toEqual([]);expect(await t.lines('chr1',9,10)).toEqual(['chr1\t5\t10']);
  });
  it('rejects a file above 64 MiB decompressed with too-large',async()=>{
    const over=64*1048576+1;
    const e=await new TabixFile(new Uint8Array(gzipSync(new Uint8Array(over)))).lines('c',0,1).then(()=>{throw new Error('resolved');},x=>x as BrowserTrackError);
    expect(e).toMatchObject({code:'too-large',fix:'Compress and index it:'});expect(e.message).toBe('<file> is above 64 MiB inflated. Files without an index load up to 64 MiB.');
    await expect(new TabixFile(new Uint8Array(over)).lines('c',0,1)).rejects.toMatchObject({code:'too-large'});
    await expect(new TabixFile(new Uint8Array(over)).names()).rejects.toMatchObject({code:'too-large'});
  });
  it('reads CRLF files like LF files',async()=>{
    for(const n of ['bed','gff3','gtf','vcf','bedgraph']){
      const c=raw('crlf.'+n),l=raw(n==='bed'?'blocks.bed':n==='gff3'?'genes.gff3':n==='gtf'?'genes.gtf':n==='vcf'?'variants.vcf':'signal.bedgraph');
      expect(Buffer.from(c).includes('\r\n')).toBe(true);
      const ct=n==='bed'||n==='bedgraph'?'chr1':n==='vcf'?'1':'chr1';
      for(const [a,b] of [[c,l],[new Uint8Array(gzipSync(c)),l],[raw(`crlf.${n}.gz`),l]]){
        const x=await new TabixFile(a).lines(ct,0,1e6),y=await new TabixFile(b).lines(ct,0,1e6);
        expect(x.length).toBeGreaterThan(5);expect(x.some(s=>s.includes('\r'))).toBe(false);expect(x).toEqual(y);
      }
    }
    const v=(n:string)=>new VcfReader(raw(n)).records('1',0,1e6),g=(n:string)=>new GffReader(raw(n)).features('chr1',0,1e6);
    const v1=await v('crlf.vcf');expect(v1.length).toBe(49);expect(v1).toEqual(await v('variants.vcf'));
    for(const n of ['gff3','gtf']){const g1=await g('crlf.'+n);expect(g1.length).toBeGreaterThan(3);expect(g1).toEqual(await g('genes.'+n));}
  });
  it('reads a CRLF bgzip file through its index and reports chunk-relative line numbers',async()=>{
    const x=await new TabixFile(raw('crlf.vcf.bgz'),raw('crlf.vcf.bgz.tbi')).lines('1',0,1e6),y=await new TabixFile(raw('variants.vcf')).lines('1',0,1e6);
    expect(x.length).toBeGreaterThan(5);expect(x.some(s=>s.includes('\r'))).toBe(false);expect(x).toEqual(y);
    const m=await new TabixFile(raw('crlf.vcf.bgz'),raw('crlf.vcf.bgz.tbi')).meta();expect(m.length).toBeGreaterThan(3);expect(m.some(s=>s.includes('\r'))).toBe(false);
    expect(await new VcfReader(raw('crlf.vcf.bgz'),raw('crlf.vcf.bgz.tbi')).records('1',0,1e6)).toEqual(await new VcfReader(raw('variants.vcf')).records('1',0,1e6));
  });
  it('drops VCF lines with an empty or zero POS',async()=>{
    const d=te.encode('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n1\t\t.\tA\tG\t.\t.\t.\n1\t0\t.\tA\tG\t.\t.\t.\n1\t5\t.\tA\tG\t.\t.\t.\n');
    expect(await new TabixFile(d).lines('1',0,100)).toHaveLength(1);
    const r=await new VcfReader(d).records('1',0,100);expect(r.map(x=>x.start)).toEqual([4]);
  });
  it('does not overflow the stack on 200,000 features',async()=>{
    const ls=[];for(let i=0;i<200000;i++)ls.push(`c\t.\tgene\t${i*10+1}\t${i*10+5}\t.\t+\t.\tID=g${i}`);
    const r=await new GffReader(te.encode(ls.join('\n')+'\n')).features('c',0,3e6);expect(r).toHaveLength(200000);
  });
  it('handles a 20,000-link Parent chain in bounded time',async()=>{
    const ls=[];for(let i=0;i<20000;i++)ls.push(`c\t.\tgene\t1\t10\t.\t+\t.\tID=a${i};Parent=a${i+1}`);
    const t0=Date.now(),r=await new GffReader(te.encode(ls.join('\n')+'\n')).features('c',0,100);
    expect(Date.now()-t0).toBeLessThan(5000);expect(r.length).toBeGreaterThan(0);
    const depth=(f:{children:any[]}):number=>1+Math.max(0,...f.children.map(depth));expect(Math.max(...r.map(depth))).toBeLessThanOrEqual(65);
  });
  it('charges each GFF query pass from the same starting budget',async()=>{
    const d=te.encode('c\t.\tgene\t1\t1000\t.\t+\t.\tID=g\nc\t.\tmRNA\t1\t1000\t.\t+\t.\tID=t;Parent=g\nc\t.\texon\t1\t100\t.\t+\t.\tParent=t\nc\t.\texon\t900\t1000\t.\t+\t.\tParent=t\n');
    const b={...budget(),records:4},r=await new GffReader(d).features('c',950,960,{budget:b});
    expect(r).toHaveLength(1);expect(r[0].children[0].children).toHaveLength(2);expect(b.truncated).toBe(false);expect(b.records).toBe(0);
  });
  it('rejects a line above 16 MiB with its line number',async()=>{
    const long=new Uint8Array(16*1048576+1).fill(97),head=te.encode('chr1\t1\t2\nchr1\t3\t4\n');
    const d=new Uint8Array(head.length+long.length+1);d.set(head);d.set(long,head.length);
    const e=await new TabixFile(d).lines('chr1',0,10).then(()=>{throw new Error('resolved');},x=>x as BrowserTrackError);
    expect(e).toMatchObject({code:'format'});expect(e.message).toContain('Line 3');
    const ok=new Uint8Array(head.length+16*1048576);ok.set(head);ok.fill(97,head.length);
    expect(await new TabixFile(ok).lines('chr1',0,10)).toHaveLength(2);
  });
  it('charges the record budget and reports truncation',async()=>{
    for(const t of [new TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),new TabixFile(raw('variants.vcf'))]){
      const b={...budget(),records:3},l=await t.lines('1',0,big,{budget:b});
      expect(l).toHaveLength(3);expect(b.truncated).toBe(true);expect(b.records).toBe(0);
      const ok=budget();expect((await t.lines('1',0,5000,{budget:ok})).length).toBeGreaterThan(5);expect(ok.truncated).toBe(false);
    }
  });
  it('stops at the byte budget with a whole last line',async()=>{
    const t=new TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),all=await t.lines('1',0,big),b={...budget(),bytes:300},l=await t.lines('1',0,big,{budget:b});
    expect(b.truncated).toBe(true);expect(l.length).toBeGreaterThan(0);expect(l.length).toBeLessThan(all.length);expect(l).toEqual(all.slice(0,l.length));
  });
  it('honours an abort signal and an unreadable index',async()=>{
    const c=new AbortController();c.abort();
    await expect(new TabixFile(raw('variants.vcf')).lines('1',0,10,{signal:c.signal})).rejects.toMatchObject({name:'AbortError'});
    await expect(new TabixFile(raw('variants.vcf.gz'),te.encode('nope')).lines('1',0,10)).rejects.toMatchObject({code:'format'});
    await expect(new TabixFile(raw('variants.vcf.gz'),new Uint8Array(0)).names()).rejects.toMatchObject({code:'format'});
    await expect(new TabixFile(raw('variants.vcf'),raw('variants.vcf.gz.tbi')).lines('1',0,10)).rejects.toMatchObject({code:'format'});
  });
  it('rejects an index without tabix columns and a file of unknown layout',async()=>{
    const csi=new Uint8Array(gzipSync(Buffer.concat([Buffer.from('CSI\x01'),Buffer.from(new Int32Array([14,5,0,0]).buffer)])));
    await expect(new TabixFile(raw('variants.vcf.gz'),csi).lines('1',0,10)).rejects.toMatchObject({code:'format'});
    await expect(new TabixFile(te.encode('a\tb\tc\td\te\n')).lines('a',0,1)).rejects.toMatchObject({code:'format'});
  });
  it('caps index inflation at the query byte cap',async()=>{
    vi.resetModules();vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),QUERY_BYTES:5000}));
    try{
      const {TabixFile:T}=await import('../src/formats/tabix-file'),vcf=raw('variants.vcf.gz');
      await expect(new T(vcf,new Uint8Array(gzipSync(new Uint8Array(100000)))).lines('1',0,10)).rejects.toMatchObject({code:'too-large'});
      await expect(new T(vcf,new Uint8Array(6000)).lines('1',0,10)).rejects.toMatchObject({code:'too-large'});
      expect(await new T(vcf,raw('variants.vcf.gz.tbi')).lines('1',0,400)).toHaveLength(3);
    }finally{vi.doUnmock('../src/formats/limits');vi.resetModules();}
  });
  it('rejects a CSI whose min_shift or depth is out of range before walking it',async()=>{
    const csi=await inflate(raw('variants.vcf.gz.csi')),bad=(at:number,x:number)=>{const b=csi.slice();new DataView(b.buffer).setInt32(at,x,true);return new Uint8Array(gzipSync(b));};
    for(const ix of [bad(8,0x7fffffff),bad(8,11),bad(4,32),bad(4,-1),bad(12,1e6)]){
      const t=performance.now();await expect(new TabixFile(raw('variants.vcf.gz'),ix).lines('1',0,40000)).rejects.toMatchObject({code:'format'});expect(performance.now()-t).toBeLessThan(5000);
    }
    expect(await new TabixFile(raw('variants.vcf.gz'),raw('variants.vcf.gz.csi')).lines('1',0,6000)).toEqual(exp('variants.1_1-6000.txt'));
  });
  it('fails a plain-gzip index that inflates past the real cap',async()=>{
    const over=new Uint8Array(gzipSync(new Uint8Array(256*1048576+1)));
    await expect(new TabixFile(raw('variants.vcf.gz'),over).lines('1',0,10)).rejects.toMatchObject({code:'too-large'});
  },60000);
});
describe('VcfReader',()=>{
  const all=async(r:VcfReader)=>[...await r.records('1',0,big),...await r.records('2',0,big)];
  it('matches bcftools query',async()=>{
    const want=exp('vcf.query.txt').map(l=>l.split('\t'));
    for(const r of [new VcfReader(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),new VcfReader(raw('variants.vcf.gz'),raw('variants.vcf.gz.csi')),new VcfReader(raw('variants.vcf'))]){
      const got=(await all(r)).map(v=>[v.contig,String(v.pos),v.ref,v.alt.join(',')||'.',v.qual===null?'.':String(v.qual),v.filter,String(v.info.END??'.')]);
      expect(got).toEqual(want);
    }
  });
  const one=async(line:string):Promise<VcfRecord>=>(await new VcfReader(te.encode(`##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n${line}\n`)).records('c',0,big))[0];
  it('classes variants',async()=>{
    const cls=async(ref:string,alt:string,info='.')=>(await one(`c\t10\t.\t${ref}\t${alt}\t.\tPASS\t${info}`)).cls;
    expect(await cls('A','G')).toBe('snv');expect(await cls('AC','GT')).toBe('mnv');expect(await cls('A','AT')).toBe('ins');expect(await cls('AT','A')).toBe('del');
    expect(await cls('A','<DEL>')).toBe('sv');expect(await cls('A','*')).toBe('del');expect(await cls('A','.')).toBe('snv');expect(await cls('AC','.')).toBe('mnv');
    expect(await cls('A','T,AT')).toBe('snv');expect(await cls('A','AT,T')).toBe('ins');expect(await cls('A','G.')).toBe('bnd');expect(await cls('A','.G')).toBe('bnd');
    const b=await one('c\t10\t.\tN\tN[chr2:3000[\t.\tPASS\t.');expect(b.cls).toBe('bnd');expect(b.mate).toEqual({contig:'chr2',pos:3000,lead:true,right:true});
    expect((await one('c\t10\t.\tN\t]HLA-A*01:01:5]N\t.\tPASS\t.')).mate).toEqual({contig:'HLA-A*01:01',pos:5,lead:false,right:false});
    expect((await one('c\t10\t.\tN\tN[<ctg1>:7[\t.\tPASS\t.')).mate).toEqual({contig:'<ctg1>',pos:7,lead:true,right:true});
    expect((await one('c\t10\t.\tN\tG.\t.\tPASS\t.')).mate).toBeUndefined();
    const m=await one('c\t10\t.\tT\tA,C\t.\tPASS\tAF=0.2,0.1');expect(m.cls).toBe('snv');expect(m.alt).toEqual(['A','C']);
  });
  it('classes the fixture records',async()=>{
    const v=await all(new VcfReader(raw('variants.vcf'))),by=(id:string)=>v.find(x=>x.id===id)!;
    expect(by('snv1').cls).toBe('snv');expect(by('mnv1').cls).toBe('mnv');expect(by('ins1').cls).toBe('ins');expect(by('del1').cls).toBe('del');expect(by('multi1').cls).toBe('snv');
    expect(by('del2').cls).toBe('sv');expect(by('dup1').cls).toBe('sv');
    expect(by('bnd1').cls).toBe('bnd');expect(by('bnd1').mate).toEqual({contig:'2',pos:3000,lead:true,right:false});expect(by('bnd2').mate).toEqual({contig:'1',pos:10000,lead:true,right:false});
  });
  it('spans symbolic records by END, then SVLEN',async()=>{
    const v=await all(new VcfReader(raw('variants.vcf'))),by=(id:string)=>v.find(x=>x.id===id)!;
    expect([by('del2').start,by('del2').end]).toEqual([5999,6500]);
    expect([by('dup1').start,by('dup1').end]).toEqual([7999,8600]);
    expect([by('ins2').start,by('ins2').end]).toEqual([8999,9000]);
    expect([by('snv1').start,by('snv1').end]).toEqual([999,1000]);expect([by('del1').start,by('del1').end]).toEqual([3999,4003]);expect([by('mnv1').start,by('mnv1').end]).toEqual([1999,2001]);
    const t=new VcfReader(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi'));
    expect((await t.records('1',8300,8400)).map(x=>x.id)).toEqual(['dup1']);
    expect((await new VcfReader(raw('variants.vcf')).records('1',8300,8400)).map(x=>x.id)).toEqual(['dup1']);
    expect((await one('c\t10\t.\tA\tG\t.\tPASS\tEND=30')).end).toBe(30);
    expect((await one('c\t10\t.\tA\t<CNV>\t.\tPASS\tSVLEN=5')).end).toBe(15);
    expect((await one('c\t10\t.\tA\t<DEL:ME>\t.\tPASS\tSVLEN=-5')).end).toBe(15);
    expect((await one('c\t10\t.\tA\t<DEL>\t.\tPASS\tEND=5')).end).toBe(10);
  });
  it('keeps INFO flags, values and sample columns as given',async()=>{
    const r=await one('c\t10\trs1\tA\tG\t12.5\tq10\tDB;DP=3;X=a=b;;__proto__=1\tGT:DP\t0/1:5\t1/1:7');
    expect(r).toMatchObject({contig:'c',pos:10,id:'rs1',qual:12.5,filter:'q10',start:9,end:10,samples:'GT:DP\t0/1:5\t1/1:7'});
    expect(Object.keys(r.info)).toEqual(['DB','DP','X','__proto__']);expect(r.info.DP).toBe('3');expect(Object.getPrototypeOf(r.info)).toBeNull();
    expect((await one('c\t10\t.\tA\t.\t.\t.\t.')).alt).toEqual([]);
    expect((await one('c\t10\t.\tA\t.\t.\t.\t.')).qual).toBeNull();
  });
  it('skips malformed lines',async()=>{
    const r=await new VcfReader(te.encode('c\t10\t.\tA\tG\t.\tPASS\t.\nc\tx\t.\tA\tG\t.\tPASS\t.\nc\t11\t.\tA\n')).records('c',0,big);
    expect(r.map(x=>x.pos)).toEqual([10]);
  });
  it('header reads INFO descriptions, contigs and samples',async()=>{
    for(const r of [new VcfReader(raw('variants.vcf.gz'),raw('variants.vcf.gz.tbi')),new VcfReader(raw('variants.vcf'))]){
      const h=await r.header();
      expect(h.contigs).toEqual([{name:'1',length:40000},{name:'2',length:12000}]);
      expect(h.info.get('DP')).toEqual({number:'1',type:'Integer',description:'Depth'});expect(h.info.get('AF')?.number).toBe('A');expect(h.info.get('SVLEN')?.description).toBe('SV length');
      expect(h.samples).toEqual([]);
      expect(await r.contigs()).toEqual([{name:'1',length:40000},{name:'2',length:12000}]);expect(await r.names()).toEqual(['1','2']);
    }
    const s=await new VcfReader(te.encode('##contig=<ID=x>\n##INFO=<ID=Q,Number=.,Type=String,Description="a \\"b\\", c">\n##INFO=<Number=1>\n##contig=<length=5>\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\tS2\nx\t1\t.\tA\tG\t.\t.\t.\n')).header();
    expect(s.contigs).toEqual([{name:'x'}]);expect(await new VcfReader(te.encode('##contig=<ID=x>\nx\t1\t.\tA\tG\t.\t.\t.\n')).contigs()).toEqual([]);expect(s.info.get('Q')?.description).toBe('a "b", c');expect(s.samples).toEqual(['S1','S2']);
  });
});
describe('GffReader',()=>{
  const rd=()=>new GffReader(raw('genes.gff3.gz'),raw('genes.gff3.gz.tbi')),walk=(f:{type:string;children:any[]}):string=>f.type+(f.children.length?`(${f.children.map(walk).join(',')})`:'');
  it('builds three levels',async()=>{
    const [g]=await rd().features('chr1',0,3000);
    expect(g).toMatchObject({id:'chr1g0',contig:'chr1',start:499,end:3414,strand:1,type:'gene',name:'GENE1_0'});
    expect(g.attrs).toMatchObject({ID:'chr1g0',Name:'GENE1_0'});
    expect(g.children.map(c=>c.id)).toEqual(['t1','t2']);expect(g.children[0]).toMatchObject({type:'mRNA',start:499,end:2000,name:'t1'});
    expect(g.children[0].children.map(c=>c.type)).toEqual(['exon','CDS','exon','exon']);
    const g1=(await rd().features('chr1',5400,5500))[0];expect(g1).toMatchObject({id:'chr1g1',strand:-1});
  });
  it('returns whole features for a window inside one exon, and none for a gap',async()=>{
    const f=await rd().features('chr1',1200,1210);expect(f).toHaveLength(1);expect(f[0].id).toBe('chr1g0');expect(f[0].end).toBe(3414);expect(f[0].children[0].children.length).toBe(4);
    expect(await rd().features('chr1',3500,5000)).toEqual([]);
    expect((await rd().features('chr1',3000,3500)).map(x=>x.id)).toEqual(['chr1g0']);
    expect((await rd().features('chr1',0,40000)).map(x=>x.id)).toEqual(['chr1g0','chr1g1','chr1g2','chr1g3','chr1g4','chr1g5','chr1g6','chr1g7']);
  });
  it('lists contig names, indexed and not',async()=>{
    expect(await rd().names()).toEqual(['chr1','chr2']);expect(await new GffReader(raw('genes.gff3')).names()).toEqual(['chr1','chr2']);
  });
  it('gives the same tree indexed and unindexed',async()=>{
    expect(await new GffReader(raw('genes.gff3')).features('chr1',0,3000)).toEqual(await rd().features('chr1',0,3000));
  });
  it('places an exon with two parents under both',async()=>{
    const [g]=await rd().features('chr1',0,3000),[a,b]=g.children,e=(m:typeof a)=>m.children.find(c=>c.id==='e1')!;
    expect(e(a)).toBeDefined();expect(e(a)).toBe(e(b));expect(e(a).start).toBe(499);
  });
  it('joins split CDS lines into one feature with 3 parts',async()=>{
    const [g]=await rd().features('chr1',0,3000),cds=g.children[0].children.filter(c=>c.id==='cds1');
    expect(cds).toHaveLength(1);expect(cds[0].parts).toEqual([[549,800],[1099,1400],[1699,1900]]);expect([cds[0].start,cds[0].end]).toEqual([549,1900]);
  });
  it('breaks a Parent cycle without throwing',async()=>{
    const f=await rd().features('chr2',0,300);
    expect(f).toHaveLength(1);expect(walk(f[0])).toBe('region(region)');
    const s=await new GffReader(te.encode('c\t.\tx\t1\t5\t.\t.\t.\tID=A;Parent=A\n')).features('c',0,10);expect(s.map(x=>x.id)).toEqual(['A']);
  });
  it('treats an unknown or missing parent as a root and keeps Name over ID',async()=>{
    const f=await new GffReader(te.encode('##gff-version 3\nc\ts\texon\t1\t5\t.\t+\t.\tID=a;Parent=zz\nc\ts\texon\t9\t12\t.\t?\t.\tName=n%2C1\nc\ts\tgene\t20\t30\t.\t.\t.\t.\n')).features('c',0,100);
    expect(f.map(x=>[x.name,x.strand])).toEqual([['a',1],['n,1',0],['',0]]);expect(f.map(x=>x.id)).toEqual(['a','exon_c_9_12_n,1','gene_c_20_30']);
  });
  it('gives a feature without an ID the same id in every window',async()=>{
    const d=te.encode('c\t.\tgene\t101\t200\t.\t+\t.\tName=a\nc\t.\tgene\t5001\t6000\t.\t+\t.\t.\nc\t.\tgene\t5001\t6000\t.\t+\t.\t.\n');
    const ids=async(r:GffReader,a:number,z:number)=>(await r.features('c',a,z)).map(f=>[f.id,...f.children.map(c=>c.id)].join(' '));
    expect(await ids(new GffReader(d),0,7000)).toEqual(['gene_c_101_200_a','gene_c_5001_6000','gene_c_5001_6000_2']);
    expect(await ids(new GffReader(d),4000,7000)).toEqual(['gene_c_5001_6000','gene_c_5001_6000_2']);
    const g=te.encode('c\t.\tfoo\t101\t200\t.\t+\t.\tother "z";\nc\t.\tfoo\t5001\t6000\t.\t+\t.\tother "y";\nc\t.\texon\t101\t200\t.\t+\t.\ttranscript_id "u";\nc\t.\texon\t5001\t6000\t.\t+\t.\ttranscript_id "u";\n'),G=()=>new GffReader(g,undefined,{format:'gtf'});
    expect(await ids(G(),0,7000)).toEqual(['foo_c_101_200','u u.exon_c_101_200 u.exon_c_5001_6000','foo_c_5001_6000']);
    expect(await ids(G(),4000,7000)).toEqual(['foo_c_5001_6000','u u.exon_c_5001_6000']);
  });
  it('keeps anonymous ids unique when a name looks like a duplicate suffix',async()=>{
    const d=te.encode('c\t.\tgene\t1\t10\t.\t+\t.\tName=x\nc\t.\tgene\t1\t10\t.\t+\t.\tName=x\nc\t.\tgene\t1\t10\t.\t+\t.\tName=x_2\n');
    const ids=(await new GffReader(d).features('c',0,100)).map(x=>x.id);
    expect(new Set(ids).size).toBe(3);expect(ids).toEqual(expect.arrayContaining(['gene_c_1_10_x','gene_c_1_10_x_2']));
  });
  it('builds a GTF tree: transcripts by transcript_id, genes by gene_id',async()=>{
    const g=new GffReader(raw('genes.gtf.gz'),raw('genes.gtf.gz.tbi')),[x]=await g.features('chr1',0,3000);
    expect(x).toMatchObject({id:'chr1g0',type:'gene',name:'GENE1_0',start:499,end:2000,strand:1});
    expect(x.children.map(c=>c.id)).toEqual(['t1','t2']);expect(x.children[0]).toMatchObject({type:'transcript',start:499});
    const t=x.children[0],cds=t.children.filter(c=>c.type==='CDS');
    expect(cds).toHaveLength(1);expect(cds[0].parts.length).toBe(3);expect(t.children.filter(c=>c.type==='exon')).toHaveLength(3);expect(t.children.some(c=>c.type==='start_codon')).toBe(true);
    expect(x.attrs.exon_number).toBeUndefined();
    expect(await new GffReader(raw('genes.gtf')).features('chr1',0,3000)).toEqual(await g.features('chr1',0,3000));
  });
  it('handles GTF gene and transcript lines, loose lines and orphans',async()=>{
    const t=['c\ts\tgene\t1\t100\t.\t+\t.\tgene_id "g"; gene_name "G";','c\ts\ttranscript\t1\t90\t.\t+\t.\tgene_id "g"; transcript_id "t"; transcript_name "T";','c\ts\texon\t1\t50\t.\t+\t.\tgene_id "g"; transcript_id "t"; exon_id "x1"; exon_number "1";','c\ts\tCDS\t5\t20\t.\t+\t0\tgene_id "g"; transcript_id "t"; tag "a"; tag "b";','c\ts\tCDS\t30\t50\t.\t+\t0\tgene_id "g"; transcript_id "t";','c\ts\tmisc\t60\t70\t.\t+\t.\tgene_id "g";','c\ts\texon\t200\t210\t.\t-\t.\ttranscript_id "u";','c\ts\tfoo\t300\t310\t.\t.\t.\tother "z";','c\ts\texon\t400\t410\t.\t+\t.\tgene_id "h"; gene_name "H"; transcript_id "v";'].join('\n');
    const f=await new GffReader(te.encode(t+'\n'),undefined,{format:'gtf'}).features('c',0,1000);
    expect(f.map(x=>x.id)).toEqual(['g','u','foo_c_300_310','h']);
    const g=f[0];expect(g).toMatchObject({type:'gene',name:'G',start:0,end:100});expect(g.children.map(c=>c.id)).toEqual(['t','g.misc_c_60_70']);
    const tx=g.children[0];expect(tx).toMatchObject({type:'transcript',name:'T',end:90});expect(tx.children[0]).toMatchObject({id:'x1',name:'x1'});expect(tx.children[0].attrs.exon_number).toBe('1');
    expect(tx.children[1].parts).toEqual([[4,20],[29,50]]);expect(tx.children[1].attrs.tag).toBe('a,b');
    expect(f.find(x=>x.id==='u')).toMatchObject({type:'transcript',strand:-1});expect(f.find(x=>x.id==='h')).toMatchObject({type:'gene',name:'H'});
  });
  it('skips malformed lines, stops at ##FASTA and honours the budget',async()=>{
    const f=await new GffReader(te.encode('c\ts\tx\t1\t5\t.\t+\t.\tID=a\nbad\nc\ts\tx\tq\t5\t.\t+\t.\tID=b\nc\ts\tx\t0\t5\t.\t+\t.\tID=b\n##FASTA\n>c\nACGT\n')).features('c',0,100);
    expect(f.map(x=>x.id)).toEqual(['a']);
    const b={...budget(),records:2};await rd().features('chr1',0,40000,{budget:b});expect(b.truncated).toBe(true);
    await expect(rd().features('chrZ',0,10)).rejects.toMatchObject({code:'contig'});
  });
});
describe('bedGraph and BED lines',()=>{
  it('parses bedGraph lines to bins',()=>{
    const l=exp('signal.chr1_1-2000.txt'),b=parseBedGraph(l);
    expect(b.start.length).toBe(l.length);expect(b.zoom).toBe(-1);
    const f=l[0].split('\t');expect([b.start[0],b.end[0]]).toEqual([+f[1],+f[2]]);expect(b.mean[0]).toBeCloseTo(+f[3],5);expect(b.min[0]).toBe(b.max[0]);
    expect(new Set([b.mean.buffer,b.min.buffer,b.max.buffer]).size).toBe(3);const c=structuredClone(b,{transfer:[b.mean.buffer,b.min.buffer,b.max.buffer]});expect(c.min[0]).toBe(c.max[0]);
    const m=parseBedGraph(['track type=bedGraph','#c','c 20 30 2.5\r','c\t0\t10\t-1','c 5 5 1','c x 6 1','','browser x']);
    expect(Array.from(m.start)).toEqual([0,20]);expect(Array.from(m.mean)).toEqual([-1,2.5]);
  });
  it('parses BED lines to records',()=>{
    const r=bedRecords(exp('blocks.chr1_1-5000.txt'));
    expect(r).toHaveLength(2);expect(r[0]).toMatchObject({contig:'chr1',start:200,end:315,name:'chr1_b0',strand:-1,color:'rgb(30,120,200)'});expect(r[1].blocks).toEqual([[3450,3583],[3852,4023]]);
    const s=bedRecords(['track name=x','chr1 50 60 n','chr1\t10\t20','chr1 x 5','chr1 1','chr1  5','chr1\t\t5\t']);
    expect(s.map(x=>[x.start,x.end,x.name])).toEqual([[10,20,undefined],[50,60,'n']]);
  });
});
describe('linear time on long fields',()=>{
  // Quadratic code takes hours on 4 MiB; linear code takes milliseconds, so a 5 s bound does not flake under load.
  const N=+(process.env.LONG_N||4*1048576),long='a'.repeat(N),ms=async(f:()=>Promise<unknown>)=>{const t=performance.now();await f();return performance.now()-t;};
  it('parses a 4 MiB GTF attribute column without whitespace',async()=>{
    const d=te.encode(`c\ts\texon\t1\t10\t.\t+\t.\t${long}\nc\ts\texon\t1\t10\t.\t+\t.\tgene_id "g"; x ${long}\n`);
    expect(await ms(()=>new GffReader(d,undefined,{format:'gtf'}).features('c',0,100))).toBeLessThan(5000);
  },60000);
  it('parses a 4 MiB VCF header field and a 4 MiB BND ALT',async()=>{
    const d=te.encode(`##fileformat=VCFv4.2\n##INFO=<${long}>\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nc\t5\t.\tN\t${'['.repeat(N)}\t.\t.\t.\n`),v=new VcfReader(d);
    expect(await ms(()=>v.header())).toBeLessThan(5000);
    let r:VcfRecord[]=[];expect(await ms(async()=>{r=await v.records('c',0,10);})).toBeLessThan(5000);expect(r[0].cls).toBe('bnd');expect(r[0].mate).toBeUndefined();
  },60000);
  it('hangs a node with 50,000 parents and 50,000 children in linear time',async()=>{
    const K=+(process.env.LONG_K||50000),ls:string[]=[],ps:string[]=[];
    for(let i=0;i<K;i++){ls.push(`c\t.\texon\t1\t10\t.\t+\t.\tParent=x`);ps.push('p'+i);}
    ls.push(`c\t.\tmRNA\t1\t10\t.\t+\t.\tID=x;Parent=${ps.join(',')}`);for(const p of ps)ls.push(`c\t.\tgene\t1\t10\t.\t+\t.\tID=${p}`);
    let r:Awaited<ReturnType<GffReader['features']>>=[];
    expect(await ms(async()=>{r=await new GffReader(te.encode(ls.join('\n')+'\n')).features('c',0,100);})).toBeLessThan(5000);
    expect(r).toHaveLength(K);expect(r[0].children[0].id).toBe('x');expect(r[K-1].children[0]).toBe(r[0].children[0]);expect(r[0].children[0].children).toHaveLength(K);
  },60000);
});
describe('index loading',()=>{
  it('a gzip-wrapped gzip index fails with format before a second inflate',async()=>{
    const ix=gzipSync(gzipSync(new Uint8Array(1<<20))),real=globalThis.DecompressionStream,n=vi.fn();
    vi.stubGlobal('DecompressionStream',class extends real{constructor(f:CompressionFormat){super(f);n();}});
    try{await expect(new TabixFile(raw('variants.vcf.gz'),ix).names()).rejects.toMatchObject({code:'format',message:expect.stringMatching(/magic/)});expect(n).toHaveBeenCalledTimes(1);}finally{vi.unstubAllGlobals();}
  });
  it('a BAI given as a tabix index is a format error',async()=>{
    await expect(new TabixFile(raw('variants.vcf.gz'),raw('reads.bam.bai')).names()).rejects.toMatchObject({code:'format'});
  });
});
describe('VCF SV fields',()=>{
  const H='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n',recs=async(lines:string[])=>{const v=new VcfReader(te.encode(H+lines.join('\n')+'\n'));return (await Promise.all([...new Set(lines.map(l=>l.split('\t')[0]))].map(c=>v.records(c,0,big)))).flat().sort((x,y)=>x.id<y.id?-1:1);},one=async(l:string)=>(await recs([l]))[0];
  const F1=['13\t123456\tbnd_U\tC\tC[2:321682[','2\t321682\tbnd_V\tT\t]13:123456]T','2\t321681\tbnd_W\tG\tG]17:198982]','13\t123457\tbnd_X\tA\t[17:198983[A','17\t198982\tbnd_Y\tA\tA]2:321681]','17\t198983\tbnd_Z\tC\t[13:123457[C'].map(l=>l+'\t.\tPASS\t.');
  const sd='tests/fixtures/browser/svs/',P=JSON.parse(readFileSync(sd+'planted.json','utf8')),svs=async(r:VcfReader,c='chr1',s=0,e=big)=>r.records(c,s,e),all2=async()=>[...await svs(new VcfReader(raw('svs/svs.vcf'))),...await svs(new VcfReader(raw('svs/svs.vcf')),'chr2')];
  it('reads lead and right of the 6 lines of VCF 4.3 section 5.4 figure 1',async()=>{
    const r=await recs(F1);
    expect(r.map(x=>[x.id,x.mate!.lead,x.mate!.right])).toEqual([['bnd_U',true,true],['bnd_V',false,false],['bnd_W',true,false],['bnd_X',false,true],['bnd_Y',true,false],['bnd_Z',false,true]]);
    expect(r.map(x=>x.mate!.contig+':'+x.mate!.pos)).toEqual(['2:321682','13:123456','17:198982','17:198983','2:321681','13:123457']);
  });
  it('gives each svs.vcf record the mate and sv fields of the bcftools text and planted.json',async()=>{
    const v=await all2(),by=(id:string)=>v.find(x=>x.id===id)!,q=readFileSync(sd+'svs.query.txt','utf8').trim().split('\n').map(l=>l.split('\t'));
    expect(v.length).toBe(P.vcf.length);expect(q.length).toBe(P.vcf.length);
    for(const e of P.vcf){
      const r=by(e.id);expect(r.contig).toBe(e.contig);expect(r.pos).toBe(e.pos);
      if(e.mate)expect(r.mate,e.id).toEqual({...e.mate,lead:e.lead,right:e.right});else expect(r.mate,e.id).toBeUndefined();
    }
    const n=(s:string)=>s==='.'?undefined:+s,two=(s:string):[number,number]|undefined=>{const a=s.split(',');return s==='.'||a.length<2?undefined:[+a[0],+a[1]];};
    for(const c of q){
      const r=by(c[2]),s=r.sv;
      expect(s?.type,c[2]).toBe(c[5]==='.'?undefined:c[5]);expect(s?.end,c[2]).toBe(n(c[6]));
      expect(s?.len,c[2]).toBe(c[7]==='.'?undefined:Math.abs(+c[7]));
      expect(s?.mateId,c[2]).toEqual(c[8]==='.'?undefined:c[8].split(','));
      expect(s?.ci,c[2]).toEqual(two(c[9]));expect(s?.ce,c[2]).toEqual(two(c[10]));expect(s?.imprecise,c[2]).toBe(c[11]==='1'?true:undefined);
    }
  });
  it('reads the plain and the bgzip svs.vcf alike in every planted window',async()=>{
    for(const w of P.windows as string[]){
      const m=/^(.+):(\d+)-(\d+)$/.exec(w)!,a=await new VcfReader(raw('svs/svs.vcf')).records(m[1],+m[2]-1,+m[3]),b=await new VcfReader(raw('svs/svs.vcf.gz'),raw('svs/svs.vcf.gz.tbi')).records(m[1],+m[2]-1,+m[3]);
      expect(b,w).toEqual(a);
    }
  });
  it('takes the first 2 CIPOS values and gives nothing for 1',async()=>{
    const v=await all2();expect(v.find(x=>x.id==='twoalt')!.sv!.ci).toEqual([-10,10]);
    const r=await one('c\t10\t.\tA\t<DEL>\t.\tPASS\tSVTYPE=DEL;CIPOS=-10');expect(r.sv!.ci).toBeUndefined();
  });
  it('stores |SVLEN| for both signs',async()=>{
    const v=await all2();expect(v.find(x=>x.id==='lenpos')!.sv!.len).toBe(500);expect(v.find(x=>x.id==='lenneg')!.sv!.len).toBe(500);
  });
  it('keeps colons in a mate contig, a <ctg1> mate and a mate at position 0',async()=>{
    const v=await all2(),by=(id:string)=>v.find(x=>x.id===id)!;
    expect((await one('c\t10\t.\tN\tN[HLA-A*01:01:01:01:123[\t.\tPASS\t.')).mate).toEqual({contig:'HLA-A*01:01:01:01',pos:123,lead:true,right:true});
    expect(by('ctg').mate).toEqual({contig:'<ctg1>',pos:1,lead:true,right:true});expect(by('tel').mate).toEqual({contig:'chr1',pos:0,lead:true,right:true});
  });
  it('gives <BND> class sv and no mate, and a multi-ALT breakend the mate of its first ALT',async()=>{
    const b=await one('c\t10\t.\tA\t<BND>\t.\tPASS\tSVTYPE=BND');expect(b.cls).toBe('sv');expect(b.mate).toBeUndefined();expect(b.sv!.type).toBe('BND');
    const m=(await all2()).find(x=>x.id==='multi')!;expect(m.mate).toEqual({contig:'chr1',pos:32000,lead:true,right:true});
    const n=await one('c\t10\t.\tA\t<DEL:ME:ALU>\t.\tPASS\t.');expect(n.sv!.type).toBe('DEL');
  });
  it('sets single from a bracketless breakend: right for A. and TCC., left for .A and .TGCA',async()=>{
    const v=await all2(),by=(id:string)=>v.find(x=>x.id===id)!;
    expect(by('sR1').sv!.single).toBe('right');expect(by('sR2').sv!.single).toBe('right');expect(by('sL1').sv!.single).toBe('left');expect(by('sL2').sv!.single).toBe('left');
    expect(by('sR1').mate).toBeUndefined();expect(by('dl1').sv!.single).toBeUndefined();
  });
  it('leaves sv and mate unset on a record without SV fields',async()=>{
    const r=(await new VcfReader(raw('variants.vcf')).records('1',0,big)).find(x=>x.cls==='snv')!;
    expect('sv' in r).toBe(false);expect('mate' in r).toBe(false);
  });
});
describe('BEDPE',()=>{
  const sd='tests/fixtures/browser/svs/',P=JSON.parse(readFileSync(sd+'planted.json','utf8')),W=P.windows as string[];
  const rd=(rows:string[])=>new BedpeReader(te.encode(rows.join('\n')+'\n')),win=(w:string)=>{const m=/^(.+):(\d+)-(\d+)$/.exec(w)!;return [m[1],+m[2]-1,+m[3]] as const;};
  const pick=(r:VcfRecord)=>({contig:r.contig,pos:r.pos,start:r.start,end:r.end,id:r.id,qual:r.qual,cls:r.cls,alt:r.alt,mate:r.mate,info:{...r.info},anchors:r.sv?.anchors});
  const one=async(row:string,c='chr1')=>(await rd([row]).records(c,0,big));
  it('maps a row onto a record seen from each anchor',async()=>{
    const r=rd(['chr1\t999\t1000\tchr1\t5000\t5001\tdl\t7\t+\t-']),a=(await r.records('chr1',0,2000))[0],b=(await r.records('chr1',4000,6000))[0],an=[{contig:'chr1',start:999,end:1000,strand:'+'},{contig:'chr1',start:5000,end:5001,strand:'-'}];
    expect([a.pos,a.start,a.end,a.alt,a.cls,a.id,a.qual,a.ref,a.filter,a.samples]).toEqual([1000,999,1000,['chr1:5001'],'bnd','dl',7,'.','.','']);
    expect(a.mate).toEqual({contig:'chr1',pos:5001,lead:true,right:true});expect(a.sv).toEqual({anchors:an});
    expect([b.pos,b.start,b.end,b.alt]).toEqual([5001,5000,5001,['chr1:1000']]);expect(b.mate).toEqual({contig:'chr1',pos:1000,lead:false,right:false});expect(b.sv!.anchors).toEqual(an);
    const w=(await rd(['chr1\t100\t200\tchr2\t300\t450\tw\t.\t+\t+']).records('chr1',0,big))[0];expect(w.alt).toEqual(['chr2:301-450']);
  });
  it('maps each strand pair to lead and right as the spec table does',async()=>{
    const T:[string,string,boolean|undefined,boolean|undefined][]=[['+','-',true,true],['+','+',true,false],['-','+',false,false],['-','-',false,true],['.','-',undefined,true],['+','.',true,undefined],['x','-',undefined,true],['+','y',true,undefined]];
    for(const [a,b,l,r] of T){
      const m=(await one(`chr1\t10\t20\tchr1\t300\t310\tn\t.\t${a}\t${b}`))[0].mate!;
      expect([m.lead,m.right],a+b).toEqual([l,r]);expect('lead' in m,a+b).toBe(l!==undefined);expect('right' in m,a+b).toBe(r!==undefined);
    }
  });
  it('treats chrom "." or start -1 as unknown: one record and no mate, or no record for none',async()=>{
    const h=await one('chr1\t100\t110\t.\t-1\t-1\thalf\t5\t+\t.');expect(h.length).toBe(1);expect(h[0].mate).toBeUndefined();expect(h[0].sv).toBeUndefined();expect([h[0].pos,h[0].id,h[0].qual]).toEqual([101,'half',5]);
    const s=await one('chr1\t100\t110\tchr2\t-1\t-1\ts');expect(s.length).toBe(1);expect('mate' in s[0]).toBe(false);
    const f=rd(['.\t-1\t-1\tchr2\t5\t10\tfirst\t.\t.\t+','chr1\t-1\t-1\tchr2\t50\t60\tfirst2','.\t-1\t-1\t.\t-1\t-1\tnone']),c=await f.records('chr2',0,big);
    expect(c.map(x=>x.id)).toEqual(['first','first2']);expect(c[0].mate).toBeUndefined();expect(f.bad()).toBeUndefined();
  });
  it('draws a zero-length anchor as 1 base at its start and writes its alt as one position',async()=>{
    const z=(await one('chr1\t500\t500\tchr1\t800\t800\tz\t.\t-\t+'))[0],y=(await rd(['chr1\t500\t500\tchr1\t800\t800\tz\t.\t-\t+']).records('chr1',790,810))[0];
    expect([z.start,z.end,z.pos,z.alt]).toEqual([500,501,501,['chr1:801']]);expect(z.mate!.pos).toBe(801);
    expect([y.start,y.end,y.pos,y.alt]).toEqual([800,801,801,['chr1:501']]);expect(z.sv!.anchors![0]).toEqual({contig:'chr1',start:500,end:500,strand:'-'});
  });
  it('skips #, track and browser lines, keeps field11 and field13, and leaves "." values, here field12, out of info',async()=>{
    const r=rd(['#h','track name=x','browser position chr1:1-9','chr1\t10\t20\tchr1\t30\t40\tn1\t.\t+\t-\tx\t.\ty','chr1\t50\t60\tchr1\t70\t80\t.\t2.5']),v=await r.records('chr1',0,big);
    expect(v.length).toBe(2);expect(v[0].info).toEqual({name:'n1',field11:'x',field13:'y'});expect(v[0].qual).toBeNull();
    expect(v[1].info).toEqual({score:'2.5'});expect([v[1].id,v[1].qual]).toEqual(['',2.5]);expect(r.bad()).toBeUndefined();
  });
  it('counts malformed rows and names the first cause and its line in memory',async()=>{
    const r=new BedpeReader(raw('svs/svs.bedpe'));expect(r.bad()).toBeUndefined();
    await r.records('chr1',0,big);expect(r.bad()).toEqual({n:2,why:'fewer than 6 columns',line:9});
    expect(await r.names()).toEqual(['chr1','chr2']);
    const t=rd(['chr1\t5\t3\tchr1\t7\t9','chr1\t1\t2\tchr1\tx\t9','chr1\t1\t2\tchr1\t7\t9\tok']);await t.records('chr1',0,big);expect(t.bad()).toEqual({n:2,why:'start1 must be a whole number from 0 to end1',line:1});
    const u=rd(['chr1\t1\t2\tchr1\tx\t9']);await u.records('chr1',0,big);expect(u.bad()!.why).toBe('start2 must be a whole number from 0 to end2');
  });
  it('counts each malformed line once on the indexed route, with no line',async()=>{
    const r=new BedpeReader(raw('svs/svs.bedpe.gz'),raw('svs/svs.bedpe.gz.tbi'));expect(r.bad()).toBeUndefined();
    await r.records('chr1',17900,18200);expect(r.bad()!.n).toBe(1);await r.records('chr1',18050,18080);
    const b=r.bad()!;expect(b.n).toBe(1);expect(b.why).toBe('fewer than 6 columns');expect(b.line).toBeUndefined();expect('line' in b).toBe(false);
    await r.records('chr1',19000,20000);expect(r.bad()).toEqual({n:2,why:'fewer than 6 columns'});
  });
  it('keeps one view per row without all, and both with all',async()=>{
    const r=rd(['chr1\t100\t110\tchr1\t200\t210\tp1\t.\t+\t-']),a=await r.records('chr1',0,1000),b=await r.records('chr1',0,1000,{all:true});
    expect(a.length).toBe(1);expect(a[0].pos).toBe(101);expect(b.map(x=>x.pos)).toEqual([101,201]);
    expect((await r.records('chr1',150,1000)).map(x=>x.pos)).toEqual([201]);
    const m=rd(['chr1\t100\t110\tchr1\t200\t210\tp1\t.\t+\t-','chr1\t200\t210\tchr1\t100\t110\tp1\t.\t-\t+']);expect((await m.records('chr1',0,1000)).length).toBe(1);expect((await m.records('chr1',0,1000,{all:true})).length).toBe(4);
  });
  it('returns equal records from svs.bedpe in memory and the mirrored indexed file for all 6 windows',async()=>{
    expect(W.length).toBe(6);let n=0;
    for(const w of W){
      const [c,s,e]=win(w),a=await new BedpeReader(raw('svs/svs.bedpe')).records(c,s,e),b=await new BedpeReader(raw('svs/svs.mirror.bedpe.gz'),raw('svs/svs.mirror.bedpe.gz.tbi')).records(c,s,e);
      expect(b.map(pick),w).toEqual(a.map(pick));n+=a.length;
    }
    expect(n).toBeGreaterThan(4);
  });
  it('returns from the plain indexed file the rows tabix printed, equal to the in-memory records, and none in window (d)',async()=>{
    const sec=new Map<string,string[]>();let cur='';
    for(const l of readFileSync(sd+'svs.windows.txt','utf8').split('\n')){if(l.startsWith('## ')){cur=l.slice(3);sec.set(cur,[]);}else if(l)sec.get(cur)!.push(l);}
    for(const w of W){
      const [c,s,e]=win(w),want=[...new Set(sec.get('svs.bedpe.gz '+w))],b=await new BedpeReader(raw('svs/svs.bedpe.gz'),raw('svs/svs.bedpe.gz.tbi')).records(c,s,e),a=await new BedpeReader(raw('svs/svs.bedpe')).records(c,s,e);
      expect(b.length,w).toBe(want.length);for(const r of b)expect(a.map(pick),w).toContainEqual(pick(r));
    }
    expect(await new BedpeReader(raw('svs/svs.bedpe.gz'),raw('svs/svs.bedpe.gz.tbi')).records(...win(W[3]))).toEqual([]);
  });
  it('matches contig names through normContig',async()=>{
    const r=rd(['1\t100\t110\tchr1\t200\t210\tn\t.\t+\t-']);expect((await r.records('chr1',0,1000)).map(x=>x.pos)).toEqual([101]);expect((await r.records('chr1',0,1000,{all:true})).length).toBe(2);
  });
});
