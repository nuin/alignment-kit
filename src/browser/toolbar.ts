import {frame,h,icon,kbd,type IconName} from './dom';
import {formatLocus,tokenAt,tokens} from './locus';
import {MAX_PX_PER_BASE,spanText} from './nav';
import type {NameHit} from './types';
export type Theme='auto'|'light'|'dark';
/** The order the Theme button cycles in. */
export const THEMES:Theme[]=['auto','light','dark'];
/** The Tab stops of a panel: a segmented control is one, through its checked segment; a hidden file input and a hidden element are none. */
const FOCUS='button:not([disabled]):not([tabindex="-1"]),input:not([hidden]):not([type=file]):not([disabled]),textarea,select,.ak-work input[type=file]:not([hidden]),a[href],[tabindex="0"]';
const stops=(el:HTMLElement)=>[...el.querySelectorAll<HTMLElement>(FOCUS)].filter(x=>!x.closest('[hidden]')&&x.checkVisibility?.()!==false);
interface Open{name:string;el:HTMLElement;host:HTMLElement;opener?:HTMLElement;back?:HTMLElement;modal:boolean;sticky?:boolean;onClose?:()=>void}
/** How a panel opens. `mount` is the parent, the root without it. `sticky` keeps it open while the pointer presses elsewhere (the detail panel). `focus:'opener'` returns focus to the opener, not to the element that had it. `scrim` puts a bottom sheet (a root under 560 px) on a scrim. `anchor` places it at its opener on a root of 560 px or more, or at `at` for a panel that no control opens. `quiet` leaves focus where it is. */
export interface ShowOpts{mount?:HTMLElement;sticky?:boolean;focus?:'opener';scrim?:boolean;anchor?:boolean;at?:HTMLElement;quiet?:boolean;onClose?:()=>void}
/**
 * The open menus, sheets and dialogs of one browser, the top one last.
 *
 * While any is open the root carries `--ak-vt`, `--ak-vb` and `--ak-vh` in px: the hidden part above the visual viewport, the hidden part below it and the visible height between. They follow scroll and resize once per frame and go when the last panel closes.
 */
