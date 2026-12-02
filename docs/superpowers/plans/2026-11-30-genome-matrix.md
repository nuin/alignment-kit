# Cohort Exon Matrix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@nuin/msa-canvas/genome`, a virtualized samples × target-interval matrix of mosdepth depth and joint-VCF genotypes, with gene, sample and cohort strips.

**Architecture:** A new `src/genome/` module tree with its own model, parsers, BGZF/tabix readers, persistent worker, canvas renderer and `GenomeViewer`. It shares `src/canvas.ts` and `src/lifecycle.ts` with the alignment viewer after a behavior-preserving extraction. Thin React, Svelte, Vue and custom-element wrappers and an IIFE global bundle follow the alignment viewer's pattern.

**Tech Stack:** TypeScript, Canvas 2D, module workers, `DecompressionStream`, Vitest (jsdom), Playwright (Chromium and WebKit), esbuild.

**Spec:** `docs/superpowers/specs/2026-11-30-genome-matrix-design.md`

## Global Constraints

- No runtime dependencies. `package.json` `dependencies` stays absent.
- Node >= 22. Every module is SSR-safe: no DOM or `window` access at module load.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- No code copied from SafFire, igv.js, JBrowse, `@gmod/*` packages, or the projects in `docs/source-similarity-audit.md`. Formats come from published specs: SAM/BAM spec (BGZF, TBI), hts-specs CSIv1, VCF 4.3, mosdepth README, GFF3, GTF2.2, PLINK PED.
- No network request except to URLs the caller passes.
- No pathogenicity, ACMG class, pass/fail or "reportable" wording anywhere in UI, docs or API.
- Demo data is synthetic and labeled "Synthetic data" in the UI.
- Source style matches `src/`: dense, short names, few comments.
- Contig names: `chr1` ≡ `1`, `chrM` ≡ `MT` ≡ `M`, in every input.
- Default thresholds `[10,20]`. Memory cap 50,000,000 cells. Variant query cap 5,000 records.
- Every new public export: one row in `docs/reference/genome.md`.
- Commits: no AI references in messages or trailers.

## Review Focus

1. Windows line endings, trailing blank lines and `#` comment lines in BED, TSV, GTF, PED and VCF: parsed the same as LF files. Test in Task 3.
2. A VCF whose sample names match none of the coverage samples: variant mode shows an empty matrix and one warning listing the count, no throw. Test in Task 5.
3. A gzip mosdepth file passed where BGZF is expected (plain gzip, single member) and vice versa: both read. Test in Task 2.
4. A gene symbol typed in another case (`brca1`) or absent from the GTF: case-insensitive match, unknown symbol gives a warning and leaves the view unchanged. Test in Task 7.
5. A depth of 0 across a whole sample (failed library): sample stays in the matrix, row sorts last by mean depth, no divide-by-zero NaN in strips. Test in Task 4.

---

### Task 1: Extract shared canvas and lifecycle helpers

**Files:**
- Create: `src/canvas.ts`, `src/lifecycle.ts`
- Modify: `src/renderer.ts:39-57`, `src/integration.ts:20-27`, `src/element.ts` (SSR-safe base class)
- Test: `tests/lifecycle.test.ts` (extend), existing suite unchanged

**Interfaces:**
- Produces: `pixelRatio():number` and `prepareCanvas(canvas:HTMLCanvasElement,w:number,h:number):CanvasRenderingContext2D` in `src/canvas.ts`; `sameOptions(a:unknown,b:unknown):boolean` and `ElementBase:typeof HTMLElement` in `src/lifecycle.ts`. `renderer.ts` re-exports `prepareCanvas` so existing imports keep working.

