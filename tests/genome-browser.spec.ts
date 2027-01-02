import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Locator,type Page} from '@playwright/test';
import {existsSync,readFileSync} from 'node:fs';
import type {GenomeBrowser} from '../src/browser/browser';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string};folderDemo:(el:HTMLElement,cfg:unknown)=>Promise<GenomeBrowser>}}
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
const root=(page:Page)=>page.locator('.ak-browser');
const box=async(l:Locator)=>(await l.boundingBox())!;
const locus=(page:Page)=>page.evaluate(()=>window.browserDemo.browser!.getLocus());
const span=(l:{start:number;end:number})=>l.end-l.start+1;
const track=(page:Page,name:string)=>page.getByRole('group',{name:`${name} track`,exact:true});
const dialog=(page:Page,name:string)=>page.getByRole('dialog',{name,exact:true});
const frames=(page:Page,n=3)=>page.evaluate(k=>new Promise<void>(r=>{const f=()=>--k<=0?r():requestAnimationFrame(f);requestAnimationFrame(f);}),n);
/** More tracks, so the root is taller than a phone screen. */
const more=(page:Page,n:number)=>page.evaluate(async k=>{for(let i=0;i<k;i++)await window.browserDemo.browser!.addTrack({url:'/browser/signal.bw',name:`Extra ${i+1}`});},n);

