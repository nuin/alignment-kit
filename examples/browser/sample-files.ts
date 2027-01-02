// The static site uses ordinary byte ranges. The portable build supplies the
// same files as base64, decoding only the examples the user chooses.
declare const __AK_BROWSER_SAMPLES__:Record<string,string>;
export function file(path:string){
  if(typeof __AK_BROWSER_SAMPLES__==='undefined')return new URL('../../guide/browser-examples/'+path,location.href).href;
  return new File([Uint8Array.from(atob(__AK_BROWSER_SAMPLES__[path]),c=>c.charCodeAt(0))],path.split('/').pop()!);
}
export function source(path:string){
  const value=file(path);
  return typeof value==='string'?{url:value}:{file:value};
}
