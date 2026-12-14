# Tokens: @nuin/genome-browser release 1

Source: the Tailwind input in section 2 of `2026-12-06-genome-browser-ui.md`, as computed by the contrast check of the design prototype. Contrast is the WCAG 2 ratio against the named token. Text needs 4.5. Graphics and control borders need 3. Marks drawn on reads (bases, mismatch, insertion, deletion) need 3 against both read fills.

| Token | Light | Dark | Use | Contrast, light | Contrast, dark |
|---|---|---|---|---|---|
| `--ak-bg` | `#fff` | `#172333` | Track, panel and dialog background | n/a | n/a |
| `--ak-panel` | `#f6f8fb` | `#1d2b3c` | Label column, ruler head, footer, command blocks | n/a | n/a |
| `--ak-ink` | `#243447` | `#e3ecf5` | Text. The only text color drawn over a highlighted region | 12.67 on bg, 11.91 on panel, 11.12 on hover, 11.46 on danger-bg, 11.81 on warn-bg, 9.26 on strand-fwd, 8.51 on strand-rev, 10.54 on highlight | 13.27 on bg, 12.02 on panel, 9.18 on hover, 12.48 on danger-bg, 11.23 on warn-bg, 8.90 on strand-fwd, 8.48 on strand-rev, 7.25 on highlight |
| `--ak-muted` | `#586b80` | `#a5b7c8` | Secondary text, axis labels, icons, pointer line | 5.48 on bg, 5.15 on panel, 4.81 on hover | 7.71 on bg, 6.98 on panel, 5.33 on hover |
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
| `--ak-strand-fwd-edge` | `#6583b4` | `#6d8fc4` | Forward read 12 px or longer: 3' end, read against bg; 10 px rows: bottom line on the body (decorative) | 3.85 on bg, 2.81 on strand-fwd | 4.81 on bg, 3.23 on strand-fwd |
| `--ak-strand-rev-edge` | `#b0764f` | `#bd8763` | Reverse read 12 px or longer: 3' end, read against bg; 10 px rows: bottom line on the body (decorative) | 3.78 on bg, 2.54 on strand-rev | 5.14 on bg, 3.28 on strand-rev |
| `--ak-coverage` | `#7f8ea0` | `#7689a0` | Coverage histogram: top line at full strength, fill at 30% | 3.34 on bg | 4.42 on bg |
| `--ak-allele` | `#6d1ebb` | `#b58cff` | Non-reference allele that is not one base (indel) | 8.22 on bg | 6.16 on bg |
| `--ak-mismatch` | `#101a24` | `#ffffff` | Mismatch tick under 1 px per base when one pixel holds 2 or more different bases | 17.57 on bg, 12.84 on strand-fwd, 11.79 on strand-rev | 15.85 on bg, 10.63 on strand-fwd, 10.13 on strand-rev |
| `--ak-insertion` | `#6d1ebb` | `#b58cff` | Insertion mark in reads | 8.22 on bg, 6.01 on strand-fwd, 5.52 on strand-rev | 6.16 on bg, 4.13 on strand-fwd, 3.93 on strand-rev |
| `--ak-deletion` | `#243447` | `#e3ecf5` | Deletion line in reads, with the length | 12.67 on bg, 9.26 on strand-fwd, 8.51 on strand-rev | 13.27 on bg, 8.90 on strand-fwd, 8.48 on strand-rev |
| `--ak-softclip` | `#8794a5` | `#7688a0` | Soft-clipped read ends (hidden by default) | 3.08 on bg | 4.38 on bg |
| `--ak-signal-pos` | `#167f8c` | `#45c4cf` | Signal above zero | 4.72 on bg | 7.59 on bg |
| `--ak-signal-neg` | `#b05e18` | `#f09a55` | Signal below zero | 4.71 on bg | 7.14 on bg |
| `--ak-var-snv` | `#0682f8` | `#7ea9fc` | Variant class SNV, tick | 3.78 on bg | 6.77 on bg |
| `--ak-var-mnv` | `#309f9b` | `#85c4b2` | Variant class MNV, double tick | 3.20 on bg | 7.95 on bg |
| `--ak-var-ins` | `#6d1ebb` | `#995cf6` | Variant class insertion, caret | 8.22 on bg | 3.94 on bg |
| `--ak-var-del` | `#d07310` | `#e8a628` | Variant class deletion, bracket | 3.42 on bg | 7.49 on bg |
| `--ak-var-sv` | `#6b0159` | `#e62497` | Variant class symbolic SV, outlined bar | 11.84 on bg | 3.82 on bg |
| `--ak-var-bnd` | `#626262` | `#dfe9f5` | Variant class BND, flag | 6.10 on bg | 12.92 on bg |
| `--ak-gene` | `#a63d59` | `#e58aa3` | Gene and intron line, strand chevrons, density line | 6.12 on bg | 6.41 on bg |
| `--ak-cds` | `#a63d59` | `#e58aa3` | CDS block | 6.12 on bg | 6.41 on bg |
| `--ak-utr` | `#c27489` | `#a8647a` | UTR block, half height; legend swatch on the footer | 3.41 on bg, 3.21 on panel | 3.60 on bg, 3.26 on panel |
| `--ak-selection` | `#2463a6` | `#82b5ef` | Outline of the selected feature, overview lens, extent on the ruler | 6.16 on bg | 7.40 on bg |
| `--ak-highlight` | `#ffe9a8` | `#5a4a14` | Fill of a highlighted region, under the data. Text over it is ink. Muted text keeps a bg chip | n/a | n/a |
| `--ak-band` | `#44566b` | `#c3d2e2` | Ideogram band of a `gpos` stain, at alpha 0.25 to 1 by the stain; `gpos100` is alpha 1 | 7.53 on bg | 10.30 on bg |
| `--ak-band-acen` | `#b4566c` | `#e0899c` | Ideogram centromere (`acen`): 2 triangles that meet at the centromere point | 4.68 on bg | 6.21 on bg |
| `--ak-band-var` | `#8b97a6` | `#6b7a8c` | Ideogram `gvar` band, and the 3 px bar of a `stalk` band | 2.97 on bg | 3.61 on bg |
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

