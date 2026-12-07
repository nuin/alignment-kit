import {readFileSync,readdirSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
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
  it('gives the genome browser entries headroom under Node 22 zlib',()=>{
    const b=JSON.parse(read('packages/genome-browser/size-budget.json'));
    for(const [k,v] of Object.entries({'index.js':65536,'react.js':67584,'svelte.js':66560,'vue.js':66560,'element.js':66560,'formats.js':25600,'browser-worker.js':41984}))expect(b[k],k).toBeGreaterThanOrEqual(v);
  });
  it('records the controller ruling on the normalized audit spans',()=>{
    const a=read('docs/source-similarity-audit.md');
    expect(a).toContain('Controller ruling: the target "no match above the thresholds" is met with explanation');
    expect(a).not.toContain('stays unmet');
    expect(a).not.toContain('does not meet the target');
  });
});
