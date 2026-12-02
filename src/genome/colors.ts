const hex=(c:string)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mix=(a:string,b:string,t:number)=>{const x=hex(a),y=hex(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');};
/** Mockup palette. The light amber is the mockup's #e8a21f darkened to reach 3:1 on white. */
const stops=(dark:boolean)=>dark?['#e0605a','#e0a23b','#4f8fe0']:['#d6453d','#c3881a','#2f6fc7'];
const ramp=(dark:boolean,t:number)=>{const s=stops(dark);t=Math.min(1,Math.max(0,t));return t<.5?mix(s[0],s[1],t*2):mix(s[1],s[2],t*2-1);};
export const depthColors=(dark:boolean,n:number):string[]=>Array.from({length:Math.max(1,n)},(_,i)=>ramp(dark,n<2?1:i/(n-1)));
export const continuous=(dark:boolean,d:number,max:number):string=>ramp(dark,max>0&&d>0?d/max:0);
/** No call, hom-ref, het, hom-alt, filtered. Mockup hues; the two neutrals are darkened (light) or lightened (dark) from the mockup until they reach 3:1, and hom-ref stays distinct from no-call. */
export const genotypeColors=(dark:boolean):string[]=>dark?['#636e7a','#7f97ae','#e0a23b','#d6453d','#8a6bd1']:['#8d949b','#6f8aa3','#c3881a','#d6453d','#7a5cc4'];
export const GT_NAMES=['no call','hom-ref','het','hom-alt','filtered'];
export interface Chrome{bg:string;ink:string;muted:string;line:string;accent:string;font:string}
/** Fallback for the --ak-* tokens; the viewer passes the computed values. */
export const chrome=(dark:boolean):Chrome=>dark?{bg:'#172333',ink:'#e3ecf5',muted:'#a5b7c8',line:'#354356',accent:'#82b5ef',font:'system-ui, sans-serif'}:{bg:'#ffffff',ink:'#243447',muted:'#586b80',line:'#d7e0e7',accent:'#2463a6',font:'system-ui, sans-serif'};
export const background=(dark:boolean)=>dark?'#172333':'#ffffff';
