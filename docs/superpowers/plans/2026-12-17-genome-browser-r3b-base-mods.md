# Genome browser release 3b: base modifications (MM/ML) implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** alignment tracks gain `colorBy: 'modifications'`. The worker parses `MM` and `ML`, each listed call draws as a mark on its read, and a 14 px strip under the coverage shows the share of called bases at or above one cutoff.

**Architecture:** approach A of the spec. `src/browser/data/mods.ts` parses in the worker inside `readData` and ships 4 typed arrays per fetch. `src/browser/draw/mods.ts` applies the cutoff and the code on the main thread at draw time, so `modThreshold` and `modCode` never fetch. One feat branch, 15 serial tasks in one worktree, a controller rebase onto master (prep PR, then 3a), then Task 16.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node), Playwright (Chromium, WebKit), samtools 1.25 for the fixture. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-17-genome-browser-r3b-base-mods-design.md` (approved 2026-12-17). The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` binds too. Both sit on branch `docs/genome-browser-r3-design` (`cceb027`), not in `9f33f33`, so the worktree lacks them: each task below quotes the spec text it needs. Source at master `9f33f33`.

## Global Constraints

- Worktree `/Users/nuin/Projects/alignment-kit-r3b` on branch `feat/genome-browser-r3b`, from master `9f33f33`. It sits under `/Users/nuin/Projects/` because `scripts/similarity-audit.mjs` reads `../audit-corpora`. The controller creates it and runs `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm ci` there before Task 1. 3a and 3c build at the same time in their own worktrees; no agent edits another worktree.
- Node 22.14.0 for every `node`, `npx`, `npm` and fixture command: prefix `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`, as every command below shows. The default Node prints other gzip sizes.
- The controller's prompt to each implementer and reviewer carries this Global Constraints section, the Review Focus line its task tests, and the line: No mannered prose. Answer first, short sentences, numbers and names, end on the result.
- `AK_PORT=4193` for Playwright, the dev server and the benchmarks.
- Benchmark runs never overlap across lanes. The controller starts the benchmark of Task 16 Step 6 only while 3a and 3c run no `npm run benchmark:genome-browser`, since the 16 ms gates measure the whole machine.
- Implementers never rebase, merge or push. The controller rebases onto master right before Task 16.
- Tasks 1 to 15 do not edit `packages/genome-browser/size-budget.json`, `docs/performance.md` or `CHANGELOG.md`, and write no byte figure into a doc. Task 16 writes all of them.
- Size report in each task whose code an entry or the worker imports (Tasks 4, 5, 6 and 8 to 13): `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs`. Copy the gzip bytes of `index.js`, `element.js` and `browser-worker.js` from its table into the task report. The rows of `9f33f33` leave 201 bytes for `index.js` and 571 for `browser-worker.js`, so the script exits 1 with `is over the gzip budget` from about Task 4. That exit is expected: list the rows it names and go on.
- Stop rule: a build that puts any of the 5 entries above 95,232 bytes, `browser-worker.js` above 41,984, `style.css` above 14,336 or `genome-browser.global.js` above 204,800 stops the task. Report the rows. The spec expects `element.js` at 81,100 to 81,700 after 3b alone, on the `9f33f33` base of Tasks 1 to 15. After the rebase onto prep and 3a, Task 16 expects about 83,883.
- Zero runtime dependencies. No new fetch target: 3b reads only the BAM and index the track already reads. Nothing leaves the browser.
- The cutoff picks colors only. No text, label, column or color says that a call passed or failed. The cutoff never hides, counts out, filters or sorts a read or a call. No pathogenicity or reportable logic.
- Clean room: do not open igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source. Behavior comes from SAMtags 1.7 (`a71164e`, 9 Sep 2024) and SAMv1 (12 Aug 2025); the spec section "Reading MM and ML" quotes every rule needed.
- No value import of `src/browser/data/mods.ts` outside `src/browser/host.ts` and tests. `src/browser/draw/mods.ts` takes type imports only from `data/`.
- 3b edits neither `src/tokens.json` nor `src/browser/jbrowse.ts`.
- Every new error message is a `Msg` in `src/browser/msg.ts`, listed in `MSG` of `src/browser/msgs.ts`, with a `BRO` sample in `tests/messages.test.ts`. Its `fix` holds the instruction on line 1, ending in `:`, and a command or config line after it.
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix; state goes in attributes. Functions take 6 parameters at most (Aislop `complexity/too-many-params`).
- Every task runs `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check` (exit 0) beside its tests, and `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test` before its commit.
- Docs, messages and commits: short sentences, numbers and names, no em or en dashes, none of the words significant, robust, comprehensive, leverage, scoped, precisely, buildable, seamless, simply, just, easy, powerful. `BAN` of `tests/docs-genome-browser.test.ts:159` checks the reference, the CLI doc and the UI spec whole. Commit messages name no AI tool or model.
- New docs assertions go in one new `describe('genome browser release 3b docs')` at the end of `tests/docs-genome-browser.test.ts`, so 3a and 3c rebase without overlap.
- Line numbers are at `9f33f33`. After a task edits a file, later tasks find code by function name.
- Coverage floors stay 90 / 85 / 90 / 95 (statements, branches, functions, lines).

## Review Focus

1. The frame between picking Base modifications and the arrival of the calls: the data in hand holds no `mods`, and the legend must not say "No read in view has MM and ML tags." Task 10 tests it with a held fetch.
2. Reads with odd SEQ or tags: a SEQ `=` letter, an IUPAC letter, a read with both `MM` and `Mm`. An `N` entry matches any base, a `C` entry never matches `=`, and `MM` wins over `Mm`. Task 3 tests all three.
3. The call cap where reads share one start, as amplicon data does, and at 2 or more regions: whole reads only, `cut` at the shared start, the cap divided by `share`, and calls outside the window never counted. Tasks 3 and 4 test it.
4. A read with calls on both strands at one column (`N+m?` beside `N-m?`, or a duplex read): it adds 2 bases to `n` and to its detail row, and its one mark takes the best call of the 2. Tasks 7 and 9 test it.
5. Entry into the mode from a hash link or `setState` fetches once; `modThreshold` and `modCode` changes fetch 0 times; the Cutoff field turns "0.55" into 0.6 and reverts "abc" and "0.95". Tasks 10 and 12 test it.

## Plan rulings (2026-12-17)

Each line: the ruling; why; the cost if wrong.

- P1. `readCalls(b,i,f)` emits each call through `f(pos,e,code,p,k)` in MM order, only after the whole read validates, and returns the entry list, a cause, or undefined. Why: the spec signature cannot return calls and a cause at once without an array per read. Cost: a signature change in 2 callers.
- P2. `parseMods(b,keep,cap,start,end)` takes the window. Why: calls outside `[j.start,j.end)` are neither stored nor counted (spec, Data flow, step 3), and the spec signature has no window. Cost: none.
- P3. The cap comes from `Ctx.mods`, set by `protected modCalls()` on `TrackHost` and divided by `j.share` beside the budget split (`host.ts:256`). Why: tests lower it as they lower `quota()`; no fixture holds 4,000,000 calls. Cost: one protected method.
- P4. Calls of a read sort by (pos, strand bit, skip bit, class). Why: the spec's sort sentence and its "listed before skipped" sentence conflict when a skipped call has a lower class (m07 at 20,066: listed `h` 240, skipped `m`). Cost: order inside one base only; the best call scans the whole run.
- P5. `ReadMods.calls[2]` holds the code text (`'m'`, `'76792'`), not the entry. Why: a multi-code entry such as `C+mh?` cannot name the code of a call, and the detail table has a Code column. Cost: one field meaning.
- P6. A `.` entry with several codes gives each unlisted matched base one skipped call per code. Why: SAMtags gives the implied low probability per code. Cost: more calls toward the cap; no fixture read has one.
- P7. An `ML` of any type other than `B:C`, a non-B type included, makes the read bad with `ML is not a B:C array`. Why: no other type holds bytes 0 to 255. Cost: none.
- P8. A SEQ `=` letter matches only an `N` entry. A SEQ `*` read counts in `tagged`, gives no calls, is not bad, and `readCalls` returns `[]` for it. Why: `=` names no base; the spec excludes SEQ `*` from `bad` only. Cost: a read written with `=` shows no `C` calls.
- P9. Bad checks run per read in this order, first cause kept: `MN`, the `MM` form, the `ML` type, a position past SEQ, the count. The form cause names the 1-based character where the failing entry starts. Why: one cause per read, cheapest first. Cost: a read with 2 faults shows the first.
- P10. The track height does not change. In the mode the band and the reads start 18 px lower and the read area holds 18 px less, as the junction band does (`draw/alignment.ts:85`). Why: a height change would move every track below. Cost: fewer read rows show in the mode.
- P11. The pointer readout widens the `c` test of `browser.ts:272` from 44 to 58 px when the data holds `mods`, and appends `; ` and `modsText`. Why: one code path for the text; the `m` hit serves clicks. Cost: none.
- P12. A click on the strip always opens the coverage detail, also at a shared column. Why: the `m` hit sits above the shared-run hits; grouping stays on the coverage. Cost: one more click to group from the strip.
- P13. The legend note shows only when a cell's last data holds `mods` and has no `zoom`, sums `tagged`, `bad` and `noML` over those cells, joins the no-sequence note with ". ", and says "1 read has" and "1 read lists ... draws" for 1. The zoom state carries no `mods` at all. Why: in the refetch frame and in a view too wide for reads no cell holds calls, so "No read in view has MM and ML tags." would be false. Cost: the note shows one frame later.
- P14. Under Coverage only in the mode, the legend lists the mod keys, `mod-low`, `shared`, then the junction keys. Why: the strip draws there too (spec, Drawing, Layout). Cost: none.
- P15. `setTruncated` gains a 5th parameter `m?:Msg`. The note shows `line(m)`, puts `m.fix` in its `title`, and keeps Zoom in; a records truncation wins. Why: spec, Messages. Cost: the fix is not visible on touch.
- P16. `modsBad` fires once per track id for the life of the browser (a `Set` of ids, after `nsaid`). Why: a pan or zoom would repeat it per fetch. Cost: a second bad file on one track stays silent.
- P17. The Cutoff field rounds with `Math.round(n*10)/10` and reverts when the result is outside 0.1 to 0.9. 0.5 and All codes store undefined. Why: spec, UI. Cost: "0.95" reverts instead of giving 0.9.
- P18. `te`, `OPS`, `TY`, `enc`, `R` and `mkb` move from `tests/browser-tags.test.ts:20-45` to `tests/bam-helpers.ts` (`dir` and `raw` stay), and `enc` gains `B:f`. Why: `mkb` already builds a `ReadBatch` with `B:C` arrays, which `parseMods` reads; the BAM byte builder of `formats-bam.test.ts` serves `BamFile`, which the fixture covers. Cost: none at runtime.
- P19. `staticClosure` of `scripts/package-tools.mjs:21` gets exported for the closure gate. Why: the gate must follow the chunk graph `check:size` follows. Cost: one export.
- P20. The `mpileup` command adds `--output-QNAME`. Why: the comparison needs the read of each call; 3 reads share column 20,026. Cost: one more column in the expected file.
- P21. The Playwright spec adds the fixture by its root path `/tests/fixtures/browser/mods/mods.bam` and skips under `AK_STATIC_PREVIEW`. Why: the dev server answers 206 with `Content-Range` there (checked on `reads.bam`), so no copy goes into `demo/public`. Cost: the spec does not run on a static preview.
- P22. The 0.7.0 test of `browser-session.test.ts:475-477` leaves the 3b values out of its live list and asserts that 0.7.0 drops them. Why: 0.7.0 knows neither `'modifications'` nor `modCode`, so a 3b link opens there in quiet colors. Cost: none.
- P23. The 2 options get a new table "### Options of release 3b", tested like `OPT2A`. Why: the 2a table heading names its release. Cost: one heading.
- P24. Code names: `5mC`, `5hmC`, `6mA` and `Other codes` in the menu, the readout prefix and the details; the footer labels are the spec's (`other modification`). Why: the spec fixes the footer labels and the radio names only. Cost: copy only.
- P25. One read's mark at one position takes the best call over both strand bits there. Why: the 2 bases share the pixel. Cost: a minus call under a plus call is not seen on the read; `n` and the detail count both.
- P26. Under 1 px per base the majority cell is computed per read and pixel. Why: the read loop draws one read at a time. Cost: a pixel shared by 2 reads of a row shows the later read.
- P27. The cut line runs from y 44 to the track bottom. Why: reads from `cut` on draw plain, so one line marks both. Cost: none.
- P28. `ReadMods.calls` holds the listed calls only, in MM order, at most 200, with `pos` 0-based; the detail prints `pos+1`. Why: skipped bases would list every C of the read. Cost: none.

