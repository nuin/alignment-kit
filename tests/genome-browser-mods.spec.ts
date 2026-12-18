import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Locator,type Page} from '@playwright/test';
import type {GenomeBrowser} from '../src/browser/browser';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string}}}
const URL_='/examples/browser/',TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa'];
// legacy mode runs axe in the page itself: the default opens a second blank page, which hangs in the WebKit build seen here (2359)
const audit=async(page:Page)=>{
  const r=await new AxeBuilder({page}).withTags(TAGS).setLegacyMode(true).analyze();
  expect(r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
};
/** Every track has loaded its first view and the frame queue is empty. */
const settle=async(page:Page,n=6)=>{
  await page.waitForFunction(k=>{const t=[...document.querySelectorAll('.ak-track [data-sub]')];return !!window.browserDemo?.browser&&t.length>=k&&!document.querySelector('[role=progressbar]')&&t.every(s=>!!s.textContent&&!/oading/.test(s.textContent));},n,{timeout:20000,polling:100});
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
};
/** Opens the demo. `w` sets the width of the element that holds the browser, so a container step is tested at its own width whatever the window. */
const open=async(page:Page,o:{w?:number;h?:number;win?:number;path?:string}={})=>{
  await page.setViewportSize({width:o.win??Math.max(o.w??1280,400)+(o.w&&o.w>=560?80:0),height:o.h??800});
  await page.goto(o.path??URL_);await settle(page);
  if(o.w&&o.w>=560)await page.evaluate(w=>{document.getElementById('browser')!.style.width=w+'px';},o.w);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
};
const box=async(l:Locator)=>(await l.boundingBox())!;
const track=(page:Page,name:string)=>page.getByRole('group',{name:`${name} track`,exact:true});
const dialog=(page:Page,name:string)=>page.getByRole('dialog',{name,exact:true});
const frames=(page:Page,n=3)=>page.evaluate(k=>new Promise<void>(r=>{const f=()=>--k<=0?r():requestAnimationFrame(f);requestAnimationFrame(f);}),n);
const ruler=(page:Page)=>page.locator('.ak-ruler:has(.ak-tag)');

test.skip(!!process.env.AK_STATIC_PREVIEW,'the fixture path needs the dev server');
test('base modifications: menu, cutoff, code, legend, readout, read detail and axe',async({page})=>{
  await open(page);
  await page.evaluate(async()=>{const b=window.browserDemo.browser!;await b.addTrack({url:'/tests/fixtures/browser/mods/mods.bam',name:'Mods'});b.setLocus('chr1:19,926-20,125');});
  await settle(page,7);
  await page.getByRole('button',{name:'Mods track menu'}).click();
  const m=dialog(page,'Mods track menu');await expect(m).toBeVisible();
  await m.getByRole('radio',{name:'Base modifications'}).click();await settle(page,7);
  const lg=page.locator('.ak-legend');
  for(const t of ['5mC','5hmC','6mA','other modification','under the cutoff','Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.'])await expect(lg).toContainText(t);
  const f=m.getByRole('textbox',{name:'Cutoff, 0.1 to 0.9'});
  await m.getByRole('button',{name:'Raise cutoff'}).click();await expect(f).toHaveValue('0.6');
  await m.getByRole('button',{name:'Lower cutoff'}).click();await m.getByRole('button',{name:'Lower cutoff'}).click();await expect(f).toHaveValue('0.4');
  await expect(lg).toContainText('Cutoff 0.4');
  await m.getByRole('radio',{name:'5mC'}).click();
  await expect(lg).toContainText('5mC');await expect(lg).toContainText('under the cutoff');await expect(lg).not.toContainText('5hmC');
  await audit(page);
  await page.keyboard.press('Escape');await expect(m).toBeHidden();
  await page.setViewportSize({width:1280,height:1400});await frames(page);
  const r=await box(ruler(page)),b=await box(track(page,'Mods').locator('.ak-body'));
  await page.mouse.move(r.x+r.width*100.5/200,b.y+51);
  await expect(page.locator('.ak-tip')).toHaveText(/5mC: 1 of 3 called bases at or above 0\.4$/);
  await track(page,'Mods').focus();await page.keyboard.press(']');await page.keyboard.press('Enter');
  const d=page.getByRole('complementary',{name:'Detail'});await expect(d).toBeVisible();
  await expect(d).toContainText('Base modifications, from MM and ML');await expect(d).toContainText('C+m? 3');
});
