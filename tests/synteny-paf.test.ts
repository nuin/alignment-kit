import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newSession, openSynteny, windowOf } from '../src/synteny/load';
import { prep } from '../src/synteny/prep';
import { ESTIMATE, identityFromCigar, identityFromCs, PafLineParser, splitPanSN } from '../src/synteny/paf';
const row = (tags: string[], m = 22, b = 30) => ['q', 1000, 0, 30, '+', 't', 5000, 100, 130, m, b, 60, ...tags].join('\t');
const one = (l: string) => { const p = new PafLineParser(); return [...p.push(l + '\n'), ...p.end()][0]; };
describe('identity', () => {
  it('resolves mixed CIGARs across all aligned bases, including known matches and mismatches', () => {
    const cg = '3=6M2I1X3D', expected = { exact: false, gap: Math.fround(8 / 12), blast: Math.fround(8 / 15) };
    expect(identityFromCigar(cg, 8)).toEqual(expected);
    expect(identityFromCigar(cg, 1, 7)).toEqual(expected);
    expect(identityFromCigar(cg, 10, 5)).toBeNull();
    expect(identityFromCigar(cg)).toBeNull();
    expect(one(row(['cg:Z:9M1X', 'cs:Z::9*ag'], 9, 10))).toMatchObject({ identity: Math.fround(0.9), source: 1 });
    expect(one(row(['cg:Z:9M1X', 'cs:Z::9'], 9, 10))).toMatchObject({ identity: Math.fround(0.9), source: 3 });
  });
  it('reads the same mixed, gapped identities and sources from PAF and prepared .syn', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mixed-cigar-')), input = join(dir, 'a.paf'), out = join(dir, 'a.syn');
    const record = 'q\t100\t0\t12\t+\tt\t100\t0\t13\t8\t15\t60\tcg:Z:3=6M2I1X3D';
    const text = record + '\tcs:Z::8*ag+ac*ag-ttt\n' + record;
    try {
      await writeFile(input, text);
      await prep([input, '-o', out]);
      for (const alignments of [{ text }, new Blob([await readFile(out)])]) {
        const session = newSession();
        await openSynteny({ alignments }, session);
        const { rec } = await windowOf(session, 't', 0, 0, 100);
        expect([...rec!.id]).toEqual([Math.fround(8 / 12), Math.fround(8 / 12)]);
        expect([...rec!.src]).toEqual([1, 3]);
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it('cg with = and X is exact', () => {
    const r = one(row(['cg:Z:10=1X3=2I5=1D4=']));
    expect(r.identity).toBe(Math.fround(22 / 25)); expect(r.blast).toBe(Math.fround(22 / 26)); expect(r.blast).toBeCloseTo(0.846153, 5); expect(r.source).toBe(0);
  });
  it('cs gives the same values, source 1', () => {
    const r = one(row(['cs:Z::10*ag:3+ac:5-g:4']));
    expect(r.identity).toBe(Math.fround(22 / 25)); expect(r.blast).toBe(Math.fround(22 / 26)); expect(r.source).toBe(1);
    expect(identityFromCs('=ACGT*ag')?.gap).toBeCloseTo(4 / 5);
    expect(identityFromCs('~gt10ag')).toBeNull(); expect(identityFromCs('')).toBeNull();
    expect(one(row(['cs:Z:~gt10ag', 'gi:f:0.9']))).toMatchObject({ identity: Math.fround(0.9), source: 2 });
    expect(one(row(['cs:Z:~gt10ag']))).toMatchObject({ source: 6 });
  });
  it('cg with M uses column 10 or NM', () => {
    const r = one(row(['cg:Z:15M2I3M'], 16, 20));
    expect(r.source).toBe(3); expect(r.identity).toBe(Math.fround(16 / 19));
    expect(identityFromCigar('15M2I3M', undefined, 3)).toMatchObject({ exact: false, gap: Math.fround(17 / 19) });
    expect(identityFromCigar('15M', 99)).toBeNull(); expect(identityFromCigar('15M')).toBeNull(); expect(identityFromCigar('')).toBeNull();
    expect(identityFromCigar('10=')).toMatchObject({ exact: true, gap: 1 });
    expect(identityFromCigar('2I3D', 0)).toMatchObject({ exact: false, gap: 0 });
    expect(one(row(['cg:Z:2I3D'], 0, 5))).toMatchObject({ identity: 0, source: 3 });
  });
  it('falls through gi, de, dv, block', () => {
    expect(one(row(['gi:f:0.95']))).toMatchObject({ identity: Math.fround(0.95), source: 2 });
    expect(one(row(['de:f:0.012']))).toMatchObject({ identity: Math.fround(0.988), source: 4 });
    expect(one(row(['dv:f:0.02']))).toMatchObject({ identity: Math.fround(0.98), source: 5 });
    expect(one(row([]))).toMatchObject({ identity: Math.fround(22 / 30), source: 6 });
    expect(one(row(['de:f:2', 'dv:f:x'], 5, 0)).identity).toBe(0);
    expect([...ESTIMATE]).toEqual([5, 6]);
  });
  it('reads tp, keeps cigar on request, ignores unknown tags', () => {
    const r = one(row(['tp:A:I', 'zz:i:1', 'cg:Z:30=']));
    expect(r.tp).toBe(2); expect(r.cg).toBeUndefined();
    for (const v of ['constructor', '__proto__', 'toString']) expect(one(row([`tp:A:${v}`])).tp).toBe(0);
    const p = new PafLineParser({ keepCigar: true }), q = p.push(row(['tp:A:?', 'cs:Z::30', 'cg:Z:30=']) + '\n')[0];
    expect(q.cg).toBe('30='); expect(q.cs).toBe(':30'); expect(q.tp).toBe(0);
  });
});
describe('parser', () => {
  const text = readFileSync(new URL('./fixtures/synteny/messy.paf', import.meta.url), 'utf8');
  it('skips unmapped, short and blank lines with counts (CRLF, trailing blank)', () => {
    const p = new PafLineParser(), r = [...p.push(text), ...p.end()];
    expect(r.map(x => x.qName)).toEqual(['q1', 'q4', 'q5']);
    expect(p.skipped).toEqual({ unmapped: 1, short: 1 });
    expect(p.warnings).toEqual(['1 unmapped lines skipped', '1 lines with fewer than 12 columns skipped']);
    expect(r[1]).toMatchObject({ strand: -1, tp: 1, source: 4, line: 5 });
  });
  it('counts invalid lines and updates the warning', () => {
    const p = new PafLineParser(); p.push('a\t1\t0\t5\t?\tt\t9\t0\t5\t1\t5\t0\n'); p.push('a\t1\t5\t5\t+\tt\t9\t0\t5\t1\t5\t0\n'); p.push('a\tx\t0\t5\t+\tt\t9\t0\t5\t1\t5\t0\n');
    expect(p.skipped.invalid).toBe(3); expect(p.warnings).toEqual(['3 invalid lines skipped']);
  });
  it('gives the same records for any chunking', () => {
    const a = new PafLineParser(), all = [...a.push(text), ...a.end()];
    for (const k of [1, 7, 33]) {
      const p = new PafLineParser(), out = [];
      for (let i = 0; i < text.length; i += k) out.push(...p.push(text.slice(i, i + k)));
      out.push(...p.end()); expect(out).toEqual(all); expect(p.skipped).toEqual(a.skipped);
    }
  });
});
describe('PanSN', () => {
  it('splits exactly two #, keeps others whole', () => {
    expect(splitPanSN('HG002#1#chr1')).toEqual({ genome: 'HG002#1', contig: 'chr1' });
    expect(splitPanSN('scaffold#12')).toEqual({ genome: null, contig: 'scaffold#12' });
    expect(splitPanSN('chr1')).toEqual({ genome: null, contig: 'chr1' });
    expect(splitPanSN('a#b#c#d')).toEqual({ genome: null, contig: 'a#b#c#d' });
  });
});
