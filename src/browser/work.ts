import {h} from './dom';
import {download} from './export';
import type {GenomeBrowser} from './browser';
import type {Assembly} from './assembly';
import type {BrowserWorker} from './worker-client';
import type {TrackView} from './track-view';
import type {ViewHistory} from './workspace';
import type {Panels,Theme} from './toolbar';
import type {BrowserConfig,Locus} from './types';
export interface Context{
  browser:GenomeBrowser;root:HTMLElement;panels:Panels;tracks:TrackView[];assembly:Assembly;worker:BrowserWorker;
  flip:()=>void;flipped:boolean;reference?:string;active:number;history:ViewHistory;host:BrowserConfig['commands'];
  undo:(redo:boolean)=>void;theme:(t:Theme)=>void;files:(fs:File[])=>Promise<void>;
  tracksPanel:()=>void;share:()=>void;image:()=>void;highlights:()=>void;keys:()=>void;error:(t:string)=>void;
}
export interface Work extends Context{
  here:Locus;body:HTMLElement;close:()=>void;note:(s:string)=>void;go:(...ls:(Locus|string)[])=>void;
  dispose?():void;
}
export function button(label:string,run:()=>void,primary=false){
  const b=h('button','ak-btn',{type:'button','data-variant':primary?'primary':'outline'},label) as HTMLButtonElement;
  b.onclick=run;return b;
}
export function input(label:string,value='',hint=''){
  const t=h('input','ak-entry',{type:'text','aria-label':label,placeholder:hint||label}) as HTMLInputElement;t.value=value;return t;
}
export function file(label:string,accept='',multiple=false){
  return h('input','ak-entry',{type:'file','aria-label':label,accept,multiple}) as HTMLInputElement;
}
export const hint=(s:string)=>h('p','gb:text-muted',undefined,s);
export const line=(...nodes:Node[])=>h('div','ak-line',undefined,...nodes);
export function save(name:string,data:string){download(new Blob([data],{type:'text/plain;charset=utf-8'}),name);}
