import {readFileSync,readdirSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {checkConfig} from '../src/browser/config';
import {OPTS as CHECK} from '../src/browser-cli/check';
import {OPTS as IMPORT} from '../src/browser-cli/import';
import {OPTS as PREP} from '../src/browser-cli/prep';
import {letter} from '../src/browser/draw/alignment';
import {need,PANES_MAX} from '../src/browser/pane';
import {MAXTEXT} from '../src/browser/locus';
import {line,saCut,splitContig,splitFull,splitLong,splitNarrow,splitNone,splitShown,splitSingle} from '../src/browser/msg';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
/** The first numbered heading after `## Upgrading`; one `## Unreleased` is allowed, only directly above it. */
const changelogHead=(log:string)=>{
  const heads=log.slice(log.indexOf('## Upgrading')+12).split('\n').filter(l=>l.startsWith('## ')).map(l=>l.slice(3)),un=log.split('\n').filter(l=>l==='## Unreleased').length;
  const version=/^(\d+\.\d+\.\d+)/.exec(heads[heads[0]==='Unreleased'?1:0]??'')?.[1];
  return {version,unreleasedOk:un===0||(un===1&&heads[0]==='Unreleased')};
};
describe('changelogHead',()=>{
  const mk=(...h:string[])=>'# Changelog\n\n## Upgrading\n\ntext\n\n'+h.map(x=>x+'\n\n- x\n').join('\n');
  it('reads the version below one Unreleased heading, or the first heading without one',()=>{
    expect(changelogHead(mk('## Unreleased','## 0.8.0 (2026-12-15)','## 0.7.0 (2026-12-01)'))).toEqual({version:'0.8.0',unreleasedOk:true});
    expect(changelogHead(mk('## 0.8.0 (2026-12-15)'))).toEqual({version:'0.8.0',unreleasedOk:true});
  });
  it('rejects a second Unreleased heading and one below a version heading',()=>{
    expect(changelogHead(mk('## Unreleased','## Unreleased','## 0.8.0 (2026-12-15)')).unreleasedOk).toBe(false);
    expect(changelogHead(mk('## 0.8.0 (2026-12-15)','## Unreleased')).unreleasedOk).toBe(false);
    expect(changelogHead(mk('## Unreleased','## 0.8.0 (2026-12-15)','## Unreleased')).unreleasedOk).toBe(false);
  });
});
describe('genome browser docs',()=>{
  const ref=read('docs/reference/genome-browser.md');
  it('says four packages and publishes the browser from release.yml',()=>{
    const readme=read('README.md'),rel=read('docs/RELEASE.md');
    expect(readme).toContain('The four packages are released');
    expect(readme).not.toMatch(/four packages[^\n]*0\.7\.0/);
    expect(readme).not.toContain('not on npm yet');
    expect(rel).toMatch(/all four packages[\s\S]*`packages\/genome-browser`/);
    expect(rel).toMatch(/^- Names: [^\n]*`@nuin\/genome-browser`/m);
    expect(rel).not.toMatch(/four packages carry the same version, `0\.7\.0`/);
    expect(rel).toContain('`release.yml` publishes all four packages');expect(read('.github/workflows/release.yml')).toContain('packages/synteny-canvas packages/genome-browser .');
    expect(rel).not.toContain('both `packages/*/package.json`');
  });
  it('lists the browser and the token changes in 0.7.0 with four packages, and keeps the 2b lines in 0.8.0',()=>{
    const log=read('CHANGELOG.md'),v7=log.slice(log.indexOf('## 0.7.0'),log.indexOf('## 0.6.0'));
    expect(log.indexOf('## 0.8.0')).toBeGreaterThan(-1);expect(log.indexOf('## 0.8.0')).toBeLessThan(log.indexOf('## 0.7.0'));
    expect(log.slice(log.indexOf('## 0.8.0'),log.indexOf('## 0.7.0'))).not.toMatch(BAN);
    expect(v7).toContain('### Added: `@nuin/genome-browser`');
    expect(v7).toContain('### Changed: `@nuin/msa-canvas`, `@nuin/genome-canvas` and `@nuin/synteny-canvas`');
    for(const t of ['`#8a5200`','`#b96f00`'])expect(v7).toContain(t);expect(v7).not.toContain('`--ak-font` is now set');
    expect(v7).toContain('Four packages now release together');
  });
  it('gives the --ak-font and --ak-warn defaults of src/tokens.json and says --ak-font works on an ancestor',()=>{
    const c=read('docs/reference/configuration.md'),all=JSON.parse(read('src/tokens.json')),tok={...all.light,...all.fallback},row=(k:string)=>c.split('\n').find(l=>l.startsWith('| `'+k+'`'))??'';
    expect(row('--ak-font').replace(/, /g,',')).toContain(tok['--ak-font']);
    expect(row('--ak-warn')).toContain('`'+tok['--ak-warn']+'`');
    expect(c).toContain('`--ak-font` is only read, with the default above as its fallback');expect(c).toContain('`body { --ak-font: Inter, sans-serif; }`');
  });
  it('states the support floor with the container query row',()=>{
    const ref=read('docs/reference/genome-browser.md');
    expect(ref).toContain('Chrome 105, Firefox 114 and Safari 16.4 or later');
    expect(ref).toContain('| Container queries (`@container`), `css.at-rules.container` | 105 | 110 | 16 |');
    expect(ref).not.toContain('Chrome 103,');
    expect(read('src/browser/style.css')).toContain('@container');
  });
  it('matches the API, inference and entries of the code',()=>{
    const ref=read('docs/reference/genome-browser.md'),b=read('src/browser/browser.ts');
    expect(b).toContain('async addTrack(t:TrackInput):Promise<string>');expect(b).toContain('removeTrack(id:string):void');
    expect(ref).toContain('`addTrack` resolves with the track ID. `removeTrack` returns nothing');
    expect(read('src/browser/config.ts')).toContain(String.raw`[/\.gff3?(\.b?gz)?$/,'gff3']`);
    expect(ref).toContain('| `.gff3.gz`, `.gff.gz`, `.gtf.gz`, `.bed.gz`, `.bedgraph.gz`, and the same with `.bgz` |');
    expect(ref).toContain('| `.fa.gz`, `.fasta.gz`, `.fna.gz`, and the same with `.bgz` | sequence | `.fai` and `.gzi` |');
    const entries=ref.slice(ref.indexOf('## Entries'));
    for(const k of Object.keys(JSON.parse(read('packages/genome-browser/package.json')).exports))expect(entries,k).toContain(k==='.'?'`@nuin/genome-browser`':'`'+k.slice(1)+'`');
  });
  it('ships every benchmark JSON that docs/performance.md links',()=>{
    const files=JSON.parse(read('package.json')).files as string[],links=[...read('docs/performance.md').matchAll(/\]\(([\w-]+\.json)\)/g)].map(m=>'docs/'+m[1]);
    expect(links).toContain('docs/genome-browser-benchmark-results.json');
    for(const l of links)expect(files,l).toContain(l);
  });
  it('describes in CLAUDE.md the genome modules the browser imports and every demo page',()=>{
    const md=read('CLAUDE.md'),walk=(d:string):string[]=>readdirSync(new URL('../'+d,import.meta.url),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):/\.(ts|js)$/.test(e.name)?[d+'/'+e.name]:[]);
    const users=[...walk('src/formats'),...walk('src/browser')].filter(f=>/from ?'(\.\.\/)+genome\//.test(read(f)));
    expect(md).not.toContain('reuses no `genome/`');
    expect(md).toContain(`${users.length} files in \`src/formats/\` and \`src/browser/\` import \`src/genome/bgzf.ts\`, \`tabix.ts\`, \`contigs.ts\` and \`source.ts\``);
    const pages=[...read('vite.config.ts').matchAll(/resolve\('((?:[\w/]+\/)?)index\.html'\)/g)].map(m=>m[1].replace(/\/$/,''));
    expect(md).toContain(`Vite build of the ${pages.length} demo pages`);
    for(const p of pages.filter(p=>p.startsWith('examples/')))expect(md).toContain('/'+p);
    expect(md).toContain('Tailwind CLI build of `src/browser/style.css`, checked by `assertInRoot`');
  });
  it('documents size, setSize and the large values, and lists them under 0.7.0',()=>{
    for(const t of ['| `size` | `\'compact\'` (default) or `\'large\'`','| `setSize(size)` |','`data-size` (`compact`, `large`)','| 11, 12, 13, 17 px | 12, 14, 15, 19 px |','| `--ak-control` | 28 px | 32 px |','| 152 px | 184 px |','| 24, 70, 196, 58, 40 px | 30, 88, 245, 72, 50 px |','| Footer legend | 1 line (2 under 560 px) | 2 lines |','The export figure uses the same sizes as the screen'])expect(ref,t).toContain(t);
    expect(read('src/browser/browser.ts')).toContain("setSize(size:'compact'|'large'):void");
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## 0.7.0'),log.indexOf('## 0.6.0'));
    expect(un).toContain("- `size: 'large'` and `setSize(size)`");expect(un).toContain('The demo uses `size: \'large\'` and fills the window');
  });
  it('keeps the copy rules and keyboard rows of the UI spec',()=>{
    for(const t of ["`'\\''`",'tab-separated line','select its text','Enter or Space on a track menu button','Left, Right in a segmented control','aria-live','aria-modal'])expect(ref).toContain(t);
  });
  it('has no blank line after the genome-canvas Changed heading',()=>{
    expect(read('CHANGELOG.md')).not.toMatch(/### Changed: `@nuin\/genome-canvas`[^\n]*\n\n\n/);
  });
  it('keeps the compiled CSS row at its 14,336 byte cap, the demo Sample B track at 230 px and its spec at 34 rows',()=>{
    expect(JSON.parse(read('packages/genome-browser/size-budget.json'))['style.css']).toBe(14336);
    expect(read('examples/browser/main.ts')).toContain("id:'sample-b',junctions:'on',height:230}");
    expect(read('docs/superpowers/specs/2026-12-06-genome-browser-reads-design.md')).toContain('Sample B at 196 px (34 rows)');
    expect(read('src/browser/draw/alignment.ts')).toContain('Rows follow `readHeight`');
    expect(read('docs/performance.md')).toContain('`cli.js` from 25,600 to 26,624 (size 26,574), `svelte.js` from 81,920 to 82,944');
  });
  it('gives the genome browser entries headroom under Node 22 zlib',()=>{
    const b=JSON.parse(read('packages/genome-browser/size-budget.json'));
    for(const [k,v] of Object.entries({'index.js':65536,'react.js':66560,'svelte.js':65536,'vue.js':66560,'element.js':66560,'formats.js':22528,'browser-worker.js':32768}))expect(b[k],k).toBeGreaterThanOrEqual(v);
  });
  it('records the controller ruling on the normalized audit spans',()=>{
    const a=read('docs/source-similarity-audit.md');
    expect(a).toContain('Controller ruling: the target "no match above the thresholds" is met with explanation');
    expect(a).not.toContain('stays unmet');
    expect(a).not.toContain('does not meet the target');
  });
  it('records the release 2b screening: no byte-identical file, no exact match in a 2b file, 2 normalized spans',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-2b.json'));
    expect(a).toContain('### Release 2b files');expect(a).toContain('source-similarity-results-browser-2b.json');
    expect(r.corpora.map((c:{name:string})=>c.name)).toHaveLength(10);
    expect(r.corpora.every((c:{byteIdenticalFiles:number;exact:{in2bFiles:unknown[]}})=>c.byteIdenticalFiles===0&&c.exact.in2bFiles.length===0)).toBe(true);
    expect(r.corpora.find((c:{name:string})=>c.name==='pileup.js').exact.matches).toBe(0);
    const spans=r.corpora.flatMap((c:{normalized:{in2bFiles:{span:string}[]}})=>c.normalized.in2bFiles.map(x=>x.span));
    expect(spans.sort()).toEqual(['src/browser/cytobands.ts:22-22','src/browser/pane.ts:1-5']);
    expect(a).toContain('`src/browser/cytobands.ts:22`');expect(a).toContain('`src/browser/pane.ts:1-5`');
    // The table of the section holds the counts of the result file: matches (distinct local spans), exact then normalized.
    const sec=a.slice(a.indexOf('### Release 2b files')),cell=(n:number,d:number)=>n.toLocaleString('en-US')+(n?` (${d})`:'');
    type Co={name:string;exact:{matches:number;distinctLocalSpans:number};normalized:{matches:number;distinctLocalSpans:number}};
    const rowOf=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label+' |'));if(!l)throw new Error('no row for '+label);return l.split('|').slice(2,4).map(x=>x.trim());};
    for(const n of ['igv.js','jbrowse-components','cram-js','pileup.js']){const c=(r.corpora as Co[]).find(x=>x.name===n)!;expect(rowOf(n),n).toEqual([cell(c.exact.matches,c.exact.distinctLocalSpans),cell(c.normalized.matches,c.normalized.distinctLocalSpans)]);}
    const rest=(r.corpora as Co[]).filter(x=>!['igv.js','jbrowse-components','cram-js','pileup.js'].includes(x.name));expect(rest).toHaveLength(6);
    expect(rest.every(c=>c.exact.matches===0&&c.normalized.matches===0)).toBe(true);expect(rowOf('bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle')).toEqual(['0','0']);
    expect(a).toContain(`(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`);
  });
  it('records the 3 release 2c gates of the benchmark file in the table of performance.md, with exact values',()=>{
    const perf=read('docs/performance.md'),res=JSON.parse(read('docs/genome-browser-benchmark-results-0.8.0.json')),i=perf.indexOf('### Release 2c gates'),sec=perf.slice(i,perf.indexOf('\n## ',i));
    expect(i).toBeGreaterThan(0);
    const cells=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    // The results file holds the run of the 2c record: each cell is the file's value rounded to the cell's own decimals.
    const gates:[string,string][]=[['8 regions on chr1','8 regions pan p95 ms'],['4 regions on the 30x bench BAM','4 regions, 30x reads, first draw over 1 region'],['ideogram draw on the densest contig','ideogram draw ms per frame (mean of 300, chr1, 70 rows)']];
    for(const [row,name] of gates){
      const g=(res.gates as {name:string;value:number;limit:number;pass:boolean}[]).find(x=>x.name===name)!,[,limit,measured,result]=cells(row);
      expect(g,name).toBeDefined();expect(g.pass,name).toBe(true);expect(num(limit),name).toBe(g.limit);expect(result,name).toBe('met');
      expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
    expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(22);expect(sec).toContain('22 of 22');
  });
  it('records the 5 release 3a gates of the frozen results file in performance.md',()=>{
    const perf=read('docs/performance.md'),res=JSON.parse(read('docs/genome-browser-benchmark-results-3a.json')),i=perf.indexOf('### Release 3a gates'),sec=perf.slice(i,perf.indexOf('\n## ',i));
    expect(i).toBeGreaterThan(0);expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(27);expect(sec).toContain('27 of 27');
    const cells=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    const gates:[string,string][]=[['`createBrowser` with 5,000 hidden tracks','5,000 hidden tracks: createBrowser ms'],['selector open with 5,000 hidden tracks','5,000 hidden tracks: selector open ms'],['filter keystroke with 5,000 hidden tracks','5,000 hidden tracks: filter keystroke ms'],['one toggle in a folder of 200 rows','5,000 hidden tracks: toggle in a folder of 200 rows ms'],['requests to hidden track URLs','5,000 hidden tracks: requests to hidden track URLs']];
    for(const [row,name] of gates){
      const g=(res.gates as {name:string;value:number;limit:number;pass:boolean}[]).find(x=>x.name===name)!,[,limit,measured,result]=cells(row);
      expect(g,name).toBeDefined();expect(g.pass,name).toBe(true);expect(num(limit),name).toBe(g.limit);expect(result,name).toBe('met');
      expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
  });
  it('records the release 2c size rows against the 95,232 cap and drops the msa-canvas genome and synteny rows',()=>{
    const perf=read('docs/performance.md'),i=perf.indexOf('### Release 2c gates'),sec=perf.slice(i,perf.indexOf('\n## ',i)),caps=JSON.parse(read('packages/genome-browser/size-caps.json'));
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js','browser-worker.js','style.css','genome-browser.global.js']){
      const l=sec.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim());expect(+c[3].replace(/,/g,''),e).toBeLessThanOrEqual(caps[e]);expect(+c[2].replace(/,/g,''),e).toBe(caps[e]);
    }
    expect(perf).not.toContain('(`genome.js` 54,272 bytes');expect(perf).not.toContain('`msa-canvas synteny prep` of the 48.2 MiB PAF');
    expect(perf).not.toContain('(made by `msa-canvas synteny prep`');
  });
  it('names the package version in the first release heading of CHANGELOG and lists the 0.8.0 removals and fixes',()=>{
    const log=read('CHANGELOG.md'),v=JSON.parse(read('package.json')).version as string,h=changelogHead(log);
    expect(h.version).toBe(v);expect(h.unreleasedOk).toBe(true);expect(log).toMatch(new RegExp('^## '+v.replace(/\./g,'\\.')+' \\(\\d{4}-\\d\\d-\\d\\d\\)$','m'));
    const top=log.slice(log.indexOf('## '+v)),sec=top.slice(0,top.indexOf('\n## ',5));
    const breaking=sec.slice(sec.indexOf('### Breaking'),sec.indexOf('### Added'));
    expect(breaking).toContain('msa-canvas synteny prep');
    for(const k of ['/svelte/GenomeViewer.svelte','/svelte/SyntenyViewer.svelte','/genome','/genome/react','/genome/svelte','/genome/vue','/genome/element','/synteny','/synteny/react','/synteny/svelte','/synteny/vue','/synteny/element','/synteny/msa','/genome-worker.js','/synteny-worker.js','/msa-genome.global.js','/msa-synteny.global.js'])expect(breaking,k).toContain('`@nuin/msa-canvas'+k+'`');
    const fixed=sec.slice(sec.indexOf('### Fixed')).split('\n').filter(x=>x.startsWith('- '));expect(fixed.length).toBeGreaterThanOrEqual(11);
    expect(log.slice(0,log.indexOf('## '+v))).toContain('/genome/react');
  });
  it('records the release 2a screening as run, with its result file',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-2a.json'));
    expect(a).not.toContain('The screening was not run for these files');expect(a).toContain('source-similarity-results-browser-2a.json');
    expect(r.corpora.map((c:{name:string})=>c.name)).toHaveLength(10);expect(r.corpora.find((c:{name:string})=>c.name==='pileup.js').exact.matches).toBe(0);expect(r.corpora.every((c:{byteIdenticalFiles:number})=>c.byteIdenticalFiles===0)).toBe(true);
    expect(r.corpora.find((c:{name:string})=>c.name==='igv.js').exact.matches).toBe(0);
  });
});

