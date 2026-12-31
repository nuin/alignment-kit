# Genome browser release 3f implementation plan: breakpoint split view, joins and read links

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `Open mate` opens the far end of a structural variant as a new region right of the detail's region. One curve joins the 2 ends of a key that sit in 2 columns. An alignment track draws up to 500 lines from a read to its mate or SA segment in another column. At 1 region nothing changes, and no read name reaches a saved or emitted channel.

**Architecture:** one branch `feat/genome-browser-r3f`, Tasks 1 to 20 in order.
- `mateOf` in `src/browser/data/arcs.ts` picks the far end and its window. `GenomeBrowser.openMate()` opens it through `keep()` (`src/browser/browser.ts:401-404`).
- The new `src/browser/draw/links.ts` holds `crossPlan`, run before the column loop, and `crossPass`, run after it. It is the only module that imports `joins`, `drawJoins` and `mateLinks`.
- The joins index sits in a `WeakMap` per records array beside `PRE` (`src/browser/draw/arcs.ts:12`). The read-link index sits in a `WeakMap` per `AlignmentData` in `draw/alignment.ts`.
- The worker adds `AlignmentData.sa` through `parseSa` (`src/browser/data/sa.ts`) only at 2 or more regions with links on.

**Tech Stack:** TypeScript and esbuild with full minify (PR #77). Vitest runs under jsdom and node with `worker: false`. Playwright runs Chromium and WebKit, and the benchmark runs headed Chromium. Fixtures use bash with samtools, bgzip, tabix and bcftools. No new dependency.

**Spec:** `/Users/nuin/Projects/alignment-kit-r3f-prep/docs/superpowers/specs/2026-12-26-genome-browser-r3f-split-view-design.md` (778 lines), approved 2026-12-30 ("yes, ultracode") with its 26 calls. It binds, and so do its maintainer answers 1 to 9, cited as "(answer N)". The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` and the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` also bind. Prototype `0e72410` on `scratch/r3f-proto` (worktree `/Users/nuin/Projects/alignment-kit-r3f-proto`) is reference only; the build writes its own code and tests. Where this plan departs from the spec, a Plan ruling says why.

## Global Constraints

Branch and base:
- Worktree `/Users/nuin/Projects/alignment-kit-r3f-build`, branch `feat/genome-browser-r3f`, cut from `origin/master` after PR #77 merges.
- Task 1 Step 0 runs `git diff --quiet c94c538 HEAD -- src scripts packages tests package.json package-lock.json`. A nonzero exit stops the build.
- Line numbers are at `c94c538`. Its `src` differs from the spec's `fb91ba6` by one line (`GenomeBrowser.displayName`, `src/genome-browser-react.tsx`), so the spec's `src/browser` lines hold. After a task edits a file, later tasks find code by name.
- The PR carries no spec or plan. The controller saves this plan as `docs/superpowers/plans/2026-12-30-genome-browser-r3f-split-view.md` in its own docs PR.
- Implementers never rebase, merge or push. Commit messages name no AI tool or model.
- Forbidden: `git stash`, `git checkout -- <file>`, `git restore` of a file, `git branch -D`, and `rm -rf` outside the worktree.

Commands:
- Every `node`, `npm` or `npx` command runs as `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH <cmd>`. The default `node` is 26.15.0 and prints other gzip sizes.
- `AK_PORT=4196` for Playwright, the dev server and the benchmark. No 2 benchmark runs overlap on the machine.
- VERIFY ends every task: `npm test && npm run check && npm run check:quality`, each with the Node prefix. A task fixes the tests its change breaks, in that task.
- SIZE runs after each task that adds code to an entry, the worker or a lazy chunk:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r,readdirSync} from 'node:fs';const D='packages/genome-browser/dist/';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r(D+p),()=>readdirSync(D)))console.log(x.entry,x.gzip)"
```

- CLOSURE runs with SIZE from Task 6 on. Full minify renames identifiers, so CLOSURE reads source imports and dist string literals only:
  - `grep -rlE "^import [^;]*\b(joins|drawJoins|mateLinks)\b" src` prints `src/browser/draw/links.ts` alone.
  - `grep -rlE "^import \{[^}]*\bparseSa\b" src` prints `src/browser/host.ts` alone. `import type` is allowed elsewhere.
  - `grep -l 'Link reads across regions' packages/genome-browser/dist/*.js` prints one `menu-*.js` and `genome-browser.global.js`.
  - `packages/genome-browser/dist/` still holds one file each of `selector-*.js`, `menu-*.js`, `dialogs-*.js`, `detail-*.js` and `host-*.js`.
  - No 3f code reads a function or class `.name`.
- BENCH is the one way to run the benchmark: Tasks 2, 10 and 17, and Task 20 under R20. It runs in the background, after `sysctl -n vm.loadavg` shows a 1-minute load of 16 or less. The PR does not commit the results file, so BENCH restores it:

```sh
cp docs/genome-browser-benchmark-results.json .bench/keep.json; AK_PORT=4196 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser > .bench/run-<task>.log 2>&1; echo $? > .bench/run-<task>.exit; cp docs/genome-browser-benchmark-results.json .bench/run-<task>.json; cp .bench/keep.json docs/genome-browser-benchmark-results.json; git diff --quiet -- docs/genome-browser-benchmark-results.json
```

- `.bench/run-<task>.exit` holds the benchmark's own status: 0 when every gate passes, else 1 (`scripts/genome-browser-benchmark.mjs:441`). The chain ends with `git diff --quiet`, so its exit proves only the restore.

Bytes (gzip 9 of the static closure, `sizeRows` at `scripts/package-tools.mjs:31-44`, Node 22.14.0):
- Base at `c94c538`: `index.js` 84,386, `react.js` 85,371, `svelte.js` 85,131, `vue.js` 85,454, `element.js` 85,640, `formats.js` 22,714, `jbrowse.js` 7,099, `cli.js` 30,247, `browser-worker.js` 37,127, `genome-browser.global.js` 163,783, `style.css` 6,639, `selector-*.js` 5,094, `menu-*.js` 5,242, `dialogs-*.js` 3,866, `detail-*.js` 3,738, `host-*.js` 15,070. Task 1 Step 0 measures them again for the ledger.
- Rows in `packages/genome-browser/size-budget.json`: `index.js` 84,992; `react.js`, `svelte.js`, `vue.js` and `element.js` 86,016; `formats.js` 23,552; `jbrowse.js` 7,168; `cli.js` 30,720; worker 37,888; global 204,800; `style.css` 14,336; `selector-*.js` 5,120; `menu-*.js` 6,144; `dialogs-*.js` 4,096; `detail-*.js` 4,096; `host-*.js` 15,360.
- `element.js` has 376 bytes of room and `index.js` 606. `npm run check:size` then fails from lane S on, as expected until Task 20.
- Caps in `packages/genome-browser/size-caps.json`: 5 entries at 95,232, worker 41,984, `style.css` 14,336, global 204,800. Only the maintainer edits them.
- Stop rules: an entry above 95,232 or a worker above 41,984 stops the task. The controller asks the maintainer.
- Report lines: an entry above 94,208 or a worker above 40,960 goes to the maintainer, and the build goes on.
- The spec's estimate after 3f under full minify: `element.js` 88,194 (L) to 90,451 (H), worker 37,418 to 37,472. Each task report lists SIZE.
- Only Task 20 edits `size-budget.json`, `docs/performance.md` and `CHANGELOG.md`. Task 13 changes the import count at `CLAUDE.md:48` from 14 to 15. Task 20 edits the rest of `CLAUDE.md`. A row rises to the next KiB above its measured size; a size above 94,208 takes 95,232.
- The prep test 'records the prep for 3f size rows ...' (`tests/docs-genome-browser.test.ts:659`, describe at `:656`) fails once a row rises. Task 20 drops only its line `expect(n(c[3]),e).toBe(budget[e])`.

What stays:
- Not edited: `src/genome/`, `src/tokens.json`, `src/style.css`, `src/formats/`, `src/browser/jbrowse.ts`, `src/browser-cli/`. `git diff c94c538 -- src/genome src/tokens.json src/style.css` stays empty.
- At 1 region, DOM, pixels, events, fetches and state equal `c94c538`. These pass unchanged: `tests/fixtures/browser/one-region.json` byte for byte, `tests/browser-one-region.test.ts`, and the 3d and 3e draw, session and figure tests.
- The menu pins pass unchanged: `tests/browser-junctions.test.ts:345`, `tests/browser-ui.test.ts:105`, `tests/docs-genome-browser-guide.test.ts:83`, `tests/browser-pairs.test.ts:467` and `tests/browser-reads.test.ts:712-715`.
- Privacy: read names, sample names, SA text and variant IDs stay out of the hash, the share link, `stateText`, the session file, every event and the console. The live region and the status line may name a variant ID or a locus, never a read.
- No new fetch target and no runtime dependency. The mate column fetches the shown tracks from the URLs and `File`s the caller passed.
- No color, label, order or threshold means more than a class or a position. Nothing names pathogenicity, pass, fail or reportable status.
- Clean room: never open igv.js, JBrowse, `@gmod`, htslib, htscodecs, bcftools, samtools or pysam source. Allowed: SAMv1, SAMtags, VCF 4.3 and 4.4, the bedtools BEDPE page and the JBrowse 2 public docs. The tools may run on fixtures.
- No agent opens, lists or searches `/Users/nuin/Projects/audit-corpora`. Only `scripts/similarity-audit.mjs` reads it (Task 18).
- Every new message is a 3-part `Msg` in `src/browser/msg.ts`, listed in `MSG` (`src/browser/msgs.ts:3`) and sampled in `BRO` (`tests/messages.test.ts:15`). Fix line 1 ends in a colon; a later line matches CMD or CFG (`:17-18`). Texts pass `BAD` (`:16`) and hold no em or en dash.
- Source style of `src/`: dense, short names, many statements per line, few comments. DOM classes are whole string literals, and state goes in attributes. Knip lists no unused export, and it counts test imports: `SVG_CELLS` (`painter.ts:35`) has only test importers and no tag. So `/** @public */` goes only on an export that no `src` or test file imports, as on `VariantRows` (`data/arcs.ts:9`).
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Sonnet implements and reviews each task; Opus reviews the whole branch. Each Workflow run holds at most 8 concurrent agents and 40 in total.
- No version bump. Changelog lines go under `## Unreleased` (`CHANGELOG.md:29`).

Limits and marks, copied from the spec (tasks cite them):
- `PANES_MAX` 8 regions; `need(n)` is `100 n + 8 (n - 1)` px; `MAXTEXT` is 2,400 characters of locus text (spec:351, :357-358).
- Mate window: the end's position, clamped at 1, with half width `max(500, max(|u[0]|, |u[1]|) + 100)` (spec:151-153).
- `ARC_MAX` 500 arcs per column and 500 joins per track; `LINK_MAX` 500 read links per track per frame (spec:353-354).
- `SA_MAX` 4,096 segments per window and `DENSITY_ABOVE` 5,000 records (spec:355-356). `SVG_CELLS` 200,000 counts no line or curve (spec:359).
- Joins: class color, 1.5 px, 3 px selected, dash [4, 3] for IMPRECISE, apex `min(band - 6, 6 + 0.35 x dx)` (spec:263-264).
- Read links: one 1 px `--ak-muted` line each, dash [3, 3] for SA (spec:267). They push no hits (spec:276).
- Join hits: a 12 px box at each end, from y 2 to the band floor (spec:272).
- No new token (spec:313) and no new lazy chunk (spec:101). Each link mark stands at 3:1 or more on bg, panel and the read bodies (spec:327).
- Gate limits: `lim = max(16, 1.1 x refresh)`; split open 300 ms; joins paint at the master base plus 0.3 ms; read-links paint at most 1.5 ms added (spec:556-567).

## Review Focus

Failures the spec implies that its Tests table (spec:521-538) does not exercise. Each line names the task that owns its test.

1. A stale record. Select BND A, then BND B, and call `openMate()` before B's detail reply lands (`browser.ts:948-958`). It throws `splitNone` and never opens A's mate. Test: Task 4.
2. A far column that changes under a join. Its data arrives after a source b join drew: one curve stays and gains the far box. Its region closes: the join turns back into a stub, and `tv.cross` and the `say` tail name no closed region. Test: Task 8.
3. A BAM whose header lists `chrB` before `chrA` (`split/rev.bam`). A mate link reaches the column of `TrackInfo.contigs[mateRef]` by name, not by the assembly's contig order (`host.ts:113`). Test: Task 14.
4. `mateLinks: false` set at 2 regions, then a close to 1 region and a reopen to 2. The row hides at 1 and shows unchecked at 2, and the key stays in `getState()`. Test: Task 11.
5. A change of the active region with `,` or `.` while both caps bind (`browser.ts:204` only refreshes). Joins and read links refill from the new active column, both notes recount, and no fetch starts. Tests: Task 8 (joins), Task 14 (read links).

## Plan rulings (2026-12-30)

- R1: Task 1 writes the test fixtures and Task 2 the bench fixtures, since lanes S and J read `tests/fixtures/browser/split/`. Lane U (Task 11) runs before lane L, since the host reads `j.options.mateLinks` (Task 12). Cost: none.
- R2: 3 Workflow runs. Run 1 holds Tasks 1 to 7, run 2 Tasks 8 to 14, and run 3 Tasks 15 to 20 with the final review. 7 tasks with one fix loop each take at most 28 agents. Cost: 2 restarts.
- R3: the joins paint base comes from the Task 2 run. `src` then equals master after #77, so it is the master run of spec:570. Task 2 also records the base figures and loads of `gt1` and `arcs8`. Cost: one full run.
- R4: `mateOf` centers a BND on the mate POS, clamped at 1, and a DEL, DUP or INV on POS or END. Spec:145 opens the other anchor of a BEDPE row, and spec:152 sets its `u` to half the anchor length. A BEDPE row centers on the other anchor's midpoint with `u = ceil(len / 2)`. A BEDPE foot sits at an anchor edge, so centering on it would leave half the anchor out. Cost: none.
- R5: `seen(e, v)` is the one in-view test for the end choice and refusal 5. It is the arc test of `drawArcs` (`draw/arcs.ts:23`): equal `normContig` and `v.start <= e.at <= v.end`. Cost: none.
- R6: `mrec` holds the record of the variant detail's reply. `openDetail` clears it first (`browser.ts:948`), and the panel's `onClose` clears it (`:919-928`). `<name>` in texts is the ID unless `.`, else `<contig>:<pos>`. Cost: one field.
- R7: `DetailHooks` gains `split(): void` and `mateOff(): string | undefined`. `split` runs `openMate()` and hands a throw's message to `refuse` (`browser.ts:330`). Cost: none.
- R8: the cross pass is 2 calls. `crossPlan` runs before the loop, because `drawArcs` must skip joined keys through `DrawOpts.links`. `crossPass` runs after it and draws. The spec's single `crossPass(p, cs, o)` cannot hand that set to the loop. Cost: one export.
- R9: `TrackView.draw(cs, c, active = 0)` takes the active column. `update` passes `this.active` (`browser.ts:463`), and `Figure.active` carries it to `paintFigure`. Cost: one parameter.
- R10: `tv.cross` holds the last frame's counts in the `Cross` shape of Task 8. The legend keys, both notes and the `say` tail read it. It is undefined below 2 columns. Cost: one field.
- R11: source b tests the far column's view only (spec:206), not its data. A join then draws toward a loading column, or one whose contig is absent from the file's index. Arriving data with the key turns it into source a, with no second curve. Cost: none.
- R12: `DrawOpts.links` holds `Ends.key` values, one set per column. A key joins once per track, at its first pair in cap order. A third column with the key keeps its stub. Cost: none.
- R13: `trackMenu(tv, file, hk, contig = '', colors = LIGHT, regions = 1)` takes the region count. `menu()` passes `this.panes.length` (`browser.ts:629`). Cost: one parameter.
- R14: `saCut(locus)` names the column's view, `formatLocus(toLocus(v))`. Note plurals follow the arc note (`browser.ts:850`): `1 join not drawn`, `1 read link not drawn`. Cost: none.
- R15: a pan gate that fails in a run whose recorded load passed 8 runs once more (question 2). The rerun waits up to 30 minutes for a load of 8 or less, else starts at 16 or less. The second run decides and is the one frozen. The report holds both. Cost: up to one run per benchmark task.
- R16: a gate that fails in the Task 2 base run is a base failure. Task 2 records it and goes on, and Tasks 10 and 17 do not stop on it. Question 1 decides whether it blocks the PR. Every other failed gate follows answer 9 a. Cost: none.
- R17: mate links need the BAM contig names, since `mateRef` indexes `TrackInfo.contigs` in header order (`host.ts:113`). `crossPass` takes them as `names` from Task 8 on. The figure track entry carries `names` from Task 9 on. Cost: one figure field.
- R18: `say(it, i, n, p, tv)` takes the track. The tail `, linked to region <k>` shows only when `tv.cross.joined` holds `<column>:<variantKey>`. A key past the cap adds no tail. Cost: one parameter.
- R19: the similarity record covers `src/browser/data/sa.ts`, `src/browser/draw/links.ts` and the 3f hunks of `draw/arcs.ts`, `draw/alignment.ts` and `data/arcs.ts`. `method.files3f` lists them. The script has no per-file field, so the implementer writes `in3fFiles` by hand, as 3e did. After the final review the user deletes the clone folder by hand (answer 8). Cost: one user step.
- R20: Task 20 runs BENCH and freezes again when a commit after Task 17 touches `src/browser/`. Tasks 16 and 19 may fix a bug there. Cost: maybe one run.
- R21: `split/rev.bam` holds the reads of `split/reads.bam` with `@SQ` lines ordered `chrB`, `chrA`. `split/svs.vcf.gz` holds every record on `chrA`, so its one-line BND's mate contig is absent from its index. Cost: about 4 KB.

## Questions for the maintainer

A bare "merged", or an approval with no answer, means the default as written.

1. The genotype 1 px gate. `genotypes 1 region, 1,600 variants, 2,504 samples at 1 px, pan p95 ms` (`scripts/genome-browser-benchmark.mjs:435`) reads 16.4 ms at `c94c538` against 16. That run sat at a load of 3.8 to 6.4; the 3e freeze read 15.3. 3f edits no genotype file, and `crossPlan` returns early at 1 region.
   - a (default): the limit stays 16 ms. Under R16 the build runs to the end. The PR opens with the gate named as failing and waits unmerged for your ruling (spec:548).
   - b (recommended): the limit stays 16 ms. A gate that also fails in the Task 2 base run does not block, given no diff in the genotype files. The PR body records both figures; the fix goes to 3g.
   - c: relax this one limit to 17 ms. Task 17 adds `gt1PanMs: 17` to `GATES` (`:14`) and uses it as the limit at `:435`. Task 20 states the new limit in `docs/performance.md`.
   - d: a 3f fix lane for the 1 px path, such as the 2 px floor of 3e R12. Users then see other row heights.
   - Why b: the failure predates the branch, and b keeps the limit and its record.
2. A rerun of a load-sensitive gate. `arcs 8 regions of 3 kb, VCF, 500 arcs each, pan p95 ms` read 16.6 to 16.9 ms at a load of 11 to 19, and 10.3 at a low load. `LOAD_MAX` is 16 (`:14`).
   - a (default, recommended): R15, one rerun after a failure above load 8. The rerun waits up to 30 minutes for a load of 8 or less.
   - b: no rerun; the first run at a load of 16 or less decides.
   - Why a: load alone moved `arcs8` by 6.3 ms or more, so one low-load rerun tells load from code.

## Order and models

| Order | Task | Lane | Run |
|---|---|---|---|
| 1 | Split fixtures, their expected texts and the base pin | C | 1 |
| 2 | Bench mode `links`, the joins paint row and the base run | C | 1 |
| 3 | `mateOf` and `seen`: the far end and its window | S | 1 |
| 4 | `openMate()`: 7 refusals, 7 Msgs and the live text | S | 1 |
| 5 | The `Open mate` button | S | 1 |
| 6 | The joins index and `joins()` | J | 1 |
| 7 | `drawJoins`, join hits and the `drawArcs` skip | J | 1 |
| 8 | `crossPlan` and `crossPass` on screen, the joins note and the `say` tail | J | 2 |
| 9 | Joins in the figure export and `Figure.active` | J | 2 |
| 10 | Joins gates and the lane J check | J | 2 |
| 11 | The `mateLinks` option and the menu row | U | 2 |
| 12 | `parseSa` in the host and `saCut` | L | 2 |
| 13 | `Drawn.rg` and the read-link index | L | 2 |
| 14 | `mateLinks()`: read links, legend keys and the note | L | 2 |
| 15 | Read links in the figure export | L | 3 |
| 16 | Playwright spec of the split view | C | 3 |
| 17 | Split and read-link gates and the 42-gate freeze | C | 3 |
| 18 | Similarity screen of the 3f files | C | 3 |
| 19 | Privacy tests of the 3f channels | C | 3 |
| 20 | Docs, size rows and all gates | C | 3 |
| final | Whole-branch review (Opus) | C | 3 |

---

### Task 1: Split fixtures, their expected texts and the base pin

**Files:**
- Modify: `scripts/browser-fixtures.sh` (usage at `:2` and `:6`, `need` at `:7`, a `split` mode after the `svs` mode, which starts at `:79`; the `arcs` mode is `:37-44`)
- Modify: `scripts/browser-fixtures.mjs` (usage at `:2` and `:8`, a `--split` block after the `--arcs` block, which ends with `process.exit(0)` at `:302`, before `const ci=` at `:304`)
- Create: `tests/fixtures/browser/split/` with 17 files: `ref.fa`, `ref.fa.fai`, `reads.bam`, `reads.bam.bai`, `rev.bam`, `rev.bam.bai`, `bnd.vcf.gz`, `bnd.vcf.gz.tbi`, `svs.vcf.gz`, `svs.vcf.gz.tbi`, `pairs.bedpe.gz`, `pairs.bedpe.gz.tbi`, `reads.view.txt`, `bnd.query.txt`, `svs.query.txt`, `windows.txt`, `planted.json`
- Test: `tests/browser-fixtures.test.ts` (a new `describe('split fixtures')` after the `gt fixtures` block, which ends the file at `:231`; the 3 MiB test at `:146-149` stays and passes)

**Interfaces:**
- Consumes: nothing from earlier tasks. The base `c94c538`, `BamFile` (`src/formats/bam.ts:44`: `contigs()`, `read(name,from,to)`, `tagsText(batch,i)` at `:116`) and the tools node, samtools, bgzip, tabix, bcftools.
- Produces `tests/fixtures/browser/split/planted.json`:

```ts
{seed:20261226; contigs:{chrA:20000;chrB:20000}; sentinels:['ZZ_READ_A','ZZ_READ_B'];
 reads:{cross:string[6];split:string[6];far:string[4];shared:[string,string]};
 bnd:{id:string;mate:string;form:'t[p['|'t]p]'|']p]t'|'[p[t';imprecise:boolean}[];   // 8 records, 2 per pair, file order
 svs:{del:'del1';dup:'dup1';inv:'inv1';oneLine:'bnd1';ctg:'ctg1';telo:'telo1';single:'sgl1';short:'sdel1';dot:'.'};
 bedpe:string[6]; windows:{file:string;locus:string;ids:string[]}[13]; mates:Record<string,string>; sha256:Record<string,string>}
```

- `mates` maps the R6 name of 10 records to the `formatLocus` text of the mate window. Its 10 keys are `bndA1` to `bndA4`, `bndB1` to `bndB4`, `bnd1` and `chrA:16,000`. The other records with a mate window under Task 3 (`del1`, `sdel1`, `dup1`, `inv1`, `ctg1`, `telo1` and the 6 BEDPE rows) are left out on purpose. Task 4 reads `bnd1` and `chrA:16,000`, and Task 1 test 3 checks all 10. Each value applies the answer 5 window rule to the VCF text. Examples: `bndA1` gives `chrB:11,501-12,500`, `bnd1` gives `chrB:2,501-3,500`, and `chrA:16,000` gives `chrB:4,501-5,500`.

- [ ] **Step 0: Pin the base and record the ledger.** `git diff --quiet c94c538 HEAD -- src scripts packages tests package.json package-lock.json` must exit 0. Else stop and tell the controller. Then run SIZE (Global Constraints), `git rev-parse HEAD`, `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test 2>&1 | grep -E "^ +Tests "` and `for t in node samtools bgzip tabix bcftools; do command -v $t; done`. The task report carries 4 ledger lines: base SHA, the 16 SIZE rows, the vitest count at the base (3,293 at `fb91ba6`), the 5 tool paths.

- [ ] **Step 1: Write the failing tests** (7 tests added). Lazy reads, as in the `svs fixtures` block (`:152`):

