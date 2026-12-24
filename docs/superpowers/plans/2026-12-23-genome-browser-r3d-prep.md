# Genome browser prep for 3d: panels on first use and the name-index move, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** free about 12,000 gzip bytes of every `@nuin/genome-browser` entry before 3d by loading four panels on first open and by moving the host-only name-index code out of the main closure.

**Architecture:** the selector (with `folders.ts`), the track menu, the dialogs and the detail panel each load behind one `import()` through a per-browser table of `once()` loaders in the new `src/browser/lazy.ts`. Two private helpers in `browser.ts`, `loadMod` and `openPanel`, apply one rule to every open: one promise per module, kept when it rejects, so a failed load emits one `panelLoad` error per click until the page reloads, a late load does nothing when it is stale, and Esc cancels a load that is still waiting. `NameIndex` and its helpers move to `names-index.ts`. `sizeRows` learns glob keys, and 5 chunk rows join `size-budget.json`.

**Tech Stack:** TypeScript, esbuild (`splitting: true`), Vitest (jsdom and node), Playwright (Chromium, WebKit). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-23-genome-browser-r3d-prep-design.md` (approved 2026-12-23, amended 2026-12-24 with "Reload to retry"; binding). The 3d spec `docs/superpowers/specs/2026-12-23-genome-browser-r3d-sv-arcs-design.md` (Maintainer answers, item 1) holds the measured figures. Prototype: branch `scratch/r3d-click` (1fe36e2 plus 5 commits, worktree `/Users/nuin/Projects/alignment-kit-r3d-lazy`, read only), whose diff is the starting patch for Tasks 1, 3 and 4. The prototype has no `once`, no `panelLoad`, no stale guards and no tests.

## Global Constraints

- Branch `feat/genome-browser-r3d-prep` in its own worktree, cut from `origin/master` (design, Constraints: "from master"; the local `master` is stale at `a3891d4`, `origin/master` is `b1363d3`). The PR carries no docs commit: implementers read the design and this plan by absolute path in the worktree `/Users/nuin/Projects/alignment-kit-r3d` and never copy them into the branch. Implementers never rebase. `b1363d3` adds only docs to `1fe36e2`, so every byte figure counts from `1fe36e2` and every line number below is at `1fe36e2`. After a task edits a file, later tasks find code by name.
- Every `node`, `npm` or `npx` command runs as `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH <cmd>`. The default `node` is Node 26 and prints other gzip sizes.
- `AK_PORT=4193` for Playwright, the dev server and the benchmark. A benchmark run never overlaps another lane's benchmark: the 16, 50 and 100 ms gates measure the whole machine.
- Caps: `index.js`, `react.js`, `svelte.js`, `vue.js`, `element.js` at most 95,232 gzip bytes; `browser-worker.js` at most 41,984; `style.css` at most 14,336; `genome-browser.global.js` at most 204,800. Only the maintainer edits `packages/genome-browser/size-caps.json` and the caps in `scripts/check-size.mjs`. An entry above its cap stops the task: report the rows.
- `packages/genome-browser/size-budget.json` is edited only in Task 5. Before Task 5, `npm run check:size` may fail for rows the branch moves; that is expected.
- `src/genome/` is not edited, and the gzip of `packages/genome-canvas/dist/genome-worker.js` stays 11,565 (checked in Task 5 Step 7). Zero runtime dependencies. No new fetch target: a chunk loads from the folder that holds the entry file, as `host-*.js` does (`worker-client.ts:42`). No public method, option or event signature changes.
- Glob size rows: a `size-budget.json` key with one `*` matches exactly one file in `dist/`, else the check fails naming the key and the match count. A glob row counts the matched file plus each file of its static closure that no non-glob row's closure holds. The `seg.ts` chunk (518 gzip) therefore counts in the menu and dialogs rows, and the 16,078-byte chunk that `formats.js` holds does not count in the host row. This refines the user decision "glob rows that count the chunk file alone" (R14).
- Load rule (design, "Load rule", with the user decision of 2026-12-24): `once(f)` keeps one promise per module, a rejected one included, and never calls `f` again; a reload of the page is the retry, and each later click on the control emits the same error again, so a click always fires an event and writes the live region. Chromium 145 and WebKit 26 keep a failed `import()` of a URL in the module map: a second `import()` of it sends no request and rejects (probe of 2026-12-24). A rejection emits one `error` event `err('http', panelLoad(name, cause))` and shows `` `${what}. Reload the page to try again.` `` through `refuse` (`browser.ts:303`), which writes the live region and the toolbar status line that a sighted user sees for 6 s (`toolbar.ts:195`), unless the locus field shows its own error (R15); a late load does nothing when the browser is dead, when the panel is already open, or when `dseq` changed; `worker.detail` starts at the click, in parallel with the detail chunk; `select` fires once both arrive; `showDetail` returns a Promise; Enter moves focus to the detail panel once its chunk arrives, and Esc before that cancels the open (R7).
- Every error a user sees is a `Msg` in `src/browser/msg.ts` (the status line of R15 adds the bare suffix `Reload the page to try again.` to a `Msg`'s `what`, as `refuse` lines are bare today), listed in `MSG` (`msgs.ts:3`) with a sample in `BRO` (`tests/messages.test.ts:15`). Messages and docs pass `BAD` (`tests/messages.test.ts:16`) and hold no em or en dash. Commit messages name no AI tool or model.
- Source style of `src/`: dense, short names, few comments, DOM classes as whole string literals. Knip (`npm run check:quality`) flags an export that no module and no test imports: a task exports a name only when a test or a later task imports it.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Every task ends with `npm test` green (the tests the task breaks are fixed in that task) and `npm run check` clean.

## Review Focus

Likely failures that the spec's own cases (double click, rejection, stale detail, destroy, Esc) do not cover. Each line has its test in the owning task.

1. The target is gone while the chunk loads (track removed, region closed, highlight removed): the late load opens nothing and leaves no `dctx`, `hp` or span. Tests: Task 3 (menu), Task 4 (detail, highlight popover).
2. The menu clicked on track A, then on track B before the chunk arrives: the menu of B opens, the menu of A never does. Test: Task 3.
3. Esc while a chunk is loading: with the Export dialog open and a detail load pending, the first Esc cancels the detail open and keeps the dialog, the second closes the dialog; Esc during a menu load cancels the menu and is consumed. Tests: Task 3 (menu), Task 4 (detail).
4. A failed or stale detail load leaves `dwait` unset, so one Esc closes the Export dialog. Test: Task 4.
5. The view moves between the Export click and the arrival of the dialogs chunk: the dialog, its default file name and its SVG describe the view at arrival. Test: Task 4.
6. A page with no `error` listener and a failed chunk: the user still sees `<Panel> could not load. Reload the page to try again.` under the locus field, and `select` still fires when only the detail chunk failed. Tests: Task 3 (status line), Task 4 (R16).
7. A built chunk blocked or aborted in a real engine: under `script-src 'self'` every panel opens from `dist/`; an aborted chunk gives one `panelLoad` error and the status line, and the next click, with the network back, shows the same error again. Test: Task 4 (Playwright).

## Plan rulings (2026-12-23, R15 and R16 2026-12-24)

- R1: `once` lives in new `src/browser/lazy.ts` as `export function once<T>(f:()=>Promise<T>):()=>Promise<T>`. The same file holds `panelMods()` (the table of 4 loaders), `type PanelMods` and `type Loaded<K extends keyof PanelMods>`. `GenomeBrowser` holds `private mods:PanelMods=panelMods()` per instance, so a test replaces one loader on one browser through a cast, and the module cache keeps a second browser's `import()` free. Cost: 2 browsers on a page each call `import()` once.
- R2: `GenomeBrowser` gets two private helpers, named `loadMod` and `openPanel` because `load` (pane data, `browser.ts:474`) and `open` (a track, `:515`) exist. `loadMod(k,label,current)` resolves the module, or `undefined` after reporting a failure. It reports only when `current()` is true, so a double click with a rejected chunk emits one error, not two. `openPanel(key,label,k,show)` takes a ticket per panel key (`private opens=new Map<string,number>()`, latest click wins) and adds the key to `private pend=new Set<string>()` (the keys still waiting; every exit of a current ticket, failure included, removes it). It calls `loadMod`, then `show(module)` unless the browser is dead, the ticket is stale, or `panels.has(key)`. A second click while a panel loads therefore opens it once; it does not toggle it closed. The detail panel does not use `openPanel`: it uses `dseq` and `dwait`, as the design says. The field `mods` does not clash with `d.mods` of the alignment data.
- R3: toolbar.ts reports a keys-sheet failure through the existing `panel` hook. `ToolbarHooks.panel` (`toolbar.ts:88`) gains `'keys'` in its union, `showKeys` becomes `()=>hk.panel('keys',keys)`, and `toolbar.ts` no longer imports `dialogs.ts`. `browser.ts` gets a private `keysPanel(opener)` that goes through `openPanel`, so toolbar needs no `emit`. `api.keys` and the `?` key (`browser.ts:216`) stay. Cost: one union member. Tests that pass `panel:()=>{}` (`tests/browser-typeahead.test.ts:24`) need no change.
- R4: the test helper is `tests/lazy-helpers.ts`, with `panelLoaded()` and `mods(b)`. `panelLoaded` awaits `vi.dynamicImportSettled()`, then 10 `await Promise.resolve()`; it uses no timer, so it works under `vi.useFakeTimers`. The settle for the detail panel's `worker.detail` is the `until(...)` that each test file already holds; there is no second helper. Tests that open a lazy panel call `await panelLoaded()` after the click and keep their assertions.
- R5: `panelLoad(panel:string,cause:string):Msg` has `what` `` `${panel} could not load` ``, `cause` as given, and `fix` `"Check the connection to the server that serves the package files, then reload the page and open it again:\ncurl -s -I --max-time 20 https://cdn.example.org/genome-browser/element.js"`. The call site passes `(e as Error)?.message||String(e)` as the cause. Only a reload retries: the engines keep a failed `import()` (Load rule), and a hashed chunk renamed by a new deploy answers 404 for the life of an open tab. Its line reads `Track selector could not load: Failed to fetch dynamically imported module`. Panel names: `Track selector`, `Track menu`, `Export dialog`, `Share panel`, `Highlights panel`, `Highlight popover`, `Shortcuts sheet`, `Detail panel`.
- R6: `folders.ts` stays in the selector chunk. Only `selector.ts` imports it at runtime (`browser.ts:30` imports types), so a split would add a third file to the first open of the selector for no byte the entries hold. The measured selector row of 5,303 includes it. Task 3 pins this with a closure test.
- R7: Esc cancels every open that still waits for its chunk and does nothing else: the detail open (`dwait`, `dseq`) and each key in `pend` (its ticket is bumped, so the late load is stale). With none waiting, Esc acts as today. A panel that arrives late takes focus as `Panels.show` does, because the click asked for it; Esc is the way out. Cost: 4 lines (`cancelLoads`) in the Esc branch; the design names only the detail open, and this extends the same rule to the other panels.
- R8: a late detail open also does nothing when the track left `this.tracks` or the pane left `this.panes`. `dctx` is set on arrival, not at the click, so a cancelled open leaves the previous detail context intact. `dwait` is cleared on every exit of `showDetail` whose `n===dseq`, failure included. `showDetail` returns `Promise<[DetailPanel,number]|undefined>`.
- R9: `bandAt` keeps the `m` lookup and `panels.close('highlight')` at the click. Everything after `if(!m)return` (`this.hp`, the `at` span and its `ruler.append`, the `show`) moves into the arrival callback, which first returns when `!this.panes.includes(p)` or `!this.hls.includes(m)`. A failed load, a closed region or a removed highlight leaves no span and no `hp`.
- R10: the benchmark waits with a microtask loop bounded at 1,000 turns, then throws `selector did not open`. A frame wait would add up to 8.3 ms to a gate of 100 ms. The Playwright spec waits for the menu with `waitFor` and keeps its fallback click.
- R11: the 23 failures from the move are in 4 files, as the stage list gives them: `names.test.ts` 14, `browser-names.test.ts` 7, `cli-help.test.ts` 1, `formats-fuzz.test.ts` 1. The by-cause summary of the inputs counts `browser-final-fixes` among them, but that test first fails at the detail step (Task 4). The per-step lists in Tasks 3 and 4 are the first break per step; a test that opens two lazy panels shows under the first step that breaks it. Each task runs the whole `npm test` and fixes every failure its change causes.
- R12: only the 5 entry rows move in `size-budget.json` (to the next KiB above measured, at most the cap). `formats.js` (22,103 against 22,528), `jbrowse.js`, `cli.js`, `browser-worker.js`, `style.css` and `genome-browser.global.js` keep their rows; the existing tests pin `style.css` at 14,336 and the global row at 204,800.
- R13: `docs/genome-browser-benchmark-results.json` is not committed. Task 5 runs the benchmark, records 29 of 29 in the PR body and restores the file with `git checkout`.
- R15: a failed panel load is shown through `refuse`, the path that already reports a refused highlight or a too-narrow region: the live region `.ak-sr` (visually hidden, `style.css:223`) and the toolbar status line, visible for 6 s. While the locus field shows its own error (`bad`, `toolbar.ts:195`), `status` keeps that error and only the live region gets the text, as for every `refuse` today. Without it a page with no `error` listener would give a sighted user a button that does nothing. Two failures with the same text in a row follow `refuse` as it is today: the status line shows again and its 6 s timer restarts. Cost: about 40 bytes.
- R16: `select` depends on the selection, not on the detail chunk. One rule: `openDetail` reads `const n=this.dseq` right after it calls `showDetail` (whose `++dseq` runs before its first `await`). When `worker.detail` resolves it fires `select` if `!this.dead&&n===this.dseq&&this.tracks.includes(tv)`, whatever `showDetail` returned; it calls `d.loading`, `fill` and `message` only when `showDetail` returned a panel. So a failed chunk still gives one `select`, the panel stays closed, and a removed track gives none. Esc before arrival bumps `dseq`, so a cancelled open fires no `select`. The design's "`select` fires once both arrive" holds whenever the chunk loads. Cost: none in bytes; without it a failed chunk would stop every `select` until a reload.
- R14: glob rows count the matched file plus the closure files no plain row holds. This refines the user decision "glob rows that count the chunk file alone" (design, Decisions; the design marks the refinement "my call, after measurement"). Rows differ: menu 5,150 against 4,632 alone, dialogs 3,960 against 3,442. The maintainer has not confirmed it. Task 5 keeps the file-alone figures in a sixth column of the performance table, and the PR body carries the line "Glob rows count the seg chunk (518 gzip) that the menu and dialogs rows share; the approved rule counted the chunk file alone. Confirm or say to revert".

## Order

| Order | Task | Implementer and reviewer |
|---|---|---|
| 1 | Name-index move | Sonnet |
| 2 | `once`, `panelLoad` and glob size rows | Sonnet |
| 3 | Selector and menu behind `import()`, `seg.ts`, Playwright and benchmark waits | Sonnet |
| 4 | Dialogs and detail behind `import()`, the race cases, the tests on the built `dist` | Sonnet |
| 5 | Size rows, docs, row tests, package check, all gates | Sonnet |
| final | Whole-branch review | Opus |

---

### Task 1: The name-index move

**Files:**
- Create: `src/browser/names-index.ts`
- Modify: `src/browser/names.ts` (110 lines to about 7: keep `NamesConfig`, `NAMES`, `NameLine`, `fold`, `idxUrl`, no imports), `src/browser/host.ts:28`, `src/browser-cli/names-write.ts:1`, `CLAUDE.md:48`, `scripts/genome-browser-benchmark.mjs:268` (comment), `docs/performance.md:93` (the phrase "the rule in `names.ts`")
- Test: `tests/names.test.ts:6`, `tests/browser-names.test.ts:9`, `tests/cli-help.test.ts:7`, `tests/formats-fuzz.test.ts:8`, `tests/split-packages.test.ts` (a new `describe` after `:79`, the end of the file), `tests/docs-genome-browser.test.ts:340`

**Interfaces:**
- Produces, `names-index.ts`: `IdxBlock` (keep its `/** @public */`), `NameIdx`, `cmpKey(a:string,b:string):number`, `parseLine(l:string):NameLine|undefined`, `formatLine(n:Omit<NameLine,'key'>):string`, `parseIdx(text:string,file?:string):NameIdx`, `startBlock(idx:NameIdx,k:string):number`, `class NameIndex`. It imports `fold`, `NAMES`, `NameLine` from `./names` and `inflate`, `isGzip` from `../genome/bgzf`.
- `names.ts` keeps its 5 exports unchanged, so `check.ts` (`idxUrl`), `browser.ts` (`fold`, `NAMES`) and `src/genome-browser.ts:7` (`NamesConfig`) need no edit.

- [ ] **Step 1: Write the failing closure test.** Append to `tests/split-packages.test.ts` a `describe('genome-browser lazy panels')` that Tasks 3 and 4 extend. It holds the build-if-stale line of the test at `:73` as a function, and the first test:

```ts
describe('genome-browser lazy panels',()=>{
  const d='packages/genome-browser/dist',ENTRIES5=['index.js','react.js','svelte.js','vue.js','element.js'],rd=(f:string)=>readFileSync(join(d,f));
  const built=()=>{if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});};
  it('keeps the name index reader out of the static closure of the 5 entries and in the host chunk and the worker',()=>{
    built();
    for(const e of ENTRIES5)for(const f of staticClosure(e,rd))expect(rd(f).toString(),f).not.toMatch(/\b(NameIndex|parseIdx|startBlock)\b/);
    const host=readdirSync(d).filter(f=>/^host-.*\.js$/.test(f));expect(host).toHaveLength(1);
    for(const f of [host[0],'browser-worker.js'])expect(rd(f).toString(),f).toContain('NameIndex');
  },180000);
});
```

- [ ] **Step 2: Run it and see it fail.** `npx vitest run tests/split-packages.test.ts -t "name index reader"`. Expected: FAIL, a closure file matches `NameIndex` (a shared chunk holds `names.ts`).
- [ ] **Step 3: Move the code.** Take `names-index.ts` from the prototype (`git show scratch/r3d-click:src/browser/names-index.ts`), with 1 fix: the prototype left the doc comment of `idxUrl` (`/** The index URL: ...*/`) above `const td=` in `names-index.ts` and dropped it from `names.ts`; keep it on `idxUrl` in `names.ts` and delete it from `names-index.ts`. `host.ts:28` imports `NameIndex` from `./names-index` and `type NameLine` from `./names`. `names-write.ts:1` imports `cmpKey`, `formatLine` from `../browser/names-index`.
- [ ] **Step 4: Fix the 23 failing tests by import path only.** `names.test.ts:6` takes `NAMES,fold,idxUrl` from `names` and `cmpKey,formatLine,parseIdx,parseLine,startBlock` from `names-index`. `browser-names.test.ts:9`: `NAMES` from `names`, `NameIndex,parseIdx` from `names-index`. `cli-help.test.ts:7`: `parseIdx` from `names-index`. `formats-fuzz.test.ts:8`: `NameIndex` from `names-index`. No assertion changes.
- [ ] **Step 5: Docs and comments.** `CLAUDE.md:48`: replace "The name index format is defined once in `src/browser/names.ts`, which the CLI writer and the worker reader share." with "The name index format is defined once in `names.ts` (the constants and `fold`) and `names-index.ts` (the reader and the line format) under `src/browser/`, which the CLI writer and the worker host share." The test at `:340` checks each module name in backticks without its folder, so the sentence names `names-index.ts` bare. Add `'names-index.ts'` to that list. The benchmark comment and `docs/performance.md:93` say `names-index.ts`. The count "11 files in `src/formats/` and `src/browser/` import `src/genome/...`" stays 11: `names-index.ts` takes the place of `names.ts`.
- [ ] **Step 6: Verify.** `npx vitest run tests/names.test.ts tests/browser-names.test.ts tests/cli-help.test.ts tests/formats-fuzz.test.ts tests/split-packages.test.ts tests/docs-genome-browser.test.ts` passes; then `npm test` and `npm run check` (the 15 type errors are gone).
- [ ] **Step 7: Commit.** `git add src tests scripts CLAUDE.md docs/performance.md && git commit -m "Move the name index reader out of the main closure of the genome browser"`.

### Task 2: `once`, `panelLoad` and glob size rows

**Files:**
- Create: `src/browser/lazy.ts`, `tests/browser-once.test.ts`
- Modify: `src/browser/msg.ts` (after `metaLine`, `:27`), `src/browser/msgs.ts:1,3`, `scripts/package-tools.mjs:31-36` (`sizeRows`), `scripts/check-size.mjs:10`, `scripts/build-packages.mjs:95`
- Test: `tests/messages.test.ts:15`, `tests/package-tools.test.ts`

**Interfaces:**
- Produces: `once<T>(f:()=>Promise<T>):()=>Promise<T>` in `lazy.ts`. `panelLoad(panel:string,cause:string):Msg` in `msg.ts` (wording in R5), listed in `MSG`. `sizeRows(budget:Record<string,number>,read:(path:string)=>Buffer,list?:()=>string[]):Row[]`, where `list` returns the file names of `dist/` (top level, default `()=>[]`). Rows keep the shape `{entry,files,raw,gzip,limit}`; for a glob row `entry` is the key and `files` counts the matched file plus the closure files it owns.
- `check-size.mjs` and `build-packages.mjs` pass `()=>readdirSync(dist)`. `build.mjs` (the msa-canvas budget has no glob) needs no change.

- [ ] **Step 1: Write the failing tests.** In `tests/browser-once.test.ts` (node environment):

```ts
it('once calls the loader once for calls made while it is pending and after it resolved',async()=>{
  const f=vi.fn(()=>Promise.resolve(7)),g=once(f);const a=g(),b=g();expect(b).toBe(a);expect(await a).toBe(7);expect(await g()).toBe(7);expect(f).toHaveBeenCalledOnce();
});
it('once keeps a rejection: later calls get the same rejected promise and the loader is not called again',async()=>{
  let n=0;const g=once(()=>(n++,Promise.reject(new Error('Failed to fetch'))));const a=g(),b=g();expect(b).toBe(a);
  await expect(a).rejects.toThrow('Failed to fetch');await expect(g()).rejects.toThrow('Failed to fetch');expect(g()).toBe(a);expect(n).toBe(1);
});
```

In `tests/messages.test.ts` add to `BRO`: `panelLoad:[['Track selector','Failed to fetch dynamically imported module'],'Track selector']`. In `tests/package-tools.test.ts` add (the `dist` map of the existing test is local to its `it`, so these tests carry their own):

```ts
const GLOB:Record<string,string>={
  'index.js':'import"./chunk-A.js";','chunk-A.js':'export const a=1;',
  'panel-X1.js':'import{a}from"./chunk-A.js";import"./chunk-S.js";','other-Y2.js':'import"./chunk-S.js";','chunk-S.js':'export const s=2;',
  'twin-1.js':'export const t=1;','twin-2.js':'export const t=2;'
},globRead=(p:string)=>Buffer.from(GLOB[p]),globList=()=>Object.keys(GLOB);
it('a glob row counts the matched file and the closure files no plain row holds',()=>{
  const rows=sizeRows({'index.js':10,'panel-*.js':10,'other-*.js':10},globRead,globList),g=(n:string)=>gzipSync(globRead(n),{level:9}).length;
  expect(rows[1]).toEqual({entry:'panel-*.js',files:2,raw:GLOB['panel-X1.js'].length+GLOB['chunk-S.js'].length,gzip:g('panel-X1.js')+g('chunk-S.js'),limit:10});
  expect(rows[2].files).toBe(2);   // chunk-S counts in both glob rows; chunk-A, held by index.js, in neither
});
it('a glob key that matches 0 or 2 files, or holds 2 stars, fails naming the key',()=>{
  expect(()=>sizeRows({'gone-*.js':1},globRead,globList)).toThrow('size-budget key "gone-*.js" matches 0 files, not 1');
  expect(()=>sizeRows({'twin-*.js':1},globRead,globList)).toThrow('size-budget key "twin-*.js" matches 2 files, not 1');
  expect(()=>sizeRows({'a-*-*.js':1},globRead,globList)).toThrow('size-budget key "a-*-*.js" has more than one *');
});
```

- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/browser-once.test.ts tests/messages.test.ts tests/package-tools.test.ts`. Expected: FAIL, `once` and `panelLoad` missing, the glob key matches no file.
- [ ] **Step 3: Implement `once` in `src/browser/lazy.ts`.** A closure holds the first promise `f()` returns, rejected or not, and returns it on every call.
- [ ] **Step 4: Implement `panelLoad` in `msg.ts`** (R5) and list it in `MSG` and its import line in `msgs.ts`.
- [ ] **Step 5: Implement the glob in `sizeRows`.** A key with a `*` becomes `^` + the parts split on `*`, regex-escaped and joined with `[^/]*` + `$`; `list()` is filtered by it; a count other than 1 throws `size-budget key "${key}" matches ${n} files, not 1`; a second `*` throws `size-budget key "${key}" has more than one *`, and the star count is checked before the match count. The closure rule is the one algorithm the tests do not fix:

