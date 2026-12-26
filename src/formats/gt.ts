// GT text to one byte. Leading phase mark and GT syntax: VCF 4.4 and 4.5 section 1.6.2 (Genotype fields); mixed phase: VCF 4.3 section 6.3.3.
// byte: bits 0-2 class (0 none, 1 hom ref, 2 het ref/alt, 3 hom alt, 4 het alt/alt, 5 partial), bit 3 phased, bit 4 haploid
export function decodeGT(s:string):number{
  const n=s.length;
  if(!n)return 0;
  let alle=0,called=0,zero=0,first=0,diff=0,sep=0,pipes=0,cur=0,dig=0,bad=0;
  for(let i=0;i<=n;i++){
    const c=i<n?s.charCodeAt(i):0;
    if(i<n&&c!==47&&c!==124){if(c>=48&&c<=57){dig=1;cur=cur*10+c-48}else bad=1;continue}
    if(i<n){sep++;if(c===124)pipes++;if(!i)continue}
    alle++;
    if(dig&&!bad){called++;if(!cur)zero=1;else if(!first)first=cur;else if(cur!==first)diff=1}
    cur=dig=bad=0;
  }
  const k=!called?0:called<alle?5:!first?1:zero?2:diff?4:3;
  return k|(alle>1&&pipes===sep?8:0)|(alle===1?16:0);
}
export function gtIndex(f:string):number{
  let i=0,k=0;
  for(;;){const e=f.indexOf(':',i),t=e<0?f.length:e;if(t-i===2&&f.charCodeAt(i)===71&&f.charCodeAt(i+1)===84)return k;if(e<0)return -1;i=e+1;k++}
}
