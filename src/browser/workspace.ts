import {h,icon} from './dom';
import type {BrowserState} from './types';

/** History only spans a fixed set of open files. Never keep a closed reader alive. */
export class ViewHistory{
  private past:string[]=[];
  private future:string[]=[];
  private current='';
  private ids='';
  start!:BrowserState;
  record(s:BrowserState){
    const ids=JSON.stringify(s.tracks.map(t=>t.id).sort()),key=JSON.stringify(s);
    if(key===this.current)return;
    if(ids!==this.ids){this.past=[];this.start=JSON.parse(key);this.ids=ids;}
    else {this.past.push(this.current);if(this.past.length>40)this.past.shift();}
    this.current=key;this.future=[];
  }
  can(redo:boolean){return !!(redo?this.future:this.past).length;}
  step(redo:boolean):BrowserState|undefined{
    const v=(redo?this.future:this.past).pop();if(!v)return;
    (redo?this.past:this.future).push(this.current);this.current=v;
    return JSON.parse(v);
  }
}
export function commandBar(open:(name:string,o:HTMLElement)=>void){
  const row=h('div','ak-actions',{role:'group','aria-label':'Genome commands'});
  for(const name of ['File','Add','View','Tools','Help','Find command']){
    const find=name==='Find command';
    const b=h('button','ak-btn',{type:'button','aria-haspopup':find?'dialog':'menu','aria-expanded':'false','aria-label':name});
    if(find)b.append(icon('search'),h('span','',undefined,name));else b.append(name,icon('chev',12));
    b.onclick=()=>open(name,b);
    b.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();b.click();}};
    row.append(b);
  }
  return row;
}