```js
const held=new Set(Object.keys(budget).filter(k=>!k.includes('*')).flatMap(k=>staticClosure(k,read)));
// for a glob key with its one match `m`:
const files=staticClosure(m,read).filter(f=>f===m||!held.has(f));
```

- [ ] **Step 6: Wire the callers.** `check-size.mjs:10` and `build-packages.mjs:95` pass `()=>readdirSync(dist)` (`out` in the second) as the third argument; add `readdirSync` to the `node:fs` import of `build-packages.mjs:5` (`check-size.mjs:2` has it).
- [ ] **Step 7: Verify.** The 3 test files pass; `npm test`; `npm run check`; `node scripts/check-size.mjs` behaves as before (no glob key yet).
- [ ] **Step 8: Commit.** `git add src tests scripts && git commit -m "Add once, the panelLoad message and glob rows to the size check"`.

### Task 3: The selector and the menu behind `import()`

**Files:**
- Create: `src/browser/seg.ts`, `tests/lazy-helpers.ts`, `tests/browser-lazy.test.ts`
- Modify: `src/browser/lazy.ts` (add `panelMods`, `PanelMods`, `Loaded`; 2 entries: `selector`, `menu`), `src/browser/menu.ts:13-24` (move `seg` and its doc comment out; `import {seg} from './seg'`), `src/browser/dialogs.ts:3` (`import {seg} from './seg'`), `src/browser/browser.ts`: imports `:24` (drop `trackMenu`) and `:31` (`import type {LocalFile} from './selector'`); fields `:87` (add `mods`, `opens`, `pend`); new `loadMod`, `openPanel` and `cancelLoads`; the Esc branch `:199`; `menu` `:588-592`; `tracksPanel` `:601-610`; `tests/genome-browser.spec.ts:303-304,340-341`; `scripts/genome-browser-benchmark.mjs:154`
- Test: `tests/split-packages.test.ts`, plus the broken tests below

