'use client';
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { mountBrowser, type BrowserProps } from './genome-browser-integration';
export interface GenomeBrowserProps extends BrowserProps { className?:string; style?:CSSProperties; id?:string }
const useIso=typeof window>'u'?useEffect:useLayoutEffect;
/** SSR-safe host. React StrictMode setup/cleanup is supported. */
export function GenomeBrowser({config,locus,onReady,onLocus,onLoci,onSelect,onError,onState,className,style,id}:GenomeBrowserProps) {
  const host=useRef<HTMLDivElement>(null),controller=useRef<ReturnType<typeof mountBrowser>|null>(null);
  const current=useRef<BrowserProps>({});
  useIso(()=>{current.current={config,locus,onReady,onLocus,onLoci,onSelect,onError,onState};});
  useEffect(()=>{controller.current=mountBrowser(host.current!,current.current);return()=>{controller.current?.destroy();controller.current=null;};},[]);
  useIso(()=>controller.current?.update(current.current),[config,locus,onReady,onLocus,onLoci,onSelect,onError,onState]);
  return <div ref={host} className={className} style={style} id={id} />;
}
GenomeBrowser.displayName='GenomeBrowser';   // full minify renames the function; React DevTools and warnings read displayName
export type { BrowserProps } from './genome-browser-integration';
