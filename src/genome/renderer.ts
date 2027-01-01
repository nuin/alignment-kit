import {prepareCanvas} from '../canvas';
import {depthClass} from './cohort';
import type {Cohort} from './types';
import type {VariantBlock} from './vcf';
import {depthColors,continuous,genotypeColors,chrome,type Chrome} from './colors';
export interface MatrixView{cohort:Cohort;rows:number[];cols:number[];mode:'depth'|'variant';color:'class'|'continuous';thresholds:number[];variants?:VariantBlock;x:number;y:number;cw:number;rh:number;proportional:boolean;dark:boolean;selected:Set<number>;pinned:number;theme?:Chrome}
export const SW=170,GH=48,CH=34;
const GAP=2,MIN=3,MONO='ui-monospace, monospace';
const th=(v:MatrixView)=>v.theme??chrome(v.dark);
const grp=(v:MatrixView,i:number)=>v.mode==='variant'?0:v.cohort.columns[v.cols[i]].group;
const len=(v:MatrixView,i:number)=>{const x=v.cohort.columns[v.cols[i]].interval;return Math.max(1,x.end-x.start);};
/** Cumulative x of each visible column plus the total width; a column is xs[i+1]-xs[i] wide minus the gap before column i+1. */
export function columnX(v:MatrixView):Float64Array {
  const n=v.cols.length,xs=new Float64Array(n+1);
  let mean=1;if(v.proportional&&v.mode==='depth'&&n){let s=0;for(let i=0;i<n;i++)s+=len(v,i);mean=s/n;}
  for(let i=0;i<n;i++){
    const w=v.proportional&&v.mode==='depth'?Math.max(MIN,len(v,i)*v.cw/mean):Math.max(MIN,v.cw);
    xs[i+1]=xs[i]+w+(i+1<n&&grp(v,i+1)!==grp(v,i)?GAP:0);
  }
  return xs;
}
const colW=(v:MatrixView,xs:Float64Array,i:number)=>xs[i+1]-xs[i]-(i+1<v.cols.length&&grp(v,i+1)!==grp(v,i)?GAP:0);
/** Drawn width of a cell: a thin gap shows the grid, a full pixel once cells are wide. */
const cellW=(w:number)=>Math.max(1,w-(w>=5?1:.6));
const first=(xs:Float64Array,x:number)=>{let lo=0,hi=xs.length-1;while(lo<hi){const m=(lo+hi)>>1;if(xs[m+1]>x)hi=m;else lo=m+1;}return lo;};
function span(v:MatrixView,xs:Float64Array,w:number):[number,number]{
  const n=v.cols.length;if(!n)return [0,0];
  const a=Math.min(n,first(xs,v.x));let b=a;while(b<n&&xs[b]<v.x+w)b++;return [a,b];
}
export class MatrixRenderer {
  private layout?:{columns:Cohort['columns'];cols:number[];mode:MatrixView['mode'];cw:number;proportional:boolean;xs:Float64Array};
  clear():void {this.layout=undefined;}
  /** Groups are assigned at cohort construction. Filtering replaces cols, scrolling changes neither array. */
  offsets(v:MatrixView):Float64Array {
    const {cols,mode,cw,proportional}=v,columns=v.cohort.columns,l=this.layout;
    if(l&&l.columns===columns&&l.cols===cols&&l.mode===mode&&l.cw===cw&&l.proportional===proportional)return l.xs;
    const xs=columnX(v);
    this.layout={columns,cols,mode,cw,proportional,xs};
    return xs;
  }
  private cellColor(v:MatrixView,r:number,j:number,pal:string[],max:number):string{
    const c=v.cohort,nc=c.columns.length;
    if(v.mode==='variant'){const ns=c.samples.length;return pal[v.variants!.gt[j*ns+r]]??pal[0];}
    const d=c.depth[r*nc+j];
    return v.color==='continuous'?continuous(v.dark,d,max):pal[depthClass(d,v.thresholds)];
  }
  matrix(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number):void {
    const ctx=prepareCanvas(canvas,w,h);if(!v.rows.length||!v.cols.length)return;
    const t=th(v),xs=this.offsets(v),[a,b]=span(v,xs,w),r0=Math.max(0,Math.floor(v.y/v.rh)),r1=Math.min(v.rows.length,Math.ceil((v.y+h)/v.rh));
    const pal=v.mode==='variant'?genotypeColors(v.dark):depthColors(v.dark,v.thresholds.length+1),ch=v.rh>=6?v.rh-(v.rh>=10?1:.6):v.rh;
    let max=0;if(v.mode==='depth'&&v.color==='continuous')max=Math.max(1,...v.thresholds)*2;
    for(let i=r0;i<r1;i++){
      const r=v.rows[i],y=i*v.rh-v.y;
      for(let k=a;k<b;k++){ctx.fillStyle=this.cellColor(v,r,v.cols[k],pal,max);ctx.fillRect(xs[k]-v.x,y,cellW(colW(v,xs,k)),ch);}
      if(v.selected.has(r)){ctx.strokeStyle=t.accent;ctx.lineWidth=1.5;ctx.strokeRect(.5,y+.5,w-1,v.rh-1);}
      if(r===v.pinned){ctx.fillStyle=t.ink;ctx.fillRect(0,y,3,ch);}
    }
  }
  /** Gene name with a strand arrow, a line with one box per column (the introns join them), and the first and last exon numbers. */
  genes(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number):void {
    const ctx=prepareCanvas(canvas,w,h);if(!v.cols.length)return;
    const t=th(v),xs=this.offsets(v),[a,b]=span(v,xs,w);
    ctx.textBaseline='middle';
    if(v.mode==='variant'){
      if(!v.variants)return;ctx.fillStyle=t.muted;
      for(let k=a;k<b;k++){const x=(xs[k]+xs[k+1])/2-v.x;ctx.fillRect(Math.round(x),h*.3,1,h*.4);}
      return;
    }
    const cl=v.cohort.columns,ly=h*.62,bh=12;
    let k=a;
    while(k<b){
      const g=cl[v.cols[k]].group;let s=k,e=k;while(s>0&&cl[v.cols[s-1]].group===g)s--;while(e+1<v.cols.length&&cl[v.cols[e+1]].group===g)e++;
      const x0=xs[s]-v.x,x1=xs[e]+colW(v,xs,e)-v.x,c0=cl[v.cols[s]],c1=cl[v.cols[e]];
      if(c0.gene){
        ctx.fillStyle=t.ink;ctx.font=`11px ${t.font}`;ctx.textAlign='left';
        const lab=c0.gene+(c0.strand?(c0.strand==='+'?' →':' ←'):''),lx=Math.max(x0,0)+1;
        if(x1-lx>ctx.measureText(lab).width)ctx.fillText(lab,lx,10);
        ctx.strokeStyle=t.muted;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(Math.max(x0,0),ly);ctx.lineTo(Math.min(x1,w),ly);ctx.stroke();
        ctx.fillStyle=t.muted;
        for(let q=Math.max(s,a);q<=e&&q<b;q++)ctx.fillRect(xs[q]-v.x+.5,ly-bh/2,cellW(colW(v,xs,q)),bh);
        ctx.font=`9px ${t.font}`;
        const l0=c0.exons.length?'ex '+c0.exons[0]:'',l1=c1.exons.length?'ex '+c1.exons[c1.exons.length-1]:'',w0=ctx.measureText(l0).width,w1=ctx.measureText(l1).width;
        if(l0&&x1-x0>w0+4){ctx.textAlign='left';ctx.fillText(l0,Math.max(x0,0),h-5);}
        if(l1&&s!==e&&x1-x0>w0+w1+8){ctx.textAlign='right';ctx.fillText(l1,Math.min(x1,w),h-5);}
      }
      k=e+1;
    }
  }
  /** Name, mean-depth bar (relative to the largest mean), fraction-covered bar colored by level (blue above 95%, amber above 85%, red below) and an affected marker from the PED. */
  samples(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number,stats:{mean:Float32Array;covered:Float32Array}):void {
    const ctx=prepareCanvas(canvas,w,h),t=th(v),pal=depthColors(v.dark,3),r0=Math.max(0,Math.floor(v.y/v.rh)),r1=Math.min(v.rows.length,Math.ceil((v.y+h)/v.rh));
    const step=Math.max(1,Math.ceil(11/v.rh)),fs=Math.min(11,Math.max(8,Math.floor(v.rh)-1)),bh=Math.max(1,v.rh-2);
    let top=1;for(const r of v.rows)if(stats.mean[r]>top)top=stats.mean[r];
    ctx.font=`${fs}px ${MONO}`;ctx.textBaseline='middle';ctx.textAlign='left';
    for(let i=r0;i<r1;i++){
      const r=v.rows[i],y=i*v.rh-v.y,m=stats.mean[r]??0,f=stats.covered[r]??0;
      if(i%step===0){ctx.fillStyle=t.ink;ctx.fillText(v.cohort.samples[r],6,y+v.rh/2,56);}
      ctx.fillStyle=t.line;ctx.fillRect(66,y+1,40,bh);ctx.fillStyle=t.muted;ctx.fillRect(66,y+1,40*Math.min(1,m/top),bh);
      ctx.fillStyle=t.line;ctx.fillRect(112,y+1,40,bh);ctx.fillStyle=f>.95?pal[2]:f>.85?pal[1]:pal[0];ctx.fillRect(112,y+1,40*Math.min(1,f),bh);
      if(v.cohort.ped.get(v.cohort.samples[r])?.affected===2){ctx.fillStyle=t.ink;ctx.fillRect(w-8,y+Math.floor(v.rh/2)-1,3,Math.min(3,v.rh));}
    }
  }
  /** The two corner labels: column headings of the sample strip (`head`) and the title of the cohort strip. */
  corner(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number,head:boolean):void {
    const ctx=prepareCanvas(canvas,w,h),t=th(v),top=v.thresholds[v.thresholds.length-1];
    ctx.fillStyle=t.muted;ctx.textBaseline='middle';ctx.textAlign='left';ctx.font=`10px ${t.font}`;
    if(head){ctx.fillText('sample',6,h-10);ctx.fillText('mean',66,h-10);ctx.fillText('% ≥'+top,112,h-10);}
    else if(v.mode==='depth')ctx.fillText('cohort '+v.thresholds.map(x=>'≥'+x).join(' / '),6,h/2);
  }
  /** One bar per threshold and column: a track and the fraction of samples at or above the threshold, filled from the bottom. */
  cohort(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number,stats:Float32Array):void {
    const ctx=prepareCanvas(canvas,w,h);if(v.mode!=='depth'||!v.cols.length)return;
    const nt=v.thresholds.length;if(!nt)return;
    const t=th(v),xs=this.offsets(v),[a,b]=span(v,xs,w),pal=depthColors(v.dark,nt+1),bh=(h-6)/nt;
    for(let k=a;k<b;k++){
      const j=v.cols[k],x=xs[k]-v.x,cw=cellW(colW(v,xs,k));
      for(let q=0;q<nt;q++){
        const f=Math.min(1,Math.max(0,stats[j*nt+q]||0)),y=2+q*bh,hh=Math.max(1,bh-1);
        ctx.fillStyle=t.line;ctx.fillRect(x,y,cw,hh);ctx.fillStyle=pal[q+1];ctx.fillRect(x,y+hh*(1-f),cw,hh*f);
      }
    }
  }
  /** Returns cohort sample and column (or variant) indexes of the cell under a canvas point, null in a gap or outside. */
  hit(v:MatrixView,x:number,y:number):{row:number;col:number}|null {
    const i=Math.floor((y+v.y)/v.rh);if(y<0||x<0||i<0||i>=v.rows.length||!v.cols.length)return null;
    const xs=this.offsets(v),px=x+v.x,k=first(xs,px);
    if(k>=v.cols.length||px<xs[k]||px>=xs[k]+colW(v,xs,k))return null;
    return {row:v.rows[i],col:v.cols[k]};
  }
}
