# Genome browser release 3b: base modifications (MM/ML)

## Intent

Long-read BAM files carry base modification calls in the `MM` and `ML` tags (SAMtags section 1.7). The reads track ignores them today. `tagText` returns undefined for `B` arrays (`src/formats/tags.ts:25`). The read detail prints them as raw text (`src/formats/bam.ts:116-129`).

This release adds `colorBy: 'modifications'` to alignment tracks. It parses `MM` and `ML` in the worker and colors each called base on the reads. A 14 px strip shows the share of called bases at or above one probability cutoff. The cutoff only chooses a color.

It is release 3b of the plan in `docs/superpowers/specs/2026-12-17-genome-browser-r3-design.md` (the overview). Branch: `feat/genome-browser-r3b`. It builds beside 3a and 3c and merges second.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser". No server, no remote reference lookup, no telemetry.
- 2026-12-17: "do this list, ultracode". All 6 features of the overview get built, through multi-agent workflows.
- 2026-12-17: "picks are fine". The 8 ranked picks of the recon page are approved. The 3 that bind 3b:
  - Pick 1: measure each release. If an entry would pass 95,232, move the selector (with folders) behind `import()`.
  - Pick 3: no new track types. New behavior is an option of an existing type.
  - Pick 8: "one probability cutoff (default 0.5, 0.1 steps), a 14 px fraction strip between coverage and reads, strands merged per reference base."
- 2026-12-17, accepted by reference (overview appendix, 3b line):
  - Codes `m`, `h` and `a`, with other ChEBI codes shown as "other".
  - A `modCode` option picks one code to show.
  - Switching `colorBy` to modifications refetches.
  - The fraction detail lists modified, unmodified and no-call counts per strand.
  - A benchmark gate is added only when real long-read data exists.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, gates under Node 22.14.0.

The maintainer approved these picks as a list, so review can reopen any of them. Every other choice below is marked "(my call)".

### Answered by the maintainer

- 2026-12-17, "go": the entry cap gets option B now and option A later. A small prep PR turns on esbuild `minifySyntax` for the genome-browser build (measured: `element.js` 77,996 to 76,790, worker 33,221 to 32,691). It also lets `## Unreleased` sit above the version heading in `CHANGELOG.md`. The rest of the cap policy is decided when the 3d spec is written, with the measured 3a to 3c figures.
- 2026-12-17, "go": `scripts/similarity-audit.mjs` runs on 3b's MM/ML parser against the `../audit-corpora` clones, which stay until 3b merges.
- 2026-12-17, "go": this spec is approved.

## Goals

- An alignment track with `colorBy: 'modifications'` colors every listed call on its reads by code, or by `--ak-mod-low` under the cutoff.
- A 14 px strip under the coverage shows, per reference base, the share of called bases at or above the cutoff.
- Changing `modThreshold` or `modCode` redraws from data in hand. Neither sends a fetch.
- The coverage detail lists, per read strand, the bases at or above the cutoff, under it, and the reads with no call.
- The read detail lists every `MM` entry of the read and up to 200 calls with their probability range.
- For every listed call of the fixture, the parser agrees with `samtools mpileup -M` (samtools 1.25) on position, strand sign, code and `ML` byte.
- No text, column, label or color says that a call passed or failed.

## Non-goals

- Merging the two C of a CpG into one site. Pick 8 merges strands per reference base, so the C and its G stay 2 columns.
- Motif contexts (CG, CHG, CHH) and per-motif strips.
- Grouping, sorting or filtering reads by modification. `groupBy` and `sortBy` keep their 2a values.
- bedMethyl or other pileup files of modifications. A bedMethyl file is BED9+ and opens as a feature track today.
- One cutoff per code. Pick 8 sets one cutoff.
- A benchmark gate. No real long-read file is in the repository (accepted pick).
- CRAM. Release 3g reuses the `B` array reader of this release.
- A legend in exported figures. `export.ts` draws no legend today.
- A public export of the parser from `@nuin/genome-browser/formats` (my call: no API to freeze yet).

## Anti-goals

- No new fetch target. 3b reads only the BAM and index the track already fetches.
- Colors and thresholds choose colors only. The cutoff never hides, counts out, filters or sorts a read or a call. It never labels a call as passed or failed (overview rule, `2026-12-17-genome-browser-r3-design.md:100`).
- Clean room: no igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source is opened. Behavior comes from SAMtags (version `a71164e`, 9 Sep 2024) and SAMv1 (12 Aug 2025).
- No new track type. `modifications` is a value of `colorBy` on `alignment` tracks.
- Selector state and per-source state stay out of the `gb` hash. 3b adds neither. `modThreshold` and `modCode` are track options like `colorBy`.

## Constraints

