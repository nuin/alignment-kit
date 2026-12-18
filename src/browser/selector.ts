import {formatOf,indexCandidates,leaf,pairFiles,pairNames} from './config';
import {h,icon} from './dom';
import type {TrackConfig} from './types';
/** A row of the track list. `kind` is the format and the index type: `BAM, BAI`, `VCF, tabix`, `BigWig`. */
interface SelRow{id:string;name:string;kind:string;swatch:string;shown:boolean}
/** A track of a restored session that waits for its local file. `files` says which files to choose: `sampleC.bam with sampleC.bam.bai`. `config` carries the options to restore. `names` marks the row of the name index, which is no track. */
export interface LocalFile{id:string;name:string;files:string;config?:TrackConfig;names?:true;note?:string}
export interface SelectorHooks{
  rows():SelRow[];locals():LocalFile[];
  toggle(id:string,on:boolean):void;menu(id:string,opener:HTMLElement):void;
  addUrl(url:string):void;addFiles(files:File[]):void;reopen(id:string,files:File[]):void;close():void;
}
const sm={type:'button','data-variant':'outline','data-size':'sm'};
type DT={files?:Iterable<File>;items?:Iterable<{kind:string;getAsFile():File|null}>;types?:Iterable<string>};
/** The files of a drag or drop. A page sees no names before the drop, so a dragover may give none. */
export function filesOf(dt:DT|null|undefined):File[]{
  if(!dt)return [];const f=[...dt.files??[]];if(f.length)return f;
  return [...dt.items??[]].flatMap(i=>{const x=i.kind==='file'?i.getAsFile():null;return x?[x]:[];});
}
export const isFiles=(dt:DT|null|undefined)=>!!dt&&[...dt.types??[]].includes('Files');
/** `a.bam with a.bam.bai` for each track a drop would add, the first 3 of them, then the name index when its 2 files are in the drop. */
const pairs=(fs:File[]):[HTMLElement[],number]=>{
  const p=pairNames(fs),t=pairFiles(p.rest),nm=p.names?[h('p','gb:text-xs',undefined,h('code','',undefined,p.names.file.name),' with ',h('code','',undefined,p.names.index.name),' as the name index')]:[];
  return [[...t.slice(0,3).map(c=>{const f=c.file!,x=[c.index,c.gzi].filter((y):y is File=>y instanceof Blob);return h('p','gb:text-xs',undefined,h('code','',undefined,f.name),...x.flatMap(y=>[' with ',h('code','',undefined,y.name)]));}),...nm],t.length];
};
/** The track selector of UI spec section 4: the list with a check per track, the tracks of a restored session that wait for a local file, a field for a URL, and a drop zone for files. `refresh` shows the hooks' state again. */
export function selector(hk:SelectorHooks):{el:HTMLElement;refresh():void}{
  const count=h('span','gb:text-muted gb:text-xs'),list=h('ul','gb:py-1'),locals=h('div',''),url=h('input','gb:font-mono gb:text-xs',{placeholder:'https://','aria-label':'Track URL',spellcheck:'false',autocomplete:'off'}) as HTMLInputElement;
  const x=h('button','ak-btn',{type:'button','data-icon':true,'data-size':'sm','aria-label':'Close tracks'},icon('x',14));x.addEventListener('click',()=>hk.close());
  const hint=h('p','gb:text-xs gb:text-muted'),idle='The file name sets the type. The index is read from the same folder';
  const tell=()=>{
    const u=url.value.trim(),f=u?formatOf(u):undefined,c=f?indexCandidates(u,f)[0]:undefined;
    hint.replaceChildren(...u&&f&&!c?['This file type needs no index.']:c?[`${idle}: `,h('code','',undefined,leaf(c)),'.']:[`${idle}: `,h('code','',undefined,'sampleD.bam.bai'),'.']);
  };
  const add=()=>{const u=url.value.trim();if(!u)return;url.value='';tell();hk.addUrl(u);};
  const go=h('button','ak-btn',{type:'button','data-variant':'primary'},'Add');go.addEventListener('click',add);
  url.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add();}});url.addEventListener('input',tell);tell();
  // The drop zone: the same text as a plain drop target, or what a drag would add.
  const input=h('input','',{type:'file',multiple:true,hidden:true,tabindex:-1,'aria-hidden':'true'}) as HTMLInputElement;
  const pick=h('button','ak-btn gb:mt-1',{...sm},'Choose files');pick.addEventListener('click',()=>input.click());
  input.addEventListener('change',()=>{const f=[...input.files??[]];input.value='';if(f.length)hk.addFiles(f);});
  // `data-over` holds the drag state; the padding grows with it through a variant of the one class list.
  const zone=h('div','ak-drop gb:px-3 gb:py-3 gb:data-over:py-4 gb:flex gb:flex-col gb:gap-1 gb:items-center gb:text-center');
  const rest=()=>{zone.removeAttribute('data-over');zone.replaceChildren(h('p','',undefined,'Drop data files with their index files'),h('p','gb:text-xs gb:text-muted',undefined,'For example ',h('code','',undefined,'sampleC.bam'),' and ',h('code','',undefined,'sampleC.bam.bai'),'. Files stay on this computer.'),pick,input);};
  const over=(fs:File[])=>{
    const [lines,n]=pairs(fs);zone.setAttribute('data-over','');
    zone.replaceChildren(h('p','gb:semibold gb:text-accent',undefined,fs.length?`Drop to add ${n} track${n===1?'':'s'}`:'Drop to add tracks'),...lines);
  };
  rest();
  zone.addEventListener('dragenter',e=>{if(isFiles((e as DragEvent).dataTransfer)){e.preventDefault();over(filesOf((e as DragEvent).dataTransfer));}});
  zone.addEventListener('dragover',e=>{const dt=(e as DragEvent).dataTransfer;if(!isFiles(dt))return;e.preventDefault();over(filesOf(dt));});
  zone.addEventListener('dragleave',e=>{if(!zone.contains((e as DragEvent).relatedTarget as Node|null))rest();});
  zone.addEventListener('drop',e=>{const dt=(e as DragEvent).dataTransfer;if(!isFiles(dt))return;e.preventDefault();e.stopPropagation();const f=filesOf(dt);rest();if(f.length)hk.addFiles(f);});
  const el=h('div','ak-pop ak-sheet gb:@narrow:w-[344px]',{role:'dialog','aria-label':'Tracks'},h('span','ak-grab'),
    h('div','gb:flex gb:items-center gb:gap-2 gb:pl-3 gb:pr-2 gb:py-1.5 gb:bd-b',undefined,h('div','gb:semibold gb:text-md gb:flex-1',{role:'heading','aria-level':2},'Tracks'),count,x),list,locals,
    h('div','gb:bd-t gb:px-3 gb:py-2.5 gb:flex gb:flex-col gb:gap-2',undefined,h('p','gb:semibold',undefined,'Add a track'),h('div','gb:flex gb:gap-1.5',undefined,h('label','ak-field gb:flex-1',undefined,url),go),hint,zone));
  const row=(r:SelRow)=>{
    const c=h('button','ak-check',{type:'button',role:'checkbox','aria-checked':String(r.shown),'aria-label':`Show ${r.name}`},icon('check',12)),m=h('button','ak-btn gb:text-muted',{type:'button','data-size':'sm','data-icon':true,'aria-label':`${r.name} track menu`,'aria-haspopup':'dialog'},icon('more',14));
    c.addEventListener('click',()=>hk.toggle(r.id,c.getAttribute('aria-checked')!=='true'));m.addEventListener('click',()=>hk.menu(r.id,m));
    const bar=h('span','gb:w-[3px] gb:h-4 gb:rounded-full');bar.style.background=r.swatch;
    return h('li','gb:flex gb:items-center gb:gap-2 gb:px-3 gb:min-h-control gb:hover:bg-hover',undefined,c,bar,h('span','gb:flex-1 gb:truncate gb:data-off:text-muted',{'data-name':true,'data-off':!r.shown},r.name),h('span','gb:text-xs gb:text-muted',{'data-format':true},r.kind),m);
  };
  const local=(l:LocalFile)=>{
    const f=h('input','',{type:'file',multiple:true,hidden:true,tabindex:-1,'aria-hidden':'true'}) as HTMLInputElement,b=h('button','ak-btn',{...sm},'Choose file');
    b.addEventListener('click',()=>f.click());f.addEventListener('change',()=>{const fs=[...f.files??[]];f.value='';if(fs.length)hk.reopen(l.id,fs);});
    return h('li','gb:flex gb:items-center gb:gap-2',{'data-local':l.id},h('div','gb:flex-1 gb:min-w-0',undefined,h('p','gb:truncate',undefined,l.name),h('p','gb:text-xs gb:text-muted gb:truncate',undefined,l.files),...(l.note?[h('p','gb:text-xs gb:text-warn gb:truncate',{'data-note':true},l.note)]:[])),b,f);
  };
  const refresh=()=>{
    const a=document.activeElement,label=a instanceof HTMLElement&&el.contains(a)?a.getAttribute('aria-label'):null,rs=hk.rows(),ls=hk.locals();
    count.textContent=`${rs.filter(r=>r.shown).length} of ${rs.length+ls.length} shown`;list.replaceChildren(...rs.map(row));
    locals.replaceChildren(...ls.length?[h('div','gb:bd-t gb:px-3 gb:py-2.5 gb:flex gb:flex-col gb:gap-2 gb:bg-warn-bg',undefined,
      h('div','',undefined,h('p','gb:flex gb:items-center gb:gap-1.5 gb:text-warn gb:semibold',undefined,icon('file',14),`${ls.length} local file${ls.length===1?'':'s'} to reopen`),
        h('p','gb:text-xs gb:pt-0.5',undefined,'A page cannot keep a local file after it closes. Choose each file again to show its track.')),
      h('ul','gb:flex gb:flex-col gb:gap-1.5',undefined,...ls.map(local)))]:[]);
    if(label&&!el.contains(document.activeElement))[...el.querySelectorAll<HTMLElement>('[aria-label]')].find(e=>e.getAttribute('aria-label')===label)?.focus();
  };
  refresh();return {el,refresh};
}
