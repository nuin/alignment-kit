# @nuin/genome-browser

A linear genome browser in one call: ruler, locus box, pan and zoom, stacked tracks and a detail panel for FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph, BAM, CRAM and Hi-C files. Track types and index files are inferred from file names. Files are read by byte range in the browser, so there is no server component. It shows values as given in the input files and makes no clinical interpretation. No runtime dependencies. MIT.

```sh
npm install @nuin/genome-browser
```

```ts
import { createBrowser } from '@nuin/genome-browser';
import '@nuin/genome-browser/style.css';
const browser = await createBrowser(document.getElementById('gb')!, {
  assembly: { sequence: 'https://example.org/ref.2bit' },
  tracks: ['https://example.org/genes.gff3.gz', 'https://example.org/reads.bam'],
  locus: 'chr1:1,000,000-1,050,000',
});
browser.on('locus', l => console.log(l.contig, l.start, l.end));
```

## Entry points

| Import | Content |
|---|---|
| `@nuin/genome-browser` | `createBrowser`, `GenomeBrowser`, config and event types |
| `@nuin/genome-browser/react` | React component `GenomeBrowser` |
| `@nuin/genome-browser/svelte` | Svelte action `genomeBrowser`; `/svelte/GenomeBrowser.svelte` is the component |
| `@nuin/genome-browser/vue` | Vue component `GenomeBrowser` |
| `@nuin/genome-browser/element` | `<msa-browser>` custom element |
| `@nuin/genome-browser/formats` | The zero-dependency readers: `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader`, `GffReader` |
| `@nuin/genome-browser/jbrowse` | `fromJBrowseConfig`, `orderConfig` and `SKIP`: a JBrowse 2 `config.json` as a browser config, with each skipped part and its reason |
| `@nuin/genome-browser/genome-browser.global.js` | One script tag, global `MsaBrowser` |
| `@nuin/genome-browser/style.css` | Styles and theme tokens, every rule under `.ak-browser` |

## Command line

The package installs the command `genome-browser`, which uses Node 22 and no dependencies:

```sh
npx genome-browser prep -o out genes.gff3 variants.vcf   # sort, bgzip, index, write names and browser.json
npx genome-browser check --config out/browser.json --base https://data.example.org/hg38/
npx genome-browser import config.json -o browser.json    # from JBrowse 2
```

`prep` writes a gene-name index that the `names` option turns into name search across every contig. Every option is in [the command line page](https://github.com/nuin/alignment-kit/blob/master/docs/reference/genome-browser-cli.md).

React, Svelte and Vue are optional peer dependencies. The worker `browser-worker.js` is resolved next to the package's own `dist/` files by `new URL(..., import.meta.url)`; Vite bundles it with no configuration.

## Framework wrappers

Every wrapper takes `config` (a `BrowserConfig`), `locus` and the callbacks `onReady`, `onLocus`, `onLoci`, `onSelect`, `onError` and `onState`. `assembly.cytobands` (a UCSC `cytoBand.txt`, URL or `File`) draws an ideogram in the overview row. A locus of several loci or names, such as `BRCA1 BRCA2 chr13:32,315,508-32,400,268`, shows up to 8 regions side by side. A new `config` object recreates the browser. A new `locus` calls `setLocus`. `hash` is off unless the config sets `hash: true`.

```tsx
import { GenomeBrowser } from '@nuin/genome-browser/react';
import '@nuin/genome-browser/style.css';
export const View = ({ config }) => <div style={{ height: 640 }}><GenomeBrowser config={config} locus="chr1:1-5000" onLocus={l => console.log(l)} /></div>;
```

```svelte
<script>
  import GenomeBrowser from '@nuin/genome-browser/svelte/GenomeBrowser.svelte';
  import '@nuin/genome-browser/style.css';
  let { config } = $props();
</script>
<div style="height:640px"><GenomeBrowser {config} /></div>
```

```ts
import { GenomeBrowser } from '@nuin/genome-browser/vue';   // Vue 3 component; events ready, locus, loci, select, error, state
import '@nuin/genome-browser/element';                      // defines <msa-browser>; set .config and .locus, listen for browser-ready, browser-locus, browser-loci, browser-select, browser-error, browser-state
```

Reference: [genome browser](https://github.com/nuin/alignment-kit/blob/master/docs/reference/genome-browser.md): setup, file type inference, display options, the error table with fixes, CSP, keyboard, and the session and hash rules.

Design: [genome browser spec](https://github.com/nuin/alignment-kit/blob/master/docs/superpowers/specs/2026-12-05-genome-browser-design.md).

### Hi-C contact maps

Open a single `.hic` file with `tracks: [{ url: 'contacts.hic' }]`. Versions 8 and 9 supply contig lengths and an internal index. Both axes follow the current region. Hover for bin coordinates and observed counts. Only intra-contig base-pair matrices are displayed. Copy `hic.js` alongside custom ESM workers. The global bundle includes the reader.

### Indexed CRAM

Set `assembly.sequence` to the matching indexed FASTA or 2bit and add `{ url: 'reads.cram' }` to tracks. The browser tries `reads.cram.crai` then `reads.crai`. It checks single-reference slices against the assembly. CRAM 3.0 and default 3.1 encodings are supported. Keep `cram.js` next to a copied worker. The global build is self-contained.
