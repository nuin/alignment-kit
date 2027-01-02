// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser} from '../src/genome-browser';
import {BrowserWorker} from '../src/browser/worker-client';
/** The text of a control without its key hints. */
const txt=(x:Element)=>[...x.childNodes].filter(n=>n.nodeName!=='KBD').map(n=>n.textContent).join('');
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
// Four transcripts of gene SYN4 to SYN6 on synth1, with exon and CDS children on the first.
const SYN=['##gff-version 3',
  'synth1\tsynth\tmRNA\t1206501\t1221000\t.\t-\t.\tID=SYN4-201;Parent=gene:SYN4;biotype=protein_coding',
  'synth1\tsynth\tCDS\t1206501\t1207300\t.\t-\t0\tID=cds1;Parent=SYN4-201',
  'synth1\tsynth\tCDS\t1208901\t1209051\t.\t-\t0\tID=cds2;Parent=SYN4-201',
  'synth1\tsynth\tthree_prime_UTR\t1220851\t1221000\t.\t-\t.\tID=u1;Parent=SYN4-201',
  'synth1\tsynth\tmRNA\t1206901\t1221000\t.\t-\t.\tID=SYN4-202;Parent=gene:SYN4',
  'synth1\tsynth\tmRNA\t1221901\t1223700\t.\t+\t.\tID=SYN6-AS1;Parent=gene:SYN6',
  'synth1\tsynth\tmRNA\t1224601\t1252000\t.\t+\t.\tID=SYN5-201;Parent=gene:SYN5',''].join('\n');
