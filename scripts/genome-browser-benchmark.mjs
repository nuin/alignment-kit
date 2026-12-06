// Genome browser acceptance gates: drives dist/genome-browser.global.js in headed Chromium (headless beside it) against fixtures served with Range support.
// usage: npm run benchmark:genome-browser   (builds first; needs the tools of scripts/browser-fixtures.sh)
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, extname, normalize } from 'node:path';
import os from 'node:os';

const root = process.cwd(), data = join(root, '.bench/browser'), dist = join(root, 'packages/genome-browser/dist'), output = 'docs/genome-browser-benchmark-results.json', port = 4191;
const env = { ...process.env, PATH: `${process.env.HOME}/.local/bin:/opt/homebrew/bin:${process.env.PATH}` };
const sh = (c, a, o = {}) => execFileSync(c, a, { env, encoding: 'utf8', maxBuffer: 1 << 28, ...o });
const GATES = { decodeMs: 1000, panMs: 16, bigwigMs: 200, globalGzipKB: 200 }, PAN_MS = 5000;

// Fixtures: the generator's bench mode (100x paired reads over 30 kb, 10,000x over 2 kb) and a 250 Mb contig BigWig.
if (!existsSync(join(data, 'reads.bam'))) sh('bash', ['scripts/browser-fixtures.sh', 'bench', '.bench/browser'], { stdio: 'inherit' });
if (!existsSync(join(data, 'big.bw'))) {
  const L = 250_000_000, bin = 250, lines = [];
  let s = 12345;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let p = 0, i = 0; p < L; p += bin, i++) lines.push(`big\t${p}\t${Math.min(p + bin, L)}\t${(Math.sin(i / 400) * 3 + 5 + rnd()).toFixed(3)}`);
  writeFileSync(join(data, 'big.bedgraph'), lines.join('\n') + '\n'); writeFileSync(join(data, 'big.chrom.sizes'), `big\t${L}\n`);
  sh('bedGraphToBigWig', [join(data, 'big.bedgraph'), join(data, 'big.chrom.sizes'), join(data, 'big.bw')]);
}

// Server with Range support, one origin for the page, the built package and the data.
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const server = createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/dist/style.css"></head><body style="margin:0"><div id="host" style="width:1440px"></div><script src="/dist/genome-browser.global.js"></script></body></html>'); }
  const base = u.startsWith('/dist/') ? dist : u.startsWith('/data/') ? data : undefined;
  const f = base && normalize(join(base, u.replace(/^\/(dist|data)\//, '')));
  if (!f || !f.startsWith(base) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  const size = statSync(f).size, h = { 'accept-ranges': 'bytes', 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? '');
  if (!m) { r.writeHead(200, { ...h, 'content-length': size }); return createReadStream(f).pipe(r); }
  const a = m[1] === '' ? Math.max(0, size - +m[2]) : +m[1], b = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1);
  if (a > b || a >= size) { r.writeHead(416, { 'content-range': `bytes */${size}` }); return r.end(); }
  r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); createReadStream(f, { start: a, end: b }).pipe(r);
});
await new Promise((res, rej) => server.once('error', rej).listen(port, '127.0.0.1', res));

// In-page helpers, serialized into every page. `b.tracks` and the track fields are read straight off the built class.
function lib() {
  const frame = () => new Promise(r => requestAnimationFrame(r));
  const ready = t => !t.opening && !t.loading && !!t.data && t.last === t.data;
  const p95 = a => { a = [...a].sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)] ?? 0; };
  async function settle(t0) {
    for (;;) {
      const e = window.b.tracks.find(t => t.err); if (e) throw new Error(e.err.message);
      if (window.b.tracks.every(t => !t.shown || ready(t))) return performance.now() - t0;
      if (performance.now() - t0 > 120000) throw new Error('timeout');
      await frame();
    }
  }
  window.B = {
    async open(cfg) {
      const el = document.getElementById('host'); el.textContent = '';
      const t0 = performance.now(); window.b = await window.MsaBrowser.createBrowser(el, cfg); await frame(); return settle(t0);
    },
    async go(locus) { const t0 = performance.now(); window.b.setLocus(locus); await frame(); return settle(t0); },
    async rest() { const d = []; let l = await frame(); for (let i = 0; i < 120; i++) { const n = await frame(); d.push(n - l); l = n; } d.sort((x, y) => x - y); return d[d.length >> 1]; },
    async pan(ms, step, lo, hi) {
      const lane = window.b.lane, dts = [], work = []; let dir = 1, last = await frame(), travel = 0, at = window.b.view.start; const t0 = last;
      while (last - t0 < ms) {
        const v = window.b.view; if (v.end + step * 40 >= hi) dir = -1; if (v.start - step * 40 <= lo) dir = 1;
        const w0 = performance.now(); lane.dispatchEvent(new WheelEvent('wheel', { deltaX: dir * step, deltaY: 0, bubbles: true, cancelable: true })); work.push(performance.now() - w0);
        const n = await frame(); dts.push(n - last); last = n; travel += Math.abs(window.b.view.start - at); at = window.b.view.start;
      }
      dts.shift(); const med = [...dts].sort((x, y) => x - y)[dts.length >> 1];
      return { frames: dts.length, travelBp: Math.round(travel), p95FrameMs: p95(dts), medianFrameMs: med, maxFrameMs: Math.max(...dts), p95InputMs: p95(work) };
    },
    cov(i) { const d = window.b.tracks[i].data.cov; return { start: d.start, n: d.depth.length, depth: Array.from(d.depth) }; },
    info() { return window.b.tracks.map(t => ({ id: t.id, type: t.type, n: t.data?.batch?.n ?? t.data?.features?.length ?? t.data?.at?.start.length ?? t.data?.values?.length ?? null })); },
    destroy() { window.b?.destroy(); window.b = undefined; document.getElementById('host').textContent = ''; }
  };
}

