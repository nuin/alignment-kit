# Input formats and parser warnings

## Input formats

`parseAlignment` accepts aligned FASTA, Stockholm, CLUSTAL, PHYLIP, NEXUS, MSF and PIR/NBRF, detected from the content (or forced with `options.format`). PHYLIP may be sequential or interleaved, with relaxed or strict 10-character names. NEXUS reads the MATRIX of a DATA or CHARACTERS block, honoring FORMAT `datatype`, `gap`, `missing`, `matchchar` and `interleave`, quoted names and `[comments]`; missing characters (`missing`, default `?`) become gaps and `matchchar` expands to the first row's residue. MSF (GCG) reads `Name:` lines and turns `.` and `~` into gaps. FASTA, Stockholm, CLUSTAL and PIR also read `~` as a gap, with no warning. `?` is a gap only in NEXUS, where the file declares it as `missing`; in the other formats it means an unknown residue and is replaced as an invalid character (see the warnings below). PIR reads `>P1;ID`, the description line (may be empty) and sequence lines up to `*`; a file whose first record has no line ending in `*` is read as FASTA. `createAlignment` accepts `{ id?, name, sequence, species?, metadata? }[]`. All sequences must have equal aligned lengths. FASTA records with duplicate display names are retained; supplied IDs must be unique. Interleaved blocks must be separated by blank lines, contain the same row names and have equal chunk widths within each block. Stockholm GF/GS/GC/GR annotations are retained and coordinate lengths validated. The first line of a Stockholm or CLUSTAL text is kept in `metadata.headers` when it starts with `# STOCKHOLM`, `CLUSTAL` or `MUSCLE`, or when it does not have the `name sequence` shape. With `options.format` forced on a text without a header line, a first line of that shape is read as the first row.

A3M insertion notation is unsupported. Known `.a3m` files/URLs are rejected. Anonymous strings cannot reliably distinguish lowercase A3M insertions from lowercase aligned FASTA: callers must provide rectangular aligned input. Case is preserved in source rows and normalized for comparisons. `.` and `-` are gaps.

## Genome view inputs

`parseAlignment` does not read these formats. The genome view parsers (see [Genome view](genome.md)) read them.

| Format | Rule |
|---|---|
| mosdepth `regions.bed[.gz]` (`parseRegions`) | Tab separated, at least 4 columns, the last column is the mean depth. Intervals are 0-based half-open. With a 5th column or more, column 4 is the name. A bad line gives the warning `line N: bad regions line`. |
| mosdepth `thresholds.bed[.gz]` (`parseThresholds`) | Header line `#chrom start end region T1 T2 ...` (case-insensitive, with or without `#`), then one integer count of bases per threshold. The counts become fractions of the interval length in the detail panel only. A missing header gives `line N: thresholds header missing`. Files that differ between samples drop base fractions with one warning. |
| Wide TSV (`parseWide`) | Header `chrom start end name <sample>...`, then one mean-depth column per sample. |
| BED (`parseBed`) | Targets. 3 columns minimum. `#`, `track` and `browser` lines are skipped. A non-integer, negative or end below start gives `line N: bad interval`. |
| GTF and GFF3 (`parseGenes`) | The format is detected from `##gff-version 3` or a key=value ninth column, or forced. Coordinates are 1-based inclusive and stored 0-based half-open. GTF needs `transcript_id` and `gene_name` or `gene_id` on `exon`, `CDS` or `transcript` lines. GFF3 uses `ID`, `Parent`, `gene_name` and `Name`. `MANE_Select` is read from `tag`. One transcript per gene: `MANE_Select`, else most CDS bases, else most exon bases. The gene key is upper case. |
| PED (`parsePed`) | 6 whitespace-separated columns: family, sample, father, mother, sex, affected. Sex and affected values other than 1 or 2 become 0. `#` lines are skipped. |
| VCF | Needs a `#CHROM` line. Per record, GT, DP, GQ and AD are read from FORMAT. Genotype class: any `.` allele is no call, all alleles 0 is hom-ref, all alleles equal and non-zero is hom-alt, anything else is het. A FILTER other than `PASS` or `.` gives the filtered class, and the GT string is still shown. The end of a record is INFO `END`, or POS plus the REF length. |
| BGZF and tabix | gzip of any kind and BGZF are read by inflate (`DecompressionStream`). An index (`.tbi` or `.csi` with tabix header data) lets queries read byte ranges one gene at a time. Without an index the whole VCF is read into memory. CRLF line ends, blank lines and `#` lines parse like LF files. |

