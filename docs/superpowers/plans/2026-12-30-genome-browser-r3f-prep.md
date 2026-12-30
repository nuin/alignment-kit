# Genome browser prep for 3f: full esbuild minify of the package entries, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cut 4,732 gzip bytes from `element.js` of `@nuin/genome-browser` (90,372 to 85,640) with full esbuild minify and no source change.

**Architecture:** `scripts/build-packages.mjs:64` gives the `ws` builds `{minify:true}` in place of `{minifyWhitespace:true,minifySyntax:true}`. Only `genome-browser` sets `ws` (`:27`). The change reaches the 5 entries, `formats.js`, `jbrowse.js` and `browser-worker.js`. The global, `cli.js`, `style.css` and the other 2 packages keep their bytes. Four `split-packages` probes move from identifiers to string literals and property keys. A Playwright case draws through the built worker, and 10 rows of `size-budget.json` fall.

**Tech Stack:** esbuild (`^0.28.2`), Vitest 4.1.12 (node and jsdom), Playwright 1.58.2 (Chromium, WebKit), Node 22.14.0. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-genome-browser-r3f-prep-design.md` (approved 2026-12-30, "yes, ultracode"; binding). The 3f spec beside it, `2026-12-26-genome-browser-r3f-split-view-design.md`, is context only. The lever build is commit `d24b2d3` on `scratch/r3f-lever2-minify`. Its worktree `/Users/nuin/Projects/alignment-kit-r3f-lever2` is read only. Its one-line diff is the build change of Task 2. Recon logs sit in `/Users/nuin/Projects/alignment-kit/.superpowers/recon/r3f/`. The controller saves this plan as `docs/superpowers/plans/2026-12-30-genome-browser-r3f-prep.md`.

## Global Constraints

- Branch `feat/genome-browser-r3f-prep` lives in its own worktree `/Users/nuin/Projects/alignment-kit-r3f-prep`. The controller cuts it from `origin/master`. One PR.
- The PR carries no copy of the spec or this plan. Implementers read both by absolute path in `/Users/nuin/Projects/alignment-kit-r3f`. Implementers never rebase.
- Every byte figure counts from `fb91ba6`, the 3e head. Master `d809403` equals it in `src`, `scripts`, `packages`, `tests`, `package.json` and `package-lock.json`.
- Line numbers below are at `93955a8`. Every file this plan edits has the same lines at `fb91ba6` and `d809403`. After a task edits a file, later tasks find code by name.
- Every `node`, `npm` or `npx` command runs as `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH <cmd>`. Another Node prints other gzip sizes.
- `AK_PORT=4195` for Playwright, the dev server and the benchmark. A benchmark run never overlaps another lane's benchmark.
- Caps stay: 5 entries at 95,232 each, worker 41,984, global 204,800, `style.css` 14,336. Report lines stay at 94,208 and 40,960. Only the maintainer edits `packages/genome-browser/size-caps.json`.
- No file under `src/` changes (spec, Constraints). The genome-canvas `genome-worker.js` keeps 11,565 gzip bytes over its 2 files. No new parser, so the similarity screen does not run. Zero runtime dependencies, clean-room code.
- No menu row, token, key, live text or `Msg` changes. The UI spec and `src/browser/msgs.ts` stay as they are.
- Source maps stay off (`scripts/build-packages.mjs:62`). `CLAUDE.md` does not change (spec, Docs). R19 and question 1 cover its stale probe.
- Forbidden: `git stash`, `git checkout -- <file>`, `git restore` of a file, `rm -rf` outside the worktree, `git branch -D`. Commit messages name no AI tool or model.
- The test build helpers rebuild only when `src/` is newer than `dist` (`tests/global-build.ts:8-10`, `tests/split-packages.test.ts:13`, `:74`, `:83`). After an edit to `scripts/build-packages.mjs`, run `node scripts/build-packages.mjs` before any test (R14).
- Docs text passes `BAN` (`tests/docs-genome-browser.test.ts:189`). It applies to the reference page (`:289`) and to the Unreleased section of `CHANGELOG.md` (`:505`, `:552`, `:652`). Its word list also rejects em and en dashes and the words seamless, simply, just, easy and powerful.
- The benchmark rewrites `docs/genome-browser-benchmark-results.json`. The PR does not commit it (R13).
- Every task ends with `npm test` green and `npm run check` clean.
- A gate failure on the prep head goes to the maintainer. This PR does not fix it.

## Review Focus

1. A consumer reads names after the change. They are `err.name` and `err instanceof BrowserTrackError`, with the class from `@nuin/genome-browser` or `/formats`. Public methods, the Vue component `name` and the `<msa-browser>` tag also stay. Only the `.name` of classes and functions changes. At `d24b2d3`, `GenomeBrowser.name` is `ot` and the React component's name is `v`. Test: Task 2 Step 1, `keeps the names a consumer reads`.
2. A track fails inside the minified worker: a BED answers 404 with the worker on. The page gets a `BrowserTrackError` of code `http`, an instance of the exported class. `wire` (`src/browser-worker.js:5`) sends `code` only when `e.name` is the string `BrowserTrackError`. `fromWire` (`src/browser/worker-client.ts:31`) rebuilds the class from `code`. Test: Task 1 Step 3, the 404 case. The controller ran it on the `d24b2d3` build on 2026-12-30: 2 of 2 pass, message `Request failed (404): http://127.0.0.1:4195/csp/missing.bed`.
3. A bgzip file with a tabix index, read by the minified worker. BGZF inflate, the `.tbi` reader and the GFF3 parser run in `browser-worker.js` under short names. The track draws in both engines. Test: Task 1 Step 3, the dev-server GFF3 case.
4. A name probe outside the 5 entries. `CLAUDE.md:48` and `docs/performance.md:386` give `grep -l decodeGT packages/genome-browser/dist/*.js`. It lists `browser-worker.js` and one `host-*.js` at `fb91ba6`, and no file at `d24b2d3`. Its rule still holds: the genotype decoder stays out of the 5 entries. That rule needs a probe that survives minify. Test: Task 2 Step 1, `keeps the genotype window reader of gt.ts ...`, probe `/rows:[\w$]+\.length,cells\b/` (`src/formats/gt.ts:51`).
5. Some outputs must keep their bytes: `genome-browser.global.js`, `cli.js`, `style.css` and the `genome-canvas` and `synteny-canvas` dist trees. A `...ws` added to another build line (`:68`, `:69`, `:71`, `:73`) would change them with every test green. Test: none in Vitest, since byte identity depends on the Node build. Task 2 Step 13 (`diff -r` and `cmp` against the copies of Step 4) is the gate, and Task 3 Step 17 repeats it.

