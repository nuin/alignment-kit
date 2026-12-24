# Genome browser prep for 3d: panels on first use and the name-index move

A short design: a small change, so no builder check. The 3d spec (`2026-12-23-genome-browser-r3d-sv-arcs-design.md`, Maintainer answers, item 1) holds the measured figures and the 8 options.

## Intent

The prep PR moves four panels out of the first load of `@nuin/genome-browser` and moves the host-only name-index code out of the main closure. It frees about 9,642 gzip bytes of `element.js` before 3d, so 3d to 3g build under the 95,232 cap. The first frame stays the same: every track draws as on `1fe36e2`.

## Decisions (user)

- 2026-12-23, option O6: the selector with folders, the track menu, the dialogs and the detail panel load behind `import()`. The host-only name-index code moves out of the main closure. This PR comes before 3d.
- 2026-12-23: further levers are decided by the maintainer when a measured release passes 94,208. None is approved in advance, and options C (full minify) and D (cap 102,400) stay open.
- 2026-12-23: lazy chunks get one size row each, matched by glob, without a cap.
- 2026-12-23: the worker cap is decided at the 3e spec.
- 2026-12-24, "Reload to retry": a failed panel load stays failed until the page reloads. The `panelLoad` message says to reload, and each later click emits the same error again, so a click is never silent. Chromium 145 and WebKit 26 keep a failed `import()` of a URL in the module map: a second `import()` of it sends no request and rejects (probe of 2026-12-24), so a retry on the next click cannot work. This replaces "the next click retries" of the approval above.
- Standing: zero runtime dependencies, no fetch target beyond the caller's URLs, Node 22.14.0 for all gates.
- 2026-12-23: "yes": this short design is approved, with the small-change size, no builder check, load on first open without a preload, the `panelLoad` error event with a retry on the next click (retry replaced on 2026-12-24, see the line above), and glob rows that count the chunk file alone.

Every other choice below is marked "(my call)".

## Approaches

The user picked O6 among O1 to O8 (3d spec, item 1). Inside O6, two ways to load a panel:

| Way | First click | Bytes on every page | Pick |
|---|---|---|---|
| Load on first open, one cached promise per module | Waits one chunk fetch of 3,442 to 5,303 gzip bytes; the menu and the dialogs also fetch the 518-byte `seg` chunk | none until a click | yes (my call) |
| Preload all 4 chunks at idle after the first draw | No wait once loaded | about 17,069 gzip on every page | no |

Preloading fetches the 17,069 bytes on every page and adds idle-callback code to the entry. Load on first open matches the prototype commits `ce64518`, `f2763ba`, `6e8309b` and `e384f29` on `scratch/r3d-lazy`.

## Design

Modules and what moves:

| Module | Today | After | Prototype | Saving, single build |
|---|---|---|---|---:|
| `src/browser/selector.ts` (with `folders.ts`) | static in `browser.ts:31` | `import('./selector')` in `tracksPanel` | `ce64518` | 3,820 |
| `src/browser/menu.ts` | static in `browser.ts:24` | `import('./menu')` in `menu()`; `seg` moves to new `src/browser/seg.ts`, which `dialogs.ts` imports | `e384f29` | 1,808 |
| `src/browser/dialogs.ts` | static in `browser.ts:13`, `toolbar.ts:1` | `import('./dialogs')` at export, share, highlight and the keys sheet | `f2763ba` | 2,270 with detail |
| `src/browser/detail.ts` | static in `browser.ts:12` | `import('./detail')` in `showDetail` | `6e8309b` | with dialogs |
| `NameIndex`, `parseIdx`, `parseLine`, `cmpKey`, `formatLine` | `src/browser/names.ts` | new `src/browser/names-index.ts`, imported by `host.ts` and `src/browser-cli/names-write.ts`; no `import()` | `b228051` | 1,744 |

Load rule (my call):

