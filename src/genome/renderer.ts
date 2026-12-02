import {prepareCanvas} from '../canvas';
import {depthClass} from './cohort';
import type {Cohort} from './types';
import type {VariantBlock} from './vcf';
import {depthColors,continuous,genotypeColors,ink} from './colors';
export interface MatrixView{cohort:Cohort;rows:number[];cols:number[];mode:'depth'|'variant';color:'class'|'continuous';thresholds:number[];variants?:VariantBlock;x:number;y:number;cw:number;rh:number;proportional:boolean;dark:boolean;selected:Set<number>;pinned:number}
const GAP=2,MIN=3,MONO='ui-monospace, monospace';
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
const first=(xs:Float64Array,x:number)=>{let lo=0,hi=xs.length-1;while(lo<hi){const m=(lo+hi)>>1;if(xs[m+1]>x)hi=m;else lo=m+1;}return lo;};
function span(v:MatrixView,xs:Float64Array,w:number):[number,number]{
  const n=v.cols.length;if(!n)return [0,0];
  const a=Math.min(n,first(xs,v.x));let b=a;while(b<n&&xs[b]<v.x+w)b++;return [a,b];
}
export class MatrixRenderer {
  private cellColor(v:MatrixView,r:number,j:number,pal:string[],max:number):string{
    const c=v.cohort,nc=c.columns.length;
    if(v.mode==='variant'){const ns=c.samples.length;return pal[v.variants!.gt[j*ns+r]]??pal[0];}
    const d=c.depth[r*nc+j];
    return v.color==='continuous'?continuous(v.dark,d,max):pal[depthClass(d,v.thresholds)];
  }
  matrix(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number):void {
    const ctx=prepareCanvas(canvas,w,h);if(!v.rows.length||!v.cols.length)return;
    const xs=columnX(v),[a,b]=span(v,xs,w),r0=Math.max(0,Math.floor(v.y/v.rh)),r1=Math.min(v.rows.length,Math.ceil((v.y+h)/v.rh));
    const pal=v.mode==='variant'?genotypeColors(v.dark):depthColors(v.dark,v.thresholds.length+1),ch=v.rh>=6?v.rh-1:v.rh;
    let max=0;if(v.mode==='depth'&&v.color==='continuous')max=Math.max(1,...v.thresholds)*2;
    for(let i=r0;i<r1;i++){
      const r=v.rows[i],y=i*v.rh-v.y;let runC='',runX=0,runE=0;
      const flush=()=>{if(runC){ctx.fillStyle=runC;ctx.fillRect(runX-v.x,y,runE-runX,ch);}runC='';};
      for(let k=a;k<b;k++){
        const j=v.cols[k],c=this.cellColor(v,r,j,pal,max),x=xs[k],e=x+colW(v,xs,k);
        if(c===runC&&x<=runE+.01)runE=e;else{flush();runC=c;runX=x;runE=e;}
      }
      flush();
      if(v.selected.has(r)){ctx.strokeStyle=ink(v.dark);ctx.lineWidth=1;ctx.strokeRect(.5,y+.5,w-1,ch-1);}
      if(r===v.pinned){ctx.fillStyle=ink(v.dark);ctx.fillRect(0,y,3,ch);}
    }
  }
  genes(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number):void {
    const ctx=prepareCanvas(canvas,w,h);if(!v.cols.length)return;
    const xs=columnX(v),[a,b]=span(v,xs,w),col=ink(v.dark);
    ctx.fillStyle=col;ctx.strokeStyle=col;ctx.textBaseline='middle';ctx.font=`11px ${MONO}`;
    if(v.mode==='variant'){
      const vb=v.variants;if(!vb)return;
      for(let k=a;k<b;k++){const x=(xs[k]+xs[k+1])/2-v.x;ctx.fillRect(Math.round(x),h*.25,1,h*.5);}
      return;
    }
    const cl=v.cohort.columns;let k=a;
    while(k<b){
      const g=cl[v.cols[k]].group;let e=k;while(e+1<v.cols.length&&cl[v.cols[e+1]].group===g)e++;
      const x0=xs[k]-v.x,x1=xs[e]+colW(v,xs,e)-v.x,c0=cl[v.cols[k]],name=c0.gene;
      if(name){
        ctx.fillRect(x0,h-9,x1-x0,2);
        const lab=name+(c0.strand?(c0.strand==='+'?' >':' <'):'');
        if(x1-x0>lab.length*6.7+4){ctx.textAlign='left';ctx.fillText(lab,Math.max(x0,0)+2,h/2-4);}
      }
      for(let q=k;q<=e&&q<b;q++){
        const c=cl[v.cols[q]],qx=xs[q]-v.x,qw=colW(v,xs,q);
        if(c.exons.length&&qw>=14){ctx.textAlign='center';ctx.fillText(String(c.exons[0]),qx+qw/2,h-3);}
      }
      k=e+1;
    }
  }
  samples(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number,stats:{mean:Float32Array;covered:Float32Array}):void {
    const ctx=prepareCanvas(canvas,w,h),col=ink(v.dark),r0=Math.max(0,Math.floor(v.y/v.rh)),r1=Math.min(v.rows.length,Math.ceil((v.y+h)/v.rh));
    ctx.font=`12px ${MONO}`;ctx.textBaseline='middle';ctx.textAlign='left';const bar=Math.min(60,w/3),top=Math.max(1,v.thresholds[v.thresholds.length-1]??1)*2;
    for(let i=r0;i<r1;i++){
      const r=v.rows[i],y=i*v.rh-v.y,m=stats.mean[r]??0,f=stats.covered[r]??0;
      ctx.fillStyle=col;ctx.fillText(v.cohort.samples[r],4,y+v.rh/2,Math.max(10,w-bar-12));
      ctx.globalAlpha=.25;ctx.fillRect(w-bar-4,y+3,bar,v.rh-7);ctx.globalAlpha=1;
      ctx.fillRect(w-bar-4,y+3,bar*Math.min(1,m/top),v.rh-7);
      if(f>=0&&v.rh>=14){ctx.textAlign='right';ctx.fillText(Math.round(f*100)+'%',w-bar-8,y+v.rh/2);ctx.textAlign='left';}
    }
  }
  cohort(canvas:HTMLCanvasElement,v:MatrixView,w:number,h:number,stats:Float32Array):void {
    const ctx=prepareCanvas(canvas,w,h);if(v.mode!=='depth'||!v.cols.length)return;
    const nt=v.thresholds.length;if(!nt)return;
    const xs=columnX(v),[a,b]=span(v,xs,w),pal=depthColors(v.dark,nt+1),bh=h/nt;
    for(let k=a;k<b;k++){
      const j=v.cols[k],x=xs[k]-v.x,cw=colW(v,xs,k);
      for(let t=0;t<nt;t++){const f=stats[j*nt+t]||0;ctx.fillStyle=pal[t+1];ctx.fillRect(x,t*bh+bh*(1-f),cw,bh*f);}
    }
  }
  /** Returns cohort sample and column (or variant) indexes of the cell under a canvas point, null in a gap or outside. */
  hit(v:MatrixView,x:number,y:number):{row:number;col:number}|null {
    const i=Math.floor((y+v.y)/v.rh);if(y<0||x<0||i<0||i>=v.rows.length||!v.cols.length)return null;
    const xs=columnX(v),px=x+v.x,k=first(xs,px);
    if(k>=v.cols.length||px<xs[k]||px>=xs[k]+colW(v,xs,k))return null;
    return {row:v.rows[i],col:v.cols[k]};
  }
}
