# Genome browser release 3c: multi-signal tracks

## Intent

Release 3c lets one `signal` track draw up to 64 BigWig or bedGraph files. Today a signal track holds one file (`src/browser/types.ts:7`, `src/browser/config.ts:30-42`). JBrowse 2 draws such sets as `MultiQuantitativeTrack`, and the importer skips it (`src/browser/jbrowse.ts:5`).

This page fixes the config, the worker path, the 3 layouts, the UI and the gates. It also builds the 6 shared pieces that the overview gives to 3c, for 3d and 3e. A builder writes the plan from this page alone.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser": no server, no remote lookup and no telemetry.
- 2026-12-17: "do this list, ultracode", so all 6 features get built through multi-agent workflows.
- 2026-12-17: "picks are fine" approves the 8 ranked picks of the recon page, and these 3 bind 3c:
  - Pick 1: measure the entry each release, and past 95,232 move the selector behind `import()`.
  - Pick 3: multi-signal is an option of the `signal` type, not a new track type.
  - Pick 6: overlay, stacked and heatmap behind `layout`, by count: overlay up to 4, stacked up to 12, heatmap above.
- 2026-12-17, accepted by reference from the overview appendix, line 3c; review can reopen each one:
  - `scale` is `shared` or `each`: shared by default in overlay and heatmap, each in stacked.
  - A `sources` list sits on a signal track, and `url` stays for the single case.
  - A track holds at most 64 sources, and heatmap is forced above 12.
  - Each source can set its own `color`, as a whole track can today.
  - The tip lists every source up to 12. Above 12 it shows only the source under the pointer.
  - The JBrowse `MultiQuantitativeTrack` import maps its subadapters to `sources`.
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, gates under Node 22.14.0.

Every other choice below is marked "(my call)" and is open to correction at review.

### Answered by the maintainer

- 2026-12-17, "go": the entry cap gets option B now and option A later. A small prep PR turns on esbuild `minifySyntax` for the genome-browser build (measured: `element.js` 77,996 to 76,790, worker 33,221 to 32,691). It also lets `## Unreleased` sit above the version heading in `CHANGELOG.md`. The rest of the cap policy is decided when the 3d spec is written, with the measured 3a to 3c figures.
- 2026-12-17, "go": `scripts/similarity-audit.mjs` runs on 3b's MM/ML parser against the `../audit-corpora` clones, which stay until 3b merges.
- 2026-12-17, "go": this spec is approved.

## Goals

- A `signal` track with `sources` draws up to 64 files in one track, in one of 3 layouts.
- When 1 of 10 sources fails, the other 9 draw, and the failure names its source.
- At 50 sources, 8 regions, heatmap: pan p95 stays at or under the `lim` gate (16 ms at 60 Hz).
- The pointer tip and the Enter key give the value of each source at one position.
- A JBrowse `MultiQuantitativeTrack` with BigWig or bedGraph subadapters imports as one track.
- The 6 shared pieces exist with the interfaces below, ready for 3d and 3e.
- A config without `sources` draws, fetches and saves state as at `9f33f33`.

## Non-goals

- Grouping sources by a metadata field (JBrowse `rows: {field}`), since folders and facets belong to 3a.
- A sample sheet (JBrowse `samplesTsvLocation`), since each source is named in the config.
- Arithmetic across sources: sums, ratios, differences or z-scores.
- Clustering or sorting heatmap rows: rows keep the config order (my call).
- Changes to single-source tracks: no readout line, no Enter text, no new menu row (my call).
- A drop of several files making one multi-source track. A drop still makes one track per file (my call).
- Edits to older specs under `docs/superpowers/` other than the UI spec (my call, as in r2c).
- The UI spec is edited by each release, since `tests/docs-genome-browser.test.ts:211-214` keeps it current. 3c records its tokens, menu rows and keys there: 8 series rows in its token table, the multi-signal menu rows in section 4, the legend keys, and the Enter text in section 7.

## Anti-goals

- A new fetch target: sources are URLs or `File`s the caller passes, with their index files.
- A color or threshold that means more than a color. No value marks a source high, low, passed or failed.
- Opening igv.js, JBrowse, `@gmod`, htslib, htscodecs, modkit or pysam source; only the JBrowse 2 public config docs are allowed.
- A new track type: `sources`, `layout` and `scale` are options of `signal`.
- Per-source file names, colors or errors in the `gb` hash or the share link.
- A change at 1 region for tracks without `sources`: same DOM, pixels, events and state.

## Constraints

- Baseline on `9f33f33`, Node 22.14.0, gzip 9 of the static closure:

| File | Now | Cap or row |
|---|---:|---:|
| `element.js` | 77,996 | cap 95,232 |
| `index.js` | 76,599 | cap 95,232 |
| `browser-worker.js` | 33,221 | cap 41,984 |
| `style.css` | 6,193 | cap 14,336 |
| `formats.js` | 22,179 | row 22,528 |
| `jbrowse.js` | 5,254 | row 6,144 |

- The overview ledger puts `element.js` at 81,846 after 3a and 3b, which build beside 3c.
- Their specs measure 3,965 (3a) and 3,128 (3b) entry bytes, so `element.js` is about 85,089 before 3c.
- Pan gate at 8 regions: p95 9.4 ms against 16 ms (`docs/performance.md:193`).
- `lim` is max(16, 1.1 x refresh interval) (`scripts/genome-browser-benchmark.mjs:290`).
- All gates run under Node 22.14.0: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- Rebase rule: 3c merges third, so before its PR it rebases onto master holding 3a and 3b.
- After that rebase it re-measures every size row of the budget.
- No release edits `src/tokens.json`: 3a adds no token, and 3b and 3c keep their data tokens in `src/browser/style.css` and `LIGHT` in `colors.ts`.
- Files that 3a and 3b both edit, rebased by hand: `src/browser/msg.ts`, `msgs.ts`, `config.ts`, `types.ts`, `browser.ts`, `src/browser/style.css`, `docs/reference/genome-browser-guide.md`, `packages/genome-browser/size-budget.json`, `docs/performance.md`, `docs/reference/genome-browser.md`, `CHANGELOG.md`.
- Files that only 3a also edits: `src/browser/jbrowse.ts`, `src/browser/selector.ts`, `src/browser-cli/check.ts`, `tests/jbrowse-import.test.ts`, `tests/cli-check.test.ts`, `docs/reference/genome-browser-cli.md`, `scripts/genome-browser-benchmark.mjs`, `docs/genome-browser-benchmark-results.json`.
- Files that only 3b also edits: `src/formats/limits.ts`, and in `src/browser/`: `session.ts`, `host.ts`, `data/types.ts`, `colors.ts`, `menu.ts`, `painter.ts`, `footer.ts` and `track-view.ts` (the last 3 as below).
- The test files `tests/messages.test.ts` and `tests/genome-browser.spec.ts` take lines from each release.
- 3b also edits files that this release reworks, for its `--ak-mod-*` tokens and fixed modification keys:
  - `painter.ts:26` (`LegendKey`), `footer.ts:5` (`LABEL`) and `track-view.ts:82-85` (`legend`).
  - The data-token groups of `src/browser/style.css` and `LIGHT` in `colors.ts`.
