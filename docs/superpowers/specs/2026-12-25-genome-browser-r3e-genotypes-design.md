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
- 2026-12-25: "picks are fine, Q5 yes, delete clones after final review" answers all 7 questions with the recommended option of each. Answered by the maintainer lists them.
- 2026-12-25, "y": this spec is approved, with its 10 calls to read before approving as written. The plan is written next.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, sizes and gates under Node 22.14.0.

Every other choice below is marked "(my call)" and is open to correction at review. A choice that rests on a maintainer answer is marked "(question N)". Maintainer questions, at the end, keeps the figures and options as the record.

### Answered by the maintainer

2026-12-25, "picks are fine, Q5 yes, delete clones after final review":

1. Smallest sample row: 1 px. If a frozen gate fails at 1 px, the floor becomes 2 px.
2. Worker cap: 41,984 stays. A measured release past 40,960 goes to the maintainer for a lever, and past 41,984 the build stops. Precondition: 3g keeps `cram.js` out of the worker row.
3. Entry lever: decided at the measured 3e head, before 3f starts.
4. Decode: an internal function that only the host imports. `VcfReader` and `VcfRecord` keep their public shape.
5. Similarity screen: yes. The 10 corpora are cloned again at their pinned commits for the run on the 3e files, and the clones are deleted after 3e's final review.
6. Wide reads above the 5,000-record cut: accepted, with an ungated benchmark row.
7. Palette A, with no cross rule. The UI spec records the cross distance to `--ak-var-*`, 5.7 light and 7.7 dark, as measured.

## Goals

- `genotypes: true` on a VCF track with sample columns draws one row per sample under the marks strip, with one cell per call at its genomic position.
- The GT field gives 6 call classes: no call, hom ref, het ref/alt, hom alt, het alt/alt and partial. 5 draw in `--ak-gt-*` colors, and no call draws the background.
- Sample rows scroll inside the track by wheel, keys and a touch scrollbar. 978 rows fit a 1,000 px track at 1 px (question 1).
- Rows sort by file order, name or the call at the selected variant, and filter by a name substring. Both stay in memory.
- The pointer readout names the sample, the call class and the variant that the pixel under it shows.
- At 1 region with 1,600 variants in view and 978 rows, pan and row scroll p95 stay at or under the gate limit (16 ms at 120 Hz) on the benchmark machine.
- No sample name, filter text, sort, row offset or row cursor reaches the hash, the share link, the session file, an event or the console. A figure draws the rows as shown, as pixels with no labels, and holds no name or filter text.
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
- Sample names, the filter text, the sort, the row offset, the row cursor or the selected sample in any channel of the table under Session and leak channels. One exception: a figure draws the rows as shown, so its picture follows the sort and offset (Export).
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
- Report lines: an entry above 94,208 goes to the maintainer for a lever, and the build goes on. A worker above 40,960 goes to the maintainer the same way (question 2).
- Question 3: the last task measures the 3e head and reports the 5 entries and the 3f forecast to the maintainer, who picks the next lever before the 3f spec (question 3).
- Only the maintainer raises a cap (`scripts/check-size.mjs:5`). Rows under a cap rise to the next KiB above the measured size (my call, as in 3d).
- Measure the closure after every commit that adds an import under `src/browser/`. In the prototype one import moved `element.js` by +799, then -514 when undone: `GT_CELLS` sat in `gt.ts`, so `browser.ts` pulled the decoder into the entry. `GT_CELLS` lives in `src/formats/limits.ts`, and no entry-side module imports `gt.ts`.
- The worker forecast assumes that 3g keeps `cram.js` out of the worker row. Today's solo worker build (`splitting: false`, `scripts/build-packages.mjs:67`) inlines every `import()`. The 3g spec owns that build change (precondition of question 2).
- The branch is `feat/genome-browser-r3e`, with one PR for the release (overview:50).
- Sonnet implements and reviews each task, and Opus reviews the whole branch. Each Workflow run holds at most 8 concurrent agents and 40 in total.
- There is no version bump, and changelog lines go under `## Unreleased`.
- Question 5: the closing step clones the 10 corpora of `scripts/similarity-corpora-browser.json` at their pinned commits into `../audit-corpora`, as shallow clones, and runs `scripts/similarity-audit.mjs` on the 3e files: `src/formats/gt.ts`, the `vcf.ts` record hunks, `src/browser/draw/genotypes.ts` and `src/browser/data/gtorder.ts`. Only the script reads the folder; no agent opens, lists or searches it. The clones are deleted after 3e's final review.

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
- The kept raster was neither built nor measured. Its canvas is 15.4 MB per track at 1,000 rows by 3,858 px, the padded window of one 1,286 px view. 8 panes split the width, so they hold about the same in total. That sits beside the 16 MiB of cells. With every sample row at 2,504 samples it is 38.6 MB per pane. Sort, filter, row height and the selection outline each rebuild it.
- It would take the fill out of pan frames, the cost that fails at 4x throttle (27.8 ms fill at 1 px).
- The kept raster stays a later option for slow machines, recorded in `docs/performance.md`. Under question 1, a frozen gate that fails at 1 px raises the floor to 2 px instead.

## Design

The names, files and signatures below are mine (my call). 3f to 3h may extend them in their own specs.

### Config and API shapes

- `TrackConfig.genotypes?: boolean`, for `variant` tracks. Unset means off (my call; read before approving). `checkConfig` rejects a non-boolean through `badKey` (`msg.ts:17`), and rejects `genotypes` on a non-variant track or a BEDPE track (my call). Booleans are cleaned with `BOOL` in `session.ts`, as `pairs` is.
- `TrackConfig.sampleHeight?: 'auto' | 8 | 4 | 1` (question 1; read before approving). If a frozen gate fails at 1 px, the set becomes `'auto' | 8 | 4 | 2`. It is checked as `readHeight` is (`config.ts:186`) and cleaned as `readHeight` is (`track-view.ts:114`, `session.ts:25`).
- Auto picks 8 px when every listed sample fits the rows area at 8 px, else 4 px when all fit at 4 px, else the floor. The listed samples are the filtered set.
- `GenomeBrowser.genotypeView(id: string, o: {sort?: 'file' | 'name' | 'call'; filter?: string}): void` orders the rows of track `id` in memory. A filter past 100 characters is cut to 100. On a track without genotypes it does nothing. The element and the wrappers expose it as they expose the other browser methods (my call).
- No method returns sample names, the order or the filter (my call). The page that called `genotypeView` knows what it passed. `exportSvg()` and the PNG export return the picture only: the order as sample indexes stays inside the private `figure()` (`browser.ts:981`), and the `Figure` type is exported from no entry.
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
- Question 4: `src/formats/gt.ts` holds `gtIndex`, `decodeGT` and a module-level `gtWindow`. `gtWindow` reads the window's lines, parses each with `parseVcfLine`, decodes its GT into the cells and blanks its `samples` before the next line. So at most one record's sample text is held beyond the line array. Only `host.ts` imports `gt.ts`.
- `gtWindow` reaches the reader's private `TabixFile` through a module-level `WeakMap<VcfReader, TabixFile>` in `vcf.ts`. The constructor fills it, and `src/formats.ts` does not re-export it (my call). A method on the class would keep its imports in `formats.js`: esbuild keeps every method of a bundled class, so the method's import of `gt.ts` stays (recon toy build).
- `one()` (`host.ts:147-151`), the detail lookup, keeps `records` with `samples`, since the detail panel cuts one sample's column from that text.
- Cells: `rows` records by `n` samples, row k at `[k*n, (k+1)*n)`. Above 5,000 records in the window (`DENSITY_ABOVE`, `features.ts:4`) no cells are made. Above `GT_CELLS` in one window, `cells` is empty, and `rows` and `n` say what was skipped. The builder picks how `gtWindow` sizes `cells` before the record count is known. The array sent must be whole: `transferList` copies a view over part of a buffer (`host-util.ts:32-40`).
- `seen` is the mask of the classes in `cells`, bit k for class k, for the legend.
- Genotypes off: no decode, and `variantData` blanks `samples` as today.
- `TrackInfo.samples?: string[]` (`host-util.ts:14`) comes from `#CHROM` and crosses once per track open, for every VCF track (my call): the menu can turn genotypes on later without a new open. Host `open` copies it with the other fields (`host.ts:243`). The prototype first dropped it there, which left sort, filter and the readout dead in Chromium (fixed in `689b191`). Names cross the worker boundary in memory only, and no channel of the leak table reads `TrackInfo`.