```ts
describe('split fixtures',()=>{
  const D=join(fx,'split'),P=()=>JSON.parse(readFileSync(join(D,'planted.json'),'utf8')),txt=(f:string)=>readFileSync(join(D,f),'utf8'),sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
  const bam=async(f:string)=>{const b=new BamFile(new Uint8Array(readFileSync(join(D,f))),new Uint8Array(readFileSync(join(D,f+'.bai')))),cs=await b.contigs(),td=new TextDecoder(),rs:{name:string;flag:number;mate:string;pos:number;tags:string[]}[]=[];
    for(const c of cs){const r=await b.read(c.name,0,c.length);for(let i=0;i<r.n;i++)rs.push({name:td.decode(r.names.subarray(r.nameOff[i],r.nameOff[i+1])).replace(/\0$/,''),flag:r.flag[i],mate:r.mateRef[i]<0?'*':cs[r.mateRef[i]].name,pos:r.matePos[i]+1,tags:b.tagsText(r,i)})}
    return {names:cs.map(c=>c.name),rs}};
  it('holds the 17 files with the planted sha256 values',()=>{/* readdirSync(D).sort() equals the 17 names; size sum < 100 KiB. Regenerate with node scripts/browser-fixtures.mjs <tmp> --split: p.sha256 keys sorted are ['bnd.vcf','pairs.bedpe','reads.sam','ref.fa','rev.sam','svs.vcf'], each equals sha(tmp file); ref.fa equals tmp bytes; gunzipSync of bnd.vcf.gz, svs.vcf.gz, pairs.bedpe.gz equals the tmp text */});
  it('ties each planted read to its samtools view line: FLAG, RNEXT, PNEXT and SA:Z',async()=>{/* reads.view.txt has 34 lines; per line [name,flag,_,_,_,_,rnext,pnext] equals bam('reads.bam').rs in order (rnext '=' when mate is the own contig; PNEXT equals pos). p.reads.cross flags: pairs 1-3 [97,145] with MC:Z, then [65,129], [81,161], [113,177]; per pair flag&32 of one line equals (flag&16)*2 of the other. Each p.reads.split name has 2 lines, both flag&2048 or neither, each SA:Z first field names the other line's contig and position. p.reads.far: 4 pairs on one contig, TLEN above 11,000. p.reads.shared names 2 pairs with equal start pairs */});
  it('ties each planted record to its bcftools query line: SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT',()=>{/* for bnd and svs: each data line of the gunzipped VCF has a query line with equal CHROM, POS, ID and equal INFO values parsed from its INFO text, '.' for an absent key. svs query has 9 lines, bnd 8; each bnd pair shares one EVENT; p.mates has 10 keys, each the answer 5 window recomputed from the VCF text; p.bnd forms, mates and imprecise flags equal the ALT, MATEID and IMPRECISE of the VCF; exactly 2 p.bnd entries are imprecise */});
  it('lists in windows.txt the rows tabix returns for each planted window',()=>{/* 13 '## <file> <locus>' headers equal p.windows; the ID column (VCF col 3, BEDPE col 7) of each section equals w.ids */});
  it('orders the @SQ lines of rev.bam chrB then chrA and keeps the read names of reads.bam',async()=>{/* names ['chrB','chrA'] vs ['chrA','chrB']; sorted read names equal */});
  it('puts every record of svs.vcf.gz on chrA',()=>{/* all 9 data lines start with chrA; the tbi lists chrA only (gunzip the tbi, names block is 'chrA\0'); bnd1 ALT names chrB */});
  it('names both sentinels as reads of reads.bam',async()=>{/* ZZ_READ_A in p.reads.cross with 2 lines on 2 contigs; ZZ_READ_B in p.reads.split with 2 lines */});
});
```