- On those files 3b wins: its keys join `LegendKey`, and 3c wraps them in `LegendItem` (my call).
- The branch is `feat/genome-browser-r3c`, with one PR for the release.
- Sonnet implements and reviews each task, and Opus reviews the whole branch.
- Each Workflow run holds at most 8 concurrent agents and 40 in total.
- There is no version bump, and changelog lines go under `## Unreleased`.
- `tests/docs-genome-browser.test.ts:141-143` forbids that heading today, and the prep PR relaxes the test.
- The changelog lines land in the closing task, after the rebase onto master holding 3a and 3b (my call). The worktree then runs `npm test` with 3a's test change in place.
- 3c adds that heading if neither 3a nor 3b did.

## Approaches

The recon (`wf_81d7d63f-32a`, 2026-12-17) weighed 4 ways to draw. Its bytes are gzip estimates on a commented-source basis:

| # | Approach | Entry | Worker |
|---|---|---:|---:|
| 1 | Overlay only | 2,000 | 700 |
| 2 | Stacked only | 2,500 | 700 |
| 3 | Heatmap only | 1,500 | 700 |
| 4 | All 3 behind `layout`, default by count | 3,300 | 700 |

The maintainer picked 4 on 2026-12-17 (pick 6). Overlay alone stops reading past about 4 lines. Stacked alone gives 1 px bands at 64 sources. Heatmap alone hides values at 2 to 4 sources.

Two build choices of my own sit under pick 6:

- Data across the worker boundary: one packed `Float32Array` with a `series` count (my call). The other way, `Float32Array[]`, needs `transferList` to walk arrays; `host-util.ts:33` returns early on them. Packing leaves `transferList` unchanged, and 3e reuses the layout for genotype rows.
- Where sources join: one composite reader in the host (my call). The other way is N hidden tracks on the main thread. One `FetchJob` per column keeps `Pane` and the fetch path unchanged; `lean()` and `Cell` each gain one key. Hidden tracks would multiply `Cell` state (`src/browser/pane.ts:11-30`) by up to 64.

## Design

The names, files and signatures of the 6 shared pieces below are mine (my call). 3d and 3e may extend them in their own specs.

### Config and API shapes

`src/browser/types.ts` gains these types, and `src/genome-browser.ts:6` exports `SourceConfig` and `SignalLayout`.

```ts
/** One file of a multi-signal track: exactly one of url, file or text. */
export interface SourceConfig{
  url?:string;file?:File;text?:string;
  /** The tabix index of a bgzip bedGraph, as the `index` of a track. */
  index?:string|File;
  format?:'bigwig'|'bedgraph';
  /** Default: the file leaf, or `text`. A repeated leaf gets ` (k)`, k counted from 1. */
  name?:string;
  /** The rule of `okColor` (config.ts:103). Default: `--ak-series-((k mod 8)+1)`. */
  color?:string;
  /** Session files only: the file name a restored session waits for. */
  local?:string;
}
export type SignalLayout='overlay'|'stacked'|'heatmap';
export interface TrackConfig{
  // every existing key stays
  /** 1 to 64 files drawn in one signal track, in place of url, file and text. */
  sources?:SourceConfig[];
  /** Default by count: overlay up to 4, stacked up to 12. Above 12 the track draws heatmap. */
  layout?:SignalLayout;
  /** Default: each in stacked, shared in overlay and heatmap. `min` and `max` override it. */
  scale?:'shared'|'each';
}
export interface ResolvedSource{data:Input;index?:Input;format:'bigwig'|'bedgraph';name:string;color?:string;indexTried:string[]}
export interface ResolvedTrack{/* existing fields */ sources?:ResolvedSource[]}
```

Rules for `place()` and `checkConfig`:

- A track takes exactly one of `url`, `file`, `text` or `sources`, as the inline text at `config.ts:32` will say.
- A `sources` list of length 1 resolves exactly like `url`, with that source's name and color applied to the track (my call). `ResolvedTrack.sources` stays unset, so it has no Layout row, no readout line, no Enter text, and the Auto/Fixed scale row as today.
- A repeated default name gets ` (k)`, so the tip and legend stay unambiguous (my call).
- With `sources`, `type` must be `signal` or absent; any other type refuses the track with `badKey`.
- `ResolvedTrack.data`, `format` and `index` copy source 1, so readers of those fields need no branch (my call).
- The default ID hashes the joined `keyOf` (`config.ts:29`) of all sources (my call).
- A source that is neither BigWig nor bedGraph fails alone with `sourceFormat`, and the other sources still load.
- Sources past 64 are dropped, `manySources` reports it, and the first 64 load.
- `SRC_MAX=64` sits beside `HL_MAX` in `config.ts` (my call).

Which options vary per source:

| Option | Per source | Per track |
|---|---|---|
| `url`, `file`, `text`, `index`, `format` | yes | not with `sources` |
| `name`, `color` | yes | `name` names the track; track `color` is ignored (my call) |
| `summary`, `style`, `min`, `max` | no | yes |
| `layout`, `scale`, `height`, `visible`, `visibilityWindow` | no | yes |

The effective layout and scale live in `src/browser/draw/signal.ts`, next to the code that reads them (my call):

```ts
export const OVERLAY_MAX=4,STACK_MAX=12;
export const layoutOf=(n:number,l?:SignalLayout):SignalLayout=>n>STACK_MAX?'heatmap':l??(n<=OVERLAY_MAX?'overlay':'stacked');
export const scaleOf=(l:SignalLayout,s?:'shared'|'each'):'shared'|'each'=>s??(l==='stacked'?'each':'shared');
```

Mixed formats and contig names:

- One track may mix BigWig and bedGraph sources, and each source opens its own reader.
- `TrackInfo.contigs` of the track is the union of source contigs, in source order (my call).
- `Assembly.bind` (`src/browser/assembly.ts:61-65`) binds that union, as for any track.
- `FetchJob.contig` carries the union name, and the host maps it to each source's own name.
- The mapping is the rule of `ref()` (`src/browser/host.ts:240-244`): exact name, then alias row, then `normContig`.
- That rule moves into one helper that `ref()` and the composite reader share (my call).
- A source without the contig gives a NaN row, drawn as no data and raising no error (my call).
- `assembly()` (`host.ts:235`) keys the alias map by every name of a row, so any union name finds its row.

### Data flow from worker to main thread

Open:

1. `place()` resolves each source, and `lean()` (`src/browser/worker-client.ts:30`) also strips `sources` from the options of each `FetchJob`.
2. `TrackHost.open` (`host.ts:206-214`) sees `t.sources` and builds a composite reader.
3. Each source opens through the same `shared` map, keyed as a track is: `[format,data,index,gzi,policy]`.
4. So a source and a standalone track of one file share a reader (my call: keeps the rule at `host.ts:190`).
5. The composite holds one count on each source reader, and its last close releases them all.
6. The composite itself never sits in `shared` under the key of source 1. `open` (`host.ts:208`) keys by `[format,data,index,gzi,policy]`, and `ResolvedTrack.data` copies source 1. So the composite key is `multi` plus the joined keys of all sources (my call). Without it, a standalone track of source 1 and the composite would share one reader.
7. Sources open under `Promise.allSettled`, and their failures go into `TrackInfo.bad` (my call).
8. If every source fails, `open` throws the error of source 1 (my call).

```ts
// src/browser/data/types.ts
export interface SourceFail{i:number;code:ErrorCode;message:string;fix:string}
export interface SignalData extends Span{type:'signal';how:'mean'|'max'|'min';values:Float32Array;
  /** Rows packed in `values`: source k at [k*w,(k+1)*w), w=values.length/series. Absent means 1. */
  series?:number;
  /** Sources whose query failed in this window. Their rows are NaN. */
  bad?:SourceFail[]}
// src/browser/host-util.ts:12
export interface TrackInfo{/* contigs, lengths, index as now */ bad?:SourceFail[]}
```