const BND=['##fileformat=VCFv4.2','##contig=<ID=1,length=40000>','##contig=<ID=2,length=12000>','##INFO=<ID=SVTYPE,Number=1,Type=String,Description="SV type">','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO','1\t100\tbnd1\tA\tA]2:500]\t.\tPASS\tSVTYPE=BND',''].join('\n');
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','amp.bam':'amp.bam','amp.bam.csi':'amp.bam.csi','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','crlf.vcf.bgz':'crlf.vcf.bgz','crlf.vcf.bgz.tbi':'crlf.vcf.bgz.tbi','bed3.bed':'bed3.bed','chrom.sizes':'chrom.sizes','syn.sizes':te.encode('synth1\t2000000\n'),'syn.gff3':te.encode(SYN),'bnd.vcf':te.encode(BND)};W=870;
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const track=(name:string)=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name:string)=>track(name).querySelector('[data-sub]')!.textContent!;
  const menu=(name:string)=>$<HTMLElement>(`[role=dialog][aria-label="${name} track menu"]`)!;
  const open=async(name:string)=>{track(name).querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();return menu(name);};
  const states:BrowserState[]=[];b.on('state',s=>states.push(s));
  return {b,el,root,$,$$,btn,track,sub,menu,open,states};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number;id?:number;pt?:string;button?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:o.button??0});
  Object.defineProperties(e,{pointerId:{value:o.id??1},pointerType:{value:o.pt??'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const bam={url:H+'reads.bam',name:'Sample A'},genes={url:H+'genes.gff3.gz',name:'Genes'},vcf={url:H+'variants.vcf',name:'Variants'},bw={url:H+'signal.bw',name:'ATAC'};
const syn={assembly:{chromSizes:H+'syn.sizes'},tracks:[{url:H+'syn.gff3',name:'Genes'}],locus:'synth1:1,204,001-1,228,000'};
const drop=(el:Element,fs:File[],type='drop')=>{
  const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:{files:fs,items:fs.map(f=>({kind:'file',getAsFile:()=>f})),types:['Files']}});el.dispatchEvent(e);return e;
};
const file=(n:string,from=n)=>new File([raw(from)],n);
const ready=(sub:()=>string)=>until(()=>!/^Loading/.test(sub()));

describe('track menu',()=>{
  it('the menu sets height, display mode, color, sort and filters, and removes the track',async()=>{
    const {b,$$,track,sub,open,menu,states,root}=await mk({tracks:[bam,genes],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));
    const m=await open('Sample A');
    expect(m.getAttribute('role')).toBe('dialog');expect(m.hasAttribute('aria-modal')).toBe(false);expect(m.querySelectorAll('[role=menu],[role=menuitem],[role=menuitemcheckbox]')).toHaveLength(0);
    expect(track('Sample A').querySelector('.ak-more')!.getAttribute('aria-haspopup')).toBe('dialog');expect(track('Sample A').querySelector('.ak-more')!.getAttribute('aria-expanded')).toBe('true');
    expect(m.querySelector('[role=heading]')!.textContent).toBe('Sample A');expect(m.textContent).toContain('reads.bam, BAI');
    const by=(t:string)=>[...m.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent===t||x.getAttribute('aria-label')===t||txt(x)===t)!;
    const st=()=>b.getState().tracks.find(t=>t.id===track('Sample A').dataset.id)!;
    const n0=states.length;by('Taller').click();expect(st().height).toBe(206);expect(track('Sample A').style.getPropertyValue('--h')).toBe('206px');expect(states.length).toBe(n0+1);
    by('Lower').click();by('Lower').click();expect(st().height).toBe(186);
    const hf=m.querySelector<HTMLInputElement>('input[aria-label="Height in px"]')!;expect(hf.value).toBe('186');
    hf.value='5000';hf.dispatchEvent(new Event('change',{bubbles:true}));expect(st().height).toBe(1000);expect(hf.value).toBe('1000');
    hf.value='3';hf.dispatchEvent(new Event('change',{bubbles:true}));expect(st().height).toBe(24);
    hf.value='abc';hf.dispatchEvent(new Event('change',{bubbles:true}));expect(st().height).toBe(24);expect(hf.value).toBe('24');
    by('Coverage only').click();expect(st().mode).toBe('density');expect(by('Coverage only').getAttribute('aria-checked')).toBe('true');expect(by('Coverage and reads').getAttribute('aria-checked')).toBe('false');
    by('Coverage and reads').click();expect(st().mode).toBe('expanded');
    by('MAPQ').click();expect(st().colorBy).toBe('mapq');by('Strand').click();
    const sort=m.querySelector('[role=radiogroup][aria-label="Sort at center"]')!;
    [...sort.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent==='Base')!.click();expect(st().sortBy).toBe('base');
    [...sort.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent==='None')!.click();expect('sortBy' in st()).toBe(false);
    for(const [t,k] of [['Hide secondary reads','hideSecondary'],['Hide supplementary reads','hideSupplementary'],['Show soft clips','softClips']] as const){
      const c=by(t);expect(c.getAttribute('role')).toBe('checkbox');expect(c.getAttribute('aria-checked')).toBe('false');expect(c.querySelector('.ak-check')!.hasAttribute('aria-checked')).toBe(false);
      c.click();expect(c.getAttribute('aria-checked')).toBe('true');expect(st()[k]).toBe(true);c.click();expect(k in st()).toBe(false);c.click();
    }
    const vp=by('View as pairs');expect(vp.getAttribute('aria-checked')).toBe('false');vp.click();expect(st().pairs).toBe(true);vp.click();expect('pairs' in st()).toBe(false);
    by('Insert size and orientation').click();expect(st().colorBy).toBe('pairs');by('Strand').click();
    const sq=by('Shade by base quality');expect(sq.getAttribute('aria-checked')).toBe('true');sq.click();expect(st().quality).toBe(false);sq.click();expect('quality' in st()).toBe(false);
    const mq=m.querySelector<HTMLInputElement>('input[aria-label="Minimum MAPQ"]')!;mq.value='20';mq.dispatchEvent(new Event('change',{bubbles:true}));expect(st().minMapq).toBe(20);
    mq.value='-4';mq.dispatchEvent(new Event('change',{bubbles:true}));expect('minMapq' in st()).toBe(false);
    expect(m.textContent).toContain('Unmapped, QC-fail and duplicate reads are never drawn.');
    // Move up and down keep the menu open and change the order; Remove track closes it.
    const order=()=>$$('.ak-track').map(x=>x.getAttribute('aria-label')!.replace(' track',''));
    expect(order()).toEqual(['Sequence','Sample A','Genes']);by('Move down').click();expect(order()).toEqual(['Sequence','Genes','Sample A']);by('Move up').click();by('Move up').click();expect(order()).toEqual(['Sample A','Sequence','Genes']);
    expect(menu('Sample A')).not.toBeNull();by('Remove track').click();expect(order()).toEqual(['Sequence','Genes']);expect(root.querySelector('[role=dialog]')).toBeNull();
    expect(states.length).toBeGreaterThan(n0+10);
  });
  it('the alignment menu holds the rows of the UI spec in order',async()=>{
    const {open,sub}=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));const m=await open('Sample A');
    const rows=[...m.querySelectorAll('[role=radiogroup],[role=checkbox],input,button:not([role])')].map(x=>x.getAttribute('aria-label')??txt(x));
    expect(rows).toEqual(['Lower','Height in px','Taller','Display','Color by','Group by','Sort at center','View as pairs','Shade by base quality','Show junctions','Read height','Hide secondary reads','Hide supplementary reads','Show soft clips','Minimum MAPQ','Tag','Coverage and export','Move up','Move down','Remove track']);
    const labels=(g:string)=>[...m.querySelectorAll(`[role=radiogroup][aria-label="${g}"] [role=radio]`)].map(x=>x.textContent);
    expect(labels('Display')).toEqual(['Coverage and reads','Coverage only']);expect(labels('Color by')).toEqual(['None','Strand','First-of-pair strand','MAPQ','Insert size and orientation','Tag','Base modifications']);expect(labels('Group by')).toEqual(['None','Allele at a position','Tag']);expect(labels('Sort at center')).toEqual(['None','Base','Strand','MAPQ']);
    expect(m.querySelector('[role=radiogroup][aria-label=Display] [aria-checked=true]')!.textContent).toBe('Coverage and reads');expect(m.querySelector('[role=radiogroup][aria-label="Sort at center"] [aria-checked=true]')!.textContent).toBe('None');
    for(const g of ['Color by','Group by'])expect(m.querySelector(`[role=radiogroup][aria-label="${g}"] [aria-checked=true]`)!.textContent).toBe('None');
  });
  it('the feature, signal, variant and sequence menus hold their rows',async()=>{
    const {open,sub,b}=await mk({tracks:[genes,bw,vcf]});for(const n of ['Genes','ATAC','Variants'])await until(()=>!/^Loading/.test(sub(n)));
    const radios=(m:HTMLElement,g:string)=>[...m.querySelectorAll(`[role=radiogroup][aria-label="${g}"] [role=radio]`)].map(x=>x.textContent);
    const st=(name:string)=>b.getState().tracks;
    let m=await open('Genes');expect(m.textContent).toContain('genes.gff3.gz, tabix');expect(radios(m,'Display')).toEqual(['Expanded','Collapsed','Density']);expect(m.textContent).toContain('Density replaces the rows above 5,000 features in view.');
    [...m.querySelectorAll<HTMLElement>('[role=radio]')].find(x=>x.textContent==='Collapsed')!.click();expect(st('Genes').find(t=>t.mode==='collapsed')).toBeDefined();
    m=await open('ATAC');expect(m.textContent).toContain('signal.bw');expect(m.textContent).not.toContain('signal.bw,');
    expect(radios(m,'Summary')).toEqual(['Mean','Max','Min']);expect(radios(m,'Style')).toEqual(['Bars','Line','Points']);expect(radios(m,'Scale')).toEqual(['Auto','Fixed']);
    const field=(l:string)=>m.querySelector<HTMLInputElement>(`input[aria-label="${l}"]`);
    expect(field('Scale minimum')).toBeNull();
    const pick=(t:string)=>[...m.querySelectorAll<HTMLElement>('[role=radio]')].find(x=>x.textContent===t)!;
    pick('Fixed').click();expect(field('Scale minimum')).not.toBeNull();expect(field('Scale maximum')).not.toBeNull();
    const a=field('Scale minimum')!,z=field('Scale maximum')!;a.value='0';a.dispatchEvent(new Event('change',{bubbles:true}));z.value='1.25';z.dispatchEvent(new Event('change',{bubbles:true}));
    const sig=()=>b.getState().tracks.find(t=>t.min===0&&t.max===1.25);expect(sig()).toBeDefined();
    pick('Max').click();pick('Line').click();expect(b.getState().tracks.find(t=>t.summary==='max'&&t.style==='line')).toBeDefined();
    pick('Auto').click();expect(field('Scale minimum')).toBeNull();expect(b.getState().tracks.find(t=>'min' in t||'max' in t)).toBeUndefined();
    m=await open('Variants');expect(radios(m,'Arcs')).toEqual(['Auto','On','Off']);expect([...m.querySelectorAll('[role=radiogroup]')]).toHaveLength(1);expect(m.textContent).toContain('Auto joins breakend pairs and BEDPE rows.');expect([...m.querySelectorAll('button')].map(x=>x.getAttribute('aria-label')??txt(x))).toEqual(['Lower','Taller','Auto','On','Off','Browse and export records','Move up','Move down','Remove track']);
    // axe label-content-name-mismatch: a button with a visible key hint has no aria-label that leaves the hint out; the hint is hidden from the name
    for(const x of m.querySelectorAll<HTMLElement>('button[aria-keyshortcuts]')){expect(x.hasAttribute('aria-label')).toBe(false);expect([...x.querySelectorAll('kbd')].every(k=>k.getAttribute('aria-hidden')==='true')).toBe(true);};
    m=await open('Sequence');expect([...m.querySelectorAll('[role=radiogroup]')]).toHaveLength(1);expect(m.textContent).toContain('ref.2bit');
  });
  it('segmented controls are radiogroups',async()=>{
    const {open,sub}=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));const m=await open('Sample A');
    const g=m.querySelector<HTMLElement>('[role=radiogroup][aria-label="Sort at center"]')!,rs=[...g.querySelectorAll<HTMLElement>('[role=radio]')];
    expect(rs.map(x=>x.getAttribute('aria-checked'))).toEqual(['true','false','false','false']);expect(rs.map(x=>x.tabIndex)).toEqual([0,-1,-1,-1]);
    rs[0].focus();key(rs[0],'ArrowRight');expect(document.activeElement).toBe(rs[1]);expect(rs[1].getAttribute('aria-checked')).toBe('true');expect(rs[0].getAttribute('aria-checked')).toBe('false');expect(rs[1].tabIndex).toBe(0);
    key(rs[1],'ArrowLeft');expect(document.activeElement).toBe(rs[0]);expect(rs[0].getAttribute('aria-checked')).toBe('true');
    key(rs[0],'ArrowLeft');expect(document.activeElement).toBe(rs[3]);
  });
  it('the root takes focus when a press lands on a control that takes none, so Esc still reaches it in Safari',async()=>{
    const {root,track,sub}=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));
    expect(root.getAttribute('tabindex')).toBe('-1');
    track('Sample A').querySelector<HTMLElement>('.ak-more')!.click();await panelLoaded();await frame();expect(root.querySelector('[role=dialog]')).not.toBeNull();
    // Safari leaves focus on the root after a press on a button; the keydown then starts at the root.
    root.focus();expect(document.activeElement).toBe(root);key(root,'Escape');expect(root.querySelector('[role=dialog]')).toBeNull();
    // the root is not a Tab stop
    expect(root.matches('[tabindex="0"]')).toBe(false);
  });
  it('opening focuses the first control, Tab stays in order, Esc closes and returns focus, Enter opens',async()=>{
    const {root,track,open,sub,states}=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));
    const more=track('Sample A').querySelector<HTMLElement>('.ak-more')!;
    // Enter on the button opens the menu once, whatever the default action of the key does.
    const e=key(more,'Enter');expect(e.defaultPrevented).toBe(true);await panelLoaded();await frame();const m=root.querySelector<HTMLElement>('[role=dialog]')!;expect(m.getAttribute('aria-label')).toBe('Sample A track menu');
    expect(document.activeElement).toBe(m.querySelector('button'));expect(document.activeElement!.getAttribute('aria-label')).toBe('Lower');
    const ctrls=[...m.querySelectorAll<HTMLElement>('button,input')].filter(x=>x.tabIndex>=0);expect(ctrls[0].getAttribute('aria-label')).toBe('Lower');
    // Tab is the browser's: every control that is not a roving radio is a stop, and each group is one stop.
    expect(ctrls.filter(x=>x.getAttribute('role')==='radio')).toHaveLength(6);
    const groups=[...m.querySelectorAll<HTMLElement>('[role=radiogroup]')];expect(groups.length).toBeGreaterThan(0);
    for(const g of groups)expect([...g.querySelectorAll<HTMLElement>('[role=radio]')].map(r=>r.tabIndex).sort()).toEqual([...Array(g.querySelectorAll('[role=radio]').length-1).fill(-1),0]);
    // Tab order is DOM order: each stop follows the one before it in the document.
    const all=[...m.querySelectorAll<HTMLElement>('*')];expect(ctrls.map(x=>all.indexOf(x))).toEqual(ctrls.map(x=>all.indexOf(x)).sort((p,q)=>p-q));
    const n=states.length;key(document.activeElement!,'Escape');expect(root.querySelector('[role=dialog]')).toBeNull();expect(document.activeElement).toBe(more);expect(more.getAttribute('aria-expanded')).toBe('false');expect(states.length).toBe(n);
    more.click();await panelLoaded();expect(root.querySelector('[role=dialog]')).not.toBeNull();more.click();
  });
  it('a press outside closes the menu and a second menu replaces the first',async()=>{
    const {root,open,sub,track}=await mk({tracks:[bam,genes],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(sub('Sample A')));
    await open('Sample A');await open('Genes');expect(root.querySelectorAll('[role=dialog]')).toHaveLength(1);expect(root.querySelector('[role=dialog]')!.getAttribute('aria-label')).toBe('Genes track menu');
    ptr(track('Sample A'),'pointerdown');expect(root.querySelector('[role=dialog]')).toBeNull();
  });
  it('a narrow root shows the menu as a bottom sheet over a scrim, and a wide one as a popover',async()=>{
    W=400;const n=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(n.sub('Sample A')));await n.open('Sample A');
    expect(n.root.querySelector('[class~="gb:bg-scrim"]')).not.toBeNull();expect(n.root.style.getPropertyValue('--ak-vh')).not.toBe('');
    key(document.activeElement!,'Escape');expect(n.root.querySelector('[class~="gb:bg-scrim"]')).toBeNull();expect(n.root.style.getPropertyValue('--ak-vh')).toBe('');
    W=870;const w=await mk({tracks:[bam],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(w.sub('Sample A')));await w.open('Sample A');expect(w.root.querySelector('[class~="gb:bg-scrim"]')).toBeNull();
  });
});

