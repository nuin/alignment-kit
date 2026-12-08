# Genome browser reads track redesign (release 2a, Tasks 18 to 22)

Full design. Status: approved by the user, 2026-12-06 22:57 CST. Spec of record for the reads work in release 2a; `docs/superpowers/specs/2026-12-06-genome-browser-r2a-design.md` and the UI spec stay the authority for everything else.

## Why

The user, on the reads track of `@nuin/genome-browser` at 6 kb: "they look simple, uninspired, irrelevant", "features disappear inside the reads", "they only look better with a lot of zoom", and "IGV gives options for read displays, we should think about that".

Today `src/browser/draw/alignment.ts` draws every read as a strand-tinted 10 px bar with a pointed 3' end and draws every mismatch the same way. At 6 kb a 150 bp read is about 27 px. At a 0.6% error rate each read carries about 1 sequencing error, so errors draw as many ticks as real changes and hide them. The track has 1 color mode (strand or MAPQ), 1 sort, 3 filters and no pair, tag, quality or splice views.

A survey of 68 read display options in IGV desktop, igv.js, JBrowse 2, UCSC and 5 smaller viewers, read from their documentation only, is at `/private/tmp/claude-501/s/411063304832/scratchpad/reads/reads-options-survey.html`.

## Goals

- At every zoom where reads are drawn, a change that many reads share stands out, and a difference in 1 or 2 reads recedes.
- A click on a shared change groups the reads there by allele, with counts.
- The track offers the read views that 3 or more surveyed viewers share and that the user picked: pairs, SAM tags, base quality shading and RNA-seq junctions.
- With no option set, the track looks like mockup C. Every bundle is opt-in except quality shading, which only fades marks.

## Non-goals and anti-goals

- No variant calling, pathogenicity, ACMG, pass/fail or reportable status. Every threshold here only chooses how something is drawn (project rule).
- No read is hidden by a display rule. Only the filters the user sets hide reads, as today. A faded mark never reaches 0 opacity.
- Coverage depth numbers do not change. Insertion, deletion and junction counts are added.
- No new file formats. No CRAM. No base modifications, sort by clipping, read arcs or split views (survey: later release).

## Decided by the user

- Mockup C: quiet reads, loud shared changes, reads grouped by allele (21:32). Panel C of `/private/tmp/claude-501/s/411063304832/scratchpad/reads/mock.png`; page `.superpowers/brainstorm/33916-1796611411/content/reads-6kb.html`. The 4 bundles at 6 kb: `/private/tmp/claude-501/s/411063304832/scratchpad/reads/bundles.png`; page `.superpowers/brainstorm/33916-1796611411/content/reads-bundles.html`.
- A click starts the allele grouping, and the groups stay put while the view pans (21:33).
- The reads work is part of release 2a, after Wave 3 and before Wave 4 (21:34).
- All 4 survey bundles join it: Pairs, SAM tags, Base quality shading, RNA-seq (21:55).
- Size caps for release 2a (20:10): `index.js` and the 4 wrappers at most 94,208 bytes gzip, `browser-worker.js` at most 41,984, under the Node 22 size check.

## Approaches

1. One alignment track with more modes in its menu. Chosen: IGV desktop, igv.js and JBrowse 2 all keep pairs, tags, colors and groups as options of one track, and the browser already has one menu, one painter and one layout for reads.
2. Separate display types per view, as JBrowse 2 has pileup, SNP coverage, read arc and read cloud displays. Rejected: 4 more track kinds for the user to learn and 4 more rows in the UI spec, for the same data.
3. Junctions as their own track, as IGV desktop has. Rejected for now: a band inside the alignment track keeps counts and reads from one fetch together. A later release can split it out.

## Where the code runs (binding size limit)

`host.ts` runs `coverage()` and `layoutReads()` in the worker, and in the dynamic host chunk when `worker: false`. So counting and layout land in `browser-worker.js`, which has 5,821 bytes of room under the cap. Drawing lands in `index.js`, which has about 23,600 bytes of room.

