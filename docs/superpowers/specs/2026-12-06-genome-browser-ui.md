# Genome browser release 1: UI design spec

For the builder of `@nuin/genome-browser`. The mockups are `2026-12-06-genome-browser-ui.html` beside this file (9 screens, light and dark, 1440 and 400 px). Token contrast ratios are also in `2026-12-06-genome-browser-ui-tokens.md`. This spec states every value the mockups use. A choice the user did not make carries "(my call)".

The user decided: Tailwind CSS at build time, a top-level product UI, the screens of the design spec. Everything else below is (my call) unless it quotes the design spec or the plan.

## 1. Tokens

All values are custom properties on `.ak-browser`. The first row group has the same names and values as `src/style.css`. One value differs: light `--ak-warn` is `#8a5200` (sibling `#b96f00` is 3.6:1 as text) (my call). `--ak-control` is 28px (siblings 32px) and `--ak-gutter` is 152px (siblings 230px), because a browser stacks many tracks (my call).

| Token | Light | Dark | Use | Contrast, light | Contrast, dark |
|---|---|---|---|---|---|
| `--ak-bg` | `#fff` | `#172333` | Track, panel and dialog background | n/a | n/a |
| `--ak-panel` | `#f6f8fb` | `#1d2b3c` | Label column, ruler head, footer, command blocks | n/a | n/a |
| `--ak-ink` | `#243447` | `#e3ecf5` | Text. The only text color drawn over a highlighted region | 12.67 on bg, 11.91 on panel, 11.12 on hover, 11.46 on danger-bg, 11.81 on warn-bg, 9.26 on strand-fwd, 8.51 on strand-rev, 10.54 on highlight | 13.27 on bg, 12.02 on panel, 9.18 on hover, 12.48 on danger-bg, 11.23 on warn-bg, 8.90 on strand-fwd, 8.48 on strand-rev, 7.25 on highlight |
| `--ak-muted` | `#586b80` | `#a5b7c8` | Secondary text, axis labels, icons, pointer line, read links | 5.48 on bg, 5.15 on panel, 4.81 on hover | 7.71 on bg, 6.98 on panel, 5.33 on hover |
| `--ak-line` | `#d7e0e7` | `#354356` | Hairlines between tracks and sections (decorative) | 1.34 on bg | 1.58 on bg |
| `--ak-line-strong` | `#bfd0e0` | `#4d6078` | Root border, popover border, minor ruler ticks (decorative) | 1.58 on bg | 2.46 on bg |
| `--ak-control-line` | `#8091a3` | `#6f849c` | Borders of inputs, outline buttons, checkboxes and segmented controls; major ruler ticks; center line | 3.23 on bg, 3.04 on panel | 4.12 on bg, 3.73 on panel |
| `--ak-accent` | `#2463a6` | `#82b5ef` | Focus ring, primary button, checked box, links, selected segment | 6.16 on bg, 5.79 on panel, 5.32 on accent-soft over bg | 7.40 on bg, 6.70 on panel, 5.17 on accent-soft over bg |
| `--ak-accent-soft` | `#2463a61a` | `#82b5ef2e` | Selected feature fill, pressed button, selected segment, drop target | n/a | n/a |
| `--ak-on-accent` | `#fff` | `#10203a` | Text and check mark on accent | 6.16 on accent | 7.60 on accent |
| `--ak-hover` | `#eaf1f8` | `#293e55` | Hover fill of buttons, rows and menu items | n/a | n/a |
| `--ak-danger` | `#9b2843` | `#ff9fb2` | Error code chip, alert icon, Remove track | 7.56 on bg, 6.83 on danger-bg | 8.19 on bg, 7.70 on danger-bg |
| `--ak-danger-bg` | `#fff0f1` | `#3a1f2a` | Fill of the error chip and the alert tile | n/a | n/a |
| `--ak-warn` | `#8a5200` | `#f0b04a` | Truncated chip, synthetic chip, local file notice | 6.39 on bg, 5.95 on warn-bg, 6.00 on panel | 8.31 on bg, 7.04 on warn-bg, 7.53 on panel |
| `--ak-warn-bg` | `#fff6e5` | `#3a2d14` | Fill behind warn chips and the reopen notice | n/a | n/a |
| `--ak-scrim` | `#17273752` | `#060b12a6` | Layer under dialogs and the shortcuts sheet | n/a | n/a |
| `--ak-base-a` | `#098474` | `#05e2b1` | Base A: letter, tile, mismatch tick, allele bar | 4.60 on bg, 3.36 on strand-fwd, 3.09 on strand-rev, 3.37 on coverage at 30% over bg | 9.45 on bg, 6.34 on strand-fwd, 6.04 on strand-rev, 6.10 on coverage at 30% over bg |
| `--ak-base-c` | `#1e35c5` | `#1f8eff` | Base C | 8.86 on bg, 6.47 on strand-fwd, 5.95 on strand-rev, 6.48 on coverage at 30% over bg | 4.81 on bg, 3.23 on strand-fwd, 3.07 on strand-rev, 3.10 on coverage at 30% over bg |
| `--ak-base-g` | `#b05a00` | `#fbaf29` | Base G | 4.87 on bg, 3.56 on strand-fwd, 3.27 on strand-rev, 3.57 on coverage at 30% over bg | 8.50 on bg, 5.70 on strand-fwd, 5.43 on strand-rev, 5.49 on coverage at 30% over bg |
| `--ak-base-t` | `#9d001a` | `#fe4b4f` | Base T | 8.58 on bg, 6.27 on strand-fwd, 5.76 on strand-rev, 6.27 on coverage at 30% over bg | 4.78 on bg, 3.21 on strand-fwd, 3.05 on strand-rev, 3.08 on coverage at 30% over bg |
| `--ak-base-n` | `#445060` | `#8994a7` | Base N | 8.20 on bg, 5.99 on strand-fwd, 5.50 on strand-rev, 6.00 on coverage at 30% over bg | 5.18 on bg, 3.47 on strand-fwd, 3.31 on strand-rev, 3.34 on coverage at 30% over bg |
| `--ak-strand-fwd` | `#d0ddf5` | `#2b3f5e` | Forward read body, and strand under 12 px per read. Under 3:1 by design: see the exception below | 1.37 on bg | 1.49 on bg |
| `--ak-strand-rev` | `#e3d1ba` | `#523d33` | Reverse read body, and strand under 12 px per read. Under 3:1 by design: see the exception below | 1.49 on bg | 1.57 on bg |
| `--ak-strand-fwd-edge` | `#6583b4` | `#6d8fc4` | Cap at the 3' end of a forward read in rows of 4 px and taller: 1.5 px wide, or the read's width if narrower | 3.85 on bg, 2.81 on strand-fwd, 3.21 on read-fwd | 4.81 on bg, 3.23 on strand-fwd, 4.04 on read-fwd |
| `--ak-strand-rev-edge` | `#b0764f` | `#bd8763` | Cap at the 3' end of a reverse read in rows of 4 px and taller | 3.78 on bg, 2.54 on strand-rev, 3.14 on read-rev | 5.14 on bg, 3.28 on strand-rev, 4.39 on read-rev |
| `--ak-read-fwd` | `#e6ebf2` | `#26303f` | Quiet forward read body, the default. Under 3:1 by design: see the exception below | 1.20 on bg | 1.19 on bg |
| `--ak-read-rev` | `#efe9e3` | `#332d2b` | Quiet reverse read body, the default. Under 3:1 by design | 1.20 on bg | 1.17 on bg |
| `--ak-pair-short` | `#2051d6` | `#3d6acc` | Color by insert size and orientation, insert shorter than expected: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 6.54 on bg | 3.12 on bg |
| `--ak-pair-long` | `#b86e8d` | `#d68baa` | Color by insert size and orientation, insert longer than expected: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 3.71 on bg | 6.14 on bg |
| `--ak-pair-rl` | `#2c6600` | `#338500` | Color by insert size and orientation, RL orientation: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 6.98 on bg | 3.39 on bg |
| `--ak-pair-ll` | `#225970` | `#37777a` | Color by insert size and orientation, LL orientation: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 7.69 on bg | 3.08 on bg |
| `--ak-pair-rr` | `#a77af5` | `#ce80ff` | Color by insert size and orientation, RR orientation: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 3.11 on bg | 6.16 on bg |
| `--ak-pair-other` | `#cc820a` | `#b8a412` | Color by insert size and orientation, mate on another contig: the cap and the pair line at full color. The body is this color at 25% over bg, a pale tint under 3:1 by design | 3.10 on bg | 6.31 on bg |
| `--ak-tag-1` | `#bfe6ff` | `#1e3a56` | Color by Tag: body of a read whose tag value ranks 1st by read count. Under 3:1 by design | 1.31 on bg | 1.35 on bg |
| `--ak-tag-2` | `#ffd3bb` | `#512d1c` | Color by Tag: body of a read whose tag value ranks 2nd by read count. Under 3:1 by design | 1.37 on bg | 1.32 on bg |
| `--ak-tag-3` | `#c1efc9` | `#1f4127` | Color by Tag: body of a read whose tag value ranks 3rd by read count. Under 3:1 by design | 1.28 on bg | 1.39 on bg |
| `--ak-tag-4` | `#fdd1f8` | `#492c47` | Color by Tag: body of a read whose tag value ranks 4th by read count. Under 3:1 by design | 1.34 on bg | 1.31 on bg |
| `--ak-tag-5` | `#f0e2ad` | `#42370d` | Color by Tag: body of a read whose tag value ranks 5th by read count. Under 3:1 by design | 1.30 on bg | 1.35 on bg |
| `--ak-tag-6` | `#aaf0f4` | `#004144` | Color by Tag: body of a read whose tag value ranks 6th by read count. Under 3:1 by design | 1.27 on bg | 1.39 on bg |
| `--ak-tag-7` | `#ffcfce` | `#532a2b` | Color by Tag: body of a read whose tag value ranks 7th by read count. Under 3:1 by design | 1.39 on bg | 1.31 on bg |
| `--ak-tag-8` | `#dcdcff` | `#353356` | Color by Tag: body of a read whose tag value ranks 8th by read count. Under 3:1 by design | 1.34 on bg | 1.33 on bg |
| `--ak-coverage` | `#7f8ea0` | `#7689a0` | Coverage histogram: top line at full strength, fill at 30% | 3.34 on bg | 4.42 on bg |
| `--ak-allele` | `#6d1ebb` | `#b58cff` | Non-reference allele that is not one base (indel) | 8.22 on bg | 6.16 on bg |
| `--ak-mismatch` | `#101a24` | `#ffffff` | Kept for contrast tests; reads no longer draw it | 17.57 on bg, 12.84 on strand-fwd, 11.79 on strand-rev | 15.85 on bg, 10.63 on strand-fwd, 10.13 on strand-rev |
| `--ak-insertion` | `#6d1ebb` | `#b58cff` | Insertion mark in reads | 8.22 on bg, 6.01 on strand-fwd, 5.52 on strand-rev | 6.16 on bg, 4.13 on strand-fwd, 3.93 on strand-rev |
| `--ak-deletion` | `#243447` | `#e3ecf5` | Deletion line in reads, with the length | 12.67 on bg, 9.26 on strand-fwd, 8.51 on strand-rev | 13.27 on bg, 8.90 on strand-fwd, 8.48 on strand-rev |
| `--ak-softclip` | `#8794a5` | `#7688a0` | Soft-clipped read ends (hidden by default) | 3.08 on bg | 4.38 on bg |
| `--ak-signal-pos` | `#167f8c` | `#45c4cf` | Signal above zero | 4.72 on bg | 7.59 on bg |
| `--ak-signal-neg` | `#b05e18` | `#f09a55` | Signal below zero | 4.71 on bg | 7.14 on bg |
| `--ak-series-1` | `#167f8c` | `#45c4cf` | Source 1 of a multi-signal track | 4.72 on bg | 7.59 on bg |
| `--ak-series-2` | `#15068a` | `#5761ff` | Source 2 of a multi-signal track | 14.74 on bg | 3.44 on bg |
| `--ak-series-3` | `#ed5f18` | `#db2a3d` | Source 3 of a multi-signal track | 3.36 on bg | 3.33 on bg |
| `--ak-series-4` | `#7b2bcf` | `#7b6e8d` | Source 4 of a multi-signal track | 6.80 on bg | 3.36 on bg |
| `--ak-series-5` | `#7581e6` | `#d9daff` | Source 5 of a multi-signal track | 3.48 on bg | 11.64 on bg |
| `--ak-series-6` | `#53446e` | `#a183ea` | Source 6 of a multi-signal track | 8.68 on bg | 5.25 on bg |
| `--ak-series-7` | `#0a5e14` | `#6fb511` | Source 7 of a multi-signal track | 8.00 on bg | 6.26 on bg |
| `--ak-series-8` | `#482204` | `#d6a58a` | Source 8 of a multi-signal track | 13.94 on bg | 7.25 on bg |
| `--ak-var-snv` | `#0682f8` | `#7ea9fc` | Variant class SNV, tick | 3.78 on bg | 6.77 on bg |
| `--ak-var-mnv` | `#309f9b` | `#85c4b2` | Variant class MNV, double tick | 3.20 on bg | 7.95 on bg |
| `--ak-var-ins` | `#6d1ebb` | `#995cf6` | Variant class insertion, caret; arc class `dup` (arc, stub, CI bar) | 8.22 on bg | 3.94 on bg |
| `--ak-var-del` | `#d07310` | `#e8a628` | Variant class deletion, bracket; arc class `del` | 3.42 on bg | 7.49 on bg |
| `--ak-var-sv` | `#6b0159` | `#e62497` | Variant class symbolic SV, outlined bar; arc class `inv` | 11.84 on bg | 3.82 on bg |
| `--ak-var-bnd` | `#626262` | `#dfe9f5` | Variant class BND, flag; arc class `bnd`: breakend pairs, BEDPE rows and single breakends | 6.10 on bg | 12.92 on bg |
| `--ak-gt-ref` | `#818174` | `#7d7268` | Call class hom ref, a cell of the sample matrix | 3.71 on panel | 3.06 on panel |
| `--ak-gt-het` | `#803009` | `#efc37e` | Call class het ref/alt, a cell of the sample matrix | 8.42 on panel | 8.73 on panel |
| `--ak-gt-alt` | `#534ef5` | `#a098c1` | Call class hom alt, a cell of the sample matrix | 5.23 on panel | 5.30 on panel |
| `--ak-gt-mixed` | `#1d565f` | `#26dafe` | Call class het alt/alt, a cell of the sample matrix | 7.74 on panel | 8.57 on panel |
| `--ak-gt-part` | `#9f40a8` | `#bc41c8` | Call class partial call, a cell of the sample matrix | 5.23 on panel | 3.23 on panel |
| `--ak-gene` | `#a63d59` | `#e58aa3` | Gene and intron line, strand chevrons, density line | 6.12 on bg | 6.41 on bg |
| `--ak-cds` | `#a63d59` | `#e58aa3` | CDS block | 6.12 on bg | 6.41 on bg |
| `--ak-utr` | `#c27489` | `#a8647a` | UTR block, half height; legend swatch on the footer | 3.41 on bg, 3.21 on panel | 3.60 on bg, 3.26 on panel |
| `--ak-selection` | `#2463a6` | `#82b5ef` | Outline of the selected feature, overview lens, extent on the ruler | 6.16 on bg | 7.40 on bg |
| `--ak-highlight` | `#ffe9a8` | `#5a4a14` | Fill of a highlighted region, under the data. Text over it is ink. Muted text keeps a bg chip | n/a | n/a |
| `--ak-codon-start` | `#b9e0f2` | `#1d5a78` | Start codon block (`ATG`) of a translation row. The amino acid letter on it is ink | 9.06 for ink on it | 6.31 for ink on it |
| `--ak-codon-stop` | `#f5cf8f` | `#7a5614` | Stop codon block (`*`) of a translation row. The letter on it is ink | 8.57 for ink on it | 5.55 for ink on it |
| `--ak-band` | `#44566b` | `#c3d2e2` | Ideogram band of a `gpos` stain, at alpha 0.25 to 1 by the stain; `gpos100` is alpha 1 | 7.53 on bg | 10.30 on bg |
| `--ak-band-acen` | `#b4566c` | `#e0899c` | Ideogram centromere (`acen`): 2 triangles that meet at the centromere point | 4.68 on bg | 6.21 on bg |
| `--ak-band-var` | `#8b97a6` | `#6b7a8c` | Ideogram `gvar` band, and the 3 px bar of a `stalk` band | 2.97 on bg | 3.61 on bg |
| `--ak-mod-m` | `#8f1823` | `#de3a56` | Color by base modifications: a 5mC call at or above the cutoff, on the read and in the strip | 7.51 on read-rev | 3.07 on read-fwd |
| `--ak-mod-h` | `#7438e9` | `#c7a0d8` | Color by base modifications: a 5hmC call at or above the cutoff, on the read and in the strip | 5.00 on read-rev | 5.99 on read-fwd |
| `--ak-mod-a` | `#469478` | `#c0fdc0` | Color by base modifications: a 6mA call at or above the cutoff, on the read and in the strip | 3.02 on read-rev | 11.45 on read-fwd |
| `--ak-mod-other` | `#a85207` | `#fe991a` | Color by base modifications: a call of any other code at or above the cutoff, on the read and in the strip | 4.50 on read-rev | 6.21 on read-fwd |
| `--ak-mod-low` | `#0c3a93` | `#3c6ef9` | Color by base modifications: a call under the cutoff, and the strip fill above the bars | 8.54 on read-rev | 3.04 on read-fwd |
| `--ak-shadow` | `0 8px 28px #17273733` | `0 8px 28px #0009` | Popovers, menus, sheets | n/a | n/a |
| `--ak-shadow-sm` | `0 1px 3px #17273714` | `0 1px 3px #0006` | Pointer readout | n/a | n/a |
| `--ak-font` | `"Alignment Sans","Source Sans 3",system-ui,sans-serif` | `same` | UI text and coordinates (tabular figures) | n/a | n/a |
| `--ak-mono` | `ui-monospace,"SF Mono",Menlo,Consolas,monospace` | `same` | Commands, URLs, file text, base letters | n/a | n/a |
| `--ak-text-xs` | `11px` | `same` | Sub lines, axis labels, notes, tables, chips. The smallest UI text | n/a | n/a |
| `--ak-text-sm` | `12px` | `same` | Default UI text | n/a | n/a |
| `--ak-text-md` | `13px` | `same` | Dialog and panel titles | n/a | n/a |
| `--ak-text-lg` | `17px` | `same` | Feature name in the detail panel | n/a | n/a |
| `--ak-radius-sm` | `3px` | `same` | Chips, menu items, checkboxes | n/a | n/a |
| `--ak-radius` | `5px` | `same` | Buttons, inputs | n/a | n/a |
| `--ak-radius-lg` | `10px` | `same` | Root, popovers, sheets | n/a | n/a |
| `--ak-control` | `28px` | `same` | Height of buttons and inputs. 44px when data-pointer=coarse | n/a | n/a |
| `--ak-gutter` | `152px` | `same` | Label column. 120px from 560 to 767 px, 0 under 560 px | n/a | n/a |
| `--ak-detail` | `296px` | `same` | Detail panel width. 336px at 1280 px and wider | n/a | n/a |

