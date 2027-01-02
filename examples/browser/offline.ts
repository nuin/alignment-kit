import {setup} from './setup';
declare const MsaBrowser:typeof import('@nuin/genome-browser');

const demo:Window['browserDemo']=window.browserDemo={};
const open=document.querySelector<HTMLButtonElement>('#open-data')!;
const status=document.querySelector<HTMLOutputElement>('#status')!;
function choose(){
  // WebKit cannot read user-selected files from a blob worker on file: pages.
  setup((el,config)=>MsaBrowser.createBrowser(el,{...config,worker:location.protocol!=='file:'}),b=>{
    demo.browser=b;
    document.getElementById('welcome')!.hidden=true;
    status.textContent='';
    b.on('error',e=>{status.textContent=e.message;});
  });
}
open.onclick=choose;
choose();
