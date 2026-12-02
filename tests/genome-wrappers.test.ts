// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob} from 'node:buffer';
import {createElement,act} from 'react';
import {createRoot} from 'react-dom/client';
import {createApp,h,ref,nextTick} from 'vue';
import {GenomeViewer as ReactViewer} from '../src/genome-react';
import {genomeViewer} from '../src/genome-svelte';
import {GenomeViewer as VueViewer} from '../src/genome-vue';
vi.stubGlobal('Blob',NodeBlob);(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)).buffer as ArrayBuffer;
const mk=()=>({coverage:[{name:'s1',regions:raw('s1.regions.bed.gz')},{name:'s2',regions:raw('s2.regions.bed.gz')}]});
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({},{get:(_,k)=>k==='canvas'?undefined:()=>k==='measureText'?{width:5}:undefined,set:()=>true}) as any);
afterEach(()=>{document.body.innerHTML='';});
const host=()=>{const el=document.createElement('div');document.body.appendChild(el);return el;};
const o={worker:false as const};
it('React wrapper mounts, skips reload for the same sources and destroys on unmount',async()=>{
  const el=host(),root=createRoot(el),sources=mk(),onLoad=vi.fn();let viewer:any;
  const render=(s:any)=>act(async()=>{root.render(createElement(ReactViewer,{sources:s,options:o,onLoad,onReady:v=>{viewer=v;}}));});
  await render(sources);expect(el.querySelector('.ak-genome')).not.toBeNull();await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(1));
  const load=vi.spyOn(viewer,'load');await render(sources);expect(load).not.toHaveBeenCalled();
  await render(mk());expect(load).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(2));
  const destroy=vi.spyOn(viewer,'destroy');await act(async()=>root.unmount());expect(destroy).toHaveBeenCalledTimes(1);expect(el.querySelector('.ak-genome')).toBeNull();
});
it('Svelte action mounts, skips reload for the same sources and destroys',async()=>{
  const el=host(),sources=mk(),onLoad=vi.fn();let viewer:any;
  const props=(s:any)=>({sources:s,options:o,onLoad,onReady:(v:any)=>{viewer=v;}}),a=genomeViewer(el,props(sources)) as any;
  expect(el.querySelector('.ak-genome')).not.toBeNull();await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(1));
  const load=vi.spyOn(viewer,'load');a.update(props(sources));expect(load).not.toHaveBeenCalled();
  a.update(props(mk()));expect(load).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(2));
  a.destroy();expect(el.querySelector('.ak-genome')).toBeNull();
});
it('Vue component mounts, skips reload for the same sources and destroys on unmount',async()=>{
  const el=host(),sources=ref(mk()),onLoad=vi.fn();let viewer:any;
  const app=createApp({render:()=>h(VueViewer,{sources:sources.value,options:o,onLoad,onReady:(v:any)=>{viewer=v;}})});app.mount(el);
  expect(el.querySelector('.ak-genome')).not.toBeNull();await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(1));
  const load=vi.spyOn(viewer,'load');sources.value=sources.value;await nextTick();expect(load).not.toHaveBeenCalled();
  sources.value=mk();await nextTick();expect(load).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(2));
  app.unmount();expect(el.querySelector('.ak-genome')).toBeNull();
});
