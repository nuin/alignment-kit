/** The colors of Color by insert size and orientation, by class. */
type Pair=Record<'short'|'long'|'rl'|'ll'|'rr'|'other',string>;
/** The 3 sRGB channels of a 3 or 6 digit hex color; `null` for any other text. */
export const rgb=(c:string)=>{const m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);return m&&(m[1].length<6?m[1].replace(/./g,'$&$&'):m[1]).match(/../g)!.map(x=>parseInt(x,16));};
/** Each color of `p` mixed 25% into `bg`, per sRGB channel; `color-mix()` does it for a color that is not hex. */
const tints=(p:Record<string,string>,bg:string):Record<string,string>=>{
  const b=rgb(bg),o:Record<string,string>={};
  for(const [k,v] of Object.entries(p)){const a=rgb(v);o[k]=a&&b?'#'+a.map((x,i)=>Math.round(.25*x+.75*b[i]).toString(16).padStart(2,'0')).join(''):`color-mix(in srgb,${v} 25%,${bg})`;}
  return o;
};
const PAIR:Pair={short:'#2051d6',long:'#b86e8d',rl:'#2c6600',ll:'#225970',rr:'#a77af5',other:'#cc820a'};
/** Data palette of the painter: one field per `--ak-*` token of UI spec section 5. `band`, `bandAcen` and `bandVar` are the ideogram stains: the `gpos` shade, the centromere, and `gvar` with `stalk`. `tag` holds the 8 tints of Color by Tag (`--ak-tag-1` to `--ak-tag-8`) and `tagOther` the gray body of a value past the 8th, `coverage` mixed 25% into `bg`. `pairBody` is derived: each `pair` color mixed 25% into `bg`, the body of a read of that class. `textXs` and `textSm` are the px of `--ak-text-xs` and `--ak-text-sm`, the canvas label and base letter sizes. */
export interface Colors{ink:string;muted:string;bg:string;panel:string;line:string;lineStrong:string;controlLine:string;accent:string;accentSoft:string;warn:string;base:Record<'A'|'C'|'G'|'T'|'N',string>;strand:{fwd:string;rev:string;fwdEdge:string;revEdge:string};read:{fwd:string;rev:string};pair:Pair;pairBody:Pair;tag:string[];tagOther:string;coverage:string;allele:string;mismatch:string;insertion:string;deletion:string;softclip:string;signal:{pos:string;neg:string};series:string[];variant:Record<'snv'|'mnv'|'ins'|'del'|'sv'|'bnd',string>;gene:string;cds:string;utr:string;selection:string;highlight:string;codon:{start:string;stop:string};band:string;bandAcen:string;bandVar:string;font:string;mono:string;textXs:number;textSm:number}
/** The light values, used for every token the element does not define (jsdom, a page without the stylesheet). @public */
export const LIGHT:Colors={ink:'#243447',muted:'#586b80',bg:'#fff',panel:'#f6f8fb',line:'#d7e0e7',lineStrong:'#bfd0e0',controlLine:'#8091a3',accent:'#2463a6',accentSoft:'#2463a61a',warn:'#8a5200',
  base:{A:'#098474',C:'#1e35c5',G:'#b05a00',T:'#9d001a',N:'#445060'},strand:{fwd:'#d0ddf5',rev:'#e3d1ba',fwdEdge:'#6583b4',revEdge:'#b0764f'},read:{fwd:'#e6ebf2',rev:'#efe9e3'},pair:PAIR,pairBody:tints(PAIR,'#fff') as Pair,tag:['#bfe6ff','#ffd3bb','#c1efc9','#fdd1f8','#f0e2ad','#aaf0f4','#ffcfce','#dcdcff'],tagOther:tints({o:'#7f8ea0'},'#fff').o,
  coverage:'#7f8ea0',allele:'#6d1ebb',mismatch:'#101a24',insertion:'#6d1ebb',deletion:'#243447',softclip:'#8794a5',signal:{pos:'#167f8c',neg:'#b05e18'},series:['#167f8c','#15068a','#ed5f18','#7b2bcf','#7581e6','#53446e','#0a5e14','#482204'],
  variant:{snv:'#0682f8',mnv:'#309f9b',ins:'#6d1ebb',del:'#d07310',sv:'#6b0159',bnd:'#626262'},gene:'#a63d59',cds:'#a63d59',utr:'#c27489',selection:'#2463a6',highlight:'#ffe9a8',codon:{start:'#b9e0f2',stop:'#f5cf8f'},band:'#44566b',bandAcen:'#b4566c',bandVar:'#8b97a6',
  font:'"Alignment Sans","Source Sans 3",system-ui,sans-serif',mono:'ui-monospace,"SF Mono",Menlo,Consolas,monospace',textXs:11,textSm:12};
