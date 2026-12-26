import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {decodeGT,gtIndex,gtWindow,type GtCells} from '../src/formats/gt';
import {parseVcfLine,VcfReader} from '../src/formats/vcf';
import {TrackHost} from '../src/browser/host';
import {resolveTrack} from '../src/browser/config';
import {transferList} from '../src/browser/host-util';
import type {VariantData} from '../src/browser/data/types';
import {GT_CELLS} from '../src/formats/limits';
import {variantRows} from '../src/browser/data/arcs';
import {gtOrder,gtRows} from '../src/browser/data/gtorder';

const T:[string,number][]=[['0/0',1],['0|0',9],['0',17],['0/0/0',1],['0/1',2],['1|0',10],['0/2',2],['0/0/1',2],['0/1/2',2],['1/1',3],['2|2',11],['1',19],['1/1/1',3],['1/2',4],['1|2',12],['1/2/2',4],['./1',5],['0/.',5],['.|1',13],['0/*',5],['./.',0],['.',16],['.|.',8],['',0],['A/B',0],['0/1|2',2],['|0|1',10],['/0|1',2],['0/7',2]];

describe('decodeGT',()=>{
  it('decodes every line of the spec table',()=>{for(const [s,b] of T)expect(decodeGT(s),s).toBe(b);});
  it('keeps bits 5 to 7 at 0',()=>{for(const [s] of T)expect(decodeGT(s)&0xe0).toBe(0);});
  it('finds GT by index',()=>{expect([gtIndex('GT'),gtIndex('GT:AD'),gtIndex('AD:GT'),gtIndex('AD:DP'),gtIndex('')]).toEqual([0,0,1,-1,-1]);});
  it('decodes the odd.vcf texts by the hand table',()=>{
    const p=JSON.parse(readFileSync('tests/fixtures/browser/gt/planted.json','utf8')) as {odd:{id:string;gt:string}[]};
    const by=new Map(T.concat([['0|1',10]])); // 0|1 is in odd.vcf, not in the spec table: a leading 0 and a 1, every separator |
    expect(p.odd.length).toBeGreaterThan(0);
    for(const {gt} of p.odd){expect(by.has(gt),gt).toBe(true);expect(decodeGT(gt),gt).toBe(by.get(gt));}
  });
});

const D='tests/fixtures/browser/',lines=(f:string)=>readFileSync(D+f,'utf8').split('\n').map(l=>l.replace(/\r$/,'')).filter(l=>l&&!l.startsWith('#'));
describe('VCF reader for genotypes',()=>{
  it('keeps the text after the 8th tab as samples',()=>{
    for(const f of ['gt/gt.vcf','gt/odd.vcf','variants.vcf'])for(const l of lines(f))expect(parseVcfLine(l)?.samples,l).toBe(l.split('\t').slice(8).join('\t'));
    expect(parseVcfLine('chr1\t5\t.\tA\tC\t.\tPASS\t.')?.samples).toBe('');
    expect(parseVcfLine('chr1\t5\t.\tA')).toBeUndefined();
  });
  it('reads records through parseVcfLine',async()=>{
    const r=new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf.gz')),new Uint8Array(readFileSync(D+'gt/gt.vcf.gz.tbi')));
    const want=lines('gt/gt.vcf').map(parseVcfLine).filter(Boolean);
    expect(want.length).toBeGreaterThan(0);expect(await r.records('chr1',0,40000)).toEqual(want);
  });
  it('maps the FORMAT lines',async()=>{
    const h=await new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf'))).header();
    expect(h.format.get('GT')).toEqual({number:'1',type:'String',description:'Genotype'});
    expect((await new VcfReader(new Uint8Array(readFileSync(D+'variants.vcf'))).header()).format.size).toBe(0);
  });
  it('keeps both names out of formats.js',async()=>{const m=await import('../src/formats');expect('parseVcfLine' in m).toBe(false);expect('tabixOf' in m).toBe(false);});
  it('sets GT_CELLS to 16 MiB',()=>{expect(GT_CELLS).toBe(16777216);});
});

