# Synteny Atlas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@nuin/msa-canvas/synteny`, a canvas SafFire successor reading minimap2 PAF or a prepared `.syn` file, plus `msa-canvas synteny prep` and an `./synteny/msa` block opener.

**Architecture:** `src/synteny/` holds a typed-array alignment model with per-side spatial indexes and a level-of-detail pyramid, built in a persistent worker from PAF or read by range from `.syn`. A stateless renderer draws tracks, ribbons, the %ID strip, the minimap and the dot plot. `SyntenyViewer` and thin wrappers follow the genome view (`src/genome/*`, `src/genome-*.ts`).

**Tech Stack:** TypeScript, Canvas 2D, module workers, `DecompressionStream`/`CompressionStream`, Node 22 `fs` for the CLI, Vitest, Playwright (Chromium, WebKit), esbuild.

**Spec:** `docs/superpowers/specs/2026-12-02-synteny-atlas-design.md` (the "Decisions after review" section overrides earlier text).

## Global Constraints

- No runtime dependencies. Node >= 22. Browser modules SSR-safe. The prep code is Node-only and never imported by browser entries.
- Coverage floors: statements 90, branches 85, functions 90, lines 95.
- Never run an aligner. Never copy SafFire, JBrowse, SVbyEye or D-GENIES code.
- Byte inputs go through `byteSource` from `src/genome/source.ts` (`GenomeInput`, `allowOrigins`, redirect rule). Do not change `src/genome/` behavior; small exports added there are allowed.
- Colors: `+` `#2081f9`, `-` `#f99820` (`--ak-syn-fwd`, `--ak-syn-rev`); colorblind `#0072B2`, `#D55E00`. Relative opacity maps view min..max %ID onto 0.5..0.7. Absolute bins ≥ 99.9, 99 to 99.9, 95 to 99, < 95. New colors pass the 3:1 test in `tests/ink-contrast.test.ts` where they are UI ink; ribbon fills keep the SafFire defaults.
- Limits: 500,000 records in memory (warn above, or above 200 MB uncompressed); prep stops above 50,000,000 records; 20,000 visible ribbons before detail levels; block open cap 200,000 columns; BED: all features under 100 in view, else longer than span/3000, capped at `maxBedItems` 500 after sorting by length.
- Demo data: synthetic only, labeled "Synthetic data".
- Every hidden record or feature count is shown in the UI.
- Commits: plain messages, no AI references. Never check out commits, stash, or leave HEAD detached.
- Source style matches `src/`: dense, short names, few comments.

## Review Focus

1. PAF lines with extra or missing optional tags, `*` target names (unmapped), CRLF endings and a trailing blank line: parsed, unmapped lines skipped with a counted warning. Test in Task 1.
2. A `-` strand record whose query contig is also flipped by the user: ribbon ends, tooltip coordinates and opened block all agree on orientation. Tests in Tasks 5 and 10.
3. A `.syn` file served by a host that ignores `Range` (returns 200): still opens, reading the whole body once. Test in Task 3.
4. One alignment spanning a whole 50 Mb contig while the view shows a 10 kb window in its middle: still drawn. Tests in Tasks 2 and 3.
5. Contig names containing `#` that are not PanSN (one `#` only): kept whole, no split. Test in Task 1.

---

### Task 1: PAF parser and identity

**Files:** Create `src/synteny/paf.ts`, `src/synteny/types.ts`. Test `tests/synteny-paf.test.ts`, fixtures under `tests/fixtures/synteny/`.

**Interfaces:**
- Produces:
  - `type IdSource=0|1|2|3|4|5|6` meaning `cg=X`, `cs`, `gi`, `cgM`, `de`, `dv`, `block`; `ESTIMATE=new Set([5,6])`.
  - `interface PafRecord{qName:string;qLen:number;qStart:number;qEnd:number;strand:1|-1;tName:string;tLen:number;tStart:number;tEnd:number;matches:number;blockLen:number;mapq:number;tp:number;identity:number;blast:number;source:IdSource;line:number;cg?:string;cs?:string}` (`tp` 0 primary, 1 secondary, 2 inversion `I`, 3 inversion `i`; identity values are `Math.fround`ed).
  - `identityFromCigar(cg:string,matches?:number,nm?:number):{gap:number;blast:number;exact:boolean}|null` and `identityFromCs(cs:string):{gap:number;blast:number}`.
  - `splitPanSN(name:string):{genome:string|null;contig:string}`: exactly two `#` gives `sample#hap` and contig; otherwise genome null.
  - `class PafLineParser{constructor(opts?:{keepCigar?:boolean});push(chunk:string):PafRecord[];end():PafRecord[];warnings:string[];skipped:Record<string,number>}` streaming over text chunks split at any byte.
