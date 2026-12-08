# Genome browser release 2a: setup and navigation

## Intent

Release 1 of `@nuin/genome-browser` reads indexed files straight from a host. Two costs remain before a lab can point it at its own data:

- Preparing files. Feature and variant files must be sorted, bgzipped and tabix-indexed with htslib tools. JBrowse 2 users need samtools and the `jbrowse` CLI for the same step.
- Finding things. The locus box finds a gene only when its feature is already loaded in the current window (`GenomeBrowser.named`, `src/browser/browser.ts:84-92`). A gene elsewhere on the genome cannot be found by name.

Release 2a adds a Node CLI that prepares and checks data, a gene-name search that works across tracks that are not loaded, a JBrowse 2 config importer, highlights and 3 or 6 frame translation. It is the first half of roadmap stage 2 in `docs/superpowers/specs/2026-12-05-genome-browser-design.md`. Release 2b (cytoband ideogram, multi-region view) gets its own spec.

## Decisions (user)

- Stage 2 is split: 2a is `prep`, `check`, name search, JBrowse 2 `config.json` import, highlights and translation; 2b is the ideogram and the multi-region view ("split, ultracode").
- The gene-name index is our own sorted, bgzipped name file with a small block index (option 1 below).
- Approving this design, the user set 4 requirements: it must be simple for people to use, informative on issues, with clear configs and a very detailed guide with no filler. The section "Usability rules" turns them into checks.
- Release 1 decisions stand: zero runtime dependencies, clean-room readers, nothing leaves the browser except fetches of caller URLs, one unified design across the four packages with each installable alone.

Every other decision below is marked "(my call)" and is open to correction at review.

## Goals

- `genome-browser prep` turns unsorted GFF3, GTF, BED, VCF and bedGraph files into bgzip files with `.tbi` or `.csi` indexes and writes one gene-name index, with Node built-ins only.
- `genome-browser check` reports, per URL, whether a host serves what the browser needs: byte ranges, CORS headers, no transfer compression, the right file format and the index files.
- Typing a gene name in the locus box lists matches from the name index within 300 ms on a local host, and picking one moves the view.
- `fromJBrowseConfig` and `genome-browser import` turn a JBrowse 2 `config.json` into a `BrowserConfig` and name every part they skip.
- Highlights: regions drawn under the data on every track, added by config, Shift-drag on the ruler or a key, kept in the session and the URL hash, and drawn in exports.
- The sequence track shows 3 or 6 frame translation with the standard genetic code.

## Non-goals

- Reading or writing UCSC trix (`.ix`, `.ixx`) name indexes.
- Name indexing of VCF IDs, BigBed or BigWig files. `prep` does not read BAM, BigBed, BigWig or 2bit.
- Sorting inputs larger than memory. Above the cap, `prep` prints the shell pipeline instead.
- Merging a new `prep` run into an older name index. Each run writes the name index from its own inputs.
- JBrowse display settings, plugins, connections, internet accounts and the full `defaultSession` form (displayed regions, offsets).
- Genetic codes other than NCBI table 1, alternative start codons, and a codon readout in the pointer tip.
- Highlight labels or descriptions.
- The ideogram and the multi-region view (release 2b).

## Anti-goals

- Any request the caller did not ask for. `prep` reads local files only and makes no network request. `check` fetches only the URLs it is given and the index URLs derived from them. No telemetry.
- URLs, file names or name-index text in the URL hash.
- Clinical interpretation. Translation shows codons and amino acids as the sequence gives them. Nothing marks a variant's effect on a protein.
- Copying code from igv.js, JBrowse 2, `@gmod/*`, htslib or UCSC kent. The importer is written from the JBrowse 2 documentation pages only.

## Constraints