- One helper, `once(f)`, keeps one promise per module. A double click starts one load.
- A rejected load keeps its promise, so `once` never calls the loader again (user decision 2026-12-24). Each later click emits the same error again; a reload of the page is the retry.
- On rejection the browser emits one `error` event, `err('http', panelLoad(name, cause))`, and writes its `what` to the live region. `panelLoad` is a new `Msg` in `msg.ts` and `msgs.ts`: "<Panel> could not load: <cause>. Check the connection to the server that serves the package files, then reload the page and open it again."
- The failure shows through `refuse` (`browser.ts:303`): the live region, which is visually hidden, and the toolbar status line, which a sighted user sees for 6 s. Its text is `<what>. Reload the page to try again.` (my call, 2026-12-24).
- When the detail chunk fails, `select` still fires once `worker.detail` resolves and the open is current; the panel stays closed (my call, 2026-12-24). A failed chunk then stops no `select` event.
- A late load does nothing when the browser is destroyed (`dead`), when the panel is already open, or when the selection moved on (`dseq` changed).
- The detail panel starts `worker.detail` at the click, in parallel with its chunk. The `select` event fires once both arrive, so the first detail waits for the slower of the two.
- `showDetail` (private, `browser.ts:740`) returns a Promise. No public method, option or event signature changes.
- Focus: Enter on a track moves focus to the detail panel once its chunk arrives. Esc before that cancels the open.

Fetches: a chunk loads from the folder the entry file came from, a CDN included, as `host-*.js` does today (`worker-client.ts:42`). The first open of the menu or of a dialog fetches 2 files: the panel chunk and the chunk that holds `seg.ts` (518 gzip on the prototype), which only those two chunks import. No caller data goes with it, and no new fetch target appears. `genome-browser.global.js` inlines every `import()`, so the global build makes no chunk fetch.

Build and size rows:

- The 5 entries already build with `splitting: true` (`scripts/build-packages.mjs:65`). The build needs no change.
- `sizeRows` in `scripts/package-tools.mjs` accepts a budget key with one `*` (my call). It matches exactly one file in `dist/`, else the check fails with the key and the match count.
- A glob row counts the matched file plus each file of its static closure that no non-glob row's closure holds (my call, 2026-12-23, after measurement; it refines the approved "file alone" rule). A chunk imports the shared `chunk-*.js` files statically, so its whole closure would repeat most of the entry: on the all-7 build of `scratch/r3d-lazy`, `selector-*.js` is 5,338 alone and 20,795 with its closure; `dialogs-*.js` 3,497 and 42,228. The file alone misses one file on the click-only build: the `seg.ts` chunk (518 gzip), which only `menu-*.js` and `dialogs-*.js` import, sits in no entry closure and so in no row. With the refined rule each glob row is the bytes the first open of that panel fetches. The `host-*.js` closure holds a 16,078-byte chunk that `formats.js` also holds, so the `formats.js` row counts it and the `host-*.js` row does not.
- New rows in `packages/genome-browser/size-budget.json`: `selector-*.js`, `menu-*.js`, `dialogs-*.js`, `detail-*.js`, each at the next KiB above its measured size, with no entry in `size-caps.json`. On the prototype: selector 5,303, menu 4,632 + 518, dialogs 3,442 + 518, detail 3,548.
- Rows of the 5 entries drop to the next KiB above their measured size. Caps stay as they are.
- The `host-*.js` chunk grows 1,929 with the name-index code (12,754 on `1fe36e2`, 14,683 on the prototype). It gets a glob row too (my call).
- `formats.js` grows 304 on the prototype with no source change: a shared chunk boundary moved (`1fe36e2`: 164 + 5,570 + 16,065; prototype: 179 + 2,355 + 3,491 + 16,078). It has no cap, and its row of 22,528 holds 22,103.

Tests (measured on `scratch/r3d-click`, 1fe36e2 plus the 5 prototype commits, 2026-12-23):

