# Pre-flight conflict scan: genome browser release 2b plan

Plan: `docs/superpowers/plans/2026-12-08-genome-browser-r2b.md` at `c3e9944`. Spec: `docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md`. Source read at the same commit. Read-only scan, 2026-12-08. No build, no Knip run, no Playwright run.

Row counts: kind 1 has 124 rows (13 with a conflict), kind 2 has 22 (19), kind 3 has 12 (9 defects), kind 4 has 11 (6), kind 5 has 25 (3). 17 distinct conflicts, labelled C1 to C17. 4 of the 19 kind 2 conflicts (Tasks 3, 4, 8, 16) come only through C5.

## Conflicts and the plan change for each

| ID | Tasks | File or name | Conflict | Change to the plan text |
|---|---|---|---|---|
| C1 | 9, 12 | `setLoci` error text | Task 9 Step 1 has `setLoci` throw `No contig or feature named zz` for an unknown name. Global Constraints and spec Messages give `setLoci` the token refusal text and keep the 0.7.0 text for `setLocus` only. | Task 9 test: `setLoci(['chr1:1-100','zz'])` throws `zz is not a contig or a name; 1 of 2 regions found.` Move that string from "(Task 12)" to "(Task 9)" in Shared types. |
| C2 | 1 | pane 0 accessors | The list is `data, held, pending, job, hits, last, loading`. `Cell` also holds `selected` and `mate`, which `tests/browser-pairs.test.ts:362,476,485` read as `tv().selected` and `tv().mate`. The Step 4 gate edits no test file. No existing test reads `held`, `pending`, `last`, `loading` or `job` of a track view. | Accessor list: `data`, `hits`, `selected`, `mate` (existing tests) and `held` (the Task 1 test). The others stay only while production code reads them. |
| C3 | 11 | `src/browser/style.css` | Step 1 asserts an `[aria-current=true]` rule with a 2px `var(--ak-accent)` top border in that file. Files omits it. | Add `src/browser/style.css` to Task 11 Files. |
| C4 | 9, 14, 15, 18 | pane 0 accessors | Task 9 says no production path reads them after it. `browser.ts` L470-471 (`itemsFor`), L491 (`click`) and L519 (`reads`) read them until Task 14, among others (L145, the `h` key), `figure` L670 reads `tv.last` until Task 18, and `menu.ts:62` reads `tv.data` until Task 15. Task 9 Files lists none of these. | Task 9 and Shared types: "no production path reads them after Task 18". Task 18 Step 3 removes the accessors no test reads. |
| C5 | 2, 3, 4, 6 to 19 | `packages/genome-browser/size-budget.json` | `scripts/check-size.mjs` exits 1 over a row. `element.js` passes its 83,968 row at the Task 2 ceiling (84,330), and `index.js` passes 82,944 at Task 3 (83,523). Each Step 4 expects PASS. Only Tasks 1, 5 and 22 list the file. Parallel Tasks 5, 6, 7, 8, 13 and 19 then edit it beside the serial tasks. | Add the file to Files of every task with a byte share. Parallel tasks raise rows only after their rebase. |
| C6 | 10, 12, 17 | start-up `at()` and `openLoci(list,true)` | Task 12 Files wires all 3 start-up sources (`at` is one closure at `browser.ts:73`). Task 10 Step 1 and Task 17 Files and Step 3 say Task 17 wires start-up. The Task 17 link, state and narrow-start tests then pass before Task 17 code. | Task 10: "the start-up cases land in Task 12 and `setState` in Task 17". Task 17 Files: drop start-up, keep `getState`, `setState`, `exportSession`. Move the link, `config.state` and narrow-start tests to Task 12. |
| C7 | 6, 13 | `tokens(text):string[]` | Task 13 replaces the token at the caret and quotes names. `tokens` returns no offsets, so `toolbar.ts` likely needs a second scan of quoted runs. | Task 6 also produces `tokenAt(text,caret):[start,end]` from the same scan, with 3 tests. Task 13 consumes it. |
| C8 | 1, 6, 7, 12 | `PANES_MAX`, `MAXREG`, `MAXTEXT`, `GAP` | `PANES_MAX` and `MAXREG` are both 8. `MAXTEXT` is 2,400 and Task 7 writes 2,400 again in `session.ts` while running beside Task 6. No task imports `GAP` or `MAXTEXT`. Knip accepts an export that only a test imports (`markAlpha`, `rankTags` at HEAD) and flags one with no importer (unverified for these 2 until their tests exist). | Drop `MAXREG`; Task 12 consumes `PANES_MAX` and `MAXTEXT`. Start Task 7 after Task 6 commits and import `MAXTEXT` in `session.ts`. Do not export `GAP`. |
| C9 | 22 | `ideogram` gate | The spec gate times the UCSC hg38 `cytoBand.txt`. Task 22 times a seeded synthetic file of 862 rows and says so. The spec has no amendment for it. | Task 22 Step 1: fetch `cytoBand.txt.gz` with the curl line of Task 20 into an untracked folder and time that file. Or the user amends the spec gate. |
| C10 | 14 | `sel` | Spec: "`sel` gains the pane index". Task 14 and ruling 4: `sel:{tv,it,pane:Pane}`. | The object keeps Review Focus 4 true when pane 1 of 3 closes. Add an "amended in planning" line to the spec, with the user's approval. Until then the spec wins: `pane:number`, renumbered on close. |
| C11 | 9, 18 | `at` in `export.ts` | Task 9 renames `at` to `shift`. Task 18 Step 3 says "inside the existing `at` group names". | Task 18: "with `shift` per column, keeping the group tags `ruler` and the track tags". |
| C12 | 2, 4, 14 | `bandAt`, `bands` | `browser.ts` has a private `bandAt(x)` at L228 (highlight popover, edited by Task 14) and `bands()` at L215 (highlights). Task 2 exports `bandAt` and `Assembly.bands` for cytobands, and Task 4 imports them into `browser.ts`. `Cell.bands` is a third use. | Rename the Task 2 names to `cytoAt` and `Assembly.cyto` in Shared types and Tasks 2, 3, 4, 9, 18. |
| C13 | 1, 9 | test-only members | The pane 0 accessors stay "for tests only" and the `view` getter serves only the benchmark. Knip does not check class members, so a reviewer finds them. `element.js` ends 1,178 bytes under its cap. | Same as C4: remove unread accessors in Task 18. Shared types states that the `view` getter stays for `scripts/genome-browser-benchmark.mjs` and names it `@internal`. |
| C14 | 11, 15 | weak tests (opinion) | Task 11 asserts the active-cell rule on the CSS source text. Task 15 checks the 2 pitches against `rowFit`, the function under test. | Task 11: assert in the compiled CSS test at `tests/browser-view.test.ts:579`. Task 15: pin the 2 pitch numbers. |
| C15 | 12, 19 | `go` fix text in `genome-browser-integration.ts` | After Task 12 `setLocus` throws 4 texts. Task 19 keeps one `BrowserTrackError('contig',...)` with one fix line about loci for all 4. A width refusal gets a fix about contig names. Review Focus 3 says Task 19 tests the echo after a clamp, and its Step 1 has no clamp case. | Task 19: the fix line follows the text (count, length, width, unplaced token), with a test per text. Add the fractional-bases case to the echo test. |
| C16 | 13, 14 | Task 13 placement | Task 13 starts after Task 12 merges and merges before Task 14. By the plan text it is parallel to no serial task unless Task 14 has started, and then its merge edits the feat worktree while Task 14 runs, against Global Constraint 1. The ledger already orders it: Wave 3 runs Tasks 9 to 13, then 14 to 19. | Plan text only. Order and models: "Task 14 starts after Task 13 merges". |
| C17 | 12 | `tests/browser-view.test.ts:105-106` | At 1 region the test types `nothing here` and pins the note `No contig or feature named nothing here`. Task 12 splits the failed text into 2 tokens and shows `nothing is not a contig or a name; 0 of 2 regions found.` Task 12 says the suites pass unchanged, and the spec Anti-goals say the same. | Task 12: when no token resolves, the note keeps the 0.7.0 line for the whole text, with a test. The spec gets that sentence under Entering regions. Or Task 12 names L106 as an edited assertion. User decision. |

