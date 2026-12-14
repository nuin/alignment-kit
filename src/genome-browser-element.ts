import { mountBrowser, type BrowserProps } from './genome-browser-integration';
import { ElementBase } from './lifecycle';
import type { GenomeBrowser, BrowserEvents } from './browser/browser';
import type { BrowserConfig, BrowserState, Locus } from './browser/types';
import type { BrowserTrackError } from './formats/errors';
/** Event name to `detail` type. Every BrowserProps callback has one bubbling CustomEvent. */
export interface MsaBrowserEventMap {
  'browser-ready':GenomeBrowser; 'browser-locus':Locus; 'browser-loci':Locus[]; 'browser-select':BrowserEvents['select']; 'browser-error':BrowserTrackError; 'browser-state':BrowserState;
}
export type MsaBrowserEvents={[K in keyof MsaBrowserEventMap]:CustomEvent<MsaBrowserEventMap[K]>};
const keys=['config','locus'] as const;
/** `<msa-browser>`: a light-DOM host over mountBrowser. Set `config` and `locus` as properties; the page stylesheet styles the browser. */
export class MsaBrowserElement extends ElementBase {
  static observedAttributes=['locus'];
  private controller?:ReturnType<typeof mountBrowser>;
  private live?:GenomeBrowser;
  private held:{config?:BrowserConfig;locus?:string}={};
  private send<K extends keyof MsaBrowserEventMap>(type:K,detail:MsaBrowserEventMap[K]):void {this.dispatchEvent(new CustomEvent(type,{detail,bubbles:true,composed:true}));}
  private callbacks:BrowserProps={
    onReady:v=>{this.live=v;this.send('browser-ready',v);},onLocus:v=>this.send('browser-locus',v),onLoci:v=>this.send('browser-loci',v),onSelect:v=>this.send('browser-select',v),onError:v=>this.send('browser-error',v),onState:v=>this.send('browser-state',v)
  };
  private props():BrowserProps {return {config:this.held.config,locus:this.held.locus,...this.callbacks};}
  /** The imperative browser once it is ready and while the element is connected. */
  get browser():GenomeBrowser|undefined {return this.live;}
  get config():BrowserConfig|undefined {return this.held.config;}
  set config(value:BrowserConfig|undefined) {if(value!==this.held.config)this.live=undefined;this.held.config=value??undefined;this.controller?.update(this.props());}
  get locus():string|undefined {return this.held.locus;}
  set locus(value:string|undefined) {this.held.locus=value??undefined;this.controller?.update(this.props());}
  /** A property assigned before the element was defined is an own property that hides the accessor; move it through the setter. */
  private upgrade<K extends typeof keys[number]>(key:K):void {if(!Object.hasOwn(this,key))return;const value=this[key];Reflect.deleteProperty(this,key);this[key]=value;}
  attributeChangedCallback(_:string,__:string|null,v:string|null):void {this.locus=v??undefined;}
  connectedCallback():void {
    if(this.controller)return;
    for(const key of keys)this.upgrade(key);
    if(!this.style.display)this.style.display='block';
    this.controller=mountBrowser(this,this.props());
  }
  disconnectedCallback():void {this.controller?.destroy();this.controller=undefined;this.live=undefined;}
}
if(typeof customElements!=='undefined'&&!customElements.get('msa-browser'))customElements.define('msa-browser',MsaBrowserElement);
declare global {
  interface HTMLElementTagNameMap { 'msa-browser':MsaBrowserElement }
  interface HTMLElementEventMap extends MsaBrowserEvents {}
}
export type { BrowserProps } from './genome-browser-integration';