### Exception: read bodies

`--ak-strand-fwd` and `--ak-strand-rev` sit at 1.37 and 1.49:1 in light, 1.49 and 1.57:1 in dark. That is under the 3:1 graphic minimum (my call). A pale body lets every mark on a read reach 3:1 or more.

The quiet bodies `--ak-read-fwd` and `--ak-read-rev` (the default look), the 6 pale pair tints (`--ak-pair-*` at 25% over the background) and the 8 tag tints take the same exception, all under 3:1 by design. A pale body keeps every mark on it at 3:1 or more. The table gives the ratio of each mark on each body, in the order A, C, G, T, N, insertion, deletion, mismatch, measured from `src/browser/style.css` by `tests/docs-genome-browser.test.ts`. It has 20 bodies per theme: the 2 quiet bodies, the 2 strand tints, the 6 pair tints, the 8 tag tints, `tag-other` (the gray body of a tag value past the 8th, `--ak-coverage` at 25% over the background) and `bg` (a hollow MAPQ 0 read, or a read without the tag under Color by Tag, which has the background under its tiles). On the tag tints the weakest mark is base A on `tag-7` at 3.30:1 in light and base T on `tag-3` at 3.44:1 in dark.

The letter of a base tile follows the user decision of 21:00, which replaces rulings C22 and C29. A tile at full opacity draws its 9 px letter in `bg`. A tile below full opacity is mixed over the body of its read, per sRGB channel. Its letter always shows, in the one of `ink` and `bg` with the higher contrast against that mix, with no lowest ratio; the worst case is 3.58:1 at the 60% floor. `letter` in `src/browser/draw/alignment.ts` measures this at draw time from the colors in use, so a host theme gets its own result. It reads hex colors of 3 or 6 digits and `rgb()` and `rgba()` colors; a color it cannot read gives `ink`.

The sixth column is the ink letter on a tile at 30%, the strength of a single-read tile. Ink is the better color there on every body, at 4.81:1 or more in light and 4.76:1 or more in dark, and at the 10% floor of quality shading it reads 7.02:1 or more. Every single-read tile keeps its letter. The last column is a shared tile at its quality floor of 60%: for each base the letter color (`ink` or `bg`) and the higher of the 2 ratios, cut to 2 decimals. All 100 cells in light and all 100 in dark draw a letter. A shared tile with base quality 20 or more is at full opacity and always has its letter.

| Body | Theme | Color | Body against background | A, C, G, T, N, insertion, deletion, mismatch on the body | Ink letter on a 30% tile over the body | Letter on a 60% tile over the body |
|---|---|---|---|---|---|---|
| `read-fwd` | light | `#e6ebf2` | 1.20 on bg | 3.84 7.39 4.07 7.16 6.84 6.87 10.58 14.67 | 5.85 to 7.29 | A ink 4.84, C bg 3.73, G ink 4.71, T bg 4.26, N ink 3.82 |
| `read-rev` | light | `#efe9e3` | 1.20 on bg | 3.82 7.35 4.05 7.12 6.80 6.83 10.52 14.59 | 5.83 to 7.26 | A ink 4.80, C bg 3.77, G ink 4.71, T bg 4.23, N ink 3.79 |
| `strand-fwd` | light | `#d0ddf5` | 1.37 on bg | 3.36 6.47 3.56 6.27 5.99 6.01 9.26 12.84 | 5.19 to 6.56 | A ink 4.58, C bg 4.01, G ink 4.35, T bg 4.65, N bg 3.58 |
| `strand-rev` | light | `#e3d1ba` | 1.49 on bg | 3.09 5.95 3.27 5.76 5.50 5.52 8.51 11.79 | 4.89 to 6.10 | A ink 4.30, C bg 4.30, G ink 4.27, T bg 4.68, N bg 3.74 |
| `pair-short` | light | `#c7d4f5` | 1.48 on bg | 3.10 5.97 3.29 5.78 5.53 5.55 8.55 11.85 | 4.81 to 6.18 | A ink 4.38, C bg 4.15, G ink 4.18, T bg 4.83, N bg 3.72 |
| `pair-long` | light | `#eddbe3` | 1.33 on bg | 3.47 6.68 3.68 6.47 6.18 6.20 9.56 13.25 | 5.40 to 6.69 | A ink 4.57, C bg 3.99, G ink 4.51, T bg 4.40, N ink 3.61 |
| `pair-rl` | light | `#cad9bf` | 1.48 on bg | 3.11 5.99 3.29 5.79 5.54 5.56 8.56 11.87 | 4.84 to 6.16 | A ink 4.38, C bg 4.23, G ink 4.22, T bg 4.83, N bg 3.72 |
| `pair-ll` | light | `#c8d6db` | 1.49 on bg | 3.09 5.95 3.27 5.76 5.50 5.52 8.51 11.79 | 4.82 to 6.14 | A ink 4.37, C bg 4.23, G ink 4.21, T bg 4.85, N bg 3.72 |
| `pair-rr` | light | `#e9defd` | 1.29 on bg | 3.58 6.89 3.79 6.67 6.37 6.40 9.85 13.66 | 5.51 to 6.87 | A ink 4.65, C bg 3.86, G ink 4.55, T bg 4.37, N ink 3.67 |
| `pair-other` | light | `#f2e0c2` | 1.29 on bg | 3.55 6.84 3.76 6.62 6.33 6.35 9.79 13.57 | 5.52 to 6.83 | A ink 4.62, C bg 3.99, G ink 4.59, T bg 4.34, N ink 3.66 |
| `tag-1` | light | `#bfe6ff` | 1.31 on bg | 3.50 6.74 3.71 6.53 6.24 6.26 9.64 13.37 | 5.29 to 6.86 | A ink 4.69, C bg 3.89, G ink 4.40, T bg 4.64, N ink 3.62 |
| `tag-2` | light | `#ffd3bb` | 1.37 on bg | 3.35 6.45 3.55 6.24 5.97 5.99 9.22 12.79 | 5.34 to 6.55 | A ink 4.42, C bg 4.14, G ink 4.47, T bg 4.40, N bg 3.61 |
| `tag-3` | light | `#c1efc9` | 1.28 on bg | 3.61 6.94 3.82 6.72 6.42 6.45 9.93 13.77 | 5.40 to 7.02 | A ink 4.79, C bg 3.92, G ink 4.52, T bg 4.59, N ink 3.69 |
| `tag-4` | light | `#fdd1f8` | 1.34 on bg | 3.43 6.60 3.63 6.39 6.11 6.13 9.44 13.10 | 5.40 to 6.61 | A ink 4.48, C bg 4.00, G ink 4.50, T bg 4.34, N ink 3.58 |
| `tag-5` | light | `#f0e2ad` | 1.30 on bg | 3.55 6.83 3.76 6.61 6.32 6.34 9.77 13.54 | 5.49 to 6.81 | A ink 4.63, C bg 4.02, G ink 4.57, T bg 4.39, N ink 3.62 |
| `tag-6` | light | `#aaf0f4` | 1.27 on bg | 3.61 6.95 3.82 6.73 6.43 6.45 9.94 13.79 | 5.35 to 7.08 | A ink 4.81, C bg 3.83, G ink 4.42, T bg 4.72, N ink 3.68 |
| `tag-7` | light | `#ffcfce` | 1.39 on bg | 3.30 6.36 3.50 6.15 5.88 5.90 9.09 12.61 | 5.27 to 6.46 | A ink 4.37, C bg 4.12, G ink 4.45, T bg 4.41, N bg 3.62 |
| `tag-8` | light | `#dcdcff` | 1.34 on bg | 3.45 6.63 3.65 6.42 6.14 6.16 9.49 13.16 | 5.32 to 6.70 | A ink 4.57, C bg 3.93, G ink 4.43, T bg 4.51, N ink 3.59 |
| `tag-other` | light | `#dfe3e7` | 1.29 on bg | 3.57 6.87 3.78 6.65 6.35 6.38 9.82 13.62 | 5.48 to 6.85 | A ink 4.68, C bg 3.88, G ink 4.54, T bg 4.44, N ink 3.67 |
| `bg` | light | `#ffffff` | 1.00 on bg | 4.60 8.86 4.87 8.58 8.20 8.22 12.67 17.57 | 6.87 to 8.42 | A ink 5.32, C ink 3.76, G ink 5.20, T bg 3.81, N ink 4.24 |
| `read-fwd` | dark | `#26303f` | 1.19 on bg | 7.94 4.04 7.14 4.02 4.35 5.17 11.15 13.32 | 5.70 to 7.90 | A bg 4.56, C ink 4.76, G bg 4.19, T ink 5.03, N ink 4.45 |
| `read-rev` | dark | `#332d2b` | 1.17 on bg | 8.07 4.11 7.26 4.08 4.42 5.26 11.34 13.54 | 5.88 to 7.75 | A bg 4.48, C ink 4.87, G bg 4.22, T ink 4.93, N ink 4.46 |
| `strand-fwd` | dark | `#2b3f5e` | 1.49 on bg | 6.34 3.23 5.70 3.21 3.47 4.13 8.90 10.63 | 4.82 to 6.86 | A bg 4.92, C ink 4.33, G bg 4.47, T ink 4.73, N ink 4.08 |
| `strand-rev` | dark | `#523d33` | 1.57 on bg | 6.04 3.07 5.43 3.05 3.31 3.93 8.48 10.13 | 4.78 to 6.34 | A bg 4.83, C ink 4.42, G bg 4.67, T ink 4.39, N ink 4.02 |
| `pair-short` | dark | `#213559` | 1.30 on bg | 7.29 3.71 6.56 3.69 3.99 4.75 10.23 12.22 | 5.31 to 7.61 | A bg 4.70, C ink 4.55, G bg 4.24, T ink 4.98, N ink 4.31 |
| `pair-long` | dark | `#473d51` | 1.55 on bg | 6.09 3.10 5.48 3.08 3.34 3.97 8.56 10.22 | 4.83 to 6.37 | A bg 4.87, C ink 4.33, G bg 4.61, T ink 4.47, N ink 4.01 |
| `pair-rl` | dark | `#1e3c26` | 1.31 on bg | 7.24 3.68 6.51 3.66 3.97 4.72 10.17 12.14 | 5.20 to 7.61 | A bg 4.77, C ink 4.61, G bg 4.32, T ink 5.02, N ink 4.30 |
| `pair-ll` | dark | `#1f3845` | 1.29 on bg | 7.32 3.73 6.59 3.70 4.01 4.77 10.28 12.28 | 5.28 to 7.64 | A bg 4.72, C ink 4.54, G bg 4.25, T ink 5.01, N ink 4.31 |
| `pair-rr` | dark | `#453a66` | 1.55 on bg | 6.11 3.11 5.50 3.09 3.34 3.98 8.58 10.24 | 4.92 to 6.40 | A bg 4.86, C ink 4.35, G bg 4.57, T ink 4.49, N ink 4.02 |
| `pair-other` | dark | `#3f432b` | 1.55 on bg | 6.11 3.11 5.50 3.09 3.35 3.98 8.58 10.25 | 4.76 to 6.50 | A bg 4.90, C ink 4.38, G bg 4.66, T ink 4.51, N ink 4.01 |
| `tag-1` | dark | `#1e3a56` | 1.35 on bg | 6.98 3.55 6.28 3.53 3.82 4.55 9.80 11.70 | 5.14 to 7.49 | A bg 4.80, C ink 4.48, G bg 4.30, T ink 4.98, N ink 4.24 |
| `tag-2` | dark | `#512d1c` | 1.32 on bg | 7.19 3.66 6.47 3.64 3.94 4.68 10.09 12.06 | 5.38 to 7.39 | A bg 4.49, C ink 4.86, G bg 4.43, T ink 4.58, N ink 4.32 |
| `tag-3` | dark | `#1f4127` | 1.39 on bg | 6.79 3.46 6.11 3.44 3.72 4.43 9.54 11.39 | 5.00 to 7.34 | A bg 4.88, C ink 4.50, G bg 4.40, T ink 4.92, N ink 4.19 |
| `tag-4` | dark | `#492c47` | 1.31 on bg | 7.22 3.67 6.49 3.65 3.95 4.70 10.14 12.11 | 5.50 to 7.19 | A bg 4.50, C ink 4.71, G bg 4.39, T ink 4.62, N ink 4.33 |
| `tag-5` | dark | `#42370d` | 1.35 on bg | 7.02 3.57 6.32 3.55 3.84 4.57 9.86 11.77 | 5.27 to 7.11 | A bg 4.65, C ink 4.74, G bg 4.47, T ink 4.66, N ink 4.25 |
| `tag-6` | dark | `#004144` | 1.39 on bg | 6.81 3.46 6.12 3.44 3.73 4.44 9.56 11.42 | 4.95 to 7.90 | A bg 4.91, C ink 4.43, G bg 4.23, T ink 5.26, N ink 4.27 |
| `tag-7` | dark | `#532a2b` | 1.31 on bg | 7.22 3.67 6.50 3.65 3.96 4.71 10.14 12.11 | 5.43 to 7.39 | A bg 4.41, C ink 4.84, G bg 4.42, T ink 4.56, N ink 4.34 |
| `tag-8` | dark | `#353356` | 1.33 on bg | 7.12 3.62 6.40 3.60 3.90 4.64 9.99 11.94 | 5.32 to 7.22 | A bg 4.66, C ink 4.54, G bg 4.34, T ink 4.78, N ink 4.27 |
| `tag-other` | dark | `#2f3d4e` | 1.43 on bg | 6.60 3.36 5.93 3.34 3.61 4.30 9.26 11.06 | 4.94 to 6.99 | A bg 4.84, C ink 4.39, G bg 4.44, T ink 4.75, N ink 4.14 |
| `bg` | dark | `#172333` | 1.00 on bg | 9.45 4.81 8.50 4.78 5.18 6.16 13.27 15.85 | 6.51 to 9.13 | A bg 4.29, C ink 5.11, G bg 3.90, T ink 5.41, N ink 4.80 |

