import {open,readFile,stat} from 'node:fs/promises';
import {constants,gunzipSync,inflateRawSync} from 'node:zlib';
import http from 'node:http';
import https from 'node:https';
import {isIP} from 'node:net';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {formatOf,indexCandidates,leaf,namesBad,resolveTrack} from '../browser/config';
import {idxUrl} from '../browser/names';
import type {BrowserConfig,Format,TrackConfig} from '../browser/types';
import {REFS} from '../formats/limits';
import {vcfLength} from './input';
import type {Io} from './main';
import {CliError,HELP_OPT,M,helpText,href,strip} from './msg';
import {badKey,type Msg} from '../browser/msg';
/** @public */
export type CheckName='ranges'|'origin'|'expose'|'encoding'|'format'|'preflight'|'index'|'assembly';
/** @public */
export interface CheckRow{name:CheckName;status:'ok'|'warn'|'fail';detail:string;fix?:string}
export interface CheckResult{url:string;checks:CheckRow[]}
/** Options of `genome-browser check`; the docs tests read them. */
export const OPTS={origin:{type:'string'},header:{type:'string',short:'H',multiple:true},config:{type:'string'},base:{type:'string'},json:{type:'boolean'}} as const;
const DESC:Record<string,[string,string]>={origin:['url','origin of the page that loads the files (default https://example.com)'],header:['header','request header "name: value" for hosts that need auth, sent only to the hosts of the URLs, --base and --config named here; values are never printed'],config:['file|url','check each URL and look for a contig length source'],base:['url','folder URL that relative URLs of --config resolve against'],json:['','print the results as JSON']};
const HELP=()=>helpText('check','Test that a URL serves byte ranges, CORS headers, no transfer encoding, the right format and its index files. A local path gets the format and index checks.',OPTS,DESC,['genome-browser check https://data.example.org/genes.gff3.gz','genome-browser check --config out/browser.json --base https://data.example.org/hg38/']).replace('[options]','[options] [<url|path>...]');
interface O{vcf?:(status:'yes'|'unknown')=>void;origin:string;headers:Record<string,string>;connect?:Io['connect'];format?:Format;index?:string;kind?:'plain'|'names';genotypes?:boolean;allow?:Set<string>;ms?:number}
const DL=30000,SCHEME=/^(?:[a-z][a-z0-9+.-]*:\/\/|file:|[a-z]:[\\/])/i,CAP=65536,MIB=1048576,MIB64=67108864,CONF=16777216,SUF=/\.(b?gz|bam)$/i,NAMESF=/\.tsv\.b?gz$/i,TXT=new Set<Format>(['bed','bedgraph','bedpe','gff3','gtf','vcf']);
interface Res{status:number;headers:http.IncomingHttpHeaders;body:Uint8Array;more:boolean}
const req=(u:URL,method:string,headers:Record<string,string>,cap:number,cn?:Io['connect'],ms=DL):Promise<Res>=>new Promise((ok,no)=>{
  const c=cn?.(u),tls=c?c.tls:u.protocol==='https:',h=(c?.host??u.hostname).replace(/^\[|\]$/g,''),done=(f:()=>void)=>{if(!fin){fin=true;clearTimeout(t);f();}};let fin=false,t:NodeJS.Timeout|undefined;
  const r=(tls?https:http).request({host:h,port:c?.port??(u.port||undefined),path:u.pathname+u.search,method,headers:{...headers,host:u.host},...isIP(u.hostname.replace(/^\[|\]$/g,''))?{}:{servername:u.hostname},agent:false},res=>{
    const ch:Buffer[]=[];let n=0,ended=false;
    const end=(more:boolean)=>done(()=>ok({status:res.statusCode??0,headers:res.headers,body:new Uint8Array(Buffer.concat(ch).subarray(0,cap)),more}));
    res.on('data',(b:Buffer)=>{ch.push(b);n+=b.length;if(n>cap){end(true);res.destroy();r.destroy();}});res.on('end',()=>{ended=true;end(false);});res.on('error',e=>done(()=>no(e)));
    res.on('close',()=>{if(ended)end(false);else done(()=>no(Object.assign(new Error('connection closed before the body ended'),{code:'ECONNRESET'})));});
  });
  t=setTimeout(()=>{done(()=>no(Object.assign(new Error('timeout'),{code:'ETIMEDOUT'})));r.destroy();},ms);
  r.setTimeout(20000,()=>r.destroy(Object.assign(new Error('timeout'),{code:'ETIMEDOUT'})));r.on('error',e=>done(()=>no(e)));r.end();
});
const org=(u:string)=>{try{return new URL(u).origin;}catch{return '';}},ou=(u:string,o:O):O=>o.allow&&!o.allow.has(org(u))?{...o,headers:{}}:o;
const code=(e:unknown)=>(e as NodeJS.ErrnoException)?.code??'error',hv=(r:Res,k:string)=>{const v=r.headers[k];return Array.isArray(v)?v.join(', '):v;};
const mk=(name:CheckName,status:CheckRow['status'],detail:string,m?:Msg):CheckRow=>({name,status,detail,...m?{fix:m.fix}:{}}),fail=(n:CheckName,m:Msg)=>mk(n,'fail',m.cause,m),warn=(n:CheckName,m:Msg)=>mk(n,'warn',m.cause,m);
const bgzf=(b:Uint8Array)=>{
  if(b.length<18||b[0]!==31||b[1]!==139||!(b[3]&4))return false;
  const x=b[10]|b[11]<<8;for(let i=12;i+4<=12+x&&i+4<=b.length;){const l=b[i+2]|b[i+3]<<8;if(b[i]===66&&b[i+1]===67&&l===2)return true;i+=4+l;}return false;
};
const sig=(b:Uint8Array,a:number[][])=>a.some(s=>s.every((x,i)=>b[i]===x));
const MAGIC:Record<string,[string,number[][]]>={hic:['Hi-C v8 or v9',[[72,73,67,0,8,0,0,0],[72,73,67,0,9,0,0,0]]],bigwig:['BigWig',[[0x26,0xfc,0x8f,0x88],[0x88,0x8f,0xfc,0x26]]],bigbed:['BigBed',[[0xeb,0xf2,0x89,0x87],[0x87,0x89,0xf2,0xeb]]],twobit:['2bit',[[0x43,0x27,0x41,0x1a],[0x1a,0x41,0x27,0x43]]]};
/** The format row from the first bytes. `size` is the file size when known. */
function formatRow(url:string,p:string,fm:Format|undefined,kind:O['kind'],head:Uint8Array,size?:number):CheckRow{
  const big=size!==undefined&&size>MIB64,gz=head[0]===31&&head[1]===139;
  if(big&&(kind==='plain'||(!gz&&kind!=='names'&&fm&&TXT.has(fm))))return fail('format',M.ckPlain(url,fm,size!));
  if(kind==='plain')return mk('format','ok','plain text');
  if(!fm&&kind!=='names')return warn('format',M.ckUnknown(url));
  if(fm==='cram'){
    if(head.length<26||!sig(head,[[67,82,65,77]]))return fail('format',M.ckMagic(url,'CRAM'));
    if(head[4]!==3||head[5]>1)return fail('format',M.ckVersion(url));
    return mk('format','ok',`CRAM 3.${head[5]} signature, reference bases not checked`);
  }
  const mg=fm&&MAGIC[fm];if(mg)return sig(head,mg[1])?mk('format','ok',`${mg[0]} signature`):fail('format',M.ckMagic(url,mg[0]));
  if(fm==='bam'||SUF.test(p)){
    if(bgzf(head))return mk('format','ok','BGZF');
    if(fm==='bam')return fail('format',M.ckBam(url));
    return gz?(big?fail:warn)('format',M.ckGzip(url,big)):fail('format',M.ckMagic(url,'BGZF'));
  }
  return mk('format','ok','plain text');
}
/** The text of `b` when it is plain text, else of its first BGZF blocks up to the end of the `#CHROM` line, a block that inflates past 64 KiB or about 1 MiB of text. `all` is true when that is all the text of `b`. */
export function headText(b:Uint8Array):{t:string;all:boolean}{
  if(b[0]!==31||b[1]!==139)return {t:new TextDecoder('latin1').decode(b),all:true};
  let t='',i=0,c=-1;
  while(i+18<=b.length&&b[i]===31&&b[i+1]===139&&b[i+3]&4&&t.length<MIB){
    const x=b[i+10]|b[i+11]<<8;let bs=-1;for(let j=i+12;j+4<=i+12+x;){const l=b[j+2]|b[j+3]<<8;if(b[j]===66&&b[j+1]===67&&l===2)bs=(b[j+4]|b[j+5]<<8)+1;j+=4+l;}
    if(bs<0||i+bs>b.length)break;
    let s:string;try{s=inflateRawSync(b.subarray(i+12+x,i+bs-8),{maxOutputLength:CAP}).toString('latin1');}catch{break;}
    const k=t.length;t+=s;i+=bs;
    if(c<0){const j=t.indexOf('\n#CHROM',Math.max(0,k-7));c=j>=0?j+1:t.startsWith('#CHROM')?0:-1;}
    if(c>=0&&t.indexOf('\n',Math.max(c,k))>=0)break;
  }
  return {t,all:i>=b.length};
}
/** The format row of a VCF track with genotypes: the container, the sample count and whether a GT line exists. `whole` says `head` is the whole file, so a `#CHROM` line may end it without a newline. Sample IDs never reach the row. */
function gtRow(url:string,head:Uint8Array,r:CheckRow,whole:boolean):CheckRow{
  const {t,all}=headText(head),m=(whole&&all?/(?:^|\n)(#CHROM[^\n]*)(?:\n|$)/:/(?:^|\n)(#CHROM[^\n]*)\n/).exec(t),pre=head[0]===31&&head[1]===139?'BGZF':'plain text';
  if(!m)return mk('format','ok',`${pre}, samples not counted (the header is past 64 KiB)`);
  const c=m[1].replace(/\r$/,'').split('\t'),n=Math.max(0,c.length-9),gt=/(?:^|\n)##FORMAT=<ID=GT[,>]/.test(t);
  if(!n)return warn('format',M.ckNoSamples(url));
  if(!gt)return warn('format',M.ckNoGT(url));
  const seen=new Set<string>();let d=0,f=0;c.slice(9).forEach((s,k)=>{if(seen.has(s)){d++;if(!f)f=k+1;}else seen.add(s);});
  return mk('format',r.status,`${pre}, ${n} sample${n===1?'':'s'}, GT${d?`, ${d} duplicate sample name${d>1?'s':''}, first repeat at sample column ${f}`:''}`);
}
const ixt=(b:Uint8Array)=>new TextDecoder('latin1').decode(b.subarray(0,4096));
/** Why the first bytes of an index file cannot be what its name says, or undefined. */
const HTMLWHY='not a names index (the host returned HTML or other bytes, starting with <)';
function ixBad(c:string,names:boolean,b:Uint8Array,fm?:Format):string|undefined{
  const p=c.replace(/[?#].*$/,''),no=(w:string)=>`not ${w} (the host returned HTML or other bytes)`;
  if(fm==='cram'){
    // Inspect the first CRAI row. The probe may be a prefix of a much larger gzip stream.
    try{
      const first=gunzipSync(b.subarray(0,1024),{finishFlush:constants.Z_SYNC_FLUSH,maxOutputLength:2*MIB}).toString('latin1',0,128);
      if(/^-?\d+(?:\t\d+){5}\r?(?:\n|$)/.test(first))return;
    }catch{/* missing or invalid gzip header */}
    return 'expected a gzip CRAI index with six columns';
  }
  if(names)return ixt(b).startsWith('#gb-names\t')?undefined:b[0]===60?HTMLWHY:no('a names index');
  if(/\.(tbi|csi)$/i.test(p))return b[0]===31&&b[1]===139?undefined:no('a BGZF index');
  if(/\.bai$/i.test(p))return sig(b,[[66,65,73,1]])?undefined:no('a BAI index');
  if(/\.fai$/i.test(p)){const f=ixt(b).split('\n')[0].replace(/\r$/,'').split('\t').length;return f===5||f===6?undefined:no('a FASTA index');}
}
interface Pr{rows:CheckRow[];head:Uint8Array;size?:number;stop:boolean}
async function probe(url:string,o0:O):Promise<Pr>{
  const o=ou(url,o0);
  const rows:CheckRow[]=[],names=Object.keys(o.headers);let r:Res,u:URL;
  try{u=new URL(url);}catch{return {rows:[fail('ranges',M.ckBadUrl(url))],head:new Uint8Array(),stop:true};}
  try{r=await req(u,'GET',{Origin:o.origin,'Accept-Encoding':'gzip, deflate, br',Range:'bytes=0-65535',...o.headers},CAP,o.connect,o.ms);}
  catch(e){rows.push(fail('ranges',M.ckNet(url,code(e))));return {rows,head:new Uint8Array(),stop:true};}
  let size:number|undefined;const cl=Number(hv(r,'content-length')),st=r.status;
  if(st>=300&&st<400)rows.push(fail('ranges',M.ckRedirect(url,st,((l:string|undefined)=>l?strip(href(l,url)):undefined)(hv(r,'location')))));
  else if(st===206){
    const m=/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(hv(r,'content-range')??'');
    if(!m||m[1]!=='0')rows.push(fail('ranges',M.ckRange(url,'answers 206 without a Content-Range that starts at byte 0')));
    else{if(m[3]!=='*')size=+m[3];rows.push(mk('ranges','ok',`206, bytes ${m[1]}-${m[2]}/${m[3]}`));}
  }else if(st===200){
    if(Number.isFinite(cl))size=cl;else if(!r.more)size=r.body.length;
    rows.push(size!==undefined&&size>MIB64?fail('ranges',M.ckBig(url,size)):size===undefined?fail('ranges',M.ckRange(url,'answers 200 with no Content-Length and more than 64 KiB of body, so the size is unknown and may be above the 64 MiB the browser reads whole')):warn('ranges',M.ckWhole(url,size)));
  }else rows.push(fail('ranges',M.ckHttp(url,st)));
  if(rows[0].status==='fail')return {rows,head:r.body,size,stop:true};
  if(org(url)===o.origin){
    rows.push(mk('origin','ok','same origin, no CORS headers needed'),mk('expose','ok','same origin, no CORS headers needed'));
    const ce=(hv(r,'content-encoding')??'').trim().toLowerCase();rows.push(!ce||ce==='identity'?mk('encoding','ok','none'):fail('encoding',M.ckEnc(url,ce)));
    return {rows,head:r.body,size,stop:false};
  }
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
  const names=['range',...Object.keys(o.headers).map(k=>k.toLowerCase())],hasH=names.length>1;let ok=false,ao:string|undefined;
  if(org(url)===o.origin)return mk('preflight','ok','same origin, no preflight');
  try{
    const r=await req(new URL(url),'OPTIONS',{Origin:o.origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':names.join(',')},CAP,o.connect,o.ms),al=(hv(r,'access-control-allow-headers')??'').split(',').map(x=>x.trim().toLowerCase());
    ok=r.status>=200&&r.status<300&&(al.includes('*')||names.every(n=>al.includes(n)));ao=hv(r,'access-control-allow-origin');
    if(ok&&ao!=='*'&&ao!==o.origin)return (hasH?fail:warn)('preflight',M.ckPreOrigin(url,o.origin,ao,names));
  }catch{ok=false;}
  return ok?mk('preflight','ok','allowed'):(hasH?fail:warn)('preflight',M.ckPre(url,names,hasH));
}
const bad=(r:CheckRow[])=>r.find(x=>x.status==='fail');
/** Checks one URL or local path. */
export async function checkUrl(url:string,o:O):Promise<CheckResult>{
  if(SCHEME.test(url)&&!/^https?:\/\//i.test(url))return {url,checks:[fail('ranges',M.ckScheme(url))]};
  if(/^https?:\/\//i.test(url)){const s=strip(url);if(s!==url)return {url:s,checks:[fail('ranges',M.ckUserinfo(s))]};}
  if(/^https?:\/\//i.test(url)){try{new URL(url);}catch{return {url,checks:[fail('ranges',M.ckBadUrl(url))]};}}
  const net=/^https?:\/\//i.test(url),checks:CheckRow[]=[],p=net?url.replace(/[?#].*$/,''):url,E=(x:string)=>net?x:x.replace(/\?/g,'\ue000').replace(/#/g,'\ue001'),D=(x:string)=>net?x:x.replace(/\ue000/g,'?').replace(/\ue001/g,'#'),fm=o.format??formatOf(E(p)),names=o.kind==='names'||(!o.kind&&!fm&&NAMESF.test(p)),kind=names?'names':o.kind;
  let head:Uint8Array,size:number|undefined;
  if(net){
    const pr=await probe(url,o);checks.push(...pr.rows);if(pr.stop)return {url,checks};
    head=pr.head;size=pr.size;
  }else{
    try{const h=await open(url,'r');try{head=new Uint8Array(CAP);const{bytesRead}=await h.read(head,0,CAP,0);head=head.subarray(0,bytesRead);size=(await h.stat()).size;}finally{await h.close();}}
    catch(e){checks.push(fail('format',M.ckLocal(url,code(e))));return {url,checks};}
  }
  if(fm==='vcf'&&o.vcf){
    const {t,all}=headText(head);
    if(t.split('\n').some(vcfLength))o.vcf('yes');
    else if(!/^#CHROM/m.test(t)&&(!all||size===undefined||size>head.length))o.vcf('unknown');
  }
  let f=formatRow(url,p,fm,kind,head,size);if(o.genotypes&&fm==='vcf'&&f.status==='ok')f=gtRow(url,head,f,size!==undefined&&head.length>=size);checks.push(f);
  if(net)checks.push(await preflight(url,o));
  if(f.status==='warn'&&!fm&&!names)return {url,checks};
  const cands=o.index?[o.index]:names?[net?idxUrl(url):url+'.idx']:kind==='plain'||!fm?[]:indexCandidates(E(url),fm).map(D),req2=!!o.index||names||fm==='fasta',big=size!==undefined&&size>MIB64;
  if(!cands.length){checks.push(mk('index','ok','no index file needed'));return {url,checks};}
  const required=req2||fm==='bam'||fm==='cram';
  const tried:string[]=[],first:string[]=[];let html:string|undefined,hf:CheckRow|undefined;
  for(const c of cands){
    let why:string|undefined;
    if(net){const q=await probe(c,o),b=bad(q.rows);why=b?.detail??ixBad(c,names,q.head,fm);if(b&&!hf&&b.name!=='ranges')hf=b;}
    else why=await open(c,'r').then(async h=>{try{const b=new Uint8Array(CAP),{bytesRead}=await h.read(b,0,CAP,0);return ixBad(c,names,b.subarray(0,bytesRead),fm);}catch(e){return code(e);}finally{await h.close();}},e=>code(e)==='ENOENT'?'no such file':code(e));
    if(why===undefined){if(!req2){checks.push(mk('index','ok',D(leaf(E(c)))));return {url,checks};}tried.push(D(leaf(E(c))));}
    else{first.push(`${D(leaf(E(c)))}: ${why}`);if(why===HTMLWHY&&net&&html===undefined)html=c;}
  }
  if(req2&&!first.length){checks.push(mk('index','ok',tried.join(', ')));return {url,checks};}
  if(/^https?:\/\/[^#]*\?/i.test(url)&&first.length&&first.every(f=>/status 40[13]$/.test(f))){const m=M.ckSigned(url,names,fm);checks.push({...(required?fail:big?fail:warn)('index',m),detail:`${m.cause}; tried ${first.join('; ')}`});return {url,checks};}
  const m=names?html?M.ckIdxHtml(url,html):M.ckIdx(url):M.ckIndex(url,fm,big,required),row=required?fail('index',m):(big?fail:warn)('index',m);
  checks.push({...row,...hf?.fix?{fix:hf.fix}:{},detail:`${m.cause}; tried ${first.join('; ')}`});return {url,checks};
}
const HDR=/^([!#$%&'*+.^_`|~0-9A-Za-z-]+):\s*(.*)$/s;
const abs0=(u:string,base?:string):string|undefined=>SCHEME.test(u)?(/^https?:\/\//i.test(u)?href(u):u):base?new URL(u,base).href:undefined;
interface Tg{url:string;o:Partial<O>}
/** Every URL a browser config names, with how to check each. A relative URL with no base comes back in `rel`. */
function targets(c:BrowserConfig,base?:string){
  let lengths=false,unknown=false,cram=false,reference=false;
  const vcfs=new Set<string>();
  const inv:string[]=[],abs=(u:string,b?:string)=>{try{return abs0(u,b);}catch{inv.push(u);return null;}},
    t:Tg[]=[],rel:string[]=[],badk:Msg[]=[],seen=new Set<string>(),put=(u:string,o:Partial<O>)=>{if(!seen.has(u)){seen.add(u);t.push({url:u,o});}},
    add=(u:unknown,o:Partial<O>,ix?:unknown)=>{
    if(typeof u!=='string')return;const a=abs(u,base);if(a===null)return;if(a===undefined){rel.push(u);return;}
    const i=typeof ix==='string'?abs(ix,base)??undefined:undefined;if(typeof ix==='string'&&i===undefined)rel.push(ix);if(!seen.has(a))put(a,i?{...o,index:i}:o);
  },
  trk=(k:TrackConfig,dflt?:Format,visible=k.visible!==false)=>{
    if(typeof k.url!=='string')return;const a=abs(k.url,base);if(a===null)return;if(a===undefined){rel.push(k.url);return;}
    const rs=(x:unknown)=>{if(typeof x!=='string')return;const r=abs(x,base);if(r===undefined)rel.push(x);return r??undefined;},i=rs(k.index),g=rs(k.gzi);
    let r:ReturnType<typeof resolveTrack>|undefined;try{r=resolveTrack({...k,url:a,format:k.format??formatOf(a)??dflt,index:i,gzi:g});}catch{/* unknown format: checkUrl warns */}
    if(r?.format==='cram')cram=true;
    if(dflt&&r&&(r.format==='twobit'||r.format==='fasta'))reference=true;
    if(visible&&r){
      if(r.format==='vcf')vcfs.add(a);
      else if(['fasta','twobit','bigbed','bigwig','bam','hic'].includes(r.format))lengths=true;
    }
    put(a,r?{format:r.format,...k.genotypes===true&&r.format==='vcf'?{genotypes:true}:{},...typeof r.index==='string'?{index:r.index}:{}}:i?{index:i}:{});
    if(typeof r?.gzi==='string')put(r.gzi,{kind:'plain'});else if(g)put(g,{kind:'plain'});
  };
  const a=c.assembly,sq=a?.sequence,sc=typeof sq==='object'&&sq&&!(typeof File!=='undefined'&&sq instanceof File)?sq as TrackConfig:undefined;
  if(typeof sq==='string')trk({url:sq},'fasta');else if(sc)trk(sc,'fasta',true);
  if(Array.isArray(a?.contigs)&&a.contigs.length&&a.contigs.length<=REFS&&a.contigs.every(x=>typeof x?.name==='string'&&x.name&&Number.isSafeInteger(x.length)&&x.length>0))lengths=true;
  if(typeof a?.chromSizes==='string'&&a.chromSizes.trim())lengths=true;
  add(a?.chromSizes,{kind:'plain'});add(typeof a?.aliases==='string'?a.aliases:undefined,{kind:'plain'});add(typeof a?.cytobands==='string'?a.cytobands:undefined,{kind:'plain'});add(typeof c.trackMeta==='string'?c.trackMeta:undefined,{kind:'plain'});
  const n=c.names,nb=n===undefined?undefined:namesBad(n);if(nb)badk.push(badKey(...nb));else if(typeof n==='string')add(n,{kind:'names'});else if(n&&typeof n==='object'&&!(typeof File!=='undefined'&&n instanceof File))add(n.url,{kind:'names'},n.index);
  for(const x of c.tracks??[]){trk(typeof x==='string'?{url:x}:x);if(typeof x!=='string')for(const q of Array.isArray(x.sources)?x.sources:[])if(q&&typeof q.url==='string')trk({url:q.url,format:q.format,index:q.index},undefined,x.visible!==false);}
  const vcf=(s:'yes'|'unknown')=>{if(s==='yes')lengths=true;else unknown=true;};
  const missing=()=>cram&&!reference?fail('assembly',M.ckReference()):lengths?undefined:(unknown?warn:fail)('assembly',M.lengths(unknown));
  return {t,rel,bad:badk,inv,vcfs,vcf,missing};
}
async function loadConfig(src:string,io:Io,o:O):Promise<BrowserConfig>{
  const url=/^https?:\/\//i.test(src);let text:string;
  try{
    if(url){const r=await req(new URL(src),'GET',{...o.headers,'Accept-Encoding':'identity'},CONF,o.connect,o.ms);if(r.status!==200)throw new CliError(M.ckConfig(src,`answers with status ${r.status}`,true));if(r.more)throw new CliError(M.ckCfgBig(src));text=new TextDecoder().decode(r.body);}
    else{const f=resolve(io.cwd,src);if((await stat(f)).size>CONF)throw new CliError(M.ckCfgBig(src));text=await readFile(f,'utf8');}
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
  for(const h of o.header??[]){const m=HDR.exec(h);if(!m)throw new CliError(M.ckHeader());hd[m[1]]=m[2];}
  let origin='https://example.com';
  if(o.base!==undefined){let u:URL|undefined;try{u=new URL(o.base);}catch{/* bad */}if(!u||!/^https?:$/.test(u.protocol))throw new CliError(M.ckBase(strip(o.base)));}
  if(/^https?:\/\//i.test(o.config??'')&&strip(o.config!)!==href(o.config!))throw new CliError(M.ckUserinfo(strip(o.config!)));
  if(o.origin!==undefined){let u:URL|undefined;try{u=new URL(o.origin);}catch{/* bad */}if(!u||!/^https?:$/.test(u.protocol))throw new CliError(M.ckOrig(o.origin));origin=u.origin;}
  if(!v.positionals.length&&!o.config)throw new CliError(M.ckNone());
  const jobs:{url:string;o:Partial<O>}[]=v.positionals.map(p=>({url:/^https?:\/\//i.test(p)?href(p):SCHEME.test(p)?p:resolve(io.cwd,p),o:{}})),seen=new Set(jobs.map(j=>j.url)),
    allow=new Set([...jobs.map(j=>org(j.url)),org(o.base??''),/^https?:\/\//i.test(o.config??'')?org(o.config!):''].filter(Boolean)),
    bo:O={origin,headers:hd,connect:io.connect,allow},out:CheckResult[]=[];
  let config:ReturnType<typeof targets>|undefined;
  if(o.config){
    config=targets(await loadConfig(/^https?:\/\//i.test(o.config)?href(o.config):o.config,io,{...bo,headers:ou(href(o.config),bo).headers}),o.base);
    const {t,rel,bad:bk,inv}=config;
    for(const x of t)if(!seen.has(x.url)){seen.add(x.url);jobs.push(x);}
    for(const m of bk)out.push({url:m.what,checks:[fail('format',m)]});
    for(const u of inv)out.push({url:u,checks:[fail('ranges',M.ckBadUrl(u))]});
    for(const u of rel)out.push({url:u,checks:[fail('ranges',M.ckRel(u))]});
  }
  const res:CheckResult[]=[];
  for(const j of jobs){
    const x=await checkUrl(j.url,{...bo,...j.o,vcf:config?.vcfs.has(j.url)?config.vcf:undefined});
    if(Object.keys(hd).length)for(const u of new Set([j.url,j.o.index??j.url].filter(u=>/^https?:\/\//i.test(u)&&!allow.has(org(u))))){x.checks.push(warn('origin',M.ckAuth(org(u),strip(u))));}
    res.push(x);
  }
  const assembly=config?.missing();
  if(o.config&&assembly)out.push({url:o.config,checks:[assembly]});
  const all=[...res,...out];io.out(o.json?JSON.stringify(all,null,2)+'\n':text(all,origin));
  return all.some(r=>r.checks.some(c=>c.status==='fail'))?1:0;
}
