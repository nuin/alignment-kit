# Genome browser 3g — CRAM alignments

Implementation scope, 2027-01-01. Base `d5c7e74` (3f). The [release overview](2026-12-17-genome-browser-r3-design.md) sets the order. The maintainer confirmed the planned CRAM 3.0 and default 3.1 codec set on January 1. The prototype measurements below predate implementation. The [current size ledger](../../performance.md#current-genome-browser-sizes) covers the shipped paths in this checkout.

## What a user should be able to do

Choose a reference and drop `reads.cram` with `reads.cram.crai`, or point the existing alignment track at a URL. Keep the same read filters, grouping, coverage, pairs, modifications, split view, detail panel and exports as BAM. A missing file should lead to one specific action in the browser. A person migrating a JBrowse 2 configuration should see which reference and index will be used before opening reads.

```ts
const browser = await createBrowser(host, {
  assembly: { sequence: './reference.2bit' },
  tracks: [{ url: './reads.cram', name: 'Reads' }],
  locus: 'chr1:1000-2000'
})
```

Keep the existing `alignment` type. Add `cram` to `Format` and `CRAI` to `IndexType`. No new keys, colors, commands, runtime dependencies or public reader entry in this proposal. Record the lack of new controls and the existing alignment shortcuts in the [UI spec](2026-12-06-genome-browser-ui.md). Keep Hi-C for 3h.

## Size experiment and build decision

In a detached scratch worktree at the base, Node 22.14.0, esbuild 0.28.2, browser target ES2022, full minification, ESM, gzip level 9. The scratch module read the file definition, container and block headers, ITF8/LTF8, landmarks and CRCs, and decoded method 5. It used an in-memory file. The production reader needs indexed range access. The combined module was **3,462 raw bytes and 1,785 gzip bytes**. With one export at a time, container parsing cost 926 gzip bytes and decoding 1,428. They share code, so don't add those figures.

The experiment followed [CRAM v3.1](https://samtools.github.io/hts-specs/CRAMv3.pdf) and [CRAM codecs](https://samtools.github.io/hts-specs/CRAMcodecs.pdf). Only published format documents and black-box commands informed the implementation. With samtools 1.25, convert each of the repository's synthetic `tests/fixtures/browser/{reads,amp}.bam` inputs using `samtools view --no-PG -T tests/fixtures/browser/ref.fa -O cram,version=3.1 -o <out> <input>`. Repeat for 3.0 and for `cram,version=3.1,use_rans=0,use_tok=0`. Match control blocks by container, content type and content ID. Compare every method-5 output with the raw or gunzipped control bytes.

| Input | Records in container headers | Method-5 blocks matched | Matched bytes |
|---|---:|---:|---:|
| reads | 7,070 | 36/36 | 1,191,846 |
| amp | 13,333 | 10/10 | 2,059,992 |

Each container reported the same record count in 3.0 and 3.1. A flipped header byte and truncated end failed as expected. Observed method-5 flags were 0, 1, 4, 96, 160 and 224. That includes 32 states. Stripe, 32-state order 1 and other unobserved combinations still need independent vectors. The experiment did not reconstruct reads, decode tok3 or 4x8, verify reference digests, or exercise CRAI.

The following build probe inserted a minimal dynamic loader and calls to both exports in `host.make`. The unmodified control matched all existing genome-browser rows with `sizeRows`. The host row counts the lazy host itself and its unheld static imports. The module path used one external relative import shared by the worker and the fallback. The global path was measured separately.

| Gzip bytes | Base | Ordinary dynamic import | External ESM, two global copies | External ESM, one global copy |
|---|---:|---:|---:|---:|
| element.js | 91,005 | 91,005 | 91,003 | 91,003 |
| browser-worker.js | 37,978 | 39,754 | 38,044 | 38,044 |
| host-*.js | 15,341 | 15,420 | 15,411 | 15,411 |
| genome-browser.global.js | 170,390 | 173,838 | 173,838 | 172,343 |

- `scripts/build-packages.mjs` builds the worker with splitting off. An ordinary dynamic import bundles the reader into it. Build one self-contained `dist/cram.js`, preserve `import('./cram.js')` in both ESM hosts and give the file one explicit size row. Ship the sibling with custom worker copies. Verify Vite rewrites the path in a packed consumer, including a nested base URL. Keep the source import resolvable in development.
- For the single-file global, the probe compiled one self-contained factory with no free module variables. The fallback calls it directly. The worker Blob receives the factory source via `toString()` before the worker script. No extra network request, eval or second worker. Keep the factory in a private scope. Test a CSP that allows the existing Blob worker and disallows eval. Verify the actual packed script after any downstream minification.
- A second, instrumented build exposed `BrowserWorker` to the test and returned a decoded-byte count through `open`. Chromium 145 and WebKit 26 each returned 1,191,846 in all four combinations of ESM/global and worker/main. In each fresh page ESM fetched the module once on open, the global made zero module requests. These are loader checks only.
- The host probe exceeds its 15,360 row by 51 bytes. The inline worker exceeds its 38,912 row by 842. The global starts with 34,410 bytes free. Two copies are risky even at the low end of the overview's 19,000–32,000 estimate. The partial prototype cannot establish a full reader size. Use 32,000 as a planning ceiling for the first integrated measurement, measure again with reconstruction and messages, then propose the actual row. Record all affected rows in `docs/performance.md`. Do not change `size-caps.json`.
- Report entry growth above 94,208 and worker growth above 40,960. Stop at a breach of 95,232, 41,984 or 204,800 for entries, worker or global respectively. Recheck the small CLI and JBrowse rows too.

## Opening and reference checks

1. Extend `src/browser/config.ts` format inference, index detection, `pairFiles` and `indexCandidates`. Prefer an explicit index. Otherwise try `x.cram.crai`, then `x.crai`, preserving a signed query and the original path. Avoid retrying the data URL for an extensionless explicit format. A local file pairs only with a local index. Never probe a network path derived from a local name.
2. In `src/browser/host.ts`, open the header and CRAI for track information. Use `formats/source.ts` with the existing page cache, cancellation, origin policy and per-origin gate. No arbitrary URLs from headers, tags or file IDs. In particular ignore `@SQ UR`. No reference service. The assembly sequence track is the only source of reference bases.
3. `createBrowser` opens tracks **before** calling `worker.assembly`. Checking the reference during header open would reject valid configs. Separate metadata from readiness to decode. With no sequence, show the reference action even at a wide zoom. When there are no contig lengths, preserve the actionable opener error. A local-only session needs file selection before assembly resolution.
4. Require a usable indexed FASTA or 2bit assembly. Resolve names by the host's exact, alias and prefix rules, reject ambiguous matches and check lengths. Verify the exact normalized reference interval against the slice MD5 before reconstructing bases. A clipped viewport is insufficient. Validate nonzero checksums over their specified interval, respecting end-of-contig rules. Never compare a slice checksum to the whole-contig M5. For cases that need a whole-reference check, stream bounded chunks and cache verification by sequence identity and contig. Invalidate on replacement or removal, including pending results, cached detail and any held reads.
5. Proposed initial scope is indexed, coordinate-sorted mapped reads. Ignore unplaced slices. When an overlapping slice uses an embedded reference, has multiple references, or lacks a usable external-reference checksum, refuse it explicitly until an independently verified route exists. Never interpret an all-zero digest as a match. Some valid CRAM files will be outside this subset. Report a track error before displaying a partial or unverified result.

## Reader boundary

- Keep the decoder independent of DOM and bundled host code. Supply byte readers, a per-query reference callback, limits, cancellation and error construction from the host. Imports of host types are type-only. This prevents duplicate source caches and competing error classes. Store no per-request reference, signal or budget on a shared reader.
- Parse gzip CRAI rows as six bounded integers, validate spans and file offsets, and deduplicate identical slice spans. Convert coordinates to 0-based half-open once. Search by overlap including long slices beginning before the window. Fetch the container header and compression header, then only matching slices. Cross-check index offsets, landmarks, sizes, checksums and reference IDs. Never fall back to scanning the file.
- Decode raw, gzip, rANS4x8, rANS Nx16 and tok3 with rANS streams. Reject unsupported methods by name, including arithmetic-coded tok3, bzip2, LZMA and FQZComp. Handle empty blocks per the format. Bound table sizes, recursion, runs, output, decoded names and tag arrays before allocating. Test both entropy orders, packed data, run lengths, stripes and tails. Distinguish block compression from the data-series encodings in the compression header.
- Reconstruct in slice order, resolving mate offsets before filtering. Rebuild names, flags, positions, mate fields, template length, qualities, CIGAR, sequence and tags. Test skipped bases, indels, clipping, missing qualities, substitutions and detached mates. Preserve BAM tag layout including B arrays, `SA:Z`, MM and ML. Check behavior for absent names and derived MD/NM explicitly against a control conversion.
- Extract the common `ReadBatch` consumer from `bam()`. Generalize `whole` to a reader interface, including the query's reference for edge buckets and `one` for details. Reuse `readData`, `parseSa`, modification parsing, read keys and `crossPass`. No second alignment renderer. Keep the 1,000,000 bp zoom guard, split-pane shares, quotas, truncation and abort semantics. An invalid slice fails the query, never masquerades as quota truncation.

## Setup, messages and checks

- Map `CramAdapter` through `src/browser/jbrowse.ts` only when its inputs can be represented. Preserve explicit indexes, ignore adapter-supplied reference lookups and report an unavailable assembly. Preserve skip reasons for unsupported accounts, plugins and locations. Update `genome-browser check` to recognize the version and require the index. Distinguish an HTTP or signature check from verified reference compatibility. `prep` should explain how to supply an indexed CRAM.
- Register each refusal in `src/browser/msg.ts` and `msgs.ts`, with the CLI counterparts where needed. Cover missing or corrupt CRAI, unsupported version, unsupported method or slice, failed module import, missing or changed assembly, wrong length or digest, damaged payload and size limits. For a mismatch, show “Reads could not open. The reference bases differ from the ones used to write this file. Choose the matching FASTA and its index, or the matching 2bit file.” Keep signed queries, reference paths, tags, digests and read names out of diagnostics.
- Test two-way parity with synthetic BAM controls, single and split windows, panning, detail after requery, file drop, explicit index overrides, session restore, index failures and reference replacement. Assert zero outbound requests in the local-file case after code loads. Trap a planted header URI and fail the test if requested. Record cold module load and first draw separately from warm pan. Retain all 42 existing gates. Investigate the deferred `gt1` with matched fresh pages before changing rendering or thresholds.
- Run the [2c acceptance gates](2026-12-14-genome-browser-r2c-design.md), package and demo checks, Chromium and WebKit, and the similarity audit over the new parser. Record corpus revisions and report gaps. Keep all reference implementation source closed during development. Update CLI, guide, UI spec, package README, performance ledger and Unreleased notes. No version bump.

## Implementation decisions

1. Accept the single-copy global design subject to packed-consumer and CSP tests, with the ESM reader lazy on both paths.
2. Accept the stated verified-slice subset or require additional slice support for first release. Codec scope is already settled.
3. Resolve reference/session correctness and paired benchmark validity in independent fixes before comparing 3g. Keep the CRAM PR focused on its reader and integration.

The [implementation plan](../plans/2027-01-01-genome-browser-r3g.md) tracks local verification. The worker uses a sibling asset URL for default Vite builds and the global uses a private factory. Both paths were tested from npm tarballs. Overlapping slices without an external reference checksum are refused. The scratch prototype is absent from the shipped source.
