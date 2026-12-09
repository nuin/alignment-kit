# Genome browser release 2b implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** add a cytoband ideogram to the overview row and up to 8 regions side by side to `@nuin/genome-browser`, each region in its own column with its own header, overview, ruler and zoom, with one region keeping every pixel, DOM node, event and state field of 0.7.0.

**Architecture:** a new `src/browser/pane.ts` holds the `Pane` (one window: view, center line, tag, header cell) and the per-track `Cell` (held, pending, job, data, hits). `GenomeBrowser` keeps `panes` and `active`; every `TrackView` keeps one `Cell` per pane. Each column draws through the existing draw functions on one shared head canvas and one canvas per track, translated by the column's left edge and clipped to its width. Cytobands load on the main thread in `src/browser/cytobands.ts` beside the chromSizes reader. The worker gains one fetch field, `share`.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node), Playwright (Chromium, WebKit), Tailwind v4 at build time. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md` (approved 2026-12-08 with the size caps). The release 1 spec, the 2a design and the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` still bind.

## Global Constraints

- Branch from `master` after the 2b design PR (`docs/genome-browser-r2b-design`) merges. The serial `browser.ts` tasks run one at a time in the feat worktree `/Users/nuin/Projects/alignment-kit-r2b`; no other agent edits it while a task runs, so it is the task's own worktree (ruling C23). Tasks marked parallel run in their own worktrees and rebase on the feat branch.
- Zero runtime dependencies. `tests/package-entries.test.ts` keeps `dependencies` undefined.
- No edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts` (ruling R15). Check: `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts` prints nothing.
- Size, measured with `/Users/nuin/.nvm/versions/node/v22.14.0/bin/node scripts/check-size.mjs` after `npm run build` (ruling R23), then exact bytes with `/Users/nuin/.nvm/versions/node/v22.14.0/bin/node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"`. The default `node` on PATH is Node 26 and prints smaller numbers; never judge a row with it.
- User caps (2026-12-08): `index.js`, `react.js`, `svelte.js`, `vue.js` and `element.js` at most 94,208 bytes gzip; `browser-worker.js` at most 41,984; `genome-browser.global.js` at most 204,800; compiled `style.css` at most 14,336. A row that grows past its budget is raised to the next KiB above its Node 22 size, and the commit body and the PR name each raised row.
- Byte shares and the stop rule: each task that grows bytes has a share and cumulative ceilings (Order and models). A task over its ceiling shrinks its own code first. Still over and under the user cap, it goes on and gives the overrun in its commit body. Past a user cap the task stops and reports the measured rows, because the cap is the user's decision.
- Clean room: the cytoband format comes from the UCSC table schema pages for `cytoBand` and `cytoBandIdeo` (chrom, chromStart, chromEnd, name, gieStain); the importer mapping from the JBrowse 2 documentation pages. Never open igv.js, JBrowse 2, `@gmod/*` or UCSC kent source.
- Nothing leaves the browser except fetches of caller URLs. The cytoband file is fetched only from `assembly.cytobands`, through `fetchInit` and `allowOrigins` like every other file. The URL hash never holds URLs or file names.
- No clinical logic: bands are cytogenetic coordinates as the file gives them, with no gene, disease or dosage layer. No pathogenicity, ACMG, pass/fail or reportable status.
- One region looks and behaves as 0.7.0: same DOM, same pixels, same events, same state bytes. The additions at 1 region are the ideogram when cytobands are set, the overview row's click and drag, the `,` and `.` row of the shortcuts sheet (the keys do nothing at 1 region) and the `Open beside` button in the detail panel, which opens the second region. Spec Goals and Anti-goals name all 4 additions (amended in planning).
- `BrowserState` stays `v: 1`; `cleanState` accepts every 0.7.0 state unchanged.
- The 3 band tokens are browser data tokens: they go in the data-token groups of `src/browser/style.css` (light L71-72, dark L95-96, auto L114-115), beside `--ak-codon-start`, as the 2a codon tokens did. `src/tokens.json` holds only the family tokens every package shares, so the msa-canvas, genome-canvas and synteny-canvas stylesheets do not change (spec amended 2026-12-08, ruling 1).
- Every new error message is a `Msg` (`{what,cause,fix}`) exported from `src/browser/msg.ts`, listed in `MSG` in `msgs.ts`, with a `BRO` sample in `tests/messages.test.ts`: `cytobandRow` and `cytobandRead` (Task 2). `fix` has the instruction on line 1 ending in `:` and a command or config line after it. The 5 refusals of regions (too many regions, a token that resolves to nothing, a text over 2,400 characters, columns under 100 px, `Open beside` at 8 regions) are plain strings, as the 2a highlight refusals are (`refuse(t)` at `browser.ts:219`): the note line under the locus field and the live region show them, and `setLoci` throws `Error(text)` with the same text. `setLocus` throws the same text for too many regions, a text over 2,400 characters and columns under 100 px, and keeps the 0.7.0 text `No contig or feature named <token>` for a token it cannot place (spec amended 2026-12-08, ruling 8).
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix; state lives in attributes; every compiled selector sits under `.ak-browser`.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Writing rules for docs, messages and commits: short sentences, numbers and names, no em or en dashes, no "X, not Y" contrasts, none of the words significant, robust, comprehensive, leverage, scoped, precisely, buildable, seamless, simply, just, easy, powerful.
- Line numbers of `browser.ts` below are at the plan commit (`995adfe`). They go stale after Task 1; tasks after it find code by method name.
- Node 22 for every gate that runs `node` or `npm`: prefix the command with `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- Shared types export only what another module or a test imports; `npm run check:quality` (Knip and aislop, run in CI) fails on an unused export.

## Review Focus

1. A second column's fetch of the same track must not abort the first. `BrowserWorker.job` drops every pending job with the same track ID and kind (the drop call at `worker-client.ts:45`), so 2 columns would cancel each other and one never draws. Task 8 tests it.
2. Two columns of one alignment track on different contigs must not repack rows on every alternate fetch. `TrackHost.fetch` clears the track's row cache on a contig change (`host.ts:255`). Task 8 tests it.
3. A host that echoes the `locus` event into the `locus` prop must not collapse the regions, also after a clamp leaves pane 0 at fractional bases. Task 12 tests the rule and Task 19 tests it through `mountBrowser`.
4. Closing a region while a fetch for it is in flight, or while it holds the selection, the open detail panel or the active mark, must drop the late result and clear the selection. Task 10 tests the in-flight case and Task 14 the selection, detail panel and mark popover cases.
5. A column whose data arrives late must redraw the other columns with the widened shared y range, and a still-loading column must not shrink it to its old data. Task 15 tests it.

## Shared types

Tasks quote these names. The task that owns each file creates it.

```ts
// src/browser/pane.ts (Task 1)
export const GAP=8,COL_MIN=100,PANES_MAX=8;
export interface Cell{data?:TrackData;held?:Held;pending?:Held;job:number;loading:boolean;progress:[number,number];forced:boolean;capped?:string;hits:Hit[];last?:TrackData;selected?:string;mate?:string;bands?:Band[];hidden:number}
export const cell=():Cell;                                  // {job:0,loading:false,progress:[0,0],forced:false,hits:[],hidden:0}
export interface Pane{view:View;center:HTMLElement;tag:HTMLElement;head?:HTMLElement;name?:string} // head: header cell (Task 10); name: the token it was opened from
export const cols=(W:number,n:number):{left:number;width:number}[]; // width (W-GAP*(n-1))/n, left i*(width+GAP); n=1 gives [{left:0,width:W}]
export const need=(n:number):number;                        // n*COL_MIN+(n-1)*GAP: 3 gives 316
// TrackView (Task 1): cells:Cell[] in pane order; pane 0 accessors data, held, pending, job, hits, last, loading kept for tests only (no production path reads them after Task 9).
// TrackView.resetCells(f:(c:Cell)=>void):void (Task 1): applies one call site's 0.7.0 field set to every cell; open, retry, stale, toggle, setOptions and removeTrack each pass the fields they reset today.
// src/browser/painter.ts (Task 9): moved from export.ts `at`
export function shift(p:Painter,x:number,y:number,fn:()=>void,tag?:string):void;
export type DrawOpts=TrackConfig&{selected?;mate?;highlights?;insert?;range?:{min:number;max:number};depthMax?:number;densityMax?:number}; // range fields Task 15
// src/browser/browser.ts (Task 15): trackScale(tv,cols:(TrackData|undefined)[]):{range?;depthMax?;densityMax?;junctions?:'on'}; paint and figure both call it
// src/browser/cytobands.ts (Task 2)
export const STAINS=['gneg','gpos25','gpos33','gpos50','gpos66','gpos75','gpos100','acen','gvar','stalk'] as const; // 'gpos' reads as gpos100; unknown as gneg
export interface Cyto{start:Float64Array;end:Float64Array;stain:Uint8Array;name:string[]} // sorted by start, 0-based half-open
export function parseCytobands(text:string,file:string,canon:(n:string)=>string|undefined):{bands:Map<string,Cyto>;warn?:Msg};
export const bandAt=(c:Cyto|undefined,pos:number):string|undefined; // band name under a 0-based position
// src/browser/assembly.ts (Task 2): Assembly gains bands:Map<string,Cyto> (empty without a file); text() takes string|File
export function loadCytobands(src:string|File,o:OpenOptions):Promise<string>; // the whole text, PLAIN_CAP before and after inflating; lives here so cytobands.ts imports no src/genome module
// src/browser/types.ts: AssemblyConfig.cytobands?:string|File (Task 2); TrackConfig.groupContig?:string (Task 7)
// src/browser/draw/ruler.ts (Task 3): drawRuler options gain cyto?:Cyto
// src/browser/colors.ts (Task 3): Colors gains band, bandAcen, bandVar
// src/browser/style.css data-token groups (Task 3): --ak-band, --ak-band-acen, --ak-band-var in light, dark and auto
// src/browser/locus.ts (Task 6)
export const MAXTEXT=2400,MAXREG=8;
export function tokens(text:string):string[]|undefined;     // undefined above MAXTEXT; whitespace runs split, a "double-quoted run" is one token without its quotes; returns every token (at most 1,200 under MAXTEXT), so the caller counts them and refuses above MAXREG before any per-token lookup
// src/browser/host-util.ts (Task 8): FetchJob gains share?:number (column count, alignment tracks at 2 or more panes only)
// src/browser/worker-client.ts (Task 8): fetch(j:FetchJob,progress?:OnProgress,key?:object); cancel(track:string,key?:object)
// src/browser/browser.ts (Task 9)
export interface BrowserEvents{locus:Locus;loci:Locus[];select;error;state}
getLoci():Locus[]; setLoci(list:(string|Locus)[]):void;     // public setLoci refuses under need(n) px; the start-up and setState paths call the private openLoci(list,true) (Task 10), whose second argument skips that check
// src/browser/msg.ts (Task 2): cytobandRow(file,line,col,cause), cytobandRead(file,cause)
// browser.ts refusal strings, private: `At most 8 regions; remove ${n-8}.` (Task 9); narrowText(n,w) gives `${n} regions need ${need(n)} px; the view is ${w} px wide. Close a region or widen the view.` (Task 10); `${tok} is not a contig or a name; ${found} of ${total} regions found.` and `Locus text has ${num(n)} characters; the field takes at most 2,400.` (Task 12); `Open beside is off at 8 regions, the most the browser shows.` (Task 14)
```

Plan rulings:

1. Band tokens go in the 3 data-token groups of `src/browser/style.css` by hand, after the `--ak-codon-*` line of each group, and `npm run sync:tokens` is not involved; `src/tokens.json` and `tests/tokens.test.ts` (22 light, 14 dark) stay as they are. The spec said `src/tokens.json` until its amendment of 2026-12-08: that file feeds the msa-canvas `src/style.css` and, through `viewCss` (`scripts/build-packages.mjs:57`), the genome-canvas and synteny-canvas stylesheets, which would carry 3 tokens they never read.
2. `groupContig` is a per-track key: it joins `STATE_KEYS` as the spec says, beside `group` and `groupKind`. One top-level key could not hold 2 alignment tracks grouped from panes on different contigs. `stateText` needs no change. `getState` leaves it out at 1 pane.
3. The per-column cancel key stays on the main thread: `BrowserWorker.fetch` takes a third argument, the `Pane` object, stored on `Pending`. The worker cancels by job id only (`src/browser-worker.js:9`), so the wire gains only `share`.
4. Pane identity is the `Pane` object. In-flight results, the cancel key and `sel` hold the object or its `Cell`, so closing pane 1 of 3 cannot route a late result into another column.
5. `share` is sent only for alignment tracks and only at 2 or more panes, so the 1-pane job pins at `tests/browser-worker.test.ts:413` (`toEqual`) and `tests/browser-view.test.ts:318` (`toMatchObject`) stay as they are. `whole()` edge reads (16 buckets of 100 bp) and `ref()` reads keep their own full budget.
6. The host row cache keys by contig: `Slot.rows` becomes `Map<string,Map<string,number>>` holding at most 8 contigs, each capped at 100,000 rows as now. This is the second worker change beside `share`; Task 8 carries its bytes. The spec's worker constraint was amended on 2026-12-08 to name it, because `host.ts:255` clears `s.rows` on every contig change.
7. One head canvas and one ruler div serve every column. The `Pane` owns its view, center line, tag and header cell. This keeps the 1-pane DOM identical and `$$('.ak-ruler')[1]` the 24 px row.
8. The 5 refusal texts are plain strings built in `browser.ts` (Shared types), with the exact spec wording: `BRCA3 is not a contig or a name; 2 of 3 regions found.`, `At most 8 regions; remove 1.` (12 tokens give `remove 4`), `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` They go through `refuse(t)` on the locus field path and into `Error(text)` on `setLoci` and `setLocus`. Cytoband messages are errors and keep `line(m)`. `setLocus` keeps the 0.7.0 text `No contig or feature named BRCA3` for a token it cannot place. `browser.ts` already has a private `say` (L473), so no new helper takes that name.
9. A `File` in `assembly.cytobands` is left out of `exportSession`; a URL is kept.
10. The benchmark's 0.7.0 results are copied to `docs/genome-browser-benchmark-results-0.7.0.json` before the 2b rerun, and the guide test's "Release 2a gates" check reads that copy, so the 0.7.0 changelog stays true.
11. A task that changes a pinned doc or count updates it in the same task, so `npm test` passes after every task (2a ruling). `loadCytobands` lives in `assembly.ts`, which already imports `src/genome/bgzf.ts`, so the CLAUDE.md count of files importing `src/genome/` stays; a task that adds such an import updates that sentence.
12. A locus text over 2,400 characters is refused before any lookup with a refusal line: `Locus text has 2,401 characters; the field takes at most 2,400.` The whole-text lookup runs only for a text of at most 500 characters (`MAXLOC`).
13. The 100 px refusal applies to every path that opens regions on request: the locus field, `goTo`, `setLocus`, `setLoci` called by a host, and `Open beside`. The start-up locus (link, `config.state`, `config.locus`, session file) and `setState` skip it, as a resize does: they call the private `openLoci(list,true)` (signature `openLoci(list,wide=false)`), the shared code behind `setLoci`, so the public `setLoci` still refuses. A browser that starts in a narrow or hidden element (`clientWidth` 0) keeps every region of its link and draws them after a resize.

## Order and models

- Wave 1: Task 1 alone, in the feat worktree.
- Wave 2, ideogram: Tasks 2, 3, 4 in order in the feat worktree (each edits `browser.ts`). In parallel worktrees: Task 5 (JBrowse import), Task 6 (locus tokenizer), Task 7 (session caps), Task 8 (worker fetch). None of them edits `browser.ts`; each rebases on the feat branch before merge. Task 5 writes `AssemblyConfig.cytobands` and Task 7 edits `types.ts` and `config.ts` beside Task 2, so both start after Task 2 commits. Task 5 merges after Task 2 and before Task 20.
- Wave 3, regions, serial in the feat worktree: Tasks 9, 10, 11, 12, 14, 15, 16, 17, 18. In parallel worktrees, both started after Task 12 merges: Task 13 (typeahead, `toolbar.ts` only), merged before Task 14, and Task 19 (wrappers; its echo test needs Task 12's rule), merged after Task 18.
- Merge order is the row order of the table below: Tasks 6, 7 and 8 merge into the feat branch after Task 4, and Task 13 after Task 12. A serial ceiling assumes every row above it has merged; if a parallel task merges later, the serial ceilings before it drop by its share.
- Wave 4: Tasks 20, 21, 22 in order.
- Before Wave 4 the orchestrator asks the user whether to clone the pinned corpora into `../audit-corpora` for Task 22 Step 4, so no worker stops mid-task to ask.
- Models: Fable 5.2 implements Task 1 (45 view uses and the per-track state in one behavior-neutral move), Task 9 (per-column fetch, draw and messages), Task 11 (pointer and key routing across columns) and Task 14 (selection column, detail panel and `Open beside`). Sonnet implements Task 5 (a mapping row and fixtures), Task 7 (cap and key checks) and Task 19 (5 parallel lists of callback names). The rest use the default implementer model. No task uses Opus, which the user keeps for synthesis and hard review.
- Bytes at the plan commit (existing `dist`, Node 22.14.0): `index.js` 81,711 (row 81,920), `react.js` 82,769 (82,944), `svelte.js` 82,583 (82,944), `vue.js` 82,966 (83,968), `element.js` 83,218 (83,968), `browser-worker.js` 39,076 (39,936), `jbrowse.js` 5,532 (6,144), `style.css` 5,979. Task 1 measures again after `npm run build` and its commit body gives the base.
- Shares in gzip bytes of `index.js`; each wrapper grows by the same amount, and `element.js` is the binding row. Cumulative ceilings are `index.js` / `element.js`:

| Task | Share | index.js | element.js |
|---|---|---|---|
| 1 | 512 | 82,223 | 83,730 |
| 2 | 600 | 82,823 | 84,330 |
| 3 | 700 | 83,523 | 85,030 |
| 4 | 400 | 83,923 | 85,430 |
| 6 | 250 | 84,173 | 85,680 |
| 7 | 50 | 84,223 | 85,730 |
| 8 | 150 | 84,373 | 85,880 |
| 9 | 1,800 | 86,173 | 87,680 |
| 10 | 900 | 87,073 | 88,580 |
| 11 | 900 | 87,973 | 89,480 |
| 12 | 700 | 88,673 | 90,180 |
| 13 | 400 | 89,073 | 90,580 |
| 14 | 900 | 89,973 | 91,480 |
| 15 | 400 | 90,373 | 91,880 |
| 16 | 300 | 90,673 | 92,180 |
| 17 | 150 | 90,823 | 92,330 |
| 18 | 600 | 91,423 | 92,930 |
| 19 | 100 (wrappers only) | 91,423 | 93,030 |

  `element.js` ends 1,178 bytes under its 94,208 cap. Worker: Task 8 share 250, ceiling 39,326 of 41,984. `jbrowse.js`: Task 5 share 300, ceiling 5,832 under its 6,144 row. `cli.js` bundles `jbrowse.ts` (`src/browser-cli/import.ts:4`) and sits at 26,574 against its 26,624 row, so Task 5's share likely raises that row to 27,648. Parallel tasks measure against the feat branch they rebase on; the ceiling of a parallel task is its share added to the rows it finds there.

## Preflight rulings (2026-12-08)

The pre-flight scan found 17 conflicts. These rulings override any task text they contradict; implementers and reviewers apply them.

- P1 (Tasks 9, 12): `setLoci` with a token that resolves to nothing throws the token refusal, `zz is not a contig or a name; 1 of 2 regions found.` Task 9 builds that string and its test expects it; Task 12 reuses it. P15 covers 0 resolved tokens.
- P2 (Tasks 1, 9, 14, 15, 18): Task 1 keeps pane 0 accessors on `TrackView` only for the fields a test reads today: `data`, `held`, `hits`, `selected`, `mate`. Production code reads `cells[i]`. Some production paths read pane 0 until later tasks (selection paths until Task 14, `menu.ts` `top` until Task 15, `figure` until Task 18), so "no production path reads them after Task 9" reads "after Task 18". Task 18 removes every accessor no test reads. The `view` getter stays, with a one-line comment naming the benchmark as its reader.
- P3 (Task 11): Task 11 may edit `src/browser/style.css` for the `[aria-current=true]` rule. Its test asserts the rule in the compiled CSS test (`tests/browser-view.test.ts:579`), not in the source text.
- P4 (every task with a share): a serial task may raise rows in `packages/genome-browser/size-budget.json` under the Global Constraints rule (next KiB above the Node 22 size, named in the commit body). Parallel tasks do not edit that file; the merge step raises rows after the rebase.
- P5 (Tasks 10, 12, 17): Task 12 wires the start-up locus sources (link, `config.state`, `config.locus`, session file) to `openLoci(list,true)` and owns their tests. Task 17 owns `setState` and the rest of the state, link and session work.
- P6 (Tasks 6, 13): Task 6 also exports `tokenAt(text:string,caret:number):[number,number]`, the start and exclusive end of the token under the caret. A quoted run's span includes its quotes; a caret in whitespace gives the empty span `[caret,caret]`. Task 13 uses it and does not scan quotes again.
- P7 (Tasks 1, 6, 7, 12): no `MAXREG`; `PANES_MAX` in `pane.ts` is the one 8. `MAXTEXT` lives in `locus.ts` (Task 6), and Task 7's `cleanState` cap and Task 12 import it. `GAP` and the other constants are exported only when another module or a test imports them. Order: Task 7 runs in Task 6's worktree after Task 6 completes and Task 2 commits; it first rebases `feat/r2b-t6` on `feat/genome-browser-r2b`, and Tasks 6 and 7 merge together.
- P8 (Task 22): the ideogram gate times the seeded synthetic 862-row file over hg38 contig lengths. Spec amended.
- P9 (Task 14): the selection holds the `Pane` object (ruling 4). Spec amended.
- P10 (Task 18): Step 3 reads `shift`, the name Task 9 gives the `at` helper.
- P11 (Tasks 2, 3, 4, 14): the cytoband names are `cytoAt` (for `bandAt`) and `Assembly.cyto` (for `Assembly.bands`), because `browser.ts` already has private `bandAt` and `bands()` for highlights.
- P12 (Task 15): the pitch test pins the 2 pitch numbers as literals and does not call `rowFit`.
- P13 (Tasks 12, 19): `go` in `src/genome-browser-integration.ts` gives each `setLocus` refusal its own fix line. Task 19 adds the echo case where a clamp leaves pane 0 at fractional bases.
- P14 (Tasks 13, 14): Task 14 starts after Task 13 merges.
- P15 (Task 12): when no token resolves, the field shows the 0.7.0 line `No contig or feature named <text>` with the whole text (`setLoci`: the entries joined by one space), so `tests/browser-view.test.ts:105-106` passes unchanged. The token refusal with counts needs at least 1 resolved token. Spec amended.

---

### Task 1: Pane extraction with 1 pane (Fable 5.2)

**Files:**
- Create: `src/browser/pane.ts`, `tests/browser-pane.test.ts`
- Modify: `src/browser/browser.ts` (field `view` L57, ctor L73-74, `width` L116, `length` L117, `x` L126, `chrome` L261-269, `paint` L272-280, `update` L288-328, `load` L329-348, every other `this.view` use), `src/browser/track-view.ts` (fields L52-83, `draw` L203-209, new `resetCells`), `src/browser/menu.ts` (`top` L61-63), `packages/genome-browser/size-budget.json`. The benchmark stays unedited: its `lib()` reads `window.b.view` (L99-103) through the `view` getter.

**Interfaces:**
- Produces: `GAP`, `COL_MIN`, `PANES_MAX`, `Cell`, `cell`, `Pane`, `cols`, `need` (Shared types). `TrackView.cells:Cell[]` with pane 0 accessors `data`, `held`, `pending`, `job`, `hits`, `last`, `loading`, and `resetCells(f)`. `GenomeBrowser` private `panes:Pane[]` (length 1), `active=0`, and a `view` getter on `panes[0].view` for the benchmark. Per-window methods take a pane: `width(p)`, `x(e,p)`, `length(p)`, `update(tv,p,W,len)`, `load(tv,p,contig,W,len)`, `count(d,p)`, `bands(p)`, `setView(v,p=this.panes[this.active])`, `zoomBy(f,at,p)`. `getLocus`, `getState`, `exportSession`, `figure` and the `locus` event read `panes[0]`; keys, toolbar and chrome read the active pane.

- [ ] **Step 1: Write the failing tests** (`tests/browser-pane.test.ts`, jsdom): `cols(870,1)` equals `[{left:0,width:870}]`; `cols(870,3)` gives widths 284.666... and lefts 0, 292.666..., 585.333...; `cols(250,3)` gives width 78; `need(3)===316`, `need(8)===856`; a browser from `createBrowser(el,{worker:false,...})` has `panes.length===1`, every track `cells.length===1`, and after a pan out of the held window the fetch result lands in `tv.cells[0].held` and `tv.held===tv.cells[0].held`.
- [ ] **Step 2: Run `npx vitest run tests/browser-pane.test.ts`.** Expected: FAIL, module `pane` missing.
- [ ] **Step 3: Implement.** Move each per-window field of `TrackView` into `cells[0]`; `load` captures the `Cell` object and drops a result when `c.job!==n` or the pane left `panes`. `draw(d,v,c)` keeps its signature and writes `cells[0].hits`, `last` and `hidden`. `open` (L365), `retry` (L372), `stale` (L381), `toggle` (L413), `setOptions` (L424) and `removeTrack` reset through `tv.resetCells(f)`, where `f` applies that site's 0.7.0 field set to each cell (`open` drops `data`, `held` and `pending`; `retry` drops `held` and `pending` with no job bump; `toggle` keeps `held`, bumps `job` and drops `pending`); `setLoading`, `setSub` and `named` read every cell. `ResizeObserver` (L192) calls `setView` for each pane. No DOM, event, draw call or state byte changes.
- [ ] **Step 4: Gate.** `npx vitest run` passes with no test file edited except the new one. `npm run build && AK_PORT=4175 npx playwright test` reports 204 passed (`--list` gives 204 tests in 22 files); a WebKit `page.goto` timeout is rerun 3 times before it counts, and any other failure fails the gate. Size: each of the 5 entries grows by at most 512 bytes over the base measured before Step 3; `index.js`, `react.js` and `svelte.js` sit 209, 175 and 361 bytes under their rows, so raise them to the next KiB above their Node 22 size and name them in the commit body.
- [ ] **Step 5: Commit** `Move the view and per-track window state into a pane, with 1 pane and no behavior change`.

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

### Task 3: Ideogram drawing, band tokens and export

**Files:**
- Modify: `src/browser/draw/ruler.ts` (overview block L12-17), `src/browser/colors.ts` (`Colors` L13, `LIGHT` L15-19, `readColors` L21-30), `src/browser/style.css` (3 tokens in each of the light, dark and auto data-token groups), `src/browser/browser.ts` (`paint` L276 passes `cyto`; `figure` L667-671 sets `cyto:this.asm.bands.get(v.contig)`), `src/browser/export.ts` (`Figure` L13 gains `cyto?`, `paintFigure` L31-56 passes it at its `drawRuler` call L37), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 1 token rows after L74, section 2 CSS at L270, L295, L312, section 5 `Colors` L643-680), `docs/superpowers/specs/2026-12-06-genome-browser-ui-tokens.md` (rows after the `--ak-highlight` row at L50) and, if the page is kept in step, `2026-12-06-genome-browser-ui.html`
- Test: `tests/browser-draw.test.ts` (ruler block), `tests/browser-frames.test.ts` (contrast, beside the `frames: tokens` block at L148), `tests/formats-fuzz.test.ts` (draw pass)

**Interfaces:**
- Consumes: `Cyto`, `STAINS` (Task 2).
- Produces: `drawRuler(p,v,h,c,o?:{contigLength;selected?;tag?;highlights?;cyto?:Cyto})`; `Colors.band`, `bandAcen`, `bandVar` read from `--ak-band`, `--ak-band-acen`, `--ak-band-var`.

- [ ] **Step 1: Write the failing tests:**
  - Without `cyto` the call list equals 0.7.0 (the pinned tests at `browser-draw.test.ts:291-317` and `browser-highlights.test.ts:288` stay unchanged).
  - With `cyto` at W 1000: the body spans x 8 to 992, y 5 to 12; `gneg` fills `c.bg` inside a 1 px `c.lineStrong` outline; `gpos50` fills `c.band` at alpha 0.5; `gvar` fills `c.bandVar`; `stalk` is a 3 px bar at y 7 in `c.bandVar`; `acen` draws 2 triangles in `c.bandAcen` that meet at the end of the last `p` acen row; the 2 arm outlines are rounded paths of radius 3.5 split at that point.
  - A contig with 20,000 bands draws at most 984 band rects, and a merged rect takes the darker stain.
  - With `cyto` the body and bands draw first, then the highlight marks over them, then the lens, so a `gneg` fill never hides a mark; without `cyto` the marks stay first as pinned. With `cyto` the lens is its 1.5 px `c.selection` outline with no `c.bg` fill and no inner 0.35 bar.
  - `exportSvg()` with cytobands holds the band rects before the lens path inside the `ruler` group.
  - The Task 2 fuzz case passes each of its 200 mutations through `parseCytobands`, then `drawRuler` with a recording painter at W 1000 for every contig in the result; each settles under 1,000 ms, the draw never throws, every recorded coordinate is finite, and a contig with no bands counts as a plain-bar case. A band past the contig end draws clamped.
  - In a `describe('ideogram: tokens')` beside `frames: tokens` (`browser-frames.test.ts:149`): `readColors` falls back to `#44566b`, `#b4566c`, `#8b97a6`, which equal the light values in `src/browser/style.css`; the dark and auto groups hold the same 3 dark values (starting at `#c3d2e2`, `#e0899c`, `#6b7a8c`); `--ak-band` and `--ak-band-acen` reach at least 3:1 on `--ak-bg` (`#fff` light, `#172333` dark and auto); `tests/tokens.test.ts` passes unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-draw.test.ts tests/browser-frames.test.ts tests/formats-fuzz.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add the 3 tokens to the 3 data-token groups of `src/browser/style.css`; `npm run sync:tokens -- --check` still exits 0. Merge rule: walk bands in order, accumulate x until the run reaches 1 px, draw the run once with its darkest stain (rank `gneg` < `gpos25` ... < `gpos100`, `gvar` with `gpos50`, `acen` and `stalk` kept apart). A missing `acen` pair gives no pinch and one rounded body. Edit the UI spec token rows with contrast values measured by the formula of `tests/docs-genome-browser.test.ts`.