- Baseline, measured on `9f33f33` under Node 22.14.0 (overview ledger): `element.js` 77,996, `index.js` 76,599, `browser-worker.js` 33,221, `style.css` 6,193, `genome-browser.global.js` 125,602, `formats.js` 22,179.
- Caps (maintainer, 2026-12-14): each of the 5 entries 95,232 gzip, `browser-worker.js` 41,984, `style.css` 14,336, `genome-browser.global.js` 204,800. `formats.js` has a row of 22,528 and no cap.
- The overview ledger guessed 3b at 1,200 entry bytes and 900 worker bytes. A draft of this design measures 3,128 on `element.js` and 1,384 on the worker (see Estimates).
- Gates run under Node 22.14.0: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- Parallel work: 3a, 3b and 3c build in 3 worktrees and merge in the order 3a, 3b, 3c. After 3a merges, 3b rebases onto master and measures every row again.
- Files that 3a and 3c also edit get rebased by hand: `src/browser/msg.ts`, `msgs.ts`, `config.ts`, `types.ts`, `browser.ts`, `src/browser/style.css`, `tests/messages.test.ts`, `docs/reference/genome-browser-guide.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, `packages/genome-browser/size-budget.json`, `docs/performance.md`, `docs/reference/genome-browser.md` and `CHANGELOG.md`.
- Files that only 3c also edits: `src/formats/limits.ts`, and in `src/browser/`: `session.ts`, `host.ts`, `data/types.ts`, `colors.ts`, `menu.ts`, `painter.ts`, `footer.ts` and `track-view.ts`.
- `tests/docs-genome-browser.test.ts`: the prep PR edits `:141-143`, and 3b edits `:211-214`.
- 3b edits neither `src/tokens.json` nor `src/browser/jbrowse.ts` (my call). Browser data tokens live in `src/browser/style.css` (lines 63-73, 88-98, 108-118), and `tokens.json` holds family tokens only.
- Size rows rise to the next KiB above the Node 22.14 size, the rule of `docs/performance.md:114` (R23).
- No real long-read data exists in the repository, so every fixture is synthetic.
- Similarity screen, approved by the maintainer on 2026-12-17: 3b writes a new parser, so `scripts/similarity-audit.mjs` runs on `src/browser/data/mods.ts`, `src/browser/draw/mods.ts` and `src/formats/tags.ts`. Using the corpora needs the maintainer's approval, as in 2a (`docs/source-similarity-audit.md:94`).

## Approaches

The recon (workflow `wf_81d7d63f-32a`, 3b section) weighed 3 approaches:

1. A: parse `MM` and `ML` in the worker at fetch time, inside `readData` (`src/browser/host.ts:58-63`). Ship typed arrays of calls. Apply the cutoff on the main thread at draw time. Recon guess: about 1,200 entry bytes, 900 worker bytes.
2. B: ship tags as they are and parse on the main thread on first draw. Recon guess: 1,700 entry bytes, 0 worker bytes. The `ML` bytes would cross the boundary twice, as text and as calls.
3. C: compute everything in the worker, fractions and per-pixel marks included. Recon guess: 1,500 entry bytes, 1,300 worker bytes. Each cutoff or code change refetches.

Picked: A (my call), as the recon recommended. No accepted pick names an approach. The accepted pick "switching `colorBy` to modifications refetches" fits A and C. B would not refetch, since it parses tags already in hand. C refetches on every cutoff step, and A on none.

A variant of A (my call to measure, not picked) loads `draw/mods.ts` through `import()` on first use. It measures 1,945 entry bytes instead of 3,125. The first frame after the switch draws plain reads until the chunk arrives. `draw/mods.ts` stays static (my call; the maintainer decides the rest of the cap policy when the 3d spec is written). Pick 1 names the selector as the first lever when an entry would pass its cap. The measured lazy variant (`index.js` 1,180 fewer entry bytes, one frame drawn without marks) is the second lever, after the selector move.

## Design

### Config and API shapes

`src/browser/types.ts:7`, `TrackConfig`:

```ts
colorBy?: 'strand'|'firstOfPair'|'mapq'|'pairs'|'tag'|'modifications';
/** With colorBy 'modifications': the probability at or above which a call takes the color of its code, 0.1 to 0.9 in steps of 0.1. Default 0.5. It picks colors only. */
modThreshold?: number;
/** With colorBy 'modifications': show one code. 'm' 5mC, 'h' 5hmC, 'a' 6mA, 'other' every other code. Default: all codes. */
modCode?: 'm'|'h'|'a'|'other';
```

`src/browser/config.ts:89`, `ALLOWED`: add `'modifications'` to `colorBy` and a new list `modCode: ['m','h','a','other']`. Add `okCut(x)`: a number from 0.1 to 0.9 with `Math.round(x*10)/10===x`.

`src/browser/data/types.ts`, new interface, and a new field on `AlignmentData` (`:26`):

```ts
/** Base-modification calls of the reads `keep`, by batch index: read i owns [off[i], off[i+1]).
 * pos: 0-based reference position, sorted per read by pos, then strand bit, then class.
 * p: the ML byte; 0 for a base that a '.' entry skips.
 * k: bits 0-1 the class (0 m, 1 h, 2 a, 3 other); bit 2 the modified base is on the minus strand; bit 3 a base that a '.' entry skips. */
