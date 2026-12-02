import { createGenomeViewer } from '../../src/genome';
import type { GenomeViewer } from '../../src/genome';
import { syntheticCohort } from '../../demo/genome-fixtures';
import '../../src/style.css';import '../../src/fonts.css';import '../style.css';
declare global {interface Window {genomeDemo:{viewer:GenomeViewer}}}
const root=document.getElementById('root')!;
root.innerHTML='<main><a href="/">Alignment Kit</a><h1>Cohort exon matrix</h1><p><strong>Synthetic data.</strong> 300 samples, 1,200 exons in 40 genes, one exon below 5x in every sample, and a batch of 60 samples at 0.6 times the depth. Nothing here comes from a person or a sequencing run. The view shows depth and genotype calls as given, without interpretation.</p><div id="matrix" style="height:640px"></div><output id="warnings" aria-live="polite"></output></main>';
const viewer=createGenomeViewer(document.getElementById('matrix')!,{label:'Synthetic cohort'});
window.genomeDemo={viewer};
viewer.on('warning',w=>{document.getElementById('warnings')!.textContent=w.join(' ');});
/* demo/public/genome/synthetic.vcf.bgz and .tbi are the VCF of syntheticCohort(1) after bgzip and tabix -p vcf, renamed from .gz because Vite serves .gz files with Content-Encoding gzip and the browser then rejects BGZF, so the demo exercises the BGZF and index path. */
const b=(import.meta as any).env?.BASE_URL??'/',{sources}=syntheticCohort(1);sources.variants={vcf:`${b}genome/synthetic.vcf.bgz`,index:`${b}genome/synthetic.vcf.bgz.tbi`};
void viewer.load(sources).catch(e=>{document.getElementById('warnings')!.textContent=String(e);});