- [ ] **Step 4: Run the test files, `npx vitest run`, `npm run build` and `npm run check:size` under Node 22.** Expected: PASS; `index.js` at most 83,523, `element.js` at most 85,030, the genome-browser `style.css` under 14,336, and the msa-canvas, genome-canvas and synteny-canvas `style.css` rows unchanged.
- [ ] **Step 5: Commit** `Draw the cytoband ideogram in the overview row and in exports, with 3 band tokens`.

### Task 4: Overview row click, drag, readout and contig cell

**Files:**
- Modify: `src/browser/browser.ts` (overview div L91 gets a reference and pointer handlers; `point` L194-204 readout; `contigCell` L96 third span), `tests/genome-browser.spec.ts` (L534 only if the tap now breaks it)
- Test: `tests/browser-cytobands.test.ts`, `tests/browser-view.test.ts` (additions only)

**Interfaces:**
- Consumes: `bandAt`, `Assembly.bands`, `zoom`, `setView`.
- Produces: the overview row's press, drag and hover behavior.

- [ ] **Step 1: Write the failing tests** (870 px, contig chr1 40,000 at `chr1:1,001-2,000`):
  - A press and release of under 3 px at overview x `8+0.5*(870-16)` centers the view at 20,000 and keeps the span of 1,000.
  - A drag from overview x 100 to 300 zooms to the contig range under those x values in overview coordinates `(x-8)/(W-16)*L`, clamped to the contig.
  - Without cytobands the same click and drag work.
  - Hovering the overview row sets the footer position to `chr1:20,001 q21.31` with cytobands and `chr1:20,001` without; leaving it clears it.
  - The contig cell gains a third line, `p12` (the band at the view center 1,500 in the Task 2 fixture), when cytobands load and has 2 lines without.
  - The 24 px ruler drag, Shift-drag and band popover tests pass unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-cytobands.test.ts tests/browser-view.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `setPointerCapture` and the 3 px rule of the ruler row. Run `AK_PORT=4175 npx playwright test tests/genome-browser.spec.ts -g "touch"`; the L534 tap now centers the view, and the test asserts only `data-pointer` and 44 px controls, so it should hold; if it fails, tap the toolbar instead and say so in the commit body.