**Interfaces:**
- Consumes: `once`, `panelLoad` (Task 2).
- Produces, `lazy.ts`: `panelMods()` returns `{selector:()=>Promise<typeof import('./selector')>,menu:...}` built with `once`; `type PanelMods=ReturnType<typeof panelMods>`; `type Loaded<K extends keyof PanelMods>=Awaited<ReturnType<PanelMods[K]>>`. `seg.ts` exports `seg(label,opts,on,pick,off?,desc?)` unchanged.
- Produces, `browser.ts` (private): `mods:PanelMods`, `opens:Map<string,number>`, `pend:Set<string>`, `loadMod<K extends keyof PanelMods>(k:K,label:string,current:()=>boolean):Promise<Loaded<K>|undefined>`, `openPanel<K extends keyof PanelMods>(key:string,label:string,k:K,show:(m:Loaded<K>)=>void):void`, `cancelLoads():void` (rules in R2 and R7). Task 4 adds `dwait` to the Esc condition and to `cancelLoads`.
- Produces, `tests/lazy-helpers.ts`: `panelLoaded():Promise<void>`, `mods(b:unknown):PanelMods` (cast accessor).

- [ ] **Step 1: Write the helper and the failing tests.** `tests/browser-lazy.test.ts` (`// @vitest-environment jsdom`) copies `tests/browser-ui.test.ts:1-62` (imports, stubs, `beforeEach`, `afterEach`, `mk`, `frame`, `until`, `key`, the track consts `genes` and `bw`, `syn`, `ready`), adds the imports `{BrowserTrackError} from '../src/formats/errors'`, `{once} from '../src/browser/lazy'` and `{panelLoaded,mods} from './lazy-helpers'`, and adds:

