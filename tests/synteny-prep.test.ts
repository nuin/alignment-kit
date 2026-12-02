import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepAt, run } from '../bin/msa-canvas.mjs';
import { buildModel } from '../src/synteny/model';
import { PafLineParser } from '../src/synteny/paf';
import { MAX_RECORDS, prep, prepOptions } from '../src/synteny/prep';
import { nodeFileSource } from '../src/synteny/node-source';
import { SynReader } from '../src/synteny/syn';
const dir = mkdtempSync(join(tmpdir(), 'syn-prep-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const newest = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((a, e) => Math.max(a, e.isDirectory() ? newest(join(d, e.name)) : statSync(join(d, e.name)).mtimeMs), 0);
beforeAll(() => { if (!existsSync('dist/synteny-prep.js') || !existsSync('dist/index.js') || statSync('dist/synteny-prep.js').mtimeMs < newest('src')) execFileSync('node', ['scripts/build.mjs'], { stdio: 'ignore' }); }, 180_000);
const paf = (n: number, name = 'chr1') => Array.from({ length: n }, (_, i) => ['q1', 100000, i * 100, i * 100 + 80, i % 5 ? '+' : '-', name, 200000, i * 100, i * 100 + 80, 70, 80, 60, 'tp:A:P', `cg:Z:${40}=1X${39}=`, 'cs:Z::40*ag:39'].join('\t')).join('\n') + '\n';
const file = (n: string, body: string | Buffer) => { const p = join(dir, n); writeFileSync(p, body); return p; };
describe('prep', () => {
  it('writes a .syn that reads back like the in-memory model, reproducibly', async () => {
    const inp = file('a.paf', paf(500) + '\r\n\n'), out = join(dir, 'a.syn'), out2 = join(dir, 'a2.syn');
    const msg = await prep([inp, '-o', out, '--keep-cigar']); await prep(['-o', out2, inp, '--keep-cigar']);
    expect(msg).toMatch(/wrote .*a\.syn: 500 records, \d+ bytes/); expect(readFileSync(out).equals(readFileSync(out2))).toBe(true);
    expect(readdirSync(dir).some(f => f.includes('.tmp-'))).toBe(false);
    const r = await SynReader.open(nodeFileSource(out)), p = new PafLineParser({ keepCigar: true }), m = buildModel([...p.push(paf(500)), ...p.end()], { targetName: 'a', queryName: 'a' });
    expect(r.header.inputName).toBe('a.paf'); expect(r.header.inputSha256).toMatch(/^[0-9a-f]{64}$/); expect(r.target.genome).toEqual(['a']);
    const w = await r.window('t', 0, 0, 1e6); expect([...w.rec!.line]).toEqual([...m.rec.line]); expect([...w.rec!.id]).toEqual([...m.rec.id]);
    expect(await r.cigar(7)).toEqual({ cg: '40=1X39=', cs: ':40*ag:39' });
    expect((await SynReader.open(nodeFileSource(out))).header.records).toBe(500);
  });
  it('accepts gzip input, fai files and genome names, and omits cigars by default', async () => {
    const inp = file('b.paf.gz', gzipSync(paf(20))), out = join(dir, 'b.syn');
    const tf = file('t.fai', 'chr0\t5\t0\t5\t6\nchr1\t200000\t0\t5\t6\n'), qf = file('q.fai', 'q1\t100000\t0\t5\t6\n');
    const msg = await prep([inp, '-o', out, '--target-fai', tf, '--query-fai', qf, '--name-target', 'T', '--name-query', 'Q']);
    expect(msg).toContain('20 records');
    const r = await SynReader.open(nodeFileSource(out)); expect(r.target.name).toEqual(['chr0', 'chr1']); expect(r.target.genome).toEqual(['T', 'T']); expect(r.query.genome).toEqual(['Q']);
    expect(await r.cigar(1)).toBeNull();
    expect((await prep([file('c.paf', paf(2)), '-o', join(dir, 'c.syn')]))).toContain('wrote');
    expect((await SynReader.open(nodeFileSource(join(dir, 'c.syn')))).target.genome).toEqual(['c']);
  });
  it('reports skipped lines as warnings', async () => {
    const msg = await prep([file('d.paf', paf(2) + '*\t0\t0\t0\t+\t*\t0\t0\t0\t0\t0\t0\n'), '-o', join(dir, 'd.syn')]);
    expect(msg).toMatch(/warning: 1 unmapped lines skipped/);
  });
  it('stops above the record limit with the count in the message', async () => {
    expect(MAX_RECORDS).toBe(50_000_000);
    await expect(prep([file('e.paf', paf(3)), '-o', join(dir, 'e.syn')], 2)).rejects.toThrow(/at least 3 records exceed the prep limit of 2/);
    expect(existsSync(join(dir, 'e.syn'))).toBe(false);
  });
  it('stops before the heap is exhausted and streams gzip and plain input in small chunks', async () => {
    await expect(prep([file('i.paf', paf(50)), '-o', join(dir, 'i.syn')], MAX_RECORDS, () => 0.9)).rejects.toThrow(/ran out of memory after at least \d+ records/);
    const big = paf(60000), a = await prep([file('j.paf', big), '-o', join(dir, 'j.syn')]), b = await prep([file('j.paf.gz', gzipSync(big)), '-o', join(dir, 'j2.syn')]);
    expect(a).toContain('60000 records'); expect(b).toContain('60000 records');
    expect(readFileSync(join(dir, 'j.syn')).subarray(64, 400).toString('latin1').match(/"inputSha256":"[0-9a-f]{64}"/)![0]).toBe(`"inputSha256":"${createHash('sha256').update(big).digest('hex')}"`);
    await expect(prep([file('k.paf.gz', Buffer.from([31, 139, 8, 0, 1, 2, 3])), '-o', join(dir, 'k.syn')])).rejects.toThrow();
  });
  it('rejects missing or extra arguments and unreadable files', async () => {
    await expect(prep([])).rejects.toThrow(/Expected one PAF file/);
    await expect(prep([file('f.paf', paf(1))])).rejects.toThrow(/Missing -o/);
    await expect(prep([join(dir, 'none.paf'), '-o', join(dir, 'x.syn')])).rejects.toThrow(/Cannot read .*none\.paf/);
    await expect(prep([file('g.paf', paf(1)), '-o', join(dir, 'x.syn'), '--target-fai', join(dir, 'none.fai')])).rejects.toThrow(/Cannot read .*none\.fai/);
    await expect(prep([file('g.paf', paf(1)), '-o', join(dir, 'nodir', 'x.syn')])).rejects.toThrow();
    expect(await prep(['--help'])).toMatch(/Usage: msa-canvas synteny prep/);
  });
});
describe('prepAt', () => {
  it('treats the value of every prep option as a value, not a positional', () => {
    for (const [k, o] of Object.entries(prepOptions)) if (o.type === 'string') for (const f of [`--${k}`, ...('short' in o ? [`-${o.short}`] : [])]) expect(prepAt([f, 'v', 'synteny', 'prep', 'x']), f).toEqual([2, 3]);
    expect(prepAt(['synteny', 'prep'])).toEqual([0, 1]); expect(prepAt(['synteny', 'x'])).toBeNull();
  });
  it('reports an error inside the prep module in place of calling it missing', () => {
    const at = (body?: string) => { const d = mkdtempSync(join(dir, 'bin-')); mkdirSync(join(d, 'bin')); copyFileSync('bin/msa-canvas.mjs', join(d, 'bin', 'msa-canvas.mjs')); if (body !== undefined) { mkdirSync(join(d, 'dist')); writeFileSync(join(d, 'dist', 'synteny-prep.js'), body); } return spawnSync('node', [join(d, 'bin', 'msa-canvas.mjs'), 'synteny', 'prep', 'x'], { encoding: 'utf8' }).stderr; };
    expect(at()).toMatch(/dist\/synteny-prep\.js is missing/); expect(at('throw new SyntaxError("boom");')).toContain('boom'); expect(at('import "./nope.js";')).toMatch(/nope\.js/);
    expect(at('import "./nope.js";')).not.toMatch(/is missing/);
  });
});
describe('node file source', () => {
  it('reads ranges, the whole file and the size', async () => {
    const s = nodeFileSource(file('s.bin', Buffer.from('0123456789')));
    expect(await s.size()).toBe(10); expect(new TextDecoder().decode(await s.read(2, 5))).toBe('234'); expect(new TextDecoder().decode(await s.read(8, 99))).toBe('89'); expect((await s.read(5, 5)).length).toBe(0); expect((await s.all()).length).toBe(10);
  });
});
describe('msa-canvas CLI', () => {
  it('dispatches `synteny prep` and leaves other calls alone', async () => {
    const out = join(dir, 'cli.syn');
    expect(await run(['synteny', 'prep', file('h.paf', paf(3)), '-o', out])).toContain('wrote');
    expect(await run(['-o', join(dir, 'cli2.syn'), 'synteny', 'prep', file('h2.paf', paf(3))])).toContain('3 records');
    expect(existsSync(out)).toBe(true);
    const fa = file('x.fa', '>a\nACGT\n>b\nAC-T\n'), html = join(dir, 'x.html');
    expect(await run([fa, '-o', html])).toBe(''); expect(readFileSync(html, 'utf8')).toContain('<html');
    await expect(run(['synteny', file('h.paf', paf(1))])).rejects.toThrow(/Cannot read|Expected one alignment|alignment/);
    expect((await run(['--help']))).toContain('synteny prep');
  });
});