- [ ] **Step 4: Run the test files and the Node 22 size check.** Expected: PASS; `index.js` at most 83,923, `element.js` at most 85,430.
- [ ] **Step 5: Commit** `Center or zoom from the overview row and show the band under the pointer`.

### Task 5: JBrowse cytoband import (Sonnet, parallel)

**Files:**
- Modify: `src/browser/jbrowse.ts` (`SKIP.cytobands` L19, assembly loop L119, `ORD.asm` L170), `tests/jbrowse-import.test.ts` (L125 and a new test), `tests/fixtures/browser/jbrowse/full.json` (add a mappable `cytobands`), `docs/reference/genome-browser-cli.md` (L189 and the maps table), `docs/reference/genome-browser-guide.md` (L489-492 bullets, L506 output block), `packages/genome-browser/size-budget.json` (`cli.js` row)

**Interfaces:**
- Consumes: `loc()` URL resolution of `jbrowse.ts`; `AssemblyConfig.cytobands` (Task 2).
- Produces: `fromJBrowseConfig` maps `assembly.cytobands.adapter` of type `CytobandAdapter` with `cytobandLocation` to `config.assembly.cytobands`.

- [ ] **Step 1: Confirm the field names** on the JBrowse 2 documentation page for the cytoband adapter (documentation only). Record the page URL in the commit body.
- [ ] **Step 2: Write the failing tests:** `full.json` with a `CytobandAdapter` and a relative `cytobandLocation.uri` under `baseUri` maps to the resolved URL; `skips.json`'s `CytobandAdapter` now maps, so the L125 loop drops `cytobands`; an adapter of another type or a `localPath` location skips with the new `SKIP.cytobands`, whose last clause starts with an allowed verb (`keep`, `use`, `set`); the top-level `cytobands` key (L101) still skips; `orderConfig` puts `cytobands` after `aliases`.
- [ ] **Step 3: Run `npx vitest run tests/jbrowse-import.test.ts tests/messages.test.ts`.** Expected: FAIL.
- [ ] **Step 4: Implement** after the `refNameAliases` pattern (L113-116). Edit the CLI page and the guide so `tests/docs-genome-browser-guide.test.ts` reruns `genome-browser import skips.json` and matches: the `skipped cytobands:` line leaves the L506 block. The jbrowse fixture list of `tests/browser-fixtures.test.ts` stays 7 files because `full.json` is edited in place.
- [ ] **Step 5: Run `npx vitest run tests/jbrowse-import.test.ts tests/docs-genome-browser-guide.test.ts tests/browser-fixtures.test.ts`, `npm run check`, the Node 22 size check.** Expected: PASS; `jbrowse.js` at most 5,832. `cli.js` grows by the same share: when it passes 26,624, raise its row to 27,648 (the next KiB above its Node 22 size) and name it in the commit body. No test pins the row; `tests/docs-genome-browser.test.ts:85` pins only the 2a sentence in `docs/performance.md`, which stays.
- [ ] **Step 6: Commit** `Import the JBrowse 2 cytoband adapter as assembly.cytobands`.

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

