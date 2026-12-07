/** Data palette of the painter: one field per `--ak-*` token of UI spec section 5. `textXs` and `textSm` are the px of `--ak-text-xs` and `--ak-text-sm`, the canvas label and base letter sizes. */
export interface Colors{ink:string;muted:string;bg:string;panel:string;line:string;lineStrong:string;controlLine:string;accent:string;accentSoft:string;warn:string;base:Record<'A'|'C'|'G'|'T'|'N',string>;strand:{fwd:string;rev:string;fwdEdge:string;revEdge:string};coverage:string;allele:string;mismatch:string;insertion:string;deletion:string;softclip:string;signal:{pos:string;neg:string};variant:Record<'snv'|'mnv'|'ins'|'del'|'sv'|'bnd',string>;gene:string;cds:string;utr:string;selection:string;highlight:string;codon:{start:string;stop:string};font:string;mono:string;textXs:number;textSm:number}
/** The light values, used for every token the element does not define (jsdom, a page without the stylesheet). @public */
export const LIGHT:Colors={ink:'#243447',muted:'#586b80',bg:'#fff',panel:'#f6f8fb',line:'#d7e0e7',lineStrong:'#bfd0e0',controlLine:'#8091a3',accent:'#2463a6',accentSoft:'#2463a61a',warn:'#8a5200',
  base:{A:'#098474',C:'#1e35c5',G:'#b05a00',T:'#9d001a',N:'#445060'},strand:{fwd:'#d0ddf5',rev:'#e3d1ba',fwdEdge:'#6583b4',revEdge:'#b0764f'},
  coverage:'#7f8ea0',allele:'#6d1ebb',mismatch:'#101a24',insertion:'#6d1ebb',deletion:'#243447',softclip:'#8794a5',signal:{pos:'#167f8c',neg:'#b05e18'},
  variant:{snv:'#0682f8',mnv:'#309f9b',ins:'#6d1ebb',del:'#d07310',sv:'#6b0159',bnd:'#626262'},gene:'#a63d59',cds:'#a63d59',utr:'#c27489',selection:'#2463a6',highlight:'#ffe9a8',codon:{start:'#b9e0f2',stop:'#f5cf8f'},
  font:'"Alignment Sans","Source Sans 3",system-ui,sans-serif',mono:'ui-monospace,"SF Mono",Menlo,Consolas,monospace',textXs:11,textSm:12};
/** Reads every field from its `--ak-*` token on `el`; an empty property gives the light value, and so does a text size not in px. */
export function readColors(el:HTMLElement):Colors{
  const cs=getComputedStyle(el),g=(t:string,d:string)=>cs.getPropertyValue('--ak-'+t).trim()||el.style.getPropertyValue('--ak-'+t).trim()||d,L=LIGHT,px=(t:string,d:number)=>{const m=/^(\d*\.?\d+)px$/.exec(g(t,''));return m?+m[1]:d;};
  return {ink:g('ink',L.ink),muted:g('muted',L.muted),bg:g('bg',L.bg),panel:g('panel',L.panel),line:g('line',L.line),lineStrong:g('line-strong',L.lineStrong),controlLine:g('control-line',L.controlLine),accent:g('accent',L.accent),accentSoft:g('accent-soft',L.accentSoft),warn:g('warn',L.warn),
    base:{A:g('base-a',L.base.A),C:g('base-c',L.base.C),G:g('base-g',L.base.G),T:g('base-t',L.base.T),N:g('base-n',L.base.N)},
    strand:{fwd:g('strand-fwd',L.strand.fwd),rev:g('strand-rev',L.strand.rev),fwdEdge:g('strand-fwd-edge',L.strand.fwdEdge),revEdge:g('strand-rev-edge',L.strand.revEdge)},
    coverage:g('coverage',L.coverage),allele:g('allele',L.allele),mismatch:g('mismatch',L.mismatch),insertion:g('insertion',L.insertion),deletion:g('deletion',L.deletion),softclip:g('softclip',L.softclip),signal:{pos:g('signal-pos',L.signal.pos),neg:g('signal-neg',L.signal.neg)},
    variant:{snv:g('var-snv',L.variant.snv),mnv:g('var-mnv',L.variant.mnv),ins:g('var-ins',L.variant.ins),del:g('var-del',L.variant.del),sv:g('var-sv',L.variant.sv),bnd:g('var-bnd',L.variant.bnd)},
    gene:g('gene',L.gene),cds:g('cds',L.cds),utr:g('utr',L.utr),selection:g('selection',L.selection),highlight:g('highlight',L.highlight),codon:{start:g('codon-start',L.codon.start),stop:g('codon-stop',L.codon.stop)},font:g('font',L.font),mono:g('mono',L.mono),textXs:px('text-xs',L.textXs),textSm:px('text-sm',L.textSm)};
}
