import {BrowserTrackError,FIX} from './errors';
import {budget,QUERY_BYTES,QUERY_RECORDS,type Budget} from './limits';
const own=new WeakSet<Budget>();
/** The query budget: the caller's, which truncates and sets `truncated`, or a fresh default whose overrun throws too-large, because a caller who passed none has no flag to read. Make one per query and pass it down. */
export const quota=(b?:Budget):Budget=>{if(b)return b;const d=budget();own.add(d);return d;};
const over=(b:Budget,what:string)=>{if(own.has(b))throw new BrowserTrackError('too-large',`The query passed its ${what} cap.`,FIX.tooLarge);b.truncated=true;};
/** Takes up to n bytes and returns the bytes granted; short of n, a caller's budget is marked truncated and a default one throws. */
export const take=(b:Budget,n:number):number=>{const k=Math.min(n,b.bytes);b.bytes-=k;if(k<n)over(b,`${QUERY_BYTES} byte`);return k;};
/** Takes n records; false when the caller's budget has too few (marked truncated), a throw for a default one. */
export const count=(b:Budget,n=1):boolean=>{if(b.records<n){over(b,`${QUERY_RECORDS} record`);return false;}b.records-=n;return true;};
