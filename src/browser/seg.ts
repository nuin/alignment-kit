import {h} from './dom';
/** A segmented control: a radiogroup of buttons. One is a Tab stop; Left and Right move focus and select, and wrap. `on` is the value that shows as checked. A value in `off` is `aria-disabled` and described by `desc`: a click does nothing and the arrow keys skip it. */
export function seg(label:string,opts:[string,string][],on:string,pick:(v:string)=>void,off:string[]=[],desc?:string):HTMLElement{
  const dis=(v:string)=>off.includes(v),bs=opts.map(([v,t])=>h('button','',{type:'button',role:'radio','aria-checked':String(v===on),tabindex:v===on?0:-1,'data-value':v,...dis(v)?{'aria-disabled':'true','aria-describedby':desc}:{}},t));
  const set=(i:number)=>{bs.forEach((b,k)=>{b.setAttribute('aria-checked',String(k===i));b.tabIndex=k===i?0:-1;});pick(opts[i][0]);};
  const g=h('div','ak-seg',{role:'radiogroup','aria-label':label},...bs);
  bs.forEach((b,i)=>{
    b.addEventListener('click',()=>{if(!dis(opts[i][0]))set(i);});
    b.addEventListener('keydown',e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d)return;e.preventDefault();let n=i;do n=(n+d+bs.length)%bs.length;while(dis(opts[n][0])&&n!==i);if(n===i)return;bs[n].focus();set(n);});
  });
  return g;
}
