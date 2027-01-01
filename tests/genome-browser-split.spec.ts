import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {GenomeBrowser} from '../src/browser/browser';
import {formatLocus} from '../src/browser/locus';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string};splitMake:(el:HTMLElement,o:object)=>Promise<GenomeBrowser>}}
const URL_='/examples/browser/',SPLIT='/tests/fixtures/browser/split/',TAGS=['wcag2a','wcag2aa','wcag21a','wcag21aa'];
const planted=JSON.parse(readFileSync(join(process.cwd(),'tests/fixtures/browser/split/planted.json'),'utf8')) as {bnd:{id:string}[];windows:{file:string;locus:string;ids:string[]}[]};
const head=(t:string)=>{const m=/^(.+):(\d+)-(\d+)$/.exec(t)!;return formatLocus({contig:m[1],start:+m[2],end:+m[3]});};
const A=planted.bnd[0].id,W=planted.windows.find(w=>w.file==='bnd.vcf.gz'&&w.ids.includes(A))!;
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
const dialog=(page:Page,name:string)=>page.getByRole('dialog',{name,exact:true});
const frames=(page:Page,n=3)=>page.evaluate(k=>new Promise<void>(r=>{const f=()=>--k<=0?r():requestAnimationFrame(f);requestAnimationFrame(f);}),n);
/** `--ak-var-bnd` of the page, resolved to RGBA by a canvas. */
const bnd=(page:Page)=>page.evaluate(()=>{
  const v=getComputedStyle(document.querySelector('.ak-browser')!).getPropertyValue('--ak-var-bnd').trim(),k=document.createElement('canvas');k.width=k.height=1;
  const g=k.getContext('2d')!;g.fillStyle=v;g.fillRect(0,0,1,1);return [...g.getImageData(0,0,1,1).data];
});
/** Vite serves a `.gz` file with `Content-Encoding: gzip`, which the browser decodes before the reader sees BGZF. One route answers every fixture of `split/` from disk as plain bytes, with ranges, so the `.bam`, `.bai` and `.tbi` reads are alike. */
const raw=(page:Page)=>page.route('**/tests/fixtures/browser/split/*',r=>{
  const b=readFileSync(join(process.cwd(),new URL(r.request().url()).pathname)),m=/^bytes=(\d*)-(\d*)$/.exec(r.request().headers().range??'');
  if(!m)return r.fulfill({status:200,body:b,headers:{'content-type':'application/octet-stream','accept-ranges':'bytes'}});
  const e=Math.min(m[2]?+m[2]:b.length-1,b.length-1),a=m[1]?+m[1]:b.length-+m[2];
  return r.fulfill({status:206,body:b.subarray(a,e+1),headers:{'content-type':'application/octet-stream','accept-ranges':'bytes','content-range':`bytes ${a}-${e}/${b.length}`}});
});
/** Replaces the demo browser with one on the `chrA` and `chrB` assembly of `split/ref.fa`, 640 px high in `div#split`. The demo assembly holds `chr1` and `chr2`, so a mate on `chrB` would refuse. `browserDemo.browser` points at the new one, so `settle` keeps working. */
const mount=async(page:Page,cfg:object)=>{
  await page.addScriptTag({type:'module',content:"import {createBrowser} from '/src/genome-browser.ts';window.splitMake=createBrowser;"});
  await page.waitForFunction(()=>!!window.splitMake);
  await page.evaluate(async([c,ref])=>{
    window.browserDemo.browser?.destroy();document.getElementById('browser')!.replaceChildren();
    const d=document.createElement('div');d.id='split';d.style.height='640px';document.querySelector('main')!.append(d);
    window.browserDemo.browser=await window.splitMake(d,{worker:false,theme:'auto',assembly:{sequence:ref},...c as object});
  },[cfg,SPLIT+'ref.fa'] as [object,string]);
};
const SV={url:SPLIT+'bnd.vcf.gz',name:'SV',id:'sv',height:70},READS={url:SPLIT+'reads.bam',name:'Reads',id:'reads',height:200};
/** Selects record `id` of the SV track with `]` (up to one press more than the window holds), then Enter opens its detail. */
const pick=async(page:Page,id:string,n=W.ids.length+1)=>{
  await page.locator('#split .ak-track[data-id="sv"]').focus();
  const sr=page.locator('#split .ak-sr',{hasText:id});
  for(let i=0;i<n&&await sr.count()!==1;i++){await page.keyboard.press(']');await frames(page,2);}
  await page.keyboard.press('Enter');
  await expect(page.locator('#split .ak-detail').getByRole('button',{name:'Open mate'})).toBeVisible();
};
/** The width of the gap between regions 1 and 2, and the pixels of the track canvas in it: rows `a` to `b - 1`, alpha above 0 (or, with `col`, within 2 per channel of it and alpha at least 128). */
const gap=(page:Page,id:string,a:number,b:number,col?:number[])=>page.evaluate(([i,y0,y1,c])=>{
  const cells=document.querySelector('#split [data-regions]')!.children,cv=document.querySelector(`#split .ak-track[data-id="${i}"] canvas`) as HTMLCanvasElement,r=cv.getBoundingClientRect();
  const x0=cells[0].getBoundingClientRect().right-r.left,x1=cells[1].getBoundingClientRect().left-r.left,sx=cv.width/r.width,sy=cv.height/r.height;
  const d=cv.getContext('2d')!.getImageData(Math.ceil((x0+1)*sx),Math.floor((y0 as number)*sy),Math.max(1,Math.floor((x1-1)*sx)-Math.ceil((x0+1)*sx)),Math.max(1,Math.floor((y1 as number)*sy)-Math.floor((y0 as number)*sy))).data;
  let n=0;for(let k=0;k<d.length;k+=4){if(!c?d[k+3]>0:d[k+3]>=128&&Math.abs(d[k]-(c as number[])[0])<=2&&Math.abs(d[k+1]-(c as number[])[1])<=2&&Math.abs(d[k+2]-(c as number[])[2])<=2)n++;}
  return {w:x1-x0,n};
},[id,a,b,col??null] as [string,number,number,number[]|null]);
const menu=async(page:Page,name:string)=>{await page.getByRole('button',{name:`${name} track menu`}).click();const m=dialog(page,`${name} track menu`);await expect(m).toBeVisible();return m;};
const link=(page:Page)=>page.getByRole('checkbox',{name:'Link reads across regions'});
const legend=(page:Page)=>page.getByRole('group',{name:'Legend'});
const openMate=async(page:Page)=>{await page.locator('#split .ak-detail').getByRole('button',{name:'Open mate'}).click();};

