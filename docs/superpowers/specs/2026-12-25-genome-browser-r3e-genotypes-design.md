# Genome browser release 3e: sample genotypes in the variant track

## Intent

Release 3e draws the sample calls of a VCF as a matrix inside the `variant` track: one row per sample, one cell per call, colored by call class. Today the reader keeps the sample columns as one joined string (`src/formats/vcf.ts:73`), the host blanks it before the transfer (`src/browser/host.ts:54-56`), and the detail panel prints it as text under "Samples, as given" (`src/browser/detail.ts:130`). The reference says "Sample columns are not drawn" (`docs/reference/genome-browser.md:109`).

This page fixes the GT decode, the transfer, the matrix draw, row scrolling, the readout, the tokens, the session rules, the gates and the size rows. A builder writes the plan from this page alone. The recon page of 2026-12-25 holds the measurements; a copy sits in `.superpowers/recon/3e/` of the spec worktree, git-ignored and on no branch. Every figure the plan needs is written here.

The overview spec `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` is cited as overview:line, the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` as UI spec:line, and the 3c spec `2026-12-17-genome-browser-r3c-multi-signal-design.md` as r3c spec:line. Line numbers in `src/` are at master `1355a65`.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser": no server, no remote lookup and no telemetry.
- 2026-12-17: "do this list, ultracode", so all 6 features of release 3 get built through multi-agent workflows.
- 2026-12-17: "picks are fine" approves the ranked picks of the release 3 recon. These 2 bind 3e:
  - Pick 3: no new track type. Genotypes are an option of the `variant` type.
  - Pick 4: more samples than fit 1,000 px scroll inside the track. No binning.
- 2026-12-17, accepted by reference from the overview appendix, line 3e (overview:192). Review can reopen each one:
  - Columns sit at genomic positions.
  - At most 16 M cells per track across all panes.
  - No sample grouping; sort by name or by the call at the selected variant.
  - A marks strip stays on top of the matrix.
- 2026-12-17, the overview owner table (overview:59-70): 3e owns the `--ak-gt-*` tokens. It reuses `Painter.pixels`, the pointer readout, the packed transfer and the legend keys of 3c, and the variant row model of 3d.
- 2026-12-23, the 3d answers: the worker cap is decided at this spec, with its prototype (overview:177). Further entry levers are decided by the maintainer when a measured release passes 94,208, and none is approved in advance. Lazy chunks get one size row each, matched by glob, without a cap.
- 2026-12-25: "next phase ultracode" started the 3e recon. After the recon page, "next phase" is the go to write this spec. It answered none of the 7 recon questions.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, sizes and gates under Node 22.14.0.

Every other choice below is marked "(my call)" and is open to correction at review. A choice that rests on an open maintainer question is marked "(my call, question N)". Maintainer questions, at the end, says what changes under each other option.

### Open maintainer questions

None of the 7 is answered. This page writes the recommended option of each into the design.

1. Smallest sample row: 1 px (recommended), 2 px or 4 px.
2. Worker cap: keep 41,984 with a report line at 40,960 (recommended), raise it to 43,008, or full minify of the worker build.
3. Entry lever timing: decide at the measured 3e head, before 3f starts (recommended), decide at the 3f head, or move genotype code behind `import()` now.
4. Where the decode lives: an internal function that only the host imports, with `VcfReader` and `VcfRecord` unchanged (recommended), or a public `genotypes` option on `VcfReader.records`.
5. Similarity screen: re-clone the 10 corpora, run the script on the 3e files and delete the clones on a set date (recommended; needs an explicit go and the date), or rule the GT decoder outside overview:158 and record why.
6. Wide reads above the 5,000-record cut: accept, with an ungated benchmark row (recommended), a 64 MiB query budget for genotype tracks, or a stop at 5,000 records.
7. Palette: palette A, with the cross distance to `--ak-var-*` recorded as measured (recommended), a pale hom ref under an extended exception, or a cross rule of 11 with a recolor of `--ak-var-*`.

## Goals

- `genotypes: true` on a VCF track with sample columns draws one row per sample under the marks strip, with one cell per call at its genomic position.
- The GT field gives 6 call classes: no call, hom ref, het ref/alt, hom alt, het alt/alt and partial. 5 draw in `--ak-gt-*` colors, and no call draws the background.
- Sample rows scroll inside the track by wheel, keys and a touch scrollbar. 978 rows fit a 1,000 px track at 1 px (question 1).
- Rows sort by file order, name or the call at the selected variant, and filter by a name substring. Both stay in memory.
- The pointer readout names the sample, the call class and the variant that the pixel under it shows.
- At 1 region with 1,600 variants in view and 978 rows, pan and row scroll p95 stay at or under the gate limit (16 ms at 120 Hz) on the benchmark machine.
- No sample name, filter text, sort, row offset or row cursor reaches the hash, the share link, the session file, an event, the console or a figure.
- A VCF track without `genotypes: true` draws, fetches and saves state as on `1355a65`.

## Non-goals

- Sample grouping, sample metadata facets, and PED or sample TSV files (overview appendix 3e). JBrowse groups through `samplesTsvLocation`, a fetch target.
- Phasing lines, haplotype rows (JBrowse `rows.field: haplotype`) and a phased-only view (my call).
- Shading by AD, GQ or DP. FORMAT keys other than GT never change a color (overview:154).
- Clustering or a sample tree (JBrowse `runClustering`) (my call).
- Columns that ignore genomic position (JBrowse `variantLayout: columns`), by the accepted pick.
- Sample names or an axis on the canvas (my call). 8 px rows sit under the 11 px text floor (UI spec section 9).
- A matrix in density mode. Above 5,000 fetched records per pane the matrix goes with the marks into density.
- Genotypes on BEDPE tracks (my call).
- Any edit under `src/genome/`, which `@nuin/genome-canvas` also bundles (my call).
- Edits to older specs under `docs/superpowers/` other than the UI spec (my call, as in 3d).

## Anti-goals

- A new fetch target. Data are the URLs or `File`s the caller passes, with their index files.
- A color, label, sort or threshold that means more than the call class. No cell dims or hides by FILTER, GQ, DP or FT (overview:154). No cell marks a call pathogenic, passed or failed.
- Opening igv.js, JBrowse, `@gmod`, htslib, htscodecs, bcftools or pysam source. Allowed: the VCF 4.3 to 4.5 specs and the JBrowse 2 public config docs. `bcftools query` may run on fixtures to produce expected values by an independent route.
- A new track type: `genotypes` is an option of `variant`.
- Sample names, the filter text, the sort, the row offset, the row cursor or the selected sample in any channel of the table under Session and leak channels.
- A change for a VCF track without `genotypes: true`: same DOM, pixels, events and state at 1 region.

## Constraints

Baseline on master `1355a65`, Node 22.14.0, gzip 9 of the static closure (`sizeRows`, `scripts/package-tools.mjs`). Rows are `packages/genome-browser/size-budget.json`:

| File | Now | Row | Cap |
|---|---:|---:|---:|
| `element.js` | 84,304 | 84,992 | 95,232 |
| `index.js` | 82,918 | 82,944 | 95,232 |
| `react.js` | 83,989 | 84,992 | 95,232 |
| `svelte.js` | 83,789 | 83,968 | 95,232 |
| `vue.js` | 84,133 | 84,992 | 95,232 |
| `browser-worker.js` | 38,068 | 38,912 | 41,984 (question 2) |
| `formats.js` | 23,608 | 24,576 | none |
| `jbrowse.js` | 6,854 | 7,168 | none |
| `cli.js` | 29,038 | 29,696 | none |
| `genome-browser.global.js` | 155,803 | 204,800 | 204,800 |
| `style.css` | 6,498 | 14,336 | 14,336 |
| `selector-*.js` | 5,302 | 6,144 | none |
| `menu-*.js` | 5,283 | 6,144 | none |
| `dialogs-*.js` | 3,969 | 4,096 | none |
| `detail-*.js` | 3,821 | 4,096 | none |
| `host-*.js` | 14,768 | 15,360 | none |

- Measure with `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`. The default `node` on this machine is 26.15.0 and compresses smaller.
- Stop rules: a measured entry above 95,232 stops the build, and the maintainer picks the lever (3d answers). A worker above 41,984 stops the build (overview:118).
- Report lines: an entry above 94,208 goes to the maintainer for a lever, and the build goes on. A worker above 40,960 goes to the maintainer the same way (my call, question 2 a).
- Question 3 b: the last task measures the 3e head and reports the 5 entries and the 3f forecast to the maintainer, who picks the next lever before the 3f spec (my call, question 3).
- Only the maintainer raises a cap (`scripts/check-size.mjs:5`). Rows under a cap rise to the next KiB above the measured size (my call, as in 3d).
- Measure the closure after every commit that adds an import under `src/browser/`. In the prototype one import moved `element.js` by +799, then -514 when undone: `GT_CELLS` sat in `gt.ts`, so `browser.ts` pulled the decoder into the entry. `GT_CELLS` lives in `src/formats/limits.ts`, and no entry-side module imports `gt.ts`.
- The worker forecast assumes that 3g keeps `cram.js` out of the worker row. Today's solo worker build (`splitting: false`, `scripts/build-packages.mjs:67`) inlines every `import()`. The 3g spec owns that build change (precondition of question 2 a).
- The branch is `feat/genome-browser-r3e`, with one PR for the release (overview:50).
- Sonnet implements and reviews each task, and Opus reviews the whole branch. Each Workflow run holds at most 8 concurrent agents and 40 in total.
- There is no version bump, and changelog lines go under `## Unreleased`.

