import type { Component } from 'svelte';
import type { BrowserProps } from '../genome-browser-integration';
declare const GenomeBrowser: Component<BrowserProps & { class?:string; style?:string; id?:string }>;
export default GenomeBrowser;
