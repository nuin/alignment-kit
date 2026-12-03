# @nuin/synteny-canvas

A canvas-rendered synteny atlas: ribbons between a target contig and the query contigs that align to it, a dot plot, BED tracks and block detail, over minimap2 or wfmash PAF or a `.syn` file. The package never runs an aligner. No runtime dependencies. Version 0.7.0, MIT.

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

## Prepare large PAF files

```sh
npx synteny-canvas prep pair.paf.gz -o pair.syn --keep-cigar
```

The output is byte-identical to `msa-canvas synteny prep`. A `.syn` file is read by range request, so a browser opens it without loading every record.

Reference: [synteny.md](https://github.com/nuin/alignment-kit/blob/master/docs/reference/synteny.md). The same view is also published as `@nuin/msa-canvas/synteny` for 0.7.0; that path is deprecated and removed in 0.8.0.
