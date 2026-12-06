import { createBrowser } from '@nuin/genome-browser';
import type { GenomeBrowser } from '@nuin/genome-browser';
import '../../src/fonts.css';import './style.gen.css';import '../style.css';
declare global {interface Window {browserDemo:{browser?:GenomeBrowser;error?:string}}}
const root=document.getElementById('root')!;
root.innerHTML='<main><a href="/">Alignment Kit</a><h1>Genome browser</h1><p><strong>Synthetic data.</strong> Two contigs (chr1 200 kb, chr2 60 kb), 52 genes, about 400 variants, one BAM at 8x and one signal track. Nothing here comes from a person or a sequencing run. The browser shows the records as the files give them, without interpretation.</p><ul class="files" style="color:var(--site-muted);font-size:14px;line-height:1.7;padding-left:20px"><li><code>ref.2bit</code>, synthetic reference sequence</li><li><code>genes.gff3.bgz</code>, synthetic gene models</li><li><code>variants.vcf.bgz</code>, synthetic variants</li><li><code>reads.bam</code>, synthetic reads</li><li><code>signal.bw</code>, synthetic signal</li></ul><div id="browser" style="margin:25px 0"></div><output id="status" aria-live="polite"></output></main>';
const demo:Window["browserDemo"]=window.browserDemo={};
/* demo/public/browser/ is made by scripts/browser-fixtures.sh demo demo/public/browser. The bgzip files are named .bgz because Vite serves .gz with Content-Encoding gzip, which the browser then decodes, so BGZF would not reach the reader. */
const b=(import.meta as any).env?.BASE_URL??'/',u=(f:string)=>`${b}browser/${f}`;
createBrowser(document.getElementById('browser')!,{
  assembly:{name:'synthetic',sequence:{url:u('ref.2bit'),name:'Sequence'}},
  tracks:[{url:u('genes.gff3.bgz'),name:'Genes'},{url:u('variants.vcf.bgz'),name:'Variants'},{url:u('reads.bam'),name:'Sample A'},{url:u('signal.bw'),name:'Signal'}],
  locus:'chr1:1-6,000',hash:true,theme:'auto'
}).then(x=>{demo.browser=x;x.on('error',e=>{document.getElementById('status')!.textContent=e.message;});},e=>{demo.error=String(e);document.getElementById('status')!.textContent=String(e);});
