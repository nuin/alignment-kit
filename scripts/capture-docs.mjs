import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

/** Capture the actual browser-rendered viewer with bundled, provenance-tracked datasets. */
export async function captureDocumentation(page,baseURL='http://127.0.0.1:4173') {
  const directory=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));
  await mkdir(directory,{recursive:true});
  await page.setViewportSize({width:1540,height:1100});
  await page.goto(baseURL);
  await page.waitForFunction(()=>window.alignmentDemo?.viewer.getStatistics()?.total===838);
  await page.evaluate(async()=>{await document.fonts.ready;const v=window.alignmentDemo.viewer;v.setOptions({height:700});v.setSelection({start:118,end:118,rowId:v.getAlignment().rows[1].id});});
  const capture=async name=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.locator('.ak-viewer').screenshot({path:resolve(directory,name),animations:'disabled',scale:'css'});
  };
  await capture('protein-explorer.png');
  await page.getByRole('button',{name:'Transfer RNA',exact:true}).click();
  await page.waitForFunction(()=>window.alignmentDemo.viewer.getAlignment()?.alphabet==='rna'&&window.alignmentDemo.viewer.getStatistics()?.total===954);
  await page.evaluate(()=>{const v=window.alignmentDemo.viewer;v.setOptions({colorScheme:'nucleotide-blue-orange',showLogo:true,cellWidth:18});v.setSelection({start:1,end:1});v.setSelection(null);});
  await page.locator('[data-tab=legend]').click();
  await capture('rna-colors.png');
  await page.evaluate(()=>window.alignmentDemo.viewer.setOptions({height:470,colorScheme:'soft-nucleotide',visibility:{toolbar:false,tools:false,overview:false,inspector:false,status:false,modalFrequency:false,gapFraction:false,logo:false,rowSelection:false,rowPinning:false}}));
  await capture('minimal-embed.png');
  await captureGenome(page,baseURL);
  await captureExamples(page,baseURL);
  return directory;
}
export async function captureExamples(page,baseURL='http://127.0.0.1:4173') {
  const directory=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));
  await mkdir(directory,{recursive:true});
  await page.setViewportSize({width:1200,height:850});
  await page.emulateMedia({colorScheme:'light'});
  for(const id of ['reads','links','calls','contacts']){
    await page.goto(new URL('/examples/browser/?example='+id,baseURL).href);
    await page.waitForFunction(()=>window.browserDemo?.browser?.tracks.every(t=>!t.loading&&!t.opening&&t.cells.every(c=>c.last)));
    await page.evaluate(()=>document.fonts.ready);
    const left=await page.locator('.ak-browser').evaluate(el=>el.getBoundingClientRect().left);
    if(left!==8)throw Error('Expected an 8 px browser margin, got '+left);
    await page.locator('main').screenshot({path:resolve(directory,'browser-'+id+'.png'),animations:'disabled',scale:'css'});
  }
}
/** Capture the genome view demo (synthetic data) with one cell open in the detail panel. */
export async function captureGenome(page,baseURL='http://127.0.0.1:4173') {
  const directory=fileURLToPath(new URL('../docs/screenshots/',import.meta.url));
  await mkdir(directory,{recursive:true});
  await page.setViewportSize({width:1280,height:900});
  await page.emulateMedia({colorScheme:'light'});
  await page.goto(new URL('/examples/genome/',baseURL).href);
  await page.waitForFunction(()=>window.genomeDemo?.viewer.getCohort()?.samples.length===300&&window.genomeDemo.viewer.getState().genes?.length===8);
  await page.evaluate(async()=>{await document.fonts.ready;});
  const box=await page.locator('.ak-genome-scroll').boundingBox();
  await page.mouse.click(box.x+60,box.y+40);
  await page.waitForSelector('.ak-genome-detail dl');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.locator('.ak-genome').screenshot({path:resolve(directory,'genome-matrix.png'),animations:'disabled',scale:'css'});
  return directory;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const {chromium}=await import('@playwright/test');
  const browser=await chromium.launch();
  try{console.log(await captureDocumentation(await browser.newPage()));}finally{await browser.close();}
}
