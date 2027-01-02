import type {SourceTab} from './setup';
import { createBrowser } from '@nuin/genome-browser';
import {studies,exampleConfig,guide} from './studies';
import type { GenomeBrowser } from '@nuin/genome-browser';
import '../../src/fonts.css';import './style.gen.css';import '../style.css';import './page.css';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string}}}
const root=document.getElementById('root')!;
root.innerHTML='<main><div class="head"><a href="/">Alignment Kit</a><h1>Genome browser</h1><strong class="synth">Synthetic data.</strong><p>Two contigs, 52 genes, about 400 variants, two BAMs (Sample A at 8x, Sample B with planted shared changes), and one signal track. Nothing comes from a person or a sequencing run.</p><button id="open-data" class="primary" disabled>Open data</button><button id="examples" disabled>Examples</button><a href="#two-regions" id="two-regions">Two regions</a><details class="files-box"><summary>Files</summary><ul class="files"><li><code>ref.2bit</code>, synthetic reference sequence</li><li><code>genes.gff3.bgz</code>, synthetic gene models</li><li><code>variants.vcf.bgz</code>, synthetic variants</li><li><code>names.tsv.bgz</code>, synthetic gene-name index</li><li><code>reads.bam</code>, synthetic reads</li><li><code>sample-b.bam</code>, synthetic reads with shared changes</li><li><code>signal.bw</code>, synthetic signal</li><li><code>cytobands.txt</code>, synthetic cytobands</li><li><code>cohort.vcf.bgz</code>, synthetic cohort, hidden</li></ul></details><output id="status" aria-live="polite"></output></div><div id="browser"></div></main>';
const demo:Window["browserDemo"]=window.browserDemo={};
/* demo/public/browser/ is made by scripts/browser-fixtures.sh demo demo/public/browser. The bgzip files are named .bgz because Vite serves .gz with Content-Encoding gzip, which the browser then decodes, so BGZF would not reach the reader. */
const b=(import.meta as any).env?.BASE_URL??'/',u=(f:string)=>`${b}browser/${f}`;
/** Sample A takes the height the other tracks leave, so the root ends 8 px above the window bottom. The height goes through getState and setState and stays in the 24 to 1,000 px range of a track. */
const SAMPLE='sample-a',GAP=8;
const fit=(x:GenomeBrowser)=>{
  const el=document.querySelector('#browser .ak-browser'),s=x.getState(),t=s.tracks.find(k=>k.id===SAMPLE);if(!el||!t?.visible)return;
  const h=Math.max(innerWidth<600?120:24,Math.min(1000,Math.floor(t.height+document.documentElement.clientHeight-GAP-el.getBoundingClientRect().bottom-scrollY)));
  if(h!==t.height){t.height=h;x.setState(s);}
};
// A window resize refits once per animation frame.
let queued=0;
addEventListener('resize',()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;if(demo.browser&&!custom)fit(demo.browser);});});
const study=studies.find(s=>s.id===new URLSearchParams(location.search).get('example'));
const host=document.getElementById('browser')!;
const made=createBrowser(host,{commands:{open:choose},...(study?exampleConfig(study):{
  assembly:{name:'synthetic',sequence:{url:u('ref.2bit'),name:'Sequence'},cytobands:u('cytobands.txt')},
  tracks:[{url:u('genes.gff3.bgz'),name:'Genes',height:68},{url:u('variants.vcf.bgz'),name:'Variants'},{url:u('reads.bam'),name:'Sample A',id:SAMPLE},{url:u('sample-b.bam'),name:'Sample B',id:'sample-b',junctions:'on',height:230},{url:u('signal.bw'),name:'Signal',height:42},{url:u('cohort.vcf.bgz'),name:'Synthetic cohort',id:'cohort',genotypes:true,visible:false}],
  names:u('names.tsv.bgz'),highlights:['chr1:5,901-6,100'],
  locus:'chr1:1-6,000',hash:true,theme:'auto',size:'large' as const
})});
made.then(x=>{if(study){ready(x);guide(x,study);return;}demo.browser=x;fit(x);x.on('error',e=>{document.getElementById('status')!.textContent=e.message;});},e=>{demo.error=String(e);document.getElementById('status')!.textContent=String(e);});
// A click before `createBrowser` resolves opens the 2 regions once it does.
document.getElementById('two-regions')!.addEventListener('click',e=>{e.preventDefault();void made.then(x=>{x.setLocus('chr1:1-6,000 chr2:1-6,000');},()=>{});});

let custom=false;
const openButton=document.querySelector<HTMLButtonElement>('#open-data')!;
const examplesButton=document.querySelector<HTMLButtonElement>('#examples')!;
const enable=()=>{openButton.disabled=examplesButton.disabled=false;};
void made.then(enable,enable);
function ready(x:GenomeBrowser){
    custom=true;demo.browser=x;delete demo.error;
    for(const e of document.querySelectorAll<HTMLElement>('.head p,.synth,.files-box'))e.hidden=true;
    const status=document.getElementById('status')!;status.textContent='';
    x.on('error',e=>{status.textContent=e.message;});
    const example=document.createElement('a');example.href=location.pathname;example.textContent='Full demo';
    (document.getElementById('two-regions')??document.getElementById('example'))!.replaceWith(example);example.id='example';
}
async function choose(source:SourceTab){
  const {setup}=await import('./setup');
  setup(createBrowser,ready,source,(import.meta as any).env.PROD?'../../offline/genome-browser.html':undefined);
}
openButton.onclick=()=>choose('Files');
examplesButton.onclick=()=>choose('Examples');
