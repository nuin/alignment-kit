import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {deflateRawSync,gzipSync} from 'node:zlib';
import {BamFile,type ReadBatch} from '../src/formats/bam';
import {parseBai} from '../src/formats/bai';
import {BrowserTrackError} from '../src/formats/errors';
import {budget} from '../src/formats/limits';
import {InflateCapError,inflate} from '../src/genome/bgzf';
import {parseCsi,readIndex} from '../src/genome/tabix';
const fx='tests/fixtures/browser/',raw=(n:string)=>new Uint8Array(readFileSync(fx+n));
const rows=(f:string)=>readFileSync(fx+'expected/'+f,'utf8').trim().split('\n').map(l=>l.split('\t'));
const OPS='MIDNSHP=X',td=new TextDecoder(),te=new TextEncoder();
/** SAM columns 1 to 10 without QUAL (`qual` is checked on its own): QNAME FLAG RNAME POS MAPQ CIGAR RNEXT PNEXT TLEN SEQ. */
const sam=(b:ReadBatch,i:number,contig:string,refs:{name:string}[])=>{
  let cg='';for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++)cg+=(b.cigar[k]>>>4)+OPS[b.cigar[k]&15];
  const m=b.mateRef[i],tid=refs.findIndex(r=>r.name===contig);
  return [td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1])),String(b.flag[i]),contig,String(b.start[i]+1),String(b.mapq[i]),cg||'*',m<0?'*':m===tid?'=':refs[m].name,String(b.matePos[i]+1),String(b.tlen[i]),td.decode(b.seq.subarray(b.seqOff[i],b.seqOff[i+1]))||'*'];
};
/** Depth as `samtools depth -a -g SECONDARY`: M, = and X bases of reads without UNMAP, QCFAIL or DUP. */
const depth=(b:ReadBatch,s:number,e:number)=>{
  const d=new Int32Array(e-s);
  for(let i=0;i<b.n;i++){if(b.flag[i]&0x604)continue;let p=b.start[i];
    for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++){const op=b.cigar[k]&15,n=b.cigar[k]>>>4;if(op===0||op===7||op===8)for(let x=Math.max(p,s);x<Math.min(p+n,e);x++)d[x-s]++;if(op===0||op===2||op===3||op===7||op===8)p+=n;}}
  return d;
};
/** Field-by-field byte equality; toEqual on megabyte typed arrays is slow. */
const same=(x:ReadBatch,y:ReadBatch)=>(Object.keys(x) as (keyof ReadBatch)[]).every(k=>{const a=x[k],b=y[k];return typeof a==='object'&&typeof b==='object'?Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(b.buffer,b.byteOffset,b.byteLength)):a===b;});
const cat=(...p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let i=0;for(const x of p){o.set(x,i);i+=x.length;}return o;};
const i32=(...v:number[])=>new Uint8Array(new Int32Array(v).buffer),u32=(...v:number[])=>new Uint8Array(new Uint32Array(v).buffer),u16=(...v:number[])=>new Uint8Array(new Uint16Array(v).buffer);
/** BGZF blocks of at most `step` input bytes each, without the EOF marker. */
const bgzf=(d:Uint8Array,step=65280)=>{
  const out:Uint8Array[]=[];
  for(let p=0;p<d.length||!p;p+=step){const c=new Uint8Array(deflateRawSync(d.subarray(p,p+step))),n=d.subarray(p,p+step).length,sz=c.length+26;
    out.push(cat(new Uint8Array([0x1f,0x8b,8,4,0,0,0,0,0,0xff,6,0,66,67,2,0,(sz-1)&255,(sz-1)>>8]),c,u32(0,n)));if(!d.length)break;}
  return cat(...out);
};
const EOF=bgzf(new Uint8Array(0));
interface Rec{ref?:number;pos?:number;name?:string;cigar?:number[];seq?:string;lseq?:number;flag?:number;mapq?:number;mref?:number;mpos?:number;tlen?:number;tags?:Uint8Array;size?:number}
const rec=(r:Rec)=>{
  const name=te.encode((r.name??'r')+'\0'),cg=u32(...(r.cigar??[])),s=r.seq??'',sq=new Uint8Array((s.length+1)>>1);
  for(let i=0;i<s.length;i++)sq[i>>1]|='=ACMGRSVTWYHKDBN'.indexOf(s[i])<<(i&1?0:4);
  const body=cat(i32(r.ref??0,r.pos??0),new Uint8Array([name.length,r.mapq??0]),u16(4680,(r.cigar??[]).length,r.flag??0),u32(r.lseq??s.length),i32(r.mref??-1,r.mpos??-1,r.tlen??0),name,cg,sq,new Uint8Array(s.length).fill(255),r.tags??new Uint8Array(0));
  return cat(i32(r.size??body.length),body);
};
const head=(text='@HD\tVN:1.6\tSO:coordinate\n',refs:[string,number][]=[['c1',100000],['c2',5000]],magic='BAM\x01')=>cat(te.encode(magic),i32(text.length),te.encode(text),i32(refs.length),...refs.map(([n,l])=>cat(i32(n.length+1),te.encode(n+'\0'),i32(l))));
const vo=(block:number,offset=0)=>{const n=block*65536+offset;return u32(n>>>0,Math.floor(n/4294967296));};
/** A BAM and a BAI whose single chunk (bin 0, every reference) spans all record blocks. */
const build=(recs:Uint8Array[],o:{step?:number;head?:Uint8Array;eof?:boolean;end?:number;endOff?:number}={})=>{
  const h=bgzf(o.head??head()),body=bgzf(cat(...recs),o.step),bam=cat(h,body,o.eof===false?new Uint8Array(0):EOF),chunk=cat(vo(h.length),o.endOff?vo(h.length,o.endOff):vo(o.end??h.length+body.length));
  const one=cat(i32(1),u32(0),i32(1),chunk,i32(0)),bai=cat(te.encode('BAI\x01'),i32(2),one,one);
  return {bam,bai,first:h.length};
};
const M=(n:number)=>n<<4,tagZ=(k:string,v:string)=>te.encode(`${k}Z${v}\0`);
const fmtErr=(p:Promise<unknown>)=>p.then(()=>{throw new Error('resolved');},e=>{expect(e).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('format');return e as BrowserTrackError;});

