### Task 3: Ideogram drawing, band tokens and export

**Files:**
- Modify: `src/browser/draw/ruler.ts` (overview block L12-17), `src/browser/colors.ts` (`Colors` L13, `LIGHT` L15-19, `readColors` L21-30), `src/browser/style.css` (3 tokens in each of the light, dark and auto data-token groups), `src/browser/browser.ts` (`paint` L276 passes `cyto`; `figure` L667-671 sets `cyto:this.asm.bands.get(v.contig)`), `src/browser/export.ts` (`Figure` L13 gains `cyto?`, `paintFigure` L31-56 passes it at its `drawRuler` call L37), `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (section 1 token rows after L74, section 2 CSS at L270, L295, L312, section 5 `Colors` L643-680), `docs/superpowers/specs/2026-12-06-genome-browser-ui-tokens.md` (rows after the `--ak-highlight` row at L50) and, if the page is kept in step, `2026-12-06-genome-browser-ui.html`
- Test: `tests/browser-draw.test.ts` (ruler block), `tests/browser-frames.test.ts` (contrast, beside the `frames: tokens` block at L148), `tests/formats-fuzz.test.ts` (draw pass)

**Interfaces:**
- Consumes: `Cyto`, `STAINS` (Task 2).
- Produces: `drawRuler(p,v,h,c,o?:{contigLength;selected?;tag?;highlights?;cyto?:Cyto})`; `Colors.band`, `bandAcen`, `bandVar` read from `--ak-band`, `--ak-band-acen`, `--ak-band-var`.

- [ ] **Step 1: Write the failing tests:**
  - Without `cyto` the call list equals 0.7.0 (the pinned tests at `browser-draw.test.ts:291-317` and `browser-highlights.test.ts:288` stay unchanged).
  - With `cyto` at W 1000: the body spans x 8 to 992, y 5 to 12; `gneg` fills `c.bg` inside a 1 px `c.lineStrong` outline; `gpos50` fills `c.band` at alpha 0.5; `gvar` fills `c.bandVar`; `stalk` is a 3 px bar at y 7 in `c.bandVar`; `acen` draws 2 triangles in `c.bandAcen` that meet at the end of the last `p` acen row; the 2 arm outlines are rounded paths of radius 3.5 split at that point.
  - A contig with 20,000 bands draws at most 984 band rects, and a merged rect takes the darker stain.
  - With `cyto` the body and bands draw first, then the highlight marks over them, then the lens, so a `gneg` fill never hides a mark; without `cyto` the marks stay first as pinned. With `cyto` the lens is its 1.5 px `c.selection` outline with no `c.bg` fill and no inner 0.35 bar.
  - `exportSvg()` with cytobands holds the band rects before the lens path inside the `ruler` group.
  - The Task 2 fuzz case passes each of its 200 mutations through `parseCytobands`, then `drawRuler` with a recording painter at W 1000 for every contig in the result; each settles under 1,000 ms, the draw never throws, every recorded coordinate is finite, and a contig with no bands counts as a plain-bar case. A band past the contig end draws clamped.
  - In a `describe('ideogram: tokens')` beside `frames: tokens` (`browser-frames.test.ts:149`): `readColors` falls back to `#44566b`, `#b4566c`, `#8b97a6`, which equal the light values in `src/browser/style.css`; the dark and auto groups hold the same 3 dark values (starting at `#c3d2e2`, `#e0899c`, `#6b7a8c`); `--ak-band` and `--ak-band-acen` reach at least 3:1 on `--ak-bg` (`#fff` light, `#172333` dark and auto); `tests/tokens.test.ts` passes unchanged.
- [ ] **Step 2: Run `npx vitest run tests/browser-draw.test.ts tests/browser-frames.test.ts tests/formats-fuzz.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add the 3 tokens to the 3 data-token groups of `src/browser/style.css`; `npm run sync:tokens -- --check` still exits 0. Merge rule: walk bands in order, accumulate x until the run reaches 1 px, draw the run once with its darkest stain (rank `gneg` < `gpos25` ... < `gpos100`, `gvar` with `gpos50`, `acen` and `stalk` kept apart). A missing `acen` pair gives no pinch and one rounded body. Edit the UI spec token rows with contrast values measured by the formula of `tests/docs-genome-browser.test.ts`.
- [ ] **Step 4: Run the test files, `npx vitest run`, `npm run build` and `npm run check:size` under Node 22.** Expected: PASS; `index.js` at most 83,523, `element.js` at most 85,030, the genome-browser `style.css` under 14,336, and the msa-canvas, genome-canvas and synteny-canvas `style.css` rows unchanged.
- [ ] **Step 5: Commit** `Draw the cytoband ideogram in the overview row and in exports, with 3 band tokens`.

