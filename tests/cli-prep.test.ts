// @vitest-environment node
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {describe,expect,it} from 'vitest';
import {CMDS,run} from '../src/browser-cli/main';
import {OPTS} from '../src/browser-cli/prep';
const FX='tests/fixtures/browser/r2a/',tmp=mkdtempSync(join(tmpdir(),'cli-prep-')),td=new TextDecoder();
let k=0;
const dir=()=>{const d=join(tmp,`t${k++}`);mkdirSync(d);return d;};
const go=async(cwd:string,a:string[])=>{const o:string[]=[],e:string[]=[],c=await run(['prep',...a],{out:s=>{o.push(s);},err:s=>{e.push(s);},cwd});return {c,o:o.join(''),e:e.join('')};};
const cp=(d:string,n:string,as=n)=>{copyFileSync(FX+n,join(d,as));return as;};
const ls=(d:string)=>readdirSync(d).sort();
describe('prep',()=>{
  it('registers prep and exports its options',()=>{expect(CMDS.prep).toBeTypeOf('function');expect(Object.keys(OPTS).sort()).toEqual(['bgz','chrom-sizes','csi','force','format','max-bytes','name-attrs','no-names','out']);});
  it('writes data, index and names with no flags',async()=>{
    const d=dir();cp(d,'unsorted.gff3');cp(d,'unsorted.vcf');const r=await go(d,['-o','out','unsorted.gff3','unsorted.vcf']);
    expect(r.c).toBe(0);expect(ls(join(d,'out'))).toEqual(['browser.json','names.tsv.bgz','names.tsv.bgz.idx','unsorted.gff3.gz','unsorted.gff3.gz.tbi','unsorted.vcf.gz','unsorted.vcf.gz.tbi']);
    const want={names:'names.tsv.bgz',tracks:['unsorted.gff3.gz','unsorted.vcf.gz']},f=readFileSync(join(d,'out/browser.json'),'utf8');
    expect(JSON.parse(r.o)).toEqual(want);expect(JSON.parse(f)).toEqual(want);expect(r.o).toBe(f);expect(f).toBe(JSON.stringify(want,null,2)+'\n');
    const g=gunzipSync(readFileSync(join(d,'out/unsorted.gff3.gz'))).toString();expect(g.startsWith('##gff-version 3\n')).toBe(true);
  });
  it('prints next steps on stderr',async()=>{
    const d=dir();cp(d,'unsorted.gff3');cp(d,'unsorted.vcf');const r=await go(d,['-o','out','unsorted.gff3','unsorted.vcf']),all=r.e.trim().split('\n'),l=all.slice(all.findIndex(x=>x.startsWith('wrote ')));
    expect(l[0]).toMatch(/^wrote unsorted\.gff3\.gz \([\d,]+ records, [\d,]+ bytes\) and unsorted\.gff3\.gz\.tbi$/);expect(l[1]).toMatch(/^wrote unsorted\.vcf\.gz \(/);
    expect(l.filter(x=>x.startsWith('wrote ')).length).toBe(3);
    expect(l.slice(-2)).toEqual(['Upload the files in out/ to one folder on your host.','genome-browser check --config out/browser.json --base https://<your-host>/<folder>/']);
  });
  it('writes CSI for long contigs and with --csi',async()=>{
    const d=dir();cp(d,'long.vcf');cp(d,'unsorted.vcf');
    expect((await go(d,['-o','a','long.vcf'])).c).toBe(0);expect(ls(join(d,'a'))).toContain('long.vcf.gz.csi');expect(ls(join(d,'a'))).not.toContain('long.vcf.gz.tbi');
    expect((await go(d,['-o','b','--csi','unsorted.vcf'])).c).toBe(0);expect(ls(join(d,'b'))).toContain('unsorted.vcf.gz.csi');
    expect(JSON.parse(readFileSync(join(d,'a/browser.json'),'utf8'))).toEqual({tracks:['long.vcf.gz']});
  });
  it('--bgz writes .bgz names into the files and into column 7',async()=>{
    const d=dir();cp(d,'unsorted.gff3');const r=await go(d,['-o','out','--bgz','unsorted.gff3']);expect(r.c).toBe(0);
    expect(ls(join(d,'out'))).toEqual(['browser.json','names.tsv.bgz','names.tsv.bgz.idx','unsorted.gff3.bgz','unsorted.gff3.bgz.tbi']);
    expect(JSON.parse(r.o).tracks).toEqual(['unsorted.gff3.bgz']);
    const rows=gunzipSync(readFileSync(join(d,'out/names.tsv.bgz'))).toString().trim().split('\n').map(l=>l.split('\t'));expect(rows.length).toBeGreaterThan(0);for(const x of rows)expect(x[6]).toBe('unsorted.gff3.bgz');
  });
  it('--no-names writes no names file, and BGZF input of other formats writes none either',async()=>{
    const d=dir();cp(d,'unsorted.gff3');cp(d,'unsorted.vcf');cp(d,'unsorted.bedgraph');
    let r=await go(d,['-o','a','--no-names','unsorted.gff3']);expect(r.c).toBe(0);expect(ls(join(d,'a')).some(n=>n.startsWith('names'))).toBe(false);expect(JSON.parse(r.o)).toEqual({tracks:['unsorted.gff3.gz']});
    r=await go(d,['-o','b','unsorted.vcf','unsorted.bedgraph']);expect(r.c).toBe(0);expect(ls(join(d,'b')).some(n=>n.startsWith('names'))).toBe(false);expect(JSON.parse(r.o).names).toBeUndefined();
  });
  it('--name-attrs picks the attributes and --format names a format',async()=>{
    const d=dir();cp(d,'noheader.txt');const r=await go(d,['-o','out','--format','gff3','--name-attrs','ID','noheader.txt']);expect(r.c).toBe(0);expect(ls(join(d,'out'))).toContain('noheader.gff3.gz');
    expect(JSON.parse(r.o).tracks).toEqual(['noheader.gff3.gz']);
  });
  it('refuses to overwrite without --force',async()=>{
    const d=dir();cp(d,'unsorted.gff3');expect((await go(d,['-o','out','unsorted.gff3'])).c).toBe(0);
    const before=readFileSync(join(d,'out/unsorted.gff3.gz')),r=await go(d,['-o','out','unsorted.gff3']);
    expect(r.c).toBe(1);expect(r.e).toContain('genome-browser: ');expect(r.e).toContain('out/unsorted.gff3.gz: the file exists');expect(r.e).toContain('--force');expect(readFileSync(join(d,'out/unsorted.gff3.gz')).equals(before)).toBe(true);
    expect((await go(d,['-o','out','--force','unsorted.gff3'])).c).toBe(0);
  });
  it('refuses 2 inputs with the same output name before writing anything',async()=>{
    const d=dir();cp(d,'unsorted.gff3');mkdirSync(join(d,'s'));cp(join(d,'s'),'unsorted.gff3');// distinct paths, one name
    const r=await go(d,['-o','out','unsorted.gff3','s/unsorted.gff3']);
    expect(r.c).toBe(1);expect(r.e).toContain('both write this file');expect(existsSync(join(d,'out'))?ls(join(d,'out')):[]).toEqual([]);
  });
  it('refuses an output equal to an input',async()=>{
    const d=dir();mkdirSync(join(d,'out'));copyFileSync(FX+'multi.gff3.gz',join(d,'out/multi.gff3.gz'));
    const r=await go(d,['-o','out','--force','out/multi.gff3.gz']);expect(r.c).toBe(1);expect(r.e).toContain('out/multi.gff3.gz: the output file is also an input file');
  });
  it('leaves no temp file or output after an input error',async()=>{
    const d=dir();cp(d,'unsorted.gff3');writeFileSync(join(d,'bad.bed'),'chr1\tx\t5\n');mkdirSync(join(d,'out'));const before=ls(join(d,'out'));
    const r=await go(d,['-o','out','unsorted.gff3','bad.bed']);expect(r.c).toBe(1);expect(ls(join(d,'out'))).toEqual(before);
  });
  it('removes every temp file when the write phase fails',async()=>{
    const d=dir();cp(d,'unsorted.gff3');cp(d,'unsorted.vcf');mkdirSync(join(d,'out/unsorted.vcf.gz.tbi'),{recursive:true});writeFileSync(join(d,'out/unsorted.vcf.gz.tbi/keep'),'x');
    const r=await go(d,['-o','out','--force','unsorted.gff3','unsorted.vcf']);
    expect(r.c).toBe(1);expect(r.e).toContain('unsorted.vcf.gz.tbi');expect(ls(join(d,'out')).filter(n=>n.includes('.tmp-'))).toEqual([]);
    expect(existsSync(join(d,'out/browser.json'))).toBe(false);expect(existsSync(join(d,'out/names.tsv.bgz'))).toBe(false);
  });
  it('names a missing input, a missing -o and a bad option',async()=>{
    const d=dir();let r=await go(d,['-o','out','nope.gff3']);expect(r.c).toBe(1);expect(r.e).toContain('no such file');
    r=await go(d,['unsorted.gff3']);expect(r.c).toBe(1);expect(r.e).toContain('output folder');
    r=await go(d,['-o','out']);expect(r.c).toBe(1);expect(r.e).toContain('no input file');
    r=await go(d,['-o','out','--nope','x']);expect(r.c).toBe(1);expect(r.e).toContain('--help');
    r=await go(d,['-o','out','--max-bytes','x','y']);expect(r.c).toBe(1);expect(r.e).toContain('--max-bytes');
  });
  it('rejects a bad input before it reads any file',async()=>{
    const tmp=dir();writeFileSync(join(tmp,'test.cram'),'x');
    const cram=await go(tmp,['-o','out','test.cram']);
    expect(cram.c).toBe(1);expect(cram.e).toContain('matching assembly sequence');expect(cram.e).toContain('samtools index test.cram');
    const d=dir();cp(d,'unsorted.gff3');writeFileSync(join(d,'reads.bam'),'x');const r=await go(d,['-o','o7','unsorted.gff3','reads.bam']);
    expect(r.c).toBe(1);expect(r.e).toContain('reads.bam: bam loads in the browser without prep');expect(r.e).toContain('samtools index reads.bam');expect(existsSync(join(d,'o7'))).toBe(false);
    const q=await go(d,['-o','o8','--format','xyz','unsorted.gff3']);expect(q.c).toBe(1);expect(q.e).toContain('xyz: not a format prep reads');
  });
  it('names a folder input with the typed -o and folder',async()=>{
    const d=dir();mkdirSync(join(d,'data dir'));const r=await go(d,['-o','my out','data dir']);expect(r.c).toBe(1);expect(r.e).toContain("genome-browser prep -o 'my out' 'data dir'/<file>");
  });
  it('writes no names files and no names key when there are no names',async()=>{
    const d=dir();writeFileSync(join(d,'r.bed'),'chr1\t1\t5\nchr1\t9\t12\n');let r=await go(d,['-o','out','r.bed']);
    expect(r.c).toBe(0);expect(ls(join(d,'out'))).toEqual(['browser.json','r.bed.gz','r.bed.gz.tbi']);expect(JSON.parse(r.o)).toEqual({tracks:['r.bed.gz']});expect(r.e).toContain('no gene names found');
    cp(d,'unsorted.gff3');r=await go(d,['-o','o2','--name-attrs','Nothing','unsorted.gff3']);
    expect(r.c).toBe(0);expect(r.e).toContain('no gene names found');expect(ls(join(d,'o2'))).not.toContain('names.tsv.bgz');
  });
  it('--max-bytes stops a large input',async()=>{
    const d=dir();cp(d,'unsorted.gff3');const r=await go(d,['-o','out','--max-bytes','50','unsorted.gff3']);expect(r.c).toBe(1);expect(r.e).toContain('--max-bytes');
  });
  it('prints dropped-line warnings on stderr',async()=>{
    const d=dir();cp(d,'unsorted.bed');const r=await go(d,['-o','out','unsorted.bed']);expect(r.c).toBe(0);expect(r.e).toContain('dropped 1 line (track lines)');
  });
  it('is deterministic',async()=>{
    const d=dir();cp(d,'unsorted.gff3');cp(d,'unsorted.vcf');const a=['unsorted.gff3','unsorted.vcf'];
    await go(d,['-o','a',...a]);await go(d,['-o','b',...a]);
    for(const n of ls(join(d,'a')))expect(readFileSync(join(d,'a',n)).equals(readFileSync(join(d,'b',n))),n).toBe(true);
    expect(ls(join(d,'a'))).toEqual(ls(join(d,'b')));expect(td.decode(readFileSync(join(d,'a/names.tsv.bgz.idx'))).startsWith('#gb-names\t1\t')).toBe(true);
  });
  it('handles 300,000 names without overflowing the call stack',async()=>{
    const d=dir(),n=300000;let t='##gff-version 3\n';for(let i=0;i<n;i++)t+=`chr1\ts\tgene\t${i*10+1}\t${i*10+5}\t.\t+\t.\tID=g${i};Name=N${i}\n`;
    writeFileSync(join(d,'big.gff3'),t);const r=await go(d,['-o','out','big.gff3']);expect(r.c,r.e.slice(0,300)).toBe(0);expect(r.e).toContain('600,000 names');
  },120000);
  it('--force with a CSI index removes the old TBI, and the reverse',async()=>{
    const d=dir();cp(d,'unsorted.vcf');expect((await go(d,['-o','out','unsorted.vcf'])).c).toBe(0);expect(ls(join(d,'out'))).toContain('unsorted.vcf.gz.tbi');
    let r=await go(d,['-o','out','--csi','unsorted.vcf']);expect(r.c).toBe(1);expect(r.e).toContain('out/unsorted.vcf.gz.tbi: the file exists');
    expect(ls(join(d,'out'))).not.toContain('unsorted.vcf.gz.csi');
    r=await go(d,['-o','out','--csi','--force','unsorted.vcf']);expect(r.c).toBe(0);expect(ls(join(d,'out'))).toContain('unsorted.vcf.gz.csi');expect(ls(join(d,'out'))).not.toContain('unsorted.vcf.gz.tbi');
    r=await go(d,['-o','out','unsorted.vcf']);expect(r.c).toBe(1);expect(r.e).toContain('out/unsorted.vcf.gz.csi: the file exists');
    r=await go(d,['-o','out','--force','unsorted.vcf']);expect(r.c).toBe(0);expect(ls(join(d,'out'))).toContain('unsorted.vcf.gz.tbi');expect(ls(join(d,'out'))).not.toContain('unsorted.vcf.gz.csi');
  });
  it('commands in messages use the input path and the -o value as typed, quoted',async()=>{
    const d=dir();mkdirSync(join(d,'data'));copyFileSync(FX+'noheader.txt',join(d,'data/noheader.txt'));
    let r=await go(d,['-o','my out','data/noheader.txt']);expect(r.c).toBe(1);expect(r.e).toContain("genome-browser prep --format gff3 -o 'my out' data/noheader.txt");
    writeFileSync(join(d,'data/bad.bed'),'chr1\tx\t5\n');r=await go(d,['-o','out','data/bad.bed']);expect(r.e).toContain("sed -n '1p' 'data/bad.bed'");expect(r.e).toContain('data/bad.bed line 1');
    r=await go(d,['-o','out','data/nope.bed']);expect(r.e).toContain('ls -l data/nope.bed');expect(r.e).not.toContain(d);
    cp(d,'unsorted.gff3');r=await go(d,['-o','my out','unsorted.gff3']);expect(r.c).toBe(0);expect(r.e).toContain("--config 'my out/browser.json'");
  });
});
