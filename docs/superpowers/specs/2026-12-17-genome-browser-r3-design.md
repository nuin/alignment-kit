# Genome browser release 3: overview

## Intent

On 2026-12-16 the maintainer asked what `@nuin/genome-browser` lacks against JBrowse 2. The constraint stays: nothing leaves the browser except fetches of URLs the caller passes. From the gap list the maintainer chose 6 features: CRAM, sample genotypes, structural variant arcs with a breakpoint split view, base modifications (MM/ML), multi-signal tracks, and track folders with metadata facets. On 2026-12-24 the maintainer added Hi-C contact maps as release 3h, after 3g.

A read-only recon (workflow `wf_81d7d63f-32a`, 2026-12-17, on `9f33f33`) split the 6 features into 7 releases. This page holds what the 7 share: the order, the owner of each shared piece, the byte ledger and the rules every release follows. Each release has its own spec, written in the order below.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser". No server, no remote reference lookup, no telemetry.
- 2026-12-17: "do this list, ultracode". All 6 features get built, through multi-agent workflows.
- 2026-12-17: "picks are fine". The 8 ranked picks of the recon page are approved:
  1. Entry cap: measure each release. If a release would push an entry past 95,232, move the selector (with folders) behind `import()` so it leaves the static closure.
  2. CRAM: a lazy `cram.js` chunk that the existing worker loads, with its own size row. It reads CRAM 3.0 and the 3.1 default codecs (gzip, rANS4x8, rANS4x16, tok3). The recon gave this pick only for the case where first users hold CRAM; that question is still open.
  3. Genotypes, BEDPE and multi-signal become options of existing track types. No new track types.
  4. More samples than fit 1,000 px: rows scroll inside the track. No binning.
  5. CRAM with no reference or a mismatched one: refuse the track with a `Msg`. The reference comes from the assembly track only.
  6. Multi-signal: overlay, stacked and heatmap behind `layout`, defaulting by count (overlay up to 4, stacked up to 12, heatmap above).
  7. Folder metadata: inline on `TrackConfig`, plus a `trackMeta` TSV by URL or `File`.
  8. Base modifications: one probability cutoff (default 0.5, 0.1 steps), a 14 px fraction strip between coverage and reads, strands merged per reference base.
- Accepted by reference: the per-report picks under "Questions from this report" on the recon page (listed in the appendix). They were on the page the maintainer approved but were not discussed one by one, so each release spec repeats the ones it uses and review can reopen them.
- 2026-12-17, "go": the entry cap gets option B now and option A later. A prep PR turns on esbuild `minifySyntax` for the genome-browser build, and the rest of the cap policy is decided when the 3d spec is written, with the measured 3a to 3c figures. The similarity screen runs on 3b's MM/ML parser, and `../audit-corpora` stays until 3b merges. The overview and the 3a, 3b and 3c specs are approved.
- 2026-12-24: "add Hi-C to the plan after 3g". Hi-C becomes release 3h. Its spec is written after 3g merges.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, gates under Node 22.14.0.

Every other choice below is marked "(my call)".

## Order and parallel work

| Release | Feature | Spec written | Depends on | Builds in parallel with |
|---|---|---|---|---|
| prep | esbuild `minifySyntax` for the genome-browser build, `## Unreleased` allowed in `CHANGELOG.md`, size rows | now | none | 3a, 3b, 3c (merges first) |
| 3a | Track folders, metadata facets, `trackMeta` TSV | now | none | 3b, 3c |
| 3b | Base modifications (MM/ML) | now | none | 3a, 3c |
| 3c | Multi-signal tracks | now | none | 3a, 3b |
| prep 3d | Selector with folders, track menu, dialogs and detail panel behind `import()`; host-only name-index code out of the main closure; glob size rows for lazy chunks | 2026-12-23 | none | 3g size prototype (merges before 3d) |
| 3d | SV arcs, VCF SV fields, BEDPE | after 3c merges; spec written 2026-12-23 | prep 3d (cap policy), 3c (legend keys with color) | none |
| 3e | Sample genotypes | after 3d merges | 3c (`Painter.pixels`, readout, packed transfer), 3d (variant row model) | none |
| 3f | Breakpoint split view, read links | after 3e merges | 3d (mate and orientation fields) | none |
| 3g | CRAM | after a size prototype | none in code; last by priority | can start during 3d to 3f |
| 3h | Hi-C contact maps (`.hic` v8 and v9) | after 3g merges | 3c (`Painter.pixels`), prep 3d (glob size rows for lazy chunks) | none |

