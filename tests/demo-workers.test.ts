// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {build} from 'vite';
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import config from '../vite.config';

// Each worker shim is only `import '../<name>-worker.js'`. The root package.json `sideEffects` list made the demo build drop that import, so every built worker was the 30-byte `(function(){"use strict"})();` and createBrowser never resolved.
describe('demo build workers',()=>{
  it('bundles the browser, genome and synteny workers in full',async()=>{
    const out=mkdtempSync(join(tmpdir(),'ak-demo-workers-'));
    try{
      const input={browser:resolve('src/browser/worker-client.ts'),genome:resolve('src/genome/worker-client.ts'),synteny:resolve('src/synteny/worker-client.ts')};
      await build({...config,configFile:false,logLevel:'silent',publicDir:false,build:{outDir:out,emptyOutDir:true,rollupOptions:{input,preserveEntrySignatures:'exports-only'}}});
      const assets=join(out,'assets'),workers=readdirSync(assets).filter(f=>/^(browser|genome|synteny)-worker-.*\.js$/.test(f));
      expect(workers.map(f=>f.split('-worker-')[0]).sort()).toEqual(['browser','genome','synteny']);
      for(const f of workers){const s=readFileSync(join(assets,f),'utf8');expect(s.length,f).toBeGreaterThan(10000);expect(s,f).toContain('postMessage');}
      const entry=workers.find(f=>f.startsWith('browser-worker-'))!;
      // In WebKit a lazy module importing the worker entry can run its setup
      // again and replace the TrackHost after a successful open.
      for(const f of readdirSync(assets).filter(f=>f.endsWith('.js')&&f!==entry)){
        const s=readFileSync(join(assets,f),'utf8');
        expect(s.includes('from"./'+entry+'"'),f).toBe(false);
      }
    }finally{rmSync(out,{recursive:true,force:true});}
  },60000);
});
