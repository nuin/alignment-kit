// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob} from 'node:buffer';
import {createGenomeViewer,GenomeViewer} from '../src/genome/viewer';
import {GenomeWorker} from '../src/genome/worker-client';
vi.stubGlobal('Blob',NodeBlob);
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),blob=(n:string)=>raw(n).buffer as ArrayBuffer;
const cov=()=>[{name:'s1',regions:blob('s1.regions.bed.gz'),thresholds:blob('s1.thresholds.bed.gz')},{name:'s2',regions:blob('s2.regions.bed.gz'),thresholds:blob('s2.thresholds.bed.gz')}];
const gtf='chr1\tx\texon\t901\t1100\t.\t+\t.\tgene_id "BRCA1"; transcript_id "T1"; gene_name "BRCA1";\nchr1\tx\texon\t1901\t2100\t.\t+\t.\tgene_id "BRCA1"; transcript_id "T1"; gene_name "BRCA1";\nchr1\tx\texon\t3001\t3200\t.\t-\t.\tgene_id "G2"; transcript_id "T2"; gene_name "G2";\n';
const targets=()=>new TextDecoder().decode(raw('targets.bed'));
const wide='#chrom\tstart\tend\tname\ta\tz\tb\nchr1\t0\t10\tx\t5\t0\t9\nchr1\t10\t20\ty\t7\t0\t1\n';
const ctx=new Proxy({},{get:(_,k)=>k==='canvas'?undefined:()=>k==='measureText'?{width:5}:undefined,set:()=>true});
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as any);
let v:GenomeViewer|undefined;
const make=async(src:any={coverage:cov(),targets:targets(),genes:gtf})=>{const el=document.createElement('div');document.body.appendChild(el);v=createGenomeViewer(el,{worker:false});await v.load(src);return {el,v};};
afterEach(()=>{v?.destroy();v=undefined;document.body.innerHTML='';});
it('loads a fixture with default state',async()=>{
  const {v}=await make(),s=v.getState();
  expect(s).toMatchObject({thresholds:[10,20],mode:'depth',sort:'name',genes:null,descending:false,filter:'',pinned:null,selected:[]});
  expect(v.getCohort()!.samples).toEqual(['s1','s2']);
});
it('matches gene symbols case-insensitively and keeps the view for unknown genes',async()=>{
  const {v}=await make(),w:string[][]=[];v.on('warning',x=>w.push(x));
  await v.showGenes(['brca1']);expect(v.getState().genes).toEqual(['BRCA1']);
  expect(v.exportTsv().split('\n')[0]).toBe('sample\tBRCA1:ex1 chr1:901-1100\tBRCA1:ex2 chr1:1901-2100');
  const before=v.getState();await v.showGenes(['NOPE']);
  expect(v.getState()).toEqual(before);expect(w.some(x=>/NOPE/.test(x[0]))).toBe(true);
  await v.showGenes(['G2','nope2']);expect(v.getState().genes).toEqual(['G2']);
  await v.showGenes(null);expect(v.getState().genes).toBeNull();
});
it('sorts a sample with zero depth last by mean without NaN',async()=>{
  const {v}=await make({coverage:wide});
  v.sortSamples('mean');
  expect(v.exportTsv().split('\n').slice(1,4).map(l=>l.split('\t')[0])).toEqual(['a','b','z']);
  v.sortSamples('mean',false);expect(v.exportTsv().split('\n')[1].split('\t')[0]).toBe('z');
  expect(v.exportTsv()).not.toMatch(/NaN/);
  v.sortSamples('name');expect(v.exportTsv().split('\n').slice(1,4).map(l=>l.split('\t')[0])).toEqual(['a','b','z']);
});
it('filters, pins and selects samples',async()=>{
  const {v}=await make(),sel:string[][]=[];v.on('selectionchange',x=>sel.push(x));
  v.filterSamples('S2');expect(v.exportTsv().trim().split('\n')).toHaveLength(2);v.filterSamples('');
  v.pinSample('s2');expect(v.exportTsv().split('\n')[1].startsWith('s2')).toBe(true);
  v.pinSample('nope');expect(v.getState().pinned).toBeNull();
  v.selectSamples(['s1','zz','s1']);expect(v.getState().selected).toEqual(['s1']);expect(sel).toEqual([['s1']]);
});
it('rejects variant mode without genes',async()=>{
  const {v}=await make({coverage:cov(),targets:targets(),genes:gtf,variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
  await expect(v.setMode('variant')).rejects.toThrow('Variant mode needs a gene selection.');
  expect(v.getState().mode).toBe('depth');
});
it('shows genotypes in variant mode and exports GT strings',async()=>{
  const {v}=await make({coverage:cov(),targets:targets(),genes:gtf,variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
  await v.showGenes(['BRCA1']);await v.setMode('variant');
  const l=v.exportTsv().trim().split('\n');expect(l[0].split('\t')[0]).toBe('sample');expect(l[0]).toMatch(/var:.* chr1:\d+-\d+/);
  expect(l[1].split('\t').slice(1).every(x=>/^(\.|[0-9.]+[\/|][0-9.]+|[0-9.]+)$/.test(x))).toBe(true);
  await v.showGenes(null);expect(v.getState().mode).toBe('depth');
});
it('warns once when the VCF samples match none of the cohort',async()=>{
  const vcf='##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tq1\tq2\nchr1\t1000\t.\tA\tC\t5\tPASS\t.\tGT\t0/1\t1/1\n';
  const {v}=await make({coverage:cov(),targets:targets(),genes:gtf,variants:{vcf}});
  await v.showGenes(['BRCA1']);await v.setMode('variant');
  expect(v.exportTsv().split('\n')[1].split('\t').slice(1).every(x=>x==='.')).toBe(true);
  expect(v.getCohort()!.warnings.filter(x=>/VCF sample/.test(x))).toHaveLength(1);
});
it('round-trips state',async()=>{
  const {v}=await make({coverage:cov(),targets:targets(),genes:gtf,variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
  v.sortSamples('mean');v.filterSamples('s');v.pinSample('s1');v.selectSamples(['s2']);v.setThresholds([5,15,30]);await v.showGenes(['G2']);
  const s=v.getState();await v.setState(s);expect(v.getState()).toEqual(s);
  await v.setMode('variant');const t=v.getState();await v.setState(t);expect(v.getState()).toEqual(t);
});
it('sanitizes thresholds and emits state, cell clicks and PNG',async()=>{
  const {v,el}=await make(),st:number[]=[],cells:any[]=[];v.on('state',s=>st.push(s.thresholds.length));v.on('cellclick',c=>cells.push(c));
  v.setThresholds([30,-1,10,10,NaN]);expect(v.getState().thresholds).toEqual([10,30]);v.setThresholds([]);expect(v.getState().thresholds).toEqual([10,30]);
  expect(st).toEqual([2]);
  const sc=el.querySelector('.ak-genome [tabindex="0"]') as HTMLElement;sc.dispatchEvent(new MouseEvent('click',{clientX:2,clientY:2,bubbles:true}));
  expect(cells[0]).toMatchObject({sample:'s1',depth:25});expect(cells[0].bases).toHaveLength(2);
  vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb:any){cb(new Blob(['x'],{type:'image/png'}));});
  expect((await v.exportPng()).type).toBe('image/png');
});
it('reports errors from a bad load and drops superseded loads',async()=>{
  const {v}=await make(),errs:Error[]=[];v.on('error',e=>errs.push(e));
  await expect(v.load({coverage:cov(),variants:{vcf:'#CHROM\n',index:new ArrayBuffer(4)}})).rejects.toThrow();expect(errs).toHaveLength(1);expect(v.getCohort()!.samples).toEqual(['s1','s2']);
  const a=v.load({coverage:wide}),b=v.load({coverage:cov(),targets:targets()});await Promise.all([a,b]);
  expect(v.getCohort()!.samples).toEqual(['s1','s2']);
});
it('destroys the worker and removes its DOM',async()=>{
  const spy=vi.spyOn(GenomeWorker.prototype,'destroy'),{el,v}=await make();
  expect(el.children.length).toBe(1);v.destroy();expect(spy).toHaveBeenCalled();expect(el.children.length).toBe(0);v.destroy();
});
it('applies options, sort keys, scroll state and pre-load calls',async()=>{
  const el=document.createElement('div');document.body.appendChild(el);const u=createGenomeViewer(el,{worker:false,thresholds:[5],theme:'auto'});v=u;
  await u.showGenes(['G2']);expect(u.getState().genes).toEqual(['G2']);expect(u.exportTsv()).toBe('sample\n');await expect(u.exportPng()).rejects.toThrow();
  await u.setState({genes:null});
  const w:string[][]=[];u.on('warning',x=>w.push(x));
  await u.load({coverage:cov(),targets:targets(),genes:gtf,pedigree:'f2 s1 0 0 1 1\nf1 s2 0 0 2 2\nf9 ghost 0 0 1 1\n'});
  expect(w.some(x=>x.some(m=>/ghost/.test(m)))).toBe(true);
  u.setOptions({theme:'dark',color:'continuous',proportional:true,cellWidth:20,thresholds:[8,16]});
  expect(u.getState().thresholds).toEqual([8,16]);
  for(const k of ['family','affected','covered','mean'] as const){u.sortSamples(k);expect(u.exportTsv().trim().split('\n')).toHaveLength(3);}
  u.sortSamples('family');expect(u.exportTsv().split('\n')[1].startsWith('s2')).toBe(true);
  u.sortSamples('affected');expect(u.exportTsv().split('\n')[1].startsWith('s2')).toBe(true);
  await u.setState({x:5,y:3,sort:'name',descending:true,filter:'',pinned:null,selected:[]});expect(u.getState()).toMatchObject({x:5,y:3,sort:'name',descending:true});
  u.setOptions({mode:'variant'});await Promise.resolve();expect(u.getState().mode).toBe('depth');
});
const stub=(n:number,ns:number,total=n)=>({total,warnings:[] as string[],block:{pos:Int32Array.from({length:n},(_,i)=>1000+i),ref:Array(n).fill('A'),alt:Array(n).fill('C'),id:Array(n).fill('.'),gt:new Uint8Array(n*ns).fill(2),gts:Array(n*ns).fill('0|1'),dp:new Int32Array(n*ns).fill(30),gq:new Int32Array(n*ns).fill(50),ad:Array(n*ns).fill('10,10')}});
const g2="chr1\tx\texon\t1\t10\t.\t+\t.\tgene_id \"X\"; transcript_id \"TX\"; gene_name \"X\";\nchr1\tx\texon\t11\t20\t.\t+\t.\tgene_id \"Y\"; transcript_id \"TY\"; gene_name \"Y\";\n";
const widen=(ns:number)=>'#chrom\tstart\tend\tname\t'+Array.from({length:ns},(_,i)=>'q'+i).join('\t')+'\nchr1\t0\t10\tx\t'+Array(ns).fill(5).join('\t')+'\nchr1\t10\t20\ty\t'+Array(ns).fill(7).join('\t')+'\n';
it('handles 5,000 variants x 30 samples, truncation and the no-transcript fallback',async()=>{
  const {v}=await make({coverage:widen(30),genes:g2}),w:string[][]=[];v.on('warning',x=>w.push(x));
  const sp=vi.spyOn(GenomeWorker.prototype,'variants').mockResolvedValue(stub(5000,30,6000) as any);
  await v.showGenes(['x']);await v.setMode('variant');
  expect(sp).toHaveBeenCalledWith('chr1',0,10,5000);
  expect(v.exportTsv().trim().split('\n')[0].split('\t')).toHaveLength(5001);
  expect(w.some(x=>x.includes('6000 variants in range, showing the first 5000'))).toBe(true);
  sp.mockRestore();
});
it('concatenates several genes and truncates above the cap',async()=>{
  const {v}=await make({coverage:widen(2),genes:g2}),sp=vi.spyOn(GenomeWorker.prototype,'variants').mockResolvedValue(stub(3000,2) as any);
  await v.showGenes(['x','y']);await v.setMode('variant');
  expect(sp).toHaveBeenCalledTimes(2);expect(v.exportTsv().trim().split('\n')[0].split('\t')).toHaveLength(5001);
  sp.mockRestore();
});
it('emits variant details on a cell click in variant mode',async()=>{
  const {v,el}=await make({coverage:cov(),targets:targets(),genes:gtf,variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}}),cells:any[]=[];v.on('cellclick',c=>cells.push(c));
  await v.showGenes(['BRCA1']);await v.setMode('variant');
  (el.querySelector('.ak-genome [tabindex="0"]') as HTMLElement).dispatchEvent(new MouseEvent('click',{clientX:2,clientY:2,bubbles:true}));
  expect(cells[0].variant).toMatchObject({pos:expect.any(Number),ref:expect.any(String)});expect(cells[0].sample).toBe('s1');
});
it('leaves state untouched when setState fails, treats an empty gene list as null, and reports draw errors',async()=>{
  const {v}=await make(),before=v.getState();
  await expect(v.setState({mode:'variant',sort:'mean',filter:'s1',pinned:'s2'})).rejects.toThrow('Variant mode needs a gene selection.');
  expect(v.getState()).toEqual(before);
  await v.showGenes(['G2']);await v.showGenes([]);expect(v.getState().genes).toBeNull();
  const sel:string[][]=[];v.on('selectionchange',x=>sel.push(x));await v.setState({selected:['s1','zz'],pinned:'zz'});
  expect(v.getState()).toMatchObject({selected:['s1'],pinned:null});expect(sel).toEqual([['s1']]);
  const errs:Error[]=[];v.on('error',e=>errs.push(e));
  const {MatrixRenderer}=await import('../src/genome/renderer');const sp=vi.spyOn(MatrixRenderer.prototype,'matrix').mockImplementation(()=>{throw new Error('boom');});
  v.setThresholds([7]);await new Promise(r=>setTimeout(r,60));expect(errs[0]?.message).toBe('boom');sp.mockRestore();
});
it('falls back to column intervals when the gene model has no transcript',async()=>{
  const {v}=await make({coverage:widen(2),genes:g2}),sp=vi.spyOn(GenomeWorker.prototype,'variants').mockResolvedValue(stub(3,2) as any);
  v.getCohort()!.genes!.clear();await v.showGenes(['Y']);await v.setMode('variant');
  expect(sp).toHaveBeenCalledWith('chr1',10,20,5000);sp.mockRestore();
});
it('builds a cell for a variant outside any column, labels ids, and reports PNG failures',async()=>{
  const {v,el}=await make({coverage:widen(2),genes:g2}),cells:any[]=[],s=stub(2,2);s.block.pos=Int32Array.from([500,5]);s.block.id=['rs1','.'];
  const sp=vi.spyOn(GenomeWorker.prototype,'variants').mockResolvedValue(s as any);v.on('cellclick',c=>cells.push(c));
  await v.showGenes(['X']);await v.setMode('variant');
  expect(v.exportTsv().split('\n')[0]).toMatch(/var:rs1 chr1:500-500\tvar:A>C chr1:5-5/);
  (el.querySelector('.ak-genome [tabindex="0"]') as HTMLElement).dispatchEvent(new MouseEvent('click',{clientX:2,clientY:2,bubbles:true}));
  expect(cells[0]).toMatchObject({depth:NaN,variant:{id:'rs1'}});
  const tb=vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb:any){cb(null);});
  await expect(v.exportPng()).rejects.toThrow('PNG export failed.');tb.mockRestore();sp.mockRestore();
});
it('matches a variant to coverage across chr-prefixed and bare contig names',async()=>{
  const {v,el}=await make({coverage:cov(),targets:targets(),genes:gtf.replace(/chr1/g,'1'),variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
  await v.showGenes(['BRCA1']);await v.setMode('variant');
  const cells:any[]=[],sc=el.querySelector('.ak-genome [tabindex="0"]') as HTMLElement;v.on('cellclick',c=>cells.push(c));
  const key=(k:string)=>sc.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}));
  for(let i=0;i<8;i++){key(i?'ArrowRight':'ArrowDown');key('Enter');}
  expect(cells.some(c=>Number.isFinite(c.depth))).toBe(true);expect(cells[0].variant.gts).toMatch(/^[0-9.][/|][0-9.]$/);
});
it('workerSources resolves relative URLs against the page and clones fetch options',async()=>{
  const {workerSources}=await import('../src/genome/worker-client');
  const ac=new AbortController(),s=workerSources({coverage:[{regions:'./a.bed'}],targets:'chr1\t1\t2\n',genes:'/g.gtf',variants:{vcf:'./v.vcf.gz',index:'./v.tbi'},fetchInit:{headers:new Headers({a:'b'}),signal:ac.signal}}) as any;
  expect(s.coverage[0].regions).toBe(new URL('./a.bed',document.baseURI).href);expect(s.genes).toBe(new URL('/g.gtf',document.baseURI).href);
  expect(s.targets).toBe('chr1\t1\t2\n');expect(s.variants.index).toBe(new URL('./v.tbi',document.baseURI).href);
  expect(s.fetchInit).toEqual({headers:{a:'b'}});expect(()=>structuredClone(s)).not.toThrow();
});

