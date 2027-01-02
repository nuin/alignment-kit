# From files to a shared browser

This guide takes you from a folder of GFF3, VCF and BAM files to a page that anyone can open. It follows one path: prepare the files, host them, check the host, write the config, then use search, highlights, translation and read options. Every command and config block below runs in the test suite against the fixture files, and every output block is real output.

The same names are used throughout: `genes.gff3` and `variants.vcf` are the input files, `https://data.example.org/hg38/` is the host folder, and `sample-b.bam` is a BAM file on that host. The option tables are in [Genome browser](genome-browser.md) and the command options in [Genome browser command line](genome-browser-cli.md).

### Open a standalone browser

In the production demo, choose **Open data → Download offline browser**. Double-click the saved HTML file. You can use local data without a server, project folder or configuration file.

To explore the interface first, choose **Examples** in the file picker. The [illustrated guide](examples.md) explains four comparisons with synthetic data. You can open the same examples in the hosted demo.

From a checkout with Node 22 or later, run `npm ci` and then `npm run build:genome-offline`. Double-click `offline/genome-browser.html` and select your files. The generated page includes the readers, fonts and styles. Copy it to another computer without installing Node there. Data files stay separate, so you can reuse the same page with different data.

Opening the HTML from disk uses the main thread because WebKit blocks access to local files in a worker on a file URL. For large tracks, serve the same page over HTTP to enable the worker. Remote data and imported links require network access and a host that allows requests from your page. Review the URLs before opening a session.

For BED or GFF, drop your file on **Files** and choose the matching **Genome**. Select **Open view**. The picker suggests a starting region from the first feature in plain text files. Use **Start at** to choose another interval.

The hg38, hg19, mm39 and mm10 presets supply primary chromosome lengths only. For other assemblies, add a local `.sizes` file or a FASTA index (`.fai`). A VCF with contig lengths in its header can open on its own. For CRAM or base display, supply the matching 2bit or indexed FASTA.

### Zoom in on a region

After opening a genome, look beside the location field or below it on a narrow screen. Choose **Zoom** for a preset from **Whole contig** to **Bases**. Drag the slider right to see more detail or left to see more of the contig. The **−** and **+** buttons change the scale by a factor of two.

In **Examples → BAM and CRAM**, start at **400 bp window** and choose **Zoom → 100 bp** to compare individual reads. Drag across the ruler to zoom to a specific interval. In a split view, click inside a track in the column you want to zoom. Clicking the column heading instead opens that region on its own.

### Open your data in the example

Run `npm run dev` from the project and open `/examples/browser/`. Select **Open data**. Choose a 2bit or indexed FASTA, a BAM or CRAM and its matching index, then **Open view**. The file list accepts additional selections if you forgot an index. The **URLs** tab accepts one HTTP or HTTPS data link per line. To migrate a JBrowse 2 setup, choose **JBrowse 2**, paste a direct public `config.json` URL and choose **Preview**. Relative paths use the folder of that URL. You can also select a local JSON file and supply a base folder URL for relative links. Choose the assembly if prompted. Review the tracks and skipped settings before opening. Only the selected assembly supplies CRAM reference bases. **Session** opens a previously exported session. Reselect local files in **Tracks**.

For a Hi-C contact map, choose a single `.hic` file and select **Open view**. The file provides the contig lengths and index. Zoom in to see finer bins when available. Move the pointer over a cell for both intervals and their observed count.

## What you need

- Node 22 or later, for the `genome-browser` command. The command has no dependencies. It is not needed on the page.
- Your files: GFF3, GTF, BED, bedGraph or VCF text files, or BAM files with an index. BigWig, BigBed, 2bit and FASTA files with a `.fai` need no preparation.
- A static host that sends byte ranges and 3 CORS headers. Any web server, object store or CDN does. The next sections give the settings.
- A page with a container that has a height, and a bundler or a script tag that loads `@nuin/genome-browser`.

Nothing leaves your machine except fetches of URLs that you give. `prep` makes no network request. `check` fetches only the URLs you name and the index URLs derived from them. There is no telemetry.

## Install

```sh
npm install @nuin/genome-browser
npx genome-browser --help
```

The package installs one command, `genome-browser`, with 3 subcommands: `prep`, `check` and `import`. The examples below call it as `genome-browser`. Run it with `npx genome-browser` when the package is not installed globally.

Run the command with no argument or with `--help` to print the usage:

```sh
genome-browser --help
```

```text
Usage: genome-browser <command> [options]

Commands:
  prep    sort, compress and index GFF3, GTF, BED, bedGraph and VCF files
  check   test that a URL serves byte ranges, CORS headers and its index
  import  convert a JBrowse 2 config to a browser config

Examples:
  genome-browser prep -o out genes.gff3 variants.vcf
  genome-browser check https://data.example.org/genes.gff3.gz
  genome-browser import config.json -o browser.json

Run genome-browser <command> --help to list its options.

Options:
  -h, --help   print this text
      --debug  print stack traces
```

An error prints 3 parts: what failed, why, and the fix with a command or config line to copy. A stack trace appears only with `--debug`. The exit code is 0 on success and 1 on any error.

## Prepare files with prep

A browser reads a file by byte range, so a text file must be sorted, compressed in BGZF blocks and indexed. `prep` does all 3 steps in one command and also writes a gene-name index and a `browser.json` config.

