import { createSyntenyViewer, type SyntenyViewer, type SyntenyViewerOptions, type SyntenyLoad, type SyntenyRecord, type SyntenyEvents } from './synteny/viewer';
import { sameOptions } from './lifecycle';
/** @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0. */
export interface SyntenyProps {
  sources?:SyntenyLoad;
  options?:SyntenyViewerOptions;
  onReady?:(viewer:SyntenyViewer)=>void;
  onLoad?:(result:SyntenyEvents['load'])=>void;
  onSelect?:(record:SyntenyRecord|null)=>void;
  onRegionChange?:(region:SyntenyEvents['regionchange'])=>void;
  onWarning?:(warnings:string[])=>void;
  onError?:(error:Error)=>void;
}
/**
 * The lifecycle controller shared by the synteny wrappers. `update` reloads only when `sources` is a different object and applies options only when they differ in value.
 * @deprecated Use `@nuin/synteny-canvas`; this entry is removed in 0.8.0.
 */
export function mountSynteny(element:HTMLElement,initial:SyntenyProps={}) {
  let props=initial,sources=initial.sources,options=initial.options;
  const viewer=createSyntenyViewer(element,initial.options);
  viewer.on('load',v=>props.onLoad?.(v));
  viewer.on('select',v=>props.onSelect?.(v));
  viewer.on('regionchange',v=>props.onRegionChange?.(v));
  viewer.on('warning',v=>props.onWarning?.(v));
  viewer.on('error',v=>props.onError?.(v));
  if(sources)void viewer.load(sources).catch(()=>{});
  props.onReady?.(viewer);
  return {
    viewer,
    update(next:SyntenyProps) {
      props=next;
      if(!sameOptions(next.options,options)){options=next.options;viewer.setOptions(options??{});}
      if(next.sources!==sources){sources=next.sources;if(sources)void viewer.load(sources).catch(()=>{});}
    },
    destroy(){viewer.destroy();}
  };
}
