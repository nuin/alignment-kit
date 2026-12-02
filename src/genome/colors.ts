const hex=(c:string)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mix=(a:string,b:string,t:number)=>{const x=hex(a),y=hex(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join('');};
const stops=(dark:boolean)=>dark?['#f08a6e','#e0b84a','#6fb0ee']:['#b3402a','#8a6d1f','#1f5f99'];
const ramp=(dark:boolean,t:number)=>{const s=stops(dark);t=Math.min(1,Math.max(0,t));return t<.5?mix(s[0],s[1],t*2):mix(s[1],s[2],t*2-1);};
export const depthColors=(dark:boolean,n:number):string[]=>Array.from({length:Math.max(1,n)},(_,i)=>ramp(dark,n<2?1:i/(n-1)));
export const continuous=(dark:boolean,d:number,max:number):string=>ramp(dark,max>0&&d>0?d/max:0);
export const genotypeColors=(dark:boolean):string[]=>dark?['#c8d0d8','#7f97ae','#5ccf9f','#ff8fa8','#f0b04a']:['#3a3f47','#6f8aa3','#1f7a5c','#a63d59','#b96f00'];
export const background=(dark:boolean)=>dark?'#172333':'#ffffff';
export const ink=(dark:boolean)=>dark?'#e3ecf5':'#243447';