```ts
it('opens the selector after its chunk loads, not in the click tick',async()=>{
  const {btn,$}=await mk({tracks:[genes]});btn('Tracks').click();expect($('[role=dialog][aria-label="Tracks"]')).toBeNull();await panelLoaded();expect($('[role=dialog][aria-label="Tracks"]')).not.toBeNull();
});
it('a double click loads the selector chunk once and opens one selector',async()=>{
  const {b,btn,$$}=await mk({tracks:[genes]}),f=vi.fn(()=>import('../src/browser/selector'));mods(b).selector=once(f);
  btn('Tracks').click();btn('Tracks').click();await panelLoaded();expect(f).toHaveBeenCalledOnce();expect($$('[role=dialog][aria-label="Tracks"]')).toHaveLength(1);
});
it('a rejected load emits one panelLoad error, writes its what to the live region, and each later click emits it again without a new load',async()=>{   // Review Focus 6
  const {b,btn,$,root}=await mk({tracks:[genes]}),errs:BrowserTrackError[]=[];await frame();b.on('error',e=>errs.push(e));
  let n=0;mods(b).selector=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  btn('Tracks').click();btn('Tracks').click();await panelLoaded();
  expect(errs).toHaveLength(1);expect(errs[0].code).toBe('http');expect(errs[0].message).toBe('Track selector could not load: Failed to fetch dynamically imported module');
  expect(errs[0].fix.split('\n')[0]).toBe('Check the connection to the server that serves the package files, then reload the page and open it again:');
  const say='Track selector could not load. Reload the page to try again.',line=()=>[...root.querySelectorAll<HTMLElement>('[aria-live=polite]')].find(x=>!x.classList.contains('ak-sr')&&x.id.startsWith('ak-locus-'))!;   // the toolbar status line, as browser-highlights.test.ts:216 reads it
  expect(root.querySelector('.ak-sr')!.textContent).toBe(say);expect(line().textContent).toBe(say);expect(line().hidden).toBe(false);expect($('[role=dialog]')).toBeNull();
  btn('Tracks').click();await panelLoaded();expect($('[role=dialog]')).toBeNull();expect(errs).toHaveLength(2);expect(errs[1].message).toBe(errs[0].message);expect(n).toBe(1);
});
it('with no error listener, a failed load still shows the status line and throws nothing',async()=>{   // Review Focus 6
  const {b,btn,root}=await mk({tracks:[genes]});await frame();mods(b).selector=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));
  btn('Tracks').click();await panelLoaded();expect([...root.querySelectorAll<HTMLElement>('[aria-live=polite]')].find(x=>x.id.startsWith('ak-locus-'))!.textContent).toBe('Track selector could not load. Reload the page to try again.');
});
it('destroy() during a load opens nothing and emits nothing',async()=>{
  const {b,btn,el}=await mk({tracks:[genes]}),errs:unknown[]=[];await frame();b.on('error',e=>errs.push(e));btn('Tracks').click();b.destroy();await panelLoaded();expect(el.querySelector('[role=dialog]')).toBeNull();expect(errs).toEqual([]);
});
it('the menu of a second track wins over a first menu that is still loading',async()=>{      // Review Focus 2
  const {track,$$}=await mk({tracks:[genes,bw]});track('Genes').querySelector<HTMLElement>('.ak-more')!.click();track('ATAC').querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();
  expect($$('[role=dialog]').map(x=>x.getAttribute('aria-label'))).toEqual(['ATAC track menu']);
});
it('a track removed while its menu loads opens no menu',async()=>{                           // Review Focus 1
  const {b,track,$$}=await mk({tracks:[genes]}),id=track('Genes').dataset.id!;track('Genes').querySelector<HTMLElement>('.ak-more')!.click();b.removeTrack(id);await panelLoaded();expect($$('[role=dialog]')).toHaveLength(0);
});
it('Esc during a menu load cancels it and is consumed, and the next click opens the menu',async()=>{   // Review Focus 3
  const {root,track,$$}=await mk({tracks:[genes]}),more=()=>track('Genes').querySelector<HTMLElement>('.ak-more')!;
  more().click();const e=key(root,'Escape');await panelLoaded();expect(e.defaultPrevented).toBe(true);expect($$('[role=dialog]')).toHaveLength(0);
  more().click();await panelLoaded();expect($$('[role=dialog]')).toHaveLength(1);
});
it('a menu that arrives after focus moved to the locus field still opens and takes focus',async()=>{
  const {root,track,$}=await mk({tracks:[genes]});track('Genes').querySelector<HTMLElement>('.ak-more')!.click();
  root.querySelector<HTMLInputElement>('input[aria-label="Locus or feature name"]')!.focus();await panelLoaded();expect($('[role=dialog]')!.contains(document.activeElement)).toBe(true);
});
```

