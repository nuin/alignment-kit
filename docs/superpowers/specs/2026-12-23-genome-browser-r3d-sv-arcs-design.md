# Genome browser release 3d: structural variant arcs and BEDPE

## Intent

Release 3d draws structural variants as arcs inside the `variant` track. Today a BND record draws a 7 px flag (`src/browser/draw/variant.ts:17`), and its mate is only a link in the detail panel (`src/browser/detail.ts:115`). The reader keeps the mate contig and position and drops the orientation (`src/formats/vcf.ts:47`).

This page fixes the VCF SV fields, the BEDPE reader, the arc band, the UI, the gates and the size rows. It also builds the pieces the overview gives to 3d for 3e and 3f: the variant row model, and the mate and orientation fields. A builder writes the plan from this page alone.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser": no server, no remote lookup and no telemetry.
- 2026-12-17: "do this list, ultracode", so all 6 features get built through multi-agent workflows.
- 2026-12-17: "picks are fine" approves the 8 ranked picks of the recon page, and these 2 bind 3d:
  - Pick 1: measure the entry each release, and past 95,232 move the selector behind `import()`.
  - Pick 3: no new track type. Arcs and BEDPE are options and a format of the `variant` type.
- 2026-12-17, accepted by reference from the overview appendix, lines 3d and 3f (overview:182); review can reopen each one:
  - BEDPE rows map onto the variant record.
  - An indexed BEDPE finds a pair from either anchor, with a mirrored file as the documented route for large files.
  - Links draw only in the track that holds the data.
- 2026-12-17, the overview owner table (overview:63-65): 3d owns the VCF SV fields and the variant row model. 3f owns the cross-pane link pass after the column loop.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, gates under Node 22.14.0.

Every other choice below is marked "(my call)" and is open to correction at review.

### Answered by the maintainer

- 2026-12-17, "go": the entry cap gets option B now and option A later. Option B, esbuild `minifySyntax`, is done. Option A decides the rest of the cap policy when this spec is written, with measured figures. Options C (full minify) and D (cap 102,400) were not picked then and stay open. Maintainer answers, item 1, holds the figures.
- 2026-12-17, "go": `scripts/similarity-audit.mjs` ran on 3b's parser against `../audit-corpora`, kept until 3b merged. The folder still exists. Maintainer answers, item 2, covers 3d.
- 2026-12-23, item 1, the cap policy: option O6. A prep PR before 3d moves the selector with folders, the track menu, the dialogs and the detail panel behind `import()`. It also moves the host-only name-index code out of the main closure.
- 2026-12-23, item 1: further levers are decided by the maintainer when a measured release passes 94,208. None is approved in advance, and options C and D stay open.
- 2026-12-23, item 1, the worker cap: decided at the 3e spec, with its prototype.
- 2026-12-23, item 1, lazy chunks: one size row per chunk, matched by glob, without a cap.
- 2026-12-23, item 2: `../audit-corpora` stays until 3d merges. The clones are deleted after 3d's final review.
- 2026-12-23, "y": this spec is approved. 3d's plan is written after the prep PR merges, from its measured rows.

## Goals

- A VCF breakend pair draws one arc in the variant track, colored by arc class.
- A `<DEL>`, `<DUP>` or `<INV>` with END or SVLEN draws an arc over its affected bases under `arcs: 'on'`.
- A BEDPE file opens as a variant track: plain, gzip, or bgzip with `.tbi` or `.csi`. It draws one arc per `endsOf` key, so rows of one class with equal feet share an arc.
- The 4 bracket forms of VCF 4.3 section 5.4 give `Mate.lead` and `Mate.right`, checked on the 6 records of its figure 1.
- At 8 regions with 500 arcs in each, pan p95 stays at or under `lim` (16 ms at 60 Hz).
- The pointer tip names both ends of the arc under it. `]`, `[` and Enter reach the record each drawn arc carries.
- A file with no mate and no `arcs` option draws, fetches and saves state as on `1fe36e2`.
- 3e and 3f get the interfaces of "Interfaces for 3e and 3f" below.

## Non-goals

- Arcs that join 2 columns or 2 panes. 3f owns that pass (overview:65), so 3d draws a stub at an end in another column.
- The split view and read links, which belong to 3f; the genotype matrix, which belongs to 3e.
- A score filter (JBrowse `minScore`), a line width option, or semicircle arcs (my call).
- UCSC interact and bigInteract (bed5+13). BEDPE comes now; bigInteract can come later on the BigBed reader (my call).
- `genome-browser prep` for BEDPE. The reference gives the shell recipe for the mirrored file (my call).
- CHR2 and `<TRA>` as a mate. VCF 4.3 to 4.5 define neither, so CHR2 shows as INFO text only (my call).
- A second query for a mate record: an arc draws from the records in hand (my call).
- More than one mate per record. A multi-ALT breakend (VCF 4.3 section 5.4.3) uses its first ALT, like `classOf` (my call).
- A derived SV type: the panel never calls a breakend pair a deletion or an inversion (my call).
- Assembly aliases in arc matching. Arc ends compare by `normContig` only (`src/genome/contigs.ts:2`) (my call).
- Behavior for PARID, CILEN, HOMLEN, SVCLAIM or EVENTTYPE: the INFO table shows them as given (my call).
- Any edit under `src/genome/`, which `@nuin/genome-canvas` also bundles (my call).
- Edits to older specs under `docs/superpowers/` other than the UI spec (my call, as in r2c).

## Anti-goals

- A new fetch target: data are the URLs or `File`s the caller passes, with their index files.
- A color, label or threshold that means more than the arc class. No arc marks a variant pathogenic, passed or failed.
- Opening igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source. Allowed: the VCF 4.3 to 4.5 specs, the bedtools BEDPE page and the JBrowse 2 public config docs.
- Overview:148 names VCFv4.3 among its published specs. VCF 4.4, VCF 4.5 and the bedtools page are published format pages of the same kind (my call).
- A new track type: `arcs` is an option of `variant`, and `bedpe` is a format of it.
- File names or record values in the `gb` hash or the share link.
- A change at 1 region for a file with no mate and no `arcs` option: same DOM, pixels, events and state.

## Constraints

- Baseline on master `1fe36e2`, Node 22.14.0, gzip 9 of the static closure (`scripts/package-tools.mjs:21-36`):

| File | Now | Row | Cap |
|---|---:|---:|---:|
| `element.js` | 92,117 | 92,160 | 95,232 |
| `index.js` | 90,732 | 91,136 | 95,232 |
| `react.js` | 91,806 | 92,160 | 95,232 |
| `svelte.js` | 91,606 | 92,160 | 95,232 |
| `vue.js` | 91,945 | 92,160 | 95,232 |
| `browser-worker.js` | 36,517 | 36,864 | 41,984 |
| `formats.js` | 21,799 | 22,528 | none |
| `jbrowse.js` | 6,694 | 7,168 | none |
| `cli.js` | 28,850 | 29,696 | none |
| `genome-browser.global.js` | 147,076 | 204,800 | 204,800 |
| `style.css` | 6,498 | 14,336 | 14,336 |
| genome-canvas `genome-worker.js` | 11,565 | 12,288 | none |

- 3d branches from master after the prep PR of item 1 merges. That PR's measured figures replace this table, and the 3d figures count from them.
- `element.js` headroom on master is 3,115: 95,232 less 92,117. The recon's prior report gave 3,372, from the 3c head of 91,860 before PR #65 added 257.
- Stop rule: a measured entry above 95,232 stops the build (overview:111).
- Pick 1 moves the selector with folders behind `import()`, measured at 3,820 bytes on master. The prep PR of item 1 does that already, so pick 1 has nothing left to move.
- So a stop in 3d goes to the maintainer, who picks the next lever (answer of 2026-12-23).
- A worker above 41,984 also stops the build. No pick covers the worker, so the controller asks the maintainer (overview:111).
- Report line: an entry above 94,208 is reported to the maintainer, who decides on a further lever (answer of 2026-12-23). The build goes on. 94,208 is the last size whose next-KiB row stays under the cap (`docs/performance.md:274`).
- Only the maintainer raises a cap (`scripts/check-size.mjs:5`).
- 3d ships static. The lazy prototype `5ce629c` measured `element.js` at 94,292 against 93,882 static, 410 bytes worse. Its worker rose 806 and `formats.js` 1,479.
- All gates run under Node 22.14.0: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- `vcfSpan` (`src/genome/tabix.ts:71-75`) stays as it is. Its callers are `rec` in `src/genome/tabix.ts:77` (the genome-canvas queries), `src/formats/vcf.ts:46`, `src/formats/tabix-file.ts:25` and `src/browser-cli/input.ts:86`.
- The branch is `feat/genome-browser-r3d`, with one PR for the release (overview:44, approved with the overview on 2026-12-17).
- Sonnet implements and reviews each task, and Opus reviews the whole branch.
- Each Workflow run holds at most 8 concurrent agents and 40 in total.
- There is no version bump, and changelog lines go under `## Unreleased` (`CHANGELOG.md:29`).
- The prep PR edits `menu.ts`, `detail.ts`, `dialogs.ts`, `selector.ts`, `names.ts`, `host.ts`, `browser.ts` and `size-budget.json`. 3d branches after it merges, so the plan cites those files as the prep PR leaves them.

## Approaches

The recon of 2026-12-23 built 2 prototypes on `1fe36e2`. Bytes are gzip 9 of the static closure:

| # | Approach | `element.js` | Worker | Status |
|---|---|---:|---:|---|
| 1 | Arcs in the variant track, static, BEDPE on the variant record | 93,882 (+1,765) | 37,407 (+890) | measured, `613ef94` |
| 2 | As 1, with arcs and BEDPE behind `import()` | 94,292 (+2,175) | +806 over 1 | measured, `5ce629c` |
| 3 | As 1, with arcs alone behind `import()` | 94,129 (+2,012) | as 1 | measured, then reverted |
| 4 | A new `sv` track type | not built | not built | ruled out by pick 3 and overview:152 |

Approach 1 is the design (my call). Approaches 2 and 3 cost more because a small lazy module adds a shared chunk of 2,874 bytes. Approach 4 breaks pick 3.

Two build choices of my own sit under approach 1:

