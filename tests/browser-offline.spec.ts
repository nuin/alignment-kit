import {expect,test} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

test('standalone page opens local CRAM, Hi-C and BED without a server or network requests',async({page,context,browserName})=>{
  execFileSync(process.execPath,['scripts/build-genome-offline.mjs']);
  const url=pathToFileURL('offline/genome-browser.html').href;
  const traffic:string[]=[];
  page.on('request',r=>{if(r.url()!==url&&!/^(blob|data):/.test(r.url()))traffic.push(r.url());});
  // WebKit's offline emulation blocks even the initial file: navigation.
  await context.route(/^https?:/,route=>route.abort());
  await page.goto(url);
  const dialog=page.getByRole('dialog',{name:'Open a genome'});
  const files=dialog.getByRole('button',{name:'Files',exact:true});
  await expect(files).toHaveAttribute('aria-pressed','true');
  await expect(dialog.getByRole('heading')).toBeFocused();
  await expect(files).toHaveCSS('outline-style','none');
  await expect(dialog.getByRole('button',{name:'Clear'})).toBeHidden();
  // macOS WebKit uses Option+Tab to include buttons in keyboard navigation.
  await page.keyboard.press(browserName==='webkit'&&process.platform==='darwin'?'Alt+Tab':'Tab');
  await expect(files).toBeFocused();
  await expect(files).toHaveCSS('outline-offset','-3px');
  await expect(files).toHaveCSS('outline-style','solid');
  const open=async(files:string[])=>{
    await dialog.locator('input[multiple]').setInputFiles(files.map(f=>'tests/fixtures/browser/'+f));
    await dialog.getByRole('button',{name:'Open view'}).click();
    await expect(dialog).toBeHidden();
  };
  await open(['ref.2bit','cram/reads3.1.cram','cram/reads3.1.cram.crai']);
  await page.evaluate(()=>window.browserDemo.browser!.setLocus('chr1:1-500'));
  await expect(page.getByRole('group',{name:'reads3.1.cram track'}).locator('[data-sub]')).toHaveText(/CRAM, depth [1-9]/);
  await page.getByRole('button',{name:'Open data'}).click();
  await open(['hic/independent-v9.hic']);
  await page.evaluate(()=>window.browserDemo.browser!.setLocus('chrA:1-5000'));
  await expect(page.getByRole('group',{name:'independent-v9.hic track'}).locator('[data-sub]')).toContainText('1,000 bp bins, max');
  await page.getByRole('button',{name:'Open data'}).click();
  await dialog.getByRole('combobox',{name:'Genome'}).selectOption('hg38');
  await open(['bed3.bed']);
  expect(await page.evaluate(()=>window.browserDemo.browser!.getLocus())).toEqual({contig:'chr1',start:1,end:701});
  expect(traffic).toEqual([]);
});
