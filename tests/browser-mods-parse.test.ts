import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {budget} from '../src/formats/limits';
import {readCalls,parseMods,readMods} from '../src/browser/data/mods';
import {TrackHost} from '../src/browser/host';
import {resolveTrack} from '../src/browser/config';
import {readName,readKey,transferList,type FetchJob} from '../src/browser/host-util';
import type {AlignmentData} from '../src/browser/data/types';
import type {TrackConfig} from '../src/browser/types';
import {mkb,type R} from './bam-helpers';
const dir='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(dir+n)),text=(n:string)=>readFileSync(dir+n,'utf8');
const win=(f:string)=>new BamFile(raw(`mods/${f}.bam`),raw(`mods/${f}.bam.bai`)).read('chr1',20000,20200,{budget:budget()});
type Call=[pos:number,e:number,code:string,p:number,k:number];
const run=(b:ReadBatch,i:number)=>{const out:Call[]=[],r=readCalls(b,i,(pos,e,code,p,k)=>{out.push([pos,e,code,p,k]);});return {r,out};};
const byName=(b:ReadBatch,n:string)=>{for(let i=0;i<b.n;i++)if(readName(b,i)===n)return i;throw new Error('no read '+n);};
const one=(r:Partial<R>&{tags:string[]})=>mkb([{start:100,cigar:'2M',seq:'CC',...r}]);
const all=(b:ReadBatch)=>Uint32Array.from({length:b.n},(_,i)=>i);
/** [read, 1-based pos, sign as written, code, ML byte] of each call mpileup -M prints. */
function calls(line:string){const [,pos,,,bases,,qn]=line.split('\t'),names=qn.split(','),out:[string,number,string,string,number][]=[];let r=-1;
  for(let i=0;i<bases.length;){const ch=bases[i];
    if(ch==='^'){i+=2;continue;}if(ch==='$'){i++;continue;}
    if(ch==='+'||ch==='-'){const m=/^[+-](\d+)/.exec(bases.slice(i))!;i+=m[0].length+ +m[1];continue;}
    if(ch==='['){const z=bases.indexOf(']',i);for(const m of bases.slice(i+1,z).matchAll(/([+-])(\(\d+\)|[A-Za-z])(\d+)/g))out.push([names[r],+pos,m[1],m[2].replace(/[()]/g,''),+m[3]]);i=z+1;continue;}
    r++;i++;}
  return out;}