- [ ] **Step 1:** Tests:
  - Hand-checked record with `cg:Z:10=1X3=2I5=1D4=`: gap identity 22/(22+1+1+1)=0.88, BLAST 22/(22+1+2+1)=0.846153…, source 0.
  - Same alignment as `cs:Z::10*ag:3+ac:5-g:4` gives the same values, source 1.
  - `cg:Z:15M2I...` with column 10 gives X = ΣM − col10, source 3; `de:f:0.012` gives 0.988, source 4; `dv:f:0.02` gives 0.98, source 5; no tags gives col10/col11, source 6.
  - `gi:f:0.95` gives 0.95 source 2.
  - Review Focus 1 (CRLF, blank line, `*` target, 11-column line): counted in `skipped`.
  - Review Focus 5: `HG002#1#chr1` splits, `scaffold#12` stays whole.
  - Chunks split mid-line give identical records to one-shot parsing.
- [ ] **Step 2:** Run `npx vitest run tests/synteny-paf.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Event counting: one gap event per `I` or `D` op.
- [ ] **Step 4:** Run. Expected: PASS. Add the formulas to `docs/reference/statistics.md` ("Synteny identity").
- [ ] **Step 5:** Commit `Add PAF parser and identity chain for the synteny view`.

### Task 2: Model, spatial index and detail levels

**Files:** Create `src/synteny/model.ts`, `src/synteny/index.ts`, `src/synteny/lod.ts`. Test `tests/synteny-model.test.ts`.

**Interfaces:**
- Consumes: `PafRecord`, `splitPanSN`.
- Produces:
  - `interface ContigTable{genome:string[];name:string[];len:Float64Array}` (index = contig id).
  - `interface Records{n:number;tc:Uint32Array;ts:Float64Array;te:Float64Array;qc:Uint32Array;qs:Float64Array;qe:Float64Array;strand:Int8Array;id:Float32Array;src:Uint8Array;mapq:Uint8Array;tp:Uint8Array;line:Uint32Array}` sorted by (tc, ts).
  - `interface SyntenyModel{target:ContigTable;query:ContigTable;rec:Records;tIndex:SideIndex;qIndex:SideIndex;lod:LodLevel[];summary:PairSummary;warnings:string[]}`.
  - `buildModel(records:PafRecord[],opts?:{targetName?:string;queryName?:string;targetFai?:string;queryFai?:string}):SyntenyModel`; throws above 500,000 records only when `opts.limit` is set (the viewer passes it; prep does not).
  - `interface SideIndex{order:Uint32Array;contigStart:Uint32Array;prefixMaxEnd:Float64Array}`; `rangeQuery(m:SyntenyModel,side:'t'|'q',contig:number,start:number,end:number):Uint32Array` (record ids), `hitTest` built on it.
  - `interface LodLevel{bin:number;n:number;tc:Uint32Array;ts:Float64Array;te:Float64Array;qc:Uint32Array;qs:Float64Array;qe:Float64Array;strand:Int8Array;id:Float32Array;bases:Float64Array;count:Uint32Array;cls:Uint8Array}`; levels step ×10 from the coarsest with ≤ 4,096 entries per contig; a level with entries ≥ half the record count is dropped; records cut at bin edges; entries split by identity class 0..3.
  - `pickLevel(m,contig,start,end,max=20000):LodLevel|null` (null means draw records).
  - `interface PairSummary{cells:Map<string,{bases:number;id:number;fwd:number}>}` keyed `tc:qc`.
- [ ] **Step 1:** Tests: sort order; `rangeQuery` finds a record spanning 0..50,000,000 for window 25,000,000..25,010,000 (Review Focus 4); query-side index returns records by query range; LOD conserves total aligned bases per contig; level drop rule; `pickLevel` returns null under 20,000; summary cell bases equal the sum of records.
- [ ] **Step 2:** Run `npx vitest run tests/synteny-model.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny model, indexes and detail levels`.

### Task 3: `.syn` format and the prep command

**Files:** Create `src/synteny/syn.ts`, `src/synteny/prep.ts` (Node), `src/synteny/node-source.ts` (Node). Modify `bin/msa-canvas.mjs`, `scripts/build.mjs` (Node esbuild entry `dist/synteny-prep.js`), `knip.json`, `scripts/size-budget.json`. Test `tests/synteny-syn.test.ts`, `tests/synteny-prep.test.ts`.

**Interfaces:**
- Consumes: Task 2 model, `byteSource`, `ByteSource`.
- Produces:
  - `writeSyn(m:SyntenyModel,opts:{inputName:string;inputSha256:string;tool:string;keepCigar?:PafRecord[]}):Promise<Uint8Array>` and the layout in the spec "`.syn` format" decisions: 64-byte preamble (magic `MSASYN\0\0`, u16 major 1, u16 minor 0, flags, offsets/lengths of JSON header, binary index, contig tables, 16-byte file id, CRC32), packed index entries (kind, contig range, first start, last start, max end, prefix max end, entry count, compressed/raw length, CRC32), gzip member per section (mtime 0, OS 255, level 6), trailer magic plus total length. Section kinds: `records`, `qindex`, `lod`, `summary`, `contigs`, `cigar` (optional). Section order as the spec.
  - `class SynReader{static open(src:ByteSource):Promise<SynReader>;header:SynHeader;target:ContigTable;query:ContigTable;window(side:'t'|'q',contig:number,start:number,end:number,max?:number):Promise<{level:LodLevel|null;rec:Records|null;hidden:number}>;summary():Promise<PairSummary>;cigar(line:number):Promise<{cg?:string;cs?:string}|null>}`. First read fetches 256 KiB. Adjacent reads with gaps ≤ 64 KiB merge. Unknown major version or bad CRC throws `Error` naming the section.
  - `nodeFileSource(path:string):ByteSource` over `fs.FileHandle.read`.
  - `prep(argv:string[]):Promise<string>` for `msa-canvas synteny prep <in.paf[.gz]> -o <out.syn> [--target-fai f] [--query-fai f] [--keep-cigar] [--name-target T] [--name-query Q]`; stops above 50,000,000 records with the count in the message; writes a temp file and renames; stores the input base name only.
  - `bin/msa-canvas.mjs` dispatches to `prep` when the first two positionals are `synteny prep`; all other calls unchanged.
- Review fixes: the header schema stores (name, dtype, offset, length) per column and readers skip unknown dtypes by length; prep streams the file (read stream, optional gunzip, hash while streaming) and stops at the record cap or at 80% of the V8 heap with an "at least N records" message; cigar sections are cut before a record would pass 1 MiB; sections inflate at most to their declared length (cap 256 MiB).
- [ ] **Step 1:** Tests: round trip of a 3,000-record fixture gives identical `Records`, levels and summary to the in-memory model (Node); two prep runs give byte-identical output (golden SHA-256 committed); a window in the middle of a long record finds it; query-side window works; a corrupted index CRC throws naming `index`; major version 2 throws; a `ByteSource` that returns the whole body (200 instead of 206) still opens (Review Focus 3); `cigar(line)` returns the stored string; prep with 50,000,001 fake records (mocked count) errors; CLI `msa-canvas file.fa -o x.html` still works.
- [ ] **Step 2:** Run `npx vitest run tests/synteny-syn.test.ts tests/synteny-prep.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run, plus `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit `Add the .syn format and msa-canvas synteny prep`.

### Task 4: Persistent worker and loading

**Files:** Create `src/synteny-worker.js`, `src/synteny/worker-client.ts`, `src/synteny/load.ts`. Test `tests/synteny-worker.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 to 3, `byteSource`, `isGzip`, `inflate`.
- Produces:
  - `interface SyntenySources{alignments:GenomeInput;targetFai?:GenomeInput;queryFai?:GenomeInput;targetName?:string;queryName?:string}`.
  - `interface OpenResult{target:ContigTable;query:ContigTable;pairs:{tGenome:string;qGenome:string}[];records:number;format:'paf'|'syn';cigar:boolean;warnings:string[]}`.
  - `class SyntenyWorker{constructor(source?:WorkerSource,enabled?:boolean,net?:Net);open(s:SyntenySources,onProgress?:(bytes:number)=>void):Promise<OpenResult>;window(side:'t'|'q',contig:number,start:number,end:number,max?:number):Promise<{level:LodLevel|null;rec:Records|null;hidden:number}>;summary():Promise<PairSummary>;cigar(line:number):Promise<{cg?:string;cs?:string}|null>;cancel():void;destroy():void}`. Kinds `open`, `query`, `summary`, `cigar`. Job ids; late replies dropped; typed arrays transferred; `enabled=false` runs `load.ts` on the main thread. Spawn order factory, URL, inlined `__MSA_SYNTENY_WORKER__`, `new URL('./synteny-worker.js',import.meta.url)`. Relative URLs resolved against `document.baseURI` before posting, as `workerSources` does in the genome client.
  - PAF over 500,000 records or 200 MB uncompressed: `open` resolves with a warning recommending `msa-canvas synteny prep` and loads anyway only up to the limit (the hidden count in the warning).