### Data flow from worker to main thread

- `VariantData.gt?: {n: number; rows: number; cells: Uint8Array; seen: number}` (`data/types.ts`). `cells` rides `transferList`: 16 MB moves in 0.003 to 0.016 ms.
- A job asks for cells through `j.options.genotypes`. `genotypes` stays out of `DRAWN` (`browser.ts:49`), so a toggle refetches. `sampleHeight` joins `DRAWN` and only redraws.
- `GT_CELLS = 16 * MiB` (16,777,216) in `src/formats/limits.ts`, beside the other `MiB` constants of that file (my call; read before approving). The accepted pick says "16 M"; 16,000,000 is the other reading, 4.6% lower.

### Pane cap

The prototype summed cells in arrival order and counted stale data of panes that were navigating, so which panes lost their matrix depended on fetch timing (at 8 regions of 800 variants, 2 or 3 of 8 drew). Its flag never cleared, so a second overflow was silent. The rule (my call):

1. Order: the active region first, then the rest left to right. The active region is `this.active` (`browser.ts:90`, set at :197 by a press, a wheel, `,` and `.`). A change of it alone does not decide the set again (my call).
2. A pane keeps its cells while the running sum over the panes in order is at most `GT_CELLS`. A pane counts its held cells. A pane of the last set that is pending a fetch keeps its place and counts its held cells until its data arrives, so a later pane cannot take its slot and lose it again (my call). A reset pane counts 0. A pane that does not fit loses its whole matrix.
3. The set is decided on each arrival and each layout change: a zoom, a pane added or closed, genotypes toggled. Panes outside it drop their cell bytes, so the held cells stay at most 16 Mi per track.
4. A pane that lost its cells to the cap keeps its `rows` and `n` counts. It refetches when a new decision of the set takes it in, as after a region closes, and on its next view change, since `needsFetch` (`host-util.ts:26-29`) returns false for a variant view inside the held window (my call). So closing a region or zooming in brings the matrix back once the windows fit.
5. The flag clears when the sum fits again and when genotypes turn off. Each overflow episode reports once.
6. Report: the `gtCap` Msg on the `error` event, once per episode, with the pane count, as `modsCut` and `bedpeBad` are emitted (`browser.ts:472-473`). A plain legend note reads `Genotypes drawn in <j> of <k> regions`.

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

### Pointer readout and hits

- The readout reads the candidate list of the pixel column under the pointer with the pixel's rule, the first candidate with a call. So it names the drawn variant and scans no records, as the painter contract asks (`painter.ts:127-138`) (my call). The candidate lists of the last draw stay on the cell for this. The prototype's `readCell` scans every variant of the window; it gives way.
- 3 lines, under the 12-line cap: the sample name; the class in words with `, phased` and `, haploid`, colored by its token; `contig:pos REF>ALT`.
- No GT text: a cell is 1 byte. The raw GT shows in the detail panel.
- The strip keeps `readArc` and the 3d hits. The matrix answers only below `free`.
- Sample names reach the readout from the `TrackView`, never through `DrawOpts` (my call). `DrawOpts` is kept as `k.drawn`, and figures build from the track options, so names stay out of every figure path. The prototype passed `gtNames` in `DrawOpts`; that goes.
- Hits: one hit over the rows area, kind `g`, and a `click()` branch beside `c` and `m` (`browser.ts:703-708`) (my call). `Hit.i` indexes records, which are empty above 5,000, so the matrix hit resolves its variant from the candidate list.
- A click on a cell selects that variant, sets the row cursor to that sample and opens the detail panel. Under sort by call the new selection sorts again, and the cursor stays on the clicked sample at its new row, scrolled into view (my call).

### Legend

- One key per class seen in the window, from the `seen` masks of every pane, as 3c's color keys draw. A seen no call shows as a `bg` swatch, which `footer.ts:40` draws with a dashed outline.
- Plain legend notes (overview:156): `Genotypes show at 5,000 records or fewer in the window`; `No GT field in view`; `No sample name holds "<text>"`; `Select a variant to sort by its calls`; `Genotypes drawn in <j> of <k> regions`.
- The note that echoes the filter text lives in the DOM only. A figure draws no legend (`export.ts:29`), and no event carries a note.

### Detail panel

- A click on a cell opens the variant panel with a section `Sample <name>`: every FORMAT key of that sample as given, in monospace, with its `##FORMAT` description (my call).
- With genotypes on, the raw "Samples, as given" block (`detail.ts:130`) gives way to that section, since one record holds 40 KB to 248 KB of sample text at 10,000 samples. Opened without a clicked sample, the section reads `Click a sample row to show its fields` (my call).
- The detail module cuts the clicked sample's column out of the record's `samples` text, which `one()` returns as today.
- The `select` event (`browser.ts:812`) item gains no sample field. The clicked sample lives in the panel DOM only (my call).
- The `detail-*.js` row has 273 bytes left at `822a552`; it rises with the code (no cap).

### Track menu

Variant row of the track menu (UI spec:599), in the lazy `menu-*.js` chunk (my call):

- `Genotypes` check: sets `genotypes: true` or deletes the key.
- `Sample height` radio: Auto, 8 px, 4 px, 1 px (question 1). Shown with genotypes on.
- `Sort samples` radio: File order, Name, Call at the selected variant. Shown with genotypes on.
- `Filter samples` text field, the control of the read filter (`menu.ts:39`), `maxlength` 100. Shown with genotypes on.
- Sort and filter call `genotypeView`. They never write `tv.options`.

### Keyboard, wheel, touch and screen reader

| Input | Action |
|---|---|
| Vertical wheel over the rows | Scrolls by `deltaY / rowHeight` rows, at least 1. At an end the event passes to the page (my call; read before approving) |
| Ctrl or Meta wheel | Zooms, as today (`browser.ts:244-248`) |
| Horizontal wheel, Shift+wheel | Pans, as today |
| Up, Down on a focused genotype track | Moves the row cursor 1 row and scrolls it into view. At an end the key passes to the page (my call) |
| PageUp, PageDown | Moves one page less 1 row |
| Home, End | First row, last row (my call) |
| `s` | Cycles the sort: file order, name, call at the selected variant |
| `[`, `]` | As today: step variants (`browser.ts:211`) |
| Enter | Opens the detail of the selected variant, as today (`browser.ts:212`), with the Sample section of the cursor sample when the cursor is set. Without a selected variant it acts as today |
| Touch | A thin scrollbar at the right of the rows: `aria-hidden`, `touch-action: none`, a 24 px hit area. It also shows the position. A horizontal drag pans as today (my call; read before approving) |

