import type {SignalBins} from '../../formats/bbi';
/** One value per pixel of [start,end) drawn `width` px wide: the mean of the bins weighted by overlap in bp, the highest bin maximum or the lowest bin minimum. NaN where no bin overlaps. */
export function summarize(s:SignalBins,start:number,end:number,width:number,how:'mean'|'max'|'min'):Float32Array{
  const n=Math.max(0,Math.floor(width)),o=new Float32Array(n).fill(NaN),bp=(end-start)/n;if(!n||!(bp>0))return o;
  const v=s[how],sum=new Float64Array(n),wt=new Float64Array(n);
  for(let i=0;i<s.start.length;i++){
    const a=Math.max(s.start[i],start),z=Math.min(s.end[i],end),y=v[i];if(z<=a||y!==y)continue;
    for(let x=Math.floor((a-start)/bp),l=Math.min(n-1,Math.ceil((z-start)/bp)-1);x<=l;x++){
      if(how==='mean'){const ov=Math.min(z,start+(x+1)*bp)-Math.max(a,start+x*bp);if(ov>0){sum[x]+=y*ov;wt[x]+=ov;}}
      else if(o[x]!==o[x]||(how==='max'?y>o[x]:y<o[x]))o[x]=y;
    }
  }
  if(how==='mean')for(let x=0;x<n;x++)if(wt[x]>0)o[x]=sum[x]/wt[x];
  return o;
}
