// @vitest-environment node
import {describe,expect,it} from 'vitest';
import {openAsBlob,readFileSync} from 'node:fs';
import {BamFile,BigBed,BigWig,GffReader,IndexedFasta,TabixFile,TwoBit,VcfReader,type Feature} from '../src/formats';
const fx='tests/fixtures/browser/',blob=(f:string)=>openAsBlob(fx+f),exp=(n:string)=>readFileSync(fx+'expected/'+n,'utf8').split('\n').filter(Boolean),rows=(n:string)=>exp(n).map(l=>l.split('\t'));
const seqOf=(n:string)=>exp(n).filter(l=>l[0]!=='>').join(''),td=new TextDecoder();
describe('formats entry in Node (fs.openAsBlob)',()=>{
  it('IndexedFasta keeps the case as written',async()=>{const f=new IndexedFasta(await blob('ref.fa'),await blob('ref.fa.fai')),s=await f.seq('chr1',1000,1300);expect(s).toBe(seqOf('ref.v0.chr1_1000-1300.txt'));expect(s).toMatch(/[acgt]/);});
  it('TwoBit',async()=>{const t=new TwoBit(await blob('ref.2bit'));expect(await t.seq('chr1',1000,1300)).toBe(seqOf('ref.v0.chr1_1000-1300.txt'));});
  it('TabixFile gives the tabix rows',async()=>{const t=new TabixFile(await blob('blocks.bed.gz'),await blob('blocks.bed.gz.tbi'));expect(await t.lines('chr1',0,5000)).toEqual(exp('blocks.chr1_1-5000.txt'));});
  it('VcfReader',async()=>{const v=new VcfReader(await blob('variants.vcf.gz'),await blob('variants.vcf.gz.tbi')),r=await v.records('1',0,6000);expect(r.map(x=>[x.contig,String(x.pos),x.id,x.ref,x.alt.join(',')||'.'])).toEqual(rows('variants.1_1-6000.txt').map(f=>f.slice(0,5)));});
  it('GffReader holds every tabix row of the window and nothing else there',async()=>{
    const g=new GffReader(await blob('genes.gff3.gz'),await blob('genes.gff3.gz.tbi')),seen=new Set<Feature>(),got=new Set<string>();
    const walk=(f:Feature)=>{if(seen.has(f))return;seen.add(f);for(const [s,e] of f.parts)if(s<3000&&e>0)got.add([f.type,s+1,e,f.attrs.ID].join(' '));f.children.forEach(walk);};
    (await g.features('chr1',0,3000)).forEach(walk);
    expect([...got].sort()).toEqual([...new Set(rows('genes.gff3.chr1_1-3000.txt').map(f=>[f[2],f[3],f[4],/ID=([^;]+)/.exec(f[8])![1]].join(' ')))].sort());
  });
  it('BamFile gives the samtools view rows',async()=>{
    const b=new BamFile(await blob('reads.bam'),await blob('reads.bam.bai')),refs=await b.contigs(),r=await b.read('chr1',5000,6000),OPS='MIDNSHP=X';
    const row=(i:number)=>{let cg='';for(let k=r.cigarOff[i];k<r.cigarOff[i+1];k++)cg+=(r.cigar[k]>>>4)+OPS[r.cigar[k]&15];const m=r.mateRef[i];
      return [td.decode(r.names.subarray(r.nameOff[i],r.nameOff[i+1])),String(r.flag[i]),'chr1',String(r.start[i]+1),String(r.mapq[i]),cg||'*',m<0?'*':refs[m].name==='chr1'?'=':refs[m].name,String(r.matePos[i]+1),String(r.tlen[i]),td.decode(r.seq.subarray(r.seqOff[i],r.seqOff[i+1]))||'*',...b.tagsText(r,i)];};
    expect(Array.from({length:r.n},(_,i)=>row(i))).toEqual(rows('reads.chr1_5001-6000.txt').map(f=>[...f.slice(0,10),...f.slice(11)]));
  });
  it('BigWig gives the bedGraph rows',async()=>{
    const w=new BigWig(await blob('signal.bw')),b=await w.values('chr1',0,2000,0.5),want=rows('signal.chr1_1-2000.txt');
    expect(Array.from(b.start,(s,i)=>[s,b.end[i]])).toEqual(want.map(f=>[+f[1],+f[2]]));want.forEach((f,i)=>expect(b.mean[i]).toBeCloseTo(+f[3],3));
  });
  it('BigBed gives the bigBedToBed rows',async()=>{
    const b=new BigBed(await blob('extra.bb')),r=await b.features('chr1',0,5000),want=rows('extra.bb.txt').filter(f=>f[0]==='chr1'&&+f[1]<5000);
    expect(r.map(x=>[x.contig,x.start,x.end,x.name,x.score,x.strand,...x.thick!,x.color,x.blocks,x.extra.geneName,x.extra.note])).toEqual(want.map(f=>{const sz=f[10].split(',').filter(Boolean).map(Number),st=f[11].split(',').filter(Boolean).map(Number);
      return [f[0],+f[1],+f[2],f[3],+f[4],f[5]==='+'?1:-1,+f[6],+f[7],`rgb(${f[8]})`,st.map((s,k)=>[+f[1]+s,+f[1]+s+sz[k]]),f[12],f[13]];}));
    expect(r).toHaveLength(2);
  });
});