Read links draw in `--ak-muted`, 1 px, at 3:1 or more on `--ak-bg`, `--ak-panel` and all 20 bodies in both themes. Light: 4.58 on `read-fwd`, 4.55 on `read-rev`, 3.68 on `strand-rev`, least 3.68 on strand-rev. Dark: 6.47 on `read-fwd`, 6.58 on `read-rev`, 4.92 on `strand-rev`, least 4.92 on strand-rev. Joins draw in `--ak-var-bnd`, `--ak-var-del`, `--ak-var-ins` and `--ak-var-sv`, each 3:1 or more on `--ak-bg` and `--ak-panel` in both themes. No token is new.

Strand has 2 carriers. Under Color by strand the body tints carry it at every zoom: the "Strand bodies" row below gives their distance, 7.6 in light and 7.7 in dark at the least. In every color mode a read in rows of 4 px and taller draws a 1.5 px cap at its 3' end in `--ak-strand-fwd-edge` or `--ak-strand-rev-edge` (the width of the read if that is narrower), in place of the 5 px point of the first draft. On the quiet bodies the cap is 3.14:1 or more in light and 4.04:1 or more in dark, and on the strand tints 2.54:1 in light, so there the tints are the carrier and the cap repeats them. Under pairs the cap takes the pair color. Depth is carried by the coverage line at 3:1 or more.

### Base letters in read rows

Read rows are 10 px high when they fit (`readHeight: 'auto'`); fewer px fill the track under Auto, and `readHeight` fixes 10, 4 or 1 px. A mismatch letter in a row is 9 px semibold monospace in the background color on a base tile, at 4.60:1 or more in light and 4.78:1 or more in dark. A tile below full opacity always draws its letter, in `ink` or `bg`, the one with the higher contrast on it; the exception section gives the rule and the ratios. All other text is 11 px or larger.

### Color vision

Smallest pairwise distance, OKLab x 100, after Machado 2009 simulation at severity 1. Columns: normal / deuteranopia / protanopia.

| Set | Theme | Distance | Closest pair | Minimum |
|---|---|---|---|---|
| Bases A C G T N | light | 15.3 / 12.0 / 12.1 | T/N deut | 11 |
| Variant classes | light | 16.6 / 14.3 / 15.4 | mnv/bnd deut | 11 |
| Strand edges | light | 16.9 / 16.4 / 14.9 | fwd/rev prot | 9.5 |
| Strand bodies | light | 7.7 / 7.6 / 8.0 | fwd/rev deut | 7 |
| Mismatch against bases | light | 13.9 | mismatch/T prot | 11 |
| Modification codes m h a other low | light | 13.5 / 11.7 / 15.1 | a/other deut | 11 |
| Call classes | light | 17.9 / 12.1 / 12.2 | het/mixed deut | 11 |
| Bases A C G T N | dark | 16.2 / 13.8 / 14.0 | T/N deut | 11 |
| Variant classes | dark | 14.9 / 14.3 / 14.3 | snv/mnv prot | 11 |
| Strand edges | dark | 16.9 / 16.6 / 14.6 | fwd/rev prot | 9.5 |
| Strand bodies | dark | 9.1 / 9.1 / 7.7 | fwd/rev prot | 7 |
| Mismatch against bases | dark | 14.7 | mismatch/A prot | 11 |
| Modification codes m h a other low | dark | 21.5 / 18.6 / 18.8 | a/other deut | 11 |
| Call classes | dark | 16.0 / 12.0 / 16.4 | alt/mixed deut | 11 |

Call classes are the 5 `--ak-gt-*` tokens of the sample matrix; no call draws the background. The table gives the least distance among the 5 under normal, deuteranopia and protanopia vision. The same method under tritanopia, which the table does not model, gives tritanopia light 12.2 and tritanopia dark 12.7 among the 5. The least distance from a call class to a variant class (`--ak-var-*`) under normal / deuteranopia / protanopia / tritanopia is light 9.7 / 5.7 / 5.9 / 7.3 and dark 8.7 / 7.7 / 7.9 / 7.6. These are measured figures with no rule: the cross distance stands at 5.7 light and 7.7 dark under deuteranopia, the least of the 3 modeled visions. The marks strip and the matrix never share a pixel row, and the legend names both. Hom ref against no call (the background) is 40.1 light and 31.1 dark.

Variant classes also differ by glyph: tick, double tick, caret, bracket, outlined bar, flag. Variant colors mark the class only.

## 2. Tailwind setup

- `tailwindcss` and `@tailwindcss/cli`, both `4.3.5`, exact, in the root `package.json` `devDependencies`. `packages/genome-browser/package.json` has no `dependencies`.
- The input is `src/browser/style.css`, given in full below. Its only difference from the prototype `src.css` is the `@source` line.
- Compile step in `scripts/build-packages.mjs`, for the `genome-browser` row only (the 2 older packages keep `viewCss`):

```js
// p.css==='tailwind'
execFileSync('npx',['--no-install','@tailwindcss/cli','-i','src/browser/style.css','-o',`${out}/style.tw.css`,'--minify'],{stdio:['ignore','ignore','inherit']});
const tw=(await readFile(`${out}/style.tw.css`,'utf8')).replace(/^\/\*![^*]*\*\/\n?/,'');
assertInRoot(tw); // throws on @property, @layer, :root, --tw-, color-mix, '&', or a selector that does not start with .ak-browser
await writeFile(`${out}/style.css`,(await readFile('src/fonts.css','utf8'))+'\n'+tw+'\n');await rm(`${out}/style.tw.css`);
```

- `prefix(gb)`: every utility class is `gb:<utility>`, for example `gb:flex`, `gb:@max-narrow:hidden`, `gb:coarse:h-11`. A host page's own Tailwind classes never match.
- No Preflight. The input never imports `tailwindcss` or `tailwindcss/preflight`. A 10-line reset inside `.ak-browser` uses `:where()`, so its specificity is (0,1,0): above a host element rule, below every class rule here.
- No default theme. `@theme inline reference` holds only names mapped to `var(--ak-*)`, so the compiler writes no `:root` block and utilities compile to `var(--ak-*)` directly.
- `.ak-browser` holds `@tailwind utilities source(none)`, so every utility compiles as `.ak-browser .gb\:…`. The root element itself therefore takes no `gb:` class.
- `source(none)` plus one `@source` line limits the scan to `src/browser/*.ts`. Checked with CLI 4.3.5: a `gb:` class in another file is not emitted.
- These Tailwind utilities are banned because they emit global `@property --tw-*` rules: `border*` widths, `shadow*`, `ring*`, `outline*`, `transition*`, `translate*`, `scale*`, `rotate*`, `font-semibold` and other weights, `tabular-nums`, `text-sm` and other built-in sizes, `leading-*`, `tracking-*`, `blur*`, `backdrop-*`, `divide-*`, `space-*`, gradients. Use the `@utility` rules in the input: `gb:bd`, `gb:bd-t`, `gb:bd-b`, `gb:bd-l`, `gb:bd-r`, `gb:text-xs`, `gb:text-sm`, `gb:text-md`, `gb:text-lg`, `gb:semibold`, `gb:pop`, `gb:h-control`, `gb:min-h-control`, `gb:w-gutter`.
- Host override: a host sets `--ak-*` in a rule that matches the `.ak-browser` element itself. The rule must load after `style.css` or have higher specificity than `.ak-browser[data-theme=dark]`, which is (0,2,0). A value set on an ancestor such as `:root` does nothing, because the root's own rule sets every token. A host rule without `[data-theme]` is (0,2,0) at most in the example below, a tie with the dark rules: loaded after `style.css` it also wins in dark, loaded before it loses in dark. So a host that changes a color sets it 3 times: plain, `[data-theme=dark]`, and `[data-theme=auto]` inside the dark media query.

```css
/* host page */
.my-app .ak-browser{--ak-accent:#7a2fc0;--ak-radius-lg:4px;--ak-font:"Inter",system-ui,sans-serif}
.my-app .ak-browser[data-theme=dark]{--ak-accent:#c9a2f5;--ak-bg:#101014}
@media (prefers-color-scheme:dark){.my-app .ak-browser[data-theme=auto]{--ak-accent:#c9a2f5;--ak-bg:#101014}}
```

- Themes: `data-theme="light" | "dark" | "auto"` on the root, as in `src/style.css`. `auto` follows `prefers-color-scheme`. `BrowserConfig.theme` sets the first value (default `auto`), and the toolbar button cycles auto, light, dark.
- Browser floor: the CLI flattens nesting, and the output has no `color-mix`. Container queries need Chrome 105. Chrome 103 and 104 show the 768 px layout at every width, and the sheets there are full-width bottom sheets because their width and position classes sit in container queries. Proposed: raise the Chrome floor in the plan from 103 to 105 (my call, needs the user).

### `src/browser/style.css`

