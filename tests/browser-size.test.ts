// @vitest-environment jsdom
import {afterEach,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {LIGHT,readColors,type Colors} from '../src/browser/colors';
import {TrackView} from '../src/browser/track-view';
import {BrowserWorker} from '../src/browser/worker-client';
import {drawRuler} from '../src/browser/draw/ruler';
import {drawTrack,type Painter,type TextOpts,type ViewWindow} from '../src/browser/painter';
import type {AlignmentData,FeatureData,SequenceData,SignalData,VariantData} from '../src/browser/data/types';
import type {BedRecord} from '../src/formats/bed';
import type {VcfRecord} from '../src/formats/vcf';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const H='https://h.test/';
/** The compiled stylesheet, once for the file. */
let CSS='';
beforeAll(()=>{
  const out=join(mkdtempSync(join(tmpdir(),'gbsize-')),'out.css');execFileSync('npx',['--no-install','@tailwindcss/cli','-i','src/browser/style.css','-o',out,'--minify'],{stdio:'ignore'});
  CSS=readFileSync(out,'utf8').replace(/^\/\*![^*]*\*\/\n?/,'');
},60000);
let made:{b:GenomeBrowser;el:HTMLElement}[]=[],fonts:string[]=[];
/** A context that records every font it is given. */
const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{if(k==='font')fonts.push(v);t[k]=v;return true;}});
beforeEach(()=>{
  const files:Record<string,string>={'reads.bam':'reads.bam','reads.bam.bai':'reads.bam.bai','ref.2bit':'ref.2bit','genes.gff3.gz':'genes.gff3.gz','genes.gff3.gz.tbi':'genes.gff3.gz.tbi','signal.bw':'signal.bw','variants.vcf':'variants.vcf'};fonts=[];
  vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const f=files[String(url).replace(H,'').replace(/\?.*$/,'')];if(f===undefined)return new Response('',{status:404});
    const b=raw(f),m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
    const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
    return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
  });
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
  vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
});
afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.head.replaceChildren();document.body.replaceChildren();});
const genes={url:H+'genes.gff3.gz',name:'Genes'},vcf={url:H+'variants.vcf',name:'Variants'},bam={url:H+'reads.bam',name:'Sample A'},bw={url:H+'signal.bw',name:'ATAC'};
async function mk(config:BrowserConfig={}){
  const el=document.createElement('div');document.body.append(el);
  const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.2bit'},...config});made.push({b,el});
  const root=el.querySelector<HTMLElement>('.ak-browser')!,height=(name:string)=>b.getState().tracks.find(t=>root.querySelector(`.ak-track[data-id="${t.id}"]`)?.getAttribute('aria-label')?.startsWith(name+' track'))?.height;
  return {b,el,root,height};
}
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
const style=()=>{const s=document.createElement('style');s.textContent=CSS;document.head.append(s);};

describe('size option',()=>{
  it('defaults to compact and takes large',async()=>{
    expect((await mk()).root.dataset.size).toBe('compact');
    expect((await mk({size:'large'})).root.dataset.size).toBe('large');
    expect((await mk({size:'compact'})).root.dataset.size).toBe('compact');
  });
  it('falls back to compact for a value it does not know',async()=>{
    for(const v of ['huge','LARGE','',1,null])expect((await mk({size:v as never})).root.dataset.size).toBe('compact');
  });
  it('setSize switches the attribute, falls back to compact and redraws every track',async()=>{
    const {b,root}=await mk({tracks:[genes,vcf,bw]});await frame();await frame();
    const draw=vi.spyOn(TrackView.prototype,'draw');
    b.setSize('large');expect(root.dataset.size).toBe('large');await frame();
    expect(new Set(draw.mock.instances.map(t=>(t as TrackView).name))).toEqual(new Set(['Sequence','Genes','Variants','ATAC']));
    draw.mockClear();b.setSize('nope' as never);expect(root.dataset.size).toBe('compact');await frame();expect(draw.mock.calls.length).toBeGreaterThanOrEqual(4);
  });
  it('is not part of the state, the session or the address',async()=>{
    const {b}=await mk({size:'large',tracks:[genes]});b.setSize('compact');
    expect(JSON.stringify(b.getState())).not.toMatch(/size|large|compact/);
    const s=b.exportSession();expect(s).not.toHaveProperty('size');expect(JSON.stringify(s)).not.toMatch(/"size"/);
  });
});

