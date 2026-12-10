# Task 2 report: cytoband reader and config

Status: DONE_WITH_CONCERNS. BASE 4f81d01, HEAD 051b1b6, 1 commit: "Read UCSC cytoband files for the assembly, with one warning for skipped rows".

## Built

- `src/browser/cytobands.ts`: `STAINS`, `Cyto`, `parseCytobands(text,file,canon)`, `cytoAt(c,pos)` (P11 name). No `src/genome` import.
- `src/browser/assembly.ts`: `text()` takes `string|File`; `loadCytobands` is that reader; `Assembly.cyto` (P11 name) is an empty Map without a file.
- `src/browser/browser.ts`: `createBrowser` starts the read before `Assembly.load`, awaits it after, and pushes its error or warning into `Boot.errors` with `trackId` `cytobands`. `taken` holds `cytobands` when the value is a URL or a File. `exportSession` keeps a URL and deletes a File.
- `src/browser/config.ts`: `checkConfig` reports `assembly.cytobands: 5 is not a URL or a File` through `badKey`.
- `src/browser/msg.ts`, `msgs.ts`: `cytobandRow(file,line,col,cause)`, `cytobandRead(file,cause)`, and `CYTO`, the config line both fixes and the config check share.
- `src/browser/types.ts`: `AssemblyConfig.cytobands?:string|File`, shape as the brief gives it.
- `packages/genome-browser/size-budget.json`: 5 rows raised (P4).
- Tests: `tests/browser-cytobands.test.ts` (20 tests), `tests/fixtures/browser/cytoBand.txt` (10 rows), 2 `BRO` samples, 1 fuzz case.

## Parser rules

- Rows split on tab with empty fields kept. `#` and blank lines are skipped and do not count. The first 1,000,000 data rows are read (`REFS`).
- Start and end match `/^\d{1,15}$/`. A bad start gives column 2. A bad end, or an end below the start, gives column 3. The line number is the 1-based file line.
- The warning text: `cytoBand.txt line 3 column 2: start and end must be whole numbers, the end at or above the start; rows skipped: 2`.
- Rows on a contig `canon` does not know are dropped before validation, so they never warn.
- `gpos` reads as `gpos100`, any other unknown or missing stain as `gneg`. Names keep 64 characters.
- A row with an empty name and `gneg` adds no band, so an unbanded `cytoBandIdeo` contig has no map entry.
- Read errors: a `BrowserTrackError` (404 `http`, `too-large`, cut gzip `format`) passes through with its own fix; any other error becomes `cytobandRead` with code `format`. This follows the `namesUnavailable` call.

## TDD evidence

RED: `npx vitest run tests/browser-cytobands.test.ts tests/messages.test.ts` before any source change.

```
 FAIL  tests/messages.test.ts > message audit > has a sample for every message
- Expected
+ Received
    "badLocus",
+   "cytobandRead",
+   "cytobandRow",
    "idxHtml",
 FAIL  tests/messages.test.ts > message audit > browser cytobandRow
 FAIL  tests/messages.test.ts > message audit > browser cytobandRead
TypeError: MSG[k] is not a function
 ❯ tests/messages.test.ts:29:79

 Test Files  2 failed (2)
      Tests  3 failed | 109 passed (112)
```

(`tests/browser-cytobands.test.ts` is the second failed file: it failed at import because `src/browser/cytobands` did not exist, so none of its tests ran. The block is copied from the run's output; the saved copy in the shared scratchpad was overwritten by another task's file of the same name.)

GREEN: `npx vitest run tests/browser-cytobands.test.ts tests/messages.test.ts tests/formats-fuzz.test.ts` at HEAD.

```
 Test Files  3 passed (3)
      Tests  149 passed (149)
```

## Full suite and checks

- `npx vitest run --maxWorkers=3`: 153 files, 2,473 tests, all pass.
- `npm test` at default concurrency: 3 runs, 1 to 4 tests timed out at 5,000 ms in each, a different set each time (`cli-input` 1,000,000 contigs, `browser-worker` gzip tables, `genome-fixtures`, `synteny-fixtures`, `browser-size`). The machine load average was 130 to 300 during those runs. Each failed file passes alone.
- `npm run check`: 0 errors, 0 warnings.
- `npm run check:quality`: exit 0, no finding in `cytobands.ts`.
- `npm run build` and `node scripts/check-size.mjs`: all 57 entries within budget after the raise.
- `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts`: empty.

## Sizes (Node 22.14.0, gzip bytes)

| Entry | BASE | HEAD | Ceiling | Row |
|---|---|---|---|---|
| index.js | 82,200 | 83,116 | 82,823 (293 over) | 82,944 to 83,968 |
| react.js | 83,261 | 84,173 | | 83,968 to 84,992 |
| svelte.js | 83,076 | 83,990 | | 83,968 to 84,992 |
| vue.js | 83,457 | 84,371 | | 83,968 to 84,992 |
| element.js | 83,710 | 84,622 | 84,330 (292 over) | 83,968 to 84,992 |
| genome-browser.global.js | 117,786 | 118,487 | | 204,800 |
| browser-worker.js | 39,076 | 39,076 | | unchanged |
| cli.js | 26,574 | 26,574 | | unchanged |

The task grew index.js by 916 bytes against a share of 600. The first build grew it by 1,093; 5 shrink passes removed 177 (one shared fix text, one cause text, `split` in place of an index scan, the field comment moved out of the class body, a shorter row count). The ESM entries ship unminified, so identifiers and layout count. The main chunk grew 786 bytes and the config chunk 176.

## Files changed

