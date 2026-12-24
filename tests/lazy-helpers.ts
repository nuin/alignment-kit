import {vi} from 'vitest';
import type {PanelMods} from '../src/browser/lazy';
/** Waits until every `import()` of a panel chunk has settled and its continuation has run. It uses no timer, so it works under fake timers. */
export async function panelLoaded():Promise<void>{await vi.dynamicImportSettled();for(let i=0;i<10;i++)await Promise.resolve();}
/** The loader table of one browser, to replace a loader in a test. */
export const mods=(b:unknown):PanelMods=>(b as {mods:PanelMods}).mods;