## Approaches

The recon built a prototype on `1355a65`: branch `scratch/r3e-proto`, never pushed, clean commit `822a552` (8 pieces, the samples fix and the write-once fill, without the scratch hooks). Bytes are gzip 9 of the static closure.

| Id | What | Frame gate | `element.js` | Worker |
|---|---|---|---:|---:|
| A | One fill pass per variant and row; decode after the reader; tokens in `src/tokens.json` (`ae2e6af`) | Fails 14 of 18 cases at 1 px and 9 of 18 at 2 px at 120 Hz; passes at 4 px | +2,429 | +631 |
| B | A with the write-once fill `fillCells`, the readout from the fill's candidate list, a per-line decode that drops the sample text, tokens in `src/browser/style.css` | Passes all 54 runs that drew a matrix, at 1, 2 and 4 px, 120 Hz, and 60 Hz inferred. `gt1` passes 8 of 8 unthrottled and fails 8 of 8 at 4x CPU throttle | +2,713 at `822a552` | +642 |
| C | A with a 4 px row floor | Passes every case with the old loop | about A | as A |
| D | B with the draw and sort behind `import()` | As B after the load | not measured; 3d's lazy arcs grew `element.js` by 247 | as B |

B is the design (my call). A fails the gate at 1 and 2 px. C shows 244 rows at 1,000 px, a quarter of B. D costs a shared chunk and saves no worker bytes, since the solo worker build inlines `import()`. Two older approaches are out: a new track type breaks pick 3, and genome-canvas genotype colors follow FILTER, which overview:154 rules out.

