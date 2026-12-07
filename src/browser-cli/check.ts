import {open,readFile,stat} from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {formatOf,indexCandidates,leaf} from '../browser/config';
import {idxUrl} from '../browser/names';
import type {BrowserConfig,Format,TrackConfig} from '../browser/types';
import type {Io} from './main';
import {CliError,HELP_OPT,M,fmt,helpText} from './msg';
import type {Msg} from '../browser/msg';
/** @public */
export type CheckName='ranges'|'origin'|'expose'|'encoding'|'format'|'preflight'|'index';
/** @public */
export interface CheckRow{name:CheckName;status:'ok'|'warn'|'fail';detail:string;fix?:string}
export interface CheckResult{url:string;checks:CheckRow[]}
/** Options of `genome-browser check`; the docs tests read them. */
export const OPTS={origin:{type:'string'},H:{type:'string',short:'H',multiple:true},config:{type:'string'},base:{type:'string'},json:{type:'boolean'}} as const;
const DESC:Record<string,[string,string]>={origin:['url','origin of the page that loads the files (default https://example.com)'],H:['header','request header "name: value", for hosts that need auth; values are never printed'],config:['file|url','check every URL of a browser config'],base:['url','folder URL that relative URLs of --config resolve against'],json:['','print the results as JSON']};
const HELP=()=>helpText('check','Test that a URL serves byte ranges, CORS headers, no transfer encoding, the right format and its index files. A local path gets the format and index checks.',OPTS,DESC,['genome-browser check https://data.example.org/genes.gff3.gz','genome-browser check --config out/browser.json --base https://data.example.org/hg38/']).replace('[options]','[options] [<url|path>...]');
interface O{origin:string;headers:Record<string,string>;connect?:Io['connect'];format?:Format;index?:string;kind?:'plain'|'names';allow?:Set<string>}
const CAP=65536,MIB64=67108864,CONF=16777216,SUF=/\.(b?gz|bam)$/i,NAMESF=/\.tsv\.b?gz$/i;
interface Res{status:number;headers:http.IncomingHttpHeaders;body:Uint8Array}
const req=(u:URL,method:string,headers:Record<string,string>,cap:number,cn?:Io['connect']):Promise<Res>=>new Promise((ok,no)=>{
  const c=cn?.(u),tls=c?c.tls:u.protocol==='https:',h=(c?.host??u.hostname).replace(/^\[|\]$/g,''),done=(f:()=>void)=>{if(!fin){fin=true;f();}};let fin=false;
  const r=(tls?https:http).request({host:h,port:c?.port??(u.port||undefined),path:u.pathname+u.search,method,headers:{...headers,host:u.host},servername:u.hostname,agent:false},res=>{
    const ch:Buffer[]=[];let n=0;
    const end=()=>done(()=>ok({status:res.statusCode??0,headers:res.headers,body:new Uint8Array(Buffer.concat(ch).subarray(0,cap))}));
    res.on('data',(b:Buffer)=>{ch.push(b);n+=b.length;if(n>=cap){end();res.destroy();r.destroy();}});res.on('end',end);res.on('error',e=>done(()=>no(e)));res.on('close',end);
  });
  r.setTimeout(20000,()=>r.destroy(Object.assign(new Error('timeout'),{code:'ETIMEDOUT'})));r.on('error',e=>done(()=>no(e)));r.end();
});
const href=(u:string,b?:string)=>{try{return new URL(u,b).href;}catch{return u;}},org=(u:string)=>{try{return new URL(u).origin;}catch{return '';}},ou=(u:string,o:O):O=>o.allow&&!o.allow.has(org(u))?{...o,headers:{}}:o;
const code=(e:unknown)=>(e as NodeJS.ErrnoException)?.code??'error',hv=(r:Res,k:string)=>{const v=r.headers[k];return Array.isArray(v)?v.join(', '):v;};
const mk=(name:CheckName,status:CheckRow['status'],detail:string,m?:Msg):CheckRow=>({name,status,detail,...m?{fix:m.fix}:{}}),fail=(n:CheckName,m:Msg)=>mk(n,'fail',m.cause,m),warn=(n:CheckName,m:Msg)=>mk(n,'warn',m.cause,m);
const bgzf=(b:Uint8Array)=>{
  if(b.length<18||b[0]!==31||b[1]!==139||!(b[3]&4))return false;
  const x=b[10]|b[11]<<8;for(let i=12;i+4<=12+x&&i+4<=b.length;){const l=b[i+2]|b[i+3]<<8;if(b[i]===66&&b[i+1]===67&&l===2)return true;i+=4+l;}return false;
};
const sig=(b:Uint8Array,a:number[][])=>a.some(s=>s.every((x,i)=>b[i]===x));
const MAGIC:Record<string,[string,number[][]]>={bigwig:['BigWig',[[0x26,0xfc,0x8f,0x88],[0x88,0x8f,0xfc,0x26]]],bigbed:['BigBed',[[0xeb,0xf2,0x89,0x87],[0x87,0x89,0xf2,0xeb]]],twobit:['2bit',[[0x43,0x27,0x41,0x1a],[0x1a,0x41,0x27,0x43]]]};
/** The format row from the first bytes. `size` is the file size when known. */
function formatRow(url:string,fm:Format|undefined,kind:O['kind'],head:Uint8Array,size?:number):CheckRow{
  const p=url.replace(/[?#].*$/,''),big=size!==undefined&&size>MIB64,gz=head[0]===31&&head[1]===139;
  if(kind==='plain')return mk('format','ok','plain text');
  if(!fm&&kind!=='names')return warn('format',M.ckUnknown(url));
  const mg=fm&&MAGIC[fm];if(mg)return sig(head,mg[1])?mk('format','ok',`${mg[0]} signature`):fail('format',M.ckMagic(url,mg[0]));
  if(fm==='bam'||SUF.test(p)){
    if(bgzf(head))return mk('format','ok','BGZF');
    if(fm==='bam')return fail('format',M.ckBam(url));
    return gz?(big?fail:warn)('format',M.ckGzip(url,big)):fail('format',M.ckMagic(url,'BGZF'));
  }
  return mk('format','ok','plain text');
}
interface Pr{rows:CheckRow[];head:Uint8Array;size?:number;stop:boolean}
async function probe(url:string,o0:O):Promise<Pr>{
  const o=ou(url,o0);
  const rows:CheckRow[]=[],names=Object.keys(o.headers);let r:Res;
  try{r=await req(new URL(url),'GET',{Origin:o.origin,'Accept-Encoding':'gzip, deflate, br',Range:'bytes=0-65535',...o.headers},CAP,o.connect);}
  catch(e){rows.push(fail('ranges',M.ckNet(url,code(e))));return {rows,head:new Uint8Array(),stop:true};}
  let size:number|undefined;const cl=Number(hv(r,'content-length')),st=r.status;
  if(st>=300&&st<400)rows.push(fail('ranges',M.ckRedirect(url,st,href(hv(r,'location')??'',url)||undefined)));
  else if(st===206){
    const m=/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(hv(r,'content-range')??'');
    if(!m||m[1]!=='0')rows.push(fail('ranges',M.ckRange(url,'answers 206 without a Content-Range that starts at byte 0')));
    else{if(m[3]!=='*')size=+m[3];rows.push(mk('ranges','ok',`206, bytes ${m[1]}-${m[2]}/${m[3]}`));}
  }else if(st===200){
    if(Number.isFinite(cl))size=cl;
    rows.push(size!==undefined&&size>MIB64?fail('ranges',M.ckBig(url,size)):warn('ranges',M.ckWhole(url,size)));
  }else rows.push(fail('ranges',M.ckHttp(url,st)));
  if(rows[0].status==='fail')return {rows,head:r.body,size,stop:true};
  const ao=hv(r,'access-control-allow-origin');
  rows.push(ao==='*'||ao===o.origin?mk('origin','ok',ao):fail('origin',M.ckOrigin(url,o.origin,ao)));
  const ex=(hv(r,'access-control-expose-headers')??'').split(',').map(x=>x.trim().toLowerCase());
  rows.push(st===200?mk('expose','ok','not needed, the host sends the whole file'):ex.includes('content-range')?mk('expose','ok','Content-Range'):ex.includes('*')?(names.length?warn('expose',M.ckStar(url)):mk('expose','ok','*')):fail('expose',M.ckExpose(url)));
  const ce=(hv(r,'content-encoding')??'').trim().toLowerCase();
  rows.push(!ce||ce==='identity'?mk('encoding','ok','none'):fail('encoding',M.ckEnc(url,ce)));
  return {rows,head:r.body,size,stop:false};
}
async function preflight(url:string,o0:O):Promise<CheckRow>{
  const o=ou(url,o0);
  const names=['range',...Object.keys(o.headers).map(k=>k.toLowerCase())],hasH=names.length>1;let ok=false;
  try{
    const r=await req(new URL(url),'OPTIONS',{Origin:o.origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':names.join(',')},CAP,o.connect),al=(hv(r,'access-control-allow-headers')??'').split(',').map(x=>x.trim().toLowerCase());
    ok=r.status>=200&&r.status<300&&(al.includes('*')||names.every(n=>al.includes(n)));
  }catch{ok=false;}
  return ok?mk('preflight','ok','allowed'):(hasH?fail:warn)('preflight',M.ckPre(url,names,hasH));
}
const bad=(r:CheckRow[])=>r.find(x=>x.status==='fail');
/** Checks one URL or local path. */
export async function checkUrl(url:string,o:O):Promise<CheckResult>{
  const net=/^https?:\/\//i.test(url),checks:CheckRow[]=[],p=url.replace(/[?#].*$/,''),fm=o.format??formatOf(p),names=o.kind==='names'||(!o.kind&&!fm&&NAMESF.test(p)),kind=names?'names':o.kind;
  let head:Uint8Array,size:number|undefined;
  if(net){
    const pr=await probe(url,o);checks.push(...pr.rows);if(pr.stop)return {url,checks};
    head=pr.head;size=pr.size;
  }else{
    try{const h=await open(url,'r');try{head=new Uint8Array(CAP);const{bytesRead}=await h.read(head,0,CAP,0);head=head.subarray(0,bytesRead);size=(await h.stat()).size;}finally{await h.close();}}
    catch{checks.push(fail('format',M.ckLocal(url)));return {url,checks};}
  }
  const f=formatRow(url,fm,kind,head,size);checks.push(f);
  if(net)checks.push(await preflight(url,o));
  if(f.status==='warn'&&!fm&&!names)return {url,checks};
  const cands=o.index?[o.index]:names?[idxUrl(url)]:kind==='plain'||!fm?[]:indexCandidates(url,fm),req2=!!o.index||names||fm==='fasta',big=size!==undefined&&size>MIB64;
  if(!cands.length){checks.push(mk('index','ok','no index file needed'));return {url,checks};}
  const tried:string[]=[],first:string[]=[];
  for(const c of cands){
    let why:string|undefined;
    if(net){const q=await probe(c,o);why=bad(q.rows)?.detail;}
    else why=await stat(c).then(()=>undefined,()=>'no such file');
    if(why===undefined){if(!req2){checks.push(mk('index','ok',leaf(c)));return {url,checks};}tried.push(leaf(c));}
    else first.push(`${leaf(c)}: ${why}`);
  }
  if(req2&&!first.length){checks.push(mk('index','ok',tried.join(', ')));return {url,checks};}
  const m=names?M.ckIdx(url):M.ckIndex(url,fm,req2||big),row=req2?fail('index',m):(big?fail:warn)('index',m);
  checks.push({...row,detail:`${first.join('; ')}`});return {url,checks};
}
const HDR=/^([!#$%&'*+.^_`|~0-9A-Za-z-]+):\s*(.*)$/s;
const abs=(u:string,base?:string)=>/^[a-z][a-z0-9+.-]*:/i.test(u)?href(u):base?new URL(u,base).href:undefined;
interface Tg{url:string;o:Partial<O>}
/** Every URL a browser config names, with how to check each. A relative URL with no base comes back in `rel`. */
function targets(c:BrowserConfig,base?:string):{t:Tg[];rel:string[]}{
  const t:Tg[]=[],rel:string[]=[],seen=new Set<string>(),add=(u:unknown,o:Partial<O>,ix?:unknown)=>{
    if(typeof u!=='string')return;const a=abs(u,base);if(a===undefined){rel.push(u);return;}
    if(seen.has(a))return;seen.add(a);const i=typeof ix==='string'?abs(ix,base):undefined;if(typeof ix==='string'&&i===undefined)rel.push(ix);t.push({url:a,o:i?{...o,index:i}:o});
  };
  const a=c.assembly,sq=a?.sequence,sc=typeof sq==='object'&&sq&&!(typeof File!=='undefined'&&sq instanceof File)?sq as TrackConfig:undefined;
  if(typeof sq==='string')add(sq,{format:formatOf(sq)??'fasta'});else if(sc)add(sc.url,{format:sc.format??formatOf(sc.url??'')??'fasta'},sc.index);
  if(sc)add(sc.gzi,{kind:'plain'});
  add(a?.chromSizes,{kind:'plain'});add(typeof a?.aliases==='string'?a.aliases:undefined,{kind:'plain'});
  const n=c.names;if(typeof n==='string')add(n,{kind:'names'});else if(n&&typeof n==='object'&&!(typeof File!=='undefined'&&n instanceof File))add(n.url,{kind:'names'},n.index);
  for(const x of c.tracks??[]){const k=typeof x==='string'?{url:x}:x;add(k.url,k.format?{format:k.format}:{},k.index);add(k.gzi,{kind:'plain'});}
  return {t,rel};
}
async function loadConfig(src:string,io:Io,o:O):Promise<BrowserConfig>{
  const url=/^https?:\/\//i.test(src);let text:string;
  try{
    if(url){const r=await req(new URL(src),'GET',{...o.headers,'Accept-Encoding':'identity'},CONF,o.connect);if(r.status!==200)throw new CliError(M.ckConfig(src,`answers ${r.status}`,true));text=new TextDecoder().decode(r.body);}
    else text=await readFile(resolve(io.cwd,src),'utf8');
  }catch(e){if(e instanceof CliError)throw e;throw new CliError(M.ckConfig(src,url?`no response (${code(e)})`:code(e)==='ENOENT'?'no such file':`cannot read it (${code(e)})`,url));}
  try{const j=JSON.parse(text);if(j&&typeof j==='object'&&!Array.isArray(j))return j;}catch{/* falls through */}
  throw new CliError(M.ckConfig(src,'is not a JSON object',url));
}
const text=(rs:CheckResult[],origin:string)=>`origin ${origin}\n${rs.map(r=>`\n${r.url}\n${r.checks.map(c=>`  ${c.status.padEnd(5)}${c.name.padEnd(10)}${c.detail}${c.fix&&c.status!=='ok'?'\n'+c.fix.split('\n').map(l=>`        ${l}`).join('\n'):''}`).join('\n')}\n`).join('')}`;
/** `genome-browser check`. Exit 1 when any check fails. */
export async function check(argv:string[],io:Io):Promise<number>{
  let v;try{v=parseArgs({args:argv,options:{...OPTS,...HELP_OPT},allowPositionals:true});}catch(e){throw new CliError(M.option('check',e as Error));}
  if(v.values.help){io.out(HELP());return 0;}
  const o=v.values,hd:Record<string,string>={};
  for(const h of o.H??[]){const m=HDR.exec(h);if(!m)throw new CliError(M.ckHeader());hd[m[1]]=m[2];}
  let origin='https://example.com';
  if(o.origin!==undefined){let u:URL|undefined;try{u=new URL(o.origin);}catch{/* bad */}if(!u||!/^https?:$/.test(u.protocol))throw new CliError(M.ckOrig(o.origin));origin=u.origin;}
  if(!v.positionals.length&&!o.config)throw new CliError(M.ckNone());
  const jobs:{url:string;o:Partial<O>}[]=v.positionals.map(p=>({url:/^https?:\/\//i.test(p)?href(p):resolve(io.cwd,p),o:{}})),seen=new Set(jobs.map(j=>j.url)),
    allow=new Set([...jobs.map(j=>org(j.url)),org(o.base??''),/^https?:\/\//i.test(o.config??'')?org(o.config!):''].filter(Boolean)),
    bo:O={origin,headers:hd,connect:io.connect,allow},out:CheckResult[]=[];
  if(o.config){
    const {t,rel}=targets(await loadConfig(/^https?:\/\//i.test(o.config)?href(o.config):o.config,io,{...bo,headers:ou(href(o.config),bo).headers}),o.base);
    for(const x of t)if(!seen.has(x.url)){seen.add(x.url);jobs.push(x);}
    for(const u of rel)out.push({url:u,checks:[fail('ranges',M.ckRel(u))]});
  }
  const res:CheckResult[]=[];
  for(const j of jobs){
    const x=await checkUrl(j.url,{...bo,...j.o});
    if(Object.keys(hd).length)for(const u of new Set([j.url,j.o.index??j.url].filter(u=>/^https?:\/\//i.test(u)&&!allow.has(org(u))))){x.checks.push(warn('origin',M.ckAuth(org(u),u)));}
    res.push(x);
  }
  const all=[...res,...out];io.out(o.json?JSON.stringify(all,null,2)+'\n':text(all,origin));
  return all.some(r=>r.checks.some(c=>c.status==='fail'))?1:0;
}
