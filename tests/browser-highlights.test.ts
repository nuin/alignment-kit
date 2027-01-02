// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {panelLoaded} from './lazy-helpers';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type BrowserState,type GenomeBrowser,type Highlight} from '../src/genome-browser';
import {LIGHT as c} from '../src/browser/colors';
import {checkConfig} from '../src/browser/config';
import {drawRuler} from '../src/browser/draw/ruler';
import {MSG} from '../src/browser/msgs';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {cleanState,readHash,stateText,writeHash} from '../src/browser/session';
import type {SequenceData} from '../src/browser/data/types';
import type {BrowserTrackError} from '../src/formats/errors';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),te=new TextEncoder();
const H='https://h.test/';
let files:Record<string,string|Uint8Array>={},W=870,made:{b:GenomeBrowser;el:HTMLElement}[]=[];
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
const SYN=['##gff-version 3',
  'synth1\tsynth\tmRNA\t1206501\t1221000\t.\t-\t.\tID=SYN4-201;Parent=gene:SYN4',
  'synth1\tsynth\tmRNA\t1221901\t1223700\t.\t+\t.\tID=SYN6-AS1;Parent=gene:SYN6',''].join('\n');
const reset=()=>history.replaceState(null,'',location.pathname+location.search);
beforeEach(()=>{
  files={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf','syn.sizes':te.encode('synth1\t2000000\n'),'syn.gff3':te.encode(SYN)};W=870;reset();
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=typeof f==='string'?raw(f):f,m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>W);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();reset();});
const SEQ={assembly:{sequence:H+'ref.2bit'}};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,...SEQ,...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,$=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s),$$=(s:string)=>[...root.querySelectorAll<HTMLElement>(s)];
  const btn=(label:string)=>$$('button').find(x=>x.getAttribute('aria-label')===label||x.textContent===label)!;
  const track=(name:string)=>$$('.ak-track').find(x=>x.getAttribute('aria-label')!.startsWith(name+' track'))!;
  const sub=(name:string)=>track(name).querySelector('[data-sub]')!.textContent!;
  const states:BrowserState[]=[],errors:BrowserTrackError[]=[];b.on('state',s=>states.push(s));b.on('error',e=>errors.push(e));
  const dialog=(name:string)=>$<HTMLElement>(`[role=dialog][aria-label="${name}"]`);
  return {b,el,root,$,$$,btn,track,sub,states,errors,dialog,ruler:$$('.ak-ruler')[1]};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:4000,interval:5});
const ptr=(el:Element,type:string,o:{x?:number;y?:number;shift?:boolean;button?:number}={})=>{
  const e=new MouseEvent(type,{bubbles:true,cancelable:true,clientX:o.x??0,clientY:o.y??0,button:o.button??0,shiftKey:!!o.shift});
  Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'mouse'},isPrimary:{value:true}});el.dispatchEvent(e);return e;
};
const key=(el:Element,k:string,o:KeyboardEventInit={})=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...o});el.dispatchEvent(e);return e;};
const genes={url:H+'genes.gff3.gz',name:'Genes'},bam={url:H+'reads.bam',name:'Sample A'},bw={url:H+'signal.bw',name:'ATAC'},vcf={url:H+'variants.vcf',name:'Variants'};
const syn={assembly:{chromSizes:H+'syn.sizes'},tracks:[{url:H+'syn.gff3',name:'Genes'}],locus:'synth1:1,204,001-1,228,000'};
/** A view of 10 bases per px: chr1:10,001-18,700 on 870 px. */
const TEN={tracks:[genes],locus:'chr1:10001-18700'};
const by=(el:Element,text:string)=>[...el.querySelectorAll<HTMLElement>('button')].find(x=>x.textContent===text||x.getAttribute('aria-label')===text)!;