## Order and models

All tasks run serially in the one worktree. Each task: a Sonnet implementer, then a Sonnet reviewer. The whole branch then gets an Opus review.

| Order | Task | Touches |
|---|---|---|
| 1 | `tagArray` and the shared batch helper | `src/formats/tags.ts`, tests |
| 2 | The mods fixture | `scripts/`, `tests/fixtures/browser/mods/` |
| 3 | The MM/ML parser | `data/mods.ts`, `data/types.ts`, `limits.ts` |
| 4 | Worker wiring, the read record and the closure gate | `host.ts`, `data/mods.ts`, `scripts/package-tools.mjs` |
| 5 | Options: config, session and view checks | `types.ts`, `config.ts`, `session.ts`, `track-view.ts`, `menu.ts:64` |
| 6 | Tokens and `Colors.mod` | `style.css`, `colors.ts`, UI spec |
| 7 | Column counts and texts | `draw/mods.ts` |
| 8 | The fraction strip and the reads layout | `draw/mods.ts`, `draw/alignment.ts` |
| 9 | Read marks and legend keys | `draw/`, `painter.ts`, `footer.ts`, `track-view.ts` |
| 10 | Browser wiring | `browser.ts` |
| 11 | Messages `modsCut` and `modsBad` | `msg.ts`, `msgs.ts`, `track-view.ts`, `browser.ts` |
| 12 | Track menu rows | `menu.ts` |
| 13 | Detail sections and the cutoff test | `detail.ts`, `browser.ts` |
| 14 | Playwright spec | `tests/genome-browser-mods.spec.ts` |
| 15 | Similarity screen | `docs/source-similarity-*` |
| ctl | Rebase onto master (prep, 3a) | controller |
| 16 | Size rows, performance, CHANGELOG and gates | budget, docs |
| end | Whole-branch review | Opus |

---

### Task 1: `tagArray` and the shared batch helper

**Files:**
- Modify: `src/formats/tags.ts` (add `tagArray` after `tagText`, `:25`)
- Create: `tests/bam-helpers.ts`, `tests/formats-tags.test.ts`
- Modify: `tests/browser-tags.test.ts:20-45` (move `te`, `OPS`, `TY`, `enc`, `R` and `mkb` out and import `enc`, `mkb` and `R`; `dir` and `raw` stay on line 20)

**Interfaces:**
- Consumes: `tagEnd(t,p,e)` and `W` of `src/formats/tags.ts:12-18`.
- Produces:
  - `export function tagArray(t:Uint8Array,from:number,to:number,tag:string):{type:string;n:number;at:number}|undefined`, with the spec's JSDoc: `The B array tag \`tag\` among the BAM tag bytes t[from..to) (SAMv1 4.2.4): its subtype letter, element count and the offset in t of element 0. Undefined when the tag is absent, malformed or not a B array.` Undefined also when `at+n*width` passes `to`. It copies nothing (a typed copy measured 126 more entry bytes); callers read elements little-endian with the widths of `W`. Release 3g reuses it for CRAM.
  - `tests/bam-helpers.ts`: `export function enc(spec:string):number[]`, `export interface R`, `export const mkb:(rs:R[])=>ReadBatch`, as they are today, plus `B:f` in `enc` (width 4, `setFloat32`). Export only what tests import (Knip).

- [ ] **Step 1: Write the failing tests** in `tests/formats-tags.test.ts`:

```ts
describe('tagArray',()=>{
  const t=(...s:string[])=>Uint8Array.from(s.flatMap(enc));
  it('reads each B subtype: letter, count and the offset of element 0',()=>{
    for(const [sub,w] of [['c',1],['C',1],['s',2],['S',2],['i',4],['I',4],['f',4]] as const){
      const b=t('XA:Z:ab',`ML:B:${sub},1,2,3`);expect(tagArray(b,0,b.length,'ML'),sub).toEqual({type:sub,n:3,at:14});expect(b.length).toBe(14+3*w);}
  });
  it('gives undefined for an absent tag, a Z tag, a cut array and a tag past to',()=>{
    const b=t('MM:Z:C+m?,0;','ML:B:C,200,10');expect(tagArray(b,0,b.length,'ML')).toEqual({type:'C',n:2,at:19});
    expect(tagArray(b,0,b.length,'Ml')).toBeUndefined();expect(tagArray(b,0,b.length,'MM')).toBeUndefined();
    expect(tagArray(b,0,b.length-1,'ML')).toBeUndefined();expect(tagArray(b,0,12,'ML')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-tags.test.ts`
Expected: FAIL, `tagArray` is not exported.

- [ ] **Step 3: Implement** `tagArray` with `tagEnd`, and move the helper. `browser-tags.test.ts` imports `enc`, `mkb` and `R`, keeps its own tests unchanged, and no longer declares `te` or `OPS`, which nothing else in it uses.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-tags.test.ts tests/browser-tags.test.ts`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`.
Expected: PASS; check exit 0. No size step: nothing imports `tagArray` yet.

- [ ] **Step 5: Commit**

```bash
git add src/formats/tags.ts tests/bam-helpers.ts tests/formats-tags.test.ts tests/browser-tags.test.ts
git commit -m "Add tagArray, the B array reader of BAM tags, and share the batch helper of the tag tests"
```

### Task 2: The mods fixture

**Files:**
- Modify: `scripts/browser-fixtures.mjs` (a `--mods <ref.fa>` mode beside `--reads`, `:71-135`, ending in `process.exit(0)` as that block does; `rv` at `:6` also skips the `--mods` value, so `out` never takes the reference path; the usage lines at `:2` and `:7` list `--mods`), `scripts/browser-fixtures.sh` (a `mods` mode beside `reads`, `:11-23`; the usage lines at `:2` and `:5` list `mods`; `need="node samtools"`)
- Create: `tests/fixtures/browser/mods/mods.bam`, `mods.bam.bai`, `mods-other.bam`, `mods-other.bam.bai`, `expected/mpileup.txt`, `expected/sam.sha256`, `expected/columns.json`
- Test: `tests/browser-fixtures.test.ts`

**Interfaces:**
- Produces: the files above, read by Tasks 3, 4, 7, 10 to 14.
- `R(a,b)` is chr1 of `tests/fixtures/browser/ref.fa`, 1-based inclusive. chr1:20,001-20,120 reads `CCGTCTTCCG TCAGAGGCAG GGCGACGCCG CCAGAGTATT CTTCTTGTGG AACAATTTTC GTAGACAGAC GAGGGAACCC AGATCGAACC TGACCGTTCA ACGCTACGTT CCGCCTGTTT`.
- SAM text: `@HD\tVN:1.6\tSO:unsorted`, one `@SQ\tSN:<name>\tLN:<length>` per row of `ref.fa.fai`, then per read: QNAME, FLAG, `chr1`, POS, `60`, CIGAR, `*`, `0`, `0`, SEQ, QUAL (`I` per base, `*` when SEQ is `*`), then the tags; tab-separated, `\n` after every line.

`mods.sam`, in this order:

| QNAME | FLAG | POS | CIGAR | SEQ | Tags |
|---|---|---|---|---|---|
| m01 | 0 | 20011 | `40M` | `R(20011,20050)` | `MM:Z:C+m?,2,0,2;` `ML:B:C,230,40,128` |
| m02 | 16 | 20016 | `40M` | `R(20016,20055)` | `MM:Z:C+m?,5,0,0;` `ML:B:C,250,20,180` |
| m03 | 0 | 20021 | `3S10M2I10M3D15M` | `AAA`+`R(20021,20030)`+`CC`+`R(20031,20040)`+`R(20044,20058)` | `MM:Z:C+m.,1,2,0,3;` `ML:B:C,200,90,140,60` |
| m04 | 16 | 20031 | `20M50N20M1S` | `R(20031,20050)`+`R(20101,20120)`+`C` | `MM:Z:G-m?,0,6,1,1;` `ML:B:C,210,100,150,30` |
| m05 | 0 | 20021 | `5H30M` | `R(20021,20050)` | `MN:i:30` `MM:Z:C+mh?,1,3;` `ML:B:C,60,170,220,30` |
| m06 | 0 | 20061 | `30M` | `R(20061,20090)` | `MM:Z:C+h?,1;C+m?,0,3;` `ML:B:C,190,30,140` |
| m07 | 0 | 20061 | `40M` | `R(20061,20100)` | `MM:Z:C+m,1,2;C+76792?,0;A+a?,0,6;` `ML:B:C,150,100,240,210,70` |
| m08 | 0 | 20081 | `30M` | `R(20081,20110)` | `MM:Z:N+n?,4;C+C?,2;` `ML:B:C,11,22` |
| m09 | 0 | 20091 | `20M` | `R(20091,20110)` | `Mm:Z:C+m?,1;` `Ml:B:C,245` |
| m10 | 0 | 20091 | `20M` | `R(20091,20110)` | `MM:Z:C+m?;C+h?,0;` `ML:B:C,120` |
| m11 | 0 | 20101 | `10M` | `*` | `MM:Z:C+m?,0;` `ML:B:C,200` |

`mods-other.sam`: 6 reads `x1` to `x5` and `y1`, each FLAG 0, POS 20011, `20M`, SEQ `R(20011,20030)`, with tags: x1 `MN:i:21` `MM:Z:C+m?,0;` `ML:B:C,200`; x2 `MM:Z:C+m?,9;` `ML:B:C,200`; x3 `MM:Z:C+m?,x;` `ML:B:C,200`; x4 `MM:Z:C+m?,0;` `ML:B:S,200`; x5 `MM:Z:C+m?,0,0;` `ML:B:C,200`; y1 `MM:Z:C+m?,0;` alone.

Check values from a draft generator with this text: SEQ of m01 `TCAGAGGCAGGGCGACGCCGCCAGAGTATTCTTCTTGTGG`, of m03 `AAAGGCGACGCCGCCCCAGAGTATTCTTGTGGAACAATTT`, of m04 `CCAGAGTATTCTTCTTGTGGACGCTACGTTCCGCCTGTTTC`. SHA-256: `mods.sam` `1527a213f3fb65e02ab2b940fc4cc38d607514562949798d271168f20792fd37`, `mods-other.sam` `41bfd8d9d993c9649731b534dd05122f4b79c589ca6550679f74abddd4e39399`.

The shell mode, run from `$out`: the generator, then `mkdir -p expected` (the generator writes no `expected/`), then for `mods` and `mods-other`: `samtools view --no-PG -b -o <name>.unsorted.bam`, `samtools sort --no-PG -o <name>.bam`, remove the unsorted file, `samtools index <name>.bam`; then `shasum -a 256 mods.sam mods-other.sam > expected/sam.sha256`; then `samtools mpileup -M --no-output-ins-mods -B -Q 0 -A --output-QNAME -f "$root/tests/fixtures/browser/ref.fa" mods.bam > expected/mpileup.txt`; then remove the 2 SAM files.

`expected/columns.json`, written by hand (1-based positions; `at` is `[m,h,a,other]`):

```json
{"source":"derived by hand from mods.sam: n called bases and at per class at the cutoff","columns":[
{"pos":20023,"n":2,"at":{"0.5":[1,0,0,0],"0.8":[1,0,0,0]},"why":"m01 C+m? 230; m03 C+m. skips this C"},
{"pos":20026,"n":3,"at":{"0.5":[1,1,0,0],"0.8":[0,0,0,0]},"why":"m01 40; m03 200; m05 C+mh? best h 170"},
{"pos":20031,"n":3,"at":{"0.5":[1,0,0,0],"0.8":[0,0,0,0]},"why":"m01 128, the cutByte of 0.5; m03 skip; m04 G-m? on a reverse read, plus strand, 30"},
{"pos":20066,"n":2,"at":{"0.5":[0,1,0,0],"0.8":[0,1,0,0]},"why":"m06 m 30; m07 76792 240 beside its skipped m"},
{"pos":20066,"code":"m","n":2,"at":{"0.5":[0,0,0,0]},"why":"m06 30 and the m07 skip, both under"},
{"pos":20066,"code":"h","n":1,"at":{"0.5":[0,1,0,0]},"why":"m06 has no h call"}]}
```

