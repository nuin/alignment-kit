import { createSyntenyViewer } from '../src/synteny';
import type { SyntenyViewer } from '../src/synteny/viewer';
import '../src/style.css';
declare global {interface Window {synBench:{load(url:string,detail?:'auto'|'full',batchAbove?:number):Promise<number>;readout():string;pan(ms:number,span:number,step:number,contig:string,len:number):Promise<{p50Ms:number;p95Ms:number;updates:number}>;show(region:string):Promise<number>;redraw(ms:number):Promise<{intervalP50Ms:number;drawP50Ms:number;drawP95Ms:number;intervalP95Ms:number;frames:number}>;heapMiB():number;dispose():void}}}
let viewer:SyntenyViewer|undefined;
const raf0=requestAnimationFrame.bind(window),frame=()=>new Promise<number>(r=>raf0(r));
const host=()=>document.getElementById('host')!;
window.synBench={
  async load(url,detail='full',batchAbove){
    host().textContent='';viewer=createSyntenyViewer(host(),{hash:false,detail,...batchAbove===undefined?{}:{batchAbove}});
    const t=performance.now();await viewer.load({alignments:{url},targetName:'T',queryName:'Q'});await frame();await frame();return performance.now()-t;
  },
  /** One update is goto() on a new window of `span` bases plus the next animation frame. Window position steps by `step` bases. */
  async pan(ms,span,step,contig,len){
    const dts:number[]=[],t0=performance.now();let i=0;
    while(performance.now()-t0<ms){const a=(i++*step)%Math.max(1,len-span),t=performance.now();await viewer!.goto(`${contig}:${a+1}-${a+span}`);await frame();dts.push(performance.now()-t);}
    dts.sort((a,b)=>a-b);return {p50Ms:dts[Math.floor(dts.length/2)]??0,p95Ms:dts[Math.floor(dts.length*0.95)]??0,updates:dts.length};
  },
  /** goto() on a window, then the ribbon count the viewer reports in its readout (-1 when it shows level-of-detail bins). */
  async show(region){await viewer!.goto(region);await frame();await frame();const m=/(\d[\d,]*) ribbons/.exec(document.querySelector('.ak-synteny-readout')?.textContent??'');return m?+m[1].replace(/,/g,''):-1;},
  /** Alternates the opacity mode every frame so each frame redraws every visible ribbon. Draw time is the duration of the viewer's own animation-frame callback. */
  async redraw(ms){
    const durs:number[]=[],dts:number[]=[],orig=window.requestAnimationFrame;
    window.requestAnimationFrame=cb=>orig(t=>{const s=performance.now();cb(t);durs.push(performance.now()-s);});
    let last=await frame(),i=0;const t0=last;
    try{while(last-t0<ms){viewer!.setOptions({opacity:i++%2?'relative':'absolute'});const now=await frame();dts.push(now-last);last=now;}}finally{window.requestAnimationFrame=orig;}
    const q=(a:number[],p:number)=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length*p)]??0;};
    return {drawP50Ms:q(durs,0.5),drawP95Ms:q(durs,0.95),intervalP95Ms:q(dts,0.95),intervalP50Ms:q(dts,0.5),frames:dts.length};
  },
  readout(){return document.querySelector('.ak-synteny-readout')?.textContent??'';},
  heapMiB(){return ((performance as any).memory?.usedJSHeapSize??0)/2**20;},
  dispose(){viewer?.destroy();viewer=undefined;host().textContent='';}
};
