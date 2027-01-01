// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { parseAlignment } from '../src/parsers';
import { calculateStats } from '../src/analysis';
import { exportSvg, exportPng, escapeXml } from '../src/export';
import type { Alignment } from '../src/types';
import { vi, afterEach, beforeEach } from 'vitest';
import { figureSvg, figurePng, type Figure } from '../src/browser/export';
import { CanvasPainter, SvgPainter } from '../src/browser/painter';
import { LINK_MAX } from '../src/browser/draw/alignment';
import { pairData } from './links-data';
import { LIGHT } from '../src/browser/colors';
import { variantRows } from '../src/browser/data/arcs';
import { gtRuns } from '../src/browser/draw/genotypes';
import type { VariantData } from '../src/browser/data/types';
import type { VcfRecord } from '../src/formats/vcf';
import { createBrowser, type GenomeBrowser } from '../src/genome-browser';
import type { TrackView } from '../src/browser/track-view';
import type { Pane } from '../src/browser/pane';
import { crossPlan } from '../src/browser/draw/links';
import { variantKey } from '../src/browser/draw/variant';
const dna=()=>parseAlignment('>r\nACGT\n>s\nACGA\n>t\nA-GT',{alphabet:'dna'});
/** Letters of the 12 residue cells, without the legend swatches. */
const letters=(svg:string)=>[...svg.matchAll(/text-anchor="middle" fill="[^"]+">([^<]+)<\/text><\/g>/g)].map(m=>m[1]).slice(0,12).join('');
const ruler=(svg:string)=>[...svg.matchAll(/<text x="(\d+)" y="64">(\d+)<\/text>/g)].map(m=>[+m[1],+m[2]]);
const meta=(svg:string)=>JSON.parse(svg.match(/<metadata>(.*?)<\/metadata>/)![1].replaceAll('&quot;','"'));
/** Alignment of `rows` by `width` without sequence strings; the figure size checks read only the region. */
const blank=(rows:number,width:number):Alignment=>({...dna(),width,codes:new Uint8Array(0),rows:Array.from({length:rows},(_,i)=>({id:`s${i}`,name:`s${i}`,sequence:''}))} as unknown as Alignment);
describe('figure orientation',()=>{
  it('keeps source orientation by default',()=>{
    const a=dna(),svg=exportSvg(a,calculateStats(a));
    expect(letters(svg)).toBe('ACGTACGAA·GT');expect(svg).toContain('<title>'+a.name+'</title>');expect(meta(svg).orientation).toBeUndefined();expect(meta(svg).reverseStrandRows).toBeUndefined();
  });
  it('draws the reverse-complement view right to left with complemented letters',()=>{
    const a=dna(),svg=exportSvg(a,calculateStats(a),{},'soft-nucleotide',{reverse:true});
    expect(letters(svg)).toBe('ACGT'+'TCGT'+'AC·T');
    expect(ruler(svg)[0]).toEqual([250,4]);
    expect(svg).toContain(' (reverse complement)</title>');expect(svg).toContain('Alignment columns 4–1 · reverse complement');expect(meta(svg).orientation).toBe('reverse-complement');
  });
  it('complements a strand-flagged row once, and not at all in the reversed view',()=>{
    const a=dna(),s=calculateStats(a),strands=new Set([a.rows[1].id]);
    const forward=exportSvg(a,s,{},'soft-nucleotide',{strands}),reversed=exportSvg(a,s,{},'soft-nucleotide',{strands,reverse:true});
    expect(letters(forward)).toBe('ACGT'+'TGCT'+'A·GT');
    expect(letters(reversed)).toBe('ACGT'+'AGCA'+'AC·T');
    expect(meta(forward).reverseStrandRows).toEqual([a.rows[1].id]);
  });
  it('compares drawn letters for match dots',()=>{
    const a=dna(),s=calculateStats(a),ref=a.rows[0].id;
    expect(letters(exportSvg(a,s,{},'soft-nucleotide',{reverse:true,referenceId:ref,matchDisplay:'dot'}))).toBe('ACGT'+'T...'+'..·.');
    expect(letters(exportSvg(a,s,{},'soft-nucleotide',{reverse:true,colorMode:'consensus-matches',matchDisplay:'dot'}))).toBe('ACGT'+'T...'+'..·.');
    expect(letters(exportSvg(a,s,{},'soft-nucleotide',{strands:new Set([a.rows[1].id]),referenceId:ref,matchDisplay:'dot'}))).toBe('ACGT'+'TGC.'+'.·..');
  });
  it('colors the drawn letter for fixed palettes',()=>{
    const a=dna(),s=calculateStats(a),fills=(svg:string)=>[...svg.matchAll(/height="21" fill="([^"]+)"/g)].map(m=>m[1]);
    expect(fills(exportSvg(a,s,{rowIds:[a.rows[0].id]},'soft-nucleotide',{reverse:true}))).toEqual(fills(exportSvg(a,s,{rowIds:[a.rows[0].id]},'soft-nucleotide')));
  });
  it('flips annotation boxes and hidden-column markers',()=>{
    const a={...dna(),annotations:[{id:'x',label:'site',mapping:'mapped' as const,start:1,end:2,rowId:undefined}]} as unknown as Alignment,s=calculateStats(dna());
    const box=(svg:string)=>svg.match(/<rect x="(\d+)" y="\d+" width="(\d+)" height="19" fill="none"/)!.slice(1).map(Number);
    expect(box(exportSvg(a,s,{rowIds:['seq-1']}))).toEqual([251,30]);
    expect(box(exportSvg(a,s,{rowIds:['seq-1']},'soft-nucleotide',{reverse:true}))).toEqual([250+2*16+1,30]);
    const columns=[1,0,0,1],hidden=(svg:string)=>[...svg.matchAll(/<line x1="(\d+)"[^>]*><title>([^<]+)<\/title>/g)].map(m=>[+m[1],m[2]]);
    expect(hidden(exportSvg(a,s,{rowIds:['seq-1'],columns}))).toEqual([[266,'2 hidden columns: 2–3']]);
    expect(hidden(exportSvg(a,s,{rowIds:['seq-1'],columns},'soft-nucleotide',{reverse:true}))).toEqual([[266,'2 hidden columns: 2–3']]);
    expect(hidden(exportSvg(a,s,{rowIds:['seq-1'],columns:[0,1,1,1]},'soft-nucleotide',{reverse:true}))).toEqual([[250+3*16,'1 hidden column: 1–1']]);
  });
  it('ignores orientation for protein',()=>{
    const a=parseAlignment('>p\nMKVLAT\n>q\nMKILAT',{alphabet:'protein'}),s=calculateStats(a);
    expect(exportSvg(a,s,{},'soft',{reverse:true,strands:new Set([a.rows[0].id])})).toBe(exportSvg(a,s));
  });
});
describe('PNG size limits',()=>{
  const s=calculateStats(dna());
  it('rejects a region over 16,384 px per side before building the SVG',async()=>{
    await expect(exportPng(blank(1,1007),s)).rejects.toThrow(/16,384 px per side.*needs 16386 × 194 px/);
    await expect(exportPng(blank(737,1),s)).rejects.toThrow(/needs 290 × 16386 px/);
  });
  it('rejects a region over 32,000,000 px that is under the cell cap',async()=>{
    await expect(exportPng(blank(82,1000),s)).rejects.toThrow(/32,000,000 px in area.*needs 16274 × 1976 px/);
    await expect(exportPng(blank(168,500),s)).rejects.toThrow(/PNG export is limited/);
  });
  it('keeps the cell cap and the empty-row message ahead of the pixel check',async()=>{
    await expect(exportPng(blank(201,1000),s)).rejects.toThrow('Figure export is limited to 200,000 cells');
    await expect(exportPng(blank(3,4),s,{rowIds:[]})).rejects.toThrow('Select at least one row');
  });
  it('lets the largest single-row and single-column regions past the size check',async()=>{
    // Both reach the SVG writer, which fails on the empty codes of the stub; a size error would say "PNG export is limited".
    for(const a of [blank(1,1006),blank(736,1),blank(167,500)])await expect(exportPng(a,s)).rejects.not.toThrow(/PNG export is limited|200,000 cells/);
  });
});
describe('escapeXml',()=>{
  it('drops characters XML 1.0 forbids and keeps tab, LF and CR',()=>{
    expect(escapeXml('a\u0000b\u0008c\u000Bd\u000Ce\u001Ff￾g￿h')).toBe('abcdefgh');
    expect(escapeXml('a\tb\nc\rd<&>"\'')).toBe('a\tb\nc\rd&lt;&amp;&gt;&quot;&apos;');
  });
  it('writes a parseable SVG for a row name with control characters and astral letters',()=>{
    const a=dna();a.rows[0].name='bad\u0001name'+'\u{1D4D0}'.repeat(40);a.name='run\u0002';
    const svg=exportSvg(a,calculateStats(a)),doc=new DOMParser().parseFromString(svg,'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();expect(svg).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    const label=[...doc.querySelectorAll('text')].find(t=>t.querySelector('title')?.textContent?.startsWith('badname'))!;
    expect([...label.lastChild!.textContent!]).toHaveLength(29);expect(label.lastChild!.textContent).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

/** A figure of one genotype track: `v` records over 100,000 bp and `n` samples at `rh` px rows, calls from an LCG so neighbors differ. */
const GTW=870,NAME='Cohort',MSG='Genotype rows are not in this SVG; export PNG';
function gtFigure(v:number,n:number,rh:number,gt=true):Figure{
  const rows=Math.min(n,2600),h=variantRows(0,false,true).free+rows*rh;let z=12345;
  const start=Int32Array.from({length:v},(_,i)=>Math.floor(i*100000/v)),end=start.map(x=>x+30),cells=new Uint8Array(v*n);
  for(let i=0;i<cells.length;i++){z=(z*1103515245+12345)>>>0;cells[i]=1+(z>>>16)%5;}
  const recs=Array.from({length:v},(_,i)=>({contig:'chr1',pos:start[i]+1,id:'r'+i,ref:'A',alt:['C'],qual:null,filter:'.',info:{},start:start[i],end:end[i],cls:'snv',samples:''}));
  const d={type:'variant',start:0,end:100000,truncated:false,records:recs,at:{start,end,cls:new Uint8Array(v)},...(gt?{gt:{n,rows:v,cells,seen:0}}:{})} as unknown as VariantData;
  return {contig:'chr1',length:100000,start:0,end:100000,label:152,width:GTW,colors:LIGHT,danger:'#900',
    tracks:[{name:NAME,sub:'',type:'variant',h,data:d,opts:{} as never,...(gt?{gt:{order:Int32Array.from({length:n},(_,i)=>i),first:0,rh}}:{})}]};
}
const rects=(s:string)=>(s.match(/<rect /g)||[]).length;
describe('genotype rows in a figure',()=>{
  beforeEach(()=>{vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}}) as never);});
  afterEach(()=>{vi.restoreAllMocks();});
  it('exports 200 variants by 200 samples at 1 px as SVG',()=>{
    const skipped:string[]=[],svg=figureSvg(gtFigure(200,200,1),skipped);
    expect(skipped).toEqual([]);expect(rects(svg)).toBeLessThanOrEqual(200000);expect(rects(svg)).toBeGreaterThan(rects(figureSvg(gtFigure(200,200,1,false)))+100);expect(svg).not.toContain(MSG);expect(svg).not.toMatch(/S\d{3}|sample/i);
  });
  it('omits the rows of 2,000 variants by 2,504 samples',()=>{
    const skipped:string[]=[],svg=figureSvg(gtFigure(2000,2504,1),skipped),bare=figureSvg(gtFigure(2000,2504,1,false));
    expect(svg).toContain(MSG);expect(skipped).toEqual([NAME]);expect(rects(svg)).toBe(rects(bare));
    expect((svg.match(/<path /g)||[]).length).toBe((bare.match(/<path /g)||[]).length);expect((bare.match(/<path /g)||[]).length).toBeGreaterThan(0);
  });
  it('counts the runs the SVG painter would write',()=>{
    const a=new Uint8ClampedArray(4*8);for(const i of [0,1,2,3,4,5])a.set([9,9,9,255],i*4);a.set([8,9,9,255],3*4);a.set([1,1,1,255],7*4);
    expect(gtRuns(a,4,2)).toBe(4);expect(gtRuns(new Uint8ClampedArray(16),4,1)).toBe(0);
  });
  it('draws one pixels call on the PNG path',async()=>{
    const px=vi.spyOn(CanvasPainter.prototype,'pixels'),f=gtFigure(2000,2504,1);
    vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb:BlobCallback){cb(new Blob(['x']));});
    await figurePng(f,1);expect(px).toHaveBeenCalledTimes(1);const [,,,,cols,rows,rgba]=px.mock.calls[0];expect(cols*rows*4).toBe(rgba.length);expect(rows).toBe(2504);
  });
});

