// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyntenyViewer } from '../src/synteny/viewer';
const row = (i: number) => ['q1', 1e8, i * 100, i * 100 + 80, '+', 'chr1', 1e8, i * 100, i * 100 + 80, 70, 80, 60, 'tp:A:P'].join('\t');
const paf = (n: number) => Array.from({ length: n }, (_, i) => row(i)).join('\n') + '\n';
describe('viewer state merge', () => {
  let spy: any;
  beforeEach(() => { spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true }) as any); });
  afterEach(() => { spy.mockRestore(); history.replaceState(null, '', '#'); });
  it('rounds start and end and keeps a span of at least 1 bp', async () => {
    const el = document.createElement('div'); document.body.appendChild(el); const v = createSyntenyViewer(el, { worker: false }); await v.load({ alignments: { text: paf(5) }, targetName: 'T', queryName: 'Q' });
    await v.setState({ start: 10.6, end: 500.4 }); expect(v.getState()).toMatchObject({ start: 11, end: 500 });
    await v.setState({ start: 100.2, end: 100.4 }); expect(v.getState()).toMatchObject({ start: 11, end: 500 });
    await v.setState({ start: 100.4, end: 100.6 }); expect(v.getState()).toMatchObject({ start: 100, end: 101 });
    await v.setState({ start: 5, end: 5 }); expect(v.getState()).toMatchObject({ start: 100, end: 101 }); v.destroy();
  });
});
