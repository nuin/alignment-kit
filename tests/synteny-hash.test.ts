import { describe, expect, it } from 'vitest';
import { readHash, writeHash } from '../src/synteny/hash';
import { defaultState, parseRegion } from '../src/synteny/state';
describe('synteny hash', () => {
  it('round trips the full state', () => {
    const s = { ...defaultState(), dataset: 'd1', targetGenome: 'HG002#1', queryGenome: 'CHM13#1', target: 'chr1', queries: ['q1', 'a,b'], start: 1000, end: 9000, layout: 'own' as const, opacity: 'absolute' as const, minId: 0.95, minLen: 500, strand: -1 as const, flipped: ['q1', 'x y'], inverted: true };
    expect(readHash('#' + writeHash(s))).toEqual(s);
    expect(readHash(writeHash(s))).toEqual(s);
  });
  it('writes only non-empty fields and keeps layout and opacity', () => {
    const h = writeHash(defaultState()); expect(h).toBe('layout=centered&op=relative');
    expect(readHash('q=all').queries).toBe('all');
  });
  it('drops invalid fields and reads the extras', () => {
    const o = readHash('#s=-5&e=abc&layout=bad&op=x&id=2&ml=-1&st=7&inv=0&url=https%3A%2F%2Fa.test%2Fx.paf&pos=chr1%3A1-5&view=dot&mbi=300&save=1');
    expect(o).toEqual({ url: 'https://a.test/x.paf', pos: 'chr1:1-5', view: 'dot', maxBedItems: 300, save: true });
  });
});
describe('parseRegion', () => {
  it('reads 1-based inclusive regions with commas', () => {
    expect(parseRegion('chr2:1,001-2,000')).toEqual({ name: 'chr2', start: 1000, end: 2000 });
    expect(parseRegion(' chr2 ')).toEqual({ name: 'chr2' });
    expect(parseRegion('a#b#c:5-9')).toEqual({ name: 'a#b#c', start: 4, end: 9 });
    expect(parseRegion('chr2:0-10')).toBeNull(); expect(parseRegion('chr2:9-5')).toBeNull(); expect(parseRegion('  ')).toBeNull();
  });
  it('drops a field with a malformed percent escape instead of throwing', () => {
    expect(() => readHash('#q=%25zz&fl=%25zz&t=chr1')).not.toThrow(); expect(readHash('q=%25zz&fl=%25zz&t=chr1')).toEqual({ target: 'chr1' });
    expect(readHash('q=a%252Cb').queries).toEqual(['a,b']);
  });
  it('writes the data url when given', () => { expect(new URLSearchParams(writeHash(defaultState(), '/a.paf')).get('url')).toBe('/a.paf'); expect(readHash(writeHash(defaultState(), '/a.paf')).url).toBe('/a.paf'); });
});
