# Genome browser 3g implementation plan

**Goal** — Make an indexed CRAM behave like a BAM with a verified local assembly and make reopening the view reliable.

**Architecture** — Share the alignment reader and renderer. Dynamically import a standalone decoder from the existing worker and main-thread fallback. Keep the single-file build self-contained.

**Tech stack** — TypeScript, esbuild, Vitest, Playwright, samtools as a black-box fixture generator.

**Spec** — [CRAM design](../specs/2027-01-01-genome-browser-r3g-cram-design.md) and [project review](../../2027-01-01-project-review.md).

## Global constraints

Use Node 22.14.0. Add zero runtime dependencies. Use published format specs only. Never follow header URLs. Never change maintainer caps. Keep 3h separate.

## Review focus

- Replacing or removing a reference must invalidate decoded reads.
- Signed queries must survive adjacent index detection and stay out of new diagnostics.
- Reject bad checksums even if the window covers only part of a slice.
- Abort and quota behavior must match across the main and worker hosts.
- Test the published worker and global paths, including an application below a URL prefix.

## Work sequence

- [x] Fix setup prerequisites in independent commits. Add failing cases in browser-session, browser-integrations and formats-source for stale references, missing indexes, local-only restore, Vue handles and HTTP 416. Fix browser.ts, assembly.ts, both source readers and the Vue wrapper. Run the focused tests and the full suite.
- [x] Generate 3.0 and 3.1 fixtures from the same BAM. Keep two windows for 3.0 to meet the 3 MiB fixture cap. Test decoded records against a BAM control and assert the fixture methods. Add CRC corruption, invalid index and mismatched assembly tests.
- [x] Build src/formats/cram/ from the published specifications. Check byte readers, rANS, tok3, compression headers, read features, mate resolution and tag bytes independently before integrating. Check compressed sizes, output lengths and block consumption.
- [x] Implement the CRAI and reference boundary. Check ranges, exact slice digests, truncated inputs and cancellation. Run the parity tests in tests/cram-reader.test.ts and include malformed inputs.
- [x] Extend config.ts, types.ts, host.ts, host-util.ts and the JBrowse and CLI paths. Add a lazy chunk in scripts/build-packages.mjs, update size rows by measurement and verify the module is absent from static closures. Exercise the global and module paths with both worker settings.
- [x] Review docs, messages, UI keys, similarity screening, packed consumers and the performance ledger. Run npm run release:check and the browser suite. Check paired benchmark validity and record any unmet release gates before publishing.
