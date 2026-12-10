### Task 4: Overview row click, drag, readout and contig cell

**Files:**
- Modify: `src/browser/browser.ts` (overview div L91 gets a reference and pointer handlers; `point` L194-204 readout; `contigCell` L96 third span), `tests/genome-browser.spec.ts` (L534 only if the tap now breaks it)
- Test: `tests/browser-cytobands.test.ts`, `tests/browser-view.test.ts` (additions only)

**Interfaces:**
- Consumes: `bandAt`, `Assembly.bands`, `zoom`, `setView`.
- Produces: the overview row's press, drag and hover behavior.

- [ ] **Step 1: Write the failing tests** (870 px, contig chr1 40,000 at `chr1:1,001-2,000`):
  - A press and release of under 3 px at overview x `8+0.5*(870-16)` centers the view at 20,000 and keeps the span of 1,000.
  - A drag from overview x 100 to 300 zooms to the contig range under those x values in overview coordinates `(x-8)/(W-16)*L`, clamped to the contig.
  - Without cytobands the same click and drag work.
  - Hovering the overview row sets the footer position to `chr1:20,001 q21.31` with cytobands and `chr1:20,001` without; leaving it clears it.
  - The contig cell gains a third line, `p12` (the band at the view center 1,500 in the Task 2 fixture), when cytobands load and has 2 lines without.
  - The 24 px ruler drag, Shift-drag and band popover tests pass unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-cytobands.test.ts tests/browser-view.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `setPointerCapture` and the 3 px rule of the ruler row. Run `AK_PORT=4175 npx playwright test tests/genome-browser.spec.ts -g "touch"`; the L534 tap now centers the view, and the test asserts only `data-pointer` and 44 px controls, so it should hold; if it fails, tap the toolbar instead and say so in the commit body.
- [ ] **Step 4: Run the test files and the Node 22 size check.** Expected: PASS; `index.js` at most 83,923, `element.js` at most 85,430.
- [ ] **Step 5: Commit** `Center or zoom from the overview row and show the band under the pointer`.

