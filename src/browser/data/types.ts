import type {ReadBatch} from '../../formats/bam';
import type {BedRecord} from '../../formats/bed';
import type {Feature} from '../../formats/gff';
import type {ErrorCode} from '../../formats/errors';
import type {GtCells} from '../../formats/gt';
import type {VcfRecord} from '../../formats/vcf';
import type {JoinsIdx} from './joins-index';
import type {SaLinks} from './sa';
/** Reads with 0x4, 0x200 or 0x400 never pass; these three options drop more, and `tag` keeps only the reads whose tag equals one of its values. */
export interface ReadFilter{hideSecondary:boolean;hideSupplementary:boolean;minMapq:number;tag?:{tag:string;values:string[]}}
/**
 * Per-position counts over [start,start+depth.length), 29 bytes per base. `depth` counts aligned bases (M, = and X) and `counts` holds 4 per position (A, C, G, T). `ins[j]` counts the reads with an insertion before base start+j, and `del[j]` the reads whose deletion covers column j.
 *
 * `shared` marks a change in 3 or more reads and 10% or more of the reads that span the column, which are `depth` plus `del`: bits 0 to 3 are A, C, G and T other than the reference, `SH_INS` (16) an insertion before the column and `SH_DEL` (32) a deletion over it. An insertion divides by the column before it, and by column 0 at column 0. `insAt` lists the columns with a shared insertion, ascending, and `insLen` the most frequent inserted length of each, the shorter on a tie.
 */
export interface Coverage{start:number;depth:Uint32Array;counts:Uint32Array;ins:Uint32Array;del:Uint32Array;shared:Uint8Array;insAt:Int32Array;insLen:Uint16Array}
/** What an allele grouping splits the reads by: the base at a column, the length of an insertion before it, or the length of a deletion over it. */
export type GroupKind='base'|'ins'|'del';
/** One group of an allele grouping, or of a tag grouping: kind `tag` with its `value` as text, or `none` for the reads without the tag. `key` is the base code 1 to 4 of a base change and of the reference group (0 when the reference base is unknown), and the length of an insertion or deletion. Its reads take the rows [`row`,`row`+`rows`), one each. `n` counts the reads laid out and `total` the reads that pass the filter; with pairs a row holds a pair, and both count the reads over the position. */
export interface ReadGroup{kind:'alt'|'ref'|'other'|'tag'|'none';key:number;row:number;rows:number;n:number;total:number;value?:string}
/** Marks of a read layout. `read` indexes `ReadLayout.idx` and `row`; `pos` is a 0-based reference position. */
export interface Marks{read:Uint32Array;pos:Int32Array;len:Int32Array}
/** Rows of the reads `idx` (ReadBatch indices). `mm.base` is 1 to 4 for A, C, G, T and 5 for any other base; `mm.q` is the base quality of each mismatch, 255 where QUAL is `*`. `ins.pos` is the reference base after the inserted ones. A leading soft clip has `pos` at read start minus `len`, a trailing one at the read end. `skip` holds N operations; `layoutReads` always sets it. `groups`, `groupAt` (a 0-based position) and `groupKind` are set by an allele grouping; `groups` and `groupTag` by a tag grouping, whose groups follow each other from row 0. `mate` and `stub` are set by a layout with pairs: `mate` is the index in `idx` of the mate on the same row, or -1; `stub` is -1 or 1 for a read whose mate is not joined, toward the left or the right, else 0. */
export interface ReadLayout{idx:Uint32Array;row:Int32Array;rows:number;mm:{read:Uint32Array;pos:Int32Array;base:Uint8Array;q:Uint8Array};ins:Marks;del:Marks;clip:Marks;skip?:Marks;groups?:ReadGroup[];groupTag?:string;groupAt?:number;groupKind?:GroupKind;mate?:Int32Array;stub?:Int8Array}
/** The splice junctions of a window: one entry per distinct `N` operation of the reads that pass the filter, ordered by start, then end. `start` and `end` are the 0-based half-open intron and `count` its reads. `strand` is 1 for `+` and 2 for `-` when every read with an `XS:A` or `TS:A` tag says so, else 0. */
export interface Junctions{start:Int32Array;end:Int32Array;count:Uint32Array;strand:Uint8Array}
/** The window [start,end) a track's data covers, 0-based half-open. `truncated` comes from the query Budget. */
interface Span{start:number;end:number;truncated:boolean}
/** `batch` holds the reads that overlap the window; `cov` counts every one that passes the filter; `layout` holds the ones left after downsampling. `zoom` is set when the window is wider than `READS_MAX` (1 Mb): the result then holds no reads and no coverage, and the view shows "Zoom in to see reads". `noRef` is set when the host read no reference bases for the window, so no base bit of `cov.shared` is set. `tid` is the index of the contig in the header of the BAM, which `mateRef` of the batch counts in; -1 when the file lacks the contig. `keep` holds the indices of `batch` that pass the filters, as `coverage` counted them; without it every read counts, which tag ranking relies on. `junctions` holds the junctions that overlap the window, counted over every read that passes the filter, as `cov` is. */
/** Base-modification calls of the reads `keep`, by batch index: read i owns [off[i], off[i+1]).
 * pos: 0-based reference position, sorted per read by pos, then strand bit, then skip bit, then class.
 * p: the ML byte; 0 for a base that a '.' entry skips.
 * k: bits 0-1 the class (0 m, 1 h, 2 a, 3 other); bit 2 the modified base is on the minus strand; bit 3 a base that a '.' entry skips. */