describe('default heights',()=>{
  it('are 1.25 times the compact ones in large mode: 30, 88, 245, 72 and 50 px',async()=>{
    const {height}=await mk({size:'large',tracks:[genes,vcf,bam,bw]});
    expect([height('Sequence'),height('Genes'),height('Variants'),height('Sample A'),height('ATAC')]).toEqual([30,88,50,245,72]);
    const c=await mk({tracks:[genes,vcf,bam,bw]});
    expect([c.height('Sequence'),c.height('Genes'),c.height('Variants'),c.height('Sample A'),c.height('ATAC')]).toEqual([24,70,40,196,58]);
  });
  it('keep an explicit height and the 24 to 1,000 px range',async()=>{
    const {height}=await mk({size:'large',tracks:[{...genes,height:70},{...vcf,height:5},{...bw,height:5000}]});
    expect([height('Genes'),height('Variants'),height('ATAC')]).toEqual([70,24,1000]);
  });
  it('setSize keeps the heights of the tracks in hand, and a later track takes the default of the size in force',async()=>{
    const {b,height}=await mk({tracks:[genes]});b.setSize('large');
    expect([height('Sequence'),height('Genes')]).toEqual([24,70]);
    await b.addTrack(bw);expect(height('ATAC')).toBe(72);
    b.setSize('compact');await b.addTrack(vcf);expect(height('Variants')).toBe(40);
  });
});

describe('text sizes',()=>{
  it('readColors gives 11 and 12 without the stylesheet, and reads --ak-text-xs and --ak-text-sm',()=>{
    expect([LIGHT.textXs,LIGHT.textSm]).toEqual([11,12]);
    const e=document.createElement('div');document.body.append(e);expect(readColors(e)).toMatchObject({textXs:11,textSm:12});
    e.style.setProperty('--ak-text-xs','13px');e.style.setProperty('--ak-text-sm','15.5px');expect(readColors(e)).toMatchObject({textXs:13,textSm:15.5});
    e.style.setProperty('--ak-text-xs','1rem');e.style.setProperty('--ak-text-sm','big');expect(readColors(e)).toMatchObject({textXs:11,textSm:12});
  });
  it('readColors reads 11 and 12 px compact and 12 and 14 px large from the compiled stylesheet',async()=>{
    style();const {b,root}=await mk();
    expect(readColors(root)).toMatchObject({textXs:11,textSm:12});
    b.setSize('large');expect(readColors(root)).toMatchObject({textXs:12,textSm:14});
    b.setSize('compact');expect(readColors(root)).toMatchObject({textXs:11,textSm:12});
  });
  it('the ruler labels on the canvas use 12 px in large mode',async()=>{
    style();const {b}=await mk({tracks:[genes]});await frame();await frame();
    expect(fonts.some(f=>/^11px /.test(f))).toBe(true);expect(fonts.some(f=>/^12px /.test(f))).toBe(false);
    fonts=[];b.setSize('large');await frame();
    expect(fonts.some(f=>/^12px /.test(f))).toBe(true);expect(fonts.some(f=>/^11px /.test(f))).toBe(false);
  });
  it('the export figure uses the large text: 12 px labels and 14 px base letters inside the 30 px sequence track',async()=>{
    style();const {b}=await mk({size:'large',tracks:[genes],locus:'chr1:1-60'});
    const svg=await vi.waitFor(async()=>{await frame();const x=new DOMParser().parseFromString(b.exportSvg(),'image/svg+xml');if(x.querySelectorAll('[data-part=Sequence] text').length<10)throw new Error('not yet');return x;},{timeout:4000,interval:5}),ruler=[...svg.querySelectorAll('[data-part=ruler] text')].slice(2);
    expect(ruler.length).toBeGreaterThan(2);expect(ruler.every(t=>t.getAttribute('font-size')==='12')).toBe(true);
    const seq=[...svg.querySelectorAll('[data-part=Sequence] text')].slice(2);expect(seq.length).toBeGreaterThan(10);expect(seq.every(t=>t.getAttribute('font-size')==='14')).toBe(true);
  });
});

