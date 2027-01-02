import {h,icon,num} from './dom';
export const OPEN_MAX=50;
const ROWS=200,FACETS=8,VALUES=24,ALL=24;
export interface SelRow{id:string;name:string;kind:string;swatch:string;shown:boolean;path:string[];meta:Record<string,string>}
export interface SelView{open?:Map<string,boolean>;closed?:boolean;more?:Map<string,number>;q?:string;pick?:Map<string,Set<string>>;facets?:boolean;
  favorites?:Set<string>;recent?:string[];scope?:'All'|'Favorites'|'Recent'|'Visible';
  table?:boolean;sort?:'Name'|'Format'|'Folder';desc?:boolean;}
interface Folder{name:string;key:string;path:string[];rows:SelRow[];subs:Folder[];n:number}
interface Facet{key:string;values:string[]}
const mk=(path:string[]):Folder=>({name:path[path.length-1]??'',key:path.join('/'),path,rows:[],subs:[],n:0});
/** Folders in order of first use; a loose track (empty path) sits in the root. */
export function tree(rows:SelRow[]):Folder{
  const root=mk([]);
  for(const r of rows){
    let f=root;f.n++;
    for(let i=0;i<r.path.length;i++){const name=r.path[i];let s=f.subs.find(x=>x.name===name);if(!s)f.subs.push(s=mk(r.path.slice(0,i+1)));s.n++;f=s;}
    f.rows.push(r);
  }
  return root;
}
const starts=(p:string[],q:string[])=>q.length<=p.length&&q.every((x,i)=>p[i]===x);
export const under=(rows:SelRow[],path:string[]):SelRow[]=>rows.filter(r=>starts(r.path,path));
/** The 8 keys held by the most tracks, per key the 24 values held by the most tracks. */
export function keys(rows:SelRow[]):Facet[]{
  const m=new Map<string,Map<string,number>>();
  for(const r of rows)for(const [k,v] of Object.entries(r.meta)){let c=m.get(k);if(!c)m.set(k,c=new Map());c.set(v,(c.get(v)??0)+1);}
  const held=(c:Map<string,number>)=>[...c.values()].reduce((a,b)=>a+b,0);
  return [...m].sort((a,b)=>held(b[1])-held(a[1])).slice(0,FACETS).map(([key,c])=>({key,values:[...c].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0)).slice(0,VALUES).map(x=>x[0])}));
}
const text=new WeakMap<SelRow,string>();
const hay=(r:SelRow)=>{let t=text.get(r);if(t===undefined)text.set(r,t=[r.name,r.kind,r.path.join('/'),...Object.values(r.meta)].join('\n').toLowerCase());return t;};
/** Words (AND, in name, path or values), then picks: AND across keys, OR within a key. */
export function match(rows:SelRow[],q:string,pick:Map<string,Set<string>>,fs:Facet[]):{hits:SelRow[];counts:Map<string,Map<string,number>>}{
  const ws=q.toLowerCase().split(/\s+/).filter(Boolean),ps=[...pick].filter(([,s])=>s.size),hits:SelRow[]=[],counts=new Map<string,Map<string,number>>();
  for(const f of fs)counts.set(f.key,new Map(f.values.map(v=>[v,0])));
  for(const r of rows){
    const t=hay(r);if(!ws.every(w=>t.includes(w)))continue;
    let bad='',n=0;
    for(const [k,s] of ps){const v=Object.hasOwn(r.meta,k)?r.meta[k]:undefined;if(v===undefined||!s.has(v)){n++;bad=k;}}
    if(n>1)continue;
    if(!n)hits.push(r);
    for(const f of fs){
      if(n&&f.key!==bad)continue;
      const v=Object.hasOwn(r.meta,f.key)?r.meta[f.key]:undefined,c=counts.get(f.key)!;
      if(v!==undefined&&c.has(v))c.set(v,c.get(v)!+1);
    }
  }
  return {hits,counts};
}

