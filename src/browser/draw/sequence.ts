import type {Colors} from '../colors';
import type {SequenceData} from '../data/types';
import type {Drawn,Painter,ViewWindow} from '../painter';
const CMP:Record<string,string>={A:'T',C:'G',G:'C',T:'A',U:'A',N:'N'};
/** Forward bases over their complement: letters from 7 px per base, blocks from 0.5, nothing below. Lowercase (soft-masked) bases draw at half strength. Letters and blocks are `textSm` px; the rows start at `textSm`-10 and 3`textSm`-15 px (2 and 21 for 12 px, 4 and 27 for 14), so the complement row starts at the bottom edge of the default height of each size. */
export function drawSequence(p:Painter,d:SequenceData,v:ViewWindow,_h:number,c:Colors,r:Drawn):void{
  const s=v.width/(v.end-v.start);if(!(s>=0.5)||!d.seq)return;
  const i0=Math.max(0,Math.floor(v.start-d.start)),i1=Math.min(d.seq.length,Math.ceil(v.end-d.start)),letters=s>=7,mono=c.mono,z=c.textSm;
  for(const [row,y] of [[0,z-10],[1,3*z-15]] as const)for(let i=i0;i<i1;i++){
    const ch=d.seq[i],up=ch.toUpperCase(),b=row?CMP[up]??up:up,col=c.base[b as 'A']??c.base.N,x=(d.start+i-v.start)*s,a=(row?0.55:1)*(ch===up?1:0.5);
    if(letters)p.text(b,x+s/2,y+z+1,{fill:col,font:`${row?400:600} ${z}px ${mono}`,align:'center',alpha:a===1?undefined:a});
    else p.rect(x,y+3,Math.max(s-0.5,0.6),z,col,a===1?undefined:a);
  }
  r.legend.push('seq');
}
