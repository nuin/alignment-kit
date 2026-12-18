# Genome browser release 3c implementation plan: multi-signal tracks

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a `signal` track with a `sources` list draws up to 64 BigWig or bedGraph files in one of 3 layouts. The release also builds the 6 shared pieces that 3d and 3e reuse: legend color keys, `Painter.pixels`, the pointer readout, the fetch gate, packed typed arrays and the `--ak-series-1..8` tokens.

**Architecture:** one branch `feat/genome-browser-r3c` in its own worktree, made from master `9f33f33`. Tasks 0 to 18 run in order in that worktree. Sources join in one composite reader in `src/browser/host.ts`. Their rows cross the worker boundary as one packed `Float32Array` with a `series` count. The controller rebases the branch onto master (prep, 3a and 3b merged) after Task 18. Task 19 then writes every line that depends on the merged state.

**Tech Stack:** TypeScript, esbuild, Tailwind v4 (static CSS), Vitest (jsdom, `worker: false`), Playwright (Chromium, WebKit), the headed Chromium benchmark. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-17-genome-browser-r3c-multi-signal-design.md` (approved 2026-12-17). The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` also binds. Where this plan and the spec differ, the Plan rulings below say why.

## Global Constraints

- Worktree: the 3c worktree on branch `feat/genome-browser-r3c`, made from master `9f33f33`; the controller gives its path. No other agent edits it while a task runs. Implementers never rebase, merge or push.
- Every `node`, `npm` or `npx` command runs with the prefix `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`. The default `node` is Node 26 and prints other gzip numbers.
- `AK_PORT=4194` for every Playwright run, dev server and benchmark of this lane. 3a and 3b build at the same time in other worktrees on other ports.
- Line numbers are at `9f33f33`. After a task edits a file, later tasks find code by function name.
- SIZE command, run by each task that adds code to an entry or the worker:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