- [ ] **Step 1:** Add tests in `tests/lifecycle.test.ts`: `sameOptions({a:[1,{b:2}]},{a:[1,{b:2}]})` is true; `sameOptions({a:new Uint8Array(1)},{a:new Uint8Array(1)})` is false; `ElementBase` is a constructor when `HTMLElement` is undefined (node environment).
- [ ] **Step 2:** Run `npx vitest run tests/lifecycle.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Move the code. No behavior change.
- [ ] **Step 4:** Run `npm test && npm run check && npm run check:quality`. Expected: all pass, same test count plus the new ones.
- [ ] **Step 5:** Commit `Extract canvas and lifecycle helpers`.

### Task 2: Byte sources, BGZF and tabix/CSI readers

**Files:**
- Create: `src/genome/source.ts`, `src/genome/bgzf.ts`, `src/genome/tabix.ts`
- Create: `tests/fixtures/genome/` with `small.vcf.gz`, `.tbi`, `.csi`, `plain.bed.gz` (single-member gzip), and real mosdepth 0.3.15 output (`s1.regions.bed.gz`, `s1.thresholds.bed.gz`, `s2.*`) from `mosdepth --by targets.bed --thresholds 10,20` on two tiny BAMs built from SAM text with `samtools`. All made by `scripts/genome-fixtures.sh` (committed; uses `bgzip`, `tabix`, `bcftools`, `samtools`, `mosdepth`). Tasks 3 to 5 test against these mosdepth files.
- Test: `tests/genome-bgzf.test.ts`

**Interfaces:**
- Produces:
  - `type GenomeInput=File|Blob|string|ArrayBuffer` (string: URL when it matches `^(https?:|blob:|data:|\/|\.\/)`, else text).
  - `interface ByteSource{size():Promise<number|undefined>;read(start:number,end:number):Promise<Uint8Array>;all():Promise<Uint8Array>}`; `byteSource(input:GenomeInput,fetchInit?:RequestInit):ByteSource`. URL reads use `Range: bytes=start-(end-1)`; a 200 reply to a range request falls back to slicing the full body once and caching it.
  - `inflate(bytes:Uint8Array):Promise<Uint8Array>` (gzip, multi-member, BGZF or plain); `isGzip(bytes:Uint8Array):boolean`.
  - `readBgzfRange(src:ByteSource,start:VirtualOffset,end:VirtualOffset):Promise<Uint8Array>` where `type VirtualOffset={block:number;offset:number}`.
  - `interface TabixIndex{contigs:string[];format:'vcf'|'bed'|'generic';chunks(contig:string,start:number,end:number):{start:VirtualOffset;end:VirtualOffset}[]}`; `parseTbi(bytes:Uint8Array):TabixIndex`, `parseCsi(bytes:Uint8Array):TabixIndex` (both take the inflated index); `queryLines(src:ByteSource,index:TabixIndex,contig:string,start:number,end:number):Promise<string[]>` returns whole lines overlapping the 0-based half-open range, after contig-name normalization.
- [ ] **Step 1:** Tests: `inflate` of `plain.bed.gz` equals the original text; `inflate` of a BGZF file with 3 blocks equals `zcat` output; `parseTbi` and `parseCsi` on the fixture list the same contigs; `queryLines(...,'chr1',999,2000)` and `queryLines(...,'1',999,2000)` return exactly the fixture records at POS 1000 to 2000; a URL source served by a stub `fetch` that ignores `Range` still returns correct bytes; truncated BGZF throws `Error` with message containing `BGZF`.
- [ ] **Step 2:** Run `npx vitest run tests/genome-bgzf.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. BGZF block size from the `BC` extra field (BSIZE+1). Inflate each block with `DecompressionStream('deflate-raw')`. TBI and CSI binning per the SAM spec section 5; use the linear index (TBI) or `loffset` (CSI) to skip chunks ending before the query.
- [ ] **Step 4:** Run the test file. Expected: PASS.
- [ ] **Step 5:** Commit `Add BGZF and tabix readers for the genome view`.

### Task 3: Text parsers

**Files:**
- Create: `src/genome/contigs.ts`, `src/genome/parsers.ts`, `src/genome/vcf.ts`
- Test: `tests/genome-parsers.test.ts`

**Interfaces:**
- Produces:
  - `normContig(name:string):string` (strips `chr`, maps `M`/`MT` to `MT`).
  - `interface Interval{contig:string;start:number;end:number;name?:string}` (0-based half-open, `contig` as written in the file).
  - `parseRegions(text:string):{intervals:Interval[];depth:Float32Array}` for mosdepth `regions.bed` (4 or 5 columns, last is mean).
  - `parseThresholds(text:string):{thresholds:number[];bases:Uint32Array}` (row-major intervals × thresholds, from the `#chrom start end region 10X 20X` header).
  - `parseWide(text:string):{samples:string[];intervals:Interval[];depth:Float32Array}` (row-major samples × intervals).
  - `parseBed(text:string):Interval[]`.
  - `interface Transcript{gene:string;id:string;contig:string;strand:'+'|'-';exons:[number,number][];mane:boolean;coding:number}`; `parseGenes(text:string,format?:'gtf'|'gff3'):Map<string,Transcript>` keyed by upper-case gene symbol, one transcript per gene: `MANE_Select` tag, else longest coding length, else longest.
  - `interface PedRow{family:string;sample:string;sex:0|1|2;affected:0|1|2}`; `parsePed(text:string):PedRow[]`.
  - `interface VcfHeader{samples:string[];contigs:string[]}`; `parseVcfHeader(text:string):VcfHeader`.
  - Genotype codes: `0` no-call, `1` hom-ref, `2` het, `3` hom-alt, `4` filtered (FILTER not `PASS` or `.`).
  - `interface VariantBlock{pos:Int32Array;ref:string[];alt:string[];id:string[];gt:Uint8Array;dp:Int32Array;gq:Int32Array;ad:string[]}` (row-major records × samples for `gt`, `dp`, `gq`, `ad`; missing numbers `-1`).
  - `parseVcfLines(lines:string[],header:VcfHeader,samples:number[]):VariantBlock` where `samples` maps cohort sample order to VCF column (`-1` when absent, giving no-call).
  - Every parser returns or accepts a `warnings:string[]` sink as last optional argument; malformed lines add a warning naming the line number and are skipped.