describe('joins in a figure',()=>{
  const SPLIT='tests/fixtures/browser/split/',H='https://h.test/',planted=JSON.parse(readFileSync(SPLIT+'planted.json','utf8'));
  const win=(f:string,k=0)=>planted.windows.filter((x:{file:string})=>x.file===f)[k].locus as string;
  let made:{b:GenomeBrowser;el:HTMLElement}[]=[];
  const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
  beforeEach(()=>{
    vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
    vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
      let b:Uint8Array;try{b=new Uint8Array(readFileSync(SPLIT+String(url).replace(H,'').replace(/\?.*$/,'')));}catch{return new Response('',{status:404});}
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
      const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
      return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
    });
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
    vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
    vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb:BlobCallback){cb(new Blob(['x']));});
  });
  afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.restoreAllMocks();document.body.replaceChildren();});
  const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:6000,interval:5});
  async function mk(){
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.fa'},tracks:[{url:H+'bnd.vcf.gz',name:'SV'}],locus:`${win('bnd.vcf.gz',0)} ${win('bnd.vcf.gz',1)}`});made.push({b,el});
    const x=b as unknown as {panes:Pane[];tracks:TrackView[];update(t:TrackView):void;box(p:Pane):{left:number};figure():Figure};
    return {b,x,t:x.tracks.find(q=>q.name==='SV')!};
  }
  const rec=(id:string,pos:number,contig:string,mate:VcfRecord['mate']):VcfRecord=>({contig,pos,id,ref:'N',alt:['N'],qual:60,filter:'PASS',info:{},start:pos-1,end:pos,cls:'bnd',samples:'',mate});
  const vd=(records:VcfRecord[]):VariantData=>({type:'variant',start:0,end:3000,truncated:false,records,at:{start:Int32Array.from(records,x=>x.start),end:Int32Array.from(records,x=>x.end),cls:new Uint8Array(records.length)}});
  function crossFig(n:number,active:number):Figure{
    const a:VcfRecord[]=[],b:VcfRecord[]=[];
    for(let i=0;i<n;i++){const P=1+4*i;a.push(rec(`k${i}a`,P,'chrA',{contig:'chrB',pos:P+1,lead:true,right:true}));b.push(rec(`k${i}b`,P+1,'chrB',{contig:'chrA',pos:P,lead:false,right:false}));}
    b.reverse();
    const col=(contig:string,left:number,r:VcfRecord[])=>({contig,length:3000,start:0,end:3000,left,width:431,title:contig,data:[vd(r)],notes:[undefined]});
    return {contig:'chrA',length:3000,start:0,end:3000,label:152,width:870,colors:LIGHT,danger:'#900',cols:[col('chrA',0,a),col('chrB',439,b)],active,
      tracks:[{name:'SV',sub:'',type:'variant',h:120,opts:{arcs:'on',band:true}}]};
  }
  const qs=(s:string)=>s.split(' Q ').length-1;
  it('the SVG of 2 regions holds one curve per join of tv.cross, with the same keys',async()=>{
    const {b,t}=await mk();await until(()=>(t.cross?.joins??0)>0);await frame();
    expect(qs(b.exportSvg())).toBe(t.cells[0].arcs!.drawn+t.cells[1].arcs!.drawn+t.cross!.joins);expect(t.cross!.joined.size).toBe(2*t.cross!.joins);
  });
  it('the figure keeps the screen cap and the active-first order through Figure.active',()=>{
    const fx=(n:number)=>String(+n.toFixed(2)),firsts:string[][]=[];
    for(const active of [0,1]){
      const f=crossFig(600,active),cols=f.cols!.map(x=>({d:x.data[0],v:{...x,len:x.length},left:x.left})),plan=crossPlan(cols,{arcs:'on',band:true},active)!;
      expect(plan.js.length).toBe(500);expect(plan.cut).toBe(100);
      const svg=figureSvg(f),tail=svg.slice(svg.lastIndexOf('<g transform="translate(152 0)">')),ms=plan.js.slice(0,20).map(j=>`M ${fx(Math.min(...j.x))} `);
      plan.js.slice(0,20).forEach((j,q)=>expect(tail).toMatch(new RegExp(`<path d="${ms[q]}\\S+ Q \\S+ \\S+ ${fx(Math.max(...j.x))} `)));
      firsts.push(ms);
    }
    expect(firsts[0]).not.toEqual(firsts[1]);
  });
  it('the figure draws no selected width',async()=>{
    const {b,x,t}=await mk();await until(()=>(t.cross?.joins??0)>0);await frame();
    t.el.focus();t.el.dispatchEvent(new KeyboardEvent('keydown',{key:']',bubbles:true,cancelable:true}));await frame();expect(t.cells[0].selected).toBeDefined();
    const sp=vi.spyOn(CanvasPainter.prototype,'curves');x.update(t);
    const w3=sp.mock.calls.filter(c=>c[2]===3);expect(w3).toHaveLength(1);const q=w3[0][0],left=x.box(x.panes[1]).left;expect(q[0]).toBeLessThan(left);expect(q[4]).toBeGreaterThanOrEqual(left);
    const svg=b.exportSvg(),g=(n:number)=>String(+n.toFixed(2));expect(svg).not.toContain('stroke-width="3"');
    expect(svg).toContain(`<path d="M ${g(q[0])} ${g(q[1])} Q ${g(q[2])} ${g(q[3])} ${g(q[4])} ${g(q[5])}" fill="none" stroke="${w3[0][1]}" stroke-width="1.5"/>`);
  });
  it('the PNG of the same view draws the joins',async()=>{
    const f=crossFig(600,0),sp=vi.spyOn(CanvasPainter.prototype,'curves'),n=qs(figureSvg(f));
    await figurePng(f,1);expect(sp.mock.calls.reduce((a,c)=>a+c[0].length/6,0)).toBe(n);expect(n).toBe(700);
  });
  it('a 1-region figure is unchanged',async()=>{
    expect(figureSvg({...gtFigure(200,200,1),active:1})).toBe(figureSvg(gtFigure(200,200,1)));
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.fa'},tracks:[{url:H+'reads.bam',name:'R'}],locus:'chrA:4900-5100'});made.push({b,el});
    const f=(b as unknown as {figure():Figure}).figure();expect(Object.keys(f)).not.toContain('active');expect(f.tracks.some(t=>'names' in t)).toBe(false);
  });
});

