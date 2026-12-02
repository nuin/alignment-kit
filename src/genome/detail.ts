import type {GenomeCell} from './viewer';
import type {PedRow} from './types';
const f=(x:number,d=1)=>Number.isFinite(x)?x.toFixed(d):'n/a';
const n=(x:number)=>x.toLocaleString('en-US');
const PLACEHOLDER='Click a cell in the matrix.';
/** Rows of label and value shown for a clicked cell. Values are numbers and calls as found in the input, with no classification. */
function detailRows(c:GenomeCell,ped?:PedRow):[string,string][]{
  const i=c.column.interval,r:[string,string][]=[['Sample',c.sample]];
  if(ped)r.push(['Family',String(ped.family)],['Sex / affected',`${ped.sex===1?'M':ped.sex===2?'F':'unknown'} / ${ped.affected===2?'yes':ped.affected===1?'no':'unknown'}`]);
  if(c.column.gene)r.push(['Gene',c.column.gene+(c.column.strand?` (${c.column.strand})`:'')]);
  if(c.column.exons.length)r.push(['Exon',c.column.exons.join(', ')]);
  if(i.name)r.push(['Name',i.name]);
  r.push(['Interval',`${i.contig}:${n(i.start+1)}-${n(i.end)}`],['Mean depth',Number.isFinite(c.depth)?f(c.depth)+'x':'n/a']);
  if(c.bases?.length)r.push(['Bases',c.bases.map(b=>`${f(b.fraction*100,0)}% ≥ ${b.threshold}x`).join(', ')]);
  const v=c.variant;
  if(v){r.push(['Variant',`${v.pos} ${v.ref}>${v.alt}${v.id&&v.id!=='.'?' '+v.id:''}`],['GT',v.gts||'.'],['DP / GQ',`${v.dp>=0?v.dp:'.'} / ${v.gq>=0?v.gq:'.'}`],['AD',v.ad||'.']);}
  return r;
}
const head=(el:HTMLElement)=>{el.textContent='';const h=document.createElement('h3');h.textContent='Cell details';el.appendChild(h);};
export function emptyDetail(el:HTMLElement){head(el);const p=document.createElement('p');p.className='ak-genome-placeholder';p.textContent=PLACEHOLDER;el.appendChild(p);}
export function fillDetail(el:HTMLElement,c:GenomeCell,ped:PedRow|undefined,close:()=>void){
  head(el);
  const b=document.createElement('button');b.type='button';b.textContent='Close';b.dataset.action='detail-close';b.addEventListener('click',close);
  const dl=document.createElement('dl');
  for(const [k,v] of detailRows(c,ped)){const t=document.createElement('dt'),d=document.createElement('dd');t.textContent=k;d.textContent=v;dl.append(t,d);}
  el.append(dl,b);
}