export class Panels{
  private list:Open[]=[];private queued=false;private vv?:EventTarget;
  constructor(private root:HTMLElement){}
  private tick=()=>{if(this.queued)return;this.queued=true;frame(()=>{this.queued=false;if(this.list.length)this.place();});};
  private place():void{
    const r=this.root.getBoundingClientRect(),v=(globalThis as {visualViewport?:{offsetTop:number;height:number}|null}).visualViewport,top=v?v.offsetTop:0,ht=v?v.height:typeof innerHeight==='number'?innerHeight:r.height;
    const cl=(n:number)=>Math.max(0,Math.min(n,r.height)),vt=cl(top-r.top),vb=cl(r.bottom-(top+ht)),s=this.root.style;
    s.setProperty('--ak-vt',vt+'px');s.setProperty('--ak-vb',vb+'px');s.setProperty('--ak-vh',r.height-vt-vb+'px');
  }
  private listen(on:boolean):void{
    const f=on?'addEventListener':'removeEventListener';
    if(on)this.vv=(globalThis as {visualViewport?:EventTarget|null}).visualViewport??undefined;
    if(typeof window!=='undefined'){window[f]('scroll',this.tick,true);window[f]('resize',this.tick);}
    this.vv?.[f]('resize',this.tick);this.vv?.[f]('scroll',this.tick);
    if(!on)for(const p of ['--ak-vt','--ak-vb','--ak-vh'])this.root.style.removeProperty(p);
  }
  /** A popover under its opener, moved up, then left, until it lies inside the visible part of the root with an 8 px margin. */
  private anchor(el:HTMLElement,opener:HTMLElement):void{
    const r=this.root.getBoundingClientRect(),o=opener.getBoundingClientRect(),s=this.root.style,vt=parseFloat(s.getPropertyValue('--ak-vt'))||0,vh=parseFloat(s.getPropertyValue('--ak-vh'))||r.height;
    const w=el.offsetWidth,hh=el.offsetHeight;let top=o.bottom-r.top+4,left=o.left-r.left;
    if(top+hh>vt+vh-8)top=o.top-r.top-hh-4;
    top=Math.max(vt+8,top);left=Math.max(8,Math.min(left,r.width-8-w));
    el.style.top=top+'px';el.style.left=left+'px';
  }
  /** True while the named panel is open, or any panel without a name. */
  has(name?:string):boolean{return name===undefined?this.list.length>0:this.list.some(p=>p.name===name);}
  /** True while a panel other than the detail panel is open: the single-key shortcuts wait for it. */
  blocking():boolean{return this.list.some(p=>p.name!=='detail'&&!p.el.hasAttribute('data-pinned'));}
  /** Opens `el` over the root and moves focus into it. A modal panel sits on a scrim, traps Tab and closes on a press on the scrim. `opener` gets `aria-expanded`; focus returns to the element that had it, or to the opener. */
  show(name:string,el:HTMLElement,opener?:HTMLElement,modal=false,o:ShowOpts={}):void{
    if(this.has(name))return;
    const a=document.activeElement,back=o.focus==='opener'&&opener?opener:a instanceof HTMLElement&&this.root.contains(a)?a:opener;
    opener?.scrollIntoView?.({block:'nearest'});opener?.setAttribute('aria-expanded','true');
    const sheet=!modal&&!!o.scrim&&this.root.clientWidth<560,host=modal||sheet?h('div','gb:absolute gb:inset-0 gb:z-20 gb:bg-scrim gb:rounded-lg',undefined,el):el;
    if(modal||sheet)host.addEventListener('pointerdown',e=>{if(e.target===host)this.close();});
    if(modal){
      el.addEventListener('keydown',e=>{
        if(e.key!=='Tab')return;const f=stops(el),i=f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length]?.focus();
      });
    }
    (o.mount??this.root).append(host);this.list.push({name,el,host,opener,back,modal,sticky:o.sticky,onClose:o.onClose});
    if(this.list.length===1)this.listen(true);
    const at=o.at??opener;this.place();if(o.anchor&&at&&!sheet&&this.root.clientWidth>=560)this.anchor(el,at);
    if(!o.quiet)(stops(el)[0]??el).focus();
  }
  /** Closes the top panel, or the named one, and returns focus. False when none is open. */
  close(name?:string):boolean{
    const i=name===undefined?this.list.length-1:this.list.findIndex(p=>p.name===name);if(i<0)return false;
    const [p]=this.list.splice(i,1);
    p.host.remove();p.opener?.setAttribute('aria-expanded','false');if(!this.list.length)this.listen(false);
    if(p.back?.isConnected)p.back.focus();
    p.onClose?.();return true;
  }
  /** A press at `t`: a top panel that is not modal closes unless the press is inside it or on its opener. A sticky panel stays. */
  outside(t:EventTarget|null):void{const p=this.list[this.list.length-1];if(p&&!p.modal&&!p.sticky&&!p.el.hasAttribute('data-pinned')&&t instanceof Node&&!p.el.contains(t)&&!p.opener?.contains(t))this.close();}
  destroy():void{while(this.close());}
}
/** A row of the name list: a hit with the name of its track, or of its file when no track holds it. */
export interface NameRow extends NameHit{label:string}
export interface ToolbarHooks{
  /** Go to a locus or a feature name; false when the text names neither, and a string is the error line to show. `picks[i]` is the hit the reader picked for token `i` of the text, which opens that copy of a repeated name. A promise is a name index lookup: the field waits for it with `aria-busy`, and `live` turns false once typing or a second Enter has passed it, so it must not move the view. */
  go(text:string,live:()=>boolean,picks?:(NameHit|undefined)[]):boolean|string|Promise<boolean|string>;
  /** The names for the list under the locus field; `undefined` for a locus, which is not searched. Absent without a name index. */
  suggest?:(q:string)=>Promise<NameRow[]>|undefined;
  /** Go to a row of the list; false when the view did not move. Absent without a name index. */
  pick?:(h:NameHit)=>Promise<boolean>;
  zoom(factor:number):void;
  /** Open the track selector, the export dialog, the share panel or the Highlights panel. */
  panel(name:'tracks'|'export'|'share'|'highlights'|'keys',opener:HTMLElement):void;
  /** Load the toolbar menus on demand. */
  menu(name:'Zoom'|'More',open:(show:typeof import('./menu').toolbarMenu)=>void):void;
  /** Switch to the next theme and return it. */
  theme():Theme;
}
export interface Toolbar{el:HTMLElement;input:HTMLInputElement;
  /** Writes the locus and the span chip. The field keeps its text while it has focus or holds invalid input. */
  locus(text:string,span:string):void;
  scale(span:number,length:number,width:number):void;
  theme(t:Theme):void;
  /** Opens the shortcuts sheet. */
  keys():void;
  /** Reads the `suggest` and `pick` hooks again: the locus field is a combobox with a name list while both exist. Call it when the name index comes or goes. */
  names():void;
  /** Shows `text` on the line under the locus field for 6 seconds, for sighted users; an error of the field itself stays. */
  status(text:string):void;
}
let uid=0;
/** The locus field of UI spec section 4 with its error line and, while the `suggest` and `pick` hooks exist, the name list of a combobox. */
function locusField(hk:ToolbarHooks):Pick<Toolbar,'input'|'locus'|'names'|'status'>&{field:HTMLElement}{
  const id=`ak-locus-${++uid}`,input=h('input','',{'aria-label':'Locus or feature name',spellcheck:'false',autocomplete:'off','aria-describedby':id}) as HTMLInputElement,chip=h('span','ak-chip',{title:'Width of the view'});
  const note=h('span','gb:absolute gb:left-0 gb:top-full gb:mt-1 gb:z-10 gb:bg-bg gb:bd gb:rounded-sm gb:px-1.5 gb:text-xs gb:text-danger gb:whitespace-nowrap',{id,'aria-live':'polite',hidden:true});
  const field=h('div','gb:relative gb:min-w-0 gb:w-[316px] gb:@max-narrow:w-auto gb:@max-narrow:flex-1',undefined,
    h('label','ak-field gb:w-full',undefined,h('span','gb:text-muted',undefined,icon('search',14)),input,chip,h('span','gb:@max-mid:hidden',undefined,kbd('/'))),note);
  const UNAVAIL='Name search unavailable';let bad=false,cur='';
  // One counter for the name searches and the lookups of Enter: typing, Enter and a pick each pass what was pending.
  let gen=0,list:HTMLElement|undefined,rows:NameRow[]=[],asked='',act=-1,at:[number,number]=[0,0],pk:{t:string;r:number;h:NameHit}[]=[],timer:ReturnType<typeof setTimeout>|undefined;
  const lid=`ak-names-${uid}`,COMBO={role:'combobox','aria-autocomplete':'list','aria-controls':lid,'aria-expanded':'false'};
  // The line under the field: an error in view, or a count that only assistive technology gets (`data-sr`). With a name list it stays rendered while empty, so a count written into it is announced.
  const say=(text:string,sr=false)=>{note.textContent=text;note.hidden=!text&&!list;note.toggleAttribute('data-sr',sr||!text);};
  const invalid=(t?:string,msg?:string)=>{bad=t!==undefined;if(bad)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');say(bad?msg??`No contig or feature named ${t}`:'');};
  const open=()=>!!list&&!list.hidden;
  // With whitespace in the text the name list follows the token under the caret; without, the whole text as in 0.7.0.
  const multi=()=>/\s/.test(input.value.trim()),span=():[number,number]=>tokenAt(input.value,input.selectionStart??input.value.length);
  const qry=()=>{if(!multi())return input.value.trim();const[s,e]=span();return tokens(input.value.slice(s,e))?.[0]??'';};
  const mark=(i:number)=>{
    act=i;[...list!.children].forEach((o,j)=>o.setAttribute('aria-selected',String(j===i)));
    if(i<0)input.removeAttribute('aria-activedescendant');else{input.setAttribute('aria-activedescendant',`${lid}-${i}`);list!.children[i].scrollIntoView?.({block:'nearest'});}
  };
  const shut=()=>{clearTimeout(timer);if(!list)return;if(note.hasAttribute('data-sr'))say('');rows=[];asked='';list.replaceChildren();list.hidden=true;input.setAttribute('aria-expanded','false');mark(-1);};
  // The end of a lookup: the field shows the new locus and lets go of focus, or the error line shows. `stay` keeps the open list of the same text open in place of the error.
  const settle=(n:number,t:string,x:boolean|string,stay=false)=>{
    if(n!==gen)return;input.removeAttribute('aria-busy');
    if(x===true){shut();invalid();input.blur();input.value=cur;}else if(!(stay&&(x===false||typeof x==='string'&&x.startsWith(qry()+' is '))&&open()&&asked===qry())){shut();invalid(t,x||undefined);}
  };
  // Enter inside the 150 ms wait finds no list yet: the name list of the same text is asked once before the error shows.
  const retry=(n:number,t:string)=>{
    if(n!==gen)return;const q=qry(),p=q.length>=2?hk.suggest?.(q):undefined;if(!p){settle(n,t,false);return;}
    void p.then(hs=>{if(n!==gen)return;if(hs.length){input.removeAttribute('aria-busy');shut();if(document.activeElement===input)show(q,hs);}else settle(n,t,false);},()=>settle(n,t,UNAVAIL));
  };
  const choose=(i:number)=>{
    const r=rows[i];if(!r||r.missing||!hk.pick)return;
    if(multi()){
      const v=input.value,[s,e]=at,rest=v.slice(0,s)+v.slice(e),other=!!rest.trim();
      if(other&&r.name.includes('"')){invalid(r.name,'A name with a double quote opens alone; clear the other names first.');return;}
      const nm=other&&/\s/.test(r.name)?`"${r.name}"`:r.name,k=(tokens(v.slice(0,s))??[]).filter(x=>x===r.name).length;
      pk=pk.filter(x=>!(x.t===r.name&&x.r===k));pk.push({t:r.name,r:k,h:r});
      input.value=v.slice(0,s)+nm+v.slice(e);input.setSelectionRange?.(s+nm.length,s+nm.length);clearTimeout(timer);run(input.value.trim());return;
    }
    const n=++gen;clearTimeout(timer);input.setAttribute('aria-busy','true');void hk.pick(r).then(x=>settle(n,r.name,x),()=>settle(n,r.name,false));
  };
  const run=(t:string)=>{
    const n=++gen,seen=new Map<string,number>(),keep:typeof pk=[],picks=(tokens(t)??[]).map(x=>{const k=seen.get(x)??0,m=pk.find(y=>y.t===x&&y.r===k);seen.set(x,k+1);if(m)keep.push(m);return m?.h;}),r=hk.go(t,()=>n===gen,picks);pk=keep;
    if(typeof r==='object'){input.setAttribute('aria-busy','true');void r.then(x=>x===false&&!(open()&&asked===qry())?retry(n,t):settle(n,t,x,true),()=>settle(n,t,false,true));}else settle(n,t,r,true);
  };
  const show=(q:string,hs:NameRow[])=>{
    rows=hs.slice(0,10);asked=q;
    list!.replaceChildren(...rows.map((r,i)=>{
      const o=h('div','ak-item',{role:'option',id:`${lid}-${i}`,'aria-selected':'false','aria-disabled':r.missing&&'true'},h('span','gb:semibold gb:truncate',undefined,r.name),h('span','gb:text-xs gb:text-muted gb:whitespace-nowrap',undefined,r.type),h('span','gb:flex-1'),
        ...(r.missing?[h('span','gb:text-xs gb:text-muted gb:whitespace-nowrap',undefined,`${r.contig} is not in this assembly`)]:[h('span','gb:font-mono gb:text-xs gb:text-muted gb:whitespace-nowrap',undefined,formatLocus(r)),h('span','gb:text-xs gb:text-muted gb:truncate gb:max-w-[250px] gb:@max-narrow:hidden',undefined,r.label)]));
      o.addEventListener('click',()=>choose(i));return o;
    }));
    list!.hidden=!rows.length;input.setAttribute('aria-expanded',String(rows.length>0));mark(-1);say(`${rows.length} ${rows.length===1?'name':'names'} found`,true);
  };
  const names=()=>{
    const on=!!(hk.suggest&&hk.pick);if(on===!!list)return;
    if(on){
      // A press on the list leaves focus in the field, so the click still finds the list open.
      list=h('div','ak-pop gb:absolute gb:left-0 gb:top-full gb:mt-1 gb:z-30 gb:p-1 gb:min-w-full gb:w-max gb:max-w-[520px] gb:@max-narrow:max-w-[calc(100cqw-16px)] gb:max-h-[320px] gb:overflow-auto',{role:'listbox',id:lid,'aria-label':'Names',hidden:true});
      list.addEventListener('mousedown',e=>e.preventDefault());field.append(list);for(const [k,v] of Object.entries(COMBO))input.setAttribute(k,v);
    }else{shut();gen++;input.removeAttribute('aria-busy');list!.remove();list=undefined;for(const k in COMBO)input.removeAttribute(k);}
    if(!bad)say('');
  };
  input.addEventListener('keydown',e=>{
    // A key that belongs to an input method editor: Enter there commits the composed text.
    if(e.isComposing||e.keyCode===229)return;
    // Escape drops a search that is still running, with or without an open list, so its answer cannot open the list again. A lookup of Enter keeps its own state.
    if(e.key==='Escape'&&!input.hasAttribute('aria-busy')){gen++;clearTimeout(timer);}
    if(open()){
      const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0,ok=rows.flatMap((r,i)=>r.missing?[]:[i]);
      if(d){e.preventDefault();if(ok.length)mark(ok[act<0?d>0?0:ok.length-1:(ok.indexOf(act)+d+ok.length)%ok.length]);return;}
      // Escape stops here, so the panels under it stay open.
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();shut();return;}
      if(e.key==='Tab'){shut();return;}
      if(e.key==='Enter'&&act>=0){choose(act);return;}
    }
    if(e.key!=='Enter')return;clearTimeout(timer);run(input.value.trim());
  });
  input.addEventListener('input',()=>{
    gen++;input.removeAttribute('aria-busy');invalid();clearTimeout(timer);if(!list)return;
    mark(-1);const q=qry(),n=gen;at=span();if(q.length<2||multi()&&!q.startsWith(asked)){shut();if(q.length<2)return;}
    timer=setTimeout(()=>{
      const p=hk.suggest?.(q);if(!p){shut();return;}
      void p.then(hs=>{if(n===gen&&list&&document.activeElement===input&&qry()===q)show(q,hs);},()=>{if(n===gen){shut();say(UNAVAIL);}});
    },150);
  });
  input.addEventListener('blur',()=>shut());
  names();
  let st:ReturnType<typeof setTimeout>|undefined;
  return {field,input,names,status:t=>{if(bad)return;say(t);clearTimeout(st);st=setTimeout(()=>{if(!bad&&note.textContent===t)say('');},6000);},locus:(text,span)=>{chip.textContent=span;cur=text;pk=[];if(!bad&&document.activeElement!==input)input.value=text;}};
}
/** The toolbar of UI spec section 4: locus field, zoom out, zoom in, Tracks, Export, Share, Highlights, Theme, Keyboard shortcuts and, under 560 px, More. */
export function toolbar(panels:Panels,hk:ToolbarHooks,theme:Theme):Toolbar{
  const btn=(cls:string,label:string,ic:IconName,text?:string,attrs:Record<string,string|boolean>={})=>h('button',cls,{type:'button','aria-label':label,...attrs},icon(ic),...(text?[h('span','gb:@max-mid:hidden',undefined,text)]:[]));
  const pop={'aria-haspopup':'dialog','aria-expanded':'false'};
  const lf=locusField(hk),{field,input}=lf;
  const out=btn('ak-btn','Zoom out','minus',undefined,{'data-icon':true}),inn=btn('ak-btn','Zoom in','plus',undefined,{'data-icon':true});
  const slider=h('input','',{type:'range',min:0,max:1000,'aria-label':'Zoom level'}) as HTMLInputElement;
  const preset=h('button','ak-btn',{type:'button','aria-label':'Zoom presets','aria-haspopup':'menu','aria-expanded':'false'},'Zoom',icon('chev',12));
  let current=1,wide=1,close=1,contig=0;
  // Equal distances on the slider give equal zoom factors, even on long chromosomes.
  slider.oninput=()=>hk.zoom(current/(wide*(close/wide)**(+slider.value/1000)));
  const tracks=btn('ak-btn','Tracks','layers','Tracks',pop),exp=btn('ak-btn gb:@max-narrow:hidden','Export','export','Export',pop),share=btn('ak-btn gb:@max-narrow:hidden','Share','link','Share',pop),marks=btn('ak-btn gb:@max-narrow:hidden','Highlights','mark','Highlights',pop);
  const th=btn('ak-btn gb:@max-narrow:hidden','Theme: '+theme,'theme',undefined,{'data-icon':true}),keys=btn('ak-btn gb:@max-narrow:hidden','Keyboard shortcuts','keys',undefined,{'data-icon':true,...pop});
  const more=btn('ak-btn gb:@narrow:hidden','More: export, share, highlights, theme, shortcuts','more',undefined,{'data-icon':true,'aria-haspopup':'menu','aria-expanded':'false'});
  const el=h('div','gb:flex gb:items-center gb:gap-1 gb:px-2 gb:py-1.5',{role:'toolbar','aria-label':'Genome browser'},field,
    h('div','ak-zoom',{role:'group','aria-label':'Zoom'},preset,out,slider,inn),h('span','gb:flex-1 gb:@max-narrow:hidden'),tracks,exp,share,marks,
    h('span','gb:w-px gb:h-4 gb:bg-line gb:mx-1 gb:@max-narrow:hidden'),th,keys,more);
  let now=theme;
  const showKeys=()=>{hk.panel('keys',keys);};
  const api:Toolbar={el,input,keys:showKeys,names:lf.names,status:lf.status,locus:lf.locus,
    scale:(span,length,width)=>{
      current=span;
      wide=length||Math.max(span,1e9);
      close=Math.max(1,width/MAX_PX_PER_BASE);
      contig=length;
      slider.disabled=close>=wide;
      slider.value=String(slider.disabled?0:Math.round(1000*Math.log(span/wide)/Math.log(close/wide)));
      slider.setAttribute('aria-valuetext',spanText(span));
    },
    theme:t=>{now=t;th.setAttribute('aria-label','Theme: '+t);}};
  out.addEventListener('click',()=>hk.zoom(0.5));inn.addEventListener('click',()=>hk.zoom(2));
  tracks.addEventListener('click',()=>hk.panel('tracks',tracks));exp.addEventListener('click',()=>hk.panel('export',exp));share.addEventListener('click',()=>hk.panel('share',share));marks.addEventListener('click',()=>hk.panel('highlights',marks));
  th.addEventListener('click',hk.theme);keys.addEventListener('click',showKeys);
  const menu=(name:'Zoom'|'More',button:HTMLElement)=>{
    button.onclick=()=>{
      if(!panels.close(name))hk.menu(name,show=>show(panels,name,button,hk,now,current,contig,close));
    };
  };
  menu('Zoom',preset);menu('More',more);
  return api;
}
