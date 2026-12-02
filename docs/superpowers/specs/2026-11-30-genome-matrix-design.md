# Cohort exon matrix (`@nuin/msa-canvas/genome`)

## Intent

The request was a better SafFire for genomes and exomes. SafFire draws miropeats ribbons between assembled genomes. It has no model of samples, read depth or variant calls, so it cannot answer the questions an exome or gene-panel lab asks of a sequencing batch:

- Which exons fall below the depth the lab needs, and in which samples?
- Did one batch or capture kit shift coverage across the cohort?
- What genotype does each sample carry at each site in a gene?

IGV and JBrowse show one locus at a time with one sample per track. MultiQC shows one summary number per sample. No browser tool found in the prior-art survey shows per-exon depth for 100 or more samples on one screen.

The new view is a samples × exons matrix. It is the same virtualized rows × columns canvas grid msa-canvas draws for sequences × residues. The first users are exome and panel labs, core facilities and QC analysts with 20 to 2,000 samples.

## Goals

- Show a matrix with one row per sample and one column per target interval (exon), scrolling smoothly at 2,000 samples × 5,000 intervals.
- Color cells by depth class (default thresholds 10x and 20x, user-settable), by mean depth on a continuous scale, or by genotype in variant mode.
- Draw a gene strip above the matrix: gene name, strand, exon numbers and intron joins, taken from a GTF or GFF3 file.
- Draw a sample strip left of the matrix: name, mean depth bar, fraction of targets at or above the top threshold, and sex and affected status from a PED file.
- Draw a cohort strip below the matrix: for each column, the fraction of samples at or above each threshold.
- Sort samples by name, mean depth, fraction covered, family or affected status. Filter samples by name. Pin one sample to the top. Select samples.
- Click a cell to open a detail panel: sample, interval, gene, exon, mean depth, fraction at each threshold, and in variant mode the VCF fields GT, DP, GQ and AD.
- Jump to a gene by symbol. Show all targets, one gene, or a list of genes.
- Export the visible matrix as TSV and PNG.
- Read local files and URLs. Read indexed VCFs by byte range, so a 1M-record VCF is queried one gene at a time.

## Non-goals

- Reads, pileups, BAM or CRAM files.
- Per-base depth. v1 works on per-interval summaries from mosdepth.
- Variant calling, CNV calling, normalization against a panel of normals.
- Annotation lookups (ClinVar, gnomAD, Ensembl) or any request to an outside service. Gene retrieval stays out of scope, as in the README.
- Assembly ribbons and dot plots. The SafFire-style view (direction B below) can come later as a second view in the same entry.

## Anti-goals

- Clinical interpretation. The view displays depth numbers and genotype calls as found in the input files. It shows no pathogenicity, ACMG class, pass/fail verdict or "reportable" label. Thresholds are coloring choices the user sets.
- Data leaving the browser. Inputs may be patient data. No upload, telemetry or third-party fetch. URLs are fetched only when the user passes them.
- Freezing the page. Parsing runs in a worker. Drawing covers only visible cells.

## Constraints

- No runtime dependencies, as today. BGZF blocks are inflated with `DecompressionStream`. The tabix (TBI) and CSI index readers are written in this repo.
- Node >= 22. Imports stay SSR-safe: no DOM access at module load.
- Coverage floors from `vitest.config`: statements 90, branches 85, functions 90, lines 95.
- No code copied from SafFire (no LICENSE file in its repo), igv.js, JBrowse or the projects listed in `docs/source-similarity-audit.md`. File formats are implemented from their published specs (SAM/BAM spec for BGZF and TBI, hts-specs for CSI and VCF 4.3, mosdepth README, GFF3 spec, PLINK PED).
- Demo data is synthetic and labeled synthetic in the UI.
- Chromium and WebKit Playwright runs and the automated accessibility checks cover the new view, as they do the alignment viewer.
- Source style matches `src/`: dense, short names, few comments.

## Approaches

Direction:

1. **Cohort exon matrix** (picked). Coverage and genotype display from mosdepth, VCF and GTF. Highest reuse of msa-canvas code. Effort 1x.
2. Haplotype synteny atlas. A canvas successor to SafFire for assembly groups: N stacked genomes, ribbons, linked dot plot, PAF input. Effort 1.5x. It serves assembly groups and does not cover short-read exome work.
3. Locus review board. Multi-sample read pileups with a VCF candidate list. Needs a BAM/CRAM decoder. Effort 3x. It sits closest to clinical interpretation.