### The kept raster of r3c spec:387

The 3c spec plans this for 3e: "3e passes its data as `keep` and rasterizes every sample row of the padded window once per data and range. A pan then moves `x` and a row scroll moves `y`, with no upload" (r3c spec:387). This page departs from it (my call; read before approving):

- The matrix fills the visible rows over the visible width on every draw and passes no `keep`. That path is measured: 6.9 ms for 2,000 variants by 978 rows in Chromium, and every gate case passes at 1 px.
- The kept raster was neither built nor measured. Its canvas is 15.4 MB per pane at 1,000 rows by 3,858 px, 123 MB at 8 panes, beside the 16 MiB of cells. With every sample row at 2,504 samples it is 38.6 MB per pane. Sort, filter, row height and the selection outline each rebuild it.
- It would take the fill out of pan frames, the cost that fails at 4x throttle (27.8 ms fill at 1 px).
- The kept raster stays a later option for slow machines, recorded in `docs/performance.md`. Under question 1 a, a frozen gate that fails at 1 px raises the floor to 2 px instead.

## Design

The names, files and signatures below are mine (my call). 3f to 3h may extend them in their own specs.

### Config and API shapes

- `TrackConfig.genotypes?: boolean`, for `variant` tracks. Unset means off (my call; read before approving). `checkConfig` rejects a non-boolean through `badKey` (`msg.ts:17`), and rejects `genotypes` on a non-variant track or a BEDPE track (my call). Booleans are cleaned with `BOOL` in `session.ts`, as `pairs` is.
- `TrackConfig.sampleHeight?: 'auto' | 8 | 4 | 1` (my call, question 1; read before approving). Under question 1 b the set is `'auto' | 8 | 4 | 2`, and under c `'auto' | 8 | 4`. It is checked as `readHeight` is (`config.ts:186`) and cleaned as `readHeight` is (`track-view.ts:114`, `session.ts:25`).
- Auto picks 8 px when every listed sample fits the rows area at 8 px, else 4 px when all fit at 4 px, else the floor. The listed samples are the filtered set.
- `GenomeBrowser.genotypeView(id: string, o: {sort?: 'file' | 'name' | 'call'; filter?: string}): void` orders the rows of track `id` in memory. A filter past 100 characters is cut to 100. On a track without genotypes it does nothing. The element and the wrappers expose it as they expose the other browser methods (my call).
- No method returns sample names, the order or the filter (my call). The page that called `genotypeView` knows what it passed.
- Default height: `varHeight` (`track-view.ts:24`) plus 160 (`GT_H`). That gives 200, or 230 with arcs on, and 210 and 248 in the large theme. A toggle on a track with no `height`, at the default of the old value, takes the default of the new value; a dragged height stays. This is the 3d Arcs rule (UI spec:599).
- No suffix inference: `.vcf`, `.vcf.gz` and `.vcf.bgz` stay `variant` (`config.ts:11-12`).
- `HEIGHT_MAX` stays 1,000 (`track-view.ts:18`).

