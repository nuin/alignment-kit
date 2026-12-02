# Genome view: cohort exon matrix

`@nuin/msa-canvas/genome` draws one row per sample and one column per target interval. Cells hold mosdepth mean depth or VCF genotypes. The view shows the numbers and calls found in the input files. It makes no pathogenicity, ACMG, pass/fail or "reportable" statement, and thresholds only choose colors. Nothing leaves the browser except requests to URLs the caller passes. The demo at `/examples/genome/` uses synthetic data.

```ts
import { createGenomeViewer } from '@nuin/msa-canvas/genome';
import '@nuin/msa-canvas/style.css';
const viewer = createGenomeViewer(document.getElementById('matrix')!, { thresholds: [10, 20] });
await viewer.load({ coverage: files, genes: gtf, variants: { vcf, index }, pedigree: ped });
await viewer.showGenes(['BRCA1']);
```

## Inputs

`load(sources)` takes `GenomeSources`. Each input is a `File`, `Blob`, `ArrayBuffer`, `{url}`, `{text}` or a string. A string is a URL when it starts with `http:`, `https:`, `blob:`, `data:`, `/` or `./`, and the text itself otherwise. A string starting with `//` is rejected, because it would read as a cross-origin URL. `{url: string}` is always fetched, `{text: string}` is never fetched. URLs resolve against `document.baseURI`. Plain text, single-member gzip and BGZF all read. CRLF line endings, blank lines and `#` comment lines parse like LF files.

| Key | Content |
|---|---|
| `coverage` | An array of `CoverageEntry` (`{name?, regions, thresholds?}`), a `FileList` or array of `File` named `<sample>.regions.bed[.gz]` and `<sample>.thresholds.bed[.gz]`, or one wide TSV (`chrom start end name` then one mean-depth column per sample). Required. |
| `targets` | A BED that defines the expected intervals. Without it, the interval set shared by most samples defines them. A sample with different intervals is dropped with a warning. |
| `genes` | GTF or GFF3. The `MANE_Select` transcript is used, else the transcript with most coding bases, else the longest. |
| `variants` | `{vcf, index?}`. A joint multi-sample VCF.gz with `.tbi` or `.csi` is read by byte range, one gene at a time. Without `index` the whole VCF is read. BCF and per-sample VCFs are not read. |
| `pedigree` | PED, six columns: family, sample, father, mother, sex, affected. |
| `fetchInit` | `RequestInit` for URL fetches to the page origin and to `allowOrigins`, for example credentials or headers. A URL on any other origin is fetched without it. When it is sent, the request uses `redirect: 'error'` (a `redirect` value in `fetchInit` is ignored), so an authenticated URL must not redirect. |
| `allowOrigins` | Origins besides the page's that also receive `fetchInit`, for example `['https://data.example.org']`. Compared as scheme, host and port. |

Sample names come from the file prefix, the wide TSV header or `CoverageEntry.name`. VCF and PED names match coverage names exactly. Unmatched names, contigs missing from one input and dropped samples each produce a warning. `chr1` and `1` are the same contig, and so are `chrM`, `MT` and `M`.

Limits: 50,000,000 cells (samples times columns) raise an error that names the cohort size. A variant query returns at most 5,000 records, then warns with the count. A VCF whose samples match no coverage sample gives an empty variant matrix and one warning.

## Viewer

`createGenomeViewer(element, options?)` returns a `GenomeViewer`.

| Method | Effect |
|---|---|
| `load(sources)` | Parses in the worker and draws. Rejects with the error it also emits. A newer `load` cancels an older one. |
| `showGenes(symbols \| null)` | Shows the columns of the named genes, case-insensitive. `null` shows all targets. An unknown symbol warns and an all-unknown list leaves the view unchanged. |
| `setMode('depth' \| 'variant')` | Variant mode needs a gene selection and rejects without one. |
| `setThresholds(numbers)` | Positive numbers, sorted and de-duplicated. Colors, the sample strip and the cohort strip use them. |
| `sortSamples(key, descending?)` | `key` is `name`, `mean`, `covered`, `family` or `affected`. A sample at depth 0 stays in the matrix and sorts last by mean depth. |
| `filterSamples(text)` | Case-insensitive substring of the sample name. |
| `pinSample(name \| null)` | Puts one sample on the top row. |
| `selectSamples(names)` | Sets the selection and emits `selectionchange`. |
| `getState()`, `setState(partial)` | Serializable view state (`GenomeState`). |
| `getCohort()` | The loaded `Cohort`, or `null`. |
| `setOptions(partial)` | Updates options. `worker` and `workerUrl` apply only at construction. |
| `exportTsv()` | The visible matrix as TSV text. |
| `exportPng()` | The visible matrix as a PNG `Blob`. |
| `on(event, handler)` | Event subscription. Returns a function that removes the handler. |
| `destroy()` | Removes DOM, listeners and the worker. |

### Options

