// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {run} from '../src/browser-cli/main';
import {HELP_OPT,M,helpText} from '../src/browser-cli/msg';
import {OPTS} from '../src/browser-cli/prep';
import {MSG} from '../src/browser/msgs';
import {parseIdx} from '../src/browser/names-index';
const io=()=>{const o:string[]=[],e:string[]=[];return {o,e,io:{out:(s:string)=>{o.push(s);},err:(s:string)=>{e.push(s);},cwd:'/'}};};
const CMD=/^(genome-browser|samtools|tabix|bgzip|bcftools|gzip|sed|sort|grep|cat|curl|ls|chmod|mv|mkdir|npm|python3|Access-Control-|\{|LC_ALL=C|"\w+": |\()/,BAN=/[–—]|\b(significant|robust|comprehensive|leverage|scoped|precisely|buildable|seamless|simply|just|easy|powerful)\b/i;
const ERR=(code:string,message:string)=>({code,message});
const SAMPLES:Record<string,any[][]>={
  notCommand:[['frob']],format:[['x'],['x','out dir'],['bam','out','a.bam'],['fasta','out','a.fa'],['bigwig','out','a.bw'],['bigbed','out','a.bb'],['twobit','out','a.2bit'],['gtf9','out','a.txt']],needFormat:[['a b']],line:[['a.gff3',3,'cause']],
  tooLarge:[['a.gff3',10,'gff3'],['a.gtf.gz',10,'gtf'],['a.bed',10,'bed'],['a.bedgraph',10,'bedgraph'],['a.vcf.gz',10,'vcf']],
  dropped:[['a.gff3','### lines',2],['a.gff3','##FASTA section',1],['a.bed','track lines',1],['a.bed','browser lines',3]],
  noFile:[['a.gff3']],noRead:[['a.gff3','EACCES'],['d','EISDIR'],['my dir/','EISDIR','my out']],badGzip:[['a.gz','unexpected end']],
  option:[['prep',ERR('ERR_PARSE_ARGS_UNKNOWN_OPTION',"Unknown option '--zz'. To specify")],['prep',ERR('ERR_PARSE_ARGS_INVALID_OPTION_VALUE',"Option '-o, --out <value>' argument missing")],['prep',ERR('ERR_PARSE_ARGS_INVALID_OPTION_VALUE',"Option '-o, --out <value>' argument is ambiguous.\nDid you forget to specify the option argument for '-o, --out <value>'?\nTo specify an option argument starting with a dash use '--out=-XYZ'.")]],
  needOut:[[]],needInput:[[]],maxBytes:[['x']],exists:[['out/a.gz']],sameOut:[['out/a.gz','a/a.gff3','b/a.gff3'],['out/a.gz','a.gff3','b/a.gff3']],sameIn:[['out/a.gz']],cantWrite:[['out/a.gz','ENOSPC']],
  ckVersion:[['reads.cram']],ckReference:[[]],imConflict:[['out.json',true],['out.json',false]],sizes:[['ref.sizes']],lengths:[[],[true]],imNone:[[]],imUserinfo:[['http://h.org/c.json']],imSlash:[['http://h.org/jb','jb']],badName:[['a\tb.bed'],['c\nd.bed']],imMany:[['b.json'],['dir/b']],imBase:[['x']],imBig:[['c.json'],['http://h/c.json']],ckBase:[['out/'],['']],ckIdxHtml:[['http://h.org/n.tsv.bgz','http://h.org/n.tsv.bgz.idx']],ckScheme:[['C:\\x\\a.bw'],['ftp://h.org/a.bw']],ckUserinfo:[['http://h/a.bw']],ckCfgBig:[['c.json'],['http://h/c.json']],imRedirect:[['http://h/c.json','http://h/d.json',302]],imTimeout:[['http://h/c.json']],ckAuth:[['http://h:80','http://h/a.bed.gz']],imNothing:[['c.json']],imWrite:[['out/o.json','EACCES']],
  ckWhole:[['http://h/a.gz',100],['http://h/a.gz']],ckBig:[['http://h/a.gz',7e7]],ckRange:[['http://h/a.gz','why']],ckRedirect:[['http://h/a.gz',302,'/b.gz'],['http://h/a.gz',301]],ckHttp:[['http://h/a.gz',404]],ckNet:[['http://h/a.gz','ECONNREFUSED']],
  ckOrigin:[['http://h/a.gz','https://example.com'],['http://h/a.gz','https://example.com','https://o.org']],ckExpose:[['http://h/a.gz']],ckStar:[['http://h/a.gz']],ckEnc:[['http://h/a.gz','gzip']],ckGzip:[['http://h/a.gz',false],['http://h/a.gz',true]],ckNoSamples:[['http://h/a.vcf.gz']],ckNoGT:[['http://h/a.vcf.gz']],ckBam:[['http://h/a.bam']],ckMagic:[['http://h/a.bw','BigWig'],['/abs/x.bw','BigWig']],
  ckUnknown:[['http://h/a.xyz']],ckPre:[['http://h/a.gz',['range'],false],['http://h/a.gz',['range','authorization'],true]],ckIndex:[['http://h/a.bed.gz','bed',false],['http://h/a.bam','bam',true],['http://h/a.fa','fasta',true],['http://h/a.vcf.gz','vcf',false],['http://h/a.gff3.gz','gff3',true],['http://h/a.fa','fasta',false,true]],ckIdx:[['http://h/names.tsv.bgz']],ckRel:[['t.bed.gz']],ckLocal:[['a b.gz'],['a','EISDIR'],['a','EACCES'],['a','EIO']],
  ckPreOrigin:[['http://h/a.gz','https://example.com',undefined,['range']],['http://h/a.gz','https://example.com','https://o.org',['range']]],ckPlain:[['http://h/a.bed','bed',7e7],['http://h/s.txt',undefined,7e7]],ckBadUrl:[['//[bad/a.bam']],ckSigned:[['http://h/a.bed.gz?s=1',false,'bed'],['http://h/n.tsv.bgz?s=1',true,undefined],['http://h/a.bam?s=1',false,'bam'],['http://h/a.fa?s=1',false,'fasta']],ckNone:[[]],ckHeader:[[]],ckOrig:[['ftp']],ckConfig:[['a.json','is not a JSON object',false],['http://h/a.json','answers with status 404',true]]
};
const shape=(m:{what:string;cause:string;fix:string})=>{
  const l=m.fix.split('\n');expect(m.what).not.toBe('');expect(m.cause).not.toBe('');
  expect(l[0].endsWith(':')).toBe(true);expect(l.length).toBeGreaterThan(1);
  expect(l.slice(1).some(x=>CMD.test(x))).toBe(true);expect(JSON.stringify(m)).not.toMatch(BAN);
};
describe('cli help',()=>{
  it('prep -h and prep --help print one line per flag and 2 examples with exit 0',async()=>{
    for(const f of ['-h','--help']){
      const t=io();expect(await run(['prep',f],t.io)).toBe(0);expect(t.e).toEqual([]);const h=t.o.join('');
      for(const k of Object.keys(OPTS))expect(h).toContain(`--${k}`);
      expect(h).toContain('-o, --out <folder>');expect(h).toContain('-h, --help');expect(h).toContain('--max-bytes <bytes>');
      expect(h.split('\n').filter(l=>l.trim().startsWith('genome-browser prep'))).toHaveLength(2);expect(h).not.toMatch(BAN);
    }
  });
  it('prep --help works with other arguments and writes no files',async()=>{const t=io();expect(await run(['prep','--force','--help','x'],t.io)).toBe(0);expect(t.o.join('')).toContain('Usage: genome-browser prep');});
  it('the main help points to every command help and aligns the option rows',async()=>{
    const t=io();await run(['--help'],t.io);const h=t.o.join('');expect(h).toContain('Run genome-browser <command> --help to list its options.');
    const c=['-h, --help','--debug'].map(x=>h.split('\n').find(l=>l.includes(x))!);expect(c[0].indexOf('print')).toBe(c[1].indexOf('print'));
  });
  it('a magic message reads a local path with cat and head and a URL with curl; imBig on a URL uses curl',()=>{
    expect(M.ckMagic('/abs/x.bw','BigWig').fix).toContain("cat /abs/x.bw | head -c 16 | xxd");expect(M.ckMagic('/abs/x.bw','BigWig').fix).not.toContain('curl');
    expect(M.ckMagic('http://h/a.bw','BigWig').fix).toContain('curl -s -r 0-15');expect(M.imBig('http://h/c.json').fix).toContain('curl -sI');expect(M.imBig('c.json').fix).toContain('ls -l c.json');
  });
  it('an unknown option puts its name in what and shows prep --help',async()=>{
    const t=io();expect(await run(['prep','--zz','-o','out','x'],t.io)).toBe(1);const e=t.e.join('');
    expect(e).toContain('genome-browser: --zz: not an option of prep');expect(e).toContain('genome-browser prep --help');expect(e).not.toContain('To specify a positional');
  });
  it('a missing value and a flag with a value name the option',async()=>{
    let t=io();await run(['prep','-o'],t.io);expect(t.e.join('')).toContain('-o, --out: needs a value');
    t=io();await run(['prep','--force=1','-o','out','x'],t.io);expect(t.e.join('')).toContain('--force: takes no value');
  });
  it('an ambiguous value names the option and keeps the cause on one line',async()=>{
    const t=io();expect(await run(['prep','-o','--force','x'],t.io)).toBe(1);const e=t.e.join('');
    expect(e.split('\n')[0]).toMatch(/^genome-browser: -o(, --out)?: needs a value; the next word starts with -$/);
  });
  it('format messages name the file and give the way to load formats the browser opens',()=>{
    expect(M.format('bam','out','a b.bam')).toEqual({what:'a b.bam',cause:'bam loads in the browser without prep',fix:"Leave it out of prep and index it:\nsamtools index 'a b.bam'"});
    expect(M.format('fasta','out','g.fa').fix).toContain('samtools faidx g.fa');
    for(const [k,f] of [['bigwig','a.bw'],['bigbed','a.bb'],['twobit','a.2bit']])expect(M.format(k,'out',f).fix).toBe(`Leave it out of prep and add it to the tracks of browser.json:\n"tracks": ["${f}"]`);
    expect(M.format('bam','out','a.bam').fix).not.toContain('--format gff3');
  });
  it('a folder input quotes -o and the folder as typed',()=>{expect(M.noRead('my dir/','EISDIR','my out').fix).toContain("genome-browser prep -o 'my out' 'my dir'/<file>");});
  it('helpText is generic: flags come from the options and descriptions',()=>{
    const h=helpText('check','Test a URL.',{base:{type:'string',short:'b'},json:{type:'boolean'}},{base:['url','base URL'],json:['','print JSON']},['genome-browser check u']);
    const s=helpText('check','Test a URL.',{header:{type:'string',short:'H'},json:{type:'boolean'}},{header:['header','request header',true],json:['','print JSON']},['x']);
    expect(s).toContain('-H <header>');expect(s).not.toContain('--header');
    expect(helpText('check','Test.',{header:{type:'string',short:'H'}},{header:['header','request header']},['x'])).toContain('-H, --header <header>');
    expect(h).toContain('-b, --base <url>  base URL');expect(h).toContain('    --json        print JSON');expect(h).toContain('-h, --help');expect(HELP_OPT.help.short).toBe('h');
  });
  it('every M entry has an instruction line ending in a colon, then a command, and passes the word rules',()=>{
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(M).sort());
    for(const [k,sets] of Object.entries(SAMPLES))for(const a of sets)shape(M[k](...a));
  });
  it('sameOut names a rename command and dropped a grep',()=>{
    expect(M.sameOut('out/a.gz','a/a.gff3','b/a.gff3').fix).toContain('mv b/a.gff3 b/a2.gff3');
    expect(M.dropped('a.bed','track lines',1).fix).toContain("grep -c '^track' a.bed");
  });
  it('idxHtml names the file and checks the host',()=>{
    const m=MSG.idxHtml('names.tsv.bgz.idx','https://h.test/names.tsv.bgz.idx?sig=a');shape(m);expect(m.what).toContain('names.tsv.bgz.idx');expect(m.cause).toContain('HTML page');expect(m.fix).toContain('Upload names.tsv.bgz.idx next to names.tsv.bgz,');expect(m.fix).toContain("curl -s -r 0-99 'https://h.test/names.tsv.bgz.idx?sig=a'");
    expect(MSG.badIdx(2,'why','a.idx').what).toBe('a.idx line 2');
  });
  it('MSG.badIdx carries the index text and the format code',()=>{
    expect(MSG.badIdx(3,'why')).toEqual({what:'name index line 3',cause:'why',fix:'Create the index again with prep, then upload both names files:\ngenome-browser prep -o out <file>'});
    shape(MSG.badIdx(3,'why'));
    try{parseIdx('bad');throw new Error('no');}catch(e:any){expect(e.code).toBe('format');expect(e.message).toBe('name index line 1: the first line is not "#gb-names", a version, a block count and a name count separated by tabs');expect(e.fix).toBe(MSG.badIdx(1,'x').fix);}
  });
});
