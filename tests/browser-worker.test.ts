import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {TrackHost,padWindow,needsFetch,transferList,featureKey,variantKey,readKey,type FetchJob} from '../src/browser/host';
import {BrowserWorker,spawnBrowserWorker} from '../src/browser/worker-client';
import {resolveTracks} from '../src/browser/config';
import {BrowserTrackError,isAbort} from '../src/formats/errors';
import type {TrackConfig} from '../src/browser/types';
import type {AlignmentData,FeatureData,SequenceData,SignalData,TrackData,VariantData} from '../src/browser/data/types';
import type {Feature} from '../src/formats/gff';
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),file=(n:string)=>new File([raw(n)],n);
const tr=(c:TrackConfig)=>resolveTracks([c])[0];
const local=(n:string,index?:string,more:TrackConfig={})=>tr({file:file(n),...(index?{index:file(index)}:{}),...more});
const job=(track:string,contig:string,start:number,end:number,options:TrackConfig={},bpPerPx=1):FetchJob=>({track,contig,start,end,bpPerPx,options});
const sig=()=>new AbortController().signal;
const defer=<T>()=>{let ok!:(v:T)=>void,no!:(e:unknown)=>void;const p=new Promise<T>((a,b)=>{ok=a;no=b;});return {p,ok,no};};
const tick=()=>new Promise(r=>setTimeout(r,0));
const seqData=(s:string):SequenceData=>({type:'sequence',start:0,end:1,truncated:false,seq:s});
/** Serves fixtures by URL with Range support; `plain` hosts answer 200 with the whole file. */
function stubFetch(files:Record<string,string|Uint8Array>,plain=false){
  const calls:string[]=[];
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    calls.push(url);const f=files[url];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');
    if(plain||!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);
    if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  return calls;
}
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

