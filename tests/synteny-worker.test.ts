import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cigarOf, newSession, openSynteny, summaryOf, windowOf } from '../src/synteny/load';
import { buildModel } from '../src/synteny/model';
import { PafLineParser } from '../src/synteny/paf';
import { writeSyn } from '../src/synteny/syn';
import { SyntenyWorker, workerNet, workerSources } from '../src/synteny/worker-client';
const paf = (n: number, o = '', L = 0) => Array.from({ length: n }, (_, i) => ['q1', L || 100000, i * 100, i * 100 + 80, i % 5 ? '+' : '-', 'chr1', L || 200000, i * 100, i * 100 + 80, 70, 80, 60, 'tp:A:P', `cg:Z:40=1X39=`].join('\t')).join('\n') + '\n' + o;
const syn = async (n: number) => { const p = new PafLineParser({ keepCigar: true }), r = [...p.push(paf(n)), ...p.end()]; return writeSyn(buildModel(r, { targetName: 'a', queryName: 'a' }), { inputName: 'a.paf', inputSha256: 'ab'.repeat(32), tool: 't', keepCigar: r }); };
const text = (s: string) => ({ text: s });
/** A Worker that runs the same handlers as src/synteny-worker.js in this thread, replying on a later tick. */
class FakeWorker {
  static all: FakeWorker[] = []; static hold = false; static held: (() => void)[] = [];
  onmessage?: (e: { data: any }) => void; onerror?: () => void; ses = newSession(); sent: any[] = []; terminated = false;
  constructor() { FakeWorker.all.push(this); }
  postMessage(d: any) {
    this.sent.push(d); const { id, kind } = d;
    if (kind === 'cancel') { this.ses.gen++; return; }
    const reply = (m: any) => { const f = () => this.onmessage?.({ data: m }); if (FakeWorker.hold) FakeWorker.held.push(f); else f(); };
    (async () => {
      try {
        let result: any;
        if (kind === 'open') result = await openSynteny(d.sources, this.ses, d.net, (b) => reply({ id, progress: b }));
        else if (kind === 'query') result = await windowOf(this.ses, d.side, d.contig, d.start, d.end, d.max);
        else if (kind === 'summary') result = await summaryOf(this.ses);
        else result = await cigarOf(this.ses, d.line);
        reply({ id, result });
      } catch (e) { reply({ id, error: (e as Error).message }); }
    })();
  }
  terminate() { this.terminated = true; }
}
afterEach(() => { vi.unstubAllGlobals(); FakeWorker.all = []; FakeWorker.hold = false; FakeWorker.held = []; });
describe('SyntenyWorker, main thread', () => {
  it('opens plain and gzip PAF with the same result', async () => {
    const w = new SyntenyWorker(undefined, false), a = await w.open({ alignments: text(paf(300)), targetName: 'T', queryName: 'Q' });
    const b = await new SyntenyWorker(undefined, false).open({ alignments: new Blob([gzipSync(paf(300))]), targetName: 'T', queryName: 'Q' });
    expect(a).toEqual(b); expect(a).toMatchObject({ format: 'paf', records: 300, cigar: true, warnings: [], pairs: [{ tGenome: 'T', qGenome: 'Q' }] });
    expect(a.target.name).toEqual(['chr1']); expect(a.query.len[0]).toBe(100000);
  });
  it('queries both sides, the summary and a cigar', async () => {
    const w = new SyntenyWorker(undefined, false); await w.open({ alignments: text(paf(300)) });
    const t = await w.window('t', 0, 0, 1000), q = await w.window('q', 0, 0, 1000, 4);
    expect(t.rec!.n).toBe(10); expect(t.hidden).toBe(0); expect(q.rec!.n).toBe(4); expect(q.hidden).toBe(6);
    expect((await w.summary()).cells.get('0:0')!.bases).toBe(300 * 80);
    expect(await w.cigar(7)).toEqual({ cg: '40=1X39=' }); expect(await w.cigar(9999)).toBeNull();
  });
  it('returns a copy of a detail level, so the model keeps its arrays', async () => {
    const w = new SyntenyWorker(undefined, false); await w.open({ alignments: text(Array.from({ length: 2000 }, (_, i) => ['q1', 1e5, 0, 80, '+', 'chr1', 2e5, (i % 20) * 1000, (i % 20) * 1000 + 80, 70, 80, 60].join('\t')).join('\n')) });
    const a = await w.window('t', 0, 0, 1e6, 100), b = await w.window('t', 0, 0, 1e6, 100);
    expect(a.level).not.toBeNull(); expect(a.level!.ts).not.toBe(b.level!.ts); expect(b.level!.n).toBe(a.level!.n);
  });
  it('rejects queries before an open', async () => {
    const w = new SyntenyWorker(undefined, false);
    await expect(w.window('t', 0, 0, 10)).rejects.toThrow('No alignment is open.'); await expect(w.summary()).rejects.toThrow('No alignment is open.'); await expect(w.cigar(1)).rejects.toThrow('No alignment is open.');
  });
  it('opens a .syn by magic, with range reads', async () => {
    const b = await syn(300), w = new SyntenyWorker(undefined, false), got: string[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => { const r = new Headers(init.headers).get('Range')!; got.push(r); const [s, e] = r.slice(6).split('-').map(Number); return new Response(b.slice(s, e + 1), { status: 206, headers: { 'content-range': `bytes ${s}-${e}/${b.length}` } }); });
    const o = await w.open({ alignments: { url: 'http://x.test/a.syn' } });
    expect(o).toMatchObject({ format: 'syn', records: 300, cigar: true, pairs: [{ tGenome: 'a', qGenome: 'a' }] }); expect(got[0]).toBe('bytes=0-5');
    expect((await w.window('t', 0, 0, 1e6)).rec!.n).toBe(300); expect(await w.cigar(7)).toEqual({ cg: '40=1X39=' }); expect((await w.summary()).cells.size).toBe(1);
  });
  it('reads a .syn from a Blob and reports no cigar when none was kept', async () => {
    const p = new PafLineParser(), r = [...p.push(paf(20)), ...p.end()], b = await writeSyn(buildModel(r), { inputName: 'a.paf', inputSha256: 'ab'.repeat(32), tool: 't' });
    expect(await new SyntenyWorker(undefined, false).open({ alignments: new Blob([b as BlobPart]) })).toMatchObject({ format: 'syn', cigar: false });
  });
  it('reports progress and parser warnings, and reads .fai files', async () => {
    const w = new SyntenyWorker(undefined, false), pr: number[] = [];
    const o = await w.open({ alignments: text(paf(50, '*\t0\t0\t0\t+\t*\t0\t0\t0\t0\t0\t0\n')), targetFai: text('chr1\t999999\t0\t60\t61\nchr2\t5\t0\t60\t61\n'), queryFai: text('q1\t100000\t0\t60\t61\n') }, (b) => pr.push(b));
    expect(pr.length).toBeGreaterThan(0); expect(pr[pr.length - 1]).toBeGreaterThan(1000); expect(o.warnings).toEqual(['1 unmapped lines skipped']); expect(o.target.len[0]).toBe(999999); expect(o.target.name).toEqual(['chr1', 'chr2']);
  });
  it('warns over the record limit with the prep command and the hidden count', async () => {
    const ses = newSession(), o = await openSynteny({ alignments: text(paf(100)) }, ses, undefined, undefined, { records: 40, bytes: 1e9 });
    expect(o.records).toBe(40); expect(o.warnings).toHaveLength(1); expect(o.warnings[0]).toContain('60 of 100 PAF records not loaded'); expect(o.warnings[0]).toContain('synteny-canvas prep');
    expect((await windowOf(ses, 't', 0, 0, 1e6)).rec!.n).toBe(40);
  });
  it.each([false, true])('caps uncompressed bytes, discarding partial rows only on truncation (gzip %s)', async gz => {
    const line = paf(1).replace('q1', 'qα'), size = Buffer.byteLength(line);
    const load = (input: string, bytes: number) => {
      const alignments = gz ? new Blob([gzipSync(input)]) : text(input);
      return openSynteny({ alignments }, newSession(), undefined, progress => expect(progress).toBeLessThanOrEqual(bytes), { records: 100, bytes });
    };
    for (const bytes of [0, 10, size - 1, size, 2 * size - 1]) {
      const o = await load(line.repeat(4), bytes);
      expect(o.records).toBe(Math.floor(bytes / size));
      expect(o.warnings).toHaveLength(1);
      expect(o.warnings[0]).toMatch(/total unknown.*synteny-canvas prep/);
    }
    for (const input of [line, line.trimEnd()]) {
      expect(await load(input, Buffer.byteLength(input))).toMatchObject({ records: 1, warnings: [] });
    }
  });
  it('uses bounded range reads and stops at the plain PAF byte cap', async () => {
    const line = paf(1), got: string[] = [];
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => {
      const range = new Headers(init.headers).get('Range')!;
      got.push(range);
      const [s, e] = range.slice(6).split('-').map(Number);
      return new Response(line.repeat(4).slice(s, e + 1), { status: 206, headers: { 'content-range': `bytes ${s}-${e}/${line.length * 4}` } });
    });
    const result = await openSynteny({ alignments: { url: 'https://x.test/a.paf' } }, newSession(), undefined, undefined, { records: 100, bytes: line.length });
    expect(result.records).toBe(1);
    expect(got.every(range => Number(range.split('-')[1]) < line.length)).toBe(true);
  });
  it('distinguishes a final row without a newline from a truncated row when the source length is unknown', async () => {
    const line = paf(1).trimEnd();
    for (const body of [line, line + '\tcs:Z::80']) {
      vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => {
        const [start, end] = new Headers(init.headers).get('Range')!.slice(6).split('-').map(Number);
        return new Response(body.slice(start, end + 1), { status: start < body.length ? 206 : 416 });
      });
      const o = await openSynteny({ alignments: { url: 'https://x.test/a.paf' } }, newSession(), undefined, undefined, { records: 100, bytes: line.length });
      expect(o.records).toBe(body === line ? 1 : 0);
      expect(o.warnings).toHaveLength(body === line ? 0 : 1);
    }
  });
  it('cancel rejects with AbortError and a superseded open installs nothing', async () => {
    const w = new SyntenyWorker(undefined, false), a = w.open({ alignments: text(paf(10)) }), b = w.open({ alignments: text(paf(20)) });
    await expect(a).rejects.toMatchObject({ name: 'AbortError' }); expect((await b).records).toBe(20);
    const c = w.open({ alignments: text(paf(30)) }); w.cancel(); await expect(c).rejects.toMatchObject({ name: 'AbortError' });
    expect((await w.window('t', 0, 0, 1e6)).rec!.n).toBe(20);
  });
  it('a rejected open surfaces the error', async () => {
    await expect(new SyntenyWorker(undefined, false).open({ alignments: '//evil.test/x' })).rejects.toThrow('Protocol-relative');
  });
});
describe('SyntenyWorker, Worker', () => {
  it('detects the format and returns typed arrays through the worker path', async () => {
    vi.stubGlobal('Worker', FakeWorker);
    const w = new SyntenyWorker(undefined, true), pr: number[] = [], o = await w.open({ alignments: text(paf(200)) }, (b) => pr.push(b));
    expect(o.format).toBe('paf'); expect(pr.length).toBeGreaterThan(0); expect(FakeWorker.all).toHaveLength(1);
    expect((await w.window('t', 0, 0, 1e6)).rec!.n).toBe(200); expect((await w.summary()).cells.size).toBe(1); expect(await w.cigar(3)).toEqual({ cg: '40=1X39=' });
    const b = await syn(100), w2 = new SyntenyWorker(() => new FakeWorker() as unknown as Worker, true);
    expect((await w2.open({ alignments: new Blob([b as BlobPart]) })).format).toBe('syn'); expect(FakeWorker.all).toHaveLength(2);
    w.destroy(); expect(FakeWorker.all[0].terminated).toBe(true);
  });
  it('drops a late reply after cancel and tells the worker', async () => {
    vi.stubGlobal('Worker', FakeWorker); FakeWorker.hold = true;
    const w = new SyntenyWorker(undefined, true), a = w.open({ alignments: text(paf(50)) }); await new Promise(r => setTimeout(r, 20)); w.cancel();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' }); expect(FakeWorker.all[0].sent.some(m => m.kind === 'cancel')).toBe(true);
    FakeWorker.hold = false; FakeWorker.held.splice(0).forEach(f => f());
    const fresh = new SyntenyWorker(undefined, true); FakeWorker.hold = false; expect((await fresh.open({ alignments: text(paf(5)) })).records).toBe(5);
  });
  it('a newer window on the same side replaces the older, the other side is independent', async () => {
    vi.stubGlobal('Worker', FakeWorker); const w = new SyntenyWorker(undefined, true); await w.open({ alignments: text(paf(100)) });
    const t1 = w.window('t', 0, 0, 500), q = w.window('q', 0, 0, 500), t2 = w.window('t', 0, 0, 1000);
    await expect(t1).rejects.toMatchObject({ name: 'AbortError' }); expect((await q).rec!.n).toBe(5); expect((await t2).rec!.n).toBe(10);
  });
  it('a worker error rejects pending jobs and the next job starts a new worker', async () => {
    vi.stubGlobal('Worker', FakeWorker); FakeWorker.hold = true; const w = new SyntenyWorker(undefined, true), a = w.open({ alignments: text(paf(5)) });
    FakeWorker.all[0].onerror!(); await expect(a).rejects.toThrow('could not start'); FakeWorker.hold = false;
    expect((await w.open({ alignments: text(paf(7)) })).records).toBe(7); expect(FakeWorker.all).toHaveLength(2);
  });
  it('rejects when the worker constructor throws and when the worker reports an error', async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('blocked'); } });
    await expect(new SyntenyWorker(undefined, true).window('t', 0, 0, 1)).rejects.toThrow('blocked');
    vi.stubGlobal('Worker', FakeWorker); await expect(new SyntenyWorker(undefined, true).window('t', 0, 0, 1)).rejects.toThrow('No alignment is open.');
  });
  it('spawns from a URL source', async () => {
    const seen: unknown[] = []; vi.stubGlobal('Worker', class extends FakeWorker { constructor(u: unknown, o: unknown) { super(); seen.push(u, o); } });
    await new SyntenyWorker('/w.js', true).open({ alignments: text(paf(3)) }); expect(seen).toEqual(['/w.js', { type: 'module' }]);
    await new SyntenyWorker(undefined, true).open({ alignments: text(paf(3)) }).catch(() => 0);
    expect(String(seen[2])).toContain('synteny-worker.js');
  });
});
describe('worker payloads', () => {
  it('resolves relative URLs against the page and keeps other inputs', () => {
    vi.stubGlobal('document', { baseURI: 'http://h.test/app/' });
    expect(workerSources({ alignments: './a.paf', targetFai: { url: 'b.fai' }, queryFai: 'q1\t5\t0\t60\t61', targetName: 'T' })).toEqual({ alignments: 'http://h.test/app/a.paf', targetFai: { url: 'http://h.test/app/b.fai' }, queryFai: 'q1\t5\t0\t60\t61', targetName: 'T' });
    const b = new Blob(['x']); expect(workerSources({ alignments: b }).alignments).toBe(b); expect(workerSources({ alignments: '//x' }).alignments).toBe('//x');
  });
  it('reduces fetch options to cloneable fields and adds the page origin', () => {
    vi.stubGlobal('location', { origin: 'http://h.test' });
    const n = workerNet({ fetchInit: { credentials: 'include', signal: new AbortController().signal, headers: { A: 'b' } }, allowOrigins: ['http://c.test'] });
    expect(n).toEqual({ fetchInit: { credentials: 'include', headers: { a: 'b' } }, allowOrigins: ['http://c.test'], pageOrigin: 'http://h.test' });
    expect(workerNet()).toEqual({ pageOrigin: 'http://h.test' });
  });
});
