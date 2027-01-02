import {expect,it} from 'vitest';
import {genomes,preset} from '../examples/browser/genomes';
import {bedRegions} from '../src/browser/regions';

it('orders primary chromosomes numerically, followed by X, Y and M',()=>{
  expect(genomes.map(g=>g.id)).toEqual(['hg38','hg19','mm39','mm10']);
  for(const [id,n,first] of [['hg38',25,248956422],['hg19',25,249250621],['mm39',22,195154279],['mm10',22,195471971]] as const){
    const cs=preset(id)!.contigs!;
    expect(cs).toHaveLength(n);
    expect(cs[0]).toEqual({name:'chr1',length:first});
    expect(cs.slice(-3).map(c=>c.name)).toEqual(['chrX','chrY','chrM']);
  }
  expect(preset('')).toBeUndefined();
});
it('BED import accepts single bases and rejects empty, invalid or excessive lists',()=>{
  const resolve=(name:string)=>name==='chr1'?{name,length:200}:undefined;
  expect([...bedRegions('track name=test\n# comment\nchr1\t0\t1\tSite A\n',resolve).values()]).toEqual([{contig:'chr1',start:1,end:1,name:'Site A'}]);
  for(const x of ['','chr1 -1 2','chr1 0 0','chr1 1 201','missing 1 2',Array.from({length:101},(_,i)=>'chr1 '+i+' '+(i+1)).join('\n')])expect(()=>bedRegions(x,resolve)).toThrow();
});