it('a new fetch for a track aborts the previous one',async()=>{
  const signals:AbortSignal[]=[],d=[defer<TrackData>(),defer<TrackData>()];
  vi.spyOn(TrackHost.prototype,'fetch').mockImplementation((_j,s)=>{signals.push(s);return d[signals.length-1].p;});
  const w=new BrowserWorker(undefined,false),a=w.fetch(job('t','chr1',0,10)),b=w.fetch(job('t','chr1',5,15));
  await expect(a).rejects.toSatisfy(isAbort);
  expect(signals.map(s=>s.aborted)).toEqual([true,false]);
  d[1].ok(seqData('B'));expect(await b).toEqual(seqData('B'));w.destroy();
});
it('an older result never resolves after a newer one',async()=>{
  const d=[defer<TrackData>(),defer<TrackData>()];let n=0;
  vi.spyOn(TrackHost.prototype,'fetch').mockImplementation(()=>d[n++].p);
  const w=new BrowserWorker(undefined,false),got:string[]=[];
  const a=w.fetch(job('t','chr1',0,10)).then(r=>got.push((r as SequenceData).seq),()=>got.push('aborted'));
  const b=w.fetch(job('t','chr1',5,15)).then(r=>got.push((r as SequenceData).seq));
  d[1].ok(seqData('new'));await b;d[0].ok(seqData('old'));await a;await tick();
  expect(got).toEqual(['aborted','new']);w.destroy();
});
it('an older job whose reads finish last delivers nothing through the real host',async()=>{
  const gate=defer<void>();let armed=false,held=0;
  stubFetch({'https://x/reads.bam':'reads.bam','https://x/reads.bam.bai':'reads.bam.bai'});const real=globalThis.fetch;
  vi.stubGlobal('fetch',async(u:string,i?:RequestInit)=>{const r=await real(u,i);if(armed){armed=false;held++;await gate.p;}return r;});
  const w=new BrowserWorker(undefined,false),t=tr({url:'https://x/reads.bam'});await w.open(t);
  const got:string[]=[];armed=true;
  const a=w.fetch(job(t.id,'chr2',0,2000)).then(()=>got.push('old'),e=>got.push(isAbort(e)?'aborted':'error'));
  await tick();await tick();expect(held).toBe(1);
  const b=await w.fetch(job(t.id,'chr1',5000,6000));
  gate.ok();await a;await tick();await tick();
  expect(got).toEqual(['aborted']);expect((b as AlignmentData).batch.n).toBe(133);w.destroy();
});
it('jobs for different tracks run concurrently',async()=>{
  const signals:AbortSignal[]=[],d=[defer<TrackData>(),defer<TrackData>()];
  vi.spyOn(TrackHost.prototype,'fetch').mockImplementation((_j,s)=>{signals.push(s);return d[signals.length-1].p;});
  const w=new BrowserWorker(undefined,false),a=w.fetch(job('t1','chr1',0,10)),b=w.fetch(job('t2','chr1',0,10));
  expect(signals.map(s=>s.aborted)).toEqual([false,false]);
  d[1].ok(seqData('2'));d[0].ok(seqData('1'));
  expect([(await a as SequenceData).seq,(await b as SequenceData).seq]).toEqual(['1','2']);w.destroy();
});
it('padWindow adds one window width on each side and clamps to the contig',()=>{
  expect(padWindow(0,1000,1500)).toEqual([0,1500]);
  expect(padWindow(2000,3000,40000)).toEqual([1000,4000]);
  expect(padWindow(39500,40000,40000)).toEqual([39000,40000]);
  expect(padWindow(0,50,40000)).toEqual([0,100]);
  expect(padWindow(0,40000,40000)).toEqual([0,40000]);
  expect(padWindow(9,10,40000)).toEqual([8,11]);
  expect(padWindow(100,200,0)).toEqual([0,300]);
});
it('needsFetch is false inside the fetched range at the same scale and true past its edge or a 2x scale change',()=>{
  const have={start:1000,end:4000,bpPerPx:10};
  for(const t of ['sequence','feature','variant','signal','alignment'] as const){
    expect(needsFetch(undefined,{start:0,end:10,bpPerPx:1},t)).toBe(true);
    expect(needsFetch(have,{start:2000,end:3000,bpPerPx:10},t)).toBe(false);
    expect(needsFetch(have,{start:1000,end:4000,bpPerPx:10},t)).toBe(false);
    expect(needsFetch(have,{start:3500,end:4001,bpPerPx:10},t)).toBe(true);
    expect(needsFetch(have,{start:999,end:2000,bpPerPx:10},t)).toBe(true);
  }
  const dens={...have,density:true};
  for(const [h,t] of [[have,'signal'],[dens,'signal'],[dens,'feature'],[dens,'variant']] as const){
    expect(needsFetch(h,{start:2000,end:3000,bpPerPx:20},t)).toBe(false);
    expect(needsFetch(h,{start:2000,end:3000,bpPerPx:5},t)).toBe(false);
    expect(needsFetch(h,{start:2000,end:3000,bpPerPx:20.5},t)).toBe(true);
    expect(needsFetch(h,{start:2000,end:3000,bpPerPx:4.9},t)).toBe(true);
  }
  // Features and variants drawn as records are not binned, so a zoom inside the window keeps them.
  for(const t of ['feature','variant'] as const)for(const h of [have,{...have,density:false}])expect(needsFetch(h,{start:2000,end:3000,bpPerPx:100},t)).toBe(false);
  for(const t of ['alignment','sequence'] as const)expect(needsFetch(dens,{start:2000,end:3000,bpPerPx:100},t)).toBe(false);
});
it('results list their typed array buffers for transfer',async()=>{
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai');await h.open(t,{});
  const d=await h.fetch(job(t.id,'chr1',5000,6000),sig()) as AlignmentData,list=transferList(d);
  expect(d.batch.n).toBe(133);
  for(const a of [d.batch.start,d.batch.seq,d.batch.cigar,d.batch.tags,d.cov.depth,d.cov.counts,d.cov.allele,d.layout.idx,d.layout.row,d.layout.mm.read,d.layout.ins.pos,d.layout.del.len,d.layout.clip.read])expect(list).toContain(a.buffer);
  expect(new Set(list).size).toBe(list.length);
  const c=structuredClone(d,{transfer:list});
  expect(c.batch.n).toBe(133);expect(c.cov.depth.length).toBe(1000);expect(d.batch.start.byteLength).toBe(0);
  const big=new Uint8Array(8),part=big.subarray(2,4);
  expect(transferList({a:part,b:{c:big,d:[new Uint8Array(1)]},e:null,f:'x',g:{h:{i:{j:{k:new Uint8Array(1)}}}}})).toEqual([big.buffer]);
});
it('an empty region draws as empty data',async()=>{
  const h=new TrackHost(),bed=local('bed3.bed'),bam=local('amp.bam','amp.bam.bai'),vcf=local('variants.vcf.gz','variants.vcf.gz.tbi'),bg=local('signal.bedgraph'),bw=local('signal.bw'),fa=local('ref.fa','ref.fa.fai');
  for(const t of [bed,bam,vcf,bg,bw,fa])await h.open(t,{});
  const f=await h.fetch(job(bed.id,'chr1',1000,2000),sig()) as FeatureData;expect(f.features).toHaveLength(0);expect(f.rows).toHaveLength(0);expect(f.mode).toBe('expanded');
  const a=await h.fetch(job(bam.id,'chr1',30000,31000),sig()) as AlignmentData;expect(a.batch.n).toBe(0);expect(a.layout.rows).toBe(0);expect(a.cov.depth).toHaveLength(1000);
  // A contig the file lacks is an empty region, not an error.
  const a2=await h.fetch(job(bam.id,'chrZ',0,100),sig()) as AlignmentData;expect(a2.batch.n).toBe(0);expect(a2.truncated).toBe(false);
  const f2=await h.fetch(job(bed.id,'chrZ',0,100),sig()) as FeatureData;expect(f2.features).toHaveLength(0);
  const v=await h.fetch(job(vcf.id,'chrZ',0,100),sig()) as VariantData;expect(v.records).toHaveLength(0);expect(v.at.start).toHaveLength(0);
  const s=await h.fetch(job(bg.id,'chrZ',0,100,{},10),sig()) as SignalData;expect(s.values).toHaveLength(10);expect(s.values.every(Number.isNaN)).toBe(true);
  const s2=await h.fetch(job(bw.id,'chrZ',0,100,{},10),sig()) as SignalData;expect(s2.values.every(Number.isNaN)).toBe(true);
  const q=await h.fetch(job(fa.id,'chrZ',0,100),sig()) as SequenceData;expect(q.seq).toBe('');
  expect(await h.detail(bam.id,{start:0,end:10,key:'none'},sig())).toEqual({});
});