- Zero runtime dependencies. The CLI uses `node:` built-ins only (`zlib`, `fs`, `stream`, `util`, `path`).
- `engines` stays `{ "node": ">=22" }` (pinned by `tests/package-entries.test.ts:73`). `zlib.crc32` needs Node 22.2, so the BGZF writer carries its own CRC32 table (my call).
- No edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts` (ruling R15 in the release 1 build ledger). They are bundled into the msa-canvas `genome-worker.js`, whose budget is 13,312 bytes gzip. Importing from them is allowed.
- Size budgets are measured under Node 22, the CI version; Node 26 compresses smaller (ruling R23). A genome-browser row that grows is raised to the next KiB above its Node 22 size, and the PR names each raised row. After Wave 2 the user set caps for the rest of release 2a: `index.js` and the 4 wrapper entries at most 92 KiB gzip, `browser-worker.js` at most 41 KiB; a task that would pass a cap saves bytes first. `index.js`, `browser-worker.js` and the 4 wrapper entries will grow. `genome-browser.global.js` stays at most 200 KB gzip (89.4 KiB today). `src/browser/style.css` stays at most 14,336 bytes gzip.
- The CLI and the importer stay out of the static import graph of `index.js`, `formats.js` and the worker, whose budgets have 0.6 to 1.4 KiB of headroom.
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals, state lives in attributes, Tailwind classes keep the `gb:` prefix and every compiled selector sits under `.ak-browser`.
- Spec sources for the clean room: `tabix.pdf`, `CSIv1.pdf`, `SAMv1.pdf` sections 4.1 and 5.2 (hts-specs); the JBrowse 2 documentation at jbrowse.org/jb2/docs; NCBI genetic code table 1.
- Implementation starts from `master` after PR #51 (the `size` option) merges, or from `feat/browser-size` if it has not.

## Approaches

### Name index (user picked 1)

| Option | Search cost | Trade-off |
|---|---|---|
| 1. Own sorted `names.tsv.bgz` plus `names.tsv.bgz.idx` with the first key of each block | 2 requests for the first search (about 60 KB for 1,000,000 names), 1 after | Our format, easy to test; needs `prep` |
| 2. UCSC trix `.ix` and `.ixx` | 2 requests | JBrowse-made indexes store their own encoding in each entry; decoding it would mean reading JBrowse source, which the clean room forbids |
| 3. No index; search whole annotation files | Downloads every file (a human GFF3 is about 50 MB) | Works only for small genomes |

### Other choices (my calls)

- The CLI ships in `@nuin/genome-browser` as a `bin`. A separate `@nuin/genome-browser-cli` package would be a second install for the same users.
- The importer is a new entry, `@nuin/genome-browser/jbrowse`. Putting it in `.` would add its code to `index.js`, which has 1.4 KiB of headroom.
- Name lookups run in the browser worker, which already holds the byte caches. The main thread never parses file text (release 1 rule).

## Design

### Package changes

```
src/browser-cli/          # Node only, outside src/browser and src/formats (my call)
├── main.ts               # parseArgs, routes prep | check | import, usage text
├── prep.ts               # inputs, sort, outputs, config snippet
├── sort.ts               # in-memory line sort
├── bgzf-write.ts         # BGZF block writer, CRC32 table, EOF block
├── index-write.ts        # TBI and CSI writer
├── names-write.ts        # name extraction and names.tsv.bgz + .idx writer
├── check.ts              # host checks
└── import.ts             # reads a file or URL, calls fromJBrowseConfig
src/browser/names.ts      # name index reader, run in the worker
src/browser/jbrowse.ts    # fromJBrowseConfig (browser and Node)
src/genome-browser-jbrowse.ts            # entry for ./jbrowse
packages/genome-browser/bin/genome-browser.mjs   # shim: imports ../dist/cli.js
```

- `scripts/build-packages.mjs` gets a `cli: true` flag for genome-browser that bundles `src/browser-cli/main.ts` to `dist/cli.js` with esbuild (`platform: 'node'`, `format: 'esm'`, `target: 'node22'`, `bundle: true`), the pattern of the synteny-canvas `prep: true` branch (`build-packages.mjs:68-70`). `cli.js` carries its own copies of the modules it imports (`config.ts`, `formats/errors.ts`, `genome/bgzf.ts`, `genome/tabix.ts`, `browser/names.ts`, `browser/jbrowse.ts`); its budget row comes from its first measurement. The root `npm run check` type-checks `src/browser-cli/` with Node types.
- `src/browser/jbrowse.ts` uses no DOM or Node API, so it runs in browsers and in Node. The `./jbrowse` entry gets its own dts map row.
- `packages/genome-browser/package.json` gains `"bin": { "genome-browser": "bin/genome-browser.mjs" }`, `"bin"` in `files`, and the `./jbrowse` export.
- Each new entry or file gets its rows where the existing entries have them: package exports, `build-packages.mjs` entries and dts map, `tsconfig.build.json`, `knip.json`, `size-budget.json` (`jbrowse.js` and `cli.js`, from first measurement), `tests/package-entries.test.ts`, `scripts/check-packages.mjs` (the bin runs `--help` from the packed archive), `deno.json` `publish.exclude`.
- The shim prints `genome-browser: <message>` on stderr and sets exit code 1 on error, like `bin/msa-canvas.mjs`.
- The track host (`host.ts`, which fetches and shapes track data) loads by dynamic import when `worker: false` (controller ruling C17, taken under the user's decision of 20:10 to take back review savings under the entry caps). The entries that run a worker no longer carry it, and a browser with `worker: false` fetches one extra file on first use. The page's `script-src` must allow that file's origin. `docs/reference/genome-browser.md` states this under Content Security Policy.

### `genome-browser prep`

```
genome-browser prep -o <dir> [--force] [--csi] [--bgz] [--format <fmt>] [--no-names] [--name-attrs <list>] [--max-bytes <n>] <file...>
```

Inputs and detection:

- Local paths only. Plain text, gzip or BGZF, detected by the `1f 8b` magic. CRLF and a leading BOM are removed.
- Format by suffix through `formatOf` (`src/browser/config.ts`), after removing `.gz` or `.bgz`. `--format` sets it for every input. Without either, a first line of `##gff-version` means GFF3 and `##fileformat=VCF` means VCF. Anything else stops `prep` with a message asking for a suffix or `--format`, because GFF3 without a header looks like GTF and BED4 looks like bedGraph (my call).
- Accepted formats: `gff3`, `gtf`, `bed`, `bedgraph`, `vcf`. Others stop with a message naming the format.
- 2 inputs with the same output name (`a/genes.gff3` and `b/genes.gff3`) stop the run before anything is written. Inputs that are already sorted are sorted again.

Sorting (my calls):