### VCF decode rules

Sources: VCF 4.3 section 1.6.2, section 1.5, section 1.4.4 and section 6.3.3.

- Section 1.6.2: GT holds allele indexes split by `/` (unphased) or `|` (phased). 0 is REF and 1 the first ALT. One value is a haploid call, and `.` is a missing allele. GT comes first when present, and trailing fields may drop, GT excepted.
- Section 1.5: after FORMAT come "an arbitrary number of sample IDs", so 0 samples is legal, and "Duplicate sample IDs are not allowed."
- Section 1.4.4: `##FORMAT=<ID,Number,Type,Description>`.
- Section 6.3.3: `0/1|2` is a triploid with one phased allele.

Cell byte: bits 0 to 2 hold the class, bit 3 is phased and bit 4 haploid. Bits 5 to 7 stay 0.

| GT text | Class | Name | Token | Readout |
|---|---:|---|---|---|
| `0/0`, `0\|0`, `0`, `0/0/0` | 1 | hom ref | `--ak-gt-ref` | `hom ref` |
| `0/1`, `1\|0`, `0/2`, `0/0/1`, `0/1/2` | 2 | het ref/alt: a 0 and a non-zero allele | `--ak-gt-het` | `het ref/alt` |
| `1/1`, `2\|2`, `1`, `1/1/1` | 3 | hom alt | `--ak-gt-alt` | `hom alt` |
| `1/2`, `1\|2`, `1/2/2` | 4 | het alt/alt: 2 or more different non-zero alleles, no 0 | `--ak-gt-mixed` | `het alt/alt` |
| `./1`, `0/.`, `.\|1`, `0/*` | 5 | partial: some alleles missing, some called | `--ak-gt-part` | `partial call` |
| `./.`, `.`, `.\|.`, an empty or absent cell, FORMAT without GT, text with no allele index (`A/B`) | 0 | no call | none: the background | `no call` |

- The readout appends `, phased` and `, haploid` from the bits.
- Phased: the call has 2 or more alleles and every separator is `|` (my call, VCF 4.3 section 6.3.3). So `0/1|2` is unphased. A VCF 4.4 leading phase mark counts as a separator, so `|0|1` is phased and `/0|1` is not (my call). A haploid call is never phased.
- A token that is no allele index (`*`, a letter) counts as a missing allele, so `0/*` is partial (my call).
- A lone `.` is class 0 with the haploid bit (VCF 4.3 section 1.6.2).
- An allele index above the ALT count is classed by number, and the detail panel shows the raw GT (my call).
- An allele index that points at a `*` ALT counts as non-zero, like any ALT (my call).
- GT later than first in FORMAT breaks section 1.6.2. The decoder finds it by index (my call).
- A record with fewer sample columns than `#CHROM` names: the missing cells are no call. Extra columns are ignored.
- `FT`, `GQ`, `DP` and every other key never change a class or a color (overview:154).
- Duplicate sample IDs: rows keep file columns. The readout and the live text add `column <k>` when a name repeats (my call).
- `genotypes: true` on a file with 0 sample columns: the track draws its marks only and emits `gtNone` once.

