// Genome browser acceptance gates: drives dist/genome-browser.global.js in headed Chromium (headless beside it) against fixtures served with Range support.
// usage: npm run benchmark:genome-browser   (builds first; needs the tools of scripts/browser-fixtures.sh)
import { chromium } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { closeSync, createReadStream, existsSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, extname, normalize, basename } from 'node:path';
import os from 'node:os';

const root = process.cwd(), data = join(root, '.bench/browser'), dist = join(root, 'packages/genome-browser/dist'), output = process.env.AK_BENCH_OUTPUT || 'docs/genome-browser-benchmark-results.json', port = +(process.env.AK_PORT || 4191);
// AK_BENCH_BASE names a worktree with a built dist (for 3f, the commit before it). The headed pass then runs the joins, arcs8 and gt1 scenarios on that dist right after the head, in the same browser, and judges the joins gates against it.
const BASE = process.env.AK_BENCH_BASE ? normalize(process.env.AK_BENCH_BASE) : undefined, baseDist = BASE && join(BASE, 'packages/genome-browser/dist');
if (BASE && !existsSync(join(baseDist, 'genome-browser.global.js'))) throw new Error(`AK_BENCH_BASE ${BASE} has no built dist`);
const env = { ...process.env, PATH: `${process.env.HOME}/.local/bin:/opt/homebrew/bin:${process.env.PATH}` };
const sh = (c, a, o = {}) => execFileSync(c, a, { env, encoding: 'utf8', maxBuffer: 1 << 28, ...o });
const GATES = { decodeMs: 1000, panMs: 16, bigwigMs: 200, globalGzipKB: 200, prepS: 20, exactReq: 2, exactKB: 200, prefixReq: 2, prefixKB: 256, againReq: 1, typeMs: 300, framesMs: 16, regionsReads: 3, ideogramMs: 1, manyMs: 3000, selMs: 100, filterMs: 50, toggleMs: 16, hiddenReq: 0, joinsPaintBaseMs: 6.06 }, PAN_MS = 5000, GENES = 1_000_000, LOAD_MAX = 16, LOAD_WAIT_MS = 600_000;

// Timing gates need a quiet machine: wait until the 1-minute load average is at most LOAD_MAX, up to 10 minutes, and record it.
const loads = [];
async function quiet(label) {
  const t0 = Date.now(), paired = label === 'headed' && BASE;
  const target = paired ? 8 : LOAD_MAX;
  for (;;) {
    const l = os.loadavg()[0];
    if (l <= target || Date.now() - t0 > LOAD_WAIT_MS) {
      loads.push({ before: label, load1: +l.toFixed(2), waitedS: Math.round((Date.now() - t0) / 1000), target, over: l > target });
      if (l > target) console.warn(`WARNING: load average ${l.toFixed(2)} is above ${target} before ${label} after ${Math.round((Date.now() - t0) / 1000)} s; its timing gates ran on a loaded machine`);
      return;
    }
    await new Promise(r => setTimeout(r, 15000));
  }
}

// Fixtures: the generator's bench mode (100x paired reads over 30 kb, 10,000x over 2 kb) and a 250 Mb contig BigWig.
if (!existsSync(join(data, 'reads.bam'))) sh('bash', ['scripts/browser-fixtures.sh', 'bench', '.bench/browser'], { stdio: 'inherit' });
// The arcs files of the 3d gates: the generator's arcs mode writes 8 windows of 650 keys, the mirrored BEDPE and a dense contig. Its own guard, since reads.bam says nothing about them.
if (!existsSync(join(data, 'arcs.vcf.gz'))) sh('bash', ['scripts/browser-fixtures.sh', 'arcs', '.bench/browser'], { stdio: 'inherit' });
// The split view files of the 3f gates: cross-contig VCFs, 2 BAMs of linked reads and the contig sizes. links.json is the last file the mode writes, so it is the guard.
if (!existsSync(join(data, 'links.json'))) sh('bash', ['scripts/browser-fixtures.sh', 'links', '.bench/browser'], { stdio: 'inherit' });
// A 30x copy of the 100x bench BAM: samtools keeps a seeded 30 percent of the read names, so pairs stay whole.
if (!existsSync(join(data, 'reads30.bam'))) { sh('samtools', ['view', '--no-PG', '-b', '-s', '7.3', '-o', join(data, 'reads30.unsorted.bam'), join(data, 'reads.bam')]); sh('samtools', ['sort', '--no-PG', '-o', join(data, 'reads30.bam'), join(data, 'reads30.unsorted.bam')]); rmSync(join(data, 'reads30.unsorted.bam')); sh('samtools', ['index', join(data, 'reads30.bam')]); }
if (!existsSync(join(data, 'big.bw'))) {
  const L = 250_000_000, bin = 250, lines = [];
  let s = 12345;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let p = 0, i = 0; p < L; p += bin, i++) lines.push(`big\t${p}\t${Math.min(p + bin, L)}\t${(Math.sin(i / 400) * 3 + 5 + rnd()).toFixed(3)}`);
  writeFileSync(join(data, 'big.bedgraph'), lines.join('\n') + '\n'); writeFileSync(join(data, 'big.chrom.sizes'), `big\t${L}\n`);
  sh('bedGraphToBigWig', [join(data, 'big.bedgraph'), join(data, 'big.chrom.sizes'), join(data, 'big.bw')]);
}

// Cohort fixture of the 3e gates: 16,000 variants on chr1 (length 2,000,000) at 1000 + 100 v, REF A, ALT G, FORMAT GT, 2,504 samples. Each call is one of 13 strings (0|0 x7, 0|1 x2, 1|0, 1|1, ./., 0/1) picked by x = (1664525 x + 1013904223) mod 2^32 from seed 12345, as floor(x / 2^32 * 13), variant by variant and sample by sample.
const COHORT_N = 2504, COHORT_V = 16000, COHORT_LEN = 2_000_000;
if (!existsSync(join(data, 'cohort.vcf.gz.tbi')) || !existsSync(join(data, 'cohort.chrom.sizes'))) {
  const calls = [...Array(7).fill('0|0'), '0|1', '0|1', '1|0', '1|1', './.', '0/1'], plain = join(data, 'cohort.vcf'), fd = openSync(plain, 'w');
  let x = 12345;
  writeSync(fd, `##fileformat=VCFv4.2\n##contig=<ID=chr1,length=${COHORT_LEN}>\n##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t${Array.from({ length: COHORT_N }, (_, i) => 'NA' + String(i).padStart(5, '0')).join('\t')}\n`);
  for (let v = 0; v < COHORT_V; v++) {
    const f = new Array(COHORT_N);
    for (let i = 0; i < COHORT_N; i++) { x = (Math.imul(1664525, x) + 1013904223) >>> 0; f[i] = calls[Math.floor(x / 4294967296 * 13)]; }
    writeSync(fd, `chr1\t${1000 + 100 * v}\t.\tA\tG\t.\t.\t.\tGT\t${f.join('\t')}\n`);
  }
  closeSync(fd);
  sh('bgzip', ['-f', plain]); sh('tabix', ['-f', '-p', 'vcf', plain + '.gz']); writeFileSync(join(data, 'cohort.chrom.sizes'), `chr1\t${COHORT_LEN}\n`);
}

