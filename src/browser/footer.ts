import {prepareCanvas} from '../canvas';
import type {Colors} from './colors';
import {h} from './dom';
import {CanvasPainter,drawGlyph,type ColorKey,type LegendItem,type LegendKey} from './painter';
const LABEL:Record<LegendKey,string>={cds:'CDS',utr:'UTR',density:'per bin',fwd:'forward',rev:'reverse','quiet-fwd':'forward','quiet-rev':'reverse','pair-short':'shorter insert','pair-long':'longer insert','pair-rl':'RL orientation','pair-ll':'LL orientation','pair-rr':'RR orientation','pair-other':'mate on another contig','mod-m':'5mC','mod-h':'5hmC','mod-a':'6mA','mod-other':'other modification','mod-low':'under the cutoff','junction-fwd':'junction, plus strand','junction-rev':'junction, minus strand','junction-none':'junction, no strand tag',shared:'shared change',single:'single-read change',seq:'bases',start:'start codon',stop:'stop codon',bases:'mismatch by base',insertion:'insertion',deletion:'deletion',softclip:'soft clip','signal-pos':'mean signal','signal-neg':'below zero',snv:'SNV',mnv:'MNV',ins:'insertion',del:'deletion',sv:'SV',bnd:'BND'};
/** The legend keys of one track, under its name. */
export interface LegendGroup{name:string;keys:LegendItem[];
  /** What the density of this track counts: `features` or `records`. */
  unit?:string;
  /** The summary a signal track draws: `mean`, `max` or `min`. */
  how?:string;
  /** The `fwd` and `rev` keys color by first-of-pair strand: they read `first-of-pair forward` and `first-of-pair reverse`, and list beside those of a track colored by strand. */
  first?:boolean;
  /** A line of text after the keys and values of this track. */
  note?:string}
export interface Footer{el:HTMLElement;
  /** Shows the groups in order. A key is listed once, under the first track that lists it; the `fwd` and `rev` of a `first` group count as keys of their own. Groups that give the same items and colors as the last call leave the nodes in place. */
  legend(groups:LegendGroup[],c:Colors):void;
  /** The pointer position, or nothing. */
  pos(text:string):void;
  /** The longest pointer position of the contig in view, whose width the position keeps with and without text. */
  widest(text:string):void;
  scale(text:string):void;
}
/** The footer of UI spec section 4: legend, pointer position and scale. */
export function footer():Footer{
  const leg=h('div','ak-legend',{role:'group','aria-label':'Legend'}),pos=h('span','gb:inline-flex gb:flex-col gb:text-xs gb:text-muted gb:whitespace-nowrap gb:@max-mid:hidden',{'data-pos':true}),scale=h('span','gb:text-xs gb:text-muted gb:whitespace-nowrap',{'data-scale':true});
  const el=h('div','gb:flex gb:items-center gb:gap-3 gb:bd-t gb:bg-panel gb:px-3 gb:py-[5px] gb:min-h-[26px] gb:rounded-b-lg gb:min-w-0',undefined,leg,pos,scale);
  let last='';
  return {el,pos:t=>{pos.textContent=t;},widest:t=>{if(pos.dataset.max!==t)pos.dataset.max=t;},scale:t=>{scale.textContent=t;},
    legend(groups,c){
      const seen=new Set<string>(),items:[LegendKey|''|'tag',string,string,ColorKey?][]=[];
      for(const g of groups){let first=true;for(const k of g.keys){if(typeof k!=='string'){items.push(['tag',first?g.name:'',k.label,k]);first=false;continue;}const fp=g.first&&(k==='fwd'||k==='rev'),id=fp?'1'+k:k;if(seen.has(id))continue;seen.add(id);items.push([k,first?g.name:'',k==='density'?`${g.unit??'items'} per bin`:k==='signal-pos'&&g.how?`${g.how} signal`:fp?'first-of-pair '+LABEL[k]:LABEL[k]]);first=false;}if(g.note)items.push(['',first?g.name:'',g.note]);}
      const sig=JSON.stringify([items,c]);if(sig===last)return;last=sig;
      leg.replaceChildren(...items.map(([k,name,label,col])=>{
        if(!k)return h('span','',{'data-note':true},...(name?[h('b','',undefined,name)]:[]),label);
        const cv=h('canvas','',{'aria-hidden':'true'}) as HTMLCanvasElement,ctx=prepareCanvas(cv,16,16),p=new CanvasPainter(ctx);
        if(k==='tag'){
          const m=col!.mark==='line'||col!.mark==='ramp'||col!.mark==='dash'?col!.mark:'box',z=col!.color;
          if(m==='line')p.rect(0,7,16,2,z);else if(m==='dash')p.line(0,8.5,16,8.5,z,1,[3,3]);else if(m==='ramp')for(let j=0;j<8;j++)p.rect(j*2,4,2,8,z,(j+1)/8);
          else if(z===c.bg)for(const [a,b,x,y] of [[0.5,4.5,15.5,4.5],[0.5,11.5,15.5,11.5],[0.5,4.5,0.5,11.5],[15.5,4.5,15.5,11.5]])p.line(a,b,x,y,c.softclip,1,[2,2]);else p.rect(0,4,16,8,z);
          return h('span','',{'data-tag':true,'data-mark':m},...(name?[h('b','',undefined,name)]:[]),cv,label);
        }
        drawGlyph(p,k,0,8,c);
        return h('span','',{'data-key':k},...(name?[h('b','',undefined,name)]:[]),cv,label);
      }));
    }};
}
