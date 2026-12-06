# Genome browser release 1 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ship `@nuin/genome-browser` release 1: a linear genome browser with `createBrowser`, `<msa-browser>`, framework wrappers, a global script and `./formats` readers for FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph and BAM.

**Architecture:** readers live in `src/formats/` and run in one module worker per browser behind a paged byte cache. `src/browser/` holds config inference, track data shaping, a `Painter` with canvas and SVG back ends, the view and the session. `scripts/build-packages.mjs` builds `packages/genome-browser/` from `src/`, like the two 0.7.0 packages.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node), Playwright (Chromium, WebKit), `DecompressionStream`, module workers. Fixture tools: samtools, bcftools, bgzip, tabix and the UCSC tools `faToTwoBit`, `twoBitToFa`, `bedGraphToBigWig`, `bigWigToBedGraph`, `bedToBigBed`, `bigBedToBed` (installed in `~/.local/bin` on 2026-12-05).

**Spec:** `docs/superpowers/specs/2026-12-05-genome-browser-design.md` (HTML copy with mockups beside it).

## Global Constraints

- Zero runtime dependencies in the published package. No WASM. `tailwindcss` and `@tailwindcss/cli`, both exactly `4.3.5`, are root `devDependencies` and run at build time only. The package ships static CSS.
- Node >= 22. npm only. Every new `src/` file goes in `deno.json` `publish.exclude`, so JSR keeps publishing only the msa-canvas core.
- Browser floor: Chrome 103, Firefox 114, Safari 16.4.
- `packages/genome-browser/package.json` carries the lockstep version (0.7.0 today) and is in `tests/version-sync.test.ts` and the release tag check. The `release.yml` publish loop does not list it; the first-publish PR adds it (plan ruling, because the v0.7.0 tag may be pushed after this merges).
- The msa-canvas root package does not export the browser. `scripts/build.mjs` and root `package.json` `exports` do not change.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Source style matches `src/`: dense, short names, few comments. DOM classes in `src/browser/*.ts` are whole literal strings (`'gb:flex gb:items-center'`), never built from parts, because Tailwind scans the source text. State goes in attributes (`aria-*`, `data-*`), never in class toggles.
- Nothing leaves the browser except fetches of URLs the caller passes and index URLs derived from them. No telemetry, no CDN fetch, no MD5 reference lookup.
- No pathogenicity, ACMG, pass/fail or reportable status. VCF fields show as given. Thresholds only choose colors.
- Clean room: readers are written from the hts-specs (SAMv1, CSIv1, tabix), the UCSC 2bit FAQ, Kent et al. 2010 and its supplementary tables, and the bgzip manual. Implementers do not open igv.js, JBrowse 2, `@gmod/*` or htslib source.
- No `eval`, no `new Function`. All file text reaches the DOM through `textContent`.
- Imports are SSR-safe: no DOM access at module load.
- Every fetch uses `redirect: 'manual'`. `fetchInit` goes only to the page origin and `allowOrigins`.
- The URL hash never holds URLs or file names.
- Caps: page 64 KiB, page cache 64 MiB, BGZF block cache 32 MiB, plain-file cap 64 MiB decompressed, text line 16 MiB, BAM record 16 MiB, CIGAR 1,000,000 ops, per query 256 MiB decompressed and 1,000,000 records, BAM header and index references 1,000,000, tree depth 64, tree nodes 1,000,000.
- Defaults: visibility window 5 Mb features, 1 Mb variants, 30 kb alignments. Density above 5,000 items. Downsampling 100 reads per 100 bp bucket. Allele color at non-reference fraction 0.2 or more. Read rows 10, 4, then 1 px. Max zoom 20 px per base.
- UI: `docs/superpowers/specs/2026-12-06-genome-browser-ui.md` (the UI spec) fixes tokens, classes, components, copy and the keyboard map. Where it and this plan differ on appearance, the UI spec wins.
- CSS: `src/browser/style.css` is the Tailwind v4 input from UI spec section 2. Utilities use `prefix(gb)`. No Preflight. Every compiled selector starts with `.ak-browser`. The output has no `@property`, `@layer`, `:root`, `--tw-`, `color-mix` or `&`. The compiled CSS is at most 14,336 bytes gzip. `src/style.css` changes only in Task 15, which moves the family tokens to `src/tokens.json`.
- Theme and pointer: the root carries `data-theme` (`auto`, `light`, `dark`) and `data-pointer` (`fine`, `coarse`). Controls are 28 px, and 44 px when coarse. The smallest UI text is 11 px.
- `BrowserTrackError.fix` holds the instruction on line 1 and the command on the following lines. The error row splits it at the first newline.
- Mismatches under 1 px per base (UI spec ruling): a pixel of a read row with one mismatch base draws in that base color; with 2 or more different bases it draws in `--ak-mismatch`.

## Review Focus

1. A host without Range support (`python3 -m http.server`) answers 200 with the whole file. Files under 64 MiB load once and every later read comes from memory. Test in Task 2.
2. Signed URLs (`a.bam?X-Amz-Signature=...`) keep their query on derived index URLs, and the track ID ignores the query, so a rotated signature keeps the same ID. Test in Task 8.
3. Rapid pans start a job per frame. A result from an older job never draws over a newer one. Test in Task 10.
4. Loci at contig edges (`chr1:10`, `chr1:<length>`, `chr1:0-50`, an end past the contig) clamp to the contig, and fetch padding never goes below 0 or past the length. Test in Task 8 and Task 10.
5. Text files with CRLF line endings (BED, GFF3, GTF, VCF, bedGraph, plain or gzip) give the same records as LF files. Test in Task 6.

## Shared types

Tasks quote these names. The task that owns each file creates it.

```ts
// src/formats/errors.ts (Task 2)
export type ErrorCode='cors'|'no-range'|'redirect'|'no-index'|'too-large'|'contig'|'format'|'http';
export class BrowserTrackError extends Error{readonly code:ErrorCode;readonly fix:string;trackId?:string;constructor(code:ErrorCode,message:string,fix:string,trackId?:string)}
export const isAbort:(e:unknown)=>boolean; // DOMException named AbortError
// src/formats/limits.ts (Task 2): the Global Constraints caps as named constants, plus
export interface Budget{bytes:number;records:number;truncated:boolean}
export const budget:()=>Budget; // {bytes:256 MiB,records:1_000_000,truncated:false}
// src/formats/source.ts (Task 2)
export type Input=string|URL|Blob|ArrayBuffer|Uint8Array; // a string is a URL; File is a Blob
export interface FetchPolicy{fetchInit?:RequestInit;allowOrigins?:string[];pageOrigin?:string}
export interface OpenOptions{policy?:FetchPolicy;pages?:PageCache;blocks?:BlockCache}
export interface Reader{readonly key:string;size(signal?:AbortSignal):Promise<number>;read(start:number,end:number,signal?:AbortSignal):Promise<Uint8Array>}
export function open(input:Input,o?:OpenOptions):Reader;
// src/formats/types.ts (Task 2)
export interface Contig{name:string;length:number}
export interface QueryOptions{signal?:AbortSignal;budget?:Budget}
```

`ErrorCode` adds `http` to the spec's seven codes (plan ruling): a 404 or 500 on a data file has no row in the spec's table. Its fix text names the status and the URL.

## Order and models

- Task 1, then Task 2. Tasks 3, 4 and 8 then run in parallel worktrees.
- Tasks 5 and 6 run in parallel after 3 and 4 (both use `BgzfReader`; Task 6 uses `parseBedFields` and `SignalBins`).
- Task 7 after 5 and 6. Task 9 after 7. Tasks 10 and 11 run in parallel after 9, which defines `TrackData`.
- Task 12 after 10 and 11. Then 13, 14, 15, 16, 17 and 18 in order: 13 and 14 both edit `src/browser/browser.ts`, and 15 measures the size budget on the finished code.
- Fable 5.2 implements Tasks 5, 9, 10 and 12 (decoding, coverage parity, job cancellation, interaction). The rest use the default implementer model.

---

### Task 1: Fixtures and expected outputs

**Files:**
- Create: `scripts/browser-fixtures.mjs`, `scripts/browser-fixtures.sh`
- Create: `tests/fixtures/browser/` (data, indexes, `expected/*.txt`)
- Test: `tests/browser-fixtures.test.ts`

**Interfaces:**
- Produces: fixture paths later tasks read. Contigs `chr1` 40,000 bp and `chr2` 12,000 bp, seed `20261205`.

