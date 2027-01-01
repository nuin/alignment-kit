# Synteny atlas

```sh
npm install @nuin/synteny-canvas
```

The atlas ships as its own package, `@nuin/synteny-canvas`, with no dependency on the alignment viewer. `@nuin/msa-canvas` is an optional peer, needed only to show an opened block. 0.8.0 removed the old path `@nuin/msa-canvas/synteny` (with `/synteny/react`, `/synteny/svelte`, `/synteny/vue`, `/synteny/element`, `/synteny/msa`, `/svelte/SyntenyViewer.svelte`, `/synteny-worker.js` and `msa-synteny.global.js`). To migrate, change the import specifier: `@nuin/msa-canvas/synteny/react` becomes `@nuin/synteny-canvas/react`, and `@nuin/msa-canvas/synteny/msa` becomes `@nuin/synteny-canvas/msa`. The global `MsaSynteny` and the element `<msa-synteny>` keep their names, and the bundle file is now `synteny-canvas.global.js`. `msa-canvas synteny prep` was removed too: it exits 1 and prints `msa-canvas: "synteny prep" moved to @nuin/synteny-canvas in 0.8.0. Run: npx synteny-canvas prep <in.paf[.gz]> -o <out.syn>`.

`@nuin/synteny-canvas` draws the alignments between two assemblies as ribbons between a target contig and the query contigs that align to it. It reads minimap2 or wfmash PAF, or a `.syn` file made by `synteny-canvas prep`. The view shows records as given in the input. It does not run an aligner, call variants or interpret rearrangements.

```ts
import { createSyntenyViewer } from '@nuin/synteny-canvas';
import '@nuin/synteny-canvas/style.css';
const viewer = createSyntenyViewer(document.getElementById('atlas')!, { hash: true });
await viewer.load({ alignments: { url: '/pair.paf' }, targetFai: { url: '/target.fai' }, queryFai: { url: '/query.fai' }, targetName: 'GRCh38', queryName: 'CHM13' });
await viewer.goto('chr1:1,000,000-2,000,000');
```

A runnable page with synthetic data is at `/examples/synteny/` in the demo.

## Make the input

The package never runs an aligner. Align first, for example:

```sh
minimap2 -x asm5 -c --eqx target.fa query.fa > pair.paf
```

`-c` writes the `cg` CIGAR string and `--eqx` writes `=` and `X` operations. With them the viewer computes exact identity and can open a block. `wfmash` output with `gi` tags works too. Index each FASTA with `samtools faidx` if you want contig order and lengths from `.fai` files, or to open blocks.

## Inputs

