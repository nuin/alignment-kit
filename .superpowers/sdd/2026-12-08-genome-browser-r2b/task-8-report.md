# Task 8 report: per-column fetch key, share and row cache

Status: DONE_WITH_CONCERNS. BASE 4f81d01, HEAD d056a7c, branch `feat/r2b-t8`, worktree `/Users/nuin/Projects/alignment-kit-r2b-t8`. `feat/genome-browser-r2b` was still at 4f81d01 at commit time, so no rebase ran. Nothing pushed.

## Built

- `src/browser/worker-client.ts`: `fetch(j,progress?,key?:object)` and `cancel(track,key?:object)`. `Pending` holds `key`. A fetch drops the pending fetch of its track with the same key (`p.kind===kind&&p.key===key`). A fetch without a key drops only the pending fetch without a key. `cancel(track,key)` drops the fetches under that key; `cancel(track)`, `open` and `close` drop every key. The worker still cancels by job id.
- `src/browser/host-util.ts`: `FetchJob.share?:number`.
- `src/browser/host.ts`, `TrackHost.fetch`: for `s.t.type==='alignment'` and `j.share>1`, `c.budget.bytes` and `c.budget.records` are divided by `share` and floored, inside the fetch callback. `quota()` keeps no argument. `whole()`, `ref()` and `detail` keep full budgets.
- `src/browser/host.ts`, row cache: `Slot.rows` is `Map<string,Map<string,number>>`, 8 contigs at most, each capped at 100,000 rows. The contig map is picked below the abort check, so a job cancelled before its reader is ready leaves it alone. `Slot.contig` is removed. `Ctx.rows` is optional and set only by `fetch`; `featureData` runs only from `get` and `none`, so it reads `c.rows!`.
- Eviction order: least recently fetched. A fetch moves its contig to the newest place, and a 9th contig drops the one fetched longest ago. With insertion order, a region that stays on the first contig would lose its rows once per 8 contigs the other region visits.

## TDD evidence

RED: `npx vitest run tests/browser-worker.test.ts` with the final test file against the 3 source files of BASE 4f81d01 (a scratch worktree, removed after), 6 failed, 48 passed:

```
FAIL the worker script answers open, fetch, detail, cancel and close: expected 1000000 to be 250000
FAIL keys fetches by track and pane: 2 keys run side by side and a key aborts only its own previous fetch: expected [ false ] to deeply equal [ false, false ]
FAIL cancels in the worker only the job of the same pane, and posts share inside the job: expected [policy,fetch,cancel,fetch] to deeply equal ['policy','fetch','fetch']
FAIL splits the query budget of an alignment fetch by share, and of no other read: expected {bytes:268435456,records:1000000} to deeply equal {bytes:67108864,records:250000}
FAIL a column that reaches its share of the budget comes back truncated: expected false to be true
FAIL keeps the rows of each contig across fetches of other contigs, for the 8 contigs fetched last: expected +0 to be 1
```

At BASE the second key aborts the first fetch before it reaches the host, so 1 signal arrives where 2 are expected. The pin `lays out the reads of a contig the same after fetches of another contig` passes at BASE.

GREEN: `npx vitest run tests/browser-worker.test.ts tests/formats-budget.test.ts tests/browser-view.test.ts`: 3 files, 113 tests passed. `tests/browser-worker.test.ts` alone: 54 passed. Pinned tests unchanged and passing: L51-64 (no-key abort), L174 (rows on a new contig), L332-346 (detail and row cache after a cancelled fetch), L547 (16 buckets), `tests/browser-view.test.ts:296` (`quota` spy).

New tests (6) and 1 amended:

- 2 keys run side by side; second `a` aborts first `a`; no-key aborts only no-key; `cancel(t,a)`; `cancel(t)` leaves track `u`; `open` drops all 3.
- FakeWorker path: the cancel message carries only the first `a` job id; the posted job is `{...,share:2}`; the message keys are `id, job, kind, progress`.
- Budget: `{bytes:67108864,records:250000}` at `share:4`, `{bytes:89478485,records:333333}` at 3, full at 1 and absent; the first bucket read of `whole()` and the detail read see the full budget; `GffReader.features` sees the full budget at `share:4`.
- Truncation: `quota` of 400 records gives 133 reads untruncated without `share`, and `truncated:true` with at most 100 reads at `share:4`.
- Row cache: inline GFF, 10 contigs, 2 overlapping genes each. Rows of k1 survive fetches of k2; with 9 contigs k1 (refetched) and k3 keep rows and k2 is dropped.
- Alignment pin: read rows of chr1 are equal before and after a chr2 fetch. This passed before the change too.
- Worker script test: a fetch with `share:4` reaches `BamFile.read` with 250,000 records.

