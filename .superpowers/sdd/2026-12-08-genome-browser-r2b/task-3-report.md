# Task 3 report: ideogram drawing, band tokens and export

Status: DONE_WITH_CONCERNS. BASE `e96a366`, HEAD `da91876`, 1 commit: `Draw the cytoband ideogram in the overview row and in exports, with 3 band tokens`.

## Built

- `src/browser/draw/ruler.ts`: `drawRuler` options gain `cyto?:Cyto`. A private `ideo` draws the body (x 8 to W-8, y 5 to 12) before the highlight marks.
  - Body: a rounded path of radius 3.5, fill `c.bg`, 1 px `c.lineStrong` stroke. 2 arms when a `p` `acen` row has an `acen` row after it; the arms split at the end of the last such `p` row.
  - `gposN`: rect in `c.band` at alpha 0.25, 0.33, 0.5, 0.66, 0.75, 1. `gvar`: rect in `c.bandVar`. `stalk`: 3 px bar at y 7 in `c.bandVar`. Paired `acen`: 2 triangles in `c.bandAcen` that meet at (centromere, 8.5). An `acen` row with no pair: rect in `c.bandAcen`. `gneg` draws no rect; the body fill is its color.
  - Merge: bands join a run until it is 1 px wide, and the run takes its darkest stain. `gvar` ranks with `gpos50`; the first of the 2 in a run stays. A change to or from `acen` or `stalk`, and a gap of 1 px, end a run.
  - Lens with `cyto`: the 1.5 px `c.selection` outline, no `c.bg` fill, no 0.35 bar, no gray bar. The path repeats its first point, because `CanvasPainter.path` and `SvgPainter.path` close a path only when it has a fill.
  - Without `cyto`, or with `contigLength` 0, the call list equals 0.7.0.
- `src/browser/colors.ts`: `Colors.band`, `bandAcen`, `bandVar`, read from `--ak-band`, `--ak-band-acen`, `--ak-band-var`; `LIGHT` holds `#44566b`, `#b4566c`, `#8b97a6`.
- `src/browser/style.css`: the 3 tokens after the codon line of the light, dark and auto groups. `src/tokens.json` unchanged.
- `src/browser/browser.ts`: `paint` and `figure` pass `this.asm.cyto.get(v.contig)` (P11 names).
- `src/browser/export.ts`: `Figure.cyto?:Cyto`, passed to `drawRuler` in `paintFigure`.
- Docs: `2026-12-06-genome-browser-ui.md` (3 token rows with contrast, 3 CSS groups, `Colors` interface and table row) and `2026-12-06-genome-browser-ui-tokens.md` (3 rows after `--ak-highlight`). `2026-12-06-genome-browser-ui.html` has no codon tokens, so it is not kept in step and stays as it is.
- `packages/genome-browser/size-budget.json`: `element.js` 84,992 to 86,016.

Contrast on `--ak-bg`, by the formula of `tests/docs-genome-browser.test.ts`: `--ak-band` 7.53 light, 10.30 dark; `--ak-band-acen` 4.68, 6.21; `--ak-band-var` 2.97, 3.61. The spec asks 3:1 of `gpos100` and `acen` only.

## TDD evidence

RED, tests written first and run against the BASE source (`git stash push -- src`):

```
PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-draw.test.ts tests/browser-frames.test.ts tests/formats-fuzz.test.ts tests/browser-cytobands.test.ts
 Test Files  4 failed (4)
      Tests  14 failed | 117 passed (131)
 × draws the body in 2 rounded arms ...   AssertionError: expected [] to deeply equal [ { k: 'path', …(5) }, …(1) ]
 × readColors falls back to the light values of the stylesheet   expected [ undefined, undefined, undefined ] to deeply equal [ '#44566b', '#b4566c', '#8b97a6' ]
 × paint draws the bands of the contig in view ...   expected [ '#bfd0e0', '#2463a6' ] to include '#44566b'
 × exportSvg holds the body, the band rects ...   expected -1 to be greater than 1341
 × fuzz ... cytoBand.txt   Error: the plain bar draws without bands only
```

GREEN, same 4 files plus `browser-highlights`, `tokens`, `docs-genome-browser`, `package-entries`:

```
 Test Files  8 passed (8)
      Tests  228 passed (228)
```

New tests: 10 in `describe('ruler: ideogram')` of `tests/browser-draw.test.ts`, 4 in `describe('ideogram: tokens')` of `tests/browser-frames.test.ts`, 2 in `describe('ideogram in the view and in exports')` of `tests/browser-cytobands.test.ts` (one covers `paint` through the canvas `fillRect` fills, one `exportSvg`), and the cytoBand fuzz case now draws every contig of each of the 200 mutations plus the plain bar. The pinned tests at `browser-draw.test.ts` (ruler block) and `browser-highlights.test.ts:288` are unchanged and pass.

## Full suite and checks