- [ ] **Step 1: Write `scripts/browser-fixtures.mjs <outdir> [--demo|--bench]`.** A seeded PRNG (mulberry32) writes text inputs: `ref.fa` with lowercase runs and N runs; `genes.gff3` (gene, mRNA, exon, CDS at depth 3; one exon with `Parent=t1,t2`; one split CDS as 3 lines sharing an `ID`; one `Parent` cycle A to B to A); `genes.gtf`; `blocks.bed` (BED12 with thick fields, plus BED3 lines in `bed3.bed`); `extra.as` and `extra.bed` (BED12+2 for BigBed); `signal.bedgraph` with negative values; `variants.vcf` with contigs named `1` and `2` and records for SNV, MNV, insertion, deletion, multi-allelic, `<DEL>` with `END`, `<DUP>` with `SVLEN` only, `<INS>` with `SVLEN`, and a BND pair; `aliases.txt` (`chr1\t1`, `chr2\t2`); `reads.sam` (paired 150 bp reads at 20x with mismatches, insertions, deletions, soft clips, and flags 0x4, 0x100, 0x200, 0x400, 0x800 present); `amp.sam` (1,000x over `chr1:10,001-12,000`); CRLF copies `crlf.bed`, `crlf.gff3`, `crlf.vcf`. `--demo` raises sizes to the demo set (under 10 MB after compression). `--bench` writes the Task 17 inputs.
- [ ] **Step 2: Write `scripts/browser-fixtures.sh [test|demo|bench] <outdir>`.** It runs the generator, then: `samtools sort` and `samtools index` (BAI) and `samtools index -c` (CSI) for both BAMs; `bgzip -k` plus `tabix -p vcf` and `tabix -C -p vcf` for the VCF; `tabix -p gff` for sorted GFF3 and GTF; `tabix -p bed` for BED and bedGraph; `bgzip -i` plus `samtools faidx` for `ref.fa.gz` (`.fai`, `.gzi`); `samtools faidx ref.fa`; `faToTwoBit` and `faToTwoBit -long` (v0 and v1); `bedGraphToBigWig`; `bedToBigBed -as=extra.as -type=bed12+2`. Expected text: `samtools view -H`, `samtools view reads.bam chr1:5001-6000`, `samtools depth -a -g SECONDARY -r chr1:5001-6000 reads.bam`, the same depth over `amp.bam`, `bcftools query -f '%CHROM\t%POS\t%REF\t%ALT\t%QUAL\t%FILTER\t%INFO/END\n'`, `tabix` region queries, `bigWigToBedGraph`, `bigBedToBed`, `twoBitToFa -seq=chr1 -start=1000 -end=1300` for v0 and v1, `samtools faidx ref.fa.gz chr2:100-400`. The script exits non-zero when a tool is missing and names it.
- [ ] **Step 3: Run `scripts/browser-fixtures.sh test tests/fixtures/browser`.** Commit every text input except `reads.sam` and `amp.sam`; their SHA-256 goes in `expected/sam.sha256`. Expected: total under 3 MB (`/usr/bin/du -sh`).
- [ ] **Step 4: Write `tests/browser-fixtures.test.ts`.** `it('regenerates byte-identical text inputs')` reruns the generator into a temp dir, compares each committed text input byte for byte, and compares the two SAM files with `expected/sam.sha256`. `it('keeps the fixture set under 3 MB')`.
- [ ] **Step 5: Run `npx vitest run tests/browser-fixtures.test.ts`.** Expected: PASS.
- [ ] **Step 6: Commit** `Add synthetic genome browser fixtures and expected tool outputs`.

### Task 2: Errors, caps and the paged byte source

**Files:**
- Create: `src/formats/errors.ts`, `src/formats/limits.ts`, `src/formats/lru.ts`, `src/formats/source.ts`, `src/formats/types.ts`
- Test: `tests/formats-source.test.ts`

**Interfaces:**
- Produces: the Task 2 names in Shared types, plus `class Lru<V>{constructor(max:number,size:(v:V)=>number);get(k:string):V|undefined;set(k:string,v:V):void;delete(k:string):void;readonly bytes:number}` and `class PageCache extends Lru<Uint8Array>` (default 64 MiB).

- [ ] **Step 1: Write the failing tests** with `vi.stubGlobal('fetch', ...)`:
  - `coalesces missing adjacent pages into one Range request`: `read(0,3*65536)` gives 1 fetch with `Range: bytes=0-196607`.
  - `shares an in-flight page`: two concurrent `read(10,20)` give 1 fetch.
  - `serves cached pages without fetching`.
  - `aborts a read`: an aborted signal rejects with `isAbort(e)===true`. The fetch signal aborts only when every waiting read has aborted.
  - `loads a 200 answer under the cap once` (Review Focus 1): the stub ignores Range and returns 200 with 1,000 bytes. Reads at offsets 0, 300 and 900 make 1 fetch and return the right bytes.
  - `rejects a 200 answer above the cap`: `Content-Length: 67108865` gives `code==='no-range'` and calls `body.cancel()`.
  - `counts a 200 body without Content-Length and cancels past the cap`.
  - `maps fetch failures`: a TypeError gives `cors`; `type:'opaqueredirect'` and status 302 give `redirect`; 404 gives `http`; 416 gives size 0.
  - `sends redirect manual on every fetch` and `sends fetchInit only to the page origin and allowOrigins`.
  - `evicts least recently used pages past the byte limit`.
  - `reads Blob, ArrayBuffer and Uint8Array inputs` with the same `Reader` contract.
- [ ] **Step 2: Run `npx vitest run tests/formats-source.test.ts`.** Expected: FAIL, modules missing.
- [ ] **Step 3: Implement the four files.** `open` resolves a string or `URL` with `resolveUrl` from `src/genome/source.ts`. A request is one AbortController per Range fetch, aborted when its waiter count reaches 0. A 200 body under the cap fills the page cache for the whole file and marks the source as fully loaded. Fix texts follow the spec's error table; the `cors` fix names `Access-Control-Allow-Origin`, `Access-Control-Allow-Headers: Range` and `Access-Control-Expose-Headers: Content-Range, Content-Length`.
- [ ] **Step 4: Run the test file.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the paged, cached byte source for the genome browser`.

### Task 3: BGZF block cache, tabix changes, `.gzi`, FASTA and 2bit

**Files:**
- Create: `src/formats/bgzf-reader.ts`, `src/formats/gzi.ts`, `src/formats/fasta.ts`, `src/formats/twobit.ts`
- Modify: `src/genome/tabix.ts` (CSI aux, exact contig first, `SVLEN`, `chunksAt`)
- Test: `tests/formats-bgzf.test.ts`, `tests/formats-fasta.test.ts`, `tests/genome-tabix.test.ts` (extend if present, else create)

**Interfaces:**
- Consumes: Task 2 `Reader`, `Lru`, `Budget`.
- Produces:
  - `class BlockCache extends Lru<Uint8Array>` (32 MiB, key `${reader.key}:${offset}`).
  - `class BgzfReader{constructor(r:Reader,cache:BlockCache);read(start:VirtualOffset,end:VirtualOffset,o?:QueryOptions):Promise<Uint8Array>}`; it charges `budget.bytes` and sets `truncated` when it runs out.
  - `TabixIndex.chunksAt(tid:number,start:number,end:number)` beside `chunks(contig,...)`.
  - `class IndexedFasta{constructor(fa:Input,fai:Input,gzi?:Input,o?:OpenOptions);contigs():Promise<Contig[]>;seq(contig:string,start:number,end:number,o?:QueryOptions):Promise<string>}` (0-based half-open).
  - `class TwoBit{constructor(input:Input,o?:OpenOptions);contigs():Promise<Contig[]>;seq(contig:string,start:number,end:number,o?:QueryOptions):Promise<string>}`: lowercase in mask blocks, `N` in N blocks.

- [ ] **Step 1: Write the failing tests.**
  - `BgzfReader returns the same bytes as readBgzfRange` on `variants.vcf.gz`, and `a second read inflates nothing` (spy on `DecompressionStream` construction count).
  - `parseCsi accepts an empty aux field` on `reads.bam.csi`: `contigs` is `[]` and `chunksAt(0,5000,6000).length>0`.
  - `chunks prefers the exact contig name`: an index with contigs `['chr1','1']` routes `'1'` to tid 1.
  - `queryLines ends a symbolic record at SVLEN when END is absent`: the `<DUP>` record with `SVLEN=500` at POS p overlaps `[p+400,p+401)`. `<INS>` keeps a 1 bp span (plan ruling: VCF 4.4 sets END=POS for insertions, so SVLEN is the inserted length).
  - `IndexedFasta reads plain and bgzip FASTA`: `seq('chr2',99,400)` equals `expected/faidx-chr2.txt` for `ref.fa` and `ref.fa.gz`.
  - `TwoBit v0 and v1 match twoBitToFa`: `seq('chr1',1000,1300)` equals `expected/twobit-chr1.txt` for both files; `contigs()` equals the `.fai` names and lengths.
  - `TwoBit rejects counts the file cannot hold`: a copy with sequence count `0xffffffff` throws `code==='format'`.
- [ ] **Step 2: Run the three test files.** Expected: FAIL.
- [ ] **Step 3: Implement.** `tabix.ts`: `make` keeps an exact-name map and a normalized map, `chunks` tries exact first; `queryLines` filters lines by exact name when `contig` is in `index.contigs`, else by `normContig`; `parseCsi` with `laux===0` gives `format:'generic'`, `cols:[0,0,0]`, `contigs:[]`. 2bit byte order comes from the signature `0x1A412743`.
- [ ] **Step 4: Run the three files, `npx vitest run tests/genome-*.test.ts`, then `npm run build && npm run check:size`.** Expected: PASS, genome-canvas tests unchanged, `genome-worker.js` within its 12,288-byte budget. Add a CHANGELOG Unreleased line: tabix lookups try the exact contig name first, and symbolic VCF records without END end at SVLEN.
- [ ] **Step 5: Commit** `Add BGZF block cache, FASTA and 2bit readers; tabix exact names, SVLEN and empty CSI aux`.

### Task 4: BigWig and BigBed

**Files:**
- Create: `src/formats/bbi.ts`, `src/formats/bigwig.ts`, `src/formats/bigbed.ts`, `src/formats/bed.ts`
- Test: `tests/formats-bbi.test.ts`

**Interfaces:**
- Consumes: Task 2 `Reader`, `Contig`, `QueryOptions`.
- Produces:
  - `interface SignalBins{start:Int32Array;end:Int32Array;mean:Float32Array;min:Float32Array;max:Float32Array;zoom:number}` (`zoom` is the reduction level, -1 for raw data).
  - `class BigWig{constructor(input:Input,o?:OpenOptions);contigs():Promise<Contig[]>;zooms():Promise<number[]>;values(contig:string,start:number,end:number,bpPerPx:number,o?:QueryOptions):Promise<SignalBins>}`.
  - `interface BedRecord{contig:string;start:number;end:number;name?:string;score?:number;strand:1|-1|0;thick?:[number,number];color?:string;blocks?:[number,number][];extra:Record<string,string>}`.
  - `class BigBed{constructor(input:Input,o?:OpenOptions);contigs():Promise<Contig[]>;autoSql():Promise<string|undefined>;features(contig:string,start:number,end:number,o?:QueryOptions):Promise<BedRecord[]>}`.
  - `parseBedFields(f:string[],extraNames?:string[]):BedRecord` in `bed.ts` (BED3 to BED12, thick fields; `synteny/bed.ts` does not change, plan ruling).

- [ ] **Step 1: Write the failing tests.**
  - `BigWig raw values match bigWigToBedGraph`: `values('chr1',0,40000,0.5)` has `zoom===-1` and its intervals equal `expected/bigwig.bedgraph`.
  - `BigWig picks the coarsest zoom no wider than one pixel`: with zooms `[z0,z1,...]`, `bpPerPx` between `z1` and `z2` gives `zoom===z1`; below `z0` gives -1.
  - `BigBed features match bigBedToBed`, including the 2 extra autoSql fields in `extra`.
  - `parseBedFields reads BED3 and BED12 with thick fields`.
  - `bbi rejects an R-tree that points at itself` and `a tree deeper than 64` with `code==='format'`.
  - `bbi detects byte order from the magic` on a header built with swapped bytes.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** from Kent et al. 2010 and its supplementary tables. When `uncompressBufSize>0`, data and zoom blocks are zlib streams (RFC 1950): inflate them with `DecompressionStream('deflate')`. `inflate` in `src/genome/bgzf.ts` returns non-gzip bytes unchanged, so it does not apply. Node counts are checked against file size before allocation.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add BigWig and BigBed readers`.

