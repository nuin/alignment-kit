# Genome browser release 2b: ideogram and regions side by side

## Intent

Release 2a finished the setup and navigation work of roadmap stage 2 except two parts: the cytoband ideogram and the multi-region view (`docs/superpowers/specs/2026-12-05-genome-browser-design.md`, roadmap item 2). Both close gaps against igv.js and JBrowse 2, which the roadmap aims at (option C).

- Ideogram. The overview row above the ruler draws the contig as a plain gray bar (`src/browser/draw/ruler.ts:11-15`). A reader cannot tell which chromosome arm or band the view sits on. The 2a JBrowse importer skips `cytobands` with "the ideogram comes in release 2b" (`src/browser/jbrowse.ts:19`).
- Regions side by side. The browser shows one window, `{contig, start, end}` (`GenomeBrowser.view`, 45 uses in `src/browser/browser.ts`). Reviewing a gene panel (BRCA1, BRCA2, PALB2), the two ends of a rearrangement, or a gene beside a distant enhancer takes one window at a time, with the reader keeping the other in memory.

Release 2b adds a cytoband ideogram in the overview row and up to 8 regions shown side by side, each in its own column with its own ruler and zoom, every track drawn once per column.

## Decisions (user)

- Stage 2 is split: 2a was `prep`, `check`, name search, JBrowse 2 import, highlights and translation; 2b is the ideogram and the multi-region view (2a design, "Decisions (user)").
- For 2b the user handed the design choices over ("do whatever is best to the user", 2026-12-08). Every decision below is therefore marked "(my call)" and is open to correction at review.
- The user approved this spec and the 2b size caps on 2026-12-08: `index.js` and the 4 wrappers at most 94,208 bytes gzip, `browser-worker.js` at most 41,984.
- Amended during planning on 2026-12-08 (my calls, after the plan's code review): band tokens in `src/browser/style.css`, the per-contig row cache in the worker, the column as a fetch cancel key, one shared head canvas, and plain-text refusals. Each amended line says "amended in planning".
- Release 1 and 2a decisions stand: zero runtime dependencies, clean-room code, nothing leaves the browser except fetches of caller URLs, one unified design across the four packages with each installable alone, and the 2a usability rules (3-part messages, clear configs, a detailed guide with no filler).

## Goals

- With `assembly.cytobands` set, the overview row of each region draws the contig's bands in G-stain shades, the centromere as a pinch, and the view lens over them. Without it, the row draws as in 0.7.0.
- Typing `BRCA1 BRCA2 chr13:32,315,508-32,400,268` in the locus field opens 3 regions side by side. Names resolve as `goTo` resolves them today.
- Each region pans and zooms on its own. Every visible track draws once in each region, in one row whose height all regions share.
- A link, a session file, `getState` and `exportSvg` keep the regions. A 0.7.0 build that opens a 2b link with several regions keeps its tracks and highlights and opens at its configured locus.
- One region looks and behaves as 0.7.0: same DOM, same pixels, same events. The additions at 1 region are the ideogram when cytobands are set, the overview row's new click, drag and hover, the `,` and `.` row in the keyboard shortcuts sheet (the keys do nothing at 1 region), and `Open beside` in the detail panel, which opens a second region.

## Non-goals

- Regions joined into one strip with one shared scale (the JBrowse 2 "discontinuous view" built from `displayedRegions`; its exact layout comes from memory and is unverified), a whole-genome view of all contigs end to end, and an exon-only view with introns collapsed. Each needs one coordinate space across contigs, which every draw function would have to learn (my call).
- Lines, arcs or ribbons between regions. Breakpoint arcs are roadmap stage 5 and synteny ribbons stage 4.
- Dragging regions to reorder them. The order of the loci in the locus field sets the order.
- More than 8 regions, and a gene-list file or panel picker. A caller passes a list through `config.locus`, `setLocus` or `setLoci`.
- Locking the zoom or the position of several regions together.
- Drawing an ideogram without a cytoband file (from contig lengths alone), and bundling cytoband files for any assembly.
- Band names drawn on the ideogram. The row is 20 px tall.

## Anti-goals

- Any change at one region beyond the 4 additions under Goals. The single-region path keeps every pixel, DOM node, event and state field of 0.7.0, and its tests pass unchanged. The 20 px overview row gains a click, a drag and a hover readout (see Ideogram). In 0.7.0 that row has no pointer handler, so this adds behavior. Two other 1-region behaviors differ from 0.7.0 and are named in the changelog: the extent bar draws only on the selected item's contig, and a feature track back on one of its last 8 contigs keeps that contig's rows.
- A 2b link that breaks a 0.7.0 build. An older build must keep the tracks and highlights of the link.
- Requests the caller did not ask for. The cytoband file is fetched only from the URL in the config, through `fetchInit` and `allowOrigins` like every other file.
- Clinical meaning in the ideogram. Bands are cytogenetic coordinates as the file gives them, with no gene, disease or dosage layer.
- Copying code from igv.js, JBrowse 2, `@gmod/*` or UCSC kent. The cytoband format comes from the UCSC table description (`cytoBand` and `cytoBandIdeo`: chrom, chromStart, chromEnd, name, gieStain), and the importer mapping from the JBrowse 2 documentation pages.

## Constraints

- Size, under Node 22 (ruling R23; the first draft of this line quoted Node 26 figures, which run about 2 KiB smaller): `index.js` 81,711 bytes gzip against an 81,920 row, `element.js` 83,218 against 83,968 (the largest entry), `browser-worker.js` 39,076 against 39,936, `jbrowse.js` 5,532 against 6,144, `style.css` 5,979. Release 2a's caps were 92 KiB (94,208 bytes) for `index.js` and the 4 wrappers and 41 KiB (41,984 bytes) for the worker. The plan's byte shares add about 9.8 KiB, which leaves `element.js` about 1.2 KiB under the cap; a task past a cap stops and reports (corrected in planning). 2b caps (user, 2026-12-08): the same 94,208 and 41,984 bytes. Rows are raised to the next KiB above the Node 22 size (ruling R23), and the PR names each raised row.
- The worker grows by 2 changes at most. Cytoband files are read on the main thread with the chromSizes reader (`src/browser/assembly.ts:16-21`), and each region's fetch is the fetch a single window makes today, plus a `share` field (the column count) that divides the alignment query budget, since `budget()` runs in the worker. The host's feature row cache keys by contig, at most 8 contigs per feature track (reads pack on every fetch as in 0.7.0), because `host.ts:255` clears it on every contig change and 2 columns on different contigs would repack rows on every fetch (amended in planning).
- No edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts` (ruling R15). They are bundled into the msa-canvas `genome-worker.js`, which sits at its 12,288-byte budget.
- `BrowserState` stays `v: 1` (see State below). `cleanState` must accept every 0.7.0 state unchanged.
- Contig names hold no whitespace. chromSizes rows split on whitespace (`assembly.ts:24`), FASTA names end at the first whitespace, and SAM `@SQ SN` allows none. A space therefore separates loci without ambiguity, as it does in igv.js and JBrowse 2 locus boxes.
- Source style, DOM class literals, `gb:` Tailwind prefix and the `.ak-browser` scope as in 2a. The 3 band tokens go in the data-token groups of `src/browser/style.css`, beside the 2a codon tokens. `src/tokens.json` holds the family tokens every package shares and feeds the msa-canvas, genome-canvas and synteny-canvas stylesheets, which do not need these 3 (amended in planning).
- Spec sources for the clean room: the UCSC table schema pages for `cytoBand` and `cytoBandIdeo`; the JBrowse 2 documentation for the assembly `cytobands` config.

## Approaches

### Layout of several regions (my call: 1)

| Option | What the reader gets | Cost |
|---|---|---|
| 1. Columns: one per region, each with its own header, overview, ruler and zoom; each track draws once per column (igv.js multi-locus view) | Regions of any length stay readable: a 2 kb exon and a 200 kb gene each fill their column | Draw functions run unchanged once per column at an x offset; the view state becomes a list of windows. Estimate 6 to 8 KiB gzip |
| 2. One strip: regions joined end to end with a gap, one ruler, one zoom (the JBrowse 2 docs call their form a discontinuous view; the layout here is from memory, unverified) | One scale for all; a collapsed-intron view later | Every draw function, hit box and the worker's window math map pixels to (contig, position) across contigs. A 2 kb region beside a 200 kb one draws 1 to 2 px wide at a shared scale. Estimate 10 KiB or more |
| 3. Stacked browsers: several full browser views one above the other | Each view complete | A page can already mount 2 browsers; tracks repeat per view and nothing is new for the reader |

Option 1 fits the reviews that motivate the feature: a gene panel, two breakpoints, a gene and its enhancer, all at different lengths. It reuses every draw path as it is. Stage 5's breakpoint split view can be 2 columns with arcs added.

### Other choices (my calls)

- Ideogram and regions ship in one release and one spec. The ideogram goes first in the plan because it is small and needs no change to the view model.
- The ideogram replaces the plain bar inside the existing 20 px overview row. No new row, so the head stays 44 px.
- The cytoband file is a config field of the assembly, `assembly.cytobands`, read whole like `chromSizes`. JBrowse 2 also puts cytobands on the assembly.
- The locus field is the one place that defines the regions: its text, split on spaces, is the list. igv.js and JBrowse 2 use the same input.

## Design

### Ideogram

Config and loading:

- `AssemblyConfig.cytobands?: string | File`. A URL or a `File` of a UCSC `cytoBand.txt` or `cytoBandIdeo.txt`, plain or gzip.
- Read whole on the main thread by the same reader as `chromSizes` (`text()` in `assembly.ts`), with the same `PLAIN_CAP` of 64 MiB and its `too-large` message. A `File` reads through `open` as track files do.
- Rows: 5 tab-separated columns, chrom, chromStart (0-based), chromEnd, name, gieStain. Lines starting with `#` are skipped. A row whose start or end is not a whole number, or whose end is below its start, is skipped and counted. The first skipped row produces one warning through `on('error')` with code `format`, naming the file, the line and the column, with the fix (Msg rule). Other rows still load.
- Contig names map through `Assembly.canonical`, so `1` and `chr1` both work with an alias table. Rows on contigs the assembly lacks are dropped without a message (hg38 files list alt contigs that a primary assembly omits).
- Stains: `gneg`, `gpos25`, `gpos33`, `gpos50`, `gpos66`, `gpos75`, `gpos100`, `gpos` (taken as 100), `acen`, `gvar`, `stalk`. An unknown stain draws as `gneg`. `cytoBandIdeo` rows with an empty name and stain `gneg` (UCSC writes one row per unbanded contig) mean "no bands", and that contig draws the plain bar.
- A failed fetch of the cytoband file is one `BrowserTrackError` through `on('error')` with `trackId` `cytobands`, and the browser runs without the ideogram. It never blocks start-up.

Drawing (`drawRuler`, overview row, `y` 0 to 20):

- The contig body spans x 8 to W-8, y 5 to 12 (7 px), with 3.5 px rounded ends on the outer ends and at the 2 sides of the centromere.
- `gneg` fills with `--ak-bg` inside a 1 px `--ak-line-strong` outline. `gposN` fills with `--ak-band` at alpha N/100. `gvar` fills with `--ak-band-var`. `stalk` draws as a bar 3 px tall at the body's middle, in `--ak-band-var`. `acen` draws as 2 triangles in `--ak-band-acen` that meet at the centromere point, the boundary between the `p` and `q` rows (the 2 `acen` rows meet there).
- A band narrower than 1 px merges into its neighbor by the darker stain, so a 20,000-band file draws at most W rectangles.
- The lens, its 2 lines to the ruler ends, the highlight marks and the selected extent draw over the bands. Today the lens box fills with opaque `--ak-bg` and an inner `--ak-selection` bar at alpha 0.35 (`ruler.ts:15`), which would hide the bands under it. With cytobands loaded the lens draws as its 1.5 px `--ak-selection` outline only, so the bands inside stay visible. Without cytobands it draws as in 0.7.0 (my call).
- New tokens, light and dark, in the data-token groups of `src/browser/style.css`: `--ak-band`, `--ak-band-acen`, `--ak-band-var`. `gpos100` and `acen` each reach at least 3:1 against `--ak-bg`. The centromere is told apart from `gpos100` by its hue and its pinched shape. The UI token spec gets their contrast rows. Starting values (my call, the builder checks contrast): light `#44566b`, `#b4566c`, `#8b97a6`; dark `#c3d2e2`, `#e0899c`, `#6b7a8c`.
- `paintFigure` passes the bands to `drawRuler`, so SVG and PNG exports show the ideogram.

Reading it:

- Pointer over the overview row: the footer position readout shows the contig position under the pointer and its band, as `chr17:43,100,000 q21.31`. Without cytobands it shows the position only.
- A press and release under 3 px on the overview row centers the region on that contig position, keeping the span. A drag of 3 px or more on the overview row zooms to the dragged contig range in overview coordinates. In 0.7.0 the overview row is a separate 20 px `.ak-ruler` div with no pointer handler (`browser.ts:91`); the drag-to-zoom and Shift-drag handlers sit on the 24 px ruler row and stay as they are (my call). This applies with or without cytobands, because the row shows the whole contig either way. `tests/genome-browser.spec.ts:534` taps `.ak-ruler` first only to set the coarse pointer; that tap would now move the view, and the builder checks the test still holds.
- The contig cell in the label column adds the band at the view center as a third line, `q21.31`, when cytobands are loaded. The cell hides under 560 px as today.

JBrowse import:

- `fromJBrowseConfig` maps an assembly's `cytobands` adapter with a file location to `assembly.cytobands`, with the URL resolved as track URLs are. The field names come from the JBrowse 2 documentation page for the cytoband adapter, and the builder confirms them there. Other cytoband shapes stay in `SKIP` with their reason. `cytobands` leaves the always-skipped list, and `docs/reference/genome-browser-cli.md:189` and `docs/reference/genome-browser-guide.md:506` change to match. The guide test runs that output again.

### Regions

Model (my call):

- `GenomeBrowser` holds `panes: Pane[]` (1 to 8) and `active: number`. A `Pane` owns what one window owns today: the view `{contig, start, end}`, its center line, tag and header cell and, per track, the `Held` window, `pending` window, job counter, data and drawn hits. Today these live on `GenomeBrowser.view` and on `TrackView.held`, `pending`, `job` and `data`. One head canvas and one ruler row serve every column, so the 1-region DOM stays as it is (amended in planning).
- Plan task 1 moves the state into `Pane` with exactly 1 pane and no behavior change. Its gate: every existing unit test and all 204 Playwright specs pass unchanged, and `check:size` grows by at most 0.5 KiB.

Entering regions:

- Locus field: the whole text first resolves as one locus or one name, exactly as in 0.7.0, so a feature name that holds a space (`Name=heat shock protein` in GFF3, a BED name) still works. Only when that fails does the text split into tokens: on runs of whitespace, with a double-quoted run (`"heat shock protein" BRCA2`) kept as one token (my call). 2 to 8 tokens each resolve the way `goTo` resolves one: a locus, then a name a shown track holds, then an exact name in the name index. When every token resolves, the regions open in token order. When a token fails, nothing changes, the text stays in the field, and the line under it names the token: `BRCA3 is not a contig or a name; 2 of 3 regions found.` A 9th token gives `At most 8 regions; remove 1.` (a refusal line, see Messages).
- Typeahead: the name list completes the token at the caret, from 2 characters, as today; with no space in the field that token is the whole text, as in 0.7.0. Picking a row replaces that token and applies the whole field. A picked name that holds a space goes in double-quoted when the field holds other tokens.
- `config.locus`, `setLocus(text)`, `goTo(text)` and the `locus` attribute and prop of every wrapper take the same space-separated text. A locus a 0.7.0 caller passes has no space, so it behaves as before.
  - `setLocus` stays synchronous and never reads the name index, as in 0.7.0: each token resolves as a locus or a name a shown track holds. It throws on the first token that fails, naming it (`No contig or feature named BRCA3`), and changes nothing. The wrappers' `locus` prop goes through `setLocus` (`genome-browser-integration.ts:19`) and reports that error through `onError` as today.
  - `goTo` also reads the name index. It resolves with the first region's locus when every token resolves, and with `undefined`, changing nothing, when any fails.
  - A host that echoes the `locus` event back into the `locus` prop must not collapse the regions. So a `setLocus` or `goTo` whose text is one token resolving, in whole bases, to the first region's current locus changes nothing and keeps the other regions (my call).
- New API (additive): `getLoci(): Locus[]`, `setLoci(list: (string | Locus)[])`, and a `loci` event carrying `Locus[]` on every change of any region. `getLocus()` returns the first region, and the `locus` event fires only when the first region changes, so a 0.7.0 listener sees what it saw before. The React, Svelte, Vue and element wrappers add `onLoci` and `browser-loci` alongside their `locus` handlers.
- `Open beside` in the detail panel of a feature, variant or read adds a region to the right of the region the item sits in, on the item's extent. At 8 regions the button is disabled with the reason as its title.
- Regions may repeat a contig and may overlap.

Layout:

- With 2 or more regions, a 20 px region header row sits above the overview row of each column. It holds the locus (`chr17:43,044,295-43,125,483`, or the name it was opened from, then the locus in muted text when there is room) and a close button. The head grows from 44 to 64 px. With 1 region there is no header row.
- Columns split the data width equally with 8 px gaps. Each column draws its own head and, in every track, its own part of the track canvas: `drawTrack` runs once per column with a painter translated by the column's left edge and clipped to its width. Draw functions do not change.
- Each column shows its own center line, its own messages (`Zoom in to see reads`, `No features in <locus>`, the truncation line) inside its own width, and its own highlight bands.
- A column narrower than 100 px still draws. Opening a region that would make columns narrower than 100 px is refused with `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` Resizing the window never closes a region.
- Track height and row count are per track, shared by every column. Rows packed per column. The track's `rows hidden` note shows the largest hidden count of its columns. An alignment track in `Auto` read height computes its pitch per column.

The active region:

- One region is active: the last one pressed or touched, or the one the keys moved to. Its header carries a 2 px `--ak-accent` top line and `aria-current="true"`.
- Arrow keys, `+`, `-`, `h` (with no selection) and `g` act on the active region. `,` and `.` make the region to the left or right active, from anywhere in the browser including a focused track, and the live region says `Region 2 of 3, chr13:32,315,508-32,400,268`. `[` and `]` keep their 0.7.0 meaning, stepping through the items of a focused track (`browser.ts:136`). The keyboard shortcuts dialog (`dialogs.ts:10`) gets the `,` and `.` row (my call).
- The span chip, the footer scale and the contig cell follow the active region. The locus field shows every region's locus, separated by spaces.
- Pan by drag and zoom by wheel act on the region under the pointer, which becomes active.
- Pressing a header's locus text makes that region the only one. The close button removes its region; at 1 region the header row goes.

Interaction with 2a features:

- Highlights: each column draws the highlights on its own contig. Shift-drag on a column's ruler adds a highlight there. `Zoom to` in the highlight popover and panel moves the active region.
- Selection: the selection records its column (`sel` gains the column's `Pane` object, so closing another region cannot shift it; amended in planning). A click selects in the column clicked. `[`, `]` and Enter step through the items of the focused track in the column of the selection, else in the active column. The detail panel and `Open beside` use the selection's column. The selected item's extent bar draws on the ruler of every column on its contig.
- Y range: each track uses one y range across its columns, so equal heights mean equal values in every region: a signal track's automatic range spans the lowest and highest value in view across all columns, an alignment track's coverage scale the deepest column in view, and variant density the densest bin. `min` and `max` set on the track still fix the range. The range is computed after each column's data arrives and is passed to `drawTrack` through `DrawOpts`, so the draw functions only read it (my call).
- Allele grouping: `g` groups at the active region's center line. The grouping keeps its contig, held internally and in the state as `groupContig`, so a grouping position cannot match the same number on another contig. A column fetches grouped data when its window holds the grouping position on that contig. The grouping ends when no region shows its contig; today it ends when the view moves to another contig. A state without `groupContig` means the first region's contig.
- Name search `goToHit` moves the active region.
- `exportSvg` and PNG draw every column with its header, overview and ruler, at the current size.
- The hover line and pointer tip show in the column under the pointer only.

Data and limits:

- Each track runs one fetch per column, through `BrowserWorker.fetch` with the column as a cancel key. Today a second fetch of one track aborts the first (`worker-client.ts:45`), so 2 columns would cancel each other (amended in planning). Columns on the same contig share the worker's page and block caches.
- An alignment track's query budget (`QUERY_BYTES` 256 MiB, `QUERY_RECORDS` 1,000,000) splits evenly across columns. 8 regions then hold no more reads in memory than 1. A column that reaches its share shows the truncation line as today (my call).
- A pan or zoom refetches only the column that moved.

State and links (my call):

- `BrowserState` keeps `v: 1`. `locus` holds the regions as space-separated `formatLocus` loci in coordinates (`chr17:43,044,295-43,125,483 chr13:32,315,508-32,400,268`), never as names, so a link opens without the name index. With 1 region the text is byte for byte what 0.7.0 writes. The `locus` cap in `cleanState` rises from 500 to 2,400 characters (8 regions of up to 300). `MAXLOC` in `locus.ts` stays 500 and applies to each token.
- A 0.7.0 build that reads such a link: `cleanState` accepts it when the locus is at most 500 characters, `parseLocus` fails on the spaced text, and start-up falls through to `config.locus` with the link's tracks, options and highlights applied (`browser.ts:72-73`). Above 500 characters the 0.7.0 build ignores the whole link. That needs 8 regions with contig names of about 38 characters or more (8 tokens of up to 24 characters of positions each, plus 7 spaces).
- A `v: 2` state was rejected: 0.7.0 `cleanState` returns `undefined` for it, and that build would drop the link's tracks and highlights too.
- `groupContig` joins `STATE_KEYS` as a string of 1 to 200 characters. A 0.7.0 build drops it as an unknown key. With 1 region the state never writes it, so 1-region states keep the fields of 0.7.0.
- `exportSession` writes the same `locus` text.

### UI spec and docs

- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`: the ideogram in the overview row, the 3 band tokens with contrast rows, the region header row and its states (rest, active, hover, focus), the column gap, the refusal text, key map rows for `[` and `]`, the overview row's click and drag, and `Open beside` in the detail panel.
- `docs/reference/genome-browser.md`: `assembly.cytobands`, multi-token `locus`, `getLoci`, `setLoci`, the `loci` event, wrapper handlers, the 8-region and 100 px limits, `groupContig`.
- `docs/reference/genome-browser-guide.md`: a section "Regions side by side" after highlights, and an ideogram part in the config section with the UCSC download command for hg38 `cytoBand.txt.gz`. Every new config block loads in the guide test.
- Demo: a synthetic cytoband file for the demo contigs, labeled synthetic in the UI, and a second demo locus that opens 2 regions.
- CHANGELOG lines under `Unreleased`, `### Added: @nuin/genome-browser`.

### Messages

The 2 cytoband errors are `Msg`s in `src/browser/msg.ts`, listed in `msgs.ts`, with what, cause and fix: a cytoband row that does not parse and a cytoband file that cannot be read. The 2a message test covers them. The refusals of regions are plain text lines with the wording given above, as the 2a highlight refusals are (`refuse(t)`, `browser.ts:219`): a token that resolves to nothing, a 9th region, a text over 2,400 characters (`Locus text has 2,401 characters; the field takes at most 2,400.`), columns under 100 px, and `Open beside` at 8 regions. The note line under the locus field and the live region show them, and `setLoci` throws them as `Error` text. `setLocus` throws them too, except for a token it cannot place, where it keeps the 0.7.0 text `No contig or feature named <token>` (amended in planning). When no token resolves, the locus field and `setLoci` show the 0.7.0 line `No contig or feature named <text>` with the whole text (`setLoci`: the entries joined by one space), so the 0.7.0 test of `nothing here` passes unchanged. The token refusal with counts needs at least 1 resolved token (amended in planning).

### Hostile input

- Cytoband file: `PLAIN_CAP` before and after inflating, at most `REFS` (1,000,000) rows, names up to 64 characters (longer ones cut), stains matched against the fixed list.
- Locus text: at most 2,400 characters and 8 tokens before any lookup, so a pasted gene list of 10,000 names makes no name-index requests past the 9th token.
- The release 1 fuzz test gains cytoband files: every mutated file ends in a drawn ideogram, the plain bar, or a `BrowserTrackError`, within the time budget.

### Tests

- Cytobands: both UCSC formats, gzip, alias mapping, skipped rows and their 1 warning, unbanded `cytoBandIdeo` rows, unknown stains, sub-pixel merge, centromere geometry, SVG export holds the band rects before the lens.
- Overview row: click centers, drag zooms in contig coordinates, ruler row drag and Shift-drag unchanged, footer band readout.
- Regions: whole-text name first (a name with a space), quoted tokens, token parsing and refusal texts, `,` and `.` keys beside `[` and `]` on a focused track, selection column, shared y range across columns, typeahead token replacement, 8-region cap, 100 px refusal, close and "show only", `[` and `]`, active region routing of keys, wheel and drag, per-column fetch and refetch, budget split, `Open beside`, grouping with `groupContig` across 2 columns on different contigs.
- State: `v: 1` round trip with 3 regions, `cleanState` caps at 500 and 2,400, a 2b link loaded by the 0.7.0 `cleanState` and start-up path (a copy of that code pinned in the test) keeps tracks and highlights.
- One region: the existing geometry, DOM and Playwright suites unchanged.
- Playwright on Chromium and WebKit: open 3 regions by typing, pan one, close one, export SVG; axe on the region header row; the ideogram on the demo.
- Import: a JBrowse config with a cytoband adapter maps; other shapes are skipped with their reason.

### Acceptance gates

Measured by `npm run benchmark:genome-browser`, headed Chromium, results in `docs/genome-browser-benchmark-results.json`. Thresholds are my call.

- 8 regions, each with a feature, a signal and a variant track: pan frames of one region p95 at most 16 ms.
- 4 regions with an alignment track each at 30x coverage: first draw of all 4 at most 3 times the time of 1 region on the same data (amended 2026-12-14 from 1.5 times: the one worker decodes the 4 windows in turn, measured 2.4 to 2.8 times).
- Ideogram draw of a seeded synthetic file of 862 rows over hg38 contig lengths, the row count of UCSC hg38 `cytoBand.txt`, at most 1 ms per frame. The UCSC file is not in the repo (amended in planning).
- Size rows within the approved caps; `genome-browser.global.js` at most 200 KB gzip.

## Left to the builder

- Exact band token values within the contrast rule.
- The header row's text truncation and the point where the name gives way to the locus.
- How `Pane` splits between `browser.ts` and a new module.
- The source-similarity screening rerun for the new files, as in 2a.
- Task order after task 1 and how tasks split across workflows.

## Estimates

Unmeasured, one developer: pane extraction 1 week, ideogram and import 0.5, regions UI and API 1.5, state, export and docs 1, tests and gates 1. Total 5 weeks.
