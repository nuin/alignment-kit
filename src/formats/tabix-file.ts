import {InflateCapError,inflate} from '../genome/bgzf';
import {normContig} from '../genome/contigs';
import {readIndex,type TabixIndex} from '../genome/tabix';
import {BgzfReader} from './bgzf-reader';
import {abortError,BrowserTrackError,FIX} from './errors';
import {budget,LINE_MAX,PLAIN_CAP,QUERY_BYTES,QUERY_RECORDS,take} from './limits';
import {BlockCache,open,type Input,type OpenOptions} from './source';
import type {QueryOptions} from './types';
export interface TabixOptions extends OpenOptions{format?:'vcf'|'bed'|'gff'}
/** Column layout: contig, start and end column (end -1 when absent), 0-based starts, VCF spans. */
interface Cols{c:number;b:number;e:number;zero:boolean;vcf:boolean}
interface Mem{meta:string[];names:string[];by:Map<string,{rows:Row[];mx:number[]}>;norm:Map<string,string>}
interface Row{s:number;e:number;line:string}
const dec=new TextDecoder();
const COLS:Record<string,Cols>={vcf:{c:0,b:1,e:-1,zero:false,vcf:true},bed:{c:0,b:1,e:2,zero:true,vcf:false},gff:{c:0,b:3,e:4,zero:false,vcf:false}};
const big=(what:string)=>new BrowserTrackError('too-large',`${what} is above its size cap.`,FIX.tooLarge);
const plain=()=>new BrowserTrackError('too-large',`The file is above the ${PLAIN_CAP} byte cap for files without an index.`,'Compress the file with bgzip and index it with tabix -p vcf (or gff, bed), then pass the .tbi or .csi file as the index.');
const isMeta=(l:string)=>l.charCodeAt(0)===35||l.startsWith('track')||l.startsWith('browser');
/** Half-open 0-based span of a VCF line: END wins, then |SVLEN| for symbolic DEL, DUP, INV and CNV, else the REF length. */
export function vcfSpan(f:string[]):[number,number]{
  const s=+f[1]-1,info=f[7]||'';let e=s+(f[3]?.length||1);
  const m=/(?:^|;)END=(\d+)/.exec(info);
  if(m){if(+m[1]>s)e=+m[1];}
  else{const a=(f[4]||'').split(',')[0];
    if(a[0]==='<'){const t=/(?:^|;)SVTYPE=([A-Z]+)/.exec(info)?.[1]??/^<([A-Z]+)/.exec(a)?.[1],l=/(?:^|;)SVLEN=(-?\d+)/.exec(info);if(l&&t&&/^(DEL|DUP|INV|CNV)$/.test(t)&&Math.abs(+l[1])>0)e=s+1+Math.abs(+l[1]);}}
  return [s,Math.max(e,s+1)];
}
const spanOf=(f:string[],k:Cols):[number,number]|undefined=>{
  if(k.vcf){return f[1]!==''&&+f[1]>=1&&f.length>=8?vcfSpan(f):undefined;}
  const s=+f[k.b]-(k.zero?0:1),e=k.e>=0?+f[k.e]:s+1;
  return Number.isFinite(s)&&Number.isFinite(e)&&f[k.b]!==''&&f.length>k.b?[s,Math.max(e,s+1)]:undefined;
};
const tooLong=(n:number,rel=false)=>new BrowserTrackError('format',`Line ${n}${rel?' of the indexed read (counted from the start of the chunk)':''} is longer than ${LINE_MAX} characters.`,FIX.format);
const noContig=(names:string[])=>new BrowserTrackError('contig','The file has no such contig.',FIX.contig(names));
/** Reads tab-separated text with a contig and a range column: bgzip files through a .tbi or .csi, or a whole plain or gzip file held in memory (up to 64 MiB inflated). */
export class TabixFile{
  private r;private bg;private ixIn?:Input;private o:TabixOptions;private ix?:Promise<TabixIndex>;private mm?:Promise<Mem>;private k?:Cols;
  constructor(data:Input,index?:Input,o:TabixOptions={}){this.o=o;this.r=open(data,o);this.bg=new BgzfReader(this.r,o.blocks??new BlockCache());this.ixIn=index;if(o.format)this.k=COLS[o.format];}
  private idx(sig?:AbortSignal):Promise<TabixIndex>{
    const p=this.ix??=(async()=>{
      const r=open(this.ixIn!,this.o),n=await r.size(sig);if(n>QUERY_BYTES)throw big('The index');
      const raw=await r.read(0,n,sig);let x:TabixIndex;
      try{x=await readIndex(raw,QUERY_BYTES);}catch(e){throw e instanceof InflateCapError?big('The inflated index'):new BrowserTrackError('format',`Not a valid tabix or CSI index: ${(e as Error).message}.`,FIX.format);}
      if(x.cols[1]<1)throw new BrowserTrackError('format','The index carries no tabix column header; create it with tabix -p.',FIX.format);
      return x;
    })();
    p.catch(()=>{if(this.ix===p)this.ix=undefined;});return p;
  }
  private load(sig?:AbortSignal):Promise<Mem>{
    const p=this.mm??=(async()=>{
      const n=await this.r.size(sig);if(n>PLAIN_CAP)throw plain();
      let d:Uint8Array;
      try{d=await inflate(await this.r.read(0,n,sig),PLAIN_CAP);}catch(e){throw e instanceof InflateCapError?plain():new BrowserTrackError('format',`Not a readable gzip file: ${(e as Error).message}.`,FIX.format);}
      if(d.length>PLAIN_CAP)throw plain();
      const ls=dec.decode(d).split('\n'),meta:string[]=[],raw:string[]=[];let lead=true;
      for(let i=0;i<ls.length;i++){
        let l=ls[i];if(l.endsWith('\r'))l=l.slice(0,-1);
        if(l.length>LINE_MAX)throw tooLong(i+1);
        if(l==='##FASTA')break;if(!l)continue;
        if(isMeta(l)){if(lead)meta.push(l);continue;}
        lead=false;raw.push(l);
      }
      if(!this.k)this.k=this.sniff(meta,raw);
      const k=this.k,by=new Map<string,{rows:Row[];mx:number[]}>(),norm=new Map<string,string>(),names:string[]=[];
      for(const line of raw){
        const f=line.split('\t'),sp=spanOf(f,k);if(!sp)continue;
        let g=by.get(f[k.c]);if(!g){by.set(f[k.c],g={rows:[],mx:[]});names.push(f[k.c]);const nk=normContig(f[k.c]);if(!norm.has(nk))norm.set(nk,f[k.c]);}
        g.rows.push({s:sp[0],e:sp[1],line});
      }
      for(const g of by.values()){g.rows.sort((a,b)=>a.s-b.s);let m=-1;for(const r of g.rows)g.mx.push(m=Math.max(m,r.e));}
      return {meta,names,by,norm};
    })();
    p.catch(()=>{if(this.mm===p)this.mm=undefined;});return p;
  }
  private sniff(meta:string[],raw:string[]):Cols{
    if(meta.some(l=>l.startsWith('##fileformat=VCF')||l.startsWith('#CHROM')))return COLS.vcf;
    if(meta.some(l=>l.startsWith('##gff-version')))return COLS.gff;
    const f=(raw[0]||'').split('\t'),n=(i:number)=>f[i]!==undefined&&f[i]!==''&&Number.isInteger(+f[i]);
    if(n(1)&&n(2))return COLS.bed;if(n(3)&&n(4))return COLS.gff;
    if(!raw.length)return COLS.bed;
    throw new BrowserTrackError('format','Cannot tell whether the file is VCF, BED or GFF.',FIX.format);
  }
  async contigs():Promise<string[]>{return this.ixIn!==undefined?(await this.idx()).contigs:(await this.load()).names;}
  /** The leading header lines (VCF ## and #CHROM lines, GFF ## directives, BED track lines). */
  async meta(signal?:AbortSignal):Promise<string[]>{
    if(this.ixIn===undefined)return (await this.load(signal)).meta;
    const mc=(await this.idx(signal)).meta,bd=budget(),out:string[]=[],sd=new TextDecoder();let buf='',off=0;
    for(;;){
      const x=await this.bg.blk(off,{signal});if(!x)break;
      if(take(bd,x.d.length)<x.d.length)throw big('The header');
      buf+=sd.decode(x.d,{stream:true});off+=x.sz;
      const ls=buf.split('\n');buf=ls.pop()!;
      for(let l of ls){if(l.endsWith('\r'))l=l.slice(0,-1);if(l.charCodeAt(0)!==mc)return out;out.push(l);}
      if(buf.length>LINE_MAX)throw tooLong(out.length+1,true);
    }
    if(buf&&buf.charCodeAt(0)===mc)out.push(buf.replace(/\r$/,''));
    return out;
  }
  /** Lines overlapping the 0-based half-open range; `chr1` and `1` name one contig. A contig the file lacks throws code `contig`. */
  async lines(contig:string,start:number,end:number,o:QueryOptions={}):Promise<string[]>{
    if(o.signal?.aborted)throw abortError();
    start=Math.max(0,Math.floor(start));end=Math.ceil(end);
    return this.ixIn!==undefined?this.fromIndex(contig,start,end,o):this.fromMemory(contig,start,end,o);
  }
  private async fromIndex(contig:string,start:number,end:number,o:QueryOptions):Promise<string[]>{
    const ix=await this.idx(o.signal),k=this.k??{c:ix.cols[0]-1,b:ix.cols[1]-1,e:ix.cols[2]-1,zero:ix.zero,vcf:ix.format==='vcf'};
    const exact=ix.contigs.includes(contig),want=normContig(contig);
    if(!exact&&!ix.contigs.some(c=>normContig(c)===want))throw noContig(ix.contigs);
    const out:string[]=[],bd=o.budget??budget();
    scan:for(const c of ix.chunks(contig,start,end)){
      const b=await this.bg.read(c.start,c.end,{signal:o.signal,budget:bd});
      if(bd.truncated&&!o.budget)throw big('The query');
      const ls=dec.decode(b).split('\n');if(bd.truncated)ls.pop();
      for(let i=0;i<ls.length;i++){
        let l=ls[i];if(l.endsWith('\r'))l=l.slice(0,-1);
        if(l.length>LINE_MAX)throw tooLong(i+1,true);
        if(!l||l.charCodeAt(0)===ix.meta)continue;
        const f=l.split('\t');if(exact?f[k.c]!==contig:normContig(f[k.c])!==want)continue;
        const sp=spanOf(f,k);if(!sp||sp[0]>=end||sp[1]<=start)continue;
        if(bd.records<1){if(!o.budget)throw big('The query');bd.truncated=true;break scan;}bd.records--;out.push(l);
      }
      if(bd.truncated)break;
    }
    return out;
  }
  private async fromMemory(contig:string,start:number,end:number,o:QueryOptions):Promise<string[]>{
    const m=await this.load(o.signal),g=m.by.get(contig)??m.by.get(m.norm.get(normContig(contig))??'');
    if(!g){if(!m.names.length)return [];throw noContig(m.names);}
    let lo=0,hi=g.rows.length;while(lo<hi){const mid=(lo+hi)>>1;if(g.mx[mid]>start)hi=mid;else lo=mid+1;}
    const out:string[]=[],bd=o.budget;
    for(let i=lo;i<g.rows.length&&g.rows[i].s<end;i++){
      const r=g.rows[i];if(r.e<=start)continue;
      if(bd){if(bd.records<1){bd.truncated=true;break;}bd.records--;}else if(out.length>=QUERY_RECORDS)throw big('The query');
      out.push(r.line);
    }
    return out;
  }
}
