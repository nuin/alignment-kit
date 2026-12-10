# Task 4 report: overview row click, drag, readout and contig cell

Status: DONE_WITH_CONCERNS. BASE `46b90c2e0190114340da3e034bbe99c94c3d7db0`, HEAD `c3a21466e013cab512e93f3942cea4ce59a1ab0f`, branch `feat/genome-browser-r2b`, 1 commit, not pushed.

## Built

- Overview row press and release under 3 px: the view centers on the contig position under the press and keeps its span.
- Overview row drag of 3 px or more: the view zooms to the contig range under it, `(x-8)/(W-16)*L`, clamped to the contig.
- The overview row and the 24 px ruler row share one set of press, move, release and cancel handlers (`for(const el of [ruler,this.ov])`). Shift marks a region on the ruler row only.
- Footer readout over the overview row: `chr1:20,001 q21.31` with a band, `chr1:20,001` without cytobands or where no band lies. Leaving the lane clears it. A touch pointer or a coarse root gives no readout.
- Contig cell: a third span, the band at `Math.floor` of the view center, attached only while `cytoAt` returns a name. Without it the cell has the 2 children of 0.7.0.
- `private ovAt(x,p=this.cur)` in `browser.ts` maps an overview x to a contig position. Names follow P11: `cytoAt`, `Assembly.cyto`.
- `src/browser/style.css`: `[data-contig][data-band] { gap: 0; & > :not(:first-child) { line-height: calc(var(--ak-text-xs) + 1px); } }`. The cell carries `data-band` while it has 3 lines.

## TDD evidence

RED, before any change to `src/`:
`PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH npx vitest run tests/browser-cytobands.test.ts tests/browser-view.test.ts`

```
FAIL tests/browser-cytobands.test.ts > overview row with cytobands > centers on a press and release and zooms on a drag, as without cytobands
  expected { contig: 'chr1', start: 1001, … } to deeply equal { contig: 'chr1', start: 19501, … }
FAIL tests/browser-cytobands.test.ts > ... > the footer names the band under the pointer, and the position alone where no band lies
  expected 'chr1:1,501' to be 'chr1:20,001 q21.31'
FAIL tests/browser-cytobands.test.ts > ... > the contig cell names the band at the view center on a third line, and has 2 lines where no band lies
  expected [ 'chr1', '40,000 bp' ] to deeply equal [ 'chr1', '40,000 bp', 'p' ]
FAIL tests/browser-view.test.ts > chrome > a press and release on the overview row centers the view on the contig position and keeps the span
  expected false to be true   (defaultPrevented)
FAIL tests/browser-view.test.ts > chrome > a drag on the overview row zooms to the contig range under it, clamped to the contig
  expected { contig: 'chr1', start: 1001, … } to deeply equal { contig: 'chr1', start: 4310, … }
FAIL tests/browser-view.test.ts > chrome > the pointer over the overview row gives the contig position in the footer, with no pointer line
  expected 'chr1:1,501' to be 'chr1:20,001'
Test Files 2 failed (2)   Tests 6 failed | 81 passed (87)
```

The seventh new test, 2 lines without cytobands, passed at RED as the brief expects.

GREEN, same command at HEAD: `Test Files 2 passed (2)`, `Tests 87 passed (87)`.

Expected values were worked out by hand through `toLocus`: x 435 gives 20,000, so `chr1:19,501-20,500`; x 100 to 300 gives 4,309.1 to 13,676.8, so `chr1:4,310-13,677`; a press at x 900 clamps to 40,000.

Written after the code, so with no RED run: the `data-band` assertions, the compiled CSS assertion and the `[data-sel]` assertion on the overview row.

## Real browser probe (temporary spec, deleted)

Demo page at 1,360 px, overview row 1,158 px, contig chr1 200,000, Chromium and WebKit, real mouse:

- Hover at the row's middle: footer `chr1:100,001`, 0 pointer lines. Leaving the lane: footer empty.
- Click at the middle from `chr1:1-6,000`: `chr1:97,001-103,000`, span 6,000 kept.
- Drag from 25% by 100 px: `[data-sel]` shown during the drag, then `chr1:49,300-66,813` in Chromium (hand value 49,299.5 to 66,812.6) and `49,213-66,725` in WebKit.
- Screenshots of the 3-line cell with `q21.31 pgjy`, compact and large: the descenders of p, g, j, y and q draw whole on both muted lines.