describe('resize and reorder',()=>{
  it('dragging the bottom edge resizes',async()=>{
    const {track,b}=await mk({tracks:[{...genes}]});const t=track('Genes'),edge=t.querySelector<HTMLElement>('.ak-edge')!;
    expect(edge.getAttribute('role')).toBe('separator');expect(b.getState().tracks.find(x=>x.height===70)).toBeDefined();
    ptr(edge,'pointerdown',{y:100});ptr(edge,'pointermove',{y:180});expect(edge.textContent).toBe('150 px');expect(t.style.getPropertyValue('--h')).toBe('150px');
    ptr(edge,'pointermove',{y:5000});expect(edge.textContent).toBe('1000 px');ptr(edge,'pointermove',{y:-5000});expect(edge.textContent).toBe('24 px');
    ptr(edge,'pointermove',{y:180});ptr(edge,'pointerup',{y:180});expect(edge.textContent).toBe('');expect(b.getState().tracks.find(x=>x.height===150)).toBeDefined();
  });
  it('a resize emits state once, when the drag ends',async()=>{
    const {track,states}=await mk({tracks:[genes]});const edge=track('Genes').querySelector<HTMLElement>('.ak-edge')!,n=states.length;
    ptr(edge,'pointerdown',{y:100});ptr(edge,'pointermove',{y:140});ptr(edge,'pointermove',{y:150});expect(states.length).toBe(n);ptr(edge,'pointerup',{y:150});expect(states.length).toBe(n+1);
  });
  it('dragging the label and Alt+Up or Alt+Down reorder',async()=>{
    const {b,$$,$,track,states,root}=await mk({tracks:[genes,bw],locus:'chr1:1-2000'});
    const order=()=>$$('.ak-track').map(x=>x.getAttribute('aria-label')!.replace(' track',''));expect(order()).toEqual(['Sequence','Genes','ATAC']);
    const t=track('Genes'),grip=t.querySelector<HTMLElement>('.ak-grip')!;expect(grip).not.toBeNull();const n=states.length;
    ptr(grip,'pointerdown',{y:100});ptr(grip,'pointermove',{y:600});
    expect(t.hasAttribute('data-drag')).toBe(true);expect(t.style.opacity).toBe('1');expect(t.style.getPropertyValue('--ak-dy')).toBe('500px');expect($$('.ak-dropline')).toHaveLength(1);
    ptr(grip,'pointermove',{y:-600});expect($$('.ak-dropline')).toHaveLength(1);
    ptr(grip,'pointermove',{y:600});ptr(grip,'pointerup',{y:600});
    expect(t.hasAttribute('data-drag')).toBe(false);expect(t.style.getPropertyValue('--ak-dy')).toBe('');expect($$('.ak-dropline')).toHaveLength(0);expect(order()).toEqual(['Sequence','ATAC','Genes']);expect(states.length).toBe(n+1);
    // Dropped where it started: no move, no event.
    ptr(grip,'pointerdown',{y:100});ptr(grip,'pointermove',{y:100});ptr(grip,'pointerup',{y:100});expect(order()).toEqual(['Sequence','ATAC','Genes']);expect(states.length).toBe(n+1);
    // A cancelled drag drops the line and the offset.
    ptr(grip,'pointerdown',{y:100});ptr(grip,'pointermove',{y:-600});ptr(grip,'pointercancel');expect($('.ak-dropline')).toBeNull();expect(order()).toEqual(['Sequence','ATAC','Genes']);
    t.focus();key(t,'ArrowUp',{altKey:true});expect(order()).toEqual(['Sequence','Genes','ATAC']);expect(document.activeElement).toBe(t);
    key(t,'ArrowUp',{altKey:true});key(t,'ArrowUp',{altKey:true});expect(order()).toEqual(['Genes','Sequence','ATAC']);key(t,'ArrowDown',{altKey:true});expect(order()).toEqual(['Sequence','Genes','ATAC']);
    key(track('ATAC'),'ArrowDown',{altKey:true});expect(order()).toEqual(['Sequence','Genes','ATAC']);
    // Without Alt the arrow keys still pan.
    const l0=b.getState().locus;key(t,'ArrowRight');expect(b.getState().locus).not.toBe(l0);expect(order()).toEqual(['Sequence','Genes','ATAC']);
  });
});