const D = '/data/', asm = { name: 'bench', chromSizes: D + 'chrom.sizes' };
const mix = [['reads.bam', 2], ['variants.vcf.gz', 4], ['genes.gff3.gz', 3], ['genes.gtf.gz', 1], ['blocks.bed.gz', 2], ['extra.bb', 2], ['signal.bw', 3], ['signal.bedgraph.gz', 2], ['bed3.bed.gz', 1]];
const tracks20 = mix.flatMap(([f, n]) => Array.from({ length: n }, (_, i) => ({ url: D + f, id: `${f}#${i}`, name: `${f} ${i + 1}` })));
if (tracks20.length !== 20) throw new Error(`track set has ${tracks20.length} tracks`);

const depthOf = (bam, region) => {
  const m = new Map();
  for (const l of sh('samtools', ['depth', '-a', '-g', 'SECONDARY', '-d', '0', '-r', region, join(data, bam)]).split('\n')) { if (!l) continue; const [, p, d] = l.split('\t'); m.set(+p, +d); }
  return m;
};
const compare = (c, exp) => { let bad = 0, first; for (const [p, d] of exp) { const i = p - 1 - c.start, got = i >= 0 && i < c.n ? c.depth[i] : undefined; if (got !== d) { bad++; first ??= `chr1:${p} got ${got} expected ${d}`; } } return { positions: exp.size, mismatches: bad, first }; };

