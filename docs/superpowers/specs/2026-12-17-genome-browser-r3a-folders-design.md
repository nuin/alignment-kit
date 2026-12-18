# Genome browser release 3a: track folders, metadata facets and the trackMeta table

## Intent

The track selector of `@nuin/genome-browser` is one flat list. `src/browser/selector.ts` (78 lines) makes one `li` per track and rebuilds the whole list on every `refresh` (`selector.ts:68-76`). `TrackConfig` has no `category` or `metadata` (`types.ts:7`). The JBrowse importer skips `category` with a message (`jbrowse.ts:25`, `:152`). A config of 5,000 tracks gives a list of 5,000 rows.

Release 3a adds `category` and `metadata` to `TrackConfig` and a `trackMeta` table to `BrowserConfig`. The selector gains a folder tree, a text filter, facet chips with counts and a `Show all` button per folder. The JBrowse import keeps `category` and `metadata`. 3a is the first of the parallel releases 3a, 3b and 3c, and it merges first.

## Decisions (user)

- 2026-12-16: keep "nothing leaves the browser". No server, no remote lookup, no telemetry.
- 2026-12-17: "do this list, ultracode". All 6 features of release 3 get built through multi-agent workflows.
- 2026-12-17: "picks are fine". The 8 ranked picks of the recon are approved. Three bind 3a:
  - Pick 1: measure each release. If an entry would pass 95,232, the selector with folders moves behind `import()`.
  - Pick 3: no new track types.
  - Pick 7: folder metadata is inline on `TrackConfig`, plus a `trackMeta` TSV by URL or `File`.
- 2026-12-17, accepted by reference (overview appendix, 3a). Review can reopen each one.
  - A `Show all` button per folder, limited to 24 tracks, with a notice above that.
  - TSV: the first column is the track id, and a column named `category` holds a `/` path.
  - JBrowse metadata: strings, numbers and booleans are kept as text. Nested values are skipped with one message per kind.
  - Folder open state and the filter are memory only.
- 2026-12-17, this run: "picks are fine, ultracode".
- Standing: zero runtime dependencies, clean-room code, no pathogenicity or pass/fail logic, gates under Node 22.14.0.

Every other choice below is marked "(my call)".

### Answered by the maintainer

- 2026-12-17, "go": the entry cap gets option B now and option A later. A small prep PR turns on esbuild `minifySyntax` for the genome-browser build (measured: `element.js` 77,996 to 76,790, worker 33,221 to 32,691). It also lets `## Unreleased` sit above the version heading in `CHANGELOG.md`. The rest of the cap policy is decided when the 3d spec is written, with the measured 3a to 3c figures.
- 2026-12-17, "go": `scripts/similarity-audit.mjs` runs on 3b's MM/ML parser against the `../audit-corpora` clones, which stay until 3b merges.
- 2026-12-17, "go": this spec is approved.

## Goals

- A config of 5,000 hidden tracks opens the selector, with closed folders, in at most 100 ms in Chromium.
- A user finds a track by typing words or by pressing facet values, and the list says how many match.
- A sample sheet as a TSV gives folders and metadata without an edit to the config.
- `genome-browser import` keeps the `category` and `metadata` of JBrowse 2 tracks.
- A config with no `category`, no `metadata`, no `trackMeta` and under 10 tracks keeps the 0.8.0 selector DOM.

## Non-goals

- Lazy creation of track views. Every track still gets a `TrackView` at start-up (`browser.ts:490`). The start-up gate below measures its cost at 5,000 tracks.
- State and links above 1,000 tracks. `cleanState` refuses a state of more than 1,000 tracks (`session.ts:17`), and `readHash` stops at 65,536 characters (`session.ts:11`). Both stay. Above 1,000 tracks `setState(getState())` throws and a link does not restore, as on master today. The state format stays (my call). `docs/reference/genome-browser.md` says `getState`, `setState` and share links cover at most 1,000 tracks. A later release changes the format.
- A per-folder `Hide all`, drag between folders, folder rename and folder colors (my call).
- A facet value for tracks that lack a key (my call). A missing value has no text that a real value cannot also take, so its chip label could collide.
- `role=tree`, roving focus and arrow keys in the selector (approach C).
- A fetch limit for `Show all`. The host fetch limit is 3c's piece (overview owner table).
- Legend keys, `--ak-*` tokens and `Painter` changes. 3b and 3c own them.
- Moving the selector behind `import()` in this release. The selector stays static (my call). Pick 1 moves it behind `import()` only when an entry would pass 95,232. The maintainer decides the rest of the cap policy when the 3d spec is written.

## Anti-goals

- A new fetch target. The table is read only from the `trackMeta` URL or `File` the caller passes, through `open()` with `fetchInit`, `allowOrigins` and `redirect: 'manual'`. Hidden tracks (`visible: false`) are never fetched, at 5,000 tracks too.
- TSV rows, folder open state, the filter text or facet picks in `getState()`, the `gb` hash or the share link.
- Meaning read into metadata. Facets filter the selector list only. They never change what a track draws, its color or its place in the view.
- Colors or thresholds that do more than choose colors. 3a adds no color logic and no token.
- Code from JBrowse, igv.js or `@gmod`. The facet design is the project's own. The importer reads `category` and `metadata` as the published JBrowse 2 config docs describe them.
- A new track type (pick 3).
- Markup from metadata. Keys and values reach the page only as text nodes (`h()` kids, `dom.ts:6-9`).