- Worker: insertion and deletion counts, the shared mask, junction counts, the allele and tag group layouts, pair packing and pair downsampling, the tag decode used by filter and grouping, and the quality decode in `src/formats/bam.ts`.
- Main thread: drawing, the insert-size range, tag colors and the legend, which read the batch that the worker already transfers.
- Each task reports the Node 22 worker row before and after. Worker shares (gzip bytes, controller call): Task 18 2,000, Task 19 400, Task 20 1,500, Task 21 900, Task 22 700, which leaves about 300 spare.
- A task over its share first shrinks its own worker code. If it is still over, tag grouping (Task 21) builds its groups on the main thread by sorting the transferred rows, since it needs no reference. Counting stays in the worker in every case, because the worker sees every passing read and the main thread sees only the downsampled batch.
- If the worker would still pass 41,984 bytes, the task stops and reports the measured numbers. The cap is the user's decision.

## Release 1 behavior that changes

1. With no `colorBy`, reads draw quiet. Release 1 drew strand tints, and `colorBy: 'strand'` still does.
2. The pointed 3' end becomes a 1.5 px cap.
3. `Coverage.allele` (a base code where the non-reference share is 20% or more) is replaced by `Coverage.shared`. That is a bit mask under one rule: 3 or more reads and 10% or more of the depth. `tests/browser-data.test.ts:84` ("allele colors at fraction 0.2 and not at 0.19") is rewritten for the new rule.
4. Coverage stacks base colors only at shared columns. Release 1 stacked every mismatch per pixel.
5. Ruling R11 (coverage costs 21 bytes per base) becomes 29 bytes per base. `READS_MAX` stays at 1 Mb.
6. Old links and states keep working: new keys are optional, and an unknown value is dropped with the existing `badKey` report.

## Design

### Data from the worker

- `Coverage` gains `ins` and `del` (`Uint32Array`, one per column) and `shared` (`Uint8Array`). In `shared`, bits 0 to 3 are A, C, G and T, bit 4 is an insertion at that position, and bit 5 is a deletion covering that column. `insLen` (`Uint16Array`) holds the most frequent inserted length at a shared insertion.
- The shared rule: a base other than the reference in 3 or more reads and 10% or more of the reads that span the column. The same rule applies to an insertion at a position and a deletion over a column. Counts include every read that passes the filters, as depth does.
- Denominators (controller call). `depth` counts only aligned bases (M, = and X), so the reads that span a column are `depth + del` there. A base change and a deletion divide by `depth + del` at that column. An insertion sits before reference base p (the position the CIGAR walk reaches after it) and divides by `depth + del` at p - 1. The mockup's `14 bp deletion, 46%` uses this rule. Group labels and the totals in `T: 9 of 36 reads` use the same denominator.
- Without a reference sequence, base mismatches are known only from `X` operations, as today. Then only insertions and deletions can be shared, and the legend says `Load a sequence to mark shared base changes`.
- `AlignmentData` gains `junctions`: start, end, count and strand (`+`, `-` or `?`) per distinct `N` operation over all passing reads. Strand comes from the `XS:A` or `TS:A` tag when present.

### Base view (mockup C)

