import {expect,it} from 'vitest';
import {gcBins} from '../src/browser/explore';
import {capabilities} from '../src/browser/catalog';

it('distinguishes zero GC, missing bases and the final partial bin',()=>{
  expect(gcBins('aAtNNNcG',3)).toEqual([
    {start:0,end:3,called:3,gc:0,percent:'0.0'},
    {start:3,end:6,called:0,gc:0,percent:''},
    {start:6,end:8,called:2,gc:2,percent:'100.0'}
  ]);
  expect(gcBins('aNcgT',5)[0].percent).toBe('50.0');
  expect(()=>gcBins('ACGT',0)).toThrow();
});

it('lists each comparison once and never offers a launcher for missing support',()=>{
  expect(new Set(capabilities.map(([name])=>name)).size).toBe(30);
  for(const [, ,status, ,command] of capabilities)if(status==='Unavailable')expect(command).toBeUndefined();
});
