'use client';
import { useEffect, useRef, type CSSProperties } from 'react';
import { mountGenome, type GenomeProps } from './genome-integration';
/** @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0. */
export interface GenomeViewerProps extends GenomeProps { className?:string; style?:CSSProperties; id?:string }
/**
 * SSR-safe host. React StrictMode setup/cleanup is supported.
 * @deprecated Use `@nuin/genome-canvas`; this entry is removed in 0.8.0.
 */
export function GenomeViewer({sources,options,onReady,onLoad,onCellClick,onSelectionChange,onWarning,onError,className,style,id}:GenomeViewerProps) {
  const host=useRef<HTMLDivElement>(null),controller=useRef<ReturnType<typeof mountGenome>|null>(null);
  const current=useRef<GenomeProps>({});
  useEffect(()=>{current.current={sources,options,onReady,onLoad,onCellClick,onSelectionChange,onWarning,onError};});
  useEffect(()=>{controller.current=mountGenome(host.current!,current.current);return()=>{controller.current?.destroy();controller.current=null;};},[]);
  useEffect(()=>controller.current?.update(current.current),[sources,options,onReady,onLoad,onCellClick,onSelectionChange,onWarning,onError]);
  return <div ref={host} className={className} style={style} id={id} />;
}
export type { GenomeProps } from './genome-integration';
