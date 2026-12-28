import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Page} from '@playwright/test';
import type {GenomeBrowser} from '../src/browser/browser';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string}}}
const URL_='/examples/browser/',TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa'],NAME='Synthetic cohort';
// legacy mode runs axe in the page itself: the default opens a second blank page, which hangs in the WebKit build seen here (2359)
const audit=async(page:Page)=>{
  const r=await new AxeBuilder({page}).withTags(TAGS).setLegacyMode(true).analyze();
  expect(r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
};
/** Every track has loaded its first view and the frame queue is empty. */
const settle=async(page:Page,n=7)=>{
  await page.waitForFunction(k=>{const t=[...document.querySelectorAll('.ak-track [data-sub]')];return !!window.browserDemo?.browser&&t.length>=k&&!document.querySelector('[role=progressbar]')&&t.every(s=>!!s.textContent&&!/oading/.test(s.textContent));},n,{timeout:20000,polling:100});
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
};
const open=async(page:Page,o:{win?:number;h?:number}={})=>{
  await page.setViewportSize({width:o.win??1280,height:o.h??800});
  await page.goto(URL_);await settle(page,6);
  // the demo lists the cohort track hidden, so the full-window layout of the other tracks stays as it is
  await page.evaluate(()=>{const b=window.browserDemo.browser!,s=b.getState();s.tracks.find(t=>t.id==='cohort')!.visible=true;b.setState(s);});
  await settle(page);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
};
const track=(page:Page)=>page.locator('.ak-track[data-id="cohort"]');
const frames=(page:Page,n=3)=>page.evaluate(k=>new Promise<void>(r=>{const f=()=>--k<=0?r():requestAnimationFrame(f);requestAnimationFrame(f);}),n);
/** Moves the view and waits until the cohort track has drawn it. */
const go=async(page:Page,l:string)=>{await page.evaluate(x=>window.browserDemo.browser!.setLocus(x),l);await settle(page);await frames(page);};
/** A hash and the number of distinct colors of the cohort canvas. */
const paint=(page:Page)=>page.evaluate(n=>{
  const c=document.querySelector<HTMLCanvasElement>(`.ak-track[data-id="${n}"] canvas`)!,d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data,s=new Set<number>();let h=0;
  for(let i=0;i<d.length;i+=4){const k=((d[i]<<16)|(d[i+1]<<8)|d[i+2])+d[i+3]*16777216;s.add(k);h=(h*31+k)|0;}
  return {hash:h,colors:s.size};
},'cohort');
/** The box of the cohort body after it is scrolled into the window. */
const body=async(page:Page)=>{await track(page).scrollIntoViewIfNeeded();await frames(page);return (await track(page).locator('.ak-body').boundingBox())!;};
const live=(page:Page)=>page.locator('.ak-sr');
test.skip(!!process.env.AK_STATIC_PREVIEW,'the demo needs the dev server');

test.describe('the genotype track of the demo',()=>{
  test('draws one matrix of call colors',async({page})=>{
    await open(page);await go(page,'chr1:1-30,000');
    await expect(track(page)).toBeVisible();
    await expect(track(page).locator('canvas')).toHaveCount(1);
    expect((await paint(page)).colors).toBeGreaterThanOrEqual(4);
    await expect(page.locator('.ak-legend')).toContainText('hom alt');
  });

  test('the wheel and Down move the rows',async({page})=>{
    await open(page);await go(page,'chr1:1-30,000');
    const t=track(page),b=await body(page),p0=await paint(page);
    await expect(t.locator('.ak-gtbar')).toBeAttached();
    await page.mouse.move(b.x+b.width/2,b.y+b.height-8);await page.mouse.wheel(0,400);await frames(page);
    const p1=await paint(page);expect(p1.hash).not.toBe(p0.hash);
    await page.mouse.wheel(0,-4000);await frames(page);expect((await paint(page)).hash).toBe(p0.hash);
    await t.focus();await page.keyboard.press('ArrowDown');await frames(page);
    await expect(live(page)).toHaveText('SYN0001, sample 1 of 300');
    await page.keyboard.press('ArrowDown');await frames(page);
    await expect(live(page)).toHaveText('SYN0002, sample 2 of 300');
    for(let i=0;i<60;i++)await page.keyboard.press('ArrowDown');
    await frames(page);expect((await paint(page)).hash).not.toBe(p0.hash);
  });

  test('sort by call and a name filter reorder and cut the rows',async({page})=>{
    await open(page);await go(page,'chr1:3,000-3,400');
    const t=track(page),b=await body(page),p0=await paint(page);
    // a click on the record column selects the variant, which the call sort reads
    const c=(await t.locator('canvas').boundingBox())!;
    await page.mouse.click(c.x+c.width*0.393,b.y+8);await frames(page);
    await t.focus();
    await page.getByRole('button',{name:`${NAME} track menu`}).click();
    const m=page.getByRole('dialog',{name:`${NAME} track menu`,exact:true});await expect(m).toBeVisible();
    await m.getByRole('radio',{name:'Call at the selected variant'}).click();await frames(page);
    await expect(live(page)).toContainText('sorted by call');
    await expect(t).not.toContainText('Select a variant to sort by its calls');
    expect((await paint(page)).hash).not.toBe(p0.hash);
    await m.getByRole('radio',{name:'Name'}).click();await frames(page);
    await expect(live(page)).toContainText('sorted by name');
    await m.getByRole('textbox',{name:'Filter samples'}).fill('syn002');await m.getByRole('textbox',{name:'Filter samples'}).press('Enter');await frames(page);
    await expect(live(page)).toContainText('rows 1 to 10 of 10 samples');
  });

  test('the readout names a sample',async({page})=>{
    await open(page);await go(page,'chr1:3,000-3,400');
    const t=track(page),b=await body(page);
    const c=(await t.locator('canvas').boundingBox())!;
    await page.mouse.move(c.x+c.width*0.393,b.y+b.height-10);
    const rd=page.locator('.ak-tip [data-read] > div');
    await expect(rd.first()).toHaveText(/^SYN\d{4}$/);
    await expect(rd.nth(1)).toHaveText(/hom ref|het ref\/alt|hom alt|het alt\/alt|partial call|no call/);
    await expect(rd.nth(2)).toHaveText(/^chr1:3,157 /);
  });
});

for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test.describe(`the genotype track in ${scheme} at ${w} px`,()=>{
  test.use({colorScheme:scheme});
  test('axe finds no violation with the matrix and the track menu',async({page})=>{
    await open(page,{win:w});await go(page,'chr1:1-30,000');
    await track(page).scrollIntoViewIfNeeded();
    if(w===1280)await track(page).screenshot({path:`test-results/genotypes-${scheme}.png`});
    await audit(page);
    await page.getByRole('button',{name:`${NAME} track menu`}).click();
    await expect(page.getByRole('dialog',{name:`${NAME} track menu`,exact:true})).toBeVisible();await audit(page);
  });
});