export interface ModCalls{off:Uint32Array;pos:Int32Array;p:Uint8Array;k:Uint8Array;
  /** Reads with MM or Mm. */ tagged:number;
  /** Reads whose MM and ML cannot be read; `why` is the first cause. */ bad:number;why?:string;
  /** Reads whose MM lists calls with no ML: no probability, so no calls stored. */ noML:number;
  /** Set when the call cap stopped the parse: the start of the first read left out. */ cut?:number}
// AlignmentData gains: mods?: ModCalls  (present only when the job's colorBy is 'modifications')
```

A call costs 6 bytes and a read 4 bytes. 4,000,000 calls take 24 MB.

`src/formats/tags.ts`, the `B` array reader that 3g reuses (overview owner table):

```ts
/** The B array tag `tag` among the BAM tag bytes t[from..to) (SAMv1 4.2.4): its subtype letter, element count and the offset in t of element 0. Undefined when the tag is absent, malformed or not a B array. */
export function tagArray(t:Uint8Array,from:number,to:number,tag:string):{type:string;n:number;at:number}|undefined
```

It walks tags with `tagEnd` (`tags.ts:12-18`). It copies nothing (my call): a typed copy per subtype measured 126 more entry bytes and 141 more worker bytes. Callers read elements little-endian with the widths of `W`.

New file `src/browser/data/mods.ts`, imported by `host.ts` and tests only:

- `readCalls(b:ReadBatch,i:number)`: one read's calls in SEQ order with their `MM` entry, a cause string, or undefined without `MM`.
- `parseMods(b:ReadBatch,keep:Uint32Array,cap:number):ModCalls`.
- `readMods(b:ReadBatch,i:number):ReadMods|undefined`: the read detail record, below. It crosses the worker boundary by structured clone:

```ts
interface ReadMods{
  ent:[entry:string,listed:number][];                                // each MM entry as written, and its listed calls
  calls:[pos:number,minus:boolean,entry:string,byte:number][];       // pos -1 inserted or clipped; byte -1 without ML
  total:number;why?:string}                                          // listed calls in all; the cause of a bad read