and in `tests/split-packages.test.ts` (in the `describe('genome-browser lazy panels')` of Task 1, which holds `d`, `rd`, `built()` and `ENTRIES5`):

```ts
it('keeps the selector with its folders and the track menu out of the 5 entries, each in one chunk of its own',()=>{
  built();
  for(const [pre,lit] of [['selector','Filter tracks'],['menu','Retry failed sources']]){
    const f=readdirSync(d).filter(x=>new RegExp(`^${pre}-.*\\.js$`).test(x));expect(f,pre).toHaveLength(1);expect(rd(f[0]).toString()).toContain(lit);
    for(const e of ENTRIES5)for(const g of staticClosure(e,rd))expect(rd(g).toString(),g).not.toContain(lit);
  }
  expect(rd(readdirSync(d).find(x=>/^selector-/.test(x))!).toString()).toContain('listView');   // folders.ts stays in the selector chunk (R6)
},180000);
```

- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/browser-lazy.test.ts tests/split-packages.test.ts -t "selector|menu"`. Expected: FAIL, the dialog exists in the click tick; the closure holds the literals.
- [ ] **Step 3: Move `seg`.** `seg.ts` is the prototype's file (`git show scratch/r3d-click:src/browser/seg.ts`); `menu.ts` and `dialogs.ts` import it from `./seg`.
- [ ] **Step 4: `panelMods` and the helpers.** `loadMod`: await `this.mods[k]()`; on rejection, when `current()` and not dead, `const m=panelLoad(label,(e as Error)?.message||String(e));this.emit('error',err('http',m));this.refuse(`${m.what}. Reload the page to try again.`);` resolve `undefined`. `openPanel` and `cancelLoads`: rules in R2 and R7. The Esc branch at `:199` starts with `if(this.pend.size){this.cancelLoads();e.preventDefault();}else if(this.panels.close())...` (Task 4 widens the condition).
- [ ] **Step 5: Wire the selector and the menu.** `tracksPanel`: keep the toggle close, then `openPanel('tracks','Track selector','selector',...)` around the existing `selector({...})` and `panels.show`. `menu`: keep `same` and `close('menu')` at the click; the rest goes into `openPanel('menu','Track menu','menu',...)`, whose callback first returns when `!this.tracks.includes(tv)`. Drop the prototype's `pending` flag.
- [ ] **Step 6: Fix the tests the change breaks.** First breaks (stage lists): selector 7, menu 3.
  - `browser-folders.test.ts`: `browser trackMeta a failed read keeps its code, emits one error and shows its line in the selector`.
  - `browser-names.test.ts` (3): `name search exportSession keeps the names URL and writes a local names file as { local }`; `a dropped names.tsv.bgz and its .idx become the name index`; `a local track with the ID names still reopens when the config has no name index`.
  - `browser-session.test.ts` (2): `session file createBrowser(el,exportSession()) restores locus and order and lists local files`; `selector state selector state stays out of getState and the hash`.
  - `browser-ui.test.ts` (2): `state getState lists every track in order with its options, hidden ones included, and no names or URLs`; `track menu opening focuses the first control, Tab stays in order, Esc closes and returns focus, Enter opens`.
  - `browser-frames.test.ts` (2): `frames: option, menu, state the sequence menu has a Translation radiogroup: Off, 3 frames, 6 frames`; `one Translation toggle emits one state event with the final height`.
  Insert `await panelLoaded()` after the click that opens the panel; keep every assertion. Run the whole `npm test` and fix any other test that opens a selector or a menu in the click tick.
- [ ] **Step 7: Playwright and benchmark waits (R10).** `tests/genome-browser.spec.ts:340-341`: before the `isVisible()` fallback add `await dialog(page,'Sample A track menu').waitFor({state:'visible',timeout:1000}).catch(()=>{})`. At `:303` and `:304` add `await expect(dialog(page,'Sample A track menu')).toBeVisible()` and `await expect(dialog(page,'Tracks')).toBeVisible()` before `audit`, so axe still audits the open panel. `scripts/genome-browser-benchmark.mjs:154` keeps `t0=performance.now(); q(el,'Tracks').click();`, then loops `await Promise.resolve()` until `el.querySelector('[role=dialog]')` exists (at most 1,000 turns, else `throw new Error('selector did not open')`), then `lay(dlg)`. The 100 ms gate stays.
- [ ] **Step 8: Verify.** `npm test`, `npm run check`, `npm run build`, then `AK_PORT=4193 npx playwright test tests/genome-browser.spec.ts --project=chromium --project=webkit -g "at 400 px|axe"` passes.
- [ ] **Step 9: Commit.** `git add src tests scripts && git commit -m "Load the track selector and the track menu on first open"`.

### Task 4: The dialogs and the detail panel behind `import()`

**Files:**
- Modify: `src/browser/lazy.ts` (add `dialogs`, `detail` to `panelMods`), `src/browser/toolbar.ts` (`:1` drop the import, `:88` union, `:210` `showKeys`), `src/browser/browser.ts`: imports `:12-13` (`import type {DetailPanel,DetailFor} from './detail'`; drop the dialogs import); field `dwait`; panel hook `:114` (`'keys'` case); Escape handler `:199` and `cancelLoads`; `bandAt` `:312-319`; `marksPanel` `:320-324`; `panel` `:724`; `showDetail` `:740-745`; `coverage` `:747`; `junction` `:752`; `openDetail` `:765-769`; `exportPanel` `:945-949`; `sharePanel` `:950-956`; new `keysPanel`
- Test: `tests/browser-lazy.test.ts`, `tests/split-packages.test.ts`, `tests/genome-browser.spec.ts` (the `content security policy` describe), `tests/browser-final-fixes.test.ts:38,93-100`, and the broken tests below

**Interfaces:**
- Consumes: `loadMod`, `openPanel`, `cancelLoads`, `mods`, `opens`, `pend` (Task 3), `panelLoaded`, `mods(b)` (Task 3 helper).
- Produces: `showDetail(tv:TrackView,f:DetailFor,focus:boolean,p:Pane):Promise<[DetailPanel,number]|undefined>`; `panel(DP:typeof import('./detail').DetailPanel):DetailPanel`; `keysPanel(opener:HTMLElement):void`; `ToolbarHooks.panel(name:'tracks'|'export'|'share'|'highlights'|'keys',opener)`.

Rules for the code step:

| Opener | Key, label, chunk | At the click | At arrival, beyond `openPanel` |
|---|---|---|---|
| `exportPanel` | `export`, `Export dialog`, `dialogs` | the toggle close | `f=this.figure()` and `l=toLocus(this.view)` are taken here, so the file name, the size, the locus line and the SVG describe one view |
| `sharePanel` | `share`, `Share panel`, `dialogs` | the toggle close | `getState()` here |
| `marksPanel` | `highlights`, `Highlights panel`, `dialogs` | the toggle close | none |
| `bandAt` | `highlight`, `Highlight popover`, `dialogs` | the `m` lookup, `panels.close('highlight')` | R9: returns when `!this.panes.includes(p)` or `!this.hls.includes(m)`; then `hp`, the span, the `show` |
| `keysPanel` | `keys`, `Shortcuts sheet`, `dialogs`; modal | none | none |

Detail: `showDetail` takes `n=++this.dseq` and sets `dwait=true` at the click, and calls `loadMod('detail','Detail panel',()=>n===this.dseq)`. When `loadMod` settles, success or failure, it clears `dwait` if `n===this.dseq` (R8). It then returns `undefined` when the module is missing, the browser is dead, `n!==dseq`, `!this.tracks.includes(tv)` or `!this.panes.includes(p)`; else it sets `dctx`, builds the panel with `panel(DP)`, shows or focuses it as today and returns `[d,n]`. `openDetail` calls `worker.detail(tv.id,it.di)` before `showDetail` (with a no-op `.catch` on the early promise), keeps the `dseq` value of its open, then on arrival `d.loading(f)` and the existing `fill`, `message` and `select` guards. `select` follows the one rule of R16, whatever `showDetail` returned. `coverage` and `junction` act only on a defined result. `cancelLoads` also sets `dwait=false` and bumps `dseq`; the Esc condition becomes `this.dwait||this.pend.size`.

- [ ] **Step 1: Write the failing tests** in `tests/browser-lazy.test.ts` (harness as in Task 3). Add the imports `import type {Pane} from '../src/browser/pane'` and `import type {DetailFor} from '../src/browser/detail'`. Declare `interface TV{id:string}`, `interface In{panes:Pane[];tracks:TV[];dseq:number;dwait:boolean;dctx?:{f:{name:string}};hp?:unknown;bandAt(x:number,p:Pane):void;showDetail(tv:TV,f:DetailFor,focus:boolean,p:Pane):Promise<[unknown,number]|undefined>}` (the private members the tests reach through a cast) and `const F:DetailFor={name:'SYN4-201',what:'feature',kind:'mRNA',contig:'synth1',file:'syn.gff3',start:1206500,end:1221000,canonical:n=>n}`:

```ts
it('the shortcuts sheet loads after ?, and a failed load emits one panelLoad error per ? without a new load',async()=>{
  const {b,root,$}=await mk(),errs:BrowserTrackError[]=[];await frame();b.on('error',e=>errs.push(e));let n=0;
  key(root,'?');await panelLoaded();expect($('[role=dialog][aria-label="Keyboard shortcuts"]')).not.toBeNull();key(root,'Escape');
  mods(b).dialogs=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  key(root,'?');await panelLoaded();expect(errs.map(e=>e.message)).toEqual(['Shortcuts sheet could not load: Failed to fetch dynamically imported module']);expect($('[role=dialog]')).toBeNull();
  key(root,'?');await panelLoaded();expect($('[role=dialog]')).toBeNull();expect(errs).toHaveLength(2);expect(n).toBe(1);
});
it('Tracks and Export clicked in one tick both open',async()=>{
  const {btn,$}=await mk({tracks:[genes]});btn('Tracks').click();btn('Export').click();await panelLoaded();
  expect($('[role=dialog][aria-label="Tracks"]')).not.toBeNull();expect($('[role=dialog][aria-label="Export figure"]')).not.toBeNull();
});
it('a failed highlight popover load leaves no span in the ruler and no hp',async()=>{          // Review Focus 1
  const {b,$$}=await mk({...syn,highlights:['synth1:1,204,001-1,228,000']}),x=b as unknown as In,r=$$('.ak-ruler')[1],n=r.children.length;   // the first .ak-ruler is the overview
  mods(b).dialogs=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));x.bandAt(50,x.panes[0]);await panelLoaded();
  expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
});
it('a region closed, or a highlight removed, while the popover chunk loads opens no popover and leaves no span',async()=>{   // Review Focus 1
  const {b,$$}=await mk({...syn,highlights:['synth1:1,204,001-1,228,000']}),x=b as unknown as In,r=$$('.ak-ruler')[1],n=r.children.length;
  b.setLoci(['synth1:1-9,000','synth1:1,204,001-1,228,000']);await frame();x.bandAt(50,x.panes[1]);b.setLoci(['synth1:1-9,000']);await panelLoaded();
  expect($$('[role=dialog]')).toHaveLength(0);expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
  b.setLoci(['synth1:1,204,001-1,228,000']);await frame();x.bandAt(50,x.panes[0]);b.setHighlights([]);await panelLoaded();
  expect($$('[role=dialog]')).toHaveLength(0);expect(r.children.length).toBe(n);expect(x.hp).toBeUndefined();
});
it('an Export dialog describes the view at arrival, not at the click',async()=>{                 // Review Focus 5
  const {b,btn,$}=await mk(syn);btn('Export').click();b.setLocus('synth1:1-9,000');await panelLoaded();
  const d=$('[role=dialog][aria-label="Export figure"]')!,l=b.getLoci()[0],nm=d.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;
  expect(nm.value).toBe(`${l.contig}_${l.start}-${l.end}`);expect(d.textContent).toContain(`${l.contig}:`);   // the size line: read it as `browser-session.test.ts` "the export dialog is modal" does, and compare it with figureSize of the new view
});
it('Enter starts worker.detail at once, opens the panel and fires select once both have arrived, and moves focus into the panel',async()=>{
  const detail=vi.spyOn(BrowserWorker.prototype,'detail'),{b,track,$,sub}=await mk(syn),sel:unknown[]=[];b.on('select',v=>sel.push(v));await ready(()=>sub('Genes'));
  const t=track('Genes');t.focus();key(t,'Enter');expect(detail).toHaveBeenCalledOnce();expect($('.ak-detail')).toBeNull();expect(sel).toHaveLength(0);expect(document.activeElement).toBe(t);
  await panelLoaded();await until(()=>sel.length===1);expect($('.ak-detail')!.contains(document.activeElement)).toBe(true);
});
it('Esc before the detail chunk arrives cancels the open',async()=>{
  const {b,root,track,$,sub}=await mk(syn),sel:unknown[]=[];b.on('select',v=>sel.push(v));await ready(()=>sub('Genes'));
  const t=track('Genes');t.focus();key(t,'Enter');key(root,'Escape');await panelLoaded();await frame();expect($('.ak-detail')).toBeNull();expect(sel).toHaveLength(0);
});
it('with the Export dialog open, the first Esc cancels a pending detail open and the second closes the dialog',async()=>{   // Review Focus 3
  const {b,btn,root,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));btn('Export').click();await panelLoaded();
  void x.showDetail(x.tracks[0],F,false,x.panes[0]);key(root,'Escape');await panelLoaded();expect($('.ak-detail')).toBeNull();expect($('[role=dialog][aria-label="Export figure"]')).not.toBeNull();
  key(root,'Escape');expect($('[role=dialog][aria-label="Export figure"]')).toBeNull();
});
it('a stale detail open resolves undefined and the newer one opens',async()=>{
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));const a=x.showDetail(x.tracks[0],{...F,name:'A'},false,x.panes[0]),c=x.showDetail(x.tracks[0],{...F,name:'B'},false,x.panes[0]);
  expect(await a).toBeUndefined();expect((await c)![1]).toBe(x.dseq);expect($('.ak-detail')).not.toBeNull();expect(x.dctx!.f.name).toBe('B');expect(x.dwait).toBe(false);
});
it('a region closed while the detail chunk loads opens no detail',async()=>{                  // Review Focus 1
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));b.setLoci(['synth1:1-9,000','synth1:20,001-29,000']);await frame();
  const r=x.showDetail(x.tracks[0],F,false,x.panes[1]);b.setLoci(['synth1:1-9,000']);expect(await r).toBeUndefined();expect($('.ak-detail')).toBeNull();expect(x.dctx).toBeUndefined();
});
it('a track removed while the detail chunk loads opens no detail',async()=>{                   // Review Focus 1
  const {b,$,sub}=await mk(syn),x=b as unknown as In;await ready(()=>sub('Genes'));
  const r=x.showDetail(x.tracks[0],F,false,x.panes[0]);b.removeTrack(x.tracks[0].id);expect(await r).toBeUndefined();expect($('.ak-detail')).toBeNull();
});
it('destroy() while the detail chunk loads opens nothing and emits nothing',async()=>{
  const {b,sub}=await mk(syn),x=b as unknown as In,errs:unknown[]=[];await ready(()=>sub('Genes'));b.on('error',e=>errs.push(e));
  const r=x.showDetail(x.tracks[0],F,false,x.panes[0]);b.destroy();expect(await r).toBeUndefined();expect(document.querySelector('.ak-detail')).toBeNull();expect(errs).toEqual([]);
});
it('a failed detail load emits one panelLoad error, leaves dwait unset so one Esc closes the Export dialog, and the next open fails the same way',async()=>{   // Review Focus 4
  const {b,btn,root,$,sub}=await mk(syn),x=b as unknown as In,errs:BrowserTrackError[]=[];await ready(()=>sub('Genes'));b.on('error',e=>errs.push(e));let n=0;
  mods(b).detail=once(()=>(n++,Promise.reject(new Error('Failed to fetch dynamically imported module'))));
  expect(await x.showDetail(x.tracks[0],F,false,x.panes[0])).toBeUndefined();expect(errs.map(e=>e.message)).toEqual(['Detail panel could not load: Failed to fetch dynamically imported module']);
  expect(x.dwait).toBe(false);btn('Export').click();await panelLoaded();key(root,'Escape');expect($('[role=dialog][aria-label="Export figure"]')).toBeNull();
  expect(await x.showDetail(x.tracks[0],F,false,x.panes[0])).toBeUndefined();expect(errs).toHaveLength(2);expect(n).toBe(1);expect($('.ak-detail')).toBeNull();
});
it('a failed detail chunk still fires select once when worker.detail resolves, and opens no panel',async()=>{   // Review Focus 6, R16
  const {b,track,$,sub}=await mk(syn),sel:unknown[]=[],errs:unknown[]=[];b.on('select',v=>sel.push(v));b.on('error',e=>errs.push(e));await ready(()=>sub('Genes'));
  mods(b).detail=once(()=>Promise.reject(new Error('Failed to fetch dynamically imported module')));
  const t=track('Genes');t.focus();key(t,'Enter');await panelLoaded();await until(()=>sel.length===1);await frame();expect(sel).toHaveLength(1);expect($('.ak-detail')).toBeNull();expect(errs).toHaveLength(1);
});
```

Extend the Task 3 closure test in `tests/split-packages.test.ts` with `['dialogs','Close shortcuts']` and `['detail','Copy location']`. A literal must be a string of code: comment text never reaches `dist` (`Zoom to the extent of the item` is a JSDoc line, so it is not a candidate). `grep -rl` the literal over `src/` first: exactly one file must hold it.

In `tests/genome-browser.spec.ts`, in the `content security policy` describe, add a helper, 2 tests and one extension of an existing test. The helper `distPage(page,csp)` routes `**/csp/dist/*` to the files of `packages/genome-browser/dist` (a name that does not match `/^[\w.-]+\.(js|css)$/` or does not exist is aborted), `**/csp/sizes` and `**/csp/genes.bed` to a 1-line chrom sizes file and a 1-feature BED (`chr1\t100\t900\tg1`), `**/csp/boot.js` to a module (`import {createBrowser} from './dist/index.js'`, mounts into `#b` with `worker:false`, `assembly:{chromSizes:'/csp/sizes'}`, `tracks:[{url:'/csp/genes.bed',name:'Genes'}]`, `locus:'chr1:1-1000'`, sets `window.gb`, collects `error` event messages in `window.errs`), and `**/csp/index.html` to a page with `<link rel=stylesheet href=/csp/dist/style.css>`, `<div id=b>` and `<script type=module src=/csp/boot.js>` under the header `content-security-policy: csp`. Each test skips when `packages/genome-browser/dist/index.js` is missing.

