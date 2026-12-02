<script lang="ts">
  import { syntenyViewer, type SyntenyProps } from '../synteny-svelte.js';
  interface Props extends SyntenyProps { class?: string; style?: string; id?: string }
  let { sources, options, onReady, onLoad, onSelect, onRegionChange, onWarning, onError, class: className, style, id }: Props = $props();
</script>

<div {id} class={className} {style} use:syntenyViewer={{ sources, options, onReady, onLoad, onSelect, onRegionChange, onWarning, onError }}></div>