- [ ] **Step 1:** Tests: each parser on a 3-line fixture with exact values; CRLF input and `#` comment lines give identical results (Review Focus 1); GTF picks the `MANE_Select` transcript over a longer one; GFF3 and GTF give the same `Transcript` for the same gene; `normContig('chrM')===normContig('MT')`; VCF `0/1`, `1|1`, `./.`, `0`, multi-allelic `1/2` (het) and a FILTER `LowQual` record (code 4) decode as specified.
- [ ] **Step 2:** Run `npx vitest run tests/genome-parsers.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add mosdepth, BED, GTF, PED and VCF parsers`.

### Task 4: Cohort model and statistics

**Files:**
- Create: `src/genome/cohort.ts`, `src/genome/types.ts`
- Modify: `docs/reference/statistics.md` (new "Genome view" section)
- Test: `tests/genome-cohort.test.ts`

**Interfaces:**
- Consumes: Task 3 types.
- Produces:
  - `MAX_CELLS=50_000_000`.
  - `interface SampleInput{name:string;regions:{intervals:Interval[];depth:Float32Array};thresholds?:{thresholds:number[];bases:Uint32Array}}`.
  - `interface Column{interval:Interval;gene?:string;exons:number[];strand?:'+'|'-';group:number}`.
  - `interface Cohort{samples:string[];columns:Column[];depth:Float32Array;thresholds:number[];bases?:Uint32Array;ped:Map<string,PedRow>;warnings:string[]}`.
  - `buildCohort(samples:SampleInput[],opts:{targets?:Interval[];genes?:Map<string,Transcript>;ped?:PedRow[]}):Cohort`. Reference intervals: `targets`, else the interval list shared by the most samples (ties: first). Mismatched samples dropped with a warning naming them. Throws `Error` mentioning both sizes when samples × columns > `MAX_CELLS`. Contig order is first appearance in the reference. Exon numbers follow transcript order. Intervals with no gene get `gene` undefined.
  - `sampleStats(c:Cohort,top:number):{mean:Float32Array;covered:Float32Array}`: mean of interval mean depths; fraction of intervals with depth ≥ `top`.
  - `cohortStats(c:Cohort,thresholds:number[]):Float32Array` (columns × thresholds): fraction of samples with depth ≥ each threshold.
  - `depthClass(d:number,thresholds:number[]):number` (0 below the first, thresholds.length at or above the last).
  - `columnsFor(c:Cohort,genes:string[]|null):number[]` (case-insensitive; unknown symbols returned separately as `{cols:number[];unknown:string[]}`).
- [ ] **Step 1:** Tests: a 3-sample cohort with one mismatched sample drops it with a warning naming it; an interval spanning exons 3 and 4 gets `exons:[3,4]`; a minus-strand gene's first column carries the highest exon number; `chr1` targets with `1` regions match; 50,000,001 cells throws; `sampleStats` and `cohortStats` exact values on a 2 × 3 fixture; an all-zero sample gives mean 0, covered 0, no NaN (Review Focus 5).
- [ ] **Step 2:** Run `npx vitest run tests/genome-cohort.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Document the three formulas and denominators in `statistics.md`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add genome cohort model and coverage statistics`.

### Task 5: Persistent genome worker