Fetch:

1. `fetch()` (`host.ts:249-259`) runs the composite `get` with the job, as for any track.
2. Each source gets its own `Budget`: a hard `floor(QUERY_BYTES/n)` and `floor(QUERY_RECORDS/n)`, with no lending between sources (my call).
3. At 64 sources that is 4 MiB and 15,625 records per source per query.
4. A truncated source sets `truncated`, and the track shows its truncation chip. Truncation stays independent of answer order (my call).
5. All source queries start at once, and the fetch gate below holds their HTTP requests.
6. Each source summarizes with `summarize` (`src/browser/data/signal.ts:3`) at `px(j)` pixels (`host.ts:38`).
7. A source query that throws gives a NaN row and an entry in `bad`, while an abort rethrows (my call).
8. If every source throws, the first error rethrows, so the track shows its normal error.
9. The rows pack into one `Float32Array` of `px*n` floats, with `series: n`.

Single-source tracks leave `series` absent, so `values` keeps its meaning. Four readers divide by `series`: `draw/signal.ts:7-8`, `draw/signal.ts:13`, `menu.ts:62`, and `trackScale` through `signalRange` (`browser.ts:63`).

Packed typed arrays (shared piece 5), in a new `src/browser/data/pack.ts`:

```ts
export type Flat=Float32Array|Float64Array|Int32Array|Uint32Array|Uint16Array|Uint8Array;
/** n rows of equal length in one buffer, row k at [k*len,(k+1)*len). */
export function pack<T extends Flat>(rows:T[],make:(n:number)=>T):T;
/** Row k of a packed array of `rows` rows, as a view. No copy. */
export function rowOf<T extends Flat>(a:T,rows:number,k:number):T;
```

- `transferList` (`host-util.ts:30-38`) already sends a whole-buffer typed array, so it needs no change.
- `pack` runs in the worker and `rowOf` on the main thread. esbuild drops the unused one from each bundle.
- 3e packs genotype codes as `Uint8Array` rows with the same layout.

The contract for 3e, a matrix of 1,000 samples x 1,000 variants (my call on each rule):

- The layout is the contract, not `pack`. Row k sits at `[k*len,(k+1)*len)`, and the row count travels in the same object, as `series` does here.
- A builder that knows the row count and length before it reads writes into one `make(rows*len)` and skips `pack`. VCF records arrive one variant at a time with every sample. 3e therefore writes variant-major in place, with no array per row.
- 3e learns its variant count only when the query ends. It allocates for its cell cap, then returns one `slice(0,rows*len)`, a copy that owns its buffer. A `subarray` would not transfer and would clone its whole buffer.
- A packed array owns its whole buffer: `byteOffset` 0 and the full `byteLength`. `transferList` moves only such arrays and leaves a partial view to be copied (`host-util.ts:34`). `pack` and `make` output always qualify.
- The host keeps no reference to an array it returns, since the transfer detaches it in the worker. A cache in the host keeps its own copy.
- The main thread never posts a `rowOf` view back to the worker.
- At the 3e cap of 16 M cells per track, a `Uint8Array` matrix is 16 MiB and moves with no copy.

Fetch concurrency limit (shared piece 4):

```ts
// src/formats/limits.ts
/** HTTP requests in flight per origin, per browser. */
export const FETCH_MAX=6;
// src/formats/source.ts:10, types only
export interface FetchGate{take(origin:string,signal?:AbortSignal):Promise<()=>void>}
export interface OpenOptions{policy?:FetchPolicy;pages?:PageCache;blocks?:BlockCache;gate?:FetchGate}
// src/formats/gate.ts, imported by host.ts only
export class Gate implements FetchGate{constructor(max?:number);take(origin:string,signal?:AbortSignal):Promise<()=>void>}
```

- The value is 6 (my call), since Chromium, Firefox and WebKit open at most 6 HTTP/1.1 connections per host.
- Only tracks with `sources` take the gate. Every other track fetches exactly as at `9f33f33`, so existing configs see no timing change on HTTP/2 hosts (my call).
- Place (my call): `fetchRun` (`source.ts:42-64`) awaits `gate.take(origin)` before the `fetch` at `source.ts:45`.
- `src/formats.ts:21` exports `FetchGate` beside `OpenOptions` as a type, which costs 0 bytes.
- It releases in `finally`, after the body is read.
- The in-flight dedup (`source.ts:65-71`) sits outside the gate, so one shared request takes one slot.
- The queue is FIFO per origin (my call). A waiter whose signal aborts leaves the queue and rejects as an abort.
- `TrackHost` holds one `Gate` and passes it to the `open` of each track with `sources`, their index reads included (my call).
- Tracks without `sources`, the reference and the name index get no gate.
- Only `host.ts` imports `gate.ts`, so its code costs worker bytes only.
- The await in `source.ts` costs about 40 bytes in each entry, the worker and `formats.js`.
- It reaches the entry because `assembly.ts:4` and `names.ts:2` import `source.ts`.

The gate contract for 3e and 3g (my call on each rule). 3a's "Show all" does not take the gate. The 3e and 3g specs decide whether their fan-outs do.

- The origin is `originOf` (`source.ts:12`) of the resolved URL. `File`, `Blob`, `ArrayBuffer` and text inputs make no request and take no slot.
- `fetchRun` passes its run signal (`ctrl.signal`, `source.ts:66`) to `take`. When every waiter of a run leaves, the run leaves the queue.
- A slot is held from `fetch` until the body is read or fails. A 200 answer of up to 64 MiB therefore holds one slot for its whole download.
- Nothing that holds a slot waits on another slot, so the queue cannot deadlock.
- The main-thread table reads of `assembly.ts` take no slot: chromSizes, aliases, cytobands and the `trackMeta` table of 3a. They run once at start, outside the host.
- There is no priority. An open of 64 sources makes about 192 requests. A later pan's requests of tracks with `sources` to the same origin wait behind them for about 1.6 s. A pan aborts only the earlier fetches of the tracks it fetches again.
- A fan-out that takes the gate reaches it through `open` in `host.ts` and adds no second gate.

Plain bedGraph sources without an index load whole, each under `PLAIN_CAP` of 64 MiB. Sixty-four of them could hold 4 GiB in the worker. The whole-file loads of one track therefore share one pool of `QUERY_BYTES`, 256 MiB (my call). A load that passes the pool fails with `too-large`. Its fix names bgzip plus tabix, or BigWig.

Open cost at 64 BigWig sources: about 3 range requests per file for header and index root. That is about 192 requests, 6 at a time per origin. At 50 ms per round trip it takes about 1.6 s (estimate).

Memory: `padWindow` (`host-util.ts:20-22`) pads one view on each side, so `px` is 3 view widths. At 50 sources and a 1,286 px column, one answer is 50 x 3,858 x 4 bytes = 772 KB. At 8 columns of 153 px it is 8 x 92 KB = 734 KB.

### Drawing

Scale (`browser.ts:61-68`, `:415`, `:887`):

- `trackScale` also runs at 1 column for tracks with `sources`: the guard becomes `cs.length>1||tv.options.sources`.
- `figure()` at `browser.ts:887` takes the same rule, so the export matches the screen.
- Shared: one `range` over every row of every column in view.
- Each: `DrawOpts.ranges`, one `{min,max}` per source, over all columns.
- `min` or `max` set: the fixed range applies to every source, as for one source today.
- `signalRange` (`draw/signal.ts:6-9`) gains a row argument, so it scans one row or all rows.

