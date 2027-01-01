import type {ReadBatch} from '../../formats/bam';
import {tagText} from '../../formats/tags';
import {normContig} from '../../genome/contigs';
import {rgb,type Colors} from '../colors';
import {readName} from '../host-util';
import {pairClass} from '../data/pairs';
import type {AlignmentData,Coverage,GroupKind,ReadGroup,TrackData} from '../data/types';
import type {Drawn,DrawOpts,Hit,LegendKey,Painter,ViewWindow} from '../painter';
import {drawMarks,drawStrip,modView} from './mods';
import {rowFit} from './rowfit';
import {BASES,ring,scaleLabel} from './util';
const TOP=48,CB=40,CH=34,JB=40;
/** The legend keys of the junction band: all 3 whenever it shows, whatever strands the window holds. */
export const JKEYS=['junction-fwd','junction-rev','junction-none'] as const;
/** The line width and the height in px of the arc of a junction with `n` reads, where `max` is the largest count of the window: 1 and 10 for 1 read, 4 and 36 for the largest, by the log of the count. */
export const arc=(n:number,max:number)=>{const t=Math.log(n)/Math.log(Math.max(2,max));return {w:1+3*t,h:10+26*t};};
/** True when an alignment track shows its junction band: with `junctions: 'on'`, and without the option when the data holds a junction. The answer follows the fetched window, so a pan inside it keeps the band. */
export const bandOn=(o:{junctions?:'on'|'off'},d?:TrackData):boolean=>o.junctions==='on'||o.junctions!=='off'&&d?.type==='alignment'&&d.junctions.start.length>0;
/** The label of a group: `T: 9 reads`, `+3 insertion: 5 reads`, `14 bp deletion: 6 reads`, `reference C: 11 reads`, `other: 1 read`. `ref` is the reference base letter. Where downsampling dropped reads the count reads `9 of 36 reads`. */
export function groupLabel(g:ReadGroup,kind:GroupKind,ref?:string):string{
  const name=g.kind==='other'?'other':g.kind==='ref'?ref?`reference ${ref}`:'reference':kind==='base'?BASES[g.key]:kind==='ins'?`+${g.key} insertion`:`${g.key} bp deletion`;
  return `${name}: ${count(g)}`;
}
const count=(g:ReadGroup)=>g.n===g.total?`${g.n} read${g.n===1?'':'s'}`:`${g.n} of ${g.total} reads`;
const cut=(v:string)=>v.length>32?v.slice(0,31)+'\u2026':v;
/** The label of a group of a tag grouping: `HP 1: 214 reads`, `no HP: 3 reads`; where downsampling dropped reads, `HP 1: 90 of 214 reads`. */
export const tagLabel=(g:ReadGroup,tag:string):string=>`${g.kind==='none'?`no ${tag}`:g.kind==='other'?'other values':`${tag} ${cut(g.value!)}`}: ${count(g)}`;
/** The values of tag `tag` among the reads `keep`, the one with the most reads first and ties in text order. A `B` array has no value. */
export function rankTags(b:ReadBatch,keep:Uint32Array,tag:string):string[]{
  const m=new Map<string,number>();for(const i of keep){const v=tagText(b.tags,b.tagOff[i],b.tagOff[i+1],tag);if(v!==undefined)m.set(v,(m.get(v)??0)+1);}
  return [...m].sort((x,y)=>y[1]-x[1]||(x[0]<y[0]?-1:x[0]>y[0]?1:0)).map(x=>x[0]);
}
const RANKS=new WeakMap<AlignmentData,Map<string,string[]>>();
/** `rankTags` over the `keep` of the data, or over every read without it, kept for the life of the data. */
const ranked=(d:AlignmentData,tag:string):string[]=>{
  let m=RANKS.get(d);if(!m)RANKS.set(d,m=new Map());let r=m.get(tag);
  if(!r)m.set(tag,r=rankTags(d.batch,d.keep??Uint32Array.from({length:d.batch.n},(_,i)=>i),tag));return r;
};
/** The most read links one track draws per frame. */
export const LINK_MAX=500;
/** The link candidates of one rank, sorted by `(ctg, pos, k)`: `k` is the index into `layout.idx`, `ctg` indexes `LinkIdx.cn`, `pos` is the 0-based target position and `sa` is 1 for an SA segment, 0 for a mate. */
interface Cand{k:Uint32Array;ctg:Uint16Array;pos:Int32Array;sa:Uint8Array}
/** `rank[0]` to `rank[2]` hold the cross-contig mates and SA segments, the same-contig mates without 0x2, and the other mates. `cn` lists the distinct normalized target names in string order; `nm` is the names the index was built with. */
interface LinkIdx{cn:string[];rank:[Cand,Cand,Cand];nm:readonly string[]|undefined}
const LX=new WeakMap<AlignmentData,LinkIdx>();
/** The read-link candidates of the laid-out reads of `d`, built once per data and per `names` (the BAM contig names, which index `mateRef`). Without `names` no mate is a candidate. */
export function linkIndex(d:AlignmentData,names:readonly string[]|undefined):LinkIdx{
  const h=LX.get(d);if(h&&h.nm===names)return h;
  const L=d.layout,b=d.batch,at=new Int32Array(b.n).fill(-1),tn=names&&d.tid>=0?names[d.tid]:undefined,rs:{k:number;c:string;p:number;sa:number}[][]=[[],[],[]];
  for(let k=0;k<L.idx.length;k++)if(L.row[k]>=0&&L.row[k]<L.rows)at[L.idx[k]]=k;
  for(let k=0;k<L.idx.length;k++){
    const i=L.idx[k];if(at[i]!==k)continue;const f=b.flag[i],mn=names?.[b.mateRef[i]];
    if(f&1&&!(f&0xd08)&&b.mateRef[i]>=0&&mn!==undefined)rs[tn!==undefined&&normContig(mn)===normContig(tn)?f&2?2:1:0].push({k,c:normContig(mn),p:b.matePos[i],sa:0});
  }
  const s=d.sa;if(s)for(let j=0;j<s.read.length;j++){const i=s.read[j],k=at[i];if(k>=0&&!(b.flag[i]&0x100))rs[0].push({k,c:normContig(s.names[s.ctg[j]]),p:s.pos[j],sa:1});}
  const cn=[...new Set(rs.flat().map(x=>x.c))].sort(),ix=new Map(cn.map((c,i)=>[c,i]));
  const pack=(a:typeof rs[0]):Cand=>{const o=a.map(x=>({...x,g:ix.get(x.c)!})).sort((x,y)=>x.g-y.g||x.p-y.p||x.k-y.k);return {k:Uint32Array.from(o,x=>x.k),ctg:Uint16Array.from(o,x=>x.g),pos:Int32Array.from(o,x=>x.p),sa:Uint8Array.from(o,x=>x.sa)};};
  const r:LinkIdx={cn,rank:[pack(rs[0]),pack(rs[1]),pack(rs[2])],nm:names};LX.set(d,r);return r;
}
/** The legend of Color by Tag: the 8 top values with their tints, `other values` when there are more, and `no <tag>`, which draws as a dashed outline. */
export function tagKey(d:AlignmentData,tag:string,c:Colors):{label:string;color:string}[]{
  const r=ranked(d,tag);return [...r.slice(0,8).map((v,i)=>({label:cut(v),color:c.tag[i]})),...(r.length>8?[{label:'other values',color:c.tagOther}]:[]),{label:`no ${tag}`,color:c.bg}];
}
/** The quality factor of a base: 1 at 255 (QUAL `*`), else (q minus 5) over 15 held between 0.2 and 1. */
export const qf=(q:number):number=>q===255?1:Math.min(1,Math.max(0.2,(q-5)/15));
/** The opacity of a mismatch mark: 1 for a shared one and 0.3 for another; with `on` that times `qf(q)`, to at least 0.6 shared and 0.1 other. */
export const markAlpha=(sh:boolean,q:number,on:boolean):number=>{const a=sh?1:0.3;return on?Math.max(sh?0.6:0.1,a*qf(q)):a;};
const lum=(v:number[])=>{const [r,g,b]=v.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;},LET=new Map<string,string>();
/** A color as 3 channels: hex of 3 or 6 digits, or `rgb(r g b)`, `rgb(r, g, b)` and their `rgba` forms, whose alpha is ignored; anything else is `undefined`. */
const chans=(v:string):number[]|undefined=>rgb(v)??(/^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.exec(v.trim())?.slice(1,4).map(x=>Math.min(255,+x)));
/**
 * The color of the 9 px letter of a base tile in `tile` at opacity `al` over a read body in `body`. A tile at 1 has its letter in `c.bg`. Below 1 the tile is mixed over the body per sRGB channel, rounded to 8 bits, and the letter takes the one of `c.ink` and `c.bg` with the higher WCAG contrast against the mix, with no lowest ratio: a faded tile keeps its letter. The answer is measured from the given colors, so a themed host gets its own. A color that is not hex or `rgb()` cannot be measured and gives `c.ink`.
 */