- [ ] **Step 1:** Tests (`enabled=false` plus one fake `Worker`): open PAF, plain and gzip; open `.syn`; detect format by magic; progress callback fires; cancel drops a late reply; over-limit warning text includes `msa-canvas synteny prep`.
- [ ] **Step 2:** Run `npx vitest run tests/synteny-worker.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny worker`.

### Task 5: Layout and annotations

**Files:** Create `src/synteny/layout.ts`, `src/synteny/bed.ts`. Test `tests/synteny-layout.test.ts`, `tests/synteny-bed.test.ts`.

**Interfaces:**
- Consumes: `Records`, `LodLevel`, `ContigTable`.
- Produces:
  - `interface QueryRow{contig:number;flipped:boolean;y:number;h:number;offset:number;scale:number}`.
  - `queryRows(win:{contig:number;start:number;end:number},rows:{contig:number;flipped:boolean}[],data:{rec?:Records;level?:LodLevel},mode:'centered'|'own',width:number,top:number,height:number):QueryRow[]` with the centered formula Σwᵢ(tmidᵢ − qmidᵢ′)/Σwᵢ over the ±10 Mb window and the own-coordinates rule (aligned span padded 5%, target bp/px when it fits). Rows ordered by smallest target start; row height max(12, …) and scroll.
  - `queryX(row:QueryRow,q:number,len:number):number`, `targetX(win,width,t):number`.
  - `defaultQueryContigs(m,tc):{all:boolean;contigs:number[]}` (all when ≤ 30, else largest first with All still offered).
  - `dotOrder(summary,target,query):{t:number[];q:number[];flip:Set<number>}` placing query contigs on the diagonal.
  - BED: `interface BedFeature{contig:string;start:number;end:number;name:string;score:number;strand:1|-1|0;color?:string;blocks?:[number,number][]}`; `parseBed9(text:string,warnings?:string[]):BedFeature[]` (BED3 to BED12, SafFire BED9 `R,G,B`, optional `b_ct b_st b_sz`); `visibleFeatures(f:BedFeature[],start:number,end:number,max=500):{shown:BedFeature[];hidden:number}` with the density rule; `mirrorFeature(f,len):BedFeature`; `matchContig(name, contigs)` accepting `+`/`-` suffixed names.
