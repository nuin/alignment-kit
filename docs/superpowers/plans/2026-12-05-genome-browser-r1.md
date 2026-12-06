# Genome browser release 1 implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ship `@nuin/genome-browser` release 1: a linear genome browser with `createBrowser`, `<msa-browser>`, framework wrappers, a global script and `./formats` readers for FASTA, 2bit, GFF3, GTF, BED, BigBed, VCF, BigWig, bedGraph and BAM.

**Architecture:** readers live in `src/formats/` and run in one module worker per browser behind a paged byte cache. `src/browser/` holds config inference, track data shaping, a `Painter` with canvas and SVG back ends, the view and the session. `scripts/build-packages.mjs` builds `packages/genome-browser/` from `src/`, like the two 0.7.0 packages.

**Tech Stack:** TypeScript, esbuild, Vitest (jsdom and node), Playwright (Chromium, WebKit), `DecompressionStream`, module workers. Fixture tools: samtools, bcftools, bgzip, tabix and the UCSC tools `faToTwoBit`, `twoBitToFa`, `bedGraphToBigWig`, `bigWigToBedGraph`, `bedToBigBed`, `bigBedToBed` (installed in `~/.local/bin` on 2026-12-05).

**Spec:** `docs/superpowers/specs/2026-12-05-genome-browser-design.md` (HTML copy with mockups beside it).

## Global Constraints

- Zero runtime dependencies in the published package. No WASM.
- Node >= 22. npm only. Every new `src/` file goes in `deno.json` `publish.exclude`, so JSR keeps publishing only the msa-canvas core.
- Browser floor: Chrome 103, Firefox 114, Safari 16.4.
- `packages/genome-browser/package.json` carries the lockstep version (0.7.0 today) and is in `tests/version-sync.test.ts` and the release tag check. The `release.yml` publish loop does not list it; the first-publish PR adds it (plan ruling, because the v0.7.0 tag may be pushed after this merges).
- The msa-canvas root package does not export the browser. `scripts/build.mjs` and root `package.json` `exports` do not change.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Source style matches `src/`: dense, short names, few comments.
- Nothing leaves the browser except fetches of URLs the caller passes and index URLs derived from them. No telemetry, no CDN fetch, no MD5 reference lookup.
- No pathogenicity, ACMG, pass/fail or reportable status. VCF fields show as given. Thresholds only choose colors.
- Clean room: readers are written from the hts-specs (SAMv1, CSIv1, tabix), the UCSC 2bit FAQ, Kent et al. 2010 and its supplementary tables, and the bgzip manual. Implementers do not open igv.js, JBrowse 2, `@gmod/*` or htslib source.
- No `eval`, no `new Function`. All file text reaches the DOM through `textContent`.
- Imports are SSR-safe: no DOM access at module load.
- Every fetch uses `redirect: 'manual'`. `fetchInit` goes only to the page origin and `allowOrigins`.
- The URL hash never holds URLs or file names.
- Caps: page 64 KiB, page cache 64 MiB, BGZF block cache 32 MiB, plain-file cap 64 MiB decompressed, text line 16 MiB, BAM record 16 MiB, CIGAR 1,000,000 ops, per query 256 MiB decompressed and 1,000,000 records, BAM header and index references 1,000,000, tree depth 64, tree nodes 1,000,000.
- Defaults: visibility window 5 Mb features, 1 Mb variants, 30 kb alignments. Density above 5,000 items. Downsampling 100 reads per 100 bp bucket. Allele color at non-reference fraction 0.2 or more. Read rows 10, 4, then 1 px. Max zoom 20 px per base.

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
  - `interface Painter{rect(x:number,y:number,w:number,h:number,fill:string):void;line(x1:number,y1:number,x2:number,y2:number,stroke:string,width?:number):void;path(pts:number[],stroke:string|null,fill:string|null):void;text(s:string,x:number,y:number,o:{fill:string;font?:string;align?:CanvasTextAlign}):void;clip(x:number,y:number,w:number,h:number,fn:()=>void):void}`.
  - `class CanvasPainter implements Painter{constructor(ctx:CanvasRenderingContext2D)}`; `class SvgPainter implements Painter{constructor(w:number,h:number);group(x:number,y:number,fn:()=>void):void;toString():string}`.
  - `interface ViewWindow{contig:string;start:number;end:number;width:number}` (0-based half-open, CSS pixels).
  - `drawTrack(p:Painter,d:TrackData,v:ViewWindow,h:number,o:TrackConfig,c:Colors):{hidden:number;hits:Hit[]}` with `interface Hit{x:number;y:number;w:number;h:number;key:string}` for click lookup; `drawRuler(p:Painter,v:ViewWindow,h:number,c:Colors):void`.
  - `interface Colors{ink:string;muted:string;bg:string;line:string;accent:string;base:Record<'A'|'C'|'G'|'T'|'N',string>}`; `readColors(el:HTMLElement):Colors` from `--ak-*`.

