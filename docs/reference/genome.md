# Genome view: cohort exon matrix

```sh
npm install @nuin/genome-canvas
```

The view ships as its own package, `@nuin/genome-canvas`, with no dependency on the alignment viewer. The old path `@nuin/msa-canvas/genome` (with `/genome/react`, `/genome/svelte`, `/genome/vue`, `/genome/element`, `/svelte/GenomeViewer.svelte`, `/genome-worker.js` and `msa-genome.global.js`) still works in 0.7.0 and is removed in 0.8.0. To migrate, change the import specifier: `@nuin/msa-canvas/genome/react` becomes `@nuin/genome-canvas/react`, and the same for the other wrappers. Nothing else changes: the global names `MsaGenome` and the element `<msa-genome>` keep their names, and the bundle file is now `genome-canvas.global.js`.

`@nuin/genome-canvas` draws one row per sample and one column per target interval. Cells hold mosdepth mean depth or VCF genotypes. The view shows the numbers and calls found in the input files. It makes no pathogenicity, ACMG, pass/fail or "reportable" statement, and thresholds only choose colors. Nothing leaves the browser except requests to URLs the caller passes. The demo at `/examples/genome/` uses synthetic data. Load `@nuin/genome-canvas/style.css` and give the host element a height, for example `720px`. A zero-height host renders nothing.

```ts
import { createGenomeViewer } from '@nuin/genome-canvas';
import '@nuin/genome-canvas/style.css';
const viewer = createGenomeViewer(document.getElementById('matrix')!, { thresholds: [10, 20] });
await viewer.load({ coverage: files, genes: gtf, variants: { vcf, index }, pedigree: ped });
await viewer.showGenes(['BRCA1']);
```

## Inputs

`load(sources)` takes `GenomeSources`. Each input is a `File`, `Blob`, `ArrayBuffer`, `{url}`, `{text}` or a string. A string is a URL when it starts with `http:`, `https:`, `blob:`, `data:`, `/` or `./`, and the text itself otherwise. A string starting with `//` is rejected, because it would read as a cross-origin URL. Any other string is text, including `../file.bed`, `data/file.bed` and `HTTPS://...`; wrap those as `{url}`. `GenomeInput` is the name of this union in the source. It is not exported, and `GenomeSources` uses it. `{url: string}` is always fetched, `{text: string}` is never fetched. URLs resolve against `document.baseURI`. Plain text, single-member gzip and BGZF all read. CRLF line endings, blank lines and `#` comment lines parse like LF files.

