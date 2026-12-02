import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import type { SyntenyViewer } from '../src/synteny/viewer';
import type { AlignmentViewer } from '../src/viewer';
declare global { interface Window { syntenyDemo: { viewer: SyntenyViewer; msa: AlignmentViewer } } }
const audit = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
};
const ready = async (page: Page) => { await page.goto('/examples/synteny/'); await expect(page.locator('.ak-synteny canvas').first()).toBeVisible(); await page.waitForFunction(() => !!window.syntenyDemo?.viewer.getInfo()); };
const state = (page: Page) => page.evaluate(() => window.syntenyDemo.viewer.getState());
const main = (page: Page) => page.locator('.ak-synteny-main');
test('keys zoom, flip and reset', async ({ page }) => {
  await ready(page); const s0 = await state(page), span0 = s0.end - s0.start;
  await main(page).focus(); await page.keyboard.press('+'); await expect.poll(async () => { const s = await state(page); return s.end - s.start; }).toBeLessThan(span0);
  await page.keyboard.press('Home'); await expect.poll(async () => { const s = await state(page); return s.end - s.start; }).toBe(span0);
  await page.keyboard.press('f'); await expect.poll(async () => (await state(page)).flipped.length).toBe(1);
});
test('invert toggles from the toolbar', async ({ page }) => {
  await ready(page); const b = page.getByRole('button', { name: 'Invert' }); await b.click(); await expect(b).toHaveAttribute('aria-pressed', 'true'); expect((await state(page)).inverted).toBe(true);
});
test('the dot plot brush moves the window', async ({ page }) => {
  await ready(page); const dp = page.locator('.ak-synteny canvas').last(), b = (await dp.boundingBox())!, before = await state(page);
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.5); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.5); await page.mouse.up();
  await expect.poll(async () => { const s = await state(page); return `${s.target}:${s.start}-${s.end}`; }).not.toBe(`${before.target}:${before.start}-${before.end}`);
});
test('a click shows details and Open alignment shows a 2-row alignment', async ({ page }) => {
  await ready(page); await main(page).focus(); await page.keyboard.press('Enter');
  const d = page.getByRole('region', { name: 'Alignment details' }); await expect(d).toContainText('Identity');
  const o = d.getByRole('button', { name: 'Open alignment' }); await expect(o).toBeEnabled(); await o.click();
  await expect.poll(() => page.evaluate(() => window.syntenyDemo.msa.getAlignment()?.rows.length)).toBe(2);
});
test('the SVG download is named for the view', async ({ page }) => {
  await ready(page); const dl = page.waitForEvent('download'); await page.locator('.ak-synteny').getByRole('combobox', { name: 'Export', exact: true }).click(); await page.getByRole('option', { name: 'SVG' }).click();
  expect((await dl).suggestedFilename()).toMatch(/^synteny_.+_\d+-\d+\.svg$/);
});
for (const scheme of ['light', 'dark'] as const) test(`axe finds nothing in ${scheme}`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme }); await ready(page); await audit(page);
});
