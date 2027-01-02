import {hicFile} from './hic-fixture';
import {expect,test} from '@playwright/test';
const dir='tests/fixtures/browser/';
test('open local tracks in stages and restore a local session',async({page})=>{
  await page.setViewportSize({width:390,height:800});
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const setup=page.getByRole('dialog',{name:'Open a genome'});
  const input=setup.locator('input[multiple]'),go=setup.getByRole('button',{name:'Open view'});
  await input.setInputFiles([dir+'ref.2bit',dir+'reads.bam']);
  await expect(go).toBeDisabled();
  await expect(setup).toContainText('reads.bam.bai');
  await input.setInputFiles(dir+'reads.bam.bai');
  await expect(go).toBeEnabled();
  const traffic:string[]=[];
  page.on('request',r=>{const url=new URL(r.url());
    if(url.protocol==='blob:')return; if(url.origin!==new URL(page.url()).origin||(['fetch','xhr'].includes(r.resourceType())&&!/^\/(src|node_modules|@vite|browser)\//.test(url.pathname)))traffic.push(r.url());});
  await go.click();
  await expect(setup).toBeHidden();
  await expect(page.locator('#browser')).toContainText('reads.bam');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const session=await page.evaluate(()=>window.browserDemo.browser!.exportSession());
  await page.getByRole('button',{name:'Open data'}).click();
  await setup.getByRole('button',{name:'Session'}).click();
  await setup.locator('input[accept=".json"]').setInputFiles({name:'local.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(session))});
  await go.click();
  await expect(setup).toBeHidden();
  expect(await page.evaluate(()=>window.browserDemo.browser!.exportSession().tracks)).toMatchObject([{local:'reads.bam'}]);
  expect(traffic).toEqual([]);
});
test('preview JBrowse paths and omissions before fetching',async({page})=>{
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const d=page.getByRole('dialog',{name:'Open a genome'});
  await d.getByRole('button',{name:'JBrowse 2'}).click();
  const config={assemblies:[{name:'Demo',sequence:{adapter:{type:'TwoBitAdapter',twoBitLocation:{uri:'ref.2bit'}}}}],plugins:[{}],tracks:[{name:'Reads',trackId:'A',type:'AlignmentsTrack',adapter:{type:'BamAdapter',bamLocation:{uri:'reads.bam'},index:{location:{uri:'reads.bam.bai'}}}}]};
  const requests:string[]=[];
  page.on('request',r=>{if(r.url().includes('/new-base/'))requests.push(r.url());});
  await d.locator('input[accept=".json"]').setInputFiles({name:'config.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(config))});
  await expect(d.getByRole('button',{name:'Open view'})).toBeDisabled();
  await d.getByLabel('Base folder URL').fill('https://example.org/new-base/');
  await expect(d).toContainText('example.org/new-base/reads.bam.bai');
  await expect(d).toContainText('plugins');
  await expect(d.getByRole('button',{name:'Open view'})).toBeEnabled();
  expect(requests).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Open data'})).toBeFocused();
});

test('open a CRAM, change regions, remove its reference and recover with the same file',async({page})=>{
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const d=page.getByRole('dialog',{name:'Open a genome'});
  await d.locator('input[multiple]').setInputFiles(['ref.2bit','cram/reads3.1.cram','cram/reads3.1.cram.crai'].map(f=>dir+f));
  await expect(d).toContainText('3 files selected');
  await d.getByRole('button',{name:'Open view'}).click();
  await expect(d).toBeHidden();
  await page.evaluate(()=>window.browserDemo.browser!.setLocus('chr1:1-500 chr2:3,751-3,810'));
  const reads=page.getByRole('group',{name:'reads3.1.cram track',exact:true});
  await expect(reads.locator('[data-sub]')).toHaveText(/CRAM, depth [1-9]/);
  await page.evaluate(()=>{
    const b=window.browserDemo.browser!,s=b.exportSession().assembly!.sequence as {id:string};
    b.removeTrack(s.id);
  });
  await expect(reads).toContainText('Choose a reference');
  await page.evaluate(()=>{const f=document.createElement('input');f.type='file';f.id='replace';document.body.append(f);});
  await page.locator('#replace').setInputFiles(dir+'ref.2bit');
  await page.evaluate(async()=>{await window.browserDemo.browser!.addTrack({file:document.querySelector<HTMLInputElement>('#replace')!.files![0]});});
  await expect(reads.locator('[data-sub]')).toHaveText(/CRAM, depth [1-9]/);
  expect(await page.evaluate(()=>window.browserDemo.browser!.getLoci().length)).toBe(2);
});

test('one local Hi-C file supplies the assembly and renders both axes',async({page})=>{
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const d=page.getByRole('dialog',{name:'Open a genome'});
  await d.locator('input[multiple]').setInputFiles({name:'observed.hic',mimeType:'application/octet-stream',buffer:Buffer.from(hicFile(8))});
  await d.getByRole('button',{name:'Open view'}).click();
  await expect(d).toBeHidden();
  await page.evaluate(()=>window.browserDemo.browser!.setLocus('chr1:1-5000'));
  const track=page.getByRole('group',{name:'observed.hic track',exact:true});
  await expect(track.locator('[data-sub]')).toContainText('1,000 bp bins, max 11');
  const cell=track.locator('canvas');
  await expect.poll(()=>cell.evaluate((cv:HTMLCanvasElement)=>{
    const pix=cv.getContext('2d')!;
    const alpha=(x:number,y:number)=>pix.getImageData(Math.floor(cv.width*x),Math.floor(cv.height*y),1,1).data[3];
    return [alpha(0.5,0.7)>0,alpha(0.7,0.5)>0,alpha(0.1,0.1)===0];
  })).toEqual([true,true,true]);
  const session=await page.evaluate(()=>window.browserDemo.browser!.exportSession());
  expect(JSON.stringify(session)).toContain('observed.hic');
});

test('open a BED with bundled chromosomes and remove individual selections',async({page})=>{
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const d=page.getByRole('dialog'),go=d.getByText('Open view');
  await d.locator('input[multiple]').setInputFiles([dir+'bed3.bed',dir+'reads.bam']);
  await expect(d).toContainText('reads.bam.bai');
  await d.getByRole('button',{name:'Remove reads.bam'}).click();
  await expect(d).toContainText('Lengths needed');
  await d.getByLabel('Genome',{exact:true}).selectOption('hg38');
  await expect(go).toBeEnabled();
  await d.getByText('URLs',{exact:true}).click();await d.getByText('Files',{exact:true}).click();
  await expect(d).toContainText('chr1:1-701');
  const start=d.getByLabel(/Start at/);
  await start.fill('unknown:1-300');await go.click();
  await expect(d).toContainText('Cannot place starting region');
  await expect(page.locator('[aria-label="Sample A track"]')).toBeAttached();
  await start.fill('');await go.click();await expect(d).toBeHidden();
  expect(await page.evaluate(()=>window.browserDemo.browser!.getLocus())).toEqual({contig:'chr1',start:1,end:701});
  const a=await page.evaluate(()=>window.browserDemo.browser!.exportSession().assembly);
  expect(a?.name).toBe('hg38');expect(a?.contigs?.[0]).toEqual({name:'chr1',length:248956422});
  expect(a?.sequence).toBeUndefined();
});

test('a local VCF header or chromosome sizes supply lengths without a separate reference',async({page})=>{
  await page.goto('/examples/browser/');
  for(const paths of [['variants.vcf'],['chrom.sizes','bed3.bed']]){
    await page.getByRole('button',{name:'Open data'}).click();
    const d=page.getByRole('dialog');
    await d.locator('input[multiple]').setInputFiles(paths.map(f=>dir+f));
    await d.getByText('Open view').click();await expect(d).toBeHidden();
    const a=await page.evaluate(()=>window.browserDemo.browser!.exportSession().assembly);
    expect(a?.contigs?.[0].length).toBe(40000);
  }
});

test('a JBrowse URL previews only the config, resolves sibling files and clears stale previews',async({page})=>{
  const seen:string[]=[];
  await page.route('https://example.org/import/**',async r=>{
    seen.push(r.request().url());
    await r.fulfill({headers:{'access-control-allow-origin':'*'},json:{assemblies:[{name:'Test',sequence:{adapter:{type:'TwoBitAdapter',twoBitLocation:{uri:'ref.2bit'}}}}],tracks:[],plugins:[{url:'untrusted.js'}]}});
  });
  await page.goto('/examples/browser/');
  await page.getByRole('button',{name:'Open data'}).click();
  const d=page.getByRole('dialog');
  await d.getByText('JBrowse 2',{exact:true}).click();
  const url=d.getByLabel('JBrowse 2 config URL'),go=d.getByText('Open view');
  await url.fill('https://example.org/import/config.json?download=1');
  await d.getByText('Preview',{exact:true}).click();
  await expect(d).toContainText('https://example.org/import/ref.2bit');
  await expect(d).toContainText('Skipped plugins');await expect(go).toBeEnabled();
  expect(seen).toEqual(['https://example.org/import/config.json?download=1']);
  await url.fill('https://example.org/import/other.json');await expect(go).toBeDisabled();
  await expect(d.locator('.review')).toBeEmpty();
});
