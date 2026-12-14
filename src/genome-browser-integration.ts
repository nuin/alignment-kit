import { createBrowser, type GenomeBrowser, type BrowserEvents } from './browser/browser';
import type { BrowserConfig, BrowserState, Locus } from './browser/types';
import { BrowserTrackError } from './formats/errors';
export interface BrowserProps {
  config?:BrowserConfig;
  locus?:string;
  onReady?:(browser:GenomeBrowser)=>void;
  onLocus?:(locus:Locus)=>void;
  onLoci?:(loci:Locus[])=>void;
  onSelect?:(select:BrowserEvents['select'])=>void;
  onError?:(error:BrowserTrackError)=>void;
  onState?:(state:BrowserState)=>void;
}
/**
 * The lifecycle controller shared by the browser wrappers. A new `config` object recreates the browser, a new `locus` calls `setLocus`, `onReady` runs once `createBrowser` has resolved, and a browser that resolves after `destroy` is destroyed at once.
 */
export function mountBrowser(el:HTMLElement,initial:BrowserProps={}) {
  let props=initial,config=initial.config,locus=initial.locus,browser:GenomeBrowser|undefined,gen=0,dead=false,offs:(()=>void)[]=[];
  const stop=()=>{for(const f of offs)f();offs=[];browser?.destroy();browser=undefined;};
  // Each refusal of `setLocus` names its own fix.
  const FIX:[RegExp,string][]=[[/^At most/,'Give 8 loci or fewer, separated by spaces, for example chr1:1-100 chr2:5-50.'],[/^Locus text has/,'Give a text of 2,400 characters or fewer.'],[/regions need/,'Give fewer loci, or widen the element.']];
  const go=(b:GenomeBrowser,l:string)=>{try{b.setLocus(l);}catch(e){const m=String((e as Error)?.message??e);props.onError?.(new BrowserTrackError('contig',m,FIX.find(f=>f[0].test(m))?.[1]??'Give a contig name from the assembly, for example chr1:1-100.'));}};
  const make=()=>{
    const n=++gen,used=locus;stop();
    if(!config)return;
    createBrowser(el,{...config,...(used?{locus:used}:{})}).then(b=>{
      if(n!==gen||dead){b.destroy();return;}
      browser=b;
      offs=[b.on('locus',v=>props.onLocus?.(v)),b.on('loci',v=>props.onLoci?.(v)),b.on('select',v=>props.onSelect?.(v)),b.on('error',v=>props.onError?.(v)),b.on('state',v=>props.onState?.(v))];
      if(locus&&locus!==used)go(b,locus);
      props.onReady?.(b);
    },e=>{if(n===gen&&!dead)props.onError?.(e instanceof BrowserTrackError?e:new BrowserTrackError('format',String((e as Error)?.message??e),'Check the browser configuration.'));});
  };
  make();
  return {
    update(next:BrowserProps) {
      props=next;
      if(next.config!==config){config=next.config;locus=next.locus;make();return;}
      if(next.locus!==locus){locus=next.locus;if(locus&&browser)go(browser,locus);}
    },
    destroy(){dead=true;gen++;stop();}
  };
}