## Exception: read bodies

`--ak-strand-fwd` and `--ak-strand-rev` sit at 1.37 and 1.49:1 in light, 1.49 and 1.57:1 in dark. That is under the 3:1 graphic minimum (my call). A pale body lets every mark on a read reach 3:1 or more.

Strand has 2 carriers. The body tints carry it at every zoom: the "Strand bodies" row below gives their distance, 7.6 in light and 7.7 in dark at the least. A read 12 px or longer also draws its 3' end in `--ak-strand-fwd-edge` or `--ak-strand-rev-edge` at 3:1 or more, and 10 px rows add a 1.5 px line in the same color along the bottom of the body. That line is decorative: on the body it is 2.54:1 in light and 3.23:1 in dark at the least. The 3' end is drawn outside the body, against the background, at 3.78:1 or more. At 24 kb a 150 bp read is 5 to 8 px long, so there the tints alone carry strand. Depth is carried by the coverage line at 3:1 or more.

## Base letters in read rows

Read rows are 10 px high (plan default). A mismatch letter in a row is 9 px semibold monospace in the background color on a base tile, at 4.60:1 or more in light and 4.78:1 or more in dark. All other text is 11 px or larger.

## Color vision

Smallest pairwise distance, OKLab x 100, after Machado 2009 simulation at severity 1. Columns: normal / deuteranopia / protanopia.

| Set | Theme | Distance | Closest pair | Minimum |
|---|---|---|---|---|
| Bases A C G T N | light | 15.3 / 12.0 / 12.1 | T/N deut | 11 |
| Variant classes | light | 16.6 / 14.3 / 15.4 | mnv/bnd deut | 11 |
| Strand edges | light | 16.9 / 16.4 / 14.9 | fwd/rev prot | 9.5 |
| Strand bodies | light | 7.7 / 7.6 / 8.0 | fwd/rev deut | 7 |
| Mismatch against bases | light | 13.9 | mismatch/T prot | 11 |
| Bases A C G T N | dark | 16.2 / 13.8 / 14.0 | T/N deut | 11 |
| Variant classes | dark | 14.9 / 14.3 / 14.3 | snv/mnv prot | 11 |
| Strand edges | dark | 16.9 / 16.6 / 14.6 | fwd/rev prot | 9.5 |
| Strand bodies | dark | 9.1 / 9.1 / 7.7 | fwd/rev prot | 7 |
| Mismatch against bases | dark | 14.7 | mismatch/A prot | 11 |

Variant classes also differ by glyph: tick, double tick, caret, bracket, outlined bar, flag. Variant colors mark the class only.