export function letter(tile:string,al:number,body:string,c:{ink:string;bg:string}):string{
  if(al===1)return c.bg;
  const key=[tile,al,body,c.ink,c.bg].join('|'),h=LET.get(key);if(h!==undefined)return h;
  const t=chans(tile),b=chans(body),i=chans(c.ink),g=chans(c.bg);let out=c.ink;
  if(t&&b&&i&&g){const l=lum(t.map((x,k)=>Math.round(al*x+(1-al)*b[k]))),r=(v:number[])=>{const y=lum(v);return (Math.max(l,y)+.05)/(Math.min(l,y)+.05);};if(r(g)>r(i))out=c.bg;}
  if(LET.size>=512)LET.clear();LET.set(key,out);return out;
}
/** The counts of column `j` of a coverage, for the pointer readout. */
export const countsText=(c:Coverage,j:number):string=>`depth ${c.depth[j]}, A ${c.counts[4*j]}, C ${c.counts[4*j+1]}, G ${c.counts[4*j+2]}, T ${c.counts[4*j+3]}, ins ${c.ins[j]}, del ${c.del[j]}`;
/** The change a shared column draws and a click picks: a base, then an insertion, then a deletion. `n` is its read count and `of` the reads it is a share of. */
export function changeAt(cov:Coverage,j:number):{kind:GroupKind;base:number;n:number;of:number}|undefined{
  const m=cov.shared[j];if(!m)return undefined;
  if(m&15){let base=0,n=0;for(let b=1;b<5;b++)if(m>>b-1&1&&cov.counts[4*j+b-1]>n){n=cov.counts[4*j+b-1];base=b;}return {kind:'base',base,n,of:cov.depth[j]+cov.del[j]};}
  const k=j?j-1:0;return m&16?{kind:'ins',base:0,n:cov.ins[j],of:cov.depth[k]+cov.del[k]}:{kind:'del',base:0,n:cov.del[j],of:cov.depth[j]+cov.del[j]};
}
/** The deepest coverage of `d` in the window, at least 1. */
export function maxDepth(d:AlignmentData,v:ViewWindow):number{
  const c=d.cov;let m=1;for(let i=Math.max(0,Math.floor(v.start-c.start)),z=Math.min(c.depth.length,Math.ceil(v.end-c.start));i<z;i++)if(c.depth[i]>m)m=c.depth[i];return m;
}
/**
 * Coverage over reads. Rows follow `readHeight`: Auto fills the track, and the fixed 10, 4 and 1 keep pitches of 12, 5 and 1 px.
 *
 * Reads draw quiet, in the `read` tints, unless `colorBy` says otherwise, with a cap at the 3' end, 1.5 px or the read's width if narrower, in rows of 4 and 10 px; a read with MAPQ 0 is hollow. A change that `cov.shared` marks draws at full color, at least 2 px wide, over a band the height of the read area, with a 3 px bar in the coverage; any other mark draws 1 px wide at 0.3. From 7 px per base tiles keep their size. A tile at 1 has its letter in `bg`; a weaker one has the letter `letter` gives against the body of its read (the fill, or `bg` for a hollow or dashed read): the better of `ink` and `bg`, always drawn.
 *
 * With `colorBy: 'pairs'` a read of a pair class other than quiet has its body in the `pairBody` tint and its cap in the `pair` color. A layout with pairs joins 2 mates by a 1 px line at the middle of the row, and a read with a stub gets 6 px of line from its edge; both are in `lineStrong`, or the `pair` color of the class. The mate of the selected read gets an outline in `accent`.
 *
 * With `colorBy: 'firstOfPair'` the strand tints follow the strand of the first mate: the read's own strand, flipped for a second mate (0x80). The cap stays at the read's own 3' end.
 *
 * When `bandOn`, a band of 40 px sits between the coverage and the reads, in `Coverage only` too, and the reads start 40 px lower. Each junction is an arc of 16 segments from its start to its end, sized by `arc` against the largest count of the data, in `strand.fwdEdge` for `+`, `strand.revEdge` for `-` and `muted` without a strand. An arc of 24 px or wider has its count at its top.
 *
 * With `colorBy: 'modifications'` the band and the reads start 18 px lower, and with calls in the data a 14 px strip at y 44 shows the share of called bases at or above the cutoff (`drawStrip`); its hit `m` comes after the shared-run hits.
 *
 * Hits: `c` over the coverage area, then the reads, then `@<0-based position>:<b|i|d>` over each shared column, at least 9 px wide; under 3 px per base a run of columns with one change is one hit, at its column with the most reads. The hit of a shared column is looked up before the reads, so a click on a read inside it groups the reads; the read opens from a click outside it. Last come the hits `j<index in junctions>` of the arcs, the widest arc first, so the narrower of 2 arcs is found first from the end: one box of 9 px or wider for an arc under 16 px, else a box around each segment, 3 px each side of the line.
 */
