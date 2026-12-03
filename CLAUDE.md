# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`@nuin/msa-canvas`: a framework-free, canvas-rendered, virtualized multiple sequence alignment viewer with React and Svelte 5 wrappers. Published to npm and JSR (core TypeScript source via `deno.json`). Two more npm-only packages, `@nuin/genome-canvas` and `@nuin/synteny-canvas`, live in `packages/` and are built from the same `src/` by `scripts/build-packages.mjs`; all three share one version and one `v*` tag. Node >= 22. Releases run from `.github/workflows/release.yml`; see `docs/RELEASE.md`.

## Commands

```sh
npm run dev               # Vite demo at http://127.0.0.1:${AK_PORT:-4173} (strictPort); /examples/react/, /examples/svelte/, /examples/genome/, /examples/synteny/
npm test                  # Vitest, tests/**/*.test.ts (jsdom/node)
npx vitest run tests/core.test.ts -t "name"   # single file / single test
npm run check             # tsc --noEmit + svelte-check
npm run check:quality     # Knip public-entry analysis + Aislop CI gate
npm run build             # scripts/build.mjs (esbuild bundle + tsc declarations into dist/), then build:packages
npm run build:packages    # scripts/build-packages.mjs: packages/genome-canvas/dist and packages/synteny-canvas/dist
npm run build:demo        # Vite build of the 4 demo pages into demo-dist/
npm run test:browser      # builds library, then Playwright chromium + webkit; starts `npm run dev`
npx playwright test tests/viewer.spec.ts --project=chromium   # single browser spec
npm run check:package     # npm pack, extract into a temp consumer, build React/Svelte consumers, SSR checks; check-packages.mjs does the same for each packages/* tarball with no msa-canvas installed
npm run check:datasets    # verify demo/public snapshots against hashes/dimensions in alignments.json
npm run benchmark         # Node CPU baseline -> docs/benchmark-results.json (not browser FPS)
npm run benchmark:synteny # 500,000 synthetic PAF records: parse, .syn first view, 20,000-ribbon draw -> docs/synteny-benchmark-results.json
npm run benchmark:browser # built package, repeated Chromium startup/scroll/RSS/disposal measurements
npm run preview:files     # self-contained offline HTML demos in .preview/ (blob workers)
npm run benchmark:genome  # Chromium load/scroll for the genome view -> docs/genome-benchmark-results.json
npm run check:size        # gzip size of each dist entry vs scripts/size-budget.json and packages/*/size-budget.json
```

`*.test.ts` runs under Vitest, `*.spec.ts` under Playwright; the split is by filename suffix. Set `AK_STATIC_PREVIEW` to stop Playwright starting its own dev server. `AK_PORT` moves the dev server and Playwright off 4173, for example when another checkout's server holds that port. Direct `npx playwright test` invocations bypass the build hook; run `npm run build` first when including the packed-consumer spec.

## Architecture

