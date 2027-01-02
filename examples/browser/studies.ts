import type {BrowserConfig,GenomeBrowser} from '@nuin/genome-browser';
import {file,source} from './sample-files';

interface Study{
  id:string;title:string;summary:string;draw:string;guide:string;
  views:[string,string][];
  config:()=>BrowserConfig;
}
export const studies:Study[]=[
  {
    id:'reads',title:'BAM and CRAM',summary:'Compare the same reads in two file formats.',
    draw:'M3 7h17m5 0h14M8 13h16m3 0h17M3 23h17m5 0h14M8 29h16m3 0h17',
    guide:'Both files contain 72 alignments overlapping the starting window. Compare coverage and the gaps at matching positions.',
    views:[['400 bp window','chr1:4651-5050'],['Inspect bases','chr1:4801-4824']],
    config:()=>({assembly:{sequence:file('ref.2bit')},tracks:[
      {...source('reads.bam'),index:file('reads.bam.bai'),name:'BAM',category:['Alignments'],height:200,readHeight:4},
      {...source('cram/reads3.1.cram'),index:file('cram/reads3.1.cram.crai'),name:'CRAM 3.1',category:['Alignments'],height:200,readHeight:4}
    ]})
  },{
    id:'links',title:'Linked breakpoints',summary:'Follow a variant from chrA to chrB.',
    draw:'M4 29h14m11 0h14M9 25C9 0 38 0 38 25M14 25Q23 9 33 25',
    guide:'Follow the upper arc from chrA 5,000 to chrB 12,000. Compare it with the paired and split reads in the lower track.',
    views:[['One pair','chrA:4851-5250 chrB:11851-12250'],['All four pairs','chrA:4601-8400 chrB:11601-15400']],
    config:()=>({assembly:{sequence:{...source('split/ref.fa'),index:file('split/ref.fa.fai')}},tracks:[
      {...source('split/bnd.vcf.bgz'),index:file('split/bnd.vcf.bgz.tbi'),name:'Breakends',arcs:'on',height:110},
      {...source('split/reads.bam'),index:file('split/reads.bam.bai'),name:'Read links',height:170}
    ]})
  },{
    id:'calls',title:'Genotype calls',summary:'Compare 300 sample rows across two contigs.',
    draw:'M6 6v7m0 6v10M13 10v12M20 6v8m0 6v9M27 7v19M34 12v8m0 6v4M41 6v8m0 5v9',
    guide:'Each row follows one sample across both regions. Hover over a colored cell to see its genotype.',
    views:[['Two contigs','chr1:1-200000 chr2:1-60000'],['First three sites','chr1:3001-5200']],
    config:()=>({assembly:{contigs:[{name:'chr1',length:200000},{name:'chr2',length:60000}]},tracks:[
      {...source('cohort.vcf.bgz'),index:file('cohort.vcf.bgz.tbi'),name:'Genotypes',height:350,genotypes:true,sampleHeight:1}
    ]})
  },{
    id:'contacts',title:'Hi-C contacts',summary:'Explore a contact map at two scales.',
    draw:'M10 5l26 26M10 15l16 16M20 5l16 16M10 25l6 6M30 5l6 6',
    guide:'Find the two dark cells away from the diagonal in the 70 kb view. Both show 180 contacts for the same pair of bins.',
    views:[['70 kb window','chrA:1-70000'],['2 Mb window','chrA:1-2000000']],
    config:()=>({tracks:[{...source('contacts.hic'),name:'Contacts',height:420}]})
  }
];

export function exampleConfig(study:Study):BrowserConfig{
  return {...study.config(),locus:study.views[0][1],size:'large',hash:false};
}
export function guide(browser:GenomeBrowser,study?:Study){
  document.querySelector('.study')?.remove();
  if(location.protocol!=='file:'){
    const url=new URL(location.href);
    if(study)url.searchParams.set('example',study.id);else url.searchParams.delete('example');
    const hash=new URLSearchParams(url.hash.slice(1));
    if(hash.has('gb')){hash.delete('gb');url.hash=hash.toString();}
    try{history.replaceState(history.state,'',url);}catch{/* A sandboxed embed can block address changes. */}
  }
  if(!study)return;
  const bar=document.createElement('section'),text=document.createElement('div'),title=document.createElement('strong');
  bar.className='study';bar.setAttribute('aria-label','Synthetic example');
  title.textContent=study.title+' · Synthetic data';
  text.append(title,study.guide);bar.append(text);
  const buttons=document.createElement('div');bar.append(buttons);
  const coordinates=()=>browser.getLoci().map(l=>l.contig+':'+l.start+'-'+l.end).join(' ');
  const targets=study.views.map(([,loci])=>loci);
  const highlight=()=>{
    const current=coordinates();
    targets.forEach((loci,i)=>buttons.children[i].setAttribute('aria-pressed',String(current===loci)));
  };
  for(const [i,[label,loci]] of study.views.entries()){
    const b=document.createElement('button');b.textContent=label;
    b.onclick=()=>{
      try{
        browser.setLoci(loci.split(' '));
        // At maximum zoom a wide window shows more than the requested bases.
        targets[i]=coordinates();highlight();
      }catch(e){document.getElementById('status')!.textContent=(e as Error).message;}
    };
    buttons.append(b);
  }
  browser.on('loci',highlight);highlight();
  document.getElementById('browser')!.before(bar);
}
