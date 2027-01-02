import {describe,expect,it} from 'vitest';
import {M,fmt} from '../src/browser-cli/msg';
import {MSG} from '../src/browser/msgs';
import {SKIP} from '../src/browser/jbrowse';
import {FIX} from '../src/formats/errors';
import type {Msg} from '../src/browser/msg';
const U='https://data.example.org/genes.gff3.gz?sig=a',F='data/genes.gff3',I='genes.tsv.bgz.idx';
/** Sample arguments for every message; [args, text that `what` must contain]. */
const CLI:Record<string,[any[],string]>={
  notCommand:[['frob'],'frob'],format:[['bam','out',F],F],needFormat:[[F],F],line:[[F,12,'has 3 columns, not 9'],F],tooLarge:[[F,2147483648,'gff3'],F],dropped:[[F,'### lines',3],F],noFile:[[F],F],noRead:[[F,'EACCES'],F],badGzip:[[F,'unexpected end'],F],
  option:[['prep',{message:"Unknown option '--frob'"}],'--frob'],needOut:[[],'-o'],needInput:[[],'prep'],maxBytes:[['abc'],'abc'],exists:[['out/genes.gff3.gz'],'out/genes.gff3.gz'],sameOut:[['out/a.gz','a/x.gff3','b/x.gff3'],'out/a.gz'],sameIn:[[F],F],cantWrite:[['out/a.gz','EACCES'],'out/a.gz'],
  ckWhole:[[U,1000],U],ckBig:[[U,1e9],U],ckRange:[[U,'answers 200 to a Range request'],U],ckRedirect:[[U,302,'https://other.example.org/x'],U],ckHttp:[[U,403],U],ckNet:[[U,'ENOTFOUND'],U],ckOrigin:[[U,'https://app.example.org','https://x.example.org'],U],ckExpose:[[U],U],ckStar:[[U],U],ckEnc:[[U,'gzip'],U],ckGzip:[[U,false],U],ckNoSamples:[['https://data.example.org/a.vcf.gz'],'a.vcf.gz'],ckNoGT:[['https://data.example.org/a.vcf.gz'],'a.vcf.gz'],ckBam:[['https://data.example.org/a.bam'],'a.bam'],ckMagic:[[U,'BAM'],U],ckUnknown:[['https://data.example.org/a.xyz'],'a.xyz'],ckPre:[[U,['Range','Authorization'],false],U],ckIndex:[[U,'gff3',false],U],ckIdx:[['https://data.example.org/names.tsv.bgz.idx'],'names.tsv.bgz.idx'],ckIdxHtml:[[U,'https://data.example.org/names.tsv.bgz.idx'],U],ckRel:[['genes.gff3.gz'],'genes.gff3.gz'],ckLocal:[[F,'EACCES'],F],ckPreOrigin:[[U,'https://app.example.org',undefined,['range','authorization']],U],ckPlain:[[U,'bed',7e7],U],ckBadUrl:[['//[bad/a.bam'],'a.bam'],ckSigned:[[U,false,'bed'],U],ckNone:[[],'check'],ckHeader:[[],'-H'],ckOrig:[['ftp://x'],'ftp://x'],ckConfig:[['browser.json','is not valid JSON at position 4',false],'browser.json'],ckBase:[['ftp://x'],'ftp://x'],ckScheme:[['file:///a/b.bam'],'file:///a/b.bam'],ckUserinfo:[['https://u:p@data.example.org/a.bam'],'a.bam'],ckCfgBig:[['browser.json'],'browser.json'],
  ckVersion:[[F],F],ckReference:[[],'assembly'],lengths:[[],'assembly'],sizes:[[F],F],imConflict:[[F,true],F],imNone:[[],'import'],imUserinfo:[['https://data.example.org/jb/config.json'],'config.json'],imSlash:[['https://cdn.example.org/jb','jb'],'https://cdn.example.org/jb'],badName:[['a\tb.bed'],'a\\u0009b.bed'],imMany:[['config.json'],'config.json'],imBase:[['ftp://x'],'ftp://x'],imRedirect:[['https://x.example.org/config.json','https://y.example.org/config.json',301],'config.json'],imTimeout:[['https://x.example.org/config.json'],'config.json'],ckAuth:[['https://o.example.org',U],'https://o.example.org'],imBig:[['config.json'],'config.json'],imNothing:[['config.json'],'import'],imWrite:[['out/browser.json','EACCES'],'out/browser.json']
};
const BRO:Record<string,[any[],string] >={hicFailure:[['version'],'Hi-C'],cramFailure:[['digest'],'CRAM'],badIdx:[[7,'has 2 columns instead of 3',I],I],idxHtml:[[I,'https://data.example.org/'+I],I],namesUnavailable:[['genes.tsv.bgz','the index lists 0 names'],'genes.tsv.bgz'],namesAlone:[[I],I],badKey:[['tracks[0].frames',5,'0, 3 or 6',"frames: 3"],'tracks[0].frames'],badLocus:[['highlights[1]','chr1'],'highlights[1]'],manyHighlights:[[101],'highlights'],unknownLocus:[['highlights[0]','nope:100-200'],'highlights[0]'],cytobandRow:[['cytoBand.txt',3,2,'start and end must be whole numbers, the end at or above the start; rows skipped: 2'],'cytoBand.txt line 3 column 2'],cytobandRead:[['cytoBand.txt','the gzip stream ends early'],'cytoBand.txt'],cytobandNone:[['cytoBand.txt','chrZ'],'cytoBand.txt'],metaRead:[['tracks.tsv','the file has no header line'],'tracks.tsv'],metaLine:[['tracks.tsv',4,'the row has no track id in column 1, so it is skipped'],'tracks.tsv line 4'],saCut:[['chr1:20,031'],'chr1:20,031'],modsCut:[['chr1:20,031'],'chr1:20,031'],modsBad:[['mods.bam',5,'MN is 21 and SEQ holds 20 bases'],'mods.bam'],bedpeBad:[['svs.bedpe',2,'fewer than 6 columns',7],'2 rows of svs.bedpe'],gtNone:[['cohort.vcf.gz'],'Genotypes of cohort.vcf.gz'],gtCap:[['cohort.vcf.gz',18000000,8,5],'Genotypes of cohort.vcf.gz'],gtSvg:[['cohort.vcf.gz',2000000],'Genotypes of cohort.vcf.gz'],manySources:[['tracks[0].sources',65],'tracks[0].sources'],sourceFormat:[['sources[2]','bam'],'sources[2]'],layoutForced:[['tracks[0].layout','stacked',50],'tracks[0].layout'],sourceFailed:[['Set 1',3,'c.bw',{message:'Not a BigWig file: the magic number is 0x0',fix:FIX.http('https://data.example.org/c.bw')}],'Set 1 source 3 (c.bw)'],sourcesMissing:[['Set 1',['a.bw','b.bw','c.bw','d.bw']],'Choose file'],panelLoad:[['Track selector','Failed to fetch dynamically imported module'],'Track selector'],splitFull:[[8],'Open mate'],splitSingle:[['sgl1'],'Open mate'],splitContig:[['ctgZ'],'Open mate'],splitShown:[['bnd1',2,3,'chrA:1-1,000'],'Open mate'],splitNone:[[],'Open mate'],splitNarrow:[[3,250],'Open mate'],splitLong:[[8,2407],'Open mate']};
const BAD=/[–—]|\b(significant|robust|comprehensive|leverage|scoped|precisely|buildable|seamless|simply|just|easy|powerful)\b/i;
const CMD=/^(genome-browser|samtools|tabix|bgzip|bcftools|gzip|sed|sort|grep|cat|curl|ls|chmod|mv|mkdir|npm|LC_ALL=C)\b|^\(/;
const CFG=/^[\w.\[\]'"-]+\s*[:=]\s*\S|^[\w-]+: \S|^[{"]/;
const ONE=new Set<string>([FIX.format,FIX.query]);
const check=(m:Msg,w:string)=>{
  const all=`${m.what}\n${m.cause}\n${m.fix}`;expect(all).not.toMatch(BAD);
  expect(m.what).toContain(w);expect(['failed','invalid','error']).not.toContain(m.cause.trim().toLowerCase());expect(m.cause.trim().split(/\s+/).length).toBeGreaterThanOrEqual(3);
  if(ONE.has(m.fix))return;
  const ls=m.fix.split('\n');expect(ls[0]).toMatch(/^[A-Z].*:$/);expect(ls.slice(1).some(l=>CMD.test(l)||CFG.test(l)),m.fix).toBe(true);
};
describe('message audit',()=>{
  it('has a sample for every message',()=>{expect(Object.keys(CLI).sort()).toEqual(Object.keys(M).sort());expect(Object.keys(BRO).sort()).toEqual(Object.keys(MSG).sort());});
  for(const [k,[a,w]] of Object.entries(CLI))it(`CLI ${k}`,()=>{check(M[k](...a),w);expect(fmt(M[k](...a))).not.toMatch(BAD);});
  for(const [k,[a,w]] of Object.entries(BRO))it(`browser ${k}`,()=>check(MSG[k](...a),w));
  it('checks variants',()=>{check(M.ckConfig('https://x.example.org/c.json','answers with status 404',true),'c.json');check(M.noRead(F,'EISDIR'),F);check(M.noRead(F,'ENOTDIR'),F);check(M.line(F+'.gz',4,'has 3 columns',true),F);check(M.dropped(F+'.gz','### lines',3,true),F);check(M.badName('a\nb.bed'),'a\\u000ab.bed');check(M.format('xyz','out',F),F);check(M.ckLocal(F,'EISDIR'),F);check(M.ckIndex(U,undefined,true),U);});
  it('prints the first bad BEDPE row through gzip -dc for a gzip file, and gives no command without a line',()=>{
    const P='Each row needs chrom1, start1, end1, chrom2, start2, end2, tab-separated, with -1 for an unknown position.';
    for(const [f,c] of [['svs.bedpe',"sed -n '9p' 'svs.bedpe'"],['svs.bedpe.gz',"gzip -dc 'svs.bedpe.gz' | sed -n '9p'"],['svs.BEDPE.BGZ',"gzip -dc 'svs.BEDPE.BGZ' | sed -n '9p'"]]){
      const m=MSG.bedpeBad(f,2,'fewer than 6 columns',9);check(m,f);expect(m.fix).toBe(`${P} This prints the first one:\n${c}`);
    }
    const m=MSG.bedpeBad('svs.bedpe.gz',2,'fewer than 6 columns');expect(m.fix).toBe(P);expect(`${m.what}\n${m.cause}\n${m.fix}`).not.toMatch(BAD);
  });
  const ACT=/^(add|check|convert|keep|list|load|name|open|pass|pick|run|set|split|upload|use)\b/;
  for(const [k,r] of Object.entries(SKIP))it(`skip ${k}`,()=>{expect(r).not.toMatch(BAD);if(k!=='columnNames')expect(r.split(/;\s*/).pop()!,r).toMatch(ACT);});
});
