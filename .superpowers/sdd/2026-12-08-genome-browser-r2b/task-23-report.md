# Task 23 report: Wave 2 rulings fix

Status: DONE_WITH_CONCERNS. All 6 items are fixed and tested in 4 commits on `feat/genome-browser-r2b`.

## State found at the start of this run

The 4 commits were already on the branch when this run started (`git rev-parse HEAD` gave `daab340`, working tree clean). No report file existed. This run changed no source file. It read the whole diff `b44ebaf..daab340` against the brief, reproduced RED and GREEN, ran every gate and wrote this report.

- Task base (the HEAD the brief names): `b44ebaf`
- HEAD at the start of this run and at its end: `daab340`

## Commits

| Commit | Items | Subject |
|---|---|---|
| `cecc60f` | 4 | Give a JBrowse cytoband location that cannot load the skip reason of its kind |
| `e793270` | 5, 6 | Drop a bad groupContig from a track, leave it out of a 1-region state and clear it with the grouping |
| `2f031dd` | 3 | Merge sub-pixel cytobands with each other, 1 px wide at least, and keep the stain of a wide band |
| `daab340` | 1, 2 | Start the browser without waiting for the cytoband file, and read an empty cytobands string as no file |

## What each item does

1. `createBrowser` passes the cytoband promise to the constructor as `Boot.cyto` and returns after `Assembly.load`. The constructor attaches one `then`: on text it parses, sets `asm.cyto`, calls `contigCell()` and `refresh()`; a failed read or a skipped-rows warning is 1 `error` event with `trackId` `cytobands`. A destroyed browser gets neither bands nor the event.
2. `config.assembly?.cytobands||undefined` in `createBrowser`: an empty string starts no read and leaves the ID `cytobands` free for a track.
3. `ideo` in `src/browser/draw/ruler.ts`: bands under 1 px merge only with each other. The run takes the darkest stain (`RANK`: `stalk` with `gvar` and `gpos50`, `acen` with `gpos100`, first of a tie stays) and draws as a plain 7 px rect, 1 px wide at least. A band of 1 px or more draws in its own stain from the end of the run before it. The `acen` pair draws triangles only when each row is 1 px or more.
4. `src/browser/jbrowse.ts`: `sk('cytobands',l?l.skip:'cytobands')`.
5. `src/browser/track-view.ts`: `if(o.group===undefined||!okContig(o.groupContig))delete o.groupContig;` after the tag-grouping line, so a dropped `group` drops it too.
6. `getState` skips `groupContig` when `panes.length` is 1. The 3 sites that end a grouping (contig change in `setView`, `setOptions`, the tag grouping in `TrackView`) delete it. The fetch job options no longer carry it.

## TDD evidence

RED, reproduced in this run. The tree of `daab340` with `src/` of `b44ebaf`, exported with `git archive` into a plain scratch folder (`/private/tmp/claude-501/s/026544501759/scratchpad/red-export`):

```
npx vitest run tests/browser-cytobands.test.ts tests/browser-draw.test.ts tests/browser-session.test.ts tests/jbrowse-import.test.ts
 Test Files  4 failed (4)
      Tests  12 failed | 208 passed (220)
```

The 12 failures, by item:

- Item 1 (3 tests): `Error: createBrowser waits for the cytoband file` for the host that never answers, the file that arrives late and the file that fails late.
- Item 2: `an empty cytobands string is no file`: `expected [ …(1) ] to deeply equal []` (1 error event from the fetch of the page URL).
- Item 3 (5 tests): `expected [ [ 8, 984, 1 ] ] to deeply equal [ [ 8, 1, 1 ] ]`; `stalk: expected 20000 to be less than or equal to 984`; the rank merge gave `[#44566b,1,5,0.4]` plus a second rect where 1 rect of 1.2 px is expected; the 1 px gap test gave a 0.4 px rect; the sub-pixel `acen` pair drew triangles.
- Item 4: the `localPath` cytoband location gave `SKIP.cytobands` where the sequence location gives `SKIP.LocalPathLocation`.
- Item 5: `0: expected true to be false` (`groupContig: 5` stayed in `tv.options`).
- Item 6: `expected '{"v":1,"locus":"chr1:101-600","tracks…' not to contain 'groupContig'`.

GREEN, same command in the feat worktree at `daab340`:

```
 Test Files  4 passed (4)
      Tests  220 passed (220)
```

## Gates (Node 22.14.0, at `daab340`)

- `npm test`: 153 files passed, 2,527 tests passed, 0 failed. The run prints 1 jsdom line, `Error: Not implemented: navigation (except hash changes)`. The 4 focused files do not print it, so it comes from a file this task did not touch.
- `npm run check`: `tsc --noEmit` clean; svelte-check 826 files, 0 errors, 0 warnings.
- `npm run check:quality`: 0 errors, 53 warnings.
- `npm run build` then `scripts/check-size.mjs`: "All 57 entries are within their gzip budgets."
- `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts`: prints nothing.

## Sizes (gzip bytes, Node 22.14.0)

| Entry | Before task | Now | Row | User cap |
|---|---|---|---|---|
| index.js | 84,475 | 84,761 | 84,992 | 94,208 |
| react.js | | 85,818 | 86,016 | 94,208 |
| svelte.js | | 85,635 | 86,016 | 94,208 |
| vue.js | | 86,016 | 86,016 | 94,208 |
| element.js | 85,985 | 86,269 | 87,040 (raised from 86,016) | 94,208 |
| browser-worker.js | | 39,221 | 39,936 | 41,984 |
| jbrowse.js | 5,637 | 5,643 | 6,144 | |
| cli.js | 26,679 | 26,687 | 27,648 | |
| genome-browser.global.js | | 119,830 | 204,800 | 204,800 |
| style.css | | 6,062 | 14,336 | 14,336 |