```ts
test("every lazy panel opens from dist under script-src 'self'",async({page})=>{       // Review Focus 7
  const msgs:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});
  await distPage(page,"script-src 'self'; worker-src 'self'");await page.goto('/csp/index.html');await page.waitForFunction(()=>(window as any).gb);
  for(const [name,label] of [['Tracks','Tracks'],['Export','Export figure'],['Genes track menu','Genes track menu']]){await page.getByRole('button',{name,exact:true}).click();await expect(dialog(page,label)).toBeVisible();await page.keyboard.press('Escape');}
  await track(page,'Genes').focus();await page.keyboard.press('Enter');await expect(page.getByRole('complementary',{name:'Detail'})).toBeVisible();expect(msgs).toEqual([]);
});
test('an aborted chunk gives one panelLoad error and the status line, and the next click shows the same error again',async({page})=>{   // Review Focus 7
  await distPage(page,"script-src 'self'; worker-src 'self'");await page.goto('/csp/index.html');await page.waitForFunction(()=>(window as any).gb);
  await page.route('**/csp/dist/selector-*.js',r=>r.abort());
  await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(page.locator('.ak-sr')).toHaveText('Track selector could not load. Reload the page to try again.');await expect(page.locator('[id^=ak-locus-][aria-live=polite]')).toHaveText('Track selector could not load. Reload the page to try again.');
  expect(await page.evaluate(()=>(window as any).errs)).toHaveLength(1);
  await page.unroute('**/csp/dist/selector-*.js');
  await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect.poll(()=>page.evaluate(()=>(window as any).errs.length)).toBe(2);
  await expect(dialog(page,'Tracks')).toHaveCount(0);
});
```

