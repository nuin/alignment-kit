# Genome browser

```sh
npm install @nuin/genome-browser
```

`@nuin/genome-browser` draws one coordinate axis with stacked tracks of sequence, features, variants, signal and reads from indexed files. It reads the files by byte range in the browser, so no server component is needed. It has no runtime dependencies and no dependency on the other packages. It shows values as given in the input files and makes no clinical interpretation: no pathogenicity, ACMG, pass or fail, or reportable status. Thresholds only choose colors.

Nothing leaves the browser except fetches of the URLs the page passes and the index URLs derived from them. There is no telemetry, no CDN fetch and no reference lookup.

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
| `assembly` | `{ name?, sequence?, chromSizes?, aliases? }`. Optional. See Assembly |
| `tracks` | A URL string or a `TrackConfig`. A string is always a URL, resolved against the page URL. Inline text needs `{ text }` |
| `locus` | Start view. Default: the whole first contig |
| `theme` | `'auto'` (follows `prefers-color-scheme`), `'light'` or `'dark'`. Not part of the state |
| `size` | `'compact'` (default) or `'large'`. Any other value gives `'compact'`. See Appearance. Not part of the state, the session or the address |
| `hash` | Default `false`. `true` writes the view to the page address. See Session and sharing |
| `worker` | `true` (default), `false` to run on the main thread, or a worker source |
| `fetchInit`, `allowOrigins` | `fetchInit` goes only to the page origin and to origins in `allowOrigins` |
| `state` | A `BrowserState` to start from |

Fetches use `redirect: 'manual'`. A redirect becomes the `redirect` error.

### Assembly

- `assembly.sequence` gives contig names and lengths (from `.fai` or the 2bit index). `chromSizes` is accepted when there is no sequence.
- Without `assembly`, the contig list comes from the first track that carries lengths: BAM `@SQ`, VCF `##contig` with `length`, the BigWig or BigBed chromosome tree. A lone BAM URL is a valid config. A FASTA or 2bit file dropped while no sequence is set becomes the assembly sequence. The assembly cannot change after that; a new assembly needs a new browser.
- Without a sequence, reads draw without mismatch or allele colors.
- `aliases` is a URL or an object. A file is tab separated: first column canonical, the other columns aliases. An object maps a canonical name to a list: `{ chr1: ['1', 'NC_000001.11'] }`.
- Each track maps its file's contig names to the canonical names: exact match, then aliases, then the `chr` prefix rule. A track with no matching contig shows the `contig` error.

## Tracks

A track is a URL string or an object with `url`, `file` or `text`, and optional `index`, `gzi`, `type`, `format`, `name`, `id`, `color`, `height`, `visible` and the display options below.

The track `id` is the one you pass, else an 8-hex hash of the URL without its query string, or of a local file's name and size. A rotated signature in a signed URL keeps the same ID. Give explicit IDs when links must survive a rename.

### Inference table

Suffixes are matched case-insensitively after removing a query string. A derived index URL keeps the query of the data URL.

| Suffix | Type | Index tried, in order |
|---|---|---|
| `.bam` | alignment | `.bam.bai`, `.bai` (replacing `.bam`), `.bam.csi` |
| `.vcf.gz`, `.vcf.bgz` | variant | `.tbi`, `.csi` appended |
| `.gff3.gz`, `.gff.gz`, `.gtf.gz`, `.bed.gz`, `.bedgraph.gz`, and the same with `.bgz` | feature or signal | `.tbi`, `.csi` appended |
| `.vcf`, `.gff3`, `.gff`, `.gtf`, `.bed`, `.bedgraph` | as above | none, loaded whole |
| `.bb`, `.bigbed` | feature | built in |
| `.bw`, `.bigwig` | signal | built in |
| `.fa`, `.fasta`, `.fna` | sequence | `.fai` |
| `.fa.gz`, `.fasta.gz`, `.fna.gz`, and the same with `.bgz` | sequence | `.fai` and `.gzi` |
| `.2bit` | sequence | built in |

A `.gz` or `.bgz` file without a tabix or CSI index loads whole if it is under the plain-file cap. Set `type`, `format` or `index` to override the inference. Local files: `{ file, index }` with `File` objects, or drop several files at once; index files pair with data files by name.