### Task 7: Session caps and groupContig key (Sonnet, parallel)

**Files:**
- Modify: `src/browser/session.ts` (`STATE_KEYS` L8, `cleanState` L15 with the locus cap on L16), `src/browser/types.ts` (`TrackConfig.groupContig?:string`; `TrackState` needs no edit, its index signature at L10 admits the key), `src/browser/config.ts` (`checkConfig` row for `groupContig`)
- Test: `tests/browser-session.test.ts` (also the `checkConfig` row)

**Interfaces:**
- Produces: `cleanState` accepts `locus` up to 2,400 characters; `groupContig` in `STATE_KEYS`, kept when it is a string of 1 to 200 characters and `group` is kept.

- [ ] **Step 1: Write the failing tests:** `cleanState` accepts a locus of 2,400 characters and rejects 2,401; a highlight locus over 500 is still dropped (the pinned test at `browser-highlights.test.ts:131` passes unchanged); `groupContig:'chr2'` with `group:5` stays, `groupContig:''`, one of 201 characters, a number, or one without `group` drops; every 0.7.0 state still deep-equals its `cleanState` output with no new key; a copy of the 0.7.0 `cleanState` and start-up locus path pinned in the test reads a 2b link `{v:1,locus:'chr1:1-1,000 chr2:1-500 chr1:5,001-6,000',tracks,highlights}` (under 500 characters), keeps its tracks and highlights, and fails `parseLocus`, so start-up falls to `config.locus`; `checkConfig({tracks:[{url,group:5,groupContig:5}]})` reports `tracks[0].groupContig` with its example.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts tests/browser-highlights.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `groupContig` goes in no `ENUM`, `BOOL` or `NUM` list; it gets its own check beside `okGroup`. It is not in `DRAWN`: a change loads the window again. The menu test at `tests/browser-ui.test.ts:98-104` gets no row, because no menu sets it.
- [ ] **Step 4: Run the test files.** Expected: PASS; `index.js` grows by at most 50 bytes after the rebase.
- [ ] **Step 5: Commit** `Raise the state locus cap to 2,400 characters and add the groupContig track key`.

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