describe('read links in a figure',()=>{
  const SPLIT='tests/fixtures/browser/split/',H='https://h.test/',planted=JSON.parse(readFileSync(SPLIT+'planted.json','utf8'));
  let made:{b:GenomeBrowser;el:HTMLElement}[]=[];
  const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
  beforeEach(()=>{
    vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
    vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
      let b:Uint8Array;try{b=new Uint8Array(readFileSync(SPLIT+String(url).replace(H,'').replace(/\?.*$/,'')));}catch{return new Response('',{status:404});}
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
      const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
      return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
    });
    vi.stubGlobal('ResizeObserver',class{observe(){}unobserve(){}disconnect(){}});
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
    vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
    vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb:BlobCallback){cb(new Blob(['x']));});
  });
  afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.restoreAllMocks();document.body.replaceChildren();});
  const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:6000,interval:5});
  type In={tracks:TrackView[];setOptions(t:TrackView,o:object):void};
  async function mk(){
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{},tracks:[{url:H+'reads.bam',name:'Reads',pairs:true}],locus:'chrA:1-20,000 chrB:1-20,000'});made.push({b,el});
    const x=b as unknown as In,t=x.tracks[0];await until(()=>(t.cross?.links??0)>0);
    return {m:{b},x,t};
  }
  const lines=(s:string,k?:'dash')=>(s.match(/<line [^>]*>/g)||[]).filter(l=>k!=='dash'||l.includes('stroke-dasharray')).length;
  const muted=(s:string,m=LIGHT.muted)=>s.split(`stroke="${m}"`).length-1;
  const pairFigure=(a:number,b:number,mateLinks?:false):Figure=>{
    const col=(contig:string,left:number,d:ReturnType<typeof pairData>)=>({contig,length:20000,start:0,end:20000,left,width:431,title:contig,data:[d],notes:[undefined]});
    return {contig:'chrA',length:20000,start:0,end:20000,label:152,width:870,colors:LIGHT,danger:'#900',cols:[col('chrA',0,pairData(a,0,1,'asc','p')),col('chrB',439,pairData(b,1,0,'desc','q'))],
      tracks:[{name:'Reads',sub:'',type:'alignment',h:100,opts:mateLinks===false?{mateLinks:false}:{},names:['chrA','chrB']}]};
  };
  const noLinks=pairFigure(300,300,false);
  it('the SVG of 2 regions holds one <line> per read link of tv.cross in --ak-muted, with SA lines dashed',async()=>{
    const {m,x,t}=await mk();
    const n=t.cross!.links,s=t.cross!.split,on=m.b.exportSvg();x.setOptions(t,{mateLinks:false});await until(()=>t.cross?.links===0);const off=m.b.exportSvg();
    expect(n).toBeGreaterThan(0);expect(s).toBeGreaterThan(0);
    expect(lines(on)-lines(off)).toBe(n);expect(lines(on,'dash')-lines(off,'dash')).toBe(s);
    expect(muted(on,LIGHT.muted)-muted(off,LIGHT.muted)).toBe(n);
  });
  it('the figure keeps the screen cap and order through Figure.active',()=>{
    const f=(a?:number)=>figureSvg({...pairFigure(300,300),...(a===undefined?{}:{active:a})});
    expect(lines(f(0))-lines(figureSvg(noLinks))).toBe(LINK_MAX);expect(f(0)).toBe(f());
    expect(lines(f(1))-lines(figureSvg(noLinks))).toBe(LINK_MAX);expect(f(1)).not.toBe(f(0));
  });
  it('mateLinks:false draws no read link in the SVG or the PNG',async()=>{
    const {m,x,t}=await mk();
    const linksOn=t.cross!.links,line=vi.spyOn(CanvasPainter.prototype,'line');await m.b.exportPng({ratio:1});const a=line.mock.calls.length;
    x.setOptions(t,{mateLinks:false});await until(()=>t.cross?.links===0);line.mockClear();await m.b.exportPng({ratio:1});
    expect(t.cross!.links).toBe(0);expect(a-line.mock.calls.length).toBe(linksOn);
  });
  it('the SVG holds no read name and no ZZ_READ_ text',async()=>{
    const {m}=await mk();
    const svg=m.b.exportSvg();expect(svg).not.toContain('ZZ_READ_');
    const words=[...svg.matchAll(/>([^<]+)</g),...svg.matchAll(/data-part="([^"]*)"/g)].map(q=>q[1]);
    for(const n of [...planted.reads.cross,...planted.reads.split])expect(words.filter((w:string)=>w.includes(n))).toEqual([]);
  });
  it('read-link lines do not count against SVG_CELLS',()=>{
    // A genotype track just under the cell cap beside an alignment track with 500 read links: the links add no cell, so the genotype rows stay.
    const g=gtFigure(1000,1000,1),base=pairFigure(300,300),gtk=g.tracks[0],h=base.tracks[0];
    const f:Figure={...base,tracks:[{...gtk,h:gtk.h},h],cols:base.cols!.map((c,i)=>({...c,data:[i?undefined:gtk.data,...c.data],notes:[undefined,...c.notes]}))};
    const px=vi.spyOn(SvgPainter.prototype,'pixels'),skipped:string[]=[],svg=figureSvg(f,skipped),bare=figureSvg({...f,tracks:[f.tracks[0],{...h,opts:{mateLinks:false}}]});
    expect(skipped).toEqual([]);expect(svg).not.toContain(MSG);expect(px).toHaveBeenCalled();
    expect(rects(svg)).toBeGreaterThan(150000);expect(rects(svg)).toBeLessThanOrEqual(200000);expect(rects(svg)).toBe(rects(bare));expect(lines(svg)-lines(bare)).toBe(LINK_MAX);
  });
});
