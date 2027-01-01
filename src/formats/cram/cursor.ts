/** Bounded primitive fields, CRAM 3 section 2. LTF8 is only used for nonnegative counters. */
export class Cursor{
  pos=0;
  constructor(readonly data:Uint8Array){}
  byte(){
    if(this.pos>=this.data.length)throw new Error('format');
    return this.data[this.pos++];
  }
  take(n:number){
    if(!(n>=0&&n<=this.data.length-this.pos))throw new Error('format');
    const at=this.pos;this.pos+=n;
    return this.data.subarray(at,this.pos);
  }
  int32(){return this.byte()|this.byte()<<8|this.byte()<<16|this.byte()<<24;}
  itf8(){
    const b=this.byte();
    if(b<128)return b;
    if(b<192)return (b&63)<<8|this.byte();
    if(b<224)return (b&31)<<16|this.byte()<<8|this.byte();
    if(b<240)return (b&15)<<24|this.byte()<<16|this.byte()<<8|this.byte();
    return b<<28|this.byte()<<20|this.byte()<<12|this.byte()<<4|(this.byte()&15);
  }
  ltf8(){
    const b=this.byte();
    let n=0;
    while(b&(128>>n))n++;
    let x=b&(127>>n);
    while(n--)x=x*256+this.byte();
    if(!Number.isSafeInteger(x))throw new Error('too-large');
    return x;
  }
}
