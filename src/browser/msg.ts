import {BrowserTrackError,type ErrorCode} from '../formats/errors';
/** A message: what happened, why, and the fix with the instruction on line 1 and the command, config line or header line after it. */
export interface Msg{what:string;cause:string;fix:string}
export const line=(m:Msg):string=>`${m.what}: ${m.cause}`;
export const err=(code:ErrorCode,m:Msg,trackId?:string):BrowserTrackError=>new BrowserTrackError(code,line(m),m.fix,trackId);
/** @public Browser-side messages of release 2a; each task adds its entries. */
export const MSG:Record<string,(...a:any[])=>Msg>={
  badIdx:(n:number,cause:string)=>({what:`name index line ${n}`,cause,fix:'Create the index again with prep, then upload both names files:\ngenome-browser prep -o out <file>'})
};