- [ ] **Step 1: Write the failing tests** after the reads tests. `it('regenerates the mods inputs',...)` follows the reads test: `const t=mkdtempSync(join(tmpdir(),'bf-mods-')),d=join(fx,'mods')`, the body in `try{...}finally{rmSync(t,{recursive:true,force:true})}`, 60,000 ms:

```ts
execFileSync('node',['scripts/browser-fixtures.mjs',t,'--mods',join(fx,'ref.fa')],{stdio:'pipe'});
expect(readdirSync(t).sort()).toEqual(['mods-other.sam','mods.sam']);
const sums=readFileSync(join(d,'expected/sam.sha256'),'utf8').trim().split('\n').map(l=>l.split(/\s+/));
expect(sums.map(x=>x[1])).toEqual(['mods.sam','mods-other.sam']);
for(const [h,f] of sums)expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex'),f).toBe(h);
expect(readdirSync(d).sort()).toEqual(['expected','mods-other.bam','mods-other.bam.bai','mods.bam','mods.bam.bai']);
expect(readdirSync(join(d,'expected')).sort()).toEqual(['columns.json','mpileup.txt','sam.sha256']);
const mp=readFileSync(join(d,'expected/mpileup.txt'),'utf8').trim().split('\n');expect(mp).toHaveLength(110);
expect(mp.flatMap(l=>[...l.split('\t')[4].matchAll(/\[[^\]]*\]/g)].flatMap(m=>[...m[0].matchAll(/([+-])(\(\d+\)|[A-Za-z])(\d+)/g)]))).toHaveLength(27);
expect(JSON.parse(readFileSync(join(d,'expected/columns.json'),'utf8')).columns).toHaveLength(6);
expect(walk(d).reduce((a,x)=>a+statSync(x).size,0)).toBeLessThan(64*1024);
```

`it('takes the --mods value out of the positional search',...)` follows `:61-70`: it runs the generator with `['--mods',ref,join(t,'a')]` and with `[join(t,'b'),'--mods',ref]`, expects `readdirSync` of each folder to equal `['mods-other.sam','mods.sam']`, expects `ref.fa` unchanged, and expects `['--mods',ref]` alone to throw.

- [ ] **Step 2: Run it to verify it fails**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-fixtures.test.ts -t "mods inputs"`
Expected: FAIL; the generator has no `--mods` mode.

- [ ] **Step 3: Implement** the generator mode and the shell mode. Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH bash scripts/browser-fixtures.sh mods tests/fixtures/browser/mods`. Write `expected/columns.json` as above.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-fixtures.test.ts`; `grep -c '' tests/fixtures/browser/mods/expected/mpileup.txt`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`.
Expected: PASS; 110; check exit 0. The m03 insertion calls (90, 140) and the m04 clip call (210) do not appear in `mpileup.txt`.

- [ ] **Step 5: Commit**

```bash
git add scripts/browser-fixtures.mjs scripts/browser-fixtures.sh tests/fixtures/browser/mods tests/browser-fixtures.test.ts
git commit -m "Add the base modification fixture: 11 tagged reads, 6 reads for the bad causes, mpileup and hand-counted columns"
```

### Task 3: The MM/ML parser

**Files:**
- Create: `src/browser/data/mods.ts`
- Modify: `src/browser/data/types.ts` (`ModCalls`, `ModCode`, `AlignmentData.mods` at `:26`), `src/formats/limits.ts:2` (`MOD_CALLS`), `docs/reference/genome-browser.md` (Limits, `:185`)
- Test: `tests/browser-mods-parse.test.ts` (new), `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `tagArray` (Task 1), `tagText` (`src/formats/tags.ts`), `ReadBatch` (`src/formats/bam.ts`), `mkb` and `enc` (Task 1), the fixture (Task 2).
- Produces:

```ts
// data/types.ts; AlignmentData gains: mods?:ModCalls (present only when the job's colorBy is 'modifications')
/** Base-modification calls of the reads `keep`, by batch index: read i owns [off[i], off[i+1]).
 * pos: 0-based reference position, sorted per read by pos, then strand bit, then skip bit, then class.
 * p: the ML byte; 0 for a base that a '.' entry skips.
 * k: bits 0-1 the class (0 m, 1 h, 2 a, 3 other); bit 2 the modified base is on the minus strand; bit 3 a base that a '.' entry skips. */
export interface ModCalls{off:Uint32Array;pos:Int32Array;p:Uint8Array;k:Uint8Array;
  /** Reads with MM or Mm. */ tagged:number;
  /** Reads whose MM and ML cannot be read; `why` is the first cause. */ bad:number;why?:string;
  /** Reads whose MM lists calls with no ML: no probability, so no calls stored. */ noML:number;
  /** Set when the call cap stopped the parse: the start of the first read left out. */ cut?:number}
export type ModCode='m'|'h'|'a'|'other';
// limits.ts, beside QUERY_RECORDS
export const MOD_CALLS=4_000_000;
// data/mods.ts
/** pos: 0-based reference position, -1 for an inserted or soft-clipped base. e: the MM entry index. code: the code as written.
 * p: the ML byte; 0 for a base that a '.' entry skips; -1 when the read has no ML. k: the bits of ModCalls.k. */
export type Emit=(pos:number,e:number,code:string,p:number,k:number)=>void;
export function readCalls(b:ReadBatch,i:number,f:Emit):[entry:string,listed:number][]|string|undefined;
export function parseMods(b:ReadBatch,keep:Uint32Array,cap:number,start:number,end:number):ModCalls;
```

Rules, from SAMtags 1.7 (`a71164e`) and SAMv1 (12 Aug 2025) as the spec quotes them, plus the rulings named:
- Tags: `MM:Z` and `ML:B:C`. When `MM` is absent, read the draft names `Mm` and `Ml` (SAMtags Appendix A). `MM` wins when both are present.
- Entry form: `([ACGTUN])([-+])([a-zA-Z]+|[0-9]+)([.?]?)((,[0-9]+)*);`. Letters of both cases pass. Text that does not match from an entry start is bad; the cause names the 1-based character where that entry starts.
- Each number of the list skips that many matching bases, and the next matching base is listed. A multi-code entry (`C+mh?,1,3`) gives each listed base one call per code; `ML` holds them interleaved in MM order (`60,170,220,30` is base 1 m and h, base 2 m and h).
- Flags: `?` lists calls only. `.` or no flag lists calls, and every other matching base then gets a call with `p` 0 and `k` bit 3, one per code of the entry (P6). An empty list (`C+m?;`) is valid and adds no calls.
- Matching: the entry base equals the SEQ base. `N` matches any base, `U` matches `T`, and a SEQ `=` matches only `N` (P8). Positions count the original read: for flag 0x10 walk SEQ from its end and compare the complement (`A`/`T`, `C`/`G`).
- Classes: `m` and `27551` 0, `h` and `76792` 1, `a` and `28871` 2, any other code 3. `k` bit 2 = (flag 0x10) XOR (entry `-`): the reference strand of the modified base.
- Positions: a SEQ index maps to its reference position through the CIGAR (`M`, `=`, `X` map; `I` and `S` give -1). Hard clips are trusted when `MN` is absent.
- Bad reads, checked in this order with the first cause kept (P9): `MN:i` present and not the SEQ length; the form; `ML` present and not `B:C`, any other type included (P7); a position past the end of SEQ; the `ML` count not the listed call count. A bad read emits nothing.
- `MM` that lists calls with no `ML` is not bad: `readCalls` emits its listed calls with `p` -1 and no skipped calls.
- `readCalls` returns undefined without `MM` and `Mm`, `[]` for SEQ `*` (not bad, P8), a cause string for a bad read, else each entry's head as written (base, sign, codes and flag, such as `C+m.`) with its listed call count. It validates the whole read first, then calls `f` in MM order.
- Cause texts: `MN is ${mn} and SEQ holds ${n} bases`; `MM entry ${e+1} lists a position past the end of SEQ`; `MM does not follow the SAMtags form at character ${p+1}`; `ML is not a B:C array`; `the counts differ: ML ${a}, MM ${b}`.
- `parseMods` walks `keep` in order. `tagged` counts reads where `readCalls` is not undefined. A read emitting `p` -1 counts in `noML` and stores nothing. A bad read counts in `bad`, the first cause goes to `why`. It stores calls with `start<=pos<end` only. A read whose stored calls would take the total past `cap` is left out with every later read, and `cut` takes its `b.start`. `off` has `b.n+1` entries; read `i` owns `[off[i],off[i+1])`, empty for reads not stored. All 4 arrays are exact-size, so `transferList` moves them.

- [ ] **Step 1: Write the failing tests** in `tests/browser-mods-parse.test.ts`. Read the fixture with `new BamFile(raw('mods/mods.bam'),raw('mods/mods.bam.bai')).read('chr1',20000,20200)`. Parse `expected/mpileup.txt` with:

```ts
/** [read, 1-based pos, sign as written, code, ML byte] of each call mpileup -M prints. */
function calls(line:string){const [,pos,,,bases,,qn]=line.split('\t'),names=qn.split(','),out:[string,number,string,string,number][]=[];let r=-1;
  for(let i=0;i<bases.length;){const ch=bases[i];
    if(ch==='^'){i+=2;continue;}if(ch==='$'){i++;continue;}
    if(ch==='+'||ch==='-'){const m=/^[+-](\d+)/.exec(bases.slice(i))!;i+=m[0].length+ +m[1];continue;}
    if(ch==='['){const z=bases.indexOf(']',i);for(const m of bases.slice(i+1,z).matchAll(/([+-])(\(\d+\)|[A-Za-z])(\d+)/g))out.push([names[r],+pos,m[1],m[2].replace(/[()]/g,''),+m[3]]);i=z+1;continue;}
    r++;i++;}
  return out;}
```

Tests, with their assertions:

```ts
it('gives every listed call of mods.bam as samtools mpileup -M prints it: read, position, sign as written, code and byte')
//  collect [name,pos+1,((k>>2)&1)^(flag&16?1:0)?'-':'+',code,p] for pos>=0, !(k&8), p>=0 over every read; sorted, it equals the 27 sorted mpileup calls
it('lists the 3 calls on inserted and clipped bases at pos -1')       // m03: [-1,'m',90], [-1,'m',140]; m04: [-1,'m',210]
it('emits the skipped bases of a . entry with p 0 and bit 3')          // m03 skips at 1-based 20023, 20028, 20029, 20031, 20032, 20044; m07 has 9
it('returns the entries with their listed counts, [] for SEQ *, undefined without MM or Mm')
//  m07 → [['C+m',2],['C+76792?',1],['A+a?',2]]; m10 → [['C+m?',0],['C+h?',1]]; m05 → [['C+mh?',4]]; m11 → []; mkb read without tags → undefined
it('maps m and 27551, h and 76792, a and 28871 to classes 0, 1, 2, and other codes to 3')   // m07 76792 → k&3 1; m08 'n' and 'C' → 3; mkb C+27551?,0 and A+28871?,0 → 0 and 2
it('sets the strand bit to reversed XOR minus')                        // every m02 call has k&4; no m04 call has k&4; m01 none
it('matches N to any base, U to T, and a C entry never to a SEQ = (Review Focus 2)')
//  mkb SEQ 'A=CT': N+n?,0,0,0,0 gives 4 calls; C+m?,0 gives 1 call at the C; U+u?,0 gives the T; C+m?,1 is past the end (cause text)
it('reads Mm and Ml when MM is absent, and MM with ML when both are present (Review Focus 2)')
//  m09: 1 call 245 at 1-based 20095; mkb with MM:Z:C+m?,0; ML:B:C,10; Mm:Z:C+m?,1; Ml:B:C,20 → p 10 at the first C
it('gives each unlisted base one skipped call per code of a multi-code . entry (P6)')   // mkb SEQ 'CC' C+mh.,0; ML 200,100 → [m 200, h 100, m skip, h skip]
it('gives each cause of mods-other.bam and emits nothing for a bad read')
//  x1 'MN is 21 and SEQ holds 20 bases'; x2 'MM entry 1 lists a position past the end of SEQ'; x3 'MM does not follow the SAMtags form at character 1';
//  x4 'ML is not a B:C array'; x5 'the counts differ: ML 1, MM 2'; f called 0 times for each
it('treats an ML of a non-B type as bad (P7)')                         // mkb ML:Z:x → 'ML is not a B:C array'
it('emits the listed call of a read without ML with p -1')              // y1 → one call, p -1, pos 20011
it('parseMods stores the 42 calls of mods.bam in [20000,20200), sorted by pos, strand bit, skip bit, class (P4)')
//  tagged 11, bad 0, noML 0, cut undefined, off.length b.n+1, pos.length 42; m07 at pos 20065: k values [1,8]
it('parseMods counts mods-other.bam: tagged 6, bad 5, noML 1, why of x1')
it('parseMods stops at the cap with whole reads')
//  cap 20 → cut 20030 (m04), pos.length 18; cap 41 → cut 20090 (m10), 41; cap 42 → no cut, 42
it('parseMods neither stores nor counts calls outside the window')
//  cap 22 over [20060,20200) → no cut, 22 calls; over [20000,20200) → cut 20060, 21 calls
it('parseMods cuts at the shared start of reads that start together (Review Focus 3)')
//  mkb: 3 reads at start 100, each SEQ 'CC' 2M C+m?,0,0 ML 200,200; cap 3 → cut 100, 2 calls, reads 1 and 2 own empty ranges
it('parseMods returns exact-size arrays')    // for each of off, pos, p, k: buffer.byteLength equals byteLength
```

Docs test, in the new `describe('genome browser release 3b docs')` at the end of `tests/docs-genome-browser.test.ts` (this task creates it; `read` and `BAN` exist at module level): `expect(read('docs/reference/genome-browser.md')).toContain('4,000,000 base modification calls per alignment fetch')`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-parse.test.ts`
Expected: FAIL, `src/browser/data/mods.ts` does not exist.

