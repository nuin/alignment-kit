import type {Interval,Transcript,PedRow} from './parsers';
export type {Interval,Transcript,PedRow};
export interface SampleInput{name:string;regions:{intervals:Interval[];depth:Float32Array};thresholds?:{thresholds:number[];bases:Uint32Array;intervals?:Interval[]}}
export interface Column{interval:Interval;gene?:string;exons:number[];strand?:'+'|'-';group:number}
export interface Cohort{samples:string[];columns:Column[];depth:Float32Array;thresholds:number[];bases?:Uint32Array;ped:Map<string,PedRow>;warnings:string[];genes?:Map<string,Transcript>}
export interface BuildOpts{targets?:Interval[];genes?:Map<string,Transcript>;ped?:PedRow[]}
