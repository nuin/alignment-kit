# Task 13 report

Base: e779d72f01a8f01297ceaf4f3abcbc89b9c33172

## Implemented
- painter.ts: ReadLine, readout (dispatch only).
- draw/signal.ts: TIP_MAX, lineTexts, readSignal.
- browser.ts: point adds div[data-read] with swatch spans; enter calls readAt for tracks with t.sources.
- dialogs.ts row text; Keyboard docs and UI spec section 7 Enter row.

## TDD
RED: PATH=...node22 npx vitest run tests/browser-multi-signal.test.ts -t readout
```
     × readout lists one line per source up to 12, with color, in config order 8ms
     × above 12 it gives the line of the row under the pointer 2ms
     × NaN reads no data and a failed source not loaded 1ms
     × readout gives [] for a single-source signal track and other types 0ms
     × the tip shows the readout lines after the position, each with an 8 x 8 swatch 79ms
     × Enter on a focused multi-signal track writes every value to the live region 46ms
     × the shortcuts sheet names the multi-signal Enter 9ms
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 7 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  tests/browser-multi-signal.test.ts > readout > readout lists one line per source up to 12, with color, in config order
TypeError: readout is not a function
 FAIL  tests/browser-multi-signal.test.ts > readout > above 12 it gives the line of the row under the pointer
AssertionError: expected undefined to be 12 // Object.is equality
 FAIL  tests/browser-multi-signal.test.ts > readout > NaN reads no data and a failed source not loaded
TypeError: readout is not a function
 FAIL  tests/browser-multi-signal.test.ts > readout > readout gives [] for a single-source signal track and other types
TypeError: readout is not a function
 FAIL  tests/browser-multi-signal.test.ts > readout > the tip shows the readout lines after the position, each with an 8 x 8 swatch
AssertionError: expected +0 to be 3 // Object.is equality
 FAIL  tests/browser-multi-signal.test.ts > readout > Enter on a focused multi-signal track writes every value to the live region
AssertionError: expected '' to match /^Set at chr1:1,001: s1 (-?[\d.]+|no d…/
```
Cause: readout, lineTexts, TIP_MAX not exported; tip and Enter not built; dialogs row absent.
GREEN: same command, 8 passed (7 new + 1 existing name match), 61 skipped.
Full: npm test 159 files, 2783 passed. npm run check: 0 errors.

## Sizes (gzip)
index.js 80599
element.js 81985
formats.js 21755
jbrowse.js 5229
browser-worker.js 34216
style.css 6339
element.js 81,985 is under 82,490 (B6 high end) and 86,933 (stop).

## Notes
- Tests read the live region as .ak-sr: the toolbar also holds an aria-live node that comes first, so [aria-live] of the brief matched the wrong one.
- Tip y is clientY minus tv.body top; jsdom rects are 0.

## Fix round 1

Finding 1 (SpecGap, JSDoc contract of `readout`): fixed. The declarations sit at `src/browser/painter.ts:117` and `src/browser/draw/signal.ts:106`, not at the lines named. `readout` now carries the spec rules (x and y origins, `d`/`o` as `Cell.last`/`Cell.drawn`, scroll offset in `DrawOpts`, synchronous with no fetch and no scan, `TIP_MAX` cap, resolved `color`, `c` as in `drawTrack`, Enter text is 3c's). `readSignal` points to the same rules in one sentence.
Commands: `npx tsc --noEmit` (no output); `npx vitest run tests/browser-multi-signal.test.ts` (69 passed); `npx vitest run tests/browser-draw.test.ts tests/messages.test.ts` (see below).
   Test Files  2 passed (2)
        Tests  198 passed (198)