- Plain Up, Down, PageUp, PageDown, Home and End are free on a focused track today (`browser.ts:204-215`). Alt+Up and Alt+Down keep moving tracks.
- `.ak-body` has `touch-action: pan-y` (`src/browser/style.css:254`), so a vertical touch drag scrolls the page. The scrollbar is the touch route to the rows, and the lane `pointerdown` exclusion list (`browser.ts:224`) gains it.
- Live region on a cursor move, with a selected variant on the track: `<sample>, <class in words>, <contig>:<pos>, sample <r> of <n>`, the class being the call at that variant. Without a selected variant: `<sample>, sample <r> of <n>` (my call). After a sort or filter: `Genotypes of <track>: rows 1 to <m> of <n> samples, sorted by name`.
- Enter on a focused genotype track with the cursor set and a selected variant also writes `<sample>, <class>, <locus> <REF>><ALT>` to the live region. The Enter text of the Keyboard section is 3c's alone (`painter.ts:127-138`), so 3e writes its own (my call).
- `aria-keyshortcuts` and the keys sheet (`dialogs-*.js`) list the new keys. The track keeps `role=group`, with `aria-label` `<name> track, <n> samples` (my call).
- A sort or filter change from the menu, `s` or `genotypeView` sets the row offset and the cursor to row 0 (my call). Under sort by call, a new selection on the track sorts again and keeps the cursor on its sample (my call).
- Sort by name: one `Intl.Collator` with `numeric: true`, ties in file order, built once per sort change. It takes 3.5 ms at 2,504 names and 16.9 ms at 10,000 in Node; the prototype's `localeCompare` per pair took 55.3 and 269.5 ms.
- Sort by call ranks hom alt, het alt/alt, het ref/alt, partial, hom ref, no call; ties keep file order. With no selected variant on the track, rows keep file order and the legend note asks for a selection.
- Filter: a name substring, case ignored, at most 100 characters, memory only.

### Tokens and contrast (question 7)

5 tokens, hand-written in the 3 browser blocks of `src/browser/style.css` (light, with `--ak-var-*` near :71; dark near :98; auto-dark near :120) and in `src/browser/colors.ts` (`Colors.gt`, `LIGHT`, `readColors`). `src/tokens.json` and `src/style.css` stay as they are (overview:74). Names hold no digits, because `tests/tokens.test.ts` reads names with `[a-z-]+`.

Palette A (question 7). Light bg `#ffffff`, panel `#f6f8fb`; dark bg `#172333`, panel `#1d2b3c`:

| Token | Class | Light | On bg | On panel | Dark | On bg | On panel |
|---|---|---|---:|---:|---|---:|---:|
| `--ak-gt-ref` | hom ref | `#818174` | 3.94 | 3.71 | `#7d7268` | 3.38 | 3.06 |
| `--ak-gt-het` | het ref/alt | `#803009` | 8.96 | 8.42 | `#efc37e` | 9.65 | 8.73 |
| `--ak-gt-alt` | hom alt | `#534ef5` | 5.56 | 5.23 | `#a098c1` | 5.86 | 5.30 |
| `--ak-gt-mixed` | het alt/alt | `#1d565f` | 8.24 | 7.74 | `#26dafe` | 9.47 | 8.57 |
| `--ak-gt-part` | partial | `#9f40a8` | 5.57 | 5.23 | `#bc41c8` | 3.57 | 3.23 |

| Measure | Light | Dark |
|---|---|---|
| Least distance among the 5: normal / deut / prot / trit | 17.9 / 12.1 / 12.2 / 12.2 | 16.0 / 12.0 / 16.4 / 12.7 |
| Least distance to the 6 `--ak-var-*`: normal / deut / prot / trit | 9.7 / 5.7 / 5.9 / 7.3 | 8.7 / 7.7 / 7.9 / 7.6 |
| Hom ref to no call (the background) | 40.1 | 31.1 |
| No-call outline `--ak-muted` on bg / panel | 5.48 / 5.15 | 7.71 / 6.98 |

- Distance is the least pairwise OKLab x 100 after Machado 2009 at severity 1, as in UI spec:165-183.
- Rules (my call): every class stands at 3:1 or more on `--ak-bg` and `--ak-panel` in both themes (UI spec:108). The least distance among the 5 under normal, deuteranopia and protanopia is at least 11, as for bases and variant classes. A tritanopia figure is recorded beside it; the UI spec has no tritanopia model today.
- No cross rule against `--ak-var-*` (question 7). The UI spec's one cross-set rule, Mismatch against bases, takes 11 (UI spec:175, :181), and reads no longer draw `--ak-mismatch` (UI spec:56). The UI spec records 5.7 light and 7.7 dark for call classes as measured figures. The matrix and the marks strip never share a pixel row, and the legend names both.
- Dark hom ref on `--ak-hover` is 2.34:1. Hover is a state of the row list, and tracks have none.
- The UI spec gets 5 token rows in section 1, one `Call classes` row per theme in the color-vision table, and a tritanopia note.
- A token test follows `tests/browser-mods.test.ts:80-91`. A docs test follows the 3b mod-token test at `tests/docs-genome-browser.test.ts:361-374`.
- The palette came from a heuristic search, and its hue families are a guess about meaning. The Playwright spec saves a screenshot of the matrix in both themes for a visual check at review (my call).

### Messages

Each is a 3-part `Msg` in `src/browser/msg.ts`, listed in `msgs.ts` and sampled in `tests/messages.test.ts`:

- `gtCap`: what `Genotypes of <file>`; cause `<n> calls in <k> regions pass the limit of 16,777,216 per track, so <j> of <k> regions draw no rows`; fix: zoom in, close a region, or set `genotypes: false`.
- `gtNone`: `genotypes: true` on a file with no sample columns; the track draws its marks only.
- `gtSvg`: what the track file; cause the merged run count against 200,000; fix: export PNG, zoom in or raise the sample height.
- Reused as they are: the `too-large` plain-file message (`tabix-file.ts:24`), the truncation note (`track-view.ts:193`, which names both query caps) and the SVG cap text.
- No Msg, note or event text holds a sample name or the filter text.

### Limits

| Limit | Value | Where | For genotypes |
|---|---|---|---|
| `GT_CELLS` | 16,777,216 cells per track across panes | new, `src/formats/limits.ts` | 16 MiB held on the main thread: 1,677 records at 10,000 samples, 6,700 at 2,504 |
| `DENSITY_ABOVE` | 5,000 records per pane | `features.ts:4` | Binds before the cell cap below 3,355 samples per pane; the padded fetch counts |
| `QUERY_BYTES` | 256 MiB per query | `limits.ts:2` | About 1,080 records of 248 KB lines (10,000 samples, rich FORMAT); past it the window truncates with today's note |
| `PLAIN_CAP` | 64 MiB | `limits.ts:2` | An unindexed cohort above it fails with `too-large` |
| `SVG_CELLS` | 200,000 rects | `painter.ts:31` | See Export |
| `HEIGHT_MAX` | 1,000 px | `track-view.ts:18` | 978 rows at 1 px |
| `GT_DEPTH` | 8 candidates per pixel column | new, `draw/genotypes.ts` | See Fill |
| Filter | 100 characters | new | Memory only |

- Question 6: the 5,000-record cut stays after the read. 8 regions of 2,000 variants read about 40 MB of text each and draw 1 matrix in 4.4 s cold (prototype). An ungated benchmark row records it. Worker RSS in a browser was not measured; in Node it grew 2 to 4 times the window text (38.2 MiB of text, 161 MiB growth).
- A marks-only track on the same file pays the same read today, since density mode needs every record's position.

### Session and leak channels