- [ ] **Step 1:** Tests: centered offset equals the hand computation for 3 records; flipped row mirrors query midpoints (Review Focus 2); own mode keeps true query coordinates; 31 contigs gives all=false; dot order puts a reversed contig in `flip`; BED9 with blocks parses; density rule with 150 features keeps only those longer than span/3000; cap counts hidden; mirror flips strand and coordinates.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny layout and BED annotations`.

### Task 6: Track, ribbon and strip renderer

**Files:** Create `src/synteny/renderer.ts`, `src/synteny/colors.ts`. Test `tests/synteny-renderer.test.ts`.

**Interfaces:**
- Consumes: `prepareCanvas`, `chrome`, Task 5.
- Produces:
  - `interface RibbonView{target:ContigTable;query:ContigTable;win:{contig:number;start:number;end:number};rows:QueryRow[];rec:Records|null;level:LodLevel|null;opacity:'relative'|'absolute';palette:'default'|'colorblind';minId:number;minLen:number;strand:0|1|-1;idFloor:number;hover:number;selected:number;dark:boolean;targetBed:BedFeature[][];queryBed:BedFeature[][]}`.
  - `class RibbonRenderer{ribbons(c,v,w,h):void;tracks(c,v,w,h):void;idStrip(c,v,w,h):void;minimap(c,v,w,h):void;hit(v,x,y):number}` (record id, or −1). Ribbons: closed path, cubic Bézier at mid-height, `-` swaps query ends. Detail-level entries draw hatched. Estimated identities draw with a dashed outline. Contig bars solid for the aligned span, dotted (0.45) for the rest. %ID strip y domain [max(idFloor, min), max], clamped ticks marked.
  - `syntenyColors(dark,palette):{fwd:string;rev:string}`, `opacityFor(id,mode,min,max):number` (relative 0.5..0.7; absolute 0.85/0.7/0.55/0.4 by class).
- [ ] **Step 1:** Tests with the Proxy context from `tests/renderer.test.ts`: a `-` record's path goes from target start to query end; 20,001 visible records with a level given draws level entries; `hit` returns the record under a point between the tracks; relative opacity 0.5 at min, 0.7 at max; absolute opacity by class; colors pass contrast where they are text.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny ribbon renderer`.