/** Reads every field from its `--ak-*` token on `el`; an empty property gives the light value, and so does a text size not in px. */
export function readColors(el:HTMLElement):Colors{
  const cs=getComputedStyle(el),g=(t:string,d:string)=>cs.getPropertyValue('--ak-'+t).trim()||el.style.getPropertyValue('--ak-'+t).trim()||d,L=LIGHT,px=(t:string,d:number)=>{const m=/^(\d*\.?\d+)px$/.exec(g(t,''));return m?+m[1]:d;};
  const bg=g('bg',L.bg),cov=g('coverage',L.coverage),pair=Object.fromEntries(Object.entries(L.pair).map(([k,v])=>[k,g('pair-'+k,v)])) as Pair;
  return {ink:g('ink',L.ink),muted:g('muted',L.muted),bg,panel:g('panel',L.panel),line:g('line',L.line),lineStrong:g('line-strong',L.lineStrong),controlLine:g('control-line',L.controlLine),accent:g('accent',L.accent),accentSoft:g('accent-soft',L.accentSoft),warn:g('warn',L.warn),
    base:{A:g('base-a',L.base.A),C:g('base-c',L.base.C),G:g('base-g',L.base.G),T:g('base-t',L.base.T),N:g('base-n',L.base.N)},
    strand:{fwd:g('strand-fwd',L.strand.fwd),rev:g('strand-rev',L.strand.rev),fwdEdge:g('strand-fwd-edge',L.strand.fwdEdge),revEdge:g('strand-rev-edge',L.strand.revEdge)},read:{fwd:g('read-fwd',L.read.fwd),rev:g('read-rev',L.read.rev)},pair,pairBody:tints(pair,bg) as Pair,tag:Array.from({length:8},(_,i)=>g('tag-'+(i+1),L.tag[i])),tagOther:tints({o:cov},bg).o,
    coverage:cov,allele:g('allele',L.allele),mismatch:g('mismatch',L.mismatch),insertion:g('insertion',L.insertion),deletion:g('deletion',L.deletion),softclip:g('softclip',L.softclip),signal:{pos:g('signal-pos',L.signal.pos),neg:g('signal-neg',L.signal.neg)},series:L.series.map((d,k)=>g('series-'+(k+1),d)),
    variant:{snv:g('var-snv',L.variant.snv),mnv:g('var-mnv',L.variant.mnv),ins:g('var-ins',L.variant.ins),del:g('var-del',L.variant.del),sv:g('var-sv',L.variant.sv),bnd:g('var-bnd',L.variant.bnd)},
    gene:g('gene',L.gene),cds:g('cds',L.cds),utr:g('utr',L.utr),selection:g('selection',L.selection),highlight:g('highlight',L.highlight),codon:{start:g('codon-start',L.codon.start),stop:g('codon-stop',L.codon.stop)},band:g('band',L.band),bandAcen:g('band-acen',L.bandAcen),bandVar:g('band-var',L.bandVar),font:g('font',L.font),mono:g('mono',L.mono),textXs:px('text-xs',L.textXs),textSm:px('text-sm',L.textSm)};
}
