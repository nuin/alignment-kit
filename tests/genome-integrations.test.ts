// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob} from 'node:buffer';
import {mountGenome} from '../src/genome-integration';
import {MsaGenomeElement} from '../src/genome-element';
vi.stubGlobal('Blob',NodeBlob);
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)).buffer as ArrayBuffer;
const mk=()=>({coverage:[{name:'s1',regions:raw('s1.regions.bed.gz'),thresholds:raw('s1.thresholds.bed.gz')},{name:'s2',regions:raw('s2.regions.bed.gz')}],targets:new TextDecoder().decode(new Uint8Array(readFileSync(dir+'targets.bed')))});
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({},{get:(_,k)=>k==='canvas'?undefined:()=>k==='measureText'?{width:5}:undefined,set:()=>true}) as any);
afterEach(()=>{document.body.innerHTML='';});
const host=()=>{const el=document.createElement('div');document.body.appendChild(el);return el;};
it('mounts, loads sources once and calls the callbacks',async()=>{
  const onReady=vi.fn(),onLoad=vi.fn(),sources=mk(),m=mountGenome(host(),{sources,options:{worker:false},onReady,onLoad});
  expect(onReady).toHaveBeenCalledWith(m.viewer);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(1));
  expect(onLoad.mock.calls[0][0].samples).toEqual(['s1','s2']);
  const load=vi.spyOn(m.viewer,'load'),setOptions=vi.spyOn(m.viewer,'setOptions');
  m.update({sources,options:{worker:false},onLoad});expect(load).not.toHaveBeenCalled();expect(setOptions).not.toHaveBeenCalled();
  m.update({sources,options:{worker:false,thresholds:[5]},onLoad});expect(setOptions).toHaveBeenCalledTimes(1);expect(m.viewer.getState().thresholds).toEqual([5]);expect(load).not.toHaveBeenCalled();
  m.update({sources:mk(),options:{worker:false,thresholds:[5]},onLoad});expect(load).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(2));
  m.destroy();
});
it('sends load failures to onError without an unhandled rejection',async()=>{
  const onError=vi.fn(),m=mountGenome(host(),{sources:{coverage:[{name:'x',regions:42 as any}]},options:{worker:false},onError});
  await vi.waitFor(()=>expect(onError).toHaveBeenCalled());expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);m.destroy();
});
it('the element mounts on connect, forwards events and tears down',async()=>{
  expect(customElements.get('msa-genome')).toBe(MsaGenomeElement);
  const el=document.createElement('msa-genome') as MsaGenomeElement,loaded=vi.fn(),ready=vi.fn();
  el.addEventListener('genome-load',loaded);el.addEventListener('genome-ready',ready);
  (el as any).options={worker:false};el.sources=mk();
  document.body.appendChild(el);expect(el.viewer).toBeDefined();expect(ready).toHaveBeenCalledTimes(1);expect(el.querySelector('.ak-genome')).not.toBeNull();
  await vi.waitFor(()=>expect(loaded).toHaveBeenCalledTimes(1));expect((loaded.mock.calls[0][0] as CustomEvent).detail.samples).toEqual(['s1','s2']);
  el.remove();expect(el.viewer).toBeUndefined();expect(el.querySelector('.ak-genome')).toBeNull();
});
it('moves a property assigned before the element was upgraded through its setter',()=>{
  const el=document.createElement('msa-genome');const sources=mk();document.body.appendChild(el);
  el.remove();Object.defineProperty(el,'sources',{value:sources,configurable:true,writable:true,enumerable:true});
  (el as any).options={worker:false};document.body.appendChild(el);expect(Object.hasOwn(el,'sources')).toBe(false);expect((el as MsaGenomeElement).sources).toBe(sources);
});
