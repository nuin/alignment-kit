// Packs @nuin/genome-canvas, @nuin/synteny-canvas and @nuin/genome-browser, installs each tarball alone into a temp consumer (no @nuin/msa-canvas), and checks declarations, bundler builds, SSR imports, require(), the global bundle and the prep bin. Run after `npm run build`.
import { mkdtemp,writeFile,mkdir,readFile,symlink,realpath,readdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { execFileSync, spawnSync } from 'node:child_process';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build as esbuild } from 'esbuild';
import { compile } from 'svelte/compiler';
import assert from 'node:assert/strict';
const specs={
  'genome-canvas':{
    types:`import { createGenomeViewer, type GenomeSources, type GenomeViewerOptions } from '@nuin/genome-canvas';
import { GenomeViewer as GenomeReact } from '@nuin/genome-canvas/react';
import { genomeViewer } from '@nuin/genome-canvas/svelte';
import GenomeSvelte from '@nuin/genome-canvas/svelte/GenomeViewer.svelte';
import { GenomeViewer as GenomeVue } from '@nuin/genome-canvas/vue';
import { MsaGenomeElement } from '@nuin/genome-canvas/element';
const sources:GenomeSources={coverage:[{name:'s1',regions:'chr1\\t0\\t10\\t5\\n'}]},options:GenomeViewerOptions={worker:false,thresholds:[10,20]};
const el:MsaGenomeElement=document.createElement('msa-genome');el.sources=sources;el.options=options;
el.addEventListener('genome-load',event=>{const n:number=event.detail.samples.length;return n;});
const state:number[]=createGenomeViewer(el,options).getState().thresholds;
export { GenomeReact, genomeViewer, GenomeSvelte, GenomeVue, state };`,
    app:`import {createRoot} from 'react-dom/client';import {GenomeViewer} from '@nuin/genome-canvas/react';import '@nuin/genome-canvas/element';import {mount} from 'svelte';import GenomeSvelte from '@nuin/genome-canvas/svelte/GenomeViewer.svelte';import {createApp,h} from 'vue';import {GenomeViewer as GenomeVue} from '@nuin/genome-canvas/vue';import '@nuin/genome-canvas/style.css';const o={worker:false};createRoot(document.getElementById('app')!).render(<GenomeViewer options={o}/>);mount(GenomeSvelte,{target:document.body,props:{options:o}});createApp(()=>h(GenomeVue,{options:o})).mount(document.body.appendChild(document.createElement('div')));document.body.append(document.createElement('msa-genome'));`,
    svelteApp:`<script>import GenomeViewer from '@nuin/genome-canvas/svelte/GenomeViewer.svelte';</script><GenomeViewer options={{worker:false}}/>`,
    ssr:`const core=await import('@nuin/genome-canvas'),{GenomeViewer:R}=await import('@nuin/genome-canvas/react'),{genomeViewer:action}=await import('@nuin/genome-canvas/svelte'),{GenomeViewer:V}=await import('@nuin/genome-canvas/vue'),{MsaGenomeElement:E}=await import('@nuin/genome-canvas/element');
if(!renderToString(createElement(R,{})).includes('<div')||typeof action!=='function'||typeof core.createGenomeViewer!=='function')throw Error('Genome SSR failed');
if(await renderVue(createSSRApp(()=>h(V,{class:'host'})))!=='<div class="host"></div>')throw Error('Genome Vue SSR failed');
if(typeof E!=='function'||typeof customElements!=='undefined')throw Error('Genome element import is not SSR-safe');`,
    worker:'genome-worker',global:{file:'genome-canvas.global.js',name:'MsaGenome',tag:'msa-genome',api:'createGenomeViewer',el:'MsaGenomeElement',cls:'.ak-genome'},define:'msa-genome',required:['dist/svelte/GenomeViewer.svelte','dist/svelte/GenomeViewer.svelte.d.ts']
  },
  'genome-browser':{
    types:`import { createBrowser, type BrowserConfig, type GenomeBrowser } from '@nuin/genome-browser';
import { GenomeBrowser as BrowserReact, type BrowserProps } from '@nuin/genome-browser/react';
import { genomeBrowser } from '@nuin/genome-browser/svelte';
import BrowserSvelte from '@nuin/genome-browser/svelte/GenomeBrowser.svelte';
import { GenomeBrowser as BrowserVue } from '@nuin/genome-browser/vue';
import { MsaBrowserElement } from '@nuin/genome-browser/element';
import { BamFile, BigWig, type ReadBatch } from '@nuin/genome-browser/formats';
import { fromJBrowseConfig, orderConfig, SKIP, type Skip } from '@nuin/genome-browser/jbrowse';
const config:BrowserConfig={worker:false,assembly:{chromSizes:'https://x.test/sizes'},tracks:['https://x.test/a.bam'],locus:'chr1:1-100'};
const props:BrowserProps={config,locus:'chr1:1-50',onLocus:locus=>{const n:number=locus.start;return n;}};
const el:MsaBrowserElement=document.createElement('msa-browser');el.config=config;el.locus='chr1:1-10';
el.addEventListener('browser-locus',event=>{const n:number=event.detail.start;return n;});
const made:Promise<GenomeBrowser>=createBrowser(el,config);
const readers:[typeof BamFile,typeof BigWig,ReadBatch|undefined]=[BamFile,BigWig,undefined];
const imported:{config:BrowserConfig;skipped:Skip[];notes:string[]}=fromJBrowseConfig({tracks:[{trackId:'a',uri:'https://x.test/a.bw'}]},{assembly:'hg38',base:'https://x.test/'});
const ordered:BrowserConfig=orderConfig(imported.config);const why:string=SKIP.textSearching;
export { BrowserReact, genomeBrowser, BrowserSvelte, BrowserVue, made, props, readers, ordered, why };`,
    app:`import {createRoot} from 'react-dom/client';import {GenomeBrowser} from '@nuin/genome-browser/react';import '@nuin/genome-browser/element';import {mount} from 'svelte';import BrowserSvelte from '@nuin/genome-browser/svelte/GenomeBrowser.svelte';import {createApp,h} from 'vue';import {GenomeBrowser as BrowserVue} from '@nuin/genome-browser/vue';import '@nuin/genome-browser/style.css';const o={worker:false,assembly:{chromSizes:'https://x.test/sizes'}};createRoot(document.getElementById('app')!).render(<GenomeBrowser config={o}/>);mount(BrowserSvelte,{target:document.body,props:{config:o}});createApp(()=>h(BrowserVue,{config:o})).mount(document.body.appendChild(document.createElement('div')));document.body.append(document.createElement('msa-browser'));`,
    svelteApp:`<script>import GenomeBrowser from '@nuin/genome-browser/svelte/GenomeBrowser.svelte';</script><GenomeBrowser config={{worker:false}}/>`,
    ssr:`const core=await import('@nuin/genome-browser'),{GenomeBrowser:R}=await import('@nuin/genome-browser/react'),{genomeBrowser:action}=await import('@nuin/genome-browser/svelte'),{GenomeBrowser:V}=await import('@nuin/genome-browser/vue'),{MsaBrowserElement:E}=await import('@nuin/genome-browser/element'),formats=await import('@nuin/genome-browser/formats');
if(!renderToString(createElement(R,{})).includes('<div')||typeof action!=='function'||typeof core.createBrowser!=='function'||typeof formats.BamFile!=='function')throw Error('Browser SSR failed');
if(await renderVue(createSSRApp(()=>h(V,{class:'host'})))!=='<div class="host"></div>')throw Error('Browser Vue SSR failed');
if(typeof E!=='function'||typeof customElements!=='undefined')throw Error('Browser element import is not SSR-safe');`,
    worker:'browser-worker',lazy:['Filter tracks','Retry failed sources','Close shortcuts','Copy location'],global:{file:'genome-browser.global.js',name:'MsaBrowser',tag:'msa-browser',api:'createBrowser',el:'MsaBrowserElement',cls:'.ak-browser',prop:'config',init:`{worker:false,assembly:{chromSizes:'https://x.test/sizes'},locus:'chr1:1-100'}`},define:'msa-browser',required:['dist/svelte/GenomeBrowser.svelte','dist/svelte/GenomeBrowser.svelte.d.ts','bin/genome-browser.mjs','dist/cli.js']
  },
  'synteny-canvas':{
    types:`import { createSyntenyViewer, type SyntenyLoad, type SyntenyViewerOptions } from '@nuin/synteny-canvas';
import { SyntenyViewer as SyntenyReact } from '@nuin/synteny-canvas/react';
import { syntenyViewer } from '@nuin/synteny-canvas/svelte';
import { SyntenyViewer as SyntenyVue } from '@nuin/synteny-canvas/vue';
import { MsaSyntenyElement } from '@nuin/synteny-canvas/element';
import { openBlock, type BlockTarget } from '@nuin/synteny-canvas/msa';
const sources:SyntenyLoad={alignments:{text:'q\\t10\\t0\\t10\\t+\\tt\\t10\\t0\\t10\\t10\\t10\\t60\\n'}},options:SyntenyViewerOptions={worker:false,layout:'own'};
const el:MsaSyntenyElement=document.createElement('msa-synteny');el.sources=sources;el.options=options;
el.addEventListener('synteny-load',event=>{const n:number=event.detail.records;return n;});
const state:string=createSyntenyViewer(el,options).getState().layout;
const target:BlockTarget={setAlignment:async alignment=>{void alignment.rows;}};
export { SyntenyReact, syntenyViewer, SyntenyVue, state, openBlock, target };`,
    app:`import {createRoot} from 'react-dom/client';import {SyntenyViewer} from '@nuin/synteny-canvas/react';import '@nuin/synteny-canvas/element';import {mount} from 'svelte';import App from './App.svelte';import {createApp,h} from 'vue';import {SyntenyViewer as SyntenyVue} from '@nuin/synteny-canvas/vue';import '@nuin/synteny-canvas/style.css';const o={worker:false};createRoot(document.getElementById('app')!).render(<SyntenyViewer options={o}/>);mount(App,{target:document.body,props:{options:o}});createApp(()=>h(SyntenyVue,{options:o})).mount(document.body.appendChild(document.createElement('div')));document.body.append(document.createElement('msa-synteny'));`,
    svelteApp:`<script>import {syntenyViewer} from '@nuin/synteny-canvas/svelte';</script><div use:syntenyViewer={{options:{worker:false}}}></div>`,
    ssr:`const core=await import('@nuin/synteny-canvas'),{SyntenyViewer:R}=await import('@nuin/synteny-canvas/react'),{syntenyViewer:action}=await import('@nuin/synteny-canvas/svelte'),{SyntenyViewer:V}=await import('@nuin/synteny-canvas/vue'),{MsaSyntenyElement:E}=await import('@nuin/synteny-canvas/element'),msa=await import('@nuin/synteny-canvas/msa');
if(!renderToString(createElement(R,{})).includes('<div')||typeof action!=='function'||typeof core.createSyntenyViewer!=='function'||typeof msa.openBlock!=='function')throw Error('Synteny SSR failed');
if(await renderVue(createSSRApp(()=>h(V,{class:'host'})))!=='<div class="host"></div>')throw Error('Synteny Vue SSR failed');
if(typeof E!=='function'||typeof customElements!=='undefined')throw Error('Synteny element import is not SSR-safe');`,
    worker:'synteny-worker',global:{file:'synteny-canvas.global.js',name:'MsaSynteny',tag:'msa-synteny',api:'createSyntenyViewer',el:'MsaSyntenyElement',cls:'.ak-synteny'},define:'msa-synteny',required:['bin/synteny-canvas.mjs','dist/synteny-prep.js']
  }
};
const forbidden=/(?:\.map$|^src\/|^tests?\/|fixtures|^scripts\/|^demo\/|^python\/|^r\/|node_modules|tsconfig|size-budget)/;
const peerNames=['react','react-dom','svelte','vue'];
const peers=Object.fromEntries(peerNames.map(name=>[name,JSON.parse(readFileSync(resolve('node_modules',name,'package.json'),'utf8')).version]));
const paf='q1\t100\t0\t80\t+\tt1\t100\t0\t80\t70\t80\t60\tcg:Z:40=1X39=\n'+'q1\t100\t0\t80\t-\tt1\t100\t10\t90\t70\t80\t60\tcg:Z:80=\n';
for(const [name,spec] of Object.entries(specs).filter(([name])=>!process.argv[2]||name===process.argv[2])){
  const tmp=await realpath(await mkdtemp(join(tmpdir(),`alignment-kit-${name}-`))),pkgSrc=resolve('packages',name),manifest=JSON.parse(readFileSync(join(pkgSrc,'package.json'),'utf8')),scope=`@nuin/${name}`;
  const packed=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--cache',join(tmp,'cache'),'--pack-destination',tmp,'--logs-dir',join(tmp,'logs')],{cwd:pkgSrc,encoding:'utf8'}));
  const tgz=join(tmp,packed[0].filename),contents=packed[0].files.map(file=>file.path);
  console.log(`${scope}@${manifest.version}: ${contents.length} files, ${packed[0].size} bytes packed, ${packed[0].unpackedSize} unpacked`);
  const exportsFiles=Object.values(manifest.exports).flatMap(target=>typeof target==='string'?[target]:Object.values(target)).map(file=>file.replace(/^\.\//,''));
  for(const required of [...exportsFiles,'package.json','README.md','LICENSE','dist/fonts/IBMPlex-LICENSE.txt',...spec.required,...Object.values(manifest.bin??{}).map(file=>file.replace(/^\.\//,''))])assert.ok(contents.includes(required),`${scope} archive lacks ${required}`);
  assert.deepEqual(contents.filter(path=>forbidden.test(path)),[],`${scope} archive holds development files`);
  assert.deepEqual(contents.filter(path=>!/^(?:dist\/|bin\/|package\.json$|README\.md$|LICENSE$)/.test(path)),[],`${scope} archive holds files outside dist, bin and the manifest`);
  for(const file of contents.filter(path=>/^dist\/.*\.js$/.test(path)))assert.ok(!/\beval\(|new Function\b/.test(readFileSync(join(pkgSrc,file),'utf8')),`${scope} ${file} holds eval( or new Function`);
  await writeFile(join(tmp,'package.json'),JSON.stringify({private:true,type:'module',dependencies:{[scope]:`file:${tgz}`,...peers}}));
  const dir=join(tmp,'node_modules',scope);await mkdir(dir,{recursive:true});
  execFileSync('tar',['-xzf',tgz,'--strip-components=1','-C',dir]);
  for(const peer of peerNames)await symlink(resolve('node_modules',peer),join(tmp,'node_modules',peer),'dir');
  await mkdir(join(tmp,'node_modules/@types'));await symlink(resolve('node_modules/@types/react'),join(tmp,'node_modules/@types/react'),'dir');
  assert.equal((await readdir(join(tmp,'node_modules/@nuin'))).join(),name,'Only the package under test may be installed in @nuin');
  assert.match(await readFile(join(dir,'dist/react.js'),'utf8'),/^["']use client["'];/,`${scope} dist/react.js must start with the "use client" directive`);
  // Declarations resolve under node16 and bundler resolution, and reach nothing outside the package.
  await mkdir(join(tmp,'types'));await writeFile(join(tmp,'types/consumer.ts'),spec.types+'\n');
  for(const [mode,module,moduleResolution] of [['node16','node16','node16'],['bundler','esnext','bundler']]){
    await writeFile(join(tmp,`types/tsconfig.${mode}.json`),JSON.stringify({compilerOptions:{target:'es2022',module,moduleResolution,lib:['es2022','dom','dom.iterable'],strict:true,noEmit:true,skipLibCheck:false,types:[]},files:['consumer.ts']}));
    execFileSync('node',[resolve('node_modules/typescript/bin/tsc'),'--project',join(tmp,`types/tsconfig.${mode}.json`)],{stdio:'inherit'});
  }
  console.log(`${scope}: declarations type-check under moduleResolution node16 and bundler`);
  // React, Svelte, Vue and the element through Vite; the worker must be emitted from the package's own dist/.
  await writeFile(join(tmp,'index.html'),'<div id="app"></div><script type="module" src="/app.tsx"></script>');
  await writeFile(join(tmp,'app.tsx'),spec.app);await writeFile(join(tmp,'App.svelte'),spec.svelteApp);
  await build({configFile:false,root:tmp,plugins:[svelte()],logLevel:'warn',esbuild:{jsx:'automatic'},build:{outDir:join(tmp,'build'),rollupOptions:{input:{app:join(tmp,'index.html')}}}});
  const assets=await readdir(join(tmp,'build/assets')),built=(await Promise.all(assets.filter(file=>file.endsWith('.js')).map(file=>readFile(join(tmp,'build/assets',file),'utf8')))).join('\n'),css=(await Promise.all(assets.filter(file=>file.endsWith('.css')).map(file=>readFile(join(tmp,'build/assets',file),'utf8')))).join('\n');
  assert.ok(assets.some(file=>new RegExp(`^${spec.worker}-.*\\.js$`).test(file)),`Vite did not emit ${spec.worker}-*.js from ${scope}`);
  for(const t of spec.lazy??[])assert.ok(built.includes(t),`The ${scope} consumer build lacks "${t}": a lazy panel chunk did not reach it`);
  assert.match(built,new RegExp(`customElements\\.define\\(["']${spec.define}["']`),`The ${spec.define} registration was tree-shaken out`);
  assert.ok(css.includes('--ak-bg:#fff')&&css.includes(spec.global.cls+'{'),`${scope}/style.css did not reach the consumer build`);
  // The emitted worker is the package's worker, not an empty module.
  const workerFile=assets.find(file=>new RegExp(`^${spec.worker}-.*\\.js$`).test(file));assert.ok((await readFile(join(tmp,'build/assets',workerFile),'utf8')).includes('onmessage'),'The emitted worker has no message handler');
  console.log(`${scope}: React, Svelte, Vue and element consumers build with Vite, and ${workerFile} is emitted`);
  const serverCode=`import {renderToString} from 'react-dom/server';import {createElement} from 'react';import {createSSRApp,h} from 'vue';import {renderToString as renderVue} from 'vue/server-renderer';
${spec.ssr}
console.log('${scope}: server imports pass');`;
  execFileSync('node',['--input-type=module','-e',serverCode],{cwd:tmp,stdio:'inherit'});
  execFileSync('node',['-e',`const core=require('${scope}');if(typeof core.${spec.global.api}!=='function')throw Error('require() failed');console.log('${scope}: loads through require()');`],{cwd:tmp,stdio:'inherit'});
  await writeFile(join(tmp,'ssr.ts'),`import {render} from 'svelte/server';import App from './App.svelte';const result=render(App);if(!result.body.includes('<div'))throw Error('Svelte SSR failed');console.log('${scope}: Svelte SSR passes');`);
  await esbuild({absWorkingDir:tmp,entryPoints:['ssr.ts'],outfile:join(tmp,'ssr.mjs'),bundle:true,platform:'node',format:'esm',conditions:['node'],plugins:[{name:'svelte-ssr',setup(builder){builder.onLoad({filter:/\.svelte$/},async({path})=>({contents:compile(await readFile(path,'utf8'),{filename:path,generate:'server'}).js.code,loader:'js',resolveDir:resolve(path,'..')}));}}]});
  execFileSync('node',[join(tmp,'ssr.mjs')],{cwd:tmp,stdio:'inherit'});
  // The global bundle from a plain HTML file. jsdom has no ResizeObserver, canvas or Worker, so the page runs worker: false.
  const g=spec.global,globalJs=await readFile(join(dir,'dist',g.file),'utf8');
  assert.ok(!globalJs.includes('import.meta')&&globalJs.includes('createObjectURL(new Blob(['),`${g.file} must inline its worker and hold no import.meta`);
  for(const t of spec.lazy??[])assert.ok(globalJs.includes(t),`${g.file} lacks "${t}": it must inline the lazy panels`);
  await writeFile(join(tmp,'global.html'),`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="./node_modules/${scope}/dist/style.css"><script src="./node_modules/${scope}/dist/${g.file}"></script></head><body><${g.tag} id="viewer"></${g.tag}><script>document.getElementById('viewer').${g.prop??'options'}=${g.init??'{worker:false}'};</script></body></html>`);
  const page=await JSDOM.fromFile(join(tmp,'global.html'),{url:pathToFileURL(join(tmp,'global.html')).href,runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,beforeParse(window){window.ResizeObserver=class{observe(){}disconnect(){}};window.TextDecoder??=TextDecoder;window.fetch??=async()=>new Response('chr1\t1000\n');window.TextEncoder??=TextEncoder;window.HTMLCanvasElement.prototype.getContext=()=>null;}});
  await new Promise(done=>page.window.addEventListener('load',done));await new Promise(done=>setTimeout(done,g.init?500:0));
  assert.equal(typeof page.window[g.name]?.[g.api],'function',`${g.file} did not set window.${g.name}`);
  assert.equal(page.window.customElements.get(g.tag),page.window[g.name][g.el],`${g.file} did not define <${g.tag}>`);
  assert.ok(page.window.document.getElementById('viewer').querySelector(g.cls),`<${g.tag}> did not mount from the global bundle`);page.window.close();
  console.log(`${scope}: ${g.file} loads from a plain HTML file and mounts <${g.tag}>`);
  if(name==='synteny-canvas'){
    // synteny-canvas prep writes a .syn from plain and gzip input; msa-canvas synteny prep exits 1 and names it.
    const {gzipSync}=await import('node:zlib'),{writeFileSync,existsSync}=await import('node:fs');
    writeFileSync(join(tmp,'in.paf'),paf);writeFileSync(join(tmp,'in.paf.gz'),gzipSync(paf));
    for(const input of ['in.paf','in.paf.gz'])for(const flags of [[],['--keep-cigar']]){
      const a=join(tmp,`a-${input}${flags.length}.syn`);
      execFileSync('node',[join(dir,manifest.bin['synteny-canvas']),'prep',join(tmp,input),'-o',a,...flags],{cwd:tmp});
      assert.ok(existsSync(a),`prep wrote no file for ${input} ${flags.join(' ')}`);
    }
    const old=spawnSync('node',[resolve('bin/msa-canvas.mjs'),'synteny','prep',join(tmp,'in.paf'),'-o',join(tmp,'old.syn')],{cwd:tmp,encoding:'utf8'});
    assert.equal(old.status,1);assert.ok(old.stderr.includes('npx synteny-canvas prep'),'msa-canvas synteny prep names the new command');assert.ok(!existsSync(join(tmp,'old.syn')));
    execFileSync('node',[join(dir,manifest.bin['synteny-canvas']),'--help'],{cwd:tmp,stdio:'pipe'});
    console.log(`${scope}: synteny-canvas prep writes .syn files and msa-canvas synteny prep exits 1 with the new command`);
  }
  if(name==='genome-browser'){
    const help=execFileSync('node',[join(dir,manifest.bin['genome-browser']),'--help'],{cwd:tmp,encoding:'utf8',stdio:['ignore','pipe','pipe']});
    for(const ex of ['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser check https://data.example.org/genes.gff3.gz','genome-browser import config.json -o browser.json'])assert.ok(help.includes(ex),`genome-browser --help lacks ${ex}`);
    console.log(`${scope}: genome-browser --help prints the 3 examples`);
    // import from the packed archive: one config in, the ordered JSON out, the skipped part on stderr.
    {const {writeFileSync}=await import('node:fs'),cfg=join(tmp,'jb.json');
      writeFileSync(cfg,JSON.stringify({assemblies:[{name:'hg38',sequence:{adapter:{type:'TwoBitAdapter',twoBitLocation:{uri:'https://x.test/g.2bit'}}}}],plugins:[{name:'P'}],tracks:[{trackId:'g',name:'Genes',assemblyNames:['hg38'],adapter:{type:'Gff3TabixAdapter',uri:'https://x.test/g.gff3.gz'}}]}));
      const r=spawnSync('node',[join(dir,manifest.bin['genome-browser']),'import',cfg],{cwd:tmp,encoding:'utf8'});
      assert.equal(r.status,0,`import exited ${r.status}: ${r.stderr}`);const j=JSON.parse(r.stdout);
      assert.equal(j.assembly.sequence,'https://x.test/g.2bit');assert.equal(j.tracks[0].format,'gff3');assert.deepEqual(Object.keys(j),['assembly','tracks']);assert.ok(r.stderr.includes('skipped plugins: '),'import named no skipped part');
      console.log(`${scope}: genome-browser import converts a JBrowse 2 config from the packed archive`);}
    // prep from the packed archive and from a fresh esbuild bundle of src/browser-cli/main.ts write the same bytes.
    const srcCli=join(tmp,'src-cli.mjs');
    await esbuild({stdin:{contents:`import {run} from ${JSON.stringify(resolve('src/browser-cli/main.ts'))};run(process.argv.slice(2),{out:s=>process.stdout.write(s),err:s=>process.stderr.write(s),cwd:process.cwd()}).then(c=>{process.exitCode=c;});`,resolveDir:resolve('.'),loader:'ts'},outfile:srcCli,bundle:true,format:'esm',platform:'node',target:'node22',logLevel:'error'});
    const {copyFileSync,readdirSync,readFileSync:read}=await import('node:fs'),ins=['unsorted.gff3','multi.gff3.gz','unsorted.vcf'];
    for(const f of ins)copyFileSync(resolve('tests/fixtures/browser/r2a',f),join(tmp,f));
    for(const [o,bin] of [['a',join(dir,manifest.bin['genome-browser'])],['b',srcCli]])execFileSync('node',[bin,'prep','-o',o,...ins],{cwd:tmp,stdio:['ignore','pipe','pipe']});
    const files=readdirSync(join(tmp,'a')).sort();
    assert.deepEqual(files,readdirSync(join(tmp,'b')).sort(),'prep wrote different file lists');
    for(const f of ['unsorted.gff3.gz','unsorted.gff3.gz.tbi','multi.gff3.gz','multi.gff3.gz.tbi','unsorted.vcf.gz','unsorted.vcf.gz.tbi','names.tsv.bgz','names.tsv.bgz.idx','browser.json']){assert.ok(files.includes(f),`prep wrote no ${f}`);assert.ok(read(join(tmp,'a',f)).equals(read(join(tmp,'b',f))),`prep output differs for ${f}`);}
    console.log(`${scope}: prep writes the same ${files.length} files from the packed archive and a source build`);
  }
  console.log(`${scope} packed consumer checks passed. Inspection directory: ${tmp}`);
}
