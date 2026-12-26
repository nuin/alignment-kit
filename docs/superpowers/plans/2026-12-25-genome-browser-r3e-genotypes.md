# Genome browser release 3e implementation plan: sample genotypes in the variant track

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `genotypes: true` on a VCF `variant` track draws one row per sample under the marks strip, one cell per call at its genomic position, colored by 6 call classes, with rows that scroll, sort and filter in memory, a pointer readout, keyboard and touch reach, and no sample name in any saved or emitted channel.

**Architecture:** one branch `feat/genome-browser-r3e`, Tasks 1 to 19 in order. `src/formats/gt.ts` (worker side only) decodes GT into one byte per cell inside `gtWindow`, which reads the reader's private `TabixFile` through a module `WeakMap` and drops each line's sample text after decoding it. `VariantData.gt` carries the cells to the main thread by transfer. `src/browser/data/gtorder.ts` holds the row model (order, filter, row height, offset) and `src/browser/draw/genotypes.ts` the write-once fill (`fillCells`, one `Painter.pixels` call per draw), the marks and the readout from the fill's candidate lists. Sample names, the filter, the sort, the offset and the cursor live in `TrackView` memory fields and never in `tv.options`.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node, `worker: false`), Playwright (Chromium, WebKit), the headed Chromium benchmark, bash with bgzip, tabix and bcftools for fixtures. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-25-genome-browser-r3e-genotypes-design.md` (approved 2026-12-25; the 7 maintainer answers of 2026-12-25 are recorded in it and bind). The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` and the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` also bind. Prototype: clean commit `822a552` on branch `scratch/r3e-proto` (worktree `/Users/nuin/Projects/alignment-kit-r3e-proto`, read only). Tasks may read `git diff 1355a65 822a552 -- src` for reference. The build writes its own code and tests, and nothing of `2ef660f` (the scratch hooks) reaches the branch. Where this plan and the spec differ, the Plan rulings say why.

## Global Constraints

- Branch `feat/genome-browser-r3e` in its own worktree, cut from `origin/master` (`1355a65`, or the merge of PR #72, which adds docs only). The controller records the base SHA in the ledger. Implementers never rebase, merge or push. The PR carries no plan or spec commit: implementers read this plan and the spec by absolute path from `/Users/nuin/Projects/alignment-kit-r3e`.
- Line numbers are at `1355a65`. After a task edits a file, later tasks find code by name.
- Every `node`, `npm` or `npx` command runs as `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH <cmd>`. The default `node` is 26.15.0 and prints other gzip sizes.
- `AK_PORT=4193` for Playwright, the dev server and the benchmark. A benchmark run never overlaps another benchmark on the machine.
- VERIFY, the end of every task: `npm test && npm run check && npm run check:quality`, each with the Node prefix. A task fixes the tests its change breaks, in the same task.
- SIZE command, run by each task that adds code to an entry, the worker or a lazy chunk, and after every commit that adds an import under `src/browser/`:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r,readdirSync} from 'node:fs';const D='packages/genome-browser/dist/';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r(D+p),()=>readdirSync(D)))console.log(x.entry,x.gzip)"
```

- CLOSURE check, run with SIZE from Task 5 on: `grep -l decodeGT packages/genome-browser/dist/*.js` prints `browser-worker.js` and one `host-*.js` file only. An entry file in the list means an entry-side module imports `gt.ts` by value: undo the import. `import type` from `gt.ts` is allowed. In the prototype one such import moved `element.js` by +799.
- Baseline at `1355a65` under Node 22.14.0 (gzip 9 of the static closure): `element.js` 84,304, `index.js` 82,918, `react.js` 83,989, `svelte.js` 83,789, `vue.js` 84,133, `browser-worker.js` 38,068, `formats.js` 23,608, `jbrowse.js` 6,854, `cli.js` 29,038, `genome-browser.global.js` 155,803, `style.css` 6,498, `selector-*.js` 5,302, `menu-*.js` 5,283, `dialogs-*.js` 3,969, `detail-*.js` 3,821, `host-*.js` 14,768. Task 1 Step 0 measures them again at the branch base, and the measured base replaces this list in the ledger. Each task report lists the SIZE figures after the task.
- Stop rules (spec, Constraints): an entry above 95,232 or `browser-worker.js` above 41,984 stops the task; report the rows to the controller, who asks the maintainer. An entry above 94,208 or a worker above 40,960 is reported to the maintainer, and the build goes on. The spec's estimate after 3e: `element.js` 87,537 (L) to 90,077 (H), worker 39,018 to 39,199. A task whose `element.js` passes 90,077 says so in its report and goes on.
- `packages/genome-browser/size-budget.json`, `docs/performance.md`, `CHANGELOG.md`, `CLAUDE.md` and `docs/genome-browser-benchmark-results*.json` are edited only in Tasks 16 to 19. Before Task 19, `npm run check:size` fails once an entry passes its row (`element.js` row 84,992); that is expected.
- Caps: only the maintainer edits `packages/genome-browser/size-caps.json` and the caps in `scripts/check-size.mjs`.
- Not edited: `src/genome/`, `src/tokens.json`, `src/style.css`, `tests/tokens.test.ts`. `git diff <base> -- src/genome src/tokens.json src/style.css` stays empty, and genome-canvas `genome-worker.js` keeps its base size.
- Zero runtime dependencies. No new fetch target: data are the URLs or `File`s the caller passes, with their index files. Genotype tracks fetch as VCF tracks do, with no per-origin gate.
- Privacy: sample names, the filter text, the sort, the row offset, the row cursor and the selected sample live in `TrackView` memory fields (`gtRow`, `gtCursor`, `gtOrder`, `gtSort`, `gtFilter`). They never go in `tv.options`, `STATE_KEYS`, the hash, the share link, `stateText`, the session file, an event, a `Msg`, a legend note text outside the DOM, `DrawOpts` (names) or the console. The one exception: a figure draws the rows in the shown order from the shown offset, as pixels, with no labels; the order as sample indexes travels in the private `Figure` track entry only.
- No color, label, sort or threshold means more than the call class. `FT`, `GQ`, `DP` and every other FORMAT key never change a class or a color. No cell dims or hides by FILTER. Nothing names pathogenicity, pass or fail. `tests/browser-ui.test.ts` keeps asserting no `pathogenic|benign` in the detail panel.
- Clean room: never open igv.js, JBrowse, `@gmod`, htslib, htscodecs, bcftools or pysam source. Allowed: the VCF 4.3, 4.4 and 4.5 specifications and the JBrowse 2 public config docs. `bcftools query` may run on fixtures to make expected values. No agent opens, lists or searches `/Users/nuin/Projects/audit-corpora`; only `scripts/similarity-audit.mjs` reads it (Task 17).
- A VCF track without `genotypes: true`: same DOM, pixels, events, fetches and state as the base at 1 region. `tests/fixtures/browser/one-region.json` stays byte for byte. These pass unchanged: `tests/browser-one-region.test.ts`, `browser-draw.test.ts:139-167` and `:556-630`, `browser-data.test.ts:360-361`, `browser-config.test.ts:220-221`, `browser-size.test.ts:77-89`, `browser-session.test.ts:249-251`, `browser-ui.test.ts:127`, and `genome-browser.spec.ts:108-111` and `:140`. `tests/browser-session.test.ts` and `tests/messages.test.ts` take one line each for the new keys and Msgs; `genome-browser.spec.ts:58` changes for the demo file (Task 15).
- Every new message is a `Msg` (`{what,cause,fix}`) in `src/browser/msg.ts`, listed in `MSG` (`src/browser/msgs.ts:3`), with a sample in `BRO` (`tests/messages.test.ts:15`). Messages, notes and docs pass `BAD` (`tests/messages.test.ts:16`) and hold no em or en dash. Commit messages name no AI tool or model.
- Source style of `src/`: dense, short names, many statements per line, few comments, DOM classes as whole string literals, state in attributes. Knip (`npm run check:quality`) flags an export no module or test imports; it must list no unused `GT_*` name (the prototype left 8). Names that only 3f to 3h will import carry `/** @public */`, as `IdxBlock` does (`src/browser/names-index.ts:6`).
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Sonnet implements and reviews each task; Opus reviews the whole branch. Each Workflow run holds at most 8 concurrent agents and 40 in total.
- There is no version bump. Changelog lines go under `## Unreleased`.

## Review Focus

Failures the spec implies and its own test list does not exercise. Each line has its test in the owning task.

1. A plain unindexed `gt/gt.vcf` and the bgzipped `gt/gt.vcf.gz` with `.tbi` give the same cells, since `gtWindow` reads `TabixFile.lines` on both routes. Test: Task 5.
2. A filter that matches no sample: 0 listed rows, offset and cursor at 0, the note `No sample name holds "<text>"`, and the wheel and Up/Down pass to the page without a throw. Tests: Task 6 (order), Task 11 (input).
3. A track whose height changes under a scrolled list: the offset clamps to `listed - rows`, the cursor stays in view, and a height at or under `free` draws no rows and throws nothing. Tests: Task 6 (clamp), Task 9 (view).
4. Sort by call while the selected variant sits in another region, or in a window above 5,000 records with no records: rows keep file order and the note `Select a variant to sort by its calls` shows; a selection in the active region sorts. Test: Task 9.
5. A theme switch from light to dark with the matrix drawn: the cells redraw in the dark `--ak-gt-*` values, with no fetch. Tests: Task 7 (`readColors`), Task 9 (redraw).

## Plan rulings (2026-12-25)