### Task 9: Columns: per-column fetch, draw and messages (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`paint`, `update`, `idle` L294, `load`, `place` L360, `count`, `chrome`, `getLocus`, `setView`, ResizeObserver; new `getLoci`, `setLoci`, `BrowserEvents.loci` L32), `src/browser/track-view.ts` (`draw`, `setMessage` L153-158, `setTruncated` L159-164, `setHidden` L165-170, `legend` L78-82), `src/browser/painter.ts` (`shift`), `src/browser/export.ts` (`at` L21-24 becomes `shift`)
- Test: `tests/browser-regions.test.ts` (new)

**Interfaces:**
- Consumes: `Pane`, `Cell`, `cols`, `PANES_MAX` (Task 1); `fetch(j,progress,key)`, `share` (Task 8).
- Produces: `getLoci()`, `setLoci(list)`, the `loci` event, `shift`; `TrackView.draw(cs:{d?:TrackData;v:ViewWindow;left:number;o?:Partial<DrawOpts>}[],c:Colors)`; `setMessage(text,detail?,button?,i=0,box?:{left:number;width:number})` and `setTruncated(n,zoomIn,i=0,box?)`, where column 0 at 1 pane keeps the 0.7.0 node.

- [ ] **Step 1: Write the failing tests** (870 px, `worker:false`):
  - `setLoci(['chr1:1-1,000','chr2:1-500'])` gives `getLoci()` with both, one `loci` event with both, and one `locus` event; a later `setLoci` that changes only the second entry fires `loci` and no `locus`; `getLocus()` returns the first.
  - Each shown track runs one fetch per column with the `Pane` as key; alignment jobs carry `share:2`; at 1 pane no job has a `share` key. A pan of column 2 fetches only column 2's jobs.
  - Each track canvas is 870 px wide; column 2 draws through a translate of 439 px and a clip of 431 px; the hits of column 2 are in column coordinates.
  - A feature track with no features in column 2 shows `No features in chr2:1-500` in a node at left 439 px and width 431 px, and column 1's node is the 0.7.0 node; the truncation line shows per column; the hidden-rows pill shows the largest hidden count of the columns.
  - Each column has its own center line and tag; the head canvas draws a ruler per column with that column's highlights.
  - With cytobands on chr1 and chr2, the head canvas calls `drawRuler` once per column with that column's `Cyto` (chr1 bands in column 1, chr2 bands in column 2) at width 431 px and left 0 and 439 px.
  - Per-track resets at 2 panes: zooming column 1 past the reads window cancels only column 1's fetch and column 2's fetch still lands; hide during 2 in-flight fetches, then show, refetches both columns; a mode change refetches both; `addTrack` draws in both columns.
  - The held-fetch helper of `browser-regions.test.ts` takes `(j,p,k)` and calls `real.call(this,j,p,k)`; the helpers at `tests/browser-view.test.ts:59` and `tests/browser-size.test.ts:214` drop the key and are not copied.
  - `setLoci` with 9 entries throws `At most 8 regions; remove 1.` and changes nothing; a name entry resolves as `setLocus` does and an unknown one throws `No contig or feature named zz`.
  - A resize to 200 px keeps both regions and refits each view.
  - At 1 pane `tests/browser-*.test.ts` pass unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `prepareCanvas` runs once per frame at the full width; each column draws inside `shift(p,left,0,...)` and `drawTrack` clips at its width. A change of the pane list rebuilds every `tv.cells` from a `Map<Pane,Cell>` of the old list, and `worker.cancel(tv.id,pane)` drops the jobs of a removed pane. `idle` calls `worker.cancel(tv.id,pane)` for the column that left the window and resets only that cell; the no-key `cancel(tv.id)` stays only for whole-track resets (`open`, `toggle`, `removeTrack`, `setOptions` with a reload). `place` builds `tv.cells` with one `cell()` per pane. No production path reads the pane 0 accessors after this task.