// Ideogram fixture: a seeded synthetic cytoBand file of 862 rows (the row count of UCSC hg38 cytoBand.txt) over the 24 hg38 contigs at their hg38 lengths. The UCSC file itself is not in the repo.
const HG38 = [['chr1', 248956422], ['chr2', 242193529], ['chr3', 198295559], ['chr4', 190214555], ['chr5', 181538259], ['chr6', 170805979], ['chr7', 159345973], ['chr8', 145138636], ['chr9', 138394717], ['chr10', 133797422], ['chr11', 135086622], ['chr12', 133275309], ['chr13', 114364328], ['chr14', 107043718], ['chr15', 101991189], ['chr16', 90338345], ['chr17', 83257441], ['chr18', 80373285], ['chr19', 58617616], ['chr20', 64444167], ['chr21', 46709983], ['chr22', 50818468], ['chrX', 156040895], ['chrY', 57227415]], CYTO_ROWS = 862, CYTO_COUNT = [];
{
  let s = 20261214;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const total = HG38.reduce((n, [, l]) => n + l, 0), rows = HG38.map(([, l]) => Math.max(4, Math.round(CYTO_ROWS * l / total))), sum = () => rows.reduce((a, b) => a + b, 0);
  for (let i = 0; sum() !== CYTO_ROWS; i++) rows[i % rows.length] += sum() < CYTO_ROWS ? 1 : -1;
  const stains = ['gneg', 'gpos25', 'gpos50', 'gpos75', 'gpos100', 'gvar', 'stalk'], out = [];
  HG38.forEach(([c, L], k) => {
    const w = Array.from({ length: rows[k] }, () => 0.2 + rnd()), ws = w.reduce((a, b) => a + b, 0), mid = Math.floor(w.length / 2); let at = 0;
    w.forEach((x, i) => { const end = i === w.length - 1 ? L : Math.min(L, at + Math.max(1, Math.round(L * x / ws))), st = i === mid - 1 || i === mid ? 'acen' : stains[Math.floor(rnd() * stains.length)]; out.push(`${c}\t${at}\t${end}\t${i < mid ? 'p' : 'q'}${i + 1}\t${st}`); at = end; });
    CYTO_COUNT.push(rows[k]);
  });
  if (out.length !== CYTO_ROWS) throw new Error(`cytoband file has ${out.length} rows`);
  writeFileSync(join(data, 'cytoBand.txt'), out.join('\n') + '\n'); writeFileSync(join(data, 'hg38.chrom.sizes'), HG38.map(([c, l]) => `${c}\t${l}`).join('\n') + '\n');
}

// Two denser ideogram files on chr1 for the ungated rows: 20,000 bands, and 1,000,000 bands (the row cap). Seeded, 1 acen pair in the middle, stains as above.
const CYTO_BIG = [['cyto20k.txt', 20_000], ['cyto1m.txt', 1_000_000]];
for (const [file, rows] of CYTO_BIG) if (!existsSync(join(data, file))) {
  let s = 20261215 + rows;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const L = HG38[0][1], stains = ['gneg', 'gpos25', 'gpos50', 'gpos75', 'gpos100', 'gvar', 'stalk'], w = Array.from({ length: rows }, () => 0.2 + rnd()), ws = w.reduce((x, y) => x + y, 0), mid = rows >> 1, out = [];
  let at = 0;
  w.forEach((x, i) => { const end = i === rows - 1 ? L : Math.min(L, at + Math.max(1, Math.round(L * x / ws))), st = i === mid - 1 || i === mid ? 'acen' : stains[Math.floor(rnd() * stains.length)]; out.push(`chr1\t${at}\t${end}\t${i < mid ? 'p' : 'q'}${i + 1}\t${st}`); at = end; });
  writeFileSync(join(data, file), out.join('\n') + '\n');
}

// Names fixture: a seeded 1,000,000-line GFF3 (one `Name=GENE<n>` per line, so the index holds 1,000,000 names; an ID attribute would triple it), on 20 contigs in shuffled order, then `prep` timed in Node.
const CONTIGS = Array.from({ length: 20 }, (_, i) => `chr${i + 1}`), CLEN = 250_000_000, gen = mkdtempSync(join(os.tmpdir(), 'gb-names-'));
process.on('exit', () => rmSync(gen, { recursive: true, force: true }));
function genes() {
  let s = 20261206;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const out = ['##gff-version 3'];
  for (let i = 1; i <= GENES; i++) { const a = 1 + Math.floor(rnd() * (CLEN - 5000)), c = CONTIGS[Math.floor(rnd() * CONTIGS.length)]; out.push(`${c}\tbench\tgene\t${a}\t${a + 200 + Math.floor(rnd() * 4000)}\t.\t${rnd() < 0.5 ? '+' : '-'}\t.\tName=GENE${i}`); }
  return out.join('\n') + '\n';
}
writeFileSync(join(gen, 'genes.gff3'), genes()); writeFileSync(join(gen, 'chrom.sizes'), CONTIGS.map(c => `${c}\t${CLEN}`).join('\n') + '\n');
await quiet('prep');
const prepT0 = performance.now(), prepRun = spawnSync(process.execPath, [join(root, 'packages/genome-browser/bin/genome-browser.mjs'), 'prep', '-o', join(gen, 'out'), join(gen, 'genes.gff3')], { encoding: 'utf8', maxBuffer: 1 << 28 }), prepS = (performance.now() - prepT0) / 1000;
if (prepRun.status !== 0) throw new Error(`prep exited ${prepRun.status}: ${prepRun.stderr}`);
const prepOut = { lines: GENES + 1, seconds: prepS, node: process.version, gzBytes: statSync(join(gen, 'out/genes.gff3.gz')).size, namesBytes: statSync(join(gen, 'out/names.tsv.bgz')).size, idxBytes: statSync(join(gen, 'out/names.tsv.bgz.idx')).size, idxLines: readFileSync(join(gen, 'out/names.tsv.bgz.idx'), 'utf8').split('\n').length - 1 };
console.log(`prep: ${GENES.toLocaleString('en-US')} lines in ${prepS.toFixed(1)} s`);
let hiddenHits = 0; // requests to the URLs of the hidden tracks
const served = []; // one entry per request for the names files: path, range, bytes sent

// Server with Range support, one origin for the page, the built package and the data.
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const mkServer = dist => createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/dist/style.css"></head><body style="margin:0"><div id="host" style="width:1440px"></div><script src="/dist/genome-browser.global.js"></script></body></html>'); }
  const hid = u.startsWith('/hidden/'); if (hid) hiddenHits++;
  const base = hid ? data : u.startsWith('/dist/') ? dist : u.startsWith('/data/') ? data : u.startsWith('/gen/') ? gen : undefined;
  const f = base && normalize(join(base, hid ? 'signal.bw' : u.replace(/^\/(dist|data|gen)\//, '')));
  if (!f || !f.startsWith(base) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  const size = statSync(f).size, h = { 'accept-ranges': 'bytes', 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? '');
  const note = n => { if (u.startsWith('/gen/') && /names\.tsv\.bgz/.test(u)) served.push({ path: u.replace('/gen/out/', ''), range: q.headers.range ?? null, bytes: n }); };
  if (u.startsWith('/gen/')) h['cache-control'] = 'no-store';
  if (!m) { note(size); r.writeHead(200, { ...h, 'content-length': size }); return createReadStream(f).pipe(r); }
  const a = m[1] === '' ? Math.max(0, size - +m[2]) : +m[1], b = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1);
  if (a > b || a >= size) { r.writeHead(416, { 'content-range': `bytes */${size}` }); return r.end(); }
  note(b - a + 1); r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 }); createReadStream(f, { start: a, end: b }).pipe(r);
});
const server = mkServer(dist), baseServer = baseDist ? mkServer(baseDist) : undefined;
await new Promise((res, rej) => server.once('error', rej).listen(port, '127.0.0.1', res));
if (baseServer) await new Promise((res, rej) => baseServer.once('error', rej).listen(0, '127.0.0.1', res));
const basePort = baseServer?.address().port, baseCommit = BASE ? sh('git', ['-C', BASE, 'rev-parse', 'HEAD']).trim() : undefined;

