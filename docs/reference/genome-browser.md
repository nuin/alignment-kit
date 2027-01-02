# Genome browser

```sh
npm install @nuin/genome-browser
```

`@nuin/genome-browser` draws one coordinate axis with stacked tracks of sequence, features, variants, signal and reads from indexed files. It reads the files by byte range in the browser, so no server component is needed. It has no runtime dependencies and no dependency on the other packages. It shows values as given in the input files and makes no clinical interpretation: no pathogenicity, ACMG, pass or fail, or reportable status. Thresholds only choose colors.

Nothing leaves the browser except fetches of the URLs the page passes and the index URLs derived from them. There is no telemetry, no CDN fetch and no reference lookup.

The package also ships a command, `genome-browser`, that sorts, compresses and indexes feature and variant files, writes a gene-name index, checks a host and converts a JBrowse 2 config. See [Genome browser command line](genome-browser-cli.md).

The command menus, the track selector, the track menu, the export, share, highlight and shortcut dialogs and the detail panel load on first open, one file from the folder of the entry file (the menu and the dialogs also load a second small file). A click opens the panel once its file arrives, so code that clicks a control and reads the panel in the same tick must wait. `genome-browser.global.js` holds them inline and fetches none.

## Menus and commands

Open **Find command** or press **Ctrl+K** (**⌘K** on Mac) with focus in the browser. Type part of a command and press Enter to run the first available match. The menu buttons work with the arrow keys and Escape. Text fields keep their own editing shortcuts.

| Menu | Tasks |
| --- | --- |
| File | Add a local track and its indexes, connect a track URL, save a named view, export a session, share or save a figure. The hosted and offline examples also open new sessions, recent sessions and JBrowse 2 configurations. |
| Add | Compare linear regions, explore a circular overview, open a PAF dotplot or synteny view, browse a spreadsheet, inspect structural variants or split a breakpoint pair. |
| View | Manage visible tracks, fit heights to the window, compare regions, flip a single region horizontally, browse the assembly or reset the layout. |
| Tools | Undo and redo, search the reference, plot GC content, export FASTA, manage highlights and contigs, adjust display settings, compare coverage and save BED intervals. |
| Help | Compare plugins and tools, see shortcuts and navigation tips. The hosted and offline examples include guided comparisons. |

**View → Compare regions** accepts one location per line. Try `chr1:4,801-4,900` and `chr1:6,201-6,300` in the BAM and CRAM example. Add highlights from the ruler or duplicate the active window before changing its coordinates. There is room for up to eight regions at a sufficient width. **Flip horizontally** reverses the coordinate direction and preserves readable labels in the view and image exports. It leaves the bases on their original strands. Opening multiple regions restores forward direction.

**Tools → Find sequence** scans the active window of an indexed reference. Use 1 to 64 IUPAC DNA letters over at most 1,000,000 bases. Searches include overlapping matches. Both strands includes the reverse complement and counts a palindromic query once per position. Ambiguous reference bases never match. The count covers the whole window, the list and TSV show the first 500 hits, and the browser holds 100 highlights in total. GC percentage uses called A, C, G and T bases as its denominator. Save the forward sequence or its reverse complement as FASTA. **Save regions as BED** converts all visible 1-based inclusive regions to 0-based half-open intervals.

**Tools → Regions of interest** adds a local BED file of up to 1 MiB to your highlights. Select an interval to navigate there or use **Add current region**. The browser checks every interval before import. The total limit is 100 highlights. Open larger sets as tracks. **Export highlights** writes a BED file with 0-based starts and exclusive ends. Names from the fourth column stay in memory and appear in the BED export. A saved session retains the intervals only.

**Tools → Compare coverage** summarizes the loaded depth columns for each visible BAM or CRAM and region. The mean includes zero-depth bases. Covered bases have positive depth. Missing, truncated or loading windows are omitted. The TSV holds track labels and coordinates, so review it before sharing. The track menu can also export one alignment track, list a feature or variant track, or open the reference search.

**Add → Spreadsheet view** filters loaded feature and variant rows. Coordinates are 1-based inclusive. Overlapping windows may list the same record twice. A density summary cannot supply individual rows. **SV inspector** offers a split action for records with two mapped ends. **Circular view** draws the longest 64 contigs, the current regions, highlights and up to 500 distinct loaded breakpoint links. Select a contig to open it.

**Dotplot view** and **Linear synteny view** share the last local uncompressed PAF in memory. Choose a contig pair or try the synthetic example. Each preview draws up to 2,500 blocks and lists the first 50. Select a block to open the target when its contig and length match the assembly. Use [Synteny Canvas](synteny.md) for files above 5 MB, indexed alignments or larger comparisons.

**Tools → GC content** divides the active reference region into at most 50 bins. The percentage is the count of G and C divided by the count of called bases. Lowercase bases count. Ambiguous bases are excluded. A bin with no called bases has a blank percentage in the TSV. Choose a bar or a row to center that interval in the active region. The browser limits the closest view to 20 pixels per base.

**Help → Plugins and tools** compares 30 JBrowse 2 plugin names with tasks in Alignment Kit. Choose **IGV Desktop** for nine workflows and links to the corresponding commands. Search by plugin name, file format or task. **Built in** means the browser provides the listed task. **Limited** explains the boundary. **Unavailable** identifies missing support. **In use** lists tracks, formats and their status at the time of inspection. **Host tools** shows the extra actions supplied by the embedding page.

### History and extensions

Undo with **Ctrl+Z** or **⌘Z**. Add Shift to redo. The browser remembers up to 40 changes of region, highlights and track settings. A continuous pan counts once. Adding or removing a track starts a fresh history. Theme, display direction and tool visibility are local preferences outside that history.

**File → Saved views** keeps up to 20 named layouts in the browser instance. The hosted and offline launchers also retain up to five previous session configurations in tab memory until you clear them or reload. Opening a recent configuration shows a preview first. Re-select local files as needed. Export a session JSON to keep a view after closing the page. Session files can contain URLs.

Embedding pages can supply a `commands.open` callback to handle Files, URLs, Session, JBrowse 2 and Examples. Without it, **Import view settings** applies a session to the current tracks without following its data links. Supply trusted actions in `commands.tools` as objects with a `name` and a `run` callback. **Tools → Manage tools** controls which optional actions appear. Callback code belongs to the host and stays out of session files. The browser does not download or execute third-party plugins.

## Setup

```ts
import { createBrowser } from '@nuin/genome-browser';
import '@nuin/genome-browser/style.css';
const browser = await createBrowser(document.getElementById('gb')!, {
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38.2bit', aliases: 'https://data.example.org/hg38.aliases.txt' },
  tracks: [
    'https://data.example.org/genes.gff3.gz',
    { url: 'https://data.example.org/sampleA.bam', name: 'Sample A', id: 'a' },
    { url: 'https://data.example.org/atac.bw', type: 'signal', color: '#2a7' },
  ],
  locus: 'chr17:43,044,295-43,125,483',
  hash: true,
});
browser.on('locus', l => console.log(l.contig, l.start, l.end));
```

The container needs a height. `createBrowser` resolves after the contig list loads.

`BrowserConfig`:

| Key | Meaning |
|---|---|
| `assembly` | `{ name?, sequence?, chromSizes?, aliases?, cytobands? }`. Optional. See Assembly |
| `tracks` | A URL string or a `TrackConfig`. A string is always a URL, resolved against the page URL, as are the relative URLs of a `browser.json`; the guide shows how to resolve them against a data folder. Inline text needs `{ text }` |
| `locus` | Start view. Default: the whole first contig. With `names` set it may be a feature name; it resolves after the browser is ready, and without a match the default view stays. Several loci or names separated by spaces open up to 8 regions side by side. See Regions side by side |
| `names` | A gene-name index for search across tracks that are not loaded. See Name search |
| `highlights` | Regions to mark on the ruler and under the data. See Highlights |
| `trackMeta` | A URL or a `File` of a tab-separated table of folders and metadata per track ID. Optional. See Track folders and metadata |
| `theme` | `'auto'` (follows `prefers-color-scheme`), `'light'` or `'dark'`. Not part of the state |
| `size` | `'compact'` (default) or `'large'`. Any other value gives `'compact'`. See Appearance. Not part of the state, the session or the address |
| `hash` | Default `false`. `true` writes the view to the page address. See Session and sharing |
| `worker` | `true` (default), `false` to run on the main thread, or a worker source |
| `fetchInit`, `allowOrigins` | `fetchInit` goes only to the page origin and to origins in `allowOrigins` |
| `state` | A `BrowserState` to start from. A state that holds the `highlights` key replaces `highlights` of the config; a state without it keeps them |

Fetches use `redirect: 'manual'`. A redirect becomes the `redirect` error.

`getState`, `setState` and share links cover at most 1,000 tracks.

### Assembly

- `assembly.sequence` gives contig names and lengths (from `.fai` or the 2bit index). `chromSizes` is accepted when there is no sequence.
- Without `assembly`, the contig list comes from the first track that carries lengths: BAM `@SQ`, VCF `##contig` with `length`, the BigWig or BigBed chromosome tree. A lone BAM URL is a valid config. A FASTA or 2bit file dropped while no sequence is set becomes the assembly sequence. The assembly cannot change after that; a new assembly needs a new browser.
- Without a sequence, or on a contig the sequence lacks, reads set no base marks: reads without a sequence still mark shared insertions and deletions and show `Load a sequence to mark shared base changes` in the legend. `g` still groups at a shared insertion.
- `cytobands` is a URL or a `File` of a UCSC `cytoBand.txt` or `cytoBandIdeo.txt`, plain or gzip. With it, the overview row of each region draws the contig as an ideogram. See Ideogram.
- `aliases` is a URL or an object. A file is tab separated: first column canonical, the other columns aliases. An object maps a canonical name to a list: `{ chr1: ['1', 'NC_000001.11'] }`.
- Each track maps its file's contig names to the canonical names: exact match, then aliases, then the `chr` prefix rule. A track with no matching contig shows the `contig` error.

### Ideogram

`assembly.cytobands` is read whole on the main thread, as `chromSizes` is, and never holds start-up back: the bands draw when the file has loaded. The 4 UCSC columns after the contig are start (0-based), end, name and `gieStain`. The data follows the UCSC table schemas `cytoBand` and `cytoBandIdeo`. For hg38: `curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz`.

- Rows: 5 tab-separated columns. Lines that start with `#` are skipped. At most 1,000,000 rows are read, a name keeps 64 characters, and the file is capped at the plain-file cap of 64 MiB before and after inflating.
- Contig names map through the assembly, so `1` and `chr1` both work with an alias table. Rows on a contig the assembly lacks are dropped without a message.
- Stains: `gneg`, `gpos25`, `gpos33`, `gpos50`, `gpos66`, `gpos75`, `gpos100`, `gpos` (read as 100), `acen`, `gvar`, `stalk`. Any other stain draws as `gneg`. A `cytoBandIdeo` row with no name and the stain `gneg` marks a contig with no bands, which draws the plain bar.
- A row whose start or end is not a whole number, or whose end is below its start, is skipped. The first one is reported once through `on('error')` as a `format` error with `trackId` `cytobands`, naming the file, the line and the column, with the count of skipped rows. The other rows load.
- A file that cannot be read gives one `error` event with `trackId` `cytobands`. A fetch, size or gzip failure keeps its own code and message (`http`, `too-large`, `format`, `redirect`). Any other read failure gives the message `Ideogram unavailable for <file>` and a fix. The browser then runs with the plain bar.
- Drawing: the body spans x 8 to the width less 8 and y 5 to 12, with rounded ends. `gneg` is the background inside a 1 px outline, `gposN` draws `--ak-band` at alpha N/100, `gvar` draws `--ak-band-var`, `stalk` draws a 3 px bar in `--ak-band-var` and `acen` draws 2 triangles in `--ak-band-acen` that meet at the centromere. Bands narrower than 1 px merge into the neighbor with the darker stain. The view lens draws as a 1.5 px outline, so the bands under it stay visible.
- The 3 tokens `--ak-band`, `--ak-band-acen` and `--ak-band-var` are set on `.ak-browser` in light, dark and auto. A `File` in `assembly.cytobands` is left out of `exportSession`; a URL is kept. SVG and PNG exports draw the ideogram.
- Bands are cytogenetic coordinates as the file gives them. The browser adds no gene, disease or dosage layer.

