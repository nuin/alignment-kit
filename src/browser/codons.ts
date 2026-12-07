/** NCBI genetic code table 1, the amino acids of the 64 codons in TCAG order of the 1st, 2nd and 3rd base. */
export const CODE1='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
const IX:Record<string,number>={T:0,C:1,A:2,G:3},CMP:Record<string,string>={A:'T',C:'G',G:'C',T:'A'};
/** The amino acid of a codon of 3 bases, `*` for a stop; `X` for a codon with a base other than A, C, G or T, and for any other length. */
export function aa(codon:string):string{
  const u=codon.toUpperCase(),a=IX[u[0]],b=IX[u[1]],c=IX[u[2]];
  return u.length===3&&a!==undefined&&b!==undefined&&c!==undefined?CODE1[a*16+b*4+c]:'X';
}
/** The codons of `frame` (1 to 3) on `strand` that lie whole inside `seq`, whose first base is the 0-based contig position `at`. `contigLen` is the contig length. `start` is the 0-based position of the codon's lowest base. Forward frame k holds the codons whose first base p (1-based) has (p - k) mod 3 = 0. Reverse frame k reads the reverse complement, and its codons start on the minus strand at q with (contigLen - q - k + 1) mod 3 = 0, so reverse frame 1 starts at the last base of the contig. */
export function codons(seq:string,at:number,frame:1|2|3,strand:1|-1,contigLen:number):{start:number;aa:string}[]{
  const n=seq.length,out:{start:number;aa:string}[]=[],md=(x:number)=>((x%3)+3)%3;
  if(strand===1){for(let s=at+md(frame-1-at);s+3<=at+n;s+=3)out.push({start:s,aa:aa(seq.slice(s-at,s-at+3))});return out;}
  for(let h=at+2+md(md(contigLen-frame)-(at+2));h<at+n;h+=3){
    let r='';for(let i=h-at;i>=h-at-2;i--){const u=seq[i].toUpperCase();r+=CMP[u]??'N';}
    out.push({start:h-2,aa:aa(r)});
  }
  return out;
}