| Key | Content |
|---|---|
| `coverage` | An array of `CoverageEntry` (`{name?, regions, thresholds?}`), a `FileList` or array of `File` named `<sample>.regions.bed[.gz]` and `<sample>.thresholds.bed[.gz]`, or one wide TSV (`chrom start end name` then one mean-depth column per sample). Required. A single input that is not an array is the wide TSV. Its first non-comment line is the header (a leading `#` is allowed). A data line with fewer than 4 + samples fields or a non-numeric depth is skipped with a warning. A regions line needs 4 or more tab-separated fields and takes the last as the mean depth. Lines starting with `#`, `track` or `browser` are skipped. A `thresholds` file only supplies the base fractions shown in the detail panel. It is dropped with a warning unless every sample has a thresholds file with the same thresholds and intervals. A `File` not named `*.regions.bed[.gz]` or `*.thresholds.bed[.gz]` is ignored with a warning. |
| `targets` | A BED that defines the expected intervals. Without it, the interval set shared by most samples defines them, and a tie goes to the first set seen. A sample with different intervals is dropped with a warning. Samples match on contig, start and end, and names are ignored. Columns are ordered by contig (first appearance), then start, then end. `Column.interval` and `Transcript.exons` are 0-based half-open as in BED. The detail panel, TSV and live region show 1-based inclusive. |
| `genes` | GTF or GFF3, detected from the text. The `MANE_Select` transcript is used, else the transcript with most coding bases, else the longest. The symbol is `gene_name`, else `gene_id` (GTF), or `gene_name`, else `Name`, else `ID` (GFF3). Lookups ignore case. A transcript needs at least one exon line. A target interval takes the gene with the most overlapping bases and lists every overlapped exon number in transcript order. An interval with no overlap has no gene. |
| `variants` | `{vcf, index?}`. A joint multi-sample VCF.gz with `.tbi` or `.csi` is read by byte range, one gene at a time. A `.csi` must carry tabix header data. The server should answer `Range` requests with 206. On a 200 the whole file is downloaded once and reused. A query covers the gene transcript span (first exon start to last exon end). Without `index` the whole VCF is read, and a plain uncompressed VCF is accepted. Variant mode without `variants` rejects with `No variants loaded`. Contig names match with the chr and M/MT folding. BCF and per-sample VCFs are not read. |
| `pedigree` | PED, six columns: family, sample, father, mother, sex, affected. Whitespace-separated, `#` lines skipped. Sex 1 is M, 2 is F, else unknown. Affected 2 is yes, 1 is no, else unknown. Only affected 2 draws the strip tick. Rows whose sample is not in coverage warn. |
| `fetchInit` | `RequestInit` for URL fetches to the page origin and to `allowOrigins`, for example credentials or headers. A URL on any other origin is fetched without it. When it is sent, the request uses `redirect: 'error'` (a `redirect` value in `fetchInit` is ignored), so an authenticated URL must not redirect. With the worker, `signal` is ignored and `headers` are copied as a plain object. A `fetchInit` passed to `load` replaces the option of the same name. |
| `allowOrigins` | Origins besides the page's that also receive `fetchInit`, for example `['https://data.example.org']`. Compared as scheme, host and port. Entries may be an origin or a URL. A value passed to `load` replaces the option. |

Sample names come from the file prefix, the wide TSV header or `CoverageEntry.name`. Precedence: `CoverageEntry.name`, then the file prefix, then `sample<N>` (1-based position in the array). VCF and PED names match coverage names exactly. Unmatched names, samples dropped for different intervals and a coverage contig missing from the gene model each produce a warning. `chr1` and `1` are the same contig, and so are `chrM`, `MT` and `M`.

Limits: more than 50,000,000 cells (samples times columns) raise an error such as `Cohort too large: N samples x M columns = X cells, limit 50000000`. The check counts samples whose interval count equals the reference count, before dropping. A variant query returns at most 5,000 records, then warns with the count. A VCF whose samples match no coverage sample warns twice (at load, then at each variant query). Records still load, and every cell is no-call.

### Warnings

The `warning` event and `Cohort.warnings` carry these strings. Names beyond 5 are shown as `and K more`.

- `N sample(s) dropped, intervals differ from the reference: <names>`
- `contig(s) missing from the gene model: <names>`
- `N pedigree sample(s) not in coverage: <names>`
- `N VCF sample(s) not in coverage: <names>` (load)
- `M of N cohort sample(s) not found in the VCF` and `N variants in range, showing the first 5000` (variant query)
- `<source>: N line(s) skipped, first line L: <reason>` (bad input lines)
- `Unknown gene(s): ...`
- `thresholds file without a regions file: <sample>` (load)
- `Variant mode needs a gene selection.` (load with `mode: 'variant'`)
- `thresholds files differ between samples or from the intervals; base fractions omitted`
- `coverage file ignored, name is not *.regions.bed[.gz] or *.thresholds.bed[.gz]: <file>`

## Viewer

`createGenomeViewer(element, options?)` returns a `GenomeViewer`.