- R1: the fixture task comes first (Task 1). The spec lists fixtures in its closing lane, but the decode, reader and host tests of Tasks 2 to 5 read `tests/fixtures/browser/gt/`. Cost: none.
- R2: the wrappers need no edit. `<msa-browser>` exposes the `GenomeBrowser` instance as `.browser` (`src/genome-browser-element.ts:24`), and React, Svelte and Vue hand it out through `onReady` (`src/genome-browser-integration.ts`). `genotypeView` reaches every wrapper through the instance, as `exportSvg` does. Task 9 asserts it on the element. Cost: none.
- R3: `GtCells` is declared in `src/formats/gt.ts`. `src/browser/data/types.ts` imports it with `import type` only, which esbuild drops, so the decoder stays out of the entry. The CLOSURE check guards it. Cost: none.
- R4: `gtWindow` makes cells when the window's line count is at most `max` (5,000, passed by the host) and `lines x n` is at most `GT_CELLS`. It sizes `cells` at `lines x n` before the parse and cuts it with `slice` to `rows x n` when lines were skipped, so the array sent is whole. Cost: a window of more than 5,000 lines that holds 5,000 records or fewer after skipped lines draws marks and no matrix.
- R5: `GtCells` gains `none?: true`, set when the window has records and no record's FORMAT holds `GT`. The note `No GT field in view` reads it; an all-`./.` window draws no note. The spec names the note and not its source. Cost: one field.
- R6: the bench cohort is written by the benchmark script itself, beside the `big.bw` block (`scripts/genome-browser-benchmark.mjs:36-43`), since the spec fixes its generator (LCG, seed 12345). The demo cohort comes from a new fixture mode `cohort` with seed 20261225. Cost: none.
- R7: the readout gets the candidate lists and the sample names through a new last parameter of `readout`, `gt?: {cols: GtCols; names: readonly string[]}`. The browser passes `k.gt` and `tv.info.samples` at `browser.ts:291`. Names never enter `DrawOpts`. Cost: one parameter.
- R8: the row cursor draws only while the track has focus. The browser sets `gtv.cursor` when `document.activeElement === tv.el`, and focus and blur on a genotype track redraw it. Cost: 2 listeners.
- R9: `figureSvg(f: Figure, skipped: string[] = []): string` pushes the name of each track whose rows were skipped. `exportSvg()` keeps its public shape and emits one `gtSvg` error per pushed name, per call. Cost: one parameter.
- R10: Task 4 (config) runs before Task 5 (host), since the host reads `j.options.genotypes`. Cost: none.
- R11: the 10 corpora are cloned by the controller in Task 17 Step 1. Q5 approved that side effect outside the worktree. The implementer only runs the audit script. After the final review is clean, the controller asks the user to run `! rm -rf /Users/nuin/Projects/audit-corpora`, because the session hook blocks `rm -rf` outside the working folder. Cost: one user command.
- R12: if `gt1`, `gt8` or `gtScroll` fails in the frozen run at 1 px, Task 16 changes the set to `'auto' | 8 | 4 | 2` in `types.ts`, `config.ts` (`SAMPLE_H`), `session.ts`, `track-view.ts`, the menu row, the tests that name 1 px and the bench, then freezes again at 2 px (question 1). It records the failed run in the ledger and goes on. Cost: one rework pass.
- R13: class words, used by the legend, the readout and the live text: `no call`, `hom ref`, `het ref/alt`, `hom alt`, `het alt/alt`, `partial call`. A repeated sample name reads `<name> (column <k>)`, with k the 1-based sample column.
- R14: the release 3e UI tests go in a new `tests/browser-genotypes-ui.test.ts`, with `mk` (`tests/browser-ui.test.ts:38`), `until` (`:51`) and their setup lines copied at its top, as 3d did. Pure tests go in `tests/browser-genotypes.test.ts`. Cost: none.
- R15: `gtNone` emits once per track, through a `gnone` set beside `pbad` (`browser.ts:95`), when `genotypes` is on and `tv.info.samples` is empty. Cost: one set.
- R16: the scrollbar is a DOM element of class `ak-gtbar` in the track body: `aria-hidden="true"`, `touch-action: none`, 24 px wide hit area at the right edge of the rows, the thumb drawn with `--ak-muted` on `--ak-line`. A drag sets the offset in proportion to the thumb position. It shows only when `listed > rows`. Cost: the bytes the spec guessed (400 to 650 with the wheel code).
- R17: the pane-cap test (Task 10) replaces the private `worker.fetch` of a `worker: false` browser with a stub whose promises the test resolves in a chosen order, each with a `VariantData` that holds `gt` cells of a chosen size. Cost: a test reaches one private field.

## Order and models

| Order | Task | Implementer and reviewer |
|---|---|---|
| 1 | `gt` fixtures and their expected texts | Sonnet |
| 2 | GT decode | Sonnet |
| 3 | VCF reader: 8-field split, `parseVcfLine`, FORMAT map | Sonnet |
| 4 | Config, session and track options | Sonnet |
| 5 | `gtWindow` and the host | Sonnet |
| 6 | Row model: layout, order and filter | Sonnet |
| 7 | Tokens and the matrix draw | Sonnet |
| 8 | Readout and hits from the candidate lists | Sonnet |
| 9 | The matrix in the view | Sonnet |
| 10 | Pane cap and `gtCap` | Sonnet |
| 11 | Wheel, keys, scrollbar and live text | Sonnet |
| 12 | Menu rows, detail section, keys sheet and share lists | Sonnet |
| 13 | Export | Sonnet |
| 14 | JBrowse import and CLI check | Sonnet |
| 15 | Demo and Playwright spec | Sonnet |
| 16 | Benchmark gates | Sonnet |
| 17 | Similarity screen | Sonnet |
| 18 | Privacy tests | Sonnet |
| 19 | Docs, size rows, all gates and the 3f forecast | Sonnet |
| final | Whole-branch review | Opus |

---

### Task 1: `gt` fixtures and their expected texts

**Files:**
- Modify: `scripts/browser-fixtures.sh` (usage at `:2` and `:6`, `need` at `:7`, new `gt` and `cohort` modes beside `svs`)
- Modify: `scripts/browser-fixtures.mjs` (usage, new `--gt` and `--cohort` blocks after the `--svs` block)
- Create: `tests/fixtures/browser/gt/` with `gt.vcf`, `gt.vcf.gz`, `gt.vcf.gz.tbi`, `odd.vcf`, `none.vcf`, `dup.vcf`, `cohort.vcf.gz`, `cohort.vcf.gz.tbi`, `gt.query.txt`, `cohort.query.txt`, `classes.txt`, `planted.json`
- Test: `tests/browser-fixtures.test.ts` (a new `describe('gt fixtures')`)

**Interfaces:**
- Produces `tests/fixtures/browser/gt/planted.json`:

```ts
{sha256:{'gt.vcf':string;'odd.vcf':string;'none.vcf':string;'dup.vcf':string};
 samples:string[];                 // the #CHROM names of gt.vcf, about 12, 2 of them ZZ_SENTINEL_A and ZZ_SENTINEL_B
 records:{id:string;pos:number}[]; // gt.vcf data lines in file order, about 40
 odd:{id:string;gt:string}[];      // each odd.vcf cell: record ID and its GT text as written
 moved:string[];                   // record IDs moved from gt.vcf to odd.vcf, with the bcftools reason
 cohort:{samples:1000;records:200;spanning:string}}  // the ID of the record whose line passes 65,280 bytes
```

- `gt.vcf`: VCFv4.3, contig `chr1` 40,000 bp, `##FORMAT` lines for GT, AD, DP, GQ, FT. Its cells hold every GT text of the spec's decode table that bcftools accepts, plus a multi-allelic record with a `*` ALT, a symbolic `<DEL>` with END, a BND pair, FORMAT `AD:GT` (GT not first), FORMAT `DP` (no GT), a record with fewer sample columns than names, and `0/1|2`. Record IDs that later tasks name: `gtnot1st`, `nogt`, `short`, `star`, `del1`, `bnd1`, `bnd2`, `tri`.
- `odd.vcf`, with `##fileformat=VCFv4.4`: every row the installed bcftools rejects or rewrites. bcftools 1.25 aborted on `A/B`, `0/*` and a leading `|` under a 4.3 header, and printed `/0|1` as `0|1` under 4.4. The script runs each candidate `gt.vcf` row through `bcftools query -f '[%GT\t]\n'` and moves any row that fails or prints other text; CRLF lines, the short row and `gtnot1st` move too if bcftools rejects them.
- `none.vcf`: 8 columns, no FORMAT column, 3 records. `dup.vcf`: 2 sample columns both named `ZZ_SENTINEL_A`, 3 records.
- `cohort.vcf.gz`: 1,000 samples by 200 records on chr1, seed 20261225, FORMAT `GT` on most records and `GT:AD:DP:GQ:PL` on some, so that the record `planted.cohort.spanning` passes 65,280 bytes of text and spans 2 BGZF blocks.
- Expected values by an independent route: `gt.query.txt` and `cohort.query.txt` are `bcftools query -f '[%POS\t%SAMPLE\t%GT\n]'` of each indexed file. `classes.txt` holds per-class sample lists of `gt.vcf.gz` from `bcftools query -i` with GT keywords, under `## <keyword>` lines, after the script checks the keyword set against the installed bcftools.
- Mode `cohort` (R6): `browser-fixtures.sh cohort <outdir>` writes `cohort.vcf.bgz` and `cohort.vcf.bgz.tbi` for the demo: about 120 records over chr1 (200,000 bp) and chr2 (60,000 bp) of `demo/public/browser/ref.2bit`, 300 samples `SYN0001` to `SYN0300`, FORMAT `GT`, seed 20261225, header line `##source=synthetic cohort of alignment-kit`. Task 15 runs it.

- [ ] **Step 0: Record the base**

Run the SIZE command and `git rev-parse HEAD`; write both into the ledger. Run `for t in node bgzip tabix bcftools; do command -v $t; done` (4 paths) and `bcftools --version | head -1`.

- [ ] **Step 1: Write the failing tests** in `tests/browser-fixtures.test.ts`:

```ts
describe('gt fixtures',()=>{
  const D='tests/fixtures/browser/gt/',P=JSON.parse(read(D+'planted.json'));
  it('holds 12 files under 512 KiB in all, with the planted sha256 of the 4 text files',()=>{/* readdirSync(D) has the 12 names; sum of sizes < 524288; sha256 of gt.vcf, odd.vcf, none.vcf, dup.vcf equal P.sha256 */});
  it('ties every planted record of gt.vcf to its bcftools text',()=>{/* each P.records entry has P.samples.length lines in gt.query.txt at its pos; data lines of gt.vcf equal P.records.length */});
  it('names the sentinels and the moved rows',()=>{/* P.samples contains ZZ_SENTINEL_A and ZZ_SENTINEL_B; every P.moved ID is a data line of odd.vcf and of no line of gt.vcf */});
  it('plants a cohort record past one BGZF block',()=>{/* gunzip cohort.vcf.gz; the line whose ID is P.cohort.spanning is longer than 65280 bytes; 200 data lines; #CHROM has 9+1000 fields */});
  it('lists a section per GT keyword in classes.txt',()=>{/* at least 4 "## " lines, each followed by sample names of P.samples only */});
});
```

The test of the whole fixture set (`tests/browser-fixtures.test.ts:146-149`, under 3 MiB) stays and must pass.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-fixtures.test.ts -t "gt fixtures"`
Expected: FAIL, `ENOENT` on `planted.json`.

- [ ] **Step 3: Implement the 2 modes**

`gt` and `cohort` take `need="node bgzip tabix bcftools"` and `need="node bgzip tabix"`. `gt` runs `node scripts/browser-fixtures.mjs <outdir> --gt`, then bgzip and `tabix -p vcf` for `gt.vcf` and `cohort.vcf`, the bcftools row check and move, the 2 query texts and `classes.txt`, then the generator's second pass writes the sha256 values. Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH bash scripts/browser-fixtures.sh gt tests/fixtures/browser/gt`. A second run gives the same bytes (`git status --short tests/fixtures/browser/gt` empty after a commit and a rerun).