- [ ] **Step 2: Run them to fail.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-fixtures.test.ts -t "split fixtures"`. Expected: 7 failures, `ENOENT` on `tests/fixtures/browser/split/planted.json` or the first listed file.

- [ ] **Step 3: Write the `--split` generator block** in `scripts/browser-fixtures.mjs`. It writes `ref.fa`, `reads.sam`, `rev.sam`, `bnd.vcf`, `svs.vcf`, `pairs.bedpe` and `planted.json`. The PRNG (`st=20261226>>>0`) draws only the 2 reference contigs (`ACGT`, 60 columns); every record is fixed text, as the `--svs` block (`:171`). `planted.sha256` holds the 6 text inputs. The layout, reference only:
  - Cross pairs `ZZ_READ_A`, `x2` to `x6`: chrA 4900, 4920, 4940, 5100, 5120, 5140 with chrB 12000, 12030, 12060, 12100, 12130, 12160; 50M, MAPQ 60.
  - Split reads `ZZ_READ_B`, `s2` to `s6`: primary chrA 4951, 4961, 4971, 4981, 5200, 5210, 50M50S; supplementary chrB 12000, 12010, 12020, 12030, 12200, 12210, strands `+ + + + - -`, clips `S H S H S H`; SA on both lines.
  - Far pairs `f1` to `f4`: chrA 2000/14000, 2100/14100; chrB 3000/16000, 3100/16100. Pair `sh1` takes the starts of `f1`, so `shared` is `['f1','sh1']` and the file has 34 lines.
  - `bnd.vcf`: pairs `bndA1`/`bndB1` to `bndA4`/`bndB4` at chrA 5000, 6000, 7000, 8000 and chrB 12000, 13000, 14000, 15000, forms `t[p[`+`]p]t`, `t]p]`+`t]p]`, `[p[t`+`[p[t`, `]p]t`+`t[p[`; CIPOS `-10,10`, `-20,20`, `-30,30`, `-15,15`; CIEND `-5,5`, `-8,8`, `-12,12`, `-6,6`; pair 2 carries IMPRECISE; pair `k` carries `EVENT=ev<k>`.
  - `svs.vcf` (all chrA, header lists both contigs): `del1` 3000 END=3500 SVLEN=-500 CIEND=-40,60; `sdel1` 12000 END=12600; `dup1` 7000 SVLEN=400; `inv1` 8000 END=8400; `bnd1` 15000 `A[chrB:3000[` with no MATEID; ID `.` 16000 `A[chrB:5000[` with `SVTYPE=BND` and no MATEID; `ctg1` 17000 `A[<ctg1>:1[`; `telo1` 18000 `T[chrB:0[`; `sgl1` 19000 `A.`. Sorted by POS.
  - `pairs.bedpe`: `pe1` to `pe4` chrA 4990-5010, 5990-6010, 6990-7010 and 7990-8010 to chrB 11990-12010, 12990-13010, 13990-14010, 14990-15010 with strands `+ -`, `+ +`, `- -`, `- +`; `pe5` chrA 2000-2050 to 14000-14050 `+ -`; `pe6` chrB 3000-3050 to 16000-16050 `. .`.
  - Windows, 13 in all. `bnd.vcf.gz`: chrA:4900-5100 `[bndA1]` and chrB:11900-12100 `[bndB1]`. `svs.vcf.gz`: chrA:2900-3600 `[del1]`, chrA:6900-7100 `[dup1]`, chrA:7900-8500 `[inv1]`, chrA:11900-12700 `[sdel1]`, chrA:14900-15100 `[bnd1]`, chrA:15900-16100 `['.']`, chrA:16900-17100 `[ctg1]`, chrA:17900-18100 `[telo1]` and chrA:18900-19100 `[sgl1]`. `pairs.bedpe.gz`: chrA:4900-5100 `[pe1]` and chrB:2900-3100 `[pe6]`.
  - Both VCF headers declare INFO `SVTYPE`, `END`, `SVLEN`, `CIPOS`, `CIEND`, `MATEID`, `EVENT` and `IMPRECISE`. Both carry `##contig` lines for `chrA` and `chrB` at length 20000. `svs.vcf` sets no EVENT.
  - R1.1: `reads.sam` and `rev.sam` carry `@HD VN:1.6 SO:unsorted` and no `@PG`; `rev.sam` differs only in the `@SQ` order `chrB`, `chrA`. `samtools sort` sets the order (R21).
  - R1.2: the recon's RF flags `81/145` carry no mate-reverse bit on the second line. The generator writes `81/161`, so each pair passes the test's flag check. FF is `65/129` and RR `113/177`.
  - R1.3: `sha256` hashes the 6 text inputs only. The kept BAMs and `.gz` files hold zlib-dependent bytes, so the test ties them to the text by `gunzipSync` and to `reads.view.txt` by decoding.

- [ ] **Step 4: Write the `split` mode** in `scripts/browser-fixtures.sh`. Add `split` to the usage at `:2` and `:6`, and `[ "$mode" = split ] && need="node samtools bgzip tabix bcftools"` at `:7`. The mode runs the generator with `--split`, then `samtools faidx ref.fa`, and for `reads` and `rev`: `samtools view --no-PG -b`, `samtools sort --no-PG`, `samtools index`. Then `bgzip -c` and `tabix -f -p vcf` for `bnd.vcf` and `svs.vcf`, `tabix -f -p bed` for `pairs.bedpe.gz`, then:
  - `samtools view reads.bam > reads.view.txt`
  - `bcftools query -f '%CHROM\t%POS\t%ID\t%REF\t%ALT\t%INFO/SVTYPE\t%INFO/END\t%INFO/SVLEN\t%INFO/MATEID\t%INFO/EVENT\t%INFO/CIPOS\t%INFO/CIEND\n'` of each VCF into `bnd.query.txt` and `svs.query.txt`
  - `windows.txt`: for each `planted.windows` entry, a `## <file> <locus>` line and the `tabix` rows
  - at the end `rm -f *.sam *.vcf *.bedpe`, so the folder holds the 17 files

  Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH bash scripts/browser-fixtures.sh split tests/fixtures/browser/split`. If bcftools rejects a record (the `ctg1` or `telo1` ALT), the generator keeps the record and the script prints the bcftools line to the task report. Do not edit a record to please bcftools without a ruling.

- [ ] **Step 5: Check the bytes.** Run the mode twice into 2 folders; `shasum -a 256` of the 17 files matches in both. `PATH=... npx vitest run tests/browser-fixtures.test.ts` passes, including the 3 MiB test (`:146-149`). Expected: 7 new tests pass; the folder is under 100 KiB.

- [ ] **Step 6: VERIFY** (no import under `src/browser/` changes, so no SIZE run). Expected: PASS, vitest count equals the Step 0 count plus 7.

- [ ] **Step 7: Commit**

```bash
git add scripts/browser-fixtures.sh scripts/browser-fixtures.mjs tests/fixtures/browser/split tests/browser-fixtures.test.ts
git commit -m "Add the split fixtures: cross-contig pairs, split reads, breakend pairs, structural variants and BEDPE rows with their samtools, bcftools and tabix texts"
```

### Task 2: Bench mode `links`, the joins paint row and the base run

**Files:**
- Modify: `scripts/browser-fixtures.sh` (a `links` mode: usage at `:2` and `:6`, the `need` line at `:7`, a block after the `arcs` block at `:37-44`)
- Modify: `scripts/browser-fixtures.mjs` (usage at `:2` and `:8`; a `--links` block after the `--arcs` block, which ends at `:303`)
- Modify: `scripts/genome-browser-benchmark.mjs` (a guard after the arcs guard at `:34`; `GATES` at `:14`; the `joinsPaint` field in the arcs loop at `:309-313`; one ungated row after `:420`)
- Test: no vitest test. Checks are `node --check`, sample counts, VERIFY and the BENCH run.

**Interfaces:**
- Consumes: Task 1's worktree and branch only. The `--split` writers of Task 1 are local to its block, so `--links` carries its own `rec` and `bnd` writers (R2.3).
- Produces in `.bench/browser/`, from the guard:
  - `cross.vcf.gz`, `cross10.vcf.gz`, `split.vcf.gz` (each with `.tbi`), `links.bam`, `sa.bam` (each with `.bai`), `links.chrom.sizes`, `links.json`.
  - `links.json` is `{seed:20261226, crossKeys:5000, cross10Planted:number, crossPairs:number, saReads:number, splitRecords:10000, windows:string[8], windows10:string[8]}`. `windows` holds the 8 `cross.vcf` loci and `windows10` the 8 `cross10.vcf` loci, in column order.
- Produces in the results: `headed.joinsPaint:{n:300, meanMs:number}`, the paint of the `arcs8` view on master. The value goes into `GATES.joinsPaintBaseMs`, rounded to 0.01.
- Produces for the ledger: base figures and loads of `gt1` and `arcs8`, and each base failure (R16).

**Fixture layout** (seed `20261226`, set as `st=20261226>>>0` in the block):
- `links.chrom.sizes` holds `chrA` and `chrB`, 30,000 bp each (R2.1).
- `cross.vcf`: 8 windows of 3,000 bp, window `k` on `chrA` when `k` is even and on `chrB` when odd, starting at `10001 + 3000 * floor(k / 2)`, away from the contig starts (spec:580). Key `i` of 5,000 puts its 2 BND ends in `chrA` window `2 * (i % 4)` and `chrB` window `2 * ((i + (i >> 2)) % 4) + 1`. Each window holds 1,250 ends, so the 500 cap binds.
- `cross10.vcf`: the layout of `arcs.vcf` (`:288-299`) on `chrA` alone, shifted 3,000 bp right. Window `k` is `chrA:${3001 + 3000 k}-${6000 + 3000 k}`, and each holds 400 BND keys, 125 DEL and 125 DUP. BND key `i` of a window with `i % 10 === 0` has its far end in window `(k + 1 + (i / 10 | 0) % 7) % 8`. That moves 40 per window, so `cross10Planted` is 320 (R2.4).
- `split.vcf`: 5,000 BND keys, 10,000 records, one end on `chrA` and one on `chrB`, positions uniform in 1-30,000.
- `links.bam`: 11,200 pairs of 100 bp reads. Pair `i` sits on contig `i & 1` at `p = 10001 + floor((i >> 1) * 9650 / 5600)`. A pair with `i % 9 === 0` crosses: flags 97 and 145, mate on the other contig at `p`, TLEN 0. That makes `crossPairs` 1,245, 11.1 percent. Any other pair is flags 99 and 147 with the mate at `p + 250` and TLEN 350.
- `sa.bam`: the 9,955 same-contig pairs of `links.bam` plus 600 split reads `s0` to `s599` (R2.2). Read `j` has a primary line on `chrA` at `10001 + 16 j`, cigar `50M50S`, and a supplementary line (flag 2048) on `chrB` at the same position, cigar `50S50M`, or `50H50M` when `j` is odd. Both lines carry an SA tag of the other, flag 16 when `j % 3 === 0`.

- [ ] **Step 1: Confirm the base.** Run `git diff --quiet c94c538 HEAD -- src; echo $?`. Expected: `0`. The run of Step 6 is then the master base (R3).
- [ ] **Step 2: Write the generator.** Add the `--links` block in the `.mjs` file and the `links` mode in the `.sh` file. The mode sets `need="node samtools bgzip tabix"` and runs the node call with `--links`. Per BAM it runs `samtools view --no-PG -b`, `samtools sort --no-PG` and `samtools index`. Per VCF it runs `bgzip -c f.vcf > f.vcf.gz && tabix -f -p vcf f.vcf.gz`, as the `arcs` mode does. Delete the `.sam` files after the sort. Write `links.json` last.
  - R2.1: both contigs are 30,000 bp. `cross10` reaches 27,000 on `chrA`, and the `cross8` and `links8` columns start at `10001`.
  - R2.2: `sa.bam` leaves out the cross-contig pairs of `links.bam`. Mate and SA links share rank 2 of the cap (spec:241-243), so 1,245 cross pairs would take part of the 500 and the gate `split === 500` could fail.
  - R2.3: the block carries its own `rec` and `bnd` writers.
  - R2.4: only BND keys move in `cross10`, since a DEL or DUP has one record.
- [ ] **Step 3: Add the guard.** After `:34` add `if (!existsSync(join(data, 'links.json'))) sh('bash', ['scripts/browser-fixtures.sh', 'links', '.bench/browser'], { stdio: 'inherit' });` with a one-line comment. R2.5: the guard keys on `links.json`, the last file written.
- [ ] **Step 4: Build the files and count them.** Run `bash scripts/browser-fixtures.sh links .bench/browser`. Then check each value:
  - `samtools view -c .bench/browser/links.bam` prints 22400, and `sa.bam` prints 21110.
  - `for f in cross cross10 split; do gzip -dc .bench/browser/$f.vcf.gz | grep -vc '^#'; done` prints 10000, 8400, 10000.
  - `node -p "require('./.bench/browser/links.json')"` shows `crossPairs` 1245, `saReads` 600, `cross10Planted` 320, `windows.length` 8 and `windows10.length` 8.
  - `tabix -l .bench/browser/cross.vcf.gz` prints `chrA` and `chrB`.
- [ ] **Step 5: Add the paint field and the row.** In the arcs loop, after the `curves` line, add `if (k === 'arcs8') out.joinsPaint = await page.evaluate(() => window.B.paint(300));`. Add `row('joins paint base, arcs 8 regions view', ...)` after `:420` with `${H.joinsPaint.meanMs.toFixed(3)} ms mean of ${H.joinsPaint.n}`. Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --check scripts/genome-browser-benchmark.mjs`. Expected: no output. The gate count stays 34 (Task 10 adds the gate).
- [ ] **Step 6: Run BENCH once, in the background.** Run `sysctl -n vm.loadavg` first and start only at a 1-minute load of 16 or less. Then run BENCH of Global Constraints with `<task>` set to `2`. Wait for the exit notice. Expected: `.bench/run-2.exit` holds 1, 33 of 34 gates pass, and `genotypes 1 region, 1,600 variants, 2,504 samples at 1 px, pan p95 ms` fails near 16.4 ms. That is a base failure under R16, not a stop. Record any other failed gate the same way. `git diff --quiet -- docs/genome-browser-benchmark-results.json` must exit 0.
- [ ] **Step 7: Write the base value.** Read `.bench/run-2.json` with `node -p`: `headed.joinsPaint.meanMs`, `headed.gt1.pan.p95FrameMs`, `headed.arcs8.pan.p95FrameMs` and `loadAverages`. Add `joinsPaintBaseMs: <meanMs rounded to 0.01>` to `GATES` at `:14`. Put the `gt1` and `arcs8` figures with their loads, and each base failure, in the task report as ledger lines.
- [ ] **Step 8: VERIFY** (`npm test && npm run check && npm run check:quality`, Node prefix). SIZE does not run: no file under `src/` changed. This task adds 0 vitest tests.
- [ ] **Step 9: Commit.**

```bash
git add scripts/browser-fixtures.sh scripts/browser-fixtures.mjs scripts/genome-browser-benchmark.mjs
git commit -m "Add the links bench fixtures and the joins paint row, with its base value from the master run"
```

### Task 3: `mateOf` and `seen`: the far end and its window

**Lane S. Adds 8 vitest tests.** Pure functions, no DOM. Spec: "Opening the mate" (spec:142-154), the mate window limit (spec:352), answer 5 (spec:735-740).

**Files:**
- Modify: `src/browser/data/arcs.ts` (insert after `endsOf`, which ends at `:23`): `MATE_HALF`, `MATE_PAD`, `MateWin`, `seen`, `mateOf`.
- Create: `tests/browser-split.test.ts` (`describe('mateOf')`; Task 4 adds its own describe to this file).
- Test: `tests/browser-split.test.ts`.

**Interfaces:**
- Consumes (Task 1): `tests/fixtures/browser/split/planted.json` (`bnd`), `bnd.vcf.gz`. Existing: `endsOf` (`data/arcs.ts:16`), `End` (`:6`), `normContig` (`src/genome/contigs.ts:2`), `Sv.ci` and `Sv.ce` (`src/formats/vcf.ts:18`), `parseVcfLine` (`:61`), `BedpeReader` (`src/formats/bedpe.ts:15`).
- Produces:
  - `const MATE_HALF=500,MATE_PAD=100;`: module consts, not exported (R3.4).
  - `export interface MateWin{end:End;contig:string;from:number;to:number}`. `end` is the far `End`, `contig` its file contig, `from` and `to` the 1-based inclusive window.
  - `export const seen=(e:End,v:{contig:string;start:number;end:number}):boolean`. True when `normContig` of both match and `v.start<=e.at<=v.end`.
  - `export function mateOf(r:VcfRecord,v:{contig:string;start:number;end:number}):MateWin|undefined`. `v` is the detail region's view. Undefined without a far end.

- [ ] **Step 1: Write the failing tests.** In `tests/browser-split.test.ts` import `mateOf`, `seen` from `../src/browser/data/arcs`, `parseVcfLine` from `../src/formats/vcf`, `BedpeReader` from `../src/formats/bedpe`, `gunzipSync` and `readFileSync`. Helpers: `SPLIT='tests/fixtures/browser/split/'`, `planted=JSON.parse(readFileSync(SPLIT+'planted.json','utf8'))`, `enc=(t:string)=>new TextEncoder().encode(t)` (as `tests/browser-data.test.ts:295`), `L=(alt,info,pos=5000)=>parseVcfLine(\`chrA\t\${pos}\tx1\tA\t\${alt}\t.\t.\t\${info}\`)!`, `V={contig:'chrA',start:0,end:20000}`. Eight `it` blocks:
  - `'opens the mate foot of each of the 4 bracket forms'`: alts `A[chrB:9000[`, `A]chrB:9000]`, `]chrB:9000]A`, `[chrB:9000[A` with `SVTYPE=BND`. Each gives `contig 'chrB'`, `from 8501`, `to 9500`; `end.at` is `8999`, `9000`, `9000`, `8999`. A loop over `planted.bnd` and `gunzipSync(readFileSync(SPLIT+'bnd.vcf.gz'))` lines: `mateOf(r,V).contig===r.mate.contig` and `from<=r.mate.pos<=to`.
  - `'opens anchor 2 of each BEDPE row, centered on its midpoint (R4)'`: row `chrA\t999\t1099\tchrB\t4999\t5199\tp1\t0\t+\t-` through `new BedpeReader(enc('#h\n'+row+'\n')).records('chrA',0,1e6,{all:true})`, the record with `contig 'chrA'`. Expect `contig 'chrB'`, `from 4600`, `to 5599`. A 2,000 bp anchor 2 (`4999\t6999`) gives `from 4900`, `to 7099`.
  - `'opens END of a DEL whose POS is in view, POS when END is in view, and END when both are out'`: `<DEL>` at 1000 with `SVTYPE=DEL;END=6000;CIPOS=-650,50;CIEND=-600,200`. View `chrA:900-1100` gives `end.at 6000`. View `chrA:5900-6100` gives `end.at 1000`. View `chrA:20000-20100` gives `end.at 6000`. View `chrA:0-20000` (both in) gives `end.at 6000`.
  - `'widens by CIPOS for a breakend, by CIEND at END and by CIPOS at POS of a DEL'`: breakend `CIPOS=-700,300` gives `from 8201`, `to 9800`. The DEL of the previous test gives `from 5301`, `to 6700` at END (half 700) and `from 251`, `to 1750` at POS (half 750).
  - `'clamps a mate at position 0 to a window from 1'`: `A[chrB:0[` gives `from 1`, `to 501`.
  - `'gives undefined for a single breakend'`: `A.` with `SVTYPE=BND`, and a `<DEL>` with `END=1001` (no span).
  - `'keeps the angle brackets of a <ctg> mate in contig'`: `A[<ctg1>:5[` gives `contig '<ctg1>'`.
  - `'seen agrees with the in-view test of drawArcs at both edges'`: with `v={contig:'chr1',start:100,end:200}`, `seen({contig:'chr1',at:100},v)` and `at:200` are true, `at:99` and `at:201` false, `contig '1'` true, `contig 'chr2'` false. This is the test of `draw/arcs.ts:23` (`v.start<=e.at&&e.at<=v.end` after `normContig` equality).
- [ ] **Step 2: Run it.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-split.test.ts`. Expected: 8 failures, `mateOf is not a function` and `seen is not a function`.
- [ ] **Step 3: Implement** in `data/arcs.ts` after `endsOf`. Only `MateWin` carries `/** @public */` (R3.4).
  - R3.1: when both ends of a DEL, DUP or INV are in view, `mateOf` still returns END. Task 4 refuses that case through `seen`, so `mateOf` stays total.
  - R3.2: `window.end` is the far `End` of `endsOf` (`.b`, or `.a` for the POS side of a DEL). Its `at` is the 0-based boundary. The center is the 1-based position, so a BND centers on `r.mate.pos`, not on `end.at`.
  - R3.3: a BEDPE row centers on `floor((o.start+o.end)/2)` of the other anchor (R4), with `u=ceil((o.end-o.start)/2)` on both sides. The center is clamped at 1.
  - R3.4: Knip counts test imports (Global Constraints), so `mateOf` and `seen` need no tag. `MATE_HALF` and `MATE_PAD` stay module consts. `MateWin` has no importer and carries `/** @public */`. `drawArcs` keeps its inline test; the last test pins that `seen` agrees with it.
  - Rules of `mateOf`, in order:
    1. `e=endsOf(r)`; without `e.b` the result is undefined.
    2. A BEDPE row (`sv.anchors`) opens the anchor that is not `r`'s own, centered on its midpoint with `u=[h,h]` (R3.3).
    3. A BND with `r.mate` centers on `r.mate.pos` with `u=sv.ci` (R3.2).
    4. A DEL, DUP or INV whose `e.b` is seen and `e.a` is not opens `e.a` with `u=sv.ci`. Else it opens `e.b` with `u=sv.ce` (R3.1).
    5. Clamp the center `at` at 1. `half=max(MATE_HALF,max(|u[0]|,|u[1]|)+MATE_PAD)`, `from=max(1,at-half+1)` and `to=at+half`. It returns `{end,contig:end.contig,from,to}`.
- [ ] **Step 4: Run it.** Same command. Expected: 8 pass.
- [ ] **Step 5: SIZE** (Global Constraints). Report the 5 entries and the worker against 94,208 and 40,960. `data/arcs.ts` is in the entry closure, so expect `element.js` and `index.js` up by about 150 to 250 bytes under full minify (guess; the prototype's Open mate piece cost +598 on `element.js` without minify).
- [ ] **Step 6: VERIFY** (`npm test && npm run check && npm run check:quality`, Node prefix). Expected: no failure, and Knip lists no unused export of `data/arcs.ts`.
- [ ] **Step 7: Commit.** `git add src/browser/data/arcs.ts tests/browser-split.test.ts && git commit -m "Add mateOf: the far end of a breakend, a BEDPE row or a DEL, DUP or INV, and its window"`

### Task 4: `openMate()`: 7 refusals, 7 Msgs and the live text

**Files:**
- Modify: `src/browser/msg.ts` (7 Msgs after `gtCap`, `:36`; one import of `need` from `./pane`)
- Modify: `src/browser/msgs.ts` (import line `:1` and `MSG` at `:3`)
- Modify: `src/browser/browser.ts`: import `mateOf`, `seen` beside `variantRows` (`:40`), the 7 Msgs beside `line` (`:27`) and `import type {VcfRecord} from '../formats/vcf'`; field `mrec` on the line of `dctx` (`:98`); clear it at the first line of `showDetail` (`:919`) and in its `onClose` (`:925`); set it in the reply branch (`:955`); public `openMate()` after `beside()` (`:942-947`)
- Test: `tests/browser-split.test.ts` (Task 3 created it; add `describe('openMate')`), `tests/messages.test.ts` (`BRO`, `:15`)

**Interfaces:**
- Consumes: Task 3 `mateOf(r:VcfRecord,v):MateWin|undefined`, `seen(e:End,v):boolean`. Task 1 `split/svs.vcf.gz` (ids `del1`, `bnd1`, `ctg1`, `telo1`, `sgl1`, `sdel1`), the FASTA with `.fai`, `planted.json` `windows` and `mates`. Existing: `keep` (`browser.ts:401`), `pane()` (`:181`), `fromLocus`, `toLocus`, `need` (`pane.ts:45`), `widest` (`browser.ts:377`), `MAXTEXT` (`locus.ts:39`), `PANES_MAX` (`pane.ts:10`), `asm.canonical` (`assembly.ts:55`), `line` (`msg.ts:4`), `num` (`dom.ts:40`).
- Produces: `GenomeBrowser.openMate():void` (a refusal changes nothing and throws `new Error(line(m))`); `splitFull(max:number):Msg`, `splitSingle(id:string):Msg`, `splitContig(contig:string):Msg`, `splitShown(name:string,i:number,n:number,locus:string):Msg`, `splitNone():Msg`, `splitNarrow(n:number,w:number):Msg`, `splitLong(n:number,len:number):Msg`; `private mrec?:VcfRecord`.

- [ ] **Step 1: Write the failing Msg samples.** Add 7 entries to `BRO` in `tests/messages.test.ts`, each with `what` containing `'Open mate'`: `splitFull:[[8],'Open mate']`, `splitSingle:[['sgl1'],'Open mate']`, `splitContig:[['ctgZ'],'Open mate']`, `splitShown:[['bnd1',2,3,'chrA:1-1,000'],'Open mate']`, `splitNone:[[],'Open mate']`, `splitNarrow:[[3,250],'Open mate']`, `splitLong:[[8,2407],'Open mate']`. Run `npx vitest run tests/messages.test.ts`. Expect `has a sample for every message` to fail on the key lists, and 7 new `browser split*` cases (added by the existing `for` loop at `:29`) to fail with `MSG[k] is not a function`.
- [ ] **Step 2: Write the Msgs.** Each has `what:'Open mate'`, line 1 of `fix` ending in a colon, then a `locus:` or `assembly:` line. Reuse one const `LOC="locus: 'chr1:1,000-2,000 chr5:40,000-41,000'"`. Texts are the spec's (spec:331-341); the first 3 are the prototype's `msg.ts:42-44`. `splitNarrow` cause: `${n} regions need ${need(n)} px and the view is ${w} px wide`. `splitLong` cause: `${n} regions need ${n3(len)} characters of locus text, and a link holds 2,400`. `splitShown` fix: `Press , or . until region ${i} is active, or list the loci by hand:\n${LOC}`. List all 7 in `MSG`. Run the file: all `browser split*` cases and the sample audit pass.
- [ ] **Step 3: Write the failing `openMate` tests** in `tests/browser-split.test.ts`. Write the helpers fresh: `H='https://h.test/'`, the URL prefix under which the fetch stub serves `tests/fixtures/browser/split/`, then the fetch stub, `mk`, `until`, `frame` and `ptr` (model: `tests/browser-regions.test.ts:412-420`, and `H` with its stub at `tests/browser-svs.test.ts:14-24`). Helper `openRec(locus,id)` mounts the file of the `windows` entry that holds `id` at `locus`. It clicks the hit of record `id` in the first cell that holds it, awaits `panelLoaded()` and the `dl` of `.ak-detail`, and returns the mount `m` and track `t`. `win(id)` gives the locus of that `windows` entry, and `mate(name)` reads `planted.json` `mates`. Both come from `planted.json`, so no test calls `mateOf`. 10 tests:
  - `'opens the mate right of the detail region and keeps the active region'`: 2 regions, detail in region 1 on `bnd1`. `formatLocus(getLoci()[1])` equals `mate('bnd1')`, `panes` has 3 entries, and `active` is 0.
  - `'refuses in check order 1 to 7, each with getLoci unchanged'`. The first refusal is `splitNone`, with no detail open. Then:
    - `splitFull(8)` at 8 regions on `sgl1`.
    - `splitSingle('sgl1')`, `splitContig('<ctg1>')` and `splitShown('sdel1',1,1,...)` at `W=200`. `MATE` keeps the angle brackets (`vcf.ts:31`).
    - `splitNarrow(2,200)` on `bnd1` at `W=200`.
    - `splitLong(8,2407)` at `W=870`, with 7 regions open and the mate on `chrB`. 6 contigs of 380 characters give `6*394+2*18+7`, as at `browser-regions.test.ts:466-468`.
  - `'throws an Error whose message is line() of the Msg'`: `toThrow(new Error(line(splitNone())))`, and the same for `splitContig('<ctg1>')`.
  - `'writes the success text in the live region'`: `.ak-sr` reads `Opened region 2 of 2, ${mate('bnd1')}, the mate of bnd1.`. The record with ID `.` reads `Opened region 2 of 2, ${mate('chrA:16,000')}, the mate of chrA:16,000.`.
  - `'keeps the detail open on its record and keeps the selection after a success'`: `.ak-detail` is still in the DOM, `sel` unchanged, `mrec` unchanged.
  - `'after the Mate row jump a BND refuses with splitShown naming the detail region'`: click the link in the `Mate` row of `.ak-detail`, then `openMate()` throws `splitShown('bnd1',1,1,...)`. A second `openMate()` after one success throws `splitShown('bnd1',2,2,mate('bnd1'))`.
  - `'a short DEL whose ends share one view refuses with splitShown'` on `sdel1`.
  - `'throws splitNone when called before the reply of a second detail lands (Review Focus 1)'`: `openRec(win('del1')+' '+win('bnd1'),'bnd1')` mounts `svs.vcf.gz` at 2 regions and opens `bnd1` in region 2. `del1` sits at chrA:3,000-3,500, outside the `bnd1` window, so it needs its own region. Set `(b as any).worker.detail=()=>new Promise(()=>{})`, click the hit of `del1` in region 1, `await panelLoaded()`, and expect `openMate()` to throw `splitNone` and `getLoci()` to keep its 2 regions.
  - `'adds one locus token to getState().locus'`: `split(' ').length` goes from 1 to 2.
  - `'emits no error event on a refusal'`: `b.on('error',spy)`, one refusal, `spy` not called.
- [ ] **Step 4: Run it.** `npx vitest run tests/browser-split.test.ts` fails with `b.openMate is not a function` in 10 of 10.
- [ ] **Step 5: Implement.** Field `private mrec?:VcfRecord`. R4.1: `showDetail` sets `this.mrec=undefined` before `++this.dseq`, so `openDetail`, `coverage` and `junction` all clear it. The `onClose` clears it too. In the reply branch (`:955`) set `this.mrec=r&&o.res.kind==='variant'?o.res.record as VcfRecord:undefined`; the `n!==this.dseq` guard at `:954` already drops a stale reply. The body runs the checks of spec:156-164 in order. Each refusal throws `new Error(line(m))` and changes nothing:
  1. No `this.dctx` or no `this.mrec`: `splitNone()`.
  2. `this.panes.length+1>PANES_MAX`: `splitFull(PANES_MAX)`.
  3. `mateOf(r,c.p.view)` is undefined: `splitSingle(nm)`. `nm` is the R6 name, `${r.contig}:${num(r.pos)}` for ID `.`.
  4. `this.asm.canonical(w.contig)` is undefined: `splitContig(w.contig)`.
  5. A pane `j` passes `seen({...w.end,contig:k},q.view)`: `splitShown(nm,j+1,this.panes.length,formatLocus(toLocus(this.panes[j].view)))`.
  6. `this.ruler.clientWidth<need(n)`: `splitNarrow(n,W)`.
  7. `this.widest` of the shown contigs plus `k` passes `MAXTEXT`: `splitLong(n,x)`.
  - Placement: `this.pane(fromLocus({contig:k,start:w.from,end:w.to}))` goes right after `c.p`, through `this.keep(ps)`.
  - Text: `this.sr` reads `Opened region <i> of <n>, <formatLocus(toLocus(p.view))>, the mate of <nm>.`.
  - `went()` writes no `sr` (`browser.ts:371-375`), so the text survives `keep()`. Add a doc comment of 2 lines.
- [ ] **Step 6: Run to pass.** Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-split.test.ts tests/messages.test.ts`. Expected: all pass.
- [ ] **Step 7: Check `Open beside` and the one-region pins.** Run `npx vitest run tests/browser-regions.test.ts tests/browser-one-region.test.ts`. Both pass unchanged, with the 2 plain strings of `narrowText` and `longText` kept.
- [ ] **Step 8: SIZE** (Global Constraints). `browser-worker.js` must stay within 5 bytes of 37,127, since `msg.ts` imports only `need` and the 7 new Msgs tree-shake out of the worker. `element.js` has 376 bytes of room, so it may pass its row of 86,016; that is expected until Task 20. Apply the stop rules and report each figure.
- [ ] **Step 9: VERIFY** (`npm test && npm run check && npm run check:quality`). Knip lists no unused export: the 7 Msgs are used by `browser.ts` and `msgs.ts`.
- [ ] **Step 10: Commit.** `git add src/browser/msg.ts src/browser/msgs.ts src/browser/browser.ts tests/browser-split.test.ts tests/messages.test.ts` then `git commit -m "Add openMate: open the far end of a structural variant beside its region, with 7 refusals"`.

This task adds 17 vitest tests: 10 in `describe('openMate')` and 7 `browser split*` cases from `BRO`.

### Task 5: The `Open mate` button: hidden, disabled and focus

The detail panel gets an `Open mate` button after `Open beside`. It shows when `endsOf(record)?.b` is set, disables at 8 regions with a title, and calls the hook `split`. This task adds 6 vitest tests.

**Files:**
- Modify: `src/browser/detail.ts`. `endsOf` joins the import at `:9`. `DetailHooks` (`:15-31`) gains `split` and `mateOff` after `off` (`:24`). A `mate` field joins `side` (`:48`). Its listener goes at `:52` and the header row at `:56`. `sync()` (`:59`) sets it. `begin` (`:68-72`) hides it. `variant()` (`:115-136`) shows it.
- Modify: `src/browser/browser.ts`. The hooks object in `panel()` (`:903-915`) gains `split` and `mateOff` beside `beside`/`off` (`:907`).
- Modify: `tests/browser-final-fixes.test.ts:173` and `:181`. The 4-hook stubs gain `split(){}` and `mateOff:()=>undefined`. `loading()` reaches `sync()`, which now reads `mateOff`, so the stub at `:173` throws without it. Assertions stay.
- Test: `tests/browser-split.test.ts`, `describe('Open mate button')`.

**Interfaces:**
- Consumes: Task 4's `GenomeBrowser.openMate(): void`, `splitContig(contig): Msg`, `line(m): string` and `mrec`. Existing: `refuse(t: string)` (`browser.ts:330`), `endsOf` (`data/arcs.ts:16`), `PANES_MAX` (`pane.ts`, imported at `browser.ts:31`).
- Produces: `DetailHooks.split(): void`; `DetailHooks.mateOff(): string | undefined`; the button text `Open mate`; its disabled title `Open mate is off at 8 regions, the most the browser shows.`

- [ ] **Step 1: Write the failing tests.** Add `det(id, col = 0)` to the header of `tests/browser-split.test.ts`.
  - It finds the entry of `planted.windows` whose `ids` hold `id`.
  - It calls `openRec(w.locus,id)` of Task 4, which mounts `H+w.file` as track `SV`, clicks the hit and waits for `.ak-detail dl`.
  - It returns `{...m, t, d, btn: (n:string)=>[...d.querySelectorAll('button')].find(q=>q.textContent===n) as HTMLButtonElement}`.
  - **R5.1:** Task 5 owns `det`. It reuses `mk`, `until`, `frame`, `ptr`, `openRec` and `H` of the Task 4 header. `planted.windows` holds a window for each `svs` id and BEDPE row it takes (Task 1).
  - Test 1, `'shows Open mate after Open beside for a BND with a mate, a DEL, a DUP, an INV and a BEDPE row'`. For `ids = [bnd[0].id, svs.del, svs.dup, svs.inv, bedpe[0]]` (`planted.json`), assert `btn('Open mate').hidden === false` and `btn('Open beside').nextElementSibling === btn('Open mate')`.
  - Test 2, `'hides it for a single breakend, a read, a feature, coverage and a junction'`.
    - `det(svs.single)` asserts `btn('Open mate').hidden === true`.
    - For `what` in `['feature','read','coverage','junction']`, build `new DetailPanel({close(){},zoom(){},beside(){},split(){},off:()=>undefined,mateOff:()=>undefined} as never)` and call `loading({name:'x',what,kind:'k',contig:'c',file:'f',start:0,end:5,canonical:()=>undefined} as never)`. Assert the button is hidden.
  - Test 3, `'disables it at 8 regions with the title, and enables it again at 7'`.
    - Set `W=2000`, call `det(svs.del)`, and click `Open beside` 7 times (`await frame()` after each).
    - After the 6th click, at 7 regions, assert `btn('Open mate').disabled === false`.
    - After the 7th, at 8 regions, assert `disabled === true` and `.title === 'Open mate is off at 8 regions, the most the browser shows.'`.
    - Click the last button of `panes[7].head`. Assert `disabled === false` and `title === ''`.
  - Test 4, `'a click opens the mate and focus stays on the button'`.
    - `det(bnd[0].id)`, `b.focus()`, `b.click()`, `await frame()`.
    - Assert `m.b.getLoci().length === 2`, `document.activeElement === b`, and `m.el.querySelector('.ak-detail')` still present.
  - Test 5, `'a refused click writes the status line and the live region and emits no error event'`.
    - `det(svs.ctg)`, with a spy on `m.b.on('error', spy)`, then click.
    - Assert `.ak-sr` text and the `aria-describedby` note of the locus input both contain `the mate lies on`.
    - Assert `getLoci().length === 1` and `spy` not called.
  - Test 6, `'closing the region it opened lets a second click open the mate again with no splitShown'`.
    - Click `Open mate`, then click the last button of `panes[1].head` and `await frame()`.
    - Click again. Assert `getLoci().length === 2` and the `.ak-sr` text does not contain `lies in region`.

- [ ] **Step 2: Run them and see them fail.** Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-split.test.ts -t "Open mate button"`.
  - **Expected:** 6 failures, tests 1, 3, 4, 5 and 6 with `TypeError` (`btn(...)` is `undefined`).
  - Test 2's stub cases throw on `mateOff` or `.hidden` of `undefined`.

- [ ] **Step 3: Add the button to `detail.ts`.**
  - Change the import to `{endsOf,joinText,strands}`.
  - Add `split():void` and `mateOff():string|undefined` to `DetailHooks` with one-line doc comments.
  - Add `private mate=h('button','ak-btn',{type:'button','data-variant':'outline'},'Open mate') as HTMLButtonElement;` after `side` at `:48`.
  - Add `this.mate.addEventListener('click',()=>hk.split());` at `:52`, and put `this.mate` after `this.side` in the row at `:56`.
  - `sync()` also runs `const m=this.hk.mateOff();this.mate.disabled=!!m;this.mate.title=m??'';`.
  - `begin` sets `this.mate.hidden=true` before `this.sync()`.
  - `variant()` sets `this.mate.hidden=!endsOf(r)?.b;` as its first statement.
  - **R5.2:** `variant()` tests `!endsOf(r)?.b`, with no `c!=='bnd'` clause as in the prototype (`0e72410`). A single breakend returns `b` undefined (`data/arcs.ts:20`), so one test covers it. Hidden is the default in `begin`, so a `loading()` state shows no button.
  - **Check:** `grep -n "mate" src/browser/detail.ts` shows the field, the listener, the row, `sync`, `begin` and `variant`.

- [ ] **Step 4: Add the hooks to `browser.ts:907`.**
  - After `off:` add `split:()=>{try{this.openMate();}catch(e){this.refuse((e as Error).message);}},mateOff:()=>this.panes.length>=PANES_MAX?\`Open mate is off at ${PANES_MAX} regions, the most the browser shows.\`:undefined,`.
  - **R5.3:** `mateOff` is a plain string like `off` (`:907`), not a Msg. It is a title, not a refusal, and `Open beside` keeps its string.
  - **R5.4:** `openMate()` throws the Msg line (Task 4). The hook passes `e.message` to `refuse`, which writes `this.sr` and `tb.status` (`:330`). No `emit('error')` runs, so test 5 holds.
  - **Check:** `sync()` already runs from `setPanes` (`browser.ts:394`), so the disabled state follows every region change.

- [ ] **Step 5: Fix the 2 stubs in `tests/browser-final-fixes.test.ts`.** At `:173` and `:181` change `{close(){},zoom(){},beside(){},off:()=>undefined}` to `{close(){},zoom(){},beside(){},split(){},off:()=>undefined,mateOff:()=>undefined}`.
  - **R5.5:** `:181` never reaches `sync()`. It gets the same stub so both match `DetailHooks`.

- [ ] **Step 6: Run to pass.** Run the Step 2 command, then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-final-fixes.test.ts tests/browser-regions.test.ts`.
  - **Expected:** 6 of 6 pass, and the Open beside tests are unchanged.
  - **R5.6:** Test 4 starts at 1 region. A click at 7 regions disables the button while it holds focus. The spec pins no focus rule for that case (spec:170), so no test asserts it.

- [ ] **Step 7: SIZE.** Run the SIZE command of Global Constraints. Report the `detail-*.js` row (base 3,738, row 4,096, prototype +64) and every entry against the stop rules.

- [ ] **Step 8: VERIFY.** Run `npm test && npm run check && npm run check:quality`, each with the Node prefix.
  - **Expected:** all pass.
  - `tests/browser-regions.test.ts:457-462` and the pins at `tests/browser-junctions.test.ts:345` and `tests/browser-ui.test.ts:105` stay unchanged.

- [ ] **Step 9: Commit.** Run `git add src/browser/detail.ts src/browser/browser.ts tests/browser-split.test.ts tests/browser-final-fixes.test.ts`. Run `git commit -m "Add the Open mate button to the variant detail, disabled at 8 regions and hidden without a far end"`.

### Task 6: The joins index and `joins()`

**Files:**
- Modify: `src/browser/draw/arcs.ts`. The `JX` WeakMap and its builder go after `pre()` (`:13-17`, `PRE` at `:12`). `JoinCol`, `Join` and `joins()` go after `drawArcs` (`:20-65`), before the `readArc` doc line at `:66`. Line 3 gains `seen` (Task 3) in its `../data/arcs` import. `ViewWindow` (`:6`) and `variantKey` (`:7`) are already imported.
- Create: `tests/browser-joins.test.ts` (`describe('joins')`).
- Test: `tests/browser-data.test.ts:295-298` holds the helpers to copy: `enc`, `brow` over `BedpeReader`, and `vrec`.

**Interfaces:**
- Consumes: `pre()` (`draw/arcs.ts:13-17`), `Pre{e,i,k,na,nb}` (`:11`), `ARC_MAX` 500 (`data/arcs.ts:11`), `endsOf` (`data/arcs.ts:16`), `seen` (Task 3), `variantKey` (`draw/variant.ts:11`), `VariantData` (`data/types.ts:44`), `ViewWindow{contig,start,end,width,len?}` (`painter.ts:44`), `parseVcfLine` (`src/formats/vcf.ts:61`), `BedpeReader` (`src/formats/bedpe.ts:15`).
- Produces: `export interface JoinCol{d?:VariantData;v:ViewWindow;left:number}`.
- Produces: `export interface Join{key:string;cls:ArcClass;dash:boolean;c:[number,number];i:[number,number];k:[string,string];x:[number,number]}`. `c` holds ascending column indexes. `i` is the record index per end, -1 for a source b far end. `k` is `variantKey` per end, '' there. `x` is the end x in track px with the column `left` added.
- Produces: `export function joins(cs:JoinCol[],on:boolean,active:number):{js:Join[];cut:number}`. `on` true means all classes; false means BND and BEDPE only. `cut` counts keys left out by `ARC_MAX`, once per key.

- [ ] **Step 1: Write the failing tests.** Helpers: `rec(line)` is `parseVcfLine`, `vd(rs)` is `{records:rs} as unknown as VariantData`, `col(contig,start,end,left,rs?)` gives a `JoinCol` of width `end-start`. Fixed columns: c0 `chr1` 800 to 1300 left 0, c1 `chr2` 4800 to 5300 left 508. The BND pair is `chr1 1000 b1 A A]chr2:5000]` and `chr2 5000 b2 G G]chr1:1000]`, both with `SVTYPE=BND;MATEID=` set. Nine tests, each with these assertions:
  - 'source a: halves of one key in 2 columns give one join with a record index at each end': c0 holds `[b1]`, c1 holds `[b2]`. `joins(cs,false,0)` gives `js.length` 1, `c` `[0,1]`, `i` `[0,0]`, `k` equal to `variantKey(b1)` and `variantKey(b2)`, `x` `[200,708]`, `key` equal to `endsOf(b1)!.key`, `cut` 0.
  - 'source b: an indexed BEDPE row, a one-line BND and a dense far column join from the near end': c0 holds the 10-column BEDPE row `chr1 999 1000 chr2 4999 5000 e1 0 + -` (from `brow`) and the one-line BND `chr1 1100 one1 A A]chr2:5100]`. c1 has `d` `vd([])`. `js.length` is 2, each `i` is `[idx,-1]`, each `k[1]` is '', `x[1]` is `707` for the BEDPE row, whose strand `-` puts the foot at 4999, and `808` for the BND.
  - 'source b joins toward a far column with no data in hand (R11)': c1 has `d` undefined, c0 holds `[one1]`. One join, `i` `[0,-1]`. A c1 view on `chr3` gives `js` `[]`.
  - 'a key with both ends in the view of one column gives no join': a same-contig BEDPE row `chr1 999 1000 chr1 1049 1050 + -` in c0, c1 holds nothing. `js` is `[]`, `cut` is 0.
  - 'the cap takes the active column first, then columns left to right, then record order': 3 columns `chr1`, `chr2` and `chr3` each hold 200 one-line BNDs. Their mates lie in the next column's view, and c2 wraps to c0. `joins(cs,false,1)` gives `js.length` `ARC_MAX` and `cut` 100. The origin column is the end with `i>=0`. Origins run 200 times 1, 200 times 0, then 100 times 2, with `i` ascending in each run.
  - 'cut counts each key left out once': 520 BND pairs, lines in c0 and c1. `js.length` is 500 and `cut` is 20.
  - 'under on, a DEL with END, a DUP with SVLEN only and an INV join; otherwise only BND and BEDPE': columns c0 `chr1` 800 to 1300 and c1 `chr1` 4800 to 5300. c0 holds `<DEL>` (END=5000), `<DUP>` (SVLEN=4000, no END) and `<INV>` (END=5100) at 1000, 1010 and 1020. It also holds the one-line BND `chr1 1100 one2 A A]chr1:5100]` with `SVTYPE=BND`, whose mate lies in c1. `one1` of test 2 points at `chr2`, which no column of this test shows. `on` true gives `cls` `['del','dup','inv','bnd']`, and `on` false gives `['bnd']`.
  - 'a key joins once per track; a third column with the key gets none (R12)': `b1` in c0, `b2` in c1 and in c2 (both `chr2`). One join, `c` `[0,1]`. The same with c1 and c2 swapped gives `c` `[0,1]` again.
  - 'builds the index once per records array': call `joins` on a pair, set `rs.length=0` on both arrays, call it again. The second result `toEqual` the first.
- [ ] **Step 2: Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-joins.test.ts`.** Expected: 9 failures, `joins is not a function`.
  - If the DUP or DEL test fails for a missing end after Step 3, read `vcfSpan` (`src/genome/tabix.ts:71-75`) and fix the fixture line, not `joins`.
- [ ] **Step 3: Implement the index.** R6.1: `JX` is `WeakMap<VcfRecord[],Jx>` with `Jx{p:Pre[];a:Float64Array;b:Float64Array;f:Uint8Array;m:number}`. One slot per `pre()` entry with `e.b`. `f` bit 0 is `na===cn`, bit 1 is `nb===cn`, bit 2 is `e.c==='bnd'`, bit 3 is `r.sv?.imprecise`. With bit 3 a join reads no record after the build, so test 9 holds after `rs.length=0`. `cn` is the normalized contig of the first column that draws the array. A records array is one fetch of one contig (spec:191), so the bits stay.
- [ ] **Step 4: Implement `joins()`.** The rules are the spec's steps 1 to 7 (spec:200-210). Choices the spec leaves:
  - R6.2: the entry loop allocates nothing. It reads `a`, `b` and `f`, skips a class the setting excludes, and tests `v.start<=at&&at<=v.end` with the bit. It is the test of `seen` (R5), written on numbers. Only a half (exactly one end in view) pushes `col`, `slot` and `side` onto 3 number arrays.
  - R6.3: the priority order is `[active, ...other columns left to right]`, halves in record order. A `Map<string,number[]>` from `Ends.key` to half ids holds halves only. A `done` set holds keys already joined or cut.
  - R6.4: per half in priority order, skip a key in `done`. Else take the first half of the key in another column (source a). Else take the first other column whose view passes `seen(far,v)` (source b). The join is built once. A join past `ARC_MAX` adds 1 to `cut` and is not stored. `c` is sorted ascending, and `i`, `k`, `x` follow it.
  - R6.5: `x` uses the clamp of `drawArcs` (`:23`): `(max(0,len===undefined?at:min(at,len))-start)*width/(end-start)+left`. `dash` is `f` bit 3 of the first half's slot (R6.1).
  - R6.6: a column with no `d`, or whose `JX` index holds no slot, adds no half and still serves as a source b target. The test reads the cached index, never `records.length`, so test 9 holds. The Off and 34 px rules stay in the caller (Task 8).
- [ ] **Step 5: Run the test file.** Expected: 9 passed.
- [ ] **Step 6: SIZE and CLOSURE.** Report the 16 rows. Stop rules apply. `grep -rlE "^import [^;]*\b(joins|drawJoins|mateLinks)\b" src` prints nothing yet (the test is outside `src`).
- [ ] **Step 7: VERIFY.** Fix any Knip report on `Join` or `JoinCol` by importing them in the test.
- [ ] **Step 8: Commit.**

```sh
git add src/browser/draw/arcs.ts tests/browser-joins.test.ts
git commit -m "Add the joins index and the join pairing of breakend keys across region columns"
```

This task adds 9 vitest tests.

### Task 7: `drawJoins`, join hits and the `drawArcs` skip

**Files:**
- Modify: `src/browser/painter.ts:53` (`DrawOpts` gains `links?:Set<string>`)
- Modify: `src/browser/draw/arcs.ts` (`drawArcs`, `:20`, skips a key of `o.links` right after the `!on` test at `:25`; new `drawJoins()` after `joins()` from Task 6)
- Test: `tests/browser-joins.test.ts` (`describe('drawJoins')`, 8 tests; the file exists from Task 6)

**Interfaces:**
- Consumes `Join`, `joins()` (Task 6), `variantRows` (`data/arcs.ts:34-38`), `readArc` (`draw/arcs.ts:67`), `Painter.curves` (`painter.ts:25`), `Hit` (`painter.ts:46`), `lastHit` (`painter.ts:49`).
- Produces `DrawOpts.links?: Set<string>`: the `Ends.key` values that join in this frame, one set per column.
- Produces `export function drawJoins(p: Painter, js: Join[], h: number, sel: string | undefined, c: Colors, hits: (Hit[] | undefined)[], lefts: number[]): void`. `sel` is the `Ends.key` of the selected record. `hits[col]` is that column's `Drawn.hits`, in column px. `lefts[col]` is the column's left edge in track px.

- [ ] **Step 1: Write the failing tests.** Add to `tests/browser-joins.test.ts`. Imports: `drawArcs`, `drawJoins`, `readArc`, `type Join` from `../src/browser/draw/arcs`; `endsOf`, `variantRows` from `../src/browser/data/arcs`; `LIGHT as c` from `../src/browser/colors`; the `VcfRecord` and `VariantData` types. Helpers: `jn(x,o)` returns a `Join` with `key:'k',cls:'bnd',dash:false,c:[0,1],i:[3,-1],k:['a','']`, `x` as given and overrides `o`. `rp()` returns a painter with `curves(q,stroke,w,dash)` and `clip(x,y,w,h,fn)` that record into arrays, plus those arrays. `band` is `variantRows(70,true).band` (40).

```ts
describe('drawJoins',()=>{
  it('draws one quadratic per join on the band floor, apex min(band - 6, 6 + 0.35 dx)',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,140]),jn([400,100],{key:'k2'})],70,undefined,c,[[],[]],[0,300]);
    const q=o.curves.flatMap(z=>z.q);
    expect(q).toEqual([100,40,120,0,140,40,100,40,250,-28,400,40]); // dx 40: apex 20; dx 300: apex 34, ends sorted
  });
  it('colors by class with --ak-var-bnd, -del, -ins for DUP and -sv for INV; 1.5 px, 3 px selected, dash [4, 3] IMPRECISE',()=>{
    const js=[jn([10,60],{key:'b'}),jn([10,60],{key:'d',cls:'del'}),jn([10,60],{key:'u',cls:'dup'}),jn([10,60],{key:'v',cls:'inv'}),jn([10,60],{key:'i',dash:true}),jn([10,60],{key:'s'})];
    const {p,o}=rp();drawJoins(p,js,70,'s',c,[[],[]],[0,0]);
    const g=(s:string,w:number,d?:number[])=>o.curves.some(z=>z.stroke===s&&z.w===w&&String(z.dash)===String(d));
    expect([g(c.variant.bnd,1.5),g(c.variant.del,1.5),g(c.variant.ins,1.5),g(c.variant.sv,1.5),g(c.variant.bnd,1.5,[4,3]),g(c.variant.bnd,3)]).toEqual(Array(6).fill(true));
    expect(o.curves.at(-1)!.w).toBe(3); // the selected join draws last
  });
  it('clips to the band, y 0 to the band floor',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,400])],70,undefined,c,[[],[]],[0,300]);
    expect(o.clips).toEqual([[0,0,402,40]]);
  });
  it('pushes a 12 px box from y 2 to the band floor at each end into that column hits, with key and i',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420],{i:[3,5],k:['a','b']})],70,undefined,c,h,[0,300]);
    expect(h).toEqual([[{x:94,y:2,w:12,h:38,key:'a',i:3}],[{x:114,y:2,w:12,h:38,key:'b',i:5}]]);
  });
  it('pushes the near end box only under source b',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420])],70,undefined,c,h,[0,300]); // i [3,-1], k ['a','']
    expect(h[0]).toHaveLength(1);expect(h[1]).toEqual([]);
    expect(()=>drawJoins(rp().p,[jn([100,420],{i:[3,5]})],70,undefined,c,[[],undefined],[0,300])).not.toThrow();
  });
  it('readArc reads a source a join from either end',()=>{
    const r0=bndRec('n1',1000,'chr1',2000),r1=bndRec('n2',2000,'chr2',1000),ds=[vdata([r0]),vdata([r1])],h:Hit[][]=[[],[]];
    drawJoins(rp().p,[jn([100,420],{i:[0,0],k:['k0','k1']})],70,undefined,c,h,[0,300]);
    const t=(col:number)=>readArc(ds[col],{},c,lastHit(h[col],h[col][0].x+6,10)).map(z=>z.text)[0];
    expect([t(0).startsWith('n1:'),t(1).startsWith('n2:')]).toEqual([true,true]);
  });
  it('drawArcs skips a key in o.links and keeps its class in r.arcs.cls',()=>{
    const a=bndRec('n1',1000,'chr1',2000),b=bndRec('n2',3000,'chr1',4000),k=endsOf(a)!.key,r={hidden:0,hits:[],legend:[]} as Drawn;
    const {p,o}=rp();drawArcs(p,vdata([a,b]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([k])},c,r);
    expect(o.curves.flatMap(z=>z.q)).toHaveLength(6); // only the second key draws
    expect(r.hits.every(z=>z.key===variantKey(b))).toBe(true);
    const only=bndRec('d1',1000,'chr1',2000),r2={hidden:0,hits:[],legend:[]} as Drawn;
    drawArcs(rp().p,vdata([only]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([endsOf(only)!.key])},c,r2);
    expect(r2.arcs).toEqual({cls:['bnd'],drawn:0,omitted:0});
  });
  it('the arc note count leaves joined keys out',()=>{
    const rs=Array.from({length:501},(_,i)=>bndRec(`s${i}`,100+i,'chr1',3000+3*i)),w={contig:'chr1',start:0,end:6000,width:600};
    const run=(l?:Set<string>)=>{const r={hidden:0,hits:[],legend:[]} as Drawn;drawArcs(rp().p,vdata(rs),w,70,{band:true,arcs:'on',links:l},c,r);return r.arcs!;};
    expect(run()).toMatchObject({drawn:500,omitted:1});
    expect(run(new Set([endsOf(rs[0])!.key]))).toMatchObject({drawn:500,omitted:0});
  });
});
```

`bndRec(id,pos,mateContig,matePos)` builds a `VcfRecord` with `mate:{contig:mateContig,pos:matePos,lead:true,right:true}`, as `mt` at `tests/browser-draw.test.ts:556`. `vdata(rs)` builds a `VariantData` as `vd` at `:562`.

- [ ] **Step 2: Run the tests and name the failure.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-joins.test.ts -t drawJoins`. Expected: tests 1 to 6 fail with `drawJoins is not a function`; tests 7 and 8 fail on `links` having no effect (the `toHaveLength(6)` and `omitted:0` assertions).

- [ ] **Step 3: Add the option.** In `DrawOpts` (`painter.ts:53`) add `links?:Set<string>` to the intersection. Its doc line names the `Ends.key` values that join in this frame.

- [ ] **Step 4: Skip joined keys in `drawArcs`.** After `if(!on&&e.c!=='bnd')continue;` (`draw/arcs.ts:25`), add `if(o.links?.has(e.key)){lc.add(e.c);continue;}`. Declare `lc=new Set<ArcClass>()` with the other locals and seed `got` from it (`got=new Set<ArcClass>(lc)`, `:37`). The skip runs before the view test, so a joined class stays in `r.arcs.cls` for the legend (spec:280). A skipped key never enters `cs`, so `omitted=cs.length-use.length` (`:64`) and the arc note at `browser.ts:849` leave it out.

- [ ] **Step 5: Write `drawJoins`.** Place it after `joins()` in `draw/arcs.ts`. Algorithm:
  - `band=variantRows(h,true).band`; return when 0. Same call as `drawArcs`, so arcs and joins share one band (spec:265).
  - Per join, sort the 2 x values to `a<b`; `ah=Math.min(band-6,6+0.35*(b-a))`; the quadratic is `a,band,(a+b)/2,band-2*ah,b,band`.
  - Color `c.variant[cls==='dup'?'ins':cls==='inv'?'sv':cls]`; width 3 when `sel===j.key`, else 1.5; dash `[4,3]` when `j.dash`.
  - Hits per end `t` in 0..1: skip when `j.i[t]<0` or `hits[j.c[t]]` is undefined; else push `{x:j.x[t]-lefts[j.c[t]]-6,y:2,w:12,h:band-2,key:j.k[t],i:j.i[t]}`.
  - Run all strokes inside `p.clip(0,0,xmax+2,band,...)`.
  - R7.1: strokes batch through `p.curves` per class, width and dash, as `drawArcs` does (`:62`). The selected group comes last. 500 `p.curve` calls would cost 500 canvas strokes against the Task 10 paint gate. Cost: none.
  - R7.2: the clip width is the largest end x plus 2 (half the 3 px selected width, rounded up), since the signature carries no track width. The y range is the spec's 0 to the band floor. Cost: none.
  - R7.3: a join whose key is `sel` compares `Join.key` with `sel`. Both are `Ends.key`, as `sk` is in `drawArcs` (`:37`). Cost: none.

- [ ] **Step 6: Run to pass.** The command of Step 2 prints 8 passed. Then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-svs.test.ts tests/browser-draw.test.ts tests/browser-one-region.test.ts` passes unchanged (no `links` set at 1 region).

- [ ] **Step 7: SIZE and CLOSURE.** Run SIZE (Global Constraints). `drawJoins` has no importer in `src` until Task 8, so esbuild drops it. Expect `element.js` to grow by under 100 bytes (the skip line). Report every entry above 94,208. CLOSURE: `grep -rlE "^import [^;]*\b(joins|drawJoins|mateLinks)\b" src` prints nothing yet. Knip counts the test import of `drawJoins`, so `check:quality` stays clean.

- [ ] **Step 8: VERIFY.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`. This task adds 8 vitest tests.

- [ ] **Step 9: Commit.** `git add src/browser/painter.ts src/browser/draw/arcs.ts tests/browser-joins.test.ts && git commit -m "Draw joins between region columns with hit boxes at each end, and skip joined keys in the arc pass"`

### Task 8: `crossPlan` and `crossPass` on screen, the joins note and the `say` tail

**Files:**
- Create: `src/browser/draw/links.ts` (`Col`, `Plan`, `Cross`, `crossPlan`, `crossPass`).
- Modify: `src/browser/track-view.ts`. `draw` (`:271`) gains `active`. `crossPlan` runs before `cs.forEach` (`:273`). Each column's `DrawOpts` gets `links`. `crossPass` runs after the loop, before `setHidden` (`:278`). New field `cross`. New import after `:15`: `import {crossPass,crossPlan,type Col,type Cross} from './draw/links'`.
- Modify: `src/browser/browser.ts`. `update` passes `this.active` (`:463`). `arcNotes` (`:847-851`) adds the joins note after the arc note. `say` (`:698`) gains `tv` and the tail. `pick` (`:700`) and `step` (`:704`) pass `tv`.
- Test: `tests/browser-joins.test.ts`, `describe('joins in the view')`. It copies `mk`, `until`, `frame` and the `files` map of `tests/browser-svs.test.ts:16-38`, and `notes` of `:186`. Its assembly is `split/ref.fa`, since `SEQ` there names a `chr1` 2bit.

**Interfaces:**
- Consumes (Task 6): `joins(cs:JoinCol[],on:boolean,active:number):{js:Join[];cut:number}`, `JoinCol`, `Join`. Task 7: `drawJoins(p,js,h,sel,c,hits,lefts)` and `DrawOpts.links`. Existing: `drawTrack` (`painter.ts:151`), `endsOf`, `variantKey` (`draw/variant.ts:11`), `TrackView.info` (`track-view.ts:72`).
- Produces: the exports and signatures of the task entry, unchanged: `Col`, `Plan`, `Cross`, `crossPlan(cs:Col[],o:DrawOpts,active:number):Plan|undefined`, `crossPass(p,cs,h,plan,c,active,names?):Cross`, `TrackView.draw(cs,c,active=0)`, `TrackView.cross?:Cross`.
- Why 2 calls (R8): `drawArcs` must skip joined keys through `DrawOpts.links`, so the plan exists before the column loop.

- [ ] **Step 1: Write the 9 failing tests.** This task adds 9 vitest tests in `describe('joins in the view')`. `update` draws while the track opens with `d` undefined, and a 2-column `crossPass` then returns `{joins:0,...}`, which is truthy, so no test waits on `t.cross` alone. Tests on `bnd.vcf.gz` and on the generated VCF of the Review Focus 5 test, whose records fill both columns, wait for `t.cells.every(k=>k.last)` and then read `t.cross`. The Arcs off and 30 px test uses `bnd.vcf.gz`. The `svs.vcf.gz` test and the BEDPE cap tests wait with `until(()=>t.cross?.joins)`, since the chrB column of `svs.vcf.gz` never fetches (`browser.ts:483`). The held-fetch test keeps its own waits. Fixtures come from `tests/fixtures/browser/split/` (Task 1). Window loci come from `planted.json` `windows`. The cap tests use a generated BEDPE of 600 rows, `chrA:i*10` to `chrB:i*10`, as `p600.bedpe` does (`browser-svs.test.ts:216`). Two columns are `chrA` and `chrB`.
  - `'a BND pair across chrA and chrB in 2 regions draws one join and no stub or mate label'`: after `until(()=>t.cells.every(k=>k.last))`, `expect(t.cross!.joins).toBe(1)`; the recording painter holds 0 `text` calls with a mate label; `t.cells[0].arcs!.drawn` is 0 (the stub is skipped).
  - `'the one-line BND of svs.vcf.gz joins toward chrB, whose column holds no record and keeps its message'`: `expect(t.cross!.joins).toBe(1)`; `t.cross!.joined.get('0:'+key)` is `1`; column 1 keeps its no-record message.
  - `'Arcs off draws no join, and a track under 34 px draws none'`: `arcs:'off'` gives `t.cross!.joins===0`; `height:30` gives 0.
  - `'the joins note counts each key past 500 once'`: 600 keys give `t.cross!.joinsCut===100` and `notes(m.el)` contains `'100 joins not drawn: 500 draw per track'`. 501 keys give `'1 join not drawn: 500 draw per track'`.
  - `'say adds the tail for a joined variant and none for a key past the cap'`: `]` on the joined variant sets the live text to end `, linked to region 2, item 1 of 1`. A variant of a cut key adds no tail.
  - `'far data that arrives after a source b join keeps one curve and adds the far box (Review Focus 2)'`: hold the column-1 fetch, assert `joins===1`, release it, assert `joins===1` (not 2) and `t.cells[1].hits.length>0`.
  - `'closing the far region turns the join back into a stub, and the say tail names no closed region (Review Focus 2)'`: close region 2, `await frame()`. Then `t.cross` is `undefined`, `t.cells[0].arcs!.drawn` is 1, and `say` ends with no `linked to`. A stale `joined` entry `0:<key>`→1 gives no tail while `panes.length` is 1.
  - `', and . at the cap refill the joins from the new active column, recount the note and start no fetch (Review Focus 5)'`: a generated VCF holds 600 BND pairs, key `i` at `chrA:10i+10` and `chrB:6000-10i`. Open 2 regions, `chrA:1-6,100 chrB:1-6,100`.
    - Before `.`, `t.cross!.joined` holds `0:<variantKey of key 0 on chrA>` and no entry of key 599.
    - Count `fetch` calls, press `.` and `await frame()`. The count is unchanged, and `joinsCut` stays 100.
    - After `.`, `joined` holds `1:<variantKey of key 599 on chrB>` and no entry of key 0.
  - `'at 1 region tv.cross is undefined and one-region.json stays byte for byte'`: `t.cross` is `undefined` and the `one-region.json` comparison of `tests/browser-one-region.test.ts:8` passes.
- [ ] **Step 2: Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-joins.test.ts -t "joins in the view"`.** Expected: 9 fail. `t.cross` is `undefined`, and `notes` lack the joins line.
- [ ] **Step 3: Create `src/browser/draw/links.ts`.**
  - `crossPlan` returns `undefined` for `cs.length<2||!o.band`. Else it maps each column to `{d:x.d?.type==='variant'?x.d:undefined,v:x.v,left:x.left}` and calls `joins` with `o.arcs==='on'` and `active`. An alignment track then plans no join, and `tsc` accepts the `VariantData` field. `links[c]` is a `Set` of `Join.key` for each column `c` in `Join.c`.
  - **R8.1:** `links` holds one set per column for both ends of a join, including a source b far column. The far column then skips the key if its data arrives, and the join stays one curve.
  - `crossPass` finds the selected `Ends.key`: the column whose `q.selected` is set, its record with `variantKey(r)===q.selected`, then `endsOf(r)?.key`.
  - It calls `drawJoins(p,plan.js,h,sel,c,cs.map(x=>x.r?.hits),cs.map(x=>x.left))` with the painter unshifted.
  - It fills `joined` with `${c[0]}:${k[0]}`→`c[1]` and, when `k[1]` is not `''`, `${c[1]}:${k[1]}`→`c[0]`.
  - It returns `{joins:js.length,joinsCut:cut,joined,links:0,linksCut:0,mate:0,split:0}`. Task 14 fills the read-link fields.
  - **R8.2:** `active` and `names` stay unused until Task 14. `tsconfig.json` sets no `noUnusedParameters`, so they stay in the signature.
  - This file holds the only import of `joins` and `drawJoins`.
  - **R8.5:** Knip lists an export that nothing imports (Global Constraints). `Plan` has no importer, so it carries `/** @public */`, as `VariantRows` does (`data/arcs.ts:9`). `track-view.ts` imports `type Col` and `type Cross` (Step 4), so both have an importer from Task 8 on. Cost: none.
- [ ] **Step 4: Edit `track-view.ts`.**
  - `draw(cs,c,active=0)`. Before the loop: `const o=cs[0].o,plan=crossPlan(cs.map((x):Col=>({d:x.d,v:x.v,left:x.left})),{...this.options,...o} as DrawOpts,active)`.
  - In the loop add `links:plan?.links[i]` after `...x.o` (`:276`) and keep each `q` and `r` in arrays `qs` and `rs`.
  - After the loop: `this.cross=cs.length>1?crossPass(p,cs.map((x,i)=>({...x,q:qs[i],r:rs[i]})),H,plan,c,active,this.info?.contigs):undefined`.
  - `cross?:Cross` sits beside `info` (`:72`).
- [ ] **Step 5: Edit `browser.ts`.**
  - `:463` becomes `tv.draw(cs.map(x=>({...x,o})),this.colors,this.active)`.
  - **R8.3:** `arcNotes` adds `` `${num(n)} ${n===1?'join':'joins'} not drawn: 500 draw per track` `` for `n=t.cross?.joinsCut` when `n>0`, after the arc note.
  - **R8.4:** `say(it,i,n,p,tv)` appends `` `, linked to region ${k+1}` `` after the mate or single part, when `k=tv.cross?.joined.get(`${this.panes.indexOf(p)}:${it.key}`)` is defined and `k<this.panes.length`. The guard drops a stale entry between a close and the next frame.
  - `pick` and `step` pass `tv`.
- [ ] **Step 6: Run the Step 2 command.** Expected: 9 pass.
- [ ] **Step 7: SIZE and CLOSURE** (Global Constraints). `grep -rlE "^import [^;]*\b(joins|drawJoins|mateLinks)\b" src` prints `src/browser/draw/links.ts` alone. Report any entry above 94,208. Stop at 95,232 for an entry or 41,984 for the worker.
- [ ] **Step 8: VERIFY** (`npm test && npm run check && npm run check:quality`, Node prefix). Fix any break in `tests/browser-one-region.test.ts`, `tests/browser-svs.test.ts` and the 3d draw tests here.
- [ ] **Step 9: Commit.**
```sh
git add src/browser/draw/links.ts src/browser/track-view.ts src/browser/browser.ts tests/browser-joins.test.ts
git commit -m "Add the cross-column pass: joins in place of stubs, the joins note and the linked region in the live text"
```

### Task 9: Joins in the figure export and `Figure.active`

**Files:**
- Modify: `src/browser/export.ts` (`Figure` at `:15` gains `active?:number` and, in `tracks[]`, `names?:string[]`; its doc comment at `:14` names both; import `crossPlan`, `crossPass` and `type Col` from `./draw/links`; `paintFigure` at `:30`: the plan before the column loop at `:59-67`, the pass after it)
- Modify: `src/browser/browser.ts` (`figure()` at `:1124-1129`)
- Test: `tests/figure-export.test.ts` (new `describe('joins in a figure')` after the genotype block that ends at `:130`; it reuses that block's `getContext` mock at `:110`)

**Interfaces:**
- Consumes (Task 8): `crossPlan(cs:Col[],o:DrawOpts,active:number):Plan|undefined`, `crossPass(p:Painter,cs:Col[],h:number,plan:Plan|undefined,c:Colors,active:number,names?:readonly string[]):Cross`, `Col{d?:TrackData;v:ViewWindow;left:number;q?:DrawOpts;r?:Drawn}`, `TrackView.cross?:Cross`. Consumes (Task 7): `DrawOpts.links?:Set<string>`.
- Consumes (existing): `figureSvg` (`export.ts:73`), `figurePng` (`:75`), `GenomeBrowser.exportSvg()` (`browser.ts:1131`), `TrackView.info?.contigs` (`track-view.ts:72`, set at `browser.ts:556`).
- Produces: `Figure.active?:number` (index of the active region, set only at 2 or more regions); `Figure.tracks[k].names?:string[]` (BAM contig names in header order, set only on alignment tracks at 2 or more regions; Task 15 reads it through `crossPass`, R17).

- [ ] **Step 1: Write the failing tests.** 5 vitest tests, all in `describe('joins in a figure')`. Its `beforeEach` mocks `getContext` as `:110` does and `toBlob` as `:127` does.
  - A helper `crossFig(n:number,active:number):Figure` builds 2 columns of one `variant` track with `opts:{arcs:'on',band:true}`, height 120, like `gtFigure` (`:99-107`). Column 0 is `chrA`, column 1 is `chrB`, both 0 to 3,000. The test inlines its record maker and `VariantData` builder, as `mt` and `vd` of `tests/browser-draw.test.ts:556` and `:562`. A test file exports no helper, so none comes from `tests/browser-joins.test.ts`. Pair `i` is `k<i>a` on `chrA` at `P=1+4i` with `mate:{contig:'chrB',pos:P+1,lead:true,right:true}` in column 0, and `k<i>b` on `chrB` at `P+1` with `mate:{contig:'chrA',pos:P,lead:false,right:false}` in column 1, the shape of `dl1` and `dl2` at `:557`. `endsOf` (`data/arcs.ts:19`) gives both lines the key of `chrA:P` and `chrB:P`, one key per pair (source a). Column 1 lists its records in reverse order.
  - `'the SVG of 2 regions holds one curve per join of tv.cross, with the same keys'`: a browser at 2 regions on `tests/fixtures/browser/split/bnd.vcf.gz`, locus from the `planted.json` `windows` entry of that file. `await until(()=>t.cross?.joins>0)` (helpers as `tests/browser-svs.test.ts:37-38`). Expect `b.exportSvg().split(' Q ').length-1` to equal `t.cells[0].arcs!.drawn+t.cells[1].arcs!.drawn+t.cross!.joins`. `drawArcs` skips joined keys, so a joined key draws once, as a join, and not again as a stub. Expect `t.cross!.joined.size` to equal `2*t.cross!.joins`.
  - `'the figure keeps the screen cap and the active-first order through Figure.active'`: `n=600`. For `active` 0 and 1, `plan=crossPlan(cols,{arcs:'on',band:true},active)!` with `cols` rebuilt from the figure, `plan.js.length` is 500 and `plan.cut` is 100. For each of the first 20 joins of that plan, the SVG text after its last `<g transform="translate(152 0)">` holds a path starting `M ${fx(Math.min(...j.x))} `, with `fx=(n:number)=>String(+n.toFixed(2))` as `painter.ts:82` prints. That group is the `shift(p,L,0,...)` of Step 4, written after the column groups. `shift` writes a group on an `SvgPainter` (`painter.ts:128`), so the path coordinates stay local to the data area. The first 20 start sets of `active:0` and `active:1` differ.
  - `'the figure draws no selected width'`: the browser of the first test with `t.cells[0].selected` set to a joined key. Expect `exportSvg()` not to contain `stroke-width="3"`. A spy on `CanvasPainter.prototype.curves` shows one call with width 3 after a redraw on screen.
  - `'the PNG of the same view draws the joins'`: `figurePng(crossFig(600,0),1)` with a spy on `CanvasPainter.prototype.curves`. The sum of `q.length/6` over the calls equals ` Q ` count of `figureSvg(crossFig(600,0))` minus 1.
  - `'a 1-region figure is unchanged'`: `figureSvg({...gtFigure(200,200,1),active:1})` equals `figureSvg(gtFigure(200,200,1))`. At 1 region `Object.keys((b as unknown as {figure():Figure}).figure())` holds no `active`, and no track holds `names`.

- [ ] **Step 2: Run them and name the failure.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/figure-export.test.ts -t "joins in a figure"`. Expect 4 failures (the first 4 tests) and 1 pass, since the 1-region test holds on `c94c538`. The first test reads `joins+arcs` and finds no join curves. The second finds no join path after the last `translate(152 0)` group.

- [ ] **Step 3: Add the fields.** In `Figure` (`export.ts:15`) add `active?:number` after `cols?:`, and `names?:string[]` to the `tracks` element after `gt?:`. Extend the doc comment: `active` is the active region, set with `cols`, and `names` are the BAM contig names of an alignment track, set with `cols`.

- [ ] **Step 4: Call the plan and the pass in `paintFigure`.**
  - Before `cs.forEach((x,i0)=>...)` at `:59`, inside the `shift(p,0,1,...)` callback, add `const col:Col[]=f.cols?cs.map(x=>({d:x.data[k],v:win(x),left:x.left})):[],pl=f.cols?crossPlan(col,t.opts,f.active??0):undefined;`.
  - In the `drawTrack` call at `:60`, build `q` from the existing opts and add `...(pl?.links[i0]&&{links:pl.links[i0]})`. After the call set `col[i0].q=q;col[i0].r=r` when `f.cols`.
  - After the column loop closes at `:67`, add `if(f.cols)shift(p,L,0,()=>{crossPass(p,col,t.h,pl,c,f.active??0,t.names);});`. The painter then sits at the data area with `x.left` as the offset, as the screen does with `left` (`track-view.ts:273`).
  - R9.1: the plan and the pass run only when `f.cols` is set, so a 1-region figure takes no new branch.
  - R9.2: the pass draws no selected width because `drawTrack` already gets `selected:undefined` (`:60`) and `crossPass` reads the selection from `q.selected`. `crossPass` takes no `sel` argument (spec:390).
  - The curves add no cells: `SVG_CELLS` counts pixel-run rects only (`painter.ts:118`). `exportSvg()` stays synchronous.

- [ ] **Step 5: Fill `active` and `names` in `figure()`.** In the returned object (`browser.ts:1127`) change `...(cols&&{cols})` to `...(cols&&{cols,active:this.active})`. In the `tracks` map add `...(cols&&tv.type==='alignment'&&tv.info&&{names:tv.info.contigs})`.
  - R9.3: `names` is the array of `tv.info.contigs`, not a copy. The figure is read at once and never mutates it.

- [ ] **Step 6: Run the tests.** The command of Step 2 without `-t`. Expect all of `tests/figure-export.test.ts` to pass: 5 new tests, the old genotype and orientation tests unchanged.

- [ ] **Step 7: SIZE and CLOSURE** (Global Constraints). `export.ts` adds one import of `./draw/links`, already in the main entry through `track-view.ts` (Task 8). Expect each entry to grow by under 250 bytes gzip. Stop above 95,232 (entries) or 41,984 (worker); report above 94,208 or 40,960. CLOSURE: the `joins|drawJoins|mateLinks` grep prints `src/browser/draw/links.ts` alone, since `export.ts` imports only `crossPlan`, `crossPass` and `Col`.

- [ ] **Step 8: VERIFY.** `npm test && npm run check && npm run check:quality`, each with the Node prefix. `tests/browser-one-region.test.ts` and the 3d and 3e figure tests pass unchanged.

- [ ] **Step 9: Commit.** `git add src/browser/export.ts src/browser/browser.ts tests/figure-export.test.ts && git commit -m "Draw joins in the figure export with the cap and order of the screen"`.

### Task 10: Joins gates and the lane J check

This task adds 3 gates (34 to 37) and the page hook `window.B.cross()`. It adds 0 vitest tests. The gates read the fixtures of Task 2 and `TrackView.cross` of Task 8. Lane J ends here.

**Files:**
- Modify: `scripts/genome-browser-benchmark.mjs`. Hook `cross()` after `info()` (`:189`). Scenario block after `out.arcsDense` and its `destroy` (`:316-317`). 3 gates after the `bedpe8` gate (`:433`), before `gtOk` (`:434`).
- Modify only if a gate still fails after R10.5: `src/browser/data/types.ts:44` (`VariantData`), `src/browser/host.ts:56` (`variantData`), the joins builder of Task 6 in `src/browser/draw/arcs.ts`.
- Test: none in Vitest. BENCH writes `.bench/run-10.json`, which the PR does not commit.

**Interfaces:**
- Consumes (Task 2): `.bench/browser/cross.vcf.gz`, `cross10.vcf.gz` and `links.chrom.sizes`; `links.json` fields `crossKeys`, `cross10Planted`, `windows` and `windows10` (R10.1); `GATES.joinsPaintBaseMs`; the report row `headed.joinsPaint = {n: 300, meanMs}`.
- Consumes (Task 8): `TrackView.cross?: Cross` with `joins`, `joinsCut`, `links`, `linksCut`. It is undefined below 2 columns.
- Produces: `window.B.cross(): Promise<({joins:number;joinsCut:number;links:number;linksCut:number;mate:number;split:number}|null)[]>`, one entry per track. Task 17 reads `mate` and `split`. 3 gates named in Step 4.

- [ ] **Step 1: Check the inputs of Task 2.**
  - Run `ls .bench/browser/cross.vcf.gz.tbi .bench/browser/cross10.vcf.gz.tbi .bench/browser/links.chrom.sizes`. Expect 3 paths and no error.
  - Run `node -e "const l=require('./.bench/browser/links.json');console.log(l.cross10Planted,l.windows.length,l.windows10.length)"` with the Node prefix. Expect 320, `8` and `8`.
  - Run `grep -c "joinsPaintBaseMs" scripts/genome-browser-benchmark.mjs`. Expect 1 or more.
  - Run `grep -c "gate(" scripts/genome-browser-benchmark.mjs`. Expect `34`.
  - R10.1: the loci of both rows come from `links.json` `windows` and `windows10` (Task 2). They sit away from contig starts, as spec:580 asks.
- [ ] **Step 2: Add the hook.** After `info()` (`:189`) add `async cross()`. It awaits 2 frames, then maps each of `window.b.tracks` to `null` without `t.cross`. Otherwise it returns `{joins, joinsCut, links, linksCut, mate, split}` of `t.cross`.
  - R10.2: the hook returns plain numbers. A `Map` such as `Cross.joined` does not cross `page.evaluate` safely. It reads the property `cross` by string, so full minify cannot rename it.
- [ ] **Step 3: Add the scenario block** after `:317`. It reads `lk` from `links.json` and `lhi`, the shorter contig of `links.chrom.sizes`. Two rows open at 8 regions with `arcs: 'on'`, like `arcs8` (`:309-314`). Both use the assembly `{ name: 'links', chromSizes: D + 'links.chrom.sizes' }`:
  - `cross8`: `cross.vcf.gz` at `lk.windows.join(' ')`, with `expectedJoins` 500.
  - `cross10`: `cross10.vcf.gz` at `lk.windows10.join(' ')`, with `expectedJoins` `Math.min(500, lk.cross10Planted)`, which is 320.
  - Each row stores `{file, cold: {loadMs}, cross, expectedJoins, pan, crossAfterPan}`. `cross` is `window.B.cross()` after the open, and `pan` is `await pan(0, Math.min(30000, lhi))`. Then it calls `window.B.destroy()`.
  - R10.3: the count is read once after `open`, before the pan. The pan moves the windows, so the planted count holds only for the opening view. `crossAfterPan` is recorded and not gated.
  - The same code runs in `headless` mode (`:382`). That gives the headless pan p95 rows of both fixtures with no extra code.
- [ ] **Step 4: Add the 3 gates** after `:433`:
  ```js
  gate('joins 8 regions across contigs, 500 joins, pan p95 ms', H.cross8.pan.p95FrameMs, lim, H.cross8.cross[0]?.joins === H.cross8.expectedJoins && H.cross8.pan.p95FrameMs <= lim);
  gate('joins 8 regions, 1 key in 10 crossing, pan p95 ms', H.cross10.pan.p95FrameMs, lim, H.cross10.cross[0]?.joins === H.cross10.expectedJoins && H.cross10.pan.p95FrameMs <= lim);
  gate('joins paint, arcs 8 regions view, nothing crossing, mean ms', H.joinsPaint.meanMs, +(GATES.joinsPaintBaseMs + 0.3).toFixed(2), H.joinsPaint.n === 300 && H.joinsPaint.meanMs <= GATES.joinsPaintBaseMs + 0.3);
  ```
  - R10.4: the paint limit is the master base plus 0.3 ms (spec:566), rounded to 0.01 for the report.
- [ ] **Step 5: Check the script.** Run `node --check scripts/genome-browser-benchmark.mjs` and `grep -c "gate(" scripts/genome-browser-benchmark.mjs`. Expect no error and `37`.
- [ ] **Step 6: Run BENCH in the background (task name `10`).**
  - First run `sysctl -n vm.loadavg | awk '{print $2}'`. Start only at 16 or less.
  - Use the BENCH command of Global Constraints with `<task>` set to `10`, `run_in_background` true. `.bench/run-10.exit` then holds 1 when any gate fails.
  - Then run `node -e "const r=require('./.bench/run-10.json');console.log(r.loadAverages,r.gates.filter(g=>!g.pass))"`. Expect `git diff --quiet -- docs/genome-browser-benchmark-results.json` to exit 0.
- [ ] **Step 7: Judge the 4 gates.** The 4 are the 3 new gates and `arcs 8 regions of 3 kb, VCF, 500 arcs each, pan p95 ms` (the gate of the fix, spec:213).
  - All 4 pass: report the 37 gate values and loads. A failed gate outside the 4 follows R16. The genotype 1 px gate is Question 1.
  - Any of the 4 fails with every recorded load at 8 or less: go to Step 8.
  - Any of the 4 fails and a recorded load is above 8: R10.5 below, one rerun at 8 or less, then judge the second run.
  - R10.5: R15 also covers the joins paint gate, since a mean paint time moves with load too. The report holds both runs (`run-10.json`, `run-10b.json`).
- [ ] **Step 8: Fallback, only for a failure that survives R10.5.** Spec:212 moves the joins index to the worker in typed arrays.
  - The worker builds the index in `variantData` (`host.ts:56`). `VariantData` (`types.ts:44`) gains its typed arrays. `worker: false` runs the same function.
  - `joins()` of Task 6 reads those arrays and returns the same `{js, cut}`. The Task 6 and Task 7 tests pass unchanged: they prove this.
  - Then run SIZE. The worker is expected to grow by 400 to 700 bytes (guess, spec:212). A worker above 41,984 stops the task. Above 40,960 is reported.
  - Then run CLOSURE and BENCH again (`run-10c`). A gate that still fails stops the build at lane J (answer 9 a). Report its name, value, limit and load.
- [ ] **Step 9: VERIFY.** Run `npm test && npm run check && npm run check:quality` with the Node prefix. Expect no failure. `git status --short` lists the script, plus the Step 8 files when the fallback ran. It does not list `docs/genome-browser-benchmark-results.json`.
- [ ] **Step 10: Commit.** Run `git add scripts/genome-browser-benchmark.mjs` and the Step 8 files if any. Then `git commit -m "Add the joins pan gates and the joins paint gate against its master base"`.

### Task 11: The `mateLinks` option and the menu row at 2 or more regions

Lane U. Spec calls 6 and 7 (spec:661-662), spec:130-132, :295-301, :366, :371-375. This task adds 8 vitest tests (1 in browser-config, 5 in browser-links, 2 in browser-session). It changes no draw code. The option stays inert until Task 12 reads it.

**Files:**
- Modify: `src/browser/types.ts:7` (`TrackConfig` gains `/** Of an alignment track: `false` draws no read links across regions; unset draws them. */mateLinks?:boolean` after `pairs?:boolean`).
- Modify: `src/browser/config.ts:196` (a check after the `quality` line).
- Modify: `src/browser/track-view.ts:126` (`if(typeof o.mateLinks!=='boolean')delete o.mateLinks;` after the `pairs` clean).
- Modify: `src/browser/session.ts:9` (`STATE_KEYS` gains `'mateLinks'` after `'quality'`, 34 to 35 keys) and `:13` (`BOOL` gains it after `'quality'`).
- Modify: `src/browser/menu.ts:73` (signature gains `regions=1` last) and `:97` (the check after 'Shade by base quality').
- Modify: `src/browser/browser.ts:629` (`trackMenu(...,this.cur.view.contig,this.colors,this.panes.length)`).
- Test: `tests/browser-config.test.ts` (new `it` in the arcs block near `:211`), `tests/browser-links.test.ts` (Task 11 creates it with describe `'mateLinks option'`, and Tasks 13 and 14 append to it; copy the `beforeEach`, `afterEach`, `frame`, `until`, `mk` and `open` of `tests/browser-reads.test.ts:330-372`), `tests/browser-session.test.ts` (new `it` after `:497`).

**Interfaces:**
- Consumes: `no` (`config.ts:196`), `badKey` (`msg.ts:17`), `check` rows of `menu.ts:97`, `DRAWN` (`browser.ts:54`, left unchanged), `cleanState` (`session.ts`).
- Produces: `TrackConfig.mateLinks?: boolean` (unset means on, stored only as `false`); `STATE_KEYS` with 35 keys; `trackMenu(tv, file, hk, contig = '', colors = LIGHT, regions = 1)` (R13); the menu check `Link reads across regions`.

- [ ] **Step 1: Write the failing config and track tests.**
  - `browser-config.test.ts`, `'checkConfig rejects mateLinks: 1 with the badKey text, as for quality'`: `const e=checkConfig({tracks:[{url:'a.bam',mateLinks:1 as never}]})`. Expect `e` of length 1, `e[0].message` `'tracks[0].mateLinks: 1 is not true or false'`, `e[0].fix` containing `mateLinks: false`. Expect `checkConfig({tracks:[{url:'a.bam',mateLinks:false}]})` to equal `[]`.
  - `browser-links.test.ts`, `'TrackView drops a non-boolean mateLinks'`: build a browser from `{tracks:[{...rdt,mateLinks:'no' as never}],locus:SNV}`. Expect `'mateLinks' in m.st()` false. With `mateLinks:false` expect `m.st().mateLinks` to be `false`.

- [ ] **Step 2: Write the failing menu tests** in `describe('mateLinks option')`. Region texts: `ONE='chr1:2,901-3,100'`, `TWO='chr1:2,901-3,100 chr1:5,901-6,100'`. Row list with the selector of `browser-junctions.test.ts:344`, which adds `input` and `button:not([role])` to the reads pin at `browser-reads.test.ts:714`: `[...menu.querySelectorAll('[role=radiogroup],[role=checkbox],input,button:not([role])')].map(x=>x.getAttribute('aria-label')??x.textContent)`.
  - `'the menu holds no Link reads row at 1 region, and the 3 order pins pass unchanged'`: expect the rows to lack `'Link reads across regions'`. Expect `rows.slice(i,i+5)` from `'View as pairs'` to equal `['View as pairs','Shade by base quality','Show junctions','Read height','Hide secondary reads']`.
  - `'at 2 regions the check sits right after Shade by base quality'`: with `locus:TWO`, expect `rows.indexOf('Link reads across regions')` to be `rows.indexOf('Shade by base quality')+1`. Expect `aria-checked` `'true'`.
  - `'the check writes mateLinks:false, deletes the key when on, and refetches each alignment column'`: spy `BrowserWorker.prototype.fetch`, take `n0`. Click the check once: expect `m.st().mateLinks` false, `aria-checked` `'false'`, and `fetch.mock.calls.length-n0` to be 2 after `m.settle()`. Click again: expect `'mateLinks' in m.st()` false and 2 more calls.
  - `'mateLinks:false survives a close to 1 region and a reopen to 2: row hidden, then unchecked, key kept (Review Focus 4)'`: at `TWO`, uncheck. Close the menu. Click the button labelled `Close region 2`. Open the menu: expect no `Link reads across regions` row and `m.st().mateLinks` false. Close the menu. Call `m.b.setState({...m.b.getState(),locus:TWO})`. Open the menu: expect the row with `aria-checked` `'false'`, and `m.b.getState().tracks[0].mateLinks` false.

- [ ] **Step 3: Write the failing session tests** in `browser-session.test.ts`.
  - `'STATE_KEYS holds mateLinks after quality and slice(-3) stays arcs, genotypes, sampleHeight'`: expect `STATE_KEYS.length` 35, `STATE_KEYS.indexOf('mateLinks')` equal to `STATE_KEYS.indexOf('quality')+1`, and `STATE_KEYS.slice(-3)` equal to `['arcs','genotypes','sampleHeight']`.
  - `'cleanState drops a non-boolean mateLinks; mateLinks:false round trips through the hash and stateText'`: with the `t` helper of `tests/browser-reads.test.ts:547`, expect `t({mateLinks:false}).mateLinks` false and `'mateLinks' in t({mateLinks:'no'})` false. Build `s` with `mateLinks:false` on a track. Expect `readHash(writeHash(s,''))` to equal `s`. Expect `stateText(s)` to contain `"mateLinks":false`. Read the exported name of the state-text function from `session.ts` first.

- [ ] **Step 4: Run the new tests and confirm they fail.** Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-config.test.ts tests/browser-links.test.ts tests/browser-session.test.ts -t "mateLinks|Link reads"`. Expected: 7 failures. The 1-region menu test passes at once, since no row exists yet. The config test fails with 0 errors, the menu tests with a missing row, the STATE_KEYS test with length 34.

- [ ] **Step 5: Implement the option.**
  - `types.ts`: add the field and its comment.
  - `config.ts`, after `:196`: `if(t.mateLinks!==undefined&&typeof t.mateLinks!=='boolean')no(p+'mateLinks',t.mateLinks,'true or false',B+'mateLinks: false }]');`.
  - `track-view.ts:126`: add the drop beside `pairs`.
  - `session.ts`: put `mateLinks` after `quality` in both lists. The `gb` version stays 1.
  - `DRAWN` stays as is, so a toggle refetches (call 7).
  - R11.1: `mateLinks` goes into `BOOL` after `quality` (the prototype's order), so the clean loop and the key order agree. Cost: none.

- [ ] **Step 6: Implement the menu row.**
  - `menu.ts:73`: add the parameter `regions=1`, and name it in the doc comment above (`:70-71`).
  - After the 'Shade by base quality' check at `:97`, insert `...(regions>1?[check('Link reads across regions',o.mateLinks!==false,v=>hk.set({mateLinks:v?undefined:false}))]:[])`. Insert it before `S('Show junctions',...)`.
  - `browser.ts:629`: pass `this.panes.length` as the sixth argument.
  - R11.2: the count is read when the menu opens, as spec:297 says. A region opened or closed while the menu is open does not change its rows. Cost: none, a reopen shows the right rows.
  - R11.3: `mateLinks` gets no row in the variant, signal or feature menus, and `checkConfig` accepts it on any track (as `pairs` is accepted). Only alignment tracks read it, from Task 12. Cost: none.

- [ ] **Step 7: Run the 8 tests, then the 5 pins.** Run Step 4's command, expecting 8 passes. Then run `npx vitest run tests/browser-junctions.test.ts tests/browser-ui.test.ts tests/docs-genome-browser-guide.test.ts tests/browser-pairs.test.ts tests/browser-reads.test.ts tests/browser-session.test.ts` with the Node prefix. The pins at `browser-junctions.test.ts:345`, `browser-ui.test.ts:105`, `docs-genome-browser-guide.test.ts:83`, `browser-pairs.test.ts:467` and `browser-reads.test.ts:712-715` pass unchanged. The `STATE_KEYS` pins at `browser-session.test.ts:463-464`, `:490`, `:559`, `browser-junctions.test.ts:358` and `browser-reads.test.ts:741` use `toContain` or `slice(-3)`, so none changes.

- [ ] **Step 8: Run SIZE and CLOSURE.** Expect `menu-*.js` about 5,242 plus 27 bytes (the prototype's figure). Report the measured row and the 5 entries. The stop rules apply (entry above 95,232 or worker above 41,984). CLOSURE: `grep -l 'Link reads across regions' packages/genome-browser/dist/*.js` prints one `menu-*.js` and `genome-browser.global.js`. `packages/genome-browser/dist/` holds one file each of `selector-*`, `menu-*`, `dialogs-*`, `detail-*` and `host-*`.

- [ ] **Step 9: VERIFY.** Run `npm test && npm run check && npm run check:quality` with the Node prefix.
- [ ] **Step 10: Commit.** Run `git add src/browser/types.ts src/browser/config.ts src/browser/track-view.ts src/browser/session.ts src/browser/menu.ts src/browser/browser.ts tests/browser-config.test.ts tests/browser-links.test.ts tests/browser-session.test.ts`. Commit with the message `Add the mateLinks option with its menu check at 2 or more regions`.

### Task 12: `parseSa` in the host, gated by share and `mateLinks`, and `saCut`

**Files:**
- Create: `src/browser/data/sa.ts` (`SA_MAX`, `SaLinks`, `parseSa`).
- Modify: `src/browser/data/types.ts` (import at :6 beside `VcfRecord`; `AlignmentData` at :39 gains `sa?:SaLinks`).
- Modify: `src/browser/host.ts` (import after :22; `readData` at :66-71 adds `sa`).
- Modify: `src/browser/msg.ts` (`saCut` after `modsCut` at :29) and `src/browser/msgs.ts` (import at :1, `MSG` at :3).
- Modify: `src/browser/browser.ts` (`col()` at :494, the 4th argument of `cut(...)`).
- Modify: `tests/messages.test.ts` (`BRO` at :15 gets a `saCut` row).
- Test: `tests/browser-sa.test.ts` (new). Helpers: `mkb` and `R.tags` from `tests/bam-helpers.ts:1-30`, and `const all=(b:ReadBatch)=>Uint32Array.from({length:b.n},(_,i)=>i)` in the new file. The host and browser fixtures follow `tests/browser-mods-parse.test.ts:112-116` and `tests/browser-mods.test.ts:18-47`.

**Interfaces:**
- Consumes: `TrackConfig.mateLinks` (Task 11), `split/reads.bam` and `split/reads.view.txt` (Task 1: `samtools view` text of every read), `tagText(t,from,to,tag)` (`src/formats/tags.ts:20`), `ReadBatch` (`src/formats/bam.ts:14`), `FetchJob.share` (`host-util.ts:10`), `transferList` (`host-util.ts:32-40`, depth 4), `setTruncated` (`track-view.ts:205-215`), `modsCut` (`msg.ts:29`).
- Produces:
  - `export const SA_MAX=4096`.
  - `export interface SaLinks{read:Uint32Array;ctg:Uint16Array;pos:Int32Array;names:string[];cut?:true}`. `read` indexes `AlignmentData.batch`, `ctg` indexes `names`, `pos` is 0-based.
  - `export function parseSa(b:ReadBatch,idx:Uint32Array):SaLinks|undefined`. It returns undefined when no laid-out read carries SA.
  - `AlignmentData.sa?:SaLinks`.
  - `saCut(locus:string):Msg`.

- [ ] **Step 1: Write the failing tests in `tests/browser-sa.test.ts`.** 7 tests, plus the `BRO` row of Step 4.
  - `'parseSa matches the SA tags of reads.view.txt: rname kept, pos made 0-based, strand, CIGAR, MAPQ and NM dropped'`. Read `chrA` and `chrB` from `split/reads.bam` with `BamFile.read(...,{budget:budget()})`, as `win` does at `browser-mods-parse.test.ts:12`. Run `parseSa(b,all(b))` on each batch. Build `got` as sorted `${readName(b,read[k])} ${names[ctg[k]]} ${pos[k]}` strings. Build `want` from the field of `reads.view.txt` that starts `SA:Z:`: per read, each `;` element gives `${QNAME} ${f[0]} ${+f[1]-1}`. A split read has 2 lines, so its name repeats. Assert `got` equals `want`, `want.length` is at least 12, and no `got` entry holds `+`, `-` or an `M` CIGAR text.
  - `'skips an element under 6 fields'`: `mkb` with the tag `SA:Z:chrB,100,+,10M,60,0;chrB,200,+,10M,60;chrB,300,-,10M,60,1;`. Assert `pos` is `[99,299]` and `names` is `['chrB']`. An empty element after the last `;` is skipped.
  - `'stops at SA_MAX segments and sets cut'`: one read with `SA_MAX+1` valid elements. Assert `read.length` is 4,096 and `cut` is `true`. A read with exactly 4,096 elements has no `cut` key (R12.1).
  - `'the column chip shows saCut with the view locus, and modsCut when both cut'`: `createBrowser` with `worker:false`, 2 regions (`locus:'chrA:4,001-6,000 chrB:11,001-13,000'`; the split reads start at chrA 4,951 to 5,210 and chrB 12,000 to 12,210 (Task 1), so both windows hold an `sa`), the BAM served as in `browser-mods.test.ts:21-33`. Wrap `BrowserWorker.prototype.fetch` as at `browser-mods.test.ts:218` and set `sa.cut=true` on each alignment result. Assert the `.ak-chip[data-tone=warn]` parent text contains `Split read links from chrA:4,001-6,000: the window holds more than 4,096 SA segments`, its `[title]` is `Zoom in, or narrow the reads window:\nvisibilityWindow: 20000`, and the `Zoom in` button stays. Then mock `modCalls` to 20 with `colorBy:'modifications'`, and assert the text holds `Base modifications from` and no `Split read links`.
  - `'no sa at 1 region and none with mateLinks:false'`: `TrackHost.fetch` of `chrA` with `share` unset and with `share:1`, then with `share:2` and `{mateLinks:false}`. Each result has no `sa` key (`'sa' in d` is false).
  - `'sa arrives at 2 regions in the worker and under worker:false'`: `TrackHost.fetch` with `share:2` returns an `sa` with `names` and `read.length` above 0. This is the code `browser-worker.js` runs. Then `createBrowser` with `worker:false` at 2 regions: the `BrowserWorker.fetch` spy result has `sa`, and a job for the same track at 1 region has none.
  - `'the 3 sa arrays ride the transfer list'`: `transferList(d)` contains `d.sa.read.buffer`, `d.sa.ctg.buffer` and `d.sa.pos.buffer`.
- [ ] **Step 2: Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-sa.test.ts`.** Expect the file to fail to load with `Failed to resolve import` of `../src/browser/data/sa`, so 0 of 7 tests run.
- [ ] **Step 3: Write `sa.ts` and the type.**
  - Signature as in Produces. Per index `i` of `idx`: `tagText(b.tags,b.tagOff[i],b.tagOff[i+1],'SA')`. Split on `;`, then `,`. Skip an element with fewer than 6 fields or a `pos` below 1. Keep `f[0]` as rname in a `Map` to `names`, and `pos-1`.
  - The prototype (`sa.ts` at 0e72410) drops silently at the cap. Here a valid element past `SA_MAX` sets `cut` and ends the loop.
  - Return `{read,ctg,pos,names,...(cut?{cut:true as const}:{})}` with exact-size arrays (`Uint32Array.from`), or undefined when `read` is empty. The `ctg` array holds up to 65,535 names, and the cap of 4,096 segments keeps it under that.
  - `types.ts`: `import type {SaLinks} from './sa'`, then `;sa?:SaLinks` at the end of `AlignmentData`.
  - **R12.1:** `cut` is set only when a valid segment is dropped. A window of exactly 4,096 segments reads as complete. Cost: none.
- [ ] **Step 4: Write the host gate, the message and the chip.**
  - `host.ts`: `import {parseSa} from './data/sa'`. In `readData`, after `junctions:...,` spread `...(sa(w,idx,j))`. Define `const sa=(w:ReadBatch,idx:Uint32Array,j:FetchJob)=>{const s=(j.share??0)>1&&j.options.mateLinks!==false?parseSa(w,idx):undefined;return s?{sa:s}:{};};` on the line after `readData`. `w` is the batch after the subset (:68-70), so `read` indexes the batch the main thread holds. `parseSa` is imported by value here and nowhere else.
  - **R12.2:** the gate is `(j.share??0)>1`, so an unset `share` and `share:1` both skip the parse. Cost: none.
  - `msg.ts`: `export const saCut=(locus:string):Msg=>({what:`Split read links from ${locus}`,cause:'the window holds more than 4,096 SA segments, so later segments draw no link',fix:'Zoom in, or narrow the reads window:\nvisibilityWindow: 20000'});`. Add `saCut` to the import and to `MSG` in `msgs.ts`.
  - `tests/messages.test.ts:15`: add `saCut:[['chr1:20,031'],'chr1:20,031']` to `BRO`. This adds 1 case, `browser saCut`, and the count test at :27 needs the row.
  - `browser.ts:494`: extend the 4th argument to `mm?.cut!==undefined?modsCut(...):d.type==='alignment'&&d.sa?.cut?saCut(locus):undefined`. `locus` is `formatLocus(toLocus(v))` from :482. Add `saCut` to the import at :27. A records truncation still takes the note first, as for `modsCut` (`browser-mods.test.ts:276-281`).
  - **R12.3:** the order is records truncation, then `modsCut`, then `saCut`. Spec:343 fixes only the `modsCut` over `saCut` pair. Cost: none.
- [ ] **Step 5: Run `npx vitest run tests/browser-sa.test.ts tests/messages.test.ts`.** Expect 7 and 1 new passes.
- [ ] **Step 6: Run CLOSURE.** `grep -rlE "^import \{[^}]*\bparseSa\b" src` prints `src/browser/host.ts` alone.
- [ ] **Step 7: Run SIZE.** The worker and `host-*.js` grow (prototype +194 and +205). `index.js` and `element.js` move by the 2 lines of `browser.ts` and `saCut` only. Report an entry above 94,208 or the worker above 40,960. Stop at 95,232 or 41,984.
- [ ] **Step 8: Run VERIFY** (`npm test && npm run check && npm run check:quality`, each with the Node prefix). `check:quality` finds no unused export: `SaLinks` is read by `types.ts`, `SA_MAX` by `sa.ts` and the test.
- [ ] **Step 9: Commit.** `git add src/browser/data/sa.ts src/browser/data/types.ts src/browser/host.ts src/browser/msg.ts src/browser/msgs.ts src/browser/browser.ts tests/browser-sa.test.ts tests/messages.test.ts`, then `git commit -m "Parse SA segments in the host at 2 or more regions with links on, with the saCut chip"`.

This task adds 8 vitest cases: 7 in `tests/browser-sa.test.ts` and `browser saCut` in `tests/messages.test.ts`.

### Task 13: `Drawn.rg` and the read-link index

Lane L. Task 13 adds the row geometry of a drawn alignment column and a per-data candidate index. Nothing draws yet, and 6 vitest tests are added.

**Files:**
- Modify: `src/browser/painter.ts:50` (`Drawn` gains `rg?:{rt:number;pitch:number;px:number;fit:number}`, with a one-line doc comment after the `lastHit` line at `:49`).
- Modify: `src/browser/draw/alignment.ts`: `r.rg` after `r.hidden=hidden` (`:130`, inside `if(!dens){` at `:128`); the import `normContig` from `'../../genome/contigs'` (imports at `:1-9`); `LINK_MAX`, `LinkIdx` and `linkIndex` after `ranked` (`:31-36`).
- Modify: `CLAUDE.md:48`. `14 files in` becomes `15 files in`, since `draw/alignment.ts` now imports from `genome/`. `tests/docs-genome-browser.test.ts:79-83` computes the count, so VERIFY fails without it.
- Test: `tests/browser-links.test.ts` (Task 11 created it), describe `'read-link index'`. Copy `Rec` of `tests/browser-draw.test.ts:21-37`, which records dash, curve, curves and pixels. Copy `win`, `none`, `aln`, `draw` and `v7` of `tests/browser-pairs.test.ts:206-217`.

**Interfaces:**
- Consumes: `AlignmentData.sa` and `SaLinks` (Task 12). `drawAlignment` (`draw/alignment.ts:85`), `rowFit` (`draw/rowfit.ts`), `normContig` (`src/genome/contigs.ts:2`). `ReadBatch.flag`, `mateRef`, `matePos`, `start`. `ReadLayout.idx` and `row` (`data/types.ts:22`).
- Produces: `Drawn.rg?:{rt:number;pitch:number;px:number;fit:number}`, set only where reads draw.
- Produces: `export const LINK_MAX=500`.
- Produces: `interface Cand{k:Uint32Array;ctg:Uint16Array;pos:Int32Array;sa:Uint8Array}`.
- Produces: `interface LinkIdx{cn:string[];rank:[Cand,Cand,Cand]}`.
- Produces: `export function linkIndex(d:AlignmentData,names:readonly string[]|undefined):LinkIdx`.
- Field meanings (R13.1):
  - `rank[0]`, `rank[1]` and `rank[2]` are ranks 2, 3 and 4 of the spec (spec:247-253). Rank 1, the active column, is chosen per frame by Task 14.
  - `k` is the index into `d.layout.idx`, not the batch index. Task 14 reads the row as `L.row[k]` and the read as `L.idx[k]`.
  - `ctg` indexes `cn`, the distinct normalized target names in string order.
  - `pos` is the 0-based target position. `sa` is 1 for an SA segment and 0 for a mate.

- [ ] **Step 1: Write the 6 failing tests** in `describe('read-link index')`. `v7=win(0,100,700)` and `draw(d,v,h=200,o)` are the helpers of `browser-pairs.test.ts:216-217`. `names=['chrA','chrB','chrC']` and `aln` gives `tid` 0.
  - `'rg is set in a reads view and unset in Coverage only and past 1 Mb'`:
    ```ts
    expect(draw(aln([{s:10,e:30}]),v7).r.rg).toEqual({rt:48,pitch:12,px:10,fit:1});
    expect(draw(aln([{s:10,e:30}]),v7,200,{mode:'density'}).r.rg).toBeUndefined();
    expect(draw({...aln([{s:10,e:30}]),zoom:true},v7).r.rg).toBeUndefined();
    ```
    `rt` is 48 (`TOP`, no junction band, no modifications). `avail` is 200-48-6=146, so rows 12 px apart give pitch 12 and px 10.
  - `'a read with 0x1, without 0x8, 0x100, 0x400 and 0x800 (mask 0xd08), and mateRef >= 0 is a mate candidate'`. Reads:
    - `{f:1,mr:1,mp:500}` is the only candidate.
    - Excluded: `{f:1|8,mr:1}`, `{f:1|0x100,mr:1}`, `{f:1|0x400,mr:1}`, `{f:1|0x800,mr:1}`, `{f:0,mr:1}`, `{f:1,mr:-1}`, and `{f:1,mr:1,row:-1}`, which is not laid out.
    - `linkIndex(d,names).rank.flatMap(c=>[...c.k])` equals `[0]`.
    - `linkIndex(d,undefined)` holds no mate candidate: `rank.map(c=>c.k.length)` equals `[0,0,0]`.
  - `'each SA segment of a read without 0x100 is a candidate'`. 2 reads, `{f:0}` and `{f:0x100}`. `sa:{read:Uint32Array.of(0,1),ctg:Uint16Array.of(1,0),pos:Int32Array.of(700,5),names:['chrA','chrB']}`. Expect `rank[0].k` equals `[0]`, `rank[0].sa` equals `[1]`, `cn[rank[0].ctg[0]]` is `'B'` and `rank[0].pos[0]` is 700.
  - `'cross-contig mates and SA go to rank 2, same-contig pairs without 0x2 to rank 3, the rest to rank 4'`. Reads `{f:1,mr:1,mp:50}`, `{f:1,mr:0,mp:900}`, `{f:3,mr:0,mp:800}`, plus an SA segment `{read:1,ctg:1,pos:900}` with `sa.names` `['chrA','chrB']`. Expect `rank.map(c=>[...c.k])` equals `[[0,1],[1],[2]]`. Read 1 sits in rank 2 as an SA candidate and in rank 3 as a mate. Check `sa` equals `[0,1]` in rank 2.
  - `'each list is sorted by target contig and position'`. 5 mates at `(mr,mp)` = (2,50), (1,900), (1,20), (2,10), (1,20), all with `f:1`. Expect `cn` equals `['B','C']`, `k` equals `[2,4,1,3,0]`, `pos` equals `[20,20,900,10,50]` and `ctg` equals `[0,0,0,1,1]`. The 2 equal keys keep layout order.
  - `'the index is built once per AlignmentData'`: `expect(linkIndex(d,names)).toBe(linkIndex(d,names))`. A second `aln(...)` gives a different object. The test also asserts `expect(LINK_MAX).toBe(500)`.

- [ ] **Step 2: Run** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-links.test.ts -t "read-link index"`. Expected: 6 failures. Test 1 reports `rg` undefined, and the other 5 report `linkIndex` is not a function.

- [ ] **Step 3: Add `Drawn.rg`.** Add the field to `Drawn` in `painter.ts:50`. In `drawAlignment` write `r.rg={rt,pitch,px,fit};` on the line after `r.hidden=hidden;` (`:130`). `rt` is the top of the rows (`:88`). `if(d.zoom)return` at `:87` and `if(!dens)` at `:128` already keep it unset in both other cases. Test 1 passes.

- [ ] **Step 4: Add `LINK_MAX` and `linkIndex`** in `draw/alignment.ts`, next to the `RANKS` WeakMap, as `const LX=new WeakMap<AlignmentData,LinkIdx>()`. The builder:
  1. Build `at=new Int32Array(b.n).fill(-1)` from `L.idx`.
  2. Skip layout entries with `L.row[k]<0` or `L.row[k]>=L.rows`.
  3. Mate: `f&1`, no `0xd08` bit, `mateRef>=0`, and `names?.[mateRef]` defined. Cross-contig when `normContig(names[mateRef])!==normContig(names[d.tid])`. That goes to rank 2. Else no 0x2 goes to rank 3 and 0x2 goes to rank 4.
  4. SA: each `d.sa` segment whose read has no 0x100 and is laid out (`at[read]>=0`) goes to rank 2.
  5. Sort `cn` once. Sort each rank by `(ctg,pos,k)`, then pack it into the typed arrays.
  - R13.1: the index holds layout index `k`, not the batch index, so Task 14 needs no second lookup.
  - R13.2: the `WeakMap` entry stores `names` and rebuilds when `names` differs by reference. Test 2 calls `linkIndex(d,undefined)` after `linkIndex(d,names)`, and Task 14 test 11 swaps the names.
  - R13.3: `linkIndex` and `LINK_MAX` need no tag. The tests import both, and Knip counts test imports.

- [ ] **Step 5: Run** the 6 tests. All 6 pass.

- [ ] **Step 6: SIZE** (Global Constraints). This task adds an import under `src/browser/`. Stop rules: an entry above 95,232 or the worker above 41,984 stops the task. Above 94,208 or 40,960 goes in the report. Add the 6 rows to the report.

- [ ] **Step 7: VERIFY** (`npm test && npm run check && npm run check:quality`, each with the Node prefix). `tests/fixtures/browser/one-region.json` and `tests/browser-one-region.test.ts` pass unchanged. `rg` does not enter any pixel, hit or event.

- [ ] **Step 8: Commit.** `git add src/browser/painter.ts src/browser/draw/alignment.ts tests/browser-links.test.ts CLAUDE.md`, then `git commit -m "Add the row geometry of an alignment column and the read-link candidate index"`.

### Task 14: `mateLinks()`: read links on screen, legend keys and the note

**Files:**
- Modify: `src/browser/draw/alignment.ts` (`mateLinks()`, `LinkCol`, after `drawAlignment` ends at :250; `import {readName} from '../host-util'` at the top; `LinkIdx` gains `starts?:Map<number,number[]>` through a lazy `startsOf(d)`). `normContig` is imported since Task 13.
- Modify: `src/browser/draw/links.ts` (the read-link branch of `crossPass`; the one import of `mateLinks`).
- Modify: `src/browser/track-view.ts` (`legend` :107 adds 2 keys for an alignment track from `this.cross`; `draw` passes `this.info?.contigs` as `names` since Task 8).
- Modify: `src/browser/painter.ts:41` (`ColorKey.mark` gains `'dash'`).
- Modify: `src/browser/footer.ts:39-40` (the `'dash'` swatch).
- Modify: `src/browser/browser.ts:842-845` (`legendNote` adds the read-link note).
- Test: `tests/browser-links.test.ts` (add `describe('read links')`; Task 11 created the file).

**Interfaces:**
- Consumes: `Drawn.rg`, `LINK_MAX`, `linkIndex(d,names)`, `LinkIdx` (Task 13); `crossPass`, `Col`, `Cross`, `TrackView.cross` (Task 8); `TrackConfig.mateLinks` (Task 11); `AlignmentData.sa` (Task 12); `split/reads.bam` and `split/rev.bam` (Task 1).
- Produces: `export interface LinkCol{d:AlignmentData;v:ViewWindow;left:number;rg:NonNullable<Drawn['rg']>}`; `export function mateLinks(p:Painter,cs:(LinkCol|undefined)[],names:readonly string[]|undefined,c:Colors,active:number):{mate:number;split:number;cut:number}`; `ColorKey.mark:'box'|'line'|'ramp'|'dash'`; keys `{label:'mate link',color:c.muted,mark:'line'}` and `{label:'split read link',color:c.muted,mark:'dash'}`; the note `${num(n)} read ${n===1?'link':'links'} not drawn: 500 draw per track`; `Cross.mate`, `Cross.split`, `Cross.links` (mate + split), `Cross.linksCut`.

- [ ] **Step 0: Check the inputs.** `grep -n "LINK_MAX\|export function linkIndex" src/browser/draw/alignment.ts`, `grep -n "export function crossPass" src/browser/draw/links.ts` and `grep -n "sa?:SaLinks" src/browser/data/types.ts` each print a line. A missing line means an earlier task is not done, so stop.
- [ ] **Step 1: Write the failing tests** in `describe('read links')`. It reuses the 17-line recording `Painter` `Rec` of Task 13, from `tests/browser-draw.test.ts:21-37`, and adds a helper `col(reads,{contig,left,start,end,tid,sa?})` that builds a `LinkCol` with `rg:{rt:88,pitch:11,px:10,fit:10}` and width 400. Columns: c0 `chrA` 0..2000 at left 0, c1 `chrB` 4000..6000 at left 408, c2 `chrA` 10000..12000 at left 816; scale 0.2 px per bp. A read is `{s,e,f,mref,mpos,name,row}`. Assertions are exact:
  - `'a mate in another column draws one 1 px --ak-muted line; an SA segment a dash [3, 3] line'`: a c0 read 1000..1100, flag 65, `mref` 1, `mpos` 5000, row 0 gives `{x1:220,y1:93,x2:608,y2:93,stroke:c.muted,w:1,dash:undefined}` and returns `{mate:1,split:0,cut:0}`. A flag 9 read (0x8) and a flag 321 read (0x100) draw nothing. A separate setup puts the SA segment `{ctg:1,pos:5000}` on a flag 0 read at 1000..1100 with `mref` -1, row 0. It gives one line with dash `[3,3]` and `{mate:0,split:1,cut:0}`. The flag 65 read would also draw its mate line, so it carries no SA here.
  - `'a target in the own column draws no link, with pairs on or off'`: a c0 read with `mpos` 1500 draws 0 lines, for `pairs:true` and `pairs:false` in a 2-column `TrackView.draw`.
  - `'a source overlaps its own column view and sits in a row under fit'`: a c0 read at 2500..2600 (outside 0..2000) draws 0; a read at row 10 (`fit` 10) draws 0.
  - `'the row match takes the read of equal start and name among 2 pairs at one start'`: c1 holds reads `ZZ_READ_A` (row 2) and `ZZ_READ_B` (row 3) both at 5000; the source `ZZ_READ_B` ends at `y2 = 88+3*11+5 = 126`.
  - `'an SA link ends on the same read row'`: the SA target read of equal start and name at row 4 gives `y2 = 137`.
  - `'a drawn link marks its target, so each pair draws once'`: A in c0, B in c1, mutual mates, 1 line, `cut` 0, in both orders of the columns.
  - `'the 4 ranks fill the 500 cap in order, and the note counts each pair once'`. Read names are distinct (`a<i>`, `b<i>`, `c<i>`), so no read is the mate of a read in another column.
    - c0 (active) holds 300 cross-contig mates, `mref` chrB, `mpos` 4500 to 4799 (c1's view).
    - c1 holds 300 cross-contig mates, `mref` chrA, `mpos` 10500 to 10799 (c2's view).
    - c2 holds 100 same-contig pairs without 0x2 and 50 with 0x2, `mpos` 500 to 649 (c0's view).
    - The result is `{mate:500,split:0,cut:250}`. The first 300 lines start left of x 408, and the next 200 start in c1 (x1 from 408 to 816). With `active` 1, the first 300 lines start in c1.
    - A second setup: c0 `chrA` 0..2000 is active and empty. c1 `chrA` 10000..12000 holds a rank-3 mate at `chrA:500`, and c2 `chrB` 4000..6000 a rank-2 mate at `chrA:10500`. The first line has x1 of 816 or more, so the rank-2 link of c2 draws before the rank-3 link of c1.
  - `'no target row: the line ends at the target x at the source row height'`: `y2===y1`.
  - `'no link from or to a column in Coverage only or past 1 Mb'`: `cs[1]` undefined, then `cs[0]` undefined, give `{mate:0,split:0,cut:0}`.
  - `'each legend key shows only when its kind drew, and the dash swatch draws'`: `tv.legend(c)` lists `mate link` when `cross.mate>0` and `split read link` when `cross.split>0`, neither at 0. The footer paints the `dash` swatch as one `line(0,8.5,16,8.5,z,1,[3,3])` and sets `data-mark="dash"`.
  - `'a BAM whose header lists chrB first links to the right column (Review Focus 3)'`: read `mref` 0 of `split/rev.bam` with `names` `['chrB','chrA']` links to the `chrB` column. The same read with `names` `['chrA','chrB']` links to the `chrA` column.
  - `', and . at the cap refill links from the new active column, recount the note and start no fetch (Review Focus 5)'`: 600 rank-1 candidates in c0 and 300 in c1; `active` 0 gives `cut` 400, `active` 1 gives `cut` 400 with the c1 lines first; a fetch spy counts 0 calls and `legendNote` text holds `400 read links not drawn: 500 draw per track`.
  - `'a light to dark theme switch redraws links in the dark --ak-muted with no fetch'`: draw with `c`, then with `dark` (the prefix copy of `tests/browser-draw.test.ts:436`); line strokes equal `dark.muted`; fetch spy 0.
  - `'mateLinks:false draws no link, and 1 region draws none'`: `TrackView.draw` with `mateLinks:false` at 2 columns gives 0 `line` calls from `crossPass`; 1 column gives 0.
- [ ] **Step 2: Run to see the failure.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-links.test.ts -t "read links"`. Expect 14 failures, `mateLinks is not a function` and `legend` keys absent.
- [ ] **Step 3: Implement `mateLinks`** in `draw/alignment.ts` with the signature above. Rules (spec:216-255):
  - A source is a laid-out read (`row>=0`, `row<rg.fit`, `row<L.rows`) whose span overlaps its column view. A column without `LinkCol` is no source and no target.
  - Mate: flag has 0x1, lacks `0xd08`, `mateRef>=0`, target contig `names[mateRef]`, target `matePos`. SA: `d.sa` segments of a read without 0x100, target contig `sa.names[ctg]`, target `pos`.
  - Target column: the lowest `j` with equal `normContig` and `v.start<=pos<v.end`. If the source's own column `i` holds the target, the read draws none.
  - Target row: the read in column `j` of equal `batch.start`, equal `readName`, and for a mate `matePos` equal to the source start. Names compare only inside the start bucket (R14.2). No row, or row `>=fit`: `y2=y1`.
  - Line: `p.line(x1,y1,x2,y2,c.muted,1)` for a mate, `p.line(...,c.muted,1,[3,3])` for SA. `x1` is the read end when `j>i`, else its start, at `left+(pos-v.start)*scale`. `y=rt+row*pitch+px/2`. `p` is unshifted.
  - Order and cap (answer 4, spec:238-245): rank 1 is every source in column `active`, in layout order. Then ranks 2 (SA, or a cross-contig mate), 3 (same contig, flag lacks 0x2) and 4 (the rest) run in turn. Inside a rank, columns go left to right with `active` skipped, then layout order. Stop drawing at `LINK_MAX` per call.
  - Search: candidates come from `linkIndex(d,names).rank[0..2]`. Per source and target column, a binary search of each sorted list finds the entries whose target lies in the target view (spec:250). Rank 1 merges the active column's entries of the 3 lists by `k`, which is layout order.
  - **R14.1:** `names` of `undefined` or an index past its end gives no mate link for that read. Cost: none.
  - **R14.2:** `LinkIdx.starts` maps a batch start to its layout indexes `k`. The lazy `startsOf(d)` builds it in the `WeakMap` entry at the first target lookup. Cost: one pass per data.
  - **R14.3:** a link past the cap still marks its target, so `cut` counts each pair once from the side that would draw it. Cost: none.
  - **R14.4:** rank 1 keeps layout order and does not split by class. Spec:238 lists the 4 ranks and gives no order inside rank 1. Cost: none.
- [ ] **Step 4: Wire `crossPass`** in `draw/links.ts`. For an alignment track, when `cs.find(x=>x.q)?.q?.mateLinks!==false`, build `LinkCol` (the import reads `import {mateLinks,type LinkCol} from './alignment'`, so Knip sees an importer of `LinkCol`) for each column with `d.type==='alignment'`, `!d.zoom` and `r?.rg`, call `mateLinks(p,lc,names,c,active)` and set `mate`, `split`, `links=mate+split`, `linksCut=cut` on the returned `Cross`. With `mateLinks:false` all four are 0. This file holds the only import of `mateLinks`.
- [ ] **Step 5: Legend and note.** `track-view.ts:107`: `if(this.type!=='variant')return this.type==='alignment'&&this.cross?[...k,...(cross.mate>0?[mate key]:[]),...(cross.split>0?[split key]:[])]:k`. `painter.ts:41` and `footer.ts:39-40`: `'dash'` is a mark, drawn as the one dashed line above. `browser.ts:842`: `legendNote` adds `${num(n)} read ${n===1?'link':'links'} not drawn: 500 draw per track` from `t.cross?.linksCut`, after the modifications note and before `arcNotes`. The text matches Task 8's joins note in style.
  - **R14.5:** the swatch is 1 px wide at y 8.5, so it matches the drawn link and stays crisp. Cost: none.
- [ ] **Step 6: Run to pass.** The command of Step 2 prints 14 passed. Add 14 vitest tests in all.
- [ ] **Step 7: CLOSURE and SIZE.** `grep -rlE "^import [^;]*\b(joins|drawJoins|mateLinks)\b" src` prints `src/browser/draw/links.ts` alone. Run SIZE. This is the largest entry task, so report `element.js` against 94,208 (the spec's estimate for the whole of 3f is 88,194 to 90,451). Stop rules hold.
- [ ] **Step 8: VERIFY.** `npm test && npm run check && npm run check:quality`, each with the Node prefix. The menu pins and `tests/browser-one-region.test.ts` pass unchanged.
- [ ] **Step 9: Commit.** `git add src/browser/draw/alignment.ts src/browser/draw/links.ts src/browser/track-view.ts src/browser/painter.ts src/browser/footer.ts src/browser/browser.ts tests/browser-links.test.ts` then `git commit -m "Draw read links to mates and SA segments in other region columns, with legend keys and the cap note"`.

### Task 15: Read links in the figure export

**Files:**
- Modify only if Step 4 fixes a gap: `src/browser/export.ts` (`paintFigure`, `:30`; the column loop `:59-67`; `drawTrack` call `:60`).
- Create: `tests/links-data.ts` (R15.1).
- Test: `tests/figure-export.test.ts` (append one describe after the last one, which starts at `:109`).

**Interfaces:**
- Consumes (Task 9): `Figure.active?: number`; `Figure.tracks[k].names?: string[]`; in `paintFigure`, `crossPlan` before each track's column loop and `crossPass` after it, with each column's `Drawn` in `Col.r`.
- Consumes (Task 14): the read-link branch of `crossPass`; `Cross.mate`, `Cross.split`, `Cross.links`, `Cross.linksCut`; `LINK_MAX` (`src/browser/draw/alignment.ts`).
- Consumes (Task 1): `tests/fixtures/browser/split/reads.bam` and `.bai`, `planted.json` (`windows`, `reads`, `sentinels`).
- Produces: read links as `<line>` elements in the SVG and as `line` calls on the PNG painter. No new export. Adds 5 vitest tests.

- [ ] **Step 1: Write the test data helper.** `tests/links-data.ts` exports `pairData(n, tid, mateTid, order, pre)`: an `AlignmentData` over 0 to 20,000 of `n` paired reads named `${pre}<i>`, flag `0x41`, `mateRef = mateTid`, built with the `mkb` and `aln` shapes of `tests/browser-reads.test.ts:20-30` and `:171-177`. Read `i` spans `100+60i` to `150+60i`. The spans do not overlap, so every read sits in row 0 of a 1-row layout. `order` `'asc'` sets `matePos` to `1000+50i` and `'desc'` to `16000-50i`, so each mate lies in the other column's view. R15.1: a hand-built `AlignmentData` is the only way to pass 500 links, since `split/reads.bam` holds 34 records. `tests/links-data.ts` is the one shared builder.
- [ ] **Step 2: Write the 5 failing tests.** Add `describe('read links in a figure', ...)`. It stubs `Blob`, `File`, `fetch` (range reads of `split/reads.bam` and `.bai`, the `mk` and stub of `tests/browser-genotypes-privacy.test.ts:17-39`), `ResizeObserver`, `getContext` (the Proxy of `:16`) and `toBlob`. It imports `SvgPainter` beside `CanvasPainter` (`:9`) from `../src/browser/painter`, `LINK_MAX` from `../src/browser/draw/alignment`, `pairData` from `./links-data`, and `readFileSync` from `node:fs` when the file lacks it. `figureSvg` and `vi` are imported at `:7-8`. The describe defines `H='https://h.test/'`, `frame` and `until` as `tests/browser-genotypes-privacy.test.ts:14` and `:29-30` do, and `planted=JSON.parse(readFileSync('tests/fixtures/browser/split/planted.json','utf8'))`. Its `beforeEach` mounts `{url: H+'split/reads.bam', name: 'Reads', pairs: true}` with `mk` at `locus: 'chrA:1-20,000 chrB:1-20,000'` and `assembly: {}`. It sets `m`, `x` (the internals) and `t = x.tracks[0]`, then waits until `t.cross?.links` is above 0. `lines(svg, k)` counts `<line ` elements, with `k = 'dash'` counting those with `stroke-dasharray`.
  ```ts
  it('the SVG of 2 regions holds one <line> per read link of tv.cross in --ak-muted, with SA lines dashed', async () => {
    const n = t.cross!.links, s = t.cross!.split, on = m.b.exportSvg(); x.setOptions(t, {mateLinks: false}); await until(() => t.cross?.links === 0); const off = m.b.exportSvg();
    expect(n).toBeGreaterThan(0); expect(s).toBeGreaterThan(0);
    expect(lines(on) - lines(off)).toBe(n); expect(lines(on, 'dash') - lines(off, 'dash')).toBe(s);
    expect(muted(on) - muted(off)).toBe(n);   // stroke="<colors.muted>" counts
  });
  it('the figure keeps the screen cap and order through Figure.active', () => {
    const f = (a?: number) => figureSvg({...pairFigure(300, 300), ...(a === undefined ? {} : {active: a})});
    expect(lines(f(0)) - lines(figureSvg(noLinks))).toBe(LINK_MAX); expect(f(0)).toBe(f());
    expect(lines(f(1)) - lines(figureSvg(noLinks))).toBe(LINK_MAX); expect(f(1)).not.toBe(f(0));
  });
  it('mateLinks:false draws no read link in the SVG or the PNG', async () => {
    const linksOn = t.cross!.links, line = vi.spyOn(CanvasPainter.prototype, 'line'); await m.b.exportPng({ratio: 1}); const a = line.mock.calls.length;
    x.setOptions(t, {mateLinks: false}); await until(() => t.cross?.links === 0); line.mockClear(); await m.b.exportPng({ratio: 1});
    expect(t.cross!.links).toBe(0); expect(a - line.mock.calls.length).toBe(linksOn);
  });
  it('the SVG holds no read name and no ZZ_READ_ text', () => {
    const svg = m.b.exportSvg(); expect(svg).not.toContain('ZZ_READ_');
    const words = [...svg.matchAll(/>([^<]+)</g), ...svg.matchAll(/data-part="([^"]*)"/g)].map(q => q[1]);   // text nodes and part tags only: x2 is also a <line> attribute
    for (const n of [...planted.reads.cross, ...planted.reads.split]) expect(words.filter(w => w.includes(n))).toEqual([]);
  });
  it('read-link lines do not count against SVG_CELLS', () => {
    const px = vi.spyOn(SvgPainter.prototype, 'pixels'); expect(() => figureSvg(pairFigure(300, 300))).not.toThrow(); expect(px).not.toHaveBeenCalled();
  });
  ```
  `pairFigure(a, b)` is a 2-column `Figure`, `chrA` then `chrB`, each viewing 0 to 20,000, with `LIGHT` colors and one alignment track 100 px high. The track entry sets `names: ['chrA','chrB']` (R17); with `names` unset no mate link draws (R14.1). Row 0 sits under `rg.fit`, so every read is a source. Left is `pairData(a, 0, 1, 'asc', 'p')` and right `pairData(b, 1, 0, 'desc', 'q')`. The prefixes differ, so no read is the mate of a read in the other column, and R14.3 marks no target. The 600 candidates are independent: 500 draw and 100 are cut. `noLinks` is the same figure with `opts.mateLinks = false`. `muted(svg)` counts `stroke="${LIGHT.muted}"` in `svg`. R15.2: tests count the difference between links on and off, since the ruler and label column also write `<line>` elements and `stroke="<muted>"`.
- [ ] **Step 3: Run `npx vitest run tests/figure-export.test.ts -t "read links in a figure"`.** Expect 5 passes when Tasks 9 and 14 wired `crossPass` into `paintFigure`.
- [ ] **Step 4: Fix a gap, only if Step 3 failed.** In `src/browser/export.ts`, pass each column's `Drawn` as `Col.r`, `f.active` as `active` and `t.names` as `names` to `crossPass`. Then run Step 3 again.
- [ ] **Step 5: Prove the tests bite.** Comment out the `crossPass` call in `paintFigure`, run Step 3, and expect tests 1, 2 and 3 to fail with a count difference of 0. Restore the line by editing it back. R15.3: no `git checkout` or `git restore` of a file, so the edit goes back by hand and `git diff --stat src/browser/export.ts` must show no change or only the Step 4 fix.
- [ ] **Step 6: Run the size check only if `src/` changed.** Run SIZE from Global Constraints. Stop and report on an entry above 95,232 or the worker above 41,984.
- [ ] **Step 7: Run VERIFY.** `npm test && npm run check && npm run check:quality`, each with the Node prefix. Expect no failure and no unused export from Knip.
- [ ] **Step 8: Commit.** `git add tests/figure-export.test.ts tests/links-data.ts` (and `src/browser/export.ts` if Step 4 changed it), then `git commit -m "Test read links in the figure export with the cap and order of the screen"`.

### Task 16: Playwright spec of the split view

**Files:**
- Create: `tests/genome-browser-split.spec.ts`. It copies the shape of `tests/genome-browser-svs.spec.ts`: `audit` (:9), `settle` (:14), `open` (:19), `frames` (:28), `pixel` (:37), `bnd` (:42), `near` (:46), `raw` (:48) and `test.skip` (:59).
- Test: `tests/genome-browser-split.spec.ts` itself. It adds 0 vitest tests and 8 Playwright tests in each of Chromium and WebKit: cases 1 to 4 and 4 axe runs, counted as `svs.spec.ts:88` does.

**Interfaces:**
- Consumes: `tests/fixtures/browser/split/` from Task 1: `ref.fa` with `ref.fa.fai` (R16.5), `bnd.vcf.gz` with `.tbi`, `reads.bam` with `.bai`, and `planted.json` (`bnd[].id`, `windows[]: {file, locus, ids}`).
- Consumes: Tasks 3 to 15 through the UI only: the `Open mate` button (`detail.ts:48`), the live text `Opened region <i> of <n>, <locus>, the mate of <name>.` (Task 4), joins (Tasks 6 to 8), read links and legend keys `mate link` and `split read link` (Task 14), and the menu check `Link reads across regions` (Task 11).
- Produces: `tests/genome-browser-split.spec.ts` with the cases below. No export.
- The cases:
  - `'Open mate opens the mate as region 2 beside region 1'`
  - `'a join draws across the 8 px gap'`
  - `'read links draw at 2 regions'`
  - `'the menu check turns them off'`
  - `'axe passes in light and dark at 1280 and 400 px'` (4 runs, as `svs.spec.ts:88`)

- [ ] **Step 1: Write the helpers.** Copy `audit`, `settle`, `open`, `frames`, `pixel`, `bnd` and `near` from `svs.spec.ts` unchanged. Add 4 helpers.
  - R16.1: the demo assembly holds `chr1` and `chr2` (`examples/browser/main.ts:21`), so the mate on `chrB` would refuse with `splitContig`. `mount(page, cfg)` follows `tests/genome-browser.spec.ts:314`. It adds `<script type=module>` with `import {createBrowser} from '/src/genome-browser.ts'`, destroys `window.browserDemo.browser` and empties `#browser`. It then creates `div#split` (height 640 px) in `main` and sets `window.browserDemo.browser = await createBrowser(d, {worker:false, theme:'auto', assembly:{sequence:SPLIT+'ref.fa'}, ...cfg})`, so `settle` keeps working. No demo file changes (spec:519).
  - R16.2: `raw(page)` routes `**/tests/fixtures/browser/split/*` from disk with `Range` support, as `svs.spec.ts:48-53` does for `.gz`. Vite adds `Content-Encoding` to `.gz`, and one route for all files keeps the `.bam`, `.bai` and `.tbi` reads alike. It runs in `beforeEach`.
  - R16.3: `ids` come from `planted.json`, read with `readFileSync(join(process.cwd(), ...))`. `A = planted.bnd[0].id`. `W = planted.windows.find(w => w.file === 'bnd.vcf.gz' && w.ids.includes(A))`. A missing `W` fails the case with `toBeDefined`, which names the Task 1 contract.
  - `pick(page, id, n)` focuses `#split .ak-track[data-id="sv"]` and presses `]` up to `n` times. It stops when `#split .ak-sr` with `hasText: id` has count 1. `]` only selects (`browser.ts:704-709`), so it then presses `Enter` (`:219`) to open the detail. `n = W.ids.length + 1`. It waits for `Open mate` to be visible in `#split .ak-detail`, which shows only after the detail reply.
  - `gap(page, id)` runs in the page. It reads cells 0 and 1 of `[data-regions]` (`browser.ts:131`, :423), computes `x0 = left0 + width0` and `x1 = left1`, and shifts both by `regs.getBoundingClientRect().left - canvas.getBoundingClientRect().left`. It returns `{w: x1 - x0, rows(a, b, test)}`. It counts pixels of `.ak-track[data-id=id] canvas` with alpha above 0 at `x0 + 1` to `x1 - 1` and rows `a` to `b - 1`, scaled by `canvas.width / rect.width`.

- [ ] **Step 2: Write case 1.** Mount with `tracks:[{url:SPLIT+'bnd.vcf.gz', name:'SV', id:'sv', height:70}]` and `locus: W.locus`. Then `settle(page,1)` and `pick(page, A, ...)`. Click `Open mate`. Assert in `#split`:
  - `getByRole('button',{name:'Close region 2'})` is visible and `Close region 3` has count 0.
  - `.ak-sr` with text `/Opened region 2 of 2, .+, the mate of /` has count 1, and that text contains `A`.
  - The detail (`#split .ak-detail`) is still visible, and `getState().locus.split(' ')` has length 2.
  - Region 1 keeps the text of `W.locus` in its header cell.

- [ ] **Step 3: Write case 2.** Same setup as case 1 with `height:70`, so the arc band is rows 0 to 39 (`svs.spec.ts:29-31`). After `Open mate`, `settle` and `frames`:
  - R16.4: the join is tested by pixels in the 8 px gap, since the gap holds no other mark. Assert `gap.w` is 8. Assert the count of gap pixels near `bnd(page)` (`near`, 2 per channel, alpha at least 128) in rows 0 to 39 is above 0.
  - Control: open `SV track menu`, click radio `Off` (`svs.spec.ts:83-85`), `frames`, and assert the same count is 0. Arcs `Off` leaves the layout and removes the band.

- [ ] **Step 4: Write cases 3 and 4.** Mount with `tracks:[{url:SPLIT+'reads.bam', name:'Reads', id:'reads', height:200}]` and `locus:'chrA:1-20,000 chrB:1-20,000'`. Both views are 20,000 bp and hold all 34 reads of `reads.bam`, 6 cross pairs and 6 split reads included.
  - Case 3: `getByRole('group',{name:'Legend'})` has text `mate link` and `split read link`. The count of gap pixels (alpha above 0, rows 0 to 199 of `reads`) is above 0.
  - R16.5: case 3 also checks no `splitContig` text and no `.ak-alert`. A link reaches the column by the BAM contig name (R17), and `reads.bam` lists `chrA` first.
  - Case 4: open `Reads track menu`. Click `getByRole('checkbox',{name:'Link reads across regions'})`. After `frames`, the legend lacks both keys, the gap count is 0, and `getState().tracks[0].mateLinks` is `false`. Click again: both keys return, the count is above 0, and `mateLinks` is `undefined`.

- [ ] **Step 5: Write case 5.** `for scheme of ['light','dark'] for w of [1280, 400]`: `emulateMedia({colorScheme})`, `open(page,{win:w,h:1400})`. Mount `SV` and `Reads` (`locus: W.locus`), `pick`, `Open mate`, `settle(page,2)`, `frames`. Run `audit(page)`. Open `Reads track menu`, assert the checkbox `Link reads across regions` is visible, run `audit(page)`, press `Escape`. At 400 px, 2 regions need 208 px (`need(2)`, `pane.ts:45`), so the open succeeds.
  - R16.6: `worker:false` in `mount`, as in `genome-browser.spec.ts:314`. Worker paths have unit tests (Task 12), and an inline module needs no worker URL.

- [ ] **Step 6: Run the spec.** After `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null`, run `AK_PORT=4196 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser-split.spec.ts --project=chromium --project=webkit`. Expected: 8 tests pass in each project (cases 1 to 4, and 4 axe runs). WebKit may hit only RR-8: its first page load after the genome specs times out at 30 s under load 13 to 17 (`docs/superpowers/specs/2026-12-14-genome-browser-r2c-design.md:144`). Report it with its case name; CI passes it (spec:546).
- [ ] **Step 7: Fix a failure in its owner task's file, only if Step 6 failed.** Case 1 maps to Tasks 3 to 5, case 2 to Tasks 6 to 8, and cases 3 and 4 to Tasks 11 to 14. The fix goes in this task's commit, with a line in the report. After a fix under `src/browser/`, run SIZE and CLOSURE, and R20 applies.
- [ ] **Step 8: VERIFY** (`npm test && npm run check && npm run check:quality`, each with the Node prefix). SIZE runs only after a Step 7 fix under `src/browser/`.
- [ ] **Step 9: Commit**

```bash
git add tests/genome-browser-split.spec.ts
git commit -m "Add a Playwright spec of Open mate, joins and read links"
```

### Task 17: Split and read-link gates, ungated rows and the 42-gate freeze

**Files:**
- Modify: `scripts/genome-browser-benchmark.mjs`: page hooks in `lib()` (`:128-213`, after `svg()` at `:187`), scenarios after `arcsDense` (`:315-317`), a `splitOpen(browser)` function beside `names(browser)` (`:347`), 5 gates before the size gate (`:438`), the ungated rows after `:424`.
- Create: `docs/genome-browser-benchmark-results-3f.json` (the frozen run).
- Test: none. The benchmark is the test. Vitest adds 0 tests in this task.

**Interfaces:**
- Consumes: Task 2 files in `.bench/browser/` (`links.bam`, `sa.bam`, `split.vcf.gz`, `links.chrom.sizes`, `links.json`). Task 10: `window.B.cross()` and the 3 joins gates. Task 14: `Cross.links`, `Cross.mate`, `Cross.split`, `Cross.linksCut` on `tv.cross` (R10). Task 4: `GenomeBrowser.openMate()`.
- Produces, 42 gates. The 5 new gates, in this order:
  - `split open, BND pair, call to both columns drawn, cold ms`: limit 300, pass also needs 2 loci and 2 drawn cells on every shown track.
  - `read links 2 regions, 500 links, pan p95 ms`: limit `lim`, pass also needs `links === 500`.
  - `read links 8 regions of 3 kb, 500 links, pan p95 ms`: limit `lim`, pass also needs `links === 500`.
  - `SA links at the cap, 2 regions, pan p95 ms`: limit `lim`, pass also needs `split === 500`.
  - `read links paint, 8 regions, added mean ms`: limit 1.5, value is the links-on mean minus the `mateLinks: false` mean, both from one run.
- Produces, ungated rows: first draw at 2 regions with links on and off; 2 alignment tracks with links; headless pan p95 of each new fixture; SVG export of 2 regions with 500 links.
- New page hooks: `window.B.openMate()` returns `{ms, loci}`. `window.B.pick(name)` returns the click point and ID of the first arc hit with an index `i` (`Cell.hits`, `pane.ts:22`).

- [ ] **Step 1: Check the base and the planting.** `grep -c '^gate(' scripts/genome-browser-benchmark.mjs` prints 37. `ls .bench/browser/{links.bam,sa.bam,split.vcf.gz,links.chrom.sizes,links.json}` lists 5 files. Then `samtools view .bench/browser/links.bam chrA:10001-20000 | awk '$7=="chrB"' | wc -l` and `samtools view .bench/browser/sa.bam chrA:10001-20000 | grep -c 'SA:Z:'` each print at least 500. A lower count stops the task, since the loci of R17.2 then miss the Task 2 planting. Report both counts.
- [ ] **Step 2: Write the hooks.**
  - `openMate()`: read `t0`, call `window.b.openMate()`, then wait for frames until every shown track holds 2 cells with `c.last === c.data`. Return `{ms: performance.now() - t0, loci: getLoci() as 'contig:start-end'}`. A wait past 120 s throws, as `settle` does (`:132-139`).
  - `pick(name)` and a `detailReady()` that waits up to 600 frames for a visible button with text `Open mate` inside `.ak-detail`.
  - R17.1: `splitOpen(browser)` opens 3 fresh contexts as `names()` does (`:348`), so each run starts with a cold page cache. Each opens `split.vcf.gz` (`arcs: 'on'`) plus `links.bam` at `chrA:10001-13000`, clicks the first arc hit with `page.mouse.click`, waits for `detailReady()`, then calls `openMate()`. The gate value is the median of the 3 `ms`. The report keeps all 3 (prototype: 86, 173, 90).
- [ ] **Step 3: Write the scenarios.** All run in `scenarios(page)`, so the headed and headless modes both run them (`:382`). Contig names `CA`, `CB` are the first 2 lines of `links.chrom.sizes`.
  - R17.2: the loci are those of the prototype case list. `links2` and `sa2`: `CA:10001-20000 CB:10001-20000`, pan `(0..)` bounds 5000 to 25000, step 6. `links8`: 8 columns of 3 kb from 10,001, alternating `CA` and `CB`, the pair `k` at `10001 + (k >> 1) * 3000`, bounds 8000 to 24000. They sit away from contig starts and pads.
  - Keys: `links2`, `links2off` (`mateLinks: false`), `links8`, `sa2`, `links2x` (2 tracks of `links.bam`, ids `a` and `b`), `linksSvg`, `splitPan` (`split.vcf.gz` arcs on, `CA:10001-13000 CB:10001-13000`, pan 8000 to 24000).
  - Each scenario opens, reads `window.B.cross()` once the open has settled, pans through `pan()` (`:234`), and stores `{cold, links, mate, split, pan}`. `links2x` stores `window.b.tracks.map(t => t.cross?.links ?? 0)`. `linksSvg` stores `window.B.svg()` (`:187`) and the links count.
  - R17.3: `linksPaint` opens `links8` with links on, runs `paint(50)` unmeasured, then `paint(300)` (`:191`). It destroys the browser, opens with `mateLinks: false`, and repeats. `paint` calls `update` on each track (`browser.ts:441`), so the figure holds the track draw.
- [ ] **Step 4: Write the 5 gates and the rows.** The gates use `gate(name, value, limit, ok)` (`:394`) in the order above, before the size gate. Rows use `row()` (`:417`): `first draw 2 regions, links on / off`, `2 alignment tracks with links`, `SVG export 2 regions, 500 links`, and one `headless pan p95, <fixture>` per fixture read from `report.headless` (R17.4: the 2 joins fixtures get a row only if Task 10 added none).
- [ ] **Step 5: Check the script.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --check scripts/genome-browser-benchmark.mjs` exits 0. `grep -c '^gate(' scripts/genome-browser-benchmark.mjs` prints 42.
- [ ] **Step 6: Run BENCH.** Read `sysctl -n vm.loadavg`. Start only at a 1-minute load of 16 or less. Run BENCH with `<task>` = `17`, in the background, and wait for the exit notice. Expected: `grep -c '^PASS' .bench/run-17.log` plus `grep -c '^FAIL' .bench/run-17.log` equals 42. `.bench/run-17.exit` holds 0 when all 42 pass, else 1, and the BENCH chain exits 0.
- [ ] **Step 7: Read the result.** Each `FAIL` goes through R15 and R16.
  - R15: when a pan gate failed and `loadAverages` shows a headed load above 8, wait for a load of 8 or less (until-loop, 30 minutes at most). Then run BENCH with `<task>` = `17b`. If the load stays above 8 for 30 minutes, start at a load of 16 or less. The second run decides, and Step 8 freezes it. The report holds both.
  - R16: a gate listed as a base failure in the Task 2 ledger (expected: `genotypes 1 region, 1,600 variants, 2,504 samples at 1 px, pan p95 ms`, 16.4 ms at base) does not stop the task. Its `pass: false` stays in the frozen file.
  - Any other `FAIL` stops the task (answer 9 a). Report the gate, value, limit and load, change no limit, and do not freeze.
  - R17.5: a new gate that fails with `links` or `split` below 500 is a planting fault, not a speed fault. Report it with the counts.
- [ ] **Step 8: Freeze.** Copy the deciding run, `.bench/run-17.json` or `.bench/run-17b.json` under R15, to `docs/genome-browser-benchmark-results-3f.json`. Then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node -e "const r=require('./docs/genome-browser-benchmark-results-3f.json');if(r.gates.length!==42||new Set(r.gates.map(g=>g.name)).size!==42)process.exit(1)"` exits 0, and the 4 `loadAverages` entries show a load of 16 or less. `git status --short docs` lists only `?? docs/genome-browser-benchmark-results-3f.json`.
- [ ] **Step 9: VERIFY.** SIZE does not apply: the task adds no import under `src/browser/`. Run VERIFY (`npm test && npm run check && npm run check:quality`, each with the Node prefix).
- [ ] **Step 10: Commit.**

```bash
git add scripts/genome-browser-benchmark.mjs docs/genome-browser-benchmark-results-3f.json
git commit -m "Add the split open, read link and SA link gates and freeze the 42-gate run"
```

The report lists:
- the 42 gate lines, each with value, limit and pass;
- both loads of any R15 pair;
- the 3 split-open times;
- `links`, `mate` and `split` of each scenario;
- each ungated row.

### Task 18: Similarity screen of the 3f files

**Files:**
- Modify: `docs/source-similarity-audit.md` (a `### Release 3f files (<date>)` section after the 3e section, which starts at `:188` and ends at `:206`, end of file; the shape of `:188-206`)
- Create: `docs/source-similarity-results-browser-3f.json` (the shape of `docs/source-similarity-results-browser-3e.json`: `date`, `method`, `local`, `corpora`; `method.files3f` and `in3fFiles` per corpus and mode)
- Modify: `package.json` `files` at `:20-23` (`docs/genome-browser-benchmark-results-3f.json` after `:21`, `docs/source-similarity-results-browser-3f.json` after `:23`)
- Test: `tests/docs-genome-browser.test.ts` (a copy of the 3e test at `:431-447`, inserted after `:447`)

**Interfaces:**
- Consumes: `src/browser/data/sa.ts` (Task 12); the 3f hunks of `src/browser/data/arcs.ts` (Task 3), `src/browser/draw/arcs.ts` (Tasks 6, 7), `src/browser/draw/links.ts` (Tasks 8, 14) and `src/browser/draw/alignment.ts` (Tasks 13, 14); `docs/genome-browser-benchmark-results-3f.json` (Task 17); `scripts/similarity-audit.mjs` (`:88` takes config and output path); `scripts/similarity-corpora-browser.json`; the 10 `revision` values of `docs/source-similarity-results-browser-3e.json`.
- Produces: `method.files3f` equal to `['src/browser/data/sa.ts','src/browser/draw/links.ts','src/browser/draw/arcs.ts','src/browser/draw/alignment.ts','src/browser/data/arcs.ts']` (R19); the 3f section; 2 `files` entries. No source change, so no SIZE step.
- Clean room: only `scripts/similarity-audit.mjs` reads `../audit-corpora`. No step opens, lists or searches that folder, and no step reads upstream text.

- [ ] **Step 1: Write the failing docs test.** Insert `it('records the release 3f files screening: 10 corpora, no byte-identical file, every 3f span named', ...)` after `:447`, copied from `:431-447` with 3e replaced by 3f. It asserts:
  - `cs` has 10 corpora and every `byteIdenticalFiles` is 0.
  - The doc holds `### Release 3f files` and `source-similarity-results-browser-3f.json`.
  - `r.method.files3f` equals the 5 paths above, in that order.
  - `rowOf` matches the 4 big rows (igv.js, jbrowse-components, cram-js, pileup.js) as `cell(matches, distinctLocalSpans)`, the other 6 corpora have 0 matches, and the bam-js row reads `['0','0']`.
  - Every `in3fFiles` span matches `/^src\/(browser\/data\/sa|browser\/draw\/links|browser\/draw\/arcs|browser\/draw\/alignment|browser\/data\/arcs)\.ts:/` and appears in the doc as `` `path:line` ``.
  - `package.json` `files` holds `docs/source-similarity-results-browser-3f.json` and `docs/genome-browser-benchmark-results-3f.json`.
  - The doc holds `(${r.local.files} files, ${r.local.tokens.toLocaleString('en-US')} tokens)`.
  - This task adds 1 vitest test.
- [ ] **Step 2: Run it.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts -t "3f files"`. Expected: FAIL with ENOENT on `docs/source-similarity-results-browser-3f.json`.
- [ ] **Step 3: Run the screen.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json .bench/similarity-3f.json`. Expected: 10 corpora print `exact` and `normalized` counts, then `Report: .bench/similarity-3f.json`.
- [ ] **Step 4: Check the revisions (answer 8 a).** Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node -e "const a=require('./.bench/similarity-3f.json').corpora,b=require('./docs/source-similarity-results-browser-3e.json').corpora;console.log(a.filter((c,i)=>c.name===b[i].name&&c.revision===b[i].revision).length)"`. Expected: `10`.
  - A lower count, or an ENOENT from Step 3 (a missing clone), stops the task. Report the corpus names and do not reclone. The controller asks the maintainer.
- [ ] **Step 5: Write the compact file.** Build `docs/source-similarity-results-browser-3f.json` from `.bench/similarity-3f.json` with a one-off `node -e`, since the repo has no script for it.
  - Per corpus keep `name`, `url`, `revision`, `sourceDirs`, `files`, `tokens`. Set `byteIdenticalFiles` to the array length.
  - Per mode set `matches`, `longest` (first match's `tokens`, else 0) and `distinctLocalSpans`. In `in3fFiles` list `{span:'<path>:<startLine>-<endLine>',tokens}` for each match whose `local.path` is one of the 5 files.
  - Set `method.scope` to `all of src/ against each corpus, at commit <git rev-parse --short HEAD> of feat/genome-browser-r3f; local side only` and `local` to `{files,tokens}`. Drop `inventory`.
  - R18.1: `distinctLocalSpans` counts distinct `<path>:<startLine>-<endLine>` strings. No script writes the 3e figure, so Step 6 compares the new counts with the 3e table.
  - R18.2: `in3fFiles` lists every span in the 5 files, whole-file as the screen compares. Each bullet says if the span sits in a 3f hunk (`git diff c94c538 -- <file>`) or in code of an earlier release.
- [ ] **Step 6: Review the spans.** Read only the local side of each `in3fFiles` span, in the 5 files. A span that copies code is a finding: stop and report path, line, token count and corpus. Do not open upstream files.
- [ ] **Step 7: Write the section** after `:206`, in the shape of `:188-206`:
  - Intro: the date, the tree commit of `feat/genome-browser-r3f`, the answer 8 a clones at the 3e revisions, only the script read them, nobody opened the upstream files.
  - Local side: `(<files> files, <tokens> tokens)`. Name the 5 files, with `src/browser/draw/arcs.ts`, `src/browser/draw/alignment.ts` and `src/browser/data/arcs.ts` as 3f hunks of files the screen compares whole.
  - The 4-row table and the last row `bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0`, with counts from the compact file.
  - One paragraph: no byte-identical file, spans in 3f files, and the change against the 3e run (252 files, 212,085 tokens; exact 21 in 14 spans; normalized 48, 84, 36, 41).
  - One bullet per `in3fFiles` span, as `` - `src/...:L`, N tokens, normalized, against <corpus>: `` plus the code and its cause, as `:204` does. If there is none, write `no bullet is owed` as the 3d section does.
  - The link line to `source-similarity-results-browser-3f.json` and the line that the clones are deleted after the final review (answer 8 a).
- [ ] **Step 8: Add the 2 `files` entries** to `package.json` as in Files.
- [ ] **Step 9: Run to pass.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts -t "3f files"`. Expected: PASS. Then VERIFY (`npm test && npm run check && npm run check:quality`, Node prefix). Expected: all pass.
- [ ] **Step 10: Commit.**

```bash
git add docs/source-similarity-audit.md docs/source-similarity-results-browser-3f.json package.json tests/docs-genome-browser.test.ts
git commit -m "Record the similarity screen of the release 3f files"
```

### Task 19: Privacy tests of the 3f channels

Lane C, Run 3. This task adds 12 vitest tests: 10 in the new file, 1 in `tests/browser-session.test.ts`, 1 in the same file's share panel block (R19.1). It adds no import under `src/browser/`, so it has no SIZE step. A leak found here is a bug of an earlier task. The fix goes in this task as its own commit, named after the commit it repairs.

**Files:**
- Create: `tests/browser-privacy-3f.test.ts` (model: `tests/browser-genotypes-privacy.test.ts:1-94`, same `mk`, `ptr`, `key`, `until`, `chan` pattern)
- Modify: `tests/browser-session.test.ts`: the round trip after the `goTo with 2 names` test (the test spans `:216-222`, and its describe `:176-223`); the share link test after `:383` (block `dialogs` from `:314`, helper `dialog` at `:315`)
- Test: the 3 files above

**Interfaces:**
- Consumes: Task 1 `tests/fixtures/browser/split/{reads.bam,bnd.vcf.gz,planted.json}` (`sentinels`, `bnd[].id`, `bnd[].mate`, `windows[]`). Task 4 `GenomeBrowser.openMate(): void`. Task 5 button `Open mate`. Task 8 `TrackView.cross?: Cross` (`joins`). Task 11 `TrackConfig.mateLinks`. Tasks 12 to 15 `sa`, read links, `exportSvg()`.
- Produces: `tests/browser-privacy-3f.test.ts` with `run(hash: boolean): Promise<Seen>`, 10 tests.

- [ ] **Step 0: Check the inputs exist.** Run `git diff --stat c94c538 HEAD -- tests/fixtures/browser/split | tail -1` and `grep -c "openMate\|mateLinks" src/browser/browser.ts src/browser/config.ts`. Expected: split fixtures listed, every count 1 or more. A zero stops the task.

- [ ] **Step 1: Write `tests/browser-privacy-3f.test.ts`.** Copy the header, `beforeEach`, `ctx`, `frame`, `until`, `ptr`, `key` and `mk` of `browser-genotypes-privacy.test.ts:1-39`. Change the fetch stub to serve `H+'split/'+n` from `readdirSync(dir+'split')`. Add `history.replaceState(null,'',location.pathname+location.search)` to `afterEach`. Then:

```ts
const P=JSON.parse(readFileSync(dir+'split/planted.json','utf8')) as {sentinels:string[];bnd:{id:string;mate:string}[];windows:{file:string;locus:string;ids:string[]}[]};
const ID=P.bnd[0].id,IDS=P.bnd.flatMap(x=>[x.id,x.mate]),WIN=P.windows.find(w=>w.file==='bnd.vcf.gz'&&w.ids.includes(ID))!;
const recs=(t:TrackView)=>(t.cells[0].last as {records:{id:string}[]}).records;
interface Seen{state:string[];loci:string[];errors:string[];select:string[];live:string[];console:number;session:string;current:string;href:string;hash:string;svg:string;joins:number;loaded:boolean}
```

  `run(hash)` does, in order:
  1. Spy on the 6 console methods (`log`, `info`, `warn`, `error`, `debug`, `trace`) with silent mocks.
  2. Mount `Reads` (`split/reads.bam`), then `SV` (`split/bnd.vcf.gz`), at `WIN.locus` with `assembly:{}` and `hash`.
  3. Record each `state`, `loci`, `error` (message and fix) and `select` event as text. A `MutationObserver` records each non-empty `[aria-live]` text.
  4. Wait until `SV` holds record `ID` and its arcs. Click its hit with `ptr` down and up, then await `panelLoaded()` and the `Open mate` button.
  5. Click `Open mate`, then wait for 2 loci and `sv.cross.joins` above 0.
  6. Press `]` and `[` on `SV` and click `Open mate` again. The mate is shown, so `splitShown` reaches the live region and the status line.
  7. Set `mateLinks:false` on `Reads` through `setOptions`, await a frame, then set it back to `undefined`.
  8. Store `exportSvg()`, run `exportPng({ratio:1})` and wait 250 ms.
  9. Store `exportSession()`, `getState()`, the decoded `location.href`, `location.hash`, `sv.cross.joins` and whether `Reads` loaded alignment data.
  10. Close to 1 region with `setLoci`, wait 250 ms, and store the console call count.

  Add `toBlob` and `clientWidth` spies as in `browser-genotypes-privacy.test.ts:25-26`. `In` is `{tracks:TrackView[];panes:Pane[];box(p:Pane):{left:number};setOptions(tv:TrackView,p:object):void}`.
  - R19.2: no `assembly.sequence` or `chromSizes`. `assembly:{}` takes the contigs from the first track's header (`src/browser/assembly.ts:40-45`), so `Reads` stays first.
  - R19.3: the script selects a variant and never a read. A read pick names the read in the live region today (`items.ts:26`, `browser.ts:698`), which 3f leaves alone.
  - R19.5: the menu check goes through `setOptions` (`browser.ts:612`), which the menu calls at `:629`. The DOM click is Task 11's test.

- [ ] **Step 2: Write the 10 tests.**

```ts
const SENT=/ZZ_READ_/,chan:[string,(s:Seen)=>string][]=[['exportSession()',s=>s.session],['any state or loci payload',s=>s.state.join('\n')+s.loci.join('\n')+s.current+s.href],
  ['any error event, message or fix',s=>s.errors.join('\n')],['the select item',s=>s.select.join('\n')],['the live region or the status line',s=>s.live.join('\n')],['the SVG',s=>s.svg]];
describe('no read name or variant ID of the split view leaves a track',()=>{
  for(const [n,pick] of chan)it(`no ZZ_READ_ in ${n}`,async()=>{const s=await run(false);expect(pick(s)).not.toMatch(SENT);});
```
  Then 4 more tests:
  - `'no variant ID of bnd.vcf.gz in exportSession(), state, loci or error payloads'`: for each of `IDS`, `session+state+loci+current+errors` does not contain it. The `select` item and the live text are left out, since both name the ID by design (spec:364-385).
  - `'zero calls under spies on every console method'`: `(await run(false)).console` is 0.
  - `'the mate locus enters the hash only under hash:true'`: `off=await run(false)`, `on=await run(true)`. `off.hash` is `''`, `off.href` lacks `gb=`, and `JSON.parse(off.current).locus.split(' ')` has length 2. `readHash(on.hash)!.locus` equals `JSON.parse(on.current).locus`, and its second token starts with `chrB:`.
  - `'reaches every channel, so a clean result is not an empty one'`: `state.length` above 1, `loci` holds a 2-region payload, `select.length` above 0, `s.joins` above 0, `s.loaded` true, `live` has an entry matching `/^Opened region 2 of 2, /` and a later `splitShown` text. `gunzipSync(raw('split/reads.bam'))` contains each of `P.sentinels` (R19.4: this proves the names reach the batch, so the scans are not empty).

- [ ] **Step 3: Run it.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-privacy-3f.test.ts`. Expected: 10 pass at once, since these tests guard earlier tasks. A failure names the channel. Fix its source in this task and commit it first as `Fix <channel> leak from <earlier commit subject>`. A fix under `src/browser/` triggers R20, so Task 20 runs BENCH again. After such a fix, run SIZE and CLOSURE.

- [ ] **Step 4: Write the session round trip** in `tests/browser-session.test.ts`. Name: `'a split view round trips through getState and setState'`. It registers `files['split/'+n]='split/'+n` for `readdirSync(dir+'split')`. It opens `Reads` and `SV` as `const a=await mk({tracks,assembly:{},locus:WIN.locus})`, then calls `a.b.setLoci([WIN.locus,'chrB:5001-6000'])` (R19.6: the token needs no click; Task 4 owns the click). It sets `mateLinks:false` on the reads track through `setState`. Assertions:
  - `getState().locus.split(' ')` has length 2.
  - `JSON.stringify(getState())` holds `"mateLinks":false` once.
  - `readHash(writeHash(s,''))` equals `s`.
  - `mk(a.b.exportSession())` gives `getState()` equal to `s` and 2 loci.
  - After the key is removed by `setState`, no `mateLinks` text remains, and none of `P.sentinels` or `IDS` is in `exportSession()`.

- [ ] **Step 5: Write the share link test** in `tests/browser-session.test.ts`, name `'the share link holds the mate locus token and the Never list stays'`. R19.1: the frame names `tests/mask-exports-links.test.ts`, but that file tests the MSA viewer (`createViewer`, `:3`). The Never pin of the genome browser sits at `tests/browser-session.test.ts:378`, so the test goes there. It opens a `hash:true` split view as in Step 4 and clicks `Share`. Assertions:
  - `readHash(link.value.slice(link.value.indexOf('#')))!.locus.split(' ')` has length 2, and `decodeURIComponent(link.value)` contains `chrB:5,001-6,000`.
  - `lists[1].children` text equals `['Track URLs','File names','Sample columns of VCF files','Sample names, the sample filter, the sort and the row position']`.
  - `lists[0].children` text equals the 5 entries pinned at `:378`.
  - `d.textContent` holds none of `P.sentinels`, `IDS` or `split/`.

- [ ] **Step 6: Run both files.** `npx vitest run tests/browser-session.test.ts tests/browser-privacy-3f.test.ts` with the Node prefix. Expected: all pass, and `tests/browser-session.test.ts` gains 2 tests.

- [ ] **Step 7: VERIFY.** `npm test && npm run check && npm run check:quality`, each with the Node prefix. Expected: exit 0 for each.

- [ ] **Step 8: Commit.** `git add tests/browser-privacy-3f.test.ts tests/browser-session.test.ts` and any fixed source file by name. Message: `Test that no read name or variant ID reaches a saved or emitted channel of the split view`.

### Task 20: Docs, size rows and all gates

**Files:**
- Modify: `docs/reference/genome-browser.md` (`:161` SVs and BEDPE gains joins and their Arcs rules; `:188` the indexed BEDPE join from anchor 1; new `### Options of release 3f` after the 3e options part at `:275`, before `### Alignment rules` at `:286`; `:312` Limits gains `LINK_MAX` 500, `SA_MAX` 4,096, the mate window of 1,000 bp and the 500 joins; `:341` Regions side by side gains `Open mate`, the window, the 7 refusals and `openMate()`; `:551` Session and sharing gains `mateLinks` as the 35th key)
- Modify: `docs/reference/genome-browser-guide.md` (a split-view `json config` block in `## Regions side by side` at `:483`)
- Modify: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (`:16`, `:115` and `:121`, `:590`, `:593`, `:607`, `:611`, `:616`, `:624`, `:633`, `:772`, `:776`, `:807`)
- Modify: `docs/performance.md` (`### Release 3f gates` after `### Prep for 3f size rows` at `:388`, before `## Synteny atlas` at `:415`)
- Modify: `CHANGELOG.md` (inside the one `### Added: @nuin/genome-browser` at `:31`, under `## Unreleased` at `:29`)
- Modify: `CLAUDE.md` (`:48`, the genome browser paragraph)
- Modify: `packages/genome-browser/size-budget.json` (all 16 rows)
- Modify: `tests/docs-genome-browser.test.ts` (new `describe('genome browser release 3f docs')` after `:656`-`:675`; in the prep test at `:659`, drop `expect(n(c[3]),e).toBe(budget[e]);` only)
- Modify: `tests/docs-genome-browser-guide.test.ts` (`bytes` at `:135`; one new `it` after `:132`)
- Test: the 2 files above, then every gate of Step 8.

**Interfaces:**
- Consumes: `line`, `saCut`, `splitContig`, `splitFull`, `splitLong`, `splitNarrow`, `splitNone`, `splitShown`, `splitSingle` (`src/browser/msg.ts`, Tasks 4 and 12); the frozen `docs/genome-browser-benchmark-results-3f.json` (`gates: {name: string; value: number; limit: number; pass: boolean}[]`, 42 entries, Task 17); `size-budget.json`, `size-caps.json`; the fixtures `tests/fixtures/browser/split/` (Task 1); the answer to question 1.
- Produces: no code export. Docs, 16 size rows and the PR body figures (Step 9). Adds 9 vitest tests: 8 in `tests/docs-genome-browser.test.ts`, 1 in `tests/docs-genome-browser-guide.test.ts`.

- [ ] **Step 1: Pin the head.** `git status --short` prints nothing. `git log --oneline c94c538..HEAD` shows the commits of Tasks 1 to 19. Run `npm test` with the Node prefix and write its pass count into the report. Find the freeze commit `F` with `git log -1 --format=%h -- docs/genome-browser-benchmark-results-3f.json`.
- [ ] **Step 2: Write the failing tests.** In `tests/docs-genome-browser.test.ts`, import `{line,saCut,splitContig,splitFull,splitLong,splitNarrow,splitNone,splitShown,splitSingle}` from `'../src/browser/msg'`. Open `describe('genome browser release 3f docs')` with `ref`, `ui`, `perf`, `md` and `n` (as in the 3e block at `:556`). Add 8 tests:
  1. `'the reference names Open mate, openMate(), the window, the 7 refusals, joins, mateLinks, the cap and the 2 notes'`. `const M=[splitNone(),splitFull(8),splitSingle('bnd1'),splitContig('chrZ'),splitShown('bnd1',1,2,'chrA:9,501-10,500'),splitNarrow(3,250),splitLong(8,2500)]`; `at=M.map(m=>ref.indexOf(line(m)))`; assert each `at` is above 0 and equals its ascending sort (the spec's check order). Contain: `` `Open mate` ``, `` `openMate()` ``, `1,000 bp`, `max(500, u + 100)`, `Open mate is off at 8 regions, the most the browser shows.`, `Opened region 2 of 2`, `` `mateLinks` ``, `Link reads across regions`, `` `LINK_MAX` ``, `` `SA_MAX` ``, `500 joins`, `joins not drawn: 500 draw per track`, `read links not drawn: 500 draw per track`, `line(saCut('chrA:1-20,000'))`, `` `Open mate` `` inside the `## Regions side by side` slice, and `mateLinks` in the Session slice.
  2. `'the options row of mateLinks quotes checkConfig'`: slice from `### Options of release 3f`; one row for `mateLinks` with 6 cells; `checkConfig(T({url:'x.bam',mateLinks:'x'}))[0].message` and `` `mateLinks: false` `` sit in it.
  3. `'the UI spec holds the menu row marked at 2 or more regions and the --ak-muted use'`: the line starting `| Alignment |` holds `Link reads across regions` and `at 2 or more regions`; the line starting `` | `--ak-muted` | `` holds `read links`; the file holds `Open mate`, `Split read links from`, `, linked to region`, and the 7 lines `line(m)` of test 1.
  4. `'--ak-muted stands at 3:1 or more on bg, panel and the 20 read bodies per theme, from src/browser/style.css'`: copy `get`, `lum`, `num` and `mix` from `:247-250`. Per theme, for the 20 bodies and `panel`, `num(muted,body)` is at least 3. Per theme, each of `--ak-var-bnd`, `-del`, `-ins` and `-sv` stands at 3 or more on bg and panel. The UI line starting `Read links draw in \`--ak-muted\`` holds, per theme, `read-fwd`, `read-rev` and `strand-rev` ratios and `least X on <body>` (light 4.58, 4.55, 3.68; dark 6.47, 6.58, 4.92, computed, not typed).
  5. `'performance.md gives <pass> of 42 from the frozen file and names each failed gate with its base figure'`. It reads `res` from `docs/genome-browser-benchmark-results-3f.json`.
     - `res.gates` has 42 entries, and the `### Release 3f gates` section holds `${pass} of 42`.
     - Each of the 8 new gates (Tasks 10 and 17) has a row starting `| <full name>`. Its limit, measured value and `met` or `not met` equal the file, to the decimals of the cell.
     - Each gate with `pass` false holds `base <figure>` and its value.
     - The section holds `Rows with no gate`, `first draw at 2 regions`, `2 alignment tracks with links`, `headless pan p95` and `SVG export of 2 regions with 500 links`.
     - `package.json` `files` holds the 3f results file.
  6. `'each row of size-budget.json holds its measured size and is at most its cap'`: for each of the 16 keys, the 3f size row (`Entry | Cap | Row | Size | Room | Size at c94c538 | Change`) has `Row` equal to the budget, `Size` at most `Row`, `Row` at most the cap, `Room = Row - Size`, `Change = Size - Size at c94c538`, `Size at c94c538` equal to the prep row's `Size`; `Row` is `1024 x (floor(Size/1024) + 1)`, or 95,232 above 94,208, except `style.css` and `genome-browser.global.js`; the worker row is at most 41,984.
  7. `'Unreleased names openMate, mateLinks and the 8 Msgs under one Added heading and passes BAN'`: names `openMate`, `mateLinks`, `splitFull`, `splitSingle`, `splitContig`, `splitShown`, `splitNone`, `splitNarrow`, `splitLong`, `saCut`; one `### Added: \`@nuin/genome-browser\``; `not.toMatch(BAN)`.
  8. `'CLAUDE.md names draw/links.ts, data/sa.ts and mateLinks, and its import count equals the source'`: count files under `src/formats` and `src/browser` (recursive `readdirSync`) matching `/from '(\.\.\/)+genome\//`; `md` holds `` `draw/links.ts` ``, `` `data/sa.ts` ``, `` `mateLinks` `` and `${count} files in \`src/formats/\` and \`src/browser/\` import`.
  In `tests/docs-genome-browser-guide.test.ts`, add `'shows a split-view example inside Regions side by side'`: the `json config` fences of that section include one with `split-svs.vcf.gz`, `split-reads.bam` and a `locus` of 2 tokens on `chrA` and `chrB`.
- [ ] **Step 3: Run them.** `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts`. Expected: the 9 new tests fail (missing strings and section); the prep test still passes.
- [ ] **Step 4: Measure the head.** Run SIZE (Global Constraints). The stop rules apply (entry above 95,232 or worker above 41,984 stops; above 94,208 or 40,960 goes in the report). The output is the `Size` column of Step 6.
- [ ] **Step 5: Write the docs.** Quote texts from the source, not from memory: each Msg row is `line(m)` of Test 1's sample call. The UI spec rows are listed in the Files line. The new UI line `Read links draw in \`--ak-muted\`` goes under the table at `:121`. The guide block copies the shape of the SV block in `## Write the config`. It lists tracks `split-reads.bam`, then `split-svs.vcf.gz`, at `locus: 'chrA:4,501-5,500 chrB:11,501-12,500'` with no assembly. The BAM header then gives the contigs. In `bytes` the guide test maps `split-reads.bam` and its `.bai` to `FX+'split/reads.bam'` and its `.bai`. It maps `split-svs.vcf.gz` and its `.tbi` to `FX+'split/bnd.vcf.gz'` and its `.tbi`, as `sample-b.bam` maps at `:140`. Guide sentences stay at 30 words or fewer, with no `, not` and no word of BAN. The CHANGELOG lines name each API and Msg once. In `CLAUDE.md:48`, add `draw/links.ts` (the only module that imports `joins`, `drawJoins` and `mateLinks`), `data/sa.ts` (`parseSa`, imported by `host.ts` alone), `mateLinks`, and the count from `grep -rlE "from '(\.\./)+genome/" src/formats src/browser | wc -l` (15 since Task 13, which wrote that figure).
- [ ] **Step 6: Write the 3f performance section and the rows.** `### Release 3f gates` holds, in order:
  - the run date, machine, Node 22.14.0 and the 1-minute loads of the frozen run;
  - `<pass> of 42`, with the 8 new gates in a `| Gate | Limit | Measured | Result |` table keyed by full gate name;
  - each failed gate in a sentence with `base <figure>`. The genotype 1 px gate read 16.4 ms at c94c538 against 16; add the answer to question 1;
  - the base figures and loads of `gt1` and `arcs8` from Task 2;
  - `Rows with no gate`, with Task 17's 4 rows and their values;
  - the size table and one paragraph of the change against c94c538. `element.js` moves from 85,640 and the worker from 37,127. Compare both with the spec's estimates of 88,194 to 90,451 and 37,418 to 37,472.
  Write `size-budget.json` with the formula of Test 6. Relax the prep test as the Files line says.
- [ ] **Step 7: Run the docs tests.** Same command as Step 3. Expected: PASS, 9 new tests green, prep test green.
- [ ] **Step 8: Run every gate**, each with the Node prefix: `npm test && npm run check && npm run check:quality && npm run test:coverage` (floors 90 / 85 / 90 / 95); `AK_PORT=4196 npm run test:browser`; `npm run check:size && npm run check:package && npm run check:datasets && npm run sync:tokens -- --check && npm run build:demo`; `git diff c94c538 --stat -- src/genome src/tokens.json src/style.css` prints nothing. Then CLOSURE (Global Constraints). R20: `git diff --quiet "$F" HEAD -- src/browser`. A nonzero exit runs BENCH with `<task>` set to `20`, at a load of 16 or less. Then `cp .bench/run-20.json docs/genome-browser-benchmark-results-3f.json`, and Steps 6 and 7 repeat with the new figures.
- [ ] **Step 9: Write the PR body figures** into the report: base SHA c94c538; vitest pass count at the base (Task 1 ledger) and at the head; gates as `<pass> of 42` with each base failure and its answer; the 16 size rows against the base; the questions still open. It also notes 2 spec corrections. Spec:259 and :448 now read `crossPlan` plus `crossPass` (R8). The share-link test sits in `tests/browser-session.test.ts`, not `tests/mask-exports-links.test.ts` (R19.1, spec:374).
- [ ] **Step 10: Commit.**

```bash
git add docs/reference/genome-browser.md docs/reference/genome-browser-guide.md docs/superpowers/specs/2026-12-06-genome-browser-ui.md docs/performance.md docs/genome-browser-benchmark-results-3f.json CHANGELOG.md CLAUDE.md packages/genome-browser/size-budget.json tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts
git commit -m "Document release 3f, record its gates and size rows, and raise the rows to the measured sizes"
```

### Final: whole-branch review (Opus)

- The reviewer reads the spec, this plan and `git diff <base>...HEAD`. It checks the 5 Review Focus lines, the spec's Acceptance gates and the privacy channel table.
- It also checks the clean-room rule, CLOSURE, the 1-region rule, the stop rules and the report lines.
- It confirms `git diff c94c538 -- src/genome src/tokens.json src/style.css src/formats src/browser/jbrowse.ts src/browser-cli` is empty.
- The PR body names the base SHA, the vitest count at base and head, and the size rows against the base.
- The PR body gives the gates as `<pass> of 42`. Each base failure carries its base and head figures and the answer to question 1.
- After the review is clean, the controller asks the user to delete the clone folder by hand (answer 8, R19). No agent runs that delete.
- Then the controller checks that `git rev-parse --abbrev-ref HEAD` prints `feat/genome-browser-r3f`. It pushes, opens the PR, waits for CI and reports the result (spec:546).

## Spec coverage

| Spec section | Tasks |
|---|---|
| Config and API shapes | 4 (`openMate`), 7 (`DrawOpts.links`), 9 (`Figure.active`), 11 (`mateLinks`), 12 (`AlignmentData.sa`), 13 (`Drawn.rg`) |
| Opening the mate | 3 (end and window), 4 (refusals, placement, live text), 5 (focus) |
| Data flow | 6 (joins index), 12 (worker side, payload), 13 (read-link index) |
| Joins | 6, 7, 8, 10 (gates and fallback) |
| Read links | 13, 14 |
| Drawing | 7 (joins), 8 (pass after the loop), 14 (read links) |
| Pointer readout and hits | 7 (join boxes), 14 (no hits for read links) |
| Legend | 7 (class keys), 8 (joins note), 14 (2 keys, read-link note, `'dash'` swatch) |
| Detail panel | 5 |
| Track menu | 11 |
| Keyboard and screen reader | 4 (success text), 5 (Tab, refusal line), 8 (`say` tail) |
| Tokens and contrast | 14 (`--ak-muted` links), 20 (contrast docs test, UI spec rows) |
| Messages | 4 (7 split Msgs), 12 (`saCut`) |
| Limits | 3 (mate window), 4 (`PANES_MAX`, `need`, `MAXTEXT`), 6 (`ARC_MAX`, `DENSITY_ABOVE`), 12 (`SA_MAX`), 13 (`LINK_MAX`) |
| Session and leak channels | 11 (`STATE_KEYS`, `BOOL`), 19 (every channel) |
| Export | 9 (joins, `Figure.active`), 15 (read links) |
| JBrowse import | none: no change; `src/browser/jbrowse.ts` stays unedited (Global Constraints, final check) |
| CLI check | none: no change; `src/browser-cli/` stays unedited (Global Constraints, final check) |
| Fetch gate | none: no change; no new fetch target (Global Constraints) |
| Risks and conflicts carried from the recon | 2 and 10 (risks 2, 10, 11), 8 (risks 3, 12), 12 (risk 8), 17 (risks 9, 11), CLOSURE (risks 3, 5); conflicts in 4 (placement), 6 (indexed BEDPE), 7 (per-end boxes), 11 (option name), 14 (link color) |
| Interfaces for 3g to 3h | 8 (`crossPass`), 12 (`AlignmentData.sa`), 13 (`Drawn.rg`, the per-data index) |
| Files and hunks | every task's Files list |
| Docs to update | 18 (similarity section), 20 (the rest) |
| Fixtures | 1 (split), 2 (bench mode `links`) |
| Tests | 1, 3 to 9, 11 to 16, 19, 20 |
| Acceptance gates | 10, 17, 20, final |