describe('selector',()=>{
  it('shows and hides tracks, adds a track by URL and adds local files',async()=>{
    files['sampleB.bam']='amp.bam';files['sampleB.bam.csi']='amp.bam.csi';
    const {b,root,$,$$,btn,track,sub,states}=await mk({tracks:[genes,bam,{url:H+'amp.bam',name:'Sample B'},bw,{url:H+'crlf.vcf.bgz',name:'Variants'}],locus:'chr1:1-2000'});
    for(const n of ['Genes','Sample A','Sample B','ATAC','Variants'])await until(()=>!/^Loading/.test(sub(n)));
    btn('Tracks').click();await panelLoaded();await frame();const s=$('[role=dialog][aria-label=Tracks]')!;expect(s).not.toBeNull();expect(s.hasAttribute('aria-modal')).toBe(false);
    const rows=[...s.querySelectorAll<HTMLElement>('li')].filter(x=>x.querySelector('[role=checkbox]'));
    expect(rows.map(x=>x.querySelector('[role=checkbox]')!.getAttribute('aria-label'))).toEqual(['Show Sequence','Show Genes','Show Sample A','Show Sample B','Show ATAC','Show Variants']);
    const fm=(r:HTMLElement)=>r.querySelector('[data-format]')!.textContent;expect(rows.map(fm)).toEqual(['2bit','GFF3, tabix','BAM, BAI','BAM, CSI','BigWig','VCF, tabix']);
    expect(rows[1].querySelector('[data-name]')!.textContent).toBe('Genes');expect(s.textContent).toContain('6 of 6 shown');
    const show=(n:string)=>s.querySelector<HTMLElement>(`[role=checkbox][aria-label="Show ${n}"]`)!;
    expect(show('ATAC').getAttribute('aria-checked')).toBe('true');const n0=states.length;show('ATAC').click();expect(show('ATAC').getAttribute('aria-checked')).toBe('false');expect(track('ATAC')).toBeUndefined();expect(s.textContent).toContain('5 of 6 shown');expect(states.length).toBe(n0+1);
    expect(b.getState().tracks.find(t=>!t.visible)).toBeDefined();
    // The shown state is an attribute on the name; its class list stays the same.
    const nm=(n:string)=>show(n).closest('li')!.querySelector<HTMLElement>('[data-name]')!;expect(nm('ATAC').hasAttribute('data-off')).toBe(true);expect(nm('Genes').hasAttribute('data-off')).toBe(false);expect(nm('ATAC').className).toBe(nm('Genes').className);
    show('ATAC').click();expect(track('ATAC')).toBeDefined();expect($$('.ak-track').map(x=>x.getAttribute('aria-label')!.replace(' track','')).indexOf('ATAC')).toBe(4);
    // A track menu opens from its row.
    s.querySelector<HTMLElement>('[aria-label="Genes track menu"]')!.click();await panelLoaded();await frame();expect($('[role=dialog][aria-label="Genes track menu"]')).not.toBeNull();key(document.activeElement!,'Escape');
    // Add by URL.
    const url=s.querySelector<HTMLInputElement>('input[aria-label="Track URL"]')!;url.value=H+'bed3.bed';url.dispatchEvent(new Event('input',{bubbles:true}));expect(s.textContent).not.toContain('bed3.bed.bai');
    [...s.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent==='Add')!.click();await until(()=>track('bed3.bed'));expect(url.value).toBe('');expect(s.textContent).toContain('7 of 7 shown');expect(show('bed3.bed')).not.toBeUndefined();
    // Add by files: a BAM takes its BAI, in any order.
    const z=s.querySelector<HTMLElement>('.ak-drop')!;drop(z,[file('s.bam.bai','reads.bam.bai'),file('s.bam','reads.bam')]);await until(()=>track('s.bam'));
    expect($$('.ak-track').filter(x=>x.getAttribute('aria-label')!.startsWith('s.bam'))).toHaveLength(1);await until(()=>/^BAM, depth/.test(sub('s.bam')));expect(show('s.bam').closest('li')!.querySelector('[data-format]')!.textContent).toBe('BAM, BAI');
    expect(root.querySelector('[role=dialog][aria-label=Tracks]')).not.toBeNull();
  });
  it('the URL hint reads the same idle and typed',async()=>{
    const {$,btn}=await mk();btn('Tracks').click();await panelLoaded();await frame();const hint=()=>$('input[aria-label="Track URL"]')!.closest('div')!.parentElement!.querySelector('p.gb\\:text-xs')!.textContent;
    expect(hint()).toBe('The file name sets the type. The index is read from the same folder: sampleD.bam.bai.');
    const u=$('input[aria-label="Track URL"]') as HTMLInputElement;u.value='https://x/y.bam';u.dispatchEvent(new Event('input'));expect(hint()).toBe('The file name sets the type. The index is read from the same folder: y.bam.bai.');
  });
  it('a drag over the panel sets data-over on .ak-drop',async()=>{
    const {$,btn,root}=await mk();btn('Tracks').click();await panelLoaded();await frame();const z=$('.ak-drop')!;expect(z.hasAttribute('data-over')).toBe(false);expect(z.textContent).toContain('Drop data files with their index files');
    const e=drop(z,[file('a.bam','reads.bam'),file('a.bam.bai','reads.bam.bai')],'dragover');expect(e.defaultPrevented).toBe(true);
    expect(z.hasAttribute('data-over')).toBe(true);expect(z.textContent).toContain('Drop to add 1 track');const cls=z.className;expect(z.textContent).toContain('a.bam with a.bam.bai');
    z.dispatchEvent(new Event('dragleave',{bubbles:true}));expect(z.hasAttribute('data-over')).toBe(false);expect(z.className).toBe(cls);expect(cls).toContain('gb:py-3 gb:data-over:py-4');expect(z.textContent).toContain('Drop data files');
    drop(z,[file('a.bam','reads.bam'),file('a.bam.bai','reads.bam.bai'),file('b.bw','signal.bw')],'dragover');expect(z.textContent).toContain('Drop to add 2 tracks');
    // The names are hidden from a page until the drop: the text then says only that files are coming.
    const hid=new Event('dragover',{bubbles:true,cancelable:true});Object.defineProperty(hid,'dataTransfer',{value:{files:[],items:[{kind:'file',getAsFile:()=>null}],types:['Files']}});z.dispatchEvent(hid);expect(z.hasAttribute('data-over')).toBe(true);expect(z.textContent).toContain('Drop to add tracks');
    drop(z,[file('a.bam','reads.bam'),file('a.bam.bai','reads.bam.bai')]);expect(z.hasAttribute('data-over')).toBe(false);
    // A drop that is not files is ignored.
    const t=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(t,'dataTransfer',{value:{files:[],items:[],types:['text/plain']}});expect(()=>root.dispatchEvent(t)).not.toThrow();
  });
  it('a drop of several files adds paired tracks, and a sequence file becomes the sequence',async()=>{
    const asm=vi.spyOn(BrowserWorker.prototype,'assembly');
    const {b,root,$$,track}=await mk({assembly:{chromSizes:H+'chrom.sizes'},tracks:[genes]});asm.mockClear();
    drop(root,[file('x.bam.bai','reads.bam.bai'),file('x.bam','reads.bam'),file('y.bw','signal.bw'),file('ref.2bit')]);
    await until(()=>track('ref.2bit')&&track('x.bam')&&track('y.bw'));expect($$('.ak-track').map(x=>x.getAttribute('aria-label')!.replace(' track',''))).toEqual(['Genes','x.bam','y.bw','ref.2bit']);
    await until(()=>asm.mock.calls.length>0);expect(asm.mock.calls[0][0].ref).toBe(track('ref.2bit').dataset.id);
    // A second sequence file does not replace it.
    const n=asm.mock.calls.length;drop(root,[file('ref2.2bit','ref.2bit')]);await until(()=>track('ref2.2bit'));await frame();expect(asm.mock.calls.length).toBe(n);expect(b.getState().tracks).toHaveLength(5);
    // With an assembly sequence from the start, a dropped one is an ordinary track.
    const w=await mk();asm.mockClear();drop(w.root,[file('other.2bit','ref.2bit')]);await until(()=>w.track('other.2bit'));await frame();expect(asm).not.toHaveBeenCalled();
    // A track added with addTrack becomes the sequence in the same way.
    const a=await mk({assembly:{chromSizes:H+'chrom.sizes'}});asm.mockClear();const id=await a.b.addTrack({url:H+'ref.2bit',name:'Ref'});expect(asm.mock.calls.at(-1)![0].ref).toBe(id);
    a.b.removeTrack(id);expect(asm.mock.calls.at(-1)![0].ref).toBeUndefined();
  });
  it('local files from a restored session wait in their own rows',async()=>{
    const {btn,$,track,sub}=await mk({tracks:[genes,{local:'sampleC.bam',id:'c1',name:'Sample C'},{local:'peaks.bed',id:'c2',name:'Peaks'}],locus:'chr1:1-2000'});
    btn('Tracks').click();await panelLoaded();await frame();const s=$('[role=dialog][aria-label=Tracks]')!;expect(s.textContent).toContain('2 local files to reopen');expect(s.textContent).toMatch(/\d of \d shown/);
    const rows=[...s.querySelectorAll<HTMLElement>('[data-local]')];expect(rows).toHaveLength(2);expect(rows[0].textContent).toContain('Sample C');expect(rows[0].textContent).toContain('sampleC.bam with sampleC.bam.bai');
    expect([...rows[0].querySelectorAll('button')].map(x=>x.textContent)).toEqual(['Choose file']);
    const input=rows[0].querySelector<HTMLInputElement>('input[type=file]')!;Object.defineProperty(input,'files',{value:[file('sampleC.bam','reads.bam'),file('sampleC.bam.bai','reads.bam.bai')],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>track('Sample C'));expect(track('Sample C').dataset.id).toBe('c1');expect(s.textContent).toContain('1 local file to reopen');expect(s.querySelectorAll('[data-local]')).toHaveLength(1);
    await until(()=>/^BAM, depth/.test(sub('Sample C')));
    const last=s.querySelector<HTMLInputElement>('[data-local] input[type=file]')!;Object.defineProperty(last,'files',{value:[file('peaks.bed','bed3.bed')],configurable:true});last.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>track('Peaks'));expect(s.textContent).not.toContain('local file');
  });
});

