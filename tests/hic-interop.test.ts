import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {openHic} from '../src/formats/hic';
import {open} from '../src/formats/source';
import {budget} from '../src/formats/limits';

it('matches every planted contact across v9 block boundaries and three independently written resolutions',async()=>{
  const data=readFileSync('tests/fixtures/browser/hic/independent-v9.hic');
  const f=await openHic(open(data));
  let cells=0;
  for(const [lo,hi,res] of [[0,900,1000],[841,1720,1000],[1440,2070,1000],[2000,3000,1000],[2999,4000,1000],[0,4000,5000],[0,4000,10000]]){
    const d=await f.query('chrA',lo*1000,hi*1000,res/2,budget());
    expect(d.bin).toBe(res);
    const expected=new Float32Array(d.n*d.n);
    for(let i=lo;i<hi;i++)for(let j=i;j<Math.min(i+80,hi);j+=47){
      const x=Math.floor(i*1000/res)-d.first,y=Math.floor(j*1000/res)-d.first;
      expected[x*d.n+y]+=(i*17+j*11)%79+1;
      expected[y*d.n+x]=expected[x*d.n+y];
    }
    expect(d.values.findIndex((v,i)=>expected[i]!==v),lo+' at '+res).toBe(-1);
    cells+=expected.length;
  }
  expect(cells).toBe(4_781_542);
});