## Tracks

A track is a URL string or an object with `url`, `file` or `text`, and optional `index`, `gzi`, `type`, `format`, `name`, `id`, `color`, `height`, `visible`, `category`, `metadata` and the display options below.

The track `id` is the one you pass, else an 8-hex hash of the URL without its query string, or of a local file's name and size. A rotated signature in a signed URL keeps the same ID. Give explicit IDs when links must survive a rename.

### Inference table

Suffixes are matched case-insensitively after removing a query string. A derived index URL keeps the query of the data URL.

| Suffix | Type | Index tried, in order |
|---|---|---|
| `.hic` | hic | built in |
| `.cram` | alignment | `.cram.crai`, `.crai` (replacing `.cram`) |
| `.bam` | alignment | `.bam.bai`, `.bai` (replacing `.bam`), `.bam.csi` |
| `.vcf.gz`, `.vcf.bgz` | variant | `.tbi`, `.csi` appended |
| `.gff3.gz`, `.gff.gz`, `.gtf.gz`, `.bed.gz`, `.bedgraph.gz`, and the same with `.bgz` | feature or signal | `.tbi`, `.csi` appended |
| `.vcf`, `.gff3`, `.gff`, `.gtf`, `.bed`, `.bedgraph` | as above | none, loaded whole |
| `.bedpe`, `.bedpe.gz`, `.bedpe.bgz` | variant | none for `.bedpe`, loaded whole; `.tbi`, `.csi` appended for the other two |
| `.bb`, `.bigbed` | feature | built in |
| `.bw`, `.bigwig` | signal | built in |
| `.fa`, `.fasta`, `.fna` | sequence | `.fai` |
| `.fa.gz`, `.fasta.gz`, `.fna.gz`, and the same with `.bgz` | sequence | `.fai` and `.gzi` |
| `.2bit` | sequence | built in |

A `.gz` or `.bgz` file without a tabix or CSI index loads whole if it is under the plain-file cap. Set `type`, `format` or `index` to override the inference. Local files: `{ file, index }` with `File` objects, or drop several files at once; index files pair with data files by name.

### Formats

| Track | Formats | What it draws |
|---|---|---|
| Hi-C | .hic v8 and v9 | Observed contact counts for pairs of bins within a region |
| Sequence | FASTA with `.fai` (and `.gzi`), 2bit | Letters at 7 px per base or more, colored blocks down to 0.5 px per base, forward and reverse complement rows. 2bit soft-mask shows as lowercase |
| Feature | GFF3, GTF, BED3 to BED12, BigBed | Genes, transcripts, exons and CDS. GFF3 joins features by `ID` and `Parent`; GTF groups by `transcript_id`, then `gene_id`. BED12 blocks and thick ranges draw exons and CDS. BigBed extra fields show in the detail panel |
| Variant | VCF, BEDPE | One mark per record, colored by class: SNV, MNV, insertion, deletion, symbolic SV, BND. Breakend pairs and BEDPE rows also draw as arcs in a band on top of the track (see Structural variants). The detail panel lists every INFO key with its `##INFO` description. With `genotypes: true` the track also draws one row per sample (see Genotypes) |
| Signal | BigWig, bedGraph | Bars, line or points. Negative values draw below the zero line. Give `url` or `sources`: 1 to 64 BigWig or bedGraph files in one track |
| Alignment | BAM and CRAM | Coverage and packed reads |

CRLF and LF text files give the same records. Plain or gzip.

### Hi-C contact maps

Open a local file with `{ file }` or use a URL. A map can provide the assembly on its own.

```ts
const map = await createBrowser(container, {
  tracks: [{ name: 'Observed contacts', url: 'contacts.hic' }],
  locus: 'chr1:1000001-2000000'
})
```

Each region has two axes showing the same interval. Positions increase to the right and downward. The readout gives one-based intervals and the observed count. Color intensity uses a log scale up to the largest count in the fetched window, including pan padding. A stronger color in one panel cannot be compared directly with a color in another. The track label reports the bin width and maximum. The browser chooses a base-pair resolution for the zoom level and limits a matrix to 1,024 bins on each axis.

The [v8](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV8.md) and [v9](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV9.md) readers use embedded indexes and observed counts. Inter-contig matrices, fragment bins, normalization vectors, expected values and `.mcool` are outside this release. Remote maps need byte ranges. The header and master index each have an 8 MiB prefix limit. Matrix metadata and individual compressed or inflated blocks each have a 32 MiB limit. The usual per-query limits also apply. A custom ESM worker needs `hic.js` next to `browser-worker.js`. The standalone script includes its own reader.

### Genotypes

`genotypes: true` on a VCF track draws the sample calls as a matrix under the marks strip: one row per sample, one cell per call, placed at the genomic position of its record. It is an option of the `variant` type and is off by default. A track without it fetches, draws and saves state as before. BEDPE tracks and other types refuse it.

The `GT` field gives 6 call classes. Five draw in the tokens `--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed` and `--ak-gt-part`, and `no call` draws the background. The readout and the live region say the class in words, with `, phased` or `, haploid` when the call is.

| Class word | `GT` text | Token |
|---|---|---|
| `no call` | `./.`, `.`, `.\|.`, an empty cell, FORMAT without `GT`, a text with no allele index | none (background) |
| `hom ref` | `0/0`, `0\|0`, `0`, `0/0/0` | `--ak-gt-ref` |
| `het ref/alt` | `0/1`, `1\|0`, `0/2`, `0/0/1`, `0/1/2`: a 0 and a non-zero allele | `--ak-gt-het` |
| `hom alt` | `1/1`, `2\|2`, `1`, `1/1/1` | `--ak-gt-alt` |
| `het alt/alt` | `1/2`, `1\|2`, `1/2/2`: 2 or more different non-zero alleles and no 0 | `--ak-gt-mixed` |
| `partial call` | `./1`, `0/.`, `.\|1`, `0/*`: some alleles missing and some called | `--ak-gt-part` |

A call is phased when it has 2 or more alleles and every separator is `|`, so `0/1\|2` is unphased. A lone allele is haploid. `GT` may sit anywhere in FORMAT, and a record with fewer sample columns than the `#CHROM` line gives no call for the missing ones. `FT`, `GQ`, `DP` and every other FORMAT key never change a class or a color, and no cell dims or hides by `FILTER`. The class is the only meaning of a color. Nothing in the matrix is a pathogenicity, pass or fail cue.

Rows:

- A track with `genotypes: true` has a default height of 200 px (230 with arcs on), which is the 40 px of a variant track plus 160 px of rows. A height set by a drag of the bottom edge stays. The maximum is 1,000 px, which shows 978 rows at 1 px.
- `sampleHeight` is `'auto'`, or a row height of 8 px, 4 px or 1 px. Auto takes 8 px when every listed sample fits at 8 px, else 4 px when all fit at 4 px, else 1 px. Rows under 8 px draw no no-call outline.
- The matrix draws in one write-once fill per frame: each pixel column takes the first of up to 8 covering variants that has a call, shortest span first. A pixel never mixes 2 variants.
- Rows scroll inside the track by the vertical wheel over the rows (at an end the wheel goes to the page), by Up, Down, PageUp, PageDown, Home and End on a focused track, and by a thin scrollbar at the right edge that works by touch. Alt+Up and Alt+Down still move the track. While no region of the track draws rows (density, a region past the cell cap, a track too short for one row, or no sample listed), the scrollbar hides and the wheel, these keys and `s` go to the page.
- The menu rows `Genotypes`, `Sample height`, `Sort samples` and `Filter samples` of the variant menu, and `genotypeView(id, { sort, filter })`, set the order. `sort` is `'file'`, `'name'` (one `Intl.Collator` with `numeric: true`, ties in file order) or `'call'` (the call at the selected variant: hom alt, het alt/alt, het ref/alt, partial call, hom ref, no call, ties in file order). `filter` is a case-insensitive name substring of at most 100 characters. The key `s` cycles the sort. A sort or filter change moves the offset and the cursor to row 0. Without a selected variant on the track, `'call'` keeps file order and a legend note says `Select a variant to sort by its calls`.
- Pointer over the rows reads 3 lines: the sample name (`<name> (column <k>)` when a name repeats), the class, and `contig:pos REF>ALT` of the variant the pixel shows. A click selects that variant, puts the row cursor on that sample and opens the detail panel with a section `Sample <name>` that lists every FORMAT key of the sample with its `##FORMAT` description, as given.
- `VcfHeader.format` holds the `##FORMAT` lines (`number`, `type`, `description`), parsed as `info` is. It is a new field of the public `VcfHeader`.

Limits:

| Limit | Value |
|---|---|
| Cells held per track across regions | `GT_CELLS`, 16,777,216 |
| Records per region | 5,000. Above it the track turns to density, marks and matrix both, and a legend note says `Genotypes show at 5,000 records or fewer in the window` |
| Filter | 100 characters |
| SVG | 200,000 rects |
| Candidates per pixel column | 8 |

- The cell cap is decided by the active region first, then the others from left to right. A region that does not fit draws no rows and the track emits one `gtCap` error, once per overflow. Closing a region or zooming in brings the matrix back.
- `gtNone` is the error for `genotypes: true` on a file with no sample columns. The track draws its marks only.
- `gtSvg` is the error for an SVG export that would pass 200,000 rects. The SVG then holds the marks and a line `Genotype rows are not in this SVG; export PNG`. PNG has no cell cap.
- The reader keeps the sample text of a record only for the detail panel. A window that is decoded blanks the text of each record after its calls are read, so a 2,504-sample window holds one byte per cell.

What stays in memory: sample names, the sample filter, the sort, the row offset, the row cursor and the selected sample. They are never in `tv.options`, the state, the hash, the share link, `exportSession()`, an event, an error message or the console. The Share panel lists them as `Sample names, the sample filter, the sort and the row position` under `Never in the link`. A figure draws the rows in the shown order from the shown offset, as pixels with no labels, and holds no name or filter text. `genotypes` and `sampleHeight` in the state are the only two keys the feature adds.

JBrowse 2 import: `genotypes.show: true` on a `LinearVariantDisplay` of a variant track gives `genotypes: true`. `LinearMultiSampleVariantDisplay` and `LinearMultiSampleVariantMatrixDisplay` also give `genotypes: true`, flagged unverified: the 2 pages that would name them returned 404 when the mapping was written. Settings of the display or the adapter (`rows`, `facet`, `filter`, `colorBy`, `groupBy`, `showTree`, `samplesTsvLocation`, `pedigreeLocation` and the rest) are skipped under one note, `genotypeSettings`, once per track.

### Structural variants and BEDPE

A variant track draws a band of arcs above its marks when the fetched window holds a breakend pair or a BEDPE row. The browser reads what the file says and draws it. It derives no structural variant type, and nothing in the band or the detail panel judges a call.

