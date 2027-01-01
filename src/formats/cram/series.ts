import {Cursor} from './cursor';
import {BAM_RECORD,QUERY_BYTES} from '../limits';

export function valid(ok:unknown):asserts ok {if(!ok)throw new Error('format');}
export function bounded(n:number,limit:number){
  valid(Number.isSafeInteger(n)&&n>=0);
  if(n>limit)throw new Error('too-large');
  return n;
}
const sub=(c:Cursor)=>new Cursor(c.take(c.itf8()));
const key=(c:Cursor)=>String.fromCharCode(c.byte(),c.byte());
const done=(c:Cursor)=>valid(c.pos===c.data.length);
type Num=()=>number;
type Bytes=()=>Uint8Array;

/** CRAM 3 sections 8.4 and 13. Encodings share a bit cursor for CORE and a byte cursor per external ID. */
export function series(header:Uint8Array,core:Uint8Array,external:Map<number,Uint8Array>){
  const h=new Cursor(header),streams=new Map<number,Cursor>(),nums=new Map<string,Num>(),arrays=new Map<string|number,Bytes>();
  let bit=0,allocated=0,symbols=0;
  const bits=(n:number)=>{
    valid(n>=0&&n<=32&&bit+n<=core.length*8);
    let x=0;while(n--){x=x*2+((core[bit>>3]>>(7-(bit&7)))&1);bit++;}
    return x;
  };
  const unary=(one:number)=>{let n=0;while(bits(1)===one)valid(++n<=31);return n;};
  const stream=(id:number)=>{
    let c=streams.get(id);
    if(!c){c=new Cursor(external.get(id)??new Uint8Array());streams.set(id,c);}
    return c;
  };
  function huffman(p:Cursor):Num{
    const n=bounded(p.itf8(),65536);
    bounded(symbols+=n,262144);
    const codes=Array.from({length:n},()=>({value:p.itf8(),len:0}));
    valid(p.itf8()===n);
    for(const item of codes)item.len=bounded(p.itf8(),32);
    if(n===1&&codes[0].len===0)return ()=>codes[0].value;
    codes.sort((a,b)=>a.len-b.len||a.value-b.value);
    let len=0,next=0;
    const table:Map<number,number>[]=[];
    for(const item of codes){
      next*=2**(item.len-len);len=item.len;
      valid(len>0&&next<2**len);
      (table[len]??=new Map()).set(next++,item.value);
    }
    return ()=>{
      let x=0;
      for(let i=1;i<=len;i++){x=2*x+bits(1);const y=table[i]?.get(x);if(y!==undefined)return y;}
      throw new Error('format');
    };
  }
  function number(c:Cursor,byte=false):Num {
    const op=c.itf8(),p=sub(c);
    let read:Num;
    if(op===1){
      const s=stream(p.itf8());
      read=byte?()=>s.byte():()=>s.itf8();
    }else if(op===3)read=huffman(p);
    else if(op===6||op===7||op===9){
      const off=p.itf8(),k=op===9?0:bounded(p.itf8(),32);
      read=()=>{
        if(op===6)return bits(k)-off;
        if(op===9){const b=unary(0);return 2**b+bits(b)-off;}
        const u=unary(1),b=u+k-1;
        return (u?2**b+bits(b):bits(k))-off;
      };
    }else throw new Error('codec');
    done(p);return read;
  }
  function array(c:Cursor):Bytes{
    const op=c.itf8(),p=sub(c);
    let read:Bytes;
    if(op===5){
      const stop=p.byte(),s=stream(p.itf8());
      read=()=>{
        const end=s.data.indexOf(stop,s.pos);valid(end>=0);
        const b=s.take(bounded(end-s.pos,BAM_RECORD));s.pos++;return b;
      };
    }else if(op===4){
      const size=number(p),get=number(p,true);
      read=()=>{
        const n=bounded(size(),BAM_RECORD);bounded(allocated+=n,QUERY_BYTES);
        const b=new Uint8Array(n);
        for(let i=0;i<n;i++){const x=get();valid(x>=-128&&x<=255);b[i]=x;}
        return b;
      };
    }else throw new Error('codec');
    done(p);return read;
  }
  function entries(fn:(c:Cursor)=>void){
    const c=sub(h),n=bounded(c.itf8(),65536);
    for(let i=0;i<n;i++)fn(c);
    done(c);
  }
  let names=true,delta=true;
  const matrix=new Map<string,number[]>(),tags:number[][]=[];
  entries(c=>{
    const k=key(c);
    if(k==='SM'){
      for(const ref of 'ACGTN'){
        const order=c.byte(),row:number[]=[];
        let shift=6;
        for(const base of 'ACGTN')if(base!==ref){
          const col=(order>>shift)&3;valid(row[col]===undefined);row[col]=base.charCodeAt(0);shift-=2;
        }
        matrix.set(ref,row);
      }
    }else if(k==='TD'){
      const t=sub(c);bounded(t.data.length,BAM_RECORD);
      while(t.pos<t.data.length){
        const line:number[]=[];
        for(let a=t.byte();a;a=t.byte()){
          bounded(line.length+1,65536);
          line.push(a<<16|t.byte()<<8|t.byte());
        }
        bounded(tags.length+1,65536);tags.push(line);
      }
    }else{
      const b=c.byte();valid(b<=1);
      if(k==='RN')names=!!b;
      else if(k==='AP')delta=!!b;
      else if(k!=='RR')throw new Error('codec');
    }
  });
  valid(matrix.size===5&&tags.length);
  entries(c=>{
    const k=key(c);
    valid(!nums.has(k)&&!arrays.has(k));
    if(k==='TC'||k==='TN'){c.itf8();sub(c);return;}
    if(['IN','SC','BB','QQ','RN'].includes(k))arrays.set(k,array(c));
    else nums.set(k,number(c,['FC','BA','BS','QS'].includes(k)));
  });
  entries(c=>{const k=c.itf8();valid(!arrays.has(k));arrays.set(k,array(c));});
  done(h);
  const get=(k:string)=>{const f=nums.get(k);valid(f);return f();};
  const bytes=(k:string|number)=>{const f=arrays.get(k);valid(f);return f();};
  const byte=(k:string)=>{const x=get(k);valid(x>=-128&&x<=255);return x&255;};
  const finish=()=>{
    valid(Math.ceil(bit/8)===core.length);
    for(const c of streams.values())done(c);
  };
  return {names,delta,matrix,tags,get,byte,bytes,finish};
}