describe('canvas text and rows follow the text sizes',()=>{
  class Rec implements Painter{
    texts:{s:string;x:number;y:number;o:TextOpts}[]=[];rects:{x:number;y:number;w:number;h:number;fill:string}[]=[];
    rect(x:number,y:number,w:number,h:number,fill:string){this.rects.push({x,y,w,h,fill});}
    line(){}path(){}clip(_x:number,_y:number,_w:number,_h:number,fn:()=>void){fn();}
    text(s:string,x:number,y:number,o:TextOpts){this.texts.push({s,x,y,o});}
    measure(s:string){return s.length*5;}
    pixels(){}
    curve(){}curves(){}
  }
  const big:Colors={...LIGHT,textXs:12,textSm:14},win=(start:number,end:number,width:number):ViewWindow=>({contig:'c',start,end,width});
  const sizes=(p:Rec)=>[...new Set(p.texts.map(t=>/(\d+)px/.exec(t.o.font!)![1]))];
  it('ruler, feature, variant, signal and alignment labels use textXs, with the ruler baseline at 37 of 44 px and feature rows 18 px apart',()=>{
    // A 12 px label fits these rows: ruler text spans about 28 to 40 px of 44, a feature label about yc-5 to yc+7 in an 18 px row.
    const r=new Rec();drawRuler(r,win(0,1000,800),44,big,{contigLength:5000});expect(sizes(r)).toEqual(['12']);expect(r.texts.length).toBeGreaterThan(2);expect([...new Set(r.texts.map(t=>t.y))]).toEqual([37]);
    const bed=(o:Partial<BedRecord>):BedRecord=>({contig:'c',start:400,end:600,strand:0,extra:{},name:'GENE',...o});
    const f:FeatureData={type:'feature',start:0,end:1000,truncated:false,mode:'expanded',features:[bed({})],rows:Int32Array.from([0])};
    const fp=new Rec();drawTrack(fp,f,win(0,1000,1000),88,{},big);expect(fp.texts.map(t=>t.s)).toEqual(['GENE']);expect(sizes(fp)).toEqual(['12']);
    const f2:FeatureData={...f,features:[bed({}),bed({name:'GENE2'})],rows:Int32Array.from([0,1])};
    const f2p=new Rec();drawTrack(f2p,f2,win(0,1000,1000),88,{},big);expect(f2p.texts.map(t=>[t.s,t.y])).toEqual([['GENE',28],['GENE2',46]]);
    const sv:VcfRecord={contig:'c',pos:101,start:100,end:900,id:[],ref:'N',alt:['<DEL>'],qual:null,filter:[],info:{SVTYPE:'DEL',SVLEN:'-800'},cls:'sv'} as unknown as VcfRecord;
    const vd={type:'variant',start:0,end:1000,truncated:false,records:[sv],at:{start:Int32Array.from([100]),end:Int32Array.from([900])}} as unknown as VariantData;
    const vp=new Rec();drawTrack(vp,vd,win(0,1000,1000),50,{},big);expect(vp.texts).toHaveLength(1);expect(sizes(vp)).toEqual(['11']);
    const sd:SignalData={type:'signal',start:0,end:100,truncated:false,values:Float32Array.from({length:100},(_,i)=>i),how:'mean'} as SignalData;
    const sp=new Rec();drawTrack(sp,sd,win(0,100,100),72,{},big);expect(sizes(sp)).toEqual(['12']);
    const plate=sp.rects.find(q=>q.fill===big.bg&&q.x===0&&q.y===0)!;expect(plate.h).toBe(15);expect(sp.texts[0].y).toBe(12);
    const cp=new Rec();drawTrack(cp,sd,win(0,100,100),58,{},LIGHT);expect(cp.rects.find(q=>q.fill===LIGHT.bg&&q.x===0&&q.y===0)!.h).toBe(14);expect(cp.texts[0].y).toBe(11);
  });
  it('the deletion length in a 10 px read row uses textXs',()=>{
    const n=100,d:AlignmentData={type:'alignment',start:0,end:n,truncated:false,tid:0,junctions:{start:new Int32Array(0),end:new Int32Array(0),count:new Uint32Array(0),strand:new Uint8Array(0)},batch:{n:1,start:Int32Array.from([0]),end:Int32Array.from([60]),flag:Uint16Array.from([0]),mapq:Uint8Array.from([60])} as never,
      cov:{start:0,depth:new Uint32Array(n).fill(10),counts:new Uint32Array(4*n),ins:new Uint32Array(n),del:new Uint32Array(n),shared:new Uint8Array(n),insAt:new Int32Array(0),insLen:new Uint16Array(0)},
      layout:{idx:Uint32Array.from([0]),row:Int32Array.from([0]),rows:1,mm:{read:new Uint32Array(),pos:new Int32Array(),base:new Uint8Array(),q:new Uint8Array()},ins:{read:new Uint32Array(),pos:new Int32Array(),len:new Int32Array()},
        del:{read:Uint32Array.from([0]),pos:Int32Array.from([20]),len:Int32Array.from([4])},clip:{read:new Uint32Array(),pos:new Int32Array(),len:new Int32Array()},skip:{read:new Uint32Array(),pos:new Int32Array(),len:new Int32Array()}}} as AlignmentData;
    const p=new Rec();drawTrack(p,d,win(0,100,700),245,{},big);expect(p.texts.find(t=>t.s==='4')!.o.font).toMatch(/^12px /);
  });
  it('sequence letters use textSm and their rows move with it: rows at 2 and 21 px for 12, 4 and 27 px for 14',()=>{
    const s:SequenceData={type:'sequence',start:0,end:2,truncated:false,seq:'AC'};
    const a=new Rec();drawTrack(a,s,win(0,2,20),24,{},LIGHT);
    expect(a.texts.map(t=>[t.s,t.y,/^\d+ (\d+)px/.exec(t.o.font!)![1]])).toEqual([['A',15,'12'],['C',15,'12'],['T',34,'12'],['G',34,'12']]);
    const b=new Rec();drawTrack(b,s,win(0,2,20),30,{},big);
    expect(b.texts.map(t=>[t.s,t.y,/^\d+ (\d+)px/.exec(t.o.font!)![1]])).toEqual([['A',19,'14'],['C',19,'14'],['T',42,'14'],['G',42,'14']]);
    const blocks=(c:Colors)=>{const p=new Rec();drawTrack(p,s,win(0,2,2),30,{},c);return p.rects.filter(r=>r.fill!==c.warn).map(r=>[r.y,r.h]);};
    expect(blocks(LIGHT)).toEqual([[5,12],[5,12],[24,12],[24,12]]);
    // At the 30 px default of large mode the complement row starts at the bottom edge, as it does at 24 px in compact mode.
    expect(blocks(big)).toEqual([[7,14],[7,14],[30,14],[30,14]]);
  });
});

