# Task 1 report: pane extraction with 1 pane

Status: DONE_WITH_CONCERNS. One commit on `feat/genome-browser-r2b`, all gates pass, 3 readings of the brief need the controller's eye.

- BASE `7686475255e37294f4cc62bd6d407cb8b0dcb4be`
- HEAD `4f81d01ac313aaa872db7a5ea85f6060b44a1e2d`
- Commit: `Move the view and per-track window state into a pane, with 1 pane and no behavior change`

## What was built

- `src/browser/pane.ts` (new): `Pane`, `Cell`, `cell()`, `cols(W,n)`, `need(n)`, `PANES_MAX`. `GAP` and `COL_MIN` stay module-private (P7).
- `GenomeBrowser`: `panes:Pane[]` (length 1) and `active=0` replace the `view`, `center` and `tag` fields. Private getters `cur` (the active pane) and `view` (pane 0, also read by the benchmark).
- Methods that take a pane: `width(p)`, `x(e,p)`, `length(p)`, `update(tv,p,W,len)`, `load(tv,p,contig,W,len)`, `count(d,p)`, `bands(p)`, `grouped(tv,p)`, `setView(v,p=cur)`, `zoomBy(f,at,p=cur)`.
- Pane 0 readers: `getLocus`, `getState`, `exportSession`, `figure`, `paint`, the `locus` event, and the selection and detail paths (`itemsFor`, `reads`, `click`, `step`, `over`, `coverage`, `junction`, `openDetail`), which pair `this.view` with `cells[0]`.
- Active pane readers: keys, toolbar, chrome, contig cell, pointer pan and pinch, wheel, ruler drag, pointer line, highlight popover, track menu.
- `TrackView`: `cells:Cell[]` (one `cell()`), `resetCells(f)`. The fields `data`, `held`, `pending`, `loading`, `forced`, `capped`, `hits`, `last`, `selected`, `mate`, `bands` moved into the cell. `draw(d,v,c)` keeps its signature and writes `cells[0].hits`, `last` and `hidden`.
- `resetCells` call sites: `open` (bumps `job`, drops `data`, `held`, `pending`), `retry` (drops `held`, `pending`, no bump), `stale`, `toggle` off (bumps `job`, clears `loading`, drops `pending`, keeps `held`), `setOptions`, `removeTrack` (bumps `job`).
- `load` captures the `Cell` and drops a result when `c.job!==n`, when the pane left `panes`, or when the browser is dead.
- `ResizeObserver` calls `setView(p.view,p)` for each pane.
- `menu.ts` `top` reads `tv.cells[0].data`.
- `packages/genome-browser/size-budget.json`: 3 rows raised.

## TDD evidence

RED, before `src/browser/pane.ts` existed:

```
$ PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-pane.test.ts
Error: Failed to resolve import "../src/browser/pane" from "tests/browser-pane.test.ts". Does the file exist?
 Test Files  1 failed (1)
      Tests  no tests
```

GREEN:

```
$ PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-pane.test.ts
 Test Files  1 passed (1)
      Tests  5 passed (5)
```

The 5 tests: `cols(870,1)`; `cols(870,3)` widths 284.666 and lefts 0, 292.666, 585.333, and `cols(250,3)` width 78; `need(1)` 100, `need(3)` 316, `need(8)` 856, `PANES_MAX` 8; `cell()` shape with its own lists; a browser with 1 pane, 1 cell per track, and a fetch after `setLocus('chr1:20001-21000')` that lands in `tv.cells[0].held` with `tv.held===tv.cells[0].held`.

## Gates

- `npm test`: 152 files, 2,450 tests pass (base 151 and 2,445, plus the new file with 5). No existing test file edited.
- `npm run check`: tsc clean, svelte-check 824 files, 0 errors, 0 warnings.
- `npm run check:quality`: exit 0 (Knip clean, aislop 0 errors).
- `npm run build`, then `AK_PORT=4181 npx playwright test`: 204 passed in 2.7 min, first run, no rerun.
- Coverage (`npx vitest run --coverage --maxWorkers=6`): statements 95.62, branches 90.45, functions 95.18, lines 99.04. Floors 90, 85, 90, 95.
- `git diff --stat master -- src/genome/{bgzf,tabix,contigs,source}.ts`: empty.
- `node scripts/check-size.mjs`: exit 0.

