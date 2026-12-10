### Task 12: Locus text entry, setLocus, goTo and the echo rule

**Files:**
- Modify: `src/browser/browser.ts` (toolbar `go` hook L80-84, ctor L73-74: `at()` resolves space-separated coordinates for all 3 start-up sources through `openLoci(list,true)`, ctor L101-102 for names, `setLocus` L584-590, `goTo` L616-619, `goToHit` L621-626)
- Test: `tests/browser-regions.test.ts`, `tests/browser-names.test.ts` (additions only)

**Interfaces:**
- Consumes: `tokens`, `MAXREG` (Task 6); `setLoci` (Task 9); `openLoci`, `narrowText` (Task 10).
- Produces: one resolver used by the toolbar, `setLocus`, `goTo` and `config.locus`: the 2,400-character guard first, then the whole text through `parseLocus` with shown-track names (and the name index on async paths), then 2 to 8 tokens each resolved the same way; the token and length refusal lines (Shared types).

- [ ] **Step 1: Write the failing tests:**
  - `BRCA1 BRCA2 chr13:...` style text with 2 index names and a locus opens 3 regions in token order through the locus field and through `goTo`, which resolves with the first locus.
  - A feature named `heat shock protein` resolves from the whole text as one region; `"heat shock protein" GENE2` opens 2.
  - `GENE1 BRCA3 chr1:1-100` changes nothing, keeps the text and shows `BRCA3 is not a contig or a name; 2 of 3 regions found.` on the note line; `goTo` resolves `undefined`; 9 tokens show `At most 8 regions; remove 1.` and 12 show `At most 8 regions; remove 4.`, and a spy on `worker.names` sees 0 per-token lookups and at most 1 whole-text lookup for each.
  - A pasted list of 10,000 names `ABCD` joined by single spaces (49,999 characters) makes 0 `worker.names` calls and shows `Locus text has 49,999 characters; the field takes at most 2,400.`
  - `setLocus('chr1:1-100 zz')` throws `No contig or feature named zz` and changes nothing; it never reads the name index.
  - At 250 px, typing 3 loci shows `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` on the note line and changes nothing; `setLocus` of the same text throws it and `goTo` resolves `undefined`.
  - Echo: at 3 regions with region 1 at fractional bases after a clamp, `setLocus(formatLocus(getLocus()))` and `goTo` of the same text keep 3 regions; a different single locus makes 1 region.
  - `config.locus: 'chr1:1-1,000 chr2:1-500'` opens 2 regions; `config.locus: 'GENE1 GENE2'` opens 2 after the index answers; `config.locus` of 3 loci in a 250 px element opens 3 regions (ruling 13).
  - `goToHit` moves the active region. The names and typeahead suites pass unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-names.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Order: the length guard, then the whole text (at most 500 characters), then `tokens` and the count; above 8 tokens the refusal shows before any per-token lookup, and no index request runs before the length guard passes. The async path checks `live()` after every index answer, so a later keystroke drops the result. The echo test compares `formatLocus` of the resolved locus with `formatLocus(toLocus(panes[0].view))`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 88,673, `element.js` at most 90,180.
- [ ] **Step 5: Commit** `Open several regions from space-separated loci and names in the locus field, setLocus and goTo`.

