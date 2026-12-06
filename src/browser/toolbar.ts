import {frame,h,icon,kbd,type IconName} from './dom';
export type Theme='auto'|'light'|'dark';
/** The order the Theme button cycles in. */
export const THEMES:Theme[]=['auto','light','dark'];
const FOCUS='button:not([disabled]),input,a[href],[tabindex="0"]';
interface Open{name:string;el:HTMLElement;host:HTMLElement;opener?:HTMLElement;back?:HTMLElement;modal:boolean;sticky?:boolean;onClose?:()=>void}
/** How a panel opens. `mount` is the parent, the root without it. `sticky` keeps it open while the pointer presses elsewhere (the detail panel). `focus:'opener'` returns focus to the opener, not to the element that had it. `scrim` puts a bottom sheet (a root under 560 px) on a scrim. `anchor` places it at its opener on a root of 560 px or more. `quiet` leaves focus where it is. */
export interface ShowOpts{mount?:HTMLElement;sticky?:boolean;focus?:'opener';scrim?:boolean;anchor?:boolean;quiet?:boolean;onClose?:()=>void}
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
  blocking():boolean{return this.list.some(p=>p.name!=='detail');}
  /** Opens `el` over the root and moves focus into it. A modal panel sits on a scrim, traps Tab and closes on a press on the scrim. `opener` gets `aria-expanded`; focus returns to the element that had it, or to the opener. */
  show(name:string,el:HTMLElement,opener?:HTMLElement,modal=false,o:ShowOpts={}):void{
    if(this.has(name))return;
    const a=document.activeElement,back=o.focus==='opener'&&opener?opener:a instanceof HTMLElement&&this.root.contains(a)?a:opener;
    opener?.scrollIntoView?.({block:'nearest'});opener?.setAttribute('aria-expanded','true');
    const sheet=!modal&&!!o.scrim&&this.root.clientWidth<560,host=modal||sheet?h('div','gb:absolute gb:inset-0 gb:z-20 gb:bg-scrim gb:rounded-lg',undefined,el):el;
    if(modal||sheet)host.addEventListener('pointerdown',e=>{if(e.target===host)this.close();});
    if(modal){
      el.addEventListener('keydown',e=>{
        if(e.key!=='Tab')return;const f=[...el.querySelectorAll<HTMLElement>(FOCUS)],i=f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length]?.focus();
      });
    }
    (o.mount??this.root).append(host);this.list.push({name,el,host,opener,back,modal,sticky:o.sticky,onClose:o.onClose});
    if(this.list.length===1)this.listen(true);
    this.place();if(o.anchor&&opener&&!sheet&&this.root.clientWidth>=560)this.anchor(el,opener);
    if(!o.quiet)(el.querySelector<HTMLElement>(FOCUS)??el).focus();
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
  outside(t:EventTarget|null):void{const p=this.list[this.list.length-1];if(p&&!p.modal&&!p.sticky&&t instanceof Node&&!p.el.contains(t)&&!p.opener?.contains(t))this.close();}
  destroy():void{while(this.close());}
}
/** The shortcuts of UI spec section 7 as the sheet lists them: group, then rows of a label and its keys. A key of 6 or more lower-case letters is a gesture and shows as text. */
const KEYS:[string,string[][]][]=[
  ['Move',[['Pan','←','→'],['Zoom in, zoom out','+','-'],['Type a locus or a feature name','/'],['Zoom to a region','drag on the ruler'],['Zoom in 2x at a point','double-click']]],
  ['Tracks',[['Next control or track','Tab'],['Move the focused track up or down','Alt','↑','↓'],['Previous or next item in the focused track','[',']'],['Open the detail of that item','Enter']]],
  ['Panels',[['Close a menu, a panel or this sheet','Esc'],['Show this sheet','?']]]
];
/** The head of a dialog: its title and a close button. */
const head=(title:string,close:string,done:()=>void):HTMLElement=>{
  const x=h('button','ak-btn',{'data-icon':true,'data-size':'sm','aria-label':close,type:'button'},icon('x',14));x.addEventListener('click',done);
  return h('div','gb:flex gb:items-center gb:gap-2 gb:pl-3 gb:pr-2 gb:py-1.5 gb:bd-b',undefined,h('div','gb:semibold gb:text-md gb:flex-1',{role:'heading','aria-level':2},title),x);
};
function keysSheet(done:()=>void):HTMLElement{
  const cols=KEYS.map(([g,rows])=>h('div','',undefined,h('div','gb:semibold gb:pb-1.5',{role:'heading','aria-level':3},g),
    h('ul','',undefined,...rows.map(([t,...k])=>h('li','gb:flex gb:items-center gb:gap-1 gb:py-1.5 gb:bd-t',undefined,h('span','gb:flex-1',undefined,t),...k.map(x=>/^[a-z -]{6,}$/.test(x)?h('span','gb:text-muted gb:text-xs gb:whitespace-nowrap',undefined,x):kbd(x)))))));
  return h('div','ak-pop ak-sheet ak-modal gb:@narrow:w-[720px] gb:@narrow:max-w-[calc(100%-32px)]',{role:'dialog','aria-modal':'true','aria-label':'Keyboard shortcuts'},h('span','ak-grab'),
    head('Keyboard shortcuts','Close shortcuts',done),h('div','gb:grid gb:grid-cols-1 gb:@mid:grid-cols-3 gb:gap-x-6 gb:gap-y-3 gb:px-3 gb:py-3',undefined,...cols));
}
export interface ToolbarHooks{
  /** Go to a locus or a feature name; false when the text names neither. */
  go(text:string):boolean;
  zoom(factor:number):void;
  /** Open the track selector, the export dialog or the share panel. */
  panel(name:'tracks'|'export'|'share',opener:HTMLElement):void;
  /** Switch to the next theme and return it. */
  theme():Theme;
}
export interface Toolbar{el:HTMLElement;input:HTMLInputElement;
  /** Writes the locus and the span chip. The field keeps its text while it has focus or holds invalid input. */
  locus(text:string,span:string):void;
  theme(t:Theme):void;
  /** Opens the shortcuts sheet. */
  keys():void;
}
let uid=0;
/** The toolbar of UI spec section 4: locus field, zoom out, zoom in, Tracks, Export, Share, Theme, Keyboard shortcuts and, under 560 px, More. */
export function toolbar(panels:Panels,hk:ToolbarHooks,theme:Theme):Toolbar{
  const btn=(cls:string,label:string,ic:IconName,text?:string,attrs:Record<string,string|boolean>={})=>h('button',cls,{type:'button','aria-label':label,...attrs},icon(ic),...(text?[h('span','gb:@max-mid:hidden',undefined,text)]:[]));
  const pop={'aria-haspopup':'dialog','aria-expanded':'false'};
  const id=`ak-locus-${++uid}`,input=h('input','',{'aria-label':'Locus or feature name',spellcheck:'false',autocomplete:'off','aria-describedby':id}) as HTMLInputElement,chip=h('span','ak-chip',{title:'Width of the view'});
  const note=h('span','gb:absolute gb:left-0 gb:top-full gb:mt-1 gb:z-10 gb:bg-bg gb:bd gb:rounded-sm gb:px-1.5 gb:text-xs gb:text-danger gb:whitespace-nowrap',{id,'aria-live':'polite',hidden:true});
  const field=h('div','gb:relative gb:w-[316px] gb:@max-narrow:w-auto gb:@max-narrow:flex-1',undefined,
    h('label','ak-field gb:w-full',undefined,h('span','gb:text-muted',undefined,icon('search',14)),input,chip,h('span','gb:@max-mid:hidden',undefined,kbd('/'))),note);
  const out=btn('ak-btn','Zoom out','minus',undefined,{'data-icon':true}),inn=btn('ak-btn','Zoom in','plus',undefined,{'data-icon':true});
  const tracks=btn('ak-btn','Tracks','layers','Tracks',pop),exp=btn('ak-btn gb:@max-narrow:hidden','Export','export','Export',pop),share=btn('ak-btn gb:@max-narrow:hidden','Share','link','Share',pop);
  const th=btn('ak-btn gb:@max-narrow:hidden','Theme: '+theme,'theme',undefined,{'data-icon':true}),keys=btn('ak-btn gb:@max-narrow:hidden','Keyboard shortcuts','keys',undefined,{'data-icon':true,...pop});
  const more=btn('ak-btn gb:@narrow:hidden','More: export, share, theme, shortcuts','more',undefined,{'data-icon':true,'aria-haspopup':'menu','aria-expanded':'false'});
  const el=h('div','gb:flex gb:items-center gb:gap-1 gb:px-2 gb:py-1.5',{role:'toolbar','aria-label':'Genome browser'},field,
    h('div','gb:flex gb:items-center',{role:'group','aria-label':'Zoom'},out,inn),h('span','gb:flex-1 gb:@max-narrow:hidden'),tracks,exp,share,
    h('span','gb:w-px gb:h-4 gb:bg-line gb:mx-1 gb:@max-narrow:hidden'),th,keys,more);
  let now=theme,bad=false,cur='';
  const invalid=(t?:string)=>{bad=t!==undefined;if(bad)input.setAttribute('aria-invalid','true');else input.removeAttribute('aria-invalid');note.textContent=bad?`No contig or feature named ${t}`:'';note.hidden=!bad;};
  const showKeys=()=>panels.show('keys',keysSheet(()=>panels.close()),keys,true);
  const nextTheme=()=>{api.theme(hk.theme());};
  const api:Toolbar={el,input,keys:showKeys,
    locus:(text,span)=>{chip.textContent=span;cur=text;if(!bad&&document.activeElement!==input)input.value=text;},
    theme:t=>{now=t;th.setAttribute('aria-label','Theme: '+t);}};
  input.addEventListener('keydown',e=>{if(e.key!=='Enter')return;const t=input.value.trim();if(hk.go(t)){invalid();input.blur();input.value=cur;}else invalid(t);});
  input.addEventListener('input',()=>{if(bad)invalid();});
  out.addEventListener('click',()=>hk.zoom(0.5));inn.addEventListener('click',()=>hk.zoom(2));
  tracks.addEventListener('click',()=>hk.panel('tracks',tracks));exp.addEventListener('click',()=>hk.panel('export',exp));share.addEventListener('click',()=>hk.panel('share',share));
  th.addEventListener('click',nextTheme);keys.addEventListener('click',showKeys);
  more.addEventListener('click',()=>{
    if(panels.has('more')){panels.close();return;}
    const item=(text:string,run:()=>void)=>{const b=h('button','ak-item',{type:'button',role:'menuitem'},h('span','gb:flex-1',undefined,text));b.addEventListener('click',()=>{panels.close();run();});return b;};
    const items=[item('Export',()=>hk.panel('export',more)),item('Share',()=>hk.panel('share',more)),item('Theme: '+now,nextTheme),item('Keyboard shortcuts',showKeys)];
    const menu=h('div','ak-pop ak-sheet gb:p-1',{role:'menu','aria-label':'More'},...items);
    menu.addEventListener('keydown',e=>{const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;if(!d)return;e.preventDefault();items[(items.indexOf(document.activeElement as HTMLElement)+d+items.length)%items.length].focus();});
    panels.show('more',menu,more);
  });
  return api;
}