**Files:**
- Create: `src/genome-worker.js`, `src/genome/worker-client.ts`, `src/genome/load.ts`
- Test: `tests/genome-worker.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 4.
- Produces:
  - `interface CoverageEntry{name?:string;regions:GenomeInput;thresholds?:GenomeInput}`.
  - `interface GenomeSources{coverage:CoverageEntry[]|FileList|GenomeInput;targets?:GenomeInput;genes?:GenomeInput;variants?:{vcf:GenomeInput;index?:GenomeInput};pedigree?:GenomeInput}` (a single `GenomeInput` for `coverage` is the wide TSV).
  - `pairCoverage(files:File[]):CoverageEntry[]` pairing by prefix after removing `.regions.bed`, `.thresholds.bed` and optional `.gz`; unpaired thresholds files warn.
  - `loadCohort(src:GenomeSources):Promise<Cohort>` and `queryVariants(cohortSamples:string[],contig:string,start:number,end:number,limit:number):Promise<{block:VariantBlock;total:number;warnings:string[]}>`, both plain async functions in `load.ts` that run in the worker or on the main thread.
  - `class GenomeWorker{constructor(source?:WorkerSource,enabled?:boolean);load(src:GenomeSources):Promise<Cohort>;variants(contig:string,start:number,end:number,limit?:number):Promise<{block:VariantBlock;total:number;warnings:string[]}>;cancel(kind?:'load'|'variants'):void;destroy():void}`. One worker for the viewer's life. Each message carries `{id,kind}`. `cancel` rejects the pending promise with `AbortError` and ignores later replies for that id. The worker keeps the open VCF source and parsed index between `variants` calls. `enabled=false` or no `Worker` runs `load.ts` on the main thread. Typed arrays are transferred.
  - Spawn order mirrors `spawnWorker`: factory, URL, inlined `__MSA_GENOME_WORKER__`, `new URL('./genome-worker.js',import.meta.url)`.
- [ ] **Step 1:** Tests (with `enabled=false`, plus one test with a fake `Worker` class): load a 2-sample mosdepth fixture; `pairCoverage` pairs `a.regions.bed.gz` with `a.thresholds.bed.gz`; a second `variants` call does not re-read the index (count `read` calls on a spy source); cancel then late reply resolves nothing; `variants` with limit 2 on 3 records returns `total:3` and 2 records; a VCF with no matching sample names gives an all-no-call block and one warning with the count (Review Focus 2).
- [ ] **Step 2:** Run `npx vitest run tests/genome-worker.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add persistent genome worker`.

### Task 6: Matrix renderer

**Files:**
- Create: `src/genome/renderer.ts`, `src/genome/colors.ts`
- Test: `tests/genome-renderer.test.ts`

**Interfaces:**
- Consumes: `prepareCanvas` (Task 1), `Cohort`, `VariantBlock`, `depthClass` (Task 4).
- Produces:
  - `interface MatrixView{cohort:Cohort;rows:number[];cols:number[];mode:'depth'|'variant';color:'class'|'continuous';thresholds:number[];variants?:VariantBlock;x:number;y:number;cw:number;rh:number;proportional:boolean;dark:boolean;selected:Set<number>;pinned:number}`.
  - `columnX(v:MatrixView):Float64Array` (cumulative x per visible column, 2 px gap between gene groups, proportional widths when set, min 3 px).
  - `class MatrixRenderer{matrix(canvas,v,w,h):void;genes(canvas,v,w,h):void;samples(canvas,v,w,h,stats):void;cohort(canvas,v,w,h,stats):void;hit(v,x,y):{row:number;col:number}|null}`. Draws only visible rows and columns (binary search on `columnX`).
  - `colors.ts`: `depthColors(dark:boolean,n:number):string[]`, `continuous(dark:boolean,d:number,max:number):string`, `genotypeColors(dark:boolean):string[]` (5 entries, codes 0 to 4). Every color passes 3:1 contrast against the theme background (reuse the check in `tests/ink-contrast.test.ts`).
- [ ] **Step 1:** Tests with the Proxy context from `tests/renderer.test.ts`: a 2,000 × 5,000 cohort draws at most `ceil(h/rh)+1` rows × visible columns `fillRect` calls; `hit` returns the cell under a point across a group gap; proportional `columnX` is monotonic; colors pass contrast.
- [ ] **Step 2:** Run `npx vitest run tests/genome-renderer.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Batch cells of one color per row into one path where it cuts calls.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add genome matrix renderer`.

### Task 7: GenomeViewer core

**Files:**
- Create: `src/genome/viewer.ts`, `src/genome/state.ts`
- Test: `tests/genome-viewer.test.ts`

**Interfaces:**
- Consumes: Tasks 4 to 6.
- Produces:
  - `interface GenomeViewerOptions{worker?:boolean;workerUrl?:WorkerSource;thresholds?:number[];mode?:'depth'|'variant';color?:'class'|'continuous';proportional?:boolean;cellWidth?:number;rowHeight?:number;theme?:'light'|'dark'|'auto';fetchInit?:RequestInit}`.
  - `type SortKey='name'|'mean'|'covered'|'family'|'affected'`.
  - `interface GenomeState{genes:string[]|null;mode:'depth'|'variant';thresholds:number[];sort:SortKey;descending:boolean;filter:string;pinned:string|null;selected:string[];x:number;y:number}`.
  - `interface GenomeCell{sample:string;column:Column;depth:number;bases?:{threshold:number;fraction:number}[];variant?:{pos:number;ref:string;alt:string;id:string;gt:number;dp:number;gq:number;ad:string}}`.
  - `class GenomeViewer{load(src:GenomeSources):Promise<void>;showGenes(symbols:string[]|null):Promise<void>;setMode(m:'depth'|'variant'):Promise<void>;setThresholds(t:number[]):void;setOptions(o:Partial<GenomeViewerOptions>):void;sortSamples(k:SortKey,descending?:boolean):void;filterSamples(text:string):void;pinSample(name:string|null):void;selectSamples(names:string[]):void;getState():GenomeState;setState(s:Partial<GenomeState>):Promise<void>;getCohort():Cohort|null;exportTsv():string;exportPng():Promise<Blob>;on(type,fn):()=>void;destroy():void}`.
  - Events: `load` (Cohort), `cellclick` (GenomeCell), `selectionchange` (string[]), `warning` (string[]), `state` (GenomeState), `error` (Error).
  - `createGenomeViewer(el:HTMLElement,opts?:GenomeViewerOptions):GenomeViewer`.
  - `setMode('variant')` with `genes` null rejects with `Error('Variant mode needs a gene selection.')`. Variant queries span each shown gene's transcript start to end, limit 5,000, and emit a warning with the total when truncated.
  - `exportTsv`: header `sample` then one column per visible column labeled `gene:exN contig:start-end` (1-based start); rows in display order; depth with 1 decimal, or GT strings in variant mode.
- [ ] **Step 1:** Tests (jsdom, `worker:false`): load fixture, `getState()` defaults (`thresholds:[10,20]`, `mode:'depth'`, `sort:'name'`); `showGenes(['brca1'])` matches `BRCA1` and `showGenes(['NOPE'])` emits a warning and keeps the state (Review Focus 4); `sortSamples('mean')` puts the all-zero sample last; `setMode('variant')` without genes rejects with the message above; `exportTsv()` first line exact; `setState(getState())` round-trips; `destroy()` terminates the worker and removes DOM.
- [ ] **Step 2:** Run `npx vitest run tests/genome-viewer.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Redraw on `requestAnimationFrame`. Scroll with a sized spacer element, as the alignment grid does.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add GenomeViewer`.

### Task 8: Toolbar, detail panel and keyboard

**Files:**
- Create: `src/genome/controls.ts`, `src/genome/detail.ts`
- Modify: `src/style.css` (`.ak-genome*` rules using `--ak-*` tokens), `src/genome/viewer.ts`
- Test: `tests/genome-controls.test.ts`, `tests/genome.spec.ts`

**Interfaces:**
- Consumes: Task 7 API, `selects.ts` themed selects.
- Produces: toolbar controls with `data-action` values `gene` (text box with datalist of symbols), `mode`, `thresholds` (comma-separated number box), `color`, `proportional`, `sort`, `filter`, `export-tsv`, `export-png`; a detail panel `.ak-genome-detail` with `role="region"` and `aria-label="Cell details"`. The variant mode control is disabled with a `title` explaining the gene requirement while no genes are shown. Arrow keys move the focused cell; Enter opens details; Escape closes them. The UI shows "Synthetic data" only when the caller passes `options.label`.
- [ ] **Step 1:** Unit tests: thresholds box `"30, 10"` sets `[10,30]`, `"abc"` leaves the value and marks the box `aria-invalid="true"`; mode disabled with no genes. Playwright `tests/genome.spec.ts` on `/examples/genome/` (page made in Task 10; write the spec now, run it after Task 10): gene jump, sort by mean, cell click shows depth, mode switch to variant shows genotype colors, TSV download name `genome-matrix.tsv`, and the axe check from `tests/accessibility.spec.ts` with zero violations.
- [ ] **Step 2:** Run `npx vitest run tests/genome-controls.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add genome toolbar and detail panel`.

### Task 9: Package entries, wrappers and builds

**Files:**
- Create: `src/genome.ts`, `src/genome-integration.ts`, `src/genome-react.tsx`, `src/genome-svelte.ts`, `src/svelte/GenomeViewer.svelte`, `src/genome-vue.ts`, `src/genome-element.ts`, `src/genome-global.ts`
- Modify: `package.json` (`exports`, `sideEffects`), `scripts/build.mjs`, `scripts/size-budget.json`, `knip.json`, `deno.json` (`publish.exclude` adds the wrapper files), `tests/package-entries.test.ts`, `scripts/check-package*` consumer checks
- Test: `tests/genome-integrations.test.ts`

**Interfaces:**
- Consumes: Task 7, `sameOptions` and `ElementBase` (Task 1).
- Produces:
  - Exports: `./genome` → `dist/genome.js`, `./genome/react` → `dist/genome-react.js`, `./genome/svelte` → `dist/genome-svelte.js`, `./genome/vue` → `dist/genome-vue.js`, `./genome/element` → `dist/genome-element.js`, `./genome-worker.js`, `./msa-genome.global.js` (global name `MsaGenome`, inlines the worker via `__MSA_GENOME_WORKER__`), `./svelte/GenomeViewer.svelte`.
  - `mountGenome(el,props:GenomeProps)` in `genome-integration.ts` with `GenomeProps{sources?:GenomeSources;options?:GenomeViewerOptions;onReady?;onLoad?;onCellClick?;onSelectionChange?;onWarning?;onError?}`; `update` reloads only when `sources` identity changes and calls `setOptions` only when `sameOptions` is false.
  - React `GenomeViewer` component, Svelte action `genomeViewer`, Vue `GenomeViewer` component, custom element `<msa-genome>` with events `genome-ready`, `genome-load`, `genome-cellclick`, `genome-selection`, `genome-warning`, `genome-error`.
  - Size budgets: start each new entry at the built size rounded up to the next 1 KiB plus 10%.
- [ ] **Step 1:** Update `tests/package-entries.test.ts` expected entry list to append the five genome entries; add `tests/genome-integrations.test.ts` mirroring `tests/integrations.test.ts` for `mountGenome` and the element; SSR test imports every genome entry in node without throwing.
- [ ] **Step 2:** Run `npx vitest run tests/package-entries.test.ts tests/genome-integrations.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run check && npm run check:quality && npm run build && npm run check:package`. Expected: all pass.
- [ ] **Step 5:** Commit `Add genome package entries and framework wrappers`.

### Task 10: Demo, docs and performance

**Files:**
- Create: `demo/genome-fixtures.ts`, `examples/genome/index.html`, `examples/genome/main.ts`, `docs/reference/genome.md`, `scripts/genome-benchmark.mjs` (or an added case in the browser benchmark)
- Modify: `vite.config.*` (input `genome`), `README.md` (reference table row; scope note: "The genome view shows coverage and genotype calls as given in the input files. It does not interpret them."), `CHANGELOG.md` (Unreleased), `docs/performance.md`
- Test: `tests/genome-fixtures.test.ts`, run `tests/genome.spec.ts`

**Interfaces:**
- Produces: `syntheticCohort(seed:number,samples=300,exons=1200):{sources:GenomeSources}` building in-memory mosdepth text for every sample, one GTF with 40 genes, a 60-sample batch with depth × 0.6, one exon at depth < 5 in every sample, and a bgzipped VCF with its TBI built in memory (reuse Task 2 code in reverse only if trivial; otherwise ship a small pre-built fixture in `demo/public/genome/`). Deterministic for a seed.
- [ ] **Step 1:** Test: same seed gives identical text; the dropout exon's `cohortStats` at threshold 10 is 0; the batch's mean is about 0.6 of the rest (±0.05).
- [ ] **Step 2:** Run `npx vitest run tests/genome-fixtures.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the generator, the page (header reads "Synthetic data"), the docs page with every public export, README and CHANGELOG.
- [ ] **Step 4:** Run `npm test`, `npx playwright test tests/genome.spec.ts`, `npm run build:demo`. Measure 2,000 × 5,000 scroll in Chromium and 200 × 200,000 load time; record numbers and machine in `docs/performance.md` without broader claims. Expected: tests pass; measurements recorded whether or not they meet the spec targets, with misses listed.
- [ ] **Step 5:** Commit `Add genome demo, docs and measurements`.