- Input is read as a stream in chunks. The chunk buffers stay in memory, and each line is a chunk number, an offset and a length in typed arrays, beside its sort keys: contig number, start, input order. Data takes about the decompressed input plus 40 bytes per line; measured peak RSS on a 67 MB, 1,050,000-line GFF3 under Node 22 is 329 MB with `--no-names` and 534 MB with 500,000 names. The sort is stable, so lines with equal starts keep their input order (a GFF3 parent stays before its children).
- Contig order: VCF `##contig` order first, then order of first appearance.
- Header lines go first, in input order: GFF3 and GTF lines starting with `#`, VCF lines starting with `#`, BED and bedGraph lines starting with `#`. GFF3 `###` lines are dropped. A GFF3 `##FASTA` section is dropped with a warning naming its line count. BED `track` and `browser` lines are dropped with a warning, because the tabix BED preset would index them as records.
- A record with a non-numeric or negative coordinate stops `prep` with the file name and line number.
- `--max-bytes` (default 2 GiB of decompressed input per file) stops `prep` before it reads further. The message prints the `sort | bgzip | tabix` pipeline for that format, as `FIX.tooLarge` does today.

BGZF writer:

- Blocks hold at most 65,280 uncompressed bytes, so the compressed block fits 65,536 bytes even for incompressible data. Each block is raw deflate from `zlib.deflateRawSync` (level 6) inside the SAMv1 4.1 header with the `BC` extra field, then CRC32 and ISIZE. MTIME is 0 and OS is 255, so one Node version writes the same bytes on every run. The file ends with the 28-byte EOF block.
- A block ends at a line end when the next line would not fit. Lines longer than one block span blocks.

Index writer:

| Format | TBI format field | col_seq, col_beg, col_end | Record span, 0-based half-open |
|---|---|---|---|
| GFF3, GTF | 0 | 1, 4, 5 | column 4 minus 1 to column 5 |
| BED, bedGraph | 0x10000 | 1, 2, 3 | column 2 to column 3 |
| VCF | 2 | 1, 2, 0 | `vcfSpan` from `src/genome/tabix.ts` (END, then SVLEN) |

- Meta character `#`, skip 0.
- An end at or below its start spans one base, the clamp `Math.max(e, s + 1)` that the reader applies (`src/genome/tabix.ts:75-76`).
- Bins come from `reg2bin` with min_shift 14 and depth 5 (tabix.pdf). A chunk runs from the virtual offset of a line to the virtual offset of the next line. Chunks in one bin merge when one ends where the next begins.
- Linear index: each 16 kb window takes the virtual offset of the first record overlapping it. Windows before a contig's first record take that record's offset. Other empty windows take the previous window's value, which is a valid lower bound because records are sorted by start (my call).
- The metadata pseudo-bin holds the first and last virtual offsets, the record count and 0 unplaced records (SAMv1 5.2). Its number is 37450 in a TBI and (8^(depth + 1) minus 1) / 7 + 1 in a CSI, the number `parseCsi` skips (`src/genome/tabix.ts:57`); at depth 6 bin 37450 is a real bin. The index ends with `n_no_coor` 0, the optional last field of tabix.pdf.
- CSI replaces TBI when any record ends past 2^29 minus 1 (536,870,911) or with `--csi`. It uses min_shift 14 and the smallest depth of at least 5 with 2^(14 + 3 × depth) above the largest end. The aux field holds the tabix header. Each bin's `loffset` is the virtual offset of the first record on the contig whose end is above the bin's start, which counts records filed in ancestor bins (CSIv1: the first overlapping record).

Outputs:

- `<dir>/<input name without .gz or .bgz>.gz` and `.gz.tbi` (or `.csi`). `--bgz` writes `.bgz` instead, for hosts such as Vite's dev server that add `Content-Encoding` to `.gz` files (my call).
- Each file is written to a temporary name and renamed when complete. An existing output stops `prep` unless `--force`. An output path equal to an input path always stops it.
- stderr gets one line per file: `wrote genes.gff3.gz (61,233 records, 2,104,880 bytes) and genes.gff3.gz.tbi`.
- The config snippet goes to `<dir>/browser.json` and to stdout (my call). Its URLs are relative to the folder the files are uploaded to:

```json
{ "names": "names.tsv.bgz", "tracks": ["genes.gff3.gz", "variants.vcf.gz"] }
```

### Gene-name index

`names.tsv.bgz` is BGZF, UTF-8, one name per line, 7 tab-separated columns:

| Column | Content |
|---|---|
| 1 key | the name with ASCII A to Z folded to a to z |
| 2 name | the name as written |
| 3 contig | the file's contig name |
| 4 start | 1-based |
| 5 end | 1-based, inclusive |
| 6 type | GFF3 column 3; `gene` or `transcript` for GTF groups; `bed` for BED |
| 7 file | the output data file name, relative to the names file |

- Lines are sorted by the UTF-8 bytes of the key, then contig bytes, then start. Duplicate lines are dropped. The writer and the reader compare keys with one function, `cmpKey` in `src/browser/names.ts`, which compares UTF-8 bytes (JavaScript string order differs for characters above U+FFFF).
- Every block starts at a line start and holds at most 65,280 uncompressed bytes.
- Names over 200 bytes, or holding a tab, newline or other control byte, are skipped (my call).

`names.tsv.bgz.idx` is plain UTF-8 text:

```
#gb-names	1	<block count>	<name count>
<first key of block 0>	<block offset>	<block compressed size>
<first key of block 1>	<block offset>	<block compressed size>
```

Which names are indexed (my calls):

- GFF3: features (lines sharing an `ID` on one contig joined into one) at the top 2 levels: no `Parent`, or at least one `Parent` that has no `Parent`. A first pass builds the whole file's `ID` to `Parent` map, so children may come before their parents. Types `exon`, `CDS`, `five_prime_UTR`, `three_prime_UTR`, `UTR`, `start_codon`, `stop_codon` and `intron` are never indexed, which covers RefSeq exons hung directly off a gene. Attribute values are percent-decoded as `src/formats/gff.ts` does. Attributes: `Name`, `ID`, `Alias` (split on commas), `gene`, `gene_name`, `gene_id`, `transcript_id`, `transcript_name`, `locus_tag`. An `ID` of the form `<prefix>:<rest>` whose prefix equals the feature type, `gene` or `transcript` (Ensembl `gene:ENSG00000012048`, `transcript:ENST00000000001` on an `mRNA`) also indexes `<rest>`. `--name-attrs Name,ID` replaces the attribute list.
- GTF: one `gene` entry per `gene_id` (names `gene_name`, `gene_id`) and one `transcript` entry per `transcript_id` (names `transcript_name`, `transcript_id`), each spanning all lines of its group.
- BED: column 4 when present and not `.`.
- VCF and bedGraph: none.
- `--no-names` skips the index. Without any GFF3, GTF or BED input, no index is written.

Search in the browser (`src/browser/names.ts`, in the worker):

- The `.idx` file loads on the first search and stays cached. The data file is read through the existing `open()` source (64 KiB pages, `redirect: 'manual'`, `fetchInit` and `allowOrigins` rules).
- `search(q, limit)`: k is `q` trimmed and folded. Binary search finds the last block whose first key is below k (block 0 when none is). Starting below k catches equal keys split across a block boundary. Reading goes on to the next block while fewer than `limit` hits are found and the next block's first key starts with k, up to 4 blocks per search (my call). Adjacent blocks go out as one range request. Lines whose key starts with k are hits: exact keys first, then the rest in file order, at most `limit`.
- Caps: `.idx` at most 16 MiB and 1,000,000 lines, each line at most 1,000 bytes. A malformed file fails with `BrowserTrackError` code `format` naming the line.

Config and API:

- `BrowserConfig.names?: string | { url?: string; file?: File; index?: string | File }`. The index defaults to the data URL plus `.idx`. A dropped `*.tsv.bgz` with its `.idx` becomes the name index (my call).
- `search(query, limit = 10): Promise<NameHit[]>`, with `NameHit = { name, type, contig, start, end, track?, missing? }`: canonical contig, 1-based inclusive, and `track` set to a configured track ID when column 7 resolves (against the names URL) to that track's URL without its query string. `limit` is at most 100. A hit whose contig maps to no assembly contig, through aliases or the `chr` rule, keeps the file's contig name and gets `missing: true`.
- `goTo(text): Promise<Locus | undefined>`: the locus grammar, then loaded feature names, then the first exact index hit that is not `missing`. `setLocus` keeps its synchronous behavior.
- `config.locus` may be a name when `names` is set. It resolves after the browser is ready. Without a match the default view stays (my call).
- Name index errors use `trackId: 'names'` and are emitted once through `on('error')`. The toolbar's `invalid` call gains a message argument, and the locus field shows `Name search unavailable` in its error line.
- `exportSession()` includes the `names` URL. A local names file is written as `{ local: name }` and listed for reopening with the local tracks (`portable()` and `localOf()` in `session.ts`). The URL hash never holds either.

Locus box typeahead (UI spec additions):

- The input becomes an editable combobox: `role=combobox`, `aria-autocomplete=list`, `aria-expanded`, `aria-controls` pointing to a `role=listbox` under the field, `aria-activedescendant` on the active `role=option`. `src/selects.ts` drives native selects only, so this is a new control.
- 150 ms after the last input, text of 2 or more characters that does not parse as a locus is searched. Older results are dropped by a generation counter.
- Up to 10 rows: name, type, `contig:start-end` and the track name (or the file name when no track matches). A `missing` hit shows `<contig> is not in this assembly` and has `aria-disabled=true`. All text is set with `textContent`.
- ArrowDown and ArrowUp move the active row. Enter picks the active row, or, with none active, runs `goTo`. If `goTo` finds no exact hit while the list has rows, the list stays open; with no rows, the existing `No contig or feature named <text>` error shows. Escape and Tab close the list; Escape stops there and does not reach the panel Escape order (`browser.ts:108`). A click picks a row.
- The toolbar's `go` hook becomes async. While it runs, the input keeps its text and has `aria-busy=true`. Typing or a second Enter drops the pending result through the same generation counter as the search. On success the field blurs and shows the new locus, as today; on failure the error line shows.
- The existing `aria-live` line under the field announces `<n> names found` (`1 name found` for one) and `Name search unavailable` while the name index cannot be read. Enter inside the 150 ms wait asks the list once before the error shows.
- Picking a hit sets the view to the feature extent, the same rule as loaded names today, and shows its track if hidden.

### `genome-browser check`

```
genome-browser check [--origin <url>] [-H "<name>: <value>"]... [--config <file|url>] [--base <url>] [--json] [<url|path>...]
```

