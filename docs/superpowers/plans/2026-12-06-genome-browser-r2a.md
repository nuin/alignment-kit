# Genome browser release 2a implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** add the `genome-browser` CLI (`prep`, `check`, `import`), gene-name search across tracks that are not loaded, the `./jbrowse` importer, highlights and 3 or 6 frame translation to `@nuin/genome-browser`, with a tested guide.

**Architecture:** Node-only CLI code lives in `src/browser-cli/` and bundles to `packages/genome-browser/dist/cli.js` behind a `bin` shim. The name index format is defined once in `src/browser/names.ts`, which the CLI writer and the worker reader both import. Browser features extend `src/browser/` (session, toolbar, draw, export) and add `src/browser/jbrowse.ts` as a new entry.

**Tech Stack:** TypeScript, esbuild (browser and `platform: 'node'`), Vitest (jsdom and node), Playwright (Chromium, WebKit), `node:zlib`, `node:http`, `node:https`, `node:util` `parseArgs`. Fixture tools: htslib `bgzip` and `tabix` (installed on the build Mac).

**Spec:** `docs/superpowers/specs/2026-12-06-genome-browser-r2a-design.md`. Release 1 spec `docs/superpowers/specs/2026-12-05-genome-browser-design.md` and the UI spec `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` still bind.

## Global Constraints