## Kind 1: pairs of tasks that share a file or an interface

| Tasks | Produces against consumes | Finding |
|---|---|---|
| 1-2 | `browser.ts`. Task 1 moves `view` into `panes[0]`. Task 2 edits `createBrowser` and `exportSession`. | Serial. Agrees. Task 2 also grows `element.js` past its 83,968 row (C5). |
| 1-3 | File only. `browser.ts`: both edit paint. | Serial. Agrees. |
| 1-4 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 1-5 | `size-budget.json`. Task 1 raises `index.js`, `react.js`, `svelte.js`. Task 5 raises `cli.js`. | Agrees. Different rows. |
| 1-6 | `PANES_MAX=8` in `pane.ts` (Task 1) and `MAXREG=8` in `locus.ts` (Task 6). Task 9 consumes the first, Task 12 the second. | CONFLICT (C8). 2 exported constants hold the same limit of 8 regions. |
| 1-9 | Files: `src/browser/browser.ts`, `src/browser/track-view.ts`. Task 1: `Pane`, `Cell`, `cell()`, `cols(W,n)`, `PANES_MAX`, `TrackView.cells`, `resetCells(f)`, pane 0 accessors. Task 9 consumes `Pane`, `Cell`, `cols`, `PANES_MAX` and rebuilds `tv.cells` from a `Map<Pane,Cell>`. | Names and signatures agree. CONFLICT (C4): Task 9 says no production path reads the pane 0 accessors after it. See row C4. |
| 1-10 | Files: `src/browser/browser.ts`. Task 1: `need(n)`, `COL_MIN`, `Pane.head?`. Task 10 consumes `need`, `COL_MIN` and fills `Pane.head`. | Agrees. `need(3)` is 316 in both. `narrowText` needs only `need`, so `COL_MIN` may end with no importer outside `pane.ts`. |
| 1-11 | File only. `browser.ts`: both edit chrome. | Serial. Agrees. |
| 1-12 | File only. `browser.ts`: both edit ctor. | Serial. Agrees. |
| 1-14 | Files: `src/browser/browser.ts`. Task 1: `panes`, `Cell.selected`, `Cell.hits`. Task 14: `sel:{tv,it,pane:Pane}`. | Agrees. Pane identity is the object (ruling 4). |
| 1-15 | `menu.ts` `top` (L61-63, reads `tv.data` at L62). Task 1 edits it, Task 15 makes it the largest value across columns. | Serial. Agrees. It reads pane 0 between Task 9 and Task 15 (C4). |
| 1-16 | File only. `browser.ts`: both edit load, setView. | Serial. Agrees. |
| 1-17 | File only. `browser.ts`: both edit ctor. | Serial. Agrees. |
| 1-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 1-22 | Files: `size-budget.json`. Task 1 keeps a `view` getter on `panes[0].view` for `scripts/genome-browser-benchmark.mjs` L99-103. Task 22 edits `lib()` L79-112. | Agrees. The getter stays a production member with one reader, the benchmark (C13). |
| 2-3 | Files: `src/browser/browser.ts`, `tests/formats-fuzz.test.ts`. Task 2: `Cyto{start,end,stain,name}`, `STAINS`. Task 3: `drawRuler(...,{cyto?:Cyto})`, merge by stain rank. | Agrees. Task 2 keeps file coordinates, Task 3 clamps to the contig length. Both say so. |
| 2-4 | Task 2: `bandAt(c,pos)`, `Assembly.bands`. Task 4 imports both into `browser.ts`. | Fixture values agree (20,000 in `q21.31`, 1,500 in `p12`). CONFLICT (C12): `browser.ts` has a private `bandAt(x)` at L228 and `bands()` at L215 for highlights. |
| 2-5 | Task 2: `AssemblyConfig.cytobands?:string|File`, `checkConfig` accepts a string. Task 5 writes a resolved URL string. | Agrees. Task 5 starts after Task 2 commits. `skips.json` L33-41 holds a `CytobandAdapter` with a `uri`, so it maps as Task 5 says. |
| 2-7 | `types.ts` and `config.ts`. Task 2 adds `AssemblyConfig.cytobands` and its `badKey` row, Task 7 adds `TrackConfig.groupContig` and its row. | Agrees. Task 7 starts after Task 2 commits. Different keys. |
| 2-9 | Files: `src/browser/browser.ts`. Task 2: `Assembly.bands:Map<string,Cyto>`. Task 9 passes each column its `Cyto` by contig. | Agrees. |
| 2-10 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-11 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-12 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-14 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-15 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-16 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 2-17 | File only. `browser.ts`: both edit exportSession. | Serial. Agrees. |
| 2-18 | Files: `src/browser/browser.ts`. Task 2: `Cyto`. Task 18: `Figure.cols[].cyto?:Cyto`. | Agrees. |
| 2-20 | Task 2 creates `tests/fixtures/browser/cytoBand.txt` (chr1 40,000, chr2 12,000). Task 20 serves it to the guide test for `assembly.cytobands`. | Agrees if the guide block uses an assembly with those 2 contigs. Rows on other contigs drop with no message. |
| 2-21 | Task 2 fixture `cytoBand.txt`. Task 21 demo file `cytobands.txt` (chr1 200,000, chr2 60,000). | Agrees. 2 files, 2 folders. |
| 2-22 | Task 2: `parseCytobands`. Task 22: the `ideogram` scenario on a synthetic file of 862 rows. | CONFLICT (C9). The spec gate names the UCSC hg38 file. |
| 3-4 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 3-9 | Files: `src/browser/browser.ts`, `src/browser/export.ts`. Task 3: `drawRuler(p,v,h,c,o?)` with `cyto`. Task 9 calls it once per column at width 431 inside `shift`. | Agrees. |
| 3-10 | File only. `src/browser/style.css`; `browser.ts`: both edit paint. | Serial. Agrees. |
| 3-11 | File only. `browser.ts`: no method in common; `UI spec (ui.md)`. | Serial. Agrees. |
| 3-12 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 3-14 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 3-15 | File only. `browser.ts`: both edit paint; `tests/browser-draw.test.ts`. | Serial. Agrees. |
| 3-16 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 3-17 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 3-18 | Files: `src/browser/browser.ts`, `src/browser/export.ts`. Task 3: `Figure.cyto?` at the top level. Task 18: `Figure.cols[].cyto?` at 2 or more panes. | Agrees. The top-level field serves 1 pane and keeps the 1-pane SVG bytes. |
| 3-20 | File only. `UI spec (ui.md)`. | Serial. Agrees. |
| 3-21 | Task 3: band rects before the lens inside the `ruler` group of the SVG. Task 21 finds the band rects in the demo SVG export. | Agrees. |
| 3-22 | Task 3: `drawRuler` with `cyto`. Task 22 times it at 1 ms per frame and screens `draw/ruler.ts`. | Agrees. |
| 4-9 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-10 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-11 | Files: `src/browser/browser.ts`. Task 4: overview press, drag and hover. Task 11 routes them by column with column-local x. | Agrees. Task 11 Files names "overview handlers of Task 4". |
| 4-12 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-14 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-15 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-16 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-17 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 4-21 | `tests/genome-browser.spec.ts`. Task 4 touches L534 only on failure. Task 21 edits L49-60 and adds tests. | Serial. Agrees. |
| 5-20 | `docs/reference/genome-browser-guide.md`. Task 5 edits L489-492 and L506. Task 20 adds a section. | Agrees. Task 5 merges before Task 20. |
| 5-22 | `size-budget.json` `cli.js` row. Task 5 raises it to 27,648. Task 22 raises grown rows. | Agrees. |
| 6-7 | Task 6: `MAXTEXT=2400`. Task 7: `cleanState` locus cap 2,400 in `session.ts`. | CONFLICT (C8). The tasks run at the same time, so Task 7 cannot import `MAXTEXT` and writes 2400 again. |
| 6-12 | Task 6: `tokens(text):string[]|undefined`, `MAXREG`, `MAXTEXT`. Task 12 consumes `tokens`, `MAXREG`. | Signature agrees. CONFLICT (C8): Task 12 Step 3 runs the length guard before `tokens`, so it needs `MAXTEXT`, which its Consumes line omits. |
| 6-13 | Task 6: `tokens` returns strings. Task 13 needs the token at the caret and its start and end offsets to replace it. | CONFLICT (C7). `tokens` gives no offsets. Task 13 would scan the quoted runs a second time in `toolbar.ts`. |
| 6-17 | Task 6: `tokens`. Task 17 splits `state.locus` with it. | Agrees. `formatLocus` writes no space and no quote. |
| 6-22 | Task 6: `locus.ts`. Task 22 screens it. | Agrees. |
| 7-11 | File only. `tests/browser-session.test.ts`. | Agrees. The parallel task merges before the other starts. |
| 7-16 | Task 7: `groupContig` in `STATE_KEYS`, a string of 1 to 200 characters, kept only with `group`. Task 16 sets it on `g` and leaves it out of the state at 1 pane. | Agrees. |
| 7-17 | Files: `tests/browser-session.test.ts`. Task 7: `cleanState` accepts a locus of 2,400 characters. Task 17 writes up to 8 loci. | Agrees. |
| 7-18 | File only. `tests/browser-session.test.ts`. | Agrees. The parallel task merges before the other starts. |
| 7-20 | Task 7: `TrackConfig.groupContig` and its `checkConfig` row. Task 20 pins `groupContig` in the reference. | Agrees. |
| 8-9 | Task 8: `fetch(j,progress?,key?:object)`, `cancel(track,key?)`, `FetchJob.share?`. Task 9 calls `fetch(j,progress,pane)`, `cancel(tv.id,pane)` and sends `share` for alignment tracks at 2 or more panes. | Agrees. `worker-client.ts` L45 drops by track and kind today, as Review Focus 1 says. |
| 8-14 | Task 8 keeps `Slot.shown` and the detail test at L332-346. Task 14 passes `it.di.contig` to detail fetches. | Agrees. `host.detail` then never falls back to `s.shown`, which only the last delivered column sets. |
| 8-22 | Task 8: `share` splits the alignment budget. Task 22: `regions4Reads` on the 30x BAM. | Agrees. |
| 9-10 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 9: `setLoci`. Task 10 moves its body to the private `openLoci(list,wide=false)` and fills `Pane.head`. | Agrees. No task says who writes `Pane.name`. Task 10 tests it. Both tasks test "a resize to 200 px keeps both regions". |
| 9-11 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 9: `loci` fires on any change, `locus` only for region 1. Task 11 tests 1 `loci` and 0 `locus` for region 2. | Agrees. |
| 9-12 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 9: `setLoci`, the string `At most 8 regions; remove ${n-8}.`. Task 12: the token and length strings. | CONFLICT (C1). Task 9 has `setLoci` throw `No contig or feature named zz`. The spec gives `setLoci` the token refusal text, which Task 12 creates. |
| 9-14 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 9: hits of column 2 in column coordinates. Task 14 selects at `x-439`. | Agrees. |
| 9-15 | Files: `src/browser/browser.ts`, `src/browser/painter.ts`, `tests/browser-regions.test.ts`. Task 9: `TrackView.draw(cs:{d?,v,left,o?:Partial<DrawOpts>}[],c)`. Task 15 passes `range`, `depthMax`, `densityMax` in `o`. | Agrees. |
| 9-16 | File only. `browser.ts`: both edit load, setView; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 9-17 | Files: `src/browser/browser.ts`. Task 9: `getLoci`, `setLoci`, `loci`. Task 17 writes `state.locus` from every pane. | Agrees. |
| 9-18 | Task 9 renames `at` of `export.ts` to `shift` in `painter.ts`. Task 18 Step 3 says "inside the existing `at` group names". | CONFLICT (C11), low. `at` no longer exists when Task 18 runs. |
| 9-19 | Task 9: `BrowserEvents.loci:Locus[]`. Task 19: `onLoci?:(l:Locus[])=>void`, `browser-loci`. | Agrees. |
| 9-20 | Task 9: `getLoci():Locus[]`, `setLoci(list:(string|Locus)[])`. Task 20 pins both signatures against `browser.ts`. | Agrees. |
| 9-21 | Task 9: columns from space-separated loci. Task 21 types 3 loci and counts 3 header cells. | Agrees. |
| 9-22 | Task 9: per-column fetch and draw. Task 22: `regions8`, and the screening of the region code of `browser.ts`. | Agrees. |
| 10-11 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 10: `Pane.head` in a `[data-regions]` row. Task 11 sets `aria-current="true"` on it and needs a CSS rule. | Interface agrees. CONFLICT (C3): Task 11 needs `style.css`, which only Task 10 lists. |
| 10-12 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 10: `openLoci(list,wide)`, `narrowText(n,w)`. Task 12 calls both. | Agrees. The 316 px text is the same in both. |
| 10-14 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 10: `narrowText`. Task 14: `Open beside` at 2 regions in 250 px shows it. | Agrees. |
| 10-15 | File only. `browser.ts`: both edit paint; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 10-16 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 10-17 | Files: `src/browser/browser.ts`. Task 10: `openLoci(list,true)`. Task 10 says Task 17 wires start-up and `setState`. | CONFLICT (C6). Task 12 Files wires all 3 start-up sources. |
| 10-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 10-20 | Task 10: the 100 px refusal, the header row. Task 20 writes the limit and the header states. | Agrees. |
| 10-21 | Task 10: one header cell per column, a `Close region N` button. Task 21 closes region 2 and runs axe on the header row. | Agrees. |
| 11-12 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 11-14 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 11: `active`. Task 14: steps in the selection column, else the active one. `Zoom to` moves the active region. | Agrees. |
| 11-15 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 11-16 | Files: `src/browser/browser.ts`, `tests/browser-regions.test.ts`. Task 11: `active`. Task 16: `g` groups at the active region center. | Agrees. |
| 11-17 | Files: `src/browser/browser.ts`, `tests/browser-session.test.ts`. Task 11 defers the `state` locus text to Task 17. Task 17 tests it. | Agrees. |
| 11-18 | File only. `browser.ts`: no method in common; `tests/browser-session.test.ts`. | Serial. Agrees. |
| 11-19 | Task 11: a pan of region 2 fires 0 `locus` events. Task 19 expects 0 `onLocus` calls. | Agrees. |
| 11-20 | File only. `UI spec (ui.md)`. | Serial. Agrees. |
| 11-21 | Task 11: a drag in column 2 pans region 2 only. Task 21 drags in column 2. | Agrees. |
| 12-13 | Task 12: the `go` hook. Task 13 calls `go` with the whole field. `ToolbarHooks` does not change. | Agrees. `toolbar.ts` L116 shows a string that `go` returns, so Task 12 needs no `toolbar.ts` edit. |
| 12-14 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 12-15 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 12-16 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 12-17 | Files: `src/browser/browser.ts`. Task 12 Files: `at()` resolves all 3 start-up sources through `openLoci(list,true)`. Task 17 Files: "the link, state and session cases on top of Task 12's `at()`". | CONFLICT (C6). `at` is one closure at L73 for all 3 sources, so the Task 17 start-up tests pass before Task 17 code. |
| 12-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 12-19 | Task 12: the echo rule in `setLocus`; `setLocus` throws 4 texts. Task 19: one `go` fix text for every throw. | Echo agrees. CONFLICT (C15): the width, count and length refusals get the fix line about contig names. Review Focus 3 names the clamp case and Task 19 has no such test (C15). |
| 12-20 | Task 12: multi-token `locus`, the refusal texts. Task 20 writes the 5 texts in the UI spec. | Agrees. A change under C1 or C17 changes the texts Task 20 writes. |
| 12-21 | Task 12: `setLocus` throws the width text under `need(2)`, 208 px. Task 21: a `Two regions` link calls `setLocus('chr1:1-6,000 chr2:1-6,000')`. | Agrees at desktop width. Low: the link has no catch named, so a data width under 208 px throws in the click handler. Both demo contigs hold 1 to 6,000. |
| 13-21 | Task 13: the name list searches the token at the caret. Task 21 types 3 loci in the field. | Agrees. A locus token is not searched (`sg` at `browser.ts:79`). |
| 14-15 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 14-16 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 14-17 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 14-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 14-20 | Task 14: `Open beside`, its disabled title. Task 20 writes both in the UI spec. | Agrees. |
| 15-16 | File only. `browser.ts`: no method in common; `tests/browser-regions.test.ts`. | Serial. Agrees. |
| 15-17 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 15-18 | Files: `src/browser/browser.ts`. Task 15: `trackScale(tv,cols:(TrackData|undefined)[])`. Task 18 copies its result into `Figure.tracks[].opts`. | Agrees. |
| 16-17 | Files: `src/browser/browser.ts`. `getState`. Task 16 leaves `groupContig` out at 1 pane. Task 17 writes the joined loci. | Serial. Agrees. |
| 16-18 | File only. `browser.ts`: no method in common. | Serial. Agrees. |
| 16-20 | Task 16: `groupContig` behavior. Task 20 documents it. | Agrees. |
| 17-18 | File only. `browser.ts`: no method in common; `tests/browser-session.test.ts`. | Serial. Agrees. |
| 18-21 | Task 18: one `ruler` group per column. Task 21 finds 2 `ruler` groups. | Agrees. |
| 19-20 | Task 19: `onLoci`, `browser-loci`. Task 20 pins both in the reference. | Agrees. Task 19 merges after Task 18, before Task 20. |
| 20-22 | `tests/docs-genome-browser.test.ts` and `tests/docs-genome-browser-guide.test.ts`. Task 22 quotes L68 and L74. | Serial. Agrees. Task 20 shifts those lines, so Task 22 finds them by content. |
## Kind 2: each task against itself

