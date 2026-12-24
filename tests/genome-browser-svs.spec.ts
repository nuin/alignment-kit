import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Locator,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {GenomeBrowser} from '../src/browser/browser';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string}}}
const URL_='/examples/browser/',SVS='/tests/fixtures/browser/svs/',TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa'];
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

/** The first drawn BND arc of `dl` (feet 1000 and 5000) at chr1:1-6,000: the apex of its curve, in CSS pixels of the track canvas. The band is 40 px at a 70 px track and `ah` is min(band - 6, 6 + 0.35 * width), so the apex is at y = band - ah. */
const apex=async(page:Page,name:string)=>{
  const c=track(page,name).locator('canvas').first();await c.scrollIntoViewIfNeeded();
  const w=(await box(c)).width,s=w/6000,xa=1000*s,xb=5000*s,ah=Math.min(40-6,6+0.35*(xb-xa));
  return {c,x:(xa+xb)/2,y:40-ah};
};
/** The most opaque of the 3 canvas pixels at CSS x and rows y-1 to y+1. At a ratio of 1 the 1.5 px stroke covers 2 rows in part, and getImageData gives their color unpremultiplied, so the RGB of a partly covered pixel is the stroke color. */
const pixel=(c:Locator,x:number,y:number)=>c.evaluate((el,[px,py])=>{
  const k=el as HTMLCanvasElement,r=k.getBoundingClientRect(),sx=k.width/r.width,sy=k.height/r.height,d=k.getContext('2d')!.getImageData(Math.floor(px*sx),Math.floor(py*sy)-1,1,3).data;
  let b=0;for(let i=1;i<3;i++)if(d[i*4+3]>d[b*4+3])b=i;return [...d.slice(b*4,b*4+4)];
},[x,y]);
/** `--ak-var-bnd` of the page, resolved to RGBA by a canvas. */
const bnd=(page:Page)=>page.evaluate(()=>{
  const v=getComputedStyle(document.querySelector('.ak-browser')!).getPropertyValue('--ak-var-bnd').trim(),k=document.createElement('canvas');k.width=k.height=1;
  const g=k.getContext('2d')!;g.fillStyle=v;g.fillRect(0,0,1,1);return [...g.getImageData(0,0,1,1).data];
});
const near=(a:number[],b:number[])=>{for(let i=0;i<3;i++)expect(Math.abs(a[i]-b[i])).toBeLessThanOrEqual(2);};
/** Vite serves a `.gz` file with `Content-Encoding: gzip`, which the browser decodes before the reader sees BGZF. This route answers `svs.*.gz` from disk as plain bytes, with ranges. */
const raw=(page:Page)=>page.route('**/tests/fixtures/browser/svs/*.gz',r=>{
  const b=readFileSync(join(process.cwd(),new URL(r.request().url()).pathname)),m=/^bytes=(\d*)-(\d*)$/.exec(r.request().headers().range??'');
  if(!m)return r.fulfill({status:200,body:b,headers:{'content-type':'application/octet-stream','accept-ranges':'bytes'}});
  const e=Math.min(m[2]?+m[2]:b.length-1,b.length-1),a=m[1]?+m[1]:b.length-+m[2];
  return r.fulfill({status:206,body:b.subarray(a,e+1),headers:{'content-type':'application/octet-stream','accept-ranges':'bytes','content-range':`bytes ${a}-${e}/${b.length}`}});
});
const add=async(page:Page,url:string,name:string,locus='chr1:1-6,000')=>{
  await page.evaluate(async([u,n,l])=>{const b=window.browserDemo.browser!;await b.addTrack({url:u,name:n,height:70});b.setLocus(l);},[url,name,locus]);
  await settle(page,7);await frames(page);
};

test.skip(!!process.env.AK_STATIC_PREVIEW,'the fixture path needs the dev server');
test.describe('structural variant arcs',()=>{
  // No deviceScaleFactor 2: Playwright's Linux WebKit drew every canvas of the page at twice its CSS scale under it (CI run 51665122266).
  test.beforeEach(({page})=>raw(page));
  test('an svs.vcf.gz and an svs.bedpe track draw the dl arc in the bnd color',async({page})=>{
    await open(page,{h:1400});
    await add(page,SVS+'svs.vcf.gz','SV');await add(page,SVS+'svs.bedpe','Pairs');
    const col=await bnd(page);
    for(const n of ['SV','Pairs']){const a=await apex(page,n);near(await pixel(a.c,a.x,a.y),col);}
  });
  test('a click on the arc opens the detail with the Mate link; ] reaches a record and the live region names its mate',async({page})=>{
    await open(page,{h:1400});await add(page,SVS+'svs.vcf.gz','SV');
    const a=await apex(page,'SV'),b=await box(a.c);
    await page.mouse.click(b.x+a.x,b.y+a.y);
    const d=page.getByRole('complementary',{name:'Detail'});await expect(d).toBeVisible();
    await expect(d).toContainText('Mate');await expect(d.getByRole('button',{name:/chr1:5,001/}).or(d.getByRole('link',{name:/chr1:5,001/}))).toBeVisible();
    await page.keyboard.press('Escape');
    await track(page,'SV').focus();await page.keyboard.press(']');
    await expect(page.locator('.ak-sr')).toContainText(/, mate chr1:/);
  });
  test('menu Arcs Off removes the band: the same pixel reads the background',async({page})=>{
    await open(page,{h:1400});await add(page,SVS+'svs.vcf.gz','SV');
    const a=await apex(page,'SV'),bg=await pixel(a.c,2,a.y);
    expect(await pixel(a.c,a.x,a.y)).not.toEqual(bg);
    await page.getByRole('button',{name:'SV track menu'}).click();
    const m=dialog(page,'SV track menu');await expect(m).toBeVisible();
    await m.getByRole('radio',{name:'Off'}).click();await frames(page);
    expect(await pixel(a.c,a.x,a.y)).toEqual(bg);
  });
  for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test(`passes axe in ${scheme} at ${w} px`,async({page})=>{
    await page.emulateMedia({colorScheme:scheme});
    await open(page,{win:w,h:1400});await add(page,SVS+'svs.vcf.gz','SV');
    await audit(page);
    await page.getByRole('button',{name:'SV track menu'}).click();await expect(dialog(page,'SV track menu')).toBeVisible();await audit(page);await page.keyboard.press('Escape');
  });
});
