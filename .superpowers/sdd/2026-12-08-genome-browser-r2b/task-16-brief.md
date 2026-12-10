### Task 16: Allele grouping with groupContig

**Files:**
- Modify: `src/browser/browser.ts` (`setView` L246 contig-change clear, `grouped` L521, `groupAt` L524, `groupKey` L530-537, `load` options L332, `getState` leaves `groupContig` out at 1 pane)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `groupContig` in `STATE_KEYS` (Task 7).
- Produces: `grouped(tv,p)` is true when `group` lies in `p`'s window and `p.view.contig` equals `groupContig`, read as pane 0's contig when absent.

- [ ] **Step 1: Write the failing tests** (2 panes on chr1 and chr2):
  - `g` on a focused alignment track groups at the active region's center and sets `groupContig` to its contig.
  - A grouping at chr1:5,001 makes column 1's fetch carry `group`, and column 2 on chr2 at a window holding 5,001 fetches without it.
  - Moving region 2 to another contig keeps the grouping while region 1 shows chr1; moving region 1 off chr1 too ends it, with one `state` event.
  - `getState()` and the session tracks of `exportSession()` at 2 panes write `groupContig`; at 1 pane neither does (`exportSession` copies `portable(tv.options)`, so the rule covers it too), and the 1-pane grouping tests at `browser-reads.test.ts:376-440` pass unchanged.
  - `setState` with `group` and no `groupContig` reads pane 0's contig.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-reads.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** At 1 pane the end rule gives the 0.7.0 behavior: the view leaves the contig, the grouping ends.
- [ ] **Step 4: Run the test files and the Node 22 size check.** Expected: PASS; `index.js` at most 90,673, `element.js` at most 92,180.
- [ ] **Step 5: Commit** `Keep an allele grouping on its contig across regions`.