- Bodies use 2 new tokens, `--ak-read-fwd` and `--ak-read-rev`: a pale neutral with a faint blue or brown tint. The 3' end is a 1.5 px cap in today's edge colors at rows of 4 px and taller.
- Row heights follow the track option `readHeight` (`auto`, 10, 4 or 1; menu row `Read height`; user decision of 22:05). Auto draws 10 px rows on a 12 px pitch when `rows*12` fits the track. Otherwise the pitch is `floor(avail/rows)` clamped to 2 to 11, with rows of pitch - 1 px (2 px at a pitch of 2). When `rows*2` does not fit, rows are 1 px on a 1 px pitch and the rows past the track are hidden. Fixed 10, 4 and 1 keep the pitches 12, 5 and 1 and hide the rows past the track. Sample B at 196 px (33 rows) draws 3 px rows on a 4 px pitch.
- Under 7 px per base, a shared mark draws in full color, at least 2 px wide. Any other mark draws 1 px wide at 30% opacity. This covers mismatches, insertions and deletions.
- At 7 px per base and more, tiles and letters keep today's size and colors, and the same rule picks their strength (controller call): a shared tile fills at full color, any other tile fills at 30%, and every letter shows, in the better of `ink` and `bg` against the tile over its read body (user decision of 21:00). Quality shading multiplies the tile fill, with the same floors.
- Each shared column gets a band behind the reads, 3 px wide or 1 base wide if wider, in the change's color at 12% opacity, the height of the read area.
- Coverage: each shared column draws a 3 px bar, with the share in the change's color and the rest in `--ak-coverage`. Other columns draw the gray depth area. The height stays 34 px.
- Indel size labels: under 7 px per base, one label per shared insertion or deletion column, above the reads, such as `+3` or `14 bp`, from `insLen` or the deletion run. Single reads get no label.
- Reads with MAPQ 0 draw hollow (the outline that Color by MAPQ uses today) under every color mode except MAPQ.

### Grouping (one at a time)

- 3 groupings exist: allele at a position, tag, and Sort at center. Setting one clears the others.
- Allele grouping starts with a click on a shared change: its coverage bar, its band, or a shared mark in a read. A Variants track click still opens the variant panel. That panel gains a `Group reads here` button when an alignment track covers the position.
- The kind of change clicked sets the group key (controller call). A base change groups by the base at the column. An insertion groups by inserted length, so `+3` and `+2` are separate groups, and reads without an insertion there split into reference and other. A deletion groups reads whose deletion covers the column, wherever it starts, by deletion length. A read with both an insertion and a base change at the position joins the group of the kind clicked.
- Group order: each alternate allele with the most reads first, then the reference group. Reads with another base or a deletion there come next. Reads that do not cover the position pack below, as Sort at center packs them today.
- Labels sit at the column: `T: 9 reads`, `+3 insertion: 5 reads`, `14 bp deletion: 6 reads`, `reference C: 11 reads`. Where downsampling dropped reads they read `T: 9 of 36 reads`, with the total from the coverage counts.
- A hairline separates the groups for 120 px each side of the column. Each group's rows get a band over the same span: the change color at 8% for alternate groups and `--ak-accent-soft` for the reference group.
- A click on the same change, Esc, or `Clear` in the menu ends the grouping. A click on another shared change moves it. The grouping stays while the view pans. When the position leaves the view, rows lay out ungrouped and the labels hide.
- Keyboard: `g` on a focused alignment track groups at the shared change nearest the center line in view. `g` again clears it. The live region says `Grouped at chr1:3,001: T 12 reads, reference 19 reads; depth 31, A 0, C 19, G 0, T 12, ins 0, del 0`, which ends with the column counts, or `No shared change in view`. A position with no reads says `No reads at chr1:51`. A tag grouping says `Grouped by HP: N groups`. Esc says `Grouping cleared`.
- With View as pairs on, a pair joins the alternate group when either mate carries the change at the position. It joins the reference group when a mate covers the position without the change.

### Pairs

