import { URL_RE, resolveUrl, type GenomeInput, type Net } from '../genome/source';
import type { WorkerSource } from '../types';
import { openSynteny, windowOf, summaryOf, cigarOf, newSession, type OpenResult, type SyntenySources, type Win } from './load';
import type { PairSummary } from './model';
/** Worker code as text. Single-file builds set it with a build-time define; it is undeclared everywhere else. */
declare const __MSA_SYNTENY_WORKER__: string | undefined;
let inlineUrl: string | undefined;
/** A factory result, a module worker at `source`, the inlined worker from a blob URL, or the sibling synteny-worker.js, in that order. */
function spawnSyntenyWorker(source?: WorkerSource): Worker {
  if (typeof source === 'function') return source();
  if (source) return new Worker(source, { type: 'module' });
  return typeof __MSA_SYNTENY_WORKER__ === 'string' ? new Worker(inlineUrl ??= URL.createObjectURL(new Blob([__MSA_SYNTENY_WORKER__], { type: 'text/javascript' }))) : new Worker(new URL('./synteny-worker.js', import.meta.url), { type: 'module' });
}
const abs = (x: GenomeInput): GenomeInput => typeof x === 'string' ? (URL_RE.test(x) && !x.startsWith('//') ? resolveUrl(x) : x) : x && typeof x === 'object' && typeof (x as { url?: unknown }).url === 'string' ? { url: resolveUrl((x as { url: string }).url) } : x;
/** The sources sent to a worker: URLs resolved against the page base. */
export function workerSources(s: SyntenySources): SyntenySources {
  const o = { ...s, alignments: abs(s.alignments) };
  if (s.targetFai !== undefined) o.targetFai = abs(s.targetFai);
  if (s.queryFai !== undefined) o.queryFai = abs(s.queryFai);
  return o;
}
/** The fetch options as plain fields plus the page origin, so the worker applies the same origin rule. */
export function workerNet(n?: Net): Net {
  const o: Net = { ...n };
  if (typeof location !== 'undefined') o.pageOrigin = location.origin;
  if (n?.fetchInit) { const { signal: _s, headers, ...r } = n.fetchInit; o.fetchInit = { ...r, ...(headers ? { headers: Object.fromEntries(new Headers(headers)) } : {}) }; }
  return o;
}
type Kind = 'open' | 'query' | 'summary' | 'cigar';
interface Pending { key: string; resolve: (v: any) => void; reject: (e: Error) => void; progress?: (bytes: number) => void }
const abort = () => new DOMException('Operation cancelled', 'AbortError');
/** One worker for the viewer's life. It keeps the open alignment between calls; a new `open` or a new window on the same side cancels the earlier one, and late replies are dropped by job id. */
export class SyntenyWorker {
  private worker?: Worker;
  private pending = new Map<number, Pending>();
  private next = 0;
  private ses = newSession();
  constructor(private source?: WorkerSource, private enabled = true, private net?: Net) {}
  /** New fetch options and origin rules; they apply from the next `open`. */
  setNet(n?: Net) { this.net = n; }
  private job<T>(kind: Kind, key: string, payload: Record<string, unknown>, fallback: (progress?: (b: number) => void) => Promise<T>, progress?: (bytes: number) => void, replace = false): Promise<T> {
    if (replace) this.drop(key);
    return new Promise<T>((resolve, reject) => {
      const id = ++this.next; this.pending.set(id, { key, resolve, reject, progress });
      const done = (f: () => void) => { if (this.pending.delete(id)) f(); };
      if (!this.enabled || typeof Worker === 'undefined') { fallback((b) => { if (this.pending.has(id)) progress?.(b); }).then(r => done(() => resolve(r)), e => done(() => reject(e))); return; }
      try {
        if (!this.worker) {
          const w = this.worker = spawnSyntenyWorker(this.source);
          w.onmessage = ({ data }) => {
            const p = this.pending.get(data.id); if (!p) return;
            if ('progress' in data) { p.progress?.(data.progress); return; }
            this.pending.delete(data.id); if (data.error) p.reject(new Error(data.error)); else p.resolve(data.result);
          };
          w.onerror = () => { const all = [...this.pending.values()]; this.pending.clear(); this.worker = undefined; w.terminate?.(); for (const p of all) p.reject(new Error('The synteny worker could not start. Check the worker URL and your Content Security Policy, or use worker: false.')); };
        }
        this.worker.postMessage({ id, kind, ...payload });
      } catch (e) { done(() => reject(e as Error)); }
    });
  }
  private drop(key?: string) {
    if (!key || key === 'open') { this.ses.gen++; this.worker?.postMessage({ kind: 'cancel' }); }
    for (const [id, p] of [...this.pending]) if (!key || p.key === key) { this.pending.delete(id); p.reject(abort()); }
  }
  open(s: SyntenySources, onProgress?: (bytes: number) => void): Promise<OpenResult> {
    return this.job<OpenResult>('open', 'open', { sources: this.enabled ? workerSources(s) : s, net: workerNet(this.net) }, (p) => openSynteny(s, this.ses, this.net, p), onProgress, true);
  }
  /** `replace: false` runs under its own key: it neither cancels nor is cancelled by the viewer's window refresh. For a one-off read such as an export. */
  window(side: 't' | 'q', contig: number, start: number, end: number, max = 20000, replace = true, fit = max): Promise<Win> {
    return this.job<Win>('query', replace ? `query:${side}` : `query:${side}:once`, { side, contig, start, end, max, fit }, () => windowOf(this.ses, side, contig, start, end, max, fit), undefined, replace);
  }
  summary(): Promise<PairSummary> { return this.job<PairSummary>('summary', 'summary', {}, () => summaryOf(this.ses)); }
  cigar(line: number): Promise<{ cg?: string; cs?: string } | null> { return this.job('cigar', 'cigar', { line }, () => cigarOf(this.ses, line)); }
  /** Rejects every pending job with an AbortError and stops an open in flight; the worker keeps running and its late replies are ignored. */
  cancel() { this.drop(); }
  destroy() { this.cancel(); this.worker?.terminate(); this.worker = undefined; }
}