export function drawAlignment(p:Painter,d:AlignmentData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const W=v.width,s=W/(v.end-v.start),x=(q:number)=>(q-v.start)*s,cov=d.cov,n=cov.depth.length,used=new Set<LegendKey>(),dens=o.mode==='density',font=`${c.textXs}px ${c.font}`,late:Hit[]=[];
  if(d.zoom)return;
  const md=o.colorBy==='modifications',mdw={...modView(o),c,used},jb=bandOn(o,d)?JB:0,rt=TOP+(md?18:0)+jb;
  const hue=(kind:GroupKind,base:number)=>kind==='base'?c.base[BASES[base] as 'A']:kind==='ins'?c.insertion:c.deletion,shAt=(pos:number)=>{const j=pos-cov.start;return j>=0&&j<n?cov.shared[j]:0;};
  if(n){
    const mx=o.depthMax??maxDepth(d,v),i0=Math.max(0,Math.floor(v.start-cov.start)),i1=Math.min(n,Math.ceil(v.end-cov.start));
    const cols=s>=1?(i1-i0):Math.ceil(W),top:number[]=[];
    for(let k=0;k<cols;k++){
      let dep=0,xl:number,xr:number;
      if(s>=1){dep=cov.depth[i0+k];xl=x(cov.start+i0+k);xr=xl+s;}
      else{const a=Math.max(i0,Math.floor(v.start-cov.start+k/s)),b=Math.min(i1,Math.max(a+1,Math.ceil(v.start-cov.start+(k+1)/s)));for(let i=a;i<b;i++)if(cov.depth[i]>dep)dep=cov.depth[i];xl=k;xr=k+1;}
      const y=CB-dep/mx*CH;top.push(xl,y,xr,y);
    }
    if(top.length){p.path([top[0],CB,...top,top[top.length-2],CB],null,c.coverage,0.3);p.path(top,c.coverage,null,1,1.25);}
    r.hits.push({x:0,y:0,w:W,h:CB+4,key:'c'});
    // Shared columns: a bar each, and a band and a hit per run. A run is one column from 3 px per base.
    let lastPx=-1,run:{a:number;z:number;kind:GroupKind;col:string;at:number;n:number}|undefined;const bw=3;
    const end=()=>{
      const q=run;run=undefined;if(!q||dens)return;const off=q.kind==='ins'?s/2:0,xa=x(cov.start+q.a)-off,w=(q.z-q.a)*s,mid=xa+w/2,b=Math.max(w,3),hw=Math.max(w,9);
      p.rect(mid-b/2,rt,b,h-rt,q.col,0.12);late.push({x:mid-hw/2,y:0,w:hw,h,key:`@${cov.start+q.at}:${q.kind[0]}`});
    };
    for(let i=i0;i<i1;i++){
      const g=changeAt(cov,i);if(!g){end();continue;}
      const col=hue(g.kind,g.base),xl=x(cov.start+i+(g.kind==='ins'?0:0.5))-bw/2;used.add('shared');
      if(run&&(s>=3||run.kind!==g.kind||run.col!==col))end();
      if(!run)run={a:i,z:i+1,kind:g.kind,col,at:i,n:g.n};else{run.z=i+1;if(g.n>run.n){run.n=g.n;run.at=i;}}
      if(s<1&&Math.floor(xl)===lastPx)continue;lastPx=Math.floor(xl);
      const tot=Math.min(CH,g.of/mx*CH),hh=tot*Math.min(1,g.n/g.of);p.rect(xl,CB-tot,bw,tot-hh,c.coverage);p.rect(xl,CB-hh,bw,hh,col);
    }
    end();
    p.line(0,CB+0.5,W,CB+0.5,c.line);if(md&&d.mods)drawStrip(p,d,v,h,mdw);let lx=scaleLabel(p,0,mx,c)+2;
    // Size labels of shared insertions and deletion runs, under 7 px per base.
    if(s<7){
      const tag=(t:string,X:number)=>{const tw=p.measure(t,font)+6,xa=Math.max(X-tw/2,lx);if(xa>X+tw/2||X<0||X>W)return;lx=xa+tw+2;p.rect(xa,0,tw,c.textXs+3,c.bg);p.text(t,xa+tw/2,c.textXs,{fill:c.ink,font,align:'center'});};
      let a=i0;while(a>0&&cov.shared[a]&32&&cov.shared[a-1]&32)a--;
      for(let i=a;i<i1;i++){
        const m=cov.shared[i];
        if(m&16&&i>=i0){const k=cov.insAt.indexOf(i);if(k>=0)tag(`+${cov.insLen[k]}`,x(cov.start+i));}
        if(m&32&&!(i&&cov.shared[i-1]&32)){let z=i+1;while(z<n&&cov.shared[z]&32)z++;tag(`${z-i} bp`,x(cov.start+(i+z)/2));}
      }
    }
  }
  if(!dens){
    const L=d.layout,b=d.batch,rows=L.rows,avail=Math.max(0,h-rt-6),{px,pitch,fit,hidden}=rowFit(rows,avail,o.readHeight),gap=(pitch-px)/2;
    r.hidden=hidden;r.rg={rt,pitch,px,fit};
    const y=(row:number)=>rt+row*pitch,show=(k:number)=>L.row[k]>=0&&L.row[k]<fit&&L.row[k]<rows;
    const tg=o.colorBy==='tag'&&o.colorTag?o.colorTag:undefined,rk=tg?new Map(ranked(d,tg).map((v,i)=>[v,i])):undefined,mq=o.colorBy==='mapq',fp=o.colorBy==='firstOfPair',st=o.colorBy==='strand'||fp,sc=o.softClips===true,qs=o.quality!==false,M=L.mate,S=L.stub,bod:string[]=[];let sel:number[]|undefined,mt:number[]|undefined;
    // The pair class of each read under Color by insert size and orientation.
    const pc=o.colorBy==='pairs'?Array.from(L.idx,i=>pairClass(b,i,d.tid,o.insert)):undefined;
    // The groups of an allele grouping whose column is in view: a band over the rows of each, 120 px each side of the column.
    const G=L.groups,gk=L.groupKind??'base',GX=G&&L.groupAt!==undefined?x(L.groupAt+(gk==='ins'?0:0.5)):-1,gs=G&&GX>=0&&GX<=W?G.filter(g=>g.rows&&g.row<fit):[];
    for(const g of gs){
      const yy=y(g.row)-gap,hh=Math.min(g.rows,fit-g.row)*pitch;
      if(g.kind==='alt')p.rect(GX-120,yy,240,hh,hue(gk,g.key),0.08);else if(g.kind==='ref')p.rect(GX-120,yy,240,hh,c.accentSoft);
    }
    // The line of each pair, from the end of one mate to the start of the other, and the stub of a read whose mate is not joined.
    if(M&&S)for(let k=0;k<L.idx.length;k++){
      if(!show(k))continue;const i=L.idx[k],m=M[k],yy=y(L.row[k])+px/2,cl=pc?pc[k]:'quiet',col=cl==='quiet'?c.lineStrong:c.pair[cl];
      if(m>k){const a=x(Math.min(b.end[i],b.end[L.idx[m]])),z=x(Math.max(b.start[i],b.start[L.idx[m]]));if(z>a&&z>=0&&a<=W)p.line(a,yy,z,yy,col);}
      else if(S[k]){const xa=x(b.start[i]),e=S[k]<0?xa:xa+Math.max(x(b.end[i])-xa,1);if(e>=-6&&e<=W+6)p.line(S[k]<0?e-6:e,yy,S[k]<0?e:e+6,yy,col);}
    }
    for(let k=0;k<L.idx.length;k++){
      if(!show(k))continue;
      const i=L.idx[k],xa=x(b.start[i]),xb=x(b.end[i]);if(xb<0||xa>W)continue;
      const re=(b.flag[i]&16)!==0,tr=fp&&b.flag[i]&128?!re:re,yy=y(L.row[k]),w=Math.max(xb-xa,1),q=b.mapq[i],box=[xa+0.5,yy+0.5,xa+w-0.5,yy+0.5,xa+w-0.5,yy+px-0.5,xa+0.5,yy+px-0.5];
      if(mq){
        if(q>=20)p.rect(xa,yy,w,px,bod[k]=c.strand.fwd);
        else if(px<4)p.rect(xa,yy,w,px,q?c.strand.fwdEdge:c.softclip);
        else p.path(box,q?c.strand.fwdEdge:c.softclip,c.bg,1,1);
      }else{
        // MAPQ 0 is hollow; the 3' end is a cap in the edge color, or in the color of the pair class.
        const cl=pc?pc[k]:'quiet';
        // A read without the tag draws a dashed outline, or at 4 px and under a half-strength body.
        const tv=rk&&tagText(b.tags,b.tagOff[i],b.tagOff[i+1],tg!);
        if(q&&rk&&tv===undefined){
          if(px<4)p.rect(xa,yy,w,px,re?c.read.rev:c.read.fwd,0.5);
          else for(const [x1,y1,x2,y2] of [[xa+0.5,yy+0.5,xa+w-0.5,yy+0.5],[xa+0.5,yy+px-0.5,xa+w-0.5,yy+px-0.5],[xa+0.5,yy+0.5,xa+0.5,yy+px-0.5],[xa+w-0.5,yy+0.5,xa+w-0.5,yy+px-0.5]])p.line(x1,y1,x2,y2,c.softclip,1,[2,2]);
        }else if(q)p.rect(xa,yy,w,px,bod[k]=tv!==undefined?c.tag[rk!.get(tv)??8]??c.tagOther:cl!=='quiet'?c.pairBody[cl]:st?tr?c.strand.rev:c.strand.fwd:re?c.read.rev:c.read.fwd);else if(px<4)p.rect(xa,yy,w,px,c.softclip);else p.path(box,c.softclip,c.bg,1,1);
        if(px>=4){const cw=Math.min(1.5,w);p.rect(re?xa:xa+w-cw,yy,cw,px,cl!=='quiet'?c.pair[cl]:tr?c.strand.revEdge:c.strand.fwdEdge);}
        used.add(cl!=='quiet'?`pair-${cl}`:st?tr?'rev':'fwd':re?'quiet-rev':'quiet-fwd');
      }
      if(md&&d.mods)drawMarks(p,d,v,{i,y:yy,h:px},mdw);
      r.hits.push({x:xa,y:yy,w,h:px,key:String(i)});if(o.selected===String(i))sel=[xa,yy,w];else if(o.mate===String(i))mt=[xa,yy,w];
    }
    if(mt){const [a,t,w]=mt,z=a+w+2,u=t+px+2;p.path([a-2,t-2,z,t-2,z,u,a-2,u,a-2,t-2],c.accent,null,1,1.5);}
    if(sel)ring(p,sel[0]-3,sel[1]-3,sel[2]+6,px+6,c);
    if(sc)for(let j=0;j<L.clip.read.length;j++){
      const k=L.clip.read[j];if(!show(k))continue;const xa=x(L.clip.pos[j]),w=L.clip.len[j]*s;if(xa+w<0||xa>W)continue;
      p.rect(xa,y(L.row[k]),Math.max(w,1),px,c.softclip,0.6);used.add('softclip');
    }
    // Under 1 px per base one cell per row and pixel: bits 8 and up hold its shared bases, the low bits the others.
    const cells=new Map<number,number>(),cq=new Map<number,number>();
    for(let j=0;j<(md?0:L.mm.read.length);j++){
      const k=L.mm.read[j];if(!show(k))continue;const xa=x(L.mm.pos[j]);if(xa+s<0||xa>W)continue;
      const yy=y(L.row[k]),base=L.mm.base[j],col=c.base[BASES[base] as 'A'],sh=base<5&&(shAt(L.mm.pos[j])>>base-1&1)===1,al=markAlpha(sh,L.mm.q[j],qs);used.add(sh?'shared':'single');
      if(s>=7){p.rect(xa+0.5,yy,s-1,px,col,al);if(px>=10)p.text(BASES[base],xa+s/2,yy+px-1.8,{fill:letter(col,al,bod[k]??c.bg,c),font:`600 9px ${c.mono}`,align:'center'});}
      else if(s>=1){if(sh)p.rect(xa,yy,Math.max(s,2),px,col,al);else p.rect(xa,yy,1,px,col,al);}
      else{const key=L.row[k]*65536+Math.min(65535,Math.max(0,Math.floor(xa))),k2=key*2+(sh?1:0),q0=cq.get(k2);cells.set(key,(cells.get(key)??0)|1<<base+(sh?8:0));if(q0===undefined||qf(L.mm.q[j])<qf(q0))cq.set(k2,L.mm.q[j]);}
    }
    for(const [key,m] of cells){
      const row=Math.floor(key/65536),X=key-row*65536,hi=m>>8,k=hi||m;
      p.rect(X,y(row),hi?2:1,px,c.base[BASES[31-Math.clz32(k&-k)] as 'A'],markAlpha(hi>0,cq.get(key*2+(hi?1:0))!,qs));
    }
    const dm=L.del,va=Math.floor(v.start),vz=Math.ceil(v.end);
    for(let j=0;j<dm.read.length;j++){
      const k=dm.read[j];if(!show(k))continue;const xa=x(dm.pos[j]),w=dm.len[j]*s;if(xa+w<0||xa>W)continue;
      const yy=y(L.row[k]),z=Math.min(dm.pos[j]+dm.len[j],vz);
      p.rect(xa,yy-(px>=4?0.5:0),w,px+(px>=4?1:0),c.bg);
      // The line is shared or not column by column.
      for(let a=Math.max(dm.pos[j],va);a<z;){
        const sh=shAt(a)&32,lh=sh||s>=7?Math.min(2,px):1;let e=a+1;while(e<z&&(shAt(e)&32)===sh)e++;
        p.rect(x(a),yy+(px-lh)/2,(e-a)*s,lh,c.deletion,sh?1:0.3);a=e;
      }
      if(w>=12&&px>=10){const t=String(dm.len[j]),tw=p.measure(t,font)+4;p.rect(xa+w/2-tw/2,yy,tw,px,c.bg);p.text(t,xa+w/2,yy+px-1,{fill:c.ink,font,align:'center'});}
      used.add('deletion');
    }
    const sk=L.skip;
    if(sk)for(let j=0;j<sk.read.length;j++){
      const k=sk.read[j];if(!show(k))continue;const xa=x(sk.pos[j]),w=sk.len[j]*s;if(xa+w<0||xa>W)continue;
      const yy=y(L.row[k]);p.rect(xa,yy,w,px,c.bg);p.rect(xa,yy+(px-1)/2,w,1,c.controlLine);
    }
    const im=L.ins;
    for(let j=0;j<im.read.length;j++){
      const k=im.read[j];if(!show(k))continue;const X=x(im.pos[j]);if(X<-4||X>W+4)continue;const yy=y(L.row[k]),sh=shAt(im.pos[j])&16,a=sh?1:0.3;
      if(px===10&&s>=7){p.rect(X-1,yy-1,2,px+2,c.insertion,a);p.rect(X-3.5,yy-1,7,2,c.insertion,a);p.rect(X-3.5,yy+px-1,7,2,c.insertion,a);}
      else if(sh)p.rect(X-1,yy,2,px,c.insertion);else p.rect(X-0.5,yy,1,px,c.insertion,0.3);
      used.add('insertion');
    }
    // A hairline under each group and its label at the column, each label below the last.
    let bl=0;
    for(const g of gs){
      const yy=y(g.row)-gap,ly=yy+Math.min(g.rows,fit-g.row)*pitch+0.5,t=groupLabel(g,gk,g.kind==='ref'&&g.key?BASES[g.key]:undefined),tw=p.measure(t,font)+6,xa=GX+6+tw>W?GX-6-tw:GX+6;
      p.line(GX-120,ly,GX+120,ly,c.line);bl=Math.max(yy+gap+px-1,bl+c.textXs+3);
      p.rect(xa,bl-c.textXs+1,tw,c.textXs+2,c.bg);p.text(t,xa+3,bl,{fill:c.ink,font});
    }
    // The label of each group of a tag grouping at the left edge, and a hairline under it.
    if(L.groupTag&&L.groups)for(const g of L.groups){
      if(!g.rows||g.row>=fit)continue;const yy=y(g.row)-gap,t=tagLabel(g,L.groupTag),tw=p.measure(t,font)+6,by=Math.max(y(g.row)+px-1,yy+c.textXs);
      p.line(0,yy+Math.min(g.rows,fit-g.row)*pitch+0.5,W,yy+Math.min(g.rows,fit-g.row)*pitch+0.5,c.line);p.rect(1,by-c.textXs+1,tw,c.textXs+2,c.bg);p.text(t,4,by,{fill:c.ink,font});
    }
    for(const x of late)r.hits.push(x);
  }
  if(md&&d.mods)r.hits.push({x:0,y:44,w:W,h:14,key:'m'});
  if(jb){
    // The widest arc first, and the labels over every arc.
    const J=d.junctions,yb=rt-4,ord=Array.from(J.start,(_,i)=>i).sort((a,z)=>J.end[z]-J.start[z]-J.end[a]+J.start[a]||a-z),lab:[string,number,number][]=[];let mx=o.arcMax??1;
    if(o.arcMax===undefined)for(const n of J.count)if(n>mx)mx=n;
    p.line(0,yb+0.5,W,yb+0.5,c.line);
    for(const i of ord){
      const xa=x(J.start[i]),w=(J.end[i]-J.start[i])*s;if(xa+w<0||xa>W)continue;
      const g=arc(J.count[i],mx),pts:number[]=[],key='j'+i;
      for(let k=0;k<17;k++)pts.push(xa+w*k/16,yb-g.h*k*(16-k)/64);
      p.path(pts,J.strand[i]===1?c.strand.fwdEdge:J.strand[i]===2?c.strand.revEdge:c.muted,null,1,g.w);
      if(w<16){const hw=Math.max(w,9);r.hits.push({x:xa+w/2-hw/2,y:yb-g.h-3,w:hw,h:g.h+6,key});}
      // At most 8 boxes, each over 2 of the 16 segments.
      else for(let k=0;k<32;k+=4){const x0=pts[k]-3,hw=pts[k+4]-pts[k]+6,y0=Math.min(pts[k+1],pts[k+3],pts[k+5]),y1=Math.max(pts[k+1],pts[k+3],pts[k+5]);if(x0+hw>=0&&x0<=W)r.hits.push({x:x0,y:y0-3,w:hw,h:y1-y0+6,key});}
      // The count sits at the middle of the part of the arc in view.
      const va=Math.max(xa,0),vz=Math.min(xa+w,W),t=(va+vz)/2;
      if(vz-va>=24)lab.push([String(J.count[i]),t,yb-g.h*4*((t-xa)/w)*(1-(t-xa)/w)]);
    }
    for(const [t,x0,Y] of lab){const tw=p.measure(t,font)+4,X=Math.min(Math.max(x0,tw/2),W-tw/2),by=Y+c.textXs/2-1;p.rect(X-tw/2,by-c.textXs+1,tw,c.textXs+2,c.bg);p.text(t,X,by,{fill:c.ink,font,align:'center'});}
  }
  for(const k of ['fwd','rev','quiet-fwd','quiet-rev','pair-short','pair-long','pair-rl','pair-ll','pair-rr','pair-other','mod-m','mod-h','mod-a','mod-other','mod-low','shared','single','insertion','deletion','softclip'] as const)if(used.has(k))r.legend.push(k);
  if(jb)r.legend.push(...JKEYS);
}
/** One alignment column for the read links: its data, its view, its left edge in track px and the row geometry it drew. */
export interface LinkCol{d:AlignmentData;v:ViewWindow;left:number;rg:NonNullable<Drawn['rg']>}
const SX=new WeakMap<AlignmentData,Map<number,number[]>>();
/** The layout indexes of the laid-out reads of `d` by their batch start. */
const startsOf=(d:AlignmentData):Map<number,number[]>=>{
  let m=SX.get(d);if(m)return m;m=new Map();const L=d.layout;
  for(let k=0;k<L.idx.length;k++){if(L.row[k]<0||L.row[k]>=L.rows)continue;const s=d.batch.start[L.idx[k]],a=m.get(s);a?a.push(k):m.set(s,[k]);}
  SX.set(d,m);return m;
};
const lb=(q:Cand,ci:number,x:number)=>{let a=0,z=q.k.length;while(a<z){const m=a+z>>1;if(q.ctg[m]<ci||q.ctg[m]===ci&&q.pos[m]<x)a=m+1;else z=m;}return a;};
const PM=new WeakMap<LinkIdx,WeakMap<AlignmentData,Int32Array>[]>();
/** The target of each candidate of rank `r` of `x` in the data `t`, as a layout index of `t`, filled as `mateLinks` looks it up: -2 before, -1 when no laid-out read of `t` is the target. It holds for the life of the index and of `t`. */
const memo=(x:LinkIdx,r:number,t:AlignmentData):Int32Array=>{let a=PM.get(x);if(!a)PM.set(x,a=[new WeakMap(),new WeakMap(),new WeakMap()]);let m=a[r].get(t);if(!m)a[r].set(t,m=new Int32Array(x.rank[r].k.length).fill(-2));return m;};
/** Draws up to LINK_MAX lines, one 1 px `muted` line each, from a read to its mate (solid) or its SA segment (dash [3, 3]) in another column, on the unshifted painter. `names` are the BAM contig names, which index `mateRef`. Rank 1 is every source of column `active`, then the cross-contig mates and SA, the same-contig pairs without 0x2 and the rest, each left to right with `active` skipped. A link past the cap still marks its target, so `cut` counts each pair once. */
export function mateLinks(p:Painter,cs:(LinkCol|undefined)[],names:readonly string[]|undefined,c:Colors,active:number):{mate:number;split:number;cut:number}{
  const out={mate:0,split:0,cut:0},nc=cs.map(x=>x&&normContig(x.v.contig)),ix=cs.map(x=>x&&linkIndex(x.d,names)),mk:(Uint8Array|undefined)[]=[],sc=(x:LinkCol)=>x.v.width/(x.v.end-x.v.start);
  const low=(n:string,pos:number)=>nc.findIndex((m,j)=>m===n&&pos>=cs[j]!.v.start&&pos<cs[j]!.v.end);
  const own=(i:number,pos:number,n:string)=>nc[i]===n&&pos>=cs[i]!.v.start&&pos<cs[i]!.v.end;
  type E={k:number;sa:number;j:number;pos:number;m:number;pm:Int32Array};
  const cand=(i:number,r:number):E[]=>{
    const a=cs[i]!,L=a.d.layout,b=a.d.batch,q=ix[i]!.rank[r],e:E[]=[];
    for(let j=0;j<cs.length;j++){
      const t=cs[j],ci=t&&j!==i?ix[i]!.cn.indexOf(nc[j]!):-1;if(ci<0)continue;const pm=memo(ix[i]!,r,t!.d);
      for(let m=lb(q,ci,t!.v.start),z=lb(q,ci,t!.v.end);m<z;m++){
        const k=q.k[m],rd=L.idx[k],pos=q.pos[m];
        if(L.row[k]>=a.rg.fit||b.end[rd]<=a.v.start||b.start[rd]>=a.v.end||low(nc[j]!,pos)!==j||own(i,pos,nc[j]!))continue;
        e.push({k,sa:q.sa[m],j,pos,m,pm});
      }
    }
    return e.sort((x,y)=>x.k-y.k);
  };
  const go=(i:number,e:E)=>{
    const a=cs[i]!,t=cs[e.j]!,b=a.d.batch,rd=a.d.layout.idx[e.k];
    if(mk[i]?.[2*e.k+e.sa])return;
    let kt=e.pm[e.m];
    if(kt===-2){const nm=readName(b,rd),tb=t.d.batch;kt=-1;for(const k of startsOf(t.d).get(e.pos)??[]){const x=t.d.layout.idx[k];if(readName(tb,x)===nm&&(e.sa===1||tb.matePos[x]===b.start[rd])){kt=k;break;}}e.pm[e.m]=kt;}
    if(kt>=0)(mk[e.j]??=new Uint8Array(2*t.d.layout.idx.length))[2*kt+e.sa]=1;
    if(out.mate+out.split>=LINK_MAX){out.cut++;return;}
    const y1=a.rg.rt+a.d.layout.row[e.k]*a.rg.pitch+a.rg.px/2,tr=kt>=0?t.d.layout.row[kt]:-1,y2=tr>=0&&tr<t.rg.fit?t.rg.rt+tr*t.rg.pitch+t.rg.px/2:y1;
    const x1=a.left+Math.min(a.v.width,Math.max(0,((e.j>i?b.end[rd]:b.start[rd])-a.v.start)*sc(a))),x2=t.left+(e.pos-t.v.start)*sc(t);
    if(e.sa)p.line(x1,y1,x2,y2,c.muted,1,[3,3]);else p.line(x1,y1,x2,y2,c.muted,1);
    if(e.sa)out.split++;else out.mate++;
  };
  if(cs[active])for(const e of [0,1,2].flatMap(r=>cand(active,r)).sort((x,y)=>x.k-y.k))go(active,e);
  for(let r=0;r<3;r++)for(let i=0;i<cs.length;i++)if(i!==active&&cs[i])for(const e of cand(i,r))go(i,e);
  return out;
}