- [ ] **Step 3: Implement** `data/mods.ts`, the types and `MOD_CALLS` per the rules. Sort each stored read's calls by (pos, strand bit, skip bit, class) (P4). In the Limits paragraph add: `4,000,000 base modification calls per alignment fetch under colorBy: 'modifications', divided among the regions in view; reads from the first one left out draw without calls`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-parse.test.ts tests/docs-genome-browser.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0; sizes unchanged, since no entry imports `data/mods.ts` yet.

- [ ] **Step 5: Commit**

```bash
git add src/browser/data/mods.ts src/browser/data/types.ts src/formats/limits.ts docs/reference/genome-browser.md tests/browser-mods-parse.test.ts tests/docs-genome-browser.test.ts
git commit -m "Parse MM and ML into base modification calls, with the 4,000,000-call cap"
```

### Task 4: Worker wiring, the read record and the closure gate

**Files:**
- Modify: `src/browser/host.ts` (`Ctx` `:28`, `run` `:221`, beside `quota` `:233`, the share split `:256`, `readData` `:58-63`, `one` `:113-122`), `src/browser/data/mods.ts` (`readMods`), `scripts/package-tools.mjs:21` (export `staticClosure`)
- Test: `tests/browser-mods-parse.test.ts` (describe `'mods: the host'`), `tests/split-packages.test.ts`

**Interfaces:**
- Consumes: `parseMods`, `readCalls`, `MOD_CALLS` (Task 3).
- Produces:
  - `Ctx` gains `mods:number`. `TrackHost` gains `protected modCalls():number{return MOD_CALLS;}`. `run` sets `mods:this.modCalls()`; the share split also sets `c.mods=Math.floor(c.mods/j.share!)`.
  - `readData` adds `mods:parseMods(w,kp,c.mods,j.start,j.end)` when `j.options.colorBy==='modifications'` and `j.end>j.start`; the result has no `mods` key otherwise. So the zoom state of `zoomed()` (`host.ts:65`, an empty window) holds none, and the legend never says "No read in view" for a view too wide for reads. `w` and `kp` are the window's reads and the reads that pass the filters, the set coverage counts.
  - In `data/mods.ts`:

```ts
export interface ReadMods{ent:[entry:string,listed:number][];calls:[pos:number,minus:boolean,code:string,byte:number][];total:number;why?:string}
/** Undefined without MM and Mm. calls: the listed calls in MM order, at most 200; pos -1 inserted or clipped; byte -1 without ML. A bad read gives ent [], calls [], total 0 and why. */
export function readMods(b:ReadBatch,i:number):ReadMods|undefined;
```
  - The record of `one` gains `mods` when `readMods` returns one, in every color mode.
  - `export function staticClosure(entry,read)` in `scripts/package-tools.mjs`.

- [ ] **Step 1: Write the failing tests.** Host tests open `mods/mods.bam` through `TrackHost` as `tests/browser-pairs.test.ts:369-373` does (`file`, `sig`, `job`, `host`). Read records come from `h.detail(t.id,{start:b.start[i],end:b.end[i],key:readKey(b,i)},sig())`.

```ts
it('adds mods only with colorBy modifications, from the reads coverage counts')
//  job 20000-20200 {colorBy:'modifications'}: d.mods.tagged 11, pos.length 42; no colorBy: 'mods' in d is false; {colorBy:'modifications',minMapq:61}: tagged 0
//  job 0-1,500,000 in the mode (over READS_MAX): d.zoom true and 'mods' in d false
it('divides the call cap by the share (Review Focus 3)')
//  class Low extends TrackHost{protected modCalls(){return 40;}}: share 1 → cut 20090, 40 calls; share 2 → cut 20030, 18 calls
it('transfers the 4 arrays of mods')    // for k of off,pos,p,k: expect(transferList(d)).toContain(d.mods![k].buffer)
it('gives the read record its mods in every color mode, and none to a read without MM')
//  m03 → {ent:[['C+m.',4]],calls:[[20025,false,'m',200],[-1,false,'m',90],[-1,false,'m',140],[20052,false,'m',60]],total:4}, the same under colorBy 'strand'
//  m04 → calls [[-1,false,'m',210],[20101,false,'m',100],[20040,false,'m',150],[20030,false,'m',30]]
//  mods-other x1 → {ent:[],calls:[],total:0,why:'MN is 21 and SEQ holds 20 bases'}; y1 → calls [[20011,false,'m',-1]], total 1
//  a read of reads/reads.bam → 'mods' in record is false
it('keeps 200 calls in the record and the total of all')   // readMods on mkb SEQ 'C'×250, MM C+m? with 250 zeros, ML 250 bytes → calls.length 200, total 250
```

In `tests/split-packages.test.ts`, add `import { staticClosure } from '../scripts/package-tools.mjs';` (as `tests/package-tools.test.ts:4` imports from it) and a new describe:

```ts
describe('genome-browser base modification parser',()=>{
  it('stays out of the static closure of the 5 entries and sits in the host chunk and the worker',()=>{
    const d='packages/genome-browser/dist';if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});
    const rd=(f:string)=>readFileSync(join(d,f));
    for(const e of ['index.js','react.js','svelte.js','vue.js','element.js'])for(const f of staticClosure(e,rd))expect(rd(f).toString(),f).not.toMatch(/\b(parseMods|readCalls)\b/);
    const host=readdirSync(d).filter(f=>/^host-.*\.js$/.test(f));expect(host).toHaveLength(1);
    for(const f of [host[0],'browser-worker.js'])for(const n of ['parseMods','readCalls'])expect(rd(f).toString(),f).toContain(n);
  },180000);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-parse.test.ts tests/split-packages.test.ts`
Expected: FAIL; no `mods` on the data, `readMods` and `staticClosure` not exported.

- [ ] **Step 3: Implement** as in Interfaces.

- [ ] **Step 4: Verify**

Run: the 2 test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0. `browser-worker.js` grows by about 1,400 bytes, from 33,221 to about 34,600: it passes its cap of 41,984 and goes past its row of 33,792, so `check-size` exits 1 naming it. That exit is expected: report the gzip of `index.js`, `element.js` and `browser-worker.js` and the rows named, and leave `size-budget.json` alone.

- [ ] **Step 5: Commit**

```bash
git add src/browser/host.ts src/browser/data/mods.ts scripts/package-tools.mjs tests/browser-mods-parse.test.ts tests/split-packages.test.ts
git commit -m "Parse base modifications in the worker under colorBy modifications, and gate the parser out of the entries"
```

### Task 5: Options: config, session and view checks

**Files:**
- Modify: `src/browser/types.ts:7`, `src/browser/config.ts` (`ALLOWED` `:89`, `okCut`, `checkConfig` `:127-138`), `src/browser/session.ts` (`STATE_KEYS` `:9`, `cleanState`), `src/browser/track-view.ts` (constructor `:91-97`), `src/browser/menu.ts:64` (`COLOR`)
- Modify docs: `docs/reference/genome-browser.md` (colorBy row `:136`, a new "### Options of release 3b" table right after the 2a table, the `hash: true` line of Session `:357`), `docs/reference/genome-browser-guide.md:489`
- Test: `tests/browser-mods.test.ts` (new), `tests/browser-reads.test.ts:507,763`, `tests/browser-junctions.test.ts:345`, `tests/browser-pairs.test.ts:465`, `tests/browser-tags.test.ts:356`, `tests/browser-ui.test.ts:106`, `tests/browser-session.test.ts:463-480`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Produces: `TrackConfig.colorBy` gains `'modifications'`; `modThreshold?:number` with the JSDoc `With colorBy 'modifications': the probability at or above which a call takes the color of its code, 0.1 to 0.9 in steps of 0.1. Default 0.5. It picks colors only.`; `modCode?:'m'|'h'|'a'|'other'` with `With colorBy 'modifications': show one code. 'm' 5mC, 'h' 5hmC, 'a' 6mA, 'other' every other code. Default: all codes.` `ALLOWED.colorBy` ends with `'modifications'`; `ALLOWED.modCode=['m','h','a','other']`. `export const okCut=(x:unknown):x is number=>typeof x==='number'&&x>=0.1&&x<=0.9&&Math.round(x*10)/10===x` in `config.ts`. `STATE_KEYS` ends with `'modThreshold','modCode'`. `COLOR.modifications='Base modifications'`.
- `checkConfig` messages, through `badKey` and the `en` helper: `tracks[0].modThreshold: 0.55 is not 0.1 to 0.9 in steps of 0.1` with example `colorBy: 'modifications', modThreshold: 0.7`; `tracks[0].modCode: "x" is not 'm' or 'h' or 'a' or 'other'` with example `colorBy: 'modifications', modCode: 'm'`. Both keys on a track without the mode stay and do nothing.
- `tests/browser-mods.test.ts` holds the jsdom harness of `tests/browser-pairs.test.ts:327-371`, copied, with `files` `{'ref.fa','ref.fa.fai','md.bam':'mods/mods.bam','md.bam.bai':'mods/mods.bam.bai','mo.bam':'mods/mods-other.bam','mo.bam.bai':'mods/mods-other.bam.bai','rd.bam':'reads/reads.bam','rd.bam.bai':'reads/reads.bam.bai'}`, `mdt:TrackConfig={url:H+'md.bam',name:'Reads'}`, `mot` and `rdt` the same for `mo.bam` and `rd.bam`, and `MODS='chr1:19,926-20,125'` (200 bp over 870 px, so 20,026 sits at x 437). Later tasks add to it.

- [ ] **Step 1: Write the failing tests** in `describe('mods: options')`:

```ts
it('checkConfig reports a wrong modThreshold and modCode with the example')
//  messages toEqual the 2 texts above; e[0].fix toBe "Set tracks like this:\ntracks: [{ url: 'https://data.example.org/reads.bam', colorBy: 'modifications', modThreshold: 0.7 }]"
//  0.1, 0.3, 0.5, 0.7, 0.9 give []; okCut false for 0, 0.05, 0.55, 0.95, 1, '0.5', NaN
it('keeps both keys on a track without the mode')          // checkConfig({tracks:[{url:'x.bam',modThreshold:0.7,modCode:'m'}]}) toEqual []
it('cleanState keeps a valid modThreshold and modCode and drops wrong ones')
//  tracks {colorBy:'modifications',modThreshold:0.7,modCode:'h'} keep all 3; {modThreshold:0.55,modCode:'x'} and {modThreshold:'0.5'} keep neither
it('the TrackView drops a modThreshold or modCode that checkConfig reports')
//  mk({tracks:[{...mdt,modThreshold:0.55,modCode:'x' as 'm'}],locus:MODS}) → st() has neither; {modThreshold:0.7,modCode:'h'} → both stay
```

Update the pins: the 5 Color by lists end with `'Base modifications'`; `browser-reads.test.ts:763` expects the new `ALLOWED`. In the 0.7.0 test, `live` leaves out `colorBy` `'modifications'` and the `modCode` entries, and a new line asserts `clean070` of a track `{colorBy:'modifications',modThreshold:0.7,modCode:'m'}` keeps none of the 3 keys (P22).

