# Genome browser release 3f: breakpoint split view and read links

## Intent

Release 3f opens the far end of a structural variant in a new region column beside the current one. Today `Open beside` opens the item's own extent (`src/browser/browser.ts:942-947`). The detail `Mate` row moves the detail's region to the mate (`src/browser/detail.ts:120`, hook `jump` at `browser.ts:908`). After 3f, an `Open mate` button opens a window on the mate as a region of its own, up to 8 regions (`PANES_MAX`, `src/browser/pane.ts:10`).

3f also draws links across region columns. Today a 3d arc end whose far end sits in another column draws a stub with a mate label (`src/browser/draw/arcs.ts:53`, :56-60). 3f joins the 2 stubs of one key with one curve. An alignment track draws a line from a read to its mate or to an SA:Z segment of the same read. It draws one only when that target lies in another open column.

The overview owner table gives 3f the cross-pane link pass after the column loop (overview:71). The loop is `src/browser/track-view.ts:273-277`, and only `setHidden` runs after it (:278).

A builder writes the plan from this page alone. The recon of 2026-12-26 holds the measurements (`recon-3f.md` and its reports, in the session scratch folder `r3f/`, on no branch). Every figure the plan needs is written here.

Cites:

- overview:line is `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md`.
- UI spec:line is `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`.
- 3d spec:line is `docs/superpowers/specs/2026-12-23-genome-browser-r3d-sv-arcs-design.md`.
- The 3e spec is the 3e design on branch `docs/genome-browser-r3e-design` (PR #72, merged at `0a9c742`). Its code lines date from `1355a65`, and this page lifts no code line from it.
- Code lines here are at `fb91ba6`, the 3e head (PR #73, merged at `1f216c6`). Master matches it in `src`, `scripts`, `packages` and `tests`.
- "Proto path" is a file on branch `scratch/r3f-proto` (worktree `alignment-kit-r3f-proto`, head `0e72410`). The branch holds 5 commits and was never pushed.
- "Pick N" is recon pick N of `recon-3f.md`. The overview's own pick is called "overview pick 3".

## Decisions (user)

- 2026-12-16: nothing leaves the browser. No server, no remote lookup, no telemetry.
- 2026-12-17: "do this list, ultracode". All 6 features of release 3 get built through multi-agent workflows.
- 2026-12-17: "picks are fine" approves the ranked picks of the release 3 recon. Overview pick 3 binds 3f: no new track type. The split view and the links are behavior of `variant` and `alignment` tracks.
- 2026-12-17, accepted by reference from the overview appendix (overview:191): "A split-view pane opens at 1 kb, widened to cover CIPOS or CIEND plus 100 bp. Links draw only in the track that holds the data. Read links draw for every read whose target is in another open pane, capped, and are on by default with 2 or more panes." Review can reopen each sentence. Its readings (which interval, the cap value, the cap order) are picks 4 and 5 below.
- 2026-12-17, the owner table (overview:71): 3f owns the cross-pane link pass after the column loop. 3d owns the SV fields and the variant row model that 3f reuses (overview:69).
- 2026-12-23, the 3d answers (overview:175, :178): no further entry lever is approved in advance. The maintainer picks one when a measured release passes 94,208. Lazy chunks get one size row each, matched by glob, without a cap.
- 2026-12-25, 3e answers 2 and 3 (3e spec, "Answered by the maintainer", items 2 and 3). Answer 2: the worker cap stays 41,984, with a report line at 40,960. 3g keeps `cram.js` out of the worker row. Answer 3: the entry lever is decided at the measured 3e head, before 3f starts.
- 2026-12-26: "next phase ultracode" after the recon. Read as the go to write this spec. It answered no pick and no question.
- 2026-12-26: "picks are fine, merged", the reply to the draft report. It takes the pick of all 9 maintainer questions: full minify in a prep PR (1), picks 2 to 7 as written, the existing clones (8, a) and a stop on a perf gate that still fails after its fallback (9, a). Each is marked "(answer N)".
- 2026-12-30, "yes, ultracode": this spec is approved, with its 26 calls to read before approving as written. Its plan follows the prep PR and recounts the byte figures from that PR's measured rows.

Every other choice below carries "(my call)" or "(answer N)". Maintainer questions, at the end, keeps the options and figures as the record.

## Goals

- `Open mate` works from the detail of a BND with a mate, a DEL, DUP or INV with 2 ends, or a BEDPE row. One click opens the far end as a new region right of the detail's region.
- The new region is 1,000 bp centered on the far end, widened to cover its CIPOS or CIEND plus 100 bp (overview:191; answer 5).
- When the 2 ends of one `endsOf` key sit in view in 2 columns, one curve joins them in place of 2 stubs and 2 labels.
- A join also forms when the far column holds no copy of the record (answer 2). That covers an indexed BEDPE, a BND file with one line per event, and a column above 5,000 records.
- An alignment track draws a line from a read to its mate or SA segment in another open column. At most 500 draw per track. They are on by default with 2 or more regions (overview:191; answer 4).
- The `arcs8` gate passes at the branch head. Pan p95 stays at or under the gate limit in 3 cases. The cases are 500 joins at 8 regions, and 500 read links at 2 and at 8 regions. The limit is 16 ms on the 120 Hz benchmark display.
- No read name, sample name or variant ID enters the hash, the share link, the session file or an event. A mate region's locus enters them as every region's locus does today.
- The live region and the status line may name a variant ID, as the `]` and `[` text does today (`browser.ts:698`). They never name a read.
- With 1 region open, every track draws, fetches and saves state as at `fb91ba6`. The track menu holds the same rows.

## Non-goals

- A stacked split view with synced scroll (JBrowse 2 `BreakpointSplitView` and `linkViews`), a launch dialog, or a window option (my call).
- More than one mate per record. The reader parses the first ALT only (`src/formats/vcf.ts:64`, :67), so one mate opens.
- CHR2, `<TRA>`, `MATEID` lookup and `EVENT` grouping (call 12; 3d spec:54-55).
- Assembly aliases in link matching. Contigs compare by `normContig` only, as 3d does (3d spec:58).
- Multi-hop chains, read clouds and read arcs inside one column (my call).
- Hits, a readout or keyboard reach for read links (my call).
- A new track type (overview pick 3), a new token (call 1), a new lazy chunk (my call; answer 1).
- Any edit under `src/genome/`, which `@nuin/genome-canvas` also bundles (my call).
- Edits to older specs under `docs/superpowers/` other than the UI spec (my call).

## Anti-goals

- A new fetch target. The mate column fetches the tracks already shown, from the URLs and `File`s the caller passed.
- A color, label, order or threshold that means more than a class or a position. No mark calls a read or an SV pathogenic, passed, failed or reportable.
- Opening igv.js, JBrowse, `@gmod`, htslib, htscodecs, bcftools, samtools or pysam source. Allowed: SAMv1, SAMtags, VCF 4.3 and 4.4, the bedtools BEDPE page and the JBrowse 2 public docs pages. samtools, bcftools, bgzip and tabix may run on fixtures.
- Read names in any channel. They match rows in memory and go nowhere else.
- A change at 1 region: the same DOM, pixels, events and state.

## Constraints

Rows in `packages/genome-browser/size-budget.json`, gzip level 9 of the static closure (`sizeRows`, `scripts/package-tools.mjs:31-44`), Node 22.14.0:

| Row | `fb91ba6` | Row limit | Proto `0e72410` | Full minify at `fb91ba6` | Full minify plus proto | Cap |
|---|---:|---:|---:|---:|---:|---:|
| `index.js` | 88,990 | 89,088 | 91,135 | 84,386 | 86,535 | 95,232 |
| `react.js` | 90,055 | 90,112 | 92,205 | 85,357 | 87,503 | 95,232 |
| `svelte.js` | 89,858 | 90,112 | 92,006 | 85,131 | 87,278 | 95,232 |
| `vue.js` | 90,200 | 91,136 | 92,349 | 85,454 | 87,601 | 95,232 |
| `element.js` | 90,372 | 91,136 | 92,521 | 85,640 | 87,786 | 95,232 |
| `browser-worker.js` | 39,032 | 39,936 | 39,226 | 37,127 | 37,325 | 41,984 |
| `formats.js` | 23,741 | 24,576 | 23,741 | 22,714 | 22,714 | none |
| `jbrowse.js` | 7,253 | 8,192 | 7,253 | 7,099 | 7,099 | none |
| `cli.js` | 30,247 | 30,720 | 30,248 | 30,247 | 30,248 | none |
| `genome-browser.global.js` | 163,783 | 204,800 | 166,468 | 163,783 | 166,468 | 204,800 |
| `style.css` | 6,639 | 14,336 | 6,639 | 6,639 | 6,639 | 14,336 |
| `selector-*.js` | 5,303 | 6,144 | 5,303 | 5,094 | 5,096 | none |
| `menu-*.js` | 5,507 | 6,144 | 5,534 | 5,242 | 5,266 | none |
| `dialogs-*.js` | 4,065 | 4,096 | 4,067 | 3,866 | 3,865 | none |
| `detail-*.js` | 3,951 | 4,096 | 4,015 | 3,738 | 3,806 | none |
| `host-*.js` | 15,634 | 16,384 | 15,839 | 15,070 | 15,252 | none |

Sources: `base-rows.json`, `proto-rows-4.json`, `lever2-minify.json` and `lever2-minify-proto.json` of the recon. 3 builds in 3 worktrees agree on all 16 proto rows.

- Measure with `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`. The default `node` here is 26.15.0 and compresses smaller.
- The prep PR merges first (answer 1). It applies full minify under its own spec: `{minify:true}` in place of the `ws` options at `scripts/build-packages.mjs:64`. The 3f plan recounts every byte figure on this page from the prep PR's measured rows.
- Stop rules: an entry above 95,232 stops the build. A worker above 41,984 stops it (3e answer 2).
- Report lines: an entry above 94,208 goes to the maintainer for a lever, and the build goes on. A worker above 40,960 goes to the maintainer the same way.
- Only the maintainer raises a cap. Rows under a cap rise to the next KiB above the measured size (my call, as in 3d and 3e).
- Measure the closure after every commit that adds an import under `src/browser/`. In the lever builds, one static import of `joins` from `draw/arcs.ts` kept a lazy module in the entry. That import cost 1,353 bytes where the lever should have saved 440 (recon section 2.1).
- 3f adds no lazy chunk, so the glob rows move only by the code 3f adds to them. Under full minify with the prototype (answer 1), `dialogs-*.js` has 231 bytes left and `detail-*.js` 290.
- With no lever, H at 3f sits 46 bytes under the cap. This page adds 3 Msgs and a note beyond the recon list. The top of its bottom-up guess then passes the cap with no lever (Estimates).
- Branch `feat/genome-browser-r3f` from master after the prep PR merges (my call). #72 and #73 merged on 2026-12-27. One PR for the release (overview:50).
- Sonnet implements and reviews each task; Opus reviews the whole branch. Each Workflow run holds at most 8 concurrent agents and 40 in total.
- No version bump. Changelog lines go under `## Unreleased` (`CHANGELOG.md:29`).
- The similarity screen of the new SA parser runs on the existing clones, which are deleted after 3f's final review (answer 8).

## Approaches

The recon built 5 commits on `fb91ba6`: `6869395` Open mate, `5e4d46f` its 3 Msgs, `050037f` joins, `62fec8b` read mate links, `0e72410` SA links. `git diff fb91ba6..0e72410` in the proto worktree shows +149 and -29 source lines.

| Id | What | Entry bytes | `arcs8` gate | What the user sees |
|---|---|---|---|---|
| A | The prototype as built, plus docs, tests and UI spec rows | 2,149 measured, plus 100 to 300 (guess) | Fails in 5 of 6 runs, 16.6 to 16.7 ms against 16 | No join for an indexed BEDPE or a one-line BND. SA lines end on the first read at that position. The first 500 links in layout order, no note. No read links in the figure |
| B | A with these fixes: join fallback; a per-data candidate list in place of the per-frame scan; cap order and note; SA and mate rows found by name; window per overview:191; a refusal when the mate is in view; read links in the export; `parseSa` only while links are on | 2,149 plus 1,240 to 3,090 (guess, recon section 1.3) | Passes if the list keeps the scan near 0.02 ms when nothing crosses (guess) | Joins for every source with a far end in view. Breakpoint links draw first. The figure matches the screen |
| C | B with `mateLinks` in the `alignment-draw` chunk and `joins` in the `arcs` chunk, through `need()` | B minus 820 or minus 2,199, measured with the prototype | As B | As B, plus links draw one chunk late and an early export omits them |

- A fails a gate the release must pass. Its SA line names the wrong read at depth.
- C pays only with a lazy draw lever. Under full minify (answer 1) it saves nothing.
- The design is B (answers 2 to 7), with C's placement (my call). `mateLinks` is one function behind one import. So the alignment lever (O4) can follow at 3h with no glue (recon section 3).

The prototype's per-frame `joins()` scan walks every record of every column. It builds a `Map` by key string and allocates a tuple per entry. It costs 0.6 to 1.0 ms per frame on 8 columns of about 1,050 records. The `arcs8` draw p95 then moves from 6.8 to 7.5 ms up to 7.6 to 8.7 ms. That passes the 8.3 ms vsync, and pan p95 steps to 16.7 ms. With the scan switched off it reads 9.7 to 10.3 ms (recon `report-perf.md` section 1).

## Design

Names, files and signatures below are mine (my call) unless a pick or a call names them. 3g and 3h may extend them in their own specs.

### Config and API shapes

- `TrackConfig.mateLinks?: boolean`, for alignment tracks. Unset means on. The menu writes `mateLinks: false` or deletes the key, as for `quality` (call 6).
- `checkConfig` rejects a non-boolean through `badKey` (`src/browser/msg.ts:17`), as for `quality` and `pairs` (proto `src/browser/config.ts:197`). `TrackView` drops a non-boolean, as for `pairs` (proto `track-view.ts:127`).
- `mateLinks` stays out of `DRAWN` (`browser.ts:54`), so a toggle refetches (call 7). The fetch then carries the option that gates `parseSa`.
- `GenomeBrowser.openMate(): void` opens the far end of the variant whose detail is open. On a refusal it changes nothing and throws an `Error` whose message is `line(msg)` of a 3-part `Msg` (Messages). With no detail open it throws `splitNone` (call 4).
- No wrapper change. `<msa-browser>` hands out its `GenomeBrowser` (`src/genome-browser-element.ts:24`), and the React wrapper passes it to `onReady` (`src/genome-browser-react.tsx:7`).
- `Drawn.rg?: {rt: number; pitch: number; px: number; fit: number}`: the row geometry of an alignment column. `drawAlignment` sets it only where reads draw (proto `draw/alignment.ts:131`, inside the branch that opens at `draw/alignment.ts:128`).
- `DrawOpts.links?: Set<string>`: the keys that join in this frame. `drawArcs` skips them before the arc and stub branches and keeps their class for the legend (proto `draw/arcs.ts:52`).
- `AlignmentData.sa?: SaLinks`, with `SaLinks = {read: Uint32Array; ctg: Uint16Array; pos: Int32Array; names: string[]; cut?: true}` (proto `src/browser/data/sa.ts`, plus `cut`).
- `Figure.active?: number`, the index of the active region, so the figure keeps the screen's cap order (answer 7). `Figure` and `figure()` carry no active region today (`src/browser/export.ts:15`, `browser.ts:1124`).

### Opening the mate

Which end opens (my call):

- BND with a mate: the mate foot `b` of `endsOf` (`src/browser/data/arcs.ts:19`).
- BEDPE row: the other anchor, `anchors[1 - i]` (`data/arcs.ts:18`).
- DEL, DUP or INV: the end outside the detail region's view. When both ends lie outside it, END opens. The prototype always opened END. A record selected at its END side then hit the refusal of pick 6 and never opened its start.
- After the `Mate` row jump, the detail's region shows the mate (`browser.ts:908`). A BND or BEDPE far end then lies in that view, so refusal 5 names the detail's own region.

Window (answer 5):

- Center: the end's position, 1-based, clamped at 1. `endsOf` clamps a telomere mate at 0 (`data/arcs.ts:19`), and VCF 4.4 places telomeres at 0 and N+1.
- Uncertainty `u`: for a breakend, the record's CIPOS (`sv.ci`). For the END of a DEL, DUP or INV, CIEND (`sv.ce`); for its POS end, CIPOS. For BEDPE, half the anchor length, rounded up.
- Half width: `max(500, max(|u[0]|, |u[1]|) + 100)`. The locus runs from `max(1, at - half + 1)` to `at + half`. `clampView` trims the end at the contig length.
- VCF 4.4 section 5.4.8 puts each breakend's uncertainty in its own CIPOS. The window uses this end's CIPOS as a proxy for the mate's. Question 5 option c names the mate line's own CIPOS.

Refusals, in check order (my call). Each refusal leaves the regions as they were:

1. No variant detail open: `splitNone` (call 4).
2. 8 regions open: `splitFull`. The button is disabled then, so only `openMate()` reaches it.
3. No far end: `splitSingle`, naming the ID, else `contig:pos`. The button is hidden then.
4. A mate contig the assembly lacks: `splitContig`. `asm.canonical` (`src/browser/assembly.ts:55`) returns undefined for it. That includes a `<ctg>` mate, since `MATE` keeps the angle brackets (`vcf.ts:31`).
5. The far end lies in the view of an open region on the same canonical contig: `splitShown`, naming that region (answer 6). A short DEL whose 2 ends share one view takes this path.
6. A view under `need(n)` px: `splitNarrow`, with the figures of `narrowText` (`browser.ts:86`).
7. A locus text past 2,400 characters: `splitLong`, with the figures of `longText` (`browser.ts:84`).

- Overview:156 makes every refusal a user sees a `Msg`. So `Open mate` takes 2 new Msgs for refusals 6 and 7 (my call).
- `Open beside` keeps `narrowText` and `longText` as plain strings. Its messages and their tests stay as at `fb91ba6`.
- Placement: right of the detail's region through `keep(ps)` (`browser.ts:401`), as `beside()` does (`browser.ts:946`). The active region stays. `Pane.name` stays unset, so the header shows the locus.
- After a success the detail panel stays open on the same record, and the selection stays. `setPanes` clears them only when their region closes (`browser.ts:391-392`).
- Focus stays on `Open mate`. `keep()` moves focus to the root only when the focused control left the page (`browser.ts:401-404`). The new region takes no focus.
- The record comes from the detail reply, kept in a private field when the reply is a variant (proto `browser.ts:969`).
- Success writes the live region: `Opened region <i> of <n>, <locus>, the mate of <name>.` (my call).
- Measured on the prototype: the call takes 0.8 to 1.7 ms. From the call to both columns drawn, cold cache: 86, 173 and 90 ms (recon `report-perf.md` section 3).

### Data flow

- Worker side: `readData` (`src/browser/host.ts:66-71`) adds `sa` when `j.share > 1` and `j.options.mateLinks !== false`. The SA parse in the host is answer 3; the share test is my call.
- The fetch carries `share` at 2 or more regions (`browser.ts:515`). `setPanes` reloads alignment tracks on every region change through `stale()` (`browser.ts:398`). So the parse follows the region count.
- `parseSa` keeps rname and pos, made 0-based. It drops strand, CIGAR, MAPQ and NM (SAMtags section 1.1: `SA:Z:(rname,pos,strand,CIGAR,mapQ,NM;)+`, pos 1-based).
- It skips elements under 6 fields. It stops at `SA_MAX` 4,096 segments per window and sets `cut` (prototype value, unmeasured; proto `data/sa.ts:5-17`).
- The payload adds 10 bytes per segment plus a name table, only when a read carries SA. The arrays ride `transferList` (`src/browser-worker.js:24`).
- `ReadBatch` keeps `flag`, `mateRef`, `matePos` (0-based), `nameOff` and `names` (`src/formats/bam.ts:14`). Mate links need no worker change.
- `VariantData` does not change, unless the joins fallback below moves the index to the worker.
- Main thread: 2 indexes in `WeakMap`s, each built at the first pass that needs it. The joins index is keyed by the records array, beside `PRE` (`draw/arcs.ts:12`). The read-link index is keyed by the `AlignmentData`.

### Joins

Index per records array (answer 2, with the per-data candidate list):

- One entry per `pre()` entry (`draw/arcs.ts:13-17`) that has a far end `b`. It holds `a.at` and `b.at` in 2 `Float64Array`s, and 2 bits for whether each end lies on the column's contig.
- Built once per records array, with the contig of the column that first draws it. A records array comes from one fetch of one contig.

Joins follow the Arcs setting, as arcs do (`arcBand`, `browser.ts:70-73`; `drawArcs`, `draw/arcs.ts:25`):

- Off: no band, so no arc, no stub and no join.
- Auto: the band shows once a column holds breakends. Only BND and BEDPE keys join, as only they draw arcs (UI spec:611).
- On: DEL, DUP, INV, BND and BEDPE keys join.
- A track under 34 px draws no band, so no join (`BAND_H_MIN`, `data/arcs.ts:11`).
- A dense column (above 5,000 records) holds no records. It takes joins through source b only, while the track band is set.

Per frame, for a track with its arc band set (`o.band`, `browser.ts:462`) and 2 or more columns:

1. In each column, a half is an entry with exactly one end in that column's view. The test uses numbers only: no `Map`, no string and no allocation per entry.
2. No half in any column: no join, and the pass ends. The `arcs8` fixture sits here, since both ends of every key share one window.
3. Source a: halves of one key in 2 columns give a join with a record index at each end.
4. Source b, the fallback: a half whose other end lies in another column's view gives a join from the near end. It applies when that column holds no half of the key. The view test compares the normalized contig and the position.
5. A key with both ends in the view of one column draws no join. That column draws its arc.
6. At most 500 joins per track (`ARC_MAX`, `data/arcs.ts:11`). Halves of the active column come first, then columns left to right, then record order (my call).
7. The joins left out get their own note, counted once per key (call 8).

- Cost (guess, recon `report-fill-G4.md`): 0.02 ms when nothing crosses, 0.05 to 0.15 ms at 5,000 candidates. Budget 0.3 ms per frame (`report-perf.md` section 1, line 51).
- Fallback (`report-fill-G4.md:28`): if the list measures over 0.3 ms, the index moves to the worker in typed arrays. That costs 400 to 700 worker bytes (guess) and changes the `VariantData` message.
- `arcs8` is the gate of this fix. It passed once at 10.1 ms on a build that still scanned, since p95 steps by vsync. So 2 new gates expose the scan cost: the joins paint gate and the 1-in-10 crossing gate (Acceptance gates).
- Symbolic SVs reach the far column. `vcfSpan` (`src/genome/tabix.ts:71-75`) takes END, else SVLEN for DEL, DUP, INV and CNV. tabix 1.25 returned END-only and SVLEN-only records for windows holding only their END (recon `report-fill-G4.md`).

### Read links

Sources, per column `i` (answer 3):

- A laid-out read in a visible row (`row < fit`) whose span overlaps column `i`'s view (my call). The prototype took every laid-out read of the padded window, whose x can fall outside the column.
- Both columns must draw reads. A column in Coverage only, or past 1 Mb (`zoom`), has no `Drawn.rg`. It is then no source and no target (my call, as proto `draw/alignment.ts:258`).
- Mate link: the flag has 0x1 and lacks 0x8, 0x100, 0x400 and 0x800 (mask `0xd08`), and `mateRef >= 0`. The target is `names[mateRef]` at `matePos` (SAMv1 section 1.4, RNEXT and PNEXT).
- SA link: each segment of the read in `AlignmentData.sa`, for a read that lacks 0x100 (my call). The target is the segment's rname at its 0-based pos.
- A target counts when its normalized contig equals column `j`'s, `j != i`, and its position lies in `j`'s view.
- A target in column `i`'s own view draws no read link (my call). A pair inside one column is the job of `View as pairs` (`src/browser/draw/alignment.ts:141-145`). With pairs off, a same-column pair draws no line, as at `fb91ba6`.

Target row (answer 3):

- The read in column `j` whose start equals the target position and whose name equals the source read's name (`readName`, `src/browser/host-util.ts:46`). A mate also has its `matePos` equal to the source start, as `mateKey` checks (`browser.ts:838`).
- Names compare only inside the bucket of reads at that start. A name map would cost 20.5 ms at 242,400 names (recon `report-limits.md`, Node micro).
- No such row (filtered, downsampled, or in a hidden row): the line ends at the target position at the source row's height.

Each pair draws once (my call):

- A drawn link marks its target read in its column, and a marked read draws no link of its own.
- The prototype skipped a link toward a left column when it found the target row there, so each pair drew once. The active-first order below breaks that rule, so the mark replaces it.

Cap and order (answer 4): 500 per track, mate and SA links together (`LINK_MAX`, proto `draw/alignment.ts:253`):

1. links whose source sits in the active column;
2. cross-contig mate links, and SA links;
3. same-contig pairs without 0x2;
4. the rest.

Inside a rank, columns go left to right, then layout order. A note reports the rest: `<n> read links not drawn: 500 draw per track`. `<n>` counts each pair once, from the side that would draw it (my call).

Index (my call):

- Per `AlignmentData`, built at its first link pass: the candidate sources in 3 lists for ranks 2 to 4, each sorted by target contig and position.
- A frame binary-searches each other column's view in each list and stops at the cap. A frame then costs about the links drawn plus a few searches per column pair.
- Reason: the rank order and the count `<n>` need every candidate. Without the index the pass scans the reads up to 4 times per frame. 121,200 uncapped candidates cost 2.4 ms per frame in Node (recon `report-limits.md`).
- Build cost: one sort of about 30,300 reads per column at the default 30 kb window (`browser.ts:46`), once per arrival (guess: 1 to 3 ms). The first-draw rows record it.
- The builder may use a simpler structure if the 3 read-link gates and the read-link paint gate pass.

Measured on the prototype at the cap: 500 mate links add 1.2 to 1.4 ms of draw per frame on 2 columns and 0.8 to 0.9 ms on 8. Headed p95 read 9.0 to 9.7 ms. SA links were not measured.

### Drawing

- One function holds the cross-pane pass: `crossPass` in a new `src/browser/draw/links.ts` (my call). `TrackView.draw` calls it after the column loop (`track-view.ts:273-277`). `paintFigure` calls it after its column loop (`export.ts:59-67`).
- `links.ts` holds the only import of `mateLinks` (from `draw/alignment.ts`) and of `joins` and `drawJoins` (from `draw/arcs.ts`). Under a later O4 lever that one import moves behind `need()`.
- The canvas spans every column (`track-view.ts:272`), and `drawTrack` clips each column to its width (`src/browser/painter.ts:153`). The pass draws with the painter unshifted.
- Variant track order: the column loop (arcs, stubs, marks, genotype rows), then joins, then the selected join. Joins clip to the band, from y 0 to the band floor.
- A join is one quadratic from end x to end x across the gap, on the band floor. Its apex is `min(band - 6, 6 + 0.35 x dx)`, as an arc's is (`draw/arcs.ts:45`).
- A join takes the class color, 1.5 px, 3 px when selected and dash [4, 3] for IMPRECISE. Arcs draw the same way (`draw/arcs.ts:41`; `docs/reference/genome-browser.md:169`).
- A join takes its band from the same `variantRows(h, true)` call that `drawArcs` makes (`draw/arcs.ts:21`), so arcs and joins share one band.
- A join between non-adjacent columns rides over the middle columns' arcs (accepted, recon risk 14).
- Alignment track order: the column loop, then read links. Each link is one 1 px `p.line` (`painter.ts:21`) in `--ak-muted` (call 1). Mate links are solid; SA links use dash [3, 3] (call 2).
- A link leaves the source read's end facing the target column, at row center (prototype value, proto `draw/alignment.ts:271`). It ends at the target x, at the target row's center when found.

### Pointer readout and hits

- A join pushes a 12 px wide box at each end, from y 2 to the band floor (prototype value, proto `draw/arcs.ts:41`). Each box goes into that column's hits with `key` and `i`.
- `readArc` (`draw/arcs.ts:67-75`) and a click then work from either end.
- Source b: only the near end gets a box (my call). The far column holds no copy of the record. There `readArc` returns `[]` without `i` (`draw/arcs.ts:68`), and `click` finds no item for the key and returns (`browser.ts:738`).
- Join boxes push after the column loop. `lastHit` reads the list from its end (`painter.ts:49`), so a join end sits above the glyphs.
- Read links have no hits and no readout (my call). The read detail keeps its `Mate` row (`detail.ts:149`) and its tags, SA included (`detail.ts:152`).

### Legend

- Joins keep the arc class keys. A class drawn only as joins stays in the legend (proto `draw/arcs.ts:52`).
- Read links add 2 keys through the 3c label-and-color keys (`ColorKey`, `painter.ts:41`; owner table, overview:59). They are `mate link` with `mark: 'line'`, and `split read link` with a new `mark: 'dash'`. Each shows only when one of its kind drew in the frame (my call).
- Notes, plain text (overview:156), for caps that drop no data:
  - `<n> read links not drawn: 500 draw per track` (pick 4, call 9).
  - `<n> joins not drawn: 500 draw per track`, one count per key (call 8).
  - The arc note `<n> arcs not drawn: 500 draw per region, longest first` (`browser.ts:850`) keeps its text and its per-column count.
- The `SA_MAX` cut drops segments, so it is the Msg `saCut` in the truncation chip (Messages).

### Detail panel

- `Open mate` sits after `Open beside` in the header (proto `src/browser/detail.ts`). It shows when the record's `endsOf` gives a far end `b` (proto `detail.ts:118`, with the single-breakend case removed). It is hidden for single breakends, reads, features, coverage and junctions (call 3).
- At 8 regions it is disabled, with the title `Open mate is off at 8 regions, the most the browser shows.` `sync()` (`detail.ts:59`) sets it, and `setPanes` calls `sync()` (`browser.ts:394`).
- A click calls the hook `split`, which runs `openMate()` and passes a throw to `refuse` (`browser.ts:330`).
- The prototype added 64 bytes to `detail-*.js`.

### Track menu

- Alignment row: a check `Link reads across regions` after `Shade by base quality` (my call; the prototype said `Link mates across regions`, proto `menu.ts:97`). It covers mate and SA links. It sets `mateLinks: false` or deletes the key.
- The row shows only with 2 or more regions open (my call). The menu reads the region count when it opens. At 1 region the menu keeps the rows of `fb91ba6`, as the 1-region rule asks.
- So the 3 order pins stay unchanged: `tests/browser-junctions.test.ts:345`, `tests/browser-ui.test.ts:105` and `tests/docs-genome-browser-guide.test.ts:83`. The prototype showed the row at 1 region and failed the junctions pin in every run.
- A new test opens the menu at 2 regions and finds the row after `Shade by base quality`. UI spec:607 gains the row, marked "at 2 or more regions".
- The prototype added 27 bytes to `menu-*.js`.

### Keyboard and screen reader

- No new key (call 5). Enter on a focused track opens the detail of the current item (`browser.ts:219`), and Tab reaches `Open mate`.
- `,` and `.` move the active region (`browser.ts:214`). Their live text `Region <i> of <n>, <locus>` stays (`browser.ts:205`).
- `]` and `[`: the `say` line (`browser.ts:698`) gains `, linked to region <k>` when the current variant's key is in a join (my call).
- Open mate writes its success text (Opening the mate). A refusal writes the Msg line through `refuse`.
- The canvas stays `aria-hidden` (`track-view.ts:140`). Joins and links reach a screen reader through the legend keys and notes only.

### Tokens and contrast

No new token (call 1).

| Mark | Token | Light | Dark |
|---|---|---|---|
| Join, BND or BEDPE | `--ak-var-bnd` (UI spec:75) | 6.10 on bg | 12.92 on bg |
| Join, DEL | `--ak-var-del` | 3.42 on bg | 7.49 on bg |
| Join, DUP | `--ak-var-ins` | 8.22 on bg | 3.94 on bg |
| Join, INV | `--ak-var-sv` | 11.84 on bg | 3.82 on bg |
| Read link | `--ak-muted` (UI spec:16) | 5.48 on bg, 5.15 on panel | 7.71 on bg, 6.98 on panel |
| Read link on `--ak-read-fwd` | `--ak-muted` | 4.58 | 6.47 |
| Read link on `--ak-read-rev` | `--ak-muted` | 4.55 | 6.58 |
| Read link on `--ak-strand-rev` | `--ak-muted` | 3.68 | 4.92 |

- The read-body figures are python WCAG figures from UI spec hex values (recon `report-ui.md`). A new docs test recomputes them from `src/browser/style.css`. It covers all 20 bodies per theme of the read-body table (UI spec:115, :121).
- Rule (my call, as 3e for call classes): each link mark stands at 3:1 or more on bg, panel and the read bodies, in both themes.
- Rejected: `--ak-control-line` (2.68 on `--ak-read-rev` light) and `--ak-pair-other` (2.58).
- `--ak-accent` keeps the uses UI spec:20 lists: focus ring, primary button, checked box, links, selected segment. The prototype drew links in it.

### Messages

Each is a 3-part `Msg` in `src/browser/msg.ts`, listed in `msgs.ts` and sampled in `tests/messages.test.ts`. The first 3 come from proto `msg.ts:42-44`. Each fix has an instruction ending in a colon on line 1. A command or config line follows it (`tests/messages.test.ts:24`). The builder writes the final texts in that style.

- `splitFull(max)`: what `Open mate`; cause `8 regions are open, the most the browser shows`. Fix `Close a region, then open the mate again, or list the loci by hand:`, then a `locus:` line.
- `splitSingle(id)`: what `Open mate`; cause `<id> is a single breakend, which has no mate to open`. Fix `Select a record with a mate, or type the locus of its other side:`, then a `locus:` line.
- `splitContig(contig)`: what `Open mate`; cause `the mate lies on <contig>, which the assembly does not have`. Fix `Use the assembly the file was called on, or map the names with an alias table:`, then `assembly: { aliases: 'aliases.txt' }`.
- `splitShown(name, i, n, locus)` (new): what `Open mate`; cause `the mate of <name> lies in region <i> of <n>, <locus>`. Fix `Press , or . until region <i> is active, or list the loci by hand:`, then a `locus:` line.
- `splitNone()` (new): what `Open mate`; cause `no variant detail is open`. Fix `Click a structural variant or a BEDPE row first, or list both loci by hand:`, then a `locus:` line.
- `splitNarrow(n, w)` (new): what `Open mate`; cause `<n> regions need <need(n)> px and the view is <w> px wide`. Fix `Close a region, widen the view, or list fewer loci:`, then a `locus:` line.
- `splitLong(n, len)` (new): what `Open mate`; cause `<n> regions need <len> characters of locus text, and a link holds 2,400`. Fix `Close a region, or list fewer loci:`, then a `locus:` line.
- `saCut(locus)` (new): what `Split read links from <locus>`; cause `the window holds more than 4,096 SA segments, so later segments draw no link`. Fix `Zoom in, or narrow the reads window:`, then `visibilityWindow: 20000`.
- `saCut` shows in the column's truncation chip, as `modsCut` does (`browser.ts:494`, `track-view.ts:205-212`). When both cut one column, `modsCut` shows (my call).
- No Msg for the link cap or the join cap. Each drops no data and is a legend note.
- A Msg names a variant ID or a locus from the file in hand, never a read name. No refusal emits an `error` event. The button path writes the status line and the live region (`browser.ts:330`).

### Limits

| Limit | Value | Where | For 3f |
|---|---|---|---|
| `PANES_MAX` | 8 regions | `pane.ts:10` | `Open mate` disabled at 8 |
| Mate window | 1,000 bp, half width `max(500, u + 100)` | new, `data/arcs.ts` | pick 5 |
| `ARC_MAX` | 500 | `data/arcs.ts:11` | arcs per column; joins per track |
| `LINK_MAX` | 500 read links per track per frame | new, `draw/alignment.ts` | pick 4 |
| `SA_MAX` | 4,096 segments per window | new, `data/sa.ts` | `saCut` when hit (prototype value, unmeasured) |
| `DENSITY_ABOVE` | 5,000 records | `src/browser/data/features.ts:4` | a dense column joins through source b |
| `MAXTEXT` | 2,400 characters of locus text | `src/browser/locus.ts:39` | `splitLong` |
| `need(n)` | `100 n + 8 (n - 1)` px | `pane.ts:45` | `splitNarrow` |
| `SVG_CELLS` | 200,000 | `painter.ts:35`, counted at :118 | lines and curves do not count |
| Record budget | 1,000,000 per query, divided by `share` | `src/formats/limits.ts:2`, `host.ts:335` | 125,000 per column at 8 |

Worst cases (recon `report-limits.md`): 30,300 reads per column at the default window, so 242,400 at 8 columns. Read-link candidates: 30,300 pair links at 2 columns, 121,200 at 8. Arcs in view: 4,000 at 8 columns, so at most 2,000 cross-column joins before the cap.

### Session and leak channels

- `STATE_KEYS` (`src/browser/session.ts:9`, 34 keys) gains `mateLinks` after `quality`, and `BOOL` (:13) gains it (my call, as for `quality`; proto `session.ts:13`). The `gb` version stays 1.
- Open mate adds one locus token, about 30 characters, to `getState().locus` (`browser.ts:1090-1095`).
- Read names, sample names, SA text and variant IDs stay out of every saved or emitted channel. Read names live only in the batch and the row match.
- The live region and the status line may name a variant ID or a locus. They stay in the DOM, and `say` names `it.name` there today (`browser.ts:698`). The `Error` that `openMate()` throws goes to the caller's own code.

| Channel | Where | What 3f adds | Test |
|---|---|---|---|
| `gb` hash | written only under `hash: true` (`browser.ts:963`) | the mate locus token; `"mateLinks":false` when off | `browser-session.test.ts` |
| Share link and panel | `browser.ts:1149`; lists `src/browser/dialogs.ts:82` | same state; the Never list unchanged | `mask-exports-links.test.ts` |
| `stateText` and session file | `session.ts`; `exportSession` | same; `mateLinks:false` in the track options | `browser-session.test.ts` |
| `state` and `loci` events | `browser.ts` | the mate region's locus, as for any region | new privacy test |
| `error` events | `browser.ts` | none: refusals throw or write the status line | new privacy test |
| `select` event | `browser.ts` | none | new privacy test |
| Live region and status line | `browser.ts:330`, :698 | the success text and the refusal lines, with a variant ID or a locus | new privacy test: no read-name sentinel |
| Console | no `console.` call in `src/browser` | none | new privacy test (spies, zero calls) |
| Legend notes and truncation chip | `src/browser/footer.ts`; `track-view.ts:205-212` | the cap notes, counts only; `saCut` with a locus | none |
| PNG and SVG | `export.ts` | joins and read links as lines, no names | `figure-export.test.ts` |

- With `hash: true`, the mate locus of a patient's SV enters the share link once the user opens it. That is the rule for every region today (call 10). `hash` defaults to `false`.
- The Never list stays as it is. Exact-text pins sit in `tests/browser-genotypes-ui.test.ts`, `browser-tags.test.ts`, `browser-session.test.ts` and `docs-genome-browser.test.ts`.

### Export

- `paintFigure` calls `crossPass` after the column loop (`export.ts:59-67`), with each column's `Drawn.rg` from its `drawTrack` call (answer 7).
- The figure keeps the screen's cap and order through `Figure.active`. It draws no selected width.
- SVG: read links are `<line>` elements (`painter.ts:93`) and joins are curves. Neither counts against `SVG_CELLS`. 500 links add about 55 kB per track (guess).
- With `mateLinks: false`, the figure draws no read links.
- `exportSvg()` stays synchronous (`browser.ts:1131`).
- Reads in an SVG keep no cap, as today. An 8-column export at the default window is about 24 MB (guess). 3f leaves that rule alone.

### JBrowse import

No change (call 12):

- `LinearReadArcsDisplay`, `LinearReadCloudDisplay` and `readConnections` fall under the `displays` skip (`src/browser/jbrowse.ts:36`, set at :174).
- A `BreakpointSplitView` falls under `view` (:39, :214). Displayed regions fall under `sessionState` (:38, :217).
- `orderConfig` keeps keys missing from `ORD.trk` after the listed ones (`jbrowse.ts:228-229`), so `mateLinks` needs no entry there.

### CLI check

No new line (call 12). `genome-browser check` reads files and indexes (`src/browser-cli/check.ts`), and 3f adds no file, index or byte-range need. The prototype moved `cli.js` by 1 byte.

### Fetch gate

None (my call). The mate column fetches as every region does. The 3c per-origin limit stays on `sources` tracks (overview:62).

### Risks and conflicts carried from the recon

Risks (recon section 7) that change the design, with the verdict:

1. With no lever, H at 3f sits 46 bytes under the cap, and the 2.36 ratio passes it by 212. Verdict: answer 1, and the plan recounts from the prep PR's rows.
2. The `arcs8` gate fails with the prototype scan, and one run hid the scan cost behind vsync. Verdict: the joins index, plus the paint and 1-in-10 gates.
3. A 3f import from a lazy module pulls it back into the entry. Verdict: `crossPass` holds the only import of each pass function.
4. A lazy lever drops an unloaded layer from a synchronous export. Verdict: no lazy chunk in 3f; a later lever adds `preload()` (call 13).
5. Full minify renames names in `dist`. Verdict (answer 1): the prep PR rewrites the 4 name probes of `tests/split-packages.test.ts` (:58, :78, :88, :96). 3f code reads no function or class `.name`.
6. `cram.js` enters the worker row at 3g unless the solo worker build changes (`scripts/build-packages.mjs:67`). Verdict: the 3g spec owns it.
7. The prototype's SA line ends on the first read at that start, and its mate match uses positions only. Verdict: both rows match by name.
8. `parseSa` ran on every alignment fetch, unmeasured. Verdict: it runs only with 2 or more regions and links on, and a new gate measures SA links at the cap.
9. 2 alignment tracks with links draw up to 1,000 links per frame, unmeasured. Verdict: an ungated row.
10. Host load skews gate runs. Verdict: the freeze runs at a 1-minute load of 16 or less (`LOAD_MAX`, `scripts/genome-browser-benchmark.mjs:14`).
11. Headless `arcs8` reads 41.9 ms p95, and long cross-column curves add raster cost there. Verdict: an ungated headless row per new fixture.
12. Joins between non-adjacent columns draw over the middle column's arcs. Verdict: accepted, with the draw order above.

Conflicts (recon section 8) that change the design:

| Case | Verdict |
|---|---|
| Indexed BEDPE: overview:191 says "from either anchor"; the reader finds anchor 1 only (`src/formats/bedpe.ts:14`; `docs/reference/genome-browser.md:188`) | Code decides. Join source b joins the row from the anchor in hand. `Open mate` reads anchor 2 from the row in hand |
| Mate window: overview:191 says CIPOS or CIEND; the prototype read CIEND of any class | Pick 5 |
| State: the split adds a locus token, and the prototype also added `mateLinks` | Both, as Session lists |
| Where the mate opens: beside the active column, or right of the detail's | Code decides: right of the detail's (`browser.ts:946`) |
| Link hits: a track-level list, or per-end boxes | Per-end boxes. `at()` sends a gap point to the nearer column (`browser.ts:196-200`) |
| Key to open the mate: Enter or `m` | Call 5: no key |
| Read-link cap: 500 in layout order, 500 active first, or 2,000 by name hash | Pick 4 |
| Read-link color: `--ak-accent`, `--ak-muted` or a new token | Call 1 |
| Option name: `mateLinks`, `readLinks` or `links` | Call 6 |
| SA parse place: host or main thread | Pick 3 |
| `arcs8` in CI: no workflow runs the benchmark (0 hits in `.github/workflows`) | The gate binds at the release run on this machine |
| Similarity pins: the task text names pinned commits in `scripts/similarity-corpora-browser.json`; that file lists 10 corpora with no commit field | The revisions sit in `docs/source-similarity-audit.md` (3e section at :188). Question 8 reads them there |

### Interfaces for 3g to 3h

- `crossPass(p, cs, o)` in `draw/links.ts`: the one pass after the column loop. A later cross-column mark adds a branch there.
- `Drawn.rg`: the row geometry of an alignment column, for any later pass that needs read rows.
- `AlignmentData.sa`: 3g's CRAM tags come in BAM layout (overview:67), so `parseSa` reads them unchanged.
- The per-data index pattern: a `WeakMap` keyed by the data, built at first use, read per frame with numbers only.
- O4 at 3h: the alignment draw moves behind `need()`, with `mateLinks` in its chunk, through the one import in `links.ts`. That lever raises the `dialogs-*.js` and `detail-*.js` rows with it. It also adds an awaitable `preload()` before `exportSvg` (call 13).

### Files and hunks

- `src/browser/browser.ts`: `openMate()`, the record field, the `split` hook and the disabled reason. Also the 7 refusals, the success text, the `say` tail and the 1-region menu rule.
- `src/browser/browser.ts`, notes and figure: the joins note beside the arc note (:850), the read-link note, `saCut` in `col()` (:494) and `Figure.active` in `figure()` (:1124).
- `src/browser/detail.ts`: the `Open mate` button and its hidden and disabled states in `begin`, `variant` and `sync`.
- `src/browser/data/arcs.ts`: `mateOf(r, view)` with the end choice and the window of pick 5.
- `src/browser/draw/arcs.ts`: the joins index beside `PRE`, `joins()`, `drawJoins()`, the `o.links` skip in `drawArcs`.
- `src/browser/draw/alignment.ts`: `r.rg`, `LINK_MAX`, `mateLinks()` with its index, ranks, cap, name match and dedupe.
- `src/browser/draw/links.ts` (new): `crossPass`.
- `src/browser/data/sa.ts` (new): `SA_MAX`, `SaLinks`, `parseSa`.
- `src/browser/data/types.ts`: `AlignmentData.sa`.
- `src/browser/host.ts`: the gated `parseSa` call in `readData` (:66-71).
- `src/browser/track-view.ts`: the `crossPass` call after the loop, the link result per track, the option clean.
- `src/browser/export.ts`: the `crossPass` call and `Figure.active`.
- `src/browser/painter.ts`: `Drawn.rg`, `DrawOpts.links`, `ColorKey.mark` `'dash'`.
- `src/browser/footer.ts`: the `'dash'` swatch.
- `src/browser/session.ts`, `config.ts`, `types.ts` (`TrackConfig.mateLinks` with its doc comment), `menu.ts`, `msg.ts`, `msgs.ts`.
- Scripts: `scripts/browser-fixtures.sh` and `.mjs` (mode `split` for tests, mode `links` for the bench). Also `scripts/genome-browser-benchmark.mjs` (8 gates, ungated rows) and `packages/genome-browser/size-budget.json`.
- Not edited: `src/genome/`, `src/tokens.json`, `src/style.css`, `src/browser/jbrowse.ts`, `src/browser-cli/`, `src/formats/`.
- The prototype commits reach no real branch. The plan may read `0e72410` for reference; the build writes its own code and tests.

### Docs to update

- `docs/reference/genome-browser.md`, "Regions side by side" (:341): a split-view part with `Open mate`, the window, the refusals and `openMate()`.
- `docs/reference/genome-browser.md`, "Structural variants and BEDPE" (:161): joins, their Arcs rules and the indexed-BEDPE join from anchor 1 (:188).
- `docs/reference/genome-browser.md`, a new "Options of release 3f" after :275: `mateLinks`, read links, the cap and the notes.
- `docs/reference/genome-browser.md`, the Limits part (:312) and "Session and sharing" (:551): what the split adds.
- `docs/reference/genome-browser-guide.md`: a split-view example.
- UI spec, tokens: the `--ak-muted` Use column (:16) gains read links. The read-body part (:115, table at :121) gains one line with the `--ak-muted` figures.
- UI spec, rows: Truncated (:590) gains `saCut`. Footer (:593) gains the 2 keys and the 2 notes. Alignment menu (:607) gains the check, at 2 or more regions.
- UI spec, rows: the Variant menu note (:611) gains joins under Auto and On. The detail header (:616) gains `Open mate`, its title, the success text and the 7 refusal lines.
- UI spec, one line each: Share rules (:624), Export figure (:633), the `,` and `.` row (:772), the `]` and `[` row (:776) and Accessibility (:807).
- `docs/performance.md`: the 3f size rows, the gate results and the ungated rows.
- `docs/source-similarity-audit.md`: a `### Release 3f files` section if question 8 runs the screen. It holds `docs/source-similarity-results-browser-3f.json`, with its `package.json` entry next to the 3e one (`package.json:23`) and a docs test next to the 3e one.
- `CHANGELOG.md` under `## Unreleased`.
- `CLAUDE.md`, the genome browser paragraph: `draw/links.ts`, `data/sa.ts`, `mateLinks`, and the count of files that import `src/genome` modules. The prototype took it from 14 to 15, since `draw/alignment.ts` now imports `genome/contigs`. The builder recounts.

### Fixtures

- New mode `split` in `scripts/browser-fixtures.sh` (modes listed at :2) and a `--split` flag in `scripts/browser-fixtures.mjs` (my call). Seed 20261226, files in `tests/fixtures/browser/split/`. The builder writes the generator; the recon's `gen.py` stays in the scratch folder.
- Reference: `chrA` and `chrB`, 20,000 bp each, as FASTA with `.fai`.
- `split/reads.bam` with `.bai`, about 32 lines:
  - 6 cross-contig pairs (FR with MC, FF, RF, RR);
  - 6 split reads with SA on both lines (hard and soft clips, both strands);
  - 4 far same-contig pairs;
  - a pair whose mates share starts with another pair's.
- `split/bnd.vcf.gz` with `.tbi`: 4 BND pairs, one per bracket form, with MATEID, EVENT, CIPOS and CIEND; one IMPRECISE.
- `split/svs.vcf.gz` with `.tbi`, one record per kind:
  - a DEL with END and CIEND;
  - a DUP with SVLEN only;
  - an INV;
  - a one-line BND;
  - a `<ctg>` mate;
  - a mate at position 0;
  - a single breakend;
  - a short DEL whose 2 ends share one 1 kb view.
- `split/pairs.bedpe.gz` with `.tbi`: 6 rows, strands `+ -`, `+ +`, `- -`, `- +`, and 2 same-contig rows, one with strands `. .`.
- Expected values come by an independent route: `samtools view` text for flags, mates and SA tags, `bcftools query` for INFO fields, `tabix` for the rows each window returns.
- The fixture set has 447,778 bytes left under its 3 MiB test (`tests/browser-fixtures.test.ts:146-149`). That was measured at `fb91ba6`, and the set holds no `.sam` file.
- Bench mode `links`, written to `.bench/browser/` by a guard in the benchmark, as the `arcs` mode is (`scripts/genome-browser-benchmark.mjs:33-34`):
  - `cross.vcf.gz`: 8 windows of 3 kb alternating `chrA` and `chrB`, 5,000 BND keys whose 2 ends sit in 2 windows on 2 contigs.
  - `cross10.vcf.gz`: the 3d `arcs.vcf.gz` layout with 1 key in 10 moved so its far end sits in another window.
  - `links.bam`: 112x paired reads over `chrA:10001-20000` and `chrB:10001-20000`, 350 bp pairs, 11 percent of pairs across contigs. The recon perf fixture held 66,800 reads and 3,750 cross-contig pairs.
  - `sa.bam`: `links.bam` plus enough split reads with SA on both lines to fill the cap from SA alone (guess: 600).
  - `split.vcf.gz`: 10,000 BND records on `chrA` and `chrB`, for the split-open gate.
- No demo file changes (my call). The Playwright spec loads `tests/fixtures/browser/split/` through `/examples/browser/`, as `tests/genome-browser-svs.spec.ts` loads `svs/`.

### Tests

| File | Asserts |
|---|---|
| `tests/browser-split.test.ts` (new) | Each record kind of the fixtures opens the right end and window: BND per form, BEDPE anchor 2, DEL from either side, CIPOS and CIEND widening, the telomere clamp. Each of the 7 refusals in its order, with no region change. The button states at 8 regions and for a single breakend. The live text. After a success the detail stays open, the selection stays and focus stays on the button. After the `Mate` row jump, a BND refuses with `splitShown` naming the detail's region |
| `tests/browser-joins.test.ts` (new) | Source a with 2 indexes; source b for an indexed BEDPE, a one-line BND and a dense far column. No join when one column holds both ends. The cap order, the joins note with one count per key, the hits of each end, `drawArcs` skipping joined keys. A DEL with END, a DUP with SVLEN only and an INV join under On. Under Auto only BND and BEDPE join; under Off and under 34 px none |
| `tests/browser-links.test.ts` (new) | The flag rules, the own-column rule with pairs on and off, the view-overlap rule, the row match by name with 2 pairs at one start, the SA row on the same read, the dedupe, the 4 ranks and the cap, the note count, the fallback end. No link from or to a column in Coverage only or past 1 Mb. The menu row absent at 1 region and present at 2 |
| `tests/browser-sa.test.ts` (new) | `parseSa` against `samtools view` text of `split/reads.bam`, the 6-field rule, `SA_MAX` with `cut` and the `saCut` chip, the gate on `share` and `mateLinks`, in the worker and under `worker: false` |
| `tests/figure-export.test.ts` | Joins and read links in SVG and PNG with the screen's cap and order; none with `mateLinks: false`; no read name in the SVG text |
| `tests/browser-session.test.ts` | `STATE_KEYS` holds `mateLinks`; `cleanState` drops a non-boolean; the round trip of a split view |
| `tests/messages.test.ts` | The 8 Msgs in the 3-part style |
| `tests/browser-privacy-3f.test.ts` (new) | Read names of the fixture (sentinels `ZZ_READ_A`, `ZZ_READ_B`) stay out of `exportSession()`, every `state` and `loci` payload, every `error` event, the `select` item, the live region, the status line, console spies and the SVG |
| `tests/docs-genome-browser.test.ts` | A `release 3f docs` block: the new strings, the menu row, the token use, the muted contrast on the 20 read bodies from `style.css`, the live size rows and the gate count |
| `tests/genome-browser-split.spec.ts` (new) | Chromium and WebKit: `Open mate` opens the mate beside, a join draws across the gap, read links draw at 2 regions, the menu check turns them off, axe in light and dark at 1280 and 400 px |

- The 3 menu-order pins stay unchanged, since the row is absent at 1 region.
- Unchanged at 1 region: the 3d and 3e draw, session and figure tests run as at `fb91ba6`.
- Baseline: 3,293 vitest tests pass at `fb91ba6`. The prototype failed 3 of 3,303. The junctions menu-order pin failed in every run, and `browser-worker` and `browser-regions` only under 3 parallel runs.

## Acceptance gates

At the branch head, under Node 22.14.0:

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass or the known RR-8 timeout only; CI passes.
- `npm run benchmark:genome-browser`: 42 of 42 gates, the 34 of `fb91ba6` (`scripts/genome-browser-benchmark.mjs:395-438`) and 8 new. They freeze in `docs/genome-browser-benchmark-results-3f.json` at a 1-minute load of 16 or less. `arcs8` among them is the gate of the joins index.
- A gate that fails blocks the PR. Only the maintainer relaxes a gate limit or changes a cap (question 9).
- `npm run check:size` and the cap test: each entry at most 95,232, `browser-worker.js` at most 41,984.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- At 1 region, the 1-region tests pass unchanged.
- `git diff master -- src/genome src/tokens.json src/style.css` is empty.
- Every row of `size-budget.json` is re-measured and written.
- The similarity record exists if question 8 runs the screen.

New gates (call 11). Each runs in headed Chromium, with limit `lim = max(16, 1.1 x refresh)` (`scripts/genome-browser-benchmark.mjs:394`) unless another limit is named:

| Gate | Fixture | Pass also needs | Prototype figure |
|---|---|---|---|
| Split open, BND pair, call to both columns drawn, cold, ms; limit 300 | `split.vcf.gz`, `links.bam` | both columns drawn | 86, 173, 90 |
| Read links, 2 regions, pan p95 | `links.bam` | links drawn equal 500 | 9.2 to 9.7 |
| Read links, 8 regions of 3 kb, pan p95 | `links.bam` | links drawn equal 500 | 9.0 to 9.2 |
| SA links at the cap, 2 regions, pan p95 | `sa.bam` | SA links drawn equal 500 | not measured |
| Joins, 8 regions across contigs, pan p95 | `cross.vcf.gz` | joins equal 500 | 9.2 to 9.4 |
| Joins, 1 key in 10 crossing, 8 regions, pan p95 | `cross10.vcf.gz` | joins equal the planted count | not measured |
| Joins paint: `arcs8` view, nothing crossing, mean paint ms (page hook `paint(n)`, `scripts/genome-browser-benchmark.mjs:191`) | `arcs.vcf.gz` | limit: the master value of the same view plus 0.3 ms (my call) | scan 0.6 to 1.0 ms more |
| Read links paint: 8 regions, added mean paint ms, links on minus `mateLinks: false` in one run | `links.bam` | at most 1.5 ms (my call) | 0.8 to 0.9 ms added draw |

- Headed pan gates cannot see an added script cost under about 8 ms on a 120 Hz display. The 2 paint gates exist for that reason.
- The joins paint base comes from one run of the new gate on master, before lane J starts. Its value goes into `GATES` (`scripts/genome-browser-benchmark.mjs:14`).
- The read-links paint gate follows the with-and-without rule of the ideogram row (`addedMeanMs` in `docs/genome-browser-benchmark-results-3e.json`).
- Both paint limits can fail: the prototype scan would fail the first, and 2,000 links would fail the second (guess).
- Ungated rows: first draw at 2 regions with links on and off; 2 alignment tracks with links.
- Ungated rows, more: headless pan p95 of each new fixture; SVG export of 2 regions with 500 links.

## Left to the builder

- The exact `Msg`, note, menu, title and live-region texts, in the 3-part style.
- The layout of the joins index and the read-link index, if the gates and paint gates pass.
- The loci of each new gate, away from contig starts and pads.
- The fixture generator and the split-read count of `sa.bam`.
- The `'dash'` swatch in the footer, within the existing tokens.
- The task split inside each lane.

## Estimates

Bytes start from the prototype `0e72410`, measured against `fb91ba6`: `element.js` +2,149, `browser-worker.js` +194, `host-*.js` +205, `detail-*.js` +64, `menu-*.js` +27, `genome-browser.global.js` +2,685. Per piece on `element.js`: Open mate +598, joins +734, read mate links +645, SA links +172.

What the prototype lacks (recon section 1.3, all guesses, entry bytes at prototype scale):

- read links in the export: 120 to 250;
- keyboard and live text: 80 to 220;
- legend keys, notes and Msgs: 300 to 550;
- cap order and note: 200 to 450;
- config rows: 40 to 120;
- window, overlap refusal and checks: 150 to 350;
- the joins index: 100 to 300, plus 0 to 300;
- the `parseSa` gate: 80 to 200;
- the SA row by name: 80 to 150;
- the disabled state: 90 to 200.

- The recon sum is 1,240 to 3,090. Bottom-up lists ran low before: the first 3e list gave 4,355, and 3e measured 6,068.
- This page adds `splitNarrow`, `splitLong`, `saCut`, the joins note and the 1-region menu rule: 120 to 300 (guess).
- The revised sum is 1,360 to 3,390, a ratio of 1.63 to 2.58. With no lever its top gives `element.js` 95,911, 679 over the cap.

Entry ratios of actual to prototype: 3a 1.18, 3b 1.20, 3d 2.13 (2.36 with its lazy chunks), 3e 2.24. Paths (my call, recon section 1.3): L 1.19, M 1.6875, H 2.24. Worker paths: L 1.48, M 1.58, H 1.76.

- No-lever formula: `element.js` after 3f = 90,372 + 2,149 x ratio.
- Lever rule: a lever cell is its measured prototype row plus the no-lever cell's growth over 92,521. Under full minify that is the no-lever cell minus 4,735. Question 1's lever figures use the same rule.
- The rule assumes the 3f code adds the same bytes under every lever. Scaling the minify delta of 2,146 instead moves the cells by 0 to 4 bytes.

| After | No lever: L / M / H | Full minify (O1): L / M / H |
|---|---|---|
| Base | 90,372 | 85,640 |
| Prototype | 92,521 | 87,786 |
| 3f | 92,929 / 93,998 / 95,186 | 88,194 / 89,263 / 90,451 |
| 3f at 2.36 | 95,444 | 90,709 |
| 3f at 1.88, the G3 planning ratio | 94,412 | 89,677 |
| 3g (+250 x ratio, overview:105) | 93,227 / 94,420 / 95,746 | 88,492 / 89,685 / 91,011 |
| 3h (+2,600 x ratio, guess) | 96,321 / 98,808 / 101,570 | 91,586 / 94,073 / 96,835 |

- With no lever, H passes the 94,208 line at 3f by 978 and sits 46 under the cap. The line falls at a ratio of 1.785, the cap at 2.262.
- At 1.88 the formula passes the line by 204. G3's own bottom-up figure, 94,421, passes it by 213 (`report-fill-G3.md`).
- With full minify every path stays under 94,208 through 3g (91,011 at most). At 3h, H passes the cap.
- O6 (full minify plus the alignment draw lazy) gives 92,971 at 3h on H. That figure is its measured prototype row of 83,922 plus the no-lever growth.
- Worker after 3f, no lever: 39,319 / 39,339 / 39,373, against the 40,960 line and the 41,984 cap (3e answer 2). With full minify: 37,418 / 37,438 / 37,472 (arithmetic on the measured 37,325). The prototype measured 39,226 (+194).
- Other entries on H at 3f with no lever: `vue.js` 95,014, `react.js` 94,871, `svelte.js` 94,670, `index.js` 93,795.
- `genome-browser.global.js` on H after 3f: 169,797 (guess), under 204,800.
- The plan recounts every figure here from the prep PR's measured rows.

Tasks: about 16 (opinion), in 4 lanes and a closing step:

- Lane S, split view, 3 tasks: `mateOf` with the end choice and window; `openMate()`, the 7 refusals, their 7 Msgs and the live text; the detail button and its states.
- Lane J, joins, 3 tasks: the joins index and `joins()` with sources a and b; `drawJoins`, hits, the `drawArcs` skip and the joins note; `crossPass` on screen and in the export.
- Lane L, read links, 4 tasks: `parseSa` gated in the host; `Drawn.rg` and the read-link index; `mateLinks` with ranks, cap, name match and dedupe; legend keys, notes, `saCut` and links in the export.
- Lane U, 2 tasks: config, session, the menu row at 2 regions and its test; the `say` tail, docs and UI spec rows.
- Closing, 4 tasks. First: fixtures and the Playwright spec. Second: the master base run of the joins paint gate, the 8 gates and the freeze.
- Closing, continued. Third: size rows, `docs/performance.md`, CHANGELOG and CLAUDE.md. Fourth: the privacy tests and the similarity run of question 8.

## Calls to read before approving

The 7 answers come first. The maintainer took each pick on 2026-12-26.

1. Full minify in a prep PR before 3f, with the alignment draw lever (O4) named for the measured 3h prototype (answer 1). The 3e answer 3 reserved this choice for the maintainer, who took it on 2026-12-26.
2. Join source c: both columns first, one column's record as the fallback, with the per-data candidate list (answer 2).
3. Mate and SA links, SA parsed in the host only while links are on, the SA line ending on the same read's row found by name (answer 3).
4. 500 read links per track: active column first, then cross-contig and SA, then pairs without 0x2, then the rest (answer 4). The note reads `<n> read links not drawn: 500 draw per track`.
5. Mate window: the record's CIPOS for a breakend, CIEND for DEL, DUP and INV, plus 100 bp; BEDPE by anchor 2 (answer 5).
6. A mate already in view refuses with `splitShown`, naming the region that holds it (answer 6).
7. The figure draws joins and read links, with the screen's cap and order (answer 7).

Then question 9 (answer a): a perf gate that still fails after its fallback stops the build at that lane, and the measured figures go to the maintainer.

The 13 calls of the recon, each my call:

1. Read links draw in `--ak-muted`: 5.48 light and 7.71 dark on bg, 3.68 or more on the read bodies. UI spec:20 gives `--ak-accent` to the focus ring, buttons, checked boxes, links and the selected segment.
2. Mate links are solid and SA links dashed [3, 3], so 2 kinds read apart in one color. Joins keep the class color and the IMPRECISE dash [4, 3].
3. `Open mate` is disabled at 8 regions with its reason as the title, as `Open beside` is (`detail.ts:59`, UI spec:616). It is hidden when the record has no far end.
4. `openMate()` with no detail open throws the Msg `splitNone`. The prototype threw plain text, and overview:156 asks for a Msg.
5. No new key. `m` is free (`browser.ts:52`, :216-221, `gtKey` at :812). A key row would cost about 45 bytes of `dialogs-*.js` (guess). That chunk keeps 231 bytes of room under full minify.
6. The option is `mateLinks`, a boolean stored only as `false`, like `quality`. `readLinks` and `links: 'on' | 'off'` were the other names.
7. A toggle of `mateLinks` refetches, since it stays out of `DRAWN`. The fetch then carries the gate of `parseSa`.
8. Joins stop at 500 per track, with their own note `<n> joins not drawn: 500 draw per track`. The note counts each key once. The arc note keeps its per-column count (`browser.ts:850`).
9. The read-link cap reports as a legend note, since it drops no data. The `SA_MAX` cut drops segments, so it is the Msg `saCut`, as `modsCut` is (`msg.ts:29`).
10. The mate locus enters the share link only under `hash: true`, as every region's locus does (`browser.ts:963`, :1149).
11. 8 new gates, with split open at 300 ms against a measured 86 to 173 ms. The limits report proposed 500 (guess). The 2 paint gates compare against a baseline, so each can fail.
12. No JBrowse SKIP kind, no CLI check line, no CHR2 parse. A `readConnections` kind would cost about 150 bytes of `jbrowse.js` (guess).
13. A later lazy lever raises the `dialogs-*.js` and `detail-*.js` rows with it and adds `preload()` before export. The measured lazy levers pushed `dialogs-*.js` to 4,100 to 4,141 bytes.

Other calls that change what a user sees (my call):

- The button reads `Open mate`, and the menu check reads `Link reads across regions`.
- The menu check shows only with 2 or more regions, so the 1-region menu matches `fb91ba6`.
- A DEL, DUP or INV opens the end outside the detail's region, END when both lie outside.
- After Open mate the detail, the selection and the focus stay where they were.
- A read link starts only from a read that overlaps its own column's view. Both columns must draw reads.
- A same-column pair draws no read link, with pairs on or off.
- Joins follow the Arcs setting: BND and BEDPE under Auto, all classes under On, none under Off.
- Under join source b only the near end has a hit box. The far end shows no tip and takes no click.
- Joins fill their cap from the active column first.
- `]` and `[` add `, linked to region <k>`. `Open mate` writes `Opened region <i> of <n>, <locus>, the mate of <name>.`
- 2 legend keys, `mate link` and `split read link`, and the 2 cap notes.
- `Open mate` refuses a narrow view and a long locus text with 2 new Msgs. `Open beside` keeps its 2 plain strings.
- The 2 paint gate limits: master plus 0.3 ms for joins, 1.5 ms added for read links.

## Maintainer questions

The reply "picks are fine, merged" of 2026-12-26 took the pick of all 9. Each keeps its options and figures as the record.

### 1. The entry lever, decided now (3e answer 3)

- a. Full minify in a prep PR before 3f (O1). `element.js` with the prototype 87,786; after 3f L / M / H 88,194 / 89,263 / 90,451.
  - After 3g at most 91,011; after 3h 96,835 on H. Worker 37,325 with the prototype.
  - It renames locals, functions and classes in `dist`. With the prototype it passes `check:package`, `check:size` and 33 of 34 gates. `arcs8` fails from the scan.
  - 4 `tests/split-packages.test.ts` probes need string literals. Full minify was passed over twice, for readable names in `node_modules` (overview:113-114, :127).
- b. The alignment draw behind `import()`, read links in its chunk (O4): 88,705 with the prototype; 3f H 91,370; 3h H 97,754.
  - 70 vitest failures at the head, about 55 of them empty first draws. Lazy first ink lands 10.4 to 10.6 ms after the data.
  - Without minify, `dialogs-*.js` is over its row by 5 bytes (4,101 against 4,096), and `check:size` fails.
- c. Both, measured (O6): 83,922 with the prototype; 3f H 86,587; 3h H 92,971. It passes `check:size`.
- d. All 5 draws and the 3f code behind `import()` (O5): 84,336; 3f H 87,001; 3h H 93,385. 109 vitest failures plus 1 unhandled error; `dialogs-*.js` over its row by 37.
- e. Raise the 5 entry caps to 102,400 (O7). No bytes saved; 3h H at 101,570 sits 830 under.
  - It changes `scripts/package-tools.mjs`, `tests/package-tools.test.ts:39` and `tests/docs-genome-browser.test.ts:536`, :640.
- f. No lever until the measured 3f head: 3f H 95,186, 46 under the cap. The revised bottom-up top, 95,911, passes the cap.
- What each changes in the 3f build:
  - a: a prep PR merges first and rewrites 4 name probes. The 3f code stays static, as this page has it.
  - b, c and d: `mateLinks` moves into the `alignment-draw` chunk through `links.ts`. `exportSvg` then needs an awaitable `preload()` (call 13).
  - b, c and d, more: the `dialogs-*.js` and `detail-*.js` rows rise with the lever, and the empty first-draw tests change.
  - e: no 3f code change; the cap script and 3 test pins change.
  - f: 3f builds as written, and the 94,208 report line likely fires at the head.
- Answer (2026-12-26): a now, with b named for the measured 3h prototype (O8). a changes nothing in the page and adds no first-frame delay. It keeps every path under 94,208 through 3g.

### 2. The join source

- a. Both columns hold the record, as built. 0 extra bytes. No join for an indexed BEDPE, a one-line BND or a column above 5,000 records.
- b. One column's record whose far end lies in another column's view, drawn once per key. Guess +150 to +300 entry bytes.
- c. a first, b as the fallback. Same cost as b. Where both columns hold the record, the far-end hit keeps its index.
- Answer (2026-12-26): c, with the per-data candidate list for the scan (guess 0.02 to 0.15 ms against a 0.3 ms budget).

### 3. The read-link targets, and where SA is parsed

- a. The mate only. This saves the SA stage: entry 172, worker 194, `host-*.js` 205.
- b. Mate and SA, parsed in the host only while links are on. The SA line ends on the same read's row, found by name.
- c. Mate and SA, parsed on the main thread from the batch tags. Worker 0; the entry cost and the per-draw scan were not measured.
- d. Mate and SA as built, ending on the first read at that position.
- Answer (2026-12-26): b. The entry binds, and the worker has 1,734 bytes of room under 40,960 at the prototype.

### 4. The read-link cap and its order

- a. 500 per track, layout order, leftmost column first, no note, as built.
- b. 500 per track: active column first, then cross-contig and SA, then pairs without 0x2, then the rest. Note `<n> read links not drawn: 500 draw per track`.
- c. 2,000 per track, ranked by the read-name hash, with a note. The rank sort takes 17.6 ms at 242,400 reads (Node).
- d. Only reads without 0x2 and SA segments, against overview:191 "every read".
- Answer (2026-12-26): b. 500 links measured +1.2 to +1.4 ms per frame; 2,000, scaled linearly, adds about 5 ms (guess).

### 5. The mate window

- a. As built: 1 kb, widened by any record's CIEND or by BEDPE anchor 2.
- b. Overview:191: widened by the record's CIPOS for a breakend, by CIEND for DEL, DUP and INV, plus 100 bp; BEDPE by anchor 2.
- c. b, plus the mate line's own CIPOS when that line is in hand (VCF 4.4 section 5.4.8).
- Answer (2026-12-26): b, the accepted text. VCF 4.4 section 3 defines CIEND around END only, so a breakend's CIEND has no anchor.

### 6. A mate already in view, as for a short DEL or a mate opened twice

- a. Open a region anyway, as built.
- b. Refuse with a new Msg that names the region holding it.
- c. Make that region active and select the record there (`Go to mate`).
- Answer (2026-12-26): b. It costs 1 Msg; c costs a cross-column record lookup and more entry bytes (guess).

### 7. Read links in the figure export

- a. Joins only, as built.
- b. Joins and read links, with the screen's cap and order.
- Answer (2026-12-26): b. The figure then matches the screen. 500 links add about 55 kB of SVG per track (guess).

### 8. The similarity screen for the SA parser

Proto `src/browser/data/sa.ts` holds `parseSa`, 17 lines that read the SA:Z value. Overview:158 runs `scripts/similarity-audit.mjs` on new format parsers only. The 3e question 5 ruled the GT sub-field decoder in. Its answer was a: re-clone the 10 corpora, and delete them after 3e's final review.

The 3e clones still sit in the audit corpora folder (checked with `test -d` only). 3e's final review has closed. The deletion was asked of the maintainer, since the hook refuses `rm -rf` outside the working folder, and has not run.

`scripts/similarity-corpora-browser.json` lists the 10 corpora (name, root, source folders, URL) with no commit field. The revisions of each run are recorded in `docs/source-similarity-audit.md`. Its 3e section (:188) says all 10 equal those of the 3d run.

- a. Run the screen on the 3f files with the existing clones, if the script finds them at the recorded revisions. Delete them after 3f's final review.
- b. Delete the clones now, as the 3e answer said, and clone again for the 3f run.
- c. Rule the SA value parser outside overview:158 as a tag sub-field decoder. Only the maintainer can give that ruling.
- Only the script reads that folder. No agent opens, lists or searches it.
- Answer (2026-12-26): a. It reverses the 3e answer, which set the deletion for the close of 3e's final review. The script records each clone's `git rev-parse HEAD` (`scripts/similarity-audit.mjs:97`), so a drift from the recorded revisions shows in the run.
- Cost: a saves 10 downloads. The clones are deleted after 3f's final review.

### 9. A perf gate that still fails after its fallback

The joins fallback is the worker index of `report-fill-G4.md:28`, at 400 to 700 worker bytes (guess). Read links have no fallback beyond the 3-list index. The prototype read 9.0 to 9.7 ms pan p95 at 500 links against 16, so a pan failure is unlikely (opinion). The 2 paint gates are new and unmeasured.

- a. Stop at that lane and report the measured figures. The maintainer then picks a cut.
- b. Lower `LINK_MAX` to 250 for the read-link gates. Users then see half the links.
- c. Drop join source b for the joins gates. Indexed BEDPE and one-line BND files then draw stubs.
- d. Relax the failing gate limit to the measured value plus a margin.
- Answer (2026-12-26): a. Each of b, c and d changes what users see or what the gate proves, which is the maintainer's call.
