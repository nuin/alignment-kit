### Task 18: Export of every column

**Files:**
- Modify: `src/browser/export.ts` (`HEAD` L9, `Figure` L13, `figureSize` L18, `paintFigure` L31-56), `src/browser/browser.ts` (`figure` L667-671, `exportPanel` L676-680)
- Test: `tests/browser-session.test.ts`, `tests/figure-export.test.ts` (additions only)

**Interfaces:**
- Consumes: `trackScale` (Task 15), whose result `figure` copies into `Figure.tracks[].opts`.
- Produces: `Figure.cols?:{contig:string;length:number;start:number;end:number;left:number;width:number;title:string;highlights?:Band[];cyto?:Cyto;data:(TrackData|undefined)[]}[]`, present at 2 or more panes; head 64 px with it.

- [ ] **Step 1: Write the failing tests:** at 1 pane `exportSvg()` is byte-identical to the 0.7.0 output (the pinned 666 x 391 px test passes unchanged); at 2 panes the SVG is `label+870` wide and 20 px taller, holds one `ruler` group per column at left 0 and 439, the 2 header loci as text, each track drawn twice inside clips of 431 px, and the ideogram when cytobands load; `exportPng` at 2 panes has the same size times the ratio; the export panel shows the joined loci; 2 signal columns with values 0 to 10 and 0 to 100 both label 0 to 100 in `exportSvg()`, and a junction band in one column draws in every column of the SVG.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts tests/figure-export.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `shift` per column inside the existing `at` group names.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 91,423, `element.js` at most 92,930.
- [ ] **Step 5: Commit** `Export every region with its header, overview and ruler`.

