### Task 5: JBrowse cytoband import (Sonnet, parallel)

**Files:**
- Modify: `src/browser/jbrowse.ts` (`SKIP.cytobands` L19, assembly loop L119, `ORD.asm` L170), `tests/jbrowse-import.test.ts` (L125 and a new test), `tests/fixtures/browser/jbrowse/full.json` (add a mappable `cytobands`), `docs/reference/genome-browser-cli.md` (L189 and the maps table), `docs/reference/genome-browser-guide.md` (L489-492 bullets, L506 output block), `packages/genome-browser/size-budget.json` (`cli.js` row)

**Interfaces:**
- Consumes: `loc()` URL resolution of `jbrowse.ts`; `AssemblyConfig.cytobands` (Task 2).
- Produces: `fromJBrowseConfig` maps `assembly.cytobands.adapter` of type `CytobandAdapter` with `cytobandLocation` to `config.assembly.cytobands`.

- [ ] **Step 1: Confirm the field names** on the JBrowse 2 documentation page for the cytoband adapter (documentation only). Record the page URL in the commit body.
- [ ] **Step 2: Write the failing tests:** `full.json` with a `CytobandAdapter` and a relative `cytobandLocation.uri` under `baseUri` maps to the resolved URL; `skips.json`'s `CytobandAdapter` now maps, so the L125 loop drops `cytobands`; an adapter of another type or a `localPath` location skips with the new `SKIP.cytobands`, whose last clause starts with an allowed verb (`keep`, `use`, `set`); the top-level `cytobands` key (L101) still skips; `orderConfig` puts `cytobands` after `aliases`.
- [ ] **Step 3: Run `npx vitest run tests/jbrowse-import.test.ts tests/messages.test.ts`.** Expected: FAIL.
- [ ] **Step 4: Implement** after the `refNameAliases` pattern (L113-116). Edit the CLI page and the guide so `tests/docs-genome-browser-guide.test.ts` reruns `genome-browser import skips.json` and matches: the `skipped cytobands:` line leaves the L506 block. The jbrowse fixture list of `tests/browser-fixtures.test.ts` stays 7 files because `full.json` is edited in place.
- [ ] **Step 5: Run `npx vitest run tests/jbrowse-import.test.ts tests/docs-genome-browser-guide.test.ts tests/browser-fixtures.test.ts`, `npm run check`, the Node 22 size check.** Expected: PASS; `jbrowse.js` at most 5,832. `cli.js` grows by the same share: when it passes 26,624, raise its row to 27,648 (the next KiB above its Node 22 size) and name it in the commit body. No test pins the row; `tests/docs-genome-browser.test.ts:85` pins only the 2a sentence in `docs/performance.md`, which stays.
- [ ] **Step 6: Commit** `Import the JBrowse 2 cytoband adapter as assembly.cytobands`.

