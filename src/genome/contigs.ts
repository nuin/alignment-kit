/** `chr1` and `1` are one contig; `chrM`, `M` and `MT` are one contig. */
export const normContig=(name:string):string=>{const s=name.replace(/^chr/i,'');return s==='M'||s==='MT'?'MT':s;};