```


New file `src/browser/draw/mods.ts`, main thread, type imports only from `data/`:

- `cutByte(k)`: the least `ML` byte at or above the cutoff k/10, `Math.ceil(k*256/10)`.
- `modCols(d,cut,code)`: per column `n` (called bases) and `at[4*j+class]`, memoized in a `WeakMap` keyed by the `ModCalls` with its last (cutoff, code). `RANKS` (`draw/alignment.ts:30`) is the precedent.
- `drawStrip`, `drawMarks`, `modsText` and `modCount` for the strip, the read marks, the readout and the coverage detail.

Rule (my call): no value import of `data/mods.ts` outside `host.ts` and tests. That keeps the parser out of every entry. A gate greps the built entries for `parseMods`.

### Data flow from worker to main thread

1. The menu or `setOptions` sets `colorBy: 'modifications'`. `setOptions` (`browser.ts:547-556`) reads the old `colorBy` before its loop overwrites it. It sets `load` when the new value is `'modifications'` and the old one was not. `DRAWN` (`browser.ts:45`) holds `colorBy` and gains `modThreshold` and `modCode`, so every other change of the three only redraws.
2. `load` marks the held window stale (`browser.ts:554`). The next frame sends a `FetchJob` whose options carry `colorBy`.
3. In the worker, `readData` adds `mods: parseMods(w,kp,Math.floor(MOD_CALLS/(j.share??1)))` when `j.options.colorBy==='modifications'`. `w` and `kp` are the window's reads and the reads that pass the filters, the same set coverage counts (`host.ts:61`). Calls outside `[j.start, j.end)` are not stored and do not count toward the cap (my call). The view never leaves the window without a refetch (`host-util.ts:24-28`).
4. `transferList` (`host-util.ts:30-38`) finds the 4 arrays at depth 2 and transfers their buffers.
5. On the main thread, `drawAlignment` reads `d.mods` with the track's `modThreshold` and `modCode`. Fractions are computed once per (data, cutoff, code).
6. Leaving the mode keeps the data and its calls (my call). Entering it again refetches, as rule 1 says.

Every runtime path that writes options goes through `setOptions`: the menu, `group` (`browser.ts:655-661`) and `setState` (`browser.ts:865-866`). A state from the hash or `config.state` applies before the first fetch (`session.ts:64-74`, `browser.ts:939`), and no `hashchange` listener exists. So rule 1 covers every entry into the mode.

The read detail runs in the worker as today. `one` (`host.ts:113-122`) adds `mods: readMods(b,i)` when the read has `MM` or `Mm`. It does so in every color mode (my call).

#### Reading MM and ML

Each rule cites SAMtags 1.7 (`a71164e`) or SAMv1 (12 Aug 2025).

- Tags: `MM:Z` and `ML:B:C`. When `MM` is absent, read the draft names `Mm` and `Ml` (SAMtags Appendix A, July 2021).
- Entry form: `([ACGTUN])([-+])([a-zA-Z]+|[0-9]+)([.?]?)((,[0-9]+)*);`. The grammar says `[a-z]+`, but the code table lists uppercase ambiguity codes, so letters of both cases pass (my call).
- Codes map to classes: `m` and 27551 to class 0, `h` and 76792 to 1, `a` and 28871 to 2. Every other code is class 3, "other".
- A multi-code entry such as `C+mh,5,12` gives each listed base one call per code. `ML` holds them interleaved in `MM` order.
- Base matching: the entry's base letter must equal the SEQ base. `N` matches any base. `U` matches `T` (my call): BAM SEQ has no U code (SAMv1 4.2.3).
- Orientation: positions count the original read. For flag 0x10, walk SEQ from its end and match the complement (SAMv1 1.4, bit 0x10).
- Strand bit (`k` bit 2): set when the read is reversed XOR the entry is `-`. It names the reference strand of the modified base.
- `?` lists calls only. `.` or no flag lists calls too. Every other matched base then gets a call with `p` 0 and `k` bit 3.
- An empty list (`C+m?;`) is a valid "not present" and adds no calls.
- Calls on inserted or soft-clipped bases are not stored, since they have no reference position. The read detail lists them.
- SEQ `*`: no calls, not counted in `bad`.
- Hard clips: trusted when `MN` is absent (SAMtags: `MM` is assumed valid unless a position passes SEQ).
- A read goes to `bad`, with no calls, when any of these holds (first cause kept in `why`):
  - `MN:i` differs from the SEQ length.
  - A position passes the end of SEQ.
  - An entry does not match the form above.
  - `ML` is not `B:C`.
  - The `ML` count differs from the calls `MM` lists.
- `MM` lists calls and no `ML` exists: SAMtags makes `ML` optional, so the read is not `bad` (my call). Its calls have no probability, so it stores none, draws uncolored, counts in `noML`, is noted in the legend and raises no error event.
- Each read's calls are sorted by (pos, strand bit, class). Listed calls of a base then come before its skipped ones.
- Cap: reads go in ascending start. A read whose calls would pass the cap is left out, with every later read. `cut` takes its start (my call: all or nothing per read).
- Reads that share one start, as in amplicon data, blank every column from that start when the cap hits. Zooming in shrinks the window, and with it the stored calls per read.

The draft parser of this design matched `samtools mpileup -M` on all 13 listed calls of a 5-read test BAM. That BAM held forward and reverse reads, a soft clip, an insertion, a deletion and a hard clip with `MN`. Its entries included `C+mh?`, `C+m.`, `G-m?`, `C+76792?`, `A+a?` and `Mm`/`Ml`. `mpileup` prints the `MM` strand sign as written, not the reference strand.

### Drawing

Layout (my call): the strip spans y 44 to 58, between the coverage hit (`h: CB+4`, `draw/alignment.ts:97`) and the junction band. In modifications mode `rt` becomes `TOP+18+jb` (`draw/alignment.ts:85`), so the band and reads move down 18 px. The gap under the strip is 8 px, the gap under the coverage today (`CB=40`, `TOP=48`). The space is kept whenever the mode is on, under Coverage only too.

A base is the run of one read's calls at one position and strand bit. For a base:

- The shown set S is the `modCode` class, or all 4 classes without `modCode`. A base with no call in S is no call.
- Its best call is the largest `p` in S, ties by class order m, h, a, other (my call). With all codes shown, the largest single-code probability is compared with the cutoff, not the sum over codes. One comparison per code keeps `modCode: 'm'` and the all-codes view equal on 5mC-only data.
- It is at or above the cutoff when that byte is at least `cutByte`. For 0.1 to 0.9 that is 26, 52, 77, 103, 128, 154, 180, 205, 231. Byte N means [N/256, (N+1)/256), so the whole range is at or above (my call). A midpoint rule would give 51, 102, 179 and 230 at 0.2, 0.4, 0.7 and 0.9.
- Under it otherwise. Bases skipped by `.` (p 0) count as under (my call): SAMtags gives them a low probability of modification.

Strip, per reference column, strands merged (pick 8):

- `n` counts the bases with a call in S, from every read in `keep`. Downsampled reads count too (my call: coverage counts the same reads).
- From the bottom: one segment per class, `14*at[class]/n` px high, in `--ak-mod-<class>`. The rest of the 14 px fills `--ak-mod-low` at full opacity (my call). Each bar edge then meets another of the 5 tokens, and the distance-11 gate covers every such pair. Bars on the fill measure 1.01:1 to 3.77:1, so hue and length carry the share, not contrast. A box at 0.3 opacity was dropped: its blend is a sixth color that no gate covers.
- A column with `n` 0 draws nothing, so "no data" never looks like "under" (my call).
- Under 1 px per base, a pixel sums `n` and `at` over its columns, as coverage pools depth (`draw/alignment.ts:93`).
- Columns at or after `cut` draw nothing. A dashed `--ak-warn` line marks `cut`, as `drawTrack` marks truncation (`painter.ts:78-91`).
- A hit `{key:'m', y:44, h:14}` covers the strip. It is pushed after the full-height hits of shared runs (`draw/alignment.ts:102`), since `lastHit` takes the last match (`painter.ts:28`).

Read marks:

- Only bases with a listed call in S get a mark. Skipped `.` bases draw none (my call: every C of a read would turn blue).
- At or above the cutoff: the class color of the best call. Under: `--ak-mod-low`, same size and opacity.
- At 3 px per base or more, a mark is one base wide less 1 px. From 1 to 3 px, it is one base wide.
- Under 1 px per base, one cell per row and pixel takes the color with the most bases. Ties go in the order m, h, a, other, low.
- In this mode reads draw no single or shared base-change tiles (my call). They would share the read row with the marks. Coverage bars, the shared-column band, insertions, deletions, skips and clips draw as today.
- Reads that start at or after `cut` draw plain.

Legend (the `TrackView.legend` getter, `track-view.ts:82-85`): the 2 quiet body keys, then `mod-m`, `mod-h`, `mod-a`, `mod-other` (or the one `modCode` key), then `mod-low`. Then come `shared`, `insertion`, `deletion` and `softclip`, then the junction keys when the band shows. The `single` key drops, since single base changes are not drawn (my call). `LegendKey` (`painter.ts:26`) gains the 5 keys, and `drawGlyph` draws each as an 8 px square. `footer.ts:5` labels: `5mC`, `5hmC`, `6mA`, `other modification`, `under the cutoff`.

Legend note (`browser.ts:394`):

- With tagged reads: "Cutoff 0.5 picks colors only. Reads without MM and ML draw plain."
- With `tagged` 0: "No read in view has MM and ML tags."
- With `bad` above 0, it appends: "N reads have MM and ML that cannot be read."
- With `noML` above 0, it appends: "N reads list calls without ML probabilities and draw plain."

SVG export goes through `drawTrack`, so the strip and marks export as rects. No change to `export.ts`.

Tokens, in the 3 blocks of `src/browser/style.css` and in `LIGHT` and `readColors` of `colors.ts:15-31` (a new `mod` record on `Colors`):

| Token | Light | Dark (and auto dark) |
|---|---|---|
| `--ak-mod-m` | `#8f1823` | `#de3a56` |
| `--ak-mod-h` | `#7438e9` | `#c7a0d8` |
| `--ak-mod-a` | `#469478` | `#c0fdc0` |
| `--ak-mod-other` | `#a85207` | `#fe991a` |
| `--ak-mod-low` | `#0c3a93` | `#3c6ef9` |