describe('MM and ML parser',()=>{
  it('gives every listed call of mods.bam as samtools mpileup -M prints it: read, position, sign as written, code and byte',async()=>{
    const b=await win('mods'),got:[string,number,string,string,number][]=[];
    for(let i=0;i<b.n;i++)for(const [pos,,code,p,k] of run(b,i).out)if(pos>=0&&!(k&8)&&p>=0)got.push([readName(b,i),pos+1,(((k>>2)&1)^(b.flag[i]&16?1:0))?'-':'+',code,p]);
    const want=text('mods/expected/mpileup.txt').split('\n').filter(Boolean).flatMap(calls),s=(a:typeof got)=>a.map(x=>x.join(' ')).sort();
    expect(want).toHaveLength(27);expect(s(got)).toEqual(s(want));
  });
  it('lists the 3 calls on inserted and clipped bases at pos -1',async()=>{
    const b=await win('mods'),neg=(n:string)=>run(b,byName(b,n)).out.filter(c=>c[0]===-1&&!(c[4]&8)).map(c=>[c[0],c[2],c[3]]);
    expect(neg('m03')).toEqual([[-1,'m',90],[-1,'m',140]]);expect(neg('m04')).toEqual([[-1,'m',210]]);
  });
  it('emits the skipped bases of a . entry with p 0 and bit 3',async()=>{
    const b=await win('mods'),sk=(n:string)=>run(b,byName(b,n)).out.filter(c=>c[4]&8&&c[0]>=0);
    expect(sk('m03').map(c=>c[0]+1)).toEqual([20023,20028,20029,20031,20032,20044]);
    expect(sk('m03').every(c=>c[3]===0&&c[2]==='m'&&(c[4]&3)===0)).toBe(true);expect(sk('m07')).toHaveLength(9);
  });
  it('returns the entries with their listed counts, [] for SEQ *, undefined without MM or Mm',async()=>{
    const b=await win('mods');
    expect(run(b,byName(b,'m07')).r).toEqual([['C+m',2],['C+76792?',1],['A+a?',2]]);
    expect(run(b,byName(b,'m10')).r).toEqual([['C+m?',0],['C+h?',1]]);
    expect(run(b,byName(b,'m05')).r).toEqual([['C+mh?',4]]);expect(run(b,byName(b,'m11')).r).toEqual([]);
    expect(run(mkb([{start:0,cigar:'2M'}]),0).r).toBeUndefined();
  });
  it('maps m and 27551, h and 76792, a and 28871 to classes 0, 1, 2, and other codes to 3',async()=>{
    const b=await win('mods'),cls=(n:string)=>run(b,byName(b,n)).out.map(c=>[c[2],c[4]&3]);
    expect(cls('m07')).toContainEqual(['76792',1]);expect(cls('m08')).toEqual([['n',3],['C',3]]);
    const k=(t:string[],seq:string)=>run(one({seq,tags:t}),0).out.map(c=>c[4]&3);
    expect(k(['MM:Z:C+27551?,0;','ML:B:C,5'],'CC')).toEqual([0]);expect(k(['MM:Z:A+28871?,0;','ML:B:C,5'],'AA')).toEqual([2]);
  });
  it('sets the strand bit to reversed XOR minus',async()=>{
    const b=await win('mods'),st=(n:string)=>run(b,byName(b,n)).out.map(c=>(c[4]>>2)&1);
    expect(st('m02').every(x=>x===1)).toBe(true);expect(st('m04').every(x=>x===0)).toBe(true);expect(st('m01').every(x=>x===0)).toBe(true);
  });
  it('matches N to any base, U to T, and a C entry never to a SEQ = (Review Focus 2)',()=>{
    const sq=(mm:string,ml:string)=>one({cigar:'4M',seq:'A=CT',tags:['MM:Z:'+mm,'ML:B:C,'+ml]});
    expect(run(sq('N+n?,0,0,0,0;','1,2,3,4'),0).out).toHaveLength(4);
    const c=run(sq('C+m?,0;','9'),0).out;expect(c).toHaveLength(1);expect(c[0][0]).toBe(102);
    const u=run(sq('U+u?,0;','9'),0).out;expect(u).toHaveLength(1);expect(u[0][0]).toBe(103);
    expect(run(sq('C+m?,1;','9'),0).r).toBe('MM entry 1 lists a position past the end of SEQ');
  });
  it('reads Mm and Ml when MM is absent, and MM with ML when both are present (Review Focus 2)',async()=>{
    const b=await win('mods'),r=run(b,byName(b,'m09'));expect(r.out).toHaveLength(1);expect(r.out[0][3]).toBe(245);expect(r.out[0][0]+1).toBe(20095);
    const w=run(one({tags:['MM:Z:C+m?,0;','ML:B:C,10','Mm:Z:C+m?,1;','Ml:B:C,20']}),0).out;expect(w).toHaveLength(1);expect(w[0][3]).toBe(10);expect(w[0][0]).toBe(100);
  });
  it('gives each unlisted base one skipped call per code of a multi-code . entry (P6)',()=>{
    const o=run(one({tags:['MM:Z:C+mh.,0;','ML:B:C,200,100']}),0).out;
    expect(o.map(c=>[c[0],c[2],c[3],c[4]])).toEqual([[100,'m',200,0],[100,'h',100,1],[101,'m',0,8],[101,'h',0,9]]);
  });
  it('gives each cause of mods-other.bam and emits nothing for a bad read',async()=>{
    const b=await win('mods-other'),why=['MN is 21 and SEQ holds 20 bases','MM entry 1 lists a position past the end of SEQ','MM does not follow the SAMtags form at character 1','ML is not a B:C array','the counts differ: ML 1, MM 2'];
    ['x1','x2','x3','x4','x5'].forEach((n,j)=>{const r=run(b,byName(b,n));expect(r.r).toBe(why[j]);expect(r.out).toHaveLength(0);});
  });
  it('treats an ML of a non-B type as bad (P7)',()=>{expect(run(one({tags:['MM:Z:C+m?,0;','ML:Z:x']}),0).r).toBe('ML is not a B:C array');});
  it('emits the listed call of a read without ML with p -1',async()=>{
    const b=await win('mods-other'),r=run(b,byName(b,'y1'));expect(r.out).toHaveLength(1);expect(r.out[0][3]).toBe(-1);expect(r.out[0][0]).toBe(20011);
  });
  it('parseMods stores the 42 calls of mods.bam in [20000,20200), sorted by pos, strand bit, skip bit, class (P4)',async()=>{
    const b=await win('mods'),m=parseMods(b,all(b),1e6,20000,20200);
    expect([m.tagged,m.bad,m.noML,m.cut]).toEqual([11,0,0,undefined]);expect(m.off).toHaveLength(b.n+1);expect(m.pos).toHaveLength(42);
    const i=byName(b,'m07'),ks=[...m.pos.keys()].filter(j=>j>=m.off[i]&&j<m.off[i+1]&&m.pos[j]===20065).map(j=>m.k[j]);expect(ks).toEqual([1,8]);
    for(let r=0;r<b.n;r++)for(let j=m.off[r]+1;j<m.off[r+1];j++){const a=(x:number)=>m.pos[x]*16+((m.k[x]&4)<<1)+((m.k[x]&8)>>1)+(m.k[x]&3);expect(a(j-1)).toBeLessThanOrEqual(a(j));}
  });
  it('parseMods counts mods-other.bam: tagged 6, bad 5, noML 1, why of x1',async()=>{
    const b=await win('mods-other'),m=parseMods(b,all(b),1e6,20000,20200);
    expect([m.tagged,m.bad,m.noML,m.why]).toEqual([6,5,1,'MN is 21 and SEQ holds 20 bases']);expect(m.pos).toHaveLength(0);
  });
  it('parseMods stops at the cap with whole reads',async()=>{
    const b=await win('mods'),f=(c:number)=>parseMods(b,all(b),c,20000,20200);
    expect([f(20).cut,f(20).pos.length]).toEqual([20030,18]);expect([f(41).cut,f(41).pos.length]).toEqual([20090,41]);expect([f(42).cut,f(42).pos.length]).toEqual([undefined,42]);
  });
  it('parseMods neither stores nor counts calls outside the window',async()=>{
    const b=await win('mods'),a=parseMods(b,all(b),22,20060,20200),c=parseMods(b,all(b),22,20000,20200);
    expect([a.cut,a.pos.length]).toEqual([undefined,22]);expect([c.cut,c.pos.length]).toEqual([20060,21]);
  });
  it('parseMods cuts at the shared start of reads that start together (Review Focus 3)',()=>{
    const b=mkb([0,1,2].map(i=>({start:100,cigar:'2M',seq:'CC',name:'a'+i,tags:['MM:Z:C+m?,0,0;','ML:B:C,200,200']}))),m=parseMods(b,all(b),3,0,1000);
    expect([m.cut,m.pos.length]).toEqual([100,2]);expect([m.off[1]-m.off[0],m.off[2]-m.off[1],m.off[3]-m.off[2]]).toEqual([2,0,0]);
  });
  it('parseMods returns exact-size arrays',async()=>{
    const b=await win('mods'),m=parseMods(b,all(b),1e6,20000,20200);
    for(const a of [m.off,m.pos,m.p,m.k])expect(a.buffer.byteLength).toBe(a.byteLength);
  });
});

