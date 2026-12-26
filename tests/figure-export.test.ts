// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { parseAlignment } from '../src/parsers';
import { calculateStats } from '../src/analysis';
import { exportSvg, exportPng, escapeXml } from '../src/export';
import type { Alignment } from '../src/types';
import { vi, afterEach, beforeEach } from 'vitest';
import { figureSvg, figurePng, type Figure } from '../src/browser/export';
import { CanvasPainter } from '../src/browser/painter';
import { LIGHT } from '../src/browser/colors';
import { variantRows } from '../src/browser/data/arcs';
import { gtRuns } from '../src/browser/draw/genotypes';
import type { VariantData } from '../src/browser/data/types';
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