Packaging:

1. **New `./genome` entry in `@nuin/msa-canvas`** (picked). One package, one release. Shares canvas helpers, workers, theming and the framework wrappers.
2. Separate package with an extracted shared core. Costs about a week of extraction first and two release lines.
3. Standalone Vite app under `apps/genome/`. Fast to demo, cannot be embedded.

The user picked direction 1 and packaging 1.

## Design

### Inputs

| Input | Formats | Role |
|---|---|---|
| Coverage (required) | The user's lab uses mosdepth. mosdepth `<sample>.regions.bed[.gz]` and optional `<sample>.thresholds.bed[.gz]`, one pair per sample, from `mosdepth --by targets.bed --thresholds 10,20,...`. Or one wide TSV: `chrom start end name` then one mean-depth column per sample. | Defines samples and columns. Columns are the coverage intervals. |
| Gene model (optional) | GTF or GFF3, plain or gzip | Labels columns with gene, transcript and exon number by overlap. Uses the transcript tagged `MANE_Select` when present, else the longest coding transcript. |
| Variants (optional) | One joint multi-sample VCF.gz with `.tbi` or `.csi` (GATK joint calling or `bcftools merge` output), or a plain VCF read whole. Per-sample VCFs and BCF are out of v1 (user's choice). | Variant mode. |
| Pedigree (optional) | PED (6 columns) | Sex, affected status, family ID for the sample strip and sorting. |

Sample names come from the mosdepth file prefix or the wide TSV header. VCF and PED samples are matched by exact name. Unmatched names become warnings, following the `metadata.warnings` pattern of `parsers.ts`. Intervals must agree across samples. A sample whose intervals differ is rejected with a warning naming it.

Without a thresholds file, depth class comes from the mean depth. With one, the panel also shows the fraction of bases at each threshold, and the cell can be colored by "fraction of bases ≥ T" (a mode the builder may add if cheap).

### Modes

- **Depth mode** (default). Columns are coverage intervals in genomic order, grouped by gene with a 2 px gap between genes. Columns have equal width by default. A toggle makes width proportional to interval length.
- **Variant mode**. Columns are VCF records inside the shown genes, fetched by tabix per gene. Cell color is the genotype class: hom-ref, het, hom-alt, no-call, filtered. The gene strip marks each record's position on the exon it falls in.

### Layout

```
┌ toolbar: gene box · mode · thresholds · sort · filter · export ┐
│ sample strip │ gene strip (exons, numbers, strand)              │
│ name  ▇▇ 98% │ ███ ███ ██████ ███ ...      (scrolls with matrix) │
│ name  ▇  71% │ ▓▓▓ ░░░ ▓▓▓▓▓▓ ▓▓▓                                │
│ ...          │ (virtualized rows × columns)                     │
│              │ cohort strip: fraction ≥ 10x / ≥ 20x per column  │
└──────────────────────────────────────────── detail panel ──────┘
```

### Code layout

- First PR, behavior-preserving extraction: `src/canvas.ts` (`prepareCanvas` and shared drawing helpers from `renderer.ts`), `src/lifecycle.ts` (the mount and teardown logic `mountViewer` in `integration.ts` shares across wrappers, made generic over the viewer type). The alignment viewer's tests pass unchanged.
- `src/genome/`: cohort model (samples, intervals, `Float32Array` depths of samples × intervals, optional threshold fractions, genotype codes as `Uint8Array`), parsers, `bgzf.ts`, `tabix.ts`, renderer, controls, `GenomeViewer` and `createGenomeViewer`.
- `src/genome-worker.js`: a second module worker for parsing and tabix queries. Results return as transferable typed arrays. It uses the existing `WorkerTask` cancellation.
- Wrappers: React, Svelte, Vue and a custom element, each a thin shell like the alignment viewer's. Exports `./genome`, `./genome/react`, `./genome/svelte`, `./genome/vue`, `./genome/element`, listed in both `package.json` `exports` and `scripts/build.mjs` `entryPoints`.
- Theming reuses the `--ak-*` tokens. Selects use `selects.ts`.

### Public API (shape; final names follow the alignment viewer's conventions)

- `createGenomeViewer(element, options)` returns a `GenomeViewer`.
- `load({coverage, genes?, variants?, pedigree?})` accepts `File`, `Blob`, URL string or text for each input.
- `showGenes(symbols | null)`, `setMode('depth' | 'variant')`, `setThresholds(number[])`, `sortSamples(key)`, `pinSample(id)`, `selectSamples(ids)`.
- `getState()` / `setState()` for a serializable view state, like the alignment viewer's.
- Events: `cellclick`, `selectionchange`, `warning`, `load`.
- `exportTsv()`, `exportPng()`.

### Scale targets

- 2,000 samples × 5,000 columns (10M cells) scrolls without dropped frames in Chromium on the benchmark machine.
- 200 samples × 200,000 exome targets loads in under 3 s from local mosdepth files.
- A tabix query for one gene in a 1M-record VCF returns in under 200 ms.
- These are recorded in `docs/performance.md` with the same limits as the existing measurements.

### Docs, demo and tests

- `docs/reference/genome.md`, a README table row, a README scope note that the genome view shows coverage and genotypes without interpretation, and a CHANGELOG entry.
- Demo page `/examples/genome/` with a synthetic cohort generator: about 300 samples × 1,200 exons, one dropout exon, one batch with lower depth, and a small synthetic VCF with its index. Labeled synthetic.
- Unit tests for every parser, BGZF and tabix against fixture files generated by `bgzip` and `tabix`, the cohort model, and the renderer's cell math. Playwright specs for gene jump, sorting, cell click, mode switch and export.

### Decisions after the builder check

Each item below is the designer's call, open to the user's correction.

- Columns. One column per coverage interval, always. Each interval gets the label of every exon it overlaps, from the chosen transcript ("ex 3", "ex 3–4" for an interval spanning two exons). Several intervals inside one exon each get their own column with that exon's label. An interval with no gene overlap goes into a "no gene" group placed at its genomic position. A name in the BED's fourth column is shown in the detail panel. The GTF label wins on the strip.
- Column order. Contigs follow the order of the coverage file. Columns are in genomic order within a contig. A minus-strand gene keeps its genomic column order, and its exon numbers follow transcript order, so exon 1 sits at the right end. Overlapping genes are drawn on two strip lanes.
- Contig names. `chr1` and `1` are the same contig, and so are `chrM` and `MT`, across the BED, GTF and VCF. A contig in one input and missing from another raises one warning naming it.
- Thresholds. Cell color, the sample-strip percentage and the cohort strip all use interval mean depth against the user's thresholds. The sample-strip value is the fraction of intervals whose mean depth is at least the top threshold. The cohort-strip value is the fraction of samples whose mean depth at that interval is at least each threshold. Base fractions from a thresholds file appear only in the detail panel, and only for thresholds the file contains. These definitions go into `docs/reference/statistics.md` with tests.
- Coverage input shape. `coverage` takes an array of `{name?, regions, thresholds?}`, a `FileList`, or one wide TSV. In a `FileList`, files pair by the prefix left after removing `.regions.bed`, `.thresholds.bed` and an optional `.gz`. A name passed in an array entry overrides the prefix.
- Reference intervals. A target BED passed as `targets` defines the expected intervals. Without one, the intervals present in the most samples define them. A sample that differs is dropped with a warning naming it.
- Memory. Depths are stored as a `Float32Array`. Loading stops with an error above 50M cells (200 MB), with a message giving the cohort size. 200 × 200,000 is 40M cells and fits.
- Worker. `genome-worker.js` is a persistent module worker with a job ID on every message. It keeps parsed tabix indexes and open file handles between queries. Cancellation drops stale replies by job ID and does not terminate the worker. The extraction PR adds this persistent client beside `WorkerTask` and leaves `WorkerTask` unchanged. The global and single-file builds inline both workers.
- Variant mode. It needs a gene selection. With "all targets" shown, the mode switch is disabled with a tooltip. One query returns at most 5,000 records. Above that, the view shows the first 5,000 and a warning with the count.

## Left to the builder

- Colors for depth classes, the continuous scale and genotype classes, checked for contrast in light and dark themes.
- Cell size defaults, strip widths, toolbar order and labels.
- Internal file splits inside `src/genome/`.
- Whether to add the "fraction of bases ≥ T" color mode in v1.
- Task order after the extraction PR.

## Deferred after the branch review

Not in v1, listed in `docs/reference/genome.md`: sex and affected status in the sample strip, a second gene-strip lane for overlapping genes, intron joins, the record marker on its exon in variant mode, and warnings for VCF contigs missing from the coverage.