test.describe('the demo page',()=>{
  test('a host rule on .ak-browser after the stylesheet overrides the large text and control tokens',async({page})=>{
    await open(page);
    const get=()=>root(page).evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).getPropertyValue('--ak-control').trim()]);
    expect(await get()).toEqual(['14px','32px']);
    await page.addStyleTag({content:'.ak-browser{--ak-text-sm:13px;--ak-control:30px}'});
    expect(await get()).toEqual(['13px','30px']);
  });
  test('takes --ak-font from an ancestor and falls back to Alignment Sans',async({page})=>{
    await open(page);
    const font=()=>root(page).evaluate(e=>getComputedStyle(e).fontFamily);
    expect(await font()).toContain('Alignment Sans');
    await page.evaluate(()=>document.body.style.setProperty('--ak-font','"Courier New",monospace'));
    expect(await font()).toBe('"Courier New", monospace');
  });
  test('loads six tracks and no error',async({page})=>{
    await open(page);
    expect(await page.evaluate(()=>window.browserDemo.error)).toBeUndefined();
    for(const n of ['Sequence','Genes','Variants','Sample A','Sample B','Signal'])await expect(track(page,n)).toBeVisible();
    await expect(page.getByLabel('Locus or feature name')).toHaveValue('chr1:1-6,000');
    // the Genes canvas holds drawn pixels
    const drawn=await page.evaluate(()=>{const c=document.querySelector<HTMLCanvasElement>('.ak-track[aria-label="Genes track"] canvas')!;const d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i])return true;return false;});
    expect(drawn).toBe(true);
    await expect(page.getByText('Synthetic data.')).toBeVisible();
    for(const f of ['ref.2bit','genes.gff3.bgz','variants.vcf.bgz','names.tsv.bgz','reads.bam','sample-b.bam','signal.bw','cytobands.txt','cohort.vcf.bgz'])await expect(page.locator('.files li').filter({has:page.locator('code',{hasText:f})})).toContainText('synthetic');
    await expect(page.locator('.files li')).toHaveCount(9);
  });

  test('locus entry goes to a locus, a feature and rejects a bad name',async({page})=>{
    await open(page);
    const f=page.getByLabel('Locus or feature name');
    await f.fill('chr1:10,001-20,000');await f.press('Enter');
    await expect(f).toHaveValue('chr1:10,001-20,000');expect(await locus(page)).toEqual({contig:'chr1',start:10001,end:20000});
    await f.fill('GENE1_1');await f.press('Enter');
    await expect.poll(async()=>(await locus(page)).contig).toBe('chr1');
    await expect(f).not.toHaveAttribute('aria-invalid','true');
    await f.fill('nosuch');await f.press('Enter');
    await expect(f).toHaveAttribute('aria-invalid','true');await expect(f).toHaveValue('nosuch');
    await expect(page.getByText('No contig or feature named nosuch')).toBeVisible();
  });

  test('a drag pans, the wheel and the zoom keys zoom',async({page})=>{
    await open(page);
    const b=await box(track(page,'Genes').locator('.ak-body')),y=b.y+b.height/2,v0=await locus(page);
    await page.mouse.move(b.x+400,y);await page.mouse.down();await page.mouse.move(b.x+300,y,{steps:5});await page.mouse.up();
    const v1=await locus(page);expect(v1.start).toBeGreaterThan(v0.start+300);expect(span(v1)).toBe(span(v0));
    await page.getByRole('button',{name:'Zoom in'}).click();
    await expect.poll(async()=>span(await locus(page))).toBeLessThan(span(v1)*0.6);
    const v2=await locus(page);
    await page.mouse.move(b.x+10,y);await page.keyboard.press('-');
    await expect.poll(async()=>span(await locus(page))).toBeGreaterThan(span(v2)*1.5);
    await page.getByRole('button',{name:'Zoom out'}).click();
    await expect.poll(async()=>span(await locus(page))).toBeGreaterThan(span(v2)*3);
  });

  test('the track menu changes a track and closes with Escape',async({page})=>{
    await open(page);
    const opener=page.getByRole('button',{name:'Signal track menu'});
    await opener.click();
    const m=dialog(page,'Signal track menu');await expect(m).toBeVisible();await expect(opener).toHaveAttribute('aria-expanded','true');
    await m.getByRole('radio',{name:'Max'}).click();
    await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getState().tracks.find(t=>t.summary)?.summary)).toBe('max');
    const h0=(await box(track(page,'Signal'))).height;
    await m.getByRole('button',{name:'Taller'}).click();
    await expect.poll(async()=>(await box(track(page,'Signal'))).height).toBeGreaterThan(h0+5);
    await page.keyboard.press('Escape');await expect(m).toBeHidden();await expect(opener).toBeFocused();
    await opener.click();await m.getByRole('button',{name:'Move up'}).click();
    await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getState().tracks.map(t=>t.id).indexOf(document.querySelector('.ak-track[aria-label="Signal track"]')!.getAttribute('data-id')!))).toBe(4);
  });

  test('the selector hides a track and adds one by URL',async({page})=>{
    await open(page);
    await page.getByRole('button',{name:'Tracks',exact:true}).click();
    const s=dialog(page,'Tracks');await expect(s).toBeVisible();
    await s.getByRole('checkbox',{name:'Show Variants'}).click();
    await expect(track(page,'Variants')).toBeHidden();
    await s.getByRole('checkbox',{name:'Show Variants'}).click();
    await expect(track(page,'Variants')).toBeVisible();
    await s.getByLabel('Track URL').fill('/browser/signal.bw');await s.getByRole('button',{name:'Add',exact:true}).click();
    await expect(page.locator('.ak-track')).toHaveCount(7);
    await page.keyboard.press('Escape');await expect(s).toBeHidden();
  });

  test('Enter opens the detail panel of a feature, Escape closes it and focus returns',async({page})=>{
    await open(page);
    const g=track(page,'Genes');await g.focus();await page.keyboard.press(']');
    await expect(page.locator('.ak-sr')).toContainText('item 1 of');
    await page.keyboard.press('Enter');
    const d=page.getByRole('complementary',{name:'Detail'});await expect(d).toBeVisible();
    await expect(d.getByRole('group',{name:/^Fields of /})).toHaveAttribute('tabindex','0');
    await expect(d).toContainText('Location');
    await page.keyboard.press('Escape');await expect(d).toBeHidden();await expect(g).toBeFocused();
  });

  test('the shortcuts sheet opens with ? and traps focus',async({page})=>{
    await open(page);
    await track(page,'Genes').focus();await page.keyboard.press('?');
    const s=page.getByRole('dialog',{name:'Keyboard shortcuts'});await expect(s).toBeVisible();await expect(s).toHaveAttribute('aria-modal','true');
    for(let i=0;i<8;i++)await page.keyboard.press('Tab');
    expect(await page.evaluate(()=>!!document.activeElement?.closest('[aria-label="Keyboard shortcuts"]'))).toBe(true);
    await page.keyboard.press('Escape');await expect(s).toBeHidden();
  });

  test('the address holds the view and a new page opens the same view',async({page,context})=>{
    await open(page);
    const f=page.getByLabel('Locus or feature name');await f.fill('chr1:30,001-40,000');await f.press('Enter');
    await page.getByRole('button',{name:'Variants track menu'}).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Tracks',exact:true}).click();await dialog(page,'Tracks').getByRole('checkbox',{name:'Show Signal'}).click();
    // the address is written 150 ms after the last change: wait until it decodes to the state in hand
    await expect.poll(()=>page.evaluate(()=>{try{const h=location.hash;return /^#gb=[\w-]+$/.test(h)&&JSON.stringify(JSON.parse(atob(h.slice(4).replace(/-/g,'+').replace(/_/g,'/'))))===JSON.stringify(window.browserDemo.browser!.getState());}catch{return false;}})).toBe(true);
    const url=await page.evaluate(()=>location.href),state=await page.evaluate(()=>window.browserDemo.browser!.getState());
    expect(url).not.toContain('browser/signal.bw');expect(url).not.toContain('reads.bam');
    const p2=await context.newPage();await p2.bringToFront();await p2.goto(url);await settle(p2,5);
    expect(await locus(p2)).toEqual({contig:'chr1',start:30001,end:40000});
    // the demo fits Sample A to each window, so its height is the one value a new page may change
    const fitted=(s:typeof state)=>({...s,tracks:s.tracks.map(t=>t.id==='sample-a'?{...t,height:0}:t)});
    expect(fitted(await p2.evaluate(()=>window.browserDemo.browser!.getState()))).toEqual(fitted(state));
    // evaluate, not expect: a second page in the WebKit build seen here (2359) gets no animation frames, which expect polls on
    expect(await p2.evaluate(()=>{const t=document.querySelector('.ak-track[aria-label="Signal track"]');return !t||!t.checkVisibility();})).toBe(true);
    // no p2.close(): in the WebKit build seen here (2359) it hangs; the context closes both pages
  });

  test('the SVG figure downloads and parses, the PNG figure is image/png',async({page})=>{
    await open(page);
    await page.getByRole('button',{name:'Export',exact:true}).click();
    const d=page.getByRole('dialog',{name:'Export figure'});await expect(d).toBeVisible();
    const sv=page.waitForEvent('download');
    await d.getByRole('button',{name:/^Export SVG/}).click();
    const dl=await sv;expect(dl.suggestedFilename()).toMatch(/\.svg$/);
    const text=readFileSync((await dl.path())!,'utf8');
    const ok=await page.evaluate(t=>{const x=new DOMParser().parseFromString(t,'image/svg+xml');return x.documentElement.nodeName==='svg'&&!x.querySelector('parsererror');},text);
    expect(ok).toBe(true);
    await page.getByRole('button',{name:'Export',exact:true}).click();
    await d.getByRole('radio',{name:'PNG'}).click();
    const pg=page.waitForEvent('download');await d.getByRole('button',{name:/^Export PNG/}).click();
    const pd=await pg;expect(pd.suggestedFilename()).toMatch(/\.png$/);
    const bytes=readFileSync((await pd.path())!);expect([...bytes.subarray(0,8)]).toEqual([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
    expect(await page.evaluate(async()=>(await window.browserDemo.browser!.exportPng()).type)).toBe('image/png');
  });
});

/** The state in the `gb` key of the address, once the 150 ms write has run. */
const hashState=(page:Page)=>page.evaluate(()=>{try{return JSON.parse(atob(location.hash.replace(/^#gb=/,'').replace(/-/g,'+').replace(/_/g,'/')));}catch{return undefined;}}) as Promise<{highlights?:{locus:string}[];tracks:{id:string;group?:number}[]}|undefined>;
const marks=(page:Page)=>page.evaluate(()=>window.browserDemo.browser!.getHighlights().map(h=>h.locus));
const ruler=(page:Page)=>page.locator('.ak-ruler:has(.ak-tag)');
const live=(page:Page)=>page.locator('.ak-sr');
const sampleB=(page:Page)=>page.evaluate(()=>{
  const tv=(window.browserDemo.browser as unknown as {tracks:{id:string;name:string;options:{group?:number};hits:{x:number;y:number;w:number;h:number;key:string}[];data?:{layout?:{groups?:unknown[]}}}[]}).tracks.find(t=>t.name==='Sample B')!;
  return {group:tv.options.group,groups:tv.data?.layout?.groups?.length??0,cov:tv.hits.filter(h=>h.key==='c').map(h=>({x:h.x,y:h.y,w:h.w,h:h.h}))};
});
const goto=async(page:Page,l:string)=>{const f=page.getByLabel('Locus or feature name');await f.fill(l);await f.press('Enter');await expect(f).toHaveValue(l);await settle(page);};

test.describe('release 2a in the demo',()=>{
  test('a gene name finds its row and Enter goes to it',async({page})=>{
    await open(page);
    const f=page.getByLabel('Locus or feature name'),v0=await locus(page);
    await f.click();await f.fill('GENE1');
    const list=page.getByRole('listbox',{name:'Names'});await expect(list).toBeVisible();
    await expect(list.getByRole('option').first()).toContainText('GENE1');
    expect(await list.getByRole('option').count()).toBeGreaterThan(1);
    await page.keyboard.press('ArrowDown');await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected','true');
    await page.keyboard.press('Enter');
    await expect.poll(async()=>(await locus(page)).start).not.toBe(v0.start);
    await expect(list).toBeHidden();
    expect((await locus(page)).contig).toMatch(/^chr[12]$/);
  });
  test('clicking an option row of the typeahead goes to it and hides the list',async({page})=>{
    await open(page);
    const f=page.getByLabel('Locus or feature name'),v0=await locus(page);
    await f.click();await f.fill('GENE1');
    const list=page.getByRole('listbox',{name:'Names'});await expect(list).toBeVisible();
    await list.getByRole('option').first().click();
    await expect.poll(async()=>(await locus(page)).start).not.toBe(v0.start);
    await expect(list).toBeHidden();
  });

  test('a Shift-drag on the ruler adds a band that stays through a pan and shows in the address',async({page})=>{
    await open(page);
    const n0=(await marks(page)).length;expect(n0).toBe(1);
    const r=await box(ruler(page)),y=r.y+r.height/2;
    await page.keyboard.down('Shift');await page.mouse.move(r.x+100,y);await page.mouse.down();await page.mouse.move(r.x+260,y,{steps:6});await page.mouse.up();await page.keyboard.up('Shift');
    await expect.poll(()=>marks(page)).toHaveLength(n0+1);
    const added=(await marks(page)).find(l=>!/^chr1:5,901-6,100$/.test(l))!;
    const b=await box(track(page,'Genes').locator('.ak-body')),by=b.y+b.height/2;
    await page.mouse.move(b.x+400,by);await page.mouse.down();await page.mouse.move(b.x+330,by,{steps:5});await page.mouse.up();
    expect(await marks(page)).toContain(added);
    await expect.poll(async()=>(await hashState(page))?.highlights?.map(h=>h.locus)).toContain(added);
  });

  test('the Highlights button at 1280 px and the More menu at 500 px open the panel, which removes a highlight',async({page})=>{
    await open(page);
    await page.getByRole('button',{name:'Highlights',exact:true}).click();
    let p=dialog(page,'Highlights');await expect(p).toBeVisible();await expect(p).toContainText('chr1:5,901-6,100');
    await p.getByRole('button',{name:'Remove chr1:5,901-6,100'}).click();
    await expect.poll(()=>marks(page)).toEqual([]);await expect(p).toContainText('No highlights');
    await page.keyboard.press('Escape');
    await open(page,{win:500});
    await page.getByRole('button',{name:/^More/}).click();await page.getByRole('menuitem',{name:'Highlights'}).click();
    p=dialog(page,'Highlights');await expect(p).toBeVisible();
    await p.getByRole('button',{name:'Remove chr1:5,901-6,100'}).click();
    await expect.poll(()=>marks(page)).toEqual([]);
  });

  test('the sequence menu Translation with 6 frames shows 8 rows',async({page})=>{
    await open(page);
    await page.getByRole('button',{name:'Sequence track menu'}).click();
    const m=dialog(page,'Sequence track menu');await expect(m).toBeVisible();
    await m.getByRole('radio',{name:'6 frames'}).click();
    // 6 frames and the 2 strand rows, each textSm + 4 = 18 px at the large size
    await expect.poll(()=>page.evaluate(()=>window.browserDemo.browser!.getState().tracks.find(t=>t.id==='sequence'||t.frames===6)?.height)).toBe(144);
    expect(await page.evaluate(()=>window.browserDemo.browser!.getState().tracks.find(t=>t.frames===6)?.frames)).toBe(6);
    const drawn=await page.evaluate(()=>{const c=document.querySelector<HTMLCanvasElement>('.ak-track[aria-label="Sequence track"] canvas')!;const d=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i])return true;return false;});
    expect(drawn).toBe(true);
  });

  test('a click on the Sample B coverage bar groups the reads and a second click clears the group',async({page})=>{
    await open(page);await goto(page,'chr1:2,951-3,050');
    const place=async()=>{
      const b=await box(track(page,'Sample B').locator('.ak-body')),s=await sampleB(page),c=s.cov[0];
      return {x:b.x+(3000.5-2950)/100*b.width,y:b.y+c.y+c.h-2,s};
    };
    const a=await place();expect(a.s.cov.length).toBeGreaterThan(0);
    await page.mouse.click(a.x,a.y);
    await expect.poll(async()=>(await sampleB(page)).group).toBe(3001);
    await expect.poll(async()=>(await sampleB(page)).groups).toBeGreaterThanOrEqual(2);
    await expect(live(page)).toContainText('Grouped at chr1:3,001');
    await expect.poll(async()=>(await hashState(page))?.tracks.find(t=>t.id==='sample-b')?.group).toBe(3001);
    const c=await place();await page.mouse.click(c.x,c.y);
    await expect.poll(async()=>(await sampleB(page)).group).toBeUndefined();
    await expect.poll(async()=>(await hashState(page))?.tracks.find(t=>t.id==='sample-b')?.group).toBeUndefined();
  });

  test('g on the focused Sample B track groups at the insertion and clears it',async({page})=>{
    await open(page);await goto(page,'chr1:5,901-6,100');
    await track(page,'Sample B').focus();await page.keyboard.press('g');
    await expect(live(page)).toContainText(/^Grouped at chr1:6,001: \+3 insertion/);
    await expect.poll(async()=>(await sampleB(page)).group).toBe(6001);
    await page.keyboard.press('g');
    await expect(live(page)).toHaveText('Grouping cleared');
    await expect.poll(async()=>(await sampleB(page)).group).toBeUndefined();
  });

  test('axe finds no violation with the name list, a highlight popover and the panel open',async({page})=>{
    await open(page);
    const f=page.getByLabel('Locus or feature name');await f.click();await f.fill('GENE1');
    await expect(page.getByRole('listbox',{name:'Names'})).toBeVisible();await audit(page);await page.keyboard.press('Escape');
    // the demo highlight chr1:5,901-6,100 starts at 98.3 percent of the 6,000 bp view
    const r=await box(ruler(page));await page.mouse.click(r.x+r.width*0.99,r.y+r.height/2);
    await expect(dialog(page,'Highlight')).toBeVisible();await audit(page);await page.keyboard.press('Escape');await expect(dialog(page,'Highlight')).toBeHidden();
    await page.getByRole('button',{name:'Highlights',exact:true}).click();await expect(dialog(page,'Highlights')).toBeVisible();await audit(page);
    await page.keyboard.press('Escape');
  });

  test('axe finds no violation with Sample B grouped and its junction band shown',async({page})=>{
    await open(page);await goto(page,'chr1:2,501-18,500');
    // the SNV at chr1:3,001 and the junctions at chr1:15,901 to 18,400 share one view
    await page.evaluate(()=>{const b=window.browserDemo.browser!,s=b.getState();s.tracks.find(t=>t.id==='sample-b')!.group=3001;b.setState(s);});
    await expect.poll(async()=>(await sampleB(page)).groups).toBeGreaterThanOrEqual(2);
    await expect.poll(()=>page.evaluate(()=>(window.browserDemo.browser as unknown as {tracks:{name:string;hits:{key:string}[]}[]}).tracks.find(t=>t.name==='Sample B')!.hits.filter(h=>/^j\d+$/.test(h.key)).length)).toBeGreaterThan(0);
    await audit(page);
  });
});

for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test.describe(`axe in ${scheme} at ${w} px`,()=>{
  test.use({colorScheme:scheme});
  test('the page, the track menu, the selector and the detail panel report no violations',async({page})=>{
    await open(page,{win:w,h:800});
    await audit(page);
    await page.getByRole('button',{name:'Sample A track menu'}).click();await expect(dialog(page,'Sample A track menu')).toBeVisible();await audit(page);await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Tracks',exact:true}).first().click().catch(()=>page.getByRole('button',{name:'Tracks'}).first().click());await expect(dialog(page,'Tracks')).toBeVisible();await audit(page);await page.keyboard.press('Escape');
    await track(page,'Genes').focus();await page.keyboard.press('Enter');await expect(page.getByRole('complementary',{name:'Detail'})).toBeVisible();await audit(page);
  });
});

const P=[['Reads','Tumor'],['Reads','Normal'],['Variants','Somatic'],['Signal','ChIP','H3K27ac']];
for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test.describe(`axe with folders in ${scheme} at ${w} px`,()=>{
  test.use({colorScheme:scheme});
  test('a second browser with folders and the facet block open reports no violations',async({page})=>{
    await open(page,{win:w,h:800});
    await page.addScriptTag({type:'module',content:"import {createBrowser} from '/src/genome-browser.ts';window.folderDemo=createBrowser;"});
    await page.waitForFunction(()=>!!window.folderDemo);
    const tracks=Array.from({length:30},(_,i)=>({url:'/browser/signal.bw',id:'f'+i,name:'Folder track '+i,visible:false,metadata:{assay:'assay'+i%6,tissue:'tissue'+i%12},...(i%20?{category:P[i%4]}:{})}));
    await page.evaluate(async t=>{const d=document.createElement('div');d.id='folders';d.style.height='480px';document.querySelector('main')!.append(d);await window.folderDemo(d,{worker:false,assembly:{sequence:'/browser/ref.2bit'},locus:'chr1:1-6,000',tracks:t});},tracks);
    const f=page.locator('#folders');
    await f.getByRole('button',{name:'Tracks',exact:true}).click();
    await f.getByRole('dialog',{name:'Tracks'}).getByRole('button',{name:'Metadata'}).click();
    await expect(f.getByRole('button',{name:'Metadata'})).toHaveAttribute('aria-expanded','true');
    const aud=async()=>(await new AxeBuilder({page}).include('#folders').withTags(TAGS).setLegacyMode(true).analyze()).violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}));
    expect(await aud()).toEqual([]);
    await f.getByRole('textbox',{name:'Filter tracks'}).fill('assay1');
    await expect(f.getByRole('button',{name:'Show all results'})).toBeVisible();
    expect(await aud()).toEqual([]);
    await f.getByRole('button',{name:'Show all results'}).click();
    await expect(f.getByRole('button',{name:'Show all results'})).toBeHidden();
  });
});

test.describe('layout rules of UI spec section 6',()=>{
  test('at 400 px each label is a strip above its track',async({page})=>{
    await open(page,{win:400,h:1500});
    const r=await box(root(page));
    expect(r.width).toBeLessThan(560);
    for(const l of await page.locator('.ak-label').all())expect((await box(l)).height).toBe(24);
    for(const b of await page.locator('.ak-body').all())expect(Math.abs((await box(b)).width-(r.width-2))).toBeLessThanOrEqual(0.5);
    const bottom=r.y+r.height;expect(bottom).toBeLessThan(1500);
    await page.getByRole('button',{name:'Sample A track menu'}).click().catch(()=>{});
    await dialog(page,'Sample A track menu').waitFor({state:'visible',timeout:1000}).catch(()=>{});
    if(!await dialog(page,'Sample A track menu').isVisible())await track(page,'Sample A').locator('.ak-label').click();
    const m=dialog(page,'Sample A track menu');await expect(m).toBeVisible();
    expect(Math.abs((await box(m)).y+(await box(m)).height-bottom)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Tracks',exact:true}).click();
    const s=dialog(page,'Tracks');await expect(s).toBeVisible();
    expect(Math.abs((await box(s)).y+(await box(s)).height-bottom)).toBeLessThanOrEqual(1);
  });

  test.describe('on a touch screen',()=>{
    test.use({hasTouch:true});
    test('a sheet stays on screen when the root is taller than the viewport',async({page})=>{
      await open(page,{win:400,h:640});await more(page,3);
      await expect(page.locator('.ak-track')).toHaveCount(9);await settle(page,9);
      const last=page.locator('.ak-track').last().locator('.ak-label');
      await last.scrollIntoViewIfNeeded();await last.tap();
      const m=dialog(page,'Extra 3 track menu');await expect(m).toBeVisible();await frames(page);
      const vp=640,check=async()=>{
        const r=await box(root(page)),b=await box(m),vis=Math.min(r.y+r.height,vp)-Math.max(r.y,0);
        expect(Math.abs(b.y+b.height-Math.min(r.y+r.height,vp))).toBeLessThanOrEqual(1);
        expect(b.height).toBeLessThanOrEqual(vis-40+1);
      };
      await check();
      await page.evaluate(()=>window.scrollBy(0,-200));await frames(page,4);await check();
    });
  });

  test('a dialog sits 40 px under the top of the visible root',async({page})=>{
    await open(page,{win:1000,h:500});
    // the demo fills the window, so 3 more tracks make the root taller than it and the page scrolls
    await more(page,3);await settle(page,9);
    await page.getByRole('button',{name:'Export',exact:true}).click();
    const d=dialog(page,'Export figure');await expect(d).toBeVisible();await frames(page);
    const top=async()=>{const r=await box(root(page));return [(await box(d)).y,Math.max(r.y,0)+40] as const;};
    let [a,e]=await top();expect(Math.abs(a-e)).toBeLessThanOrEqual(1);
    const r=await box(root(page));await page.evaluate(y=>window.scrollBy(0,y),r.y+100);await frames(page,4);
    [a,e]=await top();expect(e).toBe(40);expect(Math.abs(a-e)).toBeLessThanOrEqual(1);
  });

  test('touch gestures reach the tracks',async({page})=>{
    await open(page);
    const css=(sel:string)=>page.locator(sel).first().evaluate(e=>getComputedStyle(e).touchAction);
    expect(await css('.ak-body')).toBe('pan-y');
    for(const s of ['.ak-ruler','.ak-edge','.ak-grip'])expect(await css(s)).toBe('none');
    const b=await box(track(page,'Genes').locator('.ak-body')),y=b.y+b.height/2;
    const fire=(type:string,id:number,x:number)=>page.evaluate(([t,i,cx,cy])=>{
      const el=document.elementFromPoint(cx as number,cy as number)!;
      el.dispatchEvent(new PointerEvent(t as string,{pointerId:i as number,pointerType:'touch',isPrimary:i===1,clientX:cx as number,clientY:cy as number,button:0,buttons:t==='pointerup'?0:1,bubbles:true,cancelable:true}));
    },[type,id,x,y]);
    const v0=await locus(page);
    await fire('pointerdown',1,b.x+300);await fire('pointermove',1,b.x+250);await fire('pointermove',1,b.x+200);await fire('pointerup',1,b.x+200);
    const v1=await locus(page);expect(v1.start).toBeGreaterThan(v0.start+200);expect(span(v1)).toBe(span(v0));
    expect(await page.evaluate(()=>window.scrollX)).toBe(0);
    // spread: 2 pointers 100 px apart move to 200 px apart
    const m=b.x+b.width/2;
    await fire('pointerdown',1,m-50);await fire('pointerdown',2,m+50);
    await fire('pointermove',1,m-75);await fire('pointermove',2,m+75);await fire('pointermove',1,m-100);await fire('pointermove',2,m+100);
    await fire('pointerup',2,m+100);await fire('pointerup',1,m-100);
    const v2=await locus(page);expect(span(v2)/span(v1)).toBeGreaterThan(0.45);expect(span(v2)/span(v1)).toBeLessThan(0.55);
    expect(await page.evaluate(()=>window.scrollX)).toBe(0);
  });

  test('every box that scrolls takes focus',async({page})=>{
    await open(page);
    await page.evaluate(async()=>{await window.browserDemo.browser!.addTrack({url:'/browser/nope.bam',name:'Broken'});});
    const err=page.locator('[role=alert]').first();await expect(err).toBeVisible();
    const code=err.locator('.ak-cmd code').first();await expect(code).toHaveAttribute('tabindex','0');
    await track(page,'Genes').focus();await page.keyboard.press('Enter');
    await expect(page.getByRole('group',{name:/^Fields of /})).toHaveAttribute('tabindex','0');
    await page.getByRole('button',{name:'Share',exact:true}).click();
    await expect(page.getByRole('group',{name:'Decoded link'})).toHaveAttribute('tabindex','0');
    for(const win of [400,700,1280]){
      await page.setViewportSize({width:win,height:800});await frames(page,3);
      const bad=await page.evaluate(()=>{
        const lg=document.querySelector('.ak-legend')!,L=lg.getBoundingClientRect(),out:string[]=[];
        if(getComputedStyle(lg).overflow!=='hidden')out.push('overflow');
        for(const s of lg.children){const r=s.getBoundingClientRect();if(!(r.left>=L.left-.5&&r.right<=L.right+.5&&r.top>=L.top-.5&&r.bottom<=L.bottom+.5)&&!(r.top>=L.bottom-.5))out.push(s.getAttribute('data-key')||'?');}
        return out;
      });
      expect(bad,`legend at ${win}`).toEqual([]);
    }
  });

  // the demo passes size 'large': its column is 184 px at 768 px and wider, and 120 px from 560 to 767 px as in compact
  for(const [w,col,pan] of [[700,120,296],[1000,184,296],[1300,184,336]] as const)test(`at ${w} px the column is ${col} px and the detail panel is ${pan} px${w===700?' over the tracks':w===1000?' in flow':''}`,async({page})=>{
    await open(page,{w,h:900});
    expect(Math.round((await box(track(page,'Genes').locator('.ak-label'))).width)).toBe(col);
    const b0=await box(track(page,'Genes').locator('.ak-body'));
    await track(page,'Genes').focus();await page.keyboard.press('Enter');
    const d=page.getByRole('complementary',{name:'Detail'});await expect(d).toBeVisible();
    expect(Math.round((await box(d)).width)).toBe(pan);
    const b1=await box(track(page,'Genes').locator('.ak-body'));
    if(w<768)expect(Math.abs(b1.width-b0.width)).toBeLessThanOrEqual(1);
    else expect(Math.abs(b0.width-b1.width-pan)).toBeLessThanOrEqual(1);
    const pos=await d.evaluate(e=>getComputedStyle(e).position);if(w<768)expect(pos).toBe('absolute');else expect(pos).not.toBe('absolute');
  });

  test('every control shows the focus ring',async({page,browserName})=>{
    // Safari tabs to buttons only with Option held
    const tab=browserName==='webkit'?'Alt+Tab':'Tab';
    await open(page,{win:1280});
    await page.getByLabel('Locus or feature name').focus();
    const seen:string[]=[];
    for(let i=0;i<60;i++){
      const r=await page.evaluate(()=>{
        const a=document.activeElement as HTMLElement|null;if(!a||!a.closest('.ak-browser'))return undefined;
        const t=a.tagName==='INPUT'&&a.closest('.ak-field')?a.closest('.ak-field')!:a,c=getComputedStyle(t);
        return {name:a.getAttribute('aria-label')||a.textContent?.slice(0,20)||a.tagName,style:c.outlineStyle,width:c.outlineWidth};
      });
      if(!r)break;
      expect(r,`stop ${i}: ${r.name}`).toMatchObject({style:'solid',width:'2px'});seen.push(r.name);
      await page.keyboard.press(tab);
    }
    expect(seen.length).toBeGreaterThan(15);
  });

  test('reduced motion removes transitions',async({page})=>{
    await page.emulateMedia({reducedMotion:'reduce'});
    await open(page);
    const d=await page.getByRole('button',{name:'Zoom in'}).evaluate(e=>getComputedStyle(e).transitionDuration);
    expect(d).toBe('0s');
    expect(await page.locator('.ak-btn').first().evaluate(e=>getComputedStyle(e).transitionDuration)).toBe('0s');
  });

  test('text is never under 11 px',async({page})=>{
    await open(page);
    const scan=()=>page.evaluate(()=>{
      const out:string[]=[];
      for(const e of document.querySelectorAll('.ak-browser *')){
        if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent!.trim()))continue;
        if(e.closest('svg'))continue;
        const c=getComputedStyle(e);if(c.display==='none')continue;
        if(parseFloat(c.fontSize)<11)out.push(`${e.tagName}.${e.className}:${c.fontSize}:${e.textContent!.slice(0,20)}`);
      }
      return out;
    });
    expect(await scan()).toEqual([]);
    await page.evaluate(async()=>{await window.browserDemo.browser!.addTrack({url:'/browser/nope.bam',name:'Broken'});});
    await track(page,'Genes').focus();await page.keyboard.press('Enter');await expect(page.getByRole('complementary',{name:'Detail'})).toBeVisible();
    expect(await scan()).toEqual([]);
    for(const [btn,name] of [['Sample A track menu','Sample A track menu'],['Tracks','Tracks'],['Share','Share this view'],['Export','Export figure']] as const){
      await page.getByRole('button',{name:btn,exact:true}).first().click();await expect(dialog(page,name)).toBeVisible();
      expect(await scan(),name).toEqual([]);await page.keyboard.press('Escape');
    }
  });
});

test.describe('the full-window demo',()=>{
  const fill=(page:Page)=>page.evaluate(()=>{
    const r=document.querySelector('.ak-browser')!.getBoundingClientRect(),d=document.documentElement;
    return {scrollY:d.scrollHeight-d.clientHeight,scrollX:d.scrollWidth-d.clientWidth,gap:d.clientHeight-r.bottom,left:r.left,right:d.clientWidth-r.right,top:r.top};
  });
  for(const [w,h] of [[1920,1080],[1280,720]] as const)test(`at ${w}x${h} the browser fills the window with no page scroll`,async({page})=>{
    await open(page,{win:w,h});
    const m=await fill(page);
    expect(m.scrollY).toBeLessThanOrEqual(0);expect(m.scrollX).toBeLessThanOrEqual(0);
    expect(m.gap).toBeGreaterThanOrEqual(0);expect(m.gap).toBeLessThanOrEqual(16);
    expect([m.left,m.right]).toEqual([8,8]);expect(m.top).toBeLessThanOrEqual(56);
    await expect(page.getByText('Synthetic data.')).toBeVisible();
  });
  test('at 1920x1080 the text is 14 px, controls are 32 px and Sample A draws 10 px read rows',async({page})=>{
    await open(page,{win:1920,h:1080});
    await expect(root(page)).toHaveAttribute('data-size','large');
    expect(await root(page).evaluate(e=>getComputedStyle(e).fontSize)).toBe('14px');
    for(const n of ['Zoom out','Zoom in','Tracks','Export','Share'])expect((await box(page.getByRole('button',{name:n,exact:true}))).height,n).toBe(32);
    expect(Math.round((await box(track(page,'Genes').locator('.ak-label'))).width)).toBe(184);
    // the read boxes of the last drawing of Sample A, read from the browser's private track list; a read's key is its number, and the coverage area and the shared columns have other keys
    const hits=await page.evaluate(()=>{const tv=(window.browserDemo.browser as unknown as {tracks:{name:string;hits:{h:number;key:string}[]}[]}).tracks.find(t=>t.name==='Sample A')!,rd=tv.hits.filter(x=>/^\d+$/.test(x.key));return {n:rd.length,h:[...new Set(rd.map(x=>x.h))]};});
    expect(hits.n).toBeGreaterThan(20);expect(hits.h).toEqual([10]);
  });
  test('Sample A takes the height a window resize leaves',async({page})=>{
    await open(page,{win:1280,h:720});
    const h0=(await box(track(page,'Sample A').locator('.ak-body'))).height;
    await page.setViewportSize({width:1280,height:900});await frames(page,4);
    await expect.poll(async()=>(await box(track(page,'Sample A').locator('.ak-body'))).height).toBe(h0+180);
    const m=await fill(page);expect(m.scrollY).toBeLessThanOrEqual(0);expect(m.gap).toBeGreaterThanOrEqual(0);expect(m.gap).toBeLessThanOrEqual(16);
  });
  // toBeVisible passes for text an ancestor's overflow cuts, so the text box is compared with each clipping ancestor; below 480 px the header wraps
  for(const w of [400,1280,1920])test(`at ${w} px "Synthetic data." shows whole and the file list stays on screen`,async({page})=>{
    await open(page,{win:w,h:800});
    await expect(page.getByText('Synthetic data.',{exact:true})).toBeVisible();
    const m=await page.evaluate(()=>{
      const t=[...document.querySelectorAll('.head *')].find(e=>e.textContent==='Synthetic data.')!,g=document.createRange();g.selectNodeContents(t);const r=g.getBoundingClientRect();
      let cut=false;for(let p=t.parentElement;p;p=p.parentElement){const q=p.getBoundingClientRect();if(getComputedStyle(p).overflowX!=='visible'&&(r.left<q.left-0.5||r.right>q.right+0.5))cut=true;}
      const d=document.documentElement,h=document.querySelector('.head')!;
      return {cut,w:r.width,right:r.right,win:d.clientWidth,head:h.scrollWidth-h.clientWidth,page:d.scrollWidth-d.clientWidth};
    });
    expect(m.cut).toBe(false);expect(m.w).toBeGreaterThan(60);expect(m.right).toBeLessThanOrEqual(m.win);expect(m.head).toBeLessThanOrEqual(0);expect(m.page).toBeLessThanOrEqual(0);
    await page.locator('.files-box summary').click();
    const f=await box(page.locator('.files'));expect(f.x).toBeGreaterThanOrEqual(0);expect(f.x+f.width).toBeLessThanOrEqual(w);
  });
  // large mode gives the legend two lines, so no item is left out at 1280 px
  for(const [w,h] of [[1920,1080],[1280,720]] as const)test(`at ${w}x${h} every legend item shows`,async({page})=>{
    await open(page,{win:w,h});
    const m=await page.locator('.ak-legend').evaluate(e=>{const r=e.getBoundingClientRect();return {n:e.children.length,cut:[...e.children].filter(c=>{const q=c.getBoundingClientRect();return q.bottom>r.bottom+0.5||q.right>r.right+0.5;}).map(c=>c.textContent)};});
    expect(m.n).toBeGreaterThan(10);expect(m.cut).toEqual([]);
  });
  // the pointer position keeps the box of chr1:40,000, so neither a short position, a long one nor pointerleave moves the legend
  test('the legend keeps its width with the pointer over Sample A at 2 and 4 digit positions and after pointerleave',async({page})=>{
    await open(page,{win:1920,h:1080});
    const pos=page.locator('[data-pos]'),w=()=>page.locator('.ak-legend').evaluate(e=>e.getBoundingClientRect().width);
    const w0=await w(),p0=(await box(pos)).width,b=await box(track(page,'Sample A').locator('.ak-body'));
    expect(p0).toBeGreaterThan(40);
    for(const [x,re] of [[b.x+3,/^chr1:\d{1,2}$/],[b.x+b.width-3,/^chr1:5,\d{3}$/]] as const){
      await page.mouse.move(x,b.y+b.height/2);await expect(pos).toHaveText(re);
      expect(await w()).toBe(w0);expect((await box(pos)).width).toBe(p0);
    }
    await page.mouse.move(b.x+b.width/2,4);await expect(pos).toHaveText('');
    expect(await w()).toBe(w0);expect((await box(pos)).width).toBe(p0);
  });
});

test.describe('regions side by side and the ideogram',()=>{
  const heads=(page:Page)=>page.locator('[data-regions] > *');
  const svgOf=(page:Page)=>page.evaluate(()=>window.browserDemo.browser!.exportSvg());
  const three=async(page:Page)=>{await open(page);const f=page.getByLabel('Locus or feature name');await f.fill('chr1:1-6,000 chr2:1-6,000 chr1:50,001-56,000');await f.press('Enter');await expect(heads(page)).toHaveCount(3);await settle(page);await frames(page);};
  test('3 loci in the locus field give 3 header cells',async({page})=>{
    await three(page);
    expect((await page.evaluate(()=>window.browserDemo.browser!.getLoci())).map(l=>l.contig)).toEqual(['chr1','chr2','chr1']);
  });
  test('a drag in column 2 moves only region 2, and closing it leaves 2 cells',async({page})=>{
    await three(page);
    const before=await page.evaluate(()=>window.browserDemo.browser!.getLoci());
    const cv=await box(track(page,'Genes').locator('canvas').first());
    const x=cv.x+cv.width/2;
    await page.mouse.move(x,cv.y+cv.height/2);await page.mouse.down();await page.mouse.move(x-120,cv.y+cv.height/2,{steps:8});await page.mouse.up();await frames(page);
    const after=await page.evaluate(()=>window.browserDemo.browser!.getLoci());
    expect(after[0]).toEqual(before[0]);expect(after[2]).toEqual(before[2]);expect(after[1].start).not.toBe(before[1].start);
    await page.getByRole('button',{name:'Close region 2',exact:true}).click();
    await expect(heads(page)).toHaveCount(2);
    expect((await page.evaluate(()=>window.browserDemo.browser!.getLoci())).map(l=>l.contig)).toEqual(['chr1','chr1']);
  });
  test('the Two regions link opens 2 regions',async({page})=>{
    await open(page);await page.getByRole('link',{name:'Two regions'}).click();
    await expect(heads(page)).toHaveCount(2);
    expect((await page.evaluate(()=>window.browserDemo.browser!.getLoci())).map(l=>l.contig)).toEqual(['chr1','chr2']);
  });
  test('the SVG export has 1 ruler group per region and the ideogram bands',async({page})=>{
    await three(page);await page.getByRole('button',{name:'Close region 3',exact:true}).click();await expect(heads(page)).toHaveCount(2);await settle(page);
    const svg=await svgOf(page);
    expect((svg.match(/data-part="ruler"/g)??[]).length).toBe(2);
    const rects=svg.match(/<rect [^>]*fill="#44566b"[^>]*>/g)??[];
    expect(rects.length).toBeGreaterThan(4);
  });
  test('the ideogram draws in the overview of 1 region',async({page})=>{
    await open(page);
    const band=await page.evaluate(()=>getComputedStyle(document.querySelector('.ak-browser')!).getPropertyValue('--ak-band').trim());
    // The bands arrive after start-up: poll the export, as a single read can run before them.
    await expect.poll(async()=>((await svgOf(page)).match(new RegExp(`<rect [^>]*fill="${band}"[^>]*>`,'g'))??[]).length,{timeout:10000}).toBeGreaterThanOrEqual(4);
    expect(((await svgOf(page)).match(/data-part="ruler"/g)??[]).length).toBe(1);
  });
  test('axe finds no violation with the header row shown',async({page})=>{
    await three(page);await audit(page);
  });
});

test.describe('a touch context',()=>{
  test.use({hasTouch:true});
  test('gets 44 px controls, hides the edges and opens the track menu on a tap',async({page})=>{
    await open(page,{w:700,h:900});
    await page.locator('.ak-ruler').first().tap();
    await expect(root(page)).toHaveAttribute('data-pointer','coarse');
    const bs=await page.locator('[role=toolbar] button').all();
    for(const b of bs){if(!await b.isVisible())continue;const r=await box(b);expect(r.height,await b.getAttribute('aria-label')||'').toBe(44);if(await b.getAttribute('aria-label')==='Zoom presets')expect(r.width).toBeGreaterThanOrEqual(44);else expect(r.width).toBe(44);}
    for(const s of ['.ak-edge','.ak-grip'])for(const e of await page.locator(s).all())await expect(e).toBeHidden();
    await track(page,'Genes').locator('.ak-label').tap();
    await expect(dialog(page,'Genes track menu')).toBeVisible();
  });
});

test.describe('styles of the host page',()=>{
  const bootstrap='code{font-size:.875em;color:#d63384;word-wrap:break-word}kbd{padding:.1875rem .375rem;color:#fff;background-color:#212529;border-radius:.25rem}label{display:inline-block;margin-bottom:.5rem}pre{margin-bottom:1rem;overflow:auto;font-size:.875em}a{color:#0d6efd}';
  const rules='button{border:3px solid red;border-radius:0}h2{font-size:40px}*{box-sizing:content-box}.i{fill:red}';
  const shot=async(page:Page,css?:string)=>{
    if(css)await page.addInitScript(c=>{const add=()=>{const s=document.createElement('style');s.textContent=c;document.head.append(s);};if(document.head)add();else document.addEventListener('DOMContentLoaded',add);},css);
    await open(page,{w:1100,h:900});
    // pinned to the corner of the window: host rules change the page above the root (h1 size, margins), and a root on a fractional pixel anti-aliases its rounded corners differently
    await page.evaluate(()=>{document.getElementById('browser')!.style.cssText='position:fixed;left:0;top:0;width:1100px;margin:0;z-index:9';});
    await page.waitForTimeout(400);await frames(page,3);
    await page.mouse.move(2,2);await page.evaluate(()=>(document.activeElement as HTMLElement|null)?.blur());await frames(page,3);
    if(css)expect(await page.evaluate(()=>{const c=getComputedStyle(document.querySelector('main a')!),h=getComputedStyle(document.querySelector('h1')!);return [c.color,h.fontSize===getComputedStyle(document.body).fontSize];}),'the host rules apply to the page').toEqual(css.includes('#0d6efd')?['rgb(13, 110, 253)',false]:[expect.any(String),true]);
    return root(page).screenshot({animations:'disabled'});
  };
  for(const [name,extra] of [['Tailwind Preflight and the generic rules',''],['the Bootstrap 5.3 reboot',bootstrap]] as const)test(`host styles do not leak in: ${name}`,async({browser})=>{
    const mk=async(css?:string)=>{const c=await browser.newContext({viewport:{width:1280,height:900}});const p=await c.newPage();const b=await shot(p,css);await c.close();return b;};
    const plain=await mk();
    const css=(extra?extra:readFileSync('node_modules/tailwindcss/preflight.css','utf8')+rules);
    const styled=await mk(css);
    expect(styled.equals(plain)).toBe(true);
  });

  test('a host override restyles the browser',async({page})=>{
    await open(page);
    await page.evaluate(()=>{
      const s=document.createElement('style');s.textContent='.host .ak-browser{--ak-accent:#7a2fc0}.host .ak-browser[data-theme=dark]{--ak-accent:#c9a2f5}';
      document.head.prepend(s);document.getElementById('browser')!.classList.add('host');
    });
    const add=async(theme:string)=>{
      await page.evaluate(t=>{document.querySelector<HTMLElement>('.ak-browser')!.dataset.theme=t;},theme);
      await page.getByRole('button',{name:'Tracks',exact:true}).click();
      const c=await dialog(page,'Tracks').getByRole('button',{name:'Add',exact:true}).evaluate(e=>getComputedStyle(e).backgroundColor);
      await page.keyboard.press('Escape');return c;
    };
    expect(await add('light')).toBe('rgb(122, 47, 192)');
    expect(await add('dark')).toBe('rgb(201, 162, 245)');
  });

  test('a rule on :root alone leaves the accent',async({page})=>{
    await open(page);
    await page.evaluate(()=>{const s=document.createElement('style');s.textContent=':root{--ak-accent:#7a2fc0}';document.head.prepend(s);document.querySelector<HTMLElement>('.ak-browser')!.dataset.theme='light';});
    await page.getByRole('button',{name:'Tracks',exact:true}).click();
    expect(await dialog(page,'Tracks').getByRole('button',{name:'Add',exact:true}).evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgb(36, 99, 166)');
  });
});

test.describe('content security policy',()=>{
  const serve=async(page:Page,csp:string,pattern:string)=>{
    await page.route(pattern,async r=>{const res=await r.fetch();await r.fulfill({response:res,headers:{...res.headers(),'content-security-policy':csp}});});
  };
  test("the ESM worker loads under worker-src 'self'",async({page})=>{
    const msgs:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});
    await serve(page,"worker-src 'self'",`**${URL_}`);
    const w=page.waitForEvent('worker');
    await open(page);
    const worker=await w;expect(worker.url()).toContain('browser-worker');
    expect(page.workers().length).toBeGreaterThan(0);expect(msgs).toEqual([]);
    expect(await page.evaluate(()=>window.browserDemo.error)).toBeUndefined();
  });

  const global_='packages/genome-browser/dist/genome-browser.global.js';
  test('the global file loads its inlined worker under worker-src blob:',async({page})=>{
    test.skip(!existsSync(global_),'run npm run build first: the global file is not built');
    const msgs:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});
    await page.route('**/csp/global.js',r=>r.fulfill({contentType:'text/javascript',body:readFileSync(global_,'utf8')}));
    await page.route('**/csp/index.html',r=>r.fulfill({contentType:'text/html',headers:{'content-security-policy':'worker-src blob:'},body:'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>csp</title></head><body><div id="b"></div><script src="/csp/global.js"></script><script>MsaBrowser.createBrowser(document.getElementById("b"),{assembly:{sequence:"/browser/ref.2bit"},tracks:["/browser/genes.gff3.bgz"],locus:"chr1:1-6000"}).then(function(b){window.gb=b},function(e){window.gbError=String(e)})</script></body></html>'}));
    const w=page.waitForEvent('worker');
    await page.goto('/csp/index.html');
    const worker=await w;expect(worker.url()).toMatch(/^blob:/);
    await page.waitForFunction(()=>(window as any).gb||(window as any).gbError);
    expect(await page.evaluate(()=>(window as any).gbError)).toBeUndefined();
    await expect(page.locator('.ak-track [data-sub]').last()).toContainText('GFF3');
    const js:string[]=[];page.on('request',r=>{if(/\.js(\?|$)/.test(r.url()))js.push(r.url());});await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(dialog(page,'Tracks')).toBeVisible();expect(js.filter(u=>!u.endsWith('/csp/global.js'))).toEqual([]);
    expect(msgs).toEqual([]);
  });

  const dist='packages/genome-browser/dist',built=existsSync(dist+'/index.js');
  /** Serves the built package from /csp/dist/ with a one-feature BED, under the header `csp` on the page only. `cfg` is the `createBrowser` options as JS source. */
  const distPage=async(page:Page,csp:string,cfg="{worker:false,assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/genes.bed',name:'Genes'}],locus:'chr1:1-1000'}")=>{
    await page.route('**/csp/dist/*',r=>{
      const n=new URL(r.request().url()).pathname.split('/').pop()!;
      if(!/^[\w.-]+\.(js|css)$/.test(n)||!existsSync(`${dist}/${n}`))return r.abort();
      return r.fulfill({contentType:n.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(`${dist}/${n}`,'utf8')});
    });
    await page.route('**/csp/sizes',r=>r.fulfill({contentType:'text/plain',body:'chr1\t10000\n'}));
    await page.route('**/csp/genes.bed',r=>r.fulfill({contentType:'text/plain',body:'chr1\t100\t900\tg1\n'}));
    await page.route('**/csp/boot.js',r=>r.fulfill({contentType:'text/javascript',body:`import {createBrowser,BrowserTrackError} from './dist/index.js';window.errs=[];window.errx=[];createBrowser(document.getElementById('b'),${cfg}).then(b=>{b.on('error',e=>{window.errs.push(e.message);window.errx.push({name:e.name,code:e.code,inst:e instanceof BrowserTrackError});});window.gb=b;},e=>{window.gbError=String(e);});`}));
    await page.route('**/csp/index.html',r=>r.fulfill({contentType:'text/html',headers:{'content-security-policy':csp},body:'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>csp</title><link rel=stylesheet href=/csp/dist/style.css></head><body><div id=b></div><script type=module src=/csp/boot.js></script></body></html>'}));
  };
  test("every lazy panel opens from dist under script-src 'self'",async({page})=>{
    test.skip(!built,'run npm run build first: dist is not built');
    const msgs:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});
    await distPage(page,"script-src 'self'; worker-src 'self'");await page.goto('/csp/index.html');await page.waitForFunction(()=>(window as any).gb);
    for(const [name,label] of [['Tracks','Tracks'],['Export','Export figure'],['Genes track menu','Genes track menu']]){await page.getByRole('button',{name,exact:true}).click();await expect(dialog(page,label)).toBeVisible();await page.keyboard.press('Escape');}
    await track(page,'Genes').focus();await page.keyboard.press('Enter');await expect(page.getByRole('complementary',{name:'Detail'})).toBeVisible();expect(msgs).toEqual([]);
  });
  test('an aborted chunk gives one panelLoad error and the status line, and the next click shows the same error again',async({page})=>{
    test.skip(!built,'run npm run build first: dist is not built');
    await distPage(page,"script-src 'self'; worker-src 'self'");await page.goto('/csp/index.html');await page.waitForFunction(()=>(window as any).gb);
    await page.route('**/csp/dist/selector-*.js',r=>r.abort());
    await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(page.locator('.ak-sr')).toHaveText('Track selector could not load. Reload the page to try again.');await expect(page.locator('[id^=ak-locus-][aria-live=polite]')).toHaveText('Track selector could not load. Reload the page to try again.');
    expect(await page.evaluate(()=>(window as any).errs)).toHaveLength(1);
    await page.unroute('**/csp/dist/selector-*.js');
    await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as any).errs.length)).toBe(2);
    await expect(dialog(page,'Tracks')).toHaveCount(0);
  });
  const strict="script-src 'self'; worker-src 'self'";
  for(const [name,cfg,sub] of [
    ['a routed one-feature BED',"{assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/genes.bed',name:'Genes'}],locus:'chr1:1-1000'}",'BED'],
    ['the dev-server GFF3',"{assembly:{sequence:'/browser/ref.2bit'},tracks:['/browser/genes.gff3.bgz'],locus:'chr1:1-6000'}",'GFF3'],
  ] as const)test(`the minified worker from dist draws ${name} and a lazy panel opens`,async({page})=>{
    test.skip(!built,'run npm run build first: dist is not built');
    const msgs:string[]=[],perr:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});page.on('pageerror',e=>perr.push(e.message));
    await distPage(page,strict,cfg);const w=page.waitForEvent('worker');await page.goto('/csp/index.html');expect((await w).url()).toContain('browser-worker');
    await page.waitForFunction(()=>(window as any).gb||(window as any).gbError);expect(await page.evaluate(()=>(window as any).gbError)).toBeUndefined();
    await expect(page.locator('.ak-track [data-sub]').last()).toContainText(new RegExp(`${sub}.*[1-9][\\d,]* in view`));
    await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(dialog(page,'Tracks')).toBeVisible();
    expect(await page.evaluate(()=>(window as any).errs)).toEqual([]);expect(msgs).toEqual([]);expect(perr).toEqual([]);
  });
  test('a file that answers 404 to the minified worker reaches the page as a BrowserTrackError of code http',async({page})=>{
    test.skip(!built,'run npm run build first: dist is not built');
    await page.route('**/csp/missing.bed',r=>r.fulfill({status:404,contentType:'text/plain',body:''}));
    await distPage(page,strict,"{assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/missing.bed',name:'Gone'}],locus:'chr1:1-1000'}");
    const w=page.waitForEvent('worker');await page.goto('/csp/index.html');expect((await w).url()).toContain('browser-worker');
    await expect.poll(()=>page.evaluate(()=>(window as any).errx.length)).toBeGreaterThan(0);
    const x=await page.evaluate(()=>(window as any).errx);expect(x[0]).toEqual({name:'BrowserTrackError',code:'http',inst:true});expect(x.every((e:{inst:boolean})=>e.inst)).toBe(true);
    expect(await page.evaluate(()=>(window as any).errs[0])).toMatch(/^Request failed \(404\): /);
  });
});

