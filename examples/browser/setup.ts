import type {createBrowser as create,BrowserConfig,TrackConfig,GenomeBrowser} from '@nuin/genome-browser';
import {picker,type Draft} from './picker';
import {readConfig} from './genomes';
import {formatOf,indexCandidates} from '../../src/browser/config';
import {fromJBrowseConfig} from '../../src/genome-browser-jbrowse';
import {studies,exampleConfig,guide} from './studies';

const modes=['Files','URLs','JBrowse 2','Session','Examples'] as const;
export type SourceTab=typeof modes[number];
// Config snapshots live only in this tab. Reopening a local file still requires its picker.
const recent:BrowserConfig[]=[];
const describe=(v?:string|File)=>typeof v==='string'?v.split(/[?#]/)[0]:v?.name;
function address(value:string){
  const u=new URL(value);
  if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error();
  return u.href;
}
export function setup(createBrowser:typeof create,ready:(b:GenomeBrowser)=>void,source:SourceTab='Files',download?:string){
  const d=document.createElement('dialog');
  d.className='setup';
  d.setAttribute('aria-labelledby','open-title');
  // Focus the title on open. Keyboard navigation starts with the source buttons.
  d.innerHTML=`<h2 id="open-title" tabindex="-1" autofocus>Open a genome</h2>
    <nav aria-label="Data source"></nav>
    <section></section>
    <div class="review" aria-live="polite"></div>
    <footer><button type="button">Cancel</button><button class="primary" type="button" disabled>Open view</button></footer>`;
  document.body.append(d);
  const nav=d.querySelector('nav')!,pane=d.querySelector('section')!,review=d.querySelector('.review')!,go=d.querySelector<HTMLButtonElement>('.primary')!;
  const cancel=d.querySelector('footer button')! as HTMLButtonElement;
  if(download){
    const link=document.createElement('a');
    link.href=download;link.download='genome-browser.html';link.textContent='Download offline browser';
    cancel.before(link);
  }
  let config:BrowserConfig|undefined,busy=false,request:AbortController|undefined;
  const draft:Draft={files:new Map(),urls:'',genome:'',start:''};
  function line(title:string,info='',issue=false){
    const row=document.createElement('div'),label=document.createElement('strong');
    label.textContent=title;row.append(label,info);review.append(row);
    if(issue)row.className='issue';
  }
  function reset(){review.replaceChildren();config=undefined;go.disabled=true;}
  function preview(c:BrowserConfig){
    const a=c.assembly,seq=a?.sequence;
    let valid=true,hasLengths=!!(seq||a?.chromSizes||a?.contigs?.length);
    function show(t:TrackConfig,ref=false){
      const path=t.url??t.file?.name??t.local??'',format=t.format??formatOf(path);
      const idx=format?indexCandidates(path,format):[];
      const missing=t.file&&((!t.index&&idx.length)?idx[0]:idx.length>1&&format==='fasta'&&!t.gzi?idx[1]:undefined);
      const problem=missing?'Add '+missing:!format&&!t.sources?'Unknown format':'';
      if(problem)valid=false;
      if(format&&['hic','bam','bigwig','bigbed','cram','vcf'].includes(format))hasLengths=true;
      if(format==='cram'&&!seq){valid=false;line('Reference needed','Add a matching 2bit or indexed FASTA.',true);}
      const details=[describe(path),describe(t.index)??(t.url&&idx.length?'Try '+describe(idx[0]):''),describe(t.gzi),t.local?'Reselect in Tracks':'',problem];
      line(ref?'Reference':t.name??format?.toUpperCase()??'Track',details.filter(Boolean).join(' · '),!!problem);
      for(const s of t.sources??[])show(s);
    }
    if(a?.name)line('Assembly',a.name+(a.contigs?.length?' · '+a.contigs.length+' chromosomes or contigs':''));
    if(seq)show(typeof seq==='string'?{url:seq}:seq instanceof File?{file:seq}:seq,true);
    if(a?.chromSizes)line('Lengths',describe(a.chromSizes));
    if(typeof a?.aliases==='string')line('Aliases',describe(a.aliases));
    if(a?.cytobands)line('Cytobands',describe(a.cytobands));
    if(c.trackMeta)line('Track metadata',describe(c.trackMeta));
    if(c.names)line('Names',typeof c.names==='string'?describe(c.names):[describe(c.names.url??c.names.local),describe(c.names.index)].filter(Boolean).join(' · '));
    for(const t of c.tracks??[])show(typeof t==='string'?{url:t}:t);
    if(!hasLengths){line('Lengths needed','Choose a genome or add a reference, chromosome sizes or a track with contig lengths.',true);valid=false;}
    if(valid){config=c;go.disabled=false;}
  }
  let active=0;
  function select(mode:number){
    active=mode;request?.abort();reset();
    go.hidden=mode===4;
    Array.from(nav.children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)));
    if(mode===4){
      pane.innerHTML='<p>Explore synthetic data. Choosing a comparison replaces the current view.</p>';
      for(const study of studies){
        const button=document.createElement('button');
        button.className='sample';
        button.innerHTML='<svg aria-hidden="true" width="47" height="36" viewBox="0 0 47 36"><path d="'+study.draw+'" stroke="currentColor" stroke-width="3" fill="none"/></svg><span><strong>'+study.title+'</strong>'+study.summary+'</span>';
        button.onclick=()=>open(study);
        pane.append(button);
      }
    }else if(mode<2){
      picker(pane,mode===0,draft,{reset,line,preview,address});
    }else{
      pane.innerHTML=mode===2?`
        <div class="config-link"><label>JBrowse 2 config URL<input type="url" placeholder="https://example.org/config.json" autocomplete="off"></label><button type="button">Preview</button></div>
        <label>Or choose config.json<input type="file" accept=".json"></label>
        <label hidden>Base folder URL<input type="url" placeholder="https://example.org/data/"></label>
        <label hidden>Assembly<select></select></label>
        <p>Preview reads only the configuration. Opening the view contacts the listed data servers.</p>`:
        '<label>Saved session<input type="file" accept=".json"></label><p>Open only a session you trust. Its data links will be contacted when you open the view.</p>';
      const input=pane.querySelector<HTMLInputElement>('input[type=file]')!,link=pane.querySelector<HTMLInputElement>('.config-link input'),base=pane.querySelector<HTMLInputElement>('label[hidden] input'),assembly=pane.querySelector('select');
      let json:unknown;
      function accept(data:unknown){
        if(assembly){
          assembly.replaceChildren();
          for(const a of (data as {assemblies?:{name:string}[]})?.assemblies??[])if(typeof a?.name==='string')assembly.add(new Option(a.name,a.name));
          assembly.parentElement!.hidden=assembly.length<2;
        }
        json=data;render();
      }
      function render(){
        reset();if(!json){line('Cannot preview','Choose a valid configuration file.',true);return;}
        try{
          if(mode===3){
            const {assembly,tracks,locus,theme,state,names,highlights,trackMeta}=json as BrowserConfig;
            if(state?.v!==1||!Array.isArray(tracks))throw Error();
            preview({assembly,tracks,locus,theme,state,names,highlights,trackMeta});
          }else{
            const path=base!.value.trim();
            const result=fromJBrowseConfig(json,{assembly:assembly?.value||undefined,base:path?address(path.replace(/\/?$/,'/')):undefined});
            const count=result.config.tracks?.length??0;
            line('Import preview',count+(count===1?' track':' tracks')+' · '+result.skipped.length+' skipped parts');
            preview(result.config);
            for(const item of result.skipped)line('Skipped '+item.what,item.reason);
            base!.parentElement!.hidden=!result.notes.length&&!base!.value;
            if(result.notes.length){line('Relative links','Enter the base folder URL to resolve these paths.',true);go.disabled=true;}
          }
        }catch{reset();line('Cannot preview','Check the JSON file and any base folder URL.',true);}
      }
      if(mode===3&&recent.length){
        const history=document.createElement('section'),title=document.createElement('p');
        title.textContent='Recent sessions in this tab';history.append(title);pane.append(history);
        for(const view of recent){
          const pick=document.createElement('button');
          pick.textContent=[view.assembly?.name,view.locus,view.tracks?.length+' tracks'].filter(Boolean).join(' · ');
          pick.onclick=()=>{input.value='';json=view;render();};history.append(pick);
        }
        const clear=document.createElement('button');clear.textContent='Clear recent sessions';
        clear.onclick=()=>{recent.length=0;history.remove();json=undefined;reset();};history.append(clear);
      }
      if(base&&link){
        base.oninput=render;
        const previewButton=pane.querySelector<HTMLButtonElement>('.config-link button')!;
        const invalidate=()=>{
          request?.abort();reset();json=undefined;input.value='';base.value='';
          base.parentElement!.hidden=true;assembly!.parentElement!.hidden=true;
          previewButton.disabled=!link.value.trim();
        };
        link.oninput=invalidate;invalidate();
        link.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();previewButton.click();}};
        previewButton.onclick=async()=>{
          invalidate();
          let url:string;
          try{url=address(link.value.trim());}
          catch{line('Check the URL','Use a direct HTTP or HTTPS config.json link without credentials.',true);return;}
          const {signal}=request=new AbortController();
          previewButton.disabled=true;line('Reading configuration…');
          try{
            const data=await readConfig(url,signal);
            if(signal.aborted||!link.isConnected)return;
            base.value=new URL('.',url).href;
            accept(data);
          }catch{
            if(!signal.aborted){reset();line('Cannot read configuration','Use a direct, public JSON URL under 8 MiB that allows browser access, or choose the file below.',true);}
          }finally{if(!signal.aborted)previewButton.disabled=false;}
        };
      }
      if(assembly)assembly.onchange=render;
      input.onchange=async()=>{
        request?.abort();reset();json=undefined;const file=input.files?.[0];if(!file)return;
        if(base&&link){base.value=link.value='';base.parentElement!.hidden=true;assembly!.parentElement!.hidden=true;pane.querySelector<HTMLButtonElement>('.config-link button')!.disabled=true;}
        if(file.size>8*1024*1024){line('File too large','Choose a JSON file under 8 MiB.',true);return;}
        try{
          const text=await file.text();if(!input.isConnected||input.files?.[0]!==file)return;
          accept(JSON.parse(text));
        }catch{line('Cannot read JSON','Choose a valid configuration file.',true);}
      };
    }
  }
  for(const [i,label] of modes.entries()){
    const b=document.createElement('button');b.textContent=label;b.onclick=()=>select(i);nav.append(b);
  }
  cancel.onclick=()=>d.close();
  d.oncancel=e=>{if(busy)e.preventDefault();};
  d.onclose=()=>{request?.abort();d.remove();document.getElementById(source==='Examples'?'examples':'open-data')?.focus();};
  async function open(study?:typeof studies[number]){
    if((!config&&!study)||busy)return;
    const old=document.getElementById('browser')!,next=document.createElement('div');
    next.style.visibility='hidden';old.after(next);
    busy=nav.inert=pane.inert=cancel.disabled=go.disabled=true;go.textContent='Opening…';
    try{
      if(study)line('Opening '+study.title+'…');
      const browser=await createBrowser(next,{...(study?exampleConfig(study):{...config,size:'large',hash:false}),commands:{open:tab=>setup(createBrowser,ready,tab,download)}});
      if(active<2&&config?.locus&&!study){
        try{browser.setLocus(config.locus);}
        catch{
          browser.destroy();next.remove();
          line('Cannot place starting region','Check the chromosome and coordinates or choose the matching genome.',true);
          busy=nav.inert=pane.inert=cancel.disabled=go.disabled=false;go.textContent='Open view';
          return;
        }
      }
      const previous=window.browserDemo.browser;
      if(previous){
        const saved=previous.exportSession();
        if(!saved.tracks?.some(t=>typeof t!=='string'&&t.text!==undefined)){recent.unshift(saved);recent.splice(5);}
        previous.destroy();
      }
      old.remove();next.id='browser';next.style.visibility='';
      ready(browser);guide(browser,study);d.close();
    }catch(e){
      if(study)review.replaceChildren();
      next.remove();if((e as {code?:string})?.code==='contig')line('No chromosome lengths','Choose a genome or add a .sizes file. VCF headers need contig lengths for automatic detection.',true);
      else line('Could not open this view','Check the assembly, file formats and indexes. Remote files must allow browser access.',true);
      busy=nav.inert=pane.inert=cancel.disabled=go.disabled=false;go.textContent='Open view';
    }
  }
  go.onclick=()=>open();
  select(modes.indexOf(source));d.showModal();
}
