// @vitest-environment jsdom
import {it,expect,vi,afterEach,beforeEach} from 'vitest';
import {Blob as NodeBlob} from 'node:buffer';
import {mountBrowser} from '../src/genome-browser-integration';
import {MsaBrowserElement} from '../src/genome-browser-element';
import {GenomeBrowser as GenomeBrowserVue} from '../src/genome-browser-vue';
import {genomeBrowser} from '../src/genome-browser-svelte';
import {GenomeBrowser as GenomeBrowserReact} from '../src/genome-browser-react';
import {createElement,act,StrictMode,useState,startTransition} from 'react';
import {createRoot} from 'react-dom/client';
import {createApp,nextTick,reactive as Vue_reactive,h as Vue_h} from 'vue';
import {BrowserTrackError} from '../src/formats/errors';
import {PANES_MAX} from '../src/browser/pane';
import {MAXTEXT} from '../src/browser/locus';
import * as real from '../src/browser/browser';
import {createBrowser as _unused} from '../src/browser/browser';
void _unused;
vi.stubGlobal('Blob',NodeBlob);
(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
beforeEach(()=>{vi.stubGlobal('fetch',async()=>new Response('chr1\t1000\n',{status:200}));vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>800);});
afterEach(()=>{document.body.replaceChildren();vi.restoreAllMocks();vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);});
const host=()=>{const el=document.createElement('div');document.body.append(el);return el;};
const cfg=(extra:object={})=>({worker:false,assembly:{chromSizes:'https://h.test/sizes.txt'},...extra});
const fake=()=>{const subs:Record<string,((v:unknown)=>void)[]>={},b={destroy:vi.fn(),setLocus:vi.fn(),on:vi.fn((t:string,f:(v:unknown)=>void)=>{(subs[t]??=[]).push(f);return()=>{subs[t]=subs[t].filter(x=>x!==f);};})};return {b,subs};};
const spy=()=>vi.spyOn(real,'createBrowser');
it('mountBrowser calls onReady after the promise resolves',async()=>{
  const f=fake(),create=spy().mockResolvedValue(f.b as never),onReady=vi.fn(),m=mountBrowser(host(),{config:cfg(),onReady});
  expect(onReady).not.toHaveBeenCalled();await vi.waitFor(()=>expect(onReady).toHaveBeenCalledWith(f.b));expect(create).toHaveBeenCalledTimes(1);m.destroy();expect(f.b.destroy).toHaveBeenCalledTimes(1);
});
it('mountBrowser forwards the events to the latest callbacks and removes them on destroy',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const onLocus=vi.fn(),onLocus2=vi.fn(),onSelect=vi.fn(),onError=vi.fn(),onState=vi.fn(),config=cfg();
  const m=mountBrowser(host(),{config,onLocus,onSelect,onError,onState});await vi.waitFor(()=>expect(f.subs.locus).toHaveLength(1));
  m.update({config,onLocus:onLocus2,onSelect,onError,onState});
  f.subs.locus[0]({contig:'c',start:1,end:2});f.subs.select[0]({trackId:'t',item:{}});f.subs.error[0](new Error('x'));f.subs.state[0]({v:1});
  expect(onLocus).not.toHaveBeenCalled();expect(onLocus2).toHaveBeenCalledWith({contig:'c',start:1,end:2});expect(onSelect).toHaveBeenCalled();expect(onError).toHaveBeenCalled();expect(onState).toHaveBeenCalledWith({v:1});
  m.destroy();expect(f.subs.locus).toHaveLength(0);
});
it('mountBrowser recreates on a new config object and keeps the browser for an equal one',async()=>{
  const a=fake(),b=fake(),create=spy().mockResolvedValueOnce(a.b as never).mockResolvedValueOnce(b.b as never),config=cfg(),onReady=vi.fn(),m=mountBrowser(host(),{config,onReady});
  await vi.waitFor(()=>expect(onReady).toHaveBeenCalledTimes(1));
  m.update({config,onReady});expect(create).toHaveBeenCalledTimes(1);expect(a.b.destroy).not.toHaveBeenCalled();
  m.update({config:cfg(),onReady});expect(a.b.destroy).toHaveBeenCalledTimes(1);await vi.waitFor(()=>expect(onReady).toHaveBeenCalledTimes(2));expect(onReady).toHaveBeenLastCalledWith(b.b);expect(create).toHaveBeenCalledTimes(2);m.destroy();
});
it('mountBrowser passes the locus prop into the config and calls setLocus on a new locus',async()=>{
  const f=fake(),create=spy().mockResolvedValue(f.b as never),config=cfg(),onReady=vi.fn(),m=mountBrowser(host(),{config,locus:'chr1:1-100',onReady});
  expect(create.mock.calls[0][1]).toMatchObject({worker:false,locus:'chr1:1-100'});await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());expect(f.b.setLocus).not.toHaveBeenCalled();
  m.update({config,locus:'chr1:5-50',onReady});expect(f.b.setLocus).toHaveBeenCalledWith('chr1:5-50');
  m.update({config,onReady});expect(f.b.setLocus).toHaveBeenCalledTimes(1);m.destroy();
});
it('mountBrowser applies a locus that changed while the browser was loading',async()=>{
  const f=fake();let done!:(b:never)=>void;spy().mockReturnValue(new Promise(r=>{done=r;}) as never);const config=cfg(),m=mountBrowser(host(),{config,locus:'a:1-9'});
  m.update({config,locus:'a:2-8'});expect(f.b.setLocus).not.toHaveBeenCalled();done(f.b as never);await vi.waitFor(()=>expect(f.b.setLocus).toHaveBeenCalledWith('a:2-8'));m.destroy();
});
it('mountBrowser gives each refusal of a locus its own fix line',async()=>{
  const fixes=new Set<string>(),num=(n:number)=>n.toLocaleString('en-US');
  for(const m of ['No contig or feature named zz',`At most ${PANES_MAX} regions; remove 1.`,`Locus text has ${num(MAXTEXT+1)} characters; the field takes at most ${num(MAXTEXT)}.`,'3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.']){
    const f=fake();f.b.setLocus.mockImplementation(()=>{throw new Error(m);});spy().mockResolvedValue(f.b as never);
    const onError=vi.fn(),onReady=vi.fn(),config=cfg(),h=mountBrowser(host(),{config,onReady,onError});await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());
    h.update({config,locus:'x',onReady,onError});expect(onError.mock.calls[0][0].message).toBe(m);fixes.add(onError.mock.calls[0][0].fix);h.destroy();
  }
  expect(fixes.size).toBe(4);
  // The fix lines name the same limits as the refusals.
  const all=[...fixes].join('\n');expect(all).toContain(`Give ${PANES_MAX} loci or fewer`);expect(all).toContain(`Give a text of ${num(MAXTEXT)} characters or fewer.`);
});
it('mountBrowser sends a locus the browser refuses to onError',async()=>{
  const f=fake();f.b.setLocus.mockImplementation(()=>{throw new Error('No contig or feature named zz');});spy().mockResolvedValue(f.b as never);
  const onError=vi.fn(),onReady=vi.fn(),config=cfg(),m=mountBrowser(host(),{config,onReady,onError});await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());
  m.update({config,locus:'zz',onReady,onError});expect(onError).toHaveBeenCalledTimes(1);expect(onError.mock.calls[0][0]).toMatchObject({code:'contig',message:'No contig or feature named zz'});m.destroy();
  const g=fake();g.b.setLocus.mockImplementation(()=>{throw 'plain';});let done!:(b:never)=>void;spy().mockReturnValue(new Promise(r=>{done=r;}) as never);
  const late=vi.fn(),n=mountBrowser(host(),{config,onError:late});n.update({config,locus:'q',onError:late});done(g.b as never);await vi.waitFor(()=>expect(late).toHaveBeenCalled());expect(late.mock.calls[0][0].message).toBe('plain');n.destroy();
});
it('mountBrowser without a config calls neither createBrowser nor onError, then creates once a config arrives',async()=>{
  const f=fake(),create=spy().mockResolvedValue(f.b as never),onError=vi.fn(),onReady=vi.fn(),m=mountBrowser(host(),{onError,onReady});
  await new Promise(r=>setTimeout(r,5));expect(create).not.toHaveBeenCalled();expect(onError).not.toHaveBeenCalled();
  m.update({config:cfg(),onError,onReady});await vi.waitFor(()=>expect(onReady).toHaveBeenCalledTimes(1));expect(create).toHaveBeenCalledTimes(1);
  m.update({onError,onReady});expect(f.b.destroy).toHaveBeenCalledTimes(1);expect(create).toHaveBeenCalledTimes(1);m.destroy();
});
it('mountBrowser destroys a browser that resolves after destroy',async()=>{
  const f=fake();let done!:(b:never)=>void;spy().mockReturnValue(new Promise(r=>{done=r;}) as never);const onReady=vi.fn(),m=mountBrowser(host(),{config:cfg(),onReady});
  m.destroy();done(f.b as never);await vi.waitFor(()=>expect(f.b.destroy).toHaveBeenCalledTimes(1));expect(onReady).not.toHaveBeenCalled();expect(f.b.on).not.toHaveBeenCalled();
});
it('mountBrowser destroys a browser that a newer config replaced before it resolved',async()=>{
  const a=fake(),b=fake();let first!:(b:never)=>void;const create=spy().mockReturnValueOnce(new Promise(r=>{first=r;}) as never).mockResolvedValueOnce(b.b as never),onReady=vi.fn(),m=mountBrowser(host(),{config:cfg(),onReady});
  m.update({config:cfg(),onReady});await vi.waitFor(()=>expect(onReady).toHaveBeenCalledTimes(1));first(a.b as never);await vi.waitFor(()=>expect(a.b.destroy).toHaveBeenCalledTimes(1));
  expect(onReady).toHaveBeenCalledTimes(1);expect(create).toHaveBeenCalledTimes(2);m.destroy();
});
it('mountBrowser reports a failed createBrowser as a BrowserTrackError and ignores a stale failure',async()=>{
  const onError=vi.fn(),cause=new BrowserTrackError('http','gone','fix');
  spy().mockRejectedValueOnce(cause).mockRejectedValueOnce(new Error('plain'));
  const m=mountBrowser(host(),{config:cfg(),onError});await vi.waitFor(()=>expect(onError).toHaveBeenCalledWith(cause));
  m.update({config:cfg(),onError});await vi.waitFor(()=>expect(onError).toHaveBeenCalledTimes(2));const e=onError.mock.calls[1][0];expect(e).toBeInstanceOf(BrowserTrackError);expect(e.message).toBe('plain');m.destroy();
  let late!:(e:unknown)=>void;spy().mockReturnValueOnce(new Promise((_,r)=>{late=r;}) as never);const quiet=vi.fn(),n=mountBrowser(host(),{config:cfg(),onError:quiet});n.destroy();late(new Error('after'));await new Promise(r=>setTimeout(r,5));expect(quiet).not.toHaveBeenCalled();
});
it('mountBrowser mounts a real browser in jsdom',async()=>{
  const onReady=vi.fn(),el=host(),m=mountBrowser(el,{config:cfg(),onReady});await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());
  expect(el.querySelector('.ak-browser')).not.toBeNull();m.destroy();expect(el.querySelector('.ak-browser')).toBeNull();
});
it('the element mounts on connect, forwards events and tears down',async()=>{
  expect(customElements.get('msa-browser')).toBe(MsaBrowserElement);
  const el=document.createElement('msa-browser') as MsaBrowserElement,ready=vi.fn(),locus=vi.fn();
  el.addEventListener('browser-ready',ready);el.addEventListener('browser-locus',locus);el.config=cfg();
  document.body.appendChild(el);expect(el.style.display).toBe('block');await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(1));
  expect(el.browser).toBe((ready.mock.calls[0][0] as CustomEvent).detail);expect(el.querySelector('.ak-browser')).not.toBeNull();expect(el.config).toEqual(cfg());
  el.locus='chr1:1-10';expect(el.locus).toBe('chr1:1-10');el.config=cfg();expect(el.browser).toBeUndefined();await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(2));
  el.remove();expect(el.browser).toBeUndefined();expect(el.querySelector('.ak-browser')).toBeNull();locus.mockClear();
});
it('moves properties assigned before the element was upgraded through their setters',()=>{
  const el=document.createElement('msa-browser'),config=cfg();Object.defineProperty(el,'config',{value:config,configurable:true,writable:true,enumerable:true});
  document.body.appendChild(el);expect(Object.hasOwn(el,'config')).toBe(false);expect((el as MsaBrowserElement).config).toBe(config);
  (el as MsaBrowserElement).config=undefined;expect((el as MsaBrowserElement).config).toBeUndefined();el.remove();
});
it('the element ignores a second connect and survives a disconnect before ready',async()=>{
  const el=document.createElement('msa-browser') as MsaBrowserElement;el.config=cfg();document.body.appendChild(el);document.body.appendChild(el);el.remove();await new Promise(r=>setTimeout(r,20));expect(el.querySelector('.ak-browser')).toBeNull();
});
it('an <msa-browser> keeps el.browser when the same config object is assigned again',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const el=document.createElement('msa-browser') as MsaBrowserElement,config=cfg(),ready=vi.fn(),err=vi.fn();
  el.addEventListener('browser-ready',ready);el.addEventListener('browser-error',err);document.body.appendChild(el);
  await new Promise(r=>setTimeout(r,5));expect(el.browser).toBeUndefined();expect(err).not.toHaveBeenCalled();
  el.config=config;await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(1));expect(el.browser).toBe(f.b);
  el.config=config;expect(el.browser).toBe(f.b);expect(ready).toHaveBeenCalledTimes(1);
  el.config=cfg();expect(el.browser).toBeUndefined();el.remove();
});
it('the Svelte action mounts, updates and destroys',async()=>{
  const el=host(),onReady=vi.fn(),config=cfg(),a=genomeBrowser(el,{config,onReady})!;
  await vi.waitFor(()=>expect(onReady).toHaveBeenCalledTimes(1));expect(el.querySelector('.ak-browser')).not.toBeNull();
  (a as {update:(p:unknown)=>void}).update({config,locus:undefined,onReady});(a as {update:(p:unknown)=>void}).update(undefined);(a as {destroy:()=>void}).destroy();expect(el.querySelector('.ak-browser')).toBeNull();
});
it('the Vue component mounts, emits ready and unmounts',async()=>{
  const el=host(),ready=vi.fn(),app=createApp(GenomeBrowserVue,{config:cfg(),onReady:ready});app.mount(el);
  await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(1));expect(el.querySelector('.ak-browser')).not.toBeNull();await nextTick();app.unmount();expect(el.querySelector('.ak-browser')).toBeNull();
});
it('the Vue component recreates on a new config prop',async()=>{
  const el=host(),ready=vi.fn(),props=Vue_reactive({config:cfg(),locus:undefined as string|undefined}),app=createApp({render:()=>Vue_h(GenomeBrowserVue,{config:props.config,locus:props.locus,onReady:ready})});app.mount(el);
  await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(1));props.config=cfg();await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(2));props.locus='chr1:1-5';await nextTick();app.unmount();
});
it('the React component mounts and unmounts, also under StrictMode',async()=>{
  const el=host(),root=createRoot(el),onReady=vi.fn(),config=cfg();
  await act(async()=>{root.render(createElement(StrictMode,null,createElement(GenomeBrowserReact,{config,onReady,className:'c',id:'b'})));});
  await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());expect(el.querySelector('#b.c .ak-browser')).not.toBeNull();expect(el.querySelectorAll('.ak-browser')).toHaveLength(1);
  await act(async()=>{root.render(createElement(StrictMode,null,createElement(GenomeBrowserReact,{config:cfg(),onReady,className:'c',id:'b'})));});
  await act(async()=>{root.unmount();});expect(el.querySelector('.ak-browser')).toBeNull();
});
it('mountBrowser forwards loci to the latest onLoci and removes it on destroy',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const a=vi.fn(),b=vi.fn(),config=cfg(),m=mountBrowser(host(),{config,onLoci:a});await vi.waitFor(()=>expect(f.subs.loci).toHaveLength(1));
  m.update({config,onLoci:b});const l=[{contig:'c',start:1,end:2},{contig:'d',start:3,end:4}];f.subs.loci[0](l);
  expect(a).not.toHaveBeenCalled();expect(b).toHaveBeenCalledWith(l);m.destroy();expect(f.subs.loci).toHaveLength(0);
});
it('the element dispatches browser-loci with the Locus list',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const el=document.createElement('msa-browser') as MsaBrowserElement,seen=vi.fn();
  el.addEventListener('browser-loci',e=>seen((e as CustomEvent).detail));el.config=cfg();document.body.appendChild(el);await vi.waitFor(()=>expect(f.subs.loci).toHaveLength(1));
  const l=[{contig:'c',start:1,end:2},{contig:'d',start:3,end:4}];f.subs.loci[0](l);expect(seen).toHaveBeenCalledWith(l);el.remove();
});
it('the Vue component emits loci',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const el=host(),loci=vi.fn(),app=createApp(GenomeBrowserVue,{config:cfg(),onLoci:loci});app.mount(el);
  await vi.waitFor(()=>expect(f.subs.loci).toHaveLength(1));const l=[{contig:'c',start:1,end:2}];f.subs.loci[0](l);expect(loci).toHaveBeenCalledWith(l);app.unmount();
});
it('the React component passes onLoci and the Svelte action passes it too',async()=>{
  const f=fake();spy().mockResolvedValue(f.b as never);const l=[{contig:'c',start:1,end:2}],onLoci=vi.fn(),root=createRoot(host());
  await act(async()=>{root.render(createElement(GenomeBrowserReact,{config:cfg(),onLoci}));});await vi.waitFor(()=>expect(f.subs.loci).toHaveLength(1));f.subs.loci[0](l);expect(onLoci).toHaveBeenCalledWith(l);await act(async()=>{root.unmount();});
  const g=fake();spy().mockResolvedValue(g.b as never);const s=vi.fn(),a=genomeBrowser(host(),{config:cfg(),onLoci:s})!;await vi.waitFor(()=>expect(g.subs.loci).toHaveLength(1));g.subs.loci[0](l);expect(s).toHaveBeenCalledWith(l);(a as {destroy:()=>void}).destroy();
});
it('a host that echoes onLocus into the locus prop keeps its 3 regions',async()=>{
  const three='chr1:1-95 chr1:200-295 chr1:400-495',el=host(),onLocus=vi.fn(),onLoci=vi.fn(),onError=vi.fn(),onReady=vi.fn();let b!:real.GenomeBrowser,m!:ReturnType<typeof mountBrowser>;
  const config=cfg(),props={config,locus:three,onReady,onError,onLoci,onLocus:(l:{contig:string;start:number;end:number})=>{onLocus(l);m.update({...props,locus:`${l.contig}:${l.start}-${l.end}`});}};
  m=mountBrowser(el,props);await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());b=onReady.mock.calls[0][0];expect(b.getLoci()).toHaveLength(3);
  const key=(k:string,n=1)=>{for(let i=0;i<n;i++)el.querySelector('.ak-browser')!.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));};
  key('ArrowRight');expect(onLocus).toHaveBeenCalledTimes(1);expect(b.getLoci()).toHaveLength(3);expect(onError).not.toHaveBeenCalled();
  key('ArrowRight',12);expect((b as unknown as {panes:{view:{start:number}}[]}).panes[0].view.start%1).not.toBe(0);expect(b.getLoci()).toHaveLength(3);
  key('.');onLocus.mockClear();key('ArrowRight');expect(onLocus).toHaveBeenCalledTimes(0);expect(onLoci).toHaveBeenCalled();expect(b.getLoci()).toHaveLength(3);expect(onError).not.toHaveBeenCalled();m.destroy();
});
it('the React wrapper applies the locus prop in the commit, so a key landing after it keeps 3 regions',async()=>{
  const three='chr1:1-95 chr1:200-295 chr1:400-495',onReady=vi.fn(),el=host(),root=createRoot(el),config=cfg();
  const App=()=>{const [locus,setLocus]=useState(three);return createElement(GenomeBrowserReact,{config,locus,onReady,className:locus.replace(/\W/g,'_'),onLocus:l=>startTransition(()=>setLocus(`${l.contig}:${l.start}-${l.end}`))});};
  await act(async()=>{root.render(createElement(App));});await vi.waitFor(()=>expect(onReady).toHaveBeenCalled());const b:real.GenomeBrowser=onReady.mock.calls[0][0];expect(b.getLoci()).toHaveLength(3);
  const key=()=>el.querySelector('.ak-browser')!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  let fired=0;const mo=new MutationObserver(()=>{if(fired++===0)key();});mo.observe(el,{subtree:true,attributes:true,attributeFilter:['class']});
  const env=globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean},cls=three.replace(/\W/g,'_');expect(el.querySelector('.'+cls)).not.toBeNull();env.IS_REACT_ACT_ENVIRONMENT=false;key();
  // The key moves region 1, onLocus sets the prop, and the class follows the prop: the commit of the new locus has landed.
  await vi.waitFor(()=>{expect(fired).toBeGreaterThan(0);expect(el.querySelector('.'+cls)).toBeNull();});mo.disconnect();env.IS_REACT_ACT_ENVIRONMENT=true;
  // The effects of that commit run inside this act.
  await act(async()=>{});expect(b.getLoci()).toHaveLength(3);await act(async()=>{root.unmount();});
});
it('<msa-browser> follows its locus attribute',async()=>{
  const el=document.createElement('msa-browser') as MsaBrowserElement,ready=vi.fn();el.addEventListener('browser-ready',ready);el.config=cfg({assembly:{chromSizes:'https://h.test/sizes.txt'}});el.setAttribute('locus','chr1:1-800 chr2:1-500');
  vi.stubGlobal('fetch',async()=>new Response('chr1\t1000\nchr2\t1000\n',{status:200}));document.body.appendChild(el);await vi.waitFor(()=>expect(ready).toHaveBeenCalledTimes(1));
  expect(el.browser!.getLoci()).toHaveLength(2);el.setAttribute('locus','chr1:1-100');expect(el.locus).toBe('chr1:1-100');await vi.waitFor(()=>expect(el.browser!.getLoci()).toHaveLength(1));el.remove();
});

it('Vue clears the exposed browser when config is removed and preserves it on locus changes',async()=>{
  const props=Vue_reactive({config:cfg() as ReturnType<typeof cfg>|undefined,locus:'chr1:1-20'}),el=host();
  let instance:{browser:unknown}|null=null;
  const app=createApp({render:()=>Vue_h(GenomeBrowserVue,{...props,ref:(v:unknown)=>{instance=v as typeof instance;}})});
  app.mount(el);
  try{
    await vi.waitFor(()=>expect(instance?.browser).toBeTruthy());
    const current=instance!.browser;
    props.locus='chr1:3-25';await nextTick();expect(instance!.browser).toBe(current);
    props.config=undefined;await nextTick();expect(instance!.browser).toBeNull();
  }finally{app.unmount();}
});
