/** Where the gene-name index comes from: a URL, or an object with a URL or File and an optional index. The index of a URL defaults to that URL with `.idx` after its path. `local` is the file name of a names file of a session file, which the page must open again. */
export type NamesConfig=string|{url?:string;file?:File;index?:string|File;local?:string};
export const NAMES={HEAD:'#gb-names',VERSION:1,BLOCK:65280,IDX_BYTES:16777216,IDX_LINES:1e6,IDX_LINE:1000,NAME:200,BLOCKS:4,LIMIT:100};
export interface NameLine{key:string;name:string;contig:string;start:number;end:number;type:string;file:string}
/** ASCII A to Z to a to z; every other character stays. */
export const fold=(s:string):string=>s.replace(/[A-Z]/g,c=>String.fromCharCode(c.charCodeAt(0)+32));
/** The index URL: `.idx` after the path, the query kept. */
export const idxUrl=(u:string):string=>{const i=u.search(/[?#]/);return i<0?`${u}.idx`:`${u.slice(0,i)}.idx${u.slice(i)}`;};