### Formats

| Track | Formats | What it draws |
|---|---|---|
| Sequence | FASTA with `.fai` (and `.gzi`), 2bit | Letters at 7 px per base or more, colored blocks down to 0.5 px per base, forward and reverse complement rows. 2bit soft-mask shows as lowercase |
| Feature | GFF3, GTF, BED3 to BED12, BigBed | Genes, transcripts, exons and CDS. GFF3 joins features by `ID` and `Parent`; GTF groups by `transcript_id`, then `gene_id`. BED12 blocks and thick ranges draw exons and CDS. BigBed extra fields show in the detail panel |
| Variant | VCF | One mark per record, colored by class: SNV, MNV, insertion, deletion, symbolic SV, BND. The detail panel lists every INFO key with its `##INFO` description. Sample columns are not drawn |
| Signal | BigWig, bedGraph | Bars, line or points. Negative values draw below the zero line |
| Alignment | BAM | Coverage and packed reads |

CRLF and LF text files give the same records. Plain or gzip.

### Display options

| Option | Applies to | Values and default |
|---|---|---|
| `mode` | feature, variant | `'expanded'`, `'collapsed'`, `'density'`. Density applies by itself above 5,000 items in the window |
| `visibilityWindow` | tabix and alignment tracks | Bases. Defaults: 5 Mb features, 1 Mb variants, 30 kb alignments. A wider view shows `Zoom to 30 kb` and `Load anyway` |
| `summary` | signal | `'mean'` (default), `'max'`, `'min'` per pixel |
| `style` | signal | `'bars'` (default), `'line'`, `'points'` |
| `min`, `max` | signal | Fixed scale. Default: autoscale to the visible maximum |
| `color` | feature, signal, variant | CSS color |
| `height` | all | px, 24 to 1,000 |
| `hideSecondary`, `hideSupplementary` | alignment | Default `false` |
| `minMapq` | alignment | Default 0 |
| `colorBy` | alignment | `'strand'` (default), `'mapq'` |
| `sortBy` | alignment | `'base'`, `'strand'`, `'mapq'`, at the center line |
| `softClips` | alignment | Default `false` |

Alignment rules:

- The default filter drops unmapped (0x4), QC-fail (0x200) and duplicate (0x400) reads.
- Coverage counts aligned bases (CIGAR M, = and X) of the reads that pass the filter, before downsampling. Deletions, insertions and soft clips are not counted. Both mates count where they overlap. It matches `samtools depth -a -g SECONDARY` under the default filter. A position where the non-reference fraction is 0.2 or more colors its bar by base. The threshold only sets a color.
- Downsampling keeps at most 100 reads starting in each 100 bp bucket, chosen by a hash of the read name, so the choice stays the same while panning.
- Read rows are 10 px, then 4 px, then 1 px high when they do not fit the track. Rows still beyond the height are cut and the track says `+N rows hidden`. At under 1 px per base a pixel with one mismatch base draws in that base color; with 2 or more different bases it draws in the mismatch color.
- The maximum zoom is 20 px per base.

### Limits

Each reader checks counts against the file size before it allocates. Caps: page 64 KiB, page cache 64 MiB, BGZF block cache 32 MiB, plain file 64 MiB decompressed, text line 16 MiB, BAM record 16 MiB, CIGAR 1,000,000 operations, per query 256 MiB decompressed and 1,000,000 records (the track then says it truncated), BAM header and index references 1,000,000, tree depth 64, tree nodes 1,000,000. A host that ignores Range and answers 200 with the whole file is read once when the file is under 64 MiB, and every later read comes from memory.

## Locus box and API

The locus box takes `chr1:100-200`, `chr1:1,000-2,000`, `chr1:1.5M-1.6M`, `chr1:12345` (a 100 bp window around it), `chr1` (the whole contig), and the name or ID of a feature that a shown track has loaded. Aliases apply. Loci are 1-based and inclusive. A locus past a contig edge is clamped to the contig.

