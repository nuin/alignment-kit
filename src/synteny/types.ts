export type IdSource = 0 | 1 | 2 | 3 | 4 | 5 | 6; // cg=X, cs, gi, cgM, de, dv, block
export const ESTIMATE: ReadonlySet<number> = new Set([5, 6]);
export interface PafRecord { qName: string; qLen: number; qStart: number; qEnd: number; strand: 1 | -1; tName: string; tLen: number; tStart: number; tEnd: number; matches: number; blockLen: number; mapq: number; tp: number; identity: number; blast: number; source: IdSource; line: number; cg?: string; cs?: string }
