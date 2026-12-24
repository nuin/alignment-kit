# Genome browser release 3d implementation plan: structural variant arcs and BEDPE

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a VCF breakend pair, a BEDPE row and (under `arcs: 'on'`) a symbolic DEL, DUP or INV draw one arc each in the band on top of the `variant` track, colored by arc class, with stubs for far or other-contig ends, a pointer readout, keyboard reach and detail rows; BEDPE opens as a `variant` format, plain, gzip or bgzip with `.tbi` or `.csi`.

**Architecture:** one branch `feat/genome-browser-r3d`, Tasks 1 to 17 in order. The VCF reader gains `svFields` (`Mate.lead`, `Mate.right`, `Sv`); the new `BedpeReader` maps each row onto `VcfRecord` through `TabixFile` with `format: 'bedpe'`, which files a row under both anchors in memory. `src/browser/data/arcs.ts` holds the shared pieces 3e and 3f reuse (`endsOf`, `variantRows`, the limits); `src/browser/draw/arcs.ts` draws arcs, stubs, labels, CI bars and hit boxes inside `drawVariants`, per column, so `drawTrack`'s clip and the export path apply unchanged. The browser decides the band once per track (`arcBand`, latched under no `arcs` option) at both call sites of `trackScale`. 3d ships static: no new lazy chunk.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node, `worker: false`), Playwright (Chromium, WebKit), the headed Chromium benchmark, bash with bgzip, tabix and bcftools for fixtures. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-genome-browser-r3d-sv-arcs-design.md` (approved 2026-12-23; maintainer answers of 2026-12-23 recorded in it; binding). The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` and the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` also bind. Prototype: commit `613ef94` on branch `scratch/r3d-proto` (worktree `/Users/nuin/Projects/alignment-kit-r3d-proto`, read only). `git diff 1fe36e2 613ef94 -- src` is a starting patch for Tasks 2, 3, 5, 6 and 7; the spec (Approaches) lists the 6 places where it differs from this design, and each task below says which apply. Where this plan and the spec differ, the Plan rulings say why.

## Global Constraints

- Branch `feat/genome-browser-r3d` in its own worktree, cut from `origin/master` after PRs #67, #68 and #69 merge. The controller records the base SHA in the ledger. Implementers never rebase, merge or push. The PR carries no plan or spec commit: implementers read this plan and the spec by absolute path from the docs worktree the controller names.
- Line numbers are at the prep head `3df91e6`. `src/` on master equals it after the 3 merges: #67 adds docs only, and #69 edits only `vite.config.ts` and adds `tests/demo-workers.test.ts`. After a task edits a file, later tasks find code by name.
- Every `node`, `npm` or `npx` command runs as `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH <cmd>`. The default `node` is Node 26 and prints other gzip sizes.
- `AK_PORT=4193` for Playwright, the dev server and the benchmark. A benchmark run never overlaps another benchmark on the machine.
- SIZE command, run by each task that adds code to an entry, the worker or a lazy chunk:

```sh
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build >/dev/null && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r,readdirSync} from 'node:fs';const D='packages/genome-browser/dist/';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r(D+p),()=>readdirSync(D)))console.log(x.entry,x.gzip)"
```

