### Task 15: One y range across columns

**Files:**
- Modify: `src/browser/painter.ts` (`DrawOpts` L31), `src/browser/draw/signal.ts` (L8-10), `src/browser/draw/alignment.ts` (L84-85), `src/browser/draw/variant.ts` (L23), `src/browser/browser.ts` (`paint` passes per-column opts), `src/browser/menu.ts` (`top`)
- Test: `tests/browser-regions.test.ts`, `tests/browser-draw.test.ts` (additions only)

**Interfaces:**
- Produces: `DrawOpts.range?:{min,max}`, `depthMax?`, `densityMax?`; `signalRange(d,v):[number,number]`, `maxDepth(d,v):number`, `maxDensity(d):number`; `trackScale(tv,cols)` (Shared types), the one function `paint` and `figure` (Task 18) call for a track's range, `depthMax`, `densityMax` and forced `junctions:'on'`.

- [ ] **Step 1: Write the failing tests:**
  - Draw functions with none of the 3 fields give the 0.7.0 call lists (the pinned hit lists at `browser-reads.test.ts:295-304` stay).
  - 2 columns of one signal track with values 0 to 10 and 0 to 100 both label 0 to 100; `min` and `max` on the track win.
  - Coverage takes the deepest column in view; junction counts keep their own scale.
  - 2 columns of one variant track in density mode, with densest bins 3 and 12, both scale to 12.
  - When any column's data has junctions, every column draws the 40 px band, so reads start at the same y.
  - An `Auto` alignment track with 3 rows in column 1 and 40 rows in column 2, with the band on in both, gets each column's pitch from `rowFit(rows,h-rt-6)` of `draw/alignment.ts:123` for the test's track height; the 2 pitches differ and match that formula.
  - A column still loading leaves the range to the columns with data, and its arrival redraws the others with the wider range.
  - At 1 pane `drawTrack` gets none of the 3 fields; the menu's Fixed scale starts from the largest value across columns.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-draw.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `paint` gathers each track's column data first, calls `trackScale` at 2 or more panes, then draws; a band-on column sets `junctions:'on'` in every column's opts. Task 18 calls the same `trackScale` from `figure`, so the export and the screen use one result.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 90,373, `element.js` at most 91,880.
- [ ] **Step 5: Commit** `Share one y range per track across its columns`.

