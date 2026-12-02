import { createSyntenyViewer } from '../../src/synteny';
import type { SyntenyViewer } from '../../src/synteny/viewer';
import { syntheticPair } from '../../demo/synteny-fixtures';
import '../../src/style.css';import '../../src/fonts.css';import '../style.css';
declare global {interface Window {syntenyDemo:{viewer:SyntenyViewer}}}
const root=document.getElementById('root')!;
root.innerHTML='<main><a href="/">Alignment Kit</a><h1>Synteny atlas</h1><p><strong>Synthetic data.</strong> Two assemblies of three contigs (5, 3 and 2 Mb) with about 1,900 alignment records, identity 90 to 100%. T1 has a 400 kb inversion, a tandem duplication and a 20 kb gap. T2 has a segment that maps to Q3, and Q3 is the reverse strand of T3. Nothing here comes from a person or a sequencing run. Choose the PAF or the prepared .syn file in the dataset menu. Select a ribbon and press Open alignment to see the aligned bases.</p><div id="atlas"></div><output id="warnings" aria-live="polite"></output></main>';
const b=(import.meta as any).env?.BASE_URL??'/',pair=syntheticPair(1),u=(f:string)=>`${b}synteny/${f}`;
const base={target:'Synthetic target',query:'Synthetic query',targetFai:u('target.fai'),queryFai:u('query.fai'),targetBed:[u('target.bed')],queryBed:[u('query.bed')]};
/* The FASTA text is generated in the page from the same seed as the committed PAF; at 20 MB it is too large to commit. */
const fa={targetFasta:pair.targetFasta,queryFasta:pair.queryFasta};
const manifest=[{name:'Synthetic pair (PAF)',alignments:u('pair.paf'),...base,...fa},{name:'Synthetic pair (prepared .syn)',alignments:u('pair.syn'),...base,...fa}];
const viewer=createSyntenyViewer(document.getElementById('atlas')!,{label:'Synthetic synteny',theme:'auto',manifest,hash:false});
window.syntenyDemo={viewer};
viewer.on('warning',w=>{document.getElementById('warnings')!.textContent=w.join(' ');});
void viewer.loadDataset(manifest[0].name).catch(e=>{document.getElementById('warnings')!.textContent=String(e);});
