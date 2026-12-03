import type { WorkerSource } from '../types';
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface SyntenyDataset { name: string; target: string; query: string; alignments: string; targetFai?: string; queryFai?: string; targetBed?: string[]; queryBed?: string[]; targetFasta?: string; queryFasta?: string }
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface SyntenyViewerOptions { worker?: boolean; workerUrl?: WorkerSource; fetchInit?: RequestInit; allowOrigins?: string[]; theme?: 'light' | 'dark' | 'auto'; layout?: 'centered' | 'own'; opacity?: 'relative' | 'absolute'; palette?: 'default' | 'colorblind'; idFloor?: number; maxBedItems?: number; detail?: 'auto' | 'full'; ribbonsPerPx?: number; batchAbove?: number; hash?: boolean; manifest?: SyntenyDataset[]; label?: string }
/**
 * `minId` is a fraction from 0 to 1; `start` is 0-based and `end` exclusive, both on the target contig.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export interface SyntenyState { dataset: string | null; targetGenome: string; queryGenome: string; target: string; queries: string[] | 'all'; start: number; end: number; layout: 'centered' | 'own'; opacity: 'relative' | 'absolute'; minId: number; minLen: number; strand: 0 | 1 | -1; flipped: string[]; inverted: boolean }
export const defaultState = (o: Pick<SyntenyViewerOptions, 'layout' | 'opacity'> = {}): SyntenyState => ({ dataset: null, targetGenome: '', queryGenome: '', target: '', queries: 'all', start: 0, end: 0, layout: o.layout ?? 'centered', opacity: o.opacity ?? 'relative', minId: 0, minLen: 0, strand: 0, flipped: [], inverted: false });
/** `name`, or `name:start-end` with 1-based inclusive coordinates and optional commas; the result is 0-based half-open. */
export function parseRegion(s: string): { name: string; start?: number; end?: number } | null {
  const t = s.trim(), m = /^(.+):([\d,]+)-([\d,]+)$/.exec(t);
  if (!m) return t ? { name: t } : null;
  const a = +m[2].replace(/,/g, '') - 1, b = +m[3].replace(/,/g, '');
  return a >= 0 && b > a ? { name: m[1], start: a, end: b } : null;
}