Docs tests in the 3b describe: `OPT3B=[['modThreshold',T({url:'x.bam',modThreshold:0.55}),'modThreshold: 0.7'],['modCode',T({url:'x.bam',modCode:'x'}),"modCode: 'm'"]]`, checked as the 2a test checks `OPT2A`, from `'### Options of release 3b'`. The colorBy row and the guide line contain `` `'modifications'` ``; Session contains `` `modThreshold` and `modCode` ``.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL; no `okCut`, no 3b table. The OPT2A test also fails once `ALLOWED` grows, until the colorBy row lists 6 values.

- [ ] **Step 3: Implement** the options, the checks, the label and the docs. The colorBy row lists `'modifications'` and shows `tracks[0].colorBy: "red" is not 'strand' or 'firstOfPair' or 'mapq' or 'pairs' or 'tag' or 'modifications'`. The 3b table has the 2a columns: `modThreshold`, alignment with `colorBy: 'modifications'`, a number from 0.1 to 0.9 in steps of 0.1, `0.5`; `modCode`, the same, `'m'` (5mC), `'h'` (5hmC), `'a'` (6mA) or `'other'`, all codes. The Session `hash: true` line names `modThreshold` and `modCode` among the display options.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts tests/browser-session.test.ts tests/browser-reads.test.ts tests/browser-junctions.test.ts tests/browser-pairs.test.ts tests/browser-tags.test.ts tests/browser-ui.test.ts tests/docs-genome-browser.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0; `index.js` may stay under its row of 76,800 (201 bytes of room) or pass it; report either way.

- [ ] **Step 5: Commit**

```bash
git add src/browser/types.ts src/browser/config.ts src/browser/session.ts src/browser/track-view.ts src/browser/menu.ts docs/reference/genome-browser.md docs/reference/genome-browser-guide.md tests/
git commit -m "Add colorBy modifications, modThreshold and modCode to the config, session and view checks"
```

### Task 6: Tokens and `Colors.mod`

**Files:**
- Modify: `src/browser/style.css` (the 3 data-token blocks at `:63-73`, `:88-98`, `:108-118`), `src/browser/colors.ts` (`Colors` `:13`, `LIGHT` `:15-19`, `readColors`)
- Modify docs: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (token table of section 1: 5 rows; Color vision table: 2 rows; section 5 `Colors` interface and its field table: `mod`; the listing of `src/browser/style.css` in section 2 repeats the data tokens in 3 blocks, `:269`, `:295` and `:313`, each with a `--ak-tag-1` line: add one line of the 5 `--ak-mod-*` values of that theme after each), `docs/reference/genome-browser.md` (Appearance: one paragraph after the band tokens)
- Test: `tests/browser-mods.test.ts` (describe `'mods: colors'`), `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Produces: `Colors.mod:Record<'m'|'h'|'a'|'other'|'low',string>`; `LIGHT.mod={m:'#8f1823',h:'#7438e9',a:'#469478',other:'#a85207',low:'#0c3a93'}`; `readColors` reads `--ak-mod-<key>` with the light value when empty. Dark and auto values: `#de3a56`, `#c7a0d8`, `#c0fdc0`, `#fe991a`, `#3c6ef9`.
- UI spec token rows, in the format of `| --ak-pair-other |`: `` | `--ak-mod-m` | `#8f1823` | `#de3a56` | Color by base modifications: a 5mC call at or above the cutoff, on the read and in the strip | 7.51 on read-rev | 3.07 on read-fwd | ``; then h (5hmC) `5.00 on read-rev`, `5.99 on read-fwd`; a (6mA) `3.02 on read-rev`, `11.45 on read-fwd`; other (any other code) `4.50 on read-rev`, `6.21 on read-fwd`; low (a call under the cutoff, and the strip fill above the bars) `8.54 on read-rev`, `3.04 on read-fwd`. Each value is the least of the 3 ratios on `read-fwd`, `read-rev` and `bg`.
- Color vision rows: `| Modification codes m h a other low | light | 13.5 / 11.7 / 15.1 | a/other deut | 11 |` and `| Modification codes m h a other low | dark | 21.5 / 18.6 / 18.8 | a/other deut | 11 |`.

- [ ] **Step 1: Write the failing tests**, with the `hex`, `lum`, `ratio`, `get`, `SIM`, `lab` and `least` helpers of `tests/browser-pairs.test.ts:283-330` copied, with `dark`, `auto` and `get` as at `:289-290` and `MK=['m','h','a','other','low'] as const` beside `K`:

```ts
it('the 5 mod tokens are 3:1 or more on read-fwd, read-rev and bg in light, dark and auto')   // and auto equals dark for each
it('the 5 mod colors are 11 or more apart in normal, deuteranopia and protanopia vision')
//  SIM.map(M=>least(MK.map(k=>get('mod-'+k,0)),M)) toEqual [13.5,11.7,15.1]; from dark toEqual [21.5,18.6,18.8]
it('Colors.mod holds the tokens, and readColors falls back to the light values')
```

Docs tests: each of the 5 UI spec rows starts with `` | `--ak-mod-<k>` | `<light>` | `<dark>` | `` and contains `| <least light> on <body> |` and `| <least dark> on <body> |`, computed from `style.css` with the WCAG formula of the UI spec test (`:217`); the 2 color-vision rows; the UI spec contains `mod:Record`; the reference contains `` `--ak-mod-low` ``; the UI spec holds `--ak-mod-m:#8f1823` once and `--ak-mod-m:#de3a56` twice (its 3 CSS blocks).

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts -t colors` and `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts`
Expected: FAIL; no `--ak-mod-*` tokens.

- [ ] **Step 3: Implement** the tokens, `Colors.mod` and the docs. The Appearance paragraph: the 5 tokens belong to this package beside the band tokens, are not in `src/tokens.json`, and are 3:1 or more on the quiet read bodies and `bg` in both themes.

- [ ] **Step 4: Verify**

Run: the test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run sync:tokens -- --check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; `sync:tokens` exit 0 (the tokens sit outside the markers); check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/style.css src/browser/colors.ts docs/superpowers/specs/2026-12-06-genome-browser-ui.md docs/reference/genome-browser.md tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Add the 5 base modification tokens and Colors.mod"
```

### Task 7: Column counts and texts

**Files:**
- Create: `src/browser/draw/mods.ts`
- Test: `tests/browser-mods-draw.test.ts` (new)

**Interfaces:**
- Consumes: `ModCalls`, `ModCode`, `AlignmentData` (types only), the host for fixture data in tests (Task 4).
- Produces:

```ts
/** k: the cutoff in tenths, 1 to 9. code: one shown code, or all 4. */
export interface ModView{k:number;code?:ModCode}
/** The view of a track's options: k is `modThreshold` in tenths (5 without it), code is `modCode`, absent without it. Tasks 8, 10 and 13 take their `ModView` from it. */
export function modView(o:{modThreshold?:number;modCode?:ModCode}):ModView;
export const cutByte=(k:number):number=>Math.ceil(k*256/10);
export const MOD_NAME={m:'5mC',h:'5hmC',a:'6mA',other:'Other codes'} as const;
/** Per column j=pos-d.cov.start of the coverage window: n called bases, at[4*j+class] bases at or above the cutoff. Memoized in a WeakMap keyed by d.mods with its last (k, code). */
export function modCols(d:AlignmentData,m:ModView):{n:Uint32Array;at:Uint32Array};
export function modsText(d:AlignmentData,j:number,m:ModView):string;
/** Column j by read strand (flag 0x10): [bases at or above, bases under, reads with an aligned base there and no call in S]; cls: the class of each base at or above. */
export function modCount(d:AlignmentData,j:number,m:ModView):{fwd:[number,number,number];rev:[number,number,number];cls:[number,number,number,number]};
export function modsNote(ms:ModCalls[],k:number):string|undefined;
```

Rules (spec "Drawing"): a base is the run of one read's calls at one position and strand bit. The shown set S is the `code` class, or all 4. A base with no call in S is not counted. Its best call is the largest `p` in S, ties in the order m, h, a, other; it is at or above when `p>=cutByte(k)`. Skipped bases (`p` 0) count as under.
- `modsText`: `''` without `d.mods`; `calls not read here` when `d.cov.start+j>=d.mods.cut`; `no calls` when `n` is 0; else `${at} of ${n} called bases at or above ${(k/10).toFixed(1)}`, prefixed `${MOD_NAME[code]}: ` when `code` is set.
- `modsNote` (P13): undefined for `[]`. Else with `tagged` 0: `No read in view has MM and ML tags.`; with `tagged` above 0: `Cutoff ${(k/10).toFixed(1)} picks colors only. Reads without MM and ML draw plain.`; then ` N reads have MM and ML that cannot be read.` for `bad`, and ` N reads list calls without ML probabilities and draw plain.` for `noML`, in the singular for 1 (`1 read has`, `1 read lists ... and draws plain.`).

- [ ] **Step 1: Write the failing tests**. Fixture data: `h.fetch(job(t.id,20000,20200,{colorBy:'modifications'}),sig())` on `mods/mods.bam`. In-memory data: the `dat(b)` helper of `tests/browser-junctions.test.ts:89-92`, copied, plus `mods:parseMods(b,keep,1e6,start,end)`.

```ts
it('cutByte gives 26, 52, 77, 103, 128, 154, 180, 205, 231 for 1 to 9')
it('modView gives {k:5} for no options, and {k:7,code:\'h\'} for 0.7 and h')
it('modCols matches expected/columns.json at 0.5 and 0.8, all codes and one code')
//  for each entry: j=pos-1-d.cov.start; n[j] toBe e.n; for each cutoff key: at.slice(4*j,4*j+4) toEqual e.at[key]
it('modCols returns the same arrays for the same cutoff and code, and new ones after a change')
it('modsText gives the share, no calls, and the code name first')
//  20,026 k 5: '2 of 3 called bases at or above 0.5'; code h: '5hmC: 1 of 1 called bases at or above 0.5'; 20,025: 'no calls'
it('modsText says calls not read here at and after cut')        // Low host modCalls 20: 20,031 'calls not read here'; 20,030 a count text
it('modCount splits 20,026 by read strand: forward 2, 1, 0; reverse 0, 0, 1; by code 5mC 1 and 5hmC 1')
//  at k 8: forward 0, 3, 0; reverse 0, 0, 1
it('a read with calls on both strands at one column adds 2 bases (Review Focus 4)')
//  mkb read at 100, SEQ 'ACGTA', 5M, MM:Z:N+m?,2;N-m?,2; ML:B:C,200,100 → at 102: n 2, at m 1; modCount fwd [1,1,0]
it('modsNote counts tagged, bad and noML reads, in the singular for 1')
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-draw.test.ts`
Expected: FAIL, `src/browser/draw/mods.ts` does not exist.

- [ ] **Step 3: Implement** `draw/mods.ts` per the rules. `modCount` finds an aligned base of a kept read at the column through its CIGAR (`M`, `=`, `X`).

- [ ] **Step 4: Verify**

Run: the test file, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`. No size step: no entry imports the file yet.
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/mods.ts tests/browser-mods-draw.test.ts
git commit -m "Count called bases per column at the cutoff, with the readout and legend texts"
```

### Task 8: The fraction strip and the reads layout

**Files:**
- Modify: `src/browser/draw/mods.ts` (`drawStrip`, `ModDraw`), `src/browser/draw/alignment.ts` (`drawAlignment`: `rt` at `:85`, the hits at `:97-104` and after `:222`)
- Test: `tests/browser-mods-draw.test.ts`

**Interfaces:**
- Consumes: `Colors.mod` (Task 6), `modCols` and `modView` (Task 7).
- Produces:

```ts
export interface ModDraw extends ModView{c:Colors;used:Set<LegendKey>}
/** The strip at y 44 to 58 and the cut line, which runs to the track height `h`. */
export function drawStrip(p:Painter,d:AlignmentData,v:ViewWindow,h:number,m:ModDraw):void;
```
  - `drawAlignment` in the mode (`o.colorBy==='modifications'`, with or without `d.mods`): `rt=TOP+18+jb`, so the band and the reads move down 18 px (P10). With `d.mods` it calls `drawStrip(p,d,v,h,{...modView(o),c,used})` and pushes `{x:0,y:44,w:W,h:14,key:'m'}` after the `if(!dens)` block that ends at `:223` (the `late` hits go in at `:222`, inside it), so the hit exists in both display modes.
