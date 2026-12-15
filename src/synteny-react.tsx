'use client';
import { useEffect, useRef, type CSSProperties } from 'react';
import { mountSynteny, type SyntenyProps } from './synteny-integration';
export interface SyntenyViewerProps extends SyntenyProps { className?:string; style?:CSSProperties; id?:string }
/**
 * SSR-safe host. React StrictMode setup/cleanup is supported.
 */
export function SyntenyViewer({sources,options,onReady,onLoad,onSelect,onRegionChange,onWarning,onError,className,style,id}:SyntenyViewerProps) {
  const host=useRef<HTMLDivElement>(null),controller=useRef<ReturnType<typeof mountSynteny>|null>(null);
  const current=useRef<SyntenyProps>({});
  useEffect(()=>{current.current={sources,options,onReady,onLoad,onSelect,onRegionChange,onWarning,onError};});
  useEffect(()=>{controller.current=mountSynteny(host.current!,current.current);return()=>{controller.current?.destroy();controller.current=null;};},[]);
  useEffect(()=>controller.current?.update(current.current),[sources,options,onReady,onLoad,onSelect,onRegionChange,onWarning,onError]);
  return <div ref={host} className={className} style={style} id={id} />;
}
export type { SyntenyProps } from './synteny-integration';