## Suite and checks

- `npm run check`: 0 errors, 0 warnings. `npm run check:quality`: exit 0.
- `npm test`: 2,453 to 2,455 of 2,456 pass in 4 runs. Each run has 1 to 3 timeouts at 5,000 ms, in different tests each time: `browser-worker.test.ts` "reads gzip assembly tables and caps their size and rows", `cli-input.test.ts` "stops at more than 1,000,000 contigs", `browser-size.test.ts` "keeps the keys of a track while it loads". The machine load average was 116 to 154 from other worktrees. The full suite at BASE (stash) failed 2 tests the same way. The 3 files pass alone: 116 of 116.
- `git diff --stat master -- src/genome/{bgzf,tabix,contigs,source}.ts`: empty.

## Sizes (gzip, Node 22.14.0, after `npm run build`)

| Entry | BASE | Now | Delta | Ceiling |
|---|---|---|---|---|
| index.js | 82,200 | 82,264 | +64 | 82,350 (+150) |
| react.js | 83,261 | 83,324 | +63 | |
| svelte.js | 83,076 | 83,141 | +65 | |
| vue.js | 83,457 | 83,521 | +64 | |
| element.js | 83,710 | 83,773 | +63 | 83,860 (+150) |
| browser-worker.js | 39,076 | 39,221 | +145 | 39,326 |
| genome-browser.global.js | 117,786 | 117,945 | +159 | 204,800 |

Row cache by contig alone: 91 bytes of the worker's 145 (39,167 without the share line). `scripts/check-size.mjs`: all 57 entries within budget. `size-budget.json` not edited (P4).

## Files changed

- `/Users/nuin/Projects/alignment-kit-r2b-t8/src/browser/host-util.ts`
- `/Users/nuin/Projects/alignment-kit-r2b-t8/src/browser/worker-client.ts`
- `/Users/nuin/Projects/alignment-kit-r2b-t8/src/browser/host.ts`
- `/Users/nuin/Projects/alignment-kit-r2b-t8/tests/browser-worker.test.ts`

## Self-review

- Brief items covered: key, cancel, open, share split, truncation, feature track ignores share, `whole()` budget, row cache, 9th contig, worker script pass-through.
- `cancel(track,key)` leaves detail and open jobs, which have no key. Task 9 decides whether `idle` needs more.
- A fetch cancelled during its read (after the reader is ready) has already moved its contig to the newest place and may have dropped the oldest of 9. No rows are written by it.
- No export added; Knip passes.

## Concerns

1. The brief and Review Focus 2 say the row cache holds read rows. It does not: `c.rows` is read only by `featureData` (`host.ts:46`), and `layoutReads` takes no cache. Read rows on chr1 were already equal after a chr2 fetch at BASE. Ruling 6 is implemented as written and helps feature tracks; the RED test is on a feature track and the alignment case is a pin. No row cache was added to `layoutReads`, since the spec allows the worker 2 changes.
2. One region differs from 0.7.0 in one case: a feature track that leaves a contig and returns finds its old rows, where 0.7.0 packed again. Ruling 6 causes it.
3. "Drops the oldest" is read as least recently fetched.
4. The scratchpad file `sz.sh` is shared by the parallel agents and another agent replaced it mid-run. 2 calls of it from this task then ran `npm run build:packages` in `/Users/nuin/Projects/alignment-kit-r2b` (the feat worktree, about 01:28 and 01:30). That rebuilds the ignored `packages/*/dist` there and touches no tracked file. The sizes in this report come from the inline command run in the t8 worktree.
5. `npm test` has load timeouts on this machine today, also at BASE; a rerun on a quiet machine is needed for a clean full run.
