import {LIGHT,rgb,type Colors} from '../colors';
import type {GtCells} from '../../formats/gt';
import type {GtView} from '../data/gtorder';
import type {VariantData} from '../data/types';
import {variantRows} from '../data/arcs';
import type {Drawn,DrawOpts,Painter,ReadLine,ViewWindow} from '../painter';
import {variantKey} from './variant';
/** The most records one pixel column keeps as candidates. */
export const GT_DEPTH=8;
/** Pixel column i holds `len[i]` record indexes (into `VariantData.at`) at `list[i*GT_DEPTH ..]`, the shortest span first and the later record first on a tie. @public */
export interface GtCols{cols:number;list:Int32Array;len:Uint8Array}
/** The records each pixel column of the window shows. A record spans from `x(start)` to `max(x(end), x(start)+2)` CSS px; a column keeps its `GT_DEPTH` first by that order. */
export function gtCols(d:VariantData,v:ViewWindow):GtCols{
  const cols=Math.max(0,Math.ceil(v.width)),list=new Int32Array(cols*GT_DEPTH),len=new Uint8Array(cols),sp=new Float64Array(cols*GT_DEPTH),s=v.width/(v.end-v.start),{start,end}=d.at;
  if(!isFinite(s))return {cols,list,len};
  for(let i=0;i<start.length;i++){
    const xs=(start[i]-v.start)*s,xe=Math.max((end[i]-v.start)*s,xs+2);if(xe<=0||xs>=cols)continue;
    const sl=xe-xs,a=Math.max(0,Math.floor(xs)),b=Math.min(cols,Math.ceil(xe));
    for(let c=a;c<b;c++){
      const k=c*GT_DEPTH;let m=len[c],q=0;while(q<m&&sp[k+q]<sl)q++;
      if(q>=GT_DEPTH)continue;
      if(m===GT_DEPTH)m--;
      for(let j=m-1;j>=q;j--){list[k+j+1]=list[k+j];sp[k+j+1]=sp[k+j];}
      list[k+q]=i;sp[k+q]=sl;len[c]=m+1;
    }
  }
  return {cols,list,len};
}
/** The rects `SvgPainter.pixels` writes for `rgba`: per row, each run of equal pixels with alpha above 0. */
export function gtRuns(rgba:Uint8ClampedArray,cols:number,rows:number):number{
  let n=0;
  for(let j=0;j<rows;j++){
    const b=j*cols*4;let i=0;
    while(i<cols){
      const q=b+i*4,a=rgba[q+3];let e=i+1;
      if(a){while(e<cols){const r=b+e*4;if(rgba[r]!==rgba[q]||rgba[r+1]!==rgba[q+1]||rgba[r+2]!==rgba[q+2]||rgba[r+3]!==a)break;e++;}n++;}else while(e<cols&&!rgba[b+e*4+3])e++;
      i=e;
    }
  }
  return n;
}
/** The rgba bytes of the matrix, `g.cols x rows` cells with row j showing sample `w.order[w.first+j]`. A pixel takes the first candidate whose cell class is not 0 in one `Uint32` store of `pal[class]`; `pal[0]` is 0, so a no call leaves the pixel clear. */
export function fillCells(g:GtCols,gt:GtCells,w:GtView,rows:number,pal:Uint32Array):Uint8ClampedArray{
  const {cols,list,len}=g,n=gt.n,cells=gt.cells,out=new Uint8ClampedArray(cols*rows*4),u=new Uint32Array(out.buffer);
  for(let j=0;j<rows;j++){
    const s=w.order[w.first+j],o=j*cols;
    for(let i=0;i<cols;i++){
      const m=len[i],k=i*GT_DEPTH;
      for(let q=0;q<m;q++){const t=cells[list[k+q]*n+s]&7;if(t){u[o+i]=pal[t];break;}}
    }
  }
  return out;
}
interface Frame{g:GtCols;start:number;order:Int32Array;pal:Uint32Array;px:Uint8ClampedArray}
const previous=new WeakMap<GtCells,Frame>();
/** Shift the last raster in one copy and recompute every column whose ordered
 * record list differs. Fractional pans and ties use the newly computed list. */
