export const KiB=1024,MiB=1048576;
export const PAGE=64*KiB,PAGE_CACHE=64*MiB,BLOCK_CACHE=32*MiB,PLAIN_CAP=64*MiB,LINE_MAX=16*MiB,BAM_RECORD=16*MiB,CIGAR_OPS=1_000_000,QUERY_BYTES=256*MiB,QUERY_RECORDS=1_000_000,REFS=1_000_000,TREE_DEPTH=64,TREE_NODES=1_000_000;
export interface Budget{bytes:number;records:number;truncated:boolean}
export const budget=():Budget=>({bytes:QUERY_BYTES,records:QUERY_RECORDS,truncated:false});
/** Takes up to n bytes from the budget and sets truncated when it runs short; returns the bytes granted. */
export const take=(b:Budget,n:number):number=>{const k=Math.min(n,b.bytes);b.bytes-=k;if(k<n)b.truncated=true;return k;};