| Method | Effect |
|---|---|
| `load(sources): Promise<void>` | Parses in the worker and draws. Rejects with the error it also emits. A newer `load` cancels an older one, and the superseded call resolves without events. A successful load resets genes, mode (to depth), filter, pin, selection and scroll, and keeps thresholds, sort and direction. Calls to `showGenes` or `setMode` made before it are lost. Emits `load`, then `warning` if there are any, then `state`. |
| `showGenes(symbols \| null): Promise<void>` | Shows the columns of the named genes, case-insensitive. `null` shows all targets, and an empty array equals `null`. An unknown symbol warns and an all-unknown list leaves the view unchanged. In variant mode, `null` or `[]` warns `Variant mode needs a gene selection; back to depth mode.` and switches to depth. Columns stay in genomic order. `state.genes` holds the gene-model spelling, in argument order. |
| `setMode('depth' \| 'variant'): Promise<void>` | Variant mode needs a gene selection and rejects without one. |
| `setThresholds(numbers)` | Positive numbers, sorted and de-duplicated. Colors, the sample strip and the cohort strip use them. With no positive finite number it warns `Thresholds need at least one positive number.` and changes nothing. |
| `sortSamples(key, descending?)` | `key` is `name`, `mean`, `covered`, `family` or `affected`. The default direction is descending for `mean`, `covered` and `affected`, and ascending for `name` and `family`. Ties sort by name. A sample at depth 0 stays in the matrix and sorts last under the default descending mean sort. |
| `filterSamples(text)` | Case-insensitive substring of the sample name. The text is trimmed, and the pinned sample always stays. |
| `pinSample(name \| null)` | Puts one sample on the top row. An unknown name unpins. |
| `selectSamples(names)` | Sets the selection and always emits `selectionchange`. Unknown and duplicate names are dropped. The selection is outlined on the sample row. Only `selectSamples` and `setState` change it, and pointer clicks never do. |
| `getState()`, `setState(partial): Promise<void>` | Serializable view state. `getState` returns a copy. `GenomeState` has `genes: string[] \| null`, `mode`, `thresholds: number[]`, `sort: SortKey`, `descending: boolean`, `filter: string`, `pinned: string \| null`, `selected: string[]`, and `x`, `y` (scroll offsets in px). `SortKey` is `name \| mean \| covered \| family \| affected`. `setState` applies genes and mode first and emits `selectionchange` when the selection changes. It rejects for variant mode with no genes or no VCF. |
| `getCohort()` | The loaded `Cohort`, or `null`. |
| `setOptions(partial)` | Updates options. `worker`, `workerUrl` and `label` apply only at construction. `thresholds` and `mode` go through `setThresholds` and `setMode`, and an invalid `mode` change is ignored without a warning. `fetchInit` and `allowOrigins` apply to later `load` calls. |
| `exportTsv(): string` | The visible matrix as TSV text, see below. Before a load it returns `sample` and a newline. |
| `exportPng(): Promise<Blob>` | The current scroll viewport with its strips as a PNG, not the whole matrix. Rejects with `Nothing loaded.` before a load. |
| `on(event, handler)` | Event subscription. Returns a function that removes the handler. |
| `destroy()` | Removes DOM, listeners and the worker. |

The `element` property is the host element passed to the constructor.

**TSV format.** Tab-separated, LF line ends, trailing newline. The header is `sample` followed by one label per column. A depth label is `GENE:ex2,3 chr17:41196312-41197819`, or `-:ex- chr1:1-100` without a gene (1-based inclusive). A variant label is `var:<ID> <contig>:<pos>-<end>`, or `var:<REF>><ALT> ...` when the ID is `.`. Rows follow display order after filter, sort and pin. Columns are all columns of the current view, whatever the scroll position. Depth cells print one decimal. Variant cells print the GT string or `.`. The toolbar buttons save `genome-matrix.tsv` and `genome-matrix.png`.

### Options