| Option | Type | Default | Meaning |
|---|---|---|---|
| `worker` | boolean | `true` | `false` parses on the main thread. |
| `workerUrl` | `WorkerSource` | sibling `genome-worker.js` | Module worker URL or factory, for bundlers and CSP. |
| `thresholds` | number[] | `[10, 20]` | Depth thresholds. |
| `mode` | `'depth' \| 'variant'` | `'depth'` | Initial mode. `'variant'` needs a gene selection, so `load` only emits a warning and the view stays in depth mode until `showGenes` and `setMode('variant')` run. |
| `color` | `'class' \| 'continuous'` | `'class'` | Depth classes or a continuous scale. |
| `proportional` | boolean | `false` | Column width follows interval length. |
| `cellWidth`, `rowHeight` | number | `12`, `16` | Cell size in px. The demo uses `3.2` and `7` to fit a few hundred columns. |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'auto'` | Theme. Toolbar, panel, legend and canvases follow the `--ak-*` tokens, so `auto` follows `prefers-color-scheme`. |
| `fetchInit` | `RequestInit` | none | Default for URL fetches, sent only to the page origin and `allowOrigins`. |
| `allowOrigins` | string[] | none | Extra origins that receive `fetchInit`. Also sent to the worker. |
| `label` | string | none | Text shown at the right of the toolbar. |

### Events

| Event | Payload |
|---|---|
| `load` | `Cohort` |
| `cellclick` | `GenomeCell`: sample, column, depth, optional base fractions and variant fields (`pos`, `ref`, `alt`, `id`, `gt`, `dp`, `gq`, `ad`) |
| `selectionchange` | sample names |
| `warning` | string[] |
| `state` | `GenomeState` |
| `error` | `Error` |

### Keyboard

Arrow keys move the active cell in the matrix. Enter opens the detail panel and Escape closes it. A live region announces the active sample, gene, exon and value.

## Exports

| Export | Entry | Description |
|---|---|---|
| `GenomeViewer`, `createGenomeViewer` | `@nuin/msa-canvas/genome` | The viewer class and its factory. |
| `GenomeViewerOptions`, `GenomeCell`, `GenomeEvents`, `GenomeState`, `SortKey` | `@nuin/msa-canvas/genome` | Types of the viewer API. |
| `GenomeSources`, `CoverageEntry` | `@nuin/msa-canvas/genome` | Types of `load` input. |
| `Cohort`, `Column`, `Interval`, `Transcript`, `PedRow` | `@nuin/msa-canvas/genome` | Types of the parsed cohort: samples, `Float32Array` depths (samples by columns), columns with gene, exons and strand. |
| `parseBed`, `parseRegions`, `parseThresholds`, `parseWide`, `parseGenes`, `parsePed` | `@nuin/msa-canvas/genome` | The text parsers, each with an optional warnings array. |
| `GenomeViewer` (component), `GenomeViewerProps` | `@nuin/msa-canvas/genome/react` | React component with `sources`, `options` and callback props. |
| `genomeViewer`, `GenomeProps` | `@nuin/msa-canvas/genome/svelte` | Svelte action, and `@nuin/msa-canvas/svelte/GenomeViewer.svelte` as a component. |
| `GenomeViewer` (component) | `@nuin/msa-canvas/genome/vue` | Vue 3 component with `ready`, `load`, `cellClick`, `selectionChange`, `warning` and `error` events. |
| `MsaGenomeElement`, `<msa-genome>` | `@nuin/msa-canvas/genome/element` | Custom element. Set `sources` and `options` as properties. Events `genome-ready`, `genome-load`, `genome-cellclick`, `genome-selection`, `genome-warning`, `genome-error`. |
| `MsaGenome` global | `@nuin/msa-canvas/msa-genome.global.js` | One script with the worker inlined, for pages with no bundler. |
| `genome-worker.js` | `@nuin/msa-canvas/genome-worker.js` | The module worker, for hosts that serve it themselves. |

Statistics definitions (sample mean depth, fraction covered, cohort fraction per column) are in [Coordinates and statistics](statistics.md#genome-view).

## Performance

Measurements and their limits are in [Validation and performance](../performance.md#genome-view).

## Layout

The toolbar sits on top, the sample strip, gene strip, matrix and cohort strip in the left column and the detail panel in a 260 px right column (below the matrix under 760 px). A legend row lists depth classes (from the thresholds) or genotype classes in variant mode. The sample strip has the name, a mean-depth bar, a bar for the fraction at or above the top threshold (blue above 95%, amber above 85%, red below) and a tick for an affected sample from the PED. The gene strip has the gene name with a strand arrow, a line with one box per column and the first and last exon numbers. The cohort strip has one bar per threshold and column. Depth and genotype colors are the mockup palettes with two exceptions kept at 3:1 contrast on the theme background: the light amber is `#c3881a` and the neutral no-call and hom-ref colors are darker (light) or lighter (dark) than in the mockup.

## Not implemented

- The gene strip keeps one gene per interval, so overlapping genes share one lane.
- Variant mode draws one tick per column and does not mark the record's position on its exon.
- Only a coverage contig missing from the gene model raises a contig warning. VCF contigs are not compared with the coverage contigs.
- GT in the panel, the TSV and the live region is the string found in the VCF (`1/2`, `0|1`, `1`). Cell color uses five classes: no-call, hom-ref, het, hom-alt, filtered. A FILTER-failed record has its own color and still shows its GT.