## Plan rulings (2026-12-30)

- R1 (my call): the Playwright cases are Task 1, before the build change. They must pass on today's build (Task 1 Step 4) and on the new build (Task 2 Step 14). The controller reported 4 of 4 for the 2 draw cases on both builds on 2026-12-30. The recon directory keeps the spec file (`zz-r3f-worker-dist.spec.ts`) and no log of that run. So both runs in this plan write their output under `.bench/`.
- R2 (my call): the comment at `:63` reads `` // `ws` turns on full esbuild minify: whitespace, syntax and identifiers. Classes, functions and locals get short names. Exports, methods, property keys and strings keep theirs. Whitespace took about 17,000 gzip bytes per genome-browser entry, syntax about 1,200. Names took 4,732 more (element.js 90,372 to 85,640 at fb91ba6). ``
- R3 (my call): `ws` keeps its name. A rename touches `:27`, `:64`, `:65` and `:67` and changes no output byte. The comment says what `ws` turns on.
- R4 (my call): the probe literals are the spec's table, unchanged. A Node check of the `fb91ba6` and `d24b2d3` dists ran on 2026-12-30. Each literal sits in `host-*.js` and `browser-worker.js` and in 0 of 5 entry closures, in both builds. `tracks match` sits in `selector-*.js`. Only the `:58` regex differs between builds. The `fb91ba6` `index.js` ends `export{BrowserTrackError,GenomeBrowser,createBrowser}`, with no `as`.
- R5 (my call): the `:639` relax goes in Task 3, beside the `size-budget.json` change. The build line breaks 4 tests in 1 file (`vt-minify-spec.log`: 4 of 3,293). `:639` compares 2 text files, so it fails only once 10 rows drop.
- R6 (my call): the performance table has the spec's 8 columns in a new order: `| Entry | Cap | Row | Size | Room | Size at fb91ba6 | Change | Row at fb91ba6 |`. Cells 2 to 4 (Cap, Row, Size) keep their 3e positions, so the 3e parsing applies. Room, Size at fb91ba6, Change and Row at fb91ba6 are new. The test checks Room and Change by subtraction. It checks Size at fb91ba6 and Row at fb91ba6 against the 3e table, read up to the 3f heading.
- R7 (my call): the CHANGELOG line is the text of Task 3 Step 10. It replaces `:64` and keeps one `### Changed` (`tests/docs-genome-browser.test.ts:505`).
- R8 (my call): the reference text is the paragraph of Task 3 Step 11. The spec asks for one sentence. The house rule of 8 to 20 words per sentence makes it 5 short ones. It names the React DevTools effect. A `displayName` line would change `src/genome-browser-react.tsx`, and the spec changes no file under `src/` (Constraints). Question 2 asks the maintainer.
- R9 (my call): `distPage` gains a third parameter `cfg`, the `createBrowser` options as JS source. Its default is today's `worker:false` config, so the tests at `:700` and `:707` keep their boot. `boot.js` adds `window.errx` and `window.gbError`.
- R10 (my call): Task 1 adds the dev-server GFF3 case and a 404 case beside the spec's BED case. The GFF3 case is part of the reported 4 of 4. The controller ran the 404 case on the `d24b2d3` build on 2026-12-30: 2 of 2 pass. All 3 cases sit in the recon file `zz-r3f-worker-dist.spec.ts`.
- R11 (my call): the tests of Review Focus 1 and 4 go in `tests/split-packages.test.ts` in Task 2. Both pass on both builds. They pin what the change must keep.
- R12 (my call): Task 2 rebuilds with the unchanged script, then copies the 5 outputs into `.bench/prep-base/`. `.bench/` is ignored (`.gitignore:33`), and `diff -r` needs no recorded hash. A `.done` file marks a complete copy. The 3 sha256 values of the `fb91ba6` dist back it up in Task 3.
- R13 (my call): `scripts/genome-browser-benchmark.mjs` fixes `output` at `:11`, writes it at `:440` and exits 1 on a failed gate (`:441`). Task 3 copies the results file aside with `cp` and runs the benchmark. It copies the file back after `;`, so a failed run still restores it. Then `git diff --quiet` runs on it.
- R14 (my call): `tests/global-build.ts` stays as is. Each step after a build-script edit rebuilds by hand.
- R15 (my call): a new docs test pins the CHANGELOG and reference text. The false "names stay readable" line cannot return to Unreleased.
- R16 (my call): the 3f section states that `grep -l decodeGT` (the 3e paragraph, `:386`) finds no file under full minify. The 3e paragraph stays as history. `CLAUDE.md:48` stays (spec, Docs). R19 and question 1 cover it.
- R17 (my call): the 3d prep sentence at `docs/performance.md:280` and the 2c record at `:213` stay as history.
- R18 (my call): the other checks of `:639` and `:640` stay: size <= row, the cap equality, the 95,232 rule and the 1 KiB room. Each compares values of the 3e section with each other or with `size-caps.json`. The 3d prep plan dropped only the `budget[e]` comparisons for 3b and 3c (its Task 5 Step 3). The spec cites that precedent, and all these checks pass unchanged.
- R19 (my call): the PR body names the stale probe of `CLAUDE.md:48` in one line. That line says `grep -l decodeGT packages/genome-browser/dist/*.js` lists no file after this PR. It points to the closure test `keeps the genotype window reader of gt.ts ...` in `tests/split-packages.test.ts`. A grep of its regex lists 3 files: `browser-worker.js`, the host chunk and `genome-browser.global.js`. The maintainer decides (question 1).
- R20 (my call): the name test imports `dist` in a child Node (`node --input-type=module -e`) through the `node` helper at `tests/split-packages.test.ts:18`. A plain Node import of both dists gave every value on 2026-12-30. No test in `tests/` imports `dist` through Vitest today, and that path was never run.

