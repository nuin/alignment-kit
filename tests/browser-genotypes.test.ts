import {describe,it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import {decodeGT,gtIndex,gtWindow,type GtCells} from '../src/formats/gt';
import {parseVcfLine,VcfReader} from '../src/formats/vcf';
import {TrackHost} from '../src/browser/host';
import {resolveTrack} from '../src/browser/config';
import {transferList} from '../src/browser/host-util';
import type {VariantData} from '../src/browser/data/types';
import {GT_CELLS} from '../src/formats/limits';
import {variantRows} from '../src/browser/data/arcs';
import {gtOrder,gtRows} from '../src/browser/data/gtorder';
import {LIGHT,readColors,rgb} from '../src/browser/colors';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import {matrixPixels,fillCells,gtAt,gtCols,readGt,GT_DEPTH} from '../src/browser/draw/genotypes';
import {readout} from '../src/browser/painter';
import {variantKey} from '../src/browser/draw/variant';

const T:[string,number][]=[['0/0',1],['0|0',9],['0',17],['0/0/0',1],['0/1',2],['1|0',10],['0/2',2],['0/0/1',2],['0/1/2',2],['1/1',3],['2|2',11],['1',19],['1/1/1',3],['1/2',4],['1|2',12],['1/2/2',4],['./1',5],['0/.',5],['.|1',13],['0/*',5],['./.',0],['.',16],['.|.',8],['',0],['A/B',0],['0/1|2',2],['|0|1',10],['/0|1',2],['0/7',2]];

describe('decodeGT',()=>{
  it('decodes every line of the spec table',()=>{for(const [s,b] of T)expect(decodeGT(s),s).toBe(b);});
  it('keeps bits 5 to 7 at 0',()=>{for(const [s] of T)expect(decodeGT(s)&0xe0).toBe(0);});
  it('finds GT by index',()=>{expect([gtIndex('GT'),gtIndex('GT:AD'),gtIndex('AD:GT'),gtIndex('AD:DP'),gtIndex('')]).toEqual([0,0,1,-1,-1]);});
  it('decodes the odd.vcf texts by the hand table',()=>{
    const p=JSON.parse(readFileSync('tests/fixtures/browser/gt/planted.json','utf8')) as {odd:{id:string;gt:string}[]};
    const by=new Map(T.concat([['0|1',10]])); // 0|1 is in odd.vcf, not in the spec table: a leading 0 and a 1, every separator |
    expect(p.odd.length).toBeGreaterThan(0);
    for(const {gt} of p.odd){expect(by.has(gt),gt).toBe(true);expect(decodeGT(gt),gt).toBe(by.get(gt));}
  });
});

const D='tests/fixtures/browser/',lines=(f:string)=>readFileSync(D+f,'utf8').split('\n').map(l=>l.replace(/\r$/,'')).filter(l=>l&&!l.startsWith('#'));
describe('VCF reader for genotypes',()=>{
  it('keeps the text after the 8th tab as samples',()=>{
    for(const f of ['gt/gt.vcf','gt/odd.vcf','variants.vcf'])for(const l of lines(f))expect(parseVcfLine(l)?.samples,l).toBe(l.split('\t').slice(8).join('\t'));
    expect(parseVcfLine('chr1\t5\t.\tA\tC\t.\tPASS\t.')?.samples).toBe('');
    expect(parseVcfLine('chr1\t5\t.\tA')).toBeUndefined();
  });
  it('reads records through parseVcfLine',async()=>{
    const r=new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf.gz')),new Uint8Array(readFileSync(D+'gt/gt.vcf.gz.tbi')));
    const want=lines('gt/gt.vcf').map(parseVcfLine).filter(Boolean);
    expect(want.length).toBeGreaterThan(0);expect(await r.records('chr1',0,40000)).toEqual(want);
  });
  it('maps the FORMAT lines',async()=>{
    const h=await new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf'))).header();
    expect(h.format.get('GT')).toEqual({number:'1',type:'String',description:'Genotype'});
    expect((await new VcfReader(new Uint8Array(readFileSync(D+'variants.vcf'))).header()).format.size).toBe(0);
  });
  it('keeps both names out of formats.js',async()=>{const m=await import('../src/formats');expect('parseVcfLine' in m).toBe(false);expect('tabixOf' in m).toBe(false);});
  it('sets GT_CELLS to 16 MiB',()=>{expect(GT_CELLS).toBe(16777216);});
});

const raw=(f:string)=>new Uint8Array(readFileSync(D+f)),rd=(f:string)=>f.endsWith('.gz')?new VcfReader(raw(f),raw(f+'.tbi')):new VcfReader(raw(f)),sh=(s:string)=>s.replace(/\r$/,'');
const qtab=(f:string)=>readFileSync(D+f,'utf8').split('\n').filter(Boolean).map(l=>{const [p,s,g]=l.split('\t');return {pos:+p,s,g};});
describe('gtWindow',()=>{
  const win=(f:string,n:number,max=5000,c='chr1',e=40000)=>gtWindow(rd(f),c,0,e,{n,max});
  const nogt=new Set([32000]),check=(r:{records:{pos:number}[];gt:GtCells},q:{pos:number;s:string;g:string}[],names:string[])=>{
    const at=new Map<number,number>();r.records.forEach((x,i)=>{if(!at.has(x.pos))at.set(x.pos,i);});
    for(const {pos,s,g} of q){const i=at.get(pos);expect(i,String(pos)).toBeDefined();if(nogt.has(pos))continue; // bcftools prints . for a FORMAT without GT; the cell is 0 (spec 167)
      expect(r.gt.cells[i!*r.gt.n+names.indexOf(s)],pos+' '+s).toBe(decodeGT(g));}
  };
  const pl=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {samples:string[];cohort:{spanning:string}};
  it('decodes gt.vcf.gz as bcftools query prints it',async()=>{
    const r=await win('gt/gt.vcf.gz',12);expect(r.gt.n).toBe(12);expect(r.gt.rows).toBe(r.records.length);expect(r.gt.cells.length).toBe(r.records.length*12);
    const q=qtab('gt/gt.query.txt');expect(q.length).toBeGreaterThan(300);check(r,q,pl.samples);
  });
  it('gives the same cells from the plain file',async()=>{
    const a=await win('gt/gt.vcf',12),b=await win('gt/gt.vcf.gz',12);
    expect(a.gt.rows).toBe(b.gt.rows);expect(a.gt.seen).toBe(b.gt.seen);expect([...a.gt.cells]).toEqual([...b.gt.cells]);expect(a.records.map(x=>x.pos)).toEqual(b.records.map(x=>x.pos));
  });
  it('decodes the spanning cohort record',async()=>{
    const r=await win('gt/cohort.vcf.gz',1000),names=Array.from({length:1000},(_,i)=>'C'+String(i+1).padStart(4,'0'));
    expect(r.records.some(x=>x.id===pl.cohort.spanning)).toBe(true);check(r,qtab('gt/cohort.query.txt'),names);
  });
  it('decodes odd.vcf by the hand table',async()=>{
    const r=await win('gt/odd.vcf',12),p=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {odd:{id:string;gt:string}[]},want=new Map(T.concat([['0|1',10]])),ix=new Map(r.records.map((x,i)=>[x.id,i]));
    const seen=new Map<string,number>();
    for(const {id,gt} of p.odd){const k=seen.get(id)??0;seen.set(id,k+1);expect(r.gt.cells[ix.get(id)!*12+k],id+' '+gt).toBe(want.get(gt));}
  });
  it('makes no cells for 0 samples, too many lines or too many cells',async()=>{
    const a=await win('gt/none.vcf',0);expect(a.gt.cells.length).toBe(0);expect(a.gt.rows).toBe(3);
    const b=await win('gt/gt.vcf.gz',12,3);expect(b.gt.cells.length).toBe(0);expect(b.gt.rows).toBe(b.records.length);expect(b.gt.n).toBe(12);
    const c=await win('gt/gt.vcf.gz',GT_CELLS);expect(c.gt.cells.length).toBe(0);expect(c.gt.rows).toBe(c.records.length);
  });
  it('sends a whole buffer and blank sample text',async()=>{
    for(const f of ['gt/gt.vcf.gz','gt/odd.vcf','gt/dup.vcf']){
      const r=await win(f,12);expect(r.gt.cells.buffer.byteLength).toBe(r.gt.cells.byteLength);expect(r.gt.cells.length).toBe(r.gt.rows*12);
      for(const x of r.records)expect(x.samples).toBe('');
    }
    // a line that parseVcfLine skips cuts the array
    const t=new TextEncoder().encode('##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\tt2\nchr1\t5\t.\tA\tC\t.\t.\t.\tGT\t0/1\t1/1\nchr1\tx\t.\tA\tC\t.\t.\t.\tGT\t0/1\t1/1\nchr1\t9\t.\tA\tC\t.\t.\t.\tGT\t1/1\n');
    const r=await gtWindow(new VcfReader(t),'chr1',0,100,{n:2,max:10});
    expect(r.gt.rows).toBe(2);expect(r.gt.cells.length).toBe(4);expect(r.gt.cells.buffer.byteLength).toBe(4);expect([...r.gt.cells]).toEqual([2,3,3,0]);
  });
  it('decodes a GT-only file of 20,000 samples in linear time',async()=>{
    const n=20000,R=200,F=['0/0','0/1','1/1','1/2','./.','0|1','1'],g=(r:number,k:number)=>F[(r*7+k*3+(k>>5))%F.length];
    const rows:string[]=['##fileformat=VCFv4.3','#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+Array.from({length:n},(_,i)=>'s'+i).join('\t')];
    for(let r=0;r<R;r++)rows.push(`chr1\t${r+1}\t.\tA\tC\t.\t.\t.\tGT\t`+Array.from({length:n},(_,k)=>g(r,k)).join('\t'));
    const t0=performance.now(),w=await gtWindow(new VcfReader(new TextEncoder().encode(rows.join('\n')+'\n')),'chr1',0,1000,{n,max:5000}),dt=performance.now()-t0;
    expect(w.gt.rows).toBe(R);expect(w.gt.cells.length).toBe(R*n);
    for(const [r,k] of [[0,0],[3,19999],[199,12345],[100,1],[57,7777]])expect(w.gt.cells[r*n+k],r+' '+k).toBe(decodeGT(g(r,k)));
    expect(dt).toBeLessThan(5000);
  },60000);
  it('sets seen and none',async()=>{
    const r=await win('gt/gt.vcf.gz',12);let o=0;for(const c of r.gt.cells)o|=1<<(c&7);expect(r.gt.seen).toBe(o);expect(r.gt.none).toBeUndefined();
    const i=r.records.findIndex(x=>x.id==='nogt'),s=await gtWindow(rd('gt/gt.vcf'),'chr1',r.records[i].start,r.records[i].end,{n:12,max:5000});
    expect(s.records.map(x=>x.id)).toEqual(['nogt']);expect(s.gt.none).toBe(true);expect(s.gt.seen).toBe(1);
  });
});

describe('host genotypes',()=>{
  const J=(t:{id:string},options:object)=>({track:t.id,contig:'chr1',start:0,end:40000,bpPerPx:40,options}),sig=()=>new AbortController().signal;
  const vcf=async(options:object={})=>{
    const h=new TrackHost(),t=resolveTrack({file:new File([raw('gt/gt.vcf.gz')],'gt.vcf.gz'),index:new File([raw('gt/gt.vcf.gz.tbi')],'gt.vcf.gz.tbi')}),info=await h.open(t,{});
    return {h,t,info,d:(await h.fetch(J(t,options),sig())) as VariantData};
  };
  it('sends cells only for genotype jobs and names for every VCF track',async()=>{
    const pl=JSON.parse(readFileSync(D+'gt/planted.json','utf8')) as {samples:string[]};
    const a=await vcf({genotypes:true});expect(a.info.samples).toEqual(pl.samples);
    expect(a.d.gt!.n).toBe(12);expect(a.d.gt!.cells.length).toBe(a.d.gt!.rows*12);expect(a.d.gt!.rows).toBe(a.d.records.length);
    expect(transferList(a.d)).toContain(a.d.gt!.cells.buffer);for(const r of a.d.records)expect(r.samples).toBe('');
    const b=await vcf();expect('gt' in b.d).toBe(false);expect(b.info.samples).toEqual(pl.samples);for(const r of b.d.records)expect(r.samples).toBe('');
    const h=new TrackHost(),t=resolveTrack({text:'chr1\t1\t10\tx\n',format:'bed'});expect('samples' in await h.open(t,{})).toBe(false);
    const one=await a.h.detail(a.t.id,{start:999,end:1000,key:'',contig:'chr1'},sig());expect(one).toEqual({});
    const rec=a.d.records[0],det=(await a.h.detail(a.t.id,{start:rec.start,end:rec.end,key:`${rec.pos}:${rec.ref}:${rec.alt.join(',')}`,contig:'chr1'},sig())) as {record:{samples:string}};
    expect(det.record.samples).toBe(lines('gt/gt.vcf')[0].split('\t').slice(8).join('\t'));
  });
  it('gives names of a VCF without samples as an empty list',async()=>{
    const h=new TrackHost(),t=resolveTrack({file:new File([raw('gt/none.vcf')],'none.vcf')});expect((await h.open(t,{})).samples).toEqual([]);
  });
});

describe('genotype rows',()=>{
  it('lays out the strip of a genotype track',()=>{
    expect(variantRows(200,false,true)).toEqual({band:0,mark:11,free:22});
    expect(variantRows(230,true,true)).toEqual({band:40,mark:51,free:62});
    expect(variantRows(200,false)).toEqual({band:0,mark:100,free:200});
  });
  it('fits the rows of the spec table',()=>{
    const n=2504,f=(h:number,fr:number,s:8|4|1)=>gtRows(h,fr,n,s,0).rows;
    expect([f(200,22,8),f(230,62,8),f(1000,22,8),f(1000,62,8)]).toEqual([22,21,122,117]);
    expect([f(200,22,4),f(230,62,4),f(1000,22,4),f(1000,62,4)]).toEqual([44,42,244,234]);
    expect([f(200,22,1),f(230,62,1),f(1000,22,1),f(1000,62,1)]).toEqual([178,168,978,938]);
  });
  it('picks auto heights',()=>{expect([gtRows(200,22,20,'auto',0).rh,gtRows(200,22,40,'auto',0).rh,gtRows(200,22,100,'auto',0).rh]).toEqual([8,4,1]);});
  it('clamps the first row (Review Focus 3)',()=>{
    expect(gtRows(1000,22,200,1,150).first).toBe(0);
    expect(gtRows(60,22,200,1,190).first).toBe(162);
    expect(gtRows(22,22,200,1,50)).toEqual({rh:1,rows:0,first:0});
    expect(gtRows(10,22,200,1,50).rows).toBe(0);
  });
  it('sorts by name with numbers, ties in file order',()=>{
    expect([...gtOrder(['NA10','NA2','na3','NA1'],'name')]).toEqual([3,1,2,0]);
    expect([...gtOrder(['B','A','B'],'name')]).toEqual([1,0,2]);
  });
  it('filters by a name substring of at most 100 characters (Review Focus 2)',()=>{
    expect([...gtOrder(['NA10','NA2','na3','NA1'],'file','na1')]).toEqual([0,3]);
    expect(gtOrder(['NA1'],'file','zz')).toHaveLength(0);
    expect(gtOrder(['x'.repeat(100)+'y'],'file','x'.repeat(100)+'q')).toHaveLength(1);
  });
  it('sorts by call, phase bits ignored',()=>{
    expect([...gtOrder(['a','b','c','d','e','f'],'call',undefined,Uint8Array.from([1,3,0,2,4,5]))]).toEqual([1,4,3,5,0,2]);
    expect([...gtOrder(['a','b'],'call',undefined,Uint8Array.from([9,11]))]).toEqual([1,0]);
    expect([...gtOrder(['a','b'],'call')]).toEqual([0,1]);
  });
});

const css=readFileSync('src/browser/style.css','utf8'),GK=['ref','het','alt','mixed','part'] as const;
const LV=['#818174','#803009','#534ef5','#1d565f','#9f40a8'],DV=['#7d7268','#efc37e','#a098c1','#26dafe','#bc41c8'];
const gv=(k:string,from:number)=>new RegExp('--ak-gt-'+k+':(#[0-9a-f]{6})').exec(css.slice(from))![1];
const dk=css.indexOf('data-theme=dark'),au=css.indexOf('data-theme=auto');
describe('call-class tokens',()=>{
  afterEach(()=>{vi.unstubAllGlobals();});
  it('writes the 5 values in each of the 3 blocks of style.css',()=>{
    expect(GK.map(k=>gv(k,0))).toEqual(LV);expect(GK.map(k=>gv(k,dk))).toEqual(DV);expect(GK.map(k=>gv(k,au))).toEqual(DV);
    expect(css.match(/--ak-gt-ref:/g)!.length).toBe(3);expect(/--ak-gt-[a-z]*\d/.test(css)).toBe(false);
  });
  it('reads them in both themes',()=>{
    expect(GK.map(k=>LIGHT.gt[k])).toEqual(LV);
    const el={style:{getPropertyValue:()=>''}} as unknown as HTMLElement,props:Record<string,string>={};
    vi.stubGlobal('getComputedStyle',()=>({getPropertyValue:(n:string)=>props[n]??''}));
    expect(readColors(el).gt).toEqual(LIGHT.gt);
    GK.forEach((k,i)=>{props['--ak-gt-'+k]=' '+DV[i];});
    expect(GK.map(k=>readColors(el).gt[k])).toEqual(DV);
  });
  it('meets 3:1 on bg and panel and 11 apart under 3 visions',()=>{
    const hex=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),lin=(h:string)=>hex(h).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    const lum=(h:string)=>{const k=lin(h);return k[0]*.2126+k[1]*.7152+k[2]*.0722;},ratio=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    const SIM:(number[][]|undefined)[]=[undefined,[[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],[[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]]];
    const lab=(h:string,M?:number[][])=>{
      const q=lin(h),[r,g,b]=M?M.map(m=>Math.min(1,Math.max(0,m[0]*q[0]+m[1]*q[1]+m[2]*q[2]))):q,l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b),m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b),t=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
      return [0.2104542553*l+0.7936177850*m-0.0040720468*t,1.9779984951*l-2.4285922050*m+0.4505937099*t,0.0259040371*l+0.7827717662*m-0.8086757660*t];
    };
    const least=(cols:string[],M?:number[][])=>{let d=Infinity;cols.forEach((a,i)=>cols.slice(i+1).forEach(b=>{const x=lab(a,M),y=lab(b,M);d=Math.min(d,100*Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]));}));return d;};
    for(const [vals,bgs] of [[LV,['#ffffff','#f6f8fb']],[DV,['#172333','#1d2b3c']]] as const){
      for(const v of vals)for(const b of bgs)expect(ratio(v,b),v+' on '+b).toBeGreaterThanOrEqual(3);
      SIM.forEach((M,i)=>expect(least([...vals],M),'vision '+i).toBeGreaterThanOrEqual(11));
    }
  });
  it('keeps the class order of decodeGT',()=>{
    const gt=['0/0','0/1','1/1','1/2','./1'],cells=Uint8Array.from(gt,decodeGT),d:VariantData={type:'variant',start:0,end:100,truncated:false,records:[],at:{start:Int32Array.of(10),end:Int32Array.of(11),cls:new Uint8Array(1)},gt:{n:5,rows:1,cells,seen:0}};
    const p=new Rec();drawTrack(p,d,win(0,100,100),80,{gtv:{order:Int32Array.from([0,1,2,3,4]),first:0,rh:8}},LIGHT);
    const px=p.calls.find(q=>q.k==='pixels')!;if(px.k!=='pixels')throw new Error('no pixels');
    GK.forEach((k,j)=>{const o=(j*px.cols+10)*4,w=rgb(LIGHT.gt[k])!;expect([...px.rgba.slice(o,o+4)],gt[j]).toEqual([...w,255]);});
  });
});