- Strip rules: per column, from the bottom, one bar per class in the order m, h, a, other, each `14*at/n` px high in `c.mod[class]`; the rest of the 14 px in `c.mod.low` at full opacity. A column with `n` 0 draws nothing. Under 1 px per base one pixel sums `n` and `at` over its columns. Columns at or after `cut` draw nothing, and `p.line(X,44,X,h,c.warn,1,[4,3])` marks `cut` (P27), with `X=x(cut)`.

- [ ] **Step 1: Write the failing tests** with the `Rec` painter of `tests/browser-junctions.test.ts:75-88` and its `readY` (`:98`, `(r)=>Math.min(...r.hits.filter(x=>/^\d+$/.test(x.key)).map(x=>x.y))`), copied:

```ts
it('draws 20,026 at 10 px per base: 5mC and 5hmC bars of 14/3 px from the bottom, the low fill above')
//  rects with x in [x(20025),x(20026)) and y in [44,58]: m at y 58-14/3, h at 58-28/3, low at 44, each h 14/3 (toBeCloseTo, 3 digits)
it('draws nothing in the strip at a column with no calls')                    // 20,025
it('pools n and at over the columns of a pixel under 1 px per base')           // v 20000-20200 over 50 px: the m bar of each pixel is 14*Σat/Σn of its 4 columns
it('draws no column at or after cut, and a dashed warn line at cut')           // Low host modCalls 20: line at x(20030), dash [4,3], stroke LIGHT.warn
it('moves the reads and the junction band down 18 px in the mode, before the calls arrive too')
//  readY of the same data is 18 more with o.colorBy 'modifications' than without, with d.mods and with mods deleted (m04's N skip turns the band on)
it('draws the strip and the m hit under Coverage only too')
//  o.mode 'density' on the mods.bam data: rects at y 44 to 58 exist, hits end with {y:44,h:14,key:'m'}, no hit has a numeric key
it('puts the m hit after the shared-run hits')
//  reads/reads.bam over chr1:5,901-6,100 through the host (no reference needed: shared insertions mark without one), colorBy 'modifications':
//  precondition: a hit with key /^@\d+:i$/ exists; lastHit at that hit's middle x and y 50 → 'm'; at y 20 → the '@' key
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-draw.test.ts`
Expected: FAIL, no `drawStrip`.

- [ ] **Step 3: Implement.** The name `cut` already exists at `draw/alignment.ts:22`; pick another local name.

- [ ] **Step 4: Verify**

Run: the test file, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-junctions.test.ts tests/browser-reads.test.ts tests/browser-pairs.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS: every pixel test without the mode passes unchanged; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/mods.ts src/browser/draw/alignment.ts tests/browser-mods-draw.test.ts
git commit -m "Draw the base modification strip between the coverage and the reads"
```

### Task 9: Read marks and legend keys

**Files:**
- Modify: `src/browser/draw/mods.ts` (`drawMarks`), `src/browser/draw/alignment.ts` (the read loop: no tiles in the mode, `:172-184`; `r.legend` order `:243`), `src/browser/painter.ts` (`LegendKey` `:26`, `drawGlyph` `:93`), `src/browser/footer.ts` (`LABEL` `:5`), `src/browser/track-view.ts` (`legend` getter `:82-85`)
- Modify docs: `docs/reference/genome-browser.md` (the footer legend paragraph at the end of Appearance)
- Test: `tests/browser-mods-draw.test.ts`, `tests/browser-mods.test.ts`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `ModDraw`, `cutByte` (Tasks 7, 8).
- Produces: `export function drawMarks(p:Painter,d:AlignmentData,v:ViewWindow,row:{i:number;y:number;h:number},m:ModDraw):void` for batch read `i`. `LegendKey` gains `'mod-m'|'mod-h'|'mod-a'|'mod-other'|'mod-low'`; `LABEL` gives them `5mC`, `5hmC`, `6mA`, `other modification`, `under the cutoff`; `drawGlyph` draws each as an 8 px square in its color.
- Mark rules: only positions with a listed call in S get a mark, colored by the best call over the read's bases there (P25): its class color at or above the cutoff, `c.mod.low` under, full row height and opacity. Width `s-1` at 3 px per base or more, `s` from 1 to 3 px. Under 1 px, one cell per read and pixel takes the color with the most marks, ties in the order m, h, a, other, low (P26). A read with `b.start>=cut` draws no marks. In the mode no single or shared base-change tiles draw on reads.
- `TrackView.legend` in the mode: `['quiet-fwd','quiet-rev',...mods,'mod-low','shared','insertion','deletion','softclip',...JKEYS]`, where `mods` is the 4 keys or the one `modCode` key; `single` drops. Coverage only: `[...mods,'mod-low','shared',...JKEYS]` (P14). `r.legend` takes the 5 keys after `pair-other`.

- [ ] **Step 1: Write the failing tests**:

```ts
it('marks m01 at 10 px per base: 20,023 in 5mC, 20,026 under, 20,031 in 5mC at 0.5 and under at 0.6')
//  each mark: x x(pos-1), w 9, the y and h of the m01 body rect; fills LIGHT.mod.m, LIGHT.mod.low, LIGHT.mod.m; at k 6 the third is LIGHT.mod.low
it('marks one base wide from 1 to 3 px per base')                          // 2 px per base: w 2
it('takes the majority color per read and pixel under 1 px per base, ties m first')
it('draws no mark for skipped bases')                                       // m03: 2 marks, 20,026 and 20,053
it('draws one mark for 2 bases of a read at one position, from the better call (Review Focus 4)')   // the N+m?/N-m? read of Task 7: one rect, LIGHT.mod.m
it('draws no base-change tiles in the mode')
//  in tests/browser-mods.test.ts (a reference is needed): mk({tracks:[rdt],locus:'chr1:2,901-3,100'}) with the ref.fa assembly, d=await data(0);
//  draw d with Rec (copied there too) without the mode: precondition, rects in LIGHT.base.T at y >= readY; with colorBy 'modifications': none
it('draws plain reads from cut on')                                         // Low host modCalls 20: no mark rect on m04's row span
it('drawGlyph draws each mod key as an 8 px square')
```

In `tests/browser-mods.test.ts`:

```ts
it('lists the legend keys of the mode, of one code and of Coverage only')
//  m04's N skip turns the junction band on (bandOn, draw/alignment.ts:15), so these 3 use junctions 'off':
//  ['quiet-fwd','quiet-rev','mod-m','mod-h','mod-a','mod-other','mod-low','shared','insertion','deletion','softclip'];
//  modCode h: ['quiet-fwd','quiet-rev','mod-h','mod-low','shared','insertion','deletion','softclip']; Coverage only: ['mod-m','mod-h','mod-a','mod-other','mod-low','shared']
//  with junctions unset the first list ends with 'junction-fwd','junction-rev','junction-none'
it('the footer labels the 5 keys')     // .ak-legend text contains 5mC, 5hmC, 6mA, other modification, under the cutoff
```

Docs test: the reference contains `` `under the cutoff` ``.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods-draw.test.ts tests/browser-mods.test.ts`
Expected: FAIL, no `drawMarks` and no mod keys.

- [ ] **Step 3: Implement.** Keep `LegendKey`, `LABEL` and `drawGlyph` in this task together, since `LABEL` is a `Record<LegendKey,string>`. The legend paragraph adds: under Color by base modifications, the quiet bodies, `5mC`, `5hmC`, `6mA`, `other modification` (or the one code shown), `under the cutoff`, `shared change`, insertion, deletion and soft clip, without `single-read change`.

- [ ] **Step 4: Verify**

Run: the 3 test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-junctions.test.ts tests/browser-reads.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/ src/browser/painter.ts src/browser/footer.ts src/browser/track-view.ts docs/reference/genome-browser.md tests/browser-mods-draw.test.ts tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Mark each called base on its read by code, and add the 5 legend keys"
```

### Task 10: Browser wiring

**Files:**
- Modify: `src/browser/browser.ts` (`DRAWN` `:45`, `setOptions` `:547-556`, `point` `:272`, `click` `:628-633`, the legend groups `:394`, the `g` announcement `:473`)
- Modify docs: `docs/reference/genome-browser.md` (Reads track `:167-181`: a new item; the paragraph after the Keyboard table, `:313`: what `g` adds; the table itself does not change), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 7, the `g` row `:751`)
- Test: `tests/browser-mods.test.ts`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `modsText`, `modsNote` and `modView` (Task 7); every `ModView` here is `modView(tv.options)`.
- Produces:
  - `DRAWN` gains `modThreshold` and `modCode`. `setOptions` reads `o.colorBy` before its loop and sets `load` when the new value is `'modifications'` and the old one was not.
  - `point`: when the data holds `mods`, the `c` test reaches 58 px and the text is `countsText(...)+'; '+modsText(...)` (P11).
  - `click`: the `m` hit opens `this.coverage(tv,d,j,p)`, also at a shared column; grouping stays on the coverage (P12).
  - The legend group note, in the mode only: `modsNote` over the `mods` of the cells whose last data holds `mods` and has no `zoom`. No such cell, no note: that covers the frame before the calls arrive and a view too wide for reads. The note joins the no-sequence note with `. ` (P13).
  - `g` in the mode appends `; ` and `modsText` to its announcement.

- [ ] **Step 1: Write the failing tests** in `describe('mods: browser')`:

```ts
it('switching Color by to Base modifications fetches once; each modThreshold or modCode change fetches 0 times (Review Focus 5)')
//  menu pick → jobs() grows by 1 with options.colorBy 'modifications'; modThreshold 0.7 and modCode 'h' through the page state add 0; Strand adds 0; Base modifications again adds 1
it('setState into the mode fetches once, and a hash link into the mode fetches once at start (Review Focus 5)')
//  b.setState with the track's colorBy 'modifications' → +1; location.hash holding the gb state with colorBy 'modifications', hash:true → jobs() has 1 entry, colorBy 'modifications'
it('the readout over the coverage and the strip adds the share at 20,026')
//  ptr(body,'pointermove',{x:437,y:20}) and {x:437,y:50}: 'depth 4, A 0, C 4, G 0, T 0, ins 0, del 0; 2 of 3 called bases at or above 0.5'
//  y 100: ''; modCode h: '...; 5hmC: 1 of 1 called bases at or above 0.5'; without the mode at y 50: ''
it('a click on the strip opens the coverage detail, also at a shared column (P12)')    // reads/reads.bam at chr1:2,901-3,100 in the mode: click(437,50) opens the coverage detail; st().group undefined
it('g in the mode appends the readout part')    // reads/reads.bam at the SNV: the live region ends with '; no calls'
it('the legend note says the cutoff picks colors only and counts bad and noML reads')
//  md: 'Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.'; at 0.7: 'Cutoff 0.7 ...'
//  mo: '... draw plain. 5 reads have MM and ML that cannot be read. 1 read lists calls without ML probabilities and draws plain.'
//  rd: 'No read in view has MM and ML tags.'; md without a sequence: 'Load a sequence to mark shared base changes. Cutoff 0.5 picks colors only. ...'
it('shows no mods note before the calls arrive (Review Focus 1)')
//  hold the next fetch (wrap BrowserWorker.prototype.fetch to await a gate), pick Base modifications, await frame():
//  the legend has no 'No read in view'; release the gate, settle: the note shows
it('shows no mods note while the track asks to zoom in')    // mdt with visibilityWindow 100 at MODS in the mode: 'Zoom in to see reads', no 'Cutoff' and no 'No read in view' in the legend
```

Docs tests: the Reads track section contains `The cutoff only chooses a color. It hides no read and no call, and it never marks a call as passed or failed.`; the Appearance legend paragraph contains `Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.` and `No read in view has MM and ML tags.`; the Keyboard section contains `` `; 2 of 3 called bases at or above 0.5` ``; the UI spec contains `2 of 3 called bases at or above 0.5`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL; the menu switch sends no fetch, and the readout has no share.

- [ ] **Step 3: Implement.** The name `cut` exists in `col()` (`browser.ts:421`); pick another local name. The legend paragraph at the end of Appearance gains the 4 note texts. The Reads track item: the strip, the marks, the 4 codes and `Other codes`, the cutoff and its 9 steps, that a switch into the mode fetches once and `modThreshold` and `modCode` redraw from data in hand, and the required sentence verbatim.

- [ ] **Step 4: Verify**

Run: the test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-reads.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/browser.ts docs/reference/genome-browser.md docs/superpowers/specs/2026-12-06-genome-browser-ui.md tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Fetch once on entering the modifications mode, and add the readout, strip click, legend note and g text"
```

