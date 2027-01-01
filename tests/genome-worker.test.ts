import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {GenomeWorker,spawnGenomeWorker} from '../src/genome/worker-client';
import {pairCoverage,loadCohort,queryVariants,newSession} from '../src/genome/load';
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),blob=(n:string)=>new Blob([raw(n)]),file=(n:string,as=n)=>new File([raw(n)],as);
const cov=()=>[{name:'s1',regions:blob('s1.regions.bed.gz'),thresholds:blob('s1.thresholds.bed.gz')},{name:'s2',regions:blob('s2.regions.bed.gz'),thresholds:blob('s2.thresholds.bed.gz')}];
function stubFetch(files:Record<string,string>){
  const calls:string[]=[];
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    calls.push(url);const b=raw(files[url]),r=new Headers(init?.headers).get('Range'),m=r&&/bytes=(\d+)-(\d+)/.exec(r);
    if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  return calls;
}
afterEach(()=>vi.unstubAllGlobals());
it('loads a 2-sample mosdepth cohort on the main thread',async()=>{
  const g=new GenomeWorker(undefined,false),c=await g.load({coverage:cov(),targets:new TextDecoder().decode(raw('targets.bed'))});
  expect(c.samples).toEqual(['s1','s2']);expect(c.columns).toHaveLength(4);expect(Array.from(c.depth)).toEqual([25,30,5,12,12.5,10,2,3]);
  expect(c.thresholds).toEqual([10,20]);expect(c.bases).toHaveLength(16);expect(c.warnings).toEqual([]);g.destroy();
});
it('loads a wide table, a FileList-like set and file names without a name field',async()=>{
  const wide='#chrom\tstart\tend\tname\ta\tb\nchr1\t0\t10\tx\t1\t2\nchr1\t10\t20\ty\t3\t4\n',g=new GenomeWorker(undefined,false);
  const c=await g.load({coverage:wide});expect(c.samples).toEqual(['a','b']);expect(Array.from(c.depth)).toEqual([1,3,2,4]);
  const fl=Object.assign([file('s1.regions.bed.gz'),file('s1.thresholds.bed.gz'),file('s2.regions.bed.gz'),new File(['x'],'readme.txt')],{item:(i:number)=>fl[i]});
  const c2=await g.load({coverage:fl as unknown as FileList});expect(c2.samples).toEqual(['s1','s2']);expect(c2.thresholds).toEqual([10,20]);expect(c2.warnings.some(w=>/readme\.txt/.test(w))).toBe(true);
  const c3=await g.load({coverage:[{regions:file('s1.regions.bed.gz')},{regions:'chr1\t0\t5\tz\t1\n'},{regions:'chr1\t0\t5\tz\tbad\n',thresholds:'#chrom\tstart\tend\tregion\n'}]});
  expect(c3.samples).toEqual(['s1']);expect(c3.warnings.length).toBeGreaterThan(1);
  const c4=await g.load({coverage:[file('s1.regions.bed.gz'),file('s2.regions.bed.gz')] as unknown as FileList});expect(c4.samples).toEqual(['s1','s2']);
  g.destroy();
});
it('loads genes, pedigree and targets and warns on skipped lines',async()=>{
  const gtf='chr1\tx\texon\t901\t1100\t.\t+\t.\tgene_id "G1"; transcript_id "T1"; gene_name "G1";\nbad\n',ped='f1 s1 0 0 1 2\n';
  const g=new GenomeWorker(undefined,false),c=await g.load({coverage:cov(),genes:gtf,pedigree:ped,targets:new TextDecoder().decode(raw('targets.bed'))+'bad\n'});
  expect(c.ped.get('s1')?.affected).toBe(2);expect(c.warnings.some(w=>/annotation input/.test(w))).toBe(true);expect(c.samples).toEqual(['s1','s2']);expect(c.columns[0].gene).toBe('G1');g.destroy();
});
it('pairs a.regions.bed.gz with a.thresholds.bed.gz and drops unpaired thresholds',async()=>{
  const e=pairCoverage([file('s1.regions.bed.gz','a.regions.bed.gz'),file('s1.thresholds.bed.gz','a.thresholds.bed.gz'),file('s2.regions.bed.gz','b.regions.bed'),file('s2.thresholds.bed.gz','c.thresholds.bed.gz'),file('s1.thresholds.bed.gz','x.txt')]);
  expect(e.map(x=>x.name)).toEqual(['a','b']);expect(e[0].thresholds).toBeDefined();expect(e[1].thresholds).toBeUndefined();
  const c=await loadCohort({coverage:[file('s1.regions.bed.gz','a.regions.bed.gz'),file('s1.thresholds.bed.gz','z.thresholds.bed.gz')] as unknown as FileList});
  expect(c.samples).toEqual(['a']);expect(c.warnings.some(w=>/thresholds file without a regions file: z/.test(w))).toBe(true);
});
const vc=()=>({coverage:cov(),variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
it('queries variants for a gene range, limits records and reports the total',async()=>{
  const g=new GenomeWorker(undefined,false),c=await g.load(vc());expect(c.warnings).toEqual([]);
  const r=await g.variants('1',0,3000);expect(r.total).toBe(5);expect(r.block.pos.length).toBe(5);expect(Array.from(r.block.gt.subarray(0,2))).toEqual([2,1]);expect(r.warnings).toEqual([]);
  const l=await g.variants('chr1',0,2100,2);expect(l.total).toBe(4);expect(Array.from(l.block.pos)).toEqual([500,1000]);expect(l.warnings.some(w=>/4 variants.*first 2/.test(w))).toBe(true);
  const three=await g.variants('chr1',900,2100,2);expect(three.total).toBe(3);expect(three.block.pos.length).toBe(2);
  expect(Array.from((await g.variants('chr2',0,1000)).block.pos)).toEqual([150,250]);g.destroy();
});
it('reads a plain VCF whole and answers range queries',async()=>{
  const text='##fileformat=VCFv4.2\r\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\ts2\r\nchr1\t100\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\r\n1\t300\t.\tAAAA\tC\t5\tPASS\tEND=500\tGT\t0/0\t0/1\r\nchr2\t100\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\r\n';
  const g=new GenomeWorker(undefined,false),c=await g.load({coverage:cov(),variants:{vcf:text}});expect(c.samples).toHaveLength(2);
  expect(Array.from((await g.variants('chr1',0,1000)).block.pos)).toEqual([100,300]);expect(Array.from((await g.variants('chr1',450,1000)).block.pos)).toEqual([300]);
  expect((await g.variants('chr3',0,100)).total).toBe(0);
  const gz=await g.load({coverage:cov(),variants:{vcf:blob('small.vcf.gz')}});expect(gz.samples).toHaveLength(2);expect((await g.variants('chr1',0,3000)).total).toBe(5);
  await g.load({coverage:cov()});await expect(g.variants('chr1',0,10)).rejects.toThrow(/No variants/);g.destroy();
});
it('keeps an empty matrix and one warning when no VCF sample names match',async()=>{
  const vcf='##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tz1\tz2\tz3\nchr1\t100\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\t0/0\nchr1\t200\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\t0/0\n';
  const g=new GenomeWorker(undefined,false),c=await g.load({coverage:cov(),variants:{vcf}});
  expect(c.warnings).toEqual(['3 VCF sample(s) not in coverage: z1, z2, z3']);
  const r=await g.variants('chr1',0,1000);expect(r.block.pos.length).toBe(2);expect(Array.from(r.block.gt)).toEqual([0,0,0,0]);expect(r.warnings).toEqual(['2 of 2 cohort sample(s) not found in the VCF']);g.destroy();
});
it('reads the index and header once across variants calls',async()=>{
  const calls=stubFetch({'https://x/small.vcf.gz':'small.vcf.gz','https://x/small.vcf.gz.tbi':'small.vcf.gz.tbi'});
  const g=new GenomeWorker(undefined,false);await g.load({coverage:cov(),variants:{vcf:'https://x/small.vcf.gz',index:'https://x/small.vcf.gz.tbi'}});
  const n=()=>calls.filter(u=>u.endsWith('.tbi')).length;expect(n()).toBe(1);const before=calls.length;
  await g.variants('chr1',0,3000);await g.variants('chr2',0,3000);expect(n()).toBe(1);expect(calls.length-before).toBe(2);g.destroy();
});
it('rejects with AbortError on cancel and ignores the late reply',async()=>{
  const made:any[]=[];
  vi.stubGlobal('Worker',class{onmessage?:(e:{data:any})=>void;onerror?:()=>void;sent:any[]=[];terminate=vi.fn();constructor(){made.push(this);}postMessage(m:any){this.sent.push(m);}});
  const g=new GenomeWorker(),p=g.load({coverage:'#chrom\tstart\tend\tname\ta\n'}),w=made[0],id=w.sent[0].id;
  expect(w.sent[0].kind).toBe('load');g.cancel('load');await expect(p).rejects.toMatchObject({name:'AbortError'});
  expect(()=>w.onmessage({data:{id,result:{samples:['late']}}})).not.toThrow();
  const q=g.load({coverage:'x'}),id2=w.sent[1].id;w.onmessage({data:{id:id2,result:{samples:['a','b']}}});expect((await q).samples).toEqual(['a','b']);
  const v=g.variants('chr1',1,2),sent=w.sent[2];expect(sent).toMatchObject({kind:'variants',samples:['a','b'],contig:'chr1',start:1,end:2,limit:5000});
  const v2=g.variants('chr1',3,4);await expect(v).rejects.toMatchObject({name:'AbortError'});w.onmessage({data:{id:w.sent[3].id,error:'boom'}});await expect(v2).rejects.toThrow('boom');
  expect(made).toHaveLength(1);g.destroy();expect(w.terminate).toHaveBeenCalled();
});
it('fails every pending job when the worker cannot start',async()=>{
  const made:any[]=[];vi.stubGlobal('Worker',class{onerror?:()=>void;terminate=vi.fn();constructor(){made.push(this);}postMessage(){}});
  const g=new GenomeWorker(),a=g.load({coverage:'x'}),b=g.variants('chr1',0,1);made[0].onerror();
  await expect(a).rejects.toThrow(/could not start/);await expect(b).rejects.toThrow(/could not start/);
  vi.stubGlobal('Worker',class{constructor(){throw new Error('csp');}});await expect(new GenomeWorker().load({coverage:'x'})).rejects.toThrow('csp');
});
it('spawns from a factory, a URL, an inlined blob or the sibling file',()=>{
  const made:any[]=[],created:string[]=[];
  vi.stubGlobal('Worker',class{constructor(u:any,o:any){made.push([String(u),o]);}});
  const f=new (globalThis.Worker as any)('f');expect(spawnGenomeWorker(()=>f)).toBe(f);
  spawnGenomeWorker('/w.js');spawnGenomeWorker(new URL('https://x/w.js'));expect(made.slice(1).map(m=>m[0])).toEqual(['/w.js','https://x/w.js']);expect(made[1][1]).toEqual({type:'module'});
  spawnGenomeWorker();expect(made[3][0]).toMatch(/genome-worker\.js$/);
  vi.stubGlobal('__MSA_GENOME_WORKER__','self.x=1');vi.stubGlobal('URL',Object.assign(function(...a:any[]){return new (URL as any)(...a);},{createObjectURL:()=>{created.push('blob');return 'blob:g';}}));
  spawnGenomeWorker();spawnGenomeWorker();expect(created).toEqual(['blob']);expect(made[4][0]).toBe('blob:g');
});
it('runs the worker script: loads, queries, transfers buffers and reports errors',async()=>{
  const sent:any[]=[],self:any={postMessage:(m:any,t:any)=>sent.push([m,t])};vi.stubGlobal('self',self);
  await import('../src/genome-worker.js');
  await self.onmessage({data:{id:1,kind:'load',sources:{...vc()}}});
  expect(sent[0][0].id).toBe(1);expect(sent[0][0].result.samples).toEqual(['s1','s2']);expect(sent[0][1].some((b:any)=>b instanceof ArrayBuffer)).toBe(true);
  await self.onmessage({data:{id:2,kind:'variants',samples:['s1','s2'],contig:'chr1',start:0,end:3000,limit:3}});
  expect(sent[1][0].result.total).toBe(5);expect(sent[1][1].length).toBeGreaterThanOrEqual(4);
  await self.onmessage({data:{id:3,kind:'nope'}});expect(sent[2][0]).toEqual({id:3,error:'Unknown worker request.'});
  await self.onmessage({data:{id:4,kind:'load',sources:{coverage:cov(),genes:null,variants:{vcf:'x',index:'nope'}}}});
  expect(sent[3][0].id).toBe(4);expect(typeof sent[3][0].error).toBe('string');
  await self.onmessage({data:{id:5,kind:'variants',samples:['s1','s2'],contig:'chr1',start:0,end:3000,limit:3}});
  expect(sent[4][0].result.total).toBe(5);
  await self.onmessage({data:{id:6,kind:'load',sources:{coverage:cov()}}});
  await queryVariants(newSession(),['s1'],'chr1',0,1,1).then(()=>{throw new Error('no');},e=>expect(e.message).toMatch(/No variants/));
});
it('keeps the open VCF per GenomeWorker and drops a cancelled main-thread load',async()=>{
  const vf=(s:string,p:number)=>`##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\ts2\nchr1\t${p}\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\n`;
  const a=new GenomeWorker(undefined,false),b=new GenomeWorker(undefined,false);
  await a.load({coverage:cov(),variants:{vcf:vf('a',100)}});await b.load({coverage:cov(),variants:{vcf:vf('b',200)}});
  expect(Array.from((await a.variants('chr1',0,1000)).block.pos)).toEqual([100]);expect(Array.from((await b.variants('chr1',0,1000)).block.pos)).toEqual([200]);
  const p=a.load({coverage:cov(),variants:{vcf:vf('a',300)}});a.cancel('load');await expect(p).rejects.toMatchObject({name:'AbortError'});
  await new Promise(r=>setTimeout(r,20));expect(Array.from((await a.variants('chr1',0,1000)).block.pos)).toEqual([100]);a.destroy();b.destroy();
});

it('reports and omits an incomplete wide row instead of displaying a zero depth',async()=>{
  const c=await loadCohort({coverage:'#chrom\tstart\tend\tname\ts1\ts2\n1\t0\t10\tx\t\t17\n1\t10\t20\ty\t0\t9\n'});
  expect([...c.depth]).toEqual([0,9]);expect(c.warnings).toEqual([expect.stringMatching(/1 line.*line 2/)]);
});
it('retains the previous variants if the next index cannot be opened',async()=>{
  const g=new GenomeWorker(undefined,false);
  await g.load(vc());
  const stale=g.load({coverage:cov()});
  const failed=g.load({coverage:cov(),variants:{vcf:'x',index:'nope'}});
  await expect(stale).rejects.toMatchObject({name:'AbortError'});
  await expect(failed).rejects.toThrow(/index/);
  expect((await g.variants('chr1',0,3000)).total).toBe(5);g.destroy();
});

it('keeps the committed worker VCF when a finished reply is superseded by a failing load',async()=>{
  vi.resetModules();
  let hold=false,ready!:(release:()=>void)=>void;
  const reply=new Promise<()=>void>(resolve=>{ready=resolve;});
  const script:any={postMessage:(data:any)=>{
    const deliver=()=>client.onmessage({data});
    if(hold)ready(deliver);else deliver();
  }};
  const client:any={terminate(){},postMessage:(data:any)=>script.onmessage({data})};
  vi.stubGlobal('self',script);vi.stubGlobal('Worker',class{});
  await import('../src/genome-worker.js');
  const g=new GenomeWorker(()=>client);
  await g.load(vc());
  hold=true;
  const stale=g.load({coverage:cov()});
  const release=await reply;
  hold=false;
  const failed=g.load({coverage:cov(),variants:{vcf:'x',index:'nope'}});
  release();
  await expect(stale).rejects.toMatchObject({name:'AbortError'});
  await expect(failed).rejects.toThrow(/index/);
  expect((await g.variants('chr1',0,3000)).total).toBe(5);
  await g.load({coverage:cov()});
  await expect(g.variants('chr1',0,3000)).rejects.toThrow(/No variants/);
  g.destroy();
});