describe('highlights: config and API',()=>{
  it('config gives canonical formatted loci, drops exact duplicates and unknown contigs, keeps overlaps',async()=>{
    const {b,errors}=await mk({highlights:['chr1:100-200',{locus:'1:300-400',color:'#c33'},'chr1:abc','nope:1-5','chr1:100-200',{locus:'chr1:150-250'},{locus:'1:300-400',color:'#c33'},{locus:'chr1:300-400'}]});
    expect(b.getHighlights()).toEqual([{locus:'chr1:100-200'},{locus:'chr1:300-400',color:'#c33'},{locus:'chr1:150-250'},{locus:'chr1:300-400'}]);
    await new Promise(r=>setTimeout(r,0));
    expect(errors).toHaveLength(2);expect(errors[0]).toMatchObject({code:'format',trackId:'config',message:'highlights[2]: "chr1:abc" is not a locus'});
    expect(errors[1]).toMatchObject({code:'format',trackId:'config',message:'highlights[3]: "nope:1-5" names no contig of this assembly'});
    expect(errors[0].fix).toBe("Write each locus as contig:start-end, like this:\nhighlights: ['chr1:1,000-2,000']");
    expect(`${errors[0].message}. ${errors[0].fix.split('\n')[0].replace(/:$/,'.')}`).toBe('highlights[2]: "chr1:abc" is not a locus. Write each locus as contig:start-end, like this.');
  });
  it('accepts every coordinate form of parseLocus and clamps to the contig',async()=>{
    const {b}=await mk({highlights:['chr1','chr1:5000','chr1:1k-2k','chr1:39,000-99,000','chr1:300..200']});
    expect(b.getHighlights().map(x=>x.locus)).toEqual(['chr1:1-40,000','chr1:4,950-5,049','chr1:1,000-2,000','chr1:39,000-40,000','chr1:200-300']);
  });
  it('checkConfig reports a 101st entry once, a list that is not one, an entry that is not one and a color',async()=>{
    const many=Array.from({length:101},(_,i)=>`chr1:${i+1}-${i+10}`),e=checkConfig({highlights:many});
    expect(e).toHaveLength(1);expect(e[0]).toMatchObject({code:'format',trackId:'config',message:'highlights: the list has 101 entries and at most 100 are kept'});expect(e[0].fix).toBe("Remove entries until the list holds at most 100:\nhighlights: ['chr1:1,000-2,000', ...]");
    expect(checkConfig({highlights:many.slice(0,100)})).toEqual([]);expect(checkConfig({highlights:[]})).toEqual([]);expect(checkConfig({})).toEqual([]);
    const {b}=await mk({highlights:many});expect(b.getHighlights()).toHaveLength(100);expect(b.getHighlights()[99]).toEqual({locus:'chr1:100-109'});
    expect(checkConfig({highlights:'chr1:1-5' as never}).map(x=>x.message)).toEqual(['highlights: "chr1:1-5" is not a list of loci']);
    const bad=checkConfig({highlights:[5,null,{locus:7},{locus:'chr1:1-5',color:'url(x)'},{locus:'chr1:1-5',color:'x'.repeat(65)},{locus:'chr1:1-5',color:3},'',' ','chr1:1-5',{locus:'chr1:1-5',color:'rgb(1 2 3)'},'HLA-A*01:01','chr1:','chr1:1-','chr1:-5'] as never});
    expect(bad.map(x=>x.message.split(':')[0])).toEqual(['highlights[0]','highlights[1]','highlights[2].locus','highlights[3].color','highlights[4].color','highlights[5].color','highlights[6]','highlights[7]','highlights[11]','highlights[12]','highlights[13]']);
    expect(bad[0].message).toBe('highlights[0]: 5 is not a locus or { locus, color }');expect(bad[3].message).toBe('highlights[3].color: "url(x)" is not a CSS color of at most 64 characters');
    for(const x of bad){expect(x.code).toBe('format');expect(x.trackId).toBe('config');expect(x.fix.split('\n')[0].endsWith(':')).toBe(true);expect(x.fix.split('\n')[1]).toMatch(/^highlights: \[/);}
    // A wrong color leaves its highlight in the default color; the other bad entries are dropped.
    const d=await mk({highlights:[5,{locus:'chr1:1-5',color:'url(x)'},'chr1:7-9'] as never});expect(d.b.getHighlights()).toEqual([{locus:'chr1:1-5'},{locus:'chr1:7-9'}]);
    const f=await mk({highlights:'chr1:1-5' as never});expect(f.b.getHighlights()).toEqual([]);
  });
  it('a contig name that holds a colon is a locus for its assembly',async()=>{
    files['hla.sizes']=te.encode('HLA:x\t5000\nchr1\t40000\n');
    const {b,errors}=await mk({assembly:{chromSizes:H+'hla.sizes'},highlights:['HLA:x','HLA:x:10-20','chr1:abc']});await new Promise(r=>setTimeout(r,0));
    expect(b.getHighlights().map(x=>x.locus)).toEqual(['HLA:x:1-5,000','HLA:x:10-20']);expect(errors.map(e=>e.message)).toEqual(['highlights[2]: "chr1:abc" is not a locus']);
  });
  it('an entry on no contig of the assembly is reported with its path, the value and a fix', async()=>{
    const {b,errors}=await mk({highlights:['BRCA1','nope:100-200',{locus:'nope:1-5',color:'#c33'},'chr1:100-200']});await new Promise(r=>setTimeout(r,0));
    expect(b.getHighlights()).toEqual([{locus:'chr1:100-200'}]);
    expect(errors.map(e=>e.message)).toEqual(['highlights[0]: "BRCA1" names no contig of this assembly','highlights[1]: "nope:100-200" names no contig of this assembly','highlights[2].locus: "nope:1-5" names no contig of this assembly']);
    for(const e of errors){expect(e.trackId).toBe('config');expect(e.fix.split('\n')[0]).toMatch(/:$/);expect(e.fix.split('\n')[1]).toBe("highlights: ['chr1:1,000-2,000']");}
    expect(checkConfig({highlights:['BRCA1']})).toEqual([]);
  });
  it('the messages are listed for the audit',()=>{
    expect(MSG.badLocus('highlights[2]','chr1:abc')).toEqual({what:'highlights[2]',cause:'"chr1:abc" is not a locus',fix:"Write each locus as contig:start-end, like this:\nhighlights: ['chr1:1,000-2,000']"});
    expect(MSG.manyHighlights(101).cause).toBe('the list has 101 entries and at most 100 are kept');
  });
  it('setHighlights replaces the list, emits state once and returns copies',async()=>{
    const {b,states}=await mk({highlights:['chr1:100-200']}),n=states.length;
    b.setHighlights(['chr2:5-9',{locus:'chr1:1-5',color:'#0a0'},'nope:1-2','chr1:abc','chr2:5-9',7 as never,{locus:'chr1:9-12',color:'url(x)'}]);
    expect(b.getHighlights()).toEqual([{locus:'chr2:5-9'},{locus:'chr1:1-5',color:'#0a0'},{locus:'chr1:9-12'}]);expect(states.length).toBe(n+1);expect(states[n].highlights).toEqual(b.getHighlights());
    const g=b.getHighlights();g[0].locus='x';g.pop();expect(b.getHighlights()).toHaveLength(3);expect(b.getHighlights()[0].locus).toBe('chr2:5-9');
    b.setHighlights(Array.from({length:150},(_,i)=>`chr1:${i+1}-${i+2}`));expect(b.getHighlights()).toHaveLength(100);
    b.setHighlights([]);expect(b.getHighlights()).toEqual([]);expect(states[states.length-1].highlights).toEqual([]);
    b.setHighlights('chr1:1-5' as never);expect(b.getHighlights()).toEqual([]);
    b.destroy();b.setHighlights(['chr1:1-5']);expect(b.getHighlights()).toEqual([]);
  });
});

describe('highlights: state and hash',()=>{
  it('getState always writes the highlights key, an empty list included, and stateText shows it',async()=>{
    const {b}=await mk({tracks:[genes],locus:'chr1:101-600'}),s=b.getState();
    expect(Object.keys(s)).toEqual(['v','locus','tracks','highlights']);expect(s.highlights).toEqual([]);
    expect(stateText(s)).toBe('{"v":1,"locus":'+JSON.stringify(s.locus)+',"tracks":[\n'+s.tracks.map(t=>' '+JSON.stringify(t)).join(',\n')+'],\n"highlights":[]}');
    expect(cleanState(JSON.parse(stateText(s)))).toEqual(s);expect(readHash(writeHash(s,''))).toEqual(s);
    const {highlights:_h,...bare}=s;expect(stateText(bare as BrowserState)).not.toContain('highlights');
  });
  it('the highlights line follows tracks and the text parses to the state',async()=>{
    const {b}=await mk({tracks:[genes],locus:'chr1:101-600',highlights:['chr1:100-200',{locus:'chr1:300-400',color:'#c33'}]}),s=b.getState(),t=stateText(s);
    expect(Object.keys(s)).toEqual(['v','locus','tracks','highlights']);expect(s.highlights).toEqual([{locus:'chr1:100-200'},{locus:'chr1:300-400',color:'#c33'}]);
    expect(t.split('\n').pop()).toBe('"highlights":[{"locus":"chr1:100-200"},{"locus":"chr1:300-400","color":"#c33"}]}');expect(t.indexOf('"highlights"')).toBeGreaterThan(t.indexOf('"tracks"'));
    expect(JSON.parse(t)).toEqual(s);expect(readHash(writeHash(s,''))).toEqual(s);
    const u=writeHash(s,'');expect(atob(u.slice(4).replace(/-/g,'+').replace(/_/g,'/'))).not.toMatch(/https?:|\.gff3|\.2bit/);
  });
  it('cleanState caps the count at 100 and the locus at 500 characters and drops a color with url(',()=>{
    const base={v:1,locus:'chr1:1-5',tracks:[]},hl=(x:unknown)=>cleanState({...base,highlights:x})?.highlights;
    expect(cleanState(base)).toEqual(base);expect(hl([])).toEqual([]);expect(hl('x')).toBeUndefined();expect(hl({})).toBeUndefined();
    expect(hl(Array.from({length:130},(_,i)=>({locus:`chr1:${i}`})))).toHaveLength(100);
    expect(hl([{locus:'a'.repeat(501)},{locus:'a'.repeat(500)},{locus:''},{locus:5},'chr1:1-5',null,{color:'#c33'}])).toEqual([{locus:'a'.repeat(500)}]);
    expect(hl([{locus:'chr1:1-5',color:'url(x)'},{locus:'chr1:2-5',color:'URL (x)'},{locus:'chr1:3-5',color:'x'.repeat(65)},{locus:'chr1:4-5',color:'a;b'},{locus:'chr1:5-5',color:7},{locus:'chr1:6-9',color:'rgb(1, 2, 3)',extra:1}]))
      .toEqual([{locus:'chr1:1-5'},{locus:'chr1:2-5'},{locus:'chr1:3-5'},{locus:'chr1:4-5'},{locus:'chr1:5-5'},{locus:'chr1:6-9',color:'rgb(1, 2, 3)'}]);
    // A state with a wrong highlights value keeps its locus and tracks.
    expect(cleanState({...base,highlights:7})).toEqual(base);
  });
  it('a release 1 hash still loads, and a link carries highlights',async()=>{
    const r1='#gb=eyJ2IjoxLCJsb2N1cyI6ImNocjE6MTAxLTYwMCIsInRyYWNrcyI6W119';expect(readHash(r1)).toEqual({v:1,locus:'chr1:101-600',tracks:[]});
    history.replaceState(null,'',location.pathname+r1);
    const a=await mk({hash:true,tracks:[genes],highlights:['chr1:100-200']});expect(a.b.getLocus()).toEqual({contig:'chr1',start:101,end:600});
    // A state without the key keeps the highlights of the config; a state that holds the key replaces them.
    expect(a.b.getHighlights()).toEqual([{locus:'chr1:100-200'}]);
    history.replaceState(null,'',location.pathname+writeHash({v:1,locus:'chr1:101-600',tracks:[],highlights:[{locus:'chr1:7-9',color:'#c33'},{locus:'nope:1-5'},{locus:'chr1:abc'}]},''));
    const d=await mk({hash:true,tracks:[genes],highlights:['chr1:100-200']});expect(d.b.getHighlights()).toEqual([{locus:'chr1:7-9',color:'#c33'}]);
    reset();const e=await mk({tracks:[genes],highlights:['chr1:100-200'],state:{v:1,locus:'chr1:101-600',tracks:[],highlights:[{locus:'chr2:1-9'}]}});expect(e.b.getHighlights()).toEqual([{locus:'chr2:1-9'}]);
    // The key with an empty list is a removal that survives a reload; a config state without the key keeps the config list.
    const f=await mk({tracks:[genes],highlights:['chr1:100-200'],state:{v:1,locus:'chr1:101-600',tracks:[],highlights:[]}});expect(f.b.getHighlights()).toEqual([]);
    const g=await mk({tracks:[genes],highlights:['chr1:100-200'],state:{v:1,locus:'chr1:101-600',tracks:[]}});expect(g.b.getHighlights()).toEqual([{locus:'chr1:100-200'}]);
  });
  it('the link is written with the highlights and exportSession carries them in its state',async()=>{
    vi.useFakeTimers();
    try{
      const {b}=await mk({hash:true,tracks:[genes]});b.setHighlights(['chr1:100-200']);vi.advanceTimersByTime(200);
      expect(readHash(location.hash)?.highlights).toEqual([{locus:'chr1:100-200'}]);expect(b.exportSession().state?.highlights).toEqual([{locus:'chr1:100-200'}]);
    }finally{vi.useRealTimers();}
  });
  it('setState applies the highlights of a state and clears them without the key',async()=>{
    const {b,states}=await mk({tracks:[genes],highlights:['chr1:100-200']}),s=b.getState(),n=states.length;
    b.setState({...s,highlights:[{locus:'1:5-9',color:'#c33'},{locus:'nope:1-2'}]});expect(b.getHighlights()).toEqual([{locus:'chr1:5-9',color:'#c33'}]);expect(states.length).toBe(n+1);
    const {highlights:_h,...bare}=s;b.setState(bare as BrowserState);expect(b.getHighlights()).toEqual([]);expect(states.length).toBe(n+2);
  });
});

describe('highlights: the ruler',()=>{
  it('a Shift drag of 40 px adds one highlight over that range and leaves the view',async()=>{
    const {b,ruler,states}=await mk(TEN),l=b.getLocus(),n=states.length;
    ptr(ruler,'pointerdown',{x:100,shift:true});ptr(ruler,'pointermove',{x:140});
    const sel=ruler.querySelector<HTMLElement>('[data-sel]')!;expect(sel.style.left).toBe('100px');expect(sel.style.width).toBe('40px');expect(sel.hasAttribute('data-mark')).toBe(true);
    // The modifier is read at the press: letting go of Shift during the drag changes nothing.
    ptr(ruler,'pointerup',{x:140,shift:false});
    expect(ruler.querySelector('[data-sel]')).toBeNull();expect(b.getHighlights()).toEqual([{locus:'chr1:11,001-11,400'}]);expect(b.getLocus()).toEqual(l);expect(states.length).toBe(n+1);
    // Right to left, and past the left edge.
    ptr(ruler,'pointerdown',{x:300,shift:true});ptr(ruler,'pointermove',{x:-50});ptr(ruler,'pointerup',{x:-50});expect(b.getHighlights()[1]).toEqual({locus:'chr1:10,001-13,000'});
    ptr(ruler,'pointerdown',{x:300,shift:true});ptr(ruler,'pointermove',{x:400});ptr(ruler,'pointercancel');expect(b.getHighlights()).toHaveLength(2);expect(ruler.querySelector('[data-sel]')).toBeNull();
  });
  it('a plain drag of 40 px still zooms, also with Shift pressed after the press',async()=>{
    const {b,ruler}=await mk(TEN);
    ptr(ruler,'pointerdown',{x:100});ptr(ruler,'pointermove',{x:140,shift:true});expect(ruler.querySelector('[data-sel]')!.hasAttribute('data-mark')).toBe(false);ptr(ruler,'pointerup',{x:140,shift:true});
    expect(b.getHighlights()).toEqual([]);expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:11400});
  });
  it('a Shift drag under 3 px adds nothing',async()=>{
    const {b,ruler,dialog}=await mk(TEN),l=b.getLocus();
    ptr(ruler,'pointerdown',{x:100,shift:true});ptr(ruler,'pointermove',{x:102});ptr(ruler,'pointerup',{x:102});
    expect(b.getHighlights()).toEqual([]);expect(b.getLocus()).toEqual(l);expect(dialog('Highlight')).toBeNull();
  });
  it('a press and release under 3 px on a band opens the popover with the locus, Zoom to and Remove',async()=>{
    const {b,ruler,dialog,root,states}=await mk({...TEN,highlights:['chr1:11,001-11,400',{locus:'chr1:11,201-12,000',color:'#c33'},'chr2:1-50']}),l=b.getLocus();
    ptr(ruler,'pointerdown',{x:500});ptr(ruler,'pointerup',{x:501});expect(dialog('Highlight')).toBeNull();
    ptr(ruler,'pointerdown',{x:110});ptr(ruler,'pointerup',{x:111});await panelLoaded();
    let d=dialog('Highlight')!;expect(d.classList.contains('ak-pop')).toBe(true);expect(d.textContent).toContain('chr1:11,001-11,400');expect([...d.querySelectorAll('button')].map(x=>x.textContent)).toEqual(['Zoom to','Remove']);
    expect(b.getLocus()).toEqual(l);expect(ruler.hasAttribute('aria-expanded')).toBe(false);
    by(d,'Zoom to').click();expect(dialog('Highlight')).toBeNull();expect(b.getLocus()).toEqual({contig:'chr1',start:11001,end:11400});expect(root.contains(document.activeElement)).toBe(true);
    // The view is now 400 bases on 870 px; where 2 bands overlap the later one is on top.
    ptr(ruler,'pointerdown',{x:600});ptr(ruler,'pointerup',{x:600});await panelLoaded();d=dialog('Highlight')!;expect(d.textContent).toContain('chr1:11,201-12,000');
    // A press on another band moves the popover.
    ptr(root,'pointerdown',{x:100});ptr(ruler,'pointerdown',{x:100});ptr(ruler,'pointerup',{x:100});await panelLoaded();d=dialog('Highlight')!;expect(root.querySelectorAll('[role=dialog][aria-label=Highlight]')).toHaveLength(1);expect(d.textContent).toContain('chr1:11,001-11,400');
    const n=states.length;by(d,'Remove').click();expect(dialog('Highlight')).toBeNull();expect(b.getHighlights()).toEqual([{locus:'chr1:11,201-12,000',color:'#c33'},{locus:'chr2:1-50'}]);expect(states.length).toBe(n+1);
    ptr(ruler,'pointerdown',{x:100});ptr(ruler,'pointerup',{x:100});expect(dialog('Highlight')).toBeNull();
    ptr(ruler,'pointerdown',{x:600});ptr(ruler,'pointerup',{x:600});await panelLoaded();key(dialog('Highlight')!,'Escape');expect(dialog('Highlight')).toBeNull();expect(b.getHighlights()).toHaveLength(2);
  });
});

