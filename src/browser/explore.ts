import {h,num} from './dom';
import {button,input,line,hint,save,file,type Work} from './work';
import {motif,reverse} from './motif';
import {formatLocus,parseLocus} from './locus';
import {endsOf,mateOf,type Ends} from './data/arcs';
import {itemsOf} from './items';
import type {Locus} from './types';
import {PafLineParser,type PafRecord} from '../synteny/paf';

const failure=(e:unknown)=>e instanceof Error?e.message:String(e);
const tab=(s:string)=>s.replace(/[\t\n\r]/g,' ').replace(/^(\s*[=+@-])/,"'$1");
const check=(label:string,on:boolean)=>{
  const box=h('input','',{type:'checkbox'}) as HTMLInputElement;box.checked=on;
  return {box,el:h('label','ak-line',undefined,box,label)};
};
export function sequence(w:Work,profile=false){
  const l=w.here,id=w.reference,contig=id&&w.assembly.fileName(id,l.contig),n=l.end-l.start+1;
  w.body.append(hint(formatLocus(l)+' · '+num(n)+' bp'));
  if(!id||!contig)return w.note('Load an indexed FASTA or 2bit reference for this contig first.');
  if(n>1_000_000)return w.note('Zoom to a region of at most 1,000,000 bases.');
  const key={},q=input('DNA motif','','IUPAC motif, e.g. ATG'),both=check('Both strands',true),result=h('div','ak-catalog');
  const find=button('Search',search,true),fasta=button('Save FASTA',()=>write(false)),rc=button('Save reverse complement',()=>write(true));
  let seq='';
  function write(rev:boolean){
    const s=rev?reverse(seq):seq;
    save('region.fa','>'+formatLocus(l).replaceAll(',','')+' strand='+(rev?'-':'+')+'\n'+s.match(/.{1,80}/g)!.join('\n')+'\n');
  }
  function search(){
    result.replaceChildren();if(!seq)return;
    try{
      const {count,hits,length}=motif(seq,q.value,both.box.checked);
      const ls=hits.map(({offset})=>({contig:l.contig,start:l.start+offset,end:l.start+offset+length-1}));
      w.note(num(count)+' matches'+(count>500?' · first 500 shown':'')+'.');
      if(!count)return;
      const existing=new Set(w.browser.getHighlights().map(h=>h.locus)),room=100-w.browser.getHighlights().length;
      const marks=[...new Set(ls.map(formatLocus))].filter(s=>!existing.has(s)).slice(0,room);
      const mark=button('Highlight matches',()=>{
        if(!marks.length)return w.note(room?'The listed matches are already highlighted.':'Remove some highlights first. The browser holds 100.');
        const before=w.browser.getHighlights();w.browser.setHighlights([...before,...marks]);
        w.close();
      });
      mark.textContent=marks.length?'Highlight first '+marks.length:'Highlight matches';
      result.append(line(mark,button('Save listed hits',()=>save('matches.tsv','contig\tstart\tend\tstrand\n'+ls.map((x,i)=>[tab(x.contig),x.start,x.end,hits[i].strand].join('\t')).join('\n')+'\n'))));
      ls.forEach((x,i)=>result.append(button(formatLocus(x)+'  '+hits[i].strand,()=>w.go(x))));
    }catch(e){w.note(failure(e));}
  }
  q.onkeydown=e=>{if(e.key==='Enter')search();};
  q.oninput=both.box.onchange=()=>{result.replaceChildren();if(seq)w.note('');};
  if(!profile)w.body.append(line(q,find,both.el),hint('Overlapping matches on A, C, G and T. Palindromes count once.'),line(fasta,rc),result);
  find.disabled=fasta.disabled=rc.disabled=true;w.note('Reading reference…');
  w.dispose=()=>w.worker.cancel(id,key);
  void w.worker.fetch({track:id,contig,start:l.start-1,end:l.end,bpPerPx:1,options:{}},undefined,key).then(d=>{
    if(!w.body.isConnected)return;
    if(d.type!=='sequence'||d.seq.length!==n)throw Error('The reference does not cover this region.');
    seq=d.seq;find.disabled=fasta.disabled=rc.disabled=false;
    const [{called,gc}]=gcBins(seq,n);
    if(profile)gcProfile(w,seq);
    w.note(num(called)+' called bases'+(called?' · '+(gc*100/called).toFixed(1)+'% GC':''));
  }).catch(e=>{if(w.body.isConnected)w.note(failure(e));});
}
// Keep the bins disjoint, including the final short bin. A missing value is distinct from 0% GC.
export function gcBins(seq:string,size:number){
  if(!Number.isSafeInteger(size)||size<1)throw Error('Choose a positive whole number of bases.');
  const bins=[];
  for(let start=0;start<seq.length;start+=size){
    const end=Math.min(seq.length,start+size);
    let called=0,gc=0;
    for(let i=start;i<end;i++){
      const code=seq.charCodeAt(i)&~32;
      if(code===67||code===71){gc++;called++;}
      else if(code===65||code===84)called++;
    }
    bins.push({start,end,called,gc,percent:called?(100*gc/called).toFixed(1):''});
  }
  return bins;
}
function gcProfile(w:Work,seq:string){
  const l=w.here,width=Math.ceil(seq.length/50),bins=gcBins(seq,width);
  const plot=svg('svg',{viewBox:'0 0 540 160',class:'ak-chart',role:'img','aria-label':'GC percentage by reference window'});
  const rows=h('div','ak-catalog'),step=480/bins.length,tsv=['contig\tstart\tend\tcalled\tgc\tpercent'];
  for(const tick of [0,50,100]){
    const y=140-tick*1.2;
    plot.append(svg('path',{d:'M45 '+y+'h480',stroke:'var(--ak-line-strong)'}),svg('text',{x:4,y:y+4,fill:'currentColor','font-size':12},tick+'%'));
  }
  bins.forEach(({start,end,called,gc,percent},i)=>{
    const locus={contig:l.contig,start:l.start+start,end:l.start+end-1},value=percent?percent+'% GC':'No calls';
    const label=formatLocus(locus)+' · '+value;
    const go=()=>w.go(...w.browser.getLoci().map((x,j)=>j===w.active?locus:x));
    const x=45+i*step,height=percent?Math.max(1,+percent*1.2):2;
    const bar=svg('rect',{x,y:140-height,width:step-1,height,fill:percent?'var(--ak-accent)':'var(--ak-muted)'});
    bar.append(svg('title',{},label));bar.style.cursor='pointer';bar.addEventListener('click',go);plot.append(bar);
    rows.append(button(label,go));tsv.push([tab(l.contig),locus.start,locus.end,called,gc,percent].join('\t'));
  });
  w.body.append(plot,line(hint(num(width)+' bp per bin · A, C, G and T only'),button('Save GC table',()=>save('gc.tsv',tsv.join('\n')+'\n'))),rows);
}
interface Row{track:string;kind:string;name:string;l:Locus;mate?:Locus;pair?:Locus[];ends?:Ends}
function rows(w:Work,sv:boolean){
  const out:Row[]=[],ls=w.browser.getLoci();
  for(const t of w.tracks)if(t.shown&&!t.err)for(const [i,l] of ls.entries()){
    const cell=t.cells[i],d=cell.last;
    if(cell.loading||cell.held?.contig!==l.contig||!d)continue;
    if(d.type==='variant'){
      for(const r of d.records){
        const ends=endsOf(r);
        if((sv&&!ends&&r.cls!=='sv'&&r.cls!=='bnd')||r.start>=l.end||Math.max(r.end,r.start+1)<l.start)continue;
        const m=mateOf(r,{contig:l.contig,start:l.start-1,end:l.end}),other=m&&w.assembly.canonical(m.contig);
        const mate=m&&other?{contig:other,start:m.from,end:m.to}:undefined;
        const anchor=ends&&m&&!r.mate&&!r.sv?.anchors&&m.end.at===ends.a.at?r.end:r.pos;
        const pair=mate?[{contig:l.contig,start:Math.max(1,anchor-499),end:anchor+500},mate]:undefined;
        out.push({track:t.name,kind:r.sv?.type||r.cls,name:r.id&&r.id!=='.'?r.id:r.ref+' → '+r.alt.join(','),l:{contig:l.contig,start:r.start+1,end:Math.max(r.start+1,r.end)},mate,pair,ends});
      }
    }else if(!sv&&d.type==='feature'){
      for(const x of itemsOf(d,l.start-1,l.end))out.push({track:t.name,kind:x.kind,name:x.name,l:{contig:l.contig,start:x.start+1,end:Math.max(x.start+1,x.end)}});
    }
  }
  return out;
}
export function records(w:Work,sv:boolean,split=false){
  const all=rows(w,sv).filter(r=>!split||r.pair),q=input('Filter records','','Filter by track, type, name or position'),list=h('div','ak-records');
  const cells=(r:Row)=>[r.track,r.kind,r.name,r.l.contig,r.l.start,r.l.end,r.mate?formatLocus(r.mate):''];
  const exportRows=button('Save TSV',()=>save('records.tsv',['track\ttype\tname\tcontig\tstart\tend\tmate_window',...shown.map(r=>cells(r).map(x=>typeof x==='number'?x:tab(x)).join('\t'))].join('\n')+'\n'));
  let shown=all,limit=100;
  function draw(){
    const key=q.value.trim().toLowerCase();
    shown=key?all.filter(x=>cells(x).join(' ').toLowerCase().includes(key)):all;
    exportRows.disabled=!shown.length;
    list.replaceChildren();
    w.note(!all.length?'No loaded '+(split?'breakpoint pairs':sv?'structural variants':'features or variants')+'. Show a matching track, wait for it to load or zoom in.':num(shown.length)+' of '+num(all.length)+' records · 1-based inclusive');
    for(const r of shown.slice(0,limit)){
      const open=button(formatLocus(r.l),()=>w.go(r.l)),name=h('strong','',undefined,r.name);
      const row=h('div','ak-record',undefined,h('div','',undefined,name,hint(r.track+' · '+r.kind)),open);
      if(r.pair){const b=button('Split',()=>w.go(...r.pair!));b.title=formatLocus(r.mate!);row.append(b);}
      list.append(row);
    }
    if(limit<shown.length)list.append(button('Show more',()=>{limit+=100;draw();}));
  }
  w.body.append(hint('Loaded '+(sv?'variants':'features and variants')+' in visible regions. Each region contributes its own rows.'),line(q,exportRows),list);
  if(split)w.body.append(button('Enter two breakpoints',()=>{
    const a=input('First breakpoint',formatLocus(w.here)),b=input('Second breakpoint');
    w.body.append(a,b,button('Open both',()=>w.go(a.value,b.value),true));b.focus();
  }));
  q.oninput=()=>{limit=100;draw();};draw();
}
function svg(tag:string,attrs:Record<string,string|number>,label?:string){
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
  if(label)e.textContent=label;
  return e;
}
function chart(name:string){
  return svg('svg',{viewBox:'0 0 560 300',class:'ak-chart',role:'img','aria-label':name});
}
export function overview(w:Work,circle:boolean){
  const a=w.assembly,cs=a.contigs.filter(c=>c.length>0).sort((x,y)=>y.length-x.length),shown=cs.slice(0,64);
  if(!shown.length)return w.note('This view needs contig lengths. Load a reference first.');
  const total=shown.reduce((n,c)=>n+c.length,0),longest=shown[0].length;
  const q=input('Filter assembly','','Find a contig'),list=h('div','ak-catalog');
  w.body.append(hint((a.name??'Assembly')+' · '+num(cs.length)+' contigs with lengths'+(circle?' · '+num(total)+' bp on ring':'')));
  if(circle){
    const g=chart('Contigs by length with visible regions, highlights and loaded breakpoints');
    const point=(at:number,r:number)=>[280+r*Math.sin(at*2*Math.PI),150-r*Math.cos(at*2*Math.PI)].join(' ');
    const ring=(at:number,size:number,r:number,stroke:string,width:number)=>{
      const arc=svg('path',{d:'M'+point(at,r)+'A'+r+' '+r+' 0 '+(size>.5?1:0)+' 1 '+point(at+Math.min(.999999,size),r),stroke,'stroke-width':width,fill:'none'});
      g.append(arc);return arc;
    };
    const offsets=new Map<string,number>();let offset=0;
    const ranges=w.browser.getLoci();
    for(const [i,c] of shown.entries()){
      const size=c.length/total,start=offset/total,gap=Math.min(.003,size*.08);
      offsets.set(c.name,offset);
      const arc=ring(start,size-gap,113,i%2?'var(--ak-muted)':'var(--ak-accent)',15);
      arc.style.cursor='pointer';arc.append(svg('title',{},c.name+' · '+num(c.length)));arc.addEventListener('click',()=>w.go(c.name));
      if(size>.055){
        const [x,y]=point(start+size/2,135).split(' ');
        g.append(svg('text',{x,y,fill:'currentColor','text-anchor':'middle','font-size':11},c.name));
      }
      for(const l of ranges)if(l.contig===c.name)ring((offset+l.start-1)/total,Math.max(.003,(l.end-l.start+1)/total),99,'var(--ak-accent)',6);
      offset+=c.length;
    }
    for(const x of w.browser.getHighlights()){
      const l=parseLocus(x.locus,a),at=l&&offsets.get(l.contig);
      if(l&&at!==undefined)ring((at+l.start-1)/total,Math.max(.003,(l.end-l.start+1)/total),90,'var(--ak-warn)',6);
    }
    const links=new Set<string>();
    for(const {ends} of rows(w,true)){
      if(!ends?.b||links.has(ends.key))continue;
      const s=offsets.get(a.canonical(ends.a.contig)??''),t=offsets.get(a.canonical(ends.b.contig)??'');
      if(s===undefined||t===undefined)continue;
      g.append(svg('path',{d:'M'+point((s+ends.a.at)/total,101)+' Q280 150 '+point((t+ends.b.at)/total,101),stroke:'var(--ak-danger)',fill:'none','stroke-opacity':.85,'stroke-width':1.5}));
      links.add(ends.key);if(links.size===500)break;
    }
    w.body.append(g,hint('Select a segment to open it. Inner marks show current regions and highlights. '+links.size+(links.size===1?' breakpoint link.':' breakpoint links.')+(links.size===500?' Limit reached.':'')+(cs.length>64?' Ring limited to the 64 longest contigs.':'')));
  }
  const draw=()=>{
    const matches=cs.filter(c=>c.name.toLowerCase().includes(q.value.toLowerCase()));
    list.replaceChildren(...matches.slice(0,100).map(c=>{
      const b=button(c.name,()=>w.go(c.name)),bar=h('i','');bar.style.width=100*c.length/longest+'%';
      b.append(h('span','gb:text-muted',undefined,num(c.length)+' bp'),bar);return b;
    }));
    w.note(matches.length>100?'First 100 matches by length. Refine your filter.':matches.length?'':'No matching contigs.');
  };
  w.body.append(q,list);q.oninput=draw;draw();
}
// A plain PAF preview with target navigation. Keep comparisons in memory only.
const plots=new WeakMap<Work['browser'],PafRecord[]>();
export function comparePlot(w:Work,dot:boolean){
  const f=file('Alignment PAF','.paf,.txt'),area=h('div','ak-plot'),sample=button('Try synthetic PAF',()=>load(
    ['query\t100000\t2000\t28000\t+\ttarget\t100000\t1000\t27000\t25000\t26000\t60',
     'query\t100000\t35000\t61000\t-\ttarget\t100000\t30000\t56000\t23000\t26000\t55',
     'query\t100000\t74000\t99000\t+\ttarget\t100000\t64500\t89500\t24500\t25000\t60'].join('\n'),true));
  function load(text:string,demo=false){
    const p=new PafLineParser(),all=p.push(text);all.push(...p.end());
    if(!all.length){area.replaceChildren();w.note('No valid PAF alignments. Choose an uncompressed PAF.');return;}
    if(!demo)plots.set(w.browser,all);
    render(all,demo,p.warnings.join(' '));
  }
  function render(all:PafRecord[],demo=false,warning=''){
    const pairs=new Map<string,PafRecord[]>();
    for(const r of all){
      const k=JSON.stringify([r.tName,r.qName]);if(!pairs.has(k))pairs.set(k,[]);
      pairs.get(k)!.push(r);
    }
    const data=[...pairs.values()],select=h('select','ak-entry',{'aria-label':'Contig pair'}) as HTMLSelectElement;
    for(const rs of data)select.add(new Option(rs[0].tName+' ↔ '+rs[0].qName+' · '+num(rs.length)));
    const plot=h('div','ak-plot');
    area.replaceChildren(select,plot);
    const draw=()=>{
      const records=data[select.selectedIndex],r=records[0],g=chart(dot?'Dotplot':'Synteny ribbons'),list=h('div','ak-catalog');
      const label=(x:number,y:number,s:string)=>g.append(svg('text',{x,y,fill:'currentColor','font-size':13},s));
      label(34,22,r.tName+' · '+num(r.tLen)+' bp');label(34,288,r.qName+' · '+num(r.qLen)+' bp'+(dot?' · query increases upwards':''));
      g.append(svg('path',{d:dot?'M34 38V260H526':'M34 38H526M34 260H526',stroke:'currentColor',fill:'none','stroke-width':2}));
      const match=w.assembly.contigs.find(c=>c.name===w.assembly.canonical(r.tName));
      const linked=!demo&&match?.length===r.tLen;
      for(const [i,x] of records.slice(0,2500).entries()){
        const a=34+x.tStart*492/r.tLen,b=34+x.tEnd*492/r.tLen,rev=x.strand<0,color=rev?'var(--ak-danger)':'var(--ak-accent)';
        const u=(rev?x.qEnd:x.qStart)/r.qLen,v=(rev?x.qStart:x.qEnd)/r.qLen;
        const d=dot?'M'+a+' '+(260-u*222)+'L'+b+' '+(260-v*222):'M'+a+' 38H'+b+'L'+(34+v*492)+' 260H'+(34+u*492)+'Z';
        const path=svg('path',{d,fill:dot?'none':color,'fill-opacity':.42,stroke:color,'stroke-width':dot?2:.6});
        const target={contig:x.tName,start:x.tStart+1,end:x.tEnd},text=formatLocus(target)+' '+(rev?'−':'+')+' '+formatLocus({contig:x.qName,start:x.qStart+1,end:x.qEnd});
        path.append(svg('title',{},text));g.append(path);
        if(linked){path.style.cursor='pointer';path.addEventListener('click',()=>w.go(target));}
        if(i<50)list.append(linked?button(text,()=>w.go(target)):hint(text));
      }
      plot.replaceChildren(g,hint('Blue shows forward alignments. Red shows reverse alignments. '+(linked?'Select a block to open its target.':demo?'Synthetic example.':'Target name or length differs from the assembly.')),list);
      w.note((demo?'Synthetic · ':'')+num(records.length)+' alignments'+(records.length>2500?' · first 2,500 plotted':'')+(records.length>50?' · first 50 listed':'')+' '+warning);
    };
    select.onchange=draw;draw();
  }
  f.onchange=async()=>{
    const data=f.files?.[0];if(!data)return;
    if(data.size>5_000_000)return w.note('Preview accepts up to 5 MB. Use Synteny Canvas for larger alignments.');
    try{const text=await data.text();if(w.body.isConnected&&data===f.files?.[0])load(text);}catch(e){w.note(failure(e));}
  };
  w.body.append(hint('Choose an uncompressed PAF file up to 5 MB. Both comparison views share your last file.'),line(f,sample),area);
  const prev=plots.get(w.browser);if(prev)render(prev);
}
export function saveBed(ls:Locus[]){
  save('regions.bed',ls.map(l=>[l.contig.replace(/[\t\r\n]/g,'_'),l.start-1,l.end].join('\t')).join('\n')+'\n');
}
/** Depth uses the same loaded columns as the hover readout. Never count missing data as zero. */
export function coverage(w:Work){
  const output=['track\tcontig\tstart\tend\tmean_depth\tmax_depth\tcovered_bases\tspan'];
  w.body.append(hint('Depth of aligned bases in each visible region. Only complete, loaded windows are included. The same filters apply as in the tracks.'));
  for(const [i,l] of w.browser.getLoci().entries()){
    const n=l.end-l.start+1;
    for(const t of w.tracks){
      if(t.type!=='alignment'||!t.shown||t.err)continue;
      const cell=t.cells[i],d=cell.last;
      if(cell.loading||cell.held?.contig!==l.contig||d?.type!=='alignment'||d.truncated||d.zoom)continue;
      const {depth,start}=d.cov,j=l.start-1-start;
      if(j<0||j+n>depth.length)continue;
      let max=0,covered=0,total=0;
      for(const x of depth.subarray(j,j+n)){max=Math.max(max,x);total+=x;if(x)covered++;}
      const avg=(total/n).toFixed(2);
      output.push([tab(t.name),tab(l.contig),l.start,l.end,avg,max,covered,n].join('\t'));
      w.body.append(h('div','ak-record',undefined,h('div','',undefined,h('strong','',undefined,t.name),hint(formatLocus(l))),
        h('div','',undefined,avg+'× mean · '+num(max)+'× peak',hint(num(covered)+' of '+num(n)+' bases covered'))));
    }
  }
  if(output.length===1)return w.note('Show a BAM or CRAM track, zoom in and wait for the reads to load.');
  w.body.append(button('Save coverage TSV',()=>save('coverage.tsv',output.join('\n')+'\n'),true));
}