### Reader and decode (question 4)

- `VcfReader.records` splits only the first 8 fields and keeps the text after the 8th tab as `samples`. That string equals today's `f.slice(8).join('\t')` (`vcf.ts:70-73`). In Node the split halves the read at 10,000 samples (496 to 255 ms per 1,000 records), for marks-only tracks too.
- The parse of one line moves out of the loop into a module-level function of `vcf.ts`, `parseVcfLine(l: string): VcfRecord | undefined` (my call). `records` maps lines through it, and `src/formats.ts` does not re-export it.
- `VcfHeader.format: Map<string, {number: string; type: string; description: string}>` comes from the `##FORMAT` lines, parsed as `##INFO` is (`vcf.ts:51-56`). The detail panel prints its descriptions. `VcfHeader` is public (`src/formats.ts:17`), so this adds a public field (my call).
- Question 4 b (my call): `src/formats/gt.ts` holds `gtIndex`, `decodeGT` and a module-level `gtWindow`. `gtWindow` reads the window's lines, parses each with `parseVcfLine`, decodes its GT into the cells and blanks its `samples` before the next line. So at most one record's sample text is held beyond the line array. Only `host.ts` imports `gt.ts`.
- `gtWindow` reaches the reader's private `TabixFile` through a module-level `WeakMap<VcfReader, TabixFile>` in `vcf.ts`. The constructor fills it, and `src/formats.ts` does not re-export it (my call). A method on the class would keep its imports in `formats.js`: esbuild keeps every method of a bundled class, so the method's import of `gt.ts` stays (recon toy build).
- `one()` (`host.ts:147-151`), the detail lookup, keeps `records` with `samples`, since the detail panel cuts one sample's column from that text.
- Cells: `rows` records by `n` samples, row k at `[k*n, (k+1)*n)`. Above 5,000 records in the window (`DENSITY_ABOVE`, `features.ts:4`) no cells are made. Above `GT_CELLS` in one window, `cells` is empty, and `rows` and `n` say what was skipped. The builder picks how `gtWindow` sizes `cells` before the record count is known. The array sent must be whole: `transferList` copies a view over part of a buffer (`host-util.ts:32-40`).
- `seen` is the mask of the classes in `cells`, bit k for class k, for the legend.
- Genotypes off: no decode, and `variantData` blanks `samples` as today.
- `TrackInfo.samples?: string[]` (`host-util.ts:14`) comes from `#CHROM` and crosses once per track open, for every VCF track (my call): the menu can turn genotypes on later without a new open. Host `open` copies it with the other fields (`host.ts:243`). The prototype first dropped it there, which left sort, filter and the readout dead in Chromium (fixed in `689b191`). Names cross the worker boundary in memory only, and no channel of the leak table reads `TrackInfo`.
- Question 4 a instead: a `genotypes` option on `QueryOptions` returns cells on each `VcfRecord` and leaves `samples` out. `samples` turns optional in `formats.js`, and `gt.ts` enters its closure (guess +500 to 650 bytes). The option becomes documented API.

### Data flow from worker to main thread

- `VariantData.gt?: {n: number; rows: number; cells: Uint8Array; seen: number}` (`data/types.ts`). `cells` rides `transferList`: 16 MB moves in 0.003 to 0.016 ms.
- A job asks for cells through `j.options.genotypes`. `genotypes` stays out of `DRAWN` (`browser.ts:49`), so a toggle refetches. `sampleHeight` joins `DRAWN` and only redraws.
- `GT_CELLS = 16 * MiB` (16,777,216) in `src/formats/limits.ts`, beside the other `MiB` constants of that file (my call; read before approving). The accepted pick says "16 M"; 16,000,000 is the other reading, 4.6% lower.

### Pane cap

The prototype summed cells in arrival order and counted stale data of panes that were navigating, so which panes lost their matrix depended on fetch timing (at 8 regions of 800 variants, 2 or 3 of 8 drew). Its flag never cleared, so a second overflow was silent. The rule (my call):