```css
/* @nuin/genome-browser. Tailwind v4 input, compiled by scripts/build-packages.mjs into packages/genome-browser/dist/style.css.
   No Preflight and no default theme. The theme below is the whole theme, in reference mode,
   so the compiler writes nothing to :root. Utilities carry the gb: prefix and compile inside .ak-browser.
   Utilities that register global @property --tw-* rules (border width, shadow, ring, outline, transition,
   translate, font weight, tabular-nums, text-sm) are not used. The @utility rules below replace them. */

@theme inline reference prefix(gb) {
  --spacing: 4px;
  --color-bg: var(--ak-bg);
  --color-panel: var(--ak-panel);
  --color-ink: var(--ak-ink);
  --color-muted: var(--ak-muted);
  --color-line: var(--ak-line);
  --color-line-strong: var(--ak-line-strong);
  --color-control: var(--ak-control-line);
  --color-hover: var(--ak-hover);
  --color-accent: var(--ak-accent);
  --color-accent-soft: var(--ak-accent-soft);
  --color-on-accent: var(--ak-on-accent);
  --color-danger: var(--ak-danger);
  --color-danger-bg: var(--ak-danger-bg);
  --color-warn: var(--ak-warn);
  --color-warn-bg: var(--ak-warn-bg);
  --color-scrim: var(--ak-scrim);
  --font-sans: var(--ak-font);
  --font-mono: var(--ak-mono);
  --radius-sm: var(--ak-radius-sm);
  --radius-md: var(--ak-radius);
  --radius-lg: var(--ak-radius-lg);
  --container-narrow: 560px;
  --container-mid: 768px;
  --container-wide: 1280px;
}

@source "./*.ts";
@custom-variant coarse (&:where([data-pointer=coarse] *));

@utility bd { border: 1px solid var(--ak-line); }
@utility bd-t { border-top: 1px solid var(--ak-line); }
@utility bd-b { border-bottom: 1px solid var(--ak-line); }
@utility bd-l { border-left: 1px solid var(--ak-line); }
@utility bd-r { border-right: 1px solid var(--ak-line); }
@utility text-xs { font-size: var(--ak-text-xs); line-height: 14px; }
@utility text-sm { font-size: var(--ak-text-sm); line-height: 16px; }
@utility text-md { font-size: var(--ak-text-md); line-height: 18px; }
@utility text-lg { font-size: var(--ak-text-lg); line-height: 22px; letter-spacing: -.01em; }
@utility semibold { font-weight: 600; }
@utility pop { box-shadow: var(--ak-shadow); }
@utility h-control { height: var(--ak-control); }
@utility min-h-control { min-height: var(--ak-control); }
@utility w-gutter { width: var(--ak-gutter); }

.ak-browser {
  /* Same names and values as msa-canvas, genome-canvas and synteny-canvas. Light --ak-warn is darker (4.5:1 as text). */
  --ak-bg:#fff;--ak-panel:#f6f8fb;--ak-ink:#243447;--ak-muted:#586b80;--ak-line:#d7e0e7;--ak-line-strong:#bfd0e0;
  --ak-accent:#2463a6;--ak-accent-soft:#2463a61a;--ak-hover:#eaf1f8;--ak-danger:#9b2843;--ak-danger-bg:#fff0f1;--ak-warn:#8a5200;
  --ak-shadow:0 8px 28px #17273733;--ak-shadow-sm:0 1px 3px #17273714;
  /* Added by the browser: chrome. */
  --ak-control-line:#8091a3;--ak-on-accent:#fff;--ak-warn-bg:#fff6e5;--ak-scrim:#17273752;
  /* Added by the browser: data. */
  --ak-base-a:#098474;--ak-base-c:#1e35c5;--ak-base-g:#b05a00;--ak-base-t:#9d001a;--ak-base-n:#445060;
  --ak-strand-fwd:#d0ddf5;--ak-strand-rev:#e3d1ba;--ak-strand-fwd-edge:#6583b4;--ak-strand-rev-edge:#b0764f;--ak-read-fwd:#e6ebf2;--ak-read-rev:#efe9e3;
  --ak-pair-short:#2051d6;--ak-pair-long:#b86e8d;--ak-pair-rl:#2c6600;--ak-pair-ll:#225970;--ak-pair-rr:#a77af5;--ak-pair-other:#cc820a;
  --ak-tag-1:#bfe6ff;--ak-tag-2:#ffd3bb;--ak-tag-3:#c1efc9;--ak-tag-4:#fdd1f8;--ak-tag-5:#f0e2ad;--ak-tag-6:#aaf0f4;--ak-tag-7:#ffcfce;--ak-tag-8:#dcdcff;
  --ak-mod-m:#8f1823;--ak-mod-h:#7438e9;--ak-mod-a:#469478;--ak-mod-other:#a85207;--ak-mod-low:#0c3a93;
  --ak-coverage:#7f8ea0;--ak-allele:#6d1ebb;--ak-mismatch:#101a24;--ak-insertion:#6d1ebb;--ak-deletion:#243447;--ak-softclip:#8794a5;
  --ak-signal-pos:#167f8c;--ak-signal-neg:#b05e18;
  --ak-var-snv:#0682f8;--ak-var-mnv:#309f9b;--ak-var-ins:#6d1ebb;--ak-var-del:#d07310;--ak-var-sv:#6b0159;--ak-var-bnd:#626262;
  --ak-gt-ref:#818174;--ak-gt-het:#803009;--ak-gt-alt:#534ef5;--ak-gt-mixed:#1d565f;--ak-gt-part:#9f40a8;
  --ak-gene:#a63d59;--ak-cds:#a63d59;--ak-utr:#c27489;--ak-selection:#2463a6;--ak-highlight:#ffe9a8;
  --ak-codon-start:#b9e0f2;--ak-codon-stop:#f5cf8f;
  --ak-band:#44566b;--ak-band-acen:#b4566c;--ak-band-var:#8b97a6;
  /* Type, shape and size. */
  --ak-font:"Alignment Sans","Source Sans 3",system-ui,sans-serif;
  --ak-mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
  --ak-text-xs:11px;--ak-text-sm:12px;--ak-text-md:13px;--ak-text-lg:17px;
  --ak-radius-sm:3px;--ak-radius:5px;--ak-radius-lg:10px;--ak-control:28px;--ak-gutter:152px;--ak-detail:296px;

  position: relative; container-type: inline-size; isolation: isolate; color-scheme: light;
  font: 400 var(--ak-text-sm)/16px var(--ak-font); font-variant-numeric: tabular-nums;
  color: var(--ak-ink); background: var(--ak-bg); border: 1px solid var(--ak-line-strong);
  border-radius: var(--ak-radius-lg); text-align: left; -webkit-text-size-adjust: 100%;

  &[data-theme=dark] {
    --ak-bg:#172333;--ak-panel:#1d2b3c;--ak-ink:#e3ecf5;--ak-muted:#a5b7c8;--ak-line:#354356;--ak-line-strong:#4d6078;
    --ak-accent:#82b5ef;--ak-accent-soft:#82b5ef2e;--ak-hover:#293e55;--ak-danger:#ff9fb2;--ak-danger-bg:#3a1f2a;--ak-warn:#f0b04a;
    --ak-shadow:0 8px 28px #0009;--ak-shadow-sm:0 1px 3px #0006;
    --ak-control-line:#6f849c;--ak-on-accent:#10203a;--ak-warn-bg:#3a2d14;--ak-scrim:#060b12a6;
    --ak-base-a:#05e2b1;--ak-base-c:#1f8eff;--ak-base-g:#fbaf29;--ak-base-t:#fe4b4f;--ak-base-n:#8994a7;
    --ak-strand-fwd:#2b3f5e;--ak-strand-rev:#523d33;--ak-strand-fwd-edge:#6d8fc4;--ak-strand-rev-edge:#bd8763;--ak-read-fwd:#26303f;--ak-read-rev:#332d2b;
    --ak-pair-short:#3d6acc;--ak-pair-long:#d68baa;--ak-pair-rl:#338500;--ak-pair-ll:#37777a;--ak-pair-rr:#ce80ff;--ak-pair-other:#b8a412;
    --ak-tag-1:#1e3a56;--ak-tag-2:#512d1c;--ak-tag-3:#1f4127;--ak-tag-4:#492c47;--ak-tag-5:#42370d;--ak-tag-6:#004144;--ak-tag-7:#532a2b;--ak-tag-8:#353356;
    --ak-mod-m:#de3a56;--ak-mod-h:#c7a0d8;--ak-mod-a:#c0fdc0;--ak-mod-other:#fe991a;--ak-mod-low:#3c6ef9;
    --ak-coverage:#7689a0;--ak-allele:#b58cff;--ak-mismatch:#ffffff;--ak-insertion:#b58cff;--ak-deletion:#e3ecf5;--ak-softclip:#7688a0;
    --ak-signal-pos:#45c4cf;--ak-signal-neg:#f09a55;
    --ak-var-snv:#7ea9fc;--ak-var-mnv:#85c4b2;--ak-var-ins:#995cf6;--ak-var-del:#e8a628;--ak-var-sv:#e62497;--ak-var-bnd:#dfe9f5;
    --ak-gt-ref:#7d7268;--ak-gt-het:#efc37e;--ak-gt-alt:#a098c1;--ak-gt-mixed:#26dafe;--ak-gt-part:#bc41c8;
    --ak-gene:#e58aa3;--ak-cds:#e58aa3;--ak-utr:#a8647a;--ak-selection:#82b5ef;--ak-highlight:#5a4a14;
    --ak-codon-start:#1d5a78;--ak-codon-stop:#7a5614;
    --ak-band:#c3d2e2;--ak-band-acen:#e0899c;--ak-band-var:#6b7a8c;
    color-scheme: dark;
  }
  @media (prefers-color-scheme: dark) {
    &[data-theme=auto] {
      --ak-bg:#172333;--ak-panel:#1d2b3c;--ak-ink:#e3ecf5;--ak-muted:#a5b7c8;--ak-line:#354356;--ak-line-strong:#4d6078;
      --ak-accent:#82b5ef;--ak-accent-soft:#82b5ef2e;--ak-hover:#293e55;--ak-danger:#ff9fb2;--ak-danger-bg:#3a1f2a;--ak-warn:#f0b04a;
      --ak-shadow:0 8px 28px #0009;--ak-shadow-sm:0 1px 3px #0006;
      --ak-control-line:#6f849c;--ak-on-accent:#10203a;--ak-warn-bg:#3a2d14;--ak-scrim:#060b12a6;
      --ak-base-a:#05e2b1;--ak-base-c:#1f8eff;--ak-base-g:#fbaf29;--ak-base-t:#fe4b4f;--ak-base-n:#8994a7;
      --ak-strand-fwd:#2b3f5e;--ak-strand-rev:#523d33;--ak-strand-fwd-edge:#6d8fc4;--ak-strand-rev-edge:#bd8763;--ak-read-fwd:#26303f;--ak-read-rev:#332d2b;
      --ak-pair-short:#3d6acc;--ak-pair-long:#d68baa;--ak-pair-rl:#338500;--ak-pair-ll:#37777a;--ak-pair-rr:#ce80ff;--ak-pair-other:#b8a412;
      --ak-tag-1:#1e3a56;--ak-tag-2:#512d1c;--ak-tag-3:#1f4127;--ak-tag-4:#492c47;--ak-tag-5:#42370d;--ak-tag-6:#004144;--ak-tag-7:#532a2b;--ak-tag-8:#353356;
      --ak-mod-m:#de3a56;--ak-mod-h:#c7a0d8;--ak-mod-a:#c0fdc0;--ak-mod-other:#fe991a;--ak-mod-low:#3c6ef9;
      --ak-coverage:#7689a0;--ak-allele:#b58cff;--ak-mismatch:#ffffff;--ak-insertion:#b58cff;--ak-deletion:#e3ecf5;--ak-softclip:#7688a0;
      --ak-signal-pos:#45c4cf;--ak-signal-neg:#f09a55;
      --ak-var-snv:#7ea9fc;--ak-var-mnv:#85c4b2;--ak-var-ins:#995cf6;--ak-var-del:#e8a628;--ak-var-sv:#e62497;--ak-var-bnd:#dfe9f5;
      --ak-gt-ref:#7d7268;--ak-gt-het:#efc37e;--ak-gt-alt:#a098c1;--ak-gt-mixed:#26dafe;--ak-gt-part:#bc41c8;
      --ak-gene:#e58aa3;--ak-cds:#e58aa3;--ak-utr:#a8647a;--ak-selection:#82b5ef;--ak-highlight:#5a4a14;
      --ak-codon-start:#1d5a78;--ak-codon-stop:#7a5614;
      --ak-band:#c3d2e2;--ak-band-acen:#e0899c;--ak-band-var:#6b7a8c;
      color-scheme: dark;
    }
  }
  /* Container steps: under 560 px the label is a strip above its track; 560 to 767 px the label column is 120 px;
     1280 px and wider the detail panel is 336 px. */
  @container (max-width: 559.98px) { & > * { --ak-gutter: 0px; } }
  @container (min-width: 560px) and (max-width: 767.98px) { & > * { --ak-gutter: 120px; } }
  @container (min-width: 1280px) { & > * { --ak-detail: 336px; } }
  &[data-pointer=coarse] { --ak-control: 44px; }

  /* Reset inside the root. :where keeps it below every class rule. */
  :where(*, ::before, ::after) { box-sizing: border-box; }
  :where(button, input) { font: inherit; color: inherit; margin: 0; letter-spacing: inherit; }
  :where(label) { margin: 0; font: inherit; }
  :where(button) { background: none; border: 0; padding: 0; cursor: pointer; text-align: inherit; }
  :where(input) { background: none; border: 0; padding: 0; min-width: 0; text-overflow: ellipsis; }
  :where(p, dl, dt, dd, ul, li, h2, h3, pre, figure) { margin: 0; padding: 0; font: inherit; }
  :where(ul) { list-style: none; }
  :where(svg) { display: block; }
  :where(a) { color: var(--ak-accent); text-decoration: underline; text-underline-offset: 2px; }
  :where(code, kbd, pre) { font-family: var(--ak-mono); font-size: var(--ak-text-xs); color: inherit; background: none; padding: 0; }

  /* Focus: one ring for every control. data-focus forces it for documentation and tests. */
  :where(button, input, a, [tabindex]):focus-visible, [data-focus] { outline: 2px solid var(--ak-accent); outline-offset: 1px; }
  :where(.ak-field):focus-within, .ak-field[data-focus] { outline: 2px solid var(--ak-accent); outline-offset: 1px; }
  .ak-field :where(input):focus-visible { outline: 0; }
  :where(.ak-track)[data-focus], :where(.ak-track):focus-visible { outline-offset: -2px; }

  /* Controls. */
  .ak-btn {
    @apply gb:inline-flex gb:items-center gb:justify-center gb:gap-1.5 gb:shrink-0 gb:whitespace-nowrap gb:rounded-md gb:px-2;
    height: var(--ak-control); min-width: var(--ak-control); color: var(--ak-ink);
    transition: background-color .1s, color .1s;
    &:hover, &[data-hover] { background: var(--ak-hover); }
    &[aria-pressed=true], &[aria-expanded=true] { background: var(--ak-accent-soft); color: var(--ak-accent); }
    &[data-variant=outline] { border: 1px solid var(--ak-control-line); background: var(--ak-bg); }
    &[data-variant=outline]:hover { background: var(--ak-hover); }
    &[data-variant=primary] { background: var(--ak-accent); color: var(--ak-on-accent); font-weight: 600; padding-inline: 10px; }
    &[data-variant=primary]:hover { filter: brightness(.92); }
    &[data-size=sm] { height: 24px; min-width: 24px; padding-inline: 6px; font-size: var(--ak-text-xs); }
    &[data-icon] { padding-inline: 0; }
    &:disabled { color: var(--ak-muted); cursor: default; }
  }
  &[data-pointer=coarse] .ak-btn[data-size=sm] { height: 44px; min-width: 44px; }
  .ak-field {
    @apply gb:flex gb:items-center gb:gap-1.5 gb:rounded-md gb:px-2 gb:min-w-0;
    height: var(--ak-control); border: 1px solid var(--ak-control-line); background: var(--ak-bg);
    & input { flex: 1; height: 100%; }
    &[data-size=sm] { height: 24px; padding-inline: 6px; }
    & input::placeholder { color: var(--ak-muted); opacity: 1; }
  }
  .ak-kbd {
    @apply gb:inline-flex gb:items-center gb:justify-center gb:rounded-sm gb:px-1 gb:text-xs gb:text-muted;
    min-width: 20px; height: 20px; border: 1px solid var(--ak-line-strong); border-bottom-width: 2px; background: var(--ak-bg);
  }
  .ak-chip {
    @apply gb:inline-flex gb:items-center gb:rounded-sm gb:px-1.5 gb:text-xs gb:shrink-0 gb:whitespace-nowrap;
    height: 18px; background: var(--ak-panel); box-shadow: inset 0 0 0 1px var(--ak-line); color: var(--ak-muted);
    &[data-tone=danger] { color: var(--ak-danger); background: var(--ak-danger-bg); box-shadow: none; font-family: var(--ak-mono); }
    &[data-tone=warn] { color: var(--ak-warn); background: var(--ak-warn-bg); box-shadow: none; }
    &[data-tone=accent] { color: var(--ak-accent); background: var(--ak-accent-soft); box-shadow: none; }
  }
  .ak-seg {
    @apply gb:inline-flex gb:rounded-md;
    box-shadow: inset 0 0 0 1px var(--ak-control-line); background: var(--ak-bg);
    & > button { @apply gb:rounded-md gb:px-2.5 gb:inline-flex gb:items-center gb:justify-center; height: calc(var(--ak-control) - 4px); min-width: calc(var(--ak-control) - 4px); color: var(--ak-muted); transition: background-color .1s; }
    & > button:hover { background: var(--ak-hover); color: var(--ak-ink); }
    & > button[aria-checked=true] { background: var(--ak-accent-soft); color: var(--ak-accent); font-weight: 600; box-shadow: inset 0 0 0 1px var(--ak-accent); }
  }
  &[data-pointer=coarse] .ak-seg > button { height: 44px; min-width: 44px; }
  .ak-check {
    @apply gb:inline-grid gb:place-items-center gb:shrink-0 gb:rounded-sm gb:relative;
    width: 16px; height: 16px; border: 1px solid var(--ak-control-line); background: var(--ak-bg); color: var(--ak-on-accent);
    &[aria-checked=true] { background: var(--ak-accent); border-color: var(--ak-accent); }
    &[aria-checked=false] > svg { visibility: hidden; }
  }
  /* Inside a button that carries the role and the state, the box takes its state from the parent. */
  [aria-checked=true] > .ak-check { background: var(--ak-accent); border-color: var(--ak-accent); }
  [aria-checked=false] > .ak-check > svg { visibility: hidden; }
  &[data-pointer=coarse] {
    .ak-check::after { position: absolute; inset: -15px; content: ""; }
    .ak-field[data-size=sm] { height: 44px; }
    .ak-edge, .ak-grip { display: none; }
  }
  .ak-pop { background: var(--ak-bg); border: 1px solid var(--ak-line-strong); border-radius: var(--ak-radius-lg); box-shadow: var(--ak-shadow); }
  /* A sheet is a popover or a dialog at 560 px and wider, and a bottom sheet under 560 px.
     --ak-vt, --ak-vb and --ak-vh are set on the root by script while a sheet is open: the px of the root hidden above
     and below the visual viewport, and the px of it in view. Unset, a sheet uses the whole root. */
  .ak-sheet { position: absolute; z-index: 30; display: flex; flex-direction: column; min-height: 0; max-height: calc(var(--ak-vh, 100%) - 16px); overflow: auto; }
  .ak-sheet > .ak-grab { display: none; }
  .ak-modal { top: calc(var(--ak-vt, 0px) + 40px); left: 0; right: 0; margin-inline: auto; max-height: calc(var(--ak-vh, 100%) - 56px); }
  .ak-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @container (max-width: 559.98px) {
    .ak-sheet { inset: auto 0 var(--ak-vb, 0px) 0; margin: 0; width: auto; max-width: none; max-height: calc(var(--ak-vh, 100%) - 40px); border-width: 1px 0 0; border-radius: var(--ak-radius-lg) var(--ak-radius-lg) calc(var(--ak-radius-lg) - 1px) calc(var(--ak-radius-lg) - 1px); box-shadow: var(--ak-shadow); }
    .ak-sheet > .ak-grab { display: block; flex: none; width: 32px; height: 4px; margin: 6px auto 0; border-radius: 2px; background: var(--ak-line-strong); }
  }
  .ak-item {
    @apply gb:flex gb:items-center gb:gap-2 gb:w-full gb:rounded-sm gb:px-2;
    min-height: var(--ak-control);
    &:hover, &[data-hover] { background: var(--ak-hover); }
    &[data-tone=danger] { color: var(--ak-danger); }
  }
  .ak-cmd {
    @apply gb:flex gb:items-center gb:gap-2 gb:rounded-sm gb:min-w-0 gb:text-xs;
    font-family: var(--ak-mono); background: var(--ak-panel); border: 1px solid var(--ak-line); padding: 1px 2px 1px 6px; min-height: 24px;
    & > code { @apply gb:min-w-0 gb:flex-1; overflow-x: auto; white-space: pre-wrap; scrollbar-width: none; line-height: 16px; padding-block: 2px; }
    & > code > span { white-space: nowrap; }
    & > button { align-self: flex-start; }
  }
  /* A command wraps between its words, which are spans. A word wider than the box scrolls. */

  /* Tracks. --h is the height of the data area. */
  .ak-track {
    @apply gb:relative gb:grid;
    grid-template-columns: var(--ak-gutter) minmax(0, 1fr); margin: 0; border-top: 1px solid var(--ak-line);
    &[data-drag] { z-index: 8; background: var(--ak-bg); box-shadow: var(--ak-shadow); outline: 2px solid var(--ak-accent); outline-offset: -2px; transform: translateY(var(--ak-dy, 0px)); }
    &[data-drag] .ak-grip { opacity: 1; cursor: grabbing; }
  }
  .ak-body { position: relative; min-width: 0; overflow: hidden; height: var(--h); touch-action: pan-y; &[data-auto] { height: auto; min-height: var(--h); } }
  .ak-label {
    @apply gb:relative gb:flex gb:flex-col gb:min-w-0 gb:overflow-hidden gb:pr-1 gb:pl-3;
    padding-top: 3px; background: var(--ak-panel); border-right: 1px solid var(--ak-line);
    &::before { position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--ak-swatch, transparent); content: ""; }
    & .ak-grip { opacity: 0; transition: opacity .1s; cursor: grab; touch-action: none; }
    &:hover .ak-grip, &[data-hover] .ak-grip, &:focus-within .ak-grip { opacity: 1; }
  }
  @container (max-width: 559.98px) {
    .ak-track { grid-template-columns: minmax(0, 1fr); }
    .ak-label { flex-direction: row; align-items: center; gap: 8px; height: 24px; padding-top: 0; border-right: 0; border-bottom: 1px solid var(--ak-line); z-index: 6;
      & .ak-more::after { position: absolute; inset: 0; content: ""; } }
    .ak-grip, .ak-edge { display: none; }
  }
  &[data-pointer=coarse] .ak-label .ak-more { height: 24px; min-width: 24px; &::after { position: absolute; inset: 0; content: ""; } }
  @container (max-width: 559.98px) { &[data-pointer=coarse] .ak-label { height: 32px; overflow: visible; & .ak-more::after { inset: -7px 0; } } }
  .ak-edge {
    @apply gb:absolute gb:left-0 gb:right-0 gb:z-10;
    bottom: -4px; height: 7px; cursor: row-resize; touch-action: none;
    &::after { position: absolute; left: 0; right: 0; top: 2px; height: 2px; content: ""; transition: background-color .1s; }
    &:hover::after, &[data-hover]::after { background: var(--ak-accent); }
  }
  .ak-ruler { touch-action: none; }
  .ak-dropline { position: absolute; left: 0; right: 0; height: 2px; margin-top: -1px; z-index: 9; background: var(--ak-accent); pointer-events: none;
    &::before { position: absolute; left: 0; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: var(--ak-accent); content: ""; } }
  .ak-bar { height: 2px; background: var(--ak-line); & > i { display: block; height: 100%; background: var(--ak-accent); transition: width .12s linear; } }
  .ak-skel { background: repeating-linear-gradient(180deg, var(--ak-line) 0 4px, transparent 4px 6px); opacity: .45; }
  .ak-drop { border: 1px dashed var(--ak-control-line); border-radius: var(--ak-radius); transition: background-color .1s, border-color .1s;
    &[data-over] { border: 1px solid var(--ak-accent); box-shadow: inset 0 0 0 1px var(--ak-accent); background: var(--ak-accent-soft); }
  }
  .ak-center { position: absolute; top: 0; bottom: 0; z-index: 5; pointer-events: none; border-left: 1px dashed var(--ak-control-line);
    left: calc(var(--ak-gutter) + (100% - var(--ak-gutter)) * var(--ak-at, .5));
    &[data-col] { width: calc((100% - var(--ak-gutter)) / var(--ak-cols)); border-right: 1px dashed var(--ak-control-line); }
  }
  .ak-cursor { position: absolute; top: 0; bottom: 0; z-index: 5; pointer-events: none; border-left: 1px solid var(--ak-muted);
    left: calc(var(--ak-gutter) + (100% - var(--ak-gutter)) * var(--ak-at, .5)); }
  .ak-tip { @apply gb:absolute gb:z-10 gb:flex gb:flex-col gb:rounded-md gb:px-2 gb:py-1 gb:text-xs; pointer-events: none; white-space: nowrap;
    left: calc(var(--ak-gutter) + (100% - var(--ak-gutter)) * var(--ak-at, .5) + 8px);
    background: var(--ak-bg); border: 1px solid var(--ak-line-strong); box-shadow: var(--ak-shadow-sm);
    & > b { font-weight: 600; } & i { display: inline-block; width: 8px; height: 8px; border-radius: 1px; margin-right: 5px; } }
  .ak-tag { position: absolute; z-index: 7; bottom: 0; left: var(--ak-at, 50%); transform: translateX(-50%); white-space: nowrap;
    font-size: var(--ak-text-xs); line-height: 16px; padding: 0 6px; border-radius: var(--ak-radius-sm) var(--ak-radius-sm) 0 0; background: var(--ak-ink); color: var(--ak-bg); }
  .ak-detail { display: flex; flex-direction: column; flex: none; width: var(--ak-detail); min-height: 0; contain: size; background: var(--ak-bg); border-left: 1px solid var(--ak-line); }
  @container (min-width: 560px) and (max-width: 767.98px) {
    .ak-detail { position: absolute; inset: 0 0 0 auto; z-index: 20; box-shadow: var(--ak-shadow); border-left-color: var(--ak-line-strong); }
  }
  .ak-detail > .ak-grab { display: none; }
  @container (max-width: 559.98px) {
    .ak-detail { position: absolute; inset: auto 0 0 0; z-index: 20; width: auto; contain: none; bottom: var(--ak-vb, 0px); max-height: calc(var(--ak-vh, 100%) * .5); border-left: 0; border-top: 1px solid var(--ak-line-strong);
      border-radius: var(--ak-radius-lg) var(--ak-radius-lg) calc(var(--ak-radius-lg) - 1px) calc(var(--ak-radius-lg) - 1px); box-shadow: var(--ak-shadow); }
    .ak-detail > .ak-grab { display: block; flex: none; width: 32px; height: 4px; margin: 6px auto 0; border-radius: 2px; background: var(--ak-line-strong); }
  }
  .ak-dl { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 4px 8px; & > dt { color: var(--ak-muted); } & > dd { min-width: 0; overflow-wrap: anywhere; } }
  .ak-table { width: 100%; border-collapse: collapse; font-size: var(--ak-text-xs); line-height: 16px;
    & th { font-weight: 400; color: var(--ak-muted); text-align: right; padding: 0 0 3px 8px; border-bottom: 1px solid var(--ak-line); }
    & td { text-align: right; padding: 2px 0 2px 8px; }
    & :where(th, td):first-child { text-align: left; padding-left: 0; }
    & tr:first-child > td { padding-top: 4px; }
  }
  .ak-msg { @apply gb:absolute gb:inset-0 gb:flex gb:items-center gb:gap-2 gb:px-2 gb:min-w-0; }
  /* The legend wraps and shows one line, so an item that does not fit is left out whole. A group name sits inside its first item. */
  .ak-legend { @apply gb:flex gb:flex-wrap gb:items-center gb:min-w-0 gb:flex-1 gb:text-xs gb:text-muted; gap: 0 12px; height: 16px; overflow: hidden; white-space: nowrap;
    & > span { display: inline-flex; align-items: center; gap: 4px; flex: none; height: 16px; }
    & b { font-weight: 400; color: var(--ak-ink); margin-right: 4px; }
    & i { display: inline-block; width: 10px; height: 8px; border-radius: 1px; } }
  .ak-svg text { font: 400 11px var(--ak-font); fill: var(--ak-muted); font-variant-numeric: tabular-nums; }
  .ak-svg text.ak-ink { fill: var(--ak-ink); }

  @container (max-width: 559.98px) { .ak-legend { height: 32px; } }

  @media (prefers-reduced-motion: reduce) { &, & * { transition: none !important; animation: none !important; } }

  @tailwind utilities source(none);
}
```