- `STATE_KEYS` (`session.ts:9`, 32 keys ending with `arcs`) gains `genotypes` and `sampleHeight` only. `cleanState` keeps only `STATE_KEYS`, so the `gb` version stays 1 (my call).
- Never in any channel: sample names, the filter text, the sort, the row offset, the row cursor and the selected sample. The one exception is the figure picture, which draws the rows as shown, with no labels (Export). They live in memory fields of `TrackView` (`gtRow`, `gtCursor`, `gtOrder`, `gtSort`, `gtFilter`) and die with the page.
- They also stay off `tv.options`. `exportSession` spreads `portable(tv.options)` into the session file (`browser.ts:976`), so any option key reaches the file even outside `STATE_KEYS`.

| Channel | Where | Rule | Test |
|---|---|---|---|
| `gb` hash | `writeHash` `browser.ts:821`; `getState` :947-952 copies `STATE_KEYS` | `genotypes` and `sampleHeight` only | `browser-session.test.ts` |
| Share link and panel | `browser.ts:1001-1002`; list `dialogs.ts:82` | Same state | `mask-exports-links.test.ts` |
| `stateText` | `session.ts:52`, shown `dialogs.ts:84` | Same state | `browser-session.test.ts` |
| Session file | `exportSession` `browser.ts:973-979` | The memory fields stay off `tv.options` | new privacy test |
| `state` event | `browser.ts:352`, :817 | Same payload as the hash | new privacy test |
| `error` events | `browser.ts:140-159`, 472-473, 509, 514, 610, 912 | A Msg names the track file and counts, never a sample | new privacy test |
| `select` event | `browser.ts:812` | No sample field in the item | new privacy test |
| Console | no `console.*` in `src/browser`, `src/formats`, `src/browser-cli` | No debug line; no timing hook ships | new privacy test (spies, zero calls) |
| Legend notes | `footer.ts:6-36` | DOM only; figures draw no legend | none |
| Detail panel | `detail.ts:130` | DOM only | none |
| CLI `genome-browser check` | `src/browser-cli/check.ts` | Prints the sample count and the first duplicate's column position, never an ID | `cli-check.test.ts` |
| PNG and SVG | `figure()` in `browser.ts` near :985; `export.ts:56-60` | The picture follows the shown order and offset; no row labels; names and filter text never enter the figure options | `figure-export.test.ts` |

- Share panel: the Never list (`dialogs.ts:82`, UI spec:617) gains `Sample names, the sample filter, the sort and the row position`, and one line says they are never in the link (my call; read before approving). `Sample columns of VCF files` stays in the list.
- Why the read filter differs: a read filter such as `RG:NA12878` is one value the user typed, and it sits in `STATE_KEYS` (UI spec:617). A sample filter, sort or order draws on the whole roster of a VCF header, and a sort by call shows which samples carry a call at a variant. A typed filter cannot be told apart from a prefix of many names, so the whole class stays out.
- A structural test: after every genotype call, every key of `tv.options` is a `TrackConfig` key that `checkConfig` accepts. A name field added later as an option then fails the test.

### Export

- `figure()` draws the visible rows only, at the current size, in the current order from the current offset. `figure()` builds track options from `tv.options` (`browser.ts:985`), where the order and offset never sit, so the `Figure` track entry gains a row field: the offset, the row height and the order as sample indexes (my call). It holds no name and no filter text.
- PNG draws the matrix through the canvas `Painter.pixels` (`painter.ts:64-75`; no cell cap, 16,384 px per side). A figure without the matrix would misstate the view.
- SVG: before the matrix, the SVG painter checks the merged run count against the `SVG_CELLS` left. Over it, the cells are skipped, the marks strip stays, and one text line reads `Genotype rows are not in this SVG; export PNG`. The browser emits one `error` event with `gtSvg`. Today `figureSvg` (`export.ts:71`) and `exportSvg` (`browser.ts:988`) do not catch the `RangeError` that `SvgPainter.pixels` throws (`painter.ts:112`).
- Sizes: at 1 px rows, 200 variants by 978 rows export 180,836 rects in 75 to 110 ms; 2,000 variants need 656,581. At 4 px rows, 2,000 variants export 165,370.
- No row labels, and names never enter the figure options.
- Rejected: an embedded image, which needs a PNG encoder in the Node and jsdom path; refusing the whole SVG, which drops every other track of the figure.

### JBrowse import

Pages read on 2026-12-25: `jbrowse.org/jb2/docs/config/linearvariantdisplay/`, `/config/varianttrack/`, `/config_guides/variant_track/` and `/config/vcftabixadapter/`. `/config/linearmultisamplevariantdisplay/` and `/config/linearmultisamplevariantmatrixdisplay/` return 404. The fetch tool paraphrases, so the builder re-reads the slot names.

| JBrowse input | This browser |
|---|---|
| `genotypes.show: true` on a `LinearVariantDisplay` of a `VariantTrack` on `VcfTabixAdapter` or `VcfAdapter` | `genotypes: true` (read before approving) |
| `genotypes.show: false` or absent | Nothing: off is the default. `LinearVariantDisplay` is the display of every `VariantTrack`, sites-only files included, and the import reads no file to count samples (my call) |
| `LinearMultiSampleVariantDisplay`, `LinearMultiSampleVariantMatrixDisplay`, older names on no page that resolves | `genotypes: true`, flagged unverified in the reference (my call) |
| `ChordVariantDisplay`, `LinearMarkDisplay` | Dropped; the `displays` skip stays |
| `genotypes.reference.show`, `rows.field`, `rows.color`, `rows.axis.*`, `rows.step`, `facet`, `filter`, `encoding.color`, `legend`, `records`, `variantLayout`, `connectors`, `runClustering`, `clusterRegion`, `height`, `heightMode`, `growMaxHeight`, `samplesTsvLocation` and `pedigreeLocation` on a variant adapter, and the older slots `renderingMode`, `showReferenceAlleles`, `referenceDrawingMode`, `rowHeight`, `colorBy`, `groupBy`, `showTree`, `featureColor` | Skipped under one new `SKIP` key, `genotypeSettings`, once per track as `many()` does (`jbrowse.ts:173`). The text ends with what to do: set `genotypes` on the track in `browser.json` (my call) |
| `tooltip.show`, `fetchSizeLimit`, `forceLoad` | Dropped silently: the browser has its own readout and byte caps |

- `rows.step` maps to nothing: its unit and default are on no page read.
- JBrowse `height` stays unmapped, since `variantRows` splits the track height (my call).
- `SKIP.samplesTsvLocation` (`jbrowse.ts:30`) names `MultiWiggleAdapter` only (:103). Its text widens to both adapters (my call).
- `VcfTabixAdapter` and `VcfAdapter` map already (`jbrowse.ts:76`). `ORD.trk` gains `genotypes` after `arcs` (`jbrowse.ts:222`).
- The 3d test that expects `displays of track sv` skipped beside a mapped arc display stays (`tests/jbrowse-import.test.ts`, near line 408).
- The `jbrowse.js` row has 314 bytes left. The recon guessed 250 to 400 bytes; the row rises by up to 512 if the measure passes it (my call).

### CLI check

- No new check name. `CheckName` has 7 (`src/browser-cli/check.ts:14`), and `tests/cli-check.test.ts:73` pins 7 ok rows (my call).
- For a `--config` VCF track with `genotypes: true`, the `format` row reads the header from the first 65,536 body bytes, inflating BGZF block 1 with `node:zlib`; today the check never inflates (my call). The row adds the sample count and whether a `##FORMAT=<ID=GT` line exists, as `BGZF, 2,504 samples`.
- It warns when the file has no sample columns or no GT line. When the header passes 64 KiB, it says the samples were not counted. 10,000 IDs make an 80 to 100 KB `#CHROM` line (guess).
- Duplicate sample IDs: the row prints the count and the first duplicate's column position, never the ID.
- The `cli.js` row has 656 bytes left; the recon guessed 300 to 500 bytes for the count line.