// In-page helpers, serialized into every page. `b.tracks` and the track fields are read straight off the built class.
function lib() {
  const frame = () => new Promise(r => requestAnimationFrame(r));
  const ready = t => !t.opening && t.cells.every(c => !c.loading && !!c.data && c.last === c.data) && t.cells.length > 0;
  const p95 = a => { a = [...a].sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)] ?? 0; };
  async function settle(t0) {
    for (;;) {
      const e = window.b.tracks.find(t => t.err); if (e) throw new Error(e.err.message);
      if (window.b.tracks.every(t => !t.shown || ready(t))) return performance.now() - t0;
      if (performance.now() - t0 > 120000) throw new Error('timeout');
      await frame();
    }
  }
  for (const C of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) if (C && !C.prototype.__p) { const q = C.prototype.putImageData; C.prototype.putImageData = function (...a) { window.__pc = (window.__pc ?? 0) + 1; return q.apply(this, a); }; C.prototype.__p = true; }
  window.B = {
    async open(cfg, n) {
      const el = document.getElementById('host'); el.textContent = '';
      window.__pc = 0; const t0 = performance.now(); window.b = await window.MsaBrowser.createBrowser(el, cfg); window.__gterr = []; window.b.on('error', e => { if (String(e.message).startsWith('Genotypes of')) window.__gterr.push(e.message); }); await frame();
      if (n !== undefined) {
        const got = window.b.getLoci().map(l => `${l.contig}:${l.start}-${l.end}`), want = cfg.locus.split(' ');
        if (got.length !== n || got.some((g, i) => g !== want[i])) throw new Error(`opened ${got.join(' ')}, expected ${want.join(' ')}`);
      }
      return settle(t0);
    },
    // quadraticCurveTo calls of one settled redraw: setSize repaints every track from the data in hand
    async curves() { const P = CanvasRenderingContext2D.prototype; if (!P.__q) { const q = P.quadraticCurveTo; window.__qc = 0; P.quadraticCurveTo = function (...a) { window.__qc++; return q.apply(this, a); }; P.__q = true; } await frame(); await frame(); window.__qc = 0; window.b.setSize(document.querySelector('.ak-browser').dataset.size === 'large' ? 'large' : 'compact'); await frame(); await frame(); await frame(); return window.__qc; },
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
    // putImageData calls since the last reset: the matrix uploads through the 2D context of an OffscreenCanvas in Chromium, so both context classes are counted; a redraw from the data in hand reuses the kept upload
    async puts(redraw) { await frame(); await frame(); if (redraw) { window.__pc = 0; window.b.setSize(document.querySelector('.ak-browser').dataset.size === 'large' ? 'large' : 'compact'); await frame(); await frame(); await frame(); } return window.__pc; },
    gterr() { return [...(window.__gterr ?? [])]; },
    gtInfo() { const t = window.b.tracks[0]; return { samples: t.info?.samples?.length ?? 0, records: t.cells.map(c => c.data?.records?.length ?? null), matrix: t.cells.map(c => c.data?.gt ? c.data.gt.rows * c.data.gt.n : 0), listed: t.gtOrder?.length ?? 0, row: t.gtRow }; },
    // one wheel event of deltaX per frame on the lane; the view bounces inside the window of one view width on each side of the opening view, which is what the fetch holds
    async panN(frames, step) {
      const lane = window.b.lane, dts = [], v0 = window.b.view, w = v0.end - v0.start, lo = Math.max(0, v0.start - w), hi = v0.end + w; let dir = 1, per = 0, last = await frame();
      for (let i = 0; i < frames; i++) {
        const v = window.b.view; if (v.end + 2 * per >= hi) dir = -1; if (v.start - 2 * per <= lo) dir = 1;
        const s0 = v.start; lane.dispatchEvent(new WheelEvent('wheel', { deltaX: dir * step, deltaY: 0, bubbles: true, cancelable: true }));
        const n = await frame(); dts.push(n - last); last = n; per = Math.max(per, Math.abs(window.b.view.start - s0));
      }
      dts.shift(); const med = [...dts].sort((x, y) => x - y)[dts.length >> 1];
      return { frames: dts.length, p95FrameMs: p95(dts), medianFrameMs: med, maxFrameMs: Math.max(...dts), bounds: [lo, hi], viewAfter: [window.b.view.start, window.b.view.end] };
    },
    // n wheel events of one row each (deltaY of the row height), one per frame, over the last row of the matrix
    async scrollN(n) {
      const t = window.b.tracks[0], r = t.body.getBoundingClientRect(), row0 = t.gtRow, dts = []; let last = await frame();
      for (let i = 0; i < n; i++) { t.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, clientX: r.left + 1, clientY: r.top + t.height - 2, bubbles: true, cancelable: true })); const f = await frame(); dts.push(f - last); last = f; }
      dts.shift(); const med = [...dts].sort((x, y) => x - y)[dts.length >> 1];
      return { frames: dts.length, p95FrameMs: p95(dts), medianFrameMs: med, maxFrameMs: Math.max(...dts), rowsMoved: t.gtRow - row0 };
    },
    svg() { const t0 = performance.now(), s = window.b.exportSvg(); return { ms: performance.now() - t0, bytes: s.length }; },
    // Open mate of the open detail: the time until every shown track holds 2 cells that drew their data, the loci then, and the drawn cells of each shown track
    async openMate() {
      const t0 = performance.now(); window.b.openMate();
      for (;;) {
        const e = window.b.tracks.find(t => t.err); if (e) throw new Error(e.err.message);
        const sh = window.b.tracks.filter(t => t.shown);
        if (sh.every(t => ready(t) && t.cells.length === 2)) return { ms: performance.now() - t0, loci: window.b.getLoci().map(l => `${l.contig}:${l.start}-${l.end}`), cells: sh.map(t => t.cells.filter(c => !!c.data && c.last === c.data).length) };
        if (performance.now() - t0 > 120000) throw new Error('timeout');
        await frame();
      }
    },
    // the click point (page px) and record ID of the first arc hit with a record index in column 1 (its left edge is the ruler's) of the track called name
    pick(name) {
      const t = window.b.tracks.find(x => x.name === name), c = t?.cells[0], h = c?.hits.find(x => x.i !== undefined);
      if (!h) throw new Error(`no arc hit in ${name}`);
      const r = window.b.ruler.getBoundingClientRect(), b = t.body.getBoundingClientRect();
      return { x: r.left + h.x + h.w / 2, y: b.top + h.y + h.h / 2, id: c.data?.records?.[h.i]?.id ?? h.key };
    },
    // waits up to 600 frames for a visible button named Open mate in the detail panel
    async detailReady() {
      for (let i = 0; i < 600; i++) { const b = [...document.querySelectorAll('.ak-detail button')].find(x => x.textContent.trim() === 'Open mate' && x.getClientRects().length); if (b) return true; await frame(); }
      throw new Error('no Open mate button');
    },
    cov(i) { const d = window.b.tracks[i].data.cov; return { start: d.start, n: d.depth.length, depth: Array.from(d.depth) }; },
    info() { return window.b.tracks.map(t => ({ id: t.id, type: t.type, n: t.data?.batch?.n ?? t.data?.features?.length ?? t.data?.at?.start.length ?? t.data?.values?.length ?? null })); },
    // the last frame's cross counts of each track as plain numbers (a Map does not cross page.evaluate); null below 2 columns
    async cross() { await frame(); await frame(); return window.b.tracks.map(t => t.cross ? { joins: t.cross.joins, joinsCut: t.cross.joinsCut, links: t.cross.links, linksCut: t.cross.linksCut, mate: t.cross.mate, split: t.cross.split } : null); },
    // mean wall time of n head canvas paints (rulers, and the ideogram when cytobands are set); performance.now has 0.1 ms steps, so the batch is timed as one
    paint(n) { const t = performance.now(); for (let i = 0; i < n; i++) window.b.paint(); return { n, meanMs: (performance.now() - t) / n }; },
    // 5,000 hidden tracks: boot, open the selector, type a filter, then toggle one track of a folder of 200 rows; each time runs from the event to a forced layout
    async many(cfg) {
      const el = document.getElementById('host'); el.textContent = '';
      let t0 = performance.now(); window.b = await window.MsaBrowser.createBrowser(el, cfg); const bootMs = performance.now() - t0; await frame();
      const q = (r, l) => r.querySelector(`[aria-label="${l}"]`), lay = e => e.getBoundingClientRect();
      t0 = performance.now(); q(el, 'Tracks').click(); let dlg = el.querySelector('[role=dialog]');
      for (let i = 0; !dlg && i < 1000; i++) { await Promise.resolve(); dlg = el.querySelector('[role=dialog]'); }
      if (!dlg) throw new Error('selector did not open');
      lay(dlg); const selMs = performance.now() - t0; await frame();
      const f = q(dlg, 'Filter tracks'), keys = []; f.focus();
      for (const c of 'donor1') { t0 = performance.now(); f.value += c; f.dispatchEvent(new Event('input', { bubbles: true })); lay(dlg); keys.push(performance.now() - t0); await frame(); }
      q(dlg, 'Clear filter and facets').click(); await frame(); await new Promise(r => setTimeout(r, 300));
      const hiddenReq = await window.hiddenCount();
      q(dlg, 'Reads folder').click(); await frame(); q(dlg, 'Reads/Normal folder').click(); await frame();
      const ul = q(dlg, 'Reads/Normal folder').closest('li').querySelector(':scope > ul'), cb = ul.querySelector('[role=checkbox]'), li = cb.closest('li'), rows = ul.querySelectorAll('[role=checkbox]').length;
      t0 = performance.now(); cb.click(); lay(dlg); const toggleMs = performance.now() - t0; await frame();
      const after = q(dlg, cb.getAttribute('aria-label')), sameLi = !!after && after.closest('li') === li;
      return { bootMs, selMs, filterMs: Math.max(...keys), keys, toggleMs, sameLi, rows, hiddenReq };
    },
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

