/** One promise per loader, kept when it rejects: a failed `import()` stays failed until a page reload. */
export function once<T>(f:()=>Promise<T>):()=>Promise<T>{let p:Promise<T>|undefined;return()=>p??=f();}