- `--origin` defaults to `https://example.com`, and the report names the origin used (my call). A host that allows only listed origins fails with it; the fix line says to pass the page origin.
- `-H` adds request headers for hosts that need auth. Header values are never printed.
- `--config` checks every URL in one of our config files: assembly sequence, `.fai`, `.gzi`, aliases, chromSizes, names and `.idx`, tracks and their indexes. Relative URLs resolve against `--base`, so `genome-browser check --config out/browser.json --base https://data.example.org/hg38/` checks a `prep` output after upload. A relative URL without `--base` fails, with the fix naming `--base`.
- Requests use `node:http` and `node:https` (my call). They follow no redirect, send the `Origin` and `-H` headers as given, send `Accept-Encoding: gzip, deflate, br` as browsers do, and read the raw bytes without decoding. Node `fetch` decodes compressed bodies, which would hide the transfer-encoding failure.

Checks per URL, each reported as `ok`, `warn` or `fail` with the release 1 fix text where one exists (`FIX` in `src/formats/errors.ts`). A setup that release 1 opens never fails, except a BAM with no index, which the browser cannot open; a setup it opens by reading the whole file warns.

| Check | Request | ok | warn | fail |
|---|---|---|---|---|
| Byte ranges | `GET`, `Range: bytes=0-65535`, `Origin` | 206 with `Content-Range` starting at 0 | 200 with `Content-Length` at most 64 MiB (the browser reads the whole file) | 200 above 64 MiB; 3xx (shows `Location`); 4xx or 5xx; network error (message names the error, with no CORS text) |
| Allow origin | same | `Access-Control-Allow-Origin` is `*` or the origin | | missing or another origin |
| Exposed headers | same | `Access-Control-Expose-Headers` lists `Content-Range` | `*` while `-H` sends credentials | missing |
| Transfer encoding | same | no `Content-Encoding`, or `identity` | | any other encoding: offsets would point into decoded bytes |
| Format | first bytes | BGZF for `.gz`, `.bgz`, `.bam`; bbi magic for BigWig and BigBed; 2bit magic; text for plain suffixes | plain gzip at most 64 MiB (read whole; fix: run `prep`); unknown format (format and index not checked) | plain gzip above 64 MiB; BAM that is not BGZF |
| Preflight | `OPTIONS` with `Access-Control-Request-Headers: range` and any `-H` names | allowed | refused without `-H` (only browsers older than Chrome 99, Firefox 117 and Safari 16.0 preflight a single range) | refused with `-H` |
| Index | the same checks on each `indexCandidates` URL in order; a `.tsv.bgz` URL checks `<url>.idx` | first candidate that passes; no candidates (plain text, BigWig, BigBed, 2bit) | none found for a file of at most 64 MiB (read whole; not a BAM) | none found above 64 MiB (`FIX.noIndex`), or a BAM with no `.bai` or `.csi`: the browser cannot open a BAM without its index; missing `.fai`, `.gzi` or `.idx` |

- A local path gets the format and index checks only.
- Text output is one block per URL with one line per check and the fix under a failed line. `--json` prints `[{ url, checks: [{ name, status, detail, fix? }] }]`. Exit code 1 when any check fails.

### JBrowse 2 import

```ts
fromJBrowseConfig(json: unknown, opts?: { assembly?: string; base?: string }): { config: BrowserConfig; skipped: { what: string; reason: string }[] }
```

```
genome-browser import <config.json|url> [--assembly <name>] [--base <url>] [-o <out.json>]
```

- Written from the jbrowse.org/jb2/docs pages (config guide, adapter reference pages, text searching, default session) only.
- Assembly: `opts.assembly` matched against `name` and `aliases`, else the first assembly. Each other assembly is skipped with `the browser shows one assembly; pass --assembly`.

| JBrowse field | `BrowserConfig` |
|---|---|
| assembly `uri` shorthand, `IndexedFastaAdapter` (`fastaLocation`, `faiLocation`) | `assembly.sequence` `{ url, index }` |
| `BgzipFastaAdapter` (`fastaLocation`, `faiLocation`, `gziLocation`) | `assembly.sequence` `{ url, index, gzi }` |
| `TwoBitAdapter` (`twoBitLocation`) | `assembly.sequence` URL |
| `ChromSizesAdapter` or `TwoBitAdapter` `chromSizesLocation` without sequence | `assembly.chromSizes` |
| `refNameAliases` (`uri` or `RefNameAliasAdapter` `location`) | `assembly.aliases` |
| `name` | `assembly.name` |

| Track adapter | Location fields | Track |
|---|---|---|
| `BamAdapter` | `bamLocation`, `index.location`, `csi: true` | alignment |
| `VcfTabixAdapter`, `VcfAdapter` | `vcfGzLocation` or `vcfLocation`, `index` | variant |
| `Gff3TabixAdapter`, `Gff3Adapter` | `gffGzLocation` or `gffLocation`, `index` | feature, format `gff3` |
| `GtfTabixAdapter`, `GtfAdapter` | `gtfGzLocation` or `gtfLocation`, `index` | feature, format `gtf` |
| `BedTabixAdapter`, `BedAdapter` | `bedGzLocation` or `bedLocation`, `index` | feature, format `bed` |
| `BigBedAdapter` | `bigBedLocation` | feature |
| `BigWigAdapter` | `bigWigLocation` | signal |
| `BedGraphTabixAdapter`, `BedGraphAdapter` | `bedGraphGzLocation` or `bedGraphLocation`, `index` | signal, format `bedgraph` |
| track `uri` shorthand with no adapter type | `uri` | inferred by `formatOf` |