`DrawOpts` (`src/browser/painter.ts:31`) gains:

```ts
export interface SeriesInfo{name:string;color:string;bad?:boolean}
// added to DrawOpts:
series?:SeriesInfo[];ranges?:{min:number;max:number}[];
```

- `TrackView` builds `series` from `ResolvedTrack.sources`, `Colors.series` and the failures it holds.
- `Cell` (`pane.ts:11-30`) gains `drawn?:DrawOpts`, the options of its last draw (my call). The readout reads the drawn scale from it.
- `Colors` (`src/browser/colors.ts:13`) gains `series:string[]`, 8 entries from `--ak-series-1..8`.
- Source k takes its own `color`, else `series[k mod 8]`. From source 9 on, colors repeat and names tell sources apart.

Overlay, 2 to 4 sources by default:

- One axis serves all sources; its plate reads `lo to hi` when shared and `scaled per source` when each (my call).
- Default style is `line` when `style` is unset, because bars hide each other (my call).
- Sources draw in config order, so source 1 sits at the bottom (my call).
- `bars` fill at 35% alpha: `#rrggbb59` for hex, else `color-mix(in srgb,<c> 35%,transparent)` (my call).
- Each source draws both signs in its own color; the zero line shows the sign (my call).

Stacked, 5 to 12 sources by default:

- Band k spans `floor(k*H/n)` to `floor((k+1)*H/n)`, less a 1 px `c.line` rule at its bottom (my call).
- Each band draws like one source today, with its own range and the source color for both signs (my call).
- Band plate by band height: 28 px or more shows `name  lo to hi`; 16 to 27 px the name only; under 16 px none (my call).
- The plate is the `scaleLabel` plate (`src/browser/draw/util.ts:12-15`): `textXs`+3 px high, 14 px at the default 11 px text.
- A band of 28 px keeps 14 px of data below its plate. Smaller bands draw data from 2 px below their top.
- Default height: `min(1000, n x 36)`, times 1.25 for `size: 'large'` (my call), so 12 sources give 432 px.

Heatmap, above 12 sources, or chosen:

- Row k spans `floor(k*H/n)` to `floor((k+1)*H/n)`, with no rule between rows (my call).
- Cells cover the pixels in view only, not the padded window, so work stays bounded by the column width.
- The ramp uses `--ak-signal-pos` for values above 0 and `--ak-signal-neg` below 0, over `--ak-bg` (my call).
- Reason: the sign colors then match the bars of every other signal track.
- Alpha is `t`, the value over the range end of its sign, cut to 32 levels per sign (my call).
- NaN draws at alpha 0, `each` takes each row's own range, and `min` and `max` clamp `t`.
- `style` is ignored, and the menu hides it.
- The scale plate draws at the top left, as on any signal track (my call).
- A highlight shows through a cell by 1 minus its alpha, so full alpha hides it there.
- The ruler keeps drawing its highlight bands (`browser.ts:386-396`), so the region stays marked.
- Default height: `clamp(n x 6, 58, 1000)`, times 1.25 large (my call). Fifty sources give 300 px, 6 px a row.
- In heatmap the track is at least n px high, 1 px a row (my call). The Height field, the drag edge and a state height stop there. Below 1 px a row, `pixels` would drop whole sources (see its contract).
- `rgb()` (`colors.ts:4`) parses hex only, so a non-hex ramp token resolves once on a scratch canvas (my call).
- That resolve is a 1 x 1 `fillRect`, then `getImageData`, which every browser answers in sRGB bytes.
- Without a 2D context, as in jsdom, the hex default of `LIGHT` applies.

A layout change in the menu sets the track height to that layout's default (my call). This follows the Translation row of the UI spec (`2026-12-06-genome-browser-ui.md:581`).

`Painter.pixels` (shared piece 2), added to `Painter` (`painter.ts:13-21`):

```ts
/** cols x rows RGBA cells, cell (i,j) at rgba[(j*cols+i)*4], stretched over x,y,w,h without smoothing. Alpha 0 draws nothing. `keep` keys a kept upload; the SVG painter ignores it. */
pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray,keep?:object):void;
```

- `putImageData` ignores the transform, the clip and `globalAlpha`. Track canvases need all 3: `prepareCanvas` sets the pixel ratio, `shift` translates (`painter.ts:75`), `drawTrack` clips (`painter.ts:80`).
- So `CanvasPainter.pixels` fills a scratch canvas with `putImageData`, then calls `drawImage` with `imageSmoothingEnabled=false`.
- The scratch canvas is made on the first call: an `OffscreenCanvas` when defined, else a `canvas` element.
- Nothing touches the DOM at module load, so imports stay SSR-safe.
- `SvgPainter.pixels` writes one `<rect>` per run of equal cells in a row, with `fill-opacity` a/255.
- Cells at alpha 0 write no element in the SVG.
- SVG worst case: 64 rows x 1,286 columns = 82,304 rects with no equal neighbors. The docs point to PNG for such figures (my call).
- Test painters that implement or cast `Painter` gain a `pixels` stub: `tests/browser-draw.test.ts:18` and 8 more files.
- Jsdom tests read the `pixels` arguments through the `Rec` painter, and Playwright reads the canvas pixels back.

The contract for 3e, a matrix of 1,000 samples x 1,000 variants (my call on each rule):

- `rgba.length` equals `cols*rows*4`, since the `ImageData` constructor throws otherwise. A caller that reuses a larger buffer passes a `subarray`.
- Cells tile evenly: cell i spans `x+i*w/cols`. 3e variants sit at genomic positions, so their columns fall at uneven x. Such a caller first rasterizes to one cell per CSS pixel (`cols` equal to `w`).
- Each cell covers at least 1 CSS pixel on each axis. Below that, nearest sampling drops whole rows or columns, and `pixels` gives no warning.
- `cols` and `rows` are each at most 16,384, the canvas side of `export.ts:12`. A call past it draws nothing.
- Without `keep`, callers pass only the rows in view. The painter uploads into one scratch canvas that grows to the largest call and never shrinks. `drawImage` reads its top-left `cols` x `rows`. 3c's heatmap calls it this way.
- With `keep`, an object such as the data of the column, the painter keeps one canvas per `keep` in a `WeakMap`. It uploads only when `rgba`, `cols` or `rows` differ from the last upload under that key.
- The scratch canvas and the `WeakMap` live at module level, made on first use. `TrackView.draw` (`track-view.ts:214`) and `paint` (`browser.ts:388`) build a new `CanvasPainter` on every draw, so a cache on the painter would never hit.
- 3e passes its data as `keep` and rasterizes every sample row of the padded window once per data and range. A pan then moves `x` and a row scroll moves `y`, with no upload. 1,000 rows x 3,858 px is 15 MiB, too much to upload on every frame.
- `imageSmoothingEnabled` is restored after the call, so later draws on the track canvas keep their smoothing.
- `SvgPainter` writes at most 200,000 `pixels` rects per document (`SVG_CELLS`, `painter.ts`). Past that, `figureSvg` throws a `RangeError` that names PNG.
- The export dialog shows that error in its status line, as it does for PNG (`dialogs.ts:56`). `dialogs.ts:54` gains the `try`.
- One heatmap of 64 rows x 2,560 px writes at most 163,840 rects, under the cap. Three full heatmaps of 64 rows at 1,286 px write 246,912 and pass it. So does a 3e matrix of 1,000 rows. Those figures export as PNG.

