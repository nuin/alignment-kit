import type {GenomeCell} from './viewer';
import type {PedRow} from './types';
const GT=['./.','0/0','0/1','1/1','filtered'];
const f=(x:number,d=1)=>Number.isFinite(x)?x.toFixed(d):'n/a';
/** Rows of label and value shown for a clicked cell. Values are numbers and calls as found in the input, with no classification. */
function detailRows(c:GenomeCell,ped?:PedRow):[string,string][]{
  const i=c.column.interval,r:[string,string][]=[['Sample',c.sample]];
  if(ped)r.push(['Family',String(ped.family)],['Affected',ped.affected===2?'yes':ped.affected===1?'no':'unknown']);
  if(c.column.gene)r.push(['Gene',c.column.gene+(c.column.strand?` (${c.column.strand})`:'')]);
  if(c.column.exons.length)r.push(['Exon',c.column.exons.join(', ')]);
  if(i.name)r.push(['Name',i.name]);
  r.push(['Interval',`${i.contig}:${i.start+1}-${i.end}`],['Mean depth',f(c.depth)]);
  for(const b of c.bases||[])r.push([`Bases at ${b.threshold}x or more`,f(b.fraction*100)+'%']);
  const v=c.variant;
  if(v){r.push(['Variant',`${v.pos} ${v.ref}>${v.alt}${v.id&&v.id!=='.'?' '+v.id:''}`],['GT',GT[v.gt]??GT[0]],['DP',v.dp>=0?String(v.dp):'.'],['GQ',v.gq>=0?String(v.gq):'.'],['AD',v.ad||'.']);}
  return r;
}
export function fillDetail(el:HTMLElement,c:GenomeCell,ped:PedRow|undefined,close:()=>void){
  el.textContent='';
  const b=document.createElement('button');b.type='button';b.textContent='Close';b.dataset.action='detail-close';b.addEventListener('click',close);
  const dl=document.createElement('dl');dl.className='ak-annotation-details';
  for(const [k,v] of detailRows(c,ped)){const t=document.createElement('dt'),d=document.createElement('dd');t.textContent=k;d.textContent=v;dl.append(t,d);}
  el.append(b,dl);
}
