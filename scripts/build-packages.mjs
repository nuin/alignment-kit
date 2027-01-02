// Builds packages/genome-canvas, packages/synteny-canvas and packages/genome-browser into packages/*/dist from the shared src/ tree. Each package bundles the shared helpers it uses, so it has no runtime dependencies.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, cp, readFile, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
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
  },
  'genome-browser':{
    entries:{index:'src/genome-browser.ts',react:'src/genome-browser-react.tsx',svelte:'src/genome-browser-svelte.ts',vue:'src/genome-browser-vue.ts',element:'src/genome-browser-element.ts',formats:'src/formats.ts'},
    dts:{index:'genome-browser',react:'genome-browser-react',svelte:'genome-browser-svelte',vue:'genome-browser-vue',element:'genome-browser-element',jbrowse:'genome-browser-jbrowse'},
    worker:'src/browser-worker.js',define:'__MSA_BROWSER_WORKER__',global:{src:'src/genome-browser-global.ts',out:'genome-browser.global.js',name:'MsaBrowser'},
    solo:{hic:'src/formats/hic.ts',cram:'src/formats/cram/reader.ts',jbrowse:'src/genome-browser-jbrowse.ts','browser-worker':'src/browser-worker.js'},component:{name:'GenomeBrowser',action:'genome-browser-svelte'},css:'tailwind',cli:true,ws:true
  }
};
const topCommas=head=>{const out=[];let d=0,at=0;for(let i=0;i<head.length;i++){const c=head[i];if(c==='('||c==='[')d++;else if(c===')'||c===']')d--;else if(c===','&&d===0){out.push(head.slice(at,i));at=i+1;}}out.push(head.slice(at));return out;};
const inRoot=head=>topCommas(head).every(sel=>sel.trim().startsWith('.ak-browser'));
/** Throws when the compiled Tailwind output could reach outside `.ak-browser`: an at-rule that is global (`@property`, `@layer`), a `:root` or `--tw-` rule, `color-mix`, an unflattened `&`, or a selector that does not start with `.ak-browser`. */
export function assertInRoot(css) {
  for(const bad of ['@property','@layer',':root','--tw-','color-mix'])if(css.includes(bad))throw new Error(`Compiled CSS holds ${bad}.`);
  if(css.includes('&'))throw new Error('Compiled CSS holds an unflattened &.');
  const rules=css.replace(/\/\*[^]*?\*\//g,'');const heads=[];let start=0;
  for(let i=0;i<rules.length;i++){
    const c=rules[i];
    if(c==='{'){
      const head=rules.slice(start,i).trim();
      if(!head.startsWith('@')&&!heads.some(h=>/^@(?:-\w+-)?keyframes/.test(h))&&!inRoot(head))throw new Error(`Compiled CSS holds a selector outside .ak-browser: ${head.slice(0,80)}`);
      heads.push(head);start=i+1;
    }else if(c==='}'){heads.pop();start=i+1;}
    else if(c===';')start=i+1;
  }
}
/** The Tailwind CLI output for src/browser/style.css without its license comment, checked by assertInRoot. */
function tailwindCss(out) {
  execFileSync('npx',['--no-install','@tailwindcss/cli','-i','src/browser/style.css','-o',`${out}/style.tw.css`,'--minify'],{stdio:['ignore','ignore','inherit']});
  return readFile(`${out}/style.tw.css`,'utf8').then(text=>{const css=text.replace(/^\/\*![^*]*\*\/\n?/,'');assertInRoot(css);return css;});
}
/** Shared tokens, base controls and the themed select, then that view's own rules, taken line by line from src/style.css. */
export function viewCss(style,view) {
  const lines=style.split('\n'),at=text=>lines.findIndex(l=>l.startsWith(text));
  const slice=(from,to)=>lines.slice(at(from),at(to)).join('\n');
  const own=lines.filter(l=>l.startsWith(`.ak-${view}`)||l.startsWith(`@media(max-width:760px){.ak-${view}`)).join('\n');
  return [slice('/* Tokens.','/* Main toolbar.'),slice('/* Native selects','/* Tools bar'),'.ak-viewer input::placeholder{color:var(--ak-muted);opacity:1}\n.ak-viewer :is(h1,h2,h3,h4,h5,h6){color:var(--ak-ink)}',own].join('\n');
}
export async function buildPackage(name) {
  const p=packages[name],root=`packages/${name}`,out=`${root}/dist`;
  await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
  // No source maps: a map would name ../../src paths that are not in the tarball.
  // `ws` turns on full esbuild minify: whitespace, syntax and identifiers. Classes, functions and locals get short names. Exports, methods, property keys and strings keep theirs. Whitespace took about 17,000 gzip bytes per genome-browser entry, syntax about 1,200. Names took 4,732 more (element.js 90,372 to 85,640 at fb91ba6).
  // Keep a relative ESM import per lazy reader in both hosts. The standalone
  // script supplies those readers to its Blob worker as closed factories.
  const ws=p.ws?{minify:true,define:{__AK_EMBEDDED__:'false'},plugins:[{
    name:'reader-siblings',setup(b){
      b.onResolve({filter:/^\.\.\/formats\/hic$/},()=>({path:'./hic.js',external:true}));
      b.onResolve({filter:/^\.\.\/formats\/cram\/reader$/},()=>({path:'./cram.js',external:true}));}
  }]}:{};
  await build({...base,...ws,entryPoints:p.entries,outdir:out,splitting:true,format:'esm',external});
  // A solo entry builds alone with its own copy of the shared modules, so its chunks do not change the other entries.
  for(const [entry,src] of Object.entries(p.solo??{}))await build({...base,...ws,entryPoints:{[entry]:src},outdir:out,splitting:false,format:'esm',external});
  let wrap={},embedded={};
  if(p.solo?.cram){
    // Vite's default worker output is an IIFE. Give it the sibling as a
    // relocatable asset URL so it can leave this module import to the browser.
    const file=out+'/browser-worker.js';
    let code=await readFile(file,'utf8'),banner='(()=>{';
    for(const name of ['cram','hic']){
      const load=`import("./${name}.js")`;
      if(!code.includes(load))throw Error('Missing worker import for '+name);
      code=code.replace(load,`import(/* @vite-ignore */new URL("./${name}.js",import.meta.url).href)`);
      const reader=await build({...base,entryPoints:[p.solo[name]],format:'iife',globalName:'reader',minify:true,write:false});
      banner+='function __AK_'+name.toUpperCase()+'__(){'+reader.outputFiles[0].text+'return reader}';
    }
    await writeFile(file,code);
    wrap={banner:{js:banner},footer:{js:'globalThis.MsaBrowser=MsaBrowser;})();'}};
    embedded={__AK_EMBEDDED__:'true'};
  }
  const worker=await build({...base,entryPoints:[p.worker],format:'iife',minify:true,write:false,define:embedded});
  await build({...base,...wrap,entryPoints:[p.global.src],outfile:`${out}/${p.global.out}`,format:'iife',globalName:p.global.name,minify:true,define:{...embedded,[p.define]:JSON.stringify(worker.outputFiles[0].text)}});
  if(p.prep){
    await build({entryPoints:['src/synteny/prep.ts'],outfile:`${out}/synteny-prep.js`,bundle:true,format:'esm',platform:'node',target:'node22',logLevel:'info'});
  }
  if(p.cli)await build({entryPoints:['src/browser-cli/main.ts'],outfile:`${out}/cli.js`,bundle:true,minify:true,format:'esm',platform:'node',target:'node22',logLevel:'info'});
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
    const rel=file.replaceAll('\\','/'),text=await readFile(`${out}/${rel}`,'utf8'),next=addJsExtensions(text,rel,path=>existsSync(`${out}/${path}`));
    if(next!==text)await writeFile(`${out}/${rel}`,next);
  }
  await cp('src/fonts',`${out}/fonts`,{recursive:true});
  if(p.css==='tailwind'){
    const tw=await tailwindCss(out);
    await writeFile(`${out}/style.css`,(await readFile('src/fonts.css','utf8'))+'\n'+tw+'\n');await rm(`${out}/style.tw.css`);
  }else await writeFile(`${out}/style.css`,(await readFile('src/fonts.css','utf8'))+'\n'+viewCss(await readFile('src/style.css','utf8'),p.css)+'\n');
  console.log(`Built ${name}.`);
  console.log(sizeTable(sizeRows(JSON.parse(await readFile(`${root}/size-budget.json`,'utf8')),path=>readFileSync(`${out}/${path}`),()=>readdirSync(out))));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href)for(const name of Object.keys(packages))await buildPackage(name);