### Fetch gate

Genotype tracks fetch as VCF tracks do today, with no per-origin gate (my call; read before approving). The overview leaves this choice to the 3e spec (overview:62). 2 of 3 recon reports chose the gate (`FETCH_MAX` 6, `limits.ts:6`), because 8 panes send 8 parallel Range requests per track and a genotype read is the largest per request. The third chose no change, because the cost is the bytes read, which the request count does not change. Measured: the fetch alone replays in 8 to 158 ms against worker reads of 54 to 4,401 ms, and panes read in turn in the worker. So the gate would reorder requests with no visible change in load time (guess).

### Interfaces for 3f to 3h

- `VariantData.gt` and `TrackInfo.samples`. A later release that draws per-sample data reads them.
- `variantRows(h, on, gt)`. 3f's links and split view keep the strip at `mark`.
- The pane-cap rule: a later per-track byte cap across panes follows the same order, reset and report rule (my call).

### Files and hunks

- Formats: `src/formats/gt.ts` (new: `gtIndex`, `decodeGT`, `gtWindow`), `vcf.ts` (8-field split, `parseVcfLine`, the `WeakMap`, `VcfHeader.format`), `limits.ts` (`GT_CELLS`).
- Worker side: `src/browser/host.ts` (`gtWindow` on the window fetch, the `open` copy at :243, `variantData` at :54-56), `host-util.ts` (`TrackInfo.samples`).
- Data and draw: `data/types.ts` (`VariantData.gt`), `data/gtorder.ts` (new: sort and filter), `draw/genotypes.ts` (new: `fillCells`, `drawMatrix`, the readout branch, `GT_DEPTH`), `draw/variant.ts`, `data/arcs.ts` (`variantRows` with `gt`), `painter.ts` (readout branch at :139-140, `DrawOpts` row fields, the SVG run check).
- View: `track-view.ts` (height, legend, memory fields, scrollbar), `browser.ts` (keys, wheel, the pane-cap rule, `genotypeView`, live text, the flag reset), `colors.ts` (`Colors.gt`, `LIGHT`, `readColors`), `src/browser/style.css` (10 values in 3 blocks, the scrollbar), `session.ts`, `config.ts`, `types.ts`, `msg.ts`, `msgs.ts`, `export.ts`.
- Lazy chunks: `menu.ts` (4 rows), `detail.ts` (the Sample section), `dialogs.ts` (keys sheet, share lists).
- Wrappers: `genome-browser-element.ts` and the React, Svelte and Vue entries expose `genotypeView` as they expose the other methods.
- Import and CLI: `src/browser/jbrowse.ts`, `src/browser-cli/check.ts`.
- Scripts: `scripts/browser-fixtures.sh` and `.mjs` (mode `gt`), `scripts/genome-browser-benchmark.mjs` (3 gates, 3 ungated rows), `packages/genome-browser/size-budget.json`.
- Demo: `demo/public/browser/cohort.vcf.bgz` with its `.tbi` and generator, and `examples/browser/main.ts`.
- Not edited: `src/tokens.json`, `src/style.css`, `src/genome/`, `tests/tokens.test.ts`.
- The prototype's `scripts/genotype-fill-gate.mjs`, `scripts/genotype-perf-gate.mjs`, `scripts/genotype-gt1-gate.mjs`, `tests/gt-proto.test.ts` and its timing hooks (`__GT_OLD`, `gtRh`, `tm`, `__GT_T`) reach no real branch. The plan may read `822a552` for reference; the build writes its own code and tests.

### Docs to update

- `docs/reference/genome-browser.md`: replace "Sample columns are not drawn" (:109) with a Genotypes section: the option, the classes, row height, scrolling, sort and filter, the caps, the density cut, what never leaves memory.
- `docs/reference/genome-browser-guide.md`: a genotype track example.
- `docs/reference/genome-browser-cli.md`: the `format` row's sample count, and the skip list (:193) with `genotypeSettings`.
- UI spec: tokens in section 1 near the variant rows (:70-75); the color-vision table (:165) with `Call classes` rows and a tritanopia note; Pointer (:575); Footer (:581); Track menus, Variant row (:599, pinned from `tests/docs-genome-browser.test.ts:524`); Detail panel (:606); Share rules (:617); `interface Colors` (:673); the sentence "tracks never scroll inside" (:729), which 3e makes false; Touch (:745); section 7 rows (:762-763) and bullets (:776-777); section 9 (:791, :794).
- `docs/performance.md`: the 3e size rows, the fill figures, the `gt1` result at 4x throttle, and the kept raster as the open route for slow machines.
- `docs/source-similarity-audit.md`: a `### Release 3e files` section with the run, as for 3d (`docs/source-similarity-audit.md:186`). Beside it go `docs/source-similarity-results-browser-3e.json`, its `package.json` entry next to the 3d one (`package.json:21`) and a docs test next to the 3d one (`tests/docs-genome-browser.test.ts:416-419`) (question 5).
- `CHANGELOG.md`, under `## Unreleased`.
- `CLAUDE.md`, the genome browser paragraph: `gt.ts`, the `genotypes` option and the rule that sample names stay in memory.

### Fixtures

- `tests/fixtures/browser/variants.vcf`, `crlf` and `svs` have 8 columns and no `##FORMAT` line. They stay: 3d pinned the 49 records of `variants.vcf` in 6 test files, and `browser-fixtures.test.ts` byte-compares it.
- New mode `gt` in `scripts/browser-fixtures.sh` (modes at :2), with `need="node bgzip tabix bcftools"` and a `--gt` flag in `scripts/browser-fixtures.mjs`, seed 20261225, files in `tests/fixtures/browser/gt/` (my call). `browser-fixtures.test.ts` compares the default-mode files, so the `gt` files come from the flag only.
- `gt/gt.vcf`, and `gt/gt.vcf.gz` with `.tbi`: about 12 samples and 40 records that bcftools reads. One row per line of the decode table that bcftools accepts, a multi-allelic record with `*`, a symbolic `<DEL>` with END, a BND pair (band and matrix), CRLF lines, GT not first, FORMAT without GT, a short row, and `0/1|2`.
- `gt/odd.vcf`, with a `##fileformat=VCFv4.4` header: every row that the installed bcftools rejects or rewrites. A scratch run of bcftools 1.25 aborted on `A/B`, `0/*` and a leading `|` under a 4.3 header, and printed `/0|1` as `0|1` under 4.4. The fixture script checks each `gt/gt.vcf` row with bcftools and the builder moves any row it rejects or rewrites, the short row, CRLF lines and GT not first included. The test holds their expected class and bits by hand, from the decode table (my call). The reader decodes every `fileformat` version the same way.
- `gt/none.vcf` (no sample columns) and `gt/dup.vcf` (2 equal sample IDs).
- `gt/cohort.vcf.gz`: 1,000 samples by 200 records for the Playwright spec, with `GT:AD:DP:GQ:PL` on some records so that one record spans 2 BGZF blocks. No test covers a spanning record today (my call).
- The fixture set has 788,139 bytes left under its 3 MiB test (`tests/browser-fixtures.test.ts:146-149`).
- Expected values for `gt/gt.vcf` and `gt/cohort.vcf.gz` come by an independent route: `bcftools query -f '[%SAMPLE\t%GT\n]'` text per file, and per-class sample lists from `bcftools query -i` with GT keywords. The builder checks the keyword set against the installed bcftools first.
- Privacy fixture: sample IDs `ZZ_SENTINEL_A` and `ZZ_SENTINEL_B`, filter string `ZZ_FILTER`.
- Demo: `demo/public/genome/synthetic.vcf.bgz` does not fit the browser demo; 4 of its 80 records fall inside the demo contigs (chr1 200,000 and chr2 60,000 in `demo/public/browser/ref.2bit`). A new synthetic `demo/public/browser/cohort.vcf.bgz` holds about 120 records over both contigs and 300 samples, labeled synthetic, and backs a genotype track in `/examples/browser/` (my call). `check:datasets` does not hash it, since `demo/public/alignments.json` lists no browser file. The demo file list in `tests/genome-browser.spec.ts:58` changes.