describe('keyboard and detail panel',()=>{
  const ready4=async(m:Awaited<ReturnType<typeof mk>>)=>{await until(()=>/4 in view/.test(m.sub('Genes')));};
  it('the keyboard reaches the detail panel',async()=>{
    const m=await mk(syn),{root,$,track}=m;await ready4(m);const t=track('Genes'),sr=root.querySelector<HTMLElement>('.ak-sr[aria-live=polite]')!;expect(sr).not.toBeNull();
    t.focus();key(t,']');expect(sr.textContent).toBe('SYN4-201, mRNA, synth1:1,206,501-1,221,000, item 1 of 4');
    key(t,']');expect(sr.textContent).toBe('SYN4-202, mRNA, synth1:1,206,901-1,221,000, item 2 of 4');key(t,']');key(t,']');expect(sr.textContent).toContain('SYN5-201');expect(sr.textContent).toContain('item 4 of 4');
    key(t,']');expect(sr.textContent).toContain('item 4 of 4');key(t,'[');expect(sr.textContent).toContain('SYN6-AS1, mRNA, synth1:1,221,901-1,223,700, item 3 of 4');
    key(t,'[');key(t,'[');key(t,'[');expect(sr.textContent).toContain('item 1 of 4');
    expect($('.ak-detail')).toBeNull();key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;expect(d).not.toBeNull();expect(d.contains(document.activeElement)).toBe(true);
    await until(()=>d.querySelector('table'));expect(d.querySelector('[role=heading]')!.textContent).toBe('SYN4-201');
    // The view did not move.
    expect(m.b.getLocus()).toEqual({contig:'synth1',start:1204001,end:1228000});
    // Esc closes the panel and focus returns to the track; a second Esc clears the current item.
    key(document.activeElement!,'Escape');expect($('.ak-detail')).toBeNull();expect(document.activeElement).toBe(t);key(t,'Escape');key(t,']');expect(sr.textContent).toContain('item 1 of 4');
  });
  it('the locus box and setLocus take the name or ID of a feature a shown track holds',async()=>{
    // A GFF line with neither ID nor Name gives a feature whose name is empty.
    files['anon.gff3']=te.encode('##gff-version 3\nsynth1\tsynth\tregion\t1210001\t1210100\t.\t+\t.\tNote=x\n');
    const m=await mk({...syn,tracks:[...syn.tracks,{url:H+'anon.gff3',name:'Anon'}]}),{b,$,track}=m;await ready4(m);await until(()=>/1 in view/.test(m.sub('Anon')));const input=$<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
    input.focus();input.value='syn4-201';key(input,'Enter');expect(b.getLocus()).toEqual({contig:'synth1',start:1206501,end:1221000});expect(input.hasAttribute('aria-invalid')).toBe(false);
    input.focus();input.value='SYN9-201';key(input,'Enter');expect(input.getAttribute('aria-invalid')).toBe('true');expect(input.getAttribute('aria-describedby')).toBeTruthy();expect(m.root.textContent).toContain('No contig or feature named SYN9-201');expect(b.getLocus().start).toBe(1206501);
    // Empty text names nothing, though a feature without a Name has an empty name.
    input.focus();input.value='  ';key(input,'Enter');expect(input.getAttribute('aria-invalid')).toBe('true');expect(b.getLocus().start).toBe(1206501);expect(()=>b.setLocus('  ')).toThrow(/No contig or feature named/);
    b.setLocus('SYN5-201');expect(b.getLocus()).toEqual({contig:'synth1',start:1224601,end:1252000});
    // A hidden track lends no names.
    b.setState({...b.getState(),tracks:b.getState().tracks.map(t=>t.id===track('Genes').dataset.id?{...t,visible:false}:t)});expect(()=>b.setLocus('SYN4-201')).toThrow(/No contig or feature named SYN4-201/);
  });
  it('the first press takes the item nearest the center line and Enter without one takes the first in view',async()=>{
    const m=await mk({...syn,locus:'synth1:1,222,001-1,226,000'}),{root,track}=m;await until(()=>/2 in view/.test(m.sub('Genes')));const t=track('Genes'),sr=root.querySelector<HTMLElement>('.ak-sr')!;
    // The center, 1,224,000, is 300 bp from SYN6-AS1 (ends 1,223,700) and 600 bp from SYN5-201 (starts 1,224,601).
    t.focus();key(t,'[');expect(sr.textContent).toBe('SYN6-AS1, mRNA, synth1:1,221,901-1,223,700, item 1 of 2');key(t,']');expect(sr.textContent).toContain('SYN5-201, mRNA, synth1:1,224,601-1,252,000, item 2 of 2');
    key(t,'Escape');expect(sr.textContent).toBe('');key(t,'Escape');
    const n=await mk(syn);await ready4(n);const u=n.track('Genes');u.focus();key(u,'Enter');await panelLoaded();await frame();expect(n.$('.ak-detail')).not.toBeNull();
    await until(()=>n.$('.ak-detail')!.querySelector('[role=heading]')!.textContent==='SYN4-201');
  });
  it('[ and ] step only through items the track draws',async()=>{
    // At 24 px the track shows its first row only: SYN4-202, in the second row, is hidden.
    const m=await mk({...syn,tracks:[{url:H+'syn.gff3',name:'Genes',height:24}]}),{root,track}=m;await ready4(m);const t=track('Genes'),sr=root.querySelector<HTMLElement>('.ak-sr')!;
    expect(t.querySelector('[data-hidden]')!.textContent).toContain('+1 rows hidden');
    t.focus();const said:string[]=[];key(t,'[');for(let i=0;i<4;i++){key(t,'[');}said.push(sr.textContent!);for(let i=0;i<4;i++){key(t,']');said.push(sr.textContent!);}
    expect(said.every(x=>/of 3$/.test(x))).toBe(true);expect(said.some(x=>x.startsWith('SYN4-202'))).toBe(false);expect(said.at(-1)).toContain('SYN5-201');
    // Reads in 1 px rows are drawn with a hit, so the keyboard reaches them (UI spec section 9); rows below the track height are not.
    const r=await mk({tracks:[{...bam,height:60}],locus:'chr1:1-2000'});await until(()=>/^BAM, depth/.test(r.sub('Sample A')));const u=r.track('Sample A'),rs=r.root.querySelector<HTMLElement>('.ak-sr')!;
    await until(()=>u.querySelector('[data-hidden]'));u.focus();key(u,']');expect(rs.textContent).toMatch(/, read, chr1:[\d,]+-[\d,]+, item \d+ of \d+$/);key(u,'Enter');await until(()=>r.$('.ak-detail'));
  });
  it('a click on a feature opens its detail and moves nothing else',async()=>{
    const m=await mk(syn),{$,track,b}=m;await ready4(m);const body=track('Genes').querySelector<HTMLElement>('.ak-body')!;
    // SYN4-201 is the first row, centered on y 24 and 90 px from the left edge.
    ptr(body,'pointerdown',{x:300,y:24});ptr(body,'pointerup',{x:300,y:24});await panelLoaded();await frame();const d=$('.ak-detail')!;expect(d).not.toBeNull();
    await until(()=>d.querySelector('[role=heading]')!.textContent==='SYN4-201'&&d.querySelector('table'));expect(b.getLocus()).toEqual({contig:'synth1',start:1204001,end:1228000});
    // A press that moves is a pan, and a press on empty space opens nothing new.
    ptr(body,'pointerdown',{x:300,y:60});ptr(body,'pointerup',{x:300,y:60});expect(d.querySelector('[role=heading]')!.textContent).toBe('SYN4-201');
    ptr(body,'pointerdown',{x:300,y:24});ptr(body,'pointermove',{x:200,y:24});ptr(body,'pointerup',{x:200,y:24});expect(b.getLocus().start).not.toBe(1204001);
    // Pressing elsewhere in the browser leaves the panel open; Esc and the close button close it.
    ptr(track('Genes'),'pointerdown',{x:5,y:5});expect($('.ak-detail')).toBe(d);key(d.querySelector('button')!,'Escape');expect($('.ak-detail')).toBeNull();
  });
  it('the detail panel sets file text with textContent',async()=>{
    files['n.bed']=te.encode('chr1\t100\t500\t<img src=x onerror=alert(1)>\n');
    const {b,root,$,track,sub}=await mk({tracks:[{url:H+'n.bed',name:'Beds'}],locus:'chr1:1-1000'});
    await until(()=>/1 in view/.test(sub('Beds')));const t=track('Beds');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();
    await until(()=>$('.ak-detail')!.querySelector('[role=heading]')!.textContent==='<img src=x onerror=alert(1)>');expect(root.querySelectorAll('img')).toHaveLength(0);expect(b.getLocus().contig).toBe('chr1');
    expect($('.ak-detail')!.querySelector('[role=heading]')!.innerHTML).toBe('&lt;img src=x onerror=alert(1)&gt;');
  });
  it('the detail header holds the feature name as a heading, a subtitle, Zoom to feature and Copy location',async()=>{
    const write=vi.fn(async()=>{});Object.defineProperty(navigator,'clipboard',{value:{writeText:write},configurable:true});
    const m=await mk(syn),{b,$,track}=m;await ready4(m);const t=track('Genes');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;await until(()=>d.querySelector('table'));
    const head=d.querySelector('[role=heading]')!;expect(head.textContent).toBe('SYN4-201');expect(d.textContent).toContain('mRNA of gene SYN4, minus strand');
    const by=(x:string)=>[...d.querySelectorAll<HTMLElement>('button')].find(y=>y.textContent===x||y.getAttribute('aria-label')===x)!;
    by('Copy location').click();expect(write).toHaveBeenCalledWith('synth1:1,206,501-1,221,000');
    by('Zoom to feature').click();expect(b.getLocus()).toEqual({contig:'synth1',start:1206501,end:1221000});
    by('Close detail').click();expect($('.ak-detail')).toBeNull();
    // Without a clipboard the button still works: it says what to press.
    Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});key(t,'Enter');await panelLoaded();await frame();await until(()=>$('.ak-detail')!.querySelector('table'));
    [...$('.ak-detail')!.querySelectorAll<HTMLElement>('button')].find(y=>y.textContent==='Copy location')!.click();expect($('.ak-detail')!.textContent).toContain('Press Ctrl+C or Cmd+C to copy.');
  });
  it('feature detail queries the full extent and lists every child',async()=>{
    const detail=vi.spyOn(BrowserWorker.prototype,'detail');
    const m=await mk({...syn,locus:'synth1:1,206,001-1,207,000'}),{$,track}=m;await until(()=>/in view/.test(m.sub('Genes')));const t=track('Genes');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;await until(()=>d.querySelector('table'));
    expect(detail).toHaveBeenCalledTimes(1);expect(detail.mock.calls[0][1]).toMatchObject({start:1206500,end:1221000,contig:'synth1'});
    const rows=[...d.querySelectorAll('table tbody tr')].map(r=>[...r.children].map(c=>c.textContent));
    expect(rows).toEqual([['CDS','1,206,501','1,207,300','800'],['CDS','1,208,901','1,209,051','151'],['three_prime_UTR','1,220,851','1,221,000','150']]);
    expect([...d.querySelectorAll('table thead th')].map(x=>x.textContent)).toEqual(['Type','Start','End','bp']);expect(d.textContent).toContain('Children, all 3');
    expect(d.textContent).toContain('synth1:1,206,501-1,221,000');expect(d.textContent).toContain('14,500 bp');expect(d.textContent).toContain('2 parts, 951 bp');
    expect(d.textContent).toContain('Attributes, as given in syn.gff3');const attrs=[...d.querySelectorAll('code')].map(x=>x.textContent);expect(attrs).toContain('biotype');expect(attrs).toContain('protein_coding');expect(attrs).toContain('gene:SYN4');
    expect(d.querySelector('[role=group][aria-label="Fields of SYN4-201"]')!.getAttribute('tabindex')).toBe('0');
    // A second item replaces the content of the open panel.
    key(t,']');key(t,'Enter');await until(()=>d.querySelector('[role=heading]')!.textContent==='SYN4-202');expect($('.ak-detail')).toBe(d);expect(detail).toHaveBeenCalledTimes(2);
  });
  it('variant detail lists INFO keys with their descriptions',async()=>{
    const m=await mk({tracks:[vcf],locus:'chr1:1-2000'}),{$,track}=m;await until(()=>/record/.test(m.sub('Variants')));const t=track('Variants');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;
    await until(()=>d.querySelector('table'));expect(d.querySelector('[role=heading]')!.textContent).toBe('snv1');expect(d.textContent).toContain('snv, A to C');
    const rows=[...d.querySelectorAll('table tbody tr')].map(r=>[...r.children].map(c=>c.textContent));expect(rows).toContainEqual(['DP','30','Depth']);expect(rows).toContainEqual(['AF','0.25','Allele frequency']);
    {const sm=d.querySelector('[aria-label=Samples]');if(sm){expect(sm.getAttribute('tabindex')).toBe('0');expect(sm.getAttribute('role')).toBe('group');}}expect(d.textContent).toContain('chr1:1,000');expect(d.textContent).toContain('60');expect(d.textContent).toContain('PASS');expect(d.textContent).not.toMatch(/pathogenic|benign/i);
  });
  it('a BND mate link moves the view',async()=>{
    const m=await mk({tracks:[{url:H+'bnd.vcf',name:'SV'}],locus:'chr1:1-1000'}),{b,$,track}=m;await until(()=>/record/.test(m.sub('SV')));const t=track('SV');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;
    await until(()=>d.querySelector('a'));const a=d.querySelector<HTMLAnchorElement>('a')!;expect(a.textContent).toBe('chr2:500');a.click();expect(b.getLocus().contig).toBe('chr2');const l=b.getLocus();expect(l.start).toBeLessThanOrEqual(500);expect(l.end).toBeGreaterThanOrEqual(500);
  });
  it('read detail decodes the flag to words',async()=>{
    const m=await mk({tracks:[bam],locus:'chr1:1-10'}),{$,track}=m;await until(()=>/depth/.test(m.sub('Sample A')));const t=track('Sample A');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();const d=$('.ak-detail')!;
    await until(()=>/Flag/.test(d.textContent!));expect(d.querySelector('[role=heading]')!.textContent).toBe('r1825');expect(d.textContent).toContain('150 bp read, plus strand');
    expect(d.textContent).toContain('paired, proper pair, mate reverse strand, first in pair');expect(d.textContent).toContain('150M');expect(d.textContent).toContain('chr1:5-154');
    const mate=[...d.querySelectorAll('a')].find(x=>/chr1:107/.test(x.textContent!));expect(mate).toBeDefined();
  });
  it('a detail that finds nothing says so, and a failed one shows the message',async()=>{
    const m=await mk(syn),{$,track}=m;await ready4(m);const t=track('Genes');t.focus();
    vi.spyOn(BrowserWorker.prototype,'detail').mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('boom'));
    key(t,']');key(t,'Enter');await panelLoaded();await frame();await until(()=>$('.ak-detail')!.textContent!.includes('No details found'));
    key(t,'Enter');await until(()=>$('.ak-detail')!.textContent!.includes('boom'));
  });
  it('the detail panel is a sheet under 560 px and closes with the track',async()=>{
    W=400;const m=await mk(syn);await ready4(m);const t=m.track('Genes');t.focus();key(t,']');key(t,'Enter');await panelLoaded();await frame();expect(m.$('.ak-detail')).not.toBeNull();expect(m.root.style.getPropertyValue('--ak-vh')).not.toBe('');
    expect(m.$('.ak-detail > .ak-grab')).not.toBeNull();
    m.b.removeTrack(t.dataset.id!);expect(m.$('.ak-detail')).toBeNull();expect(m.root.style.getPropertyValue('--ak-vh')).toBe('');
  });
});

