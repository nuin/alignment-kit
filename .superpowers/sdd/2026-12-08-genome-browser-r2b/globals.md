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