Contrast, measured with the WCAG formula of `tests/docs-genome-browser.test.ts`:

| Token | Light: read-fwd, read-rev, bg | Dark: read-fwd, read-rev, bg |
|---|---|---|
| m | 7.55, 7.51, 9.04 | 3.07, 3.12, 3.66 |
| h | 5.03, 5.00, 6.03 | 5.99, 6.09, 7.13 |
| a | 3.04, 3.02, 3.64 | 11.45, 11.64, 13.63 |
| other | 4.52, 4.50, 5.42 | 6.21, 6.31, 7.39 |
| low | 8.58, 8.54, 10.28 | 3.04, 3.09, 3.62 |

Color vision, the method of the UI spec (`2026-12-06-genome-browser-ui.md:152-169`): OKLab x 100 after Machado 2009 at severity 1. Least distance of the 5, normal / deuteranopia / protanopia:

- Light: 13.5 (m/other) / 11.7 (a/other) / 15.1 (m/other).
- Dark: 21.5 (h/other) / 18.6 (a/other) / 18.8 (h/low).

Against the insertion and deletion marks, 5 pairs fall under 11, each the worst of the 3 visions:

- Light: `h`/insertion 8.3, `low`/insertion 6.9, `m`/deletion 7.3.
- Dark: `h`/insertion 8.6, `a`/deletion 6.9.

Shape separates them (my call to accept). An insertion is a 1 to 2 px bar at a base boundary (`draw/alignment.ts:206-207`). A deletion is a thin line across the gap (`:193`). A mark fills a whole base at full row height. The UI spec relies on glyphs the same way for variant classes.

A seeded search picked them (my call), with hue families shared across themes: red, violet, green, orange, blue. Both sets keep 3:1 and a least distance of 11. Mod marks never sit on pair or tag bodies, since `colorBy` holds one value.

### UI

Track menu, alignment section (`menu.ts:78-99`):

- Color by (`menu.ts:82`) gains "Base modifications", from `COLOR` (`menu.ts:64`).
- In the slot under it (`ins`, `menu.ts:80`), while the mode is on:
  - A Cutoff row: a minus button, a 52 px field and a plus button, in steps of 0.1. The height stepper is the pattern (`menu.ts:74-76`).
  - Radios "Modification": All codes, 5mC, 5hmC, 6mA, Other codes.
  - A note: "The cutoff picks the color of each call. It hides no read and no call."
- The field takes 0.1 to 0.9. Any other entry rounds to the nearest tenth, or reverts when out of range (my call).
- 0.5 and "All codes" store as undefined (my call: links stay short and old links unchanged).

Pointer readout (`browser.ts:272`): over the coverage or the strip, the counts text gains one part (my call):