```sh
genome-browser prep -o out genes.gff3 variants.vcf
```

```text
wrote genes.gff3.gz (94 records, 1,082 bytes) and genes.gff3.gz.tbi
wrote variants.vcf.gz (90 records, 1,354 bytes) and variants.vcf.gz.tbi
wrote names.tsv.bgz (34 names, 402 bytes) and names.tsv.bgz.idx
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

The run wrote 7 files into `out/`: a `.gz` file and an index for each input, `names.tsv.bgz` with its `.idx`, and `browser.json`. The last 2 lines of the report are the next steps: upload the folder, then run `check` against the host.

The example VCF lists contig lengths in its `##contig` header. With annotations alone, run `genome-browser prep --chrom-sizes ref.sizes -o out genes.gff3`. Use a plain table up to 64 MiB with one contig name and positive integer length per line, separated by a tab. The first two columns of a FASTA index work.

Without lengths, `prep` still writes the files and explains how to add `assembly.chromSizes` or `assembly.sequence`. A gene's last coordinate does not tell you the length of its chromosome.

### Inputs

- Local paths only. Plain text, gzip and BGZF all work. Gzip files made of several members, such as `cat a.gz b.gz`, give every line.
- The format comes from `--format`, else from the file suffix, else from the first line: `##gff-version` is GFF3 and `##fileformat=VCF` is VCF. Any other file stops `prep` with a message that asks for a suffix or `--format`.
- BAM, FASTA, 2bit, BigWig and BigBed files need no `prep`. If you pass one, a message gives the `samtools` command or the config line to use.
- 2 inputs that would write the same output name stop the run before anything is written.

### Options

| Option | Meaning |
|---|---|
| `--out <folder>`, `-o` | Output folder. Required. It is created when it is missing |
| `--force` | Replace existing regular output files. Without it an existing output stops the run before installation |
| `--chrom-sizes <file>` | Copy a plain contig length table to `chrom.sizes` and set `assembly.chromSizes` in `browser.json` |
| `--csi` | Write CSI indexes in place of TBI. A record that ends past 536,870,911 gets CSI by itself |
| `--bgz` | Name the outputs `.bgz` in place of `.gz`. Use it for a host that adds `Content-Encoding` to `.gz` files, such as the Vite dev server |
| `--format <format>` | `gff3`, `gtf`, `bed`, `bedgraph` or `vcf`. Sets the format of every input |
| `--no-names` | Skip the gene-name index |
| `--name-attrs <list>` | The GFF3 attributes that name a feature, split at commas. Replaces the default list |
| `--max-bytes <bytes>` | Stop above this many bytes of text per file. Default 2,147,483,648 |
| `--help`, `-h` | Print the options and examples |

An existing output stops a second run. The message names the file and gives the command to replace it:

```sh
# exits 1
genome-browser prep -o out genes.gff3
```

```text
genome-browser: out/genes.gff3.gz: the file exists
  Remove it or allow prep to replace it:
  genome-browser prep --force -o out <file>
```

### What `prep` does to each file

- It sorts by contig, start and input order. A GFF3 parent stays before its children when starts are equal.
- It keeps header lines first. It drops GFF3 `###` lines, a GFF3 `##FASTA` section and BED `track` lines, and warns with the line count.
- It writes BGZF blocks of at most 65,280 bytes and a TBI index. A file gets CSI when a record ends past 536,870,911 or with `--csi`.
- A record with a coordinate that is not a whole number stops the run with the file name and line number, for example `genes.gff3 line 1,204`.
- It stages all files and checks destinations before installing any output. It installs `browser.json` last. On an installation error it removes new files and restores previous files, including obsolete indexes. If recovery fails, the error gives the backup folder. A crash or concurrent writer can still leave a mixed folder.

## Host the files

Upload the whole `out/` folder to one folder of a static host. The host must do 4 things:

1. Answer a request with a `Range` header with status 206 and a `Content-Range` header.
2. Send `Access-Control-Allow-Origin` with `*` or the origin of your page.
3. Send `Access-Control-Allow-Headers: Range` and `Access-Control-Expose-Headers: Content-Range, Content-Length`.
4. Send no `Content-Encoding` header for `.gz`, `.bgz` and `.bam` files. A host that decodes them changes the byte offsets that the index points to.

A host that ignores `Range` and answers 200 still works for files under 64 MiB, because the browser reads the whole file once. Larger files fail. The headers are the part that most often goes wrong, so each server below shows them.

### Load `browser.json` in a page

A relative URL in `browser.json` resolves against the URL of the page that calls `createBrowser`, as a string track does. The name index file resolves against the `names` URL. A page in the upload folder needs no change. A page in another folder or on another host would request the wrong URLs. Such a page fetches `browser.json` and resolves each URL against the data folder with `new URL(u, base)`:

```js
const base = 'https://data.example.org/hg38/';
const abs = (u) => new URL(u, base).href;
const place = (t) => (typeof t === 'string' ? abs(t) : { ...t, ...(t.url && { url: abs(t.url) }), ...(t.index && { index: abs(t.index) }) });
const cfg = await (await fetch(abs('browser.json'))).json();
if (cfg.assembly?.chromSizes) cfg.assembly.chromSizes = abs(cfg.assembly.chromSizes);
await createBrowser(el, { ...cfg, ...(cfg.names && { names: abs(cfg.names) }), tracks: cfg.tracks.map(place) });
```

