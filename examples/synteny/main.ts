import { createSyntenyViewer } from '@nuin/synteny-canvas';
import type { SyntenyViewer } from '@nuin/synteny-canvas';
import { createViewer } from '@nuin/msa-canvas';
import type { AlignmentViewer } from '@nuin/msa-canvas';
import { openBlock } from '@nuin/synteny-canvas/msa';
import { syntheticPair } from '../../demo/synteny-fixtures';
import '@nuin/synteny-canvas/style.css';import '../../src/fonts.css';import '../style.css';
declare global {interface Window {syntenyDemo:{viewer:SyntenyViewer;msa:AlignmentViewer}}}
const root=document.getElementById('root')!;
root.innerHTML='<main><a href="/">Alignment Kit</a><h1>Synteny atlas</h1><p><strong>Synthetic data.</strong> Two assemblies of three contigs (5, 3 and 2 Mb) with about 1,900 alignment records, identity 90 to 100%. T1 has a 400 kb inversion, a tandem duplication and a 20 kb gap. T2 has a segment that maps to Q3, and Q3 is the reverse strand of T3. Nothing here comes from a person or a sequencing run. Choose the PAF or the prepared .syn file in the dataset menu. Select a ribbon and press Open alignment to see the aligned bases.</p><div id="atlas"></div><h2>Opened alignment</h2><p id="msa-note">Select a ribbon and press Open alignment. The block shows here as two rows, target above query.</p><div id="msa" style="height:220px"></div><output id="warnings" aria-live="polite"></output></main>';
const b=(import.meta as any).env?.BASE_URL??'/',pair=syntheticPair(1),u=(f:string)=>`${b}synteny/${f}`;
const base={target:'Synthetic target',query:'Synthetic query',targetFai:u('target.fai'),queryFai:u('query.fai'),targetBed:[u('target.bed')],queryBed:[u('query.bed')]};
/* The FASTA text is generated in the page from the same seed as the committed PAF; at 20 MB it is too large to commit. */
const fa={targetFasta:pair.targetFasta,queryFasta:pair.queryFasta};
const manifest=[{name:'Synthetic pair (PAF)',alignments:u('pair.paf'),...base,...fa},{name:'Synthetic pair (prepared .syn)',alignments:u('pair.syn'),...base,...fa}];
const viewer=createSyntenyViewer(document.getElementById('atlas')!,{label:'Synthetic synteny',theme:'auto',manifest,hash:false});
const msa=createViewer(document.getElementById('msa')!,{theme:'auto',height:220});
window.syntenyDemo={viewer,msa};
viewer.on('blockclick',r=>{openBlock(viewer,r.line,msa).catch(e=>{document.getElementById('warnings')!.textContent=String(e.message??e);});});
viewer.on('warning',w=>{document.getElementById('warnings')!.textContent=w.join(' ');});
void viewer.loadDataset(manifest[0].name).catch(e=>{document.getElementById('warnings')!.textContent=String(e);});
