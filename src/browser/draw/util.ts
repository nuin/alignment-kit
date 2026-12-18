import type {Colors} from '../colors';
import type {Painter,ViewWindow} from '../painter';
/** Points of a closed rounded rectangle, each corner as 3 points. */
export function rrect(x:number,y:number,w:number,h:number,r:number):number[]{
  r=Math.min(r,w/2,h/2);const k=r*(1-Math.SQRT1_2),a=x+w,b=y+h;
  return [x,y+r,x+k,y+k,x+r,y, a-r,y,a-k,y+k,a,y+r, a,b-r,a-k,b-k,a-r,b, x+r,b,x+k,b-k,x,b-r];
}
/** The outline of a selected mark: 1.5 px in `selection`, 3 px radius, over `accentSoft`. */
export const ring=(p:Painter,x:number,y:number,w:number,h:number,c:Colors)=>p.path(rrect(x,y,w,h,3),c.selection,c.accentSoft,1,1.5);
export const num=(n:number)=>String(+n.toPrecision(3));
/** A `bg` plate `textXs`+3 px high at x,y with `s` at x+6; returns its width. */
export function plate(p:Painter,s:string,x:number,y:number,c:Colors):number{
  const z=c.textXs,font=`${z}px ${c.font}`,w=Math.ceil(p.measure(s,font))+12;
  p.rect(x,y,w,z+3,c.bg);p.text(s,x+6,y+z,{fill:c.muted,font});return w;
}
/** The value range of a track at its top left, on a `bg` plate `textXs`+3 px high. Returns the width of the plate. */
export const scaleLabel=(p:Painter,lo:number,hi:number,c:Colors):number=>plate(p,`${num(lo)} to ${num(hi)}`,0,0,c);
/** A highlighted region of the contig in view: 0-based half-open positions and a custom color. */
export interface Band{start:number;end:number;color?:string}
/** The fill of one band: the `highlight` token opaque, a custom color at alpha 0.3 so the data over it stays readable. */
export const band=(p:Painter,x:number,y:number,w:number,h:number,b:Band,c:Colors):void=>{if(b.color)p.rect(x,y,w,h,b.color,0.3);else p.rect(x,y,w,h,c.highlight);};
/** The bands of `list` over the box from `y`, `h` px high, of a window: each cut at the window edges and at least 1 px wide. */
export function bands(p:Painter,v:ViewWindow,y:number,h:number,list:Band[]|undefined,c:Colors):void{
  const k=v.width/(v.end-v.start);
  for(const b of list??[]){if(b.end<=v.start||b.start>=v.end)continue;const x=Math.max(0,(b.start-v.start)*k);band(p,x,y,Math.max(Math.min(v.width,(b.end-v.start)*k)-x,1),h,b,c);}
}
export const BASES=['','A','C','G','T','N'] as const;
