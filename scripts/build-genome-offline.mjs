// Put the same launcher and standalone reader in one movable file. The browser
// tests use the already built distribution. The npm command builds it first.
import {build} from 'esbuild';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {buildPackage} from './build-packages.mjs';
import {browserSamples} from './browser-samples.mjs';

if(process.argv.includes('--build'))await buildPackage('genome-browser');
const dist='packages/genome-browser/dist/';
const read=path=>readFileSync(path,'utf8');
const css=read(dist+'style.css').replaceAll(/url\('\.\/(fonts\/[\w-]+\.woff2)'\)/g,(_,name)=>
  'url(data:font/woff2;base64,'+readFileSync(dist+name).toString('base64')+')');
const samples=Object.fromEntries(browserSamples.map(([name,path])=>[name,readFileSync(path,'base64')]));
const launcher=await build({entryPoints:['examples/browser/offline.ts'],bundle:true,minify:true,write:false,format:'iife',target:'es2022',define:{__AK_BROWSER_SAMPLES__:JSON.stringify(samples)}});
const script=read(dist+'genome-browser.global.js')+'\n;'+launcher.outputFiles[0].text;
const html=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Genome browser · Alignment Kit</title>
<!--
${read('LICENSE')}
${read(dist+'fonts/IBMPlex-LICENSE.txt')}
-->
<style>${css}\n${read('examples/style.css')}\n${read('examples/browser/page.css')}</style>
</head><body><main>
<div class="head"><h1>Genome browser</h1><button id="open-data" class="primary">Open data</button><button id="examples">Examples</button>
<output id="status" aria-live="polite"></output></div>
<section id="welcome"><h2>Explore a genome</h2>
<p>Use Open data to choose local files, import a JBrowse 2 configuration or restore a session. Local files stay on this device. Remote data links require a connection.</p></section>
<div id="browser"></div></main>
<script>${script.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
mkdirSync('offline',{recursive:true});
writeFileSync('offline/genome-browser.html',html);
if(process.argv.includes('--html')){
  // Each example travels independently and retains the full file picker.
  const start=read('examples/browser/start.html');
  const studies=await build({entryPoints:['examples/browser/studies.ts'],bundle:true,format:'esm',write:false,platform:'node'});
  const module=await import('data:text/javascript;base64,'+Buffer.from(studies.outputFiles[0].contents).toString('base64'));
  for(const {id,title} of module.studies){
    if(!start.includes(`href="${id}.html"`))throw Error('Missing link to example '+id);
    const page=html.replace('<body>',`<body data-example="${id}">`).replace('<title>Genome browser',`<title>${title}`);
    writeFileSync(`offline/${id}.html`,page);
  }
  writeFileSync('offline/index.html',start.replace(/src="(browser-[a-z]+\.png)"/g,(_,name)=>
    'src="data:image/png;base64,'+readFileSync('docs/screenshots/'+name).toString('base64')+'"'));
}
if(process.argv.includes('--demo')){
  mkdirSync('demo-dist/offline',{recursive:true});
  writeFileSync('demo-dist/offline/genome-browser.html',html);
}
console.log('Open offline/genome-browser.html in a browser.');
