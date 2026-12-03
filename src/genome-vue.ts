import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch, type PropType } from 'vue';
import { mountGenome, type GenomeProps } from './genome-integration';
import type { GenomeViewer as Viewer, GenomeViewerOptions, GenomeCell } from './genome/viewer';
import type { GenomeSources } from './genome/load';
import type { Cohort } from './genome/types';
/**
 * Vue 3 host. `sources` and `options` are read raw (toRaw), so replace them to update; `class`, `style` and `id` fall through to the div. The template ref exposes `viewer`.
 * @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0.
 */
export const GenomeViewer=defineComponent({
  name:'GenomeViewer',
  props:{sources:Object as PropType<GenomeSources>,options:Object as PropType<GenomeViewerOptions>},
  emits:{
    ready:(_viewer:Viewer)=>true,load:(_cohort:Cohort)=>true,cellClick:(_cell:GenomeCell)=>true,selectionChange:(_samples:string[])=>true,warning:(_warnings:string[])=>true,error:(_error:Error)=>true
  },
  setup(props,{emit,expose}) {
    const host=shallowRef<HTMLElement|null>(null),viewer=shallowRef<Viewer|null>(null);
    let controller:ReturnType<typeof mountGenome>|undefined;
    const callbacks:GenomeProps={
      onReady:v=>{viewer.value=v;emit('ready',v);},onLoad:v=>emit('load',v),onCellClick:v=>emit('cellClick',v),onSelectionChange:v=>emit('selectionChange',v),onWarning:v=>emit('warning',v),onError:v=>emit('error',v)
    };
    const current=():GenomeProps=>({sources:toRaw(props.sources),options:toRaw(props.options),...callbacks});
    onMounted(()=>{controller=mountGenome(host.value!,current());});
    watch(()=>[props.sources,props.options],()=>controller?.update(current()),{flush:'post'});
    onBeforeUnmount(()=>{controller?.destroy();controller=undefined;viewer.value=null;});
    expose({viewer});
    return ()=>h('div',{ref:host});
  }
});
export type { GenomeProps } from './genome-integration';
