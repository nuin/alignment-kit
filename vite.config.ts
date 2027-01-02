import catalog from './demo/public/alignments.json';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';
// The genome and synteny examples import by package name, as a consumer does; these aliases send each name to the source, with no build step.
const sources=[['@nuin/genome-browser','src/genome-browser.ts'],['@nuin/genome-canvas','src/genome.ts'],['@nuin/synteny-canvas/msa','src/synteny-msa.ts'],['@nuin/synteny-canvas','src/synteny.ts'],['@nuin/msa-canvas','src/index.ts']];
const alias=[...sources.map(([name,file])=>({find:new RegExp(`^${name}$`),replacement:resolve(file)})),...['genome','synteny'].map(view=>({find:new RegExp(`^@nuin/${view}-canvas/style\\.css$`),replacement:resolve('src/style.css')}))];
/** Each worker shim (`src/browser/browser-worker.js` and the like) is only `import '../<name>-worker.js'`. The root package.json `sideEffects` list makes the build drop that import, which left every built worker empty; this marks the 3 worker files as having side effects in the worker build. */
const workerEffects={name:'worker-side-effects',transform(code:string,id:string){return /[\\/]src[\\/](browser|genome|synteny)-worker\.js$/.test(id)?{code,moduleSideEffects:true}:null;}};
export default defineConfig({
  define:{__AK_DATASETS__:JSON.stringify(catalog)},
  plugins:[svelte()], publicDir:'demo/public', resolve:{alias},
  worker:{format:'es',plugins:()=>[workerEffects],rollupOptions:{output:{
    // Keep the lazy CRAM and Hi-C readers from importing the worker entry.
    // WebKit can execute that entry again and discard its open tracks.
    manualChunks(id){if(/\/src\/(formats\/(limits|tags|read-batch)|genome\/bgzf)\.ts$/.test(id))return 'reader-utils';}
  }}},
  server:{host:'127.0.0.1',port:Number(process.env.AK_PORT||4173),strictPort:true},
  build:{outDir:'demo-dist',rollupOptions:{input:{main:resolve('index.html'),react:resolve('examples/react/index.html'),svelte:resolve('examples/svelte/index.html'),genome:resolve('examples/genome/index.html'),synteny:resolve('examples/synteny/index.html'),browser:resolve('examples/browser/index.html')}}}
});
