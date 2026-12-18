# Genome browser release 3a: track folders, metadata facets and trackMeta, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** give `@nuin/genome-browser` track folders, a text filter, metadata facets with counts, `Show all` per folder and a `trackMeta` TSV, and keep JBrowse 2 `category` and `metadata` in `genome-browser import`.

**Architecture:** 3 new modules in `src/browser/`: `trackmeta.ts` (validators, merge, TSV parser), `folders.ts` (pure tree, facet and match functions plus the DOM of the find block and the list) and `drop.ts` (file drop helpers moved out of `selector.ts`). `browser.ts` reads the TSV beside the cytoband file, merges it with inline values and hands rows to the selector; the worker and the draw code do not change. 10 tasks run in order in one worktree; the controller rebases onto master before Task 10, which writes every figure that depends on the merged state.

**Tech Stack:** TypeScript, esbuild, Tailwind v4 (build time only), Vitest (jsdom and node), Playwright (Chromium, WebKit) with axe. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-17-genome-browser-r3a-folders-design.md` (approved 2026-12-17). The overview `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` also binds. Spec line numbers below are lines of the 3a spec file.

## Global Constraints

- Branch `feat/genome-browser-r3a` in its own worktree, made from master `9f33f33`. Implementers never rebase. The controller rebases onto master (prep, and any release merged before 3a) right before Task 10.
- Every `node`, `npm` or `npx` command runs under Node 22.14.0: prefix it with `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`. The default `node` is Node 26 and prints other gzip sizes.
- `AK_PORT=4192` for Playwright, the dev server and the benchmark of this lane.
- Benchmark runs never overlap across lanes. The controller starts Task 9 Step 4 and Task 10 Step 4 only while 3b and 3c run no `npm run benchmark:genome-browser`, since the 16, 50 and 100 ms gates measure the whole machine (item 4 of Spec gaps for the maintainer).
- Caps: `index.js`, `react.js`, `svelte.js`, `vue.js`, `element.js` at most 95,232 gzip bytes; `browser-worker.js` at most 41,984; `style.css` at most 14,336; `genome-browser.global.js` at most 204,800. An entry over 95,232 stops the task: revert the last change and report the rows (pick 1, the `import()` move, is the maintainer's call).
- `packages/genome-browser/size-budget.json` is edited only in Task 10. Before Task 10, `scripts/check-size.mjs` exits 1 for rows the branch grows past; that is expected. Tasks record `element.js` from the one-liner of each task.
- 0 bytes go to `browser-worker.js` and the `host-*.js` chunk. No change to `src/browser/painter.ts`, `src/browser/draw/`, `src/browser/colors.ts`, `src/browser/browser-worker.js`, `src/browser-worker.js`, `src/browser/worker-client.ts`, `src/formats/source.ts` or `src/tokens.json`. No edit to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts`.
- `trackmeta.ts`, `folders.ts` and `drop.ts` import nothing from `src/genome/`. The CLAUDE.md test at `tests/docs-genome-browser.test.ts:61-69` counts the files that do (11 today).
- Zero runtime dependencies. No new track type, no new `--ak-*` token.
- No new fetch target. The TSV is read only from the `trackMeta` URL or `File`, through `open()` with `fetchInit`, `allowOrigins` and `redirect: 'manual'`. Tracks with `visible: false` are never fetched.
- TSV rows, folder open state, the filter text and facet picks never enter `getState()`, the `gb` hash, the share link or `exportSession()`. `STATE_KEYS` (`session.ts:9`) gains nothing.
- Metadata keys and values reach the page only as text nodes (`h()` kids, `dom.ts:6-9`). Facets filter the selector list only; they never change what a track draws.
- Every error a user sees is a `Msg` in `src/browser/msg.ts`, listed in `MSG` (`msgs.ts:3`) with a sample in `BRO` (`tests/messages.test.ts:15`). The status line and the `Show all` notice are plain text.
- Clean room: never open igv.js, JBrowse, `@gmod`, htslib, modkit or pysam source. The importer follows the public JBrowse 2 config docs for `category` and `metadata`.
- Source style of `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix. The Tailwind utilities banned at UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md:190` stay out, so the chevron turns in plain CSS.
- Docs, messages, `SKIP` reasons and commits pass the word lists `BAD` (`tests/messages.test.ts:16`) and `BAN` (`tests/jbrowse-import.test.ts:14`), hold no em or en dash, and commits name no AI tool or model.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- `tests/browser-ui.test.ts:210-278` and the axe block `tests/genome-browser.spec.ts:298-307` pass with no edit.
- Line numbers are at `9f33f33`. After a task edits a file, later tasks find code by name.
- Knip (`npm run check:quality`) flags an export that no other module and no test imports. A task exports a name only when a test or a later task imports it; the Interfaces blocks list the names that cross a file, and every other constant or type stays module-private.

## Review Focus

1. Metadata keys and values that hold markup, such as `<img src=x onerror=alert(1)>`, must show as text in chips, result rows and the status line. Task 6 tests it.
2. A TSV header or an inline key named `__proto__` or `constructor` must stay a plain metadata key and change no prototype. Tasks 1 and 2 test it.
3. A `trackMeta` read that lands while the user types in the filter must keep the input element, its text, its caret and the picks. Task 6 tests it.
4. Esc pressed while an input method composes in the filter field must leave the text and the panel alone. Task 6 tests it.
5. A `trackMeta` read that ends after `destroy()` must emit no event and touch no DOM. Task 4 tests it.

## Plan rulings (2026-12-17)

- R1: `mergeMeta` lives in `trackmeta.ts` and is exported. The spec unit-tests the merge (line 351) but gives it no module. Cost if wrong: one import moves.
- R2: `okMeta` returns the kept entries and the first dropped entry as `[sub, value, accepted]`. `checkConfig` needs the key path and the importer needs "any drop"; a boolean serves neither. Cost: none.
- R3: an empty string, inline or in the TSV, is no value and no error. An inline entry that the rules drop counts as missing, so the table's value for that key shows. Cost: a user may expect the bad inline value to block the table's.
- R4: the TSV has 7 warning kinds: header columns, empty ID, repeated ID, extra cells, long value, bad category, rows past 10,000. Spec table row 5 (line 162) splits in 2 so each cause names one problem. Cost: one more `error` event than a reader of line 162 expects.
- R5: column 1 may have an empty header; the header kinds apply from column 2. Only the first column whose header is `category` in any case holds the path; a later one is a metadata key under its exact header text. Cost: none.
- R6: `parseTrackMeta` drops a leading BOM and splits at `\r?\n` itself, so a test can call it on raw text. `text()` already does both on the file path. Cost: about 20 bytes.
- R7: metadata objects are built with `Object.fromEntries` over entry lists, never by `o[k]=v`, so `__proto__` stays a key. Cost: none.
- R8: `SelView` has only optional fields, so `{}` is a fresh view. `browser.ts` holds `private sv:SelView={}` with `import type` only. Cost: none.
- R9: `selRows()` and `showAll(ids)` are private methods of `GenomeBrowser`, and tests reach them through a cast, as `tests/genome-browser.spec.ts` reaches `tracks`. Task 4 can then test the merge before the DOM shows it. Cost: 2 method names in the class.
- R10: every folder row keeps its `Show all` button; a press with 0 hidden tracks does nothing. In result mode `Show all <n>` counts hidden results and renders only when n is 1 or more. Cost: a press with nothing to open gives no feedback.
- R11: the root list's button is labeled `Show more tracks`; the spec names labels for folders and results only (line 213). Every `Show more` button reads `Show 200 more` as spec lines 213 and 228 write it, and adds the rest when fewer remain. Cost: a label; see spec gap 6 for the text.
- R12: the status line is empty in tree mode and reads `${num(hits)} of ${num(total)} tracks match` in result mode. A `Show all` notice replaces it until the next filter, pick, folder or `Show more` redraw. Notices: `Opened 24 of ${num(h)} hidden tracks in ${path}. Press Show all again for the next 24.` and `Opened 24 of ${num(h)} hidden results. Press Show all again for the next 24.` Cost: wording.
- R13: the `Metadata` button has `aria-label="Metadata"` and `aria-describedby` on its `N picked` span, which is empty with no picks (line 247 adds the text, line 276 keeps labels fixed). Cost: none.
- R14: facet value ties sort by code unit order (`<`), not by locale. Cost: mixed-case values sort uppercase first.
- R15: each row's search text is the name, the path joined by `/` and each value, lowercased and joined with `\n`, so a word never spans 2 fields. Cost: none.
- R16 (controller ruling, 2026-12-17, supersedes spec lines 219 and 228 on one point): every list shows at most 200 track rows. Folder rows do not count toward the cap and always render after the track rows and after that list's `Show more` button. Loose tracks still sit at the top of the root, so Sequence stays first. Why: at 5,000 tracks the spec's generator gives 250 loose tracks, and a cap that counted folder rows hid all 3 folders behind `Show more tracks`, against the Goal and the DOM table (spec line 235). Cost if wrong: Task 5's order rule and 2 tests change back.
- R17: `loadCytobands` is renamed `loadTable` with no second name. Only `browser.ts:930` imports it, and knip flags an unused export. Cost: none.
- R18: `exportSession()` adds `trackMeta` when it is a non-blank string and drops a `File`. Tracks keep inline `category` and `metadata` as the caller wrote them, through `portable()`. Cost: an invalid inline value survives into the session file and is reported again on load.
- R19: the timing gates measure from the event to a forced layout (`getBoundingClientRect()` on the changed element), so the 8.3 ms display refresh does not round the value. `createBrowser` is timed to its resolve. Cost: paint time is not counted.
- R20: the benchmark reads `port = +(process.env.AK_PORT || 4191)`, as `scripts/synteny-benchmark.mjs:12` does. The 5,000 track URLs are `/hidden/tNNNN.bw`; the server answers them with `data/signal.bw` and counts each request. The request gate reads the count before the toggle step, which opens 1 track. Cost: none at the rebase, since 3c writes the identical line.
- R21: benchmark results. Task 9 runs the gates and does not commit `docs/genome-browser-benchmark-results.json`. Task 10 freezes the file as it stands on master (the 2c run) as `docs/genome-browser-benchmark-results-0.8.0.json` for the 2c test, runs the benchmark, and freezes its own run as `docs/genome-browser-benchmark-results-3a.json` for the 3a test. Reruns by 3b and 3c then break no 3a or 2c cell. `docs/performance.md` names both files in backticks, not as `](x.json)` links: the test at `tests/docs-genome-browser.test.ts:56-60` requires every linked JSON in `package.json` `files`, and the 0.7.0 file is named the same way. Cost: 2 files of about 14 KB.
- R22: the axe spec mounts the second browser through an inline module script, `import {createBrowser} from '/src/genome-browser.ts'`, which the Vite dev server serves. Playwright transpiles `page.evaluate` callbacks, and a dynamic `import()` inside one breaks. Cost: the spec needs the dev server, as the rest of `tests/genome-browser.spec.ts` does.
- R23: Task 10 updates the size table of `docs/performance.md` in place, as prep does, and adds `### Release 3a gates` after `### Release 2c gates`. A row of `size-budget.json` rises only when the measured size passes it, to the next multiple of 1,024 above the size, never above the cap. Cost: none.
- R24: CLAUDE.md names the 3 new modules in the genome browser paragraph, and the list of the test `names the new browser modules in CLAUDE.md` (`tests/docs-genome-browser.test.ts:305-307`) gains them. The spec's doc list (lines 328-341) omits CLAUDE.md; that test shows earlier releases added their modules. Cost: 1 line.
- R25: the test that a bad `trackMeta` starts no read and takes no ID lives in `tests/browser-folders.test.ts` beside the fetch harness; `tests/browser-config.test.ts` keeps the `checkConfig` cases. Spec line 378 puts both in the config file, which has no `createBrowser` harness. Cost: none.