async function scenarios(page, pairedRun) {
  const out = {}, errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  // an index probe or the favicon may 404; any other missing file fails the run
  page.on('response', r => { if (r.status() === 404 && !/\.(bai|csi|tbi|crai|fai|gzi)$|favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push(`404 ${r.url()}`); });
  await page.addInitScript(lib); await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => !!window.MsaBrowser);
  // Paired scenarios start with independent contexts and identical page lifetimes.
  if (pairedRun) out.base = {};
  async function fresh(originPort, fn) {
    const pg = await page.context().browser().newPage({ viewport: page.viewportSize() });
    try {
      pg.on('pageerror', e => errors.push(e.message));
      pg.on('response', r => { if (r.status() === 404 && !/\.(bai|csi|tbi|crai|fai|gzi)$|favicon\.ico$/.test(new URL(r.url()).pathname)) errors.push('404 ' + r.url()); });
      await pg.addInitScript(lib);
      await pg.goto('http://127.0.0.1:' + originPort + '/');
      await pg.waitForFunction(() => !!window.MsaBrowser);
      await pg.bringToFront();
      return await fn(pg);
    } finally { await pg.close(); }
  }
  out.refreshMs = await page.evaluate(() => window.B.rest());
  const panOn = (pg, lo, hi, step = 6) => pg.evaluate(([a, b, c, d]) => window.B.pan(a, b, c, d), [PAN_MS, step, lo, hi]), pan = (lo, hi, step) => panOn(page, lo, hi, step);
  const both = async (key, fn) => {
    if (!pairedRun) { out[key] = await fn(page); return; }
    out[key] = await fresh(port, fn);
    out.base[key] = await fresh(basePort, fn);
    await page.bringToFront();
  };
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
  // 6-frame sequence track, 20 and 0.5 px per base
  const SEQ = { chromSizes: D + 'chrom.sizes', sequence: { url: D + 'ref.2bit', frames: 6 } };
  out.frames6 = {};
  for (const [ppb, step] of [[20, 40], [0.5, 6]]) {
    cold = await page.evaluate(c => window.B.open(c), { assembly: SEQ, tracks: [], locus: 'chr1:1-100' });
    await page.evaluate(p => window.B.go(`chr1:1-${Math.floor(document.querySelector('.ak-track canvas').getBoundingClientRect().width / p)}`), ppb);
    out.frames6[`${ppb}pxPerBase`] = { cold: { loadMs: cold }, pan: await pan(0, 30000, step) };
    await page.evaluate(() => window.B.destroy());
  }
  // 8 regions of 3 kb, each with a feature, a signal and a variant track; pan the active region
  const win = (n, w) => Array.from({ length: n }, (_, i) => `chr1:${i * w + 1}-${(i + 1) * w}`).join(' ');
  cold = await page.evaluate(([c, k]) => window.B.open(c, k), [{ assembly: asm, tracks: [{ url: D + 'genes.gff3.gz', name: 'Genes' }, { url: D + 'signal.bw', name: 'Signal' }, { url: D + 'variants.vcf.gz', name: 'Variants' }], locus: win(8, 3000) }, 8]);
  out.regions8 = { cold: { loadMs: cold }, regions: await page.evaluate(() => window.b.getLoci().length), tracks: await page.evaluate(() => window.b.tracks.length), pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  // first draw of 4 regions on the 30x bench BAM against 1 region, 3 runs of each, medians
  const bam = { assembly: asm, tracks: [{ url: D + 'reads30.bam', name: 'Reads 30x' }] }, med = a => [...a].sort((x, y) => x - y)[a.length >> 1], one = [], four = [];
  for (let i = 0; i < 3; i++) for (const [n, to] of [[1, one], [4, four]]) { to.push(await page.evaluate(([c, k]) => window.B.open(c, k), [{ ...bam, locus: win(n, 7000) }, n])); await page.evaluate(() => window.B.destroy()); }
  out.regions4Reads = { oneMs: one, fourMs: four, oneMedianMs: med(one), fourMedianMs: med(four), ratio: med(four) / med(one) };
  // ideogram: whole-contig view of the densest contig of the seeded file, ruler only
  const dense = HG38.map(([c], i) => [c, CYTO_COUNT[i]]).sort((a, b) => b[1] - a[1])[0];
  await page.evaluate(c => window.B.open(c), { assembly: { chromSizes: D + 'hg38.chrom.sizes', cytobands: D + 'cytoBand.txt' }, tracks: [], locus: dense[0] }); await page.waitForFunction(() => window.b.asm.cyto.size > 0);
  const withBands = await page.evaluate(() => window.B.paint(300)); await page.evaluate(() => window.B.destroy());
  await page.evaluate(c => window.B.open(c), { assembly: { chromSizes: D + 'hg38.chrom.sizes' }, tracks: [], locus: dense[0] });
  const noBands = await page.evaluate(() => window.B.paint(300)); await page.evaluate(() => window.B.destroy());
  out.ideogram = { contig: dense[0], rows: dense[1], withBands, withoutBands: noBands, addedMeanMs: withBands.meanMs - noBands.meanMs };
  // ungated rows: 20,000 bands in 1 region (the band width in px), and 1,000,000 bands at 8 regions (pan p95)
  await page.evaluate(c => window.B.open(c), { assembly: { chromSizes: D + 'hg38.chrom.sizes', cytobands: D + 'cyto20k.txt' }, tracks: [], locus: 'chr1' }); await page.waitForFunction(() => window.b.asm.cyto.size > 0, null, { timeout: 120000 });
  const w20k = await page.evaluate(() => window.b.head.getBoundingClientRect().width), p20k = await page.evaluate(() => window.B.paint(300)); await page.evaluate(() => window.B.destroy());
  out.ideogram20k = { contig: 'chr1', rows: 20000, regions: 1, widthPx: w20k, bandWidthPx: (w20k - 16) / 20000, paint: p20k };
  await page.evaluate(([c, k]) => window.B.open(c, k), [{ assembly: { chromSizes: D + 'hg38.chrom.sizes', cytobands: D + 'cyto1m.txt' }, tracks: [], locus: win(8, 3000) }, 8]); await page.waitForFunction(() => window.b.asm.cyto.size > 0, null, { timeout: 120000 });
  const w1m = await page.evaluate(() => Math.floor((window.b.head.getBoundingClientRect().width - 8 * 7) / 8));
  out.ideogram1m8 = { contig: 'chr1', rows: 1_000_000, regions: await page.evaluate(() => window.b.getLoci().length), widthPx: w1m, bandWidthPx: (w1m - 16) / 1_000_000, pan: await pan(0, 30000) }; await page.evaluate(() => window.B.destroy());
  // 5,000 hidden tracks (the generator of tests/browser-folders.test.ts): folders, metadata and a filter, with no request for a hidden URL
  const pad4 = i => String(i).padStart(4, '0'), PATHS = [['Reads', 'Tumor'], ['Reads', 'Normal'], ['Variants', 'Somatic'], ['Signal', 'ChIP', 'H3K27ac']];
  const many = Array.from({ length: 5000 }, (_, i) => ({ url: '/hidden/t' + pad4(i) + '.bw', id: 't' + pad4(i), name: 'Track ' + i, visible: false, ...(i % 20 ? { category: PATHS[i % 4] } : {}), metadata: { assay: `assay${i % 6}`, tissue: `tissue${i % 12}`, donor: `donor${i % 40}`, status: `status${i % 3}` } }));
  hiddenHits = 0; await page.exposeFunction('hiddenCount', () => hiddenHits);
  out.many = await page.evaluate(c => window.B.many(c), { assembly: asm, tracks: many });
  await page.evaluate(() => window.B.destroy());
  // multi-signal: 50 sources in 8 regions (heatmap by count), 12 sources in 1 region (stacked); each source is its own URL, the server strips the query
  const layoutOf = () => page.evaluate(() => { const k = window.b.tracks[0].legend(window.b.colors)[0]; return k?.mark === 'ramp' ? 'heatmap' : k?.mark === 'line' ? 'overlay' : 'stacked'; });
  const multi = n => ({ assembly: asm, tracks: [{ name: `Multi ${n}`, sources: Array.from({ length: n }, (_, i) => ({ url: D + 'signal.bw?k=' + i })) }] });
  cold = await page.evaluate(([c, k]) => window.B.open(c, k), [{ ...multi(50), locus: win(8, 3000) }, 8]);
  out.multi50 = { cold: { loadMs: cold }, layout: await layoutOf(), pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  cold = await page.evaluate(c => window.B.open(c), { ...multi(12), locus: 'chr1:5001-15000' });
  out.multi12 = { cold: { loadMs: cold }, layout: await layoutOf(), pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  // arcs: 8 regions of 3 kb on the VCF and on the mirrored BEDPE, 1 region of 30 kb on the dense VCF
  const ak = JSON.parse(readFileSync(join(data, 'arcs.json'), 'utf8')), want = ak.windows.slice(0, 8).reduce((n, x) => n + Math.min(500, x.keys), 0);
  // curves: each column keeps its 500 arcs; the joins count is read from the page and reported
  for (const [k, f] of [['arcs8', 'arcs.vcf.gz'], ['bedpe8', 'arcs.bedpe.gz']]) {
    await both(k, async pg => {
      const cold = await pg.evaluate(([c, n]) => window.B.open(c, n), [{ assembly: asm, tracks: [{ url: D + f, name: f, arcs: 'on' }], locus: win(8, 3000) }, 8]);
      const curves = await pg.evaluate(() => window.B.curves()), joins = (await pg.evaluate(() => window.B.cross()))[0]?.joins ?? 0, joinsPaint = k === 'arcs8' ? await pg.evaluate(() => window.B.paint(300)) : undefined;
      const r = { file: f, cold: { loadMs: cold }, curves, joins, expectedCurves: want, keysPerWindow: ak.windows.map(x => x.keys), joinsPaint, pan: await panOn(pg, 0, 30000) };
      await pg.evaluate(() => window.B.destroy()); return r;
    });
  }
  out.joinsPaint = out.arcs8.joinsPaint; if (pairedRun) out.base.joinsPaint = out.base.arcs8.joinsPaint;
  cold = await page.evaluate(c => window.B.open(c), { assembly: asm, tracks: [{ url: D + 'arcs-dense.vcf.gz', name: 'Dense arcs', arcs: 'on' }], locus: 'chr1:1-30000' });
  out.arcsDense = { cold: { firstDrawMs: cold }, curves: await page.evaluate(() => window.B.curves()), keys: ak.denseKeys, pan: await pan(0, 30000) };
  await page.evaluate(() => window.B.destroy());
  // joins: 8 regions of 3 kb over 2 contigs, 500 keys crossing in the first file and 1 key in 10 crossing in the second (320 planted); the count is read once after the open, since a pan moves the windows
  const lk = JSON.parse(readFileSync(join(data, 'links.json'), 'utf8')), lhi = Math.min(...readFileSync(join(data, 'links.chrom.sizes'), 'utf8').trim().split('\n').map(l => +l.split('\t')[1]));
  for (const [k, f, ws, expectedJoins] of [['cross8', 'cross.vcf.gz', lk.windows, 500], ['cross10', 'cross10.vcf.gz', lk.windows10, Math.min(500, lk.cross10Planted)]]) {
    await both(k, async pg => {
      const cold = await pg.evaluate(([c, n]) => window.B.open(c, n), [{ assembly: { name: 'links', chromSizes: D + 'links.chrom.sizes' }, tracks: [{ url: D + f, name: f, arcs: 'on' }], locus: ws.join(' ') }, 8]);
      const cross = await pg.evaluate(() => window.B.cross()), panR = await panOn(pg, 0, Math.min(30000, lhi)), r = { file: f, cold: { loadMs: cold }, cross, expectedJoins, pan: panR, crossAfterPan: await pg.evaluate(() => window.B.cross()) };
      await pg.evaluate(() => window.B.destroy()); return r;
    });
  }
  // split view: read links and SA links across 2 and 8 regions, and the VCF of cross-contig breakends panned beside 2 regions; the contigs are the first 2 lines of links.chrom.sizes, the windows sit 10,001 bp or more from a contig start; counts are read once after the open has settled
  const [CA, CB] = readFileSync(join(data, 'links.chrom.sizes'), 'utf8').trim().split('\n').map(l => l.split('\t')[0]), LA = { name: 'links', chromSizes: D + 'links.chrom.sizes' };
  const two = `${CA}:10001-20000 ${CB}:10001-20000`, eight = Array.from({ length: 8 }, (_, k) => `${k & 1 ? CB : CA}:${10001 + (k >> 1) * 3000}-${13000 + (k >> 1) * 3000}`).join(' '), split3 = `${CA}:10001-13000 ${CB}:10001-13000`;
  const bamT = (f, id, extra = {}) => ({ url: D + f, name: id, id, ...extra });
  const counts = c => ({ links: c?.links ?? 0, linksCut: c?.linksCut ?? 0, mate: c?.mate ?? 0, split: c?.split ?? 0, joins: c?.joins ?? 0 });
  const lrun = async (tracks, locus, n, lo, hi) => {
    const cold = await page.evaluate(([c, k]) => window.B.open(c, k), [{ assembly: LA, tracks, locus }, n]), cross = await page.evaluate(() => window.B.cross());
    return { cold: { loadMs: cold }, ...counts(cross[0]), perTrackLinks: cross.map(c => c?.links ?? 0), pan: await pan(lo, hi) };
  };
  out.links2 = await lrun([bamT('links.bam', 'a')], two, 2, 5000, 25000); await page.evaluate(() => window.B.destroy());
  out.links2off = await lrun([bamT('links.bam', 'a', { mateLinks: false })], two, 2, 5000, 25000); await page.evaluate(() => window.B.destroy());
  out.links8 = await lrun([bamT('links.bam', 'a')], eight, 8, 8000, 24000); await page.evaluate(() => window.B.destroy());
  out.sa2 = await lrun([bamT('sa.bam', 'a')], two, 2, 5000, 25000); await page.evaluate(() => window.B.destroy());
  out.links2x = await lrun([bamT('links.bam', 'a'), bamT('links.bam', 'b')], two, 2, 5000, 25000); await page.evaluate(() => window.B.destroy());
  out.splitPan = await lrun([{ url: D + 'split.vcf.gz', name: 'split', id: 's', arcs: 'on' }], split3, 2, 8000, 24000); await page.evaluate(() => window.B.destroy());
  {
    const cold = await page.evaluate(([c, k]) => window.B.open(c, k), [{ assembly: LA, tracks: [bamT('links.bam', 'a')], locus: two }, 2]), cross = await page.evaluate(() => window.B.cross());
    out.linksSvg = { cold: { loadMs: cold }, ...counts(cross[0]), svg: await page.evaluate(() => window.B.svg()) }; await page.evaluate(() => window.B.destroy());
  }
  // read links paint: 50 paints unmeasured, then the mean of 300 head paints (the figure holds the track draw) at 8 regions, links on and then mateLinks: false
  const lpaint = async extra => {
    await page.evaluate(([c, k]) => window.B.open(c, k), [{ assembly: LA, tracks: [bamT('links.bam', 'a', extra)], locus: eight }, 8]);
    const cross = await page.evaluate(() => window.B.cross()); await page.evaluate(() => window.B.paint(50)); const r = await page.evaluate(() => window.B.paint(300)); await page.evaluate(() => window.B.destroy());
    return { ...r, links: cross[0]?.links ?? 0 };
  };
  out.linksPaint = { on: await lpaint({}), off: await lpaint({ mateLinks: false }) }; out.linksPaint.addedMeanMs = out.linksPaint.on.meanMs - out.linksPaint.off.meanMs;
  // genotypes: 2,504 samples at 1 px rows in a track of 1,000 px; each gate pans or scrolls the matrix, 1 pane or 8
  const GT = locus => ({ assembly: { name: 'cohort', chromSizes: D + 'cohort.chrom.sizes' }, tracks: [{ url: D + 'cohort.vcf.gz', name: 'Cohort', genotypes: true, height: 1000, sampleHeight: 1 }], locus });
  const gtWin = k => `chr1:${200001 + k * 150000}-${225000 + k * 150000}`, gt8 = Array.from({ length: 8 }, (_, k) => gtWin(k)).join(' '), gtRun = async (cfg, n, pg = page) => ({ cold: { firstDrawMs: await pg.evaluate(([c, k]) => window.B.open(c, k), [cfg, n]) }, panes: n, puts: await pg.evaluate(() => window.B.puts()), redrawPuts: await pg.evaluate(() => window.B.puts(true)), info: await pg.evaluate(() => window.B.gtInfo()) });
  await both('gt1', async pg => { const g = await gtRun({ ...GT('chr1:920001-1080000') }, 1, pg); g.pan = await pg.evaluate(() => window.B.panN(600, 6)); g.errors = await pg.evaluate(() => window.B.gterr()); await pg.evaluate(() => window.B.destroy()); return g; });
  await page.evaluate(c => window.B.open(c), GT('chr1:920001-1080000')); out.gtSvg = { ...(await page.evaluate(() => window.B.svg())), errors: await page.evaluate(() => window.B.gterr()) };
  await page.evaluate(() => window.B.destroy());
  out.gt8 = await gtRun(GT(gt8), 8); out.gt8.pan = await page.evaluate(() => window.B.panN(600, 6));
  out.gtScroll = { panes: 8, scroll: await page.evaluate(() => window.B.scrollN(240)) }; out.gtScroll.scrollPuts = await page.evaluate(() => window.B.puts()); out.gtScroll.puts = await page.evaluate(() => window.B.puts(true)); out.gt8.errors = out.gtScroll.errors = await page.evaluate(() => window.B.gterr());
  await page.evaluate(() => window.B.destroy());
  // cold read of 8 regions of 2,000 variants (200 kb each): the fetch holds more than 5,000 records in some panes, so those draw no matrix
  const gtWide = Array.from({ length: 8 }, (_, k) => `chr1:${k * 200000 + 1}-${(k + 1) * 200000}`).join(' ');
  out.gtWide = await gtRun(GT(gtWide), 8); out.gtWide.errors = await page.evaluate(() => window.B.gterr());
  await page.evaluate(() => window.B.destroy());
  if (errors.length) throw new Error(errors.join('\n'));
  return out;
}

// Name search against the 1,000,000-name index: every page is a fresh context, so the worker and the HTTP cache start empty.
const NAMES_URL = `http://127.0.0.1:${port}/gen/out/names.tsv.bgz`, NCFG = { assembly: { chromSizes: `http://127.0.0.1:${port}/gen/chrom.sizes` }, names: NAMES_URL, tracks: [], locus: 'chr1:1-100000' };
const tally = from => { const a = served.slice(from); return { requests: a.length, bytes: a.reduce((n, x) => n + x.bytes, 0), files: a.map(x => `${x.path} ${x.range ?? 'whole'} ${x.bytes}`) }; };
// Blocks a prefix search reads: from the last block whose key is below the prefix, up to 4 following blocks whose keys start with it (the rule of src/browser/names-index.ts), counted from the .idx file; the fetched ranges must cover them all.
function prefixBlocks(k, reqs) {
  const [head, ...rows] = readFileSync(join(gen, 'out/names.tsv.bgz.idx'), 'utf8').split('\n').filter(Boolean), bl = rows.map(r => { const [key, off, size] = r.split('\t'); return { key, off: +off, size: +size }; });
  let a = 0; while (a + 1 < bl.length && bl[a + 1].key < k) a++;
  let z = a + 1; while (z < bl.length && z - a < 4 && bl[z].key.startsWith(k)) z++;
  const end = bl[z - 1].off + bl[z - 1].size, got = Math.max(0, ...reqs.filter(x => x.path === 'names.tsv.bgz').map(x => +/-(\d+)$/.exec(x.range ?? '')?.[1] + 1));
  return { blocks: z - a, blocksEnd: end, rangeEnd: got, covered: got >= end, header: head };
}
async function names(browser) {
  const out = {}, fresh = async () => { const cx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await cx.newPage(); await page.addInitScript(lib); await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => !!window.MsaBrowser); await page.evaluate(c => window.B.open(c), NCFG); return { cx, page }; };
  let n0 = served.length, { cx, page } = await fresh();
  out.afterOpen = tally(n0); n0 = served.length;
  const found = await page.evaluate(() => window.b.search('GENE500000', 10)); out.exactFirst = { ...tally(n0), hits: found.length, first: found[0] ? `${found[0].name} ${found[0].contig}:${found[0].start}-${found[0].end}` : null };
  n0 = served.length; const again = await page.evaluate(() => window.b.search('GENE123456', 10)); out.exactAgain = { ...tally(n0), hits: again.length };
  await cx.close();
  ({ cx, page } = await fresh()); n0 = served.length;
  const pre = await page.evaluate(() => window.b.search('GE', 100)); out.prefixFirst = { ...tally(n0), hits: pre.length, ...prefixBlocks('ge', served.slice(n0)) };
  await cx.close();
  // typeahead: type with 20 ms between keys, then time from the last input event to the first row that starts with the typed text
  ({ cx, page } = await fresh()); n0 = served.length;
  out.typeahead = await page.evaluate(async () => {
    const input = document.querySelector('input[aria-label="Locus or feature name"]'), q = 'GENE7771'; let last = 0; input.addEventListener('input', () => { last = performance.now(); });
    input.focus();
    const rows = () => [...document.querySelectorAll('[role=option]')];
    return await new Promise(res => {
      let i = 0; const key = () => { input.value = q.slice(0, ++i); input.dispatchEvent(new Event('input', { bubbles: true })); if (i < q.length) return setTimeout(key, 20); const poll = () => { const r = rows(); if (r.length && r[0].textContent.startsWith(q)) return res({ ms: performance.now() - last, rows: r.length }); if (performance.now() - last > 5000) return res({ ms: Infinity, rows: r.length }); requestAnimationFrame(poll); }; poll(); }; key();
    });
  });
  out.typeahead.requests = tally(n0);
  await cx.close();
  return out;
}

// Open mate: 3 fresh contexts, so each run starts with a cold page cache. The VCF of breakend pairs and a BAM open on a contig window, the first arc is clicked for its detail, and the time runs from the Open mate call until both columns of every shown track drew.
async function splitOpen(browser) {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const cx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await cx.newPage();
    try {
      const [CA] = readFileSync(join(data, 'links.chrom.sizes'), 'utf8').trim().split('\n').map(l => l.split('\t')[0]);
      await page.addInitScript(lib); await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => !!window.MsaBrowser);
      await page.evaluate(c => window.B.open(c, 1), { assembly: { name: 'links', chromSizes: D + 'links.chrom.sizes' }, tracks: [{ url: D + 'split.vcf.gz', name: 'split', id: 's', arcs: 'on' }, { url: D + 'links.bam', name: 'links', id: 'a' }], locus: `${CA}:10001-13000` });
      const at = await page.evaluate(() => window.B.pick('split')); await page.mouse.click(at.x, at.y); await page.evaluate(() => window.B.detailReady());
      runs.push({ ...(await page.evaluate(() => window.B.openMate())), id: at.id });
    } finally { await cx.close(); }
  }
  const ms = runs.map(r => r.ms).sort((a, b) => a - b);
  return { runs, medianMs: ms[1], ok: runs.every(r => r.loci.length === 2 && r.cells.length === 2 && r.cells.every(n => n === 2)) };
}