- `12 of 20 called bases at or above 0.5`, with the code name first when `modCode` is set.
- `no calls` for a column with no base in S.
- `calls not read here` at or after `cut`.

A click on the strip opens the coverage detail, as a click on the coverage does (`browser.ts:629`).

Coverage detail (`browser.ts:695-698`, `detail.ts:69-72`) gains a section "Base modifications, cutoff 0.5":

| | At or above 0.5 | Under 0.5 | No call |
|---|---|---|---|
| Forward reads | bases | bases | reads |
| Reverse reads | bases | bases | reads |

- Rows split by the strand of the read, flag 0x10 (my call). "No call" counts reads with an aligned base there and no call in S. A per-read row lets all 3 columns count from one set.
- A read with calls on both strands at one column adds 2 bases to its row.
- Under the table: the split by class of the bases at or above, and the merged share.
- The column labels read "At or above 0.5" and "Under 0.5", with the current cutoff value, and never "modified" or "unmodified" (my call). They carry the pick's three counts in neutral words. The overview forbids any cutoff label of passed or failed.
- At or after `cut`, the section says the call cap stopped before this column.

Read detail (`detail.ts:119`, before the Tags section) gains "Base modifications, from MM and ML":

- One line per entry, such as `C+m? 24`, for the entry and its listed calls.
- A table of Position, Strand, Code, Probability, at most 200 rows, with a "First 200 of N calls" note.
- Probability prints the byte's range, such as `0.781 to 0.785`, or `none` without `ML`.
- Inserted and clipped bases print as `insertion or clip`.
- No column compares a call with the cutoff.
- A `bad` read shows `Not read:` and its cause.

### Keyboard and screen reader

- No new keys (my call). The keyboard table of `docs/reference/genome-browser.md:286-311` does not change.
- The Cutoff buttons carry `aria-label` "Lower cutoff" and "Raise cutoff". The field carries the label "Cutoff, 0.1 to 0.9".
- The Modification radios are one Tab stop, like the other radio groups of the menu.
- `g` (`browser.ts:473`) announces the grouped column with its counts today. In this mode it appends the readout part above (my call).
- `]`, `[` and Enter reach each read and its detail, so every call of a read has a keyboard path.
- Strip columns have no keyboard path, as coverage columns have none today.

### Messages

Each is a `Msg` in `src/browser/msg.ts`, listed in `MSG` of `msgs.ts:3`, in the 3-part style. The builder writes the final text.

- `modsCut(locus)`: what "Base modifications from `<locus>`". Cause: the window holds more than 4,000,000 calls, so reads from there draw without them. Fix line 1: zoom in, or narrow the reads window. Fix line 2: `visibilityWindow: 20000`.
  - It shows in the column's truncation note (`browser.ts:445`, `track-view.ts:165`). `setTruncated` gains an optional `Msg`. A records truncation takes the note when both apply (my call).
- `modsBad(file,n,why)`: what "`n` reads of `<file>`". Cause: their MM and ML cannot be read (`why`), so they draw without calls. Fix: the tool that wrote the tags, then a `samtools view` line that lists `MM`, `ML` and `MN`.
  - Emitted once per track through the `error` event, code `format`, with the track's id (my call). The once flag follows `nsaid` (`browser.ts:814`).
- Config errors reuse `badKey` (`msg.ts`), through `checkConfig` (`config.ts:111-147`):
  - `tracks[0].modThreshold: 0.55 is not 0.1 to 0.9 in steps of 0.1`.
  - `tracks[0].modCode: "x" is not 'm' or 'h' or 'a' or 'other'`.
- `modThreshold` or `modCode` on a track without the mode stay and do nothing, as `colorTag` does today (`config.ts:138`).

### Limits

- `MOD_CALLS=4_000_000` in `src/formats/limits.ts:2`, beside `QUERY_RECORDS`. The number comes from the recon (my call to keep it). Skipped `.` calls count toward it.
- The cap divides by `j.share`, as the alignment budget does (`host.ts:256`). 8 regions hold no more calls than 1.
- The read detail lists at most 200 calls per read (my call).
- Memory at the cap: 24 MB of calls per alignment fetch, released with the data.

### Session and state

- `STATE_KEYS` (`session.ts:9`) gains `modThreshold` and `modCode`.
- `ENUM` (`session.ts:12`) spreads `ALLOWED`, so `modCode` checks itself once it is in `ALLOWED`.
- `cleanState` (`session.ts:16-47`) keeps `modThreshold` only when `okCut` passes. It stays out of `NUM` (`session.ts:13`), which accepts any finite number.
- The `TrackView` constructor (`track-view.ts:94-97`) drops either key when invalid, as it does for the other options.
- Both keys go in the `gb` hash and the share link like `colorBy`. They are track options, not selector or per-source state.

### JBrowse import

No change. `jbrowse.ts:26-27` skips `displays` and `displayDefaults` with a note, so no JBrowse color setting reaches `colorBy`. 3b edits no line of `jbrowse.ts` (my call).

### Docs to update

