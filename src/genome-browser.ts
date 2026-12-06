/**
 * A linear genome browser: `createBrowser(el, config)` mounts one and resolves with its `GenomeBrowser`.
 * @packageDocumentation
 */
export {createBrowser,GenomeBrowser,type BrowserEvents} from './browser/browser';
export type {AssemblyConfig,BrowserConfig,BrowserState,Format,Locus,TrackConfig,TrackInput,TrackState,TrackType} from './browser/types';
export {BrowserTrackError,type ErrorCode} from './formats/errors';