- The prep PR merges first. 3a, 3b and 3c build in 3 worktrees at once (my call) and merge in the order 3a, 3b, 3c. Before merging, each later branch rebases onto master and re-measures its size rows.
- Specs for 3d to 3g are written once the code they build on exists, so they cite real interfaces (my call).
- 3g waits on a prototype: a gzipped rANS4x16 decoder plus container parse, built in a scratch worktree, measured, then thrown away. Its size settles the 19,000 to 32,000 byte range before any size row is set.
- 3h adds the one new track type of release 3, `hic`. A contact map fits none of `alignment`, `signal`, `variant` or `feature`, and pick 3 named genotypes, BEDPE and multi-signal only (my call).
- The 3h reader goes in a lazy worker chunk with its own size row, as `cram.js` does. The worker forecast after 3g is 40,288 to 41,949 against the 41,984 cap (my call).
- 3h reads `.hic` only. `.mcool` needs an HDF5 reader and is out (my call).
- One branch and one PR per release (my call). Branch names: `feat/genome-browser-r3a` and so on.
- `npm run benchmark:genome-browser` has 22 gates at `9f33f33`. 3a adds 5 (27), 3b adds none (27) and 3c adds `multi50` and `multi12` (29). Each branch head must pass all gates present after its rebase.

## Owner of each shared piece

A shared piece is built once, by the release named here. Later releases reuse it unchanged or extend it in their own spec.

| Piece | Owner | Used by |
|---|---|---|
| Legend keys that carry a label and a color for any track (today `LegendKey` is a closed union, `painter.ts:26`, and only the tag values of `LegendGroup.values`, `footer.ts:15`, pair a label with a color) | 3c | 3d (arc and link keys), 3e (call classes) |
| `Painter.pixels`: an `ImageData` blit on canvas, run-merged rects in SVG | 3c | 3e |
| A pointer readout for tracks other than alignments (today the tip shows alignment coverage only, `browser.ts:259-273`) | 3c | 3e |
| A fetch concurrency limit per origin (`formats/source.ts` has none). Only tracks with `sources` take it in 3c; every other track fetches as at `9f33f33` (my call) | 3c | 3e and 3g decide in their specs; 3a "Show all" does not take it |
| Packed typed arrays across the worker boundary (`transferList` skips arrays of arrays, `host-util.ts:33`) | 3c | 3e |
| `--ak-series-1..8` data tokens in `src/browser/style.css` and `colors.ts` | 3c | 3d if it needs series colors |
| `--ak-mod-*` data tokens in `src/browser/style.css` and `colors.ts`, and fixed legend keys for modification codes | 3b | none |
| The change to `tests/docs-genome-browser.test.ts:141-143` that allows a `## Unreleased` heading above the version heading | prep | 3a, 3b and 3c write their changelog lines after rebasing onto prep |
| B-array tag reader in `src/formats/tags.ts` | 3b | 3g (CRAM tags written in BAM layout) |
| `category` and `metadata` on `TrackConfig` | 3a | none |
| VCF SV fields (BND orientation, MATEID, CIPOS, CIEND) and the variant row model (marks strip, arc band) | 3d | 3e, 3f |
| `--ak-gt-*` tokens | 3e | none |
| Cross-pane link pass after the column loop | 3f | none |
| Lazy-chunk build path in `scripts/build-packages.mjs` | prep 3d (answer of 2026-12-23); before it, 3g or pick 1 if an entry would pass its cap | 3d to 3g |

Files that 2 or 3 of the parallel releases edit, rebased by hand (no release edits `src/tokens.json`; data tokens live in `src/browser/style.css`):