## Spec gaps for the maintainer

1. Root order at 5,000 tracks: settled by the controller ruling R16 (folder rows outside the cap, after the track rows).
2. The table at line 235 says 500 tracks render "folder rows only"; the generator of lines 361-363 puts 25 loose tracks at the root, so 25 track rows render too. Tests pin 25.
3. `scripts/genome-browser-benchmark.mjs:11` hard-codes port 4191. Task 9 reads `AK_PORT` (R20) with the text `port = +(process.env.AK_PORT || 4191)`. 3c writes the same text byte for byte, so git merges that line with no conflict; 3b inherits it at its rebase.
4. 3a, 3b and 3c may run the benchmark on one machine at the same time. The 16, 50 and 100 ms gates then measure a loaded machine. The controller should run Task 9 Step 4 and Task 10 Step 4 with no other lane benchmarking.
5. The prep PR already adds `## Unreleased` with `### Changed`. 3a adds `### Added` under it (Task 10 Step 5); 3b and 3c append to the same headings, so each later lane merges CHANGELOG by hand.
6. `Show 200 more` (spec lines 213, 228) reads 200 when fewer remain, for example 53 at the 5,000-track root. The plan keeps the spec text (R11); `Show ${n} more` costs about 10 bytes if the maintainer prefers it.
7. 3b and 3c rerun the benchmark and overwrite `docs/genome-browser-benchmark-results.json`. 3b adds no gate and restores the file with `git checkout` (its Task 16). 3c freezes its run as `-3c.json` with its own 29-gate test (its Task 19 Step 2). Neither creates `-0.8.0.json` again, since 3a adds it.

## Order and models