- [ ] **Step 1: Write the failing tests** (jsdom, a recording `ctx` stub as in `tests/genome-viewer.test.ts`).
  - `SvgPainter escapes text` (`<b>&"` becomes `&lt;b&gt;&amp;&quot;`).
  - `canvas and SVG draws issue the same primitives` for each track type.
  - `sequence shows letters at 7 px per base, blocks at 0.5, nothing at 0.4`, a reverse complement row, and lowercase soft-mask.
  - `BED12 draws blocks with thick parts taller than thin parts`.
  - `signal draws a zero line when min < 0 and writes the scale range at the top left`.
  - `alignment colors mismatches at 1 px per base and above`, `draws the deletion length when it fits`, `writes +N rows hidden`.
  - `signal draws bars, line and points`, `autoscales to the visible maximum`, and `uses fixed min and max when set`.
  - `reads color by strand by default and by MAPQ on request`; `soft clips stay hidden unless softClips is true`.
  - `variants color by class only`.
  - `ruler labels use tickLabel` (`43.05 Mb`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser painter and track drawing`.

### Task 12: View, navigation and runtime API (Fable 5.2)

**Files:**
- Create: `src/browser/browser.ts` (`GenomeBrowser`, `createBrowser`), `src/browser/nav.ts`, `src/browser/track-view.ts`, `src/genome-browser.ts` (entry)
- Modify: `src/style.css` (`.ak-browser` rules)
- Test: `tests/browser-view.test.ts`

**Interfaces:**
- Consumes: Tasks 8, 10, 11.
- Produces:
  - `createBrowser(el:HTMLElement,config:BrowserConfig):Promise<GenomeBrowser>`: resolves after the contig list loads; rejects with `code==='contig'` when no assembly and no track gives lengths.
  - `class GenomeBrowser{addTrack(t:TrackInput):Promise<string>;removeTrack(id:string):void;setLocus(l:string|Locus):void;getLocus():Locus;getState():BrowserState;setState(s:BrowserState):void;exportSession():BrowserConfig;exportSvg():string;exportPng(o?:{ratio?:number}):Promise<Blob>;on<K extends keyof BrowserEvents>(type:K,fn:(v:BrowserEvents[K])=>void):()=>void;destroy():void}`.
  - `interface BrowserEvents{locus:Locus;select:{trackId:string;item:Record<string,unknown>};error:BrowserTrackError;state:BrowserState}`.
  - Task 14 fills `getState`, `setState`, `exportSession`, `exportSvg` and `exportPng`; this task stubs them to throw `Error('not implemented')`.

- [ ] **Step 1: Write the failing tests** (jsdom, `worker:false`, fixtures served by a `fetch` stub that honours Range).
  - `resolves after contigs load` and `rejects without any contig lengths`.
  - `the locus box moves the view and emits locus`.
  - `drag pans by dx times bases per pixel`; `Left and Right pan by 10% of the width`; `+ and - zoom 2x`; `double-click zooms 2x at the point`; `Ctrl or Cmd plus wheel zooms`; `horizontal wheel pans`; `a plain vertical wheel is not prevented` (`event.defaultPrevented===false`); `drag on the ruler zooms to the region`.
  - `zoom stops at 20 px per base and at the whole contig`.
  - `a missing index shows no-index in place with the URLs tried and the command`, and `on('error')` gets the same object.
  - `a track with no matching contig shows the file's first 5 contig names`.
  - `addTrack returns the id and removeTrack drops it`.
  - `a truncated result shows the truncation note in the track` (budget of 10 records).
  - `views wider than the visibility window show the zoom message`; `Load anyway` fetches.
  - `tracks are focusable and labelled`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** One canvas per track through `prepareCanvas`. Drawing runs in `requestAnimationFrame`; a pan redraws from held data and calls `needsFetch` with `density` true when the track is drawn as density. Each `FetchJob` sets `center` to the view center. `removeTrack` calls `BrowserWorker.close`. The assembly sequence opens as a track through the worker, so alignment tracks get reference bases.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser view, navigation and runtime API`.

### Task 13: Track menu, selector, local files and detail panel

**Files:**
- Create: `src/browser/menu.ts`, `src/browser/selector.ts`, `src/browser/detail.ts`
- Modify: `src/browser/browser.ts`, `src/style.css`
- Test: `tests/browser-ui.test.ts`

**Interfaces:**
- Consumes: Task 12 `GenomeBrowser`, Task 10 `BrowserWorker.detail` (pass `DetailItem.contig`, the file's name for the contig the item was drawn on, and build `key` with `featureKey`, `variantKey` or `readKey`), `ThemedSelects` from `src/selects.ts`.
- Produces: no new public API. Menu changes go through the track options and emit `state`.

- [ ] **Step 1: Write the failing tests.**
  - `the menu sets height, display mode, color, sort and filters, and removes the track`; each change emits `state`.
  - `dragging the bottom edge resizes`; `dragging the label and Alt+Up or Alt+Down reorder`.
  - `the selector shows and hides tracks, adds a track by URL and adds local files`, pairing indexes through `pairFiles`.
  - `a drop of several files adds paired tracks`; a FASTA or 2bit dropped with no assembly sequence becomes the sequence.
  - `the detail panel sets file text with textContent`: a feature named `<img src=x onerror=alert(1)>` creates no `img` element.
  - `feature detail queries the full extent and lists every child`; `variant detail lists INFO keys with their descriptions`; `a BND mate link moves the view`; `read detail decodes the flag to words` (`paired, proper pair, mate reverse strand, first in pair`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add the genome browser track menu, selector, local files and detail panel`.

### Task 14: Session, hash and export

**Files:**
- Create: `src/browser/session.ts`, `src/browser/export.ts`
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
  - `exportSvg parses as SVG` (no `parsererror`), has one group per visible track and the ruler, and escapes text.
  - `exportPng gives image/png at the chosen ratio`: ratio 2 doubles the width.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** SVG export runs `drawTrack` once per track with `SvgPainter`. PNG export redraws every track with `CanvasPainter` on one canvas at the ratio.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `Add genome browser session state, URL hash and SVG and PNG export`.

### Task 15: Wrappers and the package

**Files:**
- Create: `src/genome-browser-integration.ts`, `src/genome-browser-react.tsx`, `src/genome-browser-svelte.ts`, `src/svelte/GenomeBrowser.svelte`, `src/svelte/GenomeBrowser.svelte.d.ts`, `src/genome-browser-vue.ts`, `src/genome-browser-element.ts`, `src/genome-browser-global.ts`
- Create: `packages/genome-browser/{package.json,README.md,LICENSE,size-budget.json,tsconfig.build.json}`
- Modify: `scripts/build-packages.mjs`, `scripts/check-packages.mjs`, `tests/package-entries.test.ts`, `tests/version-sync.test.ts`, `.github/workflows/release.yml` (tag check only), `knip.json`, `deno.json`, `vite.config.ts` (alias `@nuin/genome-browser`)
- Test: `tests/browser-integrations.test.ts`

**Interfaces:**
- Consumes: Task 12 `createBrowser`.
- Produces:
  - `interface BrowserProps{config?:BrowserConfig;locus?:string;onReady?:(b:GenomeBrowser)=>void;onLocus?:(l:Locus)=>void;onSelect?:(s:BrowserEvents['select'])=>void;onError?:(e:BrowserTrackError)=>void;onState?:(s:BrowserState)=>void}`.
  - `mountBrowser(el:HTMLElement,p?:BrowserProps):{update(p:BrowserProps):void;destroy():void}`: a new `config` object recreates the browser; a new `locus` calls `setLocus`; `onReady` runs after `createBrowser` resolves; a destroy before it resolves destroys the late browser.
  - React `GenomeBrowser`, Svelte action `genomeBrowser`, Svelte component `GenomeBrowser`, Vue `GenomeBrowser`, element `MsaBrowserElement` (`<msa-browser>`, events `browser-ready`, `browser-locus`, `browser-select`, `browser-error`, `browser-state`), global `MsaBrowser`.
  - `build-packages.mjs` row `'genome-browser'`: entries `index` `src/genome-browser.ts`, `react`, `svelte`, `vue`, `element`, `formats` `src/formats.ts`, `browser-worker` `src/browser-worker.js`; define `__MSA_BROWSER_WORKER__`; global `genome-browser.global.js` named `MsaBrowser`; component `{name:'GenomeBrowser',action:'genome-browser-svelte'}`; css `browser`.

- [ ] **Step 1: Write the failing tests.**
  - `mountBrowser calls onReady after the promise resolves`, `recreates on a new config object`, `calls setLocus on a new locus`, `destroys a browser that resolves after destroy`.
  - Each wrapper mounts and unmounts in jsdom, as in `tests/genome-integrations.test.ts`.
  - `package-entries`: the row `'genome-browser':{exports:['.','./react','./svelte','./svelte/GenomeBrowser.svelte','./vue','./element','./formats','./browser-worker.js','./genome-browser.global.js','./style.css'],worker:'browser-worker.js',global:'genome-browser.global.js',globalName:'MsaBrowser',view:'ak-browser'}`.
  - `version-sync` covers `packages/genome-browser/package.json`.
  - `check-packages` installs the tarball alone, builds React, Svelte and Vue consumers, runs SSR imports, loads the global file, and finds no `eval(` or `new Function` in `dist/`.
- [ ] **Step 2: Run** `npx vitest run tests/browser-integrations.test.ts tests/package-entries.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Size budget: `genome-browser.global.js` is `204800` (200 KB gzip); other rows come from the first build, rounded up to the next KiB.
- [ ] **Step 4: Run** `npm run build && npm run test:coverage && npm run check && npm run check:size && npm run check:package && npm run check:quality`. Expected: all pass, coverage floors met.
- [ ] **Step 5: Commit** `Add genome browser wrappers and the @nuin/genome-browser package`.

### Task 16: Demo page and browser tests

**Files:**
- Create: `examples/browser/index.html`, `examples/browser/main.ts`, `demo/public/browser/` (from `scripts/browser-fixtures.sh demo`), `tests/genome-browser.spec.ts`
- Modify: `vite.config.ts` (`build.rollupOptions.input.browser`), `index.html` (link to the page)

**Interfaces:**
- Consumes: the package entry by name through the Vite alias.

- [ ] **Step 1: Build the demo data.** `scripts/browser-fixtures.sh demo demo/public/browser`: 2 contigs, GFF3, VCF, BAM, BigWig, 2bit, under 10 MB (`/usr/bin/du -sh`). The page labels every file synthetic.
- [ ] **Step 2: Write `tests/genome-browser.spec.ts`** for Chromium and WebKit: load, locus entry, pan, zoom, track menu, selector, detail panel, hash session round trip, SVG download parses, PNG download is `image/png`, and `AxeBuilder` with `['wcag2a','wcag2aa','wcag21a','wcag21aa']` reports 0 violations. A CSP case serves the page with `worker-src 'self'` and checks the ESM worker loads; a second serves the global file with `worker-src blob:`.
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
