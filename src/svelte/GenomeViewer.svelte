<script lang="ts">
  import { genomeViewer, type GenomeProps } from '../genome-svelte.js';
  interface Props extends GenomeProps { class?: string; style?: string; id?: string }
  let { sources, options, onReady, onLoad, onCellClick, onSelectionChange, onWarning, onError, class: className, style, id }: Props = $props();
</script>

<div {id} class={className} {style} use:genomeViewer={{ sources, options, onReady, onLoad, onCellClick, onSelectionChange, onWarning, onError }}></div>