test.describe('regions in columns',()=>{
  // Every region spans chr1, wider than the 30 kb reads window, so Sample A shows `Zoom in to see reads` with its button in each column.
  for(const [n,w] of [[4,870],[8,1180]])test(`at ${n} regions each message of Sample A stays inside its column`,async({page})=>{
    await open(page,{w});
    await page.evaluate(k=>window.browserDemo.browser!.setLoci(Array.from({length:k},()=>'chr1:1-40,000')),n);
    const msgs=track(page,'Sample A').locator('.ak-msg');await expect(msgs).toHaveCount(n);await frames(page);
    const got=await track(page,'Sample A').evaluate(t=>{
      const body=t.querySelector('.ak-body')!.getBoundingClientRect();
      const ms=[...t.querySelectorAll<HTMLElement>('.ak-msg')].sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left);
      return {body:body.width,cols:ms.map((m,i)=>{
        const r=m.getBoundingClientRect(),title=m.firstElementChild!.getBoundingClientRect(),next=ms[i+1]?.getBoundingClientRect(),y=r.top+r.height/2;
        // The 8 px gap right of the column, and the first 4 px of the next column: a hit there must not belong to this message.
        const over=next?[r.right+4,next.left+4].some(x=>m.contains(document.elementFromPoint(x,y))):false;
        return {text:m.firstElementChild!.textContent,left:r.left-body.left,width:r.width,clip:getComputedStyle(m).overflow,title:title.right<=r.right+.5,over};
      })};
    });
    // Whole pixels: W is the ruler's clientWidth (an integer), every column is cw wide but the last, which takes the rest.
    const W=Math.round(got.body),cw=Math.floor((W-8*(n-1))/n);
    expect(got.cols).toHaveLength(n);
    got.cols.forEach((c,i)=>{
      expect(c.text).toBe('Zoom in to see reads');
      const left=i*(cw+8);
      expect(Math.abs(c.left-left)).toBeLessThanOrEqual(.5);expect(Math.abs(c.width-(i===n-1?W-left:cw))).toBeLessThanOrEqual(.5);
      expect({title:c.title,over:c.over,clip:c.clip}).toEqual({title:true,over:false,clip:'hidden'});
    });
  });
});

