import type {Panels,ToolbarHooks,Theme} from './toolbar';
import {spanText} from './nav';
import {LIGHT,type Colors} from './colors';
import {ALLOWED,okCut,okFilter,okTag} from './config';
import {MOD_NAME} from './draw/mods';
import {layoutOf,scaleOf,STACK_MAX,styleOf} from './draw/signal';
import {h,icon,kbd,num} from './dom';
import {seg} from './seg';
import {HEIGHT_MAX,HEIGHT_MIN,sm as small,type TrackView} from './track-view';
import type {TrackConfig} from './types';
/** What the menu does to its track. `set` writes options; a key whose value is undefined is deleted. `group` acts as the `g` key on the track and `ungroup` ends its allele grouping. */
export interface MenuHooks{data?():void;set(patch:Partial<TrackConfig>):void;height(n:number):void;move(d:-1|1):void;remove():void;group():void;ungroup():void;retry():void;genotypeView(o:{sort?:'file'|'name'|'call';filter?:string}):void}
const sm={type:'button','data-variant':'outline','data-size':'sm'};
/** A row of the menu: a muted label and its control. */
const mrow=(label:string|HTMLElement,control:HTMLElement):HTMLElement=>h('div','gb:flex gb:items-center gb:justify-between gb:gap-2 gb:px-2 gb:py-1',undefined,typeof label==='string'?h('span','gb:text-muted gb:whitespace-nowrap',undefined,label):label,control);
/** A radio list for more options than a segmented row holds: a muted label over a vertical radiogroup of rows with the check mark. One is a Tab stop; Up and Down move focus and select, and wrap. */
function radios(label:string,opts:[string,string][],on:string,pick:(v:string)=>void):HTMLElement{
  const bs=opts.map(([v,t])=>h('button','ak-item',{type:'button',role:'radio','aria-checked':String(v===on),tabindex:v===on?0:-1,'data-value':v},h('span','ak-check',undefined,icon('check',12)),h('span','gb:flex-1',undefined,t)));
  const set=(i:number)=>{bs.forEach((b,k)=>{b.setAttribute('aria-checked',String(k===i));b.tabIndex=k===i?0:-1;});pick(opts[i][0]);};
  bs.forEach((b,i)=>{
    b.addEventListener('click',()=>set(i));
    b.addEventListener('keydown',e=>{const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;if(!d)return;e.preventDefault();const n=(i+d+bs.length)%bs.length;bs[n].focus();set(n);});
  });
  return h('div','',undefined,h('p','gb:px-2 gb:py-1 gb:text-muted',undefined,label),h('div','',{role:'radiogroup','aria-label':label},...bs));
}
/** A checkbox row: a button with `role=checkbox` whose box carries no ARIA of its own. */
function check(label:string,on:boolean,pick:(v:boolean)=>void):HTMLElement{
  const b=h('button','ak-item',{type:'button',role:'checkbox','aria-checked':String(on)},h('span','ak-check',undefined,icon('check',12)),h('span','gb:flex-1',undefined,label));
  b.addEventListener('click',()=>{const v=b.getAttribute('aria-checked')!=='true';b.setAttribute('aria-checked',String(v));pick(v);});
  return b;
}
/** A small number field and its box. `commit` gets the parsed number, or undefined for text that is not a number; the field then shows `shown()`. */
function field(label:string,value:string,width:string,commit:(n:number|undefined)=>void,shown:()=>string,unit?:string,title?:string):[HTMLInputElement,HTMLElement]{
  const i=h('input','gb:text-xs gb:text-right',{'aria-label':label,value,inputmode:'decimal',autocomplete:'off',spellcheck:'false',title}) as HTMLInputElement;
  const f=h('label','ak-field',{'data-size':'sm'},i,...(unit?[h('span','gb:text-muted gb:text-xs',undefined,unit)]:[]));f.style.width=width;
  i.addEventListener('change',()=>{const t=i.value.trim(),n=t===''?NaN:Number(t);commit(Number.isFinite(n)?n:undefined);i.value=shown();});
  return [i,f];
}
/** A small text field and its box. `commit` gets the trimmed text, which it takes or refuses; the field then shows `shown()`, the stored value. */
function text(label:string,value:string,width:string,commit:(s:string)=>void,shown:()=>string,placeholder?:string,max?:number):HTMLElement{
  const i=h('input','gb:text-xs',{'aria-label':label,value,autocomplete:'off',spellcheck:'false',placeholder,maxlength:max}) as HTMLInputElement;
  const f=h('label','ak-field',{'data-size':'sm'},i);f.style.width=width;
  i.addEventListener('change',()=>{commit(i.value.trim());i.value=shown();});
  return f;
}
const rule=()=>h('div','gb:bd-t gb:my-1');
const item=(text:string,run:()=>void,keys:string[]=[],tone?:string)=>{const b=h('button','ak-item',{type:'button','data-tone':tone,'aria-keyshortcuts':keys.length?keys.join('+').replace('↑','ArrowUp').replace('↓','ArrowDown'):undefined},h('span','gb:flex-1',undefined,text),...keys.map(k=>{const e=kbd(k);e.setAttribute('aria-hidden','true');return e;}));b.addEventListener('click',run);return b;};
const note=(t:string,id?:string)=>h('p','gb:px-2 gb:pb-1 gb:text-xs gb:text-muted',{id},t);
/** The note under Color by insert size and orientation: the expected insert range and where it comes from. */
function insertNote(tv:TrackView):string{
  const {insertMin:a,insertMax:z}=tv.options,r=tv.insert;
  return a!==undefined&&z!==undefined?`Expected insert ${num(a)} to ${num(z)} bp, from insertMin and insertMax`:a!==undefined?`Expected insert ${num(a)} bp or more, from insertMin`:z!==undefined?`Expected insert ${num(z)} bp or less, from insertMax`
    :r?`Expected insert ${num(r.min)} to ${num(r.max)} bp, from ${num(r.n)} pairs`:'Insert size needs 1,000 proper pairs in view, or insertMin and insertMax';
}
/** The upper limit of a fixed signal scale to start from: the largest value in any column, to 3 digits, else 1. */
function top(tv:TrackView):number{
  let m=0;for(const{data:d}of tv.cells)if(d?.type==='signal')for(const v of d.values)if(v>m)m=v;return m>0?+m.toPrecision(3):1;
}
/** The rows under Color by while it colors by base modifications: the Cutoff stepper, the Modification radios and a note. 0.5 and All codes store undefined. */
function modRows(tv:TrackView,hk:MenuHooks):HTMLElement[]{
  const cut=()=>tv.options.modThreshold??0.5,shown=()=>String(cut());
  const put=(x:number)=>{if(okCut(x))hk.set({modThreshold:x===0.5?undefined:x});};
  const [f,box]=field('Cutoff, 0.1 to 0.9',shown(),'52px',n=>{if(n!==undefined)put(Math.round(n*10)/10);},shown);
  const st=(label:string,ic:'minus'|'plus',d:number)=>{const b=h('button','ak-btn',{...sm,'data-icon':true,'aria-label':label},icon(ic,12));b.addEventListener('click',()=>{put(Math.round((cut()+d)*10)/10);f.value=shown();});return b;};
  return [mrow('Cutoff',h('div','gb:flex gb:items-center gb:gap-1',undefined,st('Lower cutoff','minus',-0.1),box,st('Raise cutoff','plus',0.1))),
    radios('Modification',[['all','All codes'],...(['m','h','a','other'] as const).map(c=>[c,MOD_NAME[c]] as [string,string])],tv.options.modCode??'all',v=>hk.set({modCode:v==='all'?undefined:v as 'm'})),
    note('The cutoff picks the color of each call. It hides no read and no call.')];
}
const COLOR={strand:'Strand',firstOfPair:'First-of-pair strand',mapq:'MAPQ',pairs:'Insert size and orientation',tag:'Tag',modifications:'Base modifications'},SORT={base:'Base',strand:'Strand',mapq:'MAPQ'};
/**
 * The menu of a track (UI spec section 4): a `dialog` that is not modal, with segmented controls, checkbox buttons, fields and plain buttons. `file` is the name of the track's file.
 * Every change goes to `hk`, and the controls show the state they set. `contig` is the contig in view, which the line of an allele grouping names.
 * `regions` is the number of regions when the menu opens; at 2 or more the alignment menu gains the read-link check.
 * `renote` of the result draws the insert note again, for a fetch that sets `tv.insert` while the menu is open. `refresh` shows the height and the sources of the track again.
 */