## Sizes, gzip bytes, Node 22.14.0

| Entry | Base | Now | Growth | Ceiling | Row |
|---|---|---|---|---|---|
| index.js | 81,711 | 82,200 | +489 | 82,223 | 81,920 to 82,944 |
| react.js | 82,769 | 83,261 | +492 | | 82,944 to 83,968 |
| svelte.js | 82,583 | 83,076 | +493 | | 82,944 to 83,968 |
| vue.js | 82,966 | 83,457 | +491 | | 83,968 kept |
| element.js | 83,218 | 83,710 | +492 | 83,730 | 83,968 kept |
| genome-browser.global.js | 117,375 | 117,786 | +411 | | 204,800 kept |

`formats.js`, `jbrowse.js`, `cli.js`, `browser-worker.js` and `style.css` are unchanged. Every entry grows under 512. The base equals the plan's figures.

## Files changed

- `src/browser/pane.ts` (new)
- `tests/browser-pane.test.ts` (new)
- `src/browser/browser.ts`
- `src/browser/track-view.ts`
- `src/browser/menu.ts`
- `packages/genome-browser/size-budget.json`

## Self-review

- Job counter. 0.7.0 used one `tv.job` for opens and fetches. Now `tv.job` counts opens and `Cell.job` counts fetches. `open`, `toggle` off and `removeTrack` bump both, so a fetch in flight is dropped at the same 3 sites as before. `idle` in `update` bumps the cell only. `retry` bumps nothing, as before.
- Progress. `tv.progress` stays the value the sub line and the bar show. `load` writes `tv.progress=c.progress=...`, so the text is the same as 0.7.0 at 1 cell, including the case of an open that starts while a fetch runs.
- The compiler found every reader: the fields were deleted with no getters, `tsc` was run, then the getters were added. A grep of `src/browser` finds no production reader of the getters.
- No test writes to a moved field, so the getters have no setters.
- The first build measured +685. Three shrinks brought it to +489: the summed progress getter went (72 bytes), `cols` left `width` and `x` (about 95), and `progress` stayed on the track (about 30).

## Concerns

1. P2 against the benchmark. P2 lists 5 accessors: `data`, `held`, `hits`, `selected`, `mate`. `scripts/genome-browser-benchmark.mjs:81` reads `t.loading` and `t.last===t.data`, and the brief keeps the benchmark unedited. `TrackView` therefore has 7 getters: the 5 of P2, `last` for the benchmark, and `loading` (true while any cell loads), which `update`, `setSub` and the benchmark read.
2. `width(p)` and `x(e,p)` take the pane and ignore it. They return the whole data area, which is exact at 1 pane. Wiring `cols` into them cost about 95 bytes and put every entry over the 512 share (+613). The spec gate is 0.5 KiB, so the column math waits for Task 9, whose share is 1,800. `cols` and `need` have tests and no production caller yet. Knip passes because the test imports them.
3. `tv.progress` is one value per track. With 2 or more panes the fetch that reported last wins. Task 9 owns the per-column loading text and can sum `Cell.progress` there.
4. `PANES_MAX` is exported and only the new test imports it (P7 allows a test as the importer). No production code reads it until Task 9.
5. The selection, detail and grouping paths read pane 0 (`this.view` with `cells[0]`), and `fail` names the contig of pane 0. Task 14 moves them to the selection's column, as P2 says.
6. `npm run test:coverage` failed 3 times with 1 or 2 timeouts in different tests (`browser-worker.test.ts`, `browser-size.test.ts`) while the machine's load average was 130 to 187. The same files passed 3 of 3 runs alone, and the full coverage run passed with `--maxWorkers=6`. The base commit passed coverage once at default workers. Likely load, with no evidence of a defect.
7. `docs/performance.md` lists earlier row raises. This task did not add the 3 new raises there; the brief names only the commit body.