## 3. Class conventions for DOM built in `src/browser/*.ts`

- Two kinds of class. `ak-*` names a component with states (26 of them, listed in section 4). `gb:*` is layout, spacing and color on plain elements.
- Every class is a literal string in the source. Tailwind scans text, so it cannot see `'gb:' + x` or `` `gb:p-${n}` ``. Pick between whole literals: `on?'gb:text-ink':'gb:text-muted'`.
- DOM is built with one helper in `src/browser/dom.ts`: `h(tag:string,cls:string,attrs?:Record<string,string|number|boolean|undefined>,...kids:(Node|string)[]):HTMLElement`. `cls` is a space-separated literal. Strings in `kids` become text nodes, so all file text goes through `textContent`.
- State lives in attributes, never in class toggles: `aria-expanded`, `aria-checked`, `aria-pressed`, `data-over`, `data-drag`, `data-tone`, `data-variant`, `data-size`, `data-icon`, `data-auto`, `data-col`. A checkbox row keeps `role=checkbox` and `aria-checked` on the `button`; the `.ak-check` box inside it has no ARIA attribute and takes its look from the parent. `data-focus` and `data-hover` force a state for docs and tests.
- Geometry that changes per frame is a custom property in `style`: `--h` (track data height), `--ak-at` (0 to 1 across the data area), `--ak-cols` (bases in view), `--ak-swatch` (label stripe), `--ak-dy` (px a dragged track has moved), and on the root `--ak-vt`, `--ak-vb`, `--ak-vh` (section 6, sheet placement).
- The root takes no `gb:` class. Its layout is in the `.ak-browser` rule.
- Icons are inline SVG from `icon(name)`: 16 px grid, 1.5 px stroke, `currentColor`, `aria-hidden="true"`. No icon font, no image request.
- No element inside the root is `<section>`, `<h1>` to `<h6>` or `<select>`. Headings are `div role="heading" aria-level`. Host rules for those elements would leak in.

## 4. Component inventory

Sizes are CSS px. "Coarse" means `data-pointer="coarse"` on the root.

