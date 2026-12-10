# Merge report, wave 2 (2026-12-09)

All 3 lane branches are merged into `feat/genome-browser-r2b`. Head `b44ebaf`.

## Merges

| Order | Branch | Tasks | Rebase | Lane tests | Commits on feat |
|---|---|---|---|---|---|
| 1 | feat/r2b-t6 | 6, 7 | clean, 2 commits | browser-config, browser-session: 62 of 62 | 1da2ce3, 7d3bda4 |
| 2 | feat/r2b-t8 | 8 | clean, 1 commit | browser-worker: 54 of 54 | 0286437 |
| 3 | feat/r2b-t5 | 5 | clean, 1 commit | jbrowse-import: 83 of 83 | bec4eed |

0 conflicts. Every merge was `--ff-only` from c3a2146.

## Gates on the merged branch (Node 22.14.0)

- `npm test`: 153 files, 2,517 tests, 0 failed.
- `npm run check`: tsc and svelte-check, 0 errors, 0 warnings.
- `npm run build`: exit 0.
- `node scripts/check-size.mjs`: 57 entries within budget after the `cli.js` raise.
- `git diff --stat master` on the 4 shared genome modules prints nothing.

## Sizes, gzip bytes

| Row | Size | Ceiling | Budget row | User cap | Result |
|---|---|---|---|---|---|
| index.js | 84,475 | 84,373 | 84,992 | 94,208 | 102 over the ceiling |
| react.js | 85,534 | | 86,016 | 94,208 | in row |
| svelte.js | 85,352 | | 86,016 | 94,208 | in row |
| vue.js | 85,732 | | 86,016 | 94,208 | in row |
| element.js | 85,985 | 85,880 | 86,016 | 94,208 | 105 over the ceiling, 31 under its row |
| browser-worker.js | 39,221 | 39,326 | 39,936 | 41,984 | 105 under |
| jbrowse.js | 5,637 | 5,832 | 6,144 | | 195 under |
| cli.js | 26,679 | | 26,624 raised to 27,648 | | raised |
| formats.js | 25,879 | | 26,624 | | in row |
| genome-browser.global.js | 119,667 | | 204,800 | 204,800 | in row |
| style.css | 6,062 | | 14,336 | 14,336 | in row |

No row is past a user cap.

## Ceiling overrun

Problem: `index.js` is 102 bytes and `element.js` 105 bytes over the cumulative ceilings after Tasks 2, 3, 4, 6, 7 and 8.
Cause: the serial tasks. The Task 4 report gives `index.js` 84,278 against its 83,923 ceiling, 355 over. The 3 lanes added 197 bytes of their 450 share: Task 7 about 129 (share 50), Task 8 about 64 (share 150), Task 6 about 0, because no module imports `tokens` or `tokenAt` yet.
Fix: none in the merge step. Task 6's report measures about 250 bytes when Tasks 12 and 13 import the tokenizer, so the overrun grows to about 350 then.
Next: `element.js` has 31 bytes left in its 86,016 row, so Task 9 raises the wrapper rows. `element.js` is 8,223 under its 94,208 cap.

## Row raised

Commit `b44ebaf`: `cli.js` 26,624 to 27,648 (size 26,679, 55 over the old row, from Task 5's `jbrowse.ts` change). `docs/performance.md` does not list this raise yet.

## Not done

No push, no branch or worktree deleted, master untouched.
