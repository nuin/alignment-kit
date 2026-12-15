# @nuin/synteny-canvas

A canvas-rendered synteny atlas: ribbons between a target contig and the query contigs that align to it, a dot plot, BED tracks and block detail, over minimap2 or wfmash PAF or a `.syn` file. The package never runs an aligner. No runtime dependencies. MIT.

```sh
npm install @nuin/synteny-canvas
```

```ts
import { createSyntenyViewer } from '@nuin/synteny-canvas';
import '@nuin/synteny-canvas/style.css';
const viewer = createSyntenyViewer(document.getElementById('atlas')!, { hash: true });
await viewer.load({ alignments: { url: '/pair.paf' }, targetFai: { url: '/target.fai' }, queryFai: { url: '/query.fai' } });
await viewer.goto('chr1:1,000,000-2,000,000');
```

## Entry points

| Import | Content |
|---|---|
| `@nuin/synteny-canvas` | `SyntenyViewer`, `createSyntenyViewer`, `parseBed9` |
| `@nuin/synteny-canvas/react` | React component |
| `@nuin/synteny-canvas/svelte` | Svelte action |
| `@nuin/synteny-canvas/vue` | Vue component |
| `@nuin/synteny-canvas/element` | `<msa-synteny>` custom element |
| `@nuin/synteny-canvas/msa` | `openBlock`: open a PAF block as a two-row `Alignment` in an `@nuin/msa-canvas` viewer |
| `@nuin/synteny-canvas/synteny-canvas.global.js` | One script tag, global `MsaSynteny` |
| `@nuin/synteny-canvas/style.css` | Styles and theme tokens |

React, Svelte, Vue and `@nuin/msa-canvas` (only to view an opened block) are optional peer dependencies.

## Framework wrappers

```tsx
import { SyntenyViewer } from '@nuin/synteny-canvas/react';
import '@nuin/synteny-canvas/style.css';
export const Atlas = ({ sources }) => <SyntenyViewer sources={sources} options={{ hash: true }} onSelect={record => console.log(record?.line)} />;
```

```svelte
<script>
  import { syntenyViewer } from '@nuin/synteny-canvas/svelte';
  import '@nuin/synteny-canvas/style.css';
  let { sources } = $props();
</script>
<div use:syntenyViewer={{ sources, options: { hash: true } }}></div>
```

```ts
import { SyntenyViewer } from '@nuin/synteny-canvas/vue';   // Vue 3 component with the same props
import '@nuin/synteny-canvas/element';                       // defines <msa-synteny>; set .sources and .options
```

## Open a block as an alignment

```ts
import { createViewer } from '@nuin/msa-canvas';
import { openBlock } from '@nuin/synteny-canvas/msa';
const msa = createViewer(document.getElementById('msa')!);
viewer.on('blockclick', record => openBlock(viewer, record.line, msa));
```

`openBlock` accepts any object with a `setAlignment(alignment)` method, so `@nuin/msa-canvas` is needed only when you want its viewer.

## Prepare large PAF files

```sh
npx synteny-canvas prep pair.paf.gz -o pair.syn --keep-cigar
```

The same input and options give the same bytes under the same Node major version. Across Node majors the gzip bytes can differ, while the decompressed contents match. A `.syn` file is read by range request, so a browser opens it without loading every record.

Reference: [synteny.md](https://github.com/nuin/alignment-kit/blob/master/docs/reference/synteny.md). 0.8.0 removed the old path `@nuin/msa-canvas/synteny` and the command `msa-canvas synteny prep`: `@nuin/msa-canvas/synteny/react` becomes `@nuin/synteny-canvas/react`, and `npx synteny-canvas prep` writes the `.syn` file.
