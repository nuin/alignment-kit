import {expect,test} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

test('both read formats keep their depth and the zoom control reflects the clamped window',async({page})=>{
  await page.setViewportSize({width:1200,height:850});
  await page.goto('/examples/browser/?example=reads');
  const sub=page.locator('[data-sub]');
  await expect(sub).toHaveText([/2bit/,'BAM, depth 26','CRAM, depth 26']);
  const close=page.getByRole('button',{name:'Inspect bases'});
  await close.click();
  await expect(close).toHaveAttribute('aria-pressed','true');
  const [view]=await page.evaluate(()=>window.browserDemo.browser!.getLoci());
  expect(view.end-view.start+1).toBeGreaterThan(24);
  await page.getByRole('button',{name:'Zoom out',exact:true}).click();
  await expect(close).toHaveAttribute('aria-pressed','false');
});

test('an example link opens the two breakpoints without loading the default reference',async({page})=>{
  const requests:string[]=[];
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/browser/'))requests.push(r.url());});
  await page.goto('/examples/browser/?example=links');
  await expect(page.getByRole('group',{name:'Breakends track'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getLoci().map(l=>l.contig))).toEqual(['chrA','chrB']);
  const joins=()=>page.evaluate(()=>(window.browserDemo.browser as unknown as {tracks:{name:string;cross?:{joins:number}}[]}).tracks.find(t=>t.name==='Breakends')?.cross?.joins);
  await expect.poll(joins).toBe(1);
  await page.getByRole('button',{name:'All four pairs'}).click();
  await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getLoci()[0].end)).toBe(8400);
  await expect.poll(joins).toBe(4);
  expect(requests).toEqual([]);
});

test('all comparison files travel with the portable page',async({page,context})=>{
  execFileSync(process.execPath,['scripts/build-genome-offline.mjs']);
  const requests:string[]=[];
  await context.route(/^https?:/,r=>{requests.push(r.request().url());return r.abort();});
  await page.setViewportSize({width:390,height:800});
  await page.goto(pathToFileURL('offline/genome-browser.html').href);
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Examples'}).click();
  await dialog.getByRole('button',{name:/BAM and CRAM/}).click();
  const status=(name:string)=>page.getByRole('group',{name:name+' track'}).locator('[data-sub]');
  await expect(status('BAM')).toHaveText(/depth [1-9]/);
  await expect(status('CRAM 3.1')).toHaveText(/depth [1-9]/);
  await page.getByRole('button',{name:'Inspect bases'}).click();
  await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getLoci()[0].start)).toBe(4801);
  for(const [title,track,pattern] of [['Linked breakpoints','Breakends',/VCF/],['Genotype calls','Genotypes',/84 records/],['Hi-C contacts','Contacts',/1,000 bp bins, max 180/]] as const){
    await page.getByRole('button',{name:'Examples',exact:true}).click();
    await dialog.getByRole('button',{name:new RegExp(title)}).click();
    await expect(status(track)).toHaveText(pattern);
    await expect(page.locator('.ak-browser')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await page.getByRole('button',{name:'2 Mb window'}).click();
  await expect(status('Contacts')).toHaveText(/10,000 bp bins/);
  await page.getByRole('button',{name:'Open data'}).click();
  await dialog.locator('input[multiple]').setInputFiles('tests/fixtures/browser/ref.2bit');
  await dialog.getByRole('button',{name:'Open view'}).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.study')).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('the HTML collection opens each live example and its illustrated guide without a server',async({page,context})=>{
  execFileSync(process.execPath,['scripts/build-genome-offline.mjs','--html']);
  execFileSync(process.execPath,['scripts/build-guide.mjs','--offline']);
  const start=pathToFileURL('offline/index.html').href,requests:string[]=[];
  await context.route(/^https?:/,r=>{requests.push(r.request().url());return r.abort();});
  await page.setViewportSize({width:375,height:810});
  for(const [name,track,pattern] of [
    ['Linked breakpoints','Breakends',/VCF/],['BAM and CRAM','CRAM 3.1',/depth 26/],
    ['Genotype calls','Genotypes',/84 records/],['Hi-C contacts','Contacts',/max 180/]
  ] as const){
    await page.goto(start);
    await expect(page.locator('.examples img')).toHaveCount(4);
    await expect(page.getByRole('heading',{name:'Explore a genome'})).toBeVisible();
    await page.getByRole('link',{name:new RegExp(name)}).click();
    await expect(page.getByRole('group',{name:track+' track'}).locator('[data-sub]')).toHaveText(pattern);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.goto(start);
  await page.getByRole('link',{name:'Moving from IGV Desktop'}).click();
  await expect(page.locator('#moving-from-igv-desktop')).toBeInViewport();
  expect(await page.evaluate(()=>[...document.images].every(i=>i.naturalWidth>0))).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('link',{name:'Open BAM and CRAM locally'}).click();
  await page.getByRole('button',{name:'Inspect bases'}).click();
  await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getLoci()[0].start)).toBe(4801);
  expect(requests).toEqual([]);
});
