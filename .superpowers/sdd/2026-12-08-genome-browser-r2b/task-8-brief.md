### Task 8: Per-column fetch key, share and row cache (parallel)

**Files:**
- Modify: `src/browser/host-util.ts` (`FetchJob` L9), `src/browser/worker-client.ts` (`Pending` L27, `drop` L43, `job` L44 with its drop call L45, `fetch` L67, `cancel` L76), `src/browser/host.ts` (`Slot` L186, `fetch` L249-258)
- Test: `tests/browser-worker.test.ts`

**Interfaces:**
- Produces: `FetchJob.share?:number`; `BrowserWorker.fetch(j,progress?,key?:object)`; `BrowserWorker.cancel(track,key?)`. The worker message carries `share` inside `job` and nothing else new. Task 8 edits no `browser.ts` caller; Task 9 switches `idle` to the keyed cancel.

- [ ] **Step 1: Write the failing tests:**
  - 2 fetches of one track with keys `a` and `b` both resolve; a second fetch with key `a` aborts the first `a` fetch; a fetch with no key still aborts a pending no-key fetch (the pinned test at L51-64 passes unchanged); `cancel(track)` drops both keys; `cancel(track,a)` drops only `a`; an `open` drops every fetch of the track.
  - `host.fetch` with `share:4` on an alignment track hands its readers a budget of `floor(268435456/4)` bytes and 250,000 records: a spy on the alignment reader's query options sees `{bytes:67108864,records:250000}` at `share:4` and `{bytes:268435456,records:1000000}` with `share` absent; and a result cut by it carries `truncated:true`; a feature track ignores `share`; `whole()` keeps its own full budget (the expectation at L547 stays).
  - Alternating fetches of one alignment track on `chr1` and `chr2` keep each contig's read rows: a read drawn on row 3 at `chr1` is on row 3 after a `chr2` fetch and a second `chr1` fetch; a 9th contig drops the oldest; the detail test at L332-346 passes unchanged.
  - The worker script test at L457-469 passes a job with `share` through.
- [ ] **Step 2: Run `npx vitest run tests/browser-worker.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `share` divides `c.budget.bytes` and `c.budget.records` inside the `fetch` callback when `j.share>1` and the reader is an alignment reader; `quota()` keeps no argument, so the spy at `tests/browser-view.test.ts:296` holds.
- [ ] **Step 4: Run the test file, `npx vitest run tests/formats-budget.test.ts tests/browser-view.test.ts`, the Node 22 size check after the rebase.** Expected: PASS; `browser-worker.js` at most 39,326; `index.js` grows by at most 150 bytes.
- [ ] **Step 5: Commit** `Key fetches by track and pane, split the alignment budget by share and keep read rows per contig`. The body gives the bytes of the row cache change (ruling 6).

