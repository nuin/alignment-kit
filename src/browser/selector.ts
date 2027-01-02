import {formatOf,indexCandidates,leaf,pairFiles,pairNames} from './config';
import {h,icon} from './dom';
import {filesOf,isFiles} from './drop';
import {active,listView,OPEN_MAX,type Found,type SelRow,type SelView} from './folders';
import type {TrackConfig} from './types';
/** A track of a restored session that waits for its local file. `files` says which files to choose: `sampleC.bam with sampleC.bam.bai`. `config` carries the options to restore. `names` marks the row of the name index, which is no track. */
export interface LocalFile{id:string;name:string;files:string;config?:TrackConfig;reference?:true;local?:string;names?:true;note?:string}
export interface SelectorHooks{
  rows():SelRow[];locals():LocalFile[];view:SelView;gen():number;warn():string|undefined;showAll(ids:string[]):void;
  toggle(id:string,on:boolean):void;menu(id:string,opener:HTMLElement):void;
  addUrl(url:string):void;addFiles(files:File[]):void;reopen(id:string,files:File[]):void;close():void;
}
let sid=0;
const sm={type:'button','data-variant':'outline','data-size':'sm'};
/** `a.bam with a.bam.bai` for each track a drop would add, the first 3 of them, then the name index when its 2 files are in the drop. */
const pairs=(fs:File[]):[HTMLElement[],number]=>{
  const p=pairNames(fs),t=pairFiles(p.rest),nm=p.names?[h('p','gb:text-xs',undefined,h('code','',undefined,p.names.file.name),' with ',h('code','',undefined,p.names.index.name),' as the name index')]:[];
  return [[...t.slice(0,3).map(c=>{const f=c.file!,x=[c.index,c.gzi].filter((y):y is File=>y instanceof Blob);return h('p','gb:text-xs',undefined,h('code','',undefined,f.name),...x.flatMap(y=>[' with ',h('code','',undefined,y.name)]));}),...nm],t.length];
};
/** The track selector of UI spec section 4: the list with a check per track, the tracks of a restored session that wait for a local file, a field for a URL, and a drop zone for files. `refresh` shows the hooks' state again. */
export function selector(hk:SelectorHooks):{el:HTMLElement;refresh():void}{
  const count=h('span','gb:text-muted gb:text-xs'),note=h('p','gb:px-3 gb:py-1.5 gb:text-xs gb:text-warn'),list=h('ul','gb:py-1'),locals=h('div',''),url=h('input','gb:font-mono gb:text-xs',{placeholder:'https://','aria-label':'Track URL',spellcheck:'false',autocomplete:'off'}) as HTMLInputElement;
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
  const v=hk.view,favorites=v.favorites??=new Set<string>();
  const remember=(id:string)=>{v.recent=[id,...(v.recent??[]).filter(k=>k!==id)].slice(0,30);};
  const scoped=(rows:SelRow[])=>{
    if(v.scope==='Favorites')return rows.filter(r=>favorites.has(r.id));
    if(v.scope==='Visible')return rows.filter(r=>r.shown);
    if(v.scope==='Recent'){
      const byId=new Map(rows.map(r=>[r.id,r]));
      return (v.recent??[]).flatMap(id=>byId.get(id)??[]);
    }
    return rows;
  };
  const pin=h('button','ak-btn ak-pin',{type:'button','data-size':'sm','aria-pressed':'false','aria-label':'Pin track list'},'Pin');
  pin.onclick=()=>pin.setAttribute('aria-pressed',String(el.toggleAttribute('data-pinned')));
  const head=h('div','gb:flex gb:items-center gb:gap-2 gb:pl-3 gb:pr-2 gb:py-1.5 gb:bd-b',undefined,h('div','gb:semibold gb:text-md gb:flex-1',{role:'heading','aria-level':2},'Available tracks'),count,pin,x);
  const el=h('div','ak-pop ak-sheet ak-library',{role:'dialog','aria-label':'Tracks'},h('span','ak-grab'),head,list,locals,
    h('div','gb:bd-t gb:px-3 gb:py-2.5 gb:flex gb:flex-col gb:gap-2',undefined,h('p','gb:semibold',undefined,'Add a track'),h('div','gb:flex gb:gap-1.5',undefined,h('label','ak-field gb:flex-1',undefined,url),go),hint,zone));
  const made=new Map<string,{c:HTMLElement;n:HTMLElement;f:HTMLElement}>();
  const row=(r:SelRow)=>{
    const c=h('button','ak-check',{type:'button',role:'checkbox','aria-checked':String(r.shown),'aria-label':`Show ${r.name}`},icon('check',12)),m=h('button','ak-btn gb:text-muted',{type:'button','data-size':'sm','data-icon':true,'aria-label':`${r.name} track menu`,'aria-haspopup':'dialog'},icon('more',14));
    c.onclick=()=>{remember(r.id);hk.toggle(r.id,c.getAttribute('aria-checked')!=='true');};
    m.onclick=()=>{remember(r.id);hk.menu(r.id,m);};
    const label='Favorite '+r.name;
    const star=h('button','ak-btn ak-star',{type:'button','data-size':'sm','data-icon':true,'aria-label':label,'aria-pressed':String(favorites.has(r.id)),title:label});
    star.onclick=()=>{
      if(!favorites.delete(r.id))favorites.add(r.id);
      draw(true,v.scope==='Favorites'?'Favorites':label);
    };
    const bar=h('span','gb:w-[3px] gb:h-4 gb:rounded-full'),n=h('span','gb:flex-1 gb:truncate gb:data-off:text-muted',{'data-name':true,'data-off':!r.shown},r.name),f=h('span','gb:text-xs gb:text-muted',{'data-format':true},r.kind);bar.style.background=r.swatch;made.set(r.id,{c,n,f});
    n.title=r.name;
    return h('li','ak-track-choice gb:flex gb:items-center gb:gap-2 gb:px-3 gb:min-h-control gb:hover:bg-hover',undefined,c,bar,n,f,star,m);
  };
  const local=(l:LocalFile)=>{
    const f=h('input','',{type:'file',multiple:true,hidden:true,tabindex:-1,'aria-hidden':'true'}) as HTMLInputElement,b=h('button','ak-btn',{...sm},'Choose file');
    b.addEventListener('click',()=>f.click());f.addEventListener('change',()=>{const fs=[...f.files??[]];f.value='';if(fs.length)hk.reopen(l.id,fs);});
    return h('li','gb:flex gb:items-center gb:gap-2',{'data-local':l.id},h('div','gb:flex-1 gb:min-w-0',undefined,h('p','gb:truncate',undefined,l.name),h('p','gb:text-xs gb:text-muted gb:truncate',undefined,l.files),...(l.note?[h('p','gb:text-xs gb:text-warn gb:truncate',{'data-note':true},l.note)]:[])),b,f);
  };
  // Keep the search field mounted across refreshes: the filter field, `Clear`, `Metadata` with its facets (only while a track holds metadata) and the status line. A redraw replaces the facet chips and the list only.
  const status=h('p','gb:text-xs gb:text-muted',{'aria-live':'polite'}),ff=h('input','',{type:'text',placeholder:'Filter tracks','aria-label':'Filter tracks',spellcheck:'false',autocomplete:'off'}) as HTMLInputElement,
    clear=h('button','ak-btn',{type:'button','data-size':'sm','aria-label':'Clear filter and facets',hidden:true},'Clear'),picked=h('span','gb:text-xs gb:text-muted',{id:'gb-picked-'+ ++sid}),fbox=h('div','gb:flex gb:flex-col gb:gap-2',{'data-facets':true}),
    mbtn=h('button','ak-item gb:flex-1 gb:min-w-0',{type:'button','data-fold':true,'aria-expanded':'false','aria-label':'Metadata','aria-describedby':picked.id},icon('chev',14),h('span','gb:flex-1 gb:truncate gb:text-left',undefined,'Metadata')),mrow=h('div','gb:flex gb:items-center gb:gap-1 gb:pr-2',undefined,mbtn,picked);
  let last:Found|undefined,sig:string|undefined,nl=-1,gn=-1;
  const say=(t:string)=>{status.textContent=t;};
  const facets=()=>fbox.replaceChildren(...hk.view.facets&&last?last.facets():[]);
  const redo=(f?:string)=>{hk.view.more=undefined;draw(true,f);};
  ff.addEventListener('input',()=>{hk.view.q=ff.value;redo();});
  ff.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    if(e.isComposing||e.keyCode===229){e.stopPropagation();return;}
    if(ff.value){e.stopPropagation();e.preventDefault();ff.value='';hk.view.q='';redo();}
  });
  clear.addEventListener('click',()=>{hk.view.q='';hk.view.pick=undefined;ff.value='';redo();ff.focus();});
  mbtn.addEventListener('click',()=>{const v=hk.view;v.facets=!v.facets;mbtn.setAttribute('aria-expanded',String(v.facets));facets();});
  const group=(name:string)=>h('div','ak-switches',{role:'group','aria-label':name});
  const scopes=group('Track list'),modes=group('Track layout'),columns=group('Sort tracks');
  const option=(parent:HTMLElement,label:string,run:()=>void)=>{
    const b=h('button','ak-btn',{type:'button','aria-label':label,'data-size':'sm'},label);
    b.onclick=()=>{run();redo();};parent.append(b);
  };
  for(const key of ['All','Favorites','Recent','Visible'] as const)option(scopes,key,()=>{v.scope=key;});
  for(const key of ['Tree','Table'])option(modes,key,()=>{v.table=key==='Table';});
  for(const key of ['Name','Format','Folder'] as const)option(columns,key,()=>{v.desc=v.sort===key&&!v.desc;v.sort=key;});
  const fold=h('button','ak-btn',{type:'button','data-size':'sm'});
  fold.onclick=()=>{v.closed=!v.closed;v.open=undefined;redo();};
  const press=(parent:HTMLElement,label:string)=>{
    for(const b of parent.children)b.setAttribute('aria-pressed',String(b.getAttribute('aria-label')===label));
  };
  ff.value=v.q??'';mbtn.setAttribute('aria-expanded',String(!!v.facets));
  const find=h('div','gb:px-3 gb:py-2 gb:flex gb:flex-col gb:gap-2 gb:bd-b',{'data-find':true},
    h('div','gb:flex gb:items-center gb:gap-1.5',undefined,h('label','ak-field gb:flex-1',undefined,icon('search',14),ff),clear,modes),
    h('div','ak-scopes',undefined,scopes,fold),status,columns);
  head.after(find);
  const draw=(force:boolean,focus?:string)=>{
    const a=document.activeElement,label=a instanceof HTMLElement&&el.contains(a)?a.getAttribute('aria-label'):null,all=hk.rows(),ls=hk.locals(),rs=scoped(all);
    count.textContent=`${all.filter(r=>r.shown).length} of ${all.length+ls.length} shown`;
    press(scopes,v.scope??'All');press(modes,v.table?'Table':'Tree');
    el.toggleAttribute('data-table',!!v.table);columns.hidden=!v.table;
    for(const b of columns.children){
      const key=b.getAttribute('aria-label')!;
      if(v.sort===key)b.setAttribute('aria-description',v.desc?'Descending':'Ascending');
      else b.removeAttribute('aria-description');
    }
    fold.hidden=!!v.table||active(v)||!rs.some(r=>r.path.length);
    if(!fold.hidden)v.closed??=rs.length>OPEN_MAX;
    fold.textContent=v.closed?'Expand all':'Collapse all';
    const s=rs.map(r=>v.q||v.sort==='Format'?r.id+' '+r.kind:r.id).join('\n')+'\0'+ls.map(l=>l.note??'').join('\0'),g=hk.gen();
    if(force||s!==sig||ls.length!==nl||g!==gn){
      sig=s;nl=ls.length;gn=g;made.clear();last=listView(rs,v,{hk:{rows:()=>scoped(hk.rows()),showAll:ids=>hk.showAll(ids)},row,say,redraw:f=>draw(true,f)});list.replaceChildren(...last.items);
      if(!rs.length&&!active(v))say(v.scope==='Favorites'?'Star a track to keep it here.':v.scope==='Recent'?'Change visibility or open a track menu to see it here.':'No tracks in this list.');
      if(last.meta)status.before(mrow,fbox);else{mrow.remove();fbox.remove();}facets();
    }else{
      last?.sync?.(rs);
      for(const r of rs){
        const x=made.get(r.id);if(!x)continue;
        x.c.setAttribute('aria-checked',String(r.shown));x.n.toggleAttribute('data-off',!r.shown);if(x.f.textContent!==r.kind)x.f.textContent=r.kind;
      }
    }
    const n=[...v.pick?.values()??[]].reduce((t,x)=>t+x.size,0);picked.textContent=n?`${n} picked`:'';clear.hidden=!ff.value&&!n&&!active(v);
    const w=hk.warn();note.textContent=w??'';if(w)list.before(note);else note.remove();
    locals.replaceChildren(...ls.length?[h('div','gb:bd-t gb:px-3 gb:py-2.5 gb:flex gb:flex-col gb:gap-2 gb:bg-warn-bg',undefined,
      h('div','',undefined,h('p','gb:flex gb:items-center gb:gap-1.5 gb:text-warn gb:semibold',undefined,icon('file',14),`${ls.length} local file${ls.length===1?'':'s'} to reopen`),
        h('p','gb:text-xs gb:pt-0.5',undefined,'A page cannot keep a local file after it closes. Choose each file again to show its track.')),
      h('ul','gb:flex gb:flex-col gb:gap-1.5',undefined,...ls.map(local)))]:[]);
    const want=focus??label;
    if(want&&(focus||!el.contains(document.activeElement))){
      const target=[...el.querySelectorAll<HTMLElement>('[aria-label]')].find(e=>e.getAttribute('aria-label')===want);
      (target??ff).focus();
    }
  };
  const refresh=()=>draw(false);
  refresh();return {el,refresh};
}