The task has no share. It adds 286 bytes to `index.js` and 284 to `element.js`. The plan's cumulative ceiling after Task 8 is 84,373 / 85,880, so `index.js` is 388 over and `element.js` 389 over; 102 and 105 of those bytes were there before this task. The commit body of `daab340` gives the sizes and names the raised row.

## Files changed (`b44ebaf..daab340`, 9 files, +138 -38)

- `src/browser/browser.ts`
- `src/browser/draw/ruler.ts`
- `src/browser/jbrowse.ts`
- `src/browser/track-view.ts`
- `packages/genome-browser/size-budget.json`
- `tests/browser-cytobands.test.ts`
- `tests/browser-draw.test.ts`
- `tests/browser-session.test.ts`
- `tests/jbrowse-import.test.ts`

## Self-review

- Every brief item has a test that fails on the old source and passes on the new.
- Item 3 tests cover all 3 named cases: 0.8 px `gpos100` beside `gneg` (at least 981 px left as `gneg`), 20,000 alternating `stalk` and `gpos50` rows in the recording painter, `CanvasPainter` and `SvgPainter`, and a shade-only 20,000-row file. The old pins of 983.6 and 984 are gone.
- Item 1 redraws through `refresh()`, which draws every pane; the browser has 1 pane until Task 9.
- No new export, no new dependency, no new `Msg`. Commit messages name no AI and use no dashes.
- The `mk` helper of `tests/browser-cytobands.test.ts` now waits for the read to end, with a 30 s `waitFor` ceiling; the existing error tests pass unchanged in their assertions.

## Concerns

1. Item 3 departs from the brief in one case, for the spec's bound of W rects. A band of 1 to 2 px that follows a padded sub-pixel run keeps less than 1 px, and that rest starts the next run, so the band can lose its stain. A band of 2 px or more gives up at most 1 px, as the brief says. Without this rule, alternating 1.01 px and 0.01 px bands would draw about 2 rects per px. The commit body of `2f031dd` states it.
2. `vue.js` is 86,016 bytes against a row of 86,016: 0 bytes of headroom. Task 9 raises that row with its first byte.
3. `index.js` and `element.js` sit 388 and 389 bytes above the plan's ceiling after Task 8, so the serial ceilings of Tasks 9 to 19 are short by that amount. `element.js` at the plan's end would be 93,419 of 94,208.
4. RED was reproduced after the fact from the committed tests and the old source. The original failing runs of the 4 commits were not recorded.

## Checks after the first draft of this report

- A cytoband read that settles before the caller subscribes is held: `emit` pushes an `error` into `early` (`browser.ts:134`) and the `setTimeout(...,0)` at `browser.ts:115` emits it. The existing 404, bad-row and `File` tests pass through that path.
- No Playwright spec names the cytobands or the ideogram (`grep -li "cytoband\|ideogram" tests/*.spec.ts` prints nothing), so no browser run was needed.
- `docs/reference` holds 3 cytoband lines, all on the JBrowse import. None says start-up waits for the file or describes the merge rule.
- `git status --short` is empty and HEAD is `daab340` after every gate.

## Fix round 1

HEAD before: `daab340`. HEAD after: `92c5638`. 1 commit, 1 file: `tests/browser-draw.test.ts` (+11 lines). No source change.

### F1 (`src/browser/draw/ruler.ts:13`, item 3 departs from the brief)

The test half is done. The ruling half is open: the finding assigns it to the controller, so `task-23-brief.md` and `ruler.ts` are unchanged.

New test in `describe('ruler: ideogram')`: `a band of 1 to 2 px after a padded run starts the next run with its rest, so a darker sub-pixel band after it gives the stain`. At 1,000 bp per px, body from x 8, rects as `[x, w, alpha]`:

| Rows after 0.4 px of `gpos25` | Rects | What it pins |
|---|---|---|
| 1.5 px `gpos50`, 0.4 px `gpos100`, `gneg` | `[8,1,0.25]`, `[9,1.3,1]` | The departure: the 0.9 px rest of the band draws as `gpos100` |
| 1.5 px `gpos50`, 0.4 px `gpos33`, `gneg` | `[8,1,0.25]`, `[9,1.3,0.5]` | A lighter sub-pixel band leaves the stain of the band |
| 1.5 px `gpos50`, `gneg` | `[8,1,0.25]`, `[9,1,0.5]` | Before a wide band the rest draws 1 px in the stain of the band |
| 2.5 px `gpos50`, 0.4 px `gpos100`, `gneg` | `[8,1,0.25]`, `[9,1.9,0.5]`, `[10.9,1,1]` | A band of 2 px or more keeps its stain and gives up 1 px at most |

The test pins behavior that `2f031dd` already has, so it passed on its first run and no RED run exists.

The departure is forced by the spec bound. The existing test `every rect starts at or after the end of the one before...` draws 974 bands of 1 px and 974 of 0.01 px in turn and holds the count at 984 or under. Under the brief's 2 rules each pair draws 2 rects on 1.01 px, about 1,948 rects on 984 px.

Proposed brief wording for item 3, for the controller: "a band at least 2 px wide keeps its own stain and gives up at most 1 px to a merged run before it; what a padded run leaves of a band of 1 to 2 px, when under 1 px, starts the next run." If the controller rules another merge, the `[9,1.3,1]` row of the new test is the expectation that changes.

### Commands and output (Node 22.14.0)

```
npx vitest run tests/browser-draw.test.ts
 Test Files  1 passed (1)
      Tests  66 passed (66)

npm test
 Test Files  153 passed (153)
      Tests  2528 passed (2528)

npm run check
COMPLETED 826 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS
```

`npm test` went from 2,527 to 2,528 tests. No build or size run: no file under `src/` changed.
