import {link,lstat,mkdtemp,readFile,rename,rm,stat,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {fromJBrowseConfig,orderConfig} from '../browser/jbrowse';
import type {Io} from './main';
import {CliError,HELP_OPT,M,T,fmt,helpText,href,strip} from './msg';
/** Options of `genome-browser import`; the docs tests read them. */
export const OPTS={force:{type:'boolean'},assembly:{type:'string'},base:{type:'string'},out:{type:'string',short:'o'}} as const;
const DESC:Record<string,[string,string]>={force:['','replace an existing output file'],assembly:['name','assembly name or alias to import (default: the first)'],base:['url','folder URL that relative URLs of the config resolve against; end it with / (default: the config URL)'],out:['file','write the JSON here (default: print it)']};
const HELP=()=>helpText('import','Convert a JBrowse 2 config.json to a browser config. The skipped parts and their reasons go to stderr.',OPTS,DESC,['genome-browser import config.json -o browser.json','genome-browser import https://data.example.org/jb/config.json --assembly hg38']).replace('[options]','[options] <config.json|url>');
const CAP=16777216,HTTP=/^https?:\/\//i,nocred=(u:string)=>{if(strip(u)!==href(u))throw new CliError(M.imUserinfo(strip(u)));};
const code=(e:unknown)=>(e as NodeJS.ErrnoException)?.code??'error';
async function load(src:string,io:Io):Promise<string>{
  const url=HTTP.test(src);
  if(url)nocred(src);
  try{
    if(!url){const f=resolve(io.cwd,src);if((await stat(f)).size>CAP)throw new CliError(M.imBig(src));return await readFile(f,'utf8');}
    const r=await fetch(src,{headers:{'Accept-Encoding':'identity'},redirect:'manual',signal:AbortSignal.timeout(30000)});
    if(r.status>=300&&r.status<400)throw new CliError(M.imRedirect(src,(l=>l?strip(href(l,src)):'another URL')(r.headers.get('location')),r.status));
    if(r.status!==200)throw new CliError(M.ckConfig(src,`answers with status ${r.status}`,true));
    if(Number(r.headers.get('content-length'))>CAP){await r.body?.cancel();throw new CliError(M.imBig(src));}
    const ch:Uint8Array[]=[],rd=r.body?.getReader();let n=0;
    for(let c=await rd?.read();c&&!c.done;c=await rd?.read()){n+=c.value.length;if(n>CAP){await rd?.cancel();throw new CliError(M.imBig(src));}ch.push(c.value);}
    return Buffer.concat(ch).toString('utf8');
  }catch(e){
    if(e instanceof CliError)throw e;
    if((e as Error)?.name==='TimeoutError')throw new CliError(M.imTimeout(src));
    throw new CliError(M.ckConfig(src,url?`no response (${code((e as {cause?:unknown})?.cause??e)})`:code(e)==='ENOENT'?'no such file':`cannot read it (${code(e)})`,url));
  }
}
/** `genome-browser import`: JBrowse 2 config.json to browser.json. Skipped parts and notes go to stderr; exit 1 when no track and no sequence came out. */
export async function importCmd(argv:string[],io:Io):Promise<number>{
  let v;try{v=parseArgs({args:argv,options:{...OPTS,...HELP_OPT},allowPositionals:true});}catch(e){throw new CliError(M.option('import',e as Error));}
  if(v.values.help){io.out(HELP());return 0;}
  const o=v.values,[src,...more]=v.positionals;if(!src)throw new CliError(M.imNone());if(more.length)throw new CliError(M.imMany(more[0]));
  let base=HTTP.test(src)?src:undefined;
  if(o.base!==undefined){let u:URL|undefined;try{u=new URL(o.base);}catch{/* bad */}if(!u||!/^https?:$/.test(u.protocol))throw new CliError(M.imBase(strip(o.base)));nocred(o.base);base=o.base;const p=u.pathname;if(!p.endsWith('/')&&!/\./.test(p.slice(p.lastIndexOf('/')+1)))io.err(fmt(M.imSlash(strip(o.base),p.slice(p.lastIndexOf('/')+1)||'the host'))+'\n');}
  const text=await load(src,io);let j:unknown;
  try{j=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw new CliError(M.ckConfig(src,'is not valid JSON',HTTP.test(src)));}
  if(!j||typeof j!=='object'||Array.isArray(j))throw new CliError(M.ckConfig(src,'is not a JSON object',HTTP.test(src)));
  const r=fromJBrowseConfig(j,{assembly:o.assembly,base,baseFlag:'--base <url>'}),tracks=(r.config.tracks??[]).length;
  for(const s of r.skipped)io.err(`skipped ${s.what}: ${s.reason}\n`);
  for(const n of r.notes)io.err(`note: ${n}\n`);
  if(!tracks&&!r.config.assembly?.sequence&&!r.config.assembly?.chromSizes)throw new CliError(M.imNothing(src));
  const out=JSON.stringify(orderConfig(r.config),null,2)+'\n';
  if(!o.out){io.out(out);io.err(`${T.imported(tracks,r.skipped.length)}\n`);return 0;}
  const dest=resolve(io.cwd,o.out);
  try{
    const existing=await lstat(dest,{bigint:true}).catch(e=>{if(code(e)!=='ENOENT')throw e;});
    if(existing){
      if(!HTTP.test(src)){
        const input=await stat(resolve(io.cwd,src),{bigint:true}),target=existing.isSymbolicLink()?await stat(dest,{bigint:true}):existing;
        if(input.dev===target.dev&&input.ino===target.ino)throw new CliError(M.imConflict(o.out,true));
      }
      if(!existing.isFile())throw new CliError(M.imWrite(o.out,'expected a regular file'));
      if(!o.force)throw new CliError(M.imConflict(o.out,false));
    }
    const dir=await mkdtemp(join(dirname(dest),'.import.tmp-')),tmp=join(dir,'config');
    try{
      await writeFile(tmp,out,{flag:'wx',mode:existing?Number(existing.mode)&0o777:0o666});
      // link refuses to replace a file created since the check.
      if(existing)await rename(tmp,dest);else await link(tmp,dest);
    }finally{await rm(dir,{recursive:true,force:true});}
  }catch(e){if(e instanceof CliError)throw e;throw new CliError(M.imWrite(o.out,code(e)));}
  io.out(`${T.wroteConfig(o.out,tracks,r.skipped.length)}\n`);return 0;
}