### Task 11: Messages `modsCut` and `modsBad`

**Files:**
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts`, `src/browser/track-view.ts` (`setTruncated` `:165-171`), `src/browser/browser.ts` (`col()` `:421`, `:445`; a once `Set` beside `nsaid` `:814`)
- Modify docs: `docs/reference/genome-browser.md` (Errors: a paragraph after the table)
- Test: `tests/messages.test.ts`, `tests/browser-mods.test.ts`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `ModCalls.cut`, `bad`, `why` (Task 3).
- Produces (draft text, editable within the Msg rules; avoid the words pass, fail and filter):

```ts
export const modsCut=(locus:string):Msg=>({what:`Base modifications from ${locus}`,cause:'the window holds more calls than its share of the 4,000,000-call cap, so reads from there on draw without them',fix:'Zoom in, or narrow the reads window:\nvisibilityWindow: 20000'});
export const modsBad=(file:string,n:number,why:string):Msg=>({what:`${n} ${n===1?'read':'reads'} of ${file}`,cause:`their MM and ML cannot be read (${why}), so they draw without calls`,fix:`Write MM and ML again with the tool that made them, then look at the tags of the first reads:\nsamtools view ${shq(file)} | grep -o -E '(MM|Mm|ML|Ml|MN):[^[:space:]]*' | head -n 30`});
```
  - `setTruncated(n?,zoomIn?,i=0,box?,m?:Msg)`: with `n` set it shows the records note as today; else with `m` it shows the `truncated` chip, the text `line(m)` with `m.fix` as the `title` of that text, and the Zoom in button; with neither it removes the note. `col()` passes `modsCut(`${contig}:${num(cut+1)}`)` when the data holds `mods.cut`, so a records truncation takes the note when both apply (P15).
  - `modsBad` goes out once per track id for the life of the browser: a `Set` of ids beside `nsaid` (`browser.ts:814`), then `emit('error',err('format',modsBad(file,d.mods.bad,d.mods.why!),tv.id))` with `file` as `trackMenu` gets it (`tv.t?fileOf(tv.t):tv.file??tv.name`, `browser.ts:559`) (P16).

- [ ] **Step 1: Write the failing tests.** `BRO` gains `modsCut:[['chr1:20,031'],'chr1:20,031']` and `modsBad:[['mods.bam',5,'MN is 21 and SEQ holds 20 bases'],'mods.bam']`.

```ts
it('modsCut shows in the column note, the fix as its title, Zoom in kept')
//  vi.spyOn(TrackHost.prototype as unknown as {modCalls():number},'modCalls').mockReturnValue(20): the note holds the 'truncated' chip and
//  'Base modifications from chr1:20,031: the window holds more calls ...'; its title is the fix; a 'Zoom in' button
it('a records truncation takes the note when both apply')    // quota records 5 as browser-view.test.ts:296 does: the note says '5 records drawn'
it('modsBad goes out once per track, as format with the track id')
//  mo.bam in the mode: one error, code 'format', trackId the track's id, message '5 reads of mo.bam: their MM and ML cannot be read (MN is 21 and SEQ holds 20 bases), so they draw without calls'
//  after a pan to chr1:19,927-20,126: still 1; md.bam (y1 is not in it) and mo.bam outside the mode: 0
```

Docs test: the Errors section contains `reads of <file>: their MM and ML cannot be read` and `Base modifications from <locus>`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/messages.test.ts tests/browser-mods.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL; `modsCut` and `modsBad` do not exist.

- [ ] **Step 3: Implement** the 2 messages, the `setTruncated` parameter, the once `Set` and the docs paragraph: `modsBad` is a `format` error with the track's id, once per track; `modsCut` is a note in the column, not an error.

- [ ] **Step 4: Verify**

Run: the test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/msg.ts src/browser/msgs.ts src/browser/track-view.ts src/browser/browser.ts docs/reference/genome-browser.md tests/messages.test.ts tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Say where the call cap stopped, and report reads whose MM and ML cannot be read once per track"
```

### Task 12: Track menu rows

**Files:**
- Modify: `src/browser/menu.ts` (the alignment section `:78-99`: the `ins` slot and `inote`)
- Modify docs: `docs/reference/genome-browser.md` (the Menu item of Reads track `:181`), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 4, the Alignment menu row `:577`)
- Test: `tests/browser-mods.test.ts`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `COLOR.modifications`, `okCut` (Task 5), `MOD_NAME` (Task 7).
- Produces, in the `ins` slot while `colorBy` is `'modifications'`:
  - `mrow('Cutoff',...)`: a minus button with `aria-label` `Lower cutoff`, a field from `field('Cutoff, 0.1 to 0.9',value,'52px',commit,shown)`, a plus button `Raise cutoff`. The height stepper (`menu.ts:74-76`) is the pattern. Buttons step 0.1 and stop at 0.1 and 0.9. The field's commit rounds with `Math.round(n*10)/10` and keeps the old value when the result is outside 0.1 to 0.9 or the text is not a number; `field` then shows `shown()` again (P17).
  - `radios('Modification',[['all','All codes'],['m','5mC'],['h','5hmC'],['a','6mA'],['other','Other codes']],...)`.
  - `note('The cutoff picks the color of each call. It hides no read and no call.')`.
  - 0.5 and All codes store undefined.

- [ ] **Step 1: Write the failing tests**:

```ts
it('shows Cutoff, Modification and the note under Color by while the mode is on')
//  after picking Base modifications: buttons 'Lower cutoff' and 'Raise cutoff', input 'Cutoff, 0.1 to 0.9' with value '0.5' in a 52px field,
//  radios(menu,'Modification') texts ['All codes','5mC','5hmC','6mA','Other codes'], the note; after Strand none of them
it('steps the cutoff by 0.1 within 0.1 to 0.9, and 0.5 stores as undefined')
//  Raise: st().modThreshold 0.6, field '0.6'; Lower ×2: 0.4; Lower ×5: 0.1; Raise ×4: 'modThreshold' in st() false; Raise ×9: 0.9
it('rounds a typed cutoff to the nearest tenth and reverts outside 0.1 to 0.9 (Review Focus 5)')
//  '0.55' → 0.6; 'abc' → unchanged, field shows the old value; '0.95' → unchanged; '0.04' → unchanged; '0.06' → 0.1
it('the Modification radios set modCode, and All codes stores undefined')
it('the Modification radios are one Tab stop')     // one radio with tabindex 0, the others -1, as the Color by group
```

Docs tests: the reference contains `Modification (All codes, 5mC, 5hmC, 6mA, Other codes)` and `Base modifications`; the UI spec contains `Lower cutoff` and `Cutoff, 0.1 to 0.9`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL; no Cutoff row.

- [ ] **Step 3: Implement** the rows and both doc lines.

- [ ] **Step 4: Verify**

Run: the test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-ui.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/browser/menu.ts docs/reference/genome-browser.md docs/superpowers/specs/2026-12-06-genome-browser-ui.md tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Add the Cutoff stepper and the Modification radios to the reads track menu"
```

### Task 13: Detail sections and the cutoff test

**Files:**
- Modify: `src/browser/detail.ts` (`coverage` `:69-72`, `read` `:113-121`), `src/browser/browser.ts` (`coverage()` `:695-698`)
- Modify docs: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 4, Detail panel content `:583-589`: 2 rows)
- Test: `tests/browser-mods.test.ts`, `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: `modCount`, `modsText`, `modView`, `MOD_NAME` (Task 7), `ReadMods` (Task 4). `browser.ts` passes `{d,m:modView(tv.options)}` in the mode when `d.mods` exists.
- Produces: `coverage(f,c,j,mods?:{d:AlignmentData;m:ModView})` in `detail.ts`; `browser.ts` passes it in the mode.
- Coverage section, titled `Base modifications, cutoff 0.5` (the current cutoff):
  - a table with header `['','At or above 0.5','Under 0.5','No call']` and rows `Forward reads`, `Reverse reads` from `modCount`;
  - under it `By code, at or above 0.5: 5mC 1, 5hmC 1, 6mA 0, Other codes 0` (only the shown code with `modCode`), then the `modsText` line;
  - at or after `cut`, only `The call cap stopped before this column, so its calls were not read.`
- Read section, titled `Base modifications, from MM and ML`, before the Tags section:
  - one mono line per entry, such as `C+m. 4`;
  - a table Position, Strand, Code, Probability: Position `num(pos+1)` or `insertion or clip`; Strand `+` or `-` (the reference strand of the base, `k` bit 2); Code as written; Probability `${(b/256).toFixed(3)} to ${((b+1)/256).toFixed(3)}`, or `none` for byte -1;
  - `First 200 of ${num(total)} calls` when `total` passes the rows;
  - a bad read shows `Not read: ${why}` only.

- [ ] **Step 1: Write the failing tests**:

```ts
it('the coverage detail at 20,026 counts by read strand')
//  rows ['Forward reads','2','1','0'] and ['Reverse reads','0','0','1']; 'By code, at or above 0.5: 5mC 1, 5hmC 1, 6mA 0, Other codes 0'; '2 of 3 called bases at or above 0.5'
it('the coverage detail says the cap stopped before a column at or after cut')    // modCalls 20, column 20,031
it('the read detail of m03 lists its entry and 4 calls with byte ranges')
//  'C+m. 4'; rows ['20,026','+','m','0.781 to 0.785'], ['insertion or clip','+','m','0.352 to 0.355'], ['insertion or clip','+','m','0.547 to 0.551'], ['20,053','+','m','0.234 to 0.238']
//  open it by keyboard: focus the track, ] until the live region names m03, then Enter
it('the read detail shows Not read for a bad read and none without ML')           // mo.bam: x1 'Not read: MN is 21 and SEQ holds 20 bases'; y1 Probability 'none'
it('the read detail notes the first 200 calls')     // stub BrowserWorker.prototype.detail once with the m03 record and mods of 200 calls, total 250: 'First 200 of 250 calls'
it('only pixels change across the 9 cutoffs')
//  for k 1..9 with modThreshold k/10: no new job; the subtitle text, d.layout.rows, the Drawn hidden count, the n of the ] live text
//  'item i of n', and per row of the 20,026 coverage table the sum of the first 2 counts and the No call count stay equal
it('no text of the mode says pass, fail or filter')
//  /\b(pass|passes|passed|fail|fails|failed|filter|filters|filtered)\b/i matches none of: the track's legend group, the readout at 20,026,
//  the Cutoff row, the Modification radios and the note, both detail sections, and the modsCut note
```

Docs test: the UI spec contains `Base modifications, cutoff 0.5` and `Base modifications, from MM and ML`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-mods.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL; no Base modifications sections.

- [ ] **Step 3: Implement** both sections and the 2 UI spec rows.

- [ ] **Step 4: Verify**

