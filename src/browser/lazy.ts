/** One promise per loader, kept when it rejects: a failed `import()` stays failed until a page reload. */
export function once<T>(f:()=>Promise<T>):()=>Promise<T>{let p:Promise<T>|undefined;return()=>p??=f();}
/** The loaders of the panels that open on first use, one promise each. */
export const panelMods=()=>({commands:once(()=>import('./commands')),selector:once(()=>import('./selector')),menu:once(()=>import('./menu')),dialogs:once(()=>import('./dialogs')),detail:once(()=>import('./detail'))});
export type PanelMods=ReturnType<typeof panelMods>;
export type Loaded<K extends keyof PanelMods>=Awaited<ReturnType<PanelMods[K]>>;