- Baseline at `3df91e6` under Node 22.14.0 (gzip 9 of the static closure): `index.js` 79,164, `react.js` 80,232, `svelte.js` 80,032, `vue.js` 80,375, `element.js` 80,546, `formats.js` 22,103, `jbrowse.js` 6,694, `cli.js` 28,860, `browser-worker.js` 36,501, `genome-browser.global.js` 149,007, `style.css` 6,498, `selector-*.js` 5,303, `menu-*.js` 5,149, `dialogs-*.js` 3,959, `detail-*.js` 3,548, `host-*.js` 14,682; genome-canvas `genome-worker.js` 11,565. Task 1 Step 0 measures them again at the branch base; the measured base replaces this list in the ledger. Each task report lists the SIZE figures after the task.
- Stop rules (spec, Constraints): an entry above 95,232 or `browser-worker.js` above 41,984 stops the task; report the rows to the controller, who asks the maintainer. An entry above 94,208 is reported to the maintainer and the build goes on. The spec's estimate from this base: `element.js` about 82,918 (80,546 + 2,372), high end 83,678 (+3,132), part of it in the menu and detail chunks; the worker about 37,544, high end 37,825. A task whose `element.js` passes 83,678 says so in its report and goes on.
- `packages/genome-browser/size-budget.json`, `docs/performance.md`, `CHANGELOG.md`, `CLAUDE.md` and `docs/genome-browser-benchmark-results*.json` are edited only in Tasks 15 to 17. Before Task 17, `npm run check:size` fails once an entry passes its row (`element.js` row 80,896); that is expected.
- Caps: only the maintainer edits `packages/genome-browser/size-caps.json` and the caps in `scripts/check-size.mjs`.
- `src/genome/` is not edited: `git diff <base> -- src/genome` stays empty and genome-canvas `genome-worker.js` stays 11,565. `vcfSpan` (`src/genome/tabix.ts:71-75`) and `normContig` (`src/genome/contigs.ts:2`) are imported only.
- Zero runtime dependencies. No new fetch target: data are the URLs or `File`s the caller passes, with their index files. No file name, anchor or record value goes into the `gb` hash or the share link.
- No color, label or threshold means more than the arc class. Nothing names a derived SV type, pathogenicity, pass or fail. `tests/browser-ui.test.ts` keeps asserting no `pathogenic|benign` in the detail panel.
- Clean room: never open igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source. Allowed: the VCF 4.3, 4.4 and 4.5 specifications, the bedtools BEDPE page (`https://bedtools.readthedocs.io/en/latest/content/general-usage.html`), one published BEDPE data file of an SV caller (a data file or a format page, never the caller's source code), and the JBrowse 2 public config docs. No agent opens, lists or searches `/Users/nuin/Projects/audit-corpora`; only `scripts/similarity-audit.mjs` reads it (Task 16).
- 1 region, a file with no mate and no `arcs` option: same DOM, pixels, events, fetches and state as the base. `tests/fixtures/browser/one-region.json` stays byte for byte, and the 2b and 2c 1-region tests pass unchanged.
- Every new message is a `Msg` (`{what,cause,fix}`) in `src/browser/msg.ts`, listed in `MSG` (`src/browser/msgs.ts:3`), with a sample in `BRO` (`tests/messages.test.ts:15`). Messages, docs and notes pass `BAD` (`tests/messages.test.ts:16`) and hold no em or en dash. Commit messages name no AI tool or model.
- Source style of `src/`: dense, short names, many statements per line, few comments, DOM classes as whole string literals. Knip (`npm run check:quality`) flags an export that no module and no test imports: export a name only when another module or a test imports it.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Every task ends with `npm test` green (it fixes the tests its change breaks, in the same task), `npm run check` clean and `npm run check:quality` clean. Names that only 3e or 3f will import (`End`, `Ends`, `VariantRows`, `BAND_MAX`, `STRIP`, `BAND_H_MIN`) carry `/** @public */`, as `IdxBlock` does (`src/browser/names-index.ts:6`), so Knip keeps them.

## Review Focus

Failures the spec implies and its own test list does not exercise. Each line has its test in the owning task.

1. One line of a breakend pair is in the fetched window and its mate line is not: the arc (or stub) draws once from the record in hand, and when a pan brings the mate line in, still one arc draws for the key. Test: Task 7.
2. The selection is the second line of a pair, or the other view of a BEDPE row: the arc draws at 3 px, because the selected record's `endsOf` key equals the arc key. Test: Task 7.
3. `arcs` set to `'off'` while the band is latched, then back to Auto on a window with no breakend: the band goes, the marks return to h/2, and the latch does not come back until a breakend is fetched. Test: Task 9.
4. A mate named `1` on a `chr1` view, and a BEDPE row with chrom `1`: the ends match by `normContig`, so a true arc draws in the `chr1` column. Tests: Task 5 (`endsOf`), Task 7 (draw).
5. A malformed BEDPE row read through the indexed route on several pans and in 2 regions: `bedpeBad` fires once per track, without a line number, and counts each malformed line once. Tests: Task 3 (`bad()`), Task 12 (emit).
6. Export at 1 region of a variant track whose band shows: the SVG holds one `Q` path per drawn arc, because the figure builder (`browser.ts:972`) takes the same band rule as `update` (`browser.ts:434`). Test: Task 9.
7. The track height set under 34 px while the band is latched: no band, glyphs at h/2, and the legend note `Arcs need a track 34 px or taller`; back to 70 px, the band shows again. Tests: Task 9 (band), Task 12 (note).

## Plan rulings (2026-12-24)

- R1: the fixture task comes first (Task 1). The spec lists fixtures in its closing lane, but the format, data and draw tests of Tasks 2 to 8 read `tests/fixtures/browser/svs/`. Cost: none.
- R2: the `svs` records are fixed text written by `browser-fixtures.mjs --svs`, with no random numbers; seed 20261217 drives only the `arcs` bench mode (Task 15). The spec gives the seed to `svs`, but every `svs` record is listed by hand, so a PRNG would only fill QUAL. Cost if wrong: one QUAL column.
- R3: the 6 route windows are written by the fixture task into `tests/fixtures/browser/svs/planted.json` (`windows`), and later tests read them from there. They must hold: (a) both feet of the deletion-like pair `chr1:1000`/`chr1:5001`; (b) the foot at 38,000 of the far pair and not its foot at 1,000; (c) the chr2 end of the chr1 to chr2 pair; (d) a chr2 window that holds anchor 2 of the BEDPE chr1 to chr2 row and no anchor 1, so the plain index prints nothing there and the mirror prints the row; (e) a window with no record; (f) the zero-length anchor and the row with 2 extra columns. The spec asks for "the empty output of the plain BEDPE on its anchor-2 contig", but its row list puts anchor 1 of one row on chr2, so chr2 is in the plain index; window (d) pins the same rule. The `noContig` branch (`host.ts:325`) is the path VCF tests already cover. Cost: no BEDPE fixture reaches `noContig`.
- R4: the mirrored fixture is built from the rows of `svs.bedpe` that have 6 or more columns and start2 at most end2: `awk -F'\t' '/^(#|track|browser)/||NF>=6&&$5<=$6' svs.bedpe |` the spec's mirror recipe. The recipe swaps columns 3 and 6 of a 5-column row into an empty end, which `tabix -p bed` rejects. The route gate still compares equal records, since both malformed rows are skipped in every route. The reference keeps the spec's recipe unchanged. Cost: none.
- R5: `VariantData.breakends` is optional (`breakends?:number`); `variantData` always sets it and the band rule reads `(d.breakends??0)>0`. The spec types it `number`, which would force edits to the 4 `type:'variant'` literals in `tests/browser-draw.test.ts` (3) and `tests/browser-size.test.ts` (1). Cost: 1 `??`.
- R6: `TabixFile.dropped()` returns `{n:number;line:number;text:string}|undefined`, `text` being the first dropped line cut to 200 characters, so `BedpeReader.bad()` names the cause of the first one (the spec's shape has no `text`). On the indexed route `BedpeReader` counts distinct malformed line texts seen so far in a `Set<string>`, without a line number, so a row read again by a pan or a second region counts once. Cost: one field and one set.
- R7: the BEDPE `why` texts are fixed: `fewer than 6 columns`, `start1 must be a whole number from 0 to end1`, `start2 must be a whole number from 0 to end2`. The first that applies is the cause. An unknown anchor (chrom `.` or start `-1`) is never malformed.
- R8: the band latch is a public field `band=false` on `TrackView`. `arcBand` (Task 9) sets it when `arcs` is unset and the band shows; `setOptions` (`browser.ts:580`) clears it when `'arcs' in p`, and `reopen` (`browser.ts:553`) clears it. A reload builds a new `TrackView` (`browser.ts:516`), so its latch starts false. Under `'on'` and `'off'` the latch is not read. Cost: one field.
- R9: one band rule serves both call sites of `trackScale`, `update` (`browser.ts:434`) and the export figure (`browser.ts:972`). The spec names `:430` only; without the figure site, a 1-region export would draw no arcs while the screen does. Cost: none in bytes beyond the shared helper.
- R10: a menu change of `arcs` on a variant track without `options.height` sets the default height of the new value, 70 or 88 large for `'on'` or a BEDPE track, else 40 or 50, as `frames` does for a sequence track (`browser.ts:596`, `setHeight(seqHeight(...))`). The spec fixes the default heights and says a set `height` wins, and is silent on a menu change. Cost: about 40 entry bytes.
- R11: a true arc or a stub is decided by geometry alone: a true arc draws when both ends lie on the column contig and the far foot's x lies from -W to 2W, else the end in view draws a stub. `drawTrack` sees one column, so it cannot tell that an end lies in another column; the spec's "an end in another column draws a stub" holds whenever that column's region is farther than one column width. Cost: 3f's link pass also meets clipped true arcs between near columns.
- R12: the join and strand texts live in `data/arcs.ts` as `joinText(m:Mate,mate:string):string|undefined` and `strands(m:Mate):string|undefined`, shared by the readout (entry) and the detail panel (detail chunk). `data/arcs.ts` is in the entry closure, so the detail chunk imports it from the shared chunk that the entry has already loaded: no new fetch. Cost: none.
- R13: `Item` gains `mate?:string` (the mate locus, `chr2:3,000`) and `single?:true`, so `say` can write `, single breakend` (the spec names only `mate`). Cost: one field.
- R14: `drawArcs` decides its classes from `o.arcs`: under `'on'` all 4 classes draw, otherwise `bnd` only. The band shows at all only when `o.band` is set, which the browser sets from `arcBand`. With `o.band` unset `drawArcs` does not run and `Drawn.arcs` stays unset.
- R15: CI bars: `ci` draws at foot `a`; `ce` draws at foot `b` of a symbolic DEL, DUP or INV only. A breakend draws its own CIPOS; its mate's CIPOS belongs to the mate line.
- R16: the docs test of the prep size rows (`tests/docs-genome-browser.test.ts:456`) reads the live `size-budget.json`, as the spec says of the 3b and 3c tests; at the prep head the 3b and 3c tests already compare to their caps. Task 17 turns the prep test into the 3c form (size at most row, row at most cap) and the new 3d test reads the live file. Cost: none.
- R18: the release 3d UI tests (Tasks 9 to 12) go in a new `tests/browser-svs.test.ts`, with `mk` (`tests/browser-ui.test.ts:38`), `until` (`:51`) and their setup lines copied at its top, instead of near `browser-ui.test.ts:374`. That file is 1 of the largest in the suite and the prep PR already edited 18 places in it. The re-pins of existing `browser-ui` lines stay in `browser-ui.test.ts`. Cost: none.
- R19: Task 4 (config) runs before Task 5 (host), since the host's `fm==='bedpe'` branch needs `'bedpe'` in `Format`. The spec's lane F puts host and data before the UI lane.
- R17: `svFields` and the BEDPE row parser stay module-private. Tests reach them through `VcfReader.records` and `BedpeReader.records` with in-memory input, so Knip needs no extra export.

## Order and models

| Order | Task | Implementer and reviewer |
|---|---|---|
| 1 | `svs` fixtures and their expected texts | Sonnet |
| 2 | VCF SV fields | Sonnet |
| 3 | BEDPE reader and the two in-memory anchors | Sonnet |
| 4 | Config, session and track view options | Sonnet |
| 5 | Arc ends, the row model and the worker data | Sonnet |
| 6 | `Painter.curve` and the draw types | Sonnet |
| 7 | Arcs in the band | Sonnet |
| 8 | Stubs, labels, CI bars and hits | Sonnet |
| 9 | The band in the view and in the export | Sonnet |
| 10 | Pointer readout, keyboard items and the say text | Sonnet |
| 11 | Detail panel rows | Sonnet |
| 12 | Menu row, legend keys and notes, `bedpeBad` | Sonnet |
| 13 | JBrowse import and CLI check | Sonnet |
| 14 | Playwright spec | Sonnet |
| 15 | Benchmark gates | Sonnet |
| 16 | Similarity screen | Sonnet |
| 17 | Docs, size rows, re-pins and all gates | Sonnet |
| final | Whole-branch review | Opus |

---
### Task 1: `svs` fixtures and their expected texts

**Files:**
- Modify: `scripts/browser-fixtures.sh` (usage at `:2` and `:6`, `need` at `:7`, a new `svs` branch beside the `reads` and `mods` branches)
- Modify: `scripts/browser-fixtures.mjs` (usage at `:2` and `:7`, a new `--svs` block after the `--mods` block at `:145-167`)
- Create: `tests/fixtures/browser/svs/` with `svs.vcf`, `svs.vcf.gz`, `svs.vcf.gz.tbi`, `svs.bedpe`, `svs.bedpe.gz`, `svs.bedpe.gz.tbi`, `svs.mirror.bedpe.gz`, `svs.mirror.bedpe.gz.tbi`, `svs.query.txt`, `svs.windows.txt`, `planted.json`
- Test: `tests/browser-fixtures.test.ts` (a new `describe('svs fixtures')`)

**Interfaces:**
- Produces `tests/fixtures/browser/svs/planted.json`:

```ts
{sha256:{'svs.vcf':string;'svs.bedpe':string};contigs:{chr1:40000;chr2:12000};
 windows:string[];                       // 6 loci, 1-based inclusive, in the order (a) to (f) of ruling R3
 vcf:{id:string;contig:string;pos:number;arc:'del'|'dup'|'inv'|'bnd'|null;feet:[number,number]|[number]|null;lead?:boolean;right?:boolean;single?:'left'|'right';mate?:{contig:string;pos:number}}[];
 bedpe:{name:string;line:number;known:0|1|2;bad?:string;feet:[number,number]|null}[]}
```

- `feet` are the 0-based boundaries of the spec (Drawing, "Feet are 0-based boundaries"), computed by the generator from the spec's rules and never by `src/`. Tasks 2, 3, 5 and 7 read `vcf`, `bedpe` and `windows` from this file.
- Record IDs that later tasks name: `del1` (precise `<DEL>` with END), `del2imp` (IMPRECISE `<DEL>` with CIPOS and CIEND), `dup1` (`<DUP>` with SVLEN only), `inv1`, `ins1` (symbolic `<INS>` with SVLEN), `ins2` (sequence insertion); the 4 same-contig pairs with MATEID, one per bracket form of the first line, `fA1`/`fA2` (`t[p[` and `]p]t`), `fB1`/`fB2` (`t]p]` both), `fC1`/`fC2` (`]p]t` and `t[p[`), `fD1`/`fD2` (`[p[t` both); `far1`/`far2` at 1,000 and 38,000; `x1`/`x2` from chr1 to chr2 (`x2` at chr2:3,000); `nomate`, `orphan`, `two` (MATEID with 2 IDs), `impbnd` (IMPRECISE with CIPOS); singles `sR1` `A.`, `sL1` `.A`, `sL2` `.TGCA`, `sR2` `TCC.`; `delneg` (END below POS), `delboth` (POS 20,000, END=21000, SVLEN=-500); `alias` (mate `1:...`), `unplaced` (mate on `chrUn`), `tel` (mate at position 0), `ctg` (mate `<ctg1>`); `twoalt` (2 ALTs, 4 CIPOS values), `lenpos` (SVLEN=500), `lenneg` (SVLEN=-500), `multi` (multi-ALT BND with 2 mates); `dl1` `chr1:1000 C C[chr1:5001[` and `dl2` `chr1:5001 T ]chr1:1000]T`.
- BEDPE names: `p1` (same contig), `p2` (chr1 to chr2, anchor 2 at chr2:3,001-3,100, with 2 extra columns), `p3` (anchor 1 on chr2), `dots` (`.` name, score and strands), `zero` (zero-length anchor), `half` (anchor 2 `.` and -1), 2 malformed rows (one of 5 columns, one with start2 above end2), a `#` comment, a `track` line, and the row `chr1 999 1000 chr1 5000 5001 . . + -` (name `.`).

- [ ] **Step 0: Record the base**

Run the SIZE command and `git rev-parse HEAD`; write both into the ledger. Run `for t in node bgzip tabix bcftools; do command -v $t; done` (4 paths).

- [ ] **Step 1: Write the failing tests** in `tests/browser-fixtures.test.ts`:

```ts
describe('svs fixtures',()=>{
  const D='tests/fixtures/browser/svs/',P=JSON.parse(read(D+'planted.json'));
  it('holds 11 files under 64 KiB in all, with the planted sha256 of both text inputs',()=>{/* readdirSync(D) has the 11 names; sum of sizes < 65536; sha256(svs.vcf) and sha256(svs.bedpe) equal P.sha256 */});
  it('ties every planted VCF record to a line of the bcftools text',()=>{/* each P.vcf entry: a line of svs.query.txt with its CHROM, POS and ID; P.vcf.length equals the data lines of svs.vcf (about 30) */});
  it('lists 6 windows and a tabix output of each of the 4 indexed files for each window',()=>{/* P.windows.length 6; svs.windows.txt holds a "## <file> <window>" header for svs.vcf.gz, svs.bedpe.gz and svs.mirror.bedpe.gz in each window */});
  it('window (d): the plain BEDPE prints nothing and the mirror prints row p2',()=>{/* section "## svs.bedpe.gz "+P.windows[3] is empty; the mirror section holds 1 line whose name column is p2 */});
  it('plants the deletion-like pair and its BEDPE row with equal feet 1000 and 5000',()=>{/* P.vcf dl1 and dl2 feet sorted [1000,5000]; the P.bedpe row on line of "chr1\t999\t1000\tchr1\t5000\t5001" has feet [1000,5000] */});
});
```

The existing test of the whole fixture set (`tests/browser-fixtures.test.ts:146-149`, under 3 MiB) stays and must pass.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-fixtures.test.ts -t "svs fixtures"`
Expected: FAIL, `ENOENT` on `planted.json`.

- [ ] **Step 3: Implement the mode**

- `browser-fixtures.sh svs <outdir>`: `need="node bgzip tabix bcftools"`. It runs `node scripts/browser-fixtures.mjs <outdir> --svs`, then `bgzip -c svs.vcf > svs.vcf.gz && tabix -p vcf svs.vcf.gz`, `bgzip -c svs.bedpe > svs.bedpe.gz && tabix -p bed svs.bedpe.gz`, the mirror of ruling R4 into `svs.mirror.bedpe.gz` with `tabix -p bed`, `bcftools query -f '%CHROM\t%POS\t%ID\t%REF\t%ALT\t%INFO/SVTYPE\t%INFO/END\t%INFO/SVLEN\t%INFO/MATEID\t%INFO/CIPOS\t%INFO/CIEND\t%INFO/IMPRECISE\n' svs.vcf.gz > svs.query.txt`, and `tabix <file> <window>` for each file and window into `svs.windows.txt`, each section under its `## <file> <window>` line. Then the generator's second pass writes the sha256 values into `planted.json`.
- `browser-fixtures.mjs --svs`: writes `svs.vcf` (VCFv4.3 header with `##contig` lines for chr1 40,000 and chr2 12,000, `##INFO` lines for SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT and IMPRECISE, `##ALT` lines for DEL, DUP, INV and INS; records sorted by contig then POS) and `svs.bedpe` (sorted `-k1,1 -k2,2n`) as fixed text (ruling R2), and `planted.json` with the expected feet. The flag takes no value, so the `rv` parse at `:6` stays.
- Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH bash scripts/browser-fixtures.sh svs tests/fixtures/browser/svs`. A second run gives the same bytes (`git status --short tests/fixtures/browser/svs` empty after a commit and a rerun).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/browser-fixtures.sh scripts/browser-fixtures.mjs tests/fixtures/browser/svs tests/browser-fixtures.test.ts
git commit -m "Add the svs fixtures: structural variant VCF records, BEDPE rows, the mirrored file and their expected texts"
```

### Task 2: VCF SV fields

**Files:**
- Modify: `src/formats/vcf.ts` (`VcfRecord` `:7`, the mate line `:47`, new `Mate`, `Anchor`, `Sv`, a private `svFields`)
- Modify: `src/formats.ts:17` (export `type Mate`, `type Sv`, `type Anchor`)
- Test: `tests/formats-text.test.ts` (a new `describe('VCF SV fields')`; re-pin `:178` and every other `mate` pin that `grep -n "mate" tests/formats-text.test.ts` finds)

**Interfaces:**
- Produces, in `vcf.ts`, the `Mate`, `Anchor` and `Sv` interfaces and the `VcfRecord` line of the spec (Design, Config and API shapes), with their JSDoc as written there. `sv` is set only when at least one of its fields is set, and `mate` only when the bracket parses, so a record without SV fields keeps the shape of the base.
- `svFields` runs on a record whose class is `bnd` or `sv`, or whose INFO holds SVTYPE. It reads the first ALT (`a0`), with the rules of the spec table (VCF parse rules): `type` from INFO SVTYPE when it is a string, else the tag of a symbolic ALT up to its first colon; `end` from INFO END when it is an integer; `len` the absolute value of the first SVLEN value when it is an integer; `ci` and `ce` the first 2 integers of CIPOS and CIEND, nothing when fewer than 2 parse; `mateId` MATEID split on commas; `event` as given; `imprecise: true` when INFO IMPRECISE is `true`; `single` for a `bnd` ALT with no bracket, `'left'` when it starts with `.`, `'right'` when it ends with `.`.
- The mate line uses the spec's regex `/^([^[\]]*)([[\]])([^[\]]+):(\d+)\2([^[\]]*)$/`: `contig` group 3, `pos` group 4, `lead` true when group 1 is not empty, `right` true when group 2 is `[`. No match gives no mate.
- Prototype: `613ef94` `vcf.ts` reads CHR2 and END of a `<TRA>` as a mate; this design does not (spec, Non-goals).

- [ ] **Step 1: Write the failing tests**

```ts
describe('VCF SV fields',()=>{
  const F1=['13\t123456\tbnd_U\tC\tC[2:321682[','2\t321682\tbnd_V\tT\t]13:123456]T','2\t321681\tbnd_W\tG\tG]17:198982]','13\t123457\tbnd_X\tA\t[17:198983[A','17\t198982\tbnd_Y\tA\tA]2:321681]','17\t198983\tbnd_Z\tC\t[13:123457[C'];
  it('reads lead and right of the 6 lines of VCF 4.3 section 5.4 figure 1',()=>{/* U T T, V F F, W T F, X F T, Y T F, Z F T; mates 2:321682, 13:123456, 17:198982, 17:198983, 2:321681, 13:123457 */});
  it('gives each svs.vcf record the mate and sv fields of the bcftools text and planted.json',()=>{/* every planted vcf entry: mate {contig,pos,lead,right} as planted; sv.type, end, len, mateId, ci, ce, imprecise from the svs.query.txt columns */});
  it('reads the plain and the bgzip svs.vcf alike in every planted window',()=>{/* VcfReader of svs.vcf and of svs.vcf.gz+.tbi: toEqual for each of the 6 windows */});
  it('takes the first 2 CIPOS values and gives nothing for 1',()=>{/* twoalt ci [a,b] of its first 2 values; CIPOS=-10 alone: sv.ci undefined */});
  it('stores |SVLEN| for both signs',()=>{/* lenpos and lenneg: sv.len 500 */});
  it('keeps colons in a mate contig, a <ctg1> mate and a mate at position 0',()=>{/* N[HLA-A*01:01:01:01:123[ gives contig HLA-A*01:01:01:01 and pos 123; ctg: contig <ctg1>, pos 1; tel: pos 0 */});
  it('gives <BND> class sv and no mate, and a multi-ALT breakend the mate of its first ALT',()=>{});
  it('sets single from a bracketless breakend: right for A. and TCC., left for .A and .TGCA',()=>{});
  it('leaves sv and mate unset on a record without SV fields',()=>{/* an snv of tests/fixtures/browser/variants.vcf: 'sv' in r false, 'mate' in r false */});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-text.test.ts -t "VCF SV fields"`
Expected: FAIL, `lead` undefined on U.

- [ ] **Step 3: Implement** `Mate`, `Anchor`, `Sv`, `svFields` and the mate regex in `vcf.ts`. First re-read the VCF 4.3 section 5.4 table and figure 1, and the section numbers of VCF 4.4 and 4.5 that the spec quotes (Left to the builder); the report lists any number that differs, and the 3 type exports in `src/formats.ts`. Re-pin `tests/formats-text.test.ts:178` and the other `mate` pins: each gains `lead` and `right` as the bracket gives them.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command (spec: part of the worker's +1,043 and `formats.js` +456).

- [ ] **Step 5: Commit**

```bash
git add src/formats/vcf.ts src/formats.ts tests/formats-text.test.ts
git commit -m "Read the VCF SV fields: mate orientation from the 4 bracket forms, SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT, IMPRECISE and single breakends"
```

### Task 3: BEDPE reader and the two in-memory anchors

**Files:**
- Create: `src/formats/bedpe.ts`
- Modify: `src/formats/tabix-file.ts` (`TabixOptions.format` `:12`, `COLS` `:20`, `mem()` `:45-67`, a new `dropped()`)
- Modify: `src/formats/errors.ts:16` (`TBX` gains `bedpe:'bed'`)
- Modify: `src/formats.ts` (export `BedpeReader`)
- Test: `tests/formats-text.test.ts` (a new `describe('BEDPE')`), the test file that pins `FIX.noIndex` and `FIX.tooLarge` (`grep -ln "tooLarge" tests`)

**Interfaces:**
- Consumes: `Mate`, `Anchor`, `Sv`, `VcfRecord` (Task 2); `normContig` from `src/genome/contigs.ts`.
- Produces, `bedpe.ts`, the class of the spec (Config and API shapes):

```ts
export class BedpeReader{
  constructor(data:Input,index?:Input,o?:Omit<TabixOptions,'format'>&OpenOptions);
  names(sig?:AbortSignal):Promise<string[]>;
  records(contig:string,start:number,end:number,o?:QueryOptions&{all?:boolean}):Promise<VcfRecord[]>;
  bad():{n:number;why:string;line?:number}|undefined;
}
```

- `tabix-file.ts`: `format?:'vcf'|'bed'|'gff'|'bedpe'`; `COLS.bedpe` holds the BED columns of anchor 1 and marks a second anchor at columns 4 to 6; `dropped():{n:number;line:number;text:string}|undefined` (ruling R6). In memory, `mem()` files each `bedpe` data line under anchor 1 when it is known and under anchor 2 when it is known, on one contig or 2, and counts a line with fewer than 6 columns or a known anchor that breaks the rule below. For other formats `dropped()` returns `undefined`. A set `format` keeps fixing columns 1 to 3 over the index header (`:35` before `:100`).
- Row rules (spec, BEDPE parse rules): an anchor is unknown when its chrom is `.` or its start is `-1`. A known anchor needs integer start and end with 0 at most start and start at most end. Malformed rows carry the `why` texts of ruling R7. A row with no known anchor gives nothing and counts nothing.
- The record of a row seen from anchor k, the other anchor o: `contig`, `start` from anchor k; `end` its end, or start plus 1 for a zero-length anchor; `pos` start plus 1; `ref` `.`; `alt` `[`${o.chrom}:${o.start+1}-${o.end}`]`, or `[`${o.chrom}:${o.start+1}`]` when `o.end-o.start<=1`; `id` the name, `''` for `.`; `qual` the score when finite, else `null`; `filter` `.`; `cls` `'bnd'`; `info` `{name, score, field11, ...}` as given, `.` values skipped; `mate` `{contig:o.chrom,pos:o.start+1,lead,right}` with `lead` from anchor k's strand (`+` true, `-` false, `.` unset) and `right` from anchor o's strand (`-` true, `+` false, `.` unset); `sv` `{anchors}`, both anchors with their strands sorted by `normContig` then start; `samples` `''`. A strand other than `+`, `-` or `.` reads as `.`. A row with one known anchor gives one record on it with no `mate` and `sv.anchors` unset.
- Views and dedupe: a view is built from the anchor whose chrom equals `contig` and that overlaps the window; when both do, from the first of the sorted anchors. Without `all`, views sharing the key of both sorted anchors with their strands and the name keep the first. `all: true` skips the dedupe and builds a view from each overlapping anchor.
- `bad()`: in memory, from `dropped()` with the `why` of its `text` and its `line`; on the indexed route, from the set of ruling R6 with no `line`. `undefined` when nothing was dropped.
- Prototype: `613ef94` gave a same-contig row class `sv` over both anchors and had no strands, dedupe, unknown anchors or `bad()`; none of that stays.

- [ ] **Step 1: Write the failing tests**

```ts
describe('BEDPE',()=>{
  it('maps a row onto a record seen from each anchor',()=>{/* text row "chr1\t999\t1000\tchr1\t5000\t5001\tdl\t7\t+\t-": window chr1:1-2000 gives pos 1000, start 999, end 1000, alt ['chr1:5001'], cls bnd, id 'dl', qual 7, mate {contig chr1,pos 5001,lead true,right true}, sv.anchors sorted; window chr1:4001-6000 gives pos 5001, mate pos 1000, lead false, right false */});
  it('maps each strand pair to lead and right as the spec table does',()=>{/* (+,-) T T; (+,+) T F; (-,+) F F; (-,-) F T; (.,-) unset T; (+,.) T unset; a strand "x" reads as "." */});
  it('treats chrom "." or start -1 as unknown: one record and no mate, or no record for none',()=>{});
  it('draws a zero-length anchor as 1 base at its start and writes its alt as one position',()=>{});
  it('skips #, track and browser lines, keeps field11 and field12, and leaves "." values out of info',()=>{});
  it('counts malformed rows and names the first cause and its line in memory',()=>{/* svs.bedpe: bad() {n:2, why:'fewer than 6 columns', line:<its 1-based line>} */});
  it('counts each malformed line once on the indexed route, with no line',()=>{/* a bgzip file read in 2 windows that both hold the bad row: bad().n 1 after both, line undefined */});
  it('keeps one view per row without all, and both with all',()=>{/* p1 with both anchors in one window: 1 record; {all:true}: 2 */});
  it('returns equal records from svs.bedpe in memory and the mirrored indexed file for all 6 windows',()=>{/* compare contig,pos,start,end,id,qual,cls,alt,mate,info,sv.anchors */});
  it('returns from the plain indexed file the rows tabix printed, equal to the in-memory records, and none in window (d)',()=>{/* each window: length = distinct rows of the "## svs.bedpe.gz <w>" section; each record toEqual one in-memory record; windows[3]: [] */});
});
it('gives a BEDPE file tabix -p bed and the BED command when too large',()=>{/* FIX.noIndex('a.bedpe.gz','bedpe') contains "tabix -p bed 'a.bedpe.gz'"; FIX.tooLarge('a.bedpe','bedpe') holds the BED recipe of TBX.bed */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/formats-text.test.ts -t BEDPE`
Expected: FAIL, `BedpeReader` is not exported.

- [ ] **Step 3: Implement** `bedpe.ts`, the `tabix-file.ts` changes, `TBX.bedpe` and the export. First check the strand convention against one published BEDPE data file of an SV caller (a data file or a format page, never the caller's source): the strand table stands if a deletion reads `+ -` there. The report names the file and what it showed; a deletion that reads otherwise stops the task.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command (spec: `formats.js` about +490 for `bedpe.ts`).

- [ ] **Step 5: Commit**

```bash
git add src/formats tests
git commit -m "Add BedpeReader: BEDPE rows as variant records seen from each anchor, both anchors held in memory, strands to mate orientation, malformed rows counted"
```

### Task 4: Config, session and track view options

**Files:**
- Modify: `src/browser/types.ts:5` (`Format` gains `'bedpe'`), `:7` (`TrackConfig.arcs` with the spec's JSDoc)
- Modify: `src/browser/config.ts` (`FMT` `:11` gains `[/\.bedpe(\.b?gz)?$/,'bedpe']`; `TYPE` `:12` gains `bedpe:'variant'`; the `Cannot tell the format` fix at `:71` lists `.bedpe` after `.bed`; `ALLOWED` `:121` gains `arcs:['on','off']`; the `en(...)` checks at `:186` gain `en(t.arcs,p+'arcs',ALLOWED.arcs,"arcs: 'off'")`)
- Modify: `src/browser/session.ts:9` (`STATE_KEYS` gains `'arcs'` at its end)
- Modify: `src/browser/track-view.ts` (`FORMAT` `:28` gains `bedpe:'BEDPE'`; the option cleaning at `:107` drops an `arcs` outside `ALLOWED.arcs`; the default height at `:112` goes through a new `varHeight`)
- Test: `tests/browser-config.test.ts`, `tests/browser-session.test.ts`, re-pin `tests/browser-reads.test.ts:764` (`ALLOWED` gains `arcs`) and every pin of the `Cannot tell the format` text (`grep -rn "Use a known suffix" tests`)

**Interfaces:**
- Produces, in `track-view.ts`:

```ts
/** The default height of a variant track: 70, or 88 large, when `arcs` is 'on' or the format is bedpe; else 40 or 50. */
export const varHeight=(arcs:TrackConfig['arcs'],f:Format|undefined,large:boolean):number;
```

- `checkConfig` gives `badKey`'s message `tracks[0].arcs: "x" is not 'on' or 'off'` for a wrong value. `arcs` on a track that is not a variant track stays and does nothing.
- `ENUM` (`session.ts:12`) spreads `ALLOWED`, so `arcs` round trips in the hash with no more code. It is written only when set.
- Task 12 imports `varHeight` for ruling R10.

- [ ] **Step 1: Write the failing tests**

```ts
it('infers bedpe from .bedpe, .bedpe.gz and .bedpe.bgz, as a variant track, and tries .tbi then .csi for the gzip names',()=>{/* resolve 3 urls: format bedpe, type variant; indexCandidates('x.bedpe.gz','bedpe') ['x.bedpe.gz.tbi','x.bedpe.gz.csi']; 'x.bedpe' []; 'x.bed.gz' still bed */});
it('loads a {text, format: "bedpe"} track in memory',()=>{});
it('refuses a wrong arcs value with the badKey text and keeps arcs on a signal track',()=>{/* checkConfig({tracks:[{url:'a.vcf.gz',arcs:'x'}]})[0].message === 'tracks[0].arcs: "x" is not \'on\' or \'off\''; a .bw track with arcs 'on': no error, options.arcs 'on' */});
it('lists .bedpe in the Cannot tell the format fix',()=>{});
it('defaults a variant track to 70 px (88 large) under arcs on or for bedpe, else 40 (50); a set height wins',()=>{/* varHeight('on','vcf',false) 70; (undefined,'bedpe',true) 88; (undefined,'vcf',false) 40; ('off','vcf',true) 50; a TrackView with height 33 and arcs 'on': height 33 */});
it('drops an arcs value outside ALLOWED in the track view, as for junctions',()=>{});
```

In `tests/browser-session.test.ts`: `arcs: 'on'` and `arcs: 'off'` round trip through the hash; the `ALLOWED` loop at `:498` covers `arcs` with no edit, and its 0.7.0 `live` line builds from every `ALLOWED` entry (check it still passes).

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-config.test.ts tests/browser-session.test.ts`
Expected: FAIL, format `undefined` for `.bedpe`.

- [ ] **Step 3: Implement** the edits listed under Files. Re-pin `tests/browser-reads.test.ts:764` to the `ALLOWED` of the base plus `arcs:['on','off']` at its end, and the suffix pins.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. `tests/fixtures/browser/one-region.json` unchanged (`git status --short tests/fixtures` empty).

- [ ] **Step 5: Commit**

```bash
git add src/browser/types.ts src/browser/config.ts src/browser/session.ts src/browser/track-view.ts tests
git commit -m "Add the bedpe format and the arcs option of variant tracks: inference, checks, state key and default heights"
```

### Task 5: Arc ends, the row model and the worker data

**Files:**
- Create: `src/browser/data/arcs.ts`
- Modify: `src/browser/data/types.ts:42` (`VariantData` gains `breakends?:number` (ruling R5) and `bad?:{n:number;why:string;line?:number}`)
- Modify: `src/browser/host.ts` (`variantData` `:53-56` gains a 4th argument `bad?`; a `bedpe` branch in `make` after the VCF branch `:141-152`)
- Test: `tests/browser-data.test.ts` (a new `describe('arc ends')`), `tests/browser-worker.test.ts` (a new `describe('SV and BEDPE tracks')`)

**Interfaces:**
- Consumes: `Mate`, `Sv`, `VcfRecord` (Task 2), `BedpeReader` (Task 3), `'bedpe'` in `Format` (Task 4).
- Produces, `data/arcs.ts`, the block of the spec (Config and API shapes) verbatim: `ArcClass`, `End`, `Ends`, `endsOf`, `VariantRows`, `variantRows`, `ARC_MAX=500`, `BAND_MAX=40`, `STRIP=22`, `BAND_H_MIN=34`. Plus (ruling R12):

```ts
/** `+ -` for this side and the mate side, `.` for an unset side: this is `+` when `lead`, the mate `-` when `right`. Undefined when both are unset. */
export function strands(m:Mate):string|undefined;
/** The join of the bracket form, with `mate` the mate locus text. Undefined unless `lead` and `right` are both set. */
export function joinText(m:Mate,mate:string):string|undefined;
```

- `joinText` returns `` `${lead?'after':'before'} this base: ${mate} and the bases to its ${right?'right':'left'}${lead===right?'':', reverse complemented'}` ``, which gives the 4 texts of the spec (UI, Join texts).
- `variantRows(h,on)`: with `on` and `h>=BAND_H_MIN`, `band=min(BAND_MAX,h-STRIP)`, `mark=band+11`, `free=band+22`; else `{band:0,mark:h/2,free:h}`.
- `endsOf(r)`:
  - `bnd` with a `mate`: `c:'bnd'`; `a` the own foot, POS when `lead` is true, else POS minus 1; `b` on the mate contig, p minus 1 unless `right` is false, then p.
  - `bnd` with `sv.single`: `a` at POS when `single` is `'right'`, else POS minus 1; `open` the `single` value; no `b`.
  - A BEDPE record (`sv.anchors`): each anchor's foot is its end when its strand is `+`, its start when `-`, `floor((start+end)/2)` when `.`, with a zero-length anchor taken as 1 base at its start. `a` is the anchor of this view, `b` the other.
  - `sv` with `sv.type` before its first colon `DEL`, `DUP` or `INV`: `c` `'del'`, `'dup'` or `'inv'`; `a` at `r.start+1`, `b` at `r.end`, on `r.contig`; undefined when `r.end-r.start-1<=1`.
  - Otherwise, and for a record with one end and no `single`, undefined.
  - `key`: the class, then the 2 ends as `` `${normContig(contig)}:${at}` ``, sorted, joined with `|`; a single breakend keys on its class, its one end and its `open` side. No ID, MATEID, name or strand enters the key.
- `host.ts`: `variantData` sets `breakends` to the count of records with a `mate` or `sv.single`, before the 5,000 cut, and `bad` when given. The `bedpe` branch builds `BedpeReader` through `tabixed`, gives `info` `{contigs,...ix}`, `get` passes `f.bad()` to `variantData`, `none` gives `variantData([],j,c)`, and `one` re-reads with `{...q(c),all:true}`, finds the record by the host `variantKey` and returns `{kind:'variant',record:r,info:{}}`. `transferList` and the 3c gate stay as they are.

- [ ] **Step 1: Write the failing tests**

```ts
describe('arc ends',()=>{
  it('puts the feet of every planted svs.vcf record where planted.json does',()=>{/* VcfReader(svs.vcf) over chr1 and chr2: endsOf(r) feet sorted equal planted feet; arc null gives undefined */});
  it('puts BEDPE feet by the strand table, and the midpoint for "."',()=>{/* the 4 strand pairs and 2 "." cases on text rows */});
  it('gives both lines of each pair one key, with or without MATEID, and the BEDPE row the key of the VCF pair dl1/dl2',()=>{/* fA..fD, far, x, dl: key(line1)===key(line2); key(dl BEDPE view 1)===key(view 2)===key(dl1); feet [1000,5000] */});
  it('keeps 2 keys for a <DEL> and a breakend pair with equal feet',()=>{});
  it('matches a mate named 1 to chr1 by normContig',()=>{/* alias: key equals the key of the same ends written with chr1 */});
  it('gives no ends for a 1-base symbolic span, CNV, INS, a one-anchor BEDPE row and a bracket that does not parse',()=>{/* delneg among them */});
  it('reads the strands of the 3 figure 1 pairs alike from both lines',()=>{/* strands(U.mate) '+ -', V '- +', W '+ +', Y '+ +', X '- -', Z '- -'; reversed of the mate line equals the line's own */});
  it('writes the 4 join texts',()=>{/* joinText({contig:'2',pos:321682,lead:true,right:true},'2:321,682') === 'after this base: 2:321,682 and the bases to its right'; t]p] '... to its left, reverse complemented'; ]p]t 'before this base: ... left'; [p[t 'before ... right, reverse complemented'; lead unset: undefined */});
  it('lays out the variant rows at 24, 34, 40, 50, 70 and 88 px',()=>{/* with on: {0,12,24} {12,23,34} {18,29,40} {28,39,50} {40,51,62} {40,51,62}; variantRows(70,false) {0,35,70} */});
});
describe('SV and BEDPE tracks',()=>{
  it('opens svs.vcf.gz and the 3 BEDPE files through TrackHost and counts breakends before the density cut',()=>{/* breakends of a window equals the records with mate or single; a 6,000-record synthetic text keeps breakends while records is [] */});
  it('finds both views of a BEDPE row with detail',()=>{/* one() with the item key of each view returns it */});
  it('returns empty data in window (d) from the plain index and the row from the mirror',()=>{});
  it('passes bad from the reader on every fetch of an in-memory BEDPE',()=>{/* svs.bedpe: d.bad {n:2,why:'fewer than 6 columns',line} */});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-data.test.ts tests/browser-worker.test.ts -t "arc ends|SV and BEDPE"`
Expected: FAIL, cannot resolve `../src/browser/data/arcs`.

- [ ] **Step 3: Implement** `data/arcs.ts`, the `VariantData` fields and the host changes.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command; `browser-worker.js` near the base plus 1,043 at this point or below (spec, Estimates).

- [ ] **Step 5: Commit**

```bash
git add src/browser/data src/browser/host.ts tests
git commit -m "Add arc ends and the variant row model, open BEDPE tracks in the host, and count breakends before the density cut"
```

### Task 6: `Painter.curve` and the draw types

**Files:**
- Modify: `src/browser/painter.ts` (`Painter` `:13-23`, `CanvasPainter` `:44`, `SvgPainter` `:73`, `Hit` `:36`, `Drawn` `:40`, `DrawOpts` `:43`)
- Modify: the 12 test painters: `tests/browser-draw.test.ts`, `browser-frames`, `browser-highlights`, `browser-junctions`, `browser-mods-draw`, `browser-mods`, `browser-multi-signal`, `browser-pairs`, `browser-reads`, `browser-size`, `browser-tags`, `formats-fuzz` (`grep -ln "implements Painter\|pixels(){}\|pixels:()=>" tests`)
- Test: `tests/browser-draw.test.ts` (a new `describe('curve')`)

**Interfaces:**
- Produces, on `Painter` and both painters:

```ts
/** A quadratic Bézier from x1,y1 to x2,y2 with control cx,cy, stroked, never filled. `dash` as in `line`. */
curve(x1:number,y1:number,cx:number,cy:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]):void;
```

- `CanvasPainter.curve`: `beginPath`, `moveTo`, `quadraticCurveTo`, `strokeStyle`, `lineWidth` (default 1), `setLineDash(dash)` and back to `[]` after the stroke when `dash` is set, as `line` does.
- `SvgPainter.curve` writes `<path d="M x1 y1 Q cx cy x2 y2" fill="none" stroke="..." stroke-width="..."/>`, numbers formatted as `path` formats them, with `stroke-dasharray="4 3"` (the `dash` values joined by a space) when dashed. It counts nothing toward `SVG_CELLS`.
- Type additions: `Hit` gains `i?:number` (the index in `d.records`; only arc and stub boxes set it); `DrawOpts` gains `band?:true`; `Drawn` gains `arcs?:{cls:ArcClass[];drawn:number;omitted:number}` with `import type {ArcClass} from './data/arcs'`.
- The `Rec` painter of `tests/browser-draw.test.ts` records `{k:'curve',x1,y1,cx,cy,x2,y2,stroke,width,dash}`; the other 11 doubles get `curve(){}` (an object literal in `formats-fuzz` gets `curve:()=>{}`).

- [ ] **Step 1: Write the failing tests**

```ts
describe('curve',()=>{
  it('strokes a quadratic on the canvas and restores the dash',()=>{/* ctx spies: moveTo(1,2), quadraticCurveTo(3,4,5,6), lineWidth 1.5, setLineDash([4,3]) then setLineDash([]), stroke once, no fill */});
  it('writes one M Q path in SVG with fill none and the dash',()=>{/* new SvgPainter(10,10).curve(1,2,3,4,5,6,'#123456',1.5,[4,3]); toString() contains d="M 1 2 Q 3 4 5 6", fill="none", stroke-dasharray="4 3" */});
  it('writes no dasharray without a dash',()=>{});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-draw.test.ts -t curve`
Expected: FAIL, `curve` is not a function.

- [ ] **Step 3: Implement** both painters, the 3 type additions and the 12 doubles.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/browser/painter.ts tests
git commit -m "Add Painter.curve on canvas and SVG, and the hit index, band option and arc counts of a draw"
```

### Task 7: Arcs in the band

**Files:**
- Create: `src/browser/draw/arcs.ts`
- Modify: `src/browser/draw/variant.ts` (`drawVariants` `:20-40`: glyphs at `variantRows(h,!!o.band).mark` in place of `h/2` at `:27`; `drawArcs` first when `o.band` is set)
- Test: `tests/browser-draw.test.ts` (a new `describe('arcs')`)

**Interfaces:**
- Consumes: `endsOf`, `variantRows`, `ARC_MAX`, `ArcClass` (Task 5); `Painter.curve`, `Drawn.arcs`, `DrawOpts.band` (Task 6); `variantKey` of `draw/variant.ts`.
- Produces, `draw/arcs.ts`:

```ts
/** The arcs of one column: candidates by `endsOf`, one per key, at most ARC_MAX longest first, drawn widest first in the band of `variantRows(h,true)`. Sets `r.arcs`; pushes arc and stub hits (Task 8) before the glyphs push theirs. */
export function drawArcs(p:Painter,d:VariantData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,r:Drawn):void;
```

- Rules (spec, Drawing; ruling R14):
  - Classes: all 4 under `o.arcs==='on'`, else `bnd` only.
  - A record is a candidate when `endsOf` gives ends and one end lies in the view, `normContig(end.contig)===normContig(v.contig)` and `v.start<=at<=v.end`. One arc per `key`, carried by the first record of that key in `d.records` order (its index is the hit's `i`, its `sv.imprecise` the dash).
  - x of a boundary is `(at-v.start)*v.width/(v.end-v.start)`; a foot at a position below 0 or past `v.len` (when set) sits at the contig edge.
  - True arc (ruling R11): both ends on the column contig and the far foot's x from `-v.width` to `2*v.width`; else a stub at the end in view (Task 8 draws it; this task counts it). A stub sorts as infinitely long.
  - At most `ARC_MAX` per column, longest first by pixel distance; the rest counts as `omitted`. Draw order is the same, widest first, so a short arc draws last and its hit wins in `lastHit`.
  - Geometry: feet at y = `band`; `ah=Math.min(band-6,6+0.35*Math.abs(xB-xA))`; `p.curve(xA,band,(xA+xB)/2,band-2*ah,xB,band,color,w,dash)`.
  - `w` 1.5, or 3 when the record whose draw key is `o.selected` has the arc's `key` (either line of a pair). `dash` `[4,3]` when the carrying record is IMPRECISE.
  - Color by class: `del` `c.variant.del`, `dup` `c.variant.ins`, `inv` `c.variant.sv`, `bnd` `c.variant.bnd`, at alpha 1.
  - `r.arcs={cls,drawn,omitted}` with `cls` the classes drawn in order `del`, `dup`, `inv`, `bnd`, and `drawn` the arcs and stubs drawn.
  - `drawArcs` draws nothing when `variantRows(h,true).band` is 0.
- `drawVariants`: the density branch `:22-26` is unchanged. Without `o.band`, every call and pixel equals the base.
- Prototype: `613ef94` `draw/arcs.ts` drew at the bottom, joined columns and had no cap; take its curve call only.

- [ ] **Step 1: Write the failing tests** (through the `Rec` painter, `v` chr1 0 to 6,000 at 600 px, `h` 70, `o.band` true):

```ts
describe('arcs',()=>{
  it('draws one bnd arc for the 2 lines of a pair and one when only 1 line is in hand',()=>{/* dl1+dl2: 1 curve from x 100 to x 500; dl1 alone: 1 curve, same points */});
  it('draws all 4 classes under arcs on, each in its token, and bnd only without it',()=>{/* del1,dup1,inv1,fA1 records: 'on' curves stroke c.variant.del, .ins, .sv, .bnd; unset: 1 curve */});
  it('puts the apex 6 px under the top at most',()=>{/* band 40, dx 400: control y = 40-2*34; dx 20: ah 13, control y 14 */});
  it('caps at 500, longest first, counts the rest, and draws widest first',()=>{/* 600 synthetic bnd pairs of lengths 1..600 px: 500 curves, r.arcs.omitted 100, the 100 shortest absent, |x2-x1| non-increasing */});
  it('dashes an IMPRECISE arc 4 3',()=>{/* impbnd: dash [4,3] */});
  it('strokes 3 px when either line of the pair is selected',()=>{/* o.selected = variantKey(dl2): width 3 */});
  it('matches a mate named 1 on a chr1 view',()=>{/* alias with mate 1:x in view: 1 curve */});
  it('draws no true arc when the far foot lies past 2 column widths',()=>{/* far1 in a 3 kb view: no curve between its feet; r.arcs.drawn counts its stub */});
  it('places glyphs at mark 51 with a band and at h/2 without, and draws no arc under 34 px',()=>{/* h 70 band: glyph rects centered on y 51; h 30 with band true: no curve, glyphs at 15 */});
  it('keeps the glyph calls of the base without o.band',()=>{/* the calls of the cases at :136-152 are unchanged */});
  it('sets r.arcs with the classes drawn',()=>{});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-draw.test.ts -t arcs`
Expected: FAIL, cannot resolve `draw/arcs`.

- [ ] **Step 3: Implement** `drawArcs` and the 2 `drawVariants` edits.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw tests/browser-draw.test.ts
git commit -m "Draw structural variant arcs in a band on top of the variant track: one per pair, 500 per column, longest first, colored by class"
```

### Task 8: Stubs, labels, CI bars and hits

**Files:**
- Modify: `src/browser/draw/arcs.ts`
- Test: `tests/browser-draw.test.ts` (`describe('arcs')`, more cases)

**Interfaces:**
- Consumes: `drawArcs` (Task 7).
- Produces, inside `drawArcs` (spec, Stubs and Hits; ruling R15):
  - Stub: `sh=Math.min(16,band-6)`, side `s` = +1 or -1; `p.curve(xf,band,xf+5*s,band-sh,xf+14*s,band-sh,color,w,dash)`. Side: toward the mate on the same contig; on another contig +1 when `lead` is true or unset, -1 when false; a single breakend toward its `open` side.
  - Label: an end with a mate draws `` `${mate.contig}:${num(mate.pos)}` `` 3 px past the stub tip (`xf+17*s`, y `band-sh`), aligned away from the foot, font `` `${Math.min(c.textXs,11)}px ${c.font}` ``, fill `c.muted`. A label whose x span (from `p.measure`) overlaps a label drawn before in the column is skipped. A `<ctg1>` or `chrUn` mate draws the label as given. A single breakend draws no label.
  - CI bars: a 2 px bar on the baseline, `p.rect(x(foot+lo),band-1,Math.max(x(foot+hi)-x(foot+lo),1),2,color)`; `ci` at foot `a`; `ce` at foot `b` of a symbolic arc only.
  - Hits, each `{x,y,w,h,key:variantKey(record),i}`, pushed before the glyph hits: an arc under 16 px wide, one box from `min(xA,xB)-4` to `max(xA,xB)+4` and from `band-ah-4` to `band+2`; a wider arc, 8 boxes, box k bounding the curve points at t=k/8 and (k+1)/8, padded 3 px; a stub, one box 14 px wide and `sh+4` high, from `band-sh-2`, on the stub's side of the foot.
- `num` is the thousands formatter the other draw modules import.

- [ ] **Step 1: Write the failing tests**

```ts
it('draws a stub toward the mate on the same contig and by lead on another contig',()=>{/* far1 in view: curve from its foot to foot+14 toward 38,000, control 5 px aside at band-16; x1 (lead true) to chr2: +14; a lead false line to chr2: -14; lead unset: +14 */});
it('points a single breakend stub to its open side with no label',()=>{/* sR1 +14, sL1 -14, no text */});
it('labels a stub with the mate locus in muted text and skips an overlapping label',()=>{/* x1: text 'chr2:3,000' fill c.muted; 2 stubs 2 px apart: 1 text */});
it('labels <ctg1> and chrUn mates as given, and puts a mate at position 0 at the contig edge',()=>{});
it('draws CIPOS and CIEND as 2 px bars on the baseline',()=>{/* del2imp under arcs on: 2 rects of height 2 at y band-1, x from foot+CIPOS[0] to foot+CIPOS[1] and the same at END */});
it('gives an arc under 16 px 1 hit box, a wider one 8, and a stub 1 box 14 px wide, each with the record index',()=>{/* boxes as the spec; hit.i equals the index of the carrying record; key its draw key */});
it('lets a glyph win over the arc at its foot',()=>{/* lastHit(r.hits, glyph center) returns the glyph box, which has no i */});
it('writes one Q path per drawn arc and stub in SVG',()=>{/* drawTrack on an SvgPainter: count of " Q " equals r.arcs.drawn; the IMPRECISE one has stroke-dasharray="4 3" */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-draw.test.ts -t arcs`
Expected: FAIL on the stub case.

- [ ] **Step 3: Implement** stubs, labels, CI bars and hits.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command.

- [ ] **Step 5: Commit**

```bash
git add src/browser/draw/arcs.ts tests/browser-draw.test.ts
git commit -m "Draw stubs with mate labels for far and other-contig ends, CI bars, and hit boxes that carry the record index"
```

### Task 9: The band in the view and in the export

**Files:**
- Modify: `src/browser/browser.ts` (`DRAWN` `:48` gains `'arcs'`; a module-level `arcBand` beside `trackScale` `:64-72`; `trackScale` adds `band`; `update` `:434` and the figure builder `:972` take the band rule (ruling R9); `setOptions` `:580` and `reopen` `:553` clear the latch (ruling R8))
- Modify: `src/browser/track-view.ts` (a public field `band=false`; `draw` `:243-251` sets `k.arcs=r.arcs` beside `k.hits`, and `undefined` for a column without data)
- Modify: `src/browser/pane.ts:11-30` (`Cell` gains `arcs?:Drawn['arcs']`)
- Test: `tests/browser-svs.test.ts` (new, ruling R18); the 3 re-pins below

**Interfaces:**
- Consumes: `VariantData.breakends` (Task 5), `DrawOpts.band` and `Drawn.arcs` (Task 6), `drawArcs` (Tasks 7 and 8).
- Produces:

```ts
/** Whether the variant track `tv` draws its band in every column: arcs not 'off', the track 34 px or taller, and arcs 'on', the latch, or breakends in a column's data. Sets the latch under no arcs option; clears it under 'on' and 'off'. */
const arcBand=(tv:TrackView,cs:{d?:TrackData}[]):boolean;
```

- `trackScale` returns `...arcBand(tv,cs)&&{band:true as const}` for a variant track. Both call sites give a column `o` of `cs.length>1||tv.t?.sources?trackScale(tv,cs):tv.type==='variant'&&arcBand(tv,cs)?{band:true}:undefined`, so a variant track without a band keeps the base's `undefined` at 1 region and the density scale at 2 or more.
- `Cell.arcs` holds the `Drawn.arcs` of the column's last draw. Tasks 10 and 12 read it.

- [ ] **Step 1: Write the failing tests** in `tests/browser-svs.test.ts` (copy `mk` from `tests/browser-ui.test.ts:38` and `until` from `:51`, with the `File` and `Blob` stubs of `tests/browser-frames.test.ts:5,11`):

```ts
describe('the arc band',()=>{
  it('shows the band over a window with a breakend and keeps it after a pan to a window without one',()=>{/* svs.vcf.gz at chr1:1-6000: cells[0].drawn.band true, glyph y 29 at 40 px; pan to chr1:24001-30000 (no breakend): band still true */});
  it('drops the band under arcs off and does not latch again on Auto until a breakend is fetched',()=>{/* Review Focus 3 */});
  it('shows the band under arcs on for a VCF without mates',()=>{/* tests/fixtures/browser/variants.vcf at chr1:4000-7000 with arcs 'on' */});
  it('shows no band under 34 px and shows it again at 70 px',()=>{/* setOptions height 30: drawn.band undefined, glyph at 15; height 70: band true */});
  it('redraws an arcs change from data in hand',()=>{/* count worker jobs before and after setState arcs 'off': equal */});
  it('sets Cell.arcs from the last draw',()=>{/* dl pair in view: cells[0].arcs {cls:['bnd'],drawn:1,omitted:0} */});
  it('exports one Q path per drawn arc at 1 region',()=>{/* Review Focus 6: exportSvg() count of " Q " equals cells[0].arcs.drawn */});
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-svs.test.ts`
Expected: FAIL, `drawn.band` undefined.

- [ ] **Step 3: Implement** the edits under Files.

- [ ] **Step 4: Re-pin the tests whose window holds a mate**, each in its own commit whose message names the test and the reason ("its window holds bnd1 of variants.vcf, so the band shows and the marks move from 20 to 29"):
  - `tests/browser-view.test.ts:549`, locus `chr1:1001-25000`, which holds `bnd1` at chr1:10,000;
  - `tests/browser-highlights.test.ts:319`, the SVG export at the default locus;
  - `tests/browser-ui.test.ts:375`, over the BND of `:24`;
  - any other test the full run shows failing for the same reason. Re-pin only position or call values that the band moves.

Run after each: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`.

- [ ] **Step 5: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality && git status --short tests/fixtures/browser/one-region.json`
Expected: PASS, and the last command prints nothing.

- [ ] **Step 6: Commit**

```bash
git add src/browser/browser.ts src/browser/track-view.ts src/browser/pane.ts tests/browser-svs.test.ts
git commit -m "Decide the arc band once per track, latch it under no arcs option, and draw it in the view and the export"
```

### Task 10: Pointer readout, keyboard items and the say text

**Files:**
- Modify: `src/browser/painter.ts` (`readout` `:128` gains an 8th argument `hits:Hit[]=[]` and a variant branch; the contract comment `:117-127` gains the hit rule)
- Modify: `src/browser/draw/arcs.ts` (a new `readArc`)
- Modify: `src/browser/browser.ts` (`:285` passes `k.hits`; `say` `:665`)
- Modify: `src/browser/items.ts` (`Item` `:5` gains `mate?:string` and `single?:true` (ruling R13); `itemsOf` `:14-18` keeps a variant record whose arc foot lies in the view)
- Test: `tests/browser-svs.test.ts` (`describe('arc readout and keys')`), `tests/browser-draw.test.ts` (`readArc` cases)

**Interfaces:**
- Consumes: `endsOf`, `joinText` (Task 5); `Hit.i` (Task 6); `Cell.hits` and `Cell.last` (base); arc colors (Task 7).
- Produces:

```ts
/** The tip lines of the arc whose hit box `b` lies under the pointer: at most 4, in the arc color. [] when `b` has no `i`. */
export function readArc(d:VariantData,o:DrawOpts,c:Colors,b:Hit|undefined):ReadLine[];
```

- `readout(d,v,h,o,c,x,y,hits)` returns `readArc(d,o,c,lastHit(hits,x,y))` for a variant track and keeps the signal branch. It reads one record by index and scans none. Contract line added: "A type with hit boxes passes the hits of the last draw; a box with `i` names the record at that index."
- Lines, with `name` the ID when it is set and not `.`, else the arc class in capitals (`DEL`, `DUP`, `INV`, `BND`):
  1. `` `${name}: ${contig}:${num(pos)} to ${mate.contig}:${num(mate.pos)}` ``; for a single breakend `` `${name}: ${contig}:${num(pos)}, single breakend, open to the ${side}` ``; for DEL, DUP and INV `` `${name}: ${contig}:${num(r.start+2)} to ${contig}:${num(r.end)}` ``, the affected bases.
  2. `` `${num(n)} bp apart` `` with n the foot distance on one contig; `other contig` otherwise; `` `${num(n)} bp` `` for DEL, DUP and INV; none for a single breakend.
  3. The parts that are set, joined by `, `: `IMPRECISE`, `` `CIPOS ${a},${b}` ``, `` `CIEND ${a},${b}` ``. No line when none is set.
  4. `` `Join: ${joinText(mate,`${mate.contig}:${num(mate.pos)}`)}` `` when `lead` and `right` are set.
- `itemsOf`: a variant record is kept also when an end of `endsOf(r)` lies on `r.contig` (by `normContig`) inside `[from,to]`. Its `Item` sets `mate` to `` `${m.contig}:${num(m.pos)}` `` and `single` when `sv.single` is set. `itemsFor` (`browser.ts:661`) keeps it while its key is in the last draw's hits, so `]`, `[`, Enter and a click on the arc (`browser.ts:700-706`) reach it.
- Hits are in column coordinates: the click path subtracts the column's left edge (`browser.ts:693`), and `this.x(e,q)` (`:273`) gives the readout `x` in the same frame. (`Cell.hits` in `pane.ts:20` says "track coordinates"; the comment becomes "column coordinates".)
- `say` writes `` `${it.name}, ${it.kind}, ${contig}:${num(it.start+1)}-${num(it.end)}${it.mate?`, mate ${it.mate}`:it.single?', single breakend':''}, item ${i+1} of ${n}` ``.

- [ ] **Step 1: Write the failing tests**

```ts
it('reads the 4 lines of an arc box',()=>{/* dl1 arc hit: ['dl1: chr1:1,000 to chr1:5,001','4,000 bp apart','Join: after this base: chr1:5,001 and the bases to its right'] (no IMPRECISE line); color c.variant.bnd */});
it('reads a symbolic DEL, an imprecise breakend, a single breakend and a mate on another contig',()=>{/* delboth: 'delboth: chr1:20,001 to chr1:21,000', '1,000 bp'; impbnd: line 3 'IMPRECISE, CIPOS a,b'; sR1: 'sR1: chr1:<pos>, single breakend, open to the right'; x1: 'other contig' */});
it('gives no lines over a glyph without an arc box, as on the base',()=>{});
it('keeps the signal readout of 3c',()=>{/* readout of a 2-source signal with hits [] unchanged */});
it('reaches with ] a record whose arc shows and whose glyph is outside the view, and opens it with Enter and with a click on the arc',()=>{/* view holds only the foot of far2's arc end; ] focuses far2; Enter calls worker detail with its key; a click at its stub box does too */});
it('reads and opens an arc in column 2 of 2 regions',()=>{/* locus 'chr2:1-6000 chr1:1-6000': the pointer over the dl1 arc in column 2 gives its 4 lines; a click there opens dl1 */});
it('says the mate or single breakend',()=>{/* .ak-sr reads 'dl1, bnd, chr1:1,000-1,000, mate chr1:5,001, item 1 of N'; sL1 ends ', single breakend, item ...' */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-svs.test.ts tests/browser-draw.test.ts -t "readout|arc box|reaches|says"`
Expected: FAIL, `readArc` is not exported.

- [ ] **Step 3: Implement** `readArc`, the `readout` argument and branch, the contract line, the `itemsOf` and `Item` changes, `:285` and `say`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command (spec: `readout` about 125 entry bytes, `items.ts` 31).

- [ ] **Step 5: Commit**

```bash
git add src/browser tests
git commit -m "Name both ends of an arc in the pointer tip, reach a record by its arc with the keyboard, and say its mate"
```

### Task 11: Detail panel rows

**Files:**
- Modify: `src/browser/detail.ts` (`link` `:95-98` gains an optional 4th argument `text?:string`; `variant` `:112-123` gains rows after `Mate` and the BEDPE subtitle)
- Test: `tests/browser-svs.test.ts` (`describe('arc detail')`)

**Interfaces:**
- Consumes: `strands`, `joinText` (Task 5); `Sv.anchors` (Task 3).
- Produces, in `variant` (spec, UI, Detail panel), after the `Mate` row:
  - `Join`, the `joinText` of the mate, when `lead` and `right` are set.
  - `Strands`, the `strands` text, when `lead` or `right` is set.
  - `Breakend`, `single, open to the right` or `single, open to the left`, when `sv.single` is set.
  - For a record with `sv.anchors`: `This anchor` and `Other anchor`, each `` `${contig}:${num(start+1)}-${num(end)} (${strand})` ``, or `` `${contig}:${num(start+1)} (${strand})` `` for 1 base or zero length. `This anchor` is the anchor equal to the record's contig and start. `Other anchor` is a `link` to its contig at start plus 1 with that text, or plain text when `canonical` fails.
  - The subtitle of a record with `sv.anchors` is `` `pair, ${this anchor} to ${other anchor}` `` in place of `` `${cls}, ${REF} to ${ALT}` ``.
- No row repeats an INFO key: the INFO table at `:120` already lists SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT and IMPRECISE as given.
- `detail.ts` loads in the detail chunk: each test waits with `await panelLoaded()` (`tests/lazy-helpers.ts`) after the open, then the `until(...)` of `worker.detail`.

- [ ] **Step 1: Write the failing tests**

```ts
it('shows Join and Strands for a bracket form, and Breakend for a single breakend',()=>{/* fB1: Join 'after this base: chr1:<p> and the bases to its left, reverse complemented', Strands '+ +'; sL2: Breakend 'single, open to the left', no Join */});
it('shows both anchors and the pair subtitle for a BEDPE row, alike from the in-memory and the mirrored file',()=>{/* dl row: subtitle 'pair, chr1:1,000 (+) to chr1:5,001 (-)'; This anchor 'chr1:1,000 (+)'; Other anchor a link to chr1:5,001; same rows on svs.mirror.bedpe.gz */});
it('renders a mate on a contig the assembly lacks as text',()=>{/* unplaced: Mate and no <a> */});
it('names no derived type and no pathogenicity',()=>{/* the panel text of each svs record matches no /pathogenic|benign|deletion of|inversion of/i */});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-svs.test.ts -t "arc detail"`
Expected: FAIL, no `Join` row.

- [ ] **Step 3: Implement** the rows, the subtitle and the `link` text argument.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command; the `detail-*.js` figure stays under its row of 4,096 or the report says by how much.

- [ ] **Step 5: Commit**

```bash
git add src/browser/detail.ts tests/browser-svs.test.ts
git commit -m "Show the join, strands, single breakend side and BEDPE anchors in the variant detail panel"
```

### Task 12: Menu row, legend keys and notes, `bedpeBad`

**Files:**
- Modify: `src/browser/menu.ts` (a `type==='variant'` branch after the feature branch `:105-106`)
- Modify: `src/browser/browser.ts` (the menu `set` hook `:596` applies ruling R10 through `varHeight`; `legendNote` `:722-725` adds the arc notes; a set `pbad` beside `mbad` `:89` and the `bedpeBad` emit beside the `modsBad` emit `:466`)
- Modify: `src/browser/track-view.ts` (`legend(c)` `:90-94` appends the arc keys for a variant track)
- Modify: `src/browser/msg.ts`, `src/browser/msgs.ts` (`bedpeBad`), `tests/messages.test.ts` (`BRO` sample)
- Test: `tests/browser-svs.test.ts` (`describe('arc menu, legend and messages')`); re-pin `tests/browser-ui.test.ts:111` (the variant menu gains a row)

**Interfaces:**
- Consumes: `Cell.arcs` (Task 9), `varHeight` (Task 4), `VariantData.bad` (Task 5).
- Produces:

```ts
export const bedpeBad=(file:string,n:number,why:string,line?:number):Msg;
```

  - `what` `` `${num(n)} ${n===1?'row':'rows'} of ${file}` ``; `cause` `` `cannot be read as BEDPE (${why}), so ${n===1?'it draws':'they draw'} nothing` ``; `fix` `Each row needs chrom1, start1, end1, chrom2, start2, end2, tab-separated, with -1 for an unknown position.`, then, when `line` is set, `` `\nThis prints the first one:\nsed -n '${line}p' ${q}` `` with `q` the file name in single quotes as `FIX.noIndex` writes it.
  - Emitted as `err('format',bedpeBad(...),tv.id)` once per track for the life of the browser, the first time a column's data carries `bad`.
- Menu: `S('Arcs',[['auto','Auto'],['on','On'],['off','Off']],o.arcs??'auto','arcs','auto')`, then `note('Auto joins breakend pairs and BEDPE rows. On adds deletions, duplications and inversions. Up to 500 per region, at 5,000 records or fewer in the window.')`.
- R10: in the menu `set` hook, `'arcs' in p` on a variant track with no `options.height` calls `tv.setHeight(varHeight(p.arcs,tv.t?.format,this.large))`.
- Legend keys, after the glyph keys of a variant track: one `ColorKey` with `mark:'line'` per class in the union of `cells[i].arcs.cls`, in order `DEL arc` (`c.variant.del`), `DUP arc` (`c.variant.ins`), `INV arc` (`c.variant.sv`), `BND arc` (`c.variant.bnd`), the last labeled `BEDPE pair` on a BEDPE track. `legend(c)` reads `Cell.arcs` only and scans no records.
- Notes, joined to the existing note with `. ` as `legendNote` joins today:
  - `` `${num(n)} ${n===1?'arc':'arcs'} not drawn: 500 draw per region, longest first` ``, with n the sum of `cells[i].arcs.omitted`, when it is above 0;
  - `Arcs show at 5,000 records or fewer in the window`, when a column draws density and either its data has `breakends` above 0 or `arcs` is `'on'`;
  - `Arcs need a track 34 px or taller`, when `arcs` is not `'off'`, the band would show by `'on'`, the latch or breakends, and the track is under 34 px.

- [ ] **Step 1: Write the failing tests**

```ts
it('adds the Arcs row and its note to a variant menu only',()=>{/* variant: segmented Auto, On, Off with Auto pressed, note text as above; feature and signal menus: no Arcs */});
it('sets arcs from the menu and the default height of the new value',()=>{/* On: options.arcs 'on', height 70; Off: 'off', height 40; Auto: undefined; a track with height 55: stays 55 */});
it('lists the arc keys drawn after the glyph keys, BEDPE pair on a BEDPE track',()=>{/* svs.vcf.gz with arcs on at a window with del1 and fA1: keys end DEL arc, BND arc (mark line); svs.bedpe: BEDPE pair */});
it('notes omitted arcs, density and a short track',()=>{/* 600-pair text track: '100 arcs not drawn: 500 draw per region, longest first'; a 6,000-record window with breakends: 'Arcs show at 5,000 records or fewer in the window'; height 30 with a breakend: 'Arcs need a track 34 px or taller' */});
it('reports bedpeBad once per track across pans and regions',()=>{/* svs.bedpe: 1 error event, code format, trackId, what '2 rows of svs.bedpe', fix ends "sed -n '<line>p' 'svs.bedpe'"; 3 pans and a second region: still 1; the indexed file with a bad row: 1 event, fix without sed (Review Focus 5) */});
```

Add `bedpeBad` to `MSG` and a `BRO` sample `bedpeBad('svs.bedpe',2,'fewer than 6 columns',7)`; `tests/messages.test.ts` checks it against `BAD`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-svs.test.ts tests/messages.test.ts`
Expected: FAIL, no `Arcs` row.

- [ ] **Step 3: Implement** the menu branch, R10, the legend keys, the notes and `bedpeBad`. Re-pin `tests/browser-ui.test.ts:111`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command (spec: `msg.ts` about 180 entry bytes; `menu-*.js` +20).

- [ ] **Step 5: Commit**

```bash
git add src/browser tests
git commit -m "Add the Arcs menu row, the arc legend keys and notes, and the bedpeBad message"
```

### Task 13: JBrowse import and CLI check

**Files:**
- Modify: `src/browser/jbrowse.ts` (`SKIP` `:9` gains `columnNames`; `ADS` `:74` gains `BedpeAdapter:{key:'bedpeLocation',type:'variant',format:'bedpe'}`, no `idx`; `FMT_AD` `:82` gains `bedpe:'BedpeAdapter'`; the track conversion sets `arcs:'on'` on a `variant` track whose `displays` hold a `LinearPairedArcDisplay` or `LinearArcDisplay`; `ORD.trk` `:219` gains `'arcs'` after `'scale'`)
- Modify: `src/browser-cli/check.ts:23` (`TXT` gains `'bedpe'`)
- Test: `tests/jbrowse-import.test.ts`, `tests/cli-check.test.ts`

**Interfaces:**
- `SKIP.columnNames`: `column names do not map; the browser names columns 7 to 10 name, score, strand1 and strand2, and later ones field11 and on`.
- The arc display slots stay skipped under the `displays` kind: `color`, `lineWidth`, `minScore`, `thickness`, `label`, `arcHeight`, `caption` and `displayMode`. A `feature` track with an arc display gets no `arcs`.
- The builder reads the `BedpeAdapter`, `LinearPairedArcDisplay` and `LinearArcDisplay` pages of the JBrowse 2 public config docs (jb2-staging; the `/jb2/` URLs answered 404 at recon) for the slot names, and records any difference in the report.
- A plain BEDPE above 64 MiB fails `check` with `ckPlain`, as BED does. A `.bedpe.gz` probes `.tbi` then `.csi`. The 7 check names stay.

- [ ] **Step 1: Write the failing tests**

```ts
it('imports a BedpeAdapter track as a variant BEDPE track with arcs on from a paired arc display, and skips columnNames',()=>{/* config: {type:'VariantTrack',adapter:{type:'BedpeAdapter',bedpeLocation:{uri:'sv.bedpe.gz'},columnNames:['a']},displays:[{type:'LinearPairedArcDisplay',lineWidth:3}]}: track {type:'variant',format:'bedpe',url:'sv.bedpe.gz',arcs:'on'}, keys in ORD.trk order with arcs after scale; skipped holds columnNames with the SKIP text and the displays kind */});
it('infers BedpeAdapter from a bare .bedpe and .bedpe.gz uri',()=>{});
it('gives no arcs to a feature track with an arc display',()=>{});
```

In `tests/cli-check.test.ts`: a `.bedpe.gz` with its `.tbi` passes all checks; a plain `.bedpe` above 64 MiB (a size stub, as the BED case does) fails with the `ckPlain` text.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/jbrowse-import.test.ts tests/cli-check.test.ts`
Expected: FAIL, the adapter is skipped as unknown.

- [ ] **Step 3: Implement** the edits under Files.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Then the SIZE command; `jbrowse.js` under 7,168 and `cli.js` under 29,696 or the report says so.

- [ ] **Step 5: Commit**

```bash
git add src/browser/jbrowse.ts src/browser-cli/check.ts tests
git commit -m "Import JBrowse BEDPE tracks and arc displays, and check BEDPE files in the CLI"
```

### Task 14: Playwright spec

**Files:**
- Create: `tests/genome-browser-svs.spec.ts`, in the style of `tests/genome-browser-mods.spec.ts`
- Modify: the static fixture route that `tests/genome-browser-mods.spec.ts` uses, when it does not serve `tests/fixtures/browser/svs/` already

**Interfaces:**
- Consumes: the built `packages/genome-browser/dist` (the spec skips under `AK_STATIC_PREVIEW`, as the mods spec does).
- A computed arc point: for the `dl` arc at a known locus and canvas width, x = `(xA+xB)/2`, y = `band-ah` with `band` 40 at 70 px and `ah` from the Task 7 rule. The test reads that canvas pixel through `getImageData`, scaled by `devicePixelRatio`, and compares it with the resolved `--ak-var-bnd` of the page within 2 per channel.

- [ ] **Step 1: Write the spec**

```ts
test.describe('structural variant arcs',()=>{
  test('an svs.vcf.gz and an svs.bedpe track draw the dl arc in the bnd color',async({page})=>{});
  test('a click on the arc opens the detail with the Mate link; ] reaches a record and the live region names its mate',async({page})=>{});
  test('menu Arcs Off removes the band: the same pixel reads the background',async({page})=>{});
  test('passes axe in light and dark at 1280 and 400 px',async({page})=>{/* AxeBuilder with setLegacyMode(true), as the mods spec */});
});
```

- [ ] **Step 2: Run it**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build && AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser-svs.spec.ts`
Expected: PASS on Chromium and WebKit.

- [ ] **Step 3: Run the whole browser suite**

Run: `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run test:browser`
Expected: Chromium all pass; WebKit all pass or the RR-8 timeout only.

- [ ] **Step 4: Commit**

```bash
git add tests/genome-browser-svs.spec.ts tests
git commit -m "Test structural variant arcs in Chromium and WebKit: arc pixels, detail, keyboard, the Off row and axe"
```

### Task 15: Benchmark gates

**Files:**
- Modify: `scripts/browser-fixtures.sh` and `scripts/browser-fixtures.mjs` (mode `arcs`, flag `--arcs`, seed 20261217, `need="node bgzip tabix"`)
- Modify: `scripts/genome-browser-benchmark.mjs` (a guard beside `:32` that runs `bash scripts/browser-fixtures.sh arcs .bench/browser` when `arcs.vcf.gz` is missing; gates `arcs8` and `bedpe8`; an ungated `arcs-dense` row; a wrap of `CanvasRenderingContext2D.prototype.quadraticCurveTo` in the page that counts calls)
- Create: `docs/genome-browser-benchmark-results-3d.json` (the frozen run)

**Interfaces:**
- Fixture files in `.bench/browser/`, on chr1 of 30,000 bp, bgzipped with `.tbi` (spec, Benchmark):
  - `arcs.vcf.gz`: in each 3 kb window of chr1:1-24,000, 400 BND pairs, 125 DEL and 125 DUP, both ends inside the window: 650 keys a window, 8,400 records;
  - `arcs.bedpe.gz`: 650 rows a window, both anchors inside it, 5,200 rows mirrored to 10,400 lines;
  - `arcs-dense.vcf.gz`: 2,400 BND pairs with both ends in chr1:1-30,000, 4,800 records;
  - `arcs.json`: the keys per window, written by the generator.
- `arcs8`: `arcs.vcf.gz` with `arcs:'on'`, `win(8,3000)`, `pan(0,30000)`, pan p95 at most `lim` (`:326`). `bedpe8`: `arcs.bedpe.gz`, same windows and pan. `ok` of each also needs the `quadraticCurveTo` calls of one settled redraw to equal `8*Math.min(500,keys)`, 4,000. The entry carries no hook.
- `arcs-dense`: 1 region of 30 kb, first draw ms and pan p95, with 500 of about 2,400 arcs drawn; recorded, not gated.
- The gate count goes from 29 to 31.

- [ ] **Step 1: Implement** the mode, the guard, the 2 gates and the row.

- [ ] **Step 2: Run on a quiet machine**

Run: `uptime` until the 1-minute load is 16 or less, then `AK_PORT=4193 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`
Expected: `31 of 31` gates pass, exit 0. A failed gate stops the task: report the gate, its value and its limit.

- [ ] **Step 3: Freeze the result**

Run: `cp docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-3d.json && git show HEAD:docs/genome-browser-benchmark-results.json > docs/genome-browser-benchmark-results.json`
Expected: only the `-3d.json` file is new in `git status --short docs`.

- [ ] **Step 4: Commit**

```bash
git add scripts/browser-fixtures.sh scripts/browser-fixtures.mjs scripts/genome-browser-benchmark.mjs docs/genome-browser-benchmark-results-3d.json
git commit -m "Add the arcs8 and bedpe8 benchmark gates, 500 arcs in each of 8 regions, and freeze the 31-gate run"
```

### Task 16: Similarity screen

**Files:**
- Modify: `docs/source-similarity-audit.md` (a `### Release 3d files` section after the 3b one, in its shape)
- Create: `docs/source-similarity-results-browser-3d.json` (in the shape of `docs/source-similarity-results-browser-3b.json`)
- Modify: `package.json` `files` (`docs/source-similarity-results-browser-3d.json` and `docs/genome-browser-benchmark-results-3d.json`)
- Test: `tests/docs-genome-browser.test.ts` (a copy of `:399-414` for the 3d files)

**Interfaces:**
- The maintainer approved the run on the kept clones (spec, Maintainer answers, item 2). Only `scripts/similarity-audit.mjs` reads `../audit-corpora`; the implementer does not open, list or search it.
- Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json .bench/similarity-3d.json`. The script writes each clone's revision; the section says whether each still sits at its pinned commit.
- The record reviews the spans in `src/formats/bedpe.ts`, `src/browser/data/arcs.ts`, `src/browser/draw/arcs.ts` and the `svFields` hunk of `src/formats/vcf.ts`. The local side is all of `src/`. Each span in a 3d file gets one bullet with its cause, as the 3b section does. A span that copies code is a finding: stop and report it.

- [ ] **Step 1: Write the failing docs test** (copy of `:399-414`: the section exists, cites the result file, every span names a 3d file and appears in the section, the local file and token counts match the result file).
- [ ] **Step 2: Run it to verify it fails**: `npx vitest run tests/docs-genome-browser.test.ts -t "3d files"` with the Node prefix. Expected: FAIL, no section.
- [ ] **Step 3: Run the screen, write the section and the compact result file, add both `files` entries.**
- [ ] **Step 4: Verify**: `npm test` with the Node prefix. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add docs/source-similarity-audit.md docs/source-similarity-results-browser-3d.json package.json tests/docs-genome-browser.test.ts
git commit -m "Record the similarity screen of the release 3d files"
```

### Task 17: Docs, size rows, re-pins and all gates

**Files:**
- Modify: `docs/reference/genome-browser.md`, `docs/reference/genome-browser-guide.md`, `docs/reference/genome-browser-cli.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, `docs/performance.md`, `CHANGELOG.md`, `CLAUDE.md`, `packages/genome-browser/size-budget.json` (the places of the spec, Docs to update)
- Modify: `tests/docs-genome-browser-guide.test.ts:124-146` (the fixture mock gains the `svs/` files), `tests/docs-genome-browser.test.ts` (`:79-83` count; ruling R16 at `:456`; a new `describe('genome browser release 3d docs')`)

**Interfaces:**
- `CLAUDE.md`: `11 files in src/formats/ and src/browser/ import` becomes `14 files`, since `bedpe.ts`, `data/arcs.ts` and `draw/arcs.ts` import `normContig`; the reader list gains BEDPE. Run `grep -rl "genome/\(bgzf\|tabix\|contigs\|source\)" src/formats src/browser | wc -l` first; write the number it prints.
- `docs/reference/genome-browser.md`: the inference row for `.bedpe`, `.bedpe.gz`, `.bedpe.bgz` (existing rows stay); Formats, Variant row `VCF, BEDPE`, the band, the mirrored route and its limit, with the spec's mirror recipe; `### Options of release 3d` after the 3b table, one `arcs` row in the 6-column shape quoting the `checkConfig` message; Limits: 500 arcs per region, the 5,000-record switch, the 34 px floor; Keyboard: `]` and `[` reach records whose arc shows, and the arc readout; Errors: `bedpeBad` and the BEDPE line of the `too-large` commands; Session: `arcs` in state; Appearance: the 4 arc labels, `BEDPE pair` and the 3 notes; Readers: `BedpeReader` and the `Mate`, `Sv`, `Anchor` types.
- The guide: a BEDPE and SV example inside "Write the config" (`SECTIONS` stays 14), loading against the fixture mock.
- The CLI page: the check row lists BEDPE among text formats; the import table gains a `BedpeAdapter` row.
- The UI spec: section 1 token usage names the arc class of `--ak-var-del`, `-ins`, `-sv`, `-bnd`; section 4 Footer row gains the 5 keys and 3 notes; Track menus, the Variant row becomes `Arcs` and its note; Detail panel content gains the `Join`, `Strands`, `Breakend` and anchor rows and the BEDPE subtitle; section 5 Data palette: arcs, stubs, CI bars, dash and the band; section 7 the `]` and `[` row; section 9 the 3.42 least contrast of arcs.
- `docs/performance.md`: `### Release 3d gates` with `arcs8` and `bedpe8` from the frozen file, `31 of 31`, and the size rows (entry, cap, row, size) of every row of `size-budget.json`, glob rows included.
- `CHANGELOG.md` under `## Unreleased`, inside the one `### Added: @nuin/genome-browser` heading: lines that name `arcs`, `BEDPE`, `Mate.lead`, `Painter.curve` and `bedpeBad`.
- `size-budget.json`: each row rises to the next KiB above its measured size; a size above 94,208 takes 95,232, equal to the cap. Rows of lazy chunks (`menu-*.js`, `detail-*.js`, `host-*.js`) rise when passed. `formats.js`, `jbrowse.js` and `cli.js` are measured and written.
- `tests/docs-genome-browser.test.ts`, the 3d block: the `arcs` row (exactly 1 row with 6 or more ` | ` cells, quoting `e[0].message` of `checkConfig` with a wrong value, as `:352-356` does); the 2 gates of the frozen `-3d.json` with exact values and `31 of 31`, as `:437-447` does; the size rows (size at most the live `size-budget.json` row, at most the cap); the UI spec holds the `Arcs` menu row; the Unreleased section holds the 5 names, passes `BAN` and has one Added heading. Ruling R16: the prep test at `:456` takes the 3c form.

- [ ] **Step 1: Write the failing docs tests** (the 3d block, the R16 change, the `:79-83` count of 14).
- [ ] **Step 2: Run them to verify they fail**: `npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts` with the Node prefix. Expected: FAIL on the 3d block.
- [ ] **Step 3: Write the docs and the size rows**, after the SIZE command at the branch head.
- [ ] **Step 4: Run every gate** (spec, Acceptance gates), each with the Node prefix:

```sh
npm test && npm run check && npm run check:quality && npm run test:coverage
AK_PORT=4193 npm run test:browser
npm run check:size && npm run check:package && npm run check:datasets && npm run sync:tokens -- --check && npm run build:demo
git diff <base> --stat -- src/genome    # prints nothing
```

Expected: all pass; coverage at or above 90 / 85 / 90 / 95; every entry at most 95,232, `browser-worker.js` at most 41,984; genome-canvas `genome-worker.js` 11,565 in the `npm run check:size` output; `tests/fixtures/browser/one-region.json` unchanged. The benchmark ran in Task 15; it runs again only when a later task changed `src/browser/draw/` or `track-view.ts`.

- [ ] **Step 5: Commit**

```bash
git add docs CHANGELOG.md CLAUDE.md packages/genome-browser/size-budget.json tests
git commit -m "Document release 3d, record its gates and size rows, and raise the rows to the measured sizes"
```

### Final: whole-branch review (Opus)

- The reviewer reads the spec, this plan and `git diff <base>...HEAD`, and checks the Review Focus lines, the spec's Acceptance gates, the clean-room rule and the stop rules.
- After the review is clean, the controller asks the user before it deletes `/Users/nuin/Projects/audit-corpora` (spec, Maintainer answers, item 2): the folder is outside the worktree and the delete cannot be undone.
- The PR body names the base SHA, the 31 of 31 gates, the size rows against the base, and the 3 re-pinned tests with their reasons.

## Spec coverage

| Spec section | Tasks |
|---|---|
| Config and API shapes | 2 (`Mate`, `Sv`, `Anchor`), 3 (`BedpeReader`, `TabixOptions.format`, `dropped`), 4 (`Format`, `arcs`), 5 (`data/arcs.ts`, `VariantData`), 6 (`curve`, `Hit.i`, `DrawOpts.band`, `Drawn.arcs`), 9 (`Cell.arcs`), 10 (`readout` hits, `Item.mate`) |
| VCF parse rules | 2 |
| BEDPE parse rules, lookup routes, mirror recipe | 1 (fixtures), 3, 17 (recipe in the reference) |
| Data flow | 5 (host), 9 (band, latch, `DRAWN`), 12 (`bedpeBad` emit) |
| Drawing: rows, candidates, arc rule, stubs, columns, colors, hits, SVG | 5 (`variantRows`), 7, 8, 9 (export) |
| UI: menu, legend, readout, detail | 10, 11, 12 |
| Keyboard and screen reader | 10 |
| Messages | 3 (`TBX`), 4 (`badKey`, suffix list), 12 (`bedpeBad`) |
| Limits | 5, 7, 8, 10 |
| Session and state | 4, 9 |
| JBrowse import, CLI check | 13 |
| Config inference | 4 |
| Interfaces for 3e and 3f | 2, 3, 5, 6, 10 |
| Docs to update | 16, 17 |
| Tests and fixtures, Playwright, benchmark | 1, 2 to 13, 14, 15 |
| Acceptance gates | 15, 17, final |
| Left to the builder | texts fixed in rulings R7 and Tasks 10 to 12; spec section numbers and the bracket table re-read in Task 2; the BEDPE strand convention checked against one published BEDPE data file in Task 3 (report the file); JBrowse slots in Task 13; label placement in Task 8 |
