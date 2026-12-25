import {describe,expect,it} from 'vitest';
import {fileName,FIX,noContig,shq,sizeText} from '../src/formats/errors';
import {TabixFile} from '../src/formats/tabix-file';
const cmd=(f:string)=>f.slice(f.indexOf('\n')+1),line=(f:string)=>f.split('\n')[0];
describe('fix texts',()=>{
  it('hold the instruction on line 1 and the command after it',()=>{
    expect(FIX.cors.split('\n')).toEqual(['Send these headers from the file host:','Access-Control-Allow-Origin: *','Access-Control-Allow-Headers: Range','Access-Control-Expose-Headers: Content-Range, Content-Length']);
    expect(FIX.noRange('https://h.test/a.bam')).toBe("Turn on byte ranges on the host. This must print 206:\ncurl -s -o /dev/null -w '%{http_code}\\n' -r 0-99 'https://h.test/a.bam'");
    expect(FIX.http('https://h.test/a.bam')).toBe("Check that the URL is public and that its signature has not expired. This must print 206:\ncurl -s -o /dev/null -w '%{http_code}\\n' -r 0-99 'https://h.test/a.bam'");
    expect(FIX.redirect('https://h.test/a.bw')).toBe("Use the final URL. This prints it:\ncurl -s -o /dev/null -L -r 0-99 -w '%{url_effective}\\n' 'https://h.test/a.bw'");
    expect(FIX.line('peaks.bed',4812)).toBe("Look at the line:\nsed -n '4812p' 'peaks.bed'");
    for(const f of [FIX.query,FIX.format])expect(f).not.toContain('\n');
  });
  it('checks use GET with a range and never HEAD',()=>{for(const f of [FIX.noRange('u'),FIX.http('u'),FIX.redirect('u')]){expect(f).toContain('-r 0-99');expect(f).not.toContain('-I');}});
  it('quote URLs and file names for a POSIX shell',()=>{
    expect(shq("a'b")).toBe("'a'\\''b'");
    const u="https://h.test/it's.bam?a=1&b=$(id)";
    expect(cmd(FIX.http(u)).endsWith(` 'https://h.test/it'\\''s.bam?a=1&b=$(id)'`)).toBe(true);
    expect(cmd(FIX.noIndex("my file's.bam",'bam'))).toBe("samtools index 'my file'\\''s.bam'");
  });
  it('index commands follow the format',()=>{
    expect(line(FIX.noIndex('a.bam','bam'))).toBe('Create one next to the file:');
    expect(cmd(FIX.noIndex('a.vcf.gz','vcf'))).toBe("tabix -p vcf 'a.vcf.gz'");
    for(const f of ['gff3','gtf'])expect(cmd(FIX.noIndex('a.gz',f))).toBe("tabix -p gff 'a.gz'");
    for(const f of ['bed','bedgraph'])expect(cmd(FIX.noIndex('a.gz',f))).toBe("tabix -p bed 'a.gz'");
    expect(cmd(FIX.noIndex('ref.fa','fasta'))).toBe("samtools faidx 'ref.fa'");
    expect(FIX.noIndex('a.bw','bigwig')).toBe('Create one next to the file:');
  });
  it('too-large commands keep headers, split on tabs and sort in the C locale',()=>{
    expect(FIX.tooLarge('a.gff3','gff3')).toBe("Compress and index it:\n(grep '^#' 'a.gff3'; grep -v '^#' 'a.gff3' | LC_ALL=C sort -t$'\\t' -k1,1 -k4,4n) | bgzip > 'a.gff3.gz' && tabix -p gff 'a.gff3.gz'");
    expect(cmd(FIX.tooLarge('a.gtf','gtf'))).toContain("tabix -p gff 'a.gtf.gz'");
    expect(cmd(FIX.tooLarge('a.vcf','vcf'))).toBe("bcftools sort -Oz -o 'a.vcf.gz' 'a.vcf' && tabix -p vcf 'a.vcf.gz'");
    expect(cmd(FIX.tooLarge('a.bed','bed'))).toBe("LC_ALL=C sort -k1,1 -k2,2n 'a.bed' | bgzip > 'a.bed.gz' && tabix -p bed 'a.bed.gz'");
    expect(FIX.tooLarge('a.bin')).toBe('Compress and index it:');
  });
  it('a gzip input is unpacked first and the output never replaces it',()=>{
    expect(cmd(FIX.tooLarge('a.bed.gz','bed'))).toBe("gzip -dk 'a.bed.gz' && LC_ALL=C sort -k1,1 -k2,2n 'a.bed' | bgzip > 'a.bed.bgz' && tabix -p bed 'a.bed.bgz'");
    expect(cmd(FIX.tooLarge('a.vcf.gz','vcf'))).toBe("bcftools sort -Oz -o 'a.vcf.bgz' 'a.vcf.gz' && tabix -p vcf 'a.vcf.bgz'");
    expect(cmd(FIX.tooLarge('a.gff3.gz','gff3')).startsWith("gzip -dk 'a.gff3.gz' && (grep '^#' 'a.gff3';")).toBe(true);
  });
  it('the contig command keeps a placeholder and guesses no name',()=>{
    expect(FIX.contig('chr17','calls.vcf.gz')).toBe("Add the name this file uses for chr17 to the assembly aliases:\nassembly: { aliases: { chr17: ['<contig name in calls.vcf.gz>'] } }");
    expect(cmd(FIX.contig('chr17','calls.vcf.gz',true))).toBe('chr17\t<contig name in calls.vcf.gz>');
    const e=noContig('chr17','https://h.test/d/calls.vcf.gz?sig=secret',['1','2','3','X','Y','MT']);
    expect(e.message).toBe('No contig named chr17. calls.vcf.gz starts with contigs 1, 2, 3, X, Y.');
    for(const n of ['1','2','3','X','Y'])expect(cmd(e.fix)).not.toMatch(new RegExp(`'${n}'`));
    expect(e.message+e.fix).not.toContain('secret');
  });
  it('names inputs',()=>{
    expect(fileName('https://h.test/a/b%20c.bam?x=1#y')).toBe('b c.bam');expect(fileName(new URL('https://h.test/d/'))).toBe('d');expect(fileName('%E0%A4%A.bam')).toBe('%E0%A4%A.bam');
    expect(fileName(new File([],'x.bed'))).toBe('x.bed');expect(fileName(new Uint8Array(1))).toBe('<file>');expect(fileName(null)).toBe('<file>');
    expect([5,2048,1.4*1048576,212*1048576,4.1*1073741824].map(sizeText)).toEqual(['5 bytes','2 KiB','1.4 MiB','212 MiB','4.1 GiB']);
  });
  it('a long line of a plain file gets the sed command',async()=>{
    const big='x'.repeat(16*1048576+1),mk=(n:string)=>new TabixFile(new File(['chr1\t0\t1\n'+big+'\n'],n),undefined,{format:'bed'}).names().catch(e=>e);
    expect((await mk('long.bed')).fix).toBe("Look at the line:\nsed -n '2p' 'long.bed'");
    expect((await mk('long.bed.gz')).fix).toBe(FIX.format);
  });
});
it('gives a BEDPE file tabix -p bed and the BED command when too large',()=>{
  expect(cmd(FIX.noIndex('a.bedpe.gz','bedpe'))).toBe("tabix -p bed 'a.bedpe.gz'");
  expect(FIX.tooLarge('a.bedpe','bedpe')).toBe("Compress and index it:\nLC_ALL=C sort -k1,1 -k2,2n 'a.bedpe' | bgzip > 'a.bedpe.gz' && tabix -p bed 'a.bedpe.gz'");
  expect(FIX.tooLarge('a.bedpe','bedpe')).toBe(FIX.tooLarge('a.bedpe','bed'));
});