The fetch of `browser.json` needs the same CORS headers as the data files. `check --base` resolves against the folder, so it passes URLs that a page elsewhere still loads wrong until it resolves them as above.

### nginx

```nginx
location /hg38/ {
  add_header Access-Control-Allow-Origin "*" always;
  add_header Access-Control-Allow-Headers "Range" always;
  add_header Access-Control-Expose-Headers "Content-Range, Content-Length" always;
  gzip off;
  if ($request_method = OPTIONS) { return 204; }
}
```

nginx sends byte ranges for static files. The `if` line answers the preflight request of old browsers, which `check` reports as `preflight` otherwise. See the [nginx headers module](https://nginx.org/en/docs/http/ngx_http_headers_module.html).

### Caddy

```caddy
data.example.org {
  root * /srv/data
  header Access-Control-Allow-Origin "*"
  header Access-Control-Allow-Headers "Range"
  header Access-Control-Expose-Headers "Content-Range, Content-Length"
  file_server
}
```

Caddy sends byte ranges for `file_server` and compresses nothing unless you add `encode`. See the [Caddy header directive](https://caddyserver.com/docs/caddyfile/directives/header).

### Apache

```apache
<Directory "/var/www/data/hg38">
  Header always set Access-Control-Allow-Origin "*"
  Header always set Access-Control-Allow-Headers "Range"
  Header always set Access-Control-Expose-Headers "Content-Range, Content-Length"
  SetEnv no-gzip 1
</Directory>
```

The block needs `mod_headers` and `mod_env`. `SetEnv no-gzip 1` stops `mod_deflate` from encoding a response. See the [Apache mod_headers page](https://httpd.apache.org/docs/2.4/mod/mod_headers.html).

### S3 bucket

```json s3
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range"],
    "ExposeHeaders": ["Content-Range", "Content-Length"],
    "MaxAgeSeconds": 3000
  }
]
```

Paste the rule into the CORS settings of the bucket. S3 sends byte ranges and no `Content-Encoding` unless you set one on the object. See the [S3 CORS guide](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ManageCorsUsing.html).

A presigned URL signs the method, so a HEAD request answers 403. The browser and `check` use GET with a 100-byte or 64 KiB range.

## Check the host with check

`check` asks the host what a browser would ask, and tells you what to change. Run it on the config that `prep` wrote and on the folder you uploaded:

```sh
genome-browser check --config out/browser.json --base https://data.example.org/hg38/
```

```text
origin https://example.com

https://data.example.org/hg38/names.tsv.bgz
  ok   ranges    206, bytes 0-401/402
  ok   origin    *
  ok   expose    Content-Range
  ok   encoding  none
  ok   format    BGZF
  ok   preflight allowed
  ok   index     names.tsv.bgz.idx

https://data.example.org/hg38/genes.gff3.gz
  ok   ranges    206, bytes 0-1081/1082
  ok   origin    *
  ok   expose    Content-Range
  ok   encoding  none
  ok   format    BGZF
  ok   preflight allowed
  ok   index     genes.gff3.gz.tbi

https://data.example.org/hg38/variants.vcf.gz
  ok   ranges    206, bytes 0-1353/1354
  ok   origin    *
  ok   expose    Content-Range
  ok   encoding  none
  ok   format    BGZF
  ok   preflight allowed
  ok   index     variants.vcf.gz.tbi
```

Each file gets up to 7 lines: `ranges`, `origin`, `expose`, `encoding`, `format`, `preflight` and `index`. A line is `ok`, `warn` or `fail`, and each `warn` or `fail` carries its fix. The exit code is 1 when any check fails.

A staging folder that lacks the expose header shows a failure with its fix:

```sh
# exits 1
genome-browser check https://data.example.org/staging/genes.gff3.gz
```

```text
origin https://example.com

https://data.example.org/staging/genes.gff3.gz
  ok   ranges    206, bytes 0-1081/1082
  ok   origin    *
  fail expose    Access-Control-Expose-Headers does not list Content-Range
        Send these headers from the file host:
        Access-Control-Allow-Origin: *
        Access-Control-Allow-Headers: Range
        Access-Control-Expose-Headers: Content-Range, Content-Length
  ok   encoding  none
  ok   format    BGZF
  ok   preflight allowed
  warn index     no index found; the browser reads the whole file; tried genes.gff3.gz.tbi: Access-Control-Expose-Headers does not list Content-Range; genes.gff3.gz.csi: answers with status 404
        Send these headers from the file host:
        Access-Control-Allow-Origin: *
        Access-Control-Allow-Headers: Range
        Access-Control-Expose-Headers: Content-Range, Content-Length
```

The `expose` line fails, and the 3 header lines under it are the fix. The `index` line warns for the same reason: `check` asks for `genes.gff3.gz.tbi` with the same rules, and the host hides `Content-Range` from it too. Copy the headers into the host settings and run the command again. The tables in Troubleshooting give the fix for each line.

A local path gets the `format` and `index` checks only. Run it on the output of `prep` before you upload:

```sh
genome-browser check out/genes.gff3.gz
```

```text
origin https://example.com

/home/ana/out/genes.gff3.gz
  ok   format    BGZF
  ok   index     genes.gff3.gz.tbi
```

Options of `check`:

| Option | Meaning |
|---|---|
| `--origin <url>` | The origin of the page that loads the files. Default `https://example.com`. A host that allows only listed origins fails with the wrong one |
| `--header <header>`, `-H` | A request header such as `Authorization: Bearer ...`, repeatable. It goes only to the origins (scheme, host and port) of the URLs named on the command line, `--base` and `--config`. Values are never printed |
| `--config <file or url>` | Check every URL of a browser config: sequence, names, tracks and their indexes |
| `--base <url>` | The folder that relative URLs of `--config` resolve against |
| `--json` | Print the results as JSON: `url` and a `checks` list of `name`, `status`, `detail` and `fix` |

## Write the config

The config is one object. `createBrowser(element, config)` takes it and resolves when the contig list has loaded. The smallest config is one track URL.

```json config
{
  tracks: ['https://data.example.org/hg38/sample-b.bam']
}
```

A BAM file carries its contig names and lengths, so no assembly is needed. For feature or variant files, add an assembly:

```json config
{
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38/ref.2bit' },
  tracks: ['https://data.example.org/hg38/genes.gff3.gz']
}
```

The browser infers each track type from the file suffix and looks for the index next to the file. These options change a track:

```json config
{
  assembly: {
    name: 'hg38',
    sequence: 'https://data.example.org/hg38/ref.2bit',
    aliases: 'https://data.example.org/hg38/aliases.txt'
  },
  tracks: [
    { url: 'https://data.example.org/hg38/genes.gff3.gz', id: 'genes', name: 'Genes', mode: 'collapsed', height: 120 },
    { url: 'https://data.example.org/hg38/signal.bw', type: 'signal', name: 'Signal', color: '#2a7', style: 'line' },
    { url: 'https://data.example.org/hg38/sample-b.bam', id: 'b', name: 'Sample B', visible: false }
  ],
  locus: 'chr1:1-5000'
}
```

- `id`: a stable name for links. Without it the ID is a hash of the URL.
- `name`, `color`, `height` (24 to 1,000 px) and `visible`.
- `mode`: `'expanded'`, `'collapsed'` or `'density'` for feature and variant tracks.
- `aliases`: a tab-separated file or an object that maps a canonical contig name to others. It fixes a `contig` error when a file calls chr1 `1`.
- `locus`: the start view. It takes `chr1:1,000-2,000`, `chr1:12345`, `chr1` or, with `names`, a gene name. Several, separated by spaces, open regions side by side; see Regions side by side.
- `assembly.cytobands`: a UCSC cytoband file for the ideogram, below.

The page also sets `theme` (`'auto'`, `'light'` or `'dark'`), `size` (`'compact'` or `'large'`) and `hash`. The full tables are in [Genome browser](genome-browser.md).

### Structural variants and BEDPE

A VCF with breakend records and a BEDPE file draw as arcs in a band above the marks of a variant track. The band shows once the window holds a pair:

```json config
{
  assembly: { name: 'sv-demo', chromSizes: 'https://data.example.org/hg38/chrom.sizes' },
  tracks: [
    { url: 'https://data.example.org/hg38/svs.vcf.gz', name: 'SV calls', arcs: 'on' },
    { url: 'https://data.example.org/hg38/svs.mirror.bedpe.gz', name: 'Pairs' }
  ],
  locus: 'chr1:900-5200'
}
```

- `arcs` takes `'on'` or `'off'`. `'on'` also draws `<DEL>`, `<DUP>` and `<INV>` records and shows the band with no breakend in view. Leave it out to draw breakend pairs and BEDPE rows only. `'off'` shows no band.
- The second track is a mirrored BEDPE file with its `.tbi`, found next to it. A `.bedpe` file loads whole. A `.bedpe.gz` with a `.tbi` from `tabix -p bed` finds a pair by its first anchor only. For a large file, write the mirrored file of the recipe under Structural variants in [Genome browser](genome-browser.md), so a pair shows from either end.
- `prep` does not write BEDPE files. `genome-browser check` reads them like BED.
- Rows that cannot be read are counted and reported once per track, as a `format` error that names the first one.

### Sample genotypes

A VCF with sample columns draws one row per sample when the track sets `genotypes: true`. The matrix sits under the marks strip, and each cell is the call of one sample at one variant:

```json config
{
  assembly: { name: 'cohort-demo', chromSizes: 'https://data.example.org/hg38/chrom.sizes' },
  tracks: [
    { url: 'https://data.example.org/hg38/cohort.vcf.gz', id: 'cohort', name: 'Cohort', genotypes: true, sampleHeight: 4 }
  ],
  locus: 'chr1:1-2000'
}
```

- `genotypes` is off unless you set it. The track then grows 160 px, so it shows 44 rows at 4 px.
- `sampleHeight` is `'auto'`, 8, 4 or 1 px per row. Leave it out for Auto, which picks the tallest rows that fit every listed sample.
- The calls come from the `GT` field. The 5 colors are hom ref, het ref/alt, hom alt, het alt/alt and partial call, and a no call shows the background. The legend lists the classes in view.
- Scroll the rows with the wheel over them, with Up, Down, PageUp, PageDown, Home and End on a focused track, or with the scrollbar at the right edge.
- The variant menu has `Sort samples` (file order, name, or the call at the selected variant) and `Filter samples` (a name substring). From code, `genotypeView` takes the track ID and the same two settings: `browser.genotypeView('cohort', { sort: 'name', filter: 'NA12' })`.
- A sample name, the filter, the sort and the row position stay in the page. The link, the session file and every event leave them out, so a shared view opens at the first row in file order.
- Above 5,000 records in the window the track turns to density and draws no rows. Zoom in to see them. One track holds at most 16,777,216 cells across all regions.
- `genome-browser check` with `--config` reads the header of a track with `genotypes: true` and prints the sample count.

### Many signal files in one track

A `signal` track with a `sources` list joins several BigWig or bedGraph files. Each source takes an optional `name` and `color`.

```json config
{
  assembly: { name: 'hg38', chromSizes: 'https://data.example.org/hg38/chrom.sizes' },
  tracks: [
    {
      name: 'H3K27ac',
      layout: 'stacked',
      sources: [
        { url: 'https://data.example.org/hg38/liver.bw', name: 'Liver' },
        { url: 'https://data.example.org/hg38/lung.bw', name: 'Lung' },
        { url: 'https://data.example.org/hg38/brain.bw', name: 'Brain' }
      ]
    }
  ],
  locus: 'chr1:1-30000'
}
```

Without `layout`, 4 sources or fewer overlay as lines, up to 12 stack as bands and more draw as a heatmap.
The stacked layout gives each source its own scale and the other two share one, and `scale: 'shared'` or `'each'` or a fixed `min` and `max` overrides that.
A track takes at most 64 sources, and the first 64 load when the list is longer.

### Ideogram

With `assembly.cytobands`, the overview row above the ruler draws the contig as an ideogram: the bands in gray shades, the centromere as a pinch, and the view as an outline over them. Without it the row draws a plain bar. The file is a UCSC `cytoBand.txt` or `cytoBandIdeo.txt`, plain or gzip. Download the one for hg38:

```sh
curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz
```

Host it with the other files and give its URL:

```json config
{
  assembly: {
    name: 'hg38',
    sequence: 'https://data.example.org/hg38/ref.2bit',
    cytobands: 'https://data.example.org/cytoBand.txt'
  },
  tracks: ['https://data.example.org/hg38/genes.gff3.gz']
}
```

- The file is fetched from that URL only, through `fetchInit` and `allowOrigins` like every other file.
- Rows on a contig the assembly lacks are dropped. Aliases map `1` to `chr1`.
- A row with a bad start or end is skipped and reported once with its line and column. A file that cannot be read gives one `error` event with `trackId` `cytobands`, and the plain bar stays.
- Click the overview row to center the view there. Drag on it to zoom to that range of the contig. The footer shows the position and band under the pointer, such as `chr17:43,100,000 q21.31`.
- A JBrowse 2 config with a `CytobandAdapter` that has a file location maps to this option in `import`.

A config value with the wrong type is reported once through `on('error')`, with the key path and the accepted values. The rest of the config still loads. For example `frames: 4` gives `tracks[0].frames: 4 is not 0, 3 or 6` and a fix with the config line to copy.

## Gene-name search

`names` points at the name index that `prep` wrote. With it, the locus box finds a gene on any contig, including tracks that are hidden.

```json config
{
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38/ref.2bit' },
  names: 'https://data.example.org/hg38/names.tsv.bgz',
  tracks: ['https://data.example.org/hg38/genes.gff3.gz']
}
```

The index URL is the data URL with `.idx` added to its path, so `names.tsv.bgz?sig=a` reads `names.tsv.bgz.idx?sig=a`. To use another place, write `names: { url, index }`.

Type 2 or more characters in the locus box. After 150 ms the list shows up to 10 matches, each with the name, the type, the locus and the track. Down and Up move the active row, Enter picks it and Esc closes the list. A name on 2 contigs gives 2 rows.

In code, `browser.search('GENE1', 10)` resolves with a list of hits. `browser.goTo('GENE1_3')` moves the view and resolves with the new locus, or with `undefined` when no name matches.

`prep` indexes these names from GFF3: `Name`, `ID`, `Alias`, `gene`, `gene_name`, `gene_id`, `transcript_id`, `transcript_name` and `locus_tag`. Use `--name-attrs Name,ID` to index fewer. GTF files give one entry per gene and per transcript. BED files give column 4. VCF and bedGraph files give none.

## Highlights

A highlight marks a region on the ruler and under the data.

```json config
{
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38/ref.2bit' },
  tracks: ['https://data.example.org/hg38/genes.gff3.gz'],
  highlights: ['chr1:500-3,414', { locus: 'chr1:5,375-7,540', color: '#c33' }]
}
```

- A `highlights` entry is a locus string or `{ locus, color }`. At most 100 are kept.
- A highlight with no color draws in the theme color. A custom color draws at 30% opacity so the data stays readable.
- Add one in the page with Shift+drag of 3 px or more on the ruler. Press `h` to highlight the selected item, or the visible window when nothing is selected.
- Click a band for a popover with `Zoom to` and `Remove`. The `Highlights` button lists every highlight with `Clear all`.
- `browser.setHighlights(list)` replaces the whole list and `browser.getHighlights()` returns it. The state and the shared link hold the loci and colors.

A locus that names no contig of the assembly is reported at start-up, for example `highlights[1]: "chr9:1-100" names no contig of this assembly`.

## Regions side by side

Several loci in one field open up to 8 regions in columns. Each column has its own header, overview row, ruler and zoom, and every track draws once in each column.

```json config
{
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38/ref.2bit' },
  tracks: ['https://data.example.org/hg38/genes.gff3.gz'],
  locus: 'chr1:500-3,414 chr1:5,375-7,540 chr2:1-5,000'
}
```

A breakend file and a BAM file show the split view. The BAM header gives the contigs, so no assembly is needed:

```json config
{
  tracks: [
    'https://data.example.org/calls/split-reads.bam',
    'https://data.example.org/calls/split-svs.vcf.gz'
  ],
  locus: 'chrA:4,501-5,500 chrB:11,501-12,500'
}
```

- Type `BRCA1 BRCA2 chr13:32,315,508-32,400,268` in the locus field, or give the same text to `config.locus` or `goTo`. `setLocus` takes loci and names a loaded track holds and never reads the name index. The `locus` prop of a wrapper is different: its first value goes through `config.locus`, which reads the name index, and later values go through `setLocus`, which does not. A name needs `names` or a loaded track that holds it. Put a name with spaces in double quotes: `"heat shock protein" BRCA2`.
- A text that is one locus or one name works as before. Only when that fails does the text split into tokens.
- `browser.getLoci()` returns every region. `browser.setLoci(list)` shows a list of 1 to 8 entries. The `loci` event carries the list on every change, and `onLoci` (React, Svelte), `loci` (Vue) and `browser-loci` (`<msa-browser>`) pass it on. The `locus` event still fires only when the first region changes.
- Press a header's text to keep only that region. Press its close button to remove it. `,` and `.` move the active region, and the live region says `Region 2 of 3, chr13:32,315,508-32,400,268`.
- Each region pans and zooms on its own. Drag and wheel act on the region under the pointer. Arrow keys, `+` and `-` act on the active one.
- In the detail panel of an item, `Open beside` adds a region on the item's extent to the right of its region. It is off at 8 regions.
- The detail panel of a structural variant or a BEDPE row has `Open mate`. It adds a region on the far end, at least 1,000 bp wide, right of the record's region. `openMate()` does the same from code. The button is off at 8 regions, and a refusal names its cause.
- With 2 or more regions, one curve joins the 2 ends of a variant that sit in 2 regions. An alignment track draws a line from a read to its mate, or to its `SA` segment, when that target lies in another region. `mateLinks: false` turns the read lines off, and the track menu has the same check, `Link reads across regions`.
- Each track uses one value range in all its columns, so equal heights mean equal values.
- A column needs 100 px: 3 regions need 316 px, and the field refuses a list that does not fit. The refusal reads `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` A resize never closes a region.
- The field refuses more than 8 regions with `At most 8 regions; remove 1.`
- It refuses a token that finds nothing with `BRCA3 is not a contig or a name; 2 of 3 regions found.`
- It refuses text over 2,400 characters. It also refuses regions whose widest text passes 2,400, with start and end at the contig length, so a later pan or zoom cannot break the link. A link or saved state that passes the cap opens its first region alone. After any refusal nothing changes.
- The state and the shared link hold every region as coordinates, so a link opens without the name index. A read grouping keeps its contig in `groupContig`, so it follows the region on that contig.
- An alignment track splits its read budget across the columns, so 8 regions hold no more reads in memory than 1.

## Translation

A sequence track shows the amino acids of 3 or 6 reading frames when `frames` is set.

```json config
{
  assembly: { name: 'hg38', sequence: { url: 'https://data.example.org/hg38/ref.2bit', frames: 3 } },
  tracks: [{ url: 'https://data.example.org/hg38/genes.gff3.gz' }],
  locus: 'chr1:500-700'
}
```

- `frames: 3` draws the 3 forward frames. `frames: 6` adds the 3 reverse frames. `frames: 0` draws bases only.
- The menu of the sequence track has a `Translation` group with Off, 3 frames and 6 frames.
- The code is the standard code, NCBI table 1. A codon with a base other than A, C, G or T shows `X`. Only `ATG` is marked as a start.
- From 4 px per base, each codon shows its amino acid. From 0.5 to 4 px per base only start and stop codons draw.
- The track shows codons as the sequence gives them. It makes no gene call.

## Read display options

An alignment track draws coverage on top and reads below. Each option has a menu row in the track menu and a config key.

```json config
{
  tracks: [
    {
      url: 'https://data.example.org/hg38/sample-b.bam',
      name: 'Sample B',
      colorBy: 'tag',
      colorTag: 'HP',
      pairs: true,
      quality: false,
      junctions: 'on',
      filterTag: 'RG:sample1'
    }
  ]
}
```

The menu of an alignment track holds these rows, in this order:

- Lower, Height in px and Taller: the track height.
- Display, Color by, Color tag and Group by.
- Color tag: a field that shows while Color by is Tag.
- Group by has 3 options: None, Allele at a position and Tag. Group tag is a field that shows while Group by is Tag.
- Sort at center, View as pairs, Shade by base quality and Show junctions.
- Filters: Hide secondary reads, Hide supplementary reads, Show soft clips and Minimum MAPQ.
- Tag: the tag filter.

- `colorBy`: `'strand'`, `'firstOfPair'`, `'mapq'`, `'pairs'`, `'tag'` or `'modifications'`. `colorTag` names the tag, such as `HP`. With `'modifications'`, `modThreshold` (0.1 to 0.9, default 0.5) and `modCode` (`'m'`, `'h'`, `'a'` or `'other'`) pick colors only. Without `colorBy` reads draw quiet.
- `pairs: true`: View as pairs draws the 2 mates of a pair on one row, joined by a line. A read with no mate in the window draws alone with a 6 px stub.
- `quality: false`: Shade by base quality turns off. Mismatch marks fade with base quality by default.
- `junctions: 'on'`: Show junctions draws an arc for each `N` operation. Without the key the band shows when the window holds a junction.
- `filterTag: 'RG:sample1'`: only reads whose tag `RG` equals `sample1` pass, coverage included. A list is `TAG:value1,value2`.

Allele grouping works by click and by key. Click a shared change, on its coverage bar, band or mark, and the reads at that position split into groups: one per base, one per inserted length and one per deleted length, with the reference group and the reads that do not cover the position after them. Press `g` on a focused alignment track to group at the shared change nearest the center line. Press `g` again, click the same change, choose `Clear`, or press Esc until the live region reads `Grouping cleared`, to end it. The live region reads out the counts, for example `Grouped at chr1:3,001: T 12 reads, reference 19 reads`.

A change is shared when 3 or more reads and 10% or more of the reads at the column carry it. The threshold only picks a color. To group by a tag, choose Group by Tag in the menu, or set `groupBy: 'tag'` and `groupTag: 'HP'`. A tag grouping keeps the 64 values with the most reads and merges the rest into `other values`.

Config values that conflict are reported with a fix. `group` beside `groupBy: 'tag'` gives one message, and `insertMin` above `insertMax` gives another.

## Share a view

There are 3 ways to share, and they differ in what they contain.

- `hash: true` writes the view to the page address under the `gb` key: every region's locus, the highlights and, for each track, its ID, visibility, height and display options. Without `hash` the address is never read or written.
- `browser.getState()` returns the same data as an object, and `browser.setState(state)` restores it. Pass it as `state` in the config to start from it.
- `browser.exportSession()` returns a config with the URLs, `names` and the state. Treat the file like the URLs it lists, because a signed URL carries its signature.

What a link never contains: URLs, file names and name-index text. A link from a page with signed URLs leaks nothing. The values of `filterTag`, `colorTag` and `groupTag` come from file content, such as a read group, so they are in the link. The Share panel lists them as `Read filters and tag values`.

```json config
{
  assembly: { name: 'hg38', sequence: 'https://data.example.org/hg38/ref.2bit' },
  tracks: [{ url: 'https://data.example.org/hg38/genes.gff3.gz', id: 'genes' }],
  hash: true
}
```

A reader of the link needs a page that maps the track IDs to the same files. Give explicit `id` values so that a rename does not break old links. A state without the `highlights` key keeps the highlights of the config at start-up, so links from release 1 still work. After start-up, `setState` replaces the whole view state.

## Move from JBrowse 2 with import

`import` reads a JBrowse 2 `config.json` and writes a browser config. It reads the file you give it and fetches nothing else.

```sh
genome-browser import config.json -o browser.json
```

```text
wrote browser.json (13 tracks, 0 skipped parts)
```

The JSON has 2-space indent and one key order, so a diff of 2 imports is readable. Options of `import`:

| Option | Meaning |
|---|---|
| `--assembly <name>` | A name or alias. Default: the first assembly. Each other assembly is skipped |
| `--base <url>` | The folder URL that relative paths resolve against. End it with `/`: without it the last part is dropped and a note says so. Default: the config URL |
| `--force` | Replace an existing regular output file. The input, its aliases and symbolic link destinations are always refused |
| `--out <file>`, `-o` | Write the JSON to this file. Default: print it |

What maps:

- Assembly sequence adapters (`IndexedFastaAdapter`, `BgzipFastaAdapter`, `TwoBitAdapter`) become `assembly.sequence`, with `index` and `gzi`. `refNameAliases` becomes `assembly.aliases`.
- The assembly `cytobands` entry (`CytobandAdapter` with `cytobandLocation`) becomes `assembly.cytobands`, the file of the ideogram.
- `BamAdapter` becomes an alignment track, `VcfTabixAdapter` and `VcfAdapter` a variant track.
- `Gff3`, `Gtf`, `Bed` and `BigBed` adapters become feature tracks. `BigWig` and `BedGraph` adapters become signal tracks.
- A `defaultSession` with a `LinearGenomeView` gives `locus` and hides the tracks that the view does not list.
- A track's `category` becomes its folder path and `metadata` its facet values; numbers and booleans become text.

Each skipped part prints one line, `skipped <what>: <reason>`, with the next step. A config with many unsupported parts shows the lines:

```sh
genome-browser import skips.json -o skipped.json
```

```text
skipped plugins: the browser has no plugins; load the plugin in JBrowse 2 when you need it
skipped connections: track hubs are not read; add the files of the hub as tracks by URL
skipped internetAccounts: logins are not supported; use public URLs or set fetchInit in the browser config
skipped configuration: JBrowse theme and settings do not map; set theme and size in the browser config
skipped aggregateTextSearchAdapters: names are searched through an index file; run genome-browser prep -o out genes.gff3
skipped geneticCodes: translation uses the standard code, NCBI table 1; open the contig in JBrowse 2 and pick the genetic code in its track menu
skipped track local (LocalPathLocation): a local path, a drive letter or a non-http scheme cannot load in a page; upload the file and use its URL
skipped track blob (BlobLocation): a browser blob lasts one session; upload the file and use its URL
skipped track acct (internetAccountId): the file needs a JBrowse internet account and the browser sends no login; use a public URL or set fetchInit in the browser config
skipped track gwas (GWASTrack): GWAS tracks have no counterpart in the browser; keep this track in JBrowse 2
skipped track ld (LDTrack): linkage disequilibrium tracks have no counterpart in the browser; keep this track in JBrowse 2
skipped track maf (MafTrack): MAF alignment tracks have no counterpart in the browser; keep this track in JBrowse 2
skipped track syn (SyntenyTrack): synteny tracks have no counterpart in the browser; open the PAF file in @nuin/synteny-canvas
skipped track gc (GCContentTrack): GC content tracks have no counterpart in the browser; keep this track in JBrowse 2
skipped track unk (MadeUpAdapter): the browser has no reader for this adapter; convert the data to BAM, VCF, GFF3, GTF, BED, bedGraph, BigWig or BigBed
skipped displays of track cat: display settings do not map; set color, height and mode on each track of the browser config
skipped displayDefaults of track cat: display settings do not map; set color, height and mode on each track of the browser config
skipped textSearching of track cat: names are searched through an index file; run genome-browser prep -o out genes.gff3
wrote skipped.json (4 tracks, 18 skipped parts)
```

Skipped parts include local paths, blob and login locations, other track types such as GWAS, unknown adapters, plugins and connections. The reasons come from the same table that `@nuin/genome-browser/jbrowse` exports as `SKIP`.

Imported relative URLs resolve against their `baseUri`, else `--base`, else they stay relative and a note says so. Run `check` on the result before you load it.

## Troubleshooting

Each row gives what you see, the cause and the fix. Commands are for a POSIX shell.

### Page errors

An error reaches `on('error')` and shows in the track with its fix. `code` is one of these.

| Code | What you see | Cause | Fix |
|---|---|---|---|
| `cors` | Request blocked | The host sent no CORS headers, or the network failed. A page cannot tell them apart | Send `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Range` and `Access-Control-Expose-Headers: Content-Range, Content-Length`. Run `genome-browser check <url>` to see which one is missing |
| `no-range` | Byte ranges are off | The host answered 200 to a Range request for a file | Turn on byte ranges. `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` must print 206 |
| `redirect` | Redirect not followed | The URL answered with a redirect, and fetches use `redirect: 'manual'` | Use the final URL. `curl -s -o /dev/null -L -r 0-99 -w '%{url_effective}\n' '<url>'` prints it |
| `no-index` | No index found | No index sits next to the file under any name the browser tries | Create one: `samtools index '<file>'`, or `tabix -p vcf`, `tabix -p gff` or `tabix -p bed` for text files. `prep` writes one |
| `too-large` | File too large to load whole | A plain or gzip text file with no index is over 64 MiB | Run `genome-browser prep -o out '<file>'` to sort, compress and index it |
| `contig` | No contig named `<name>` | The file names its contigs differently from the assembly | Add the file's name to `assembly.aliases`, for example `aliases: { chr1: ['1'] }` |
| `format` | Cannot read `<file>` or a config key path | A line has the wrong number of columns, the file is cut short, or a config value has the wrong type | Run the `sed -n '<n>p' '<file>'` command from the message to see the line. For a config value, copy the config line from the message |
| `http` | Request failed | The host answered 404 or 500 for a data file | Check that the URL is public and that its signature has not expired. `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` must print 206 |

With `--config`, a separate `assembly` failure means that no source supplies contig lengths, even if all file checks pass. A size table, sequence, visible BAM, BigWig, BigBed or VCF with lengths can supply them. A VCF header that extends beyond the probe without a length gets a warning. This check looks for a source. It does not validate every row or mount the page.

### Results of check

`check` prints one line for each of these, with `ok`, `warn` or `fail`.

| Check | What you see | Cause | Fix |
|---|---|---|---|
| `assembly` | No contig lengths | The config has no reference, size table or visible track that gives lengths | Add `assembly.chromSizes` or `assembly.sequence` |
| `ranges` | 200 in place of 206, a redirect, a 4xx or 5xx, or a network error | The host ignores `Range`, redirects, or does not serve the URL | Turn on byte ranges and use the final URL. A 200 with a file of 64 MiB or less is only a warning |
| `origin` | `Access-Control-Allow-Origin` missing or another origin | The host sends no CORS header, or lists other origins | Send `Access-Control-Allow-Origin: *`, or the origin that `--origin` names |
| `expose` | `Access-Control-Expose-Headers` missing | The page cannot read `Content-Range` | Send `Access-Control-Expose-Headers: Content-Range, Content-Length` |
| `encoding` | A `Content-Encoding` header | The host compresses a file that is already compressed, so offsets point into decoded bytes | Turn off compression for `.gz`, `.bgz` and `.bam`: `gzip off;` in nginx, `SetEnv no-gzip 1` in Apache |
| `format` | The first bytes do not match the suffix | A `.gz` file is plain gzip and not BGZF, or the file is cut short | Run `genome-browser prep` on the file again, or `bgzip` it |
| `preflight` | OPTIONS answered with an error | The host refuses a request that asks to send `Range` | Answer OPTIONS with `Access-Control-Allow-Headers: Range`. It matters for old browsers, and for `-H` headers |
| `index` | No index found at any candidate URL | The index was not uploaded, or has another name | Upload `<file>.tbi`, `<file>.csi`, `<file>.bai` or `<file>.fai` next to the file |