## Gates

- `npm test`: 153 files, 2,497 tests passed.
- `npm run check`: 0 errors, 0 warnings.
- `npm run check:quality`: exit 0.
- `npm run build`: exit 0. `scripts/check-size.mjs`: exit 0 after the row raises.
- `AK_PORT=4184 npx playwright test tests/genome-browser.spec.ts`: 100 of 100 passed, Chromium and WebKit, on the handlers before the loop-variable rename. The touch test at L534 holds unchanged with its tap on the overview row.
- `git diff --stat master -- src/genome/{bgzf,tabix,contigs,source}.ts`: empty.

## Sizes, Node 22.14.0, gzip bytes

| Entry | Base | HEAD | Ceiling | Row |
|---|---|---|---|---|
| index.js | 83,738 | 84,278 | 83,923 | 83,968 to 84,992 |
| react.js | 84,794 | 85,336 | | 84,992 to 86,016 |
| svelte.js | 84,611 | 85,153 | | 84,992 to 86,016 |
| vue.js | 84,991 | 85,533 | | 84,992 to 86,016 |
| element.js | 85,242 | 85,785 | 85,430 | 86,016 |
| browser-worker.js | 39,076 | 39,076 | | 39,936 |
| genome-browser.global.js | 119,387 | 119,390 | | 204,800 |
| style.css | 6,028 | 6,062 | | 14,336 |

Growth is 540 bytes against a share of 400. index.js and element.js end 355 over their ceilings, both under the 94,208 cap. The base was already 215 and 212 over the Task 3 ceilings, so 140 of the overrun is this task's. Merging the overview handlers into the ruler handlers saved 26 bytes; no further cut was found.

## Files changed

- `/Users/nuin/Projects/alignment-kit-r2b/src/browser/browser.ts`
- `/Users/nuin/Projects/alignment-kit-r2b/src/browser/style.css`
- `/Users/nuin/Projects/alignment-kit-r2b/packages/genome-browser/size-budget.json`
- `/Users/nuin/Projects/alignment-kit-r2b/tests/browser-cytobands.test.ts` (3 tests)
- `/Users/nuin/Projects/alignment-kit-r2b/tests/browser-view.test.ts` (4 tests, 1 compiled CSS assertion)

## Readings taken where the spec is silent

1. The click centers on the press position. A release 2 px away does not move the center.
2. Over the overview row the pointer line and its tooltip are removed. They give a view position, and the footer there gives a contig position.
3. An overview drag shows the ruler's selection marker (`[data-sel]`) on the overview row. It comes from the shared handlers and costs no bytes. Its x clamps to 0 and W, while the bar runs from 8 to W-8.
4. The third line needed CSS the brief does not list. Three lines at the 0.7.0 line heights made the head 48 px compact and 52 px large (measured in Chromium and WebKit). With the rule the cell is 44 px at both sizes.
5. `x(e,this.cur)` is called with the pane; `width()` and `ovAt` default to `this.cur`. Task 9 adds the column math.

## Self-review

- Brief items: all 6 test bullets covered; the ruler drag, Shift-drag and band popover tests pass unchanged.
- Without cytobands the DOM is that of 0.7.0: the overview div has the same class, the cell 2 children and no `data-band`.
- No new export. No new dependency. No file under `src/genome/` touched.

## Concerns

1. Size: 355 bytes over the cumulative ceilings on index.js and element.js, 140 of them from this task. 4 budget rows raised under P4.
2. Footer width: `[data-pos]` reserves the width of `chr1:40,000` through `data-max`. A readout with a band is wider, so the legend shifts while the pointer is over the overview row. The spec asks for no fix; widening `widest` costs bytes.
3. The Playwright spec was not rerun after the loop-variable rename (`r` to `el`) and the test edits. The rename changes no minified output beyond 1 byte; Vitest, check and build ran after it.
4. `style.css` was edited, which the brief's file list does not name (reading 4).
5. A drag of 3 px or more that starts and ends inside one 8 px end margin maps both ends to the same contig position. `clampView` then zooms to the smallest span at that contig end.
6. No test or doc pins the 4 old budget rows; `docs/performance.md:114` names 82,944 as history and stays.
