import {InflateCapError,inflate} from '../genome/bgzf';
import {normContig} from '../genome/contigs';
import {parseCsi,parseTbi,vcfSpan,type TabixIndex} from '../genome/tabix';
import {BgzfReader,chunkSpan} from './bgzf-reader';
import {abortError,BrowserTrackError,fileName,FIX,noContig,sizeText} from './errors';
import {badIndex,indexBytes,magic} from './hts-index';
import {LINE_MAX,PLAIN_CAP} from './limits';
import {once} from './once';
import {count,quota,take} from './quota';
import {BlockCache,open,type Input,type OpenOptions,type Reader} from './source';
import type {Progress,QueryOptions} from './types';
import type {Anchor} from './vcf';
export interface TabixOptions extends OpenOptions{format?:'vcf'|'bed'|'gff'|'bedpe';
  /** Gets the file bytes of the whole-file load of a file without an index: the file size as the plan, then the bytes read. */
  progress?:Progress}
/** Column layout: contig, start and end column (end -1 when absent), 0-based starts, VCF spans. `pe` marks BEDPE: these are the columns of anchor 1, and anchor 2 sits at columns 4 to 6. */
interface Cols{c:number;b:number;e:number;zero:boolean;vcf:boolean;pe?:true}
interface Mem{size:number;meta:string[];names:string[];by:Map<string,{rows:Row[];mx:number[]}>;norm:Map<string,string>}
/** `n` is the data line of a BEDPE row, shared by its 2 anchors. */
interface Row{s:number;e:number;line:string;n?:number}
const dec=new TextDecoder();
const COLS:Record<string,Cols>={vcf:{c:0,b:1,e:-1,zero:false,vcf:true},bed:{c:0,b:1,e:2,zero:true,vcf:false},gff:{c:0,b:3,e:4,zero:false,vcf:false},bedpe:{c:0,b:1,e:2,zero:true,vcf:false,pe:true}};
/** `n` is the file's size in bytes when it is the size that passed the cap; without it the inflated text did. */
const plain=(data:Input,format?:string,n?:number)=>{const f=fileName(data);return new BrowserTrackError('too-large',`${f} is ${n===undefined?'above 64 MiB inflated':sizeText(n)}. Files without an index load up to 64 MiB.`,FIX.tooLarge(f,format));};
const WHOLE=/^\d+$/,strand=(s?:string)=>s==='+'||s==='-'?s:'.';
export {normContig};
/** `chr1` and `1` name one contig. */
export const sameContig=(a:string,b:string)=>normContig(a)===normContig(b);
/** The known anchors of a BEDPE line (chrom other than `.`, start other than -1), sorted by `normContig` then start, or why the line is malformed. */
export const peRow=(f:string[]):{k:Anchor[]}|{why:string}=>{
  if(f.length<6)return {why:'fewer than 6 columns'};
  const k:Anchor[]=[];
  for(let i=0;i<2;i++){
    const [c,s,e]=f.slice(i*3,i*3+3);if(c==='.'||s==='-1')continue;
    if(!WHOLE.test(s)||!WHOLE.test(e)||+s>+e)return {why:`start${i+1} must be a whole number from 0 to end${i+1}`};
    k.push({contig:c,start:+s,end:+e,strand:strand(f[8+i])});
  }
  if(k.length>1){const x=normContig(k[0].contig),y=normContig(k[1].contig);if(x>y||x===y&&k[0].start>k[1].start)k.reverse();}
  return {k};
};
const isMeta=(l:string)=>l.charCodeAt(0)===35||l.startsWith('track')||l.startsWith('browser');
const spanOf=(f:string[],k:Cols):[number,number]|undefined=>{
  if(k.vcf){return f[1]!==''&&+f[1]>=1&&f.length>=8?vcfSpan(f):undefined;}
  const s=+f[k.b]-(k.zero?0:1),e=k.e>=0?+f[k.e]:s+1;
  return Number.isFinite(s)&&Number.isFinite(e)&&f[k.b]!==''&&f.length>k.b?[s,Math.max(e,s+1)]:undefined;
};
/** `data` is given for a line number counted in the whole file; a plain file then gets the command that prints the line. */
const tooLong=(n:number,rel=false,data?:Input)=>{const f=data===undefined?'':fileName(data);return new BrowserTrackError('format',`Line ${n}${rel?' of the indexed read (counted from the start of the chunk)':''} is longer than ${LINE_MAX} characters.`,f&&f!=='<file>'&&!/\.b?gz$/i.test(f)?FIX.line(f,n):FIX.format);};
/** Reads tab-separated text with a contig and a range column: bgzip files through a .tbi or .csi, or a whole plain or gzip file held in memory (up to 64 MiB inflated). */
export class TabixFile{
  private src:Input;private fmt?:string;private big=(n?:number)=>plain(this.src,this.fmt,n);private r:Reader;private bg:BgzfReader;private ixIn?:Input;private k?:Cols;private pr?:Progress;private dr?:{n:number;line:number;text:string};private idx:(sig?:AbortSignal)=>Promise<TabixIndex>;private load:(sig?:AbortSignal)=>Promise<Mem>;
  constructor(data:Input,index?:Input,o:TabixOptions={}){this.src=data;this.fmt=o.format;this.pr=o.progress;
    this.r=open(data,o);this.bg=new BgzfReader(this.r,o.blocks??new BlockCache());this.ixIn=index;if(o.format)this.k=COLS[o.format];
    this.idx=once(async()=>{
      const b=await indexBytes(open(index!,o));let x:TabixIndex;
      if(magic(b,'BAI'))throw badIndex('a BAI indexes BAM files only');
      try{x=magic(b,'CSI')?parseCsi(b):parseTbi(b);}catch(e){throw badIndex((e as Error).message);}
      if(x.cols[1]<1)throw new BrowserTrackError('format','The index carries no tabix column header; create it with tabix -p.',FIX.format);
      return x;
    });
    this.load=once(()=>this.mem());
  }
  private async mem():Promise<Mem>{
    const n=await this.r.size();if(n>PLAIN_CAP)throw this.big(n);
    this.pr?.plan(n);const gz=await this.r.read(0,n);this.pr?.got(gz.length);let d:Uint8Array;
    try{d=await inflate(gz,PLAIN_CAP);}catch(e){throw e instanceof InflateCapError?this.big():new BrowserTrackError('format',`Not a readable gzip file: ${(e as Error).message}.`,FIX.format);}
    if(d.length>PLAIN_CAP)throw this.big();
    const ls=dec.decode(d).split('\n'),meta:string[]=[],raw:string[]=[],num:number[]=[];let lead=true;
    for(let i=0;i<ls.length;i++){
      let l=ls[i];if(l.endsWith('\r'))l=l.slice(0,-1);
      if(l.length>LINE_MAX)throw tooLong(i+1,false,this.src);
      if(l==='##FASTA')break;if(!l)continue;
      if(isMeta(l)){if(lead)meta.push(l);continue;}
      lead=false;raw.push(l);num.push(i+1);
    }
    if(!this.k)this.k=this.sniff(meta,raw);
    const k=this.k,by=new Map<string,{rows:Row[];mx:number[]}>(),norm=new Map<string,string>(),names:string[]=[];
    const put=(c:string,s:number,e:number,line:string,n?:number)=>{
      let g=by.get(c);if(!g){by.set(c,g={rows:[],mx:[]});names.push(c);const nk=normContig(c);if(!norm.has(nk))norm.set(nk,c);}
      g.rows.push({s,e,line,n});
    };
    this.dr=undefined;
    for(let j=0;j<raw.length;j++){
      const line=raw[j],f=line.split('\t');
      if(k.pe){
        const p=peRow(f);
        if('why' in p){if(this.dr)this.dr.n++;else this.dr={n:1,line:num[j],text:line.slice(0,200)};continue;}
        for(const a of p.k)put(a.contig,a.start,Math.max(a.end,a.start+1),line,j);
        continue;
      }
      const sp=spanOf(f,k);if(sp)put(f[k.c],sp[0],sp[1],line);
    }
    for(const g of by.values()){g.rows.sort((a,b)=>a.s-b.s);let m=-1;for(const r of g.rows)g.mx.push(m=Math.max(m,r.e));}
    return {size:n,meta,names,by,norm};
  }
  private sniff(meta:string[],raw:string[]):Cols{
    if(meta.some(l=>l.startsWith('##fileformat=VCF')||l.startsWith('#CHROM')))return COLS.vcf;
    if(meta.some(l=>l.startsWith('##gff-version')))return COLS.gff;
    const f=(raw[0]||'').split('\t'),n=(i:number)=>f[i]!==undefined&&f[i]!==''&&Number.isInteger(+f[i]);
    if(n(1)&&n(2))return COLS.bed;if(n(3)&&n(4))return COLS.gff;
    if(!raw.length)return COLS.bed;
    throw new BrowserTrackError('format','Cannot tell whether the file is VCF, BED or GFF.',FIX.format);
  }
  /** Contig names from the index, or in file order from an unindexed file. Neither holds contig lengths, so TabixFile has no `contigs()`. */
  async names(sig?:AbortSignal):Promise<string[]>{return this.ixIn!==undefined?(await this.idx(sig)).contigs:(await this.load(sig)).names;}
  /** BEDPE in memory only: the data lines skipped as malformed, once the file is loaded. `text` is the first one, cut to 200 characters. */
  dropped():{n:number;line:number;text:string}|undefined{return this.dr;}
  /** The leading header lines (VCF ## and #CHROM lines, GFF ## directives, BED track lines). */
  async meta(signal?:AbortSignal):Promise<string[]>{
    if(this.ixIn===undefined)return (await this.load(signal)).meta;
    const mc=(await this.idx(signal)).meta,bd=quota(),out:string[]=[],sd=new TextDecoder();let buf='',off=0;
    for(;;){
      const x=await this.bg.blk(off,{signal});if(!x)break;
      take(bd,x.d.length);
      buf+=sd.decode(x.d,{stream:true});off+=x.sz;
      const ls=buf.split('\n');buf=ls.pop()!;
      for(let l of ls){if(l.endsWith('\r'))l=l.slice(0,-1);if(l.charCodeAt(0)!==mc)return out;out.push(l);}
      if(buf.length>LINE_MAX)throw tooLong(out.length+1,true);
    }
    if(buf&&buf.charCodeAt(0)===mc)out.push(buf.replace(/\r$/,''));
    return out;
  }
  /** Lines overlapping the 0-based half-open range; `chr1` and `1` name one contig. A contig the file lacks throws code `contig`. A caller's budget truncates; without one, passing the query cap throws too-large. */
  async lines(contig:string,start:number,end:number,o:QueryOptions={}):Promise<string[]>{
    if(o.signal?.aborted)throw abortError();
    start=Math.max(0,Math.floor(start));end=Math.ceil(end);
    return this.ixIn!==undefined?this.fromIndex(contig,start,end,o):this.fromMemory(contig,start,end,o);
  }
  private async fromIndex(contig:string,start:number,end:number,o:QueryOptions):Promise<string[]>{
    const ix=await this.idx(o.signal),k=this.k??{c:ix.cols[0]-1,b:ix.cols[1]-1,e:ix.cols[2]-1,zero:ix.zero,vcf:ix.format==='vcf'};
    const exact=ix.contigs.includes(contig),want=normContig(contig);
    if(!exact&&!ix.contigs.some(c=>normContig(c)===want))throw noContig(contig,this.src,ix.contigs);
    const out:string[]=[],bd=quota(o.budget);
    const cs=ix.chunks(contig,start,end);o.progress?.plan(chunkSpan(cs));
    scan:for(const c of cs){
      const b=await this.bg.read(c.start,c.end,{signal:o.signal,budget:bd,progress:o.progress});
      const ls=dec.decode(b).split('\n');if(bd.truncated)ls.pop();
      for(let i=0;i<ls.length;i++){
        let l=ls[i];if(l.endsWith('\r'))l=l.slice(0,-1);
        if(l.length>LINE_MAX)throw tooLong(i+1,true);
        if(!l||l.charCodeAt(0)===ix.meta)continue;
        const f=l.split('\t');if(exact?f[k.c]!==contig:normContig(f[k.c])!==want)continue;
        const sp=spanOf(f,k);if(!sp||sp[0]>=end||sp[1]<=start)continue;
        if(!count(bd))break scan;out.push(l);
      }
      if(bd.truncated)break;
    }
    return out;
  }
  private async fromMemory(contig:string,start:number,end:number,o:QueryOptions):Promise<string[]>{
    const m=await this.load(o.signal);
    // The file is in memory: the plan is its size, and all of it counts as read.
    o.progress?.plan(m.size);o.progress?.got(m.size);
    const g=m.by.get(contig)??m.by.get(m.norm.get(normContig(contig))??'');
    if(!g){if(!m.names.length)return [];throw noContig(contig,this.src,m.names);}
    let lo=0,hi=g.rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(g.mx[mid]>start)hi=mid;else lo=mid+1;}
    const out:string[]=[],bd=quota(o.budget),seen=new Set<number>();
    for(let i=lo;i<g.rows.length&&g.rows[i].s<end;i++){
      const r=g.rows[i];if(r.e<=start)continue;
      if(r.n!==undefined){if(seen.has(r.n))continue;seen.add(r.n);}
      if(!count(bd))break;
      out.push(r.line);
    }
    return out;
  }
}