- Band: `min(40, h - 22)` px on top of the track. The 22 px strip below it holds the marks, with the glyphs centered 11 px into the strip. A track under 34 px has no band and its marks stay at half the height. The default height is 70 px (88 px large) when `arcs` is `'on'` or the track is BEDPE, and stays 40 px (50 px large) otherwise. A set `height` wins.
- When the band shows: with `arcs` unset, once the window holds a breakend or a BEDPE row, and it stays while you pan to windows without one, until `arcs` is set or the track reloads. `arcs: 'on'` shows it always and adds symbolic `<DEL>`, `<DUP>` and `<INV>` records as arcs. `arcs: 'off'` shows no band. The band shows in every region of the track when it shows in one.
- One arc draws per join. The 2 lines of a breakend pair, and the 2 views of a BEDPE row, share one key and draw once. Equal feet of one class share a key too, so 2 events with the same feet draw 1 arc; each keeps its own mark, keyboard item and detail panel.
- At most 500 arcs draw per region, the longest first by pixels. A note counts the rest. The band draws at 5,000 records or fewer in the fetched window; above that the track switches to density and draws no arc.
- An arc is a quadratic curve from one foot to the other on the baseline of the band, 1.5 px wide, 3 px for the selected record, dashed for `IMPRECISE`. Its height is `min(band - 6, 6 + 0.35 x distance)`. `CIPOS` and `CIEND` draw as a 2 px bar on the baseline. An end whose mate lies more than one region width away, or on another contig, draws a stub, 14 px wide, with the label `<contig>:<pos>` of the mate. A single breakend draws its stub toward its open side and no label.
- Joins: with 2 or more regions, one curve joins the 2 ends of a key that sit in 2 columns, in place of 2 stubs and 2 labels. A join is a quadratic curve on the band floor from one end to the other across the gap, in the class color, 1.5 px wide, 3 px for the selected record, dashed for `IMPRECISE`. Its height is `min(band - 6, 6 + 0.35 x dx)`. Each end takes a 12 px hit box, so a click on either end opens the detail of the record.
- Joins follow the Arcs setting. `'off'` draws no band and so no join. Unset (Auto) joins breakend pairs and BEDPE rows. `'on'` joins deletions, duplications and inversions too. A track under 34 px draws no band and no join.
- A join forms when both columns hold a line of the key. It also forms when the far column holds no copy of the record, as for an indexed BEDPE read from anchor 1, a breakend file with one line per event, or a column above 5,000 records. The join then draws from the near end, and only that end takes a hit box.
- A key with both ends in the view of one column draws its arc there and no join. At most 500 joins draw per track: the active column first, then the columns left to right, then record order. The footer counts the rest once per key: `<n> joins not drawn: 500 draw per track`. Joins need no fetch of their own, and at 1 region nothing changes.
- Colors: the 4 variant tokens by class, `--ak-var-del` (DEL), `--ak-var-ins` (DUP), `--ak-var-sv` (INV) and `--ak-var-bnd` (breakend pairs and BEDPE rows). No token is new. Each is 3:1 or more on `--ak-bg` in both themes, 3.42 the least.

VCF fields read as given from the first ALT: the 4 bracket forms and single breakends (`A.`, `.A`), `SVTYPE` (or the tag of a symbolic ALT), `END`, `SVLEN`, `CIPOS`, `CIEND`, `MATEID`, `EVENT` and `IMPRECISE`. A record whose fields do not parse draws as a plain variant and shows its INFO table as given.

BEDPE columns, after the bedtools definition: 1 to 3 chrom1, start1, end1; 4 to 6 chrom2, start2, end2; 7 name; 8 score; 9, 10 strand1, strand2; 11 on are extra columns. Starts are 0-based and ends 1-based, so an anchor is 0-based half open. Lines that start with `#`, `track` or `browser` are skipped. The rules:

- An anchor is unknown when its chrom is `.` or its start is `-1`. A row with no known anchor gives no record. A row with one known anchor gives one mark and no arc.
- A row with fewer than 6 columns, or a known anchor whose start is not a whole number from 0 to its end, is malformed. It is counted, skipped and reported once per track (see Errors).
- A zero-length anchor draws as 1 base at its start.
- Every row has class `bnd`. The record seen from an anchor holds the other anchor as its mate, and both anchors, with their strands, in `sv.anchors`.
- Strands give the join: `+ -` is `t[p[`, `+ +` is `t]p]`, `- +` is `]p]t` and `- -` is `[p[t`. A `.` strand leaves that side unknown and the foot at the anchor midpoint.
- A row whose anchors both lie outside the window is not found, so a view between the anchors of a long pair shows nothing. Two distinct rows with equal anchors, strands and name collapse into one.

Which route finds which row:

| File | Finds a row by |
|---|---|
| `.bedpe`, or `.bedpe.gz` with no index, up to 64 MiB inflated | either anchor, from memory |
| `.bedpe.gz` with a `.tbi` or `.csi` from `tabix -p bed` | anchor 1 only, since the index reads columns 1 to 3. A contig that holds anchor 2 only is not in the index and the track draws nothing there. A region on anchor 2 still receives the join from the column that shows anchor 1, with no hit box at its end |
| a mirrored `.bedpe.gz` with its index | either anchor |

Large BEDPE files should be mirrored: each row is written twice, as given and with the anchors and strands swapped, then sorted and indexed. Replace `<f>` with the file name:

```sh
awk -F'\t' -v OFS='\t' '/^(#|track|browser)/{next} $1!="."&&$2>=0{print} $4!="."&&$5>=0{t=$1;$1=$4;$4=t;t=$2;$2=$5;$5=t;t=$3;$3=$6;$6=t;if(NF>=10){t=$9;$9=$10;$10=t}print}' '<f>' | LC_ALL=C sort -k1,1 -k2,2n | bgzip > '<f>.gz' && tabix -p bed '<f>.gz'
```

The mirrored file returns the same records as the file read whole. Rows that cannot be read are skipped in every route. `genome-browser prep` does not write BEDPE files.

### Display options

| Option | Applies to | Values and default |
|---|---|---|
| `mode` | feature, variant | `'expanded'`, `'collapsed'`, `'density'`. Density applies by itself above 5,000 items in the window |
| `visibilityWindow` | tabix and alignment tracks | Bases. Defaults: 5 Mb features, 1 Mb variants, 30 kb alignments. A wider view shows `Zoom to 30 kb` and `Load anyway` |
| `summary` | signal | `'mean'` (default), `'max'`, `'min'` per pixel |
| `style` | signal | `'bars'` (default), `'line'`, `'points'` |
| `min`, `max` | signal | Fixed scale. Default: autoscale to the visible maximum |
| `sources` | signal | A list of 1 to 64 files, each `{ url }`, `{ file }` or `{ text }` with the optional `index`, `format`, `name` and `color`. 1 source reads as a plain track. A track `color` is ignored with 2 or more sources |
| `layout` | signal with `sources` | `'overlay'`, `'stacked'`, `'heatmap'`. Default by count: overlay up to 4, stacked up to 12, heatmap above 12, and above 12 it is forced |
| `scale` | signal with `sources` | `'shared'` or `'each'`. Default `'each'` in stacked, `'shared'` in overlay and heatmap. `min` and `max` override it |
| `color` | feature, signal, variant | CSS color |
| `height` | all | px, 24 to 1,000 |
| `category` | all | The folder path in the track selector: a list of 1 to 8 names. See Track folders and metadata |
| `metadata` | all | An object of at most 32 keys with text values, which the selector filters by. See Track folders and metadata |
| `hideSecondary`, `hideSupplementary` | alignment | Default `false` |
| `minMapq` | alignment | Default 0 |
| `sortBy` | alignment | `'base'`, `'strand'`, `'mapq'`, at the center line. Not used beside `group` or `groupBy` |
| `softClips` | alignment | Default `false` |

The options of release 2a, with the reads options `colorBy`, `group` and `pairs`, are in the next table.

### Options of release 2a

Each row gives the type, the default, an example and the message that `checkConfig` reports for a wrong value. A wrong value is reported once, as a `format` error with `trackId` `config`, the key path first. The rest of the config still loads, and the track drops the value. A message has 3 parts: what failed, why, and the fix with a config line to copy.

| Option | Applies to | Type | Default | Example | Error when wrong |
|---|---|---|---|---|---|
| `names` | config | A URL, `{ url, index }` or `{ file, index }` | none, so no name search | `names: 'https://data.example.org/names.tsv.bgz'` | `names: 5 is not a URL or file` |
| `highlights` | config | A list of loci or `{ locus, color }`, at most 100 | none | `highlights: ['chr1:1,000-2,000']` | `highlights: "chr1:1-2" is not a list of loci` |
| `frames` | sequence | `0`, `3` or `6` | `0` | `frames: 3` | `tracks[0].frames: 4 is not 0, 3 or 6` |
| `colorBy` | alignment | `'strand'`, `'firstOfPair'`, `'mapq'`, `'pairs'`, `'tag'` or `'modifications'` | none: quiet reads | `colorBy: 'strand'` | `tracks[0].colorBy: "red" is not 'strand' or 'firstOfPair' or 'mapq' or 'pairs' or 'tag' or 'modifications'` |
| `colorTag` | alignment | A tag of 2 characters | none | `colorTag: 'HP'` | `tracks[0].colorTag: "H" is not a tag of 2 characters, a letter and a letter or digit` |
| `group` | alignment | A whole number of 1 or more: the 1-based position on the contig in view | none: no allele grouping | `group: 3001` | `tracks[0].group: 0 is not a whole number of 1 or more` |
| `groupKind` | alignment | `'ins'` or `'del'` | a base change | `groupKind: 'ins'` | `tracks[0].groupKind: "snv" is not 'ins' or 'del'` |
| `groupBy` | alignment | `'tag'` | none | `groupBy: 'tag'` | `tracks[0].groupBy: "name" is not 'tag'` |
| `groupTag` | alignment | A tag of 2 characters | none | `groupTag: 'HP'` | `tracks[0].groupTag: "1" is not a tag of 2 characters, a letter and a letter or digit` |
| `pairs` | alignment | `true` or `false` | `false` | `pairs: true` | `tracks[0].pairs: "yes" is not true or false` |
| `quality` | alignment | `true` or `false` | `true`: marks fade with base quality | `quality: false` | `tracks[0].quality: "no" is not true or false` |
| `junctions` | alignment | `'on'` or `'off'` | shown when the fetched window holds a junction | `junctions: 'on'` | `tracks[0].junctions: "yes" is not 'on' or 'off'` |
| `readHeight` | alignment | `'auto'`, `10`, `4` or `1` | `'auto'`: 10 px rows when they fit, else the tallest that fit, down to 1 px | `readHeight: 4` | `tracks[0].readHeight: "tall" is not 'auto', 10, 4 or 1` |
| `filterTag` | alignment | `TAG:value` or `TAG:value1,value2`, at most 200 characters | none | `filterTag: 'RG:sample1'` | `tracks[0].filterTag: "RG" is not a tag and its values, as TAG:value or TAG:value1,value2, in at most 200 characters` |
| `insertMin` | alignment | A whole number of 0 or more, in bp | measured from 1,000 proper pairs | `insertMin: 250` | `tracks[0].insertMin: -1 is not a whole number of 0 or more` |
| `insertMax` | alignment | A whole number of 0 or more, in bp | measured from 1,000 proper pairs | `insertMax: 450` | `tracks[0].insertMax: 1.5 is not a whole number of 0 or more` |
| `trackMeta` | config | A URL or a `File` | none | `trackMeta: 'https://data.example.org/tracks.tsv'` | `trackMeta: 5 is not a URL or a File` |
| `category` | all | A list of 1 to 8 names of 1 to 64 characters without a slash | none: the track sits at the top of the list | `category: ['Reads', 'Tumor']` | `tracks[0].category: "Reads/Tumor" is not a list of 1 to 8 names of 1 to 64 characters without a slash` |
| `metadata` | all | An object of at most 32 keys with text values of at most 200 characters | none | `metadata: { tissue: 'liver' }` | `tracks[0].metadata.tissue: 5 is not a text of at most 200 characters` |

Combined rules, each reported with its own message:

- `groupKind` without `group` gives `tracks[0].groupKind: "ins" is not used without a group position`.
- `group` or `sortBy` beside `groupBy: 'tag'` gives `tracks[0].group: 3 is not used beside groupBy: 'tag', which takes the place of an allele grouping`, or the same for `sortBy` with `Sort at center`.
- `sortBy` beside `group` gives `tracks[0].sortBy: "base" is not used beside group, which takes the place of Sort at center`.
- `insertMin` above `insertMax` gives `tracks[0].insertMin: 500 is not at most the insertMax of 450`.
- Precedence when several are set: tag grouping, then allele grouping, then Sort at center.

### Options of release 3b

Each row reads like the rows of release 2a. A wrong value is reported once, as a `format` error with `trackId` `config`. Both options apply with `colorBy: 'modifications'`. On a track without that mode they stay and do nothing. They change colors only, so a change fetches nothing.

| Option | Applies to | Type | Default | Example | Error when wrong |
|---|---|---|---|---|---|
| `modThreshold` | alignment with `colorBy: 'modifications'` | A number from 0.1 to 0.9 in steps of 0.1 | `0.5` | `modThreshold: 0.7` | `tracks[0].modThreshold: 0.55 is not 0.1 to 0.9 in steps of 0.1` |
| `modCode` | alignment with `colorBy: 'modifications'` | `'m'` (5mC), `'h'` (5hmC), `'a'` (6mA) or `'other'` | all codes | `modCode: 'm'` | `tracks[0].modCode: "x" is not 'm' or 'h' or 'a' or 'other'` |

