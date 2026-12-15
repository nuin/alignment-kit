# Genome browser release 2c and the 0.8.0 release

## Intent

Release 2b of `@nuin/genome-browser` merged on 2026-12-14 (PR #56 as `91456e5`) and is unpublished: `CHANGELOG.md` holds it under Unreleased and every `package.json` says 0.7.0. The 2b build parked 24 items for a release 2c (`docs/superpowers/records/2026-12-14-genome-browser-r2b-build.md`, "Items parked for release 2c"). Some of them let a link drop silently, open the wrong copy of a repeated gene name, or draw equal heights for unequal values across columns.

This release fixes the parked items that fit the byte caps, removes the deprecated `./genome*` and `./synteny*` entries of `@nuin/msa-canvas` as 0.7.0 promised, and ships 2b and 2c together as 0.8.0. CRAM (roadmap stage 3) waits on two inputs from the maintainer and gets its own spec (see CRAM below).

## Decisions (user)

- 2026-12-14: the next phase is option C of the recon: release 2c now, with the CRAM entry check and the stage-3 spec in parallel.
- 2026-12-14: the version is 0.8.0, the release that removes the deprecated msa-canvas paths (README.md:23, CHANGELOG.md:54, docs/RELEASE.md:8). The user answered "0.8.0" to a table whose first row was this reading; the reading was stated back and not contradicted.
- 2026-12-14: the cap on `index.js` and the 4 wrappers of `@nuin/genome-browser` rises by 1,024, from 94,208 to 95,232 bytes gzip. The `browser-worker.js` cap stays 41,984.
- 2026-12-14: one branch, one PR, built in 2 lanes.
- Standing: no Fable runs (2026-12-09); the 4-region reads gate is at most 3 times the 1-region draw; the 3 one-region differences from 0.7.0 kept in 2b stay; zero runtime dependencies; clean-room code; nothing leaves the browser except fetches of caller URLs.

Every other choice below is marked "(my call)" and is open to correction at review.

## Goals

- A link, a session file or `setState(getState())` never throws or drops the view at 8 regions, whatever the contig name lengths.
- Picking one copy of a repeated name (U6, tRNA genes) from the name list opens that copy.
- In every track, equal heights mean equal values across the columns in view, feature density and junction arcs included.
- A test fails when a size row of `@nuin/genome-browser` passes a maintainer cap.
- `@nuin/msa-canvas` 0.8.0 ships without the `./genome*`, `./synteny*` entries, their Svelte components and `msa-canvas synteny prep`. `@nuin/genome-canvas` and `@nuin/synteny-canvas` keep every entry.
- All four packages are 0.8.0, and the CHANGELOG names the removal under Breaking.

## Non-goals

- CRAM. This branch adds no CRAM code and no CRAM fixtures (my call: the fixture variants depend on the codec scope, which waits on the maintainer's files).
- New features in the browser. Every browser change here is a fix from the 2b record or progress file.
- Changes to the 3 one-region differences from 0.7.0 that the maintainer kept on 2026-12-14.
- Edits to older specs and plans under `docs/superpowers/`. They record what was decided then.

## Anti-goals

- A row of `packages/genome-browser/size-budget.json` above its cap, at any commit of the branch.
- A change at 1 region beyond the fixes named here. 2b's 1-region rule stands: same DOM, pixels, events and state fields as 0.7.0 except the named differences.
- A breaking change to `@nuin/genome-canvas` or `@nuin/synteny-canvas`. Their entries, globals and CLI keep working.

## Constraints

- Caps (maintainer): `index.js`, `react.js`, `svelte.js`, `vue.js` and `element.js` at most 95,232 gzip; `browser-worker.js` at most 41,984; `style.css` at most 14,336. Headroom at the 2b merge (`docs/performance.md:167`, Node 22.14.0): `element.js` 93,687, so 1,545 bytes under the new cap. Every `src/browser/*.ts` change adds about the same gzip delta to all 5 entries, since they share the browser core.
- The byte estimates below come from a read-only recon reader, with no build. They carry about 50% error.
- Gates run under Node 22.14.0: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- Clean room: no igv.js, JBrowse, `@gmod` or htslib source is opened. No new reader is written, so the similarity screen does not rerun (my call).
- Inputs may be patient data. No fix adds a fetch.

## Approaches

Three ways to build it were laid out on 2026-12-14:

1. One branch, one PR, 2 lanes (picked by the user). Lane A removes the msa-canvas entries; lane B fixes the browser. The lanes touch separate files (`package.json`, `scripts/`, `bin/`, docs versus `src/browser/` and its tests), so they build in parallel worktrees and merge into the branch. The 0.8.0 version change is the last task. An Opus review of the whole branch runs before the PR. Cost: one large diff, one merge.
2. Three PRs: tests-3 and the removal, then the browser fixes, then the version change. Smaller diffs; 3 merges and 3 CHANGELOG edits.
3. One session, no subagents. Fewest tokens and slowest; one reviewer.

Models (my call): Sonnet implements and reviews each task; Opus does the final whole-branch review.

## Design

### Order

1. tests-3 lands first on the branch, before either lane starts.
2. Lanes A and B run in parallel.
3. The release task (version, CHANGELOG) runs last, after both lanes merge.

### tests-3: the cap test

A Vitest test reads `packages/genome-browser/size-budget.json` and fails when a row passes its cap: 95,232 for `index.js`, `react.js`, `svelte.js`, `vue.js` and `element.js`; 41,984 for `browser-worker.js`; 14,336 for `style.css`. `check:size` already fails when a built file passes its row, so the two together hold every built file under its cap. The caps live in one place the test reads, with a comment that only the maintainer changes them; where that place is is left to the builder. Rows `react.js`, `vue.js` and `element.js` sit at 94,208 today. A task may raise a row up to the cap without asking (2b ruling 23).

### Lane A: removal of the deprecated msa-canvas entries

0.7.0 kept these for one release (`docs/superpowers/specs/2026-12-02-split-packages-design.md:10, 24`). 0.8.0 removes:

- 15 exports from `package.json`: `./genome`, `./genome/react`, `./genome/svelte`, `./genome/vue`, `./genome/element`, `./synteny`, `./synteny/react`, `./synteny/svelte`, `./synteny/vue`, `./synteny/element`, `./synteny/msa`, `./genome-worker.js`, `./synteny-worker.js`, `./msa-genome.global.js`, `./msa-synteny.global.js`.
- 2 exports: `./svelte/GenomeViewer.svelte` and `./svelte/SyntenyViewer.svelte`. `scripts/build.mjs:20` copies `src/svelte/` whole into `dist/svelte/`, so the copy must leave these 2 files out.
- From `scripts/build.mjs`: the 13 genome and synteny entries of the esbuild list (line 7), the 2 global builds (lines 13 to 16) and the `synteny-prep.js` build (line 18).
- 16 rows from `scripts/size-budget.json` (lines 14 to 29) and the 6 genome and synteny rows of `package.json` `sideEffects`.
- `msa-canvas synteny prep` from `bin/msa-canvas.mjs` (lines 25 to 44, `prepNotice`). After removal, `msa-canvas synteny prep` exits 1 with one line naming `npx synteny-canvas prep` (my call: someone who skipped 0.7.0 gets the new command, at a cost of a few lines in `bin/`).
- The `@deprecated` JSDoc on the genome and synteny source declarations, and `stripDeprecation` in `scripts/build-packages.mjs:59-60` with its uses.

The source files stay, and so do their `deno.json` `publish.exclude` lines: `scripts/build-packages.mjs` builds `@nuin/genome-canvas` and `@nuin/synteny-canvas` from them. The `knip.json` entries for them stay too, as `knip.json:34-40` already lists entries that only a `packages/*` build uses (my call, after a Knip run confirms it).

Files that name the removed paths and change with them: `scripts/check-package.mjs`, `scripts/check-packages.mjs`, `tests/package-entries.test.ts`, `tests/split-packages.test.ts`, `tests/synteny-prep.test.ts`, `tests/global-build.ts:9`, `README.md`, `docs/RELEASE.md`, `CLAUDE.md` (the deprecation and the msa-canvas `genome-worker.js` budget lines), `docs/USER_GUIDE.md`, `docs/performance.md`, and `docs/reference/` `api.md`, `architecture.md`, `frameworks.md`, `functions.md`, `genome.md`, `quick-start.md`, `synteny.md`. `demo/public/guide/*.html` is rebuilt by `scripts/build-guide.mjs`. `packages/genome-canvas/README.md`, `packages/synteny-canvas/README.md` and `packages/genome-canvas/package.json` mention the old paths as history or as the migration source; their text changes from "deprecated" to "removed in 0.8.0". A grep for `msa-canvas/genome`, `msa-canvas/synteny`, `dist/genome`, `dist/synteny`, `msa-genome.global`, `msa-synteny.global`, `synteny-prep`, `GenomeViewer.svelte` and `SyntenyViewer.svelte` outside `docs/superpowers/` finds every remaining use.

### Lane B: browser fixes that cost bytes

Labels: the record's own (input-5 and so on); RR-1 to RR-8 for the 8 re-review items in the record's order; FW for the "fix wave minors" line 105 of the 2b `progress.md`, which is kept outside the repo in `~/.claude/handoffs/alignment-kit-75ab61dc/files/20261214-214242-r2b-record/` and is quoted in full here where used.

Build in this order, which is the priority order (my call). Run `npm run build` and `npm run check:size` after each item. When an item would take any of the 5 entries past 95,232, apply the byte-saving cleanups below first. When it still does not fit, that item and every item after it stay parked, and the PR body lists them.

1. input-10. 8 regions on contigs whose names pass about 275 characters make locus text over `MAXTEXT` (2,400, `src/browser/locus.ts:39`); `cleanState` (`src/browser/session.ts:17`) then rejects the state, `setState(getState())` throws and `readHash` drops the link. Fix: `openLoci` refuses regions whose locus text would pass `MAXTEXT`, with a plain-text refusal line like the other region limits (the 2b refusal style: what failed, the number, what to do). Amended in planning (plan rulings P6 and P8): the check measures each region at its widest text, start and end at the contig length, so no later pan or zoom passes the cap; it also runs in `Open beside` and when a region moves to another contig at 2 or more regions; and a link or state written before this fix whose regions fail it opens its first region alone, without throwing. Raising the cap is rejected (my call: real assemblies have no contig names this long, and a longer cap lengthens links).
2. RR-7. `browser.ts:123` runs `ends()` before a `config.locus` name resolves, so an allele grouping's `groupContig` with a name locus is dropped. Fix: the grouping keeps its contig through start-up until the name resolves. The runtime effect was not reproduced in 2b: the builder writes the failing test first, and if it cannot fail, records that and drops the item.
3. RR-1 (FW T27). At 1 region, a name set by `goToHit` stays after a move by coordinates on the same contig (`browser.ts:311` clears `p.name` only on a contig change; `goToHit` sets it at `:816`), and shows in the region header once a second region opens. Fix: a move by a coordinate locus (the field, `goTo`, `setLocus`, `setLoci`) clears the name of the region it moves. Pan and zoom keep it, as 2b does for every region (my call).
4. input-5, with the W3A item "stale `at` list after typing within 150 ms". A pick in a multi-token field writes only the name, and `go()` takes the first equal name, so a repeated name opens its first index copy. Fix (my call, amended in planning, plan ruling P1): the pick stores its `NameHit` with the token's text and its rank among the tokens of equal text; `go()` opens the stored hit for a token whose text and rank still match, so an edit of another token keeps it and an edit of that token's text drops it. A typed name with no pick opens the first copy, as today. The stored state crosses `toolbar.ts` and `browser.ts`.
5. draw-3, with the W3B item "trackScale signature". Feature density and junction arcs scale to each column's own maximum. The record ruled this meets 2b spec line 146, which names only signal, coverage and variant density. 2c extends that rule to every track that draws a height (my call, the reason the maintainer raised the cap): `trackScale` (`browser.ts:61`) adds a feature density maximum and a junction arc maximum across the columns in view, passed through `DrawOpts` as `depthMax` and `densityMax` are, and the draw functions only read them. With 1 column the drawing is unchanged.
6. L-T13-ASK. `settle()` (`toolbar.ts:127`) compares `asked` (the token) with `t` (the whole field), so in a multi-token field Enter with an open list shows the error and closes the list. Fix (my call): compare with the token under the caret (`qry()`), so Enter keeps an open list in a multi-token field as it does in a 1-token field.
7. W3A "a picked name with a double quote is not escaped" (`toolbar.ts:129`). The token grammar (`locus.ts` `spans`) has a double-quoted run and no escape. Fix (my call): the pick writes a token that `tokens()` reads back as the same name; a name the grammar cannot hold shows a refusal line and leaves the field as it was.
8. L-PARK-W2 "0 matching cytoband rows give no message". A cytoband file with no row on an assembly contig draws a plain bar silently. Fix: `parseCytobands` returns a warning for that case, and it reaches the `error` event with `trackId` `cytobands` as the first bad row does (`browser.ts:129-130`). The message is a `Msg` in `src/browser/msg.ts` and is listed in `msgs.ts`.
9. RR-2 with FW T28. Round centromere ends draw square when acen rows are under 1 px (`src/browser/draw/ruler.ts:15, :26`), and the corner wedges are 4-point polygons inside the 3.5 px arc that draw at every ideogram. Fix: the ends stay round at any band width, and the wedges draw only where an end needs them.
10. input-12. `ideo()` walks every band of the contig on every paint of every column: 71 to 89 ms per paint at the 1,000,000-row cap and 8 columns. Fix: cache the merged band runs per contig and column width. The tests-6 20,000-band case and an ungated 1,000,000-band case record the time.

Estimates (recon, about 50% error): items 1, 2, 3, 6, 7 and 9 together about 250 bytes; item 4 about 200; item 5 about 160; item 8 about 120; item 10 about 320. Total about 1,050 against 1,545 of room.

### Byte-saving cleanups

Used only when an item above does not fit. Each removes code with no change in behavior:

- W3B: the dead guards in `beside()`.
- L-PARK-W2: the cytoband fix text duplicated in `msg.ts`, and the display-name rule duplicated in `browser.ts` and `assembly.ts`.
- W3B: unread top-level figure fields of the export at 2 or more columns, if no public type names them.

### Tests and docs (0 package bytes)

Test items:

- tests-2: a test ties the 3 release 2b gates in `docs/genome-browser-benchmark-results.json` to the `docs/performance.md` table.
- tests-5: 'the ideogram draws in the overview of 1 region' polls the band rect count (`expect.poll`) before reading `exportSvg`.
- tests-6: an ungated 20,000-band ideogram case, and `docs/performance.md` states the band width in px of each case.
- tests-11: the `soon` helper waits up to 5 s in place of 300 ms.
- W3A: a stale-lookup test for the `resolve` `live()` guard; integration fix lines read the constants in place of hard-coded 8 and 2,400; tests for a stale caret, a quoted token and an empty token; the pane sweep test fails with an assertion in place of a bare `Error`.
- W3B: the pan test regex; a test of `setState` with a multi-token locus of which one token fails; the 2-signal test checks the shared range, beyond the labels; the echo test's load flake.
- W4: the docs test reads `COL_MIN` in place of pinning source text; the band rect test keys on something other than the light-theme fill `#44566b`; the drag test finds column 2 by geometry, without assuming the Genes canvas center is in it; the 2b screening test checks the table counts.
- FW: the L-W3B-OB test stops reading `style.css` with a regex; the api-5 test polls in place of waiting 50 ms; the `clean070` helper pins the 0.7.0 `okFilter` behavior in place of calling the live `parseTagFilter`.

Demo and docs items:

- W4: the demo "Two regions" link acts only after `createBrowser` resolves.
- W4: the `docs/performance.md` size table cells for the worker at tasks 6 and 7 are measured again or marked unverified.
- RR-3: the `errFor` JSDoc at `src/browser/track-view.ts:77` says "the contig", which reads as one region.
- RR-4: `docs/reference/genome-browser.md:217` and the guide at `:426` say the `locus` prop never reads the name index; its first value goes through `config.locus`, which does.
- RR-5: the wording on unplaced tokens at `src/browser/types.ts:21`.
- RR-6 with FW: `docs/reference/genome-browser.md:68` and `:178` omit the redirect error code.
- FW T29: the `locus` prop example in the CHANGELOG Unreleased entry "Regions side by side" reads as contradictory (the build cited line 36; lines have moved).

### Items that stay parked

Each has no wrong data and no failing behavior, or is spec-mandated:

- L-PARK-T9, all 6: a region-count change refetches every alignment column; idle cancels by pane; a resize emits 1 `loci` event per changed pane; the boxed message title shrinks to 0 px at 8 regions in 1,180 px; the `setTruncated` box has no clip; the size test spy was brief-forced.
- L-PARK-W3A: the delegated click picks by `nextSibling` order; show-only is reached by Tab only; `|0` where the brief said `Math.floor` (negative widths occur only below the refusal width); the refusal reaches both aria-live regions (spec-mandated).
- L-PARK-W3B: the Auto pitch literals (plan ruling P12); `keep()` reading pane 0 for imported groupings (spec: a state without `groupContig` means region 1); `paintFigure` readability; the T25 body-rect width.
- L-PARK-W2: the too-large fix text names chromSizes (spec-mandated).
- RR-8: the WebKit first page load after the genome specs times out at 30 s under machine load 13 to 17. CI passes it.
- FW: regions test `:308` cannot fail on core-3; a later test covers it.

### Release 0.8.0

The last task, after both lanes merge:

- Version 0.8.0 in `package.json`, `package-lock.json`, `deno.json` and the 3 `packages/*/package.json`; `tests/version-sync.test.ts` checks them.
- `CHANGELOG.md`: Unreleased becomes "0.8.0" with the date, in three parts: Breaking (the msa-canvas removal, with the new import specifier for each removed path), Added (the 2b lines already there) and Fixed (the 2c items that shipped). The Upgrading section gains the removed paths.
- `docs/performance.md` records the final size rows against the new caps.

After the merge, the maintainer pushes the `v0.8.0` tag and `release.yml` publishes. Before that tag: 0.7.0 of `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `@nuin/genome-browser` was published by hand on 2026-12-08, and `docs/RELEASE.md` says trusted publishing must then be added on npmjs.com for each. If it was not, `release.yml` stops before `@nuin/msa-canvas` is published. The maintainer checks the 3 package settings before the tag.

## CRAM: pending inputs, not built here

The recon (2026-12-14) found no CRAM code; a `.cram` URL fails in `config.ts` `place()`. Two inputs from the maintainer decide the stage-3 spec:

- Whether the first users hold CRAM files, and the output of `samtools cram-size -v <file>` for each. It prints codec names and block sizes only, so no patient data leaves the machine. samtools 1.25 writes CRAM 3.1 by default, with rANS Nx16 and the name tokeniser (one fixture measured), so a 3.0-only reader would refuse current files.
- The worker cap. A CRAM 3.0 decoder alone adds about 29,000 to 32,000 gzip bytes to `browser-worker.js` (39,221 of 41,984 today); the full 3.1 set adds 51,000 to 66,500. The choices are a raised cap, a minified worker (frees about 7,982 bytes, not enough alone), or a separate CRAM worker loaded on demand.

The stage-3 spec also settles the reference rule: CRAM rebuilds bases from the reference, and `Host.ref` returns `undefined` on any failure today (`host.ts:236-247`), so a wrong assembly would draw wrong bases without an error unless the reader checks MD5. `src/` has no MD5 code.

## Acceptance gates

At the branch head, under Node 22.14.0:

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass, or the RR-8 timeout only, and CI passes.
- `npm run benchmark:genome-browser`: 22 of 22 gates.
- `npm run check:size` and the tests-3 cap test.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- 1 region: the 2b 1-region tests pass unchanged, except where item 9 changes ideogram pixels at sub-pixel acen rows.

## Left to the builder

- Where the caps of tests-3 live, and the test's file.
- The exact text of each new refusal and message, in the 3-part style of `msg.ts`.
- The cache key and size of item 10.
- The task split inside each lane.
- Whether a parked item turns out to be already fixed; if so, the PR body says so.

## Estimates

- Bytes: about 1,050 gzip on each of the 5 entries (about 50% error), against 1,545 of room. 0 on the worker.
- Tasks: likely 12 to 16 (opinion): 1 for tests-3, 2 to 3 in lane A, 8 to 10 in lane B, 1 for the release. 2b ran 31 tasks.