const global = readFileSync(join(dist, 'genome-browser.global.js')), gz = gzipSync(global, { level: 9 }).length;
const report = {
  date: new Date().toISOString(),
  environment: { model: sh('sysctl', ['-n', 'hw.model']).trim(), cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, ramGiB: os.totalmem() / 2 ** 30, os: `${os.platform()} ${os.release()} ${os.arch()}`, node: process.version, samtools: sh('samtools', ['--version']).split('\n')[0] },
  method: { viewport: { width: 1440, height: 900 }, panMs: PAN_MS, gates: GATES, pan: 'wheel events (deltaX) on the track lane, one per animation frame, view bounces inside the contig; p95 of requestAnimationFrame intervals', decode: 'time from setLocus to the track holding and having drawn its data, with the bytes already in the worker page cache (a visit to another contig and back); cold load beside it includes the network', flags: 'headed and headless Chromium with background throttling off' },
  size: { globalBytes: global.length, globalGzipBytes: gz }, base: BASE ? { path: basename(BASE), commit: baseCommit, dist: 'packages/genome-browser/dist', note: 'the headed pass ran cross8, cross10, the joins paint, arcs8, bedpe8 and gt1 on this dist right after the head, in the same browser; the joins gates are judged against it (paired rule)' } : undefined, headed: undefined, headless: undefined, gates: []
};
let nameRes;
const args = ['--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'];
try {
  for (const mode of ['headed', 'headless']) {
    await quiet(mode);
    const browser = await chromium.launch({ headless: mode === 'headless', args });
    try { report.environment.browser ??= browser.version(); const page = await browser.newPage({ viewport: report.method.viewport }), pairedRun = mode === 'headed' && !!BASE; report[mode] = await scenarios(page, pairedRun); }
    finally { await browser.close(); }
    if (mode === 'headed') { await quiet('names'); const b2 = await chromium.launch({ headless: false, args }); try { nameRes = await names(b2); report.split = await splitOpen(b2); } finally { await b2.close(); } }
    console.log(`${mode}: refresh ${report[mode].refreshMs.toFixed(1)} ms`);
  }
} finally { await new Promise(r => server.close(r)); if (baseServer) await new Promise(r => baseServer.close(r)); }

