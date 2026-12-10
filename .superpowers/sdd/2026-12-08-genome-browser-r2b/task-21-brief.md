### Task 21: Demo and browser tests

**Files:**
- Modify: `scripts/browser-fixtures.mjs` (`--demo` writes a synthetic `cytobands.txt` for chr1 200,000 and chr2 60,000), `scripts/browser-fixtures.sh` (demo keep list), `demo/public/browser/cytobands.txt`, `examples/browser/main.ts` (`assembly.cytobands`, Files list entry labeled synthetic, a `Two regions` link that calls `setLocus('chr1:1-6,000 chr2:1-6,000')`), `tests/genome-browser.spec.ts` (L49-60: 7 files becomes 8)

- [ ] **Step 1: Regenerate the demo data** with `scripts/browser-fixtures.sh demo demo/public/browser`; only `cytobands.txt` is new and the other files are byte-identical.
- [ ] **Step 2: Add Playwright tests** (Chromium and WebKit): type 3 loci in `Locus or feature name` and see 3 header cells; drag in column 2 and see only region 2 move; close region 2 and see 2 cells; export SVG and find 2 `ruler` groups; axe finds no violation with the header row shown; the ideogram band rects appear in the demo's SVG export; the touch test at L534 passes.
- [ ] **Step 3: Run `npm run build && AK_PORT=4175 npx playwright test`.** Expected: all pass in both browsers; a WebKit `page.goto` timeout is rerun 3 times before it counts.
- [ ] **Step 4: Commit** `Show the ideogram and 2 regions in the demo`.

