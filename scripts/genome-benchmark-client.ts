import { createGenomeViewer } from '../src/genome';
import type { GenomeViewer } from '../src/genome';
import '../src/style.css';
declare global {interface Window {genomeBench:{prepare(samples:number,exons:number):number;load():Promise<number>;pan(ms:number):Promise<{p95FrameMs:number;frames:number}>;dispose():void}}}
const rng=(s:number)=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^(s>>>15),1|s);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};
let blob:Blob,viewer:GenomeViewer|undefined;
const frame=()=>new Promise<number>(r=>requestAnimationFrame(r));
window.genomeBench={
  prepare(ns,ni){
    const r=rng(1),parts:string[]=[],head=['chrom','start','end','name'];for(let i=0;i<ns;i++)head.push(`S${i+1}`);parts.push(head.join('\t')+'\n');
    let rows:string[]=[];
    for(let j=0;j<ni;j++){
      const c=`chr${1+Math.floor(j/50000)}`,s=(j%50000)*1000,v:(string|number)[]=[c,s,s+150,`t${j}`],b=20+60*r();
      for(let i=0;i<ns;i++)v.push((b*(0.8+0.4*r())).toFixed(1));
      rows.push(v.join('\t'));
      if(rows.length===2000){parts.push(rows.join('\n')+'\n');rows=[];}
    }
    if(rows.length)parts.push(rows.join('\n')+'\n');
    blob=new Blob(parts);return blob.size;
  },
  async load(){
    const host=document.getElementById('host')!;host.textContent='';viewer=createGenomeViewer(host);
    const t=performance.now();await viewer.load({coverage:blob});await frame();await frame();return performance.now()-t;
  },
  async pan(ms){
    const el=document.querySelector<HTMLElement>('.ak-genome [role=group]')!,dts:number[]=[];let last=performance.now(),i=0;const t0=last;
    while(last-t0<ms){
      const now=await frame();dts.push(now-last);last=now;i++;
      el.scrollLeft=(i*37)%Math.max(1,el.scrollWidth-el.clientWidth);el.scrollTop=(i*23)%Math.max(1,el.scrollHeight-el.clientHeight);
    }
    dts.shift();dts.sort((a,b)=>a-b);return {p95FrameMs:dts[Math.floor(dts.length*0.95)]??0,frames:dts.length};
  },
  dispose(){viewer?.destroy();viewer=undefined;document.getElementById('host')!.textContent='';}
};