### Task 5: BAI and BAM (Fable 5.2)

**Files:**
- Create: `src/formats/bai.ts`, `src/formats/bam.ts`
- Test: `tests/formats-bam.test.ts`

**Interfaces:**
- Consumes: Task 3 `BgzfReader`, `TabixIndex.chunksAt`, `readIndex`.
- Produces:
  - `parseBai(b:Uint8Array):{refs:number;chunksAt(tid:number,start:number,end:number):{start:VirtualOffset;end:VirtualOffset}[]}`.
  - `interface ReadBatch{n:number;start:Int32Array;end:Int32Array;flag:Uint16Array;mapq:Uint8Array;cigarOff:Uint32Array;cigar:Uint32Array;seqOff:Uint32Array;seq:Uint8Array;nameOff:Uint32Array;names:Uint8Array;mateRef:Int32Array;matePos:Int32Array;tlen:Int32Array;tagOff:Uint32Array;tags:Uint8Array;truncated:boolean}`. `seq` holds ASCII bases; `cigar` holds `len<<4|op`; offsets have `n+1` entries.
  - `class BamFile{constructor(bam:Input,index:Input,o?:OpenOptions);header():Promise<{text:string;refs:Contig[]}>;read(contig:string,start:number,end:number,o?:QueryOptions):Promise<ReadBatch>;tagsText(b:ReadBatch,i:number):string[]}`. The index is BAI or CSI by magic.

