import type {Budget} from './limits';
export interface Contig{name:string;length:number}
export interface QueryOptions{signal?:AbortSignal;budget?:Budget}
