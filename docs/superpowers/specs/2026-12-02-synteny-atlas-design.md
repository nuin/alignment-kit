# Synteny atlas (`@nuin/msa-canvas/synteny`)

## Intent

SafFire (vollgerlab/SafFire) draws miropeats-style ribbons between one target contig and its aligned query contigs, so assembly and pangenome groups can see inversions, duplications and rearrangements. It has known limits:

- It reads only the rustybam `rb stats --paf` table, so users need minimap2 `-c --eqx` and a rustybam pipeline. PAF without `cg` makes rustybam panic (SafFire issue #8).
- It deletes and redraws the whole SVG on every zoom event and slows down near 100,000 records.
- The query side has no coordinate axis (issue #2). "All" query contigs is hidden above 30 contigs (issue #5). Uploaded data is named USER_REF / USER_QUERY (issue #3).
- Its BED cap slices features in file order, and invert does not mirror query BED features.

The synteny atlas is a canvas successor shipped in the same package as the alignment viewer and the genome view. It keeps SafFire's layout and color rules, reads minimap2 PAF directly, and adds a prep command for genome-scale files. A ribbon click opens the aligned block in the msa-canvas alignment viewer, which no other tool does.

## Goals

- SafFire parity: every behavior in the parity list below.
- Read raw minimap2, wfmash or impg PAF (plain or gzip) in the browser, with identity computed from `cg` or `cs` tags.
- A `msa-canvas synteny prep` command that turns PAF into a compact, range-readable `.syn` file with the level-of-detail pyramid precomputed. Genome-scale files load by reading only the visible region.
- Level-of-detail drawing so any record count stays interactive.
- A query coordinate axis, a linked dot plot, a search box and live filters.
- Open a clicked block as a 2-row alignment, reading the sequence slices from plain FASTA through `.fai`.
- React, Svelte, Vue, custom element and script-tag builds, like the genome view.

## Non-goals

- Running an aligner (minimap2, wfmash, MashMap) anywhere: browser, WASM, CLI or server. The README rules out aligning sequences. Docs give the minimap2 command as a user step.
- Reading the rustybam `rb stats` table (user's choice: our own input path). SafFire `.tbl` files are not read in v1.
- SyRI, UCSC chain, MAF, bigBed, BEDPE, bgzipped FASTA (`.gzi`): later.
- Multi-row stacks (A to B to C): v2.
- Calling or classifying structural variants. The view draws alignments; it does not label INV, TRANS or DUP itself.
- Gene retrieval, clinical interpretation, alignment editing.

## Anti-goals

- Silent truncation. Every hidden record or feature count is shown.
- Data leaving the page. Fetches go only to URLs the host passes, through the genome view's `byteSource` origin rules. No automatic UCSC image request; a `regionchange` event lets a host build one.
- Copying SafFire, JBrowse, SVbyEye or D-GENIES code. SafFire has no LICENSE file; its behavior is reimplemented from observation, and `docs/source-similarity-audit.md` gets a SafFire entry.

## Constraints

- No runtime dependencies. Node >= 22. SSR-safe imports.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Formats from their specs: PAF (minimap2 man page), `cg` CIGAR and `cs` (minimap2), BED, GFF3/GTF, FASTA `.fai` (samtools faidx).
- Synthetic demo data labeled "Synthetic data". A real public subset is allowed only with recorded provenance, hashes and license terms.
- Chromium and WebKit Playwright, axe checks, the 3:1 contrast test for new colors.
- Source style matches `src/`.

## Approaches

Input path (user picked 3):

1. Raw PAF only, parsed in the browser. Simple, but every load re-parses and genome-scale files do not fit.
2. Our own prep command only. Fast loads, but every user must run a command first.
3. **Both**: raw PAF for small and medium files, `msa-canvas synteny prep` for genome scale.

Earlier choices: open blocks by reading FASTA through `.fai` (picked over host-supplied slices and deferring); in-memory scale up to 500,000 records plus a large-file route (picked over in-memory only). The `.syn` file is that large-file route; tabix-indexed PAF is dropped as redundant (designer's call).

## SafFire parity

| SafFire behavior | Atlas |
|---|---|
| Dropdowns: dataset, target genome, query genome, target contig, query contig | Same, as themed selects. Target contigs natural-sorted; query contigs by aligned bases, descending. |
| "All" query contigs, hidden above 30 | Always offered; on by default up to 30; level of detail keeps it fast above. |
| Stacked query rows ordered by smallest target start | Same order; 12 px minimum row; scrolls. |
| Query centered on target by length-weighted midpoint (±10 Mb window, recomputed on pan) | Kept as layout "centered". New layout "own coordinates" with a query axis. |
| Ribbon: filled path, cubic Bézier at mid-height; `-` strand twists | Same, with `Path2D` on canvas. |
| `+` #2081f9, `-` #f99820 | Same defaults as `--ak-syn-fwd`, `--ak-syn-rev`; colorblind option #0072B2 / #D55E00. |
| Opacity maps %ID min..max of the selection onto 0.5..0.7; hover 1 | Kept as opacity mode "relative". |
| %ID strip under target, y domain [max(89, min), max] | Same; floor configurable; clamped ticks marked. |
| Contig bars solid for aligned span, dotted (0.45) for the rest; labels in boxes | Same. |
| Wheel zoom, drag pan, to 1 bp/px, 750 ms load transition | Same, plus +/- and arrow keys, zoom buttons, double-click 2×. |
| Click readout copies `chr:start-end` (1-based start) | Same. |
| Invert query (strand flip, coordinate mirror) | Same, and query BED features are mirrored too. |
| BED9 upload per side, `R,G,B` colors, optional `b_ct/b_st/b_sz` blocks, arrows by strand, 20 px band per file, `+`/`-` suffixed contig names | Same. |
| BED density: all features under 100 in view, else only those longer than span/3000, capped at `max_bed_items` (500) | Same rule; cap applied after sorting by length; hidden count shown. |
| Tooltips: ribbon spans and %ID; BED name | Same, plus exact bp. |
| SVG export `SafFire_<target>:<start+1>-<end>.svg` | `synteny_<target>_<start+1>-<end>.svg`, plus PNG at 1×, 2×, 3×. |
| URL hash `dataset, ref, query, url, pos, max_bed_items, save, view` | Same names; plus full view state (see below). |
| Preloaded datasets from a CSV | Host-supplied manifest JSON with the same columns. No SafFire data bundled. |
| UCSC snapshot image | Dropped from core; `regionchange` event instead. |

## Design

### Inputs

| Input | Formats | Notes |
|---|---|---|
| Alignments | PAF (plain or gzip) or `.syn` (from the prep command) | Detected by magic bytes. |
| Contig lengths | `.fai` for each assembly, optional | Gives contigs with no alignments and their order. PAF columns 2 and 7 give lengths otherwise. |
| Annotations | BED3 to BED12, SafFire BED9 with blocks, GFF3/GTF genes | Per side. Reuses `parseBed` and `parseGenes`. |
| Sequence | Plain FASTA plus `.fai`, per assembly, optional | Only for opening blocks. |
| Datasets | Manifest JSON: name, target, query, alignment URL, `.fai` URLs, BED URLs, FASTA URLs | Optional. |

All byte inputs go through `byteSource` (`File`, `Blob`, URL, `ArrayBuffer`, `{url}`, `{text}`), with `allowOrigins` and the redirect rule.

### Identity

Every record stores its identity and the source it came from. Fallback order:

1. `cg` with `=`/`X` (from `--eqx`): exact.
2. `cs`: exact.
3. `cg` with `M` plus column 10 matches: mismatches from `NM` when present.
4. `de` (gap-compressed divergence) or `dv`: estimate.
5. Columns 10 / 11: estimate.

The default definition is gap-compressed identity M / (M + X + gap events), which equals rustybam `perID_by_events` and SafFire's value. BLAST identity M / (M + X + inserted + deleted bases) is an option. Records whose identity is an estimate (sources 4 and 5) are marked in the tooltip and detail panel. Formulas go in `docs/reference/statistics.md` with tests on a hand-checked record.

### The `.syn` file and the prep command

`msa-canvas synteny prep <in.paf[.gz]> -o <out.syn> [--target-fai f] [--query-fai f] [--keep-cigar] [--name-target T] [--name-query Q]`. It runs in Node, uses the same parser as the browser, and never runs an aligner.

Layout (little-endian):

- Magic `MSASYN1\0`, then a header length and a UTF-8 JSON header: format version, assembly names, contig tables (name, length) for both sides, identity definition, record count, prep tool version, input file name and SHA-256, and a section table (offset, length, kind, contig, level, target start, target end) for every block.
- Record blocks: records sorted by target contig and start, 4,096 per block, stored as columns (target contig, target start, target end, query contig, query start, query end, strand, identity as float32, identity source, mapq, alignment length), each block gzip-compressed.
- Level-of-detail blocks: four levels with 1, 10, 100 and 1,000 kb target bins, merged by target bin, query contig and strand, with a length-weighted identity and a record count.
- Optional `cg`/`cs` block (`--keep-cigar`), gzip per 4,096 records, so opening a block can rebuild the alignment.

The browser reads the header (one range request), then only the blocks that overlap the view at the level that fits the pixel scale. Raw PAF loaded in the browser builds the same in-memory model and pyramid in the worker.

### Views and interaction

Top to bottom in one `.ak-viewer.ak-synteny` root:

1. Toolbar: dataset, target genome, query genome, target contig, query contig, search, layout (centered / own coordinates), opacity (relative / absolute), minimum identity, minimum length, strand, Invert query, export menu.
2. Minimap of the whole target contig with the window rectangle.
3. Query annotation bands.
4. Query rows, with an axis in own-coordinates layout.
5. Ribbons.
6. Target line, annotation bands, axis (10 ticks), readout, %ID strip.
7. Dot plot panel (right on wide screens, below on narrow): target genome by query genome, contig grid, strand colors, brush sets the ribbon window.

A detail panel shows a clicked record: spans 0-based and 1-based, length, strand, identity and source, mapq, and **Open alignment**.

Absolute opacity mode uses bins ≥ 99.9, 99 to 99.9, 95 to 99, < 95, with a legend. Binned level-of-detail ribbons draw hatched so they read as aggregates, and the view shows "N records in bins; zoom in for detail".

Keys: +/- zoom, ←/→ pan 10%, Home whole contig, Enter detail, Escape close, `f` flip hovered query contig, `/` search.

The URL hash holds the full view state (contigs, positions, layout, filters, flips), written 500 ms after changes stop.

### Opening a block

**Open alignment** reads both slices from FASTA through `.fai` by byte range, reverse-complements the query for `-` records, walks `cg` or `cs` to place gaps, and calls `setAlignment` on an `AlignmentViewer` the host provides, or emits `blockopen` with the `Alignment`. The cap is 200,000 columns; a longer record opens the 200,000 columns around the click. Without `cg`/`cs` (or a `.syn` made without `--keep-cigar`) the button is disabled with a title saying why. This lives in a separate entry, `./synteny/msa`, so the synteny core does not import the alignment viewer.

### Code layout

- Shared, imported from `src/genome/`: `source.ts`, `bgzf.ts` (for gzip detection and inflate), `parsers.ts` (`parseBed`, `parseGenes`), `colors.ts`. Plus `src/canvas.ts`, `src/lifecycle.ts`, `src/selects.ts`. Moving the genome I/O to `src/io/` is not part of this work.
- New in `src/synteny/`: `paf.ts` (parser, tag walkers, identity chain), `syn.ts` (`.syn` writer and reader), `model.ts`, `index.ts` (sorted starts plus prefix max end, per side), `lod.ts`, `layout.ts` (centered and own coordinates, stacked rows, dot plot diagonal order), `renderer.ts`, `dotplot.ts`, `bed.ts`, `export.ts` (SVG from the same draw list, PNG, PAF subset of the view), `hash.ts`, `viewer.ts`, `controls.ts`, `detail.ts`, `msa.ts`, `worker-client.ts`.
- `src/synteny-worker.js`: persistent worker with kinds `open`, `query`, `bed`, `subset`.
- Entries `./synteny`, `/react`, `/svelte`, `/vue`, `/element` (`<msa-synteny>`), `./synteny/msa`, `./synteny-worker.js`, `./msa-synteny.global.js`, registered in `package.json`, `scripts/build.mjs`, `knip.json`, `scripts/size-budget.json` and `tests/package-entries.test.ts`.
- CLI: `bin/msa-canvas.mjs` gains the `synteny prep` subcommand, importing the built `dist/synteny-prep.js`.

### Scale targets

- 500,000 PAF records in memory (about 40 bytes each, 20 MB). Above that, or above 200 MB uncompressed, the viewer says to use the prep command.
- 100 MB PAF parsed in under 5 s in the worker, with progress.
- 16 ms per frame at 20,000 visible ribbons; above that, level-of-detail bins.
- A `.syn` file of any size opens its first view in under 2 s from a local file.
- 200 stacked query rows. Dot plot up to 1,000 × 1,000 contigs.
- Recorded in `docs/performance.md`, measured, without broader claims.

### Demo, docs and tests

- Synthetic demo (`demo/synteny-fixtures.ts`, fixed seed): two assemblies of three contigs, about 2,000 records with `cg` strings, with one 400 kb inversion, one translocation, one tandem duplication, one gap, one query contig needing a flip, identity spread 90 to 100%, BED9 tracks, and a small FASTA plus `.fai` so **Open alignment** works.
- Real subset: HG002 v1.1 chr21 maternal and paternal against CHM13 v2.0 chr21, aligned offline with `minimap2 -x asm5 -c --eqx` (about 1,300 records, under 0.5 MB gzipped), committed with provenance and SHA-256 in `demo/public/synteny/alignments.json` only after the data-use terms are recorded in `THIRD_PARTY_NOTICES.md`. If the terms are unclear, the demo ships synthetic data only.
- `docs/reference/synteny.md`, README row, user guide section, CHANGELOG.
- Unit tests for every parser, the identity formulas, `.syn` round trip, index, pyramid, layout, renderer call counts, BED density, hash, and block rebuilding. Playwright for zoom, flip, invert, dot plot brush, detail, open alignment, export and axe.

## Left to the builder

- Exact toolbar order, sizes, label wording.
- Hatch pattern and bin legend look.
- The `.syn` header JSON field names, as long as the version field exists and the reader rejects unknown major versions.
- Internal file splits beyond the list above.