- `src/viewer.ts` (`AlignmentViewer`, `createViewer`) owns all state: alignment, reference row, filter/sort, selection, annotation filter, event listeners. Its methods delegate to modules in `src/viewer/` (`load`, `options`, `pointer`, `keys`, `find`, `columns`, `marks`, `rows`, `link` and others), which take the viewer state typed in `src/viewer/core.ts`. It builds DOM via `controls.ts`, draws via `renderer.ts` (canvas, virtualized), shows details via `inspector.ts`, and uses `selects.ts` for the themed dropdown menus that replace native `<select>`.
- Data model (`model.ts`, `types.ts`): an `Alignment` stores residues as typed-array `codes` with `width`, `rows` and `alphabet`. Rows have stable IDs; annotations attach to row IDs so they survive sorting, pinning and filtering. Public coordinates are 1-based inclusive alignment columns; `alignmentToSequence` / `sequenceToAlignment` convert, gaps map to `null`.
- Parsing (`parsers.ts`) handles aligned FASTA, Stockholm (GF/GS/GC/GR retained), CLUSTAL, PHYLIP, NEXUS, MSF and PIR; gzip detected by bytes; A3M is rejected deliberately. Recoverable problems become `metadata.warnings`. Annotation files are parsed in `annotation-import.ts` and written in `annotation-export.ts`.
- Analysis (`analysis.ts`) computes column statistics, consensus, logo frequencies and pairwise identity. `summary.ts` computes column classes and variable columns. The statistics definitions and denominators are documented in `docs/reference/statistics.md`; tests assert them, so changes there are scientific changes, not refactors.
- Workers: `worker-client.ts` `WorkerTask` runs `parse` / `stats` / `pairwise` / `identity` / `summary` / `search` in `src/worker.js` (a module worker). Each `run` cancels the previous job by terminating the worker. Payloads send a compact alignment (codes only). `worker: false` runs the same functions on the main thread via `setTimeout`; tests use this. The viewer keeps six `WorkerTask`s and revision counters to drop stale results. Motif search (`search.ts`) has a hard timeout only on the worker path.
- Genome view (`./genome`, `docs/reference/genome.md`): `src/genome/` holds `viewer.ts` (`GenomeViewer`), the loader (`load.ts`, `source.ts` byte sources, `bgzf.ts`, `tabix.ts`, `vcf.ts`, `parsers.ts`), `cohort.ts` statistics, `renderer.ts` (virtualized matrix canvas), `controls.ts`, `detail.ts`, `colors.ts` and `state.ts`. Parsing runs in one persistent worker (`src/genome-worker.js` through `genome/worker-client.ts` `GenomeWorker`), not a `WorkerTask`. The worker keeps the loaded session, so `showGenes` queries the VCF by tabix/CSI byte range without reloading. `worker: false` runs `load.ts` on the main thread. It reuses `canvas.ts` (`prepareCanvas`, `pixelRatio`), `lifecycle.ts` (`sameOptions`), `selects.ts` and the `--ak-*` tokens. `fetchInit` goes only to the page origin and `allowOrigins`, with `redirect: 'error'`. Wrappers are shells over `mountGenome` in `genome-integration.ts`: `genome-react.tsx`, `genome-svelte.ts`, `src/svelte/GenomeViewer.svelte`, `genome-vue.ts`, `genome-element.ts` (`<msa-genome>`) and `genome-global.ts` (`msa-genome.global.js`, worker inlined through `__MSA_GENOME_WORKER__`). `src/genome/genome-worker.js` is a shim so Vite resolves `new URL('./genome-worker.js')` from that folder.
- Framework wrappers share one lifecycle controller, `mountViewer` in `integration.ts`. `react.tsx`, the Svelte action `svelte.ts` and `svelte/AlignmentViewer.svelte` are thin shells over it. Imports must stay SSR-safe: no DOM access at module load.
- Colors: `palettes.json` holds the 21 Nightingale palettes (MIT, attributed in THIRD_PARTY_NOTICES.md; blob hashes recorded there). `colors.ts` adds the built-in `soft` / `soft-nucleotide` schemes and `registerColorScheme`. Schemes can be restricted by alphabet.
- Synteny (`src/synteny/*`, entries `synteny*.ts`): `SyntenyViewer` in `synteny/viewer.ts` draws PAF or `.syn` ribbons between target and query contigs with `renderer.ts`, `dotplot.ts` and `layout.ts`. `paf.ts` parses and derives identity, `model.ts` and `lod.ts` hold typed-array records with a level-of-detail pyramid, `syn.ts` writes and range-reads `.syn`, `prep.ts` backs `msa-canvas synteny prep` (Node only), and `msa.ts` (`./synteny/msa`) opens a record as a 2-row `Alignment` from FASTA plus `.fai`. It reuses `genome/source.ts` for byte inputs. Reference: `docs/reference/synteny.md`. Demo data comes from `demo/synteny-fixtures.ts`; `scripts/synteny-fixtures.sh` regenerates `demo/public/synteny/` and a test compares them.
- `pavi.ts` (`./pavi` export) has `fromPavi`, which converts PAVI alignment text plus per-sequence variant info into an `Alignment` with annotations.
- `export.ts` does FASTA/TSV/SVG/PNG export with the 200,000-cell figure cap.
- Package entry points are listed in `package.json` `exports` and in the esbuild `entryPoints` of `scripts/build.mjs`; add a new entry in both. Genome and synteny entries also appear in `packages/*/package.json` `exports` and in `scripts/build-packages.mjs` (`packages`). The msa-canvas `./genome*` and `./synteny*` entries are deprecated (`@deprecated` JSDoc on the source declarations, which `build-packages.mjs` strips from the new packages' declarations) and are removed in 0.8.0. Each new package bundles the shared modules (`canvas.ts`, `lifecycle.ts`, `selects.ts`, `genome/source.ts`), gets its own `style.css` cut from `src/style.css` by `viewCss`, and ships no source maps. The msa-canvas build copies `src/svelte/` as source and concatenates `fonts.css` + `style.css` into `dist/style.css`. The genome entries (`./genome`, `./genome/react|svelte|vue|element`, `./svelte/GenomeViewer.svelte`, `./genome-worker.js`, `./msa-genome.global.js`) also need rows in `scripts/size-budget.json`, `knip.json` `entry` and `package.json` `sideEffects`, and the wrapper files belong in `deno.json` `publish.exclude`. `tests/package-entries.test.ts` asserts the entries, the esbuild list, the Knip entries, the size budget and the JSR exclusions.
- Theming uses `--ak-*` CSS custom properties on `.ak-viewer`.

## Demo data

`demo/public/` holds real Pfam/Rfam Stockholm snapshots (some gzipped) with provenance and SHA-256 hashes in `alignments.json`. Run `npm run check:datasets` after touching any of them. `demo/fixtures.ts` holds synthetic fixtures; the UI labels them as synthetic. `demo/genome-fixtures.ts` builds the synthetic cohort of the genome demo. `demo/public/genome/synthetic.vcf.bgz` and `.tbi` are the VCF of `syntheticCohort(1)` after bgzip and tabix (renamed from `.gz` because Vite serves `.gz` with `Content-Encoding`). They are synthetic, the UI says so, and `check:datasets` does not hash them. `tests/fixtures/genome/` is rebuilt by `scripts/genome-fixtures.sh` (needs bgzip, tabix, bcftools, samtools, mosdepth).

## Conventions

- Source style is dense: short names, many statements per line, few comments. Match it in `src/`.
- `docs/source-similarity-audit.md` records a lexical comparison against Nightingale, AlignmentViewer 2.0, React MSAViewer, BioJS MSA and PAVI (`scripts/similarity-audit.mjs`). Do not copy implementation code from those projects; palette data is the only intentional reuse.
- `docs/performance.md` records browser acceptance measurements and their limits. Chromium/WebKit and automated accessibility checks run in CI; native spoken screen-reader testing is deferred by the user. Do not turn sampled RSS or headless animation-frame results into broader guarantees.
- Developer documentation lives in `docs/reference/*.md`; the README links to it and `scripts/build-guide.mjs` renders each page into `demo/public/guide/`. A new reference page needs no script change; it needs a row in the README table.
- Out of scope per README: aligning sequences, gene retrieval, clinical interpretation, alignment editing, structure viewers, model-based tree inference. `nj.ts` builds a p-distance neighbor-joining guide tree for exploration only; do not add distance models, bootstrap or ML inference without asking. The genome view shows coverage and genotype calls as given in the input files. Do not add pathogenicity, ACMG, pass/fail or reportable-status logic; thresholds only choose colors. Inputs may be patient data, so nothing may leave the browser except fetches of URLs the caller passes.
