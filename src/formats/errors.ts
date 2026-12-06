export type ErrorCode='cors'|'no-range'|'redirect'|'no-index'|'too-large'|'contig'|'format'|'http';
export class BrowserTrackError extends Error{
  readonly code:ErrorCode;readonly fix:string;trackId?:string;
  constructor(code:ErrorCode,message:string,fix:string,trackId?:string){super(message);this.name='BrowserTrackError';this.code=code;this.fix=fix;this.trackId=trackId;}
}
export const isAbort=(e:unknown):boolean=>typeof e==='object'&&e!==null&&(e as {name?:string}).name==='AbortError';
export const abortError=():Error=>new DOMException('The operation was aborted.','AbortError');
export const FIX={
  cors:'Send these headers from the file host: Access-Control-Allow-Origin, Access-Control-Allow-Headers: Range, Access-Control-Expose-Headers: Content-Range, Content-Length.',
  noRange:'Enable byte ranges on the host (Accept-Ranges: bytes and 206 answers), or serve a file under 64 MiB.',
  tooLarge:'Request a smaller region or split the read.',
  redirect:'Use the final URL instead of the redirecting one.',
  format:'Check that the file is complete and matches its extension; re-create it with the standard tool if it was cut short.',
  noIndex:(what:string)=>`Provide ${what}.`,
  contig:(names:string[])=>`The file's first contigs are ${names.slice(0,5).join(', ')}. Use one of them, or map names with the aliases option.`,
  http:(status:number,url:string)=>`The server answered ${status} for ${url}. Check the URL and the access rights.`
};
