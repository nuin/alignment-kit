import type { Action } from 'svelte/action';
import { mountSynteny, type SyntenyProps } from './synteny-integration';
/**
 * Svelte 5 action (also compatible with Svelte 4 action syntax).
 */
export const syntenyViewer:Action<HTMLElement,SyntenyProps|undefined>=(element,props={})=>{
  const controller=mountSynteny(element,props);
  return {update(next){controller.update(next??{});},destroy(){controller.destroy();}};
};
export type { SyntenyProps } from './synteny-integration';
