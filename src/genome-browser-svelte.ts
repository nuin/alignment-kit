import type { Action } from 'svelte/action';
import { mountBrowser, type BrowserProps } from './genome-browser-integration';
/** Svelte 5 action (also compatible with Svelte 4 action syntax). */
export const genomeBrowser:Action<HTMLElement,BrowserProps|undefined>=(element,props={})=>{
  const controller=mountBrowser(element,props);
  return {update(next){controller.update(next??{});},destroy(){controller.destroy();}};
};
export type { BrowserProps } from './genome-browser-integration';
