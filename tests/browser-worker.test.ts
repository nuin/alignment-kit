import {describe,it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {deflateRawSync,gzipSync} from 'node:zlib';
import {budget,PLAIN_CAP,REFS} from '../src/formats/limits';
import {TrackHost} from '../src/browser/host';
import {padWindow,needsFetch,transferList,featureKey,variantKey,readKey,READS_MAX,type FetchJob} from '../src/browser/host-util';
import {IndexedFasta} from '../src/formats/fasta';
import {BrowserWorker,spawnBrowserWorker} from '../src/browser/worker-client';
import {resolveTrack} from '../src/browser/config';
import {Assembly,sequenceTrack} from '../src/browser/assembly';
import {BrowserTrackError,isAbort} from '../src/formats/errors';
import type {TrackConfig} from '../src/browser/types';
import type {AlignmentData,FeatureData,SequenceData,SignalData,TrackData,VariantData} from '../src/browser/data/types';
import {GffReader,type Feature} from '../src/formats/gff';
import {BamFile,type ReadBatch} from '../src/formats/bam';
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),file=(n:string)=>new File([raw(n)],n);
const tr=(c:TrackConfig)=>resolveTrack(c);
const local=(n:string,index?:string,more:TrackConfig={})=>tr({file:file(n),...(index?{index:file(index)}:{}),...more});
const job=(track:string,contig:string,start:number,end:number,options:TrackConfig={},bpPerPx=1):FetchJob=>({track,contig,start,end,bpPerPx,options});
const sig=()=>new AbortController().signal;
const defer=<T>()=>{let ok!:(v:T)=>void,no!:(e:unknown)=>void;const p=new Promise<T>((a,b)=>{ok=a;no=b;});return {p,ok,no};};
const tick=()=>new Promise(r=>setTimeout(r,0));
/** A batch of reads [start, length] with one M operation each, named r0, r1, ... and without SEQ. */
const reads=(rs:[number,number][]):ReadBatch=>{const n=rs.length,u=(k:number)=>Uint32Array.from({length:n+1},(_,i)=>i*k),nm=rs.map((_,i)=>'r'+i);return {n,start:Int32Array.from(rs,r=>r[0]),end:Int32Array.from(rs,r=>r[0]+r[1]),flag:new Uint16Array(n),mapq:new Uint8Array(n).fill(60),cigarOff:u(1),cigar:Uint32Array.from(rs,r=>r[1]<<4),seqOff:new Uint32Array(n+1),seq:new Uint8Array(0),qual:new Uint8Array(0),nameOff:Uint32Array.from({length:n+1},(_,i)=>nm.slice(0,i).join('').length),names:new TextEncoder().encode(nm.join('')),mateRef:new Int32Array(n).fill(-1),matePos:new Int32Array(n).fill(-1),tlen:new Int32Array(n),tagOff:new Uint32Array(n+1),tags:new Uint8Array(0),truncated:false};};
/** A BAM of reads [reference index, start, CIGAR as length<<4|op], without SEQ, named q0, q1, ... in the order given, and a BAI whose one chunk covers every record. */
const mkBam=(refs:[string,number][],rs:[number,number,number[]][])=>{
  const te=new TextEncoder(),cat=(...p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let i=0;for(const x of p){o.set(x,i);i+=x.length;}return o;};
  const i32=(...v:number[])=>new Uint8Array(new Int32Array(v).buffer),u32=(...v:number[])=>new Uint8Array(new Uint32Array(v).buffer),u16=(...v:number[])=>new Uint8Array(new Uint16Array(v).buffer);
  const bgzf=(d:Uint8Array)=>{const o:Uint8Array[]=[];for(let p=0;p<d.length||!p;p+=65280){const s=d.subarray(p,p+65280),c=new Uint8Array(deflateRawSync(s)),z=c.length+25;o.push(cat(Uint8Array.from([0x1f,0x8b,8,4,0,0,0,0,0,0xff,6,0,66,67,2,0,z&255,z>>8]),c,u32(0,s.length)));if(!d.length)break;}return cat(...o);};
  const rec=([r,pos,cg]:[number,number,number[]],k:number)=>{const nm=te.encode(`q${k}\0`),b=cat(i32(r,pos),Uint8Array.from([nm.length,60]),u16(4680,cg.length,0),u32(0),i32(-1,-1,0),nm,u32(...cg));return cat(i32(b.length),b);};
  const h=bgzf(cat(te.encode('BAM\x01'),i32(0,refs.length),...refs.map(([n,l])=>cat(i32(n.length+1),te.encode(n+'\0'),i32(l))))),body=bgzf(cat(...rs.map(rec))),vo=(n:number)=>u32(n*65536%2**32,Math.floor(n*65536/2**32));
  const one=cat(i32(1),u32(0),i32(1),vo(h.length),vo(h.length+body.length),i32(0));
  return {bam:cat(h,body,bgzf(new Uint8Array(0))),bai:cat(te.encode('BAI\x01'),i32(refs.length),...refs.map(()=>one))};
};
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
  const w=new BrowserWorker(undefined,false);await (w as any).mkHost();const a=w.fetch(job('t','chr1',0,10));await tick();const b=w.fetch(job('t','chr1',5,15));
  await expect(a).rejects.toSatisfy(isAbort);
  expect(signals.map(s=>s.aborted)).toEqual([true,false]);
  d[1].ok(seqData('B'));expect(await b).toEqual(seqData('B'));w.destroy();
});
it('an older result never resolves after a newer one',async()=>{
  const d=[defer<TrackData>(),defer<TrackData>()];let n=0;
  vi.spyOn(TrackHost.prototype,'fetch').mockImplementation(()=>d[n++].p);
  const w=new BrowserWorker(undefined,false),got:string[]=[];await (w as any).mkHost();
  const a=w.fetch(job('t','chr1',0,10)).then(r=>got.push((r as SequenceData).seq),()=>got.push('aborted'));await tick();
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
  const w=new BrowserWorker(undefined,false);await (w as any).mkHost();const a=w.fetch(job('t1','chr1',0,10)),b=w.fetch(job('t2','chr1',0,10));await tick();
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
  for(const a of [d.batch.start,d.batch.seq,d.batch.cigar,d.batch.tags,d.cov.depth,d.cov.counts,d.cov.ins,d.cov.del,d.cov.shared,d.cov.insAt,d.cov.insLen,d.layout.idx,d.layout.row,d.layout.mm.read,d.layout.ins.pos,d.layout.del.len,d.layout.clip.read])expect(list).toContain(a.buffer);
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
  expect(await h.open(local('reads.bam','reads.bam.csi'),{})).toEqual({contigs:['chr1','chr2'],lengths:len,index:'CSI'});
  expect(await h.open(local('ref.2bit'),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect(await h.open(local('ref.fa.gz','ref.fa.gz.fai',{gzi:file('ref.fa.gz.gzi')}),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect(await h.open(local('signal.bw'),{})).toEqual({contigs:['chr1','chr2'],lengths:len});
  expect((await h.open(local('extra.bb'),{})).contigs).toEqual(['chr1','chr2']);
  expect(await h.open(local('variants.vcf.gz','variants.vcf.gz.tbi'),{})).toEqual({contigs:['1','2'],lengths:[{name:'1',length:40000},{name:'2',length:12000}],index:'tabix',samples:[]});
  expect(await h.open(local('genes.gff3.gz','genes.gff3.gz.tbi'),{})).toEqual({contigs:['chr1','chr2'],index:'tabix'});
  expect(await h.open(local('genes.gtf'),{})).toEqual({contigs:['chr1','chr2']});
  expect(await h.open(local('bed3.bed.gz','bed3.bed.gz.tbi'),{})).toEqual({contigs:['chr1','chr2'],index:'tabix'});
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
it('lays out reads against the assembly reference track, through its alias rows',async()=>{
  const h=new TrackHost(),bam=local('reads.bam','reads.bam.bai'),mm=async(c='chr1',s=5000,e=6000)=>((await h.fetch(job(bam.id,c,s,e),sig())) as AlignmentData).layout.mm.read.length;await h.open(bam,{});
  const no=await h.fetch(job(bam.id,'chr1',5000,6000),sig()) as AlignmentData;expect(no.layout.mm.read).toHaveLength(0);expect(no.cov.shared.some(x=>x&15)).toBe(false);expect(no.noRef).toBe(true);
  // An open FASTA gives no reference until the assembly names it.
  const fa=local('ref.fa','ref.fa.fai');await h.open(fa,{});expect(await mm()).toBe(0);
  h.assembly({ref:fa.id});
  const d=await h.fetch(job(bam.id,'chr1',5000,6000),sig()) as AlignmentData,base=d.layout.mm.read.length;
  expect(base).toBeGreaterThan(0);expect(d.layout.idx.length).toBe(133);expect(d.layout.rows).toBeGreaterThan(1);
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
  const pre=tr({text:'>1\n'+'ACGT'.repeat(2000)+'\n',format:'fasta',index:new File(['1\t8000\t3\t8000\t8001\n'],'x.fai')});await h.open(pre,{});h.assembly({ref:pre.id});
  expect(await mm()).toBeGreaterThan(base);expect(await mm('chr2',0,500)).toBe(0);
  // Names the chr prefix rule does not join match through the alias rows.
  const chr1=readFileSync(dir+'ref.fa','utf8').split('>')[1].split('\n').slice(1).join(''),hd='>NC_000001.11\n';
  const nc=tr({text:hd+chr1+'\n',format:'fasta',index:new File([`NC_000001.11\t${chr1.length}\t${hd.length}\t${chr1.length}\t${chr1.length+1}\n`],'nc.fai')});await h.open(nc,{});
  h.assembly({ref:nc.id});expect(await mm()).toBe(0);
  h.assembly({ref:nc.id,aliases:[['chr1','NC_000001.11'],['chr2','NC_000002.12']]});expect(await mm()).toBe(base);
  // A reference that is not a sequence, not open, failed or closed gives none.
  for(const ref of [bam.id,'gone',undefined]){h.assembly({ref});expect(await mm()).toBe(0);}
  const broken=tr({text:'>a\nAC\n',format:'fasta',id:'broken'});await h.open(broken,{}).catch(()=>{});h.assembly({ref:'broken'});expect(await mm()).toBe(0);
  // A reference read that fails gives none; the reads still lay out.
  h.assembly({ref:nc.id,aliases:[['chr1','NC_000001.11']]});const bad=vi.spyOn(IndexedFasta.prototype,'seq').mockRejectedValueOnce(new BrowserTrackError('http','gone','f'));
  expect(await mm()).toBe(0);expect(bad).toHaveBeenCalledTimes(1);expect(await mm()).toBe(base);
  h.close(nc.id);expect(await mm()).toBe(0);
});
it('resolves the reference name through a 200,000-name alias row in well under a second per fetch',async()=>{
  const h=new TrackHost(),bam=local('reads.bam','reads.bam.bai'),fa=local('ref.fa','ref.fa.fai'),mm=async()=>((await h.fetch(job(bam.id,'chr1',5000,6000),sig())) as AlignmentData).layout.mm.read.length;
  await h.open(bam,{});await h.open(fa,{});h.assembly({ref:fa.id});const base=await mm();expect(base).toBeGreaterThan(0);
  // 2,000 reference contigs; the last holds chr1 under its RefSeq name.
  const chr1=readFileSync(dir+'ref.fa','utf8').split('>')[1].split('\n').slice(1).join('');let fa2='',fai='';
  for(let i=0;i<2000;i++){const n=i<1999?`s${i}`:'NC_000001.11',q=i<1999?'ACGTACGTAC':chr1,hd=`>${n}\n`;fai+=`${n}\t${q.length}\t${fa2.length+hd.length}\t${q.length}\t${q.length+1}\n`;fa2+=hd+q+'\n';}
  const ref=tr({text:fa2,format:'fasta',index:new File([fai],'x.fai')});await h.open(ref,{});
  const alts=Array.from({length:199998},(_,i)=>`alt${i}`),timed=async(want:number)=>{for(let k=0;k<2;k++){const t0=performance.now();expect(await mm()).toBe(want);expect(performance.now()-t0).toBeLessThan(1000);}};
  h.assembly({ref:ref.id,aliases:[['chr1',...alts,'NC_000001.11']]});await timed(base);
  // A row that matches no reference contig costs the same.
  h.assembly({ref:ref.id,aliases:[['chr1',...alts,'x']]});await timed(0);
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
  expect(e.code).toBe('no-index');expect(e.message).toBe('Tried lone.bam.bai, lone.bai and lone.bam.csi.');expect(e.fix).toBe("Create one next to the file:\nsamtools index 'lone.bam'");expect(e.message+e.fix).not.toContain('secret');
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
  FakeWorker.made=[];const w2=new BrowserWorker(),m=tr({sources:[{text:'chr1\t0\t1\t1\n',format:'bedgraph'},{text:'chr1\t0\t1\t2\n',format:'bedgraph'}],color:'#0f0'}),o2=w2.open(m),s2=FakeWorker.made[0].sent[1];
  expect(s2.track.options).toEqual({color:'#0f0'});expect(s2.track.sources).toHaveLength(2);expect(s2.track.sources[1].data).toBe(m.sources![1].data);
  FakeWorker.made[0].reply({id:s2.id,result:{contigs:['chr1']}});await o2;w2.destroy();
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
  const created:string[]=[];vi.stubGlobal('__MSA_BROWSER_WORKER__','self.onmessage=null');vi.stubGlobal('__AK_CRAM__',()=>({}));vi.stubGlobal('__AK_HIC__',()=>({}));
  vi.spyOn(URL,'createObjectURL').mockImplementation(()=>{created.push('blob');return 'blob:b';});
  spawnBrowserWorker();spawnBrowserWorker();expect(created).toEqual(['blob']);expect(made[4][0]).toBe('blob:b');expect(made[4][1]).toBeUndefined();
});
it('names the index type from the index bytes, never from the file name',async()=>{
  const h=new TrackHost(),as=(n:string,from:string)=>new File([raw(from)],n);
  expect((await h.open(tr({file:file('reads.bam'),index:as('x.csi','reads.bam.bai')}),{})).index).toBe('BAI');
  expect((await h.open(tr({file:file('reads.bam'),index:as('x.bai','reads.bam.csi')}),{})).index).toBe('CSI');
  expect((await h.open(tr({file:file('genes.gff3.gz'),index:as('x.csi','genes.gff3.gz.tbi')}),{})).index).toBe('tabix');
  // No index, no type: a whole text file and a BigWig carry none.
  expect((await h.open(tr({file:file('genes.gff3')}),{})).index).toBeUndefined();expect((await h.open(local('signal.bw'),{})).index).toBeUndefined();
  // A BAI that cannot be read is no type, and the open still fails with its own error.
  await expect(h.open(tr({file:file('reads.bam'),index:as('x.bai','chrom.sizes')}),{})).rejects.toBeDefined();
});

it('the worker script answers open, fetch, detail, cancel and close',async()=>{
  const out:{m:any;t?:Transferable[]}[]=[],me:any={postMessage:(m:any,t?:Transferable[])=>out.push({m,t})};
  vi.stubGlobal('self',me);vi.resetModules();const fresh=await import('../src/browser/host');await import('../src/browser-worker.js');await import('../src/browser/browser-worker.js');
  const send=async(data:any)=>{await me.onmessage({data});return out[out.length-1];},t=local('reads.bam','reads.bam.bai');
  expect(await send({kind:'policy',policy:{}})).toBeUndefined();
  expect((await send({id:1,kind:'open',track:t})).m).toEqual({id:1,result:{contigs:['chr1','chr2'],lengths:[{name:'chr1',length:40000},{name:'chr2',length:12000}],index:'BAI'}});
  const f=await send({id:2,kind:'fetch',job:job(t.id,'chr1',5000,6000)});expect(f.m.result.batch.n).toBe(133);expect(f.t).toContain(f.m.result.cov.depth.buffer);expect(f.t).toContain(f.m.result.layout.mm.read.buffer);
  const b=f.m.result.batch,d=await send({id:3,kind:'detail',track:t.id,item:{start:b.start[0],end:b.end[0],key:readKey(b,0)}});expect(d.m.result.kind).toBe('alignment');
  expect(f.m.result.layout.mm.read).toHaveLength(0);
  const fa=local('ref.fa','ref.fa.fai');await send({id:11,kind:'open',track:fa});const n=out.length;await me.onmessage({data:{kind:'assembly',assembly:{ref:fa.id}}});expect(out).toHaveLength(n);
  expect((await send({id:12,kind:'fetch',job:job(t.id,'chr1',5000,6000)})).m.result.layout.mm.read.length).toBeGreaterThan(0);
  // A job's share crosses to the host, which splits the alignment budget by it.
  const seen:number[]=[],BF=(await import('../src/formats/bam')).BamFile,rr=BF.prototype.read,rs=vi.spyOn(BF.prototype,'read').mockImplementation(function(this:BamFile,c,s,e,o={}){if(o.budget)seen.push(o.budget.records);return rr.call(this,c,s,e,o);});
  expect((await send({id:13,kind:'fetch',job:{...job(t.id,'chr1',5000,6000),share:4}})).m.result.batch.n).toBe(133);expect(seen[0]).toBe(250000);rs.mockRestore();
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
it('sends density without records above 5,000 items, and a VCF track asked for density gets it below',async()=>{
  const h=new TrackHost(),n=5001,bed=tr({text:Array.from({length:n},(_,i)=>`chr1\t${i}\t${i+10}\tf${i}`).join('\n')+'\n',format:'bed'});
  const vcf=tr({text:'##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n'+Array.from({length:n},(_,i)=>`1\t${i+1}\t.\tA\tC\t.\t.\t.`).join('\n')+'\n',format:'vcf'});
  for(const t of [bed,vcf])await h.open(t,{});
  const f=await h.fetch(job(bed.id,'chr1',0,6000,{},100),sig()) as FeatureData;
  expect(f.mode).toBe('density');expect(f.features).toHaveLength(0);expect(f.rows).toHaveLength(0);expect(f.density).toHaveLength(60);expect(f.density![0]).toBe(100);expect(f.density![1]).toBe(109);
  const v=await h.fetch(job(vcf.id,'1',0,6000,{},100),sig()) as VariantData;
  expect(v.records).toHaveLength(0);expect(v.at.start).toHaveLength(n);expect(v.density).toHaveLength(60);expect(v.density![0]).toBe(100);
  // 5,000 items still carry their records.
  const few=await h.fetch(job(bed.id,'chr1',0,5000,{},100),sig()) as FeatureData;expect(few.features).toHaveLength(5000);expect(few.mode).toBe('expanded');
  const vd=local('variants.vcf.gz','variants.vcf.gz.tbi');await h.open(vd,{});
  const d=await h.fetch(job(vd.id,'1',0,1000,{mode:'density'},100),sig()) as VariantData;expect(d.records).toHaveLength(4);expect(Array.from(d.density!)).toEqual([0,0,1,2,0,0,0,0,0,1]);
});
it('works in whole bases when a window has fractional edges',async()=>{
  expect(padWindow(15.5,25.5,40000)).toEqual([4,37]);expect(padWindow(0.2,0.7,0)).toEqual([0,2]);expect(padWindow(39999.5,40000,40000)).toEqual([39998,40000]);
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai'),bw=local('signal.bw');await h.open(t,{});await h.open(bw,{});
  vi.spyOn(BamFile.prototype,'read').mockResolvedValue(reads([[10,20],[18,10]]));
  const d=await h.fetch({...job(t.id,'chr1',15.5,25.5,{sortBy:'strand'}),center:20.5},sig()) as AlignmentData;
  expect([d.start,d.end,d.cov.start]).toEqual([15,26,15]);expect(Array.from(d.cov.depth)).toEqual([1,1,1,2,2,2,2,2,2,2,2]);expect(d.layout.rows).toBe(2);
  const w=await h.fetch(job(bw.id,'chr1',0.5,299.5,{},100),sig()) as SignalData;expect([w.start,w.end,w.values.length]).toEqual([0,300,3]);
});
const ampDepth=()=>readFileSync(dir+'expected/depth.amp.txt','utf8').split('\n').filter(Boolean).map(l=>+l.split('\t')[2]);
it('keeps depth.amp.txt parity while reads are downsampled, and returns only the reads of the window',async()=>{
  const h=new TrackHost(),t=local('amp.bam','amp.bam.bai');await h.open(t,{});
  const d=await h.fetch(job(t.id,'chr1',10000,12000),sig()) as AlignmentData,b=d.batch;
  expect(Array.from(d.cov.depth)).toEqual(ampDepth());
  expect(b.n).toBeGreaterThan(10000);expect(d.layout.idx.length).toBeLessThan(b.n/2);
  for(let i=0;i<b.n;i++)expect(b.end[i]>10000&&b.start[i]<12000).toBe(true);
  // A window that cuts the amplicon: every read in the batch overlaps it, and depth still matches.
  const e=await h.fetch(job(t.id,'chr1',10437,10611),sig()) as AlignmentData;
  expect(Array.from(e.cov.depth)).toEqual(ampDepth().slice(437,611));
  expect(Array.from(e.batch.start).every((s,i)=>s<10611&&e.batch.end[i]>10437)).toBe(true);
  expect(Math.max(...e.layout.idx)).toBeLessThan(e.batch.n);expect(e.layout.idx.length).toBeLessThan(e.batch.n);
});
it('two overlapping windows keep the same reads where they overlap',async()=>{
  const kept=(d:AlignmentData,lo:number,hi:number)=>Array.from(d.layout.idx).filter(i=>d.batch.end[i]>lo&&d.batch.start[i]<hi).map(i=>readKey(d.batch,i)+':'+d.batch.start[i]).sort();
  const t=local('amp.bam','amp.bam.bai');
  // Fresh hosts know no read length yet; one host has seen the reads before the second window.
  const one=async(a:number,z:number)=>{const h=new TrackHost();await h.open(t,{});return await h.fetch(job(t.id,'chr1',a,z),sig()) as AlignmentData;};
  for(const [a0,a1,b0,b1] of [[10437,10611,10523,10702],[10251,10399,10333,10480],[11902,12077,11950,12113]]){
    const x=await one(a0,a1),y=await one(b0,b1),kx=kept(x,b0,a1);
    expect(kx.length).toBeGreaterThan(0);expect(kept(y,b0,a1)).toEqual(kx);
    const h=new TrackHost();await h.open(t,{});await h.fetch(job(t.id,'chr1',a0,a1),sig());
    expect(kept(await h.fetch(job(t.id,'chr1',b0,b1),sig()) as AlignmentData,b0,a1)).toEqual(kx);
  }
});
it('reads whole 100 bp buckets left of the window, so a deep window keeps its reads after a spliced read on another contig',async()=>{
  // chrM: two 100M reads at every position from 10000 to 15199, so each bucket holds 200 reads. chr1: one 50M150000N50M read.
  const rs:[number,number,number[]][]=[];for(let p=10000;p<15200;p++)rs.push([0,p,[100<<4]],[0,p,[100<<4]]);rs.push([1,100,[50<<4,150000<<4|3,50<<4]]);
  const {bam,bai}=mkBam([['chrM',16569],['chr1',300000]],rs),t=tr({file:new File([bam],'deep.bam'),index:new File([bai],'deep.bam.bai')});
  const real=BamFile.prototype.read,seen:[string,number,number][]=[],keys=(d:AlignmentData)=>Array.from(d.layout.idx,i=>readKey(d.batch,i)).sort();
  // A cap of 3,000 records per query budget stands in for the real 1,000,000.
  vi.spyOn(BamFile.prototype,'read').mockImplementation(function(this:BamFile,c,s,e,o={}){if(e>s)seen.push([c,s,e]);if(o.budget)o.budget.records=Math.min(o.budget.records,3000);return real.call(this,c,s,e,o);});
  const fresh=new TrackHost();await fresh.open(t,{});const x=await fresh.fetch(job(t.id,'chrM',15000,15100),sig()) as AlignmentData;
  const h=new TrackHost();await h.open(t,{});expect(((await h.fetch(job(t.id,'chr1',150000,150100),sig())) as AlignmentData).batch.n).toBe(1);seen.length=0;
  const y=await h.fetch(job(t.id,'chrM',15000,15100),sig()) as AlignmentData;
  expect(y.truncated).toBe(false);expect(y.cov.depth[50]).toBe(200);expect(Array.from(y.cov.depth)).toEqual(Array.from(x.cov.depth));
  expect(y.layout.idx.length).toBeLessThan(y.batch.n);expect(keys(y)).toEqual(keys(x));
  expect(seen).toEqual([['chrM',15000,15100],['chrM',14900,15000]]);
});
it('reads at most 16 buckets left of the window, nearest first, and stops at a bucket its budget cuts short',async()=>{
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai');await h.open(t,{});
  // Buckets 30 to 49 each hold one read that reaches the window [5000,5100) and one that ends before it.
  const all:[number,number][]=[];for(let k=30;k<50;k++)all.push([k*100,5050-k*100],[k*100+1,50]);
  const seen:number[]=[];let cut=-1;
  vi.spyOn(BamFile.prototype,'read').mockImplementation(async(_c,s,e)=>{seen.push(s);const b=reads(all.filter(r=>r[0]<e&&r[0]+r[1]>s));b.truncated=s===cut;return b;});
  const d=await h.fetch(job(t.id,'chr1',5000,5100),sig()) as AlignmentData;
  expect(seen).toEqual([5000,...Array.from({length:16},(_,k)=>4900-k*100)]);expect(d.batch.n).toBe(20);expect(d.truncated).toBe(false);
  seen.length=0;cut=4000;expect(((await h.fetch(job(t.id,'chr1',5000,5100),sig())) as AlignmentData).batch.n).toBe(20);
  expect(seen).toEqual([5000,4900,4800,4700,4600,4500,4400,4300,4200,4100,4000]);
});
it('caps alignment fetches at 1 Mb whatever visibilityWindow says, and reports the zoom-in state above it',async()=>{
  expect(READS_MAX).toBe(1_000_000);
  // Padding shrinks to keep a capped window inside the cap; a view wider than the cap gets none.
  expect(padWindow(1e6,1.4e6,5e6,READS_MAX)).toEqual([7e5,1.7e6]);expect(padWindow(1e6,2.5e6,5e6,READS_MAX)).toEqual([1e6,2.5e6]);expect(padWindow(2000,3000,40000,READS_MAX)).toEqual([1000,4000]);
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai',{visibilityWindow:5e6}),fa=local('ref.fa','ref.fa.fai');await h.open(t,{});await h.open(fa,{});h.assembly({ref:fa.id});
  const rd=vi.spyOn(BamFile.prototype,'read'),seq=vi.spyOn(IndexedFasta.prototype,'seq');
  const z=await h.fetch(job(t.id,'chr1',0,READS_MAX+1),sig()) as AlignmentData;
  expect(z.zoom).toBe(true);expect([z.start,z.end,z.truncated]).toEqual([0,READS_MAX+1,false]);expect(z.batch.n).toBe(0);expect(z.cov.depth).toHaveLength(0);expect(z.layout.idx).toHaveLength(0);
  expect(rd).not.toHaveBeenCalled();expect(seq).not.toHaveBeenCalled();
  const ok=await h.fetch(job(t.id,'chr1',0,READS_MAX),sig()) as AlignmentData;expect(ok.zoom).toBeUndefined();expect(ok.cov.depth).toHaveLength(READS_MAX);expect(ok.batch.n).toBeGreaterThan(0);
});
it('sends the assembly to the worker after the policy, and again to a worker that starts later',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
  const w=new BrowserWorker(),al=[['chr1','1']];w.assembly({ref:'seq',aliases:al});al[0].push('x');
  const o=w.open(tr({url:'https://d/r.2bit'})),fw=FakeWorker.made[0];
  expect(fw.sent.slice(0,2)).toEqual([{kind:'policy',policy:{}},{kind:'assembly',assembly:{ref:'seq',aliases:[['chr1','1']]}}]);expect(fw.sent[2].kind).toBe('open');
  w.assembly({});expect(fw.sent[fw.sent.length-1]).toEqual({kind:'assembly',assembly:{aliases:[]}});
  fw.onerror!();await expect(o).rejects.toThrow(/could not start/);
  const f=w.fetch(job('t','chr1',0,1));expect(FakeWorker.made[1].sent.slice(0,2)).toEqual([{kind:'policy',policy:{}},{kind:'assembly',assembly:{aliases:[]}}]);
  w.destroy();await expect(f).rejects.toSatisfy(isAbort);
});
it('opens the assembly sequence once through the host on a host without Range support, and gives the main thread its contigs',async()=>{
  const calls=stubFetch({'https://x/ref.2bit':'ref.2bit','https://x/reads.bam':'reads.bam','https://x/reads.bam.bai':'reads.bam.bai'},true);
  const w=new BrowserWorker(undefined,false),st=sequenceTrack('https://x/ref.2bit'),info=await w.open(st);
  const a=await Assembly.load({sequence:'https://x/ref.2bit',aliases:{chr1:['NC_000001.11']}},[],{sequence:{contigs:async()=>info.lengths??[]}});
  expect(a.contigs).toEqual([{name:'chr1',length:40000},{name:'chr2',length:12000}]);expect(a.aliases).toEqual([['chr1','NC_000001.11']]);
  w.assembly({ref:st.id,aliases:a.aliases});
  const bam=tr({url:'https://x/reads.bam'});await w.open(bam);
  expect(((await w.fetch(job(bam.id,'chr1',5000,6000))) as AlignmentData).layout.mm.read.length).toBeGreaterThan(0);
  expect(calls.filter(u=>u==='https://x/ref.2bit')).toHaveLength(1);w.destroy();
  // A reference named before the main-thread host starts applies too.
  const v=new BrowserWorker(undefined,false),fa=local('ref.fa','ref.fa.fai'),b2=local('reads.bam','reads.bam.bai');v.assembly({ref:fa.id});await v.open(fa);await v.open(b2);
  expect(((await v.fetch(job(b2.id,'chr1',5000,6000))) as AlignmentData).layout.mm.read.length).toBeGreaterThan(0);v.destroy();
  expect(()=>sequenceTrack({url:'https://x/a.bam',id:'s'})).toThrow(expect.objectContaining({code:'format',trackId:'s'}));
  expect(sequenceTrack(new File([raw('ref.fa')],'ref.fa')).format).toBe('fasta');
});
it('reads gzip assembly tables and caps their size and rows',async()=>{
  const te=new TextEncoder(),many=Array.from({length:REFS+3},(_,i)=>`c${i}\t${i+1}`).join('\n');
  stubFetch({'https://h/s.gz':new Uint8Array(gzipSync('chr1\t100\nchr2\t50\n')),'https://h/a.gz':new Uint8Array(gzipSync('chr1\tone\n')),'https://h/many.txt':te.encode(many),'https://h/bomb.gz':new Uint8Array(gzipSync(new Uint8Array(PLAIN_CAP+1))),'https://h/bad.gz':new Uint8Array([0x1f,0x8b,8,0,0,0,0,0,0,3,1,2,3,4,5,6,7,8,9])});
  const a=await Assembly.load({chromSizes:'https://h/s.gz',aliases:'https://h/a.gz'},[]);
  expect(a.contigs).toEqual([{name:'chr1',length:100},{name:'chr2',length:50}]);expect(a.canonical('one')).toBe('chr1');
  const m=await Assembly.load({chromSizes:'https://h/many.txt'},[]);expect(m.contigs).toHaveLength(REFS);expect(m.contigs[REFS-1]).toEqual({name:`c${REFS-1}`,length:REFS});
  await expect(Assembly.load({chromSizes:'https://h/bomb.gz'},[])).rejects.toMatchObject({code:'too-large',message:expect.stringContaining('bomb.gz')});
  await expect(Assembly.load({chromSizes:'https://h/s.gz',aliases:'https://h/bad.gz'},[])).rejects.toMatchObject({code:'format'});
  vi.stubGlobal('fetch',async(_u:string,i?:RequestInit)=>{const m=/bytes=(\d+)-/.exec(new Headers(i?.headers).get('Range')!)!;return new Response(new Uint8Array(8),{status:206,headers:{'content-range':`bytes ${m[1]}-${+m[1]+7}/${PLAIN_CAP+1}`}});});
  await expect(Assembly.load({chromSizes:'https://h/big.txt'},[])).rejects.toMatchObject({code:'too-large'});
});
it('keeps the http error of a failed page of an assembly table',async()=>{
  const body=new TextEncoder().encode(Array.from({length:20000},(_,i)=>`chr${i}\t${i+1}`).join('\n')+'\n');
  vi.stubGlobal('fetch',async(_u:string,i?:RequestInit)=>{const m=/bytes=(\d+)-(\d+)/.exec(new Headers(i?.headers).get('Range')??'');if(!m)return new Response(body,{status:200});if(+m[1]>0)return new Response('denied',{status:403});return new Response(body.slice(+m[1],+m[2]+1),{status:206,headers:{'content-range':`bytes ${m[1]}-${Math.min(+m[2],body.length-1)}/${body.length}`}});});
  await expect(Assembly.load({chromSizes:'https://h/s.txt'},[])).rejects.toMatchObject({code:'http',message:expect.stringContaining('403')});
});
it('rejects a gzip assembly table of 100,000 empty BGZF blocks at once',async()=>{
  const eof=Uint8Array.from([0x1f,0x8b,8,4,0,0,0,0,0,0xff,6,0,66,67,2,0,27,0,3,0,0,0,0,0,0,0,0,0]),many=new Uint8Array(28e5);for(let i=0;i<1e5;i++)many.set(eof,i*28);
  stubFetch({'https://h/empty.gz':many});const t0=performance.now();
  await expect(Assembly.load({chromSizes:'https://h/empty.gz'},[])).rejects.toMatchObject({code:'too-large'});expect(performance.now()-t0).toBeLessThan(2000);
});
it('a fetch reports the bytes read against the bytes its index chunks span',async()=>{
  const h=new TrackHost(),run=async(t:ReturnType<typeof tr>,j:FetchJob)=>{await h.open(t,{});const p:[number,number][]=[];const d=await h.fetch(j,sig(),(r,n)=>p.push([r,n]));return {p,d};};
  for(const [t,j] of [[local('reads.bam','reads.bam.bai'),['chr1',0,40000]],[local('signal.bw'),['chr1',0,40000]],[local('extra.bb'),['chr1',0,40000]],[local('ref.2bit'),['chr1',100,5000]],[local('ref.fa','ref.fa.fai'),['chr1',100,5000]],[local('genes.gff3.gz','genes.gff3.gz.tbi'),['chr1',0,40000]]] as [ReturnType<typeof tr>,[string,number,number]][]){
    const {p}=await run(t,job(t.id,...j));expect(p.length,t.name).toBeGreaterThan(0);
    for(let i=0;i<p.length;i++){expect(p[i][0]).toBeLessThanOrEqual(p[i][1]||Infinity);if(i)expect(p[i][0]).toBeGreaterThanOrEqual(p[i-1][0]);}
  }
  const bam=local('reads.bam','reads.bam.bai'),a=await run(bam,job(bam.id,'chr1',0,40000)),last=a.p[a.p.length-1];
  expect(last[1]).toBeGreaterThan(100000);expect(last[0]).toBe(last[1]);expect(a.p.some(([r,n])=>r>0&&r<n)).toBe(true);
  // A warm window counts cache hits, so it reaches the same total.
  const b=await run(bam,job(bam.id,'chr1',0,40000));expect(b.p[b.p.length-1]).toEqual(last);
  // A text file without an index loads whole during open: the total is the file size. A fetch after it reports the file as read.
  const bed=local('bed3.bed'),size=raw('bed3.bed').length,op:number[][]=[];await h.open(bed,{},(r,n)=>op.push([r,n]));expect(op).toEqual([[0,size],[size,size]]);
  const c:number[][]=[];await h.fetch(job(bed.id,'chr1',0,1000),sig(),(r,n)=>c.push([r,n]));expect(c.length).toBeGreaterThan(0);expect(c[c.length-1]).toEqual([size,size]);expect(c.every(([,n])=>n===size)).toBe(true);
  // A bgzip FASTA plans the compressed blocks of its window.
  const fz=local('ref.fa.gz','ref.fa.gz.fai',{gzi:file('ref.fa.gz.gzi')}),z=await run(fz,job(fz.id,'chr1',100,5000));expect(z.p.length).toBeGreaterThan(1);expect(z.p.every(([,n])=>n>0)).toBe(true);expect(z.p[z.p.length-1][0]).toBeGreaterThan(0);
  const o2:number[][]=[],w2=new BrowserWorker(undefined,false);await w2.open(local('bed3.bed'),(r,n)=>o2.push([r,n]));expect(o2[o2.length-1]).toEqual([size,size]);w2.destroy();
  const w=new BrowserWorker(undefined,false);await w.open(bam);const seen:number[][]=[];await w.fetch(job(bam.id,'chr1',0,40000),(r,n)=>seen.push([r,n]));expect(seen[seen.length-1]).toEqual(last);w.destroy();
});
it('a progress message reaches the callback and leaves the fetch pending',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
  const w=new BrowserWorker(),got:number[][]=[];let done=false;
  const p=w.fetch(job('t','chr1',0,10),(r,n)=>got.push([r,n])),fw=FakeWorker.made[0],m=fw.sent[fw.sent.length-1];p.then(()=>{done=true;});
  expect(m).toMatchObject({kind:'fetch',progress:true});
  fw.reply({id:m.id,kind:'progress',read:5,total:20});fw.reply({id:m.id,kind:'progress',read:20,total:20});fw.reply({id:999,kind:'progress',read:1,total:1});await tick();
  expect(got).toEqual([[5,20],[20,20]]);expect(done).toBe(false);
  fw.reply({id:m.id,result:seqData('x')});expect(await p).toEqual(seqData('x'));
  fw.reply({id:m.id,kind:'progress',read:1,total:1});expect(got).toHaveLength(2);
  const q=w.fetch(job('t','chr1',0,10));expect(fw.sent[fw.sent.length-1].progress).toBe(false);fw.reply({id:fw.sent[fw.sent.length-1].id,kind:'progress',read:1,total:1});fw.reply({id:fw.sent[fw.sent.length-1].id,result:seqData('y')});await q;w.destroy();
});
it('the worker script posts progress for a fetch that asks for it',async()=>{
  const out:any[]=[],me:any={postMessage:(m:any)=>out.push(m)};
  vi.stubGlobal('self',me);vi.resetModules();await import('../src/browser-worker.js');
  const t=local('reads.bam','reads.bam.bai');await me.onmessage({data:{kind:'policy',policy:{}}});await me.onmessage({data:{id:1,kind:'open',track:t}});
  await me.onmessage({data:{id:2,kind:'fetch',job:job(t.id,'chr1',0,40000),progress:true}});
  const pr=out.filter(m=>m.kind==='progress');expect(pr.length).toBeGreaterThan(1);expect(pr.length).toBeLessThan(120);expect(pr.every(m=>m.id===2)).toBe(true);
  const l=pr[pr.length-1];expect(l.read).toBe(l.total);expect(out[out.length-1]).toMatchObject({id:2});expect(out[out.length-1].result.batch.n).toBeGreaterThan(0);
  out.length=0;await me.onmessage({data:{id:3,kind:'fetch',job:job(t.id,'chr1',0,40000)}});expect(out.filter(m=>m.kind==='progress')).toHaveLength(0);
  // An open that asks for progress gets the whole-file load of a text file.
  out.length=0;const bed=local('bed3.bed'),size=raw('bed3.bed').length;await me.onmessage({data:{id:4,kind:'open',track:bed,progress:true}});
  expect(out.filter(m=>m.kind==='progress').map(m=>[m.id,m.read,m.total])).toEqual([[4,0,size],[4,size,size]]);expect(out[out.length-1]).toMatchObject({id:4,result:{contigs:['chr1','chr2']}});
});
it('the worker script posts once per 1 MiB while the total is unknown',async()=>{
  const out:any[]=[],me:any={postMessage:(m:any)=>out.push(m)};
  vi.stubGlobal('self',me);vi.resetModules();const {TrackHost:TH}=await import('../src/browser/host');
  vi.spyOn(TH.prototype,'fetch').mockImplementation(async(_j,_s,p)=>{for(let i=1;i<=3072;i++)p!(i*1024,0);return seqData('x');});
  await import('../src/browser-worker.js');await me.onmessage({data:{id:1,kind:'fetch',job:job('t','chr1',0,10),progress:true}});
  expect(out.filter(m=>m.kind==='progress').map(m=>m.read)).toEqual([1024,1049600,2098176]);
});
it('the main-thread host loads by dynamic import, so the entries that run a worker do not carry it',()=>{
  const src=(f:string)=>readFileSync(`src/browser/${f}`,'utf8'),value=/^import\s+(?!type\b)[^;]*from\s*'\.\/host'/m;
  for(const f of ['worker-client.ts','browser.ts','items.ts','track-view.ts','names.ts','nav.ts'])expect(value.test(src(f)),f).toBe(false);
  expect(src('worker-client.ts')).toContain("import('./host')");
});
it('the main-thread host applies the assembly set before it loads, and a destroy during the load leaves none',async()=>{
  const w=new BrowserWorker(undefined,false);w.assembly({ref:'r',aliases:[['chr1','1']]});
  const t=local('bed3.bed');await w.open(t);const h=(w as any).host;expect(h.refId).toBe('r');expect(h.alias.get('1')).toEqual(['chr1','1']);w.destroy();
  const v=new BrowserWorker(undefined,false),p=v.open(t);v.destroy();await expect(p).rejects.toSatisfy(isAbort);await new Promise(r=>setTimeout(r,20));expect((v as any).host).toBeUndefined();
});

it('retries the main-thread host after one failed chunk load',async()=>{
  vi.resetModules();let n=0;vi.doMock('../src/browser/host',()=>{if(!n++)throw new Error('chunk failed');return vi.importActual('../src/browser/host');});
  try{
    const {BrowserWorker:BW}=await import('../src/browser/worker-client'),w=new BW(undefined,false),t=local('variants.vcf.gz','variants.vcf.gz.tbi');
    await expect(w.open(t)).rejects.toThrow(/mocking a module|chunk failed/);expect((await w.open(t)).contigs).toEqual(['1','2']);w.destroy();
  }finally{vi.doUnmock('../src/browser/host');vi.resetModules();}
});
it('keys fetches by track and pane: 2 keys run side by side and a key aborts only its own previous fetch',async()=>{
  const signals:AbortSignal[]=[],d=Array.from({length:12},()=>defer<TrackData>());
  // The client loads the host by dynamic import, which is a fresh module after the worker script test resets the registry.
  const T=(await import('../src/browser/host')).TrackHost;
  vi.spyOn(T.prototype,'fetch').mockImplementation((_j,s)=>{signals.push(s);return d[signals.length-1].p;});
  vi.spyOn(T.prototype,'open').mockResolvedValue({contigs:[]});
  const w=new BrowserWorker(undefined,false),ka={},kb={},f=(k?:object,track='t')=>{const p=w.fetch(job(track,'chr1',0,10),undefined,k);p.catch(()=>{});return p;},off=()=>signals.map(s=>s.aborted);await (w as any).mkHost();
  const a=f(ka),b=f(kb);await tick();expect(off()).toEqual([false,false]);
  d[0].ok(seqData('A'));d[1].ok(seqData('B'));expect([await a,await b]).toEqual([seqData('A'),seqData('B')]);
  // The second fetch of key a aborts the first; key b and a fetch without a key run on.
  const a1=f(ka),b1=f(kb),n1=f();await tick();const a2=f(ka);await expect(a1).rejects.toSatisfy(isAbort);await tick();expect(off().slice(2)).toEqual([true,false,false,false]);
  // A fetch without a key aborts the pending fetch without a key and no keyed one.
  const n2=f();await expect(n1).rejects.toSatisfy(isAbort);await tick();expect(off().slice(2)).toEqual([true,false,true,false,false]);
  // cancel with a key drops that key; cancel without one drops every fetch of the track and leaves other tracks.
  const u=f(ka,'u');await tick();w.cancel('t',ka);await expect(a2).rejects.toSatisfy(isAbort);expect(off().slice(2)).toEqual([true,false,true,true,false,false]);
  w.cancel('t');await expect(b1).rejects.toSatisfy(isAbort);await expect(n2).rejects.toSatisfy(isAbort);expect(off().slice(2)).toEqual([true,true,true,true,true,false]);
  // An open drops every fetch of the track, whatever its key.
  const a3=f(ka),b3=f(kb),n3=f();await tick();const o=w.open({id:'t',options:{}} as any);
  for(const p of [a3,b3,n3])await expect(p).rejects.toSatisfy(isAbort);await o;expect(off().slice(7)).toEqual([false,true,true,true]);
  d[7].ok(seqData('U'));expect(await u).toEqual(seqData('U'));w.destroy();
});
it('cancels in the worker only the job of the same pane, and posts share inside the job',async()=>{
  FakeWorker.made=[];vi.stubGlobal('Worker',FakeWorker);
  const w=new BrowserWorker(),ka={},kb={},a=w.fetch(job('t','chr1',0,10),undefined,ka),fw=FakeWorker.made[0],b=w.fetch({...job('t','chr2',0,10),share:2},undefined,kb);
  expect(fw.sent.map(m=>m.kind)).toEqual(['policy','fetch','fetch']);expect(fw.sent[2].job).toEqual({track:'t',contig:'chr2',start:0,end:10,bpPerPx:1,options:{},share:2});expect(Object.keys(fw.sent[2]).sort()).toEqual(['id','job','kind','progress']);
  const a2=w.fetch(job('t','chr1',5,15),undefined,ka);expect(fw.sent[3]).toEqual({kind:'cancel',id:fw.sent[1].id});expect(fw.sent).toHaveLength(5);await expect(a).rejects.toSatisfy(isAbort);
  fw.reply({id:fw.sent[2].id,result:seqData('B')});fw.reply({id:fw.sent[4].id,result:seqData('A')});expect([await a2,await b]).toEqual([seqData('A'),seqData('B')]);
  const a3=w.fetch(job('t','chr1',0,10),undefined,ka),b3=w.fetch(job('t','chr2',0,10),undefined,kb);w.cancel('t',kb);
  expect(fw.sent[fw.sent.length-1]).toEqual({kind:'cancel',id:fw.sent[6].id});await expect(b3).rejects.toSatisfy(isAbort);
  fw.reply({id:fw.sent[5].id,result:seqData('C')});expect(await a3).toEqual(seqData('C'));w.destroy();
});
it('splits the query budget of an alignment fetch by share, and of no other read',async()=>{
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai'),g=local('genes.gff3');await h.open(t,{});await h.open(g,{});
  const real=BamFile.prototype.read,seen:{bytes:number;records:number}[]=[];
  vi.spyOn(BamFile.prototype,'read').mockImplementation(function(this:BamFile,c,s,e,o={}){if(o.budget)seen.push({bytes:o.budget.bytes,records:o.budget.records});return real.call(this,c,s,e,o);});
  const run=async(share?:number)=>{seen.length=0;await h.fetch({...job(t.id,'chr1',5000,6000),...(share===undefined?{}:{share})},sig());return [...seen];},full={bytes:268435456,records:1000000};
  expect((await run())[0]).toEqual(full);expect((await run(1))[0]).toEqual(full);
  const four=await run(4);expect(four[0]).toEqual({bytes:67108864,records:250000});
  // The bucket reads left of the window start from a full budget of their own.
  expect(four[1]).toEqual(full);
  expect((await run(3))[0]).toEqual({bytes:89478485,records:333333});
  // The detail read of one item is not split.
  seen.length=0;await h.detail(t.id,{start:5000,end:5100,key:'',contig:'chr1'},sig());expect(seen).toEqual([full]);
  // A feature track ignores share.
  const rf=GffReader.prototype.features,fs:number[]=[];
  vi.spyOn(GffReader.prototype,'features').mockImplementation(function(this:InstanceType<typeof GffReader>,c,s,e,o={}){fs.push(o.budget!.bytes,o.budget!.records);return rf.call(this,c,s,e,o);});
  expect(((await h.fetch({...job(g.id,'chr1',0,12000),share:4},sig())) as FeatureData).truncated).toBe(false);expect(fs).toEqual([268435456,1000000]);
});
it('a column that reaches its share of the budget comes back truncated',async()=>{
  class Low extends TrackHost{protected quota(){return {...budget(),records:400};}}
  const h=new Low(),t=local('reads.bam','reads.bam.bai');await h.open(t,{});
  const one=await h.fetch(job(t.id,'chr1',5000,6000),sig()) as AlignmentData;expect(one.truncated).toBe(false);expect(one.batch.n).toBe(133);
  const cut=await h.fetch({...job(t.id,'chr1',5000,6000),share:4},sig()) as AlignmentData;expect(cut.truncated).toBe(true);expect(cut.batch.n).toBeLessThanOrEqual(100);
});
it('keeps the rows of each contig across fetches of other contigs, for the 8 contigs fetched last',async()=>{
  // On every contig k1 to k10, genes A [0,100) and B [50,150) overlap, so B packs on row 1 beside A and on row 0 alone.
  const ks=Array.from({length:10},(_,i)=>'k'+(i+1)),text='##gff-version 3\n'+ks.map(k=>`${k}\t.\tgene\t1\t100\t.\t+\t.\tID=${k}A\n${k}\t.\tgene\t51\t150\t.\t+\t.\tID=${k}B\n`).join('');
  const h=new TrackHost(),t=tr({text,format:'gff3'});await h.open(t,{});
  const both=(k:string)=>h.fetch(job(t.id,k,0,200),sig()),row=async(k:string)=>{const d=await h.fetch(job(t.id,k,120,200),sig()) as FeatureData;expect((d.features as Feature[]).map(f=>f.id)).toEqual([k+'B']);return d.rows[0];};
  expect(Array.from((await both('k1') as FeatureData).rows)).toEqual([0,1]);
  // The fetches a second column makes on k2 leave the rows of k1 as they were.
  await both('k2');expect(await row('k1')).toBe(1);expect(await row('k2')).toBe(1);await both('k1');expect(await row('k2')).toBe(1);
  // 8 contigs are held; the 9th drops the one fetched longest ago.
  for(const k of ks.slice(2,8))await both(k);expect(await row('k1')).toBe(1);
  await both('k9');expect(await row('k1')).toBe(1);expect(await row('k3')).toBe(1);expect(await row('k2')).toBe(0);
});
it('lays out the reads of a contig the same after fetches of another contig',async()=>{
  const h=new TrackHost(),t=local('reads.bam','reads.bam.bai');await h.open(t,{});
  const rows=async()=>{const d=await h.fetch(job(t.id,'chr1',5000,6000),sig()) as AlignmentData;return Array.from(d.layout.idx,(i,k)=>readKey(d.batch,i)+'@'+d.layout.row[k]);};
  const a=await rows();expect(a.length).toBeGreaterThan(3);await h.fetch(job(t.id,'chr2',0,6000),sig());expect(await rows()).toEqual(a);
});
const SVD='tests/fixtures/browser/svs/',planted=JSON.parse(readFileSync(SVD+'planted.json','utf8')),svf=(n:string)=>new File([new Uint8Array(readFileSync(SVD+n))],n);
const svt=(n:string,ix?:string,more:TrackConfig={})=>tr({file:svf(n),...(ix?{index:svf(ix)}:{}),...more});
const win=(w:string):[string,number,number]=>{const m=/^(\w+):(\d+)-(\d+)$/.exec(w)!;return [m[1],+m[2]-1,+m[3]];};
describe('SV and BEDPE tracks',()=>{
  it('opens svs.vcf.gz and the 3 BEDPE files through TrackHost and counts breakends before the density cut',async()=>{
    const h=new TrackHost(),v=svt('svs.vcf.gz','svs.vcf.gz.tbi'),b=svt('svs.bedpe.gz','svs.bedpe.gz.tbi'),m=svt('svs.mirror.bedpe.gz','svs.mirror.bedpe.gz.tbi'),p=svt('svs.bedpe');
    expect(v.format).toBe('vcf');for(const t of [b,m,p])expect(t.format).toBe('bedpe');
    for(const t of [v,b,m,p])expect((await h.open(t,{})).contigs).toEqual(['chr1','chr2']);
    const vd=await h.fetch(job(v.id,...win(planted.windows[0])),sig()) as VariantData;
    expect(vd.records.map(r=>r.id)).toEqual(['dl1','far1','del1','dl2']);expect(vd.breakends).toBe(vd.records.filter(r=>r.mate||r.sv?.single).length);expect(vd.breakends).toBe(3);expect(vd.bad).toBeUndefined();
    const all=await h.fetch(job(v.id,'chr1',0,40000),sig()) as VariantData;expect(all.breakends).toBe(all.records.filter(r=>r.mate||r.sv?.single).length);expect(all.breakends).toBeGreaterThan(20);
    for(const t of [b,m]){const d=await h.fetch(job(t.id,...win(planted.windows[0])),sig()) as VariantData;expect(d.type).toBe('variant');expect(d.breakends).toBe(d.records.length);expect(d.records.length).toBeGreaterThan(0);}
    const big=tr({text:'##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n'+Array.from({length:6000},(_,i)=>`1\t${i+1}\t.\tA\tA[1:${i+9000}[\t.\t.\t.`).join('\n')+'\n',format:'vcf'});
    await h.open(big,{});const d=await h.fetch(job(big.id,'1',0,7000,{},100),sig()) as VariantData;expect(d.records).toEqual([]);expect(d.breakends).toBe(6000);expect(d.at.start).toHaveLength(6000);
  });
  it('finds both views of a BEDPE row with detail',async()=>{
    const h=new TrackHost(),p=svt('svs.bedpe');await h.open(p,{});
    for(const [contig,w] of [['chr1',[9000,9200]],['chr2',[3000,3200]]] as const){
      const d=await h.fetch(job(p.id,contig,w[0],w[1]),sig()) as VariantData,r=d.records.find(x=>x.id==='p2')!;expect(r).toBeDefined();
      const det=await h.detail(p.id,{start:r.start,end:r.end,key:variantKey(r),contig},sig());
      expect(det).toMatchObject({kind:'variant',record:{id:'p2',contig,pos:r.pos},info:{}});
    }
    expect(await h.detail(p.id,{start:9000,end:9100,key:'x',contig:'chr1'},sig())).toEqual({});
  });
  it('returns empty data in window (d) from the plain index and the row from the mirror',async()=>{
    const h=new TrackHost(),b=svt('svs.bedpe.gz','svs.bedpe.gz.tbi'),m=svt('svs.mirror.bedpe.gz','svs.mirror.bedpe.gz.tbi');await h.open(b,{});await h.open(m,{});
    const d=planted.windows[3],pl=await h.fetch(job(b.id,...win(d)),sig()) as VariantData,mi=await h.fetch(job(m.id,...win(d)),sig()) as VariantData;
    expect(pl.records).toEqual([]);expect(pl.breakends).toBe(0);expect(mi.records.map(r=>r.id)).toEqual(['p2']);expect(mi.breakends).toBe(1);
    const none=await h.fetch(job(b.id,'chrZ',0,100),sig()) as VariantData;expect(none.records).toEqual([]);expect(none.breakends).toBe(0);
  });
  it('passes bad from the reader on every fetch of an in-memory BEDPE',async()=>{
    const h=new TrackHost(),p=svt('svs.bedpe');await h.open(p,{});const line=planted.bedpe.find((x:{name:string})=>x.name==='bad5').line;
    for(const w of [[0,3000],[8000,9000]]){const d=await h.fetch(job(p.id,'chr1',w[0],w[1]),sig()) as VariantData;expect(d.bad).toEqual({n:2,why:'fewer than 6 columns',line});}
    const ok=svt('svs.vcf');await h.open(ok,{});expect((await h.fetch(job(ok.id,'chr1',0,3000),sig()) as VariantData).bad).toBeUndefined();
  });
});