| Option | Type | Default | Meaning |
|---|---|---|---|
| `worker` | boolean | `true` | `false` parses on the main thread. |
| `workerUrl` | `string \| URL \| (() => Worker)` | sibling `genome-worker.js` | Module worker URL or factory, for bundlers and CSP. The global bundle inlines the worker. A worker that cannot start rejects `load` with a hint about the URL and the Content Security Policy. |
| `thresholds` | number[] | `[10, 20]` | Depth thresholds. |
| `mode` | `'depth' \| 'variant'` | `'depth'` | Initial mode. `'variant'` needs a gene selection, so `load` only emits a warning and the view stays in depth mode until `showGenes` and `setMode('variant')` run. |
| `color` | `'class' \| 'continuous'` | `'class'` | Depth classes or a continuous scale. Continuous runs from 0 to twice the largest threshold. |
| `proportional` | boolean | `false` | Column width follows interval length. Depth mode only. |
| `cellWidth`, `rowHeight` | number | `12`, `16` | Cell size in px. The demo uses `3.2` and `7` to fit a few hundred columns. |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'auto'` | Theme. Toolbar, panel, legend and canvases follow the `--ak-*` tokens, so `auto` follows `prefers-color-scheme`. |
| `fetchInit` | `RequestInit` | none | Default for URL fetches, sent only to the page origin and `allowOrigins`. |
| `allowOrigins` | string[] | none | Extra origins that receive `fetchInit`. Also sent to the worker. |
| `label` | string | none | Text shown at the right of the toolbar. |

CSP: `worker-src 'self'` (module worker) or `blob:` (global bundle), and `connect-src` for each data origin. See [Workers and bundlers](frameworks.md#workers-and-bundlers).

### Events

| Event | Payload |
|---|---|
| `load` | `Cohort` |
| `cellclick` | `GenomeCell`: `sample`, `column`, `depth`, optional `bases: {threshold, fraction}[]` (fraction 0 to 1) and optional `variant: {pos, ref, alt, id, gt, gts, dp, gq, ad}`. `gt` is the class number 0 to 4 (no call, hom-ref, het, hom-alt, filtered). `gts` is the GT string as in the VCF. `dp` and `gq` are -1 when missing, and `ad` is a string such as `12,8`. In variant mode `depth` is NaN when no target column contains the position, and `column` is then synthetic. Fired by a click and by Enter on the active cell. |
| `selectionchange` | sample names |
| `warning` | string[], one event per source of warnings |
| `state` | `GenomeState`. Also fires on scroll. |
| `error` | `Error` |

Wrappers add a ready callback or event with the viewer (`onReady`, Vue `ready`, `genome-ready`).

### Keyboard

Tab focuses the matrix. Arrow keys move the active cell. Enter needs an active cell (set by an arrow key or a click), emits `cellclick` and opens the detail panel. Escape closes the panel and acts only while it is open. A live region announces the active sample, gene, exon and value on arrow moves.

### Toolbar

- **Gene** text box: symbols split on commas, spaces or semicolons, applied on change. An empty box shows all targets.
- **Depth** and **Variants** buttons. **Variants** is disabled until a gene selection exists.
- **Thresholds** box: positive numbers. Invalid input sets `aria-invalid` and is not applied.
- **Color** select (By threshold, Continuous) and **Proportional** checkbox.
- **Sort** select (uses the default direction of the key) and **Filter samples** box.
- **TSV** and **PNG** buttons, which save `genome-matrix.tsv` and `genome-matrix.png`.
- The `label` option, shown at the right.

## Exports

| Export | Entry | Description |
|---|---|---|
| `GenomeViewer`, `createGenomeViewer` | `@nuin/genome-canvas` | The viewer class and its factory. |
| `GenomeViewerOptions`, `GenomeCell`, `GenomeEvents`, `GenomeState`, `SortKey` | `@nuin/genome-canvas` | Types of the viewer API. |
| `GenomeSources`, `CoverageEntry` | `@nuin/genome-canvas` | Types of `load` input. |
| `Cohort`, `Column`, `Interval`, `Transcript`, `PedRow` | `@nuin/genome-canvas` | Types of the parsed cohort. `Cohort` has `samples`, `columns`, `depth` (`Float32Array`, samples by columns), `thresholds: number[]`, `bases?: Uint32Array` (samples x columns x thresholds), `ped: Map<string, PedRow>`, `warnings` and `genes?: Map`. `Column` has `interval`, `gene?`, `exons`, `strand?` and `group`. |
| `parseBed`, `parseRegions`, `parseThresholds`, `parseWide`, `parseGenes`, `parsePed` | `@nuin/genome-canvas` | The text parsers. `parseBed(text, w?): Interval[]`. `parseRegions(text, w?): {intervals, depth: Float32Array}`. `parseThresholds(text, w?): {thresholds, bases: Uint32Array, intervals}`. `parseWide(text, w?): {samples, intervals, depth}` (depth is samples by intervals). `parseGenes(text, format?: 'gtf' \| 'gff3', w?): Map<string, Transcript>`, keyed by upper-case symbol, with the warnings array third. `parsePed(text, w?): PedRow[]`. `w` is an optional warnings array. |
| `GenomeViewer` (component), `GenomeViewerProps`, `GenomeProps` | `@nuin/genome-canvas/react` | React component. Props are `sources`, `options`, `onReady`, `onLoad`, `onCellClick`, `onSelectionChange`, `onWarning`, `onError`, `className`, `style` and `id`, with no state callback. A reload happens whenever the `sources` object identity changes, so an inline object literal reloads on every render. Keep `sources` stable (`useMemo`, state or a module constant). Options are compared by value. |
| `genomeViewer`, `GenomeProps` | `@nuin/genome-canvas/svelte` | Svelte action, and `@nuin/genome-canvas/svelte/GenomeViewer.svelte` as a component. |
| `GenomeViewer` (component), `GenomeProps` | `@nuin/genome-canvas/vue` | Vue 3 component with `ready`, `load`, `cellClick`, `selectionChange`, `warning` and `error` events. It exposes `viewer`. |
| `MsaGenomeElement`, `MsaGenomeEventMap`, `MsaGenomeEvents`, `GenomeProps`, `<msa-genome>` | `@nuin/genome-canvas/element` | Custom element with a `viewer` getter. Set `sources` and `options` as properties. Events `genome-ready`, `genome-load`, `genome-cellclick`, `genome-selection`, `genome-warning`, `genome-error` bubble and are composed. |
| `MsaGenome` global | `@nuin/genome-canvas/genome-canvas.global.js` | One script with the worker inlined, for pages with no bundler. It exports the genome API plus `mountGenome` and `MsaGenomeElement`, and needs `style.css` loaded separately. |
| `genome-worker.js` | `@nuin/genome-canvas/genome-worker.js` | The module worker, for hosts that serve it themselves. |

Statistics definitions (sample mean depth, fraction covered, cohort fraction per column) are in [Coordinates and statistics](statistics.md#genome-view).

## Performance

Measurements and their limits are in [Validation and performance](../performance.md#genome-view).

## Layout

The toolbar sits on top, the sample strip, gene strip, matrix and cohort strip in the left column and the detail panel in a 260 px right column (below the matrix under 760 px). A legend row lists depth classes (from the thresholds) or genotype classes in variant mode. The sample strip has the name, a mean-depth bar (relative to the largest mean in view), a bar for the fraction at or above the top threshold (blue above 95%, amber above 85%, red below) and a tick for an affected sample from the PED. The gene strip has the gene name with a strand arrow, a line with one box per column and the first and last exon numbers. The cohort strip has one bar per threshold and column.

Depth ramp colors, light theme: `#d6453d`, `#c3881a`, `#2f6fc7`. Dark theme: `#e0605a`, `#e0a23b`, `#4f8fe0`. Genotype colors, light theme: `#8d949b` (no call), `#6f8aa3` (hom-ref), `#c3881a` (het), `#d6453d` (hom-alt), `#7a5cc4` (filtered). Dark theme: `#636e7a`, `#7f97ae`, `#e0a23b`, `#d6453d`, `#8a6bd1`.

In variant mode the cohort strip is empty and the gene strip shows one tick per record. The detail panel and the sample strip still show depth statistics.

**Genotype classes.** No call is any `.` allele, hom-ref is all alleles 0, hom-alt is all alleles equal and non-zero, and het is anything else. A record is filtered when FILTER is neither `PASS` nor `.`. A filtered record has its own color and still shows its GT.

## Not implemented

- The gene strip keeps one gene per interval, so overlapping genes share one lane.
- Variant mode draws one tick per column and does not mark the record's position on its exon.
- Only a coverage contig missing from the gene model raises a contig warning. VCF contigs are not compared with the coverage contigs.
- The sample strip draws affected status 2 as a tick and does not draw sex or status 1. Both appear in the detail panel.
- Variant mode draws no cohort strip and ignores `proportional`.