- `View as pairs` (check, off by default): a pair whose 2 mates are both in the fetched window and on one contig draws on one row. The mates are joined by a 1 px line in `--ak-line-strong`. A read whose mate lies outside the window draws alone with a 6 px stub toward the mate.
- Downsampling with pairs on: a pair is bucketed by its leftmost mate start, min(start, matePos), with the read-name hash both mates share. Both mates are kept or both dropped. Each mate computes the same key from its own record, so no extra fetch is needed when the leftmost mate lies left of the window (controller call).
- A read whose mate a filter removed (Minimum MAPQ, Hide secondary, Hide supplementary, the tag filter) draws alone with the 6 px stub, as a mate outside the window does (controller call).
- Color by `Insert size and orientation`. Pairs inside the expected range in LR orientation stay quiet. Shorter pairs take the `--ak-pair-short` tint and longer pairs `--ak-pair-long`. RL, LL and RR orientations take `--ak-pair-rl`, `--ak-pair-ll` and `--ak-pair-rr`, and a mate on another contig takes `--ak-pair-other`. Orientations follow SAMv1 flags 0x10 and 0x20 with the leftmost mate first. Bodies take a pale tint of the color, and the cap and pair line take the full color, so marks keep 3:1.
- Expected range: the 0.5th and 99.5th percentiles of |TLEN| over proper pairs (flag 0x2), from the first fetch with 1,000 or more of them. The main thread computes it from the batch `tlen` of each track and keeps it for the life of the track, across contig changes, because insert size belongs to the library (controller call). The menu note shows it: `Expected insert 280 to 420 bp, from 1,204 pairs`. The config keys `insertMin` and `insertMax` override it. With fewer than 1,000 proper pairs and no keys, insert size is not colored, and the menu note says `Insert size needs 1,000 proper pairs in view, or insertMin and insertMax`.
- A clicked read outlines its mate in `--ak-accent` when the mate is in view. The detail panel's Mate row stays as today.

### SAM tags

- Color by `Tag`, with a 2-character tag field. Values rank by read count in the fetch. The top 8 take palette tints, the rest gray, and reads without the tag a dashed outline. The legend lists the values.
- Group by `Tag`, with a tag field. Rows group by value across the whole view, largest group first and `no <tag>` last. Each group's label sits at the left edge: `HP 1: 214 reads`.
- Filter `Tag`, a text field such as `RG:sample1` or `HP:1,2`. Only reads whose tag equals one of the values pass. The filter applies to coverage and junction counts too, as Minimum MAPQ does.
- Tag value types: `A`, `Z` and every integer type (printed as an integer) and `f`. A `B` array never matches and is never colored.
- The share link carries the tag names and filter values. The Share panel's `In the link` list gains `Read filters and tag values`, because tag values (sample or read-group names) come from file content.

### Base quality shading

- `src/formats/bam.ts` decodes base qualities into `qual` (`Uint8Array`, offsets as `seqOff`). The value 0xFF (missing) counts as quality 40.
- `Shade by base quality` (check, on by default): a mismatch mark's opacity is multiplied by `clamp((q - 5) / 15, 0.2, 1)`. Floors: a shared mark keeps at least 60% opacity, and any other mark at least 10%. The quality factor only fades marks, and it never changes counts or the shared rule.

### RNA-seq

- `Show junctions` (Auto, On or Off; Auto shows the band when the window holds a junction): a 40 px band between coverage and reads. Each junction is an arc from its start to its end. Height and line width (1 to 4 px) scale with the log of the count, and the count label sits at the top when the arc is 24 px or wider. `+` arcs take `--ak-strand-fwd-edge`, `-` arcs `--ak-strand-rev-edge`, and `?` arcs `--ak-muted`.
- A click on an arc opens the detail panel: `Junction chr1:900-2,400`, `Reads 41`, `Strand +`, and the intron length.
- Color by `First-of-pair strand`: a read's strand, flipped when it is the second mate (flag 0x80), drawn with today's strand tints.

### Menu, session keys and config

- The Alignment menu lists:
  - Display.
  - Color by: None (default), Strand, First-of-pair strand, MAPQ, Insert size and orientation, Tag.
  - Group by: None, Allele at a position (shows `Grouped at chr1:3,001` and `Clear`), Tag.
  - Sort at center.
  - View as pairs, Shade by base quality and Show junctions.
  - The Filters section with a new Tag filter field.