const BAN=/[–—]|\b(significant|robust|comprehensive|leverage|scoped|precisely|buildable|seamless|simply|just|easy|powerful)\b/i;
const T=(t:object)=>({tracks:[t]});
/** Each 2a option: a config the check rejects and the example the row shows. */
const OPT2A:[string,object,string][]=[
  ['names',{names:5},"names: 'https://data.example.org/names.tsv.bgz'"],['highlights',{highlights:'chr1:1-2'},"highlights: ['chr1:1,000-2,000']"],
  ['frames',T({url:'x.2bit',frames:4}),'frames: 3'],['colorBy',T({url:'x.bam',colorBy:'red'}),"colorBy: 'strand'"],['colorTag',T({url:'x.bam',colorTag:'H'}),"colorTag: 'HP'"],
  ['group',T({url:'x.bam',group:0}),'group: 3001'],['groupKind',T({url:'x.bam',group:3001,groupKind:'snv'}),"groupKind: 'ins'"],['groupBy',T({url:'x.bam',groupBy:'name'}),"groupBy: 'tag'"],['groupTag',T({url:'x.bam',groupTag:'1'}),"groupTag: 'HP'"],
  ['pairs',T({url:'x.bam',pairs:'yes'}),'pairs: true'],['quality',T({url:'x.bam',quality:'no'}),'quality: false'],['junctions',T({url:'x.bam',junctions:'yes'}),"junctions: 'on'"],
  ['readHeight',T({url:'x.bam',readHeight:'tall'}),'readHeight: 4'],
  ['filterTag',T({url:'x.bam',filterTag:'RG'}),"filterTag: 'RG:sample1'"],['insertMin',T({url:'x.bam',insertMin:-1}),'insertMin: 250'],['insertMax',T({url:'x.bam',insertMax:1.5}),'insertMax: 450']
];
describe('genome browser release 2a docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),cli=read('docs/reference/genome-browser-cli.md'),rows=(t:string,k:string)=>t.split('\n').filter(l=>l.startsWith('| `'+k+'`'));
  it('gives every 2a option a row with type, default, example and the checkConfig message',()=>{
    for(const [k,c,ex] of OPT2A){
      const r=rows(ref.slice(ref.indexOf('### Options of release 2a')),k);expect(r.length,k).toBe(1);const cells=r[0].split(' | ');expect(cells.length,k).toBeGreaterThanOrEqual(6);
      expect(r[0],k).toContain('`'+ex+'`');
      const e=checkConfig(c as never);expect(e.length,k).toBeGreaterThan(0);expect(r[0],k).toContain('`'+e[0].message+'`');
    }
  });
  it('writes the combined option checks and the precedence of the groupings',()=>{
    for(const t of ['`groupKind` without `group`','`group` or `sortBy` beside `groupBy: \'tag\'`','`insertMin` above `insertMax`','tag grouping, then allele grouping, then Sort at center'])expect(ref,t).toContain(t);
  });
  it('lists the API methods with the signatures of browser.ts',()=>{
    const b=read('src/browser/browser.ts').replace(/\s/g,''),d=ref.replace(/\s/g,'');
    for(const m of ['search(query:string,limit=10):Promise<NameHit[]>','goTo(text:string):Promise<Locus|undefined>','getHighlights():Highlight[]','setHighlights(list:(string|Highlight)[]):void']){expect(b.includes('async'+m)||b.includes(m),m).toBe(true);expect(d.replace(/[`\\]/g,''),m).toContain(m);}
    expect(ref).toContain('| `/jbrowse` |');
  });
  it('has the keyboard rows for h, Shift-drag and g',()=>{
    for(const t of ['| `h` |','| Shift+drag on the ruler |','| `g` on a focused alignment track |'])expect(ref,t).toContain(t);
  });
  it('rewrites the 4 release 1 reads lines and the legend line',()=>{
    for(const t of ['Without a sequence, reads draw without mismatch or allele colors.',"| `colorBy` | alignment | `'strand'` (default), `'mapq'` |",'Deletions, insertions and soft clips are not counted.','so the choice stays the same while panning.','alignment forward, reverse, mismatch by base'])expect(ref,t).not.toContain(t);
    for(const t of ['reads without a sequence still mark shared insertions and deletions and show `Load a sequence to mark shared base changes`','29 bytes per base','`other values: N reads`','`filterTag` holds at most 200 characters','cut a tag value past 32 characters','counts the junctions that overlap the fetched window','`not known: no XS or TS tag, or the tags differ`','one top row, keyed by its leftmost mate over the column','Precedence','no keyboard path','`first-of-pair forward`','`No reads at chr1:51`','`Grouped by HP: N groups`','`Grouping cleared`','Grouped at chr1:3,001: T 12 reads, reference 19 reads; depth 31, A 0, C 19, G 0, T 12, ins 0, del 0','a pair can appear or drop on a pan','insertions and deletions are counted','the junction keys follow the fetched window'])expect(ref,t).toContain(t);
  });
  it('documents the dynamic host chunk and the highlights state rule',()=>{
    for(const t of ['`worker: false` loads the track host by dynamic import, two extra files on first use','a state without the `highlights` key keeps `config.highlights`','`setState` replaces the whole view state'])expect(ref,t).toContain(t);
    const d=read('docs/superpowers/specs/2026-12-06-genome-browser-r2a-design.md');
    for(const t of ['dynamic import','one extra file on first use','a state without the key clears the highlights'])expect(d,t).toContain(t);
  });
  it('lists every option of prep, check and import in the CLI page',()=>{
    for(const [n,o] of [['prep',PREP],['check',CHECK],['import',IMPORT]] as const)for(const [k,v] of Object.entries(o)){expect(cli,`${n} --${k}`).toContain('`--'+k);const s=(v as {short?:string}).short;if(s)expect(cli,`${n} -${s}`).toContain('`-'+s);}
    for(const t of ['## `prep`','## `check`','## `import`'])expect(cli,t).toContain(t);
  });
  it('links the CLI page from the README and the package README',()=>{
    expect(read('README.md')).toContain('(docs/reference/genome-browser-cli.md)');
    const pk=read('packages/genome-browser/README.md');expect(pk).toContain('genome-browser prep');expect(pk).toContain('/jbrowse');
  });
  it('lists the 2a lines and the reads lines under 0.7.0',()=>{
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## 0.7.0'),log.indexOf('## 0.6.0'));
    for(const t of ['`genome-browser prep`','`genome-browser check`','`genome-browser import`','`names`','`search(query, limit)`','`goTo(text)`','`./jbrowse`','`highlights`','`getHighlights()`','`setHighlights(list)`','`frames`','one extra file on first use','The reads track draws quiet','1.5 px cap','`Coverage.shared`','Coverage stacks base colors only at shared columns','29 bytes per base','Old links and states keep working','the junction keys follow the fetched window'])expect(un,t).toContain(t);
  });
  it('keeps the UI spec current with the toolbar, tokens, rows and keys',()=>{
    const u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');
    for(const t of ['12 controls','the More menu holds 5 items','Zoom level slider','a single position highlights 100 bp','touch cannot add a highlight','| `--ak-codon-start` |','| `--ak-codon-stop` |','| `--ak-read-fwd` |','| `--ak-read-rev` |','| `--ak-pair-short` |','| `--ak-pair-other` |','| `--ak-tag-1` |','| `--ak-tag-8` |','role=combobox','Shift+drag','`h` now means highlight','`"highlights"`','Read filters and tag values','Sample columns of VCF files','First-of-pair strand','Allele at a position','Shade by base quality','Show junctions','shared change','single-read change','read:{fwd:string;rev:string}','pairBody:Record','tag:string[]','1.5 px cap','`g` on a focused alignment track','Filter tracks','Clear filter and facets','Show 200 more','Esc in the filter field'])expect(u,t).toContain(t);
    expect(u).not.toContain('a 5 px point at 10 px rows');
  });
  it('gives the measured ratio of every mark on each of the 20 bodies, and the letter of a 60% tile by the decision of 21:00',()=>{
    const css=read('src/browser/style.css'),get=(n:string,dark:boolean)=>{const m=[...css.matchAll(new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})\\b','g'))],v=m[dark?1:0][1];return v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v;};
    const rgb=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),lum=(h:string)=>{const [r,g,b]=rgb(h).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
    const num=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);},ratio=(a:string,b:string)=>num(a,b).toFixed(2);
    const mix=(a:string,b:string,t:number)=>'#'+rgb(a).map((v,i)=>Math.round(t*v+(1-t)*rgb(b)[i]).toString(16).padStart(2,'0')).join('');
    const u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md'),B=['a','c','g','t','n'],sum:string[]=[];let least=99;
    for(const dark of [false,true]){
      const bg=get('bg',dark),ink=get('ink',dark),k={ink,bg},th=dark?'dark':'light',bodies:Record<string,string>={'read-fwd':get('read-fwd',dark),'read-rev':get('read-rev',dark),'strand-fwd':get('strand-fwd',dark),'strand-rev':get('strand-rev',dark)};
      for(const p of ['short','long','rl','ll','rr','other'])bodies['pair-'+p]=mix(get('pair-'+p,dark),bg,.25);
      for(let i=1;i<=8;i++)bodies['tag-'+i]=get('tag-'+i,dark);bodies['tag-other']=mix(get('coverage',dark),bg,.25);bodies.bg=bg;
      expect(Object.keys(bodies)).toHaveLength(20);
      let drawn=0,lo30=99,lo10=99,tag=99,at='';
      for(const [n,b] of Object.entries(bodies)){
        const id=`${n} ${th}`,base=B.map(x=>get('base-'+x,dark)),marks=[...base,get('insertion',dark),get('deletion',dark),get('mismatch',dark)].map(m=>ratio(m,b)).join(' ');
        const L=base.map(t=>num(ink,mix(t,b,.3)));
        const row=u.split('\n').find(l=>l.startsWith(`| \`${n}\` | ${th} | \`${b}\` |`));expect(row,id).toBeTruthy();
        expect(row,id).toContain(`| ${marks} |`);expect(row,id).toContain(`| ${Math.min(...L).toFixed(2)} to ${Math.max(...L).toFixed(2)} |`);
        expect(row,id).toContain(`| ${ratio(b,bg)} on bg |`);
        // The 60% cell: the better of ink and bg against the tile over the body, cut to 2 decimals, and the color `letter` of the source picks.
        const cell=base.map((t,j)=>{
          const m=mix(t,b,.6),ri=num(ink,m),rb=num(bg,m),best=Math.max(ri,rb),w=ri>=rb?'ink':'bg',got=letter(t,.6,b,k);
          expect(got===ink?'ink':got===bg?'bg':'none',id+B[j]).toBe(w);drawn++;least=Math.min(least,best);
          return `${B[j].toUpperCase()} ${w} ${(Math.floor(best*100)/100).toFixed(2)}`;
        }).join(', ');
        expect(row,id).toMatch(new RegExp(` \\| ${cell} \\|$`));
        // At 30% and at 10% the source picks ink, and a full tile has its letter in bg.
        for(const t of base){expect(letter(t,.3,b,k),id).toBe(ink);expect(letter(t,.1,b,k),id).toBe(ink);expect(letter(t,1,b,k),id).toBe(bg);lo30=Math.min(lo30,num(ink,mix(t,b,.3)));lo10=Math.min(lo10,num(ink,mix(t,b,.1)));}
        if(/^tag-\d/.test(n))base.forEach((t,j)=>{const r=num(t,b);if(r<tag){tag=r;at=`base ${B[j].toUpperCase()} on \`${n}\` at ${r.toFixed(2)}:1 in ${th}`;}});
      }
      expect(u.split('\n').filter(l=>new RegExp('^\\| `tag-[1-8]` \\| '+th+' \\|').test(l)),th).toHaveLength(8);
      expect(u,th).toContain(at);expect(drawn,th).toBe(100);expect(u,th).toContain(`${(Math.floor(lo30*100)/100).toFixed(2)}:1 or more in ${th}`);
      sum.push(lo10.toFixed(2));
    }
    // Every cell of the 60% floor has a letter, the worst of them at 3.58:1.
    expect(least.toFixed(2)).toBe('3.58');expect(u).toContain('All 100 cells in light and all 100 in dark draw a letter');expect(u).toContain('the worst case is 3.58:1 at the 60% floor');
    expect(u).toContain(`at the 10% floor of quality shading it reads ${Math.min(+sum[0],+sum[1]).toFixed(2)}:1 or more`);
    expect(u).not.toContain('That case is open');expect(u).not.toContain('ruling C22: a tile below full opacity draws its letter in ink');
    for(const t of ['the user decision of 21:00, which replaces rulings C22 and C29','Its letter always shows, in the one of `ink` and `bg` with the higher contrast','with no lowest ratio','a color it cannot read gives `ink`','always draws its letter, in `ink` or `bg`'])expect(u,t).toContain(t);
    for(const t of ['no letter when neither','draws no letter','only when that contrast is 4.5:1 or more','Otherwise the tile draws no letter'])expect(u,t).not.toContain(t);
    expect(ref).toContain('A tile below full opacity always draws it, in ink or the background color');expect(ref).not.toContain('draws no letter');expect(ref).not.toContain('a tile below full opacity draws its letter in ink');
    expect(read('docs/superpowers/specs/2026-12-06-genome-browser-reads-design.md')).toContain('every letter shows, in the better of `ink` and `bg` against the tile over its read body');
  });
  it('follows the writing rules in the 2a docs',()=>{
    for(const [n,t] of [['cli',cli],['reference',ref],['ui',read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md')]])expect(t.match(BAN),n).toBeNull();
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## 0.7.0'),log.indexOf('## 0.6.0'));expect(un.match(BAN)).toBeNull();
  });
  it('pins the names gates: a 4-block prefix search, the Node version of prep and the load record',()=>{
    const r=JSON.parse(read('docs/genome-browser-benchmark-results.json')),src=read('scripts/genome-browser-benchmark.mjs');
    expect(r.names.prefixFirst.blocks).toBe(4);expect(r.names.prefixFirst.covered).toBe(true);
    expect(r.names.prep.node).toMatch(/^v\d+\./);
    expect(r.loadAverages.length).toBeGreaterThan(0);for(const l of r.loadAverages)expect(l).toHaveProperty('over');
    expect(r.gates.find((g:{name:string})=>g.name==='names: first prefix search blocks read').pass).toBe(true);
    expect(src).toContain('console.warn(`WARNING: load average');
    expect(src).not.toMatch(/n0 = served\.length; \(\{ cx, page \} = await fresh\(\)\); n0/);
  });
});

const SRC=read('src/browser/browser.ts'),B2=SRC.replace(/\s/g,'');
describe('genome browser release 2b docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## 0.8.0'),log.indexOf('## 0.7.0')),ui=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');
  it('lists the reference signatures of browser.ts',()=>{
    for(const m of ['getLoci():Locus[]','setLoci(list:(string|Locus)[]):void'])expect(B2,m).toContain(m);
    const d=ref.replace(/[`\\\s]/g,'');
    for(const m of ['getLoci():Locus[]','setLoci(list:(string|Locus)[]):void'])expect(d,m).toContain(m);
    expect(read('src/browser/types.ts')).toContain('cytobands?:string|File');expect(read('src/browser/types.ts')).toContain('groupContig?:string');
  });
  it('documents assembly.cytobands, the loci event, the wrappers and groupContig',()=>{
    for(const t of ['`assembly.cytobands`','`cytobands`','`getLoci(): Locus[]`','`setLoci(list: ','`loci`','`onLoci`','`browser-loci`','`groupContig`','cytoBandIdeo','`--ak-band`'])expect(ref,t).toContain(t);
    expect(ref).toMatch(/\| `on\(type, fn\)` \| Types `locus`, `loci`, `select`, `error`, `state`/);
    expect(read('src/genome-browser-integration.ts')).toContain('onLoci?:(loci:Locus[])=>void');expect(read('src/genome-browser-element.ts')).toContain("'browser-loci':Locus[]");
    expect(read('src/browser/types.ts')).toMatch(/groupContig\?:string/);
  });
  it('states the 8-region and 100 px limits with the numbers of the code',()=>{
    // `need(n)` is n*COL_MIN+(n-1)*GAP in pane.ts, so 1 column is COL_MIN and 2 columns add the GAP.
    const COL_MIN=need(1),GAP=need(2)-2*COL_MIN;
    expect(COL_MIN).toBe(100);expect(GAP).toBe(8);expect(PANES_MAX).toBe(8);expect(MAXTEXT).toBe(2400);
    for(const t of ['At most 8 regions; remove 1.','3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.','BRCA3 is not a contig or a name; 2 of 3 regions found.','Locus text has 2,401 characters; the field takes at most 2,400.','Open beside is off at 8 regions, the most the browser shows.','No contig or feature named BRCA3'])expect(ref,t).toContain(t);
    for(const m of ['`At most ${PANES_MAX} regions; remove ${n-PANES_MAX}.`','`${n} regions need ${need(n)} px; the view is ${w} px wide. Close a region or widen the view.`','`${toks[bad]} is not a contig or a name; ${found} of ${n} regions found.`','`Locus text has ${num(text.length)} characters; the field takes at most ${num(MAXTEXT)}.`','`Open beside is off at ${PANES_MAX} regions, the most the browser shows.`','`No contig or feature named ${toks[bad]}`'])expect(SRC,m).toContain(m);
    expect(ref).toContain(`${COL_MIN} px`);expect(ref).toContain(`${GAP} px`);
  });
  it('lists the 2b lines in 0.8.0 under Added: @nuin/genome-browser',()=>{
    expect(un).toContain('### Added: `@nuin/genome-browser`');
    for(const t of ['`assembly.cytobands`','`getLoci()`','`setLoci(list)`','`loci`','`onLoci`','`browser-loci`','`groupContig`','100 px'])expect(un,t).toContain(t);
  });
  it('gives the UI spec the header row, the gap, the overview row and Open beside',()=>{
    for(const t of ['Region header','`aria-current="true"`','8 px gap','Open beside','Show only this region','Close region 2','`3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.`','`At most 8 regions; remove 1.`','`Open beside is off at 8 regions, the most the browser shows.`','20 px region header row'])expect(ui,t).toContain(t);
    expect(ui).toMatch(/Ruler head \|[^\n]*region header/i);
    expect(ui).toMatch(/Export figure[\s\S]*\(64 px with 2 or more regions/);
  });
  it('documents track folders, metadata and trackMeta',()=>{
    const ref=read('docs/reference/genome-browser.md');
    for(const t of ['## Track folders and metadata','| `trackMeta` |','`category`','`metadata`','`trackId` `trackMeta`','at most 1,000 tracks','10,000 rows','give explicit IDs'])expect(ref,t).toContain(t);
  });
  it('names the new browser modules in CLAUDE.md',()=>{
    const md=read('CLAUDE.md');for(const t of ['pane.ts','cytobands.ts','locus.ts','trackmeta.ts','folders.ts','drop.ts','names-index.ts','lazy.ts','seg.ts'])expect(md,t).toContain('`'+t+'`');
  });
  it('says which path reads the name index for the locus prop, and names the redirect code',()=>{
    const guide=read('docs/reference/genome-browser-guide.md'),log=read('CHANGELOG.md'),u=log.slice(log.indexOf('## 0.8.0'),log.indexOf('## 0.7.0'));
    for(const d of [ref,guide,u])expect(d).toMatch(/first value[^\n]*`config\.locus`[^\n]*name index[^\n]*later values[^\n]*`setLocus`/);
    expect(ref).toMatch(/\(`http`, `too-large`, `format`, `redirect`\)/);
    expect(ref).toMatch(/`http` covers a 404 or 500[^\n]*`redirect` is a redirect answer/);
  });
});
const OPT3B:[string,object,string][]=[['modThreshold',T({url:'x.bam',modThreshold:0.55}),'modThreshold: 0.7'],['modCode',T({url:'x.bam',modCode:'x'}),"modCode: 'm'"]];
describe('genome browser release 3b docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),rows=(t:string,k:string)=>t.split('\n').filter(l=>l.startsWith('| `'+k+'`'));
  it('gives modThreshold and modCode a row with type, default, example and the checkConfig message',()=>{
    for(const [k,c,ex] of OPT3B){
      const r=rows(ref.slice(ref.indexOf('### Options of release 3b')),k);expect(r.length,k).toBe(1);expect(r[0].split(' | ').length,k).toBeGreaterThanOrEqual(6);
      expect(r[0],k).toContain('`'+ex+'`');const e=checkConfig(c as never);expect(e.length,k).toBeGreaterThan(0);expect(r[0],k).toContain('`'+e[0].message+'`');
    }
  });
  it("lists 'modifications' in the colorBy row and the guide, and the 2 keys in Session",()=>{
    expect(rows(ref,'colorBy')[0]).toContain("`'modifications'`");expect(read('docs/reference/genome-browser-guide.md')).toContain("`'modifications'`");expect(ref).toContain('`modThreshold` and `modCode`');
  });
  it('gives the 5 mod tokens in the UI spec: values, least ratios, color vision, Colors.mod and the 3 CSS blocks',()=>{
    const css=read('src/browser/style.css'),u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');
    const get=(n:string,dark:boolean)=>{const m=[...css.matchAll(new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})\\b','g'))],v=m[dark?1:0][1];return v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v;};
    const lum=(h:string)=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
    const num=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    const least=(k:string,dark:boolean)=>{let w='',v=99;for(const b of ['read-fwd','read-rev','bg']){const r=num(get('mod-'+k,dark),get(b,dark));if(r<v){v=r;w=b;}}return `${v.toFixed(2)} on ${w}`;};
    for(const k of ['m','h','a','other','low']){
      const r=u.split('\n').filter(l=>l.startsWith('| `--ak-mod-'+k+'` | `'+get('mod-'+k,false)+'` | `'+get('mod-'+k,true)+'` |'));expect(r.length,k).toBe(1);
      expect(r[0],k).toContain(`| ${least(k,false)} |`);expect(r[0],k).toContain(`| ${least(k,true)} |`);
    }
    expect(u).toContain('| Modification codes m h a other low | light | 13.5 / 11.7 / 15.1 | a/other deut | 11 |');expect(u).toContain('| Modification codes m h a other low | dark | 21.5 / 18.6 / 18.8 | a/other deut | 11 |');
    expect(u).toContain('mod:Record');expect(ref).toContain('`--ak-mod-low`');
    expect(u.split('--ak-mod-m:#8f1823').length-1).toBe(1);expect(u.split('--ak-mod-m:#de3a56').length-1).toBe(2);
  });
  it('states the base modification call cap in Limits',()=>{
    expect(read('docs/reference/genome-browser.md')).toContain('4,000,000 base modification calls per alignment fetch');
  });
  it('names the base modification legend keys in the footer legend paragraph',()=>{
    const ref=read('docs/reference/genome-browser.md');expect(ref).toContain('`under the cutoff`');
  });
  it('the Reads track, Appearance and Keyboard sections say what the cutoff does and the readout adds',()=>{
    const ref=read('docs/reference/genome-browser.md'),rt=ref.slice(ref.indexOf('### Reads track'),ref.indexOf('### Limits')),ky=ref.slice(ref.indexOf('## Keyboard'),ref.indexOf('## Errors')),ap=ref.slice(ref.indexOf('## Appearance'),ref.indexOf('## Browser support'));
    expect(rt).toContain('The cutoff only chooses a color. It hides no read and no call, and it never marks a call as passed or failed.');
    for(const s of ['Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.','No read in view has MM and ML tags.'])expect(ap).toContain(s);
    expect(ky).toContain('`; 2 of 3 called bases at or above 0.5`');
    expect(read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md')).toContain('2 of 3 called bases at or above 0.5');
  });
  it('says in Errors what the modification messages mean',()=>{
    const er=ref.slice(ref.indexOf('## Errors'),ref.indexOf('## Content Security Policy'));
    expect(er).toContain('reads of <file>: their MM and ML cannot be read');expect(er).toContain('Base modifications from <locus>');
  });
  it('names the Cutoff and Modification rows of the reads track menu',()=>{
    expect(ref).toContain('Modification (All codes, 5mC, 5hmC, 6mA, Other codes)');expect(ref).toContain('Base modifications');
    const u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');expect(u).toContain('Lower cutoff');expect(u).toContain('Cutoff, 0.1 to 0.9');
  });
  it('names the Base modifications sections of the coverage and read details in the UI spec',()=>{
    const u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');expect(u).toContain('Base modifications, cutoff 0.5');expect(u).toContain('Base modifications, from MM and ML');
  });
  it('records the release 3b screening: 10 corpora, no byte-identical file, every 3b span named',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-3b.json'));
    type Co={name:string;byteIdenticalFiles:number;exact:{matches:number;distinctLocalSpans:number;in3bFiles:{span:string}[]};normalized:{matches:number;distinctLocalSpans:number;in3bFiles:{span:string}[]}};
    const cs=r.corpora as Co[];expect(cs).toHaveLength(10);expect(cs.every(c=>c.byteIdenticalFiles===0)).toBe(true);
    expect(a).toContain('### Release 3b files');expect(a).toContain('source-similarity-results-browser-3b.json');
    expect(r.method.files3b).toEqual(['src/browser/data/mods.ts','src/browser/draw/mods.ts','src/formats/tags.ts']);
    const sec=a.slice(a.indexOf('### Release 3b files')),cell=(n:number,d:number)=>n.toLocaleString('en-US')+(n?` (${d})`:'');
    const rowOf=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label+' |'));if(!l)throw new Error('no row for '+label);return l.split('|').slice(2,4).map(x=>x.trim());};
    const big=['igv.js','jbrowse-components','cram-js','pileup.js'];
    for(const n of big){const c=cs.find(x=>x.name===n)!;expect(rowOf(n),n).toEqual([cell(c.exact.matches,c.exact.distinctLocalSpans),cell(c.normalized.matches,c.normalized.distinctLocalSpans)]);}
    const rest=cs.filter(x=>!big.includes(x.name));expect(rest).toHaveLength(6);
    expect(rest.every(c=>c.exact.matches===0&&c.normalized.matches===0)).toBe(true);expect(rowOf('bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle')).toEqual(['0','0']);
    const spans=cs.flatMap(c=>[...c.exact.in3bFiles,...c.normalized.in3bFiles].map(x=>x.span));
    for(const s of spans){expect(s).toMatch(/^src\/(browser\/data\/mods|browser\/draw\/mods|formats\/tags)\.ts:/);const[p,l]=s.split(':'),[x,y]=l.split('-');expect(a,s).toContain('`'+p+':'+(x===y?x:l)+'`');}
    expect(a).toContain(`(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`);
  });
  it('records the release 3d files screening: 10 corpora, no byte-identical file, every 3d span named',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-3d.json'));
    type Co={name:string;byteIdenticalFiles:number;exact:{matches:number;distinctLocalSpans:number;in3dFiles:{span:string}[]};normalized:{matches:number;distinctLocalSpans:number;in3dFiles:{span:string}[]}};
    const cs=r.corpora as Co[];expect(cs).toHaveLength(10);expect(cs.every(c=>c.byteIdenticalFiles===0)).toBe(true);
    expect(a).toContain('### Release 3d files');expect(a).toContain('source-similarity-results-browser-3d.json');
    expect(r.method.files3d).toEqual(['src/browser/data/arcs.ts','src/browser/draw/arcs.ts','src/formats/bedpe.ts','src/formats/vcf.ts']);
    const sec=a.slice(a.indexOf('### Release 3d files')),cell=(n:number,d:number)=>n.toLocaleString('en-US')+(n?` (${d})`:'');
    const rowOf=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label+' |'));if(!l)throw new Error('no row for '+label);return l.split('|').slice(2,4).map(x=>x.trim());};
    const big=['igv.js','jbrowse-components','cram-js','pileup.js'];
    for(const n of big){const c=cs.find(x=>x.name===n)!;expect(rowOf(n),n).toEqual([cell(c.exact.matches,c.exact.distinctLocalSpans),cell(c.normalized.matches,c.normalized.distinctLocalSpans)]);}
    const rest=cs.filter(x=>!big.includes(x.name));expect(rest).toHaveLength(6);
    expect(rest.every(c=>c.exact.matches===0&&c.normalized.matches===0)).toBe(true);expect(rowOf('bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle')).toEqual(['0','0']);
    const spans=cs.flatMap(c=>[...c.exact.in3dFiles,...c.normalized.in3dFiles].map(x=>x.span));
    for(const s of spans){expect(s).toMatch(/^src\/(browser\/data\/arcs|browser\/draw\/arcs|formats\/bedpe|formats\/vcf)\.ts:/);const[p,l]=s.split(':'),[x,y]=l.split('-');expect(a,s).toContain('`'+p+':'+(x===y?x:l)+'`');}
    expect(a).toContain(`(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`);
  });
  it('records the release 3e files screening: 10 corpora, no byte-identical file, every 3e span named',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-3e.json'));
    type Co={name:string;byteIdenticalFiles:number;exact:{matches:number;distinctLocalSpans:number;in3eFiles:{span:string}[]};normalized:{matches:number;distinctLocalSpans:number;in3eFiles:{span:string}[]}};
    const cs=r.corpora as Co[];expect(cs).toHaveLength(10);expect(cs.every(c=>c.byteIdenticalFiles===0)).toBe(true);
    expect(a).toContain('### Release 3e files');expect(a).toContain('source-similarity-results-browser-3e.json');
    expect(r.method.files3e).toEqual(['src/formats/gt.ts','src/formats/vcf.ts','src/browser/draw/genotypes.ts','src/browser/data/gtorder.ts']);
    const sec=a.slice(a.indexOf('### Release 3e files')),cell=(n:number,d:number)=>n.toLocaleString('en-US')+(n?` (${d})`:'');
    const rowOf=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label+' |'));if(!l)throw new Error('no row for '+label);return l.split('|').slice(2,4).map(x=>x.trim());};
    const big=['igv.js','jbrowse-components','cram-js','pileup.js'];
    for(const n of big){const c=cs.find(x=>x.name===n)!;expect(rowOf(n),n).toEqual([cell(c.exact.matches,c.exact.distinctLocalSpans),cell(c.normalized.matches,c.normalized.distinctLocalSpans)]);}
    const rest=cs.filter(x=>!big.includes(x.name));expect(rest).toHaveLength(6);
    expect(rest.every(c=>c.exact.matches===0&&c.normalized.matches===0)).toBe(true);expect(rowOf('bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle')).toEqual(['0','0']);
    const spans=cs.flatMap(c=>[...c.exact.in3eFiles,...c.normalized.in3eFiles].map(x=>x.span));
    for(const s of spans){expect(s).toMatch(/^src\/(formats\/gt|formats\/vcf|browser\/draw\/genotypes|browser\/data\/gtorder)\.ts:/);const[p,l]=s.split(':'),[x,y]=l.split('-');expect(a,s).toContain('`'+p+':'+(x===y?x:l)+'`');}
    const pk=JSON.parse(read('package.json')).files as string[];for(const f of ['docs/source-similarity-results-browser-3e.json','docs/genome-browser-benchmark-results-3e.json'])expect(pk).toContain(f);
    expect(a).toContain(`(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`);
  });
  it('records the release 3f files screening: 10 corpora, no byte-identical file, every 3f span named',()=>{
    const a=read('docs/source-similarity-audit.md'),r=JSON.parse(read('docs/source-similarity-results-browser-3f.json'));
    type Co={name:string;byteIdenticalFiles:number;exact:{matches:number;distinctLocalSpans:number;in3fFiles:{span:string}[]};normalized:{matches:number;distinctLocalSpans:number;in3fFiles:{span:string}[]}};
    const cs=r.corpora as Co[];expect(cs).toHaveLength(10);expect(cs.every(c=>c.byteIdenticalFiles===0)).toBe(true);
    expect(a).toContain('### Release 3f files');expect(a).toContain('source-similarity-results-browser-3f.json');
    expect(r.method.files3f).toEqual(['src/browser/data/sa.ts','src/browser/draw/links.ts','src/browser/draw/arcs.ts','src/browser/draw/alignment.ts','src/browser/data/arcs.ts','src/browser/data/joins-index.ts']);
    const sec=a.slice(a.indexOf('### Release 3f files')),cell=(n:number,d:number)=>n.toLocaleString('en-US')+(n?` (${d})`:'');
    const rowOf=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label+' |'));if(!l)throw new Error('no row for '+label);return l.split('|').slice(2,4).map(x=>x.trim());};
    const big=['igv.js','jbrowse-components','cram-js','pileup.js'];
    for(const n of big){const c=cs.find(x=>x.name===n)!;expect(rowOf(n),n).toEqual([cell(c.exact.matches,c.exact.distinctLocalSpans),cell(c.normalized.matches,c.normalized.distinctLocalSpans)]);}
    const rest=cs.filter(x=>!big.includes(x.name));expect(rest).toHaveLength(6);
    expect(rest.every(c=>c.exact.matches===0&&c.normalized.matches===0)).toBe(true);expect(rowOf('bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle')).toEqual(['0','0']);
    const spans=cs.flatMap(c=>[...c.exact.in3fFiles,...c.normalized.in3fFiles].map(x=>x.span));
    for(const s of spans){expect(s).toMatch(/^src\/(browser\/data\/sa|browser\/draw\/links|browser\/draw\/arcs|browser\/draw\/alignment|browser\/data\/arcs|browser\/data\/joins-index)\.ts:/);const[p,l]=s.split(':'),[x,y]=l.split('-');expect(a,s).toContain('`'+p+':'+(x===y?x:l)+'`');}
    const pk=JSON.parse(read('package.json')).files as string[];for(const f of ['docs/source-similarity-results-browser-3f.json','docs/genome-browser-benchmark-results-3f.json'])expect(pk).toContain(f);
    expect(a).toContain(`(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`);
  });
  it('records the release 3b size rows: size after <= recorded row <= cap',()=>{
    const perf=read('docs/performance.md'),i=perf.indexOf('### Release 3b size rows');expect(i).toBeGreaterThan(perf.indexOf('### Release 3a gates'));
    const sec=perf.slice(i,perf.indexOf('\n## ',i)),caps=JSON.parse(read('packages/genome-browser/size-caps.json')),n=(x:string)=>+x.replace(/,/g,'');
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js','browser-worker.js','style.css','genome-browser.global.js','formats.js']){
      const l=sec.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim()),cap=c[6]==='none'?Infinity:n(c[6]);
      expect(n(c[5]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);
      if(e!=='formats.js')expect(cap,e).toBe(caps[e]);expect(n(c[2]),e).toBeLessThanOrEqual(n(c[3]));
    }
  });
  it('lists the 3b lines under Unreleased',()=>{
    const log=read('CHANGELOG.md'),i=log.indexOf('## Unreleased'),sec=log.slice(i,log.indexOf('\n## 0.',i));
    for(const k of ["colorBy: 'modifications'",'modThreshold','modCode','--ak-mod-m','4,000,000'])expect(sec,k).toContain(k);
    expect(sec).not.toMatch(BAN);expect(sec.split('### Added: `@nuin/genome-browser`').length-1).toBe(1);
  });
});

