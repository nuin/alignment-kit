# Genome browser release 2c and 0.8.0 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** fix the parked 2b items of `@nuin/genome-browser` that fit a 95,232-byte entry cap, remove the deprecated `./genome*` and `./synteny*` entries of `@nuin/msa-canvas`, and bump all four packages to 0.8.0.

**Architecture:** one feat branch `feat/genome-browser-r2c` with 2 lanes. Lane A (msa-canvas removal: `package.json`, `scripts/`, `bin/`, docs) runs in its own worktree; lane B (browser fixes in `src/browser/` and their tests) runs serially in the feat worktree. Task 1 (the cap test) lands before both lanes; Task 11 (version and CHANGELOG) after both.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node), Playwright (Chromium, WebKit). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-14-genome-browser-r2c-design.md` (approved 2026-12-14). The 2b spec `docs/superpowers/specs/2026-12-08-genome-browser-r2b-design.md` and the 2b record `docs/superpowers/records/2026-12-14-genome-browser-r2b-build.md` still bind.

## Global Constraints

- Branch `feat/genome-browser-r2c` from `master` after the design PR (`docs/genome-browser-r2c-design`) merges. Feat worktree: `/Users/nuin/Projects/alignment-kit-r2c`. Lane A worktree: `/Users/nuin/Projects/alignment-kit-r2c-a` on `feat/genome-browser-r2c-a`, branched from the feat branch after Task 1, merged back before Task 11. No other agent edits a worktree while its task runs.
- Node 22 for every gate that runs `node` or `npm`: prefix the command with `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`. The default `node` on PATH is Node 26 and prints smaller gzip numbers; never judge a row with it.
- Maintainer caps (2026-12-14): `index.js`, `react.js`, `svelte.js`, `vue.js` and `element.js` at most 95,232 bytes gzip; `browser-worker.js` at most 41,984; `style.css` at most 14,336; `genome-browser.global.js` at most 204,800 (the 2b plan's cap, unchanged).
- Size, measured with `/Users/nuin/.nvm/versions/node/v22.14.0/bin/node scripts/check-size.mjs` after `npm run build`, then exact bytes with `/Users/nuin/.nvm/versions/node/v22.14.0/bin/node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"`.
- A row of `packages/genome-browser/size-budget.json` that a task grows past rises to the next KiB above its Node 22 size, never past its cap. The commit body names each raised row with its old and new value.
- Stop rule for lane B: build and measure after each spec item. An item that takes any of the 5 entries past 95,232 first applies the byte-saving cleanups of Task 4 Step 0 (in that order, one commit each). Still over: revert the item, stop lane B's code items, and report the measured rows. That item and every later item of the spec's order stay parked; the PR body lists them. Test and doc tasks (9, 10) still run.
- Zero runtime dependencies. `tests/package-entries.test.ts` keeps `dependencies` undefined.
- No edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts`. Check: `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts` prints nothing.
- Clean room: never open igv.js, JBrowse 2, `@gmod/*`, htslib or UCSC kent source.
- No fix adds a fetch. Nothing leaves the browser except fetches of caller URLs.
- One region looks and behaves as at the 2b merge: same DOM, pixels, events and state bytes, except where a task here names the change. Task 8 changes ideogram pixels in 2 places: wedges at the 2 inner ends when the acen rows are under 1 px, and no wedge at an end whose band is unstained (the old wedge's straight edge cut inside the 3.5 px arc there).
- `BrowserState` stays `v: 1`; `cleanState` accepts every 0.7.0 and 2b state unchanged.
- Every new error message is a `Msg` (`{what,cause,fix}`) exported from `src/browser/msg.ts`, listed in `MSG` in `src/browser/msgs.ts`, with a `BRO` sample in `tests/messages.test.ts`; `fix` has the instruction on line 1 ending in `:` and a command or config line after it. A refusal of the regions or the locus field is a plain text line, as the 2b refusals are.
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Writing rules for docs, messages and commits: short sentences, numbers and names, no em or en dashes, no "X, not Y" contrasts, none of the words significant, robust, comprehensive, leverage, scoped, precisely, buildable, seamless, simply, just, easy, powerful. Commit messages name no AI tool or model.
- Older specs and plans under `docs/superpowers/` stay unedited, except the r2c spec amendment in this plan's PR.
- Line numbers are at master `0a5c30e`. After a task edits a file, later tasks find code by function name.

## Review Focus

1. A name picked for one token keeps its copy when the reader then edits another token of the field, and a token whose text changes no longer uses it. Task 5 tests both.
2. `Open beside` at 7 regions with long contig names must refuse past 2,400 characters of locus text, as `setLoci` does, so the link never breaks by that path. Task 4 tests it.
3. A `cytoBandIdeo.txt` whose rows on assembly contigs are all unbanded (no name, `gneg`) draws no bands and must not give the new "0 matching rows" message. Task 7 tests it.
4. The ideogram cache must not draw stale runs after a column resize, a new cytoband file, a contig change or a theme switch. Task 8 tests the width, file and contig keys, and a theme switch with a warm cache.
5. A column still loading must add nothing to the shared feature density and arc maxima, and 1 column must draw exactly as before. Task 6 tests both.

## Plan rulings (2026-12-14)

- P1 (amends spec Lane B item 4): a pick is stored with its token text and its rank among the tokens of equal text, in place of its span. A span moves when the reader edits an earlier token, which would drop the pick; text and rank survive that edit. A token whose text changes no longer matches, so it opens by name. The spec line is amended in this plan's PR.
- P2: the caps live in `packages/genome-browser/size-caps.json`, `check:size` fails on a row above its cap, and `tests/package-tools.test.ts` checks the real files. CI then fails on a raised row in both the unit run and the package job.
- P3: the RR-1 fix sits in `land()`, whose 1-region branch sets `p.name` only for a name token and never clears it (`browser.ts:750`).
- P4: the W3B item "trackScale signature" has no surviving detail (`wave3b-minors.md` was removed with the 2b worktree). Task 6 changes the signature only if the task reviewer names a defect.
- P5: tests-6 (20,000 bands) and the input-12 case (1,000,000 bands at 8 regions) are ungated rows of `npm run benchmark:genome-browser`.
- P6: input-10 covers every path that adds a region or moves one to another contig at 2 or more regions: `openLoci`, `beside()` (`browser.ts:694`) and `setView` (`browser.ts:323`, which `goToHit` uses). The check measures each region at its widest text, start and end at the contig length, so a later pan or zoom cannot push the link past 2,400 characters.
- P7: the root declaration build (`tsconfig.build.json`, all of `src/`) keeps emitting `dist/genome*.d.ts` and `dist/synteny*.d.ts`. No export reaches them, as no export reaches the browser declarations that `dist/` already holds. Task 2 checks the packed file list for JS files and Svelte components, and leaves declarations alone.
- P8: with `wide` (a link, a state, `config.locus` at start-up), regions whose widest text passes 2,400 open the first region alone; `createBrowser` and `setState` never throw for it. `setLoci`, the locus field and `Open beside` refuse.

## Order and models

| Order | Task | Lane | Implementer and reviewer |
|---|---|---|---|
| 1 | Cap file, `check:size` cap check, test | feat | Sonnet |
| 2 | Remove the deprecated msa-canvas entries | A | Sonnet |
| 3 | Remove `msa-canvas synteny prep`; docs of the removal | A | Sonnet |
| 4 | Locus text cap, coordinate names, start-up grouping | B | Sonnet |
| 5 | Typeahead: picked copy, Enter key, stale list, quoted names | B | Sonnet |
| 6 | Shared feature density and arc maxima | B | Sonnet |
| 7 | Message for a cytoband file with 0 matching rows | B | Sonnet |
| 8 | Ideogram ends and the band-run cache; benchmark rows | B | Sonnet |
| 9 | Test-only items | B | Sonnet |
| 10 | Docs, comments and demo items | B | Sonnet |
| 11 | 0.8.0 version, CHANGELOG, final rows, gates | feat | Sonnet |
| final | Whole-branch review | feat | Opus |

Lane A (Tasks 2 and 3) runs while lane B (Tasks 4 to 10) runs. Lane A merges into the feat branch before Task 11.

---

### Task 1: Cap file, cap check and test (tests-3)

**Files:**
- Create: `packages/genome-browser/size-caps.json`
- Modify: `scripts/package-tools.mjs` (beside `overBudget`, line 37), `scripts/check-size.mjs`
- Test: `tests/package-tools.test.ts`

**Interfaces:**
- Produces: `capBreaches(budget:Record<string,number>,caps:Record<string,number>):{entry:string;row:number|undefined;cap:number}[]` in `scripts/package-tools.mjs`: one entry per cap whose budget row is missing or above the cap, in the order of `caps`.

- [ ] **Step 1: Write the failing tests**

```ts
it('capBreaches names a row above its cap and a missing row',()=>{
  expect(capBreaches({'index.js':95233,'vue.js':95232},{'index.js':95232,'vue.js':95232,'element.js':95232}))
    .toEqual([{entry:'index.js',row:95233,cap:95232},{entry:'element.js',row:undefined,cap:95232}]);
});
it('every genome-browser budget row is at or under the maintainer cap',()=>{
  const caps=JSON.parse(readFileSync('packages/genome-browser/size-caps.json','utf8'));
  expect(caps).toEqual({'index.js':95232,'react.js':95232,'svelte.js':95232,'vue.js':95232,'element.js':95232,'browser-worker.js':41984,'style.css':14336,'genome-browser.global.js':204800});
  expect(capBreaches(JSON.parse(readFileSync('packages/genome-browser/size-budget.json','utf8')),caps)).toEqual([]);
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/package-tools.test.ts`
Expected: FAIL, `capBreaches` is not exported and `size-caps.json` does not exist.

- [ ] **Step 3: Implement**

Write `size-caps.json` with the 8 values of the test. Add `capBreaches`. In `check-size.mjs`, for each target whose folder holds `size-caps.json`, print each breach as `${name}: the ${entry} budget row is ${row} bytes, above the maintainer cap of ${cap} in ${caps file}. Only the maintainer raises a cap.` (`row` missing prints `missing`) and exit 1. A one-line comment in `check-size.mjs` says the caps file is the maintainer's.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/package-tools.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs`
Expected: tests PASS; `All N entries are within their gzip budgets.` Then set the `vue.js` row to 95,233 by hand, run `node scripts/check-size.mjs` again, see exit 1 with the cap line, and restore the row. `cd packages/genome-browser && npm pack --dry-run` does not list `size-caps.json`.

- [ ] **Step 5: Commit**

```bash
git add packages/genome-browser/size-caps.json scripts/package-tools.mjs scripts/check-size.mjs tests/package-tools.test.ts
git commit -m "Fail check:size and the unit run when a genome-browser size row passes the maintainer cap"
```

### Task 2: Remove the deprecated msa-canvas entries (lane A)

**Files:**
- Modify: `package.json` (`exports`, `sideEffects`), `scripts/build.mjs` (lines 7, 13 to 16, 20, 34), `scripts/size-budget.json` (lines 14 to 20 and 22 to 29), `scripts/build-packages.mjs` (`stripDeprecation`, lines 59 to 60, and its callers), `scripts/check-package.mjs`, `src/genome*.ts`, `src/genome-react.tsx`, `src/synteny*.ts`, `src/synteny-react.tsx` and the `src/genome/*.ts`, `src/synteny/*.ts` files whose declarations carry `@deprecated Use \`@nuin/`
- Test: `tests/package-entries.test.ts`, `tests/split-packages.test.ts`, `tests/global-build.ts`

**Interfaces:**
- Consumes: nothing from lane B.
- Produces: an msa-canvas package with no `dist/genome*.js`, `dist/synteny*.js`, `dist/msa-genome*` or `dist/msa-synteny*` file and no `dist/svelte/GenomeViewer.svelte` or `SyntenyViewer.svelte` (declarations stay, ruling P7). `dist/synteny-prep.js` and its budget row (line 21) stay for Task 3.

- [ ] **Step 1: Write the failing tests**

In `tests/package-entries.test.ts`:

```ts
it('msa-canvas 0.8.0 has no genome or synteny entry',()=>{
  const p=JSON.parse(readFileSync('package.json','utf8'));
  expect(Object.keys(p.exports).filter(k=>/genome|synteny|GenomeViewer|SyntenyViewer/.test(k))).toEqual([]);
  expect(p.sideEffects.filter((s:string)=>/genome|synteny/.test(s))).toEqual([]);
  expect(Object.keys(JSON.parse(readFileSync('scripts/size-budget.json','utf8'))).filter(k=>/genome|synteny/.test(k))).toEqual(['synteny-prep.js']);
});
it('no source declaration carries the msa-canvas deprecation',()=>{
  expect(()=>execFileSync('git',['grep','-q','@deprecated Use `@nuin/','--','src'])).toThrow(); // git grep -q exits 1 when nothing matches
});
```

Update the existing assertions of `package-entries.test.ts` and `split-packages.test.ts` that list the removed entries, the esbuild list, the size rows and `stripDeprecation`, so they describe 0.8.0.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/package-entries.test.ts tests/split-packages.test.ts`
Expected: FAIL on the 15 genome and synteny keys, the 2 Svelte keys and the 6 `sideEffects` rows.

- [ ] **Step 3: Implement**

Remove the 17 exports and 6 `sideEffects` rows (spec Lane A list). In `scripts/build.mjs` remove the 13 genome and synteny entries of line 7, the 2 global builds (lines 13 to 16), and copy `src/svelte` with a filter that leaves out `GenomeViewer.svelte` and `SyntenyViewer.svelte`; fix the line 34 log text. Remove the 15 genome and synteny rows of `scripts/size-budget.json` (keep `synteny-prep.js`). Remove the `@deprecated Use \`@nuin/...\`` JSDoc lines from the source, then `stripDeprecation` and its calls. In `check-package.mjs`, remove the genome and synteny files of the required list (line 18), the 2 `use client` checks (lines 30 to 31), the genome and synteny consumer imports and code (lines 41 to 65) and the genome page (line 79); add a check that the packed msa-canvas holds no `dist/genome*`, `dist/synteny*`, `dist/msa-genome*` or `dist/msa-synteny*` file. `check-packages.mjs` tests the new packages and stays as it is. Keep every source file, the `deno.json` `publish.exclude` lines and the `knip.json` entries.

- [ ] **Step 4: Verify**

Run, with the Node 22 PATH: `npm run build && npm pack --dry-run --json | node -e "const f=JSON.parse(require('fs').readFileSync(0,'utf8'))[0].files.map(x=>x.path).filter(p=>/^dist\/(genome|synteny|msa-genome|msa-synteny).*\.js$|^dist\/svelte\/(Genome|Synteny)Viewer/.test(p));console.log(f.join(' '))"` prints only `dist/synteny-prep.js`; `npm test`, `npm run check`, `npm run check:quality`, `npm run check:package` pass; `npm run build:packages` and `node scripts/check-size.mjs` pass with the genome-canvas and synteny-canvas rows unchanged.

- [ ] **Step 5: Commit**

```bash
git add -A package.json scripts src tests
git commit -m "Remove the deprecated genome and synteny entries of msa-canvas for 0.8.0"
```

### Task 3: Remove `msa-canvas synteny prep`; docs of the removal (lane A)

**Files:**
- Modify: `bin/msa-canvas.mjs` (lines 25 to 44), `scripts/build.mjs` (lines 17 to 18), `scripts/size-budget.json` (`synteny-prep.js`), `tests/global-build.ts:9`, `README.md`, `docs/RELEASE.md`, `CLAUDE.md`, `docs/USER_GUIDE.md`, `docs/reference/api.md`, `architecture.md`, `frameworks.md`, `functions.md`, `genome.md`, `quick-start.md`, `synteny.md`, `packages/genome-canvas/README.md`, `packages/synteny-canvas/README.md`, `packages/genome-canvas/package.json` (description text only, if it names the old path)
- Test: `tests/synteny-prep.test.ts`

**Interfaces:**
- Produces: `msa-canvas synteny prep ...` exits 1 and prints one stderr line, the constant `prepMoved` exported from `bin/msa-canvas.mjs` in place of `prepNotice`:
  `msa-canvas: "synteny prep" moved to @nuin/synteny-canvas in 0.8.0. Run: npx synteny-canvas prep <in.paf[.gz]> -o <out.syn>`

- [ ] **Step 1: Write the failing test**

In `tests/package-entries.test.ts`, Task 2's budget assertion expects `[]` in place of `['synteny-prep.js']`. In `tests/synteny-prep.test.ts`, the msa-canvas cases become one: running `bin/msa-canvas.mjs synteny prep a.paf -o a.syn` exits 1, its stderr equals `prepMoved` plus a newline, and no `a.syn` is written. The `synteny-canvas prep` cases stay unchanged.

- [ ] **Step 2: Run it to verify it fails**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/synteny-prep.test.ts`
Expected: FAIL, the command still runs prep and exits 0.

- [ ] **Step 3: Implement**

Keep the positional detection of `synteny prep` in `bin/msa-canvas.mjs`; replace the import and run of `dist/synteny-prep.js` with the `prepMoved` line and exit 1; drop the `synteny prep` line of the usage text. Remove the `synteny-prep.js` build and budget row, and its name from `tests/global-build.ts:9`. Then the docs: each file of the Files list states that 0.8.0 removed the paths and gives the new specifier (`@nuin/msa-canvas/genome/react` becomes `@nuin/genome-canvas/react`); `CLAUDE.md` drops the deprecation sentence and the msa-canvas `genome-worker.js` budget sentence. Run `node scripts/build-guide.mjs` to rebuild `demo/public/guide/`.

- [ ] **Step 4: Verify**

Run, with the Node 22 PATH: `npm run build && npm test && npm run check:quality`. Then `git grep -nE "msa-canvas/(genome|synteny)|msa-genome\.global|msa-synteny\.global|dist/synteny-prep|removed in 0\.8\.0" -- ':!docs/superpowers' ':!CHANGELOG.md'` prints only lines that describe the removal as done.

- [ ] **Step 5: Commit**

```bash
git add -A bin scripts tests README.md CLAUDE.md docs/RELEASE.md docs/USER_GUIDE.md docs/reference packages demo/public/guide
git commit -m "Remove msa-canvas synteny prep and document the 0.8.0 removal"
```

### Task 4: Locus text cap, coordinate names and start-up grouping (input-10, RR-7, RR-1)

**Files:**
- Modify: `src/browser/browser.ts` (`openLoci` :772, `beside` :694, `land` :748, `locText` :829, constructor :121 to :133)
- Test: `tests/browser-regions.test.ts`, `tests/browser-names.test.ts`

**Interfaces:**
- Produces: a private `widest(cs:string[]):number` on `GenomeBrowser`: the length of the locus text of regions on contigs `cs` with start and end at each contig's length (`formatLocus({contig:c,start:L,end:L})` per region, joined by spaces), the most any pan or zoom of those regions writes. `const longText=(n:number,len:number):string` at module level returning `${n} regions need ${num(len)} characters of locus text; a link holds at most ${num(MAXTEXT)}. Close a region or open fewer.`

- [ ] **Step 0 (only when the stop rule calls for it in any lane B task): byte-saving cleanups**

In this order, one commit each, measuring after each: (1) the dead guards in `beside()`; (2) the cytoband fix text duplicated in `src/browser/msg.ts`; (3) the display-name rule duplicated in `browser.ts` and `assembly.ts`; (4) unread top-level figure fields of the export at 2 or more columns, if no type exported from `src/genome-browser.ts` names them. Each keeps `npm test` green.

- [ ] **Step 1: Write the failing tests**

```ts
it('refuses regions whose widest locus text passes 2,400 characters and keeps the old regions',...);
//  assembly of 8 contigs named 'c'+'x'.repeat(299)+i, 10,000 bp each; setLoci(8 contig names) throws longText(8, widest); getLoci() unchanged
it('goToHit refuses to move a region to a contig that takes the text past 2,400',...);
//  7 regions on short contigs plus 1 on a 2,000-character contig fit; goToHit of a hit on another 2,000-character contig in region 2: region 2 stays, the refusal line shows
it('a link whose regions pass the widest text opens its first region alone',...);
//  hash state of 8 regions on 290-character contigs with short coordinates (text under 2,400, widest over): createBrowser resolves, getLoci() has 1 region, no throw
it('Open beside refuses past 2,400 characters of locus text',...);
//  7 regions of those contigs open; a feature detail on region 3; the Open beside button: 7 regions stay, the sr line and the toolbar status show longText(8, len)
it('8 regions of 250-character contig names survive pans and setState(getState())',...);
//  widest under 2,400; pan each region to the contig end; setState(getState()) does not throw; getLoci() equal before and after
it('a coordinate move at 1 region clears the name of the region',...);
//  goToHit(U6 hit on chr1); setLocus('chr1:100-200'); setLoci([...getLoci(),'chr2:1-100']); header text of column 1 is 'chr1:100-200'
it('an echo of the same locus at 1 region keeps the name',...);
//  goToHit(U6 hit on chr1); setLocus(getLocus()); setLoci([...getLoci(),'chr2:1-100']); header text of column 1 starts with 'U6'
it('a config name locus keeps the grouping of its contig through start-up',...);   // browser-names.test.ts
//  config.locus 'BRCA1' (name index hit on chr17), an alignment track with options group set and groupContig 'chr17', first contig chr1: after the name resolves, the track options still hold group and groupContig 'chr17'
it('a config name locus that fails ends a grouping on a contig no region shows',...); // browser-names.test.ts
//  same config with the name index down: once the lookup fails, group and groupContig are gone and one state event says so
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-regions.test.ts tests/browser-names.test.ts`
Expected: the 2,400 tests FAIL (no refusal), the name test FAILS (header shows `U6`), the start-up grouping test FAILS (group dropped). If the start-up grouping test passes before any change, record that in the task report, delete it, and leave RR-7's code alone (spec: drop an item whose test cannot fail).

- [ ] **Step 3: Implement**

`openLoci`, `beside` and `setView` (when the contig of a region changes at 2 or more regions) compute `widest` of the regions after the change and refuse past `MAXTEXT` with `longText`: `openLoci` throws, `beside` and `setView` call `refuse`. With `wide`, `openLoci` opens the first region alone in place of throwing (ruling P8). In `land`, the 1-region branch keeps `p.name=t` for a name token, and for a locus token clears `p.name` when the view's locus text after the move differs from before it. In the constructor, skip the `ends()` of line 123 while a `config.locus` name lookup is pending (line 133's condition); the lookup's `then` runs `ends()` after `land` or after a failed or moved lookup, and calls `state()` when `ends()` removed a grouping.

- [ ] **Step 4: Verify**

Run: the two test files, then `npm test`, then the size commands of Global Constraints.
Expected: PASS; the 5 entries at or under 95,232.

- [ ] **Step 5: Commit**

```bash
git add src/browser/browser.ts tests/browser-regions.test.ts tests/browser-names.test.ts
git commit -m "Refuse regions past 2,400 characters of locus text, clear a region name on a coordinate move, keep a grouping until the start-up name resolves"
```

### Task 5: Typeahead: picked copy, Enter key, stale list, quoted names (input-5, L-T13-ASK, W3A)

**Files:**
- Modify: `src/browser/toolbar.ts` (`ToolbarHooks.go` :81, `locusField` :105 to :200), `src/browser/browser.ts` (the `go` hook :102 to :104, `resolve` :724)
- Test: `tests/browser-typeahead.test.ts`

**Interfaces:**
- Produces: `ToolbarHooks.go(text:string,live:()=>boolean,picks?:(NameHit|undefined)[]):boolean|string|Promise<boolean|string>`; `picks[i]` is the hit picked for token `i` of `tokens(text)`. The browser's `go` hook places each picked token before it decides whether to wait: `p.ls[i]=this.hitLocus(picks[i])`, collecting the picked hits. `resolve(p:Plan,text:string,live=()=>true,hits0:NameHit[]=[])` starts its `hits` from `hits0`, and the hook passes the picked hits there or to `form(p,hits)`, so `byName` never runs for a picked token.
- Toolbar state: `let pk:{t:string;r:number;h:NameHit}[]`, a pick's token text, its rank among the tokens of equal text, and its hit (ruling P1). `locus()` (the field set by navigation) empties it. `run` keeps only the entries it matched.

- [ ] **Step 1: Write the failing tests**

Fixture: a name index with 2 `U6` rows, on chr1 first and chr2 second, and `BRCA1` on chr1.

```ts
it('a pick in a multi-token field opens the picked copy of a repeated name',...);
//  field 'BRCA1 U6', caret in U6, list shows 2 rows; choose the chr2 row: region 2 is on chr2
it('a pick keeps its copy when another token is edited',...);          // Review Focus 1
//  after the pick, edit 'BRCA1' to 'BRCA2' and press Enter: region 2 is still on chr2
it('a token whose text changes no longer uses its pick',...);
//  after the pick, change 'U6' to 'U6atac' (a third index name on chr3) and press Enter: region 2 is on chr3
it('Enter with an open list in a multi-token field keeps the list',...);
//  field 'BRCA1 U', caret in U, list open for 'U'; Enter with no row active: list stays open, no error line
it('the name list closes at once when the reader types in another token',...);
//  list shown for 'U6' in 'BRCA1 U6'; caret moved into BRCA1 and 'x' typed: the list is hidden before 150 ms pass, so no row of it can be picked
it('a name holding a double quote is refused in a multi-token field',...);
//  index name 'a"b'; field 'BRCA1 a"', pick it: field text unchanged, the error line reads 'A name with a double quote opens alone; clear the other names first.'
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-typeahead.test.ts`
Expected: FAIL on the copy, Enter, stale-list and quote tests.

- [ ] **Step 3: Implement**

On `input`, the list closes at once unless the token under the caret still starts with the text the list was asked for (`asked`); `choose()` reads `input.value` and `span()` at the click and drops the `at` variable. In a multi-token field it refuses a name with `"` (line above, field unchanged), else writes the token as today and stores `{t:r.name,r:rank,h:r}` in `pk`. `run(t)` builds `picks` from `tokens(t)` by text and rank and passes it to `hk.go`. The hook applies `picks` only when `p.toks.length` equals `picks.length`; `plan()` returns the whole text as 1 token when it parses as one locus. `settle` and `run` compare `asked` with `qry()` in place of `t`. The browser's `go` hook places the picked tokens first, so a plan whose open tokens all have picks needs no index lookup.

- [ ] **Step 4: Verify**

Run: the test file, `npm test`, then the size commands.
Expected: PASS; the 5 entries at or under 95,232.

- [ ] **Step 5: Commit**

```bash
git add src/browser/toolbar.ts src/browser/browser.ts tests/browser-typeahead.test.ts
git commit -m "Open the picked copy of a repeated name, keep the name list on Enter in a multi-token field, refuse a quoted name beside others"
```

### Task 6: Shared feature density and arc maxima (draw-3)

**Files:**
- Modify: `src/browser/painter.ts:31` (`DrawOpts`), `src/browser/browser.ts` (`trackScale` :61), `src/browser/draw/feature.ts:39-43`, `src/browser/draw/alignment.ts:226-231`
- Test: `tests/browser-draw.test.ts`, `tests/browser-regions.test.ts`

**Interfaces:**
- Produces: `DrawOpts` gains `featureMax?:number` and `arcMax?:number`. `trackScale` returns them: `featureMax` is the largest bin of `d.density` over the columns whose feature data draws as density (`tv.options.mode==='density'`, or no features and a density); `arcMax` is the largest `junctions.count` over the alignment columns whose band is on (`bandOn`). A column without data adds nothing. `drawFeature` uses `o.featureMax??` its own maximum; the arc code uses `o.arcMax??` its own.

- [ ] **Step 1: Write the failing tests**

```ts
it('feature density scales to featureMax when it is given',...);   // browser-draw.test.ts, recording painter
//  density [1,2] drawn with featureMax 4: the top of bin 2 sits at half the height it has with no featureMax
it('junction arcs scale to arcMax when it is given',...);           // browser-draw.test.ts
//  one junction of count 10 drawn with arcMax 100: arc height equals arc(10,100).h
it('2 columns of a feature density track share one maximum',...);   // browser-regions.test.ts
//  densities with maxima 3 and 6 in 2 columns: the tallest bin of column 1 is half the height of column 2's
it('a loading column adds nothing to the shared maxima, and 1 column draws as before',...); // Review Focus 5
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-draw.test.ts tests/browser-regions.test.ts`
Expected: FAIL; `featureMax` and `arcMax` are ignored.

- [ ] **Step 3: Implement** the two `DrawOpts` fields, the two maxima in `trackScale`, and the two `??` reads. `paint` (:402) and the figure (:871) already pass `trackScale` output at 2 or more columns.

- [ ] **Step 4: Verify**

Run: the two test files, `npm test`, then the size commands.
Expected: PASS; the 5 entries at or under 95,232.

- [ ] **Step 5: Commit**

```bash
git add src/browser/painter.ts src/browser/browser.ts src/browser/draw/feature.ts src/browser/draw/alignment.ts tests/browser-draw.test.ts tests/browser-regions.test.ts
git commit -m "Share the feature density and junction arc maxima across columns"
```

### Task 7: Message for a cytoband file with 0 matching rows (L-PARK-W2)

**Files:**
- Modify: `src/browser/cytobands.ts` (`parseCytobands`), `src/browser/msg.ts`, `src/browser/msgs.ts`
- Test: `tests/browser-cytobands.test.ts`, `tests/messages.test.ts`

**Interfaces:**
- Produces: `cytobandNone(file:string,contig:string):Msg` in `msg.ts`. Draft text, editable within the Msg rules: what `No row of ${file} is on a contig of the assembly.`; cause `Its first row names ${contig}, which the assembly does not have.`; fix `Use the cytoband file of this assembly, or map the names with an alias table:\nassembly: { aliases: 'aliases.txt' }`. `parseCytobands` returns it as `warn` when the file has 1 or more data rows and none on a contig `canon` knows. Rows on a known contig count even when they add no band.

- [ ] **Step 1: Write the failing tests**

```ts
it('a file with no row on an assembly contig warns with cytobandNone',...);
//  parseCytobands('chrZ\t0\t10\tp1\tgneg\n','b.txt',()=>undefined).warn equals cytobandNone('b.txt','chrZ'); bands.size 0
it('unbanded cytoBandIdeo rows on assembly contigs give no warning',...);   // Review Focus 3
//  'chr1\t0\t1000\t\tgneg\n' with canon chr1: warn undefined, bands.size 0
it('the browser emits one error with trackId cytobands for a file of 0 matching rows',...);
```

Add the `BRO` sample of `cytobandNone` in `tests/messages.test.ts`.

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-cytobands.test.ts tests/messages.test.ts`
Expected: FAIL; no warning.

- [ ] **Step 3: Implement** the counter of rows on a known contig and the first unknown contig name in `parseCytobands`, and `cytobandNone` in `msg.ts` and `MSG`. The browser path (`browser.ts:129-130`) already emits `warn`.

- [ ] **Step 4: Verify**

Run: the two test files, `npm test`, then the size commands.
Expected: PASS; the 5 entries at or under 95,232.

- [ ] **Step 5: Commit**

```bash
git add src/browser/cytobands.ts src/browser/msg.ts src/browser/msgs.ts tests/browser-cytobands.test.ts tests/messages.test.ts
git commit -m "Report a cytoband file with no row on an assembly contig"
```

### Task 8: Ideogram ends, band-run cache and benchmark rows (RR-2, FW T28, input-12, tests-6)

**Files:**
- Modify: `src/browser/draw/ruler.ts` (`ideo` :13 to :35), `scripts/genome-browser-benchmark.mjs`, `docs/performance.md`
- Test: `tests/browser-cytobands.test.ts` (or `tests/browser-draw.test.ts` where the recording painter lives)

**Interfaces:**
- Produces: `runs(cy:Cyto,L:number,W:number):Op[]` exported from `ruler.ts` for tests: the ideogram's draw operations for a contig of `L` bp at width `W`, cached in a `WeakMap<Cyto,Map<string,Op[]>>` keyed `${L} ${W}`, at most 16 keys per `Cyto` (the oldest goes). `Op` is a tuple the painter replays (`rect` or `path` with its arguments) that holds a stain index, never a color: `ideo` resolves colors from `c` at each replay, so a theme switch needs no new cache entry. `ideo` replays `runs(...)` and draws the outlines.

- [ ] **Step 1: Write the failing tests**

```ts
it('the centromere ends stay round when the acen rows are under 1 px',...);
//  a 248 Mb contig with 2 acen rows of 100 bp at W 600: wedge paths draw at the 2 inner ends as at the outer ends (8 wedges where 4 drew)
it('a corner wedge draws only at an end whose band is stained, outside the 3.5 px arc',...);
//  end bands gneg: no wedge; every wedge point lies on or outside the circle of radius 3.5 at its corner
it('runs is cached per contig length and width, and a new width, contig or file computes again',...); // Review Focus 4
//  runs(cy,L,600)===runs(cy,L,600); !==runs(cy,L,601); !==runs(cy,L2,600); !==runs(cy2,L,600)
it('the cached drawing equals the uncached drawing',...);
//  recorded ops of ideo on a fresh cache and on a warm cache are equal
it('a theme switch with a warm cache draws in the new colors',...);   // Review Focus 4
//  ideo with light colors, then dark colors on the same cy, L, W: the second recording holds the dark band color and no light one
```

- [ ] **Step 2: Run them to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-cytobands.test.ts`
Expected: FAIL; 4 wedges, `runs` not exported.

- [ ] **Step 3: Implement** the inner-end wedges when the arms split and the acen rows draw as runs, wedges that follow the arc and draw only at a stained end, then `runs` with its cache. Measure after the wedges and again after the cache (stop rule; input-12 is last in the spec's order).

- [ ] **Step 4: Add the ungated benchmark rows**

`scripts/genome-browser-benchmark.mjs` gains 2 rows with no gate: `ideogram 20,000 bands` (1 region; print the band width in px) and `ideogram 1,000,000 bands at 8 regions` (pan p95 in ms). Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`; the 22 gates pass and the 2 rows print. `docs/performance.md` records both rows with the band width.

- [ ] **Step 5: Verify and commit**

Run: `npm test`, then the size commands. Expected: PASS; the 5 entries at or under 95,232.

```bash
git add src/browser/draw/ruler.ts scripts/genome-browser-benchmark.mjs docs/performance.md docs/genome-browser-benchmark-results.json tests
git commit -m "Keep the centromere ends round, cache the ideogram band runs, add ungated ideogram benchmark rows"
```

### Task 9: Test-only items (tests-2, tests-5, tests-11, W3A, W3B, W4, FW)

**Files:**
- Modify: tests only, as listed per step. No `src/` change; a test that cannot be fixed without a source change goes in the task report.

- [ ] **Step 1: Cytoband tests** (`tests/browser-cytobands.test.ts`): tests-5, 'the ideogram draws in the overview of 1 region' reads `exportSvg` after `expect.poll` on the band rect count; tests-11, the `soon` helper (:144) races 5,000 ms in place of 300; W4, the band rect tests (:98 to :111) key on a stain attribute or the `band` color read from `readColors`, in place of the literal `#44566b`.
- [ ] **Step 2: Region tests** (`tests/browser-regions.test.ts`, `tests/browser-pane.test.ts`): W3A, a stale-lookup test of the `resolve` `live()` guard (a second Enter before the first lookup ends: only the second lands); W3A, fix lines read `PANES_MAX` and `MAXTEXT` in place of 8 and 2,400; W3A, the pane sweep test (`browser-pane.test.ts:32`) fails through `expect` with the width and count in the message; W3B, the pan test asserts without the regex it uses today; W3B, `setState` with `'chr1:1-100 zz'` keeps the old regions and reports the bad token; W3B, the 2-signal test checks the shared range values; W3B, the echo test waits by polling (the load flake); W4, the drag test finds column 2 from the column rects.
- [ ] **Step 3: Typeahead tests** (`tests/browser-typeahead.test.ts`): W3A, tests for a stale caret (caret moved after the list showed), a quoted token (`"heat shock" BRCA1`) and an empty token (2 spaces).
- [ ] **Step 4: Docs and session tests**: tests-2, a test in `tests/docs-genome-browser.test.ts` reads the 3 release 2b gates of `docs/genome-browser-benchmark-results.json` and finds each value and limit in the `docs/performance.md` table; W4, the `COL_MIN=100` source pin there reads `COL_MIN` from `src/browser/pane.ts`; W4, the 2b screening test (:98) checks the table counts against `docs/source-similarity-results-browser-2b.json`; FW, the L-W3B-OB test (`browser-final-fixes.test.ts:173`) checks the built CSS rule through the compiled stylesheet or computed style in place of a regex on `style.css`; FW, the api-5 test polls in place of its 50 ms wait (`browser-integrations.test.ts:174`); FW, `clean070` in `tests/browser-session.test.ts:405` pins the 0.7.0 tag filter rule as a literal in place of calling the live `parseTagFilter`.
- [ ] **Step 5: Verify and commit**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test` twice, and once under load: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-cytobands.test.ts tests/browser-regions.test.ts --sequence.concurrent`. Expected: PASS each time. Each new or changed test is checked to fail when the behavior it pins breaks (revert one line of the code it covers, run, restore).

```bash
git add tests
git commit -m "Harden the 2b tests the final review parked: polls for timing, constants for limits, checks that can fail"
```

### Task 10: Docs, comments and demo items (W4, RR-3 to RR-6, FW T29)

**Files:**
- Modify: `examples/browser/main.ts`, `docs/performance.md`, `docs/reference/genome-browser.md` (:68, :178, :217), `docs/reference/genome-browser-guide.md` (:426), `src/browser/track-view.ts:77`, `src/browser/types.ts:21`, `CHANGELOG.md` (the `locus` prop example of "Regions side by side")

- [ ] **Step 1:** W4: the demo "Two regions" link calls `setLoci` from a click handler that waits for the `createBrowser` promise, so a click before it resolves opens the regions once it does.
- [ ] **Step 2:** W4: the `docs/performance.md` size table worker cells for tasks 6 and 7 are measured again at their commits (`git log` of the 2b branch merge) or marked `unverified`.
- [ ] **Step 3:** RR-3: the `errFor` JSDoc names the contig of the region the error shows in. RR-5: the `types.ts:21` comment says what an unplaced token does at 2 or more regions. RR-4: the reference and the guide say the `locus` prop's first value goes through `config.locus`, which reads the name index, and later values through `setLocus`, which does not. RR-6: the reference names the redirect error code at both places. T29: the CHANGELOG `locus` prop example says the same as RR-4.
- [ ] **Step 4: Verify and commit**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && npm run check && node scripts/build-guide.mjs && npm run build:demo`. Expected: PASS; `git diff --stat` shows no `dist` change of any package from the 2 comment edits.

```bash
git add examples/browser/main.ts docs src/browser/track-view.ts src/browser/types.ts CHANGELOG.md demo/public/guide
git commit -m "Fix the parked 2b doc lines, comments and the demo Two regions link"
```

### Task 11: 0.8.0 version, CHANGELOG, final rows and gates

**Files:**
- Modify: `package.json`, `package-lock.json`, `deno.json`, `packages/genome-canvas/package.json`, `packages/synteny-canvas/package.json`, `packages/genome-browser/package.json`, `CHANGELOG.md`, `docs/performance.md`
- Test: `tests/version-sync.test.ts` (unchanged; it checks the bump)

**Interfaces:**
- Consumes: the merged lanes; the list of lane B items that shipped and any that the stop rule parked.

- [ ] **Step 0:** Merge lane A (`feat/genome-browser-r2c-a`) into the feat branch. Both lanes commit `demo/public/guide/`; resolve a conflict there by running `node scripts/build-guide.mjs` and committing its output.
- [ ] **Step 1:** Set 0.8.0 in the 6 files (`npm version 0.8.0 --no-git-tag-version` for the root and lock, by hand for `deno.json` and the 3 packages). Run `npx vitest run tests/version-sync.test.ts`; expected PASS.
- [ ] **Step 2:** `CHANGELOG.md`: `## Unreleased` becomes `## 0.8.0 (<merge date>)` with `### Breaking` (the 17 msa-canvas exports and `msa-canvas synteny prep`, each old specifier with its new one), the existing 2b `### Added` lines, and `### Fixed` (one line per shipped 2c item, in plain words). The Upgrading section gains a table row for the removed paths.
- [ ] **Step 3:** `docs/performance.md` gets a release 2c size row per entry under Node 22, against the 95,232 cap, and drops the msa-canvas genome and synteny rows.
- [ ] **Step 4: Gates**, each with the Node 22 PATH, all at the branch head: `npm test`; `npm run check`; `npm run check:quality`; `npm run test:coverage` (at or above 90 / 85 / 90 / 95); `npm run test:browser` (Chromium all pass; WebKit all pass or only the RR-8 load timeout); `npm run benchmark:genome-browser` (22 of 22 gates); `node scripts/check-size.mjs`; `npm run check:package`; `npm run check:datasets`; `npm run sync:tokens -- --check`; `npm run build:demo`; `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts` prints nothing.
- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json deno.json packages/*/package.json CHANGELOG.md docs/performance.md
git commit -m "Release 0.8.0: genome browser 2b and 2c, msa-canvas without the deprecated entries"
```

The PR body lists: the shipped 2c items, any item the stop rule parked with its measured rows, every raised size row, the items that stay parked (spec "Items that stay parked"), and for the maintainer before the `v0.8.0` tag: check npm trusted publishing on `@nuin/genome-canvas`, `@nuin/synteny-canvas` and `@nuin/genome-browser`.

## Spec coverage

| Spec item | Task |
|---|---|
| tests-3 | 1 |
| Lane A removal list | 2, 3 |
| `msa-canvas synteny prep` exit line | 3 |
| input-10 (with `Open beside`, P6) | 4 |
| RR-7 | 4 |
| RR-1 (FW T27) | 4 |
| input-5 with stale `at` | 5 |
| L-T13-ASK | 5 |
| W3A double-quote escape | 5 |
| draw-3 (trackScale signature: P4) | 6 |
| L-PARK-W2 0 matching rows | 7 |
| RR-2 with FW T28 | 8 |
| input-12 | 8 |
| Byte-saving cleanups | 4 Step 0 |
| tests-6 | 8 |
| tests-2, tests-5, tests-11, W3A, W3B and W4 tests, FW tests | 9 |
| W4 demo link, W4 worker cells, RR-3 to RR-6, FW T29 | 10 |
| Release 0.8.0, CHANGELOG, final rows | 11 |
| Acceptance gates | 11 Step 4 |
| Items that stay parked | PR body (11) |
| CRAM | not built (spec: pending inputs) |
