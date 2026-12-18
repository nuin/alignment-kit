const OPEN_MAX=50,ROWS=200,FACETS=8,VALUES=24,ALL=24,FIND_MIN=10;
export interface SelRow{id:string;name:string;kind:string;swatch:string;shown:boolean;path:string[];meta:Record<string,string>}
export interface SelView{open?:Map<string,boolean>;closed?:boolean;more?:Map<string,number>;q?:string;pick?:Map<string,Set<string>>;facets?:boolean;find?:boolean}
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
const hay=(r:SelRow)=>{let t=text.get(r);if(t===undefined)text.set(r,t=[r.name,r.path.join('/'),...Object.values(r.meta)].join('\n').toLowerCase());return t;};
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
