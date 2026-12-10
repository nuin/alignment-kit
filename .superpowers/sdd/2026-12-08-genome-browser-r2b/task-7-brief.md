### Task 7: Session caps and groupContig key (Sonnet, parallel)

**Files:**
- Modify: `src/browser/session.ts` (`STATE_KEYS` L8, `cleanState` L15 with the locus cap on L16), `src/browser/types.ts` (`TrackConfig.groupContig?:string`; `TrackState` needs no edit, its index signature at L10 admits the key), `src/browser/config.ts` (`checkConfig` row for `groupContig`)
- Test: `tests/browser-session.test.ts` (also the `checkConfig` row)

**Interfaces:**
- Produces: `cleanState` accepts `locus` up to 2,400 characters; `groupContig` in `STATE_KEYS`, kept when it is a string of 1 to 200 characters and `group` is kept.

- [ ] **Step 1: Write the failing tests:** `cleanState` accepts a locus of 2,400 characters and rejects 2,401; a highlight locus over 500 is still dropped (the pinned test at `browser-highlights.test.ts:131` passes unchanged); `groupContig:'chr2'` with `group:5` stays, `groupContig:''`, one of 201 characters, a number, or one without `group` drops; every 0.7.0 state still deep-equals its `cleanState` output with no new key; a copy of the 0.7.0 `cleanState` and start-up locus path pinned in the test reads a 2b link `{v:1,locus:'chr1:1-1,000 chr2:1-500 chr1:5,001-6,000',tracks,highlights}` (under 500 characters), keeps its tracks and highlights, and fails `parseLocus`, so start-up falls to `config.locus`; `checkConfig({tracks:[{url,group:5,groupContig:5}]})` reports `tracks[0].groupContig` with its example.
- [ ] **Step 2: Run `npx vitest run tests/browser-session.test.ts tests/browser-highlights.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `groupContig` goes in no `ENUM`, `BOOL` or `NUM` list; it gets its own check beside `okGroup`. It is not in `DRAWN`: a change loads the window again. The menu test at `tests/browser-ui.test.ts:98-104` gets no row, because no menu sets it.
- [ ] **Step 4: Run the test files.** Expected: PASS; `index.js` grows by at most 50 bytes after the rebase.
- [ ] **Step 5: Commit** `Raise the state locus cap to 2,400 characters and add the groupContig track key`.