it('opens every release 1 format and reports its contigs',async()=>{
  const h=new TrackHost(),len=[{name:'chr1',length:40000},{name:'chr2',length:12000}];
  expect(await h.open(local('reads.bam','reads.bam.csi'),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect(await h.open(local('ref.2bit'),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect(await h.open(local('ref.fa.gz','ref.fa.gz.fai',{gzi:file('ref.fa.gz.gzi')}),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect(await h.open(local('signal.bw'),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect((await h.open(local('extra.bb'),{})).contigs).toEqual(['chr1','chr2']);
  expect(await h.open(local('variants.vcf.gz','variants.vcf.gz.tbi'),{})).toEqual({contigs:['1','2'],lengths:[{name:'1',length:40000},{name:'2',length:12000}]});
  expect(await h.open(local('genes.gff3.gz','genes.gff3.gz.tbi'),{})).toEqual({contigs:['chr1','chr2']});
  expect(await h.open(local('genes.gtf'),{})).toEqual({contigs:['chr1','chr2']});
  expect(await h.open(local('bed3.bed.gz','bed3.bed.gz.tbi'),{})).toEqual({contigs:['chr1','chr2']});
  expect(await h.open(local('signal.bedgraph'),{})).toEqual({contigs:['chr1','chr2']});
});
it('fetches sequence, signal, feature and variant data',async()=>{
  const h=new TrackHost(),fa=local('ref.fa','ref.fa.fai'),tb=local('ref.2bit'),bw=local('signal.bw'),bg=local('signal.bedgraph.gz','signal.bedgraph.gz.tbi'),gff=local('genes.gff3.gz','genes.gff3.gz.tbi'),bb=local('extra.bb'),bed=local('blocks.bed'),vcf=local('variants.vcf.gz','variants.vcf.gz.tbi');
  for(const t of [fa,tb,bw,bg,gff,bb,bed,vcf])await h.open(t,{});
  const want=readFileSync(dir+'ref.fa','utf8').split('\n').slice(1,3).join('').slice(0,100);
  const s=await h.fetch(job(fa.id,'chr1',0,100),sig()) as SequenceData;expect(s).toEqual({type:'sequence',start:0,end:100,truncated:false,seq:want});
  expect(((await h.fetch(job(tb.id,'chr1',0,100),sig())) as SequenceData).seq.toUpperCase()).toBe(want.toUpperCase());
  const w=await h.fetch(job(bw.id,'chr1',0,300,{},100),sig()) as SignalData;expect(w.how).toBe('mean');expect(Array.from(w.values,x=>+x.toFixed(3))).toEqual([0.167,0.544,-0.027]);
  const g=await h.fetch(job(bg.id,'chr1',0,300,{summary:'max'},100),sig()) as SignalData;expect(g.how).toBe('max');expect(Array.from(g.values,x=>+x.toFixed(3))).toEqual([0.167,0.544,-0.027]);
  expect(((await h.fetch(job(bg.id,'chr1',0,300,{},0),sig())) as SignalData).values).toHaveLength(1);
  const f=await h.fetch(job(gff.id,'chr1',0,8000),sig()) as FeatureData;
  expect((f.features as Feature[]).map(x=>x.id)).toEqual(['chr1g0','chr1g1']);expect(Array.from(f.rows)).toEqual([0,0]);expect(f.mode).toBe('expanded');expect(f.density).toHaveLength(8000);expect(f.truncated).toBe(false);
  expect(((await h.fetch(job(gff.id,'chr1',0,8000,{mode:'collapsed'},10),sig())) as FeatureData).mode).toBe('collapsed');
  const d=await h.fetch(job(gff.id,'chr1',0,8000,{mode:'density'},1000),sig()) as FeatureData;expect(d.mode).toBe('density');expect(Array.from(d.density!)).toEqual([1,1,1,1,0,1,1,1]);
  const b=await h.fetch(job(bb.id,'chr1',0,5000),sig()) as FeatureData;expect(b.features.map(x=>x.name)).toEqual(['chr1_b0','chr1_b1']);
  const e=await h.fetch(job(bed.id,'chr1',0,5000),sig()) as FeatureData;expect(e.features.length).toBeGreaterThan(0);expect(e.rows).toHaveLength(e.features.length);
  const v=await h.fetch(job(vcf.id,'1',0,1000),sig()) as VariantData;
  expect(v.records.map(r=>r.pos)).toEqual([255,336,383,1000]);expect(Array.from(v.at.start)).toEqual([254,335,382,999]);expect(v.density).toBeUndefined();expect(v.records.every(r=>r.samples==='')).toBe(true);
});
it('keeps a feature on its row while panning and clears rows on a new contig',async()=>{
  const h=new TrackHost(),t=local('genes.gff3');await h.open(t,{});
  const a=await h.fetch(job(t.id,'chr1',0,12000),sig()) as FeatureData,ids=(a.features as Feature[]).map(x=>x.id),at=ids.indexOf('chr1g2');
  const b=await h.fetch(job(t.id,'chr1',9000,30000),sig()) as FeatureData;
  expect(b.rows[(b.features as Feature[]).findIndex(x=>x.id==='chr1g2')]).toBe(a.rows[at]);
  const c=await h.fetch(job(t.id,'chr2',0,12000),sig()) as FeatureData;expect(Math.min(...c.rows)).toBe(0);
});
it('lays out reads against the reference of an open sequence track',async()=>{
  const h=new TrackHost(),bam=local('reads.bam','reads.bam.bai');await h.open(bam,{});
  const no=await h.fetch(job(bam.id,'chr1',5000,6000),sig()) as AlignmentData;expect(no.layout.mm.read).toHaveLength(0);expect(no.cov.allele.some(x=>x>0)).toBe(false);
  const fa=local('ref.fa','ref.fa.fai');await h.open(fa,{});
  const d=await h.fetch(job(bam.id,'chr1',5000,6000),sig()) as AlignmentData;
  expect(d.layout.mm.read.length).toBeGreaterThan(0);expect(d.layout.idx.length).toBe(133);expect(d.layout.rows).toBeGreaterThan(1);
  const depth=readFileSync(dir+'expected/depth.reads.txt','utf8').split('\n').filter(Boolean).map(l=>l.split('\t')).filter(f=>f[0]==='chr1'&&+f[1]>5000&&+f[1]<=6000).map(f=>+f[2]);
  expect(Array.from(d.cov.depth)).toEqual(depth);
  const m=await h.fetch(job(bam.id,'chr1',5000,6000,{minMapq:61,hideSecondary:true,hideSupplementary:true}),sig()) as AlignmentData;expect(m.layout.idx).toHaveLength(0);expect(m.batch.n).toBe(133);
  const s=await h.fetch({...job(bam.id,'chr1',5000,6000,{sortBy:'strand'}),center:5500},sig()) as AlignmentData;
  const over=(x:AlignmentData,at:number)=>Array.from(x.layout.idx,(i,k)=>({i,row:x.layout.row[k]})).filter(r=>x.batch.start[r.i]<=at&&x.batch.end[r.i]>at).sort((p,q)=>p.row-q.row);
  const at5500=over(s,5500),strands=at5500.map(r=>s.batch.flag[r.i]&16);
  expect(at5500.map(r=>r.row)).toEqual(at5500.map((_,k)=>k));expect(strands).toEqual([...strands].sort((p,q)=>p-q));expect(new Set(strands).size).toBe(2);
  // Without a center the rows sort at the middle of the window.
  const s2=await h.fetch(job(bam.id,'chr1',5000,6000,{sortBy:'mapq'}),sig()) as AlignmentData,mid=over(s2,5500);expect(mid.map(r=>r.row)).toEqual(mid.map((_,k)=>k));
  const s3=await h.fetch({...job(bam.id,'chr1',5000,6000,{sortBy:'strand'}),center:5200},sig()) as AlignmentData,off=over(s3,5200);expect(off.map(r=>r.row)).toEqual(off.map((_,k)=>k));
  // A reference that names its contigs without the chr prefix still matches; one that lacks the contig gives no reference.
  h.close(fa.id);const alias=tr({text:'>1\n'+'ACGT'.repeat(2000)+'\n',format:'fasta',index:new File(['1\t8000\t3\t8000\t8001\n'],'x.fai')});await h.open(alias,{});
  expect(((await h.fetch(job(bam.id,'chr1',5000,6000),sig())) as AlignmentData).layout.mm.read.length).toBeGreaterThan(d.layout.mm.read.length);
  expect(((await h.fetch(job(bam.id,'chr2',0,500),sig())) as AlignmentData).layout.mm.read).toHaveLength(0);
});
it('returns the details of a feature, a variant and a read',async()=>{
  const h=new TrackHost(),gff=local('genes.gff3.gz','genes.gff3.gz.tbi'),gtf=local('genes.gtf'),bed=local('blocks.bed'),bb=local('extra.bb'),vcf=local('variants.vcf.gz','variants.vcf.gz.tbi'),bam=local('reads.bam','reads.bam.bai'),bw=local('signal.bw'),fa=local('ref.fa','ref.fa.fai'),bg=local('signal.bedgraph');
  for(const t of [gff,gtf,bed,bb,vcf,bam,bw,fa,bg])await h.open(t,{});
  expect(await h.detail(gff.id,{start:499,end:3414,key:'chr1g0'},sig())).toEqual({});
  const f=(await h.fetch(job(gff.id,'chr1',600,700),sig()) as FeatureData).features[0] as Feature;
  const fd=await h.detail(gff.id,{start:f.start,end:f.end,key:featureKey(f)},sig());
  expect(fd.kind).toBe('feature');expect((fd.feature as Feature).children.map(c=>c.id)).toEqual(['t1','t2']);expect((fd.feature as Feature).children[0].children.length).toBeGreaterThan(2);
  // An id that the second query does not give back falls back to the span.
  expect(((await h.detail(gff.id,{start:f.start,end:f.end,key:'anon'},sig())).feature as Feature).id).toBe('chr1g0');
  expect(await h.detail(gff.id,{start:f.start+1,end:f.end,key:'anon'},sig())).toEqual({});
  const t=(await h.fetch(job(gtf.id,'chr1',0,3000),sig()) as FeatureData).features[0] as Feature;
  expect(((await h.detail(gtf.id,{start:t.start,end:t.end,key:featureKey(t)},sig())).feature as Feature).id).toBe(t.id);
  for(const x of [bed,bb]){
    const r=(await h.fetch(job(x.id,'chr1',0,5000),sig()) as FeatureData).features[1];
    expect((await h.detail(x.id,{start:r.start,end:r.end,key:featureKey(r)},sig())).feature).toEqual(r);
  }
  const bbd=(await h.fetch(job(bb.id,'chr1',0,5000),sig()) as FeatureData).features[0];expect(Object.keys((bbd as {extra:object}).extra).length).toBe(2);
  const v=(await h.fetch(job(vcf.id,'1',0,1000),sig()) as VariantData).records[2];
  const vd=await h.detail(vcf.id,{start:v.start,end:v.end,key:variantKey(v)},sig());
  expect(vd.kind).toBe('variant');expect(vd.record).toMatchObject({pos:383,ref:'A',alt:['T'],filter:'LowQual'});expect((vd.info as Record<string,string>).DP).toBe('Depth');
  expect(await h.detail(vcf.id,{start:v.start,end:v.end,key:'x'},sig())).toEqual({});
  const a=await h.fetch(job(bam.id,'chr1',4800,5000),sig()) as AlignmentData,name=(i:number)=>new TextDecoder().decode(a.batch.names.subarray(a.batch.nameOff[i],a.batch.nameOff[i+1]));
  let i=0;while(!(name(i)==='r244'&&a.batch.flag[i]===99))i++;
  const rd=await h.detail(bam.id,{start:a.batch.start[i],end:a.batch.end[i],key:readKey(a.batch,i)},sig());
  expect(rd).toEqual({kind:'alignment',name:'r244',flag:99,flags:['paired','proper pair','mate reverse strand','first in pair'],contig:'chr1',start:4852,end:5002,mapq:60,cigar:'150M',mate:{contig:'chr1',pos:5050},tlen:348,tags:['NM:i:1','MD:Z:125G24','RG:Z:rg1']});
  for(const x of [bw,fa,bg])expect(await h.detail(x.id,{start:0,end:10,key:'x'},sig())).toEqual({});
  const fresh=local('genes.gtf');await h.open(fresh,{});expect(await h.detail(fresh.id,{start:0,end:10,key:'x'},sig())).toEqual({});
});
it('rejects queries on a track that is not open, closed or reopened',async()=>{
  const h=new TrackHost(),t=local('ref.2bit');
  await expect(h.fetch(job('nope','chr1',0,10),sig())).rejects.toMatchObject({code:'format',trackId:'nope'});
  await expect(h.detail('nope',{start:0,end:1,key:''},sig())).rejects.toMatchObject({code:'format'});
  await h.open(t,{});const c=new AbortController();c.abort();
  await expect(h.fetch(job(t.id,'chr1',0,10),c.signal)).rejects.toSatisfy(isAbort);
  const c2=new AbortController(),p=h.fetch(job(t.id,'chr1',0,10),c2.signal);c2.abort();await expect(p).rejects.toSatisfy(isAbort);
  const p2=h.fetch(job(t.id,'chr1',0,10),sig());h.close(t.id);await expect(p2).rejects.toSatisfy(isAbort);
  h.close(t.id);await expect(h.fetch(job(t.id,'chr1',0,10),sig())).rejects.toMatchObject({code:'format'});
  await expect(h.open(tr({text:'not a bam',format:'bam',index:new File(['x'],'x.bai')}),{})).rejects.toMatchObject({code:'format'});
  await expect(h.open(tr({text:'x',format:'bam',id:'b'}),{})).rejects.toMatchObject({code:'no-index',trackId:'b'});
  await expect(h.open(tr({text:'>a\nAC\n',format:'fasta'}),{})).rejects.toMatchObject({code:'no-index'});
  await expect(h.fetch(job('b','chr1',0,10),sig())).rejects.toMatchObject({code:'format'});
});
it('tries each index name and names them when none answers',async()=>{
  const calls=stubFetch({'https://x/reads.bam':'reads.bam','https://x/reads.bam.csi':'reads.bam.csi','https://x/v.vcf.gz':'variants.vcf.gz','https://x/v.vcf.gz.csi':'variants.vcf.gz.csi','https://x/g.gff3.gz':'genes.gff3.gz','https://x/ref.fa.gz':'ref.fa.gz','https://x/ref.fa.gz.fai':'ref.fa.gz.fai','https://x/ref.fa.gz.gzi':'ref.fa.gz.gzi','https://x/lone.bam':'reads.bam','https://x/lone.fa':'ref.fa','https://x/bad.bam':'reads.bam','https://x/bad.bam.bai':'ref.fa.fai','https://x/bad.bai':'ref.fa.fai','https://x/bad.bam.csi':'ref.fa.fai'});
  const h=new TrackHost(),bam=tr({url:'https://x/reads.bam?sig=abc'});
  // The stub ignores the query; the index requests must still carry it.
  const seen:string[]=[];vi.stubGlobal('fetch',((f)=>(u:string,i?:RequestInit)=>{seen.push(u);return f(u.replace(/\?.*$/,''),i);})(globalThis.fetch as (u:string,i?:RequestInit)=>Promise<Response>));
  expect((await h.open(bam,{})).contigs).toEqual(['chr1','chr2']);
  expect(((await h.fetch(job(bam.id,'chr1',5000,6000),sig())) as AlignmentData).batch.n).toBe(133);
  expect(calls.filter(u=>/\.(bai|csi)$/.test(u)).filter((u,i,a)=>a.indexOf(u)===i)).toEqual(['https://x/reads.bam.bai','https://x/reads.bai','https://x/reads.bam.csi']);
  expect(seen.every(u=>u.endsWith('?sig=abc'))).toBe(true);
  const vcf=tr({url:'https://x/v.vcf.gz'});expect((await h.open(vcf,{})).contigs).toEqual(['1','2']);
  // A gzip text file with no index loads whole.
  const gff=tr({url:'https://x/g.gff3.gz'});expect((await h.open(gff,{})).contigs).toEqual(['chr1','chr2']);
  const fa=tr({url:'https://x/ref.fa.gz'});expect((await h.open(fa,{})).contigs).toEqual(['chr1','chr2']);
  expect(((await h.fetch(job(fa.id,'chr2',99,400),sig())) as SequenceData).seq).toBe(readFileSync(dir+'expected/ref.gz.chr2_100-400.txt','utf8').replace(/^>.*\n/,'').replace(/\s/g,''));
  const e=await h.open(tr({url:'https://x/lone.bam?token=secret'}),{}).catch(x=>x) as BrowserTrackError;
  expect(e.code).toBe('no-index');expect(e.message).toContain('lone.bam.bai, lone.bai, lone.bam.csi');expect(e.message+e.fix).not.toContain('secret');
  await expect(h.open(tr({url:'https://x/lone.fa'}),{})).rejects.toMatchObject({code:'no-index'});
  await expect(h.open(tr({url:'https://x/bad.bam'}),{})).rejects.toMatchObject({code:'no-index'});
  // An index given by the caller is the only one tried, and the data file's own error is reported as it is.
  await expect(h.open(tr({url:'https://x/reads.bam',index:'https://x/none.bai',id:'e'}),{})).rejects.toMatchObject({code:'http',trackId:'e'});
  await expect(h.open(tr({url:'https://x/gone.bam'}),{})).rejects.toMatchObject({code:'http'});
});
it('stops querying a track after a too-large open error until it is opened again, and a too-large query rejects only itself',async()=>{
  const calls:string[]=[];
  vi.stubGlobal('fetch',async(u:string,i?:RequestInit)=>{calls.push(u);const s=+/bytes=(\d+)-/.exec(new Headers(i?.headers).get('Range')!)![1];return new Response(new Uint8Array(65536),{status:206,headers:{'content-range':`bytes ${s}-${s+65535}/300000000`}});});
  const h=new TrackHost(),t=tr({url:'https://x/huge.vcf.gz',index:'https://x/huge.vcf.gz.tbi'});
  await expect(h.open(t,{})).rejects.toMatchObject({code:'too-large',trackId:t.id});
  const n=calls.length;expect(n).toBeGreaterThan(0);
  await expect(h.fetch(job(t.id,'1',0,100),sig())).rejects.toMatchObject({code:'too-large'});
  await expect(h.detail(t.id,{start:0,end:1,key:''},sig())).rejects.toMatchObject({code:'too-large'});
  expect(calls.length).toBe(n);
  await expect(h.open(t,{})).rejects.toMatchObject({code:'too-large'});expect(calls.length).toBeGreaterThan(n);
  // The same error raised by a query rejects that query only.
  stubFetch({'https://x/reads.bam':'reads.bam','https://x/reads.bam.bai':'reads.bam.bai'});
  const b=tr({url:'https://x/reads.bam'});await h.open(b,{});
  const idx=vi.spyOn((await import('../src/formats/bam')).BamFile.prototype,'read').mockRejectedValue(new BrowserTrackError('too-large','big','fix'));
  await expect(h.fetch(job(b.id,'chr1',0,100),sig())).rejects.toMatchObject({code:'too-large',trackId:b.id});
  await expect(h.detail(b.id,{start:0,end:1,key:'',contig:'chr1'},sig())).rejects.toMatchObject({code:'too-large',trackId:b.id});
  idx.mockRestore();
  expect(((await h.fetch(job(b.id,'chr1',5000,6000),sig())) as AlignmentData).batch.n).toBe(133);
});
it('holds one 200 answer body for tracks that open the same URL',async()=>{
  const calls=stubFetch({'https://x/ref.2bit':'ref.2bit'},true),h=new TrackHost(),pol={};
  const a=tr({url:'https://x/ref.2bit',id:'a'}),b=tr({url:'https://x/ref.2bit',id:'b'});
  await Promise.all([h.open(a,pol),h.open(b,pol)]);
  await h.fetch(job('a','chr1',0,100),sig());await h.fetch(job('b','chr2',0,100),sig());
  expect(calls).toEqual(['https://x/ref.2bit']);
  // The body lives while one of the tracks is open.
  h.close('a');await h.fetch(job('b','chr1',500,600),sig());expect(calls).toHaveLength(1);
  h.close('b');await h.open(a,pol);expect(calls).toHaveLength(2);
  // Trying index names does not open the BAM again.
  const c2=stubFetch({'https://x/reads.bam':'reads.bam','https://x/reads.bam.csi':'reads.bam.csi'},true),bam=tr({url:'https://x/reads.bam'});
  await h.open(bam,pol);expect(((await h.fetch(job(bam.id,'chr1',5000,6000),sig())) as AlignmentData).batch.n).toBe(133);
  expect(c2.filter(u=>u==='https://x/reads.bam')).toHaveLength(1);expect(c2.filter(u=>u.endsWith('.csi'))).toHaveLength(1);
});
it('a cancelled job stops before it builds data',async()=>{
  const h=new TrackHost(),t=local('genes.gff3');await h.open(t,{});
  const c=new AbortController(),{GffReader}=await import('../src/formats/gff'),real=GffReader.prototype.features;
  const spy=vi.spyOn(GffReader.prototype,'features').mockImplementation(async function(this:InstanceType<typeof GffReader>,...a){const r=await real.apply(this,a);c.abort();return r;});
  const lay=vi.spyOn(await import('../src/browser/data/features'),'layoutFeatures');
  await expect(h.fetch(job(t.id,'chr1',0,12000),c.signal)).rejects.toSatisfy(isAbort);await tick();
  expect(spy).toHaveBeenCalled();expect(lay).not.toHaveBeenCalled();
});
it('detail reads the contig of the drawn data after a cancelled fetch for another contig',async()=>{
  const h=new TrackHost(),t=local('genes.gff3'),v=local('variants.vcf.gz','variants.vcf.gz.tbi');await h.open(t,{});await h.open(v,{});
  const a=await h.fetch(job(t.id,'chr1',0,12000),sig()) as FeatureData,f=a.features[0] as Feature,item={start:f.start,end:f.end,key:featureKey(f)};
  // Cancelled before its reader answers.
  const c=new AbortController(),p=h.fetch(job(t.id,'chr2',0,12000),c.signal);c.abort();await expect(p).rejects.toSatisfy(isAbort);await tick();
  expect(((await h.detail(t.id,item,sig())).feature as Feature).id).toBe(f.id);
  // The cancelled job left the row cache alone.
  const again=await h.fetch(job(t.id,'chr1',9000,30000),sig()) as FeatureData,ids=(a.features as Feature[]).map(x=>x.id);
  expect(again.rows[(again.features as Feature[]).findIndex(x=>x.id==='chr1g2')]).toBe(a.rows[ids.indexOf('chr1g2')]);
  // Cancelled during its read.
  const c2=new AbortController(),{GffReader}=await import('../src/formats/gff'),real=GffReader.prototype.features;
  const spy=vi.spyOn(GffReader.prototype,'features').mockImplementation(async function(this:InstanceType<typeof GffReader>,...x){const r=await real.apply(this,x);c2.abort();return r;});
  await expect(h.fetch(job(t.id,'chr2',0,12000),c2.signal)).rejects.toSatisfy(isAbort);spy.mockRestore();
  expect(((await h.detail(t.id,item,sig())).feature as Feature).id).toBe(f.id);
  // A variant key carries no contig: the same key on the cancelled contig must not answer.
  const r=(await h.fetch(job(v.id,'1',0,1000),sig()) as VariantData).records[0],vi1={start:r.start,end:r.end,key:variantKey(r)};
  const c3=new AbortController(),p3=h.fetch(job(v.id,'2',0,1000),c3.signal);c3.abort();await expect(p3).rejects.toSatisfy(isAbort);
  expect(await h.detail(v.id,vi1,sig())).toMatchObject({kind:'variant',record:{contig:'1',pos:r.pos}});
  // A delivered fetch moves the detail contig; an item that names its contig is read there.
  await h.fetch(job(t.id,'chr2',0,12000),sig());
  expect(await h.detail(t.id,item,sig())).toEqual({});
  expect(((await h.detail(t.id,{...item,contig:'chr1'},sig())).feature as Feature).id).toBe(f.id);
  expect(await h.detail(t.id,{...item,contig:'chrZ'},sig())).toEqual({});
});
it('reads 4 bytes of each BAM index candidate before it loads one',async()=>{
  const page=new Uint8Array(300000).fill(60);
  stubFetch({'https://x/reads.bam':'reads.bam','https://x/reads.bam.bai':page,'https://x/reads.bai':page,'https://x/reads.bam.csi':'reads.bam.csi'});
  const ranges:[string,string|null][]=[],real=globalThis.fetch as (u:string,i?:RequestInit)=>Promise<Response>;
  vi.stubGlobal('fetch',(u:string,i?:RequestInit)=>{ranges.push([u,new Headers(i?.headers).get('Range')]);return real(u,i);});
  const h=new TrackHost(),t=tr({url:'https://x/reads.bam'});
  expect((await h.open(t,{})).contigs).toEqual(['chr1','chr2']);
  // A fallback page under an index name costs one 64 KiB page, not its whole body.
  expect(ranges.filter(r=>r[0].endsWith('.bai'))).toEqual([['https://x/reads.bam.bai','bytes=0-65535'],['https://x/reads.bai','bytes=0-65535']]);
  expect(((await h.fetch(job(t.id,'chr1',5000,6000),sig())) as AlignmentData).batch.n).toBe(133);
});
it('shows an unknown CIGAR op as ? in read details',async()=>{
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai');await h.open(t,{});
  const a=await h.fetch(job(t.id,'chr1',4800,5000),sig()) as AlignmentData,{BamFile}=await import('../src/formats/bam'),real=BamFile.prototype.read;
  vi.spyOn(BamFile.prototype,'read').mockImplementation(async function(this:InstanceType<typeof BamFile>,...x){const b=await real.apply(this,x);b.cigar.forEach((c,k)=>{b.cigar[k]=(c&~15|9)>>>0;});return b;});
  const d=await h.detail(t.id,{start:a.batch.start[0],end:a.batch.end[0],key:readKey(a.batch,0)},sig());
  expect(d.cigar).toMatch(/^(\d+\?)+$/);
});

class FakeWorker{
  static made:FakeWorker[]=[];
  onmessage?:(e:{data:any})=>void;onerror?:()=>void;sent:any[]=[];terminate=vi.fn();
  constructor(){FakeWorker.made.push(this);}
  postMessage(m:any){this.sent.push(m);}
  reply(data:any){this.onmessage!({data});}
}
it('talks to the worker by job id and drops late replies',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);vi.stubGlobal('location',{origin:'https://page',href:'https://page/'});
  const ctl=new AbortController(),w=new BrowserWorker(undefined,true,{fetchInit:{credentials:'include',headers:new Headers({'X-A':'1'}),signal:ctl.signal},allowOrigins:['https://d']});
  const t=tr({url:'https://d/reads.bam'}),o=w.open(t),fw=FakeWorker.made[0];
  expect(fw.sent[0]).toEqual({kind:'policy',policy:{fetchInit:{credentials:'include',headers:{'x-a':'1'}},allowOrigins:['https://d'],pageOrigin:'https://page'}});
  expect(fw.sent[1]).toMatchObject({kind:'open',track:{id:t.id,format:'bam'}});
  fw.reply({id:fw.sent[1].id,result:{contigs:['chr1']}});expect(await o).toEqual({contigs:['chr1']});
  const got:string[]=[],a=w.fetch(job(t.id,'chr1',0,10)).then(()=>got.push('old'),e=>got.push(isAbort(e)?'aborted':'error')),ida=fw.sent[2].id;
  const b=w.fetch(job(t.id,'chr1',5,15)),idb=fw.sent[4].id;
  expect(fw.sent[3]).toEqual({kind:'cancel',id:ida});expect(fw.sent[4]).toMatchObject({kind:'fetch',job:{track:t.id,start:5}});
  const d=w.detail(t.id,{start:1,end:2,key:'k'});expect(fw.sent[5]).toMatchObject({kind:'detail',track:t.id,item:{key:'k'}});
  fw.reply({id:idb,result:seqData('new')});fw.reply({id:ida,result:seqData('old')});fw.reply({id:999,result:1});
  expect(await b).toEqual(seqData('new'));await a;expect(got).toEqual(['aborted']);
  // A pan does not cancel an open detail request; a second detail request does.
  const d2=w.detail(t.id,{start:1,end:2,key:'k2'});await expect(d).rejects.toSatisfy(isAbort);
  fw.reply({id:fw.sent[fw.sent.length-1].id,error:{name:'BrowserTrackError',message:'m',code:'contig',fix:'f',trackId:t.id}});
  const e=await d2.catch(x=>x);expect(e).toBeInstanceOf(BrowserTrackError);expect(e).toMatchObject({code:'contig',fix:'f',trackId:t.id,message:'m'});
  const f1=w.fetch(job(t.id,'chr1',0,1));fw.reply({id:fw.sent[fw.sent.length-1].id,error:{name:'AbortError',message:'gone'}});await expect(f1).rejects.toSatisfy(isAbort);
  const f2=w.fetch(job(t.id,'chr1',0,1));fw.reply({id:fw.sent[fw.sent.length-1].id,error:{name:'TypeError',message:'boom'}});await expect(f2).rejects.toThrow('boom');
  const f3=w.fetch(job(t.id,'chr1',0,1)),f4=w.fetch(job('other','chr1',0,1));w.cancel(t.id);await expect(f3).rejects.toSatisfy(isAbort);
  w.close('other');await expect(f4).rejects.toSatisfy(isAbort);expect(fw.sent[fw.sent.length-1]).toEqual({kind:'close',track:'other'});
  const f5=w.fetch(job(t.id,'chr1',0,1));w.destroy();await expect(f5).rejects.toSatisfy(isAbort);expect(fw.terminate).toHaveBeenCalled();
});
it('posts track options to the worker without the data inputs',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
  const w=new BrowserWorker(),text='>a\nAC\n',t=tr({text,format:'fasta',index:new File(['a\t2\t3\t2\t3\n'],'a.fai'),gzi:new File([''],'a.gzi'),color:'#f00'});
  expect(t.options.text).toBe(text);
  const o=w.open(t),fw=FakeWorker.made[0],sent=fw.sent[1];
  expect(sent.track.options).toEqual({format:'fasta',color:'#f00'});expect(sent.track.data).toBe(t.data);expect(sent.track.index).toBe(t.index);expect(sent.track.gzi).toBe(t.gzi);
  fw.reply({id:sent.id,result:{contigs:['a']}});await o;
  const u=tr({url:'https://d/a.bam',index:'https://d/a.bam.bai',minMapq:5}),f=w.fetch(job(t.id,'a',0,2,{...t.options,...u.options,file:file('ref.2bit'),sortBy:'mapq'}));
  expect(fw.sent[2].job).toEqual({track:t.id,contig:'a',start:0,end:2,bpPerPx:1,options:{format:'fasta',color:'#f00',minMapq:5,sortBy:'mapq'}});
  // The caller's objects are left as they were.
  expect(t.options.text).toBe(text);
  w.destroy();await expect(f).rejects.toSatisfy(isAbort);
});
it('rejects every pending job when the worker fails to start',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
  const w=new BrowserWorker(),a=w.fetch(job('a','chr1',0,1)),b=w.detail('b',{start:0,end:1,key:''});FakeWorker.made[0].onerror!();
  await expect(a).rejects.toThrow(/worker could not start/);await expect(b).rejects.toThrow(/worker: false/);
  const c=w.fetch(job('a','chr1',0,1));expect(FakeWorker.made).toHaveLength(2);w.destroy();await expect(c).rejects.toSatisfy(isAbort);
  vi.stubGlobal('Worker',class{constructor(){throw new Error('csp');}});await expect(new BrowserWorker().fetch(job('a','chr1',0,1))).rejects.toThrow('csp');
  vi.stubGlobal('Worker',undefined);const m=new BrowserWorker(),t=local('ref.2bit');await m.open(t);expect(((await m.fetch(job(t.id,'chr1',0,4))) as SequenceData).seq).toHaveLength(4);m.destroy();
});
it('runs open, fetch, detail, cancel and close on the main thread with worker: false',async()=>{
  const w=new BrowserWorker(undefined,false),t=local('variants.vcf.gz','variants.vcf.gz.tbi');
  expect((await w.open(t)).contigs).toEqual(['1','2']);
  const v=await w.fetch(job(t.id,'1',0,1000)) as VariantData,r=v.records[0];
  expect((await w.detail(t.id,{start:r.start,end:r.end,key:variantKey(r)})).kind).toBe('variant');
  const p=w.fetch(job(t.id,'1',0,1000));w.cancel(t.id);await expect(p).rejects.toSatisfy(isAbort);
  w.close(t.id);await expect(w.fetch(job(t.id,'1',0,10))).rejects.toMatchObject({code:'format'});
  // Opening a track again drops its pending jobs.
  const o=w.open(t),q=w.open(t);await expect(o).rejects.toSatisfy(isAbort);await q;w.destroy();w.destroy();
});
it('spawns from a factory, a URL, an inlined blob or the sibling file',()=>{
  const made:any[]=[];
  vi.stubGlobal('Worker',class{constructor(u:any,o:any){made.push([String(u),o]);}});
  const f=new (globalThis.Worker as any)('f');expect(spawnBrowserWorker(()=>f)).toBe(f);
  spawnBrowserWorker('/w.js');spawnBrowserWorker(new URL('https://x/w.js'));expect(made.slice(1).map(m=>m[0])).toEqual(['/w.js','https://x/w.js']);expect(made[1][1]).toEqual({type:'module'});
  spawnBrowserWorker();expect(made[3][0]).toMatch(/browser-worker\.js$/);expect(made[3][1]).toEqual({type:'module'});
  const created:string[]=[];vi.stubGlobal('__MSA_BROWSER_WORKER__','self.onmessage=null');
  vi.spyOn(URL,'createObjectURL').mockImplementation(()=>{created.push('blob');return 'blob:b';});
  spawnBrowserWorker();spawnBrowserWorker();expect(created).toEqual(['blob']);expect(made[4][0]).toBe('blob:b');expect(made[4][1]).toBeUndefined();
});
it('the worker script answers open, fetch, detail, cancel and close',async()=>{
  const out:{m:any;t?:Transferable[]}[]=[],me:any={postMessage:(m:any,t?:Transferable[])=>out.push({m,t})};
  vi.stubGlobal('self',me);vi.resetModules();const fresh=await import('../src/browser/host');await import('../src/browser-worker.js');await import('../src/browser/browser-worker.js');
  const send=async(data:any)=>{await me.onmessage({data});return out[out.length-1];},t=local('reads.bam','reads.bam.bai');
  expect(await send({kind:'policy',policy:{}})).toBeUndefined();
  expect((await send({id:1,kind:'open',track:t})).m).toEqual({id:1,result:{contigs:['chr1','chr2'],lengths:[{name:'chr1',length:40000},{name:'chr2',length:12000}]}});
  const f=await send({id:2,kind:'fetch',job:job(t.id,'chr1',5000,6000)});expect(f.m.result.batch.n).toBe(133);expect(f.t).toContain(f.m.result.cov.depth.buffer);expect(f.t).toContain(f.m.result.layout.mm.read.buffer);
  const b=f.m.result.batch,d=await send({id:3,kind:'detail',track:t.id,item:{start:b.start[0],end:b.end[0],key:readKey(b,0)}});expect(d.m.result.kind).toBe('alignment');
  const p=me.onmessage({data:{id:4,kind:'fetch',job:job(t.id,'chr1',0,6000)}});await me.onmessage({data:{kind:'cancel',id:4}});await me.onmessage({data:{kind:'cancel',id:77}});await p;
  expect(out[out.length-1].m).toMatchObject({id:4,error:{name:'AbortError'}});
  expect((await send({id:5,kind:'fetch',job:job('nope','chr1',0,1)})).m).toMatchObject({id:5,error:{name:'BrowserTrackError',code:'format',trackId:'nope'}});expect(out[out.length-1].m.error.fix).toBeTruthy();
  expect((await send({id:6,kind:'nope'})).m).toEqual({id:6,error:{name:'Error',message:'Unknown worker request.'}});
  expect((await send({id:8,kind:'open',track:{id:'x',format:'bam',data:new Uint8Array(4),index:{}}})).m.error).toMatchObject({name:'BrowserTrackError',code:'format',trackId:'x'});
  // Only a BrowserTrackError crosses with code and fix; another error that carries a string code crosses as a plain error.
  vi.spyOn(fresh.TrackHost.prototype,'open').mockRejectedValueOnce(Object.assign(new Error('plain'),{code:'too-large',fix:'f'}));
  expect((await send({id:9,kind:'open',track:t})).m).toEqual({id:9,error:{name:'Error',message:'plain'}});
  vi.spyOn(fresh.TrackHost.prototype,'open').mockRejectedValueOnce('text');
  expect((await send({id:10,kind:'open',track:t})).m).toEqual({id:10,error:{name:'Error',message:'text'}});
  await me.onmessage({data:{kind:'close',track:t.id}});expect((await send({id:7,kind:'fetch',job:job(t.id,'chr1',0,1)})).m.error.code).toBe('format');
});
