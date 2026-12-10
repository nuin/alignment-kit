### Task 11: Active region, pointer and key routing (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`KEYS` L40, keydown L130-147, lane pointer L149-167, dblclick and wheel L168-173, ruler L175-187, overview handlers of Task 4, `point` L194-204, `chrome`), `src/browser/dialogs.ts` (`KEYS` L8-12), `tests/browser-session.test.ts` (L298: 14 rows becomes 15, the only edited assertion), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 7 key rows L722-746)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `Pane.head` (Task 10).
- Produces: `active` routing; the `,` and `.` keys; header `aria-current="true"` and a 2 px `--ak-accent` top line on the active cell.

- [ ] **Step 1: Write the failing tests** (2 panes):
  - A pointerdown in column 2 makes region 2 active; a drag there pans region 2 by `dx*span2/431`; ctrl-wheel there zooms region 2 at the pointer's fraction of column 2; a double click there zooms region 2; a pinch with both pointers in column 2 zooms region 2.
  - The 24 px ruler drag and the overview click in column 2 act on region 2 with column-local x.
  - Events: a drag, a ctrl-wheel and ArrowRight on region 2 each fire exactly 1 `loci` event with both loci and 0 `locus` events, and 150 ms later 1 `state` event; a pan of region 1 fires both `loci` and `locus`. The locus text of that `state` event is tested in Task 17.
  - After a pointerdown in column 2, region 2's header cell has `aria-current="true"` and region 1's has none; `,` moves it back; `src/browser/style.css` holds a rule giving an `[aria-current=true]` header cell a 2px top border in `var(--ak-accent)` (asserted on the source file, since jsdom does not compute Tailwind output).
  - With region 2 active, ArrowRight, `+`, `-` and `h` (no selection) act on region 2 only.
  - `,` and `.` move the active region from the root and from a focused track, and the live region reads `Region 1 of 2, chr1:1-1,000`; they do nothing in the locus field, with a modifier, or with a blocking panel open; `[` and `]` on a focused track still step items.
  - The span chip, footer scale and contig cell follow the active region; the locus field shows `chr1:1-1,000 chr2:1-500`.
  - The hover line and tip show only in the column under the pointer, with that column's contig in the footer.
  - The shortcuts sheet lists 15 rows in 3 groups with `,` and `.` in Move.
  - At 1 pane `,` and `.` leave the live region text, the view, the emitted events and `defaultPrevented` as they were.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-session.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** One helper finds the pane under a clientX from the `cols` lefts; `drag`, `pinch` and `down` carry their pane. `,` and `.` run before the focused-track block with the same text-field and panel gate as `KEYS`. With 1 pane the handler returns before touching the live region, the view or the event, and does not call `preventDefault`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts tests/docs-genome-browser.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 87,973, `element.js` at most 89,480.
- [ ] **Step 5: Commit** `Route pointer and keys to the region under the pointer, and add the , and . keys`.