Cost at 50 sources against the 16 ms pan gate:

- Measured in Node 22.14.0 on an Apple M3 Max, with a scratch script, for the CPU half of a frame.
- Range scan of 50 rows x 3,858 px, plus a fill of 1,286 cells per row: p95 0.68 ms.
- The same work at 64 rows takes 0.86 ms. At 50 rows x 153 cells, one of 8 columns: 0.05 ms, so 0.4 ms for 8.
- Not measured: the canvas blit of 1,286 x 50 cells, estimated under 1 ms per column in Chromium.
- Not measured: stacked at 12 draws 12 band passes per column, each like one signal track at 1/12 height.
- Overlay at 4 draws 4 paths per column.
- The 2 new benchmark gates measure the real totals.

### UI

Legend keys with a label and a color (shared piece 1), in `painter.ts`:

```ts
export interface ColorKey{label:string;color:string;mark?:'box'|'line'|'ramp'}
export type LegendItem=LegendKey|ColorKey;
```

- `LegendGroup.keys` (`src/browser/footer.ts:7-17`) changes from `LegendKey[]` to the wider `LegendItem[]` type.
- The tag `values` list (`footer.ts:15`, fed in `browser.ts:386-396`) folds into `ColorKey` items, since `tagKey` already returns `{label,color}`.
- Marks (my call): `box` is the 16 x 8 tag box of `footer.ts:40-42`; `line` is a 2 px line at y 8; `ramp` is 8 steps of 2 px, alpha 1/8 to 1.
- `ColorKey` items never dedupe across groups, while `LegendKey` items dedupe as today (`footer.ts:35`).
- The closed parts that open up: `LegendKey` (`painter.ts:26`), `LABEL` (`footer.ts:5`) and `TrackView.legend` (`track-view.ts:82-85`).
- `TrackView.legend` turns from a getter into the method `legend(c:Colors):LegendItem[]`.
- Overlay and stacked: one key per source, mark `line` for the line style, else `box`.
- Heatmap: two `ramp` keys, `above zero` in `signal.pos` and `below zero` in `signal.neg` (my call).
- A failed source's label reads `<name>, not loaded` (my call).
- 3d adds arc and link keys, and 3e adds call classes, through the same type.

The contract for 3d and 3e (my call on each rule):

- `color` is a resolved color from `Colors`, never `var()`. The footer draws each mark on a 16 px canvas (`footer.ts:39-45`), and a canvas `fillStyle` reads no custom property.
- A `box` key whose color equals `c.bg` draws the dashed outline of `footer.ts:41`, as a tag value does today. Folding `values` into `ColorKey` keeps that rule.
- `legend(c)` runs on every paint (`browser.ts:394`), so keys follow a theme change. It reads options and the last data only and scans no records.
- A group lists at most 12 `ColorKey` items from 3c. Overlay and stacked stop at 12 sources, and heatmap gives 2 ramp keys.
- 3d may add marks to the `mark` union, such as an arc. The footer draws an unknown mark as `box`.
- Labels reach the page as text nodes through `h()`, so a file or sample name never becomes markup.
- 3e's call-class keys repeat once per genotype track, since `ColorKey` items never dedupe.

Pointer readout (shared piece 3), in `painter.ts`:

```ts
export interface ReadLine{text:string;color?:string}
/** The values under x,y of one drawn cell, for the pointer tip. [] for a type without a readout. */
export function readout(d:TrackData,v:ViewWindow,h:number,o:DrawOpts,c:Colors,x:number,y:number):ReadLine[];
```

- It dispatches by type: 3c fills `signal` data with `series`, and 3e adds `variant`.
- The alignment coverage counts stay where they are (`browser.ts:271-272`).
- The tip lives at `browser.ts:259-273`; the overview's `:259-276` is stale.
- The tip shows one line per `ReadLine`, under the position it shows today. A line with `color` starts with an 8 x 8 swatch set through `style.background`.
- The tip keeps its `b` (position) and `n` (alignment counts) spans of `browser.ts:267`. 3b appends its modification part to `n`. The `ReadLine` lines go in one new element after `n` (my call), which is empty for alignment tracks.
- Up to 12 sources: one line per source, in config order.
- Above 12: the line of the row under the pointer, `floor(y*n/H)`.
- Line text (my call): `<name> <value>`, `toPrecision(3)` as `num` (`draw/util.ts:10`). NaN reads `no data`; a failed source `not loaded`.
- Single-source signal tracks get no readout line, so 1 region stays identical (my call).

The contract for 3e (my call on each rule):

- `x` is in CSS pixels from the left edge of the column. `y` is in CSS pixels from the top of the track body, before any scroll. `h` is the track height.
- `d` and `o` are the data and options of the last draw (`Cell.last` and `Cell.drawn`), so the numbers match the pixels.
- A type that scrolls rows inside the track (3e, pick 4) puts its scroll offset in `DrawOpts`. `readout` then maps `y` to a row as the draw did.
- `readout` runs on every pointer move. It is synchronous, sends no fetch and scans no records. Here it reads one index per row, and 3e does one binary search over variant starts.
- It returns at most 12 lines (`TIP_MAX`). 3e returns the line of the sample under the pointer, not one line per sample.
- `color` follows the `ColorKey` rule: a resolved color. `c` is the same `Colors` that `drawTrack` takes (`painter.ts:78`), so 3e reads its `--ak-gt-*` colors there.
- The Enter text of the Keyboard section is 3c's alone. 3e writes its own keyboard text and does not read 1,000 samples into the live region.

Menu (`src/browser/menu.ts:104-115`) for a signal track with 2 or more `sources`. The rows and their order are mine (my call):

| Row | Control | Writes |
|---|---|---|
| Layout | Overlay, Stacked, Heatmap, the effective one checked. Above 12 sources, Overlay and Stacked are disabled, with the note `Heatmap above 12 sources` | `layout`, `height` |
| Summary | as today | `summary` |
| Style | as today; hidden in heatmap | `style` |
| Scale | Shared, Each, Fixed. Fixed shows the Range fields of `menu.ts:111` | `scale`, `min`, `max` |
| Sources | one row per source: swatch and name. A failed one adds a danger chip with its code, then its message | none |
| Retry failed sources | shown when a source failed; it reopens the whole track | none |

- The Sources list scrolls past 12 rows (my call).
- Single-source tracks keep the Auto and Fixed row of `menu.ts:111`.
- One Scale row with 3 segments avoids a second row named for the same option (my call).
- Retry reopens the whole track, through the path the error panel uses today (my call).

Partial failure:

- Each failed source fires one `error` event: `sourceFailed`, the source's own code, `trackId` of the track (my call).
- A later failure of the same source stays silent until the track reopens (my call: avoids 1 event per pan).
- A warn chip `N sources not loaded` sits at the top right, styled as the truncation chip (`track-view.ts:165`) (my call).
- The whole-track error `tv.err` (`track-view.ts:181`) is set only when every source fails.

SVG and PNG export (`src/browser/export.ts:29-62`):

- The label column of a multi-source track lists its sources under the track name (my call).
- Each line holds an 8 x 8 swatch and the name, at `textXs`+4 px per line.
- Lines stop when the track height is full, and the last one then reads `and N more`.
- In heatmap, when rows are 12 px or taller, each name sits beside its row instead (my call).
- The 3 px stripe at `export.ts:50` keeps the signal swatch of `export.ts:23`.

