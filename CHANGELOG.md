# Changelog

Each release has a `v<version>` git tag. The entries for 0.1.0 to 0.5.0 were written from the commit subjects between those tags. Dates are the commit dates of the tagged commits.

## Upgrading

No release from 0.1.0 to 0.5.2 removed a value export of the main entry, a type export or a `ViewerOptions` key. A diff of `src/index.ts` at the seven tags shows this. Value exports grew from 25 to 72 and `ViewerOptions` keys from 16 to 37. Three older option names remain as aliases.

| Older name | Since | Replacement | Behavior today |
|---|---|---|---|
| `fasta.columns` (`FastaOptions.columns`) | deprecated in 0.3.0 | `export.columns` (`ExportOptions.columns`) | Setting it sets `export.columns`. An `export` key in the same call wins |
| `showToolbar` | 0.1.0 | `visibility.toolbar` and `visibility.tools` | Sets both flags. An explicit `visibility` key in the same call wins |
| `showInspector`, `showLogo` | 0.1.0 | `visibility.inspector`, `visibility.logo` | Set the matching flag. An explicit `visibility` key in the same call wins |
| The 17 genome and synteny exports of `@nuin/msa-canvas` (`/genome`, `/genome/react`, `/synteny`, `/synteny/msa`, `/svelte/GenomeViewer.svelte` and the others listed under 0.8.0) and `msa-canvas synteny prep` | deprecated in 0.7.0, removed in 0.8.0 | `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `npx synteny-canvas prep` | The import fails. The old command prints the new one and exits 1 |

Saved view states stay readable. `getState()` writes `version: 1`. `setState()` rejects any other version and any state from a different alignment ID. Fields added after 0.1.0 are optional, so `setState()` accepts a state without them and applies these values:

| Missing field | Value applied |
|---|---|
| `matchDisplay` | `'letter'` |
| `rulerCoordinates` | `'alignment'` |
| `reverseComplement` | `false` |
| `consensusThreshold`, `colorThreshold`, `minIdentity`, `minCoverage` | `0` |
| `hiddenColumns`, `columnMarks`, `hiddenRowIds`, `reverseStrandRowIds`, `collapsedGroups` | empty |
| `visibility` | the current flags stay |

`removeRows()` gives the alignment a new ID, so a state saved before the removal no longer applies.

## Unreleased

### Added: `@nuin/genome-browser`

- Build one portable HTML file with `npm run build:genome-offline` and open local data without running a server.
- Hi-C contact maps for .hic v8 and v9, including single-file setup, JBrowse 2 import and observed counts on both axes.
- Split-view pans reuse unchanged variant columns. Genotype pans reuse pixels where the samples, palette and ordered records match.
- Indexed CRAM 3.0 and default 3.1 alignments with reference checks, CRAI detection and JBrowse 2 import. The example previews files, URLs, JBrowse 2 and sessions before opening.

- Track folders: a track takes `category` (a list of names such as `['Reads', 'Tumor']`) and `metadata` (string keys and values). The selector shows the tracks in folders, each with its track count, a text filter and metadata facets with counts.
- `trackMeta` in the config: a TSV (URL or `File`, plain or gzip) with one row per track ID, a `category` column and any other columns as metadata. Inline values and the table merge, and the table fills only the keys a track lacks.
- Each folder and the root list show at most 200 track rows. `Show all` opens at most 24 hidden tracks per press, and `Show 200 more` adds the next 200 rows.
- `genome-browser import` keeps the JBrowse 2 `category` and `metadata` of a track. `genome-browser check` probes `trackMeta`.
- `colorBy: 'modifications'` for alignment tracks. The worker reads the `MM` and `ML` tags (and the draft names `Mm` and `Ml`). Each called base takes the color of its code, and a 14 px strip under the coverage shows the share of called bases at or above the cutoff.
- `modThreshold` (0.1 to 0.9, default 0.5) and `modCode` (`'m'`, `'h'`, `'a'` or `'other'`). Both redraw without a fetch.
- Two detail sections: the coverage detail lists the called bases of a column, and the read detail lists the calls of a read.
- Five tokens, `--ak-mod-m`, `--ak-mod-h`, `--ak-mod-a`, `--ak-mod-other` and `--ak-mod-low`, in light and dark themes.
- Each alignment fetch reads at most 4,000,000 base modification calls, divided among the regions.
- Multi-signal tracks: a `signal` track takes `sources`, 1 to 64 BigWig or bedGraph files, each with `url`, `file` or `text`, and optional `index`, `format`, `name` and `color`. `layout` is `'overlay'`, `'stacked'` or `'heatmap'`, and `scale` is `'shared'` or `'each'`. Both redraw without a fetch.
- Eight tokens, `--ak-series-1` to `--ak-series-8`, in light and dark themes, and `Colors.series`.
- The tip names each source with its value, and Enter on a focused track reads the sources at the center of the active region.
- A source that fails to open or read fails alone: the other sources draw, the track fires one `error` event per failed source and per open, and a chip reads `1 source not loaded` with a `Retry failed sources` row in the track menu.
- `FetchGate` and `OpenOptions.gate` in `formats.js`: a gate holds at most 6 requests in flight per origin and serves waiters in order. `Painter.pixels` draws raw RGBA rows, which the heatmap uses.
- `genome-browser import` converts a JBrowse 2 `MultiQuantitativeTrack` to a track with `sources`, and `genome-browser check --config` probes the URL of each source.
- Structural variant arcs: a variant track draws breakend pairs and BEDPE rows as arcs in a band on top of its marks. One arc draws per join, at most 500 per region and longest first, in the 4 variant tokens by class, at 1.5 px (3 px selected) and dashed for IMPRECISE. Ends too far away, or on another contig, draw a stub with the mate label. `CIPOS` and `CIEND` draw as bars.
- `arcs` (`'on'` or `'off'`) on variant tracks: unset joins breakend pairs and BEDPE rows, `'on'` adds `<DEL>`, `<DUP>` and `<INV>` records and shows the band always, `'off'` shows no band. The menu row `Arcs` sets it, `arcs` is a state key, and `tracks[0].arcs: "x" is not 'on' or 'off'` reports a wrong value. The default height of a variant track is 70 px (88 large) with `arcs: 'on'` or a BEDPE file. A track under 34 px has no band.
- BEDPE: `.bedpe`, `.bedpe.gz` and `.bedpe.bgz` open as variant tracks, whole or with a `.tbi` or `.csi` from `tabix -p bed`, which finds a row by anchor 1. A mirrored file finds it by either anchor; the reference gives the awk recipe. `BedpeReader` in `formats.js` returns one record per row with an anchor in the window. `bedpeBad` reports rows that cannot be read once per track.
- The VCF reader keeps the SV fields: `VcfRecord.mate` gains `lead` and `right` (`Mate.lead`, `Mate.right`), and `VcfRecord.sv` holds `SVTYPE`, `END`, `SVLEN`, `CIPOS`, `CIEND`, `MATEID`, `EVENT`, `IMPRECISE`, single breakends and, for BEDPE, both anchors. The types `Mate`, `Sv` and `Anchor` are exported from `formats.js`.
- `Painter.curve` on the canvas and SVG painters, `Hit.i`, `DrawOpts.band`, `Drawn.arcs` and a `hits` argument of `readout`. The detail panel adds `Join`, `Strands`, `Breakend`, `This anchor` and `Other anchor`, `]` and `[` reach a record whose arc shows, and the legend adds `DEL arc`, `DUP arc`, `INV arc`, `BND arc` and `BEDPE pair` with 3 notes.
- `genome-browser import` maps a JBrowse 2 `BedpeAdapter` and an arc display to a BEDPE track with `arcs: 'on'`, and `genome-browser check` reads BEDPE files as text formats.
- Sample genotypes: `genotypes: true` on a VCF track draws the calls of its samples as a matrix under the marks strip, one row per sample and one cell per call at its genomic position. The `GT` field gives 6 classes (no call, hom ref, het ref/alt, hom alt, het alt/alt, partial call), and the 5 called classes draw in the tokens `--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed` and `--ak-gt-part`, in light and dark themes and in `Colors.gt`. The default track height is 160 px taller.
- `sampleHeight` (`'auto'`, 8, 4 or 1 px per row) and `genotypes` are state keys. The matrix scrolls by wheel, Up, Down, PageUp, PageDown, Home and End on a focused track, and by a touch scrollbar. 978 rows fit a 1,000 px track at 1 px.
- `genotypeView(id, { sort, filter })` sorts the rows by file order, name or the call at the selected variant, and filters them by a name substring. The key `s` cycles the sort, and the variant menu has the rows `Genotypes`, `Sample height`, `Sort samples` and `Filter samples`. Sample names, the filter, the sort and the row position stay in memory: no state, link, session file, event, message or console line holds them.
- The pointer readout names the sample, the call class and the variant under the pointer. A click on a cell selects the variant, puts the row cursor on the sample and opens a detail section `Sample <name>` with its FORMAT fields and their `##FORMAT` descriptions. `VcfHeader.format` holds the `##FORMAT` lines.
- Limits: 16,777,216 cells per track across regions (the active region first), 5,000 records per region (above it the track turns to density), 200,000 rects in an SVG, 100 characters of filter.
- Three messages: `gtCap` (a region lost its rows to the cell cap), `gtNone` (`genotypes` on a file with no sample columns) and `gtSvg` (an SVG export left the rows out; PNG keeps them).
- `genome-browser check` reads the header of a VCF track with `genotypes: true` and prints its sample count and whether a `GT` line exists, and `genome-browser import` maps a JBrowse 2 genotype display to `genotypes: true`.
- Split view: `GenomeBrowser.openMate()` opens the far end of the variant in the detail as a region right of the detail's region, 1,000 bp wide or wider, and the detail panel has an `Open mate` button for it. It refuses through 7 messages, each a 3-part `Msg`: `splitNone`, `splitFull`, `splitSingle`, `splitContig`, `splitShown`, `splitNarrow` and `splitLong`. A refusal throws from `openMate()` and writes the status line from the button.
- Joins: with 2 or more regions, one curve joins the 2 ends of a variant key that sit in 2 columns, in place of 2 stubs. Up to 500 joins draw per track, and a click on either end opens the detail. The footer counts the rest.
- Read links: with 2 or more regions, an alignment track draws up to 500 lines from a read to its mate or to an `SA:Z` segment in another column, in `--ak-muted`. `mateLinks: false` turns them off, and the track menu check `Link reads across regions` sets it. The legend adds `mate link` and `split read link`. Joins and read links draw in the PNG and SVG figure.
- `saCut`: the truncation chip for a window with more than 4,096 SA segments. The state holds 35 keys.

### Changed

- Browser sessions keep the active reference and pending local files. Missing indexes surface at startup. Vue clears the handle when the browser closes.
- The importer protects its input, and prep stages outputs and accepts `--chrom-sizes`. Check reports missing assembly lengths.
- Cohort loads reject blank depths and preserve the previous variants on failure. The alignment viewer reuses row lookups and the coverage view reuses proportional offsets.
- Synteny resolves mixed CIGAR operations and bounds PAF reads. The R binding rejects a second Stockholm alignment.

- `@nuin/genome-browser`: release 3f takes `element.js` from 85,640 to 90,961 gzip bytes (+5,321) and `browser-worker.js` from 37,127 to 37,978 (+851). The rows of the 5 entries, the worker and `host-*.js` in `size-budget.json` rise to the next KiB. No entry passes 94,208 and the worker stays under 40,960.
- `@nuin/genome-browser`: the ESM files ship with full esbuild minify, as `genome-browser.global.js` did already. Classes, functions and local variables have short names. A stack trace through `node_modules` shows frames like `t.showDetail`. The `/react` component sets `displayName`, so React DevTools shows `GenomeBrowser`. Exports, methods, property keys and `<msa-browser>` keep their names. `element.js` goes from 90,372 to 85,640 gzip bytes (-4,732). `browser-worker.js` goes from 39,032 to 37,127. Ten rows of `size-budget.json` fall to the next KiB above their size.
- `@nuin/genome-browser`: the 64 MiB cap message reads `byte cap for tables read whole` (it read `for assembly tables`), since `trackMeta` shares the reader with the chromSizes, alias and cytoband tables. Release 3a takes `element.js` from 76,790 to 81,459 gzip bytes (+4,669), and 5 size rows in `size-budget.json` rise.
- `@nuin/genome-browser`: a track with none or several of `url`, `file`, `text` and `sources` is refused with `A track needs exactly one of url, file, text or sources`.
- `@nuin/genome-browser`: `exportSvg()` throws for a heatmap of more than 200,000 cells.
- `@nuin/genome-browser`: release 3c takes `element.js` from 85,232 to 91,860 gzip bytes (+6,628) and `browser-worker.js` from 34,779 to 36,281. The rows of the 5 entries, the worker, `jbrowse.js` and `cli.js` in `size-budget.json` rise to the next KiB; no entry passes its cap.
- `@nuin/genome-browser`: coloring by base modifications has a lower memory peak. The worker writes calls into typed arrays, so a 4,000,000-call fetch no longer builds three JS arrays of that length first.
- `@nuin/genome-browser`: an open track menu updates when its sources fail or recover. The Sources rows, the Retry row and the Height field show the new state, and focus stays on the control in use.
- `@nuin/genome-browser`: the track selector, the track menu, the export, share, highlight and shortcut dialogs and the detail panel load on first open by dynamic import, one file from the folder of the entry file (the menu and the dialogs also load a second small file). A click opens a panel once its file arrives. A panel file that fails to load fires one `error` event with code `http`, shows `<Panel> could not load. Reload the page to try again.` under the locus field, and stays failed until a page reload. `element.js` goes from 92,117 to 80,548 gzip bytes. `script-src` must allow the package's own origin for the files of these panels.

## 0.8.0 (2026-12-15)

### Breaking: `@nuin/msa-canvas`

- The 17 deprecated genome and synteny exports of `@nuin/msa-canvas` are removed, as 0.7.0 announced. Each has a replacement in the package that holds the code. The global names (`MsaGenome`, `MsaSynteny`) and the element names (`<msa-genome>`, `<msa-synteny>`) do not change.

| Removed in `@nuin/msa-canvas` | Use instead |
|---|---|
| `@nuin/msa-canvas/genome` | `@nuin/genome-canvas` |
| `@nuin/msa-canvas/genome/react` | `@nuin/genome-canvas/react` |
| `@nuin/msa-canvas/genome/svelte` | `@nuin/genome-canvas/svelte` |
| `@nuin/msa-canvas/genome/vue` | `@nuin/genome-canvas/vue` |
| `@nuin/msa-canvas/genome/element` | `@nuin/genome-canvas/element` |
| `@nuin/msa-canvas/svelte/GenomeViewer.svelte` | `@nuin/genome-canvas/svelte/GenomeViewer.svelte` |
| `@nuin/msa-canvas/genome-worker.js` | `@nuin/genome-canvas/genome-worker.js` |
| `@nuin/msa-canvas/msa-genome.global.js` | `@nuin/genome-canvas/genome-canvas.global.js` |
| `@nuin/msa-canvas/synteny` | `@nuin/synteny-canvas` |
| `@nuin/msa-canvas/synteny/react` | `@nuin/synteny-canvas/react` |
| `@nuin/msa-canvas/synteny/svelte` | `@nuin/synteny-canvas/svelte` |
| `@nuin/msa-canvas/synteny/vue` | `@nuin/synteny-canvas/vue` |
| `@nuin/msa-canvas/synteny/element` | `@nuin/synteny-canvas/element` |
| `@nuin/msa-canvas/synteny/msa` | `@nuin/synteny-canvas/msa` |
| `@nuin/msa-canvas/svelte/SyntenyViewer.svelte` | none; use the `syntenyViewer` action of `@nuin/synteny-canvas/svelte` |
| `@nuin/msa-canvas/synteny-worker.js` | `@nuin/synteny-canvas/synteny-worker.js` |
| `@nuin/msa-canvas/msa-synteny.global.js` | `@nuin/synteny-canvas/synteny-canvas.global.js` |

- `msa-canvas synteny prep` is removed. It prints one line on stderr that names the new command and exits 1: `npx synteny-canvas prep <in.paf[.gz]> -o <out.syn>`. The `.syn` bytes of the new command are the ones the old command wrote.

### Added: `@nuin/genome-browser`

- Ideogram: `assembly.cytobands` takes a UCSC `cytoBand.txt` or `cytoBandIdeo.txt` (URL or `File`, plain or gzip). The overview row draws the contig's bands, the centromere as a pinch and the view lens as an outline over them. The 3 tokens `--ak-band`, `--ak-band-acen` and `--ak-band-var` are in the browser stylesheet only. Rows on a contig the assembly lacks are dropped, the first bad row is reported once, and a file that cannot be read gives an `error` event with `trackId` `cytobands`. `fromJBrowseConfig` maps a `CytobandAdapter` with a file location to the option.
- Overview row: a press and release centers the region on the contig position, a drag of 3 px or more zooms to that range, and the footer shows the position and band under the pointer, such as `chr17:43,100,000 q21.31`. The pointer over this row draws no hover line, and the footer gives the contig position under the pointer.
- Regions side by side: up to 8 columns, each with its own header, overview row, ruler and zoom. `BRCA1 BRCA2 chr13:32,315,508-32,400,268` in the locus field, `config.locus`, `goTo` or the `locus` prop of a wrapper opens 3 regions. `setLocus` takes loci and names a shown track holds; `goTo`, the field and `config.locus` also read the name index. The first value of the `locus` prop goes through `config.locus`, which reads the name index; later values go through `setLocus`, which does not. A name with spaces goes in double quotes.
- API: `getLoci()`, `setLoci(list)` and the `loci` event. The wrappers add `onLoci` (React, Svelte), the `loci` event (Vue) and `browser-loci` (`<msa-browser>`). `getLocus()` and the `locus` event follow the first region, so a listener written for one region sees what it saw before.
- Active region, `,` and `.` to move it, `Open beside` in the detail panel, close and `Show only this region` in each header, one value range per track across its columns, and one query budget split across the columns of an alignment track.
- Limits: at most 8 regions, 100 px per column and 2,400 characters of locus text. Refusals are plain text lines such as `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.`
- State and links keep `v: 1`. `locus` holds every region as coordinates, and the new track option `groupContig` keeps the contig of an allele grouping. A state with 1 region is what 0.7.0 writes. A 0.7.0 build that opens a link with several regions keeps its tracks and highlights when the locus text is at most 500 characters.
- With 1 region the browser looks and behaves as 0.7.0, except for the ideogram when cytobands are set, the click, drag and hover of the overview row, the `,` and `.` row of the shortcuts sheet and `Open beside`.
- A feature track keeps the packed rows of each of its last 8 contigs in the worker, so a track back on one of them keeps that contig's rows. 0.7.0 repacked on every contig change. Reads still pack on every fetch.
- SVG and PNG exports draw every region with its header, overview row and ruler.

### Changed: `@nuin/genome-browser`

- The ESM files (`index.js`, the 4 wrappers, `formats.js`, `jbrowse.js` and `browser-worker.js`) ship without whitespace and comments. Names stay as in the source. `element.js` with its chunks drops from 95,226 to 77,996 gzip bytes, and `browser-worker.js` from 39,221 to 33,221.

### Fixed: `@nuin/genome-browser`

- Regions are refused when their locus text would pass 2,400 characters. The locus field, `setLoci`, `Open beside` and a move to another contig at 2 or more regions show a plain text line and change nothing. Each region is measured at its widest text, with start and end at the contig length, so a later pan or zoom cannot push the link past the cap. Before, 8 regions on long contig names wrote a state that `setState` rejected and a link that the page dropped.
- An allele grouping keeps its contig while a `config.locus` name resolves. Before, the grouping lost its contig at start-up.
- A move by coordinates clears the name that `goTo` or a pick set on that region. Before, the name stayed in the region header once a second region opened. Pan and zoom keep it.
- A name picked from the list in a field of several tokens opens the picked copy of a repeated name. The pick is tied to the token text and its rank among equal tokens, so editing another token keeps it and a changed token opens by name. Before, the first copy always opened.
- Feature density and junction arcs scale to the maximum over all columns of a track, as signal, coverage and variant density do. A column that is still loading adds nothing to the maximum, and 1 column draws as before.
- Enter in a field of several tokens keeps an open name list, as it does in a field of 1 token.
- A picked name with a double quote beside other names shows a refusal line and leaves the field as it was. The same name opens alone.
- A cytoband file with no row on a contig of the assembly gives an `error` event with `trackId` `cytobands` and a fix, where before the overview row drew a plain bar without a message.
- The centromere ends of the ideogram stay round when the acen rows are under 1 px wide, and the corner wedges draw only at an end that needs one. Before, the ends drew square at that width and the wedges drew at every end. At 1 region too, the corner wedge at each stained outer end now follows the arc of the end, so its shape changes by at most 0.27 px.
- The ideogram caches its band runs per contig length and column width, 16 keys per contig. With 1,000,000 rows and 8 columns a paint walked every band, 71 to 89 ms; the 8-region pan p95 with 1,000,000 rows is 9.6 ms.
- The selected item's extent bar draws only on the ruler of the item's contig. 0.7.0 drew it at that item's coordinates on any contig.

## 0.7.0 (2026-12-08)

### Changes that can affect existing code

- Four packages now release together at one version: `@nuin/msa-canvas`, `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `@nuin/genome-browser`. The last three are npm only, have no runtime dependencies and do not depend on `@nuin/msa-canvas`.
- `@nuin/msa-canvas/genome`, `/genome/react`, `/genome/svelte`, `/genome/vue`, `/genome/element`, `/svelte/GenomeViewer.svelte`, `/genome-worker.js` and `msa-genome.global.js` are deprecated. Replacements: `@nuin/genome-canvas`, `/react`, `/svelte`, `/vue`, `/element`, `/svelte/GenomeViewer.svelte`, `/genome-worker.js` and `genome-canvas.global.js`.
- `@nuin/msa-canvas/synteny`, `/synteny/react`, `/synteny/svelte`, `/synteny/vue`, `/synteny/element`, `/synteny/msa`, `/svelte/SyntenyViewer.svelte`, `/synteny-worker.js` and `msa-synteny.global.js` are deprecated. Replacements: `@nuin/synteny-canvas`, `/react`, `/svelte`, `/vue`, `/element`, `/msa`, `/synteny-worker.js` and `synteny-canvas.global.js`. The Svelte component has no counterpart; use the `syntenyViewer` action.
- The deprecated paths work unchanged in 0.7.0 and are removed in 0.8.0. Their exports carry `@deprecated` JSDoc that names the new package. The global names (`MsaGenome`, `MsaSynteny`) and the element names (`<msa-genome>`, `<msa-synteny>`) do not change.
- `msa-canvas synteny prep` prints a deprecation line on stderr and otherwise works as before. `npx synteny-canvas prep` writes the same `.syn` bytes.
- `openBlock` takes any object with a `setAlignment(alignment)` method as its third argument (the `BlockTarget` type) in place of an `AlignmentViewer`. An `AlignmentViewer` still fits.

### Added: `@nuin/genome-browser`

- A new npm-only package at the lockstep version, with no runtime dependencies and no dependency on the other packages. It is a linear genome browser: ruler, locus box, pan and zoom, stacked tracks and a detail panel for FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph and BAM. Track types and index URLs are inferred from file names. Files are read by byte range in one module worker per browser.
- Entries `.`, `./react`, `./svelte`, `./svelte/GenomeBrowser.svelte`, `./vue`, `./element` (`<msa-browser>`), `./formats`, `./browser-worker.js`, `./style.css` and the script-tag bundle `genome-browser.global.js` (global `MsaBrowser`). `./formats` exports the readers `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader` and `GffReader`.
- Eight error codes, each with a fix that holds a command: `cors`, `no-range`, `redirect`, `no-index`, `too-large`, `contig`, `format`, `http`.
- `hash` is off by default. `hash: true` writes the view to the page address under the `gb` key, one browser per page, and the hash holds no URL or file name. `setLocus` accepts the name or ID of a loaded feature.
- `src/tokens.json` is the one source of the family `--ak-*` tokens. `npm run sync:tokens` writes it into `src/style.css` and `src/browser/style.css`.
- `tailwindcss` and `@tailwindcss/cli`, both `4.3.5`, are root dev dependencies and run at build time only. The package ships static CSS.
- `size: 'large'` and `setSize(size)`: 12 to 19 px text, 32 px controls, a 184 px label column, default track heights 1.25 times the compact ones (30, 88, 245, 72 and 50 px) and a two-line footer legend. Canvas labels and base letters follow the text sizes. The default `compact` keeps the look of the UI spec, coarse pointers keep 44 px controls in both sizes, and the size is not part of the state.
- The footer legend lists fixed keys for each track type and display mode, so panning and loading leave its items and their swatches in place. The pointer position keeps the width of the longest position of the contig in view.
- Demo at `/examples/browser/` (synthetic data), `npm run benchmark:genome-browser` and its gate results in `docs/performance.md`. The demo uses `size: 'large'` and fills the window: a 48 px header that wraps below 480 px, and a Sample A track that takes the height the other tracks leave, again on each window resize.
- Reference: `docs/reference/genome-browser.md`. Similarity screening against igv.js, jbrowse-components and seven `@gmod` readers: `docs/source-similarity-audit.md`.
- The command `genome-browser` (`bin`, Node 22, no dependencies): `genome-browser prep` sorts GFF3, GTF, BED, bedGraph and VCF files, writes BGZF with TBI or CSI indexes, a gene-name index and `browser.json`; `genome-browser check` tests byte ranges, CORS headers, transfer encoding, file format and index files on a host; `genome-browser import` converts a JBrowse 2 `config.json` and lists each skipped part. Every error has what, why and a fix to copy. See [Genome browser command line](docs/reference/genome-browser-cli.md).
- Release 2a gates: `npm run benchmark:genome-browser` times `prep` on a seeded 1,000,000-line GFF3 (7.6 s, limit 20 s), the name search on 1,000,000 names (first exact search 2 requests and 88.7 KB, first prefix search 2 requests and 88.7 KB, second exact search 1 request, last keystroke to rows 164.3 ms) and a 6-frame sequence track pan (p95 9.7 and 9.4 ms). The `cli.js` size row is 25,600 bytes. Results and the Aislop warning list are in `docs/performance.md`.
- Name search: the `names` option takes the index that `prep` writes. The locus field is a combobox with a name list, `search(query, limit)` returns hits, and `goTo(text)` moves the view to a locus, a loaded feature or an indexed name. `config.locus` may be a name.
- The `./jbrowse` entry exports `fromJBrowseConfig`, `orderConfig` and `SKIP`. It uses no DOM or Node API.
- Highlights: the `highlights` option, `getHighlights()` and `setHighlights(list)`, Shift+drag on the ruler, the `h` key, a popover, a Highlights panel, and `"highlights"` in the state, the link and the exports. A state without the key keeps the config highlights at start-up, and `setState` replaces the whole view state.
- Translation: the `frames` option (3 or 6) of a sequence track draws codon rows with start and stop blocks and the tokens `--ak-codon-start` and `--ak-codon-stop`.
- With `worker: false` the track host loads by dynamic import, one extra file on first use. The entries that run a worker no longer carry it.
- The reads track draws quiet by default, with shared changes marked and the reads groupable by allele. New options: `colorBy` values `firstOfPair`, `pairs` and `tag`, `colorTag`, `group`, `groupKind`, `groupBy`, `groupTag`, `pairs`, `quality`, `junctions`, `readHeight`, `filterTag`, `insertMin` and `insertMax`. Read rows fill the track under `readHeight: 'auto'` (the default), and 10, 4 and 1 fix the height. The `g` key groups at the nearest shared change. Pairs, SAM tag colors and groups, base quality shading and RNA-seq junction arcs join the menu, and the legend names shared change, single-read change, the pair colors, tag values and junction strands, and the junction keys follow the fetched window.
- Release 1 reads behavior that changed, because the package has not been published: (1) The reads track draws quiet when no `colorBy` is set; `colorBy: 'strand'` keeps the strand tints. (2) The pointed 3' end is a 1.5 px cap. (3) `Coverage.shared` replaces `Coverage.allele`: a bit mask for a change in 3 or more reads and 10% or more of the reads that span the column. (4) Coverage stacks base colors only at shared columns. (5) Coverage costs 29 bytes per base, up from 21, and `READS_MAX` stays at 1 Mb. (6) Old links and states keep working: new keys are optional, and an unknown value is dropped with the existing `badKey` report.
- The first publish of `@nuin/genome-browser`, `@nuin/genome-canvas` and `@nuin/synteny-canvas` is manual; see `docs/RELEASE.md`. `release.yml` publishes all four packages after that.

### Changed: `@nuin/msa-canvas`, `@nuin/genome-canvas` and `@nuin/synteny-canvas`

- The light theme `--ak-warn` is `#8a5200`, darker than the earlier `#b96f00`. The dark theme value `#f0b04a` is unchanged.

### Changed: `@nuin/genome-canvas` and the deprecated `@nuin/msa-canvas/genome`

- Tabix lookups try the exact contig name first, and CSI indexes without tabix header data parse.
- A symbolic VCF record without END ends at POS + |SVLEN| for DEL, DUP, INV and CNV, taken from SVTYPE or else the ALT tag. A `<DUP>` at POS 8000 with SVLEN 600 now covers 8000 to 8600, one base more than before. Insertions and other symbolic records keep the REF length.
- A BGZF block whose ISIZE is above 65536 is rejected as corrupt.
- CSI indexes of depth 6, which `samtools index -c` writes for references above 512 Mb, now give the correct bins past 512 Mb. A CSI with min_shift outside 0 to 31 or depth outside 0 to 10 is rejected.

### Added

- `@nuin/genome-canvas` and `@nuin/synteny-canvas`, with the entries `.`, `./react`, `./svelte`, `./vue`, `./element`, a worker, a script-tag bundle and `./style.css` each. `@nuin/genome-canvas` also has `./svelte/GenomeViewer.svelte`; `@nuin/synteny-canvas` has `./msa` and the `synteny-canvas prep` command, and lists `@nuin/msa-canvas` as an optional peer. Each `style.css` holds the shared tokens and that view's rules only.
- `npm run build:packages`, gzip budgets per package in `packages/*/size-budget.json`, and `scripts/check-packages.mjs`, which installs each packed tarball alone into a consumer.
- `@nuin/msa-canvas/synteny`: a synteny atlas that draws minimap2 or wfmash PAF, or a prepared `.syn` file, as ribbons between a target contig and its query contigs, with a minimap, a %ID strip, a dot plot, BED tracks, flipping, filters, a URL hash and SVG, PNG and PAF export. Parsing and range reads run in a persistent worker. No runtime dependency. See [Synteny atlas](docs/reference/synteny.md).
- `msa-canvas synteny prep` writes a `.syn` file from a PAF, and `@nuin/msa-canvas/synteny/msa` opens a record as a two-row alignment from FASTA and `.fai` files.
- React, Svelte, Vue and custom element wrappers (`./synteny/react`, `./synteny/svelte`, `./synteny/vue`, `./synteny/element`) and the `msa-synteny.global.js` bundle.
- A synthetic demo at `/examples/synteny/`, `npm run benchmark:synteny` and its measurements in `docs/performance.md`, which lists the 16 ms frame target as missed.
- `@nuin/msa-canvas/genome`: a virtualized samples by exons matrix of mosdepth depth and joint-VCF genotypes. Gene, sample and cohort strips, depth and genotype modes, sorting, filtering, pinning, TSV and PNG export. Reads mosdepth regions and thresholds files, a wide TSV, GTF or GFF3, PED, and a VCF.gz by tabix or CSI byte range, in a persistent worker, with no runtime dependency. Wrappers: `./genome/react`, `./genome/svelte`, `./svelte/GenomeViewer.svelte`, `./genome/vue`, `./genome/element` (`<msa-genome>`). Script-tag bundle `msa-genome.global.js` (global `MsaGenome`, worker inlined) and `genome-worker.js`. Demo at `/examples/genome/`, `npm run benchmark:genome`, measurements in `docs/performance.md`. See [Genome view](docs/reference/genome.md).
- `buildTree()` and a **Tree** toolbar button build a neighbor-joining guide tree from p-distances over every row, in the worker, up to 1,000 rows. The tree goes through `setTree`, so rows sort by it.
- `neighborJoiningTree`, `neighborJoining`, `pDistances`, `MAX_NJ_ROWS` and the `NjTree` type.
- The **Tree** button is an on/off toggle next to **Text**. The first press builds the tree; later presses hide and show the tree column. The pinned reference draws its leaf in the reference row. **Tree view** sits next to it as an on/off button for the full-size tree, which covers the whole viewer.
- A full-size tree view: a **Tree view** button, `openTreeView(column?)` and `closeTreeView()`. It shows every leaf with the residue at a chosen alignment column, and a branch click selects the clade.

### Changed

- `.syn` output is byte-identical only under the same Node major version. Node 26 ships a different zlib than Node 22 and 24, so the gzip bytes differ while the decompressed sections and index match. The demo `pair.syn` is now written with Node 22, the CI version. On other Node versions its test compares the decompressed contents.
- The synteny atlas draws level-of-detail bins once a window holds more than 2 entries per pixel of track width (`ribbonsPerPx`) instead of 20,000 entries, batches ribbons by style above 2,000 (`batchAbove`), and repaints the minimap, strip and dot plot only when their inputs change. `detail: 'full'` keeps the 20,000 cap. The bin readout now counts the records in the drawn bins, not in the whole file. At 20,000 ribbons in the 500,000-record benchmark the headed frame interval p95 went from 58 ms to 9 ms.

### Security

- The genome view sends `fetchInit` only to the page origin and to origins in `allowOrigins`, with `redirect: 'error'`, so credentials do not follow a redirect to another host. A string starting with `//` is rejected. The genome view makes no network request except for URLs the caller passes.

## 0.6.0 (2026-11-24)

### Changes that can affect existing code

- Alphabet detection uses one rule everywhere: nucleotide when at least 90% of non-gap residues are A, C, G, T, U or N. DNA with more than 10% IUPAC ambiguity codes is now detected as protein. Pass `alphabet` to `parseAlignment` to keep the old result.
- `VariantClass` gains `startstop` for `start_lost` and `stop_lost`. Code that switches over every class needs a new case.
- `viewport` fires only when the visible range or row count changes. `mountViewer` skips `setOptions` when the new options object equals the last one.
- `replace()` and `setAlignment()` emit `selection` when they clear a selection.
- `fromPavi` includes coding and noncoding variants, with genomic context and evidence fields. Callers that expected coding variants only get more annotations.
- The theme button is named Dark theme. Inspector tabs are a tablist and use `aria-selected`.
- Exports use the `default` condition. `require()` works on Node 22.12 and later.

### Added

- A collapsible variant-card strip with bounded paging, shared navigation and filters, and details for unmapped variants. `visibility.variantCards` turns it on or off.
- `updateAnnotations(list)` replaces annotations by existing ID in one step. It keeps selection, filters and card focus, also inside a shadow root.
- The Position inspector shows amino-acid names and chemical classes, supplied variant metadata, and a paged list of visible residues and positions.
- `<msa-canvas>` custom element (`./element`). Its events carry an `msa-` prefix.
- Vue 3 wrapper (`./vue`). `vue` is an optional peer dependency.
- Script-tag bundle `dist/msa-canvas.global.js` (global `MsaCanvas`) with the worker inlined, plus `dist/style.inline.css` with fonts as data URLs.
- `workerUrl` accepts a string, a `URL` or a function that returns a `Worker`.
- Wire format version 1: `toJson`, `fromJson`, `fillTemplate`, `escapeJson`, `WIRE_FORMAT`, `WIRE_VERSION` and `WIRE_PLACEHOLDER`, and `MsaCanvas.mountWire` in the bundle.
- Package exports `./wire.schema.json`, `./view-state.schema.json` and `./template.html`. The template is one self-contained page with a single JSON payload placeholder.
- `msa-canvas <file> -o view.html` command, with `--config`, `--state`, `--theme`, `--height` and `--json`.
- Python package `msa_canvas` (`python/`) with `to_wire`, `to_html` and an anywidget `MSAWidget`. R htmlwidgets package `msacanvas` (`r/msacanvas`). Neither is in the npm archive or published by the release workflow.
- `theme: 'auto'` follows `prefers-color-scheme`.
- The tools bar has labelled groups, with rarely used controls behind More. New `--ak-*` tokens cover type sizes, radius, mono font, danger, warning, scrollbar and shadow.
- `getVariableColumns({ limit: Infinity })` and `variableColumns` with `limit: Infinity` list every variable column.
- Annotation import matches Stockholm `NAME/START-END` row names and warns when a name matches more than one row.

### Fixed

- Tree leaves match the first word of a row name, so FASTA headers with a description match.
- The regex guard rejects a repeated group that holds a repeat at any depth. Such patterns froze main-thread search.
- `~` is a gap in FASTA, Stockholm, CLUSTAL and PIR.
- Parsers load more than about 120,000 rows. Warning line numbers stay correct when a file starts with blank lines.
- A React parent that passed inline `options` and set state in `onViewportChange` no longer loops.
- An alphabet switch keeps the view state. A superseded failed load resets `loading`.
- `setOptions` validates every field before it applies any, and emits `error` on a bad value.
- Overview and label-resize drags end on `pointercancel`.
- PNG export checks 16,384 px per side and 32,000,000 px area before it builds the figure. Before, it failed after building a large SVG.
- SVG and PNG export follow the reverse-complement view and per-row strand flags.
- `escapeXml` drops XML-illegal control characters, which broke SVG output.
- Glyphs stay sharp at a fractional `devicePixelRatio`. Re-registering a color scheme redraws its colors.
- GFF3 export names the reason when it skips an annotation without a row.
- The alignment stays scrollable when cards and annotation tracks exceed the viewer height.
- Dark-theme input placeholders and headings have readable contrast.

### Accessibility

- Residue letters use dark or white ink per fill, so every built-in palette entry reaches 4.5:1 contrast.
- Focus rings on the grid and the reference label are no longer clipped.
- Forced-colors mode shows pressed and selected states. Reduced-motion mode stops transitions.
- A layout for widths under 480px. Larger touch targets on coarse pointers.
- Visible labels match accessible names. Toggle buttons carry `aria-pressed`.
- Menus open, close and select inside a shadow root.

### Packaging and documentation

- Declarations resolve under TypeScript `moduleResolution` `node16` and `bundler`.
- The build prints a size table and checks each entry against a gzip budget.
- New pages: quick start, functions and types, architecture, wire format, other languages and CONTRIBUTING. `npm run docs:api` builds a TypeDoc reference.
- `docs/reference/frameworks.md` covers Vue, Solid, Angular, Preact, Next.js, Astro, SvelteKit, CDN use, worker setup per bundler and CSP.
- CI enforces coverage minimums of 90% statements, 85% branches, 90% functions and 95% lines.
- A release sets the version in four binding files as well; see `docs/RELEASE.md`.

## 0.5.2 (2026-11-18)

- Publish the accessibility, safety and validation improvements prepared in 0.5.1.
- Use Ubuntu's official HTTPS archives for browser dependencies in CI and release jobs, avoiding the slow regional mirror that prevented the 0.5.1 release from reaching npm and JSR. The existing 0.5.1 source tag is preserved.

## 0.5.1 (2026-11-18)

- Expose the active alignment cell to assistive technology with sequence, column, residue and sequence-position details. Clear stale accessible data when an alignment is removed, keep multiple viewers independent, and follow the visible column after scrolling without a selection.
- Improve control contrast, resize-control semantics, inspector keyboard access and text-view accessibility. Wrap inspector tabs so every tab remains reachable at desktop and narrow widths.
- Avoid repeated residue scans and accessibility DOM replacement when the active cell is unchanged; update sequence coordinates incrementally during panning.
- Harden inspector SVG content handling and remove unused internal code without changing public package exports.
- Add Chromium/WebKit accessibility and packed React/Svelte browser tests, plus package and quality checks to pull-request and release CI.
- Record repeatable browser startup, scrolling, memory and disposal measurements, and refresh release and user documentation.

Validation: 499 unit tests and 60 Chromium/WebKit cases pass locally; TypeScript/Svelte, builds, packed consumers, Knip, Deno dry run and Aislop pass. Browser performance targets pass on the recorded machine; see `docs/performance.md` for methods and limits. Native spoken screen-reader testing is deferred and is not claimed as verified.

## 0.5.0 (2026-10-30)

- Add a text view and a labeled full screen button.
- Show hints on icon-only buttons and center the inspector crosshair.

## 0.4.0 (2026-10-29)

Added:

- Variant model, protein HGVS parser and `variantsToAnnotations`.
- Variant track, variant navigation and `addVariants` on the viewer.
- Variant outline colors in exports and a consequence legend in the Colors tab.
- Zenodo citation.

Changed:

- Split the README developer reference into `docs/reference`.
- Harden inspector rendering and clean up diagnostics.

Fixed:

- Variant review findings: residue offsets for HGVS, bounded lanes, metadata-only variants, display-order navigation.

## 0.3.0 (2026-10-28)

Added:

- PHYLIP, NEXUS, MSF and PIR input, CLUSTAL, Stockholm, PHYLIP and NEXUS export, and paste loading.
- Annotation import from GFF3, BED, GenBank, EMBL and UniProt JSON.
- Annotation export (GFF3, TSV, JSON) and UniProt JSON file open.
- Regex, IUPAC and PROSITE motif search with a hit list. The search runs in the worker with a hard timeout.
- Custom track API, entropy and information tracks, and Stockholm GC/GR tracks.
- Hidden, removable and reorderable rows, collapsible row groups and a Newick tree panel.
- Non-destructive column masking, applied to every export. View state and links carry the motif search.
- Reverse-complement view and per-row strand flags.
- Persistent column marks, and colorblind-safe and high-contrast palettes.
- Consensus and color thresholds, percent-identity and BLOSUM62 schemes, extra sort keys, and identity and coverage filters.
- Column summary statistics, a variable-column table and a Summary tab that follows the selected block.
- Residue and annotation tooltips with `hover` and `cellclick` events.
- Parser warnings panel and programmatic data accessors.
- Reference-relative ruler and residue go-to.
- Dots-for-matches display mode.
- Drag-to-pan, click-to-clear and the alphabet guard.

Changed:

- Split `viewer.ts` into `src/viewer` modules.
- Make exported row names unique, default NEXUS missing to `?`, require a `*` terminator for PIR detection.
- Repair invalid residues in Stockholm and CLUSTAL, and drop the `name-truncated` warning.
- Run summary requests independently and retry failures.
- Honor dynamic color schemes in figure export, consensus track, overview and legend.

Fixed:

- Reverse-complement visible range, column scroll, identity shading and annotation sort refresh.
- Protein FASTA orientation, Position tab letters and the reverse ruler numbering cache.
- GFF3 export for repeated and `#`-prefixed row names.
- Annotation seqid matching for described FASTA headers and track-prefixed seqids.
- Motif search cost bounds and search state handling.
- Track copy, `setOptions` validation order, GR row fallback and track area height.
- Go-to width, ruler label overlap and the bare `#ruler` anchor.
- Tooltip hover state after hide and after scroll.
- Legend class color validation and escaping in the Colors tab.
- Gap-based hiding when manual ranges cover the rest, hidden search hit flags and `showColumns` range validation.
- Match dots fall back to letters when the reference row is hidden.
- Tree clade selection skips the pinned reference, and view links drop the manual order.

## 0.2.0 (2026-10-28)

- Add consensus sequence export, a colored consensus track and a consensus threshold.
- Expand ambiguity codes in consensus ties and merge T with U.
- Add FASTA options for gaps, case, line width and header.
- Add JSR publishing, CI and tag-triggered release workflows.
- Publish to npm with trusted publishing in place of a token.
- Pin workflow actions to commit SHAs.

## 0.1.0 (2026-10-27)

First release, published to npm as `@nuin/msa-canvas` under MIT.

- Initial viewer with React and Svelte integrations.
- Configurable viewer and documentation.
- Themed viewer menus, nucleotide colors and row spacing.
- Ctrl/Cmd+C copy of the selection as gapped FASTA.
- Shareable view links and opt-in URL hash sync.
- Fixes for the export menu, identity sort cancellation and stale progress messages.
- Source similarity audit and reproducible screening.