test.skip(!!process.env.AK_STATIC_PREVIEW,'the fixture path needs the dev server');
test.describe('split view',()=>{
  // No deviceScaleFactor 2: Playwright's Linux WebKit drew every canvas of the page at twice its CSS scale under it (CI run 51665122266).
  test.beforeEach(({page})=>raw(page));
  test('Open mate opens the mate as region 2 beside region 1',async({page})=>{
    expect(W,'Task 1 planted.json holds a bnd.vcf.gz window for the first BND').toBeDefined();
    await open(page,{h:1400});await mount(page,{tracks:[SV],locus:W.locus});await settle(page,1);await pick(page,A);
    await openMate(page);
    const s=page.locator('#split');
    await expect(s.getByRole('button',{name:'Close region 2'})).toBeVisible();
    await expect(s.getByRole('button',{name:'Close region 3'})).toHaveCount(0);
    const live=s.locator('.ak-sr',{hasText:/Opened region 2 of 2, .+, the mate of /});
    await expect(live).toHaveCount(1);await expect(live).toContainText(A);
    await expect(s.locator('.ak-detail')).toBeVisible();
    expect(await page.evaluate(()=>window.browserDemo.browser!.getState().locus.split(' ').length)).toBe(2);
    await expect(s.locator('[data-regions]').locator('> *').first()).toContainText(head(W.locus));
  });
  test('a join draws across the 8 px gap',async({page})=>{
    await open(page,{h:1400});await mount(page,{tracks:[SV],locus:W.locus});await settle(page,1);await pick(page,A);
    await openMate(page);await settle(page,1);await frames(page);
    const col=await bnd(page),g=await gap(page,'sv',0,40,col);
    expect(g.w).toBe(8);expect(g.n).toBeGreaterThan(0);
    const m=await menu(page,'SV');await m.getByRole('radio',{name:'Off'}).click();await frames(page);
    expect((await gap(page,'sv',0,40,col)).n).toBe(0);
  });
  test('read links draw at 2 regions',async({page})=>{
    await open(page,{h:1400});await mount(page,{tracks:[READS],locus:'chrA:1-20,000 chrB:1-20,000'});await settle(page,1);await frames(page);
    await expect(legend(page)).toContainText('mate link');await expect(legend(page)).toContainText('split read link');
    expect((await gap(page,'reads',0,200)).n).toBeGreaterThan(0);
    await expect(page.locator('#split',{hasText:'splitContig'})).toHaveCount(0);
    await expect(page.locator('#split [role=alert]')).toHaveCount(0);
  });
  test('the menu check turns them off',async({page})=>{
    await open(page,{h:1400});await mount(page,{tracks:[READS],locus:'chrA:1-20,000 chrB:1-20,000'});await settle(page,1);await frames(page);
    await menu(page,'Reads');await link(page).click();await frames(page);
    await expect(legend(page)).not.toContainText('mate link');await expect(legend(page)).not.toContainText('split read link');
    expect((await gap(page,'reads',0,200)).n).toBe(0);
    expect(await page.evaluate(()=>window.browserDemo.browser!.getState().tracks.find(t=>t.id==='reads')!.mateLinks)).toBe(false);
    await link(page).click();await frames(page);
    await expect(legend(page)).toContainText('mate link');await expect(legend(page)).toContainText('split read link');
    expect((await gap(page,'reads',0,200)).n).toBeGreaterThan(0);
    expect(await page.evaluate(()=>window.browserDemo.browser!.getState().tracks.find(t=>t.id==='reads')!.mateLinks)).toBeUndefined();
  });
  for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test(`axe passes in ${scheme} at ${w} px`,async({page})=>{
    await page.emulateMedia({colorScheme:scheme});
    await open(page,{win:w,h:1400});await mount(page,{tracks:[SV,READS],locus:W.locus});await settle(page,2);await pick(page,A);
    await openMate(page);await settle(page,2);await frames(page);
    await audit(page);
    if(w<560)await page.getByRole('button',{name:'Close detail'}).click();
    await menu(page,'Reads');await expect(link(page)).toBeVisible();await audit(page);await page.keyboard.press('Escape');
  });
});
