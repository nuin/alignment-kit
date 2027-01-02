// @vitest-environment node
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {OPTS,importCmd} from '../src/browser-cli/import';
import {run} from '../src/browser-cli/main';
import {resolveTrack} from '../src/browser/config';
import {SKIP,fromJBrowseConfig,orderConfig} from '../src/browser/jbrowse';
import type {TrackConfig} from '../src/browser/types';
const J=(n:string)=>JSON.parse(readFileSync(`tests/fixtures/browser/jbrowse/${n}.json`,'utf8')),imp=(n:string,o?:{assembly?:string;base?:string})=>fromJBrowseConfig(J(n),o);
const D='https://example.org/data/',BAN=/[–—]|\b(significant|robust|comprehensive|leverage|scoped|precisely|buildable|seamless|simply|just|easy|powerful)\b/i;
const trk=(r:ReturnType<typeof imp>,id:string)=>(r.config.tracks as TrackConfig[]).find(t=>t.id===id);
describe('assembly rows',()=>{
  it('BgzipFastaAdapter with refNameAlias gives sequence url, index, gzi and aliases',()=>{
    const r=imp('full');expect(r.config.assembly).toEqual({name:'hg38',sequence:{url:D+'ref.fa.gz',format:'fasta',index:D+'ref.fa.gz.fai',gzi:D+'ref.fa.gz.gzi'},aliases:D+'aliases.txt',cytobands:D+'cytoBand.txt.gz'});expect(r.skipped).toEqual([]);expect(r.notes).toEqual([]);
  });
  it('IndexedFastaAdapter gives url and index, and a refNameAliases uri',()=>{expect(imp('shorthand').config.assembly).toEqual({name:'hg38',sequence:{url:D+'ref.fa',format:'fasta',index:D+'ref.fa.fai'},aliases:D+'aliases.txt'});});
  it('TwoBitAdapter gives the url alone',()=>{expect(imp('baseuri').config.assembly).toEqual({name:'hg38',sequence:'https://example.org/jb/data/ref.2bit'});});
  it('ChromSizesAdapter and TwoBit chromSizesLocation without a sequence give chromSizes',()=>{
    const a=(adapter:object)=>fromJBrowseConfig({assemblies:[{name:'x',sequence:{adapter}}]}).config.assembly;
    expect(a({type:'ChromSizesAdapter',chromSizesLocation:{uri:D+'x.sizes'}})).toEqual({name:'x',chromSizes:D+'x.sizes'});
    expect(a({type:'TwoBitAdapter',chromSizesLocation:{uri:D+'x.sizes'}})).toEqual({name:'x',chromSizes:D+'x.sizes'});
    expect(a({type:'TwoBitAdapter',twoBitLocation:{uri:D+'x.2bit'},chromSizesLocation:{uri:D+'x.sizes'}})).toEqual({name:'x',sequence:D+'x.2bit'});
  });
  it('the uri shorthand infers the adapter from the suffix and derives the index files',()=>{
    const a=(as:object)=>fromJBrowseConfig({assemblies:[as]}).config.assembly;
    expect(a({name:'a',uri:D+'g.fa.gz'})).toEqual({name:'a',sequence:{url:D+'g.fa.gz',format:'fasta',index:D+'g.fa.gz.fai',gzi:D+'g.fa.gz.gzi'}});
    expect(a({name:'a',sequence:{adapter:{uri:D+'g.fa?sig=1'}}})).toEqual({name:'a',sequence:{url:D+'g.fa?sig=1',format:'fasta',index:D+'g.fa.fai?sig=1'}});
    expect(a({name:'a',uri:D+'g.2bit'})).toEqual({name:'a',sequence:D+'g.2bit'});
    expect(a({name:'a',sequence:{adapter:{type:'BgzipFastaAdapter',uri:D+'g.fa.gz'}}})).toEqual({name:'a',sequence:{url:D+'g.fa.gz',format:'fasta',index:D+'g.fa.gz.fai',gzi:D+'g.fa.gz.gzi'}});
  });
  it('a refNameAliases uri and a RefNameAliasAdapter location both give aliases',()=>{
    expect(fromJBrowseConfig({assemblies:[{name:'a',refNameAliases:{uri:D+'a.txt'}}]}).config.assembly?.aliases).toBe(D+'a.txt');
    const r=fromJBrowseConfig({assemblies:[{name:'a',refNameAliases:{adapter:{type:'NcbiSequenceReportAliasAdapter',location:{uri:D+'a.txt'}}}}]});
    expect(r.config.assembly?.aliases).toBeUndefined();expect(r.skipped[0]).toEqual({what:'refNameAliases',reason:SKIP.unknownAliases});
  });
  it('a CytobandAdapter cytobandLocation, an adapter uri and a cytobands uri all give cytobands, resolved as track URLs are',()=>{
    const c=(cytobands:unknown,o?:{base?:string})=>fromJBrowseConfig({assemblies:[{name:'a',cytobands}]},o);
    expect(imp('full').config.assembly?.cytobands).toBe(D+'cytoBand.txt.gz');
    const s=imp('skips');expect(s.config.assembly?.cytobands).toBe(D+'cytoBand.txt');expect(s.skipped.some(k=>k.what==='cytobands')).toBe(false);
    for(const v of [{adapter:{type:'CytobandAdapter',cytobandLocation:{uri:D+'b.txt'}}},{adapter:{cytobandLocation:D+'b.txt'}},{adapter:{type:'CytobandAdapter',uri:'b.txt',baseUri:D}},{uri:D+'b.txt'}]){const r=c(v);expect(r.config.assembly,JSON.stringify(v)).toEqual({name:'a',cytobands:D+'b.txt'});expect(r.skipped).toEqual([]);expect(r.notes).toEqual([]);}
    expect(c({uri:'b.txt.gz'},{base:'https://h.org/x/config.json'}).config.assembly?.cytobands).toBe('https://h.org/x/b.txt.gz');
    const rel=c({uri:'b.txt'});expect(rel.config.assembly?.cytobands).toBe('b.txt');expect(rel.notes).toHaveLength(1);
  });
  it('another adapter type and a cytobands entry with no location skip with the cytobands reason, and a location that cannot load with the reason of its kind',()=>{
    const U={uri:D+'b.txt'};
    for(const v of [{adapter:{type:'MadeUpAdapter',cytobandLocation:U}},{adapter:{type:'CytobandAdapter'}},{},'b.txt',5]){
      const r=fromJBrowseConfig({assemblies:[{name:'a',cytobands:v}]});expect(r.config.assembly,JSON.stringify(v)).toEqual({name:'a'});expect(r.skipped,JSON.stringify(v)).toEqual([{what:'cytobands',reason:SKIP.cytobands}]);
    }
    // A location that cannot load gives the reason of its kind, as a sequence location does.
    for(const [l,k] of [[{localPath:'/a/b.txt'},'LocalPathLocation'],[{blobId:'b1'},'BlobLocation'],[{...U,internetAccountId:'acct'},'internetAccountId'],[{uri:'file:///a/b.txt'},'LocalPathLocation']] as const){
      const q=fromJBrowseConfig({assemblies:[{name:'a',sequence:{adapter:{type:'IndexedFastaAdapter',fastaLocation:l}}}]}).skipped.find(x=>x.what==='assembly sequence')!;expect(q.reason,k).toBe(SKIP[k]);
      for(const v of [{adapter:{type:'CytobandAdapter',cytobandLocation:l}},...('uri' in l&&!('internetAccountId' in l)?[l]:[])]){const r=fromJBrowseConfig({assemblies:[{name:'a',cytobands:v}]});expect(r.config.assembly,JSON.stringify(v)).toEqual({name:'a'});expect(r.skipped,JSON.stringify(v)).toEqual([{what:'cytobands',reason:q.reason}]);}
    }
    const w=fromJBrowseConfig({assemblies:[{name:'a',cytobands:{adapter:{type:'MadeUpAdapter',uri:'b.txt'}}}]});expect(w.skipped).toEqual([{what:'cytobands',reason:SKIP.cytobands}]);expect(w.notes).toEqual([]);
    expect(SKIP.cytobands.slice(SKIP.cytobands.lastIndexOf(';')+1).trim()).toMatch(/^(keep|use|set)\b/);expect(SKIP.cytobands).not.toMatch(/release 2b/);
  });
  it('the top-level cytobands key still skips, once when the assembly entry skips too',()=>{
    const A={adapter:{type:'CytobandAdapter',cytobandLocation:{uri:D+'b.txt'}}};
    const r=fromJBrowseConfig({cytobands:A,assemblies:[{name:'a',cytobands:A}]});expect(r.config.assembly).toEqual({name:'a',cytobands:D+'b.txt'});expect(r.skipped).toEqual([{what:'cytobands',reason:SKIP.cytobands}]);
    expect(fromJBrowseConfig({cytobands:A,assemblies:[{name:'a',cytobands:{}}]}).skipped).toEqual([{what:'cytobands',reason:SKIP.cytobands}]);
  });
  it('orderConfig puts cytobands after aliases',()=>{
    expect(Object.keys(orderConfig({assembly:{extra:1,cytobands:'c',aliases:'a',chromSizes:'s',name:'n'} as never}).assembly!)).toEqual(['name','chromSizes','aliases','cytobands','extra']);
    expect(Object.keys(orderConfig(imp('full').config).assembly!)).toEqual(['name','sequence','aliases','cytobands']);
  });
});
describe('skipped locations and schemes',()=>{
  const sq=(adapter:object)=>fromJBrowseConfig({assemblies:[{name:'x',sequence:{adapter}}]});
  it('a gziLocation that is a local path is a skipped entry',()=>{
    const r=sq({type:'BgzipFastaAdapter',fastaLocation:{uri:D+'g.fa.gz'},gziLocation:{localPath:'/a/g.gzi'}});
    expect(r.config.assembly?.sequence).toEqual({url:D+'g.fa.gz',format:'fasta',index:D+'g.fa.gz.fai'});expect(r.skipped).toEqual([{what:'assembly sequence',reason:SKIP.LocalPathLocation}]);
  });
  it('a chromSizesLocation that is a local path is a skipped entry',()=>{
    const r=sq({type:'TwoBitAdapter',chromSizesLocation:{localPath:'/a/x.sizes'}});
    expect(r.config.assembly).toEqual({name:'x'});expect(r.skipped).toEqual([{what:'assembly sequence',reason:SKIP.LocalPathLocation}]);
  });
  it('a drive letter path and a non-http scheme go to the LocalPathLocation skip',()=>{
    for(const u of ['C:\\x\\a.bw','file:///a.bw','blob:abc','ftp://h/a.bw']){const r=fromJBrowseConfig({tracks:[{trackId:'t',adapter:{type:'BigWigAdapter',bigWigLocation:{uri:u}}}]});expect(r.config.tracks,u).toEqual([]);expect(r.skipped,u).toEqual([{what:'track t (LocalPathLocation)',reason:SKIP.LocalPathLocation}]);}
  });
  it('a baseUri with a non-http scheme skips the relative path',()=>{
    const r=fromJBrowseConfig({tracks:[{trackId:'t',adapter:{type:'BamAdapter',bamLocation:{uri:'a.bam',baseUri:'file:///etc/'}}}]});expect(r.config.tracks).toEqual([]);expect(r.skipped[0].reason).toBe(SKIP.LocalPathLocation);
  });
  it('http and https URLs and relative paths with a colon still import',()=>{
    const r=fromJBrowseConfig({tracks:[{trackId:'a',uri:'HTTP://h.org/a.bw'},{trackId:'b',uri:'x/a:b.bw'}]},{base:'https://h.org/'});expect((r.config.tracks as TrackConfig[]).map(t=>t.url)).toEqual(['HTTP://h.org/a.bw','https://h.org/x/a:b.bw']);
  });
});
describe('track rows',()=>{
  const rows:[string,string,string,string,string|undefined][]=[
    ['bam','alignment','bam','reads.bam','reads.bam.csi'],['vcfgz','variant','vcf','variants.vcf.gz','variants.vcf.gz.tbi'],['vcf','variant','vcf','variants.vcf',undefined],
    ['gff3gz','feature','gff3','genes.gff3.gz','genes.gff3.gz.tbi'],['gff3','feature','gff3','genes.gff3',undefined],['gtfgz','feature','gtf','genes.gtf.gz','genes.gtf.gz.csi'],['gtf','feature','gtf','genes.gtf',undefined],
    ['bedgz','feature','bed','blocks.bed.gz','blocks.bed.gz.tbi'],['bed','feature','bed','blocks.bed',undefined],['bigbed','feature','bigbed','extra.bb',undefined],['bigwig','signal','bigwig','signal.bw',undefined],
    ['bgzgz','signal','bedgraph','signal.bedgraph.gz','signal.bedgraph.gz.tbi'],['bgz','signal','bedgraph','signal.bedgraph',undefined]
  ];
  it.each(rows)('%s maps to type %s, format %s',(id,type,format,file,index)=>{
    const t=trk(imp('full'),id);expect(t).toEqual({id,name:expect.any(String),type,format,url:D+file,...index?{index:D+index}:{}});
  });
  it('full.json imports every track and nothing is skipped',()=>{expect((imp('full').config.tracks as unknown[]).length).toBe(rows.length);});
  it('a csi index type without a location gives <url>.csi, and trackId and name carry over',()=>{
    const r=fromJBrowseConfig({tracks:[{trackId:'a',name:'A',adapter:{type:'BamAdapter',bamLocation:{uri:D+'a.bam'},index:{indexType:'CSI'}}}]});
    expect(r.config.tracks).toEqual([{id:'a',name:'A',type:'alignment',format:'bam',url:D+'a.bam',index:D+'a.bam.csi'}]);
  });
  it('the csi shorthand keeps a signed query on the index',()=>{
    expect(fromJBrowseConfig({tracks:[{trackId:'a',adapter:{type:'BamAdapter',uri:D+'a.bam?s=1',csi:true}}]}).config.tracks).toEqual([{id:'a',type:'alignment',format:'bam',url:D+'a.bam?s=1',index:D+'a.bam.csi?s=1'}]);
  });
});
describe('shorthand',()=>{
  const r=imp('shorthand');
  it('track uri forms take the format from the suffix and set no index',()=>{
    expect(trk(r,'genes')).toEqual({id:'genes',name:'Genes',format:'gff3',type:'feature',url:D+'genes.gff3.gz'});
    expect(trk(r,'reads')).toEqual({id:'reads',name:'Reads',format:'bam',type:'alignment',url:D+'reads.bam'});
    expect(trk(r,'sig')).toEqual({id:'sig',name:'Signal',format:'bigwig',type:'signal',url:D+'signal.bw'});
  });
  it('a typed adapter location without locationType maps like the long form',()=>{expect(trk(r,'bed')).toEqual({id:'bed',name:'Blocks',type:'feature',format:'bed',url:D+'blocks.bed.gz',index:D+'blocks.bed.gz.tbi'});});
  it('adapter uri and csi: true give <url>.csi, and adapter baseUri resolves a relative uri',()=>{
    expect(trk(r,'bamcsi')).toMatchObject({url:D+'reads2.bam',index:D+'reads2.bam.csi'});
    expect(trk(r,'gffa')).toMatchObject({url:'https://example.org/jb/data/genes2.gff3.gz',index:'https://example.org/jb/data/genes2.gff3.gz.csi'});
  });
  it('a track uri with an unknown suffix is skipped with the format reason',()=>{
    const x=fromJBrowseConfig({tracks:[{trackId:'u',uri:D+'x.dat'}]});expect(x.config.tracks).toEqual([]);expect(x.skipped).toEqual([{what:'track u',reason:SKIP.noFormat}]);
  });
});
describe('baseUri',()=>{
  it('a relative uri resolves against its baseUri',()=>{
    const r=imp('baseuri'),t=trk(r,'rel');expect(t).toMatchObject({url:'https://example.org/jb/data/genes.gff3.gz',index:'https://example.org/jb/data/genes.gff3.gz.tbi'});
    expect(trk(r,'abs')?.url).toBe(D+'signal.bw');expect(trk(r,'rel3')?.url).toBe('https://example.org/other/data/other.bed.gz');
  });
  it('with no baseUri the relative uri resolves against opts.base',()=>{
    const r=imp('baseuri',{base:'https://h.org/x/config.json'});expect(trk(r,'rel2')).toMatchObject({url:'https://h.org/x/data/blocks.bed.gz',index:'https://h.org/x/data/blocks.bed.gz.tbi'});expect(r.notes).toEqual([]);
  });
  it('with neither it stays relative and one note says the page URL resolves it',()=>{
    const r=imp('baseuri');expect(trk(r,'rel2')).toMatchObject({url:'data/blocks.bed.gz',index:'data/blocks.bed.gz.tbi'});expect(r.notes).toHaveLength(1);expect(r.notes[0]).toMatch(/page/);expect(r.notes[0]).not.toMatch(BAN);
  });
  it('an absolute uri keeps its exact text, signed query included',()=>{
    const r=fromJBrowseConfig({tracks:[{trackId:'s',adapter:{type:'BigWigAdapter',bigWigLocation:{uri:'https://h.org/a.bw?X-Amz-Signature=ab%2F12'},}}]},{base:'https://q.org/'});expect(r.config.tracks).toEqual([{id:'s',type:'signal',format:'bigwig',url:'https://h.org/a.bw?X-Amz-Signature=ab%2F12'}]);
  });
});
describe('skips',()=>{
  const r=imp('skips'),has=(w:RegExp|string,reason:string)=>expect(r.skipped.some(s=>(typeof w==='string'?s.what===w:w.test(s.what))&&s.reason===reason),`${w} -> ${reason}`).toBe(true);
  it('imports indexed CRAM and Hi-C from their adapters',()=>{expect(r.config.tracks).toEqual(expect.arrayContaining([{id:'hic',name:'hic',type:'hic',format:'hic',url:D+'map.hic'},{id:'cram',name:'cram',type:'alignment',format:'cram',url:D+'reads.cram',index:D+'reads.cram.crai'},{id:'ok',name:'ok',type:'feature',format:'gff3',url:D+'genes.gff3.gz',index:D+'genes.gff3.gz.tbi'},{id:'cat',name:'cat',type:'feature',format:'bed',url:D+'blocks.bed.gz',index:D+'blocks.bed.gz.tbi',category:['Annotations','Blocks']}]));expect(r.config.tracks).toHaveLength(4);});
  it('localPath, BlobLocation and internetAccountId name the track and give their reason',()=>{
    has('track local (LocalPathLocation)',SKIP.LocalPathLocation);has('track blob (BlobLocation)',SKIP.BlobLocation);has('track acct (internetAccountId)',SKIP.internetAccountId);
  });
  it('the 5 other track types and an unknown adapter are skipped',()=>{
    for(const [id,t] of [['gwas','GWASTrack'],['ld','LDTrack'],['maf','MafTrack'],['syn','SyntenyTrack'],['gc','GCContentTrack']])has(`track ${id} (${t})`,SKIP[t]);
    has('track unk (MadeUpAdapter)',SKIP.unknownAdapter);
  });
  it('the textSearching entry points to prep',()=>{
    expect(SKIP.textSearching).toBe('names are searched through an index file; run genome-browser prep -o out genes.gff3');has('textSearching of track cat',SKIP.textSearching);has('aggregateTextSearchAdapters',SKIP.aggregateTextSearchAdapters);
  });
  it('config parts that do not map are named once each',()=>{
    for(const k of ['geneticCodes','plugins','connections','internetAccounts','configuration'])has(k,SKIP[k]);
    has('displays of track cat',SKIP.displays);has('displayDefaults of track cat',SKIP.displayDefaults);
  });
  it('a kind that hits several tracks is one entry with the count',()=>{
    const x=fromJBrowseConfig({tracks:[1,2,3].map(n=>({trackId:`t${n}`,uri:D+`a${n}.bw`,category:['a/b']}))});
    expect(x.skipped).toEqual([{what:'category of 3 tracks',reason:SKIP.category}]);
  });
  it('every reason is a table entry with an instruction and passes the word rules',()=>{
    for(const [k,v] of Object.entries(SKIP)){expect(v,k).not.toMatch(BAN);expect(v,k).not.toMatch(/\.$/);expect(v.length,k).toBeGreaterThan(20);if(k!=='columnNames')expect(v.slice(v.lastIndexOf(';')+1).trim(),k).toMatch(/^(use|run|pass|add|set|keep|upload|convert|open|load|name|split|check)\b/);}
    const TARGET=/\b(samtools|genome-browser|browser\.json|browser config|fetchInit|locus|uri|url|JBrowse 2|assembly names|tracks|synteny-canvas|config\.json|PAF|BAM)\b|\.(bam|fa)\b|--assembly/i;
    for(const [k,v] of Object.entries(SKIP))if(k!=='columnNames')expect(v.slice(v.lastIndexOf(';')+1),k).toMatch(TARGET);
    expect(SKIP.geneticCodes).toMatch(/; open the contig in JBrowse 2 and pick the genetic code in its track menu$/);
    expect(SKIP.sessionState).toMatch(/; set locus in browser\.json to the region to open, for example chr1:100-200$/);
    expect(SKIP.view).toMatch(/; keep the other views in JBrowse 2 and set locus in browser\.json for the linear view$/);
    for(const s of r.skipped)expect(Object.values(SKIP)).toContain(s.reason);
  });
});
describe('folders',()=>{
  it('keeps category and text metadata, and turns numbers and booleans into text',()=>{
    const r=imp('folders'),t=(id:string)=>trk(r,id)!;
    expect(t('f1')).toEqual({id:'f1',type:'signal',format:'bigwig',url:D+'f1.bw',category:['A','B'],metadata:{s:'text',n:'5',b:'true'}});
    expect(t('f2').category).toBeUndefined();expect(t('f3').category).toBeUndefined();expect(Object.keys(t('f4').metadata!)).toHaveLength(32);
    expect(r.skipped).toEqual([{what:'metadata of 2 tracks',reason:SKIP.metadata},{what:'category of 2 tracks',reason:SKIP.category}]);
  });
  it('orders category and metadata after index',()=>{expect(Object.keys((orderConfig(imp('folders').config).tracks as TrackConfig[])[0])).toEqual(['id','type','format','url','category','metadata']);});
});
describe('session',()=>{
  it('locus is the loc and unlisted tracks get visible: false',()=>{
    const r=imp('session');expect(r.config.locus).toBe('chr1:5,000-6,000');
    const t=r.config.tracks as TrackConfig[];expect(t.map(x=>[x.id,x.visible])).toEqual([['t1',undefined],['t2',undefined],['t3',false],['t4',false]]);
  });
  it('the exported form (view, configuration) works and displayed regions are named as skipped',()=>{
    const j=J('session');j.defaultSession={view:{type:'LinearGenomeView',loc:'chr2:1-10',offsetPx:5,displayedRegions:[],tracks:[{id:'v',configuration:'t3'}]}};
    const r=fromJBrowseConfig(j);expect(r.config.locus).toBe('chr2:1-10');expect((r.config.tracks as TrackConfig[]).map(x=>x.visible)).toEqual([false,false,undefined,false]);expect(r.skipped).toContainEqual({what:'defaultSession',reason:SKIP.sessionState});
  });
  it('other view types are skipped',()=>{
    const j=J('session');j.defaultSession={views:[{type:'CircularView'}]};const r=fromJBrowseConfig(j);expect(r.config.locus).toBeUndefined();expect(r.skipped).toContainEqual({what:'defaultSession view CircularView',reason:SKIP.view});
    expect((r.config.tracks as TrackConfig[]).every(t=>t.visible===undefined)).toBe(true);
  });
});
describe('assemblies',()=>{
  it('the default is the first assembly, and the other is skipped with the pass --assembly reason',()=>{
    const r=imp('two-assemblies');expect(r.config.assembly?.name).toBe('hg19');expect((r.config.tracks as TrackConfig[]).map(t=>t.id)).toEqual(['old']);
    expect(r.skipped).toContainEqual({what:'assembly hg38',reason:'the browser shows one assembly; pass --assembly'});expect(SKIP.assembly).toBe('the browser shows one assembly; pass --assembly');
    expect(r.skipped).toContainEqual({what:'track new',reason:SKIP.otherAssembly});
  });
  it('an alias matches, and tracks that name the alias are imported',()=>{
    const r=imp('two-assemblies',{assembly:'GRCh38'});expect(r.config.assembly?.name).toBe('hg38');expect((r.config.tracks as TrackConfig[]).map(t=>t.id)).toEqual(['new','both']);expect(r.skipped).toContainEqual({what:'assembly hg19',reason:SKIP.assembly});
  });
  it('a name that no assembly has falls back to the first and says so',()=>{
    const r=imp('two-assemblies',{assembly:'mm39'});expect(r.config.assembly?.name).toBe('hg19');expect(r.skipped[0]).toEqual({what:'mm39 (assemblies: hg19, hg38)',reason:SKIP.badAssembly});
  });
});
describe('format',()=>{
  it('format is bed from the adapter even when the suffix says otherwise',()=>{
    const t=trk(imp('suffix'),'regions');expect(t).toMatchObject({format:'bed',type:'feature',url:D+'regions.txt.gz',index:D+'regions.txt.gz.tbi'});
    expect(()=>resolveTrack(t!)).not.toThrow();expect(resolveTrack(t!).format).toBe('bed');
  });
});
describe('final review fixes',()=>{
  const sq=(adapter:object)=>fromJBrowseConfig({assemblies:[{name:'x',sequence:{adapter}}]}).config.assembly?.sequence;
  it('a typed sequence adapter keeps its format when the suffix does not name it',()=>{
    const f=sq({type:'IndexedFastaAdapter',fastaLocation:{uri:D+'genome.fas'},faiLocation:{uri:D+'genome.fas.fai'}}) as TrackConfig;
    expect(f).toEqual({url:D+'genome.fas',format:'fasta',index:D+'genome.fas.fai'});expect(()=>resolveTrack(f)).not.toThrow();
    const t=sq({type:'TwoBitAdapter',twoBitLocation:{uri:'https://h.org/d/genome'}}) as TrackConfig;
    expect(t).toEqual({url:'https://h.org/d/genome',format:'twobit'});expect(()=>resolveTrack(t)).not.toThrow();
    expect(sq({type:'TwoBitAdapter',twoBitLocation:{uri:D+'g.2bit'}})).toBe(D+'g.2bit');
    expect(Object.keys(orderConfig({assembly:{sequence:{index:'i',url:'u',format:'fasta'}}}).assembly!.sequence as object)).toEqual(['url','format','index']);
  });
  it('track and adapter types named after Object.prototype keys are skipped with a listed reason',()=>{
    for(const k of ['constructor','toString','__proto__','hasOwnProperty']){
      const r=fromJBrowseConfig({tracks:[{trackId:'a',type:k,adapter:{type:'BamAdapter',uri:D+'a.bam'}},{trackId:'b',adapter:{type:k,uri:D+'b.bam'}}]});
      for(const s of r.skipped)expect(typeof s.reason).toBe('string');
      expect(r.skipped.map(s=>s.what)).toContain(`track b (${k})`);expect((r.config.tracks as TrackConfig[]).find(t=>t.id==='b')).toBeUndefined();
      expect(Object.values(SKIP)).toContain(r.skipped.find(s=>s.what==='track b ('+k+')')!.reason);
    }
  });
  it('a second LinearGenomeView of the chosen assembly is named in skipped',()=>{
    const r=fromJBrowseConfig({defaultSession:{views:[{type:'LinearGenomeView',loc:'chr1:1-100'},{type:'LinearGenomeView',loc:'chr2:1-100'}]}});
    expect(r.config.locus).toBe('chr1:1-100');expect(r.skipped).toEqual([{what:'defaultSession view LinearGenomeView 2',reason:SKIP.view}]);
  });
  it('--assembly on a config with no assemblies is named in skipped',()=>{
    expect(fromJBrowseConfig({tracks:[]},{assembly:'hg19'}).skipped).toEqual([{what:'hg19 (no assemblies in the config)',reason:SKIP.noAssemblies}]);
    expect(fromJBrowseConfig({tracks:[]}).skipped).toEqual([]);
  });
  it('an adapter with a location and no type asks for adapter.type',()=>{
    expect(fromJBrowseConfig({tracks:[{trackId:'a',adapter:{bamLocation:{uri:D+'a.bam'}}}]}).skipped).toEqual([{what:'track a',reason:SKIP.noAdapterType}]);
    expect(SKIP.noAdapterType).toContain('adapter.type');
  });
});
describe('odd shapes',()=>{
  it('never throws and names what it could not read',()=>{
    for(const v of [null,[],5,'x',undefined,{tracks:5},{tracks:[null,5,'x',{}]},{assemblies:7},{assemblies:[null,{}]},{tracks:[{adapter:5}]},{tracks:[{adapter:{type:'BamAdapter'}}]},{tracks:[{adapter:{type:'BamAdapter',bamLocation:5}}]},{defaultSession:5},{defaultSession:{views:[5]}},{tracks:[{trackId:'a',uri:5}]}]){
      const r=fromJBrowseConfig(v);expect(Array.isArray(r.skipped)).toBe(true);expect(Array.isArray(r.config.tracks??[])).toBe(true);
      for(const s of r.skipped){expect(s.what).not.toBe('');expect(Object.values(SKIP)).toContain(s.reason);}
    }
    expect(fromJBrowseConfig(null).skipped).toEqual([{what:'config',reason:SKIP.notObject}]);expect(fromJBrowseConfig({tracks:5}).skipped).toEqual([{what:'tracks',reason:SKIP.notList}]);
    expect(fromJBrowseConfig({tracks:[{trackId:'x'}]}).skipped).toEqual([{what:'track x',reason:SKIP.noAdapter}]);
    expect(fromJBrowseConfig({tracks:[{trackId:'x',adapter:{type:'BamAdapter'}}]}).skipped).toEqual([{what:'track x',reason:SKIP.noLocation}]);
  });
  it('tracks past 10,000 are one skipped entry',()=>{
    const r=fromJBrowseConfig({tracks:Array.from({length:10002},(_,i)=>({trackId:`t${i}`,uri:D+'a.bw'}))});
    expect((r.config.tracks as unknown[]).length).toBe(10000);expect(r.skipped).toEqual([{what:'tracks',reason:SKIP.tooManyTracks}]);
  });
});
describe('resolveTrack and orderConfig',()=>{
  it('every output track passes resolveTrack for all 8 fixtures',()=>{
    for(const n of ['full','shorthand','baseuri','skips','session','suffix','two-assemblies','multi']){
      const r=imp(n,{base:'https://h.org/jb/'});expect((r.config.tracks as unknown[]).length).toBeGreaterThan(0);
      const taken=new Set<string>();for(const t of r.config.tracks as TrackConfig[])expect(()=>resolveTrack(t,taken),`${n} ${t.id}`).not.toThrow();
      const sq=r.config.assembly?.sequence;if(sq&&typeof sq==='object')expect(()=>resolveTrack(sq as TrackConfig),`${n} sequence`).not.toThrow();
    }
  });
  it('writes the fixed key order',()=>{
    const c=orderConfig({tracks:[{index:'i',url:'u',format:'bam',type:'alignment',name:'n',id:'x',height:50}],locus:'chr1:1-2',theme:'dark',assembly:{aliases:'a',sequence:{gzi:'g',index:'i',url:'u'},name:'n'},names:'n.bgz'});
    expect(Object.keys(c)).toEqual(['assembly','names','locus','tracks','theme']);expect(Object.keys(c.assembly!)).toEqual(['name','sequence','aliases']);
    expect(Object.keys((c.tracks as object[])[0])).toEqual(['id','name','type','format','url','index','height']);expect(Object.keys((c.assembly!.sequence as object))).toEqual(['url','index','gzi']);
    expect(JSON.stringify(orderConfig({tracks:['a.bw'],locus:'x'}))).toBe('{"locus":"x","tracks":["a.bw"]}');
  });
});
describe('import command',()=>{
  let dir='',srv:http.Server,base='';
  const io=()=>{const o:string[]=[],e:string[]=[];return {o,e,io:{out:(s:string)=>{o.push(s);},err:(s:string)=>{e.push(s);},cwd:dir}};};
  const full=readFileSync('tests/fixtures/browser/jbrowse/full.json','utf8'),rel=readFileSync('tests/fixtures/browser/jbrowse/baseuri.json','utf8'),plain=JSON.stringify(JSON.parse(rel),(k,v)=>k==='baseUri'?undefined:v);
  beforeAll(async()=>{
    dir=mkdtempSync(join(tmpdir(),'gb-import-'));writeFileSync(join(dir,'full.json'),full);writeFileSync(join(dir,'skips.json'),readFileSync('tests/fixtures/browser/jbrowse/skips.json'));writeFileSync(join(dir,'none.json'),JSON.stringify({tracks:[{trackId:'h',type:'HicTrack',adapter:{type:'HicAdapter'}}]}));
    writeFileSync(join(dir,'bad.json'),'{nope');writeFileSync(join(dir,'big.json'),Buffer.alloc(16777217,32));
    srv=http.createServer((q,s)=>{if(q.url==='/jb/config.json'){s.writeHead(200,{'Content-Type':'application/json'});s.end(plain);}else if(q.url==='/redir.json'){s.writeHead(302,{Location:'http://127.0.0.1:1/x.json'});s.end();}else if(q.url==='/big.json'){s.writeHead(200,{'Content-Length':String(16777217)});s.end(Buffer.alloc(16777217,32));}else{s.writeHead(404);s.end();}});
    await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  });
  afterAll(()=>{srv.close();rmSync(dir,{recursive:true,force:true});});
  it('import full.json -o out.json writes the ordered JSON with 2-space indent',async()=>{
    const t=io();expect(await run(['import','full.json','-o','out.json'],t.io)).toBe(0);const text=readFileSync(join(dir,'out.json'),'utf8');
    expect(text).toBe(JSON.stringify(orderConfig(fromJBrowseConfig(JSON.parse(full)).config),null,2)+'\n');expect(text).toContain('\n  "assembly": {');expect(t.o.join('')).toContain('wrote out.json');expect(t.e.join('')).toBe('');
  });
  it('without -o the JSON goes to stdout',async()=>{
    const t=io();expect(await run(['import','full.json'],t.io)).toBe(0);expect(JSON.parse(t.o.join('')).tracks).toHaveLength(13);
  });
  it('prints the skipped list on stderr and still writes the config',async()=>{
    const t=io();expect(await run(['import','skips.json','-o','s.json'],t.io)).toBe(0);const e=t.e.join('');
    expect(e).not.toContain('skipped track hic');expect(e).toContain(SKIP.textSearching);expect(JSON.parse(readFileSync(join(dir,'s.json'),'utf8')).tracks).toHaveLength(4);
  });
  it('a config with only a chrom.sizes assembly imports it and exits 0',async()=>{
    writeFileSync(join(dir,'cs.json'),JSON.stringify({assemblies:[{name:'hg38',sequence:{type:'ReferenceSequenceTrack',trackId:'s',adapter:{type:'ChromSizesAdapter',chromSizesLocation:{uri:'https://h.org/hg38.chrom.sizes'}}}}]}));
    const t=io();expect(await run(['import','cs.json'],t.io)).toBe(0);expect(JSON.parse(t.o.join('')).assembly.chromSizes).toBe('https://h.org/hg38.chrom.sizes');expect(t.e.join('')).not.toContain('no track and no sequence');
  });
  it('exits 1 when no track and no sequence was imported, and writes nothing',async()=>{
    const t=io();expect(await run(['import','none.json','-o','n.json'],t.io)).toBe(1);expect(t.e.join('')).toContain('genome-browser: import: no track and no sequence were imported');expect(t.o).toEqual([]);
    expect(()=>readFileSync(join(dir,'n.json'))).toThrow();
  });
  it('a URL input uses the URL as base',async()=>{
    const t=io();expect(await run(['import',`${base}/jb/config.json`],t.io)).toBe(0);const c=JSON.parse(t.o.join(''));
    expect(c.assembly.sequence).toBe(`${base}/jb/data/ref.2bit`);expect(c.tracks[1].url).toBe(`${base}/jb/data/blocks.bed.gz`);expect(t.e.join('')).not.toContain('page');
  });
  it('--base resolves relative URLs of a file, and a file with none says the page resolves them',async()=>{
    writeFileSync(join(dir,'rel.json'),plain);let t=io();expect(await run(['import','rel.json','--base','https://h.org/x/'],t.io)).toBe(0);expect(JSON.parse(t.o.join('')).tracks[1].url).toBe('https://h.org/x/data/blocks.bed.gz');
    t=io();await run(['import','rel.json'],t.io);expect(t.e.join('')).toContain('note: ');expect(t.e.join('')).toMatch(/page/);expect(t.e.join('')).toContain('pass --base <url> to resolve');
  });
  it('a config with a UTF-8 BOM imports, and a syntax error says it is not valid JSON',async()=>{
    writeFileSync(join(dir,'bom.json'),'\uFEFF'+plain);let t=io();expect(await run(['import','bom.json'],t.io)).toBe(0);expect(JSON.parse(t.o.join('')).tracks.length).toBeGreaterThan(0);
    writeFileSync(join(dir,'syn.json'),'{"tracks":');t=io();expect(await run(['import','syn.json'],t.io)).toBe(1);expect(t.e.join('')).toContain('is not valid JSON');
  });
  it('control characters in a skipped name do not reach stderr',async()=>{
    writeFileSync(join(dir,'ctl.json'),JSON.stringify({tracks:[{trackId:'a\u001b[31mb',type:'HicTrack'},{trackId:'ok',uri:'https://h.org/a.bw'}]}));const t=io();expect(await run(['import','ctl.json'],t.io)).toBe(0);
    expect(t.e.join('')).not.toContain('\u001b');expect(t.e.join('')).toContain('skipped track a\\u001b[31mb (HicTrack)');
  });
  it('a redirect from a config URL is refused',async()=>{
    const t=io();expect(await run(['import',`${base}/redir.json`],t.io)).toBe(1);expect(t.e.join('')).toContain('answers 302 and redirects to http://127.0.0.1:1/x.json');
  });
  it('--assembly picks an assembly',async()=>{
    writeFileSync(join(dir,'two.json'),readFileSync('tests/fixtures/browser/jbrowse/two-assemblies.json'));const t=io();expect(await run(['import','two.json','--assembly','GRCh38'],t.io)).toBe(0);expect(JSON.parse(t.o.join('')).assembly.name).toBe('hg38');
  });
  it('input errors are messages with a command in the fix',async()=>{
    for(const [a,re] of [[['import'],/no config given/],[['import','a.json','b.json'],/one config/],[['import','missing.json'],/no such file/],[['import','bad.json'],/not valid JSON/],[['import','big.json'],/16 MiB/],[['import',`${base}/nope.json`],/answers with status 404/],[['import',`${base}/big.json`],/16 MiB/],[['import','full.json','--base','x'],/http or https/],[['import','full.json','-o','/nonexistent/dir/o.json'],/cannot write/],[['import','--zz'],/not an option of import/]] as [string[],RegExp][]){
      const t=io();expect(await run(a,t.io),a.join(' ')).toBe(1);const e=t.e.join('');expect(e,a.join(' ')).toMatch(re);expect(e).toContain('\n  ');expect(e).not.toMatch(BAN);
    }
  });
  it('--help prints one line per option and 2 examples',async()=>{
    const t=io();expect(await run(['import','--help'],t.io)).toBe(0);const h=t.o.join('');
    for(const k of Object.keys(OPTS))expect(h).toContain(`--${k}`);expect(h).toContain('-o, --out <file>');expect(h).toContain('-h, --help');expect(h.split('\n').filter(l=>l.trim().startsWith('genome-browser import'))).toHaveLength(2);expect(h).not.toMatch(BAN);
  });
  it('importCmd is the command in the table',async()=>{const {CMDS}=await import('../src/browser-cli/main');expect(CMDS.import).toBe(importCmd);});
});
describe('importer gaps',()=>{
  const asm=(as:object)=>fromJBrowseConfig({assemblies:[as]});
  it('a chrom.sizes or .sizes assembly uri gives chromSizes',()=>{
    expect(asm({name:'hg38',uri:'hg38.chrom.sizes'}).config.assembly).toEqual({name:'hg38',chromSizes:'hg38.chrom.sizes'});
    expect(asm({name:'a',uri:D+'a.sizes?sig=1'}).config.assembly).toEqual({name:'a',chromSizes:D+'a.sizes?sig=1'});
    expect(asm({name:'a',uri:D+'a.chrom.sizes'}).skipped).toEqual([]);
  });
  it('an assembly uri or location with no adapter inferred is skipped with an action',()=>{
    for(const as of [{name:'a',uri:D+'sakai.gbk'},{name:'a',sequence:{adapter:{fastaLocation:{uri:D+'x.dat'}}}},{name:'a',sequence:{adapter:{type:'UnindexedFastaAdapter',fastaLocation:{uri:D+'x.fa'}}}}]){
      const r=asm(as);expect(r.skipped).toEqual([{what:'assembly sequence',reason:SKIP.unknownSequence}]);expect(r.config.assembly).toEqual({name:'a'});
    }
    expect(SKIP.unknownSequence).toMatch(/convert the sequence to FASTA and run samtools faidx on it$/);expect(asm({name:'a'}).skipped).toEqual([]);
  });
  it('an unknown aliases adapter says to write an alias file',()=>{expect(SKIP.unknownAliases).toMatch(/; set assembly\.aliases to the url of one$/);expect(SKIP.unknownAliases).not.toBe(SKIP.unknownAdapter);});
  it('imports .cram and signed .hic track URIs',()=>{
    const r=fromJBrowseConfig({tracks:[{trackId:'c',uri:D+'a.cram'},{trackId:'h',uri:D+'a.hic?x=1'}]});
    expect(r.config.tracks).toMatchObject([{id:'c',format:'cram',url:D+'a.cram'},{id:'h',type:'hic',format:'hic',url:D+'a.hic?x=1'}]);expect(r.skipped).toEqual([]);
  });
  it('the session view is the Linear view of the chosen assembly',()=>{
    const j=J('two-assemblies');j.defaultSession={views:[{type:'LinearGenomeView',assembly:'hg19',loc:'chr1:1-10'},{type:'LinearGenomeView',assembly:'hg38',loc:'chr2:5-9'}]};
    expect(fromJBrowseConfig(j,{assembly:'hg38'}).config.locus).toBe('chr2:5-9');expect(fromJBrowseConfig(j,{assembly:'hg19'}).config.locus).toBe('chr1:1-10');
  });
  it('when no view matches the assembly the session is skipped and no track is hidden', ()=>{
    const j=J('two-assemblies');j.defaultSession={views:[{type:'LinearGenomeView',assembly:'hg19',loc:'chr1:1-10',tracks:[]}]};
    const r=fromJBrowseConfig(j,{assembly:'hg38'});expect(r.config.locus).toBeUndefined();expect((r.config.tracks as TrackConfig[]).some(t=>t.visible===false)).toBe(false);expect(r.skipped).toContainEqual({what:'defaultSession',reason:SKIP.badView});
    expect(SKIP.badView).toMatch(/set locus in browser\.json/);
  });
  it('the CLI note says --base <url> and the library says base',()=>{
    expect(fromJBrowseConfig({tracks:[{trackId:'a',uri:'a.bw'}]}).notes[0]).toContain('pass base to resolve');
    expect(fromJBrowseConfig({tracks:[{trackId:'a',uri:'a.bw'}]},{baseFlag:'--base <url>'}).notes[0]).toContain('pass --base <url> to resolve');
  });
});
describe('multi',()=>{
  const r=imp('multi'),has=(w:string,reason:string)=>expect(r.skipped.some(s=>s.what===w&&s.reason===reason),`${w} -> ${reason}`).toBe(true),tk=r.config.tracks as TrackConfig[];
  it('a MultiQuantitativeTrack imports as one signal track with its sources and layout',()=>{
    expect(tk.slice(0,5)).toEqual([
      {id:'multi',name:'multi',type:'signal',sources:[{url:D+'a.bw',format:'bigwig',name:'A',color:'#123456'},{url:D+'b.bedgraph.gz',index:D+'b.bedgraph.gz.tbi',format:'bedgraph',name:'B'},{url:D+'c.bw',format:'bigwig',name:'C'}],layout:'heatmap'},
      {id:'bw',name:'bw',type:'signal',sources:[{url:D+'x.bw',format:'bigwig'},{url:D+'y.bw',format:'bigwig'}],layout:'overlay'},
      {id:'rel',name:'rel',type:'signal',sources:[{url:D+'z1.bw',format:'bigwig'},{url:D+'z2.bw',format:'bigwig'}],layout:'stacked'},
      {id:'rowsf',name:'rowsf',type:'signal',sources:[{url:D+'r1.bw',format:'bigwig'},{url:D+'r2.bw',format:'bigwig'}],layout:'stacked'},
      {id:'marks',name:'marks',type:'signal',sources:[{url:D+'p1.bw',format:'bigwig'},{url:D+'p2.bw',format:'bigwig'}],layout:'stacked',style:'points'}]);
  });
  it('65 subadapters import 64 sources with one skip line and no layout',()=>{
    expect(tk[5].sources!.length).toBe(64);expect('layout' in tk[5]).toBe(false);has('track many (65 sources)',SKIP.manySubadapters);
  });
  it('the parts that do not map are named once each',()=>{
    has('track multi source 3 (BamAdapter)',SKIP.subadapterType);has('samplesTsvLocation of track multi',SKIP.samplesTsvLocation);has('group of track multi',SKIP.group);has('rows of track rowsf',SKIP.rowsField);
    expect(r.skipped.some(s=>/^displays of /.test(s.what)&&s.reason===SKIP.displays)).toBe(true);
    for(const k of ['subadapterType','samplesTsvLocation','group','manySubadapters','rowsField'])expect(SKIP[k],k).toMatch(/; \w/);
  });
  it('orderConfig puts sources, layout and scale after type, and source keys in the order url, index, format, name, color',()=>{
    const o=orderConfig(r.config).tracks as TrackConfig[];
    expect(JSON.stringify(o[0]).startsWith('{"id":"multi","name":"multi","type":"signal","sources":[{"url":')).toBe(true);
    const s=JSON.stringify(o[0].sources![1]);expect(s.indexOf('"url"')).toBeLessThan(s.indexOf('"index"'));expect(s.indexOf('"index"')).toBeLessThan(s.indexOf('"format"'));expect(s.indexOf('"format"')).toBeLessThan(s.indexOf('"name"'));
    expect(JSON.stringify(o[0].sources![0])).toBe('{"url":"'+D+'a.bw","format":"bigwig","name":"A","color":"#123456"}');
  });
  it('a multi track keeps its category and metadata, and a bad category or a search part gets its skip line',()=>{
    const mk=(e:object)=>fromJBrowseConfig({tracks:[{type:'MultiQuantitativeTrack',trackId:'m',adapter:{type:'MultiWiggleAdapter',bigWigs:[D+'a.bw',D+'b.bw']},...e}]});
    const a=mk({category:['Signal','ChIP'],metadata:{mark:'H3K27ac',n:3},textSearching:{}});
    expect(a.config.tracks).toEqual([{id:'m',type:'signal',sources:[{url:D+'a.bw',format:'bigwig'},{url:D+'b.bw',format:'bigwig'}],layout:'stacked',category:['Signal','ChIP'],metadata:{mark:'H3K27ac',n:'3'}}]);
    expect(a.skipped).toEqual([{what:'textSearching of track m',reason:SKIP.textSearching}]);
    const b=mk({category:['a/b']});expect((b.config.tracks as TrackConfig[])[0].category).toBeUndefined();expect(b.skipped).toEqual([{what:'category of track m',reason:SKIP.category}]);
  });
});
describe('BEDPE and arc displays',()=>{
  const mk=(t:object)=>fromJBrowseConfig({tracks:[{trackId:'sv',...t}]}),bp=(e:object={},d?:object[])=>mk({type:'VariantTrack',adapter:{type:'BedpeAdapter',bedpeLocation:{uri:D+'sv.bedpe.gz'},...e},...d?{displays:d}:{}});
  it('imports a BedpeAdapter track as a variant BEDPE track with arcs on from a paired arc display, and skips columnNames',()=>{
    const r=bp({columnNames:['a']},[{type:'LinearPairedArcDisplay',lineWidth:3}]);
    expect(r.config.tracks).toEqual([{id:'sv',type:'variant',format:'bedpe',url:D+'sv.bedpe.gz',arcs:'on'}]);
    const k=Object.keys((orderConfig(r.config).tracks as TrackConfig[])[0]);expect(k).toEqual(['id','type','arcs','format','url']);
    expect(r.skipped).toContainEqual({what:'columnNames of track sv',reason:SKIP.columnNames});expect(r.skipped).toContainEqual({what:'displays of track sv',reason:SKIP.displays});
    expect(SKIP.columnNames).toBe('column names do not map; the browser names columns 7 to 10 name, score, strand1 and strand2, and later ones field11 and on');
    expect((bp({},[{type:'LinearArcDisplay'}]).config.tracks as TrackConfig[])[0].arcs).toBe('on');
    expect('arcs' in (bp().config.tracks as TrackConfig[])[0]).toBe(false);
    expect(Object.keys(orderConfig({tracks:[{arcs:'on',scale:'each',format:'bedpe',url:'u'} as TrackConfig]}).tracks![0] as object)).toEqual(['scale','arcs','format','url']);
  });
  it('infers BedpeAdapter from a bare .bedpe and .bedpe.gz uri',()=>{
    for(const u of ['sv.bedpe','sv.bedpe.gz']){const r=mk({uri:D+u});expect(r.config.tracks).toEqual([{id:'sv',type:'variant',format:'bedpe',url:D+u}]);expect(r.skipped).toEqual([]);}
    expect((mk({adapter:{uri:D+'x.bedpe'}}).config.tracks as TrackConfig[])[0].format).toBe('bedpe');
  });
  it('gives no arcs to a feature track with an arc display',()=>{
    const r=mk({type:'FeatureTrack',adapter:{type:'BedAdapter',bedLocation:{uri:D+'a.bed'}},displays:[{type:'LinearArcDisplay'}]});
    expect((r.config.tracks as TrackConfig[])[0].arcs).toBeUndefined();expect(r.skipped).toContainEqual({what:'displays of track sv',reason:SKIP.displays});
  });
});
describe('genotype displays',()=>{
  const mk=(t:object)=>fromJBrowseConfig({tracks:[{trackId:'v',type:'VariantTrack',...t}]}),ad=(e:object={})=>({adapter:{type:'VcfTabixAdapter',vcfGzLocation:{uri:D+'c.vcf.gz'},...e}}),tr=(r:ReturnType<typeof mk>)=>(r.config.tracks as TrackConfig[])[0];
  const has=(r:ReturnType<typeof mk>,w:string)=>r.skipped.filter(s=>s.what===w&&s.reason===SKIP.genotypeSettings).length;
  it('maps genotypes.show true on a LinearVariantDisplay of a VCF track',()=>{
    for(const type of ['VcfTabixAdapter','VcfAdapter']){const r=mk({adapter:{type,[type==='VcfAdapter'?'vcfLocation':'vcfGzLocation']:{uri:D+'c.vcf.gz'}},displays:[{type:'LinearVariantDisplay',genotypes:{show:true}}]});expect(tr(r).genotypes).toBe(true);}
  });
  it('leaves genotypes off for show false, show absent and no display',()=>{
    for(const d of [[{type:'LinearVariantDisplay',genotypes:{show:false}}],[{type:'LinearVariantDisplay'}],[{type:'LinearVariantDisplay',genotypes:{}}],undefined])expect('genotypes' in tr(mk({...ad(),...d?{displays:d}:{}}))).toBe(false);
  });
  it('maps the multi-sample display names',()=>{
    for(const type of ['LinearMultiSampleVariantDisplay','LinearMultiSampleVariantMatrixDisplay'])expect(tr(mk({...ad(),displays:[{type}]})).genotypes).toBe(true);
  });
  it('drops ChordVariantDisplay and LinearMarkDisplay with the displays skip',()=>{
    for(const type of ['ChordVariantDisplay','LinearMarkDisplay']){const r=mk({...ad(),displays:[{type}]});expect('genotypes' in tr(r)).toBe(false);expect(r.skipped).toEqual([{what:'displays of track v',reason:SKIP.displays}]);}
  });
  it('gives no genotypes to a BEDPE track',()=>{expect('genotypes' in tr(mk({adapter:{type:'BedpeAdapter',bedpeLocation:{uri:D+'s.bedpe'}},displays:[{type:'LinearVariantDisplay',genotypes:{show:true}}]}))).toBe(false);});
  it('skips each genotype slot once per track under genotypeSettings',()=>{
    const slots:Record<string,unknown>={rows:{field:'haplotype'},facet:[],filter:[],encoding:{},legend:{},records:{},variantLayout:'columns',connectors:{show:false},runClustering:true,clusterRegion:'x',height:300,heightMode:'fixed',growMaxHeight:5,renderingMode:'a',showReferenceAlleles:true,referenceDrawingMode:'a',rowHeight:3,colorBy:'x',groupBy:'x',showTree:true,featureColor:'red'};
    const r=mk({...ad({samplesTsvLocation:{uri:D+'s.tsv'},pedigreeLocation:{uri:D+'p.ped'}}),displays:[{type:'LinearVariantDisplay',genotypes:{show:true,reference:{show:true}},...slots},{type:'LinearVariantDisplay',rows:{color:'x'}}]});
    expect(r.skipped.filter(s=>s.reason===SKIP.genotypeSettings)).toEqual([{what:'genotypeSettings of track v',reason:SKIP.genotypeSettings}]);expect(tr(r).genotypes).toBe(true);
    expect(has(mk({...ad(),displays:[{type:'LinearVariantDisplay',height:9}]}),'genotypeSettings of track v')).toBe(1);
    expect(has(mk({...ad({samplesTsvLocation:{uri:D+'s.tsv'}})}),'genotypeSettings of track v')).toBe(1);
    const two=fromJBrowseConfig({tracks:[1,2].map(n=>({trackId:'t'+n,type:'VariantTrack',...ad(),displays:[{type:'LinearVariantDisplay',facet:[]}]}))});
    expect(two.skipped.filter(s=>s.reason===SKIP.genotypeSettings)).toEqual([{what:'genotypeSettings of 2 tracks',reason:SKIP.genotypeSettings}]);
  });
  it('drops tooltip, fetchSizeLimit and forceLoad silently',()=>{
    const r=mk({...ad(),displays:[{type:'LinearVariantDisplay',tooltip:{show:false},fetchSizeLimit:5,forceLoad:true}]});expect(r.skipped).toEqual([{what:'displays of track v',reason:SKIP.displays}]);
  });
  it('words the skip, and orders genotypes after arcs',()=>{
    expect(SKIP.genotypeSettings.endsWith('set genotypes on the track in browser.json')).toBe(true);expect(SKIP.samplesTsvLocation).toMatch(/; \w/);
    expect(Object.keys(orderConfig({tracks:[{genotypes:true,arcs:'on',scale:'each',format:'vcf',url:'u'} as TrackConfig]}).tracks![0] as object)).toEqual(['scale','arcs','genotypes','format','url']);
  });
});