### Tests

| File | Asserts |
|---|---|
| `tests/browser-genotypes.test.ts` (new) | Every decode table line, the phased and haploid bits, `gtWindow` against the `bcftools query` text, `fillCells` against a reference loop on 3 random sets with overlapping spans and no-call bytes (identical pixels), the readout naming the drawn variant, the layout rows of Drawing, sort and filter order |
| `tests/browser-genotypes-privacy.test.ts` (new) | `exportSession()` JSON, every `state` payload, every `error` event (message and fix, the duplicate-ID and cap cases included), the `select` item and console spies hold no sentinel. The `tv.options` key test |
| `tests/browser-genotype-cap.test.ts` (new) | 8 panes with data in shuffled arrival orders keep the same pane set; the active pane keeps its matrix; after a zoom that fits, a second overflow emits a second error |
| `tests/browser-session.test.ts` | `STATE_KEYS` holds `genotypes` and `sampleHeight` and no name, filter, sort or offset key. After `genotypeView` and a scroll, `getState()`, `stateText` and the decoded hash hold no sentinel. `cleanState` drops a hostile `gtFilter` key |
| `tests/figure-export.test.ts` | 200 variants by 200 samples at 1 px: no throw, at most 200,000 rects, no sample name. 2,000 variants by 2,504 samples: no throw, the omission line, the strip, no matrix rects. A recording painter on the PNG path: `pixels` called once, `cols * rows * 4` equal to the `rgba` length. Filter and sort set: the SVG text holds neither the filter string nor a sample name |
| `tests/cli-check.test.ts` | `genome-browser check` on the fixtures, text and `--json`: stdout and stderr hold no sentinel; duplicate IDs print count and position only; 7 check names |
| `tests/mask-exports-links.test.ts` | The share link and the session file after genotype use hold no sentinel |
| `tests/docs-genome-browser.test.ts` | `Sample columns of VCF files` stays among the 37 pinned strings (:242-244); the new Never line matches `dialogs.ts:82`; the call-class token rows; the live size rows and gate count |
| `tests/jbrowse-import.test.ts` | The mapping table of JBrowse import |
| `tests/messages.test.ts` | `gtCap`, `gtNone`, `gtSvg` in the 3-part style |
| `tests/genome-browser-genotypes.spec.ts` (new) | Chromium and WebKit: the demo genotype track draws, wheel and keys scroll the rows, sort and filter reorder them, the readout names the sample, axe in light and dark at 1280 and 400 px, screenshots in both themes |

With the option off, these stay unchanged: `tests/browser-one-region.test.ts` (calls, 5 job fields and `getState` on `variants.vcf`), `browser-draw.test.ts:139-167` and :556-630, `browser-data.test.ts:360-361` (`variantRows`), `browser-config.test.ts:220-221` (`varHeight`), `browser-size.test.ts:77-89`, `browser-session.test.ts:249-251` (a 29,274-character state), `browser-ui.test.ts:127` (menu radiogroups), and `genome-browser.spec.ts:58`, :108-111 and :140. `tests/browser-session.test.ts` and `tests/messages.test.ts` take one line each for the new key and Msg, as in the prototype.

## Acceptance gates

At the branch head, under Node 22.14.0:

- `npm test`, `npm run check`, `npm run check:quality`. Knip lists no unused `GT_*` constant; the prototype left 8.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass or the RR-8 timeout only; CI passes.
- `npm run benchmark:genome-browser`: 34 of 34 gates, the 31 of today, `gt1`, `gt8` and `gtScroll`, frozen in `docs/genome-browser-benchmark-results-3e.json` on a quiet machine (1-minute load at most 16).
- `npm run check:size` and the cap test: each entry at most 95,232 and `browser-worker.js` at most 41,984.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- A VCF track without `genotypes: true`: `one-region.json` unchanged, and the 1-region tests above pass unchanged.
- The decode of `gt/gt.vcf` and `gt/cohort.vcf.gz` equals the `bcftools query` text, and the decode of `gt/odd.vcf` equals its hand-written expected values.
- Every call-class token stands at 3:1 or more on `--ak-bg` and `--ak-panel` in both themes, with least distance 11 or more under the 3 spec visions.
- `git diff master -- src/genome src/tokens.json src/style.css` is empty, and genome-canvas `genome-worker.js` keeps its `1355a65` size.
- The `formats.js`, `jbrowse.js`, `cli.js`, `host-*.js` and glob rows are re-measured and written in `size-budget.json`.
- The similarity record and its results file exist (question 5). The 10 clones are deleted after 3e's final review.

Benchmark gates (my call). Each runs on `.bench/browser/cohort.vcf.gz`, at track height 1,000, DPR 1, the floor of question 1, with `genotypes: true`:

- The file comes from a seeded generator: 16,000 variants on `chr1` (length 2,000,000) at positions `1000 + 100 v`, REF `A`, ALT `G`, FORMAT `GT`, 2,504 samples named `NA00000` to `NA02503`. Each call is drawn uniformly from the 13 strings `0|0` (7 times), `0|1` (2 times), `1|0`, `1|1`, `./.` and `0/1`, with the LCG `x = (1664525 x + 1013904223) mod 2^32` from seed 12345. Then bgzip and tabix. About 19 MB.
- `gt1`: 1 region `chr1:920001-1080000`, 1,600 variants in view, 4,800 records fetched. 600 animation frames of one wheel event with `deltaX` 6, bounded to the fetched window. Gate: the p95 `requestAnimationFrame` interval at most `max(16, 1.1 x refresh)`, the existing limit (`scripts/genome-browser-benchmark.mjs:341`).
- `gt8`: 8 regions of 250 variants each, away from the contig start, the same pan and gate. 6,000 records and 15,024,000 cells, under `GT_CELLS`.
- `gtScroll`: the `gt8` layout, 240 wheel events of one row each, one per frame, the same gate.
- `ok` also needs the in-page matrix count to equal the planted pane count and no `gtCap` emit.
- Ungated rows: the cold first draw of the `gt1` window (740 ms at 4,000 records in the prototype), SVG export of 1 region, and the cold read of 8 regions of 2,000 variants (4.4 s in the prototype) with its matrix count (question 6).
- Under question 1, if a frozen gate fails at 1 px, the floor becomes 2 px, the option set changes as in Config and API shapes, and the gates freeze again at 2 px.

## Left to the builder

- The exact `Msg`, note, menu, live-region and readout texts, in the 3-part style.
- The loci of `gt8`, away from the contig start and its pads.
- How `gtWindow` sizes `cells` before the record count is known, and where the candidate lists of the last draw live.
- The bcftools GT keyword set, checked against the installed version.
- The JBrowse slot names, after re-reading the 4 pages listed under JBrowse import.
- The section numbers of VCF 4.4 and 4.5 for the leading phase mark, after re-reading both PDFs.
- The scrollbar's look, within the existing `--ak-*` tokens.
- The size of `gt/cohort.vcf.gz`, within the 788,139 bytes the fixture test leaves.
- The task split inside each lane.

