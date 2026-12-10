### Task 6: Locus tokenizer (parallel)

**Files:**
- Modify: `src/browser/locus.ts` (after `formatLocus` L37)
- Test: `tests/browser-config.test.ts` (new `describe('locus tokens')`)

**Interfaces:**
- Produces: `MAXTEXT`, `MAXREG`, `tokens` (Shared types). `MAXLOC` stays 500 per token; `parseLocus`, `isLocus` and `formatLocus` do not change.

- [ ] **Step 1: Write the failing tests:** `tokens('BRCA1 BRCA2  chr13:32,315,508-32,400,268')` gives 3 tokens; `tokens('"heat shock protein" BRCA2')` gives `['heat shock protein','BRCA2']`; an unclosed quote takes the rest as one token; tabs and newlines split; `tokens('')` gives `[]`; 1,200 one-letter names (2,399 characters) give 1,200 tokens in under 50 ms; 9 names of 200 characters each (1,808 characters) give 9 tokens; 10,000 names give `undefined` in under 50 ms; a text of 2,401 characters gives `undefined` and one of 2,400 does not; the long-input test at `browser-config.test.ts:140` passes unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-config.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** as one left-to-right scan with no regular expression over the whole text.
- [ ] **Step 4: Run the test file.** Expected: PASS. Size is measured after the rebase on the feat branch: `index.js` grows by at most 250 bytes.
- [ ] **Step 5: Commit** `Split locus text of up to 2,400 characters into tokens, with double-quoted names kept whole`.

