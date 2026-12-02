import type {GenomeSources} from '../src/genome/load';
export interface SyntheticCohort{sources:GenomeSources;dropout:{column:number;gene:string;exon:number};batch:string[];failed:string;hard:number[];genes:string[]}
const rng=(seed:number)=>()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
const BATCH=60,GENES=40,CONTIGS=['chr1','chr2'],MEAN=58,HARD=.35,CV=.25;
const f2=(x:number)=>(Math.round(x*100)/100).toString();
/** Synthetic mosdepth text for every sample, one GTF with 40 genes, a PED and a plain VCF. Deterministic for a seed. Mean depth 58x. Each exon has a depth factor with 25% CV, about 8% of exons are hard (x 0.35), 60 samples (S061 to S120) have depth x 0.6, one sample (S050) is a failed run near 3x and one exon is below 5x in every sample. */
export function syntheticCohort(seed:number,samples=300,exons=1200):SyntheticCohort{
  const r=rng(seed),per=Math.floor(exons/GENES),extra=exons%GENES;
  const iv:{c:string;s:number;e:number;gene:number;n:number}[]=[],gtf:string[]=[],names:string[]=[],tx:{c:string;gene:string;ex:[number,number][]}[]=[];
  for(let g=0;g<GENES;g++){
    const c=CONTIGS[g<GENES/2?0:1],base=10000+(g%(GENES/2))*200000,n=per+(g<extra?1:0),gene=`SYN${String(g+1).padStart(2,'0')}`,strand=g%2?'-':'+',ex:[number,number][]=[];
    for(let k=0;k<n;k++){const s=base+k*600+Math.floor(r()*100),e=s+120+Math.floor(r()*80);ex.push([s,e]);iv.push({c,s,e,gene:g,n:k});}
    tx.push({c,gene,ex});names.push(gene);
    for(const [s,e] of ex)gtf.push(`${c}\tsynthetic\texon\t${s+1}\t${e}\t.\t${strand}\t.\tgene_id "${gene}"; transcript_id "${gene}.1"; gene_name "${gene}"; tag "MANE_Select";`);
  }
  const ns=samples,nb=Math.min(BATCH,Math.floor(ns/5)),sn=Array.from({length:ns},(_,i)=>`S${String(i+1).padStart(3,'0')}`),b0=Math.min(60,ns-nb),batch=sn.slice(b0,b0+nb),drop=Math.floor(iv.length*0.42),fail=Math.min(49,ns-1),isB=(i:number)=>i>=b0&&i<b0+nb;
  const gauss=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r()),hard:number[]=[];
  const base=iv.map((_,j)=>{const h=j!==drop&&r()<0.08;if(h)hard.push(j);return Math.max(.6,1+CV*gauss())*(h?HARD:1);});
  const cov=sn.map((name,i)=>{
    const f=i===fail?3/MEAN:Math.max(.5,1+.12*gauss())*(isB(i)?0.6:1),out:string[]=[];
    iv.forEach((v,j)=>{const d=j===drop?r()*4.9:Math.max(0,MEAN*base[j]*f*(1+.15*gauss()));out.push(`${v.c}\t${v.s}\t${v.e}\t${names[v.gene]}_${v.n+1}\t${f2(d)}`);});
    return {name,regions:out.join('\n')+'\n'};
  });
  const hdr=`##fileformat=VCFv4.2\n${CONTIGS.map(c=>`##contig=<ID=${c}>`).join('\n')}\n##FILTER=<ID=LowQual,Description="Low quality">\n##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">\n##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Depth">\n##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype quality">\n##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allele depths">\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t${sn.join('\t')}\n`;
  const vc:string[]=[],AL='ACGT';
  for(const t of tx)for(const k of [1,4]){
    const [s,e]=t.ex[Math.min(k,t.ex.length-1)],pos=s+1+Math.floor(r()*(e-s-1)),ref=AL[Math.floor(r()*4)],alt=AL[(AL.indexOf(ref)+1+Math.floor(r()*3))%4],low=r()<0.1;
    const cells=sn.map(()=>{const u=r(),gt=u<0.01?'./.':u<0.81?'0/0':u<0.96?'0/1':'1/1',dp=Math.floor(15+r()*60),gq=Math.floor(20+r()*79);
      if(gt==='./.')return './.';const a=gt==='0/0'?dp:gt==='1/1'?0:Math.floor(dp/2);return `${gt}:${dp}:${gq}:${a},${dp-a}`;});
    vc.push(`${t.c}\t${pos}\t.\t${ref}\t${alt}\t50\t${low?'LowQual':'PASS'}\t.\tGT:DP:GQ:AD\t${cells.join('\t')}`);
  }
  const ped=sn.map((n,i)=>`F${Math.floor(i/3)+1}\t${n}\t0\t0\t${1+(i%2)}\t${i%5===0?2:1}`).join('\n')+'\n';
  return {sources:{coverage:cov,genes:gtf.join('\n')+'\n',variants:{vcf:hdr+vc.join('\n')+'\n'},pedigree:ped},dropout:{column:drop,gene:names[iv[drop].gene],exon:iv[drop].n+1},batch,failed:sn[fail],hard,genes:names};
}
