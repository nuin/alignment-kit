const NS='http://www.w3.org/2000/svg';
type Attrs=Record<string,string|number|boolean|undefined>;
const set=(e:Element,a?:Attrs)=>{
  for(const k in a){const v=a[k];if(v===undefined||v===false)continue;if(k.startsWith('--'))(e as HTMLElement).style.setProperty(k,String(v));else e.setAttribute(k,v===true?'':String(v));}
};
/** One element. `cls` is a space-separated literal, so the Tailwind scan sees every class. A key that starts with `--` is set as a custom property; `false` and `undefined` are left out and `true` gives an empty attribute. Strings in `kids` become text nodes. */
export function h(tag:string,cls:string,attrs?:Attrs,...kids:(Node|string)[]):HTMLElement{
  const e=document.createElement(tag);if(cls)e.className=cls;set(e,attrs);e.append(...kids);return e;
}
// Shapes on a 16 px grid: a string is a path, [cx,cy,r] a filled dot or, with a 4th item, a stroked circle, [x,y,w,h,rx] a rectangle. A path that starts with `f` is filled.
type Shape=string|number[];
const P={
  search:[[7,7,4.25,0],'M10.2 10.2 14 14'],minus:['M3.5 8h9'],plus:['M3.5 8h9M8 3.5v9'],
  layers:['M8 2.5 14 5.5 8 8.5 2 5.5z','M2.5 8.5 8 11.25l5.5-2.75M2.5 11.25 8 14l5.5-2.75'],
  export:['M8 2.5v7.5M5 7.25 8 10.25l3-3M3 12.5h10'],
  link:['M6.75 9.25a2.6 2.6 0 0 0 3.7 0l2.3-2.3a2.6 2.6 0 0 0-3.7-3.7l-.8.8','M9.25 6.75a2.6 2.6 0 0 0-3.7 0l-2.3 2.3a2.6 2.6 0 0 0 3.7 3.7l.8-.8'],
  theme:[[8,8,5.25,0],'fM8 2.75v10.5A5.25 5.25 0 0 0 8 2.75z'],
  keys:[[1.75,4,12.5,8,1.5],'M4.5 7h.01M7 7h.01M9.5 7h.01M11.5 7h.01M5 9.5h6'],
  more:[[8,3.5,.9],[8,8,.9],[8,12.5,.9]],grip:[[6,4,.9],[10,4,.9],[6,8,.9],[10,8,.9],[6,12,.9],[10,12,.9]],
  mark:['M2.5 2.5v11M13.5 2.5v11',[5,4.5,6,7,1]],x:['M4 4l8 8M12 4l-8 8'],chev:['M6 4l4 4-4 4'],check:['M3.5 8.5 6.5 11.5 12.5 4.5'],
  copy:[[5.5,5.5,8,8,1.5],'M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5'],
  alert:['M8 2.5 14 13H2z','M8 6.5v3M8 11.2h.01'],file:['M4 2.5h5l3 3v8H4z','M9 2.5v3h3'],
  retry:['M12.5 8a4.5 4.5 0 1 1-1.4-3.25','M12.5 3v2.5H10'],target:[[8,8,4.5,0],'M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3']
} satisfies Record<string,Shape[]>;
export type IconName=keyof typeof P;
/** An inline icon: 16 px grid, 1.5 px stroke, `currentColor`, hidden from assistive technology. */
export function icon(name:IconName,size=16):SVGSVGElement{
  const s=document.createElementNS(NS,'svg'),add=(tag:string,a:Attrs)=>{const e=document.createElementNS(NS,tag);set(e,a);s.append(e);};
  set(s,{width:size,height:size,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',class:'gb:shrink-0'});
  for(const x of P[name] as Shape[]){
    if(typeof x==='string')add('path',x[0]==='f'?{d:x.slice(1),fill:'currentColor'}:{d:x});
    else if(x.length===5)add('rect',{x:x[0],y:x[1],width:x[2],height:x[3],rx:x[4]});
    else add('circle',{cx:x[0],cy:x[1],r:x[2],...(x.length===3?{fill:'currentColor'}:{})});
  }
  return s;
}
/** A key cap. */
export const kbd=(k:string):HTMLElement=>h('kbd','ak-kbd',undefined,k);
/** A positive integer with thousands separators. */
export const num=(n:number):string=>String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g,',');
export interface Copier{copy(text:string):void;dispose():void}
/** What a Copy button does. `copy` writes `text` to the clipboard, then calls `shown(true)`, and `shown(false)` 2 s later. Without a clipboard, or when the write is refused, `select` runs and `status` says which keys copy. `dispose` stops the 2 s timer and drops a write still pending. */
export function copier(status:HTMLElement,shown:(on:boolean)=>void,select?:()=>void):Copier{
  let t:ReturnType<typeof setTimeout>|undefined,g=0;
  const stop=()=>{clearTimeout(t);t=undefined;},manual=()=>{if(t!==undefined){stop();shown(false);}select?.();status.textContent='Press Ctrl+C or Cmd+C to copy.';};
  return {dispose:()=>{g++;stop();},copy:text=>{
    const c=typeof navigator!=='undefined'?navigator.clipboard:undefined;if(!c){manual();return;}
    const k=++g;c.writeText(text).then(()=>{if(k!==g)return;stop();shown(true);t=setTimeout(()=>{t=undefined;shown(false);},2000);},()=>{if(k===g)manual();});
  }};
}
/** Runs `f` before the next paint, or after 16 ms where a host has no animation frames. */
export const frame=(f:()=>void):void=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(f);else setTimeout(f,16);};
