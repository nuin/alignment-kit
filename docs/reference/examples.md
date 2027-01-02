# Examples and comparisons

**Start with Linked breakpoints.** Open `offline/genome-browser.html`, choose **Examples**, then **Linked breakpoints**. This opens two regions, a reference, a VCF and a BAM together. Switch between **One pair** and **All four pairs**. Each button restores its original coordinates after you pan or zoom.

From a fresh checkout, run `npm ci` and `npm run build:genome-offline` once to create that portable file. The four examples and all their indexes travel with it. To use the local links below, run `npm run dev` on the default port instead. All four genome browser examples use synthetic data. Changing examples replaces the current view, so save a session first if you want to return to your own data.

## One breakpoint pair or four

[Open Linked breakpoints locally](http://127.0.0.1:4173/examples/browser/?example=links)

![The breakend arc crosses between chrA and chrB above paired and split reads](../screenshots/browser-links.png)

The upper arc connects the two VCF records at chrA 5,000 and chrB 12,000. In the lower track, solid lines connect paired reads and dashed lines connect split alignments. **All four pairs** widens both regions. Four arcs now span the same two contigs. The read links stay clustered near the first pair. This makes it possible to distinguish the breakends listed in the VCF from the reads in this BAM.

With **All four pairs** selected, choose **Add → Circular view**. The four links join the two contigs. Each reciprocal pair counts once. Open **Add → SV inspector** to see individual breakend records, then choose **Split** to focus on one pair.

![Four links between chrA and chrB on the circular overview](../screenshots/browser-circle.png)

## BAM and CRAM at the same coordinates

[Open BAM and CRAM locally](http://127.0.0.1:4173/examples/browser/?example=reads)

![Two alignment tracks show the same coverage and read positions under a shared ruler](../screenshots/browser-reads.png)

Look at the coverage trace above each pileup. Both tracks reach a depth of 26 in the starting window. Press **Inspect bases** for a close-up centered on chr1:4,812–4,813 and **400 bp window** to reset. The closest zoom is 20 pixels per base, so wide screens show additional flanking bases. The two tracks share a 2bit reference.

Choose **Zoom → 100 bp** to compare the reads at chr1:4,801-4,900. Drag the slider right to inspect bases, or choose **Whole contig** to see all 40,000 bp. On a narrow screen, the slider sits below the location field.

![The Zoom menu beside the location field, with the slider between minus and plus](../screenshots/browser-zoom.png)

Choose **Tools → Compare coverage** in the starting window. Both tracks have a mean depth of 20.73×, a peak of 26× and coverage at all 400 positions. **Save coverage TSV** exports those measurements. This comparison covers the displayed region, so a match here cannot establish file-wide equivalence.

![The portable genome browser compares BAM and CRAM coverage at chr1 positions 4651 through 5050](../screenshots/browser-coverage.png)

| Measurement on these files | BAM | CRAM 3.1 |
|---|---:|---:|
| Alignment file, bytes | 589,674 | 248,274 |
| Index, bytes | 280 (BAI) | 75 (CRAI) |
| Alignments overlapping chr1:4,651–5,050 | 72 | 72 |

CRAM uses 58% fewer alignment-file bytes in this example. The comparison excludes the shared 13,306-byte reference. For this window, the 11 mandatory SAM fields matched for all 72 records in file order. Optional tags were excluded. Compression and speed depend on the input. To reproduce the check, run these commands from the repository root in Bash or Zsh with samtools installed.

```sh
cd tests/fixtures/browser
wc -c reads.bam reads.bam.bai cram/reads3.1.cram cram/reads3.1.cram.crai ref.2bit
samtools view -c reads.bam chr1:4651-5050
samtools view -c -T ref.fa cram/reads3.1.cram chr1:4651-5050
diff <(samtools view reads.bam chr1:4651-5050 | cut -f1-11) \
     <(samtools view -T ref.fa cram/reads3.1.cram chr1:4651-5050 | cut -f1-11)
```

## Sample rows across two contigs

[Open Genotype calls locally](http://127.0.0.1:4173/examples/browser/?example=calls)

![Genotype columns on chr1 and chr2 with 300 aligned sample rows](../screenshots/browser-calls.png)

The same sample occupies the same row on both sides. There are 84 sites on chr1 and 36 on chr2. Choose **First three sites** to isolate the variants at 3,157, 3,853 and 5,026 on chr1. Hover over a colored cell to inspect the sample and call. White space between sites has no variant column. An empty cell within a column can indicate a missing call.

## Hi-C at two resolutions

[Open Hi-C contacts locally](http://127.0.0.1:4173/examples/browser/?example=contacts)

![Two square blocks along the diagonal with a dark contact mirrored above and below it](../screenshots/browser-contacts.png)

In the **70 kb window**, the bins at 12,001–13,000 and 51,001–52,000 have 180 observed contacts. The two dark cells show the same pair in opposite axis order. Count it once. Switch to **2 Mb window** to see coarser bins. The track label reports the bin width and maximum. Both can change with the window, so read the count before comparing colors.

The [generator](../../scripts/example-contacts.py) creates this pattern deliberately. The viewer shows raw, same-contig, base-pair contacts from .hic v8 and v9. It does not normalize the matrix.

## Which module fits the question?

| Question | Open locally | Comparison to try |
|---|---|---|
| Where does one aligned sequence differ from another? | [Alignment viewer](http://127.0.0.1:4173/) | Pin a reference in the CBS seed and inspect column 118. Compare the [full alignment](../screenshots/protein-explorer.png) with a [minimal embed](../screenshots/minimal-embed.png) to choose which controls to expose. |
| Is low depth limited to a sample or an exon? | [Cohort exon matrix](http://127.0.0.1:4173/examples/genome/) | In the [synthetic matrix](../screenshots/genome-matrix.png), compare sample S050 with nearby rows. A sample-wide pattern runs horizontally. One low-depth exon appears vertically. |
| Where do two assemblies differ in orientation? | [Synteny atlas](http://127.0.0.1:4173/examples/synteny/) | Inspect the [T1 inversion](../screenshots/synteny.png) using the PAF, then switch to the prepared .syn file. Choose a ribbon and **Open alignment** for a base-level comparison. |
| Which reads, calls and signals overlap one locus? | [Genome browser](http://127.0.0.1:4173/examples/browser/) | Compare Sample A and Sample B under one ruler, then choose **Two regions** to inspect a second locus. |

## Finding tracks and tools

Open **BAM and CRAM** and select **Tracks**. Star **BAM** in the **Alignments** folder. Select **Favorites** to see it alone. Switch to **All → Table** and select **Format** to sort the reference and both read tracks.

![Available tracks with the Alignments folder expanded and BAM marked as a favorite](../screenshots/browser-tracks.png)

Choose **Help → Plugins and tools**. Search for `GCContentPlugin` and open **GC content**. The 400 bp starting window contains 400 called bases with 53.0% GC. Choose **Save GC table** to inspect all 50 bins. The first spans chr1:4,651-4,658 and has 37.5% GC.

![The GC content plot and individual windows in the BAM and CRAM example](../screenshots/browser-gc.png)

## Moving from JBrowse 2

The [JBrowse 2 plugin guide](https://jbrowse.org/jb2/docs/user_guides/plugin_store/) describes its extension system. Alignment Kit offers built-in tools and actions supplied by the embedding page. It cannot run JBrowse plugins. **Tools → Plugins and tools** lists the corresponding workflows and their limits. **In use** shows your track formats. **Host tools** lists actions from the embedding page.

![Workflow comparison with JBrowse 2 plugin names, availability filters and direct actions](../screenshots/browser-tools.png)

| Task | Alignment Kit | JBrowse 2 |
|---|---|---|
| Inspect local files | Open the portable HTML. Choose a reference, tracks and indexes together. The picker identifies missing companions. | [JBrowse Desktop](https://jbrowse.org/jb2/docs/quickstart_desktop/) provides an installed app. The [web interface](https://jbrowse.org/jb2/docs/user_guides/basic_usage/) also supports local files. |
| Set up a web browser | Serve the standalone file or embed `createBrowser`. For remote data, check range support and cross-origin access. | The [web quick start](https://jbrowse.org/jb2/docs/quickstart_web/) creates a site folder, adds an assembly and tracks, and serves the folder. |
| Reuse an existing config | Choose **Open data → JBrowse 2**, select config.json and review the selected assembly, relative paths and omissions before opening. | Keep the original installation for configurations that depend on [plugins](https://jbrowse.org/jb2/docs/user_guides/) or account-backed connections. |

This compares setup paths. No head-to-head performance test or usability study was run. The [import table](genome-browser-cli.md) lists supported adapters and omissions. The [performance report](../performance.md#browser-timings-after-3h) compares Alignment Kit releases on the same machine.
