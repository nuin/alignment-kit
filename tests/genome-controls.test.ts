// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob} from 'node:buffer';
import {createGenomeViewer,GenomeViewer} from '../src/genome/viewer';
vi.stubGlobal('Blob',NodeBlob);
const dir='tests/fixtures/genome/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)).buffer as ArrayBuffer;
const cov=()=>[{name:'s1',regions:raw('s1.regions.bed.gz'),thresholds:raw('s1.thresholds.bed.gz')},{name:'s2',regions:raw('s2.regions.bed.gz'),thresholds:raw('s2.thresholds.bed.gz')}];
const gtf='chr1\tx\texon\t901\t1100\t.\t+\t.\tgene_id "BRCA1"; transcript_id "T1"; gene_name "BRCA1";\nchr1\tx\texon\t1901\t2100\t.\t+\t.\tgene_id "BRCA1"; transcript_id "T1"; gene_name "BRCA1";\n';
const targets=()=>new TextDecoder().decode(new Uint8Array(readFileSync(dir+'targets.bed')));
vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({},{get:(_,k)=>k==='canvas'?undefined:()=>k==='measureText'?{width:5}:undefined,set:()=>true}) as any);
let v:GenomeViewer|undefined;
const make=async(o:any={})=>{const el=document.createElement('div');document.body.appendChild(el);v=createGenomeViewer(el,{worker:false,...o});await v.load({coverage:cov(),targets:targets(),genes:gtf});return el;};
const q=<T extends Element>(el:Element,a:string)=>el.querySelector<T>(`[data-action="${a}"]`)!;
const fire=(e:Element,t:string)=>e.dispatchEvent(new Event(t,{bubbles:true}));
afterEach(()=>{v?.destroy();v=undefined;document.body.innerHTML='';});
it('parses the thresholds box and flags bad input',async()=>{
  const el=await make(),t=q<HTMLInputElement>(el,'thresholds');
  t.value='30, 10';fire(t,'change');expect(v!.getState().thresholds).toEqual([10,30]);expect(t.value).toBe('10, 30');expect(t.hasAttribute('aria-invalid')).toBe(false);
  t.value='abc';fire(t,'change');expect(v!.getState().thresholds).toEqual([10,30]);expect(t.getAttribute('aria-invalid')).toBe('true');
  t.value='20';fire(t,'change');expect(t.hasAttribute('aria-invalid')).toBe(false);expect(v!.getState().thresholds).toEqual([20]);
});
it('disables the mode control until genes are shown',async()=>{
  const el=await make(),m=q<HTMLButtonElement>(el,'mode-variant'),d=q<HTMLButtonElement>(el,'mode-depth');
  expect(m.disabled).toBe(true);expect(m.title).toMatch(/gene/i);expect(d.getAttribute('aria-pressed')).toBe('true');
  const g=q<HTMLInputElement>(el,'gene');g.value='brca1';fire(g,'change');await vi.waitFor(()=>expect(v!.getState().genes).toEqual(['BRCA1']));
  await vi.waitFor(()=>expect(m.disabled).toBe(false));expect(m.hasAttribute('title')).toBe(false);
  await vi.waitFor(()=>expect(el.querySelector('.ak-genome-legend')!.textContent).toMatch(/< 10x.*10 to 20x.*≥ 20x/));
  expect(el.querySelectorAll('datalist option').length).toBe(1);
});
it('sorts, filters and exports from the toolbar',async()=>{
  const el=await make(),s=q<HTMLSelectElement>(el,'sort');
  s.value='mean';fire(s,'change');expect(v!.getState()).toMatchObject({sort:'mean',descending:true});
  const f=q<HTMLInputElement>(el,'filter');f.value='s2';fire(f,'input');expect(v!.exportTsv().split('\n').filter(Boolean).length).toBe(2);
  const c=q<HTMLSelectElement>(el,'color');c.value='continuous';fire(c,'change');
  expect(['export-tsv','export-png','proportional'].every(a=>!!q(el,a))).toBe(true);
});
it('moves a focused cell with arrows, opens details with Enter and closes with Escape',async()=>{
  const el=await make(),sc=el.querySelector<HTMLElement>('[tabindex="0"]')!,d=el.querySelector<HTMLElement>('.ak-genome-detail')!;
  expect(d.getAttribute('role')).toBe('region');expect(d.getAttribute('aria-label')).toBe('Cell details');expect(d.hidden).toBe(false);expect(d.textContent).toContain('Click a cell in the matrix.');
  const key=(k:string)=>sc.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  const cells:string[]=[];v!.on('cellclick',c=>cells.push(c.sample+':'+c.column.interval.start));
  key('ArrowRight');key('Enter');expect(d.textContent).not.toContain('Click a cell');expect(d.textContent).toMatch(/Mean depth/);
  key('ArrowDown');expect(d.textContent).toContain('s2');
  key('Escape');expect(d.textContent).toContain('Click a cell in the matrix.');expect(cells.length).toBe(1);
  expect(el.querySelector('.ak-genome-focus')).not.toBeNull();
});
it('shows a label only when the caller passes one',async()=>{
  let el=await make();expect(el.textContent).not.toMatch(/Synthetic data/);v!.destroy();
  el=await make({label:'Synthetic data'});expect(el.querySelector('.ak-genome-label')!.textContent).toBe('Synthetic data');
});
it('applies genes on Enter when no change event fires, as in WebKit with a datalist',async()=>{
  const el=await make(),g=q<HTMLInputElement>(el,'gene'),spy=vi.spyOn(v!,'showGenes');
  g.value='brca1';g.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));await vi.waitFor(()=>expect(v!.getState().genes).toEqual(['BRCA1']));
  fire(g,'change');expect(spy).toHaveBeenCalledTimes(1);
  fire(g,'input');g.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}));expect(spy).toHaveBeenCalledTimes(1);
});