| Method | Meaning |
|---|---|
| `setLocus(l)` | A locus string or `{ contig, start, end }`. A string also accepts the name or ID of a loaded feature. Throws for a name it cannot place |
| `getLocus()` | The view as a 1-based inclusive locus |
| `addTrack(t)`, `removeTrack(id)` | `addTrack` resolves with the track ID. `removeTrack` returns nothing |
| `getState()`, `setState(s)` | `{ v: 1, locus, tracks: [{ id, visible, height, ...options }] }`. No URL or file name |
| `exportSession()` | A `BrowserConfig` with the URLs. See Session and sharing |
| `exportSvg()`, `exportPng({ ratio })` | The view as drawn. SVG uses the same draw code as the screen. The figure uses the text sizes of the current size |
| `setSize(size)` | `'compact'` or `'large'`; any other value gives `'compact'`. Sets `data-size`, reads the palette and text sizes again and redraws every track. Track heights stay; a track added later takes the default height of the new size. Not part of the state |
| `on(type, fn)` | Types `locus`, `select`, `error`, `state`. Returns an unsubscribe function |
| `destroy()` | Removes the DOM, listeners and the worker |

## Keyboard

Single-key shortcuts act while focus is inside the browser and outside a text field.

| Key | Action |
|---|---|
| Left, Right | Pan by 10% of the width |
| `+`, `-` | Zoom 2x in or out |
| `/` | Focus the locus field and select its text |
| Enter in the locus field | Go to the locus or feature |
| Tab, Shift+Tab | Toolbar, then each track and its menu button, then the detail panel |
| `]`, `[` on a focused track | Next or previous item in view (feature, variant or read) |
| Enter on a focused track | Open the detail panel for the current item and move focus to it. With no current item, take the first item in view |
| Enter or Space on a track menu button | Open its menu |
| Tab in the track menu | Move through the controls of the menu |
| Left, Right in a segmented control | A segmented control is one Tab stop. A segment is selected as it gets focus |
| Alt+Up, Alt+Down on a focused track | Move the track |
| Esc | Close the top menu, panel or dialog and return focus |
| `?` | Open the shortcuts sheet |

The root holds one `aria-live=polite` region. Each `]` or `[` step writes `<name>, <type>, <locus>, item <i> of <n>` there, for example `SYN4-201, mRNA, synth1:1,206,501-1,221,000, item 1 of 4`. Export and Keyboard shortcuts are modal sheets: `aria-modal="true"`, focus trapped, scrim. The track menu, the selector, Share and the detail panel are not modal. Esc clears the current item when no panel is open, and closing the detail panel returns focus to the track.

## Errors

Each track shows its own error in place, with the fix. `on('error')` reports the same `BrowserTrackError`: `code`, `trackId`, `message` and `fix`. `fix` holds the instruction on line 1 and the command on the lines after it; the error row splits it at the first newline. Commands are for a POSIX shell. Every URL and file name is in single quotes, and a `'` inside one is written `'\''`. Checks use GET with a 100-byte range, because a presigned URL signs the method and answers 403 to HEAD.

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

`http` covers a 404 or 500 on a data file. A rejected fetch is reported as `cors`, because a CORS failure and a network failure look the same to the page. When the page passed `aliases` as a file, the `contig` command is one tab-separated line for that file: `<name>`, a tab, then the placeholder. The `contig` command keeps the placeholder `<contig name in <file>>` as text: the browser never picks one of the file's contigs, because a wrong pick draws another chromosome's records. The `-r 0-99` in the redirect command keeps `curl -L` from downloading the whole file.

`too-large` commands, with `<f>` the file name. Each keeps header lines first, splits on tabs and sorts in the C locale:

```sh
# GFF3 (GTF: the same with -p gff)
(grep '^#' '<f>'; grep -v '^#' '<f>' | LC_ALL=C sort -t$'\t' -k1,1 -k4,4n) | bgzip > '<f>.gz' && tabix -p gff '<f>.gz'
# VCF
bcftools sort -Oz -o '<f>.gz' '<f>' && tabix -p vcf '<f>.gz'
# BED
LC_ALL=C sort -k1,1 -k2,2n '<f>' | bgzip > '<f>.gz' && tabix -p bed '<f>.gz'
```

## Content Security Policy

- The ESM build loads `browser-worker.js` from the package URL. The page needs `worker-src 'self'`, or the origin the bundler serves it from.
- `genome-browser.global.js` creates its worker from a blob. The page needs `worker-src blob:`.
- `worker: false` runs on the main thread under any policy.
- The package uses no `eval` and no `new Function`. File text reaches the DOM only through `textContent`.
- Data fetches need `connect-src` for each host that serves a file.

