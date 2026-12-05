# Genome browser (`@nuin/genome-browser`)

## Intent

JBrowse 2 is the reference web genome browser. Its users report setup and configuration as the main cost:

- GitHub issue keyword hits: config 630, session and share 187, bundlers 67, setup 64, CRAM 62, mobx-state-tree 60, performance 45, bundle size 12.
- `@jbrowse/react-linear-genome-view` 3.1.0 is 22,875,472 bytes unpacked with 29 runtime dependencies.
- A minimal self-hosted JBrowse 2 setup takes 6 commands plus Node and samtools. Opening `index.html` from disk does not work.

igv.js is the small alternative: one file, 434 KB gzip, no dependencies. Its most discussed open issue is CSP breakage (#1613, 27 comments).

`@nuin/genome-browser` is a fourth package in this repository. It brings JBrowse 2 functionality in stages, with less code, no runtime dependencies and a one-call setup. Release 1 is a linear browser that reads the daily formats (FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph and BAM) straight from static files. Later releases add CRAM, name search, comparative views, structural-variant views and a cohort track.

## Decisions (user)

- Build our own browser that competes with JBrowse 2, as a separately installable package.
- The goals are JBrowse 2 functionality with smaller code, more modern infrastructure and simpler setup.
- Scope: "all", answering the A, B or C choice. That is option C, the staged roadmap toward JBrowse 2 parity, with option B as release 1 (the recommendation the user answered).
- Fable 5.2 may run the complex build steps.

Every other decision below is marked "(my call)" and is open to correction at review.

## Goals

Release 1:

- One call sets the browser up: `createBrowser(element, config)` with a plain-object config, or a `<msa-browser>` tag, or one script file. No server, no CLI step, no build step for the global file.
- Track types and index files are inferred from file names. Explicit fields override the inference.
- Formats: indexed FASTA (`.fai`), bgzip FASTA (`.fai` + `.gzi`), 2bit, GFF3, GTF and BED (plain, gzip or tabix/CSI), BigBed, VCF (plain, gzip or tabix/CSI), BigWig, bedGraph (plain or tabix), BAM (BAI or CSI).
- Local files open by file picker or drop, with their index files.
- A linear view: ruler, locus box, pan, zoom, stacked tracks, track resize, reorder, show and hide, track selector, feature detail on click.
- Alignment track with coverage, pileup, mismatch colors, sort and the default read filter.
- Session state as JSON and in the URL hash, SVG and PNG export from one drawing path.
- React, Svelte 5, Vue, custom element and script-tag builds, like the other three packages.
- Zero-dependency format readers exported for direct use in browsers and Node (my call).

## Non-goals

- A plugin system with runtime-loaded plugins, an admin server, a desktop app.
- Graph genome views, GWAS, LD, MAF, Hi-C in release 1 to 5 (Hi-C is a stage 6 candidate), BLAT and in-silico PCR, R script export, htsget, SPARQL, NCList, JBrowse 1 data.
- Running aligners, callers or indexers in the browser.
- A hosted default genome or any bundled reference data.
- WebGL drawing in release 1. Canvas 2D stays unless a gate below fails with canvas.

## Anti-goals

- Clinical interpretation: no pathogenicity, ACMG, pass/fail or reportable status. VCF fields show as given in the file. Thresholds only choose colors.
- Any request the caller did not ask for: no telemetry, no CDN fetch, no reference lookup by MD5 against EBI or ENA.
- A config language that needs its own documentation site. If a feature needs nested adapter objects, the design is wrong.
- Copying code from igv.js, JBrowse 2, `@gmod/*` packages or htslib.

## Constraints

- Zero runtime dependencies in the published package. WASM codecs are out, because a WASM blob is a bundled dependency in practice (my call).
- Node >= 22 for the CLI (release 2) and for SSR-safe imports. npm only; JSR keeps publishing only the msa-canvas core.
- Browser floor: Chrome 103, Firefox 114, Safari 16.4, set by `DecompressionStream('deflate-raw')` and module workers (Firefox 114, to verify at build) (my call).
- Same version and `v*` tag as the other three packages. The first publish is the lockstep release after release 1 merges, likely 0.8.0, which also removes the deprecated msa-canvas genome and synteny entries (my call).
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Source style matches `src/`: dense, short names, few comments.
- Inputs may be patient data. Nothing leaves the browser except fetches of URLs the caller passes and index URLs derived from them.

## Approaches

Scope (user picked C, with B as release 1):

| Option | Release 1 | Effort estimate (one developer, unmeasured) |
|---|---|---|
| A, tabix core | Linear view; FASTA, GFF3, GTF, BED, VCF | 8 to 10 weeks |
| B, daily set | A plus BAM, BigWig, BigBed, 2bit, bgzip FASTA | 12 to 18 weeks |
| C, staged parity | B, then CRAM, name search, synteny, circular, SV and cohort stages | 27 to 35 weeks plus 6 to 10 for CRAM |

The earlier summary table also put a gene-name index and a prep command in B. The 12 to 18 week estimate does not cover them, so they move to release 2 (my call). BigBed stays in release 1 because it shares the bbi reader with BigWig (about 200 extra lines, estimate).

How to build it:

1. Chosen: new `src/browser/` and `src/formats/` trees in this repository, built into `packages/genome-browser/` by `scripts/build-packages.mjs`. It reuses `genome/source.ts`, `genome/bgzf.ts`, `genome/tabix.ts`, `synteny/fai.ts`, `synteny/bed.ts`, `synteny/axis.ts`, `canvas.ts`, `lifecycle.ts`, `selects.ts` and the worker pattern.
2. Wrap igv.js. It is MIT and one file, but the result would be 434 KB gzip before our code, and it would not be our own browser.
3. Use the `@gmod/bam`, `@gmod/bbi` and `@gmod/cram` readers. Each has 2 to 4 runtime dependencies, which breaks the zero-dependency rule.

## Roadmap

Each stage is its own release with its own spec and plan. Only release 1 is designed in detail here. Order is my call.

1. Linear browser with the daily formats (this document).
2. Setup and navigation: `genome-browser prep` (sort, bgzip and index GFF3, GTF, BED, VCF and bedGraph with Node's zlib; write a gene-name index), `genome-browser check <url>` (tests Range, CORS and index presence on a host), gene-name search across unloaded tracks, cytoband ideogram, highlights, multi-region view, 3 and 6 frame translation, JBrowse 2 `config.json` import for assemblies and the common track types.
3. CRAM. Entry check: read the block method bytes of the CRAM files the first users hold, then pick 3.0 only (gzip, rANS 4x8, about 1,700 lines estimate) or 3.0 plus 3.1 codecs (rANS Nx16, arithmetic, fqzcomp, name tokeniser, about 1,300 to 1,800 more). bzip2 and lzma blocks are hand-written or rejected with a named error, decided at that check. The reference sequence comes only from the assembly the caller passes.
4. Comparative: a linear synteny view (stacked linear views joined by ribbons) and a dot plot inside the browser, reading PAF and `.syn` through the synteny-canvas parsers, plus new delta, chain and MashMap parsers. The synteny-canvas renderers assume one target window, so this stage writes new track renderers.
5. Structural variants: BEDPE, an SV table, a circular whole-genome view with chords, a breakpoint split view, and split-read and mate arcs in the alignment track.
6. Cohort and density: the genome-canvas cohort matrix as a track, VCF sample rows, multi-BigWig tracks, Hi-C (`.hic` v8 and v9) as a candidate.

## Release 1 design

### Package and entries

`@nuin/genome-browser` exports:

- `.`: `GenomeBrowser`, `createBrowser`, types.
- `./react`, `./svelte`, `./svelte/GenomeBrowser.svelte`, `./vue`, `./element` (`<msa-browser>`), `./style.css`.
- `./browser-worker.js` and `./genome-browser.global.js` (global `MsaBrowser`, worker inlined).
- `./formats`: `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader`, `GffReader`. Each takes a byte source (URL, `File`, `Blob`, `ArrayBuffer`) and works in Node through `fs.openAsBlob` (my call).

The msa-canvas root package does not export the browser (same rule as the 0.7.0 split). Shared modules are bundled into the package. No bin in release 1.

### Setup

```js
const browser = await createBrowser(el, {
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38.2bit', aliases: 'https://data.example.org/hg38.aliases.txt' },
  tracks: [
    'https://data.example.org/genes.gff3.gz',
    { url: 'https://data.example.org/sampleA.bam', name: 'Sample A' },
    { url: 'https://data.example.org/atac.bw', type: 'signal', color: '#2a7' },
  ],
  locus: 'chr17:43,044,295-43,125,483',
})
```

- A track is a URL string, or an object with `url` or `file`, and optional `index`, `type`, `name`, `id` and display options.
- A track string is always a URL, resolved against the page URL. `genome/source.ts` treats a bare relative string as inline text, so the browser resolves strings before building a source. Inline text needs `{ text }`.
- Track `id` default: the caller's `id`, else an 8-hex FNV hash of the URL without its query string, or of a local file's name and size. Hash IDs survive reorder and reload, and keep file names out of the URL hash. The docs recommend explicit IDs (my call).
- `createBrowser` returns a promise that resolves after the contig list loads. `genome-integration.ts` creates its viewer synchronously, so the browser wrappers call `onReady` after the promise resolves.
- Inference by suffix, case-insensitive, after removing a query string:

| Suffix | Type | Index tried, in order |
|---|---|---|
| `.bam` | alignment | `.bam.bai`, `.bai` (replacing `.bam`), `.bam.csi` |
| `.vcf.gz`, `.vcf.bgz` | variant | `.tbi`, `.csi` appended |
| `.gff3.gz`, `.gff.gz`, `.gtf.gz`, `.bed.gz`, `.bedgraph.gz` | feature or signal | `.tbi`, `.csi` appended |
| `.vcf`, `.gff3`, `.gff`, `.gtf`, `.bed`, `.bedgraph` | as above | none, loaded whole |
| `.bb`, `.bigbed` | feature | built in |
| `.bw`, `.bigwig` | signal | built in |
| `.fa`, `.fasta`, `.fna` | sequence | `.fai` |
| `.fa.gz`, `.fasta.gz`, `.fna.gz` | sequence | `.fai` and `.gzi` |
| `.2bit` | sequence | built in |

- A `.gz` file without a tabix or CSI index loads whole, if it is under the plain-file cap.
- Plain-file cap: 64 MiB decompressed (my call). Above it the track shows the `too-large` error with the `bgzip` and `tabix` commands.
- Local files: `{ file, index }` with `File` objects, or a drop of several files. Index files pair with data files by name.

### Assembly and reference names

- `assembly.sequence` gives contig names and lengths (from `.fai` or the 2bit index). A `chromSizes` URL is accepted when there is no sequence. Without sequence, alignment tracks draw reads without mismatch or allele colors; there is no MD-tag fallback in release 1 (my call).
- `assembly` is optional. Without it, the contig list comes from the first track that carries lengths: BAM `@SQ`, VCF `##contig` with `length`, the bbi chromosome tree or a `.fai`. A FASTA or 2bit file dropped while no sequence is set becomes the assembly sequence. A lone BAM URL is a valid config. The assembly cannot change after that; a new assembly needs a new browser (my call).
- `aliases` is a URL or an object. The file format is tab-separated, first column canonical, the rest aliases (the JBrowse RefNameAliasAdapter layout).
- Each track maps its file's contig names (from the index, header or first records) to canonical names: exact match, then aliases, then the existing `chr` prefix rule (`normContig`). The browser passes the file's own contig name to every query. `tabix.ts` lines 12, 15 and 77 apply `normContig` before any exact match, so its lookup tries the exact name first in release 1.
- A track with no matching contig at the locus shows the `contig` error naming the file's first 5 contig names.

### Tracks

Sequence:

- Bases as letters at 7 or more px per base, colored blocks down to 0.5 px per base, hidden above that (my call).
- Forward strand row and reverse complement row. 2bit soft-mask shows as lowercase.

Feature (GFF3, GTF, BED3 to BED12, BigBed):

- GFF3 assembles features by `ID` and `Parent`, with any depth and multiple parents. Features with the same `ID` on several lines (split CDS) join into one feature.
- GTF groups by `transcript_id`, then by `gene_id`. GTF has no Parent links, so genes are built from the transcript groups.
- Window rule: a tabix query returns only lines overlapping the window. A gene or transcript overlapping the window has its own line returned, so its extent and intron line are drawn from that line. Exons outside the window are not visible and are not fetched. Feature detail runs a second query over the feature's full extent and shows every child.
- BED12 blocks and `thickStart`/`thickEnd` draw exons and CDS. `synteny/bed.ts` `parseBed9` has no thick fields, so release 1 adds them. BigBed extra autoSql fields show in the detail panel.
- Display modes: expanded (packed rows, labels when room), collapsed (one row), density (histogram per pixel bin). Density applies when the window holds more than 5,000 features or rows exceed the track height (my call).
- Row assignment is cached per feature ID, so features do not change rows while panning.
- Each tabix feature track has a visibility window (default 5 Mb, my call). Wider views show "Zoom in or load anyway". "Load anyway" fetches up to the per-query byte cap.

Variant (VCF):

- Parses CHROM, POS, ID, REF, ALT, QUAL, FILTER and INFO. Sample columns are kept as text for the detail panel only. Sample rows wait for stage 6.
- Span: POS to POS + len(REF) minus 1; for symbolic ALT (`<DEL>`, `<DUP>`, `<INV>`, `<INS>`, `<CNV>`) INFO `END`, then `SVLEN`. `tabix.ts` line 66 ends records by `END` only, so its overlap filter gets the same `SVLEN` rule. BND records draw as a point; the mate locus shows in the detail panel as a link that moves the view.
- Colors by variant class only: SNV, MNV, insertion, deletion, symbolic SV, BND.
- Density fallback above 5,000 records in the window. Visibility window default 1 Mb (my call).
- Detail panel lists every INFO key with its `##INFO` description.

Signal (BigWig, bedGraph):

- BigWig picks the coarsest zoom level whose bin is no wider than one pixel, and reads raw data below the finest zoom level.
- Summary per pixel: mean (default), max or min. Styles: bars (default), line, points. Negative values draw below a zero line.
- Scale: autoscale to the visible maximum, or fixed `min` and `max`. The scale range shows at the track's top-left.

Alignment (BAM):

- Records decode in the worker into typed arrays: start, end, flag, MAPQ, strand, CIGAR ops, mismatch positions against the reference window, read name offset, mate locus.
- Default filter drops unmapped (0x4), QC-fail (0x200) and duplicate (0x400) reads. Secondary and supplementary reads stay. Options hide secondary, hide supplementary and set a minimum MAPQ.
- Coverage histogram over all reads that pass the track filter. It counts aligned bases (CIGAR M, = and X). Deletions, insertions and soft clips are not counted. Both mates count where they overlap. This matches `samtools depth -a -g SECONDARY` under the default filter (my call). A position whose non-reference allele fraction is at least 0.2 colors its bar by base (threshold sets color only).
- Pileup: reads packed into rows. Downsampling keeps at most 100 reads starting in each 100 bp bucket, chosen by a hash of the read name so the choice is stable while panning (my call). Coverage counts reads before downsampling.
- Rows that exceed the track height shrink from 10 px to 4 px, then to 1 px. Rows still beyond the height are cut, and the track shows "+N rows hidden". Tracks do not scroll inside, because the vertical wheel belongs to the page. Resizing the track shows more rows. Export draws the rows on screen (my call).
- Drawing: mismatches by base color when at least 1 px per base; insertions as a mark; deletions as a line with the length when it fits; soft clips hidden by default.
- Sort at the center line by base, strand or MAPQ. Color by strand (default) or MAPQ.
- Visibility window default 30 kb (my call). Wider views show "Zoom in to see reads".
- Detail panel: name, flag decoded to words, position, MAPQ, CIGAR, mate, tags as given.

### Data access

- `CachedSource` is a new byte source for the browser. Reads take an `AbortSignal` and are split into 64 KiB pages. Missing runs of adjacent pages go out as one Range request. A page already in flight is awaited, not refetched. Pages live in an LRU cache of 64 MiB per browser (sizes are my call).
- A 200 answer to a Range request reads `Content-Length` first. Above the plain-file cap, the body is cancelled and the track shows `no-range`. `source.ts` lines 27 and 28 buffer the whole body on a 200, which the browser does not reuse. The `ByteSource` used by genome-canvas and synteny-canvas does not change.
- Decoded BGZF blocks live in a second LRU of 32 MiB keyed by compressed offset. `bgzf.ts` has no cache hook, so the browser adds a block reader that inflates per block through that cache.
- BAI is a new reader. `tabix.ts` CSI parsing accepts an empty aux field so BAM `.csi` works. Virtual offsets stay doubles, which holds to 128 GiB compressed.
- `.gzi` maps uncompressed FASTA offsets to BGZF blocks.
- bbi reader: header, zoom headers, chromosome B+ tree, R-tree search, bedGraph, variable-step and fixed-step sections, zoom records, BigBed records. Byte order comes from the magic number.
- 2bit: version 0 and version 1 (64-bit offsets), N blocks, mask blocks.
- Fetch policy, set by the browser: no redirect is followed. Every fetch uses `redirect: 'manual'`, and an `opaqueredirect` response becomes the `redirect` error. A rejected fetch (TypeError) becomes the `cors` error, since CORS and network failures look the same to the page (my call). `fetchInit` (credentials, headers) goes only to the page origin and `allowOrigins`, as in `genome/source.ts`. genome-canvas and synteny-canvas keep their current redirect behavior in release 1 (my call).

### Worker and jobs

- One persistent module worker per browser holds the open files, caches and parsed indexes. `worker: false` runs the same code on the main thread.
- A job carries a track ID and a window. A new job for a track aborts that track's previous job (AbortController on its fetches plus a generation check). Jobs for different tracks run concurrently.
- Results come back as transferable typed arrays plus small objects. The main thread never parses file text.
- The fetched window is the visible window plus one window width on each side, so short pans draw from memory.
- A worker pool is left to the builder, triggered only by a failed frame gate.

### View and interaction

```
+------------------------------------------------------------------+
| [chr17:43,044,295-43,125,483  ]  [-] [+]  [Tracks] [Export]      |
+--------------+---------------------------------------------------+
|              | 43.05 Mb       43.07 Mb       43.09 Mb      43.11  |  ruler
+--------------+---------------------------------------------------+
| Sequence   : | ACGTTGCAAT... (letters when zoomed in)            |
| Genes      : | ---##----#-------###---> BRCA1                    |
| Sample A   : | coverage  .:|||||:.                               |
|              | reads     ===>   <===   ===>                      |
| ATAC       : | signal    _.-^^-._                                |
| Variants   : | |   |   [=== DEL ===]                             |
+--------------+---------------------------------------------------+
```

- Locus box accepts `chr1:100-200`, `chr1:1,000-2,000`, `chr1:1.5M-1.6M`, `chr1:12345` (centers a 100 bp window), `chr1` (whole contig), and names of features already loaded. Aliases apply.
- Pan: drag, horizontal wheel or trackpad, Left and Right keys. Zoom: Ctrl or Cmd plus wheel, pinch, double-click (2x at the point), the zoom buttons, `+` and `-` keys, and drag on the ruler to zoom to a region. Plain vertical wheel scrolls the page (my call).
- Limits: one contig per view in release 1. Maximum zoom 20 px per base. Minimum zoom shows the whole contig.
- Track label column: name, menu (height, display mode, color, sort, filters, remove). Drag the bottom edge to resize. Drag the label, or Alt+Up and Alt+Down, to reorder.
- Track selector: lists configured tracks with show and hide, adds a track by URL, adds local files.
- Feature detail: a side panel. All file text is set with `textContent`.
- Runtime API: `addTrack`, `removeTrack`, `setLocus`, `getLocus`, `getState`, `setState`, `exportSvg`, `exportPng`, `on(event)` for `locus`, `select`, `error` and `state`.
- Keyboard and screen-reader access follow the existing packages: labelled controls, focusable tracks, axe checks in Playwright.

### Drawing and export

- Each track draws into its own canvas through a `Painter` interface (rect, line, path, text, clip). A canvas painter draws to screen. An SVG painter writes the same calls as SVG text. SVG export runs the track draw code once with the SVG painter, so there is one drawing path. igv.js keeps two.
- PNG export composites the track canvases at a chosen pixel ratio.
- Colors come from the `--ak-*` tokens plus a fixed base palette for A, C, G, T and N.

### Session and sharing

- `getState()` returns `{ v: 1, locus, tracks: [{ id, visible, height, mode, ...displayOptions }] }`. `setState` applies it.
- With `hash: true` the URL hash holds the locus, the visible track IDs and display options. It never holds URLs or file names, because signed URLs and sample names would leak into every shared link. A page that wants shareable links maps track IDs to its own config.
- `exportSession()` returns JSON that includes URLs, for a user who saves it on purpose. `File` tracks appear as `{ local: name }` and must be reopened. The docs say exported sessions contain URLs.

### Errors

Each track shows its own error in place, with the fix. `on('error')` reports the same object: `BrowserTrackError` with `code`, `trackId`, `message`, `fix`.

| Code | Cause | Fix text names |
|---|---|---|
| `cors` | fetch rejected: CORS or network failure | the headers: `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length` |
| `no-range` | 200 to a Range request on a file above the plain-file cap | enable byte ranges on the host |
| `redirect` | the server answered with a redirect | use the final URL |
| `no-index` | no index at the inferred URLs | the URLs tried and the command (`samtools index`, `tabix -p vcf`, `tabix -p gff`, `tabix -p bed`) |
| `too-large` | plain file above the cap | `bgzip` and `tabix` commands |
| `contig` | no contig matches | the file's first 5 contig names and the `aliases` option |
| `format` | parse failure | byte offset or line number |

### Hostile input

Every reader has bounds checked before allocation (values are my call):

- Index counts (references, bins, chunks, zoom levels, B+ tree and R-tree nodes) cannot exceed what the file size allows. Tree walks stop at depth 64 and 1,000,000 visited nodes, and detect cycles.
- BAM record size up to 16 MiB, CIGAR ops per read up to 1,000,000.
- Decompressed bytes per query up to 256 MiB. Records per query up to 1,000,000, then the track says it truncated.
- Text lines up to 16 MiB, as in `synteny/paf.ts`. GFF Parent cycles are detected and broken.
- 2bit sequence and block counts are checked against the file size.
- A fuzz test mutates each fixture and requires every read to finish within a time budget and to fail only with `BrowserTrackError`.

### CSP

- The ESM build loads `browser-worker.js` from the package URL, which needs `worker-src 'self'` or the bundler's output origin.
- The global file creates its worker from a blob, which needs `worker-src blob:`.
- `worker: false` runs under any CSP. No `eval`, no `new Function`. The reference page has a CSP section with the exact headers.

### Clean-room rule

- Readers are written from the hts-specs (SAMv1, CSIv1, tabix, CRAMv3, CRAMcodecs), the UCSC 2bit FAQ, Kent et al. 2010 and its supplementary tables for bbi, and the bgzip manual for `.gzi`.
- Implementers do not open the source of igv.js, JBrowse 2, `@gmod/*` packages or htslib.
- `scripts/similarity-audit.mjs` adds igv.js, jbrowse-components and the `@gmod` readers (bam, bbi, cram, tabix, twobit, indexedfasta, bgzf-filehandle) as corpora. `docs/source-similarity-audit.md` records the result before release.

### Acceptance gates

Measured by a new `npm run benchmark:genome-browser` in Chromium headed, on the Mac that runs the build (`docs/performance.md` records an M1 Ultra and an M3 Max). The result records the machine model and display refresh rate. Headless numbers are recorded but not gated, because headless frame timing ran at 25 ms in the synteny work for reasons not found. All gates block the release 1 merge. The size gate also runs in CI through `check:size`. All thresholds are my call.

- Size: `genome-browser.global.js` at most 200 KB gzip with all release 1 formats and the worker inlined (igv.js: 434 KB). Each entry gets a row in `packages/genome-browser/size-budget.json` from its first measurement.
- BAM at depth: 100x paired 150 bp reads over a 30 kb window (about 20,000 reads). Worker decode and layout at most 1 s after fetch. Pan frames p95 at most 16 ms.
- Amplicon: 10,000x over 2 kb. Coverage equals `samtools depth -a` at every position. Pan frames p95 at most 16 ms with downsampling.
- 20 mixed tracks at one locus: pan frames p95 at most 16 ms.
- A 250 Mb contig with a BigWig: first draw at most 200 ms after the zoom-level fetch.

### Demo, docs and tests

- Demo page `/examples/browser/` with a synthetic assembly (2 contigs, generated from a fixed seed), genes in GFF3, variants in VCF, simulated reads in BAM, a signal in BigWig and the sequence in 2bit, all same-origin under `demo/public/browser/`, labelled synthetic, under 10 MB total. `scripts/browser-fixtures.sh` rebuilds them.
- Conformance tests compare each reader with an independent tool on fixtures: `samtools view` and `samtools depth`, `bcftools query`, `tabix`, `bigWigToBedGraph`, `bigBedToBed`, `twoBitToFa`. Expected outputs are committed as text.
- Vitest units per reader and per track layout. Playwright on Chromium and WebKit: load, locus entry, pan, zoom, track menu, selector, detail panel, hash session, SVG and PNG export, axe.
- `check-packages.mjs` packs `@nuin/genome-browser`, installs it alone in a temp consumer, builds React, Svelte and Vue consumers, runs SSR import checks and loads the global file.
- Docs: `docs/reference/genome-browser.md` (setup, formats table, errors, CSP, session rule, which package to pick), a README row, the package README, a CHANGELOG entry, CLAUDE.md layout notes and a `docs/performance.md` section with the gate results.

## Which package to pick

- `@nuin/genome-canvas`: a cohort matrix of many samples' coverage and genotypes across genes or a panel.
- `@nuin/synteny-canvas`: genome-to-genome alignment ribbons from PAF or `.syn`.
- `@nuin/genome-browser`: one coordinate axis with stacked tracks of reads, signals, features and variants from indexed files.
- Stages 4 and 6 add synteny and cohort tracks to the browser. The other two packages stay as standalone views. Shared code is bundled into each, so installing two packages duplicates that code.

## Estimates

All figures are estimates from spec section counts, not measurements.

- New code for release 1: BAM and BAI about 1,000 lines, bbi about 800, 2bit about 200, `.gzi` about 80, GFF and GTF assembler about 400, VCF records about 250, caches and jobs about 400, view, tracks and painters about 3,000, wrappers about 400.
- One-developer time for release 1: 12 to 18 weeks. Agent build time is unmeasured.

## Left to the builder

- File splits inside `src/browser/` and `src/formats/`, and whether BAI extends `tabix.ts` or gets its own file.
- The `Painter` method list, row heights, label fonts and the exact colors beyond the tokens.
- Cache page and LRU sizes, density thresholds and visibility windows, within the stated defaults.
- Fixture contents and seeds.
- Whether moving the shared readers out of `src/genome/` and `src/synteny/` into a common folder is worth a separate refactor. Release 1 imports them where they are.

## Needs the user

- Fixtures need the UCSC tools `bedGraphToBigWig`, `bedToBigBed`, `faToTwoBit`, `bigWigToBedGraph`, `bigBedToBed` and `twoBitToFa`. None is installed on this Mac. They come from UCSC's macOS arm64 binaries or bioconda.
- The first publish of `@nuin/genome-browser` is one manual `npm publish`, then trusted publishing in npm settings, as with the 0.7.0 packages.
