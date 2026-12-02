import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { ticks } from '../src/synteny/axis';
import { openSynteny, newSession } from '../src/synteny/load';
import { buildLod, buildSummary } from '../src/synteny/lod';
import { buildModel } from '../src/synteny/model';
import { MAXLINE, PafLineParser } from '../src/synteny/paf';
import { prep } from '../src/synteny/prep';
import { inflateContigs } from '../src/synteny/syn';
const row = (i: number, tl = 1e8, te = i * 100 + 80) => ['q1', 1e8, i * 100, i * 100 + 80, '+', 'chr1', tl, i * 100, te, 70, 80, 60, 'tp:A:P'].join('\t');
const paf = (n: number) => Array.from({ length: n }, (_, i) => row(i)).join('\n') + '\n';
describe('syn contigs section', () => {
  it('rejects a gzip bomb over 64 MiB and reads a small section', async () => {
    await expect(inflateContigs(new Uint8Array(gzipSync(Buffer.alloc(65 * 2 ** 20))))).rejects.toThrow('too large');
    expect(new TextDecoder().decode(await inflateContigs(new Uint8Array(gzipSync('{"a":1}'))))).toBe('{"a":1}');
    await expect(inflateContigs(new Uint8Array([1, 2, 3]))).rejects.toThrow('not valid gzip');
  });
});
describe('prep temp file', () => {
  it('ignores a planted file at the old predictable name and leaves no temp file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'syn-sec-')), out = join(dir, 'o.syn'), bait = join(dir, 'bait'), old = `${out}.tmp-${process.pid}`;
    try {
      writeFileSync(bait, 'keep'); symlinkSync(bait, old); writeFileSync(join(dir, 'a.paf'), paf(20));
      await prep([join(dir, 'a.paf'), '-o', out]);
      expect(readFileSync(bait, 'utf8')).toBe('keep'); expect(readFileSync(out).subarray(0, 6).toString()).toBe('MSASYN');
      expect(readdirSync(dir).filter(f => f.includes('.tmp-') && f !== `o.syn.tmp-${process.pid}`)).toEqual([]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
describe('PAF reading limits', () => {
  it('skips a line longer than the pending cap as invalid and keeps parsing', () => {
    const p = new PafLineParser(), big = 'x'.repeat(MAXLINE + 1), out = [...p.push(big.slice(0, 1 << 23)), ...p.push(big.slice(1 << 23)), ...p.push('tail\n' + row(1) + '\n'), ...p.end()];
    expect(out).toHaveLength(1); expect(p.skipped.invalid).toBe(1); expect(p.warnings).toEqual(['1 invalid lines skipped']);
  });
  it('counts a line that ends past its contig as invalid', () => {
    const p = new PafLineParser(), out = [...p.push(row(0, 1000, 1001) + '\n' + row(0, 1000, 80) + '\n'), ...p.end()];
    expect(out).toHaveLength(1); expect(p.skipped.invalid).toBe(1);
    const q = new PafLineParser(); q.push(['q', 100, 0, 101, '+', 't', 500, 0, 50, 5, 50, 60].join('\t') + '\n'); expect(q.skipped.invalid).toBe(1);
  });
  it('stops decoding once the record limit is reached and still counts the rest', async () => {
    const text = paf(60000), spy = vi.spyOn(PafLineParser.prototype, 'push'), o = await openSynteny({ alignments: { text } }, newSession(), undefined, undefined, { records: 10, bytes: 1e9 });
    expect(o.records).toBe(10); expect(spy.mock.calls.length).toBeLessThanOrEqual(2); expect(o.warnings[0]).toContain('59990 of 60000 PAF records not loaded'); spy.mockRestore();
  });
  it('reports a lower bound when a gzip PAF stops early', async () => {
    const gz = (() => { const b = gzipSync(paf(60000)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; })(), o = await openSynteny({ alignments: gz }, newSession(), undefined, undefined, { records: 1e6, bytes: 1 << 20 });
    expect(o.records).toBeLessThan(60000); expect(o.warnings[0]).toMatch(/^at least \d+ of at least \d+ PAF records not loaded/);
  });
});
describe('record ends past the contig', () => {
  it('clamps binning to the contig length and caps grid cells', () => {
    const m = buildModel([...new PafLineParser().push(row(0, 1000, 80) + '\n')]);
    m.rec.te[0] = 1e15; m.rec.qe[0] = 1e15;
    const t0 = Date.now(), lod = buildLod(m.rec, m.target, m.query), sum = buildSummary(m.rec, m.target, m.query);
    expect(Date.now() - t0).toBeLessThan(2000); expect(sum.grid!.cells.size).toBeLessThanOrEqual(512 * 512);
    for (const l of lod) for (let i = 0; i < l.n; i++) expect(l.te[i]).toBeLessThanOrEqual(200000);
    expect(buildLod(m.rec, m.target).length).toBe(0);
  });
});
describe('ticks', () => {
  it('returns no ticks when the step underflows', () => {
    expect(ticks(1e9, 1e9 + 1e-6)).toEqual([]); expect(ticks(0, 5e-324)).toEqual([]); expect(ticks(0, Number.MAX_VALUE * 2)).toEqual([]);
    expect(ticks(0, 100, 10)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(ticks(0, 1e300, 5).length).toBeLessThanOrEqual(20);
  });
});
