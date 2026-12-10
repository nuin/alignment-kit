### Task 20: Reference, guide, UI spec and changelog

**Files:**
- Modify: `docs/reference/genome-browser.md`, `docs/reference/genome-browser-guide.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (ruler head row L539, export figure L595, header row states, `Open beside`, overview click and drag, the 8 px column gap and the 5 refusal texts of ruling 8 and Shared types), `CHANGELOG.md`, `README.md` (rows L159, L161), `CLAUDE.md` (the `src/browser/` module list and the genome import count), `tests/docs-genome-browser.test.ts`, `tests/docs-genome-browser-guide.test.ts`

- [ ] **Step 1: Edit the pinned tests first:** `docs-genome-browser.test.ts:22-29` allows `## Unreleased` before `## 0.7.0`, keeps the 0.7.0 slice, and runs the banned-word check over the Unreleased slice; a new `describe('genome browser release 2b docs')` pins `assembly.cytobands`, `getLoci()`, `setLoci(list)`, `loci`, `onLoci`, `browser-loci`, `groupContig`, the 8-region and 100 px limits and the reference signatures against `browser.ts`; the guide's `SECTIONS` gains `Regions side by side` after `Highlights` (14 sections), so in `tests/docs-genome-browser-guide.test.ts` `section(9)` becomes 10, `section(11)` 12 and `section(12)` 13, while `section(2)` and `section(4)` stay.
- [ ] **Step 2: Run `npx vitest run tests/docs-genome-browser.test.ts tests/docs-genome-browser-guide.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Write the docs.** The `on(type, fn)` row at `docs/reference/genome-browser.md:190` adds `loci`. The guide section shows `json config` blocks with a 3-token `locus` and `assembly.cytobands: 'https://data.example.org/cytoBand.txt'`, served from `tests/fixtures/browser/cytoBand.txt` by the test's fetch stub, and the hg38 download command `curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz`. CHANGELOG lines go under `## Unreleased`, `### Added: @nuin/genome-browser`.
- [ ] **Step 4: Run the 2 test files and `npm run build:guide`.** Expected: PASS.
- [ ] **Step 5: Commit** `Document the ideogram and regions side by side`.