describe('highlights: keys',()=>{
  it('h highlights the visible window without a selected item, and does nothing in a text field',async()=>{
    const {b,root,$,track,states}=await mk(TEN),inp=$<HTMLInputElement>('input[aria-label="Locus or feature name"]')!;
    inp.focus();expect(key(inp,'h').defaultPrevented).toBe(false);expect(b.getHighlights()).toEqual([]);
    expect(key(root,'h',{ctrlKey:true}).defaultPrevented).toBe(false);expect(b.getHighlights()).toEqual([]);
    const n=states.length,t=track('Genes');t.focus();expect(key(t,'h').defaultPrevented).toBe(true);expect(b.getHighlights()).toEqual([{locus:'chr1:10,001-18,700'}]);expect(states.length).toBe(n+1);
    expect(root.querySelector('.ak-sr')!.textContent).toBe('Highlighted chr1:10,001-18,700');
    // The same window again adds nothing.
    key(t,'h');expect(b.getHighlights()).toHaveLength(1);expect(states.length).toBe(n+1);expect(root.querySelector('.ak-sr')!.textContent).toBe('chr1:10,001-18,700 is highlighted already');
    const line=()=>[...root.querySelectorAll<HTMLElement>('[aria-live=polite]')].find(x=>!x.classList.contains('ak-sr')&&x.id.startsWith('ak-locus-'))!;expect(line().textContent).toBe('chr1:10,001-18,700 is highlighted already');expect(line().hidden).toBe(false);expect(line().hasAttribute('data-sr')).toBe(false);
  });
  it('h highlights the extent of the selected feature',async()=>{
    const m=await mk(syn),{b,root,track}=m;await until(()=>/2 in view/.test(m.sub('Genes')));const t=track('Genes');
    t.focus();key(t,']');expect(root.querySelector('.ak-sr')!.textContent).toContain('SYN4-201');key(t,'h');
    expect(b.getHighlights()).toEqual([{locus:'synth1:1,206,501-1,221,000'}]);expect(b.getLocus()).toEqual({contig:'synth1',start:1204001,end:1228000});
    key(t,'Escape');key(t,'h');expect(b.getHighlights()[1]).toEqual({locus:'synth1:1,204,001-1,228,000'});
  });
  it('the 101st highlight is not added',async()=>{
    const {b,root,ruler}=await mk({...TEN,highlights:Array.from({length:100},(_,i)=>`chr1:${i+1}-${i+10}`)});
    key(root,'h');expect(b.getHighlights()).toHaveLength(100);expect(root.querySelector('.ak-sr')!.textContent).toBe('100 highlights is the most a view holds. Remove one first.');
    expect([...root.querySelectorAll<HTMLElement>('[id^=ak-locus-]')].map(x=>x.textContent)).toContain('100 highlights is the most a view holds. Remove one first.');
    ptr(ruler,'pointerdown',{x:100,shift:true});ptr(ruler,'pointermove',{x:140});ptr(ruler,'pointerup',{x:140});expect(b.getHighlights()).toHaveLength(100);
  });
});

