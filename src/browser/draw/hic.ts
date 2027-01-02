import {rgb,type Colors} from '../colors';
import type {HicData} from '../data/types';
import type {Painter,ViewWindow} from '../painter';

// Pans within the fetched interval reuse the same texture. The horizontal
// and vertical axes show the same interval, increasing right and down.
const textures=new WeakMap<HicData,{color:string;rgba:Uint8ClampedArray}>();
export function drawHic(p:Painter,d:HicData,v:ViewWindow,h:number,c:Colors){
  if(!d.n||!d.max)return;
  let t=textures.get(d);
  if(!t||t.color!==c.accent){
    const rgba=new Uint8ClampedArray(d.values.length*4),[r,g,b]=rgb(c.accent)??[36,99,166];
    const scale=220/Math.log1p(d.max);
    for(let i=0;i<d.values.length;i++){
      const n=d.values[i];if(!n)continue;
      const j=i*4;
      rgba[j]=r;rgba[j+1]=g;rgba[j+2]=b;rgba[j+3]=35+Math.log1p(n)*scale;
    }
    textures.set(d,t={color:c.accent,rgba});
  }
  const span=v.end-v.start,offset=(d.first*d.bin-v.start)/span,scale=d.n*d.bin/span;
  p.pixels(offset*v.width,offset*h,scale*v.width,scale*h,d.n,d.n,t.rgba,t);
}
export function readHic(d:HicData,v:ViewWindow,h:number,x:number,y:number){
  if(!d.n||x<0||y<0||x>=v.width||y>=h)return [];
  const at=(f:number)=>Math.floor((v.start+(v.end-v.start)*f)/d.bin)-d.first;
  const i=at(x/v.width),j=at(y/h);
  if(i<0||j<0||i>=d.n||j>=d.n)return [];
  const label=(k:number)=>{const a=(d.first+k)*d.bin;return (a+1)+'–'+Math.min(a+d.bin,v.len??Infinity);};
  return [{text:v.contig+' '+label(i)+' × '+label(j)},{text:'Observed contacts: '+d.values[j*d.n+i]}];
}
