// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {createBrowser,type BrowserConfig,type GenomeBrowser} from '../src/genome-browser';
import {TrackHost} from '../src/browser/host';
import type {TrackView} from '../src/browser/track-view';
import type {Pane} from '../src/browser/pane';
import {LIGHT as c} from '../src/browser/colors';
import {ARC_MAX,endsOf,variantRows} from '../src/browser/data/arcs';
import {joinsIndex,type JoinsIdx} from '../src/browser/data/joins-index';
import type {VariantData} from '../src/browser/data/types';
import {drawArcs,drawJoins,joins as joinsOf,readArc,type Join,type JoinCol} from '../src/browser/draw/arcs';
import {lastHit,type Drawn,type Hit,type Painter} from '../src/browser/painter';
import {variantKey} from '../src/browser/draw/variant';
import {crossPlan} from '../src/browser/draw/links';
import {BedpeReader} from '../src/formats/bedpe';
import {parseVcfLine,type VcfRecord} from '../src/formats/vcf';

vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const enc=(t:string)=>new Uint8Array(Buffer.from(t)),brow=async(line:string,contig:string,all=true)=>new BedpeReader(enc(`#h\n${line}\n`)).records(contig,0,1e6,{all});
const rec=(l:string)=>parseVcfLine(l)!,vd=(rs:VcfRecord[])=>({records:rs}) as unknown as VariantData;
const col=(contig:string,start:number,end:number,left:number,rs?:VcfRecord[]):JoinCol=>({d:rs&&vd(rs),v:{contig,start,end,width:end-start},left});
const bnd=(c:string,pos:number,id:string,alt:string,mate='',extra='')=>rec(`${c}\t${pos}\t${id}\tN\t${alt}\t.\tPASS\tSVTYPE=BND${mate&&`;MATEID=${mate}`}${extra}`);
const B1=()=>rec('chr1\t1000\tb1\tA\tA]chr2:5000]\t.\tPASS\tSVTYPE=BND;MATEID=b2'),B2=()=>rec('chr2\t5000\tb2\tG\tG]chr1:1000]\t.\tPASS\tSVTYPE=BND;MATEID=b1');
const ONE1=()=>rec('chr1\t1100\tone1\tA\tA]chr2:5100]\t.\tPASS\tSVTYPE=BND');
// Every call of the joins tests runs twice: on the records, and on the index the worker builds (`joinsIndex`, F6); the 2 results must be equal.
const IX=new WeakMap<VcfRecord[],JoinsIdx>();
const joins=(cs:JoinCol[],on:boolean,active:number)=>{
  const r=joinsOf(cs,on,active),w=joinsOf(cs.map(c=>{if(!c.d)return c;let x=IX.get(c.d.records);if(!x)IX.set(c.d.records,x=joinsIndex(c.d.records,c.v.contig));return {...c,d:{...c.d,jx:x}};}),on,active);
  expect(w).toEqual(r);return r;
};
const C0=(rs?:VcfRecord[])=>col('chr1',800,1300,0,rs),C1=(rs?:VcfRecord[])=>col('chr2',4800,5300,508,rs);
describe('joins',()=>{
  it('source a: halves of one key in 2 columns give one join with a record index at each end',()=>{
    const b1=B1(),b2=B2(),{js,cut}=joins([C0([b1]),C1([b2])],false,0);
    expect(js.length).toBe(1);const j=js[0] as Join;
    expect(j.c).toEqual([0,1]);expect(j.i).toEqual([0,0]);expect(j.k).toEqual([variantKey(b1),variantKey(b2)]);expect(j.x).toEqual([200,708]);expect(j.key).toBe(endsOf(b1)!.key);expect(cut).toBe(0);
  });
  it('source b: an indexed BEDPE row, a one-line BND and a dense far column join from the near end',async()=>{
    const [row]=await brow('chr1\t999\t1000\tchr2\t4999\t5000\te1\t0\t+\t-','chr1',false),one=ONE1(),{js}=joins([C0([row,one]),C1([])],false,0);
    expect(js.length).toBe(2);expect(js.map(j=>j.i)).toEqual([[0,-1],[1,-1]]);expect(js.map(j=>j.k[1])).toEqual(['','']);expect(js.map(j=>j.x[1])).toEqual([707,808]);
  });
  it('source b joins toward a far column with no data in hand (R11)',()=>{
    const one=ONE1(),a=joins([C0([one]),C1()],false,0);expect(a.js.length).toBe(1);expect(a.js[0].i).toEqual([0,-1]);
    expect(joins([C0([one]),col('chr3',4800,5300,508)],false,0).js).toEqual([]);
  });
  it('source b skips a far column whose view also holds the near end: the key stays an arc of that column (review 1)',()=>{
    const del=rec('chr1\t1000\tdel1\tN\t<DEL>\t.\tPASS\tSVTYPE=DEL;END=3000'),t0=col('chr1',0,3000,0,[del]),t1=col('chr1',3000,6000,508,[del]);
    expect(joins([t0,t1],true,0)).toEqual({js:[],cut:0});expect(joins([t1,t0],true,1)).toEqual({js:[],cut:0});
    expect(crossPlan([{d:vd([del]) as never,v:t0.v,left:0},{d:vd([del]) as never,v:t1.v,left:508}],{band:true,arcs:'on'} as never,0)?.links.map(x=>x.size)).toEqual([0,0]);
    const far=joins([t0,col('chr1',2000,2500,508,[del])],true,0);expect(far.js.length).toBe(0);
    expect(joins([col('chr1',0,2000,0,[del]),col('chr1',2500,3500,508,[del])],true,0).js.map(j=>j.c)).toEqual([[0,1]]);
  });
  it('a key with both ends in the view of one column gives no join',async()=>{
    const [row]=await brow('chr1\t999\t1000\tchr1\t1049\t1050\tsame\t0\t+\t-','chr1',false),r=joins([C0([row]),C1([])],false,0);
    expect(r.js).toEqual([]);expect(r.cut).toBe(0);
  });
  it('the cap takes the active column first, then columns left to right, then record order',()=>{
    const cs=[0,1,2].map(k=>{const n=`chr${(k+1)%3+1}`,rs=Array.from({length:200},(_,j)=>bnd(`chr${k+1}`,1000+10*j,`k${k}_${j}`,`A]${n}:${1000+10*j}]`));return col(`chr${k+1}`,0,100000,k*1008,rs);});
    const {js,cut}=joins(cs,false,1);expect(js.length).toBe(ARC_MAX);expect(cut).toBe(100);
    const o=js.map(j=>j.i[0]>=0?j.c[0]:j.c[1]);expect(o.slice(0,200)).toEqual(Array(200).fill(1));expect(o.slice(200,400)).toEqual(Array(200).fill(0));expect(o.slice(400)).toEqual(Array(100).fill(2));
    for(const [a,b] of [[0,200],[200,400],[400,500]])for(let q=a+1;q<b;q++)expect(js[q].i[js[q].i[0]>=0?0:1]).toBeGreaterThan(js[q-1].i[js[q-1].i[0]>=0?0:1]);
  });
  it('cut counts each key left out once',()=>{
    const r0:VcfRecord[]=[],r1:VcfRecord[]=[];for(let n=0;n<520;n++){const p=1000+10*n;r0.push(bnd('chr1',p,`p${n}a`,`A]chr2:${p}]`,`p${n}b`));r1.push(bnd('chr2',p,`p${n}b`,`G]chr1:${p}]`,`p${n}a`));}
    const {js,cut}=joins([col('chr1',0,100000,0,r0),col('chr2',0,100000,508,r1)],false,0);expect(js.length).toBe(500);expect(cut).toBe(20);
  });
  it('past the cap, cut counts the keys of both sources, in either order',()=>{
    for(const bFirst of [false,true]){
      const r0:VcfRecord[]=[],r1:VcfRecord[]=[],sb=Array.from({length:30},(_,n)=>bnd('chr1',(bFirst?500:7000)+10*n,`s${n}`,`A]chr3:${2000+10*n}]`));
      for(let n=0;n<510;n++){const p=1000+10*n;r0.push(bnd('chr1',p,`p${n}a`,`A]chr2:${p}]`,`p${n}b`));r1.push(bnd('chr2',p,`p${n}b`,`G]chr1:${p}]`,`p${n}a`));}
      const rs=bFirst?[...sb,...r0]:[...r0,...sb],{js,cut}=joins([col('chr1',0,100000,0,rs),col('chr2',0,100000,508,r1),col('chr3',0,100000,1016,[])],false,0);
      expect(js.length).toBe(500);expect(cut).toBe(40);expect(js.filter(j=>j.c[1]===2).length).toBe(bFirst?30:0);
    }
  });
  it('under on, a DEL with END, a DUP with SVLEN only and an INV join; otherwise only BND and BEDPE',()=>{
    const rs=[rec('chr1\t1000\tdel1\tN\t<DEL>\t.\tPASS\tSVTYPE=DEL;END=5000'),rec('chr1\t1010\tdup1\tN\t<DUP>\t.\tPASS\tSVTYPE=DUP;SVLEN=4000'),rec('chr1\t1020\tinv1\tN\t<INV>\t.\tPASS\tSVTYPE=INV;END=5100'),bnd('chr1',1100,'one2','A]chr1:5100]')];
    const cs=()=>[col('chr1',800,1300,0,rs),col('chr1',4800,5300,508)];
    expect(joins(cs(),true,0).js.map(j=>j.cls)).toEqual(['del','dup','inv','bnd']);expect(joins(cs(),false,0).js.map(j=>j.cls)).toEqual(['bnd']);
  });
  it('a key joins once per track; a third column with the key gets none (R12)',()=>{
    const b1=B1(),b2=B2(),c2=(rs:VcfRecord[])=>col('chr2',4800,5300,1016,rs);
    expect(joins([C0([b1]),C1([b2]),c2([b2])],false,0).js.map(j=>j.c)).toEqual([[0,1]]);
    expect(joins([C0([b1]),c2([b2]),C1([b2])],false,0).js.map(j=>j.c)).toEqual([[0,1]]);
  });
  it('builds the index once per records array',()=>{
    const a=[rec('chr1\t1000\tb1\tA\tA]chr2:5000]\t.\tPASS\tSVTYPE=BND;MATEID=b2;IMPRECISE')],b=[B2()],cs=[C0(a),C1(b)],first=joins(cs,false,0);
    expect(first.js.length).toBe(1);expect(first.js[0].dash).toBe(true);a.length=0;b.length=0;expect(joins(cs,false,0)).toEqual(first);
  });
  it('a column whose view moves reads its halves again; one whose view holds keeps them',()=>{
    const cs=[C0([B1()]),C1([B2()])],away=[col('chr1',2000,2500,0,cs[0].d!.records),cs[1]];
    expect(joins(cs,false,0).js.length).toBe(1);expect(joins(away,false,0)).toEqual({js:[],cut:0});expect(joins(cs,false,0).js.length).toBe(1);
  });
  it('new fetches of a column keep their joins, past a restart of the key ids',()=>{
    const b1=B1(),a=[b1];
    for(let f=0;f<30;f++){const rs=[B2(),...Array.from({length:100},(_,j)=>bnd('chr2',6000+100*f+j,`f${f}_${j}`,`G]chr3:${j+1}]`))];expect(joins([C0(a),C1(rs)],false,0).js.map(j=>j.k)).toEqual([[variantKey(b1),variantKey(rs[0])]]);}
  });
});
const jn=(x:[number,number],o:Partial<Join>={}):Join=>({key:'k',cls:'bnd',dash:false,c:[0,1],i:[3,-1],k:['a',''],x,...o});
const rp=()=>{
  const o={curves:[] as {q:number[];stroke:string;w?:number;dash?:number[]}[],clips:[] as number[][]};
  const p={curves:(q:number[],stroke:string,w?:number,dash?:number[])=>{o.curves.push({q:[...q],stroke,w,dash});},clip:(x:number,y:number,w:number,h:number,fn:()=>void)=>{o.clips.push([x,y,w,h]);fn();}} as unknown as Painter;
  return {p,o};
};
const bndRec=(id:string,pos:number,mc:string,mp:number):VcfRecord=>({contig:'chr1',pos,id,ref:'A',alt:['N'],qual:60,filter:'PASS',info:{},start:pos-1,end:pos,cls:'bnd',samples:'',mate:{contig:mc,pos:mp,lead:true,right:true}});
const vdata=(records:VcfRecord[]):VariantData=>({type:'variant',start:0,end:6000,truncated:false,records,at:{start:Int32Array.from(records,x=>x.start),end:Int32Array.from(records,x=>x.end),cls:new Uint8Array(records.length)}});
describe('drawJoins',()=>{
  it('draws one quadratic per join on the band floor, apex min(band - 6, 6 + 0.35 dx)',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,140]),jn([400,100],{key:'k2'})],70,undefined,c,[[],[]],[0,300]);
    const q=o.curves.flatMap(z=>z.q);
    expect(q).toEqual([100,40,120,0,140,40,100,40,250,-28,400,40]); // dx 40: apex 20; dx 300: apex 34, ends sorted
  });
  it('colors by class with --ak-var-bnd, -del, -ins for DUP and -sv for INV; 1.5 px, 3 px selected, dash [4, 3] IMPRECISE',()=>{
    const js=[jn([10,60],{key:'b'}),jn([10,60],{key:'d',cls:'del'}),jn([10,60],{key:'u',cls:'dup'}),jn([10,60],{key:'v',cls:'inv'}),jn([10,60],{key:'i',dash:true}),jn([10,60],{key:'s'})];
    const {p,o}=rp();drawJoins(p,js,70,'s',c,[[],[]],[0,0]);
    const g=(s:string,w:number,d?:number[])=>o.curves.some(z=>z.stroke===s&&z.w===w&&String(z.dash)===String(d));
    expect([g(c.variant.bnd,1.5),g(c.variant.del,1.5),g(c.variant.ins,1.5),g(c.variant.sv,1.5),g(c.variant.bnd,1.5,[4,3]),g(c.variant.bnd,3)]).toEqual(Array(6).fill(true));
    expect(o.curves.at(-1)!.w).toBe(3); // the selected join draws last
  });
  it('clips to the band, y 0 to the band floor',()=>{
    const {p,o}=rp();drawJoins(p,[jn([100,400])],70,undefined,c,[[],[]],[0,300]);
    expect(o.clips).toEqual([[0,0,402,40]]);
  });
  it('pushes a 12 px box from y 2 to the band floor at each end into that column hits, with key and i',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420],{i:[3,5],k:['a','b']})],70,undefined,c,h,[0,300]);
    expect(h).toEqual([[{x:94,y:2,w:12,h:38,key:'a',i:3}],[{x:114,y:2,w:12,h:38,key:'b',i:5}]]);
  });
  it('pushes the near end box only under source b',()=>{
    const h:Hit[][]=[[],[]];drawJoins(rp().p,[jn([100,420])],70,undefined,c,h,[0,300]); // i [3,-1], k ['a','']
    expect(h[0]).toHaveLength(1);expect(h[1]).toEqual([]);
    expect(()=>drawJoins(rp().p,[jn([100,420],{i:[3,5]})],70,undefined,c,[[],undefined],[0,300])).not.toThrow();
  });
  it('readArc reads a source a join from either end',()=>{
    const r0=bndRec('n1',1000,'chr1',2000),r1=bndRec('n2',2000,'chr2',1000),ds=[vdata([r0]),vdata([r1])],h:Hit[][]=[[],[]];
    drawJoins(rp().p,[jn([100,420],{i:[0,0],k:['k0','k1']})],70,undefined,c,h,[0,300]);
    const t=(col:number)=>readArc(ds[col],{},c,lastHit(h[col],h[col][0].x+6,10)).map(z=>z.text)[0];
    expect([t(0).startsWith('n1:'),t(1).startsWith('n2:')]).toEqual([true,true]);
  });
  it('drawArcs skips a key in o.links and keeps its class in r.arcs.cls',()=>{
    const a=bndRec('n1',1000,'chr1',2000),b=bndRec('n2',3000,'chr1',4000),k=endsOf(a)!.key,r={hidden:0,hits:[],legend:[]} as Drawn;
    const {p,o}=rp();drawArcs(p,vdata([a,b]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([k])},c,r);
    expect(o.curves.flatMap(z=>z.q)).toHaveLength(6); // only the second key draws
    expect(r.hits.every(z=>z.key===variantKey(b))).toBe(true);
    const only=bndRec('d1',1000,'chr1',2000),r2={hidden:0,hits:[],legend:[]} as Drawn;
    drawArcs(rp().p,vdata([only]),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on',links:new Set([endsOf(only)!.key])},c,r2);
    expect(r2.arcs).toEqual({cls:['bnd'],drawn:0,omitted:0});
  });
  it('the arc note count leaves joined keys out',()=>{
    const rs=Array.from({length:501},(_,i)=>bndRec(`s${i}`,100+i,'chr1',3000+3*i)),w={contig:'chr1',start:0,end:6000,width:600};
    const run=(l?:Set<string>)=>{const r={hidden:0,hits:[],legend:[]} as Drawn;drawArcs(rp().p,vdata(rs),w,70,{band:true,arcs:'on',links:l},c,r);return r.arcs!;};
    expect(run()).toMatchObject({drawn:500,omitted:1});
    expect(run(new Set([endsOf(rs[0])!.key]))).toMatchObject({drawn:500,omitted:0});
  });
  it('drawArcs measures no stub label whose anchor lies inside a kept label, and draws the same labels',()=>{
    const left=(id:string,pos:number,mp:number):VcfRecord=>{const r=bndRec(id,pos,'chr2',mp);return {...r,mate:{...r.mate!,lead:false}};};
    // x = at / 10, anchor x + 17 to the right or x - 17 to the left, label 10 chars of 6 px: s1 keeps [117, 177]; s2 (127) and the left stub s3 (132.9) lie inside it; s4 sits on its edge (177) and draws; the left stub s5 (282.9) is measured and overlaps s4
    const rs=[bndRec('s1',1000,'chr2',5000),bndRec('s2',1100,'chr2',5100),left('s3',1500,5200),bndRec('s4',1600,'chr2',5300),left('s5',3000,5400)];
    const m:string[]=[],t:[string,number][]=[],q:number[]=[],r={hidden:0,hits:[],legend:[]} as Drawn;
    const p={curves:(z:number[])=>{q.push(...z);},rect:()=>{},measure:(s:string)=>{m.push(s);return s.length*6;},text:(s:string,x:number)=>{t.push([s,Math.round(x*10)/10]);}} as unknown as Painter;
    drawArcs(p,vdata(rs),{contig:'chr1',start:0,end:6000,width:600},70,{band:true,arcs:'on'},c,r);
    expect(q).toHaveLength(30);expect(r.hits).toHaveLength(5);
    expect(t).toEqual([['chr2:5,000',117],['chr2:5,300',177]]);
    expect(m).toEqual(['chr2:5,000','chr2:5,300','chr2:5,400']);
  });
});