- Baseline at `9f33f33` under Node 22.14.0: `element.js` 77,996, `index.js` 76,599, `browser-worker.js` 33,221, `style.css` 6,193, `formats.js` 22,179, `jbrowse.js` 5,254. The task report lists the 6 figures after the task.
- Before Task 19, no task edits `packages/genome-browser/size-budget.json`, `docs/performance.md`, `CHANGELOG.md` or `docs/genome-browser-benchmark-results.json`. `node scripts/check-size.mjs` exits 1 once `index.js` passes its row of 76,800; that is expected until Task 19.
- Stop rule for size: 3c may add at most 10,143 bytes to `element.js` (95,232 cap less the 85,089 the spec projects after 3a and 3b). When a task's SIZE figure for `element.js` passes 77,996 + 10,143 = 88,139, the task stops and reports the figure to the controller. Past 77,996 + 5,700 = 83,696 (the spec's high end), the report says so and the task goes on.
- Zero runtime dependencies. Nothing leaves the browser except fetches of URLs the caller passes. No value marks a source high, low, passed or failed: thresholds and ranges only choose colors.
- Clean room: never open igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source. Allowed: SAMv1, SAMtags, VCFv4.3, the UCSC bigWig and bedGraph pages, and the JBrowse 2 public config docs (`https://jbrowse.org/jb2/docs/config_guides/quantitative_track/`, `https://jbrowse.org/jb2/docs/config/multiwiggleadapter/`).
- A track without `sources` at 1 region keeps the DOM, pixels, events, fetches and state of `9f33f33`. The 2b and 2c 1-region tests pass unchanged.
- One predicate marks a multi-signal track: `t.sources` on its `ResolvedTrack` (2 or more sources). Code never tests `options.sources` for that.
- No edit to `src/tokens.json`, `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `src/genome/source.ts`.
- Every new message is a `Msg` (`{what,cause,fix}`) exported from `src/browser/msg.ts`, listed in `MSG` in `src/browser/msgs.ts`, with a `BRO` sample in `tests/messages.test.ts`. Its texts are fixed in Task 4.
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix; state goes in attributes.
- Each shared piece (pack, gate, `pixels`, `ColorKey`, `readout`) carries the spec's "contract for 3d and 3e" rules as a JSDoc block on its declaration, written by the task that builds it. 3d and 3e read the contract there, not in the spec.
- Test files that build a `File` or `Blob` (`tests/browser-multi-signal.test.ts` from Task 5 on) stub them as `tests/browser-frames.test.ts:4,10` does: `import {Blob as NodeBlob,File as NodeFile} from 'node:buffer'` and `vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile)` at module level, so a `File` reads through `slice().arrayBuffer()` in jsdom. Task 10's `unstubDom()` stubs them again after `vi.unstubAllGlobals()`.
- Writing rules for docs, messages and commits: the `BAD` regex of `tests/messages.test.ts:16` must not match. Short sentences, numbers and names. Commit messages name no AI tool or model.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Files where 3b wins at the rebase: `painter.ts:26` (`LegendKey`), `footer.ts:5` (`LABEL`), `track-view.ts:82-85` (`legend`), the data-token groups of `src/browser/style.css` and `LIGHT` in `colors.ts`. Edits there stay additive: new types and fields beside the old ones, no renames of 3b's targets. The one exception is the `legend` getter, which Task 12 turns into `legend(c)` as the spec says; the Rebase notes list what that changes in 3b's code and tests.
- Benchmark runs never overlap across lanes. The controller starts Task 18 Step 3 and Task 19 Step 2 only while 3a and 3b run no `npm run benchmark:genome-browser`, since the 16 ms gates measure the whole machine.

## Review Focus

1. A track without `sources` at 1 region gives the same canvas calls, fetch jobs and `getState()` as at `9f33f33`. Task 0 records them at the worktree base, and every later task runs that test.
2. The fetch gate holds at most 6 requests in flight per origin, serves waiters in order, and an aborted waiter leaves the queue without taking or freeing a slot. Task 3 tests all 3, and that 2 reads of one page on one reader take 1 slot.
3. The composite reader never sits in `shared` under a source's key. Closing it releases each source reader once, and a standalone track of source 1 keeps its reader open. Task 5 tests both.
4. When 1 of 10 sources fails, 9 rows draw, exactly 1 `error` event fires across 5 pans, the chip reads `1 source not loaded`, and `tv.err` stays unset. Task 11 tests it.
5. The heatmap maps each value to the ramp level of ruling P9, draws NaN and 0 at alpha 0, and passes `pixels` exactly n rows by the view width. Task 9 tests each; Task 10 tests the n px height floor that keeps every row at 1 px or more.

## Plan rulings (2026-12-17)

- P1: the 256 MiB pool hooks at `TabixOptions.progress.plan(n)`, called once in `TabixFile.mem()` (`src/formats/tabix-file.ts:47`). Why: the code stays in `host.ts` and the worker, and `formats.js` gains no bytes. Cost if wrong: `n` is the file size, so a gzip bedGraph without an index counts its compressed bytes and the pool undercounts by its gzip ratio.
- P2: the pool limit is `this.quota().bytes` at open, checked before adding, and each source counts at most once. Why: tests lower `quota()` (`host.ts:233`), and a `too-large` failure of `mem()` retries (`once()` keeps only format rejections). Cost if wrong: none at the default quota of 256 MiB.
- P3: a source reader shared with a standalone track takes the options of whichever opened it first: the gate and the pool hook of a composite, or none of a standalone track. Why: one reader per `[format,data,index,gzi,policy]` key (`host.ts:208-210`) has one `OpenOptions`. Cost if wrong: a standalone track sharing a source's file fetches through the gate, or that source takes no slot.
- P4: the composite key is `'multi\0'` plus the keys of its sources joined by `'\x01'`. Why: spec Data flow step 6. Cost if wrong: a standalone track of source 1 would join the composite.
- P5: `TrackInfo.lengths` of a composite is the union of source lengths; the first source wins per name. Why: contigs are the union in source order (spec), and `Assembly.load` reads lengths. Cost if wrong: a length that differs between sources follows source order.
- P6: a source whose format is not `bigwig` or `bedgraph` fails alone at open as `new BrowserTrackError('format',m.cause,m.fix)` with `m=sourceFormat(\`sources[${k}]\`,f)`. `ResolvedSource.format` becomes `format?:Format`, and `checkConfig` does not report it. Why: the source then flows through the partial-failure path, and the event reads `<track> source k (<name>): <cause>` without a nested name. Cost if wrong: one widened type.
- P7: `manySources` and `layoutForced` report through `checkConfig` at start only. `addTrack` drops sources past 64 without an event, as it skips other config checks today (`browser.ts:504`). Why: `addTrack` never runs `checkConfig`. Cost if wrong: a runtime caller is not told about the 65th source.
- P8: a `sources` list of length 1 resolves with options rewritten to the single shape. The source's `url`, `file`, `text`, `index` and `format` take the place of `sources`. `name` is the source name, else the track name, and `color` the source color, else the track color. Why: every reader of `options` then sees a plain track. Cost if wrong: a saved session holds `url` where the config held a 1-entry `sources` list.
- P9: ramp numerics. `v'=min(max(v,mn),mx)`; `t=v'>0?v'/mx:v'<0?v'/mn:0`; `q=ceil(t*32)`; alpha byte `round(q*255/32)`. `mn` and `mx` are the drawn range of the row. Why: tests assert exact bytes, and the spec fixes only 32 levels and the clamp. Cost if wrong: one level of rounding.
- P10: the default name of a source is its file leaf, else `text`. When a default name repeats, every source that has it gets ` (k)`, k its rank among them from 1. An explicit `name` never changes. Why: spec "k counted from 1". Cost if wrong: the first of 2 equal leaves reads `a.bw (1)`.
- P11: `styleOf(l,s)=s??(l==='overlay'?'line':'bars')` in `draw/signal.ts` is the one default of `style`; draw, legend and menu read it. Why: the overlay default is `line` (spec). Cost if wrong: none.
- P12: `valText(x)` in `draw/signal.ts` gives `no data` for NaN, else `String(+x.toPrecision(3))`; the tip and the Enter text both use it. `draw/util.ts` gains `plate()`, which `scaleLabel` calls. Why: `num` exists twice (`dom.ts:40` thousands, `draw/util.ts:10` precision). Cost if wrong: none.
- P13: a `ColorKey` renders as `span[data-tag]` with `data-mark`, so `tests/browser-tags.test.ts:175` keeps passing. `LegendKey` and `LABEL` stay as they are. Why: 3b wins at those lines. Cost if wrong: one attribute name.
- P14: `Retry failed sources` calls `open(tv)` (`browser.ts:493`). `retry(tv)` (`browser.ts:502`) only fetches again when `tv.info` is set, so it never reopens a partly failed track. `open` clears the set of failures already reported. Cost if wrong: none.
- P15: a source failure fires its `error` event once per open: `TrackView.said` holds the source indexes reported. Why: spec "stays silent until the track reopens". Cost if wrong: none.
- P16: the sources chip sits at the top right of the track body. When the last column shows a truncation note, the chip moves 28 px down. Why: spec leaves the place to the builder. Cost if wrong: layout only.
- P17: the readout row under the pointer above 12 sources is `min(n-1,floor(y*n/h))`. Why: rows span `floor(k*H/n)` to `floor((k+1)*H/n)`. Cost if wrong: an off-by-one at a row edge.
- P18: `scripts/genome-browser-benchmark.mjs:11` changes `port = 4191` to `port = +(process.env.AK_PORT || 4191)`, spaces included, the exact text of 3a's R20 and of the file's style. Why: 3 worktrees build at once and the port is fixed today, and an identical line merges at the rebase with no conflict. Cost if wrong: a 1-line conflict with 3a at the rebase.
- P19: the benchmark server strips the query (`genome-browser-benchmark.mjs:93`), so `signal.bw?k=i` answers Range requests. The scenarios use 50 and 12 distinct URLs. Cost if wrong: the gate and the page cache see 1 URL.
- P20: before Task 19, a task that runs the benchmark records its figures in the report and restores `docs/genome-browser-benchmark-results.json` with `git checkout`. Why: `tests/docs-genome-browser.test.ts:130` asserts 22 passing gates in that file. Cost if wrong: none.
- P21: `ORD.trk` (`jbrowse.ts:174`) becomes `['id','name','type','sources','layout','scale','format','url','index']` in this lane. The controller adds 3a's `category` and `metadata` at the rebase. Cost if wrong: a 1-line conflict.
- P22: an imported multi track keeps its `displays` skip line, since height and color still do not map. Cost if wrong: one skip line too many.
- P23: Task 19 appends under the `## Unreleased` heading that the prep PR adds, and adds the heading only if none exists. Cost if wrong: none.
- P24: `sourcesMissing` shows as `line(m)` in the note of the local row. Cost if wrong: text only.
- P25: a track with 2 or more sources and no `name` is named `<source 1 name> and <n-1> more`. Why: the spec gives no default, and source 1's name alone would repeat in the legend. Cost if wrong: text only.
- P26: the host keeps no failure state: a source query failure holds for its window only (spec Data flow, fetch step 7). The view keeps the source in `tv.bad` from its first failure until the track reopens, and `tv.said` silences repeat events. Why: one chip and legend state per open, as P15. Cost if wrong: a source that recovers draws its row in later windows while its chip and legend still say not loaded.

## Order and models

| Order | Task | Implementer and reviewer |
|---|---|---|
| 0 | 1-region baseline of `9f33f33` | Sonnet |
| 1 | Series tokens and `Colors.series` (shared piece 6) | Sonnet |
| 2 | Packed arrays and the signal data types (shared piece 5) | Sonnet |
| 3 | Fetch gate (shared piece 4) | Sonnet |
| 4 | Config shapes, `place()` rules and the 5 messages | Sonnet |
| 5 | Composite reader in the host | Sonnet |
| 6 | Per-source budget, the bedGraph pool and the gate in the host | Sonnet |
| 7 | `Painter.pixels` and the SVG cap (shared piece 2) | Sonnet |
| 8 | Overlay and stacked drawing | Sonnet |
| 9 | Heatmap and its ramp | Sonnet |
| 10 | Scale, series and heights in the track view | Sonnet |
| 11 | Partial failure: events, chip and label | Sonnet |
| 12 | Legend color keys (shared piece 1) | Sonnet |
| 13 | Pointer readout and the Enter text (shared piece 3) | Sonnet |
| 14 | Track menu rows | Sonnet |
| 15 | Session, local sources and reopen | Sonnet |
| 16 | Export label column | Sonnet |
| 17 | JBrowse import and CLI check | Sonnet |
| 18 | Benchmark gates and Playwright specs | Sonnet |
| rebase | Controller rebases onto master (prep, 3a, 3b) | controller |
| 19 | Size rows, performance, changelog, counts and gates | Sonnet |
| final | Whole-branch review | Opus |

## Rebase notes for the controller

- Conflicts expected in the files spec lines 85 to 92 list. 3b wins at `painter.ts:26`, `footer.ts:5`, `track-view.ts:82-85`, the data tokens of `style.css` and `LIGHT`. Put 3b's keys into the `legend(c)` method of Task 12, and its tokens beside the series tokens.
- `DRAWN` (`browser.ts:45`) holds 3b's `modThreshold` and `modCode` beside `layout` and `scale`.
- `ORD.trk` becomes `['id','name','type','sources','layout','scale','format','url','index','category','metadata']` (spec line 611).
- The selector rebuild check of 3a also takes the joined `note` texts of the local rows (spec line 584).
- `check.ts`: 3a's `trackMeta` and 3c's source loop sit 2 lines apart (spec line 623).
- The guide import block ends `wrote skipped.json (2 tracks, 20 skipped parts)` after both removals (spec line 616). 3a and Task 17 both turn `22` into `21` on that line, so git merges it with no conflict and a wrong count. Set `20` by hand; Task 19 Step 0 checks it.
- The gate count reads 29 (spec line 693). Task 19 writes it in its own test and leaves the 2c and 3a tests alone (Task 19 Step 2).
- `STATE_KEYS` (`session.ts:9`) is one line that 3b and Task 15 both extend. Merged, it ends `'frames','modThreshold','modCode','layout','scale'`.
- `ALLOWED` (`config.ts:89`) is pinned with `toEqual` at `tests/browser-reads.test.ts:763`, which 3b and Task 4 both edit. Merged pin: `{colorBy:['strand','firstOfPair','mapq','pairs','tag','modifications'],junctions:['on','off'],groupBy:['tag'],sortBy:['base','strand','mapq'],groupKind:['ins','del'],modCode:['m','h','a','other'],layout:['overlay','stacked','heatmap'],scale:['shared','each']}`. The `colorBy` message line under it stays as 3b wrote it.
- The 0.7.0 test of `tests/browser-session.test.ts` builds `live` from every `ALLOWED` entry (`:475`). 3b (its P22) and Task 4 each leave their own keys out of that line. Merged: `live` leaves out colorBy `'modifications'` and every `modCode`, `layout` and `scale` entry, and both lines that assert `clean070` drops those keys stay.
- `Painter.pixels` (Task 7) is a required member. 3b adds 2 test files with a copied `class Rec implements Painter`: `tests/browser-mods-draw.test.ts` and `tests/browser-mods.test.ts`. Run `grep -ln 'implements Painter' tests` and give each painter that lacks it `pixels(){}`, or `npm run check` fails.
- `legend`: 3b's branch for `colorBy: 'modifications'` (the mod keys, `mod-low`, no `single`, and its Coverage only list) moves into the `legend(c)` method unchanged. 3b's tests that read the getter (`grep -n '\.legend\b' tests/browser-mods*.test.ts`) call `legend(LIGHT)`, with `typeof k==='string'` before a string method, as Task 12 does at `tests/browser-junctions.test.ts:322`.
- `paint` (`browser.ts:394`) is one line that 3b and Task 12 both rewrite. Merged: `keys` is `[...t.legend(this.colors),...tagKey(...).map(v=>({...v,mark:'box'}))]` with no `values`, the group is pushed when `keys.length` is above 0, and the `note` expression stays as 3b wrote it (the no-sequence note and `modsNote` joined with `. `).
- `point` (`browser.ts:260-273`): keep 3b's `n` line, whose coverage test reaches 58 px when the data holds `mods` and whose text appends `; ` and `modsText`. Task 13's `div[data-read]` joins the cursor tuple after `n`, and its fill runs after 3b's line.
- `TrackView.setTruncated`: the merged signature is `setTruncated(n?,zoomIn?,i=0,box?,m?:Msg)` with 3b's 3 branches (records note, `modsCut` note, removal). `this.setSources()` runs on every return path, and the chip's `style.top` of `32px` (P16) applies when the last column shows either note. The constructor's option line keeps 3b's `modThreshold` and `modCode` deletes beside Task 10's `layout` and `scale` deletes and heights.
- `tests/browser-fixtures.test.ts:39` lists the files of `tests/fixtures/browser/jbrowse`. 3a adds `folders.json` and Task 17 adds `multi.json`. Merged: `['baseuri.json','folders.json','full.json','multi.json','session.json','shorthand.json','skips.json','suffix.json','two-assemblies.json']`.
- `docs/reference/genome-browser-cli.md:128`: the `--config` list names `cytobands`, then 3a's `trackMeta`, then the URLs of `sources`.
- `jbrowse.ts`: 3a's `category` and `metadata` copy runs on every imported track, the signal track of Task 17's multi branch included, so a `multi` track with a `category` keeps it.
- `tests/cli-check.test.ts`: 3a and Task 17 both add routes to `beforeAll` after the `/h/browser.json` route (`:52`) and a `--config` test after `:139`. Keep both: 3a's `/h/tracks.tsv` and `/h/meta.json` lines first, then `/h/s1.bw`, `/h/s2.bw` and `/h/multi.json`; 3a's `trackMeta` test, then `--config probes the url of each source`.
- `tests/docs-genome-browser.test.ts`: 3a adds a 3a gate test and edits the `:213` list, 3b appends its describe at the end of the file, and Task 1 appends `describe('genome browser release 3c docs')` there too. Keep all of them, with the 3b describe before the 3c one.
- `scripts/genome-browser-benchmark.mjs`: 3a adds 5 `GATES` keys at `:14`, scenarios in `scenarios()` (`:162-229`) and 5 gate lines in `:291-317`; Task 18 adds `multi50` and `multi12` after `regions8` and 2 gate lines after `:311`. Keep both sets: 3a's scenarios and gate lines first, then the 2 of Task 18, for 29 gates.
- `TrackConfig` is the one 786-character line `src/browser/types.ts:7`. 3a adds `category` and `metadata`, 3b adds `'modifications'` to `colorBy` plus `modThreshold` and `modCode`, and Task 4 adds `sources`, `layout` and `scale`. The merged line holds all 7 changes. The track loop of `checkConfig` (`config.ts:127-138`) keeps 3b's `modThreshold` and `modCode` checks beside the `sources`, `layout` and `scale` rows of Task 4.
- `SKIP` in `jbrowse.ts`: 3a adds a `metadata` reason and Task 17 drops `MultiQuantitativeTrack` from `TYPES` (`:5`). Both stay.
- `msgs.ts` (its import line and `MSG`) and `BRO` (`tests/messages.test.ts:15`) are one line each. Merged: 3a's `metaRead` and `metaLine`, 3b's `modsCut` and `modsBad`, and the 5 of Task 4.
- `tests/fixtures/browser/one-region.json` holds the 1-region record of `9f33f33`, and 3a or 3b may change canvas calls or state for its config. Re-record it on master at the rebase point, never on the 3c head: `UPDATE_BASELINE=1 npx vitest run tests/browser-one-region.test.ts` in a checkout of master with the test file copied in. Then run the test on the rebased head; it must pass.

---

### Task 0: 1-region baseline of `9f33f33`

**Files:**
- Create: `tests/browser-one-region.test.ts`, `tests/fixtures/browser/one-region.json`

**Interfaces:**
- Produces: a test that every later task runs. It fails when a config without `sources` at 1 region draws, fetches or saves state differently from `9f33f33`.

- [ ] **Step 1: Write the test** (`// @vitest-environment jsdom`). Copy the `Blob`/`File` stubs, `files` map, `fetch` stub and `clientWidth` mock of `tests/browser-frames.test.ts:10-31`, and `frame` and `until` from `:63-64`. Replace the `getContext` mock with a recorder: `mockImplementation(function(this:HTMLCanvasElement){...})` returns a `Proxy` whose function calls push `[i,name,...args]` and whose sets push `[i,'=',prop,value]`. Here `i` is the canvas's index in creation order (a `WeakMap`), and numbers round to 3 decimals. `measureText` returns `{width:s.length*6}`. Spy on `TrackHost.prototype.fetch` (`src/browser/host.ts`) and record each job as `{track,contig,start,end,bpPerPx}`.

```ts
const CFG={worker:false,assembly:{sequence:H+'ref.2bit'},tracks:[{url:H+'genes.gff3.gz',name:'Genes'},{url:H+'reads.bam',name:'Sample A'},{url:H+'signal.bw',name:'ATAC'},{url:H+'variants.vcf',name:'Variants'}],locus:'chr1:5,001-6,000'};
it('a config without sources draws, fetches and saves state as at 9f33f33',async()=>{
  /* createBrowser(el,CFG) at width 870; until every [data-sub] lacks 'oading' and no [role=progressbar]; await 2 frames;
     then empty the call list, call (b as any).refresh(), await 2 frames, so the record holds one settled paint;
     const now={calls,jobs:jobs sorted by track then start,state:b.getState()};
     if(process.env.UPDATE_BASELINE)writeFileSync(F,JSON.stringify(now));
     expect(now).toEqual(JSON.parse(readFileSync(F,'utf8'))); */
});
```

- [ ] **Step 2: Write the baseline at the worktree base**

Run: `UPDATE_BASELINE=1 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-one-region.test.ts`, then the same without `UPDATE_BASELINE` 3 times.
Expected: PASS each time, so the record does not depend on timing. `git log -1 --format=%h` prints `9f33f33` or a docs commit on it; `git diff --stat 9f33f33 -- src` prints nothing. If the file passes 2 MB, store the SHA-256 of each canvas's call list in place of the calls.

- [ ] **Step 3: Commit**

```bash
git add tests/browser-one-region.test.ts tests/fixtures/browser/one-region.json
git commit -m "Record the 1-region draw calls, fetch jobs and state of the genome browser before release 3c"
```

### Task 1: Series tokens and `Colors.series` (shared piece 6)

**Files:**
- Modify: `src/browser/style.css` (data-token groups: light `:63-73`, dark `:89-98`, auto `:109-118`)
- Modify: `src/browser/colors.ts` (`Colors` `:13`, `LIGHT` `:15-19`, `readColors` `:21-30`)
- Modify: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (token table of section 1, after the `--ak-signal-neg` row at `:61`)
- Modify: `docs/reference/genome-browser.md` (Appearance, after the band-token paragraph at `:368`)
- Modify: `tests/docs-genome-browser.test.ts` (a new `describe('genome browser release 3c docs')` at the end of the file; 3a rewrites the one-line UI spec list at `:213` and 3b adds its own describe at the end, so this release leaves `:213` alone)
- Create: `tests/browser-series-tokens.test.ts`

**Interfaces:**
- Produces: `Colors.series:string[]`, 8 resolved colors from `--ak-series-1` to `--ak-series-8`. `LIGHT.series` is the light list below. Tasks 8 to 13 read `c.series[k%8]`.

| Token | Light | Dark |
|---|---|---|
| `--ak-series-1` | `#167f8c` | `#45c4cf` |
| `--ak-series-2` | `#15068a` | `#5761ff` |
| `--ak-series-3` | `#ed5f18` | `#db2a3d` |
| `--ak-series-4` | `#7b2bcf` | `#7b6e8d` |
| `--ak-series-5` | `#7581e6` | `#d9daff` |
| `--ak-series-6` | `#53446e` | `#a183ea` |
| `--ak-series-7` | `#0a5e14` | `#6fb511` |
| `--ak-series-8` | `#482204` | `#d6a58a` |

- [ ] **Step 1: Write the failing tests** in `tests/browser-series-tokens.test.ts` (`// @vitest-environment jsdom` on line 1, since the second test reads a `div`). Copy `hex`, `lum` and `ratio` from `tests/browser-pairs.test.ts:284-286`, the `css`, `get`, `dark` and `auto` lines from `:289-290`, and `SIM`, `lin`, `lab` and `least` from `:312-318` as they are. `get` reads `src/browser/style.css` through `readFileSync`, so no stylesheet import is needed.

```ts
const L=['#167f8c','#15068a','#ed5f18','#7b2bcf','#7581e6','#53446e','#0a5e14','#482204'],D=['#45c4cf','#5761ff','#db2a3d','#7b6e8d','#d9daff','#a183ea','#6fb511','#d6a58a'],K=[1,2,3,4,5,6,7,8];
it('the 8 series tokens hold the spec values in light, dark and auto, and series 1 is signal-pos',()=>{
  expect(K.map(k=>get('series-'+k,0))).toEqual(L);expect(K.map(k=>get('series-'+k,dark))).toEqual(D);expect(K.map(k=>get('series-'+k,auto))).toEqual(D);
  for(const f of [0,dark,auto])expect(get('series-1',f)).toBe(get('signal-pos',f));
});
it('LIGHT.series equals the light block and readColors reads --ak-series-k',()=>{
  expect(LIGHT.series).toEqual(L);
  const el=document.createElement('div');el.style.setProperty('--ak-series-3','#000001');expect(readColors(el).series).toEqual([...L.slice(0,2),'#000001',...L.slice(3)]);
});
it('each series token is 3:1 or more on bg and on panel of its theme',()=>{
  for(const f of [0,dark])for(const k of K)for(const b of ['bg','panel'])expect(ratio(get('series-'+k,f),get(b,f)),`series-${k} on ${b} from ${f}`).toBeGreaterThanOrEqual(3);
});
it('the series colors keep the measured distances in normal, deuteranopia and protanopia vision',()=>{
  expect(SIM.map(M=>least(['#6583b4','#b0764f'],M))).toEqual([16.9,16.4,14.9]);
  expect(SIM.map(M=>least(L.slice(0,2),M))).toEqual([30,25.4,26.6]);expect(SIM.map(M=>least(L.slice(0,4),M))).toEqual([23.2,15.2,14.8]);expect(SIM.map(M=>least(L,M))).toEqual([16.9,11.7,11.9]);
  expect(SIM.map(M=>least(D.slice(0,2),M))).toEqual([28.1,24.9,26.4]);expect(SIM.map(M=>least(D.slice(0,4),M))).toEqual([19,14,12.7]);expect(SIM.map(M=>least(D,M))).toEqual([14.7,9.8,9.8]);
});
```

The second test needs jsdom: put `// @vitest-environment jsdom` on line 1. At the end of `tests/docs-genome-browser.test.ts`, add `describe('genome browser release 3c docs')` with one test that reads `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` and expects `'| \`--ak-series-1\` |'` and `'| \`--ak-series-8\` |'` in it. Later 3c docs assertions go in this describe too.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-series-tokens.test.ts tests/docs-genome-browser.test.ts`
Expected: FAIL. `get('series-1',0)` finds no match, `LIGHT.series` is undefined, and the UI spec lacks the 2 rows.

- [ ] **Step 3: Implement**
  - `style.css`: one line `--ak-series-1:#167f8c;...;--ak-series-8:#482204;` after the `--ak-signal-pos` line of each data group, light values in the light group, dark values in the dark and auto groups.
  - `colors.ts`: `series:string[]` in `Colors`, `series:[...]` in `LIGHT`, and `series:L.series.map((d,k)=>g('series-'+(k+1),d))` in `readColors`.
  - UI spec: 8 rows after `--ak-signal-neg`, in the table format: token, light, dark, use `Source k of a multi-signal track`, then the ratio on bg of each theme from the third test (light series 1 reads `4.72 on bg`, dark `7.59 on bg`).
  - Reference Appearance: one paragraph. The 8 tokens `--ak-series-1` to `--ak-series-8` color the sources of a multi-signal track. They sit in the data-token groups, are not in `src/tokens.json`, and series 1 equals `--ak-signal-pos`. From source 9 on the colors repeat and names tell sources apart. A table of the 8 tokens with their light and dark values follows the paragraph, as the spec's token table gives them.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-series-tokens.test.ts tests/docs-genome-browser.test.ts tests/browser-pairs.test.ts tests/browser-one-region.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run sync:tokens -- --check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; `sync:tokens --check` exits 0. Then run the SIZE command; `style.css` grows by about 120 bytes. Record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/style.css src/browser/colors.ts docs/superpowers/specs/2026-12-06-genome-browser-ui.md docs/reference/genome-browser.md tests/browser-series-tokens.test.ts tests/docs-genome-browser.test.ts
git commit -m "Add the 8 series tokens of multi-signal tracks with their contrast and color-vision tests"
```

### Task 2: Packed arrays and the signal data types (shared piece 5)

**Files:**
- Create: `src/browser/data/pack.ts`
- Modify: `src/browser/data/types.ts` (`SignalData` `:32`), `src/browser/host-util.ts` (`TrackInfo` `:12`)
- Create: `tests/browser-multi-signal.test.ts`

**Interfaces:**
- Produces, in `src/browser/data/pack.ts`:

```ts
export type Flat=Float32Array|Float64Array|Int32Array|Uint32Array|Uint16Array|Uint8Array;
/** n rows of equal length in one buffer, row k at [k*len,(k+1)*len). */
export function pack<T extends Flat>(rows:T[],make:(n:number)=>T):T;
/** Row k of a packed array of `rows` rows, as a view. No copy. */
export function rowOf<T extends Flat>(a:T,rows:number,k:number):T;
```

- Produces, in `src/browser/data/types.ts` (`ErrorCode` from `../../formats/errors`):

```ts
export interface SourceFail{i:number;code:ErrorCode;message:string;fix:string}
export interface SignalData extends Span{type:'signal';how:'mean'|'max'|'min';values:Float32Array;
  /** Rows packed in `values`: source k at [k*w,(k+1)*w), w=values.length/series. Absent means 1. */
  series?:number;
  /** Sources whose query failed in this window. Their rows are NaN. */
  bad?:SourceFail[]}
```

- Produces: `TrackInfo` gains `bad?:SourceFail[]` (the sources whose open failed; `i` is the 0-based source index).
- `pack` throws a `RangeError` when the rows differ in length. `rowOf` returns `a.subarray(k*w,(k+1)*w)` with `w=a.length/rows`.

- [ ] **Step 1: Write the failing tests** in a new `tests/browser-multi-signal.test.ts` (line 1 `// @vitest-environment jsdom`), under `describe('pack')`:

```ts
it('pack and rowOf round trip Float32Array and Uint8Array rows',()=>{
  const f=[Float32Array.of(1,2,3),Float32Array.of(4,5,6)],p=pack(f,n=>new Float32Array(n));
  expect([...p]).toEqual([1,2,3,4,5,6]);expect([...rowOf(p,2,1)]).toEqual([4,5,6]);expect(rowOf(p,2,1).buffer).toBe(p.buffer);
  const u=pack([Uint8Array.of(7),Uint8Array.of(8),Uint8Array.of(9)],n=>new Uint8Array(n));expect([...rowOf(u,3,2)]).toEqual([9]);
  expect(()=>pack([Float32Array.of(1),Float32Array.of(1,2)],n=>new Float32Array(n))).toThrow(RangeError);
});
it('transferList returns the one buffer of a packed signal result',()=>{
  const v=pack([new Float32Array(4),new Float32Array(4)],n=>new Float32Array(n));
  expect(transferList({type:'signal',start:0,end:4,truncated:false,how:'mean',values:v,series:2})).toEqual([v.buffer]);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts`
Expected: FAIL, `../src/browser/data/pack` does not exist.

- [ ] **Step 3: Implement** `pack.ts` (allocate `make(rows.length*len)`, `set` each row at `k*len`), the 2 type changes, and nothing in `transferList` (`host-util.ts:30-38` already sends a whole-buffer array).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts tests/browser-one-region.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. No entry changes size, since nothing imports `pack.ts` yet.

- [ ] **Step 5: Commit**

```bash
git add src/browser/data/pack.ts src/browser/data/types.ts src/browser/host-util.ts tests/browser-multi-signal.test.ts
git commit -m "Add packed typed arrays and the series and failure fields of signal data"
```

### Task 3: Fetch gate (shared piece 4)

**Files:**
- Create: `src/formats/gate.ts`
- Modify: `src/formats/limits.ts` (add `FETCH_MAX`), `src/formats/source.ts` (`OpenOptions` `:10`, `fetchRun` `:42-64`, `start` `:65-71`), `src/formats.ts:21` (type export)
- Modify: `docs/reference/genome-browser.md` (Readers `:409`: `FetchGate` in `formats.js`; Limits `:183`: 6 requests per origin)
- Create: `tests/formats-gate.test.ts`

**Interfaces:**
- Produces:

```ts
// src/formats/limits.ts
/** HTTP requests in flight per origin, per browser. */
export const FETCH_MAX=6;
// src/formats/source.ts
export interface FetchGate{take(origin:string,signal?:AbortSignal):Promise<()=>void>}
export interface OpenOptions{policy?:FetchPolicy;pages?:PageCache;blocks?:BlockCache;gate?:FetchGate}
// src/formats/gate.ts, imported by host.ts only (Task 6)
export class Gate implements FetchGate{constructor(max?:number);take(origin:string,signal?:AbortSignal):Promise<()=>void>}
```

- Rules: `take` resolves at once while fewer than `max` slots of that origin are held, else queues FIFO per origin. The function it resolves frees the slot once; a second call does nothing. A waiter whose signal aborts leaves the queue and rejects with `abortError()` (`src/formats/errors.ts`). A signal already aborted rejects at once.
- `fetchRun` awaits `o.gate?.take(originOf(url)??url,signal)` before the `fetch` at `source.ts:45`, and frees in `finally` after the body is read or fails. `signal` is the run signal `ctrl.signal` (`source.ts:66`). The in-flight dedup of `start` sits outside the gate, so 2 readers of one run take 1 slot.
- `src/formats.ts:21` exports `FetchGate` as a type beside `OpenOptions`.

- [ ] **Step 1: Write the failing tests** in `tests/formats-gate.test.ts` (node). Stub `fetch` with a function that records each URL and returns a promise held in a list; a helper `ok(i)` resolves call `i` with a 206 of the range asked.

```ts
it('holds at most 6 requests in flight per origin and serves the queue in order',async()=>{/* 8 reads of 8 distinct pages of https://a.test/f.bw through one open(url,{gate:new Gate()}); expect 6 fetch calls; ok(0); await a tick; expect 7 calls, the 7th for the page asked 7th */});
it('2 origins run 6 each',async()=>{/* 7 reads on https://a.test, 7 on https://b.test; expect 12 calls */});
it('an aborted waiter leaves the queue and rejects as an abort',async()=>{/* 6 held, a 7th and 8th wait; abort the 7th's signal; expect it to reject with name AbortError; ok(0); expect the next call to be the 8th's page */});
it('2 reads of one page on one reader take 1 slot',async()=>{/* 2 reads of the same page at once on one reader; expect 1 fetch call and gate slots 1 */});
it('the slot frees after the body is read or fails',async()=>{/* a 404 answer frees its slot: the 7th waiter starts */});
it('an open without a gate takes no slot',async()=>{/* 8 reads without gate: 8 fetch calls at once */});
it('a File or text input with a gate makes no request and takes no slot',async()=>{/* g=new Gate(1); hold its 1 slot; open(new File(['abc'],'a.bed'),{gate:g}).read(0,3) and open(new TextEncoder().encode('abc'),{gate:g}).read(0,3) both resolve */});
it('Gate frees a slot once when its release runs twice',async()=>{const g=new Gate(1),r=await g.take('o');r();r();await g.take('o');let n=0;void g.take('o').then(()=>n++);await Promise.resolve();expect(n).toBe(0);});
```

Write each body in full. Read pages with `open(url,o).read(i*65536,i*65536+10)`, so each read is one page and one run.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-gate.test.ts`
Expected: FAIL, `../src/formats/gate` does not exist.

- [ ] **Step 3: Implement** `Gate` (a `Map<string,{n:number;q:(()=>void)[]}>`), `FETCH_MAX`, the type, and the await and `finally` in `fetchRun`. Docs: the Readers section names `FetchGate` as a type of `formats.js`; Limits gains `6 HTTP requests in flight per origin for tracks with sources`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-gate.test.ts tests/formats-*.test.ts tests/browser-one-region.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command: `formats.js` and `element.js` grow by about 40 bytes each, the worker by about 40. Record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/formats/gate.ts src/formats/limits.ts src/formats/source.ts src/formats.ts docs/reference/genome-browser.md tests/formats-gate.test.ts
git commit -m "Add a per-origin fetch gate of 6 requests that a reader opened with one awaits"
```

### Task 4: Config shapes, `place()` rules and the 5 messages

**Files:**
- Modify: `src/browser/types.ts` (`TrackConfig` `:7`, `ResolvedTrack` `:30`), `src/genome-browser.ts:6`
- Modify: `src/browser/config.ts` (`keyOf` `:29`, `place` `:30-42`, `ALLOWED` `:89`, `HL_MAX` `:101`, `checkConfig` `:111-148`)
- Modify: `src/browser/draw/signal.ts` (add the layout constants and 2 functions)
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts`, `tests/messages.test.ts` (`BRO` `:15`)
- Modify: `docs/reference/genome-browser.md` (Tracks table Signal row `:104`, Display options `:109-123`, Limits `:183`)
- Modify: `tests/browser-reads.test.ts:763` (the `toEqual` pin of `ALLOWED`) and `tests/browser-session.test.ts:475` (the 0.7.0 `live` list). `ENUM` (`session.ts:12`) spreads `ALLOWED`, so from this task `cleanState` keeps `layout` and `scale` while the pinned `clean070` drops them, and the 0.7.0 test fails unless `live` leaves both keys out.
- Test: `tests/browser-multi-signal.test.ts` (`describe('config')`)

**Interfaces:**
- Produces, in `src/browser/types.ts`; `src/genome-browser.ts:6` adds `SourceConfig` and `SignalLayout` to its type exports:

```ts
/** One file of a multi-signal track: exactly one of url, file or text. */
export interface SourceConfig{url?:string;file?:File;text?:string;index?:string|File;format?:'bigwig'|'bedgraph';name?:string;color?:string;local?:string}
export type SignalLayout='overlay'|'stacked'|'heatmap';
// TrackConfig gains:
sources?:SourceConfig[];layout?:SignalLayout;scale?:'shared'|'each';
export interface ResolvedSource{data:Input;index?:Input;format?:Format;name:string;color?:string;indexTried:string[]}
// ResolvedTrack gains:
sources?:ResolvedSource[];
```

- Produces, in `src/browser/draw/signal.ts`:

```ts
export const OVERLAY_MAX=4,STACK_MAX=12;
export const layoutOf=(n:number,l?:SignalLayout):SignalLayout=>n>STACK_MAX?'heatmap':l??(n<=OVERLAY_MAX?'overlay':'stacked');
export const scaleOf=(l:SignalLayout,s?:'shared'|'each'):'shared'|'each'=>s??(l==='stacked'?'each':'shared');
```

- Produces, in `src/browser/config.ts`: `export const SRC_MAX=64` beside `HL_MAX`; `ALLOWED` gains `layout:['overlay','stacked','heatmap']` and `scale:['shared','each']`.
- Produces, in `src/browser/msg.ts`, these 5 exports with these exact texts. `msgs.ts` lists them in `MSG`. Each passes the `check` of `tests/messages.test.ts:20-25`; the texts were run through it on 2026-12-17.

```ts
const SRC="sources: [{ url: 'https://data.example.org/a.bw' }, { url: 'https://data.example.org/b.bw' }]";
export const manySources=(path:string,n:number):Msg=>({what:path,cause:`the list has ${n} sources and the first 64 load`,fix:`Split the files over tracks of at most 64 sources each:\ntracks: [{ name: 'Set 1', ${SRC} }, { name: 'Set 2', sources: [...] }]`});
export const sourceFormat=(path:string,f:string):Msg=>({what:path,cause:`${f} is not a signal format, so this source does not load`,fix:"Give a BigWig or bedGraph file, or set the format of the source:\nsources: [{ url: 'https://data.example.org/a.bedgraph.gz', format: 'bedgraph' }]"});
export const layoutForced=(path:string,l:string,n:number):Msg=>({what:path,cause:`${show(l)} draws at most 12 sources and this track has ${n}, so it draws heatmap`,fix:"Remove layout, or set it to heatmap:\nlayout: 'heatmap'"});
export const sourceFailed=(track:string,k:number,name:string,m:{message:string;fix:string}):Msg=>({what:`${track} source ${k} (${name})`,cause:m.message,fix:m.fix});
export const sourcesMissing=(track:string,names:string[]):Msg=>({what:'Choose file',cause:`the pick lacks ${names.slice(0,3).join(', ')}${names.length>3?` and ${names.length-3} more`:''}, which ${track} needs`,fix:`Choose every file of the track at once, as the session names them:\nsources: [${names.slice(0,3).map(n=>`{ local: ${JSON.stringify(n)} }`).join(', ')}${names.length>3?', ...':''}]`});
```

- `BRO` samples: `manySources:[['tracks[0].sources',65],'tracks[0].sources']`, `sourceFormat:[['sources[2]','bam'],'sources[2]']`, `layoutForced:[['tracks[0].layout','stacked',50],'tracks[0].layout']`, `sourceFailed:[['Set 1',3,'c.bw',{message:'Not a BigWig file: the magic number is 0x0',fix:FIX.http('https://data.example.org/c.bw')}],'Set 1 source 3 (c.bw)']`, `sourcesMissing:[['Set 1',['a.bw','b.bw','c.bw','d.bw']],'Choose file']`. Import `FIX` from `../src/formats/errors` if the file lacks it.

`place()` rules (P6, P8, P10):
- `n=[c.url,c.file,c.text,c.sources].filter(x=>x!==undefined).length`. When `n!==1` it throws `A track needs exactly one of url, file, text or sources${name}.` with fix `Give each track one url, file, text or sources.`
- `sources` that is not a non-empty array of objects, a source without exactly one of `url`, `file` or `text`, and a `type` other than `signal` each throw `err('format',badKey(...))` with the path and example of the `checkConfig` row below.
- The list is cut to `SRC_MAX`. Each source resolves its input as a track does (`abs`, `File`, `TextEncoder`), with label = URL leaf, file name, or `text`. `format` is `s.format??formatOf(label)`, kept as found, even `bam` or undefined: the host refuses it in Task 5. `index` is `ext(s.index)`, and `indexTried` is `indexCandidates(url,format)` for a URL without an index and a known format, else `[]`. `color` is kept only when `okColor` passes.
- Names: `s.name`, else the label. Every source whose default name occurs twice or more gets ` (k)`, k its rank among those sources from 1.
- One source: return `place(o,id)` with `o` the track config without `sources`, plus the source's `url`, `file`, `text`, `index` and `format` that are defined. `name` is `s.name??c.name` and `color` is `s.color??c.color`, each only when defined.
- 2 or more: `{id,type:'signal',format:src[0].format??'bigwig',name:c.name??\`${src[0].name} and ${src.length-1} more\`,data:src[0].data,index:src[0].index,indexTried:src[0].indexTried,options:c,sources:src}`.
- `keyOf` (`config.ts:29`): with `sources`, the `keyOf` of each source joined by `'\0'`; a list that is not an array gives `''`.

`checkConfig` rows, for each track `t` at `p=\`tracks[${i}].\``. `S1` is `"tracks: [{ name: 'Set 1', sources: [{ url: 'https://data.example.org/a.bw' }, { url: 'https://data.example.org/b.bw' }] }]"`. Each `badKey` row uses `no(path,value,accepted,example)`:

| Check | Path | Accepted text | Example |
|---|---|---|---|
| `sources` not an array of objects | `p+'sources'` | `a list of sources, each { url }` | `S1` |
| source without exactly 1 input | `p+\`sources[${k}]\`` | `a source with exactly one of url, file or text` | `S1` |
| source `name` not a string | `...sources[k].name` | `a name text` | `S1` |
| source `color` fails `okColor` | `...sources[k].color` | `a CSS color of at most 64 characters` | `S1` |
| `type` beside `sources` not `signal` | `p+'type'` | `'signal' when sources is set` | `S1` |
| `layout` not in `ALLOWED.layout` | `p+'layout'` | `'overlay' or 'stacked' or 'heatmap'` | `S1` with `, layout: 'stacked'` before ` }]` |
| `scale` not in `ALLOWED.scale` | `p+'scale'` | `'shared' or 'each'` | `S1` with `, scale: 'each'` before ` }]` |

- A source whose `local` is a string passes the row `sources[k]` and the name and color rows. A session file names it and Task 15 reopens it, so `checkConfig` must not report it.
- More than 64 sources: `out.push(err('format',manySources(p+'sources',n),'config'))`.
- `layout` of `overlay` or `stacked` with more than `STACK_MAX` sources: `out.push(err('format',layoutForced(p+'layout',t.layout,n),'config'))`.
- Source rows check the first 64 sources only.

- [ ] **Step 1: Write the failing tests.** Add these helpers at the top of `tests/browser-multi-signal.test.ts`:

```ts
const H='https://h.test/';
/** Seeded bedGraph of `chr`: n lines of 10 bp, value sin(i/37+k)*10 plus LCG noise in [-0.5,0.5). */
const bg=(k:number,n=2000,chr='chr1'):string=>{let s=k*7919+1,o='';for(let i=0;i<n;i++){s=(Math.imul(s,1103515245)+12345)>>>0;o+=`${chr}\t${i*10}\t${i*10+10}\t${(Math.sin(i/37+k)*10+s/4294967296-0.5).toFixed(3)}\n`;}return o;};
const srcs=(n:number,chr='chr1')=>Array.from({length:n},(_,k)=>({text:bg(k,2000,chr),format:'bedgraph' as const,name:`s${k+1}`}));
```

Then `describe('config')`:

```ts
it('a track takes exactly one of url, file, text or sources',()=>{
  for(const t of [{url:H+'a.bw',sources:srcs(2)},{}])expect(()=>resolveTrack(t)).toThrow('A track needs exactly one of url, file, text or sources.');
});
it('sources resolve each input, copy source 1 into data and format, and hash every source into the ID',()=>{
  const t=resolveTrack({sources:[{url:H+'a.bw'},{text:bg(1),format:'bedgraph'}]});
  expect(t.type).toBe('signal');expect(t.sources!.map(s=>[s.name,s.format])).toEqual([['a.bw','bigwig'],['text','bedgraph']]);
  expect(t.data).toBe(t.sources![0].data);expect(t.format).toBe('bigwig');expect(t.name).toBe('a.bw and 1 more');
  expect(t.id).not.toBe(resolveTrack({url:H+'a.bw'}).id);expect(t.id).toBe(resolveTrack({sources:[{url:H+'a.bw'},{text:bg(1),format:'bedgraph'}]}).id);
});
it('a repeated default name gets (k) from 1, and a given name stays',()=>{
  expect(resolveTrack({sources:[{url:H+'x/a.bw'},{url:H+'y/a.bw'},{url:H+'b.bw'},{url:H+'z/a.bw',name:'mine'}]}).sources!.map(s=>s.name)).toEqual(['a.bw (1)','a.bw (2)','b.bw','mine']);
});
it('one source resolves like url with its name and color, and has no sources',()=>{
  const t=resolveTrack({name:'T',color:'#fff',sources:[{url:H+'a.bw',name:'A',color:'#123456'}]});
  expect(t.sources).toBeUndefined();expect(t.name).toBe('A');expect(t.options.color).toBe('#123456');expect(t.options.url).toBe(H+'a.bw');expect('sources' in t.options).toBe(false);
  expect(t.id).toBe(resolveTrack({url:H+'a.bw'}).id);
});
it('65 sources load 64 and checkConfig reports manySources',()=>{
  expect(resolveTrack({sources:srcs(65)}).sources).toHaveLength(64);
  expect(checkConfig({tracks:[{sources:srcs(65)}]}).map(e=>e.message)).toEqual([line(manySources('tracks[0].sources',65))]);
});
it('a source of another format resolves and keeps its format for the host to refuse',()=>{
  expect(resolveTrack({sources:[{url:H+'a.bw'},{url:H+'r.bam'}]}).sources![1].format).toBe('bam');
});
it('a non-signal type and bad source keys are config errors',()=>{
  const at=(t:TrackConfig)=>checkConfig({tracks:[t]}).map(e=>e.message.split(':')[0]);
  expect(at({type:'feature',sources:srcs(2)})).toEqual(['tracks[0].type']);expect(()=>resolveTrack({type:'feature',sources:srcs(2)})).toThrow(/type/);
  expect(at({sources:'x' as never})).toEqual(['tracks[0].sources']);
  expect(at({sources:[{url:H+'a.bw',text:'x'},{url:H+'b.bw',name:5 as never},{url:H+'c.bw',color:'url(x)'}]})).toEqual(['tracks[0].sources[0]','tracks[0].sources[1].name','tracks[0].sources[2].color']);
  expect(at({sources:srcs(2),layout:'grid' as never,scale:'log' as never})).toEqual(['tracks[0].layout','tracks[0].scale']);
});
it('a source that holds only a local file name is not a config error',()=>{
  expect(checkConfig({tracks:[{name:'Set',sources:[{local:'a.bw'},{local:'b.bw'},{url:H+'c.bw'}]}]})).toEqual([]);
});
it('layout overlay or stacked above 12 sources reports layoutForced',()=>{
  expect(checkConfig({tracks:[{sources:srcs(13),layout:'stacked'}]}).map(e=>e.message)).toEqual([line(layoutForced('tracks[0].layout','stacked',13))]);
  expect(checkConfig({tracks:[{sources:srcs(13),layout:'heatmap'}]})).toEqual([]);
});
it('layoutOf and scaleOf give the defaults by count',()=>{
  expect([4,5,12,13].map(n=>layoutOf(n))).toEqual(['overlay','stacked','stacked','heatmap']);expect(layoutOf(13,'overlay')).toBe('heatmap');expect(layoutOf(3,'heatmap')).toBe('heatmap');
  expect([scaleOf('stacked'),scaleOf('overlay'),scaleOf('heatmap'),scaleOf('stacked','shared')]).toEqual(['each','shared','shared','shared']);
});
```

Add the 5 `BRO` samples. The `place()` refusal of a non-signal type names the path `type`, without `tracks[i].`, since `place()` does not know the track index.

Update the 2 pins. `tests/browser-reads.test.ts:763` expects `ALLOWED` to end `groupKind:['ins','del'],layout:['overlay','stacked','heatmap'],scale:['shared','each']}`. In the 0.7.0 test, `live` (`tests/browser-session.test.ts:475`) filters out the entries of `layout` and `scale` before `flatMap`, and a new line asserts that `clean070` of a track `{layout:'heatmap',scale:'each'}` keeps neither key: 0.7.0 opens a 3c link with the default layout. 3b edits both lines too; the Rebase notes give the merged text.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts tests/messages.test.ts`
Expected: FAIL. `sources` is refused as a second input, and the 5 messages do not exist.

- [ ] **Step 3: Implement** the types, `place()`, `keyOf`, the `checkConfig` rows, the 5 messages and the 3 `draw/signal.ts` exports.
  - Docs, Tracks table Signal row: `url` or `sources`, 1 to 64 BigWig or bedGraph files in one track.
  - Display options: `sources` with per-source `url`, `file`, `text`, `index`, `format`, `name`, `color`. Also `layout` (default by count: overlay up to 4, stacked up to 12, heatmap above 12, forced above 12) and `scale` (default each in stacked, shared in overlay and heatmap; `min` and `max` override it). A track `color` is ignored with 2 or more sources.
  - Limits: 64 sources per track.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts tests/messages.test.ts tests/browser-config.test.ts tests/browser-reads.test.ts tests/browser-session.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command; record the 6 figures (spec estimate for this task: about 850 entry bytes).

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/types.ts src/genome-browser.ts src/browser/config.ts src/browser/draw/signal.ts src/browser/msg.ts src/browser/msgs.ts tests/messages.test.ts tests/browser-multi-signal.test.ts tests/browser-reads.test.ts tests/browser-session.test.ts docs/reference/genome-browser.md
git commit -m "Resolve the sources, layout and scale of a signal track and add their 5 messages"
```

### Task 5: Composite reader in the host

**Files:**
- Modify: `src/browser/host.ts` (`Shared` `:184`, `open` `:206-214`, `ref` `:237-247`, `close` `:267-270`; a new composite builder beside `make` `:133`)
- Modify: `src/browser/worker-client.ts:30` (`lean`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('host')`), `tests/browser-worker.test.ts` (the test `posts track options to the worker without the data inputs`, `:405`)

**Interfaces:**
- Consumes: `ResolvedTrack.sources:ResolvedSource[]` with `{data,index?,format?,name,color?,indexTried}` (Task 4); `SourceFail`, `SignalData.series`, `SignalData.bad`, `TrackInfo.bad` and `pack` (Task 2); `sourceFormat(path,f)` (Task 4).
- Produces, for a track with `sources`:
  - `TrackHost.open` resolves `{contigs,lengths?,bad?}`. `contigs` is the union of the source contigs in source order. `lengths` is the union, first source winning per name (P5). `bad` lists the sources whose open failed, `{i,code,message,fix}` with `i` 0-based.
  - `TrackHost.fetch` resolves a `SignalData` whose `values` holds `px(j)*n` floats, row k from source k, with `series:n`. `bad` lists the sources whose query threw in this window.
  - A private helper `nameIn(rd:Rd,name:string):string|undefined` holds the rule of `ref()`: the exact name, then a name of its alias row, then the first contig with the same `normContig` key, cached in `this.look`. `ref()` calls it.
- `lean()` strips `sources` too: `const {url:_u,file:_f,text:_t,index:_i,gzi:_g,sources:_s,...r}=o`.

Rules:
- Source k opens as a track `st={...t,id:t.id+'#'+k,data:s.data,index:s.index,gzi:undefined,format:s.format,indexTried:s.indexTried,sources:undefined}` through the `shared` map, with the key and count rules of `open` (`host.ts:208-210`). A source and a standalone track of the same file share one reader.
- The composite sits in `shared` under `'multi\0'+source keys joined by '\x01'` (P4). Its `Shared` gains `sub?:{key:string;sh:Shared}[]`. When its count falls to 0, each source entry's count falls by 1 and the entry goes at 0.
- A source whose `format` is not `bigwig` or `bedgraph` does not open: it rejects with `new BrowserTrackError('format',m.cause,m.fix)`, `m=sourceFormat(\`sources[${k}]\`,s.format??s.name)` (P6).
- Sources open under `Promise.allSettled`. A rejection becomes a `bad` entry `{i:k,code:e.code??'format',message,fix}`. When every source rejects, `open` rejects with source 1's error, tagged with `t.id`.
- `get(j,c)` queries every open source at once with `{...j,contig:nameIn(rd,j.contig)}`. A source without that contig, or failed at open, gives a row of `px(j)` NaN. A throw that is not an abort gives a NaN row and a `bad` entry. An abort rethrows. When no source gives a row from data and at least one threw, the first throw rethrows.
- The composite keeps no failure state (P26): each query asks every source again.
- `none(j,c)` gives `px(j)*n` NaN with `series:n`. `one` resolves undefined.
- The return of `open` at `host.ts:212` copies `bad` too: `...(i.bad?{bad:i.bad.map(x=>({...x}))}:{})`.

- [ ] **Step 1: Write the failing tests** under `describe('host')`. Use `new TrackHost()` with `worker:false` paths only; `J=(t,contig='chr1')=>({track:t.id,contig,start:0,end:20000,bpPerPx:20,options:{}})`; `sig=()=>new AbortController().signal`; `one=async(src)=>{const s=resolveTrack(src);await h.open(s,{});return (await h.fetch(J(s),sig())) as SignalData;}`.

```ts
it('3, 10 and 50 text sources give px*n values in series n, each row as its source alone',async()=>{/* for n of [3,10,50]: open resolveTrack({sources:srcs(n)}); d=fetch J; expect d.values.length 1000*n, d.series n; expect [...rowOf(d.values,n,0)] toEqual [...(await one(srcs(n)[0])).values] and the same for row n-1 */});
it('union contigs keep source order and map chr1 to a source named 1',async()=>{/* sources [{text:bg(0),format:'bedgraph'},{text:bg(1,2000,'1'),format:'bedgraph'}]; info.contigs toEqual ['chr1','1']; row 1 of fetch J(t,'chr1') equals one({text:bg(1,2000,'1'),format:'bedgraph'}) fetched on contig '1' */});
it('a source without the contig gives a NaN row and no bad entry',async()=>{/* sources bg(0) on chr1 and bg(1,2000,'chr2'); row 1 all NaN; d.bad undefined */});
it('a source of another format fails alone at open with sourceFormat',async()=>{/* sources [...srcs(2),{text:'x',format:'bam' as never,name:'r'}]; info.bad toEqual [{i:2,code:'format',message:'bam is not a signal format, so this source does not load',fix:sourceFormat('sources[2]','bam').fix}]; fetch gives 3 rows, row 2 NaN */});
it('a File with a wrong BigWig magic fails alone and the 9 others fetch',async()=>{/* sources: srcs(10) with index 3 replaced by {file:new File([new Uint8Array(64)],'bad.bw')}; info.bad.map(b=>b.i) toEqual [3]; row 3 all NaN; rows 0,1,2,4..9 each hold a number */});
it('every source failing rejects open with the error of source 1',async()=>{/* 2 bad Files; await expect(h.open(t,{})).rejects.toMatchObject({code:'format',trackId:t.id}) */});
it('a query that throws gives a NaN row and a bad entry, and an abort rethrows',async()=>{
  /* A BigWig of 36 KB sits whole in the first 64 KiB page after open, so a later 500 never reaches the query. Fail the query itself:
     sources [{text:bg(0),format:'bedgraph',name:'a'},{text:bg(1),format:'bedgraph',name:'b'}], open, then
     const orig=TabixFile.prototype.lines,seen:object[]=[];let on=true;vi.spyOn(TabixFile.prototype,'lines').mockImplementation(function(this:TabixFile,...a:any[]){if(!seen.includes(this))seen.push(this);return on&&seen.indexOf(this)===1?Promise.reject(new BrowserTrackError('http','Request failed (500): '+H+'b.bw',FIX.http(H+'b.bw'))):orig.apply(this,a as never);});
     The composite starts source a before source b in every query, so the second distinct reader the spy sees is source b, whenever it is installed. fetch J(t): row 1 all NaN, row 0 numbers, d.bad toEqual [{i:1,code:'http',message:'Request failed (500): '+H+'b.bw',fix:FIX.http(H+'b.bw')}];
     on=false; fetch another window: row 1 numbers, d.bad undefined (P26: the host keeps no failure state);
     then make the spy reject the second reader with abortError() from ../src/formats/errors: the fetch rejects with name AbortError and the composite makes no bad entry of it.
     Imports: TabixFile from ../src/formats/tabix-file, BrowserTrackError, FIX and abortError from ../src/formats/errors. */
});
it('closing the composite releases each source reader once, and a standalone track of source 1 keeps its reader',async()=>{
  /* const f=new File([bg(0)],'a.bedgraph'),g=new File([bg(1)],'b.bedgraph'),a=resolveTrack({file:f}),m=resolveTrack({sources:[{file:f},{file:g}]});
     open a, then m: (h as any).shared.size is 3; h.close(m.id): size 1 and fetch J(a) still resolves; h.close(a.id): size 0 */
});
```

In `tests/browser-worker.test.ts:405`, add a track with 2 `sources` and expect `sent.track.options` to lack `sources` while `sent.track.sources` holds 2 entries whose `data` is the resolved data.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts tests/browser-worker.test.ts`
Expected: FAIL. `open` opens source 1 alone and `fetch` returns 1 row.

- [ ] **Step 3: Implement** the helper, the composite builder, `open`, `close` and `lean`. Write each body in the dense style of `host.ts`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS, `tests/browser-one-region.test.ts` included. Then the SIZE command: the worker grows by about 500 bytes, each entry by about 10 (`lean`). Record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/host.ts src/browser/worker-client.ts tests/browser-multi-signal.test.ts tests/browser-worker.test.ts
git commit -m "Open the sources of a signal track as one composite reader that packs a row per source"
```

### Task 6: Per-source budget, the bedGraph pool and the gate in the host

**Files:**
- Modify: `src/browser/host.ts` (the composite builder of Task 5, `TrackHost` fields)
- Modify: `docs/reference/genome-browser.md` (Limits `:183`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('host limits')`)

**Interfaces:**
- Consumes: `Gate` (`src/formats/gate.ts`, Task 3), `OpenOptions.gate`; `FIX.tooLarge(file,format)` (`src/formats/errors.ts:26`); `fileOf` (`src/browser/config.ts`); the composite of Task 5.
- Produces:
  - `TrackHost` holds `private gate=new Gate()` and passes it in the `OpenOptions` of each source of a track with `sources`, index reads included. Tracks without `sources`, the reference track and the name index get no gate.
  - Each source query gets its own `Budget`: `{bytes:Math.floor(c.budget.bytes/n),records:Math.floor(c.budget.records/n),truncated:false}`, with no lending. After all queries, `c.budget.truncated=` any source budget truncated, set before `span(j,c)` runs. At the default quota and 64 sources that is 4 MiB and 15,625 records per source.
  - The pool (P1, P2): each source opens with a `progress` whose `plan(n)` adds `n` to the track's total, at most once per source. When the total would pass `max=this.quota().bytes` (read once at open), it throws `new BrowserTrackError('too-large',\`the files without an index of this track pass ${max} bytes in all\`,fix)`, where `fix` is `FIX.tooLarge(fileOf(st),'bedgraph')` with its first line replaced by `Compress and index each file, or convert it to BigWig:`. That `progress` also forwards `plan` and `got` to the open's own meter.

- [ ] **Step 1: Write the failing tests** under `describe('host limits')`. `quota().bytes` is also the pool limit (P2), so the split tests keep bytes at `2**30` and only the pool test lowers it. `Low` is `class Low extends TrackHost{constructor(private q:Budget){super();}protected quota(){return {...this.q};}}`.

```ts
it('a source past its share truncates the track although the total fits',async()=>{/* new Low({bytes:2**30,records:3600,truncated:false}); sources [{text:bg(0,3000),format:'bedgraph'},{text:bg(1,500),format:'bedgraph'}]; fetch 0 to 30000 at bpPerPx 30: d.truncated true; row 1 equals source 2 alone at the same quota */});
it('the per-source budget is floor(quota/n)',async()=>{/* spy: wrap the composite source get through new Low({bytes:2**30,records:99,truncated:false}); 2 sources; each query sees {bytes:2**29,records:49} (spy on TabixFile.prototype.lines and read o.budget) */});
it('whole-file bedGraph loads of one track share one pool of quota bytes',async()=>{/* Low with bytes = size of bg(0,1000) + size of bg(1,1000) - 1; sources those 2 texts; info.bad has 1 entry with code 'too-large' and a fix whose first line is 'Compress and index each file, or convert it to BigWig:'; a standalone track of either text opens at the same quota */});
it('a track with sources fetches through the gate and a track without sources takes no slot',async()=>{
  /* fetch stub that holds every answer in a list and serves tests/fixtures/browser/signal.bw on release; open sources [8 urls H+'signal.bw?k='+i] and a standalone {url:H+'signal.bw?k=99'} at once;
     after 2 ticks: the held calls of the composite are 6, and a call for k=99 is held beside them; release all; both opens resolve */
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t 'host limits'`
Expected: FAIL. All sources share one budget, nothing pools, and 8 requests run at once.

- [ ] **Step 3: Implement** the gate field, the budget split, the pool `progress` and the docs. Limits gains these lines: bytes per source per query `QUERY_BYTES/n` (4 MiB at 64), records `QUERY_RECORDS/n` (15,625 at 64), and whole-loaded bedGraph bytes per track 256 MiB. Also: a source that shares its file with another track shares its reader, and the track that opened it first sets whether it waits for the gate (P3).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command: the worker grows by about 300 bytes. Record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/host.ts docs/reference/genome-browser.md tests/browser-multi-signal.test.ts
git commit -m "Split the query budget over the sources of a track, pool their whole-file loads and gate their requests"
```

### Task 7: `Painter.pixels` and the SVG cap (shared piece 2)

**Files:**
- Modify: `src/browser/painter.ts` (`Painter` `:13-21`, `CanvasPainter` `:32`, `SvgPainter` `:49`)
- Modify: `src/browser/dialogs.ts:54` (the SVG branch of the export dialog)
- Modify: the 9 test files that implement or cast `Painter`: `tests/browser-draw.test.ts:18`, `browser-frames:50`, `browser-junctions:76`, `browser-size` (`:121` and the object at `:197`), `browser-highlights:266`, `browser-reads:151`, `browser-pairs:191`, `browser-tags:100`, `formats-fuzz:43` (an object literal)
- Modify: `docs/reference/genome-browser.md:204` (`exportSvg()`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('pixels')`)

**Interfaces:**
- Produces, on `Painter` and both painters:

```ts
/** cols x rows RGBA cells, cell (i,j) at rgba[(j*cols+i)*4], stretched over x,y,w,h without smoothing. Alpha 0 draws nothing. `keep` keys a kept upload; the SVG painter ignores it. */
pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray,keep?:object):void;
export const SVG_CELLS=200000;
```

- `CanvasPainter.pixels`:
  - It draws nothing when `cols` or `rows` is under 1 or over 16,384, when `ImageData` is undefined, or when the scratch has no 2D context (jsdom).
  - Without `keep`, it uploads into one module-level scratch canvas. The scratch is an `OffscreenCanvas` when defined, else a `canvas` element, made on first use and grown to the largest call. Then `drawImage(scratch,0,0,cols,rows,x,y,w,h)` runs with `imageSmoothingEnabled=false`, and the old value comes back after.
  - With `keep`, a module-level `WeakMap` keeps one canvas per key. It uploads only when `rgba`, `cols` or `rows` differ from its last upload.
  - Nothing touches the DOM at module load.
- `SvgPainter.pixels` writes one `<rect>` per run of equal RGBA cells in a row, with `fill` `#rrggbb` and `fill-opacity` `a/255` to 3 decimals; alpha 0 writes nothing. It counts rects per document. Past `SVG_CELLS` it throws `new RangeError('The figure needs more than 200,000 SVG cells. Export it as PNG.')`.
- `dialogs.ts:54`: the SVG branch calls `hk.svg()` in a `try`. A throw writes its message to `status`, as the PNG branch does at `:56`, and downloads nothing.

- [ ] **Step 1: Write the failing tests** under `describe('pixels')`:

```ts
it('SvgPainter.pixels merges equal runs of a row into one rect and writes nothing at alpha 0',()=>{/* 4 x 2 cells: row 0 A A B 0-alpha, row 1 all alpha 0; over 0,0,40,20; toString() holds 2 <rect: x 0 width 20 and x 20 width 10, height 10, fill and fill-opacity of A and B */});
it('an SVG document past 200,000 pixels rects throws a RangeError that names PNG',()=>{/* 1000 x 201 cells, neighbors alternate 2 colors: toThrow(RangeError) and /PNG/ */});
it('CanvasPainter.pixels draws through a scratch canvas with smoothing off and restores it',()=>{/* stub global ImageData and OffscreenCanvas (getContext returns {putImageData:vi.fn()}); ctx {drawImage:vi.fn() that records imageSmoothingEnabled, imageSmoothingEnabled:true}; pixels(10,20,100,50,4,2,rgba): putImageData once, drawImage(scratch,0,0,4,2,10,20,100,50), smoothing false inside and true after */});
it('with keep it uploads once per data and again when rgba changes',()=>{/* same keep and rgba twice: 1 putImageData; a new rgba: 2 */});
it('without a 2D context or ImageData it draws nothing',()=>{/* no stubs: no throw, drawImage not called */});
it('the export dialog shows the SVG error in its status line',()=>{/* exportDialog with svg:()=>{throw new RangeError('... PNG.')}; pick SVG, click the export button; the status element of dialogs.ts:56 reads the message; no download */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t pixels`
Expected: FAIL, `pixels` is not a function.

- [ ] **Step 3: Implement** both painters, `SVG_CELLS`, the dialog `try` and the doc line: `exportSvg()` throws a `RangeError` past 200,000 heatmap cells and names PNG; export such figures as PNG. Then add a stub to each of the 9 test painters: `pixels(){}`. The `Rec` of `tests/browser-draw.test.ts:18` records `{k:'pixels',x,y,w,h,cols,rows,rgba}` instead.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command; record the 6 figures (spec estimate: about 290 entry bytes).

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/painter.ts src/browser/dialogs.ts docs/reference/genome-browser.md tests
git commit -m "Add Painter.pixels on canvas and SVG, with a 200,000-cell SVG cap that the export dialog reports"
```

### Task 8: Overlay and stacked drawing

**Files:**
- Modify: `src/browser/draw/signal.ts` (`signalRange` `:6-10`, `drawSignal` `:12-33`), `src/browser/draw/util.ts` (`num` `:10`, `scaleLabel` `:12-15`), `src/browser/painter.ts` (`DrawOpts` `:31`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('draw')`)

**Interfaces:**
- Consumes: `layoutOf`, `scaleOf`, `OVERLAY_MAX`, `STACK_MAX` (Task 4, `draw/signal.ts`); `SignalData.series` (Task 2); `rowOf` (Task 2); `Colors.series` (Task 1).
- Produces:

```ts
// painter.ts
export interface SeriesInfo{name:string;color:string;bad?:boolean}
// DrawOpts gains:
series?:SeriesInfo[];ranges?:{min:number;max:number}[];
// draw/signal.ts
/** Lowest and highest value in the window: of row `row` only when given, else of every row. */
export function signalRange(d:SignalData,v:ViewWindow,row?:number):[number,number];
/** The style a signal track draws: overlay defaults to line, the rest to bars (P11). */
export const styleOf=(l:SignalLayout|undefined,s?:'bars'|'line'|'points'):'bars'|'line'|'points'=>s??(l==='overlay'?'line':'bars');
/** A value as the tip and the Enter text give it (P12). */
export const valText=(x:number):string=>x===x?String(+x.toPrecision(3)):'no data';
// draw/util.ts
/** A `bg` plate `textXs`+3 px high at x,y with `s` at x+6; returns its width. */
export function plate(p:Painter,s:string,x:number,y:number,c:Colors):number;
```

Rules:
- `drawSignal` with `d.series` absent or 1 draws exactly as today: `tests/browser-one-region.test.ts` and `tests/browser-draw.test.ts` pass unchanged. `scaleLabel` becomes `plate(p,\`${num(lo)} to ${num(hi)}\`,0,0,c)` with the same calls.
- With n=`d.series`>1, the layout is `layoutOf(n,o.layout)`. Row k is `rowOf(d.values,n,k)`, its color `o.series?.[k]?.color??c.series[k%8]`, used for both signs.
- Every position formula of the multi path (`x0`, `sx`, the bin of a pixel, `signalRange`) uses the row length `w=d.values.length/n` where `drawSignal` (`:13`) uses `d.values.length`. Task 9 and Task 13 read the same `w`.
- Range of row k:
  - `o.min` and `o.max` set the range as today.
  - Else `o.ranges?.[k]` when the scale is `each`, else `o.range`.
  - Else `signalRange(d,v,k)` when the scale is `each`, else `signalRange(d,v)`.
  - The automatic range keeps 0 inside, as `drawSignal` does today.
- Overlay:
  - One axis; the zero line shows when the low end is under 0. Sources draw in config order, source 1 at the bottom, with style `styleOf('overlay',o.style)`.
  - `bars` fill at 35% alpha: `c+'59'` for a 7-character hex color, else `color-mix(in srgb,${c} 35%,transparent)`.
  - The plate reads `lo to hi` when the scale is shared and `scaled per source` when each.
- Stacked:
  - Band k spans `y0=floor(k*h/n)` to `y1=floor((k+1)*h/n)`, with height `bh=y1-y0`. Its data box runs from `y0+(bh>=28?c.textXs+3:2)` to `y1`, and a 1 px `c.line` rect at `y1-1` draws after the data.
  - Each band draws like one source today, with its own range and style `styleOf('stacked',o.style)`.
  - Plate at `0,y0`: `${name}  ${lo} to ${hi}` (2 spaces) when `bh>=28`, the name alone when `16<=bh<28`, none under 16.
- Heatmap draws nothing in this task; Task 9 fills that branch.
- A multi-source draw pushes no `LegendKey`; Task 12 gives its legend.

- [ ] **Step 1: Write the failing tests** under `describe('draw')`. Copy `Rec` from `tests/browser-draw.test.ts:18-30` with its `pixels` record. `sd(rows:number[][])` builds `{type:'signal',start:0,end:w,truncated:false,how:'mean',values:pack(rows.map(r=>Float32Array.from(r)),n=>new Float32Array(n)),series:rows.length}`; `v={contig:'chr1',start:0,end:w,width:w}`.

Declare `S3` at the top level of the file, beside `srcs`; Task 16 reuses it.

```ts
const S3=[{name:'a',color:'#111111'},{name:'b',color:'#222222'},{name:'c',color:'#333333'}];
it('overlay of 3 sources draws one line path per source in its color, source 1 first',()=>{/* rows of 1..5 each; drawSignal(p,d,v,60,{series:S3},LIGHT,r); p.paths.map(x=>x.stroke) toEqual ['#111111','#222222','#333333']; fills null */});
it('overlay bars fill at 35% alpha, color-mix for a color that is not hex',()=>{/* style 'bars': fills '#11111159'; series color 'red': 'color-mix(in srgb,red 35%,transparent)' */});
it('the overlay plate reads lo to hi when shared and scaled per source when each',()=>{/* texts[0].s: '0 to 5', then with scale:'each' 'scaled per source' */});
it('stacked plates at band heights 28, 27, 16 and 15 px',()=>{/* 2 rows of 0..10; h 56: texts 'a  0 to 10','b  0 to 10'; h 54: 'a','b'; h 32: 'a','b'; h 30: none */});
it('stacked bands draw a 1 px rule at each band bottom and data from 14 px or 2 px below the top',()=>{/* h 56: line-colored rects of height 1 at y 27 and 55; the first path point y of band 2 is at least 28+14; h 40 (bands of 20): at least 20+2 */});
it('signalRange scans one row or all rows',()=>{/* rows [1,2] and [-3,4]: row 0 [1,2], row 1 [-3,4], all [-3,4] */});
it('valText gives no data for NaN and 3 digits else',()=>{expect([valText(NaN),valText(12345),valText(0.012345)]).toEqual(['no data','12300','0.0123']);});
it('styleOf defaults to line in overlay and bars elsewhere',()=>{expect([styleOf('overlay'),styleOf('stacked'),styleOf(undefined),styleOf('overlay','points')]).toEqual(['line','bars','bars','points']);});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t draw`
Expected: FAIL. `drawSignal` draws the packed values as one row.

- [ ] **Step 3: Implement.** Factor the row drawing of `drawSignal` (`:13-31`) into one internal function of a row, its band top and height, its range, its colors and style, so the single path and both layouts call it. The single path keeps its call order.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS, the 1-region baseline included. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/signal.ts src/browser/draw/util.ts src/browser/painter.ts tests/browser-multi-signal.test.ts
git commit -m "Draw multi-signal tracks as overlay lines or stacked bands with per-band plates"
```

### Task 9: Heatmap and its ramp

**Files:**
- Modify: `src/browser/draw/signal.ts` (the heatmap branch of Task 8)
- Test: `tests/browser-multi-signal.test.ts` (`describe('heatmap')`)

**Interfaces:**
- Consumes: `Painter.pixels` (Task 7); the range rule, `plate` and `rowOf` of Task 8; `c.signal.pos`, `c.signal.neg`, `rgb()` (`src/browser/colors.ts:4`, hex only), `LIGHT`.
- Produces:

```ts
/** RGB bytes of a color: hex through rgb(), else one 1 x 1 fillRect and getImageData on a scratch canvas, cached per string; `d` (hex) without a 2D context. */
export function rgbOf(col:string,d:string):[number,number,number];
```

Rules:
- One call `p.pixels(0,0,W,h,W,n,rgba)` with `W=Math.ceil(v.width)`, so cells cover the pixels in view only.
- Cell (i,k) takes row k's value at the bin under pixel center `i+0.5`: `floor((i+0.5-x0)/sx)`, with `x0` and `sx` as at `draw/signal.ts:13` but over the row length `w` (Task 8). Outside the data it is NaN.
- Ramp (P9):
  - `v'=min(max(v,mn),mx)`, then `t=v'>0?v'/mx:v'<0?v'/mn:0` and `q=ceil(t*32)`.
  - RGBA is the sign color of `rgbOf(c.signal.pos,LIGHT.signal.pos)` or `rgbOf(c.signal.neg,LIGHT.signal.neg)`, with alpha `round(q*255/32)`.
  - NaN and 0 give `[0,0,0,0]`. `mn` and `mx` are row k's range (Task 8 rule).
- `style` is ignored. The plate draws at `0,0` after the cells: `lo to hi` when shared, `scaled per source` when each.

- [ ] **Step 1: Write the failing tests** under `describe('heatmap')` with the `Rec`, `sd` and `v` of Task 8 (`layout:'heatmap'`):

```ts
it('heatmap passes one pixels call of the view width by n rows',()=>{/* 3 rows, width 100, h 60: one pixels call {x:0,y:0,w:100,h:60,cols:100,rows:3}, rgba.length 1200 */});
it('a value maps to level ceil(t*32) of its sign color, and NaN and 0 to alpha 0',()=>{/* row [10,5,0.01,-10,0,NaN] with min -10, max 10: pixel bytes [22,127,140,255], [22,127,140,128], [22,127,140,8], [176,94,24,255], [0,0,0,0], [0,0,0,0] */});
it('min and max clamp t, and a fixed range above 0 maps its low end to min over max',()=>{/* min 5, max 10: 3 gives alpha 128, 20 gives 255 */});
it("each takes each row's own range",()=>{/* scale each, row 0 max 10, row 1 max 100: value 10 gives 255 in row 0 and 32 in row 1 */});
it('a non-hex ramp token resolves once on a scratch canvas, and LIGHT applies without a context',()=>{/* getContext mock with getImageData returning data [1,2,3,255]: rgbOf('rgb(1 2 3)','#000000') toEqual [1,2,3], called twice reads the canvas once; with getContext returning null: rgbOf('rgb(9 9 9)','#167f8c') toEqual [22,127,140] */});
it('heatmap ignores style and draws the plate at the top left',()=>{/* style 'line': no path calls; texts[0] at x 6 */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t heatmap`
Expected: FAIL, the heatmap branch draws nothing.

- [ ] **Step 3: Implement** the branch and `rgbOf`. Allocate `rgba` once per draw as `new Uint8ClampedArray(W*n*4)`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/signal.ts tests/browser-multi-signal.test.ts
git commit -m "Draw multi-signal heatmaps through Painter.pixels with a 32-level ramp per sign"
```

### Task 10: Scale, series and heights in the track view

**Files:**
- Modify: `src/browser/pane.ts` (`Cell` `:11-29`), `src/browser/track-view.ts` (`HEIGHT` `:17`, `clamp` `:42`, constructor `:91-98`, `setHeight` `:127`, `draw` `:213-221`)
- Modify: `src/browser/browser.ts` (`DRAWN` `:45`, `trackScale` `:61-68`, `update` `:415`, `figure` `:883-888`)
- Modify: `docs/reference/genome-browser.md` (Y range `:237`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('track view')`)

**Interfaces:**
- Consumes: `layoutOf`, `scaleOf`, `signalRange(d,v,row?)` (Tasks 4, 8); `SeriesInfo`, `DrawOpts.series`, `DrawOpts.ranges` (Task 8); `Colors.series` (Task 1); `ALLOWED.layout`, `ALLOWED.scale` (Task 4).
- Produces:
  - `Cell.drawn?:DrawOpts`: the options of the cell's last draw. `TrackView.draw` sets it beside `k.last`.
  - `TrackView.series(c:Colors):SeriesInfo[]|undefined`: `{name:s.name,color:s.color??c.series[k%8]}` per source of `t.sources`; undefined without `t.sources`. `draw` passes it as `series` in the options of every column. Task 11 adds `bad`.
  - `export function sigHeight(n:number,l:SignalLayout,large:boolean):number` in `track-view.ts`:
    - overlay: `(large?HEIGHT_LG:HEIGHT).signal`, 58 or 72;
    - stacked: `Math.min(1000,Math.round(n*36*(large?1.25:1)))`;
    - heatmap: `Math.min(1000,Math.round(Math.max(58,Math.min(1000,n*6))*(large?1.25:1)))`.
  - `TrackView.min:number`: n for a track whose `layoutOf(n,options.layout)` is `heatmap`, else `HEIGHT_MIN`. `setHeight` stores `Math.max(this.min,clamp(n))`, the drag edge (`pointermove` of `resize()`, `:133`, which sets `this.height` itself) applies the same floor, and the constructor applies it to `options.height`. So the Height field, the drag edge and a state height stop at n px.
  - The constructor sets a track with `t.sources` to `sigHeight(n,layoutOf(n,o.layout),large)` when `options.height` is unset. It deletes `layout` and `scale` from the options of a track without `t.sources`, and a value outside `ALLOWED`.
  - `trackScale(tv,cs)` for a track with `t.sources`:
    - With scale `shared` (`scaleOf(layoutOf(n,o.layout),o.scale)`), `range` spans every row of every column.
    - With `each`, it gives `ranges`: entry k is `{min,max}` of row k over all columns, `min` Infinity when the row has no value; Task 8's draw treats that as an empty `signalRange`.
  - `update` (`:415`) runs `trackScale` when `cs.length>1||tv.t?.sources`, and `figure()` (`:887`) takes the same rule at 1 region with the cell's `last` data.
  - `DRAWN` gains `layout` and `scale`, so a change of either redraws from the data in hand.

- [ ] **Step 1: Write the failing tests.** Add a browser harness to `tests/browser-multi-signal.test.ts`. Copy the stubs, `mk` and the `fetch` stub of `tests/browser-frames.test.ts:10-46`, and `frame` and `until` from `:63-64`. Add `files['chr1.sizes']=te.encode('chr1\t20000\n')` and `files['signal.bw']='signal.bw'`, and use `SEQ={assembly:{chromSizes:H+'chr1.sizes'}}` with `locus:'chr1:1-20,000'`. Define the stubs as top-level functions `stubDom()` and `unstubDom()` beside `mk`, and call them in `beforeEach` and `afterEach` of `describe('track view')`. Tasks 11 to 16 call them the same way in their own `describe`, so the host and draw tests keep their own stubs. `tvOf(m,name)` is `(m.b as any).tracks.find(t=>t.name===name)`. Then `describe('track view')`:

```ts
it('shared gives one range over all rows and columns, each one range per source',async()=>{/* {name:'Set',sources:srcs(3)}: cells[0].drawn.range toEqual the min and max over the 3 rows in view; scale 'each': drawn.ranges has 3 entries, entry k the range of row k */});
it('a track with sources runs trackScale at 1 column, a track without sources does not',async()=>{/* drawn.range defined for Set, undefined for {url:H+'signal.bw',name:'One'} */});
it('series takes each source color, else series[k mod 8]',async()=>{/* srcs(10) with source 2 color '#123456': drawn.series colors [0] LIGHT.series[0], [1] '#123456', [8] LIGHT.series[0], [9] LIGHT.series[1] */});
it('default heights by layout, and 1.25 times for size large',async()=>{/* srcs(3) 58, srcs(12) 432, srcs(50) 300, srcs(64) 384; with size:'large' srcs(12) 540 and srcs(50) 375 */});
it('a heatmap track is at least n px high',async()=>{/* srcs(50) with height 30: 50; tv.setHeight(10): 50; setState with height 24: 50; a pointermove drag of the edge up to 10 px: 50; srcs(3) setHeight(10): 24 */});
it('layout and scale are dropped on a track without sources',async()=>{/* {url:H+'signal.bw',layout:'heatmap',scale:'each'}: options lack both */});
it('a layout or scale change sends 0 fetches',async()=>{/* spy TrackHost.prototype.fetch; (m.b as any).setOptions(tv,{layout:'stacked'}); frames; same for scale 'each': call count unchanged */});
it('figure() uses the same scale at 1 region',async()=>{/* (m.b as any).figure().tracks[0].opts.range equals cells[0].drawn.range */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t 'track view'`
Expected: FAIL. `drawn` is undefined and the heights are 58.

- [ ] **Step 3: Implement** the 4 files. Docs, Y range (`docs/reference/genome-browser.md:237`): a multi-signal track uses one range over all its sources and columns when its scale is shared, one range per source over all columns when each, and `min` and `max` for every source when set.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. `tests/browser-one-region.test.ts` passes unchanged: a track without `sources` at 1 column still skips `trackScale`. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/pane.ts src/browser/track-view.ts src/browser/browser.ts docs/reference/genome-browser.md tests/browser-multi-signal.test.ts
git commit -m "Give multi-signal tracks a shared or per-source scale, source colors and heights by layout"
```

### Task 11: Partial failure: events, chip and label

**Files:**
- Modify: `src/browser/track-view.ts` (fields; the label at `:110`, `setTruncated` `:165-171`, `clearError` `:208-211`; a new `setSources`)
- Modify: `src/browser/browser.ts` (`load` `:457-478`, `open` `:493-501`)
- Modify: `docs/reference/genome-browser.md` (Errors `:315`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('partial failure')`)

**Interfaces:**
- Consumes: `TrackInfo.bad` and `SignalData.bad` of `SourceFail` (Tasks 2, 5); `sourceFailed(track,k,name,m)` and `err` (`src/browser/msg.ts`, Task 4); `TrackView.series` (Task 10).
- Produces:
  - `TrackView.bad:Map<number,SourceFail>`: the failed sources, by 0-based index.
  - `TrackView.said:Set<number>`: the source indexes whose event fired (P15).
  - `series(c)` sets `bad:true` on a failed source.
  - `TrackView.setSources():void` shows or removes the chip and sets the label.
    - The chip is `div[data-sources]` at the top right of the body, styled as the truncation note box (`track-view.ts:167`). It holds `span.ak-chip[data-tone=warn]` reading `1 source not loaded` or `${k} sources not loaded`.
    - When the last column shows a truncation note, the chip's `style.top` is `32px` (P16). `setTruncated` calls `setSources` at its end.
    - The label of a track with `t.sources` reads `${name} track, ${n} sources` plus `, ${k} not loaded` when k failed. The constructor and `clearError` use the same text; `setError` keeps `${name} track, error ${code}`.
  - `GenomeBrowser` gains a private `srcFail(tv,list:SourceFail[])`. Per entry it sets `tv.bad`. When `tv.said` lacks the index, it adds it and emits `error` with `err(f.code,sourceFailed(tv.name,f.i+1,tv.t!.sources![f.i].name,f),tv.id)`. Then it calls `tv.setSources()` and `refresh()`.
  - `open` clears `tv.bad` and `tv.said` when it starts, and calls `srcFail` with `info.bad`. `load` calls it with the `bad` of each delivered `SignalData`.
- When every source fails, the host rejects and `fail()` sets `tv.err` as for any track; otherwise `tv.err` stays unset.

- [ ] **Step 1: Write the failing tests** under `describe('partial failure')`, with the harness of Task 10. Add a top-level `const bad10=()=>{const s:SourceConfig[]=srcs(10);s[3]={file:new File([new Uint8Array(64)],'bad.bw'),name:'bad'};return s;}`; Tasks 12 and 14 reuse it.

```ts
it('when 1 of 10 sources fails, 9 rows draw, 1 error event fires across 5 pans, and the chip reads 1 source not loaded',async()=>{
  /* m=mk({tracks:[{name:'Set',sources:bad10()}],locus:'chr1:1-2,000'}); for 5 loci 'chr1:2,001-4,000' ... 'chr1:10,001-12,000': setLocus and until loaded;
     m.errors.filter(e=>e.trackId===tv.id) has 1 entry: code 'format', message starting 'Set source 4 (bad):';
     the chip text '1 source not loaded'; tv.err undefined; data.series 10, row 3 all NaN, every other row holds a number */
});
it('a query failure fires one event per source until the track reopens',async()=>{/* sources: 2 text bedGraphs named a and b; fail source b's queries with the `TabixFile.prototype.lines` spy of Task 5 (the second distinct reader it sees is source b, so it rejects b alone with an http BrowserTrackError; a BigWig fixture sits whole in the page cache after open, so a 500 answer cannot fail its query); 3 pans to 'chr1:8,001-10,000', 'chr1:16,001-18,000' and 'chr1:1-2,000', each outside the padded window held, so each fetches: 1 error event of code 'http' for trackId tv.id; (m.b as any).open(tv); 2 more such pans: 2 events in all */});
it('the label reads N sources and K not loaded',async()=>{/* track aria-label 'Set track, 10 sources, 1 not loaded'; Set of srcs(3): 'Set track, 3 sources' */});
it('every source failing shows the track error',async()=>{/* 2 bad Files: tv.err.code 'format', aria-label 'Set track, error format', no chip */});
it('the chip moves down when the last column shows a truncation note',()=>{/* tv.setTruncated(5,()=>{},0); chip style.top '32px'; tv.setTruncated(undefined,undefined,0); style.top '' */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t 'partial failure'`
Expected: FAIL, no event fires and no chip shows.

- [ ] **Step 3: Implement.** Errors docs: each failed source of a multi-signal track fires one `error` event, with the source's own code and `trackId` of the track, once per open. A warn chip `N sources not loaded` shows on the track, and the track error shows only when every source fails.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/track-view.ts src/browser/browser.ts docs/reference/genome-browser.md tests/browser-multi-signal.test.ts
git commit -m "Report each failed source once per open with a chip and a track label, and keep the other sources drawn"
```

### Task 12: Legend color keys (shared piece 1)

**Files:**
- Modify: `src/browser/painter.ts` (beside `LegendKey` `:26`; `LegendKey` itself stays as it is)
- Modify: `src/browser/footer.ts` (`LegendGroup` `:7-17`, `legend` `:33-47`; `LABEL` `:5` stays)
- Modify: `src/browser/track-view.ts` (the `legend` getter `:82-85` becomes a method)
- Modify: `src/browser/browser.ts:394` (`paint`)
- Modify: `tests/browser-junctions.test.ts:322` (the getter becomes `legend(LIGHT)`)
- Modify: `docs/reference/genome-browser.md` (Appearance legend paragraph `:387`), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (the legend keys of section 4)
- Test: `tests/browser-multi-signal.test.ts` (`describe('legend')`)

**Interfaces:**
- Consumes: `styleOf`, `layoutOf` (Tasks 4, 8); `TrackView.bad` (Task 11); `tagKey` (`src/browser/draw/alignment.ts:37`).
- Produces:

```ts
// painter.ts
export interface ColorKey{label:string;color:string;mark?:'box'|'line'|'ramp'}
export type LegendItem=LegendKey|ColorKey;
// footer.ts: LegendGroup.keys:LegendItem[]; the `values` field goes.
// track-view.ts
legend(c:Colors):LegendItem[];
```

- Rules:
  - `color` is a resolved color, never `var()`.
  - The footer draws a `ColorKey` on its 16 px canvas as `span[data-tag]` with `data-mark` set to its mark (P13).
    - `box` is `p.rect(0,4,16,8,col)`; a `box` whose color equals `c.bg` draws the dashed outline of `footer.ts:41`.
    - `line` is `p.rect(0,7,16,2,col)`.
    - `ramp` is 8 rects `p.rect(k*2,4,2,8,col,(k+1)/8)` for k 0 to 7.
    - An unknown mark draws as `box`.
  - `ColorKey` items never dedupe; `LegendKey` items dedupe as today. Labels go in through `h()` as text.
  - `paint` (`browser.ts:394`) builds `keys` as `[...t.legend(this.colors),...tagKey(...).map(v=>({...v,mark:'box'}))]` where it passes `values` today. The `tests/browser-tags.test.ts:175` texts stay `['sample1','sample2','no RG']`.
  - `legend(c)` of a track with `t.sources`, with `l=layoutOf(n,o.layout)`:
    - overlay or stacked: one `ColorKey` per source, `{label:name+(bad?', not loaded':''),color:series color,mark:styleOf(l,o.style)==='line'?'line':'box'}`;
    - heatmap: `[{label:'above zero',color:c.signal.pos,mark:'ramp'},{label:'below zero',color:c.signal.neg,mark:'ramp'}]`.
  - Every other track gives the `LegendKey` list of the old getter.

- [ ] **Step 1: Write the failing tests** under `describe('legend')`. The footer tests mock `getContext` with a recorder of `fillRect`, `globalAlpha` sets and `setLineDash`.

```ts
it('box, line and ramp marks draw on the 16 px canvas',()=>{/* footer().legend([{name:'T',keys:[{label:'a',color:'#111111'},{label:'b',color:'#222222',mark:'line'},{label:'c',color:'#333333',mark:'ramp'}]}],LIGHT): fillRect(0,4,16,8), fillRect(0,7,16,2), 8 fillRects at x 0,2,...,14 with alpha 0.125 to 1; data-mark 'box','line','ramp' */});
it('color keys never dedupe across groups, legend keys still do',()=>{/* 2 groups each with 'signal-pos' and {label:'a',color:'#111111'}: [data-key=signal-pos] count 1, [data-tag] count 2 */});
it('a box in c.bg draws dashed and an unknown mark draws as box',()=>{/* color LIGHT.bg: setLineDash([2,2]) and 4 lines; mark 'arc' as never: fillRect(0,4,16,8) */});
it('a multi-signal track lists one key per source, line in overlay, box in stacked, 2 ramps in heatmap, and not loaded for a failed source',async()=>{/* through mk: srcs(3): [data-tag] texts 's1','s2','s3' marks line; layout stacked: box; srcs(13): 'above zero','below zero' marks ramp; bad10 (Task 11) in stacked: the 4th text is 'bad, not loaded' */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t legend`
Expected: FAIL. `ColorKey` items are not drawn and `legend` is a getter.

- [ ] **Step 3: Implement**, then change `tests/browser-junctions.test.ts:322` to `m.tv().legend(LIGHT).some(k=>typeof k==='string'&&k.startsWith('junction'))`, importing `LIGHT` from `../src/browser/colors` if the file lacks it. The Appearance paragraph and the UI spec legend keys add the same 2 lines. A multi-signal track lists its sources by name with their colors, a line mark in the line style and a box otherwise. A heatmap lists 2 ramp keys, `above zero` and `below zero`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; `tests/browser-tags.test.ts` and the 1-region baseline pass unchanged. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/painter.ts src/browser/footer.ts src/browser/track-view.ts src/browser/browser.ts tests/browser-junctions.test.ts tests/browser-multi-signal.test.ts docs/reference/genome-browser.md docs/superpowers/specs/2026-12-06-genome-browser-ui.md
git commit -m "Add color keys with box, line and ramp marks to the legend and list the sources of a multi-signal track"
```

### Task 13: Pointer readout and the Enter text (shared piece 3)

**Files:**
- Modify: `src/browser/painter.ts` (add `ReadLine`, `readout`, which only dispatches by type), `src/browser/draw/signal.ts` (add `TIP_MAX`, `lineTexts`, `readSignal`, which cuts at `TIP_MAX`)
- Modify: `src/browser/browser.ts` (`point` `:260-273`, `enter` `:616-620`)
- Modify: `src/browser/dialogs.ts:10` (shortcuts row)
- Modify: `docs/reference/genome-browser.md` (Keyboard `:286`), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 7, the Enter row at `:741`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('readout')`)

**Interfaces:**
- Consumes: `valText` (Task 8); `Cell.last`, `Cell.drawn` (Task 10); `SeriesInfo.bad` (Task 11).
- Produces:

```ts
// painter.ts
export interface ReadLine{text:string;color?:string}
/** The values under x,y of one drawn cell, for the pointer tip. [] for a type without a readout. */
export function readout(d:TrackData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,x:number,y:number):ReadLine[];
// draw/signal.ts
/** The most lines a readout returns (the limit of the spec's Limits table). */
export const TIP_MAX=12;
/** `<name> <value>` of every source at bin i, in config order: valText, or `not loaded` for a failed source. */
export function lineTexts(d:SignalData,o:DrawOpts,i:number):string[];
/** The lines of `readout` for signal data of 2 or more series: one per source up to `TIP_MAX`, else the row under y. `readout` calls it, so `painter.ts` imports it as it imports `drawSignal`. */
export function readSignal(d:SignalData,v:ViewWindow,h:number,o:DrawOpts,x:number,y:number):ReadLine[];
```

- `readout` returns `[]` unless `d.type==='signal'` and `d.series>1`.
  - The bin under `x` is `floor((x-x0)/sx)`, with `x0` and `sx` as at `draw/signal.ts:13` but over the row length `w=d.values.length/d.series` (Task 8); outside the data it reads NaN.
  - Up to `TIP_MAX` sources it gives one line per source, `{text:lineTexts(...)[k],color:o.series[k].color}`.
  - Above it, one line, the row `min(n-1,floor(y*n/h))` (P17).
  - `x` and `y` are CSS pixels from the column's left edge and the track body's top; `h` is the track height.
- The tip:
  - `point` adds one `div[data-read]` after the `n` span of `browser.ts:267`, cleared on each move.
  - For the track and pane under the pointer, it fills one child per line from `readout(cell.last,{...view,width:W},tv.height,cell.drawn,this.colors,x,y)`.
  - A line with `color` starts with `span` of classes `gb:inline-block gb:size-2 gb:mr-1` and `style.background` set to the color.
  - Nothing shows when `last` or `drawn` is undefined.
- Enter, on a focused track with `t.sources`:
  - It writes `${tv.name} at ${contig}:${num(p+1)}: ${lineTexts(d,o,i).join(', ')}` to `this.sr` (`browser.ts:120`) and returns.
  - `p` is `Math.floor((v.start+v.end)/2)` of the active region, `i` the bin of `p` in its cell's `last`, and `num` the `dom.ts` thousands helper.
  - Without data it writes nothing. A track without `t.sources` acts as today.
- `dialogs.ts:10` row text: `Open the detail of that item, or read the values of a multi-signal track`.

- [ ] **Step 1: Write the failing tests** under `describe('readout')`:

```ts
it('readout lists one line per source up to 12, with color, in config order',()=>{/* 3 rows of 1,2,3 per bin, o.series S3: lines [{text:'a 1',color:'#111111'},{text:'b 2',...},{text:'c 3',...}] */});
it('above 12 it gives the line of the row under the pointer',()=>{/* 13 rows, h 130: y 15 gives the line of row 1; y 129.9 row 12 */});
it('NaN reads no data and a failed source not loaded',()=>{/* row 0 NaN: 'a no data'; series[1].bad: 'b not loaded' */});
it('readout gives [] for a single-source signal track and other types',()=>{/* series absent: []; a feature data: [] */});
it('the tip shows the readout lines after the position, each with an 8 x 8 swatch',async()=>{/* follow the tip test of tests/browser-reads.test.ts:459: pointermove over the Set track (srcs(3)): .ak-tip [data-read] > div count 3; its first span's style.background is LIGHT.series[0] */});
it('Enter on a focused multi-signal track writes every value to the live region',async()=>{/* srcs(3) as Set, locus chr1:1-2,000; keydown Enter on the track: the [aria-live] text matches /^Set at chr1:1,001: s1 (-?[\d.]+|no data), s2 .+, s3 .+$/ */});
it('Enter on a single-source signal track writes nothing',async()=>{/* {url:H+'signal.bw',name:'One'}: the live region text stays '' */});
it('the shortcuts sheet names the multi-signal Enter',()=>{/* the Tracks rows of dialogs.ts hold 'Open the detail of that item, or read the values of a multi-signal track' */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t readout`
Expected: FAIL, `readout` is not exported.

- [ ] **Step 3: Implement.** Keyboard docs and UI spec section 7 Enter row: on a focused track with 2 or more sources, Enter writes `<track> at <contig>:<pos>: <name> <value>, ...` for the center of the active region to the live region, in config order. A single-source signal track does nothing.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; `tests/docs-genome-browser.test.ts` passes with the edited UI spec. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/painter.ts src/browser/draw/signal.ts src/browser/browser.ts src/browser/dialogs.ts docs tests/browser-multi-signal.test.ts
git commit -m "Show the value of each source in the pointer tip and read them out on Enter"
```

### Task 14: Track menu rows

**Files:**
- Modify: `src/browser/menu.ts` (`MenuHooks` `:6`, `seg` `:11`, the signal branch `:104-115`)
- Modify: `src/browser/browser.ts` (`menu` `:557`: the `set` hook and a `retry` hook)
- Modify: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 4, after the Signal row at `:579`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('menu')`)

**Interfaces:**
- Consumes: `layoutOf`, `scaleOf`, `styleOf`, `STACK_MAX` (Tasks 4, 8); `sigHeight` (Task 10); `TrackView.bad` (Task 11); `TrackView.series` (Task 10).
- Produces:
  - `MenuHooks` gains `retry():void`. The browser's hook calls `this.open(tv)`, which reopens the whole track and clears `bad` and `said` (P14).
  - `seg(label,opts,on,pick,off?:string[],desc?:string)`: a value in `off` gets `aria-disabled="true"` and `aria-describedby=desc`; a click on it does nothing, and Left and Right skip it.
  - The browser's `set` hook: a patch with `layout` on a track with `t.sources` also calls `tv.setHeight(sigHeight(n,layoutOf(n,p.layout),this.large))` before `setOptions`, as `frames` does.
- Rows for a track with `t.sources`, in this order, with `l=layoutOf(n,o.layout)`:
  - Layout: a segmented control of Overlay, Stacked and Heatmap with `l` checked. It writes `layout`. Above 12 sources, Overlay and Stacked are in `off`, and a `note('Heatmap above 12 sources')` follows with an `id` that `desc` names.
  - Summary as today.
  - Style as today, checked `styleOf(l,o.style)`; not shown when `l` is `heatmap`.
  - Scale: Shared, Each and Fixed. Fixed shows the Range row of `menu.ts:111` in its slot and writes `min` and `max`. Shared and Each write `{scale:v,min:undefined,max:undefined}`. Checked: `fixed` when `min` or `max` is set, else `scaleOf(l,o.scale)`.
  - Sources: a `ul` of classes `gb:max-h-[288px] gb:overflow-y-auto` with one `li` per source: a swatch span (classes `gb:inline-block gb:size-2 gb:mr-1`, `style.background` the source color) and the name. A failed source adds `span.ak-chip[data-tone=danger]` with its code, then its message.
  - Retry failed sources: an `item('Retry failed sources',()=>hk.retry())`, shown when `tv.bad.size>0`.
- A track without `t.sources` keeps the rows of `menu.ts:104-115` unchanged.
- `top(tv)` (`menu.ts:61-63`) already scans every packed value, so the Fixed fields of a multi-signal track start from the largest value of all sources. Leave it as it is.

- [ ] **Step 1: Write the failing tests** under `describe('menu')`. Open with `m.btn('Set track menu').click()` and read `m.dialog('Set track menu')`.

```ts
it('a track with 3 sources shows Layout, Summary, Style, Scale and Sources, and a single-source track keeps Auto and Fixed',async()=>{/* radiogroup aria-labels ['Layout','Summary','Style','Scale']; Scale buttons 'Shared','Each','Fixed'; 3 li; a track of sources [{url:H+'signal.bw',name:'One'}] (1 entry): Scale buttons 'Auto','Fixed', no Layout */});
it('Layout writes layout and the default height, and sends no fetch',async()=>{/* srcs(3): click Stacked: options.layout 'stacked', height 108; fetch spy count unchanged */});
it('above 12 sources Overlay and Stacked are aria-disabled with the note as description',async()=>{/* srcs(13): both buttons aria-disabled 'true', aria-describedby the id of the element reading 'Heatmap above 12 sources'; a click leaves layout unset */});
it('Style hides in heatmap',async()=>{/* srcs(3) with layout heatmap: no Style radiogroup */});
it('Scale Shared, Each and Fixed write scale, min and max',async()=>{/* Each: scale 'each'; Fixed: min 0 and max set, Range row shown; Shared: scale 'shared', min and max deleted */});
it('Sources lists each source with its swatch, a failed one with its code and message, and the list scrolls past 12',async()=>{/* bad10: 10 li, li 3 holds chip text 'format'; the ul has class gb:overflow-y-auto */});
it('Retry failed sources reopens the whole track',async()=>{/* bad10: spy BrowserWorker.prototype.open; click Retry failed sources: 1 more open call */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t menu`
Expected: FAIL, the signal branch shows Auto and Fixed only.

- [ ] **Step 3: Implement.** UI spec section 4: a row `Multi-signal` after Signal, listing Layout, Summary, Style (hidden in heatmap), Scale (Shared, Each, Fixed), Sources and Retry failed sources. The Layout note reads `Heatmap above 12 sources`, and a layout change sets the layout's default height.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS. Then the SIZE command; record the 6 figures (spec estimate: about 390 entry bytes).

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/menu.ts src/browser/browser.ts docs/superpowers/specs/2026-12-06-genome-browser-ui.md tests/browser-multi-signal.test.ts
git commit -m "Add the Layout, Scale, Sources and Retry rows to the menu of a multi-signal track"
```

### Task 15: Session, local sources and reopen

**Files:**
- Modify: `src/browser/session.ts` (`STATE_KEYS` `:9`, `portable` `:76-81`, `localOf` `:83-86`)
- Modify: `src/browser/selector.ts` (`LocalFile` `:7`, the local row `:63-67`)
- Modify: `src/browser/browser.ts` (`reopen` `:527-532`, the start-up filter at `:935`)
- Modify: `docs/reference/genome-browser.md` (Session and sharing `:355`)
- Test: `tests/browser-multi-signal.test.ts` (`describe('session')`)

**Interfaces:**
- Consumes: `sourcesMissing(track,names)`, `line` (Task 4, `src/browser/msg.ts`); `ALLOWED.layout`, `ALLOWED.scale` (Task 4), which `ENUM` (`session.ts:12`) already spreads.
- Produces:
  - `STATE_KEYS` gains `layout` and `scale`, written only when set. The `gb` hash carries nothing else of the sources.
  - `portable(c)`: with `sources`, each source copies with a `File` turned into `local: <name>` and a `File` index dropped. URL and text sources stay as they are.
  - `localOf(c)` of a track whose `sources` hold a `local`:
    - `id` is `c.id??fnv8('local:'+locals.join('\0'))`, and `name` is `c.name??locals[0]`;
    - `files` lists up to 3 local names joined by `, `, then ` and ${n-3} more`;
    - `config` is `c`.
  - `LocalFile` gains `note?:string`. The selector shows it as a `p` of classes `gb:text-xs gb:text-warn gb:truncate` with `data-note`, under `files`.
  - `reopen(id,fs)`, for a row whose `config.sources` holds a `local`:
    - Each `local` source matches the picked file of the same name. One pick must hold every named file.
    - A missing name sets `l.note=line(sourcesMissing(l.name,missing))`, refreshes the selector and opens nothing.
    - Otherwise it calls `addTrack({...l.config,id:l.id,name:l.name,sources:...})` with each `local` replaced by `file`. URL sources stay URLs.
  - The start-up filter (`browser.ts:935`) also sends to `wait` a track whose `sources` hold a `local`.

- [ ] **Step 1: Write the failing tests** under `describe('session')`, with the Task 10 harness:

```ts
it('layout and scale round trip in the hash and the state holds no source data',async()=>{/* Set srcs(3) with layout 'stacked', scale 'shared': getState().tracks[0] has layout and scale; readHash(writeHash(state,'')) equals it; JSON.stringify(state) holds neither 's1' nor 'text' nor 'chr1\t' */});
it('exportSession turns File sources into local names and drops File indexes',async()=>{/* sources [{file:new File([bg(0)],'a.bedgraph'),name:'a'},{text:bg(1),format:'bedgraph',name:'b',index:new File([''],'b.tbi')}]: exported sources [{local:'a.bedgraph',name:'a'},{text:..., format:'bedgraph',name:'b'}] */});
it('a restored track with local sources waits as one row listing 3 names, then and N more',async()=>{/* config tracks [{name:'Set',sources:[{local:'a.bw'},{local:'b.bw'},{local:'c.bw'},{local:'d.bw'},{url:H+'signal.bw'}]}]: 1 [data-local] row, its files text 'a.bw, b.bw, c.bw and 1 more', no Set track, and checkConfig(config) toEqual [] with m.errors empty */});
it('setState with layout overlay on 50 sources keeps the value and draws heatmap',async()=>{/* srcs(50) as Set; vi.spyOn(CanvasPainter.prototype,'pixels'); setState with Set's layout 'overlay': options.layout stays 'overlay', and after 2 frames pixels was called with rows 50 */});
it('a pick with every named file opens the track, and one missing shows sourcesMissing and opens nothing',async()=>{/* reopen(id,[a,b,c]) with d.bw missing: row note text line(sourcesMissing('Set',['d.bw'])), no track; reopen with all 4: the Set track opens with 5 sources */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t session`
Expected: FAIL. `layout` is missing from the state, and the local track fails to place.

- [ ] **Step 3: Implement.** Session docs: `layout` and `scale` are state keys. Source URLs, file names and colors stay out of the hash and the share link. A session file turns `File` sources into `local` names, and the track waits for one pick that holds every named file.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; `tests/browser-session.test.ts` passes with the 0.7.0 `live` edit of Task 4 and no further change. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/session.ts src/browser/selector.ts src/browser/browser.ts docs/reference/genome-browser.md tests/browser-multi-signal.test.ts
git commit -m "Save layout and scale in the state and reopen local sources from one pick"
```

### Task 16: Export label column

**Files:**
- Modify: `src/browser/export.ts` (`paintFigure` `:29-62`, the label column `:50-51`)
- Modify: `src/browser/browser.ts` (`figure` `:883-888`: `series` in the options of each track)
- Test: `tests/browser-multi-signal.test.ts` (`describe('export')`)

**Interfaces:**
- Consumes: `TrackView.series(c)` (Tasks 10, 11); `layoutOf` (Task 4); `Figure` (`export.ts`).
- Produces:
  - `figure()` adds `series:tv.series(this.colors)` to the `opts` of a track with `t.sources`, so the figure draws the source colors of the screen.
  - In the label column of a track whose `opts.series` has 2 or more entries, after the `sub` line at y 31:
    - Line j (from 0) has its baseline at `31+(j+1)*(c.textXs+4)`. It draws an 8 x 8 swatch rect at `12,baseline-8` in the source color and the name at x 24 in the `small` font.
    - Lines stop at the last baseline at or above `t.h-4`. When sources remain, that last line reads `and ${rest} more` without a swatch.
    - In heatmap with rows of 12 px or more (`t.h/n>=12`), names sit beside their rows: name k at x 24, baseline `Math.floor(k*t.h/n)+c.textXs`, with its swatch. The list then does not draw.
  - The 3 px stripe at `export.ts:50` keeps the signal swatch.

- [ ] **Step 1: Write the failing tests** under `describe('export')`, with `S3` of Task 8 (top level). Build a `Figure` by hand from `labelWidth(1280)`, `LIGHT` and one signal track, then parse the text nodes of `figureSvg(f)` (`<text ... y="...">name</text>`).

```ts
it('the label column lists the sources under the track name with a swatch each',()=>{/* opts.series S3, h 80: texts 'a','b','c' after the name and sub, at baselines 46, 61, 76 (textXs 11), 3 rects of 8 x 8 */});
it('lines stop at the track height and the last reads and N more',()=>{/* 10 sources, h 80: 'a','b','and 8 more' */});
it('in heatmap with rows of 12 px or more each name sits beside its row',()=>{/* 13 sources, layout heatmap, h 156: 13 names in order, baselines 11, 23, ... 155 */});
it('the 3 px stripe keeps the signal swatch',()=>{/* a rect of width 3 filled LIGHT.signal.pos */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-multi-signal.test.ts -t export`
Expected: FAIL, only the name and sub draw.

- [ ] **Step 3: Implement** the label lines and the `series` option of `figure()`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; the figure tests of `tests/browser-final-fixes.test.ts`, `browser-highlights` and `browser-regions` pass unchanged. Then the SIZE command; record the 6 figures.

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/export.ts src/browser/browser.ts tests/browser-multi-signal.test.ts
git commit -m "List the sources of a multi-signal track in the label column of the SVG and PNG figures"
```

### Task 17: JBrowse import and CLI check

**Files:**
- Modify: `src/browser/jbrowse.ts` (`TYPES` `:5`, `SKIP` `:7`, the track loop `:130-154`, `ORD.trk` `:174`)
- Create: `tests/fixtures/browser/jbrowse/multi.json`; Modify: `tests/fixtures/browser/jbrowse/skips.json` (remove the `multi` track at `:218`)
- Modify: `tests/jbrowse-import.test.ts` (`:147-148`, `:252-253`), `tests/browser-fixtures.test.ts:39` (its list of the files in `tests/fixtures/browser/jbrowse` gains `multi.json` between `full.json` and `session.json`)
- Modify: `src/browser-cli/check.ts` (`targets` loop `:166`), `tests/cli-check.test.ts`
- Modify: `docs/reference/genome-browser-guide.md` (`:570`, `:578`), `docs/reference/genome-browser-cli.md` (`--config` row `:128`, import table `:173-186`)

**Interfaces:**
- Consumes: `SourceConfig`, `SignalLayout` (Task 4); `okColor`, `SRC_MAX`, `STACK_MAX` (Task 4); `at()`, `loc()`, `ADS`, `many()`, `sk()` of `jbrowse.ts`.
- Produces:
  - `TYPES` loses `MultiQuantitativeTrack`. A track whose adapter type is `MultiWiggleAdapter` imports as `{id,name,type:'signal',sources,layout?,style?}`.
  - Sources:
    - Each `subadapters` entry whose type is in `ADS` with type `signal` (`BigWigAdapter`, `BedGraphAdapter`, `BedGraphTabixAdapter`) becomes `{url,index?,format,name?,color?}`, keys in that order. The location comes from the `ADS` key through `at()`, the index as the loop at `:150-151` reads it.
    - `name` carries over, and `color` only when `okColor` passes.
    - Each string of `bigWigs` becomes `{url,format:'bigwig'}`, resolved against `baseUri` through `loc()`.
    - Sources past 64 are not imported.
  - Layout:
    - It comes from the first display whose type is `LinearWiggleDisplay` or `MultiLinearWiggleDisplay`. `mark: 'rect'` gives `heatmap`, `rows: ''` gives `overlay`, and `rows: 'source'`, no `rows` or no display give `stacked`.
    - `rows` as an object gives `stacked` plus a skip line. `mark` `line`, `point` and `bar` set `style` to `line`, `points` and `bars`.
    - With more than 12 sources no `layout` is written.
  - New `SKIP` entries (texts checked on 2026-12-17 against `tests/jbrowse-import.test.ts` and the `ACT` rule of `tests/messages.test.ts:31`):

```ts
subadapterType:'a multi-signal track reads BigWig and bedGraph sources only; convert the other files to BigWig and add them to the sources of the track in browser.json',
samplesTsvLocation:'a sample sheet does not map and each source is named in the config; set name on each source of the track in browser.json',
group:'source groups do not map and the sources draw in config order; split each group into its own track in browser.json',
manySubadapters:'a track holds at most 64 sources and the first 64 are imported; split the rest into more tracks in browser.json',
rowsField:'rows grouped by a metadata field do not map and the sources draw stacked in config order; split each group into its own track in browser.json',
```

  - Skip lines: `track <id> source <k> (<type>)` with `subadapterType` (k from 1), `samplesTsvLocation of track <id>`, `group of track <id>`, `track <id> (<n> sources)` with `manySubadapters`, and `rows of track <id>` with `rowsField`. `displays` keeps its line (P22).
  - `ORD.trk` is `['id','name','type','sources','layout','scale','format','url','index']` (P21).
  - `targets()` in `check.ts` also runs `trk` on each source with a string `url`, with the source's `format` and `index`.
- Field names follow 2 public pages: `https://jbrowse.org/jb2/docs/config_guides/quantitative_track/` and `https://jbrowse.org/jb2/docs/config/multiwiggleadapter/`. Re-read them before coding. Never open JBrowse, igv.js or `@gmod` source. If a page names a field differently from this task, follow the page, change the fixture to match, and list the difference in the task report.

- [ ] **Step 1: Write the fixture and the failing tests.** `multi.json` holds an `hg38` assembly copied from `skips.json` and these tracks, all URLs under `D='https://example.org/data/'`. Each track has `trackId` and `name` equal to the label below, `assemblyNames: ['hg38']`, type `MultiQuantitativeTrack` and adapter type `MultiWiggleAdapter`. A subadapter is `{type,<ADS location key>:{uri,locationType:'UriLocation'},name?,color?}`, as `skips.json` writes a location:
  1. `multi`: subadapters `BigWigAdapter` A (`name:'A'`, `color:'#123456'`, file `a.bw`), `BedGraphTabixAdapter` B (`name:'B'`, file `b.bedgraph.gz`, `index:{location:{uri:D+'b.bedgraph.gz.tbi',locationType:'UriLocation'}}`), `BamAdapter` R (`name:'R'`), and `BigWigAdapter` C (`name:'C'`, file `c.bw`, `color:'url(x)'`, `group:'g1'`). Also `samplesTsvLocation` on the adapter, and `displays:[{type:'LinearWiggleDisplay',mark:'rect'}]` on the track. Give the tracks 2 to 5 the same display shape, with the `rows` or `mark` value named below.
  2. `bw`: `bigWigs` `[D+'x.bw',D+'y.bw']`, display `rows:''`.
  3. `rel`: adapter `baseUri` `D` with `bigWigs` `['z1.bw','z2.bw']`, no display.
  4. `rowsf`: 2 `bigWigs`, display `rows:{field:'group'}`.
  5. `marks`: 2 `bigWigs`, display `mark:'point'`.
  6. `many`: 65 `bigWigs` `D+'m'+i+'.bw'`.

In `tests/jbrowse-import.test.ts` add `describe('multi')`:

```ts
const r=imp('multi');
it('a MultiQuantitativeTrack imports as one signal track with its sources and layout',()=>{
  expect(r.config.tracks!.slice(0,5)).toEqual([
    {id:'multi',name:'multi',type:'signal',sources:[{url:D+'a.bw',format:'bigwig',name:'A',color:'#123456'},{url:D+'b.bedgraph.gz',index:D+'b.bedgraph.gz.tbi',format:'bedgraph',name:'B'},{url:D+'c.bw',format:'bigwig',name:'C'}],layout:'heatmap'},
    {id:'bw',name:'bw',type:'signal',sources:[{url:D+'x.bw',format:'bigwig'},{url:D+'y.bw',format:'bigwig'}],layout:'overlay'},
    {id:'rel',name:'rel',type:'signal',sources:[{url:D+'z1.bw',format:'bigwig'},{url:D+'z2.bw',format:'bigwig'}],layout:'stacked'},
    {id:'rowsf',name:'rowsf',type:'signal',sources:[/* 2 */],layout:'stacked'},
    {id:'marks',name:'marks',type:'signal',sources:[/* 2 */],layout:'stacked',style:'points'}]);
});
it('65 subadapters import 64 sources with one skip line and no layout',()=>{/* tracks[5].sources length 64, 'layout' in tracks[5] false; has('track many (65 sources)',SKIP.manySubadapters) */});
it('the parts that do not map are named once each',()=>{/* has('track multi source 3 (BamAdapter)',SKIP.subadapterType); samplesTsvLocation of track multi; group of track multi; rows of track rowsf; a displays line */});
it('orderConfig puts sources, layout and scale after type, and source keys in the order url, index, format, name, color',()=>{/* JSON.stringify(orderConfig(r.config).tracks![0]) starts '{"id":"multi","name":"multi","type":"signal","sources":[{"url":' and the 2nd source string has url before index before format before name */});
```

Change `:147` to `the 6 other track types and an unknown adapter are skipped` and drop `['multi','MultiQuantitativeTrack']` from `:148`. Make `:252` read `all 8 fixtures` and add `'multi'` to the list at `:253`. In `tests/cli-check.test.ts`, add `--config probes the url of each source` after the test at `:139`. In `beforeAll`, beside the `/h/browser.json` route, add `add('/h/s1.bw',Uint8Array.of(0x26,0xfc,0x8f,0x88,0,0,0,0))`, the same for `/h/s2.bw` (the bytes of `/a.bw`), and `R.set('/h/multi.json',file(new TextEncoder().encode(JSON.stringify({tracks:[{sources:[{url:'s1.bw'},{url:'s2.bw'}]}]})),{}))`. The test runs `check(['--config',U('/h/multi.json'),'--base',`${base}/h/`,'--json'],t.io)` and expects the `url` list of the result to equal `[`${base}/h/s1.bw`,`${base}/h/s2.bw`]`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/jbrowse-import.test.ts tests/cli-check.test.ts tests/messages.test.ts`
Expected: FAIL, the multi tracks are skipped as `MultiQuantitativeTrack`.

- [ ] **Step 3: Implement**, then the docs:
  - guide: remove the `skipped track multi (MultiQuantitativeTrack): ...` line at `:570`, and make `:578` read `wrote skipped.json (2 tracks, 21 skipped parts)`;
  - CLI page `--config` row: also the URLs of `sources`;
  - import table: a row `MultiQuantitativeTrack` with `MultiWiggleAdapter`, which becomes a signal track with `sources`, a `layout` from its display, and up to 64 sources.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; `tests/docs-genome-browser-guide.test.ts` runs the import block and matches 21. Then the SIZE command: `jbrowse.js` near 5,780 (its row 6,144 stays until Task 19). Record the 6 figures and the `cli.js` gzip from the same `sizeRows` output (add `'cli.js'` to the list for this run).

SIZE command:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))if(['index.js','element.js','browser-worker.js','formats.js','jbrowse.js','style.css'].includes(x.entry))console.log(x.entry,x.gzip)"
```

Stop and report to the controller if `element.js` passes 88,139. Past 83,696, say so in the report and go on.

- [ ] **Step 5: Commit**

```bash
git add src/browser/jbrowse.ts src/browser-cli/check.ts tests/fixtures/browser/jbrowse tests/jbrowse-import.test.ts tests/browser-fixtures.test.ts tests/cli-check.test.ts tests/fixtures docs/reference/genome-browser-guide.md docs/reference/genome-browser-cli.md
git commit -m "Import JBrowse multi-wiggle tracks as signal tracks with sources and probe source URLs in check"
```

### Task 18: Benchmark gates and Playwright specs

**Files:**
- Modify: `scripts/genome-browser-benchmark.mjs` (`port` `:11`, a scenario after `regions8` `:206-208`, 2 gates after `:311`)
- Modify: `tests/genome-browser.spec.ts` (a new `describe('release 3c in the demo')`)
- Modify: `docs/reference/genome-browser-guide.md` (a multi-signal example section)

**Interfaces:**
- Consumes: every earlier task; `window.B.open(c,k)`, `win(n,w)`, `pan()` and `lim` of the benchmark; `open`, `settle`, `track`, `audit` of the spec (`tests/genome-browser.spec.ts:8-31`).
- Produces:
  - `port = 4191` becomes `port = +(process.env.AK_PORT || 4191)`, byte for byte as P18 gives it.
  - Scenario `multi50`: `{assembly:asm,tracks:[{name:'Multi 50',sources:Array.from({length:50},(_,i)=>({url:D+'signal.bw?k='+i}))}],locus:win(8,3000)}` opened with `k=8`. `out.multi50={cold:{loadMs},layout:await layoutOf(),pan:await pan(0,30000)}`, where `layoutOf` is `()=>page.evaluate(()=>{const k=window.b.tracks[0].legend(window.b.colors)[0];return k?.mark==='ramp'?'heatmap':k?.mark==='line'?'overlay':'stacked';})`: the first legend key of a heatmap is a ramp, of overlay a line, of stacked a box (Task 12).
  - Scenario `multi12`: 12 sources the same way, 1 region on `chr1:5001-15000`, the locus of the `tracks20` scenario (`:187`). `out.multi12` has the same shape with `layout` `stacked`.
  - Gates: `gate('multi-signal 50 sources heatmap 8 regions pan p95 ms',H.multi50.pan.p95FrameMs,lim,H.multi50.layout==='heatmap'&&H.multi50.pan.p95FrameMs<=lim)` and `gate('multi-signal 12 sources stacked pan p95 ms',H.multi12.pan.p95FrameMs,lim,H.multi12.layout==='stacked'&&H.multi12.pan.p95FrameMs<=lim)`.

- [ ] **Step 1: Write the Playwright tests**, Chromium and WebKit. `bgText(start,k)` gives 2,000 lines of 10 bp from `start` on the demo's contig, with value `Math.sin(i/37+k)*10`. Read the contig and start from `browser.getLocus()`.

```ts
test.describe('release 3c in the demo',()=>{
  test('10 text sources switch layouts, show 10 tip lines and read out on Enter',async({page})=>{/* open; addTrack {name:'Multi',sources:10 text sources}; settle(page,7); the demo runs size 'large' (examples/browser/main.ts:24), so menu Stacked: track body height 450; Heatmap: 75; Overlay: 72; hover the middle of the Multi track: .ak-tip [data-read] > div count 10; focus the track and press Enter: [aria-live=polite] text starts 'Multi at ' and holds 9 ', ' */});
  test('heatmap canvas pixels of 2 rows read back within 2 per channel of the ramp',async({page})=>{/* 2 sources, constant 10 and constant -5, layout heatmap, min -10, max 10; read the track canvas with getImageData at the middle of each row (times devicePixelRatio); expected row 0 = --ak-signal-pos, row 1 = --ak-signal-neg at alpha 128/255 over --ak-bg; each channel within 2 */});
  test('axe finds no violation with a multi-signal track, its menu and the tip open',async({page})=>{/* add the 10-source track, open its menu, hover for the tip, audit(page) */});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `AK_PORT=4194 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && AK_PORT=4194 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser.spec.ts -g "release 3c" --project=chromium`
Expected: PASS, since Tasks 1 to 17 built the features. A failure here is a defect of an earlier task: report it with the failing assertion and do not change `src/` in this task.

- [ ] **Step 3: Benchmark.** Add the port line, the 2 scenarios and the 2 gates, then run:

`AK_PORT=4194 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`

Expected: 24 of 24 gates pass. The report lists `multi50` and `multi12` p95 against `lim`. Stop rule: if either fails, stop and report the measured p95 to the controller; no fallback is built (spec). Then `git checkout docs/genome-browser-benchmark-results.json` (P20).

- [ ] **Step 4: Verify.** Add a guide section `Many signal files in one track`: a config with 3 BigWig `sources`, a `layout` line, and one sentence each on the default layout by count, the scale and the 64-source limit. Then run:

`AK_PORT=4194 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:browser && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`

Expected: Chromium all pass; WebKit all pass or the RR-8 load timeout only; `tests/docs-genome-browser-guide.test.ts` passes with the new section.
Then run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:coverage`. Knip flags an export that nothing outside its own module reads (`OVERLAY_MAX`, `Flat`, `SVG_CELLS`, `TIP_MAX`, `SeriesInfo`); a test import counts as a read, so add the test or drop the `export`. Coverage stays at or above 90 / 85 / 90 / 95; add the missing test cases in this task, not in Task 19. Task 19 then needs no `src` edit.

- [ ] **Step 5: Commit**

```bash
git add scripts/genome-browser-benchmark.mjs tests/genome-browser.spec.ts docs/reference/genome-browser-guide.md
git commit -m "Gate multi-signal pans at 50 sources in 8 regions and 12 stacked, and test them in Chromium and WebKit"
```

### Task 19: Size rows, performance, changelog, counts and gates (after the rebase)

The controller rebases the branch onto master (prep, 3a and 3b merged) before this task and resolves the conflicts of the Rebase notes.

**Files:**
- Modify: `packages/genome-browser/size-budget.json`, `docs/performance.md` (the size table under `### Release 2c gates` in place, and a new `### Release 3c gates`), `CHANGELOG.md`, `docs/genome-browser-benchmark-results.json` (the new run), `tests/docs-genome-browser.test.ts` (a new test in the 3c describe of Task 1)
- Create: `docs/genome-browser-benchmark-results-3c.json`, the frozen 3c run, in the pattern of 3a's R21

**Interfaces:**
- Consumes: the rebased branch; the figures of each task report.

- [ ] **Step 0: Check the rebase.** `tests/fixtures/browser/one-region.json` was re-recorded on master at the rebase point (Rebase notes), and `tests/browser-one-region.test.ts` passes on the head. `git log --oneline master..HEAD` lists only 3c commits, and `git merge-base --is-ancestor master HEAD` exits 0. `ORD.trk` in `src/browser/jbrowse.ts` ends `'category','metadata'`. The guide import block ends `(2 tracks, 20 skipped parts)`. `DRAWN` holds `layout`, `scale`, `modThreshold` and `modCode`. `STATE_KEYS`, the `ALLOWED` pin, the 0.7.0 `live` list, `tests/browser-fixtures.test.ts:39`, `paint`, `point` and `setTruncated` read as the Rebase notes give them. `grep -L 'pixels' $(grep -ln 'implements Painter' tests/*.ts)` prints nothing, so 3b's `tests/browser-mods-draw.test.ts` and `tests/browser-mods.test.ts` carry the stub. `grep -c 'process.env.AK_PORT' scripts/genome-browser-benchmark.mjs` prints 1. Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm ci && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`; expected PASS, since the 2c and 3a gate tests read their frozen files; `node scripts/check-size.mjs` may exit 1 until Step 1 raises the rows.
- [ ] **Step 1: Size rows.** Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build` and print every row:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"
```

  - `element.js` above 95,232, or any capped entry above its cap in `packages/genome-browser/size-caps.json`: stop and report the rows. Pick 1 (the selector behind `import()`) is the controller's call.
  - Otherwise, each row below its size rises to the next KiB above it, never past its cap; no row goes down. Re-measure `formats.js` and `jbrowse.js` and write them. The merged `jbrowse.js` holds 3a's `category` and `metadata` copy too: the spec expects its size near 6,242 and its row at 7,168.
  - Before figures: the rows of `git show master:packages/genome-browser/size-budget.json`, and the Size after column of 3b's `### Release 3b size rows` table. After figures: this run. Expected, from the overview ledger less prep's 1,206: `element.js` near 87,863 (89,069 less 1,206) and `browser-worker.js` near 34,895 (3b's 34,075 plus about 820). Report the 3c delta on `element.js` (after less before) against the estimate of 3,980.
  - `node scripts/check-size.mjs` exits 0.
- [ ] **Step 2: Benchmark results**, in the frozen-file pattern of 3a's R21. 3a's Task 10 already pointed the 2c test at `docs/genome-browser-benchmark-results-0.8.0.json` (22 gates) and its own test at `-3a.json` (27 gates). This task leaves both tests and both files alone and never creates `-0.8.0.json` again.
  1. `AK_PORT=4194 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`; expected 29 of 29 gates pass, exit 0.
  2. `cp docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-3c.json`.
  3. In the `describe('genome browser release 3c docs')` of Task 1, add:

```ts
it('records the 2 release 3c gates of the frozen results file in performance.md',()=>{
  const perf=read('docs/performance.md'),res=JSON.parse(read('docs/genome-browser-benchmark-results-3c.json')),i=perf.indexOf('### Release 3c gates'),sec=perf.slice(i,perf.indexOf('\n## ',i));
  expect(i).toBeGreaterThan(0);expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(29);expect(sec).toContain('29 of 29');
  // the 2 gate rows, named as Task 18 names the gates: limit equals g.limit, measured equals g.value at its own decimals, result 'met', as the 3a test does
});
```

  `docs/performance.md` names `-3c.json` in backticks, never as a `](x.json)` link, since the `ships every benchmark JSON` test requires each linked JSON in `package.json` `files`.
- [ ] **Step 3: `docs/performance.md`.** Update the Size and Row cells of the table under `### Release 2c gates` in place, as prep, 3a and 3b do; its rows come first in the 2c slice, so the 2c size test reads them. Add a `### Release 3c gates` section after the sections of 3a and 3b and before `## Synteny atlas`, with:
  - the run line (machine, Node 22.14.0, Chromium version, refresh);
  - the 2 gates with limit, measured and `met`, and `29 of 29`;
  - a size table, `| Entry | Cap | Size | Row in size-budget.json |`, for the 8 capped entries plus `formats.js`, `jbrowse.js` and `cli.js`.
- [ ] **Step 4: `CHANGELOG.md`.** Under the existing `## Unreleased` (P23), append to the heading ``### Added: `@nuin/genome-browser` `` that 3a and 3b wrote (the 0.8.0 form of `CHANGELOG.md:57`); create it only when absent, and never add a second heading of one name:
  - signal tracks with `sources` (1 to 64 BigWig or bedGraph files), `layout` and `scale`;
  - the `--ak-series-1` to `--ak-series-8` tokens;
  - the tip line per source and the Enter read-out;
  - per-source failures with one `error` event each;
  - `FetchGate` in `formats.js`; `Painter.pixels`;
  - the JBrowse `MultiQuantitativeTrack` import; `check --config` probing source URLs.
  Under ``### Changed: `@nuin/genome-browser` ``, appended the same way, add a line for the refusal text `A track needs exactly one of url, file, text or sources` and for `exportSvg()` throwing past 200,000 heatmap cells. A line that quotes a byte figure uses the Step 1 figures.
- [ ] **Step 5: Gates**, each with the Node 22 PATH and `AK_PORT=4194`, at the branch head:
  - `npm test`, `npm run check`, `npm run check:quality`;
  - `npm run test:coverage`, at or above 90 / 85 / 90 / 95;
  - `npm run test:browser`: Chromium all pass; WebKit all pass or the RR-8 timeout only;
  - `node scripts/check-size.mjs`. Step 2 ran the benchmark; do not run it again, so the committed results file equals `-3c.json`;
  - `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`;
  - `git diff --stat master -- src/tokens.json src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts` prints nothing.
- [ ] **Step 6: Commit**

```bash
git add packages/genome-browser/size-budget.json docs/performance.md CHANGELOG.md docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-3c.json tests/docs-genome-browser.test.ts
git commit -m "Record the release 3c size rows, gates and changelog lines"
```

The PR body lists: the size rows raised with old and new values, the 2 gate figures, the spec rulings this plan changed (P3, P6, P7, P8, P10, P26), and the spec gaps of this plan.

## Spec coverage

| Spec item | Task |
|---|---|
| Config and API shapes, `place()` rules, option table | 4 |
| `layoutOf`, `scaleOf`, `OVERLAY_MAX`, `STACK_MAX` | 4 |
| Mixed formats, union contigs, contig mapping helper | 5 |
| Data flow open (shared map, composite key, allSettled, `bad`) | 5 |
| Data flow fetch (packed rows, NaN rows, rethrow rules) | 5 |
| Per-source budget, truncation | 6 |
| Packed typed arrays (shared piece 5) and the 3e contract | 2 |
| Fetch gate (shared piece 4) and its contract | 3, 6 |
| 256 MiB bedGraph pool | 6 |
| Scale shared, each, fixed; `trackScale` at 1 column; `figure()` | 10 |
| `SeriesInfo`, `Cell.drawn`, `Colors.series` | 1, 8, 10 |
| Overlay | 8 |
| Stacked, band plates, default height | 8, 10 |
| Heatmap, ramp, floor of n px, default height | 9, 10 |
| `Painter.pixels` (shared piece 2), SVG cap, dialog `try` | 7 |
| Legend `ColorKey` (shared piece 1) and its contract | 12 |
| Pointer readout (shared piece 3) and its contract | 13 |
| Menu rows | 14 |
| Partial failure: events, chip, `tv.err` | 11 |
| Export label column | 16 |
| Series tokens (shared piece 6), contrast, color vision | 1 |
| Keyboard and screen reader: Enter, shortcut row, `aria-label`, legend names | 11, 12, 13, 14 |
| Messages (5) and `badKey` cases | 4 |
| Limits table | 3, 4, 6, 7, 9, 13 |
| Session and state, local sources, reopen, start-up filter | 15 |
| `DRAWN` keys | 10 |
| JBrowse import | 17 |
| CLI check | 17 |
| Docs to update | 1, 3, 4, 6, 7, 11, 12, 13, 14, 15, 17, 18, 19 |
| Tests and fixtures (Vitest list) | 0 to 17 |
| Playwright | 18 |
| Benchmark `multi50`, `multi12` | 18 |
| 1 region unchanged | 0, then every task |
| Acceptance gates, size rows, changelog | 19 |

## Spec gaps

1. P3: one shared reader per key has one `OpenOptions`. The spec asks for a shared reader and also for every other track to fetch as at `9f33f33`; both cannot hold when a standalone track opens a source's file. The first opener decides.
2. P6: `checkConfig` does not report `sourceFormat`; the source fails at open through the partial-failure path instead.
3. P7: `addTrack` reports no `manySources` or `layoutForced`; only `checkConfig` at start does.
4. P1: the pool counts the bytes `TabixFile.mem()` plans, which for a gzip bedGraph without an index are compressed bytes, so the pool undercounts by the gzip ratio.
5. The spec names no worktree path; the controller supplies it.
6. The benchmark port is fixed at 4191 (`scripts/genome-browser-benchmark.mjs:11`), and the spec does not mention it; P18 reads `AK_PORT`.
7. P26: the spec makes a query failure per window and the events once per open; it does not say how long the chip and legend mark a source. The plan keeps the mark until reopen.
8. The spec gives no default name for a track of 2 or more sources (P25), and no rule for a source that lacks a contig in every window beyond a NaN row.
9. Mid-lane sizes lack `minifySyntax`, 3a and 3b, so they do not compare with the spec's projections; only Task 19 compares with the caps.
10. If `element.js` passes 95,232 after the rebase, pick 1 (the selector behind `import()`) needs the controller or the maintainer.
11. The layout of `docs/performance.md` and of the gate test after 3a and 3b is unknown until the rebase; Task 19 reads it then.
12. The JBrowse field names (`mark`, `rows`, `MultiLinearWiggleDisplay` beside `LinearWiggleDisplay`) come from the public pages; Task 17 re-reads them and follows the page where they differ.
13. `sourceFormat` names the path `sources[k]`, not `tracks[i].sources[k]`, since `place()` does not know the track index.

