// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { byteSource } from '../src/genome/source';
import { parseFai, readSlice } from '../src/synteny/fai';
import { blockToAlignment, planBlock, revComp, targetColumn, openBlock, type BlockRec } from '../src/synteny/msa';
import { createSyntenyViewer } from '../src/synteny/viewer';
const rows = (a: any) => [0, 1].map(r => String.fromCharCode(...a.codes.subarray(r * a.width, (r + 1) * a.width)));
const fasta = (name: string, seq: string, lb: number, nl: string) => { const h = `>${name}${nl}`, body = seq.match(new RegExp(`.{1,${lb}}`, 'g'))!.join(nl) + nl; return { text: h + body, fai: `${name}\t${seq.length}\t${h.length}\t${lb}\t${lb + nl.length}\n` }; };
const seq = (n: number) => Array.from({ length: n }, (_, i) => 'ACGT'[(i * 7 + (i >> 2)) % 4]).join('');
describe('fai slicing', () => {
  for (const [lb, nl] of [[60, '\n'], [80, '\r\n']] as const) it(`reads across line breaks with ${lb}/${lb + nl.length}`, async () => {
    const s = seq(250), f = fasta('chr1', s, lb, nl), src = byteSource({ text: f.text }), fai = parseFai(f.fai);
    expect(await readSlice(src, fai, 'chr1', lb - 5, lb + 7)).toBe(s.slice(lb - 5, lb + 7)); expect(await readSlice(src, fai, 'chr1', 0, 250)).toBe(s);
    expect(await readSlice(src, fai, 'chr1', 240, 250)).toBe(s.slice(240)); expect(await readSlice(src, fai, 'chr1', 5, 5)).toBe('');
  });
  it('rejects bad input', async () => {
    expect(() => parseFai('a\t10\t3\t5\t6\t0\n')).toThrow('FASTQ'); expect(() => parseFai('a\tx\t3\t5\t6\n')).toThrow('Bad .fai'); expect(parseFai('\n').size).toBe(0);
    const f = fasta('c', seq(50), 10, '\n'), src = byteSource({ text: f.text }), fai = parseFai(f.fai);
    await expect(readSlice(src, fai, 'zz', 0, 1)).rejects.toThrow('not in the .fai'); await expect(readSlice(src, fai, 'c', 0, 51)).rejects.toThrow('outside');
    await expect(readSlice(src, parseFai('c\t90\t3\t10\t11\n'), 'c', 80, 90)).rejects.toThrow('does not match');
  });
});
describe('revComp', () => {
  it('keeps case and swaps IUPAC pairs', () => { expect(revComp('ACGTRYKMBVDHSWNacgt')).toBe('acgtNWSDHBVKMRYACGT'); expect(revComp('AU-*')).toBe('*-AT'); });
});
const rec = (o: Partial<BlockRec> = {}): BlockRec => ({ tName: 'chr1', tStart: 1000, tEnd: 1008, qName: 'q1', qStart: 100, qEnd: 107, strand: 1, ...o });
describe('blockToAlignment', () => {
  it('places a deletion for + records, cg and cs alike', () => {
    for (const c of [{ cg: '4M1D3M' }, { cs: ':4-g:3' }, { cs: '=AACC-g=GTT' }, { cg: '2=1X1=1D3=' }]) { const a = blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', c); expect(rows(a)).toEqual(['AACCGGTT', 'AACC-GTT']); expect(a.rows.map(r => r.metadata?.start)).toEqual([1001, 101]); expect(a.metadata.format).toBe('synteny-block'); }
  });
  it('places an insertion', () => { const a = blockToAlignment(rec({ tEnd: 1006, qEnd: 108 }), 'ACGTAC', 'ACGTTTAC', { cg: '3M2I3M' }); expect(rows(a)).toEqual(['ACG--TAC', 'ACGTTTAC']); });
  it('reverse-complements - records and numbers the query from its end', () => {
    const a = blockToAlignment(rec({ strand: -1 }), 'AACCGGTT', 'AACGGTT', { cg: '4M1D3M' }); expect(rows(a)).toEqual(['AACCGGTT', 'AACC-GTT']);
    expect(a.rows.map(r => r.metadata?.start)).toEqual([1001, 107]); expect(a.rows[1].name).toBe('q1:101-107 (-)');
    const f = blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', { cg: '4M1D3M' }); expect(f.rows[1].name).toBe('q1:101-107 (+)');
  });
  it('cuts 300,000 columns to 200,000 around the center', () => {
    const r = rec({ tStart: 0, tEnd: 300000, qStart: 0, qEnd: 300000 }), s = 'A'.repeat(300000), c = { cg: '300000M' };
    let a = blockToAlignment(r, s, s, c); expect(a.width).toBe(200000); expect(a.rows[0].metadata?.start).toBe(50001); expect((a.metadata.synteny as any).truncated).toBe(true); expect((a.metadata.synteny as any).columns).toBe(300000);
    a = blockToAlignment(r, s, s, c, { center: 10 }); expect(a.rows[0].metadata?.start).toBe(1); a = blockToAlignment(r, s, s, c, { center: 299990 }); expect(a.rows[0].metadata?.start).toBe(100001);
    a = blockToAlignment(r, s, s, c, { max: 1000, center: 500 }); expect(a.width).toBe(1000);
  });
  it('names the column range when truncated and not otherwise', () => {
    const r = rec({ tStart: 0, tEnd: 300000, qStart: 0, qEnd: 300000 }), s = 'A'.repeat(300000);
    expect(blockToAlignment(r, s, s, { cg: '300000M' }).name).toBe('chr1 vs q1 (columns 50001-250000 of 300000)'); expect(blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', { cg: '4M1D3M' }).name).toBe('chr1 vs q1');
  });
  it('truncates a - record from the query end and accepts a zero-length target', () => {
    const q = 'ACGTACGTAC', r = rec({ tEnd: 1010, qStart: 100, qEnd: 110, strand: -1 }), a = blockToAlignment(r, 'A'.repeat(10), q, { cg: '10M' }, { max: 4, center: 8 });
    expect(rows(a)[1]).toBe(revComp(q).slice(6, 10)); expect(a.rows.map(x => x.metadata?.start)).toEqual([1007, 104]); expect(a.rows[1].name).toBe('q1:101-104 (-)'); expect(a.name).toContain('(columns 7-10 of 10)');
    const z = blockToAlignment(rec({ tEnd: 1000, qEnd: 103, strand: -1 }), '', 'AAC', { cg: '3I' }); expect(rows(z)).toEqual(['---', 'GTT']);
  });
  it('keeps numbering when the window starts after an indel and for - records', () => {
    const r = rec({ tEnd: 1008, qEnd: 108, strand: -1 }), a = blockToAlignment(r, 'AAAACCCC', revComp('AAGGCCCC'), { cg: '8M' }, { max: 4, center: 6 });
    expect(rows(a)).toEqual(['CCCC', 'CCCC']); expect(a.rows.map(x => x.metadata?.start)).toEqual([1005, 104]);
    const b = blockToAlignment(rec({ tEnd: 1008, qEnd: 107 }), 'AACCGGTT', 'AACCGTT', { cg: '4M1D3M' }, { max: 4, center: 6 }); expect(rows(b)).toEqual(['GGTT', '-GTT']); expect(b.rows.map(x => x.metadata?.start)).toEqual([1005, 105]);
  });
  it('rejects mismatched input', () => {
    expect(() => blockToAlignment(rec(), 'AAC', 'AACCGTT', { cg: '4M1D3M' })).toThrow('lengths'); expect(() => blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', { cg: '4M3M' })).toThrow('CIGAR spans'); expect(() => blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', {})).toThrow('no CIGAR');
    expect(() => blockToAlignment(rec(), 'AACCGGTT', 'AACCGTT', { cg: '4M1D3M' }, { center: 0 })).not.toThrow(); expect(planBlock(rec({ tEnd: 1011 }), { cs: ':4~ag3ct-g:3' }).total).toBe(11);
  });
  it('maps a target base to its column', () => { const r = rec(), c = { cg: '2M2I2M1D3M' }; expect([0, 1, 2, 3, 4, 5, 6, 7].map(t => targetColumn(r, c, t))).toEqual([0, 1, 4, 5, 6, 7, 8, 9]); expect(targetColumn(r, c, 99)).toBe(10); });
});
const tt = seq(40), qq = seq(40).split('').reverse().join('');
const paf = (strand: string, cg: string, qe = 20) => ['q1', 40, 5, qe, strand, 'chr1', 40, 10, 26, 14, 16, 60, 'tp:A:P', `cg:Z:${cg}`].join('\t') + '\n';
let spy: any;
beforeEach(() => { spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true }) as any); });
afterEach(() => { spy.mockRestore(); });
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const ctx = async (p: string, extra: any = {}) => {
  const tf = fasta('chr1', tt, 12, '\n'), qf = fasta('q1', qq, 7, '\r\n'), el = document.createElement('div'); document.body.appendChild(el);
  const v = createSyntenyViewer(el, { worker: false }); await v.load({ alignments: { text: p }, targetFai: { text: tf.fai }, queryFai: { text: qf.fai }, targetFasta: { text: tf.text }, queryFasta: { text: qf.text }, ...extra }); await v.setState({ start: 0, end: 40 }); await tick();
  const target = { setAlignment: vi.fn(async (_a: unknown) => {}) }; return { v, target };
};
describe('openBlock', () => {
  it('opens a + record with an indel', async () => {
    const { v, target } = await ctx(paf('+', '5M1D10M')); await openBlock(v, 1, target as any);
    const a = target.setAlignment.mock.calls[0][0] as any; expect(rows(a)).toEqual([tt.slice(10, 26), qq.slice(5, 10) + '-' + qq.slice(10, 20)]); expect(a.rows.map((r: any) => r.metadata.start)).toEqual([11, 6]); v.destroy();
  });
  it('opens a - record with an indel, reverse-complemented', async () => {
    const { v, target } = await ctx(paf('-', '5M1D10M')); await openBlock(v, 1, target as any);
    const a = target.setAlignment.mock.calls[0][0] as any, q = revComp(qq.slice(5, 20)); expect(rows(a)).toEqual([tt.slice(10, 26), q.slice(0, 5) + '-' + q.slice(5)]); expect(a.rows.map((r: any) => r.metadata.start)).toEqual([11, 20]); v.destroy();
  });
  it('rejects a block after the viewer reloads during the CIGAR fetch', async () => {
    const { v } = await ctx(paf('+', '16M', 21)), p = v.blockData(1); await v.load({ alignments: { text: paf('+', '16M', 21) } }); await expect(p).rejects.toThrow('reloaded'); v.destroy();
  });
  it('explains missing pieces', async () => {
    const { v, target } = await ctx(paf('+', '16M', 21), { targetFasta: undefined }); await expect(openBlock(v, 1, target as any)).rejects.toThrow('FASTA'); await expect(openBlock(v, 77, target as any)).rejects.toThrow('not in view'); v.destroy();
    const n = await ctx(paf('+', '16M', 21).replace(/\tcg:Z:16M/, '')); await expect(openBlock(n.v, 1, n.target as any)).rejects.toThrow('no CIGAR'); n.v.destroy();
  });
  it('rejects gzipped FASTA and finds PanSN contigs', async () => {
    const g = await ctx(paf('+', '16M', 21), { targetFasta: new Uint8Array([0x1f, 0x8b, 0]).buffer }); await expect(openBlock(g.v, 1, g.target as any)).rejects.toThrow('Gzipped'); g.v.destroy();
    const tf = fasta('hg#1#chr1', tt, 12, '\n'), s = await ctx(paf('+', '16M', 21), { targetFai: { text: tf.fai }, targetFasta: { text: tf.text } }); await openBlock(s.v, 1, s.target as any); expect(s.target.setAlignment).toHaveBeenCalled(); s.v.destroy();
  });
});
