# Genome browser command line

`@nuin/genome-browser` installs one command, `genome-browser`, with 3 subcommands:

| Command | What it does |
|---|---|
| [`prep`](#prep) | Sorts, compresses and indexes GFF3, GTF, BED, bedGraph and VCF files, writes a gene-name index and a `browser.json` config |
| [`check`](#check) | Tests that a host serves byte ranges, CORS headers, the right bytes and the index files, before a page tries to load them |
| [`import`](#import) | Converts a JBrowse 2 `config.json` to a browser config and lists every part it skips |

```sh
npm install @nuin/genome-browser
npx genome-browser prep -o out genes.gff3 variants.vcf
```

The command needs Node 22 or later and has no dependencies: it uses `node:` built-ins only. The page API is in [Genome browser](genome-browser.md).

- Network use: `prep` makes no network request. `check` fetches only the URLs you give it and the index URLs derived from them. `import` fetches only the config URL you give it. Nothing is sent anywhere else, and there is no telemetry.
- Exit code: 0 on success, 1 on any error or failed check.
- Output: results go to stdout, and progress, warnings and errors go to stderr. Control characters in file names, header values and config text are written as `\uXXXX` escapes.
- Messages: every error has 3 parts. The first line names what failed and why, as `genome-browser: <what>: <cause>`. The lines after it, indented by 2 spaces, give the fix: an instruction, then the command, config line or header line to copy.
- `--debug` before or after the subcommand prints a stack trace for an unexpected error. `-h` or `--help` prints the usage, and `genome-browser <command> --help` prints the options and examples of one command.

## `prep`

```
genome-browser prep -o <folder> [options] <file>...
```

| Option | Value | Meaning |
|---|---|---|
| `--out <folder>`, `-o` | folder | Output folder for the files and `browser.json`. Required. It is created when it is missing |
| `--force` | none | Replace existing regular output files. Without it an existing output stops the run before installation |
| `--chrom-sizes <file>` | local path | Copy a plain contig length table to `chrom.sizes` and set `assembly.chromSizes` in `browser.json` |
| `--csi` | none | Write CSI indexes in place of TBI |
| `--bgz` | none | Name the outputs `.bgz` in place of `.gz`. Use it for a host, such as the Vite dev server, that adds `Content-Encoding` to `.gz` files |
| `--format <format>` | `gff3`, `gtf`, `bed`, `bedgraph` or `vcf` | Set the format of every input. It skips the detection by suffix and first line |
| `--no-names` | none | Skip the gene-name index |
| `--name-attrs <list>` | attribute names, split at commas | The attributes that name a GFF3 feature. Replaces the default list |
| `--max-bytes <bytes>` | whole number above 0 | Stop above this many bytes of text per file. Default 2,147,483,648 (2 GiB) |
| `--help`, `-h` | none | Print the options and examples |

The example VCF lists contig lengths in its `##contig` header. With annotations alone, run `genome-browser prep --chrom-sizes ref.sizes -o out genes.gff3`. Use a plain table up to 64 MiB with one contig name and positive integer length per line, separated by a tab. The first two columns of a FASTA index work.

Without lengths, `prep` still writes the files and explains how to add `assembly.chromSizes` or `assembly.sequence`. A gene's last coordinate does not tell you the length of its chromosome.

### Inputs

- Local paths only: plain text, gzip or BGZF. The gzip magic bytes decide, so `cat a.gz b.gz` and any multi-member file give every line. CRLF line ends and a leading byte order mark are removed.
- The format comes from `--format`, else from the suffix with `.gz` or `.bgz` removed (the rule of the browser, `formatOf`), else from the first line: `##gff-version` is GFF3 and `##fileformat=VCF` is VCF. Any other file stops `prep` with a message that asks for a suffix or `--format`, because GFF3 without a header looks like GTF and BED4 looks like bedGraph.
- A file with no format suffix that `--format` names gets the output name `<name without its last extension>.<format>.gz`: `annot.txt` with `--format gff3` writes `annot.gff3.gz`, so the browser infers its format.
- BAM, CRAM, FASTA, 2bit, BigWig and BigBed files need no `prep`. A message names them and gives the `samtools index` or `samtools faidx` command, or the config line to use.
- 2 inputs that would write the same output name (`a/genes.gff3` and `b/genes.gff3`) stop the run before anything is written. So does an output that is also an input.

### What `prep` does to each file

- It sorts by contig, start and input order. The sort is stable, so a GFF3 parent stays before its children when starts are equal. Contig order is the VCF `##contig` order, else the order of first appearance. A file that is already sorted is sorted again.
- Header lines go first, in input order. GFF3 `###` lines are dropped, a GFF3 `##FASTA` section is dropped, and BED `track` and `browser` lines are dropped, each with a warning that names the line count, because the tabix BED preset would index them as records.
- A record with a non-numeric or negative coordinate stops `prep` with the file name and line number, for example `genes.gff3 line 1,204`.
- It writes BGZF blocks of at most 65,280 uncompressed bytes, each raw deflate at level 6 with the header and `BC` field of SAMv1 section 4.1, then the 28-byte EOF block. One Node version writes the same bytes on every run.
- It writes a TBI index. It writes a CSI index when any record ends past 536,870,911, or with `--csi`. A record that ends at or before its start spans one base, the rule the browser's reader applies.
- Memory is about the decompressed input plus 40 bytes per line. Measured peak RSS on a 67 MB, 1,050,000-line GFF3 under Node 22 is 329 MB with `--no-names` and 534 MB with 500,000 names. `--max-bytes` stops a larger file before it is read further, and the message prints the `sort`, `bgzip` and `tabix` pipeline for that format.
- It stages all files and checks destinations before installing any output. It installs `browser.json` last. On an installation error it removes new files and restores previous files, including obsolete indexes. If recovery fails, the error gives the backup folder. A crash or concurrent writer can still leave a mixed folder. A name with `#`, `?` or `%` is written percent-encoded in `browser.json` and in column 7 of the names file. When the output suffix reads as another format than the one `prep` used (`--format bedgraph` on `coverage.bed`), `browser.json` lists `{"url": "coverage.bed.gz", "format": "bedgraph"}` for that track. A file name with a tab or a line break stops `prep` with an `mv` command.

### Outputs

| File | Content |
|---|---|
| `<name>.gz` or `<name>.bgz` | The sorted BGZF file, named for the input without `.gz` or `.bgz` |
| `<name>.gz.tbi` or `.csi` | The index |
| `names.tsv.bgz` and `names.tsv.bgz.idx` | The gene-name index, when an input is GFF3, GTF or BED and holds names |
| `chrom.sizes` | The supplied contig lengths when using `--chrom-sizes` |
| `browser.json` | A config with `tracks` and optional `assembly` and `names`, with URLs relative to the folder you upload. Also printed on stdout |

A run on 2 small files:

```sh
$ genome-browser prep -o out genes.gff3 variants.vcf
wrote genes.gff3.gz (3 records, 156 bytes) and genes.gff3.gz.tbi
wrote variants.vcf.gz (2 records, 177 bytes) and variants.vcf.gz.tbi
wrote names.tsv.bgz (6 names, 154 bytes) and names.tsv.bgz.idx
Upload the files in out/ to one folder on your host.
genome-browser check --config out/browser.json --base https://<your-host>/<folder>/
{
  "names": "names.tsv.bgz",
  "tracks": [
    "genes.gff3.gz",
    "variants.vcf.gz"
  ]
}
```

An existing output stops the run:

```sh
$ genome-browser prep -o out genes.gff3
genome-browser: out/genes.gff3.gz: the file exists
  Remove it or allow prep to replace it:
  genome-browser prep --force -o out <file>
```

### The gene-name index

`names.tsv.bgz` is BGZF and UTF-8, one name per line, with 7 tab-separated columns:

| Column | Content |
|---|---|
| 1 | The key: the name with ASCII A to Z folded to a to z |
| 2 | The name as written |
| 3 | The contig name of the file |
| 4, 5 | Start and end, 1-based, inclusive |
| 6 | The type: column 3 of GFF3, `gene` or `transcript` for GTF, `bed` for BED |
| 7 | The data file name, relative to the names file |

Lines are sorted by the UTF-8 bytes of the key, then the contig, then the start. Names of more than 200 bytes, or with a tab, newline or other control byte, are skipped. `names.tsv.bgz.idx` is plain text: a header line `#gb-names`, a version, the block and name counts, then the first key, the offset and the compressed size of each block.

Which names are indexed:

- GFF3: the features with no `Parent`, and those whose `Parent` has no `Parent`, with lines that share an `ID` on one contig joined into one. The types `exon`, `CDS`, `five_prime_UTR`, `three_prime_UTR`, `UTR`, `start_codon`, `stop_codon` and `intron` are never indexed. The attributes are `Name`, `ID`, `Alias` (split at commas), `gene`, `gene_name`, `gene_id`, `transcript_id`, `transcript_name` and `locus_tag`. An `ID` such as `gene:ENSG00000012048` also indexes the part after the prefix when the prefix is the type, `gene` or `transcript` (an mRNA with `ID=transcript:ENST00000000001` indexes `ENST00000000001`). `--name-attrs Name,ID` replaces the list.
- GTF: one `gene` entry per `gene_id` and one `transcript` entry per `transcript_id`, each spanning its lines.
- BED: column 4 when it is present and not `.`.
- VCF and bedGraph: none. When no input gives a name, no index is written and `prep` says so.

## `check`

```
genome-browser check [options] [<url|path>...]
```

| Option | Value | Meaning |
|---|---|---|
| `--origin <url>` | an http or https origin | The origin of the page that loads the files. Default `https://example.com`, and the report names the origin used. A host that allows only listed origins fails with the wrong one |
| `--header <header>`, `-H` | `name: value`, repeatable | A request header, for a host that needs authentication. It goes only to the origins (scheme, host and port) of the URLs named on the command line, `--base` and `--config`. Values are never printed |
| `--config <file or url>` | a browser config | Check every URL in it: assembly sequence, `.fai`, `.gzi`, aliases, chromSizes, cytobands, trackMeta, names and `.idx`, tracks and their indexes, and the URLs of `sources` |
| `--base <url>` | an http or https folder URL | The folder that relative URLs of `--config` resolve against. A relative URL without it fails, with the fix naming `--base` |
| `--json` | none | Print the results as JSON |
| `--help`, `-h` | none | Print the options and examples |

`check` uses `node:http` and `node:https`. It follows no redirect, sends the `Origin` and `-H` headers as given, and sends `Accept-Encoding: gzip, deflate, br` as a browser does. It reads the raw bytes with no decoding, because Node `fetch` would decode a compressed body and hide a transfer-encoding fault. It reads at most 65,536 body bytes of a request, and a config of at most 16 MiB.

| Check | Request | ok | warn | fail |
|---|---|---|---|---|
| `assembly` | Config and VCF headers | No extra row when a source is present | VCF header exceeds the probe | No source for contig lengths |
| `ranges` | GET with `Range: bytes=0-65535` and the `Origin` | 206 with a `Content-Range` that starts at 0 | 200 with a length of 64 MiB or less: the browser reads the whole file | 200 above 64 MiB, a redirect (the `Location` is shown), a 4xx or 5xx, or a network error |
| `origin` | the same | `Access-Control-Allow-Origin` is `*` or the origin, or the URL has the same origin as `--origin` (a same-origin fetch needs no CORS headers) | | missing, or another origin |
| `expose` | the same | `Access-Control-Expose-Headers` lists `Content-Range` | `*` while `-H` sends credentials | missing |
| `encoding` | the same | no `Content-Encoding`, or `identity` | | any other encoding: offsets would point into decoded bytes |
| `format` | the first bytes; for a VCF track with `genotypes: true` also the header, which gives the sample count and the `##FORMAT=<ID=GT` line (below) | BGZF for `.gz`, `.bgz` and `.bam`, the BigWig or BigBed signature, the 2bit signature, text for plain suffixes | plain gzip of 64 MiB or less, or a suffix that names no format | plain gzip above 64 MiB, plain text above 64 MiB (a BED, bedGraph, BEDPE, GFF3, GTF or VCF file, or a chromSizes or alias table), or a BAM that is not BGZF |
| `preflight` | OPTIONS asking to send `Range` and any `-H` names | allowed with `Access-Control-Allow-Origin` of `*` or the origin on the answer, or a same-origin URL | refused with no `-H`: only browsers older than Chrome 99, Firefox 117 and Safari 16.0 send it for one range | refused with `-H`, or an answer with no `Access-Control-Allow-Origin` (browsers block the request) |
| `index` | the same checks on each candidate URL, in order; a `.tsv.bgz` URL checks `<url>.idx` | the first candidate passes, or the format needs none | none found for a file of 64 MiB or less (not a BAM) | none found above 64 MiB, or a missing `.bai`, `.csi`, `.fai`, `.gzi` or `.idx`: the browser cannot open a BAM without its index. A signed URL whose index answers 401 or 403 says the signature covers one file and shows the config line for a signed index URL |

For CRAM, `check` probes the 3.0 or 3.1 signature and the first compressed CRAI row. A config needs `assembly.sequence`. Reference bases are verified when a browser reads a slice.

With `--config`, a separate `assembly` failure means that no source supplies contig lengths, even if all file checks pass. A size table, sequence, visible BAM, BigWig, BigBed or VCF with lengths can supply them. A VCF header that extends beyond the probe without a length gets a warning. This check looks for a source. It does not validate every row or mount the page.

For a VCF track of a `--config` file with `genotypes: true`, the `format` row also reads the header from the first 64 KiB of the body (it inflates the BGZF blocks there up to the end of the `#CHROM` line, at most about 1 MiB of text, and stops at a block that inflates past 64 KiB) and adds the sample count and whether a `##FORMAT=<ID=GT` line exists, as `BGZF, 2,504 samples, GT`. It warns when the `#CHROM` line has no sample columns (`no sample columns`, so the track has no rows) and when the header has no `##FORMAT=<ID=GT` line. When the header passes 64 KiB it says `samples not counted`. For duplicate sample IDs the row prints the count and the sample column of the first repeat, never an ID. No sample ID reaches the output, text or `--json`.

A local path gets the `format` and `index` checks only. Every `warn` and `fail` line carries its fix: the header to send, the command to run or the config line to change.

```sh
$ genome-browser check out/genes.gff3.gz
origin https://example.com

/home/ana/out/genes.gff3.gz
  ok   format    BGZF
  ok   index     genes.gff3.gz.tbi
```

With `--json` the output is `[{ "url": ..., "checks": [{ "name", "status", "detail", "fix"? }] }]`. The exit code is 1 when any check fails and 0 when all checks are `ok` or `warn`.

## `import`

```
genome-browser import [options] <config.json|url>
```

| Option | Value | Meaning |
|---|---|---|
| `--assembly <name>` | a name or alias | The assembly to import. Default: the first. Each other assembly is skipped |
| `--base <url>` | an http or https URL | The folder URL that relative paths of the config resolve against. End it with `/`: `https://cdn.example.org/jb` drops `jb`, and `import` prints a note. Default: the config URL |
| `--force` | none | Replace an existing regular output file. The input, its aliases and symbolic link destinations are always refused |
| `--out <file>`, `-o` | a file | Write the JSON here. Default: print it on stdout |
| `--help`, `-h` | none | Print the options and examples |

`import` reads one config of at most 16 MiB and 10,000 tracks. It follows no redirect and waits 30 seconds at most. The skipped parts and notes go to stderr, one line each, as `skipped <what>: <reason>`. The output is JSON with 2-space indent and one key order, `assembly`, `names`, `locus`, `tracks`, and in a track `id`, `name`, `type`, `sources`, `layout`, `scale`, `format`, `url`, `index`, `category`, `metadata`, then display options, so a diff of 2 imports reads well. The exit code is 1 when no track and no sequence came out.

What maps:

| JBrowse 2 | Browser config |
|---|---|
| Assembly `IndexedFastaAdapter`, `BgzipFastaAdapter`, `TwoBitAdapter`, or a `uri` shorthand | `assembly.sequence`, with `index` and `gzi` |
| `ChromSizesAdapter`, or a 2bit `chromSizesLocation` with no sequence | `assembly.chromSizes` |
| `refNameAliases` | `assembly.aliases` |
| Assembly `cytobands` with a `CytobandAdapter` and its `cytobandLocation`, or a `uri` shorthand | `assembly.cytobands` |
| `CramAdapter` with `cramLocation`, `craiLocation` or `index.location` | An alignment track using the selected assembly sequence. The browser ignores track-level reference adapters. |
| `BamAdapter`, with `index` and `csi` | an alignment track |
| `VcfTabixAdapter`, `VcfAdapter` | a variant track |
| A `LinearVariantDisplay` with `genotypes.show: true`, or a `LinearMultiSampleVariantDisplay` or `LinearMultiSampleVariantMatrixDisplay`, on a VCF track | `genotypes: true` on the track. The 2 multi-sample display names are unverified: the pages that would name them returned 404 when the mapping was written |
| `BedpeAdapter`, with its `bedpeLocation` | a variant track with `format: 'bedpe'`; a `LinearArcDisplay` or `LinearPairedArcDisplay` on a variant track sets `arcs: 'on'`; `columnNames` is skipped with a note |
| `Gff3TabixAdapter`, `Gff3Adapter`, `GtfTabixAdapter`, `GtfAdapter`, `BedTabixAdapter`, `BedAdapter`, `BigBedAdapter` | a feature track, with `format` set from the adapter |
| `BigWigAdapter`, `BedGraphTabixAdapter`, `BedGraphAdapter` | a signal track |
| `MultiQuantitativeTrack` with `MultiWiggleAdapter` | a signal track with `sources`, a `layout` from its `LinearWiggleDisplay` or `MultiLinearWiggleDisplay`, and up to 64 sources |
| A track `uri` with no adapter | a track whose type the file suffix gives |
| Track `category` and `metadata` | `category` and `metadata` on the track; numbers and booleans become text |
| `defaultSession` with a `LinearGenomeView` | `locus`, and `visible: false` on the tracks the view does not list |

Only tracks whose `assemblyNames` include the chosen assembly are imported. A relative `uri` resolves against its `baseUri`, else `--base`, else stays relative, and a note says the page URL will resolve it.

What is skipped, each with a reason and a next step in the output: local paths, blob and internet-account locations, other track types such as GWAS, LD, MAF and synteny, unknown adapters, `aggregateTextSearchAdapters` and `textSearching` (run `genome-browser prep`), `cytobands` with another adapter type, with no URL or at the top level of the config, the settings of a genotype display and of `samplesTsvLocation` and `pedigreeLocation` on a VCF adapter (one `genotypeSettings` note per track: set `genotypes` on the track in `browser.json`), `geneticCodes`, `plugins`, `connections`, `internetAccounts`, `configuration`, a `category` that breaks the folder rules, `metadata` entries that do not map, `displays` and other views. The same table is exported as `SKIP` from `@nuin/genome-browser/jbrowse`, which also exports `fromJBrowseConfig(json, opts)` and `orderConfig(config)` for use in a page or in Node.

```sh
$ genome-browser import config.json -o browser.json
wrote browser.json (13 tracks, 0 skipped parts)
```

### Hi-C files

The importer accepts JBrowse 2 [HicAdapter](https://jbrowse.org/jb2/docs/config/hicadapter/) locations, adapter URIs and track URIs ending in `.hic`. The check command recognizes the v8 and v9 magic bytes. The internal index needs no companion file. Open the map to verify the blocks in the chosen region.