### Options of release 3d

One option, with the shape of the rows of release 3b. A wrong value is reported once, as a `format` error with `trackId` `config`. On a track that is not a variant track it stays and does nothing. It changes drawing only, so a change fetches nothing.

| Option | Applies to | Type | Default | Example | Error when wrong |
|---|---|---|---|---|---|
| `arcs` | variant | `'on'` or `'off'` | unset (Auto) | `arcs: 'off'` | `tracks[0].arcs: "x" is not 'on' or 'off'` |

Unset (Auto) draws arcs for breakend pairs and BEDPE rows when the window holds one. `'on'` also draws `<DEL>`, `<DUP>` and `<INV>` records and shows the band always. `'off'` shows no band. The menu row `Arcs` (Auto, On, Off) sets it, and a change on a track with no `height` that sits at the default height of the old value also sets the default height of the new value. A height set by a drag of the bottom edge stays.

### Options of release 3e

Two options, with the shape of the rows of release 3b. A wrong value is reported once, as a `format` error with `trackId` `config`. `genotypes` on a track that is not a VCF track is also an error.

| Option | Applies to | Type | Default | Example | Error when wrong |
|---|---|---|---|---|---|
| `genotypes` | variant (VCF) | `true` or `false` | unset (off) | `genotypes: true` | `tracks[0].genotypes: "x" is not true or false` |
| `sampleHeight` | variant (VCF) with `genotypes` | `'auto'`, `8`, `4` or `1` | unset (Auto) | `sampleHeight: 4` | `tracks[0].sampleHeight: 3 is not 'auto', 8, 4 or 1` |

A change of `genotypes` refetches the track, since the cells come with the records, and a change of `sampleHeight` redraws only. Both are state keys. The track menu sets both, and a `genotypes` change on a track with no `height`, at the default height of the old value, sets the default height of the new value.

### Options of release 3f

One option, with the shape of the rows of release 3b. A wrong value is reported once, as a `format` error with `trackId` `config`.

| Option | Applies to | Type | Default | Example | Error when wrong |
|---|---|---|---|---|---|
| `mateLinks` | alignment | `true` or `false` | unset (on) | `mateLinks: false` | `tracks[0].mateLinks: "x" is not true or false` |

With 2 or more regions, an alignment track draws read links: one 1 px line in `--ak-muted` from a read to its mate, or to an `SA:Z` segment of the same read, when that target lies in another open region. A mate link is solid and an SA link is dashed with [3, 3]. `mateLinks: false` turns both off, and the track menu check `Link reads across regions` sets it. The check shows only with 2 or more regions. The key is written to the state as `false` and never as `true`. A change refetches the track, since the SA segments are parsed only while links are on.

- Mate link: a read with flag 0x1 and none of 0x8, 0x100, 0x400 and 0x800 whose `RNEXT` names a contig, linked to `PNEXT` there. SA link: each segment of a read without 0x100, from the `SA:Z` tag (`rname`, `pos`). The target counts when its contig and position lie in the view of another region. The column finds its contig by the name in the BAM header, so a header that lists `chrB` before `chrA` links the same way. A target in the source column's own view draws no link, and `View as pairs` keeps that job.
- A line ends on the target read when it is drawn, matched by read name at the target start, and at the target position otherwise. Each pair draws once: a drawn link marks its target read, and a marked read draws no link of its own.
- At most 500 read links draw per track per frame (`LINK_MAX`). The order is: links whose source sits in the active region, then cross-contig mate links and SA links, then same-contig pairs without 0x2, then the rest. Inside an order, regions go left to right, then layout order. The footer counts the rest, one per pair: `<n> read links not drawn: 500 draw per track`.
- `SA_MAX` is 4,096 SA segments per window. Past it, later segments draw no link and the column's truncation chip shows `saCut`. The chip text for the view `chrA:1-20,000` is `Split read links from chrA:1-20,000: the window holds more than 4,096 SA segments, so later segments draw no link`, with the fix `visibilityWindow: 20000`. When `modsCut` also cuts the column, that one shows.
- Read links have no hit box, readout or key. The legend adds `mate link` and `split read link`, each only when one of its kind drew. Read names stay in memory for the match and reach no state, link, event, message or console.
- The PNG and SVG figure draw the same links in the same order, and links add nothing to the 200,000 cells of `SVG_CELLS`.

### Alignment rules

- The default filter drops unmapped (0x4), QC-fail (0x200) and duplicate (0x400) reads.
- Coverage counts aligned bases (CIGAR M, = and X) of the reads that pass the filter, before downsampling. Soft clips are not counted, and insertions and deletions are counted per column in `ins` and `del`, beside `depth`. Both mates count where they overlap. `depth` matches `samtools depth -a -g SECONDARY` under the default filter. A change is shared when 3 or more reads and 10% or more of the reads that span the column carry it. A shared column draws a 3 px bar in the color of the change. The threshold only sets a color.
- Downsampling keeps at most 100 reads starting in each 100 bp bucket, chosen by a hash of the read name. With `pairs: true` a pair can appear or drop on a pan, because a pair is bucketed by its leftmost mate start.
- Read rows follow `readHeight`. Under `'auto'` they are 10 px on a 12 px pitch when every row fits. Otherwise the pitch is the track height left for reads divided by the rows, from 11 down to 2 px (rows of the pitch minus 1 px, 2 px at a pitch of 2), then 1 px rows on a 1 px pitch. 33 rows in the 196 px compact track draw 3 px rows on a 4 px pitch. `10`, `4` and `1` fix the pitch at 12, 5 and 1 px. Rows beyond the height are cut under every setting, and the track says `+N rows hidden`. At under 1 px per base a pixel with one mismatch base draws in that base color; with 2 or more different bases it draws in the base color of the lowest of them in the order A, C, G, T, N. A shared change draws at full color, at least 2 px wide. Any other mark draws 1 px wide at 30% opacity.
- The maximum zoom is 20 px per base.
- Coverage costs 29 bytes per base, and `READS_MAX` stays at 1 Mb.

### Reads track

- With no `colorBy` reads draw quiet, in 2 pale tints (`--ak-read-fwd`, `--ak-read-rev`) with a 1.5 px cap at the 3' end in rows of 4 px and taller. A read with MAPQ 0 draws hollow. `colorBy: 'strand'` draws the strand tints of release 1. `'firstOfPair'` draws them by the strand of the first mate. `'mapq'` colors by mapping quality. `'pairs'` colors by insert size and orientation. `'tag'` colors by the tag `colorTag`.
- Shared changes: a base, an insertion or a deletion carried by 3 or more reads and 10% or more of the reads that span the column. The share divides by `depth` plus the deleting reads at the column. A shared change draws at full color over a band the height of the read area. From 7 px per base, a full tile draws its letter in the background color. A tile below full opacity always draws it, in ink or the background color, the one with the higher contrast against the tile over the read body. A color the browser cannot read as hex, `rgb()` or `rgba()` gives ink.
- Allele grouping: a click on a shared change, on its coverage bar, band or mark, groups the reads there. A click on a read inside the hit of a shared column groups the reads too. A base change groups by the base. An insertion groups by inserted length, so `+3` and `+2` are separate groups. A deletion groups by length over the column. The groups with the most reads come first, then the reference group, then reads with another base or a deletion, then reads that do not cover the position. Labels sit at the column: `T: 9 reads`, `+3 insertion: 5 reads`, `14 bp deletion: 6 reads`, `reference C: 11 reads`, and `T: 9 of 36 reads` where downsampling dropped reads. The grouping stays while the view pans. A click on the same change, Esc or `Clear` in the menu ends it.
- `g` on a focused alignment track groups at the shared change nearest the center line, and `g` again clears it. The live region says `Grouped at chr1:3,001: T 12 reads, reference 19 reads; depth 31, A 0, C 19, G 0, T 12, ins 0, del 0`, or `No shared change in view`. A grouping at a position with no reads says `No reads at chr1:51`. Esc says `Grouping cleared`.
- Readout counts: the pointer over a coverage bar shows `depth`, the 4 base counts, `ins` and `del` of the column. `g` with its announcement is the keyboard route to the same counts. Coverage columns and junction arcs have no keyboard path in release 2a.
- Tag grouping, `groupBy: 'tag'`: one group per value of `groupTag`, and `no HP` for reads without the tag. A tag stored as a `B` array has no value: it never passes `filterTag`, never takes a tag color and groups as `no <tag>`. The live region says `Grouped by HP: N groups`. A tag grouping keeps the 64 values with the most reads and merges the rest into one group, `other values: N reads`. Group and legend labels cut a tag value past 32 characters to 31 plus an ellipsis. `filterTag` holds at most 200 characters, and only reads whose tag equals one of its values pass, coverage included. Color by Tag gives the 8 values with the most reads a tint, the rest `other values` in gray and reads without the tag a dashed outline, or a half-strength body in rows under 4 px.
- Precedence when the config sets several: tag grouping, then allele grouping, then Sort at center. In the menu, setting one clears the others.
- View as pairs: a pair whose 2 mates are both in the fetched window and on one contig draws on one row, joined by a 1 px line. A read whose mate lies outside the window, or whose mate a filter removed, draws alone with a 6 px stub. A single-end read draws alone with no stub. Secondary and supplementary reads (0x900) are never pair units. With `pairs: true`, Sort at center gives a pair one top row, keyed by its leftmost mate over the column.
- Color by insert size and orientation: pairs inside the expected range in LR orientation stay quiet. The range is the 0.5th to 99.5th percentile of the absolute template length of proper pairs, measured from the first fetch with 1,000 or more of them, or `insertMin` and `insertMax`. With fewer than 1,000 proper pairs and no keys, only orientation and other-contig mates take a color, and the menu note asks for 1,000 pairs.
- Base quality: a mismatch mark fades with its base quality: full strength at quality 20 and above, 20% at quality 8 and below, and never below 10% for a single-read change or 60% for a shared one. A BAM with no base qualities draws every mark at full strength. `quality: false` turns the fade off.
- Base modifications, `colorBy: 'modifications'`: the worker reads the `MM` and `ML` tags of each read. Each listed call draws as a mark on its read in the color of its code: `5mC` (`m`), `5hmC` (`h`), `6mA` (`a`) and `Other codes`. A call under the cutoff draws in the `under the cutoff` color. A 14 px strip under the coverage shows, for each column, the share of called bases at or above the cutoff, split by code. `modThreshold` sets the cutoff from 0.1 to 0.9 in 9 steps, 0.5 by default. `modCode` shows one code. The cutoff only chooses a color. It hides no read and no call, and it never marks a call as passed or failed. Reads without `MM` and `ML` draw plain. A switch into the mode fetches once, since the calls come with the reads. `modThreshold` and `modCode` redraw from the data in hand and fetch nothing. A click on the strip opens the coverage detail, also at a shared column.
- Junctions: an `N` operation draws as an arc between the coverage and the reads, with the width and height by the log of its read count. The band shows with `junctions: 'on'`, and without the option when the fetched window holds a junction. The band counts the junctions that overlap the fetched window. A click on an arc opens the junction panel with `Reads`, `Strand` and `Intron`. A junction without an XS or TS tag reads `not known: no XS or TS tag, or the tags differ`.
- Legend: `forward` and `reverse` for the quiet bodies, or the strand tints under Color by strand; `first-of-pair forward` and `first-of-pair reverse` under Color by first-of-pair strand; the 6 pair colors under Color by insert size and orientation; the tag values under Color by tag, where the quiet body keys leave the legend; `shared change`, `single-read change`, `insertion`, `deletion`, `soft clip`; under Color by base modifications the quiet bodies, `5mC`, `5hmC`, `6mA`, `other modification` (or the one code shown), `under the cutoff`, `shared change`, `insertion`, `deletion` and `soft clip`, without `single-read change`; and the 3 junction keys while the band shows, so the junction keys follow the fetched window.
- Menu: Display, Color by (None, Strand, First-of-pair strand, MAPQ, Insert size and orientation, Tag, Base modifications; the last adds Cutoff, a stepper and a field from 0.1 to 0.9 in steps of 0.1, and Modification (All codes, 5mC, 5hmC, 6mA, Other codes)), Group by (None, Allele at a position, Tag), Sort at center, View as pairs, Shade by base quality, Show junctions, Read height (Auto, 10 px, 4 px, 1 px), and the Filters with Tag.

