# Source similarity audit

Checked 2026-10-27 against five source snapshots. No substantial shared implementation block was found by this screening. This supports a bounded statement about these files and comparison methods; it does not prove that all code is globally unique.

The audited local source matches commit `f4a91588447fdfa0dc303b4b3aea897dc2c28ace`, verified against every file hash in the results inventory. Subsequent toolbar, menu and nucleotide-palette changes are outside that recorded snapshot.

## Scope and results

Compared 22 local JS/TS/Svelte-script/CSS files under `src/` (16,484 lexical tokens) against 602 files (318,969 tokens). Local JSON palettes were checked separately as intentionally reused data. Application demos, tests, documentation, fonts, dependencies and build output are outside the local implementation comparison. Upstream source directories include their checked-in tests/examples where present, but not dependency or build directories. PAVI's compared `webui/src` directory is clean relative to its recorded commit.

| Source | Pinned commit | Files | Exact matches ≥12 tokens | Longest exact match | Normalized matches ≥40 tokens |
|---|---|---:|---:|---:|---:|
| [Nightingale](https://github.com/ebi-webcomponents/nightingale/tree/913ca037000ac6048afdf2e68075983c7c779a1e/packages) | `913ca037000ac6048afdf2e68075983c7c779a1e` | 162 | 4 | 12 | 15 |
| [AlignmentViewer 2.0](https://github.com/sanderlab/AlignmentViewer2.0/tree/e59bce84c75e1780b5a73bb8f96041fc4114adac/src) | `e59bce84c75e1780b5a73bb8f96041fc4114adac` | 78 | 15 | 17 | 2 |
| [React MSAViewer](https://github.com/wilzbach/react-msa-viewer/tree/b328927f42eabc19c811588d2ccd9c1fbda424cd/src) | `b328927f42eabc19c811588d2ccd9c1fbda424cd` | 36 | 0 | <12 | 0 |
| [BioJS MSAViewer](https://github.com/wilzbach/msa/tree/6622fe63fc26c75d8d7590321f4e4949ce5a81e5/src) | `6622fe63fc26c75d8d7590321f4e4949ce5a81e5` | 67 | 1 | 12 | 0 |
| PAVI, local `webui/src` | `b730d536b7e5c5aefcb836a273eb2870a864f007` | 259 | 46 | 16 | 2 |

No byte-identical implementation files and no exact contiguous matches of 20 or more tokens were found. Match counts are candidate occurrences, including repeated snippets across several files; they are not percentages of copied code.

## Manual review

The 66 short exact candidates consist of ordinary syntax and common operations: loop headers, nested `Record` types, React effect boundaries, string normalization, sorting callbacks, HTML closing tags, error-to-string conversion, and CSS positioning/ellipsis/flex declarations. Examples include `error instanceof Error ? error.message : String(error)` and `.sort((a, b) => b.count - a.count)`. These snippets are too generic to establish copying.

The 19 normalized candidates are import lists (4 occurrences) and string-valued object-map structures (15 occurrences). Replacing identifiers and literal values erases the differences between unrelated imports or dictionaries. The longest normalized candidate, 52 tokens, compares our palette display-name dictionary to a Nightingale residue-color dictionary. The other candidates similarly do not share application logic. No candidate in these results indicates copied rendering, parsing, worker-analysis or annotation-mapping algorithms.

## Confirmed reuse

All **21 palettes / 339 residue-color entries** in `src/palettes.json` match their Nightingale counterparts after CSS-name/hex/whitespace normalization and the documented `Gap` → `-` key conversion. All 21 upstream Git blob hashes match the records in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). This is intentional reuse with the existing MIT notice; it is not part of the zero-substantial-implementation-match finding.

Bundled IBM Plex fonts and Pfam/Rfam alignment snapshots are also external assets, already identified separately in their license/provenance files. This check does not classify those assets as original implementation.

## Method and limits

The reproducible [screening script](../scripts/similarity-audit.mjs) uses the installed TypeScript scanner for JS/TS and Svelte script content, and a small CSS tokenizer. It strips whitespace and comments. Exact comparison retains spelling and punctuation. Normalized JS comparison replaces identifiers and string/numeric literals, retaining operators and keyword/token kinds; CSS remains literal-token comparison. Rolling hashes find candidate windows, then every token is compared to reject hash collisions. Known-copy, inserted-copy-with-spacing, renamed-variable and negative controls exercise the detector.

Every matched candidate was inspected; all matching local snippets and their upstream contexts are accounted for above. [Machine-readable results](source-similarity-results.json) record file hashes, upstream commit IDs, offsets, line numbers, all candidates and palette checks without embedding upstream source code.

This is contiguous lexical matching, not AST, control-flow, semantic, or internet-wide analysis. It can miss reordered/refactored implementations, matches below the thresholds and historical versions outside these snapshots. Svelte markup is excluded. The scanner is not a full JSX/template/regular-expression parser, so boundaries in those constructs are approximate. The report does not establish independent invention or legal clearance.

To reproduce, clone the four linked repositories, check out their pinned commits, and provide the PAVI checkout at its recorded commit. Create a JSON corpus configuration with entries `{ "name": "...", "root": "/path/to/checkout", "sourceDirs": ["src"], "url": "..." }`. Use `packages` for Nightingale and `webui/src` for PAVI; use Nightingale's canonical repository URL without a trailing slash for palette verification. Then run:

```sh
node scripts/similarity-audit.mjs corpus.json docs/source-similarity-results.json 12 40
```

No viewer implementation was changed as a result of this audit.

## Synteny atlas and SafFire

The synteny atlas (`src/synteny/`, added 2026-12-02) was written from the design spec (`docs/superpowers/specs/2026-12-02-synteny-atlas-design.md`) and the PAF, `.fai` and BED formats. No SafFire, JBrowse or SVbyEye code was copied. The lexical screening script was not run against SafFire or the other two projects, so this entry carries no match counts and supports no claim beyond that statement of method. The files in `src/synteny/` are also outside the 22-file snapshot above.

Behavior shared on purpose, because users of SafFire expect it: the `+` and `-` ribbon colors `#2081f9` and `#f99820`, the 0.5 to 0.7 relative-opacity range, the centered and own-coordinates layouts, the four absolute identity bins and the BED9 and URL-hash parameter names. These are product behaviors and color values, not implementation code.

## Genome browser (2026-12-06)

The genome browser (`src/browser/`, `src/formats/`, the `genome-browser*.ts` entries) was written from the hts-specs (SAMv1, CSIv1, tabix), the UCSC 2bit FAQ, Kent et al. 2010 with its supplementary tables, and the bgzip manual. Nobody opened the source of igv.js, JBrowse, the `@gmod` readers, htslib or UCSC kent while writing it. The audit below was run clean room: the corpora were cloned outside the repository, the script ran on them, and no cloned file was opened or read. The clones were deleted afterwards. Because no upstream file was read, the review below judges each match from the local side only: the local text and the matched line numbers.

Screening script: `scripts/similarity-audit.mjs`, configuration `scripts/similarity-corpora-browser.json`, thresholds 20 tokens exact and 40 tokens normalized. The local side was all of `src/` (215 files, 168,450 tokens). Shallow clones at these commits:

| Source | Commit | Source dirs | Files | Byte-identical | Exact matches >=20 tokens (longest) | Normalized matches >=40 tokens (longest) |
|---|---|---|---:|---:|---|---|
| [igv.js](https://github.com/igvteam/igv.js) | `42bc9378d927947bdfebdf5cae0274882292648b` | `js` | 277 | 0 | 0 | 3,104 (167) |
| [jbrowse-components](https://github.com/GMOD/jbrowse-components) | `e9adbaf303bd8d018e680d9b2fff508c3cafae41` | `packages`, `plugins` | 6,569 | 0 | 14 (88) | 10,266 (168) |
| [bam-js](https://github.com/GMOD/bam-js) | `98645a157ad59118075f1977b7262450f85233b8` | `src` | 18 | 0 | 0 | 0 |
| [bbi-js](https://github.com/GMOD/bbi-js) | `fb0544a9f53d7fe3e5fad28496775d4a30d2b568` | `src` | 12 | 0 | 0 | 0 |
| [cram-js](https://github.com/GMOD/cram-js) | `7b065ef64ac136347247418ae4c33e515caf0d96` | `src` | 53 | 0 | 0 | 312 (113) |
| [tabix-js](https://github.com/GMOD/tabix-js) | `ad6fbb446a74e1ea04006cd277bce7d771d98637` | `src` | 9 | 0 | 0 | 0 |
| [twobit-js](https://github.com/GMOD/twobit-js) | `3c446a8a260a22f4f821a1564bab2873f432230d` | `src` | 2 | 0 | 0 | 0 |
| [indexedfasta-js](https://github.com/GMOD/indexedfasta-js) | `52e2aaa7ae28d81002c210000d4e3041e593af58` | `src` | 4 | 0 | 0 | 0 |
| [bgzf-filehandle](https://github.com/GMOD/bgzf-filehandle) | `f261db53c03f5a57a6abb044dc98857f0d9f0835` | `src` | 14 | 0 | 0 | 0 |

The result meets the target "no match above the thresholds" with an explanation, by controller ruling (see the last paragraph of this section). There are no byte-identical files and no exact match of 20 tokens or more against igv.js or any `@gmod` reader. jbrowse-components has 14 exact matches and 3 corpora have normalized matches. All of them are accounted for here.

Exact matches against jbrowse-components, by local span (10 distinct):

- 9 are one-line idioms of 20 to 32 tokens: an ascending sort comparator `.sort((a,b)=>a[0]-b[0]||a[1]-b[1])` (`src/genome/tabix.ts:8`), `Math.round(x).toLocaleString('en-US')`, the CRC-32 step `c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1` (a constant fixed by the CRC-32 definition), `Math.min(a,b)` with `Math.max(a,b)`, a hex-escape expression, an `isRecord` type guard, a CIGAR regex `(\d+)([MIDNSHP=X])` fixed by the SAM spec, a `Record<string,string>` that maps A, C, G and T to themselves, and a typed empty-array declaration in `src/export.ts:129`.
- 1 is the 88-token table of the 20 standard three-letter amino acid names, Sec and Pyl, mapped to their one-letter codes (`src/variants.ts:21`, in the viewer since before the browser). The mapping is fixed by IUPAC.

Normalized matches: 86 distinct local spans. Normalization replaces identifiers and string and number literals, so a run of `key:'value',` pairs collapses to a repeating `ID:STRING,` sequence and matches any long object literal or string list. The longest, 168 tokens in `src/visibility.ts:25-33`, and the others in `src/residue-details.ts`, `src/variants.ts`, `src/colors.ts`, `src/search.ts`, `src/link.ts`, `src/analysis.ts` and `src/viewer/*` are code from before the genome browser. The 14 spans in the new files (`src/browser/footer.ts:5`, `track-view.ts:14`, `colors.ts:4-8`, `config.ts:5-6`, `data/variants.ts:5-6`, `data/alignment.ts:62`, `dom.ts:19`, `painter.ts:25` and `src/formats/bam.ts:19`, 40 to 55 tokens each) are also literals: a label dictionary, a format-to-type map, a color table, a list of `Int32Array.from(r,v=>v.field)` columns, an array of number triples, a union of string literal types and the SAM flag lookup `{65:1,99:1,...}`. None holds control flow. The upstream paths that matched are files of constants and generated type lists (`colorPalettes.js`, `cssColorsLevel4.ts`, `geneticCodes.ts`, `trackTypes.generated.ts`, `dataSeriesTypes.ts`), which supports this reading, but the upstream text was not read.

Limits beyond those of the first audit: the review reads only the local side, so it cannot rule out a similar upstream context for the short exact matches; the screening sees contiguous token runs only and misses reordered or restructured logic; the clones are shallow, so history is not covered. A compact result file is in [source-similarity-results-browser.json](source-similarity-results-browser.json): revisions, counts, longest matches and the local spans, with no upstream text. The full 7.8 MB script output holds an upstream file inventory and is not committed.

To reproduce, clone the nine repositories to `../audit-corpora/<name>` at the commits above (the `name` fields of `scripts/similarity-corpora-browser.json` give the folder names, and `indexedfasta-js` goes in `indexedfasta`), then run:

```sh
node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json out.json 20 40
```

Two spans in new files were rewritten after the first run: the sort comparator in `src/formats/bedgraph.ts:8` and the character loop in `src/formats/vcf.ts:12`. The jbrowse-components pass was repeated at the same commit: exact matches fell from 18 to 14 and distinct spans from 12 to 10, and the normalized count stayed 10,266. The other eight corpora were not re-run. The 14 normalized spans in new files stay: they are label, color and type literals, and rewording a table to dodge a token match would add no independence. Controller ruling: the target "no match above the thresholds" is met with explanation for the 14 normalized spans in new files, because they are literal tables and type lists and the screening normalizes literals away. `src/config.ts:12` and `src/genome/tabix.ts:8` are files from before the browser and were not touched.

### Release 2a files (2026-12-07)

The screening ran on 2026-12-07 at commit `96a5f98` of `feat/genome-browser-r2a`, after the maintainer approved cloning the nine repositories again. The clones were shallow, at the pinned commits of the table above, in `../audit-corpora`. Release 2a adds a tenth corpus, [pileup.js](https://github.com/hammerlab/pileup.js) at `88290d0c74e62e5d3849d03a0b211153e2fd33d2` (`src/main` and `style`, 71 files, 44,318 tokens), because its pileup track draws reads as the reads track does. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`, which now lists all ten. The review read the local side of each match, and nobody opened the upstream files. The clones were deleted after the run.

The local side was all of `src/` (233 files, 191,229 tokens). The release 2a files are `src/browser-cli/`, `src/browser/names.ts`, `jbrowse.ts`, `codons.ts`, `data/alignment.ts`, `data/pairs.ts`, `draw/alignment.ts` and `src/formats/tags.ts`, plus the 2a changes to 34 other files under `src/`.

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 5,800 (44) |
| jbrowse-components | 19 (12) | 13,318 (79) |
| cram-js | 0 | 292 (35) |
| pileup.js | 0 | 216 (38) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. pileup.js has no exact match, and none of its 38 normalized spans is in a reads file: 34 sit in files release 2a did not change (residue names, complement and IUPAC tables, CSS selector maps), and the 4 in files release 2a changed are the format and legend maps of `config.ts:10`, `track-view.ts:23` and `footer.ts:5`, and an import line in `worker-client.ts:1`. The longest exact match is still the 88-token codon table in `src/variants.ts:21`, from release 1.

Exact matches in 2a files, both against jbrowse-components:

- `src/browser-cli/check.ts:23`, 21 tokens: the URL scheme pattern `[a-z][a-z0-9+.-]*:\/\/`, the scheme grammar of RFC 3986 section 3.1.
- `src/browser-cli/prep.ts:29`, 20 tokens: `split(',').map(s=>s.trim()).filter(Boolean)`, which splits a comma list.

Both are common idioms and stay.

Normalized matches: 84 distinct local spans across igv.js, jbrowse-components and cram-js, against 86 at release 1. 10 of them sit in files that release 2a changed. All 10 are literal lists that normalization collapses: the `LegendKey` union in `painter.ts:26`, the legend labels in `footer.ts:5`, the format maps in `config.ts:10` and `track-view.ts:23`, `STATE_KEYS` in `session.ts:8`, the icon coordinates in `dom.ts:19`, the empty read batch in `host.ts:55`, the option help table in `check.ts:20`, and the SAMv1 4.2.4 byte widths of the `B` array types in `tags.ts:2`. The match counts grew with the length of these lists (igv.js 3,104 to 5,800, jbrowse-components 10,266 to 13,318), while the distinct spans held (igv.js 44 and 44, jbrowse-components 80 and 79, cram-js 37 and 35).

One span was rewritten after the first run: `marks()` in `src/browser/data/alignment.ts:101`, 40 tokens, three typed-array conversions now go through one helper. The rerun at `96a5f98` has no match in `data/alignment.ts`, `data/pairs.ts`, `draw/alignment.ts`, `names.ts`, `jbrowse.ts` or `codons.ts`. A compact result file is in [source-similarity-results-browser-2a.json](source-similarity-results-browser-2a.json).

The screening ran again at `98b978a`, after the fixes of the whole-branch review and the `readHeight` option (234 files, 192,413 tokens). The exact matches are the same 19 at 12 spans, all against jbrowse-components, and no file is byte-identical. No normalized span is new. The normalized counts fell to 5,783 (44) for igv.js, 12,956 (79) for jbrowse-components, 273 (34) for cram-js and 211 (37) for pileup.js. `data/alignment.ts`, `data/pairs.ts`, `draw/alignment.ts` and the new `draw/rowfit.ts` have no match. The results file keeps the run at `96a5f98`.

The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only.

```sh
node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json out.json 20 40
```


### Release 2b files (2026-12-14)

The screening ran on 2026-12-14 on the tree of commit `616765c` of `feat/genome-browser-r2b`, after the maintainer approved the clone on 2026-12-14. The ten shallow clones sat at the pinned commits of the tables above (pileup.js at `88290d0c74e62e5d3849d03a0b211153e2fd33d2`) in `../audit-corpora`. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`. The review read the local side of each match, and nobody opened the upstream files.

The local side was all of `src/` (236 files, 194,803 tokens). The release 2b files are `src/browser/pane.ts`, `cytobands.ts`, `draw/ruler.ts`, `locus.ts` and the region code of `browser.ts`.

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 5,806 (44) |
| jbrowse-components | 19 (12) | 13,011 (80) |
| cram-js | 0 | 273 (34) |
| pileup.js | 0 | 212 (38) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. The exact matches are the same 19 at 12 spans as at `98b978a`, and none is in a 2b file. `draw/ruler.ts`, `locus.ts` and `browser.ts` have no match at either threshold. 2 normalized spans sit in 2b files:

- `src/browser/cytobands.ts:22`, 49 tokens, against jbrowse-components: the typed-array columns built from a sorted row list (`Float64Array.from(r,x=>x[0])` and its 3 siblings). Normalization collapses the identifiers, so any struct of arrays built this way matches. It stays.
- `src/browser/pane.ts:1-5`, 40 tokens, against pileup.js: 5 `import type` lines. It stays.

Against the rerun at `98b978a` (192,413 tokens), the normalized counts moved by +23 (igv.js), +55 (jbrowse-components), 0 (cram-js) and +1 (pileup.js) for 2,390 new tokens, and the distinct spans moved from 44, 79, 34 and 37 to 44, 80, 34 and 38. A compact result file is in [source-similarity-results-browser-2b.json](source-similarity-results-browser-2b.json). The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only. The clones are deleted after the final review.

### Release 3b files (2026-12-17)

The screening ran on 2026-12-17 on the tree of commit `647731c` of `feat/genome-browser-r3b`, after the maintainer approved the clone on 2026-12-17. The ten shallow clones sat at the pinned commits of the tables above (pileup.js at `88290d0c74e62e5d3849d03a0b211153e2fd33d2`) in `../audit-corpora`. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`. The review read the local side of each match, and nobody opened the upstream files.

The local side was all of `src/` (238 files, 196,464 tokens). The release 3b files are `src/browser/data/mods.ts`, `src/browser/draw/mods.ts` and `src/formats/tags.ts`.

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 5,872 (44) |
| jbrowse-components | 20 (13) | 13,145 (80) |
| cram-js | 0 | 273 (34) |
| pileup.js | 0 | 213 (39) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. The exact matches moved from 19 at 12 spans to 20 at 13, and 1 exact span sits in a 3b file. 1 normalized span sits in a 3b file. `src/browser/draw/mods.ts` has no match at either threshold.

- `src/browser/data/mods.ts:7`, 24 tokens, exact, against jbrowse-components: the `FORM` regular expression of one MM entry, the maps from modification code to class, and the base complement table. The regular expression spells the MM grammar of SAMtags 1.7 (a base letter, a strand sign, codes, a `.` or `?` flag, then comma-separated skip counts). The complement table is the 4 pairs A to T and C to G. Any parser of that grammar writes the same character classes, and the code table lists the same ChEBI numbers. It stays.
- `src/formats/tags.ts:2`, 42 tokens, normalized, against jbrowse-components: the table of byte widths by BAM tag type letter. The widths come from SAMv1 (A, c, C 1 byte; s, S 2; i, I, f 4), keyed by the character codes of the letters. Normalization turns the numbers into one token, so any table of 8 entries in that shape matches. It stays.

A compact result file is in [source-similarity-results-browser-3b.json](source-similarity-results-browser-3b.json). The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only. The clones are deleted after the final review.

### Release 3d files (2026-12-24)

The screening ran on 2026-12-24 on the tree of commit `68061ed` of `feat/genome-browser-r3d`, after the maintainer approved the run on the kept clones on 2026-12-24. The ten shallow clones still sat at the pinned commits of the tables above (pileup.js at `88290d0c74e62e5d3849d03a0b211153e2fd33d2`) in `../audit-corpora`: the script wrote each revision and all ten equal those of the release 3b run. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`. The review read the local side of each match, and nobody opened the upstream files.

The local side was all of `src/` (249 files, 207,376 tokens). The release 3d files are `src/browser/data/arcs.ts`, `src/browser/draw/arcs.ts`, `src/formats/bedpe.ts` and the `svFields` hunk of `src/formats/vcf.ts` (the screen compares all of `vcf.ts`).

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 6,067 (47) |
| jbrowse-components | 21 (14) | 14,679 (84) |
| cram-js | 0 | 331 (36) |
| pileup.js | 0 | 217 (39) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. No span of the four release 3d files matches at either threshold, so no bullet is owed: `src/browser/data/arcs.ts`, `src/browser/draw/arcs.ts`, `src/formats/bedpe.ts` and `src/formats/vcf.ts` hold no exact run of 20 tokens and no normalized run of 40 tokens against any of the ten corpora. Against the release 3b run (238 files, 196,464 tokens), the exact matches moved from 20 at 13 spans to 21 at 14 and the normalized spans from 44, 80, 34 and 39 to 47, 84, 36 and 39 (igv.js, jbrowse-components, cram-js, pileup.js) for 10,912 new tokens. The added spans sit in files of other releases, such as `src/browser/folders.ts:24` (exact, 20 tokens, release 3c), and none sits in a 3d file.

A compact result file is in [source-similarity-results-browser-3d.json](source-similarity-results-browser-3d.json). The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only. The clones are deleted after the final review.

### Release 3e files (2026-12-26)

The screening ran on 2026-12-26 on the tree of commit `b236450` of `feat/genome-browser-r3e`, after the maintainer approved the clone on 2026-12-25. The ten shallow clones sat at the pinned commits of the tables above (pileup.js at `88290d0c74e62e5d3849d03a0b211153e2fd33d2`) in `../audit-corpora`: the script wrote each revision and all ten equal those of the release 3d run. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`. The review read the local side of each match, and nobody opened the upstream files.

The local side was all of `src/` (252 files, 212,085 tokens). The release 3e files are `src/formats/gt.ts`, the record hunks of `src/formats/vcf.ts` (the screen compares all of `vcf.ts`), `src/browser/draw/genotypes.ts` and `src/browser/data/gtorder.ts`.

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 8,537 (48) |
| jbrowse-components | 21 (14) | 17,957 (84) |
| cram-js | 0 | 343 (36) |
| pileup.js | 0 | 220 (41) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. 1 normalized span sits in a 3e file, against igv.js, and no exact run of 20 tokens sits in one. `src/formats/vcf.ts`, `src/browser/draw/genotypes.ts` and `src/browser/data/gtorder.ts` have no match at either threshold. Against the release 3d run (249 files, 207,376 tokens), the exact matches stay at 21 in 14 spans, and the normalized spans moved from 47, 84, 36 and 39 to 48, 84, 36 and 41 (igv.js, jbrowse-components, cram-js, pileup.js) for 4,709 new tokens. The 2 added pileup.js spans sit in files outside the four 3e files.

- `src/formats/gt.ts:9`, 40 tokens, normalized, against igv.js: the declaration `let alle=0,called=0,zero=0,first=0,diff=0,sep=0,pipes=0,cur=0,dig=0,bad=0;`, the 10 counters of the genotype text scan in `decodeGT`. Normalization turns each name and each number into one token, so any `let` of 10 identifiers initialized to numbers matches; the upstream hit is line 3 of `js/cram/cram-bundle.js`, a bundled file. The local counters track one GT cell (allele count, called, zero, first, separator kind, digit run), and the run holds no logic beyond the declaration. It stays.

A compact result file is in [source-similarity-results-browser-3e.json](source-similarity-results-browser-3e.json). The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only. The clones are deleted after the final review.

### Release 3f files (2027-01-01)

The screening ran on 2027-01-01 on the tree of commit `91965e4` of `feat/genome-browser-r3f`, with the ten shallow clones of the release 3e run (answer 8 a) in `../audit-corpora`: the script wrote each revision and all ten equal those of the release 3e run. Only `scripts/similarity-audit.mjs` read them, with `scripts/similarity-corpora-browser.json`. The review read the local side of each match, and nobody opened the upstream files.

The local side was all of `src/` (255 files, 215,161 tokens). The release 3f files are `src/browser/data/sa.ts`, `src/browser/draw/links.ts`, `src/browser/data/joins-index.ts` and the 3f hunks of `src/browser/draw/arcs.ts`, `src/browser/draw/alignment.ts` and `src/browser/data/arcs.ts` (the screen compares all of those 3 files).

| Source | Exact matches (distinct local spans) | Normalized matches (distinct local spans) |
|---|---|---|
| igv.js | 0 | 8,580 (49) |
| jbrowse-components | 21 (14) | 18,525 (85) |
| cram-js | 0 | 387 (37) |
| pileup.js | 0 | 222 (44) |
| bam-js, bbi-js, tabix-js, twobit-js, indexedfasta-js, bgzf-filehandle | 0 | 0 |

No file is byte-identical to an upstream file. No span of the six release 3f files matches at either threshold, so no bullet is owed: none of them holds an exact run of 20 tokens or a normalized run of 40 tokens against any of the ten corpora. Against the release 3e run (252 files, 212,085 tokens), the exact matches stay at 21 in 14 spans, and the normalized spans moved from 48, 84, 36 and 41 to 49, 85, 37 and 44 (igv.js, jbrowse-components, cram-js, pileup.js) for 3,076 new tokens. The rerun of 2027-01-01 (tree `91965e4`, same 255 files, 215,161 tokens, same counts) lists the file of every span: none of the 113 distinct local spans sits in `src/browser/data/sa.ts`, `src/browser/draw/links.ts`, `src/browser/data/joins-index.ts`, `src/browser/draw/arcs.ts`, `src/browser/draw/alignment.ts` or `src/browser/data/arcs.ts`. The spans lie in 40 other files, so the 6 new normalized spans belong to files of other releases.

A compact result file is in [source-similarity-results-browser-3f.json](source-similarity-results-browser-3f.json). The limits of the release 1 screening apply: contiguous token runs only, shallow clones, and the local side only. The clones are deleted after the final review.

## Genome browser 3g

On January 1, 2027 the screening script compared all 264 source files (229,725 tokens) at `7aeba0c` with the ten revisions used for 3f. Only the script read the external source trees. The [compact results](source-similarity-results-browser-3g.json) include revisions, counts and local spans for the reader and shared batch helpers.

No file matched byte for byte. No file under `src/formats/cram/` had an exact run of 20 tokens or a normalized run of 40. In the shared batch helper the normalized matches all land on the object literal in `noReads` that allocates empty typed arrays. The same line came from `src/browser/host.ts` at `212ea8b`. The 16 matches against jbrowse-components there have no exact counterpart. The method only detects contiguous runs in the selected source directories.

## Genome browser 3h

On January 1, 2027 the screening script compared the 266 source files at `88234ea` (233,868 tokens) with the same ten pinned revisions used for 3g. The new parser `src/formats/hic.ts` had zero exact matches at 20 tokens and zero normalized matches at 40 tokens. No files were byte identical. The [screening results](source-similarity-results-browser-3h.json) give the revisions and method. This checks contiguous tokens only. The implementation uses the Aiden Lab [v8](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV8.md) and [v9](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV9.md) specifications.
