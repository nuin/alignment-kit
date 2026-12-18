/**
 * A linear genome browser: `createBrowser(el, config)` mounts one and resolves with its `GenomeBrowser`.
 * @packageDocumentation
 */
export {createBrowser,GenomeBrowser,type BrowserEvents} from './browser/browser';
export type {AssemblyConfig,BrowserConfig,BrowserState,Format,Highlight,Locus,NameHit,SignalLayout,SourceConfig,TrackConfig,TrackInput,TrackState,TrackType} from './browser/types';
export type {NamesConfig} from './browser/names';
export {BrowserTrackError,type ErrorCode} from './formats/errors';