| Task | Checked | Finding |
|---|---|---|
| 1 | Tests against code, Files, Interfaces against Shared types | CONFLICT (C2). The accessor list omits `selected` and `mate`. `cols` and `need` values are right (284.67, 292.67, 585.33, 78, 316, 856). The 209, 175 and 361 byte margins are right. |
| 2 | Fixture against tests, Files, Msgs | CONFLICT (C5): Step 4 allows `element.js` 84,330 over its 83,968 row and Files omits the budget file. CONFLICT (C12) on names. Fixture positions agree with the tests. `tests/browser-fixtures.test.ts` does not pin the folder list, so the new fixture passes. |
| 3 | Tests against code, Files | CONFLICT (C5). The `.html` page is edited "if the page is kept in step", with no rule. Contrast of the 4 starting values is 7.53, 4.68, 10.3 and 6.21 to 1, over 3 to 1. Token lines L72, L96, L115 are right. |
| 4 | Tests against code, Files | CONFLICT (C5), else agrees. Overview x `8+0.5*(870-16)` gives 20,000 and the readout `chr1:20,001 q21.31`. |
| 5 | Tests against fixtures and docs | Agrees. `skips.json` holds a mappable adapter, so dropping `cytobands` from the L125 loop is right. |
| 6 | Tests against Shared types | Signature agrees. Character counts are right (2,399; 1,808). CONFLICT (C7, C8): no offsets, and no importer for `MAXTEXT`. |
| 7 | Tests against code, Files | Agrees. CONFLICT (C8): the 2,400 literal. The 3-locus text fails `parseLocus` at 0.7.0 as the test says. |
| 8 | Tests against code, Files | CONFLICT (C5) on the budget file, else agrees. `floor(268435456/4)` is 67,108,864. `host.ts:255` clears the row cache on a contig change, as ruling 6 says. |
| 9 | Tests against Global Constraints, Files against Step 3 | CONFLICT (C1, C4, C5). `setHidden` is in Files with no signature in Interfaces. Column 2 left 439 and width 431 are right. |
| 10 | Tests against code, Interfaces | CONFLICT (C5, C6). A test calls the private `openLoci`. Head heights 44 and 64 agree with the spec. |
| 11 | Tests against Files | CONFLICT (C3, C5, C14). The 14 rows at `tests/browser-session.test.ts:298` are right. |
| 12 | Files against Tasks 10 and 17, Consumes | CONFLICT (C5, C6, C8, C17). 49,999 characters for 10,000 names is right. Refusal texts equal the spec texts. |
| 13 | Consumes against Task 6, placement | CONFLICT (C5, C7, C16). |
| 14 | Interfaces against the spec | CONFLICT (C5, C10). No test pins the detail panel button list, so `Open beside` at 1 pane breaks none. |
| 15 | Tests against code, Shared types | `trackScale` agrees with Shared types and Task 18. CONFLICT (C5, C14). |
| 16 | Tests against code | CONFLICT (C5), else agrees. `exportSession` copies `portable(tv.options)` at L664, so the 1-pane rule needs a filter there, as the test asserts. |
| 17 | Files against Task 12 | CONFLICT (C5, C6). The start-up tests do not fail first. |
| 18 | Step 3 against Task 9 | CONFLICT (C5, C11). `Figure.cols` agrees with Task 15. |
| 19 | Tests against Review Focus 3 | CONFLICT (C15). The fix text is not pinned by the L53-56 test, so "still matches" holds. |
| 20 | Tests against docs list | Agrees. Section shifts 9 to 10, 11 to 12, 12 to 13 follow from one new section after `Highlights`. |
| 21 | Files against steps | Agrees. No unit test fails first; the task is Playwright only. Files lists `demo/public/browser/cytobands.txt` under Modify and Step 1 calls it new. `tests/*.spec.ts` counts 22 files. |
| 22 | Steps against the spec gates | CONFLICT (C9). "200 KB" here and in the spec, 204,800 bytes in Global Constraints (row in kind 4). |

