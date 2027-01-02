import {deflateSync} from 'node:zlib';

// Tiny synthetic two-chromosome file. The second matrix is intentionally absent.
export function hicFile(version=9,{dense=false,wideX=false,wideY=false,float=false,invalid=false,bin=1000,block=0,corrupt=false,x0=2,y0=3,coarse=0}={}){
  const b=Buffer.alloc(8192);
  let p=0;
  const i=(x:number)=>{p=b.writeInt32LE(x,p);},s=(x:number)=>{p=b.writeInt16LE(x,p);},f=(x:number)=>{p=b.writeFloatLE(x,p);};
  const l=(x:number)=>{p=b.writeBigInt64LE(BigInt(x),p);},str=(x:string)=>{p+=b.write(x,p);b[p++]=0;};
  const size=version===9?l:i;
  str('HIC');i(version);l(600);str('example');
  if(version===9){l(0);l(0);}
  i(1);str('origin');str('fixture');
  i(3);str('All');size(200);str('chr1');size(100000);str('chr2');size(100000);
  i(coarse?2:1);i(bin);if(coarse)i(coarse);i(0);
  p=1000;
  i(2);i(x0);i(y0);b[p++]=+float;
  if(version===9){b[p++]=+wideX;b[p++]=+wideY;}
  b[p++]=invalid?3:dense?2:1;
  const val=float?f:s;
  if(dense){
    i(4);s(2);val(7);val(float?NaN:-32768);val(float?NaN:-32768);val(11);
  }else{
    const x=version===9&&wideX?i:s,y=version===9&&wideY?i:s;
    y(2);y(0);x(1);x(0);val(7);y(1);x(1);x(1);val(11);
  }
  const packed=deflateSync(b.subarray(1000,p));
  packed.copy(b,400);
  if(corrupt)b[400]^=1;
  p=200;i(1);i(1);i(coarse?2:1);str('BP');i(0);f(18);i(2);f(0);f(11);i(bin);i(10);i(10);i(1);
  i(block);l(400);i(packed.length);
  if(coarse){str('BP');i(1);f(0);i(0);f(0);f(0);i(coarse);i(10);i(1);i(0);}
  const length=p-200;
  p=600;size(24);i(1);str('1_1');l(200);i(length);i(0);i(0);i(0);
  return new Uint8Array(b.subarray(0,p));
}