## Questions for the maintainer

1. `CLAUDE.md:48` tells agents to run `grep -l decodeGT packages/genome-browser/dist/*.js` and expect `browser-worker.js` plus one `host-*.js`. After this PR it lists no file. The spec keeps `CLAUDE.md` unchanged, so this plan leaves it (R19). Replace the clause with a pointer to the closure test, in this PR or a later one?
2. After full minify the `/react` component has the function name `v` and no `displayName`. React DevTools and React warnings then show `v`. The fix is one line in `src/genome-browser-react.tsx`, with its size not measured. The spec changes no file under `src/`. Add the line in this PR, or keep the documented short name (R8)?

Answers (2026-12-30, "picks are fine, yes to both, merged", after PR #76 merged): 1 yes, `CLAUDE.md:48` points to the closure test. 2 yes, `src/genome-browser-react.tsx` sets `displayName`, and `react.js` grows by 14 bytes to 85,371. Both land in one follow-up PR.

## Order

| Order | Task | Implementer | Reviewer |
|---|---|---|---|
| 1 | The built worker under a strict CSP (Playwright) | Sonnet | Sonnet |
| 2 | Full minify, the 4 probes, the name and genotype tests | Sonnet | Sonnet |
| 3 | Size rows, the 3e row test, docs, all gates | Sonnet | Sonnet |
| final | Whole-branch review | Opus | |

---

### Task 1: The built worker under a strict CSP

**Files:**
- Modify: `tests/genome-browser.spec.ts:688-699` (`distPage` and its doc comment); 3 new tests after `:716`, inside the `content security policy` describe.

**Interfaces:**
- Produces: `distPage(page:Page,csp:string,cfg?:string)`. `cfg` defaults to `"{worker:false,assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/genes.bed',name:'Genes'}],locus:'chr1:1-1000'}"`. The page sets `window.errs` (messages, as today) and `window.errx` (`{name,code,inst}` per `error` event). It sets `window.gb` on success and `window.gbError` when `createBrowser` rejects.

- [ ] **Step 1: Check the base.** `git diff --quiet fb91ba6 HEAD -- src scripts packages tests package.json package-lock.json; echo $?` prints `0`. `node -v` prints `v22.14.0`. Other output stops the plan: report it.
- [ ] **Step 2: Install.** `npm ci` exits 0.
- [ ] **Step 3: Write the tests.** `distPage` takes `cfg`, and the `boot.js` body becomes a template literal:

```ts
const distPage=async(page:Page,csp:string,cfg="{worker:false,assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/genes.bed',name:'Genes'}],locus:'chr1:1-1000'}")=>{
```

```js
import {createBrowser,BrowserTrackError} from './dist/index.js';window.errs=[];window.errx=[];createBrowser(document.getElementById('b'),${cfg}).then(b=>{b.on('error',e=>{window.errs.push(e.message);window.errx.push({name:e.name,code:e.code,inst:e instanceof BrowserTrackError});});window.gb=b;},e=>{window.gbError=String(e);});
```

The doc comment at `:688` adds: "`cfg` is the `createBrowser` options as JS source." The 3 new tests:

```ts
const strict="script-src 'self'; worker-src 'self'";
for(const [name,cfg,sub] of [
  ['a routed one-feature BED',"{assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/genes.bed',name:'Genes'}],locus:'chr1:1-1000'}",'BED'],
  ['the dev-server GFF3',"{assembly:{sequence:'/browser/ref.2bit'},tracks:['/browser/genes.gff3.bgz'],locus:'chr1:1-6000'}",'GFF3'],   // Review Focus 3
] as const)test(`the minified worker from dist draws ${name} and a lazy panel opens`,async({page})=>{
  test.skip(!built,'run npm run build first: dist is not built');
  const msgs:string[]=[],perr:string[]=[];page.on('console',m=>{if(/Content Security Policy|violat/i.test(m.text()))msgs.push(m.text());});page.on('pageerror',e=>perr.push(e.message));
  await distPage(page,strict,cfg);const w=page.waitForEvent('worker');await page.goto('/csp/index.html');expect((await w).url()).toContain('browser-worker');
  await page.waitForFunction(()=>(window as any).gb||(window as any).gbError);expect(await page.evaluate(()=>(window as any).gbError)).toBeUndefined();
  await expect(page.locator('.ak-track [data-sub]').last()).toContainText(sub);
  await page.getByRole('button',{name:'Tracks',exact:true}).click();await expect(dialog(page,'Tracks')).toBeVisible();
  expect(await page.evaluate(()=>(window as any).errs)).toEqual([]);expect(msgs).toEqual([]);expect(perr).toEqual([]);
});
test('a file that answers 404 to the minified worker reaches the page as a BrowserTrackError of code http',async({page})=>{   // Review Focus 2
  test.skip(!built,'run npm run build first: dist is not built');
  await page.route('**/csp/missing.bed',r=>r.fulfill({status:404,contentType:'text/plain',body:''}));
  await distPage(page,strict,"{assembly:{chromSizes:'/csp/sizes'},tracks:[{url:'/csp/missing.bed',name:'Gone'}],locus:'chr1:1-1000'}");
  const w=page.waitForEvent('worker');await page.goto('/csp/index.html');expect((await w).url()).toContain('browser-worker');
  await expect.poll(()=>page.evaluate(()=>(window as any).errx.length)).toBeGreaterThan(0);
  const x=await page.evaluate(()=>(window as any).errx);expect(x[0]).toEqual({name:'BrowserTrackError',code:'http',inst:true});expect(x.every((e:{inst:boolean})=>e.inst)).toBe(true);
  expect(await page.evaluate(()=>(window as any).errs[0])).toMatch(/^Request failed \(404\): /);
});
```

The route fixes the 404 status, whatever the dev server answers for an unknown path. A plain BED gets no index candidates (`src/browser/config.ts:20`), so the page requests only `missing.bed` (`src/browser/host.ts:94`). The message comes from `src/formats/source.ts:56`. `tag` (`src/browser/host.ts:193`) keeps it, and `fail` (`src/browser/browser.ts:535-537`) emits the error it gets. Errors fired before `.then` runs wait in `early` (`src/browser/browser.ts:166`).
- [ ] **Step 4: Run on today's build.** `mkdir -p .bench && AK_PORT=4195 npm run test:browser -- tests/genome-browser.spec.ts -g "content security policy" > .bench/csp-task1.log 2>&1; echo "exit $?"; tail -3 .bench/csp-task1.log`. The `pretest:browser` hook builds first. Expected: `exit 0` and `14 passed` (7 tests in 2 engines; a count, not a measurement). If the log names a missing browser executable, run `npx playwright install chromium webkit` and repeat this step. The controller reported 4 of 4 for the 2 draw cases on this build (R1). The 404 case passed 2 of 2 on the `d24b2d3` build (R10). On any failure, report the failing assertion from the log to the controller.
- [ ] **Step 5: Verify.** `npm test`: `Test Files  173 passed (173)`, 3,293 tests. `npm run check` exits 0.
- [ ] **Step 6: Commit.** `git add tests/genome-browser.spec.ts && git commit -m "Test the built genome browser worker under a strict CSP"`.

### Task 2: Full minify and probes that survive it

**Files:**
- Modify: `scripts/build-packages.mjs:63-64`
- Test: `tests/split-packages.test.ts:51`, `:58`, `:76`, `:78`, `:86`, `:88`, `:96`, a new describe after `:104`

**Interfaces:**
- Consumes: the CSP describe of Task 1 (Step 14).
- Produces: the full-minify `packages/genome-browser/dist` that Task 3 measures. `.bench/prep-base/` with its `.done` file, which Task 3 Step 17 compares against.

- [ ] **Step 1: Write the 2 Review Focus tests** in a new describe after `:104`. The describe holds its own copy of the `built` guard of `:83` (R20 for the child Node):

```ts
describe('genome-browser names under full minify',()=>{
  const d='packages/genome-browser/dist',ENTRIES5=['index.js','react.js','svelte.js','vue.js','element.js'],rd=(f:string)=>readFileSync(join(d,f));
  const built=()=>{if(!existsSync(d+'/index.js')||statSync(d+'/index.js').mtimeMs<newest('src'))execFileSync('node',['scripts/build-packages.mjs'],{stdio:'ignore'});};
  const P=`import {resolve} from 'node:path';const d='${d}',[i,f,v,r]=await Promise.all(['index.js','formats.js','vue.js','react.js'].map(x=>import(resolve(d,x))));const e=new i.BrowserTrackError('http','m','f');console.log(JSON.stringify({keys:Object.keys(i).sort(),same:f.BrowserTrackError===i.BrowserTrackError,err:[e.name,e.code,e.fix,e instanceof f.BrowserTrackError,e instanceof Error],proto:Object.getOwnPropertyNames(i.GenomeBrowser.prototype),vue:v.GenomeBrowser.name,react:typeof r.GenomeBrowser}));`;
  it('keeps the names a consumer reads: exports, the error name and class, public methods, the Vue name and the element tag',()=>{   // Review Focus 1
    built();const out=node('--input-type=module','-e',P);expect(out.status,out.stderr).toBe(0);const o=JSON.parse(out.stdout);
    expect(o.keys).toEqual(['BrowserTrackError','GenomeBrowser','createBrowser']);expect(o.same).toBe(true);expect(o.err).toEqual(['BrowserTrackError','http','f',true,true]);
    for(const m of ['setLocus','getLocus','setLoci','getLoci','getState','setState','exportSvg','exportPng','exportSession','addTrack','removeTrack','genotypeView','getHighlights','setHighlights','on','destroy'])expect(o.proto,m).toContain(m);
    expect(o.vue).toBe('GenomeBrowser');expect(o.react).toBe('function');expect(rd('element.js').toString()).toContain('customElements.define("msa-browser",');
  },180000);
  it('keeps the genotype window reader of gt.ts out of the static closure of the 5 entries and in the host chunk and the worker',()=>{   // Review Focus 4
    built();const G=/rows:[\w$]+\.length,cells\b/;   // src/formats/gt.ts:51
    for(const e of ENTRIES5)for(const g of staticClosure(e,rd))expect(G.test(rd(g).toString()),g).toBe(false);
    const host=readdirSync(d).filter(x=>/^host-.*\.js$/.test(x));expect(host).toHaveLength(1);
    for(const g of [host[0],'browser-worker.js'])expect(rd(g).toString(),g).toMatch(G);
  },180000);
});
```

  The 16 names are the public methods of `GenomeBrowser` (`src/browser/browser.ts:88`). `setOptions` is private (`:612`) and is not listed.
- [ ] **Step 2: Run on today's build.** `npx vitest run tests/split-packages.test.ts`. Expected PASS: 11 tests (9 plus 2). The same Node imports of the `fb91ba6` dist gave every value above on 2026-12-30. `G` matched `browser-worker.js` and one `host-*.js`, in 0 entry closures.
- [ ] **Step 3: Rebuild with the unchanged script.** Steps 3 and 4 run only when `.bench/prep-base/.done` is missing. If `.done` is missing and `git diff --quiet -- scripts/build-packages.mjs` exits 1, stop and report. The copy needs the unchanged script, and this plan reverts no file. Else `node scripts/build-packages.mjs` exits 0.
- [ ] **Step 4: Copy the outputs that must keep their bytes.** `mkdir -p .bench/prep-base && cp packages/genome-browser/dist/{genome-browser.global.js,cli.js,style.css} .bench/prep-base/ && rsync -a --delete packages/genome-canvas/dist/ .bench/prep-base/genome-canvas/ && rsync -a --delete packages/synteny-canvas/dist/ .bench/prep-base/synteny-canvas/ && touch .bench/prep-base/.done && echo copied` prints `copied`.
- [ ] **Step 5: Change the build line.** `:64` becomes `const ws=p.ws?{minify:true}:{};`. `:63` becomes the R2 comment. `:27`, `:65` and `:67` stay (R3).
- [ ] **Step 6: Rebuild.** `node scripts/build-packages.mjs` exits 0.
- [ ] **Step 7: See the old probes fail.** `npx vitest run tests/split-packages.test.ts`. Expected: 4 failed, 7 passed, as in `vt-minify-spec.log`:
  - `ship without comments ...`: `expected false to be true` (`:58`).
  - `stays out of the static closure ...`: `host-<hash>.js: expected '...' to contain 'parseMods'` (`:78`).
  - `keeps the name index reader ...`: `expected '...' to contain 'NameIndex'` (`:88`).
  - `keeps the selector with its folders ...`: `expected '...' to contain 'listView'` (`:96`).
- [ ] **Step 8: Rewrite the export probe.** The `:51` title becomes `ship without comments or indentation, keep their export names and keep "use client" on react.js`. `:58` becomes `expect(readFileSync(join(d,'index.js'),'utf8')).toMatch(/export\{[^}]*\bas GenomeBrowser\b/);`.
- [ ] **Step 9: Rewrite the mods probes** (`:76`, `:78`):

```ts
const MODS=['MM does not follow the SAMtags form','noML:0'];   // src/browser/data/mods.ts:37 (readCalls), :79 (parseMods)
for(const e of ['index.js','react.js','svelte.js','vue.js','element.js'])for(const f of staticClosure(e,rd))for(const l of MODS)expect(rd(f).toString().includes(l),f).toBe(false);
for(const f of [host[0],'browser-worker.js'])for(const l of MODS)expect(rd(f).toString(),f).toContain(l);
```

- [ ] **Step 10: Rewrite the name index probes** (`:86`, `:88`). `startBlock` gets no probe (spec, Tests):

```ts
const IDX=['its .idx file is larger than 16 MiB','this reader opens version'];   // src/browser/names-index.ts:65 (NameIndex), :33 (parseIdx)
for(const e of ENTRIES5)for(const f of staticClosure(e,rd))for(const l of IDX)expect(rd(f).toString().includes(l),f).toBe(false);
for(const f of [host[0],'browser-worker.js'])for(const l of IDX)expect(rd(f).toString(),f).toContain(l);
```

- [ ] **Step 11: Rewrite the selector probe** (`:96`). `listView` becomes `tracks match` (`src/browser/folders.ts:59`). The comment `// folders.ts stays in the selector chunk (R6)` stays.
- [ ] **Step 12: Run the probes.** `npx vitest run tests/split-packages.test.ts`: 11 passed.
- [ ] **Step 13: Check byte identity** (Review Focus 5). This prints `same` and nothing else:
  `diff -r .bench/prep-base/genome-canvas packages/genome-canvas/dist && diff -r .bench/prep-base/synteny-canvas packages/synteny-canvas/dist && cmp .bench/prep-base/genome-browser.global.js packages/genome-browser/dist/genome-browser.global.js && cmp .bench/prep-base/cli.js packages/genome-browser/dist/cli.js && cmp .bench/prep-base/style.css packages/genome-browser/dist/style.css && echo same`
- [ ] **Step 14: Run the CSP describe on the new build.** `AK_PORT=4195 npm run test:browser -- tests/genome-browser.spec.ts -g "content security policy" > .bench/csp-task2.log 2>&1; echo "exit $?"; tail -3 .bench/csp-task2.log`. Expected: `exit 0` and `14 passed` (a count). The run now uses the minified worker and the minified entries (`:700`, `:707`). The controller reported 4 of 4 for the 2 draw cases on the `d24b2d3` build (R1).
- [ ] **Step 15: Verify.** `npm test`: 173 files, 3,295 tests pass (a count: 3,293 plus 2). `tests/docs-genome-browser.test.ts:633` still passes, since `size-budget.json` is unchanged. `npm run check` exits 0.
- [ ] **Step 16: Commit.** `git add scripts/build-packages.mjs tests/split-packages.test.ts && git commit -m "Build the genome browser ESM files with full esbuild minify"`.

### Task 3: Size rows, docs and the gates

**Files:**
- Modify: `packages/genome-browser/size-budget.json` (10 rows). `docs/performance.md`: `:365`, and a new `### Prep for 3f size rows` between `:386` and `## Synteny atlas` at `:388`. `CHANGELOG.md:64`. `docs/reference/genome-browser.md`: a paragraph between the end of the `## Entries` table (`:641`) and `:643`.
- Test: `tests/docs-genome-browser.test.ts:633`, `:639`, a new describe after `:654`

**Interfaces:**
- Consumes: the full-minify dist and `.bench/prep-base/` of Task 2.

- [ ] **Step 1: Measure.** `npm run build`, then:
  `node --input-type=module -e "import {readFileSync,readdirSync} from 'node:fs';import {sizeRows} from './scripts/package-tools.mjs';const d='packages/genome-browser/dist';for(const r of sizeRows(JSON.parse(readFileSync('packages/genome-browser/size-budget.json','utf8')),p=>readFileSync(d+'/'+p),()=>readdirSync(d)))console.log(r.entry,r.gzip)"`
  Expected: 16 lines whose figures equal the Size column of the Step 8 table. Those are the spec's `d24b2d3` figures, measured again on that dist on 2026-12-30. Any other figure stops the task: report the 16 lines (spec, Constraints: rows are measured again).
- [ ] **Step 2: Write the failing tests** in a new describe after `:654`:

```ts
describe('genome browser prep for 3f docs',()=>{
  const perf=read('docs/performance.md'),i=perf.indexOf('### Prep for 3f size rows'),sec=perf.slice(i,perf.indexOf('\n## ',i)),n=(x:string)=>+x.replace(/,/g,'');
  const e3=perf.slice(perf.indexOf('### Release 3e gates'),i),row=(t:string,e:string)=>{const l=t.split('\n').find(x=>x.startsWith('| `'+e+'` |'));if(!l)throw new Error('no size row for '+e);return l.split('|').map(x=>x.trim());};
  it('records the prep for 3f size rows: each row equals size-budget.json, holds its size within 1 KiB and is at most its cap',()=>{
    expect(i).toBeGreaterThan(perf.indexOf('### Release 3e gates'));expect(i).toBeLessThan(perf.indexOf('## Synteny atlas'));
    const caps=JSON.parse(read('packages/genome-browser/size-caps.json')),budget=JSON.parse(read('packages/genome-browser/size-budget.json'));expect(Object.keys(budget)).toHaveLength(16);
    for(const e of Object.keys(budget)){
      const c=row(sec,e),b=row(e3,e),cap=c[2]==='none'?Infinity:n(c[2]);
      expect(n(c[3]),e).toBe(budget[e]);expect(n(c[4]),e).toBeLessThanOrEqual(n(c[3]));expect(n(c[3]),e).toBeLessThanOrEqual(cap);expect(cap,e).toBe(caps[e]??Infinity);
      if(e!=='style.css'&&e!=='genome-browser.global.js')expect(n(c[3])-n(c[4]),e).toBeLessThan(1024+(n(c[4])%1024?0:1));
      expect(n(c[5]),e).toBe(n(c[3])-n(c[4]));expect(n(c[7]),e).toBe(n(c[4])-n(c[6]));expect(n(c[6]),e).toBe(n(b[4]));expect(n(c[8]),e).toBe(n(b[3]));
    }
  });
  it('drops "names stay readable" from Unreleased and states the short names in the reference',()=>{
    const log=read('CHANGELOG.md'),u=log.indexOf('## Unreleased'),un=log.slice(u,log.indexOf('\n## 0.',u));expect(un).not.toContain('names stay readable');
    for(const t of ['full esbuild minify','90,372 to 85,640','`t.showDetail`'])expect(un,t).toContain(t);
    const ref=read('docs/reference/genome-browser.md'),ent=ref.slice(ref.indexOf('## Entries'));
    for(const t of ['ship minified','`t.showDetail`','React DevTools','keep their names'])expect(ent,t).toContain(t);
  });
});
```

- [ ] **Step 3: See them fail.** `npx vitest run tests/docs-genome-browser.test.ts -t "prep for 3f"`: both FAIL. The first finds no section. The second finds `names stay readable` at `CHANGELOG.md:64`.
- [ ] **Step 4: Write the rows.** In `size-budget.json`, keep the key order. Set `index.js` 84992, `react.js` 86016, `svelte.js` 86016, `vue.js` 86016, `element.js` 86016, `formats.js` 23552, `jbrowse.js` 7168, `browser-worker.js` 37888, `selector-*.js` 5120 and `host-*.js` 15360. The other 6 rows stay.
- [ ] **Step 5: Check the rows.** `npm run check:size` exits 0.
- [ ] **Step 6: See the 3e test fail.** `npx vitest run tests/docs-genome-browser.test.ts`: 3 failures. The 3e test at `:633` fails at `:639` (`index.js`: `expected 89088 to be 84992`). The 2 new tests still fail as in Step 3. Steps 7, 8, 10 and 11 clear them.
- [ ] **Step 7: Relax the 3e row test** (spec, Tests; R18). At `:639`, delete `expect(n(c[3]),e).toBe(budget[e]);` and keep the rest of the line and `:640`. Retitle `:633`: `records the release 3e size rows: size <= recorded row <= cap, every row of size-budget.json`.
- [ ] **Step 8: Write the performance section.** Add `### Prep for 3f size rows` after the 3e paragraph at `:386`, before `## Synteny atlas`. The 3d and 3e describes (`:511`, `:558`) slice to the next `## `, so they also read the 3f table. Their first-match lookup still reads their own rows, since the 3f table comes after them. Intro: "The table gives gzip bytes under Node 22.14.0 after `npm run build` at the head of the prep for 3f branch. The caps are those of `packages/genome-browser/size-caps.json`. The branch builds the ESM files of `@nuin/genome-browser` with full esbuild minify (`{minify:true}` in `scripts/build-packages.mjs`). No source file changes. The Row column is the value in `packages/genome-browser/size-budget.json`. `tests/docs-genome-browser.test.ts` checks that each row equals that file. A row is the next KiB above its size. The `style.css` and `genome-browser.global.js` rows stay at their caps. `fb91ba6` is the head of release 3e, and its 2 columns repeat the release 3e table." Then the table:

| Entry | Cap | Row | Size | Room | Size at fb91ba6 | Change | Row at fb91ba6 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `index.js` | 95,232 | 84,992 | 84,386 | 606 | 88,990 | -4,604 | 89,088 |
| `react.js` | 95,232 | 86,016 | 85,357 | 659 | 90,055 | -4,698 | 90,112 |
| `svelte.js` | 95,232 | 86,016 | 85,131 | 885 | 89,858 | -4,727 | 90,112 |
| `vue.js` | 95,232 | 86,016 | 85,454 | 562 | 90,200 | -4,746 | 91,136 |
| `element.js` | 95,232 | 86,016 | 85,640 | 376 | 90,372 | -4,732 | 91,136 |
| `formats.js` | none | 23,552 | 22,714 | 838 | 23,741 | -1,027 | 24,576 |
| `jbrowse.js` | none | 7,168 | 7,099 | 69 | 7,253 | -154 | 8,192 |
| `cli.js` | none | 30,720 | 30,247 | 473 | 30,247 | 0 | 30,720 |
| `browser-worker.js` | 41,984 | 37,888 | 37,127 | 761 | 39,032 | -1,905 | 39,936 |
| `genome-browser.global.js` | 204,800 | 204,800 | 163,783 | 41,017 | 163,783 | 0 | 204,800 |
| `style.css` | 14,336 | 14,336 | 6,639 | 7,697 | 6,639 | 0 | 14,336 |
| `selector-*.js` | none | 5,120 | 5,094 | 26 | 5,303 | -209 | 6,144 |
| `menu-*.js` | none | 6,144 | 5,242 | 902 | 5,507 | -265 | 6,144 |
| `dialogs-*.js` | none | 4,096 | 3,866 | 230 | 4,065 | -199 | 4,096 |
| `detail-*.js` | none | 4,096 | 3,738 | 358 | 3,951 | -213 | 4,096 |
| `host-*.js` | none | 15,360 | 15,070 | 290 | 15,634 | -564 | 16,384 |

  Below it: "Full minify takes `element.js` from 90,372 to 85,640 gzip bytes (-4,732). `index.js` goes from 88,990 to 84,386 (-4,604). `browser-worker.js` goes from 39,032 to 37,127 (-1,905). `formats.js` goes from 23,741 to 22,714, and `jbrowse.js` from 7,253 to 7,099. `genome-browser.global.js` and `cli.js` were built with `minify: true` already, so they keep their bytes. `style.css` keeps its bytes too. `element.js` sits 8,568 bytes under the 94,208 report line. The worker sits 3,833 bytes under the 40,960 report line." Then (R16): "Identifiers in `dist` now have short names, so a probe by name finds nothing. `grep -l decodeGT packages/genome-browser/dist/*.js` (release 3e, above) lists no file. The closure tests in `tests/split-packages.test.ts` probe string literals and property keys, which minify keeps."
- [ ] **Step 9: Move `docs/performance.md:365` to the past tense.** Replace "The Row column is the value in `packages/genome-browser/size-budget.json`, and `tests/docs-genome-browser.test.ts` checks that it equals that file and is at least the size." with "The Row column was the value in `packages/genome-browser/size-budget.json` at the head of release 3e. `tests/docs-genome-browser.test.ts` checked that it equalled that file until the prep for 3f lowered 10 rows. It now checks that each row is at least its size and at most its cap."
- [ ] **Step 10: Replace `CHANGELOG.md:64`** (R7) with: "- `@nuin/genome-browser`: the ESM files ship with full esbuild minify, as `genome-browser.global.js` did already. Classes, functions and local variables have short names. A stack trace through `node_modules` shows frames like `t.showDetail`. Exports, methods, property keys and `<msa-browser>` keep their names. `element.js` goes from 90,372 to 85,640 gzip bytes (-4,732). `browser-worker.js` goes from 39,032 to 37,127. Ten rows of `size-budget.json` fall to the next KiB above their size."
- [ ] **Step 11: Write the reference paragraph** after the `## Entries` table (R8): "The ESM files ship minified, with no source maps. Classes, functions and local variables have short names. A stack trace through `node_modules` shows frames like `t.showDetail`. React DevTools shows the `/react` component under a short name. Exports, methods, property keys and the `<msa-browser>` tag keep their names."
- [ ] **Step 12: Verify.** `npx vitest run tests/docs-genome-browser.test.ts` passes. `npm test`: 173 files, 3,297 tests pass (a count: 3,293 plus 2 in Task 2 and 2 here). `npm run check` exits 0.
- [ ] **Step 13: Unit gates** at the branch head, under Node 22.14.0 (spec, Acceptance gates). `npm test`: `Test Files  173 passed (173)`. `npm run check`: exit 0. `npm run check:quality`: exit 0. `npm run test:coverage`: exit 0 at 90 / 85 / 90 / 95 (statements, branches, functions, lines; `vitest.config.ts:4`).
- [ ] **Step 14: Browser gate.** `AK_PORT=4195 npm run test:browser > .bench/browser-3f-prep.log 2>&1; echo "exit $?"; tail -5 .bench/browser-3f-prep.log`. Pass: Chromium all pass. WebKit all pass, or fails on the RR-8 timeout only.
- [ ] **Step 15: Benchmark gate** (R13), 4 commands:
  `mkdir -p .bench && cp docs/genome-browser-benchmark-results.json .bench/results-before-3f-prep.json`
  `AK_PORT=4195 npm run benchmark:genome-browser > .bench/gates-3f-prep.log 2>&1; echo "exit $?"`
  `cp .bench/results-before-3f-prep.json docs/genome-browser-benchmark-results.json; git diff --quiet -- docs/genome-browser-benchmark-results.json && echo restored`
  `grep -c '^PASS ' .bench/gates-3f-prep.log; grep '^FAIL ' .bench/gates-3f-prep.log`
  Pass: `exit 0`, `restored`, `34`, and no `FAIL` line. The 34 are the `gate(` calls at `scripts/genome-browser-benchmark.mjs:395` to `:438`. The run drives `dist/genome-browser.global.js`, byte-identical to `fb91ba6`, so a failure measures the machine. Report a failure to the maintainer with its line. Recon `g2/gates-minify.log` (minify plus the 3f prototype) failed `arcs8` at 16.6 ms.
- [ ] **Step 16: Package gates.** `npm run check:size`: exit 0, last line `All <n> entries are within their gzip budgets.` `npm run check:package`: exit 0, with `@nuin/genome-browser packed consumer checks passed`. `npm run check:datasets`, `npm run sync:tokens -- --check` and `npm run build:demo`: exit 0 each.
- [ ] **Step 17: Byte identity gate** (Review Focus 5). The Task 2 Step 13 command prints `same`. `shasum -a 256 packages/genome-browser/dist/genome-browser.global.js packages/genome-browser/dist/cli.js packages/genome-browser/dist/style.css` prints `63648b2569f46706aca41adf66081c326285487b810431a9c3e829201b40be7b`, `9e6b1d484223d150bed1181c3411e8b4adb411b7028eaefabd79b4a1d34f5dad` and `6bb6b17af19850ed567bba08289f4992af7438e128e95e84320fd5fdd85b07fd`. Those are the `fb91ba6` and `d24b2d3` values of 2026-12-30. `node --input-type=module -e "import {readFileSync} from 'node:fs';import {sizeRows} from './scripts/package-tools.mjs';for(const r of sizeRows({'genome-worker.js':0},p=>readFileSync('packages/genome-canvas/dist/'+p)))console.log(r.entry,r.files,r.gzip)"` prints `genome-worker.js 2 11565`.
- [ ] **Step 18: Tree gate.** `git diff --exit-code -- tests/fixtures/browser/one-region.json` exits 0. `git status --short` lists the 5 files of Step 20 and nothing else.
- [ ] **Step 19: PR body.** Paste each result line of Steps 13 to 18. Add the R19 line on `CLAUDE.md:48`.
- [ ] **Step 20: Commit.** `git add packages/genome-browser/size-budget.json docs/performance.md docs/reference/genome-browser.md CHANGELOG.md tests/docs-genome-browser.test.ts && git commit -m "Record the prep for 3f size rows and document the short names of the minified files"`. `docs/genome-browser-benchmark-results.json` stays out of the commit (R13).