it('shares proportional offsets across drawing and hits, then updates after resizing or reloading',async()=>{
  const {v,el}=await make({coverage:'#chrom\tstart\tend\tname\ta\n1\t0\t10\tx\t1\n1\t10\t40\ty\t2\n'});
  v.setOptions({proportional:true,cellWidth:12});
  let reads=0;
  const first=v.getCohort()!.columns[0].interval;
  Object.defineProperty(first,'end',{get(){reads++;return 10;}});
  const sc=el.querySelector('.ak-genome-scroll')!,hits:number[]=[];
  v.on('cellclick',cell=>hits.push(cell.depth));
  const click=()=>sc.dispatchEvent(new MouseEvent('click',{clientX:8,clientY:2,bubbles:true}));
  (v as any).draw();click();(v as any).draw();
  expect(hits).toEqual([2]);expect(reads).toBeLessThanOrEqual(2);
  v.setOptions({cellWidth:20});click();
  v.setOptions({cellWidth:12,proportional:false});click();
  await v.load({coverage:'#chrom\tstart\tend\tname\tb\n1\t0\t10\tx\t3\n2\t10\t40\ty\t4\n'});
  v.setOptions({cellWidth:8});click();
  expect(hits).toEqual([2,1,1]);
});

it('ignores a query started against the old cohort while its replacement loads',async()=>{
  const {v}=await make({coverage:cov(),genes:gtf,variants:{vcf:blob('small.vcf.gz'),index:blob('small.vcf.gz.tbi')}});
  await v.showGenes(['BRCA1']);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const query=GenomeWorker.prototype.variants;
  const spy=vi.spyOn(GenomeWorker.prototype,'variants').mockImplementation(async function(this:GenomeWorker,...params){
    const result=await query.apply(this,params);await gate;return result;
  });
  try {
    const replacement=v.load({coverage:wide}),mode=v.setMode('variant');
    await replacement;release();await mode;
    expect(v.getState()).toMatchObject({mode:'depth',genes:null});
    expect(v.exportTsv()).toContain('chr1:1-10');
  } finally {release();spy.mockRestore();}
});
