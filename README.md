# MSA Canvas

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23752287.svg)](https://doi.org/10.5281/zenodo.23752287)

An embeddable multiple sequence alignment viewer for JavaScript, React, Svelte, Vue and a custom element. It combines a virtualized residue matrix with a pinned reference, annotation tracks and exact column statistics. Nightingale residue palettes are included with attribution. Three further packages ship separately: `@nuin/genome-canvas` draws a samples by exons matrix of mosdepth depth and VCF genotypes for exome and panel cohorts ([Genome view](docs/reference/genome.md)), `@nuin/synteny-canvas` draws minimap2 PAF between two assemblies and opens any record as a two-row alignment ([Synteny atlas](docs/reference/synteny.md)), and `@nuin/genome-browser` is a linear genome browser for indexed FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph, BAM, CRAM and Hi-C files ([Genome browser](docs/reference/genome-browser.md)).

```sh
npm install @nuin/msa-canvas      # alignment viewer
npm install @nuin/genome-canvas   # cohort exon matrix
npm install @nuin/synteny-canvas  # synteny atlas
npm install @nuin/genome-browser  # linear genome browser
```

The four packages are released together at one version and one `v*` tag, have no runtime dependencies and share one repository. Install only the one you need. Each package is published from its own folder by `release.yml` ([Release preparation](docs/RELEASE.md)).

| You want | Package | Entry |
|---|---|---|
| Browse or annotate a multiple sequence alignment | `@nuin/msa-canvas` | `createViewer`, `/react`, `/svelte`, `/vue`, `/element` |
| Compare coverage and genotypes of a cohort over exons | `@nuin/genome-canvas` | `createGenomeViewer`, `/react`, `/svelte`, `/vue`, `/element` |
| See where two assemblies align, and open a block as an alignment | `@nuin/synteny-canvas` | `createSyntenyViewer`, `/react`, `/svelte`, `/vue`, `/element`, `/msa`, `synteny-canvas prep` |
| Browse reads, signal, features and variants along one coordinate axis from indexed files | `@nuin/genome-browser` | `createBrowser`, `/react`, `/svelte`, `/vue`, `/element`, `/formats`, `/jbrowse`, `genome-browser` command |

Removed in 0.8.0: the `@nuin/msa-canvas/genome*` and `@nuin/msa-canvas/synteny*` entries and the `msa-canvas synteny prep` command. Switch the import specifier to the new package (`@nuin/msa-canvas/genome/react` becomes `@nuin/genome-canvas/react`). `msa-canvas synteny prep` exits 1 and prints the new command: `npx synteny-canvas prep <in.paf[.gz]> -o <out.syn>`.

Chromium and WebKit interaction and automated accessibility checks run in CI. See [validation and performance](docs/performance.md) for measured results and manual audit limits. Project page: <https://bioinformat.org/msa-canvas>.

Start with the [full user guide](docs/USER_GUIDE.md) for walkthroughs, palette meanings, statistical definitions, annotation workflows, exports, keyboard shortcuts and troubleshooting. The Explorer's **User guide** link opens a browsable version with palette previews at `/guide/index.html`. This README covers installation and a first example; the [developer reference](#developer-reference) covers the rest.

**Browse the HTML collection.** Run `npm ci` and `npm run build:html`, then double-click `offline/index.html`. The start page links to four interactive genome examples and the illustrated guides for all modules. Copy the folder to keep navigation intact. You can also share any interactive example as a single HTML file.

**Open a genome without a server.** In the production demo, choose **Open data → Download offline browser** and double-click the saved file. To build it yourself, run `npm ci` and `npm run build:genome-offline`, then open `offline/genome-browser.html`. You can copy this one file to another computer and use local data offline. The [setup guide](docs/reference/genome-browser-guide.md#open-your-data-in-the-example) covers file pairing and JBrowse 2 migration.

For a hosted example, run `npm run dev` and visit [the genome browser](examples/browser/) at `/examples/browser/`. Choose **Open data** to review local files and indexes, enter URLs, preview a JBrowse 2 configuration or reopen a session.

**Try the [examples and comparisons](docs/reference/examples.md)** in either version. Choose **Examples → Linked breakpoints** to follow a variant between two contigs. Switch from one pair to four, compare BAM with CRAM, explore 300 sample rows or inspect a Hi-C map at two scales. The portable version includes all four synthetic datasets.

[![Linked breakpoints in the genome browser, with a VCF arc and paired and split reads](docs/screenshots/browser-links.png)](docs/reference/examples.md)

## Screenshots

Actual browser captures from the bundled real alignments. Click an image to inspect it at full size.

**Protein exploration:** CBS domain seed, 838 sequences, with reference, tracks and position inspector.

![Protein alignment with column statistics and position inspector](https://bioinformat.org/images/msa-canvas/protein-explorer.png)

**DNA/RNA coloring:** shown with the 954-sequence tRNA seed, a nucleotide palette, frequency logo and color legend.

![RNA alignment with the blue-orange nucleotide palette and legend](https://bioinformat.org/images/msa-canvas/rna-colors.png)

**Minimal embedding:** the same alignment with toolbars, overview, inspector and selected tracks hidden.

![Minimal alignment viewer with only sequence labels and selected tracks](https://bioinformat.org/images/msa-canvas/minimal-embed.png)

**Genome view:** synthetic cohort, 300 samples, 1,200 exons in 40 genes, with sample, gene and cohort strips and the detail panel. The data is synthetic.

![Genome matrix of mosdepth depth by sample and exon](docs/screenshots/genome-matrix.png)

**Synteny atlas:** synthetic data, two assemblies with a 400 kb inversion, a tandem duplication and a gap.

![Synteny ribbons with a minimap, identity strip and dot plot](docs/screenshots/synteny.png)

## Try it

```sh
npm install
npm run dev
```

Open **http://127.0.0.1:4173**. The default dataset is the real Pfam CBS seed (838 sequences × 160 columns). The dataset buttons also provide clearly labeled synthetic stress fixtures and a synthetic annotated example. React and Svelte examples are linked in the header. The cohort exon matrix demo is at **http://127.0.0.1:4173/examples/genome/**. It uses a synthetic cohort (300 samples, 1,200 exons, 40 genes) and a bgzip VCF with a tabix index.

The **Real alignments** buttons load complete downloaded alignments locally, with no external API request during exploration:

| Alignment | Source | Sequences | Columns |
|---|---|---:|---:|
| CBS domain seed | [Pfam PF00571.34](https://www.ebi.ac.uk/interpro/entry/pfam/PF00571/) | 838 | 160 |
| Protein kinase seed | [Pfam PF00069.32](https://www.ebi.ac.uk/interpro/entry/pfam/PF00069/) | 37 | 419 |
| Globin full family | [Pfam PF00042.29](https://www.ebi.ac.uk/interpro/entry/pfam/PF00042/) | 20,705 | 672 |
| Transfer RNA seed | [Rfam RF00005](https://rfam.org/family/RF00005) | 954 | 118 |

These snapshots preserve all downloaded rows and columns, including gaps and Stockholm metadata. They are domain/family alignments, not necessarily full-length proteins. The tRNA secondary-structure metadata is retained but not rendered as a structure. Source URLs, retrieval dates, dimensions and SHA-256 hashes of decompressed Stockholm bytes are in `demo/public/alignments.json`. The demo provides source and alignment-download links. The full globin file is bundled as approximately 2.9 MB gzip. Run `npm run check:datasets` to verify all snapshots against their hashes, dimensions and the library parser.

If local servers are unavailable, `npm run preview:files` generates self-contained HTML files in `.preview/`. Open `.preview/index.html`, `.preview/react.html` or `.preview/svelte.html` in a browser. These include the alignment, styles, fonts and a blob worker, and require no network. The normal package uses an external module worker. For the genome browser, use the separate `npm run build:genome-offline` command.

## Package locally

```sh
npm run build
npm pack
# In a consuming application:
npm install /path/to/nuin-msa-canvas-<version>.tgz
```

`npm pack` prints the tarball name. `<version>` is the `version` field of `package.json`.

The core has no framework runtime dependency. React, Svelte and Vue are optional peers, imported only through their own entry points. Build output includes module code, type declarations, the worker `worker.js`, CSS, fonts, the Svelte component sources and the script-tag bundle `msa-canvas.global.js`.

## JavaScript

```ts
import { createViewer, parseAlignment } from '@nuin/msa-canvas';
import '@nuin/msa-canvas/style.css';

const viewer = createViewer(document.querySelector('#alignment'), {
  height: 740,
  colorScheme: 'soft',
  showInspector: true,
});

await viewer.load('>reference\nAC-G\n>sample\nACTG', { alphabet: 'dna' });
const off = viewer.on('selection', selection => console.log(selection));

// Other input forms:
await viewer.load(file);            // File, Blob or ArrayBuffer; gzip detected by bytes
await viewer.loadUrl(alignmentUrl); // Server must allow CORS
await viewer.setAlignment(parseAlignment(alignedText, { alphabet: 'protein' }));

// On disposal:
off();
viewer.destroy();
```

`parseAlignment` reads aligned FASTA, Stockholm, CLUSTAL, PHYLIP, NEXUS, MSF and PIR/NBRF. See [input formats](docs/reference/formats.md).

The [quick start](docs/reference/quick-start.md) has complete pages for Vite, plain HTML with a module script, Next.js, SvelteKit and Deno.

## Genome view

```ts
import { createGenomeViewer } from '@nuin/genome-canvas';
import '@nuin/genome-canvas/style.css';
const viewer = createGenomeViewer(document.getElementById('matrix')!, { thresholds: [10, 20] });
await viewer.load({ coverage: files, genes: gtf, variants: { vcf, index } });
await viewer.showGenes(['BRCA1']);
```

Entries of `@nuin/genome-canvas`: `.`, `./react`, `./svelte`, `./vue`, `./element` (`<msa-genome>`), `./svelte/GenomeViewer.svelte`, and the script-tag bundle `genome-canvas.global.js` (global `MsaGenome`). Inputs, options and events are in [Genome view](docs/reference/genome.md).

## Synteny atlas

```ts
import { createSyntenyViewer } from '@nuin/synteny-canvas';
import '@nuin/synteny-canvas/style.css';
const viewer = createSyntenyViewer(document.getElementById('atlas')!, { hash: true });
await viewer.load({ alignments: { url: '/pair.paf' }, targetFai: { url: '/target.fai' }, queryFai: { url: '/query.fai' } });
```

Entries of `@nuin/synteny-canvas`: `.`, `./react`, `./svelte`, `./vue`, `./element` (`<msa-synteny>`), `./msa` (open a block as an alignment in an `@nuin/msa-canvas` viewer), and the script-tag bundle `synteny-canvas.global.js` (global `MsaSynteny`). `npx synteny-canvas prep pair.paf -o pair.syn` writes a `.syn` file. See [Synteny atlas](docs/reference/synteny.md).

## Developer reference

| Page | Contents |
|---|---|
| [Quick start](docs/reference/quick-start.md) | Smallest working page for Vite, plain HTML with a module script from an ESM CDN, a Next.js client component, SvelteKit and Deno |
| [React, Svelte, workers and Deno](docs/reference/frameworks.md) | React component, Svelte 5 component and action, callbacks, worker bundling, CSP, SSR, Deno and JSR |
| [Wire format, schemas, HTML template and CLI](docs/reference/wire-format.md) | Versioned JSON document, `toJson` and `fromJson`, JSON Schemas, `dist/template.html`, the `msa-canvas` command |
| [Python, R and other languages](docs/reference/languages.md) | Python `to_wire`, `to_html` and notebook widget, R htmlwidget for Shiny, Streamlit, Dash, Quarto, Observable, Rust and Julia |
| [Input formats and parser warnings](docs/reference/formats.md) | Supported alignment formats, A3M handling, warning codes and repairs |
| [Configuration, colors and themes](docs/reference/configuration.md) | `visibility` switches, JSON configuration and schema, palettes, colorblind-safe schemes, CSS properties |
| [API, events and controls](docs/reference/api.md) | Every viewer method, event and option with type, range and default; mouse and keyboard controls, alphabet guard, tooltips |
| [Standalone functions and types](docs/reference/functions.md) | Every export of the package by module: model, parsing, statistics, export, masks, annotations, variants, search, links, the `./pavi` entry and all types |
| [Annotations](docs/reference/annotations.md) | Annotation model, GFF3/BED/GenBank/EMBL/UniProt import, annotation export |
| [Coordinates and statistics](docs/reference/statistics.md) | Coordinate rules, row offsets, statistic definitions, column summary, consensus, genome view depth statistics |
| [Columns, rows and tracks](docs/reference/display.md) | Hidden columns, reverse complement, column marks, match dots, row hiding, groups, trees, tracks |
| [Motif search](docs/reference/search.md) | IUPAC, PROSITE and regex search, strands, limits and timeouts |
| [Export and shareable links](docs/reference/export.md) | FASTA, CLUSTAL, Stockholm, PHYLIP, NEXUS, SVG, PNG, copy and paste, view links |
| [Genome view](docs/reference/genome.md) | `@nuin/genome-canvas`: samples by exons matrix of mosdepth depth and VCF genotypes, inputs, options, events, wrappers, limits |
| [Synteny atlas](docs/reference/synteny.md) | `@nuin/synteny-canvas`: PAF or `.syn` ribbons between two assemblies, `synteny-canvas prep`, opening a block, options, events, wrappers, limits |
| [Examples and comparisons](docs/reference/examples.md) | Four guided genome browser examples, a module chooser and a JBrowse 2 setup comparison |
| [Genome browser](docs/reference/genome-browser.md) | `@nuin/genome-browser`: setup, file type inference, display options, ideogram, regions side by side, name search, highlights, translation, reads track, error table with fixes, CSP, keyboard, session and hash rules |
| [Genome browser command line](docs/reference/genome-browser-cli.md) | `genome-browser prep`, `check` and `import`: every option, outputs, the gene-name index, the checks and the JBrowse 2 mapping |
| [Genome browser guide](docs/reference/genome-browser-guide.md) | From files to a shared browser: `prep`, hosting with nginx, Caddy, Apache and S3, `check`, the config, the ideogram, name search, highlights, regions side by side, translation, read options, sharing, the JBrowse 2 import and a troubleshooting table |
| [Architecture](docs/reference/architecture.md) | Source layers, the `viewer.ts` and `src/viewer/` split, renderer, worker protocol, framework wrappers, build entries |
| [Contributing](CONTRIBUTING.md) | Setup, branch and pull request rules, test layers, documentation checks, dataset checks |
| [Changelog](CHANGELOG.md) | Changes per release from 0.1.0, and upgrade notes |

`npm run docs:api` generates a TypeDoc reference from the source comments into `demo/public/guide/api/`. The guide links to it once it exists.

## Deno and JSR

```sh
deno add jsr:@nuin/msa-canvas
```

JSR publishes the core API of `@nuin/msa-canvas` without CSS, the React, Svelte, Vue, element and PAVI entries, or the genome view. `@nuin/genome-canvas` and `@nuin/synteny-canvas` are npm only. See [React, Svelte, workers and Deno](docs/reference/frameworks.md#deno-and-jsr).

## Development and validation

```sh
npm test                # scientific, parser, lifecycle, SSR and worker protocol tests
npm run check           # TypeScript + Svelte diagnostics
npm run build           # distributable library
npm run build:demo      # standalone + React + Svelte + genome demo builds
npm run check:package   # extract package archive, build consumers using local peers; SSR checks
npm run test:browser    # Chromium and WebKit interaction tests
npm run check:quality   # unused-code analysis and Aislop quality gate
npm run benchmark      # Node model/statistics/index baseline (not browser FPS)
npm run benchmark:browser # repeated browser startup, scrolling, memory and disposal measurements
npm run benchmark:genome # genome view load and scroll measurements (Chromium)
npm run preview:files  # self-contained local HTML demos
npm run build:guide    # browsable user guide and palette previews
npm run docs:api       # TypeDoc API pages in demo/public/guide/api/
npm run screenshots    # capture docs images from a running local demo
npm run release:check  # package preparation checks; does not publish
```

Install the test browsers with `npx playwright install chromium webkit` before running browser tests. Development tooling requires Node 22.20 or later; CI uses Node 22. Browser tests cover both frameworks, workers, exports, keyboard navigation, accessibility checks and narrow layouts. The [performance report](docs/performance.md) records the benchmark method and native screen-reader audit limits. Aligning sequences, gene retrieval, clinical interpretation, editing alignments, structure viewers and model-based tree inference are outside this library's scope. The built-in neighbor-joining tree is a p-distance guide tree for exploration. The genome view shows coverage and genotype calls as given in the input files. It does not interpret them. The synteny atlas shows alignments as given in a PAF file. It never runs an aligner.

## Citation

If you use MSA Canvas in your work, please cite the software using its [Zenodo DOI](https://doi.org/10.5281/zenodo.23752287). That DOI covers all versions and resolves to the latest release. To cite the specific 0.3.0 release, use [10.5281/zenodo.23752288](https://doi.org/10.5281/zenodo.23752288). Citation metadata is also available in [CITATION.cff](CITATION.cff).

## License

MIT. See [LICENSE](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
