import { mountGenome, type GenomeProps } from './genome-integration';
import { ElementBase } from './lifecycle';
import type { GenomeViewer, GenomeViewerOptions, GenomeCell } from './genome/viewer';
import type { GenomeSources } from './genome/load';
import type { Cohort } from './genome/types';
/**
 * Event name to `detail` type. Every GenomeProps callback has one bubbling CustomEvent.
 * @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0.
 */
export interface MsaGenomeEventMap {
  'genome-ready':GenomeViewer; 'genome-load':Cohort; 'genome-cellclick':GenomeCell; 'genome-selection':string[]; 'genome-warning':string[]; 'genome-error':Error;
}
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export type MsaGenomeEvents={[K in keyof MsaGenomeEventMap]:CustomEvent<MsaGenomeEventMap[K]>};
const keys=['sources','options'] as const;
/**
 * `<msa-genome>`: a light-DOM host over mountGenome. Set `sources` and `options` as properties; the page stylesheet styles the viewer.
 * @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0.
 */
export class MsaGenomeElement extends ElementBase {
  private controller?:ReturnType<typeof mountGenome>;
  private live?:GenomeViewer;
  private held:{sources?:GenomeSources;options?:GenomeViewerOptions}={};
  private send<K extends keyof MsaGenomeEventMap>(type:K,detail:MsaGenomeEventMap[K]):void {this.dispatchEvent(new CustomEvent(type,{detail,bubbles:true,composed:true}));}
  private callbacks:GenomeProps={
    onReady:v=>{this.live=v;this.send('genome-ready',v);},onLoad:v=>this.send('genome-load',v),onCellClick:v=>this.send('genome-cellclick',v),
    onSelectionChange:v=>this.send('genome-selection',v),onWarning:v=>this.send('genome-warning',v),onError:v=>this.send('genome-error',v)
  };
  private props():GenomeProps {return {sources:this.held.sources,options:this.held.options,...this.callbacks};}
  /** The imperative viewer while the element is connected. */
  get viewer():GenomeViewer|undefined {return this.live;}
  get sources():GenomeSources|undefined {return this.held.sources;}
  set sources(value:GenomeSources|undefined) {this.held.sources=value??undefined;this.controller?.update(this.props());}
  get options():GenomeViewerOptions|undefined {return this.held.options;}
  set options(value:GenomeViewerOptions|undefined) {this.held.options=value??undefined;this.controller?.update(this.props());}
  /** A property assigned before the element was defined is an own property that hides the accessor; move it through the setter. */
  private upgrade<K extends typeof keys[number]>(key:K):void {if(!Object.hasOwn(this,key))return;const value=this[key];Reflect.deleteProperty(this,key);this[key]=value;}
  connectedCallback():void {
    if(this.controller)return;
    for(const key of keys)this.upgrade(key);
    if(!this.style.display)this.style.display='block';
    this.controller=mountGenome(this,this.props());
  }
  disconnectedCallback():void {this.controller?.destroy();this.controller=undefined;this.live=undefined;}
}
if(typeof customElements!=='undefined'&&!customElements.get('msa-genome'))customElements.define('msa-genome',MsaGenomeElement);
declare global {
  interface HTMLElementTagNameMap { 'msa-genome':MsaGenomeElement }
  interface HTMLElementEventMap extends MsaGenomeEvents {}
}
export type { GenomeProps } from './genome-integration';