### Limits

Each reader checks counts against the file size before it allocates. Caps: page 64 KiB, page cache 64 MiB, BGZF block cache 32 MiB, plain file 64 MiB decompressed, text line 16 MiB, BAM record 16 MiB, CIGAR 1,000,000 operations, per query 256 MiB decompressed and 1,000,000 records (the track then says it truncated), 4,000,000 base modification calls per alignment fetch under `colorBy: 'modifications'`, divided among the regions in view (reads from the first one left out draw without calls), BAM header and index references 1,000,000, tree depth 64, tree nodes 1,000,000, and 6 HTTP requests in flight per origin for tracks with sources. A host that ignores Range and answers 200 with the whole file is read once when the file is under 64 MiB, and every later read comes from memory. A signal track holds at most 64 sources. Each source of a track gets its own share of a query: bytes `256 MiB / n` and records `1,000,000 / n` for n sources, 4 MiB and 15,625 records at 64, with no lending between sources. One source past its share truncates the track. The bedGraph files of one track that load whole, without an index, share 256 MiB in all; the source that would pass it fails with `too-large` and the others draw. A source that shares its file with another track shares its reader, and the track that opened it first sets whether it waits for the 6-request gate.

Variant arcs: 500 arcs per region, longest first; arcs only at 5,000 records or fewer in the fetched window; a band needs a track of 34 px or more; the band is at most 40 px and the marks strip 22 px; a true arc's far foot lies within one region width of the view, else the end draws a stub; one mate per record, from the first ALT; 1 hit box per arc under 16 px wide and 8 above; a BEDPE file read whole is at most 64 MiB inflated and a BEDPE line at most 16 MiB.

Split view: a mate window of 1,000 bp, widened to `max(500, u + 100)` on each side of the end; 500 joins per track and 500 read links per track per frame (`LINK_MAX`); 4,096 SA segments per window (`SA_MAX`); joins through a column above 5,000 records come from the far column only; `Open mate` needs `100 n + 8 (n - 1)` px for n regions and at most 2,400 characters of locus text.

## Locus box and API

The locus box takes one locus or one name as below, or several of them separated by spaces, which open regions side by side (see Regions side by side). The one-locus forms are `chr1:100-200`, `chr1:1,000-2,000`, `chr1:1.5M-1.6M`, `chr1:12345` (a 100 bp window around it), `chr1` (the whole contig), the name or ID of a feature that a shown track has loaded and, with `names` set, a gene name from the name index. Aliases apply. Loci are 1-based and inclusive. A locus past a contig edge is clamped to the contig.

| Method | Meaning |
|---|---|
| `setLocus(l)` | A locus string or `{ contig, start, end }`. A string also accepts the name or ID of a loaded feature, and several of them separated by spaces. It never reads the name index. Throws for a name it cannot place, as `No contig or feature named BRCA3`, and for the refusals of Regions side by side |
| `getLocus()` | The view of the first region as a 1-based inclusive locus |
| `getLoci(): Locus[]` | The view of every region in order, each as a 1-based inclusive locus in whole bases. One entry at 1 region |
| `setLoci(list: (string \| Locus)[]): void` | Shows 1 to 8 regions in order. An entry is what `setLocus` takes for one region. Throws and changes nothing for the refusals of Regions side by side. Emits `loci`, and `locus` when the first region changed |
| `search(query: string, limit = 10): Promise<NameHit[]>` | Names of the name index that start with `query`, in any ASCII case, equal names first, at most `limit` (at most 100). Resolves `[]` without `names` and when the index cannot be read |
| `goTo(text: string): Promise<Locus \| undefined>` | A locus, else a loaded feature, else the first exact name of the index on a contig of the assembly. The text may hold several, separated by spaces. Resolves with the first region's locus, or `undefined` when nothing matches or any token fails, and then changes nothing |
| `getHighlights(): Highlight[]` | Each highlight as `{ locus, color? }`, the locus as `chr1:1,001-2,000` |
| `setHighlights(list: (string \| Highlight)[]): void` | Replaces every highlight. See Highlights |
| `addTrack(t)`, `removeTrack(id)` | `addTrack` resolves with the track ID. `removeTrack` returns nothing |
| `getState()`, `setState(s)` | `{ v: 1, locus, tracks: [{ id, visible, height, ...options }], highlights }`. `locus` holds every region as coordinates, separated by spaces. No URL or file name. `getState` always writes `highlights`, an empty list included. `setState` replaces the whole view state, so a state without the `highlights` key clears the highlights |
| `genotypeView(id, { sort, filter })` | Orders the sample rows of the genotype track `id` in memory. `sort` is `'file'`, `'name'` or `'call'`, `filter` a name substring cut to 100 characters. Does nothing on a track without genotypes. No method returns a sample name, the order or the filter |
| `exportSession()` | A `BrowserConfig` with the URLs, `names` and the state. See Session and sharing |
| `exportSvg()`, `exportPng({ ratio })` | The view as drawn, every region with its header, overview and ruler. SVG uses the same draw code as the screen. The figure uses the text sizes of the current size. `exportSvg()` throws a `RangeError` past 200,000 heatmap cells and names PNG; export such figures as PNG |
| `setSize(size)` | `'compact'` or `'large'`; any other value gives `'compact'`. Sets `data-size`, reads the palette and text sizes again and redraws every track. Track heights stay, except a sequence track with `frames` at the default height of the old size, which takes the default of the new size; a track added later takes the default height of the new size. Not part of the state |
| `on(type, fn)` | Types `locus`, `loci`, `select`, `error`, `state`. `loci` carries `Locus[]` on every change of any region. `locus` fires only when the first region changes, so a listener written for one region sees what it saw before. Returns an unsubscribe function |
| `destroy()` | Removes the DOM, listeners and the worker |

## Regions side by side

```ts
createBrowser(el, { locus: 'BRCA1 BRCA2 chr13:32,315,508-32,400,268', names: 'https://data.example.org/names.tsv.bgz', tracks: [/* ... */] });
```

Up to 8 regions show in columns. Each column has its own header, overview row, ruler and zoom, and every visible track draws once in each column. At 1 region the browser looks and behaves as 0.7.0. The additions at 1 region are the ideogram when `assembly.cytobands` is set, the click, drag and hover of the overview row (the hover draws no pointer line and the footer gives the contig position), the `,` and `.` row of the shortcuts sheet (the keys do nothing at 1 region) and the `Open beside` button of the detail panel. Two other behaviors differ from 0.7.0 at 1 region: the extent bar of the selected item draws only on the ruler of the item's contig, and a feature track back on one of its last 8 contigs keeps that contig's rows.

- Entering regions: the whole text first resolves as one locus or one name, as in 0.7.0, so a feature name with a space still works. When that fails, the text splits on runs of whitespace into tokens, and a `"double-quoted run"` is one token. Each token resolves like `goTo` does: a locus, then a name a shown track holds, then an exact name in the name index. Regions open in token order. `config.locus`, `goTo` and the locus field take loci and names from a shown track or the name index. `setLocus` takes loci and names a shown track holds and never reads the name index. The `locus` prop or attribute of every wrapper is the first value that goes through `config.locus`, which reads the name index; later values go through `setLocus`, which does not.
- Refusals: when a token resolves to nothing, nothing changes and the text stays in the field. The line under the field and the live region give the text, and `setLoci` throws `Error` with it. When no token resolves, the field shows the 0.7.0 line `No contig or feature named <text>`.

| Case | Text |
|---|---|
| A token that resolves to nothing | `BRCA3 is not a contig or a name; 2 of 3 regions found.` |
| More than 8 tokens or entries | `At most 8 regions; remove 1.` (12 tokens give `remove 4`) |
| Text over 2,400 characters | `Locus text has 2,401 characters; the field takes at most 2,400.` |
| Regions whose widest locus text passes 2,400 characters | `8 regions need 2,500 characters of locus text; a link holds at most 2,400. Close a region or open fewer.` |
| Columns under 100 px | `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` |
| `Open beside` at 8 regions | `Open beside is off at 8 regions, the most the browser shows.` |

- Locus text cap: each region is measured at its widest text, with start and end at the contig length, so a later pan or zoom cannot push the link past 2,400 characters. `setLoci`, the locus field and `Open beside` refuse past it, and a move to another contig at 2 or more regions through `goToHit`, the detail panel or the overview resolves `undefined` and changes nothing. A link, `config.state`, `config.locus` or `setState` that passes it opens its first region alone, with no message, and `createBrowser` and `setState` do not throw.
- `setLocus` throws the same text for more than 8 regions, a text over 2,400 characters and columns under 100 px. For a token it cannot place it keeps the 0.7.0 text `No contig or feature named BRCA3`. The checks run before any lookup, so a pasted list of 10,000 names makes no name-index request past the 9th token.
- Width: a column is at least 100 px, and `n` columns need `n x 100 + (n - 1) x 8` px: 3 regions need 316 px. Columns split the data width equally with an 8 px gap. The 100 px check applies to the locus field, `goTo`, `setLocus`, `setLoci` and `Open beside`. The start-up locus (link, `config.state`, `config.locus`, session file) and `setState` skip it, and a resize never closes a region, so a column narrower than 100 px still draws.
- Header row: with 2 or more regions, a 20 px row above the overview row of each column holds the region's name or locus and a close button. The head grows from 44 to 64 px. A region opened from a name shows that name, then the locus in muted text, from 160 px. Under 160 px the header shows the locus. Pressing the text, `Show only this region`, makes that region the only one. The button `Close region 2` removes region 2. At 1 region the header row goes.
- Active region: the last one pressed, touched or moved to. Its header has a 2 px accent line and `aria-current="true"`. Arrow keys, `+`, `-`, `h` with no selection and `g` act on it. `,` and `.` make the previous or next region active from anywhere in the browser, and the live region says `Region 2 of 3, chr13:32,315,508-32,400,268`. `[` and `]` keep their meaning on a focused track. Drag and wheel act on the region under the pointer and make it active. The span chip, the footer scale and the contig cell follow the active region. The locus field shows every region's locus, separated by spaces.
- Typeahead: the name list completes the token at the caret. Picking a row replaces the token the list was asked for, also when the caret has moved to another token since, and applies the whole field. A picked name with a space goes in double quotes when the field holds other tokens.
- Open beside: the detail panel of a feature, variant or read has `Open beside`, which adds a region on the item's extent to the right of the region the item sits in. At 8 regions the button is disabled and its title gives the reason.
- Open mate: the detail panel of a breakend with a mate, a deletion, duplication or inversion with 2 ends, or a BEDPE row has `Open mate` after `Open beside`. It opens the far end as a new region right of the detail's region, and `openMate()` does the same from code. The active region and the detail stay, and the focus stays on the button. The live region says `Opened region 2 of 2, chrB:4,948-5,947, the mate of bnd1.` The button is hidden for a single breakend, a read, a feature, coverage and a junction. At 8 regions it is disabled, and its title is `Open mate is off at 8 regions, the most the browser shows.`
- The far end: the mate of a breakend, the other anchor of a BEDPE row, and for a deletion, duplication or inversion the end outside the detail's region (END when both are outside). The window is 1,000 bp centered on the end, clamped at position 1, and widened to `max(500, u + 100)` on each side, where `u` is the larger absolute value of the confidence interval (`CIPOS` for a breakend and the start, `CIEND` for the end) and, for a BEDPE row, half the anchor length. The end of the window stops at the contig length.
- Open mate refusals: `openMate()` throws an `Error` with the text, the button writes it to the status line and the live region, and regions stay as they were. The checks run in this order:

1. `Open mate: no variant detail is open`
2. `Open mate: 8 regions are open, the most the browser shows`
3. `Open mate: bnd1 is a single breakend, which has no mate to open`
4. `Open mate: the mate lies on chrZ, which the assembly does not have`
5. `Open mate: the mate of bnd1 lies in region 1 of 2, chrA:9,501-10,500`
6. `Open mate: 3 regions need 316 px and the view is 250 px wide`
7. `Open mate: 8 regions need 2,500 characters of locus text, and a link holds 2,400`

