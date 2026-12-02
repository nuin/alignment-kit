import {describe,expect,it} from 'vitest';
import {syntheticCohort} from '../demo/genome-fixtures';
import {loadCohort} from '../src/genome/load';
import {cohortStats,sampleStats} from '../src/genome/cohort';
const mean=(a:ArrayLike<number>,ix:number[])=>ix.reduce((s,i)=>s+a[i],0)/ix.length;
describe('syntheticCohort',()=>{
  it('gives identical text for the same seed and different text for another',()=>{
    expect(JSON.stringify(syntheticCohort(7,20,80).sources)).toBe(JSON.stringify(syntheticCohort(7,20,80).sources));
    expect(JSON.stringify(syntheticCohort(8,20,80).sources)).not.toBe(JSON.stringify(syntheticCohort(7,20,80).sources));
  });
  it('builds 300 samples, 1200 columns and 40 genes by default',async()=>{
    const s=syntheticCohort(1),c=await loadCohort(s.sources);
    expect(c.samples.length).toBe(300);expect(c.columns.length).toBe(1200);expect(s.genes.length).toBe(40);
    expect(new Set(c.columns.map(x=>x.gene)).size).toBe(40);expect(c.columns.every(x=>x.gene)).toBe(true);
    expect(c.ped.size).toBe(300);expect(c.warnings).toEqual([]);
  });
  it('puts one dropout exon below 10x in every sample',async()=>{
    const s=syntheticCohort(1),c=await loadCohort(s.sources),st=cohortStats(c,[10]),col=s.dropout.column;
    expect(st[col]).toBe(0);expect(c.columns[col].gene).toBe(s.dropout.gene);
    expect(Array.from(st).filter(x=>x===0).length).toBe(1);
  });
  it('gives the batch about 0.6 of the other samples mean depth',async()=>{
    const s=syntheticCohort(1),c=await loadCohort(s.sources),m=sampleStats(c,10).mean,b=new Set(s.batch);
    const bi=c.samples.flatMap((n,i)=>b.has(n)?[i]:[]),ri=c.samples.flatMap((n,i)=>b.has(n)?[]:[i]);
    expect(bi.length).toBe(60);expect(mean(m,bi)/mean(m,ri)).toBeGreaterThan(0.55);expect(mean(m,bi)/mean(m,ri)).toBeLessThan(0.65);
  });
  it('shows per-exon noise, hard exons, a dropout and one failed sample',async()=>{
    const s=syntheticCohort(1),c=await loadCohort(s.sources),nc=c.columns.length,ns=c.samples.length,bad=new Set([...s.batch,s.failed]),ok=c.samples.flatMap((n,i)=>bad.has(n)?[]:[i]);
    const ex=(j:number)=>mean(Array.from({length:ok.length},(_,k)=>c.depth[ok[k]*nc+j]),ok.map((_,k)=>k));
    const hard=new Set(s.hard),plain=Array.from({length:nc},(_,j)=>j).filter(j=>!hard.has(j)&&j!==s.dropout.column),m=plain.map(ex),mu=mean(m,m.map((_,i)=>i)),cv=Math.sqrt(mean(m.map(x=>(x-mu)**2),m.map((_,i)=>i)))/mu;
    expect(cv).toBeGreaterThan(0.18);expect(cv).toBeLessThan(0.3);
    expect(s.hard.length/nc).toBeGreaterThan(0.06);expect(s.hard.length/nc).toBeLessThan(0.1);
    expect(mean(s.hard.map(ex),s.hard.map((_,i)=>i))/mu).toBeGreaterThan(0.28);expect(mean(s.hard.map(ex),s.hard.map((_,i)=>i))/mu).toBeLessThan(0.42);
    expect(ex(s.dropout.column)).toBeLessThan(5);
    const fi=c.samples.indexOf(s.failed),fm=sampleStats(c,10).mean[fi];expect(fi).toBeGreaterThanOrEqual(0);expect(fm).toBeLessThan(5);expect(ns).toBe(300);
  });
  it('has a VCF with the cohort samples and records in every gene',()=>{
    const v=(syntheticCohort(1).sources.variants!.vcf as string).split('\n'),h=v.find(l=>l.startsWith('#CHROM'))!.split('\t');
    expect(h.length).toBe(9+300);expect(v.filter(l=>l&&l[0]!=='#').length).toBe(80);
  });
});