## Alphabet detection

Without the `alphabet` option (and without an MSF `Type:` or NEXUS `datatype`), `createAlignment` and `parseAlignment` count the letters of all rows. Gaps and `*` are not counted. The alignment is nucleotide when at least 90% of the letters are A, C, G, T, U or N, and RNA when U appears without T. Otherwise it is protein, so a short protein made only of IUPAC nucleotide codes, such as `ASDHKVNM`, is protein. An alignment with no letters is DNA. `detectAlphabet(alignment)` applies the same rule to the stored residues (sampled at about one million cells) and also returns `other`, the share of letters outside that set. A nucleotide alignment with more than 10% ambiguity codes (R, Y, K, M, S, W, B, D, H, V) is classed as protein; pass `alphabet: 'dna'` or `'rna'` for such data. The parser uses the same rule to choose `N` or `X` for invalid characters.

## Parser warnings

Recoverable problems no longer fail a load. The parser repairs them and lists them in `alignment.metadata.warnings` (absent when there are none). Each warning is `{ code, message, line?, rowId? }`; `line` is one-based and counts from the first line of the text, blank lines at the top included; `rowId` is the ID the row has in the alignment. Line numbers in parser error messages count the same way.

| Code | Case | Repair |
|---|---|---|
| `duplicate-id` | FASTA, PHYLIP or PIR rows with the same name | Later rows get `_2`, `_3` and so on (next free number) |
| `invalid-residue` | FASTA, Stockholm, CLUSTAL, PHYLIP, PIR, MSF or NEXUS characters other than letters, `*`, `-` and `.` (after `~` became a gap where the format allows it) | Replaced by `N` for nucleotide input, `X` otherwise (the `alphabet` option decides when given, else the [detection rule](#alphabet-detection)); one warning per row |
| `unequal-length` | Rows of different length, only with the `padShort` parse option (FASTA, PIR, MSF) | Short rows padded with trailing gaps; without `padShort` the load still fails |
| `unknown-stockholm-tag` | A `#=GF`, `#=GS`, `#=GR` or `#=GC` tag outside the Stockholm standard set, or a `#=` line of another kind | Kept in `metadata.stockholm` (or `metadata.headers`); one warning per tag |

The genome parsers report recoverable problems as plain strings with no `code` field: an optional warnings array argument, then the `warning` event of `GenomeViewer` and `Cohort.warnings`. Examples: `N sample(s) dropped, intervals differ from the reference: a, b`, `contig(s) missing from the gene model: chrX`, `N pedigree sample(s) not in coverage: ...`, `N VCF sample(s) not in coverage: ...`, `N variants in range, showing the first 5000`.

The viewer shows a warnings badge in the status bar (`visibility.warnings`). Clicking it lists the warnings in the message area, also when `visibility.messages` is off. The `warnings` event fires after each load (not after `removeRows` or an alphabet switch) with the same list, and `getWarnings()` returns the current list. `removeRows` drops the warnings of the removed rows. A strict PHYLIP name that fills all 10 characters is read as is with no warning, because a longer name would have shifted the sequence columns and failed the load. Stockholm export writes back comments and every `#=GF`, `#=GS`, `#=GR` and `#=GC` line, cut to the exported rows and columns.
