# Genome browser prep for 3f: full minify of the package entries

The maintainer took pick 1 on 2026-12-26.

A short design: a one-line build change. The overview process (overview:184) puts a builder check before approval. This spec skips it, since the diff is about 65 lines in 7 files (my call). The 3f recon page of 2026-12-26 (question 1, sections 2.1 to 2.3) holds the measured figures and the options O0 to O8.

## Intent

The prep PR turns on full esbuild minify for the ESM files of `@nuin/genome-browser` (answer 1). It adds identifier renaming to the whitespace and syntax passes already on. At `fb91ba6`, `element.js` drops from 90,372 to 85,640 gzip bytes (-4,732). `browser-worker.js` drops from 39,032 to 37,127 (-1,905). No source file changes, so the page and the first frame stay the same. With the 3f prototype on top, `element.js` measures 87,786. Every forecast path then stays under 94,208 through 3g (91,011 at most, guess).

## Decisions (user)

- Standing: zero runtime dependencies, clean-room code, Node 22.14.0 for all gates.
- 2026-12-17: `minifySyntax` now (overview:166). Full minify was measured at 5,687 then and passed over, since it renames locals (overview:114).
- 2026-12-23: further levers are decided by the maintainer when a measured release passes 94,208. None is approved in advance; options C (full minify) and D (cap 102,400) stay open (overview:175).
- 2026-12-25, 3e answer 3: the entry lever is decided at the measured 3e head, before 3f starts (3e spec, PR #72). It names the time of the choice. It picks no lever.
- 2026-12-25, 3e answer 2: the worker cap stays 41,984; a release past 40,960 goes to the maintainer.
- 2026-12-26: 'next phase ultracode' after the recon page. The orchestrator's brief reports this reply, and no recon file records it. It is read as the go to write this spec. It confirmed none of the 7 picks.
- 2026-12-26: "picks are fine, merged", the reply to the draft report. It takes pick 1: full minify now, as the first step of O8. It also takes the picks of the 3f spec's questions 2 to 9.
- 2026-12-30, "yes, ultracode": this spec is approved, with its calls as written. The plan is written next.
- 2026-12-30, "picks are fine, yes to both, merged": plan questions 1 and 2 take yes. `CLAUDE.md:48` points to the closure test. `src/genome-browser-react.tsx` sets `displayName`, one source line that adds 14 bytes to `react.js`. That line overrides the rule that no file under `src/` changes.

The full-minify choice rests on answer 1 and is marked "(answer 1)". Pick 1 here is recon question 1 (`recon-3f.md` section 5, O8). Overview pick 1 is the selector behind `import()`, spent by the 3d prep PR (overview:176). Every other choice below is marked "(my call)".

## Approaches

Measured at `fb91ba6` and on the 3f prototype (`0e72410` cherry-picked). The 3g and 3h columns are recon forecasts (guess).

| Id | Lever | `element.js` at `fb91ba6` | With 3f prototype | 3g, path H | 3h, path H | `vitest` failures |
|---|---|---:|---:|---:|---:|---|
| O0 | none | 90,372 | 92,521 | 95,746 | 101,570 | 0 |
| O1 | full minify | 85,640 | 87,786 | 91,011 | 96,835 | 4, all in `split-packages` |
| O2 | minify with `keepNames` | 89,071 | 91,318 | 94,543 | 100,367 | 1 |
| O7 | 5 entry caps to 102,400 | 90,372 | 92,521 | 95,746 | 101,570 | 0; cap pins change |
| O8 | O1 now, O4 at the measured 3h prototype | 85,640 | 87,786 | 91,011 | 92,971 (O6) | as O1 |

- Pick: O1 in this PR, as the first step of O8 (answer 1).
- On any other answer to question 1, this spec is rewritten. The Design, Tests and size rows hold for O1 only.
- O2 keeps class and function names but renames locals. It costs 3,431 more than O1 on `element.js` and passes 94,208 at 3g on H (94,543). Its worker saves 26 (39,006).
- O2 grows `formats.js` by 96, `host-*.js` by 115 and `jbrowse.js` by 37 (`lever2-minifyKeep.json`). Its 1 failure is `tests/split-packages.test.ts:58`, which needs `el,config`.
- O7 saves no byte. It changes `tests/package-tools.test.ts:39` and `tests/docs-genome-browser.test.ts:536` and `:640`, and the 94,208 line moves with it.
- Pick b of question 1 (O4: the alignment draw behind `import()`, read links in its chunk) stays named for the measured 3h prototype. This PR does not build it.

## Design

Build (measured on branch `scratch/r3f-lever2-minify`, commit `d24b2d3`):

- `scripts/build-packages.mjs:64`: `{minifyWhitespace:true,minifySyntax:true}` becomes `{minify:true}`.
- Only `genome-browser` sets `ws` (`scripts/build-packages.mjs:27`). `genome-canvas` and `synteny-canvas` get `{}` at `:64`, so their builds do not change.
- `ws` reaches the 5 entries and `formats.js` (`:65`) and the solo `jbrowse.js` and `browser-worker.js` (`:67`).
- The inlined worker (`:68`), the global (`:69`) and `cli.js` (`:73`) already run `minify:true`. At `d24b2d3` the global, `cli.js` and `style.css` are byte-identical to `fb91ba6` (`cmp`).
- Renamed: classes, top-level functions, locals, parameters. Kept: exports, methods, property keys, string literals. In the `d24b2d3` dist, `index.js` ends `export{r as BrowserTrackError,e as GenomeBrowser,o as createBrowser}`, and `element.js` keeps `customElements.define("msa-browser",t)`.
- The comment at `:63` says "names stay readable in node_modules". That no longer holds; it states the new rule and the measured saving.
- The cost: the package ships no source maps (`:62`). A consumer stack trace through `node_modules` shows a 1 or 2 letter name for `GenomeBrowser` and for each function. Method names stay, so a frame reads like `t.showDetail`. The CDN global and the worker show such frames today.

Size rows (gzip 9, static closure, Node 22.14.0; recon `base-rows.json` and `lever2-minify.json`, rebuilt at `d24b2d3` on 2026-12-26 with the same 16 figures). The 5 entries and the 5 glob rows go to the next KiB above the size. `formats.js`, `jbrowse.js` and `browser-worker.js` follow the same rule (my call), as the 3e rows did. Caps stay.

| Row | Size at `fb91ba6` | Size at `d24b2d3` | Change | Row now | Row after | Room | Cap |
|---|---:|---:|---:|---:|---:|---:|---:|
| `index.js` | 88,990 | 84,386 | -4,604 | 89,088 | 84,992 | 606 | 95,232 |
| `react.js` | 90,055 | 85,357 | -4,698 | 90,112 | 86,016 | 659 | 95,232 |
| `svelte.js` | 89,858 | 85,131 | -4,727 | 90,112 | 86,016 | 885 | 95,232 |
| `vue.js` | 90,200 | 85,454 | -4,746 | 91,136 | 86,016 | 562 | 95,232 |
| `element.js` | 90,372 | 85,640 | -4,732 | 91,136 | 86,016 | 376 | 95,232 |
| `formats.js` | 23,741 | 22,714 | -1,027 | 24,576 | 23,552 | 838 | none |
| `jbrowse.js` | 7,253 | 7,099 | -154 | 8,192 | 7,168 | 69 | none |
| `cli.js` | 30,247 | 30,247 | 0 | 30,720 | 30,720 | 473 | none |
| `browser-worker.js` | 39,032 | 37,127 | -1,905 | 39,936 | 37,888 | 761 | 41,984 |
| `genome-browser.global.js` | 163,783 | 163,783 | 0 | 204,800 | 204,800 | 41,017 | 204,800 |
| `style.css` | 6,639 | 6,639 | 0 | 14,336 | 14,336 | 7,697 | 14,336 |
| `selector-*.js` | 5,303 | 5,094 | -209 | 6,144 | 5,120 | 26 | none |
| `menu-*.js` | 5,507 | 5,242 | -265 | 6,144 | 6,144 | 902 | none |
| `dialogs-*.js` | 4,065 | 3,866 | -199 | 4,096 | 4,096 | 230 | none |
| `detail-*.js` | 3,951 | 3,738 | -213 | 4,096 | 4,096 | 358 | none |
| `host-*.js` | 15,634 | 15,070 | -564 | 16,384 | 15,360 | 290 | none |

- With the 3f prototype (`lever2-protoref.json` to `lever2-minify-proto.json`): `index.js` 91,135 to 86,535, `react.js` 92,205 to 87,503, `svelte.js` 92,006 to 87,278, `vue.js` 92,349 to 87,601, `element.js` 92,521 to 87,786. Glob rows: selector 5,303 to 5,096, menu 5,534 to 5,266, dialogs 4,067 to 3,865, detail 4,015 to 3,806, host 15,839 to 15,252. The global stays 166,468.
- Every row after the prep except the 5 entries holds its prototype size: `selector-*.js` with 24 bytes, `host-*.js` with 108, the worker with 563. Each of the 5 prototype entry sizes passes its row after the prep, so the 3f PR raises those 5 rows. `jbrowse.js` keeps 69 bytes of room.
- The global and `style.css` rows stay at their caps: `tests/package-entries.test.ts:146-147` pins both, `tests/docs-genome-browser.test.ts:102` pins `style.css`.

Names in code (`src/browser`, `src/formats`, `src/genome`, `src/synteny`, the shared `src/*.ts` modules and `src/browser-worker.js`):

- No read of `constructor.name` or of a function `.name` exists.
- Error names are string assignments: `BrowserTrackError` (`src/formats/errors.ts:4`) and `InflateCapError` (`src/genome/bgzf.ts:7`). `src/browser-worker.js:5` compares the string `'BrowserTrackError'`; both survive minify.
- `isAbort` (`src/formats/errors.ts:6`) and `src/browser/worker-client.ts:31` compare the DOM name `'AbortError'`. Every other `.name` compare reads data: contig names (`src/browser/browser.ts:139`, `src/browser/host.ts:109`), panel names (`src/browser/toolbar.ts:43`) and source names (`src/browser/config.ts:48`).
- `instanceof` checks (`src/browser/assembly.ts:18`, `src/browser/config.ts:80`) compare class identity, which minify keeps. The `d24b2d3` dist holds no `eval(` and no `new Function`, so `scripts/check-packages.mjs:96` passes.

Tests (full `npx vitest run` at `d24b2d3`: 4 of 3,293 fail, all 4 in `tests/split-packages.test.ts`; all 3,293 pass at `fb91ba6`). The spec chose the 4 new probe literals (my call):

| Test | Assertion | Probes today | Probe after |
|---|---|---|---|
| `:51` ESM files | `:58` | `/[ ,]GenomeBrowser=class\{constructor\(el,config\b/` in any ESM file | `index.js` matches `/export\{[^}]*\bas GenomeBrowser\b/` |
| `:73` mods parser | `:76` absent, `:78` present | `parseMods`, `readCalls` | `MM does not follow the SAMtags form` (`src/browser/data/mods.ts:37`, in `readCalls`) and `noML:0` (`:79`, in `parseMods`) |
| `:84` name index | `:86` absent, `:88` present | `NameIndex`, `parseIdx`, `startBlock` | `its .idx file is larger than 16 MiB` (`src/browser/names-index.ts:65`, `NameIndex`) and `this reader opens version` (`:33`, `parseIdx`) |
| `:90` lazy panels | `:96` present | `listView` in `selector-*.js` | `tracks match` (`src/browser/folders.ts:59`, in `listView`) |
| new, beside `tests/genome-browser.spec.ts:700` | worker on | none | the dist worker draws the BED track; one lazy panel opens (my call) |

- The absent checks at `:76` and `:86` pass under minify only because the names exist nowhere in `dist`. They move to the literals too (my call).
- Each literal sits in `host-*.js` and `browser-worker.js` (`tracks match`: in `selector-*.js`) and in 0 files of the 5 entry closures. Probe run at `d24b2d3` (`probe-lits.mjs`).
- `parseMods` holds no string; `noML:0` is a property key, which esbuild keeps. `startBlock` holds no string and loses its own probe (my call).
- The title at `:51` drops "keep their names" and says the exports keep their names (my call). `:59` passes: `react.js` starts with `"use client";`.
- `tests/docs-genome-browser.test.ts:633` (3e size rows) checks `toBe(budget[e])` at `:639`. 10 rows fail once they drop. It keeps only "each recorded row is at most its cap", as the 3d prep did for 3b and 3c (my call).
- `:448` (3b), `:482` (3c), `:489` (prep for 3d) and `:529` (3d) compare recorded rows with caps only and pass unchanged. The `:108` floors (`formats.js` 22,528, worker 32,768) pass with 23,552 and 37,888, and `tests/package-tools.test.ts:37` keeps the caps.
- A new test reads `### Prep for 3f size rows`. Each row equals the live `size-budget.json` and is at least its size. Each sits within 1 KiB of its size, except `style.css` and the global. Each capped row is at most its cap, and the file keeps 16 keys (my call).
- The section goes after `### Release 3e gates` (`docs/performance.md:341`). The 3d and 3e describes (`:511`, `:558`) slice to the next `## `, take the first matching row and hold no negative check on it.
- The full run fails in 1 of 173 files, `split-packages`. Every other file that reads `dist` passes. The log (`vt-minify-spec.log`) comes from the `alignment-kit-r3f-lever2` worktree, whose clean head is `d24b2d3`.

Docs:

- `docs/performance.md`: a `### Prep for 3f size rows` section with the table above and the saving against `fb91ba6`. The 3e sentence at `:365` says the test checks each row against `size-budget.json`; it moves to the past tense (my call). The 2c record at `:213` stays as history (my call).
- `CHANGELOG.md:64` under `## Unreleased`, `### Changed` (`:62`) says "names stay readable". It becomes one line on full minify, the short names and the measured saving (my call). `:505` allows exactly one `### Changed`.
- `docs/reference/genome-browser.md` says nothing on names or minify today. One sentence goes after the `## Entries` table (my call). It says the ESM files ship minified with short local names. Exports, methods and `<msa-browser>` keep their names.
- Source maps stay off (`scripts/build-packages.mjs:62`), since a map would name `../../src` paths absent from the tarball.
- `CLAUDE.md` names no `ws` option (`:51` says only "ships no source maps"): no change (my call).

## Constraints

- Branch `feat/genome-browser-r3f-prep` from master at `1f216c6`, one PR (my call). #72 merged at `0a9c742` and #73 at `1f216c6` on 2026-12-27. Every byte figure counts from `fb91ba6`.
- `git diff --quiet fb91ba6 1f216c6 -- src scripts packages tests` passes. Master adds only the 3e spec and plan to that tree, so the rows hold at the base. If master moves before the branch is cut, the rows are measured again (my call).
- No file under `src/` changes, so the genome-canvas `genome-worker.js` keeps its size. No new parser, so the similarity screen does not run.
- No menu row, token, key, live text or `Msg` changes. The UI spec (overview:157) and `src/browser/msgs.ts` stay as they are.
- Caps stay: 5 entries 95,232 each, worker 41,984, global 204,800, `style.css` 14,336. Report lines stay at 94,208 and 40,960.

## Acceptance gates

At the branch head, under Node 22.14.0, the r2c gates plus this PR's own (overview:162; r2c spec :170 to :175):

- `npm test`, `npm run check`, `npm run check:quality`, and `npm run test:coverage` at 90 / 85 / 90 / 95 (statements, branches, functions, lines; `vitest.config.ts:4`).
- `npm run test:browser`: Chromium all pass, WebKit all pass or the RR-8 timeout only.
- `npm run benchmark:genome-browser`: 34 of 34, the 34 `gate(` calls of `scripts/genome-browser-benchmark.mjs:395` to `:438`.
- `npm run check:size`, `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`, and `tests/fixtures/browser/one-region.json` unchanged.
- No minify-only gate run exists. `g2/gates-minify.log` is commit `7515612`, minify plus the prototype: 33 of 34, `arcs8` at 16.6 ms.
- The benchmark drives `dist/genome-browser.global.js` (`scripts/genome-browser-benchmark.mjs:1`, `:372`). That file is byte-identical to `fb91ba6`, so the run checks the machine. The run rewrites `docs/genome-browser-benchmark-results.json`, which the PR does not commit (my call).
- A gate failure on the prep head goes to the maintainer (my call). This PR does not fix it.
- No gate draws through the minified `browser-worker.js` in a browser. The 2 dist specs at `tests/genome-browser.spec.ts:700` and `:707` boot `dist/index.js` with `worker:false` (`:697`). `check:package` runs its consumers and the global in jsdom with `worker:false` (`scripts/check-packages.mjs:44`, `:131`). The worker spec at `:661` runs the dev server, which serves `src`. The benchmark drives the global, whose inlined worker already runs `minify:true` and does not change.
- A new Playwright case beside `:700` closes that gap (my call). It boots `dist/index.js` with the worker on, under `script-src 'self'; worker-src 'self'`. It waits for a worker whose URL holds `browser-worker`, for the BED track to draw, and for 0 `error` events. Then it opens one lazy panel. It passes in Chromium and WebKit.
- `check:package` and the specs at `:700` and `:707` load the minified ESM. Their logs (`cp-minify-only.log`, `pw-minify-only.log`) carry no commit stamp. The minify-only build is inferred to be `d24b2d3` from the log names. There `check:package` passes and the 2 specs pass 4 of 4 in Chromium and WebKit.

## Estimates

- At the PR head: `element.js` 85,640 (-4,732), `index.js` 84,386, `browser-worker.js` 37,127, `formats.js` 22,714, `jbrowse.js` 7,099. The global, `cli.js` and `style.css` stay.
- With the 3f prototype: `element.js` 87,786, worker 37,325, `host-*.js` 15,252 (`lever2-minify-proto.json`).
- 3f forecast on `element.js`, L / M / H: 88,194 / 89,263 / 90,451 (guess). 3g: 88,492 / 89,685 / 91,011 (guess).
- Diff: about 65 lines in 7 files (guess). Tasks: 3 (guess): the build line and comment; the tests; the rows and docs.

## Left to the builder

- The text of the comment at `scripts/build-packages.mjs:63`, and whether `ws` keeps its name.
- A better literal for any probe, if it stays out of the 5 entry closures.
- The CHANGELOG wording and the reference-page sentence, in the house style.