- All of 3a, 3b and 3c: `src/browser/msg.ts`, `msgs.ts`, `types.ts`, `browser.ts`, `config.ts`, `src/browser/style.css`, `packages/genome-browser/size-budget.json`, `docs/performance.md`, `docs/reference/genome-browser.md`, the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, `CHANGELOG.md`.
- 3a and 3c: `src/browser/jbrowse.ts` (both rewrite `ORD.trk`; 3c holds the merged order), `src/browser-cli/check.ts`, `selector.ts`, `docs/reference/genome-browser-guide.md`, `docs/reference/genome-browser-cli.md`, `tests/jbrowse-import.test.ts`.
- 3b and 3c: `session.ts`, `src/formats/limits.ts`, `painter.ts`, `footer.ts`, `track-view.ts`, `colors.ts`, `menu.ts`, `host.ts`, `data/types.ts`.
- Each spec lists its own shared files with the hunks it owns.

## Byte ledger

Measured on `9f33f33` on 2026-12-17 under Node 22.14.0 (gzip level 9 of the static closure, `scripts/check-size.mjs`):

| File | Now | Cap |
|---|---:|---:|
| `element.js` (largest entry) | 77,996 | 95,232 |
| `index.js` | 76,599 | 95,232 |
| `browser-worker.js` | 33,221 | 41,984 |
| `style.css` | 6,193 | 14,336 |
| `genome-browser.global.js` | 125,602 | 204,800 |
| `formats.js` | 22,179 | none (row 22,528) |
| `jbrowse.js` | 5,254 | none (row 6,144) |

Cost per release. The 3a and 3b figures come from scratch prototypes built the way `scripts/build-packages.mjs` builds, then summed with `sizeRows`. The 3c figure is a per-line ratio estimate (range 2,800 to 5,700). The 3d to 3g figures are the recon's guesses:

| Release | Recon guess, entry | Spec figure, entry | Worker | `element.js` after |
|---|---:|---:|---:|---:|
| 3a | 2,650 | 3,965 (measured) | 0 | 81,961 |
| 3b | 1,200 | 3,128 (measured) | 1,384 | 85,089 |
| 3c | 2,400 | 3,980 (estimate) | 820 | 89,069 |
| 3d | 1,350 | not written | 1,300 | 90,419 at the guess |
| 3e | 2,600 | not written | 900 | 93,019 at the guess |
| 3f | 2,400 | not written | 500 | 95,419 at the guess, 187 over |
| 3g | 250 | not written | 300 | 95,669 at the guess, plus `cram.js` 19,000 to 32,000 in its own row |
| 3h | none (added 2026-12-24) | not written | a lazy chunk, sized by a prototype | not forecast |

- The recon guesses for 3a to 3c ran low by 50%, 161% and 66% (1.77 times overall). At that ratio, 3d to 3g add about 11,700, and `element.js` ends near 100,759, about 5,500 over 95,232.
- `browser-worker.js` reaches 35,425 after 3c and about 38,425 after 3g, under 41,984.
- Levers measured on 2026-12-17 against `element.js`:
  - The selector with folders behind `import()` (pick 1) saves 2,633 (3a prototype).
  - 3b's `draw/mods.ts` behind `import()` saves 1,180, and the first frame then draws without marks.
  - esbuild `minifySyntax` on top of `minifyWhitespace` saves 1,206 (77,996 to 76,790) and keeps names. The worker drops from 33,221 to 32,691.
  - Full `minify` saves 5,687 (77,996 to 72,309) and renames locals, which undoes the readable names that `db11401` kept.
- `jbrowse.js` grows about 464 in 3a and 524 in 3c, to about 6,242, so its row rises to 7,168 (no cap). `cli.js` reaches about 27,541 of its 27,648 row. `formats.js` reaches about 22,293 of its 22,528 row.
- Reader and data-shaping code lives in the `host-*.js` chunk that only `import('./host')` loads (`worker-client.ts:42`). The size check counts it against the worker and against no entry.
- Each release measures its rows before its PR and writes them into `size-budget.json` and the `docs/performance.md` table.
- An entry over 95,232 stops the release, and pick 1 applies. A worker over 41,984 also stops it; that is a question for the maintainer, since no pick covers it.
- `formats.js` grows in 3d and 3e (`vcf.ts` ships there). Its row rises with the code; it has no cap.

### Measured from 3a to the 3d prototype

The 3d recon measured these on 2026-12-23 under Node 22.14.0, from `docs/performance.md` and master `1fe36e2`. The old guesses and spec figures stay beside the actuals. The measured columns count from 76,790 and 32,691, the figures after prep. The `element.js after` column of the table above counts from 77,996.

