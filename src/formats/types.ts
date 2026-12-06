import type {Budget} from './limits';
export interface Contig{name:string;length:number}
/** Load progress of one query. `plan` adds file bytes the query is about to read (the spans of its index chunks or data blocks); `got` adds file bytes it has consumed, cache hits included. A query that cannot tell its span calls `got` only. */
export interface Progress{plan(bytes:number):void;got(bytes:number):void}
export interface QueryOptions{signal?:AbortSignal;budget?:Budget;progress?:Progress}