- [ ] **Step 1: Write the failing tests.**
  - `header refs match samtools view -H` (`@SQ` names and lengths).
  - `reads match samtools view` with BAI and with CSI: for `read('chr1',5000,6000)`, the rows QNAME, FLAG, RNAME, POS, MAPQ, CIGAR, RNEXT, PNEXT, TLEN, SEQ equal `expected/reads.chr1_5001-6000.txt`.
  - `rejects a record above 16 MiB` and `rejects more than 1,000,000 CIGAR ops` with `code==='format'` and the byte offset in the message.
  - `stops at the record budget`: `budget.records=10` gives `n===10` and `truncated===true`.
  - `tagsText gives tags as text` (`NM:i:2`, `MD:Z:...`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** from SAMv1 sections 4.1 to 4.2. Records stream across BGZF block boundaries; arrays grow by doubling and are trimmed at the end.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add BAM and BAI readers`.

### Task 6: Tabix text readers, VCF and GFF

**Files:**
- Create: `src/formats/tabix-file.ts`, `src/formats/vcf.ts`, `src/formats/gff.ts`, `src/formats/bedgraph.ts`
- Test: `tests/formats-text.test.ts`

**Interfaces:**
- Consumes: Task 2 caps, Task 3 `BgzfReader`, Task 4 `parseBedFields`, `SignalBins`.
- Produces:
  - `class TabixFile{constructor(data:Input,index?:Input,o?:OpenOptions);contigs():Promise<string[]>;meta():Promise<string[]>;lines(contig:string,start:number,end:number,o?:QueryOptions):Promise<string[]>}`. Without an index it loads the whole file (plain or gzip) up to 64 MiB decompressed, else throws `too-large`.
  - `type VariantClass='snv'|'mnv'|'ins'|'del'|'sv'|'bnd'`.
  - `interface VcfRecord{contig:string;pos:number;id:string;ref:string;alt:string[];qual:number|null;filter:string;info:Record<string,string|true>;start:number;end:number;cls:VariantClass;mate?:{contig:string;pos:number};samples:string}`.
  - `class VcfReader{constructor(data:Input,index?:Input,o?:OpenOptions);header():Promise<{contigs:{name:string;length?:number}[];info:Map<string,{number:string;type:string;description:string}>;samples:string[]}>;records(contig:string,start:number,end:number,o?:QueryOptions):Promise<VcfRecord[]>}`.
  - `interface Feature{id:string;contig:string;start:number;end:number;strand:1|-1|0;type:string;name:string;attrs:Record<string,string>;parts:[number,number][];children:Feature[]}`.
  - `class GffReader{constructor(data:Input,index?:Input,o?:OpenOptions&{format?:'gff3'|'gtf'});features(contig:string,start:number,end:number,o?:QueryOptions):Promise<Feature[]>}`.
  - `parseBedGraph(lines:string[]):SignalBins` and `bedRecords(lines:string[]):BedRecord[]`.

- [ ] **Step 1: Write the failing tests.**
  - `TabixFile lines match tabix` for VCF, GFF3, BED and bedGraph regions in `expected/`.
  - `loads unindexed plain and gzip files whole` and `rejects a file above 64 MiB decompressed with too-large`; the fix names `bgzip` and `tabix -p`.
  - `reads CRLF files like LF files` (Review Focus 5): `crlf.bed`, `crlf.gff3`, `crlf.vcf` and their gzip copies give records deep-equal to the LF versions.
  - `rejects a line above 16 MiB with its line number` (`code==='format'`).
  - `VcfReader matches bcftools query` for CHROM, POS, REF, ALT, QUAL, FILTER, INFO/END.
  - `classes variants`: `A>G` snv, `AC>GT` mnv, `A>AT` ins, `AT>A` del, `<DEL>` sv, `N[chr2:3000[` bnd with `mate` `{contig:'chr2',pos:3000}`; a multi-allelic record takes the class of its first ALT.
  - `spans symbolic records by END, then SVLEN`.
  - `header reads INFO descriptions`.
  - `GffReader builds three levels`, `places an exon with two parents under both`, `joins split CDS lines into one feature with 3 parts`, `breaks a Parent cycle without throwing`.
  - `GTF groups by transcript_id, then builds genes by gene_id`.
- [ ] **Step 2: Run.** Expected: FAIL.
- Plan rulings from Task 6 review: `TabixOptions` adds `format?:'vcf'|'bed'|'gff'`; `vcfSpan` and `VcfHeader` are exported; a contig missing from the file throws `contig`; `END` applies to any VCF record, not only symbolic ones; Task 7 exports `VariantClass` from `src/formats.ts` (knip flags it until then).
- [ ] **Step 3: Implement.** Spans: `start=POS-1`, `end=POS-1+len(REF)`, symbolic ALT uses `END`, then `|SVLEN|+POS` for DEL, DUP, INV and CNV.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add tabix text, VCF, GFF3, GTF and bedGraph readers`.

### Task 7: The `./formats` entry and the fuzz test

**Files:**
- Create: `src/formats.ts`
- Test: `tests/formats-node.test.ts` (`// @vitest-environment node`), `tests/formats-fuzz.test.ts`

**Interfaces:**
- Produces: `src/formats.ts` exports `BamFile`, `BigWig`, `BigBed`, `TwoBit`, `IndexedFasta`, `TabixFile`, `VcfReader`, `GffReader`, `BrowserTrackError` and their record types.

- [ ] **Step 1: Write the failing tests.**
  - `opens fixtures through fs.openAsBlob in Node`: each of the 8 classes reads one region and matches its `expected/` file.
  - `fuzz: every mutated fixture settles in 1 s and fails only with BrowserTrackError`: for each binary fixture and index, 200 seeded mutations (byte flips, truncation at a random offset, 4-byte counts set to `0xffffffff`). Each read either resolves or rejects with `instanceof BrowserTrackError`. A `RangeError` or a hang fails the test.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `src/formats.ts`.** Fix every reader the fuzz test breaks by checking bounds before allocation.
- [ ] **Step 4: Run both files, `npm run check` and `npm run test:coverage`.** Expected: PASS, floors 90/85/90/95 met.
- [ ] **Step 5: Commit** `Add the formats entry and the reader fuzz test`.

### Task 8: Config, inference, assembly and locus

**Files:**
- Create: `src/browser/types.ts`, `src/browser/config.ts`, `src/browser/assembly.ts`, `src/browser/locus.ts`
- Test: `tests/browser-config.test.ts`

**Interfaces:**
- Consumes: Task 2 `Input`; reader classes only through `ContigSource` (below), so this task does not wait for Tasks 3 to 6.
- Produces:
  - `type TrackType='sequence'|'feature'|'variant'|'signal'|'alignment'`; `type Format='bam'|'vcf'|'gff3'|'gtf'|'bed'|'bedgraph'|'bigbed'|'bigwig'|'fasta'|'twobit'`.
  - `interface TrackConfig{url?:string;file?:File;text?:string;index?:string|File;gzi?:string|File;type?:TrackType;format?:Format;name?:string;id?:string;color?:string;height?:number;visible?:boolean;mode?:'expanded'|'collapsed'|'density';visibilityWindow?:number;summary?:'mean'|'max'|'min';style?:'bars'|'line'|'points';min?:number;max?:number;hideSecondary?:boolean;hideSupplementary?:boolean;minMapq?:number;colorBy?:'strand'|'mapq';sortBy?:'base'|'strand'|'mapq';softClips?:boolean}`; `type TrackInput=string|TrackConfig`.
  - `interface AssemblyConfig{name?:string;sequence?:string|File|TrackConfig;chromSizes?:string;aliases?:string|Record<string,string[]>}`.
  - `interface BrowserConfig{assembly?:AssemblyConfig;tracks?:TrackInput[];locus?:string;hash?:boolean;worker?:boolean|WorkerSource;fetchInit?:RequestInit;allowOrigins?:string[];state?:BrowserState}`.
  - `interface ResolvedTrack{id:string;type:TrackType;format:Format;name:string;data:Input;index?:Input;gzi?:Input;indexTried:string[];options:TrackConfig}`.
  - `fnv8(s:string):string`; `resolveTracks(tracks:TrackInput[]):ResolvedTrack[]`; `pairFiles(files:File[]):TrackConfig[]`; `indexCandidates(url:string,format:Format):string[]`.
  - `interface ContigSource{contigs():Promise<Contig[]>}`; `class Assembly{static load(c:AssemblyConfig|undefined,tracks:ContigSource[]):Promise<Assembly>;contigs:Contig[];canonical(fileName:string):string|undefined;fileName(track:string,canonical:string):string|undefined;bind(track:string,fileContigs:string[]):void}`.
  - `interface TrackState{id:string;visible:boolean;height:number;mode?:string;[option:string]:unknown}`; `interface BrowserState{v:1;locus:string;tracks:TrackState[]}`. `WorkerSource` comes from `src/types.ts`.
  - `type Locus={contig:string;start:number;end:number}` (1-based inclusive); `parseLocus(text:string,a:Assembly,names?:(q:string)=>Locus|undefined):Locus|undefined`; `formatLocus(l:Locus):string`.

- [ ] **Step 1: Write the failing tests.**
  - `infers type, format and index candidates for every suffix row in the spec`: e.g. `a.bam` gives `['a.bam.bai','a.bai','a.bam.csi']`; `v.vcf.bgz` gives `['v.vcf.bgz.tbi','v.vcf.bgz.csi']`; `r.fa.gz` gives `.fai` and `.gzi`; `.bw`, `.bb`, `.2bit` give none; suffixes match case-insensitively.
  - `keeps the query string on derived index URLs` (Review Focus 2): `https://h/a.bam?sig=1` gives `https://h/a.bam.bai?sig=1` first.
  - `hashes the URL without its query`: IDs for `a.bam?sig=1` and `a.bam?sig=2` are equal and match `/^[0-9a-f]{8}$/`; `fnv8('a')==='e40c292c'`; a File hashes `${name}:${size}`; a repeated ID gets `-2`.
  - `explicit type, format, index and id override inference`.
  - `resolves a relative string against the page URL` (`'data/a.bam'` becomes `new URL('data/a.bam',location.href).href`).
  - `pairs dropped files with their indexes in any order`: `[c.bai, a.bam.bai, b.vcf.gz.tbi, a.bam, c.bam, b.vcf.gz]` gives 3 tracks with indexes set.
  - `maps contig names exact first, then aliases, then normContig`: assembly `chr1,chr2,chrM`; file names `1`, `2`, `MT` map; an alias file maps `chrM` to `M`.
  - `builds the contig list without an assembly from the first track with lengths`, and `reads a chromSizes file when there is no sequence`.
  - `parses every locus form`: `chr1:100-200` gives 100 to 200; `chr1:1,000-2,000`; `chr1:1.5M-1.6M` gives 1,500,000 to 1,600,000; `chr1:12345` gives 12,295 to 12,394; `chr1` gives the whole contig; `1:100-200` resolves through aliases; a loaded feature name resolves through `names`.
  - `clamps loci at contig edges` (Review Focus 4): `chr1:10` gives 1 to 100; `chr1:0-50` gives 1 to 50; an end past the contig clamps to its length; `chr1:<length>` gives `length-99` to `length`; start after end swaps.
  - `formats a locus with thousands separators`: `chr17:43,044,295-43,125,483`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add genome browser config inference, assembly and locus parsing`.

### Task 9: Track data (Fable 5.2)

**Files:**
- Create: `src/browser/data/types.ts`, `src/browser/data/alignment.ts`, `src/browser/data/features.ts`, `src/browser/data/variants.ts`, `src/browser/data/signal.ts`
- Test: `tests/browser-data.test.ts`

**Interfaces:**
- Consumes: Task 5 `ReadBatch`, Task 6 `Feature`, `VcfRecord`, Task 4 `SignalBins`, `BedRecord`.
- Produces:
  - `interface ReadFilter{hideSecondary:boolean;hideSupplementary:boolean;minMapq:number}`; `keepReads(b:ReadBatch,f:ReadFilter):Uint32Array` (always drops 0x4, 0x200, 0x400).
  - `interface Coverage{start:number;depth:Uint32Array;counts:Uint32Array;allele:Uint8Array}` (`counts` is 4 per position for A, C, G, T; `allele` holds the base code 1 to 4 when the non-reference fraction is 0.2 or more, else 0).
  - `coverage(b:ReadBatch,keep:Uint32Array,start:number,end:number,ref?:string):Coverage`.
  - `downsample(b:ReadBatch,keep:Uint32Array,bucket=100,max=100):Uint32Array` (stable by FNV of the read name).
  - `interface ReadLayout{idx:Uint32Array;row:Int32Array;rows:number;mm:{read:Uint32Array;pos:Int32Array;base:Uint8Array};ins:{read:Uint32Array;pos:Int32Array;len:Int32Array};del:{read:Uint32Array;pos:Int32Array;len:Int32Array};clip:{read:Uint32Array;pos:Int32Array;len:Int32Array};skip?:{read:Uint32Array;pos:Int32Array;len:Int32Array}}` (`skip` holds CIGAR N operations; `layoutReads` always sets it; the `read` arrays index `idx`).
  - `layoutReads(b:ReadBatch,idx:Uint32Array,ref:string|undefined,refStart:number,sort?:{by:'base'|'strand'|'mapq';at:number}):ReadLayout`.
  - `rowFit(rows:number,avail:number):{px:10|4|1;hidden:number}`.
  - `layoutFeatures(f:Feature[]|BedRecord[],cache:Map<string,number>,mode:'expanded'|'collapsed'):Int32Array` (cache key: `Feature.id`, or `${contig}:${start}:${end}:${name??''}` for a `BedRecord`; a list of more than 5,000 features returns row 0 for all and leaves the cache alone); `density(starts:Int32Array,ends:Int32Array,start:number,end:number,bins:number):Float32Array`; `chooseMode(count:number,rows:number,fitRows:number,mode:string):'expanded'|'collapsed'|'density'`.
  - `variantArrays(r:VcfRecord[]):{start:Int32Array;end:Int32Array;cls:Uint8Array}`.
  - `summarize(s:SignalBins,start:number,end:number,width:number,how:'mean'|'max'|'min'):Float32Array` (NaN where no data).
  - In `src/browser/data/types.ts`: `type TrackData=AlignmentData|FeatureData|VariantData|SignalData|SequenceData`, each with `{type;start;end;truncated:boolean}` plus the arrays above; `AlignmentData` carries `cov:Coverage`, `layout:ReadLayout`, `batch:ReadBatch`; `SequenceData` carries `seq:string`.

- [ ] **Step 1: Write the failing tests.**
  - `coverage equals samtools depth -a -g SECONDARY` at every position of `chr1:5001-6000` on `reads.bam`, and over the amplicon on `amp.bam`.
  - `default filter drops 0x4, 0x200 and 0x400 and keeps 0x100 and 0x800`; the three options work.
  - `allele colors at fraction 0.2 and not at 0.19` on a hand-built batch.
  - `downsample keeps at most 100 reads starting in each 100 bp bucket`, `keeps the same reads for overlapping windows`, and `coverage counts reads before downsampling`.
  - `rows never overlap`; `sort by base at the center puts A, C, G, T rows in that order`; strand puts forward first; MAPQ sorts descending.
  - `rowFit`: `rowFit(10,200)` gives `{px:10,hidden:0}`; `rowFit(40,200)` gives `{px:4,hidden:0}`; `rowFit(150,200)` gives `{px:1,hidden:0}`; `rowFit(300,200)` gives `{px:1,hidden:100}`.
  - `mismatches, insertions, deletions and soft clips land at reference positions` for a hand-built read `5S10M2I10M3D10M`.
  - `features keep their rows across windows` through the cache; `collapsed uses one row`; `density applies above 5,000 features or when rows exceed the fit`.
  - `summarize gives mean, max and min per pixel, with negative values`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Coverage counts CIGAR M, = and X only; both mates count; N, D, I and S add nothing.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add genome browser track data: coverage, downsampling, read and feature layout, signal summaries`.

### Task 10: Worker host and client (Fable 5.2)

**Files:**
- Create: `src/browser/host.ts`, `src/browser/worker-client.ts`, `src/browser-worker.js`, `src/browser/browser-worker.js` (Vite shim, as `src/genome/genome-worker.js`)
- Test: `tests/browser-worker.test.ts`

**Interfaces:**
- Consumes: Tasks 3 to 9, including Task 9 `TrackData`.
- Produces:
  - `interface FetchJob{track:string;contig:string;start:number;end:number;bpPerPx:number;options:TrackConfig;center?:number}` (0-based half-open, already padded; `center` is the position alignment rows sort at, the middle of the padded window when absent).
  - `interface TrackInfo{contigs:string[];lengths?:Contig[]}` (the result of `open`) and `interface DetailItem{start:number;end:number;key:string;contig?:string}` (the argument of `detail`; without `contig`, `detail` reads the contig of the track's last delivered fetch).
  - `class TrackHost{open(t:ResolvedTrack,policy:FetchPolicy):Promise<{contigs:string[];lengths?:Contig[]}>;fetch(j:FetchJob,signal:AbortSignal):Promise<TrackData>;detail(track:string,item:{start:number;end:number;key:string},signal:AbortSignal):Promise<Record<string,unknown>>;close(track:string):void}`.
  - `class BrowserWorker{constructor(source?:WorkerSource,enabled?:boolean,policy?:FetchPolicy);open(t:ResolvedTrack):Promise<{contigs:string[];lengths?:Contig[]}>;fetch(j:FetchJob):Promise<TrackData>;detail(track:string,item:{start:number;end:number;key:string}):Promise<Record<string,unknown>>;cancel(track:string):void;close(track:string):void;destroy():void}`. `close` cancels the track's jobs and frees its reader.
  - `spawnBrowserWorker(source?:WorkerSource):Worker` (factory, URL, inlined `__MSA_BROWSER_WORKER__`, sibling `browser-worker.js`, in that order).
  - `padWindow(start:number,end:number,length:number):[number,number]`; `needsFetch(have:{start:number;end:number;bpPerPx:number;density?:boolean}|undefined,view:{start:number;end:number;bpPerPx:number},type:TrackType):boolean` (the 2x rule applies to signal, and to feature and variant tracks when `have.density` is true, which the caller sets when the track is drawn as density).
  - `transferList(v:unknown):ArrayBuffer[]` (the worker's transfer list) and the detail keys `featureKey(f:Feature|BedRecord):string`, `variantKey(v:VcfRecord):string`, `readKey(b:ReadBatch,i:number):string`.

- [ ] **Step 1: Write the failing tests** (`worker:false` path; Playwright covers the real worker).
  - `a new fetch for a track aborts the previous one`: the first promise rejects with `isAbort`, and the host's signal for it is aborted.
  - `an older result never resolves after a newer one` (Review Focus 3): the first job's reads resolve after the second's; only the second result is delivered.
  - `jobs for different tracks run concurrently`.
  - `padWindow adds one window width on each side and clamps to the contig` (Review Focus 4): `padWindow(0,1000,1500)` gives `[0,1500]`.
  - `needsFetch` is false inside the fetched range at the same scale, true past its edge, and true for signal and density when `bpPerPx` changes by more than 2x.
  - `results list their typed array buffers for transfer`.
  - `an empty region draws as empty data`: a region with no records gives `n===0` and no error.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** One `PageCache` and one `BlockCache` per host. A job ID plus a per-track generation drops late replies.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser worker host and client`.

### Task 11: Painter and track drawing

**Files:**
- Create: `src/browser/painter.ts`, `src/browser/draw/{ruler,sequence,feature,variant,signal,alignment}.ts`, `src/browser/colors.ts`
- Test: `tests/browser-draw.test.ts`

**Interfaces:**
- Consumes: Task 9 `TrackData`, `ticks`, `tickLabel`, `tickStep` from `src/synteny/axis.ts`.
- Produces:
  - `interface Painter{rect(x:number,y:number,w:number,h:number,fill:string,alpha?:number):void;line(x1:number,y1:number,x2:number,y2:number,stroke:string,width?:number,dash?:number[]):void;path(pts:number[],stroke:string|null,fill:string|null,alpha?:number,width?:number):void;text(s:string,x:number,y:number,o:{fill:string;font?:string;align?:CanvasTextAlign}):void;clip(x:number,y:number,w:number,h:number,fn:()=>void):void}`.
  - `class CanvasPainter implements Painter{constructor(ctx:CanvasRenderingContext2D)}`; `class SvgPainter implements Painter{constructor(w:number,h:number);group(x:number,y:number,fn:()=>void):void;toString():string}`.
  - `interface ViewWindow{contig:string;start:number;end:number;width:number}` (0-based half-open, CSS pixels).
  - `drawTrack(p:Painter,d:TrackData,v:ViewWindow,h:number,o:TrackConfig&{selected?:string},c:Colors):{hidden:number;hits:Hit[];legend:LegendKey[]}` with `interface Hit{x:number;y:number;w:number;h:number;key:string}` for click lookup and `type LegendKey='cds'|'utr'|'density'|'fwd'|'rev'|'bases'|'mismatch'|'insertion'|'deletion'|'softclip'|'signal-pos'|'signal-neg'|'snv'|'mnv'|'ins'|'del'|'sv'|'bnd'`; `drawRuler(p:Painter,v:ViewWindow,h:number,c:Colors,o?:{contigLength:number;selected?:[number,number]}):void` (`h` is 44: overview 20 px, ruler 24 px); `drawGlyph(p:Painter,key:LegendKey,x:number,y:number,c:Colors):void` for the footer legend.
  - `interface Colors{ink:string;muted:string;bg:string;panel:string;line:string;lineStrong:string;controlLine:string;accent:string;accentSoft:string;warn:string;base:Record<'A'|'C'|'G'|'T'|'N',string>;strand:{fwd:string;rev:string;fwdEdge:string;revEdge:string};coverage:string;allele:string;mismatch:string;insertion:string;deletion:string;softclip:string;signal:{pos:string;neg:string};variant:Record<'snv'|'mnv'|'ins'|'del'|'sv'|'bnd',string>;gene:string;cds:string;utr:string;selection:string;highlight:string;font:string;mono:string}`; `readColors(el:HTMLElement):Colors` reads each field from its `--ak-*` token (table in UI spec section 5) and falls back to `LIGHT:Colors`, the light values, when a property is empty.

- [ ] **Step 1: Write the failing tests** (jsdom, a recording `ctx` stub as in `tests/genome-viewer.test.ts`).
  - `SvgPainter escapes text` (`<b>&"` becomes `&lt;b&gt;&amp;&quot;`).
  - `canvas and SVG draws issue the same primitives` for each track type.
  - `sequence shows letters at 7 px per base, blocks at 0.5, nothing at 0.4`, a reverse complement row, and lowercase soft-mask.
  - `BED12 draws blocks with thick parts taller than thin parts`.
  - `signal draws a zero line when min < 0 and writes the scale range at the top left`.
  - `alignment draws a mismatch as a tile in c.base[b] with a 9px letter in c.bg at 7 px per base and above`, `as a tick in c.base[b] from 1 to 7 px per base`, and `under 1 px per base uses c.base[b] for a pixel with one mismatch base and c.mismatch for a pixel with 2 or more`.
  - `draws a deletion as a 2 px line in c.deletion with the length when the gap is 12 px or wider`, `draws an insertion in c.insertion`, `returns hidden: N for rows beyond the height` (the view shows `+N rows hidden` as DOM; `SvgPainter` output holds the same text).
  - `coverage draws a fill in c.coverage at alpha 0.3 and a 1.25 px top line`; `a position at non-reference fraction 0.2 or more stacks bars in base colors` and one at 0.19 does not.
  - `signal draws bars, line and points`, `autoscales to the visible maximum`, and `uses fixed min and max when set`.
  - `reads color by strand by default`: bodies fill `c.strand.fwd` or `c.strand.rev`; a read 12 px or longer draws its 3' end in `c.strand.fwdEdge` or `c.strand.revEdge` (2 px cap at 4 px rows, 5 px point at 10 px rows); 10 px rows add a 1.5 px line along the bottom in the edge color; a read under 12 px draws no end, so its body tint is the only strand cue.
  - `reads color by MAPQ on request`: MAPQ 20 or more fills `c.strand.fwd`; 1 to 19 fills `c.bg` with a 1 px outline in `c.strand.fwdEdge`; 0 fills `c.bg` with a 1 px outline in `c.softclip`.
  - `soft clips stay hidden unless softClips is true`, then draw in `c.softclip`.
  - `variants color by class only`: 6 records of classes snv, mnv, ins, del, sv and bnd use `c.variant.snv` to `c.variant.bnd` and no other variant color, whatever FILTER and INFO hold.
  - `each variant class draws its own glyph`: snv 1 rect 3 by 14; mnv 2 rects; ins 1 filled path and 1 rect; del 3 rects, 11 px wide at least; sv 1 rect at alpha 0.2 and 1 stroked path of width 1.5, with the text `DEL 1.8 kb` when 70 px or wider; bnd 1 stroked path of width 2.
  - `feature density draws a fill in c.gene at alpha 0.34 and a 1.5 px line`; `CDS is 11 px high in c.cds and UTR 5 px high in c.utr`; `the selected feature gets a 1.5 px outline in c.selection over c.accentSoft`.
  - `ruler labels use tickLabel` (`43.05 Mb`), in `11px` `c.font` and `c.muted`; `major ticks use c.controlLine and minor ticks c.lineStrong`.
  - `the overview draws the contig bar, the lens and 2 lens lines to the ruler ends`; a 24 kb window on a 5 Mb contig gives a lens 7 px wide (the minimum).
  - `drawTrack returns the legend keys it drew`: an alignment window with a mismatch, an insertion and a deletion at 10 px rows returns `['fwd','rev','bases','insertion','deletion']`; a feature track in density mode returns `['density']`.
  - `readColors falls back to the light values` (`base.A==='#098474'` in jsdom) and `reads a host override` (`el.style.setProperty('--ak-base-a','#123456')` gives `base.A==='#123456'`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser painter and track drawing`.

### Task 12: View, navigation and runtime API (Fable 5.2)

**Files:**
- Create: `src/browser/browser.ts` (`GenomeBrowser`, `createBrowser`), `src/browser/nav.ts`, `src/browser/track-view.ts`, `src/genome-browser.ts` (entry)
- Create: `src/browser/style.css` (the Tailwind input, copied from UI spec section 2), `src/browser/dom.ts`, `src/browser/toolbar.ts`, `src/browser/footer.ts`
- Modify: `package.json` (`devDependencies` `tailwindcss` and `@tailwindcss/cli` at `4.3.5`; script `build:browser-css`: `tailwindcss -i src/browser/style.css -o examples/browser/style.gen.css --minify`; append ` && npm run build:browser-css` to the existing `predev`, `prebuild:demo` and `pretest:browser` scripts, and keep what they run now: `npm run build:guide`, `npm run build:guide` and `npm run build`), `.gitignore` (`examples/browser/style.gen.css`)
- Test: `tests/browser-view.test.ts`

**Interfaces:**
- Consumes: Tasks 8, 10, 11.
- Produces:
  - `createBrowser(el:HTMLElement,config:BrowserConfig):Promise<GenomeBrowser>`: resolves after the contig list loads; rejects with `code==='contig'` when no assembly and no track gives lengths.
  - `class GenomeBrowser{addTrack(t:TrackInput):Promise<string>;removeTrack(id:string):void;setLocus(l:string|Locus):void;getLocus():Locus;getState():BrowserState;setState(s:BrowserState):void;exportSession():BrowserConfig;exportSvg():string;exportPng(o?:{ratio?:number}):Promise<Blob>;on<K extends keyof BrowserEvents>(type:K,fn:(v:BrowserEvents[K])=>void):()=>void;destroy():void}`.
  - `interface BrowserEvents{locus:Locus;select:{trackId:string;item:Record<string,unknown>};error:BrowserTrackError;state:BrowserState}`.
  - `BrowserConfig` gains `theme?:'auto'|'light'|'dark'` (default `'auto'`). It is not part of `BrowserState` or the hash.
  - `h(tag:string,cls:string,attrs?:Record<string,string|number|boolean|undefined>,...kids:(Node|string)[]):HTMLElement` and `icon(name:IconName,size?:number):SVGSVGElement` in `src/browser/dom.ts`. String children become text nodes.
  - Task 14 fills `getState`, `setState`, `exportSession`, `exportSvg` and `exportPng`; this task stubs them to throw `Error('not implemented')`.

- [ ] **Step 1: Write the failing tests** (jsdom, `worker:false`, fixtures served by a `fetch` stub that honours Range).
  - `resolves after contigs load` and `rejects without any contig lengths`.
  - `the locus box moves the view and emits locus`.
  - `drag pans by dx times bases per pixel`; `Left and Right pan by 10% of the width`; `+ and - zoom 2x`; `double-click zooms 2x at the point`; `Ctrl or Cmd plus wheel zooms`; `horizontal wheel pans`; `a plain vertical wheel is not prevented` (`event.defaultPrevented===false`); `drag on the ruler zooms to the region`.
  - `zoom stops at 20 px per base and at the whole contig`.
  - `a missing index shows no-index in place with the URLs tried and the command`, and `on('error')` gets the same object. The row is `[role=alert]` with the title `No index found`, `.ak-chip[data-tone=danger]` with the text `no-index`, the fix line `Create one next to the file:`, `.ak-cmd code` with the text `samtools index 'a.bam'`, a `Copy command` button that calls `navigator.clipboard.writeText("samtools index 'a.bam'")`, and `Retry`, which fetches again. The sub line reads `BAM, not loaded`.
  - `each error code has its title`: `Request blocked`, `Byte ranges are off`, `Redirect not followed`, `No index found`, `File too large to load whole`, `No contig named <name>`, `Cannot read <file>`, `Request failed`.
  - `commands quote and never guess`: the no-range and http commands are `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` and hold no `-I`; a URL with `&` and `'` comes out inside single quotes with `'\''`; the contig command is `assembly: { aliases: { chr17: ['<contig name in calls.vcf.gz>'] } }` and holds none of the file's contig names; the too-large command for `a.gff3` starts with `(grep '^#' 'a.gff3';` and for `a.vcf` with `bcftools sort`.
  - `a track with no matching contig shows the file's first 5 contig names`.
  - `addTrack returns the id and removeTrack drops it`.
  - `a truncated result shows the truncation note in the track` (budget of 10 records): `.ak-chip[data-tone=warn]` with the text `truncated`, the text `10 records drawn.` and a `Zoom in` button.
  - `a loading track keeps its height`: `.ak-body` keeps `--h`, holds `[role=progressbar]` with `aria-valuenow` from bytes read, and the sub line reads `Loading 1.4 of 3.1 MiB`.
  - `an empty window shows No features in <locus>`.
  - `views wider than the visibility window show the zoom message`: `Zoom in to see reads` with the button `Zoom to 30 kb`, which sets a 30,000 bp window at the center; `Zoom in to see variants` with `Load anyway`, which fetches.
  - `tracks are focusable and labelled`: each `.ak-track` has `role="group"`, `tabindex="0"` and `aria-label="<name> track"`; a track in error has `aria-label="<name> track, error <code>"`.
  - `the root carries data-theme and data-pointer`: `config.theme:'dark'` gives `data-theme="dark"`; the Theme button cycles `auto`, `light`, `dark`; a `pointerdown` with `pointerType:'touch'` sets `data-pointer="coarse"` and one with `'mouse'` sets `"fine"`.
  - `the toolbar holds 9 labelled controls`: `Locus or feature name`, `Zoom out`, `Zoom in`, `Tracks`, `Export`, `Share`, `Theme: auto`, `Keyboard shortcuts`, and `More: export, share, theme, shortcuts`, which opens a menu with those 4 items. The span chip reads `24 kb` for 24,000 bp, `80 bp` for 80 and `5 Mb` for 5,000,000.
  - `/ focuses the locus field`, `? opens the shortcuts sheet`, `Esc closes the top panel and returns focus to its opener`; single keys do nothing while a text field has focus.
  - `the pointer line follows pointermove`: `.ak-cursor` gets `--ak-at` equal to x divided by the data width, the readout holds the 1-based position, and both are removed on `pointerleave` and when `data-pointer="coarse"`.
  - `the center line is one base wide at 7 px per base or more` (`data-col`, `--ak-cols` equal to the bases in view), and the ruler tag reads `1,212,441, sorted by base` when an alignment track sorts by base.
  - `the footer lists the legend keys drawTrack returned, in track order, then the scale`: `27.6 bp/px` at 24,000 bp over 870 px, `15.1 px/bp` at 80 bp over 1,208 px.
  - `no class is assembled`: every `gb:` token in `src/browser/*.ts` sits inside one string literal (regex over the source).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** One canvas per track through `prepareCanvas`. Drawing runs in `requestAnimationFrame`; a pan redraws from held data and calls `needsFetch` with `density` true when the track is drawn as density. Each `FetchJob` sets `center` to the view center. `removeTrack` calls `BrowserWorker.close`. The assembly sequence opens as a track through the worker, so alignment tracks get reference bases. DOM is built with `h()` and the classes of UI spec section 4: root `div.ak-browser`, toolbar, ruler head, one `.ak-track` (`.ak-label`, `.ak-body`, `.ak-edge`) per track, `.ak-center`, `.ak-cursor`, footer. The center line, pointer line, messages, pills and error rows are DOM over the canvas. `readColors` runs at mount and on each theme change, then every track redraws.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser view, navigation and runtime API`.

### Task 13: Track menu, selector, local files and detail panel

**Files:**
- Create: `src/browser/menu.ts`, `src/browser/selector.ts`, `src/browser/detail.ts`
- Modify: `src/browser/browser.ts`
- Test: `tests/browser-ui.test.ts`

**Interfaces:**
- Consumes: Task 12 `GenomeBrowser`, `h` and `icon`, Task 10 `BrowserWorker.detail` (pass `DetailItem.contig`, the file's name for the contig the item was drawn on, and build `key` with `featureKey`, `variantKey` or `readKey`), Task 11 `drawTrack` (the glyph in the detail header). Menus use segmented controls (`.ak-seg`), so `ThemedSelects` is not used.
- Produces: no new public API. Menu changes go through the track options and emit `state`.

- [ ] **Step 1: Write the failing tests.**
  - `the menu sets height, display mode, color, sort and filters, and removes the track`; each change emits `state`. The menu is `[role=dialog]` without `aria-modal`, named `<name> track menu`, with the heading `<name>` and `<file name>, <index type>`. It holds no `[role=menu]`, `[role=menuitem]` or `[role=menuitemcheckbox]`, and its opener has `aria-haspopup=dialog`.
  - `the alignment menu holds`: Height (minus, field, plus; step 10, range 24 to 1,000); `Display` (`Coverage and reads` sets `mode:'expanded'`, `Coverage only` sets `mode:'density'`); `Color by` (`Strand`, `MAPQ`); `Sort at center` (`None`, `Base`, `Strand`, `MAPQ`; `None` deletes `sortBy`); `Hide secondary reads`, `Hide supplementary reads`, `Show soft clips` as `button[role=checkbox][aria-checked]` whose `.ak-check` child has no `aria-checked`; `Minimum MAPQ`; `Move up`, `Move down`, `Remove track`.
  - `the feature menu holds` Height, `Display` (`Expanded`, `Collapsed`, `Density`) and the 3 last items; `the signal menu holds` Height, `Summary` (`Mean`, `Max`, `Min`), `Style` (`Bars`, `Line`, `Points`), `Scale` (`Auto`, `Fixed`), 2 range fields shown only for `Fixed` (`Auto` deletes `min` and `max`), and the 3 last items; `variant and sequence menus hold` Height and the 3 last items.
  - `segmented controls are radiogroups`: `[role=radiogroup]` with `[role=radio][aria-checked]`; Right and Left move focus and select.
  - `opening a menu focuses its first control`, `Tab moves through its controls`, `Esc closes it and focuses the menu button`, and `Enter on the menu button opens it`.
  - `the keyboard reaches the detail panel`: on a focused track `]` makes the item nearest the center line current, `]` and `[` step through the items in view and stop at the ends, `.ak-sr[aria-live=polite]` reads `SYN4-201, mRNA, synth1:1,206,501-1,221,000, item 1 of 4`, and Enter opens the detail panel for that item and moves focus into it.
  - `dragging the bottom edge resizes`: `.ak-edge[role=separator]` shows a tag with the text `150 px` while dragged, and the height stays within 24 and 1,000.
  - `dragging the label and Alt+Up or Alt+Down reorder`: the dragged track has `data-drag`, `opacity:1` and `--ak-dy`, one `.ak-dropline` sits at the landing gap, and both go on drop.
  - `the selector shows and hides tracks, adds a track by URL and adds local files`, pairing indexes through `pairFiles`. Each row is a `[role=checkbox]` named `Show <name>`, the name, and the format with its index type (`BAM, BAI`, `BAM, CSI`, `VCF, tabix`, `GFF3, tabix`, `BigWig`, `2bit`). The header counts `5 of 6 shown`.
  - `a drag over the panel sets data-over on .ak-drop` and shows `Drop to add 1 track` with `a.bam with a.bam.bai`.
  - `local files from a restored session wait in their own rows`: the heading `2 local files to reopen`, and per file the track name, `sampleC.bam with sampleC.bam.bai` and a `Choose file` button that reopens that one track.
  - `a drop of several files adds paired tracks`; a FASTA or 2bit dropped with no assembly sequence becomes the sequence.
  - `the detail panel sets file text with textContent`: a feature named `<img src=x onerror=alert(1)>` creates no `img` element.
  - `the detail header holds the feature name as [role=heading]`, the subtitle `mRNA of gene SYN4, minus strand`, `Zoom to feature` (sets the locus to the extent) and `Copy location` (writes `synth1:1,206,501-1,221,000`).
  - `feature detail queries the full extent and lists every child` in a table with the columns Type, Start, End, bp, one row per child, 1-based inclusive; `variant detail lists INFO keys with their descriptions`; `a BND mate link moves the view`; `read detail decodes the flag to words` (`paired, proper pair, mate reverse strand, first in pair`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser track menu, selector, local files and detail panel`.

### Task 14: Session, hash and export

**Files:**
- Create: `src/browser/session.ts`, `src/browser/export.ts`, `src/browser/dialogs.ts` (export dialog, share panel, shortcuts sheet)
- Modify: `src/browser/browser.ts`
- Test: `tests/browser-session.test.ts`

**Interfaces:**
- Consumes: Task 11 `SvgPainter`, `CanvasPainter`, Task 12.
- Consumes: Task 8 `BrowserState`, `TrackState`.
- Produces: `writeHash(s:BrowserState,hash:string):string` and `readHash(hash:string):BrowserState|undefined` (key `gb`, base64url JSON, other `&` keys kept).

- [ ] **Step 1: Write the failing tests.**
  - `getState returns {v:1,locus,tracks}` with every track in order; `setState applies locus, order, visibility, height and mode`.
  - `the hash holds no URL or file name`: with a track URL containing `secret-NA12878`, `location.hash` does not contain `secret` or `NA12878`.
  - `the hash keeps other keys` and `ignores unknown track ids`.
  - `exportSession includes URLs and gives File tracks as {local:name}`; `createBrowser(el,exportSession())` restores locus and order.
  - `exportSvg parses as SVG` (no `parsererror`), has one group per visible track and the ruler, and escapes text. It holds resolved colors and a `font-family`, and no `var(`.
  - `exportPng gives image/png at the chosen ratio`: ratio 2 doubles the width.
  - `the export dialog` is `[role=dialog][aria-modal=true]` with `Format` (`SVG`, `PNG`) and `Pixel ratio` (`1x`, `2x`, `3x`, shown for PNG only, default `2x`) as radiogroups, a `File name` field that defaults to `synth1_1204001-1228000`, the size text `1,332 x 782 px` at 2x for a 152 px label column, a 514 px data area and tracks of 24, 70, 150, 58 and 40 px (666 by 391 px at 1x: 44 px ruler head, then each track with its 1 px line; the toolbar, footer and root border are not counted), and a button `Export SVG` or `Export PNG` that calls `exportSvg()` or `exportPng({ratio})` and downloads `<name>.svg` or `<name>.png`. Tab stays inside the dialog.
  - `the share panel` shows the link in a read-only field, the lists `In the link` (3 items) and `Never in the link` (`Track URLs`, `File names`, `Sample names`), and the decoded state in `pre[tabindex="0"]` as `'{"v":1,"locus":'+JSON.stringify(locus)+',"tracks":[\n'+tracks.map(t=>' '+JSON.stringify(t)).join(',\n')+']}'`, one track per line, hidden tracks included; `JSON.parse` of that text equals `getState()`. The link is `location.href` without its hash plus the hash from `writeHash`. With `hash:false` the panel has no link field and no `Copy link`, and shows `This page does not put the view in its address.` `Copy link` writes the link to the clipboard and reads `Copied` for 2 s with a `[role=status]` line.
  - `Save session.json downloads exportSession()` and sits beside a `.ak-chip[data-tone=warn]` with the text `contains URLs`.
  - `exportSvg draws the label column`: each visible track group holds its name as text; the SVG holds no legend and no toolbar; its `width` and `height` are the size text at 1x.
  - `feature labels do not overlap`: 2 features in one row whose labels would meet give one label; no 2 label boxes in a row are closer than 4 px.
  - `the shortcuts sheet lists 11 rows in 3 groups` (`Move`, `Tracks`, `Panels`) and closes on Esc.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** SVG export runs `drawTrack` once per track with `SvgPainter`. PNG export redraws every track with `CanvasPainter` on one canvas at the ratio.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add genome browser session state, URL hash and SVG and PNG export`.

### Task 15: Wrappers and the package

**Files:**
- Create: `src/genome-browser-integration.ts`, `src/genome-browser-react.tsx`, `src/genome-browser-svelte.ts`, `src/svelte/GenomeBrowser.svelte`, `src/svelte/GenomeBrowser.svelte.d.ts`, `src/genome-browser-vue.ts`, `src/genome-browser-element.ts`, `src/genome-browser-global.ts`
- Create: `packages/genome-browser/{package.json,README.md,LICENSE,size-budget.json,tsconfig.build.json}`
- Modify: `scripts/build-packages.mjs`, `scripts/check-packages.mjs`, `tests/package-entries.test.ts`, `tests/version-sync.test.ts`, `.github/workflows/release.yml` (tag check only), `knip.json`, `deno.json`, `vite.config.ts` (alias `@nuin/genome-browser`)
- Create: `src/tokens.json`, `scripts/sync-tokens.mjs`. Modify: `src/style.css` and `src/browser/style.css` (token rules only), `docs/reference/configuration.md` (the `--ak-warn` row), `package.json` (script `sync:tokens`). The family design rule (user, 2026-12-06): every package shows one design and installs alone, so tokens are shared at build time and each package ships its own copy.
- Test: `tests/browser-integrations.test.ts`, `tests/tokens.test.ts`

**Interfaces:**
- Consumes: Task 12 `createBrowser`.
- Produces:
  - `interface BrowserProps{config?:BrowserConfig;locus?:string;onReady?:(b:GenomeBrowser)=>void;onLocus?:(l:Locus)=>void;onSelect?:(s:BrowserEvents['select'])=>void;onError?:(e:BrowserTrackError)=>void;onState?:(s:BrowserState)=>void}`.
  - `mountBrowser(el:HTMLElement,p?:BrowserProps):{update(p:BrowserProps):void;destroy():void}`: a new `config` object recreates the browser; a new `locus` calls `setLocus`; `onReady` runs after `createBrowser` resolves; a destroy before it resolves destroys the late browser.
  - React `GenomeBrowser`, Svelte action `genomeBrowser`, Svelte component `GenomeBrowser`, Vue `GenomeBrowser`, element `MsaBrowserElement` (`<msa-browser>`, events `browser-ready`, `browser-locus`, `browser-select`, `browser-error`, `browser-state`), global `MsaBrowser`.
  - `build-packages.mjs` row `'genome-browser'`: entries `index` `src/genome-browser.ts`, `react`, `svelte`, `vue`, `element`, `formats` `src/formats.ts`, `browser-worker` `src/browser-worker.js`; define `__MSA_BROWSER_WORKER__`; global `genome-browser.global.js` named `MsaBrowser`; component `{name:'GenomeBrowser',action:'genome-browser-svelte'}`; css `'tailwind'`. For this value `build-packages.mjs` runs `npx --no-install @tailwindcss/cli -i src/browser/style.css -o <out>/style.tw.css --minify`, strips the license comment, calls `assertInRoot(css:string):void` (exported; throws on `@property`, `@layer`, `:root`, `--tw-`, `color-mix`, `&`, or a selector that does not start with `.ak-browser`) and writes `dist/style.css` as `src/fonts.css` plus the output. The 2 older rows keep `viewCss`.
  - `src/tokens.json`: `{"light":{...},"dark":{...}}`, the family tokens. Light holds the 22 names that `src/style.css` and `src/browser/style.css` both define today, less `--ak-control` and `--ak-gutter`, plus `--ak-font` (`"Alignment Sans","Source Sans 3",system-ui,sans-serif`). Dark holds the color and shadow names of that set. Light `--ak-warn` is `#8a5200` (`#b96f00` is 3.6:1 as text). Size tokens stay per package (ruling: `--ak-control` 32px and `--ak-gutter` 230px in `src/style.css`, 28px and 152px in the browser, because the browser stacks more tracks), and so do the tokens only one package defines.
  - `scripts/sync-tokens.mjs`: writes the light set into the root rule (`.ak-viewer{` in `src/style.css`, `.ak-browser {` in `src/browser/style.css`) and the dark set into each file's `[data-theme=dark]` rule and its `[data-theme=auto]` rule under `prefers-color-scheme: dark`, between `/* tokens:start */` and `/* tokens:end */` comments, in each file's own formatting. `--check` writes nothing and exits 1 when a file differs from what it would write. Root script `sync:tokens`.

- [ ] **Step 1: Write the failing tests.**
  - `mountBrowser calls onReady after the promise resolves`, `recreates on a new config object`, `calls setLocus on a new locus`, `destroys a browser that resolves after destroy`.
  - Each wrapper mounts and unmounts in jsdom, as in `tests/genome-integrations.test.ts`.
  - `package-entries`: the row `'genome-browser':{exports:['.','./react','./svelte','./svelte/GenomeBrowser.svelte','./vue','./element','./formats','./browser-worker.js','./genome-browser.global.js','./style.css'],worker:'browser-worker.js',global:'genome-browser.global.js',globalName:'MsaBrowser',view:'ak-browser'}`.
  - `version-sync` covers `packages/genome-browser/package.json`.
  - `assertInRoot rejects` `@property --tw-x{}`, `:root{--a:1}` and `.gb\:flex{display:flex}`, and accepts `.ak-browser .gb\:flex{display:flex}`.
  - `dist/style.css passes assertInRoot after the 2 @font-face rules`, and `every gb: class in src/browser/*.ts has a rule in it`.
  - `the package has no dependencies and no tailwind import`: `packages/genome-browser/package.json` has no `dependencies` key, the root `devDependencies` pin `tailwindcss` and `@tailwindcss/cli` at `4.3.5`, and no file in `dist/` contains `tailwindcss`.
  - `size-budget.json` has the row `"style.css":14848`.
  - `tokens.test.ts`: `both stylesheets carry src/tokens.json in their light, dark and auto rules` (parse each marked block, compare name and value), `sync-tokens --check exits 0`, `light --ak-warn is #8a5200 in both files`, `--ak-control stays 32px in src/style.css and 28px in src/browser/style.css`, and `no package dist imports another package` (no `@nuin/` specifier in any `dist/` of `packages/*`).
  - `check-packages` installs the tarball alone, builds React, Svelte and Vue consumers, runs SSR imports, loads the global file, and finds no `eval(` or `new Function` in `dist/`.
- [ ] **Step 2: Run** `npx vitest run tests/browser-integrations.test.ts tests/package-entries.test.ts tests/tokens.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Size budget: `genome-browser.global.js` is `204800` (200 KB gzip); `style.css` is `14848` (14,336 for the compiled CSS plus 512 for the 2 font rules); other rows come from the first build, rounded up to the next KiB. Commit the token move on its own first: `Share the family design tokens through src/tokens.json and darken the light warn color`.
- [ ] **Step 4: Run** `npm run build && npm run test:coverage && npm run check && npm run check:size && npm run check:package && npm run check:quality`. Expected: all pass, coverage floors met.
- [ ] **Step 5: Commit** `Add genome browser wrappers and the @nuin/genome-browser package`.

### Task 16: Demo page and browser tests

**Files:**
- Create: `examples/browser/index.html`, `examples/browser/main.ts` (imports `../../src/fonts.css` and `./style.gen.css`), `demo/public/browser/` (from `scripts/browser-fixtures.sh demo`), `tests/genome-browser.spec.ts`
- Modify: `vite.config.ts` (`build.rollupOptions.input.browser`), `index.html` (link to the page)

**Interfaces:**
- Consumes: the package entry by name through the Vite alias.

- [ ] **Step 1: Build the demo data.** `scripts/browser-fixtures.sh demo demo/public/browser`: 2 contigs, GFF3, VCF, BAM, BigWig, 2bit, under 10 MB (`/usr/bin/du -sh`). The page labels every file synthetic.
- [ ] **Step 2: Write `tests/genome-browser.spec.ts`** for Chromium and WebKit: load, locus entry, pan, zoom, track menu, selector, detail panel, hash session round trip, SVG download parses, PNG download is `image/png`, and `AxeBuilder` with `['wcag2a','wcag2aa','wcag21a','wcag21aa']` reports 0 violations in light and in dark (`colorScheme`), at 1280 by 800 and at 400 by 800. UI cases, each in both browsers:
  - `at 400 px each label is a strip above its track`: `.ak-label` is 24 px high and `.ak-body` is as wide as the root minus 2 px; the track menu and the selector open with their bottom edge on the root's bottom edge when the root fits the viewport.
  - `a sheet stays on screen when the root is taller than the viewport`: with 8 tracks at 400 by 640, after a tap on the last label the track menu's bottom edge is within 1 px of `min(root bottom, viewport bottom)`, its height is at most the visible root height minus 40 px, and it is still so after `window.scrollBy(0,-200)`. At 1000 by 500 the export dialog's top is 40 px under `max(root top, 0)`.
  - `touch gestures reach the tracks`: `.ak-body` has `touch-action:pan-y`; `.ak-ruler`, `.ak-edge` and `.ak-grip` have `touch-action:none`; a touch drag of 100 px to the left on a track moves the locus right and `window.scrollX` stays 0; a 2-pointer spread from 100 to 200 px halves the span.
  - `every box that scrolls takes focus`: `.ak-cmd code`, the detail field list and the decoded link have `tabindex="0"`; `.ak-legend` has `overflow:hidden` and no item is cut (each `span` lies inside the legend box or is on a hidden line).
  - `at 700 px the label column is 120 px and the detail panel overlays the tracks`; `at 1000 px the column is 152 px and the panel is 296 px in flow`; `at 1300 px the panel is 336 px`.
  - `a touch context gets 44 px controls`: with `hasTouch:true` and a tap, `data-pointer` is `coarse`, every toolbar button is 44 by 44 px, `.ak-edge` and `.ak-grip` are hidden, and a tap on a label opens the track menu.
  - `every control shows the focus ring`: Tab through the page; each focused element has `outline-style:solid`, `outline-width:2px`.
  - `reduced motion removes transitions`: with `reducedMotion:'reduce'`, `.ak-btn` has `transition-duration:0s`.
  - `host styles do not leak in`: the page with Tailwind Preflight and the rules `button{border:3px solid red;border-radius:0}`, `h2{font-size:40px}`, `*{box-sizing:content-box}`, `.i{fill:red}` added gives a screenshot equal to the page without them (`maxDiffPixels:0`). A second case adds the Bootstrap 5.3 reboot rules `code{font-size:.875em;color:#d63384;word-wrap:break-word}`, `kbd{padding:.1875rem .375rem;color:#fff;background-color:#212529;border-radius:.25rem}`, `label{display:inline-block;margin-bottom:.5rem}`, `pre{margin-bottom:1rem;overflow:auto;font-size:.875em}` and `a{color:#0d6efd}`, with the same result.
  - `a host override restyles the browser`: with `data-theme="light"`, the rule `.host .ak-browser{--ak-accent:#7a2fc0}`, in a stylesheet placed before `style.css`, with the root inside `.host`, makes the `Add` button background `rgb(122, 47, 192)`. With `data-theme="dark"`, `.host .ak-browser[data-theme=dark]{--ak-accent:#c9a2f5}` in the same sheet makes it `rgb(201, 162, 245)`. `:root{--ak-accent:#7a2fc0}` alone leaves the light value `rgb(36, 99, 166)`.
  - `text is never under 11 px`: no element with text inside `.ak-browser` has a computed `font-size` under 11 px. A CSP case serves the page with `worker-src 'self'` and checks the ESM worker loads; a second serves the global file with `worker-src blob:`.
- [ ] **Step 3: Run** `npx playwright test tests/genome-browser.spec.ts`. Expected: FAIL before the page exists, PASS after.
- [ ] **Step 4: Commit** `Add the genome browser demo page and browser tests`.

### Task 17: Benchmark and acceptance gates

**Files:**
- Create: `scripts/genome-browser-benchmark.mjs`, `docs/genome-browser-benchmark-results.json`
- Modify: `package.json` (`benchmark:genome-browser`), `.gitignore` (`.bench/`), `docs/performance.md`

- [ ] **Step 1: Write the benchmark.** It runs `scripts/browser-fixtures.sh bench .bench/browser` (100x paired 150 bp over 30 kb; 10,000x over 2 kb; a 250 Mb contig BigWig; a 20-track set), serves them with Range support, and drives headed Chromium. It records `sysctl -n hw.model`, the display refresh rate (median `requestAnimationFrame` interval at rest), and headless numbers beside headed ones.
- [ ] **Step 2: Gates (headed; exit code 1 on any failure):** BAM decode and layout at most 1,000 ms after fetch, pan p95 at most 16 ms; amplicon coverage equals `samtools depth -a -g SECONDARY` at every position, pan p95 at most 16 ms; 20 tracks pan p95 at most 16 ms; 250 Mb BigWig first draw at most 200 ms after the zoom-level fetch; `genome-browser.global.js` at most 200 KB gzip.
- [ ] **Step 3: Run** `npm run benchmark:genome-browser`. Expected: every gate passes. A failed frame gate starts the worker pool or WebGL question in the spec; stop and report it.
- [ ] **Step 4: Record** the results and machine in a `docs/performance.md` section. Commit `Add the genome browser benchmark and record the release 1 gates`.

### Task 18: Docs and the similarity audit

**Files:**
- Create: `docs/reference/genome-browser.md`, `scripts/similarity-corpora-browser.json`
- Modify: `README.md`, `packages/genome-browser/README.md`, `CHANGELOG.md`, `CLAUDE.md`, `docs/RELEASE.md`, `docs/source-similarity-audit.md`

- [ ] **Step 1: Write `docs/reference/genome-browser.md`:** setup, the inference table, formats, display options, the error table with fixes, CSP headers, the session rule (exported sessions contain URLs; the hash holds none), and which package to pick. Add the README table row.
- [ ] **Step 2: Run the audit.** Clone igv.js, jbrowse-components and the `@gmod` readers (bam, bbi, cram, tabix, twobit, indexedfasta, bgzf-filehandle) outside the repo; run `node scripts/similarity-audit.mjs scripts/similarity-corpora-browser.json <out>`. Expected: no byte-identical files and no match above the thresholds the script prints. Record the result in `docs/source-similarity-audit.md`.
- [ ] **Step 3: Confirm the Firefox floor** from MDN browser-compat-data (`api.Worker.Worker.options_type_parameter`, `api.DecompressionStream.DecompressionStream.format_parameter_deflate-raw`) and write the versions in the reference page. Update `CHANGELOG.md` (unreleased entry), `CLAUDE.md` (layout and commands), `docs/RELEASE.md` (first publish of `@nuin/genome-browser` is manual, then trusted publishing, then add it to the publish loop).
- [ ] **Step 4: Run** `npm run release:check && npm run test:coverage`. Expected: PASS.
- [ ] **Step 5: Commit** `Document the genome browser and record its similarity audit`.