- [ ] **Step 4: Run the test file, `npx vitest run`, the Node 22 size check.** Expected: PASS; `index.js` at most 86,173, `element.js` at most 87,680.
- [ ] **Step 5: Commit** `Show up to 8 regions in columns, each track fetched and drawn once per column`.

### Task 10: Region header row, close, show only and the 100 px refusal

**Files:**
- Modify: `src/browser/browser.ts` (head DOM L86-96, `paint` head height, ResizeObserver), `src/browser/style.css` (header row rule under `.ak-browser`)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `need`, `COL_MIN` (Task 1); `setLoci` (Task 9).
- Produces: `Pane.head` (a `div` per column in a `[data-regions]` row); the private `narrowText(n,w)`; the private `openLoci(list,wide=false)` behind `setLoci`, whose `wide` skips the 100 px check (ruling 13).

- [ ] **Step 1: Write the failing tests:**
  - At 1 pane there is no `[data-regions]` row, the head canvas is 44 px tall and `$$('.ak-ruler')` lists 2 elements with the 24 px row second.
  - At 2 panes the row sits above the overview, 20 px tall, with one cell per column holding the locus `chr1:1-1,000` (or the name it was opened from, then the locus in muted text when it fits) and a button labelled `Close region 2`; the head canvas is 64 px tall; `.ak-ruler` still counts 2.
  - Close on region 1 leaves region 2 alone and removes the row; its in-flight fetch resolves after the close and draws nothing.
  - A press on region 2's locus text makes region 2 the only region.
  - At 250 px, `setLoci` of 3 loci throws `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` and changes nothing; a resize to 200 px after opening 2 closes none, and columns under 100 px still draw.
  - The bypass (ruling 13): at 250 px the private `openLoci` of 3 loci with `wide` opens 3 regions; in a 0 px element it opens 3 and draws them after a resize to 870 px. The start-up and `setState` cases land in Task 17, which wires those paths to it.
  - The compiled CSS test (`tests/browser-view.test.ts` css block) passes with the new classes.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The header cells sit at the column lefts from `cols`; the close button is an `ak-btn` with `aria-label`; the name gives way to the locus when the cell is under 160 px (left to the builder; state the value in the commit body). The row is not an `.ak-ruler`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 87,073, `element.js` at most 88,580.
- [ ] **Step 5: Commit** `Add the region header row with close and show only, and refuse columns under 100 px`.

### Task 11: Active region, pointer and key routing (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`KEYS` L40, keydown L130-147, lane pointer L149-167, dblclick and wheel L168-173, ruler L175-187, overview handlers of Task 4, `point` L194-204, `chrome`), `src/browser/dialogs.ts` (`KEYS` L8-12), `tests/browser-session.test.ts` (L298: 14 rows becomes 15, the only edited assertion), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 7 key rows L722-746)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `Pane.head` (Task 10).
- Produces: `active` routing; the `,` and `.` keys; header `aria-current="true"` and a 2 px `--ak-accent` top line on the active cell.

- [ ] **Step 1: Write the failing tests** (2 panes):
  - A pointerdown in column 2 makes region 2 active; a drag there pans region 2 by `dx*span2/431`; ctrl-wheel there zooms region 2 at the pointer's fraction of column 2; a double click there zooms region 2; a pinch with both pointers in column 2 zooms region 2.
  - The 24 px ruler drag and the overview click in column 2 act on region 2 with column-local x.
  - Events: a drag, a ctrl-wheel and ArrowRight on region 2 each fire exactly 1 `loci` event with both loci and 0 `locus` events, and 150 ms later 1 `state` event; a pan of region 1 fires both `loci` and `locus`. The locus text of that `state` event is tested in Task 17.
  - After a pointerdown in column 2, region 2's header cell has `aria-current="true"` and region 1's has none; `,` moves it back; `src/browser/style.css` holds a rule giving an `[aria-current=true]` header cell a 2px top border in `var(--ak-accent)` (asserted on the source file, since jsdom does not compute Tailwind output).
  - With region 2 active, ArrowRight, `+`, `-` and `h` (no selection) act on region 2 only.
  - `,` and `.` move the active region from the root and from a focused track, and the live region reads `Region 1 of 2, chr1:1-1,000`; they do nothing in the locus field, with a modifier, or with a blocking panel open; `[` and `]` on a focused track still step items.
  - The span chip, footer scale and contig cell follow the active region; the locus field shows `chr1:1-1,000 chr2:1-500`.
  - The hover line and tip show only in the column under the pointer, with that column's contig in the footer.
  - The shortcuts sheet lists 15 rows in 3 groups with `,` and `.` in Move.
  - At 1 pane `,` and `.` leave the live region text, the view, the emitted events and `defaultPrevented` as they were.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-session.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** One helper finds the pane under a clientX from the `cols` lefts; `drag`, `pinch` and `down` carry their pane. `,` and `.` run before the focused-track block with the same text-field and panel gate as `KEYS`. With 1 pane the handler returns before touching the live region, the view or the event, and does not call `preventDefault`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts tests/docs-genome-browser.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 87,973, `element.js` at most 89,480.
- [ ] **Step 5: Commit** `Route pointer and keys to the region under the pointer, and add the , and . keys`.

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

