# Task 5 report: JBrowse cytoband import

Status: DONE_WITH_CONCERNS. BASE e96a36659e800152fc4106a988a567e82e6797dc, HEAD 760fcb7223318637e4951ab307e836758800ac71, branch feat/r2b-t5, worktree /Users/nuin/Projects/alignment-kit-r2b-t5. One commit: `Import the JBrowse 2 cytoband adapter as assembly.cytobands`.

## Built

- `fromJBrowseConfig` maps an assembly's `cytobands` entry to `config.assembly.cytobands` in 3 forms: `adapter.type` `CytobandAdapter` with `cytobandLocation`, an adapter `uri`, and the `cytobands: {uri}` shorthand. An adapter with no `type` maps, as `refNameAliases` does.
- The URL goes through `loc()`: `baseUri`, then `opts.base`, then relative with the existing note.
- `{what:'cytobands',reason:SKIP.cytobands}` covers 4 cases: another adapter type, a location that cannot load (`localPath`, `blobId`, `internetAccountId`, a non-http scheme), an entry with no location, and the top-level `cytobands` key (L101, unchanged).
- The adapter type is checked before the location, so a skipped entry with a relative uri adds no note.
- New `SKIP.cytobands`: `the ideogram reads one UCSC cytoBand file by URL, from a CytobandAdapter of the assembly; set assembly.cytobands in browser.json to the url of the file`.
- `ORD.asm` ends `aliases`, `cytobands`.
- `full.json` gains a `CytobandAdapter` with `cytobandLocation.uri` `cytoBand.txt.gz` and `baseUri` `https://example.org/data/`. It still imports 13 tracks with 0 skipped parts and 0 notes.
- `docs/reference/genome-browser-cli.md`: one row in the maps table, new wording in the skip list. `docs/reference/genome-browser-guide.md`: one "What maps" bullet, the `skipped cytobands:` line removed, the count 23 changed to 22.

## Field names (Step 1, documentation only)

- https://jbrowse.org/jb2/docs/config/cytobandadapter/ gives the slot `cytobandLocation` and the type `CytobandAdapter`, set on an assembly.
- https://jbrowse.org/jb2/docs/config_guides/assemblies/ gives the shorthand `"cytobands": { "uri": "hg38.cytoBand.txt" }` on the assembly.
- No JBrowse, `@gmod` or igv.js source was opened.

## RED

`npx vitest run tests/jbrowse-import.test.ts tests/messages.test.ts`, 6 failed, 189 passed:

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 6 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  tests/jbrowse-import.test.ts > assembly rows > BgzipFastaAdapter with refNameAlias gives sequence url, index, gzi and aliases
AssertionError: expected { name: 'hg38', …(2) } to deeply equal { name: 'hg38', …(3) }
 FAIL  tests/jbrowse-import.test.ts > assembly rows > a CytobandAdapter cytobandLocation, an adapter uri and a cytobands uri all give cytobands, resolved as track URLs are
AssertionError: expected undefined to be 'https://example.org/data/cytoBand.txt…' // Object.is equality
 FAIL  tests/jbrowse-import.test.ts > assembly rows > another adapter type, a location that cannot load and a cytobands entry with no location skip with the cytobands reason
AssertionError: expected 'the ideogram comes in release 2b; kee…' not to match /release 2b/
 FAIL  tests/jbrowse-import.test.ts > assembly rows > the top-level cytobands key still skips, once when the assembly entry skips too
AssertionError: expected { name: 'a' } to deeply equal { name: 'a', …(1) }
 FAIL  tests/jbrowse-import.test.ts > assembly rows > orderConfig puts cytobands after aliases
AssertionError: expected [ 'name', 'sequence', 'aliases' ] to deeply equal [ 'name', 'sequence', 'aliases', …(1) ]
 FAIL  tests/jbrowse-import.test.ts > import command > import full.json -o out.json writes the ordered JSON with 2-space indent
AssertionError: expected 'skipped cytobands: the ideogram comes…' to be '' // Object.is equality
 Test Files  1 failed | 1 passed (2)
      Tests  6 failed | 189 passed (195)
```

## GREEN

`npx vitest run tests/jbrowse-import.test.ts tests/docs-genome-browser-guide.test.ts tests/browser-fixtures.test.ts tests/messages.test.ts`:

```
 Test Files  4 passed (4)
      Tests  216 passed (216)
```

One assertion was added before this run: another adapter type with a relative uri gives no note. It passes at BASE too, because the old code never resolved the location, so it has no RED output. It guards the order of the type check and the location lookup.

## Full suite and check

- `npm test` with defaults, 2 runs at load average 259 (other lanes running). Run 1: 20 tests failed in 19 files, list not captured. Run 2: 29 tests failed in 20 files, each a 5,000 ms timeout or a wall-clock assertion (`lifecycle`, `marks`, `genome-fixtures`, `synteny-prep`, `formats-text` and others), none in `jbrowse-import`, `messages`, `docs-genome-browser-guide` or `browser-fixtures`.
- `npx vitest run --testTimeout=120000 --maxWorkers=3` at HEAD: 153 files passed, 2,478 tests passed.
- `npm run check`: 0 errors, 0 warnings, 826 files.
- `git diff --stat master` on the 4 `src/genome` modules prints nothing.

## Sizes (Node 22.14.0, gzip)

| Entry | BASE | HEAD | Growth | Limit |
|---|---|---|---|---|
| `jbrowse.js` | 5,532 | 5,637 | 105 | ceiling 5,832, row 6,144 |
| `cli.js` | 26,574 | 26,679 | 105 | row 26,624, over by 55 |

Every other row is unchanged: `index.js` 83,122, `element.js` 84,629, `browser-worker.js` 39,076, `style.css` 5,979. `packages/genome-browser/size-budget.json` is not edited (P4). The merge step raises `cli.js` to 27,648.

## Files changed (5)

- `src/browser/jbrowse.ts`
- `tests/jbrowse-import.test.ts`
- `tests/fixtures/browser/jbrowse/full.json`
- `docs/reference/genome-browser-cli.md`
- `docs/reference/genome-browser-guide.md`

## Self-review

- The brief's 5 test cases are each asserted: `full.json` resolved URL, `skips.json` maps and leaves the L125 loop, other type and `localPath` skip with a `keep|use|set` last clause, top-level key skips, `orderConfig` order.
- The `orderConfig` test uses an extra trailing key, so it fails without the `ORD.asm` entry.
- `SKIP.cytobands` passes the 2 audits (`tests/jbrowse-import.test.ts` verb and target rules, `tests/messages.test.ts` `ACT`).
- The guide test reruns `genome-browser import skips.json` and matches the block with 22 skipped parts.

## Concerns

1. `node scripts/check-size.mjs` fails on `cli.js` by 55 bytes until the merge step raises the row to 27,648 (P4).
2. Beyond the brief: the `cytobands: {uri}` shorthand and an adapter `uri` also map, because the JBrowse 2 assemblies page shows the shorthand. Cost is inside the 105 bytes.
3. A `localPath` cytoband location gives `SKIP.cytobands`, as the brief says. `refNameAliases` gives `SKIP.LocalPathLocation` for the same case.
4. The default `npm test` did not pass cleanly on this machine at load average 259. The clean run needed `--testTimeout=120000 --maxWorkers=3`.
