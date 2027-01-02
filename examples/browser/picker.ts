import type {BrowserConfig,TrackConfig} from '@nuin/genome-browser';
import {formatOf,pairFiles} from '../../src/browser/config';
import {firstRegion,genomes,preset,sizes} from './genomes';

export interface Draft{files:Map<string,File>;urls:string;genome:string;start:string}
interface Actions{
  reset():void;
  line(title:string,info:string,issue?:boolean):void;
  preview(c:BrowserConfig):void;
  address(s:string):string;
}

export function picker(pane:HTMLElement,local:boolean,draft:Draft,actions:Actions){
  const {files}=draft,{reset,line,preview,address}=actions;
  pane.innerHTML=(local?
    '<label class="pick"><input type="file" multiple aria-label="Add files"><span>Add files</span> or drop them here<small>Include matching indexes. Files stay on this device.</small></label><div class="selection" hidden><output></output><button type="button">Clear</button></div>':
    '<label>One data URL per line<textarea rows="3" placeholder="https://example.org/reference.2bit&#10;https://example.org/reads.bam"></textarea></label>')+
    '<div class="start"><label>Genome<select aria-label="Genome"><option value="">Detect from data</option></select></label><label>Start at <small>Optional</small><input type="text" placeholder="chr1:1,000-2,000" spellcheck="false"></label></div><p class="advice"></p>';
  const genome=pane.querySelector('select')!,start=pane.querySelector<HTMLInputElement>('[type=text]')!,advice=pane.querySelector('p')!;
  const urls=pane.querySelector('textarea'),selection=pane.querySelector<HTMLElement>('.selection');
  for(const g of genomes)genome.add(new Option(g.label,g.id));
  genome.value=draft.genome;start.value=draft.start;
  let generation=0,prepared:BrowserConfig|undefined;
  function review(){
    reset();
    if(!prepared)return;
    const c={...prepared,locus:start.value.trim()||prepared.locus};
    preview(c);
    if(c.locus)line('Starting region',c.locus);
  }
  async function refresh(){
    const version=++generation;
    prepared=undefined;reset();
    start.placeholder='chr1:1,000-2,000';
    genome.disabled=false;
    advice.textContent=genome.value?'Primary chromosome lengths only. Add a FASTA or 2bit file for sequence.':
      local?'BAM, BigWig and Hi-C can open without a reference. For BED or GFF, choose a genome or add a .sizes file.':'Use full HTTP or HTTPS links. Indexes are found beside the data.';
    let ts:TrackConfig[],tables:File[]=[];
    if(local){
      for(const chip of selection!.querySelectorAll('.file-chip'))chip.remove();
      for(const f of files.values()){
        const b=document.createElement('button');
        b.className='remove-file';b.textContent='×';b.title='Remove '+f.name;
        b.setAttribute('aria-label',b.title);
        b.onclick=()=>{files.delete(f.name);void refresh();};
        const group=document.createElement('span');group.className='file-chip';group.append(f.name,b);
        selection!.append(group);
      }
      selection!.hidden=!files.size;
      selection!.querySelector('output')!.textContent=files.size+(files.size===1?' file selected':' files selected');
      ts=pairFiles([...files.values()]);
      const used=new Set(ts.flatMap(t=>[t.index,t.gzi]));
      tables=[...files.values()].filter(f=>/\.(sizes|fai)$/i.test(f.name)&&!used.has(f));
      ts=ts.filter(t=>!tables.includes(t.file!));
      if(!files.size&&!genome.value)return;
    }else{
      const value=urls!.value.trim();
      if(!value&&!genome.value)return;
      try{ts=value?value.split(/\s+/).map(x=>({url:address(x)})):[];}
      catch{line('Check the URLs','Use HTTP or HTTPS without a username or password.',true);return;}
    }
    const refs=ts.filter(t=>['twobit','fasta'].includes(formatOf(t.url??t.file!.name)??''));
    if(refs.length||tables.length){
      genome.value=draft.genome='';genome.disabled=true;
      advice.textContent=refs.length?'Using your supplied reference.':'Using chromosome lengths from your file.';
    }
    if(refs.length+tables.length>1){line('Choose one reference','Remove extra reference or chromosome size files.',true);return;}
    if(local&&files.size&&!ts.length&&!tables.length){line('Add data','Select the data file that goes with your index.',true);return;}
    try{
      const assembly=refs.length?{sequence:refs[0]}:tables.length?await sizes(tables[0]):preset(genome.value);
      const tracks=ts.filter(t=>t!==refs[0]);
      const locus=local?await firstRegion(tracks):undefined;
      if(version!==generation||!genome.isConnected)return;
      if(locus)start.placeholder=locus;
      prepared={assembly,tracks,locus};review();
    }catch(e){
      if(version===generation&&genome.isConnected)line('Cannot read selection',e instanceof Error?e.message:'Choose the files again.',true);
    }
  }
  genome.onchange=()=>{draft.genome=genome.value;void refresh();};
  start.oninput=()=>{draft.start=start.value;if(prepared)review();};
  if(local){
    const input=pane.querySelector<HTMLInputElement>('input[type=file]')!,zone=pane.querySelector<HTMLElement>('.pick')!;
    const add=(list:FileList|null)=>{
      if(!list?.length)return;
      for(const f of list)files.set(f.name,f);
      void refresh();
    };
    input.onchange=()=>{add(input.files);input.value='';};
    zone.ondragover=e=>{e.preventDefault();zone.classList.add('over');};
    zone.ondragleave=()=>zone.classList.remove('over');
    zone.ondrop=e=>{e.preventDefault();e.stopPropagation();zone.classList.remove('over');add(e.dataTransfer?.files??null);};
    selection!.querySelector('button')!.onclick=()=>{files.clear();void refresh();};
  }else if(urls){
    urls.value=draft.urls;urls.oninput=()=>{draft.urls=urls.value;void refresh();};
  }
  void refresh();
}