describe('BamFile on the fixtures',()=>{
  const open=(ix:string,n='reads')=>new BamFile(raw(n+'.bam'),raw(`${n}.bam.${ix}`));
  it('header refs match samtools view -H',async()=>{
    const h=await open('bai').header(),want=readFileSync(fx+'expected/reads.header.txt','utf8');
    expect(h.text).toBe(want);
    expect(h.refs).toEqual(want.split('\n').filter(l=>l.startsWith('@SQ')).map(l=>({name:/SN:(\S+)/.exec(l)![1],length:+/LN:(\d+)/.exec(l)![1]})));
    expect(h.refs).toEqual([{name:'chr1',length:40000},{name:'chr2',length:12000}]);
  });
  it('decodes QUAL as samtools view prints it',async()=>{
    const b=await open('bai').read('chr1',5000,6000),want=rows('reads.chr1_5001-6000.txt');
    expect(b.qual.length).toBe(b.seq.length);
    want.forEach((w,i)=>expect(String.fromCharCode(...Array.from(b.qual.subarray(b.seqOff[i],b.seqOff[i+1]),x=>x+33))).toBe(w[10]));
  });
  it('QUAL * gives 0xFF for every base',async()=>{
    const f=new BamFile(raw('reads/reads.bam'),raw('reads/reads.bam.bai')),b=await f.read('chr1',10500,10950),at=Array.from({length:b.n},(_,i)=>td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1]))).map((n,i)=>[n,i] as const).filter(([n])=>/^q[0-4]$/.test(n));
    expect(at.map(x=>x[0]).sort()).toEqual(['q0','q1','q2','q3','q4']);
    for(const [,i] of at){const q=b.qual.subarray(b.seqOff[i],b.seqOff[i+1]);expect(q.length).toBeGreaterThan(0);expect(q.every(x=>x===255)).toBe(true);}
  });
  for(const ix of ['bai','csi'])it(`reads match samtools view with ${ix.toUpperCase()}`,async()=>{
    const f=open(ix),{refs}=await f.header(),b=await f.read('chr1',5000,6000),want=rows('reads.chr1_5001-6000.txt');
    expect(b.n).toBe(want.length);expect(b.truncated).toBe(false);
    want.forEach((w,i)=>{expect(sam(b,i,'chr1',refs)).toEqual([...w.slice(0,9),w[9]]);expect(f.tagsText(b,i)).toEqual(w.slice(11));});
    for(const a of [b.start,b.end,b.flag,b.mapq,b.mateRef,b.matePos,b.tlen])expect(a.length).toBe(b.n);
    for(const a of [b.cigarOff,b.seqOff,b.nameOff,b.tagOff])expect(a.length).toBe(b.n+1);
    expect(b.cigar.length).toBe(b.cigarOff[b.n]);expect(b.seq.length).toBe(b.seqOff[b.n]);expect(b.names.length).toBe(b.nameOff[b.n]);expect(b.tags.length).toBe(b.tagOff[b.n]);
    for(let i=0;i<b.n;i++){expect(b.start[i]).toBeLessThan(6000);expect(b.end[i]).toBeGreaterThan(5000);}
  });
  it('BAI and CSI give the same reads on every window',async()=>{
    const a=open('bai'),c=open('csi');
    // Counts from `samtools view -c reads.bam <region>` (samtools 1.25).
    for(const [ctg,s,e,n] of [['chr1',0,40000,5439],['chr2',0,12000,1630],['chr1',0,1,0],['chr1',39999,40000,0],['chr2',11000,99999,119],['chr1',-50,200,18],['chr1',16000,17000,152]] as [string,number,number,number][]){
      const x=await a.read(ctg,s,e),y=await c.read(ctg,s,e);expect(same(x,y)).toBe(true);expect(x.n).toBe(n);
    }
    expect((await a.read('chr1',500,500)).n).toBe(0);expect((await a.read('chr2',12000,13000)).n).toBe(0);
  },30000);
  it('a depth-6 CSI on a 600 Mb contig gives the samtools view reads',async()=>{
    // `samtools index -c` writes min_shift 14, depth 6 for a reference above 512 Mb; read c crosses 2^29 and lives in bin 0.
    const ix=await inflate(raw('big.bam.csi'));expect(Array.from(new Int32Array(ix.slice(4,12).buffer))).toEqual([14,6]);
    const f=new BamFile(raw('big.bam'),raw('big.bam.csi')),{refs}=await f.header();expect(refs[0]).toEqual({name:'big',length:600000000});
    for(const r of ['1-600000000','536870900-536870912','536870913-536870920','589999990-590000100','268435456-268435456']){
      const [s,e]=r.split('-').map(Number),b=await f.read('big',s-1,e),want=rows(`big.big_${r}.txt`);
      expect(b.n,r).toBe(want.length);want.forEach((w,i)=>{expect(sam(b,i,'big',refs)).toEqual(w.slice(0,10));expect(f.tagsText(b,i)).toEqual(w.slice(11));});
    }
    expect(rows('big.big_1-600000000.txt').map(w=>w[0])).toEqual(['a','b','c','d','e']);expect(rows('big.big_536870913-536870920.txt').map(w=>w[0])).toEqual(['c','d']);
    expect((await f.read('big',536870950,536870960)).n).toBe(1);expect((await f.read('chr2',0,12000)).n).toBe(1);
  });
  it('tagsText gives tags as text',async()=>{
    const f=open('bai'),b=await f.read('chr1',5000,6000);
    expect(f.tagsText(b,0)).toEqual(['NM:i:1','MD:Z:125G24','RG:Z:rg1']);
  });
  it('M, = and X bases give the samtools depth of both fixtures',async()=>{
    for(const [n,ctg,s,e,file] of [['reads','chr1',5000,6000,'depth.reads.txt'],['amp','chr1',10000,12000,'depth.amp.txt']] as [string,string,number,number,string][])for(const ix of ['bai','csi']){
      const d=depth(await open(ix,n).read(ctg,s,e),s,e),want=rows(file);
      expect(want.length).toBe(e-s);expect(Array.from(d)).toEqual(want.map(w=>+w[2]));
    }
  },30000);
  it('stops at the record budget',async()=>{
    const f=open('bai'),bd={...budget(),records:10},b=await f.read('chr1',5000,6000,{budget:bd}),all=await f.read('chr1',5000,6000);
    expect(b.n).toBe(10);expect(b.truncated).toBe(true);expect(bd.truncated).toBe(true);expect(bd.records).toBe(0);
    expect(b.start).toEqual(all.start.slice(0,10));expect(b.seq).toEqual(all.seq.slice(0,all.seqOff[10]));
    const exact={...budget(),records:all.n},c=await f.read('chr1',5000,6000,{budget:exact});expect(c.n).toBe(all.n);expect(c.truncated).toBe(false);
  });
  it('stops at the byte budget',async()=>{
    const f=open('bai'),bd={...budget(),bytes:70000},b=await f.read('chr1',0,40000,{budget:bd}),all=await f.read('chr1',0,40000);
    expect(b.truncated).toBe(true);expect(bd.truncated).toBe(true);expect(b.n).toBeGreaterThan(0);expect(b.n).toBeLessThan(all.n);
    expect(b.start).toEqual(all.start.slice(0,b.n));
    const none={...budget(),bytes:0},z=await f.read('chr1',0,40000,{budget:none});expect(z.n).toBe(0);expect(z.truncated).toBe(true);
  });
  it('rejects an unknown contig and honors abort',async()=>{
    const f=open('bai');
    await expect(f.read('chrZ',0,10)).rejects.toMatchObject({code:'contig',message:expect.stringContaining('starts with contigs chr1, chr2'),fix:expect.stringContaining("aliases: { chrZ: ['<contig name in ")});
    const ac=new AbortController();ac.abort();await expect(f.read('chr1',0,10,{signal:ac.signal})).rejects.toMatchObject({name:'AbortError'});
    const g=open('bai'),c2=new AbortController(),p=g.read('chr1',5000,6000,{signal:c2.signal}),q=g.read('chr1',5000,6000);
    c2.abort();await expect(p).rejects.toMatchObject({name:'AbortError'});expect((await q).n).toBe(133);
  });
});

