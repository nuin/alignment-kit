// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {LIGHT,readColors} from '../src/browser/colors';

describe('series tokens',()=>{
  const hex=(h:string)=>{const f=h.length===4?'#'+[...h.slice(1)].map(x=>x+x).join(''):h;return [1,3,5].map(i=>parseInt(f.slice(i,i+2),16));};
  const lum=(h:string)=>{const k=hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return k[0]*.2126+k[1]*.7152+k[2]*.0722;};
  const ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
  const css=readFileSync('src/browser/style.css','utf8'),get=(n:string,from:number)=>new RegExp('--ak-'+n+':(#[0-9a-f]{3,6})').exec(css.slice(from))![1];
  const dark=css.indexOf('data-theme=dark'),auto=css.indexOf('data-theme=auto');
  const SIM:(number[][]|undefined)[]=[undefined,[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]];
  const lin=(h:string)=>hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const lab=(h:string,M?:number[][])=>{
    const q=lin(h),[r,g,b]=M?M.map(m=>Math.min(1,Math.max(0,m[0]*q[0]+m[1]*q[1]+m[2]*q[2]))):q,l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
    return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s];
  };
  const least=(cols:string[],M?:number[][])=>{let d=Infinity;cols.forEach((a,i)=>cols.slice(i+1).forEach(b=>{const x=lab(a,M),y=lab(b,M);d=Math.min(d,100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]));}));return +d.toFixed(1);};
  const L=['#167f8c','#15068a','#ed5f18','#7b2bcf','#7581e6','#53446e','#0a5e14','#482204'],D=['#45c4cf','#5761ff','#db2a3d','#7b6e8d','#d9daff','#a183ea','#6fb511','#d6a58a'],K=[1,2,3,4,5,6,7,8];
  it('the 8 series tokens hold the spec values in light, dark and auto, and series 1 is signal-pos',()=>{
    expect(K.map(k=>get('series-'+k,0))).toEqual(L);expect(K.map(k=>get('series-'+k,dark))).toEqual(D);expect(K.map(k=>get('series-'+k,auto))).toEqual(D);
    for(const f of [0,dark,auto])expect(get('series-1',f)).toBe(get('signal-pos',f));
  });
  it('LIGHT.series equals the light block and readColors reads --ak-series-k',()=>{
    expect(LIGHT.series).toEqual(L);
    const el=document.createElement('div');el.style.setProperty('--ak-series-3','#000001');expect(readColors(el).series).toEqual([...L.slice(0,2),'#000001',...L.slice(3)]);
  });
  it('each series token is 3:1 or more on bg and on panel of its theme',()=>{
    for(const f of [0,dark])for(const k of K)for(const b of ['bg','panel'])expect(ratio(get('series-'+k,f),get(b,f)),`series-${k} on ${b} from ${f}`).toBeGreaterThanOrEqual(3);
  });
  it('the series colors keep the measured distances in normal, deuteranopia and protanopia vision',()=>{
    expect(SIM.map(M=>least(['#6583b4','#b0764f'],M))).toEqual([16.9,16.4,14.9]);
    expect(SIM.map(M=>least(L.slice(0,2),M))).toEqual([30,25.4,26.6]);expect(SIM.map(M=>least(L.slice(0,4),M))).toEqual([23.2,15.2,14.8]);expect(SIM.map(M=>least(L,M))).toEqual([16.9,11.7,11.9]);
    expect(SIM.map(M=>least(D.slice(0,2),M))).toEqual([28.1,24.9,26.4]);expect(SIM.map(M=>least(D.slice(0,4),M))).toEqual([19,14,12.7]);expect(SIM.map(M=>least(D,M))).toEqual([14.7,9.8,9.8]);
  });
});
