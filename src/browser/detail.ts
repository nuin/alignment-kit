import type {BedRecord} from '../formats/bed';
import type {Feature} from '../formats/gff';
import type {VcfRecord} from '../formats/vcf';
import type {AlignmentData,Coverage} from './data/types';
import type {ReadMods} from './data/mods';
import {MOD_NAME,modCount,modsText,type ModView} from './draw/mods';
import {copier,h,icon,num} from './dom';
import {sm} from './track-view';
import {endsOf,joinText,strands} from './data/arcs';
import type {Anchor} from '../formats/vcf';
type Res=Record<string,unknown>;
type Fe=Feature|BedRecord;
/** What the panel needs of the item and the page around it. `contig` is the assembly's name for the item's contig; `file` the name of the track's file. */
export interface DetailFor{name:string;what:'feature'|'variant'|'read'|'coverage'|'junction';kind:string;contig:string;file:string;start:number;end:number;canonical(name:string):string|undefined}
export interface DetailHooks{
  close():void;
  /** Zoom to the extent of the item. */
  zoom():void;
  /** Move the view to a position of a contig of the assembly. */
  jump(contig:string,pos:number):void;
  /** Open a region beside the one the item came from, on the item's extent. */
  beside():void;
  /** The reason Open beside is off, or `undefined` while it is on. */
  off():string|undefined;
  /** Open the far end of the variant as a new region. */
  split():void;
  /** The reason Open mate is off, or `undefined` while it is on. */
  mateOff():string|undefined;
  /** Draw the whole feature into a canvas of the glyph row. */
  glyph(canvas:HTMLCanvasElement,f:Fe):void;
  /** True when a shown alignment track holds a read over the 1-based position `pos` of the item's contig: depth plus deletions above 0 there. */
  holds(pos:number):boolean;
  /** Group the reads of those tracks by allele at `pos`: by base, or by the insertion before it or the deletion over it. */
  group(pos:number,kind?:'ins'|'del'):void;
}
const mono=(t:string)=>h('code','',undefined,t);
const dl=(rows:[string|Node,string|Node][])=>h('dl','ak-dl',undefined,...rows.flatMap(([k,v])=>[h('dt','',undefined,k),h('dd','',undefined,v)]));
const section=(title:string,...kids:Node[])=>h('div','',undefined,h('p','gb:text-muted gb:pb-1',undefined,title),...kids);
const table=(head:string[],rows:(string|Node)[][])=>h('table','ak-table',undefined,h('thead','',undefined,h('tr','',undefined,...head.map(x=>h('th','',undefined,x)))),h('tbody','',undefined,...rows.map(r=>h('tr','',undefined,...r.map(c=>h('td','',undefined,c))))));
const anchorText=(a:Anchor)=>`${a.contig}:${num(a.start+1)}${a.end-a.start>1?'-'+num(a.end):''} (${a.strand})`;
const where=(c:string,s:number,e:number)=>`${c}:${num(s)}${e>s?'-'+num(e):''}`;
const strandText=(s:number)=>s>0?'plus strand':s<0?'minus strand':'';
// SAMv1 1.4, the FLAG bits from 0x1 up, as the host names them.
const FLAGS=['paired','proper pair','unmapped','mate unmapped','reverse strand','mate reverse strand','first in pair','second in pair','secondary','QC fail','duplicate','supplementary'];
/** The length of a read from its CIGAR: the operations that consume the read. */
const readLength=(cigar:string,span:number)=>{let n=0,any=false;for(const [,k,op] of cigar.matchAll(/(\d+)([MIDNSHP=X])/g)){any=true;if('MIS=X'.includes(op))n+=+k;}return any?n:span;};
/** The detail panel of UI spec section 4: header, then a field list that scrolls. */
export class DetailPanel{
  readonly el:HTMLElement;
  private title=h('div','gb:semibold gb:text-lg gb:truncate',{role:'heading','aria-level':2});private subtitle=h('p','gb:text-muted');
  private glyph=h('div','gb:relative gb:h-[18px]');private body=h('div','gb:px-3 gb:py-2.5 gb:overflow-auto gb:min-h-0 gb:flex gb:flex-col gb:gap-3',{tabindex:0,role:'group'});
  private zoom=h('button','ak-btn',{type:'button','data-variant':'outline'});private copy=h('button','ak-btn',{type:'button','data-variant':'outline'},icon('copy',14),'Copy location');private side=h('button','ak-btn',{type:'button','data-variant':'outline'},'Open beside') as HTMLButtonElement;private mate=h('button','ak-btn',{type:'button','data-variant':'outline'},'Open mate') as HTMLButtonElement;
  private status=h('p','gb:text-xs gb:text-muted',{role:'status'});private locus='';private cp=copier(this.status,on=>{this.status.textContent=on?'Copied':'';});
  constructor(private hk:DetailHooks){
    const x=h('button','ak-btn gb:-mr-1',{type:'button','data-icon':true,'aria-label':'Close detail'},icon('x',14));x.addEventListener('click',()=>hk.close());
    this.zoom.addEventListener('click',()=>hk.zoom());this.side.addEventListener('click',()=>hk.beside());this.mate.addEventListener('click',()=>hk.split());this.copy.addEventListener('click',()=>this.cp.copy(this.locus));
    this.el=h('aside','ak-detail',{'aria-label':'Detail'},h('span','ak-grab'),
      h('div','gb:flex gb:flex-col gb:gap-2 gb:px-3 gb:pt-2.5 gb:pb-3 gb:bd-b',undefined,
        h('div','gb:flex gb:items-start gb:gap-2',undefined,h('div','gb:flex-1 gb:min-w-0',undefined,this.title,this.subtitle),x),this.glyph,
        h('div','gb:flex gb:gap-1.5',undefined,this.zoom,this.copy,this.side,this.mate),this.status),this.body);
  }
  /** Disables Open beside, with the reason as its title, while no region can open. */
  sync():void{const t=this.hk.off();this.side.disabled=!!t;this.side.title=t??'';const m=this.hk.mateOff();this.mate.disabled=!!m;this.mate.title=m??'';}
  /** Stops the timer of Copy location. */
  dispose():void{this.cp.dispose();}
  /** Shows the name of the item at once and clears the rest, until the file text arrives. */
  loading(f:DetailFor):void{
    this.begin(f);this.subtitle.textContent=f.kind;this.body.replaceChildren(h('p','gb:text-muted',undefined,'Loading'));
  }
  /** A line in place of the field list. */
  message(text:string):void{this.body.replaceChildren(h('p','gb:text-muted',undefined,text));}
  private begin(f:DetailFor):void{
    this.title.textContent=f.name;this.subtitle.textContent='';this.glyph.replaceChildren();this.status.textContent='';
    this.side.hidden=f.what==='coverage'||f.what==='junction';this.mate.hidden=true;this.sync();this.locus=`${f.contig}:${num(f.start+1)}-${num(f.end)}`;this.body.setAttribute('aria-label',`Fields of ${f.name}`);
    this.zoom.replaceChildren(icon('target',14),`Zoom to ${f.what==='coverage'?'position':f.what}`);this.el.setAttribute('aria-label',`${f.what[0].toUpperCase()+f.what.slice(1)} detail`);
  }
  /** The counts of column `j` of an alignment track's coverage, from the data in hand. */
  coverage(f:DetailFor,c:Coverage,j:number,mods?:{d:AlignmentData;m:ModView}):void{
    this.begin(f);this.subtitle.textContent=f.kind;
    const out:Node[]=[dl([['Depth',c.depth[j]],...['A','C','G','T'].map((b,i)=>[b,c.counts[4*j+i]] as [string,number]),['Insertions',c.ins[j]],['Deletions',c.del[j]]].map(([k,n])=>[k as string,num(n as number)]))];
    if(mods)out.push(this.modCover(mods.d,j,mods.m));
    this.body.replaceChildren(...out);
  }
  private modCover(d:AlignmentData,j:number,m:ModView):Node{
    const c=(m.k/10).toFixed(1),t=`Base modifications, cutoff ${c}`,cut=d.mods?.cut;
    if(cut!==undefined&&d.cov.start+j>=cut)return section(t,h('p','',undefined,'The call cap stopped before this column, so its calls were not read.'));
    const n=modCount(d,j,m),code=m.code?['m','h','a','other'].indexOf(m.code):-1,names=(['m','h','a','other'] as const).filter((_,i)=>code<0||i===code);
    return section(t,table(['',`At or above ${c}`,`Under ${c}`,'No call'],[['Forward reads',...n.fwd.map(num)],['Reverse reads',...n.rev.map(num)]]),
      h('p','',undefined,`By code, at or above ${c}: ${names.map(k=>`${MOD_NAME[k]} ${n.cls[['m','h','a','other'].indexOf(k)]}`).join(', ')}`),h('p','',undefined,modsText(d,j,m)));
  }
  /** A junction of an alignment track, from the data in hand: its reads, its strand (1 `+`, 2 `-`, 0 not known) and the length of the intron `f.start` to `f.end`. */
  junction(f:DetailFor,reads:number,strand:number):void{
    this.begin(f);this.subtitle.textContent=f.kind;
    this.body.replaceChildren(dl([['Reads',num(reads)],['Strand',strand===1?'+':strand===2?'-':'not known: no XS or TS tag, or the tags differ'],['Intron',`${num(f.end-f.start)} bp`]]));
  }
  /** Shows what the worker read back: `{kind:'feature'|'variant'|'alignment',...}`. */
  fill(f:DetailFor,r:Res,gt?:{name:string;index:number}|null):void{
    this.begin(f);const k=r.kind;
    if(k==='feature')this.feature(f,r.feature as Fe);else if(k==='variant')this.variant(f,r.record as VcfRecord,r.info as Record<string,string>,r.format as Record<string,string>|undefined,gt);else if(k==='alignment')this.read(f,r);
    else this.message('No details found for this item.');
  }
  private link(f:DetailFor,contig:string,pos:number,text?:string):Node{
    const c=f.canonical(contig);if(c===undefined)return document.createTextNode(text??`${contig}:${num(pos)}`);
    const a=h('a','',{href:'#'},text??`${c}:${num(pos)}`);a.addEventListener('click',e=>{e.preventDefault();this.hk.jump(c,pos);});return a;
  }
  private feature(f:DetailFor,x:Fe):void{
    const gff='id' in x,strand=strandText(x.strand),parent=gff?(x.attrs.Parent??'').split(',')[0]:'';
    const of=!parent?'':parent.startsWith('gene:')||/(RNA|transcript)$/i.test(gff?x.type:'')?`of gene ${parent.replace(/^gene:/,'')}`:`of ${parent}`;
    this.subtitle.textContent=[gff?x.type:'feature',of].filter(Boolean).join(' ')+(strand?`, ${strand}`:'');
    const kids=gff?x.children:[],cds=kids.filter(c=>c.type==='CDS'),rows:[string,string|Node][]=[['Location',this.locus],['Length',`${num(x.end-x.start)} bp`]];
    if(cds.length)rows.push(['CDS',`${cds.length} part${cds.length===1?'':'s'}, ${num(cds.reduce((a,c)=>a+c.end-c.start,0))} bp`]);
    const out:Node[]=[dl(rows)];
    if(kids.length)out.push(section(`Children, all ${num(kids.length)}`,table(['Type','Start','End','bp'],kids.map(c=>[c.type,num(c.start+1),num(c.end),num(c.end-c.start)]))));
    const at:[string,string][]=gff?Object.entries(x.attrs):[...(x.score!==undefined?[['score',String(x.score)] as [string,string]]:[]),...(x.color?[['color',x.color] as [string,string]]:[]),...Object.entries(x.extra)];
    if(at.length)out.push(section(`Attributes, as given in ${f.file}`,dl(at.map(([a,b])=>[mono(a),mono(b)]))));
    this.body.replaceChildren(...out);
    const d=h('canvas','gb:absolute gb:left-0 gb:top-0',{'aria-hidden':'true'}) as HTMLCanvasElement;this.glyph.append(d);this.hk.glyph(d,x);
  }
  private variant(f:DetailFor,r:VcfRecord,info:Record<string,string>,format?:Record<string,string>,gt?:{name:string;index:number}|null):void{
    this.mate.hidden=!endsOf(r)?.b;
    const an=r.sv?.anchors,i=an&&(an[0].contig===r.contig&&an[0].start===r.start?0:1),ends=an&&i!==undefined?[an[i],an[1-i]].map(anchorText):[];
    this.subtitle.textContent=an?`pair, ${ends[0]} to ${ends[1]}`:`${r.cls}, ${r.ref} to ${r.alt.join(',')||'.'}`;
    const rows:[string,string|Node][]=[['Location',where(f.contig,r.start+1,r.end)],['ID',r.id||'.'],['QUAL',r.qual===null?'.':String(r.qual)],['FILTER',r.filter||'.']];
    if(r.mate){
      rows.push(['Mate',this.link(f,r.mate.contig,r.mate.pos)]);
      const j=joinText(r.mate,`${r.mate.contig}:${num(r.mate.pos)}`),st=strands(r.mate);if(j)rows.push(['Join',j]);if(st)rows.push(['Strands',st]);
    }
    if(r.sv?.single)rows.push(['Breakend',`single, open to the ${r.sv.single}`]);
    if(an&&i!==undefined){const o=an[1-i];rows.push(['This anchor',ends[0]],['Other anchor',this.link(f,o.contig,o.start+1,ends[1])]);}
    const out:Node[]=[dl(rows)],keys=Object.keys(r.info);
    // POS is the changed base of an SNV and the base before an insertion or a deletion.
    const at=r.cls==='snv'?r.pos:r.pos+1,kind=r.cls==='ins'||r.cls==='del'?r.cls:undefined;
    if((kind||r.cls==='snv')&&this.hk.holds(at))out.push(h('div','',undefined,sm('Group reads here',()=>this.hk.group(at,kind))));
    if(keys.length)out.push(section(`INFO, as given in ${f.file}`,table(['Key','Value','Description'],keys.map(k=>[mono(k),r.info[k]===true?'true':String(r.info[k]),info?.[k]??'']))));
    if(gt===null)out.push(section('Sample',h('p','gb:text-muted',undefined,'Click a sample row to show its fields')));
    else if(gt){
      const c=r.samples.split('\t'),vs=(c[gt.index+1]??'').split(':');
      if(r.samples)out.push(section(`Sample ${gt.name}`,table(['Key','Value','Description'],c[0].split(':').map((k,i)=>[mono(k),mono(vs[i]??''),format?.[k]??'']))));
    }else if(r.samples)out.push(section('Samples, as given',h('p','gb:font-mono gb:text-xs gb:whitespace-pre gb:overflow-x-auto',{tabindex:0,role:'group','aria-label':'Samples'},r.samples.replace(/\t/g,'  '))));
    this.body.replaceChildren(...out);
  }
  private modRead(m:ReadMods):Node{
    const t='Base modifications, from MM and ML';
    if(m.why)return section(t,h('p','',undefined,`Not read: ${m.why}`));
    const pr=(b:number)=>b<0?'none':`${(b/256).toFixed(3)} to ${((b+1)/256).toFixed(3)}`;
    return section(t,...m.ent.map(([e,n])=>h('p','',undefined,mono(`${e} ${n}`))),
      table(['Position','Strand','Code','Probability'],m.calls.map(([p,minus,code,b])=>[p<0?'insertion or clip':num(p+1),minus?'-':'+',code,pr(b)])),
      ...(m.total>m.calls.length?[h('p','gb:text-muted',undefined,`First ${m.calls.length} of ${num(m.total)} calls`)]:[]));
  }
  private read(f:DetailFor,r:Res):void{
    const flag=Number(r.flag),span=Number(r.end)-Number(r.start),cigar=String(r.cigar||''),mate=r.mate as {contig:string;pos:number}|null;
    this.subtitle.textContent=`${num(readLength(cigar,span))} bp read, ${flag&16?'minus':'plus'} strand`;
    const words=FLAGS.filter((_,i)=>flag>>i&1).join(', ');
    const rows:[string,string|Node][]=[['Position',where(f.contig,Number(r.start)+1,Number(r.end))],['MAPQ',String(r.mapq)],['CIGAR',cigar||'*'],['Flag',`${words||'none'} (${flag})`],['Mate',mate?this.link(f,mate.contig,mate.pos):'none']];
    const out:Node[]=[dl(rows)];
    if(r.mods)out.push(this.modRead(r.mods as ReadMods));
    if(r.tags)out.push(section(`Tags, as given in ${f.file}`,h('p','gb:font-mono gb:text-xs gb:whitespace-pre-wrap gb:break-all',undefined,String(r.tags))));
    this.body.replaceChildren(...out);
  }
}
