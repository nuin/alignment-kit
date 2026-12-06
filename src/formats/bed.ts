export interface BedRecord{contig:string;start:number;end:number;name?:string;score?:number;strand:1|-1|0;thick?:[number,number];color?:string;blocks?:[number,number][];extra:Record<string,string>}
const nums=(s:string|undefined)=>(s??'').split(',').filter(x=>x!=='').map(Number);
function blocksOf(f:string[],start:number,end:number):[number,number][]|undefined{
  const n=+f[9];if(!(n>0)||f.length<12)return undefined;
  const sz=nums(f[10]),st=nums(f[11]);
  if(sz.length!==n||st.length!==n||!sz.every(v=>v>0)||!st.every(v=>v>=0)||st[0]!==0||st.some((v,i)=>i>0&&v<st[i-1]+sz[i-1])||start+st[n-1]+sz[n-1]>end)return undefined;
  return st.map((v,i)=>[start+v,start+v+sz[i]]);
}
/** BED3 to BED12 fields (f[0] is the contig); fields from index nStd (default min(length,12)) go to `extra` under extraNames, or field<N>. */
export function parseBedFields(f:string[],extraNames:string[]=[],nStd=Math.min(f.length,12)):BedRecord{
  const start=+f[1],end=+f[2],r:BedRecord={contig:f[0],start,end,strand:0,extra:{}};
  if(nStd>3&&f[3]!==undefined)r.name=f[3];
  if(nStd>4&&f[4]!==undefined&&f[4]!==''&&Number.isFinite(+f[4]))r.score=+f[4];
  if(nStd>5)r.strand=f[5]==='+'?1:f[5]==='-'?-1:0;
  if(nStd>7&&f[6]!==''&&f[7]!==''&&Number.isFinite(+f[6])&&Number.isFinite(+f[7]))r.thick=[+f[6],+f[7]];
  const rgb=nStd>8?/^(\d{1,3}),(\d{1,3}),(\d{1,3})$/.exec((f[8]??'').trim()):null;
  if(rgb&&[rgb[1],rgb[2],rgb[3]].every(v=>+v<=255))r.color=`rgb(${rgb[1]},${rgb[2]},${rgb[3]})`;
  if(nStd>11){const b=blocksOf(f,start,end);if(b)r.blocks=b;}
  for(let i=nStd;i<f.length;i++)r.extra[extraNames[i-nStd]??`field${i+1}`]=f[i];
  return r;
}
