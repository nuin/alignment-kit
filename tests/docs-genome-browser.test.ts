import {readFileSync,readdirSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {checkConfig} from '../src/browser/config';
import {OPTS as CHECK} from '../src/browser-cli/check';
import {OPTS as IMPORT} from '../src/browser-cli/import';
import {OPTS as PREP} from '../src/browser-cli/prep';
import {letter} from '../src/browser/draw/alignment';
const read=(p:string)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
describe('genome browser docs',()=>{
  const ref=read('docs/reference/genome-browser.md');
  it('says four packages and does not ship the browser at 0.7.0',()=>{
    const readme=read('README.md'),rel=read('docs/RELEASE.md');
    expect(readme).toContain('The four packages are released');
    expect(readme).not.toMatch(/four packages[^\n]*0\.7\.0/);
    expect(readme).toContain('`@nuin/genome-browser` is not on npm yet');
    expect(rel).toMatch(/all four packages[\s\S]*`packages\/genome-browser`/);
    expect(rel).toMatch(/^- Names: [^\n]*`@nuin\/genome-browser`/m);
    expect(rel).not.toMatch(/four packages carry the same version, `0\.7\.0`/);
    expect(rel).toContain('publishes `@nuin/genome-browser` only once its first-publish pull request adds it');
    expect(rel).not.toContain('both `packages/*/package.json`');
  });
  it('lists the browser and the token changes under Unreleased with no version, and keeps three packages in 0.7.0',()=>{
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'),log.indexOf('## 0.7.0')),v7=log.slice(log.indexOf('## 0.7.0'),log.indexOf('## 0.6.0'));
    expect(un).toContain('### Added: `@nuin/genome-browser`');
    expect(un).toContain('### Changed: `@nuin/msa-canvas`, `@nuin/genome-canvas` and `@nuin/synteny-canvas`');
    for(const t of ['`#8a5200`','`#b96f00`'])expect(un).toContain(t);expect(un).not.toContain('`--ak-font` is now set');
    expect(un).not.toContain('0.7.0');
    expect(v7).toContain('Three packages now release together');expect(v7).not.toContain('genome-browser');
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
  it('documents size, setSize and the large values, and lists them under Unreleased',()=>{
    for(const t of ['| `size` | `\'compact\'` (default) or `\'large\'`','| `setSize(size)` |','`data-size` (`compact`, `large`)','| 11, 12, 13, 17 px | 12, 14, 15, 19 px |','| `--ak-control` | 28 px | 32 px |','| 152 px | 184 px |','| 24, 70, 196, 58, 40 px | 30, 88, 245, 72, 50 px |','| Footer legend | 1 line (2 under 560 px) | 2 lines |','The export figure uses the same sizes as the screen'])expect(ref,t).toContain(t);
    expect(read('src/browser/browser.ts')).toContain("setSize(size:'compact'|'large'):void");
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'),log.indexOf('## 0.7.0'));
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
    for(const [k,v] of Object.entries({'index.js':65536,'react.js':66560,'svelte.js':65536,'vue.js':66560,'element.js':66560,'formats.js':25600,'browser-worker.js':36864}))expect(b[k],k).toBeGreaterThanOrEqual(v);
  });
  it('records the controller ruling on the normalized audit spans',()=>{
    const a=read('docs/source-similarity-audit.md');
    expect(a).toContain('Controller ruling: the target "no match above the thresholds" is met with explanation');
    expect(a).not.toContain('stays unmet');
    expect(a).not.toContain('does not meet the target');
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
    for(const t of ['`worker: false` loads the track host by dynamic import, one extra file on first use','a state without the `highlights` key keeps `config.highlights`','`setState` replaces the whole view state'])expect(ref,t).toContain(t);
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
  it('lists the 2a lines and the reads lines under Unreleased',()=>{
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'),log.indexOf('## 0.7.0'));
    for(const t of ['`genome-browser prep`','`genome-browser check`','`genome-browser import`','`names`','`search(query, limit)`','`goTo(text)`','`./jbrowse`','`highlights`','`getHighlights()`','`setHighlights(list)`','`frames`','one extra file on first use','The reads track draws quiet','1.5 px cap','`Coverage.shared`','Coverage stacks base colors only at shared columns','29 bytes per base','Old links and states keep working','the junction keys follow the fetched window'])expect(un,t).toContain(t);
    expect(un).not.toContain('0.7.0');
  });
  it('keeps the UI spec current with the toolbar, tokens, rows and keys',()=>{
    const u=read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md');
    for(const t of ['10 controls','the More menu holds 5 items','245 to 299 px','a single position highlights 100 bp','touch cannot add a highlight','| `--ak-codon-start` |','| `--ak-codon-stop` |','| `--ak-read-fwd` |','| `--ak-read-rev` |','| `--ak-pair-short` |','| `--ak-pair-other` |','| `--ak-tag-1` |','| `--ak-tag-8` |','role=combobox','Shift+drag','`h` now means highlight','`"highlights"`','Read filters and tag values','Sample columns of VCF files','First-of-pair strand','Allele at a position','Shade by base quality','Show junctions','shared change','single-read change','read:{fwd:string;rev:string}','pairBody:Record','tag:string[]','1.5 px cap','`g` on a focused alignment track'])expect(u,t).toContain(t);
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
    const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'),log.indexOf('## 0.7.0'));expect(un.match(BAN)).toBeNull();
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
