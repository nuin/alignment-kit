import {expect,it} from 'vitest';
import {ViewHistory} from '../src/browser/workspace';
import {motif,reverse} from '../src/browser/motif';

it('finds overlapping, reverse and palindromic motifs, ignoring missing bases',()=>{
  expect(motif('aaaNAA','AA',true).hits.map(x=>x.offset)).toEqual([0,1,4]);
  expect(motif('CATATG','ATG',true).hits).toEqual([{offset:0,strand:'-'},{offset:3,strand:'+'}]);
  expect(motif('ATAT','at',true).hits.map(x=>x.strand)).toEqual(['±','±']);
  expect(motif('GATGCCT','RNY',false).count).toBe(2);
  expect(motif('NACGT','N',true).count).toBe(4);
  expect(motif('A'.repeat(1000),'A',false).hits).toHaveLength(500);
  expect(motif('A'.repeat(1000),'A',false).count).toBe(1000);
  expect(reverse('aRyt')).toBe('ARYT');
  expect(()=>motif('G','.*',true)).toThrow(/IUPAC/);
});
it('branches history, detaches mutable state and resets when files change',()=>{
  const a=new ViewHistory(),s={v:1 as const,tracks:[{id:'a',height:24,visible:true}],locus:'chr1'};
  a.record(s);s.tracks[0].height=40;a.record(s);
  expect(a.step(false)?.tracks[0].height).toBe(24);
  expect(a.step(true)?.tracks[0].height).toBe(40);
  a.step(false);a.record({...s,locus:'chr2'});expect(a.can(true)).toBe(false);
  a.record({...s,tracks:[]});expect(a.can(false)).toBe(false);
});
