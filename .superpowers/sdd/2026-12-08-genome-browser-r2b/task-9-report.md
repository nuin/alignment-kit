# Task 9 report: columns, per-column fetch, draw and messages

Status: DONE_WITH_CONCERNS. BASE 92c5638, HEAD 1df98c2, 1 commit (amended once before the report).

## Built
- `src/browser/painter.ts`: `shift(p,x,y,fn,tag?)`, moved from `export.ts` `at`. `export.ts` calls it at 5 places.
- `src/browser/track-view.ts`: `draw(cs,c)` draws every column on one canvas through `shift`; a column without data draws its highlights inside a clip. `setMessage(text,detail,button,i=0,box?)` and `setTruncated(n,zoomIn,i=0,box?)` keep one node per column. `clear()` removes the nodes of every column. The pill shows the largest hidden count. `legend` reads every cell. `cells` is no longer readonly.
- `src/browser/browser.ts`: `getLoci()`, `setLoci(list)`, `BrowserEvents.loci`. `box(p)` gives the column from `cols`; `width(p)` and `x(e,p)` use it, and a closed pane reads as the first. `setView` is `put` (clamp, set, grouping clear) plus `went(first)` (chrome, events, refresh, link, state timer). `setPanes(ps)` rebuilds every `tv.cells` from a `Map<Pane,Cell>`, cancels the fetches of a removed pane by key and adds or removes center lines and tags. `paint` prepares the head canvas once and runs `drawRuler` per column. `update(tv)` handles nomap, error and opening once per track; `col(tv,p,i,b,len)` does one column and returns its data. `load` passes the pane as key and `share` for alignment tracks at 2 or more panes. `idle` cancels by pane. `chrome` places every pane's tag and center line. The ResizeObserver calls `chrome` at 2 or more panes. `place` gives a new track one cell per pane.
- `packages/genome-browser/size-budget.json`: 5 rows raised.

## TDD evidence
RED: `npx vitest run tests/browser-regions.test.ts`, 11 of 11 failed before the code:
```
× a mode change fetches both columns again, and a track added at 2 regions draws in both 6ms
× a track hidden during 2 fetches and shown again fetches both columns 5ms
× draws each column on one canvas, translated and clipped, with hits in column coordinates 5ms
⎯⎯⎯⎯⎯⎯ Failed Tests 11 ⎯⎯⎯⎯⎯⎯⎯
× gives each column its center line, its tag and its ruler with its highlights and bands 8ms
× keeps both regions at a resize to 200 px and draws them at the new widths 4ms
× opens the regions in order, with one loci event and one locus event 57ms
× refuses a 9th region and a token it cannot place, and changes nothing 135ms
× runs one fetch per column with the pane as key, and shares the alignment budget 80ms
× shows a message in the column it is for 10ms
× shows the truncation line per column and the largest hidden row count 52ms
× zooming one column past the reads window cancels its fetch alone 49ms
AssertionError: expected a thrown error to be Error: At most 8 regions; remove 1.
AssertionError: expected undefined to be { Object (view, center, ...) } // Object.is equality
Test Files  1 failed (1)
Tests  11 failed (11)
TypeError: b.getLoci is not a function
TypeError: b.setLoci is not a function
```
GREEN: same command after the code (13 of 13 after the 2 tests added below):
```
 Test Files  1 passed (1)
      Tests  11 passed (11)
```
One test fix on the way: the message test sorted nodes by DOM order; it now sorts by column left edge.

## Suite and checks
- `npm test`: 154 files, 2,541 tests passed. The one stderr line `Not implemented: navigation` is jsdom's and is there at BASE too.
- `npm run check`: tsc clean, svelte-check 0 errors, 0 warnings.
- `npm run check:quality`: Knip no finding, aislop 0 errors, 53 warnings.
- `git diff --stat master` over the 4 `src/genome` modules: empty.

## Sizes (Node 22.14.0, gzip bytes)
| entry | BASE 92c5638 | HEAD | ceiling | over |
|---|---|---|---|---|
| index.js | 84,761 | 86,683 | 86,173 | 510 |
| react.js | 85,818 | 87,742 | | |
| svelte.js | 85,635 | 87,558 | | |
| vue.js | 86,016 | 87,938 | | |
| element.js | 86,269 | 88,191 | 87,680 | 511 |
| browser-worker.js | | 39,221 | 39,326 | 0 |

Growth 1,922 against a share of 1,800 (122 over). BASE was 388 over the plan's Task 8 ceiling (84,761 against 84,373; the 5 cytoband fix commits after b44ebaf added 286). One shrink pass saved 9 bytes. All rows are under the 94,208 user cap. Raised rows: index.js 87,040; react.js, svelte.js, vue.js 88,064; element.js 89,088.

## Files changed
src/browser/browser.ts, src/browser/track-view.ts, src/browser/painter.ts, src/browser/export.ts, tests/browser-regions.test.ts (new), tests/browser-size.test.ts, packages/genome-browser/size-budget.json.

## Self-review
- 1 pane: tag has no style attribute, center line sets `--ak-at` only in column mode, messages and notes take no box, no job has `share`. All 1-region suites pass.
- `nomap` is checked once per track against pane 0's contig, so 2 contigs do not flip `errFor` each frame.
- `setLoci` counts before any lookup and resolves every entry before it changes anything.
- Hidden and errored tracks get their cells rebuilt on a pane change.
- Found in review and fixed: a change of the pane count left the reads of a staying column under the old share. `setPanes` now calls `stale()`, so alignment cells fetch again and keep the old data on screen until then. Test added (RED first: 1 job in place of 2). A second added test wraps `fetch` to mark column 2's result truncated and asserts the note in that column and its `Zoom in` on that column.