export function matrixPixels(g:GtCols,gt:GtCells,w:GtView,rows:number,pal:Uint32Array,v:ViewWindow):Uint8ClampedArray{
  const {cols,list,len}=g;
  if(cols*rows>2_000_000)return fillCells(g,gt,w,rows,pal);
  const last=previous.get(gt),order=w.order.slice(w.first,w.first+rows);
  const shift=last?Math.round((v.start-last.start)*v.width/(v.end-v.start)):cols;
  let px:Uint8ClampedArray;
  if(last&&last.g.cols===cols&&Math.abs(shift)<cols&&last.order.length===rows&&
    order.every((x,i)=>x===last.order[i])&&pal.every((x,i)=>x===last.pal[i])){
    const old=last.g,src=new Uint32Array(last.px.buffer),out=new Uint32Array(src.length);
    out.set(src.subarray(Math.max(0,shift),src.length+Math.min(0,shift)),Math.max(0,-shift));
    for(let i=0;i<cols;i++){
      const from=i+shift,k=i*GT_DEPTH,m=len[i];
      let a=0;
      if(old.len[from]===m){
        while(a<m&&list[k+a]===old.list[from*GT_DEPTH+a])a++;
        if(a===m)continue;
      }
      for(let j=0;j<rows;j++){
        let t=0;
        for(let q=0;q<m&&!t;q++)t=gt.cells[list[k+q]*gt.n+order[j]]&7;
        out[j*cols+i]=t?pal[t]:0;
      }
    }
    px=new Uint8ClampedArray(out.buffer);
  }else px=fillCells(g,gt,w,rows,pal);
  previous.set(gt,{g,start:v.start,order,pal:pal.slice(),px});
  return px;
}
/** The `Colors.gt` key of call class 1 to 5. */
export const GT_KEYS=['ref','het','alt','mixed','part'] as const;
/** Little-endian rgba words, one per call class 0 to 5; a color that is not hex falls back to the light value. */
const palette=(c:Colors):Uint32Array=>{
  const p=new Uint32Array(6);
  GT_KEYS.forEach((k,i)=>{const a=rgb(c.gt[k])??rgb(LIGHT.gt[k])!;p[i+1]=(a[0]|a[1]<<8|a[2]<<16|255<<24)>>>0;});
  return p;
};
const box=(p:Painter,x0:number,y0:number,x1:number,y1:number,stroke:string)=>p.path([x0,y0,x1,y0,x1,y1,x0,y1,x0,y0],stroke,null,1,1);
/** The sample rows under the strip of a variant track: a rule at `free - 0.5`, the cells in one `pixels` call, from 8 px rows one `curves` stroke of a box per drawn no call (a run of clear pixels in a row with one first candidate), the selected variant's column and the cursor row. No sample name is drawn. Sets `r.gt`. */
export function drawMatrix(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void{
  const gt=d.gt,w=o.gtv;if(!gt||!w||!gt.cells.length)return;
  const free=variantRows(h,!!o.band,true).free,rh=w.rh,rows=Math.min(w.order.length-w.first,Math.floor((h-free)/rh));
  if(!(rows>0))return;
  const g=gtCols(d,v),s=v.width/(v.end-v.start),{start,end}=d.at;r.gt=g;
  p.line(0,free-0.5,v.width,free-0.5,c.line,1);
  const px=matrixPixels(g,gt,w,rows,palette(c),v),left=(p as {cellsLeft?:number}).cellsLeft;
  const runs=left===undefined?0:gtRuns(px,g.cols,rows);
  if(left!==undefined&&runs>left){p.text('Genotype rows are not in this SVG; export PNG',8,free+14,{fill:c.muted,font:`11px ${c.font}`});r.gtSkip=true;r.gtRuns=runs;return;}
  p.pixels(0,free,g.cols,rows*rh,g.cols,rows,px);r.hits.push({x:0,y:free,w:v.width,h:rows*rh,key:'g'});
  const x0=(i:number)=>(start[i]-v.start)*s,x1=(i:number)=>Math.max((end[i]-v.start)*s,x0(i)+2);
  if(rh>=8){
    const u=new Uint32Array(px.buffer),{cols,list,len}=g,L:number[]=[];
    for(let j=0;j<rows;j++){
      const k=j*cols,y=free+j*rh+0.5,z=y+rh-1,m=(y+z)/2;
      for(let i=0;i<cols;){
        if(!len[i]||u[k+i]){i++;continue;}
        const f=list[i*GT_DEPTH];let e=i+1;while(e<cols&&len[e]&&!u[k+e]&&list[e*GT_DEPTH]===f)e++;
        const a=i+0.5,b=e-0.5,x=(a+b)/2;L.push(a,y,x,y,b,y,b,y,b,m,b,z,b,z,x,z,a,z,a,z,a,m,a,y);i=e;
      }
    }
    if(L.length)p.curves(L,c.muted,1);
  }
  if(o.selected){
    const i=d.records.findIndex(q=>variantKey(q)===o.selected);
    if(i>=0&&i<start.length){const xs=x0(i),xe=x1(i),y1=free+rows*rh;box(p,xs-0.5,free-0.5,xe+0.5,y1+0.5,c.ink);box(p,xs+0.5,free+0.5,xe-0.5,y1-0.5,c.bg);}
  }
  const q=w.cursor;
  if(q!==undefined&&q>=w.first&&q<w.first+rows){const y=free+(q-w.first)*rh;p.line(0,y,v.width,y,c.ink,1);p.line(0,y+rh,v.width,y+rh,c.ink,1);}
}

/** The record and sample of the cell under x,y (CSS px from the column's left edge and the body's top): the pixel's first candidate with a call, else its first candidate. `undefined` above `free`, outside the listed rows or in a column without candidates. */
export function gtAt(g:GtCols,gt:GtCells,w:GtView,x:number,y:number,free:number):{rec:number;sample:number;cell:number}|undefined{
  const i=Math.floor(x),j=Math.floor((y-free)/w.rh),l=w.first+j;
  if(!(i>=0&&i<g.cols&&y>=free&&j>=0&&l<w.order.length))return;
  const m=g.len[i],s=w.order[l];if(!m)return;
  for(let q=0;q<m;q++){const r=g.list[i*GT_DEPTH+q];if(gt.cells[r*gt.n+s]&7)return {rec:r,sample:s,cell:r*gt.n+s};}
  const r=g.list[i*GT_DEPTH];return {rec:r,sample:s,cell:r*gt.n+s};
}
/** The class words of call class 0 to 5. */
export const GT_WORDS=['no call','hom ref','het ref/alt','hom alt','het alt/alt','partial call'];
const num=(n:number)=>String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g,',');
/** The name of sample `i`: `name (column k)` when the name repeats. */
export const gtName=(names:readonly string[],i:number)=>{const nm=names[i]??'';return names.indexOf(nm)!==names.lastIndexOf(nm)?`${nm} (column ${i+1})`:nm;};
/** The 3 lines of the cell under x,y: the sample name (`name (column k)` when the name repeats), the call class with `, phased` or `, haploid` in its token color, and `contig:pos REF>ALT`. [] outside the rows drawn. */
export function readGt(d:VariantData,o:DrawOpts,c:Colors,g:GtCols,names:readonly string[],x:number,y:number,h:number):ReadLine[]{
  const gt=d.gt,w=o.gtv;if(!gt||!w)return [];
  const free=variantRows(h,!!o.band,true).free;if(y>=free+Math.floor((h-free)/w.rh)*w.rh)return [];
  const a=gtAt(g,gt,w,x,y,free),r=a&&d.records[a.rec];if(!a||!r)return [];
  const b=gt.cells[a.cell],k=b&7,color=k?c.gt[GT_KEYS[k-1]]:undefined;
  return [{text:gtName(names,a.sample)},{text:GT_WORDS[k]+(b&8?', phased':b&16?', haploid':''),...(color?{color}:{})},{text:`${r.contig}:${num(r.pos)} ${r.ref}>${r.alt.join(',')}`}];
}