- New `TrackConfig` and session keys: `colorBy` (adds `firstOfPair`, `pairs`, `tag`; `None` deletes it), `colorTag`, `group` (position, 1-based), `groupBy` (`tag`), `groupTag`, `pairs`, `quality` (false turns shading off), `junctions` (`on` or `off`; Auto deletes it), `filterTag`, `insertMin`, `insertMax`.

### Readout, legend and accessibility

- The pointer readout over an alignment track's coverage gives depth and the A, C, G, T, insertion and deletion counts. Under 560 px, where the readout is hidden, the `g` announcement and the detail panel give the same counts.
- The legend gains: shared change, single-read change, the 2 quiet bodies, and the colors of the active mode (pair colors, tag values, junction strands).
- Marks stay 3:1 or more against every body fill, quiet and pale tints alike. Task 14 updates the UI spec section 1 exception, the Alignment menu row and the keyboard map (`g`).

## Constraints

- The size caps above, and the CSS at most 14,336 bytes gzip.
- R15: no edits to `src/genome/bgzf.ts`, `tabix.ts`, `contigs.ts` or `source.ts`. `src/formats/bam.ts` may change.
- Clean room: SAMv1 sections 1.4 (flags, TLEN, RNEXT, PNEXT), 4.2 (BAM record: seq, qual, tags) and SAMtags (HP, RG, TS) are the sources. No code from igv.js, JBrowse 2, @gmod, htslib or UCSC kent. The survey read documentation only.
- Messages follow the Msg rules and the Task 13 audit. New browser messages are separate exports listed in `src/browser/msgs.ts`.

## Fixtures

- A synthetic BAM with pairs (normal, short, long, RL, LL, RR, other contig), HP and RG tags, qualities with low-quality errors, and `N` operations with `XS:A`. It is written by `scripts/browser-fixtures.sh` with samtools, from a seeded generator, and hashed like the release 1 fixtures.
- Check whether the demo BAM (`demo/public/genome/` or `examples/browser`) has pairs, tags, qualities and splices. If it lacks them, Task 16 decides whether the demo gains a second BAM.

## Tasks

- Task 18: data from the worker, the base view, allele grouping, labels, readout and legend.
- Task 19: base quality decode and shading.
- Task 20: pairs.
- Task 21: SAM tags.
- Task 22: RNA-seq.
- They run in order. Each one edits `draw/alignment.ts`, `data/alignment.ts` and the menu, and each reports the worker and `index.js` rows. Tasks 14 to 16 get new brief lines for the UI spec, the reference docs, the guide and the demo.

## Left to the builder

- The hex values of the new tokens, light and dark, within the 3:1 rule for marks.
- How the worker stores junctions and inserted lengths.
- Hit testing for clicks on bands, marks and arcs.
- The tag palette of 8 tints.

## Tests (for the plan)

- The shared rule: 2 reads of 20 is not shared, 3 of 20 is shared, and 3 of 40 is not. The same for insertions and deletions, and for no reference.
- Insertion, deletion and junction counts against hand-built batches.
- Group order and labels for an SNV, an insertion and a deletion, with pairs on and off and with downsampling.
- Painter recordings:
  - a shared mark is 2 px at full color;
  - a single-read mark is 1 px at 30%;
  - quality floors hold at 60% and 10%;
  - tiles at 7 px per base are unchanged;
  - MAPQ 0 reads draw hollow;
  - pair colors follow orientation and insert size;
  - tag colors follow the top 8 values.
- Pair downsampling keeps or drops both mates together.
- The insert range: the percentiles, the 1,000-pair minimum, and the config override.
- The tag filter applies to coverage, matches `A`, `Z`, integer and `f` values, and skips `B` arrays.
- Session round trip for every new key, the Clear paths, and `g` with its announcement.
- Worker and `index.js` rows under the caps after each task.
