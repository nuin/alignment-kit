import {Cursor} from './cursor';

export function requireField(valid:boolean,reason='format'):asserts valid{
  if(!valid)throw new Error(reason);
}
const table=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
function verify(c:Cursor,start:number){
  let sum=-1;
  for(let i=start;i<c.pos;i++)sum=table[(sum^c.data[i])&255]^(sum>>>8);
  requireField(~sum===c.int32());
}

/** Fixed fields before the variable-length landmarks. At most 57 bytes. */
export function fields(c:Cursor){
  const length=c.int32(),id=c.itf8(),start=c.itf8(),span=c.itf8(),count=c.itf8(),counter=c.ltf8();
  c.ltf8(); // total bases
  const blocks=c.itf8(),n=c.itf8();
  requireField(length>0&&count>=0&&blocks>0&&n>=0&&n<=blocks);
  requireField(n<=1_000_000,'too-large');
  return {length,id,start,span,count,counter,blocks,n};
}
export function container(c:Cursor){
  const at=c.pos,h=fields(c),marks:number[]=[];
  for(let i=0;i<h.n;i++){
    const x=c.itf8();
    requireField(x>=0&&x<h.length&&(!i||x>marks[i-1]));
    marks.push(x);
  }
  verify(c,at);
  return {...h,marks};
}
export function block(c:Cursor){
  const start=c.pos,method=c.byte(),type=c.byte(),id=c.itf8(),size=c.itf8(),raw=c.itf8(),data=c.take(size);
  requireField(raw>=0&&(method!==0||raw===size));
  verify(c,start);
  return {method,type,id,data,raw};
}
