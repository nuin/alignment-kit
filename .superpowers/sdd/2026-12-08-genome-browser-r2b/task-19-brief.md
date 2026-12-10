### Task 19: Wrappers: onLoci and browser-loci (Sonnet, parallel)

**Files:**
- Modify: `src/genome-browser-integration.ts` (`BrowserProps` L4-12, subscriptions L26, `go` fix text), `src/genome-browser-react.tsx` (L6, L9, L11), `src/svelte/GenomeBrowser.svelte` (L4, L7), `src/genome-browser-vue.ts` (emits L11, callbacks L17), `src/genome-browser-element.ts` (`MsaBrowserEventMap` L8, callbacks L19)
- Test: `tests/browser-integrations.test.ts` (additions only)

**Interfaces:**
- Consumes: `BrowserEvents.loci` (Task 9).
- Produces: `BrowserProps.onLoci?:(l:Locus[])=>void`; Vue `loci` emit; element `browser-loci` event.

- [ ] **Step 1: Write the failing tests:** `mountBrowser` forwards `loci` to the latest `onLoci` and removes it on destroy; the element dispatches `browser-loci` with `Locus[]`; the Vue component emits `loci`; the React and Svelte components pass `onLoci`; a host that copies `onLocus` back into the `locus` prop keeps 3 regions after region 1 pans, and keeps 3 regions with 0 `onLocus` calls after region 2 pans (real `createBrowser`, `worker:false`); the refused-locus test at L53-56 still matches with the new fix text naming space-separated loci.
- [ ] **Step 2: Run `npx vitest run tests/browser-integrations.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** in all 5 lists; check the fake browser's `on` accepts `loci`.
- [ ] **Step 4: Run the test file, `npm run check`, the Node 22 size check after the rebase.** Expected: PASS; each wrapper grows by at most 100 bytes over the feat branch.
- [ ] **Step 5: Commit** `Add onLoci and browser-loci to the wrappers`.