describe('the compiled stylesheet',()=>{
  const rule=(sel:string)=>{const i=CSS.indexOf(sel+'{');return i<0?'':CSS.slice(i,CSS.indexOf('}',i)+1);};
  it('holds the large rule under .ak-browser with the brief values, at the specificity of .ak-browser',()=>{
    const r=rule('.ak-browser:where([data-size=large])');
    for(const d of ['--ak-text-xs:12px','--ak-text-sm:14px','--ak-text-md:15px','--ak-text-lg:19px','--ak-control:32px','--ak-gutter:184px'])expect(r,d).toContain(d);
  });
  it('gives the legend a fixed two-line height in large mode and one line in compact mode',()=>{
    expect(rule('.ak-browser[data-size=large] .ak-legend')).toContain('height:32px');
    expect(rule('.ak-browser .ak-legend')).toContain('height:16px');
  });
  it('lets the coarse 44 px control win in both sizes',async()=>{
    expect(CSS.indexOf('.ak-browser[data-pointer=coarse]{--ak-control:44px}')).toBeGreaterThan(-1);expect(CSS).not.toContain('.ak-browser[data-size=large]{');
    style();const {b,root}=await mk({size:'large'}),ctl=()=>getComputedStyle(root).getPropertyValue('--ak-control').trim();
    root.dataset.pointer='fine';expect(ctl()).toBe('32px');root.dataset.pointer='coarse';expect(ctl()).toBe('44px');
    b.setSize('compact');expect(ctl()).toBe('44px');root.dataset.pointer='fine';expect(ctl()).toBe('28px');
  });
  it('gives the text utilities and the root line heights that follow the size',()=>{
    // gb:text-sm is used nowhere, so it is not compiled; the root text is the text-sm size.
    for(const [k,n] of [['xs',3],['md',5],['lg',5]] as const)expect(rule(`.ak-browser .gb\\:text-${k}`)).toContain(`line-height:calc(var(--ak-text-${k}) + ${n}px)`);
    expect(readFileSync('src/browser/style.css','utf8')).toContain('@utility text-sm { font-size: var(--ak-text-sm); line-height: calc(var(--ak-text-sm) + 4px); }');
    expect(rule('.ak-browser')).toContain('font:400 var(--ak-text-sm)/calc(var(--ak-text-sm) + 4px) ');
  });
});

