// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {pack,rowOf} from '../src/browser/data/pack';
import {transferList} from '../src/browser/host-util';
describe('pack',()=>{
  it('pack and rowOf round trip Float32Array and Uint8Array rows',()=>{
    const f=[Float32Array.of(1,2,3),Float32Array.of(4,5,6)],p=pack(f,n=>new Float32Array(n));
    expect([...p]).toEqual([1,2,3,4,5,6]);expect([...rowOf(p,2,1)]).toEqual([4,5,6]);expect(rowOf(p,2,1).buffer).toBe(p.buffer);
    const u=pack([Uint8Array.of(7),Uint8Array.of(8),Uint8Array.of(9)],n=>new Uint8Array(n));expect([...rowOf(u,3,2)]).toEqual([9]);
    expect(()=>pack([Float32Array.of(1),Float32Array.of(1,2)],n=>new Float32Array(n))).toThrow(RangeError);
  });
  it('transferList returns the one buffer of a packed signal result',()=>{
    const v=pack([new Float32Array(4),new Float32Array(4)],n=>new Float32Array(n));
    expect(transferList({type:'signal',start:0,end:4,truncated:false,how:'mean',values:v,series:2})).toEqual([v.buffer]);
  });
});
