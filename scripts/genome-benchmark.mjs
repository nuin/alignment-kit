import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';
// Cohort matrix benchmark: load time and scroll frame intervals in headless Chromium. Input is a generated wide TSV Blob; generation is excluded from the load timer.
const fixtures=[[2000,5000,'scroll'],[200,200000,'load']],repetitions=3,outDir='.preview/genome-benchmark',output='docs/genome-benchmark-results.json';
await build({configFile:false,publicDir:false,logLevel:'warn',build:{outDir,rollupOptions:{input:'scripts/genome-benchmark.html'}}});
const server=await preview({configFile:false,build:{outDir},preview:{host:'127.0.0.1',port:4182,strictPort:true}});
const report={date:new Date().toISOString(),environment:{platform:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,ramGiB:os.totalmem()/2**30,node:process.version},method:{viewport:{width:1440,height:1000},repetitions,scrollMs:10000,load:'viewer.load of one wide TSV Blob (parse in the module worker, statistics, first two animation frames). Generation of the Blob is excluded.',frames:'requestAnimationFrame intervals during scripted two-axis scrolling in headless Chromium; not a compositor or GPU presentation measurement.'},results:[]};
const browser=await chromium.launch();
try {
  report.environment.browser=browser.version();
  for(const [ns,ni,kind] of fixtures) {
    const page=await browser.newPage({viewport:report.method.viewport}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:4182/scripts/genome-benchmark.html');
    await page.waitForFunction(()=>!!window.genomeBench);
    const bytes=await page.evaluate(([a,b])=>window.genomeBench.prepare(a,b),[ns,ni]),runs=[];
    for(let run=0;run<=repetitions;run++) {
      await page.evaluate(()=>window.genomeBench.dispose());
      const loadMs=await page.evaluate(()=>window.genomeBench.load()),pan=kind==='scroll'?await page.evaluate(ms=>window.genomeBench.pan(ms),report.method.scrollMs):undefined;
      if(errors.length)throw new Error(errors.join('\n'));
      console.log(`${ns} x ${ni}: ${run?'run '+run:'warm-up'} load ${loadMs.toFixed(0)} ms${pan?`; p95 ${pan.p95FrameMs.toFixed(1)} ms over ${pan.frames} frames`:''}`);
      if(run)runs.push({loadMs,...pan});
    }
    report.results.push({samples:ns,columns:ni,cells:ns*ni,inputMiB:bytes/2**20,runs});
    await page.close();
  }
  await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(`Report: ${output}`);
} finally {await browser.close();await new Promise((resolve,reject)=>server.httpServer.close(e=>e?reject(e):resolve()));}