- Each column draws its own center line, its own messages and its own highlights. Shift+drag on a column's ruler adds a highlight there. A track has one height, shared by its columns. The `rows hidden` note shows the largest hidden count of its columns.
- Y range: each track uses one range across its columns. A signal track's automatic range spans the lowest and highest value in view in all columns, an alignment track's coverage scale the deepest column and variant density the densest bin. `min` and `max` still fix the range. A multi-signal track uses one range over all its sources and columns when its scale is `shared`, one range per source over all columns when `each`, and the `min` and `max` for every source when set.
- Fetches: each track fetches once per column, and a pan or zoom refetches the column that moved. The query budget of an alignment track (256 MiB and 1,000,000 records) splits evenly across columns, so 8 regions hold no more reads than 1. A column at its share shows the truncation line. The worker keeps the feature rows of at most 8 contigs per feature track, and reads pack on every fetch as in 0.7.0.
- Selection: a click selects in the column clicked. `[`, `]` and Enter step through the items of the focused track in the column of the selection, else in the active column. The detail panel uses the selection's column. The selected item's extent bar draws on the ruler of every column on its contig.
- Allele grouping: `g` groups at the active region's center line. The grouping keeps its contig as the track option `groupContig` (a contig name of 1 to 200 characters), so a position cannot match the same number on another contig. A state without `groupContig` means the first region's contig. The grouping ends when no region shows that contig.
- Across regions: variant tracks join the 2 ends of a key with one curve, and alignment tracks draw read links (see Structural variants and BEDPE and Options of release 3f). Open mate adds one locus token, about 30 characters, to the state.
- State: `BrowserState` keeps `v: 1`. `locus` holds the regions as coordinates, separated by spaces, never as names, so a link opens without the name index. At 1 region the text is what 0.7.0 writes, and `groupContig` is not written. `cleanState` takes up to 2,400 characters of `locus`. A 0.7.0 build that opens a link with several regions keeps the tracks and highlights and opens at its configured locus. It ignores the whole link above 500 characters of `locus`, which takes 8 regions with contig names of about 38 characters or more.
- Not included: regions joined into one strip, a stacked split view with synced scroll, dragging to reorder, more than 8 regions, locking zoom between regions, and a gene-list panel. The order of the loci in the field sets the order of the columns.

## Name search

`names` points at the gene-name index that `genome-browser prep` writes: `names.tsv.bgz` and `names.tsv.bgz.idx`. With it, the locus field finds a gene on any contig, including genes of tracks that are hidden or not loaded.

```ts
createBrowser(el, { names: 'https://data.example.org/names.tsv.bgz', tracks: ['https://data.example.org/genes.gff3.bgz'] });
```

- `names` takes a URL, `{ url, index }` or `{ file, index }` with `File` objects. The index URL is the data URL with `.idx` added to its path, and a signed query stays on it: `names.tsv.bgz?sig=a` gives `names.tsv.bgz.idx?sig=a`. A dropped `.tsv.bgz` file with its `.idx` becomes the name index.
- The `.idx` file loads on the first search and stays cached. Caps: 16 MiB, 1,000,000 lines, 1,000 bytes a line. A search reads at most 4 blocks of 65,280 bytes of the data file, through the same byte-range reader as the tracks. A host that answers 200 to a Range request for a names file under 64 MiB still gives results, from one whole-file read.
- A hit is `{ name, type, contig, start, end, track?, missing? }`, 1-based inclusive. `track` is set when column 7 of the index line, resolved against the names URL and cut at its query, equals the URL of a configured track. A hit on a contig that the assembly lacks, by name, alias or the `chr` rule, keeps the file's contig name and gets `missing: true`. The same name on 2 contigs, such as PAR genes on chrX and chrY, gives 2 hits in contig byte order, and Enter takes the first.
- The locus field is a combobox: `role=combobox`, `aria-autocomplete=list`, `aria-controls` pointing at a `role=listbox` of up to 10 rows. 150 ms after the last key, text of 2 or more characters that does not parse as a locus is searched. A row shows the name, the type, `contig:start-end` and the track name. A `missing` row reads `<contig> is not in this assembly` and has `aria-disabled=true`. Row text reaches the DOM through `textContent`.
- Down and Up move the active row. Enter picks it, or runs `goTo` with none active. Esc and Tab close the list. A click picks a row. Picking a hit sets the view to the feature extent and shows its track when it is hidden. While `goTo` runs, the input keeps its text and has `aria-busy=true`.
- A name index that cannot be read emits one `error` event with `trackId` `names`, and the locus field shows `Name search unavailable`. A names file whose host answers with an HTML page says the index is probably missing. A transient failure is retried on the next search.
- `exportSession()` includes the `names` URL. A names file opened from disk is written as `{ local: name }` and waits for its file. The URL hash never holds either.

## Highlights

```ts
createBrowser(el, { highlights: ['chr1:1,000-2,000', { locus: 'chr1:5,000-6,000', color: '#c33' }] });
```

- A `highlights` entry is a locus string or `{ locus, color }`. The locus follows the grammar of the locus box without names, so a single position such as `chr1:12345` highlights 100 bp around it. `color` is a CSS color of at most 64 characters of word characters, `#`, `(`, `)`, `,`, `.`, `%`, spaces and `-`, with no `url(`. At most 100 highlights are kept, and `checkConfig` reports a longer list.
- Without a color, a highlight draws opaque in `--ak-highlight` under the data. A custom color draws at alpha 0.3 so the data stays readable. The overview row marks each highlight on the whole contig.
- Add one with Shift+drag of 3 px or more on the ruler, or press `h`, which highlights the selected item or, with none, the visible window. Touch cannot add a highlight, because both ways need a keyboard. A host can call `setHighlights`.
- A press and release on a band opens a popover with the locus, `Zoom to` and `Remove`. The `Highlights` toolbar button, or the `Highlights` entry of the More menu under 560 px, opens a panel that lists every highlight with `Zoom to`, `Remove` and `Clear all`.
- `setHighlights(list)` replaces the whole list. A repeat of the same locus and color is dropped, overlapping highlights stay, and an entry on a contig that the assembly lacks is dropped. A `highlights` entry of the config on an unknown contig is reported with `highlights[1]: "chr9:1-100" names no contig of this assembly`.
- Start-up: a state without the `highlights` key keeps `config.highlights`, so links from release 1 show them. A state that holds the key, an empty list included, replaces them. After start-up, `setState` replaces the whole view state, so a state without the key clears the highlights.
- The state and the link hold the loci and colors, which contain no URL or file name. SVG and PNG export draw the highlights.

## Translation

```ts
tracks: [{ url: 'https://data.example.org/hg38.2bit', frames: 3 }]
```

- `frames: 3` draws the 3 forward frames above the sequence rows. `frames: 6` adds the 3 reverse frames below them. The sequence track menu has a `Translation` radiogroup: Off, 3 frames, 6 frames. Choosing one sets the track height to its default: 80 or 128 px compact, 90 or 144 px large. `frames: 0` draws as release 1. `assembly: { sequence: { url, frames: 3 } }` sets it for the assembly sequence.
- Rows are +1, +2, +3, the forward strand, the reverse strand, then -1, -2, -3, each `textSm` plus 4 px high, with its label at the left edge. The phase comes from the contig position: forward frame k holds codons whose first base p has (p minus k) mod 3 equal to 0. Reverse frame 1 starts at the contig's last base. Only codons fully inside the fetched sequence draw.
- The code is the standard code, NCBI table 1. Soft-masked bases are upper-cased first. A codon with any base other than A, C, G or T translates to `X`. Only `ATG` is marked as a start. The sequence shows codons as it gives them and makes no gene call.
- From 4 px per base, codon blocks alternate 2 neutral shades with the one-letter amino acid in ink. Start blocks use `--ak-codon-start` and stop blocks use `--ak-codon-stop`. From 0.5 to 4 px per base only the start and stop blocks draw. Below 0.5 px per base the track is hidden, as before.
- The legend lists `start codon` and `stop codon` beside `bases` while the track has frames on.

## Keyboard

Single-key shortcuts act while focus is inside the browser and outside a text field.

| Key | Action |
|---|---|
| Left, Right | Pan by 10% of the width |
| `+`, `-` | Zoom 2x in or out |
| `/` | Focus the locus field and select its text |
| Enter in the locus field | Go to the locus or feature. With a name row active, pick it. Enter while an input method editor composes text does nothing |
| Down, Up in the locus field | Move the active row of the name list |
| `,`, `.` | Make the previous or next region active, with 2 or more regions. They do nothing at 1 region, in a text field, with a modifier or with a panel other than the detail panel open. The live region says `Region 2 of 3, chr13:32,315,508-32,400,268` |
| Press and release on the overview row | Center the region on the contig position under the pointer, keeping its span |
| Drag on the overview row | Zoom to the dragged range of the contig. A drag of 3 px or more counts. The footer shows the position under the pointer and its band, as `chr17:43,100,000 q21.31`, when `assembly.cytobands` is set |
| `h` | Highlight the extent of the selected item, or the visible window when nothing is selected |
| Shift+drag on the ruler | Highlight the dragged region. A drag of 3 px or more counts. A plain drag zooms |
| `g` on a focused alignment track | Group reads by allele at the shared change nearest the center line. `g` again clears the grouping |
| Tab, Shift+Tab | Toolbar, then each track and its menu button, then the detail panel |
| `]`, `[` on a focused track | Next or previous item in view (feature, variant or read). A variant whose arc shows in view is an item too, even when its mark lies outside the view |
| Enter on a focused track | Open the detail panel for the current item and move focus to it. With no current item, take the first item in view. On a track with 2 or more sources, Enter writes `<track> at <contig>:<pos>: <name> <value>, ...` for the center of the active region to the live region, in config order. A single-source signal track does nothing. |
| Enter or Space on a track menu button | Open its menu |
| Tab in the track menu | Move through the controls of the menu |
| Left, Right in a segmented control | A segmented control is one Tab stop. A segment is selected as it gets focus |
| Up, Down on a focused genotype track | Move the sample cursor one row and scroll it into view. At an end the key passes to the page |
| PageUp, PageDown on a focused genotype track | Move the cursor one page less 1 row |
| Home, End on a focused genotype track | First or last listed sample |
| `s` on a focused genotype track | Cycle the sort: file order, name, call at the selected variant |
| Alt+Up, Alt+Down on a focused track | Move the track |
| Esc | Close the name list, then the top menu, panel or dialog, and return focus. With no panel open, Esc clears the current item, and with no current item it clears an allele grouping |
| `?` | Open the shortcuts sheet |

The root holds one `aria-live=polite` region. Each `]` or `[` step writes `<name>, <type>, <locus>, item <i> of <n>` there, for example `SYN4-201, mRNA, synth1:1,206,501-1,221,000, item 1 of 4`. Export and Keyboard shortcuts are modal sheets: `aria-modal="true"`, focus trapped, scrim. The track menu, the selector, Share and the detail panel are not modal. Esc clears the current item when no panel is open, and closing the detail panel returns focus to the track. The name list announces `<n> names found` (`1 name found` for one) in the same region, and `Name search unavailable` while the index cannot be read. `h` writes `Highlighted chr1:1,001-2,000`. `g` writes the grouping lines under Reads track. A variant with a mate adds `, mate <contig>:<pos>` to the `]` and `[` line, and a single breakend adds `, single breakend`, for example `bnd1, bnd, chr1:10,000-10,000, mate 2:3,000, item 3 of 9`. Arcs have no key path of their own: the record is the keyboard target, and Enter or a click on its arc opens its detail panel. The pointer over an arc or stub shows up to 4 lines in the arc color: `<ID or class>: <contig>:<pos> to <mate contig>:<mate pos>` (or `, single breakend, open to the <side>`), `<n> bp apart` on one contig or `other contig`, `IMPRECISE, CIPOS <a>,<b>, CIEND <a>,<b>` for the parts that are set, and `Join: <text>` when the strand sides are known. A pointer over a mark with no arc box gives no lines. Under Color by base modifications, the pointer readout over the coverage or the strip and the `g` line end with the share at the column, for example `; 2 of 3 called bases at or above 0.5`, or `; no calls` when no read has one there.

## Track folders and metadata

A track can carry a folder path and text metadata. The track selector shows the paths as folders and filters the list by the metadata. Folders and filters change which rows the selector lists. They never change what a track draws: only `visible` does.