- The curve: a required `Painter.curve`, a quadratic Bézier on both back ends, as the prototype measured (my call). The other way, a 17-point polyline through `path`, needs a dash on `path` and writes 17 points per arc into SVG.
- The column: each column draws its own arcs inside `drawVariants` (my call). The prototype ran one pass over all columns from `track-view.ts` and `export.ts`. That pass is 3f's (overview:65). Per-column drawing also gets the column clip of `drawTrack` (`painter.ts:132-145`) and the export path (`export.ts:60`) for free.

The prototype differs from this design in 6 places, and Estimates prices each one:

- It joined arcs across columns; 3d draws stubs instead.
- It gave a same-contig BEDPE row class `sv` over both anchors; 3d gives every row class `bnd` on the anchor in view.
- It read CHR2 and END of a `<TRA>` as a mate; 3d does not.
- It had no arc cap, no strand mapping, no malformed-row message, no readout and no `say` text.
- It drew arcs at the bottom of the track; 3d puts the band on top.
- It drew a symbolic arc over the whole bar; 3d starts it after the padding base.

## Design

The names, files and signatures below are mine (my call). 3e and 3f may extend them in their own specs.

### Config and API shapes

`src/browser/types.ts:5` and `:7` gain one format and one option:

```ts
export type Format='bam'|'vcf'|'gff3'|'gtf'|'bed'|'bedgraph'|'bigbed'|'bigwig'|'fasta'|'twobit'|'bedpe';
export interface TrackConfig{/* ...as today... */
  /** Variant tracks. Unset: arcs for breakend pairs and BEDPE rows when the window holds one. 'on': also DEL, DUP and INV, and the band always. 'off': no band. */
  arcs?:'on'|'off'}
```

`src/formats/vcf.ts:7` gains the SV fields. `mate` keeps its 2 fields and adds 2:

```ts
/** The other end of a breakend (VCF 4.3 section 5.4) or of a BEDPE row. `pos` is 1-based. */
export interface Mate{contig:string;pos:number;
  /** true when this record's bases come first in the join: `t[p[`, `t]p]`, BEDPE strand1 '+'. Unset when not known. */ lead?:boolean;
  /** true when the mate piece runs right of `pos`: `[`, BEDPE strand2 '-'. Unset when not known. */ right?:boolean}
/** One BEDPE anchor: 0-based half-open, with its own strand as given. */
export interface Anchor{contig:string;start:number;end:number;strand:'+'|'-'|'.'}
/** SV fields as given, read from the first ALT. */
export interface Sv{
  /** INFO SVTYPE, else the ALT tag: `<DEL:ME:ALU>` gives DEL. */ type?:string;
  /** INFO END. */ end?:number;
  /** |SVLEN| of the first ALT. */ len?:number;
  /** CIPOS and CIEND: the first 2 values, offsets from POS and from END. */ ci?:[number,number];ce?:[number,number];
  /** MATEID split on commas, EVENT as given, IMPRECISE present. */ mateId?:string[];event?:string;imprecise?:true;
  /** A single breakend (VCF 4.3 section 5.4.9): the side its unknown bases join. */ single?:'left'|'right';
  /** BEDPE rows only: both anchors, sorted by `normContig` then start, so every lookup route gives the same pair. */ anchors?:[Anchor,Anchor]}
export interface VcfRecord{contig:string;pos:number;id:string;ref:string;alt:string[];qual:number|null;filter:string;info:Record<string,string|true>;start:number;end:number;cls:VariantClass;mate?:Mate;sv?:Sv;samples:string}
```

`src/formats/bedpe.ts` is new and exported from `src/formats.ts` with `Mate`, `Sv` and `Anchor`:

```ts
export class BedpeReader{
  constructor(data:Input,index?:Input,o?:Omit<TabixOptions,'format'>&OpenOptions);
  names(sig?:AbortSignal):Promise<string[]>;
  /** One record per row with an anchor in the window, seen from that anchor. `all` keeps every view, for the detail lookup. */
  records(contig:string,start:number,end:number,o?:QueryOptions&{all?:boolean}):Promise<VcfRecord[]>;
  /** Rows that could not be read so far: the count, the first cause, and its 1-based line when the file is in memory. */
  bad():{n:number;why:string;line?:number}|undefined;
}
```

`src/browser/data/arcs.ts` is new. It holds what 3e and 3f reuse:

```ts
export type ArcClass='del'|'dup'|'inv'|'bnd';
/** One end of an arc: a 0-based boundary between 2 bases on a contig of the file. */
export interface End{contig:string;at:number}
/** What an arc joins. `b` is missing for a single breakend, whose `open` side points its stub. `key` is equal for both lines of a breakend pair and for each view of a BEDPE row. */
export interface Ends{c:ArcClass;a:End;b?:End;open?:'left'|'right';key:string}
export function endsOf(r:VcfRecord):Ends|undefined;
/** The rows of a variant track of height h: the band from y 0 to `band`, the 22 px marks strip with glyphs centered at `mark`, and the area from `free` down. Without a band: band 0, mark h/2, free h. */
export interface VariantRows{band:number;mark:number;free:number}
export function variantRows(h:number,on:boolean):VariantRows;
export const ARC_MAX=500,BAND_MAX=40,STRIP=22,BAND_H_MIN=34;
```

The `endsOf` key (my call, the key of prototype `613ef94` `data/arcs.ts` with the feet of this page):

- `key` joins the arc class and the 2 ends, each as its `normContig` contig and its foot, sorted. It holds no ID, MATEID, name or strand.
- So both lines of a breakend pair give one key, with or without MATEID. Both views of a BEDPE row give one key too.
- A BEDPE row and the VCF pair of the same join give one key. The fixture row under BEDPE parse rules pins this.
- A symbolic DEL and a breakend pair with equal feet differ by class, so they keep 2 keys.
- Two events of one class with equal feet share one key and draw one arc, a stated limit.
- Each record of those events keeps its own glyph, keyboard item and detail panel.
- A single breakend keys on its class, its one end and its `open` side.
- `endsOf` returns nothing for a record with one end and no `single`. Examples: a BEDPE row with one known anchor, a bracket that does not parse.
- The BEDPE dedupe key of `records` (BEDPE parse rules) is a row key of anchors, strands and name. It is a separate key.

Smaller shape changes (my call):

- `Painter` (`painter.ts:13-23`) gains a required `curve(x1,y1,cx,cy,x2,y2,stroke,width=1,dash?)`. The canvas calls `quadraticCurveTo`. The SVG writes `<path d="M x1 y1 Q cx cy x2 y2" fill="none">` with `stroke-dasharray` when dashed.
- `Hit` (`painter.ts:36`) gains `i?:number`, the index of the record in `d.records`. Only arc and stub boxes set it.
- `DrawOpts` (`painter.ts:43`) gains `band?:true`, set when the track draws its band.
- `Drawn` (`painter.ts:40`) gains `arcs?:{cls:ArcClass[];drawn:number;omitted:number}`.
- `Cell` (`pane.ts:11-30`) gains `arcs?`, the `Drawn.arcs` of its last draw, set in `TrackView.draw` (`track-view.ts:243-251`) beside `hits`.
- The arc legend items and the omitted note read `Cell.arcs`. So `legend(c)` scans no records, as the 3c legend contract asks (my call).
- `readout` (`painter.ts:128`) gains an 8th argument, `hits:Hit[]`, the hits of the cell's last draw.
- `VariantData` (`data/types.ts:42`) gains `breakends:number`, the records with a mate or a single breakend, counted before the density cut. It also gains `bad?:{n:number;why:string;line?:number}` from `BedpeReader.bad()`.
- `Item` (`items.ts:5`) gains `mate?:string`, the mate locus as `chr2:3,000`.
- `TabixOptions.format` (`tabix-file.ts:12`) gains `'bedpe'`. `TabixFile` gains `dropped():{n:number;line:number}|undefined`, the data lines that `mem()` skipped.

### VCF parse rules

`VcfReader.records` (`vcf.ts:40-51`) runs `svFields` on a record whose class is `bnd` or `sv`, or that has SVTYPE. Every rule reads the first ALT, as `vcf.ts:44` does. Section numbers below come from the version named in each row; the reader takes 4.3 to 4.5 alike (my call).

| Field | Rule | Source |
|---|---|---|
| `type` | INFO SVTYPE, else the tag of a symbolic ALT up to its first colon | VCF 4.3 section 1.4.5; SVTYPE deprecated in VCF 4.4 section 3 |
| `end` | INFO END as an integer | VCF 4.3 section 3; deprecated and computed in VCF 4.5 section 3 |
| `len` | The absolute value of the first SVLEN value | signed in VCF 4.3 section 3; always positive in VCF 4.4 section 3 |
| `ci`, `ce` | The first 2 integers of CIPOS and CIEND; fewer than 2 gives nothing | Number=2 in VCF 4.3 section 3; 2 per ALT in VCF 4.4 section 3 |
| `mateId` | MATEID split on commas | Number=. in VCF 4.3 section 3; Number=A in VCF 4.4 section 3 |
| `event` | INFO EVENT as given | VCF 4.3 section 3 |
| `imprecise` | `true` when the IMPRECISE flag is present | VCF 4.3 section 3 |
| `mate` | From the 4 bracket forms below; a malformed bracket gives no mate | VCF 4.3 sections 1.6.1.5 and 5.4 |
| `single` | A `bnd` ALT with no bracket: 'right' for `G.` and `TCC.`, 'left' for `.A` and `.TGCA` | VCF 4.3 section 5.4.9 |

- The bracket regex is `/^([^[\]]*)([[\]])([^[\]]+):(\d+)\2([^[\]]*)$/`. The greedy contig group takes colons, so `HLA-A*01:01:01:01:123` gives contig `HLA-A*01:01:01:01` and pos 123 (VCF 4.3 section 7.4 allows colons; the test exists at `tests/formats-text.test.ts:169`).
- `lead` is true when group 1, the bases before the first bracket, is not empty. `right` is true when the bracket is `[`.
- A mate contig in angle brackets, `C[<ctg1>:1[` (VCF 4.3 section 5.4.2), keeps the name with its brackets.
- A mate at position 0 or past the contig end is kept (telomeres, VCF 4.3 section 5.4.5). A record at POS 0 stays dropped by `vcf.ts:43`.
- `<BND>`, disallowed in VCF 4.4 (its changelog, section 7.2), has no bracket. It stays class `sv` with no mate.
- CHR2 shows in the INFO table only (my call): no VCF version defines it, and callers write END with different meanings.
- VCF 4.2 could not be fetched by the recon. Its behavior is taken from 4.3.

The 4 bracket forms, with the records of VCF 4.3 section 5.4 figure 1. Check this table against the VCF 4.3 section 5.4 table at build:

| ALT form | Figure 1 record | `lead` | `right` | Join (VCF 4.3 section 5.4) | Strands, this and mate |
|---|---|---|---|---|---|
| `t[p[` | U `13:123456 C C[2:321682[` | true | true | the piece right of p joins after t | `+ -` |
| `t]p]` | W `2:321681 G G]17:198982]` | true | false | the reverse complement of the piece left of p joins after t | `+ +` |
| `]p]t` | V `2:321682 T ]13:123456]T` | false | false | the piece left of p joins before t | `- +` |
| `[p[t` | X `13:123457 A [17:198983[A` | false | true | the reverse complement of the piece right of p joins before t | `- -` |

- The strands follow one convention (my call): `+` when the anchor's bases lie left of the junction, `-` when they lie right of it. A deletion then reads `+ -`, a tandem duplication `- +`, and an inversion `+ +` or `- -`.
- The recon's facts table gave `t[p[` as `+ +`. That table is not consistent across mates: U would call V `+` while V calls itself `-`. This table is.
- The check: the 3 mate pairs of figure 1, U and V, W and Y (`17:198982 A A]2:321681]`), X and Z (`17:198983 C [13:123457[C`), give one strand per breakend from both lines.
- The strands are display text only. Code reads `lead` and `right`.

Symbolic records (my call). The arc spans the affected bases and sits inside the bar the glyph draws:

- The bar spans `r.start` to `r.end` from `vcfSpan`: POS minus 1 to END, else to POS plus |SVLEN|, else the REF length (`tabix.ts:71-75`).
- POS is the padding base of a symbolic allele. VCF 4.3 says so in section 1.6.1.4, and VCF 4.4 and 4.5 in section 3 (SVLEN). The affected bases start at POS plus 1 in all 3 versions.
- So the left foot is the boundary at 0-based `r.start+1`, and the right foot the boundary at `r.end`.
- When END and SVLEN disagree, END wins for both the bar and the arc, because `vcfSpan` takes END first. The INFO table shows both values as given.
- A span of 1 base or less draws no arc. That covers `<DEL>` with END below POS: `vcfSpan` then falls back to the REF length.
- Only DEL, DUP and INV draw an arc. CNV and INS draw none.

### BEDPE parse rules

The bedtools BEDPE page defines the columns. `bedpe.ts` reads them as follows (my call where the page is silent):

| Columns | Meaning | Rule |
|---|---|---|
| 1 to 3 | chrom1, start1, end1 | Required. Starts are 0-based, ends 1-based, so an anchor is 0-based half-open |
| 4 to 6 | chrom2, start2, end2 | Required |
| 7 | name | `id`; `.` gives an empty ID |
| 8 | score | `qual` when it is a finite number, else `null`; the text stays in `info.score` |
| 9, 10 | strand1, strand2 | `+`, `-` or `.`; any other value reads as `.` |
| 11 on | extra columns | `info.field11` and on, as given |

- `info` holds `name`, `score` and `field11` on, as given, and skips `.` values. The strands live in `anchors` only, so the mirrored route gives the same `info` (my call).
- An anchor is unknown when its chrom is `.` or its start is -1, the bedtools conventions.
- A known anchor needs integer start and end with 0 at most start and start at most end. A zero-length anchor draws as 1 base at its start.
- A row with fewer than 6 columns, or a known anchor that breaks that rule, is malformed. It is counted, skipped and reported once per track (Messages).
- A row with no known anchor gives no record and no message: it has nothing to place.
- A row with one known anchor gives one record on that anchor with no mate. It draws its flag and no arc.
- Lines that start with `#`, `track` or `browser` are skipped, through `isMeta` (`tabix-file.ts:23`). The page says nothing on header lines.

The record of a row seen from anchor k, the other anchor being o:

| Field | Value |
|---|---|
| `contig`, `start`, `end` | anchor k |
| `pos` | anchor k start plus 1 |
| `ref` | `.` |
| `alt` | one string: `<o chrom>:<o start+1>-<o end>`, or `<o chrom>:<o start+1>` for 1 base |
| `cls` | `bnd` for every row, on one contig or 2 |
| `mate` | `{contig: o chrom, pos: o start+1, lead, right}` |
| `sv` | `{anchors}`: both anchors with their strands, sorted by `normContig` then start |
| `filter` | `.` |

- Every row is class `bnd` (my call). Class `sv` draws a bar with `<type> <length>` over the record span, and the span holds one anchor only.
- The prototype gave a same-contig row class `sv` over both anchors. That span breaks the route rule below, since a `tabix -p bed` index sees anchor 1 only.

Strand to orientation, for the view from anchor 1 (my call, the convention above). The view from anchor 2 takes each anchor's own strand, so the columns swap:

| strand1 | strand2 | `lead` | `right` | Same join as | Foot on anchor 1 | Foot on anchor 2 |
|---|---|---|---|---|---|---|
| `+` | `-` | true | true | `t[p[` | end1 | start2 |
| `+` | `+` | true | false | `t]p]` | end1 | end2 |
| `-` | `+` | false | false | `]p]t` | start1 | end2 |
| `-` | `-` | false | true | `[p[t` | start1 | start2 |
| `.` | any | unset | from strand2 | none | the anchor midpoint | as above |
| any | `.` | from strand1 | unset | none | as above | the anchor midpoint |

A fixture row pins the table: BEDPE `chr1 999 1000 chr1 5000 5001 . . + -` and the VCF pair `chr1:1000 C C[chr1:5001[` and `chr1:5001 T ]chr1:1000]T` give equal feet, 1000 and 5000, and equal pair keys.

Lookup routes. Both must return the same records for the same window (my call):

- Whole file in memory, plain or gzip up to 64 MiB. `mem()` (`tabix-file.ts:45-67`) holds each row under each known anchor, on one contig or 2.
- `mem()` counts a BEDPE line in `dropped` when it has fewer than 6 columns or a known anchor that does not parse.
- Indexed file, bgzip with `.tbi` or `.csi` from `tabix -p bed`. The index sees columns 1 to 3, so a query finds a row by anchor 1 only.
- Mirrored indexed file: each row written twice, as given and with anchors and strands swapped, then sorted and indexed. A query finds a row by either anchor. The reference gives this recipe as the route for large files.
- Overview:182 says an indexed BEDPE finds a pair from either anchor, through the mirrored file. A plain index cannot, since `tabix -p bed` reads columns 1 to 3 only (my call).
- A plain indexed file finds nothing on a contig that holds anchor 2 only. The index lacks that contig, `fromIndex` throws `noContig` (`tabix-file.ts:102`), and `host.ts:324` returns empty data.
- A row whose anchors both lie outside the window is not found, in every route. A view between the anchors of a large pair shows nothing.
- A view is built from the anchor that overlaps the window. When both do, it is built from the one that starts first.
- Dedupe in `records`: views of one row share a key of both anchors with their strands, and the name. One view is kept per key; the views are equal.
- A mirrored file in memory holds each row 4 times, and dedupe keeps one.
- Two distinct rows with equal anchors, strands and name collapse into one (my call, a stated limit).
- `{all:true}` skips the dedupe and builds a view from each overlapping anchor. `host.ts` `one()` uses it, so the detail lookup finds the view whose key the item holds.
- The route gate compares every field: `contig`, `pos`, `start`, `end`, `id`, `qual`, `cls`, `alt`, `mate`, `info`, `sv.anchors` and the `endsOf` key.
- A set `format:'bedpe'` fixes columns 1 to 3 over the index header (`tabix-file.ts:35` before `:100`).
- With no format set, the index header columns apply as today (my call).

Mirror recipe for the reference, with `<f>` the file name. The `too-large` fix gives the shorter BED command instead (Messages):

```sh
awk -F'\t' -v OFS='\t' '/^(#|track|browser)/{next} $1!="."&&$2>=0{print} $4!="."&&$5>=0{t=$1;$1=$4;$4=t;t=$2;$2=$5;$5=t;t=$3;$3=$6;$6=t;if(NF>=10){t=$9;$9=$10;$10=t}print}' '<f>' | LC_ALL=C sort -k1,1 -k2,2n | bgzip > '<f>.gz' && tabix -p bed '<f>.gz'
```

### Data flow from worker to main thread

- The worker opens a `.bedpe` track in `host.ts` `make` (`:137-177`) with a branch like the VCF one (`:140-151`). It builds a `BedpeReader` through `tabixed` (`:129-133`).
- `variantData` (`host.ts:52-55`) counts `breakends` before the density cut, then cuts records above 5,000 as today. It copies `bad` from `BedpeReader.bad()`.
- `one()` re-reads with `{all:true}` and finds the record by the host `variantKey` (`host-util.ts:42`).
- Records stay plain objects, so `transferList` (`host-util.ts:32-40`) is unchanged.
- No `Gate` applies: the 3c gate is for multi-source tracks only (`host.ts:200`).
- On the main thread, `trackScale` (`browser.ts:65-72`) decides the band once per track. `browser.ts:430` calls it only at 2 or more columns or for a multi-source track, so 3d adds the variant track with a mate to that condition.
- The band shows when `arcs` is not `'off'` and the track is 34 px or taller. It also needs `arcs: 'on'`, or `breakends` above 0 in a column's data (my call).
- Under no `arcs` option the band latches (my call): once it shows, it stays until `arcs` changes or the track reloads. Marks then do not jump, 9 px at the 40 px default, as a pair enters or leaves the fetched window.
- Then every column draws the band, and `trackScale` adds `band: true` to each column's options.
- Without a band, `trackScale` gives a variant track the options it gives on master: `undefined` at 1 region, the density scale at 2 or more (`browser.ts:70`).
- `DRAWN` (`browser.ts:49`) gains `arcs`, so an `arcs` change redraws from data in hand and fetches nothing (my call).
- The browser emits `bedpeBad` once per track for its life, through a set like `mbad` (`browser.ts:90`, `:462`).

### Drawing

The variant row model (my call). The band sits on top so 3e can put its matrix under the marks strip, as the overview appendix line 3e asks:

- `variantRows(h,on)`: with a band, `band = min(40, h-22)`, `mark = band+11`, `free = band+22`.
- The strip is 22 px: the 14 px glyph of the UI spec (`2026-12-06-genome-browser-ui.md:705`) and 4 px above and below it.
- The band needs `band` of 12 px or more, so a track under 34 px draws no band. Its marks stay at h/2.
- The 3 sources of the recon gave 3 strip sizes: 11 px from the bottom (prototype), a bottom 20 px and about 24 px. None put the band on top, which 3e needs.

| Track height | `band` | Strip | `mark` | `free` | Arc height at most |
|---:|---:|---|---:|---:|---:|
| 24 (`HEIGHT_MIN`) | 0, no band | none | 12 | 24 | none |
| 34 | 12 | 12 to 34 | 23 | 34 | 6 |
| 40 (variant default) | 18 | 18 to 40 | 29 | 40 | 12 |
| 50 (variant large) | 28 | 28 to 50 | 39 | 50 | 22 |
| 70 (default with arcs) | 40 | 40 to 62 | 51 | 62 | 34 |
| 88 (large with arcs) | 40 | 40 to 62 | 51 | 62 | 34 |

- The default height is 70 px, 88 px large, when `arcs` is `'on'` or the format is `bedpe` (my call). Otherwise `HEIGHT` and `HEIGHT_LG` stay at 40 and 50 (`track-view.ts:19`). A set `height` wins.
- `drawVariants` (`draw/variant.ts:20-40`) draws glyphs at `mark` instead of `h/2` (`:27`) when `o.band` is set, and calls `drawArcs` first.
- The density branch (`:22-26`) is unchanged. Above 5,000 records in the fetched window no arc draws (`host.ts:54`, `data/features.ts:4`).

Arc candidates in one column (my call):

- A record is a candidate when `endsOf` gives ends and one end lies in the column view, on the column contig by `normContig`.
- Under no `arcs` option only class `bnd` draws: breakend pairs, BEDPE rows and single breakends. Under `'on'` all 4 classes draw.
- One arc draws per `key` in the column, so the 2 lines of a pair, and 2 views of a BEDPE row, draw once.
- That arc takes the first record of its key in `d.records` order (my call). That record gives the hit its `i`, and the arc its IMPRECISE dash and CI bars.
- The arc draws at 3 px when the selected record has its key (my call). Either line of a pair selects it.
- Feet are 0-based boundaries. A breakend's own foot is POS when `lead`, else POS minus 1. Its mate foot is p minus 1 when `right`, else p.
- A single breakend's foot is POS when `single` is 'right', else POS minus 1 (my call).
- With `lead` or `right` unset, the foot is POS minus 1 or p minus 1. BEDPE feet follow the strand table above.
- Feet of a symbolic DEL, DUP or INV: `r.start+1` and `r.end`, from the rule in VCF parse rules.
- At most `ARC_MAX`, 500, draw per column, the longest first by pixel distance (my call, from the recon's variant report). A stub counts as infinitely long.
- The rest are counted as omitted. The legend note gives the count (UI).

The arc rule (my call):

- x of a boundary `at` is `(at - v.start) * v.width / (v.end - v.start)`. The feet stand on y = `band`.
- An arc is a quadratic: from foot A to foot B, control point at the midpoint x and y = `band - 2 * ah`. Its apex rises `ah` above the feet.
- `ah = min(band - 6, 6 + 0.35 * |xB - xA|)`, so the apex stays 6 px under the track top.
- A true arc draws when the other foot lies within one column width of the view, x from -W to 2W. The column clip cuts the part outside.
- Farther than that, the end draws a stub. A quadratic that long would hug the baseline in view, since its apex lies far outside.
- Stroke 1.5 px, 3 px for the selected record, alpha 1. An IMPRECISE record draws dashed, `[4, 3]`.
- Arcs draw widest first, so a short arc stays on top and its hit wins in `lastHit` (`painter.ts:39`).
- CIPOS and CIEND draw as a 2 px bar on the baseline (my call). It runs from the foot plus the first offset to the foot plus the second.

Stubs (my call):

- A stub is a quadratic from the foot to 14 px aside and `sh = min(16, band - 6)` up, with its control 5 px aside at that height.
- Its side: toward the mate on the same contig. On another contig, toward the junction side: right when `lead`, left when not, right when unset.
- A single breakend draws its stub toward its `open` side and no label. Its flag glyph still draws in the strip.
- An end with a mate draws the label `<mate contig>:<mate pos>` 3 px past the stub tip, `min(c.textXs, 11)` px in `c.muted`.
- A label that overlaps one drawn before in the column is skipped.
- A `<ctg1>` mate draws the label as given and links nowhere. A mate contig that the assembly lacks draws the same stub and label.
- A mate at position 0 or past the contig end puts its foot at the contig edge.

Columns (my call):

- Each column draws its own arcs inside `drawTrack`, which clips it to `[0, v.width] x [0, h]` (`painter.ts:132-145`).
- An end in another column of the pane draws a stub and a label in each column. 3f's pass replaces those stubs with a link.
- The band shows in every column of a track when it shows in one.
- `export.ts` needs no change: `paintFigure` draws each column through `drawTrack` (`export.ts:60`).

Colors (my call). An arc takes one of 4 variant tokens, so no token is added:

| Arc class | Token | Light on bg | Dark on bg | Legend label |
|---|---|---:|---:|---|
| `del` | `--ak-var-del` | 3.42 | 7.49 | `DEL arc` |
| `dup` | `--ak-var-ins` | 8.22 | 3.94 | `DUP arc` |
| `inv` | `--ak-var-sv` | 11.84 | 3.82 | `INV arc` |
| `bnd` | `--ak-var-bnd` | 6.10 | 12.92 | `BND arc`, or `BEDPE pair` on a BEDPE track |

- Contrast is against `--ak-bg`, `#fff` light and `#172333` dark, at alpha 1. The least is 3.42, light `del`.
- At alpha 0.5, 6 of the 8 fall under 3:1, light `del` lowest at 1.79. At 0.9 light `del` is 3.00. So arcs draw at alpha 1.
- The 4 tokens are 4 of the 6 variant classes, which stand 14.3 or more apart in OKLab under deuteranopia and protanopia (UI spec :791).
- Legend items are `ColorKey` entries with `mark: 'line'` (`painter.ts:31`), from `TrackView.legend` (`track-view.ts:90-94`).

Hits (my call), in column coordinates with `key` the draw `variantKey` (`draw/variant.ts:7`) and `i` the record index:

- An arc under 16 px wide gets one box. It spans the left foot minus 4 to the right foot plus 4, and the apex minus 4 to the baseline plus 2.
- A wider arc gets 8 boxes that tile it, as the junction arcs do (`draw/alignment.ts:229-249`). Box k bounds the curve from t = k/8 to (k+1)/8, padded 3 px.
- A stub gets one box 14 px wide and `sh + 4` px high.
- Arc and stub boxes are pushed before the glyph boxes, so a glyph wins over an arc at its foot.

SVG export: `SvgPainter.curve` writes one `M ... Q ...` path per arc, with `stroke-dasharray="4 3"` when dashed. The 200,000-rect cap (`painter.ts:25`) does not count paths.

### UI

Track menu (`menu.ts:83-158`). The variant type has no rows today; it gains one row and a note (my call):

- `Arcs`, a segmented control: `Auto`, `On`, `Off`. `Auto` clears the option.
- Note: `Auto joins breakend pairs and BEDPE rows. On adds deletions, duplications and inversions. Up to 500 per region, at 5,000 records or fewer in the window.`
- The feature branch at `menu.ts:115-116` is the model.

Legend (`footer.ts:31-46`, groups at `browser.ts:409`):

- The variant group lists the arc `ColorKey`s drawn in any column, after the glyph keys.
- Notes, plain text (my call):
  - `N arcs not drawn: 500 draw per region, longest first`, when a column omitted any.
  - `Arcs show at 5,000 records or fewer in the window`, when density applies and either the data has `breakends` or `arcs` is `'on'`.
  - `Arcs need a track 34 px or taller`, when the band would show but the track is shorter.

Pointer readout (`readout`, `painter.ts:117-130`), a variant branch (my call):

- The owner table names 3e as the user of the 3c readout (overview:55). The 3c spec planned the variant branch for 3e.
- 3d adds the variant branch for arcs, since later releases may extend a shared piece (overview:49). 3e extends it for matrix cells (my call).
- The contract comment at `painter.ts:119` already reads "Contract for 3d and 3e".
- `browser.ts:286` passes the cell's hits. The branch runs `lastHit` over them and returns `[]` unless the box has `i`.
- So it reads one record by index and scans no records, as the contract asks. The contract comment gains this hit rule.
- Lines, at most 4 of the 12 allowed, in the arc color:
  - `<ID or class>: <contig>:<pos> to <mate contig>:<mate pos>`, or `<ID or class>: <contig>:<pos>, single breakend, open to the <side>`.
  - `<n> bp apart`, on one contig; `other contig` otherwise. For DEL, DUP and INV: `<n> bp`, the foot distance.
  - `IMPRECISE, CIPOS <a>,<b>, CIEND <a>,<b>`, the parts that are set.
  - `Join: <text>`, the join text below, when `lead` and `right` are set.
- A pointer over a glyph without an arc box still gives no lines, as on master.

Detail panel (`detail.ts:112-122`) (my call). The INFO table at `:120` already lists SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT and IMPRECISE as given, so no row repeats them. New rows after `Mate`:

| Row | Shown when | Text |
|---|---|---|
| `Join` | `lead` and `right` set | the join text of the bracket form, below |
| `Strands` | `lead` or `right` set | `+ -`, from the bracket form table; `.` for an unset side |
| `Breakend` | `single` set | `single, open to the right` or `left` |
| `This anchor`, `Other anchor` | BEDPE | each as `chr1:1,000-1,100 (+)`; the other anchor is a link through `link` (`detail.ts:95-98`). Both routes show the same rows |

Join texts, with `<mate>` the mate locus. They come from one template of 3 parts, as in the prototype:

- `t[p[`: `after this base: <mate> and the bases to its right`.
- `t]p]`: `after this base: <mate> and the bases to its left, reverse complemented`.
- `]p]t`: `before this base: <mate> and the bases to its left`.
- `[p[t`: `before this base: <mate> and the bases to its right, reverse complemented`.
- A BEDPE row takes the text of its strand pair, from the strand table.

Other panel rules:

- A BEDPE record gets the subtitle `pair, <this anchor> to <other anchor>`, in place of `<class>, <REF> to <ALT>`.
- `link` renders plain text when `canonical` fails, so a mate contig the assembly lacks shows as text.
- Nothing in the panel names a derived type, and `tests/browser-ui.test.ts:368` keeps asserting no `pathogenic|benign`.

### Keyboard and screen reader

- `itemsOf` (`items.ts:14-18`) also keeps a variant record whose arc foot lies in the view on the column contig (my call). `itemsFor` (`browser.ts:638-641`) then keeps it when its key is in the last draw's hits.
- So `]` and `[` reach the record a drawn arc carries, even when its glyph lies outside the view. Enter opens its detail, and a click on its arc does too (`browser.ts:681`).
- The arc carries the first record of its key (Drawing). The other line of a pair is reached through its own glyph when that shows (my call).
- `say` (`browser.ts:642`) adds `, mate <contig>:<pos>` when the item has a mate, or `, single breakend`. Example: `bnd1, bnd, chr1:10,000-10,000, mate 2:3,000, item 3 of 9`.
- Arcs have no keyboard path of their own: the record is the keyboard target (my call). The pointer readout and the say text carry the same ends.
- The UI spec keyboard row for `]` and `[` (UI spec :762) names these records. The Enter text stays 3c's.

### Messages

Each new text is a `Msg` in `src/browser/msg.ts`, listed in `msgs.ts`, in the 3-part style. The name and parts are mine (my call):

| Msg | What | Cause | Fix begins |
|---|---|---|---|
| `bedpeBad(file,n,why,line?)` | `<n> rows of <file>` | cannot be read as BEDPE (`<why>`), so they draw nothing | Each row needs chrom1, start1, end1, chrom2, start2, end2, tab-separated, with -1 for an unknown position. This prints the first one: `sed -n '<line>p' '<file>'` when the line is known |

- It is a `format` error with the `trackId` of the track, emitted once per track for the life of the browser, as `modsBad` is (`browser.ts:462`).
- `badKey` (`msg.ts:17`) covers a wrong `arcs` value: `tracks[0].arcs: "x" is not 'on' or 'off'`, example `arcs: 'off'`.
- `arcs` on a track that is not a variant track stays and does nothing, as `modThreshold` does on a track without the mode (my call).
- The `Cannot tell the format` fix (`config.ts:71`) lists `.bedpe` among the suffixes.
- `TBX` (`errors.ts:16`) gains `bedpe:'bed'`, so `noIndex` gives `tabix -p bed '<file>'`.
- `FIX.tooLarge` (`errors.ts:26-31`) gives the BED command for `bedpe` through `TBX` (my call). That file finds pairs from anchor 1; the reference gives the mirror recipe.
- `errors.ts` is in the entry, the worker and `formats.js`. The 251 characters of the recipe would cost each of them.
- A mate contig that the assembly lacks is not refused input, so it gets no `Msg` (my call). The record draws and its link shows as text.
- A VCF record whose SV fields do not parse draws as on master and gets no `Msg` (my call). Its INFO table shows the values as given.
- The legend notes above are plain text, which overview:149 allows.

### Limits

The 5,000 and the 64 MiB come from master. Every other value is mine (my call).

| Limit | Value | Where |
|---|---:|---|
| Arcs drawn per column | 500, longest first | `ARC_MAX`, `data/arcs.ts` |
| Records in the fetched window for arcs | 5,000; density above | `DENSITY_ABOVE`, `data/features.ts:4` |
| Band height | min(40, h - 22) | `variantRows` |
| Track height for a band | 34 px or more | `BAND_H_MIN` |
| Marks strip | 22 px | `STRIP` |
| Arc apex under the track top | 6 px at least | `drawArcs` |
| A true arc's far foot | within one column width of the view | `drawArcs` |
| Stub | 14 px wide, min(16, band - 6) px high | `drawArcs` |
| Hit boxes per arc | 1 under 16 px wide, else 8 | `drawArcs` |
| Readout lines for an arc | 4 | `readout` |
| Mates per record | 1, from the first ALT | `svFields` |
| BEDPE whole file | 64 MiB inflated | `plain`, `tabix-file.ts:22` |
| BEDPE line | 16 MiB | the text line cap, `limits.ts` |

### Session and state

- `STATE_KEYS` (`session.ts:9`) gains `arcs`, the only new state key (my call).
- `ALLOWED` (`config.ts:121`) gains `arcs: ['on', 'off']`, so `ENUM` (`session.ts:12`) checks it.
- It is written only when set. The hash carries no BEDPE file name, anchor or record value.
- `TrackView` (`track-view.ts:104-112`) drops an `arcs` value outside `ALLOWED`, as it does for `junctions`.
- `setState` with `arcs: 'on'` on a BEDPE track keeps the value and draws as `'on'`.
- `exportSession` needs no change: a BEDPE track is a URL or `File` like a VCF track.

### JBrowse import

`src/browser/jbrowse.ts` maps BEDPE from the JBrowse 2 public config docs (my call):

- `ADS` (`jbrowse.ts:74`) gains `BedpeAdapter: {key: 'bedpeLocation', type: 'variant', format: 'bedpe'}`, with no `idx`: the adapter reads no index.
- `FMT_AD` (`:82`) gains `bedpe: 'BedpeAdapter'`, so a bare `uri` ending in `.bedpe` or `.bedpe.gz` infers it (`:85`).
- The `columnNames` slot (default `[]`) gets a new `SKIP` kind: `column names do not map; the browser names columns 7 to 10 name, score, strand1 and strand2, and later ones field11 and on`.
- A track that imports as `variant` and whose `displays` hold a `LinearPairedArcDisplay` or `LinearArcDisplay` gets `arcs: 'on'`. A feature track with an arc display gets nothing.
- Their slots stay skipped under the `displays` kind (`:34`, `:172`): `color` (JEXL), `lineWidth` (3), `minScore` (0), `thickness`, `label`, `arcHeight`, `caption` and `displayMode` (`arcs` or `semicircles`).
- `ORD.trk` (`:219`) gains `arcs` after `scale`.
- `tests/jbrowse-import.test.ts` gains a config with a `BedpeAdapter`, a `columnNames` slot and a `LinearPairedArcDisplay`.

### CLI check

- `TXT` (`src/browser-cli/check.ts:23`) gains `bedpe`. A plain BEDPE above 64 MiB then fails with `ckPlain` (`check.ts:48`), as BED does.
- A `.bedpe.gz` probes `.tbi` then `.csi`, through `indexCandidates` (`config.ts:16-22`). The 7 check names (`check.ts:14`) stay.
- `prep` gains no BEDPE support (my call). It would need 7 table edits and a mirror writer (`src/browser-cli/input.ts:12-17`, `prep.ts:21` and `index-write.ts:14` in the same folder).
- `tests/cli-check.test.ts` gains a `.bedpe.gz` with a `.tbi` that passes.

### Config inference

- `FMT` (`config.ts:11`) gains `[/\.bedpe(\.b?gz)?$/, 'bedpe']`. `/\.bed(\.b?gz)?$/` cannot match `.bedpe`, so order does not matter (my call).
- `TYPE` (`config.ts:12`) maps `bedpe` to `variant`. `FORMAT` (`track-view.ts:28`) gives the label `BEDPE`.
- A `{text, format: 'bedpe'}` track loads in memory.

| Suffix | Type | Index tried, in order |
|---|---|---|
| `.bedpe` | variant | none, loaded whole |
| `.bedpe.gz`, `.bedpe.bgz` | variant | `.tbi`, `.csi` appended |

### Interfaces for 3e and 3f

3e and 3f reuse these, and may extend them in their specs:

- `VcfRecord.mate`: `contig`, `pos`, `lead`, `right`. 3f opens the split view at the mate.
- `VcfRecord.sv`: `ci`, `ce` and, for BEDPE, `anchors`. 3f widens its 1 kb pane to cover them plus 100 bp (overview:182).
- `endsOf(r)` and its `key`. 3f's pass after the column loop (`track-view.ts:245-249`) joins the 2 stubs of one key across columns.
- `variantRows(h, on)` and `band`, `mark`, `free`. 3e draws its matrix from `free` down and keeps the strip at `mark` above it (overview appendix, line 3e).
- `Hit.i` and the `readout` hits argument. 3e's readout may resolve a matrix cell the same way.
- `VariantData.breakends`. The band rule reads it.

### Files and hunks

Every file 3d edits, and the part it owns:

| File | Hunk 3d owns |
|---|---|
| `src/formats/vcf.ts` | `Mate`, `Anchor`, `Sv`; `svFields`; the bracket regex in place of `:47` |
| `src/formats/bedpe.ts` (new) | the row map, strand table, views, dedupe, `bad()` |
| `src/formats/tabix-file.ts` | `format: 'bedpe'` in `:12` and `COLS` (`:20`); both anchors in `mem()`; `dropped()` |
| `src/formats/errors.ts` | `TBX.bedpe` |
| `src/formats.ts` | exports `BedpeReader`, `Mate`, `Sv`, `Anchor` |
| `src/browser/types.ts` | `'bedpe'` in `Format`; `arcs` in `TrackConfig` |
| `src/browser/config.ts` | `FMT`, `TYPE`, the suffix list at `:71`, `ALLOWED.arcs`, the `arcs` check |
| `src/browser/session.ts` | `arcs` in `STATE_KEYS` |
| `src/browser/host.ts` | the BEDPE branch of `make`; `breakends` and `bad` in `variantData` |
| `src/browser/data/types.ts` | `VariantData.breakends` and `bad` |
| `src/browser/data/arcs.ts` (new) | `ArcClass`, `End`, `Ends`, `endsOf`, `variantRows`, the limits |
| `src/browser/draw/arcs.ts` (new) | `drawArcs`: arcs, stubs, labels, CI bars, hits |
| `src/browser/draw/variant.ts` | glyphs at `mark`; the `drawArcs` call |
| `src/browser/painter.ts` | `curve` on both painters; `Hit.i`; `DrawOpts.band`; `Drawn.arcs`; the `readout` branch and contract text |
| `src/browser/items.ts` | `Item.mate`; a record with an arc foot in view |
| `src/browser/track-view.ts` | the heights 70 and 88; `FORMAT.bedpe`; arc legend items; `arcs` cleaning; `Cell.arcs` set in `draw` |
| `src/browser/pane.ts` | `Cell.arcs` |
| `src/browser/browser.ts` | `DRAWN`; `trackScale` and `:430`; hits to `readout`; `say`; legend notes; the `bedpeBad` emit |
| `src/browser/detail.ts` | the `Join`, `Strands`, `Breakend` and anchor rows; the BEDPE subtitle |
| `src/browser/menu.ts` | the variant `Arcs` row and note |
| `src/browser/msg.ts`, `msgs.ts` | `bedpeBad` |
| `src/browser/jbrowse.ts` | `ADS`, `FMT_AD`, the `columnNames` skip, the arc displays, `ORD.trk` |
| `src/browser-cli/check.ts` | `bedpe` in `TXT` |
| `scripts/browser-fixtures.sh`, `.mjs` | modes `svs` and `arcs` |
| `scripts/genome-browser-benchmark.mjs` | `arcs8`, `bedpe8`, the ungated row, the file guard |
| `packages/genome-browser/size-budget.json` | the measured rows |
| `src/genome/tabix.ts`, `src/genome/contigs.ts` | none: `vcfSpan` and `normContig` are imported only |

`src/genome/` stays unedited, so genome-canvas `genome-worker.js` stays at 11,565 bytes. The test doubles and docs are listed below.

### Docs to update

- `docs/reference/genome-browser.md`:
  - Inference table (`:82-98`): one new row for `.bedpe`, `.bedpe.gz` and `.bedpe.bgz`. The existing rows stay, since `tests/docs-genome-browser.test.ts:68-69` pins them.
  - Formats (`:100-110`), Variant row (`:106`): `VCF, BEDPE`, the arc band, the mirrored file route and its limit.
  - A new `### Options of release 3d` after the 3b table (`:169-176`), with one row for `arcs` in the 6-column shape.
  - Limits (`:204`): 500 arcs per region, the 5,000-record switch, the 34 px floor.
  - Keyboard (`:307`): `]` and `[` reach records whose arc shows; the readout of an arc.
  - Errors (`:387-417`): what `bedpeBad` means, and the BEDPE line of the `too-large` commands.
  - Session and sharing (`:431-441`): `arcs` in state.
  - Appearance, the legend sentence (`:481`): the 4 arc labels and the 3 notes.
  - Readers (`:503-505`): `BedpeReader`, and the `Mate`, `Sv` and `Anchor` types of `formats.js`.
- `docs/reference/genome-browser-guide.md`: a BEDPE and SV example inside the "Write the config" section, so `SECTIONS` stays at 14 (my call). Its config block loads against the fixture mock of `tests/docs-genome-browser-guide.test.ts:124-146`, which gains the `svs/` files.
- `docs/reference/genome-browser-cli.md`: the check row (`:141`) lists BEDPE among the text formats; the import table gains a `BedpeAdapter` row.
- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`:
  - Section 1 tokens (`:70-75`): the usage text of `--ak-var-del`, `-ins`, `-sv` and `-bnd` names its arc class.
  - Section 4, Footer row (`:581`): the keys `DEL arc`, `DUP arc`, `INV arc`, `BND arc` and `BEDPE pair`, and the 3 legend notes.
  - Overview:150 asks each release to record its keys in the UI spec. 3c recorded its source and ramp keys in that row.
  - Section 4, Track menus (`:599`): the Variant row `none` becomes the `Arcs` row and its note.
  - Section 4, Detail panel content (`:606`): the `Join`, `Strands`, `Breakend` and anchor rows, and the BEDPE subtitle.
  - Section 5, Data palette (`:705`): arcs, stubs, CI bars, dash and the band.
  - Section 7, Keyboard map (`:762`): the `]` and `[` row; section 9 (`:791`): the 3.42 least contrast of arcs.
- `docs/performance.md`: a `### Release 3d gates` section with the 2 gates, `31 of 31`, and the size rows.
- `CHANGELOG.md`: lines under `## Unreleased`, in the one `### Added: @nuin/genome-browser` heading.
- `CLAUDE.md`: `11 files in src/formats/ and src/browser/ import` becomes 14, since `bedpe.ts`, `data/arcs.ts` and `draw/arcs.ts` import `normContig`. The reader list gains BEDPE.
- `docs/source-similarity-audit.md`: a `### Release 3d files` section with the counts and spans of the screen, after the run of item 2.
- `package.json` `files`: `docs/genome-browser-benchmark-results-3d.json` and `docs/source-similarity-results-browser-3d.json`.

### Tests and fixtures

Fixtures, from a new mode `svs` of `scripts/browser-fixtures.sh` (modes at `:2`, `:6`) and a flag `--svs` of `browser-fixtures.mjs` (my call):

- `need="node bgzip tabix bcftools"`, seed 20261217. The flag takes no value, so the `rv` parse at `.mjs:6` needs no change.
- Output in `tests/fixtures/browser/svs/`, under 64 KiB. The whole fixture set stays under 3 MiB (`tests/browser-fixtures.test.ts:146-149`).
- `svs.vcf`, contigs chr1 40,000 and chr2 12,000, about 30 records:
  - a precise `<DEL>` with END; an IMPRECISE `<DEL>` with CIPOS and CIEND; a `<DUP>` with SVLEN only; an `<INV>`;
  - a symbolic `<INS>` with SVLEN and a sequence insertion;
  - 4 same-contig BND pairs, one per bracket form, with MATEID; one far pair at 1,000 and 38,000; one pair from chr1 to chr2;
  - a BND without MATEID; a BND with an orphan MATEID; a MATEID with 2 IDs; an IMPRECISE BND with CIPOS;
  - single breakends `A.`, `.A`, `.TGCA` and `TCC.`;
  - `<DEL>` with END below POS; `<DEL>` at 20,000 with END=21000 and SVLEN=-500;
  - a mate named `1` (the `normContig` alias), one on `chrUn` (absent), one at position 0, and one `<ctg1>` mate;
  - a 2-ALT record with 4 CIPOS values; a DEL with SVLEN=500 beside one with SVLEN=-500; a multi-ALT BND with 2 mates;
  - the deletion-like pair `chr1:1000 C C[chr1:5001[` and `chr1:5001 T ]chr1:1000]T`.
- `svs.bedpe`, 10 columns and 2 extra on one row, sorted `-k1,1 -k2,2n`:
  - a same-contig row; a row from chr1 to chr2; a row with anchor 1 on chr2; `.` name, score and strands;
  - a zero-length anchor; a row with anchor 2 unknown (`.` and -1); 2 malformed rows; a `#` comment and a `track` line;
  - the row `chr1 999 1000 chr1 5000 5001 . . + -`.
- `svs.bedpe.gz` with `.tbi`, the plain index, and `svs.mirror.bedpe.gz` with `.tbi`, built by the mirror recipe.
- Expected values by routes that do not use this code:
  - `bcftools query -f '%CHROM\t%POS\t%ID\t%REF\t%ALT\t%INFO/SVTYPE\t%INFO/END\t%INFO/SVLEN\t%INFO/MATEID\t%INFO/CIPOS\t%INFO/CIEND\t%INFO/IMPRECISE\n'` over `svs.vcf.gz`;
  - `tabix` region output of each file for 6 windows, with the empty output of the plain BEDPE on its anchor-2 contig;
  - `planted.json`, tied to the `bcftools` text as `tests/browser-fixtures.test.ts:99` does, and sha256 of each text input.
- `tests/fixtures/browser/variants.vcf` stays as it is: 49 records are pinned (`tests/formats-text.test.ts:72`, `:156-190`, and 9 more sites).

Vitest, `worker: false`:

- `formats-text`: each `svs.vcf` record's `mate` and `sv` against `bcftools` text; plain and bgzip readers equal; the 6 figure-1 lines as text, with the strand consistency check; CIPOS arity; SVLEN sign; colons; `<ctg1>`; position 0.
- `formats-text`, BEDPE: the row map, unknown anchors, the zero-length anchor, the strand table, meta lines, `field11`, `bad()` with its line.
- Routes: the in-memory `svs.bedpe` and the mirrored indexed file return equal records for all 6 windows. The plain indexed file equals them on anchor-1 windows and returns none where `tabix` printed none.
- `browser-data`: `endsOf` feet per form and per BEDPE strand pair; equal keys for both lines of a pair and for the BEDPE row against the VCF pair; 2 keys for a `<DEL>` and a breakend pair with equal feet; `variantRows` at 24, 34, 40, 50, 70 and 88.
- `browser-draw`, through the `Rec` painter:
  - arc color equals `c.variant[...]` by class; the cap of 500 longest first; the omitted count; widest first;
  - dash under IMPRECISE; CI bars; stub sides; the one-column-width rule; no band under 34 px; glyph counts unchanged at `tests/browser-draw.test.ts:136-152`;
  - SVG: one `Q` path per arc and `stroke-dasharray="4 3"`.
- `browser-config`: `.bedpe`, `.bedpe.gz`, `.bedpe.bgz`; index candidates; the `arcs` message; `arcs` kept on a signal track.
- `browser-worker`: `svs.vcf.gz` and the 3 BEDPE files through `TrackHost`; `one()` finds both views; `breakends`; empty data on the anchor-2 contig of the plain index.
- `browser-ui` (near `:374`): the `Arcs` menu row; readout lines on an arc box; the `say` text; a click on an arc opens its record; stub label; chr1 to chr2; orphan MATEID; single breakend; legend items and the 3 notes; `bedpeBad` once per track.
- `browser-session`: `arcs` round trips in the hash; the `ALLOWED` loop at `:498` covers it.
- `jbrowse-import`, `cli-check` and `messages`: as in their sections.
- The test painters gain `curve`: 12 doubles (recon section 8.2) in the 12 files the prototype touched, `browser-draw`, `-frames`, `-highlights`, `-junctions`, `-mods-draw`, `-mods`, `-multi-signal`, `-pairs`, `-reads`, `-tags`, `-size` and `formats-fuzz`.
- Tests that pin today's shapes and change on purpose:
  - `formats-text.test.ts:178` and one more: `mate` gains `lead` and `right`.
  - `browser-reads.test.ts:764`: `ALLOWED` gains `arcs`. `browser-ui.test.ts:110`: the variant menu gains a row.
  - `docs-genome-browser.test.ts:79-83` counts the importing files in code, so the CLAUDE.md sentence must say 14.
  - `docs-genome-browser.test.ts:415-424` (3b) and `:449-455` (3c) read the live `size-budget.json`. Each compares its rows to its cap instead, and the new 3d test reads the live file (my call).
- Records with a mate draw the band under no option. A grep of the loci of tests with a VCF track finds 3 whose window holds a mate:
  - `tests/browser-view.test.ts:548`, `chr1:1001-25000`, which holds `bnd1` of `variants.vcf` at chr1:10,000;
  - `tests/browser-highlights.test.ts:319`, the SVG export test at the default locus;
  - `tests/browser-ui.test.ts:375`, over the BND at `:23`.
- The builder re-pins each that changes in its own commit, with the reason, and adds any other the suite shows.
- `tests/fixtures/browser/one-region.json` stays byte for byte: its fetched window, chr1:4,000-7,000, holds `del2` and no mate.

Docs tests, a new `describe('genome browser release 3d docs')` in `tests/docs-genome-browser.test.ts`:

- The `arcs` row: exactly 1 row with 6 or more ` | ` cells, quoting `e[0].message` of `checkConfig` with a wrong value, as `:352-356` does for 3b.
- The 2 gates of the frozen `docs/genome-browser-benchmark-results-3d.json`, exact values, and `31 of 31`, as `:437-447` does.
- The size rows: size at most the `size-budget.json` row, at most the cap.
- The UI spec holds the `Arcs` menu row; the Unreleased section holds `arcs`, `BEDPE`, `Mate.lead`, `Painter.curve` and `bedpeBad`, passes `BAN` and has one Added heading.
- After the screen of item 2: a copy of `:399-414` for the 3d files and `docs/source-similarity-results-browser-3d.json`.

Playwright, a new `tests/genome-browser-svs.spec.ts` in the style of `tests/genome-browser-mods.spec.ts`, Chromium and WebKit:

- An `svs.vcf.gz` track and an `svs.bedpe` track. A canvas pixel on a computed arc point reads the arc color within 2 per channel.
- A click on an arc opens the detail with the `Mate` link; `]` reaches a record and the live region names its mate.
- Menu `Arcs` `Off` removes the band: the same pixel reads the background.
- Axe in light and dark at 1280 and 400 px with `setLegacyMode(true)`. The spec skips under `AK_STATIC_PREVIEW`.

Benchmark, `scripts/genome-browser-benchmark.mjs` (29 gates today):

- A new fixture mode `arcs` writes 3 bench files into `.bench/browser/`, on chr1 of 30,000 bp, bgzipped with `.tbi`:
  - `arcs.vcf.gz`: in each 3 kb window of chr1:1-24,000, 400 BND pairs, 125 DEL and 125 DUP, all with both ends inside the window. That is 650 keys a window, 8,400 records in all, and at most 3,150 in a fetched window;
  - `arcs.bedpe.gz`: 650 rows a window with both anchors inside it, 5,200 rows, mirrored to 10,400 lines;
  - `arcs-dense.vcf.gz`: 2,400 BND pairs with both ends in chr1:1-30,000, 4,800 records.
- The generator writes the keys per window to `.bench/browser/arcs.json` (my call). The planted counts replace the recon's 3,000 pairs, which did not fix the keys per column.
- The benchmark runs `browser-fixtures.sh arcs .bench/browser` when `arcs.vcf.gz` is missing. That guard is its own, since `:32` checks `reads.bam` only.
- `arcs8` (my call): `arcs.vcf.gz` with `arcs: 'on'`, `win(8, 3000)`, `pan(0, 30000)`, pan p95 at most `lim`.
- `bedpe8` (my call): `arcs.bedpe.gz`, the same windows and pan.
- `ok` for both also needs the `quadraticCurveTo` calls of one settled redraw to equal 8 x min(500, keys per window): 4,000. The page counts calls by wrapping the context method, so the entry carries no hook.
- An ungated row: `arcs-dense.vcf.gz` in 1 region of 30 kb, first draw ms and pan p95, with 500 of about 2,400 arcs drawn.
- `lim` is max(16, 1.1 x refresh interval) (`:321-323`). The gate count goes from 29 to 31.
- Results are frozen in `docs/genome-browser-benchmark-results-3d.json` after a run on a quiet machine, with a 1-minute load of 16 or less.

## Acceptance gates

At the branch head, under Node 22.14.0:

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass or the RR-8 timeout only; CI passes.
- `npm run benchmark:genome-browser`: 31 of 31 gates, the 29 of today, `arcs8` and `bedpe8`.
- `npm run check:size` and the cap test: each entry at most 95,232, `browser-worker.js` at most 41,984.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- 1 region: `one-region.json` unchanged, and the 2b and 2c 1-region tests pass unchanged.
- The 3 mate pairs of VCF 4.3 figure 1 give one strand per breakend from both lines.
- The in-memory and the mirrored indexed BEDPE return equal records for every fixture window.
- Arc colors stand at 3:1 or more on `--ak-bg` in both themes, 3.42 the least.
- `git diff master -- src/genome` is empty, and genome-canvas `genome-worker.js` stays at 11,565.
- The `formats.js`, `jbrowse.js` and `cli.js` rows are re-measured and written in `size-budget.json`.

## Left to the builder

- The exact `Msg`, note and readout texts, in the 3-part style.
- The section numbers of VCF 4.4 and 4.5 quoted above, after re-reading both PDFs.
- The bracket form table against the VCF 4.3 section 5.4 table and figure 1.
- The strand convention against one published BEDPE of an SV caller: the table stands if a deletion reads `+ -` there.
- That BEDPE is a data file or a format page, never the caller's source code (overview:148).
- The JBrowse slot names, after re-reading the `BedpeAdapter`, `LinearPairedArcDisplay` and `LinearArcDisplay` pages on jb2-staging. The `/jb2/` URLs returned 404.
- Label placement arithmetic and the label font fallback.
- The task split inside each lane.

## Estimates

Bytes start from the measured static prototype `613ef94`: `element.js` +1,765, worker +890, `formats.js` +456. Changes against it use the prototype's measured ratios: 15.6 gzip bytes per code line in the entry, 15.3 in the worker. `msg.ts` takes 59.9 and `browser.ts` 25.1, from the 3c table. Line counts are guesses with about 30% error.

Entry, `element.js`:

| Change against the prototype | Lines | Bytes |
|---|---:|---:|
| Prototype `613ef94`, measured | | +1,765 |
| Remove the `export.ts` arc pass | -4 | -62 |
| Remove the end search across columns | -2 | -31 |
| Remove the SV rows that repeat the INFO table | -2 | -31 |
| Arc cap: sort, slice, omitted count | 3 | 47 |
| Row model with the 34 px floor | 3 | 47 |
| Feet by bracket form and BEDPE strand | 2 | 31 |
| True arc within one column width, else stub | 1 | 16 |
| Stub side for other contigs and single breakends | 1 | 16 |
| 8 hit boxes on wide arcs, `Hit.i` | 2.5 | 39 |
| Selected arc at 3 px | 0.5 | 8 |
| `readout` variant branch | 8 | 125 |
| `browser.ts`: hits to `readout`, `say`, 3 notes, one `bedpeBad` emit | 4 | 100 |
| `items.ts`: `Item.mate`, a foot in view | 2 | 31 |
| `detail.ts`: `Strands`, `Breakend`, the 2 anchor rows, subtitle | 3 | 47 |
| `msg.ts`: `bedpeBad` | 3 | 180 |
| `menu.ts`: the longer note | 1 | 20 |
| `track-view.ts`: heights 70 and 88, the BEDPE legend label | 1.5 | 24 |
| Total | | about 2,372 |

- The high end scales the 2 parts by their own record. The measured 1,765 takes 1.2: 3a and 3b grew 1.18 and 1.20 times from their prototypes.
- The 607 bytes of line estimates take 1.67: the 3c entry measured 6,628 against its line estimate of 3,980.
- High end: 1,765 x 1.2 + 607 x 1.67 = 2,118 + 1,014 = 3,132.
- `element.js` after 3d: 92,117 + 2,372 = 94,489, up to 95,249 at the high end.
- So 3d lands at the cap, on either side. The point estimate passes the 94,208 report line and sits 743 under 95,232. The high end sits 17 over.
- These sums count from master `1fe36e2`. The prep PR of item 1 merges first and lowers the base by about 9,642, an unbuilt sum.
- So `element.js` after 3d sits near 84,400 to 85,200, also unbuilt. Part of 3d's `menu.ts` and `detail.ts` bytes then land in lazy chunks.
- The plan re-counts these figures from the prep PR's measured rows.
- The Join texts come from one template, as in the prototype, so they are inside the measured 1,765. The mirror recipe stays out of the bundle (Messages).
- No cut of a 3d feature is approved in advance. 3d needs no pick 1 task, since the prep PR moves the selector.
- The prep PR's lazy chunks, `selector-*.js` at about 5,293 among them, count against no entry. Each gets a glob row without a cap (answer of 2026-12-23).
- The other 4 entries move by the same amount and stay under the cap at the high end: `index.js` 93,104 to 93,864, `react.js` 94,178 to 94,938, `svelte.js` 93,978 to 94,738, `vue.js` 94,317 to 95,077.
- Each row rises to the next KiB above its measured size. A size above 94,208 takes the 95,232 row, equal to the cap.
- Against the recon forecast (94,267 and 94,767), this design adds about 220 on path L and 480 on path H.

Worker, `browser-worker.js`:

| Change against the prototype | Lines | Bytes |
|---|---:|---:|
| Prototype `613ef94`, measured | | +890 |
| Remove the CHR2 and `<TRA>` mate | -1 | -15 |
| Remove the same-contig span over both anchors | -0.5 | -8 |
| Strands to `lead` and `right`, both views | 2 | 31 |
| Unknown anchors, the view anchor, sorted `anchors` | 2 | 31 |
| Dedupe of views, `all` for `one()` | 3 | 46 |
| Bad rows: `bad()` and `TabixFile.dropped()` | 3 | 46 |
| `imprecise` and the `single` side | 0.6 | 9 |
| `VariantData.breakends` | 0.5 | 8 |
| Zero-length anchor | 0.3 | 5 |
| Total | | about 1,043 |

- `browser-worker.js` after 3d: 36,517 + 1,043 = 37,560. The high end, 890 x 1.2 + 153 x 1.67 = 1,324, gives 37,841. The row rises to 37,888, under the 41,984 cap.
- A number mismatch in the recon: its 3d worker forecast (1,068 and 1,335) scales the prototype by the entry ratios. The prototype worker ran 0.68 times its 1,300 guess, while the entry ran 1.31 times its guess.

Other rows:

- `formats.js`: 21,799 + 456 + about 490 for `bedpe.ts`, now exported (32 lines at 15.3), + about 60 = 22,805. The high end, 456 x 1.2 + 550 x 1.67 = 1,466, gives 23,265. The row rises to 23,552; no cap.
- `jbrowse.js`: 6,694 + 7 (prototype) + 4 lines at 29.1 = 6,817, under its 7,168 row.
- `cli.js` bundles `jbrowse.ts`, `check.ts` and `config.ts`: about 150 more, near 29,000, under its 29,696 row.
- `genome-browser.global.js`: the prototype added 3,560 for 2,655 of entry and worker, 1.34 times. 3d adds about 4,576: 151,652, up to 153,047. The cap is 204,800.
- `style.css` stays at 6,498: arcs draw on the canvas, and the menu row uses existing classes.
- genome-canvas `genome-worker.js` stays at 11,565, since `src/genome/` is not edited.

Tasks: about 16 (opinion), in 3 lanes and 1 closing step:

- Lane F, formats and worker, 4 tasks: VCF SV fields; the BEDPE reader and `tabix-file.ts`; host and data; errors and CLI check.
- Lane D, draw, 4 tasks: `curve` on both painters; the row model and arcs; stubs, labels and CI bars; hits and the readout.
- Lane U, UI, 4 tasks: config, session and menu; detail, items and `say`; messages and legend notes; the JBrowse import.
- Closing, 4 tasks: fixtures and the Playwright spec; the benchmark; docs, similarity record and size rows; the re-pinned tests.

## Maintainer answers

Both items were answered on 2026-12-23, each with its recommendation. The questions, figures and options stay below as the record.

### 1. The entry cap policy from 3d to 3g

Question: which path keeps the 5 entries under 95,232 from 3d to 3g? Overview options C (full minify) and D (cap 102,400) stay open.

Answer (2026-12-23): O6, the recommendation below. The worker cap is decided at the 3e spec. Lazy chunks get one size row each, matched by glob, without a cap.

Recommendation (my call):

- A prep PR before 3d moves the 4 click-only modules behind `import()`: the selector with folders, the track menu, the dialogs and the detail panel.
- The same prep PR moves the host-only name-index code out of the main closure.
- That saves about 9,642 bytes on `element.js`. It is a sum of 4 separate builds; the subset was never built, and the prep PR measures it.
- Further levers are decided by the maintainer when a measured release passes 94,208, and none is approved in advance: alignment draw, modification draw and multi-signal draw behind `import()`, full minify, or a cap change.
- 3d starts after the prep PR merges.
- Its high end, 95,249, passes the cap on master by 17. Its point estimate, 94,489, passes the report line.
- Without the prep PR, 3d builds on master. If a measured entry passes 95,232, pick 1 applies inside 3d (overview:14, :111).
- That case would have cost a pick 1 task and given about 91,429 at the high end.
- With the prep PR first, 3d's edits to `menu.ts` and `detail.ts` land in lazy chunks. `element.js` after 3d would be near 84,400, also unbuilt.
- The prep PR opens lazy chunks before 3g. The owner table gives that build path to 3g, or to pick 1 past the cap (overview:66).

Levers, measured on master `1fe36e2` without 3d. Names replace the recon's letters, which collide with the overview options:

| Lever | `element.js` after | Saving | Lazy chunk gzip, single build / all-7 build | What the user sees |
|---|---:|---:|---|---|
| `selector`: selector with folders behind `import()` (pick 1) | 88,297 | 3,820 | 5,293 / 5,338 | The track panel opens one chunk fetch after the first click |
| `names`: host-only `NameIndex`, `parseIdx`, `parseLine`, `cmpKey` and `formatLine` moved to `names-index.ts`, no `import()` | 90,373 | 1,744 | host chunk 12,853 to 14,645 | Nothing |
| `dialogs`: `dialogs.ts` and `detail.ts` behind `import()` | 89,847 | 2,270 | 3,394 and 3,525 / 3,497 and 3,659 | Export, share, highlight, the keys sheet and the detail panel open one fetch late; the private `showDetail` (`browser.ts:740`) returns a Promise, and no public method changes |
| `menu`: the track menu behind `import()` | 90,309 | 1,808 | 4,592 / 4,701 | A menu opens one fetch late; a double click can start 2 loads |
| `alignment`: `drawAlignment` behind `import()` | 89,429 | 2,688 | 4,567 / 4,618 | Alignment tracks draw no coverage or reads until the chunk arrives |
| `mods`: `draw/mods.ts` behind `import()` | 90,971 | 1,146 | 1,954 / 1,954 | The first frame of a modifications track has no marks or strip |
| `multi`: multi-signal layouts and readout behind `import()` | 91,495 | 622, worker +135 | 1,559 / 1,572 | Tracks with 2 or more sources draw empty until the chunk arrives |
| `export`: `export.ts` behind `import()` | 92,173 | -56 | 1,691 | `exportSvg()` becomes a Promise, a public API break: rejected |
| `minify`: full minify, overview option C | 86,907 | 5,210; worker 1,720, `formats.js` 900 | none | Short local names in `node_modules` |
| `minify` with `keepNames` | 90,442 | 1,675; global +6,344 | none | As above, plus `__name` calls |
| `browser.ts` split | not measured | not measured | not built | Not known |
| All 7 splits: `selector`, `names`, `dialogs`, `menu`, `alignment`, `mods`, `multi` | 75,072 | 17,045 | 20 closure files; worker +119 | All rows above; 158 of 1,145 browser tests fail |
| Click-only subset: `selector`, `names`, `dialogs`, `menu` | about 82,475 | 9,642, a sum of single builds | 17,069 | The first frame is unchanged |

- `browser.ts` is 60,429 raw bytes, about 21,932 gzip by attribution, 24% of the closure. No split of it was built, so the table gives no figure.
- 12 of the 30 largest modules do not run in the first frame, about 29,262 gzip by attribution. Only the 7 splits above were measured.
- The 7 splits saved 17,045 together against 14,098 for the same singles. A module shared by 2 lazy parts leaves the closure only when both are lazy.

Options. `element.js` after 3g is on path L (3e to 3g guesses times 1.59) and path H (times 2.41), from the recon's prototype-based forecast. This spec's 3d adds about 220 on L and 480 on H. No option changes its side of 95,232; O8 on H then passes 94,208, at about 94,426:

| Id | What | `element.js` after 3g, L / H | What the user sees | Cost |
|---|---|---:|---|---|
| O1 | Pick 1 only: the `selector` lever when a release would pass 95,232 | 98,795 / 103,600 | The track panel opens one fetch late | Passes the cap at 3e on H and at 3f on L |
| O2 | Lazy-chunk path: new 3d to 3f feature code loads on use, plus pick 1 | 96,025 / 99,190 | 3d arcs, the 3e matrix and 3f links draw late; SVG export waits on chunks | Measured +410 for 3d; each lazy chunk needs a size row |
| O3 | Full minify, overview option C | 96,811 / 101,344; with pick 1, 93,207 / 97,740 | Nothing visible | One build option; takes 1,720 off the worker |
| O4 | Raise the 5 entry caps to 102,400, overview option D | 102,615 / 107,420 | 7,168 more first-load bytes allowed | The maintainer edits `size-caps.json`; passes 102,400 at 3f on H |
| O5 | O4 plus pick 1 | 98,795 / 103,600 | As O1 and O4 | Passes 102,400 at 3f on H |
| O6 | The recommendation: click-only subset in a prep PR before 3d | 92,973 / 97,778 | Selector, menu, dialogs and detail open one fetch after the first click; first frame unchanged | 4 splits and 1 move; 33 to 68 of the 158 failing tests rewritten; on H the cap breaks at 3f (97,175), when the maintainer picks a further lever |
| O7 | All 7 splits now | 85,570 / 90,375 | As O6, plus alignment, modification and multi-signal tracks draw one fetch late | All 158 failing tests; first-draw guards; worker +119 |
| O8 | Staged, the recon's pick: O6 first, then `alignment`, `mods` and `multi` in that order past 94,208 | 92,973 / 93,944 | As O6; on H, alignment and modification tracks draw one fetch late from 3f | Pre-approves the further levers, which the recommendation does not |

Also asked under this item:

- The worker cap: path H reaches 41,949 after 3g, 35 under 41,984. The only measured worker lever is full minify, -1,720. The recon's pick: decide at the 3e spec, with its prototype.
- Rows for lazy chunks: a chunk counts against no entry (`package-tools.mjs:21-29` skips `import()`), and chunk names carry a hash. Options: no row; one row per chunk by glob, without a cap (the recon's pick); a cap per chunk, which only the maintainer sets.

### 2. The similarity screen for the 3d files

Answer (2026-12-23): keep the clones until 3d merges, and delete them after its final review.

Question: may the clones in `../audit-corpora` stay until 3d merges, for `scripts/similarity-audit.mjs` to run on `src/formats/bedpe.ts`, `src/browser/data/arcs.ts`, `src/browser/draw/arcs.ts` and the `svFields` hunk of `src/formats/vcf.ts`? The other way is to delete them and re-clone at the pinned commits for the 3d run, as the recon's question 4 put it.

- The overview rule (overview:151) runs the screen on a new format parser, and `bedpe.ts` is one. 3b screened its parser with its data and draw modules, 3 files.
- The record also lists `src/formats/vcf.ts`, since `svFields` and its bracket regex are new parser code (my call).
- The local side is all of `src/` in every run (`docs/source-similarity-audit.md:153`). The 4 names pick the spans the record reviews.
- Using the corpora needs the maintainer's approval (3b spec, line 78), so the run waits for this answer.
- The folder still exists. The 3b record says the clones go after the final review (`docs/source-similarity-audit.md:168`).
- Only the script reads the folder. No agent opens, lists or searches it.
- After the run, 3d adds the `### Release 3d files` section, `docs/source-similarity-results-browser-3d.json`, its `package.json` entry and the docs test.
- The screen runs either way, since overview:151 requires it. The answer picks the clones it reads: the ones kept, or a fresh clone deleted after the final review.
- Recommendation (my call): keep the clones until 3d merges, then delete them after its final review.
- A re-clone makes 10 more network fetches for the same pinned trees.
- The script writes each clone's revision into its result (`scripts/similarity-audit.mjs:98`). So the run shows whether the kept clones still sit at the pinned commits.