- `npx vitest run`: 72 of 3,006 tests fail; all 72 pass on `1fe36e2`.
- 23 fail on imports of the moved names (`parseIdx`, `NameIndex`, `parseLine`, `cmpKey`, `formatLine`, `startBlock`): `names` 13, `browser-names` 7, `browser-final-fixes` 1, `cli-help` 1, `formats-fuzz` 1. They import from `names-index.ts` after the move. `npm run check` reports 15 type errors, all in these 4 test files.
- 49 assume a panel opens in the same tick as the click. By the prototype step that first breaks them: selector 7, dialogs 28, detail 11, menu 3. Files: `browser-session` 18, `browser-regions` 11, `browser-view` 5, `browser-highlights` 4, `browser-names` 3, `browser-ui` 2, `browser-junctions` 2, `names` 1, `browser-folders` 1, `browser-frames` 1, `browser-reads` 1.
- A shared helper in `tests/` awaits the pending load (my call). `await vi.dynamicImportSettled()` (Vitest 4.1.12) after the click makes the 3 `Copy link` tests of `browser-session` pass, including the one under `vi.useFakeTimers({toFake:['setTimeout']})`. The detail panel also waits for `worker.detail`, so its helper may need one more settle. Each changed test awaits the helper and keeps its assertions.
- Playwright (`genome-browser.spec.ts`, `genome-browser-mods.spec.ts`, `package.spec.ts`, Chromium and WebKit): 144 of 146 pass. `genome-browser.spec.ts:333` fails in both: line 339 reads `isVisible()` on the menu right after the click, then clicks the label under the menu's scrim. It waits for the menu before that check.
- `scripts/genome-browser-benchmark.mjs:154` clicks `Tracks` and reads the dialog in the same tick. The benchmark drives the global build, where the selector's `import()` is an already resolved promise with no fetch. The step waits for the dialog and still times from the click to the forced layout; the 100 ms gate stays.
- New cases: a double click loads once; a rejected load emits `panelLoad`, and the next click emits it again with no new load; a stale detail open does nothing; `destroy()` during a load opens nothing.
- `tests/docs-genome-browser.test.ts:421` (3b) and `:453` (3c) compare their recorded rows with the live `size-budget.json`. After this PR they check only that each recorded row is at most its cap.
- A new test reads `### Prep for 3d size rows`: each recorded row equals the live `size-budget.json` row, and each entry row is at most its cap.
- `tests/package-tools.test.ts` gains the glob cases: one match counts the file and its closure files that no other row holds; 0 or 2 matches fail. `tests/package-entries.test.ts:74-76` and `:147` pin no key list, so the new keys pass.
- `tests/split-packages.test.ts:73-78` and `tests/package-entries.test.ts:79-85` pass with every split on the prototype.

Docs:

- `docs/reference/genome-browser.md`: the 4 panels load on first open, with one fetch from the folder of the entry file.
- `docs/performance.md`: a `### Prep for 3d size rows` section with the measured rows, the chunk rows and the saving against `1fe36e2`.
- `CHANGELOG.md` under `## Unreleased`; `CLAUDE.md`: the name index format lives in `names.ts` and `names-index.ts`.

## Constraints

- Branch `feat/genome-browser-r3d-prep` from master, one PR (my call). Master `b1363d3` adds only docs to `1fe36e2`, so every byte figure here counts from `1fe36e2`.
- `src/genome/` is not edited; genome-canvas `genome-worker.js` stays at 11,565.
- No new parser, so the similarity screen does not run for this PR.
- `index.js`, `react.js`, `svelte.js`, `vue.js` and `element.js` each at most 95,232; `browser-worker.js` at most 41,984.

## Acceptance gates

At the branch head, under Node 22.14.0: `npm test`, `npm run check`, `npm run check:quality`, `npm run test:coverage` at 90 / 85 / 90 / 95, `npm run test:browser` (Chromium all pass, WebKit all pass or RR-8 only), `npm run benchmark:genome-browser` 29 of 29, `npm run check:size`, `npm run check:package`, `npm run build:demo`, and `one-region.json` unchanged.

## Estimates

- Measured on the prototype, against `1fe36e2`: `element.js` 79,926 (down 12,191), `index.js` 78,541, `react.js` 79,610, `svelte.js` 79,410, `vue.js` 79,755. The sum of single builds said 9,642; moving the 4 panels together frees more.
- `element.js` after this PR: about 80,200, with about 240 for `once`, `panelLoad` and the guards. Its row would drop from 92,160 to 80,896.
- `browser-worker.js`: 36,501 on the prototype, unchanged within 50 bytes.
- `genome-browser.global.js`: 148,747 on the prototype (up 1,671), under 204,800.
- Tasks: about 5 (opinion): the name-index move; `once`, `panelLoad` and the glob rows; selector and menu; dialogs and detail; size rows and docs.

## Left to the builder

- The exact `panelLoad` text, in the 3-part style.
- The name of the test helper and which unattributed failing tests need it.
- Whether `folders.ts` stays inside the selector chunk or splits off, by measured bytes.