export interface ModCalls{off:Uint32Array;pos:Int32Array;p:Uint8Array;k:Uint8Array;
  /** Reads with MM or Mm. */ tagged:number;
  /** Reads whose MM and ML cannot be read; `why` is the first cause. */ bad:number;why?:string;
  /** Reads whose MM lists calls with no ML: no probability, so no calls stored. */ noML:number;
  /** Set when the call cap stopped the parse: the start of the first read left out. */ cut?:number}
export type ModCode='m'|'h'|'a'|'other';
/** `mods` is present only when the job's colorBy is 'modifications'. */
export interface AlignmentData extends Span{type:'alignment';tid:number;cov:Coverage;layout:ReadLayout;batch:ReadBatch;junctions:Junctions;zoom?:boolean;noRef?:true;keep?:Uint32Array;mods?:ModCalls;sa?:SaLinks}
/** `rows` has one row per feature; `density` is always set. Above 5,000 features `features` and `rows` are empty and only `density` is sent. `count` is the number of features the query returned, which `features` no longer tells then. */
export interface FeatureData extends Span{type:'feature';mode:'expanded'|'collapsed'|'density';count?:number;features:Feature[]|BedRecord[];rows:Int32Array;density?:Float32Array}
/** `at` holds `variantArrays` of the window's records; `density` is set in density mode (above 5,000 records, or when the track asks for it). Above 5,000 records `records` is empty and only `at` and `density` are sent. */
/** `breakends` counts the records with a mate or a single breakend, before the density cut. `bad` is the BEDPE rows the reader could not read: the count, the first cause and, for a file in memory, its 1-based line. */
export interface VariantData extends Span{type:'variant';records:VcfRecord[];at:{start:Int32Array;end:Int32Array;cls:Uint8Array};density?:Float32Array;breakends?:number;bad?:{n:number;why:string;line?:number};/** The joins index of the records, built in the worker; a VariantData made from records alone has none. */jx?:JoinsIdx;/** The sample calls of the window, only for a job with `genotypes`. */gt?:GtCells}
/** A source of a multi-signal track whose query failed. `i` is the 0-based source index. */
export interface SourceFail{i:number;code:ErrorCode;message:string;fix:string}
/** One value per pixel from `summarize`, NaN where the file has no data. */
export interface SignalData extends Span{type:'signal';how:'mean'|'max'|'min';values:Float32Array;
  /** Rows packed in `values`: source k at [k*w,(k+1)*w), w=values.length/series. Absent means 1. */
  series?:number;
  /** Sources whose query failed in this window. Their rows are NaN. */
  bad?:SourceFail[]}
export interface SequenceData extends Span{type:'sequence';seq:string}
export interface HicData extends Span{type:'hic';first:number;bin:number;n:number;max:number;values:Float32Array}
export type TrackData=HicData|AlignmentData|FeatureData|VariantData|SignalData|SequenceData;
