# Task 6 report: locus tokenizer

Status: DONE_WITH_CONCERNS (3 readings of unstated cases, listed under Concerns).

- Worktree: `/Users/nuin/Projects/alignment-kit-r2b-t6`, branch `feat/r2b-t6`.
- BASE `4f81d01ac313aaa872db7a5ea85f6060b44a1e2d` (tip of `feat/genome-browser-r2b`, no rebase needed).
- HEAD `6f57db2cc0d1960b49a9864e7f21c7658f8e1908`.
- Commit: `Split locus text of up to 2,400 characters into tokens, with double-quoted names kept whole`.

## Built

`src/browser/locus.ts` gains 3 exports and 1 private helper after `formatLocus`. `parseLocus`, `isLocus`, `formatLocus` and `MAXLOC` (500) are unchanged.

- `export const MAXTEXT=2400`. No `MAXREG` (P7).
- `spans(t)`, private: one left-to-right pass with `charCodeAt` and `indexOf`, no regular expression. It returns `[start,end)` of each token.
- `export function tokens(text:string):string[]|undefined`. `undefined` above 2,400 characters, before any scan. A quoted run loses its quotes. Empty tokens (`""`, a lone `"`) are dropped.
- `export const tokenAt=(text:string,caret:number):[number,number]` (P6). The span of a quoted run includes its quotes. A caret in whitespace gives `[caret,caret]`.

## TDD evidence

RED: `npx vitest run tests/browser-config.test.ts` before the code.

```
FAIL  tests/browser-config.test.ts > locus tokens > scans 1,200 names and refuses 10,000 in under 50 ms each
TypeError: tokens is not a function
FAIL  tests/browser-config.test.ts > locus tokens > tokenAt gives the span of the token under the caret
TypeError: tokenAt is not a function
 Test Files  1 failed (1)
      Tests  5 failed | 17 passed (22)
```

GREEN: the same command after the code.

```
 Test Files  1 passed (1)
      Tests  22 passed (22)
```

The 5 new tests are in `describe('locus tokens')`. They cover every case of the brief: 3 tokens from `BRCA1 BRCA2  chr13:32,315,508-32,400,268`, `['heat shock protein','BRCA2']`, an unclosed quote, tabs and newlines, `''`, 1,200 one-letter names (2,399 characters) under 50 ms, 9 names of 200 characters (1,808 characters), 10,000 names giving `undefined` under 50 ms, 2,401 against 2,400 characters, and `tokenAt` spans. The long-input test passes unchanged.

## Gates (Node 22.14.0)

- `npm test`: 152 files, 2,455 tests passed.
- `npm run check`: 0 errors, 0 warnings.
- `npm run check:quality`: exit 0 (Knip accepts the 3 exports, the test imports them).
- `npm run build`: exit 0. `node scripts/check-size.mjs`: exit 0.
- `git diff --stat feat/genome-browser-r2b -- src/genome`: empty.

## Sizes (gzip bytes, Node 22.14.0)

No module imports the tokenizer yet, so esbuild drops it and every row equals the feat branch.

| Row | Feat branch | This task | Ceiling (base + 250) |
|---|---|---|---|
| index.js | 82,200 | 82,200 | 82,450 |
| react.js | 83,261 | 83,261 | 83,511 |
| svelte.js | 83,076 | 83,076 | 83,326 |
| vue.js | 83,457 | 83,457 | 83,707 |
| element.js | 83,710 | 83,710 | 83,960 |
| browser-worker.js | 39,076 | 39,076 | unchanged |

Cost once Tasks 12 and 13 import it, measured with a temporary re-export of the 3 names from `src/genome-browser.ts` (reverted, not committed): `index.js` 82,477 (+277), `react.js` +248, `svelte.js` +249, `vue.js` +250, `element.js` 83,959 (+249). The `index.js` figure includes the 3 public export names, which an internal import does not add. `size-budget.json` is untouched (P4).

## Files changed

- `/Users/nuin/Projects/alignment-kit-r2b-t6/src/browser/locus.ts` (+19 lines)
- `/Users/nuin/Projects/alignment-kit-r2b-t6/tests/browser-config.test.ts` (+38 lines, 1 import line changed)

## Self-review

- Brief complete: every Step 1 case has an assertion. P6 and P7 applied.
- Linear time: each character is visited once; `indexOf` jumps to the closing quote.
- No dead exports, no `MAXREG`, no edit to `browser.ts`, `size-budget.json` or `src/genome/`.
- Test output is clean for the focused file. The full suite prints its existing stderr lines from other files.

## Concerns

1. A `"` in the middle of a run starts a quoted token: `a"b c"d` gives `a`, `b c`, `d`. The spec names only a quoted run after whitespace. This reading keeps every quoted run whole.
2. Whitespace is every code unit at or below 32, plus U+00A0, so a list pasted from a web page splits. The spec says "runs of whitespace" without a list.
3. `tokenAt` treats a caret at either edge of a token as on it (`BRCA1|` gives `[0,5]`), so the typeahead completes the token being typed. It scans a text of any length (linear) and does not apply `MAXTEXT`. Empty quotes `""` give no token in `tokens` and the span `[s,s+2]` in `tokenAt`.
4. The marginal cost with a public re-export is 277 bytes on `index.js`, 27 over the 250 share. The wrappers measure 248 to 250.