| Component | Class and markup | States |
|---|---|---|
| Root | `div.ak-browser[data-theme][data-pointer]` | light, dark, auto; fine, coarse; container steps under 560, 560 to 767, 768 to 1279, 1280 and wider |
| Toolbar | `div[role=toolbar]`, 40 px high in compact mode on one row | locus field, Zoom presets, zoom out, Zoom level slider, zoom in, Tracks, Export, Share, Highlights, Theme, Keyboard shortcuts, More (12 controls). Toolbar button labels hide under 1,000 px. The Zoom group moves onto a second row under 700 px. Its slider follows the active region. Presets run from Whole contig to Bases, with intermediate widths that fit the contig and pane. Under 560 Export, Share, Highlights, Theme and Keyboard hide and More opens them in `.ak-pop.ak-sheet[role=menu]`: the More menu holds 5 items, `button.ak-item[role=menuitem]`, Export, Share, Highlights, Theme and Keyboard shortcuts; Up and Down move between them. At 560 and wider More hides. Highlights opens the highlights panel |
| Button | `button.ak-btn` | rest; hover (`--ak-hover`); focus (2 px ring); `aria-pressed=true` or `aria-expanded=true` (accent-soft fill, accent text); disabled (muted text); `data-variant=outline` (1 px control-line border); `data-variant=primary` (accent fill, 600 weight); `data-size=sm` (24 px, 44 px coarse); `data-icon` (square) |
| Field | `label.ak-field > input` | rest; focus-within ring; placeholder in muted; `data-size=sm` (24 px, 44 px coarse); text that does not fit ends in an ellipsis |
| Locus field | `.ak-field`, search icon, input, span chip (`24 kb`, `80 bp`, `5 Mb`), `/` key cap. The input is a combobox (`role=combobox`, `aria-autocomplete=list`, `aria-expanded`, `aria-controls`, `aria-activedescendant`). Up to 316 px wide, shrinking to fit beside the Zoom group. Under 560 px it fills the available space | focus; invalid input keeps the text, sets `aria-invalid=true` and shows `No contig or feature named <text>` under the field in danger color (my call); `aria-busy=true` while `goTo` runs; `Name search unavailable` in the same line when the name index cannot be read |
| Key cap | `kbd.ak-kbd`, 20 px | static |
| Chip | `span.ak-chip`, 18 px | neutral; `data-tone=danger` (error code, monospace); `warn` (truncated, synthetic, contains URLs); `accent` |
| Segmented control | `div.ak-seg[role=radiogroup] > button[role=radio][aria-checked]` | unchecked; hover; checked (accent-soft fill, 1 px accent ring, 600); focus. Left and Right move and select. 24 px, 44 px coarse |
| Checkbox | `button.ak-check[role=checkbox][aria-checked]`, 16 px, or `button.ak-item[role=checkbox][aria-checked] > span.ak-check` with no ARIA attribute on the span | unchecked, checked, focus. Coarse adds a 44 px hit area with `::after` |
| Popover | `.ak-pop` | 1 px line-strong border, 10 px radius, `--ak-shadow` |
| Sheet | `.ak-pop.ak-sheet` with a first child `span.ak-grab`; a centered dialog adds `.ak-modal` | 560 and wider: popover at its opener, or dialog centered 40 px under the visible top of the root. Under 560: bottom sheet, full width, grab bar shown, bottom edge on the lower of the root's bottom and the screen's bottom, at most the visible root height minus 40 px. A sheet taller than its limit scrolls inside. Placement rule in section 6 |
| Scrim | `div` with `gb:absolute gb:inset-0 gb:z-20 gb:bg-scrim gb:rounded-lg` | under the modal dialogs (Export, Keyboard shortcuts) at every width, and under the track menu and selector when they are bottom sheets. None under Share or the detail panel |
| Menu row | `button.ak-item` | rest, hover, focus, `data-tone=danger` (Remove track). A plain button: the track menu is a dialog, so no `menuitem` role |
| Command block | `div.ak-cmd > code[tabindex=0] + button`; each word of the command is a `span` | Copy sits at the top right of the box; `Copied` for 2 s after a click. At every width it wraps between words only, so no command is cut; a word wider than the box scrolls sideways. Copy writes the command string, never the DOM text |
| Ruler head | grid: contig cell (name, length, and the band at the view center as a third line with `assembly.cytobands`), overview row `.ak-ruler` 20 px, ruler row `.ak-ruler` 24 px; with 2 or more regions a region header row sits above the overview row, and the head is 64 px | overview row: the plain bar, or with `assembly.cytobands` the ideogram (bands in `--ak-band` at the alpha of the stain, `acen` as 2 triangles in `--ak-band-acen`, `gvar` and `stalk` in `--ak-band-var`), under the lens, which then draws as a 1.5 px `--ak-selection` outline. A press and release under 3 px on the overview row centers the region on that contig position; a drag of 3 px or more zooms to the dragged range of the contig. The footer shows the position under the pointer and its band, as `chr17:43,100,000 q21.31`. Selected feature extent as a 2 px accent bar at the top of the ruler; center tag `.ak-tag`. Contig cell hides under 560 |
| Region header | `div` of `[data-regions]`, a 20 px region header row above the overview row of each column, with 2 or more regions only: a button with the name or locus (`chr17:43,044,295-43,125,483`; a name opened from the field first, then the locus in muted text from 160 px; under 160 px the header shows the locus) and a close button `button.ak-btn[data-icon]` with `aria-label` `Close region 2` | rest (`--ak-panel`); hover on the text button (`--ak-hover`); focus (2 px ring, inset by 2 px); active region: a 2 px `--ak-accent` top line and `aria-current="true"`. The text button has the title `Show only this region` and keeps that region alone; the close button removes its region. Columns split the data width equally with an 8 px gap, 100 px at least; the refusals are plain text lines under the locus field and in the live region: `At most 8 regions; remove 1.`, `BRCA3 is not a contig or a name; 2 of 3 regions found.`, `Locus text has 2,401 characters; the field takes at most 2,400.`, `3 regions need 316 px; the view is 250 px wide. Close a region or widen the view.` and `Open beside is off at 8 regions, the most the browser shows.` |
| Track | `div.ak-track[role=group][tabindex=0][aria-label="<name> track"]` with `.ak-label`, `.ak-body`, `.ak-edge` | rest; focus (ring inside the edge); `data-drag` (shadow, 2 px accent outline inside the edge, grip shown, moved by `--ak-dy`, full opacity); loading; empty; zoom message; truncated; rows hidden; error |
| Track label | `.ak-label` with `--ak-swatch`, grip `.ak-grip`, name (600), sub line (11 px muted), menu button `.ak-more` | hover or focus-within shows the grip; under 560 a 24 px strip above the body (32 px coarse) and the whole strip opens the menu; coarse at any width: the whole label opens the menu, grip hidden |
| Resize edge | `.ak-edge[role=separator][aria-orientation=horizontal]`, 7 px target | hover or drag: 2 px accent line and a tag `<n> px`. Hidden when coarse and under 560; Height in the menu replaces it. Height range 24 to 1,000 px, menu step 10 px (my call) |
| Drop line | `.ak-dropline` | shown at the landing gap while a label is dragged |
| Center line | `.ak-center` | dashed 1 px at the view center; `data-col` with `--ak-cols`: one base wide at 7 px per base or more |
| Name list | `div.ak-pop[role=listbox]` under the locus field, up to 10 `role=option` rows | row: name, type, `contig:start-end`, track name; hover and active (`--ak-hover`); `aria-disabled=true` and `<contig> is not in this assembly` for a hit off the assembly. Down and Up move, Enter picks, Esc and Tab close. 150 ms after the last key, from 2 characters. The `aria-live` line says `<n> names found` |
| Highlight band | a fill over the ruler row and under the data of every track, in `--ak-highlight`; a custom color at alpha 0.3. The overview row marks it over the whole contig | a press and release under 3 px on the ruler opens the popover; Shift+drag of 3 px or more on the ruler adds one, with a preview in `--ak-highlight`. in the config, a single position highlights 100 bp around it; touch cannot add a highlight, because both ways need a key |
| Highlight popover | `.ak-pop` under the ruler: the locus in monospace, `Zoom to`, `Remove`. Not modal | opens from a band; Esc closes it |
| Highlights panel | `.ak-pop.ak-sheet` under the Highlights button, not modal: a list with a color swatch, the locus, `Zoom to` and `Remove` per row, then `Clear all`; with no highlight `No highlights. Hold Shift and drag on the ruler, or press h.` | list; empty |
| Translation rows | in a sequence track with `frames` 3 or 6: rows +1, +2, +3, forward strand, reverse strand, then -1, -2, -3, each `textSm` plus 4 px high (16 px compact, 18 px large), with the label at the left edge on a `bg` chip. Default height (2 + frames) times that pitch: 80 or 128 px compact, 90 or 144 px large | from 4 px per base: blocks in 2 neutral shades (`panel`, `line` at half alpha, so a highlight shows through) with the amino acid in ink; start blocks `--ak-codon-start`, stop blocks `--ak-codon-stop`; from 0.5 to 4 px per base only start and stop blocks; hidden below 0.5 |
| Pointer line | `.ak-cursor` and `.ak-tip[role=tooltip]` | follows the pointer over the data area; hidden when coarse and under 560. Over the sample rows of a genotype matrix the tip has 3 lines: the sample name (`<name> (column <k>)` when a name repeats), the call class in words with `, phased` or `, haploid`, in its token color, and `<contig>:<pos> <REF>><ALT>` of the variant the pixel shows |
| Track message | `.ak-msg` | `Zoom in to see bases`; `Zoom in to see reads` with `Zoom to 30 kb`; `Zoom in to see variants` with `Load anyway`; `No features in <locus>` |
| Loading | `.ak-bar[role=progressbar] > i`, `.ak-skel`, pill `Loading reads` | determinate by bytes (`Loading 1.4 of 3.1 MiB` in the sub line); indeterminate: bar at 100% width and 40% opacity. The body keeps `--h` |
| Truncated | chip `truncated`, text `1,000,000 records drawn. One query stops at 1,000,000 records or 256 MiB.`, `Zoom in`. With 2 or more regions and read links on, a column that holds more than 4,096 SA segments shows the chip with `Split read links from chrA:1-20,000: the window holds more than 4,096 SA segments, so later segments draw no link` and the fix `visibilityWindow: 20000`; when `modsCut` also cuts the column, that one shows | text hides under 560 |
| Rows hidden | pill `+N rows hidden` bottom-left | at 1 px rows, or at the fixed `readHeight`, adds ` at N px per row. Drag the track edge to show more.` at 560 and wider |
| Error row | `div[role=alert]`: alert tile (20 px, danger-bg), title (600, ink), `.ak-chip[data-tone=danger]` with the code, message, fix line, `.ak-cmd`, `Retry` | one per code: cors, no-range, redirect, no-index, too-large, contig, format, http. Sub line `<format>, not loaded`. 3 lines: title with chip and message; fix line; command box with `Retry` at its right. The command box fills the row, so every box and every `Retry` ends at the same x. Under 560 `Retry` sits under the box. The body is 80 px and grows when text wraps |
| Footer | 26 px: `.ak-legend`, pointer position, scale | the legend, for an alignment track, names `forward` and `reverse` (the 2 quiet bodies; under Color by first-of-pair strand `first-of-pair forward` and `first-of-pair reverse`), the 6 pair colors under Color by insert size and orientation, the tag values under Color by Tag, `shared change`, `single-read change`, insertion, deletion, soft clip and the 3 junction strands (plus, minus, no strand tag) while the junction band shows; a variant track with arcs in view adds the line keys (`mark: line`) `DEL arc`, `DUP arc`, `INV arc` and `BND arc`, with `BEDPE pair` in place of `BND arc` on a BEDPE track, and 3 plain notes: `N arcs not drawn: 500 draw per region, longest first`, `Arcs show at 5,000 records or fewer in the window` and `Arcs need a track 34 px or taller`; with 2 or more regions a variant track adds the note `N joins not drawn: 500 draw per track` and keeps the key of a class drawn only as joins; an alignment track with read links drawn adds the line key `mate link` and the dashed key `split read link` (`mark: dash`), each only when one of its kind drew, and the note `N read links not drawn: 500 draw per track`; a variant track with genotypes on adds one key per call class seen in the window (`hom ref`, `het ref/alt`, `hom alt`, `het alt/alt`, `partial call`, and `no call` as a background swatch with a dashed outline) and up to 5 plain notes: `Genotypes show at 5,000 records or fewer in the window`, `No GT field in view`, `Genotypes drawn in <j> of <k> regions`, `No sample name holds "<text>"` and `Select a variant to sort by its calls`, the one with the filter text living in the DOM only; a sequence track with frames adds `start codon` and `stop codon`; a multi-signal track lists its sources by name with their colors, a line mark in the line style and a box otherwise, and a heatmap lists 2 ramp keys, `above zero` and `below zero`. The legend shows one line (2 lines and a 42 px footer under 560) and leaves out whole items that do not fit, from the end; it never scrolls. A group name sits inside its first item, so no name is left alone. Position hides under 768 |
| Detail panel | `aside.ak-detail` | 296 px in flow at 768 and wider, 336 px at 1280 and wider; 560 to 767: overlays the tracks at the right; under 560: bottom sheet, at most 50% of the visible root height. The field list is `div[tabindex=0][role=group][aria-label="Fields of <name>"]` and scrolls. Feature, variant and read variants below |
| Track menu | `.ak-pop.ak-sheet[role=dialog][aria-label="<name> track menu"]`, not modal, 324 px. It holds radiogroups, checkbox buttons, fields and plain buttons. Its opener has `aria-haspopup=dialog` | per track type, below |
| Track selector | `.ak-pop.ak-sheet[role=dialog]`, 432 px on desktop. Pin keeps it open while navigating. Tree and Table support All, Favorites, Recent and Visible. A find block sits under the header on every list with the input `Filter tracks`, the button `Clear filter and facets`, a `Metadata` disclosure with one chip group per key, and a status line. The list shows folders (a row of `button.ak-item[aria-expanded]` holding the chevron and the name, `aria-label` `<path> folder`, then a count span `<n> tracks` that the button names with `aria-describedby`, then a `Show all` button), at most 200 track rows per list and a `Show 200 more` button (`aria-label` `Show 200 more tracks`, `Show 200 more in <path>` or `Show 200 more results`). Facet chips are `span > button` holding the value only (`aria-label` `<key>: <value>`), with the count in a span beside the button, named by `aria-describedby`. In result mode `Show all` (`aria-label` `Show all results`) has its hidden-result count in a span after it. The counts sit outside the buttons so each visible button text lies inside its `aria-label` (WCAG 2.5.3, axe `label-content-name-mismatch`) | idle; URL typed; drag-over (`.ak-drop[data-over]`, `Drop to add N tracks`); local files to reopen; folder open or closed; filter text; chips pressed; result list |
| Export dialog | modal sheet, 400 px | SVG; PNG with Pixel ratio |
| Share panel | sheet, 440 px, under the Share button. The decoded link is `pre[tabindex=0][role=group][aria-label="Decoded link"]` with `white-space:pre`, one track per line, no height limit, sideways scroll | rest; copied; `hash:false` (link part hidden). Rules below |
| Shortcuts sheet | modal sheet, 720 px | static |

### Track menus

All menus start with the name and `file name, index type`, then Height (minus, field, plus). All end with Move up, Move down, Remove track.

