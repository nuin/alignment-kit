### Task 10: Region header row, close, show only and the 100 px refusal

**Files:**
- Modify: `src/browser/browser.ts` (head DOM L86-96, `paint` head height, ResizeObserver), `src/browser/style.css` (header row rule under `.ak-browser`)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `need`, `COL_MIN` (Task 1); `setLoci` (Task 9).
- Produces: `Pane.head` (a `div` per column in a `[data-regions]` row); the private `narrowText(n,w)`; the private `openLoci(list,wide=false)` behind `setLoci`, whose `wide` skips the 100 px check (ruling 13).

- [ ] **Step 1: Write the failing tests:**
  - At 1 pane there is no `[data-regions]` row, the head canvas is 44 px tall and `$$('.ak-ruler')` lists 2 elements with the 24 px row second.
  - At 2 panes the row sits above the overview, 20 px tall, with one cell per column holding the locus `chr1:1-1,000` (or the name it was opened from, then the locus in muted text when it fits) and a button labelled `Close region 2`; the head canvas is 64 px tall; `.ak-ruler` still counts 2.
  - Close on region 1 leaves region 2 alone and removes the row; its in-flight fetch resolves after the close and draws nothing.
  - A press on region 2's locus text makes region 2 the only region.
  - At 250 px, `setLoci` of 3 loci throws `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` and changes nothing; a resize to 200 px after opening 2 closes none, and columns under 100 px still draw.
  - The bypass (ruling 13): at 250 px the private `openLoci` of 3 loci with `wide` opens 3 regions; in a 0 px element it opens 3 and draws them after a resize to 870 px. The start-up and `setState` cases land in Task 17, which wires those paths to it.
  - The compiled CSS test (`tests/browser-view.test.ts` css block) passes with the new classes.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The header cells sit at the column lefts from `cols`; the close button is an `ak-btn` with `aria-label`; the name gives way to the locus when the cell is under 160 px (left to the builder; state the value in the commit body). The row is not an `.ak-ruler`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 87,073, `element.js` at most 88,580.
- [ ] **Step 5: Commit** `Add the region header row with close and show only, and refuse columns under 100 px`.