describe('genome browser release 3c docs',()=>{
  it('gives the UI spec the 8 series token rows',()=>{
    const ui=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');
    for(const t of ['| `--ak-series-1` |','| `--ak-series-8` |'])expect(ui,t).toContain(t);
  });
  it('records the 2 release 3c gates of the frozen results file in performance.md',()=>{
    const perf=read('docs/performance.md'),res=JSON.parse(read('docs/genome-browser-benchmark-results-3c.json')),i=perf.indexOf('### Release 3c gates'),sec=perf.slice(i,perf.indexOf('\n## ',i));
    expect(i).toBeGreaterThan(perf.indexOf('### Release 3b size rows'));expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(29);expect(sec).toContain('29 of 29');
    const cells=(label:string)=>{const l=sec.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    const gates:[string,string][]=[['50 sources as a heatmap','multi-signal 50 sources heatmap 8 regions pan p95 ms'],['12 sources stacked','multi-signal 12 sources stacked pan p95 ms']];
    for(const [row,name] of gates){
      const g=(res.gates as {name:string;value:number;limit:number;pass:boolean}[]).find(x=>x.name===name)!,[,limit,measured,result]=cells(row);
      expect(g,name).toBeDefined();expect(g.pass,name).toBe(true);expect(num(limit),name).toBe(g.limit);expect(result,name).toBe('met');
      expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
  });
  it('records the release 3c size rows: size <= recorded row <= cap',()=>{
    const perf=read('docs/performance.md'),i=perf.indexOf('### Release 3c gates'),sec=perf.slice(i,perf.indexOf('\n## ',i)),caps=JSON.parse(read('packages/genome-browser/size-caps.json')),n=(x:string)=>+x.replace(/,/g,'');
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js','browser-worker.js','style.css','genome-browser.global.js','formats.js','jbrowse.js','cli.js']){
      const l=sec.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim());expect(n(c[3]),e).toBeLessThanOrEqual(n(c[4]));if(caps[e]){expect(n(c[2]),e).toBe(caps[e]);expect(n(c[4]),e).toBeLessThanOrEqual(caps[e]);}
    }
  });
  it('records the prep for 3d size rows: size <= recorded row <= cap',()=>{
    const perf=read('docs/performance.md'),i=perf.indexOf('### Prep for 3d size rows');expect(i).toBeGreaterThan(perf.indexOf('### Release 3c gates'));
    const sec=perf.slice(i,perf.indexOf('\n## ',i)),caps=JSON.parse(read('packages/genome-browser/size-caps.json')),n=(x:string)=>+x.replace(/,/g,'');
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js','browser-worker.js','style.css','genome-browser.global.js','formats.js','jbrowse.js','cli.js','selector-*.js','menu-*.js','dialogs-*.js','detail-*.js','host-*.js']){
      const l=sec.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim());expect(n(c[3]),e).toBeLessThanOrEqual(n(c[2]));if(caps[e])expect(n(c[2]),e).toBeLessThanOrEqual(caps[e]);
    }
  });
  it('documents the first-open loading of the four panels, the panelLoad error, the asynchronous open and the CSP rule',()=>{
    const ref=read('docs/reference/genome-browser.md');
    for(const t of ['load on first open','could not load','Reload the page to try again','for the files of these panels','once its file arrives'])expect(ref,t).toContain(t);
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'));for(const t of ['load on first open','once its file arrives','reload'])expect(un,t).toContain(t);
  });
  it('lists the 3c lines under Unreleased',()=>{
    const log=read('CHANGELOG.md'),i=log.indexOf('## Unreleased'),sec=log.slice(i,log.indexOf('\n## 0.',i));
    for(const k of ['sources','--ak-series-1','FetchGate','Painter.pixels','MultiQuantitativeTrack','A track needs exactly one of url, file, text or sources','more than 200,000 cells'])expect(sec,k).toContain(k);
    expect(sec).not.toMatch(BAN);expect(sec.split('### Added: `@nuin/genome-browser`').length-1).toBe(1);expect(sec.split('### Changed').length-1).toBe(1);
  });
});

