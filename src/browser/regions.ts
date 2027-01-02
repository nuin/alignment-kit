import {h} from './dom';
import {formatLocus,parseLocus} from './locus';
import {button,file,hint,line,save,type Work} from './work';
import type {Locus} from './types';

interface Region extends Locus{name?:string}
const labels=new WeakMap<Work['browser'],Map<string,string>>();

/** Validate the complete import before changing any highlights. BED is 0-based, end exclusive. */
export function bedRegions(text:string,resolve:(name:string)=>{name:string;length:number}|undefined){
  const rows=new Map<string,Region>();
  for(const [i,raw] of text.split(/\r?\n/).entries()){
    const s=raw.trim();
    if(!s||/^(#|track\s|browser\s)/.test(s))continue;
    const [id,a,b,name]=s.includes('\t')?s.split('\t'):s.split(/\s+/),c=resolve(id);
    if(!c||!/^\d+$/.test(a)||!/^\d+$/.test(b)||+b<=+a||+b>c.length)
      throw Error('Check the chromosome and BED coordinates on line '+(i+1)+'.');
    const r={contig:c.name,start:+a+1,end:+b,name};
    rows.set(formatLocus(r),r);
    if(rows.size>100)throw Error('Open larger BED files as tracks. Highlights hold 100 regions.');
  }
  if(!rows.size)throw Error('No BED intervals found.');
  return rows;
}

export function regions(w:Work){
  const b=w.browser,source=file('Import BED','.bed,.tsv,.txt'),list=h('div','ak-catalog');
  const names=labels.get(b)??new Map<string,string>();
  const current=()=>b.getHighlights().map(x=>parseLocus(x.locus,w.assembly)!);
  function draw(){
    list.replaceChildren(...current().map(l=>{
      const k=formatLocus(l),title=names.get(k);
      return button(title?title+' · '+k:k,()=>w.go(l));
    }));
    w.note(list.childElementCount+' of 100 highlights');
  }
  function add(rows:Map<string,Region>){
    const old=b.getHighlights(),keys=new Set(old.map(x=>x.locus));
    const extra=[...rows.keys()].filter(k=>!keys.has(k));
    if(old.length+extra.length>100)return w.note('Remove highlights first. Adding these regions would exceed 100.');
    for(const k of names.keys())if(!keys.has(k))names.delete(k);
    for(const [key,r] of rows)if(r.name)names.set(key,r.name);
    labels.set(b,names);b.setHighlights([...old,...extra]);draw();
  }
  source.onchange=async()=>{
    const f=source.files?.[0];if(!f)return;
    try{
      if(f.size>1_048_576)throw Error('Open files over 1 MiB as tracks.');
      const data=await f.text();
      if(!w.body.isConnected||source.files?.[0]!==f)return;
      const cs=new Map(w.assembly.contigs.map(c=>[c.name,c]));
      add(bedRegions(data,id=>cs.get(w.assembly.canonical(id)??'')));
    }catch(e){if(w.body.isConnected&&source.files?.[0]===f)w.note((e as Error).message);}
  };
  const output=()=>{
    const rows=current();
    if(!rows.length)return w.note('Add a region first.');
    save('highlights.bed',rows.map(l=>[l.contig,l.start-1,l.end,names.get(formatLocus(l))??'.'].join('\t')).join('\n')+'\n');
  };
  w.body.append(hint('Add a local BED file to highlights. Select a region to open it. Names stay in this browser.'),source,
    line(button('Add current region',()=>add(new Map([[formatLocus(w.here),w.here]]))),button('Export highlights',output),
      button('Manage highlights',()=>{w.close();w.highlights();})),list);
  draw();
}
