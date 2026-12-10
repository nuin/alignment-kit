### Task 13: Typeahead completes the token at the caret (parallel)

**Files:**
- Modify: `src/browser/toolbar.ts` (`locusField` L105-183: `suggest` query, `choose` L133-136, `retry`, `invalid` L116)
- Test: `tests/browser-typeahead.test.ts` (additions only)

**Interfaces:**
- Consumes: `tokens` (Task 6); the `go` hook (Task 12).
- Produces: caret-token typeahead. `ToolbarHooks` does not change.

- [ ] **Step 1: Write the failing tests:** with `GENE1 BR|` and the caret after `BR`, `suggest` gets `BR` 150 ms after the last input; under 2 characters in the caret token no search runs; picking `BRCA2` replaces that token, leaves `GENE1 BRCA2` in the field and calls `go` with it; a picked name with a space goes in as `"heat shock protein"` when other tokens exist and bare when alone; with no space in the field `pick(row)` runs as in 0.7.0; every existing typeahead test passes unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-typeahead.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** from `input.selectionStart`; the stale-result check compares the caret token.
- [ ] **Step 4: Run the test file and the Node 22 size check after the rebase.** Expected: PASS; `index.js` grows by at most 400 bytes.
- [ ] **Step 5: Commit** `Complete the locus token at the caret and keep the other tokens`.