export function trackMenu(tv:TrackView,file:string,hk:MenuHooks,contig='',colors:Colors=LIGHT,regions=1):HTMLElement&{renote?:()=>void;refresh():void}{
  const o=tv.options,type=tv.type,kids:HTMLElement[]=[];let renote:(()=>void)|undefined,again:(()=>void)|undefined,rb:HTMLElement|undefined;
  kids.push(h('div','gb:flex gb:items-baseline gb:gap-2 gb:px-2 gb:pt-1.5 gb:pb-1.5',undefined,h('div','gb:semibold gb:text-md',{role:'heading','aria-level':2},tv.name),h('span','gb:text-xs gb:text-muted gb:truncate',undefined,tv.info?.index?`${file}, ${tv.info.index}`:file)));
  // Height: minus, field, plus.
  const [hf,hbox]=field('Height in px',String(tv.height),'68px',n=>{if(n!==undefined)hk.height(n);},()=>String(tv.height),'px',`${HEIGHT_MIN} to ${HEIGHT_MAX} px`);
  const step=(label:string,ic:'minus'|'plus',d:number)=>{const b=h('button','ak-btn',{...sm,'data-icon':true,'aria-label':label},icon(ic,12));b.addEventListener('click',()=>{hk.height(tv.height+d);hf.value=String(tv.height);});return b;};
  kids.push(mrow('Height',h('div','gb:flex gb:items-center gb:gap-1',undefined,step('Lower','minus',-10),hbox,step('Taller','plus',10))));
  const S=(label:string,opts:[string,string][],on:string,key:keyof TrackConfig,none?:string,then?:()=>void,conv?:(v:string)=>unknown)=>mrow(label,seg(label,opts,on,v=>{hk.set({[key]:v===none?undefined:conv?conv(v):v});then?.();}));
  if(type==='alignment'){
    // The insert note shows under Color by while it colors by insert size, and the tag field while it colors by tag.
    const ins=h('div',''),inote=()=>ins.replaceChildren(...(tv.options.colorBy==='pairs'?[note(insertNote(tv))]:tv.options.colorBy==='modifications'?modRows(tv,hk):tv.options.colorBy==='tag'?[mrow(h('span','gb:text-ink gb:pl-6',undefined,'Color tag'),text('Color tag',tv.options.colorTag??'','52px',s=>{if(!s)hk.set({colorTag:undefined});else if(okTag(s))hk.set({colorTag:s});},()=>tv.options.colorTag??'','HP',2))]:[]));inote();renote=()=>{if(tv.options.colorBy==='pairs')inote();};
    kids.push(S('Display',[['expanded','Coverage and reads'],['density','Coverage only']],o.mode==='density'?'density':'expanded','mode'),
      radios('Color by',[['none','None'],...ALLOWED.colorBy.map(v=>[v,COLOR[v]] as [string,string])],o.colorBy??'none',v=>{hk.set({colorBy:v==='none'?undefined:v as 'strand'});inote();}),ins);
    // Group by and Sort at center are one at a time, so a change of one draws the other again from the options. Focus stays on the radio that was used, checked or not: Allele at a position stays unchecked when the view holds no shared change.
    const grp=h('div',''),srt=h('div',''),sort=()=>srt.replaceChildren(S('Sort at center',[['none','None'],...ALLOWED.sortBy.map(v=>[v,SORT[v]] as [string,string])],tv.options.sortBy??'none','sortBy','none',()=>group()));
    const group=(focus?:string)=>{
      const g=tv.options.group,did=(run:()=>void,v='none')=>{run();group(v);sort();};
      const tg=tv.options.groupBy==='tag';
      grp.replaceChildren(radios('Group by',[['none','None'],['allele','Allele at a position'],['tag','Tag']],g?'allele':tg?'tag':'none',v=>did(()=>{if(v==='none'){hk.ungroup();if(tg)hk.set({groupBy:undefined,groupTag:undefined});}else if(v==='tag')hk.set({groupBy:'tag'});else if(!g)hk.group();},v)),
        ...(g?[mrow(h('span','gb:pl-6',undefined,`Grouped at ${contig}:${num(g)}`),small('Clear',()=>did(()=>hk.ungroup())))]:[]),
        ...(tg?[mrow(h('span','gb:text-ink gb:pl-6',undefined,'Group tag'),text('Group tag',tv.options.groupTag??'','52px',s=>{if(!s)hk.set({groupTag:undefined});else if(okTag(s))hk.set({groupTag:s});},()=>tv.options.groupTag??'','HP',2))]:[]));
      if(focus)grp.querySelector<HTMLElement>(`[data-value=${focus}]`)?.focus();
    };
    group();sort();
    kids.push(grp,srt,check('View as pairs',!!o.pairs,v=>hk.set({pairs:v||undefined})),check('Shade by base quality',o.quality!==false,v=>hk.set({quality:v?undefined:false})),...(regions>1?[check('Link reads across regions',o.mateLinks!==false,v=>hk.set({mateLinks:v?undefined:false}))]:[]),S('Show junctions',[['auto','Auto'],...ALLOWED.junctions.map(v=>[v,v==='on'?'On':'Off'] as [string,string])],o.junctions??'auto','junctions','auto'),S('Read height',[['auto','Auto'],['10','10 px'],['4','4 px'],['1','1 px']],String(o.readHeight??'auto'),'readHeight','auto',undefined,v=>Number(v)),rule(),
      h('p','gb:px-2 gb:py-1 gb:text-muted',undefined,'Filters'),
      check('Hide secondary reads',!!o.hideSecondary,v=>hk.set({hideSecondary:v||undefined})),check('Hide supplementary reads',!!o.hideSupplementary,v=>hk.set({hideSupplementary:v||undefined})),check('Show soft clips',!!o.softClips,v=>hk.set({softClips:v||undefined})));
    const [,mq]=field('Minimum MAPQ',String(o.minMapq??0),'52px',n=>{if(n!==undefined)hk.set({minMapq:n>0?Math.min(255,Math.round(n)):undefined});},()=>String(tv.options.minMapq??0));
    const tf=text('Tag',o.filterTag??'','132px',s=>{if(!s)hk.set({filterTag:undefined});else if(okFilter(s))hk.set({filterTag:s});},()=>tv.options.filterTag??'','RG:sample1',200);
    kids.push(mrow(h('span','gb:text-ink gb:pl-6',undefined,'Minimum MAPQ'),mq),mrow(h('span','gb:text-ink gb:pl-6',undefined,'Tag'),tf),note('Unmapped, QC-fail and duplicate reads are never drawn.'));
  }else if(type==='variant'){
    kids.push(S('Arcs',[['auto','Auto'],['on','On'],['off','Off']],o.arcs??'auto','arcs','auto'),note('Auto joins breakend pairs and BEDPE rows. On adds deletions, duplications and inversions. Up to 500 per region, at 5,000 records or fewer in the window.'));
    if(tv.t?.format==='vcf'&&(o.genotypes||tv.info?.samples?.length)){
      const gp=h('div',''),rows=()=>gp.replaceChildren(...(tv.options.genotypes?[
        radios('Sample height',[['auto','Auto'],['8','8 px'],['4','4 px'],['1','1 px']],String(tv.options.sampleHeight??'auto'),v=>hk.set({sampleHeight:v==='auto'?undefined:Number(v) as 8})),
        radios('Sort samples',[['file','File order'],['name','Name'],['call','Call at the selected variant']],tv.gtSort,v=>hk.genotypeView({sort:v as 'file'})),
        mrow('Filter samples',text('Filter samples',tv.gtFilter,'132px',s=>hk.genotypeView({filter:s}),()=>tv.gtFilter,'Name',100))]:[]));
      rows();kids.push(rule(),check('Genotypes',!!o.genotypes,v=>{hk.set({genotypes:v||undefined});rows();}),gp);
    }
  }else if(type==='sequence'){
    kids.push(mrow('Translation',seg('Translation',[['0','Off'],['3','3 frames'],['6','6 frames']],String(o.frames??0),v=>hk.set({frames:v==='0'?undefined:+v as 3|6}))));
  }else if(type==='feature'){
    kids.push(S('Display',[['expanded','Expanded'],['collapsed','Collapsed'],['density','Density']],o.mode??'expanded','mode'),note('Density replaces the rows above 5,000 features in view.'));
  }else if(type==='hic'){
    kids.push(note('Both axes show this region. Stronger color means more observed contacts on a log scale. Zoom in for finer bins.'));
  }else if(type==='signal'){
    const ns=tv.t?.sources?.length,lay=()=>ns?layoutOf(ns,tv.options.layout):undefined,rest=h('div',''),src=h('div','');
    const fixed=o.min!==undefined||o.max!==undefined,hi=()=>String(tv.options.max??top(tv));
    const [a,abox]=field('Scale minimum',String(o.min??0),'56px',n=>{if(n!==undefined)hk.set({min:n});},()=>String(tv.options.min??0));
    const [z,zbox]=field('Scale maximum',String(o.max??top(tv)),'56px',n=>{if(n!==undefined)hk.set({max:n});},hi);
    const row=mrow(h('span','gb:pl-2',undefined,'Range'),h('div','gb:flex gb:items-center gb:gap-1',undefined,abox,h('span','gb:text-muted',undefined,'to'),zbox)),slot=h('div','');slot.append(...fixed?[row]:[]);
    // Fixed writes the range the fields show; Auto, Shared and Each delete it.
    const range=(v:string,multi?:boolean)=>{
      if(v!=='fixed'){slot.replaceChildren();hk.set(multi?{scale:v as 'shared',min:undefined,max:undefined}:{min:undefined,max:undefined});return;}
      slot.replaceChildren(row);a.value=String(tv.options.min??0);z.value=hi();hk.set({min:Number(a.value),max:Number(z.value)});
    };
    const sum=S('Summary',[['mean','Mean'],['max','Max'],['min','Min']],o.summary??'mean','summary');
    if(!ns)kids.push(sum,S('Style',[['bars','Bars'],['line','Line'],['points','Points']],o.style??'bars','style'),mrow('Scale',seg('Scale',[['auto','Auto'],['fixed','Fixed']],fixed?'fixed':'auto',v=>range(v))),slot);
    else{
      // The rows below Layout follow the layout: Style hides in a heatmap and the default Scale changes.
      // The Sources rows follow `tv.bad`, so they draw again while the menu is open.
      let sig:string|undefined;
      const srcs=(force?:boolean)=>{
        const g=[...tv.bad].map(([k,f])=>k+f.code).join();if(!force&&g===sig)return;sig=g;
        const sc=tv.series(colors)!,ul=h('ul','gb:max-h-[288px] gb:overflow-y-auto gb:px-2',undefined,...sc.map((x,k)=>{const f=tv.bad.get(k),w=h('span','gb:inline-block gb:size-2 gb:mr-1');w.style.background=x.color;return h('li','gb:text-xs',undefined,w,x.name,...f?[' ',h('span','ak-chip',{'data-tone':'danger'},f.code),' '+f.message]:[]);}));
        src.replaceChildren(rule(),h('p','gb:px-2 gb:py-1 gb:text-muted',undefined,'Sources'),ul,...(rb=tv.bad.size?item('Retry failed sources',()=>hk.retry()):undefined)?[rb]:[]);
      };
      again=srcs;
      const draw=()=>{
        const l=lay()!,ls:HTMLElement[]=[sum];
        if(l!=='heatmap')ls.push(S('Style',[['bars','Bars'],['line','Line'],['points','Points']],styleOf(l,tv.options.style),'style'));
        ls.push(mrow('Scale',seg('Scale',[['shared','Shared'],['each','Each'],['fixed','Fixed']],tv.options.min!==undefined||tv.options.max!==undefined?'fixed':scaleOf(l,tv.options.scale),v=>range(v,true))),slot);
        ls.push(src);rest.replaceChildren(...ls);srcs(true);
      };
      const big=ns>STACK_MAX;
      kids.push(mrow('Layout',seg('Layout',[['overlay','Overlay'],['stacked','Stacked'],['heatmap','Heatmap']],lay()!,v=>{hk.set({layout:v as 'overlay'});draw();},big?['overlay','stacked']:[],big?'ak-layout-note':undefined)),...big?[note('Heatmap above 12 sources','ak-layout-note')]:[],rest);draw();
    }
  }
  if(hk.data&&tv.type&&['feature','variant','alignment','sequence'].includes(tv.type))kids.push(rule(),item(tv.type==='alignment'?'Coverage and export':tv.type==='sequence'?'Find sequence and export FASTA':'Browse and export records',hk.data));
  kids.push(rule(),item('Move up',()=>hk.move(-1),['Alt','↑']),item('Move down',()=>hk.move(1),['Alt','↓']),item('Remove track',()=>hk.remove(),[],'danger'));
  // The sources and the height change while the menu is open (a failed source, Retry, a Layout pick): the rows and the Height field show them. Focus that sat in the Sources rows goes to the menu when the row is gone.
  const refresh=()=>{
    if(document.activeElement!==hf)hf.value=String(tv.height);
    if(!again)return;const a=document.activeElement,had=!!a&&root.contains(a),wasRetry=!!a&&a===rb;again();
    if(wasRetry&&rb&&root.contains(rb))rb.focus();else if(had&&!root.contains(document.activeElement)){root.tabIndex=-1;root.focus();}
  };
  const root=Object.assign(h('div','ak-pop ak-sheet gb:p-1 gb:@narrow:w-[324px]',{role:'dialog','aria-label':`${tv.name} track menu`},h('span','ak-grab'),...kids),{renote,refresh});
  return root;
}