Rules for the inline keys, checked by `checkConfig`:

- `category` is a list of 1 to 8 names. A name has 1 to 64 characters, at least 1 of them not a space, and no `/`.
- `metadata` has at most 32 keys. A key has 1 to 64 characters. A value is text of at most 200 characters. `''` is no value and gives no error.
- A wrong value is reported once, as a `format` error with `trackId` `config`, and the track drops it. An inline value that the rules drop counts as missing, so the table's value for that key shows.
- Keys and values reach the page as text, never as markup. A key named `__proto__` is a plain key.

### The trackMeta table

`trackMeta` is a URL or a `File` of a tab-separated table, plain or gzip. It is read through the same reader as `assembly.cytobands`, with `fetchInit`, `allowOrigins` and `redirect: 'manual'`, and a track with `visible: false` is never fetched because of it. The reader holds the table in memory; the table never enters `getState`, `exportSession` or a share link.

- The header is the first line that is not blank and does not start with `##`. One leading `#` is removed from it.
- After the header, blank lines and lines that start with `#` are skipped. Cells split at each tab and are trimmed. An empty cell is no value.
- Column 1 is the track ID. Its header name is free.
- From column 2 on, the first column whose header is `category`, in any case, holds the path. The cell splits at `/`, each name is trimmed, and empty names drop: `Reads//Tumor/` gives `['Reads', 'Tumor']`. The path follows the rules above.
- Every other column is a metadata key named by its header.
- At most 10,000 rows are read.

Each of the 7 kinds of problem gives one `format` error with `trackId` `trackMeta`. It names the first line of that kind and the count of further lines. The other rows load.

| Kind | Effect |
|---|---|
| A header column with an empty name, over 64 characters, a repeated name, or past the 32nd metadata column | the column is skipped |
| A row with an empty ID | the row is skipped |
| A repeated ID | the first row wins, later rows are skipped |
| A row with more cells than the header | the extra cells are skipped, the row loads |
| A value over 200 characters | that cell is skipped, the row loads |
| A `category` cell that fails the rules | that cell is skipped, the row loads |
| More than 10,000 rows | the rows from the 10,001st on are skipped |

A file with no header line, or one that cannot be read, gives one `error` event with `trackId` `trackMeta` and the message `Track metadata unavailable for <file>`. The browser then runs with no folders from the table. A row whose ID no track has gives no message.

The ID in column 1 is the track `id`: the one you pass, else a hash of the URL. For tracks that a table names, give explicit IDs, because a hashed ID changes when the URL does.

### Merge

Inline values win, key by key. A valid inline `category` replaces the table's path. For `metadata`, the inline keys come first and the table adds the keys the inline object lacks, up to 32 keys in all. A conflict gives no message. The table never writes into the track options, so `exportSession` carries only the inline values.

### The track selector

- A track with no `category` sits at the top of the list, as the Sequence row does. Folders follow, in order of first use, with their own tracks first and then their subfolders.
- A folder row shows its last name and its track count. Folders start open when the list holds 50 tracks or fewer, and closed above 50.
- The list shows at most 200 track rows per folder or per result list, and a `Show 200 more` button adds the next 200. Folder rows do not count toward the 200.
- `Show all` on a folder opens its hidden tracks at every depth, at most 24 per press, and a notice says how many stayed hidden. One press gives one `state` event.
- **Tree** groups tracks by folder. **Table** shows columns for name, format and folder. Select a column heading twice to reverse the order. On desktop, **Pin** keeps the selector open while you navigate.
- Star a row to save it in **Favorites**. **Recent** includes the last 30 tracks you toggled or opened a menu for in this selector. **Visible** shows the tracks currently on screen. Select **All** to return to the full list.
- The filter field is always available. The `Metadata` facets appear when the current list has metadata. Words in the filter must all match the name, format, path or a value. A facet chip narrows by its key: picks of one key combine with OR, and keys combine with AND. A chip shows the count of tracks that hold the value, never counting the picks of its own key. At most 8 keys and 24 values per key are shown. A filter or a pick shows one flat list of results, each row with its folder path.
- Favorites, recent tracks, layout, folder state, filters and facet picks stay in the current browser instance. They are omitted from links and saved sessions.

## Errors

Each track shows its own error in place, with the fix. `on('error')` reports the same `BrowserTrackError`: `code`, `trackId`, `message` and `fix`. `fix` holds the instruction on line 1 and the command on the lines after it; the error row splits it at the first newline. Commands are for a POSIX shell. Every URL and file name is in single quotes, and a `'` inside one is written `'\''`. Checks use GET with a 100-byte range, because a presigned URL signs the method and answers 403 to HEAD.

Each failed source of a multi-signal track fires one `error` event, with the source's own code and the `trackId` of the track, once per open. A warn chip `N sources not loaded` shows on the track, and the track error shows only when every source fails.

A panel file that fails to load fires one `error` event with code `http` and a message that reads `<Panel> could not load: <cause>`. The status line under the locus field reads `<Panel> could not load. Reload the page to try again.` The failure stays until the page reloads, and each later click on the control fires the same error again. A reload drops local files, and the view too when `hash` is `false`. After a new deploy of the package files, an open page needs a reload too: the old file names answer 404. Keep the previous version's files on the server for a while after a deploy, so pages already open still load their panels.

| Code | Title | Message | Fix line | Command |
|---|---|---|---|---|
| `cors` | Request blocked | `<host> sent no CORS headers, or the network failed.` | Send these headers from the file host: | `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Range`, `Access-Control-Expose-Headers: Content-Range, Content-Length` |
| `no-range` | Byte ranges are off | `The host answered 200 to a Range request for <file> (<size>).` | Turn on byte ranges on the host. This must print 206: | `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` |
| `redirect` | Redirect not followed | `<url> answered with a redirect.` | Use the final URL. This prints it: | `curl -s -o /dev/null -L -r 0-99 -w '%{url_effective}\n' '<url>'` |
| `no-index` | No index found | `Tried <a>, <b> and <c>.` | Create one next to the file: | `samtools index '<file>'`, or `tabix -p vcf`, `tabix -p gff`, `tabix -p bed` with `'<file>'` |
| `too-large` | File too large to load whole | `<file> is <size>. Files without an index load up to 64 MiB.` | Compress and index it: | One command per format, below |
| `contig` | No contig named `<name>` | `<file> starts with contigs <first 5>.` | Add the name this file uses for `<name>` to the assembly aliases: | `assembly: { aliases: { <name>: ['<contig name in <file>>'] } }` |
| `format` | Cannot read `<file>` | `Line <n> has <k> columns. BED needs at least 3.` or the byte offset | Look at the line: | `sed -n '<n>p' '<file>'` |
| `http` | Request failed | `<url> answered <status> <text>.` | Check that the URL is public and that its signature has not expired. This must print 206: | `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` |

A wrong config value is a `format` error with `trackId` `config`, and a name index that fails is an error with `trackId` `names`. A `trackMeta` file that cannot be read gives one error with `trackId` `trackMeta`, and the browser then runs with no folders from the table. A row of the table with a problem is reported once per kind as a `format` error with `trackId` `trackMeta`, naming the file, the line and the count of further lines, and the other rows load (see Track folders and metadata). Both carry a message in 3 parts: what failed, why, and a fix with the config line or command to copy. `http` covers a 404 or 500 on a data file, and `redirect` is a redirect answer, which fetches never follow. A rejected fetch is reported as `cors`, because a CORS failure and a network failure look the same to the page. When the page passed `aliases` as a file, the `contig` command is one tab-separated line for that file: `<name>`, a tab, then the placeholder. The `contig` command keeps the placeholder `<contig name in <file>>` as text: the browser never picks one of the file's contigs, because a wrong pick draws another chromosome's records. The `-r 0-99` in the redirect command keeps `curl -L` from downloading the whole file.

Two messages come from base modifications under Color by `modifications`. `<n> reads of <file>: their MM and ML cannot be read (<cause>), so they draw without calls` is a `format` error with the `trackId` of the track. It goes out once per track for the life of the browser, and the fix prints the first MM, ML and MN tags of the file. `Base modifications from <locus>: the window holds more calls than its share of the 4,000,000-call cap, so reads from there on draw without them` is not an error: it shows in the truncation note of the column, with its fix as the title and the Zoom in button kept. A records truncation takes the note when both apply.

The message `bedpeBad` belongs to a BEDPE file with rows that cannot be read. It reads `<n> rows of <file>: cannot be read as BEDPE (<why>), so they draw nothing` and is a `format` error with the `trackId` of the track. It goes out once per track for the life of the browser. `<why>` is the first cause: `fewer than 6 columns`, `start1 must be a whole number from 0 to end1` or `start2 must be a whole number from 0 to end2`. The fix says each row needs chrom1, start1, end1, chrom2, start2, end2, tab-separated, with -1 for an unknown position, and, when the file is read whole, prints the first one with `sed -n '<line>p' '<file>'`, or with `gzip -dc '<file>' | sed -n '<line>p'` for a `.gz` or `.bgz` file. Through an index the line is not known, and each malformed line counts once however often a pan reads it.

`too-large` commands, with `<f>` the file name. Each keeps header lines first, splits on tabs and sorts in the C locale:

```sh
# GFF3 (GTF: the same with -p gff)
(grep '^#' '<f>'; grep -v '^#' '<f>' | LC_ALL=C sort -t$'\t' -k1,1 -k4,4n) | bgzip > '<f>.gz' && tabix -p gff '<f>.gz'
# VCF
bcftools sort -Oz -o '<f>.gz' '<f>' && tabix -p vcf '<f>.gz'
# BED, and BEDPE (that file finds a pair by anchor 1 only; Structural variants gives the mirrored recipe)
LC_ALL=C sort -k1,1 -k2,2n '<f>' | bgzip > '<f>.gz' && tabix -p bed '<f>.gz'
```

## Content Security Policy

- The ESM build loads `browser-worker.js` from the package URL. The page needs `worker-src 'self'`, or the origin the bundler serves it from.
- `genome-browser.global.js` creates its worker from a blob. The page needs `worker-src blob:`.
- With the ESM build, `worker: false` loads the track host by dynamic import, two extra files on first use (`host-*.js` and a shared chunk of 16,078 gzip bytes), and then runs on the main thread under any policy. `script-src` must allow the package's own origin for those files. The entries that run a worker do not carry the host. `genome-browser.global.js` carries the host inline and loads no extra file.
- With the ESM build these panels load by dynamic import, so `script-src` must allow the package's own origin for the files of these panels.
- The package uses no `eval` and no `new Function`. File text reaches the DOM only through `textContent`.
- Data fetches need `connect-src` for each host that serves a file.

```
Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self' https://data.example.org; style-src 'self'; img-src 'self' data: blob:
```

## Session and sharing

- `hash: true` writes the view to the page address under the `gb` key: the locus, the highlights and, for each track, its ID, visibility, height and display options, `modThreshold` and `modCode` among them. It reads the same key on load. Without it the address is never read or written. The default is `false`.
- One browser on a page owns the `gb` key. Browsers on one page share it, so pass `hash: true` to one of them.
- The hash never holds URLs, file names or name-index text, because signed URLs and sample names would leak into every shared link. The values of `filterTag`, `colorTag` and `groupTag` come from file content, such as a read group or a sample, so they are in the link, and the Share panel lists them as `Read filters and tag values`. The decoded text of the link adds a `"highlights"` line after `"tracks"`. A page that wants shareable links maps track IDs to its own config.
- Without `hash`, the Share panel hides the link field and says `This page does not put the view in its address.`
- `exportSession()` returns JSON that includes URLs. A user saves it on purpose, so it must be treated as a file that holds the same access as the URLs it lists, including any signature in a query. `File` tracks appear as `{ local: name }` and must be opened again.
- Folder open state, the filter text, facet picks and the rows of a `trackMeta` table are never saved in the state, the address or the session. `exportSession()` keeps `trackMeta` when it is a URL and leaves out a `File`.
- `genotypes` and `sampleHeight` in the state: written only when set. Sample names, the sample filter, the sort, the row offset and the row cursor are in no state, hash, link, session file, event or message. A saved or shared view opens at the first row in file order.
- `mateLinks` in the state: the 35th key, written only as `false`. Read names, SA text, sample names and variant IDs are in no state, hash, link, session file or console call. Release 3f adds no read name, SA text or variant ID to any event or message. The one exception is older: the `select` event carries the clicked read's name or the clicked variant record with its ID, as it has since release 1. The live region and the status line may name a variant ID or a locus, and never a read.
- `arcs` in the state: `'on'` or `'off'` for a variant track, written only when set. The hash holds no BEDPE file name, anchor or record value. `setState` with `arcs: 'on'` on a BEDPE track keeps it.
- `layout` and `scale` of a multi-signal track are state keys, written only when set. Source URLs, file names and colors stay out of the hash and the share link.
- A session file turns the `File` sources of a track into `{ local: name }` and drops a `File` index. URL and text sources stay. The track waits as one row in the track list, which names up to 3 files and then `and N more`. One `Choose file` pick must hold every named file. A missing name shows a note under the row and opens nothing.
- `getState()` holds no URLs and no file names. It always writes `highlights`. A link from release 1 has no such key, and the config highlights stay.