Tokens `--ak-series-1..8` (shared piece 6):

- They live in the data-token groups of `src/browser/style.css`, at all 3 places: `:64-73`, `:89-98`, `:109-118`, plus `LIGHT` in `colors.ts:15-19` as defaults (my call).
- They stay out of `src/tokens.json`, following the band tokens (`docs/reference/genome-browser.md:368`).
- Series 1 equals `--ak-signal-pos` in each theme, so the first source keeps today's color.
- Values come from a search over OKLCH, scored by the method of `tests/browser-pairs.test.ts:310-321` (my call).
- That method is OKLab distance x 100 after the Machado 2009 matrices at severity 1.
- Each color is at least 3:1 against both `bg` and `panel` of its theme.
- Each dark color keeps the hue of its light pair within 20 degrees.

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

Smallest pair distance, normal / deuteranopia / protanopia:

| Colors in use | Light | Dark |
|---|---|---|
| First 2 | 30.0 / 25.4 / 26.6 | 28.1 / 24.9 / 26.4 |
| First 4 | 23.2 / 15.2 / 14.8 | 19.0 / 14.0 / 12.7 |
| All 8 | 16.9 / 11.7 / 11.9 | 14.7 / 9.8 / 9.8 |

- Contrast: light 3.36 to 14.74 on `bg`, at least 3.16 on `panel`. Dark 3.33 to 11.64 on `bg`, at least 3.01 on `panel`.
- Both tables were rerun through the code of `tests/browser-pairs.test.ts:310-321` itself, with equal results.
- The dark set of 8 falls to 9.8, below the 13 of the pair colors. The measured floor of 9.8 across 8 series colors is accepted (my call). Colors 5 to 8 appear only at 5 or more sources, where names and band plates carry identity.

### Keyboard and screen reader

- Enter on a focused track with 2 or more `sources` writes every source's value to the live region (`browser.ts:120`) (my call).
- The position is the center line of the active region (my call).
- The text is `<track> at <contig>:<pos>: <name> <value>, ...` in config order, about 1,500 characters at 64 sources.
- Today Enter does nothing on a signal track, which has no items (`browser.ts:616-620`), and single-source tracks keep that (my call).
- The shortcuts sheet row at `src/browser/dialogs.ts:10` adds `or read the values of a multi-signal track` (my call).
- The track's `aria-label` (`track-view.ts:110`) gains `, N sources`, and `, K not loaded` when K failed (my call).
- In overlay and stacked the footer legend lists every source name as text, so a screen reader reads the set. In heatmap it gives 2 ramp keys, and the Enter text carries the names.
- The Layout and Scale rows are segmented groups, as today. Disabled segments carry `aria-disabled`, with the note as description.

### Messages

Each new text is a `Msg` in `src/browser/msg.ts`, listed in `msgs.ts`, in the 3-part style. The 5 names and their parts are mine (my call):

| Msg | What | Cause | Fix begins |
|---|---|---|---|
| `manySources(path,n)` | `tracks[i].sources` | the list has n sources and 64 load | Split them over tracks of at most 64 |
| `sourceFormat(path,f)` | `tracks[i].sources[k]` | f is not a signal format | Give a BigWig or bedGraph file |
| `layoutForced(path,l,n)` | `tracks[i].layout` | l draws at most 12 sources, so the track draws heatmap | Remove layout, or set 'heatmap' |
| `sourceFailed(track,k,name,m)` | `<track> source k (<name>)` | the cause of m | the fix of m |
| `sourcesMissing(track,names)` | `Choose file` | the pick lacks named files of the track | Choose every file of the track at once |

- `badKey` covers `sources` that is not an array of objects, and a source without exactly one input.
- It also covers `layout`, `scale`, `sources[k].name`, `sources[k].color`, and a `type` other than signal.
- `checkConfig` (`config.ts:111-148`) reports all of them, and the browser shows them as config errors at start (`browser.ts:944`).
- The inline refusal text at `config.ts:32` becomes, for every track, `A track needs exactly one of url, file, text or sources`.

### Limits

| Limit | Value | Where |
|---|---:|---|
| Sources per track | 64 | `SRC_MAX`, `config.ts` |
| Overlay by default | up to 4 | `OVERLAY_MAX`, `draw/signal.ts` |
| Stacked by default, and its maximum | up to 12 | `STACK_MAX`, `draw/signal.ts` |
| HTTP requests in flight per origin | 6 | `FETCH_MAX`, `limits.ts` |
| Bytes per source per query | `QUERY_BYTES`/n, 4 MiB at 64 | host composite |
| Records per source per query | `QUERY_RECORDS`/n, 15,625 at 64 | host composite |
| Whole-loaded bedGraph bytes per track | 256 MiB | `QUERY_BYTES` pool |
| Tip lines | 12 | `TIP_MAX`, `readout` |
| `pixels` rects in one SVG document | 200,000 | `SVG_CELLS`, `painter.ts` |
| Heatmap track height, at least | n px, 1 px a row | `track-view.ts` |
| Ramp levels per sign | 32 | `draw/signal.ts` |

### Session and state

- `STATE_KEYS` (`src/browser/session.ts:9`) gains `layout` and `scale`, the only new state keys.
- `ALLOWED` (`config.ts:89`) gains their values, so `ENUM` (`session.ts:12`) checks them.
- They are written only when set, and the `gb` hash carries nothing else for sources.
- `DRAWN` (`browser.ts:45`) gains `layout` and `scale`, so a change of either redraws from data in hand (my call). Without them `setOptions` (`browser.ts:549`) loads the window again, up to 64 sources, on every switch. 3b adds `modThreshold` and `modCode` to the same set.
- `TrackView` drops `layout` and `scale` on a track without `sources` (`track-view.ts:91-96`).
- `setState` with `layout: 'overlay'` on a 50-source track keeps the value and draws heatmap (my call).
- `exportSession` (`browser.ts:875`) runs `portable` (`session.ts:76-81`) on each source.
- There a `File` becomes `local: <name>`, and a `File` index is dropped.
- A restored track with any `local` source waits as one `LocalFile` row (`localOf`, `session.ts:83-86`).
- Its files text lists up to 3 names, then `and N more` (my call).
- `reopen` (`browser.ts:527-532`) takes the first file of a pick today and compares no names. For a track with `local` sources it matches each source to a picked file by name, and one pick must hold every named file (my call).
- Otherwise `sourcesMissing` shows in the row and nothing opens.
- The row has no message slot today (`selector.ts:63-67`). `LocalFile` gains `note?:string`, which the selector shows under `files` in the warning color (my call).
- 3a rebuilds the selector list only when the ordered IDs, the local row count or the metadata generation change. On the rebase, that check also takes the joined `note` texts of the local rows, so a new note shows.
- The local row's file input already takes several files (`selector.ts:64`, `multiple`), so one pick can hold every source.
- The start-up filter at `browser.ts:935` checks `t.local` only. It also catches a track whose `sources` hold a `local`, else the track fails to place.
- URL sources of the same track stay URLs and need no pick.

### JBrowse import

`src/browser/jbrowse.ts` maps a `MultiQuantitativeTrack` with a `MultiWiggleAdapter`. The rules below are mine, from the public docs (my call):

