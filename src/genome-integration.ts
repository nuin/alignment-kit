import { createGenomeViewer, type GenomeViewer, type GenomeViewerOptions, type GenomeCell } from './genome/viewer';
import type { GenomeSources } from './genome/load';
import type { Cohort } from './genome/types';
import { sameOptions } from './lifecycle';
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeProps {
  sources?:GenomeSources;
  options?:GenomeViewerOptions;
  onReady?:(viewer:GenomeViewer)=>void;
  onLoad?:(cohort:Cohort)=>void;
  onCellClick?:(cell:GenomeCell)=>void;
  onSelectionChange?:(samples:string[])=>void;
  onWarning?:(warnings:string[])=>void;
  onError?:(error:Error)=>void;
}
/**
 * The lifecycle controller shared by the genome wrappers. `update` reloads only when `sources` is a different object and applies options only when they differ in value.
 * @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0.
 */
export function mountGenome(element:HTMLElement,initial:GenomeProps={}) {
  let props=initial,sources=initial.sources,options=initial.options;
  const viewer=createGenomeViewer(element,initial.options);
  viewer.on('load',v=>props.onLoad?.(v));
  viewer.on('cellclick',v=>props.onCellClick?.(v));
  viewer.on('selectionchange',v=>props.onSelectionChange?.(v));
  viewer.on('warning',v=>props.onWarning?.(v));
  viewer.on('error',v=>props.onError?.(v));
  if(sources)void viewer.load(sources).catch(()=>{});
  props.onReady?.(viewer);
  return {
    viewer,
    update(next:GenomeProps) {
      props=next;
      if(!sameOptions(next.options,options)){options=next.options;viewer.setOptions(options??{});}
      if(next.sources!==sources){sources=next.sources;if(sources)void viewer.load(sources).catch(()=>{});}
    },
    destroy(){viewer.destroy();}
  };
}
