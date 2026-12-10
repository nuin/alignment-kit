### Task 17: State, link and session with several regions

**Files:**
- Modify: `src/browser/browser.ts` (start-up: the link, state and session cases on top of Task 12's `at()`, `getState` L634-639, `setState` L641-658, `exportSession` L660-665)
- Test: `tests/browser-session.test.ts` (additions only)

**Interfaces:**
- Consumes: `tokens` (Task 6); `cleanState` caps (Task 7); `setLoci` (Task 9); `openLoci` (Task 10); the start-up `at()` (Task 12).
- Produces: `state.locus` is the space-joined `formatLocus` of every pane, in coordinates.

- [ ] **Step 1: Write the failing tests:** 3 regions round-trip through `readHash(writeHash(getState()))` and `setState`; `getState().locus` at 1 pane is byte for byte the 0.7.0 text (the pinned tests pass unchanged); a link with 3 loci opens 3 regions; a link whose second locus names a contig the assembly lacks falls through to `config.state`, then `config.locus`, as one unplaced locus does; `createBrowser(el,exportSession())` restores 3 regions; `setState` with a spaced locus emits one `state` event and one `loci` event.
  - Narrow start (ruling 13): `createBrowser` in a 250 px element with `state.locus` of 3 loci opens 3 regions; in a 0 px element it opens 3 and draws them after a resize to 870 px; `setState` with 3 loci at 250 px keeps 3 regions.
  - A pan of region 2 at 2 panes gives, 150 ms later, a `state` event whose `locus` holds region 2's new locus.
  - After `goTo('GENE1 GENE2')`, `getState().locus`, the hash and `exportSession().locus` hold 2 `formatLocus` coordinate loci and neither name; a browser made from that state with no `names` config opens both regions.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** State and link loci resolve as coordinates only, never through the name index. Start-up and `setState` call `openLoci(list,true)`.
- [ ] **Step 4: Run the test file, `npx vitest run tests/browser-*.test.ts`, the Node 22 size check.** Expected: PASS; `index.js` at most 90,823, `element.js` at most 92,330.
- [ ] **Step 5: Commit** `Keep every region in the state, the link and the session file`.