describe('genome browser release 3d docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),ui=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md'),rows=(t:string,k:string)=>t.split('\n').filter(l=>l.startsWith('| `'+k+'`'));
  const perf=read('docs/performance.md'),i3=perf.indexOf('### Release 3d gates'),sec3=perf.slice(i3,perf.indexOf('\n## ',i3));
  it('gives arcs a row with type, default, example and the checkConfig message, and lists BEDPE',()=>{
    const r=rows(ref.slice(ref.indexOf('### Options of release 3d')),'arcs');expect(r.length).toBe(1);expect(r[0].split(' | ').length).toBeGreaterThanOrEqual(6);
    const e=checkConfig(T({url:'x.vcf.gz',arcs:'x'}) as never);expect(e.length).toBeGreaterThan(0);expect(r[0]).toContain('`'+e[0].message+'`');expect(r[0]).toContain("`arcs: 'off'`");
    expect(ref).toContain('| `.bedpe`, `.bedpe.gz`, `.bedpe.bgz` | variant |');expect(ref).toContain('| Variant | VCF, BEDPE |');
    for(const t of ['BedpeReader','`Mate`, `Sv` and `Anchor`','`bedpeBad`','500 arcs per region','34 px','awk -F','BEDPE pair','`arcs` in the state','tabix -p bed'])expect(ref,t).toContain(t);
  });
  it('records the 2 release 3d gates of the frozen results file in performance.md, with exact values',()=>{
    const res=JSON.parse(read('docs/genome-browser-benchmark-results-3d.json'));
    expect(i3).toBeGreaterThan(perf.indexOf('### Prep for 3d size rows'));expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(31);expect(sec3).toContain('31 of 31');
    const cells=(label:string)=>{const l=sec3.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    const gates:[string,string][]=[['8 regions of 3 kb, VCF','arcs 8 regions of 3 kb, VCF, 500 arcs each, pan p95 ms'],['8 regions of 3 kb, BEDPE','arcs 8 regions of 3 kb, BEDPE, 500 arcs each, pan p95 ms']];
    for(const [row,name] of gates){
      const g=(res.gates as {name:string;value:number;limit:number;pass:boolean}[]).find(x=>x.name===name)!,[,limit,measured,result]=cells(row);
      expect(g,name).toBeDefined();expect(g.pass,name).toBe(true);expect(num(limit),name).toBe(g.limit);expect(result,name).toBe('met');expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
  });
  it('records the release 3d size rows: size <= recorded row <= cap',()=>{
    const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),n=(x:string)=>+x.replace(/,/g,'');
    const keys=['index.js','react.js','svelte.js','vue.js','element.js','formats.js','jbrowse.js','cli.js','browser-worker.js','genome-browser.global.js','style.css','selector-*.js','menu-*.js','dialogs-*.js','detail-*.js','host-*.js'];
    for(const e of keys){
      const l=sec3.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim()),cap=c[2]==='none'?Infinity:n(c[2]);
      expect(n(c[4]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);if(caps[e])expect(cap,e).toBe(caps[e]);
      if(cap===95232&&n(c[4])>94208)expect(n(c[3]),e).toBe(95232);
    }
  });
  it('gives the UI spec the Arcs menu row, the arc keys, the notes, the detail rows and the 3.42 contrast',()=>{
    expect(ui).toMatch(/\| Variant \| Arcs: Auto, On, Off\./);expect(ui).not.toContain('| Variant | none |');
    for(const t of ['`DEL arc`','`DUP arc`','`INV arc`','`BND arc`','`BEDPE pair`','`Arcs need a track 34 px or taller`','`Join`','`Strands`','`Breakend`','`This anchor`','3.42','mark: line','CIPOS'])expect(ui,t).toContain(t);
    expect(ui).toMatch(/`--ak-var-del`[^\n]*arc/);expect(ui).toMatch(/`\]`, `\[` on a focused track[^\n]*arc/);
  });
  it('names the 3d readers, the 3d files and the BEDPE rows in the CLI page and CLAUDE.md',()=>{
    const cli=read('docs/reference/genome-browser-cli.md'),md=read('CLAUDE.md');
    expect(cli).toContain('BedpeAdapter');expect(cli).toMatch(/BEDPE/);
    for(const t of ['BEDPE','`bedpe.ts`','`data/arcs.ts`','`draw/arcs.ts`'])expect(md,t).toContain(t);
  });
  it('lists the 3d lines under Unreleased',()=>{
    const log=read('CHANGELOG.md'),i=log.indexOf('## Unreleased'),sec=log.slice(i,log.indexOf('\n## 0.',i));
    for(const k of ['arcs','BEDPE','Mate.lead','Painter.curve','bedpeBad'])expect(sec,k).toContain(k);
    expect(sec).not.toMatch(BAN);expect(sec.split('### Added: `@nuin/genome-browser`').length-1).toBe(1);
  });
});