class Rec implements Painter{
  calls:({k:'rect';x:number;y:number;w:number;h:number;fill:string}|{k:'line';x1:number;y1:number;x2:number;y2:number;stroke:string}|{k:'path';pts:number[];stroke:string|null}|{k:'pixels';x:number;y:number;w:number;h:number;cols:number;rows:number;rgba:Uint8ClampedArray;keep?:object}|{k:'curves';q:number[];stroke:string}|{k:'other'})[]=[];
  rect(x:number,y:number,w:number,h:number,fill:string){this.calls.push({k:'rect',x,y,w,h,fill});}
  line(x1:number,y1:number,x2:number,y2:number,stroke:string){this.calls.push({k:'line',x1,y1,x2,y2,stroke});}
  curve(){this.calls.push({k:'other'});}curves(q:number[],stroke:string){this.calls.push({k:'curves',q:[...q],stroke});}
  path(pts:number[],stroke:string|null){this.calls.push({k:'path',pts,stroke});}
  text(_s:string,_x:number,_y:number,_o:TextOpts){this.calls.push({k:'other'});}
  clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
  measure(s:string){return s.length*5;}
  pixels(x:number,y:number,w:number,h:number,cols:number,rows:number,rgba:Uint8ClampedArray,keep?:object){this.calls.push({k:'pixels',x,y,w,h,cols,rows,rgba,keep});}
  of<K extends string>(k:K){return this.calls.filter(q=>q.k===k) as Extract<Rec['calls'][number],{k:K}>[];}
}
const win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
const lcg=(seed:number)=>{let x=seed>>>0;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};};
const pack=(h:string)=>{const a=rgb(h)!;return (a[0]|a[1]<<8|a[2]<<16|255<<24)>>>0;},PAL=Uint32Array.from([0,...LV.map(pack)]);
describe('matrix fill',()=>{
  const make=(seed:number,W:number)=>{
    const r=lcg(seed),N=300,S=50,SPAN=10000,sc=W/SPAN,start=new Int32Array(N),end=new Int32Array(N),cover=new Uint8Array(Math.ceil(W)+1);
    for(let i=0;i<N;){
      const a=Math.floor(r()*SPAN),l=1+Math.floor(r()<0.15?r()*400:r()*20),xs=a*sc,xe=Math.max((a+l)*sc,xs+2),from=Math.floor(xs),to=Math.min(Math.ceil(W),Math.ceil(xe));
      let ok=true;for(let c=from;c<to;c++)if(cover[c]>=GT_DEPTH){ok=false;break;}
      if(!ok)continue;for(let c=from;c<to;c++)cover[c]++;start[i]=a;end[i]=a+l;i++;
    }
    const cells=new Uint8Array(N*S);for(let i=0;i<cells.length;i++){const z=r()<0.3;cells[i]=z?(r()<.5?0:16):(1+Math.floor(r()*5))|(r()<.5?8:0);}
    const order=Int32Array.from({length:S},(_,i)=>i);for(let i=S-1;i>0;i--){const j=Math.floor(r()*(i+1)),t=order[i];order[i]=order[j];order[j]=t;}
    const d:VariantData={type:'variant',start:0,end:SPAN,truncated:false,records:[],at:{start,end,cls:new Uint8Array(N)},gt:{n:S,rows:N,cells,seen:0}};
    return {d,v:win(0,SPAN,W),order,sc,N,S};
  };
  for(const [seed,W] of [[7,300],[8,1286],[9,1286.4]] as const)it(`equals the reference loop on seed ${seed}, width ${W}`,()=>{
    const {d,v,order,sc,N,S}=make(seed,W),gt=d.gt!,rows=20,w={order,first:3,rh:8},g=gtCols(d,v),cols=Math.ceil(W);
    expect(g.cols).toBe(cols);expect(Math.max(...g.len)).toBeLessThanOrEqual(GT_DEPTH);
    const span=(i:number)=>{const xs=d.at.start[i]*sc;return Math.max(d.at.end[i]*sc,xs+2)-xs;},cover=(i:number,c:number)=>{const xs=d.at.start[i]*sc,xe=Math.max(d.at.end[i]*sc,xs+2);return xs<c+1&&xe>c;};
    const ids=Array.from({length:N},(_,i)=>i).sort((a,b)=>span(b)-span(a)||a-b),want=new Uint32Array(cols*rows);
    for(const i of ids)for(let c=0;c<cols;c++)if(cover(i,c))for(let j=0;j<rows;j++){const t=gt.cells[i*S+order[3+j]]&7;if(t)want[j*cols+c]=PAL[t];}
    const got=fillCells(g,gt,w,rows,PAL);expect(got.length).toBe(cols*rows*4);expect(new Uint32Array(got.buffer)).toEqual(want);
    expect(want.some(x=>x)).toBe(true);
  });
  it('keeps panned pixels identical to a fresh fill across overlap, gaps, new sample orders and palette changes',()=>{
    const {d,order}=make(37,1286),gt=d.gt!;
    let old:Uint8ClampedArray|undefined,copy:Uint8ClampedArray|undefined;
    for(const [start,span,first] of [[0,8000,0],[60,8000,0],[24,8000,0],[24,8000,0],[500,6000,0],[600,6000,2],[601,6000,2]]){
      const v=win(start,start+span,1286),g=gtCols(d,v),w={order,first,rh:1};
      const pal=start===60?PAL.slice().reverse():PAL;
      const got=matrixPixels(g,gt,w,48,pal,v);
      expect(Buffer.from(got).equals(Buffer.from(fillCells(g,gt,w,48,pal)))).toBe(true);
      if(old)expect(Buffer.from(old).equals(Buffer.from(copy!))).toBe(true);
      old=got;copy=got.slice();
      if(start===500)order.reverse();
    }
    const v=win(601,6601,1286),g=gtCols(d,v),w={order:order.slice().reverse(),first:2,rh:1};
    expect(Buffer.from(matrixPixels(g,gt,w,48,PAL,v)).equals(Buffer.from(fillCells(g,gt,w,48,PAL)))).toBe(true);
  });
  const vr=(pos:number)=>parseVcfLine(`chr1\t${pos}\t.\tA\tC\t.\t.\t.`)!;
  const small=(n=6,seed=3)=>{
    const r=lcg(seed),recs=[10,20,30,40,50,60].map(vr),cells=new Uint8Array(recs.length*n);for(let i=0;i<cells.length;i++)cells[i]=r()<0.35?0:1+Math.floor(r()*5);
    const d:VariantData={type:'variant',start:0,end:100,truncated:false,records:recs,at:{start:Int32Array.from(recs,x=>x.start),end:Int32Array.from(recs,x=>x.end),cls:new Uint8Array(recs.length)},gt:{n,rows:recs.length,cells,seen:0}};
    return {d,recs,n,order:Int32Array.from({length:n},(_,i)=>i)};
  };
  it('makes one pixels call of ceil(width) columns and no keep',()=>{
    const {d,order}=small(),p=new Rec(),r=drawTrack(p,d,win(0,100,123.4),22+8*5,{gtv:{order,first:1,rh:8}},LIGHT),px=p.of('pixels');
    expect(px.length).toBe(1);expect(px[0]).toMatchObject({x:0,y:22,cols:124,w:124,rows:5,h:40});expect(px[0].rgba.length).toBe(124*5*4);expect(px[0].keep).toBeUndefined();
    expect(r.gt?.cols).toBe(124);expect(p.of('line').some(q=>q.y1===21.5&&q.stroke===LIGHT.line)).toBe(true);
  });
  it('draws no rows when the height is at or under the strip',()=>{
    const {d,order}=small();for(const h of [22,10,0]){const p=new Rec(),r=drawTrack(p,d,win(0,100,100),h,{gtv:{order,first:0,rh:8}},LIGHT);expect(p.of('pixels').length).toBe(0);expect(r.gt).toBeUndefined();}
  });
  /** The boxes of the outline stroke as [x0,y0,x1,y1], 24 numbers (4 straight quadratics) each. */
  const boxes=(q:number[])=>{const b:number[][]=[];for(let i=0;i<q.length;i+=24){const s=q.slice(i,i+24);for(let k=0;k<24;k+=6){expect(s[k+2]).toBeCloseTo((s[k]+s[k+4])/2);expect(s[k+3]).toBeCloseTo((s[k+1]+s[k+5])/2);}expect([s[4],s[5],s[10],s[11],s[16],s[17],s[22],s[23]]).toEqual([s[6],s[7],s[12],s[13],s[18],s[19],s[0],s[1]]);b.push([s[0],s[1],s[10],s[11]]);}return b;};
  const outlines=(p:Rec)=>p.of('curves').filter(q=>q.stroke===LIGHT.muted);
  it('outlines no calls from 8 px rows only, in one stroke',()=>{
    const {d,order,n}=small(),cells=d.gt!.cells,rows=4,none=(rows_:number)=>{let k=0;for(let i=0;i<6;i++)for(let j=0;j<rows_;j++)if(!cells[i*n+j])k++;return k;};
    const at=(rh:number)=>{const p=new Rec();drawTrack(p,d,win(0,100,100),22+rows*rh,{gtv:{order,first:0,rh}},LIGHT);expect(p.of('path').filter(q=>q.stroke===LIGHT.muted)).toHaveLength(0);return outlines(p);};
    // 6 records 10 px apart, each 2 px wide: every no-call cell is one run of 2 pixels
    const o=at(8);expect(none(rows)).toBeGreaterThan(0);expect(o).toHaveLength(1);const b=boxes(o[0].q);expect(b).toHaveLength(none(rows));
    for(const [x0,y0,x1,y1] of b){expect(x1-x0).toBe(1);expect(y1-y0).toBe(7);expect((y0-22.5)%8).toBe(0);}
    expect(at(4)).toHaveLength(0);expect(at(1)).toHaveLength(0);
  });
  it('strokes 100 samples by 1,600 all-no-call records in one curves call',()=>{
    const N=1600,S=100,W=1286,start=Int32Array.from({length:N},(_,i)=>i*100),end=start.map(x=>x+1+(x%700));
    const d:VariantData={type:'variant',start:0,end:N*100,truncated:false,records:[],at:{start,end,cls:new Uint8Array(N)},gt:{n:S,rows:N,cells:new Uint8Array(N*S),seen:1}};
    const p=new Rec(),r=drawTrack(p,d,win(0,N*100,W),22+S*8,{gtv:{order:Int32Array.from({length:S},(_,i)=>i),first:0,rh:8}},LIGHT),g=r.gt!;
    let runs=0;for(let i=0;i<g.cols;i++)if(g.len[i]&&!(i>0&&g.len[i-1]&&g.list[(i-1)*GT_DEPTH]===g.list[i*GT_DEPTH]))runs++;
    const o=outlines(p);expect(o).toHaveLength(1);expect(p.of('curves')).toHaveLength(1);expect(runs).toBeGreaterThan(100);expect(o[0].q.length).toBe(24*S*runs);
    expect(p.of('path').filter(q=>q.stroke===LIGHT.muted)).toHaveLength(0);
  });
  it('outlines a no call only where its pixels show',()=>{
    // 100 px over 100 bp. Long spans pixels 9 to 29; short (pos 20) spans 19 and 20 and is its first candidate there.
    const lg=parseVcfLine('chr1\t10\t.\tA\tC\t.\t.\t.')!,sh=vr(20);lg.end=30;
    const gts=[['./.','0/1'],['1/1','./.'],['./.','./.']],cells=Uint8Array.from([0,1].flatMap(i=>gts.map(r=>decodeGT(r[i]))));
    const d:VariantData={type:'variant',start:0,end:100,truncated:false,records:[lg,sh],at:{start:Int32Array.of(9,19),end:Int32Array.of(30,20),cls:new Uint8Array(2)},gt:{n:3,rows:2,cells,seen:0}};
    const p=new Rec();drawTrack(p,d,win(0,100,100),22+3*8,{gtv:{order:Int32Array.of(0,1,2),first:0,rh:8}},LIGHT);
    const o=outlines(p);expect(o).toHaveLength(1);const b=boxes(o[0].q),row=(j:number)=>b.filter(x=>x[1]===22.5+j*8).map(x=>[x[0],x[2]]);
    // row 0: short has a call, so the long record's no call is outlined on each side and never over pixels 19 and 20
    expect(row(0)).toEqual([[9.5,18.5],[21.5,29.5]]);
    // row 1: the short no call passes to the long record's call, so nothing is outlined
    expect(row(1)).toEqual([]);
    // row 2: both no calls; the run splits where the first candidate changes
    expect(row(2)).toEqual([[9.5,18.5],[19.5,20.5],[21.5,29.5]]);
    expect(b).toHaveLength(5);
  });
  it('outlines the selected column and the cursor row',()=>{
    const {d,recs,order}=small(),rh=8,h=22+4*rh,sel=variantKey(recs[3]),p=new Rec();
    drawTrack(p,d,win(0,100,100),h,{selected:sel,gtv:{order,first:0,rh}},LIGHT);
    const ink=p.of('path').filter(q=>q.stroke===LIGHT.ink),bg=p.of('path').filter(q=>q.stroke===LIGHT.bg);
    expect(ink.length).toBe(1);expect(bg.length).toBe(1);
    const xs=(a:number[])=>a.filter((_,i)=>i%2===0),ys=(a:number[])=>a.filter((_,i)=>i%2===1);
    expect(Math.min(...xs(ink[0].pts))).toBeLessThan(Math.min(...xs(bg[0].pts)));expect(Math.max(...xs(ink[0].pts))).toBeGreaterThan(Math.max(...xs(bg[0].pts)));
    expect(Math.min(...ys(bg[0].pts))).toBeGreaterThanOrEqual(22);expect(Math.max(...ys(ink[0].pts))).toBeGreaterThan(22+4*rh);
    const q=new Rec();drawTrack(q,d,win(0,100,100),h,{gtv:{order,first:0,rh,cursor:2}},LIGHT);
    expect(q.of('line').filter(l=>l.stroke===LIGHT.ink).map(l=>l.y1)).toEqual([22+2*rh,22+3*rh]);
    const o=new Rec();drawTrack(o,d,win(0,100,100),h,{gtv:{order,first:0,rh,cursor:9}},LIGHT);expect(o.of('line').filter(l=>l.stroke===LIGHT.ink).length).toBe(0);
    const f=new Rec();drawTrack(f,d,win(0,100,100),h,{gtv:{order,first:2,rh,cursor:3}},LIGHT);expect(f.of('line').filter(l=>l.stroke===LIGHT.ink).map(l=>l.y1)).toEqual([22+rh,22+2*rh]);
  });
  it('puts the strip at mark 11 and draws no matrix in density',()=>{
    const {d,order}=small(),p=new Rec();drawTrack(p,d,win(0,100,100),100,{gtv:{order,first:0,rh:8}},LIGHT);
    const g=p.of('rect').filter(q=>q.fill===LIGHT.variant.snv);expect(g.length).toBeGreaterThan(0);for(const q of g){expect(q.y).toBe(4);expect(q.h).toBe(14);}
    const e:VariantData={type:'variant',start:0,end:100,truncated:false,records:[],at:{start:new Int32Array(0),end:new Int32Array(0),cls:new Uint8Array(0)},density:Float32Array.from([1,2,3])};
    const q=new Rec(),r=drawTrack(q,e,win(0,100,100),100,{gtv:{order,first:0,rh:8}},LIGHT);expect(q.of('pixels').length).toBe(0);expect(r.gt).toBeUndefined();
  });
});

