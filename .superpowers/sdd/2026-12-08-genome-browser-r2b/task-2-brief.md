### Task 2: Cytoband reader and config

**Files:**
- Create: `src/browser/cytobands.ts`, `tests/browser-cytobands.test.ts`, `tests/fixtures/browser/cytoBand.txt` (hand-written for the test contigs chr1 40,000 and chr2 12,000; tab-separated UCSC rows, 0-based half-open, no bad row)
  - chr1: `p12` 0-8000 `gneg`, `p11.2` 8000-12000 `gpos50`, `p11.1` 12000-14000 `acen`, `q11` 14000-16000 `acen`, `q21.1` 16000-19000 `gvar`, `q21.31` 19000-24000 `gpos75`, `q21.32` 24000-30000 `gneg`, `q22` 30000-32000 `stalk`, `q23` 32000-40000 `gpos100`. Position 20,000 lies in `q21.31`, the center 1,500 of `chr1:1,001-2,000` in `p12`, and the centromere point is 14,000.
  - chr2: `p1` 0-12000 `gneg`.
  - Bad rows, the 70-character name and the `cytoBandIdeo` rows are inline strings in the test; the skipped-row case is a `File` named `cytoBand.txt` with start `x` on line 3 and an end below its start on line 5.
- Modify: `src/browser/types.ts` (`AssemblyConfig` L9), `src/browser/assembly.ts` (`text` L15-19 takes `string|File`; `loadCytobands`; `Assembly.bands`), `src/browser/browser.ts` (`createBrowser` L701-725: start the read with `Assembly.load`, await after it, push its error into `Boot.errors`; `taken.add('cytobands')` beside `names` L709; `exportSession` L660-665 drops a `File`), `src/browser/config.ts` (`checkConfig`: `assembly.cytobands` is a string or a File, through `badKey`), `src/browser/msg.ts`, `src/browser/msgs.ts`, `tests/messages.test.ts` (`BRO`), `tests/formats-fuzz.test.ts`

**Interfaces:**
- Consumes: `open`, `PLAIN_CAP`, `REFS`, `inflate`, `Assembly.canonical`.
- Produces: `STAINS`, `Cyto`, `parseCytobands`, `bandAt` in `cytobands.ts`; `loadCytobands` and `Assembly.bands` in `assembly.ts` (Shared types); `cytobandRow(file,line,col,cause)` and `cytobandRead(file,cause)` Msgs.

- [ ] **Step 1: Write the failing tests:**
  - A `cytoBand.txt` and a `cytoBandIdeo.txt` (gzip through `zlib.gzipSync`) on `chr1` load into `asm.bands.get('chr1')` with rows sorted by start; a file naming `1` loads onto `chr1` through an alias table; rows on `chrUn_x` the assembly lacks are dropped with no error.
  - Stains: `gpos` reads as `gpos100`, `foo` as `gneg`; a name of 70 characters keeps 64; a `cytoBandIdeo` contig whose only row has an empty name and `gneg` has no entry, so it draws the plain bar.
  - Rows with start `x`, and with end below start, are skipped and counted; one `error` event follows with code `format`, `trackId` `cytobands` and the message naming `cytoBand.txt`, line 3 and column 2; the other rows load.
  - A 404 cytoband URL gives one `error` with `trackId` `cytobands` and `createBrowser` still resolves; a file above `PLAIN_CAP` gives the `too-large` message; a gzip file of a few KB built by `gzipSync` from about 65 MiB of zero bytes inflates past `PLAIN_CAP` and gives the `too-large` message with `trackId` `cytobands`; a text of 1,000,005 rows on `chr1` keeps 1,000,000 bands with no error (the row stop fires before the `PLAIN_CAP` stop); a `File` input loads; `exportSession()` keeps a URL and leaves out a `File`; a track with ID `cytobands` gets another ID.
  - `checkConfig` reports `assembly.cytobands: 5 is not a URL or a File` with its example; the fuzz case `cytoBand.txt` settles each of 200 mutations under 1,000 ms in bands or a `BrowserTrackError`.
  - Fetch policy, through `createBrowser` with `config.fetchInit` `{headers:{Authorization:'Bearer x'}}` and `config.allowOrigins` `['https://ok.test']`: a same-origin and an `https://ok.test/cytoBand.txt` cytoband URL each carry the header on the stubbed fetch, an `https://other.test/cytoBand.txt` URL does not, and every fetched URL is one the config names (after the `allowOrigins` cases of `tests/formats-source.test.ts` and `tests/browser-session.test.ts`).
  - `tests/messages.test.ts` `BRO` gains `cytobandRow` and `cytobandRead` samples.
- [ ] **Step 2: Run `npx vitest run tests/browser-cytobands.test.ts tests/messages.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Split each row on `\t` keeping empty fields (do not reuse `rows()` or `sizes()`, which `tests/browser-worker.test.ts:586-600` pins); skip `#` lines; stop at `REFS` rows. Parse keeps band coordinates as the file gives them, because it gets no contig lengths; `drawRuler` (Task 3) clamps each band to the contig length. `bandAt` is a binary search on `start`. The read never rejects `createBrowser`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 82,823 and `element.js` at most 84,330.
- [ ] **Step 5: Commit** `Read UCSC cytoband files for the assembly, with one warning for skipped rows`.