`load(sources)` takes `SyntenyLoad`. Each input is a `File`, `Blob`, `ArrayBuffer`, `{url}`, `{text}` or a string, with the same string rule as the [genome view](genome.md#inputs). Gzip is detected by bytes. A `.syn` file is detected by its magic bytes.

| Key | Content |
|---|---|
| `alignments` | PAF (plain or gzip) or `.syn`. Required. |
| `targetFai`, `queryFai` | `.fai` files. They set contig order and lengths, and are required to open a block. |
| `targetName`, `queryName` | Genome names for contigs without PanSN names (`genome#haplotype#contig`). PanSN names split into a genome and a contig. A name with one `#` is kept whole. |
| `targetBed`, `queryBed` | Arrays of BED3 to BED12 files (BED9 with `itemRgb` and BED12 blocks drawn). Features match a contig by exact name, then by the contig part of a PanSN name. |
| `targetFasta`, `queryFasta` | Plain FASTA, read by byte range through the `.fai`. Needed only to open a block. Gzipped FASTA is rejected. |

PAF lines with fewer than 12 columns, `*` names (unmapped), or bad numbers are skipped and counted in a warning. CRLF endings and a trailing blank line are accepted.

### Identity

Formulas and denominators: [statistics.md](statistics.md#synteny-identity).

Identity comes from the first source in this list that a record carries:

1. Exact `cg` using only `=` and `X` for aligned bases. A mixed CIGAR such as `9M1X` falls through to `cs` or the remaining sources.
2. `cs`: exact.
3. wfmash `gi`: exact, gap-compressed.
4. `cg` with `M` and column 10 (matches), or `NM` when column 10 is not usable: exact only for `-c` output.
5. `de`: 1 - de.
6. `dv`: 1 - dv, an estimate.
7. Column 10 / column 11, an estimate drawn with a dashed outline.

Gap-compressed identity is matches / (matches + mismatches + I events + D events), one event per I or D operation. BLAST identity divides by the alignment length instead. The record detail panel shows which source was used. Records from the last two sources are marked as estimates.

## Viewer

`createSyntenyViewer(element, options)` or `new SyntenyViewer(element, options)`.

| Method | Effect |
|---|---|
| `load(sources)` | Opens an alignment and shows the contig of the first genome pair with the most aligned bases. |
| `loadDataset(name)` | Loads a `manifest` entry (`SyntenyDataset`). |
| `getInfo()` | `OpenResult`: contig tables, genome pairs, record count, format, whether CIGARs exist, warnings. |
| `getManifest()` | The `manifest` option. |
| `getState()`, `setState(partial)` | `SyntenyState`: dataset, genomes, target, queries, `start` (0-based), `end` (exclusive), layout, opacity, `minId` (0 to 1), `minLen`, `strand`, `flipped`, `inverted`. |
| `goto(region)` | `name`, `name:start-end` (1-based, inclusive, commas allowed), `target:` or `query:` prefix, or a BED feature name. A query region moves to the target region it aligns to. |
| `zoom(factor, at)`, `pan(fraction)` | Change the window. Zoom stops at the viewport width in bp. |
| `setTarget(contig)`, `setQueries(list or 'all')` | Choose the target contig and the query rows. |
| `flip(query)`, `invert(on?)` | Mirror one query row, or swap which assembly is the top track. |
| `setFilters({minId, minLen, strand})` | Hide records. The count of hidden records is shown. |
| `setOptions(partial)` | Change options. `worker` and `workerUrl` apply at construction only. |
| `blockData(line)` | Record, CIGAR and sources for the record on PAF line `line`. Used by `openBlock`. |
| `exportSvg()`, `svgFileName()`, `exportPng(scale)`, `exportPaf()` | SVG of the view, PNG at 1, 2 or 3 times, and the PAF lines of the records in view. PNG stops above 16,777,216 pixels and says so; SVG has no cap. |
| `on(type, fn)` | Subscribe. Returns an unsubscribe function. |
| `destroy()` | Remove the DOM, listeners and worker. |

Events: `load` (`OpenResult`), `regionchange` (`{target, start, end}`), `select` (`SyntenyRecord` or null), `blockclick` (`SyntenyRecord`, from **Open alignment**), `warning` (`string[]`), `state` (`SyntenyState`), `error` (`Error`).

Options (`SyntenyViewerOptions`): `worker` (default true), `workerUrl`, `fetchInit`, `allowOrigins`, `theme` (`light`, `dark`, `auto`), `layout` (`centered` or `own`), `opacity` (`relative` or `absolute`), `palette` (`default` or `colorblind`), `idFloor` (default 0.9), `maxBedItems` (default 500), `detail` (`auto`, the default, or `full`), `ribbonsPerPx` (default 2), `batchAbove` (default 2000), `hash` (read and write the URL hash), `manifest`, `label`.

Exported types: `SyntenyState`, `SyntenyLoad`, `SyntenyRecord`, `SyntenyEvents`, `SyntenyDataset`, `SyntenySources`, `OpenResult`, `BedFeature`. `parseBed9(text, warnings?)` parses BED text.

### Drawing

- Colors: `+` records `#2081f9`, `-` records `#f99820` (`--ak-syn-fwd`, `--ak-syn-rev`). The colorblind palette uses `#0072B2` and `#D55E00`.
- Relative opacity maps the lowest and highest %ID in view onto 0.5 to 0.7. Absolute opacity uses four bins: at least 99.9, 99 to 99.9, 95 to 99, below 95. The %ID strip under the ribbons plots each record.
- Centered layout puts each query row at the length-weighted mean offset of its records. Own layout shows each query at the target's bp per pixel when it fits.
- A minimap above the tracks shows the whole target contig. The dot plot below the strip shows every contig pair and a brush for the current window. Dragging the brush moves the window.
- Ribbons are drawn one by one up to `batchAbove` (2,000). Above that, ribbons of one strand, opacity step (16 steps) and estimate flag are filled in paths of 16, and a ribbon under 1 px wide at both ends is a 0.5 px line segment stroked with the rest of its style. Overlaps inside one path do not darken, so a view with more than 2,000 ribbons is a little lighter where ribbons stack. A hovered or selected ribbon is drawn alone on top.
- The minimap, the %ID strip and the dot plot repaint only when their own inputs change, not on every frame.
- Every hidden record, query row or feature count is shown under the strip.

### Keyboard

On the ribbon area: `+` and `-` zoom, left and right arrows pan by 10% of the window, double-click zooms 2 times at the pointer, `Home` shows the whole contig, `Enter` opens details for the selected record, else the hovered one, else the first visible one, `F` flips the hovered query row, else the selected record's row, else the first row, `C` copies the region, `/` focuses **Go to**, `Escape` closes details.

### URL hash

With `hash: true`, the view state is written 500 ms after changes stop: `dataset`, `tg`, `qg`, `ref`, `query`, `s`, `e`, `layout`, `op`, `id`, `ml`, `st`, `fl`, `inv` and `url`. `pos`, `max_bed_items` and `save` are read; `t`, `q` and `mbi` are read as older names. `save` and `view` are parsed and not acted on. An address with `url` loads that file only from the page origin or `allowOrigins`.

## Open alignment

`@nuin/synteny-canvas/msa` has `openBlock(viewer, line, alignmentViewer)`. It reads both slices from the FASTA files by byte range, reverse-complements the query for `-` records, places gaps from the CIGAR, and calls `setAlignment` on the alignment viewer you pass. Wire it to the `blockclick` event:

```ts
viewer.on('blockclick', r => openBlock(viewer, r.line, msaViewer));
```

A record longer than 200,000 columns opens the 200,000 columns around the middle of the view. Without `cg` or `cs` (a PAF without `-c`, or a `.syn` made without `--keep-cigar`), the button says why it is unavailable. Also exported: `blockToAlignment`, `revComp`, `MAX_COLS`, `parseFai`, `readSlice` and the types `BlockRec`, `BlockCig`, `BlockOpts`, `FaiEntry`.

## Prepare a large file

```sh
npx synteny-canvas prep pair.paf.gz -o pair.syn --target-fai target.fa.fai --query-fai query.fa.fai --keep-cigar
```

The command reads PAF in one pass, sorts in memory and writes a `.syn` file the viewer opens by range request. Options: `-o` (required), `--target-fai`, `--query-fai`, `--keep-cigar` (keep `cg` and `cs` so blocks open), `--name-target`, `--name-query`. The same input and options give byte-identical output under the same Node major version. Node 26 ships a different zlib than Node 22 and 24, so the gzip bytes differ across those versions while the decompressed sections and index are identical. The file stores only the input file's base name. It stops above 50,000,000 records, or when the V8 heap passes 80%, with a message. In a source checkout it needs `npm run build:packages` output (`packages/synteny-canvas/dist/synteny-prep.js`).

A `.syn` file opens its first view from a header read (256 KiB) and then range requests per window. A host that ignores `Range` and returns 200 still works: the file is read once. The reader does not check for a changed file: if a `.syn` is replaced while open, a window read fails with a section CRC error and the file must be opened again.

## Limits

| Limit | Value |
|---|---|
| Records held for a PAF | 500,000 or 200 MiB uncompressed. A warning reports the loaded count when reading stops early and points to `prep` for a full index. |
| `.syn` records | not limited by the viewer; prep stops above 50,000,000 |
| Ribbons drawn per frame | `ribbonsPerPx` (default 2) entries per pixel of track width, at most 20,000. A 1,440 px track draws up to 2,880 ribbons, then level-of-detail bins, and the readout says `N records in M bins; zoom in for detail`. N counts a record once per bin it overlaps. `detail: 'full'` keeps the 20,000 cap, and the viewer then draws ribbons until a window holds more than 20,000. |
| Query rows | 30 shown, the rest counted. |
| BED features | All under 100 in view; otherwise features longer than span/3000, at most `maxBedItems` (500), longest first. |
| Block open | 200,000 columns |
| PNG export | 16,777,216 pixels per canvas |

## Frameworks

| Entry | Content |
|---|---|
| `@nuin/synteny-canvas/react` | `<SyntenyViewer sources options onReady onLoad onSelect onRegionChange onWarning onError className style id />` |
| `@nuin/synteny-canvas/svelte` | `syntenyViewer` action. The old `@nuin/msa-canvas/svelte/SyntenyViewer.svelte` component has no counterpart in the new package; use the action. |
| `@nuin/synteny-canvas/vue` | Vue 3 component |
| `@nuin/synteny-canvas/element` | `<msa-synteny>`; set `sources` and `options` as properties. Events `synteny-ready`, `synteny-load`, `synteny-select`, `synteny-region`, `synteny-warning`, `synteny-error`. |
| `@nuin/synteny-canvas/synteny-canvas.global.js` | Script-tag bundle, global `MsaSynteny`, worker inlined |

The wrappers reload when `sources` is a different object and call `setOptions` when the options differ in value. `./synteny-worker.js` is the module worker; pass `workerUrl` when a bundler does not resolve it. Every entry is safe to import during server-side rendering.

## Security

URL inputs follow the genome rules: `fetchInit` goes only to the page origin and to `allowOrigins`, and a request that carries it uses `redirect: 'error'`. A URL in the page hash loads only from those origins. The worker applies the same rule. FASTA, PAF and BED text is parsed as data. The viewer builds its toolbar and tooltips from text nodes and escaped attributes, and file text is never inserted as HTML.
