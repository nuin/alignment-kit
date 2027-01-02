const codes='ACGTRYSWKMBDHVN',pairs='TGCAYRSWMKVHDBN';
const masks=[1,2,4,8,5,10,6,9,12,3,14,13,11,7,15];
export function reverse(seq:string){
  const out:string[]=[];
  for(let i=seq.length-1;i>=0;i--)out.push(pairs[codes.indexOf(seq[i].toUpperCase())]??'N');
  return out.join('');
}
/** Match overlapping IUPAC motifs on called reference bases. Palindromes count once. */
export function motif(seq:string,query:string,both:boolean){
  const q=query.toUpperCase().replace(/\s/g,'');
  if(!/^[ACGTRYSWKMBDHVN]{1,64}$/.test(q))throw Error('Enter 1 to 64 IUPAC DNA letters.');
  const rc=reverse(q),patterns=[q,...both&&rc!==q?[rc]:[]].map(s=>Array.from(s,c=>masks[codes.indexOf(c)]));
  const bases=new Uint8Array(seq.length),bits:Record<string,number>={A:1,C:2,G:4,T:8};
  for(let i=0;i<seq.length;i++)bases[i]=bits[seq[i].toUpperCase()]??0;
  const hits:{offset:number;strand:string}[]=[];
  let count=0;
  for(let i=0;i+q.length<=bases.length;i++)for(let d=0;d<patterns.length;d++){
    const p=patterns[d];let j=0;
    while(j<q.length&&(bases[i+j]&p[j]))j++;
    if(j===q.length&&++count<=500)hits.push({offset:i,strand:d?'-':both&&rc===q?'±':'+'});
  }
  return {count,hits,length:q.length};
}
