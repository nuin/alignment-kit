import type {BrowserConfig,TrackConfig} from '@nuin/genome-browser';
import {formatOf} from '../../src/browser/config';

// Primary chromosomes in numerical order, then X, Y and M. Lengths in bp from
// https://hgdownload.soe.ucsc.edu/goldenPath/{id}/bigZips/{id}.chrom.sizes
export const genomes=[
  {id:'hg38',label:'Human · GRCh38 / hg38',lengths:[248956422,242193529,198295559,190214555,181538259,170805979,159345973,145138636,138394717,133797422,135086622,133275309,114364328,107043718,101991189,90338345,83257441,80373285,58617616,64444167,46709983,50818468,156040895,57227415,16569]},
  {id:'hg19',label:'Human · hg19',lengths:[249250621,243199373,198022430,191154276,180915260,171115067,159138663,146364022,141213431,135534747,135006516,133851895,115169878,107349540,102531392,90354753,81195210,78077248,59128983,63025520,48129895,51304566,155270560,59373566,16571]},
  {id:'mm39',label:'Mouse · GRCm39 / mm39',lengths:[195154279,181755017,159745316,156860686,151758149,149588044,144995196,130127694,124359700,130530862,121973369,120092757,120883175,125139656,104073951,98008968,95294699,90720763,61420004,169476592,91455967,16299]},
  {id:'mm10',label:'Mouse · GRCm38 / mm10',lengths:[195471971,182113224,160039680,156508116,151834684,149736546,145441459,129401213,124595110,130694993,122082543,120129022,120421639,124902244,104043685,98207768,94987271,90702639,61431566,171031299,91744698,16299]},
];
export function preset(id:string):BrowserConfig['assembly']{
  const g=genomes.find(x=>x.id===id);
  if(!g)return;
  const n=g.lengths.length-3;
  return {name:id,contigs:g.lengths.map((length,i)=>({name:'chr'+(i<n?i+1:'XYM'[i-n]),length}))};
}

/** A local chromosome size table or standalone FASTA index supplies coordinates only. */
export async function sizes(file:File){
  if(file.size>8*1024*1024)throw Error('Choose a chromosome size table under 8 MiB.');
  const contigs=[],seen=new Set<string>();
  for(const row of (await file.text()).split(/\r?\n/)){
    if(!row.trim()||row.startsWith('#'))continue;
    const [name,bp]=row.trim().split(/\s+/),length=Number(bp);
    if(!/^\d+$/.test(bp)||!Number.isSafeInteger(length)||length<1||seen.has(name))throw Error('Use unique chromosome names followed by positive lengths.');
    seen.add(name);contigs.push({name,length});
  }
  if(!contigs.length)throw Error('No chromosome lengths found.');
  return {name:file.name,contigs};
}

/** A bounded local preview avoids opening an entire chromosome on the first annotation. */
export async function firstRegion(ts:TrackConfig[]){
  for(const {file} of ts){
    if(!file||/\.b?gz$/i.test(file.name))continue;
    const format=formatOf(file.name);
    if(!format||!['bed','bedgraph','bedpe','gff3','gtf','vcf'].includes(format))continue;
    const limit=65536,lines=(await file.slice(0,limit).text()).split(/\r?\n/);
    if(file.size>limit)lines.pop();
    for(const line of lines){
      if(!line.trim()||/^(#|track\s|browser\s)/.test(line))continue;
      const cols=line.trim().split(/\s+/),gff=format==='gff3'||format==='gtf';
      const pos=Number(cols[gff?3:1])+(gff||format==='vcf'?0:1);
      if(Number.isSafeInteger(pos)&&pos>0)return cols[0]+':'+Math.max(1,pos-500)+'-'+(pos+500);
      break;
    }
  }
}

const LIMIT=8*1024*1024;
export async function readConfig(url:string,signal:AbortSignal){
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(!response.ok||!response.body)throw Error('Config request failed (HTTP '+response.status+').');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let length=0,text='';
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    length+=value.length;
    if(length>LIMIT){await reader.cancel();throw Error('Choose a configuration under 8 MiB.');}
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}