describe('genome browser release 3e docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),ui=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md'),rows=(t:string,k:string)=>t.split('\n').filter(l=>l.startsWith('| `'+k+'`'));
  const perf=read('docs/performance.md'),i3=perf.indexOf('### Release 3e gates'),sec3=perf.slice(i3,perf.indexOf('\n## ',i3));
  const NEVER='Sample names, the sample filter, the sort and the row position';
  it('gives genotypes and sampleHeight a row each with the checkConfig message, and replaces the old sentence',()=>{
    const sec=ref.slice(ref.indexOf('### Options of release 3e'));expect(ref).toContain('### Options of release 3e');expect(ref).not.toContain('Sample columns are not drawn');
    for(const [k,bad,ex] of [['genotypes',{url:'x.vcf.gz',genotypes:'x'},'genotypes: true'],['sampleHeight',{url:'x.vcf.gz',sampleHeight:3},'sampleHeight: 4']] as const){
      const r=rows(sec,k);expect(r.length,k).toBe(1);expect(r[0].split(' | ').length,k).toBeGreaterThanOrEqual(6);
      const e=checkConfig(T(bad) as never);expect(e.length,k).toBeGreaterThan(0);expect(r[0],k).toContain('`'+e[0].message+'`');expect(r[0],k).toContain('`'+ex+'`');
    }
  });
  it('documents the Genotypes section: classes, rows, scrolling, caps and what stays in memory',()=>{
    const s=ref.slice(ref.indexOf('### Genotypes'),ref.indexOf('### Structural variants'));expect(ref.indexOf('### Genotypes')).toBeGreaterThan(0);
    for(const t of ['`no call`','`hom ref`','`het ref/alt`','`hom alt`','`het alt/alt`','`partial call`','`GT_CELLS`','16,777,216','5,000 records','978 rows','`genotypeView(id, { sort, filter })`','`VcfHeader.format`','`gtCap`','`gtNone`','`gtSvg`','200,000','`Sample names, the sample filter, the sort and the row position`','8 px, 4 px or 1 px','Intl.Collator','pathogenicity, pass or fail cue'])expect(s,t).toContain(t);
    for(const k of ['`FT`','`GQ`','`DP`'])expect(s,k).toContain(k);
    expect(ref).toContain('`LinearMultiSampleVariantDisplay`');expect(ref).toMatch(/LinearMultiSampleVariantDisplay[^\n]*unverified/);expect(ref).toContain('`genotypeSettings`');
    expect(ref).toContain('| Variant | VCF, BEDPE | ');expect(ref).toMatch(/\| Variant \| VCF, BEDPE \|[^\n]*one row per sample/);
    expect(ref).toMatch(/`genotypes` and `sampleHeight` in the state/);
  });
  it('gives the new Never line of the share panel, the same text as dialogs.ts',()=>{
    expect(read('src/browser/dialogs.ts')).toContain(NEVER);expect(ui).toContain(NEVER);expect(ui).toContain('They are never in the link.');expect(ui).toContain('Sample columns of VCF files');
    expect(ref).toContain('sort, the row offset');
  });
  it('gives the 5 call-class tokens in the UI spec: values, least ratios, color vision, Colors.gt and the 3 CSS blocks',()=>{
    const css=read('src/browser/style.css');
    const get=(n:string,dark:boolean)=>{const m=[...css.matchAll(new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})\\b','g'))],v=m[dark?1:0][1];return v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v;};
    const lin=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    const lum=(h:string)=>{const [r,g,b]=lin(h);return .2126*r+.7152*g+.0722*b;};
    const num=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    const least=(k:string,dark:boolean)=>{let w='',v=99;for(const b of ['bg','panel']){const r=num(get('gt-'+k,dark),get(b,dark));if(r<v){v=r;w=b;}}return `${v.toFixed(2)} on ${w}`;};
    const K=['ref','het','alt','mixed','part'],V=['snv','mnv','ins','del','sv','bnd'];
    for(const k of K){
      const r=ui.split('\n').filter(l=>l.startsWith('| `--ak-gt-'+k+'` | `'+get('gt-'+k,false)+'` | `'+get('gt-'+k,true)+'` |'));expect(r.length,k).toBe(1);
      expect(r[0],k).toContain(`| ${least(k,false)} |`);expect(r[0],k).toContain(`| ${least(k,true)} |`);
    }
    // Machado 2009, severity 1: normal, deuteranopia, protanopia, tritanopia (OKLab x 100), the method of UI spec section 1.
    const SIM:(number[][]|undefined)[]=[undefined,[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]],[[1.255528,-0.076749,-0.178779],[-0.078411,0.930809,0.147602],[0.004733,0.691367,0.303900]]];
    const lab=(h:string,M?:number[][])=>{const q=lin(h),[r,g,b]=M?M.map(m=>Math.min(1,Math.max(0,m[0]*q[0]+m[1]*q[1]+m[2]*q[2]))):q,l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s];};
    const dist=(a:string,b:string,M?:number[][])=>{const x=lab(a,M),y=lab(b,M);return 100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]);};
    const among=(dark:boolean,M?:number[][])=>{let d=Infinity,p='';K.forEach((a,i)=>K.slice(i+1).forEach(b=>{const x=dist(get('gt-'+a,dark),get('gt-'+b,dark),M);if(x<d){d=x;p=a+'/'+b;}}));return [+d.toFixed(1),p] as const;};
    const cross=(dark:boolean,M?:number[][])=>Math.min(...K.flatMap(a=>V.map(v=>dist(get('gt-'+a,dark),get('var-'+v,dark),M))));
    const names:Record<string,string>={ref:'ref',het:'het',alt:'alt',mixed:'mixed',part:'part'};void names;
    for(const dark of [false,true]){
      const th=dark?'dark':'light',vs=[0,1,2,3].map(i=>among(dark,SIM[i])),f=(i:number)=>vs[i][0].toFixed(1);
      const worst=[1,2].reduce((a,i)=>vs[i][0]<vs[a][0]?i:a,0),pair=vs[worst][1]+' '+['','deut','prot'][worst];
      expect(ui,th).toContain(`| Call classes | ${th} | ${f(0)} / ${f(1)} / ${f(2)} | ${pair} | 11 |`);
      expect(+f(1)).toBeGreaterThanOrEqual(11);expect(+f(2)).toBeGreaterThanOrEqual(11);expect(+f(0)).toBeGreaterThanOrEqual(11);
      expect(ui,th).toContain(`tritanopia ${th} ${f(3)}`);
      expect(ui,th).toContain(`${th} ${[0,1,2,3].map(i=>cross(dark,SIM[i]).toFixed(1)).join(' / ')}`);
    }
    expect(+cross(false,SIM[1]).toFixed(1)).toBe(5.7);expect(+cross(true,SIM[1]).toFixed(1)).toBe(7.7);expect(ui).toContain('5.7 light and 7.7 dark');
    expect(ui).toContain("gt:Record<'ref'|'het'|'alt'|'mixed'|'part',string>");expect(ui).toMatch(/\| `gt` \| `--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed`, `--ak-gt-part` \|/);
    expect(ui.split('--ak-gt-ref:#818174').length-1).toBe(1);expect(ui.split('--ak-gt-ref:#7d7268').length-1).toBe(2);
  });
  it('gives the UI spec the pointer, footer, menu, detail, share, scroll, touch, key and accessibility rows of the genotype matrix',()=>{
    expect(ui).not.toContain('tracks never scroll inside');expect(ui).toContain('the sample rows of a genotype track scroll inside');
    for(const t of ['`Genotypes show at 5,000 records or fewer in the window`','`No GT field in view`','`No sample name holds "<text>"`','`Select a variant to sort by its calls`','`Genotypes drawn in <j> of <k> regions`','`Click a sample row to show its fields`','`Sample <name>`','`.ak-gtbar`','`<name> track, <n> samples`','`Genotype rows are not in this SVG; export PNG`','sample <r> of <n>','`s` cycles the sort'])expect(ui,t).toContain(t);
    const v=ui.split('\n').find(l=>l.startsWith('| Variant | Arcs: Auto, On, Off.'))!;expect(v).toBeDefined();
    for(const t of ['Genotypes','Sample height: Auto, 8 px, 4 px, 1 px','Sort samples: File order, Name, Call at the selected variant','Filter samples','100 characters'])expect(v,t).toContain(t);
    expect(ui).toMatch(/\| Pointer line \|[^\n]*genotype matrix[^\n]*sample name/);
    expect(ui).toMatch(/\| Footer \|[^\n]*one key per call class/);
    expect(ui).toMatch(/\| Up, Down on a focused genotype track \|/);expect(ui).toMatch(/\| PageUp, PageDown on a focused genotype track \|/);expect(ui).toMatch(/\| Home, End on a focused genotype track \|/);
    expect(ui).toMatch(/\| `s` on a focused genotype track \|/);
    expect(ui).toMatch(/Call classes[^\n]*3:1 or more on `--ak-bg` and `--ak-panel`/);expect(v).not.toMatch(/pathogenic|benign/i);
  });
  it('records the 3 release 3e gates of the frozen results file in performance.md, with exact values',()=>{
    const res=JSON.parse(read('docs/genome-browser-benchmark-results-3e.json'));
    expect(i3).toBeGreaterThan(perf.indexOf('### Release 3d gates'));expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(34);expect((res.gates as unknown[]).length).toBe(34);expect(sec3).toContain('34 of 34');
    const cells=(label:string)=>{const l=sec3.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    const gates:[string,string][]=[['1 region, 1,600 variants','genotypes 1 region, 1,600 variants, 2,504 samples at 1 px, pan p95 ms'],['8 regions, 6,000 records','genotypes 8 regions, 6,000 records, 15,024,000 cells, pan p95 ms'],['8 regions, 240 one-row wheel events','genotypes 8 regions, 240 one-row wheel events, scroll p95 ms']];
    for(const [row,name] of gates){
      const g=(res.gates as {name:string;value:number;limit:number;pass:boolean}[]).find(x=>x.name===name)!,[,limit,measured,result]=cells(row);
      expect(g,name).toBeDefined();expect(g.pass,name).toBe(true);expect(num(limit),name).toBe(g.limit);expect(result,name).toBe('met');expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
    for(const t of ['5.5 ns per pixel','6.6 ms','3.4 ms','`gt1`','8 of 8','4x CPU throttle','30 Hz','27 ms','kept raster','1 px','954 ms','4,582 ms','`gtCap`'])expect(sec3,t).toContain(t);
  });
  it('records the release 3e size rows: size <= recorded row <= cap, every row of size-budget.json',()=>{
    const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json')),n=(x:string)=>+x.replace(/,/g,'');
    expect(Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')).toHaveLength(16);
    for(const e of Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')){
      const l=sec3.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
      const c=l.split('|').map(x=>x.trim()),cap=c[2]==='none'?Infinity:n(c[2]);
      expect(n(c[4]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);if(caps[e])expect(cap,e).toBe(caps[e]);
      if(cap===95232&&n(c[4])>94208)expect(n(c[3]),e).toBe(95232);else if(e!=='style.css'&&e!=='genome-browser.global.js')expect(n(c[3])-n(c[4]),e).toBeLessThan(1024+(n(c[4])%1024?0:1));
    }
    expect(budget['browser-worker.js']).toBeLessThanOrEqual(41984);
  });
  it('names gt.ts, the genotypes option and the memory rule in CLAUDE.md, and genotypeSettings and the sample count in the CLI page',()=>{
    const md=read('CLAUDE.md'),cli=read('docs/reference/genome-browser-cli.md');
    for(const t of ['`gt.ts`','`genotypes`','`host.ts`'])expect(md,t).toContain(t);expect(md).toMatch(/sample names[^.]*memory/i);
    expect(cli).toContain('`genotypeSettings`');expect(cli).toMatch(/\| `format` \|[^\n]*sample count/);expect(cli).toContain('no sample columns');expect(cli).toContain('##FORMAT=<ID=GT');
  });
  it('lists the 3e lines under Unreleased',()=>{
    const log=read('CHANGELOG.md'),i=log.indexOf('## Unreleased'),sec=log.slice(i,log.indexOf('\n## 0.',i));
    for(const k of ['genotypes','sampleHeight','genotypeView','VcfHeader.format','gtCap','gtNone','gtSvg'])expect(sec,k).toContain(k);
    expect(sec).not.toMatch(BAN);expect(sec.split('### Added: `@nuin/genome-browser`').length-1).toBe(1);
  });
});

describe('genome browser release 3f docs',()=>{
  const ref=read('docs/reference/genome-browser.md'),ui=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md'),md=read('CLAUDE.md');
  const perf=read('docs/performance.md'),i3=perf.indexOf('### Release 3f gates'),sec3=perf.slice(Math.max(i3,0),perf.indexOf('\n## ',Math.max(i3,0))),n=(x:string)=>+x.replace(/,/g,'');
  const M=[splitNone(),splitFull(8),splitSingle('bnd1'),splitContig('chrZ'),splitShown('bnd1',1,2,'chrA:9,501-10,500'),splitNarrow(3,250),splitLong(8,2500)];
  const res=JSON.parse(read('docs/genome-browser-benchmark-results-3f.json')),gates=res.gates as {name:string;value:number;limit:number;pass:boolean;base?:{p95Ms:number}}[];
  it('the reference names Open mate, openMate(), the window, the 7 refusals, joins, mateLinks, the cap and the 2 notes',()=>{
    const at=M.map(m=>ref.indexOf(line(m)));for(const a of at)expect(a).toBeGreaterThan(0);expect(at).toEqual([...at].sort((a,b)=>a-b));
    for(const t of ['`Open mate`','`openMate()`','1,000 bp','max(500, u + 100)','Open mate is off at 8 regions, the most the browser shows.','Opened region 2 of 2','`mateLinks`','Link reads across regions','`LINK_MAX`','`SA_MAX`','500 joins','joins not drawn: 500 draw per track','read links not drawn: 500 draw per track',line(saCut('chrA:1-20,000'))])expect(ref,t).toContain(t);
    const a=ref.indexOf('## Regions side by side');expect(ref.slice(a,ref.indexOf('\n## ',a+4))).toContain('`Open mate`');
    const b=ref.indexOf('## Session and sharing');expect(ref.slice(b,ref.indexOf('\n## ',b+4))).toContain('`mateLinks`');
  });
  it('the options row of mateLinks quotes checkConfig',()=>{
    const i=ref.indexOf('### Options of release 3f');expect(i).toBeGreaterThan(ref.indexOf('### Options of release 3e'));expect(i).toBeLessThan(ref.indexOf('### Alignment rules'));
    const sec=ref.slice(i,ref.indexOf('\n### ',i+4)),r=sec.split('\n').filter(l=>l.startsWith('| `mateLinks`'));expect(r.length).toBe(1);expect(r[0].split(' | ').length).toBe(6);
    const e=checkConfig(T({url:'x.bam',mateLinks:'x'}) as never);expect(e.length).toBeGreaterThan(0);expect(r[0]).toContain('`'+e[0].message+'`');expect(r[0]).toContain('`mateLinks: false`');
  });
  it('the UI spec holds the menu row marked at 2 or more regions and the --ak-muted use',()=>{
    const a=ui.split('\n').find(l=>l.startsWith('| Alignment |'))!,m=ui.split('\n').find(l=>l.startsWith('| `--ak-muted` |'))!;
    expect(a).toContain('Link reads across regions');expect(a).toContain('at 2 or more regions');expect(m).toContain('read links');
    for(const t of ['Open mate','Split read links from',', linked to region',...M.map(line)])expect(ui,t).toContain(t);
  });
  it('--ak-muted stands at 3:1 or more on bg, panel and the 20 read bodies per theme, from src/browser/style.css',()=>{
    const css=read('src/browser/style.css'),get=(n:string,dark:boolean)=>{const m=[...css.matchAll(new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})\\b','g'))],v=m[dark?1:0][1];return v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v;};
    const rgb=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),lum=(h:string)=>{const [r,g,b]=rgb(h).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
    const num=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    const mix=(a:string,b:string,t:number)=>'#'+rgb(a).map((v,i)=>Math.round(t*v+(1-t)*rgb(b)[i]).toString(16).padStart(2,'0')).join('');
    const l=ui.split('\n').find(x=>x.startsWith('Read links draw in `--ak-muted`'))!;expect(l).toBeDefined();
    for(const dark of [false,true]){
      const bg=get('bg',dark),th=dark?'dark':'light',muted=get('muted',dark),bodies:Record<string,string>={'read-fwd':get('read-fwd',dark),'read-rev':get('read-rev',dark),'strand-fwd':get('strand-fwd',dark),'strand-rev':get('strand-rev',dark)};
      for(const p of ['short','long','rl','ll','rr','other'])bodies['pair-'+p]=mix(get('pair-'+p,dark),bg,.25);
      for(let i=1;i<=8;i++)bodies['tag-'+i]=get('tag-'+i,dark);bodies['tag-other']=mix(get('coverage',dark),bg,.25);bodies.bg=bg;
      expect(Object.keys(bodies)).toHaveLength(20);
      let least=99,at='';for(const [k,b] of Object.entries(bodies)){const r=num(muted,b);expect(r,k+' '+th).toBeGreaterThanOrEqual(3);if(r<least){least=r;at=k;}}
      expect(num(muted,get('panel',dark)),'panel '+th).toBeGreaterThanOrEqual(3);
      for(const v of ['bnd','del','ins','sv'])for(const b of ['bg','panel'])expect(num(get('var-'+v,dark),get(b,dark)),`var-${v} on ${b} ${th}`).toBeGreaterThanOrEqual(3);
      const T=th[0].toUpperCase()+th.slice(1),f=(k:string)=>num(muted,bodies[k]).toFixed(2);
      expect(l,th).toContain(`${T}: ${f('read-fwd')} on \`read-fwd\`, ${f('read-rev')} on \`read-rev\`, ${f('strand-rev')} on \`strand-rev\``);
      expect(l,th).toContain(`least ${least.toFixed(2)} on ${at}`);
    }
    expect(l).toContain('4.58');expect(l).toContain('6.47');
  });
  it('performance.md gives <pass> of 42 from the frozen file and names each failed gate with its base figure',()=>{
    const pass=gates.filter(g=>g.pass).length;expect(gates).toHaveLength(42);expect(i3).toBeGreaterThan(perf.indexOf('### Prep for 3f size rows'));expect(i3).toBeLessThan(perf.indexOf('## Synteny atlas'));expect(sec3).toContain(`${pass} of 42`);
    const cells=(label:string)=>{const l=sec3.split('\n').find(x=>x.startsWith('| '+label));if(!l)throw new Error('no row for '+label);return l.split('|').map(x=>x.trim()).slice(1,5);};
    const num=(t:string)=>+/[\d.]+/.exec(t)![0],dec=(t:string)=>(/\.(\d+)/.exec(t)?.[1]??'').length;
    const NEW=['joins 8 regions across contigs, 500 joins, pan p95 ms','joins 8 regions, 1 key in 10 crossing, pan p95 ms','joins paint, arcs 8 regions view, nothing crossing, mean ms','split open, BND pair, call to both columns drawn, cold ms','read links 2 regions, 500 links, pan p95 ms','read links 8 regions of 3 kb, 500 links, pan p95 ms','SA links at the cap, 2 regions, pan p95 ms','read links paint, 8 regions, added mean ms'];
    for(const name of NEW){
      const g=gates.find(x=>x.name===name)!,[,limit,measured,result]=cells(name);
      expect(g,name).toBeDefined();expect(num(limit),name).toBe(g.limit);expect(result,name).toBe(g.pass?'met':'not met');expect(num(measured),name).toBe(+g.value.toFixed(dec(measured)));
    }
    for(const g of gates.filter(x=>!x.pass)){expect(g.base,g.name).toBeDefined();expect(sec3,g.name).toContain(`base ${g.base!.p95Ms.toFixed(1)}`);expect(sec3,g.name).toContain(g.value.toFixed(1));}
    for(const t of ['Rows with no gate','first draw at 2 regions','2 alignment tracks with links','headless pan p95','SVG export of 2 regions with 500 links'])expect(sec3,t).toContain(t);
    expect(JSON.parse(read('package.json')).files).toContain('docs/genome-browser-benchmark-results-3f.json');
  });
  it('each historical 3f row holds its measured size and is at most its cap',()=>{
    const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json'));
    const p=perf.indexOf('### Prep for 3f size rows'),prep=perf.slice(p,i3),row=(t:string,e:string)=>{const l=t.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);return l.split('|').map(x=>x.trim());};
    expect(Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')).toHaveLength(16);
    for(const e of Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')){
      const c=row(sec3,e),b=row(prep,e),cap=c[2]==='none'?Infinity:n(c[2]);
      expect(n(c[4]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);expect(cap,e).toBe(caps[e]??Infinity);
      expect(n(c[5]),e).toBe(n(c[3])-n(c[4]));expect(n(c[7]),e).toBe(n(c[4])-n(c[6]));expect(n(c[6]),e).toBe(n(b[4]));
      if(e!=='style.css'&&e!=='genome-browser.global.js')expect(n(c[3]),e).toBe(n(c[4])>94208?95232:1024*(Math.floor(n(c[4])/1024)+1));
    }
    expect(budget['browser-worker.js']).toBeLessThanOrEqual(41984);
  });
  it('Unreleased names openMate, mateLinks and the 8 Msgs under one Added heading and passes BAN',()=>{
    const log=read('CHANGELOG.md'),i=log.indexOf('## Unreleased'),sec=log.slice(i,log.indexOf('\n## 0.',i));
    for(const k of ['openMate','mateLinks','splitFull','splitSingle','splitContig','splitShown','splitNone','splitNarrow','splitLong','saCut'])expect(sec,k).toContain(k);
    expect(sec.split('### Added: `@nuin/genome-browser`').length-1).toBe(1);expect(sec).not.toMatch(BAN);
  });
  it('CLAUDE.md names draw/links.ts, data/sa.ts and mateLinks',()=>{
    for(const t of ['`draw/links.ts`','`data/sa.ts`','`mateLinks`'])expect(md,t).toContain(t);
  });
});

describe('genome browser prep for 3f docs',()=>{
  const perf=read('docs/performance.md'),i=perf.indexOf('### Prep for 3f size rows'),sec=perf.slice(i,perf.indexOf('\n## ',i)),n=(x:string)=>+x.replace(/,/g,'');
  const e3=perf.slice(perf.indexOf('### Release 3e gates'),i),row=(t:string,e:string)=>{const l=t.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);return l.split('|').map(x=>x.trim());};
  it('records the prep for 3f size rows: each historical row holds its size within 1 KiB and is at most its cap',()=>{
    expect(i).toBeGreaterThan(perf.indexOf('### Release 3e gates'));expect(i).toBeLessThan(perf.indexOf('## Synteny atlas'));
    const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json'));expect(Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')).toHaveLength(16);
    for(const e of Object.keys(budget).filter(e=>e!=='cram.js'&&e!=='hic.js'&&e!=='commands-*.js')){
      const c=row(sec,e),b=row(e3,e),cap=c[2]==='none'?Infinity:n(c[2]);
      expect(n(c[4]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);expect(cap,e).toBe(caps[e]??Infinity);
      if(e!=='style.css'&&e!=='genome-browser.global.js')expect(n(c[3])-n(c[4]),e).toBeLessThan(1024+(n(c[4])%1024?0:1));
      expect(n(c[5]),e).toBe(n(c[3])-n(c[4]));expect(n(c[7]),e).toBe(n(c[4])-n(c[6]));expect(n(c[6]),e).toBe(n(b[4]));expect(n(c[8]),e).toBe(n(b[3]));
    }
  });
  it('drops "names stay readable" from Unreleased and states the short names in the reference',()=>{
    const log=read('CHANGELOG.md'),u=log.indexOf('## Unreleased'),un=log.slice(u,log.indexOf('\n## 0.',u));expect(un).not.toContain('names stay readable');
    for(const t of ['full esbuild minify','90,372 to 85,640','`t.showDetail`'])expect(un,t).toContain(t);
    const ref=read('docs/reference/genome-browser.md'),ent=ref.slice(ref.indexOf('## Entries'));
    for(const t of ['ship minified','`t.showDetail`','React DevTools','keep their names'])expect(ent,t).toContain(t);
  });
});

it('records each live browser budget and the corresponding cap in the current size ledger',()=>{
  const sheet=read('docs/performance.md').split('## Current genome browser sizes')[1].split('\n## ')[0];
  const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json'));
  for(const [file,limit] of Object.entries<number>(budget)){
    const row=sheet.split('\n').find(l=>l.startsWith('| `'+file+'` |'))!.split('|').map(x=>x.trim());
    expect(+row[2]).toBeGreaterThan(0);
    expect(+row[2]).toBeLessThanOrEqual(limit);
    expect(+row[3]).toBe(limit);
    expect(row[4]).toBe(String(caps[file]??'none'));
    if(!['style.css','genome-browser.global.js'].includes(file))expect(limit - +row[2]).toBeLessThanOrEqual(1024);
  }
});

it('screens all CRAM sources against the ten 3f revisions and records only local spans',()=>{
  const report=JSON.parse(read('docs/source-similarity-results-browser-3g.json'));
  const previous=JSON.parse(read('docs/source-similarity-results-browser-3f.json'));
  expect(report.method).toMatchObject({exactMinimumTokens:20,normalizedMinimumTokens:40});
  expect(report.method.files3g).toEqual(['blocks','codecs','cursor','digest','reader','records','series'].map(f=>'src/formats/cram/'+f+'.ts').concat('src/formats/read-batch.ts'));
  expect(report.corpora).toHaveLength(10);
  for(const c of report.corpora){
    expect(c.revision).toBe(previous.corpora.find((p:{name:string})=>p.name===c.name).revision);
    expect(c.byteIdenticalFiles).toBe(0);
    expect(c.exact.in3gFiles).toEqual([]);
    for(const span of c.normalized.in3gFiles)expect(span).toMatchObject({path:'src/formats/read-batch.ts',startLine:4,endLine:4});
  }
  expect(JSON.parse(read('package.json')).files).toContain('docs/source-similarity-results-browser-3g.json');
});

it('keeps the Hi-C reader screen and the documented clean-room corpus in the package',()=>{
  const path='docs/source-similarity-results-browser-3h.json',report=JSON.parse(read(path));
  const previous=JSON.parse(read('docs/source-similarity-results-browser-3g.json'));
  expect(report.local.reader).toBe('src/formats/hic.ts');
  expect(report.method).toMatchObject({exactMinimumTokens:20,normalizedMinimumTokens:40});
  expect(report.corpora).toHaveLength(10);
  for(const c of report.corpora){
    expect(c.revision).toBe(previous.corpora.find((p:{name:string})=>p.name===c.name).revision);
    expect(c).toMatchObject({byteIdenticalFiles:0,exact:[],normalized:[]});
  }
  expect(JSON.parse(read('package.json')).files).toContain(path);
});
