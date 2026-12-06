import type {ReadBatch} from '../../formats/bam';
import type {BedRecord} from '../../formats/bed';
import type {Feature} from '../../formats/gff';
import type {VcfRecord} from '../../formats/vcf';
/** Reads with 0x4, 0x200 or 0x400 never pass; these three options drop more. */
export interface ReadFilter{hideSecondary:boolean;hideSupplementary:boolean;minMapq:number}
/** Per-position depth over [start,start+depth.length). `counts` holds 4 per position (A, C, G, T); `allele` holds a base code 1 to 4 (A, C, G, T) where the non-reference fraction is 0.2 or more, else 0. */
export interface Coverage{start:number;depth:Uint32Array;counts:Uint32Array;allele:Uint8Array}
/** Marks of a read layout. `read` indexes `ReadLayout.idx` and `row`; `pos` is a 0-based reference position. */
export interface Marks{read:Uint32Array;pos:Int32Array;len:Int32Array}
/** Rows of the reads `idx` (ReadBatch indices). `mm.base` is 1 to 4 for A, C, G, T and 5 for any other base. `ins.pos` is the reference base after the inserted ones. A leading soft clip has `pos` at read start minus `len`, a trailing one at the read end. `skip` holds N operations; `layoutReads` always sets it. */
export interface ReadLayout{idx:Uint32Array;row:Int32Array;rows:number;mm:{read:Uint32Array;pos:Int32Array;base:Uint8Array};ins:Marks;del:Marks;clip:Marks;skip?:Marks}
/** The window [start,end) a track's data covers, 0-based half-open. `truncated` comes from the query Budget. */
interface Span{start:number;end:number;truncated:boolean}
/** `batch` holds the reads that overlap the window; `cov` counts every one that passes the filter; `layout` holds the ones left after downsampling. `zoom` is set when the window is wider than `READS_MAX` (1 Mb): the result then holds no reads and no coverage, and the view shows "Zoom in to see reads". */
export interface AlignmentData extends Span{type:'alignment';cov:Coverage;layout:ReadLayout;batch:ReadBatch;zoom?:boolean}
/** `rows` has one row per feature; `density` is always set. Above 5,000 features `features` and `rows` are empty and only `density` is sent. `count` is the number of features the query returned, which `features` no longer tells then. */
export interface FeatureData extends Span{type:'feature';mode:'expanded'|'collapsed'|'density';count?:number;features:Feature[]|BedRecord[];rows:Int32Array;density?:Float32Array}
/** `at` holds `variantArrays` of the window's records; `density` is set in density mode (above 5,000 records, or when the track asks for it). Above 5,000 records `records` is empty and only `at` and `density` are sent. */
export interface VariantData extends Span{type:'variant';records:VcfRecord[];at:{start:Int32Array;end:Int32Array;cls:Uint8Array};density?:Float32Array}
/** One value per pixel from `summarize`, NaN where the file has no data. */
export interface SignalData extends Span{type:'signal';how:'mean'|'max'|'min';values:Float32Array}
export interface SequenceData extends Span{type:'sequence';seq:string}
export type TrackData=AlignmentData|FeatureData|VariantData|SignalData|SequenceData;