test.describe('release 3c in the demo',()=>{
  /** 2,000 lines of 10 bp from `start` on `contig`, value sin(i/37+k)*10, or `v` when given. */
  const bgText=(contig:string,start:number,k:number,v?:number)=>Array.from({length:2000},(_,i)=>`${contig}\t${start+i*10}\t${start+i*10+10}\t${v??Math.sin(i/37+k)*10}`).join('\n')+'\n';
  const addMulti=async(page:Page,n:number,o:{layout?:'overlay'|'stacked'|'heatmap';min?:number;max?:number;values?:number[]}={})=>{
    const l=await locus(page);
    await page.evaluate(async([c,start,k,o,text])=>{
      const sources=Array.from({length:k},(_,i)=>({text:text[i],format:'bedgraph' as const,name:`s${i+1}`}));
      await window.browserDemo.browser!.addTrack({name:'Multi',sources,...o});
    },[l.contig,Math.max(l.start-1,0),n,{layout:o.layout,min:o.min,max:o.max},Array.from({length:n},(_,i)=>bgText(l.contig,Math.max(l.start-1,0),i,o.values?.[i]))] as const);
  };
  const mt=(page:Page)=>page.getByRole('group',{name:/^Multi track, 10 sources|^Multi track, 2 sources/});
  const bodyH=(page:Page)=>mt(page).locator('.ak-body').evaluate(e=>e.getBoundingClientRect().height);
  const pick=async(page:Page,name:string)=>{await page.getByRole('button',{name:'Multi track menu'}).click();const m=dialog(page,'Multi track menu');await expect(m).toBeVisible();await m.getByRole('radio',{name,exact:true}).click();await page.keyboard.press('Escape');await expect(m).toBeHidden();await frames(page);};
  test('10 text sources switch layouts, show 10 tip lines and read out on Enter',async({page})=>{
    await open(page);await addMulti(page,10);await settle(page,7);
    await pick(page,'Stacked');await expect.poll(()=>bodyH(page)).toBe(450);
    await pick(page,'Heatmap');await expect.poll(()=>bodyH(page)).toBe(75);
    await pick(page,'Overlay');await expect.poll(()=>bodyH(page)).toBe(72);
    const b=await box(mt(page).locator('canvas').first());
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await expect(page.locator('.ak-tip [data-read] > div')).toHaveCount(10);
    await mt(page).focus();await page.keyboard.press('Enter');
    const t=(await page.locator('[aria-live=polite]').allTextContents()).find(x=>x.startsWith('Multi at '))!;
    expect(t).toBeTruthy();expect(t.split(', ')).toHaveLength(10);
  });
  test('heatmap canvas pixels of 2 rows read back within 2 per channel of the ramp',async({page})=>{
    await open(page);await addMulti(page,2,{layout:'heatmap',min:-10,max:10,values:[10,-5]});await settle(page,7);await frames(page,4);
    const r=await page.evaluate(()=>{
      const root=document.querySelector('.ak-browser')!,css=getComputedStyle(root),hex=(n:string)=>{const v=css.getPropertyValue(n).trim(),x=v.startsWith('#')?v.slice(1):'';return x.length===3?[...x].map(c=>parseInt(c+c,16)):[0,2,4].map(i=>parseInt(x.slice(i,i+2),16));};
      const c=document.querySelector<HTMLCanvasElement>('.ak-track[aria-label^="Multi track"] canvas')!,g=c.getContext('2d')!,dpr=devicePixelRatio,h=document.querySelector('.ak-track[aria-label^="Multi track"] .ak-body')!.getBoundingClientRect().height;
      const at=(k:number)=>[...g.getImageData(Math.floor(c.width/2),Math.floor((k+0.5)*h/2*dpr),1,1).data];
      return {px:[at(0),at(1)],pos:hex('--ak-signal-pos'),neg:hex('--ak-signal-neg'),bg:hex('--ak-bg')};
    });
    const over=(f:number[],a:number)=>f.map((x,i)=>x*a+r.bg[i]*(1-a));
    const rows=[over(r.pos,1),over(r.neg,128/255)];
    r.px.forEach((p,k)=>{const a=p[3]/255,got=[0,1,2].map(i=>p[i]*a+r.bg[i]*(1-a));got.forEach((x,i)=>expect(Math.abs(x-rows[k][i])).toBeLessThanOrEqual(2));});
  });
  test('axe finds no violation with a multi-signal track, its menu and the tip open',async({page})=>{
    await open(page);await addMulti(page,10);await settle(page,7);
    await mt(page).scrollIntoViewIfNeeded();const b=await box(mt(page).locator('canvas').first());
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await expect(page.locator('.ak-tip [data-read] > div')).toHaveCount(10);
    await page.getByRole('button',{name:'Multi track menu'}).click();await expect(dialog(page,'Multi track menu')).toBeVisible();
    await audit(page);
  });
});
