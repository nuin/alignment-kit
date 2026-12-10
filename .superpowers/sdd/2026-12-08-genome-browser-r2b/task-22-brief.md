### Task 22: Gates, budgets and audit

**Files:**
- Create: `docs/genome-browser-benchmark-results-0.7.0.json` (copy before the rerun), `docs/source-similarity-results-browser-2b.json`
- Modify: `scripts/genome-browser-benchmark.mjs` (`GATES` L14, `lib()` L79-112, `scenarios()` L126-169, gates L230-249), `docs/genome-browser-benchmark-results.json`, `tests/docs-genome-browser-guide.test.ts` (L68 reads the 0.7.0 copy), `docs/performance.md`, `packages/genome-browser/size-budget.json`, `docs/source-similarity-audit.md`, `tests/docs-genome-browser.test.ts`

- [ ] **Step 1: Extend the benchmark:** `regions8` (8 regions, each with a feature, a signal and a variant track; pan one region; p95 at most 16 ms, the existing `lim` rule); `regions4Reads` (4 regions on the 30x bench BAM; first draw of all 4 at most 1.5 times 1 region on the same data); `ideogram` (a seeded synthetic file with 862 rows over 24 contigs of hg38 lengths, written next to `big.bedgraph`, timed on its densest contig; draw at most 1 ms per frame). `docs/performance.md` states that the file is synthetic in place of the UCSC hg38 `cytoBand.txt` the spec gate names, and the PR body names the substitution. Keep `genome-browser.global.js` at most 200 KB gzip.
- [ ] **Step 2: Run `npm run benchmark:genome-browser`.** Expected: every gate met; record the results and the before and after size rows of each task in `docs/performance.md`, keeping, unreworded, the sentence with "has no gate" (`tests/docs-genome-browser-guide.test.ts:74`) and the 2a row-raise sentence (`tests/docs-genome-browser.test.ts:85`).
- [ ] **Step 3: Budgets.** Raise each grown row to the next KiB above its Node 22 size within the caps; the commit body names each row.
- [ ] **Step 4: Similarity screening.** With the user's answer from Order and models, clone the pinned corpora into `../audit-corpora`. Then run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json docs/source-similarity-results-browser-2b.json 20 40` over `src/browser/pane.ts`, `src/browser/cytobands.ts`, `src/browser/draw/ruler.ts`, `src/browser/locus.ts` and the region code of `src/browser/browser.ts`; record counts and local lines only in a `### Release 2b files` section and pin it in a test beside the 2a one.
- [ ] **Step 5: Full gate under Node 22:** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run release:check`, then `npm run check:quality` and `npm run test:browser` with the same prefix. Expected: exit 0.
- [ ] **Step 6: Commit** `Record release 2b gates, budgets and the similarity screening`.

---

## Spec coverage

| Spec section | Tasks |
|---|---|
| Ideogram: config and loading | 2 |
| Ideogram: drawing, tokens, export | 3 |
| Ideogram: reading it (overview click, drag, readout, contig cell) | 4 |
| Ideogram: JBrowse import | 5 |
| Regions: model and task 1 gate | 1 |
| Regions: entering regions (locus field, tokens, setLocus, goTo, echo) | 6, 12 |
| Regions: typeahead | 13 |
| Regions: new API (`getLoci`, `setLoci`, `loci`) and wrappers | 9, 19 |
| Regions: `Open beside` | 14 |
| Regions: layout (header row, columns, messages, 100 px refusal) | 9, 10 |
| Regions: the active region and keys | 11 |
| Interaction: highlights, selection | 14 |
| Interaction: y range | 15 |
| Interaction: allele grouping | 7, 16 |
| Interaction: export | 18 |
| Data and limits (fetch per column, share, refetch) | 8, 9 |
| State and links | 7, 17 |
| UI spec and docs, demo | 3, 11, 20, 21 |
| Messages | 2, 9, 10, 12, 14 |
| Hostile input | 2, 6, 12 |
| Tests (unit, Playwright, import) | 1 to 21 |
| Acceptance gates and screening | 22 |
