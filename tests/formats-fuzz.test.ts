// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {LIGHT} from '../src/browser/colors';
import {parseCytobands,type Cyto} from '../src/browser/cytobands';
import {drawRuler} from '../src/browser/draw/ruler';
import type {Painter} from '../src/browser/painter';
import {NameIndex} from '../src/browser/names-index';
import {writeNames} from '../src/browser-cli/names-write';
import {BamFile,BigBed,BigWig,BrowserTrackError,GffReader,IndexedFasta,TabixFile,TwoBit,VcfReader} from '../src/formats';
const fx='tests/fixtures/browser/',raw=(f:string)=>new Uint8Array(readFileSync(fx+f)),te=new TextEncoder();
const rng=(s:number)=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
/** 64 KiB fields: a quadratic scan of one takes seconds, a linear one well under a millisecond. */
const LONG='a'.repeat(65536);
const gtfLong=()=>te.encode(`c\ts\texon\t1\t10\t.\t+\t.\t${LONG}\nc\ts\texon\t5\t20\t.\t+\t.\tgene_id "g"; transcript_id "${LONG}\nc\ts\tCDS\t5\t9\t.\t+\t0\tgene_id "g"; transcript_id "t"; tag ${LONG};\n`);
const vcfLong=()=>te.encode(`##fileformat=VCFv4.2\n##INFO=<${LONG}>\n##contig=<ID=c,Description="${LONG}>\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nc\t5\t.\tN\t${'['.repeat(65536)}\t.\t.\t.\nc\t6\t.\tN\tN[${LONG}:${'7'.repeat(65536)}\t.\t.\t.\n`);
/** A name index of 6,000 names in several blocks, as `prep` writes it. */
const names=()=>{const r=writeNames(Array.from({length:6000},(_,i)=>({name:`${i%3?'GENE':'Abc'}${(i*2654435761>>>0).toString(36)}`,contig:`chr${i%22+1}`,start:i*10+1,end:i*10+900,type:'gene',file:'genes.gff3.gz'})));return [r.data,te.encode(r.idx)];};
/** Each case names its inputs (the fixture files, or generated text) and the read that parses them; one input is mutated per run. */
const cases:{name:string;files:string[];data?:()=>Uint8Array[];run:(a:Uint8Array[])=>Promise<unknown>}[]=[
  {name:'reads.bam+bai',files:['reads.bam','reads.bam.bai'],run:async([d,i])=>{const b=new BamFile(d,i);await b.contigs();return b.read('chr1',0,40000);}},
  {name:'reads.bam+csi',files:['reads.bam','reads.bam.csi'],run:async([d,i])=>new BamFile(d,i).read('chr1',4000,7000)},
  {name:'signal.bw',files:['signal.bw'],run:async([d])=>{const w=new BigWig(d);await w.contigs();await w.values('chr1',0,40000,0.5);return w.values('chr1',0,40000,400);}},
  {name:'extra.bb',files:['extra.bb'],run:async([d])=>{const b=new BigBed(d);await b.contigs();return b.features('chr1',0,20000);}},
  {name:'ref.2bit',files:['ref.2bit'],run:async([d])=>{const t=new TwoBit(d);await t.contigs();return t.seq('chr2',0,12000);}},
  {name:'ref.long.2bit',files:['ref.long.2bit'],run:async([d])=>new TwoBit(d).seq('chr1',0,2000)},
  {name:'ref.fa.gz+fai+gzi',files:['ref.fa.gz','ref.fa.gz.fai','ref.fa.gz.gzi'],run:async([d,f,g])=>new IndexedFasta(d,f,g).seq('chr2',100,400)},
  {name:'ref.fa+fai',files:['ref.fa','ref.fa.fai'],run:async([d,f])=>new IndexedFasta(d,f).seq('chr1',0,5000)},
  {name:'variants.vcf.gz+tbi',files:['variants.vcf.gz','variants.vcf.gz.tbi'],run:async([d,i])=>{const v=new VcfReader(d,i);await v.contigs();return v.records('1',0,6000);}},
  {name:'variants.vcf.gz+csi',files:['variants.vcf.gz','variants.vcf.gz.csi'],run:async([d,i])=>new VcfReader(d,i).records('1',0,6000)},
  {name:'genes.gff3.gz+tbi',files:['genes.gff3.gz','genes.gff3.gz.tbi'],run:async([d,i])=>new GffReader(d,i).features('chr1',0,5000)},
  {name:'blocks.bed.gz+tbi',files:['blocks.bed.gz','blocks.bed.gz.tbi'],run:async([d,i])=>{const t=new TabixFile(d,i);await t.names();return t.lines('chr1',0,8000);}},
  {name:'plain gzip bedgraph',files:['signal.bedgraph.gz'],run:async([d])=>new TabixFile(d).lines('chr1',0,2000)},
  {name:'long GTF attributes',files:['generated'],data:()=>[gtfLong()],run:async([d])=>new GffReader(d,undefined,{format:'gtf'}).features('c',0,100)},
  {name:'long VCF header and BND fields',files:['generated'],data:()=>[vcfLong()],run:async([d])=>{const v=new VcfReader(d);await v.header();return v.records('c',0,100);}},
  {name:'names.tsv.bgz+idx',files:['names.tsv.bgz','names.tsv.bgz.idx'],data:names,run:async([d,i])=>new NameIndex(d,i).search('gene',10)},
  {name:'cytoBand.txt',files:['cytoBand.txt'],run:async([d])=>{const b=parseCytobands(new TextDecoder().decode(d),'cytoBand.txt',n=>n).bands;for(const cy of [...b.values(),undefined])ideogram(cy);return b;}}
];
/** The overview row at W 1,000 over a contig of 40,000 bp, through a recording painter: `bands` or `bar` by what drew. Throws for a number that is not finite and for a negative width. */
const drawn={bands:0,bar:0};
function ideogram(cy:Cyto|undefined):void{
  const n:number[]=[],w:number[]=[];let bar=false;
  const p:Painter={rect:(x,y,rw,h,fill)=>{n.push(x,y,rw,h);w.push(rw);if(fill===LIGHT.lineStrong&&h===5)bar=true;},line:(a,b,c,d)=>{n.push(a,b,c,d);},path:pts=>{n.push(...pts);},text:(_s,x,y)=>{n.push(x,y);},clip:(_x,_y,_w,_h,fn)=>fn(),measure:s=>s.length*5,pixels(){},curve:()=>{},curves:()=>{}};
  drawRuler(p,{contig:'c',start:1000,end:5000,width:1000},44,LIGHT,{contigLength:40000,cyto:cy});
  if(!n.length||n.some(x=>!Number.isFinite(x))||w.some(x=>x<0))throw new Error(`ideogram drew ${n.length} numbers, some not finite or a negative width`);
  if(bar===!!cy)throw new Error('the plain bar draws without bands only');
  drawn[cy?'bands':'bar']++;
}
/** Half of the positions fall in the first 256 bytes, where headers and counts sit. */
const at=(r:()=>number,n:number)=>Math.floor(r()*(r()<0.5?Math.min(n,256):n));
const mutate=(b:Uint8Array,r:()=>number,kind:number):Uint8Array=>{
  if(kind===0){const o=b.slice(),n=1+Math.floor(r()*4);for(let i=0;i<n;i++)o[at(r,o.length)]^=1<<Math.floor(r()*8);return o;}
  if(kind===1)return b.slice(0,Math.floor(r()*b.length));
  const o=b.slice();o.set([255,255,255,255],Math.min(at(r,o.length),Math.max(0,o.length-4)));return o;
};
/** The run's outcome and its wall time. Synchronous parsing blocks a timer, so the wall time catches slow parsing; the 5 s timer reports a promise that never settles as 'hang' with its label. */
const timed=async(f:()=>Promise<unknown>)=>{const t=performance.now();let h:ReturnType<typeof setTimeout>|undefined;const out=await Promise.race([f().then(()=>'ok',e=>e),new Promise(r=>{h=setTimeout(()=>r('hang'),5000);})]);clearTimeout(h);return {out,ms:performance.now()-t};};
describe('fuzz',()=>{
  for(const c of cases)it(`fuzz: every mutated input settles within 1 s and fails only with BrowserTrackError: ${c.name}`,async()=>{
    const base=c.data?c.data():c.files.map(raw);let ok=0,fail=0,max=0;
    for(let i=0;i<200;i++){
      const r=rng(i*7919+c.name.length),which=Math.floor(r()*base.length),inputs=base.map((b,j)=>j===which?mutate(b,r,i%3):b),{out,ms}=await timed(()=>c.run(inputs));
      max=Math.max(max,ms);expect(ms,`${c.name} mutation ${i} (file ${c.files[which]}, kind ${i%3}) took ${ms.toFixed(0)} ms`).toBeLessThan(1000);
      expect(out,`${c.name} mutation ${i} (file ${c.files[which]}, kind ${i%3}) never settled`).not.toBe('hang');
      if(out==='ok')ok++;else{fail++;expect(out,`${c.name} mutation ${i} (file ${c.files[which]}, kind ${i%3}): ${(out as Error)?.stack}`).toBeInstanceOf(BrowserTrackError);}
    }
    expect(ok+fail).toBe(200);
    // Every cytoband mutation ends in a drawn ideogram for each contig with bands, and the plain bar for one without.
    if(c.name==='cytoBand.txt'){expect(drawn.bar).toBe(200);expect(drawn.bands).toBeGreaterThan(200);}
    if(process.env.FUZZ_STATS)process.stderr.write(`${c.name} ok ${ok} fail ${fail} slowest ${max.toFixed(1)} ms\n`);
  },120000);
});