## Estimates

Bytes start from the clean prototype `822a552`, measured: `element.js` +2,713, `browser-worker.js` +642, `formats.js` +66, `host-*.js` +580, `genome-browser.global.js` +3,554, `style.css` +89. The prototype lacks the scrollbar, the keys of Keyboard beyond PageUp and PageDown, the row cursor, the readout from the candidate list, the pane-cap rule, the menu rows, the detail section, `gtNone` and `gtSvg`, the SVG run check, the live text, the JBrowse rows and the CLI count. So the release figure comes from the measured prototype-to-actual ratios of 3a, 3b and 3d:

| Path | Entry ratio | Worker ratio | `element.js` after 3e | Worker after 3e |
|---|---:|---:|---:|---:|
| L: mean of 3a and 3b | 1.19 | 1.48 | 87,537 | 39,018 |
| M: mean of 3a, 3b and 3d | 1.50 | 1.62 | 88,383 | 39,108 |
| H: 3d | 2.13 | 1.76 | 90,077 | 39,199 |

- No path reaches 94,208 in 3e. With 2.36 in place of 2.13 (3d with its lazy chunks counted), H gives 90,707.
- The other entries after 3e, L to H: `index.js` 86,152 to 88,693, `react.js` 87,220 to 89,760, `svelte.js` 87,022 to 89,562, `vue.js` 87,364 to 89,904.
- Each row rises to the next KiB above its measured size. The worker row passes 38,912 on every path and rises to 39,936.
- `host-*.js` sits 12 bytes under its 15,360 row at `822a552`, so its row rises (no cap).
- `formats.js`: 23,674 measured; the refactor of question 4 is a guess near that, against its 24,576 row.
- `genome-browser.global.js`: 160,038 (L) to 163,366 (H), under 204,800. `style.css` stays near 6,587.
- Glob rows with little room at `822a552`: `dialogs-*.js` 126 bytes, `detail-*.js` 273, `menu-*.js` 859. The menu rows (guess +450 to 700) and the keys-sheet lines (guess 60 to 90 bytes a row) land there. Glob rows have no cap.

Forward, for question 3. The 3f and 3g steps are the overview guesses (2,400 and 250 entry, 500 and 300 worker) times each path's guess ratio (L 2.41, M 2.48, H 2.78 entry; L 1.21, M 1.46, H 1.61 worker). 3h is this page's guess: 2,600 entry and 300 worker.

| After | `element.js` L | M | H | Worker L | M | H |
|---|---:|---:|---:|---:|---:|---:|
| 3e | 87,537 | 88,383 | 90,077 | 39,018 | 39,108 | 39,199 |
| 3f | 93,322 | 94,327 | 96,754 | 39,621 | 39,838 | 40,004 |
| 3g | 93,925 | 94,946 | 97,450 | 39,983 | 40,276 | 40,487 |
| 3h, guess | 100,192 | 101,385 | 104,684 | 40,345 | 40,714 | 40,970 |

- 3f passes 94,208 on M (by 119) and H. H also passes the 95,232 cap at 3f. L first passes 94,208 at 3h.
- M's 119 bytes rest on a guessed 3f step, so its error is likely larger than 119 bytes (guess).
- The worker stays under 41,984 on every path through a guessed 3h; the least room is 1,014 (H). H at a guessed 3h passes the 40,960 report line by 10.

Tasks: about 17 (opinion), in 3 lanes and a closing step:

- Lane F, formats and worker, 4 tasks: the decode and `gt.ts`; the `vcf.ts` split, `parseVcfLine` and `VcfHeader.format`; `gtWindow`, `TrackInfo.samples` and `VariantData.gt` in the host; the CLI check.
- Lane D, draw, 4 tasks: `variantRows` with `gt` and the layout; `fillCells` and `drawMatrix` with the marks; the readout and hits from the candidate list; tokens, `Colors.gt` and export.
- Lane U, UI, 5 tasks: config, session and options; the pane-cap rule and Msgs; wheel, keys, scrollbar and live text; menu, legend and detail; the JBrowse import.
- Closing, 4 tasks: fixtures, demo and the Playwright spec; the benchmark gates; docs, UI spec, the similarity record and size rows; the privacy tests and re-pinned tests.

## Calls to read before approving

6 calls change what a user sees or does after the upgrade:

1. Genotypes stay off until `genotypes: true`. JBrowse draws genotype rows when `genotypes.show` is unset on a VCF with 2 or more samples, so a JBrowse user sees no matrix here by default.
2. A vertical wheel over the rows scrolls the samples and reaches the page only at an end. Today a vertical wheel always scrolls the page (`browser.ts:244-248`).
3. Row heights are `'auto' | 8 | 4 | 1`. A recon report proposed `Auto, 12, 4, 1 px` like Read height; the UI spec holds no sample row height. 8 px fits 122 rows at 1,000 px, and 12 px fits 81.
4. Touch gets a new scrollbar at the right of the rows. Its bytes are a guess (400 to 650 with the wheel code).
5. At JBrowse import, `genotypes.show: true` and the older multi-sample display names turn genotypes on. The 3d import drew marks only.
6. The share panel shows every user a new Never-list item and one new line after the upgrade, genotypes on or off.

4 calls depart from text approved earlier or relax a rule:

7. `GT_CELLS` is 16,777,216. The accepted pick says "16 M", and 2 recon reports read it as 16,000,000.
8. Genotype tracks take no per-origin fetch gate, against 2 of 3 recon reports (Fetch gate).
9. The matrix fills per draw and passes no `keep`, against the kept raster that r3c spec:387 plans for 3e (The kept raster of r3c spec:387).
10. A figure draws the sample rows in the shown order from the shown offset, with no labels. So a PNG or SVG of a sort by call shows which rows carry a call, in picture form. The order as sample indexes stays inside the private `figure()`. The other way is file order from row 0, a figure that differs from the view (Export).

## Maintainer questions

All 7 were answered on 2026-12-25 with the recommendation of each. The figures and options stay below as the record. Figures come from one Apple M3 Max with a 120 Hz display, in headed Chromium 145, unless marked otherwise.

### 1. The smallest sample row

Answer (2026-12-25): a, a 1 px floor; the frozen gates decide, and a failure raises the floor to 2 px.

- `gt1` (1,600 centered variants, a view reachable at any locus, 978 rows at 1 px): 8 of 8 runs pass at normal speed, worst p95 interval 9.4 ms. Draw p95 is 7.8 ms at 1 px, 0.5 ms under one 8.3 ms vsync, and 4.2 ms at 2 px.
- `gt1` at 4x CPU throttle: 8 of 8 fail. At 1 px the median interval is 33.3 ms (30 Hz) and the fill 27 ms. At 2 px the median is 16.7 ms and the p95 23.3 to 25.1 ms. 4 px was not run at 4x (guess: about 10 ms draw).
- The fill gate's 54 runs that drew a matrix pass at 1, 2 and 4 px, worst p95 interval 10.1 ms.
- The fill cost follows the rows drawn. A default 200 px track draws 178 rows at 1 px, about 1.2 ms (guess, scaled from `gt1`).
- The 60 Hz verdict is inferred on a 120 Hz display. The throttle scales JS time and leaves GPU raster out.
- Options:
  - a. 1 px floor: 978 rows at 1,000 px, so a 2,504-sample cohort fills 2.6 pages. On a 4x slower CPU a 1,000 px track runs at 30 Hz.
  - b. 2 px floor: 489 rows, 5.1 pages. It holds a 60 Hz median at 4x and still fails the gate there.
  - c. 4 px floor: 244 rows, 10.3 pages. It passes even with the old loop. Not run at 4x.
