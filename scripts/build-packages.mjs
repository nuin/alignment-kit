// Builds packages/genome-canvas and packages/synteny-canvas into packages/*/dist from the shared src/ tree. Each package bundles the shared helpers it uses, so it has no runtime dependencies.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, cp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { addJsExtensions, sizeRows, sizeTable } from './package-tools.mjs';
const external=['react','react/jsx-runtime','svelte','svelte/*','vue'],base={bundle:true,platform:'browser',target:'es2022',logOverride:{'empty-import-meta':'silent'},logLevel:'info'};
// dts maps each entry name to the declaration file tsc emits for its source, and the shim `<name>.d.ts` re-exports it.
export const packages={
  'genome-canvas':{
    entries:{index:'src/genome.ts',react:'src/genome-react.tsx',svelte:'src/genome-svelte.ts',vue:'src/genome-vue.ts',element:'src/genome-element.ts','genome-worker':'src/genome-worker.js'},
    dts:{index:'genome',react:'genome-react',svelte:'genome-svelte',vue:'genome-vue',element:'genome-element'},
    worker:'src/genome-worker.js',define:'__MSA_GENOME_WORKER__',global:{src:'src/genome-global.ts',out:'genome-canvas.global.js',name:'MsaGenome'},
    component:{name:'GenomeViewer',action:'genome-svelte'},css:'genome'
  },
  'synteny-canvas':{
    entries:{index:'src/synteny.ts',react:'src/synteny-react.tsx',svelte:'src/synteny-svelte.ts',vue:'src/synteny-vue.ts',element:'src/synteny-element.ts',msa:'src/synteny-msa.ts','synteny-worker':'src/synteny-worker.js'},
    dts:{index:'synteny',react:'synteny-react',svelte:'synteny-svelte',vue:'synteny-vue',element:'synteny-element',msa:'synteny-msa'},
    worker:'src/synteny-worker.js',define:'__MSA_SYNTENY_WORKER__',global:{src:'src/synteny-global.ts',out:'synteny-canvas.global.js',name:'MsaSynteny'},
    component:null,css:'synteny',prep:true
  }
};
/** Shared tokens, base controls and the themed select, then that view's own rules, taken line by line from src/style.css. */
export function viewCss(style,view) {
  const lines=style.split('\n'),at=text=>lines.findIndex(l=>l.startsWith(text));
  const slice=(from,to)=>lines.slice(at(from),at(to)).join('\n');
  const own=lines.filter(l=>l.startsWith(`.ak-${view}`)||l.startsWith(`@media(max-width:760px){.ak-${view}`)).join('\n');
  return [slice('/* Tokens.','/* Main toolbar.'),slice('/* Native selects','/* Tools bar'),'.ak-viewer input::placeholder{color:var(--ak-muted);opacity:1}\n.ak-viewer :is(h1,h2,h3,h4,h5,h6){color:var(--ak-ink)}',own].join('\n');
}
/** The shared source tags its public exports `@deprecated Use @nuin/<name>` for the msa-canvas entries; in the new packages that notice would point at itself, so it is removed from their declarations. */
export const stripDeprecation=text=>text.replace(/^[ \t]*\/\*\* @deprecated Use `@nuin\/[a-z-]+`;[^\n]*\*\/\n/gm,'').replace(/^[ \t]*\* @deprecated Use `@nuin\/[a-z-]+`;[^\n]*\n/gm,'');
export async function buildPackage(name) {
  const p=packages[name],root=`packages/${name}`,out=`${root}/dist`;
  await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
  // No source maps: a map would name ../../src paths that are not in the tarball.
  await build({...base,entryPoints:p.entries,outdir:out,splitting:true,format:'esm',external});
  const worker=await build({...base,entryPoints:[p.worker],format:'iife',minify:true,write:false});
  await build({...base,entryPoints:[p.global.src],outfile:`${out}/${p.global.out}`,format:'iife',globalName:p.global.name,minify:true,define:{[p.define]:JSON.stringify(worker.outputFiles[0].text)}});
  if(p.prep){
    await build({entryPoints:['src/synteny/prep.ts'],outfile:`${out}/synteny-prep.js`,bundle:true,format:'esm',platform:'node',target:'node22',logLevel:'info'});
  }
  if(p.component){
    const {name:c,action}=p.component;await mkdir(`${out}/svelte`,{recursive:true});
    await writeFile(`${out}/svelte/${c}.svelte`,(await readFile(`src/svelte/${c}.svelte`,'utf8')).replace(`'../${action}.js'`,"'../svelte.js'"));
    await cp(`src/svelte/${c}.svelte.d.ts`,`${out}/svelte/${c}.svelte.d.ts`);
  }
  execFileSync('node',['node_modules/typescript/bin/tsc','--project',`${root}/tsconfig.build.json`],{stdio:'inherit'});
  for(const [entry,src] of Object.entries(p.dts)){
    if(existsSync(`${out}/${entry}.d.ts`))throw new Error(`${name}: ${entry}.d.ts collides with a declaration emitted from src/.`);
    await writeFile(`${out}/${entry}.d.ts`,`export * from './${src}.js';\n`);
  }
  for(const file of await readdir(out,{recursive:true})){
    if(!file.endsWith('.d.ts'))continue;
    const rel=file.replaceAll('\\','/'),text=await readFile(`${out}/${rel}`,'utf8'),next=addJsExtensions(stripDeprecation(text),rel,path=>existsSync(`${out}/${path}`));
    if(next!==text)await writeFile(`${out}/${rel}`,next);
  }
  await cp('src/fonts',`${out}/fonts`,{recursive:true});
  await writeFile(`${out}/style.css`,(await readFile('src/fonts.css','utf8'))+'\n'+viewCss(await readFile('src/style.css','utf8'),p.css)+'\n');
  console.log(`Built ${name}.`);
  console.log(sizeTable(sizeRows(JSON.parse(await readFile(`${root}/size-budget.json`,'utf8')),path=>readFileSync(`${out}/${path}`))));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href)for(const name of Object.keys(packages))await buildPackage(name);
