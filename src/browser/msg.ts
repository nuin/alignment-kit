import {BrowserTrackError,type ErrorCode} from '../formats/errors';
/** A message: what happened, why, and the fix with the instruction on line 1 and the command, config line or header line after it. */
export interface Msg{what:string;cause:string;fix:string}
export const line=(m:Msg):string=>`${m.what}: ${m.cause}`;
export const err=(code:ErrorCode,m:Msg,trackId?:string):BrowserTrackError=>new BrowserTrackError(code,line(m),m.fix,trackId);
/** A config value as a message shows it: text in quotes, a File by its name, an object as JSON cut at 60 characters. */
const show=(v:unknown):string=>{
  if(typeof v==='string')return JSON.stringify(v);if(typeof v!=='object'||v===null)return String(v);
  const n=(v as {name?:unknown}).name;if(typeof Blob!=='undefined'&&v instanceof Blob)return typeof n==='string'?`file ${n}`:'a Blob';
  let t:string;try{t=JSON.stringify(v)??String(v);}catch{t=String(v);}return t.length>60?t.slice(0,60)+'...':t;
};
/** Browser-side messages of release 2a; each task adds its entries. */
export const MSG:Record<string,(...a:any[])=>Msg>={
  badIdx:(n:number,cause:string)=>({what:`name index line ${n}`,cause,fix:'Create the index again with prep, then upload both names files:\ngenome-browser prep -o out <file>'}),
  namesUnavailable:(file:string,cause:string)=>({what:`Name search unavailable for ${file}`,cause,fix:'Create both names files again with prep, then upload them together:\ngenome-browser prep -o out <file>'}),
  namesAlone:(file:string)=>({what:file,cause:'a name index is not a track',fix:`Set it as names in the config, or drop it together with its other file (names.tsv.bgz and names.tsv.bgz.idx):\nnames: '${file.replace(/\.idx$/i,'')}'`}),
  badKey:(path:string,value:unknown,accepted:string,example:string)=>({what:path,cause:`${show(value)} is not ${accepted}`,fix:`Set ${path.replace(/[.[].*$/,'')} like this:\n${example}`})
};