- [ ] **Step 4: VERIFY.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/browser-fixtures.sh scripts/browser-fixtures.mjs tests/fixtures/browser/gt tests/browser-fixtures.test.ts
git commit -m "Add the gt fixtures: sample calls of every GT class, the rows bcftools rejects, a 1,000-sample cohort and their bcftools texts"
```

### Task 2: GT decode

**Files:**
- Create: `src/formats/gt.ts` (`decodeGT`, `gtIndex`)
- Test: `tests/browser-genotypes.test.ts` (new, `describe('decodeGT')`)

**Interfaces:**
- Produces `decodeGT(s: string): number`, the cell byte: bits 0 to 2 the class (0 no call, 1 hom ref, 2 het ref/alt, 3 hom alt, 4 het alt/alt, 5 partial), bit 3 (8) phased, bit 4 (16) haploid, bits 5 to 7 zero.
- Produces `gtIndex(format: string): number`: the 0-based index of `GT` among the `:` fields of FORMAT, -1 when absent.
- Rules (spec, VCF decode rules): alleles split on `/` and `|`. A token that is no allele index (`.`, `*`, a letter) is missing. All missing: class 0. Some missing and some called: 5. All called: all 0 is 1; a 0 and a non-zero is 2; all equal non-zero is 3; 2 or more different non-zero and no 0 is 4. Phased: 2 or more alleles and every separator `|`, a leading `|` or `/` counting as a separator. Haploid: 1 allele. An index above the ALT count is classed by number.
- Exports no `GT_*` constant (Knip). Task 7 keeps its own class order and Task 7's test ties it to this one.
- Re-read the VCF 4.4 and 4.5 PDFs for the leading phase mark and cite their section numbers in one comment line of `gt.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
const T:[string,number][]=[['0/0',1],['0|0',9],['0',17],['0/0/0',1],['0/1',2],['1|0',10],['0/2',2],['0/0/1',2],['0/1/2',2],['1/1',3],['2|2',11],['1',19],['1/1/1',3],['1/2',4],['1|2',12],['1/2/2',4],['./1',5],['0/.',5],['.|1',13],['0/*',5],['./.',0],['.',16],['.|.',8],['',0],['A/B',0],['0/1|2',2],['|0|1',10],['/0|1',2],['0/7',2]];
it('decodes every line of the spec table',()=>{for(const [s,b] of T)expect(decodeGT(s),s).toBe(b);});
it('keeps bits 5 to 7 at 0',()=>{for(const [s] of T)expect(decodeGT(s)&0xe0).toBe(0);});
it('finds GT by index',()=>{expect([gtIndex('GT'),gtIndex('GT:AD'),gtIndex('AD:GT'),gtIndex('AD:DP'),gtIndex('')]).toEqual([0,0,1,-1,-1]);});
it('decodes the odd.vcf texts by the hand table',()=>{/* for each planted.odd entry, decodeGT(gt) equals the byte of T for that text */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t decodeGT`
Expected: FAIL, cannot resolve `../src/formats/gt`.

- [ ] **Step 3: Implement** `decodeGT` and `gtIndex` in `src/formats/gt.ts`. One pass over the characters, no regular expression and no `split` per call: the fill of Task 5 calls it once per cell.

- [ ] **Step 4: VERIFY.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/formats/gt.ts tests/browser-genotypes.test.ts
git commit -m "Decode a GT value into one byte: call class, phased and haploid bits"
```

### Task 3: VCF reader: 8-field split, `parseVcfLine`, FORMAT map

**Files:**
- Modify: `src/formats/vcf.ts` (types `:22-23`, `head` `:50-58`, constructor `:60-62`, `records` `:66-79`)
- Modify: `src/formats/limits.ts` (`:2`, `GT_CELLS`)
- Test: `tests/browser-genotypes.test.ts` (`describe('VCF reader for genotypes')`)

**Interfaces:**
- Produces `parseVcfLine(l: string): VcfRecord | undefined`, module level in `vcf.ts`, exported for `gt.ts`. It splits only the first 8 fields; `samples` is the text after the 8th tab, equal to `l.split('\t').slice(8).join('\t')`, and `''` for a line of 8 fields. It returns `undefined` where `records` skips today (`:70`). `records` maps the lines through it.
- Produces `tabixOf: WeakMap<VcfReader, TabixFile>`, exported for `gt.ts`; the constructor sets it.
- Produces `VcfHeader.format: Map<string, {number: string; type: string; description: string}>` from `##FORMAT=<` lines, parsed as `##INFO` is (`:54`).
- Produces `GT_CELLS = 16 * MiB` (16,777,216) in `limits.ts`.
- `src/formats.ts` re-exports neither `parseVcfLine` nor `tabixOf`. `VcfReader` and `VcfRecord` keep their public shape.

- [ ] **Step 1: Write the failing tests**

```ts
it('keeps the text after the 8th tab as samples',()=>{/* each data line l of gt.vcf, gt/odd.vcf and variants.vcf: parseVcfLine(l)?.samples === l.split('\t').slice(8).join('\t') */});
it('reads records through parseVcfLine',async()=>{/* new VcfReader(gt.vcf.gz bytes, tbi).records('chr1',0,40000) deep-equals the data lines of gt.vcf mapped by parseVcfLine, undefined dropped */});
it('maps the FORMAT lines',async()=>{/* (await r.header()).format.get('GT') equals {number:'1',type:'String',description:'Genotype'}; variants.vcf header format.size === 0 */});
it('keeps both names out of formats.js',async()=>{const m=await import('../src/formats');expect('parseVcfLine' in m).toBe(false);expect('tabixOf' in m).toBe(false);});
it('sets GT_CELLS to 16 MiB',()=>{expect(GT_CELLS).toBe(16777216);});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t "VCF reader for genotypes"`
Expected: FAIL, `parseVcfLine` is not exported.

- [ ] **Step 3: Implement** the 3 names and the constant. Find the 8th tab with `indexOf` in a loop, then split `l.slice(0, i)`. `vcfSpan` (`src/genome/tabix.ts:71-75`) still takes the 8-field array.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `formats.js` within 200 bytes of 23,608 (spec: +66 in the prototype).

- [ ] **Step 5: Commit**

```bash
git add src/formats/vcf.ts src/formats/limits.ts tests/browser-genotypes.test.ts
git commit -m "Split VCF lines at the 8th tab, parse one line in parseVcfLine, map the FORMAT header lines and add GT_CELLS"
```

### Task 4: Config, session and track options

**Files:**
- Modify: `src/browser/types.ts` (`TrackConfig`, `:7`)
- Modify: `src/browser/config.ts` (`SAMPLE_H` beside `READ_H` at `:120`; checks beside `:186` and `:193`)
- Modify: `src/browser/session.ts` (`STATE_KEYS` `:9`, `BOOL` `:13`, a `sampleHeight` clean beside `:25`)
- Modify: `src/browser/track-view.ts` (`GT_H` beside `varHeight` `:24`; the clean at `:114`; the default height at `:119`)
- Modify: `src/browser/browser.ts` (`DRAWN` `:49` gains `sampleHeight`; the menu `set` height rule at `:603`)
- Test: `tests/browser-config.test.ts`, `tests/browser-session.test.ts`

**Interfaces:**
- Produces `TrackConfig.genotypes?: boolean` and `TrackConfig.sampleHeight?: 'auto' | 8 | 4 | 1`, with doc lines in the `types.ts` style.
- Produces `SAMPLE_H: readonly number[] = [8, 4, 1]` in `config.ts`, and `GT_H = 160` in `track-view.ts`.
- `checkConfig`: `genotypes` not a boolean fails with `'true or false'` and the example `genotypes: true }]`, as `pairs` does (`:193`). `genotypes` on a track that is not `variant`, or on a BEDPE track, fails with `'set on a VCF track only'`. `sampleHeight` outside `'auto'`, 8, 4, 1 fails with `"'auto', 8, 4 or 1"` and the example `sampleHeight: 4 }]`, as `readHeight` does.
- `STATE_KEYS` gains `'genotypes'` and `'sampleHeight'` after `'arcs'`; `BOOL` gains `'genotypes'`; `cleanState` keeps `sampleHeight` when it is `'auto'` or in `SAMPLE_H`. The `gb` version stays 1.
- Default height of a variant track with no `height`: `varHeight(...) + (genotypes ? GT_H : 0)`, so 200, 230 with arcs on, 210 and 248 large.
- The menu `set` handler (`browser.ts:603`) applies the 3d rule to `genotypes`: on a track with no `options.height` whose height equals the default of the old value, it sets the default of the new value. A dragged height stays.
- `genotypes` stays out of `DRAWN`, so a toggle refetches; `sampleHeight` joins it and only redraws.

- [ ] **Step 1: Write the failing tests**

```ts
// browser-config.test.ts
it('checks genotypes and sampleHeight',()=>{
  const V={url:'a.vcf.gz'};
  expect(checkConfig({tracks:[{...V,genotypes:'yes'}]})[0].message).toContain('tracks[0].genotypes');
  expect(checkConfig({tracks:[{url:'a.bed',genotypes:true}]})).toHaveLength(1);
  expect(checkConfig({tracks:[{url:'a.bedpe',genotypes:true}]})).toHaveLength(1);
  expect(checkConfig({tracks:[{...V,sampleHeight:2}]})[0].message).toContain("'auto', 8, 4 or 1");
  for(const s of ['auto',8,4,1])expect(checkConfig({tracks:[{...V,genotypes:true,sampleHeight:s}]})).toEqual([]);
});
it('gives a genotype track 160 px more',()=>{/* TrackView of a VCF track: genotypes:true -> 200; with arcs:'on' -> 230; large -> 210 and 248; height:300 -> 300; no genotypes -> 40 */});
// browser-session.test.ts
it('cleans genotypes and sampleHeight, and nothing of the rows',()=>{
  expect(STATE_KEYS).toContain('genotypes');expect(STATE_KEYS).toContain('sampleHeight');
  for(const k of ['gtFilter','gtSort','gtRow','gtCursor','gtOrder','samples'])expect(STATE_KEYS).not.toContain(k);
  const s=cleanState({tracks:{v:{genotypes:true,sampleHeight:4,gtFilter:'ZZ_FILTER'}}});
  expect(s.tracks.v).toEqual({genotypes:true,sampleHeight:4});
  expect(cleanState({tracks:{v:{genotypes:'x',sampleHeight:3}}}).tracks.v).toEqual({});
});
```

The shape of the `cleanState` argument follows the existing tests of that file; keep their form.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-config.test.ts tests/browser-session.test.ts`
Expected: FAIL on the new tests only.

- [ ] **Step 3: Implement** the options, checks, cleans, `GT_H`, `DRAWN` and the height rule.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `browser-config.test.ts:220-221` and `browser-session.test.ts:249-251` pass unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/browser/types.ts src/browser/config.ts src/browser/session.ts src/browser/track-view.ts src/browser/browser.ts tests/browser-config.test.ts tests/browser-session.test.ts
git commit -m "Add the genotypes and sampleHeight options: checks, state keys and the 160 px of sample rows"
```

### Task 5: `gtWindow` and the host

**Files:**
- Modify: `src/formats/gt.ts` (`GtCells`, `gtWindow`)
- Modify: `src/browser/host.ts` (`variantData` `:54-57`; the VCF branch `:142-151`; the `open` copy `:243`)
- Modify: `src/browser/host-util.ts` (`TrackInfo`, `:14`)
- Modify: `src/browser/data/types.ts` (`VariantData`, `:43`, `import type` of `GtCells`)
- Test: `tests/browser-genotypes.test.ts` (`describe('gtWindow')`), the host test file that covers `open` and `fetch` of VCF tracks

**Interfaces:**
- Consumes `parseVcfLine`, `tabixOf`, `GT_CELLS` (Task 3), `decodeGT`, `gtIndex` (Task 2).
- Produces `interface GtCells {n: number; rows: number; cells: Uint8Array; seen: number; none?: true}` (R5), with `/** @public */`.
- Produces `gtWindow(v: VcfReader, contig: string, start: number, end: number, o: {n: number; max: number; q?: QueryOptions}): Promise<{records: VcfRecord[]; gt: GtCells}>`. It reads `tabixOf.get(v)!.lines(...)`, parses each line, writes record r's sample k at `cells[r*n+k]`, sets `samples` to `''` before the next line, and ORs `1 << class` into `seen`. Cells rule R4. A row with fewer sample columns leaves its missing cells 0; extra columns are ignored.
- Produces `TrackInfo.samples?: string[]`: the `#CHROM` names, for every VCF track, copied by `open` (`:243`) with the other fields.
- Produces `VariantData.gt?: GtCells`. The VCF `get` calls `gtWindow` when `j.options.genotypes` is true, with `max: DENSITY_ABOVE` and `n` the header's sample count; otherwise it reads `records` and `variantData` blanks `samples` as today. `one()` keeps `records` with `samples`.
- `transferList` (`host-util.ts:32-40`) carries `gt.cells.buffer`.

- [ ] **Step 1: Write the failing tests**

```ts
it('decodes gt.vcf.gz as bcftools query prints it',async()=>{/* gtWindow(reader of gt.vcf.gz, 'chr1',0,40000,{n:12,max:5000}); for each line "pos sample gt" of gt.query.txt: cells[r*n+k] === decodeGT(gt), r the record index by pos, k the sample index */});
it('gives the same cells from the plain file',async()=>{/* plain gt.vcf (no index) and gt.vcf.gz with .tbi: equal cells, rows and seen (Review Focus 1) */});
it('decodes the spanning cohort record',async()=>{/* cohort.vcf.gz against cohort.query.txt, including P.cohort.spanning */});
it('decodes odd.vcf by the hand table',async()=>{/* each planted.odd cell equals the byte of Task 2's table */});
it('makes no cells for 0 samples, too many lines or too many cells',async()=>{
  /* none.vcf, n 0: cells.length 0, rows 3. gt.vcf.gz with max 3: cells.length 0, rows = record count, n 12.
     gt.vcf.gz with n GT_CELLS: cells.length 0, rows set. */
});
it('sends a whole buffer and blank sample text',async()=>{/* cells.buffer.byteLength === cells.byteLength, also when a skipped line cut the array; every record.samples === '' */});
it('sets seen and none',async()=>{/* seen equals the OR of 1<<(cell&7); a window of record nogt alone sets none */});
// host test file
it('sends cells only for genotype jobs and names for every VCF track',async()=>{
  /* open of gt.vcf.gz: info.samples equals planted.samples; open of a BED track: no samples key.
     fetch with options {genotypes:true}: d.gt.n 12 and the transfer list holds d.gt.cells.buffer.
     fetch without it: no gt key, every record.samples ''. one() of a record: samples text as in the file. */
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t gtWindow`
Expected: FAIL, `gtWindow` is not exported.

- [ ] **Step 3: Implement** `gtWindow`, the host branch, `TrackInfo.samples` and `VariantData.gt`.

- [ ] **Step 4: VERIFY**, SIZE and CLOSURE. Expected: PASS; the worker rises by about 642 (prototype), `host-*.js` by about 580; CLOSURE lists `browser-worker.js` and `host-*.js` only.

- [ ] **Step 5: Commit**

```bash
git add src/formats/gt.ts src/browser/host.ts src/browser/host-util.ts src/browser/data/types.ts tests
git commit -m "Decode the calls of a genotype window in the worker, one byte per cell, and send the sample names once per track"
```

### Task 6: Row model: layout, order and filter

**Files:**
- Modify: `src/browser/data/arcs.ts` (`variantRows`, `:34-37`)
- Create: `src/browser/data/gtorder.ts` (`GtView`, `gtRows`, `gtOrder`)
- Test: `tests/browser-genotypes.test.ts` (`describe('genotype rows')`); `tests/browser-data.test.ts:360-361` stays

**Interfaces:**
- Produces `variantRows(h: number, on: boolean, gt?: boolean): VariantRows`. With `gt`: band `on ? BAND_MAX : 0`, mark band + 11, free band + `STRIP`. Without `gt`: today's values.
- Produces `interface GtView {order: Int32Array; first: number; rh: number; cursor?: number}`: the listed sample indexes in row order, the first visible row, the row height in px and the cursor's listed row. `/** @public */`.
- Produces `gtRows(h: number, free: number, listed: number, sh: 'auto' | 8 | 4 | 1 | undefined, first: number): {rh: number; rows: number; first: number}`. Area `max(0, h - free)`. Auto (and undefined): 8 when `listed * 8 <= area`, else 4 when `listed * 4 <= area`, else 1. `rows = min(listed, floor(area / rh))`. `first` clamps to `0 .. max(0, listed - rows)`.
- Produces `gtOrder(names: readonly string[], sort: 'file' | 'name' | 'call', filter?: string, calls?: Uint8Array): Int32Array`. Filter: the first 100 characters, case ignored, a name substring. Name: one `Intl.Collator(undefined, {numeric: true})` per call, ties in file order. Call: rank by `calls[k] & 7` with `RANK = [5, 4, 2, 0, 1, 3]` (hom alt, het alt/alt, het ref/alt, partial, hom ref, no call), ties in file order; without `calls`, file order.

- [ ] **Step 1: Write the failing tests**

```ts
it('lays out the strip of a genotype track',()=>{
  expect(variantRows(200,false,true)).toEqual({band:0,mark:11,free:22});
  expect(variantRows(230,true,true)).toEqual({band:40,mark:51,free:62});
  expect(variantRows(200,false)).toEqual({band:0,mark:100,free:200});
});
it('fits the rows of the spec table',()=>{
  const n=2504,f=(h:number,fr:number,s:8|4|1)=>gtRows(h,fr,n,s,0).rows;
  expect([f(200,22,8),f(230,62,8),f(1000,22,8),f(1000,62,8)]).toEqual([22,21,122,117]);
  expect([f(200,22,4),f(230,62,4),f(1000,22,4),f(1000,62,4)]).toEqual([44,42,244,234]);
  expect([f(200,22,1),f(230,62,1),f(1000,22,1),f(1000,62,1)]).toEqual([178,168,978,938]);
});
it('picks auto heights',()=>{expect([gtRows(200,22,20,'auto',0).rh,gtRows(200,22,40,'auto',0).rh,gtRows(200,22,100,'auto',0).rh]).toEqual([8,4,1]);});
it('clamps the first row (Review Focus 3)',()=>{
  expect(gtRows(1000,22,200,1,150).first).toBe(0);
  expect(gtRows(60,22,200,1,190).first).toBe(162);
  expect(gtRows(22,22,200,1,50)).toEqual({rh:1,rows:0,first:0});
  expect(gtRows(10,22,200,1,50).rows).toBe(0);
});
it('sorts by name with numbers, ties in file order',()=>{
  expect([...gtOrder(['NA10','NA2','na3','NA1'],'name')]).toEqual([3,1,2,0]);
  expect([...gtOrder(['B','A','B'],'name')]).toEqual([1,0,2]);
});
it('filters by a name substring of at most 100 characters (Review Focus 2)',()=>{
  expect([...gtOrder(['NA10','NA2','na3','NA1'],'file','na1')]).toEqual([0,3]);
  expect(gtOrder(['NA1'],'file','zz')).toHaveLength(0);
  expect(gtOrder(['x'.repeat(100)+'y'],'file','x'.repeat(100)+'q')).toHaveLength(1);
});
it('sorts by call, phase bits ignored',()=>{
  expect([...gtOrder(['a','b','c','d','e','f'],'call',undefined,Uint8Array.from([1,3,0,2,4,5]))]).toEqual([1,4,3,5,0,2]);
  expect([...gtOrder(['a','b'],'call',undefined,Uint8Array.from([9,11]))]).toEqual([1,0]);
  expect([...gtOrder(['a','b'],'call')]).toEqual([0,1]);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t "genotype rows"`
Expected: FAIL, cannot resolve `data/gtorder`.

- [ ] **Step 3: Implement** the 3 names.

- [ ] **Step 4: VERIFY.** Expected: PASS; `browser-data.test.ts:360-361` unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/browser/data/arcs.ts src/browser/data/gtorder.ts tests/browser-genotypes.test.ts
git commit -m "Add the sample row model: the strip of a genotype track, row heights, the first row, and sort and filter orders"
```

### Task 7: Tokens and the matrix draw

**Files:**
- Modify: `src/browser/style.css` (5 `--ak-gt-*` values in each of the 3 hand-written blocks: light near `:71`, dark near `:98`, auto-dark near `:120`)
- Modify: `src/browser/colors.ts` (`Colors.gt`, `LIGHT`, `readColors`)
- Create: `src/browser/draw/genotypes.ts` (`GT_DEPTH`, `GtCols`, `gtCols`, `fillCells`, `drawMatrix`)
- Modify: `src/browser/draw/variant.ts` (`drawVariants`: the mark at `variantRows(h, !!o.band, !!o.gtv).mark`, then `drawMatrix` when `o.gtv` and `d.gt` are set)
- Modify: `src/browser/painter.ts` (`DrawOpts.gtv?: GtView`; `Drawn.gt?: GtCols`)
- Test: `tests/browser-genotypes.test.ts` (`describe('call-class tokens')`, `describe('matrix fill')`)

**Interfaces:**
- Consumes `GtCells` (Task 5), `GtView`, `gtRows`, `variantRows` (Task 6).
- Produces `Colors.gt: {ref: string; het: string; alt: string; mixed: string; part: string}`. Light: ref `#818174`, het `#803009`, alt `#534ef5`, mixed `#1d565f`, part `#9f40a8`. Dark: ref `#7d7268`, het `#efc37e`, alt `#a098c1`, mixed `#26dafe`, part `#bc41c8`. Token names `--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed`, `--ak-gt-part` (no digits).
- Produces `GT_DEPTH = 8`, and `interface GtCols {cols: number; list: Int32Array; len: Uint8Array}`: pixel column i holds `len[i]` record indexes (into `d.at`) at `list[i*GT_DEPTH ..]`, shortest span first, ties to the later record. Each record spans from `x(start)` to `max(x(end), x(start) + 2)` CSS px.
- Produces `gtCols(d: VariantData, v: ViewWindow): GtCols` with `cols = ceil(v.width)`.
- Produces `fillCells(g: GtCols, gt: GtCells, w: GtView, rows: number, pal: Uint32Array): Uint8ClampedArray` of `g.cols * rows * 4` bytes. Row j shows sample `w.order[w.first + j]`; a pixel takes the first candidate whose cell class is not 0, one `Uint32` store; `pal[0]` is 0.
- Produces `drawMatrix(p: Painter, d: VariantData, v: ViewWindow, h: number, o: DrawOpts, c: Colors, r: Drawn): void`: a 1 px `--ak-line` rule at y `free - 0.5`, one `p.pixels(0, free, g.cols, rows * rh, g.cols, rows, rgba)` with no `keep`, then the marks: from 8 px rows a 1 px `--ak-muted` outline on each no-call cell in view; the selected variant's column outlined down the rows, `--ak-bg` inside and `--ak-ink` outside; with `o.gtv.cursor` set, 1 px `--ak-ink` lines above and below the cursor row. It sets `r.gt` to the candidate lists. No sample name is drawn.
- Above 5,000 records (density) no matrix draws.

- [ ] **Step 1: Write the failing tests**

```ts
describe('call-class tokens',()=>{
  it('writes the 5 values in each of the 3 blocks of style.css',()=>{/* parse src/browser/style.css as browser-mods.test.ts:80-91 does; the light block holds the 5 light values, both dark blocks the 5 dark values */});
  it('reads them in both themes',()=>{/* LIGHT.gt equals the light values; readColors on a root with the dark values set reads them back (Review Focus 5) */});
  it('meets 3:1 on bg and panel and 11 apart under 3 visions',()=>{/* both themes: contrast of each on #ffffff, #f6f8fb, #172333, #1d2b3c at 3 or more; least OKLab x 100 distance among the 5, normal, deuteranopia, protanopia (Machado 2009, severity 1) at 11 or more, with the helpers that test uses */});
  it('keeps the class order of decodeGT',()=>{/* the draw's class-to-token order maps decodeGT('0/0'), ('0/1'), ('1/1'), ('1/2'), ('./1') to ref, het, alt, mixed, part */});
});
describe('matrix fill',()=>{
  it('equals the reference loop on 3 random sets',()=>{
    /* seeds 7, 8 and 9: 300 records with overlapping spans (at most 8 over any px), 50 samples, about 30 percent no-call bytes,
       widths 300 and 1286. Reference: paint records longest span first, ties earlier first, each painting its px where the cell class is not 0.
       fillCells gives the same rgba bytes. */
  });
  it('makes one pixels call of ceil(width) columns and no keep',()=>{/* recording painter: pixels called once; cols === Math.ceil(v.width); rows === visible rows; h === rows*rh; rgba.length === cols*rows*4; keep undefined */});
  it('outlines no calls from 8 px rows only',()=>{/* count --ak-muted strokes: equal to no-call cells in view at rh 8, 0 at rh 4 */});
  it('outlines the selected column and the cursor row',()=>{/* o.selected = variantKey of record 3: strokes in c.bg and c.ink over the rows; gtv.cursor 2: 2 c.ink lines at free+2*rh and free+3*rh */});
  it('puts the strip at mark 11 and draws no matrix in density',()=>{/* drawVariants with gtv: glyphs at y 11; with d.density and no records: no pixels call */});
});
```

`tests/browser-draw.test.ts:139-167` and `:556-630` pass unchanged: without `o.gtv` nothing moves.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t "call-class tokens|matrix fill"`
Expected: FAIL, `Colors.gt` undefined and `draw/genotypes` missing.

- [ ] **Step 3: Implement** the tokens, `Colors.gt` and the draw. `pal` packs each token's RGBA for a little-endian `Uint32` view over the `rgba` buffer.

- [ ] **Step 4: VERIFY**, SIZE and CLOSURE. Expected: PASS; `npm run sync:tokens -- --check` passes; `style.css` near 6,587.

- [ ] **Step 5: Commit**

```bash
git add src/browser/style.css src/browser/colors.ts src/browser/draw/genotypes.ts src/browser/draw/variant.ts src/browser/painter.ts tests/browser-genotypes.test.ts
git commit -m "Draw the sample matrix in one write-once fill, with the call-class tokens and the no-call, selection and cursor marks"
```

### Task 8: Readout and hits from the candidate lists

**Files:**
- Modify: `src/browser/draw/genotypes.ts` (`gtAt`, `readGt`, the rows hit)
- Modify: `src/browser/painter.ts` (`readout`, `:139-141`, a last parameter)
- Modify: `src/browser/track-view.ts` (`Cell.gt`, set from `r.gt` in `draw`, `:255`)
- Modify: `src/browser/browser.ts` (the `readout` call at `:291` passes `{cols: k.gt, names: tv.info.samples}`)
- Test: `tests/browser-genotypes.test.ts` (`describe('genotype readout')`)

**Interfaces:**
- Consumes `GtCols`, `drawMatrix` (Task 7), `GtView` (Task 6).
- Produces `gtAt(g: GtCols, gt: GtCells, w: GtView, x: number, y: number, free: number): {rec: number; sample: number; cell: number} | undefined`: the pixel's rule, the first candidate with a call, else the first candidate with its no-call byte; `undefined` above `free`, outside the rows or in a column without candidates.
- Produces `readGt(d: VariantData, o: DrawOpts, c: Colors, g: GtCols, names: readonly string[], x: number, y: number, h: number): ReadLine[]`: 3 lines, the sample name (R13 for a repeated name), the class words with `, phased` and `, haploid` colored by its token (no color for no call), and `contig:pos REF>ALT` with `num` positions and ALTs joined by `,`.
- `readout(d, v, h, o, c, x, y, hits = [], gt?: {cols: GtCols; names: readonly string[]})`: below `free` with `o.gtv` set it returns `readGt`; above it, `readArc` as today.
- `drawMatrix` pushes one hit `{x: 0, y: free, w: v.width, h: rows * rh, key: 'g'}`.
- `Cell.gt?: GtCols`, the candidate lists of the last draw.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the variant the pixel shows',()=>{
  /* 2 records over one px: the short one has no call in row 0 and a call in row 1. Row 0 names the long record, row 1 the short one;
     the class line equals the token color of that call. */
});
it('reads phased, haploid and repeated names',()=>{/* cell 10 reads "het ref/alt, phased"; cell 19 "hom alt, haploid"; names ['A','A'] row 1 reads "A (column 2)" */});
it('answers the strip above free and nothing in an empty column',()=>{/* y < free gives the readArc lines; a px with no candidate gives [] */});
it('pushes one rows hit',()=>{/* drawn hits hold exactly one key 'g' with y free and h rows*rh */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes.test.ts -t "genotype readout"`
Expected: FAIL, `readGt` missing.

- [ ] **Step 3: Implement** the names, the parameter and `Cell.gt`.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/genotypes.ts src/browser/painter.ts src/browser/track-view.ts src/browser/browser.ts tests/browser-genotypes.test.ts
git commit -m "Read the sample, call class and variant under the pointer from the fill's candidate lists"
```

### Task 9: The matrix in the view

**Files:**
- Modify: `src/browser/track-view.ts` (memory fields; `legend` call-class keys; `aria-label` `<name> track, <n> samples`)
- Modify: `src/browser/browser.ts` (`update` `:430-442` builds `gtv`; `genotypeView`; `gtNotes` beside `arcNotes` `:735`; the `click` branch for `g` beside `:703-708`; the sort-by-call resort on a new selection; focus and blur redraw (R8); `gtNone` (R15))
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts` (`gtNone`)
- Test: `tests/browser-genotypes-ui.test.ts` (new, R14), `tests/messages.test.ts` (one `BRO` line)

**Interfaces:**
- Consumes everything of Tasks 4 to 8.
- Produces on `TrackView`: `gtRow = 0`, `gtCursor = -1`, `gtOrder?: Int32Array`, `gtSort: 'file' | 'name' | 'call' = 'file'`, `gtFilter = ''`. These are the only places the row state lives.
- Produces `GenomeBrowser.genotypeView(id: string, o: {sort?: 'file' | 'name' | 'call'; filter?: string}): void`. It cuts the filter to 100 characters, rebuilds `gtOrder`, sets `gtRow` and `gtCursor` to 0, and redraws. On a track without genotypes it does nothing. It writes nothing to `tv.options`.
- `update` passes `gtv = {order, first, rh, cursor}` in each column's `o`, from `gtRows(tv.height, free, order.length, tv.options.sampleHeight, tv.gtRow)`, and stores the clamped `first` back in `gtRow`.
- Legend: one `ColorKey` per class set in the `seen` of any pane, labels of R13; a seen no call is a `bg` box (`footer.ts:40` dashes it).
- `gtNotes(t: TrackView): string[]`: `Genotypes show at 5,000 records or fewer in the window` (a pane in density), `No GT field in view` (a pane with `gt.none`), `No sample name holds "<text>"` (filter with 0 listed), `Select a variant to sort by its calls` (sort `call` with no selection on the track, or a selection whose record is not in the data of its pane).
- Click on `g`: selects the record `gtAt` names, sets `gtCursor` to that sample's listed row and opens the detail panel. Under sort `call` the new selection resorts and the cursor follows its sample, scrolled into view. The `select` item gains no sample field.
- `gtNone(file: string): Msg`: what `Genotypes of <file>`, cause `the file has no sample columns, so the track draws its marks only`, fix in the 3-part style.

- [ ] **Step 1: Write the failing tests** in `tests/browser-genotypes-ui.test.ts` (`worker: false`, `gt/gt.vcf.gz`):

```ts
it('draws the rows of a genotype track and leaves options alone',async()=>{/* genotypes:true: cells[0].last.gt.n 12; one pixels call; genotypeView(id,{sort:'name',filter:'ZZ'}): gtOrder lists the 2 sentinels; Object.keys(tv.options) unchanged */});
it('lists the seen classes in the legend',async()=>{/* labels are those of R13 for the set bits of seen; no call is a bg box */});
it('clicks a cell: selection, cursor and detail',async()=>{/* click at a cell: select event item key equals the record key and has no sample field; gtCursor equals the listed row of that sample; the detail panel opens */});
it('resorts on a new selection under sort by call',async()=>{/* sort call, select record A, cursor on sample s; select record B: gtOrder ranks by B's calls; gtCursor is s's new row, inside first..first+rows */});
it('keeps file order without a selection in the pane (Review Focus 4)',async()=>{/* 2 regions, selection in region 2, sort call: rows in file order and the note "Select a variant to sort by its calls" */});
it('clamps the rows when the height changes (Review Focus 3)',async()=>{/* gtRow 10 of 12 listed at height 1000: gtRow 0; height 30: no pixels call, no throw */});
it('redraws in dark tokens without a fetch (Review Focus 5)',async()=>{/* setTheme dark: the next pixels call holds the dark het value; fetch count unchanged */});
it('refetches on genotypes and only redraws on sampleHeight',async()=>{/* setOptions genotypes false then true: one fetch per pane each time; sampleHeight 4: no fetch */});
it('emits gtNone once on a file without samples',async()=>{/* none.vcf with genotypes:true: 1 error event naming the file; a pan emits no second one */});
it('reaches genotypeView through the element (R2)',async()=>{/* <msa-browser>: typeof el.browser.genotypeView === 'function' */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes-ui.test.ts`
Expected: FAIL, `genotypeView` is not a function.

- [ ] **Step 3: Implement** the fields, the method, the view wiring, notes, legend, click, resort, focus redraw and `gtNone`.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `tests/browser-one-region.test.ts` and `one-region.json` unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/browser/track-view.ts src/browser/browser.ts src/browser/msg.ts src/browser/msgs.ts tests/browser-genotypes-ui.test.ts tests/messages.test.ts
git commit -m "Show the sample matrix in the variant track: in-memory sort and filter, legend keys, notes, cell clicks and gtNone"
```

### Task 10: Pane cap and `gtCap`

**Files:**
- Modify: `src/browser/browser.ts` (`gtFit` on each arrival in `load` `:487-500` and on each layout change: a zoom, a pane added or closed, genotypes toggled; the note `Genotypes drawn in <j> of <k> regions` in `gtNotes`; the emit beside `:472-473`)
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts` (`gtCap`)
- Test: `tests/browser-genotype-cap.test.ts` (new), `tests/messages.test.ts` (one `BRO` line)

**Interfaces:**
- Consumes `GT_CELLS` (Task 3), `VariantData.gt` (Task 5).
- Produces `private gtFit(tv: TrackView): void`, the spec's 6 rules: order from `this.active` then left to right; a pane of the last set that is pending keeps its place and counts its held cells; a reset pane counts 0; panes outside the set drop `cells` to `new Uint8Array(0)` and keep `rows` and `n`; a pane taken back in gets its held window reset (`start: Infinity`, as `browser.ts:596`) so `col` refetches it; the flag `tv.gtOver` (a `TrackView` field) clears when the sum fits or genotypes turn off. A change of `this.active` alone does not run it.
- Produces `gtCap(file: string, n: number, k: number, j: number): Msg`: what `Genotypes of <file>`; cause `<n> calls in <k> regions pass the limit of 16,777,216 per track, so <k-j> of <k> regions draw no rows`; fix `Zoom in, close a region, or set genotypes: false`. Emitted once per episode on `error`.

- [ ] **Step 1: Write the failing tests** (stub of R17):

```ts
it('keeps the same pane set in any arrival order',async()=>{/* 8 panes, 3,000,000 cells each, active pane 5; 4 shuffled arrival orders: the drawn set is panes 5,0,1,2,3 (sum 15,000,000) every time */});
it('keeps the matrix of the active pane',async()=>{/* active pane 7: pane 7 keeps its cells in every order */});
it('lets a pending pane keep its slot',async()=>{/* pane 1 of the set pans and is pending; pane 6 arrives: pane 6 does not take pane 1's place */});
it('brings rows back after a zoom and reports a second overflow',async()=>{/* overflow: 1 gtCap error; zoom so all fit: rows return by refetch, flag clear; overflow again: a second gtCap error */});
it('clears the flag when genotypes turn off',async()=>{/* overflow, genotypes false, genotypes true with an overflow: one new gtCap error */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotype-cap.test.ts`
Expected: FAIL, the 8 panes keep their cells.

- [ ] **Step 3: Implement** `gtFit`, the note and `gtCap`.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/browser/browser.ts src/browser/msg.ts src/browser/msgs.ts tests/browser-genotype-cap.test.ts tests/messages.test.ts
git commit -m "Cap the genotype cells of a track at 16 MiB across regions, active region first, and report each overflow once"
```

### Task 11: Wheel, keys, scrollbar and live text

**Files:**
- Modify: `src/browser/browser.ts` (wheel `:244-248`; keys `:204-215`; the lane `pointerdown` exclusion `:224` gains `.ak-gtbar`; live text)
- Modify: `src/browser/track-view.ts` (the `ak-gtbar` element of R16; `aria-keyshortcuts`)
- Modify: `src/browser/style.css` (`.ak-gtbar` rules under `.ak-browser`)
- Test: `tests/browser-genotypes-ui.test.ts` (`describe('genotype rows input')`)

**Interfaces:**
- Consumes `TrackView` row fields (Task 9), `gtRows` (Task 6).
- Wheel: a vertical wheel over the rows of a genotype track with `listed > rows` moves `gtRow` by `sign(deltaY) * max(1, round(|deltaY| / rh))` and calls `preventDefault`. At an end, where no row moves, the event passes to the page. Ctrl or Meta zooms and a horizontal or Shift wheel pans, as today.
- Keys on a focused genotype track: Up and Down move `gtCursor` 1 row and scroll it into view; PageUp and PageDown move `rows - 1`; Home and End go to the first and last row; `s` cycles the sort file, name, call. At an end the key passes. Alt+Up and Alt+Down keep moving tracks; `[`, `]` and Enter act as today, and Enter with the cursor set and a selected variant opens the detail with the cursor sample.
- Live region texts (R13 words): a cursor move with a selected variant `<sample>, <class>, <contig>:<pos>, sample <r> of <n>`; without one `<sample>, sample <r> of <n>`; after a sort or filter `Genotypes of <track>: rows 1 to <m> of <n> samples, sorted by <file order|name|call>`; Enter with the cursor and a selection `<sample>, <class>, <locus> <REF>><ALT>`.
- `aria-keyshortcuts` of a genotype track adds `ArrowUp ArrowDown PageUp PageDown Home End s`.

- [ ] **Step 1: Write the failing tests**

```ts
it('scrolls rows by wheel and passes the wheel at an end',async()=>{/* 1 px rows of the cohort, deltaY 3: gtRow 3, defaultPrevented; at the last row a further deltaY 3: not prevented */});
it('moves the cursor by keys and passes them at an end',async()=>{/* from cursor -1, Down sets 0; after genotypeView (cursor 0) Down x2: gtCursor 2; End: last row; Down at the end: not prevented; Home: 0; PageDown: rows-1 */});
it('cycles the sort with s and resets the rows',async()=>{/* s: gtSort name, gtRow 0, gtCursor 0, live text names "sorted by name" */});
it('says the cursor sample',async()=>{/* with a selection: live text "<name>, <class>, chr1:<pos>, sample 2 of 12"; without: "<name>, sample 2 of 12" */});
it('drags the scrollbar and keeps it off the lane drag',async()=>{/* pointerdown on .ak-gtbar starts no pan; a drag to its middle sets gtRow near (listed-rows)/2 */});
it('does nothing on zero listed rows (Review Focus 2)',async()=>{/* filter "zz": wheel and Down pass to the page, no throw, gtRow 0, gtCursor 0 */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes-ui.test.ts -t "genotype rows input"`
Expected: FAIL, the wheel pans nothing and `gtRow` stays 0.

- [ ] **Step 3: Implement** the wheel, keys, scrollbar and live text.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `style.css` under 14,336.

- [ ] **Step 5: Commit**

```bash
git add src/browser/browser.ts src/browser/track-view.ts src/browser/style.css tests/browser-genotypes-ui.test.ts
git commit -m "Scroll sample rows by wheel, keys and a touch scrollbar, and say the cursor sample in the live region"
```

### Task 12: Menu rows, detail section, keys sheet and share lists

**Files:**
- Modify: `src/browser/menu.ts` (the variant row at `:103-104`)
- Modify: `src/browser/detail.ts` (the Sample section in place of `:130` with genotypes on)
- Modify: `src/browser/dialogs.ts` (the keys sheet; the Never list at `:82` and one line under it)
- Modify: `src/browser/browser.ts` (the menu hooks call `genotypeView`; the detail call passes the clicked sample index and the FORMAT descriptions from `one()`)
- Modify: `src/browser/host.ts` (`one()` adds the `##FORMAT` descriptions beside `info`) and `src/browser/host-util.ts` (`DetailItem`, `:20`)
- Test: `tests/browser-genotypes-ui.test.ts` (`describe('genotype menu and detail')`)

**Interfaces:**
- Menu, shown with genotypes on except the first: `Genotypes` check (sets `genotypes: true` or deletes the key), `Sample height` radio `Auto`, `8 px`, `4 px`, `1 px`, `Sort samples` radio `File order`, `Name`, `Call at the selected variant`, and `Filter samples` through `text()` (`menu.ts:39`) with `maxlength` 100. Sort and filter call `genotypeView` and never write `tv.options`.
- Detail: with genotypes on, the section `Sample <name>` lists each FORMAT key of that sample as given, in monospace, with its `##FORMAT` description, cut from the record's `samples` text by column. Without a clicked sample it reads `Click a sample row to show its fields`. With genotypes off, `Samples, as given` stays.
- `DetailItem` of a variant gains `format?: Record<string, string>` (key to description); the `select` item does not change.
- Keys sheet rows: Up and Down `Move the sample cursor`, PageUp and PageDown `Move one page of samples`, Home and End `First or last sample`, `s` `Sort the samples`.
- Share panel: the Never list gains `Sample names, the sample filter, the sort and the row position`, and the line `They are never in the link.` `Sample columns of VCF files` stays.

- [ ] **Step 1: Write the failing tests**

```ts
it('shows the genotype rows of the variant menu',async()=>{/* off: only the Genotypes check; on: 4 controls; Filter field maxlength 100; choosing Name calls genotypeView and leaves tv.options keys equal */});
it('opens the Sample section of the clicked sample',async()=>{/* click a cell of record gtnot1st: section "Sample <name>" lists AD and GT with their descriptions; no "Samples, as given" block */});
it('reads the prompt without a clicked sample',async()=>{/* Enter on a selection with no cursor: "Click a sample row to show its fields" */});
it('lists the new keys and the Never line',async()=>{/* keys sheet holds the 4 rows; share panel Never list holds the new item and "Sample columns of VCF files" */});
```

`tests/browser-ui.test.ts:127` (menu radiogroups) passes unchanged with the option off.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes-ui.test.ts -t "genotype menu and detail"`
Expected: FAIL, no `Genotypes` check.

- [ ] **Step 3: Implement** the rows, the section, the keys and the share lines.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `menu-*.js`, `detail-*.js` and `dialogs-*.js` measured and listed in the report.

- [ ] **Step 5: Commit**

```bash
git add src/browser/menu.ts src/browser/detail.ts src/browser/dialogs.ts src/browser/browser.ts src/browser/host.ts tests/browser-genotypes-ui.test.ts
git commit -m "Add the genotype rows of the variant menu, the sample section of the detail panel, the new keys and the share-panel line"
```

### Task 13: Export

**Files:**
- Modify: `src/browser/export.ts` (`Figure` track entry; `paintFigure` passes `gtv`; `figureSvg` of R9)
- Modify: `src/browser/browser.ts` (`figure()` `:981-986` fills the row field; `exportSvg` `:988` emits `gtSvg`)
- Modify: `src/browser/painter.ts` (`SvgPainter` exposes the cells left: `SVG_CELLS - this.cells`)
- Modify: `src/browser/draw/genotypes.ts` (the run check before the SVG matrix)
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts` (`gtSvg`)
- Test: `tests/figure-export.test.ts`, `tests/messages.test.ts` (one `BRO` line)

**Interfaces:**
- `Figure['tracks'][number]` gains `gt?: {order: Int32Array; first: number; rh: number}`: the shown order as sample indexes, the offset and the row height. No name and no filter text.
- `gtRuns(rgba: Uint8ClampedArray, cols: number, rows: number): number`: the merged run count, merged as `SvgPainter.pixels` merges (`painter.ts:104-118`).
- On an `SvgPainter` whose cells left are fewer than `gtRuns`, `drawMatrix` skips the cells, keeps the strip, draws the text `Genotype rows are not in this SVG; export PNG` and sets `r.gtSkip = true` (`Drawn.gtSkip?: true`, new). `paintFigure` pushes the track name into `skipped`.
- `gtSvg(file: string, runs: number): Msg`: what the track file; cause `<runs> cells pass the 200,000 an SVG may hold`; fix `Export PNG, zoom in or raise the sample height`.

- [ ] **Step 1: Write the failing tests**

```ts
it('exports 200 variants by 200 samples at 1 px as SVG',()=>{/* no throw; rect count <= 200000; no sample name in the text */});
it('omits the rows of 2,000 variants by 2,504 samples',()=>{/* no throw; the omission line; the strip glyphs; no matrix rects; skipped holds the track */});
it('draws one pixels call on the PNG path',()=>{/* recording painter: pixels once; cols*rows*4 === rgba.length */});
it('follows the shown order without names or filter',()=>{/* filter ZZ_FILTER and sort name: the rows of the figure follow gtOrder from gtRow; the SVG holds neither ZZ_FILTER nor a sample name */});
it('emits gtSvg once per export',()=>{/* exportSvg on the 2,000 by 2,504 view: one error event naming the file */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/figure-export.test.ts`
Expected: FAIL, `RangeError` from `SvgPainter.pixels`.

- [ ] **Step 3: Implement** the field, the check, `gtSvg` and the emit.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/browser/export.ts src/browser/browser.ts src/browser/painter.ts src/browser/draw/genotypes.ts src/browser/msg.ts src/browser/msgs.ts tests/figure-export.test.ts tests/messages.test.ts
git commit -m "Export the shown sample rows without labels, and leave them out of an SVG past 200,000 cells with gtSvg"
```

### Task 14: JBrowse import and CLI check

**Files:**
- Modify: `src/browser/jbrowse.ts` (`SKIP.genotypeSettings` and the wider `samplesTsvLocation` text at `:30`; the display read beside `:200`; `ORD.trk` `:222` gains `genotypes` after `arcs`)
- Modify: `src/browser-cli/check.ts` (the `format` row, `:45-57`)
- Modify: `src/browser-cli/msg.ts` (the warning texts)
- Test: `tests/jbrowse-import.test.ts`, `tests/cli-check.test.ts`

**Interfaces:**
- Re-read first: `jbrowse.org/jb2/docs/config/linearvariantdisplay/`, `/config/varianttrack/`, `/config_guides/variant_track/` and `/config/vcftabixadapter/`. Write the slot names as those pages give them into the report.
- Mapping (spec, JBrowse import): `genotypes.show: true` on a `LinearVariantDisplay` of a `VariantTrack` on `VcfTabixAdapter` or `VcfAdapter` gives `genotypes: true`; `LinearMultiSampleVariantDisplay` and `LinearMultiSampleVariantMatrixDisplay` give `genotypes: true`; `ChordVariantDisplay` and `LinearMarkDisplay` drop; the slots of the spec's list skip under `genotypeSettings`, once per track as `many()` does (`:173`), with the text ending `set genotypes on the track in browser.json`; `tooltip.show`, `fetchSizeLimit` and `forceLoad` drop silently. The 3d test of `displays of track sv` (near `tests/jbrowse-import.test.ts:408`) stays.
- CLI `format` row of a `--config` VCF track with `genotypes: true`: inflate BGZF block 1 with `node:zlib`, read the header from the first 65,536 bytes, and print `BGZF, <n> samples` and whether `##FORMAT=<ID=GT` exists. Warn on 0 sample columns or no GT line; past 64 KiB say the samples were not counted; for duplicate IDs print the count and the first duplicate's column position. Never print an ID. 7 check names stay.

- [ ] **Step 1: Write the failing tests**

```ts
// jbrowse-import.test.ts: one case per row of the spec's mapping table, the skip text once per track, ORD order of genotypes after arcs.
// cli-check.test.ts
it('counts samples and never prints an ID',async()=>{/* check of gt.vcf.gz and dup.vcf in text and --json: "12 samples"; dup: count 1 and column 2; stdout and stderr hold no ZZ_SENTINEL; 7 check names */});
it('warns on a file without samples or GT',async()=>{/* none.vcf (bgzipped in the test): a warn row */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/jbrowse-import.test.ts tests/cli-check.test.ts`
Expected: FAIL on the new cases.

- [ ] **Step 3: Implement** the mapping and the row.

- [ ] **Step 4: VERIFY** and SIZE. Expected: PASS; `jbrowse.js` and `cli.js` listed.

- [ ] **Step 5: Commit**

```bash
git add src/browser/jbrowse.ts src/browser-cli/check.ts src/browser-cli/msg.ts tests/jbrowse-import.test.ts tests/cli-check.test.ts
git commit -m "Map JBrowse genotype displays to genotypes: true and count VCF samples in genome-browser check"
```

### Task 15: Demo and Playwright spec

**Files:**
- Create: `demo/public/browser/cohort.vcf.bgz`, `cohort.vcf.bgz.tbi` (mode `cohort` of Task 1)
- Modify: `examples/browser/main.ts` (a genotype track labeled synthetic)
- Modify: `tests/genome-browser.spec.ts:58` (the demo file list)
- Create: `tests/genome-browser-genotypes.spec.ts`

**Interfaces:**
- Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH bash scripts/browser-fixtures.sh cohort demo/public/browser`. The track's name says synthetic; `check:datasets` does not hash it.
- Spec cases, Chromium and WebKit: the demo genotype track draws one matrix; the wheel and Down move the rows; sort by name and a filter reorder them; the readout names a sample; axe has no violation in light and dark at 1280 and 400 px wide; screenshots of the matrix in both themes saved to `test-results/genotypes-light.png` and `-dark.png` for review.

- [ ] **Step 1: Write the spec and the list change.**
- [ ] **Step 2: Run them to verify they fail**: `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build && AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser-genotypes.spec.ts`. Expected: FAIL, no genotype track in the demo.
- [ ] **Step 3: Add the demo file and track.**
- [ ] **Step 4: Run** `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:browser`. Expected: Chromium all pass; WebKit all pass or the RR-8 timeout only. Then VERIFY.
- [ ] **Step 5: Commit**

```bash
git add demo/public/browser/cohort.vcf.bgz demo/public/browser/cohort.vcf.bgz.tbi examples/browser/main.ts tests/genome-browser.spec.ts tests/genome-browser-genotypes.spec.ts
git commit -m "Add a synthetic 300-sample cohort to the browser demo and a Playwright spec of the genotype track"
```

### Task 16: Benchmark gates

**Files:**
- Modify: `scripts/genome-browser-benchmark.mjs` (the cohort generator beside `:36-43` (R6); gates `gt1`, `gt8`, `gtScroll`; 3 ungated rows; a count of `CanvasRenderingContext2D.prototype.putImageData` calls in the page)
- Create: `docs/genome-browser-benchmark-results-3e.json` (the frozen run)

**Interfaces:**
- `.bench/browser/cohort.vcf.gz` with `.tbi`, written when missing: 16,000 variants on `chr1` (length 2,000,000) at `1000 + 100 v`, REF `A`, ALT `G`, FORMAT `GT`, 2,504 samples `NA00000` to `NA02503`; each call drawn uniformly from the 13 strings `0|0` (7 times), `0|1` (2 times), `1|0`, `1|1`, `./.`, `0/1` with `x = (1664525 x + 1013904223) mod 2^32` from seed 12345; then bgzip and `tabix -p vcf`. About 19 MB.
- Each gate: track height 1,000, DPR 1, `genotypes: true`, the floor of question 1 (1 px).
  - `gt1`: 1 region `chr1:920001-1080000` (1,600 variants, 4,800 fetched), 600 frames of one wheel event of `deltaX` 6, bounded to the fetched window; p95 rAF interval at most `lim` (`:341`).
  - `gt8`: 8 regions of 250 variants each, away from the contig start and its pads (6,000 records, 15,024,000 cells); the same pan and gate.
  - `gtScroll`: the `gt8` layout, 240 wheel events of one row each, one per frame; the same gate.
  - `ok` of each also needs the `putImageData` calls of one settled redraw to equal the planted pane count (1 or 8) and no `error` event whose message starts `Genotypes of`.
- Ungated rows: cold first draw of the `gt1` window; SVG export of 1 region; cold read of 8 regions of 2,000 variants with its matrix count (question 6).
- The gate count goes from 31 to 34.
- R12 applies on a failed gate.

- [ ] **Step 1: Implement** the generator, the 3 gates and the 3 rows.
- [ ] **Step 2: Run on a quiet machine**: `uptime` until the 1-minute load is 16 or less, then `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`. Expected: `34 of 34` gates pass, exit 0. A failed `gt*` gate at 1 px goes to R12; any other failed gate stops the task: report the gate, its value and its limit.
- [ ] **Step 3: Freeze the result**: `cp docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-3e.json && git show HEAD:docs/genome-browser-benchmark-results.json > docs/genome-browser-benchmark-results.json`. Expected: only the `-3e.json` file is new in `git status --short docs`.
- [ ] **Step 4: Commit**

```bash
git add scripts/genome-browser-benchmark.mjs docs/genome-browser-benchmark-results-3e.json
git commit -m "Add the gt1, gt8 and gtScroll benchmark gates on a 2,504-sample cohort and freeze the 34-gate run"
```

### Task 17: Similarity screen

**Files:**
- Modify: `docs/source-similarity-audit.md` (a `### Release 3e files` section after the 3d one, `:172`, in its shape)
- Create: `docs/source-similarity-results-browser-3e.json` (in the shape of the 3d file)
- Modify: `package.json` `files` (the 3e results file and `docs/genome-browser-benchmark-results-3e.json`, next to the 3d lines `:20-21`)
- Test: `tests/docs-genome-browser.test.ts` (a copy of the 3d test at `:416-419` and below, for the 3e files)

**Interfaces:**
- Step 1 is the controller's (R11). The pinned commits are the `revision` values of `docs/source-similarity-results-browser-3d.json`. The URLs and roots are in `scripts/similarity-corpora-browser.json`. For each corpus: `git init -q <root> && git -C <root> fetch -q --depth 1 <url> <revision> && git -C <root> checkout -q --detach FETCH_HEAD`, run from the build worktree so `../audit-corpora` resolves to `/Users/nuin/Projects/audit-corpora`.
- The implementer runs: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json .bench/similarity-3e.json`, and never opens, lists or searches the clone folder.
- The record reviews the spans in `src/formats/gt.ts`, `src/formats/vcf.ts` (its record hunks), `src/browser/draw/genotypes.ts` and `src/browser/data/gtorder.ts`; `method.files3e` lists those 4 paths. Each span in a 3e file gets one bullet with its cause, as the 3d section does. A span that copies code is a finding: stop and report it.

- [ ] **Step 1 (controller): Clone the 10 corpora** at their pinned commits. Expected: `git -C <root> rev-parse HEAD` equals each pinned revision, 10 of 10.
- [ ] **Step 2: Write the failing docs test**: the section exists, cites the result file, 10 corpora, no byte-identical file, `method.files3e` equals the 4 paths, every span names a 3e file and appears in the section, the local file and token counts match the result file.
- [ ] **Step 3: Run it to verify it fails**: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts -t "3e files"`. Expected: FAIL, no section.
- [ ] **Step 4: Run the screen, write the section and the compact result file, add both `files` entries.** VERIFY. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add docs/source-similarity-audit.md docs/source-similarity-results-browser-3e.json package.json tests/docs-genome-browser.test.ts
git commit -m "Record the similarity screen of the release 3e files"
```

### Task 18: Privacy tests

**Files:**
- Create: `tests/browser-genotypes-privacy.test.ts`
- Modify: `tests/browser-session.test.ts`, `tests/mask-exports-links.test.ts`

**Interfaces:**
- Sentinels: sample IDs `ZZ_SENTINEL_A` and `ZZ_SENTINEL_B` (in `gt/gt.vcf` and `gt/dup.vcf`), filter text `ZZ_FILTER`. A channel that holds `ZZ_` fails.
- The use script, run once per test: open `gt.vcf.gz` with `genotypes: true` in 2 regions; `genotypeView(id, {sort: 'name', filter: 'ZZ_FILTER'})`, then `{filter: 'ZZ_SENTINEL'}` and `{sort: 'call'}`; wheel and keys over the rows; click a cell; Enter; export SVG and PNG; set `genotypes: false` and back; trigger `gtCap` with `dup.vcf` and the R17 stub.
- Channels (spec, Session and leak channels): `exportSession()` JSON; every `state` payload; `getState()`, `stateText` and the decoded hash; every `error` event (message and fix), the duplicate-ID and cap cases included; the `select` item; spies on every `console` method with zero calls; the share link.
- Structural test: after every call of the script, every key of `tv.options` is a `TrackConfig` key that `checkConfig` accepts.

- [ ] **Step 1: Write the tests.**
- [ ] **Step 2: Run them**: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-genotypes-privacy.test.ts tests/browser-session.test.ts tests/mask-exports-links.test.ts`. Expected: PASS. A failure is a leak in an earlier task: fix it there in this task and name the commit it fixes in the report.
- [ ] **Step 3: VERIFY.** Expected: PASS.
- [ ] **Step 4: Commit**

```bash
git add tests/browser-genotypes-privacy.test.ts tests/browser-session.test.ts tests/mask-exports-links.test.ts
git commit -m "Test that no sample name, filter, sort or row position reaches a saved or emitted channel"
```

### Task 19: Docs, size rows, all gates and the 3f forecast

**Files:**
- Modify: `docs/reference/genome-browser.md`, `docs/reference/genome-browser-guide.md`, `docs/reference/genome-browser-cli.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, `docs/performance.md`, `CHANGELOG.md`, `CLAUDE.md`, `packages/genome-browser/size-budget.json` (the places of the spec, Docs to update)
- Modify: `tests/docs-genome-browser.test.ts` (a new `describe('genome browser release 3e docs')`), `tests/docs-genome-browser-guide.test.ts` (the fixture mock gains the `gt/` files if the guide example loads them)

**Interfaces:**
- Reference: a Genotypes section replaces "Sample columns are not drawn" (`:109`): the option, the 6 classes, row heights, scrolling, sort and filter, `GT_CELLS`, the 5,000-record cut, what never leaves memory; an `### Options of release 3e` table with `genotypes` and `sampleHeight` rows in the 6-column shape quoting the `checkConfig` messages; `VcfHeader.format`; the 3 Msgs; the JBrowse rows flagged unverified for the 2 multi-sample display names.
- UI spec: the 5 token rows of section 1 near `:70-75`; one `Call classes` row per theme in the color-vision table (`:165`) and a tritanopia note; the measured cross distance to `--ak-var-*`, 5.7 light and 7.7 dark; Pointer (`:575`), Footer (`:581`), the Variant row of Track menus (`:599`), Detail panel (`:606`), Share rules (`:617`), `interface Colors` (`:673`), the sentence "tracks never scroll inside" (`:729`) rewritten, Touch (`:745`), section 7 rows (`:762-763`) and bullets (`:776-777`), section 9 (`:791`, `:794`).
- `docs/performance.md`: `### Release 3e gates` with the 3 gates from the frozen file and `34 of 34`; the fill figures; the `gt1` result at 4x throttle (8 of 8 fail, 30 Hz at 1 px); the kept raster as the open route for slow machines; the size rows (entry, cap, row, size) of every row of `size-budget.json`, glob rows included.
- `CHANGELOG.md` under `## Unreleased`, inside the one `### Added: @nuin/genome-browser` heading: lines that name `genotypes`, `sampleHeight`, `genotypeView`, `VcfHeader.format`, `gtCap`, `gtNone` and `gtSvg`.
- CLI page: the `format` row's sample count and its warnings, and `genotypeSettings` in the skip list (`:193`). Guide: a genotype track example inside "Write the config".
- `CLAUDE.md`, the genome browser paragraph: `gt.ts` (worker only, imported by `host.ts` alone), the `genotypes` option, and the rule that sample names stay in memory.
- `size-budget.json`: each row rises to the next KiB above its measured size; a size above 94,208 takes 95,232, equal to the cap. The worker row rises to 39,936 or the next KiB above its size. `formats.js`, `jbrowse.js`, `cli.js`, `host-*.js` and the glob rows are measured and written.
- Docs tests, the 3e block: `Sample columns of VCF files` stays among the 37 pinned strings (`:242-244`); the new Never line matches `dialogs.ts`; the 5 call-class token rows of the UI spec, as the 3b mod-token test at `:361-374` does; the 2 option rows quoting `checkConfig`; the 3 gates of the frozen `-3e.json` with exact values and `34 of 34`; the size rows read from the live `size-budget.json` (size at most row, row at most cap); the UI spec holds the 4 Variant menu rows; the Unreleased section holds the 7 names, passes `BAN` and has one Added heading.

- [ ] **Step 1: Write the failing docs tests.**
- [ ] **Step 2: Run them to verify they fail**: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts`. Expected: FAIL on the 3e block.
- [ ] **Step 3: Write the docs and the size rows**, after the SIZE command at the branch head.
- [ ] **Step 4: Run every gate** (spec, Acceptance gates), each with the Node prefix:

```sh
npm test && npm run check && npm run check:quality && npm run test:coverage
AK_PORT=4193 npm run test:browser
npm run check:size && npm run check:package && npm run check:datasets && npm run sync:tokens -- --check && npm run build:demo
git diff <base> --stat -- src/genome src/tokens.json src/style.css    # prints nothing
```

Expected: all pass; coverage at or above 90 / 85 / 90 / 95; every entry at most 95,232 and `browser-worker.js` at most 41,984; genome-canvas `genome-worker.js` at its base size; `one-region.json` unchanged; Knip lists no `GT_*` name. The benchmark ran in Task 16; it runs again only when a later task changed `src/browser/draw/`, `track-view.ts` or `browser.ts`.

- [ ] **Step 5: Write the 3f forecast** (question 3) into the report: the 5 entries and the worker at the head, then `element.js` after 3f as head + 5,784 (L), + 5,952 (M) and + 6,672 (H), and the worker as head + 605, + 730 and + 805, each against 94,208, 95,232, 40,960 and 41,984. The controller sends it to the maintainer before the 3f spec.
- [ ] **Step 6: Commit**

```bash
git add docs CHANGELOG.md CLAUDE.md packages/genome-browser/size-budget.json tests
git commit -m "Document release 3e, record its gates and size rows, and raise the rows to the measured sizes"
```

### Final: whole-branch review (Opus)

- The reviewer reads the spec, this plan and `git diff <base>...HEAD`. It checks the Review Focus lines, the spec's Acceptance gates, the privacy channel table, the clean-room rule, the CLOSURE check and the stop rules.
- The PR body names the base SHA, the 34 of 34 gates, the size rows against the base, the 3f forecast of Task 19, and the re-pinned test lines with their reasons.
- After the review is clean, the controller asks the user to run `! rm -rf /Users/nuin/Projects/audit-corpora` (R11; question 5 approved the delete after the final review).

## Spec coverage

| Spec section | Tasks |
|---|---|
| Config and API shapes | 4 (options, checks, `GT_H`, height rule), 9 (`genotypeView`, R2) |
| VCF decode rules | 2, 5 (short rows, duplicates, 0 samples) |
| Reader and decode (question 4) | 3, 5 |
| Data flow, `GT_CELLS` | 3, 4 (`DRAWN`), 5 |
| Pane cap | 10 |
| Drawing: layout, fill, marks, density | 6, 7, 9 |
| Pointer readout and hits | 8, 9 (click) |
| Legend | 9, 10 (cap note) |
| Detail panel | 12 |
| Track menu | 12 |
| Keyboard, wheel, touch and screen reader | 11, 12 (keys sheet) |
| Tokens and contrast (question 7) | 7, 19 (UI spec) |
| Messages | 9 (`gtNone`), 10 (`gtCap`), 13 (`gtSvg`) |
| Limits | 3, 5, 7, 10, 13 |
| Session and leak channels | 4, 9, 12 (share panel), 18 |
| Export | 13 |
| JBrowse import, CLI check | 14 |
| Fetch gate | none: no change (Global Constraints) |
| Interfaces for 3f to 3h | 5 (`GtCells`, `TrackInfo.samples`), 6 (`variantRows`, `GtView`), 10 |
| Files and hunks | every task's Files list |
| Docs to update | 17, 19 |
| Fixtures | 1, 15 (demo), 16 (bench) |
| Tests | 1 to 18 |
| Acceptance gates | 16, 19, final |
| Left to the builder | texts fixed in R13 and Tasks 9 to 13; `gt8` loci in 16; `cells` sizing in R4; candidate lists on the cell in 8; bcftools keywords in 1; JBrowse slots in 14; VCF 4.4 and 4.5 section numbers in 2 (re-read both PDFs and cite them in a `gt.ts` comment line); scrollbar look in R16; cohort fixture size in 1 |