- `docs/reference/genome-browser.md`:
  - `:136`: the `colorBy` row lists `'modifications'`, and its error text lists 6 values.
  - Two new option rows: `modThreshold` and `modCode`, with defaults and error text.
  - Reads track (`:167-181`): a paragraph on the strip, the marks, the codes and the cutoff.
  - Limits (`:185`): the 4,000,000 call cap.
  - Keyboard (`:313`): what `g` adds in this mode.
  - Errors (`:315`): the 2 new messages.
  - Session (`:355`): the 2 keys.
  - Appearance (`:364`): the 5 tokens.
  - Legend (`:387`): the 5 keys and the note.
- The Reads track paragraph must contain this sentence: "The cutoff only chooses a color. It hides no read and no call, and it never marks a call as passed or failed."
- `docs/reference/genome-browser-guide.md:489`: the `colorBy` list.
- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`:
  - The token table: 5 rows.
  - The color-vision table: 2 rows, one per theme.
  - Section 4: the menu rows and both detail sections.
  - Section 7: the `g` text.
- `docs/performance.md`: a "Release 3b size rows" section with each row before and after.
- `CHANGELOG.md`: lines under `## Unreleased`. Create the heading above the newest version if no earlier release has.
- The prep PR relaxes `tests/docs-genome-browser.test.ts:141-143`, so `## Unreleased` passes once 3b rebases onto it.
- `docs/source-similarity-audit.md`: a 3b paragraph with the screen's counts and spans.
- `tests/docs-genome-browser.test.ts:211-214`: pin the 5 token rows and the cutoff sentence. The `BAN` pattern (`:159`) applies to all new text.

### Tests and fixtures

Fixture (my call): a `mods` mode in `scripts/browser-fixtures.sh` and `browser-fixtures.mjs --mods <ref.fa>`. It reads `tests/fixtures/browser/ref.fa`, writes SAM without `@PG`, sorts and indexes into `tests/fixtures/browser/mods/`. The reads mode (`browser-fixtures.sh:11-23`) is the pattern. `mods.bam` holds the valid reads:

- Forward and reverse reads; soft clips 3S and 1S; an insertion, a deletion and an N skip.
- A 5H hard clip with a matching `MN`.
- Entries `.`, `?` and no flag; `C+mh?`; `C+h?;C+m?`; `G-m?`; `C+76792?`; `A+a?`; `N+n?`; `C+C?`.
- `Mm`/`Ml` names; an empty entry `C+m?;`; SEQ `*`.
- One CpG covered by reads on both strands.

`mods-other.bam` holds the reads the `mpileup` comparison leaves out. One read per `bad` cause: a stale `MN`, a position past SEQ, a malformed entry, `ML` as `B:S`, and an `ML` count mismatch. One read lists calls with no `ML`.

Expected files:

- `expected/mpileup.txt` from `samtools mpileup -M --no-output-ins-mods -B -Q 0 -A -f ref.fa mods.bam`. These flags were checked on samtools 1.25. `mpileup` shows no skipped `.` bases.
- `expected/columns.json`: n and at per class for 4 named columns, at cutoffs 0.5 and 0.8. They are derived by hand from the SAM lines. One of them holds `.` bases.
- `expected/sam.sha256`, as the reads mode writes.

Unit tests (Vitest, `worker: false`):

- `tagArray` on every subtype, an absent tag, a non-B tag and a truncated array.
- `readCalls` against `expected/mpileup.txt`: position, strand sign, code text and byte for every listed call.
- Each `bad` cause on `mods-other.bam`, by its `why`. The read without `ML` counts in `noML`, not `bad`.
- `parseMods` cap: all or nothing per read, `cut`, and the share split.
- `cutByte` for 1 to 9 against the table above. `modCols` against `expected/columns.json`.
- The 4 arrays reach the main thread as transferred buffers (`transferList` test pattern).
- In-memory batches through the helper of `tests/formats-bam.test.ts:31-54` with a new `B:C` writer.
- Config, session and `TrackView` validation of both keys.
- Colors: the 3:1 and distance-11 checks, after `tests/browser-pairs.test.ts:291-330`.
- The cutoff hides nothing. Across the 9 cutoffs, read count, layout rows, coverage and the `]` and `[` items stay equal. Detail counts stay equal too, except the 3 cutoff columns. Only pixels change.
- No word "pass", "fail" or "filter" appears in the text of this mode. That covers the readout, legend, menu rows and the 2 detail sections.
- Fetch count: switching into the mode fetches once, by the menu and by `setState`. Each `modThreshold` and `modCode` change fetches 0 times.

Playwright (Chromium and WebKit), one spec on the mods fixture:

- Pick Base modifications in the menu, step the cutoff with both buttons, then pick 5mC.
- Check the legend keys, the note text and the strip hit readout.
- Open a read detail by keyboard. Run the axe check on the open menu.

## Acceptance gates

At the branch head after the rebase onto master, under Node 22.14.0. The r2c gates (`2026-12-14-genome-browser-r2c-design.md:166-176`):

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass, or the RR-8 timeout only, and CI passes.
- `npm run benchmark:genome-browser`: 27 of 27 gates after the rebase: the 22 of r2c and the 5 of 3a. 3b adds none.
- `npm run check:size` and the tests-3 cap test.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- 1 region: the 2b 1-region tests pass unchanged.