and, in the existing global-file CSP test after the `toContainText('GFF3')` line: `const js:string[]=[];page.on('request',r=>{if(/\.js(\?|$)/.test(r.url()))js.push(r.url());});await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(dialog(page,'Tracks')).toBeVisible();expect(js.filter(u=>!u.endsWith('/csp/global.js'))).toEqual([]);`. The second test shows what a user sees in a real engine after a failed chunk: the same error again, no dialog, the status line. The `once` rule itself is pinned by the `n` counts (`toBe(1)`) of the jsdom tests in Tasks 2, 3 and 4.

- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/browser-lazy.test.ts tests/split-packages.test.ts`. Expected: FAIL (panels open in the click tick, `showDetail` is not a Promise). The Playwright tests fail after Step 3 only if a panel does not load from `dist`; they need `npm run build` first.
- [ ] **Step 3: Implement the dialogs.** Per the table, through `openPanel`. In `toolbar.ts`, R3. In `browser.ts:114`, the dispatch gains `else if(n==='keys')this.keysPanel(o)`.
- [ ] **Step 4: Implement the detail rules** above, starting from the prototype's `showDetail`, `coverage`, `junction` and `openDetail`.
- [ ] **Step 5: Fix the tests the change breaks.** First breaks (stage lists): dialogs 29 listed (28 net), detail 11.
  - Dialogs: `browser-highlights.test.ts` 4, `browser-regions.test.ts` 4, `browser-session.test.ts` 16 (the export, share and shortcuts tests), `browser-view.test.ts` 5 (`chrome the toolbar holds 10 labelled controls`, `? opens the shortcuts sheet`, `Esc closes the top panel and returns focus to its opener`, `sheets follow the visible part of the root`, `destroy removes the root, the listeners and the worker`).
  - Detail: `browser-final-fixes.test.ts` 1, `browser-junctions.test.ts` 2, `browser-reads.test.ts` 1, `browser-regions.test.ts` 7 (the `selection column, Open beside and highlights per column` tests).
  Add `await panelLoaded()` after the opening click or key, and `until(...)` where the panel waits for `worker.detail`; keep the assertions. In `browser-final-fixes.test.ts`, the `In` interface at `:38` types `showDetail` as `Promise<[{hk:{zoom():void;jump(c:string,p:number):void;group(p:number):void}},number]|undefined>` and drops `panel()` (`hk` is a private member of `DetailPanel`, so the test types the tuple itself and never names `DetailPanel`); the test at `:93` becomes `const [d]=(await x.showDetail(tv,f,false,x.panes[0]))!;key(m.root,'.');...;const hk=d.hk`. In `browser-junctions.test.ts` the 2 junction tests call `await panelLoaded()` before reading `.ak-detail`.
- [ ] **Step 6: Verify.** `npm test`, `npm run check`, `npm run build`, then `AK_PORT=4193 npx playwright test tests/genome-browser.spec.ts tests/genome-browser-mods.spec.ts tests/package.spec.ts` (Chromium and WebKit) passes: 150 of 150 (the 146 of the prototype run plus the 2 new tests in 2 engines).
- [ ] **Step 7: Commit.** `git add src tests scripts && git commit -m "Load the dialogs and the detail panel on first open"`.

### Task 5: Size rows, docs, row tests and gates

**Files:**
- Modify: `scripts/check-packages.mjs` (the `genome-browser` spec and the global check), `packages/genome-browser/size-budget.json`, `docs/reference/genome-browser.md` (after `:9`, the CSP list at `:421-425`, Errors at `:387`), `docs/performance.md` (new `### Prep for 3d size rows` before `## Synteny atlas`, `:278`), `CHANGELOG.md` (`## Unreleased`, `### Changed`), `CLAUDE.md:48`
- Test: `tests/docs-genome-browser.test.ts:340` (module list), `:415-423` (3b), `:449-455` (3c), a new test after `:455`

**Interfaces:**
- Consumes: the built `dist` of Task 4 and `sizeRows` of Task 2.
- Produces: the 5 glob keys `selector-*.js`, `menu-*.js`, `dialogs-*.js`, `detail-*.js`, `host-*.js` in `size-budget.json`, none in `size-caps.json`.

