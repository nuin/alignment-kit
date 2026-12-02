// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {mountSynteny} from '../src/synteny-integration';
import {MsaSyntenyElement} from '../src/synteny-element';
const row=(q:string,qs:number,qe:number,t:string,ts:number,te:number)=>[q,200000,qs,qe,'+',t,200000,ts,te,70,80,60,'tp:A:P',`cg:Z:${te-ts}M`].join('\t');
const paf=[row('q1',0,8000,'chr1',0,8000),row('q1',10000,18000,'chr1',10000,18000)].join('\n')+'\n';
const mk=()=>({alignments:{text:paf},targetName:'T',queryName:'Q'});
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:5}):()=>undefined,set:()=>true}) as any);
afterEach(()=>{document.body.innerHTML='';});
const host=()=>{const el=document.createElement('div');document.body.appendChild(el);return el;};
it('mounts, loads sources once and calls the callbacks',async()=>{
  const onReady=vi.fn(),onLoad=vi.fn(),onRegionChange=vi.fn(),sources=mk(),m=mountSynteny(host(),{sources,options:{worker:false},onReady,onLoad,onRegionChange});
  expect(onReady).toHaveBeenCalledWith(m.viewer);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(1));
  expect(onLoad.mock.calls[0][0]).toMatchObject({format:'paf',records:2});
  const load=vi.spyOn(m.viewer,'load'),setOptions=vi.spyOn(m.viewer,'setOptions');
  m.update({sources,options:{worker:false},onLoad});expect(load).not.toHaveBeenCalled();expect(setOptions).not.toHaveBeenCalled();
  m.update({sources,options:{worker:false,layout:'own'},onLoad});expect(setOptions).toHaveBeenCalledTimes(1);expect(load).not.toHaveBeenCalled();
  m.update({sources:mk(),options:{worker:false,layout:'own'},onLoad,onRegionChange});expect(load).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onLoad).toHaveBeenCalledTimes(2));
  await m.viewer.setState({start:1000,end:9000});expect(onRegionChange).toHaveBeenCalled();
  m.update({options:{worker:false,layout:'own'}});m.update({});
  m.destroy();
});
it('forwards select and warning and sends load failures to onError without an unhandled rejection',async()=>{
  const onError=vi.fn(),onSelect=vi.fn(),onWarning=vi.fn(),m=mountSynteny(host(),{sources:{alignments:{text:'bad\n'}},options:{worker:false},onError,onSelect,onWarning});
  await vi.waitFor(()=>expect(onError.mock.calls.length+onWarning.mock.calls.length).toBeGreaterThan(0));
  (m.viewer as any).emit('select',null);expect(onSelect).toHaveBeenCalledWith(null);m.destroy();
});
it('the element mounts on connect, forwards events and tears down',async()=>{
  expect(customElements.get('msa-synteny')).toBe(MsaSyntenyElement);
  const el=document.createElement('msa-synteny') as MsaSyntenyElement,loaded=vi.fn(),ready=vi.fn(),region=vi.fn();
  el.addEventListener('synteny-load',loaded);el.addEventListener('synteny-ready',ready);el.addEventListener('synteny-region',region);
  el.options={worker:false};el.sources=mk();
  document.body.appendChild(el);expect(el.viewer).toBeDefined();expect(ready).toHaveBeenCalledTimes(1);expect(el.querySelector('.ak-synteny')).not.toBeNull();
  await vi.waitFor(()=>expect(loaded).toHaveBeenCalledTimes(1));expect((loaded.mock.calls[0][0] as CustomEvent).detail.records).toBe(2);
  const sel=vi.fn(),warn=vi.fn(),err=vi.fn();el.addEventListener('synteny-select',sel);el.addEventListener('synteny-warning',warn);el.addEventListener('synteny-error',err);
  (el.viewer as any).emit('select',null);(el.viewer as any).emit('warning',['w']);(el.viewer as any).emit('error',new Error('e'));
  expect(sel).toHaveBeenCalledTimes(1);expect((warn.mock.calls[0][0] as CustomEvent).detail).toEqual(['w']);expect(err).toHaveBeenCalledTimes(1);
  el.options={worker:false,layout:'own'};expect(el.options.layout).toBe('own');expect(el.sources).toBeDefined();
  el.connectedCallback();
  el.remove();expect(el.viewer).toBeUndefined();expect(el.querySelector('.ak-synteny')).toBeNull();
});
it('moves a property assigned before the element was upgraded through its setter',()=>{
  const el=document.createElement('msa-synteny');const sources=mk();document.body.appendChild(el);
  el.remove();Object.defineProperty(el,'sources',{value:sources,configurable:true,writable:true,enumerable:true});
  el.options={worker:false};document.body.appendChild(el);expect(Object.hasOwn(el,'sources')).toBe(false);expect((el as MsaSyntenyElement).sources).toBe(sources);
});