/** What `listView` needs from the selector: the hooks `rows` and `showAll`, `row` for a track row, `say` for the status line, and `redraw` to rebuild the list and focus the element labeled `focus`. */
export interface ListEnv{hk:{rows():SelRow[];showAll(ids:string[]):void};row(r:SelRow):HTMLElement;say(s:string):void;redraw(focus?:string):void}
/** What `listView` makes: the `li` elements of the list, the facet groups to show while `Metadata` is open (built on call), whether any track holds metadata, and in result mode `sync`, which writes the count of hidden results into `Show all`. */
export interface Found{items:HTMLElement[];facets():HTMLElement[];meta:boolean;sync?(rs:SelRow[]):void}
let uid=0;
/** Whether the text holds a word or a pick exists: the list then shows results in place of folders. */
export const active=(v:SelView):boolean=>!!v.q?.trim()||[...v.pick?.values()??[]].some(s=>s.size>0);
/** The list in tree mode: the root's track rows (at most 200), its `Show 200 more` button, then its folders. An open folder holds its own rows, its button, then its subfolders. Folders start open at 50 tracks or fewer, decided once in `v.closed`. A folder opens and closes in place, so its button keeps focus. In result mode (a word or a pick): `Show all` with the hidden count beside it, the matching rows with their paths (at most 200), `Show 200 more results`. */
export function listView(rs:SelRow[],v:SelView,e:ListEnv):Found{
  const fs=keys(rs),pick=v.pick??new Map<string,Set<string>>(),m=match(rs,v.q??'',pick,fs),res=active(v),base=res?`${num(m.hits.length)} of ${num(rs.length)} tracks match`:'';
  e.say(base);
  const page=(rows:SelRow[],key:string,label:string,mk:(r:SelRow)=>HTMLElement):HTMLElement[]=>{
    const shown=Math.min(v.more?.get(key)??ROWS,rows.length),out=rows.slice(0,shown).map(r=>mk(r));
    if(shown<rows.length){
      const b=h('button','ak-btn',{type:'button','data-size':'sm','aria-label':label},`Show ${ROWS} more`);
      b.addEventListener('click',()=>{if(!v.more)v.more=new Map();v.more.set(key,Math.min(shown+ROWS,rows.length));e.say(base);e.redraw(`Show ${rows[shown].name}`);});
      out.push(h('li','gb:px-3 gb:py-1',undefined,b));
    }
    return out;
  };
  const facets=()=>fs.map(f=>h('div','gb:flex gb:flex-wrap gb:items-center gb:gap-1',{role:'group','aria-label':f.key},h('span','gb:text-xs gb:text-muted gb:w-full',undefined,f.key),...f.values.map(val=>{
    const id='gb-count-'+ ++uid,b=h('button','ak-btn',{type:'button','data-size':'sm','data-variant':'outline','aria-pressed':String(v.pick?.get(f.key)?.has(val)??false),'aria-label':`${f.key}: ${val}`,'aria-describedby':id},val),
      chip=h('span','gb:inline-flex gb:items-center gb:gap-1',undefined,b,h('span','gb:text-xs gb:text-muted',{id},num(m.counts.get(f.key)?.get(val)??0)));
    b.addEventListener('click',()=>{
      const p=v.pick??(v.pick=new Map()),s=p.get(f.key)??new Set<string>();
      if(!s.delete(val))s.add(val);
      if(s.size)p.set(f.key,s);else p.delete(f.key);
      v.more=undefined;e.redraw(`${f.key}: ${val}`);
    });
    return chip;
  })));
  if(res||v.table){
    if(v.table&&v.sort){
      const value=(r:SelRow)=>v.sort==='Name'?r.name:v.sort==='Format'?r.kind:r.path.join('/');
      const cmp=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
      m.hits.sort((a,b)=>cmp.compare(value(a),value(b))*(v.desc?-1:1));
    }
    const cid='gb-count-'+ ++uid,hid=()=>match(e.hk.rows(),v.q??'',v.pick??new Map(),[]).hits.filter(r=>!r.shown),
      b=h('button','ak-btn',{type:'button','data-size':'sm','data-variant':'outline','aria-label':'Show all results','aria-describedby':cid},'Show all'),cnt=h('span','gb:text-xs gb:text-muted',{id:cid}),li=h('li','gb:px-3 gb:py-1 gb:flex gb:items-center gb:gap-2',undefined,b,cnt),ids=new Set(m.hits.map(r=>r.id)),
      sync=(rows:SelRow[])=>{const n=rows.filter(r=>ids.has(r.id)&&!r.shown).length;cnt.textContent=num(n);if(n===0&&li.contains(document.activeElement))li.parentElement?.querySelector<HTMLElement>('[role=checkbox]')?.focus();li.hidden=n===0;};
    b.addEventListener('click',()=>{
      const x=hid();if(!x.length)return;
      e.hk.showAll(x.slice(0,ALL).map(r=>r.id));sync(e.hk.rows());e.say(x.length>ALL?`Opened ${ALL} of ${num(x.length)} hidden results. Press Show all again for the next ${ALL}.`:base);
    });
    sync(rs);
    const pathRow=(r:SelRow)=>{const li=e.row(r);if(v.table)li.querySelector('[data-format]')?.after(h('span','gb:text-xs gb:text-muted',{'data-path':true},r.path.join(' / ')||'—'));
      else if(r.path.length)li.querySelector('[data-name]')?.after(h('span','gb:text-xs gb:text-muted gb:truncate gb:max-w-[40%]',undefined,r.path.join('/')));return li;};
    return {items:[li,...page(m.hits,'/results','Show 200 more results',pathRow)],facets,meta:fs.length>0,sync};
  }
  const root=tree(rs);
  if(v.closed===undefined&&root.subs.length)v.closed=rs.length>OPEN_MAX;
  const open=(f:Folder)=>v.open?.get(f.key)??!v.closed;
  const own=(f:Folder,label:string):HTMLElement[]=>[...page(f.rows,f.key,label,e.row),...f.subs.map(folder)];
  const folder=(f:Folder):HTMLElement=>{
    const id='gb-folder-'+ ++uid,on=open(f),n=f.n,
      b=h('button','ak-item gb:flex-1 gb:min-w-0',{type:'button','data-fold':true,'aria-expanded':String(on),'aria-label':`${f.key} folder`,'aria-describedby':id},icon('chev',14),h('span','gb:flex-1 gb:truncate gb:text-left',undefined,f.name)),cnt=h('span','gb:text-xs gb:text-muted',{id},`${num(n)} track${n===1?'':'s'}`),
      all=h('button','ak-btn',{type:'button','data-size':'sm','data-variant':'outline','aria-label':`Show all in ${f.key}`},'Show all'),
      li=h('li','',{'data-folder':f.key},h('div','gb:flex gb:items-center gb:gap-1 gb:pr-2',undefined,b,cnt,all)),
      fresh=(g:Folder,cur:Map<string,SelRow>)=>{g.rows=g.rows.map(r=>cur.get(r.id)??r);for(const s of g.subs)fresh(s,cur);},
      ul=()=>{fresh(f,new Map(e.hk.rows().map(r=>[r.id,r])));return h('ul','gb:pl-3',undefined,...own(f,`Show 200 more in ${f.key}`));};
    if(on)li.append(ul());
    b.addEventListener('click',()=>{
      const o=!open(f);if(!v.open)v.open=new Map();v.open.set(f.key,o);e.say('');b.setAttribute('aria-expanded',String(o));
      const u=li.querySelector(':scope > ul');if(o&&!u)li.append(ul());else if(!o)u?.remove();
    });
    all.addEventListener('click',()=>{
      const hid=under(e.hk.rows(),f.path).filter(r=>!r.shown);if(!hid.length)return;
      e.hk.showAll(hid.slice(0,ALL).map(r=>r.id));
      e.say(hid.length>ALL?`Opened ${ALL} of ${num(hid.length)} hidden tracks in ${f.key}. Press Show all again for the next ${ALL}.`:'');
    });
    return li;
  };
  return {items:own(root,'Show 200 more tracks'),facets,meta:fs.length>0};
}