describe('highlights: the panel',()=>{
  const HL:(string|Highlight)[]=['chr1:11,001-11,400',{locus:'chr2:101-900',color:'#c33'},'chr1:150-250'];
  it('the Highlights button opens a panel that lists all highlights; Zoom to, Remove and Clear all act',async()=>{
    const {b,btn,dialog,states,root}=await mk({...TEN,highlights:HL}),o=btn('Highlights');
    expect(o.getAttribute('aria-haspopup')).toBe('dialog');expect(o.getAttribute('aria-expanded')).toBe('false');expect(o.className).toContain('gb:@max-narrow:hidden');
    o.click();await panelLoaded();const d=dialog('Highlights')!;expect(o.getAttribute('aria-expanded')).toBe('true');expect(d.classList.contains('ak-pop')&&d.classList.contains('ak-sheet')).toBe(true);
    const rows=()=>[...d.querySelectorAll('li')];
    expect(rows().map(x=>x.querySelector('[data-locus]')!.textContent)).toEqual(['chr1:11,001-11,400','chr2:101-900','chr1:150-250']);
    expect([...d.querySelectorAll('button')].map(x=>x.getAttribute('aria-label')??x.textContent)).toEqual(['Close highlights','Zoom to chr1:11,001-11,400','Remove chr1:11,001-11,400','Zoom to chr2:101-900','Remove chr2:101-900','Zoom to chr1:150-250','Remove chr1:150-250','Clear all']);
    expect(rows()[1].querySelector<HTMLElement>('[data-swatch]')!.style.background).not.toBe('');
    by(d,'Zoom to chr2:101-900').click();expect(b.getLocus()).toEqual({contig:'chr2',start:101,end:900});expect(dialog('Highlights')).toBe(d);
    let n=states.length;by(d,'Remove chr2:101-900').click();expect(b.getHighlights()).toEqual([{locus:'chr1:11,001-11,400'},{locus:'chr1:150-250'}]);expect(states.length).toBe(n+1);expect('highlights' in states[n]).toBe(true);
    expect(rows()).toHaveLength(2);expect(d.contains(document.activeElement)).toBe(true);expect(document.activeElement!.getAttribute('aria-label')).toBe('Remove chr1:150-250');
    // The panel follows a change made elsewhere.
    b.setHighlights([...b.getHighlights(),'chr1:5-9']);expect(rows()).toHaveLength(3);
    by(d,'Remove chr1:5-9').click();expect(document.activeElement!.getAttribute('aria-label')).toBe('Remove chr1:150-250');
    n=states.length;by(d,'Clear all').click();expect(b.getHighlights()).toEqual([]);expect(states.length).toBe(n+1);expect(states[n].highlights).toEqual([]);
    expect(rows()).toHaveLength(0);expect(d.textContent).toContain('No highlights');expect(by(d,'Clear all').hasAttribute('disabled')).toBe(true);expect(d.contains(document.activeElement)).toBe(true);
    key(d,'Escape');expect(dialog('Highlights')).toBeNull();expect(document.activeElement).toBe(o);expect(root.contains(o)).toBe(true);
    // A second press on the button closes the open panel.
    o.click();await panelLoaded();expect(dialog('Highlights')).not.toBeNull();o.click();expect(dialog('Highlights')).toBeNull();
    o.click();await panelLoaded();by(dialog('Highlights')!,'Close highlights').click();expect(dialog('Highlights')).toBeNull();
  });
  it('the More menu opens the same panel under 560 px',async()=>{
    W=400;const {b,btn,$$,dialog}=await mk({...TEN,highlights:HL});btn('More: export, share, highlights, theme, shortcuts').click();await panelLoaded();
    $$('[role=menuitem]').find(x=>x.textContent==='Highlights')!.click();await panelLoaded();const d=dialog('Highlights')!;expect(d.querySelectorAll('li')).toHaveLength(3);
    by(d,'Remove chr1:150-250').click();expect(b.getHighlights()).toHaveLength(2);
  });
  it('the h key and the single keys wait while the panel is open',async()=>{
    const {b,btn,dialog}=await mk(TEN);btn('Highlights').click();await panelLoaded();key(dialog('Highlights')!,'h');expect(b.getHighlights()).toEqual([]);
  });
});