describe('BamFile on built files',()=>{
  it('decodes fields, mates, empty CIGAR and SEQ, and every base code',async()=>{
    const {bam,bai}=build([
      rec({name:'a',pos:10,cigar:[M(4)|4,M(10),M(2)|1,M(3)|2,M(5)|3,M(6)|7,M(1)|8,M(2)|5,M(1)|6],seq:'=ACMGRSVTWYHKDBNACGTACG',flag:99,mapq:37,mref:1,mpos:77,tlen:-12}),
      rec({name:'b',pos:20,flag:4,mref:0,mpos:20}),
      rec({name:'',pos:30,cigar:[M(5)],seq:'ACGTN',mref:-1}),
      rec({ref:1,pos:5,cigar:[M(5)],seq:'ACGTN'})]);
    const f=new BamFile(bam,bai),{refs}=await f.header(),b=await f.read('c1',0,100000);
    expect(refs).toEqual([{name:'c1',length:100000},{name:'c2',length:5000}]);expect(b.n).toBe(3);
    expect(sam(b,0,'c1',refs)).toEqual(['a','99','c1','11','37','4S10M2I3D5N6=1X2H1P','c2','78','-12','=ACMGRSVTWYHKDBNACGTACG']);
    expect(b.end[0]).toBe(10+10+3+5+6+1);
    expect(sam(b,1,'c1',refs)).toEqual(['b','4','c1','21','0','*','=','21','0','*']);expect(b.end[1]).toBe(21);
    expect(sam(b,2,'c1',refs)).toEqual(['','0','c1','31','0','5M','*','0','0','ACGTN']);
    expect((await f.read('c1',21,30)).n).toBe(1);expect((await f.read('c1',20,21)).n).toBe(2);expect((await f.read('c1',34,35)).n).toBe(2);expect((await f.read('c1',35,40)).n).toBe(0);expect((await f.read('c1',0,10)).n).toBe(0);
    const c=await f.read('c2',0,5000);expect(c.n).toBe(1);expect(sam(c,0,'c2',refs)[9]).toBe('ACGTN');
  });
  it('counts a placed unmapped read as one base, whatever its CIGAR',async()=>{
    // samtools view -c on this pair: 1 read for c1:121-130, 2 reads for c1:101-101.
    const {bam,bai}=build([rec({name:'m1',pos:100,cigar:[M(50)],seq:'A'.repeat(50)}),rec({name:'u1',pos:100,flag:4,cigar:[M(50)],seq:'A'.repeat(50)})]),f=new BamFile(bam,bai);
    const out=await f.read('c1',101,102);expect(out.n).toBe(1);expect(td.decode(out.names)).toBe('m1');expect((await f.read('c1',120,130)).n).toBe(1);
    const at=await f.read('c1',100,101);expect(at.n).toBe(2);expect(td.decode(at.names)).toBe('m1u1');expect(Array.from(at.end)).toEqual([150,101]);expect(Array.from(at.cigar)).toEqual([M(50),M(50)]);
  });
  it('streams records across BGZF block boundaries',async()=>{
    const recs=Array.from({length:400},(_,i)=>rec({name:'q'+i,pos:i*3,cigar:[M(50)],seq:'ACGTTGCAAC'.repeat(5),tags:tagZ('XA',String(i))}));
    const one=build(recs.slice(0,12),{step:1}),o=await new BamFile(one.bam,one.bai).read('c1',0,100000);expect(o.n).toBe(12);expect(td.decode(o.names.subarray(o.nameOff[11]))).toBe('q11');
    for(const step of [33,61,1000]){
      const {bam,bai}=build(recs,{step}),f=new BamFile(bam,bai),b=await f.read('c1',0,100000);
      expect(b.n).toBe(400);expect(td.decode(b.names.subarray(b.nameOff[399]))).toBe('q399');expect(f.tagsText(b,399)).toEqual(['XA:Z:399']);
      expect(td.decode(b.seq.subarray(b.seqOff[7],b.seqOff[8]))).toBe('ACGTTGCAAC'.repeat(5));expect((await f.read('c1',600,601)).n).toBe(17);
    }
    const {bam,bai}=build(recs,{step:5,head:head('@CO\t'+'x'.repeat(300000)+'\n',Array.from({length:3000},(_,i)=>['c'+(i+1),100000+i] as [string,number]))}),f=new BamFile(bam,bai),h=await f.header();
    expect(h.text.length).toBe(300005);expect(h.refs.length).toBe(3000);expect(h.refs[2999]).toEqual({name:'c3000',length:102999});
  },30000);
  it('stops at the end of an index chunk',async()=>{
    const recs=Array.from({length:6},(_,i)=>rec({name:'q'+i,pos:i,cigar:[M(4)],seq:'ACGT'})),two=recs[0].length+recs[1].length;
    const {bam,bai}=build(recs,{endOff:two}),b=await new BamFile(bam,bai).read('c1',0,100);
    expect(b.n).toBe(2);expect(td.decode(b.names)).toBe('q0q1');expect(b.truncated).toBe(false);
    const split=build(recs,{step:two,end:0}),at=split.first+bgzf(cat(recs[0],recs[1])).length;split.bai.set(vo(at),split.bai.length-44);split.bai.set(vo(at),split.bai.length-12);
    expect((await new BamFile(split.bam,split.bai).read('c1',0,100)).n).toBe(2);expect((await new BamFile(split.bam,split.bai).read('c2',0,100)).n).toBe(0);
  });
  it('rejects a record above 16 MiB',async()=>{
    const {bam,bai,first}=build([rec({pos:1,cigar:[M(4)],seq:'ACGT'}),rec({pos:2,size:16*1048576+1})]);
    const e=await fmtErr(new BamFile(bam,bai).read('c1',0,1000));expect(e.message).toMatch(/16777217/);expect(e.message).toContain(`byte ${first}`);
    const ok=build([rec({pos:2,cigar:[M(4)],seq:'ACGT',tags:cat(te.encode('XBBC'),u32(70000),new Uint8Array(70000))})]);expect((await new BamFile(ok.bam,ok.bai).read('c1',0,1000)).n).toBe(1);
    const small=build([rec({pos:2,size:31})]);expect((await fmtErr(new BamFile(small.bam,small.bai).read('c1',0,1000))).message).toContain(`byte ${small.first}`);
    const over=build([rec({pos:2,cigar:[M(4)],seq:'ACGT',lseq:4000})]);expect((await fmtErr(new BamFile(over.bam,over.bai).read('c1',0,1000))).message).toContain(`byte ${over.first}`);
  });
  it('takes a long CIGAR from the CG tag',async()=>{
    const n=70000,ops=new Uint32Array(n).fill(M(1));ops[5]=M(3)|2;
    const cg=cat(te.encode('CGBI'),u32(n),new Uint8Array(ops.buffer)),seq='A'.repeat(n-1);
    const {bam,bai}=build([rec({pos:100,cigar:[M(n-1)|4,M(n+2)|3],seq,tags:cat(tagZ('XA','before'),cg,te.encode('NMi'),i32(7))})]),f=new BamFile(bam,bai),b=await f.read('c1',0,100000);
    expect(b.n).toBe(1);expect(b.cigar.length).toBe(n);expect(b.cigar[5]).toBe(M(3)|2);expect(b.end[0]).toBe(100+n+2);expect(f.tagsText(b,0)).toEqual(['XA:Z:before','NM:i:7']);
    const keep=build([rec({pos:100,cigar:[M(4)|4,M(9)|3],seq:'ACGT',tags:tagZ('XA','no CG')}),rec({pos:101,cigar:[M(4)|4,M(9)],seq:'ACGT',tags:cg}),rec({pos:102,cigar:[M(4)|4,M(9)|3],seq:'ACGT',tags:te.encode('CGZx\0')}),rec({pos:103,cigar:[M(4)|4,M(9)|3],seq:'ACGT',tags:new Uint8Array([1,2])})]),k=await new BamFile(keep.bam,keep.bai).read('c1',0,100000);
    expect(k.n).toBe(4);expect(Array.from(k.cigar)).toEqual([M(4)|4,M(9)|3,M(4)|4,M(9),M(4)|4,M(9)|3,M(4)|4,M(9)|3]);
  },30000);
  it('rejects more than 1,000,000 CIGAR ops',async()=>{
    const n=1_000_001,cg=cat(te.encode('CGBI'),u32(n),new Uint8Array(4*n));
    const {bam,bai,first}=build([rec({pos:5,cigar:[M(1)],seq:'A'}),rec({pos:100,cigar:[M(3)|4,M(9)|3],seq:'ACG',tags:cg})]);
    const e=await fmtErr(new BamFile(bam,bai).read('c1',0,100000));expect(e.message).toMatch(/1000001 CIGAR/);expect(e.message).toContain(`byte ${first}`);
    const max=1_000_000,ok=build([rec({pos:100,cigar:[M(3)|4,M(9)|3],seq:'ACG',tags:cat(te.encode('CGBI'),u32(max),new Uint8Array(4*max))})]);
    expect((await new BamFile(ok.bam,ok.bai).read('c1',0,100000)).cigar.length).toBe(max);
  },30000);
  it('tagsText prints every tag type and rejects malformed tags',async()=>{
    // Floats as samtools view 1.25 prints them (C %g).
    const G=[1e-7,1e-5,0.0001,1234567,123456,NaN,Infinity,-Infinity,0,-0,3.14159274,1e10,2.5e20,999999.5],f32=new Uint8Array(new Float32Array([1.5,-0.25]).buffer),tags=cat(te.encode('XAAq'),te.encode('Xcc'),new Uint8Array([0xfe]),te.encode('XCC'),new Uint8Array([0xfe]),te.encode('Xss'),u16(0xfffd),te.encode('XSS'),u16(0xfffd),te.encode('Xii'),i32(-70000),te.encode('XII'),u32(4000000000),te.encode('Xff'),f32.subarray(0,4),
      tagZ('XZ','a b'),te.encode('XHH1AE3\0'),te.encode('B1Bc'),u32(2),new Uint8Array([1,255]),te.encode('B2BC'),u32(1),new Uint8Array([255]),te.encode('B3Bs'),u32(1),u16(0xffff),te.encode('B4BS'),u32(1),u16(0xffff),te.encode('B5Bi'),u32(2),i32(-1,5),te.encode('B6BI'),u32(1),u32(4294967295),te.encode('B7Bf'),u32(2),f32,te.encode('B8Bc'),u32(0),te.encode('B9Bf'),u32(G.length),new Uint8Array(new Float32Array(G).buffer));
    const {bam,bai}=build([rec({pos:1,cigar:[M(1)],seq:'A',tags}),rec({pos:2,cigar:[M(1)],seq:'A'}),...['XYQ1','XZZabc','XBB','XBBc\x09\0\0\0\x01','XBBA\x01\0\0\0a','Xi','XIi\x01'].map(t=>rec({pos:3,cigar:[M(1)],seq:'A',tags:Uint8Array.from(t,c=>c.charCodeAt(0))}))]),f=new BamFile(bam,bai),b=await f.read('c1',0,100);
    expect(f.tagsText(b,0)).toEqual(['XA:A:q','Xc:i:-2','XC:i:254','Xs:i:-3','XS:i:65533','Xi:i:-70000','XI:i:4000000000','Xf:f:1.5','XZ:Z:a b','XH:H:1AE3','B1:B:c,1,-1','B2:B:C,255','B3:B:s,-1','B4:B:S,65535','B5:B:i,-1,5','B6:B:I,4294967295','B7:B:f,1.5,-0.25','B8:B:c','B9:B:f,1e-07,1e-05,0.0001,1.23457e+06,123456,nan,inf,-inf,0,-0,3.14159,1e+10,2.5e+20,1e+06']);
    expect(f.tagsText(b,1)).toEqual([]);expect(b.n).toBe(9);
    for(let i=2;i<9;i++)expect(()=>f.tagsText(b,i)).toThrow(BrowserTrackError);
  });
  it('rejects bad magic, bad headers and cut files',async()=>{
    const r=[rec({pos:1,cigar:[M(1)],seq:'A'})],ok=build(r);
    for(const h of [head(undefined,undefined,'BAM\x02'),head().subarray(0,6),cat(te.encode('BAM\x01'),i32(-1)),cat(te.encode('BAM\x01'),i32(0),i32(-4)),cat(te.encode('BAM\x01'),i32(0),i32(1),i32(0)),cat(te.encode('BAM\x01'),i32(0),i32(2),i32(3),te.encode('c1\0'),i32(9)),cat(te.encode('BAM\x01'),i32(0),i32(1),i32(3),te.encode('c1\0'),i32(-9))]){
      const x=build(r,{head:h});await fmtErr(new BamFile(x.bam,x.bai).header());await fmtErr(new BamFile(x.bam,x.bai).read('c1',0,10));
    }
    await fmtErr(new BamFile(te.encode('not a bam file, just some text that is long enough'),ok.bai).header());
    await fmtErr(new BamFile(new Uint8Array(0),ok.bai).header());
    const many=build(r,{head:cat(te.encode('BAM\x01'),i32(0),i32(1_000_001))});await expect(new BamFile(many.bam,many.bai).header()).rejects.toMatchObject({code:'too-large'});
    const raw5=cat(te.encode('CSI\x01'),i32(14,5,0,2,0,0));expect((await new BamFile(ok.bam,raw5).read('c1',0,10)).n).toBe(0);
    const nul=build(r,{head:cat(te.encode('BAM\x01'),i32(8),te.encode('@CO\tx\n\0\0'),i32(1),i32(3),te.encode('c1\0'),i32(9))});expect(await new BamFile(nul.bam,nul.bai).header()).toEqual({text:'@CO\tx\n',refs:[{name:'c1',length:9}]});
    const big=Array.from({length:50},(_,i)=>rec({pos:i,cigar:[M(4)],seq:'ACGT'})),cut=build(big,{step:200,eof:false});
    await fmtErr(new BamFile(cut.bam.subarray(0,cut.bam.length-300),cut.bai).read('c1',0,1000));
    const mid=build([...big.slice(0,49),big[49].subarray(0,20)],{eof:false,end:1e6});expect((await fmtErr(new BamFile(mid.bam,mid.bai).read('c1',0,1000))).message).toMatch(/cut short/);
    const tail=build([...big,new Uint8Array([40,0])],{end:1e6});await fmtErr(new BamFile(tail.bam,tail.bai).read('c1',0,1000));
    const past=build(big,{end:1e6});await fmtErr(new BamFile(past.bam,past.bai).read('c1',0,1000));
    const low=build([rec({ref:0,pos:5,cigar:[M(1)],seq:'A'}),rec({ref:1,pos:1,cigar:[M(1)],seq:'A'}),rec({ref:-1,pos:-1})]);expect((await new BamFile(low.bam,low.bai).read('c2',0,10)).n).toBe(1);expect((await new BamFile(low.bam,low.bai).read('c1',0,10)).n).toBe(1);
  });
  it('rejects a bad index and caps its size',async()=>{
    const {bam,bai}=build([rec({pos:1,cigar:[M(1)],seq:'A'})]);
    for(const ix of [te.encode('BAI\x02aaaa'),bai.subarray(0,30),raw('variants.vcf.gz.tbi'),gzipSync(te.encode('CSI\x02 not an index')),new Uint8Array(0),cat(te.encode('BAI\x01'),i32(1e9)),bgzf(te.encode('CSI\x01')),bgzf(cat(te.encode('CSI\x01'),i32(14,11,0,0))),cat(te.encode('CSI\x01'),i32(32,5,0,0)),cat(te.encode('CSI\x01'),i32(14,5,-1,0)),cat(te.encode('CSI\x01'),i32(14,5,400,0)),cat(te.encode('CSI\x01'),i32(-1,5,0,0)),cat(te.encode('CSI\x01'),i32(14,-1,0,0)),cat(te.encode('CSI\x01'),i32(14,5,0,3))]){
      await fmtErr(new BamFile(bam,ix).read('c1',0,10));
    }
    expect(()=>parseBai(te.encode('TBI\x01aaaa'))).toThrow(BrowserTrackError);expect(parseBai(bai).refs).toBe(2);expect(parseBai(bai).chunksAt(5,0,10)).toEqual([]);
    expect(parseBai(raw('reads.bam.bai')).chunksAt(0,5000,6000).length).toBeGreaterThan(0);
    expect((await new BamFile(bam,new Blob([bai as BlobPart])).read('c1',0,10)).n).toBe(1);
    expect((await new BamFile(bam,bai).read('c9',0,10).catch(e=>e)).code).toBe('contig');
  });
  it('rejects an index that lists 1,000,001 references',async()=>{
    const {bam,bai}=build([rec({pos:1,cigar:[M(1)],seq:'A'})]),bait=(n:number)=>cat(te.encode("BAI\x01"),i32(n),new Uint8Array(8*n+bai.length)),csi=(n:number)=>cat(te.encode('CSI\x01'),i32(14,5,0,n),new Uint8Array(4*n));
    const over=bait(1_000_001);over.set(bai.subarray(8),8);
    expect(()=>parseBai(over)).toThrow(/1000001 references/);
    await expect(new BamFile(bam,over).read('c1',0,10)).rejects.toMatchObject({code:'too-large',message:expect.stringContaining('1000001 references')});
    for(const ix of [csi(1_000_001),new Uint8Array(gzipSync(csi(1_000_001)))])await expect(new BamFile(bam,ix).read('c1',0,10)).rejects.toMatchObject({code:'too-large',message:expect.stringContaining('1000001 references')});
    const max=bait(1_000_000);max.set(bai.subarray(8),8);expect(parseBai(max).refs).toBe(1_000_000);expect((await new BamFile(bam,max).read('c1',0,10)).n).toBe(1);
    expect((await new BamFile(bam,csi(1_000_000)).read('c1',0,10)).n).toBe(0);
  },30000);
  it('a CSI with min_shift 0 answers a 100 Mb query without enumerating every leaf bin',async()=>{
    const {bam,first}=build([rec({name:'far',pos:50_000_000,cigar:[M(4)],seq:'ACGT'})],{head:head(undefined,[['c1',200_000_000]])}),end=bam.length-EOF.length,leaf=(8**10-1)/7;
    const bin=(id:number)=>cat(u32(id),vo(first),i32(1),vo(first),vo(end)),csi=cat(te.encode('CSI\x01'),i32(0,10,0,1),i32(3),u32(0),vo(0),i32(0),bin(leaf+50_000_000),bin(leaf+150_000_000));
    const get=vi.spyOn(Map.prototype,'get');
    try{
      const ix=parseCsi(csi);expect(ix.chunksAt(0,0,100_000_000)).toEqual([{start:{block:first,offset:0},end:{block:end,offset:0}}]);
      expect(ix.chunksAt(0,120_000_000,130_000_000)).toEqual([]);expect(ix.chunksAt(0,140_000_000,160_000_000).length).toBe(1);expect(ix.chunksAt(0,50_000_000,50_000_001).length).toBe(1);
      const b=await new BamFile(bam,csi).read('c1',0,100_000_000);expect(b.n).toBe(1);expect(td.decode(b.names)).toBe('far');
      expect(get.mock.calls.length).toBeLessThan(500);
    }finally{get.mockRestore();}
  });
  it('caps index inflation at the query byte cap',async()=>{
    vi.resetModules();vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),QUERY_BYTES:5000}));
    try{
      const {BamFile:B}=await import('../src/formats/bam'),{bam}=build([rec({pos:1,cigar:[M(1)],seq:'A'})]);
      await expect(new B(bam,gzipSync(new Uint8Array(100000))).read('c1',0,10)).rejects.toMatchObject({code:'too-large'});
      await expect(new B(bam,cat(bgzf(new Uint8Array(100000)),EOF)).read('c1',0,10)).rejects.toMatchObject({code:'too-large'});
      await expect(new B(bam,new Uint8Array(6000)).read('c1',0,10)).rejects.toMatchObject({code:'too-large'});
      expect((await new B(raw('reads.bam'),raw('reads.bam.csi')).read('chr1',5000,5001)).n).toBeGreaterThan(0);
    }finally{vi.doUnmock('../src/formats/limits');vi.resetModules();}
  });
  it('throws too-large when no budget is passed and the default runs out; a caller budget truncates',async()=>{
    vi.resetModules();vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),budget:()=>({bytes:1<<20,records:3,truncated:false})}));
    try{
      const {BamFile:B}=await import('../src/formats/bam'),f=new B(raw('reads.bam'),raw('reads.bam.bai'));
      await expect(f.read('chr1',5000,6000)).rejects.toMatchObject({code:'too-large'});
      const bd={bytes:1<<20,records:3,truncated:false},b=await f.read('chr1',5000,6000,{budget:bd});expect(b.n).toBe(3);expect(b.truncated).toBe(true);expect(bd.truncated).toBe(true);
    }finally{vi.doUnmock('../src/formats/limits');vi.resetModules();}
    vi.doMock('../src/formats/limits',async o=>({...await o<typeof import('../src/formats/limits')>(),budget:()=>({bytes:100,records:3,truncated:false})}));
    try{
      const {BamFile:B}=await import('../src/formats/bam');
      await expect(new B(raw('reads.bam'),raw('reads.bam.bai')).header()).rejects.toMatchObject({code:'too-large'});
    }finally{vi.doUnmock('../src/formats/limits');vi.resetModules();}
  });
});

