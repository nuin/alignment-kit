import {copier,h,icon,kbd,num,type Copier} from './dom';
import {cleanName,download,sizeText} from './export';
import {seg} from './seg';
import {sm} from './track-view';
import {stateText} from './session';
import type {BrowserState,Highlight} from './types';
/** The shortcuts of UI spec section 7 as the sheet lists them: group, then rows of a label and its keys. A key of 6 or more lower-case letters is a gesture and shows as text. */
const KEYS:[string,string[][]][]=[
  ['Move',[['Pan','←','→'],['Previous or next region',',','.'],['Zoom in, zoom out','+','-'],['Type a locus or a feature name','/'],['Zoom to a region','drag on the ruler'],['Zoom in 2x at a point','double-click'],['Highlight the selected item, or the view','h'],['Highlight a region','Shift','drag on the ruler']]],
  ['Tracks',[['Next control or track','Tab'],['Move the focused track up or down','Alt','↑','↓'],['Previous or next item in the focused track','[',']'],['Open the detail of that item, or read the values of a multi-signal track','Enter'],['Group reads at the nearest shared change','g'],['Move the sample cursor','↑','↓'],['Move one page of samples','PageUp','PageDown'],['First or last sample','Home','End'],['Sort the samples','s']]],
  ['Panels',[['Close a menu, a panel or this sheet','Esc'],['Show this sheet','?']]]
];
/** The head of a dialog: its title and a close button. */
const head=(title:string,close:string,done:()=>void):HTMLElement=>{
  const x=h('button','ak-btn',{'data-icon':true,'data-size':'sm','aria-label':close,type:'button'},icon('x',14));x.addEventListener('click',done);
  return h('div','gb:flex gb:items-center gb:gap-2 gb:pl-3 gb:pr-2 gb:py-1.5 gb:bd-b',undefined,h('div','gb:semibold gb:text-md gb:flex-1',{role:'heading','aria-level':2},title),x);
};
/** A row of a dialog: a muted label and its control. */
const row=(label:string,control:HTMLElement|string):HTMLElement=>h('div','gb:flex gb:items-center gb:justify-between gb:gap-3 gb:min-h-control',undefined,h('span','gb:text-muted gb:whitespace-nowrap',undefined,label),typeof control==='string'?h('span','',undefined,control):control);
/** The keyboard shortcuts sheet: modal, 3 groups of rows. */
export function keysSheet(done:()=>void):HTMLElement{
  const cols=KEYS.map(([g,rows])=>h('div','',undefined,h('div','gb:semibold gb:pb-1.5',{role:'heading','aria-level':3},g),
    h('ul','',undefined,...rows.map(([t,...k])=>h('li','gb:flex gb:items-center gb:gap-1 gb:py-1.5 gb:bd-t',undefined,h('span','gb:flex-1',undefined,t),...k.map(x=>/^[a-z -]{6,}$/.test(x)?h('span','gb:text-muted gb:text-xs gb:whitespace-nowrap',undefined,x):kbd(x)))))));
  return h('div','ak-pop ak-sheet ak-modal gb:@narrow:w-[720px] gb:@narrow:max-w-[calc(100%-32px)]',{role:'dialog','aria-modal':'true','aria-label':'Keyboard shortcuts'},h('span','ak-grab'),
    head('Keyboard shortcuts','Close shortcuts',done),h('div','gb:grid gb:grid-cols-1 gb:@mid:grid-cols-3 gb:gap-x-6 gb:gap-y-3 gb:px-3 gb:py-3',undefined,...cols));
}
export interface ExportHooks{
  /** The default file name without its suffix, and the locus the figure shows. */
  name:string;locus:string;
  /** The number of tracks in the figure, and its size in CSS px. */
  tracks:number;size:[number,number];
  svg():string;png(ratio:number):Promise<Blob>;close():void;
}
/** The export dialog of UI spec section 4: a modal sheet with the format, for PNG the pixel ratio, the file name and the size, and one button that downloads. */
export function exportDialog(hk:ExportHooks):HTMLElement{
  let fmt='svg',ratio=2;const [w,hh]=hk.size;
  const name=h('input','',{'aria-label':'File name',value:hk.name,autocomplete:'off',spellcheck:'false'}) as HTMLInputElement,suffix=h('span','gb:text-muted',undefined,'.svg');
  const size=h('span',''),note=h('p','gb:text-xs gb:text-muted gb:pt-1'),status=h('p','gb:text-xs gb:text-danger',{role:'alert'});
  const go=h('button','ak-btn',{type:'button','data-variant':'primary'}) as HTMLButtonElement,cancel=h('button','ak-btn',{type:'button','data-variant':'outline'},'Cancel');
  const what=`The figure holds the ruler and the ${hk.tracks===1?'track':hk.tracks+' tracks'} on screen at their height, with the track names at the left. The toolbar, the legend and read rows hidden on screen are left out.`;
  const fmtRow=row('Format',seg('Format',[['svg','SVG'],['png','PNG']],'svg',v=>{fmt=v;show();})),ratioRow=row('Pixel ratio',seg('Pixel ratio',[['1','1x'],['2','2x'],['3','3x']],'2',v=>{ratio=+v;show();}));
  const fileRow=row('File name',h('label','ak-field gb:flex-1 gb:max-w-[250px]',undefined,name,suffix));
  // The rows are built once and Pixel ratio goes in and out, so the control that has focus stays in the page.
  const body=h('div','gb:px-3 gb:py-2 gb:flex gb:flex-col gb:gap-1',undefined,fmtRow,fileRow,row('Region',hk.locus),row('Size',size),note,status);
  function show():void{
    const png=fmt==='png',r=png?ratio:1;
    if(!png){if(ratioRow.contains(document.activeElement))(fmtRow.querySelector('[aria-checked=true]') as HTMLElement|null)?.focus();ratioRow.remove();}else if(!ratioRow.parentNode)fmtRow.after(ratioRow);
    suffix.textContent=png?'.png':'.svg';size.textContent=sizeText(w*r,hh*r);status.textContent='';
    note.textContent=(png?`2x suits slides, 3x suits print. At 3x this figure is ${num(w*3)} x ${num(hh*3)} px. `:'Text stays text. The file opens in a vector editor. ')+what;
    go.replaceChildren(icon('export',14),`Export ${png?'PNG':'SVG'}`);
  }
  go.addEventListener('click',()=>{
    const n=cleanName(name.value,hk.name)+(fmt==='png'?'.png':'.svg');status.textContent='';
    if(fmt==='svg'){let t:string;try{t=hk.svg();}catch(e){status.textContent=(e as Error)?.message||String(e);return;}download(new Blob([t],{type:'image/svg+xml'}),n);hk.close();return;}
    go.disabled=true;
    hk.png(ratio).then(b=>{download(b,n);hk.close();},e=>{status.textContent=(e as Error)?.message||String(e);}).finally(()=>{go.disabled=false;});
  });
  cancel.addEventListener('click',()=>hk.close());show();
  return h('div','ak-pop ak-sheet ak-modal gb:@narrow:w-[400px]',{role:'dialog','aria-modal':'true','aria-label':'Export figure'},h('span','ak-grab'),head('Export figure','Close export',hk.close),body,
    h('div','gb:flex gb:justify-end gb:gap-2 gb:px-3 gb:py-2 gb:bd-t',undefined,cancel,go));
}
export interface ShareHooks{
  /** The link, or undefined when the page keeps its address as it is (no `hash: true`). */
  link:string|undefined;
  state:BrowserState;
  /** Downloads the session file. */
  save():void;close():void;
}
/** The share panel of UI spec section 4: the link and what it holds, the decoded state, and the session file. A popover, not modal. */
export function sharePanel(hk:ShareHooks):{el:HTMLElement;dispose():void}{
  let cp:Copier|undefined;
  const li=(on:boolean,t:string)=>h('li','gb:flex gb:gap-1.5',undefined,h('span',on?'gb:text-accent':'gb:text-muted',undefined,icon(on?'check':'x',14)),h('span','',undefined,t));
  const list=(t:string,on:boolean,items:string[])=>h('div','',undefined,h('p','gb:semibold gb:pb-1',undefined,t),h('ul','gb:flex gb:flex-col gb:gap-1',undefined,...items.map(x=>li(on,x))));
  const kids:HTMLElement[]=[];
  if(hk.link===undefined)kids.push(h('p','gb:text-muted',undefined,'This page does not put the view in its address.'));
  else{
    const link=h('input','gb:font-mono gb:text-xs',{readonly:true,'aria-label':'Link to this view',value:hk.link,spellcheck:'false'}) as HTMLInputElement;
    const label=h('span','',undefined,'Copy link'),ic=h('span','gb:inline-flex',undefined,icon('copy',14)),copy=h('button','ak-btn',{type:'button','data-variant':'primary'},ic,label),status=h('p','gb:text-xs gb:text-muted',{role:'status'});
    const c=cp=copier(status,on=>{label.textContent=on?'Copied':'Copy link';status.textContent=on?'The link is on the clipboard.':'';ic.replaceChildren(icon(on?'check':'copy',14));},()=>{link.focus();link.select();});
    copy.addEventListener('click',()=>c.copy(link.value));
    kids.push(h('div','gb:flex gb:gap-1.5',undefined,h('label','ak-field gb:flex-1',undefined,link),copy),status,
      h('div','gb:grid gb:grid-cols-2 gb:gap-3',undefined,list('In the link',true,['The locus','The ID of every track, shown or hidden, in order','Height and display options','Highlights','Read filters and tag values']),list('Never in the link',false,['Track URLs','File names','Sample columns of VCF files','Sample names, the sample filter, the sort and the row position'])),
      h('p','gb:text-xs gb:text-muted',undefined,'They are never in the link.'),
      h('div','',undefined,h('p','gb:text-muted gb:pb-1',undefined,'The part after ',h('code','',undefined,'#gb='),', decoded'),
        h('pre','gb:bg-panel gb:bd gb:rounded-sm gb:px-2 gb:py-1.5 gb:overflow-x-auto gb:whitespace-pre',{tabindex:0,role:'group','aria-label':'Decoded link'},stateText(hk.state))),
      h('p','gb:text-xs gb:text-muted',undefined,'The link opens this view on a page whose config has the same track IDs.'));
  }
  const save=h('button','ak-btn',{type:'button','data-variant':'outline'},icon('export',14),'Save session.json');save.addEventListener('click',()=>hk.save());
  const el=h('div','ak-pop ak-sheet gb:@narrow:w-[440px]',{role:'dialog','aria-label':'Share this view'},h('span','ak-grab'),head('Share this view','Close share',hk.close),
    h('div','gb:px-3 gb:py-2.5 gb:flex gb:flex-col gb:gap-2.5',undefined,...kids),
    h('div','gb:px-3 gb:py-2.5 gb:bd-t gb:flex gb:flex-col gb:gap-1.5',undefined,
      h('div','gb:flex gb:items-center gb:gap-2',undefined,h('span','gb:flex-1 gb:flex gb:items-center gb:gap-2',undefined,'Session file',h('span','ak-chip',{'data-tone':'warn'},'contains URLs')),save),
      h('p','gb:text-xs gb:text-muted',undefined,'The file lists every track URL. Local files are listed by name and must be reopened.')));
  return {el,dispose:()=>cp?.dispose()};
}
/** The popover of one highlight, opened from its band on the ruler: the locus, `Zoom to` and `Remove`. Not modal. */
export function highlightPopover(locus:string,zoom:()=>void,remove:()=>void):HTMLElement{
  return h('div','ak-pop ak-sheet gb:px-3 gb:py-2 gb:flex gb:flex-col gb:gap-1.5',{role:'dialog','aria-label':'Highlight'},h('span','ak-grab'),
    h('span','gb:font-mono gb:text-xs gb:whitespace-nowrap',undefined,locus),h('div','gb:flex gb:gap-1.5',undefined,sm('Zoom to',zoom),sm('Remove',remove)));
}
export interface HighlightsHooks{
  list():Highlight[];
  /** Act on the highlight at a list position. */
  zoom(i:number):void;remove(i:number):void;
  clear():void;close():void;
}
/** The Highlights panel: every highlight with its color and locus, `Zoom to` and `Remove`, then `Clear all`. A popover, not modal. `refresh` lists them again and keeps focus on the same button of the list. */
export function highlightsPanel(hk:HighlightsHooks):{el:HTMLElement;refresh():void}{
  const ul=h('ul',''),none=h('p','gb:text-muted gb:py-1.5',undefined,'No highlights. Hold Shift and drag on the ruler, or press h.'),clear=h('button','ak-btn',{type:'button','data-variant':'outline'},'Clear all') as HTMLButtonElement;
  const hd=head('Highlights','Close highlights',hk.close),bs=()=>[...ul.querySelectorAll<HTMLElement>('button')];
  // Focus goes to the button at `j` of the list, the last one when the list is shorter, and to Close when it is empty.
  const focus=(j:number)=>{const b=bs();(b[Math.min(j,b.length-1)]??hd.querySelector<HTMLElement>('button'))?.focus();};
  const refresh=()=>{
    const j=bs().indexOf(document.activeElement as HTMLElement),l=hk.list();
    ul.replaceChildren(...l.map((x,i)=>{
      const sw=h('span','gb:w-5 gb:h-4 gb:rounded-sm gb:bd',{'data-swatch':true});sw.style.background=x.color??'var(--ak-highlight)';
      return h('li','gb:flex gb:items-center gb:gap-1.5 gb:py-1.5 gb:bd-b',undefined,sw,h('span','gb:flex-1 gb:font-mono gb:text-xs gb:truncate',{'data-locus':true},x.locus),
        sm('Zoom to',()=>hk.zoom(i),`Zoom to ${x.locus}`),sm('Remove',()=>{hk.remove(i);focus(2*i+1);},`Remove ${x.locus}`));
    }));
    none.hidden=l.length>0;clear.disabled=!l.length;if(j>=0)focus(j);
  };
  clear.addEventListener('click',()=>{hk.clear();focus(0);});refresh();
  return {refresh,el:h('div','ak-pop ak-sheet gb:@narrow:w-[344px]',{role:'dialog','aria-label':'Highlights'},h('span','ak-grab'),hd,h('div','gb:px-3',undefined,none,ul),h('div','gb:flex gb:justify-end gb:px-3 gb:py-2',undefined,clear))};
}