| Order | Task | Implementer and reviewer |
|---|---|---|
| 1 | Types, validators, merge and messages | Sonnet |
| 2 | The trackMeta parser and `loadTable` | Sonnet |
| 3 | Pure folder, facet and match functions | Sonnet |
| 4 | `drop.ts`, the browser read and the selector hooks | Sonnet |
| 5 | Tree list, `Show more`, `Show all` and the row patch | Sonnet |
| 6 | Filter, facets, result mode and focus rules | Sonnet |
| 7 | JBrowse import and `check` | Sonnet |
| 8 | Reference and UI spec docs | Sonnet |
| 9 | Axe spec and the 5 benchmark gates | Sonnet |
| 10 | Size rows, results, changelog and all gates (after the controller's rebase) | Sonnet |
| final | Whole-branch review | Opus |

---

### Task 1: Types, validators, merge and messages

**Files:**
- Create: `src/browser/trackmeta.ts`
- Modify: `src/browser/types.ts:7` (`TrackConfig`), `:29` (`BrowserConfig`); `src/browser/config.ts` (`checkConfig`, `:111-148`); `src/browser/msg.ts`; `src/browser/msgs.ts`
- Test: `tests/browser-folders.test.ts` (new, `// @vitest-environment jsdom`), `tests/browser-config.test.ts`, `tests/messages.test.ts`

**Interfaces:**
- Produces, `src/browser/types.ts`: `TrackConfig` gains `category?:string[];metadata?:Record<string,string>`; `BrowserConfig` gains `trackMeta?:string|File`. Each gets one JSDoc line in the style of `types.ts:6`.
- Produces, `src/browser/trackmeta.ts` (no table at module level; numbers only):
  - `const CAT_MAX=8,NAME_MAX=64,VAL_MAX=200,KEYS_MAX=32,ROWS_MAX=10000;` (module-private; Task 2 uses them in the same file)
  - `export interface MetaRow{path?:string[];meta:Record<string,string>}`
  - `export function okPath(x:unknown):x is string[]`: true for a list of 1 to 8 strings, each 1 to 64 characters, holding a character other than a space and no `/`.
  - `export function okMeta(x:unknown):{meta:Record<string,string>;bad?:[sub:string,value:unknown,accepted:string]}`: the kept entries in key order, at most 32; `''` is dropped silently. `bad` is the first dropped entry: `['',x,'an object of text values']` when `x` is not a plain object; `['',key,'a key of 1 to 64 characters']`; `['.'+key,value,'a text of at most 200 characters']` for a non-string or long value; `['.'+key,value,'one of the first 32 keys']`.
  - `export function mergeMeta(c:TrackConfig,row?:MetaRow):{path:string[];meta:Record<string,string>}`: `path` is `c.category` when `okPath` passes, else `row?.path`, else `[]`. `meta` is `okMeta(c.metadata).meta`, then the row's keys it lacks, 32 keys in all.
- Produces, `src/browser/msg.ts`:
  - `metaRead=(file:string,cause:string):Msg` with what `` `Track metadata unavailable for ${file}` `` and fix `"Give a tab-separated file, plain or gzip, with a header row and the track id in column 1:\ntrackMeta: 'https://data.example.org/tracks.tsv'"`.
  - `metaLine=(file:string,line:number,cause:string):Msg` with what `` `${file} line ${line}` `` and fix `"Write one row per track: its id in column 1, then one cell per header column:\ntracks: [{ id: 'tumor-1', url: 'https://data.example.org/tumor-1.bam' }]"`.

- [ ] **Step 1: Write the failing tests**

In `tests/browser-folders.test.ts`, `describe('trackmeta rules')`:

```ts
it('okPath takes 1 to 8 names of 1 to 64 characters without a slash',()=>{
  expect(okPath(['Reads','Tumor'])).toBe(true);expect(okPath(Array(8).fill('a'))).toBe(true);expect(okPath(['x'.repeat(64)])).toBe(true);
  for(const x of [[],Array(9).fill('a'),['x'.repeat(65)],['a/b'],[''],['  '],['a',1],'Reads',undefined])expect(okPath(x),JSON.stringify(x)).toBe(false);
});
it('okMeta keeps text values and names the first dropped entry',()=>{
  expect(okMeta({tissue:'liver',empty:''})).toEqual({meta:{tissue:'liver'}});
  expect(okMeta({a:'x',n:5,b:'y'})).toEqual({meta:{a:'x',b:'y'},bad:['.n',5,'a text of at most 200 characters']});
  expect(okMeta({a:'v'.repeat(201)}).bad).toEqual(['.a','v'.repeat(201),'a text of at most 200 characters']);
  expect(okMeta({['k'.repeat(65)]:'x'}).bad).toEqual(['','k'.repeat(65),'a key of 1 to 64 characters']);
  expect(okMeta('x').bad).toEqual(['','x','an object of text values']);expect(okMeta([1]).bad?.[2]).toBe('an object of text values');
  const many=Object.fromEntries(Array.from({length:33},(_,i)=>['k'+i,'v']));const r=okMeta(many);
  expect(Object.keys(r.meta)).toHaveLength(32);expect(r.bad).toEqual(['.k32','v','one of the first 32 keys']);
});
it('okMeta keeps __proto__ and constructor as plain keys',()=>{       // Review Focus 2
  const r=okMeta(JSON.parse('{"__proto__":"x","constructor":"y"}'));
  expect(Object.keys(r.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(r.meta)).toBe(Object.prototype);expect(({} as Record<string,unknown>).x).toBeUndefined();
});
it('mergeMeta: inline wins per key, an empty or dropped inline value shows the table value, 32 keys in all',()=>{
  const row={path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}};
  expect(mergeMeta({category:['Mine'],metadata:{tissue:'lung',assay:''}},row)).toEqual({path:['Mine'],meta:{tissue:'lung',assay:'WGS',donor:'D1'}});
  expect(mergeMeta({category:['a/b'],metadata:{donor:5 as never}},row)).toEqual({path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}});
  expect(mergeMeta({},undefined)).toEqual({path:[],meta:{}});
  const in32=Object.fromEntries(Array.from({length:32},(_,i)=>['k'+i,'v']));expect(Object.keys(mergeMeta({metadata:in32},row).meta)).toHaveLength(32);
});
```

In `tests/browser-config.test.ts`, `describe('release 3a config')`:

```ts
it('reports a trackMeta that is not a non-blank URL or a File',()=>{
  const [e]=checkConfig({trackMeta:5 as never});
  expect(e).toMatchObject({code:'format',trackId:'config',message:'trackMeta: 5 is not a URL or a File'});expect(e.fix).toBe("Set trackMeta like this:\ntrackMeta: 'https://data.example.org/tracks.tsv'");
  expect(checkConfig({trackMeta:new Blob(['x']) as never})[0].message).toBe('trackMeta: a Blob is not a URL or a File');
  expect(checkConfig({trackMeta:'  '})[0].message).toBe('trackMeta: "  " is not a URL or a File');
  expect(checkConfig({trackMeta:'tracks.tsv'})).toEqual([]);expect(checkConfig({trackMeta:new File(['x'],'t.tsv')})).toEqual([]);
});
it('reports a bad category once per track and names the first dropped metadata key',()=>{
  const es=checkConfig({tracks:[{url:'a.bw',category:['a/b']},{url:'b.bw',metadata:{tissue:'liver',n:5 as never,m:6 as never}},{url:'c.bw',category:['A'],metadata:{t:'x'}}]});
  expect(es.map(e=>e.message)).toEqual(['tracks[0].category: ["a/b"] is not a list of 1 to 8 names of 1 to 64 characters without a slash','tracks[1].metadata.n: 5 is not a text of at most 200 characters']);
  expect(es.every(e=>e.trackId==='config'&&e.code==='format')).toBe(true);
});
```

In `tests/messages.test.ts`, add to `BRO`: `metaRead:[['tracks.tsv','the file has no header line'],'tracks.tsv']` and `metaLine:[['tracks.tsv',4,'the row has no track id in column 1, so it is skipped'],'tracks.tsv line 4']`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-config.test.ts tests/messages.test.ts`
Expected: FAIL; `src/browser/trackmeta.ts` does not exist, `checkConfig` reports nothing for the 3 keys, `MSG` lacks `metaRead` and `metaLine`.

- [ ] **Step 3: Implement**

Write `trackmeta.ts` with the Interfaces block (R2, R3, R7). In `checkConfig`, beside the cytobands check (`config.ts:114`): `trackMeta` is wrong unless it is a string with a non-space character or a `File` (a `Blob` without a name is wrong), through `no('trackMeta',v,'a URL or a File',"trackMeta: 'https://data.example.org/tracks.tsv'")`. In the track loop (`:128`): `category` set and `!okPath` gives `no(p+'category',t.category,'a list of 1 to 8 names of 1 to 64 characters without a slash',"tracks: [{ url: 'https://data.example.org/reads.bam', category: ['Reads', 'Tumor'] }]")`; `metadata` set with `okMeta(...).bad` gives one `no(p+'metadata'+sub,value,accepted,"tracks: [{ url: 'https://data.example.org/reads.bam', metadata: { tissue: 'liver' } }]")`. Add `metaRead` and `metaLine` to `msg.ts` and `MSG`. The `msgs.ts:2` comment becomes `Every browser-side message, for the audit; the worker does not import this file.`

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-config.test.ts tests/messages.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS.

Then measure: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"`
Expected: every entry at or under 95,232. Record `element.js` and `jbrowse.js` in the task report. Do not edit `size-budget.json`.

- [ ] **Step 5: Commit**

```bash
git add src/browser/trackmeta.ts src/browser/types.ts src/browser/config.ts src/browser/msg.ts src/browser/msgs.ts tests/browser-folders.test.ts tests/browser-config.test.ts tests/messages.test.ts
git commit -m "Add category, metadata and trackMeta to the browser config, with their checks and messages"
```

### Task 2: The trackMeta parser and `loadTable`

**Files:**
- Modify: `src/browser/trackmeta.ts` (add `parseTrackMeta`), `src/browser/assembly.ts:14` (too-large text), `:22` (rename)
- Create: `tests/fixtures/browser/trackmeta.tsv`
- Test: `tests/browser-folders.test.ts`

**Interfaces:**
- Consumes: `MetaRow`, `okPath` and the module-private caps `NAME_MAX`, `VAL_MAX`, `KEYS_MAX`, `ROWS_MAX` (Task 1, same file); `metaRead`, `metaLine`, `err` from `msg.ts`.
- Produces:
  - `export function parseTrackMeta(text:string,file:string):{rows:Map<string,MetaRow>;warn:Msg[]}` in `trackmeta.ts`. It throws `err('format',metaRead(file,'the file has no header line'))` when no header line exists. `warn` holds one `metaLine` per kind, in the order of each kind's first line.
  - `export const loadTable:(src:string|File,o:OpenOptions)=>Promise<string>` in `assembly.ts`, the old `loadCytobands` under a new name (R17). `browser.ts:3` and `:930` switch to it.

Grammar, from spec lines 144-166: header is the first line that is not blank and does not start with `##`, with 1 leading `#` removed (R6: drop a leading BOM, split at `\r?\n`). After the header, blank lines and lines starting with `#` are skipped. Cells split at tabs and are trimmed of spaces; an empty cell is no value; a short row has empty cells. Column 1 is the ID (R5). The first column from column 2 whose header is `category` in any case is the path: split at `/`, names trimmed, empty names dropped, then `okPath`. Every other column is a metadata key. At most 10,000 data rows. Line numbers count every line of the file from 1.

Kinds and causes (R4). The cause ends with `; ${n} more lines` (header: `; ${n} more columns`) when the kind recurs:

| Kind | Effect | Draft cause |
|---|---|---|
| header column: empty, over 64 characters, a repeat, or past the 32nd metadata column | column skipped | `column ${c} has no name, so it is skipped` (or `a name over 64 characters`, `the name of column ${k}`, `32 metadata columns before it`) |
| empty ID | row skipped | `the row has no track id in column 1, so it is skipped` |
| repeated ID | first row wins | `the id ${id} repeats line ${first}, so the row is skipped` |
| more cells than the header | extra cells skipped | `the row has ${k} cells and the header ${h}, so the extra cells are skipped` |
| value over 200 characters | cell skipped | `the ${key} value has ${len} characters, more than 200, so the cell is skipped` |
| category cell that fails `okPath` | cell skipped | `the category cell is not 1 to 8 names of 1 to 64 characters, so the cell is skipped` |
| data rows past 10,000 | skipped | `the file has more than 10,000 rows, so the rows from here on are skipped` |

A row whose ID no track has gives no message (spec line 168).

- [ ] **Step 1: Write the fixture and the failing tests**

`tests/fixtures/browser/trackmeta.tsv`, tab-separated, 15 lines (`<TAB>` is a tab; line 9's last cell is 201 `x`; line 10's category is `Bad/` then 65 `y`):

```text
## synthetic sample sheet of the 3a tests
#id<TAB>category<TAB>assay<TAB>tissue
t01<TAB>Reads/Tumor<TAB>WGS<TAB>liver
t02<TAB>Reads//Normal/<TAB>WGS<TAB>lung
t03<TAB>Signal/ChIP/H3K27ac<TAB>ChIP-seq<TAB>liver
<TAB>Reads<TAB>WGS<TAB>liver
t04<TAB>Reads<TAB>RNA-seq<TAB>brain<TAB>extra
t01<TAB>Reads<TAB>WGS<TAB>kidney
t05<TAB>Variants<TAB>WGS<TAB>xxxx...x
t06<TAB>Bad/yyyy...y<TAB>WGS<TAB>liver
t07<TAB><TAB>RNA-seq<TAB>
unknown-9<TAB>Reads<TAB>WGS<TAB>liver

# a comment after the header
t08<TAB>Signal<TAB>ATAC-seq<TAB>lung
```

In `tests/browser-folders.test.ts`, `describe('parseTrackMeta')`:

```ts
const FX=readFileSync('tests/fixtures/browser/trackmeta.tsv','utf8');
it('reads the fixture: paths, metadata, and one warning per kind',()=>{
  const {rows,warn}=parseTrackMeta(FX,'trackmeta.tsv');
  expect([...rows.keys()]).toEqual(['t01','t02','t03','t04','t05','t06','t07','unknown-9','t08']);
  expect(rows.get('t01')).toEqual({path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}});
  expect(rows.get('t02')!.path).toEqual(['Reads','Normal']);expect(rows.get('t03')!.path).toEqual(['Signal','ChIP','H3K27ac']);
  expect(rows.get('t04')).toEqual({path:['Reads'],meta:{assay:'RNA-seq',tissue:'brain'}});
  expect(rows.get('t05')!.meta).toEqual({assay:'WGS'});expect(rows.get('t06')!.path).toBeUndefined();
  expect(rows.get('t07')).toEqual({meta:{assay:'RNA-seq'}});
  expect(warn.map(m=>m.what)).toEqual([6,7,8,9,10].map(n=>`trackmeta.tsv line ${n}`));
});
it('drops a byte order mark and reads CRLF',()=>{
  const a=parseTrackMeta('\uFEFF'+FX.replace(/\n/g,'\r\n'),'trackmeta.tsv'),b=parseTrackMeta(FX,'trackmeta.tsv');
  expect([...a.rows]).toEqual([...b.rows]);expect(a.warn).toEqual(b.warn);
});
it('takes a category column in any case and skips bad header columns with one warning',()=>{
  const head=['id','Category','','x','x','k'.repeat(65),...Array.from({length:33},(_,i)=>'m'+i)].join('\t');
  const {rows,warn}=parseTrackMeta(head+'\nr1\tA/B\t1\t2\t3\t4\t'+Array(33).fill('v').join('\t')+'\n','h.tsv');
  expect(rows.get('r1')!.path).toEqual(['A','B']);expect(Object.keys(rows.get('r1')!.meta)).toEqual(['x',...Array.from({length:31},(_,i)=>'m'+i)]);
  expect(warn.map(m=>m.what)).toEqual(['h.tsv line 1']);expect(warn[0].cause).toMatch(/column 3.*4 more columns/);
});
it('keeps __proto__ and constructor headers as plain keys',()=>{        // Review Focus 2
  const {rows}=parseTrackMeta('id\t__proto__\tconstructor\nr1\tx\ty\n','p.tsv');
  expect(Object.keys(rows.get('r1')!.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(rows.get('r1')!.meta)).toBe(Object.prototype);
});
it('reads 10,000 data rows and warns once at the 10,001st',()=>{
  const t='id\tx\n'+Array.from({length:10001},(_,i)=>`r${i}\tv`).join('\n');const {rows,warn}=parseTrackMeta(t,'big.tsv');
  expect(rows.size).toBe(10000);expect(warn.map(m=>m.what)).toEqual(['big.tsv line 10002']);expect(warn[0].cause).toContain('10,000');
});
it('throws metaRead for a file with no header line',()=>{
  for(const t of ['','\n\n','## a\n## b\n'])expect(()=>parseTrackMeta(t,'e.tsv')).toThrow('Track metadata unavailable for e.tsv: the file has no header line');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts`
Expected: FAIL; `parseTrackMeta` is not exported.

- [ ] **Step 3: Implement**

`parseTrackMeta` per the grammar and the kinds table, building each `meta` with `Object.fromEntries` (R7). In `assembly.ts`, rename `loadCytobands` to `loadTable` (JSDoc: `The whole text of a table read whole (cytobands, trackMeta), a URL or a File.`) and update `browser.ts:3` and `:930`. The `big` error at `assembly.ts:14` becomes `` `${f} is above the ${PLAIN_CAP} byte cap for tables read whole.` `` with fix `Give a table under 64 MiB, plain or gzip.`

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-cytobands.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS; knip reports no unused export.

- [ ] **Step 5: Commit**

```bash
git add src/browser/trackmeta.ts src/browser/assembly.ts src/browser/browser.ts tests/fixtures/browser/trackmeta.tsv tests/browser-folders.test.ts
git commit -m "Parse the trackMeta table and read it with the cytoband reader, renamed loadTable"
```

### Task 3: Pure folder, facet and match functions

**Files:**
- Create: `src/browser/folders.ts`
- Test: `tests/browser-folders.test.ts`

**Interfaces:**
- Produces, `src/browser/folders.ts` (Tasks 4 to 6 use these names unchanged):
  - `const OPEN_MAX=50,ROWS=200,FACETS=8,VALUES=24,ALL=24,FIND_MIN=10;` (module-private; Tasks 5 and 6 use them in the same file, and their tests use the literal numbers)
  - `export interface SelRow{id:string;name:string;kind:string;swatch:string;shown:boolean;path:string[];meta:Record<string,string>}`
  - `export interface SelView{open?:Map<string,boolean>;closed?:boolean;more?:Map<string,number>;q?:string;pick?:Map<string,Set<string>>;facets?:boolean;find?:boolean}`: `open` by folder key, `closed` set at the first render that holds a folder (more than 50 tracks), `more` rows shown per list key (`''` the root, a folder key, `'\n'` the results), `q` the filter text, `pick` key to picked values, `facets` the `Metadata` disclosure, `find` the find block was made (R8).
  - `interface Folder{name:string;key:string;path:string[];rows:SelRow[];subs:Folder[];n:number}` and `interface Facet{key:string;values:string[]}` (module-private unless a test names them; the exported functions return them): `key` is `path.join('/')`, `''` for the root; `rows` its own tracks in list order; `subs` in order of first use; `n` the tracks at every depth.
  - `export function tree(rows:SelRow[]):Folder`
  - `export function keys(rows:SelRow[]):Facet[]`: the 8 keys held by the most tracks, ties in order of first use; per key the 24 values held by the most tracks, ties by code unit order (R14).
  - `export function match(rows:SelRow[],q:string,pick:Map<string,Set<string>>,fs:Facet[]):{hits:SelRow[];counts:Map<string,Map<string,number>>}`: words split at whitespace, each a case-insensitive substring of the search text (R15); keys are not searched. Picks: AND across keys, OR within a key, a track without a picked key fails. `counts.get(k).get(v)`: tracks that pass the words and the picks of every key but `k`, and hold `k=v`, for each value of `fs`.
  - `export function under(rows:SelRow[],path:string[]):SelRow[]`: rows whose path starts with `path`, every depth, in list order.
- Produces, test helper at the top of `tests/browser-folders.test.ts` (Tasks 5 and 6 use it):

```ts
const P=[['Reads','Tumor'],['Reads','Normal'],['Variants','Somatic'],['Signal','ChIP','H3K27ac']];
const gen=(n:number):SelRow[]=>Array.from({length:n},(_,i)=>({id:'t'+String(i).padStart(4,'0'),name:`Track ${i}`,kind:'BigWig',swatch:'#888',shown:false,path:i%20?P[i%4]:[],meta:{assay:`assay${i%6}`,tissue:`tissue${i%12}`,donor:`donor${i%40}`,status:`status${i%3}`}}));
const R=(id:string,meta:Record<string,string>,path:string[]=[],name=id):SelRow=>({id,name,kind:'BigWig',swatch:'#888',shown:false,path,meta});
```

`gen` gives 5% loose tracks and the spec's 4 paths and 4 keys of 6, 12, 40 and 3 values (spec lines 361-363). At 500: 25 loose, `Reads` 225 (`Normal` 125, `Tumor` 100), `Variants` 125, `Signal` 125. At 5,000: 250 loose, `Reads/Normal` 1,250.

- [ ] **Step 1: Write the failing tests**

`describe('folder functions')`:

```ts
it('tree: loose tracks at the root, folders in order of first use, counts at every depth',()=>{
  const t=tree(gen(500));
  expect(t.rows).toHaveLength(25);expect(t.subs.map(f=>f.name)).toEqual(['Reads','Variants','Signal']);
  expect(t.subs[0].subs.map(f=>[f.key,f.n])).toEqual([['Reads/Normal',125],['Reads/Tumor',100]]);expect(t.subs.map(f=>f.n)).toEqual([225,125,125]);
  expect(t.subs[2].subs[0].subs[0].key).toBe('Signal/ChIP/H3K27ac');
});
it('under lists every depth in list order',()=>{expect(under(gen(500),['Reads']).slice(0,3).map(r=>r.id)).toEqual(['t0001','t0004','t0005']);expect(under(gen(500),['Reads'])).toHaveLength(225);});
it('keys: most held first, ties by first use; values most held first, ties in text order',()=>{
  expect(keys([R('a',{tissue:'lung',assay:'WGS'}),R('b',{assay:'RNA',tissue:'liver'}),R('c',{tissue:'liver',donor:'D1'})])).toEqual([{key:'tissue',values:['liver','lung']},{key:'assay',values:['RNA','WGS']},{key:'donor',values:['D1']}]);
  expect(keys(gen(500)).map(f=>[f.key,f.values.length])).toEqual([['assay',6],['tissue',12],['donor',24],['status',3]]);
  expect(keys([R('a',{Tissue:'x'}),R('b',{tissue:'x'})]).map(f=>f.key)).toEqual(['Tissue','tissue']);   // keys are case-sensitive: 2 facets
  const nine=Array.from({length:9},(_,j)=>Array.from({length:9-j},(_,k)=>R(`k${j}-${k}`,{['k'+j]:'v'}))).flat();expect(keys(nine).map(f=>f.key)).toEqual(['k0','k1','k2','k3','k4','k5','k6','k7']);
});
it('match: every word in the name, the path or a value; keys are not searched',()=>{
  const rs=[R('a',{tissue:'liver',assay:'WGS'},['Reads','Tumor'],'Tumor reads'),R('b',{tissue:'lung',assay:'WGS'},['Reads','Normal'],'Normal reads'),R('c',{tissue:'liver',assay:'ChIP-seq'},['Signal','ChIP'],'H3K27ac'),R('d',{},[],'Loose')],no=new Map<string,Set<string>>();
  const ids=(q:string,p=no)=>match(rs,q,p,keys(rs)).hits.map(r=>r.id);
  expect(ids('reads TUMOR')).toEqual(['a']);expect(ids('reads/tumor')).toEqual(['a']);expect(ids('liver chip')).toEqual(['c']);expect(ids('tissue')).toEqual([]);expect(ids('')).toEqual(['a','b','c','d']);
  expect(ids('',new Map([['tissue',new Set(['liver','lung'])]]))).toEqual(['a','b','c']);
  expect(ids('',new Map([['tissue',new Set(['liver','lung'])],['assay',new Set(['WGS'])]]))).toEqual(['a','b']);
});
it('match: a chip count ignores the picks of its own key',()=>{
  const rs=gen(500),fs=keys(rs),p=new Map([['tissue',new Set(['tissue4','tissue5'])],['assay',new Set(['assay4'])]]),m=match(rs,'',p,fs);
  expect(m.hits).toHaveLength(42);expect(m.counts.get('tissue')!.get('tissue4')).toBe(42);expect(m.counts.get('assay')!.get('assay5')).toBe(42);
  expect(match(rs,'tissue4 tumor',new Map(),fs).hits).toHaveLength(34);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts`
Expected: FAIL; `src/browser/folders.ts` does not exist.

- [ ] **Step 3: Implement** the constants, types and the 4 functions of the Interfaces block. No DOM in this task. `match` at 5,000 rows should take a few ms; a cached lowercase search text per row is allowed (spec line 422).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS. Knip counts the test imports as uses.

- [ ] **Step 5: Commit**

```bash
git add src/browser/folders.ts tests/browser-folders.test.ts
git commit -m "Add the folder tree, facet keys and match functions of the track selector"
```

### Task 4: `drop.ts`, the browser read and the selector hooks

**Files:**
- Create: `src/browser/drop.ts`
- Modify: `src/browser/selector.ts` (`:5` `SelRow`, `:8-12` `SelectorHooks`, `:14-20` moved out, `refresh` `:68-76`), `src/browser/browser.ts` (imports `:3`, `:24`, `:28`; `Boot` `:54`; fields near `:83`; constructor beside the cytoband read `:133-137`; `tracksPanel` `:562-569`; `exportSession` `:875-881`; `createBrowser` `:928-931`, `:944`)
- Test: `tests/browser-folders.test.ts`, `tests/browser-session.test.ts`

**Interfaces:**
- Consumes: `mergeMeta`, `parseTrackMeta`, `MetaRow` (Tasks 1, 2); `metaRead` (Task 1); `loadTable` (Task 2); `SelRow`, `SelView` (Task 3).
- Produces:
  - `src/browser/drop.ts`: `export type DT`, `export function filesOf(dt:DT|null|undefined):File[]`, `export const isFiles=(dt:DT|null|undefined):boolean`, moved from `selector.ts:14-20` unchanged. `selector.ts` and `browser.ts` import them from `./drop`.
  - `SelectorHooks` in `selector.ts` gains `view:SelView;gen():number;warn():string|undefined;showAll(ids:string[]):void`, and `rows():SelRow[]` uses the `SelRow` of `folders.ts` (the local one at `:5` goes). `LocalFile` stays in `selector.ts`.
  - `GenomeBrowser` private state: `meta=new Map<string,MetaRow>()`, `mgen=0` (rises when a table arrives), `metaErr?:string` (the `message` of a failed read), `sv:SelView={}`. Private methods (R9): `selRows():SelRow[]` (each track with `...mergeMeta(t.options,this.meta.get(t.id))`) and `showAll(ids:string[]):void` (sets `hold`, toggles each ID on, clears `hold`, then 1 `state()`).
  - `browser.ts` imports `selector` and `type LocalFile` from `./selector`, `type {SelRow,SelView}` from `./folders`. `tracksPanel` stays the only value use of `selector.ts`.
  - `Boot` (`browser.ts:54`) gains `meta?:[Promise<string|BrowserTrackError>,string]`, the read and the file name (`leaf(url)` or the `File` name), shaped as `cyto`. `browser.ts:24` adds `metaRead` to its `./msg` import.

Read path (spec lines 132-140): `createBrowser` starts `loadTable(trackMeta,{policy})` next to the cytoband read when `trackMeta` is a non-blank string or a `File`, catches a non-`BrowserTrackError` as `err('format',metaRead(file,msg))`, and adds `trackMeta` to `taken`. A value that `checkConfig` reports starts no read and takes no ID. The constructor parses the text with `parseTrackMeta` on the main thread (a throw becomes the read error), stores the rows, raises `mgen`, emits each warning as `err('format',w,'trackMeta')`, and calls `this.picker?.refresh()`. A failed read sets `metaErr` and emits 1 error with `trackId` `trackMeta`. Both paths return at once when `this.dead`.

The selector shows `hk.warn()` as `p.gb:px-3 gb:py-1.5 gb:text-xs gb:text-warn` directly above the list, updated by `refresh`. Nothing else in the selector DOM changes in this task.

- [ ] **Step 1: Write the failing tests**

In `tests/browser-folders.test.ts`, `describe('browser trackMeta')`, with `worker: false`. Copy the harness of `tests/browser-cytobands.test.ts:1-40` (the `Blob` and `File` stubs from `node:buffer`, the fetch stub by path with a `calls` list and the `/slow/` gate, the canvas `getContext` stub, `mk` over `createBrowser` with `H='https://h.test/'`, `chromSizes` from `tests/fixtures/browser/chrom.sizes`). `beforeEach` adds `files['trackmeta.tsv']=raw('trackmeta.tsv')`; the map holds bytes, so every table goes in through `raw` or `te.encode`. `mk(config)` returns `{b,el,errors}` as `:34-40` does, with no cytobands argument. As there, the `error` listener attaches after `createBrowser` resolves; emit the trackMeta errors from the constructor `then`, as the cytoband errors are emitted at `browser.ts:132-137`, so that listener sees them. Tracks are `{url:'https://data.example.org/<id>.bw',id,visible:false}`.

```ts
it('reads trackMeta from a URL and merges it with inline values',...);
//  tracks t01..t08 and t03 with metadata {tissue:'lung',assay:''}, t04 with category ['a/b']; trackMeta H+'trackmeta.tsv'
//  poll until selRows() gives t01 a path: t01 {path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}}; t03 meta {tissue:'lung',assay:'ChIP-seq'}; t04 path ['Reads']
it('reads trackMeta from a gzip File with a byte order mark and CRLF',...);
//  new File([gzipSync(Buffer.from('\uFEFF'+FX.replace(/\n/g,'\r\n')))],'trackmeta.tsv.gz'): same selRows() as the URL case
it('emits one trackMeta error per kind and none for an unknown ID',...);
//  errors with trackId 'trackMeta': messages start with 'trackmeta.tsv line 6' .. 'line 10' (5); none names unknown-9
it('a track added later picks up its row, and a wrong inline value added at run time is dropped with no error',...);
//  addTrack({url:'https://data.example.org/u.bw',id:'unknown-9',visible:false}); selRows() gives it path ['Reads']
//  addTrack({url:'https://data.example.org/v.bw',id:'v1',visible:false,category:['a/b'],metadata:{k:5 as never}}): selRows() gives v1 path [] and meta {}; the error list gains nothing (no checkConfig on addTrack)
it('a failed read keeps its code, emits one error and shows its line in the selector',...);
//  trackMeta H+'missing.tsv' (404): one error {code:'http',trackId:'trackMeta'}; open Tracks: the p before the ul holds that message
it('a file with no header line fails with metaRead',...);
//  '## x\n' as empty.tsv: one error {code:'format',trackId:'trackMeta'}, message 'Track metadata unavailable for empty.tsv: the file has no header line'
it('a bad trackMeta starts no read and takes no ID; a good one takes trackMeta',...);
//  trackMeta 5 and a track with id 'trackMeta': no fetch of a table, the track keeps id 'trackMeta'; with trackMeta H+'trackmeta.tsv' the track gets 'trackMeta-2'
it('hidden tracks are never fetched',...);
//  500 tracks with visible:false on data.example.org: 0 calls to data.example.org
it('showAll toggles the tracks on with one state event',...);
//  (b as any).showAll(['t01','t02']): both visible in getState(), the state listener ran once
```

Review Focus 5, in full:

```ts
it('a read that ends after destroy emits nothing',async()=>{
  let go!:()=>void;gate=new Promise<void>(r=>{go=r;});files['slow/trackmeta.tsv']=raw('trackmeta.tsv');
  const {b,errors}=await mk({trackMeta:H+'slow/trackmeta.tsv',tracks:[{url:'https://data.example.org/t01.bw',id:'t01',visible:false}]});
  b.destroy();go();await new Promise(r=>setTimeout(r,5));
  expect(errors).toEqual([]);expect((b as unknown as {meta:Map<string,unknown>}).meta.size).toBe(0);
});
```

In `tests/browser-session.test.ts` (its fetch stub maps a URL name to a fixture file name, so `files['t.tsv']='trackmeta.tsv'` serves the table):

```ts
it('exportSession keeps inline category and metadata and a trackMeta URL, and drops a trackMeta File',...);
//  config tracks [{url,id:'a',category:['Reads'],metadata:{tissue:'liver'}}], trackMeta H+'t.tsv': exportSession().tracks[0] has both keys, exportSession().trackMeta === H+'t.tsv'
//  with trackMeta new File(['id\n'],'t.tsv'): no trackMeta key
it('exportSession never carries a value from the trackMeta table',...);
//  trackMeta H+'trackmeta.tsv' (rows for t01), tracks [{url,id:'t01',visible:false}]; after selRows() shows path ['Reads','Tumor']: exportSession().tracks[0] has no 'category' and no 'metadata' key
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-session.test.ts`
Expected: FAIL; no read starts, `selRows` and `showAll` do not exist.

- [ ] **Step 3: Implement** the move to `drop.ts`, the hooks, the read path, the warning line and `exportSession` (R18: `...(typeof c.trackMeta==='string'&&c.trackMeta.trim()?{trackMeta:c.trackMeta}:{})` beside `cytobands` at `:879-880`).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-session.test.ts tests/browser-ui.test.ts tests/browser-cytobands.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS; `tests/browser-ui.test.ts` unedited.

Then the size one-liner of Task 1 Step 4 (after `npm run build`). Expected: every entry at or under 95,232; `browser-worker.js` unchanged from the base, 33,221 at `9f33f33` (32,691 if the base already holds prep's `minifySyntax`). Record `element.js`.

- [ ] **Step 5: Commit**

```bash
git add src/browser/drop.ts src/browser/selector.ts src/browser/browser.ts tests/browser-folders.test.ts tests/browser-session.test.ts
git commit -m "Read trackMeta beside the cytoband file, merge it into the selector rows and move the drop helpers to drop.ts"
```

### Task 5: Tree list, `Show more`, `Show all` and the row patch

**Files:**
- Modify: `src/browser/folders.ts` (list DOM), `src/browser/selector.ts` (`refresh`, the find block skeleton), `src/browser/dom.ts:12-24` (`chev`), `src/browser/style.css` (after `:158`, and the fold rule)
- Test: `tests/browser-folders.test.ts`

**Interfaces:**
- Consumes: `SelRow`, `SelView`, `Folder`, `tree`, `under`, `OPEN_MAX`, `ROWS`, `ALL`, `FIND_MIN`, `gen`, `R` (Task 3); `SelectorHooks` with `view`, `gen`, `warn`, `showAll` (Task 4).
- Produces:
  - `export function listView(...)` in `folders.ts`: the `li` elements of the list in tree mode. Its parameters are the implementer's choice, written in its JSDoc. Task 6 adds result mode to it.
  - The find block `div[data-find]`, made at the first refresh where the list holds 10 tracks or more or any row has a path or metadata, then kept (`SelView.find`). In this task it holds only `p[aria-live=polite]`, the status line. Task 6 adds the filter, `Clear`, `Metadata` and the facets in front of it.
  - `icon('chev')`: `chev:['M6 4l4 4-4 4']` in `P` of `dom.ts`.
  - CSS inside `.ak-browser`: `[data-fold][aria-expanded=true] > svg:first-child { transform: rotate(90deg); }` with no transition, and `.ak-btn[data-variant=outline][aria-pressed=true]` with the accent-soft fill, accent text and accent border, placed after `style.css:158`.

DOM, from spec lines 190-215: a folder row is `li[data-folder=<key>] > div > button.ak-item[data-fold][aria-expanded][aria-label="<key> folder"][aria-describedby=<id>]` holding `icon('chev')`, `span <name>` and `span#<id> "<n> tracks"`, then `button.ak-btn[data-size=sm][data-variant=outline][aria-label="Show all in <key>"] "Show all"`. An open folder holds `ul.gb:pl-3` with its own track rows, then its subfolders. Track rows are today's rows (`selector.ts:57-62`). Ids come from a module counter (`toolbar.ts:103`).

Rules: folders start open when the list holds 50 tracks or fewer, closed above 50, decided at the first render that holds a folder and kept in `SelView`. Every list (the root and the own rows of each open folder) shows at most 200 track rows, loose tracks first at the root. Folder rows do not count toward the cap and render after the track rows and the list's `Show more` button (R16). `Show more` (text `Show 200 more`) adds 200 track rows or the rest (R11) and focuses the checkbox of the first row it added. `Show all` passes the first 24 hidden IDs of `under(rows,path)` to `hk.showAll` and writes the R12 notice when more than 24 were hidden. `refresh` rebuilds the list only when the ordered ID list, the local row count or `hk.gen()` changed; otherwise it patches each rendered row in place: `aria-checked`, `data-off`, the `data-format` text, and the header count. Focus returns by `aria-label` after a rebuild (`selector.ts:69`, `:75`).

- [ ] **Step 1: Write the failing tests**

Module-scope helpers in `tests/browser-folders.test.ts` (Task 6 uses them):

```ts
type Hk=Parameters<typeof selector>[0];
/** A selector over plain hooks: toggle and showAll set `shown` and refresh; `ids` records each showAll call; `bump` raises the metadata generation. */
const mkSel=(rows:SelRow[],o:Partial<Hk>={})=>{
  const view:SelView={},ids:string[][]=[];let g=0;
  const hk:Hk={rows:()=>rows,locals:()=>[],toggle:(id,on)=>{rows.find(r=>r.id===id)!.shown=on;s.refresh();},menu:()=>{},addUrl:()=>{},addFiles:()=>{},reopen:()=>{},close:()=>{},
    view,gen:()=>g,warn:()=>undefined,showAll:l=>{ids.push(l);for(const id of l)rows.find(r=>r.id===id)!.shown=true;s.refresh();},...o};
  const s=selector(hk);document.body.append(s.el);return {...s,hk,view,ids,bump:()=>{g++;}};
};
const cb=(el:HTMLElement)=>[...el.querySelectorAll('li')].filter(l=>l.querySelector(':scope > [role=checkbox]'));
const folds=(el:HTMLElement)=>[...el.querySelectorAll<HTMLElement>('[data-fold][aria-label$=" folder"]')];
const q=(el:HTMLElement,label:string)=>el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
const status=(el:HTMLElement)=>el.querySelector('[data-find] p[aria-live]')!.textContent;
```

`describe('selector tree')`; `afterEach` empties `document.body`.

```ts
it('keeps the 0.8.0 DOM below 10 tracks with no path or metadata',...);
//  9 rows R('a'..) with meta {}: no [data-find], no [data-fold], 9 checkbox rows
it('makes the find block at 10 tracks and keeps it below 10',...);
//  10 rows R('a'..) with meta {}: [data-find] exists; the same element stays after rows() drops to 9 and refresh(); 9 rows with one path: [data-find] exists too
it('opens every folder at 50 tracks',...);
//  gen(50): 50 checkbox rows, 8 folder buttons, all aria-expanded="true"
it('closes the folders at 500 tracks',...);
//  gen(500): 25 checkbox rows, folds ['Reads folder','Variants folder','Signal folder'], all aria-expanded="false"; the Reads button's description reads '225 tracks'
it('at 5,000 tracks the root shows 200 loose rows, Show more, then the 3 folders',...);   // R16
//  gen(5000): 200 checkbox rows, button [aria-label="Show more tracks"] reads 'Show 200 more', then 3 folder buttons after it in document order
//  press it: 250 checkbox rows, 3 folder buttons, no Show more tracks button, focus on [aria-label="Show Track 4000"]
it('an open folder of 1,250 rows renders 200 rows and Show more',...);
//  gen(5000), open 'Reads folder', open 'Reads/Normal folder': its ul has 200 checkbox rows and [aria-label="Show more in Reads/Normal"] reading 'Show 200 more'
it('a toggle keeps the same li element',...);
//  gen(500) with Reads/Normal open: click a checkbox; the same li, aria-checked "true", the name span has no data-off; the header reads '1 of 500 shown'
it('Show all opens at most 24 tracks under a folder and writes the notice',...);
//  gen(500): Show all in Reads passes under(rows,['Reads']) hidden IDs 0..23; status 'Opened 24 of 225 hidden tracks in Reads. Press Show all again for the next 24.'
//  second press: the next 24 IDs, status 'Opened 24 of 201 hidden tracks in Reads. Press Show all again for the next 24.'
it('Show all with 24 or fewer hidden opens them all and writes no notice',...);
//  gen(50): Show all in Variants passes 12 IDs; the status line is empty
it('a folder button keeps focus when it opens its folder',...);
//  gen(500): focus 'Reads folder', click it: aria-expanded "true", document.activeElement is the same button
it('a new metadata generation rebuilds the list',...);
//  gen hook returns 1 after the first render: refresh() replaces the li elements; with the same generation and ids refresh() keeps them
it('the open or closed choice of the folders is made once',...);
//  gen(50) (all open), push 500 more rows into the same array, bump(), refresh(): every folder button still aria-expanded "true" and view.closed is not true
it('every aria-label is unique, and description ids stay unique across 2 selectors',...);
//  gen(50) twice in one document: labels unique within each panel (new Set(labels).size equals labels.length), every aria-describedby id unique across both panels
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts`
Expected: FAIL; no folder rows, no `[data-find]`.

- [ ] **Step 3: Implement** `listView`, the find block skeleton, the rebuild check and the patch in `selector.ts`, the `chev` icon and the 2 CSS rules. New utility classes: at most 2 (spec line 266).

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-ui.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run sync:tokens -- --check`
Expected: PASS; `tests/browser-ui.test.ts` unedited.

Then the size one-liner of Task 1 Step 4 (after `npm run build`). Expected: every entry at or under 95,232; `style.css` at or under 14,336. A `style.css` over 14,336 stops the task like an entry over 95,232: revert the last CSS change and report the size. Record `element.js` and `style.css`.

- [ ] **Step 5: Commit**

```bash
git add src/browser/folders.ts src/browser/selector.ts src/browser/dom.ts src/browser/style.css tests/browser-folders.test.ts
git commit -m "Show tracks in folders with Show all and Show more, and patch rows in place on refresh"
```

### Task 6: Filter, facets, result mode and focus rules

**Files:**
- Modify: `src/browser/folders.ts` (find block DOM, facets, result mode of `listView`), `src/browser/selector.ts`
- Test: `tests/browser-folders.test.ts`, `tests/browser-session.test.ts`

**Interfaces:**
- Consumes: `keys`, `match`, `under`, `Facet`, `FACETS`, `VALUES`, `ALL`, `gen`, `R` (Task 3); `listView`, the find block and its status line, and the test helpers `mkSel`, `cb`, `folds`, `q`, `status` (Task 5); `GenomeBrowser` with `trackMeta` (Task 4).
- Produces: the find block of spec lines 192-200, in page order before the status line:
  - `label.ak-field[data-size=sm]` holding `icon('search')` and `input[aria-label="Filter tracks"]`.
  - `button.ak-btn[data-size=sm][aria-label="Clear filter and facets"] "Clear"`, hidden while the text is empty and nothing is picked.
  - With metadata only: `button.ak-item[data-fold][aria-expanded][aria-label="Metadata"]` with `span` `N picked` as its description (R13), then `div[data-facets]`, empty while closed. Each facet is `div[role=group][aria-label=<key>] > span <key>` and one chip per value: `button.ak-btn[data-size=sm][data-variant=outline][aria-pressed][aria-label="<key>: <value>"][aria-describedby=<count id>]` holding `span <value>` and `span#<count id> <n>`.
  - Result mode, when the text has a word or a pick exists: `li > button[aria-label="Show all results"] "Show all <n>"` (R10), then track rows each with a muted `span` of its path joined by `/` (`gb:max-w-[40%]` allowed), 200 rows, then `Show more results`.

Rules, spec lines 240-279: the `Metadata` disclosure starts closed (line 247). The text, picks, open folders and row counts live in `hk.view`, so a panel closed and opened again shows them as they were (line 313). The filter redraws on each `input` event with no delay; a filter or pick change resets every row count to 200 and clears a notice. Facet keys and values come from `keys(rows)` over all tracks, so chips stay in place while picks change. Esc in the filter with text clears the text, keeps the picks, stops propagation and keeps focus; Esc with no text propagates, so the root closes the panel (`browser.ts:186`); a `keydown` with `isComposing` belongs to the input method: no clear, and `stopPropagation()` so the root does not close the panel. `Clear` empties text and picks and focuses the field. The input and the status line are made once; a redraw replaces the facets and the list only. Counts use `num()` from `dom.ts`.

- [ ] **Step 1: Write the failing tests**

`describe('selector filter and facets')`, with the helpers of Tasks 3 and 5 and one more:

```ts
const type=(el:HTMLElement,t:string)=>{const f=q(el,'Filter tracks') as HTMLInputElement;f.value=t;f.dispatchEvent(new Event('input',{bubbles:true}));return f;};
```

```ts
it('filters by every word and says how many match',...);
//  gen(500), type 'tissue4 tumor': 34 checkbox rows, each with a path span 'Reads/Tumor'; status '34 of 500 tracks match'
it('result rows stop at 200 with Show more results',...);
//  gen(5000), type 'donor1': 200 checkbox rows and [aria-label="Show more results"]; status '1,375 of 5,000 tracks match'
it('Show all results opens at most 24 and writes the notice',...);
//  gen(500), type 'tissue4 tumor': button text 'Show all 34'; press: 24 IDs; status 'Opened 24 of 34 hidden results. Press Show all again for the next 24.'
it('chips: OR within a key, AND across keys, counts ignore their own key',...);
//  gen(500), open Metadata: 4 groups, 45 chips; press 'tissue: tissue4' and 'tissue: tissue5': status '84 of 500 tracks match', the tissue4 count still '42'
//  press 'assay: assay4': status '42 of 500 tracks match', 'assay: assay5' count '42'; Metadata keeps aria-label 'Metadata' and its description reads '3 picked'
it('Esc in the filter with text clears it and keeps the picks and focus; Esc with no text reaches the root',...);
//  gen(50), press 'tissue: tissue4', type 'liv', dispatch Escape on the field (bubbles, cancelable): value '', the pick still aria-pressed "true", activeElement is the field, defaultPrevented or propagation stopped (a document keydown listener saw nothing); a second Escape with value '' reaches the document listener once
it('Clear empties the text and picks and focuses the field; it is hidden while nothing is active',...);
//  gen(50): the Clear button has the hidden attribute; type 'a', press a chip: not hidden; click Clear: value '', no chip pressed, activeElement is the field, hidden again
it('the filter input and the status line are the same elements after 3 redraws',...);
//  gen(500): keep f=q(el,'Filter tracks') and p=status element; type 'a', type 'ab', press 'tissue: tissue4': q(el,'Filter tracks') is f and the live-region p is p
it('Metadata and the facet block exist only when a track holds metadata',...);
//  rows R('a',{},['A']) x 12 (paths, no metadata): [data-find] exists, no button labelled Metadata, no [data-facets]
it('a second selector over the same view keeps the text, the picks and the open folders',...);
//  gen(500), one view object: open 'Reads folder', open Metadata, press 'tissue: tissue4', type 'donor1'; remove the panel, call selector() again with the same hooks
//  input value 'donor1', 'Metadata' aria-expanded "true", the chip aria-pressed "true"; press Clear: 'Reads folder' aria-expanded "true"; a fresh view starts with Metadata closed
```

Review Focus 1, 3 and 4, in full:

```ts
it('metadata markup reaches the page as text',()=>{                 // Review Focus 1
  const x='<img src=x onerror=alert(1)>',k='<b>k</b>',{el}=mkSel([R('x',{[k]:x},['<i>F</i>']),...gen(10)]);
  q(el,'Metadata').click();expect(el.querySelector('img,b,i')).toBeNull();expect(q(el,`${k}: ${x}`).textContent).toContain(x);
  type(el,'img');expect(el.querySelector('img,b,i')).toBeNull();expect(el.textContent).toContain('<i>F</i>');expect(status(el)).toBe('1 of 11 tracks match');
});
it('a new table while the user types keeps the input, its caret and the picks',()=>{   // Review Focus 3
  const m=mkSel(gen(500)),{el}=m;q(el,'Metadata').click();q(el,'tissue: tissue4').click();
  const f=type(el,'trac');f.focus();f.setSelectionRange(2,2);m.bump();m.refresh();
  expect(q(el,'Filter tracks')).toBe(f);expect(f.value).toBe('trac');expect(f.selectionStart).toBe(2);expect(document.activeElement).toBe(f);
  expect(q(el,'tissue: tissue4').getAttribute('aria-pressed')).toBe('true');
});
it('Esc while an input method composes leaves the text and the panel',()=>{   // Review Focus 4
  const {el}=mkSel(gen(50)),seen:string[]=[],on=(e:KeyboardEvent)=>seen.push(e.key);document.addEventListener('keydown',on);
  const f=type(el,'liv');f.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',isComposing:true,bubbles:true}));document.removeEventListener('keydown',on);
  expect(f.value).toBe('liv');expect(seen).toEqual([]);
});
```

In `tests/browser-session.test.ts`:

```ts
it('selector state stays out of getState and the hash',...);
//  2 hidden tracks with category ['Reads','Tumor'] and metadata {tissue:'liver'}; open Tracks, type 'liver', open Metadata, press 'tissue: liver', open 'Reads folder'
//  JSON.stringify(getState()) and JSON.stringify(readHash(writeHash(getState(),''))) hold none of 'liver', 'Reads', 'Tumor', 'tissue'
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-session.test.ts`
Expected: FAIL; no `Filter tracks` input.

- [ ] **Step 3: Implement** the find block, the facets, result mode in `listView`, the Esc and `Clear` rules, and the focus rules (R12, R13). Two redraws move focus on purpose: `Show more` (Task 5) and `Clear`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-folders.test.ts tests/browser-session.test.ts tests/browser-ui.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check:quality`
Expected: PASS.

Then the size one-liner of Task 1 Step 4 (after `npm run build`). Expected: every entry at or under 95,232; `element.js` near 81,961 at `9f33f33` (spec line 406), or near 80,750 if the base already holds prep's `minifySyntax` (prep took 77,996 to 76,790). Record `element.js`, `index.js`, `style.css` and `genome-browser.global.js`.

- [ ] **Step 5: Commit**

```bash
git add src/browser/folders.ts src/browser/selector.ts tests/browser-folders.test.ts tests/browser-session.test.ts
git commit -m "Add the track filter, metadata facets with counts and the result list to the selector"
```

### Task 7: JBrowse import and `check`

**Files:**
- Modify: `src/browser/jbrowse.ts` (`SKIP.category` `:25`, new `SKIP.metadata`, the track loop `:152`, `ORD.trk` `:174`), `src/browser-cli/check.ts:164`
- Create: `tests/fixtures/browser/jbrowse/folders.json`
- Modify: `tests/browser-fixtures.test.ts:39`. Its exact list of the files in `tests/fixtures/browser/jbrowse` gains `'folders.json'` between `'baseuri.json'` and `'full.json'`; without it the `regenerates the r2a inputs` test fails. 3c adds `'multi.json'` to the same line and merges it after the rebase.
- Modify docs: `docs/reference/genome-browser-guide.md` (`:541-547`, `:574`, `:578`), `docs/reference/genome-browser-cli.md` (`:128`, `:173-186`, `:190`), then `demo/public/guide/` through `node scripts/build-guide.mjs` (`.gitignore:10` ignores that folder, so no commit adds it; `git add` of it exits 1)
- Test: `tests/jbrowse-import.test.ts`, `tests/cli-check.test.ts`, `tests/messages.test.ts` (runs unchanged), `tests/docs-genome-browser-guide.test.ts` (runs unchanged)

**Interfaces:**
- Consumes: `okPath`, `okMeta` from `src/browser/trackmeta.ts` (Task 1). `jbrowse.ts` imports nothing else new, so `jbrowse.js` grows by about 464 bytes.
- Produces:
  - `SKIP.category`: `'the category is not a list of 1 to 8 names of 1 to 64 characters without a slash; set category on the track in browser.json, for example ["Reads", "Tumor"]'`.
  - `SKIP.metadata`: `'null, lists, objects, keys over 64 characters, values over 200 characters and keys past the 32nd do not map; set them as text in metadata of the track in browser.json'`.
  - Both pass the `ACT` rule (`tests/messages.test.ts:31`) and the reason rules at `tests/jbrowse-import.test.ts:162-169`; the builder may reword within them.
  - `ORD.trk` becomes `['id','name','type','format','url','index','category','metadata']`.

Loop rule (spec lines 317-325): `category` is copied when `okPath` passes, else `many('category',id)`. `metadata`: a finite number or a boolean becomes its text, then `okMeta`; kept entries are copied; any dropped entry adds the track to kind `metadata`. `displays`, `displayDefaults`, `textSearching` stay as today. The import never writes `trackMeta`. In `check.ts:164`, append `add(typeof c.trackMeta==='string'?c.trackMeta:undefined,{kind:'plain'})` after the cytobands probe on the same line.

- [ ] **Step 1: Write the fixture and the failing tests**

`tests/fixtures/browser/jbrowse/folders.json`:

```json
{"tracks":[
  {"trackId":"f1","uri":"https://example.org/data/f1.bw","category":["A","B"],"metadata":{"s":"text","n":5,"b":true,"z":null,"l":[1],"o":{"k":1}}},
  {"trackId":"f2","uri":"https://example.org/data/f2.bw","category":["A",1]},
  {"trackId":"f3","uri":"https://example.org/data/f3.bw","category":["A/B"]},
  {"trackId":"f4","uri":"https://example.org/data/f4.bw","metadata":{"k0":"v","k1":"v", "...":"through k32, 33 keys"}}
]}
```

Write `f4.metadata` out in full as `k0` to `k32`, each `"v"` (the `"..."` entry above is a placeholder, not data).

In `tests/jbrowse-import.test.ts`:
- `:143` expects `category:['Annotations','Blocks']` on track `cat`; `:156` drops the `has('category of track cat',...)` call.
- `:159-160`: the 3 tracks carry `category:['a/b']`, and the skip stays `{what:'category of 3 tracks',reason:SKIP.category}`.
- New `describe('folders')`:

```ts
it('keeps category and text metadata, and turns numbers and booleans into text',()=>{
  const r=imp('folders'),t=(id:string)=>trk(r,id)!;
  expect(t('f1')).toEqual({id:'f1',type:'signal',format:'bigwig',url:D+'f1.bw',category:['A','B'],metadata:{s:'text',n:'5',b:'true'}});
  expect(t('f2').category).toBeUndefined();expect(t('f3').category).toBeUndefined();expect(Object.keys(t('f4').metadata!)).toHaveLength(32);
  expect(r.skipped).toEqual([{what:'metadata of 2 tracks',reason:SKIP.metadata},{what:'category of 2 tracks',reason:SKIP.category}]);
});
it('orders category and metadata after index',()=>{expect(Object.keys((orderConfig(imp('folders').config).tracks as TrackConfig[])[0])).toEqual(['id','type','format','url','category','metadata']);});
```

In `tests/cli-check.test.ts`: in `beforeAll`, `add('/h/tracks.tsv',TXT)` and `R.set('/h/meta.json',file(new TextEncoder().encode(JSON.stringify({trackMeta:'tracks.tsv',tracks:['t.bed.gz']})),{}))`; then

```ts
it('--config probes a trackMeta URL as plain text',async()=>{
  const t=io();expect(await check(['--config',U('/h/meta.json'),'--base',`${base}/h/`,'--json'],t.io)).toBe(0);
  const r=JSON.parse(t.o.join('')) as CheckResult[];expect(r.map(x=>x.url)).toEqual(['tracks.tsv','t.bed.gz'].map(x=>`${base}/h/${x}`));
  for(const x of r)expect(x.checks.every(c=>c.status!=='fail'),x.url).toBe(true);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/jbrowse-import.test.ts tests/cli-check.test.ts tests/messages.test.ts`
Expected: FAIL; `category` is skipped, `SKIP.metadata` is undefined, `tracks.tsv` is not probed.

- [ ] **Step 3: Implement** the loop, the 2 reasons, `ORD.trk` and the `check.ts` probe. Then the docs:
  - Guide: delete line `:574` (`skipped category of track cat: ...`); `:578` reads `wrote skipped.json (2 tracks, 21 skipped parts)`; the "What maps" list gains `- A track's \`category\` becomes its folder path and \`metadata\` its facet values; numbers and booleans become text.`
  - CLI page: `:128` adds `trackMeta` after `cytobands` in the `--config` list; the import table gains a row `| Track \`category\` and \`metadata\` | \`category\` and \`metadata\` on the track; numbers and booleans become text |`; `:190` drops `category` from the skipped list and names the 2 new cases (a category that breaks the folder rules, metadata entries that do not map).
  - Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/build-guide.mjs`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/jbrowse-import.test.ts tests/cli-check.test.ts tests/messages.test.ts tests/docs-genome-browser-guide.test.ts tests/docs-genome-browser.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run check`
Expected: PASS; the guide test runs `genome-browser import skips.json` and its output matches the 21-line block.

Then the size one-liner of Task 1 Step 4 (after `npm run build`). Expected: `jbrowse.js` at or under its row of 6,144 (about 5,718); `cli.js` at or under 27,648. Record both.

- [ ] **Step 5: Commit**

```bash
git add src/browser/jbrowse.ts src/browser-cli/check.ts tests/fixtures/browser/jbrowse/folders.json tests/browser-fixtures.test.ts tests/jbrowse-import.test.ts tests/cli-check.test.ts docs/reference/genome-browser-guide.md docs/reference/genome-browser-cli.md
git commit -m "Keep JBrowse category and metadata in genome-browser import, and probe trackMeta in check"
```

### Task 8: Reference and UI spec docs

**Files:**
- Modify: `docs/reference/genome-browser.md` (`:33-47`, `:75`, `:131-148`, a new section, `:315-341`, `:355-362`), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (`:566`, the Esc row `:745`, `:772`), `CLAUDE.md` (the genome browser paragraph, R24), `tests/docs-genome-browser.test.ts` (the UI spec list `:213`, the module list `:306`), `demo/public/guide/` (rebuilt)

**Interfaces:**
- Consumes: the behavior of Tasks 1 to 7 as committed; the limits of spec lines 291-307. No byte figure goes into these files (Task 10 writes those).

- [ ] **Step 1: Write the failing test**

In `tests/docs-genome-browser.test.ts`, the list of the test `keeps the UI spec current with the toolbar, tokens, rows and keys` (`:211-214`) gains `'Filter tracks'`, `'Clear filter and facets'`, `'Show 200 more'` and `'Esc in the filter field'`. The list `['pane.ts','cytobands.ts','locus.ts']` of the test `names the new browser modules in CLAUDE.md` (`:305-307`) gains `'trackmeta.ts'`, `'folders.ts'` and `'drop.ts'`. Add to the `describe` that holds the test at `:282`:

```ts
it('documents track folders, metadata and trackMeta',()=>{
  const ref=read('docs/reference/genome-browser.md');
  for(const t of ['## Track folders and metadata','| `trackMeta` |','`category`','`metadata`','`trackId` `trackMeta`','at most 1,000 tracks','10,000 rows','give explicit IDs'])expect(ref,t).toContain(t);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts`
Expected: FAIL on the missing strings.

- [ ] **Step 3: Write the docs** (spec lines 330-339):
  - Reference: a line that `getState`, `setState` and share links cover at most 1,000 tracks; a `trackMeta` row in the `BrowserConfig` table; `category` and `metadata` in the Tracks list and as rows of the option table; a section `## Track folders and metadata` with the rules (8 names, 64 characters, no `/`; 32 keys, 200-character values, `''` is no value), the TSV grammar and its 7 warning kinds, the merge rule (inline wins per key), the selector caps (50, 200, 8 keys, 24 values, 24 per `Show all`, filter at 10 tracks) and the advice, in the exact words `give explicit IDs` (lower case, mid-sentence), for tracks that a TSV names, and the exact strings of the new test (`## Track folders and metadata`, `| `trackMeta` |`, `at most 1,000 tracks`, `10,000 rows`); `trackId` `trackMeta` in Errors, worded as the cytoband lines `:67-68`; Session and sharing says folder state, the filter, picks and TSV rows are never saved.
  - UI spec: the Track selector row (`:566`) gains the find block (the labels `Filter tracks` and `Clear filter and facets`), folders, facets, `Show all` and `Show 200 more`; the Esc row of section 7 gains `Esc in the filter field with text clears it and keeps the picks`; the roles line (`:772`) gains `group` per facet and `aria-pressed` chips.
  - CLAUDE.md: the genome browser paragraph names `trackmeta.ts` (trackMeta table, category and metadata rules, merge), `folders.ts` (folder tree, facets and the find block of the selector) and `drop.ts` (file drop helpers), in the style of its `cytobands.ts` line. The sentence `11 files in src/formats/ and src/browser/ import ...` stays as it is.
  - Run `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/build-guide.mjs`.

- [ ] **Step 4: Verify**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts && PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm test`
Expected: PASS; the writing-rules test (`follows the writing rules in the 2a docs`) passes on the reference and the UI spec.

- [ ] **Step 5: Commit**

```bash
git add docs/reference/genome-browser.md docs/superpowers/specs/2026-12-06-genome-browser-ui.md CLAUDE.md tests/docs-genome-browser.test.ts
git commit -m "Document track folders, metadata facets and trackMeta in the reference and the UI spec"
```

### Task 9: Axe spec and the 5 benchmark gates

**Files:**
- Modify: `tests/genome-browser.spec.ts` (a new `describe` after the axe block `:298-307`), `scripts/genome-browser-benchmark.mjs` (`:11` port, `:14` `GATES`, the server `:92-105`, `lib()` `:109-158`, `scenarios()` `:162-229`, the gate lines `:291-317`)
- Test: the 2 files above run themselves

**Interfaces:**
- Consumes: the selector DOM of Tasks 5 and 6 (labels `Tracks`, `Filter tracks`, `Metadata`, `Show more tracks`, `<key> folder`, `Show <name>`).
- Produces: 5 `GATES` keys `manyMs:3000, selMs:100, filterMs:50, toggleMs:16, hiddenReq:0` and 5 gate lines, for 27 gates in all. `report.headed.many` holds `{bootMs, selMs, filterMs, toggleMs, sameLi, hiddenReq}`.

- [ ] **Step 1: Write the axe spec**

```ts
for(const scheme of ['light','dark'] as const)for(const w of [1280,400])test.describe(`axe with folders in ${scheme} at ${w} px`,()=>{
  test.use({colorScheme:scheme});
  test('a second browser with folders and the facet block open reports no violations',async({page})=>{ ... });
});
```

The body (R22): `open(page,{win:w,h:800})`; `page.addScriptTag({type:'module',content:"import {createBrowser} from '/src/genome-browser.ts';window.folderDemo=createBrowser;"})`; wait for `window.folderDemo`; append `div#folders` (height 480 px) to `main`; mount `{worker:false,assembly:{sequence:'/browser/ref.2bit'},locus:'chr1:1-6,000',tracks}` where `tracks` holds 30 entries `{url:'/browser/signal.bw',id:'f'+i,name:'Folder track '+i,visible:false,metadata:{assay:'assay'+i%6,tissue:'tissue'+i%12}}`, plus `category:P[i%4]` when `i%20` is not 0, with `P` written out in the spec file as `[['Reads','Tumor'],['Reads','Normal'],['Variants','Somatic'],['Signal','ChIP','H3K27ac']]`. Click `page.locator('#folders').getByRole('button',{name:'Tracks',exact:true})`, then `getByRole('button',{name:'Metadata'})` of the panel. Declare `folderDemo` on `Window` beside the existing `browserDemo` declaration. Audit with `new AxeBuilder({page}).include('#folders').withTags(TAGS).setLegacyMode(true)` and expect 0 violations. With 30 tracks the folders start open. No timing gate.

- [ ] **Step 2: Run it**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build && AK_PORT=4192 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx playwright test tests/genome-browser.spec.ts -g "axe"`
Expected: Chromium and WebKit pass the 4 new tests and the 4 existing axe tests.

- [ ] **Step 3: Add the benchmark scenario and gates**

- Port (R20): `port = +(process.env.AK_PORT || 4191)`.
- Server: a path under `/hidden/` answers with `data/signal.bw` (Range support as for `/data/`) and adds 1 to a `hiddenHits` counter.
- Page: 5,000 tracks `{url:'/hidden/t'+pad4(i)+'.bw',id:'t'+pad4(i),name:'Track '+i,visible:false,metadata:{assay,tissue,donor,status}}` with the values and paths of the Task 3 generator, and `{assembly:asm}` (the bench `chromSizes`).
- Steps and values, each timed per R19:
  1. `bootMs`: `createBrowser` to its resolve.
  2. `selMs`: click `Tracks`, then force layout on the dialog.
  3. `filterMs`: type `donor1` one key at a time into `Filter tracks`; the largest of the 6 times. Then click `Clear`.
  4. `hiddenReq`: read `hiddenHits` now.
  5. `toggleMs`: open `Reads folder` and `Reads/Normal folder`, then time a click on the first checkbox of that folder; `sameLi` is true when the same `li` holds the checkbox afterwards.
- Gate lines: `'5,000 hidden tracks: createBrowser ms'` (`manyMs`), `'5,000 hidden tracks: selector open ms'` (`selMs`), `'5,000 hidden tracks: filter keystroke ms'` (`filterMs`), `'5,000 hidden tracks: toggle in a folder of 200 rows ms'` (`toggleMs`, pass only with `sameLi`), `'5,000 hidden tracks: requests to hidden track URLs'` (`hiddenReq`).
- If `bootMs` passes 3,000, set `GATES.manyMs` to `Math.ceil(bootMs*1.5)` and say so in the task report (spec line 408). If `toggleMs` fails, first cache the merged path and metadata per track for the current `mgen` in `browser.ts`, then measure again. If `filterMs` fails, add a 150 ms wait to the filter redraw, the delay of the locus field (spec line 238), and report it.

- [ ] **Step 4: Run the benchmark**

Run: `AK_PORT=4192 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`
Expected: `PASS` on 27 gates and exit 0. Record the 5 values and the load averages in the task report. Then `git checkout -- docs/genome-browser-benchmark-results.json` (R21: Task 10 commits the run at the rebased head).

- [ ] **Step 5: Commit**

```bash
git add tests/genome-browser.spec.ts scripts/genome-browser-benchmark.mjs
git commit -m "Add the axe run with folders open and 5 benchmark gates for 5,000 hidden tracks"
```

### Task 10: Size rows, results, changelog and all gates

Runs after the controller rebased `feat/genome-browser-r3a` onto master. Do not rebase or merge here.

**Files:**
- Modify: `packages/genome-browser/size-budget.json`, `docs/performance.md` (the size table in `### Release 2c gates` and the sentence under it; a new `### Release 3a gates`; the 2c sentence that names the results file), `CHANGELOG.md`, `tests/docs-genome-browser.test.ts`
- Create: `docs/genome-browser-benchmark-results-0.8.0.json`, `docs/genome-browser-benchmark-results-3a.json`
- Modify: `docs/genome-browser-benchmark-results.json` (the new run)

**Interfaces:**
- Consumes: the merged state, with prep's `minifySyntax` (`scripts/build-packages.mjs`) and its `## Unreleased` section in `CHANGELOG.md`.

- [ ] **Step 1: Check the base**

Run: `git merge-base --is-ancestor master HEAD && grep -c minifySyntax scripts/build-packages.mjs; grep -n '^## Unreleased' CHANGELOG.md`
Expected: exit 0 and a count of 1 or more from the first part. If that fails, stop and report to the controller. The `## Unreleased` line may be absent: Step 5 then adds it above the first version heading, which the prep test change allows.

- [ ] **Step 2: Measure and set the size rows**

Run: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run build`, then the size one-liner: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node --input-type=module -e "import {sizeRows} from './scripts/package-tools.mjs';import {readFileSync as r} from 'node:fs';for(const x of sizeRows(JSON.parse(r('packages/genome-browser/size-budget.json','utf8')),p=>r('packages/genome-browser/dist/'+p)))console.log(x.entry,x.gzip)"`.
An entry over 95,232 stops the task with a report. Otherwise each row that its size passes rises to the next multiple of 1,024 above the size (R23); no row goes down and no row passes its cap. Then `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH node scripts/check-size.mjs` prints `All N entries are within their gzip budgets.`

- [ ] **Step 3: Size table of `docs/performance.md`**

Update the Size and Row cells of each entry in the table under `### Release 2c gates` in place, and the `formats.js`, `jbrowse.js` and `cli.js` figures in the sentence under it. Add 1 sentence: `Release 3a raised` and each raised row with its old and new value, and `element.js` before and after 3a.

- [ ] **Step 4: Benchmark results (R21)**

1. `git show HEAD:docs/genome-browser-benchmark-results.json > docs/genome-browser-benchmark-results-0.8.0.json` (the 2c run, before the new run overwrites the file).
2. In `tests/docs-genome-browser.test.ts`, the test `records the 3 release 2c gates of the benchmark file in the table of performance.md, with exact values` reads `docs/genome-browser-benchmark-results-0.8.0.json`; the 2c paragraph of `docs/performance.md` names that file.
3. Run `AK_PORT=4192 PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npm run benchmark:genome-browser`. Expected: 27 of 27 gates pass, exit 0.
4. `cp docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-3a.json`.
5. Add `### Release 3a gates` after the size table that ends the 2c section and before `## Synteny atlas`, so the 2c tests, which read up to the next `## `, still find their rows: the machine line in the form of the 2c section, the load averages, `27 of 27 gates passed`, and a table of the 5 gates `| Gate (headed Chromium) | Limit | Measured | Result |` with the values of the `-3a.json` file, each cell rounded to the decimals it shows. If `manyMs` was raised in Task 9, say so and give the measured `createBrowser` time; lazy track views stay parked.
6. Add to `tests/docs-genome-browser.test.ts`:

```ts
it('records the 5 release 3a gates of the frozen results file in performance.md',()=>{
  const perf=read('docs/performance.md'),res=JSON.parse(read('docs/genome-browser-benchmark-results-3a.json')),i=perf.indexOf('### Release 3a gates'),sec=perf.slice(i,perf.indexOf('\n## ',i));
  expect(i).toBeGreaterThan(0);expect((res.gates as {pass:boolean}[]).filter(g=>g.pass)).toHaveLength(27);expect(sec).toContain('27 of 27');
  // each of the 5 gate rows: limit equals g.limit, the measured cell equals g.value at its own decimals, result 'met', as the 2c test does
});
```

- [ ] **Step 5: CHANGELOG**

Under `## Unreleased` (add the heading above the first version heading when it is absent), use the 0.8.0 heading form of `CHANGELOG.md:57` and `:70`: ``### Added: `@nuin/genome-browser` `` and ``### Changed: `@nuin/genome-browser` ``. When prep already wrote a Changed heading for the package, append to it; never add a second heading of one name, since 3b and 3c append under these 2 headings. Add `### Added` lines for `@nuin/genome-browser`: `category` and `metadata` on a track, the `trackMeta` TSV (URL or `File`, plain or gzip), the selector folders, filter, facets with counts, `Show all` (24 per press) and `Show 200 more`; `genome-browser import` keeps `category` and `metadata`; `genome-browser check` probes `trackMeta`. Under `### Changed`: the too-large text for tables read whole, and 1 line with `element.js` before and after 3a in gzip bytes.

- [ ] **Step 6: Gates at the branch head**

Each with the Node 22 PATH and `AK_PORT=4192` where a server runs: `npm test`; `npm run check`; `npm run check:quality`; `npm run test:coverage` (at or above 90 / 85 / 90 / 95); `npm run test:browser` (Chromium all pass; WebKit all pass or only the RR-8 load timeout); `node scripts/check-size.mjs`; `npm run check:package`; `npm run check:datasets`; `npm run sync:tokens -- --check`; `npm run build:demo`. Then `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts src/formats/source.ts src/browser/painter.ts src/browser/draw src/browser/colors.ts src/browser/browser-worker.js src/browser-worker.js src/browser/worker-client.ts src/tokens.json` prints nothing, and `git diff master -- tests/browser-ui.test.ts` prints nothing.

- [ ] **Step 7: Commit**

```bash
git add packages/genome-browser/size-budget.json docs/performance.md CHANGELOG.md tests/docs-genome-browser.test.ts docs/genome-browser-benchmark-results.json docs/genome-browser-benchmark-results-0.8.0.json docs/genome-browser-benchmark-results-3a.json
git commit -m "Record the release 3a size rows, the 27 benchmark gates and the changelog lines"
```

The PR body lists each raised size row with its old and new value, the 5 gate values, `element.js` before and after, and spec gap 1 (the root cap at 5,000 tracks) for the maintainer.

## Spec coverage

| Spec item | Task |
|---|---|
| Config and API shapes, `checkConfig` rules (lines 103-122) | 1 |
| `trackmeta.ts`, validators, no table at module level (line 126) | 1, 2 |
| Merge of inline values and the table (lines 170-178) | 1 (`mergeMeta`), 4 |
| Messages `metaRead`, `metaLine`, `msgs.ts:2` comment (lines 281-289) | 1 |
| The trackMeta table grammar and kinds (lines 142-168) | 2 |
| `loadTable` rename and too-large text (lines 134-136) | 2 |
| `folders.ts` pure functions (line 127), filter and facet rules (lines 240-247) | 3 |
| `drop.ts` (line 128), data flow (lines 132-140), `taken`, warning line (line 222) | 4 |
| `exportSession` and session rules (lines 309-313) | 4, 6 |
| Selector DOM, folders, caps, row patch, `Show all`, `chev`, styles (lines 186-267) | 5 |
| Filter, facets, result mode, keyboard and screen reader (lines 240-279) | 6 |
| JBrowse import and `check` (lines 315-326), guide and CLI docs (lines 337-338) | 7 |
| Reference and UI spec docs (lines 330-339, 342) | 8, 7 |
| Axe with folders, 5 benchmark gates (lines 387-388, 407-414) | 9 |
| Size rows, `performance.md`, CHANGELOG (lines 340-341, 406) | 10 |
| Acceptance gates (lines 391-416) | 10 Step 6 |
| Non-goals: lazy views, state above 1,000 tracks, `role=tree`, fetch limit | not built; 8 documents the 1,000-track line |
