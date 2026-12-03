import AxeBuilder from '@axe-core/playwright';
import {test,expect,type Page} from '@playwright/test';
import type {GenomeViewer} from '../src/genome/viewer';
declare global {interface Window {genomeDemo:{viewer:GenomeViewer}}}
const audit=async(page:Page)=>{
  const r=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(r.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
};
const ready=async(page:Page)=>{await page.goto('/examples/genome/');await expect(page.locator('.ak-genome canvas').first()).toBeVisible();await page.waitForFunction(()=>!!window.genomeDemo?.viewer.getCohort());};
test('gene jump, sort, cell click and TSV download',async({page})=>{
  await ready(page);
  const gene=page.getByLabel('Gene symbols'),sym=await page.evaluate(()=>window.genomeDemo.viewer.getCohort()!.columns.find(c=>c.gene)!.gene!);
  await gene.fill(sym.toLowerCase());await gene.press('Enter');
  await expect.poll(()=>page.evaluate(()=>window.genomeDemo.viewer.getState().genes)).toEqual([sym]);
  await gene.blur(); // WebKit keeps the datalist suggestion popup open after Enter, and that popup takes the next click
  await page.getByRole('combobox',{name:'Sort samples'}).click();await page.getByRole('option',{name:'Mean depth'}).click();
  await expect.poll(()=>page.evaluate(()=>window.genomeDemo.viewer.getState().sort)).toBe('mean');
  const m=page.locator('.ak-genome [role=img]');await m.click({position:{x:6,y:6}});
  await expect(page.getByRole('region',{name:'Cell details'})).toContainText('Mean depth');
  const dl=page.waitForEvent('download');await page.getByRole('button',{name:'TSV'}).click();
  expect((await dl).suggestedFilename()).toBe('genome-matrix.tsv');
});
test('the detail panel starts with a placeholder',async({page})=>{
  await ready(page);const d=page.getByRole('region',{name:'Cell details'});await expect(d).toBeVisible();await expect(d).toContainText('Click a cell in the matrix.');
});
test('variant mode shows genotype colors and the page passes axe',async({page})=>{
  await ready(page);
  const sym=await page.evaluate(()=>window.genomeDemo.viewer.getCohort()!.columns.find(c=>c.gene)!.gene!);
  await page.getByLabel('Gene symbols').fill(sym);await page.getByLabel('Gene symbols').press('Enter');
  const vb=page.getByRole('button',{name:'Variants'});await expect(vb).toBeEnabled();await vb.click();await expect(vb).toHaveAttribute('aria-pressed','true');
  await expect.poll(()=>page.evaluate(()=>window.genomeDemo.viewer.getState().mode)).toBe('variant');
  await page.locator('.ak-genome [role=img]').click({position:{x:6,y:6}});
  await expect(page.getByRole('region',{name:'Cell details'})).toContainText('GT');
  await audit(page);
});