### Task 13: Typeahead completes the token at the caret (parallel)

**Files:**
- Modify: `src/browser/toolbar.ts` (`locusField` L105-183: `suggest` query, `choose` L133-136, `retry`, `invalid` L116)
- Test: `tests/browser-typeahead.test.ts` (additions only)

**Interfaces:**
- Consumes: `tokens` (Task 6); the `go` hook (Task 12).
- Produces: caret-token typeahead. `ToolbarHooks` does not change.

- [ ] **Step 1: Write the failing tests:** with `GENE1 BR|` and the caret after `BR`, `suggest` gets `BR` 150 ms after the last input; under 2 characters in the caret token no search runs; picking `BRCA2` replaces that token, leaves `GENE1 BRCA2` in the field and calls `go` with it; a picked name with a space goes in as `"heat shock protein"` when other tokens exist and bare when alone; with no space in the field `pick(row)` runs as in 0.7.0; every existing typeahead test passes unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-typeahead.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** from `input.selectionStart`; the stale-result check compares the caret token.
- [ ] **Step 4: Run the test file and the Node 22 size check after the rebase.** Expected: PASS; `index.js` grows by at most 400 bytes.
- [ ] **Step 5: Commit** `Complete the locus token at the caret and keep the other tokens`.

### Task 14: Selection column, Open beside and highlights per column (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`sel` L59, `itemsFor` L469, `say` L473, `step` L477, `enter` L484, `click` L490-503, `selKey` L505, `reads` L519, detail `panel` L539-550, `over` L552, `openDetail` L570-574, `mark` L221, `bandAt` L228-235, marks panel L238), `src/browser/detail.ts` (`Open beside` button)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: panes, cells, active (Tasks 9 to 11).
- Produces: `sel:{tv,it,pane:Pane}`; the `Open beside` button and its disabled title.

- [ ] **Step 1: Write the failing tests** (2 panes, chr1 and chr1, then chr1 and chr2):
  - A click in column 2 selects the item from column 2's hits at `x-439`; `[`, `]` and Enter step in the selection's column, else in the active one.
  - The detail panel's `Open beside` adds a region right of the selection's column on the item's extent; at 8 regions the button is disabled with title `Open beside is off at 8 regions, the most the browser shows.`; at 2 regions in 250 px it shows the `narrowText` refusal on press and adds no region; at 1 pane the detail panel shows `Open beside`, and pressing it opens 2 regions with the item's extent in column 2.
  - The selected extent bar draws on the ruler of every column on the item's contig and on no other.
  - Shift-drag on column 2's ruler adds a highlight in region 2 coordinates; each column draws the highlights on its own contig; `Zoom to` in the popover and the panel moves the active region.
  - Closing the region that holds the selection clears it and closes the detail panel; closing another region keeps both. Closing the region whose highlight mark popover is open closes the popover; closing another region keeps it.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Detail fetches pass `it.di.contig`, which `items.ts` already sets, so `host.detail` never falls back to `s.shown`.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 89,973, `element.js` at most 91,480.
- [ ] **Step 5: Commit** `Keep the selection in its column, add Open beside and draw highlights per column`.

### Task 15: One y range across columns

**Files:**
- Modify: `src/browser/painter.ts` (`DrawOpts` L31), `src/browser/draw/signal.ts` (L8-10), `src/browser/draw/alignment.ts` (L84-85), `src/browser/draw/variant.ts` (L23), `src/browser/browser.ts` (`paint` passes per-column opts), `src/browser/menu.ts` (`top`)
- Test: `tests/browser-regions.test.ts`, `tests/browser-draw.test.ts` (additions only)

**Interfaces:**
- Produces: `DrawOpts.range?:{min,max}`, `depthMax?`, `densityMax?`; `signalRange(d,v):[number,number]`, `maxDepth(d,v):number`, `maxDensity(d):number`; `trackScale(tv,cols)` (Shared types), the one function `paint` and `figure` (Task 18) call for a track's range, `depthMax`, `densityMax` and forced `junctions:'on'`.

- [ ] **Step 1: Write the failing tests:**
  - Draw functions with none of the 3 fields give the 0.7.0 call lists (the pinned hit lists at `browser-reads.test.ts:295-304` stay).
  - 2 columns of one signal track with values 0 to 10 and 0 to 100 both label 0 to 100; `min` and `max` on the track win.
  - Coverage takes the deepest column in view; junction counts keep their own scale.
  - 2 columns of one variant track in density mode, with densest bins 3 and 12, both scale to 12.
  - When any column's data has junctions, every column draws the 40 px band, so reads start at the same y.
  - An `Auto` alignment track with 3 rows in column 1 and 40 rows in column 2, with the band on in both, gets each column's pitch from `rowFit(rows,h-rt-6)` of `draw/alignment.ts:123` for the test's track height; the 2 pitches differ and match that formula.
  - A column still loading leaves the range to the columns with data, and its arrival redraws the others with the wider range.
  - At 1 pane `drawTrack` gets none of the 3 fields; the menu's Fixed scale starts from the largest value across columns.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-draw.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `paint` gathers each track's column data first, calls `trackScale` at 2 or more panes, then draws; a band-on column sets `junctions:'on'` in every column's opts. Task 18 calls the same `trackScale` from `figure`, so the export and the screen use one result.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 90,373, `element.js` at most 91,880.
- [ ] **Step 5: Commit** `Share one y range per track across its columns`.

### Task 16: Allele grouping with groupContig

**Files:**
- Modify: `src/browser/browser.ts` (`setView` L246 contig-change clear, `grouped` L521, `groupAt` L524, `groupKey` L530-537, `load` options L332, `getState` leaves `groupContig` out at 1 pane)
- Test: `tests/browser-regions.test.ts`

**Interfaces:**
- Consumes: `groupContig` in `STATE_KEYS` (Task 7).
- Produces: `grouped(tv,p)` is true when `group` lies in `p`'s window and `p.view.contig` equals `groupContig`, read as pane 0's contig when absent.

- [ ] **Step 1: Write the failing tests** (2 panes on chr1 and chr2):
  - `g` on a focused alignment track groups at the active region's center and sets `groupContig` to its contig.
  - A grouping at chr1:5,001 makes column 1's fetch carry `group`, and column 2 on chr2 at a window holding 5,001 fetches without it.
  - Moving region 2 to another contig keeps the grouping while region 1 shows chr1; moving region 1 off chr1 too ends it, with one `state` event.
  - `getState()` and the session tracks of `exportSession()` at 2 panes write `groupContig`; at 1 pane neither does (`exportSession` copies `portable(tv.options)`, so the rule covers it too), and the 1-pane grouping tests at `browser-reads.test.ts:376-440` pass unchanged.
  - `setState` with `group` and no `groupContig` reads pane 0's contig.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts tests/browser-reads.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** At 1 pane the end rule gives the 0.7.0 behavior: the view leaves the contig, the grouping ends.
- [ ] **Step 4: Run the test files and the Node 22 size check.** Expected: PASS; `index.js` at most 90,673, `element.js` at most 92,180.
- [ ] **Step 5: Commit** `Keep an allele grouping on its contig across regions`.

### Task 17: State, link and session with several regions