### Task 7: Dot plot

**Files:** Create `src/synteny/dotplot.ts`. Test `tests/synteny-dotplot.test.ts`.

**Interfaces:**
- Consumes: `PairSummary`, `LodLevel`, `dotOrder`, colors.
- Deferred from Task 3: the `.syn` summary section holds contig-by-contig cells only. The coarse target-bin by query-bin grid is added here as a new optional section kind with a minor version bump (1.1); the reader falls back to the contig cells for 1.0 files.
- Produces: `class DotPlotRenderer{draw(c,v:{target:ContigTable;query:ContigTable;order:{t:number[];q:number[];flip:Set<number>};level:LodLevel|null;summary:PairSummary;brush:{tc:number;start:number;end:number;qc:number}|null;dark:boolean},w,h):void;hit(v,x,y):{tc:number;t:number;qc:number;q:number}|null}`; contig grid lines; segments by strand color; brush rectangle.
- [ ] **Step 1:** Tests: grid line count equals contigs + 1 per axis; a forward segment rises left to right; a flipped query contig reverses it; `hit` maps a point to contig coordinates.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny dot plot`.

### Task 8: SyntenyViewer core, hash and export

**Files:** Create `src/synteny/viewer.ts`, `src/synteny/hash.ts`, `src/synteny/export.ts`, `src/synteny/state.ts`. Test `tests/synteny-viewer.test.ts`, `tests/synteny-hash.test.ts`.

**Interfaces:**
- Consumes: Tasks 4 to 7.
- Produces:
  - `interface SyntenyViewerOptions{worker?:boolean;workerUrl?:WorkerSource;fetchInit?:RequestInit;allowOrigins?:string[];theme?:'light'|'dark'|'auto';layout?:'centered'|'own';opacity?:'relative'|'absolute';palette?:'default'|'colorblind';idFloor?:number;maxBedItems?:number;hash?:boolean;manifest?:SyntenyDataset[];label?:string}`.
  - `interface SyntenyDataset{name:string;target:string;query:string;alignments:string;targetFai?:string;queryFai?:string;targetBed?:string[];queryBed?:string[];targetFasta?:string;queryFasta?:string}`.
  - `interface SyntenyState{dataset:string|null;targetGenome:string;queryGenome:string;target:string;queries:string[]|'all';start:number;end:number;layout:'centered'|'own';opacity:'relative'|'absolute';minId:number;minLen:number;strand:0|1|-1;flipped:string[];inverted:boolean}`.
  - `class SyntenyViewer{load(s:SyntenySources&{targetBed?:GenomeInput[];queryBed?:GenomeInput[];targetFasta?:GenomeInput;queryFasta?:GenomeInput}):Promise<void>;loadDataset(name:string):Promise<void>;goto(region:string):Promise<void>;zoom(factor:number):void;pan(fraction:number):void;setTarget(contig:string):Promise<void>;setQueries(q:string[]|'all'):Promise<void>;flip(query:string):void;invert(on?:boolean):void;setFilters(f:{minId?:number;minLen?:number;strand?:0|1|-1}):void;setOptions(o:Partial<SyntenyViewerOptions>):void;getState():SyntenyState;setState(s:Partial<SyntenyState>):Promise<void>;exportSvg():string;exportPng(scale?:1|2|3):Promise<Blob>;exportPaf():Promise<string>;on(type,fn):()=>void;destroy():void}`.
  - Events: `load`, `regionchange` ({target,start,end}), `select` (record detail), `blockclick`, `warning`, `state`, `error`.
  - `createSyntenyViewer(el,opts?)`.
  - `goto` accepts `chr:start-end` (1-based, commas allowed) on either side and BED feature names.
  - `hash.ts`: `readHash(h:string):Partial<SyntenyState>&{url?:string;pos?:string;maxBedItems?:number;save?:boolean;view?:string}`, `writeHash(s:SyntenyState):string`; written 500 ms after changes stop; the `url` parameter loads only from the page origin or `allowOrigins`, else a warning `URL not in allowed origins`.
  - SVG file name `synteny_<target>_<start+1>-<end>.svg`; PNG at 1×, 2×, 3×; PAF subset of records in view.
- [ ] **Step 1:** Tests (jsdom, `worker:false`, synthetic fixture): load sets state defaults; `goto('chr2:1,001-2,000')` sets start 1000 end 2000; query-side `goto` switches target to the aligned region; flip and invert update state and emit `state`; hash round trip; disallowed `url` warns and does not fetch; `exportSvg` starts with `<svg` and contains one `<path` per visible ribbon; `exportPaf` lines equal the visible records; `destroy` removes DOM and stops the worker.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Redraw on animation frames; zoom down to 1 bp/px; pan constrained to the target contig; 750 ms transition on load.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add SyntenyViewer`.

