// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {BamFile,BigBed,BigWig,BrowserTrackError,GffReader,IndexedFasta,TabixFile,TwoBit,VcfReader} from '../src/formats';
const fx='tests/fixtures/browser/',raw=(f:string)=>new Uint8Array(readFileSync(fx+f));
const rng=(s:number)=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
/** Each case names the fixture bytes to mutate (index 0 = data, 1 = index) and the read that parses them. */
const cases:{name:string;files:string[];run:(a:Uint8Array[])=>Promise<unknown>}[]=[
  {name:'reads.bam+bai',files:['reads.bam','reads.bam.bai'],run:async([d,i])=>{const b=new BamFile(d,i);await b.header();return b.read('chr1',0,40000);}},
  {name:'reads.bam+csi',files:['reads.bam','reads.bam.csi'],run:async([d,i])=>new BamFile(d,i).read('chr1',4000,7000)},
  {name:'signal.bw',files:['signal.bw'],run:async([d])=>{const w=new BigWig(d);await w.contigs();await w.values('chr1',0,40000,0.5);return w.values('chr1',0,40000,400);}},
  {name:'extra.bb',files:['extra.bb'],run:async([d])=>{const b=new BigBed(d);await b.contigs();return b.features('chr1',0,20000);}},
  {name:'ref.2bit',files:['ref.2bit'],run:async([d])=>{const t=new TwoBit(d);await t.contigs();return t.seq('chr2',0,12000);}},
  {name:'ref.long.2bit',files:['ref.long.2bit'],run:async([d])=>new TwoBit(d).seq('chr1',0,2000)},
  {name:'ref.fa.gz+fai+gzi',files:['ref.fa.gz','ref.fa.gz.fai','ref.fa.gz.gzi'],run:async([d,f,g])=>new IndexedFasta(d,f,g).seq('chr2',100,400)},
  {name:'ref.fa+fai',files:['ref.fa','ref.fa.fai'],run:async([d,f])=>new IndexedFasta(d,f).seq('chr1',0,5000)},
  {name:'variants.vcf.gz+tbi',files:['variants.vcf.gz','variants.vcf.gz.tbi'],run:async([d,i])=>{const v=new VcfReader(d,i);await v.header();return v.records('1',0,6000);}},
  {name:'variants.vcf.gz+csi',files:['variants.vcf.gz','variants.vcf.gz.csi'],run:async([d,i])=>new VcfReader(d,i).records('1',0,6000)},
  {name:'genes.gff3.gz+tbi',files:['genes.gff3.gz','genes.gff3.gz.tbi'],run:async([d,i])=>new GffReader(d,i).features('chr1',0,5000)},
  {name:'blocks.bed.gz+tbi',files:['blocks.bed.gz','blocks.bed.gz.tbi'],run:async([d,i])=>{const t=new TabixFile(d,i);await t.contigs();return t.lines('chr1',0,8000);}},
  {name:'plain gzip bedgraph',files:['signal.bedgraph.gz'],run:async([d])=>new TabixFile(d).lines('chr1',0,2000)}
];
/** Half of the positions fall in the first 256 bytes, where headers and counts sit. */
const at=(r:()=>number,n:number)=>Math.floor(r()*(r()<0.5?Math.min(n,256):n));
const mutate=(b:Uint8Array,r:()=>number,kind:number):Uint8Array=>{
  if(kind===0){const o=b.slice(),n=1+Math.floor(r()*4);for(let i=0;i<n;i++)o[at(r,o.length)]^=1<<Math.floor(r()*8);return o;}
  if(kind===1)return b.slice(0,Math.floor(r()*b.length));
  const o=b.slice();o.set([255,255,255,255],Math.min(at(r,o.length),Math.max(0,o.length-4)));return o;
};
const settle=<T>(p:Promise<T>)=>Promise.race([p.then(()=>'ok',e=>e),new Promise<string>(ok=>setTimeout(()=>ok('hang'),1000))]);
describe('fuzz',()=>{
  for(const c of cases)it(`fuzz: every mutated fixture settles in 1 s and fails only with BrowserTrackError: ${c.name}`,async()=>{
    const base=c.files.map(raw);let ok=0,fail=0;
    for(let i=0;i<200;i++){
      const r=rng(i*7919+c.name.length),which=Math.floor(r()*base.length),inputs=base.map((b,j)=>j===which?mutate(b,r,i%3):b),out=await settle(c.run(inputs));
      expect(out,`${c.name} mutation ${i} (file ${c.files[which]}, kind ${i%3})`).not.toBe('hang');
      if(out==='ok')ok++;else{fail++;expect(out,`${c.name} mutation ${i} (file ${c.files[which]}, kind ${i%3}): ${(out as Error)?.stack}`).toBeInstanceOf(BrowserTrackError);}
    }
    expect(ok+fail).toBe(200);
    if(process.env.FUZZ_STATS)process.stderr.write(c.name+' ok '+ok+' fail '+fail+'\n');
  },120000);
});