| Track type | Rows between | Maps to `TrackConfig` |
|---|---|---|
| Alignment | Display: Coverage and reads, Coverage only. Color by: None, Strand, First-of-pair strand, MAPQ, Insert size and orientation, Tag (a `Color tag` field), Base modifications (a `Cutoff` row with the buttons `Lower cutoff` and `Raise cutoff` and the field `Cutoff, 0.1 to 0.9`, a `Modification` radio list of All codes, 5mC, 5hmC, 6mA and Other codes, and the note `The cutoff picks the color of each call. It hides no read and no call.`). For insert size the note is `Expected insert 280 to 420 bp, from 1,204 pairs` or `Insert size needs 1,000 proper pairs in view, or insertMin and insertMax`. Group by: None, Allele at a position (the line `Grouped at chr1:3,001` with `Clear`), Tag (a `Group tag` field). Sort at center: None, Base, Strand, MAPQ. View as pairs. Shade by base quality. Link reads across regions (a check, shown at 2 or more regions, checked unless `mateLinks` is `false`). Show junctions: Auto, On, Off. Read height: Auto, 10 px, 4 px, 1 px. Filters: Hide secondary reads, Hide supplementary reads, Show soft clips, Minimum MAPQ, Tag (a field such as `RG:sample1`). Note: `Unmapped, QC-fail and duplicate reads are never drawn.` | `mode` `expanded` or `density` (my call), `colorBy`, `colorTag`, `groupBy`, `groupTag`, `group` and `groupKind`, `sortBy` (None deletes it), `pairs`, `quality`, `mateLinks` (checked deletes it), `junctions`, `readHeight` (Auto deletes it), `hideSecondary`, `hideSupplementary`, `softClips`, `minMapq`, `filterTag`, `insertMin`, `insertMax`, `modThreshold` (0.5 deletes it), `modCode` (All codes deletes it) |
| Feature | Display: Expanded, Collapsed, Density. Note: `Density replaces the rows above 5,000 features in view.` | `mode` |
| Signal | Summary: Mean, Max, Min. Style: Bars, Line, Points. Scale: Auto, Fixed. Range (2 fields, shown for Fixed) | `summary`, `style`, `min`, `max` (Auto deletes both) |
| Multi-signal | A signal track with 2 or more sources. Layout: Overlay, Stacked, Heatmap (above 12 sources Overlay and Stacked are `aria-disabled` and the note `Heatmap above 12 sources` describes them; a change sets the layout's default height). Summary: Mean, Max, Min. Style: Bars, Line, Points (hidden in a heatmap). Scale: Shared, Each, Fixed (Range, 2 fields, shown for Fixed). Sources: a list of at most 288 px that scrolls, one line per source with its color swatch and name, and for a failed source a `.ak-chip[data-tone=danger]` with its code and its message. `Retry failed sources` shows while a source is not loaded and reopens the track | `layout`, `summary`, `style`, `scale`, `min`, `max` (Shared and Each delete `min` and `max`) |
| Variant | Arcs: Auto, On, Off. Note: `Auto joins breakend pairs and BEDPE rows. On adds deletions, duplications and inversions. Up to 500 per region, at 5,000 records or fewer in the window.` With 2 or more regions, Auto and On also draw joins, one curve between the 2 ends of a key that sit in 2 regions: breakend pairs and BEDPE rows under Auto, and deletions, duplications and inversions too under On, up to 500 per track. Off draws none. A change on a track with no `height`, at the default height of the old value, sets the default height of the new value; a dragged height stays. Genotypes (check, shown for a VCF with sample columns or with genotypes on). With genotypes on: Sample height: Auto, 8 px, 4 px, 1 px. Sort samples: File order, Name, Call at the selected variant. Filter samples (a text field of at most 100 characters). Sort and filter set no option. | `genotypes`, `sampleHeight` (Auto deletes it), `arcs` (Auto deletes it) |
| Sequence | Translation: Off, 3 frames, 6 frames. Choosing one sets the track height to its default | `frames` |

### Detail panel content

- Header: name (17 px, 600), subtitle, a glyph of the whole feature (18 px high, same draw code as the track), `Zoom to feature`, `Copy location`, `Open beside`, `Open mate`, close button. `Open beside` adds a region on the item's extent to the right of the region the item sits in; at 8 regions it is disabled and its title is `Open beside is off at 8 regions, the most the browser shows.`; in a view too narrow for another 100 px column it shows the `3 regions need 316 px` refusal and adds none. `Open mate` shows for a variant with a far end (a breakend with a mate, a deletion, duplication or inversion, a BEDPE row) and hides for a single breakend, a read, a feature, coverage and a junction. It opens the far end as a region right of the detail's region, with the active region, the detail and the focus unchanged. At 8 regions it is disabled with the title `Open mate is off at 8 regions, the most the browser shows.` Its success text in the live region is `Opened region 2 of 2, chrB:4,948-5,947, the mate of bnd1.` A refusal adds no region and writes one of 7 lines to the status line and the live region, in this order: `Open mate: no variant detail is open`, `Open mate: 8 regions are open, the most the browser shows`, `Open mate: bnd1 is a single breakend, which has no mate to open`, `Open mate: the mate lies on chrZ, which the assembly does not have`, `Open mate: the mate of bnd1 lies in region 1 of 2, chrA:9,501-10,500`, `Open mate: 3 regions need 316 px and the view is 250 px wide` and `Open mate: 8 regions need 2,500 characters of locus text, and a link holds 2,400`.
- Feature: subtitle `<type> of gene <parent name>, <plus or minus> strand`. Rows Location, Length, CDS. Table `Children, all N` with Type, Start, End, bp, one row per child, 1-based inclusive. Then `Attributes, as given in <file>` with every attribute, keys and values in monospace.
- Variant: subtitle `<class>, <REF> to <ALT>`, and for a BEDPE record `pair, <this anchor> to <other anchor>`. Rows Location, ID, QUAL, FILTER as given. Table of every INFO key with its `##INFO` description. A BND mate is a link that moves the view. After `Mate`: `Join` (`lead` and `right` set; one of 4 texts such as `after this base: chr1:5,001 and the bases to its right`), `Strands` (`+ -`, `.` for an unset side), `Breakend` (`single, open to the right` or `left`) and, for BEDPE, `This anchor` and `Other anchor` as `chr1:1,000-1,100 (+)`, the other as a link. With genotypes on, a section `Sample <name>` lists every FORMAT key of the clicked sample with its `##FORMAT` description, in monospace; without a clicked sample it reads `Click a sample row to show its fields`. With genotypes off, the sample columns show as text. A mate contig the assembly lacks shows as text.
- Read: subtitle `<length> bp read, <strand> strand`. Rows Position, MAPQ, CIGAR, Flag (decoded to words), Mate (link). Tags as given.
- Coverage column of a reads track under Color by Base modifications: a section `Base modifications, cutoff 0.5` (the current cutoff) under the counts. A table with the header `At or above 0.5`, `Under 0.5`, `No call` and the rows `Forward reads` and `Reverse reads`, then the line `By code, at or above 0.5: 5mC 1, 5hmC 1, 6mA 0, Other codes 0` and the readout text. At or after the column where the call cap stopped, only `The call cap stopped before this column, so its calls were not read.`
- Read with MM and ML: a section `Base modifications, from MM and ML` before Tags. One monospace line per entry (`C+m. 4`), then a table Position, Strand, Code, Probability (`0.781 to 0.785`, the byte range; `none` without ML; `insertion or clip` for a base the read does not align). `First 200 of 250 calls` when more calls exist. A read whose tags cannot be read shows `Not read: <cause>` only.
- No field is interpreted. No pathogenicity, pass or fail cue.

### Share rules

- The link is `location.href` without its hash, then `#`, the other hash keys as they are, and `gb=<base64url of the state JSON>`. `writeHash` builds it.
- The state in the link is `getState()`: the locus, the highlights and every configured track in order, each with `id`, `visible`, `height` and its display options. Hidden tracks are in, so order and heights come back and a hidden track stays hidden. An ID is the caller's `id` or an 8-hex hash, so it holds no URL and no file name (my call: the design spec says "the visible track IDs"; plan Task 14 `getState` returns every track. The user must confirm).
- The decoded text is `'{"v":1,"locus":'+JSON.stringify(locus)+',"tracks":[\n'+tracks.map(t=>' '+JSON.stringify(t)).join(',\n')+']'+(highlights?',\n"highlights":'+JSON.stringify(highlights):'')+'}'`. It parses to the same value as `getState()`. The `"highlights"` line follows `"tracks"` whenever the state holds the key, and `getState()` always writes it, an empty list included. A state without the key keeps the highlights of the config at start-up; after that `setState` replaces the whole view state.
- The panel lists `In the link`: The locus, The ID of every track, shown or hidden, in order, Height and display options, Highlights, and Read filters and tag values. Tag values (read groups, samples) come from file content, which is why they have their own item. `Never in the link`: Track URLs, File names, Sample columns of VCF files and Sample names, the sample filter, the sort and the row position. A line under the lists reads `They are never in the link.` A name index and its text are never in the link either.
- `Open mate` adds one locus token to the link, as any region does, and `mateLinks: false` is in it only when set. Read names, SA text and variant IDs are never in the link, the state, the session file or the console. 3f adds none to an event; the `select` event keeps the read name or variant record it has carried since release 1.
- `BrowserConfig.hash:false`: the page URL is never written. The Share button stays. The panel hides the link field, `Copy link`, the 2 lists and the decoded text, and shows the line `This page does not put the view in its address.` above the Session file part (my call).
- `Copy link` needs `navigator.clipboard`. Without it the field text is selected and the status line reads `Press Ctrl+C or Cmd+C to copy.` (my call).

### Export figure

- The figure is the label column plus the data area, by the 44 px ruler head (64 px with 2 or more regions: every region's header, overview and ruler in the columns of the screen with the 8 px gap), plus each visible track at its height with its 1 px top line. The toolbar, the footer with the legend, the detail panel and the root border are left out.
- Width is `--ak-gutter` plus the data width. Under 560 px, where the column is 0, the figure uses a 152 px column (my call).
- Each track draws its name (600) and sub line (11 px, muted) in the label column, with the label stripe. The contig name and length fill the head cell.
- Joins and read links draw as lines in the figure, in the cap order of the screen with the active region first. They carry no name, and lines and curves count no cell toward the 200,000 of the SVG cap.
- Not drawn: the legend, the center line, the pointer line and readout, the selection outline, pills and buttons. A track with a message or an error draws its title line in muted text (my call).
- The Size field shows width by height times the pixel ratio. The frames of screen 9 give 666 x 391 px: 152 + 514 wide, and 44 + (24 + 70 + 150 + 58 + 40) + 5 high.

### Feature labels

- A label is the feature name in `ink`, 11 px, measured with `measureText`. Features take labels in this order: the selected feature, then by row, then by start.
- Candidates, in order: left of the feature (6 px gap, 10 px for the selected one), then right of it. The selected feature has a third: above its left end.
- A candidate is taken when it lies inside the data area, is 4 px or more from every other feature of its row, and is 4 px or more from every label already placed in that row. Otherwise the feature has no label at this zoom.

### Copy

- Sentence case. No final period on labels and buttons. Numbers use thousands separators. Loci are 1-based inclusive: `synth1:1,204,001-1,228,000`.
- Buttons say what happens: `Zoom to 30 kb`, `Load anyway`, `Copy link` then `Copied`, `Export SVG`, `Export PNG`, `Save session.json`, `Choose file`, `Zoom to feature`, `Copy location`, `Retry`, `Remove track`.
- Error rows. `BrowserTrackError.fix` holds the instruction on line 1 and the command on the following lines; the UI splits at the first newline (my call).
- Commands are for a POSIX shell. Every URL and file name is inside single quotes, and a `'` in it is written `'\''`. Checks use GET with a 100-byte range, never HEAD: a presigned S3 or GCS URL signs the method and answers 403 to HEAD. No command prefills a guessed value.

| Code | Title | Message | Fix line | Command |
|---|---|---|---|---|
| cors | Request blocked | `<host> sent no CORS headers, or the network failed.` | Send these headers from the file host: | the 3 header lines |
| no-range | Byte ranges are off | `The host answered 200 to a Range request for <file> (<size>).` | Turn on byte ranges on the host. This must print 206: | `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` |
| redirect | Redirect not followed | `<url> answered with a redirect.` | Use the final URL. This prints it: | `curl -s -o /dev/null -L -r 0-99 -w '%{url_effective}\n' '<url>'` |
| no-index | No index found | `Tried <a>, <b> and <c>.` | Create one next to the file: | `samtools index '<file>'`, or `tabix -p vcf`, `tabix -p gff`, `tabix -p bed` with `'<file>'` |
| too-large | File too large to load whole | `<file> is <size>. Files without an index load up to 64 MiB.` | Compress and index it: | one command per format, below |
| contig | No contig named `<name>` | `<file> starts with contigs <first 5>.` | Add the name this file uses for `<name>` to the assembly aliases: | `assembly: { aliases: { <name>: ['<contig name in <file>>'] } }` |
| format | Cannot read `<file>` | `Line <n> has <k> columns. BED needs at least 3.` or the byte offset | Look at the line: | `sed -n '<n>p' '<file>'` |
| http | Request failed | `<url> answered <status> <text>.` | Check that the URL is public and that its signature has not expired. This must print 206: | `curl -s -o /dev/null -w '%{http_code}\n' -r 0-99 '<url>'` |

The contig command keeps the placeholder `<contig name in <file>>` as text. The UI never picks one of the file's contigs, because a wrong pick draws another chromosome's records. `aliases` sits inside `assembly` (`AssemblyConfig`, plan Task 8). When the page passed `aliases` as a file, the command is one tab-separated line for that file: `<name>`, a tab, then the placeholder.

The `-r 0-99` in the redirect command keeps `curl -L` from downloading the whole file.

too-large commands, `<f>` is the file name. Each keeps header lines first, splits on tabs and sorts in the C locale:

```sh
# GFF3 (GTF: the same with -p gff)
(grep '^#' '<f>'; grep -v '^#' '<f>' | LC_ALL=C sort -t$'\t' -k1,1 -k4,4n) | bgzip > '<f>.gz' && tabix -p gff '<f>.gz'
# VCF
bcftools sort -Oz -o '<f>.gz' '<f>' && tabix -p vcf '<f>.gz'
# BED
LC_ALL=C sort -k1,1 -k2,2n '<f>' | bgzip > '<f>.gz' && tabix -p bed '<f>.gz'
```

## 5. Data palette on the Painter `Colors` interface (plan Task 11)

`readColors(el)` reads each token with `getComputedStyle(el).getPropertyValue`, trims it, and falls back to the light value when it is empty (jsdom). It runs again when `data-theme` changes or `prefers-color-scheme` changes.

```ts
interface Colors{
  ink:string;muted:string;bg:string;panel:string;line:string;lineStrong:string;controlLine:string;accent:string;accentSoft:string;warn:string;
  base:Record<'A'|'C'|'G'|'T'|'N',string>;
  strand:{fwd:string;rev:string;fwdEdge:string;revEdge:string};
  read:{fwd:string;rev:string};pair:Record<'short'|'long'|'rl'|'ll'|'rr'|'other',string>;pairBody:Record<'short'|'long'|'rl'|'ll'|'rr'|'other',string>;
  tag:string[];tagOther:string;codon:{start:string;stop:string};band:string;bandAcen:string;bandVar:string;mod:Record<'m'|'h'|'a'|'other'|'low',string>;gt:Record<'ref'|'het'|'alt'|'mixed'|'part',string>;
  coverage:string;allele:string;mismatch:string;insertion:string;deletion:string;softclip:string;
  signal:{pos:string;neg:string};
  variant:Record<'snv'|'mnv'|'ins'|'del'|'sv'|'bnd',string>;
  gene:string;cds:string;utr:string;selection:string;highlight:string;
  font:string;mono:string}
```

| `Colors` field | Token | Drawn as |
|---|---|---|
| `ink`, `muted`, `bg`, `panel`, `line`, `lineStrong`, `controlLine`, `accent`, `accentSoft`, `warn` | `--ak-ink`, `--ak-muted`, `--ak-bg`, `--ak-panel`, `--ak-line`, `--ak-line-strong`, `--ak-control-line`, `--ak-accent`, `--ak-accent-soft`, `--ak-warn` | feature labels in `ink`; axis labels and scale text in `muted`, 11 px `font`; zero lines in `line`; minor ruler ticks `lineStrong` (y 20 to 24), major ticks `controlLine` (y 9 to 24); truncation edge dashed in `warn` |
| `base.A` … `base.N` | `--ak-base-a` … `--ak-base-n` | Sequence track: letters 12 px `mono`, 600 for the forward row and 400 for the reverse row, at 7 px per base or more; blocks 12 px high down to 0.5 px per base. Reads: a mismatch tile in the base color with a 9 px 600 `mono` letter at 7 px per base or more, in `bg` on a full tile and in `ink` on a tile below full opacity; a tick in the base color below that. A shared change draws at full color and any other mark at 0.3 |
| `strand.fwd`, `strand.rev` | `--ak-strand-fwd`, `--ak-strand-rev` | read body. Under 12 px per read the 2 tints are the only strand cue |
| `strand.fwdEdge`, `strand.revEdge` | `--ak-strand-fwd-edge`, `--ak-strand-rev-edge` | the 3' end of a read in rows of 4 px and taller: a 1.5 px cap, or the read's width if narrower, in place of the 5 px point of the first draft. The label stripe of an alignment track |
| `read.fwd`, `read.rev` | `--ak-read-fwd`, `--ak-read-rev` | the quiet read body, the default |
| `pair`, `pairBody` | `--ak-pair-short` to `--ak-pair-other` | `pair`: the cap and the pair line of a read of that class. `pairBody` is derived: each `pair` color mixed 25% into `bg`, the body of that class |
| `tag`, `tagOther` | `--ak-tag-1` to `--ak-tag-8` | the body of a read by the rank of its tag value. `tagOther` is `coverage` mixed 25% into `bg`: the body of a value past the 8th |
| `codon.start`, `codon.stop` | `--ak-codon-start`, `--ak-codon-stop` | the start and stop blocks of a translation row |
| `band`, `bandAcen`, `bandVar` | `--ak-band`, `--ak-band-acen`, `--ak-band-var` | the ideogram in the overview row, with `assembly.cytobands`: a `gpos` band in `band` at the alpha of its stain (0.25, 0.33, 0.5, 0.66, 0.75, 1), the 2 centromere triangles in `bandAcen`, a `gvar` band and the 3 px `stalk` bar in `bandVar`. A `gneg` band is the `bg` of the body, inside a 1 px `lineStrong` outline |
| `mod` | `--ak-mod-m`, `--ak-mod-h`, `--ak-mod-a`, `--ak-mod-other`, `--ak-mod-low` | Color by base modifications: `m` is 5mC, `h` 5hmC, `a` 6mA and `other` any other code, each at or above the cutoff, on the read and in the strip. `low` is a call under the cutoff and the fill of the strip above the bars. Each is 3:1 or more on `read-fwd`, `read-rev` and `bg` |
| `gt` | `--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed`, `--ak-gt-part` | Sample matrix of a genotype track: one cell per call, `ref` hom ref, `het` het ref/alt, `alt` hom alt, `mixed` het alt/alt, `part` partial call. A no call cell draws `bg`. The color is the call class and nothing else |
| `coverage` | `--ak-coverage` | histogram fill at alpha 0.3 and a 1.25 px top line at alpha 1. Allele bars in base colors are 3:1 or more against that fill |
| `allele` | `--ak-allele` | the part of a coverage bar that belongs to an indel allele |
| `mismatch` | `--ak-mismatch` | no reads mark: a pixel of one read row under 1 px per base that holds 2 or more different mismatch bases draws in the base color of the lowest of them (A, C, G, T, N), so the legend has no mismatch key |
| `insertion` | `--ak-insertion` | an I-beam 2 px wide with 7 px serifs at 10 px rows; a 1.5 px tick at 4 px rows |
| `deletion` | `--ak-deletion` | the body is cleared to `bg` over the gap and a 2 px line joins the 2 parts; the length in `ink` when the gap is 12 px or wider |
| `softclip` | `--ak-softclip` | soft-clipped ends when `softClips` is true; the outline of a MAPQ 0 read in Color by MAPQ |
| `signal.pos`, `signal.neg` | `--ak-signal-pos`, `--ak-signal-neg` | bars, line (1.5 px) or points (2 px) above and below the zero line |
| `variant.snv` … `variant.bnd` | `--ak-var-snv` … `--ak-var-bnd` | one glyph per class, 14 px high: SNV a 3 px tick; MNV 2 ticks 1 px apart; insertion a 10 px caret on a 1.5 px stem; deletion a bracket (3 px floor, 2 posts) over its span, 11 px minimum; SV an outlined bar over its span (1.5 px stroke, fill alpha 0.2) with `<type> <length>` inside when 70 px or wider; BND a flag. Density: bars in `variant.snv`. Arcs: the same 4 tokens by arc class (`del`, `dup`, `inv`, `bnd`) in a band of `min(40, h - 22)` px above a 22 px marks strip, quadratic, 1.5 px wide (3 px selected), alpha 1, dashed `[4, 3]` for IMPRECISE; stubs 14 px wide with the mate label in `--ak-muted`; a CIPOS or CIEND bar of 2 px on the baseline. No band under 34 px |
| `gene`, `cds`, `utr` | `--ak-gene`, `--ak-cds`, `--ak-utr` | intron line 1 px and strand chevrons every 36 px in `gene`; CDS 11 px high in `cds`; UTR 5 px high in `utr`; density fill in `gene` at alpha 0.34 with a 1.5 px top line |
| `selection` | `--ak-selection` | 1.5 px outline, 3 px radius, 4 px outside the selected feature, over `accentSoft`; the overview lens; the extent bar on the ruler |
| `highlight` | `--ak-highlight` | fill of a highlighted region, drawn under the data |
| `font`, `mono` | `--ak-font`, `--ak-mono` | canvas and SVG font families |

- Color by MAPQ (my call): MAPQ 20 or more draws the body in `strand.fwd`; 1 to 19 draws `bg` with a 1 px outline in `strand.fwdEdge`; 0 draws `bg` with a 1 px outline in `softclip`.
- Alpha goes through the Painter (`rect(...,alpha)` and `path(...,alpha)`), so token values stay plain colors and a host may set any CSS color.
- SVG export writes the resolved color values and `font-family`, never `var()`.
- Variant colors mark the class only. No red or green for good or bad, no pathogenicity cue.

## 6. Responsive rules

Steps are container widths of `.ak-browser` (`container-type:inline-size`), so they hold in a sidebar or a grid cell.

| Container width | Label | Toolbar | Detail panel | Menus, selector, dialogs | Other |
|---|---|---|---|---|---|
| under 560 px (the 400 px frame) | a 24 px strip above each track, 32 px when coarse; `--ak-gutter:0px`; data spans the full width | locus field, Tracks and More above the Zoom group. `/` key cap hidden | bottom sheet, at most 50% of the visible root height | bottom sheets, at most the visible root height minus 40 px; track menu and selector over a scrim | contig cell, pointer line, resize edges and drag handles hidden; footer shows the legend on 2 lines and the scale; `Retry` sits under its command |
| 560 to 767 px | column, `--ak-gutter:120px` | icons only | overlays the tracks at the right, 296 px, with shadow | popovers and centered dialogs | footer hides the pointer position |
| 768 to 1279 px | column, 152 px | icons with labels | in flow at the right, 296 px; the tracks get the rest | popovers and centered dialogs | |
| 1280 px and wider | column, 152 px | icons with labels | in flow, `--ak-detail:336px` | popovers and centered dialogs | |

- `data-pointer="coarse"` works at every width: `--ak-control:44px`, small buttons, segments and small fields 44 px, checkboxes get a 44 px hit area, resize edges and drag handles are hidden, a tap on a label opens the track menu, and Height, Move up and Move down in the menu replace drag.
- The root sets `data-pointer` from `matchMedia('(pointer:coarse)')` at mount, then from each `pointerdown`: `touch` gives `coarse`, `mouse` and `pen` give `fine`. A laptop with a touch screen therefore switches as the user switches (my call).
- Track heights do not change with width. The page scrolls vertically. Tracks hold no scrolled content, except that the sample rows of a genotype track scroll inside by wheel, keys and a touch scrollbar.

### Sheet placement

The root is often taller than the screen: 8 tracks on a phone are about 1,000 px. `container-type:inline-size` also makes the root the containing block of `position:fixed`, so a sheet cannot be fixed to the screen. Script places it instead.

- While any sheet, dialog or the detail sheet is open, the root carries 3 properties in px. With `r=root.getBoundingClientRect()` and `v=window.visualViewport`: `--ak-vt=clamp(v.offsetTop-r.top,0,r.height)`, `--ak-vb=clamp(r.bottom-(v.offsetTop+v.height),0,r.height)`, `--ak-vh=r.height-vt-vb`.
- They are set on open and again on `scroll` (window, capture), on `resize`, and on `visualViewport` `resize` and `scroll`, once per animation frame. They are removed when the last sheet closes. Unset, the CSS falls back to the whole root.
- Before the first measurement the opener is scrolled into view with `scrollIntoView({block:'nearest'})`.
- Bottom sheet (under 560 px): `bottom:var(--ak-vb)`, `max-height:calc(var(--ak-vh) - 40px)`; the detail sheet uses `calc(var(--ak-vh) * .5)`.
- Centered dialog `.ak-modal` (560 px and wider): `top:calc(var(--ak-vt) + 40px)`, `max-height:calc(var(--ak-vh) - 56px)`.
- Popover (560 px and wider): opens under its opener. Script moves it up, then left, until it lies inside the visible part of the root with an 8 px margin. `max-height:calc(var(--ak-vh) - 16px)`.
- A sheet taller than its limit scrolls inside. Every sheet holds focusable controls, so the scroll is reachable by keyboard (axe passes a scrolling track menu, checked at a 300 px visible height).
- Limit: the visible part is measured against the visual viewport. A host that puts the root in its own scrolling box smaller than the screen gets sheets that may sit outside that box (my call, not handled in release 1).
- Screen 7, fourth frame, shows a 1,000 px root on a 400 by 640 px screen.

### Touch

- `.ak-body` has `touch-action:pan-y`: a vertical drag scrolls the page, and a horizontal drag reaches the browser as pointer events and pans the view.
- `.ak-gtbar`, the scrollbar of the sample rows of a genotype track, sits at the right edge of the rows: `aria-hidden=true`, `touch-action:none`, a 24 px hit area, a 4 px thumb in `--ak-muted` on `--ak-line`. It shows only when more samples are listed than rows fit. A drag moves the rows in proportion to the thumb. It is the touch route to the rows, since a vertical drag on the body scrolls the page.
- `.ak-ruler` (overview and ruler), `.ak-edge` and `.ak-grip` have `touch-action:none`, so drag-to-zoom, resize and reorder get every pointer event.
- Pinch is computed from 2 pointers on `.ak-body`, each held with `setPointerCapture`: the zoom factor is the distance now over the distance at the start, around the midpoint. `pan-y` stops the page's own pinch zoom over the tracks.
- No CSS here sets `touch-action` on the root, so the toolbar, sheets and footer scroll and zoom as the page does.

## 7. Keyboard map

| Key | Action | Source |
|---|---|---|
| Left, Right | pan the active region by 10% of its width | plan Task 12 |
| `+`, `-` | zoom the active region 2x in, out | plan Task 12 |
| `,`, `.` | with 2 or more regions, make the previous or next region the active one and say `Region 2 of 3, chr2:1-500` in the live region. They stop at the first and last region and do nothing at 1 region, in a text field, with a modifier or with a panel other than the detail panel open. Joins and read links refill from the new active region and fetch nothing | release 2b design |
| `/` | focus the locus field and select its text | (my call) |
| Enter in the locus field | go to the locus or feature | design spec |
| Tab, Shift+Tab | toolbar controls, then each track (the track, then its menu button), then the detail panel | design spec: focusable tracks |
| `]`, `[` on a focused track | in the column of the selection, else the active column, make the next or previous item in view the current item: features, variants or reads, ordered by start, then row. The first press takes the item nearest the center line. The view does not move, and the keys stop at the ends. A variant whose arc shows in view is an item, even when its glyph lies outside the view; the live region adds `, mate <contig>:<pos>` or `, single breakend`, and `, linked to region <k>` when the key of a variant is in a join | (my call), WCAG 2.1.1 |
| Up, Down on a focused genotype track | move the sample cursor 1 row and scroll it into view; at either end the key passes to the page | (my call), WCAG 2.1.1 |
| PageUp, PageDown on a focused genotype track | move the cursor one page less 1 row | (my call), WCAG 2.1.1 |
| Home, End on a focused genotype track | first or last listed sample | (my call), WCAG 2.1.1 |
| `s` on a focused genotype track | cycle the sort: file order, name, call at the selected variant | (my call) |
| Enter on a focused track | open the detail panel for the current item and move focus to it. With no current item, take the first item in view of the column of the selection, else of the active column. On a track with 2 or more sources, Enter writes `<track> at <contig>:<pos>: <name> <value>, ...` for the center of the active region to the live region, in config order. A single-source signal track does nothing. | (my call) |
| Enter or Space on a track's menu button | open its menu | native button |
| Alt+Up, Alt+Down on a focused track | move the track | design spec |
| Tab in the track menu; Left, Right in a segmented control | Tab moves through the controls of the menu; a segmented control is one Tab stop and a segment is selected as it gets focus | WAI-ARIA dialog and radiogroup |
| Esc | close the top menu, panel or dialog and return focus to the control that opened it. Esc in the filter field with text clears it and keeps the picks (`Esc in the filter field`); Esc in the empty field closes the panel. Esc during input method composition does nothing | (my call) |
| `?` | open the shortcuts sheet | (my call) |
| `h` | highlight the extent of the selected item, or the visible window of the active region when nothing is selected. Says `Highlighted chr1:1,001-2,000` in the live region | release 2a design |
| Press and release on the overview row | center the region on the contig position under the pointer, keeping its span | release 2b design |
| Drag on the overview row | zoom to the dragged range of the contig; a drag of 3 px or more counts, and the drag handlers of the 24 px ruler row stay as they are | release 2b design |
| Shift+drag on the ruler | highlight the dragged region; a drag of 3 px or more counts, and a plain drag zooms. The modifier is read at the press | release 2a design |
| `g` on a focused alignment track | group the reads by allele at the shared change nearest the center line of the active region, or clear the grouping. The live region says the groups and the counts of the column (`Grouped at chr1:3,001: T 12 reads, reference 19 reads; depth 31, A 0, C 19, G 0, T 12, ins 0, del 0`), `No shared change in view`, `No reads at chr1:51` or, for a tag grouping, `Grouped by HP: N groups`. Under Color by base modifications the announcement and the pointer readout over the coverage and the strip end with the share of the column, as `; 2 of 3 called bases at or above 0.5`, or `; no calls`. Esc says `Grouping cleared` | reads design |
| Down, Up, Enter, Esc, Tab in the locus field | move the active name row, pick it (Enter runs `goTo` when no row is active, and does nothing while an input method editor composes), close the list | release 2a design |

- Single-key shortcuts act only while focus is inside the root and outside a text field.
- The current item draws the selection outline. The root holds one `div.ak-sr[aria-live=polite]`, and each step writes the item there: `<name>, <type>, <locus>, item <i> of <n>`, for example `SYN4-201, mRNA, synth1:1,206,501-1,221,000, item 1 of 4`. A read is named by its read name. Esc clears the current item when no panel is open. Closing the detail panel returns focus to the track.
- On a genotype track the live region says the sample under the row cursor on each move: `<sample>, <class in words>, <contig>:<pos>, sample <r> of <n>` with a selected variant on the track, else `<sample>, sample <r> of <n>`. Enter with a cursor and a selected variant writes `<sample>, <class>, <locus> <REF>><ALT>`. After a sort or filter it says `Genotypes of <track>: rows 1 to <m> of <n> samples, sorted by name`. `s` cycles the sort, and the keys sheet lists the 4 key rows. The cursor draws as a 1 px `--ak-ink` line above and below its row, only while the track has focus.
- The track `aria-label` of a genotype track is `<name> track, <n> samples`. A figure draws the rows as pixels with no names, and past 200,000 rects an SVG holds the marks and the line `Genotype rows are not in this SVG; export PNG`.
- Export and Keyboard shortcuts are modal: `aria-modal="true"`, focus trapped, scrim. The track menu, the selector, Share and the detail panel are not modal.
- Removed from the earlier mockups: pan buttons and the M, T and E keys. `h` now means highlight.

## 8. Motion

- Only 3 transitions exist: background and text color on hover (100 ms), grip opacity (100 ms), progress bar width (120 ms linear). Nothing loops. Panels, menus and sheets open with no animation.
- `prefers-reduced-motion: reduce` sets `transition:none` and `animation:none` on the root and every descendant.
- Pan and zoom redraw in `requestAnimationFrame` with no easing.

## 9. Accessibility

- Text is 4.5:1 or more and control borders are 3:1 or more in both themes. Section 1 lists each ratio, computed by the contrast check of the design prototype.
- Marks on reads are 3:1 or more against both read fills, and allele bars are 3:1 or more against the coverage fill. Read bodies are under 3:1 by design (section 1). Strand is the body tint at every zoom, 7.6 or more apart (OKLab x 100) under deuteranopia and protanopia, and a 3:1 end mark on reads 12 px or longer. At 24 kb reads are 5 to 8 px, so the tint alone carries strand there (my call).
- Bases including N are 12.0 or more apart (OKLab x 100) under deuteranopia and protanopia in both themes, and variant classes 14.3 or more. Each variant class also has its own glyph. Arcs take 4 of the variant tokens at alpha 1, 3:1 or more on `--ak-bg` in both themes: 3.42 the least (light `del`), then 3.82 (dark `inv`), 3.94 (dark `dup`), 6.10, 7.49, 8.22, 11.84, 12.92. At alpha 0.5 six of the 8 fall under 3:1, which is why arcs draw at alpha 1.
- Call classes (`--ak-gt-ref`, `--ak-gt-het`, `--ak-gt-alt`, `--ak-gt-mixed`, `--ak-gt-part`) stand at 3:1 or more on `--ak-bg` and `--ak-panel` in both themes, 3.06 the least (dark `ref`), and 12.0 or more apart (OKLab x 100) under deuteranopia and protanopia. The call class is the only meaning of a cell color. Sample names never draw on the canvas, since the rows are under the 11 px text floor.
- One focus ring: 2 px `--ak-accent`, 1 px offset, on every control; inside the edge on a track.
- Targets are 28 px with a fine pointer (24 px for small buttons, WCAG 2.5.8) and 44 px when coarse.
- Roles: `toolbar`, `group` per track with `aria-label` and `group` per facet key with its `aria-label`, `aria-pressed` on facet chips, `combobox` (the locus field) with its `listbox` and `option` rows, `dialog` (track menu, selector, share, export, shortcuts, highlights panel, highlight popover named `Highlight`), `menu` with `menuitem` (Zoom, More and command menus), `checkbox`, `radiogroup` and `radio`, `alert` on error rows, `progressbar` on loading, `status` on `Copied`, `separator` on resize edges, `tooltip` on the pointer readout.
- Every icon button has an `aria-label`. Canvases are `aria-hidden`; each track's `aria-label` gives name and state, for example `Sample C track, error no-index`.
- 11 px is the smallest UI text. The 9 px letter on a mismatch tile in a 10 px read row is data, and the detail panel gives the same base as text.
- Axe (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) reports 0 violations in both themes at 1280 and 400 px. The mockup page gives 0 with axe-core 4.14.1 at 1440 and 400 px. The track menu is not `role=menu`, because a menu may hold only menu items. The More menu is one, and holds only menu items. Every box that scrolls (`.ak-cmd > code`, the detail field list, the decoded link) has `tabindex=0`. The legend does not scroll.
- Every feature, variant and read in view is reachable from the keyboard with `[`, `]` and Enter (section 7).
- Joins and read links have no hit for a screen reader. They reach it through the legend keys and notes, the `, linked to region <k>` tail of the `]` and `[` text, and the `Opened region` text of `Open mate`; the canvas stays `aria-hidden`. Tab reaches `Open mate` in the detail panel.

## 10. CSS budget

- Compiled Tailwind output: at most 14,336 bytes gzip (`gzip -c`). The prototype is 5,568 bytes (26,332 raw, 308 rules, 168 distinct `gb:` utilities).
- `packages/genome-browser/size-budget.json` row `"style.css": 14848` covers the output plus `src/fonts.css` (2 `@font-face` rules).
- The build fails when the output holds `@property`, `@layer`, `:root`, `--tw-`, `color-mix`, an unflattened `&`, or a selector that does not start with `.ak-browser`.

### CRAM alignment tracks and opening data

CRAM uses the existing alignment controls, keyboard map and theme tokens. Show **CRAM, CRAI** in the track list. When the sequence is unavailable, show **Choose a reference** with the indexed FASTA and 2bit options before zoom guidance. Changing the reference clears the old detail and read data.

In the example, **Open data** opens a native modal. **Files** accepts a mixed selection or drop, **URLs** accepts a list of links, **JBrowse 2** previews imports and skipped settings, and **Session** reopens a saved view. The user reviews the reference and index pairings before **Open view** replaces the example. Escape or Cancel restores focus. The example reserves at least 120 px for Sample A on narrow screens.

### Release 3h · Hi-C

The Hi-C track is 200 px high in compact mode and 250 px in large mode. It uses the existing accent token, from transparent at zero to full opacity at the maximum observed count. Its footer ramp reads **Observed contacts · log scale**. The menu explains the axes and zoom. The standard height, move and remove commands apply. The pointer shows the two genomic intervals and their original value. The track label gives bin width and maximum, with an empty message if the chromosome has no map. No new shortcuts or tokens.
