export interface VcfHeader{samples:string[];contigs:string[]}
export interface VariantBlock{pos:Int32Array;ref:string[];alt:string[];id:string[];gt:Uint8Array;gts:string[];dp:Int32Array;gq:Int32Array;ad:string[]}
export function parseVcfHeader(text:string):VcfHeader{
  const h:VcfHeader={samples:[],contigs:[]};
  for(const raw of text.split('\n')){
    const s=raw.replace(/\r$/,'');if(!s)continue;if(s[0]!=='#')break;
    if(s.startsWith('##contig=')){const m=/ID=([^,>]+)/.exec(s);if(m)h.contigs.push(m[1]);}
    else if(s.startsWith('#CHROM')){h.samples=s.split('\t').slice(9).map(x=>x.trim());break;}
  }
  return h;
}
const num=(s:string|undefined)=>{if(!s||s==='.')return -1;const v=parseInt(s,10);return Number.isFinite(v)?v:-1;};
function decodeGt(s:string|undefined):number{
  if(!s)return 0;const a=s.split(/[/|]/);if(a.some(x=>x==='.'||x===''))return 0;
  if(a.every(x=>x==='0'))return 1;return a.every(x=>x===a[0])?3:2;
}
export function parseVcfLines(lines:string[],header:VcfHeader,samples:number[],w?:string[],o=0):VariantBlock{
  const pos:number[]=[],ref:string[]=[],alt:string[]=[],id:string[]=[],ns=samples.length,recs:string[][]=[],filt:boolean[]=[];
  for(let i=0;i<lines.length;i++){
    const s=lines[i].replace(/\r$/,'');if(!s.trim()||s[0]==='#')continue;
    const c=s.split('\t'),p=Number(c[1]);
    if(c.length<8||!Number.isInteger(p)||p<1){w?.push(`line ${i+1+o}: bad VCF record`);continue;}
    pos.push(p);id.push(c[2]);ref.push(c[3]);alt.push(c[4]);filt.push(c[6]!=='PASS'&&c[6]!=='.');recs.push(c);
  }
  const n=pos.length,gt=new Uint8Array(n*ns),dp=new Int32Array(n*ns).fill(-1),gq=new Int32Array(n*ns).fill(-1),ad:string[]=new Array(n*ns).fill(''),gts:string[]=new Array(n*ns).fill('');
  for(let r=0;r<n;r++){
    const c=recs[r],keys=(c[8]||'').split(':'),gi=keys.indexOf('GT'),di=keys.indexOf('DP'),qi=keys.indexOf('GQ'),ai=keys.indexOf('AD');
    for(let j=0;j<ns;j++){
      const col=samples[j],k=r*ns+j,cell=col>=0&&col<header.samples.length?c[9+col]:undefined;
      if(cell===undefined)continue;
      const f=cell.split(':');
      if(gi>=0&&f[gi])gts[k]=f[gi];
      gt[k]=filt[r]?4:decodeGt(gi>=0?f[gi]:undefined);
      if(di>=0)dp[k]=num(f[di]);if(qi>=0)gq[k]=num(f[qi]);if(ai>=0&&f[ai]&&f[ai]!=='.')ad[k]=f[ai];
    }
  }
  return {pos:Int32Array.from(pos),ref,alt,id,gt,gts,dp,gq,ad};
}
