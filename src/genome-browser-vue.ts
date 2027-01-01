import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch, type PropType } from 'vue';
import { mountBrowser, type BrowserProps } from './genome-browser-integration';
import type { GenomeBrowser as Browser, BrowserEvents } from './browser/browser';
import type { BrowserConfig, BrowserState, Locus } from './browser/types';
import type { BrowserTrackError } from './formats/errors';
/** Vue 3 host. `config` is read raw (toRaw), so replace it to recreate the browser; `class`, `style` and `id` fall through to the div. The template ref exposes `browser`. */
export const GenomeBrowser=defineComponent({
  name:'GenomeBrowser',
  props:{config:Object as PropType<BrowserConfig>,locus:String},
  emits:{
    ready:(_browser:Browser)=>true,locus:(_locus:Locus)=>true,loci:(_loci:Locus[])=>true,select:(_select:BrowserEvents['select'])=>true,error:(_error:BrowserTrackError)=>true,state:(_state:BrowserState)=>true
  },
  setup(props,{emit,expose}) {
    const host=shallowRef<HTMLElement|null>(null),browser=shallowRef<Browser|null>(null);
    let controller:ReturnType<typeof mountBrowser>|undefined;
    const callbacks:BrowserProps={
      onReady:v=>{browser.value=v;emit('ready',v);},onLocus:v=>emit('locus',v),onLoci:v=>emit('loci',v),onSelect:v=>emit('select',v),onError:v=>emit('error',v),onState:v=>emit('state',v)
    };
    const current=():BrowserProps=>({config:toRaw(props.config),locus:props.locus,...callbacks});
    onMounted(()=>{controller=mountBrowser(host.value!,current());});
    watch(()=>[props.config,props.locus],([config],[prev])=>{
      if(config!==prev)browser.value=null;
      controller?.update(current());
    },{flush:'post'});
    onBeforeUnmount(()=>{controller?.destroy();controller=undefined;browser.value=null;});
    expose({browser});
    return ()=>h('div',{ref:host});
  }
});
export type { BrowserProps } from './genome-browser-integration';