## Kind 3: mandated work a code reviewer would call a defect

| Tasks | What the plan mandates | Finding |
|---|---|---|
| 1, 9 | Pane 0 accessors kept for tests only, and a `view` getter for the benchmark | DEFECT (C13). Production members with no production reader. Knip does not check class members. |
| 1, 6 | `PANES_MAX=8` and `MAXREG=8` | DEFECT (C8). One limit, 2 constants. |
| 6, 7, 12 | `MAXTEXT=2400`, the 2,400 cap of `cleanState`, the literal in the length refusal | DEFECT (C8). 3 copies of one number. |
| 1, 6 | `export const GAP`, `export const MAXTEXT` | DEFECT (C8). No task or test in the plan imports either. Knip fails on an export with no importer (unverified for these 2). |
| 6, 13 | Caret token in `toolbar.ts` | DEFECT (C7). A second scan of quoted runs beside `tokens`. |
| 2, 4, 14 | `bandAt` and `bands` for cytobands in a file where both names mean highlights | DEFECT (C12). 2 meanings per name in `browser.ts`. |
| 11 | CSS rule asserted on the source text of `style.css` | DEFECT (C14) (opinion). The test passes with a rule the build drops. The plan gives its reason: jsdom does not compute Tailwind output. |
| 15 | Pitch test compares with `rowFit(rows,h-rt-6)` | DEFECT (C14) (opinion). The expected value comes from the code under test. |
| 12, 19 | One `contig` error and one fix line for 4 `setLocus` texts | DEFECT (C15). |
| 7 | A copy of the 0.7.0 `cleanState` and start-up path pinned in a test | Duplication the spec asks for (Tests, State). Keep. No change. |
| 1, 10 | Tests read the private `panes` and call the private `openLoci` | Low. The existing suites cast to private fields the same way (`tests/browser-pairs.test.ts:362`). No change. |
| 3, 4, 6 to 9, 12, 13, 15 | "passes unchanged" lines inside "Write the failing tests" | These are regression gates. Each Step 2 still fails on the new tests. No change. |

