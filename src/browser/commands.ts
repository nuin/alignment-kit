import {regions} from './regions';
import {catalog as pluginCatalog} from './catalog';
import {h,icon,num} from './dom';
import {formatLocus,parseLocus} from './locus';
import {download} from './export';
import {cleanState} from './session';
import type {GenomeBrowser} from './browser';
import type {Theme} from './toolbar';
import type {BrowserState} from './types';
import {button,file,hint,line,input,type Context,type Work} from './work';
import {comparePlot,overview,records,sequence,coverage,saveBed} from './explore';

const message=(e:unknown)=>e instanceof Error?e.message:String(e);
type Entry={label:string;run:()=>void;off?:boolean;key?:string;divider?:boolean};
type Action=(w:Work)=>void;
const disabled=new WeakMap<GenomeBrowser,Set<string>>();
const sessions=new WeakMap<GenomeBrowser,{label:string;state:BrowserState}[]>();
function dialog(c:Context,o:HTMLElement,title:string,render:Action){
  const body=h('div','ak-work-body'),status=h('div','ak-notice',{role:'status'});
  const close=()=>c.panels.close('work');
  const x=button('Close',close);x.replaceChildren(icon('x'));x.setAttribute('aria-label','Close '+title);
  const el=h('div','ak-pop ak-work',{role:'dialog','aria-modal':'true','aria-label':title},
    h('div','ak-work-head',undefined,h('h2','',undefined,title),x),body,status);
  const w:Work={...c,here:c.browser.getLoci()[c.active],body,close,note:s=>{status.textContent=s;},
    go:(...ls)=>{try{c.browser.setLoci(ls);close();}catch(e){w.note(message(e));}}};
  render(w);
  c.panels.show('work',el,o,true,{focus:'opener',onClose:()=>w.dispose?.()});
  body.querySelector<HTMLElement>('input,textarea,select,button')?.focus({preventScroll:true});
}
function compare(w:Work){
  const ls=w.browser.getLoci(),q=h('textarea','ak-entry',{rows:4,'aria-label':'Regions',placeholder:'One location per line'}) as HTMLTextAreaElement;
  q.value=ls.map(formatLocus).join('\n')+'\n';
  const add=button('Add highlights',()=>{const a=w.browser.getHighlights();if(!a.length)return w.note('Shift-drag on the ruler to mark a region first.');q.value=[q.value.trim(),...a.map(x=>x.locus)].join('\n');});
  w.body.append(hint('Enter up to eight regions, one per line. Use contig, start and end as in '+formatLocus(w.here)+'.'),q,
    line(button('Open regions',()=>w.go(...q.value.trim().split(/\s+/)),true),add,button('Duplicate active region',()=>{q.value=q.value.trim()+'\n'+formatLocus(w.here);})));
}
function manager(w:Work){
  const a=w.assembly,q=input('Filter contigs'),list=h('div','ak-catalog'),ref=w.tracks.find(t=>t.id===w.reference);
  w.body.append(hint([a.name||'Current assembly',num(a.contigs.length)+' contigs',ref?.name||'No reference sequence'].join(' · ')),q,list);
  const draw=()=>{
    const key=q.value.trim().toLowerCase(),cs=a.contigs.filter(t=>t.name.toLowerCase().includes(key));
    list.replaceChildren(...cs.slice(0,100).map(t=>button(t.name+' · '+num(t.length)+' bp',()=>w.go(t.name))));
    w.note(cs.length>100?'Showing 100 of '+num(cs.length)+'. Narrow the filter.':cs.length?'':'No matching contigs.');
  };
  q.oninput=draw;draw();
  if(w.host?.open)w.body.append(button('Open another assembly',()=>{w.close();w.host!.open!('Files');}));
}
function preferences(w:Work){
  const root=w.root;
  const group=(name:string,list:string[],selected:string|undefined,choose:(x:string)=>void)=>{
    const buttons=list.map(t=>button(t,()=>{choose(t);buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===t)));}));
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===selected)));
    w.body.append(line(h('strong','',undefined,name),...buttons));
  };
  group('Theme',['auto','light','dark'],root.dataset.theme,t=>w.theme(t as Theme));
  group('Controls',['compact','large'],root.dataset.size,t=>w.browser.setSize(t as 'large'|'compact'));
  for(const [label,id] of [['Center line','no-center'],['Gridlines','grid'],['Track outlines','outlines'],['Track labels','no-labels'],['Overview','no-overview']]){
    const toggle=h('input','',{type:'checkbox'}) as HTMLInputElement,attr='data-'+id;
    toggle.checked=root.hasAttribute(attr)!==id.startsWith('no-');
    toggle.onchange=()=>root.toggleAttribute(attr);
    w.body.append(h('label','ak-line',undefined,toggle,label));
  }
}
function track(w:Work,url:boolean){
  const f=url?input('Track URL','','https://…'):file('Track files','',true);
  w.body.append(hint(url?'Enter an HTTP or HTTPS track URL. The server must allow browser access.':'Select the data and its index files together.'),f);
  const idx=input('Index URL','','Optional index URL');if(url)w.body.append(idx);
  const address=(s:string)=>{const u=new URL(s);if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('Use an HTTP or HTTPS link without credentials.');return u.href;};
  w.body.append(button('Add track',()=>{
    try{
      if(url)void w.browser.addTrack({url:address(f.value),index:idx.value?address(idx.value):undefined}).catch(e=>w.error(message(e)));
      else {const fs=Array.from(f.files??[]);if(!fs.length)return w.note('Choose files first.');void w.files(fs).catch(e=>w.error(message(e)));}
      w.close();
    }catch(e){w.note(message(e));}
  },true));
}
function bookmarks(w:Work,copy:boolean){
  const b=w.browser,ls=sessions.get(b)??[];sessions.set(b,ls);
  const q=input('View name',formatLocus(w.here)),list=h('div','ak-catalog');
  function draw(){
    list.replaceChildren(...ls.map((e,i)=>line(button(e.label,()=>{b.setState(e.state);w.close();}),button('Remove',()=>{ls.splice(i,1);draw();}))));
  }
  function add(){
    if(!q.value.trim())return w.note('Enter a name for this view.');
    if(ls.length>=20)return w.note('Remove a saved view first. This session holds 20.');
    ls.unshift({label:q.value.trim(),state:b.getState()});w.note('Saved in this browser instance.');draw();
  }
  w.body.append(hint('Save and restore layouts on the current data until the browser closes. Export the session to keep it.'),line(q,button('Save view',add,true)),list);
  if(copy)add();else draw();
}
function restore(w:Work){
  const f=file('Session JSON','.json');
  w.body.append(hint('Restore regions and track settings on the current files. No links in the JSON will be opened.'),f);
  f.onchange=async()=>{
    const data=f.files?.[0];if(!data)return;
    try{
      if(data.size>5_000_000)throw Error('Choose a session under 5 MB.');
      const json=JSON.parse(await data.text()),s=cleanState(json?.state??json);
      if(!w.body.isConnected||data!==f.files?.[0])return;
      if(!s||!s.locus.split(/\s+/).every(x=>parseLocus(x,w.assembly))||s.tracks.some(t=>!w.tracks.some(k=>k.id===t.id)))throw Error('Choose a saved view for this assembly and track set.');
      w.browser.setState(s);w.close();
    }catch(e){w.note(message(e));}
  };
}
function fit(c:Context){
  const s=c.browser.getState(),ts=s.tracks.filter(t=>t.visible),r=c.root.getBoundingClientRect(),total=ts.reduce((sum,t)=>sum+t.height,0);
  if(!total)return;
  const available=total+innerHeight-12-r.bottom+Math.min(0,r.top);
  // Reserve each minimum first, then divide the remaining space by current height.
  const floor=ts.map(t=>Math.max(24,c.tracks.find(k=>k.id===t.id)?.min??0));
  const extra=Math.max(0,available-floor.reduce((sum,h)=>sum+h,0));
  ts.forEach((t,i)=>{t.height=Math.min(1000,floor[i]+Math.floor(t.height*extra/total));});
  c.browser.setState(s);
}
function library(c:Context,o:HTMLElement){
  const b=c.browser,open=c.host?.open;
  const action=(label:string,run:Entry['run'],divider=false):Entry=>({label,run,divider});
  const panel=(label:string,fn:Action,divider=false)=>action(label,()=>dialog(c,o,label,fn),divider);
  const file=[
    ...(open?[action('New session',()=>open('Files')),action('Import session',()=>open('Session')),action('Recent sessions',()=>open('Session')),action('Import JBrowse 2 config',()=>open('JBrowse 2'))]:[panel('Import view settings',restore)]),
    action('Export session',()=>download(new Blob([JSON.stringify(b.exportSession(),null,2)],{type:'application/json'}),'session.json')),
    panel('Duplicate view',w=>bookmarks(w,true)),panel('Saved views',w=>bookmarks(w,false)),
    panel('Open track',w=>track(w,false),true),panel('Open connection',w=>track(w,true)),
    action('Export image',c.image,true),action('Share view',c.share)
  ];
  const add=[
    panel('Linear genome view',compare),panel('Circular view',w=>overview(w,true)),
    panel('Dotplot view',w=>comparePlot(w,true)),panel('Linear synteny view',w=>comparePlot(w,false)),
    panel('Spreadsheet view',w=>records(w,false)),panel('SV inspector',w=>records(w,true)),panel('Breakpoint split view',w=>records(w,true,true))
  ];
  const view=[
    action('Track selector',c.tracksPanel),action('Fit tracks to window',()=>fit(c)),
    panel('Compare regions',compare,true),action('Show active region only',()=>b.setLoci([b.getLoci()[c.active]])),
    {...action(c.flipped?'Restore forward direction':'Flip horizontally',c.flip),off:b.getLoci().length>1},
    panel('Whole genome',w=>overview(w,false)),action('Whole contig',()=>b.setLoci([b.getLoci()[c.active].contig])),
    action('Reset view',()=>b.setState(c.history.start),true),panel('Display settings',preferences)
  ];
  const hidden=disabled.get(b)??new Set<string>();disabled.set(b,hidden);
  const optional=[panel('Compare coverage',coverage),action('Save regions as BED',()=>saveBed(b.getLoci()))];
  const host=(c.host?.tools??[]).map(x=>action(x.name,()=>x.run()));
  const extras=[...optional,...host];
  const catalog=panel('Manage tools',w=>{
    w.body.append(hint('Choose the tools that appear on this browser. Extra actions come from the host page. No plugin downloads are required.'));
    for(const x of extras){
      const cb=h('input','',{type:'checkbox'}) as HTMLInputElement;
      cb.checked=!hidden.has(x.label);cb.onchange=()=>cb.checked?hidden.delete(x.label):hidden.add(x.label);
      w.body.append(h('label','ak-line',undefined,cb,x.label));
    }
  });
  const tools=[
    {...action('Undo',()=>c.undo(false)),off:!c.history.can(false),key:'Ctrl Z'},
    {...action('Redo',()=>c.undo(true)),off:!c.history.can(true),key:'Ctrl ⇧ Z'},
    panel('Find sequence',sequence,true),panel('GC content',w=>sequence(w,true)),panel('Export region FASTA',sequence),
    action('Highlights',c.highlights),panel('Regions of interest',regions),panel('Assembly manager',manager,true),panel('Preferences',preferences),
    catalog,...extras.filter(x=>!hidden.has(x.label))
  ];
  const help=[action('Keyboard shortcuts',c.keys),...(open?[action('Guided examples',()=>open('Examples'))]:[]),
    panel('Using the browser',w=>w.body.append(hint('Search by gene name or location. Drag the ruler to zoom, or hold Shift while dragging to highlight a region.'),
      hint('Use View → Compare regions to open up to eight windows. Comma and period switch the active window.'),
      hint('Open Add → Spreadsheet view to filter and export loaded records. Find commands with Ctrl or ⌘ + K. Undo and redo with Ctrl or ⌘ + Z and Shift + Z.'),
      hint('View history resets when the set of tracks changes. Exports may contain sensitive coordinates or URLs.')))];
  const builtins=[...file,...add,...view,...tools.filter(x=>!host.includes(x)),...help];
  const plugins=panel('Plugins and tools',w=>pluginCatalog(w,builtins,hidden));
  tools.splice(tools.indexOf(catalog),0,plugins);
  help.push(plugins);
  return new Map([['File',file],['Add',add],['View',view],['Tools',tools],['Help',help]]);
}
export function commands(name:string,o:HTMLElement,c:Context){
  if(name==='Track data'){
    const t=c.tracks[0];
    dialog(c,o,t.name,t.type==='alignment'?coverage:t.type==='sequence'?sequence:w=>records(w,false));
    return;
  }
  const groups=library(c,o),entries=groups.get(name);
  const invoke=(x:Entry)=>{try{x.run();}catch(e){c.error(message(e));}};
  if(!entries){
    dialog(c,o,name,w=>{
      const q=input('Find command','','Search tools, views and files'),list=h('div','ak-catalog');
      const unique=new Map<Entry,string>();
      for(const [group,items] of groups)for(const entry of items)if(!unique.has(entry))unique.set(entry,group);
      const all=Array.from(unique,([x,group])=>({x,group}));
      const draw=()=>{
        const rows=all.filter(({group,x})=>(x.label+' '+group).toLowerCase().includes(q.value.trim().toLowerCase()));
        list.replaceChildren(...rows.map(({group,x})=>{
          const b=button(x.label,()=>{w.close();invoke(x);});b.disabled=!!x.off;b.append(h('span','gb:text-muted',undefined,group));return b;
        }));
        w.note(rows.length?'':'No matching commands.');
      };
      q.oninput=draw;q.onkeydown=e=>{if(e.key==='Enter')list.querySelector<HTMLButtonElement>('button:enabled')?.click();};
      w.body.append(q,list);draw();
    });return;
  }
  const el=h('div','ak-pop ak-sheet ak-command-menu',{role:'menu','aria-label':name});
  for(const x of entries){
    const b=h('button','ak-btn',{type:'button',role:'menuitem',disabled:x.off,'data-divider':x.divider,'aria-label':x.label},x.label);
    if(x.key)b.append(h('span','gb:text-muted',undefined,x.key));
    b.onclick=()=>{c.panels.close('commands');invoke(x);};el.append(b);
  }
  el.onkeydown=e=>{
    const items=Array.from(el.querySelectorAll<HTMLButtonElement>('button:enabled')),i=items.indexOf(document.activeElement as HTMLButtonElement);
    const index:Record<string,number>={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:items.length-1};
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      const next=e.key==='ArrowLeft'?o.previousElementSibling:o.nextElementSibling;
      if(next instanceof HTMLButtonElement){c.panels.close('commands');next.click();}
    }else if(e.key in index)items[(items.length+index[e.key])%items.length]?.focus();
    else if(e.key==='Tab'){c.panels.close('commands');return;}else return;
    e.preventDefault();e.stopPropagation();
  };
  c.panels.show('commands',el,o,false,{anchor:true,scrim:true,focus:'opener'});
}