describe('the footer legend',()=>{
  const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();if(!await f())throw new Error('not yet');},{timeout:4000,interval:5});
  const keys=(root:HTMLElement)=>[...root.querySelectorAll<HTMLElement>('.ak-legend [data-key]')].map(x=>x.dataset.key);
  const nodes=(root:HTMLElement)=>[...root.querySelectorAll('.ak-legend *')];
  const busy=(root:HTMLElement)=>!!root.querySelector('[role=progressbar]');
  const ALL=['seq','snv','mnv','ins','del','sv','bnd','quiet-fwd','quiet-rev','shared','single','insertion','deletion','softclip','cds','utr','signal-pos','signal-neg'];
  /** A painter that draws nothing, for the legend a drawing returns. */
  const none:Painter={rect(){},line(){},path(){},text(){},clip(_x,_y,_w,_h,fn){fn();},measure:s=>s.length*5,pixels(){},curve(){},curves(){}};
  it('is a fixed list per track type, so panning across windows with and without an MNV keeps the same footer nodes',async()=>{
    const draw=vi.spyOn(TrackView.prototype,'draw'),{b,root}=await mk({tracks:[vcf,bam,genes,bw],locus:'chr1:1101-1900'});
    await until(()=>!busy(root)&&keys(root).length);await frame();
    expect(keys(root)).toEqual(ALL);const n0=nodes(root);
    // What the Variants track drew in each window: SNV alone at 1,101 to 1,900, the MNV at 2,000 in the next window, nothing past 20,000.
    const drawn:string[][]=[];
    for(const l of ['chr1:1601-2400','chr1:1101-1900','chr1:20001-20800','chr1:1601-2400']){
      draw.mockClear();b.setLocus(l);await until(()=>!busy(root)&&draw.mock.instances.some(t=>(t as TrackView).name==='Variants'));await frame();
      const i=draw.mock.instances.map(t=>(t as TrackView).name).lastIndexOf('Variants'),[[{d,v}],c]=draw.mock.calls[i],tv=draw.mock.instances[i] as TrackView;
      drawn.push(d?drawTrack(none,d,v,tv.height,{},c).legend:[]);
      expect(nodes(root)).toHaveLength(n0.length);nodes(root).forEach((x,j)=>expect(x,l).toBe(n0[j]));
    }
    expect(drawn).toEqual([['mnv'],['snv'],[],['mnv']]);
  });
  it('keeps the keys of a track while it loads, before its first data and on a contig switch',async()=>{
    const real=BrowserWorker.prototype.fetch,held:(()=>void)[]=[];
    const hold=vi.spyOn(BrowserWorker.prototype,'fetch').mockImplementation(function(this:BrowserWorker,j,p){return new Promise((ok,no)=>{held.push(()=>{real.call(this,j,p).then(ok,no);});});});
    const {b,root}=await mk({tracks:[bam],locus:'chr1:1101-1900'}),A=['seq','quiet-fwd','quiet-rev','shared','single','insertion','deletion','softclip'];
    await until(()=>busy(root)&&held.length);expect(keys(root)).toEqual(A);
    held.splice(0).forEach(go=>go());await until(()=>!busy(root));const n0=nodes(root);
    b.setLocus('chr2:1001-1800');await until(()=>busy(root)&&held.length);await frame();
    expect(keys(root)).toEqual(A);nodes(root).forEach((x,j)=>expect(x).toBe(n0[j]));
    hold.mockRestore();held.splice(0).forEach(go=>go());await until(()=>!busy(root));expect(keys(root)).toEqual(A);
  });
  it('changes when an alignment track switches to density and back',async()=>{
    const {b,root}=await mk({tracks:[bam],locus:'chr1:1101-1900'}),A=['seq','quiet-fwd','quiet-rev','shared','single','insertion','deletion','softclip'];
    await until(()=>!busy(root)&&keys(root).length>1);expect(keys(root)).toEqual(A);
    const id=root.querySelector('.ak-track[aria-label^="Sample A"]')!.getAttribute('data-id'),set=(mode:string)=>{const s=b.getState();b.setState({...s,tracks:s.tracks.map(t=>t.id===id?{...t,mode}:t)});};
    set('density');await until(()=>keys(root).length===2);expect(keys(root)).toEqual(['seq','shared']);
    set('expanded');await until(()=>keys(root).length>2);expect(keys(root)).toEqual(A);
  });
  it('gives feature and variant tracks the density key in density display, under the unit they count',async()=>{
    for(const [t,text] of [[genes,'Genesfeatures per bin'],[vcf,'Variantsrecords per bin']] as const){
      const {root}=await mk({tracks:[{...t,mode:'density'}],locus:'chr1:1101-1900'});
      await until(()=>keys(root).length>1);expect(keys(root)).toEqual(['seq','density']);expect(root.querySelector('.ak-legend [data-key=density]')!.textContent).toBe(text);
    }
  });
  it('keeps the box of the pointer position: tabular numbers and the width of the longest position of the contig',async()=>{
    const {b,root}=await mk({tracks:[genes],locus:'chr1:10001-18700'}),pos=root.querySelector<HTMLElement>('[data-pos]')!;
    expect(pos.className).toContain('gb:inline-flex gb:flex-col');expect(pos.dataset.max).toBe('chr1:40,000');
    b.setLocus('chr2:1-800');await frame();expect(pos.dataset.max).toBe('chr2:12,000');
    // The sizer is a hidden line of no height under the text; the root gives tabular numbers.
    const r=CSS.slice(CSS.indexOf('.ak-browser [data-pos]:after{'),CSS.indexOf('}',CSS.indexOf('.ak-browser [data-pos]:after{'))+1);
    for(const d of ['content:attr(data-max)','height:0','overflow:hidden','visibility:hidden'])expect(r,d).toContain(d);
    expect(CSS.slice(CSS.indexOf('.ak-browser{'))).toMatch(/^\.ak-browser\{[^}]*font-variant-numeric:tabular-nums/);
    // The container query that hides it under 768 px comes after the display it overrides.
    expect(CSS.indexOf('@container not (min-width:768px){.ak-browser .gb\\:\\@max-mid\\:hidden')).toBeGreaterThan(CSS.indexOf('.ak-browser .gb\\:inline-flex{'));
  });
});
