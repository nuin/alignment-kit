// @vitest-environment jsdom
import {describe,expect,it,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {checkConfig,SAMPLE_H,fnv8,formatOf,indexCandidates,leaf,pairFiles,resolveTrack,resolveTracks as all} from '../src/browser/config';
import type {TrackInput} from '../src/browser/types';
import {Assembly} from '../src/browser/assembly';
import {MAXTEXT,formatLocus,isLocus,parseLocus,tokenAt,tokens} from '../src/browser/locus';
import {BrowserTrackError} from '../src/formats/errors';
import {GT_H,TrackView,varHeight} from '../src/browser/track-view';
const bp=Blob.prototype as {arrayBuffer?:()=>Promise<ArrayBuffer>};
bp.arrayBuffer??=function(this:Blob){return new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result as ArrayBuffer);f.readAsArrayBuffer(this);});};
const F=(n:string,s=1)=>new File([new Uint8Array(s)],n);
const asm=(a?:object,c=[{name:'chr1',length:1000},{name:'chr2',length:500},{name:'chrM',length:16}])=>Assembly.load(a,[{contigs:async()=>c}]);
afterEach(()=>vi.unstubAllGlobals());
/** resolveTracks for lists that hold only good tracks. */
const resolveTracks=(t:TrackInput[],taken?:Set<string>)=>all(t,taken).map(x=>{if(x instanceof BrowserTrackError)throw x;return x;});
describe('inference',()=>{
  it('infers type, format and index candidates for every suffix row in the spec',()=>{
    expect(indexCandidates('a.bam','bam')).toEqual(['a.bam.bai','a.bai','a.bam.csi']);
    expect(indexCandidates('v.vcf.bgz','vcf')).toEqual(['v.vcf.bgz.tbi','v.vcf.bgz.csi']);
    expect(indexCandidates('r.fa.gz','fasta')).toEqual(['r.fa.gz.fai','r.fa.gz.gzi']);
    expect(indexCandidates('r.fa','fasta')).toEqual(['r.fa.fai']);
    for(const [u,f] of [['a.bw','bigwig'],['a.bb','bigbed'],['a.2bit','twobit'],['a.vcf','vcf'],['a.bed','bed']] as const)expect(indexCandidates(u,f)).toEqual([]);
    expect(indexCandidates('x.BAM','bam')[1]).toBe('x.bai');
    const rows:[string,string,string][]=[['a.bam','bam','alignment'],['a.vcf.gz','vcf','variant'],['a.VCF.BGZ','vcf','variant'],['a.gff3.gz','gff3','feature'],['a.gff','gff3','feature'],['a.gtf.gz','gtf','feature'],['a.bed.gz','bed','feature'],['a.bedgraph.gz','bedgraph','signal'],['a.bb','bigbed','feature'],['a.bigbed','bigbed','feature'],['a.bw','bigwig','signal'],['a.BigWig','bigwig','signal'],['a.fna','fasta','sequence'],['a.fasta.gz','fasta','sequence'],['a.2bit','twobit','sequence']];
    for(const [u,f,t] of rows){const [r]=resolveTracks([u]);expect([r.format,r.type]).toEqual([f,t]);expect(formatOf(u)).toBe(f);}
  });
  it('keeps the query string on derived index URLs',()=>{
    expect(indexCandidates('https://h/a.bam?sig=1','bam')[0]).toBe('https://h/a.bam.bai?sig=1');
    const [r]=resolveTracks(['https://h/a.bam?sig=1']);expect(r.indexTried[0]).toBe('https://h/a.bam.bai?sig=1');
  });
  it('hashes the URL without its query',()=>{
    const [a]=resolveTracks(['https://h/a.bam?sig=1']),[b]=resolveTracks(['https://h/a.bam?sig=2']);
    expect(a.id).toBe(b.id);expect(a.id).toMatch(/^[0-9a-f]{8}$/);expect(fnv8('a')).toBe('e40c292c');
    expect(resolveTracks([{file:F('x.bam',5)}])[0].id).toBe(fnv8('x.bam:5'));
    expect(resolveTracks(['https://h/a.bam','https://h/a.bam','https://h/a.bam']).map(t=>t.id.length)).toEqual([8,10,10]);
    expect(resolveTracks(['https://h/a.bam','https://h/a.bam'])[1].id).toBe(a.id+'-2');
  });
  it('explicit type, format, index and id override inference',()=>{
    const [r]=resolveTracks([{url:'https://h/data',format:'bed',type:'signal',index:'https://h/i.tbi',id:'mine',name:'N',gzi:'https://h/g'}]);
    expect([r.id,r.format,r.type,r.name,r.index,r.gzi,r.indexTried]).toEqual(['mine','bed','signal','N','https://h/i.tbi','https://h/g',[]]);
    const [t]=resolveTracks([{text:'chr1\t1\t2\n',format:'bed'}]);expect(t.data).toHaveProperty('length',9);
    const f=F('z.bam');expect(resolveTracks([{file:f,index:F('z.bai')}])[0].index).toBeInstanceOf(File);
  });
  it('rejects tracks it cannot place, each with its own track error',()=>{
    expect(()=>resolveTrack({url:'a.bam',text:'x'})).toThrow(BrowserTrackError);
    expect(()=>resolveTrack('https://h/mystery.dat')).toThrow(/Cannot tell the format/);
    const taken=new Set<string>(),list=all(['https://h/a.vcf.gz','https://h/mystery.dat',{url:'a.bam',text:'x',name:'two'},{},'http://[x/a.bam','https://h/b.bed'],taken);
    expect(list.map(x=>x instanceof BrowserTrackError?x.code:x.format)).toEqual(['vcf','format','format','format','format','bed']);
    const bad=list.filter(x=>x instanceof BrowserTrackError);
    expect(bad.map(e=>e.trackId)).toEqual([fnv8('https://h/mystery.dat'),fnv8(new URL('a.bam',location.href).href),fnv8(''),fnv8('http://[x/a.bam')]);
    expect(bad[1].message).toContain('(two)');expect(bad[3].message).toContain('not a valid URL');
    expect([...taken]).toHaveLength(6);
  });
  it('never gives an ID that is in use, across calls',()=>{
    const taken=new Set<string>(),[a]=resolveTracks(['https://h/a.bam'],taken),[b]=resolveTracks(['https://h/a.bam?sig=2'],taken);
    expect(b.id).toBe(a.id+'-2');expect(resolveTrack('https://h/a.bam',taken).id).toBe(a.id+'-3');expect(taken).toEqual(new Set([a.id,a.id+'-2',a.id+'-3']));
    expect(resolveTrack({url:'https://h/x.bam',id:'mine'},new Set(['mine','mine-2'])).id).toBe('mine-3');
    // Without a set, each call starts empty.
    expect(resolveTrack('https://h/a.bam').id).toBe(a.id);
  });
  it('resolves a relative string against the page URL',()=>{
    expect(resolveTracks(['data/a.bam'])[0].data).toBe(new URL('data/a.bam',location.href).href);
    expect(resolveTracks([{url:'x.bam',index:'x.bai'}])[0].index).toBe(new URL('x.bai',location.href).href);
  });
  it('pairs dropped files with their indexes in any order',()=>{
    const t=pairFiles([F('c.bai'),F('a.bam.bai'),F('b.vcf.gz.tbi'),F('a.bam'),F('c.bam'),F('b.vcf.gz'),F('r.fa.gz'),F('r.fa.gz.gzi'),F('r.fa.gz.fai'),F('junk.txt')]);
    expect(t).toHaveLength(5);
    expect(t.map(x=>(x.file as File).name)).toEqual(['a.bam','c.bam','b.vcf.gz','r.fa.gz','junk.txt']);
    expect(t.map(x=>(x.index as File|undefined)?.name)).toEqual(['a.bam.bai','c.bai','b.vcf.gz.tbi','r.fa.gz.fai',undefined]);
    expect((t[3].gzi as File).name).toBe('r.fa.gz.gzi');
  });
});
describe('assembly',()=>{
  it('maps contig names exact first, then aliases, then normContig',async()=>{
    const a=await asm({aliases:{chr2:['two']}});
    expect(a.canonical('chr1')).toBe('chr1');expect(a.canonical('1')).toBe('chr1');expect(a.canonical('2')).toBe('chr2');expect(a.canonical('MT')).toBe('chrM');expect(a.canonical('two')).toBe('chr2');expect(a.canonical('zz')).toBeUndefined();
    a.bind('t',['1','2','MT','zz']);
    expect(a.fileName('t','chr1')).toBe('1');expect(a.fileName('t','chrM')).toBe('MT');expect(a.fileName('t','chr3')).toBeUndefined();expect(a.fileName('nope','chr1')).toBeUndefined();
    a.bind('u',['1','chr1']);expect(a.fileName('u','chr1')).toBe('chr1');
  });
  it('builds the contig list without an assembly from the first track with lengths',async()=>{
    const a=await Assembly.load(undefined,[{contigs:async()=>{throw new Error('x');}},{contigs:async()=>[]},{contigs:async()=>[{name:'c',length:9}]},{contigs:async()=>[{name:'d',length:1}]}]);
    expect(a.contigs).toEqual([{name:'c',length:9}]);
    expect((await Assembly.load(undefined,[])).contigs).toEqual([]);
  });
  it('takes names and lengths from the assembly sequence the host opened, and its failure rejects',async()=>{
    const seq={contigs:async()=>[{name:'chr1',length:40000},{name:'chr2',length:12000}]};
    const a=await Assembly.load({name:'t',sequence:'ref.2bit',chromSizes:'https://h/s.txt'},[{contigs:async()=>[{name:'no',length:1}]}],{sequence:seq});
    expect(a.name).toBe('t');expect(a.contigs.map(c=>c.name)).toEqual(['chr1','chr2']);
    const no=new BrowserTrackError('no-index','No index found for ref.fa.','f');
    await expect(Assembly.load({sequence:'ref.fa'},[{contigs:async()=>[{name:'c',length:1}]}],{sequence:{contigs:()=>Promise.reject(no)}})).rejects.toBe(no);
    await expect(Assembly.load({sequence:'ref.fa'},[{contigs:async()=>[{name:'c',length:1}]}])).rejects.toThrow(/through the host/);
  });
});
describe('remote tables',()=>{
  it('reads chromSizes and an alias table when there is no sequence',async()=>{
    const files:Record<string,Uint8Array<ArrayBuffer>>={'/s.txt':new TextEncoder().encode('chr1\t100\r\nchr2\t50\n#x\n\nbad\tx\n'),'/al.txt':new TextEncoder().encode('# c\nchr1\tone\ttwo\r\nchr2\tdos\n')};
    vi.stubGlobal('fetch',vi.fn(async(u:string,i:RequestInit={})=>{const body=files[new URL(u).pathname],r=new Headers(i.headers).get('range'),m=r&&/bytes=(\d+)-(\d+)/.exec(r);
      return m?new Response(body.slice(+m[1],+m[2]+1) as BodyInit,{status:206,headers:{'content-range':`bytes ${m[1]}-${Math.min(+m[2],body.length-1)}/${body.length}`}}):new Response(body as BodyInit,{headers:{'content-length':String(body.length)}});}));
    const a=await Assembly.load({chromSizes:'https://h/s.txt',aliases:'https://h/al.txt'},[{contigs:async()=>[{name:'ignored',length:1}]}]);
    expect(a.contigs).toEqual([{name:'chr1',length:100},{name:'chr2',length:50}]);
    expect(a.canonical('two')).toBe('chr1');expect(a.canonical('dos')).toBe('chr2');expect(a.aliases).toEqual([['chr1','one','two'],['chr2','dos']]);
  });
});
describe('locus',()=>{
  it('parses every locus form',async()=>{
    const a=await asm({aliases:{chr1:['one']}},[{name:'chr1',length:5e6},{name:'chr2',length:500}]);
    const p=(t:string)=>parseLocus(t,a);
    expect(p('chr1:100-200')).toEqual({contig:'chr1',start:100,end:200});
    expect(p('chr1:1,000-2,000')).toEqual({contig:'chr1',start:1000,end:2000});
    expect(p('chr1:1.5M-1.6M')).toEqual({contig:'chr1',start:1.5e6,end:1.6e6});
    expect(p('chr1:12345')).toEqual({contig:'chr1',start:12295,end:12394});
    expect(p('chr1')).toEqual({contig:'chr1',start:1,end:5e6});
    expect(p('1:100-200')?.contig).toBe('chr1');expect(p('one:5-9')?.contig).toBe('chr1');
    expect(p('chr1:100..200')).toEqual({contig:'chr1',start:100,end:200});
    expect(p('chr1:2k-3K')).toEqual({contig:'chr1',start:2000,end:3000});
    expect(p('  chr2 ')?.end).toBe(500);
    expect(p('chr9:1-5')).toBeUndefined();expect(p('chr1:x-y')).toBeUndefined();expect(p('chr1:abc')).toBeUndefined();expect(p('')).toBeUndefined();
    const names=(q:string)=>q==='BRCA1'?{contig:'chr2',start:10,end:90}:undefined;
    expect(parseLocus('BRCA1',a,names)).toEqual({contig:'chr2',start:10,end:90});expect(parseLocus('nope',a,names)).toBeUndefined();
  });
  it('clamps loci at contig edges',async()=>{
    const a=await asm(undefined,[{name:'chr1',length:1000},{name:'tiny',length:30}]),p=(t:string)=>parseLocus(t,a);
    expect(p('chr1:10')).toEqual({contig:'chr1',start:1,end:100});
    expect(p('chr1:0-50')).toEqual({contig:'chr1',start:1,end:50});
    expect(p('chr1:900-5000')).toEqual({contig:'chr1',start:900,end:1000});
    expect(p('chr1:1000')).toEqual({contig:'chr1',start:901,end:1000});
    expect(p('chr1:200-100')).toEqual({contig:'chr1',start:100,end:200});
    expect(p('chr1:5000-6000')).toEqual({contig:'chr1',start:1000,end:1000});
    expect(p('tiny:15')).toEqual({contig:'tiny',start:1,end:30});
    const u=await Assembly.load(undefined,[]);expect(parseLocus('x',u)).toBeUndefined();
    const z=await asm(undefined,[{name:'z',length:0}]);expect(parseLocus('z:5-9',z)).toEqual({contig:'z',start:5,end:9});expect(parseLocus('z',z)).toEqual({contig:'z',start:1,end:1});
  });
  it('formats a locus with thousands separators',()=>{
    expect(formatLocus({contig:'chr17',start:43044295,end:43125483})).toBe('chr17:43,044,295-43,125,483');
    expect(formatLocus({contig:'c',start:1,end:100})).toBe('c:1-100');
  });
});
describe('long input',()=>{
  it('a locus text over 500 characters is no locus, as in a saved state',async()=>{
    const a=await asm(),big='chr1:'+'1'.repeat(600);
    expect(parseLocus(big,a)).toBeUndefined();expect(isLocus(big,a)).toBe(false);
    const t=Date.now();expect(isLocus('chr1:'+'1'.repeat(200_000),a)).toBe(false);expect(parseLocus('chr1:'+'1'.repeat(200_000),a)).toBeUndefined();expect(Date.now()-t).toBeLessThan(500);
    expect(parseLocus('chr1:10-20',a)).toEqual({contig:'chr1',start:10,end:20});
  });
  it('leaf drops trailing slashes in linear time',()=>{
    expect(leaf('https://h.org/a/b///')).toBe('b');expect(leaf('https://h.org/a/b')).toBe('b');expect(leaf('///')).toBe('');
    const t=Date.now();expect(leaf('https://h.org/'+'/'.repeat(200_000)+'a')).toBe('a');expect(leaf('/'.repeat(200_000)+'?x')).toBe('');expect(Date.now()-t).toBeLessThan(500);
  });
});
describe('locus tokens',()=>{
  it('splits on runs of whitespace',()=>{
    expect(tokens('BRCA1 BRCA2  chr13:32,315,508-32,400,268')).toEqual(['BRCA1','BRCA2','chr13:32,315,508-32,400,268']);
    expect(tokens('a\tb\nc\r\n d')).toEqual(['a','b','c','d']);
    expect(tokens('  a  ')).toEqual(['a']);expect(tokens('')).toEqual([]);expect(tokens(' \t\n')).toEqual([]);
  });
  it('keeps a double-quoted run as one token without its quotes',()=>{
    expect(tokens('"heat shock protein" BRCA2')).toEqual(['heat shock protein','BRCA2']);
    expect(tokens('BRCA2 "heat shock protein"')).toEqual(['BRCA2','heat shock protein']);
    expect(tokens('a "b c')).toEqual(['a','b c']);expect(tokens('"b\tc" d')).toEqual(['b\tc','d']);
    expect(tokens('a"b c"d')).toEqual(['a','b c','d']);
    expect(tokens('"" a "')).toEqual(['a']);
  });
  it('takes at most 2,400 characters',()=>{
    expect(MAXTEXT).toBe(2400);
    expect(tokens('a'.repeat(2401))).toBeUndefined();expect(tokens('a'.repeat(2400))).toEqual(['a'.repeat(2400)]);
    const nine=Array.from({length:9},(_,i)=>String(i).repeat(200)),text=nine.join(' ');
    expect(text.length).toBe(1808);expect(tokens(text)).toEqual(nine);
  });
  it('scans 1,200 names and refuses 10,000 in under 50 ms each',()=>{
    const one=Array.from({length:1200},()=>'a').join(' ');expect(one.length).toBe(2399);
    let t=performance.now();const r=tokens(one);expect(performance.now()-t).toBeLessThan(50);
    expect(r).toHaveLength(1200);expect(r![1199]).toBe('a');
    const many=Array.from({length:10_000},(_,i)=>'G'+i).join(' ');
    t=performance.now();expect(tokens(many)).toBeUndefined();expect(performance.now()-t).toBeLessThan(50);
  });
  it('tokenAt gives the span of the token under the caret',()=>{
    const t='BRCA1  "heat shock" chr1:5';
    expect(tokenAt(t,0)).toEqual([0,5]);expect(tokenAt(t,3)).toEqual([0,5]);expect(tokenAt(t,5)).toEqual([0,5]);
    expect(tokenAt(t,6)).toEqual([6,6]);
    expect(tokenAt(t,7)).toEqual([7,19]);expect(tokenAt(t,12)).toEqual([7,19]);expect(tokenAt(t,19)).toEqual([7,19]);
    expect(tokenAt(t,20)).toEqual([20,26]);expect(tokenAt(t,26)).toEqual([20,26]);
    expect(t.slice(...tokenAt(t,12))).toBe('"heat shock"');
    expect(tokenAt('a "b c',4)).toEqual([2,6]);expect(tokenAt('a "b c',6)).toEqual([2,6]);
    expect(tokenAt('',0)).toEqual([0,0]);expect(tokenAt('a  ',3)).toEqual([3,3]);expect(tokenAt('BRCA',2)).toEqual([0,4]);
  });
});

