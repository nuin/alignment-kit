# Genome browser 3h · Hi-C contact maps

This local follow-up to 3g can be reviewed independently. Merge 3g first. Keep the release version and all maintainer size caps unchanged.

## Opening a map

A single `.hic` file contains a chromosome dictionary and its own random-access index. Let the user pick one file in **Open data**, enter a range-enabled URL, or supply a track with `format: 'hic'`. No reference, external index, genome service or normalization service is needed. Ignore the aggregate All entry when constructing an assembly. Expose the same source and local reattachment behavior as other tracks.

## Data and display

Follow the Aiden Lab [v8](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV8.md) and [v9](https://github.com/aidenlab/hic-format/blob/master/HiCFormatV9.md) file specifications. Read the master index and the requested intra-contig matrix. Use rectangular block bounds for v8, midpoint and log-distance bounds for v9. Decode dense and sparse zlib blocks with integer or floating-point counts and mirror each contact across the diagonal. Keep only observed base-pair contacts. Skip fragment levels, expected vectors and normalization vectors. A missing matrix must be distinguishable from an available one with zero contacts. No inter-contig heatmap, HDF5 or .mcool support in this release.

Both axes span the current region. The x axis follows the ruler, the y axis increases downward. Each split region has its own map. Use the finest available bin at least two screen pixels wide and large enough for a bounded display matrix, falling back to the coarsest available level. Show the bin width and maximum count for the fetched interval. Values use log intensity and the existing accent token. A pointer reads both intervals and the original value. Keep PNG and SVG export on the shared painter. Menus, track ordering, resizing, sessions and shortcuts work as for the other tracks.

## Boundaries and checks

The reader lives in a lazy sibling of the worker, hic.js, with a self-contained version in the global script. Preserve cancellation and the existing source range policy. Limit header and index prefixes to 8 MiB each, matrix metadata and individual blocks to 32 MiB, and the output to 1,024 bins per dimension. Apply the query byte and record ceilings before returning a map. Fail closed on bad offsets and corrupt data.

Test the two versions, count widths, sparse coordinate widths, missing bins and empty matrices. Compare rendered pixels, pointer values and exports to planted contacts. Check setup, global and ESM distribution, workers and main-thread hosts in Chromium and WebKit. Screen the new reader against the existing ten pinned corpora using the similarity script. Retain the full 42-gate comparison and size checks.