- No tested floor passes on a 4x slower CPU. The floor sets how far a slow machine falls. The kept raster of r3c spec:387 is the unmeasured route by which a slow machine could pass at 1 px.
- The benchmark runs on this same machine, so the fallback of option a will probably not fire.
- Recommendation (my call): a. The plan freezes `gt1`, `gt8` and `gtScroll` at 1 px, and their result decides: if one fails, the floor becomes 2 px.

### 2. The worker cap from 3e on

Answer (2026-12-25): a, 41,984 stays with a report line at 40,960.

Overview:177 makes this the maintainer's call at this spec. Forecast on `822a552` (+642), L to H: 39,018 to 39,199 after 3e, 39,983 to 40,487 after 3g, 40,345 to 40,970 after a guessed 3h, against 41,984.

- a. Keep 41,984, with the entry rule: a measured release past 40,960 goes to the maintainer for a lever, and past 41,984 it stops. H at a guessed 3h (40,970) passes 40,960 by 10. Precondition: the 3g build change keeps `cram.js` (19,000 to 32,000, overview:105) out of the worker row.
- b. Raise the cap to 43,008 now.
- c. Full minify of the worker build only: -1,720 measured on `1fe36e2`, not since. Local names in the worker become short.
- A lazy decoder chunk saves nothing without the 3g build change. The prior report's threshold for building one in 3e (a prototype worker figure above 1,424) is not met: 642.
- Recommendation (my call): a. The least room through a guessed 3h is 1,014 (H).

### 3. When the next entry lever is chosen

Answer (2026-12-25): b, decided at the measured 3e head before 3f starts.

No 3e path passes 94,208 (90,077 at most, H). At 3f, `element.js` is 93,322 on L (886 under), 94,327 on M (119 over) and 96,754 on H (1,522 over the 95,232 cap). The 2026-12-23 rule picks a lever when a measured release passes 94,208.

- a. No lever in 3e; decide at the measured 3f head.
- b. Decide at the measured 3e head, before 3f starts, so the 3f spec plans with it.
- c. Genotype draw, sort and readout behind `import()` in 3e. Not measured; 3d's lazy arcs grew `element.js` by 247.
- Levers measured on `1fe36e2`: alignment draw 2,688, modification draw 1,146, multi-signal 622, full minify 5,210, or a 102,400 cap.
- Recommendation (my call): b. 2 of the 3 paths pass 94,208 at 3f, and L leaves 886 bytes for every error in the 3f guess.

### 4. Where the genotype decode lives

Answer (2026-12-25): b, an internal function that only the host imports.

`formats.js` is a published entry: `src/formats.ts:17` exports `VcfReader` and `VcfRecord`, and :23 exports `QueryOptions`, so a host-only query option is public by type. The prototype decodes in `host.ts` after `records` and then blanks `samples`. Measured at `822a552`: `formats.js` 23,674, +66 on master; `gt.ts` sits only in the worker and `host-*.js`.

- a. Public: a `genotypes` option on `VcfReader.records` returns cells on each `VcfRecord` and leaves `samples` out, so `samples` turns optional. A TypeScript caller that reads `r.samples` as a string then gets `string | undefined`. `gt.ts` enters `formats.js`: guess +500 to 650, about 24,200 to 24,300 against the 24,576 row. Not built. The option becomes documented API.
- b. Internal: the record parse becomes a per-line function in `vcf.ts`, and a module-level function that only `host.ts` imports runs it, decodes GT and drops the sample text. `VcfReader` and `VcfRecord` keep their public shape. A method on the exported class would not work, since esbuild keeps every method of a bundled class. The toy build ran one entry without `--splitting`; the package build splits chunks, which moved hundreds of bytes in the prototype. `formats.js` stays near the measured +66 (guess for the refactor).
- Recommendation (my call): b. The published types stay as they are, and a public decode can follow a request.

### 5. The similarity screen

Answer (2026-12-25): a, re-clone the 10 corpora; delete the clones after 3e's final review.

Overview:158 runs `scripts/similarity-audit.mjs` on new format parsers only. `src/formats/gt.ts` and the `vcf.ts` record hunks are new parser code inside an existing reader, as 3d's `svFields` hunk was; 3d screened that hunk (my call there, `docs/source-similarity-audit.md:174`). 2 of the 10 corpora, igv.js and jbrowse-components, hold genotype decoders. `../audit-corpora` was deleted after 3d merged.

- a. Re-clone the 10 corpora of `scripts/similarity-corpora-browser.json` at their pinned commits (10 shallow clones), run the script on the 3e files, and delete the clones on a set date. This needs an explicit go and a deletion date; nothing is downloaded without both. Only the script reads the folder; no agent opens, lists or searches it.
- b. Rule the 27-line GT decoder outside overview:158, as a sub-field decoder inside a screened reader, and record the ruling and why in `docs/source-similarity-audit.md`. Only the maintainer can give that ruling.
- Recommendation (my call): a, with the clones deleted the day 3e's final review closes.

### 6. Reads of wide windows above the 5,000-record cut

Answer (2026-12-25): a, accept, with an ungated benchmark row.

Asked, not measured: no run measured worker RSS in a browser, and no run tried an early stop. 8 regions of 2,000 variants read 8 windows of about 40 MB of text and draw 1 matrix in 4.4 s cold. Worker RSS grows 2 to 4 times the window text in Node; a 237 MiB rich window could need 0.5 to 1 GB (guess). A marks-only track on the same file pays the same read today.

- a. Accept. 3e adds the 8-field split, which halves the read at 10,000 samples in Node, and the per-line decode that drops the second text copy (guess: half the growth). An ungated benchmark row records the 8-region read.
- b. A lower byte budget for queries of genotype tracks, for example 64 MiB, so a wide window truncates with today's note. Marks truncate with it.
- c. Stop the read once a pane passes 5,000 records. The track then loses its density view, and `fromIndex` decodes a chunk into one string (`tabix-file.ts:136-137`), so the stop needs a block-by-block reader.
- Recommendation (my call): a. Options b and c change what a user sees on a file that works as marks only today.

### 7. The call-class palette

Answer (2026-12-25): a, palette A with no cross rule.

The UI spec's one cross-set rule, Mismatch against bases, takes 11 (UI spec:175, :181), and reads no longer draw `--ak-mismatch` (UI spec:56). Palette A measures 5.7 light and 7.7 dark against `--ak-var-*` (deuteranopia, the least of the 3 spec visions; 7.6 dark under tritanopia). No set in about 80 search runs passed 9.3.

- a. Palette A, no cross rule: the UI spec records 5.7 and 7.7 as measured figures. Hom ref is a gray at 3.94:1 light and 3.38:1 dark, with no exception, and hom ref to no call stands at 40.1 and 31.1.
- b. Palette C: a pale hom ref at 1.34:1 and 1.24:1, with the read-body exception (UI spec:106-110) extended to it. Cross distance rises to 7.4 and 8.0. Hom ref to no call falls to 10.8 and 8.1, under 11, so at rows under 8 px hom ref and no call differ by color alone.
- c. A cross rule of 11, as for mismatch against bases. No palette found meets it beside today's variant colors, so it needs a recolor of the 6 `--ak-var-*` tokens, a 3d token change that every variant track shows on upgrade.
- Recommendation (my call): a. The matrix and the marks strip never share a pixel row, and the legend names both. 97% of real calls are hom ref (a 1000 Genomes chr22 slice), and a 3.9:1 gray field reads as background while no call stays 31 or more apart at any row height.