## Concerns
1. Size: index.js 510 and element.js 511 bytes over the cumulative ceilings; 122 of that is this task.
2. `tests/browser-size.test.ts` line 206 changed: its spy on `TrackView.draw` read `[d,v,c]`; the new signature needs `[[{d,v}],c]`. "1-pane tests pass unchanged" holds for every other file.
3. The brief's `No features in chr2:1-500` cannot come from the fixture: `genes.gff3.gz` has features at chr2:100-200 and from chr2:500. The test uses `chr2:210-480`.
4. `idle` now cancels by pane, so at 1 region a zoom past the window no longer aborts a detail request of that track in flight (the no-key cancel did).
5. Readings where the brief is silent:
   - The locus field keeps the active pane's locus. The joined text of the spec waits for Task 12, because `go` cannot parse it yet.
   - The sub line follows the active pane.
   - The selected item's extent bar draws on pane 0's ruler only (Task 14).
   - `setLoci([])` throws `No contig or feature named ` with an empty name.
   - The grouping still ends when any pane changes contig (Task 16 owns `groupContig`).
   - The public `setLoci` has no 100 px refusal yet (Task 10: `narrowText`, `openLoci`).
6. The resize test asserts the redraw at 96 px columns. A narrower column lowers the least span, so no view changes at 200 px; the refit is shown by widening to 2,000 px.
7. Pointer paths (`point`, drag, wheel, click, `reads`, `itemsFor`) still act on the active pane and `cells[0]` (Tasks 11 and 14). `menu.ts` `top` and `figure` read pane 0 (Tasks 15 and 18).
8. At an odd total width the columns sit on half pixels (871 px gives left 439.5 for 2 columns), so 1 px lines can blur at ratio 1. `cols` is Task 1's code and is unchanged.

## Fix round 1

BASE 1df98c2, HEAD a213d6a (1 commit, amended once for its body, `Clip a column's message at its width and end its title in an ellipsis`).

### F1 (important), fixed
- `src/browser/track-view.ts` `setMessage`: with `box`, the node gets `style.overflow='hidden'` beside `left` and `width`. The title of a message with detail or a button takes the whole literal `gb:text-ink gb:truncate` with `box`, and keeps `gb:text-ink gb:whitespace-nowrap` without it. `gb:truncate` was already in the compiled CSS.
- `src/browser/style.css` is unchanged. The `.ak-msg` rule and the 1-region node are the 0.7.0 ones.
- The muted single-line form (`No features in <locus>`) keeps its `gb:bg-bg` child. It wraps inside its width, and the node now clips it.

### Covering tests
- `tests/genome-browser.spec.ts`, new describe `regions in columns`, 2 cases in Chromium and WebKit: 4 regions at an 870 px element and 8 regions at 1,180 px, each region `chr1:1-40,000`. Sample A shows `Zoom in to see reads` with `Zoom to 30 kb` in every column. Each case asserts n nodes, each node's left and width against `(body-8*(n-1))/n`, computed `overflow: hidden`, the title's right edge at or left of the node's, and that `elementFromPoint` 4 px into the gap and 4 px into the next column hits nothing of this message.
- `tests/browser-regions.test.ts`: the reads-window test asserts `style.overflow` `hidden` and the title class `gb:text-ink gb:truncate` at 2 regions, then no `style` attribute and `gb:text-ink gb:whitespace-nowrap` at 1 region. The message test asserts `overflow` `hidden` on the boxed `No features` node.

### RED, spec against 1df98c2
`AK_PORT=4189 npx playwright test tests/genome-browser.spec.ts -g "regions in columns"`: 4 failed.
```
4 regions (chromium, webkit): clip "visible", over true, title true
8 regions (chromium, webkit): clip "visible", over true, title false
```
The button crossed the gap at 4 regions. The title and the button crossed it at 8.

### GREEN
```
AK_PORT=4189 npx playwright test tests/genome-browser.spec.ts -g "regions in columns"
  4 passed (6.5s)
AK_PORT=4189 npx playwright test tests/genome-browser.spec.ts
  108 passed (1.2m)
npx vitest run tests/browser-regions.test.ts
  Test Files  1 passed (1)   Tests  13 passed (13)
npm test
  Test Files  154 passed (154)   Tests  2541 passed (2541)
npm run check
  COMPLETED 827 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS
```

### Sizes (Node 22.14.0, gzip bytes, after `npm run build`)
| entry | 1df98c2 | now | row |
|---|---|---|---|
| index.js | 86,683 | 86,743 | 87,040 |
| react.js | 87,742 | 87,801 | 88,064 |
| svelte.js | 87,558 | 87,619 | 88,064 |
| vue.js | 87,938 | 87,999 | 88,064 |
| element.js | 88,191 | 88,252 | 89,088 |
| style.css | | 6,062 | 14,336 |

`check-size.mjs` exits 0. No row raised. index.js is 570 over its Task 9 ceiling (86,173) and element.js 572 over (87,680). vue.js has 65 bytes left under its row.

### Concerns
1. `setTruncated` with `box` sets `max-width` and no clip. Its chip and `Zoom in` button do not shrink, so the note is probably wider than a 101 px column at 8 regions. Spec line 130 names the truncation line. Not measured and not changed: F1 names `setMessage` only.
2. Measured in Chromium on column 2 of Sample A. At 4 regions (870 px element, 684 px data width, 165 px columns) the title keeps 41 px and the 92 px button ends 8 px inside the node. At 8 regions (1,180 px element, 994 px data width, 117 px columns) the title is 0 px wide and the button ends 1.4 px inside the node, so the column shows the button alone. The button is `shrink-0`. 994 px is above `need(8)` (856 px), so Task 10's refusal does not reach the spec.