type Call={k:'rect';x:number;y:number;w:number;h:number;fill:string;a?:number}|{k:'other'}|{k:'text';s:string;x:number;fill:string};
class Rec implements Painter{
  calls:Call[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string,a?:number){this.calls.push({k:'rect',x,y,w,h,fill,a});}
  line(){this.calls.push({k:'other'});}
  path(){this.calls.push({k:'other'});}
  text(s:string,x:number,_y:number,o:TextOpts){this.calls.push({k:'text',s,x,fill:o.fill});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(){}
  curve(){}curves(){}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
type R=Extract<Call,{k:'rect'}>;

describe('highlights: drawing',()=>{
  const seq:SequenceData={type:'sequence',start:0,end:100,truncated:false,seq:'ACGT'.repeat(25)};
  it('drawTrack draws the bands before any data: the default color at alpha 1, a custom color at 0.3',()=>{
    const p=new Rec(),q=new Rec();drawTrack(q,seq,win(0,100,1000),40,{},c);
    drawTrack(p,seq,win(0,100,1000),40,{highlights:[{start:9,end:20},{start:30,end:40,color:'#c33'},{start:200,end:300},{start:-50,end:0},{start:-20,end:5},{start:95,end:400},{start:50,end:50.01}]},c);
    const hl=p.calls.slice(0,5) as R[];expect(hl.every(x=>x.k==='rect'&&x.y===0&&x.h===40)).toBe(true);
    expect(hl.map(x=>[x.x,x.w,x.fill,x.a??1])).toEqual([[90,110,c.highlight,1],[300,100,'#c33',0.3],[0,50,c.highlight,1],[950,50,c.highlight,1],[500,1,c.highlight,1]]);
    // The data calls follow, the same as without highlights.
    expect(p.calls.slice(5)).toEqual(q.calls);expect(q.calls.some(x=>x.k==='rect'&&(x as R).fill===c.highlight)).toBe(false);
  });
  it('drawRuler draws the bands first, on the ruler row and as marks on the overview of the whole contig',()=>{
    const p=new Rec(),q=new Rec(),v=win(1e6,1.024e6,1000);drawRuler(q,v,44,c,{contigLength:5e6});
    drawRuler(p,v,44,c,{contigLength:5e6,highlights:[{start:1.012e6,end:1.018e6},{start:4e6,end:4.5e6,color:'#c33'}]});
    const hl=p.calls.slice(0,3) as R[];expect(hl.every(x=>x.k==='rect')).toBe(true);
    // The overview mark of the first band: 5 Mb on 984 px from x 8, at least 2 px wide. Its ruler band: 6 kb of 24 kb on 1,000 px, the 24 px under the overview.
    expect(hl[0]).toMatchObject({y:2,h:13,w:2,fill:c.highlight});expect(hl[0].x).toBeCloseTo(1.012e6/5e6*984+8,6);
    expect(hl[1]).toMatchObject({x:500,y:20,w:250,h:24,fill:c.highlight});expect(hl[1].a??1).toBe(1);
    expect(hl[2]).toMatchObject({y:2,h:13,fill:'#c33',a:0.3});expect(hl[2].x).toBeCloseTo(4e6/5e6*984+8,6);expect(hl[2].w).toBeCloseTo(0.5e6/5e6*984,6);
    // The rest is the ruler as without highlights, but for the labels over the band (x 500 to 750), which are ink.
    const plain=(l:Call[])=>l.map(x=>x.k==='text'?{...x,fill:''}:x),texts=p.calls.filter((x):x is Extract<Call,{k:'text'}>=>x.k==='text'),over=(t:{s:string;x:number})=>t.x<750&&t.x+t.s.length*5>500;
    expect(plain(p.calls.slice(3))).toEqual(plain(q.calls));expect(texts.filter(over).length).toBeGreaterThan(0);expect(texts.filter(t=>!over(t)).length).toBeGreaterThan(0);
    for(const t of texts)expect(t.fill).toBe(over(t)?c.ink:c.muted);expect(q.calls.every(x=>x.k!=='text'||x.fill===c.muted)).toBe(true);
    // Without a contig length only the ruler row is marked.
    const r=new Rec();drawRuler(r,v,44,c,{contigLength:0,highlights:[{start:1.012e6,end:1.018e6}]});expect((r.calls[0] as R)).toMatchObject({x:500,y:20,w:250,h:24});expect(r.calls.filter(x=>x.k==='rect'&&(x as R).fill===c.highlight)).toHaveLength(1);
  });
  it('the muted text of a track message sits on a bg chip',async()=>{
    const m=await mk({tracks:[genes,bam],highlights:['chr1:100-200']});await until(()=>m.track('Sample A').querySelector('.ak-msg'));
    for(const t of ['Sequence','Sample A']){const g=m.track(t).querySelector('.ak-msg')!,chip=g.querySelector('.gb\\:bg-bg')!;expect(chip.textContent).not.toBe('');expect(g.querySelector('.gb\\:text-ink')!.contains(chip)).toBe(false);}
    m.b.setLocus('chr2:11001-11100');await until(()=>/^No /.test(m.track('Genes').querySelector('.ak-msg')?.textContent??''));const g=m.track('Genes').querySelector('.ak-msg')!;expect(g.children).toHaveLength(1);expect(g.firstElementChild!.className).toBe('gb:bg-bg');
  });
  it('the browser passes the bands of the view contig to the ruler and to every track, with and without data',async()=>{
    const fills:string[][]=[];
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function(this:HTMLCanvasElement){const mine:string[]=[];fills.push(mine);const x=ctx();return new Proxy(x,{get:(t,k:string)=>k==='fillRect'?()=>{mine.push(String(t.fillStyle));}:t[k as never]}) as never;});
    const m=await mk({tracks:[genes,bam],locus:'chr1:101-600',highlights:['chr1:100-200',{locus:'chr1:300-400',color:'#c33'},'chr2:1-50']});await until(()=>/in view/.test(m.sub('Genes')));
    fills.length=0;m.b.setHighlights(m.b.getHighlights());m.b.setLocus('chr1:101-601');await frame();await frame();
    // The head canvas, then the sequence, the genes and the reads track.
    const drew=fills.filter(f=>f.includes(c.highlight));expect(drew.length).toBeGreaterThanOrEqual(4);for(const f of drew){expect(f[0]).toBe(c.highlight);expect(f).toContain('#c33');}
    fills.length=0;m.b.setLocus('chr2:1-500');await frame();await frame();expect(fills.some(f=>f.includes('#c33'))).toBe(false);expect(fills.filter(f=>f[0]===c.highlight).length).toBeGreaterThanOrEqual(4);
  });
  it('exportSvg has the highlight rects before the track data in each track group, and on the ruler',async()=>{
    W=514;const m=await mk({tracks:[genes,{...bam,height:150},bw,vcf],highlights:['chr1:10,001-12,000',{locus:'chr1:20,001-21,000',color:'#c33'},'chr2:1-50']});
    await until(()=>/in view/.test(m.sub('Genes'))&&m.b.exportSvg().includes('Zoom in to see reads'));
    const d=new DOMParser().parseFromString(m.b.exportSvg(),'image/svg+xml');expect(d.querySelector('parsererror')).toBeNull();
    const groups=[...d.documentElement.children].filter(x=>x.tagName==='g');expect(groups).toHaveLength(6);
    for(const g of groups){
      const hl=[...g.querySelectorAll(`rect[fill="${c.highlight}"]`)],cu=[...g.querySelectorAll('rect[fill="#c33"]')];
      if(g.getAttribute('data-part')==='ruler'){expect(hl).toHaveLength(2);expect(cu).toHaveLength(2);expect(hl[0].parentElement!.firstElementChild).toBe(hl[0]);continue;}
      expect(hl).toHaveLength(1);expect(cu).toHaveLength(1);expect(cu[0].getAttribute('fill-opacity')).toBe('0.3');expect(hl[0].hasAttribute('fill-opacity')).toBe(false);
      // The 2 bands open the group that holds the data: 2,000 bases of 40,000 on 514 px, the height of the track.
      const kids=[...hl[0].parentElement!.children];expect(kids[0]).toBe(hl[0]);expect(kids[1]).toBe(cu[0]);
      expect(+hl[0].getAttribute('x')!).toBeCloseTo(128.5,1);expect(+hl[0].getAttribute('width')!).toBeCloseTo(25.7,1);expect(hl[0].getAttribute('y')).toBe('0');
    }
    // The muted note of a track without data sits on a bg plate, and has none without highlights.
    const note=()=>[...new DOMParser().parseFromString(m.b.exportSvg(),'image/svg+xml').querySelectorAll('text')].find(x=>x.textContent==='Zoom in to see reads')!.previousElementSibling;
    expect(note()!.tagName).toBe('rect');expect(note()!.getAttribute('fill')).toBe(c.bg);expect(note()!.getAttribute('width')).toBe(String('Zoom in to see reads'.length*6+8));
    expect(m.b.exportSvg()).toContain(c.highlight);m.b.setHighlights([]);expect(m.b.exportSvg()).not.toContain(c.highlight);expect(note()).toBeNull();
  });
});
