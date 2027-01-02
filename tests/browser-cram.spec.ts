import {hicFile} from './hic-fixture';
import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { build } from 'vite';
import type { createBrowser, GenomeBrowser } from '../src/genome-browser';

declare global {
  interface Window {
    cramMount: typeof createBrowser;
    cramView: GenomeBrowser;
    MsaBrowser: {createBrowser: typeof createBrowser};
  }
}

const base = '/nested/consumer/', fixtures = 'tests/fixtures/browser/';
let dir: string, server: Server, origin: string;
const traffic: string[] = [], files = new Map<string, Buffer>();
const shell = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><input type="file" multiple><main></main>';
const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

test.beforeAll(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'ak-cram-browser-')));
  const pkg = join(dir, 'node_modules/@nuin/genome-browser'), site = join(dir, 'dist');
  const [{filename}] = JSON.parse(execFileSync('npm', [
    'pack', '--offline', '--no-update-notifier', '--ignore-scripts', '--json',
    '--cache', join(dir, 'cache'), '--logs-dir', join(dir, 'logs'), '--pack-destination', dir,
  ], {cwd: 'packages/genome-browser', encoding: 'utf8'}));
  await mkdir(pkg, {recursive: true});
  execFileSync('tar', ['-xzf', join(dir, filename), '--strip-components=1', '-C', pkg]);
  // Build the consumer from the tarball. The checkout's Vite aliases and source
  // tree must never rescue a missing worker or a misplaced dynamic import.
  await writeFile(join(dir, 'index.html'), shell + '<script type="module" src="./main.js"></script>');
  await writeFile(join(dir, 'main.js'), "import {createBrowser} from '@nuin/genome-browser';import '@nuin/genome-browser/style.css';window.cramMount=createBrowser;");
  await build({configFile: false, root: dir, base, logLevel: 'warn'});
  await cp(join(pkg, 'dist'), join(site, 'packed'), {recursive: true});
  const html = shell + '<link rel="stylesheet" href="./packed/style.css">';
  await writeFile(join(site, 'esm.html'), html + '<script type="module" src="./esm.js"></script>');
  await writeFile(join(site, 'esm.js'), "import {createBrowser} from './packed/index.js';window.cramMount=createBrowser;");
  await writeFile(join(site, 'global.html'), html + '<script src="./packed/genome-browser.global.js"></script>');

  // Count requests at the server to include module imports from workers in both engines.
  for (const f of await readdir(site, {recursive: true})) if (mime[extname(f)]) files.set(base + f, await readFile(join(site, f)));
  server = createServer((req, res) => {
    const path = req.url!;
    traffic.push(path);
    const file = files.get(path);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, {
      'content-type': mime[extname(path)],
      'content-security-policy': "script-src 'self'; worker-src 'self' blob:; connect-src 'self' blob: https://reference.invalid",
    }).end(file);
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Missing test server port');
  origin = 'http://127.0.0.1:' + addr.port;
});

test.afterAll(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  if (dir) await rm(dir, {recursive: true, force: true});
});

for (const pageName of ['esm', 'global', 'index']) for (const worker of [true, false]) {
  test(`local CRAM and Hi-C in packed ${pageName === 'index' ? 'Vite' : pageName} on ${worker ? 'worker' : 'main thread'}`, async ({page, context}) => {
    const errors: string[] = [], workers: string[] = [], unexpected: string[] = [];
    traffic.length = 0;
    page.on('worker', w => workers.push(w.url()));
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (/content security policy|violat/i.test(m.text())) errors.push(m.text()); });
    // The synthetic CRAM header names https://reference.invalid/ref.fa.
    // Trap that URI and any other external request before it can leave loopback.
    await context.route(/^https?:/, route => {
      const req = route.request();
      if (req.url().startsWith(origin + base) && req.method() === 'GET') return route.continue();
      unexpected.push(req.url());
      return route.abort();
    });
    await page.goto(origin + base + pageName + '.html');
    await page.locator('input[type=file]').setInputFiles(['ref.2bit', 'cram/reads3.1.cram', 'cram/reads3.1.cram.crai'].map(f => fixtures + f));
    await page.evaluate(async worker => {
      const files = document.querySelector('input')!.files!;
      const mount = window.cramMount ?? window.MsaBrowser.createBrowser;
      window.cramView = await mount(document.querySelector('main')!, {worker, assembly: {sequence: files[0]}, locus: 'chr1:1-500'});
    }, worker);
    const readers = () => traffic.filter(path => /\/cram(?:-[^/]+)?\.js$/i.test(path));
    expect(readers()).toEqual([]);
    await page.evaluate(async () => {
      const files = document.querySelector('input')!.files!;
      await window.cramView.addTrack({file: files[1], index: files[2], name: 'Local reads'});
    });
    const reads = page.getByRole('group', {name: 'Local reads track', exact: true});
    await expect(reads.locator('[data-sub]')).toHaveText(/CRAM, depth [1-9]/i);
    await reads.focus();
    await page.keyboard.press(']');
    await page.keyboard.press('Enter');
    const detail = page.getByRole('complementary', {name: 'Detail'});
    await expect(detail).toContainText('r1825');
    await expect(detail).toContainText('150M');
    const hicRequests=()=>traffic.filter(path=>/\/hic(?:-[^/]+)?\.js$/i.test(path));
    expect(hicRequests()).toEqual([]);
    await page.keyboard.press('Escape');
    await page.locator('input[type=file]').setInputFiles({name:'contacts.hic',mimeType:'application/octet-stream',buffer:Buffer.from(hicFile(9,{dense:true,float:true}))});
    await page.evaluate(async()=>{
      const file=document.querySelector('input')!.files![0];
      window.cramView.setLocus('chr1:1-6000');
      await window.cramView.addTrack({file,name:'Contacts'});
    });
    const map=page.getByRole('group',{name:'Contacts track',exact:true});
    await expect(map.locator('[data-sub]')).toHaveText(/Hi-C, 1,000 bp bins, max 11/);
    expect(hicRequests()).toHaveLength(pageName==='global'?0:1);
    expect(workers).toHaveLength(worker ? 1 : 0);
    if (worker) expect(workers[0]).toMatch(pageName === 'global' ? /^blob:/ : /\/browser-worker(?:-[^/]+)?\.js$/);
    expect(readers(), traffic.join('\n')).toHaveLength(pageName === 'global' ? 0 : 1);
    if (pageName === 'global') expect(traffic.filter(s => s.endsWith('.js'))).toEqual([base + 'packed/genome-browser.global.js']);
    expect(traffic.filter(s => !files.has(s))).toEqual([]);
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
