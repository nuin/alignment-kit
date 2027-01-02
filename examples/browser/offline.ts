import {setup,type SourceTab} from './setup';
import {studies,exampleConfig,guide} from './studies';
import type {BrowserConfig,GenomeBrowser} from '@nuin/genome-browser';
declare const MsaBrowser:typeof import('@nuin/genome-browser');

const demo:Window['browserDemo']=window.browserDemo={};
const open=document.querySelector<HTMLButtonElement>('#open-data')!;
const examples=document.querySelector<HTMLButtonElement>('#examples')!;
const status=document.querySelector<HTMLOutputElement>('#status')!;
// WebKit cannot read user-selected files from a blob worker on file: pages.
const create=(el:HTMLElement,config:BrowserConfig)=>MsaBrowser.createBrowser(el,{...config,worker:location.protocol!=='file:'});
function ready(b:GenomeBrowser){
  demo.browser=b;
  document.getElementById('welcome')!.hidden=true;
  status.textContent='';
  b.on('error',e=>{status.textContent=e.message;});
}
function choose(source:SourceTab='Files'){
  setup(create,ready,source);
}
open.onclick=()=>choose();
examples.onclick=()=>choose('Examples');
const study=studies.find(s=>s.id===document.body.dataset.example);
if(study){
  open.disabled=examples.disabled=true;
  create(document.getElementById('browser')!,{...exampleConfig(study),commands:{open:choose}}).then(b=>{
    ready(b);guide(b,study);
  }).catch(()=>{
    status.textContent='Could not open the example. Choose another example or open a local file.';
    choose('Examples');
  }).finally(()=>{open.disabled=examples.disabled=false;});
}else choose();
