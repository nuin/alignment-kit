### Task 9: Columns: per-column fetch, draw and messages (Fable 5.2)

**Files:**
- Modify: `src/browser/browser.ts` (`paint`, `update`, `idle` L294, `load`, `place` L360, `count`, `chrome`, `getLocus`, `setView`, ResizeObserver; new `getLoci`, `setLoci`, `BrowserEvents.loci` L32), `src/browser/track-view.ts` (`draw`, `setMessage` L153-158, `setTruncated` L159-164, `setHidden` L165-170, `legend` L78-82), `src/browser/painter.ts` (`shift`), `src/browser/export.ts` (`at` L21-24 becomes `shift`)
- Test: `tests/browser-regions.test.ts` (new)

**Interfaces:**
- Consumes: `Pane`, `Cell`, `cols`, `PANES_MAX` (Task 1); `fetch(j,progress,key)`, `share` (Task 8).
- Produces: `getLoci()`, `setLoci(list)`, the `loci` event, `shift`; `TrackView.draw(cs:{d?:TrackData;v:ViewWindow;left:number;o?:Partial<DrawOpts>}[],c:Colors)`; `setMessage(text,detail?,button?,i=0,box?:{left:number;width:number})` and `setTruncated(n,zoomIn,i=0,box?)`, where column 0 at 1 pane keeps the 0.7.0 node.

- [ ] **Step 1: Write the failing tests** (870 px, `worker:false`):
  - `setLoci(['chr1:1-1,000','chr2:1-500'])` gives `getLoci()` with both, one `loci` event with both, and one `locus` event; a later `setLoci` that changes only the second entry fires `loci` and no `locus`; `getLocus()` returns the first.
  - Each shown track runs one fetch per column with the `Pane` as key; alignment jobs carry `share:2`; at 1 pane no job has a `share` key. A pan of column 2 fetches only column 2's jobs.
  - Each track canvas is 870 px wide; column 2 draws through a translate of 439 px and a clip of 431 px; the hits of column 2 are in column coordinates.
  - A feature track with no features in column 2 shows `No features in chr2:1-500` in a node at left 439 px and width 431 px, and column 1's node is the 0.7.0 node; the truncation line shows per column; the hidden-rows pill shows the largest hidden count of the columns.
  - Each column has its own center line and tag; the head canvas draws a ruler per column with that column's highlights.
  - With cytobands on chr1 and chr2, the head canvas calls `drawRuler` once per column with that column's `Cyto` (chr1 bands in column 1, chr2 bands in column 2) at width 431 px and left 0 and 439 px.
  - Per-track resets at 2 panes: zooming column 1 past the reads window cancels only column 1's fetch and column 2's fetch still lands; hide during 2 in-flight fetches, then show, refetches both columns; a mode change refetches both; `addTrack` draws in both columns.
  - The held-fetch helper of `browser-regions.test.ts` takes `(j,p,k)` and calls `real.call(this,j,p,k)`; the helpers at `tests/browser-view.test.ts:59` and `tests/browser-size.test.ts:214` drop the key and are not copied.
  - `setLoci` with 9 entries throws `At most 8 regions; remove 1.` and changes nothing; a name entry resolves as `setLocus` does and an unknown one throws `No contig or feature named zz`.
  - A resize to 200 px keeps both regions and refits each view.
  - At 1 pane `tests/browser-*.test.ts` pass unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-regions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `prepareCanvas` runs once per frame at the full width; each column draws inside `shift(p,left,0,...)` and `drawTrack` clips at its width. A change of the pane list rebuilds every `tv.cells` from a `Map<Pane,Cell>` of the old list, and `worker.cancel(tv.id,pane)` drops the jobs of a removed pane. `idle` calls `worker.cancel(tv.id,pane)` for the column that left the window and resets only that cell; the no-key `cancel(tv.id)` stays only for whole-track resets (`open`, `toggle`, `removeTrack`, `setOptions` with a reload). `place` builds `tv.cells` with one `cell()` per pane. No production path reads the pane 0 accessors after this task.
- [ ] **Step 4: Run the test file, `npx vitest run`, the Node 22 size check.** Expected: PASS; `index.js` at most 86,173, `element.js` at most 87,680.
- [ ] **Step 5: Commit** `Show up to 8 regions in columns, each track fetched and drawn once per column`.

