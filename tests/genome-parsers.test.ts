import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {normContig} from '../src/genome/contigs';
import {parseBed,parseRegions,parseThresholds,parseWide,parseGenes,parsePed} from '../src/genome/parsers';
import {parseVcfHeader,parseVcfLines} from '../src/genome/vcf';
const fx=(n:string)=>gunzipSync(readFileSync('tests/fixtures/genome/'+n)).toString();
const BED='# c\nchr1\t900\t1100\tt1\n\nchr1\t1900\t2100\tt2\n#x\nchr2\t100\t300\n';
const REG='chr1\t900\t1100\tt1\t25.00\nchr1\t1900\t2100\tt2\t30.00\n# c\nchr2\t100\t300\tt4\t12.5\n\n';
const THR='#chrom\tstart\tend\tregion\t10X\t20X\nchr1\t900\t1100\tt1\t172\t142\n# c\nchr1\t1900\t2100\tt2\t176\t152\n';
const WIDE='#chrom\tstart\tend\tname\ts1\ts2\nchr1\t900\t1100\tt1\t25\t3.5\nchr1\t1900\t2100\tt2\t30\t0\n';
const crlf=(s:string)=>s.replace(/\n/g,'\r\n')+'\r\n\r\n';
const GTF=[
  'chr1\ts\tgene\t100\t900\t.\t+\t.\tgene_id "G1"; gene_name "Brca1";',
  'chr1\ts\ttranscript\t100\t900\t.\t+\t.\tgene_id "G1"; gene_name "Brca1"; transcript_id "T1"; tag "MANE_Select";',
  'chr1\ts\texon\t100\t200\t.\t+\t.\tgene_id "G1"; gene_name "Brca1"; transcript_id "T1"; tag "MANE_Select";',
  'chr1\ts\texon\t300\t400\t.\t+\t.\tgene_id "G1"; gene_name "Brca1"; transcript_id "T1"; tag "MANE_Select";',
  'chr1\ts\tCDS\t120\t200\t.\t+\t0\tgene_id "G1"; gene_name "Brca1"; transcript_id "T1"; tag "MANE_Select";',
  'chr1\ts\texon\t100\t200\t.\t+\t.\tgene_id "G1"; gene_name "Brca1"; transcript_id "T2";',
  'chr1\ts\texon\t300\t900\t.\t+\t.\tgene_id "G1"; gene_name "Brca1"; transcript_id "T2";',
  'chr1\ts\tCDS\t100\t900\t.\t+\t0\tgene_id "G1"; gene_name "Brca1"; transcript_id "T2";',
  ''
].join('\n');
const GFF='##gff-version 3\n'+[
  'chr1\ts\tgene\t100\t900\t.\t+\t.\tID=g1;Name=Brca1',
  'chr1\ts\tmRNA\t100\t900\t.\t+\t.\tID=T1;Parent=g1;tag=MANE_Select',
  'chr1\ts\texon\t100\t200\t.\t+\t.\tID=e1;Parent=T1',
  'chr1\ts\texon\t300\t400\t.\t+\t.\tID=e2;Parent=T1',
  'chr1\ts\tCDS\t120\t200\t.\t+\t0\tParent=T1',
  'chr1\ts\tmRNA\t100\t900\t.\t+\t.\tID=T2;Parent=g1',
  'chr1\ts\texon\t100\t200\t.\t+\t.\tParent=T2',
  'chr1\ts\texon\t300\t900\t.\t+\t.\tParent=T2',
  'chr1\ts\tCDS\t100\t900\t.\t+\t0\tParent=T2',
  ''
].join('\n');
it('normContig maps chr prefix and mitochondria',()=>{
  expect(normContig('chrM')).toBe(normContig('MT'));expect(normContig('M')).toBe('MT');expect(normContig('chr1')).toBe('1');expect(normContig('X')).toBe('X');
});
it('parseBed reads names and skips comments',()=>{
  expect(parseBed(BED)).toEqual([{contig:'chr1',start:900,end:1100,name:'t1'},{contig:'chr1',start:1900,end:2100,name:'t2'},{contig:'chr2',start:100,end:300}]);
});
it('parseRegions reads 4 and 5 column lines with the last column as mean',()=>{
  const r=parseRegions(REG);expect(r.intervals).toHaveLength(3);expect(Array.from(r.depth)).toEqual([25,30,12.5]);expect(r.intervals[0].name).toBe('t1');
  const q=parseRegions('chr1\t0\t10\t7.5\n');expect(q.intervals[0].name).toBeUndefined();expect(q.depth[0]).toBe(7.5);
  const real=parseRegions(fx('s1.regions.bed.gz'));expect(Array.from(real.depth)).toEqual([25,30,5,12]);
});
it('parseThresholds reads header thresholds and row-major bases',()=>{
  const t=parseThresholds(THR);expect(t.thresholds).toEqual([10,20]);expect(Array.from(t.bases)).toEqual([172,142,176,152]);
  const real=parseThresholds(fx('s1.thresholds.bed.gz'));expect(real.thresholds).toEqual([10,20]);expect(Array.from(real.bases)).toEqual([172,142,176,152,0,0,140,0]);
});
it('parseWide gives row-major samples by intervals',()=>{
  const t=parseWide(WIDE);expect(t.samples).toEqual(['s1','s2']);expect(t.intervals.map(i=>i.name)).toEqual(['t1','t2']);expect(Array.from(t.depth)).toEqual([25,30,3.5,0]);
});
it('CRLF, blank and comment lines parse like LF files',()=>{
  expect(parseBed(crlf(BED))).toEqual(parseBed(BED));
  expect(parseRegions(crlf(REG))).toEqual(parseRegions(REG));
  expect(parseThresholds(crlf(THR))).toEqual(parseThresholds(THR));
  expect(parseWide(crlf(WIDE))).toEqual(parseWide(WIDE));
  expect(parseGenes(crlf(GTF))).toEqual(parseGenes(GTF));expect(parseGenes(crlf(GFF))).toEqual(parseGenes(GFF));
  const ped='# h\nf1 s1 0 0 1 2\n\nf1 s2 0 0 2 1\n';expect(parsePed(crlf(ped))).toEqual(parsePed(ped));
  const vcf='#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\n';
  const h=parseVcfHeader(vcf),l=['chr1\t5\t.\tA\tC\t5\tPASS\t.\tGT\t0/1'];
  expect(parseVcfLines(l.map(x=>x+'\r'),h,[0])).toEqual(parseVcfLines(l,h,[0]));expect(parseVcfHeader(crlf(vcf))).toEqual(h);
  expect(parseVcfLines(['','# c',...l,''],h,[0]).pos.length).toBe(1);
});
it('literal % in GFF3 values and a trailing tab do not throw',()=>{
  const w:string[]=[];expect(()=>parseGenes('chr1\tx\tgene\t1\t9\t.\t+\t.\tID=g1;Name=G;Note=50%\n',undefined,w)).not.toThrow();
  const w2:string[]=[];expect(parseRegions('chr1\t1\t9\tn\t\n',w2).intervals).toHaveLength(0);expect(w2[0]).toMatch(/line 1/);
});
it('VCF GT classes and warning line offset',()=>{
  const h={samples:['s1'],contigs:[]},r=(g:string,f='PASS')=>`chr1\t5\t.\tA\tC\t5\t${f}\t.\tGT\t${g}`;
  const b=parseVcfLines([r('0/1'),r('1|1'),r('./.'),r('0'),r('1/2'),r('0/0','LowQual')],h,[0]);
  expect(Array.from(b.gt)).toEqual([2,3,0,1,2,4]);
  const w:string[]=[];parseVcfLines(['bad'],h,[0],w,7);expect(w[0]).toMatch(/line 8/);
});
it('malformed lines add a warning with the line number and are skipped',()=>{
  const w:string[]=[];expect(parseBed('chr1\t5\t2\nchr1\t1\t9\n',w)).toHaveLength(1);expect(w[0]).toMatch(/line 1/);
  const w2:string[]=[];expect(parseRegions('chr1\t1\t9\tx\nchr1\t1\t9\tn\t5\n',w2).intervals).toHaveLength(1);expect(w2[0]).toMatch(/line 1/);
  const w3:string[]=[];expect(parsePed('f s 0 0 1\nf t 0 0 2 2\n',w3)).toHaveLength(1);expect(w3[0]).toMatch(/line 1/);
  const w4:string[]=[];parseWide('chrom\tstart\tend\tname\ta\nchr1\t1\t5\tx\tNA\n',w4);expect(w4[0]).toMatch(/line 2/);
  const w5:string[]=[];parseThresholds('#chrom\tstart\tend\tregion\t10X\nchr1\t1\t5\tx\n',w5);expect(w5[0]).toMatch(/line 2/);
  const w6:string[]=[];parseGenes('chr1\ts\texon\tx\n',undefined,w6);expect(w6[0]).toMatch(/line 1/);
  const w7:string[]=[];expect(parseVcfLines(['chr1\tx\t.\tA'],{samples:[],contigs:[]},[],w7).pos).toHaveLength(0);expect(w7[0]).toMatch(/line 1/);
});
it('GTF picks MANE_Select over a longer transcript, GFF3 matches GTF',()=>{
  const g=parseGenes(GTF),t=g.get('BRCA1')!;
  expect(t).toEqual({gene:'Brca1',id:'T1',contig:'chr1',strand:'+',exons:[[99,200],[299,400]],mane:true,coding:81});
  expect(parseGenes(GFF)).toEqual(g);expect(parseGenes(GFF,'gff3')).toEqual(g);expect(parseGenes(GTF,'gtf')).toEqual(g);
});
it('without MANE the longest coding transcript wins, else the longest',()=>{
  const g=(tag:string)=>GTF.replace(/ tag "MANE_Select";/g,'').replace(/CDS\t120\t200/,tag);
  expect(parseGenes(g('CDS\t120\t200')).get('BRCA1')!.id).toBe('T2');
  const nc=GTF.split('\n').filter(l=>!l.includes('CDS')&&!l.includes('MANE')).join('\n');expect(parseGenes(nc).get('BRCA1')!.id).toBe('T2');
});
it('parseGenes keeps minus strand and skips transcripts without exons',()=>{
  const m=parseGenes('chr2\ts\texon\t10\t20\t.\t-\t.\tgene_id "G"; transcript_id "T";\nchr2\ts\ttranscript\t10\t20\t.\t-\t.\tgene_id "H"; transcript_id "U";\n');
  expect([...m.keys()]).toEqual(['G']);expect(m.get('G')!.strand).toBe('-');
});
it('parsePed reads sex and affected status',()=>{
  expect(parsePed('f1 s1 0 0 1 2\nf1 s2 0 0 2 1\nf2 s3 0 0 0 -9\n')).toEqual([{family:'f1',sample:'s1',sex:1,affected:2},{family:'f1',sample:'s2',sex:2,affected:1},{family:'f2',sample:'s3',sex:0,affected:0}]);
});
it('VCF header and genotype codes decode as specified',()=>{
  const txt=fx('small.vcf.gz'),h=parseVcfHeader(txt);
  expect(h).toEqual({samples:['s1','s2'],contigs:['chr1','chr2']});
  const b=parseVcfLines(txt.split('\n').filter(l=>l&&l[0]!=='#'),h,[0,1]);
  expect(Array.from(b.pos)).toEqual([500,1000,1500,2000,2500,150,250]);
  expect(Array.from(b.gt)).toEqual([2,1, 3,2, 2,1, 4,4, 1,2, 2,3, 1,1]);
  expect(Array.from(b.dp.slice(0,4))).toEqual([30,12,28,11]);expect(Array.from(b.gq.slice(0,2))).toEqual([-1,-1]);
  expect(b.alt[2]).toBe('A,G');expect(b.id[1]).toBe('rs1');expect(b.ref[0]).toBe('A');
});
it('no-call, haploid, AD and absent samples',()=>{
  const h={samples:['a','b'],contigs:[]},l=['chr1\t5\t.\tA\tC\t5\tPASS\t.\tGT:DP:GQ:AD\t./.:.:.:.\t0:7:60:3,4','chr1\t6\t.\tA\tC\t5\t.\t.\tGT\t1'];
  const b=parseVcfLines(l,h,[1,0,-1]);
  expect(Array.from(b.gt)).toEqual([1,0,0, 0,3,0]);expect(Array.from(b.dp)).toEqual([7,-1,-1,-1,-1,-1]);expect(Array.from(b.gq).slice(0,2)).toEqual([60,-1]);expect(b.ad[0]).toBe('3,4');expect(b.ad[1]).toBe('');
});
it('keeps the raw GT string, also for filtered records',()=>{
  const h={samples:['a','b'],contigs:[]},b=parseVcfLines(['chr1\t5\t.\tA\tC,G\t5\tLowQual\t.\tGT\t1/2\t0|1','chr1\t6\t.\tA\tC\t5\tPASS\t.\tGT\t1\t./.'],h,[0,1]);
  expect(b.gts).toEqual(['1/2','0|1','1','./.']);expect(b.gt[0]).toBe(4);
});
it('reads the RefSeq MANE Select tag and thresholds intervals',()=>{
  const g=parseGenes('chr1\ts\texon\t1\t10\t.\t+\t.\tgene_id "G"; transcript_id "T1"; gene_name "G"; tag "MANE Select";\nchr1\ts\texon\t1\t99\t.\t+\t.\tgene_id "G"; transcript_id "T2"; gene_name "G";\n');
  expect(g.get('G')!.id).toBe('T1');
  expect(parseThresholds(THR).intervals.length).toBe(2);
});

it('skips incomplete coverage rows and keeps literal zeroes in wide, threshold and regions data',()=>{
  const rows='chr1\t0\t20\ta\t\t17\nchr1\t20\t40\tb\t0\t\r\nchr1\t40\t60\tc\t  \t7\nchr1\t60\t80\td\t0\t17\n';
  const wide:string[]=[],thresholds:string[]=[],regions:string[]=[];
  expect([...parseWide('#chrom\tstart\tend\tname\ta\tb\n'+rows,wide).depth]).toEqual([0,17]);
  expect([...parseThresholds('#chrom\tstart\tend\tregion\t10X\t20X\n'+rows,thresholds).bases]).toEqual([0,17]);
  expect([...parseRegions('chr1\t0\t20\ta\t \nchr1\t20\t40\tb\t\nchr1\t40\t60\tc\t0\nchr1\t \t20\td\t5\n',regions).depth]).toEqual([0]);
  for(const w of [wide,thresholds,regions])expect(w).toHaveLength(3);
});
