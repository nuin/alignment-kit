import {describe,expect,it} from 'vitest';
import {tagArray} from '../src/formats/tags';
import {enc} from './bam-helpers';
describe('tagArray',()=>{
  const t=(...s:string[])=>Uint8Array.from(s.flatMap(enc));
  it('reads each B subtype: letter, count and the offset of element 0',()=>{
    for(const [sub,w] of [['c',1],['C',1],['s',2],['S',2],['i',4],['I',4],['f',4]] as const){
      const b=t('XA:Z:ab',`ML:B:${sub},1,2,3`);expect(tagArray(b,0,b.length,'ML'),sub).toEqual({type:sub,n:3,at:14});expect(b.length).toBe(14+3*w);}
  });
  it('gives undefined for an absent tag, a Z tag, a cut array and a tag past to',()=>{
    const b=t('MM:Z:C+m?,0;','ML:B:C,200,10');expect(tagArray(b,0,b.length,'ML')).toEqual({type:'C',n:2,at:19});
    expect(tagArray(b,0,b.length,'Ml')).toBeUndefined();expect(tagArray(b,0,b.length,'MM')).toBeUndefined();
    expect(tagArray(b,0,b.length-1,'ML')).toBeUndefined();expect(tagArray(b,0,12,'ML')).toBeUndefined();
  });
});