- [ ] **Step 1: Measure.** `npm run build`, then print the exact gzip of the 5 entries, the 6 other rows and the 5 glob keys (16 rows, the list of the Step 4 test):
`node --input-type=module -e "import {readFileSync,readdirSync} from 'node:fs';import {sizeRows} from './scripts/package-tools.mjs';const d='packages/genome-browser/dist',k=['index.js','react.js','svelte.js','vue.js','element.js','formats.js','jbrowse.js','cli.js','browser-worker.js','genome-browser.global.js','style.css','selector-*.js','menu-*.js','dialogs-*.js','detail-*.js','host-*.js'];for(const r of sizeRows(Object.fromEntries(k.map(x=>[x,0])),p=>readFileSync(d+'/'+p),()=>readdirSync(d)))console.log(r.entry,r.files,r.gzip)"`.
Expected near the prototype (click only): `element.js` about 80,200 (prototype 79,926 plus about 240), `index.js` about 78,800, `formats.js` 22,103, `jbrowse.js` 6,694, `cli.js` about 28,860, `browser-worker.js` about 36,500, global about 148,800, selector 5,303, menu 4,632 plus 518, dialogs 3,442 plus 518, detail 3,548, host 14,683. `element.js` above 81,000 stops the task.
- [ ] **Step 2: Write the rows.** The 5 entry rows go to the next multiple of 1,024 above the measured size (at most the cap). The 5 glob rows go to the next KiB above the measured size: expected 6,144 (selector), 6,144 (menu), 4,096 (dialogs), 4,096 (detail), 15,360 (host). Other rows stay (R12). `node scripts/check-size.mjs` exits 0 and its table lists each glob key.
- [ ] **Step 3: Change the 3b and 3c row tests.** `:421` (3b) keeps `n(c[5])<=n(c[3])` and `n(c[2])<=n(c[3])`, drops both comparisons with `budget[e]` (and `budget` from the const list), and asserts `n(c[3])<=cap`. `:453` (3c) drops `n(c[4])===budget[e]` and `budget[e]<=caps[e]`, keeps `n(c[3])<=n(c[4])`, and when `caps[e]` exists asserts `n(c[2])===caps[e]` and `n(c[4])<=caps[e]`. Retitle both to say "recorded row <= cap".
- [ ] **Step 4: Write the new test, see it fail.** After `:455`:

```ts
it('records the prep for 3d size rows: each row equals size-budget.json and each entry row is at most its cap',()=>{
  const perf=read('docs/performance.md'),i=perf.indexOf('### Prep for 3d size rows');expect(i).toBeGreaterThan(perf.indexOf('### Release 3c gates'));
  const sec=perf.slice(i,perf.indexOf('\n## ',i)),caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json')),n=(x:string)=>+x.replace(/,/g,'');
  for(const e of ['index.js','react.js','svelte.js','vue.js','element.js','browser-worker.js','style.css','genome-browser.global.js','formats.js','jbrowse.js','cli.js','selector-*.js','menu-*.js','dialogs-*.js','detail-*.js','host-*.js']){
    const l=sec.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);
    const c=l.split('|').map(x=>x.trim());expect(n(c[2]),e).toBe(budget[e]);expect(n(c[3]),e).toBeLessThanOrEqual(n(c[2]));if(caps[e])expect(n(c[2]),e).toBeLessThanOrEqual(caps[e]);
  }
});
it('documents the first-open loading of the four panels, the panelLoad error, the asynchronous open and the CSP rule',()=>{
  const ref=read('docs/reference/genome-browser.md');
  for(const t of ['load on first open','could not load','Reload the page to try again','for the files of these panels','once its file arrives'])expect(ref,t).toContain(t);
  const log=read('CHANGELOG.md'),un=log.slice(log.indexOf('## Unreleased'));for(const t of ['load on first open','once its file arrives','reload'])expect(un,t).toContain(t);
});
```

Run `npx vitest run tests/docs-genome-browser.test.ts`: the new tests FAIL (no section), the edited 3b and 3c tests pass.
- [ ] **Step 5: Write `### Prep for 3d size rows`** in `docs/performance.md`. Columns `| Entry | Row | Size | Size at 1fe36e2 | Cap | File alone |`, one line per key of the Step 4 test list (16). `Size at 1fe36e2`: index.js 90,732; react.js 91,806; svelte.js 91,606; vue.js 91,945; element.js 92,117; formats.js 21,799; jbrowse.js 6,694; cli.js 28,850; browser-worker.js 36,517; genome-browser.global.js 147,076; style.css 6,498; `host-*.js` 12,754; `none` for the 4 other glob rows. For a glob row `Size` is the file plus the closure files it owns, `File alone` is the file only (R14: menu 4,632, dialogs 3,442, selector 5,303, detail 3,548, host 14,683, from the build), and `Cap` is `none`; for other rows `File alone` is `none`. Under the table: the saving against `1fe36e2` for `element.js` (92,117 to the measured size), `formats.js` (+304 from a moved chunk boundary, no source change), the worker, the global bundle; the first open of the menu or a dialog fetches 2 files, of the selector, the detail panel and the host 1; the glob rule in one sentence and the R14 difference from the approved rule.
- [ ] **Step 6: Write the reference and the changelog text.** In `docs/reference/genome-browser.md`: after `:9`, "The track selector, the track menu, the export, share, highlight and shortcut dialogs and the detail panel load on first open, one file from the folder of the entry file (the menu and the dialogs also load a second small file). A click opens the panel once its file arrives, so code that clicks a control and reads the panel in the same tick must wait. `genome-browser.global.js` holds them inline and fetches none."; in the CSP list, "With the ESM build these panels load by dynamic import, so `script-src` must allow the package's own origin for the files of these panels."; in Errors, "A panel file that fails to load fires one `error` event with code `http` and a message that reads `<Panel> could not load: <cause>`. The status line under the locus field reads `<Panel> could not load. Reload the page to try again.` The failure stays until the page reloads, and each later click on the control fires the same error again. A reload drops local files, and the view too when `hash` is `false`. After a new deploy of the package files, an open page needs a reload too: the old file names answer 404. Keep the previous version's files on the server for a while after a deploy, so pages already open still load their panels." In `CHANGELOG.md`, `### Changed`: one bullet that says the panels load on first open, a click opens a panel once its file arrives, a panel file that fails to load stays failed until a reload, `element.js` goes from 92,117 to the measured size, a failed load fires one `error` event with code `http`, and `script-src` must allow the package origin. In `CLAUDE.md:48`: "The track selector (with `folders.ts`), the track menu, the dialogs and the detail panel load by `import()` through `lazy.ts`; `seg.ts` holds the segmented control that the menu and the dialogs share." Add `'lazy.ts','seg.ts'` to the list at `tests/docs-genome-browser.test.ts:340`. Keep the measured byte figures in `docs/performance.md` only.
- [ ] **Step 7: Check the package build in `scripts/check-packages.mjs`.** Add `lazy:['Filter tracks','Retry failed sources','Close shortcuts','Copy location']` to the `genome-browser` spec. After the Vite consumer build, assert that `built` (the joined text of every emitted `.js`) holds each literal, so the 4 chunks reach a consumer build; after the `globalJs` read, assert that it holds each literal too, so the global file inlines them and needs no chunk. Run `npm run check:package`.
- [ ] **Step 8: Acceptance gates** at the branch head, under Node 22.14.0 (design, "Acceptance gates"): `npm test`; `npm run check`; `npm run check:quality`; `npm run test:coverage` (90 / 85 / 90 / 95); `AK_PORT=4193 npm run test:browser` (Chromium all pass, WebKit all pass or RR-8 only); `AK_PORT=4193 npm run benchmark:genome-browser` (29 of 29; then `git checkout -- docs/genome-browser-benchmark-results.json`, R13); `npm run check:size`; `npm run check:package`; `npm run build:demo`; `git diff --exit-code -- tests/fixtures/browser/one-region.json`; the gzip of `packages/genome-canvas/dist/genome-worker.js` is 11,565 (`gzip -9 -c packages/genome-canvas/dist/genome-worker.js | wc -c`). Paste each result line into the PR body, with the R14 line.
- [ ] **Step 9: Commit.** `git add scripts packages/genome-browser/size-budget.json docs/reference/genome-browser.md docs/performance.md CHANGELOG.md CLAUDE.md tests && git commit -m "Record the size rows of the lazy panels and document first-open loading"`. `docs/genome-browser-benchmark-results.json` stays out of the commit (R13).