async function scenarios(page) {
  const out = {}, errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  // an index probe or the favicon may 404; any other missing file fails the run
  page.on('response', r => { if (r.status() === 404 && !/\.(bai|csi|tbi|crai|fai|gzi)$|favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`404 ${r.url()}`); });
  await page.addInitScript(lib); await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => !!window.MsaBrowser);
  out.refreshMs = await page.evaluate(() => window.B.rest());
  const pan = (lo, hi, step = 6) => page.evaluate(([a, b, c, d]) => window.B.pan(a, b, c, d), [PAN_MS, step, lo, hi]);
  // 100x paired reads over 30 kb: cold load, load from the page cache after a visit to chr2, pan
  let cold = await page.evaluate(c => window.B.open(c), { assembly: asm, tracks: [{ url: D + 'reads.bam', name: 'Reads 100x' }], locus: 'chr1:1-30000' });
  const warm = await page.evaluate(async () => { await window.B.go('chr2:1-12000'); return window.B.go('chr1:1-30000'); });
  const reads = await page.evaluate(() => window.B.info());
  const cov1 = await page.evaluate(() => window.B.cov(0)), cmp1 = compare(cov1, depthOf('reads.bam', 'chr1:1-30000'));
  await page.evaluate(() => window.B.go('chr1:10001-20000'));
  out.reads100x = { cold: { loadMs: cold }, decodeLayoutMs: warm, reads: reads[0].n, coverage: cmp1, pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  // 10,000x over 2 kb
  cold = await page.evaluate(c => window.B.open(c), { assembly: asm, tracks: [{ url: D + 'amp.bam', name: 'Amplicon 10,000x' }], locus: 'chr1:10001-12000' });
  const warmA = await page.evaluate(async () => { await window.B.go('chr2:1-2000'); return window.B.go('chr1:10001-12000'); });
  const readsA = await page.evaluate(() => window.B.info()), cmp2 = compare(await page.evaluate(() => window.B.cov(0)), depthOf('amp.bam', 'chr1:10001-12000'));
  await page.evaluate(() => window.B.go('chr1:10001-10600'));
  out.amplicon10000x = { cold: { loadMs: cold }, decodeLayoutMs: warmA, reads: readsA[0].n, coverage: cmp2, pan: await pan(10000, 12000, 5) };
  await page.evaluate(() => window.B.destroy());
  // 20 tracks
  cold = await page.evaluate(c => window.B.open(c), { assembly: asm, tracks: tracks20, locus: 'chr1:5001-15000' });
  await page.evaluate(() => window.scrollTo(0, 0));
  out.tracks20 = { cold: { loadMs: cold }, tracks: await page.evaluate(() => window.b.tracks.length), pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  // 250 Mb BigWig, whole contig
  cold = await page.evaluate(c => window.B.open(c), { assembly: { name: 'big', chromSizes: D + 'big.chrom.sizes' }, tracks: [{ url: D + 'big.bw', name: 'Signal 250 Mb' }], locus: 'big' });
  const warmB = await page.evaluate(async () => { await window.B.go('big:1-1000000'); return window.B.go('big'); });
  out.bigwig250Mb = { cold: { firstDrawMs: cold }, firstDrawAfterZoomFetchMs: warmB, values: (await page.evaluate(() => window.B.info()))[0].n };
  await page.evaluate(() => window.B.destroy());
  if (errors.length) throw new Error(errors.join('\n'));
  return out;
}

const global = readFileSync(join(dist, 'genome-browser.global.js')), gz = gzipSync(global, { level: 9 }).length;
const report = {
  date: new Date().toISOString(),
  environment: { model: sh('sysctl', ['-n', 'hw.model']).trim(), cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, ramGiB: os.totalmem() / 2 ** 30, os: `${os.platform()} ${os.release()} ${os.arch()}`, node: process.version, samtools: sh('samtools', ['--version']).split('\n')[0] },
  method: { viewport: { width: 1440, height: 900 }, panMs: PAN_MS, gates: GATES, pan: 'wheel events (deltaX) on the track lane, one per animation frame, view bounces inside the contig; p95 of requestAnimationFrame intervals', decode: 'time from setLocus to the track holding and having drawn its data, with the bytes already in the worker page cache (a visit to another contig and back); cold load beside it includes the network', flags: 'headed and headless Chromium with background throttling off' },
  size: { globalBytes: global.length, globalGzipBytes: gz }, headed: undefined, headless: undefined, gates: []
};
const args = ['--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'];
try {
  for (const mode of ['headed', 'headless']) {
    const browser = await chromium.launch({ headless: mode === 'headless', args });
    try { report.environment.browser ??= browser.version(); const page = await browser.newPage({ viewport: report.method.viewport }); report[mode] = await scenarios(page); }
    finally { await browser.close(); }
    console.log(`${mode}: refresh ${report[mode].refreshMs.toFixed(1)} ms`);
  }
} finally { await new Promise(r => server.close(r)); }

// A display that refreshes at 60 Hz cannot show intervals under 16.7 ms, so the pan limit is the larger of 16 ms and 1.1 refresh intervals.
const H = report.headed, lim = Math.max(GATES.panMs, 1.1 * H.refreshMs), gate = (name, value, limit, ok = value <= limit) => { report.gates.push({ name, value, limit, pass: ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${typeof value === 'number' ? value.toFixed(1) : value} (limit ${limit})`); };
gate('BAM 100x decode and layout ms', H.reads100x.decodeLayoutMs, GATES.decodeMs);
gate('BAM 100x pan p95 ms', H.reads100x.pan.p95FrameMs, lim);
gate('BAM 100x coverage mismatches vs samtools depth', H.reads100x.coverage.mismatches, 0);
gate('Amplicon 10,000x coverage mismatches vs samtools depth', H.amplicon10000x.coverage.mismatches, 0);
gate('Amplicon 10,000x pan p95 ms', H.amplicon10000x.pan.p95FrameMs, lim);
gate('20 tracks pan p95 ms', H.tracks20.pan.p95FrameMs, lim);
gate('BigWig 250 Mb first draw ms', H.bigwig250Mb.firstDrawAfterZoomFetchMs, GATES.bigwigMs);
gate('genome-browser.global.js gzip KB', gz / 1024, GATES.globalGzipKB);
report.panLimitMs = lim;
writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log(`Report: ${output}`);
process.exit(report.gates.every(g => g.pass) ? 0 : 1);
