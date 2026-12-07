import {mkdir,rename,rm,stat,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {formatOf} from '../browser/config';
import type {Io} from './main';
import {BgzfWriter,bgzf} from './bgzf-write';
import {IndexBuilder,depthFor,type Preset} from './index-write';
import {outName,readSorted,type PrepFormat} from './input';
import {CliError,M,T,fmt} from './msg';
import {extract,writeNames,type NameRec} from './names-write';
/** Options of `genome-browser prep`; the docs tests read them. */
export const OPTS={
  out:{type:'string',short:'o'},force:{type:'boolean'},csi:{type:'boolean'},bgz:{type:'boolean'},format:{type:'string'},
  'no-names':{type:'boolean'},'name-attrs':{type:'string'},'max-bytes':{type:'string'}
} as const;
const PRESET:Record<PrepFormat,Preset>={gff3:'gff',gtf:'gff',bed:'bed',bedgraph:'bed',vcf:'vcf'},NAMED=new Set(['gff3','gtf','bed']),TBI_MAX=536870911;
interface Out{name:string;data:Uint8Array}
const cat=(p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let q=0;for(const x of p){o.set(x,q);q+=x.length;}return o;};
/** `genome-browser prep`: sort, bgzip and index each input, write one name index, then browser.json. Nothing is written until every input has been read. */
export async function prep(argv:string[],io:Io):Promise<number>{
  let v;try{v=parseArgs({args:argv,options:OPTS,allowPositionals:true});}catch(e){throw new CliError(M.option((e as Error).message));}
  const o=v.values,od=o.out;if(!od)throw new CliError(M.needOut());if(!v.positionals.length)throw new CliError(M.needInput());
  const mb=o['max-bytes']===undefined?2147483648:/^\d+$/.test(o['max-bytes'])?+o['max-bytes']:0;if(!(mb>0))throw new CliError(M.maxBytes(o['max-bytes']!));
  const dir=resolve(io.cwd,od),shown=od.replace(/(.)\/+$/,'$1'),ext=o.bgz?'bgz':'gz',forced=o.format as PrepFormat|undefined,attrs=o['name-attrs']?.split(',').map(s=>s.trim()).filter(Boolean);
  const ins=v.positionals.map(p=>resolve(io.cwd,p)),outs:Out[]=[],info:string[]=[],recs:NameRec[]=[],tracks:string[]=[],owner=new Map<string,string>();let named=false;
  // A name is known before reading only when --format or the suffix gives the format.
  const claim=(n:string,from:string)=>{
    const f=join(dir,n),p=owner.get(n);if(p!==undefined)throw new CliError(M.sameOut(`${shown}/${n}`,p,from));
    if(ins.includes(f))throw new CliError(M.sameIn(`${shown}/${n}`));owner.set(n,from);
  };
  ins.forEach((p,i)=>{const b=basename(p),f=forced??formatOf(b);if(f)claim(outName(b,f as PrepFormat,ext),v.positionals[i]);});
  const seen=new Set(owner.keys());
  for(let i=0;i<ins.length;i++){
    const s=await readSorted(ins[i],{format:forced,maxBytes:mb}),name=outName(ins[i],s.format,ext);
    if(!seen.has(name))claim(name,v.positionals[i]);
    for(const w of s.warnings)io.err(fmt(w)+'\n');
    const parts:Uint8Array[]=[],b=new IndexBuilder(PRESET[s.format],s.contigs),w=new BgzfWriter(x=>{parts.push(x);});
    for(const h of s.header)w.line(h);
    for(let j=0;j<s.n;j++){const v0=w.line(s.line(j));b.add(s.tid[j],s.beg[j],s.end[j],v0,w.voff());}
    w.end();const data=cat(parts),csi=o.csi||b.maxEnd>TBI_MAX,x=bgzf(csi?b.csi(depthFor(b.maxEnd)):b.tbi()),xn=`${name}.${csi?'csi':'tbi'}`;
    outs.push({name,data},{name:xn,data:x});tracks.push(name);info.push(T.wrote(name,s.n,data.length,xn));
    if(!o['no-names']&&NAMED.has(s.format)){named=true;recs.push(...extract(s,name,attrs));}
  }
  if(named){const r=writeNames(recs);outs.push({name:'names.tsv.bgz',data:r.data},{name:'names.tsv.bgz.idx',data:new TextEncoder().encode(r.idx)});info.push(T.wroteNames('names.tsv.bgz',r.names,r.data.length,'names.tsv.bgz.idx'));}
  const json=JSON.stringify(named?{names:'names.tsv.bgz',tracks}:{tracks},null,2)+'\n';outs.push({name:'browser.json',data:new TextEncoder().encode(json)});
  const tmps:string[]=[],fail=(f:string,e:unknown)=>new CliError(M.cantWrite(`${shown}/${f}`,(e as NodeJS.ErrnoException)?.code??String(e)));
  try{
    if(!o.force)for(const f of outs)if(await stat(join(dir,f.name)).then(()=>true,()=>false))throw new CliError(M.exists(`${shown}/${f.name}`));
    try{await mkdir(dir,{recursive:true});}catch(e){throw fail('',e);}
    for(const f of outs){const t=`${join(dir,f.name)}.tmp-${process.pid}`;try{await writeFile(t,f.data,{flag:'wx'});tmps.push(t);}catch(e){throw fail(f.name,e);}}
    for(let i=0;i<outs.length;i++){try{await rename(tmps[i],join(dir,outs[i].name));}catch(e){throw fail(outs[i].name,e);}}
  }finally{for(const t of tmps)await rm(t,{force:true});}
  for(const l of info)io.err(l+'\n');io.err(T.next(shown)+'\n');io.out(json);return 0;
}
