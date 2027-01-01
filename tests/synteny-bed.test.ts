import { describe, expect, it } from 'vitest';
import { parseBed9, visibleFeatures, overlayWindow, mirrorFeature, matchContig, type BedFeature } from '../src/synteny/bed';
const f = (o: Partial<BedFeature>): BedFeature => ({ contig: 'c', start: 0, end: 10, name: '', score: 0, strand: 0, ...o });
describe('bed', () => {
  it('parses BED3 to BED12, colors, blocks, CRLF and skips bad lines', () => {
    const w: string[] = [];
    const r = parseBed9('track name=x\r\nc1\t10\t20\r\nc1\t100\t200\tg\t5\t-\t100\t200\t255,0,10\t2\t30,20\t0,80\r\n\r\nc1\tx\t5\nc1\t9\t3\n', w);
    expect(r.length).toBe(2); expect(r[0]).toMatchObject({ contig: 'c1', start: 10, end: 20, name: '', strand: 0 });
    expect(r[1]).toMatchObject({ name: 'g', score: 5, strand: -1, color: 'rgb(255,0,10)', blocks: [[100, 130], [180, 200]] }); expect(w[0]).toMatch(/^2 BED lines/);
  });
  it('reads SafFire order count, starts, sizes and drops unusable blocks', () => {
    expect(parseBed9('c\t100\t200\tn\t0\t+\t100\t200\t0,0,0\t2\t0,80\t30,20')[0].blocks).toEqual([[100, 130], [180, 200]]);
    expect(parseBed9('c\t100\t200\tn\t0\t+\t100\t200\t.\t2\t5,5\t5,5')[0].blocks).toBeUndefined();
    expect(parseBed9('c\t100\t200\tn\t0\t+\t100\t200\t.\t2\t30,20\t0,80')[0].color).toBeUndefined();
    expect(parseBed9('c 1 5 n')[0].end).toBe(5);
  });
  it('density rule keeps long features among 150, cap counts hidden', () => {
    const l = Array.from({ length: 150 }, (_, i) => f({ start: i * 100, end: i * 100 + (i < 10 ? 500 : 5) }));
    const v = visibleFeatures(l, 0, 150000); expect(v.shown.length).toBe(10); expect(v.hidden).toBe(140);
    expect(visibleFeatures(l.slice(0, 50), 0, 150000)).toEqual({ shown: l.slice(0, 50), hidden: 0 });
    const c = Array.from({ length: 800 }, (_, i) => f({ start: i * 10, end: i * 10 + 100 + i }));
    const w = visibleFeatures(c, 0, 100000); expect(w.shown.length).toBe(500); expect(w.hidden).toBe(300); expect(w.shown[0].start).toBeLessThan(w.shown[1].start);
  });
  it('mirror flips strand, coordinates and blocks', () => {
    const m = mirrorFeature(f({ start: 100, end: 200, strand: 1, blocks: [[100, 130], [180, 200]] }), 1000);
    expect(m).toMatchObject({ start: 800, end: 900, strand: -1, blocks: [[800, 820], [870, 900]] }); expect(mirrorFeature(f({}), 50).strand).toBe(0);
  });
  it('matches contig names with strand suffixes', () => {
    expect(matchContig('chr1', ['a', 'chr1'])).toBe(1); expect(matchContig('chr1+', ['a', 'chr1'])).toBe(1); expect(matchContig('chr1', ['chr1-'])).toBe(0); expect(matchContig('zz', ['a'])).toBe(-1);
  });
  it('keeps contigs named like headers, rejects empty and fractional coordinates', () => {
    const w: string[] = [];
    const r = parseBed9('tracking_ctg\t1\t5\nbrowser2\t1\t5\ntrack name=x\nbrowser position chr1\nc1\t\t5\nc1\t1.5\t5\nc1\t1\t\n', w);
    expect(r.map(x => x.contig)).toEqual(['tracking_ctg', 'browser2']); expect(w[0]).toContain('3 BED lines');
  });
});

it('shares visible BED rows with hit testing, preserving order, identity, suffixes and caps',()=>{
  const rows=Array.from({length:2000},(_,i)=>f({contig:['c','c+','d','c-'][i%4],start:(37*i)%500,end:(37*i)%500+1+i%29}));
  const source=rows.filter(x=>matchContig(x.contig,['c-'])===0);
  for(const [start,end,cap] of [[0,500,500],[100,200,30],[100,200,45],[123,124,20],[0,200000,50]]){
    const view=overlayWindow(rows,'c-',start,end,cap);
    expect(view).toEqual(visibleFeatures(source,start,end,cap));
    expect(overlayWindow(rows,'c+',start,end,cap)).toBe(view);
    if(view.shown.length)expect(rows.includes(view.shown[0])).toBe(true);
  }
  expect(overlayWindow(rows,'absent',0,500,5).shown).toEqual([]);
  expect(overlayWindow([f({start:8})],'c',0,10,5).shown).toHaveLength(1);
});
