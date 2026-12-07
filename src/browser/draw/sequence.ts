import {codons} from '../codons';
import type {Colors} from '../colors';
import type {SequenceData} from '../data/types';
import type {Drawn,Painter,ViewWindow} from '../painter';
const CMP:Record<string,string>={A:'T',C:'G',G:'C',T:'A',U:'A',N:'N'};
const SHADE=0.5;
const FR=['+1','+2','+3','-1','-2','-3'];
/** Forward bases over their complement: letters from 7 px per base, blocks from 0.5, nothing below. Lowercase (soft-masked) bases draw at half strength. Letters and blocks are `textSm` px; the rows start at `textSm`-10 and 3`textSm`-15 px (2 and 21 for 12 px, 4 and 27 for 14), so the complement row starts at the bottom edge of the default height of each size.
 * With `frames` 3 or 6 every row has the pitch `textSm`+4: the frames +1 to +3, the forward row, the reverse row, then -1 to -3. A frame row shows its codons as blocks in 2 neutral shades at half alpha, so a highlight band shows through, with the amino acid in ink from 4 px per base; below that only `ATG` and the stops draw, in the codon colors, down to 0.5 px per base. */
export function drawSequence(p:Painter,d:SequenceData,v:ViewWindow,_h:number,c:Colors,r:Drawn,frames:0|3|6=0):void{
  const s=v.width/(v.end-v.start);if(!(s>=0.5)||!d.seq)return;
  const i0=Math.max(0,Math.floor(v.start-d.start)),i1=Math.min(d.seq.length,Math.ceil(v.end-d.start)),letters=s>=7,mono=c.mono,z=c.textSm,pitch=z+4;
  const bases=(row:number,y:number)=>{
    for(let i=i0;i<i1;i++){
      const ch=d.seq[i],up=ch.toUpperCase(),b=row?CMP[up]??up:up,col=c.base[b as 'A']??c.base.N,x=(d.start+i-v.start)*s,a=(row?0.55:1)*(ch===up?1:0.5);
      if(letters)p.text(b,x+s/2,y+z+1,{fill:col,font:`${row?400:600} ${z}px ${mono}`,align:'center',alpha:a===1?undefined:a});
      else p.rect(x,y+3,Math.max(s-0.5,0.6),z,col,a===1?undefined:a);
    }
  };
  if(!frames){bases(0,z-10);bases(1,3*z-15);r.legend.push('seq');return;}
  bases(0,3*pitch);bases(1,4*pitch);
  const rows=frames===6?6:3,len=v.len??d.end,small=`${c.textXs}px ${mono}`;
  // Only the bases in view and 2 on each side translate.
  const a=Math.max(0,i0-2),sl=d.seq.slice(a,i1+2);
  for(let k=0;k<rows;k++){
    const top=(k<3?k:k+2)*pitch,fr=(k%3+1) as 1|2|3,rev=k>=3;
    for(const q of codons(sl,d.start+a,fr,rev?-1:1,len)){
      const start=q.aa==='M',stop=q.aa==='*',x=(q.start-v.start)*s,w=3*s;
      if(s<4&&!start&&!stop)continue;
      p.rect(x,top+2,Math.max(w-1,0.6),z+1,start?c.codon.start:stop?c.codon.stop:Math.floor(q.start/3)%2?c.panel:c.line,start||stop?undefined:SHADE);
      if(s>=4)p.text(q.aa,x+w/2-0.5,top+z+1,{fill:c.ink,font:`600 ${z}px ${mono}`,align:'center'});
    }
    const t=FR[k];p.rect(0,top+2,Math.ceil(p.measure(t,small))+6,z+1,c.bg);p.text(t,3,top+z,{fill:c.muted,font:small});
  }
  r.legend.push('seq');
}