```
Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'self' https://data.example.org; style-src 'self'; img-src 'self' data: blob:
```

## Session and sharing

- `hash: true` writes the view to the page address under the `gb` key: the locus and, for each track, its ID, visibility, height and display options. It reads the same key on load. Without it the address is never read or written. The default is `false`.
- One browser on a page owns the `gb` key. Browsers on one page share it, so pass `hash: true` to one of them.
- The hash never holds URLs or file names, because signed URLs and sample names would leak into every shared link. A page that wants shareable links maps track IDs to its own config.
- Without `hash`, the Share panel hides the link field and says `This page does not put the view in its address.`
- `exportSession()` returns JSON that includes URLs. A user saves it on purpose, so it must be treated as a file that holds the same access as the URLs it lists, including any signature in a query. `File` tracks appear as `{ local: name }` and must be opened again.
- `getState()` holds no URLs and no file names.

## Appearance

The package takes its look from `--ak-*` custom properties on `.ak-browser`. `src/tokens.json` in the repository is the one source of the family tokens. `npm run sync:tokens` writes it into `src/style.css` and `src/browser/style.css`, and `--check` fails when either file differs. Every package therefore shows one design, and each installs alone: no package imports another at runtime, and shared code is bundled into each.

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

Canvas text follows `--ak-text-xs` (ruler, feature and value labels) and `--ak-text-sm` (base letters), and the two sequence rows move with the letter size. A track with an explicit `height` keeps it, and heights stay within 24 to 1,000 px. Read rows stay 10 px at a 12 px pitch, then 4, then 1, in both sizes. The export figure uses the same sizes as the screen. The SV length label inside its 10 px box stays at 11 px at most. A host that sets `--ak-text-xs` or `--ak-text-sm` on `.ak-browser`, in a rule after the package stylesheet, gives the screen and the canvas that size in both sizes; the canvas reads px values only.

The footer legend lists fixed keys for each shown track, from its type and display mode: feature `CDS`, `UTR`; variant `SNV`, `MNV`, insertion, deletion, `SV`, `BND`; alignment forward, reverse, mismatch by base, mismatch, insertion, deletion, soft clip; sequence bases; signal `mean signal` (or `max`, `min` as its summary) and below zero. A feature or variant track with `mode: 'density'` lists one per-bin key, and an alignment track with `mode: 'density'` lists mismatch by base. A key shows once, under the first track that lists it. Panning, loading and errors leave the legend as it is. Adding, removing, hiding or showing a track, or changing its mode or summary, changes it. The pointer position keeps the width of the longest position of the contig in view, so the legend keeps its width when the pointer moves or leaves.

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

`@nuin/genome-browser/formats` exports the readers without the UI: `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader` and `GffReader`, plus `BrowserTrackError` and `budget`. Each takes a URL, `File`, `Blob`, `ArrayBuffer` or `Uint8Array`. A query given a `budget` stops when it runs out and sets `budget.truncated`; a query without one throws `too-large` past 256 MiB decompressed or 1,000,000 records.

## Entries

| Import | Content |
|---|---|
| `@nuin/genome-browser` | `createBrowser`, `GenomeBrowser`, config and event types |
| `/react`, `/svelte`, `/vue` | `GenomeBrowser` component, the Svelte action `genomeBrowser` |
| `/svelte/GenomeBrowser.svelte` | Svelte component source |
| `/element` | `<msa-browser>`: set `.config` and `.locus`; events `browser-ready`, `browser-locus`, `browser-select`, `browser-error`, `browser-state` |
| `/formats` | The readers |
| `/jbrowse` | `fromJBrowseConfig`, `orderConfig` and `SKIP`: turn a JBrowse 2 `config.json` into a browser config and list each part it skips. Uses no DOM or Node API |
| `/browser-worker.js` | The module worker. The ESM build loads it from the package URL; set `worker` to give another source |
| `/genome-browser.global.js` | One script tag, global `MsaBrowser`, worker inlined |
| `/style.css` | Styles and theme tokens |

Measurements and gates are in [performance](../performance.md#genome-browser).
