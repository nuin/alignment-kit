// @vitest-environment jsdom
import {describe,expect,it} from 'vitest';
import {mergeMeta,okMeta,okPath} from '../src/browser/trackmeta';
describe('trackmeta rules',()=>{
  it('okPath takes 1 to 8 names of 1 to 64 characters without a slash',()=>{
    expect(okPath(['Reads','Tumor'])).toBe(true);expect(okPath(Array(8).fill('a'))).toBe(true);expect(okPath(['x'.repeat(64)])).toBe(true);
    for(const x of [[],Array(9).fill('a'),['x'.repeat(65)],['a/b'],[''],['  '],['a',1],'Reads',undefined])expect(okPath(x),JSON.stringify(x)).toBe(false);
  });
  it('okMeta keeps text values and names the first dropped entry',()=>{
    expect(okMeta({tissue:'liver',empty:''})).toEqual({meta:{tissue:'liver'}});
    expect(okMeta({a:'x',n:5,b:'y'})).toEqual({meta:{a:'x',b:'y'},bad:['.n',5,'a text of at most 200 characters']});
    expect(okMeta({a:'v'.repeat(201)}).bad).toEqual(['.a','v'.repeat(201),'a text of at most 200 characters']);
    expect(okMeta({['k'.repeat(65)]:'x'}).bad).toEqual(['','k'.repeat(65),'a key of 1 to 64 characters']);
    expect(okMeta('x').bad).toEqual(['','x','an object of text values']);expect(okMeta([1]).bad?.[2]).toBe('an object of text values');
    const many=Object.fromEntries(Array.from({length:33},(_,i)=>['k'+i,'v']));const r=okMeta(many);
    expect(Object.keys(r.meta)).toHaveLength(32);expect(r.bad).toEqual(['.k32','v','one of the first 32 keys']);
  });
  it('okMeta keeps __proto__ and constructor as plain keys',()=>{       // Review Focus 2
    const r=okMeta(JSON.parse('{"__proto__":"x","constructor":"y"}'));
    expect(Object.keys(r.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(r.meta)).toBe(Object.prototype);expect(({} as Record<string,unknown>).x).toBeUndefined();
  });
  it('mergeMeta: inline wins per key, an empty or dropped inline value shows the table value, 32 keys in all',()=>{
    const row={path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}};
    expect(mergeMeta({category:['Mine'],metadata:{tissue:'lung',assay:''}},row)).toEqual({path:['Mine'],meta:{tissue:'lung',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({category:['a/b'],metadata:{donor:5 as never}},row)).toEqual({path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({},undefined)).toEqual({path:[],meta:{}});
    const in32=Object.fromEntries(Array.from({length:32},(_,i)=>['k'+i,'v']));expect(Object.keys(mergeMeta({metadata:in32},row).meta)).toHaveLength(32);
  });
});
