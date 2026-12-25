import type {WorkerSource} from '../types';
import type {Input} from '../formats/source';
import type {NamesConfig} from './names';
export type TrackType='sequence'|'feature'|'variant'|'signal'|'alignment';
export type Format='bam'|'vcf'|'gff3'|'gtf'|'bed'|'bedpe'|'bedgraph'|'bigbed'|'bigwig'|'fasta'|'twobit';
/** `local` is the file name of a track of a session file whose file the page must open again. Of an alignment track: without `colorBy` the reads draw quiet; `group` is the 1-based position of an allele grouping, and `groupKind` says it groups by an insertion before that base or a deletion over it (a base change without it). `groupContig` is the contig of that position when the browser shows 2 or more regions; without it the position lies on the first region's contig. `group` and `sortBy` are one at a time. `pairs` draws the 2 mates of a pair on one row. `colorBy: 'pairs'` colors by insert size and orientation; `insertMin` and `insertMax` (bp, whole numbers of 0 or more) are the expected insert range, in place of the one measured from 1,000 proper pairs. `colorBy: 'tag'` colors by the value of the SAM tag `colorTag` (2 characters, such as `HP`): the 8 values with the most reads take a tint, the rest gray. `groupBy: 'tag'` groups the rows by the value of `groupTag`, and takes the place of `group` and `sortBy`. `filterTag` is a filter such as `RG:sample1` or `HP:1,2`: only reads whose tag equals one of the values pass, coverage included. A tag stored as a `B` array has no value. `colorBy: 'firstOfPair'` draws the strand tints by the strand of the first mate: the read's strand, flipped for a second mate. `junctions` shows (`on`) or hides (`off`) the band of splice junction arcs between the coverage and the reads; without it the band shows when the loaded window holds a junction. `readHeight` is the height of a read row: `'auto'` (the default) draws 10 px rows when they fit the track, else the tallest rows that fit, down to 2 px, then 1 px rows; `10`, `4` and `1` fix the height, and the rows past the track are hidden. `category` is the folder path of the track in the selector, 1 to 8 names of 1 to 64 characters without a slash; `metadata` holds at most 32 text values of at most 200 characters, which the selector filters by. */
export interface TrackConfig{url?:string;file?:File;text?:string;index?:string|File;gzi?:string|File;type?:TrackType;format?:Format;name?:string;id?:string;color?:string;height?:number;visible?:boolean;mode?:'expanded'|'collapsed'|'density';visibilityWindow?:number;summary?:'mean'|'max'|'min';style?:'bars'|'line'|'points';min?:number;max?:number;hideSecondary?:boolean;hideSupplementary?:boolean;minMapq?:number;colorBy?:'strand'|'firstOfPair'|'mapq'|'pairs'|'tag'|'modifications';colorTag?:string;groupBy?:'tag';groupTag?:string;filterTag?:string;sortBy?:'base'|'strand'|'mapq';group?:number;groupKind?:'ins'|'del';groupContig?:string;softClips?:boolean;quality?:boolean;pairs?:boolean;junctions?:'on'|'off';/** Of a variant track: `on` draws the arcs of structural variants with a mate (breakend pairs, BEDPE rows, and symbolic DEL, DUP and INV) in a band over the variants; `off` draws none. Without it the band shows when the loaded window holds a breakend. */arcs?:'on'|'off';readHeight?:'auto'|10|4|1;insertMin?:number;insertMax?:number;/** With colorBy 'modifications': the probability at or above which a call takes the color of its code, 0.1 to 0.9 in steps of 0.1. Default 0.5. It picks colors only. */modThreshold?:number;/** With colorBy 'modifications': show one code. 'm' 5mC, 'h' 5hmC, 'a' 6mA, 'other' every other code. Default: all codes. */modCode?:'m'|'h'|'a'|'other';frames?:0|3|6;local?:string;category?:string[];metadata?:Record<string,string>;sources?:SourceConfig[];layout?:SignalLayout;scale?:'shared'|'each'}
/** One file of a multi-signal track: exactly one of url, file or text. */
export interface SourceConfig{url?:string;file?:File;text?:string;index?:string|File;format?:'bigwig'|'bedgraph';name?:string;color?:string;local?:string}
export type SignalLayout='overlay'|'stacked'|'heatmap';
export type TrackInput=string|TrackConfig;
/** `cytobands` is a UCSC `cytoBand.txt` or `cytoBandIdeo.txt`, plain or gzip, as a URL or a `File`: the overview row draws its bands. */
export interface AssemblyConfig{name?:string;sequence?:string|File|TrackConfig;chromSizes?:string;aliases?:string|Record<string,string[]>;cytobands?:string|File}
export interface TrackState{id:string;visible:boolean;height:number;mode?:string;[option:string]:unknown}
/** A highlighted region: a locus as `chr1:1,001-2,000` on a contig of the assembly, and a CSS color (the `--ak-highlight` token without one). */
export interface Highlight{locus:string;color?:string}
/** `highlights` is always in the state of `getState`, an empty list included; a state without the key leaves the highlights of the config in place. */
export interface BrowserState{v:1;locus:string;tracks:TrackState[];highlights?:Highlight[]}
/**
 * `theme` is the first value of the root's `data-theme`; `auto` follows `prefers-color-scheme`. It is not part of `BrowserState`.
 *
 * `size` is the first value of the root's `data-size`, default `compact`; any other value than `large` gives `compact`. `large` sets 12 to 19 px text, 32 px controls, a 184 px label column and default track heights 1.25 times the compact ones. It is not part of `BrowserState` or the session.
 *
 * `locus` is a locus, a feature name a shown track holds, or a name from the name index; several of them separated by spaces open one region each, at most 8 and at most 2,400 characters. A text with a token that places nothing opens none of its regions at 2 or more tokens: it falls through to the first contig, and a name from `names` is tried once the index loads.
 *
 * `names` is the gene-name index that `genome-browser prep` writes: `search` and `goTo` read it, and `locus` may then be a name from it.
 *
 * `highlights` are regions drawn under the data of every track: at most 100, each a locus in coordinates (`chr1:1,001-2,000`, `chr1:5000`, `chr1`) or `{locus, color}`. A `state`, or a link, that holds a `highlights` list replaces them.
 *
 * `trackMeta` is a tab-separated file, plain or gzip, as a URL or a `File`: its header row names the columns, column 1 holds the track ID, and the first column named `category` holds the folder path; the other columns are metadata keys. Inline `category` and `metadata` of a track win per key.
 *
 * `hash: true` writes the state to the page address under the `gb` key and opens a link from it; without it the address is never read or written. Browsers on one page share that key, so give it to one of them.
 */
export interface BrowserConfig{assembly?:AssemblyConfig;tracks?:TrackInput[];locus?:string;theme?:'auto'|'light'|'dark';size?:'compact'|'large';hash?:boolean;worker?:boolean|WorkerSource;fetchInit?:RequestInit;allowOrigins?:string[];state?:BrowserState;names?:NamesConfig;highlights?:(string|Highlight)[];trackMeta?:string|File}
export interface ResolvedTrack{id:string;type:TrackType;format:Format;name:string;data:Input;index?:Input;gzi?:Input;indexTried:string[];options:TrackConfig;sources?:ResolvedSource[]}
export interface ResolvedSource{data:Input;index?:Input;format?:Format;name:string;color?:string;indexTried:string[]}
export type Locus={contig:string;start:number;end:number};
/** A name from the name index. `contig` is the assembly's contig and `start` and `end` are 1-based inclusive. `track` is the ID of the track whose file holds the feature. `missing` marks a contig the assembly lacks; `contig` is then the file's name for it. */
export interface NameHit{name:string;type:string;contig:string;start:number;end:number;track?:string;missing?:true}
