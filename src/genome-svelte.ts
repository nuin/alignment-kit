import type { Action } from 'svelte/action';
import { mountGenome, type GenomeProps } from './genome-integration';
/**
 * Svelte 5 action (also compatible with Svelte 4 action syntax).
 */
export const genomeViewer:Action<HTMLElement,GenomeProps|undefined>=(element,props={})=>{
  const controller=mountGenome(element,props);
  return {update(next){controller.update(next??{});},destroy(){controller.destroy();}};
};
export type { GenomeProps } from './genome-integration';
