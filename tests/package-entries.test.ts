import {it,expect,beforeAll,describe} from 'vitest';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {viewCss} from '../scripts/build-packages.mjs';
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
  'synteny-canvas':{exports:['.','./react','./svelte','./vue','./element','./msa','./synteny-worker.js','./synteny-canvas.global.js','./style.css'],worker:'synteny-worker.js',global:'synteny-canvas.global.js',globalName:'MsaSynteny',view:'ak-synteny'}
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
    for(const f of files.filter(f=>f.endsWith('.d.ts')))expect(readFileSync(`${dist}/${f}`,'utf8'),f).not.toMatch(/from ['"](?:\.\.\/){2,}|from ['"]@nuin\/msa-canvas|reference types|vite\/client/);
  });
  it('themes its view from its own style.css',()=>{
    const css=readFileSync(`${dir}/dist/style.css`,'utf8');
    expect(css).toContain('--ak-bg:#fff');expect(css).toContain('.ak-viewer[data-theme=dark]');expect(css).toContain(`.${spec.view}{`);expect(css).toContain('.ak-select-menu');
    expect(css).not.toContain('.ak-inspector{');expect(css).not.toContain('.ak-toolbar{');
    for(const other of Object.values(split))if(other.view!==spec.view)expect(css).not.toContain(`.${other.view}`);
    expect(css).toBe(readFileSync('src/fonts.css','utf8')+'\n'+viewCss(readFileSync('src/style.css','utf8'),spec.view.slice(3))+'\n');
  });
});
it('gives synteny-canvas a prep bin and an optional msa-canvas peer, and genome-canvas neither',()=>{
  const syn=JSON.parse(readFileSync('packages/synteny-canvas/package.json','utf8')),gen=JSON.parse(readFileSync('packages/genome-canvas/package.json','utf8'));
  expect(syn.bin).toEqual({'synteny-canvas':'bin/synteny-canvas.mjs'});expect(existsSync('packages/synteny-canvas/bin/synteny-canvas.mjs')).toBe(true);expect(existsSync('packages/synteny-canvas/dist/synteny-prep.js')).toBe(true);
  expect(syn.peerDependenciesMeta['@nuin/msa-canvas']).toEqual({optional:true});expect(gen.bin).toBeUndefined();expect(gen.peerDependencies['@nuin/msa-canvas']).toBeUndefined();
  expect(syn.files).toEqual(['dist','bin','README.md','LICENSE']);expect(gen.files).toEqual(['dist','README.md','LICENSE']);
});