- Track fields: `trackId` to `id`, `name` to `name`. A typed adapter always sets `format` from the adapter type, even when the file suffix says otherwise (`.txt.gz` under `BedTabixAdapter` becomes `bed`), so every output track passes `resolveTrack`.
- Locations: `{ uri }` and `{ uri, locationType: 'UriLocation' }`. A relative `uri` resolves against its `baseUri`, else `opts.base`, else stays relative and the result notes that the page URL will resolve it.
- Only tracks whose `assemblyNames` include the chosen assembly's name or aliases are imported.
- `defaultSession` with a `LinearGenomeView`: `loc` becomes `locus`, and configured tracks missing from its `tracks` list get `visible: false`. Other view types and the full session form are skipped.
- Skipped with a reason: `CramAdapter` (release 3), `localPath`, `BlobLocation` and `internetAccountId` locations, other track types (`HicTrack`, `GWASTrack`, `LDTrack`, `MafTrack`, `MultiQuantitativeTrack`, `SyntenyTrack`, `GCContentTrack`) and unknown adapters, `aggregateTextSearchAdapters` and `textSearching` (fix: run `genome-browser prep`), `cytobands` (release 2b), `geneticCodes`, `plugins`, `connections`, `internetAccounts`, `configuration`, `category`, `displays`.
- The CLI writes the config JSON to stdout or `-o`, the skipped list to stderr, and exits 1 when no track and no sequence was imported.

### Highlights

- Config: `highlights?: (string | { locus: string; color?: string })[]`. A locus uses the coordinate grammar of `parseLocus` (no names). `color` follows the track color rule: at most 64 characters, `/^[\w#(),.%\s-]+$/`, no `url(`. At most 100 highlights (my call).
- API: `getHighlights(): { locus: string; color?: string }[]` and `setHighlights(list)`, which replaces the whole list. Exact duplicates (same locus and color) are dropped; overlapping highlights stay. Remove in the UI acts on the list position.
- Loci are stored with the canonical contig name. When a list is applied (config, `setHighlights`, `setState`, hash), entries whose contig is not in the assembly are dropped, so a link opened on another assembly loses them (my call). `cleanState` checks only shape and caps, since it has no assembly.
- State (controller rulings C19 and C21): `getState()` always writes `highlights`, an empty list included. `BrowserState` gets `highlights?`, and `v` stays 1, so links from release 1 still load. `cleanState` validates the list with the caps above. `stateText` adds a `"highlights"` line after `"tracks"` when the state holds the key. At start-up, a state that holds the key replaces `config.highlights`, and a state without it (a release 1 link, or `config.state` without the key) keeps `config.highlights`. After start-up, `setState` replaces the whole view state as it does for every other key, so a state without the key clears the highlights. The hash carries loci and colors, which hold no URLs or file names.
- Adding: Shift plus a drag of 3 px or more on the 24 px ruler row adds a highlight over the dragged range. The modifier is read at `pointerdown`, so a plain drag still zooms (`browser.ts:148-162`). The `h` key highlights the selected item's extent, else the visible window. The UI spec's note that the earlier mockups' H key was removed gets a line saying `h` now means highlight (my call).
- A press and release under 3 px on the ruler is hit-tested in the ruler's `pointerup` handler against the bands, so no DOM element per band is needed. A hit opens a popover anchored to the ruler: the locus, `Zoom to`, `Remove`. A `Highlights` toolbar button beside Share (container width 560 px and above) and a `Highlights` entry in the More menu (under 560 px, where More shows) open a panel that lists every highlight on the assembly's contigs, with zoom-to and remove buttons and `Clear all`.
- Drawing: `DrawOpts` gets `highlights?: { start: number; end: number; color?: string }[]` in window coordinates, and `drawTrack` and `drawRuler` draw them first, so they sit under the data as the UI spec's `--ak-highlight` row says. The call sites in `browser.ts` and `track-view.ts` pass the list. The overview row marks highlights on the whole contig. The default color draws opaque. A custom color draws at alpha 0.3 so data stays readable (my call).
- Export: `Figure` gets a `highlights` field, and `paintFigure` passes it to `drawRuler` and `drawTrack`, so SVG and PNG match the screen.

### Translation

