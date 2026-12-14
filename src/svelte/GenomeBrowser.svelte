<script lang="ts">
  import { genomeBrowser, type BrowserProps } from '../genome-browser-svelte.js';
  interface Props extends BrowserProps { class?: string; style?: string; id?: string }
  let { config, locus, onReady, onLocus, onLoci, onSelect, onError, onState, class: className, style, id }: Props = $props();
</script>

<div {id} class={className} {style} use:genomeBrowser={{ config, locus, onReady, onLocus, onLoci, onSelect, onError, onState }}></div>
