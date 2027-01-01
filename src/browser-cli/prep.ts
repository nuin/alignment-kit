import {readFile,stat} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {PLAIN_CAP,REFS} from '../formats/limits';
import {outputs} from './outputs';
import {vcfLength} from './input';
import type {Io} from './main';
import {BgzfWriter,bgzf} from './bgzf-write';
import {IndexBuilder,depthFor,type Preset} from './index-write';
import {detect,fmtOf,outName,readSorted,type PrepFormat} from './input';
import {CliError,HELP_OPT,M,T,fmt,helpText} from './msg';
import {extract,writeNames,type NameRec} from './names-write';
/** Options of `genome-browser prep`; the docs tests read them. */
export const OPTS={
  out:{type:'string',short:'o'},force:{type:'boolean'},csi:{type:'boolean'},bgz:{type:'boolean'},format:{type:'string'},
  'chrom-sizes':{type:'string'},'no-names':{type:'boolean'},'name-attrs':{type:'string'},'max-bytes':{type:'string'}
} as const;
const DESC:Record<string,[string,string]>={
  out:['folder','output folder for the files and browser.json (required)'],force:['','replace files that exist'],csi:['','write CSI indexes in place of TBI'],bgz:['','name the output .bgz in place of .gz'],
  'chrom-sizes':['file','copy a local contig length table into the output and set assembly.chromSizes'],format:['format','gff3, gtf, bed, bedgraph or vcf; skips detection by name and first line'],'no-names':['','skip the gene-name index'],'name-attrs':['list','attributes that name a gene, separated by commas'],'max-bytes':['bytes','stop above this many bytes of text per file (default 2147483648)']
};
const HELP=()=>helpText('prep','Sort, compress and index GFF3, GTF, BED, bedGraph and VCF files, write a gene-name index and browser.json.',OPTS,DESC,['genome-browser prep -o out genes.gff3 variants.vcf','genome-browser prep --force --no-names --format bed -o out regions.txt']).replace('[options]','[options] <file>...');
const PRESET:Record<PrepFormat,Preset>={gff3:'gff',gtf:'gff',bed:'bed',bedgraph:'bed',vcf:'vcf'},NAMED=new Set(['gff3','gtf','bed']),TBI_MAX=536870911;
const cat=(p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let q=0;for(const x of p){o.set(x,q);q+=x.length;}return o;};
async function sizes(path:string,shown:string){
  const bad=()=>new CliError(M.sizes(shown));
  try{
    const s=await stat(path);
    if(!s.isFile()||s.size>PLAIN_CAP)throw bad();
    const bytes=await readFile(path),seen=new Set<string>();
    for(const line of bytes.toString('utf8').split('\n')){
      if(!line.trim()||line.startsWith('#'))continue;
      const [name,n]=line.trim().split(/\s+/,2);
      if(!/^\d+$/.test(n)||!Number.isSafeInteger(+n)||+n<=0||seen.has(name)||seen.size>=REFS)throw bad();
      seen.add(name);
    }
    if(!seen.size)throw bad();
    return bytes;
  }catch(e){if(e instanceof CliError)throw e;throw new CliError(M.noRead(shown,(e as NodeJS.ErrnoException).code??'error'));}
}
/** `genome-browser prep`: sort, bgzip and index each input, write one name index, then browser.json. Each output goes to a temp file as soon as it is built; the renames come last, browser.json the last of them. */
export async function prep(argv:string[],io:Io):Promise<number>{
  let v;try{v=parseArgs({args:argv,options:{...OPTS,...HELP_OPT},allowPositionals:true});}catch(e){throw new CliError(M.option('prep',e as Error));}
  if(v.values.help){io.out(HELP());return 0;}
  const o=v.values,od=o.out;if(!od)throw new CliError(M.needOut());if(!v.positionals.length)throw new CliError(M.needInput());
  const mb=o['max-bytes']===undefined?2147483648:/^\d+$/.test(o['max-bytes'])?+o['max-bytes']:0;if(!(mb>0))throw new CliError(M.maxBytes(o['max-bytes']!));
  const dir=resolve(io.cwd,od),shown=od.replace(/(.)\/+$/,'$1'),ext=o.bgz?'bgz':'gz',forced=o.format as PrepFormat|undefined,attrs=o['name-attrs']?.split(',').map(s=>s.trim()).filter(Boolean);
  const ins=v.positionals.map(p=>resolve(io.cwd,p)),info:string[]=[],recs:NameRec[]=[],tracks:(string|{url:string;format:string})[]=[],owner=new Map<string,string>();let named=false;
  // A name is known before reading only when --format or the suffix gives the format.
  const claim=(n:string,from:string)=>{
    if(/[\u0000-\u001f\u007f]/.test(n))throw new CliError(M.badName(from));
    const f=join(dir,n),p=owner.get(n);if(p!==undefined)throw new CliError(M.sameOut(`${shown}/${n}`,p,from));
    if(ins.includes(f))throw new CliError(M.sameIn(`${shown}/${n}`));owner.set(n,from);
  };
  ins.forEach((p,i)=>{const b=basename(p),f=forced??fmtOf(b);if(f)claim(outName(b,detect(v.positionals[i],'',forced,od),ext),v.positionals[i]);});
  const seen=new Set(owner.keys()),table=o['chrom-sizes'],path=table===undefined?undefined:resolve(io.cwd,table);
  const {put,install,close}=outputs(dir,shown,!!o.force,path?[...ins,path]:ins);
  let lengths=false;
  try{
    if(path)await put('chrom.sizes',await sizes(path,table!));
    for(let i=0;i<ins.length;i++){
      const s=await readSorted(ins[i],{format:forced,maxBytes:mb,shown:v.positionals[i],out:od}),name=outName(ins[i],s.format,ext);
      if(!seen.has(name))claim(name,v.positionals[i]);
      if(s.format==='vcf')lengths ||= s.header.some(h=>vcfLength(Buffer.from(h).toString('latin1')));
      for(const w of s.warnings)io.err(fmt(w)+'\n');
      let parts:Uint8Array[]=[];const b=new IndexBuilder(PRESET[s.format],s.contigs),w=new BgzfWriter(x=>{parts.push(x);});
      for(const h of s.header)w.line(h);
      for(let j=0;j<s.n;j++){const v0=w.line(s.line(j));b.add(s.tid[j],s.beg[j],s.end[j],v0,w.voff());}
      w.end();const data=cat(parts),csi=o.csi||b.maxEnd>TBI_MAX,x=bgzf(csi?b.csi(depthFor(b.maxEnd)):b.tbi()),xn=`${name}.${csi?'csi':'tbi'}`;parts=[];
      await put(`${name}.${csi?'tbi':'csi'}`);
      const url=name.replace(/[#?%]/g,c=>encodeURIComponent(c));
      await put(name,data);await put(xn,x);tracks.push(fmtOf(name)===s.format?url:{url,format:s.format});info.push(T.wrote(name,s.n,data.length,xn));
      if(!o['no-names']&&NAMED.has(s.format)){named=true;for(const x of extract(s,url,attrs))recs.push(x);}
    }
    if(named&&!recs.length)info.push(T.noNames());
    else if(named){const r=writeNames(recs);await put('names.tsv.bgz',r.data);await put('names.tsv.bgz.idx',new TextEncoder().encode(r.idx));info.push(T.wroteNames('names.tsv.bgz',r.names,r.data.length,'names.tsv.bgz.idx'));}
    const json=JSON.stringify({assembly:path?{chromSizes:'chrom.sizes'}:undefined,names:named&&recs.length?'names.tsv.bgz':undefined,tracks},null,2)+'\n';
    await put('browser.json',new TextEncoder().encode(json));
    await install();
    if(!lengths&&!path)info.push(fmt(M.lengths()));
    for(const l of info)io.err(l+'\n');io.err(T.next(shown)+'\n');io.out(json);return 0;
  }finally{await close();}
}