**Files:**
- Modify: `src/browser/browser.ts` (start-up: the link, state and session cases on top of Task 12's `at()`, `getState` L634-639, `setState` L641-658, `exportSession` L660-665)
- Test: `tests/browser-session.test.ts` (additions only)

**Interfaces:**
- Consumes: `tokens` (Task 6); `cleanState` caps (Task 7); `setLoci` (Task 9); `openLoci` (Task 10); the start-up `at()` (Task 12).
- Produces: `state.locus` is the space-joined `formatLocus` of every pane, in coordinates.

- [ ] **Step 1: Write the failing tests:** 3 regions round-trip through `readHash(writeHash(getState()))` and `setState`; `getState().locus` at 1 pane is byte for byte the 0.7.0 text (the pinned tests pass unchanged); a link with 3 loci opens 3 regions; a link whose second locus names a contig the assembly lacks falls through to `config.state`, then `config.locus`, as one unplaced locus does; `createBrowser(el,exportSession())` restores 3 regions; `setState` with a spaced locus emits one `state` event and one `loci` event.
  - Narrow start (ruling 13): `createBrowser` in a 250 px element with `state.locus` of 3 loci opens 3 regions; in a 0 px element it opens 3 and draws them after a resize to 870 px; `setState` with 3 loci at 250 px keeps 3 regions.
  - A pan of region 2 at 2 panes gives, 150 ms later, a `state` event whose `locus` holds region 2's new locus.
  - After `goTo('GENE1 GENE2')`, `getState().locus`, the hash and `exportSession().locus` hold 2 `formatLocus` coordinate loci and neither name; a browser made from that state with no `names` config opens both regions.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** State and link loci resolve as coordinates only, never through the name index. Start-up and `setState` call `openLoci(list,true)`.
- [ ] **Step 4: Run the test file, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 90,823, `element.js` at most 92,330.
- [ ] **Step 5: Commit** `Keep every region in the state, the link and the session file`.

### Task 18: Export of every column

**Files:**
- Modify: `src/browser/export.ts` (`HEAD` L9, `Figure` L13, `figureSize` L18, `paintFigure` L31-56), `src/browser/browser.ts` (`figure` L667-671, `exportPanel` L676-680)
- Test: `tests/browser-session.test.ts`, `tests/figure-export.test.ts` (additions only)

**Interfaces:**
- Consumes: `trackScale` (Task 15), whose result `figure` copies into `Figure.tracks[].opts`.
- Produces: `Figure.cols?:{contig:string;length:number;start:number;end:number;left:number;width:number;title:string;highlights?:Band[];cyto?:Cyto;data:(TrackData|undefined)[]}[]`, present at 2 or more panes; head 64 px with it.

- [ ] **Step 1: Write the failing tests:** at 1 pane `exportSvg()` is byte-identical to the 0.7.0 output (the pinned 666 x 391 px test passes unchanged); at 2 panes the SVG is `label+870` wide and 20 px taller, holds one `ruler` group per column at left 0 and 439, the 2 header loci as text, each track drawn twice inside clips of 431 px, and the ideogram when cytobands load; `exportPng` at 2 panes has the same size times the ratio; the export panel shows the joined loci; 2 signal columns with values 0 to 10 and 0 to 100 both label 0 to 100 in `exportSvg()`, and a junction band in one column draws in every column of the SVG.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts tests/figure-export.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `shift` per column inside the existing `at` group names.
- [ ] **Step 4: Run the test files, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 91,423, `element.js` at most 92,930.
- [ ] **Step 5: Commit** `Export every region with its header, overview and ruler`.

### Task 19: Wrappers: onLoci and browser-loci (Sonnet, parallel)

**Files:**
- Modify: `src/genome-browser-integration.ts` (`BrowserProps` L4-12, subscriptions L26, `go` fix text), `src/genome-browser-react.tsx` (L6, L9, L11), `src/svelte/GenomeBrowser.svelte` (L4, L7), `src/genome-browser-vue.ts` (emits L11, callbacks L17), `src/genome-browser-element.ts` (`MsaBrowserEventMap` L8, callbacks L19)
- Test: `tests/browser-integrations.test.ts` (additions only)

**Interfaces:**
- Consumes: `BrowserEvents.loci` (Task 9).
- Produces: `BrowserProps.onLoci?:(l:Locus[])=>void`; Vue `loci` emit; element `browser-loci` event.

- [ ] **Step 1: Write the failing tests:** `mountBrowser` forwards `loci` to the latest `onLoci` and removes it on destroy; the element dispatches `browser-loci` with `Locus[]`; the Vue component emits `loci`; the React and Svelte components pass `onLoci`; a host that copies `onLocus` back into the `locus` prop keeps 3 regions after region 1 pans, and keeps 3 regions with 0 `onLocus` calls after region 2 pans (real `createBrowser`, `worker:false`); the refused-locus test at L53-56 still matches with the new fix text naming space-separated loci.
- [ ] **Step 2: Run `npx vitest run tests/browser-integrations.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** in all 5 lists; check the fake browser's `on` accepts `loci`.
- [ ] **Step 4: Run the test file, `npm run check`, the Node 22 size check after the rebase.** Expected: PASS; each wrapper grows by at most 100 bytes over the feat branch.
- [ ] **Step 5: Commit** `Add onLoci and browser-loci to the wrappers`.

### Task 20: Reference, guide, UI spec and changelog

**Files:**
- Modify: `docs/reference/genome-browser.md`, `docs/reference/genome-browser-guide.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (ruler head row L539, export figure L595, header row states, `Open beside`, overview click and drag, the 8 px column gap and the 5 refusal texts of ruling 8 and Shared types), `CHANGELOG.md`, `README.md` (rows L159, L161), `CLAUDE.md` (the `src/browser/` module list and the genome import count), `tests/docs-genome-browser.test.ts`, `tests/docs-genome-browser-guide.test.ts`

- [ ] **Step 1: Edit the pinned tests first:** `docs-genome-browser.test.ts:22-29` allows `## Unreleased` before `## 0.7.0`, keeps the 0.7.0 slice, and runs the banned-word check over the Unreleased slice; a new `describe('genome browser release 2b docs')` pins `assembly.cytobands`, `getLoci()`, `setLoci(list)`, `loci`, `onLoci`, `browser-loci`, `groupContig`, the 8-region and 100 px limits and the reference signatures against `browser.ts`; the guide's `SECTIONS` gains `Regions side by side` after `Highlights` (14 sections), so in `tests/docs-genome-browser-guide.test.ts` `section(9)` becomes 10, `section(11)` 12 and `section(12)` 13, while `section(2)` and `section(4)` stay.
- [ ] **Step 2: Run `npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Write the docs.** The `on(type, fn)` row at `docs/reference/genome-browser.md:190` adds `loci`. The guide section shows `json config` blocks with a 3-token `locus` and `assembly.cytobands: 'https://data.example.org/cytoBand.txt'`, served from `tests/fixtures/browser/cytoBand.txt` by the test's fetch stub, and the hg38 download command `curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz`. CHANGELOG lines go under `## Unreleased`, `### Added: @nuin/genome-browser`.
- [ ] **Step 4: Run the 2 test files and `npm run build:guide`.** Expected: PASS.
- [ ] **Step 5: Commit** `Document the ideogram and regions side by side`.

### Task 21: Demo and browser tests

**Files:**
- Modify: `scripts/browser-fixtures.mjs` (`--demo` writes a synthetic `cytobands.txt` for chr1 200,000 and chr2 60,000), `scripts/browser-fixtures.sh` (demo keep list), `demo/public/browser/cytobands.txt`, `examples/browser/main.ts` (`assembly.cytobands`, Files list entry labeled synthetic, a `Two regions` link that calls `setLocus('chr1:1-6,000 chr2:1-6,000')`), `tests/genome-browser.spec.ts` (L49-60: 7 files becomes 8)

- [ ] **Step 1: Regenerate the demo data** with `scripts/browser-fixtures.sh demo demo/public/browser`; only `cytobands.txt` is new and the other files are byte-identical.
- [ ] **Step 2: Add Playwright tests** (Chromium and WebKit): type 3 loci in `Locus or feature name` and see 3 header cells; drag in column 2 and see only region 2 move; close region 2 and see 2 cells; export SVG and find 2 `ruler` groups; axe finds no violation with the header row shown; the ideogram band rects appear in the demo's SVG export; the touch test at L534 passes.
- [ ] **Step 3: Run `npm run build && AK_PORT=4175 npx playwright test`.** Expected: all pass in both browsers; a WebKit `page.goto` timeout is rerun 3 times before it counts.
- [ ] **Step 4: Commit** `Show the ideogram and 2 regions in the demo`.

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