## Kind 4: a task against a Global Constraint or the spec

| Tasks | Constraint or spec line | Finding |
|---|---|---|
| 9 | Global Constraints, refusals; spec Messages | CONFLICT (C1). |
| 22 | Spec, Acceptance gates: "Ideogram draw of the UCSC hg38 `cytoBand.txt`" | CONFLICT (C9). |
| 14 | Spec, Selection: "`sel` gains the pane index" | CONFLICT (C10). |
| 2, 3, 4, 6 to 19 | Global Constraints, size: a row over budget is raised by the task and named in its commit | CONFLICT (C5). Files omit the budget file. |
| 13, 14 | Global Constraint 1: no other agent edits the feat worktree while a task runs | CONFLICT (C16), plan text only. The ledger runs Task 13 before Task 14. |
| 12 | Global Constraints and spec Anti-goals: 1 region behaves as 0.7.0 and its tests pass unchanged | CONFLICT (C17). `tests/browser-view.test.ts:106` pins the 0.7.0 note for a failed text with a space. |
| 22 | Global Constraints: `genome-browser.global.js` at most 204,800 bytes. Task 22 and the spec: 200 KB | Low. 204,800 is 200 KiB and 200 KB is 200,000. Task 22 should say 204,800 bytes. Not counted as a conflict. |
| 12 | Spec, Hostile input: "8 tokens before any lookup" | Agrees. Spec Entering regions puts the whole text first. Task 12 allows 1 whole-text lookup for a text of at most 500 characters and 0 per-token lookups. |
| 11, 21 | Spec Anti-goals: 1-region tests pass unchanged | Agrees. The L298 row count and the 7 to 8 demo files follow from 2 of the 4 additions under Goals. |
| all | Global Constraints: branch from `master` after the design PR merges | Agrees per the ledger (`progress.md`): the branch starts at `c3e9944`, 5 commits ahead of `master`, with one rebase after PR 55. |
| 22 | Clean room: never open igv.js or JBrowse 2 source | Agrees. The orchestrator asks the user before the corpora are cloned for the lexical screening. |