const raw=(f:string)=>new Uint8Array(readFileSync(D+f)),rd=(f:string)=>f.endsWith('.gz')?new VcfReader(raw(f),raw(f+'.tbi')):new VcfReader(raw(f)),sh=(s:string)=>s.replace(/\r$/,'');
const qtab=(f:string)=>readFileSync(D+f,'utf8').split('\n').filter(Boolean).map(l=>{const [p,s,g]=l.split('\t');return {pos:+p,s,g};});
describe('gtWindow',()=>{
  const win=(f:string,n:number,max=5000,c='chr1',e=40000)=>gtWindow(rd(f),c,0,e,{n,max});
  const nogt=new Set([32000]),check=(r:{records:{pos:number}[];gt:GtCells},q:{pos:number;s:string;g:string}[],names:string[])=>{
    const at=new Map<number,number>();r.records.forEach((x,i)=>{if(!at.has(x.pos))at.set(x.pos,i);});
    for(const {pos,s,g} of q){const i=at.get(pos);expect(i,String(pos)).toBeDefined();if(nogt.has(pos))continue; // bcftools prints . for a FORMAT without GT; the cell is 0 (spec 167)
      expect(r.gt.cells[i!*r.gt.n+names.indexOf(s)],pos+' '+s).toBe(decodeGT(g));}
  };
  const pl=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {samples:string[];cohort:{spanning:string}};
  it('decodes gt.vcf.gz as bcftools query prints it',async()=>{
    const r=await win('gt/gt.vcf.gz',12);expect(r.gt.n).toBe(12);expect(r.gt.rows).toBe(r.records.length);expect(r.gt.cells.length).toBe(r.records.length*12);
    const q=qtab('gt/gt.query.txt');expect(q.length).toBeGreaterThan(300);check(r,q,pl.samples);
  });
  it('gives the same cells from the plain file',async()=>{
    const a=await win('gt/gt.vcf',12),b=await win('gt/gt.vcf.gz',12);
    expect(a.gt.rows).toBe(b.gt.rows);expect(a.gt.seen).toBe(b.gt.seen);expect([...a.gt.cells]).toEqual([...b.gt.cells]);expect(a.records.map(x=>x.pos)).toEqual(b.records.map(x=>x.pos));
  });
  it('decodes the spanning cohort record',async()=>{
    const r=await win('gt/cohort.vcf.gz',1000),names=Array.from({length:1000},(_,i)=>'C'+String(i+1).padStart(4,'0'));
    expect(r.records.some(x=>x.id===pl.cohort.spanning)).toBe(true);check(r,qtab('gt/cohort.query.txt'),names);
  });
  it('decodes odd.vcf by the hand table',async()=>{
    const r=await win('gt/odd.vcf',12),p=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {odd:{id:string;gt:string}[]},want=new Map(T.concat([['0|1',10]])),ix=new Map(r.records.map((x,i)=>[x.id,i]));
    const seen=new Map<string,number>();
    for(const {id,gt} of p.odd){const k=seen.get(id)??0;seen.set(id,k+1);expect(r.gt.cells[ix.get(id)!*12+k],id+' '+gt).toBe(want.get(gt));}
  });
  it('makes no cells for 0 samples, too many lines or too many cells',async()=>{
    const a=await win('gt/none.vcf',0);expect(a.gt.cells.length).toBe(0);expect(a.gt.rows).toBe(3);
    const b=await win('gt/gt.vcf.gz',12,3);expect(b.gt.cells.length).toBe(0);expect(b.gt.rows).toBe(b.records.length);expect(b.gt.n).toBe(12);
    const c=await win('gt/gt.vcf.gz',GT_CELLS);expect(c.gt.cells.length).toBe(0);expect(c.gt.rows).toBe(c.records.length);
  });
  it('sends a whole buffer and blank sample text',async()=>{
    for(const f of ['gt/gt.vcf.gz','gt/odd.vcf','gt/dup.vcf']){
      const r=await win(f,12);expect(r.gt.cells.buffer.byteLength).toBe(r.gt.cells.byteLength);expect(r.gt.cells.length).toBe(r.gt.rows*12);
      for(const x of r.records)expect(x.samples).toBe('');
    }
    // a line that parseVcfLine skips cuts the array
    const t=new TextEncoder().encode('##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\tt2\nchr1\t5\t.\tA\tC\t.\t.\t.\tGT\t0/1\t1/1\nchr1\tx\t.\tA\tC\t.\t.\t.\tGT\t0/1\t1/1\nchr1\t9\t.\tA\tC\t.\t.\t.\tGT\t1/1\n');
    const r=await gtWindow(new VcfReader(t),'chr1',0,100,{n:2,max:10});
    expect(r.gt.rows).toBe(2);expect(r.gt.cells.length).toBe(4);expect(r.gt.cells.buffer.byteLength).toBe(4);expect([...r.gt.cells]).toEqual([2,3,3,0]);
  });
  it('decodes a GT-only file of 20,000 samples in linear time',async()=>{
    const n=20000,R=200,F=['0/0','0/1','1/1','1/2','./.','0|1','1'],g=(r:number,k:number)=>F[(r*7+k*3+(k>>5))%F.length];
    const rows:string[]=['##fileformat=VCFv4.3','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+Array.from({length:n},(_,i)=>'s'+i).join('\t')];
    for(let r=0;r<R;r++)rows.push(`chr1\t${r+1}\t.\tA\tC\t.\t.\t.\tGT\t`+Array.from({length:n},(_,k)=>g(r,k)).join('\t'));
    const t0=performance.now(),w=await gtWindow(new VcfReader(new TextEncoder().encode(rows.join('\n')+'\n')),'chr1',0,1000,{n,max:5000}),dt=performance.now()-t0;
    expect(w.gt.rows).toBe(R);expect(w.gt.cells.length).toBe(R*n);
    for(const [r,k] of [[0,0],[3,19999],[199,12345],[100,1],[57,7777]])expect(w.gt.cells[r*n+k],r+' '+k).toBe(decodeGT(g(r,k)));
    expect(dt).toBeLessThan(1500);
  },60000);
  it('sets seen and none',async()=>{
    const r=await win('gt/gt.vcf.gz',12);let o=0;for(const c of r.gt.cells)o|=1<<(c&7);expect(r.gt.seen).toBe(o);expect(r.gt.none).toBeUndefined();
    const i=r.records.findIndex(x=>x.id==='nogt'),s=await gtWindow(rd('gt/gt.vcf'),'chr1',r.records[i].start,r.records[i].end,{n:12,max:5000});
    expect(s.records.map(x=>x.id)).toEqual(['nogt']);expect(s.gt.none).toBe(true);expect(s.gt.seen).toBe(1);
  });
});

describe('host genotypes',()=>{
  const J=(t:{id:string},options:object)=>({track:t.id,contig:'chr1',start:0,end:40000,bpPerPx:40,options}),sig=()=>new AbortController().signal;
  const vcf=async(options:object={})=>{
    const h=new TrackHost(),t=resolveTrack({file:new File([raw('gt/gt.vcf.gz')],'gt.vcf.gz'),index:new File([raw('gt/gt.vcf.gz.tbi')],'gt.vcf.gz.tbi')}),info=await h.open(t,{});
    return {h,t,info,d:(await h.fetch(J(t,options),sig())) as VariantData};
  };
  it('sends cells only for genotype jobs and names for every VCF track',async()=>{
    const pl=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {samples:string[]};
    const a=await vcf({genotypes:true});expect(a.info.samples).toEqual(pl.samples);
    expect(a.d.gt!.n).toBe(12);expect(a.d.gt!.cells.length).toBe(a.d.gt!.rows*12);expect(a.d.gt!.rows).toBe(a.d.records.length);
    expect(transferList(a.d)).toContain(a.d.gt!.cells.buffer);for(const r of a.d.records)expect(r.samples).toBe('');
    const b=await vcf();expect('gt' in b.d).toBe(false);expect(b.info.samples).toEqual(pl.samples);for(const r of b.d.records)expect(r.samples).toBe('');
    const h=new TrackHost(),t=resolveTrack({text:'chr1\t1\t10\tx\n',format:'bed'});expect('samples' in await h.open(t,{})).toBe(false);
    const one=await a.h.detail(a.t.id,{start:999,end:1000,key:'',contig:'chr1'},sig());expect(one).toEqual({});
    const rec=a.d.records[0],det=(await a.h.detail(a.t.id,{start:rec.start,end:rec.end,key:`${rec.pos}:${rec.ref}:${rec.alt.join(',')}`,contig:'chr1'},sig())) as {record:{samples:string}};
    expect(det.record.samples).toBe(lines('gt/gt.vcf')[0].split('\t').slice(8).join('\t'));
  });
  it('gives names of a VCF without samples as an empty list',async()=>{
    const h=new TrackHost(),t=resolveTrack({file:new File([raw('gt/none.vcf')],'none.vcf')});expect((await h.open(t,{})).samples).toEqual([]);
  });
});

describe('genotype rows',()=>{
  it('lays out the strip of a genotype track',()=>{
    expect(variantRows(200,false,true)).toEqual({band:0,mark:11,free:22});
    expect(variantRows(230,true,true)).toEqual({band:40,mark:51,free:62});
    expect(variantRows(200,false)).toEqual({band:0,mark:100,free:200});
  });
  it('fits the rows of the spec table',()=>{
    const n=2504,f=(h:number,fr:number,s:8|4|1)=>gtRows(h,fr,n,s,0).rows;
    expect([f(200,22,8),f(230,62,8),f(1000,22,8),f(1000,62,8)]).toEqual([22,21,122,117]);
    expect([f(200,22,4),f(230,62,4),f(1000,22,4),f(1000,62,4)]).toEqual([44,42,244,234]);
    expect([f(200,22,1),f(230,62,1),f(1000,22,1),f(1000,62,1)]).toEqual([178,168,978,938]);
  });
  it('picks auto heights',()=>{expect([gtRows(200,22,20,'auto',0).rh,gtRows(200,22,40,'auto',0).rh,gtRows(200,22,100,'auto',0).rh]).toEqual([8,4,1]);});
  it('clamps the first row (Review Focus 3)',()=>{
    expect(gtRows(1000,22,200,1,150).first).toBe(0);
    expect(gtRows(60,22,200,1,190).first).toBe(162);
    expect(gtRows(22,22,200,1,50)).toEqual({rh:1,rows:0,first:0});
    expect(gtRows(10,22,200,1,50).rows).toBe(0);
  });
  it('sorts by name with numbers, ties in file order',()=>{
    expect([...gtOrder(['NA10','NA2','na3','NA1'],'name')]).toEqual([3,1,2,0]);
    expect([...gtOrder(['B','A','B'],'name')]).toEqual([1,0,2]);
  });
  it('filters by a name substring of at most 100 characters (Review Focus 2)',()=>{
    expect([...gtOrder(['NA10','NA2','na3','NA1'],'file','na1')]).toEqual([0,3]);
    expect(gtOrder(['NA1'],'file','zz')).toHaveLength(0);
    expect(gtOrder(['x'.repeat(100)+'y'],'file','x'.repeat(100)+'q')).toHaveLength(1);
  });
  it('sorts by call, phase bits ignored',()=>{
    expect([...gtOrder(['a','b','c','d','e','f'],'call',undefined,Uint8Array.from([1,3,0,2,4,5]))]).toEqual([1,4,3,5,0,2]);
    expect([...gtOrder(['a','b'],'call',undefined,Uint8Array.from([9,11]))]).toEqual([1,0]);
    expect([...gtOrder(['a','b'],'call')]).toEqual([0,1]);
  });
});