- Sequence track option `frames?: 0 | 3 | 6`, default 0. It joins `STATE_KEYS` and the `DRAWN` set (`browser.ts:37`), so toggling it redraws without a fetch. `cleanState` gets a check for numeric enums, because its `ENUM` lists hold strings and `NUM` accepts any finite number (`session.ts:10-11`). The sequence track menu gets a `Translation` radiogroup: Off, 3 frames, 6 frames.
- `frames: 0` draws exactly as release 1, and its geometry tests stay unchanged.
- With frames on, every row has pitch r = `textSm` plus 4 (16 px compact, 18 px large). Rows from the top: +1, +2, +3, forward strand, reverse strand, then -1, -2, -3 for 6 frames. Default height is (2 + frames) × r: 80 or 128 px compact, 90 or 144 px large. Choosing frames in the menu sets the height to that default; the user can resize after (my call).
- Phase comes from the contig position. Forward frame k holds codons whose first base p (1-based) has (p minus k) mod 3 = 0. Reverse frame k reads the reverse complement, and its codons start (on the minus strand) at positions q with (L minus q minus k plus 1) mod 3 = 0, where L is the contig length, so reverse frame 1 starts at the contig's last base (my call). Only codons fully inside the fetched sequence are drawn.
- Standard code, NCBI table 1. Soft-masked bases are upper-cased first. A codon holding any base other than A, C, G or T translates to `X`. Only `ATG` is marked as a start.
- At 4 px per base and above: codon blocks alternate 2 neutral shades, with the one-letter amino acid centered in ink. Start blocks use `--ak-codon-start` and stop blocks (`*`) use `--ak-codon-stop`. From 0.5 to 4 px per base, only start and stop blocks draw. Below 0.5 the sequence track is hidden, as in release 1.
- The 2 new tokens get light and dark values in `src/browser/style.css`, `LIGHT` and `readColors` in `colors.ts`, with ink on each fill at least 4.5:1 (UI spec contrast rule).
- Each frame row shows its label (`+1` to `-3`) at the lane's left edge in muted text on a background chip.
- Footer legend: `LegendKey`, `LABEL`, `drawGlyph` and the fixed key lists gain `start` and `stop`. The legend getter in `track-view.ts` reads the track's `frames`: `seq` with frames off, `seq, start, stop` with frames on. Each sequence track's legend follows its own `frames`, and it changes only when `frames` changes, keeping the fixed-legend rule of PR #51.

### Usability rules

These rules apply to every part of 2a. Each one has a test.

Messages (informative on issues):

- Every error and warning, in the browser and the CLI, has 3 parts: what failed, naming the file, URL, config key or line; the cause; the fix as a command or a config line to copy. A message never says only "failed", "invalid" or "error".
- CLI input errors name the file and line number: `genes.gff3 line 1,204: column 4 is "abc"; GFF3 start must be a whole number.`
- The CLI prints no stack trace. `--debug` adds one (my call).
- New config values are checked when the browser starts. A bad value names its key path and the accepted values, for example `highlights[2]: "chr1:abc" is not a locus. Use contig:start-end, such as chr1:1,000-2,000.` It is reported through `on('error')` with code `format`, and the rest of the config still loads (my call).
- A test lists every message the 2a code can produce and checks each for the 3 parts and for a fix that is a command, a config line or a header line.

Simple to use:

- `prep` ends by printing what to do next: where `browser.json` is, the upload step in one line, and the `check --config ... --base ...` command for the uploaded files.
- `check` prints a fix under every failed or warned line, with the exact header, command or config change.
- `genome-browser` with no command, `-h` or `--help` prints a usage text with one runnable example per command.
- Defaults need no flags: `genome-browser prep -o out genes.gff3 variants.vcf` writes everything a browser needs.

Clear configs:

- Every new option is one level deep, has a default, and has a row in the reference table with type, default, an example and the error it gives when wrong.
- `import` writes JSON with 2-space indent and keys in one fixed order (`assembly`, `names`, `locus`, `tracks`; in a track `id`, `name`, `type`, `format`, `url`, `index`, then display options), so a diff of 2 imports is readable. URLs keep the form they had in the JBrowse config after resolution.
- The `prep` config snippet uses the same order.

The guide (very detailed, no filler):

- New page `docs/reference/genome-browser-guide.md`, "From files to a shared browser", with a README table row; `scripts/build-guide.mjs` renders it into the demo guide. Sections, in order:
  1. What you need: Node 22, the files, a static host.
  2. Install.
  3. Prepare files with `prep`: input formats, every flag, the real output of a run.
  4. Host the files: what the host must send (byte ranges, 3 CORS headers, no `Content-Encoding`), then header settings for nginx, Caddy, Apache and an S3 bucket CORS rule.
  5. Check the host with `check`: a real report with one failure and its fix.
  6. Write the config: the smallest config, then each option with an example.
  7. Gene-name search.
  8. Highlights.
  9. Translation.
  10. Share a view: the hash, `exportSession`, what links never contain.
  11. Move from JBrowse 2 with `import`: what maps, what is skipped and why.
  12. Troubleshooting: one row per error code and per `check` failure, with what the user sees, the cause and the fix.
- No filler: the repository writing rules apply (short sentences, numbers and names, no dashes, no "X, not Y" contrasts). `tests/docs-genome-browser-guide.test.ts` fails on an em or en dash and on the words significant, robust, comprehensive, leverage, scoped, precisely, buildable, seamless, simply, just, easy and powerful.
- Every command block runs in that test against fixtures in a temporary folder, and every output block in the guide matches the real output, with byte counts and paths normalized. Every config block loads through `createBrowser` in jsdom with no error event.
- Each host header block (nginx, Caddy, Apache, S3) cites that server's own documentation. A block for a server installed on the build Mac is also checked with `genome-browser check` against that server before it goes in; the PR lists which blocks were run and which were cited only.

### UI spec and docs

- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` gets the typeahead, highlight bands, popover and panel, the `Highlights` toolbar button (the toolbar then holds 10 labelled controls), translation rows and tokens, key map rows (`h`, Shift-drag on the ruler) and the share-rules line for `highlights`.
- `docs/reference/genome-browser.md`: `names`, `search`, `goTo`, `highlights`, `getHighlights`, `setHighlights`, `frames`, the `./jbrowse` entry, keyboard rows.
- New `docs/reference/genome-browser-cli.md` for `prep`, `check` and `import`, with a README table row.
- CHANGELOG lines go under the existing `### Added: @nuin/genome-browser` heading in Unreleased (the browser is not published yet).
- `scripts/browser-fixtures.sh` runs `npm run build:packages` first, then `node packages/genome-browser/bin/genome-browser.mjs`. The demo's GFF3 and VCF come from `prep --bgz`, which replaces their `bgzip`, `tabix` and rename steps, so column 7 of the demo's names file names the served `.bgz` files. The keep list adds `names.tsv.bgz` and its `.idx`. The demo config gets `names` and one highlight.

### Hostile input

- `prep`: lines up to 16 MiB (`LINE_MAX`), the `--max-bytes` cap, and contig counts up to 1,000,000 (`REFS`).
- Name index reader: the caps above, at most 4 blocks per search, inflation capped at 65,536 bytes per block.
- `check`: response bodies are read up to the first 64 KiB, then cancelled.
- `fromJBrowseConfig`: input JSON up to 16 MiB in the CLI, at most 10,000 tracks; unknown shapes become skipped entries and never throw.
- The release 1 fuzz test gains the names file: every mutated file fails only with `BrowserTrackError` within the time budget.

### Tests

- BGZF writer: round trip through `src/genome/bgzf.ts` `inflate`; `zlib.gunzipSync` reads the whole file; the last 28 bytes equal the EOF block; no block exceeds 65,536 bytes.
- Index writer: for random windows on each fixture, `queryLines` with our index equals a brute-force filter of the sorted lines. Conformance: `scripts/browser-fixtures.sh` runs htslib `tabix` queries against our `.tbi` and `.csi` files and commits the expected text, as release 1 does for its readers.
- Sort and headers: contig order, stability, dropped `###`, `##FASTA`, `track` and `browser` lines, the line-number error.
- Names: the GFF3 level rule, the Ensembl prefix rule, GTF groups, BED names, folding, UTF-8 byte order with a character above U+FFFF, block alignment, a prefix spanning 2 blocks, an exact key split across a block boundary, exact-first order, the 4-block cap, a `missing` contig.
- `check`: a local Node HTTP server in the test serves each case in the table (no Range, redirect, missing allow-origin, missing exposed header, `Content-Encoding: gzip`, plain gzip, missing index, all good).
- Import: hand-written configs cover every row of both tables, the `uri` shorthand, `baseUri`, `opts.base`, each skipped kind, `defaultSession`, several assemblies. Every output track passes `resolveTrack`.
- Highlights: `cleanState` caps, hash round trip, `stateText` layout, Shift-drag adds, plain drag still zooms, `h`, popover and panel actions, export SVG has the highlight rects before the track data.
- Translation: the 64-codon table against the NCBI table 1 strings, phase at window starts not divisible by 3, reverse frames against contig length, `X` codons, state, hash and menu.
- Playwright on Chromium and WebKit: typeahead with keys and pointer, highlight add and remove, translation toggle, axe on the new popover, panel and listbox.
- `scripts/check-packages.mjs` runs the packed bin with `--help`, runs `prep` on a fixture and compares the bytes with the same command from the source build, as it does for synteny prep (`check-packages.mjs:138-148`), and runs `import` on a fixture config.

### Acceptance gates

Measured by `scripts/genome-browser-benchmark.mjs` (`npm run benchmark:genome-browser`), which gains a seeded generator for the 1,000,000-line GFF3, a Node-side timing for `prep`, and the browser gates in headed Chromium. Results go to `docs/genome-browser-benchmark-results.json` with the Mac model, and the script exits 1 when a gate fails. Thresholds are my call.

- `prep` on a synthetic GFF3 of 1,000,000 lines (seeded generator) writes the bgzip file, the index and the names in at most 20 s.
- Name search on an index of 1,000,000 names: the first search for an exact name makes at most 2 requests and fetches at most 200 KB; a first 2-character prefix search, which reads 4 blocks that can span 3 pages of 64 KiB, makes at most 2 requests and fetches at most 256 KB; later exact searches make at most 1 request; suggestions show at most 300 ms after the last keystroke on a local host.
- Sequence track with 6 frames at 20 and at 0.5 px per base: pan frames p95 at most 16 ms.
- Size rows stay within budget, raised per R23 where they grow. The global file stays at most 200 KB gzip.

## Left to the builder

- Exact codon shade colors and the 2 token values, within the contrast rule.
- Popover and panel layout inside the UI spec's existing patterns (`ak-pop`, `ak-sheet`, `ak-item`).
- The CLI's usage text and table formatting.
- Whether `check` and the importer reuse `FIX` texts word for word or extend them.
- Task order and how tasks split across workflows.

## Estimates

Unmeasured, one developer: `prep` with writers and names 1.5 weeks, name search and typeahead 1 week, `check` 0.5, import 0.5, highlights 0.5 to 1, translation 0.5 to 1, docs and gates 1. Total 5 to 6 weeks.