## Kind 5: ordering and parallel placement against the files edited

Tasks that run at the same time: 5, 6, 7 and 8 beside 2, 3 and 4 (5 and 7 start after Task 2 commits); 13 and 19 beside each other; 19 beside 14 to 18.

| Tasks | Shared file | Finding |
|---|---|---|
| 6 and 2 | none | Clean. |
| 6 and 3 | none | Clean. |
| 6 and 4 | none | Clean. |
| 8 and 2 | none | Clean. |
| 8 and 3 | none | Clean. |
| 8 and 4 | none. Task 8 runs `tests/browser-view.test.ts`, Task 4 adds tests to it | Clean. |
| 5 and 3 | `size-budget.json`, once Task 3 raises rows | CONFLICT (C5). Different rows of one JSON file; a rebase resolves it. |
| 5 and 4 | `size-budget.json` | CONFLICT (C5), as 5 and 3. |
| 7 and 3 | none | Clean. |
| 7 and 4 | none | Clean. |
| 5 and 6 | none | Clean. |
| 5 and 7 | none | Clean. |
| 5 and 8 | none | Clean. |
| 6 and 7 | none; both need 2,400 | Clean on files. See C8. |
| 6 and 8 | none | Clean. |
| 7 and 8 | none | Clean. |
| 13 and 19 | none | Clean. |
| 13 and 14 | the feat branch | CONFLICT (C16), plan text only. |
| 19 and 14 | none | Clean. |
| 19 and 15 | none | Clean. |
| 19 and 16 | none | Clean. |
| 19 and 17 | none | Clean. |
| 19 and 18 | none | Clean. |
| 6, 7, 8, 13, 19 and the serial tasks | `size-budget.json` | Clean if rows are raised after the rebase, where each of these tasks measures (C5). |
| 2 then 5 and 7 | `types.ts`, `config.ts` | Clean. Both start after Task 2 commits, and Tasks 3 and 4 edit neither file. |
