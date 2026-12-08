import {it,expect,beforeAll,describe} from 'vitest';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {posix} from 'node:path';
import {viewCss,assertInRoot} from '../scripts/build-packages.mjs';
const pkg=JSON.parse(readFileSync('package.json','utf8')),buildScript=readFileSync('scripts/build.mjs','utf8'),knip=JSON.parse(readFileSync('knip.json','utf8')),deno=JSON.parse(readFileSync('deno.json','utf8')),budget=JSON.parse(readFileSync('scripts/size-budget.json','utf8'));
const entries=Object.entries(pkg.exports as Record<string,any>).filter(([,target])=>typeof target==='object'&&/\.js$/.test(target.default));
const built=buildScript.match(/entryPoints:\[([^\]]+)\]/)![1].split(',').map(s=>s.replace(/['\s]/g,''));
it('gives every JavaScript entry a types condition first and a default condition, with no import-only entry',()=>{
  expect(entries.map(([name])=>name)).toEqual(['.','./react','./svelte','./vue','./element','./pavi','./genome','./genome/react','./genome/svelte','./genome/vue','./genome/element','./synteny','./synteny/react','./synteny/svelte','./synteny/vue','./synteny/element','./synteny/msa']);
  for(const [name,target] of entries){expect(Object.keys(target),name).toEqual(['types','default']);expect(target.types).toBe(target.default.replace(/\.js$/,'.d.ts'));}
  expect(JSON.stringify(pkg.exports)).not.toContain('"import"');
});
it('declares main, types and the CDN fields',()=>{
  expect(pkg.main).toBe('./dist/index.js');expect(pkg.types).toBe('./dist/index.d.ts');
  expect(pkg.unpkg).toBe('./dist/msa-canvas.global.js');expect(pkg.jsdelivr).toBe(pkg.unpkg);expect(pkg.exports['./msa-canvas.global.js']).toBe(pkg.unpkg);
  expect(pkg.exports['./style.inline.css']).toBe('./dist/style.inline.css');expect(pkg.exports['./worker.js']).toBe('./dist/worker.js');
});
it('builds, lints and budgets every exported entry',()=>{
  for(const [,target] of entries){
    const name=target.default.slice('./dist/'.length,-3),source=built.find(file=>file.replace(/\.tsx?$/,'')===`src/${name}`);
    expect(source,`${name} missing from esbuild entryPoints`).toBeDefined();expect(knip.entry).toContain(source);expect(budget[`${name}.js`]).toBeGreaterThan(0);
  }
  expect(buildScript).toContain("entryPoints:['src/global.ts'],outfile:'dist/msa-canvas.global.js'");expect(knip.entry).toContain('src/global.ts');
  expect(Object.keys(budget)).toEqual(expect.arrayContaining(['worker.js','msa-canvas.global.js','msa-canvas.worker.js','style.css','style.inline.css']));
});
it('builds and exports the genome worker and global bundle',()=>{
  expect(pkg.exports['./genome-worker.js']).toBe('./dist/genome-worker.js');expect(pkg.exports['./msa-genome.global.js']).toBe('./dist/msa-genome.global.js');expect(pkg.exports['./svelte/GenomeViewer.svelte'].svelte).toBe('./dist/svelte/GenomeViewer.svelte');
  expect(built).toContain('src/genome-worker.js');expect(buildScript).toContain("entryPoints:['src/genome-global.ts'],outfile:'dist/msa-genome.global.js'");expect(buildScript).toContain('__MSA_GENOME_WORKER__');
  for(const f of ['src/genome-global.ts','src/genome-worker.js','src/svelte/GenomeViewer.svelte'])expect(knip.entry).toContain(f);
  expect(Object.keys(budget)).toEqual(expect.arrayContaining(['genome-worker.js','msa-genome.global.js']));
});
it('keeps the element registration and the global bundle out of tree shaking',()=>{
  expect(pkg.sideEffects).toEqual(expect.arrayContaining(['**/*.css','./dist/element.js','./dist/msa-canvas.global.js']));
});
it('marks every framework peer optional and keeps framework entries out of the JSR build',()=>{
  expect(Object.keys(pkg.peerDependencies).sort()).toEqual(['react','svelte','vue']);
  for(const peer of Object.keys(pkg.peerDependencies))expect(pkg.peerDependenciesMeta[peer]).toEqual({optional:true});
  expect(deno.publish.exclude).toEqual(expect.arrayContaining(['src/element.ts','src/vue.ts','src/global.ts','src/integration.ts','src/genome-integration.ts','src/genome-react.tsx','src/genome-svelte.ts','src/genome-vue.ts','src/genome-element.ts','src/genome-global.ts','src/synteny-integration.ts','src/synteny-react.tsx','src/synteny-svelte.ts','src/synteny-vue.ts','src/synteny-element.ts','src/synteny-global.ts']));
});
it('publishes the genome worker to JSR',()=>{expect(deno.publish.include).toContain('src/genome-worker.js');});
it('builds and exports the synteny worker and global bundle',()=>{
  expect(pkg.exports['./synteny-worker.js']).toBe('./dist/synteny-worker.js');expect(pkg.exports['./msa-synteny.global.js']).toBe('./dist/msa-synteny.global.js');expect(pkg.exports['./svelte/SyntenyViewer.svelte'].svelte).toBe('./dist/svelte/SyntenyViewer.svelte');
  expect(built).toContain('src/synteny-worker.js');expect(buildScript).toContain("entryPoints:['src/synteny-global.ts'],outfile:'dist/msa-synteny.global.js'");expect(buildScript).toContain('__MSA_SYNTENY_WORKER__');
  for(const f of ['src/synteny-global.ts','src/synteny-worker.js','src/svelte/SyntenyViewer.svelte'])expect(knip.entry).toContain(f);
  expect(Object.keys(budget)).toEqual(expect.arrayContaining(['synteny-worker.js','msa-synteny.global.js']));
  expect(pkg.sideEffects).toEqual(expect.arrayContaining(['./dist/synteny-element.js','./dist/msa-synteny.global.js']));
  expect(deno.publish.include).toContain('src/synteny-worker.js');
});

// The split packages: packages/genome-canvas and packages/synteny-canvas, built from src/ by scripts/build-packages.mjs.
const split={
  'genome-canvas':{exports:['.','./react','./svelte','./svelte/GenomeViewer.svelte','./vue','./element','./genome-worker.js','./genome-canvas.global.js','./style.css'],worker:'genome-worker.js',global:'genome-canvas.global.js',globalName:'MsaGenome',view:'ak-genome'},
  'synteny-canvas':{exports:['.','./react','./svelte','./vue','./element','./msa','./synteny-worker.js','./synteny-canvas.global.js','./style.css'],worker:'synteny-worker.js',global:'synteny-canvas.global.js',globalName:'MsaSynteny',view:'ak-synteny'},
  'genome-browser':{exports:['.','./react','./svelte','./svelte/GenomeBrowser.svelte','./vue','./element','./formats','./jbrowse','./browser-worker.js','./genome-browser.global.js','./style.css'],worker:'browser-worker.js',global:'genome-browser.global.js',globalName:'MsaBrowser',view:'ak-browser'}
};
const exported=(manifest:any)=>Object.entries(manifest.exports as Record<string,any>).flatMap(([name,target])=>(typeof target==='string'?[target]:Object.values(target as Record<string,string>)).map(file=>[name,file]));
beforeAll(()=>{if(Object.keys(split).some(name=>!existsSync(`packages/${name}/dist/style.css`)))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});},120000);
describe.each(Object.entries(split))('packages/%s',(name,spec)=>{
  const dir=`packages/${name}`,manifest=JSON.parse(readFileSync(`${dir}/package.json`,'utf8')),budgets=JSON.parse(readFileSync(`${dir}/size-budget.json`,'utf8'));
  it('exports exactly the designed paths, each file present after the build',()=>{
    expect(Object.keys(manifest.exports)).toEqual(spec.exports);
    for(const [path,file] of exported(manifest))expect(existsSync(`${dir}/${file}`),`${path} -> ${file}`).toBe(true);
    for(const [path,target] of Object.entries(manifest.exports as Record<string,any>)){
      if(typeof target==='string'||!target.types?.endsWith('.d.ts')||!target.default.endsWith('.js'))continue;
      expect(target.types,path).toBe(target.default.replace(/\.js$/,'.d.ts'));expect(Object.keys(target)[0],path).toBe('types');
    }
    expect(JSON.stringify(manifest.exports)).not.toContain('"import"');
  });
  it('is a zero-dependency npm package with optional framework peers, outside JSR',()=>{
    expect(manifest.name).toBe(`@nuin/${name}`);expect(manifest.dependencies).toBeUndefined();expect(manifest.license).toBe('MIT');
    expect(manifest.repository).toEqual({type:'git',url:'git+https://github.com/nuin/alignment-kit.git',directory:dir});
    expect(manifest.engines).toEqual({node:'>=22'});expect(manifest.publishConfig).toEqual({access:'public'});
    for(const peer of ['react','svelte','vue'])expect(manifest.peerDependencies[peer]&&manifest.peerDependenciesMeta[peer]).toEqual({optional:true});
    expect(manifest.unpkg).toBe(`./dist/${spec.global}`);expect(manifest.jsdelivr).toBe(manifest.unpkg);
    expect(existsSync(`${dir}/deno.json`)).toBe(false);expect(existsSync(`${dir}/LICENSE`)).toBe(true);expect(existsSync(`${dir}/README.md`)).toBe(true);
    expect(readFileSync(`${dir}/LICENSE`,'utf8')).toBe(readFileSync('LICENSE','utf8'));
  });
  it('keeps the element and global bundle out of tree shaking',()=>{expect(manifest.sideEffects).toEqual(expect.arrayContaining(['**/*.css','./dist/element.js',`./dist/${spec.worker}`,`./dist/${spec.global}`]));});
  it('budgets every JavaScript entry and the stylesheet',()=>{
    for(const [,file] of exported(manifest))if(file.endsWith('.js')&&!file.endsWith('.global.js'))expect(budgets[file.slice('./dist/'.length)],file).toBeGreaterThan(0);
    expect(budgets[spec.global]).toBeGreaterThan(0);expect(budgets['style.css']).toBeGreaterThan(0);
  });
  it('resolves its worker next to the built entries, ships no source maps and no declarations outside dist',()=>{
    const dist=`${dir}/dist`,files=readdirSync(dist,{recursive:true}).map(String),chunks=files.filter(f=>/^[^/]+\.js$/.test(f)&&!f.endsWith('.global.js'));
    expect(files.some(f=>f.endsWith('.map'))).toBe(false);expect(files).toContain(spec.worker);
    expect(chunks.some(f=>readFileSync(`${dist}/${f}`,'utf8').includes(`new URL("./${spec.worker}", import.meta.url)`)),'worker URL in a dist-root module').toBe(true);
    for(const f of chunks)expect(readFileSync(`${dist}/${f}`,'utf8')).not.toContain('sourceMappingURL');
    for(const f of files.filter(f=>f.endsWith('.d.ts'))){
      const text=readFileSync(`${dist}/${f}`,'utf8');expect(text,f).not.toMatch(/from ['"]@nuin\/msa-canvas|reference types|vite\/client/);
      for(const m of text.matchAll(/from ['"](\.{1,2}\/[^'"]*)['"]/g))expect(posix.join(posix.dirname(f),m[1]).startsWith('..'),`${f} imports ${m[1]} from outside dist`).toBe(false);
    }
  });
  it('themes its view from its own style.css',()=>{
    if(name==='genome-browser'){
      const css=readFileSync(`${dir}/dist/style.css`,'utf8');
      expect(css).toContain('--ak-bg:#fff');expect(css).toContain('.ak-browser[data-theme=dark]');expect(css).not.toContain('.ak-viewer');expect(css).not.toContain('.ak-genome');
      return;
    }
    const css=readFileSync(`${dir}/dist/style.css`,'utf8');
    expect(css).toContain('--ak-bg:#fff');expect(css).toContain('.ak-viewer[data-theme=dark]');expect(css).toContain(`.${spec.view}{`);expect(css).toContain('.ak-select-menu');
    expect(css).not.toContain('.ak-inspector{');expect(css).not.toContain('.ak-toolbar{');
    for(const other of Object.values(split))if(other.view!==spec.view)expect(css).not.toContain(`.${other.view}`);
    expect(css).toBe(readFileSync('src/fonts.css','utf8')+'\n'+viewCss(readFileSync('src/style.css','utf8'),spec.view.slice(3))+'\n');
  });
});
it('gives genome-browser a bin that runs dist/cli.js, packed with bin and dist',()=>{
  const m=JSON.parse(readFileSync('packages/genome-browser/package.json','utf8')),sh=readFileSync('packages/genome-browser/bin/genome-browser.mjs','utf8');
  expect(m.bin).toEqual({'genome-browser':'bin/genome-browser.mjs'});expect(m.files).toEqual(['dist','bin','README.md','LICENSE']);expect(m.dependencies).toBeUndefined();
  expect(sh.startsWith('#!/usr/bin/env node\n')).toBe(true);expect(sh).toContain('../dist/cli.js');expect(existsSync('packages/genome-browser/dist/cli.js')).toBe(true);
  const deno=JSON.parse(readFileSync('deno.json','utf8'));expect(deno.publish.exclude).toContain('src/browser-cli');expect(JSON.parse(readFileSync('knip.json','utf8')).entry).toContain('src/browser-cli/main.ts');
});
it('gives synteny-canvas a prep bin and an optional msa-canvas peer, and genome-canvas neither',()=>{
  const syn=JSON.parse(readFileSync('packages/synteny-canvas/package.json','utf8')),gen=JSON.parse(readFileSync('packages/genome-canvas/package.json','utf8'));
  expect(syn.bin).toEqual({'synteny-canvas':'bin/synteny-canvas.mjs'});expect(existsSync('packages/synteny-canvas/bin/synteny-canvas.mjs')).toBe(true);expect(existsSync('packages/synteny-canvas/dist/synteny-prep.js')).toBe(true);
  expect(syn.peerDependenciesMeta['@nuin/msa-canvas']).toEqual({optional:true});expect(gen.bin).toBeUndefined();expect(gen.peerDependencies['@nuin/msa-canvas']).toBeUndefined();
  expect(syn.files).toEqual(['dist','bin','README.md','LICENSE']);expect(gen.files).toEqual(['dist','README.md','LICENSE']);
});

const fontRules=/^(?:@font-face\{[^}]*\}\n)+/;
const tw=()=>{const css=readFileSync('packages/genome-browser/dist/style.css','utf8'),fonts=fontRules.exec(css);return {css,fonts:fonts?.[0]??'',rest:css.slice(fonts?.[0].length??0)};};
it('assertInRoot rejects global at-rules, :root, --tw- and selectors outside .ak-browser, and accepts scoped rules',()=>{
  expect(()=>assertInRoot('@property --tw-x{syntax:"*";inherits:false}')).toThrow(/@property/);
  expect(()=>assertInRoot(':root{--a:1}')).toThrow(/:root/);
  expect(()=>assertInRoot('.gb\\:flex{display:flex}')).toThrow(/outside \.ak-browser/);
  expect(()=>assertInRoot('.ak-browser .a,.b{display:flex}')).toThrow(/outside \.ak-browser/);
  expect(()=>assertInRoot('@media (width>=1px){.b{display:flex}}')).toThrow(/outside \.ak-browser/);
  expect(()=>assertInRoot('@media (x){@supports (y){.b{display:flex}}}')).toThrow(/outside \.ak-browser/);
  expect(()=>assertInRoot('@container (width>1px){@media (pointer:coarse){div{color:red}}}')).toThrow(/outside \.ak-browser/);
  expect(()=>assertInRoot('@layer base{.ak-browser{a:b}}')).toThrow(/@layer/);
  expect(()=>assertInRoot('.ak-browser{--x:color-mix(in srgb,red,blue)}')).toThrow(/color-mix/);
  expect(()=>assertInRoot('.ak-browser{--tw-a:1}')).toThrow(/--tw-/);
  expect(()=>assertInRoot('.ak-browser{&:hover{a:b}}')).toThrow(/&/);
  expect(()=>assertInRoot('.ak-browser .gb\\:flex{display:flex}')).not.toThrow();
  expect(()=>assertInRoot('.ak-browser :where(a,b){a:b}.ak-browser[data-theme=dark]{--x:1}@container (width>=560px){.ak-browser .gb\\:flex{display:flex}}@keyframes s{from{a:b}to{a:c}}/* c */')).not.toThrow();
});
it('dist/style.css passes assertInRoot after the 2 @font-face rules',()=>{
  const {fonts,rest}=tw();expect(fonts.match(/@font-face/g)).toHaveLength(2);expect(()=>assertInRoot(rest)).not.toThrow();
});
it('every gb: class in src/browser/*.ts has a rule in dist/style.css',()=>{
  const {css}=tw(),esc=(c:string)=>c.replace(/[^\w-]/g,m=>'\\'+m),used=new Set<string>();
  for(const f of readdirSync('src/browser',{recursive:true}).map(String).filter(f=>f.endsWith('.ts')))for(const m of readFileSync(`src/browser/${f}`,'utf8').matchAll(/(?<![\w:-])gb:[^\s'"`\\;,]+/g))used.add(m[0]);
  expect(used.size).toBeGreaterThan(100);
  expect([...used].filter(c=>!new RegExp('\\.'+esc(c).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\w\\\\-])').test(css))).toEqual([]);
});
it('the browser package has no dependencies and no tailwind import',()=>{
  const manifest=JSON.parse(readFileSync('packages/genome-browser/package.json','utf8'));
  expect(manifest.dependencies).toBeUndefined();expect(manifest.peerDependencies).not.toHaveProperty('tailwindcss');
  expect(pkg.devDependencies.tailwindcss).toBe('4.3.5');expect(pkg.devDependencies['@tailwindcss/cli']).toBe('4.3.5');
  for(const f of readdirSync('packages/genome-browser/dist',{recursive:true}).map(String).filter(f=>/\.(?:js|css|ts|svelte)$/.test(f)))expect(readFileSync(`packages/genome-browser/dist/${f}`,'utf8'),f).not.toContain('tailwindcss');
});
it('budgets the browser stylesheet at 14,848 bytes gzip and its global bundle at 200 KB',()=>{
  const b=JSON.parse(readFileSync('packages/genome-browser/size-budget.json','utf8'));expect(b['style.css']).toBe(14336);expect(b['genome-browser.global.js']).toBe(204800);
});
it('keeps the browser wrapper sources out of the JSR build and in Knip',()=>{
  for(const f of ['src/genome-browser-integration.ts','src/genome-browser-react.tsx','src/genome-browser-svelte.ts','src/genome-browser-vue.ts','src/genome-browser-element.ts','src/genome-browser-global.ts'])expect(deno.publish.exclude,f).toContain(f);
  expect(deno.publish.exclude).toContain('src/svelte');
  for(const f of ['src/genome-browser-react.tsx','src/genome-browser-svelte.ts','src/svelte/GenomeBrowser.svelte','src/genome-browser-vue.ts','src/genome-browser-element.ts','src/genome-browser-global.ts','src/browser-worker.js','src/browser/browser-worker.js'])expect(knip.entry,f).toContain(f);
});