describe('inflate cap',()=>{
  it('fails a plain-gzip input that inflates past the cap',async()=>{
    const gz=new Uint8Array(gzipSync(new Uint8Array(200000)));
    await expect(inflate(gz,100000)).rejects.toBeInstanceOf(InflateCapError);
    expect((await inflate(gz,200000)).length).toBe(200000);expect((await inflate(gz)).length).toBe(200000);
  });
  it('fails a BGZF input whose blocks sum past the cap, before inflating',async()=>{
    const bz=cat(bgzf(new Uint8Array(200000)),EOF),real=globalThis.DecompressionStream,n=vi.fn();
    vi.stubGlobal('DecompressionStream',class extends real{constructor(f:CompressionFormat){super(f);n();}});
    try{await expect(inflate(bz,100000)).rejects.toBeInstanceOf(InflateCapError);expect(n).not.toHaveBeenCalled();}finally{vi.unstubAllGlobals();}
    expect((await inflate(bz,200000)).length).toBe(200000);
  });
  it('readIndex passes the cap on',async()=>{
    await expect(readIndex(raw('reads.bam.csi'),10)).rejects.toBeInstanceOf(InflateCapError);
    expect((await readIndex(raw('reads.bam.csi'),1<<20)).chunksAt(0,5000,6000).length).toBeGreaterThan(0);
  });
});
