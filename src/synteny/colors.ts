import { idClass } from './lod';
export type Palette = 'default' | 'colorblind';
export interface Strands { fwd?: string; rev?: string }
/** Strand colors; `over` holds the host's --ak-syn-fwd and --ak-syn-rev values and wins over the palette. */
export const syntenyColors = (_dark: boolean, palette: Palette, over?: Strands): { fwd: string; rev: string } => { const b = palette === 'colorblind' ? { fwd: '#0072B2', rev: '#D55E00' } : { fwd: '#2081f9', rev: '#f99820' }; return { fwd: over?.fwd || b.fwd, rev: over?.rev || b.rev }; };
const ABS = [0.85, 0.7, 0.55, 0.4];
export const idClassOpacity = (c: number): number => ABS[c];
export function opacityFor(id: number, mode: 'relative' | 'absolute', min: number, max: number): number {
  if (mode === 'absolute') return idClassOpacity(idClass(id));
  if (!(max > min)) return 0.6;
  return 0.5 + 0.2 * Math.min(1, Math.max(0, (id - min) / (max - min)));
}