- `TYPES` (`jbrowse.ts:5`) drops the `KEEP('multi-signal tracks')` skip, so the track imports.
- Each entry of `subadapters` with a signal type in `ADS` (`jbrowse.ts:66-73`) becomes a source.
- That covers `BigWigAdapter`, `BedGraphAdapter` and `BedGraphTabixAdapter`, the 3 signal adapters in `ADS`.
- The location comes from the `ADS` key through `at()` (`jbrowse.ts:64`).
- Its `name` carries over, and its `color` carries over when `okColor` passes.
- Each string of `bigWigs` becomes a `{url}` source, resolved against `baseUri`.
- Other subadapter types, `samplesTsvLocation` and `group` are skipped, with one reason each.
- More than 64 subadapters: the first 64 import, with one skip line.
- Layout comes from the first `LinearWiggleDisplay` in `displays`.
- There `mark: 'rect'` gives heatmap, `rows: ''` gives overlay, and `rows: 'source'` or none gives stacked (my call).
- `rows` as an object (a field) gives stacked, with a skip line for the grouping.
- `mark` values `line`, `point` and `bar` map to `style` `line`, `points` and `bars` (my call).
- Above 12 sources no `layout` is written, since heatmap is forced.
- Retired keys (`defaultRendering`, `autoscale`, `minScore`, `maxScore`, `scaleType`) are not mapped.
- These field notes are paraphrased, so the builder re-reads 2 public pages before coding:
  - `https://jbrowse.org/jb2/docs/config_guides/quantitative_track/`
  - `https://jbrowse.org/jb2/docs/config/multiwiggleadapter/`
- `orderConfig` (`jbrowse.ts:177`) places `sources`, `layout` and `scale` after `type`.
- 3a also rewrites `ORD.trk` (`jbrowse.ts:174`) and merges first. After the rebase the list is `['id','name','type','sources','layout','scale','format','url','index','category','metadata']`.
- A source keeps the key order `url`, `index`, `format`, `name`, `color` (my call), so 2 imports diff cleanly.
- The `multi` track at `tests/fixtures/browser/jbrowse/skips.json:218` moves into a new `multi.json` (my call).
- `tests/jbrowse-import.test.ts:148` drops `multi` from the list of skipped track types, and the title at `:147` says 6 other track types.
- `docs/reference/genome-browser-guide.md:570` loses the skip line of the `multi` track.
- The count at `:578` drops by 1. 3a removes `:574` and merges first, so after the rebase the line reads `22` less 2: `wrote skipped.json (2 tracks, 20 skipped parts)`. `tests/docs-genome-browser-guide.test.ts` runs the block and checks it.

### CLI check

`genome-browser check --config` reads each track through `trk` (`src/browser-cli/check.ts:155-161`), which returns when `url` is absent. A track with `sources` would then have none of its files probed.

- The loop at `check.ts:166` also runs `trk` on each source with a `url`, with the source's `format` and `index` (my call).
- 3a adds `trackMeta` at `check.ts:164`, so the 2 edits sit 2 lines apart.
- `tests/cli-check.test.ts` gains a config whose 2 sources are both probed.
- `cli.js` bundles `check.ts` and `jbrowse.ts`, so both changes count against its row (see Estimates).

### Docs to update

- `docs/reference/genome-browser.md`:
  - Tracks table, Signal row (`:104`): `sources`.
  - Display options (`:109-123`): `sources`, `layout`, `scale`, per-source `name` and `color`.
  - Limits (`:183`): 64 sources, 6 requests per origin, the per-source budget, the 256 MiB pool.
  - Y range (`:237`): shared, each and fixed.
  - Keyboard (`:286`): Enter on a multi-signal track.
  - Errors (`:315`): per-source failure, the chip and the events.
  - Session and sharing (`:355`): `layout` and `scale` in state; sources out of the hash; local sources.
  - Appearance (`:364`, `:368`, `:387`): series tokens and their table, ramp keys, PNG for large heatmaps.
- `docs/reference/genome-browser.md`, Readers (`:409`): `FetchGate` in `formats.js`.
- `docs/reference/genome-browser-guide.md`: a multi-signal example, the import line at `:570` and the count at `:578`.
- `docs/reference/genome-browser-cli.md`: the `--config` row (`:128`) adds the URLs of `sources`. The import table (`:173-186`) gains a `MultiQuantitativeTrack` row. 3a edits both places too.
- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`: 8 rows in the token table, `--ak-series-1` to `--ak-series-8`, with their light and dark contrast. Section 4 gains the multi-signal menu rows and section 7 the Enter text.
- `docs/reference/genome-browser.md:204`: `exportSvg()` throws a `RangeError` past 200,000 `pixels` rects and names PNG.
- `docs/performance.md`: the 2 new gates and the size rows.
- `CHANGELOG.md`: lines under `## Unreleased`.
- `src/browser/dialogs.ts:10`: the shortcut text.

### Tests and fixtures

No new binary fixture and no network. bedGraph sources are `text` made inside each test:

```ts
// tests/browser-multi-signal.test.ts
/** Seeded bedGraph of chr1: 2,000 lines of 10 bp, value sin(i/37+k)*10 plus LCG noise. */
const bg=(k:number,n=2000):string=>{/* ... */};
const srcs=(n:number)=>Array.from({length:n},(_,k)=>({text:bg(k),format:'bedgraph' as const,name:`s${k+1}`}));
```

Vitest, `worker: false`:

- Config: the shapes, the one-input rule, 65 sources, mixed formats, a non-signal source, a non-signal type, `layout` above 12.
- Host: 3, 10 and 50 sources; packed length `px*n`; `series`; union contigs; per-source names `chr1` and `1`.
- Partial failure: 1 of 10 sources is a `File` with a wrong BigWig magic. 9 rows draw, 1 `error` event fires, the chip reads `1 source not loaded`.
- Budget: the per-source split; `truncated` when one source passes its share.
- Gate: a stubbed `fetch` with held answers. At most 6 in flight per origin, FIFO, an abort leaves the queue, 2 origins run 6 each. A track without `sources` opens with no gate and takes 0 slots.
- One source: a `sources` list of length 1 resolves like `url` with the source name and color, and has no Layout row.
- Pack: `pack` and `rowOf` round trip for `Float32Array` and `Uint8Array`; `transferList` returns 1 buffer.
- Draw through the `Rec` painter: overlay paths per source; stacked plates at band heights 28, 27, 16 and 15 px.
- Heatmap: `pixels` arguments, NaN at alpha 0, 32 levels per sign; a height under n px rises to n.
- SVG `pixels`: equal runs merge into one rect, and alpha 0 writes nothing. A document past 200,000 rects throws, and the export dialog shows the error.
- Legend: `box`, `line` and `ramp` marks; no dedupe across groups; the `not loaded` label; a `box` in `c.bg` draws dashed.
- Readout: n lines up to 12; 1 line above 12, picked by `y`; `no data`; `not loaded`.
- Session: `layout` and `scale` round trip in the hash; no source data in it; `portable` sources; reopen with all files and with 1 missing.
- Options: a `layout` or `scale` change sends 0 fetches.
- JBrowse: `multi.json` with `subadapters`, `bigWigs`, `rows`, `mark`, 65 subadapters and one non-signal subadapter.
- Tokens: the light block of `style.css` equals `LIGHT`, and its 2 dark blocks equal each other.
- Contrast: each token is 3:1 or more on `bg` and on `panel` of its theme.
- Color vision: the test asserts the 6 measured triples above with `toEqual`, as the pair test does (my call).
- That code is `tests/browser-pairs.test.ts:310-321`, run as is, and it reproduces its strand-edge row of 16.9, 16.4 and 14.9.
- 1 region: a config without `sources` gives the same draw calls and state as at `9f33f33`.

