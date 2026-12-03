import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, toRaw, watch, type PropType } from 'vue';
import { mountSynteny, type SyntenyProps } from './synteny-integration';
import type { SyntenyViewer as Viewer, SyntenyViewerOptions, SyntenyLoad, SyntenyRecord, SyntenyEvents } from './synteny/viewer';
/**
 * Vue 3 host. `sources` and `options` are read raw (toRaw), so replace them to update; `class`, `style` and `id` fall through to the div. The template ref exposes `viewer`.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export const SyntenyViewer=defineComponent({
  name:'SyntenyViewer',
  props:{sources:Object as PropType<SyntenyLoad>,options:Object as PropType<SyntenyViewerOptions>},
  emits:{
    ready:(_viewer:Viewer)=>true,load:(_result:SyntenyEvents['load'])=>true,select:(_record:SyntenyRecord|null)=>true,regionChange:(_region:SyntenyEvents['regionchange'])=>true,warning:(_warnings:string[])=>true,error:(_error:Error)=>true
  },
  setup(props,{emit,expose}) {
    const host=shallowRef<HTMLElement|null>(null),viewer=shallowRef<Viewer|null>(null);
    let controller:ReturnType<typeof mountSynteny>|undefined;
    const callbacks:SyntenyProps={
      onReady:v=>{viewer.value=v;emit('ready',v);},onLoad:v=>emit('load',v),onSelect:v=>emit('select',v),onRegionChange:v=>emit('regionChange',v),onWarning:v=>emit('warning',v),onError:v=>emit('error',v)
    };
    const current=():SyntenyProps=>({sources:toRaw(props.sources),options:toRaw(props.options),...callbacks});
    onMounted(()=>{controller=mountSynteny(host.value!,current());});
    watch(()=>[props.sources,props.options],()=>controller?.update(current()),{flush:'post'});
    onBeforeUnmount(()=>{controller?.destroy();controller=undefined;viewer.value=null;});
    expose({viewer});
    return ()=>h('div',{ref:host});
  }
});
export type { SyntenyProps } from './synteny-integration';