describe('genotype readout',()=>{
  const rec=(pos:number,alt:string)=>parseVcfLine(`chr1\t${pos}\t.\tA\t${alt}\t.\t.\t.`)!;
  const mk=(recs:ReturnType<typeof rec>[],gts:string[][],names:string[])=>{
    const n=names.length,cells=Uint8Array.from(gts.flat(),decodeGT),d:VariantData={type:'variant',start:0,end:100,truncated:false,records:recs,at:{start:Int32Array.from(recs,x=>x.start),end:Int32Array.from(recs,x=>x.end),cls:new Uint8Array(recs.length)},gt:{n,rows:recs.length,cells,seen:0}};
    return {d,n,order:Int32Array.from({length:n},(_,i)=>i),names};
  };
  const free=22,rh=8;
  it('names the variant the pixel shows',()=>{
    // 100 px over 100 bp: the long record (pos 11 to 99) and the short one (pos 51) share pixel 50. The short one has no call in row 0 and a call in row 1.
    const long=rec(11,'C,G'),short=rec(51,'T');long.end=99;
    const {d,order,names}=mk([long,short],[['0/1','./.'],['./.','1/1']],['S1','S2']);
    const v=win(0,100,100),w={order,first:0,rh},g=gtCols(d,v),gt=d.gt!;
    expect(g.len[50]).toBe(2);expect(g.list[50*GT_DEPTH]).toBe(1);
    expect(gtAt(g,gt,w,50.5,free+1,free)).toEqual({rec:0,sample:0,cell:0});
    expect(gtAt(g,gt,w,50.5,free+rh+1,free)).toEqual({rec:1,sample:1,cell:3});
    // a pixel whose candidates all have no call names the first candidate, the shortest span
    const q=mk([long,short],[['./.','./.'],['./.','./.']],['S1','S2']);
    expect(gtAt(gtCols(q.d,v),q.d.gt!,{order:q.order,first:0,rh},50.5,free+1,free)?.rec).toBe(1);
    const h=free+2*rh,o={gtv:w},a=readGt(d,o,LIGHT,g,names,50.5,free+1,h),b=readGt(d,o,LIGHT,g,names,50.5,free+rh+1,h);
    expect(a.map(l=>l.text)).toEqual(['S1','het ref/alt','chr1:11 A>C,G']);expect(a[1].color).toBe(LIGHT.gt.het);
    expect(b.map(l=>l.text)).toEqual(['S2','hom alt','chr1:51 A>T']);expect(b[1].color).toBe(LIGHT.gt.alt);
    const z=mk([short],[['./.']],['S1']);
    expect(readGt(z.d,o,LIGHT,gtCols(z.d,v),['S1'],50.5,free+1,h)[1]).toEqual({text:'no call'});
  });
  it('reads phased, haploid and repeated names',()=>{
    const r=rec(10,'C'),{d,order}=mk([r],[['0|1','1'],['./.','0|0']].slice(0,1),['A','A']);
    const v=win(0,100,100),g=gtCols(d,v),o={gtv:{order,first:0,rh}},h=free+2*rh;
    const t=(y:number)=>readGt(d,o,LIGHT,g,['A','A'],10.5,y,h).map(l=>l.text);
    expect(t(free+1)).toEqual(['A (column 1)','het ref/alt, phased','chr1:10 A>C']);
    expect(t(free+rh+1)).toEqual(['A (column 2)','hom alt, haploid','chr1:10 A>C']);
    const k=mk([r],[['./1','0/0/1']],['X','Y']);
    expect(readGt(k.d,o,LIGHT,gtCols(k.d,v),k.names,10.5,free+1,h)[1].text).toBe('partial call');
    expect(readGt(k.d,o,LIGHT,gtCols(k.d,v),k.names,10.5,free+rh+1,h)[1].text).toBe('het ref/alt');
    const m=mk([r],[['1/2','0/0']],['X','Y']);
    expect(readGt(m.d,o,LIGHT,gtCols(m.d,v),m.names,10.5,free+1,h)[1].text).toBe('het alt/alt');
    expect(readGt(m.d,o,LIGHT,gtCols(m.d,v),m.names,10.5,free+rh+1,h)[1].text).toBe('hom ref');
  });
  it('answers the strip above free and nothing in an empty column',()=>{
    const r=rec(10,'C'),{d,order,names}=mk([r],[['0/1']],['S1']);
    const v=win(0,100,100),g=gtCols(d,v),o={gtv:{order,first:0,rh}},h=free+rh,c={cols:g,names};
    const hits=[{x:10,y:0,w:2,h:12,key:variantKey(r),i:0}];
    expect(readout(d,v,h,o,LIGHT,10.5,5,hits,c)).toEqual(readout(d,v,h,o,LIGHT,10.5,5,hits));
    expect(readout(d,v,h,o,LIGHT,10.5,free+1,hits,c).map(l=>l.text)).toEqual(['S1','het ref/alt','chr1:10 A>C']);
    expect(readout(d,v,h,o,LIGHT,50.5,free+1,hits,c)).toEqual([]);
    expect(readout(d,v,h,o,LIGHT,10.5,free+rh+3,hits,c)).toEqual([]);
    expect(gtAt(g,d.gt!,o.gtv,50.5,free+1,free)).toBeUndefined();expect(gtAt(g,d.gt!,o.gtv,10.5,free-1,free)).toBeUndefined();
    expect(gtAt(g,d.gt!,o.gtv,10.5,free+5*rh,free)).toBeUndefined();expect(gtAt(g,d.gt!,o.gtv,-1,free+1,free)).toBeUndefined();
    expect(readout(d,v,h,{},LIGHT,10.5,free+1,hits,c)).toEqual(readout(d,v,h,{},LIGHT,10.5,free+1,hits));
  });
  it('pushes one rows hit',()=>{
    const r=rec(10,'C'),{d,order}=mk([r],[['0/1','0/0','1/1']],['A','B','C']),p=new Rec(),dr=drawTrack(p,d,win(0,100,100),free+2*rh,{gtv:{order,first:1,rh}},LIGHT);
    const g=dr.hits.filter(x=>x.key==='g');expect(g).toEqual([{x:0,y:free,w:100,h:2*rh,key:'g'}]);expect(dr.gt?.cols).toBe(100);
  });
});