Playwright, `tests/genome-browser.spec.ts`, Chromium and WebKit:

- 10 text sources: switch layouts in the menu, count tip lines, press Enter and read the live region.
- Heatmap: canvas pixels of 2 rows read back within 2 per channel of the ramp.
- The existing axe check covers the new menu rows and the tip.

Benchmark, `scripts/genome-browser-benchmark.mjs`:

- `multi50` (my call): 50 sources, heatmap, 8 regions of 3 kb, pan p95 at most `lim`.
- `multi12` (my call): 12 sources, stacked, 1 region, pan p95 at most `lim`.
- No fallback is built in advance (my call). If `multi50` or `multi12` fails at 16 ms, the build stops and reports the measured p95 to the controller.
- Sources are `D+'signal.bw?k='+i`, distinct URLs over the existing file (my call). Both the gate and the page cache then work.
- The gate count grows by 2. 3a adds 5 and 3b none, so after the rebase it goes from 27 to 29.

## Acceptance gates

At the branch head, after the rebase onto 3a and 3b, under Node 22.14.0:

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass or the RR-8 timeout only; CI passes.
- `npm run benchmark:genome-browser`: 29 of 29 gates: the 22 of today, the 5 of 3a, `multi50` and `multi12`.
- `npm run check:size` and the cap test: `element.js` at most 95,232, `browser-worker.js` at most 41,984.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- 1 region without `sources`: the 2b and 2c 1-region tests pass unchanged.
- 9 of 10 sources draw when 1 fails, with 1 `error` event and the chip.
- The gate test holds at most 6 requests in flight per origin, and tracks without `sources` take no slot.
- The series tokens pass the contrast and color-vision test above.
- The `formats.js` and `jbrowse.js` rows are re-measured and written in `size-budget.json`.

## Left to the builder

- The exact `Msg` texts, in the 3-part style.
- Where the 256 MiB pool hooks into the whole-file bedGraph load.
- The arithmetic from pointer y to the row index of the readout.
- Where the sources chip sits beside the truncation chip.
- Whether the benchmark server answers Range requests on `signal.bw?k=i`. If not, the scenario repeats one URL and says so.
- The JBrowse field names, after re-reading the 2 public pages.
- The task split inside each lane.

## Estimates

Bytes are estimated by one method: esbuild `--minify-whitespace --format=esm --bundle=false`, then `gzip -9`, on each module a change lands in. The ratio is gzip bytes per code line, comment lines excluded. "Marginal" is the gzip of the `index` entry closure, less that closure with the module stubbed, and it is used where measured.

| Module | Bytes per line |
|---|---:|
| `draw/signal.ts` | 27.0, marginal 20.8 |
| `painter.ts` | 23.8 |
| `footer.ts` | 32.8 |
| `menu.ts` | 35.5, marginal 27.7 |
| `export.ts` | 26.1, marginal 14.8 |
| `browser.ts` | 25.1 |
| `track-view.ts` | 28.3 |
| `config.ts` | 30.6 |
| `session.ts` | 26.2 |
| `msg.ts` | 59.9 |
| `host.ts` | 21.6 |
| `source.ts` | 19.3 |
| `jbrowse.ts` | 29.1 |

Entry, planned code lines times ratio:

| Module | Lines | Bytes |
|---|---:|---:|
| `draw/signal.ts`: layouts, ramp, range, readout | 41 | 853 |
| `painter.ts`: `pixels` on 2 painters, dispatch | 12 | 286 |
| `footer.ts`: 3 marks, no dedupe | 5 | 164 |
| `export.ts`: label column | 6 | 89 |
| `menu.ts`: 3 rows and the list | 14 | 388 |
| `browser.ts`: scale guard, tip, Enter, events, reopen | 21 | 527 |
| `track-view.ts`: legend, series, chip, height, cleaning | 16 | 453 |
| `config.ts`: `place` and checks | 18 | 551 |
| `session.ts`: keys, `portable`, `localOf` | 5.5 | 144 |
| `msg.ts`: 5 messages | 5 | 300 |
| `colors.ts`: 8 defaults and reads | 2 | 142 |
| `worker-client.ts`, `pack.ts`, `source.ts` | 3.5 | 79 |
| Total | | about 3,980 |

- That is 66% above the ledger's 2,400, past its 30% range, though no cap is passed.
- With the standalone ratio in all 13 modules, the total is about 4,410.
- Line counts are guesses with about 30% error. The entry lands between about 2,800 and 5,700.
- The contract rules for 3d and 3e add about 200 entry bytes (estimate). They are the `DRAWN` keys, the local row note, the heatmap height floor, the `pixels` cache and the SVG cap. That sits inside the range above, so 3,980 stays the point estimate.
- The 3,980 entry estimate stands (my call). The maintainer decides the rest of the cap policy when the 3d spec is written.
- If room runs short, pick 1 applies first: the selector moves behind `import()`, which 3a measured at 2,633 bytes. Dropping the Sources menu list (about 390 bytes) comes second (my call).
- `element.js` before 3c: 77,996 + 3,965 (3a, measured) + 3,128 (3b, measured) = 85,089.
- After 3c: 85,089 + 3,980 = 89,069, which is 6,163 under the cap. The range is 87,889 to 90,789.
- With 3d to 3g at their ledger values (6,600 in all), `element.js` reaches 93,019 after 3e. It reaches 95,419 after 3f, 187 over the cap. Pick 1 then fires in 3f, and 3g ends near 93,036.
- At the high end of 3c, 5,700, `element.js` passes the cap in 3f by 1,907. With pick 1, 3g ends near 94,756, 476 under the cap.
- Worker: host composite 22 lines (475), `gate.ts` 10 (193), `source.ts` 2 (39), `pack` 2 (50), pool 3 (65). The worker total is about 820 against the ledger's 500.
- `browser-worker.js` after 3b and 3c: 33,221 + 1,384 (3b, measured) + 820 = 35,425, under 41,984.
- CSS, measured on the source stylesheet: 24 token entries in 3 blocks add 121 gzip, and a swatch rule adds 30, about 150 in all.
- `formats.js`: 22,179 + 75 (3b) + 39 = 22,293, under its row of 22,528.
- `jbrowse.js`: 18 lines x 29.1 = 524. With 3a's 464 it is 5,254 + 464 + 524 = 6,242, over the row of 6,144. The row rises to 7,168, the next KiB; `jbrowse.js` has no cap.
- `cli.js` bundles `jbrowse.ts` and `check.ts`. 3a measured 363 bytes in `cli.js` for 464 in `jbrowse.js`, so 3c adds about 410 there, plus about 40 for `check.ts`.
- `cli.js` then sits near 26,698 + 393 (3a) + 450 = 27,541, about 107 under its row of 27,648. If the rebuild passes the row, the row rises to 28,672; `cli.js` has no cap.

Tasks: about 19 (opinion), in 3 lanes and 1 closing step:

- Lane W, worker, 5 tasks: gate, pack, composite host, budget and pool, shared contig helper.
- Lane D, draw, 6 tasks: `pixels`, overlay, stacked, heatmap and ramp, legend items, readout and export.
- Lane U, UI, 6 tasks: config and messages, menu, tip and keyboard, errors and chip, session, tokens.
- Closing, 2 tasks: the JBrowse import, then docs, benchmark gates and size rows.