Run: the test files, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (report the gzip of `index.js`, `element.js` and `browser-worker.js`; an exit 1 that names rows is expected; leave `size-budget.json` alone).
Then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality` and `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:coverage`, so Knip findings (`Emit`, `ModView`, `ModDraw`, test helpers) and coverage gaps show before the rebase.
Expected: PASS; check exit 0; `check:quality` exit 0; coverage at or above 90 / 85 / 90 / 95.

- [ ] **Step 5: Commit**

```bash
git add src/browser/detail.ts src/browser/browser.ts docs/superpowers/specs/2026-12-06-genome-browser-ui.md tests/browser-mods.test.ts tests/docs-genome-browser.test.ts
git commit -m "Add the base modification sections of the coverage and read details"
```

### Task 14: Playwright spec

**Files:**
- Create: `tests/genome-browser-mods.spec.ts`

**Interfaces:**
- Consumes: the demo page `/examples/browser/` (`window.browserDemo.browser`), and the helpers `audit`, `settle`, `open`, `track`, `dialog` of `tests/genome-browser.spec.ts:1-32`, copied. The demo's chr1 is 200,000 bp, so chr1:20,001-20,120 exists; its bases differ from the fixture reference, which does not matter in the mode.

- [ ] **Step 1: Write the spec**, skipped under `AK_STATIC_PREVIEW` (P21):

```ts
test.skip(!!process.env.AK_STATIC_PREVIEW,'the fixture path needs the dev server');
test('base modifications: menu, cutoff, code, legend, readout, read detail and axe',async({page})=>{
  // open(page); addTrack({url:'/tests/fixtures/browser/mods/mods.bam',name:'Mods'}); setLocus('chr1:19,926-20,125'); settle(page,7)
  // open the Mods menu; Color by → Base modifications; settle
  // legend contains 5mC, 5hmC, 6mA, other modification, under the cutoff, and 'Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.'
  // Raise cutoff → field '0.6'; Lower cutoff twice → '0.4'; the note says 'Cutoff 0.4'
  // Modification → 5mC: the legend lists 5mC and under the cutoff, not 5hmC
  // audit(page) with the menu open
  // hover the strip at 20,026: x = the region ruler's box left + its width × 100.5/200 (the readout maps x through the ruler), y = the Mods body top + 51;
  // the tip ends with '5mC: 1 of 3 called bases at or above 0.4'
  // focus the Mods track, ], Enter: the detail holds 'Base modifications, from MM and ML' and 'C+m? 3'
});
```

- [ ] **Step 2: Run it**

Run: `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser-mods.spec.ts`
Expected: 2 passed (chromium, webkit). A failure here points at an earlier task; fix there, not in the spec.

- [ ] **Step 3: Commit**

```bash
git add tests/genome-browser-mods.spec.ts
git commit -m "Add the base modification browser test for Chromium and WebKit"
```

### Task 15: Similarity screen

**Files:**
- Create: `docs/source-similarity-results-browser-3b.json`
- Modify: `docs/source-similarity-audit.md` (a section `### Release 3b files (2026-12-17)` after the 2b section), `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: the final `src/browser/data/mods.ts`, `src/browser/draw/mods.ts`, `src/formats/tags.ts`; `scripts/similarity-audit.mjs`; `scripts/similarity-corpora-browser.json`; the 10 clones in `/Users/nuin/Projects/audit-corpora` (approved by the maintainer 2026-12-17).
- Produces: the reduced JSON in the shape of `docs/source-similarity-results-browser-2b.json`: `date`, `method` (`exactMinimumTokens` 20, `normalizedMinimumTokens` 40, `scope` naming the commit of `feat/genome-browser-r3b` and "local side only", `files3b` the 3 paths), `local` (`files`, `tokens`), and per corpus `name`, `url`, `revision`, `sourceDirs`, `files`, `tokens`, `byteIdenticalFiles` (a count), and `exact` and `normalized` each with `matches`, `longest`, `distinctLocalSpans` and `in3bFiles`, a list of `{span}` objects as `in2bFiles` holds them in the 2b file, each `span` a string `path:a-b` that falls in the 3 files.

- [ ] **Step 1:** Check `ls /Users/nuin/Projects/audit-corpora` lists `bam-js bbi-js bgzf-filehandle cram-js igv.js indexedfasta jbrowse-components pileup.js tabix-js twobit-js`. If any is missing, stop and report; do not clone. Never open a file in those folders.
- [ ] **Step 2:** From the worktree root run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json /private/tmp/sim-3b.json 20 40`. Expected: exit 0 and the full result file.
- [ ] **Step 3:** Write the reduced JSON from it, local spans only. Write the doc section: date, commit, the local side (files, tokens), the 3 files, the table of the 2b section (`| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |`, the 6 small corpora on one row), and one note per span in the 3 files: what the code does and why the match is structural, as the 2a notes do. With no span: `No span above the thresholds falls in the 3 files.`
- [ ] **Step 4: Write the test** after the 2b test (`:100-116`), against the JSON: 10 corpora; `byteIdenticalFiles` 0 for each; the table rows equal the JSON counts; every `in3bFiles` span is named in the doc; the doc names `source-similarity-results-browser-3b.json` and `(${files} files, ${tokens} tokens)`.

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; check exit 0.

- [ ] **Step 5: Commit**

```bash
git add docs/source-similarity-results-browser-3b.json docs/source-similarity-audit.md tests/docs-genome-browser.test.ts
git commit -m "Record the similarity screen of the base modification parser"
```

### Controller step: rebase onto master

Run by the controller after Task 15, once the prep PR and 3a have merged.

- `git -C /Users/nuin/Projects/alignment-kit-r3b fetch origin`, then `git rebase origin/master` there.
- Files 3a or 3c also edit (spec lines 72-74): `src/browser/msg.ts`, `msgs.ts`, `config.ts`, `types.ts`, `browser.ts`, `src/browser/style.css`, `tests/messages.test.ts`, `tests/docs-genome-browser.test.ts`, `docs/reference/genome-browser-guide.md`, the UI spec, `docs/reference/genome-browser.md`. Keep both sides' rows, keys, messages and tokens. Three of them are single lines that conflict at once: `TrackConfig` (`types.ts:7`) holds 3a's `category` and `metadata` beside the 3b fields; the `msgs.ts` import line and `MSG` hold 3a's `metaRead` and `metaLine` beside `modsCut` and `modsBad`; `BRO` (`tests/messages.test.ts:15`) holds the 4 samples. The CHANGELOG lines of Task 16 append under the ``### Added: `@nuin/genome-browser` `` heading 3a wrote.
- Then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm ci` if the lock changed, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`. The prep test change lets `## Unreleased` sit above the version heading.
- If 3a changed `--ak-bg`, `--ak-read-fwd` or `--ak-read-rev`, the Task 6 tests fail. Stop: the spec leaves new hex values to the same seeded search with the same gates, as a fix task.

### Task 16: Size rows, performance, CHANGELOG and gates

**Files:**
- Modify: `packages/genome-browser/size-budget.json`, `docs/performance.md` (the Size and Row cells of the table under `### Release 2c gates` in place, and a section `### Release 3b size rows` under `## Genome browser`, after the last release section and before `## Synteny atlas`), `CHANGELOG.md` (under `## Unreleased`), `tests/docs-genome-browser.test.ts`

**Interfaces:**
- Consumes: the rebased branch.
- Size command: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"`.

- [ ] **Step 1: Before figures.** Rows: `git show origin/master:packages/genome-browser/size-budget.json`. Sizes: the figures 3a recorded in `docs/performance.md`; when it recorded none, build `origin/master` in `/Users/nuin/Projects/alignment-kit-r3b-base` (`git worktree add`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm ci`, the size command), then remove that worktree.
- [ ] **Step 2: After figures and rows.** Run the size command at the head. A row under its size rises to the next KiB above it, `Math.floor(size/1024+1)*1024`, the rule prep and 3a use: no row goes down and no row passes its cap. Rows with room stay. A size above its cap triggers the stop rule. Expected, from the overview ledger less prep's `minifySyntax` saving of 1,206: `element.js` near 83,883 (85,089 less 1,206) and `browser-worker.js` near 34,075 (32,691 plus 1,384). Report the 3b delta on `element.js` (the head less the Step 1 size) against the measured 3,128.
- [ ] **Step 3: Performance section.** A table `| Entry | Row before | Row after | Size before | Size after | Cap |` for `index.js`, `react.js`, `svelte.js`, `vue.js`, `element.js`, `browser-worker.js`, `style.css`, `genome-browser.global.js`, and `formats.js` with cap `none`. One sentence names each raised row with its old and new value. Also update the Size and Row cells of the table under `### Release 2c gates` in place, as prep and 3a do, so its `Row in size-budget.json` column stays the live row.
- [ ] **Step 4: CHANGELOG** under `## Unreleased`, under the heading ``### Added: `@nuin/genome-browser` `` (the 0.8.0 form of `CHANGELOG.md:57`, where the package name sits in backticks). If `## Unreleased` is missing after the rebase, add it above the newest version heading (`## 0.8.0`, `:29`). Append to the heading 3a wrote; create it only when it is absent, and never add a second heading of one name: `colorBy: 'modifications'` for alignment tracks (the worker reads `MM` and `ML`, and the draft names `Mm` and `Ml`; each called base takes the color of its code; a 14 px strip shows the share at or above the cutoff); `modThreshold` (0.1 to 0.9, default 0.5) and `modCode` (`'m'`, `'h'`, `'a'` or `'other'`), which redraw without a fetch; the 2 detail sections; the 5 `--ak-mod-*` tokens; 4,000,000 calls per alignment fetch, divided among the regions.
- [ ] **Step 5: Tests** in the 3b describe:

```ts
it('records the release 3b size rows: size after <= row after <= the size-budget.json row <= cap')   // caps from packages/genome-browser/size-caps.json, as the 2c test at :133 reads them. Rows only rise, so the test stays true after 3c raises rows; an equality with size-budget.json would fail at 3c's merge.
it('lists the 3b lines under Unreleased')   // the Unreleased section contains `colorBy: 'modifications'`, `modThreshold`, `modCode` and `--ak-mod-m`, and no BAN word
```

Then `grep -rn` the docs for the old row values of the raised rows: none may remain outside the earlier release sections of `docs/performance.md`.
- [ ] **Step 6: Gates**, each at the branch head under Node 22.14.0:
  - `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality` (exit 0);
  - `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:coverage` at or above 90 / 85 / 90 / 95;
  - `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:browser`: Chromium all pass; WebKit all pass, or the RR-8 load timeout only;
  - First `grep -c 'process.env.AK_PORT' scripts/genome-browser-benchmark.mjs` prints 1 (3a's line). If it prints 0, change `port = 4191` to `port = +(process.env.AK_PORT || 4191)`, the exact text of 3a and 3c, so the later merges stay clean, and add `scripts/genome-browser-benchmark.mjs` to the Step 7 commit. Then `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`: 27 of 27 gates (22 of r2c, 5 of 3a). Then `git checkout docs/genome-browser-benchmark-results.json`: 3b adds no gate, and the tests read the frozen `-0.8.0.json` and `-3a.json` files of 3a, so the file stays as 3a committed it;
  - `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/package-tools.test.ts` (the tests-3 cap test, `every genome-browser budget row is at or under the maintainer cap`); `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` (exit 0); `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:package`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:datasets`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run sync:tokens -- --check`; `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build:demo`.
- [ ] **Step 7: Commit**

```bash
git add packages/genome-browser/size-budget.json docs/performance.md CHANGELOG.md tests/docs-genome-browser.test.ts
git commit -m "Record the release 3b size rows and CHANGELOG lines"
```

The PR body lists each raised row with its sizes, the gate results, and the 3 similarity counts.

## Spec coverage

| Spec item | Task |
|---|---|
| `tagArray`, the `B` array reader 3g reuses | 1 |
| Fixture: `mods.bam`, `mods-other.bam`, `mpileup.txt`, `columns.json`, `sam.sha256` | 2 |
| Reading MM and ML: tags, form, codes, matching, orientation, strand bit, `.` and `?`, empty entry, SEQ `*`, hard clips | 3 |
| Bad causes and `noML` | 3 |
| `ModCalls`, sort, `MOD_CALLS`, cap all or nothing, `cut`, window | 3 |
| `readData` with `mods`, share split, `transferList` | 4 |
| `readMods` and the read record in every color mode | 4 |
| Closure gate: no `parseMods` or `readCalls` in the 5 entries | 4 |
| `TrackConfig`, `ALLOWED`, `okCut`, `checkConfig`, `STATE_KEYS`, `cleanState`, `TrackView` | 5 |
| Docs: colorBy row, 2 option rows, guide `:489`, Session | 5 |
| Tokens, `Colors.mod`, 3:1 and distance 11 gates, UI spec token and color-vision rows, Appearance | 6 |
| `cutByte`, `modCols`, strands merged, best call, skipped as under | 7 |
| Strip layout, bars, empty columns, pooling, cut line, `m` hit, strip and hit under Coverage only | 8 |
| Read marks, no tiles, legend keys and labels, `drawGlyph`, Legend doc | 9 |
| `setOptions` load rule, `DRAWN`, readout, strip click, legend note, `g` text, Reads track paragraph | 10 |
| `modsCut`, `modsBad`, Errors doc | 11 |
| Menu: Color by label (5), Cutoff, Modification, note, menu docs | 5, 12 |
| Coverage and read detail sections, UI spec detail rows | 13 |
| The cutoff hides nothing; no pass, fail or filter words | 13 |
| Fetch counts | 10 |
| Playwright on Chromium and WebKit, axe | 14 |
| Similarity screen on the 3 files | 15 |
| Size rows, `docs/performance.md`, CHANGELOG, every acceptance gate, the tests-3 cap test | 16 |
| No benchmark gate, no `export.ts` change, no JBrowse change, no public parser export | not built (spec non-goals) |