This release's gates:

- Every listed call of `mods.bam` matches `expected/mpileup.txt`.
- Each `bad` cause of `mods-other.bam` gives its cause and no calls. The read without `ML` counts in `noML`.
- `--ak-mod-*` are 3:1 or more on `read-fwd`, `read-rev` and `bg`, in light, dark and auto.
- The 5 mod colors are 11 or more apart in normal, deuteranopia and protanopia vision, in both themes.
- The cutoff test passes: only pixels change across the 9 cutoffs.
- A `modThreshold` or `modCode` change sends 0 fetches.
- Without the mode, every existing pixel test passes unchanged.
- `parseMods` and `readCalls` appear in no file of the static closure of `index.js`, `react.js`, `svelte.js`, `vue.js` or `element.js`. They appear in the host chunk and in `browser-worker.js`.
- Size rows rise per R23, every row stays under its cap, and `docs/performance.md` records both sizes.
- No benchmark gate is added (accepted pick).
- The similarity screen runs on the 3 files (approved 2026-12-17). Its thresholds are 20 tokens exact and 40 normalized. Each match above them gets a note in `docs/source-similarity-audit.md`, as in 2a.

## Left to the builder

- The final text of `modsCut` and `modsBad`, in the 3-part style of `msg.ts`.
- The task split and the test file names.
- Whether the readout reads the `'m'` hit or widens the `'c'` test of `browser.ts:272`.
- How the track height adds the 18 px in this mode.
- The read names and positions of the fixture, within the cases listed.
- Mapping `mpileup` codes it prints in a form the test cannot read, such as `N` or uppercase codes. Those reads then move to `expected/columns.json`.
- New hex values only if 3a or 3c changes `bg`, `read-fwd` or `read-rev` before the rebase. Run the same seeded search with the same gates, then update the token rows.

## Estimates

Bytes, measured, not guessed. Method:

- Copy `src/` at `9f33f33` into a scratch folder and write a draft of this design there. The draft held `data/mods.ts` (54 lines), `draw/mods.ts` (67 lines) and edits in 14 files.
- Build as `scripts/build-packages.mjs` does: the split ESM build with `minifyWhitespace`, and the solo worker build.
- Sum gzip -9 over each entry's static closure with `sizeRows` from `scripts/package-tools.mjs`.
- Build the global as an IIFE with the worker inlined. Build `style.css` with the Tailwind CLI, plus `src/fonts.css`.

| File | Before | Draft | Delta | Cap |
|---|---:|---:|---:|---:|
| `index.js` | 76,599 | 79,724 | +3,125 | 95,232 |
| `react.js` | 77,685 | 80,812 | +3,127 | 95,232 |
| `element.js` | 77,996 | 81,124 | +3,128 | 95,232 |
| `browser-worker.js` | 33,221 | 34,605 | +1,384 | 41,984 |
| `formats.js` | 22,179 | 22,254 | +75 | none |
| `genome-browser.global.js` | 125,606 | 131,338 | +5,732 | 204,800 |
| `style.css` (Tailwind build plus fonts) | 6,220 | 6,300 | +80 | 14,336 |

- The scratch builds of the global and the CSS differ from the ledger by 4 and 27 bytes. Each delta compares 2 builds of the same method.
- Where the entry bytes go, by standalone gzip delta of each module: `draw/mods.ts` 1,684, `detail.ts` 409, `browser.ts` 367, `menu.ts` 304, `msg.ts` 209, `config.ts` 139, `track-view.ts` 123, `draw/alignment.ts` 115. 10 more files add 57 or less each.
- The draft lacks the `g` text, the `bad` legend note, the rows by read strand and some validation. Planned: entry 3,100 to 3,700; worker 1,400 to 1,700; CSS about 100.
- `element.js` after 3b alone: 81,100 to 81,700. The ledger guessed 81,846 after 3a and 3b together.
- 3a measured 3,965 entry bytes, so after 3a and 3b `element.js` is 85,061 to 85,661 (85,089 at the draft's 3,128).
- Ledger effect: 3b costs 1,900 to 2,500 more entry bytes than the ledger.
- With 3c's estimate of 3,980, `element.js` is about 89,069 after 3c. At the ledger values of 3d to 3g it passes 95,232 in 3f, and pick 1 applies there.
- `browser-worker.js` after 3b and 3c: 33,221 + 1,384 + 820 (3c estimate) = 35,425, under 41,984.
- The lazy variant measured `index.js` 78,544 and `element.js` 79,941: 1,180 entry bytes less. That build had one `tsc` error, a name clash at `draw/alignment.ts:176`, which esbuild does not check.
- Tasks: 13 to 15 (opinion). The `B` array reader. The parser and its fixture. Host wiring. Config, session and view checks. Tokens and colors. Strip. Marks and legend. Browser wiring. Menu. Detail. Messages. Docs. Playwright, size rows and the screen.
