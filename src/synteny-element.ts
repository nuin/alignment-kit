import { mountSynteny, type SyntenyProps } from './synteny-integration';
import { ElementBase } from './lifecycle';
import type { SyntenyViewer, SyntenyViewerOptions, SyntenyLoad, SyntenyRecord, SyntenyEvents } from './synteny/viewer';
/**
 * Event name to `detail` type. Every SyntenyProps callback has one bubbling CustomEvent.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export interface MsaSyntenyEventMap {
  'synteny-ready':SyntenyViewer; 'synteny-load':SyntenyEvents['load']; 'synteny-select':SyntenyRecord|null; 'synteny-region':SyntenyEvents['regionchange']; 'synteny-warning':string[]; 'synteny-error':Error;
}
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export type MsaSyntenyEvents={[K in keyof MsaSyntenyEventMap]:CustomEvent<MsaSyntenyEventMap[K]>};
const keys=['sources','options'] as const;
/**
 * `<msa-synteny>`: a light-DOM host over mountSynteny. Set `sources` and `options` as properties; the page stylesheet styles the viewer.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export class MsaSyntenyElement extends ElementBase {
  private controller?:ReturnType<typeof mountSynteny>;
  private live?:SyntenyViewer;
  private held:{sources?:SyntenyLoad;options?:SyntenyViewerOptions}={};
  private send<K extends keyof MsaSyntenyEventMap>(type:K,detail:MsaSyntenyEventMap[K]):void {this.dispatchEvent(new CustomEvent(type,{detail,bubbles:true,composed:true}));}
  private callbacks:SyntenyProps={
    onReady:v=>{this.live=v;this.send('synteny-ready',v);},onLoad:v=>this.send('synteny-load',v),onSelect:v=>this.send('synteny-select',v),
    onRegionChange:v=>this.send('synteny-region',v),onWarning:v=>this.send('synteny-warning',v),onError:v=>this.send('synteny-error',v)
  };
  private props():SyntenyProps {return {sources:this.held.sources,options:this.held.options,...this.callbacks};}
  /** The imperative viewer while the element is connected. */
  get viewer():SyntenyViewer|undefined {return this.live;}
  get sources():SyntenyLoad|undefined {return this.held.sources;}
  set sources(value:SyntenyLoad|undefined) {this.held.sources=value??undefined;this.controller?.update(this.props());}
  get options():SyntenyViewerOptions|undefined {return this.held.options;}
  set options(value:SyntenyViewerOptions|undefined) {this.held.options=value??undefined;this.controller?.update(this.props());}
  /** A property assigned before the element was defined is an own property that hides the accessor; move it through the setter. */
  private upgrade<K extends typeof keys[number]>(key:K):void {if(!Object.hasOwn(this,key))return;const value=this[key];Reflect.deleteProperty(this,key);this[key]=value;}
  connectedCallback():void {
    if(this.controller)return;
    for(const key of keys)this.upgrade(key);
    if(!this.style.display)this.style.display='block';
    this.controller=mountSynteny(this,this.props());
  }
  disconnectedCallback():void {this.controller?.destroy();this.controller=undefined;this.live=undefined;}
}
if(typeof customElements!=='undefined'&&!customElements.get('msa-synteny'))customElements.define('msa-synteny',MsaSyntenyElement);
declare global {
  interface HTMLElementTagNameMap { 'msa-synteny':MsaSyntenyElement }
  interface HTMLElementEventMap extends MsaSyntenyEvents {}
}
export type { SyntenyProps } from './synteny-integration';
