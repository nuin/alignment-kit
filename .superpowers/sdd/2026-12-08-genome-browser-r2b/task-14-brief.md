### Task 14: Selection column, Open beside and highlights per column (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`sel` L59, `itemsFor` L469, `say` L473, `step` L477, `enter` L484, `click` L490-503, `selKey` L505, `reads` L519, detail `panel` L539-550, `over` L552, `openDetail` L570-574, `mark` L221, `bandAt` L228-235, marks panel L238), `src/browser/detail.ts` (`Open beside` button)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: panes, cells, active (Tasks 9 to 11).
- Produces: `sel:{tv,it,pane:Pane}`; the `Open beside` button and its disabled title.

- [ ] **Step 1: Write the failing tests** (2 panes, chr1 and chr1, then chr1 and chr2):
  - A click in column 2 selects the item from column 2's hits at `x-439`; `[`, `]` and Enter step in the selection's column, else in the active one.
  - The detail panel's `Open beside` adds a region right of the selection's column on the item's extent; at 8 regions the button is disabled with title `Open beside is off at 8 regions, the most the browser shows.`; at 2 regions in 250 px it shows the `narrowText` refusal on press and adds no region; at 1 pane the detail panel shows `Open beside`, and pressing it opens 2 regions with the item's extent in column 2.
  - The selected extent bar draws on the ruler of every column on the item's contig and on no other.
  - Shift-drag on column 2's ruler adds a highlight in region 2 coordinates; each column draws the highlights on its own contig; `Zoom to` in the popover and the panel moves the active region.
  - Closing the region that holds the selection clears it and closes the detail panel; closing another region keeps both. Closing the region whose highlight mark popover is open closes the popover; closing another region keeps it.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Detail fetches pass `it.di.contig`, which `items.ts` already sets, so `host.detail` never falls back to `s.shown`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 89,973, `element.js` at most 91,480.
- [ ] **Step 5: Commit** `Keep the selection in its column, add Open beside and draw highlights per column`.