## Constraints

- Baseline on `9f33f33`. The 5 entries and `jbrowse.js` were built again on 2026-12-17 under Node 22.14.0, with the options of `scripts/build-packages.mjs:65,67` and the closure sum of `scripts/package-tools.mjs` `sizeRows`. `element.js`, `index.js` and `jbrowse.js` match the overview ledger to the byte. The other rows come from the ledger and `docs/performance.md`:

| File | Now | Cap or row |
|---|---:|---:|
| `element.js` | 77,996 | cap 95,232 |
| `index.js` | 76,599 | cap 95,232 |
| `react.js`, `vue.js`, `svelte.js` | 77,685, 77,834, 77,487 | cap 95,232 |
| `browser-worker.js` | 33,221 | cap 41,984 |
| `style.css` | 6,193 | cap 14,336 |
| `jbrowse.js` | 5,254 | row 6,144, no cap |
| `cli.js` | 26,698 (`docs/performance.md:213`) | row 27,648, no cap |
| `genome-browser.global.js` | 125,602 | cap 204,800 |

- Gates run under Node 22.14.0: `PATH=/Users/nuin/.nvm/versions/node/v22.14.0/bin:$PATH`.
- 3a, 3b and 3c build in 3 worktrees and merge in the order 3a, 3b, 3c. 3a rebases only if another branch lands on master first. 3b and 3c rebase onto 3a and measure their size rows again.
- 3a edits 22 files that 3b or 3c also edit, so those merge by hand:
  - `src/browser/msg.ts`, `msgs.ts`, `config.ts`, `types.ts`, `browser.ts`, `jbrowse.ts`, `selector.ts` and `style.css`, and `src/browser-cli/check.ts`.
  - `tests/messages.test.ts`, `tests/jbrowse-import.test.ts`, `tests/cli-check.test.ts`, `tests/docs-genome-browser.test.ts`, `tests/genome-browser.spec.ts` and `scripts/genome-browser-benchmark.mjs`.
  - `packages/genome-browser/size-budget.json`, `docs/performance.md` and `docs/genome-browser-benchmark-results.json`.
  - `docs/reference/genome-browser.md`, `docs/reference/genome-browser-cli.md`, `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` and `CHANGELOG.md`.
- 3c adds a note to the local rows of `selector.ts`. It widens the rebuild check of this design to take the note. 3c also adds the `sources` URLs at `check.ts:166`, 2 lines below the `trackMeta` line here.
- The guide block at `docs/reference/genome-browser-guide.md:555-579` is shared with 3c too. 3a removes line `:574`, 3c removes line `:570`, and both change the count at `:578`. The second branch to merge recounts it.
- `CHANGELOG.md`: the overview puts each release under `## Unreleased`. `tests/docs-genome-browser.test.ts:141-143` forbids that heading. It also wants the first heading after `## Upgrading` to name the package version. The prep PR changes the test before 3a merges. An `## Unreleased` section may then sit above the version heading, and the version check reads the first numbered heading.
- Clean room: no JBrowse source is opened. 3a adds no format reader, so the similarity screen does not run again (my call, as in r2c).

## Approaches

The recon of 2026-12-17 (`r3-recon.md:606-612`) weighed 3 approaches:

1. A: folders, metadata, facets, a text filter and the optional TSV, with disclosure buttons in the Tab order. About 3,600 entry bytes in the recon.
2. B: category folders and a text filter, no metadata. About 1,600 entry bytes. It lacks the facets the request names.
3. C: A as an ARIA tree with roving focus and a windowed list. About 6,500 entry bytes. It breaks the Tab-through-buttons pattern that `tests/browser-ui.test.ts:210-278` and the UI spec (`2026-12-06-genome-browser-ui.md:739`, `:756`) rely on.

A is built. The recon recommended it, and the accepted picks (the TSV, facets, `Show all`) exist only in A (my call to read the approval this way).

Inside A, a filter or a facet pick shows a flat result list, each row with its folder path (my call). A pruned tree with auto-opened folders would open many folders at once at 5,000 tracks. A flat list reads in one Tab pass and has one row cap.

## Design

### Config and API shapes

```ts
// src/browser/types.ts
interface TrackConfig { /* existing keys */ category?: string[]; metadata?: Record<string, string> }
interface BrowserConfig { /* existing keys */ trackMeta?: string | File }
```

Rules, checked by `checkConfig` (`config.ts:111`) as `format` errors with `trackId` `config`, through `badKey` (`msg.ts:17`). As with every 2a option, a wrong value is reported once and the track drops it.

| Key | Valid value | Wrong value |
|---|---|---|
| `category` | A list of 1 to 8 names. Each name is a string of 1 to 64 characters, holds a character other than a space, and holds no `/` (my call) | The whole list is dropped. A list entry that is not a string, an empty name, a 9th name or a `/` drops it |
| `metadata` | An object of at most 32 keys. A key is 1 to 64 characters. A value is a string of at most 200 characters. An empty string is no value | Each wrong entry is dropped and the others stay. One error per track names the key path. A number, boolean, list or object as a value is wrong (my call: the type says string, and the importer converts numbers) |
| `trackMeta` | A non-blank string (a URL, resolved against the page) or a `File` | Reported, no read starts and no ID is taken, as `assembly.cytobands` (`config.ts:114`, `tests/browser-cytobands.test.ts:245`). A `Blob` without a name is wrong |