1. Order: the active pane first, then the rest left to right. The active pane is the pane of `sel` (`browser.ts:92`), else the pane under the last pointer, else pane 0.
2. A pane keeps its cells while the running sum over panes with current data is at most `GT_CELLS`. Current data is held, not pending and not reset. A pane that does not fit loses its whole matrix.
3. The set is decided on each arrival and each layout change: a zoom, a pane added or closed, genotypes toggled. Panes outside it drop their cell bytes, so the held cells stay at most 16 Mi per track. A pane that fits again refetches.
4. The flag clears when the sum fits again and when genotypes turn off. Each overflow episode reports once.
5. Report: the `gtCap` Msg on the `error` event, once per episode, with the pane count, as `modsCut` and `bedpeBad` are emitted (`browser.ts:472-473`). A plain legend note reads `Genotypes drawn in <j> of <k> regions`.

### Drawing

Layout (my call):

- `variantRows(h, on, gt)` gains a third argument (`data/arcs.ts:34-37`). With `gt` true the band is 40 (`BAND_MAX`) when arcs are on and 0 otherwise, the mark sits at band plus 11, and `free` at band plus 22 (`STRIP`). Without `gt` it returns today's values. Today a track without a band gets `free` at `h`, so the matrix would get 0 px.
- Rows start at `free`, under a 1 px `--ak-line` rule. The rows area is the track height less `free`.

| Track | Height | Rows area | Rows at 8 px | at 4 px | at 2 px | at 1 px |
|---|---:|---:|---:|---:|---:|---:|
| Default, no arcs | 200 | 178 | 22 | 44 | 89 | 178 |
| Default, arcs on | 230 | 168 | 21 | 42 | 84 | 168 |
| Largest, no arcs | 1,000 | 978 | 122 | 244 | 489 | 978 |
| Largest, arcs on | 1,000 | 938 | 117 | 234 | 469 | 938 |

- The row offset is clamped to 0 to `listed - rows`, so a short list never scrolls.
- The strip keeps 3d's glyphs, hits, `[`, `]` and the selection ring.

Fill (`fillCells` in `src/browser/draw/genotypes.ts`, measured):

1. One RGBA buffer, `cols = ceil(width)` CSS pixels by the visible rows, and one `Painter.pixels` call of height `rows x rowHeight`. That meets the 3c contract: one cell per CSS pixel column when columns fall at uneven x, and every cell at least 1 CSS pixel on each axis (r3c spec:380-389).
2. Each call spans at least 2 px. Each pixel column gets a list of its covering variants, shortest span first, ties to the later variant, up to 8 (`GT_DEPTH`).
3. For each row and each pixel column that holds a variant, the pixel takes the first candidate with a call. A no call passes to the next candidate. Each pixel is one `Uint32` store.
4. The picture equals drawing longer spans first and points on top. One difference: a column of 9 or more candidates that are all no calls in one row stays blank.
5. No `keep` (see The kept raster of r3c spec:387).

Cost, measured on an Apple M3 Max in headed Chromium 145: the fill takes about 5.5 ns per pixel, 6.6 ms at 978 rows and 3.4 ms at 489 rows (`gt1`, DPR 1). The blit takes 0.0 to 0.2 ms. DPR 2 stays within 0.3 ms of DPR 1, since the buffer is in CSS pixels.

Marks (my call):

- No call draws the background. From 8 px rows, each no-call cell gets a 1 px `--ak-muted` outline.
- The selected variant's column gets a 2-tone outline down the rows, `--ak-bg` inside and `--ak-ink` outside. `--ak-selection` stands only 1.06 to 2.09:1 against the fills.
- On a focused track, the row cursor draws as a 1 px `--ak-ink` line above and below its row.
- Phased and haploid marks are not drawn. They show in the readout and the detail panel; rows under 8 px hold no glyph.
- Sample names never draw on the canvas.
- Density: the fetch is padded by one view on each side (`padWindow`, `host-util.ts:22`), so a centered view of about 1,667 variants fetches past 5,000 records. The track then turns to density, marks and matrix both, and a legend note says `Genotypes show at 5,000 records or fewer in the window`.