| Step | Recon guess, entry | Spec figure, entry | Measured, entry | `element.js` after, measured | Spec figure, worker | Measured, worker | `browser-worker.js` after, measured |
|---|---:|---:|---:|---:|---:|---:|---:|
| prep, `minifySyntax` | none | -1,206 | -1,206 | 76,790 | -530 | -530 | 32,691 |
| 3a | 2,650 | 3,965 | 4,669 | 81,459 | 0 | 0 | 32,691 |
| 3b | 1,200 | 3,128 | 3,769 | 85,228 | 1,384 | 2,047 | 34,738 |
| merge of 3a and 3b, `a3891d4` | none | none | 4 | 85,232 | none | 41 | 34,779 |
| 3c | 2,400 | 3,980 | 6,628 | 91,860 | 820 | 1,502 | 36,281 |
| follow-up PR #65 | none | none | 257 | 92,117 | none | 236 | 36,517 |
| 3d prototype `613ef94`, incomplete | 1,350 | 2,372, up to 3,132 | 1,765 | 93,882 | 1,043, up to 1,324 | 890 | 37,407 |

- Master `1fe36e2` holds `element.js` at 92,117 and `browser-worker.js` at 36,517.
- Its other rows: `index.js` 90,732, `style.css` 6,498, `genome-browser.global.js` 147,076, `formats.js` 21,799, `jbrowse.js` 6,694.
- 3a to 3c measured 15,066 entry bytes: 1.36 times the spec figures (11,073) and 2.41 times the recon guesses (6,250).
- The 1.77 in the ledger bullets above compares spec figures with recon guesses. It is no ratio of actuals to guesses.
- Specs built on a measured prototype missed by 1.18 (3a) and 1.20 (3b). The 3c spec, an estimate only, missed by 1.67.
- The ledger expected `element.js` at 87,863 after 3c, which is 89,069 less the 1,206 of prep. The 3c head measured 91,860, 3,997 more.
- The worker grew 3,549 in 3b and 3c, 1.61 times their spec figures of 2,204. The 3c head measured 36,281 against 34,895 expected after prep (32,691 + 1,384 + 820), 1,386 more.
- `jbrowse.js` measured 6,694 at the 3c head, against the expected 6,242.
- The 3d prototype left out fixtures, messages, the readout, keyboard text, docs and size rows. Its 1,765 entry and 890 worker bytes are incomplete.
- The 3d recon forecast puts `element.js` at 94,267 to 94,767 after 3d. The 3d spec estimate is 94,489, up to 95,249.
- Forecast with no lever, from the recon's 3d figures: `element.js` reaches 102,615 to 107,420 after 3g.
- Path L scales the 3e to 3g guesses by 1.59 and path H by 2.41. Both paths pass 95,232 first at 3e.
- The worker reaches 40,288 (path L) to 41,949 (path H) after 3g, 35 under 41,984 on H.
- Pick 1, the selector with folders behind `import()`, saves 3,820 on `1fe36e2`. The 2,633 above is the 3a prototype figure.
- The 3d spec lists the levers and options measured on `1fe36e2` under its Maintainer answers item 1. The maintainer answered on 2026-12-23 (see Answered by the maintainer (3d)).

## Rules every release follows

- Inputs may be patient data. A release adds no fetch target beyond URLs and `File`s the caller passes: track URLs, `sources`, `trackMeta`, index files beside them. CRAM takes no `@SQ UR` reference and no remote reference service.
- Colors and thresholds choose colors only. Genotype cells never dim or hide by FILTER, GQ or DP. The base-modification cutoff never labels a call as passed or failed. Variant colors mark class only.
- Clean room: no igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit, pysam, Juicer, juicebox.js, hic-straw or straw source is opened. Format behavior comes from the published specs (SAMv1, SAMtags, VCFv4.3, CRAMv3, CRAMcodecs, UCSC bigWig and bedGraph pages, the Aiden lab `.hic` format pages for v8 and v9, JBrowse 2 public config docs).
- Every error and refusal a user sees is a `Msg` in `src/browser/msg.ts`, listed in `msgs.ts`, in the 3-part style. Status counts, notices, legend notes, chips and menu notes may be plain text, as the legend note at `browser.ts:394` is today (my call).
- Each release records its tokens, menu rows and keys in the UI spec, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, because `tests/docs-genome-browser.test.ts:211-214` keeps that spec current.
- `scripts/similarity-audit.mjs` runs on new format parsers only. 3b's MM/ML parser qualifies; 3a reuses the existing table reader and 3c adds no format reader (my call). 3h's `.hic` reader qualifies (my call). The maintainer approved the 3b run on 2026-12-17.
- No new track type (pick 3), except `hic` in 3h. New behavior is an option on `alignment`, `signal`, `variant` or `feature` tracks.
- Selector state, metadata TSV rows and per-source file names never go into the `gb` hash or the share link.
- Changelog: each release adds its lines under `## Unreleased`. No version bump is part of release 3 (my call). The maintainer picks the version, and 0.8.0 is still untagged.
- Gates for each PR: the acceptance gates of the r2c spec (`2026-12-14-genome-browser-r2c-design.md`), plus the release's own gates.

