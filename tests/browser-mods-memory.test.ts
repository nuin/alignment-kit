import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {budget} from '../src/formats/limits';
import {parseMods} from '../src/browser/data/mods';
import type {ModCalls} from '../src/browser/data/types';
import {mkb,type R} from './bam-helpers';
const dir='tests/fixtures/browser/mods/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n));
const win=(f:string)=>new BamFile(raw(f+'.bam'),raw(f+'.bam.bai')).read('chr1',20000,20200,{budget:budget()});
const all=(b:ReadBatch)=>Uint32Array.from({length:b.n},(_,i)=>i);
const sha=(a:ArrayBufferView)=>createHash('sha256').update(new Uint8Array(a.buffer,a.byteOffset,a.byteLength)).digest('hex').slice(0,16);
/** Everything parseMods returns, the 4 arrays as lengths and digests. */
const snap=(m:ModCalls)=>({n:m.pos.length,off:sha(m.off),pos:sha(m.pos),p:sha(m.p),k:sha(m.k),tagged:m.tagged,bad:m.bad,noML:m.noML,why:m.why??null,cut:m.cut??null});
/** 60 reads of both strands, indels, entries with and without the implicit loop; a fixed LCG gives the bases and ML bytes. */
function synth():ReadBatch{
  let s=12345;const rnd=(n:number)=>((s=(Math.imul(s,1103515245)+12345)>>>0)>>>16)%n;const rs:R[]=[];
  for(let i=0;i<60;i++){
    const rev=i%3===1,seq=Array.from({length:150},()=>'ACGT'[rnd(4)]).join(''),cn=(ch:string)=>[...seq].filter(c=>c===ch).length,c=cn(rev?'G':'C'),a=cn(rev?'T':'A');
    const imp=i%2===1,nl=imp?Math.ceil(c/3):c,d=imp?',0'+',2'.repeat(Math.max(nl-1,0)):',0'.repeat(c),mm='C+mh'+(imp?'.':'?')+(nl?d:'')+';A-a?'+',0'.repeat(a)+';';
    const ml=Array.from({length:nl*2+a},()=>rnd(256)).join(',');
    rs.push({start:100+(i>>1)*7,cigar:i%4===0?'60M5I85M':i%5===0?'70M4D80M':'150M',seq,flag:rev?16:0,name:'s'+i,tags:['MM:Z:'+mm,'ML:B:C,'+ml]});
  }
  return mkb(rs);
}
/** The output of the implementation that kept 3 JS arrays (master d4ee7fc), recorded before the change. */
const EXPECTED:Record<string,ReturnType<typeof snap>>={
  'mods full':{n:42,off:'aca2abff580194d3',pos:'ce74d08393089634',p:'41b2c4b9f2387c5e',k:'da2e57be782bdfc4',tagged:11,bad:0,noML:0,why:null,cut:null},
  'mods narrow':{n:22,off:'ecad481af470ba67',pos:'5474db10ea70b3c2',p:'f86deb383b9d5f63',k:'dcb4fd7234a692d0',tagged:11,bad:0,noML:0,why:null,cut:null},
  'mods cap 20':{n:18,off:'de7ecfe835f6cd0b',pos:'434825c3f97971b0',p:'ecb04ca8489140f8',k:'e8bc665292557218',tagged:5,bad:0,noML:0,why:null,cut:20030},
  'mods-other full':{n:0,off:'3addfb141cd7c9c4',pos:'e3b0c44298fc1c14',p:'e3b0c44298fc1c14',k:'e3b0c44298fc1c14',tagged:6,bad:5,noML:1,why:'MN is 21 and SEQ holds 20 bases',cut:null},
  'mods-other narrow':{n:0,off:'3addfb141cd7c9c4',pos:'e3b0c44298fc1c14',p:'e3b0c44298fc1c14',k:'e3b0c44298fc1c14',tagged:6,bad:5,noML:1,why:'MN is 21 and SEQ holds 20 bases',cut:null},
  'synthetic full':{n:6667,off:'0e61e856f080f778',pos:'b7128d656a6d4114',p:'eb82c39677244e9f',k:'4d3776a52c378a5d',tagged:60,bad:0,noML:0,why:null,cut:null},
  'synthetic narrow':{n:1072,off:'668bdfdf92359240',pos:'8b15c78362dca2b1',p:'f7ca0f656c48442d',k:'5fda9dbef8fa1ab8',tagged:60,bad:0,noML:0,why:null,cut:null},
  'synthetic at the cap':{n:2993,off:'a229f031a9e127a3',pos:'48efd0de91b0128d',p:'18219feb25504453',k:'7787f1824e7d2063',tagged:28,bad:0,noML:0,why:null,cut:191},
};
type Case={name:string;get:()=>Promise<ReadBatch>|ReadBatch;cap:number;start:number;end:number};
const cases:Case[]=[
  {name:'mods full',get:()=>win('mods'),cap:1e6,start:20000,end:20200},
  {name:'mods narrow',get:()=>win('mods'),cap:1e6,start:20060,end:20120},
  {name:'mods cap 20',get:()=>win('mods'),cap:20,start:20000,end:20200},
  {name:'mods-other full',get:()=>win('mods-other'),cap:1e6,start:20000,end:20200},
  {name:'mods-other narrow',get:()=>win('mods-other'),cap:1e6,start:20008,end:20014},
  {name:'synthetic full',get:synth,cap:1e6,start:0,end:1000},
  {name:'synthetic narrow',get:synth,cap:1e6,start:120,end:200},
  {name:'synthetic at the cap',get:synth,cap:3000,start:0,end:1000},
];
describe('parseMods output is unchanged by the typed-array accumulation',()=>{
  for(const c of cases)it(c.name,async()=>{
    const b=await c.get(),m=parseMods(b,all(b),c.cap,c.start,c.end);
    expect(snap(m)).toEqual(EXPECTED[c.name]);
  });
  it('the synthetic cases reach the cap and keep calls',()=>{
    expect(EXPECTED['synthetic at the cap'].cut).not.toBeNull();expect(EXPECTED['synthetic at the cap'].n).toBeGreaterThan(2000);expect(EXPECTED['synthetic full'].n).toBeGreaterThan(3000);expect(EXPECTED['mods full'].n).toBe(42);
  });
  it('grows no JS array with the call count: 200,000 calls push onto no array of 1,000 or more elements',()=>{
    const rs:R[]=Array.from({length:2000},(_,i)=>({start:i,cigar:'100M',seq:'C'.repeat(100),name:'r'+i,tags:['MM:Z:C+m?'+',0'.repeat(100)+';','ML:B:C,'+Array(100).fill(i%256).join(',')]})),b=mkb(rs),push=Array.prototype.push;let big=0;
    Array.prototype.push=function(this:unknown[],...a:unknown[]){if(this.length>=1000)big++;return push.apply(this,a);};
    let m:ModCalls;try{m=parseMods(b,all(b),1e6,0,5000);}finally{Array.prototype.push=push;}
    expect(m.pos.length).toBe(200000);expect(big).toBe(0);
  });
});
describe('parseMods does not keep the buffers of a huge read',()=>{
  it('a read of 1,100,000 calls leaves each module buffer at 256 entries, and a short read after it parses the same',()=>{
    const N=1100000,te=new TextEncoder(),mm=te.encode('MM'),mt=te.encode('C+m?'+',0'.repeat(N)+';'),tg=new Uint8Array(3+mt.length+1+2+2+4+N);
    tg.set(mm);tg[2]=90;tg.set(mt,3);let o=3+mt.length+1;tg.set(te.encode('ML'),o);tg[o+2]=66;tg[o+3]=67;new DataView(tg.buffer).setUint32(o+4,N,true);tg.fill(7,o+8);
    // One read built by hand: mkb spreads its arrays and overflows the stack at this size.
    const big={...mkb([{start:0,cigar:'1M'}]),end:Int32Array.of(N),cigar:Uint32Array.of(N<<4),seq:new Uint8Array(N).fill(67),qual:new Uint8Array(N).fill(255),seqOff:Uint32Array.of(0,N),tags:tg,tagOff:Uint32Array.of(0,tg.length)},short=synth();
    const G=globalThis as any,orig={I:G.Int32Array,U:G.Uint8Array,W:G.Uint32Array},made:Record<string,number[]>={I:[],U:[],W:[]};
    for(const k of ['I','U','W'])G[{I:'Int32Array',U:'Uint8Array',W:'Uint32Array'}[k]!]=new Proxy(orig[k as 'I'],{construct(t,a,nt){if(typeof a[0]==='number')made[k].push(a[0]);return Reflect.construct(t,a,nt);}});
    let m:ModCalls;try{m=parseMods(big,all(big),4e6,0,N);}finally{G.Int32Array=orig.I;G.Uint8Array=orig.U;G.Uint32Array=orig.W;}
    expect(m.pos.length).toBe(N);
    expect(made.I.filter(n=>n===256)).toHaveLength(1);expect(made.U.filter(n=>n===256)).toHaveLength(2);expect(made.W.filter(n=>n===256)).toHaveLength(1);
    const s=parseMods(short,all(short),1e6,0,1000);expect(snap(s)).toEqual(EXPECTED['synthetic full']);
  });
});