- Branch from `master` after PR #51 (`feat/browser-size`) merges; if it has not, branch from `feat/browser-size`. Every task works in its own git worktree.
- Zero runtime dependencies. The CLI uses `node:` built-ins only. `tests/package-entries.test.ts` keeps `dependencies` undefined.
- `engines` stays `{ "node": ">=22" }`. No `zlib.crc32` (Node 22.2 and later): the BGZF writer carries a CRC32 table.
- No edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts` (ruling R15). Importing them is allowed.
- Size budgets are measured with `/Users/nuin/.nvm/versions/node/v22.14.0/bin/node scripts/check-size.mjs` (ruling R23). A genome-browser row that grows is raised to the next KiB above its Node 22 size and the PR names it. `genome-browser.global.js` at most 204,800 bytes gzip. Compiled `src/browser/style.css` at most 14,336 bytes gzip.
- The CLI and `src/browser/jbrowse.ts` are never imported, statically or dynamically, from `index.js`, `formats.js` or `browser-worker.js`.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Source style matches `src/`: dense, short names, few comments. DOM classes are whole string literals with the `gb:` prefix; state lives in attributes; every compiled selector sits under `.ak-browser`.
- Clean room: the writers come from `tabix.pdf`, `CSIv1.pdf` and `SAMv1.pdf` sections 4.1 and 5.2; the importer from the jbrowse.org/jb2/docs pages; the codon table from NCBI genetic code table 1. Never open igv.js, JBrowse 2, `@gmod/*`, htslib or UCSC kent source.
- Nothing leaves the browser except fetches of caller URLs and index URLs derived from them. `prep` makes no network request. `check` fetches only given URLs and derived index URLs. No telemetry.
- The URL hash never holds URLs, file names or name-index text.
- No pathogenicity, ACMG, pass/fail or reportable status. Translation shows codons as the sequence gives them.
- Every 2a message is a `Msg` (`{ what, cause, fix }`, Shared types). `fix` follows the release 1 rule: the instruction on line 1, the command, config line or header line on the following lines. A message never says only "failed", "invalid" or "error". The CLI prints no stack trace unless `--debug` is given.
- Writing rules for every doc and message: short sentences, numbers and names, no em or en dashes, no "X, not Y" contrasts, none of the words significant, robust, comprehensive, leverage, scoped, precisely, buildable, seamless, simply, just, easy, powerful.
- Caps: BGZF block input 65,280 bytes; `--max-bytes` default 2 GiB (2,147,483,648) per input; `.idx` at most 16 MiB and 1,000,000 lines, each at most 1,000 bytes; prep lines at most 16 MiB (`LINE_MAX`) and at most 1,000,000 contigs (`REFS`); names at most 200 bytes; at most 4 name blocks per search; search `limit` at most 100; at most 100 highlights; imported config JSON at most 16 MiB and 10,000 tracks; `check` reads at most 65,536 body bytes per request.
- Numbers from the spec: TBI min_shift 14, depth 5; CSI when an end passes 536,870,911 or with `--csi`; metadata pseudo-bin 37450 (TBI) or (8^(depth+1) minus 1)/7 + 1 (CSI); typeahead debounce 150 ms, 2 characters minimum, 10 rows; translation row pitch `textSm` + 4; letters at 4 px per base and above; start and stop only from 0.5 to 4 px per base; custom highlight alpha 0.3.

## Review Focus

1. A gzip input made of several members (any BGZF file, or `cat a.gz b.gz`) must give every line to `prep`. Test in Task 4.
2. A signed names URL (`names.tsv.bgz?X-Amz-Signature=...`) must derive `names.tsv.bgz.idx?X-Amz-Signature=...`, and column 7 must still match the signed track URL with its query removed. Test in Task 7.
3. A host that answers 200 to a Range request for a names file under 64 MiB must still give search results, from one whole-file read. Test in Task 7.
4. Pressing Enter while an input method editor is composing (Japanese, Chinese input) must not run `goTo`. Test in Task 8.
5. The same name on 2 contigs (PAR genes on chrX and chrY) gives 2 hits in contig byte order, and Enter takes the first. Test in Task 7.

## Shared types

Tasks quote these names. The task that owns each file creates it.

```ts
// src/browser/msg.ts (Task 2)
export interface Msg{what:string;cause:string;fix:string}
export const line=(m:Msg)=>string;                       // `${what}: ${cause}`
export const err=(code:ErrorCode,m:Msg,trackId?:string)=>BrowserTrackError; // message line(m), fix m.fix
export const MSG:Record<string,(...a:any[])=>Msg>;       // browser-side 2a messages; tasks add entries
// src/browser-cli/msg.ts (Task 2)
export class CliError extends Error{constructor(readonly m:Msg)}
export const M:Record<string,(...a:any[])=>Msg>;         // CLI messages; tasks add entries
export const T:Record<string,(...a:any[])=>string>;      // CLI info lines (wrote, next steps); the Task 13 audit skips T
export const fmt=(m:Msg)=>string;                        // `genome-browser: ${line(m)}` + fix lines indented 2 spaces
// src/browser-cli/main.ts (Task 2)
export interface Io{out:(s:string)=>void;err:(s:string)=>void;cwd:string;connect?:(u:URL)=>{host:string;port:number;tls:boolean}} // connect: tests only, used by check
export async function run(argv:string[],io:Io):Promise<number>; // exit code 0 or 1
// src/browser/names.ts (Task 5 core, Task 7 reader)
export const fold=(s:string)=>string;                    // ASCII A-Z to a-z only
export function cmpKey(a:string,b:string):number;        // UTF-8 byte order
export interface NameLine{key:string;name:string;contig:string;start:number;end:number;type:string;file:string} // start, end 1-based inclusive
export interface IdxBlock{key:string;off:number;size:number}
export interface NameIdx{blocks:IdxBlock[];names:number}
export const idxUrl=(u:string)=>string;                 // path + '.idx', query kept: names.tsv.bgz?sig=a -> names.tsv.bgz.idx?sig=a
export type NamesConfig=string|{url?:string;file?:File;index?:string|File}; // BrowserConfig.names (Task 5 adds the field to types.ts)
export const NAMES={HEAD:'#gb-names',VERSION:1,BLOCK:65280,IDX_BYTES:16777216,IDX_LINES:1e6,IDX_LINE:1000,NAME:200,BLOCKS:4,LIMIT:100};
// src/browser-cli/input.ts (Task 4)
export type PrepFormat='gff3'|'gtf'|'bed'|'bedgraph'|'vcf';
export interface Sorted{format:PrepFormat;header:Uint8Array[];contigs:string[];n:number;line(i:number):Uint8Array;tid:Int32Array;beg:Float64Array;end:Float64Array;warnings:Msg[]} // i in sorted order; line(i) is a subarray made on call, no newline; beg/end 0-based half-open spans
// src/browser/types.ts additions (Tasks 7, 11, 12)
export interface NameHit{name:string;type:string;contig:string;start:number;end:number;track?:string;missing?:true}
export interface Highlight{locus:string;color?:string}
// BrowserConfig gains names?:NamesConfig (Task 5); highlights?:(string|Highlight)[] (Task 11)
// TrackConfig gains frames?:0|3|6; BrowserState gains highlights?:Highlight[]
```

Plan rulings:

- One `Msg` shape serves the CLI and the browser, so the Task 13 audit walks `M` and `MSG` with one test.
- A file with no format suffix that `--format` names gets the output name `<name without its last extension>.<format>.gz` (`annot.txt` with `--format gff3` writes `annot.gff3.gz`), so the browser infers its format.
- Conformance with htslib: Task 1 commits `tabix` query output from htslib-built indexes. Task 3 compares our reader on our indexes with it always, and runs htslib `tabix` on our indexes when `tabix` is on `PATH` (`it.skipIf`), which it is on the build Mac.
- Browser config checks for new options live in `checkConfig` in `src/browser/config.ts` (Task 7), and Tasks 11 and 12 add their keys to it.
- Each command module (`prep.ts`, `check.ts`, `import.ts`) exports its `parseArgs` options as `OPTS`; the docs tests in Tasks 14 and 15 read them.
- `prep` sorts by contig number, start and input order, so the fixture reference can be built with a stable `sort`.
- A task that changes a pinned doc or count (the CLAUDE.md count of files importing `src/genome/`, `## Entries`, toolbar and shortcut counts) updates it in the same task, so `npm test` passes after every task.

## Order and models

- Wave 1: Task 1, Task 2, then Tasks 3 and 4 in parallel worktrees, then Task 5 (uses the Task 3 writer), then Task 6.
- Wave 2, 2 tracks in parallel: browser Tasks 7 then 8; CLI Tasks 9 then 10. The CLI track uses only Wave 1 code (`idxUrl` and `NamesConfig` come from Task 5). The browser track merges first; the CLI track rebases on it and keeps both tracks' rows in `packages/genome-browser/size-budget.json`.
- Wave 3: Task 11, then 12 (both edit `browser.ts`, `session.ts` and `track-view.ts`), then 13.
- Wave 4: Tasks 14, 15, 16, 17 in order.
- Fable 5.2 implements Tasks 3, 7, 8 and 11 (index bins, block search, the combobox state machine, ruler pointer paths). The rest use the default implementer model.

---

### Task 1: Release 2a fixtures

**Files:**
- Modify: `scripts/browser-fixtures.mjs`, `scripts/browser-fixtures.sh`
- Create: `tests/fixtures/browser/r2a/` (inputs, `expected/*.txt`), `tests/fixtures/browser/jbrowse/*.json`
- Test: `tests/browser-fixtures.test.ts`

**Interfaces:**
- Produces: fixture paths later tasks read, seed `20261206`.

- [ ] **Step 1: Extend `scripts/browser-fixtures.mjs` with an `r2a` set.** Unsorted text inputs on contigs `chr1` 40,000 bp, `chr2` 12,000 bp and `chrX`, `chrY` 5,000 bp each:
  - `unsorted.gff3`: `##gff-version 3` header, records out of order across contigs, `###` lines, a `##FASTA` line followed by 2 sequence lines at the end (3 dropped lines), CRLF endings and a leading BOM, a child before its parent, `Parent=t1,t2`, the same `ID` split over 3 CDS lines, the same `ID` on `chr1` and `chr2`, an Ensembl pair `ID=gene:ENSG00000000001;Name=GENE1` with `ID=transcript:ENST00000000001;Parent=gene:ENSG00000000001`, a RefSeq-style `exon` whose `Parent` is a gene, a percent-encoded `Name=A%2CB`, `Alias=AL1,AL2`, a name of 201 bytes, a name holding `𝔸` (U+1D538), and `SHOX` on both `chrX` and `chrY`.
  - `unsorted.gtf`: transcripts of 2 genes interleaved, `gene_name` and `transcript_name` present for one gene and absent for the other.
  - `unsorted.bed`: a `track` line, a `browser` line, BED6 records with names and one with `.` as name.
  - `unsorted.bedgraph`: 4-column records out of order.
  - `unsorted.vcf`: `##contig` lines with order `chr2`, `chr1`, records out of order, a `<DEL>` with `END`, a `<DUP>` with `SVLEN` only.
  - `long.vcf` and `long.bed`: records on `chrL` at 600,000,000 and 600,100,000 (forces CSI depth 6).
  - `multi.gff3.gz`: `unsorted.gff3` without the BOM split in 2 halves, each gzipped, then concatenated.
  - `noheader.txt`: GFF3 lines with no header (needs `--format`).
- [ ] **Step 2: Extend `scripts/browser-fixtures.sh` with mode `r2a`.** The mode checks only for `node`, `bgzip` and `tabix`, calls `node scripts/browser-fixtures.mjs <out> --r2a` (which writes only the r2a inputs, seed `20261206`), runs the steps below and exits before the shared BAM, VCF and FASTA steps. For each unsorted input it writes `expected/sorted-<name>.txt` in prep order: strip CR (`tr -d '\r'`) and the BOM (`sed '1s/^\xEF\xBB\xBF//'`); drop `###` lines, the `##FASTA` line and every line after it, `track` and `browser` lines; header lines first in input order; then data lines with an awk contig rank column prepended (VCF `##contig` order, then first appearance), `LC_ALL=C sort -s -t$'\t' -k1,1n -k<s>,<s>n` with s the start column plus 1 (5 for GFF3 and GTF, 3 for BED, bedGraph and VCF), and the rank column cut. Then `bgzip`, `tabix -p gff|bed|vcf` (`tabix -C` for the 2 `long` files), and `tabix <file> <region>` for these regions into `expected/tabix-<name>-<region>.txt`: `chr1:1-40000`, `chr1:5001-6000`, `chr2:1-12000`, `chrX:1-5000`, and `chrL:599999990-600100010` for the long files. A missing tool is named and the script exits non-zero.
- [ ] **Step 3: Write 7 JBrowse configs in `tests/fixtures/browser/jbrowse/`,** by hand from the jbrowse.org docs field names: `full.json` (one track per adapter row of the spec tables, long location forms, `index.location` and `csi: true`), `shorthand.json` (`uri` forms), `baseuri.json` (`baseUri` and relative `uri`), `skips.json` (`CramAdapter`, `localPath`, `BlobLocation`, `internetAccountId`, one track each of `HicTrack`, `GWASTrack`, `LDTrack`, `MafTrack`, `MultiQuantitativeTrack`, `SyntenyTrack`, `GCContentTrack`, an unknown adapter, a track with `category` and `displays`, `aggregateTextSearchAdapters`, `textSearching`, `cytobands`, `geneticCodes`, `plugins`, `connections`, `internetAccounts`, `configuration`), `session.json` (`defaultSession` with a `LinearGenomeView`, `loc` and 2 of 4 tracks), `two-assemblies.json` (`hg19` and `hg38` with `aliases`), `suffix.json` (`BedTabixAdapter` on `regions.txt.gz`).
- [ ] **Step 4: Run `scripts/browser-fixtures.sh r2a tests/fixtures/browser/r2a`.** Commit inputs, `expected/sorted-*.txt` and `expected/tabix-*.txt`. Expected: under 600 KB in total (`/usr/bin/du -sh`).
- [ ] **Step 5: Extend `tests/browser-fixtures.test.ts`:** `it('regenerates the r2a inputs byte for byte')`.
- [ ] **Step 6: Run `npx vitest run tests/browser-fixtures.test.ts`.** Expected: PASS.
- [ ] **Step 7: Commit** `Add release 2a fixtures: unsorted inputs, htslib query output and JBrowse configs`.

### Task 2: CLI shell, messages and packaging

**Files:**
- Create: `src/browser/msg.ts`, `src/browser-cli/msg.ts`, `src/browser-cli/main.ts`, `packages/genome-browser/bin/genome-browser.mjs`
- Modify: `scripts/build-packages.mjs` (genome-browser `cli: true`), `packages/genome-browser/package.json` (`bin`, `files`), `scripts/check-packages.mjs`, `knip.json`, `deno.json` `publish.exclude`, `tests/package-entries.test.ts`
- Test: `tests/cli-main.test.ts`

**Interfaces:**
- Consumes: `BrowserTrackError`, `ErrorCode` from `src/formats/errors.ts`.
- Produces: `Msg`, `line`, `err`, `MSG`, `CliError`, `M`, `fmt`, `Io`, `run` (Shared types). `run` routes `prep`, `check` and `import` to `(argv:string[],io:Io)=>Promise<number>` handlers that Tasks 6, 9 and 10 add to a `CMDS` table in `main.ts`; until then each name prints `M.notYet`. Unknown commands print `M.notCommand`.

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`):
  - `prints usage with one example per command for no command, -h and --help`: output holds `genome-browser prep -o out genes.gff3 variants.vcf`, `genome-browser check https://data.example.org/genes.gff3.gz` and `genome-browser import config.json -o browser.json`; exit 0.
  - `names an unknown command with the command list`: `run(['frob'])` gives exit 1 and stderr `genome-browser: frob: not a command\n  Use one of these commands:\n  genome-browser prep -o out genes.gff3\n  genome-browser check https://data.example.org/genes.gff3.gz\n  genome-browser import config.json -o browser.json`.
  - `prints no stack trace unless --debug`: a handler that throws a plain `Error('boom')` gives one stderr line; with `--debug` the stack follows.
  - `fmt indents fix lines by 2 spaces` and `err builds a BrowserTrackError whose message is line(m) and fix is m.fix`.
- [ ] **Step 2: Run `npx vitest run tests/cli-main.test.ts`.** Expected: FAIL, modules missing.
- [ ] **Step 3: Implement.** `main.ts` parses with `node:util` `parseArgs` (`strict: true`, `allowPositionals: true`), removes `--debug` from `argv` before the command lookup and passes the rest to the handler, catches `CliError` (prints `fmt`) and other errors (prints `genome-browser: <message>`), and never calls `process.exit`. The bin shim imports `../dist/cli.js`, calls `run(process.argv.slice(2),{out:s=>process.stdout.write(s),err:s=>process.stderr.write(s),cwd:process.cwd()})`, sets `process.exitCode`, and ignores `EPIPE` on stdout, like `bin/msa-canvas.mjs:65-71`.
- [ ] **Step 4: Packaging.** `build-packages.mjs` builds `src/browser-cli/main.ts` to `packages/genome-browser/dist/cli.js` (`platform: 'node'`, `format: 'esm'`, `target: 'node22'`, `bundle: true`, `minify: true`), outside the browser `entries` map, after `rm(out)`. `package.json`: `"bin": { "genome-browser": "bin/genome-browser.mjs" }`, `"files": ["dist", "bin", "README.md", "LICENSE"]`. `check-packages.mjs` runs `node <archive>/bin/genome-browser.mjs --help` and expects exit 0 and the 3 examples. `knip.json` gets `src/browser-cli/main.ts` as an entry. `deno.json` excludes `src/browser-cli` and `src/browser/msg.ts` is covered by `src/browser`. `tests/package-entries.test.ts` pins the genome-browser `bin`, `files` and the shebang `#!/usr/bin/env node`.
- [ ] **Step 5: Run `npx vitest run tests/cli-main.test.ts tests/package-entries.test.ts`, `npm run build`, `npm run check:package`, `npm run check:quality`.** Expected: all exit 0.
- [ ] **Step 6: Commit** `Add the genome-browser CLI shell, the shared message shape and the bin`.

### Task 3: BGZF writer and TBI and CSI index writer (Fable 5.2)

**Files:**
- Create: `src/browser-cli/bgzf-write.ts`, `src/browser-cli/index-write.ts`
- Test: `tests/cli-bgzf-index.test.ts`

**Interfaces:**
- Consumes: `inflate`, `readBgzfRange` from `src/genome/bgzf.ts`; `readIndex`, `queryLines` from `src/genome/tabix.ts` (tests only).
- Produces:
  - `export const EOF:Uint8Array` (the 28 bytes of SAMv1 4.1.2); `export function crc32(b:Uint8Array,c?:number):number`.
  - `export class BgzfWriter{constructor(sink:(b:Uint8Array)=>void,onBlock?:(off:number,size:number,first:Uint8Array)=>void);voff():number;line(b:Uint8Array):number;end():void}`. `voff()` is the virtual offset of the next byte as `coff*65536+uoff` (a double, exact below 2^53). `line` appends `b` plus `\n` and returns the virtual offset of the line start, taken after it closes the current block (it does so when the line would not fit in the 65,280 bytes left, unless the block is empty); `voff()` after `line` gives the line end. `onBlock` gets each closed block's offset, compressed size and first line (for the name index). `end` closes the last block and writes `EOF`.
  - `export function bgzf(bytes:Uint8Array):Uint8Array` (whole buffer, 65,280-byte blocks, `EOF` last).
  - `export type Preset='gff'|'bed'|'vcf'`; `export function reg2bin(beg:number,end:number,minShift=14,depth=5):number`; `export const metaBin=(depth:number)=>(8**(depth+1)-1)/7+1`; `export function depthFor(maxEnd:number):number` (smallest d of at least 5 with 2^(14+3d) above `maxEnd`).
  - `export class IndexBuilder{constructor(preset:Preset,contigs:string[]);add(tid:number,beg:number,end:number,voff:number,vend:number):void;readonly maxEnd:number;tbi():Uint8Array;csi(depth?:number):Uint8Array}`; both return uncompressed index bytes.

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`):
  - `writes the EOF block of SAMv1 4.1.2`: `EOF` equals `1f 8b 08 04 00 00 00 00 00 ff 06 00 42 43 02 00 1b 00 03 00 00 00 00 00 00 00 00 00`.
  - `crc32 matches zlib`: `crc32(utf8('123456789'))===0xcbf43926`.
  - `BgzfWriter round-trips 1 MB of random lines`: `zlib.gunzipSync` of the output equals the input; every block is at most 65,536 bytes; MTIME bytes are 0 and the OS byte is 255; 2 runs give equal bytes.
  - `keeps lines whole inside blocks when they fit`: no block's inflated text starts mid-line for lines under 65,280 bytes; a 200,000-byte line spans blocks.
  - `reg2bin follows tabix.pdf`: `reg2bin(0,1)===4681`, `reg2bin(0,1<<14)===4681`, `reg2bin(0,(1<<14)+1)===585`, `reg2bin(0,1<<29)===0`.
  - `metaBin gives 37450 at depth 5 and 299594 at depth 6`.
  - `depthFor(536870911)===5`, `depthFor(600100010)===6`.
  - `a TBI from IndexBuilder answers like htslib`: the lines of each `expected/sorted-<name>.txt` go through `BgzfWriter` and `IndexBuilder`, with `tid`, `beg` and `end` computed in the test from the preset columns (`vcfSpan` for VCF); `queryLines` through `readIndex(bgzf(builder.tbi()))` returns the text of each `expected/tabix-*.txt` region.
  - `a CSI at depth 6 answers like htslib` for `long.vcf` and `long.bed`: bytes 8 to 11 of the inflated CSI hold depth 6, and the `chrL:599999990-600100010` query equals the htslib text, which shows bin 299594 is skipped.
  - `matches a brute-force filter on 200 seeded random windows per fixture`, through `readIndex(bgzf(builder.tbi()))`, and `bgzf(builder.csi(6))` for the long files.
  - `finds a long feature filed in an ancestor bin from a later leaf bin`: a 2 Mb record, then small records 1 Mb later; a CSI query inside the later leaf bin returns the long record (bin `loffset` rule).
  - `reg2bin handles positions past 2^31`: `reg2bin(2200000000,2200000001,14,6)` equals the value from BigInt arithmetic.
  - `htslib reads our indexes` (`it.skipIf(!hasTabix)`): `tabix <ours> <region>` equals the expected text for every region.
  - `windows before a contig's first record take that record's offset` and `an end at or below its start spans one base`.
- [ ] **Step 2: Run `npx vitest run tests/cli-bgzf-index.test.ts`.** Expected: FAIL, modules missing.
- [ ] **Step 3: Implement both files.** Raw deflate is `zlib.deflateRawSync(chunk,{level:6})`. Chunks in one bin merge when one ends where the next begins. The TBI header carries format 0 (`gff`), 0x10000 (`bed`) or 2 (`vcf`); columns 1,4,5 / 1,2,3 / 1,2,0; meta `#`; skip 0. The metadata pseudo-bin holds the first and last virtual offsets, the record count and 0. CSI aux holds the same tabix header; each bin's `loffset` is the virtual offset of the first record on the contig whose end is above the bin's start (records filed in ancestor bins count). `reg2bin` and the linear index use `Math.floor(x/2**s)`, never `>>`, as `src/genome/tabix.ts` `at` does.
- [ ] **Step 4: Run the test file.** Expected: PASS, with the htslib test run on the build Mac.
- [ ] **Step 5: Commit** `Add the BGZF writer and the TBI and CSI index writer`.

### Task 4: Input reading, format detection and sort

**Files:**
- Create: `src/browser-cli/input.ts`
- Modify: `src/browser-cli/msg.ts` (add `M.format`, `M.needFormat`, `M.line`, `M.tooLarge`, `M.dropped`)
- Test: `tests/cli-input.test.ts`

**Interfaces:**
- Consumes: `formatOf` from `src/browser/config.ts`; `vcfSpan` from `src/genome/tabix.ts`; `CliError`, `M` (Task 2).
- Consumes also: `LINE_MAX`, `REFS` from `src/formats/limits.ts`; `FIX.line`, `FIX.tooLarge` from `src/formats/errors.ts`.
- Produces: `PrepFormat`, `Sorted` (Shared types); `export function detect(path:string,first:string,forced?:PrepFormat):PrepFormat`; `export async function readSorted(path:string,o:{format?:PrepFormat;maxBytes:number}):Promise<Sorted>`; `export function outName(path:string,f:PrepFormat,ext:'gz'|'bgz'):string`.

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`):
  - `detects by suffix after .gz and .bgz`, `detects by ##gff-version and ##fileformat=VCF`, `stops on an unknown suffix with no header`: `noheader.txt` throws `CliError` whose `m` is `M.needFormat('noheader.txt')` with a fix line `genome-browser prep --format gff3 -o out noheader.txt`.
  - `sorts like the reference`: for each unsorted input, `header` and `line(0)` to `line(n-1)` equal the header and data lines of `expected/sorted-<name>.txt`.
  - `orders VCF contigs by ##contig, then first appearance`: `unsorted.vcf` gives `contigs` `['chr2','chr1']`.
  - `drops ###, the ##FASTA section, track and browser lines with a warning each`: `warnings` holds `M.dropped('unsorted.gff3','##FASTA section',3)`.
  - `strips CRLF and a leading BOM`.
  - `reads every member of a multi-member gzip` (Review Focus 1): `multi.gff3.gz` gives the same `n` and `line(i)` values as `unsorted.gff3`.
  - `names the file and line of a bad coordinate`: a GFF3 with `abc` in column 4 on line 1,204 throws with `what` `bad.gff3 line 1,204`, cause `column 4 is "abc"; GFF3 start must be a whole number`, and a fix whose later line is `sed -n '1204p' bad.gff3` (`FIX.line`).
  - `stops at a line over 16 MiB and at more than 1,000,000 contigs`, each with a `CliError` naming the file and line.
  - `stops at --max-bytes` with `M.tooLarge` whose fix prints the `sort | bgzip | tabix` pipeline for the format.
  - `spans clamp to one base`: a BED line `chr1 10 10` gives `beg 10, end 11`.
  - `outName` cases: `genes.gff3` to `genes.gff3.gz`, `genes.gff3.gz` to `genes.gff3.gz`, `x.bed.bgz` with `bgz` to `x.bed.bgz`, `annot.txt` with format `gff3` to `annot.gff3.gz`.
- [ ] **Step 2: Run `npx vitest run tests/cli-input.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read with `createReadStream` and, after the `1f 8b` magic, `createGunzip`. Keep chunk buffers; each line is a chunk number, offset and length in typed arrays, and `line(i)` makes the subarray on call; sort an index array with a stable comparator (contig number, start, input order). Check `LINE_MAX` per line and `REFS` on each new contig. For VCF, decode the line with `TextDecoder`, split on tab and pass the fields to `vcfSpan`. Span rules: GFF3 and GTF column 4 minus 1 to column 5; BED and bedGraph column 2 to column 3; VCF `vcfSpan`; then `end=Math.max(end,beg+1)`.
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: Commit** `Add input reading, format detection and the in-memory sort for prep`.

### Task 5: Name index format and writer

**Files:**
- Create: `src/browser/names.ts` (format core only), `src/browser-cli/names-write.ts`
- Test: `tests/names.test.ts`

**Interfaces:**
- Consumes: `BgzfWriter` (Task 3), `Sorted` (Task 4), `BrowserTrackError`.
- Produces:
  - In `names.ts`: `fold`, `cmpKey`, `NameLine`, `IdxBlock`, `NameIdx`, `NAMES` (Shared types); `export function parseLine(l:string):NameLine|undefined`; `export function formatLine(n:Omit<NameLine,'key'>):string` (key computed with `fold`); `export function parseIdx(text:string):NameIdx` (throws `BrowserTrackError` code `format` naming the line number); `export function startBlock(idx:NameIdx,k:string):number` (last block whose key is below k under `cmpKey`, else 0); `idxUrl`, `NamesConfig` (Shared types), with `names?:NamesConfig` added to `BrowserConfig` in `src/browser/types.ts`.
  - Test: `idxUrl keeps the query`: `idxUrl('https://h.test/names.tsv.bgz?X-Amz-Signature=a')==='https://h.test/names.tsv.bgz.idx?X-Amz-Signature=a'`.
  - In `names-write.ts`: `export interface NameRec{name:string;contig:string;start:number;end:number;type:string;file:string}`; `export function extract(s:Sorted,file:string,attrs?:string[]):NameRec[]`; `export function writeNames(recs:NameRec[]):{data:Uint8Array;idx:string;names:number;blocks:number}`.
  - Default GFF3 attributes: `Name`, `ID`, `Alias`, `gene`, `gene_name`, `gene_id`, `transcript_id`, `transcript_name`, `locus_tag`. Never-indexed types: `exon`, `CDS`, `five_prime_UTR`, `three_prime_UTR`, `UTR`, `start_codon`, `stop_codon`, `intron`.

- [ ] **Step 1: Write the failing tests:**
  - `fold lowers ASCII only`: `fold('BRCA1-Ä')==='brca1-Ä'`.
  - `cmpKey orders by UTF-8 bytes`: `cmpKey('￿','𝔸')<0` (JavaScript `<` says the opposite).
  - `formatLine and parseLine round-trip` and `parseLine rejects 6 columns or a non-numeric start`.
  - `parseIdx reads the header and blocks`; `a header that says 2 blocks over 1 block line` gives a `format` error naming line 1 and both counts; `a block line with a non-numeric offset` gives a `format` error naming its line number.
  - GFF3 extraction on `unsorted.gff3`: genes and transcripts are present; exons and CDS are absent; the RefSeq exon under a gene is absent; `ENSG00000000001` and `ENST00000000001` are indexed beside `gene:...` and `transcript:...`; `A,B` (decoded) is present; `AL1` and `AL2` are present; the 201-byte name is absent; the same `ID` on `chr1` and `chr2` gives 2 records; a child before its parent is still level 2.
  - GTF extraction: one `gene` record per `gene_id` and one `transcript` record per `transcript_id`, extents spanning all lines of the group; the gene with no `gene_name` gives only its `gene_id`.
  - BED extraction: column 4 names, `.` skipped, `type` `bed`.
  - `--name-attrs` replaces the list: `extract(s,f,['Name'])` has no `ID` values.
  - `writeNames sorts by key, contig, start, drops duplicates and aligns blocks`: with 20,000 synthetic names, every block's inflated text starts at a line start, `idx` lines carry each block's first key, offset and compressed size, and `parseIdx(idx).names===` the line count.
  - `startBlock catches an exact key split across a block boundary`: blocks with first keys `a`, `tp53`, `tp53` (key `tp53` at the end of block 0 and the start of block 1) give `startBlock(idx,'tp53')===0`.
- [ ] **Step 2: Run `npx vitest run tests/names.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `extract` builds the whole file's `ID` to `Parent` map before deciding levels, keys features by `ID` plus contig, percent-decodes like `src/formats/gff.ts` `dc`, and for an `ID` `<type>:<rest>` whose prefix equals the feature type also emits `<rest>`. Names over 200 bytes or holding a byte below 0x20 are skipped. `writeNames` writes through `BgzfWriter` with `onBlock`, so each `.idx` line comes from the block's first line.
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the gene-name index format, its extraction rules and its writer`.

### Task 6: The `prep` command

**Files:**
- Create: `src/browser-cli/prep.ts`
- Modify: `src/browser-cli/main.ts` (`CMDS.prep`), `src/browser-cli/msg.ts` (`M.exists`, `M.sameOut`, `M.sameIn`; info lines `T.wrote`, `T.next`), `scripts/check-packages.mjs` (prep byte comparison)
- Test: `tests/cli-prep.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 5.
- Produces: `export async function prep(argv:string[],io:Io):Promise<number>`; the snippet `{ "names": "names.tsv.bgz", "tracks": [...] }` with 2-space indent, track entries plain strings in input order, written to `<out>/browser.json` and to stdout.

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`, temp dirs):
  - `writes data, index and names with no flags`: `prep -o out unsorted.gff3 unsorted.vcf` writes `unsorted.gff3.gz`, `unsorted.gff3.gz.tbi`, `unsorted.vcf.gz`, `unsorted.vcf.gz.tbi`, `names.tsv.bgz`, `names.tsv.bgz.idx`; exit 0; stdout and `out/browser.json` parse as JSON equal to `{names:'names.tsv.bgz',tracks:['unsorted.gff3.gz','unsorted.vcf.gz']}`.
  - `prints next steps on stderr`: one `wrote` line per file (`wrote unsorted.gff3.gz (N records, M bytes) and unsorted.gff3.gz.tbi`), then `Upload the files in out/ to one folder on your host.` and `genome-browser check --config out/browser.json --base https://<your-host>/<folder>/`.
  - `writes CSI for long contigs and with --csi`: `long.vcf` gives `long.vcf.gz.csi` and no `.tbi`.
  - `--bgz writes .bgz names into the files and into column 7`.
  - `--no-names writes no names file`, and `writes no names file without GFF3, GTF or BED input`.
  - `refuses to overwrite without --force` (`M.exists` names the path and the fix `--force`), `refuses 2 inputs with the same output name` before writing anything, `refuses an output equal to an input`.
  - `leaves no temp file after an error` (the out dir lists only files present before).
  - `is deterministic`: 2 runs give equal bytes for every file.
- [ ] **Step 2: Run `npx vitest run tests/cli-prep.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `prep`.** Options: `-o/--out` (required), `--force`, `--csi`, `--bgz`, `--format`, `--no-names`, `--name-attrs`, `--max-bytes`. Per input: `readSorted`, then `BgzfWriter` over header and lines with `const v=w.line(s.line(i));b.add(s.tid[i],s.beg[i],s.end[i],v,w.voff())` per record, then `tbi()` or `csi(depthFor(maxEnd))` when `maxEnd>536870911` or `--csi`, compressed with `bgzf`. Write each file to `<path>.tmp-<pid>` with flag `wx`, rename on success, remove on error. Names from all GFF3, GTF and BED inputs go to one `writeNames` call after the last input.
- [ ] **Step 4: Run the test file and `npm run build && node packages/genome-browser/bin/genome-browser.mjs prep -o <tmp> tests/fixtures/browser/r2a/unsorted.gff3`.** Expected: PASS, and the bin writes the same 5 files.
- [ ] **Step 5: Extend `scripts/check-packages.mjs`** for genome-browser: run `prep -o a unsorted.gff3 multi.gff3.gz unsorted.vcf` with `node <archive>/bin/genome-browser.mjs` and `prep -o b` on the same inputs with `node packages/genome-browser/bin/genome-browser.mjs`; every output file (`.gz`, `.tbi`, `names.tsv.bgz`, `.idx`, `browser.json`) is byte-equal. Run `npm run build && npm run check:package`. Expected: exit 0.
- [ ] **Step 6: Commit** `Add genome-browser prep: sort, bgzip, index and the name index in one command`.

### Task 7: Name search in the browser (Fable 5.2)

**Files:**
- Modify: `src/browser/names.ts` (reader), `src/browser/types.ts`, `src/browser/config.ts` (`checkConfig`, names resolution, drop pairing), `src/browser/browser-worker.js` and the host (`names` job), `src/browser/worker-client.ts`, `src/browser/browser.ts` (`search`, `goTo`, `goToHit`, `config.locus` names, `exportSession`), `src/browser/session.ts` (`portable`, locals), `src/browser/selector.ts`, `tests/formats-fuzz.test.ts` (names case), `CLAUDE.md` (count of files importing `src/genome/`), `src/browser/msg.ts` (`MSG.namesUnavailable`, `MSG.badKey`)
- Test: `tests/browser-names.test.ts`

**Interfaces:**
- Consumes: `open`, `OpenOptions` from `src/formats/source.ts`; `inflate` from `src/genome/bgzf.ts`; Task 5 core.
- Produces:
  - `export class NameIndex{constructor(data:Input,index:Input,o?:OpenOptions);search(q:string,limit:number,signal?:AbortSignal):Promise<NameLine[]>}` in `names.ts`.
  - `GenomeBrowser.search(query:string,limit=10):Promise<NameHit[]>`; `GenomeBrowser.goTo(text:string):Promise<Locus|undefined>`; `GenomeBrowser.goToHit(h:NameHit):Promise<Locus|undefined>` (moves to `h.contig:h.start-h.end`, shows `h.track` when hidden, returns `undefined` for a `missing` hit).
  - `export function checkConfig(c:BrowserConfig):BrowserTrackError[]` in `config.ts`; each error has code `format`, `trackId` `'config'` and a `Msg` from `MSG.badKey(path,value,accepted,example)`.
  - Worker client `names(q:string,limit:number):Promise<NameLine[]>`.

- [ ] **Step 1: Write the failing tests** (jsdom, `worker:false`, `fetch` stubbed to serve fixture files from a fake host):
  - `finds a gene that no loaded track holds`: with `names` from a `prep` run over `unsorted.gff3` and no tracks loaded, `search('gene1')` returns a hit with `name` `GENE1`, canonical contig and 1-based extent.
  - `orders exact keys first, then prefixes in file order` and `caps limit at 100`.
  - `returns 2 SHOX hits in contig byte order` and `goTo('shox')` takes the `chrX` one (Review Focus 5).
  - `marks hits on contigs outside the assembly missing` (`chrZ` gives `missing: true`) and `maps 1 to chr1 through the chr rule` (no `missing`), both from a names file that `writeNames` builds from hand-made `NameRec`s on `chrZ` and `1`.
  - `goToHit moves to that hit's extent and shows its hidden track`, for the second of 2 hits with the same name.
  - `resolves column 7 to a configured track id`, including a signed track URL `genes.gff3.gz?sig=1` (query ignored), and `shows that track when hidden` after `goTo`.
  - `derives the idx URL with the signed query kept` (Review Focus 2): `names: 'https://h.test/names.tsv.bgz?X-Amz-Signature=a'` fetches `https://h.test/names.tsv.bgz.idx?X-Amz-Signature=a`.
  - `works when the host ignores Range` (Review Focus 3): the stub answers 200 with the whole 40 KB file; hits are returned and the file is fetched once.
  - `reads at most 4 blocks and makes 2 requests for the first search, 1 after` (count fetches).
  - `reports a broken idx once`: a malformed `.idx` emits one `error` event with `trackId` `names`, `search` resolves `[]`, and the locus field error line reads `Name search unavailable`.
  - `config.locus may be a name`: `locus:'GENE1'` with `names` set ends on the gene extent after ready; an unknown name keeps the default view.
  - `checkConfig names each bad key`: `names: 5` gives message `names: 5 is not a URL or file` with a fix example `names: 'https://data.example.org/names.tsv.bgz'`; the rest of the config loads.
  - `exportSession keeps the names URL and writes a local names file as { local }`, and `the hash never holds the names URL`.
  - `a dropped names.tsv.bgz and its .idx become the name index`.
  - `a block that inflates past 65,536 bytes gives a BrowserTrackError with code format`.
  - In `tests/formats-fuzz.test.ts`, case `names.tsv.bgz+idx`: the files come from `writeNames` in the case's `data()`; the run is `new NameIndex(d,i).search('gene',10)`; every mutation settles within 1 s and fails only with `BrowserTrackError`.
- [ ] **Step 2: Run `npx vitest run tests/browser-names.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `NameIndex` loads the `.idx` on the first search (cap `NAMES.IDX_BYTES`), keeps it, reads blocks from `startBlock` and then the next while fewer than `limit` hits are found and the next key starts with `k`, at most `NAMES.BLOCKS`, as one range read when adjacent. The `.idx` URL is the data URL path plus `.idx` with the query kept. `search` maps contigs through `asm.canonical`; `goTo` runs `parseLocus`, then `named`, then `search(text,NAMES.LIMIT)` and takes the first hit whose key equals the folded text and that is not `missing`, through `goToHit`.
- [ ] **Step 4: Set the CLAUDE.md count of files in `src/formats/` and `src/browser/` that import `src/genome/` (11 with `names.ts`).** Run the test file, `npx vitest run tests/browser-*.test.ts tests/formats-fuzz.test.ts tests/docs-genome-browser.test.ts`, `npm run build`, the Node 22 size check. Expected: PASS; raise `index.js`, `browser-worker.js` and wrapper rows per R23 if they fail, naming each in the commit body.
- [ ] **Step 5: Commit** `Add gene-name search across unloaded tracks: worker reader, search and goTo`.

### Task 8: Locus box typeahead (Fable 5.2)

**Files:**
- Modify: `src/browser/toolbar.ts` (combobox, async `go`, `invalid(t,msg?)`), `src/browser/browser.ts` (hooks), `src/browser/style.css` (listbox)
- Test: `tests/browser-typeahead.test.ts`

**Interfaces:**
- Consumes: `search`, `goTo` (Task 7).
- Produces: Toolbar hooks `go:(t:string)=>boolean|Promise<boolean>` (synchronous when no `names` is set), `suggest?:(q:string)=>Promise<NameHit[]>` and `pick?:(h:NameHit)=>Promise<boolean>` (both undefined when no `names` is set; `pick` calls `goToHit`); listbox id `ak-names-<n>`, option ids `ak-names-<n>-<i>`.

- [ ] **Step 1: Write the failing tests** (jsdom, fake timers):
  - `searches 150 ms after the last input, from 2 characters, and not for a locus`: typing `g`, `ge` calls `suggest` once with `ge`; typing `chr1:100-200` calls it never.
  - `shows up to 10 rows with name, type, locus and track name`, text set with `textContent`, and `a missing hit row has aria-disabled and says "<contig> is not in this assembly"`.
  - ARIA: the input has `role=combobox`, `aria-autocomplete=list`, `aria-controls` pointing at the listbox, `aria-expanded` true while open, `aria-activedescendant` following ArrowDown and ArrowUp.
  - `Enter picks the active row` (calls `pick` with that row's hit, never `go`), `Enter with no active row runs goTo`, `the list stays open when goTo finds no exact hit and rows exist`, `the error line shows when there are no rows`.
  - `Escape closes the list and does not reach the panel order`: an open track menu stays open after the first Escape.
  - `Tab closes the list` and `a click picks a row` (calls `pick` with that row's hit).
  - `drops a stale result`: a slow search for `ge` resolving after a fast one for `gen` leaves the `gen` rows.
  - `sets aria-busy while goTo runs and drops the result after new typing`.
  - `ignores Enter during IME composition` (Review Focus 4): a `keydown` Enter with `isComposing: true` calls neither `goTo` nor `go`.
  - `announces "<n> names found" in the live line`.
  - `keeps release 1 behavior without names`: no listbox is created and Enter works as before.
- [ ] **Step 2: Run `npx vitest run tests/browser-typeahead.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** inside the UI spec's tokens and classes (`ak-pop`, `ak-item`); one generation counter covers search results and pending `goTo` calls.
- [ ] **Step 4: Run the test file, `npx vitest run tests/browser-*.test.ts`, `npm run build:browser-css` and the CSS size check.** Expected: PASS, with the locus box tests in `tests/browser-view.test.ts` and `tests/browser-ui.test.ts:295-298` unchanged; CSS at most 14,336 bytes gzip.
- [ ] **Step 5: Commit** `Turn the locus field into a name search combobox`.

### Task 9: The `check` command

**Files:**
- Create: `src/browser-cli/check.ts`
- Modify: `src/browser-cli/main.ts` (`CMDS.check`), `src/browser-cli/msg.ts` (one entry per fail and warn cell of the spec table)
- Test: `tests/cli-check.test.ts`

**Interfaces:**
- Consumes: `indexCandidates`, `formatOf`, `resolveTrack` from `src/browser/config.ts`; `idxUrl`, `NamesConfig` (Task 5); `FIX` from `src/formats/errors.ts`; `M`, `fmt`.
- Produces: `export type CheckName='ranges'|'origin'|'expose'|'encoding'|'format'|'preflight'|'index'`; `export interface CheckRow{name:CheckName;status:'ok'|'warn'|'fail';detail:string;fix?:string}`; `export interface CheckResult{url:string;checks:CheckRow[]}`; `export async function checkUrl(url:string,o:{origin:string;headers:Record<string,string>;connect?:Io['connect']}):Promise<CheckResult>`; `export async function check(argv:string[],io:Io):Promise<number>` (passes `io.connect`); `export const OPTS` (`--origin`, `-H`, `--config`, `--base`, `--json`).

- [ ] **Step 1: Write the failing tests** (`// @vitest-environment node`) against a `node:http` server started in the test, one route per case:
  - `passes a good host`: 206 with `Content-Range`, `Access-Control-Allow-Origin: *`, `Access-Control-Expose-Headers: Content-Range, Content-Length`, BGZF bytes, `.tbi` present; every row `ok`; exit 0.
  - One test per spec table cell: 200 under 64 MiB (`ranges` warn), 200 above 64 MiB (fail), 302 (fail, `Location` in detail), 404 (fail), refused connection (fail, detail names `ECONNREFUSED`, no CORS fix text), missing allow-origin, another origin, missing expose (fail), `*` expose with `-H 'Authorization: Bearer x'` (warn), `Content-Encoding: gzip` (fail), plain gzip at most 64 MiB (warn), BAM that is not BGZF (fail), preflight refused without `-H` (warn) and with `-H` (fail), no index for a file of at most 64 MiB (warn), no index above 64 MiB (fail), missing `.fai` (fail), a `.tsv.bgz` without `.idx` (fail), a plain `.bed` (index `ok`, no candidates).
  - `a file smaller than the range passes`: 206 with `Content-Range: bytes 0-999/1000`.
  - `sends Origin, -H headers and Accept-Encoding: gzip, deflate, br, follows no redirect, and never prints header values`.
  - `checks a local path for format and index only`.
  - `--config checks every URL of a browser config`: assembly sequence, `.fai`, aliases, names and `.idx`, tracks and their indexes.
  - `--config reports a relative URL as fail without --base`, fix `Pass the folder URL the files were uploaded to:` then `genome-browser check --config browser.json --base https://data.example.org/hg38/`; with `--base` the URLs resolve against it.
  - `format is ok for BGZF, bbi, 2bit and plain text`; `an unknown format warns and skips the index check`.
  - `the report header names the origin`, and a missing allow-origin fix tells the user to pass `--origin <page origin>`.
  - `connect sends the request to the mapped host and port`, keeps the `Host` header and prints the original URL.
  - `--json prints the CheckResult list`; `exit 1 when any row fails`.
- [ ] **Step 2: Run `npx vitest run tests/cli-check.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** with `node:http` and `node:https` `request`, a 65,536-byte body cap (then `destroy`), no decoding. When `connect` is set, `request` uses its host, port and tls, and keeps the original `Host` header and printed URL. Default origin `https://example.com`, named in the report header. Text output: the URL, then `ok   `, `warn `, `fail ` lines, each fix indented under its line.
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: Commit** `Add genome-browser check: byte ranges, CORS, encoding, format and index files`.

### Task 10: JBrowse 2 importer, `./jbrowse` entry and `import`

**Files:**
- Create: `src/browser/jbrowse.ts`, `src/genome-browser-jbrowse.ts`, `src/browser-cli/import.ts`
- Modify: `src/browser-cli/main.ts` (`CMDS.import`; delete `M.notYet` once the 3 commands exist), `docs/reference/genome-browser.md` (`## Entries` row for `./jbrowse`), `scripts/build-packages.mjs` (entry and dts row), `packages/genome-browser/package.json` (`./jbrowse` export), `packages/genome-browser/size-budget.json` (`jbrowse.js`), `packages/genome-browser/tsconfig.build.json`, `knip.json`, `deno.json`, `tests/package-entries.test.ts`, `scripts/check-packages.mjs` (types snippet, `import` run)
- Test: `tests/jbrowse-import.test.ts`

**Interfaces:**
- Consumes: `BrowserConfig`, `TrackConfig`, `formatOf`, `resolveTrack`.
- Produces: `export interface Skip{what:string;reason:string}`; `export function fromJBrowseConfig(json:unknown,opts?:{assembly?:string;base?:string}):{config:BrowserConfig;skipped:Skip[];notes:string[]}`; `export function orderConfig(c:BrowserConfig):BrowserConfig` (key order `assembly`, `names`, `locus`, `tracks`; in a track `id`, `name`, `type`, `format`, `url`, `index`, then display options); `export async function importCmd(argv:string[],io:Io):Promise<number>`.

- [ ] **Step 1: Write the failing tests:**
  - `full.json`: one test per row of the 2 spec tables, asserting the exact output track or assembly field.
  - `shorthand.json`: `uri` forms map like the long forms; `csi: true` gives `index` `<url>.csi`.
  - `baseuri.json`: a relative `uri` resolves against `baseUri`; with none, against `opts.base`; with neither, it stays relative and `notes` holds one line saying the page URL resolves it.
  - `skips.json`: `skipped` has one entry per kind with the spec's reason, including the 7 track types, `category` and `displays`; the `textSearching` entry has `reason` `names are searched through an index file; run genome-browser prep -o out genes.gff3`.
  - `session.json`: `locus` is the `loc`, and the 2 unlisted tracks get `visible: false`.
  - `two-assemblies.json`: default picks `hg19`, `{assembly:'GRCh38'}` matches through `aliases`, and the other assembly is skipped with `the browser shows one assembly; pass --assembly`.
  - `suffix.json`: `format` is `bed` from the adapter.
  - `never throws on odd shapes`: `null`, `[]`, `{tracks:5}`, a track without `adapter` give results with `skipped` entries.
  - `every output track passes resolveTrack` for all 7 fixtures.
  - `orderConfig writes the fixed key order` (JSON text compared).
  - CLI: `import full.json -o out.json` writes the ordered JSON with 2-space indent and prints `skipped` on stderr; `exit 1 when no track and no sequence was imported`; a URL input uses the URL as `base` (local `node:http` server).
- [ ] **Step 2: Run `npx vitest run tests/jbrowse-import.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** from the jbrowse.org/jb2/docs pages only. The input JSON cap is 16 MiB in the CLI and tracks past 10,000 are skipped with one entry.
- [ ] **Step 4: Run the test file, `npm run build`, `npm run check:package`, `npm run check:quality`, `npx vitest run tests/docs-genome-browser.test.ts`, the Node 22 size check.** Expected: all exit 0; `jbrowse.js` row set from its first Node 22 measurement.
- [ ] **Step 5: Commit** `Add the JBrowse 2 config importer, the ./jbrowse entry and genome-browser import`.

### Task 11: Highlights (Fable 5.2)

**Files:**
- Modify: `src/browser/types.ts`, `src/browser/config.ts` (`checkConfig` keys), `src/browser/session.ts` (`cleanState`, `stateText`), `src/browser/browser.ts` (API, ruler Shift-drag, ruler click hit test, `h` key), `src/browser/toolbar.ts` (a `Highlights` button after Share with class `gb:@max-narrow:hidden` and `aria-haspopup=dialog`, and a `Highlights` More menu item, shown under 560 px), `src/browser/painter.ts` (`DrawOpts.highlights`), `src/browser/draw/ruler.ts`, `src/browser/track-view.ts`, `src/browser/export.ts` (`Figure.highlights`), `src/browser/dialogs.ts` (Highlights panel, popover), `src/browser/msg.ts`
- Test: `tests/browser-highlights.test.ts`, `tests/browser-view.test.ts`, `tests/browser-session.test.ts`

**Interfaces:**
- Consumes: `parseLocus`, `formatLocus`, `Panels`.
- Produces: `GenomeBrowser.getHighlights():Highlight[]`; `GenomeBrowser.setHighlights(list:(string|Highlight)[]):void`; `DrawOpts.highlights?:{start:number;end:number;color?:string}[]` (window coordinates); `Figure.highlights?:{start:number;end:number;color?:string}[]`.

- [ ] **Step 1: Write the failing tests:**
  - Config and API: `highlights:['chr1:100-200',{locus:'1:300-400',color:'#c33'}]` gives `getHighlights()` `[{locus:'chr1:100-200'},{locus:'chr1:300-400',color:'#c33'}]` (canonical contig, formatted locus); exact duplicates dropped, overlaps kept; a 101st entry gives one `checkConfig` error; `highlights[2]: "chr1:abc"` gives the spec's message; a highlight on a contig not in the assembly is dropped.
  - State: `getState()` has no `highlights` key when empty and `stateText` equals today's exact text; with highlights, the `"highlights"` line follows `"tracks"`; `readHash(writeHash(s))` deep-equals `s`; `cleanState` caps count at 100 and locus length at 500 and rejects a color with `url(`; a release 1 hash still loads.
  - Ruler: a Shift drag of 40 px adds one highlight over that range and leaves the view; a plain drag of 40 px still zooms; a Shift drag under 3 px adds nothing; a press and release under 3 px on a band opens the popover with the locus, `Zoom to` and `Remove`.
  - Keys: `h` with a selected feature highlights its extent; with none, the visible window; `h` in a text field does nothing.
  - Pinned tests: `the toolbar holds 9 labelled controls` in `tests/browser-view.test.ts` becomes 10 controls with `Highlights` after `Share`; its More items become `['Export','Share','Highlights','Theme: auto','Keyboard shortcuts']` with 5 buttons, and the ArrowUp wrap target and the theme item click move to the new indices. `the shortcuts sheet lists 11 rows` in `tests/browser-session.test.ts` becomes 13 rows (`h`, Shift-drag).
  - Panel: the `Highlights` button and More menu item open a panel that lists all highlights, `Zoom to` moves the view, `Remove` and `Clear all` change `getHighlights()` and emit `state`.
  - Drawing: `drawTrack` with 2 highlights calls `rect` for them before any data call; the default color draws at alpha 1 and a custom color at 0.3; the overview row marks a highlight; `exportSvg()` has the highlight rects before the track data in each track group.
- [ ] **Step 2: Run `npx vitest run tests/browser-highlights.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The ruler `pointerdown` reads `e.shiftKey` once and stores the mode; `pointerup` branches on it. The band hit test runs in `pointerup` when the move is under 3 px.
- [ ] **Step 4: Run the test file, `npx vitest run tests/browser-*.test.ts`, the CSS size check.** Expected: PASS.
- [ ] **Step 5: Commit** `Add highlights: config, Shift-drag on the ruler, the h key, the panel, state, hash and export`.

### Task 12: Translation

**Files:**
- Create: `src/browser/codons.ts`
- Modify: `src/browser/types.ts` (`frames`), `src/browser/config.ts` (`checkConfig` key), `src/browser/session.ts` (`STATE_KEYS`, numeric enum check), `src/browser/browser.ts` (`DRAWN`), `src/browser/menu.ts` (sequence `Translation` radiogroup), `src/browser/track-view.ts` (default height, legend getter), `src/browser/draw/sequence.ts`, `src/browser/painter.ts` (`LegendKey` `start`, `stop`, `drawGlyph` cases), `src/browser/footer.ts` (`LABEL`), `src/browser/colors.ts` (`codon` colors), `src/browser/style.css` (`--ak-codon-start`, `--ak-codon-stop` light and dark)
- Test: `tests/browser-frames.test.ts`

**Interfaces:**
- Produces: `export const CODE1='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG'` (NCBI table 1, codons in TCAG order); `export function aa(codon:string):string` (`X` for a base outside A, C, G, T after upper-casing); `export function codons(seq:string,at:number,frame:1|2|3,strand:1|-1,contigLen:number):{start:number;aa:string}[]` (`at` is the 0-based contig position of `seq[0]`; `contigLen` is the contig length L, used for strand -1; `start` is the 0-based position of the codon's lowest base; only codons fully inside `seq`).

- [ ] **Step 1: Write the failing tests:**
  - `CODE1 matches NCBI table 1`: `aa('ATG')==='M'`; `aa('TAA')`, `aa('TAG')` and `aa('TGA')` are `'*'`; `aa('TGG')==='W'`, `aa('atg')==='M'`, `aa('ANG')==='X'`; all 64 codons against the table's `AAs` string.
  - Phase: forward frame k starts codons at 1-based p with (p minus k) mod 3 = 0, for `at` values 0, 1, 2 and 1,000,001; reverse frame 1 starts at the contig's last base for L = 12,000 and 12,001; partial codons at both ends are absent.
  - `frames: 0 draws exactly as release 1`: the existing `browser-draw` sequence tests pass unchanged.
  - Rows: frames 3 gives rows `+1`, `+2`, `+3`, forward, reverse at pitch `textSm + 4`; frames 6 adds `-1`, `-2`, `-3`; default heights 80 and 128 (compact), 90 and 144 (large); choosing frames in the menu sets that default height.
  - Zoom: at 4 px per base letters are drawn; at 2 px per base only start and stop blocks; below 0.5 the track draws nothing.
  - State: `frames` round-trips through `getState`, the hash and `setState`; `cleanState` drops `frames: 4` and `frames: '3'`; toggling it makes no fetch.
  - Legend: the sequence track legend is `['seq']` with frames 0 and `['seq','start','stop']` with frames 3, unchanged while panning.
  - Tokens: ink on `--ak-codon-start` and on `--ak-codon-stop` is at least 4.5:1 in light and dark (the UI spec contrast helper).
  - `checkConfig` reports `frames` values other than 0, 3 and 6 with the accepted values.
- [ ] **Step 2: Run `npx vitest run tests/browser-frames.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement**, then update the 1 sequence menu test that asserts 0 radiogroups (`tests/browser-ui.test.ts:125`) to expect 1.
- [ ] **Step 4: Run the test file, `npx vitest run tests/browser-*.test.ts`, `npm run sync:tokens -- --check`, the CSS size check.** Expected: PASS.
- [ ] **Step 5: Commit** `Add 3 and 6 frame translation to the sequence track`.

### Task 13: Message audit

**Files:**
- Modify: `src/browser-cli/msg.ts`, `src/browser/msg.ts` (fixes only)
- Test: `tests/messages.test.ts`

**Interfaces:**
- Consumes: `M`, `MSG`.

- [ ] **Step 1: Write the test.** A `SAMPLES` map gives arguments for every key of `M` and `MSG` (`T` info lines are skipped); the test fails when a key has no sample. A message whose fix is a one-line release 1 `FIX` text (`FIX.format`, `FIX.query`) is checked for `what` and `cause` only. For each message: `what` contains a sample argument (the file, URL, key or line it names); `cause` is not one of `failed`, `invalid`, `error` and is at least 3 words; `fix` line 1 is an instruction ending in `:` and at least one later line is a command (first word `genome-browser`, `samtools`, `tabix`, `bgzip`, `bcftools`, `gzip`, `sed`, `sort`, `grep`, `cat`, `curl` or `LC_ALL=C`, or a line starting with `(`), a config line (contains `:` or `=` with a value) or a header line (`Name: value`); no text holds an em or en dash or a banned word from Global Constraints.
- [ ] **Step 2: Run `npx vitest run tests/messages.test.ts`.** Fix every message the test names, in its own module.
- [ ] **Step 3: Run `npm test`.** Expected: PASS.
- [ ] **Step 4: Commit** `Audit every release 2a message for what failed, why and the fix`.

### Task 14: UI spec, reference docs and changelog

**Files:**
- Modify: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md`, `docs/reference/genome-browser.md`, `CHANGELOG.md`, `CLAUDE.md`, `README.md`, `packages/genome-browser/README.md`
- Create: `docs/reference/genome-browser-cli.md`
- Test: `tests/docs-genome-browser.test.ts`

- [ ] **Step 1: Extend the docs test:** every new option (`names`, `highlights`, `frames`) has a row in `genome-browser.md` with type, default, an example and its error message text from `MSG`; every API name (`search`, `goTo`, `getHighlights`, `setHighlights`) appears with its signature as written in `browser.ts`; the `./jbrowse` entry is in `## Entries`; the keyboard table has `h` and Shift-drag rows; `genome-browser-cli.md` lists every option of `prep`, `check` and `import` from their exported `OPTS`; the README table links both new pages; CHANGELOG Unreleased has the 2a lines under `### Added: \`@nuin/genome-browser\`` and no `0.7.0`.
- [ ] **Step 2: Write the docs.** UI spec: the combobox (section 4), highlight bands, popover and panel, translation rows and the 2 tokens (sections 2 and 4), the `h` and Shift-drag rows and a line that `h` now means highlight (section 7), the `"highlights"` line in Share rules. CLAUDE.md: the CLI, `src/browser-cli/`, the `./jbrowse` entry, and the count of files in `src/formats/` and `src/browser/` that import `src/genome/` (Task 7 set it to 11; check it).
- [ ] **Step 3: Run `npx vitest run tests/docs-genome-browser.test.ts` and `npm run build:guide`.** Expected: PASS.
- [ ] **Step 4: Commit** `Document release 2a: UI spec, reference, CLI page and changelog`.

### Task 15: The guide

**Files:**
- Create: `docs/reference/genome-browser-guide.md`
- Modify: `README.md` (table row)
- Test: `tests/docs-genome-browser-guide.test.ts`

**Interfaces:**
- Consumes: `run` and `Io.connect` (Task 2), `OPTS` (Tasks 6, 9, 10), `ErrorCode`, `CheckName` (Task 9), `createBrowser`, fixture files.

- [ ] **Step 1: Write the test** (node for CLI blocks, jsdom for configs):
  - `has the 12 sections in order`: the H2 texts are `What you need`, `Install`, `Prepare files with prep`, `Host the files`, `Check the host with check`, `Write the config`, `Gene-name search`, `Highlights`, `Translation`, `Share a view`, `Move from JBrowse 2 with import`, `Troubleshooting`.
  - `names every prep flag`: section 3 holds each option of the `prep` `OPTS`.
  - `troubleshoots every code`: section 12 has a table row for each `ErrorCode` of `src/formats/errors.ts` and each `CheckName`, each with a fix.
  - `runs every sh block`: each fenced `sh` block's lines starting with `genome-browser` run through `run()` in a temp dir holding the fixture files under the names the guide uses (`genes.gff3`, `variants.vcf`, `config.json` from the JBrowse fixtures); exit codes match the guide (a block whose first line is `# exits 1` expects 1). `check` blocks run with `io.connect` mapping `data.example.org` to a local `node:http` server (127.0.0.1, tls false) that serves the guide's paths with the headers the guide describes, plus one route for the failing example; printed URLs stay `https://data.example.org/...`.
  - `matches every text block after an sh block`: the real output, with byte and record counts replaced by `N` and temp paths by `./`, equals the block.
  - `loads every config block`: each block fenced `json config` loads through `createBrowser` in jsdom with `worker:false` and `fetch` mapped from `https://data.example.org/` to the fixtures; no `error` event.
  - `follows the writing rules`: no em or en dash, none of the banned words, no sentence over 30 words.
  - `cites each host block`: every block fenced `nginx`, `caddy`, `apache` or `json s3` is followed by a link to that server's documentation.
- [ ] **Step 2: Write the guide** section by section as the spec lists, using real command output pasted from the test's actual output. Run `genome-browser check` against each host block's server that is installed on the build Mac; list which ran and which are cited only in the commit body.
- [ ] **Step 3: Run `npx vitest run tests/docs-genome-browser-guide.test.ts` and `npm run build:guide`.** Expected: PASS; `demo/public/guide/` holds the page.
- [ ] **Step 4: Commit** `Add the genome browser guide: from files to a shared browser`.

### Task 16: Demo, fixture script and browser tests

**Files:**
- Modify: `scripts/browser-fixtures.sh` (demo mode runs `npm run build:packages`, then `prep --bgz` for genes and variants; keep list adds `names.tsv.bgz` and `.idx`), `demo/public/browser/*`, `examples/browser/` (config `names`, one highlight)
- Test: `tests/genome-browser.spec.ts`

- [ ] **Step 1: Rebuild the demo data** with `scripts/browser-fixtures.sh demo demo/public/browser`. Expected: total under 10 MB; `names.tsv.bgz` column 7 names `genes.gff3.bgz`.
- [ ] **Step 2: Add Playwright tests** (Chromium and WebKit): type `GENE1` in the locus field, see the row, press ArrowDown and Enter, and the view moves; Shift-drag on the ruler adds a band that stays through a pan and appears in the hash; the `Highlights` toolbar button at 1280 px and the More menu item at a 500 px viewport open the panel, which removes it; the sequence menu `Translation` 6 frames shows 8 rows; axe has no violations with the listbox, popover and panel open.
- [ ] **Step 3: Run `npm run build && AK_PORT=4175 npx playwright test tests/genome-browser.spec.ts`.** Expected: all pass in both browsers.
- [ ] **Step 4: Commit** `Show name search, highlights and translation in the demo`.

### Task 17: Gates, budgets and audit

**Files:**
- Modify: `scripts/genome-browser-benchmark.mjs`, `docs/genome-browser-benchmark-results.json`, `docs/performance.md`, `packages/genome-browser/size-budget.json`, `scripts/similarity-corpora-browser.json` (if new globs are needed), `docs/source-similarity-audit.md`

- [ ] **Step 1: Extend the benchmark.** A seeded generator writes a 1,000,000-line GFF3 into a temp dir; Node times `prep` on it (gate at most 20 s); the names gate builds a 1,000,000-name index and, in headed Chromium, counts requests and bytes for a first search of the exact name `GENE500000` (at most 2 requests and 200 KB), a first 2-character prefix search on a fresh page that reads 4 blocks (at most 2 requests and 256 KB), and a second exact search (at most 1 request) and the time from the last keystroke to rows (at most 300 ms); the translation gate pans a 6-frame sequence track at 20 and 0.5 px per base (p95 at most 16 ms). Results go to the JSON file with the Mac model; exit 1 on a failed gate.
- [ ] **Step 2: Run `npm run benchmark:genome-browser`.** Expected: every gate met; record results in `docs/performance.md`.
- [ ] **Step 3: Budgets.** Run the Node 22 size check; raise each failing genome-browser row to the next KiB above its Node 22 size and add `cli.js` from its first measurement.
- [ ] **Step 4: Similarity audit.** Run `scripts/similarity-audit.mjs` with the browser corpora over `src/browser-cli/`, `src/browser/names.ts`, `src/browser/jbrowse.ts` and `src/browser/codons.ts`; record the result.
- [ ] **Step 5: Full gate under Node 22:** `npm run release:check` and `npm run test:browser`. Expected: exit 0; a WebKit `page.goto` timeout is rerun 3 times before it counts.
- [ ] **Step 6: Commit** `Record release 2a gates, budgets and the similarity audit`.