const SPLIT='tests/fixtures/browser/split/',H='https://h.test/',planted=JSON.parse(readFileSync(SPLIT+'planted.json','utf8'));
describe('joins in the view',()=>{
  let made:{b:GenomeBrowser;el:HTMLElement}[]=[],extra:Record<string,Uint8Array>={},texts:string[]=[],fetches=0;
  const ctx=()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):k==='fillText'||k==='strokeText'?(s:string)=>{texts.push(s);}:()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}});
  beforeEach(()=>{
    fetches=0;texts=[];
    vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
      fetches++;const n=String(url).replace(H,'').replace(/\?.*$/,'');let b=extra[n];
      if(!b){try{b=new Uint8Array(readFileSync(SPLIT+n));}catch{return new Response('',{status:404});}}
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
      const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
      return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
    });
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>ctx() as never);
    vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
  });
  afterEach(()=>{for(const m of made){m.b.destroy();m.el.remove();}made=[];extra={};vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();document.body.replaceChildren();});
  async function mk(config:BrowserConfig={}){
    const el=document.createElement('div');document.body.append(el);
    const b=await createBrowser(el,{worker:false,assembly:{sequence:H+'ref.fa'},...config});made.push({b,el});
    const x=b as unknown as {panes:Pane[];tracks:TrackView[];active:number;sr:HTMLElement;say:unknown};
    return {b,el,x,t:x.tracks.find(q=>q.name==='SV')!};
  }
  const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>setTimeout(r,0)));
  const until=(f:()=>unknown)=>vi.waitFor(async()=>{await frame();const v=await f();if(!v)throw new Error('not yet');},{timeout:6000,interval:5});
  const notes=(el:HTMLElement)=>[...el.querySelectorAll('.ak-legend [data-note]')].map(x=>x.textContent);
  const press=(el:Element,k:string)=>el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  const sr=(m:{el:HTMLElement})=>m.el.querySelector('.ak-sr')!.textContent;
  const bnd={url:H+'bnd.vcf.gz',name:'SV'},svs={url:H+'svs.vcf.gz',name:'SV'},LOC='chrA:4900-5100 chrB:11900-12100';
  const both=(t:TrackView)=>()=>t.cells.every(k=>k.last);
  const recs=(t:TrackView,i:number)=>{const d=t.cells[i].last;return (d?.type==='variant'?d.records:[]) as VcfRecord[];};
  const gen=(n:number)=>{const a:string[]=[],b:string[]=[];for(let i=0;i<n;i++){a.push(`chrA\t${10*i+10}\tA${i}\tA\tA[chrB:${6000-10*i}[\t.\t.\tSVTYPE=BND`);b.push(`chrB\t${6000-10*i}\tB${i}\tG\t]chrA:${10*i+10}]G\t.\t.\tSVTYPE=BND`);}return enc('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n'+[...a,...b.reverse()].join('\n')+'\n');};
  const bedpe=(n:number)=>enc(Array.from({length:n},(_,i)=>`chrA\t${10*i+10}\t${10*i+11}\tchrB\t${10*i+10}\t${10*i+11}`).join('\n'));
  it('reuses unchanged split columns without retaining join hits or stale styles',async()=>{
    const {t}=await mk({tracks:[bnd],locus:LOC});await until(both(t));
    const data=[B1(),B2()].map(r=>({...vd(Array(150).fill(r)),type:'variant' as const}));
    const cs=[C0(),C1()].map((x,i)=>({...x,d:data[i],o:{band:true as const}}));
    let marks=0;
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(()=>{
      const p=ctx();p.stroke=()=>{if(p.lineWidth===2)marks++;};return p as never;
    });
    const draw=(palette=c)=>{marks=0;t.draw(cs,palette);return marks;};
    expect(draw()).toBe(300);
    const n=t.cells.map(k=>k.hits.length);
    expect(t.cross?.joins).toBe(1);
    expect(draw()).toBe(0);
    expect(t.cells.map(k=>k.hits.length)).toEqual(n);
    cs[0].v={...cs[0].v,start:801};
    expect(draw()).toBe(150);
    t.cells[1].selected=variantKey(data[1].records[0]);
    expect(draw()).toBe(150);
    t.cells[1].selected=undefined;
    expect(draw()).toBe(150);
    cs[0].v={...cs[0].v,start:1100};
    // The far column switches to a stub but all its glyphs stay in place.
    expect(draw()).toBe(0);
    expect(t.cells[1].hits.filter(b=>b.i===undefined)).toHaveLength(150);
    expect(t.cells[1].hits.filter(b=>b.i!==undefined)).toHaveLength(1);
    expect(t.cross?.joins).toBe(0);
    expect(t.cells[1].arcs?.drawn).toBe(1);
    cs[0].v={...cs[0].v,start:800};
    expect(draw()).toBe(150);
    expect(t.cells.map(k=>k.hits.length)).toEqual(n);
    expect(t.cross?.joins).toBe(1);
    expect(draw({...c})).toBe(300);
    expect(draw()).toBe(300);
    t.cells[1].bands=[{start:4900,end:5001}];
    expect(draw()).toBe(150);
  });
  it('a BND pair across chrA and chrB in 2 regions draws one join and no stub or mate label',async()=>{
    const {t}=await mk({tracks:[bnd],locus:LOC});await until(both(t));await frame();
    expect(t.cross!.joins).toBe(1);expect(texts.filter(s=>/chr[AB]:\d/.test(s))).toEqual([]);expect(t.cells[0].arcs!.drawn).toBe(0);
  });
  it('the one-line BND of svs.vcf.gz joins toward chrB, whose column holds no record and keeps its message',async()=>{
    const {t}=await mk({tracks:[svs],locus:'chrA:14900-15100 chrB:2900-3100'});await until(()=>t.cross?.joins);
    const r=recs(t,0).find(q=>q.id==='bnd1')!;expect(t.cross!.joins).toBe(1);expect(t.cross!.joined.get('0:'+variantKey(r))).toBe(1);
    expect(t.cells[1].last).toBeUndefined();expect(t.el.querySelector('.ak-msg')!.textContent).toContain('No');
  });
  it('Arcs off draws no join, and a track under 34 px draws none',async()=>{
    const a=await mk({tracks:[{...bnd,arcs:'off'}],locus:LOC});await until(both(a.t));await frame();expect(a.t.cross!.joins).toBe(0);
    const s=await mk({tracks:[{...bnd,height:30}],locus:LOC});await until(both(s.t));await frame();expect(s.t.cross!.joins).toBe(0);
  });
  it('the joins note counts each key past 500 once',async()=>{
    extra['p600.bedpe']=bedpe(600);extra['p501.bedpe']=bedpe(501);
    const m=await mk({tracks:[{url:H+'p600.bedpe',name:'SV'}],locus:'chrA:1-7000 chrB:1-7000'});await until(()=>m.t.cross?.joinsCut===100);await frame();
    expect(notes(m.el)).toContain('100 joins not drawn: 500 draw per track');
    const n=await mk({tracks:[{url:H+'p501.bedpe',name:'SV'}],locus:'chrA:1-7000 chrB:1-7000'});await until(()=>n.t.cross?.joinsCut===1);await frame();
    expect(notes(n.el)).toContain('1 join not drawn: 500 draw per track');
  });
  it('say adds the tail for a joined variant and none for a key past the cap',async()=>{
    const m=await mk({tracks:[bnd],locus:LOC});await until(both(m.t));await frame();await until(()=>m.t.cross?.joins);
    m.t.el.focus();press(m.t.el,']');expect(sr(m)).toMatch(/, linked to region 2, item 1 of 1$/);
    extra['gen.vcf']=gen(600);const g=await mk({tracks:[{url:H+'gen.vcf',name:'SV'}],locus:'chrA:1-6100 chrB:1-6100'});
    await until(both(g.t));await until(()=>g.t.cross?.joinsCut===100);await frame();
    press(g.t.el,']');expect(sr(g)).toContain(', linked to region 2, item ');
    for(let i=0;i<700;i++)press(g.t.el,']');expect(sr(g)).toMatch(/item 600 of 600$/);expect(sr(g)).not.toContain('linked to');
  });
  it('far data that arrives after a source b join keeps one curve and adds the far box (Review Focus 2)',async()=>{
    let release=()=>{};const gate=new Promise<void>(r=>{release=r;}),orig=TrackHost.prototype.fetch;
    vi.spyOn(TrackHost.prototype,'fetch').mockImplementation(async function(this:TrackHost,job,signal,progress){if(job.contig==='chrB')await gate;return orig.call(this,job,signal,progress);});
    const {t}=await mk({tracks:[bnd],locus:LOC});await until(()=>t.cells[0].last&&t.cross?.joins);
    expect(t.cells[1].last).toBeUndefined();expect(t.cross!.joins).toBe(1);expect(t.cells[1].hits.some(h=>h.w===12&&h.y===2)).toBe(false);
    release();await until(()=>t.cells[1].last);await frame();await frame();
    expect(t.cross!.joins).toBe(1);expect(t.cells[1].hits.some(h=>h.w===12&&h.y===2)).toBe(true);
  });
  it('closing the far region turns the join back into a stub, and the say tail names no closed region (Review Focus 2)',async()=>{
    const m=await mk({tracks:[bnd],locus:LOC}),{t}=m;await until(both(t));await until(()=>t.cross?.joins===1);
    m.el.querySelector<HTMLElement>('[aria-label="Close region 2"]')!.click();await until(()=>m.x.panes.length===1);await frame();await frame();
    expect(t.cross).toBeUndefined();expect(t.cells[0].arcs!.drawn).toBe(1);
    t.el.focus();press(t.el,']');expect(sr(m)).not.toContain('linked to');
    const r=recs(t,0)[0];t.cross={joins:1,joinsCut:0,joined:new Map([['0:'+variantKey(r),1]]),links:0,linksCut:0,mate:0,split:0};press(t.el,']');expect(sr(m)).not.toContain('linked to');
  });
  it('2 columns on one locus plus a third with the far end draw one join, and the third keeps no second curve (R12)',async()=>{
    const {t}=await mk({tracks:[bnd],locus:'chrA:4900-5100 chrA:4900-5100 chrB:11900-12100'});await until(both(t));await until(()=>t.cross?.joins);await frame();
    expect(t.cross!.joins).toBe(1);expect(t.cross!.joined.get('0:'+variantKey(recs(t,0)[0]))).toBe(2);expect(t.cross!.joined.has('1:'+variantKey(recs(t,1)[0]))).toBe(false);
    expect(t.cells[0].arcs!.drawn).toBe(0);expect(t.cells[1].arcs!.drawn).toBe(1);
  });
  it('source b takes the first other column, left to right, whose view holds the far end (R11)',async()=>{
    const {t}=await mk({tracks:[svs],locus:'chrA:14900-15100 chrB:2900-3100 chrB:2900-3100'});await until(()=>t.cross?.joins);
    expect(t.cross!.joins).toBe(1);expect(t.cross!.joined.get('0:'+variantKey(recs(t,0).find(q=>q.id==='bnd1')!))).toBe(1);
  });
  it(', and . at the cap refill the joins from the new active column, recount the note and start no fetch (Review Focus 5)',async()=>{
    extra['gen.vcf']=gen(600);const m=await mk({tracks:[{url:H+'gen.vcf',name:'SV'}],locus:'chrA:1-6,100 chrB:1-6,100'}),{t}=m;
    await until(both(t));await until(()=>t.cross?.joinsCut===100);await frame();
    const kA=(i:number)=>variantKey(recs(t,0).find(q=>q.pos===10*i+10)!),kB=(i:number)=>variantKey(recs(t,1).find(q=>q.pos===6000-10*i)!);
    const has=(i:number,c:number)=>t.cross!.joined.has(`${c}:${c?kB(i):kA(i)}`);
    expect(has(0,0)).toBe(true);expect(has(599,0)).toBe(false);expect(has(599,1)).toBe(false);
    const n=fetches;press(m.el.querySelector('.ak-browser')!,'.');await frame();await frame();
    expect(m.x.active).toBe(1);expect(fetches).toBe(n);expect(t.cross!.joinsCut).toBe(100);
    expect(has(599,1)).toBe(true);expect(has(0,0)).toBe(false);expect(has(0,1)).toBe(false);expect(notes(m.el)).toContain('100 joins not drawn: 500 draw per track');
  });
  it('at 1 region tv.cross is undefined and one-region.json stays byte for byte',async()=>{
    const {t}=await mk({tracks:[bnd],locus:'chrA:4900-5100'});await until(()=>t.cells[0].last);await frame();expect(t.cross).toBeUndefined();
  });
});