## Appearance

The package takes its look from `--ak-*` custom properties on `.ak-browser`. `src/tokens.json` in the repository is the one source of the family tokens. `npm run sync:tokens` writes it into `src/style.css` and `src/browser/style.css`, and `--check` fails when either file differs. Every package therefore shows one design, and each installs alone: no package imports another at runtime, and shared code is bundled into each.

The 3 band tokens `--ak-band`, `--ak-band-acen` and `--ak-band-var` belong to this package. They sit in the data-token groups of its stylesheet, beside `--ak-codon-start`, and are not in `src/tokens.json`.

The 5 modification tokens `--ak-mod-m`, `--ak-mod-h`, `--ak-mod-a`, `--ak-mod-other` and `--ak-mod-low` belong to this package beside the band tokens. They are not in `src/tokens.json`. Each is 3:1 or more on the quiet read bodies and on `bg` in light and dark.

The 8 tokens `--ak-series-1` to `--ak-series-8` color the sources of a multi-signal track. They sit in the data-token groups, are not in `src/tokens.json`, and series 1 equals `--ak-signal-pos`. From source 9 on the colors repeat and names tell sources apart.

| Token | Light | Dark |
|---|---|---|
| `--ak-series-1` | `#167f8c` | `#45c4cf` |
| `--ak-series-2` | `#15068a` | `#5761ff` |
| `--ak-series-3` | `#ed5f18` | `#db2a3d` |
| `--ak-series-4` | `#7b2bcf` | `#7b6e8d` |
| `--ak-series-5` | `#7581e6` | `#d9daff` |
| `--ak-series-6` | `#53446e` | `#a183ea` |
| `--ak-series-7` | `#0a5e14` | `#6fb511` |
| `--ak-series-8` | `#482204` | `#d6a58a` |

`--ak-font` is only read, never set, so a value on `.ak-browser` or on any ancestor such as `body` changes the interface font. The other properties are set on `.ak-browser` itself; override them there, in a rule after the package stylesheet.

The root carries `data-theme` (`auto`, `light`, `dark`), `data-size` (`compact`, `large`) and `data-pointer` (`fine`, `coarse`). Controls are 28 px high, and 44 px when the pointer is coarse in either size. The smallest text is 11 px. Every CSS rule starts with `.ak-browser`, so the stylesheet does not restyle the host page.

`size: 'large'` is a larger step for a browser that fills a big screen. `.ak-browser[data-size=large]` sets these values, and `setSize` switches at run time:

| Property or value | `compact` | `large` |
|---|---|---|
| `--ak-text-xs`, `--ak-text-sm`, `--ak-text-md`, `--ak-text-lg` | 11, 12, 13, 17 px | 12, 14, 15, 19 px |
| Line heights of those sizes | size + 3, + 4, + 5, + 5 px (14, 16, 18, 22) | the same rule (15, 18, 20, 24) |
| `--ak-control` | 28 px | 32 px |
| `--ak-gutter` (768 px and wider) | 152 px | 184 px |
| Default heights: sequence, feature, alignment, signal, variant | 24, 70, 196, 58, 40 px | 30, 88, 245, 72, 50 px |
| Footer legend | 1 line (2 under 560 px) | 2 lines |

Canvas text follows `--ak-text-xs` (ruler, feature and value labels) and `--ak-text-sm` (base letters), and the two sequence rows move with the letter size. A track with an explicit `height` keeps it, and heights stay within 24 to 1,000 px. Read rows follow `readHeight` the same way in both sizes. The export figure uses the same sizes as the screen. The SV length label inside its 10 px box stays at 11 px at most. A host that sets `--ak-text-xs` or `--ak-text-sm` on `.ak-browser`, in a rule after the package stylesheet, gives the screen and the canvas that size in both sizes; the canvas reads px values only.

The footer legend lists fixed keys for each shown track, from its type and display mode: feature `CDS`, `UTR`; variant `SNV`, `MNV`, insertion, deletion, `SV`, `BND`; a variant track with arcs in view adds the line keys `DEL arc`, `DUP arc`, `INV arc` and `BND arc` (`BEDPE pair` on a BEDPE track), and 3 plain notes under the group: `N arcs not drawn: 500 draw per region, longest first`, `Arcs show at 5,000 records or fewer in the window` and `Arcs need a track 34 px or taller`; alignment `forward` and `reverse` (the quiet bodies, or the strand tints under Color by strand), `first-of-pair forward` and `first-of-pair reverse` under Color by first-of-pair strand, the 6 pair colors under Color by insert size and orientation, `shared change`, `single-read change`, insertion, deletion and soft clip, and the 3 junction keys while the junction band shows; under Color by base modifications the quiet bodies, `5mC`, `5hmC`, `6mA`, `other modification` (or the one code shown), `under the cutoff`, `shared change`, insertion, deletion and soft clip, without `single-read change`; sequence bases, with `start codon` and `stop codon` when `frames` is on; signal `mean signal` (or `max`, `min` as its summary) and below zero; a multi-signal track lists its sources by name with their colors, a line mark in the line style and a box otherwise, with `, not loaded` after a failed source, and a heatmap lists 2 ramp keys, `above zero` and `below zero`. A feature or variant track with `mode: 'density'` lists one per-bin key, and an alignment track with `mode: 'density'` lists `shared change`. A key shows once, under the first track that lists it. Under Color by base modifications the note of the group says `Cutoff 0.5 picks colors only. Reads without MM and ML draw plain.`, with the cutoff in view. It adds `5 reads have MM and ML that cannot be read.` for reads whose tags fail the rules and `1 read lists calls without ML probabilities and draws plain.` for reads with `MM` calls and no `ML`. It says `No read in view has MM and ML tags.` when no read in view has both tags, and it stays absent while the calls are loading or the view is too wide for reads. Panning, loading and errors leave the legend as it is. Two parts follow the data in hand: the junction keys follow the fetched window, and the tag values of Color by Tag follow the reads. Adding, removing, hiding or showing a track, or changing its mode, summary, `frames` or `colorBy`, changes it. The pointer position keeps the width of the longest position of the contig in view, so the legend keeps its width when the pointer moves or leaves.

## Browser support

Chrome 105, Firefox 114 and Safari 16.4 or later. The floor comes from three features, checked in MDN browser-compat-data 8.1.12:

| Feature | Chrome | Firefox | Safari |
|---|---|---|---|
| `Worker` constructor `options.type` (module workers), `api.Worker.Worker.options_type_parameter` | 80 | 114 | 15 |
| `DecompressionStream`, `api.DecompressionStream.DecompressionStream` | 80 | 113 | 16.4 |
| Container queries (`@container`), `css.at-rules.container` | 105 | 110 | 16 |

Each browser's floor is the latest version in its column: Chrome 105 from container queries, Firefox 114 from module workers, Safari 16.4 from `DecompressionStream`. The compiled `style.css` sets the responsive layout steps with `@container` rules. Chrome 103 and 104 ignore those rules, so no step applies there. The data file has no separate entry for the `deflate-raw` format of `DecompressionStream`; the floor assumes `deflate-raw` works wherever the constructor does.

## Which package to pick

- `@nuin/genome-browser`: one coordinate axis with stacked tracks of reads, signals, features and variants from indexed files.
- `@nuin/genome-canvas`: a cohort matrix of many samples' coverage and genotypes across genes or a panel.
- `@nuin/synteny-canvas`: genome-to-genome alignment ribbons from PAF or `.syn`.

Shared code is bundled into each package, so installing two packages duplicates that code.

## Readers

`@nuin/genome-browser/formats` exports the readers without the UI: `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader`, `BedpeReader` and `GffReader`, plus `BrowserTrackError` and `budget`, and the type `FetchGate` for the `gate` option of `OpenOptions`. Each takes a URL, `File`, `Blob`, `ArrayBuffer` or `Uint8Array`. A query given a `budget` stops when it runs out and sets `budget.truncated`; a query without one throws `too-large` past 256 MiB decompressed or 1,000,000 records. `VcfReader` records carry `mate` and `sv` when the file has them. `BedpeReader` returns one record per row with an anchor in the window, seen from that anchor, and its `bad()` gives the count, first cause and, for a file in memory, the line of the rows it could not read. The types `Mate`, `Sv` and `Anchor` come from `formats.js` too. `Mate` holds (`contig`, `pos`, `lead`, `right`), `Sv` holds (`type`, `end`, `len`, `ci`, `ce`, `mateId`, `event`, `imprecise`, `single`, `anchors`) and `Anchor` holds (`contig`, `start`, `end`, `strand`).

## Entries

| Import | Content |
|---|---|
| `@nuin/genome-browser` | `createBrowser`, `GenomeBrowser`, config and event types |
| `/react`, `/svelte`, `/vue` | `GenomeBrowser` component, the Svelte action `genomeBrowser`. The `locus` prop takes the space-separated text. React and Svelte add the handler `onLoci` beside `onLocus`, and Vue the event `loci` |
| `/svelte/GenomeBrowser.svelte` | Svelte component source |
| `/element` | `<msa-browser>`: set `.config` and `.locus`; events `browser-ready`, `browser-locus`, `browser-loci`, `browser-select`, `browser-error`, `browser-state` |
| `/formats` | The readers |
| `/jbrowse` | `fromJBrowseConfig`, `orderConfig` and `SKIP`: turn a JBrowse 2 `config.json` into a browser config and list each part it skips. Uses no DOM or Node API |
| `/browser-worker.js` | The module worker. The ESM build loads it from the package URL; set `worker` to give another source |
| `/genome-browser.global.js` | One script tag, global `MsaBrowser`, worker inlined |
| `/style.css` | Styles and theme tokens |

The ESM files ship minified, with no source maps. Classes, functions and local variables have short names. A stack trace through `node_modules` shows frames like `t.showDetail`. The `/react` component sets `displayName`, so React DevTools shows it as `GenomeBrowser`. Exports, methods, property keys and the `<msa-browser>` tag keep their names.

Measurements and gates are in [performance](../performance.md#genome-browser).

## Opening CRAM

For local data, select the CRAM, its CRAI and a matching 2bit file together. You can also choose a FASTA and its FAI, plus a GZI for BGZF FASTA. In the [example](../../examples/browser/), **Open data** previews the pairings before opening. Add any missing files to the same selection. A saved session keeps file names and contig lengths so the Tracks panel can ask for the files again. Session JSON can include signed URLs. Only share it with people who may use those links.

```ts
const view = await createBrowser(host, {
  assembly: { sequence: './reference.2bit' },
  tracks: [{ url: './reads.cram', index: './reads.cram.crai', name: 'Reads' }],
  locus: 'chr1:1,000-2,000'
})
```

The reader supports indexed, coordinate-sorted CRAM 3.0 and the default 3.1 codecs. It checks container and block CRCs, contig length and the slice MD5 against the selected assembly. It never contacts a URI in a header. Unplaced slices are ignored. Multi-reference slices, embedded references, missing checksums, arithmetic coding and optional bzip2 or LZMA blocks require conversion to a supported encoding or an indexed BAM. A rejected slice stops the query. A mismatch means you should check which reference was used to write the file.

The ESM worker and fallback load `cram.js` on demand. Keep this file beside `browser-worker.js` when copying the worker. The global script contains the reader and works with the existing Blob worker policy. The same alignment track controls, filters and read details apply to both formats.