describe('state',()=>{
  it('getState lists every track in order with its options, hidden ones included, and no names or URLs',async()=>{
    const {b,btn,$,sub}=await mk({tracks:[{...bam,height:150,colorBy:'mapq'},{...genes,visible:false}],locus:'chr1:101-200'});await until(()=>/^BAM/.test(sub('Sample A')));
    const s=b.getState();expect(s.v).toBe(1);expect(s.locus).toBe('chr1:101-200');expect(s.tracks).toHaveLength(3);expect(s.tracks[1]).toMatchObject({visible:true,height:150,colorBy:'mapq'});expect(s.tracks[2]).toMatchObject({visible:false});
    expect(JSON.stringify(s)).not.toMatch(/h\.test|reads\.bam|Sample/);btn('Tracks').click();await panelLoaded();expect($('[role=dialog]')).not.toBeNull();
  });
  it('a moved view emits one state a moment after the last move, and setState emits one',async()=>{
    const {b,states}=await mk({tracks:[genes,bw],locus:'chr1:1-2000'}),rest=()=>new Promise(r=>setTimeout(r,300));await rest();const n=states.length;
    b.setLocus('chr1:101-600');b.setLocus('chr1:201-700');expect(states.length).toBe(n);await rest();
    expect(states.length).toBe(n+1);expect(states[n].locus).toBe('chr1:201-700');expect(states[n]).toEqual(b.getState());
    const s=b.getState();b.setState({...s,locus:'chr1:301-900',tracks:s.tracks.map((t,i)=>({...t,height:t.height+10,visible:i!==2,...(i===1?{mode:'collapsed'}:{})}))});
    expect(states.length).toBe(n+2);expect(states[n+1]).toEqual(b.getState());expect(states[n+1].locus).toBe('chr1:301-900');expect(states[n+1].tracks[2].visible).toBe(false);
    await rest();expect(states.length).toBe(n+2);
  });
});
