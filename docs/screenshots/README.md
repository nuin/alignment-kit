# Documentation screenshots

Actual Chromium captures of Alignment Kit. Reproduce with `npm run dev`, then `npm run screenshots` in another terminal.

- `protein-explorer.png`: Pfam PF00571.34 CBS seed, 838 sequences, 160 columns; selected alignment column 118.
- `rna-colors.png`: Rfam RF00005 tRNA seed, 954 sequences, 118 columns; blue/orange nucleotide palette and frequency logo. This is RNA; the same palette supports DNA with T replacing U.
- `minimal-embed.png`: the same tRNA dataset with controls, overview, inspector, status, selected tracks and row actions hidden through the public visibility API.
- `genome-matrix.png`: the synthetic genome view cohort (300 samples, 1,200 exons in 40 genes) at `/examples/genome/`, light theme, with one cell open in the detail panel. The data is synthetic.

- `synteny.png`: the `/examples/synteny/` demo (synthetic data, seed 1) at T1:1,500,000-4,500,000, showing the inversion, the duplication and the gap. Captured from a built demo with a Playwright script, not by `npm run screenshots`.
- `browser-reads.png`, `browser-links.png`, `browser-calls.png` and `browser-contacts.png` show the four [synthetic comparisons](../reference/examples.md) at a 1,200 px viewport. The capture script waits for every visible region to finish loading.

- `browser-tracks.png`, `browser-tools.png` and `browser-gc.png` show the available tracks, workflow comparison and GC plot in **BAM and CRAM**, captured from the dialogs at 1,280 px.

- `browser-setup.png` shows the local `bed3.bed` fixture with hg38 selected. `browser-igv.png` shows **Help → Plugins and tools → IGV Desktop** in **BAM and CRAM**. Both are Chromium dialog captures.

- `browser-zoom.png` shows **BAM and CRAM → Zoom** in the dark offline browser, cropped to the controls and top tracks.

- `browser-circle.png` shows **Linked breakpoints → All four pairs → Add → Circular view**. `browser-coverage.png` shows **BAM and CRAM → Tools → Compare coverage** in the offline file. Both are Chromium captures at 1,200 × 850.

Dataset snapshots and hashes: `demo/public/alignments.json`. Images show the actual UI; no mockups or compositing.
