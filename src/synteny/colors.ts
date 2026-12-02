import { idClass } from './lod';
export type Palette = 'default' | 'colorblind';
export const syntenyColors = (_dark: boolean, palette: Palette): { fwd: string; rev: string } => palette === 'colorblind' ? { fwd: '#0072B2', rev: '#D55E00' } : { fwd: '#2081f9', rev: '#f99820' };
const ABS = [0.85, 0.7, 0.55, 0.4];
export function opacityFor(id: number, mode: 'relative' | 'absolute', min: number, max: number): number {
  if (mode === 'absolute') return ABS[idClass(id)];
  if (!(max > min)) return 0.6;
  return 0.5 + 0.2 * Math.min(1, Math.max(0, (id - min) / (max - min)));
}
export const idClassLabels = ['≥ 99.9%', '99 to 99.9%', '95 to 99%', '< 95%'];
export const idClassOpacity = (c: number): number => ABS[c];