describe('mods: the host',()=>{
  const file=(n:string,as=n)=>new File([raw(n)],as),sig=()=>new AbortController().signal,MOD={colorBy:'modifications'} as unknown as TrackConfig;
  const job=(track:string,start:number,end:number,options:TrackConfig={},share?:number):FetchJob=>({track,contig:'chr1',start,end,bpPerPx:1,options,...(share?{share}:{})});
  const open=async(f='mods',H:typeof TrackHost=TrackHost)=>{const h=new H(),t=resolveTrack({file:file(`mods/${f}.bam`,`${f}.bam`),index:file(`mods/${f}.bam.bai`,`${f}.bam.bai`)});await h.open(t,{});return {h,t};};
  const rec=async(h:TrackHost,id:string,d:AlignmentData,n:string,f=0)=>{const b=d.batch;for(let i=0;i<b.n;i++)if(readName(b,i)===n)return await h.detail(id,{start:b.start[i],end:b.end[i],key:readKey(b,i)},sig());throw new Error('no read '+n+f);};
  it('adds mods only with colorBy modifications, from the reads coverage counts',async()=>{
    const {h,t}=await open(),d=await h.fetch(job(t.id,20000,20200,MOD),sig()) as AlignmentData;
    expect(d.mods!.tagged).toBe(11);expect(d.mods!.pos).toHaveLength(42);
    expect('mods' in await h.fetch(job(t.id,20000,20200),sig())).toBe(false);
    expect((await h.fetch(job(t.id,20000,20200,{...MOD,minMapq:61}),sig()) as AlignmentData).mods!.tagged).toBe(0);
    const z=await h.fetch(job(t.id,0,1_500_000,MOD),sig()) as AlignmentData;expect(z.zoom).toBe(true);expect('mods' in z).toBe(false);
  });
  it('divides the call cap by the share (Review Focus 3)',async()=>{
    class Low extends TrackHost{protected modCalls(){return 40;}}
    const {h,t}=await open('mods',Low),a=(await h.fetch(job(t.id,20000,20200,MOD,1),sig()) as AlignmentData).mods!,c=(await h.fetch(job(t.id,20000,20200,MOD,2),sig()) as AlignmentData).mods!;
    expect([a.cut,a.pos.length]).toEqual([20090,40]);expect([c.cut,c.pos.length]).toEqual([20030,18]);
  });
  it('transfers the 4 arrays of mods',async()=>{
    const {h,t}=await open(),d=await h.fetch(job(t.id,20000,20200,MOD),sig()) as AlignmentData,l=transferList(d);
    for(const k of ['off','pos','p','k'] as const)expect(l).toContain(d.mods![k].buffer);
  });
  it('gives the read record its mods in every color mode, and none to a read without MM',async()=>{
    const {h,t}=await open();
    for(const o of [MOD,{colorBy:'strand'} as TrackConfig]){
      const d=await h.fetch(job(t.id,20000,20200,o),sig()) as AlignmentData;
      expect((await rec(h,t.id,d,'m03') as {mods:unknown}).mods).toEqual({ent:[['C+m.',4]],calls:[[20025,false,'m',200],[-1,false,'m',90],[-1,false,'m',140],[20052,false,'m',60]],total:4});
      expect((await rec(h,t.id,d,'m04') as {mods:{calls:unknown}}).mods.calls).toEqual([[-1,false,'m',210],[20101,false,'m',100],[20040,false,'m',150],[20030,false,'m',30]]);
    }
    const {h:g,t:u}=await open('mods-other'),e=await g.fetch(job(u.id,20000,20200),sig()) as AlignmentData;
    expect((await rec(g,u.id,e,'x1') as {mods:unknown}).mods).toEqual({ent:[],calls:[],total:0,why:'MN is 21 and SEQ holds 20 bases'});
    expect((await rec(g,u.id,e,'y1') as {mods:unknown}).mods).toEqual({ent:[['C+m?',1]],calls:[[20011,false,'m',-1]],total:1});
    const r=resolveTrack({file:new File([raw('reads/reads.bam')],'reads.bam'),index:new File([raw('reads/reads.bam.bai')],'reads.bam.bai')}),k=new TrackHost();await k.open(r,{});
    const d=await k.fetch(job(r.id,12000,12200),sig()) as AlignmentData,b=d.batch;
    expect('mods' in await k.detail(r.id,{start:b.start[0],end:b.end[0],key:readKey(b,0)},sig())).toBe(false);
  });
  it('keeps 200 calls in the record and the total of all',()=>{
    const b=mkb([{start:0,cigar:'250M',seq:'C'.repeat(250),tags:['MM:Z:C+m?'+',0'.repeat(250)+';','ML:B:C,'+Array(250).fill(100).join(',')]}]),m=readMods(b,0)!;
    expect([m.calls.length,m.total]).toEqual([200,250]);
  });
});
describe('mods work bounds',()=>{
  const D='C+'+'m'.repeat(50)+'.;';
  const big=()=>mkb([{start:0,cigar:'100000M',seq:'C'.repeat(100000),name:'x',tags:['MM:Z:C+m,0;'+D.repeat(1000),'ML:B:C,200']}]);
  it('a read of 1,000 dot entries with 50 codes each over 100,000 bases stops at the cap and emits nothing',()=>{
    const b=big(),t=performance.now(),m=parseMods(b,all(b),4_000_000,0,100000);
    expect(performance.now()-t).toBeLessThan(1000);
    expect(m.cut).toBe(0);expect(m.pos.length).toBe(0);expect(m.tagged).toBe(1);
  });
  it('readMods on that read runs no implicit loop',()=>{
    const b=big(),t=performance.now(),r=readMods(b,0)!;
    expect(performance.now()-t).toBeLessThan(1000);
    expect(r.total).toBe(1);expect(r.calls).toEqual([[0,false,'m',200]]);
  });
  it('readMods without ML stops at 200 calls and takes the total from the entry counts',()=>{
    const N=3000,b=mkb([{start:0,cigar:N+'M',seq:'C'.repeat(N),name:'q',tags:['MM:Z:C+'+'m'.repeat(N)+'?'+',0'.repeat(N)+';']}]),t=performance.now(),r=readMods(b,0)!;
    expect(performance.now()-t).toBeLessThan(100);
    expect([r.calls.length,r.total,r.ent[0][1]]).toEqual([200,N*N,N*N]);
  });
  it('2,000 entries that each skip to the last C walk each skip once',()=>{
    const b=mkb([{start:0,cigar:'100000M',seq:'C'.repeat(100000),name:'y',tags:['MM:Z:'+'C+m?,99999;'.repeat(2000),'ML:B:C,'+Array(2000).fill(7).join(',')]}]);
    const t=performance.now(),m=parseMods(b,all(b),4_000_000,0,100000);
    expect(performance.now()-t).toBeLessThan(200);
    expect(m.pos.length).toBe(2000);expect(m.cut).toBeUndefined();
  });
  it('calls outside the window do not count toward the limit',()=>{
    const b=mkb([{start:0,cigar:'10M',seq:'CCCCCCCCCC',name:'z',tags:['MM:Z:C+m?,0,0,0,0,0,0,0,0,0,0;','ML:B:C,'+Array(10).fill(9).join(',')]}]);
    const m=parseMods(b,all(b),5,5,10);
    expect(m.cut).toBeUndefined();expect(Array.from(m.pos)).toEqual([5,6,7,8,9]);
  });
});
