/**
 * Readers for genome browser files: BAM, BigWig, BigBed, 2bit, indexed FASTA, tabix text, VCF, GFF3 and GTF.
 *
 * Contig names: TabixFile, VcfReader and GffReader match the exact name first, then the `chr` prefix rule (`chr1` finds `1`; `chrM`, `M` and `MT` are one contig). BamFile, BigWig, BigBed, TwoBit and IndexedFasta match the exact name only and throw code `contig` for any other name, so map names (an alias table, for example) before querying them.
 *
 * Contig lists: `contigs()` gives names with lengths (BamFile, BigWig, BigBed, TwoBit, IndexedFasta, and VcfReader from `##contig` lines that carry a length). `names()` gives names only (TabixFile, GffReader, VcfReader), because a tabix or CSI index holds no lengths.
 *
 * Budgets: a query given a `budget` stops when it runs out and sets `budget.truncated`. A query given none throws code `too-large` past 256 MiB decompressed or 1,000,000 records.
 * @packageDocumentation
 */
export {BamFile,type ReadBatch} from './formats/bam';
export {BigWig,type SignalBins} from './formats/bigwig';
export {BigBed,type BedRecord} from './formats/bigbed';
export {TwoBit} from './formats/twobit';
export {IndexedFasta} from './formats/fasta';
export {TabixFile,type TabixOptions} from './formats/tabix-file';
export {VcfReader,type VcfRecord,type VcfHeader,type VariantClass,type Mate,type Sv,type Anchor} from './formats/vcf';
export {BedpeReader} from './formats/bedpe';
export {GffReader,type Feature} from './formats/gff';
export {BrowserTrackError,type ErrorCode} from './formats/errors';
export {budget,type Budget} from './formats/limits';
export type {Input,OpenOptions,FetchPolicy,FetchGate} from './formats/source';
export type {Contig,QueryOptions} from './formats/types';
