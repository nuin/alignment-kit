import type {Colors} from '../colors';
import type {Painter} from '../painter';
/** Points of a closed rounded rectangle, each corner as 3 points. */
export function rrect(x:number,y:number,w:number,h:number,r:number):number[]{
  r=Math.min(r,w/2,h/2);const k=r*(1-Math.SQRT1_2),a=x+w,b=y+h;
  return [x,y+r,x+k,y+k,x+r,y, a-r,y,a-k,y+k,a,y+r, a,b-r,a-k,b-k,a-r,b, x+r,b,x+k,b-k,x,b-r];
}
/** The outline of a selected mark: 1.5 px in `selection`, 3 px radius, over `accentSoft`. */
export const ring=(p:Painter,x:number,y:number,w:number,h:number,c:Colors)=>p.path(rrect(x,y,w,h,3),c.selection,c.accentSoft,1,1.5);
const num=(n:number)=>String(+n.toPrecision(3));
/** The value range of a track at its top left, on a `bg` plate `textXs`+3 px high. */
export function scaleLabel(p:Painter,lo:number,hi:number,c:Colors):void{
  const s=`${num(lo)} to ${num(hi)}`,z=c.textXs,font=`${z}px ${c.font}`;
  p.rect(0,0,Math.ceil(p.measure(s,font))+12,z+3,c.bg);p.text(s,6,z,{fill:c.muted,font});
}
export const BASES=['','A','C','G','T','N'] as const;