/** Both toolbar menus use the same keyboard navigation and return focus to their opener. */
export function toolbarMenu(panels:Panels,name:'Zoom'|'More',opener:HTMLElement,hk:ToolbarHooks,theme:Theme,span:number,length:number,closest:number){
  const item=(text:string,run:()=>void)=>{
    const b=h('button','ak-item',{type:'button',role:'menuitem'},h('span','gb:flex-1',undefined,text));
    b.onclick=()=>{panels.close(name);run();};
    return b;
  };
  const scale=(text:string,bp:number)=>item(text,()=>hk.zoom(span/bp));
  const items=name==='Zoom'?[
    ...(length?[scale('Whole contig',length)]:[]),
    ...[1e6,1e5,1e4,1e3,100].filter(n=>(!length||n<length)&&n>closest).map(n=>scale(spanText(n),n)),
    scale('Bases',closest)
  ]:[
    item('Export',()=>hk.panel('export',opener)),item('Share',()=>hk.panel('share',opener)),
    item('Highlights',()=>hk.panel('highlights',opener)),item('Theme: '+theme,hk.theme),
    item('Keyboard shortcuts',()=>hk.panel('keys',opener))
  ];
  const menu=h('div','ak-pop ak-sheet gb:p-1',{role:'menu','aria-label':name},...items);
  menu.addEventListener('keydown',e=>{
    const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;
    if(!d)return;
    e.preventDefault();
    items[(items.indexOf(document.activeElement as HTMLElement)+d+items.length)%items.length].focus();
  });
  panels.show(name,menu,opener,false,{anchor:true,focus:'opener'});
}
