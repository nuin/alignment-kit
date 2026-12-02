// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import {MatrixRenderer,columnX,type MatrixView} from '../src/genome/renderer';
import {depthColors,continuous,genotypeColors,background} from '../src/genome/colors';
import type {Cohort,Column} from '../src/genome/types';
type Call={fn:string;args:any[]};
const lum=(h:string)=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
const contrast=(a:string,b:string)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
function cohort(ns:number,nc:number,gene=10):Cohort{
  const columns:Column[]=Array.from({length:nc},(_,j)=>({interval:{contig:'1',start:j*100,end:j*100+50+(j%7)*30},exons:[1],group:Math.floor(j/gene),gene:'G'+Math.floor(j/gene)}));
  const depth=new Float32Array(ns*nc).map((_,i)=>(i*7)%40);
  return {samples:Array.from({length:ns},(_,i)=>'s'+i),columns,depth,thresholds:[10,20],ped:new Map(),warnings:[]};
}
const view=(c:Cohort,o:Partial<MatrixView>={}):MatrixView=>({cohort:c,rows:c.samples.map((_,i)=>i),cols:c.columns.map((_,i)=>i),mode:'depth',color:'class',thresholds:[10,20],x:0,y:0,cw:8,rh:10,proportional:false,dark:false,selected:new Set(),pinned:-1,...o});
function rec(f:(ctx:any)=>void){const calls:Call[]=[],ctx=new Proxy({},{get:(_,k)=>(...a:any[])=>{calls.push({fn:String(k),args:a});return k==='measureText'?{width:5}:undefined;},set:()=>true});const s=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(ctx as any);f(ctx);s.mockRestore();return calls;}
it('draws only visible cells of a 2000 x 5000 cohort',()=>{
  const c=cohort(2000,5000),v=view(c,{x:10000,y:5000}),h=200,w=300;
  const calls=rec(()=>new MatrixRenderer().matrix(document.createElement('canvas'),v,w,h));
  const n=calls.filter(x=>x.fn==='fillRect').length,xs=columnX(v);let cols=0;for(let i=0;i<5000;i++)if(xs[i+1]>v.x&&xs[i]<v.x+w)cols++;
  expect(n).toBeGreaterThan(0);expect(n).toBeLessThanOrEqual((Math.ceil(h/v.rh)+1)*cols);
});
it('hits the cell under a point across a group gap',()=>{
  const c=cohort(3,20,10),v=view(c),r=new MatrixRenderer(),xs=columnX(v);
  expect(xs[10]-xs[9]).toBe(10);
  expect(r.hit(v,3,12)).toEqual({row:1,col:0});
  expect(r.hit(v,xs[9]+4,0)).toEqual({row:0,col:9});
  expect(r.hit(v,xs[9]+8+1,0)).toBeNull();
  expect(r.hit(v,xs[10]+1,25)).toEqual({row:2,col:10});
  expect(r.hit(v,-1,0)).toBeNull();expect(r.hit(v,0,99)).toBeNull();
  expect(r.hit(view(c,{x:xs[10]}),1,0)).toEqual({row:0,col:10});
});
it('keeps proportional column x monotonic with a 3 px minimum',()=>{
  const c=cohort(1,40),xs=columnX(view(c,{proportional:true,cw:4}));
  for(let i=0;i<40;i++)expect(xs[i+1]-xs[i]).toBeGreaterThan(2.999);
  expect(xs.length).toBe(41);
});
it('draws gene, sample and cohort strips and variant mode',()=>{
  const c=cohort(4,30),r=new MatrixRenderer(),cv=()=>document.createElement('canvas');
  const st={mean:new Float32Array([5,10,20,0]),covered:new Float32Array([.5,1,0,0])},cs=new Float32Array(30*2).fill(.5);
  expect(rec(()=>{r.genes(cv(),view(c),200,30);r.samples(cv(),view(c,{pinned:1,selected:new Set([2])}),120,40,st);r.cohort(cv(),view(c),200,30,cs);r.corner(cv(),view(c),170,48,true);r.corner(cv(),view(c),170,34,false);}).length).toBeGreaterThan(10);
  const gt=new Uint8Array(30*4).map((_,i)=>i%5),vb={pos:new Int32Array(30),ref:[],alt:[],id:[],gt,gts:[],dp:new Int32Array(0),gq:new Int32Array(0),ad:[]};
  const vv=view(c,{mode:'variant',variants:vb,pinned:0,selected:new Set([1])});
  expect(rec(()=>{r.matrix(cv(),vv,200,40);r.genes(cv(),vv,200,30);r.cohort(cv(),vv,200,30,cs);}).filter(x=>x.fn==='fillRect').length).toBeGreaterThan(0);
  expect(rec(()=>{r.matrix(cv(),view(c,{color:'continuous',dark:true,proportional:true}),200,40);}).length).toBeGreaterThan(0);
  expect(rec(()=>{r.matrix(cv(),view(c,{rows:[]}),200,40);r.genes(cv(),view(c,{cols:[]}),200,30);}).filter(x=>x.fn==='fillRect').length).toBe(0);
});
it('reaches 3:1 against the theme background',()=>{
  for(const dark of [false,true]){
    const bg=background(dark);
    for(const n of [1,2,3,5,9])for(const col of depthColors(dark,n))expect(contrast(col,bg),`${dark} ${col}`).toBeGreaterThanOrEqual(3);
    for(const col of genotypeColors(dark))expect(contrast(col,bg),`${dark} ${col}`).toBeGreaterThanOrEqual(3);
    expect(genotypeColors(dark)).toHaveLength(5);
    for(let d=0;d<=60;d+=5)expect(contrast(continuous(dark,d,40),bg),`${dark} ${d}`).toBeGreaterThanOrEqual(3);
    expect(continuous(dark,5,0)).toBe(continuous(dark,0,40));
  }
});