- `npm test`, run twice at a machine load average of 180 to 260: run 2 gave 2,479 passed, 11 failed of 2,490. All 11 are the 5 s test limit (`Test timed out in 5000ms`) at load 180+, in 8 test files: `browser-worker`, `cli-input`, `figure-export` (the msa-canvas `src/export.ts`, which this task does not edit; `src/browser/export.ts` is covered by `browser-cytobands` and passed), `genome-fixtures`, `synteny-fixtures`, `synteny-prep`, `thresholds-sort`, `variants-viewer`. Those 8 files rerun with `--no-file-parallelism`: 153 passed, 0 failed. Every one of the 2,490 tests passed at least once on the final tree.
- `npm run check`: exit 0, 826 files, 0 errors.
- `npm run check:quality`: exit 0.
- `npm run sync:tokens -- --check`: exit 0.
- `git diff --stat master -- src/genome/bgzf.ts src/genome/tabix.ts src/genome/contigs.ts src/genome/source.ts src/tokens.json src/style.css`: empty.
- Playwright not run; the brief names no browser spec.

## Sizes (Node 22.14.0, gzip bytes)

| Row | BASE | Now | Ceiling | Budget row |
|---|---|---|---|---|
| index.js | 83,122 | 83,738 (+616) | 83,523 | 83,968 |
| react.js | 84,181 | 84,794 | | 84,992 |
| svelte.js | 83,997 | 84,611 | | 84,992 |
| vue.js | 84,377 | 84,991 | | 84,992 |
| element.js | 84,629 | 85,242 (+613) | 85,030 | 86,016 (raised) |
| genome-browser.global.js | 118,495 | 118,997 | | 204,800 |
| style.css | 5,979 | 6,028 | 14,336 | 14,336 |
| browser-worker.js | 39,076 | 39,076 | | 39,936 |

`check-size.mjs` exits 0 after the raise. The msa-canvas, genome-canvas and synteny-canvas `style.css` rows print 8.0, 2.8 and 2.6 kB before and after; their source, `src/style.css`, has no diff.

## Self-review

- Brief items covered: every Step 1 assertion has a test. Names follow P11 (`Assembly.cyto`). No new export beyond `Figure.cyto` and the 3 `Colors` fields; `ideo`, `RANK` and `ALPHA` are private.
- The fuzz draw uses a contig length of 40,000 for every contig, so mutated rows past it exercise the clamp.
- `asm.cyto` is set in `createBrowser` before the `GenomeBrowser` constructor, so the first paint has the bands.

## Concerns

1. Size ceiling. `index.js` is 215 bytes over its cumulative ceiling and `element.js` 212 over, both 8,966 or more under the 94,208 cap. The task grew `index.js` by 616 against a share of 700. The base was 299 over the Task 2 ceilings. No trim was built. The emitted `RANK`, `ALPHA` and `ideo` block is 1,239 bytes of text with comments stripped and 649 bytes gzip on its own, so a 215-byte cut is a third of it.
2. `vue.js` is 1 byte under its 84,992 row. The next task that grows bytes must raise it.
3. Merge rule darkens narrow columns. The rule is the brief's: a run still under 1 px takes the next band whole. A seeded 63-band contig (alternating `gneg` and `gpos`, bands 1 to 8 Mb, 43% of bp `gpos`) draws `gpos` on 67% of the body at W 100 (84 px body, 23 of 63 bands under 1 px), 43% at W 300 and 43% at W 1000. `tests/browser-draw.test.ts` pins the extreme case: 0.8 px of `gpos` before 982.8 px of `gneg` draws 983.6 px dark. Fix if wanted: end a pending run before a band that is 1 px wide on its own (one more term in the `out()` condition in `ideo`); the rect count can then pass W-16 unless the short run is padded to 1 px.
4. Rect bound. `acen` and `stalk` end a run, so a file that alternates sub-pixel `stalk` and `gpos` rows draws one rect per row. Shade-only files keep the bound: 20,000 bands gave at most 984 rects.
5. Square corners. `Painter.clip` is rect only, so a stained band at an arm end draws up to 1 px past the 3.5 px rounded corner. Bands draw over the inner half of the outline.
6. Centromere rule reading. The pinch needs an `acen` row whose name starts with `p` followed by an `acen` row. A file whose `acen` rows have other names (second test case) draws one body with `acen` rects.
7. Full `npm test` had 11 load timeouts (above); no clean single full run was possible at load 180+.

## Fix round 1

F3 fixed. `tests/browser-frames.test.ts` now declares `lum`, `ratio`, `css`, `dark`, `auto` and `get` once at file scope, above `describe('frames: tokens')`. Both token describes use them. The `ideogram: tokens` describe keeps only `T`. The file lost 9 lines and gained 5. No assertion changed and no `src/` file changed.

Covering tests: the 1 test in `frames: tokens` and the 4 tests in `ideogram: tokens`.

| Command | Output |
|---|---|
| `npx vitest run tests/browser-frames.test.ts` | 1 file passed, 30 tests passed |
| `npm test` | 153 files passed, 2490 tests passed, 13.97 s, no timeout |
| `npm run check` | `tsc --noEmit` clean; svelte-check 826 files, 0 errors, 0 warnings |
