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

The screening was not run for these files: `src/browser-cli/`, `src/browser/names.ts`, `jbrowse.ts`, `codons.ts`, `data/alignment.ts`, `data/pairs.ts`, `draw/alignment.ts` and `src/formats/tags.ts`. The corpora clones (`../audit-corpora`) were deleted after the first audit. The fix round did not re-clone them: putting igv.js and JBrowse 2 source on this disk needs the maintainer's approval, which no ruling records, so the step waits for it. The files were written from SAMv1, SAMtags, tabix, CSIv1, the jbrowse.org/jb2/docs pages and NCBI genetic code table 1. Nobody opened igv.js, JBrowse 2, `@gmod` or htslib source. The reads files are the ones whose features igv.js and JBrowse 2 also have, so the run stays open. Command, after cloning the nine repositories at the commits above:

```sh
node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json out.json 20 40
```

