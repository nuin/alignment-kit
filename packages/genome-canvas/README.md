# @nuin/genome-canvas

A canvas-rendered, virtualized cohort exon matrix: one row per sample, one column per target interval, with mosdepth coverage, VCF genotypes, gene models and a pedigree strip. It shows the numbers and calls in the input files and makes no clinical interpretation. No runtime dependencies. Version 0.7.0, MIT.

```sh
npm install @nuin/genome-canvas
```

```ts
import { createGenomeViewer } from '@nuin/genome-canvas';
import '@nuin/genome-canvas/style.css';
const viewer = createGenomeViewer(document.getElementById('matrix')!, { thresholds: [10, 20] });
await viewer.load({ coverage: files, genes: gtf, variants: { vcf, index } });
await viewer.showGenes(['BRCA1']);
```

## Entry points

| Import | Content |
|---|---|
| `@nuin/genome-canvas` | `GenomeViewer`, `createGenomeViewer`, the parsers |
| `@nuin/genome-canvas/react` | React component |
| `@nuin/genome-canvas/svelte` | Svelte action; `/svelte/GenomeViewer.svelte` is the component |
| `@nuin/genome-canvas/vue` | Vue component |
| `@nuin/genome-canvas/element` | `<msa-genome>` custom element |
| `@nuin/genome-canvas/genome-canvas.global.js` | One script tag, global `MsaGenome` |
| `@nuin/genome-canvas/style.css` | Styles and theme tokens |

React, Svelte and Vue are optional peer dependencies. The worker `genome-worker.js` is resolved next to the package's own `dist/` files by `new URL(..., import.meta.url)`; Vite bundles it with no configuration.


## Framework wrappers

```tsx
import { GenomeViewer } from '@nuin/genome-canvas/react';
import '@nuin/genome-canvas/style.css';
export const Matrix = ({ sources }) => <div style={{ height: 720 }}><GenomeViewer sources={sources} options={{ thresholds: [10, 20] }} onCellClick={cell => console.log(cell.sample)} /></div>;
```

```svelte
<script>
  import GenomeViewer from '@nuin/genome-canvas/svelte/GenomeViewer.svelte';
  import '@nuin/genome-canvas/style.css';
  let { sources } = $props();
</script>
<div style="height:720px"><GenomeViewer {sources} options={{ thresholds: [10, 20] }} /></div>
```

```ts
import { GenomeViewer } from '@nuin/genome-canvas/vue';   // Vue 3 component with the same props
import '@nuin/genome-canvas/element';                     // defines <msa-genome>; set .sources and .options
```

Reference: [genome.md](https://github.com/nuin/alignment-kit/blob/master/docs/reference/genome.md). The same view is also published as `@nuin/msa-canvas/genome` for 0.7.0; that path is deprecated and removed in 0.8.0.
