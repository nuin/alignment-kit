/** RFC 1321 MD5 for the mandatory CRAM slice checksum. Input is uppercase ASCII. */
const shifts=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
const constants=Int32Array.from({length:64},(_,i)=>Math.floor(2**32*Math.abs(Math.sin(i+1))));
export function digest(bases:string){
  const n=bases.length,words=new Int32Array(16);
  let a=0x67452301,b=0xefcdab89,c=0x98badcfe,d=0x10325476;
  for(let p=0;p<n+9;p+=64){
    words.fill(0);
    for(let j=0;j<64&&p+j<=n;j++)words[j>>2]|=(p+j===n?128:bases.charCodeAt(p+j))<<((j&3)*8);
    if(p+64>=n+9){words[14]=n<<3;words[15]=n>>>29;}
    const aa=a,bb=b,cc=c,dd=d;
    for(let i=0;i<64;i++){
      const f=i<16?(b&c)|(~b&d):i<32?(d&b)|(~d&c):i<48?b^c^d:c^(b|~d);
      const k=i<16?i:i<32?5*i+1:i<48?3*i+5:7*i;
      const x=(a+f+words[k&15]+constants[i])|0,s=shifts[((i>>4)<<2)+(i&3)];
      a=d;d=c;c=b;b=(b+((x<<s)|(x>>>(32-s))))|0;
    }
    a=(a+aa)|0;b=(b+bb)|0;c=(c+cc)|0;d=(d+dd)|0;
  }
  const out=new DataView(new ArrayBuffer(16));
  [a,b,c,d].forEach((v,i)=>out.setInt32(4*i,v,true));
  return new Uint8Array(out.buffer);
}