### Task 9: Toolbar, detail panel, tooltips and keyboard

**Files:** Create `src/synteny/controls.ts`, `src/synteny/detail.ts`. Modify `src/style.css` (`.ak-synteny*` with `--ak-*` and `--ak-syn-*` tokens), `src/synteny/viewer.ts`. Test `tests/synteny-controls.test.ts`, `tests/synteny.spec.ts`.

**Interfaces:**
- Produces: toolbar `data-action` values `dataset`, `target-genome`, `query-genome`, `target`, `query`, `search`, `layout`, `opacity`, `min-id`, `min-len`, `strand`, `invert`, `export`, `zoom-in`, `zoom-out`; detail panel `.ak-synteny-detail` (`role="region"`, `aria-label="Alignment details"`) with spans 0-based and 1-based, length, strand, identity and source (estimate marked), mapq, and an **Open alignment** button (disabled with a title when no FASTA or no CIGAR); tooltips for ribbons (spans, %ID, exact bp) and BED (name, coordinates, strand, score); readout click copies `chr:start-end`; keys +/-, ←/→, Home, Enter, Escape, `f`, `/`; aria-live readout of the region; visible count of hidden records and features; "Synthetic data" tag when `options.label` is set.
- [ ] **Step 1:** Unit tests for control wiring and disabled states. Playwright `tests/synteny.spec.ts` on `/examples/synteny/` (page from Task 12; write now, run after Task 12): zoom with keys, flip with `f`, invert, dot plot brush moves the window, click shows detail, Open alignment shows a 2-row alignment, SVG download name, axe with zero violations in light and dark.
- [ ] **Step 2:** Run `npx vitest run tests/synteny-controls.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Add synteny toolbar, detail panel and keyboard`.

### Task 10: Opening a block

**Files:** Create `src/synteny/fai.ts`, `src/synteny/msa.ts`, `src/synteny-msa.ts` (entry). Test `tests/synteny-msa.test.ts`.

**Interfaces:**
- Consumes: `PafRecord`/record detail, cigar from Task 3 or 4, `createAlignment` from `src/model.ts`.
- Produces:
  - `parseFai(text:string):Map<string,{len:number;offset:number;lineBases:number;lineWidth:number}>` (rejects 6-column FASTQ index).
  - `readSlice(src:ByteSource,fai,contig:string,start:number,end:number):Promise<string>` with byte(p) = offset + ⌊p/lineBases⌋·lineWidth + p mod lineBases, strip `\n`/`\r`, length check.
  - `revComp(s:string):string` keeping case and IUPAC pairs (R/Y, K/M, B/V, D/H; S, W, N self).
  - `blockToAlignment(rec:{tName;tStart;tEnd;qName;qStart;qEnd;strand},tSeq:string,qSeq:string,cig:{cg?:string;cs?:string},opts?:{max?:number;center?:number}):Alignment` capped at 200,000 columns around `center`; rows `target` and `query` with `metadata.start` set to 1-based starts (query start for `-` is the qend side).
  - `openBlock(viewer:SyntenyViewer,record:number,target:AlignmentViewer):Promise<void>` in the `./synteny/msa` entry.