## Answered by the maintainer

- The entry-cap policy (2026-12-17): `minifySyntax` now, the rest decided when the 3d spec is written. Measured on `9f33f33`, `minifySyntax` takes `element.js` from 77,996 to 76,790 and `browser-worker.js` from 33,221 to 32,691. The spec figures above count from 77,996, so each `element.js after` value drops by about 1,206 once prep merges.
- The similarity screen on 3b's MM/ML parser (2026-12-17): approved.

## Answered by the maintainer (3d)

The 3d spec, `2026-12-23-genome-browser-r3d-sv-arcs-design.md`, holds the figures and options under "Maintainer answers". Answers of 2026-12-23:

- The entry cap from 3d to 3g: option O6. A prep PR before 3d moves the selector with folders, the track menu, the dialogs and the detail panel behind `import()`. It also moves the host-only name-index code out of the main closure.
- The 4 splits and the move save about 9,642 on `element.js`, a sum of single builds. The prep PR measures the real figure.
- Further levers are decided by the maintainer when a measured release passes 94,208. None is approved in advance, and options C and D stay open.
- Pick 1 is spent by the prep PR. From then on an entry over 95,232 stops the release, and the maintainer picks the lever.
- The worker cap is decided at the 3e spec, with its prototype.
- Lazy chunks get one size row each, matched by glob, without a cap.
- The similarity screen for 3d reads `../audit-corpora`, kept until 3d merges. The clones are deleted after 3d's final review.
- The 3d spec is approved (2026-12-23).

## Process for each release

Spec, builder check, maintainer approval, plan, then build through subagent-driven development in a Workflow. Each lane runs in its own worktree with its own `AK_PORT`. Sonnet implements and reviews tasks, and Opus does the final review of the whole branch. Caps per Workflow run: 8 concurrent agents and 40 in total.

## Appendix: per-report picks accepted by reference

- 3a: a "Show all" button per folder, limited to 24 tracks with a notice above that. TSV: the first column is the track id, and a column named `category` holds a `/` path. JBrowse metadata: strings, numbers and booleans are kept as text, and nested values are skipped with one `Msg` per kind. Folder open state and the filter are memory only.
- 3b: codes m, h and a, with other ChEBI codes shown as "other". A `modCode` option picks one code to show. Switching `colorBy` to modifications refetches. The fraction detail lists modified, unmodified and no-call counts per strand. A benchmark gate is added only when real long-read data exists.
- 3c: scale `shared` or `each`, shared by default in overlay and heatmap and each in stacked. A `sources` list on a signal track, with `url` kept for the single case. At most 64 sources, and heatmap is forced above 12. Each source can set its own `color`. The tip lists every source up to 12; above 12 it shows only the source under the pointer. JBrowse `MultiQuantitativeTrack` maps subadapters to `sources`.
- 3d and 3f: BEDPE rows map onto the variant record. An indexed BEDPE finds a pair from either anchor, with a mirrored file as the documented route for large files. A split-view pane opens at 1 kb, widened to cover CIPOS or CIEND plus 100 bp. Links draw only in the track that holds the data. Read links draw for every read whose target is in another open pane, capped, and are on by default with 2 or more panes.
- 3e: columns sit at genomic positions. At most 16 M cells per track across all panes. No sample grouping; sort by name or by the call at the selected variant. A marks strip stays on top of the matrix.
- 3g: the codec set grows past the 3.1 defaults only for methods that a maintainer's `samtools cram-size -v` output shows.