// A display that refreshes at 60 Hz cannot show intervals under 16.7 ms, so the pan limit is the larger of 16 ms and 1.1 refresh intervals.
report.loadAverages = loads; for (const l of loads) console.log(`load before ${l.before}: ${l.load1} (waited ${l.waitedS} s${l.over ? ', OVER ' + l.target : ''})`); report.names = { generator: `seeded, ${GENES.toLocaleString('en-US')} gene lines on ${CONTIGS.length} contigs`, prep: prepOut, ...nameRes };
const H = report.headed, lim = Math.max(GATES.panMs, 1.1 * H.refreshMs), gate = (name, value, limit, ok = value <= limit, extra) => { report.gates.push({ name, value, limit, pass: ok, ...extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${typeof value === 'number' ? value.toFixed(1) : value} (limit ${limit})`); if (extra?.paired) console.log(`     paired against the base: ${JSON.stringify(extra.paired)}; absolute limit ${extra.absolute.limit.toFixed(2)} ${extra.absolute.pass ? 'met' : 'missed'}`); if (extra?.base) console.log(`     base: ${JSON.stringify(extra.base)}`); };
const B = H.base, headedLoad = loads.find(l => l.before === 'headed')?.load1;
if (!B) console.log('paired verdict needs AK_BENCH_BASE: the joins gates use their absolute limits');
// F32 paired rule: head p95 at most base p95 + 0.1 ms and head frames at least 0.95 of base frames; paint mean at most base + 0.3 ms. It counts at a recorded headed load of 8 or less.
const panPair = k => { const h = H[k].pan, b = B[k].pan; return { baseP95Ms: b.p95FrameMs, headP95Ms: h.p95FrameMs, p95DeltaMs: +(h.p95FrameMs - b.p95FrameMs).toFixed(3), baseFrames: b.frames, headFrames: h.frames, frameRatio: +(h.frames / b.frames).toFixed(4), headedLoad, loadAtMost8: Number.isFinite(headedLoad) && headedLoad <= 8 }; };
const pairOk = d => d.loadAtMost8 && d.p95DeltaMs <= 0.1 + 1e-9 && d.frameRatio >= 0.95;
const beside = k => B && { base: { p95Ms: B[k].pan.p95FrameMs, frames: B[k].pan.frames, medianMs: B[k].pan.medianFrameMs, frameRatio: +(H[k].pan.frames / B[k].pan.frames).toFixed(4), headedLoad } };
const joinsArgs = k => {
  const p = H[k].pan.p95FrameMs, valid = H[k].cross[0]?.joins === H[k].expectedJoins;
  if (!B) return [p, lim, valid && p <= lim];
  const d = panPair(k); return [p, +(d.baseP95Ms + 0.1).toFixed(2), valid && pairOk(d), { paired: d, absolute: { limit: lim, pass: p <= lim } }];
};
// arcs8 and bedpe8: 500 arcs per column, so curves equal the planted total; a join drawn beside an arc that its own column draws would show as a count above it (review 1)
const curveArgs = k => {
  const h = H[k];
  return [h.pan.p95FrameMs, lim, h.curves === h.expectedCurves && h.pan.p95FrameMs <= lim, { curves: { drawn: h.curves, arcs: h.expectedCurves, joins: h.joins }, ...beside(k) }];
};
const paintArgs = () => {
  const m = H.joinsPaint.meanMs, abs = +(GATES.joinsPaintBaseMs + 0.3).toFixed(2);
  if (!B) return [m, abs, H.joinsPaint.n === 300 && m <= GATES.joinsPaintBaseMs + 0.3];
  const bm = B.joinsPaint.meanMs, d = { baseMeanMs: bm, headMeanMs: m, deltaMs: +(m - bm).toFixed(3), headedLoad, loadAtMost8: Number.isFinite(headedLoad) && headedLoad <= 8 };
  return [m, +(bm + 0.3).toFixed(2), d.loadAtMost8 && B.joinsPaint.n === 300 && H.joinsPaint.n === 300 && m - bm <= 0.3 + 1e-9, { paired: d, absolute: { limit: abs, pass: m <= abs } }];
};
gate('BAM 100x decode and layout ms', H.reads100x.decodeLayoutMs, GATES.decodeMs);
gate('BAM 100x pan p95 ms', H.reads100x.pan.p95FrameMs, lim);
gate('BAM 100x coverage mismatches vs samtools depth', H.reads100x.coverage.mismatches, 0);
gate('Amplicon 10,000x coverage mismatches vs samtools depth', H.amplicon10000x.coverage.mismatches, 0);
gate('Amplicon 10,000x pan p95 ms', H.amplicon10000x.pan.p95FrameMs, lim);
gate('20 tracks pan p95 ms', H.tracks20.pan.p95FrameMs, lim);
gate('BigWig 250 Mb first draw ms', H.bigwig250Mb.firstDrawAfterZoomFetchMs, GATES.bigwigMs);
gate('prep 1,000,000-line GFF3 s', prepS, GATES.prepS);
gate('names: first exact search requests', nameRes.exactFirst.requests, GATES.exactReq);
gate('names: first exact search KB', nameRes.exactFirst.bytes / 1024, GATES.exactKB);
gate('names: first exact search hits', nameRes.exactFirst.hits, 1, nameRes.exactFirst.hits === 1);
gate('names: first prefix search requests', nameRes.prefixFirst.requests, GATES.prefixReq);
gate('names: first prefix search KB', nameRes.prefixFirst.bytes / 1024, GATES.prefixKB);
gate('names: first prefix search blocks read', nameRes.prefixFirst.blocks, 4, nameRes.prefixFirst.blocks === 4 && nameRes.prefixFirst.covered);
gate('names: second exact search requests', nameRes.exactAgain.requests, GATES.againReq);
gate('names: last keystroke to rows ms', nameRes.typeahead.ms, GATES.typeMs);
gate('6 frames at 20 px/base pan p95 ms', H.frames6['20pxPerBase'].pan.p95FrameMs, Math.max(GATES.framesMs, 1.1 * H.refreshMs));
gate('6 frames at 0.5 px/base pan p95 ms', H.frames6['0.5pxPerBase'].pan.p95FrameMs, Math.max(GATES.framesMs, 1.1 * H.refreshMs));
gate('8 regions pan p95 ms', H.regions8.pan.p95FrameMs, lim, H.regions8.regions === 8 && H.regions8.pan.p95FrameMs <= lim);
gate('4 regions, 30x reads, first draw over 1 region', H.regions4Reads.ratio, GATES.regionsReads);
gate(`ideogram draw ms per frame (mean of ${H.ideogram.withBands.n}, ${H.ideogram.contig}, ${H.ideogram.rows} rows)`, H.ideogram.withBands.meanMs, GATES.ideogramMs);
// Ungated rows: printed and recorded, no limit.
const rows = [], row = (name, value, note) => { rows.push({ name, value, note }); console.log(`ROW  ${name}: ${value} (${note})`); };
row('ideogram 20,000 bands', H.ideogram20k.paint.meanMs.toFixed(3) + ' ms per head paint', `1 region ${H.ideogram20k.widthPx.toFixed(0)} px wide, band width ${H.ideogram20k.bandWidthPx.toFixed(4)} px`);
row('ideogram 1,000,000 bands at 8 regions', H.ideogram1m8.pan.p95FrameMs.toFixed(1) + ' ms pan p95', `${H.ideogram1m8.regions} regions ${H.ideogram1m8.widthPx.toFixed(0)} px wide, band width ${H.ideogram1m8.bandWidthPx.toFixed(5)} px`);
row('arcs dense, 1 region of 30 kb', `${H.arcsDense.cold.firstDrawMs.toFixed(0)} ms first draw, ${H.arcsDense.pan.p95FrameMs.toFixed(1)} ms pan p95`, `${H.arcsDense.curves} of about ${H.arcsDense.keys} arcs drawn`);
row('joins paint, arcs 8 regions view', `${H.joinsPaint.meanMs.toFixed(3)} ms mean of ${H.joinsPaint.n}`, 'head paint of the build under test; its gate follows');
row('genotypes cold first draw, 1 region of 160 kb', `${H.gt1.cold.firstDrawMs.toFixed(0)} ms`, `${H.gt1.info.records[0]} records fetched, ${H.gt1.info.samples} samples`);
row('genotypes SVG export, 1 region', `${H.gtSvg.ms.toFixed(0)} ms`, `${H.gtSvg.bytes} bytes, ${H.gtSvg.errors.length} Genotypes errors`);
row('genotypes cold read, 8 regions of 2,000 variants', `${H.gtWide.cold.firstDrawMs.toFixed(0)} ms first draw, ${H.gtWide.redrawPuts} matrices drawn in a settled redraw`, `records per pane ${H.gtWide.info.records.join(' ')}, ${H.gtWide.errors.length} Genotypes errors`);
row('first draw 2 regions, links on / off', `${H.links2.cold.loadMs.toFixed(0)} ms / ${H.links2off.cold.loadMs.toFixed(0)} ms`, `links.bam at ${H.links2.links} links on, ${H.links2off.links} with mateLinks: false`);
row('2 alignment tracks with links', `${H.links2x.perTrackLinks.join(' and ')} links`, `2 tracks of links.bam, ${H.links2x.cold.loadMs.toFixed(0)} ms first draw, pan p95 ${H.links2x.pan.p95FrameMs.toFixed(1)} ms`);
row('SVG export 2 regions, 500 links', `${H.linksSvg.svg.ms.toFixed(0)} ms`, `${H.linksSvg.svg.bytes} bytes, ${H.linksSvg.links} links`);
for (const [k, f] of [['links2', 'links.bam, 2 regions'], ['links8', 'links.bam, 8 regions of 3 kb'], ['sa2', 'sa.bam, 2 regions'], ['links2x', '2 tracks of links.bam'], ['splitPan', 'split.vcf.gz, 2 regions'], ['cross8', 'cross.vcf.gz, 8 regions'], ['cross10', 'cross10.vcf.gz, 8 regions']]) row(`headless pan p95, ${f}`, `${report.headless[k].pan.p95FrameMs.toFixed(1)} ms`, `${report.headless[k].pan.frames} frames, median ${report.headless[k].pan.medianFrameMs.toFixed(1)} ms`);
report.rows = rows;
gate('5,000 hidden tracks: createBrowser ms', H.many.bootMs, GATES.manyMs);
gate('5,000 hidden tracks: selector open ms', H.many.selMs, GATES.selMs);
gate('5,000 hidden tracks: filter keystroke ms', H.many.filterMs, GATES.filterMs);
gate('5,000 hidden tracks: toggle in a folder of 200 rows ms', H.many.toggleMs, GATES.toggleMs, H.many.sameLi && H.many.rows === 200 && H.many.toggleMs <= GATES.toggleMs);
gate('5,000 hidden tracks: requests to hidden track URLs', H.many.hiddenReq, GATES.hiddenReq);
gate('multi-signal 50 sources heatmap 8 regions pan p95 ms', H.multi50.pan.p95FrameMs, lim, H.multi50.layout === 'heatmap' && H.multi50.pan.p95FrameMs <= lim);
gate('multi-signal 12 sources stacked pan p95 ms', H.multi12.pan.p95FrameMs, lim, H.multi12.layout === 'stacked' && H.multi12.pan.p95FrameMs <= lim);
gate('arcs 8 regions of 3 kb, VCF, 500 arcs each, pan p95 ms', ...curveArgs('arcs8'));
gate('arcs 8 regions of 3 kb, BEDPE, 500 arcs each, pan p95 ms', ...curveArgs('bedpe8'));
gate('joins 8 regions across contigs, 500 joins, pan p95 ms', ...joinsArgs('cross8'));
gate('joins 8 regions, 1 key in 10 crossing, pan p95 ms', ...joinsArgs('cross10'));
gate('joins paint, arcs 8 regions view, nothing crossing, mean ms', ...paintArgs());
const gtOk = (g, run) => run.p95FrameMs <= lim && g.redrawPuts === g.panes && g.errors.length === 0 && g.info.matrix.filter(m => m > 0).length === g.panes;
gate('genotypes 1 region, 1,600 variants, 2,504 samples at 1 px, pan p95 ms', H.gt1.pan.p95FrameMs, lim, gtOk(H.gt1, H.gt1.pan), beside('gt1'));
gate('genotypes 8 regions, 6,000 records, 15,024,000 cells, pan p95 ms', H.gt8.pan.p95FrameMs, lim, gtOk(H.gt8, H.gt8.pan));
gate('genotypes 8 regions, 240 one-row wheel events, scroll p95 ms', H.gtScroll.scroll.p95FrameMs, lim, H.gtScroll.puts === 8 && H.gt8.errors.length === 0 && H.gtScroll.scroll.rowsMoved === 240 && H.gtScroll.scroll.p95FrameMs <= lim);
gate('split open, BND pair, call to both columns drawn, cold ms', report.split.medianMs, 300, report.split.ok && report.split.medianMs <= 300, { runsMs: report.split.runs.map(r => r.ms) });
gate('read links 2 regions, 500 links, pan p95 ms', H.links2.pan.p95FrameMs, lim, H.links2.links === 500 && H.links2.pan.p95FrameMs <= lim, { links: H.links2.links });
gate('read links 8 regions of 3 kb, 500 links, pan p95 ms', H.links8.pan.p95FrameMs, lim, H.links8.links === 500 && H.links8.pan.p95FrameMs <= lim, { links: H.links8.links });
gate('SA links at the cap, 2 regions, pan p95 ms', H.sa2.pan.p95FrameMs, lim, H.sa2.split === 500 && H.sa2.pan.p95FrameMs <= lim, { split: H.sa2.split });
gate('read links paint, 8 regions, added mean ms', H.linksPaint.addedMeanMs, 1.5, H.linksPaint.addedMeanMs <= 1.5, { links: H.linksPaint.on.links, onMeanMs: H.linksPaint.on.meanMs, offMeanMs: H.linksPaint.off.meanMs });
gate('genome-browser.global.js gzip KB', gz / 1024, GATES.globalGzipKB);
report.panLimitMs = lim;
writeFileSync(output, JSON.stringify(report, null, 2) + '\n'); console.log(`Report: ${output}`);
process.exit(report.gates.every(g => g.pass) ? 0 : 1);