- [ ] **Step 1:** Tests: `.fai` slicing across a line break with 60/61 and 80/82 (CRLF) layouts; final short line; `revComp('ACGTRYKMBVDHSWNacgt')`; a `+` record with an indel gives the expected gapped rows; a `-` record with an indel gives the expected rows and query numbering (Review Focus 2); a 300,000-column block is cut to 200,000 around the center; `cs` and `cg` give the same alignment.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Open synteny blocks in the alignment viewer`.

### Task 11: Package entries and wrappers

**Files:** Create `src/synteny.ts`, `src/synteny-integration.ts`, `src/synteny-react.tsx`, `src/synteny-svelte.ts`, `src/svelte/SyntenyViewer.svelte`, `src/synteny-vue.ts`, `src/synteny-element.ts`, `src/synteny-global.ts`. Modify `package.json` (exports, sideEffects), `scripts/build.mjs`, `scripts/size-budget.json`, `knip.json`, `deno.json`, `tests/package-entries.test.ts`, `scripts/check-package.mjs`. Test `tests/synteny-integrations.test.ts`.

**Interfaces:**
- Produces: exports `./synteny`, `./synteny/react`, `./synteny/svelte`, `./synteny/vue`, `./synteny/element`, `./synteny/msa`, `./synteny-worker.js`, `./msa-synteny.global.js` (global `MsaSynteny`, worker inlined via `__MSA_SYNTENY_WORKER__`), `./svelte/SyntenyViewer.svelte`; `mountSynteny(el,props:SyntenyProps)` mirroring `mountGenome` (reload on `sources` identity change, `setOptions` when `sameOptions` is false); `<msa-synteny>` with events `synteny-ready`, `synteny-load`, `synteny-select`, `synteny-region`, `synteny-warning`, `synteny-error`. Budgets: built gzip size rounded up to 1 KiB plus 10%.
- [ ] **Step 1:** Update the expected entry list in `tests/package-entries.test.ts`; add `tests/synteny-integrations.test.ts` mirroring `tests/genome-integrations.test.ts`; SSR import test for every synteny entry in Node.
- [ ] **Step 2:** Run those tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run check && npm run check:quality && npm run build && npm run check:size && npm run check:package`. Expected: all pass.
- [ ] **Step 5:** Commit `Add synteny package entries and wrappers`.

### Task 12: Demo, docs and measurements

**Files:** Create `demo/synteny-fixtures.ts`, `examples/synteny/index.html`, `examples/synteny/main.ts`, `demo/public/synteny/` (generated synthetic PAF, `.syn`, FASTA and `.fai`, BED9), `docs/reference/synteny.md`, `scripts/synteny-benchmark.mjs`. Modify `vite.config.ts`, `README.md` (row, intro mention, screenshot `docs/screenshots/synteny.png`), `docs/USER_GUIDE.md` (section), `CHANGELOG.md`, `docs/performance.md`, `docs/source-similarity-audit.md` (SafFire entry), `CLAUDE.md` (architecture lines), demo index link. Test `tests/synteny-fixtures.test.ts`, run `tests/synteny.spec.ts`.

**Interfaces:**
- Produces: `syntheticPair(seed:number):{paf:string;targetFasta:string;queryFasta:string;targetFai:string;queryFai:string;targetBed:string;queryBed:string}` with two assemblies of contigs 5, 3 and 2 Mb, about 2,000 records with `cg` strings, one 400 kb inversion, one translocation, one tandem duplication, one gap, one query contig needing a flip, identity 90 to 100%. Deterministic per seed. The demo page loads it, labels it "Synthetic data", and also offers the prepared `.syn` built by `msa-canvas synteny prep`.
- [ ] **Step 1:** Test: same seed gives identical text; the inversion appears as `-` records covering 400 kb ± 1 kb; record count 1,800 to 2,200.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the generator, page, docs (every public export in `synteny.md`, the minimap2 command as a user step, identity formulas link, prep usage, limits, security notes), README, guide, CHANGELOG, audit entry, CLAUDE.md.
- [ ] **Step 4:** Run `npm test`, `npm run build:demo`, `AK_PORT=<free port> npx playwright test tests/synteny.spec.ts --project=chromium --project=webkit`, and the benchmark (500,000 synthetic records parse time, frame time at 20,000 ribbons, `.syn` first-view time, peak heap). Record measured numbers and the machine in `docs/performance.md`, listing any target missed. Expected: tests pass.
- [ ] **Step 5:** Commit `Add synteny demo, docs and measurements`.
