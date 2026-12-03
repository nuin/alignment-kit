import { chromium } from '@playwright/test';
import { build as vbuild } from 'vite';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { build as ebuild } from 'esbuild';
import { writeFile, mkdir, stat, copyFile } from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import os from 'node:os';
// Synteny benchmark: 500,000 synthetic records on one 500 Mb contig pair. Node parse time, .syn build and size, then headless Chromium: PAF load, .syn first view, update time at 20,000 visible ribbons, sampled JS heap.
const PORT=+(process.env.AK_PORT||4184),N=500000,SPAN=1000,CONTIG=N*SPAN,VIEW=20000*SPAN,repetitions=3,outDir='.preview/synteny-benchmark',output='docs/synteny-benchmark-results.json',tmp=mkdtempSync(join(tmpdir(),'synbench-'));
const rng=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
const med=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
// records of 900 bp every 1,000 bp, 30% on the reverse strand, identity 90 to 100%
const r=rng(7),lines=[];for(let i=0;i<N;i++){const s=i*SPAN,l=900,mm=Math.round(l*0.1*r()),rev=r()<0.3;lines.push(['Q',CONTIG,s,s+l,rev?'-':'+','T',CONTIG,s,s+l,l-mm,l,60,'tp:A:P',`NM:i:${mm}`,`cg:Z:${l}M`].join('\t'));}
const paf=lines.join('\n')+'\n';lines.length=0;
await ebuild({stdin:{contents:`export {openSynteny,newSession} from './src/synteny/load';export {prep} from './src/synteny/prep';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:join(tmp,'lib.mjs'),logLevel:'error'});
const {openSynteny,newSession,prep}=await import(join(tmp,'lib.mjs'));
const node={heapBefore:process.memoryUsage().heapUsed};
const parse=[];for(let k=0;k<repetitions;k++){const t=performance.now(),res=await openSynteny({alignments:{text:paf},targetName:'T',queryName:'Q'},newSession());parse.push(performance.now()-t);if(res.records!==N)throw new Error(`parsed ${res.records}`);}
node.parseMs=parse;
{ // about 100 MiB of PAF with long CIGAR strings: 380 bp ops per line. BIG covers about 413,000 lines at 5,000 bp steps, since the parser drops records that end past their contig length.
  const BIG=3e9;
  const cg=Array.from({length:60},(_,i)=>i%2?`${1+i%3}I`:`${40+i}M`).join(''),rr=rng(11),big=[];let size=0,n=0;
  while(size<100*2**20){const s=n*5000,l=3000,mm=Math.round(l*0.05*rr()),line=['Q',BIG,s,s+l,'+','T',BIG,s,s+l,l-mm,l,60,'tp:A:P',`NM:i:${mm}`,`cg:Z:${cg}`].join('\t')+'\n';big.push(line);size+=line.length;n++;}
  const text=big.join(''),runs=[];big.length=0;
  for(let k=0;k<repetitions;k++){const t=performance.now(),res=await openSynteny({alignments:{text},targetName:'T',queryName:'Q'},newSession());runs.push(performance.now()-t);if(res.records!==n)throw new Error(`parsed ${res.records} of ${n}`);}
  node.parse100={records:n,mib:size/2**20,ms:runs};
}node.rssMiB=process.memoryUsage().rss/2**20;
await mkdir(outDir,{recursive:true});await writeFile(join(tmp,'bench.paf'),paf);
const t0=performance.now();await prep([join(tmp,'bench.paf'),'-o',join(tmp,'bench.syn'),'--name-target','T','--name-query','Q']);node.prepMs=performance.now()-t0;
node.pafMiB=(await stat(join(tmp,'bench.paf'))).size/2**20;node.synMiB=(await stat(join(tmp,'bench.syn'))).size/2**20;
await vbuild({configFile:false,publicDir:false,logLevel:'warn',build:{outDir,rollupOptions:{input:'scripts/synteny-benchmark.html'}}});
for(const f of ['bench.paf','bench.syn'])await copyFile(join(tmp,f),join(outDir,f));
// A plain static server with Range support and no content encoding. vite preview gzips the response, and after a Range request Chromium read a truncated body of the 48 MiB PAF.
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.paf':'text/plain','.syn':'application/octet-stream'};
const server={httpServer:createServer(async(req,res)=>{
  const path=new URL(req.url,'http://x').pathname,file=join(outDir,path==='/'?'index.html':path.slice(1));let size;
  try{size=(await stat(file)).size;}catch{res.writeHead(404).end();return;}
  const type=types[file.slice(file.lastIndexOf('.'))]??'application/octet-stream',m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');
  if(m){const a=+m[1],e=Math.min(size-1,m[2]?+m[2]:size-1);res.writeHead(206,{'content-type':type,'content-range':`bytes ${a}-${e}/${size}`,'content-length':e-a+1,'accept-ranges':'bytes'});createReadStream(file,{start:a,end:e}).pipe(res);}
  else{res.writeHead(200,{'content-type':type,'content-length':size,'accept-ranges':'bytes'});createReadStream(file).pipe(res);}
}).listen(PORT,'127.0.0.1')};
await new Promise(r=>server.httpServer.once('listening',r));
const report={date:new Date().toISOString(),environment:{platform:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,ramGiB:os.totalmem()/2**30,node:process.version},method:{records:N,contig:`${CONTIG/1e6} Mb`,visibleRibbons:VIEW/SPAN,viewport:{width:1440,height:900},repetitions,panMs:8000,parse:'openSynteny on the PAF text in Node, main thread, no worker; three runs. parse100 is the same on about 100 MiB of PAF with 60-operation CIGAR strings; the worker adds thread start and structured clone of the result.',load:'viewer.load of the file by URL in the module worker plus two animation frames.',detail:'full forces 20,000 ribbons in the 20 Mb view (detail: "full"), which the benchmark asserts from the readout; auto is the default, which draws level-of-detail bins once a window holds more than 2 entries per pixel of track width.',redraw:'4 s of setOptions({opacity}) alternating each frame, which redraws every visible ribbon; draw time is the duration of the viewer animation-frame callback, the frame interval is the gap between callbacks.',update:'goto() on a 20 Mb window plus the next animation frame, windows stepped by 7 Mb; not a compositor presentation measurement.',heap:'performance.memory.usedJSHeapSize after load and after panning, Chromium with precise memory info; sampled, not a peak tracker.'},node,results:[]};
const browser=await chromium.launch({args:['--enable-precise-memory-info']});
try {
  report.environment.browser=browser.version();
  for(const [kind,file,detail] of [['paf','bench.paf','full'],['syn','bench.syn','full'],['paf','bench.paf','auto'],['syn','bench.syn','auto']]) {
    const page=await browser.newPage({viewport:report.method.viewport}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`http://127.0.0.1:${PORT}/scripts/synteny-benchmark.html`);
    await page.waitForFunction(()=>!!window.synBench);
    const runs=[];
    for(let run=0;run<=repetitions;run++) {
      await page.evaluate(()=>window.synBench.dispose());
      const loadMs=await page.evaluate(a=>window.synBench.load(...a),[`/${file}`,detail]),heapLoad=await page.evaluate(()=>window.synBench.heapMiB());
      const shown=await page.evaluate(r=>window.synBench.show(r),`T:1-${VIEW}`),readout=await page.evaluate(()=>window.synBench.readout());if(detail==='full'&&shown!==VIEW/SPAN)throw new Error(`${kind}: redraw view shows ${shown} ribbons, expected ${VIEW/SPAN}`);if(detail==='auto'&&!/ records in [\d,]+ bins/.test(readout))throw new Error(`${kind}: default view reads "${readout}"`);
      const red=await page.evaluate(ms=>window.synBench.redraw(ms),4000),pan=await page.evaluate(a=>window.synBench.pan(...a),[report.method.panMs,VIEW,7e6,'T',CONTIG]),heapPan=await page.evaluate(()=>window.synBench.heapMiB());
      if(errors.length)throw new Error(errors.join('\n'));
      const warn=await page.evaluate(()=>document.querySelector('.ak-synteny-warn')?.textContent??'');if(/skipped|not loaded/.test(warn))throw new Error(`${kind}: ${warn}`);
      console.log(`${kind} ${detail}: ${run?'run '+run:'warm-up'} load ${loadMs.toFixed(0)} ms; draw p50 ${red.drawP50Ms.toFixed(1)} p95 ${red.drawP95Ms.toFixed(1)} ms, frame interval p95 ${red.intervalP95Ms.toFixed(1)} ms; update p50 ${pan.p50Ms.toFixed(1)} ms p95 ${pan.p95Ms.toFixed(1)} ms over ${pan.updates}; heap ${heapLoad.toFixed(0)}/${heapPan.toFixed(0)} MiB`);
      if(run)runs.push({loadMs,...pan,...red,readout:readout.split(' | ').slice(1).join(' | '),heapAfterLoadMiB:heapLoad,heapAfterPanMiB:heapPan});
    }
    report.results.push({format:kind,detail,runs});await page.close();
  }
  await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(`Parse 100 MiB (${node.parse100.records} records) ${node.parse100.ms.map(x=>x.toFixed(0))} ms; parse ${node.parseMs.map(x=>x.toFixed(0))} ms; prep ${node.prepMs.toFixed(0)} ms; .syn ${node.synMiB.toFixed(1)} MiB from ${node.pafMiB.toFixed(1)} MiB PAF\nReport: ${output}`);
} finally {rmSync(tmp,{recursive:true,force:true});await browser.close();await new Promise((resolve,reject)=>server.httpServer.close(e=>e?reject(e):resolve()));}