packages/genome-browser/size-budget.json, src/browser/assembly.ts, src/browser/browser.ts, src/browser/config.ts, src/browser/cytobands.ts (new), src/browser/msg.ts, src/browser/msgs.ts, src/browser/types.ts, tests/browser-cytobands.test.ts (new), tests/fixtures/browser/cytoBand.txt (new), tests/formats-fuzz.test.ts, tests/messages.test.ts.

## Self-review

- Names follow P11. `AssemblyConfig.cytobands`, `types.ts` and `config.ts` shapes match the brief for Tasks 5 and 7.
- `cytoAt` and `STAINS` have no production reader yet; the test imports both and Knip passes.
- A value that is neither a string nor a Blob starts no read and takes no ID; `checkConfig` gives the one error.
- The read promise has its catch attached at creation, so a rejecting `Assembly.load` leaves no unhandled rejection.
- A template constant in `msg.ts` that referenced `CYTO` stayed in `cli.js` and `browser-worker.js` (cli.js reached 26,637, over its row). The fix text is inline in both functions, and both bundles are back at their BASE bytes.

## Concerns

1. Size: index.js is 293 bytes and element.js 292 bytes over the Task 2 ceilings, both under the 94,208 cap. Later ceilings assume 600; the final element.js margin of 1,178 drops to about 886 unless a later task gives bytes back.
2. The warning cause does not quote the bad value. It names the line, the column, the rule and the count. Quoting the value cost about 75 bytes.
3. The `too-large` error of a cytoband file keeps the chromSizes fix text, `Give a chromSizes or alias table under 64 MiB, plain or gzip.`, because the spec says the same reader and its `too-large` message.
4. `cytobandRead` fires only for an error that is not a `BrowserTrackError` (a File that can no longer be read). HTTP, CORS, size and gzip errors keep their own code and fix.
5. A row with an empty name and `gneg` is dropped per row. A banded contig that also holds such a row loses that one row.
6. `createBrowser` awaits the cytoband read before it resolves, as the brief says, so a slow cytoband host delays start-up; a failed one does not block it.
7. `npm test` at default concurrency timed out on 1 to 4 unrelated heavy tests per run under a load average above 130. The new file adds a 65 MiB inflate and a 1,000,005-row parse, about 2 s alone.
8. A file whose rows name no contig of the assembly gives 0 bands and no warning. An HTML page behind a 200 and a space-separated file both do this. The spec's drop rule allows it.
9. `text.split('\n')` builds every line before the `REFS` stop, as `rows()` does for chromSizes. The 1,000,005-row case parses in about 1 s.
10. The coverage floors were not run. The `String(e)` fallback in the read catch is the one new branch no test reaches.

## Fix round 1

BASE 051b1b6. 1 commit: "Refuse a Blob with no name in assembly.cytobands".

### F1: a Blob with no name was ignored with no error

- Cause: `checkConfig` accepted any `Blob` (`config.ts:112`). `createBrowser` used `cb.name` as the test for a set value (`browser.ts:722`), so a plain Blob gave no read, no `cytobands` ID and no error.
- Change: both sites now test `instanceof File`. `config.ts:112` reads `!(cy instanceof File)`. `browser.ts:722` reads `cb instanceof File?cb.name:undefined`.
- Result: a plain Blob gets 1 `format` error with `trackId` `config` and the message `assembly.cytobands: a Blob is not a URL or a File`. No read starts and no track ID is taken. This follows the brief (`a string or a File, through badKey`) and the type `string|File`.
- The fallback name (`cb.name||'cytobands'`) was not used. It would read a value the type and the message exclude, and give `Ideogram unavailable for cytobands`.
- Self-review correction: the rule is "a value that is neither a string nor a File starts no read and takes no ID; `checkConfig` gives the one error". The earlier line said "nor a Blob".
- `new File([],'')` passes both tests and is read, as before.

### Covering test

`tests/browser-cytobands.test.ts`, "refuses a Blob with no name through checkConfig, starts no read and takes no ID" (21 tests in the file, 20 before). It uses `new Blob(['chr1\t0\t100\ta\tgneg\n'])` and asserts:

- `checkConfig` returns the error with code `format`, `trackId` `config` and the message above.
- `createBrowser` emits exactly 1 error, the same one.
- `asm.cyto.size` is 0.
- A track with `id:'cytobands'` keeps the ID `cytobands`, so `taken` was not touched.
- `exportSession().assembly` has no `cytobands` key.

RED, with the source of 051b1b6 and the new test:

```
AssertionError: expected undefined to match object { code: 'format', …(2) }
      Tests  1 failed | 20 skipped (21)
```

GREEN, `npx vitest run tests/browser-cytobands.test.ts`:

```
 Test Files  1 passed (1)
      Tests  21 passed (21)
```

### Full suite and checks

- `npm test`: 153 files, 2,474 tests, 2,471 pass, 3 time out at 5,000 ms: `browser-worker` gzip tables, `cli-input` 1,000,000 contigs, `synteny-prep` heap stop. The 15-minute load average was 138.
- `npx vitest run tests/browser-worker.test.ts tests/cli-input.test.ts tests/synteny-prep.test.ts`: 3 files, 97 tests, all pass.
- `npm run check`: `COMPLETED 826 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS`.
- `npm run build` and `node scripts/check-size.mjs`: exit 0.

### Sizes (Node 22.14.0, gzip bytes)

| Entry | 051b1b6 | After | Change |
|---|---|---|---|
| index.js | 83,116 | 83,122 | +6 |
| element.js | 84,622 | 84,629 | +7 |

The source length is unchanged (`File` for `Blob`, 2 sites). The gzip stream grows because `instanceof Blob` repeats elsewhere in the bundle and `instanceof File` does not. index.js is now 299 over the Task 2 ceiling of 82,823, element.js 299 over 84,330.