- The `/` rule (my call): the TSV splits its `category` cell at `/`, and a folder's `aria-label` is its path joined by `/`. One rule for both sources keeps each folder path, and so each label, unique. The JBrowse importer skips a category with a `/` in a name.
- Keys are case-sensitive. `Tissue` and `tissue` are 2 facets (my call).
- `addTrack` runs no `checkConfig`, as today. The `rows` hook applies the same rules to every track. A wrong value added at run time is dropped with no `error` event (my call).
- Tracks with no `id` get an 8-hex hash ID (`config.ts:47`). A TSV must name that hash, which `getState()` lists. The docs tell authors to give explicit IDs to tracks that a TSV describes.

### Modules and the `import()` move

- `src/browser/trackmeta.ts`, new, in the static closure: the caps of this section, `okPath`, `okMeta` and `parseTrackMeta`. `browser.ts`, `config.ts` and `jbrowse.ts` import it. It holds no table at module level, so `jbrowse.js` keeps only the 2 validators. A prototype with its cause list at module level pulled that list into `jbrowse.js` (173 bytes).
- `src/browser/folders.ts`, new: `SelRow`, `SelView`, the pure functions `tree`, `keys` and `match`, and the DOM of the filter block, the facets and the list. Only `selector.ts` imports its values. `browser.ts` uses `import type` for `SelView`.
- `src/browser/drop.ts`, new (my call): `filesOf`, `isFiles` and the `DT` type move there from `selector.ts:14-20`. `browser.ts:252-253` needs them at mount, and the selector needs them for its drop zone.
- `browser.ts` keeps the view state (`SelView`), merges the TSV and sanitizes each row before it calls the selector. `tracksPanel` (`browser.ts:562`) is then the only value use of `selector.ts`. `LocalFile` becomes an `import type` in `browser.ts:28`.
- The move under pick 1 is then one change in `tracksPanel`: `import('./selector')`, with the panel shown once the chunk loads. `splitting: true` (`build-packages.mjs:65`) makes the chunk, and the global build inlines it, so no build script changes. Measured on the prototype, `element.js` goes from 81,961 to 79,328, 2,633 less. The lazy chunk is 4,531 gzip bytes, and the static closure grows from 5 to 8 files. The recon's "about 5,000" saving was a guess.

### Data flow

1. `createBrowser` starts the table read next to the cytoband read (`browser.ts:928-931`), with the same function. `assembly.ts:22` exports the reader only as `loadCytobands`. It is renamed `loadTable` and serves both (my call). Start-up does not wait for it.
2. A read failure keeps its `BrowserTrackError` code and text (`cors`, `http`, `redirect`, `too-large`). Any other failure becomes `metaRead`, as `browser.ts:930` does for cytobands. Both reach one `error` event with `trackId` `trackMeta`.
3. The too-large text at `assembly.ts:14` names chromSizes and alias tables. It changes to "byte cap for tables read whole" and "Give a table under 64 MiB, plain or gzip." (my call). No test pins the old text.
4. When the text arrives, `parseTrackMeta` runs on the main thread. The browser keeps the rows in a `Map` by track ID and raises a metadata generation number. Each warning becomes an `error` event with `trackId` `trackMeta`, and the selector refreshes.
5. `trackMeta` joins `taken` when the config names one, as `cytobands` does at `browser.ts:931` (my call). A track with that ID gets `trackMeta-2`.
6. The selector's `rows` hook (`browser.ts:565`) gives each row a `path` and a `meta` from the merge rule below. Tracks added later by `addTrack` or a reopened local file pick up their TSV row by ID.
7. The worker is not involved. 0 bytes go to `browser-worker.js` or the `host-*.js` chunk.

### The trackMeta table

`text()` (`assembly.ts:16-20`) reads plain or gzip up to `PLAIN_CAP` (64 MiB), decodes UTF-8 (a leading byte order mark is dropped) and removes `\r`. The row splitter `rows()` (`assembly.ts:24`) cannot be reused: its `.filter(Boolean)` drops empty cells and shifts the columns. This corrects the recon (`r3-recon.md:623`). `parseTrackMeta` splits lines itself:

- The header is the first line that is not blank and does not start with `##`. One leading `#` is removed from it (my call: `#id` headers are common in exports).
- After the header, blank lines and lines that start with `#` are skipped.
- Cells split at each tab, and each cell is trimmed of spaces. An empty cell is no value. A row with fewer cells than the header has empty cells.
- Column 1 is the track ID. Its header name is free.
- From column 2 on, the first column whose header is `category`, in any case, holds a path (my call: spreadsheet exports often capitalize headers). The cell splits at `/`, each name is trimmed, and empty names drop. `Reads//Tumor/` gives `['Reads', 'Tumor']`. The result must pass the `category` rule.
- Every other column is a metadata key named by its header.
- At most 10,000 data rows are read (my call: the importer's 10,000-track cap, `jbrowse.ts:42`).

Each kind of problem gives one `format` error with `trackId` `trackMeta`. It names the first line of that kind and the count of further lines. The other rows load.

| Kind | Effect |
|---|---|
| A header column with an empty name, over 64 characters, a repeated name, or past the 32nd metadata column | the column is skipped |
| A row with an empty ID | the row is skipped |
| A repeated ID | the first row wins, later rows are skipped |
| A row with more cells than the header | the extra cells are skipped, the row loads |
| A value over 200 characters, or a `category` cell that fails the rule | that cell is skipped, the row loads |
| Rows past 10,000 | skipped |
| No header line (an empty file, or only `##` lines) | the read fails with `metaRead`: no row applies |

The effects in this table are (my call). They follow the cytoband reader: one message per kind, and the rest loads.

A row whose ID no track has gives no message (my call). It stays in the `Map` for a track added later. One sheet often serves many pages, and each page would otherwise report every track it lacks.

### Merge of inline values and the table

Inline values win, key by key (my call). The inline value sits on the track the caller wrote, and a TSV is often shared across pages.

- `category`: a valid inline `category` wins. An inline value that the rules drop falls back to the table's value.
- `metadata`: the inline keys first, then table keys that the inline object lacks, up to 32 keys in all.
- An inline `''` is no value, so the table's value for that key shows (my call). A page cannot hide one table value; it can drop the `trackMeta` key.
- A conflict gives no message. The reference docs state the rule.
- The table never writes into `tv.options`, so `exportSession` and `portable()` (`session.ts:76-81`) cannot carry TSV values.

### Drawing

3a draws nothing new. No canvas, `Painter`, SVG export, `draw/` module or worker message changes. A folder, a filter or a facet never changes which tracks draw; only the `visible` toggle does, as today.

### UI

#### Selector DOM

The panel stays `.ak-pop.ak-sheet[role=dialog][aria-label=Tracks]`, 344 px (`selector.ts:54`). New parts, in page order:

> Amended by R17 and R18 (progress.md): the DOM below predates them. Counts sit in spans beside the buttons and the buttons' labels hold their visible text (WCAG 2.5.3). `Show all <n>` is `Show all` with the count in a described span, `Show more in <path>` and `Show more results` are `Show 200 more in <path>` and `Show 200 more results`, and the `2 picked` span sits beside the Metadata button. The DOM rows of docs/superpowers/specs/2026-12-06-genome-browser-ui.md hold the current form.

```
header (Tracks, "N of M shown", Close tracks)                         unchanged
div[data-find] (made at the first refresh that qualifies, then kept)
  label.ak-field[data-size=sm] > icon(search) + input[aria-label="Filter tracks"]
  button.ak-btn[data-size=sm][aria-label="Clear filter and facets"] "Clear"     hidden while nothing is active
  button.ak-item[data-fold][aria-expanded] "Metadata" + span "2 picked"         with metadata only
  div[data-facets] (rebuilt; empty while closed)
    div[role=group][aria-label=<key>] > span <key>
      + button.ak-btn[data-size=sm][data-variant=outline][aria-pressed]
               [aria-label="<key>: <value>"][aria-describedby=<count id>] > span <value> + span#<count id> <n>
  p[aria-live=polite] (made with the block): "12 of 480 tracks match", or the Show all notice
p (warning color): the line of a failed trackMeta read, if any
ul (the list, rebuilt)
  tree mode:
    li: a track row as today (selector.ts:57-62), for tracks with no category
    li[data-folder=<path>]
      div > button.ak-item[data-fold][aria-expanded][aria-label="<path> folder"][aria-describedby=<id>]
              > icon(chev) + span <last name> + span#<id> "<n> tracks"
          + button.ak-btn[data-size=sm][data-variant=outline][aria-label="Show all in <path>"] "Show all"
      ul.gb:pl-3 (only while open) > its own track rows, then its subfolders
  result mode:
    li > button[aria-label="Show all results"] "Show all <n>"
    li: track rows, each with a muted span of its folder path
  li > button.ak-btn[data-size=sm][aria-label="Show more in <path>" or "Show more results"] "Show 200 more"
locals block and Add a track block                                     unchanged
```

- The filter block appears at the first refresh that qualifies (my call). A list qualifies with 10 tracks or more, or when any track has a path or metadata. It then stays, so its input keeps focus. Below that the panel holds no new element, and the 0.8.0 DOM stays.
- The selector tests at `tests/browser-ui.test.ts:210-278` query `li` rows with a checkbox, the `Track URL` input by label and `s.textContent`. No test imports `filesOf` or `isFiles`, so the move to `drop.ts` edits no test.
- Order in a folder: the folder's own tracks in list order, then subfolders in order of first use (my call). Tracks without a category stay at the top, where the `Sequence` row is today.
- Folder rows use `button.ak-item` (`style.css:220`). `.ak-btn[aria-expanded=true]` takes the accent-soft fill (`style.css:157`), which would paint every open folder.
- Track rows keep their labels `Show <name>` and `<name> track menu`.
- A failed `trackMeta` read shows its message line above the list in the warning color (my call). A failed cytoband read shows nothing on screen today. Without the line, folders would be missing with no visible cause. Row-level kinds reach only the `error` event.
- A new `chev` icon joins `P` in `dom.ts:12-24`: `'M6 4l4 4-4 4'` on the 16 px grid (my call).

#### Folders, results and row caps

- Folders start open when the list holds 50 tracks or fewer, and closed above 50 (my call). The choice is made at the first render that holds a folder and stays in `SelView`.
- The 200-row cap applies to every list: the root list, the own rows of each open folder, and result lists (my call). Folder rows count toward the cap of the list that holds them. `Show 200 more` adds the next 200, or the rest when fewer remain.
- A change of the filter or of a pick resets the row counts to 200.
- Refresh rebuilds the list only when the ordered ID list, the local row count or the metadata generation changed. Otherwise it patches the rendered rows in place: `aria-checked`, `data-off`, the format text and the header count. A toggle then changes one row, and focus and scroll stay.

| Tracks | Folders at first open | Track rows in the DOM | Filter and facets |
|---:|---|---|---|
| 50 | all open | up to 50, plus folder rows | each keystroke redraws |
| 500 | closed | folder rows only; an open folder shows up to 200 of its own rows | same |
| 5,000 | closed | same as 500 | same. `match` takes 1.3 to 1.7 ms and `keys` 1.1 ms in Node 22.14.0 on the prototype |

A track row is about 15 DOM nodes, so a full list of 200 rows is about 3,000 nodes. The filter redraws on each `input` event with no delay. If the keystroke gate fails, the builder adds a 150 ms wait, the delay of the locus field (my call).

#### Filter and facets

- Text: the filter splits at spaces. Every word must appear, case-insensitive, in the track name, the folder path joined by `/`, or a metadata value (my call). Keys are not searched.
- Facet keys: the 8 keys that the most tracks hold, ties in order of first use (my call). Values: the 24 values of each key that the most tracks hold, ties in text order (my call). The order is computed over all tracks, so chips stay in place while picks change. Values past 24 are found by the text filter.
- Combination: AND across words, AND across keys, OR within a key. A track that lacks a key fails that key once it has a pick.
- Why: a user widens within one attribute and narrows across attributes. "Liver or lung" is 2 picks of `tissue`. "Liver and ChIP" is a pick in `tissue` and one in `assay`. AND within a key would give 0 tracks for 2 picks, since a track holds one value per key.
- Count on a chip: the tracks that pass the text and the picks of every other key, and hold that value. The count never depends on the picks of its own key, so pressing a chip changes no count in its key. This is the usual disjunctive count of faceted search.
- The `Metadata` disclosure starts closed (my call). Its label adds `2 picked` while picks exist.

#### Show all

The accepted pick says "limited to 24 tracks with a notice above that". 3a opens at most 24 and then says how many stayed hidden (my call on the reading). Refusing above 24 is the other reading.

- In tree mode the button opens the hidden tracks under its folder, at every depth, in list order. One press opens at most 24.
- In result mode `Show all <n>` does the same for the results.
- With more than 24 hidden, the status line says, for example, `Opened 24 of 120 hidden tracks in Reads/Tumor. Press Show all again for the next 24.`
- A press emits one `state` event (my call). The browser toggles the tracks with `hold` set, as `setState` does, then calls `state()` once (`browser.ts:719`).
- Load: up to 24 track opens per press, each reading its window in up to 8 regions, so 192 window reads. A config with 24 visible tracks at 8 regions does the same today. 3c's fetch limit applies once 3c merges.
- The notice is a plain status line in the refusal style of 2b (`At most 8 regions; remove 1.`) (my call). The overview allows notices as plain text. Errors and refusals are `Msg` entries.

#### Styles

Additions to `src/browser/style.css`, inside `.ak-browser`:

- `[data-fold][aria-expanded=true] > svg:first-child { transform: rotate(90deg); }`, with no transition (UI spec section 8 allows 3).
- `.ak-btn[data-variant=outline][aria-pressed=true]`: accent-soft fill, accent text, accent border. It goes after `style.css:158`, whose outline background would otherwise win.
- New utilities from new class literals: at most 2, for example `gb:max-w-[40%]` on the path span. Every other utility the prototype used already exists in the built file.
- No new tokens. The pressed chip uses the colors of every other pressed button.

### Keyboard and screen reader

- Tab order in the panel: Close, filter field, Clear, Metadata, then the chips. The list follows: a track row gives its checkbox and menu button, a folder row its folder button and `Show all`. Then come `Show more`, local rows, Track URL, Add and Choose files.
- Native buttons take Enter and Space.
- No arrow keys (my call). The selector keeps the Tab-through-buttons pattern of UI spec section 7.
- Esc in the filter field with text clears the text, keeps the picks, stops the key and keeps focus (my call). Esc anywhere else closes the panel, as `browser.ts:186` does today.
- The filter field and the status line are made once, with the block. A redraw replaces the facet block and the list only. The caret and input-method composition survive a keystroke. The live region stays in the page, as the locus field keeps its note rendered (`toolbar.ts:114-115`).
- Focus after a redraw comes back by `aria-label` (`selector.ts:69`, `:75`). Every new control has a unique, stable label. Counts go in `aria-describedby`, so a label never changes while its control holds focus.
- Two redraws move focus on purpose (my call): `Show more` focuses the checkbox of the first row it added, and `Clear` focuses the filter field.
- A screen reader hears a folder as "Reads/Tumor folder, button, collapsed, 120 tracks". It hears a chip as "tissue: liver, toggle button, not pressed, 12 tracks". Nested `ul` elements give list levels. The status line announces the match count and the `Show all` notice.
- Description ids come from a module counter, as `toolbar.ts:103` does, so 2 browsers on a page keep them unique.

### Messages

- New in `msg.ts`, listed in `MSG` (`msgs.ts:3`), each with a sample in `tests/messages.test.ts` `BRO`:
  - `metaRead(file, cause)`: `Track metadata unavailable for <file>`. Fix: `Give a tab-separated file, plain or gzip, with a header row and the track id in column 1:` then `trackMeta: 'https://data.example.org/tracks.tsv'`.
  - `metaLine(file, line, cause)`: `<file> line <n>`, with one cause per kind of the table above. Fix: `Write one row per track: its id in column 1, then one cell per header column:` then a `tracks: [{ id: 'tumor-1', url: 'https://data.example.org/tumor-1.bam' }]` line.
- Reused: `badKey` for `trackMeta`, `tracks[i].category` and `tracks[i].metadata`.
- Importer reasons in `SKIP` (`jbrowse.ts:7-41`): `category` gets new text, and `metadata` is new. Both end in an instruction that `tests/jbrowse-import.test.ts:163-165` and the `ACT` rule of `tests/messages.test.ts` accept.
- Plain text, as the overview allows for status counts and notices: the status line (`12 of 480 tracks match`) and the `Show all` notice.
- The `msgs.ts:2` comment drops its release list, "releases 2a and 2b" (my call). 3b and 3c add messages too, so a list of releases would go stale at each merge.

### Limits

| Limit | Value | Where |
|---|---:|---|
| Names in a `category` | 8 | `trackmeta.ts` |
| Characters in a name or a metadata key | 64 | `trackmeta.ts` |
| Characters in a metadata value | 200 | `trackmeta.ts` |
| Metadata keys per track, after the merge | 32 | `trackmeta.ts` |
| TSV size, plain or after gunzip | 64 MiB (`PLAIN_CAP`) | `formats/limits.ts:2` |
| TSV data rows | 10,000 | `trackmeta.ts` |
| Tracks at which folders start closed | above 50 | `folders.ts` |
| Track rows per list, and per `Show more` | 200 | `folders.ts` |
| Facet keys, values per key | 8, 24 | `folders.ts` |
| Tracks per `Show all` press | 24 | `folders.ts` |
| Tracks at which the filter shows without metadata | 10 | `folders.ts` |

Every number in this table is (my call); none is measured against real sheets. UI caps live in `folders.ts`, so they leave the static closure with the selector under pick 1 (my call).

### Session and state

- `getState`, `setState`, `writeHash`, `readHash` and `cleanState` do not change. `STATE_KEYS` (`session.ts:9`) gains nothing.
- `exportSession` keeps inline `category` and `metadata` in each track through `portable()`. It keeps `trackMeta` when it is a string and drops a `File`, as it drops a `File` cytoband file (`browser.ts:879`) (my call). `exportSession` builds its object key by key (`browser.ts:880`), so `trackMeta` is added there. `portable()` copies every track key (`session.ts:76-81`), so `category` and `metadata` need no change. A session file never holds TSV values.
- `SelView` lives in the `GenomeBrowser` instance. It survives closing and reopening the panel, and ends with `destroy()` or a page reload.

### JBrowse import

- The loop at `jbrowse.ts:152` changes:
  - `category`: copied when it passes `okPath`, else skipped under kind `category`.
  - `metadata`: a finite number or a boolean becomes its text, then `okMeta` applies. Kept entries are copied. Any dropped entry (null, a list, an object, a long key or value, keys past 32) adds the track to kind `metadata`. One kind covers every dropped value (my call), so the output prints one line, `skipped metadata of 3 tracks: ...`.
  - `displays`, `displayDefaults` and `textSearching` are skipped as today.
- Draft reasons, which the builder may reword within the test rules:
  - `category`: `the category is not a list of 1 to 8 names of 1 to 64 characters without a slash; set category on the track in browser.json, for example ["Reads", "Tumor"]`.
  - `metadata`: `lists, objects, keys over 64 characters, values over 200 characters and keys past the 32nd do not map; set them as text in metadata of the track in browser.json`.
- `ORD.trk` (`jbrowse.ts:174`) becomes `['id','name','type','format','url','index','category','metadata']`.
- The import never writes `trackMeta`. JBrowse 2 has no such file.
- `src/browser-cli/check.ts:164` adds a string `trackMeta` as a `plain` URL, as it does for `cytobands`, so `check` probes it (my call).

### Docs to update

- `docs/reference/genome-browser.md`:
  - A line that `getState`, `setState` and share links cover at most 1,000 tracks.
  - A `trackMeta` row in the `BrowserConfig` table (`:33-47`).
  - `category` and `metadata` in the Tracks list (`:75`) and as rows of the option table (`:131-148`).
  - A new section "Track folders and metadata": the rules, the TSV grammar, the merge rule, the selector caps and the advice to give explicit IDs.
  - `trackId` `trackMeta` in Errors (`:315-341`), worded as the cytoband lines `:67-68`.
  - Session and sharing (`:355-362`) says that folder state, the filter and TSV rows are never saved.
- `docs/reference/genome-browser-guide.md`: line `:574` goes and `:578` says `21 skipped parts`. The "What maps" list (`:541-547`) gains `category` and `metadata`.
- `docs/reference/genome-browser-cli.md`: `:128` adds `trackMeta` to the URLs `check` probes. The import table (`:173-186`) gains a row for `category` and `metadata`. `:190` drops `category` from the skipped list and names the 2 new skip cases.
- `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`: the Track selector row (`:566`), the Esc behavior in section 7 (`:739-756`) and the roles line (`:772`). Earlier releases extended these rows the same way.
- `docs/performance.md`: the size table (`:202-213`) and the 5 new benchmark rows.
- `CHANGELOG.md`: lines under `## Unreleased`, which the prep PR allows. The import now keeps `category`, which is a visible change in its output.
- `demo/public/guide/*.html` is rebuilt by `scripts/build-guide.mjs`.

### Tests and fixtures

No test fetches from the network. Track URLs such as `https://data.example.org/t0001.bw` sit on `visible: false` tracks and are never fetched. A fetch spy asserts that.

- `tests/browser-folders.test.ts`, new:
  - The rules of `okPath` and `okMeta`: lengths, counts, non-string entries, `/`, blank names, empty values.
  - `parseTrackMeta`: `#id` and `##` headers, any-case `category`, `/` paths, each kind of the table, CRLF, a BOM, 10,001 rows, no header.
  - The merge: inline wins per key, the 32-key cap, an invalid inline category that falls back to the table.
  - `tree` order, `keys` order and caps, `match` with AND and OR, and disjunctive counts.
  - DOM through `selector()` with plain hooks, at 50, 500 and 5,000 rows from a generator in the test (no fixture files):
    - Folders start open at 50 and closed at 500.
    - An open folder of 1,250 rows renders 200 rows and `Show more`. Results stop at 200.
    - A toggle keeps the same `li` element.
    - `Show all` sends at most 24 IDs and writes the notice.
    - Esc clears the filter, and `Clear` focuses the field.
    - The filter input and the status line are the same elements after 3 redraws.
    - Every `aria-label` is unique when track names are distinct.
  - The generator gives paths of 2 to 3 levels: `['Reads','Tumor']`, `['Reads','Normal']`, `['Variants','Somatic']` and `['Signal','ChIP','H3K27ac']`.
  - Its keys are `assay` (6 values), `tissue` (12), `donor` (40) and `status` (3).
  - 5% of tracks have no category.
  - The 5,000-track benchmark page uses the same generator shape: paths of 2 to 3 levels, 5% of tracks without a category, and the keys `assay` (6 values), `tissue` (12), `donor` (40) and `status` (3) (my call).
- `tests/fixtures/browser/trackmeta.tsv`, new, about 20 lines:
  - A `#id` header with `category`, `assay` and `tissue`, and a `##` comment above it.
  - One unknown ID, one empty ID, one repeated ID and one row with extra cells.
  - One value of 201 characters and one bad category.
  - Its gzip copy is made in the test with `node:zlib` (my call: no binary fixture).
- `tests/fixtures/browser/jbrowse/folders.json`, new:
  - A track with `category: ['A','B']`.
  - `metadata` with a string, a number, a boolean, `null`, a list and an object.
  - A category with a number entry, a category name with `/`, and 33 metadata keys.
- `tests/jbrowse-import.test.ts`:
  - `:143` expects `category: ['Annotations','Blocks']` on track `cat`, and `:156` drops the `category` check.
  - `:159-160` use a bad category and the new reason.
  - New cases read `folders.json`.
- `tests/browser-config.test.ts`: `checkConfig` cases for the 3 keys; a bad `trackMeta` starts no read and takes no ID.
- `tests/browser-session.test.ts`:
  - After selector use, `getState()` and `writeHash` hold no folder state, filter, pick or TSV value.
  - `exportSession` keeps inline values and a `trackMeta` URL, and drops a `File`.
- Integration in `tests/browser-folders.test.ts`, with `worker: false`:
  - `trackMeta` as a `File`, and as a URL through the test fetch map.
  - `error` events with `trackId` `trackMeta`, and none for an unknown ID.
  - A track added later picks up its row.
- `tests/cli-check.test.ts`: a `trackMeta` URL is probed as plain text.
- `tests/genome-browser.spec.ts`: a second browser mounted in the demo page with folders and metadata. Axe runs on it with folders and the facet block open, light and dark, at 1280 and 400 px. It runs in Chromium and WebKit, and it holds no timing gate.
- `scripts/genome-browser-benchmark.mjs`: 5 new gates on a page of 5,000 hidden tracks, in headed Chromium like the 22 gates there (`:14`, `:291-317`). They add 5 keys to `GATES` and 5 `gate()` lines. `docs/genome-browser-benchmark-results.json` gains the rows.
- The demo's 6 tracks do not change (my call), so the existing specs keep their DOM.

## Acceptance gates

At the branch head, under Node 22.14.0. The r2c gates:

- `npm test`, `npm run check`, `npm run check:quality`.
- `npm run test:coverage` at or above 90 / 85 / 90 / 95.
- `npm run test:browser`: Chromium all pass; WebKit all pass, or the RR-8 timeout only, and CI passes.
- `npm run benchmark:genome-browser`: 27 of 27 gates, the 22 of r2c and the 5 of 3a.
- `npm run check:size` and the cap test.
- `npm run check:package`, `npm run check:datasets`, `npm run sync:tokens -- --check`, `npm run build:demo`.
- The 2b one-region tests pass unchanged.

Gates of 3a:

- `tests/browser-ui.test.ts:210-278` and the axe block of `tests/genome-browser.spec.ts:298-307` pass with no edit.
- Every entry at most 95,232. `element.js` near 81,961 (prototype). Each row in `size-budget.json` rises to the next KiB above its size.
- `benchmark:genome-browser`, 5,000 tracks with `visible: false` and a `chromSizes` table. The limits are (my call) and not yet measured:
  - `createBrowser` resolves in at most 3,000 ms. The measured time goes into `docs/performance.md`. If it takes more than 3,000 ms, the build records the measured time, sets the gate at that time plus 50% and writes the number into `docs/performance.md`. It parks lazy `TrackView` creation for a later release. The build does not stop for it (my call: the 3,000 ms value was a guess, and lazy track views are a non-goal).
  - The selector opens, folders closed, in at most 100 ms.
  - A filter keystroke redraws in at most 50 ms.
  - A toggle in an open folder of 200 rows takes at most 16 ms and keeps the same `li` element.
  - 0 requests reach the 5,000 track URLs.
- The Vitest DOM counts at 50, 500 and 5,000 rows hold.
- Axe: 0 violations with folders and facets open, both themes, 1280 and 400 px.
- The message audit passes with `metaRead`, `metaLine` and the 2 importer reasons.
- `tests/docs-genome-browser-guide.test.ts` passes with the new count at `:578`.

## Left to the builder

- The exact text of each new message and cause, in the 3-part style of `msg.ts`.
- How the rebuild check encodes the ID list and the generation number.
- A cache of the lower-case search text per row, if the keystroke gate needs it.
- Whether `Show all` reuses `hold` or a local flag, as long as one `state` event results.
- The final CSS selectors and the new utility names.
- The task split, and where integration tests sit.
- Whether `loadTable` keeps `loadCytobands` as a second name for one release.

## Estimates

Method: a prototype of the planned code in the dense source style, in a scratch folder. `folders.ts` has 68 lines, `trackmeta.ts` 33, the `browser.ts`, `config.ts` and `dom.ts` additions 21, and `selector.ts` grows by 10. An esbuild resolve plugin swapped it for `selector.ts` in a build with the package options (`minifyWhitespace`, `splitting`, ESM). `sizeRows` of `scripts/package-tools.mjs` summed the static closure. The same build without the swap reproduced the ledger to the byte. The prototype was never type-checked or run, and `icon('chev')` was not added to `P`. The prototype was a measurement only and is not kept (my call). The builder writes the code from this spec. Each task that adds entry code re-measures `element.js` with `scripts/check-size.mjs` and records the figure in the task report.

| File | Before | After | Change |
|---|---:|---:|---:|
| `element.js` | 77,996 | 81,961 | +3,965 |
| `index.js` | 76,599 | 80,565 | +3,966 |
| `react.js`, `vue.js`, `svelte.js` | 77,685, 77,834, 77,487 | 81,652, 81,800, 81,453 | +3,967, +3,966, +3,966 |
| `browser-worker.js` | 33,221 | 33,221 | 0 |
| `style.css` | 6,193 | about 6,350 | +58 measured for the 2 rules and 1 utility; about +150 with the Tailwind output (estimate) |
| `jbrowse.js` | 5,254 | about 5,718 | +464 (measured on a standalone bundle, 5,222 to 5,686) |
| `cli.js` | 26,698 | about 27,090 | +363 measured for the importer, about +30 for `check.ts` (estimate) |
| `genome-browser.global.js` | 125,602 | about 129,278 | +3,676 (minified IIFE, worker text left out) |

- Split of the entry change, measured by removing parts: `selector.ts` changes 509, `folders.ts` 1,712, `trackmeta.ts` with the `browser.ts`, `config.ts` and `dom.ts` additions 1,724.
- Ratio check: `selector.ts` ships at 2,361 gzip bytes for 78 lines, 30.3 per line. The prototype's 132 new lines at that ratio give about 4,000.
- The ledger said 2,650, plus or minus 30%. The measure is 1,315 over it, 50%. `element.js` is near 81,961 after 3a alone.
- 3b measures 3,128 and 3c estimates 3,980. `element.js` is then near 89,069 after 3c, against the ledger's 84,246.
- With 3d to 3g at their ledger values, `element.js` passes 95,232 in 3f, at 95,419. Pick 1 then applies, and the `import()` move frees 2,633. The selector stays static until the maintainer answers the cap policy.
- `jbrowse.js` grows by 464 here and by about 524 in 3c, to about 6,242. That passes its row of 6,144, so 3c, which merges later, raises the row to 7,168.
- Tasks: about 10, likely 9 to 12 (opinion):
  1. Types, validators and messages.
  2. The table read and parse.
  3. `drop.ts` and the browser hooks.
  4. The pure folder functions.
  5. The tree DOM with `Show all`, `Show more` and the row patch.
  6. Filter, facets and focus rules.
  7. The importer and `check`.
  8. Docs and the changelog test.
  9. The axe spec and the 5 benchmark gates.
  10. Size rows and the release check.