describe('release 3a config',()=>{
  it('reports a trackMeta that is not a non-blank URL or a File',()=>{
    const [e]=checkConfig({trackMeta:5 as never});
    expect(e).toMatchObject({code:'format',trackId:'config',message:'trackMeta: 5 is not a URL or a File'});expect(e.fix).toBe("Set trackMeta like this:\ntrackMeta: 'https://data.example.org/tracks.tsv'");
    expect(checkConfig({trackMeta:new Blob(['x']) as never})[0].message).toBe('trackMeta: a Blob is not a URL or a File');
    expect(checkConfig({trackMeta:'  '})[0].message).toBe('trackMeta: "  " is not a URL or a File');
    expect(checkConfig({trackMeta:'tracks.tsv'})).toEqual([]);expect(checkConfig({trackMeta:new File(['x'],'t.tsv')})).toEqual([]);
  });
  it('reports a bad category once per track and names the first dropped metadata key',()=>{
    const es=checkConfig({tracks:[{url:'a.bw',category:['a/b']},{url:'b.bw',metadata:{tissue:'liver',n:5 as never,m:6 as never}},{url:'c.bw',category:['A'],metadata:{t:'x'}}]});
    expect(es.map(e=>e.message)).toEqual(['tracks[0].category: ["a/b"] is not a list of 1 to 8 names of 1 to 64 characters without a slash','tracks[1].metadata.n: 5 is not a text of at most 200 characters']);
    expect(es.every(e=>e.trackId==='config'&&e.code==='format')).toBe(true);
  });
  it('infers bedpe from .bedpe, .bedpe.gz and .bedpe.bgz, as a variant track, and tries .tbi then .csi for the gzip names',()=>{
    for(const u of ['https://h/x.bedpe','https://h/x.bedpe.gz','https://h/x.BEDPE.bgz'])expect([resolveTrack(u).format,resolveTrack(u).type]).toEqual(['bedpe','variant']);
    expect(indexCandidates('x.bedpe.gz','bedpe')).toEqual(['x.bedpe.gz.tbi','x.bedpe.gz.csi']);expect(indexCandidates('x.bedpe.bgz','bedpe')).toEqual(['x.bedpe.bgz.tbi','x.bedpe.bgz.csi']);expect(indexCandidates('x.bedpe','bedpe')).toEqual([]);
    expect(formatOf('x.bed.gz')).toBe('bed');expect(formatOf('x.bedpe')).toBe('bedpe');
  });
  it('loads a {text, format: "bedpe"} track in memory',()=>{
    const [t]=all([{text:'chr1\t1\t2\tchr2\t3\t4\n',format:'bedpe'}]);expect(t).not.toBeInstanceOf(BrowserTrackError);const r=t as {format:string;type:string};expect([r.format,r.type]).toEqual(['bedpe','variant']);
  });
  it('refuses a wrong arcs value with the badKey text and keeps arcs on a signal track',()=>{
    const e=checkConfig({tracks:[{url:'a.vcf.gz',arcs:'x' as 'on'}]});expect(e).toHaveLength(1);expect(e[0].message).toBe('tracks[0].arcs: "x" is not \'on\' or \'off\'');expect(e[0].fix).toContain("arcs: 'off'");
    expect(checkConfig({tracks:[{url:'a.vcf.gz',arcs:'on'},{url:'b.vcf.gz',arcs:'off'},{url:'a.bw',arcs:'on'}]})).toEqual([]);
    expect(resolveTrack({url:'https://h/a.bw',arcs:'on'}).options.arcs).toBe('on');
  });
  it('checkConfig rejects mateLinks: 1 with the badKey text, as for quality',()=>{
    const e=checkConfig({tracks:[{url:'a.bam',mateLinks:1 as never}]});expect(e).toHaveLength(1);expect(e[0].message).toBe('tracks[0].mateLinks: 1 is not true or false');expect(e[0].fix).toContain('mateLinks: false');
    expect(checkConfig({tracks:[{url:'a.bam',mateLinks:false}]})).toEqual([]);
  });
  it('checks genotypes and sampleHeight',()=>{
    const V={url:'a.vcf.gz'};
    expect(checkConfig({tracks:[{...V,genotypes:'yes' as never}]})[0].message).toContain('tracks[0].genotypes');
    expect(checkConfig({tracks:[{...V,genotypes:'yes' as never}]})[0].fix).toContain('genotypes: true }]');
    expect(checkConfig({tracks:[{url:'a.bed',genotypes:true}]})).toHaveLength(1);
    expect(checkConfig({tracks:[{url:'a.bed',genotypes:true}]})[0].message).toContain('set on a VCF track only');
    expect(checkConfig({tracks:[{url:'a.bedpe',genotypes:true}]})).toHaveLength(1);
    expect(checkConfig({tracks:[{...V,sampleHeight:2 as never}]})[0].message).toContain("'auto', 8, 4 or 1");
    expect(checkConfig({tracks:[{...V,sampleHeight:2 as never}]})[0].fix).toContain('sampleHeight: 4 }]');
    for(const s of ['auto',8,4,1] as const)expect(checkConfig({tracks:[{...V,genotypes:true,sampleHeight:s}]})).toEqual([]);
  });
  it('gives a genotype track 160 px more',()=>{
    const mk=(o:object,large=false)=>new TrackView('a','A',resolveTrack({url:'https://h/a.vcf.gz',...o}),o,{} as never,large).height;
    expect([mk({genotypes:true}),mk({genotypes:true,arcs:'on'}),mk({genotypes:true},true),mk({genotypes:true,arcs:'on'},true),mk({genotypes:true,height:300}),mk({})]).toEqual([200,230,210,248,300,40]);
    expect(GT_H).toBe(160);expect(SAMPLE_H).toEqual([8,4,1]);
  });
  it('lists .bedpe in the Cannot tell the format fix',()=>{
    try{resolveTrack('https://h/mystery.dat');expect.unreachable();}catch(x){expect((x as BrowserTrackError).fix).toContain('.bed, .bedpe, .bb');}
  });
  it('defaults a variant track to 70 px (88 large) under arcs on or for bedpe, else 40 (50); a set height wins',()=>{
    expect([varHeight('on','vcf',false),varHeight(undefined,'bedpe',true),varHeight(undefined,'vcf',false),varHeight('off','vcf',true),varHeight(undefined,undefined,false)]).toEqual([70,88,40,50,40]);
    expect(varHeight('off','bedpe',false)).toBe(70);
    const mk=(o:object,large=false)=>new TrackView('a','A',resolveTrack({url:'https://h/a.vcf.gz',...o}),o,{} as never,large).height;
    expect([mk({arcs:'on'}),mk({arcs:'on'},true),mk({}),mk({arcs:'on',height:33}),mk({height:33})]).toEqual([70,88,40,33,33]);
    expect(new TrackView('b','B',resolveTrack('https://h/b.bedpe'),{},{} as never).height).toBe(70);
  });
  it('drops an arcs value outside ALLOWED in the track view, as for junctions',()=>{
    const v=new TrackView('a','A',resolveTrack('https://h/a.vcf.gz'),{arcs:'x' as 'on'},{} as never);expect('arcs' in v.options).toBe(false);expect(v.height).toBe(40);
    expect(new TrackView('a','A',resolveTrack('https://h/a.vcf.gz'),{arcs:'off'},{} as never).options.arcs).toBe('off');
  });
});
