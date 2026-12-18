import {describe,expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync,inflateRawSync} from 'node:zlib';
import {BamFile} from '../src/formats/bam';
const fx='tests/fixtures/browser',gen=(d:string)=>execFileSync('node',['scripts/browser-fixtures.mjs',d],{stdio:'pipe'});
/** Number of gzip members: each header is skipped, the deflate stream length comes from the inflater, then the 8-byte trailer. */
const members=(b:Buffer):number=>{let n=0,o=0;while(o<b.length){let e=o+10;const fl=b[o+3];if(fl&4)e+=2+b.readUInt16LE(e);for(const m of [8,16])if(fl&m)while(b[e++]!==0);if(fl&2)e+=2;const r=inflateRawSync(b.subarray(e),{info:true}) as unknown as {engine:{bytesWritten:number}};o=e+r.engine.bytesWritten+8;n++;}return n;};
/** Gzip bytes differ between zlib builds: compare the member count and the content, and plain files byte for byte. */
const same=(f:string,a:Buffer,b:Buffer):boolean=>f.endsWith('.gz')?members(a)===members(b)&&gunzipSync(a).equals(gunzipSync(b)):a.equals(b);
const walk=(d:string):string[]=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
describe('browser fixtures',()=>{
  it('regenerates byte-identical text inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-'));
    try{
      gen(t);
      const names=readdirSync(t).filter(f=>!f.endsWith('.sam'));
      expect(names.length).toBeGreaterThan(10);
      for(const f of names)expect(readFileSync(join(t,f)).equals(readFileSync(join(fx,f))),f).toBe(true);
      const want=readFileSync(join(fx,'expected/sam.sha256'),'utf8').trim().split('\n').map(l=>l.split(/\s+/));
      expect(want.map(w=>w[1]).sort()).toEqual(['amp.sam','reads.sam']);
      for(const[h,f]of want)expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex'),f).toBe(h);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the r2a inputs byte for byte',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-r2a-')),d=join(fx,'r2a');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--r2a'],{stdio:'pipe'});
      const names=readdirSync(t).sort();
      expect(names).toEqual(['long.bed','long.vcf','multi.gff3.gz','noheader.txt','unsorted.bed','unsorted.bedgraph','unsorted.gff3','unsorted.gtf','unsorted.vcf']);
      for(const f of names)expect(same(f,readFileSync(join(t,f)),readFileSync(join(d,f))),f).toBe(true);
      const ex=readdirSync(join(d,'expected'));
      for(const f of names.filter(f=>f!=='multi.gff3.gz'))expect(ex,f).toContain(`sorted-${f}.txt`);
      expect(ex.filter(f=>f.startsWith('tabix-')).length).toBeGreaterThan(15);
      expect(walk(d).reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(600*1024);
      expect(readdirSync(join(fx,'jbrowse')).sort()).toEqual(['baseuri.json','folders.json','full.json','multi.json','session.json','shorthand.json','skips.json','suffix.json','two-assemblies.json']);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the reads inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-reads-')),d=join(fx,'reads');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--reads',join(fx,'ref.fa')],{stdio:'pipe'});
      expect(readdirSync(t).sort()).toEqual(['expected','reads.sam']);
      expect(readdirSync(join(t,'expected'))).toEqual(['planted.json']);
      expect(readFileSync(join(t,'expected/planted.json')).equals(readFileSync(join(d,'expected/planted.json')))).toBe(true);
      const[h,f]=readFileSync(join(d,'expected/sam.sha256'),'utf8').trim().split(/\s+/);
      expect(f).toBe('reads.sam');
      expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex')).toBe(h);
      expect(readdirSync(d).sort()).toEqual(['expected','reads.bam','reads.bam.bai']);
      expect(readdirSync(join(d,'expected')).sort()).toEqual(['depth-del.txt','depth-ins.txt','depth-snv.txt','planted.json','sam.sha256']);
      expect(walk(d).reduce((a,x)=>a+statSync(x).size,0)).toBeLessThan(400*1024);
      const p=JSON.parse(readFileSync(join(d,'expected/planted.json'),'utf8'));
      expect(p.seed).toBe(20261207);
      expect(p.junctions.map((j:{count:number})=>j.count)).toEqual([41,12,5]);
      expect(p.zfzb.reads).toHaveLength(20);expect(p.qualStar.reads).toHaveLength(5);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('takes the --reads value out of the positional search',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-args-')),ref=join(fx,'ref.fa'),before=readFileSync(ref);
    try{
      for(const[i,a]of[[0,['--reads',ref,join(t,'a')]],[1,[join(t,'b'),'--reads',ref]]] as [number,string[]][]){
        execFileSync('node',['scripts/browser-fixtures.mjs',...a],{stdio:'pipe'});
        expect(readdirSync(join(t,i?'b':'a')).sort(),String(i)).toEqual(['expected','reads.sam']);
      }
      expect(readFileSync(ref).equals(before)).toBe(true);
      expect(()=>execFileSync('node',['scripts/browser-fixtures.mjs','--reads',ref],{stdio:'pipe'})).toThrow();
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the mods inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-mods-')),d=join(fx,'mods');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--mods',join(fx,'ref.fa')],{stdio:'pipe'});
      expect(readdirSync(t).sort()).toEqual(['mods-other.sam','mods.sam']);
      const sums=readFileSync(join(d,'expected/sam.sha256'),'utf8').trim().split('\n').map(l=>l.split(/\s+/));
      expect(sums.map(x=>x[1])).toEqual(['mods.sam','mods-other.sam']);
      for(const [h,f] of sums)expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex'),f).toBe(h);
      expect(readdirSync(d).sort()).toEqual(['expected','mods-other.bam','mods-other.bam.bai','mods.bam','mods.bam.bai']);
      expect(readdirSync(join(d,'expected')).sort()).toEqual(['columns.json','mpileup.txt','sam.sha256']);
      const mp=readFileSync(join(d,'expected/mpileup.txt'),'utf8').trim().split('\n');expect(mp).toHaveLength(110);
      expect(mp.flatMap(l=>[...l.split('\t')[4].matchAll(/\[[^\]]*\]/g)].flatMap(m=>[...m[0].matchAll(/([+-])(\(\d+\)|[A-Za-z])(\d+)/g)]))).toHaveLength(27);
      expect(JSON.parse(readFileSync(join(d,'expected/columns.json'),'utf8')).columns).toHaveLength(6);
      expect(walk(d).reduce((a,x)=>a+statSync(x).size,0)).toBeLessThan(64*1024);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('takes the --mods value out of the positional search',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-args-')),ref=join(fx,'ref.fa'),before=readFileSync(ref);
    try{
      for(const[i,a]of[[0,['--mods',ref,join(t,'a')]],[1,[join(t,'b'),'--mods',ref]]] as [number,string[]][]){
        execFileSync('node',['scripts/browser-fixtures.mjs',...a],{stdio:'pipe'});
        expect(readdirSync(join(t,i?'b':'a')).sort(),String(i)).toEqual(['mods-other.sam','mods.sam']);
      }
      expect(readFileSync(ref).equals(before)).toBe(true);
      expect(()=>execFileSync('node',['scripts/browser-fixtures.mjs','--mods',ref],{stdio:'pipe'})).toThrow();
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('keeps reads.bam and the depth tables in step with planted.json',async()=>{
    const d=join(fx,'reads'),p=JSON.parse(readFileSync(join(d,'expected/planted.json'),'utf8')),td=new TextDecoder();
    expect([p.pairs.count,p.pairs.mapq0,p.snv.carriers,p.snv.readsOver,p.deletion.carriers,p.deletion.readsOver]).toEqual([1200,24,12,31,12,26]);
    expect(Object.values(p.pairClasses).map((c:any)=>c.pairs)).toEqual([10,10,10,10,10,10,10]);
    expect(Object.keys(p.pairClasses)).toHaveLength(7);
    expect(p.deletion.ref).toMatch(/^[ACGT]{14}$/);expect(p.deletion.ref).toHaveLength(p.deletion.length);
    expect(p.insertions.len3.seqs.map((x:string)=>x.length)).toEqual(Array(9).fill(3));expect(p.insertions.len2.seqs.map((x:string)=>x.length)).toEqual(Array(3).fill(2));
    const bam=new BamFile(new Uint8Array(readFileSync(join(d,'reads.bam'))),new Uint8Array(readFileSync(join(d,'reads.bam.bai'))));
    const refs=await bam.contigs(),rs:{c:string;name:string;start:number;end:number;flag:number;mapq:number;ops:[number,number][];seq:string}[]=[];
    for(const c of refs){
      const b=await bam.read(c.name,0,c.length);
      for(let i=0;i<b.n;i++){
        const ops:[number,number][]=[];for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++)ops.push([b.cigar[k]>>>4,b.cigar[k]&15]);
        rs.push({c:c.name,name:td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1])).replace(/\0$/,''),start:b.start[i],end:b.end[i],flag:b.flag[i],mapq:b.mapq[i],ops,seq:td.decode(b.seq.subarray(b.seqOff[i],b.seqOff[i+1]))});
      }
    }
    expect(rs.length).toBe(p.reads);
    const pr=rs.filter(r=>r.c==='chr1'&&/^p\d{4}$/.test(r.name));
    expect(pr).toHaveLength(2*p.pairs.count);expect(new Set(pr.map(r=>r.name)).size).toBe(p.pairs.count);expect(pr.filter(r=>r.mapq===0)).toHaveLength(2*p.pairs.mapq0);
    // base at a 1-based column and whether a read holds an insertion or deletion
    const at=(r:typeof rs[0],col:number)=>{let q=0,x=r.start;for(const[l,o]of r.ops){if(o===0||o===7||o===8){if(col-1<x+l)return col-1>=x?r.seq[q+col-1-x]:'';x+=l;q+=l}else if(o===1||o===4)q+=l;else if(o===2||o===3){if(col-1<x+l&&col-1>=x)return '-';x+=l}}return ''};
    const snv=pr.filter(r=>r.start<=p.snv.pos-1&&r.end>p.snv.pos-1);
    expect(snv).toHaveLength(p.snv.readsOver);expect(snv.filter(r=>at(r,p.snv.pos)===p.snv.alt)).toHaveLength(p.snv.carriers);
    const del=pr.filter(r=>r.start<p.deletion.start-1&&r.end>p.deletion.end&&!r.ops.some(x=>x[1]===1));
    expect(del).toHaveLength(p.deletion.readsOver);
    const dc=del.filter(r=>r.ops.some(x=>x[1]===2&&x[0]===p.deletion.length));expect(dc).toHaveLength(p.deletion.carriers);expect(dc.map(r=>r.name).length).toBe(p.deletion.carriers);
    const ins=pr.filter(r=>r.ops.some(x=>x[1]===1)),ls=(n:number)=>ins.filter(r=>r.ops.find(x=>x[1]===1)![0]===n);
    expect([ls(3).length,ls(2).length]).toEqual([p.insertions.len3.count,p.insertions.len2.count]);
    const got=(n:number)=>ls(n).map(r=>{let q=0;for(const[l,o]of r.ops){if(o===1)return r.seq.slice(q,q+l);if(o===0||o===4)q+=l}return ''}).sort(),want=(a:string[])=>[...a].sort();
    expect(got(3)).toEqual(want(p.insertions.len3.seqs));expect(got(2)).toEqual(want(p.insertions.len2.seqs));
    for(const[k,c]of Object.entries<any>(p.pairClasses))expect(new Set(rs.filter(r=>c.names.includes(r.name)).map(r=>r.name)).size,k).toBe(10);
    for(const[f,from,to]of[['depth-snv.txt',2951,3050],['depth-ins.txt',5951,6050],['depth-del.txt',8951,9064]] as [string,number,number][]){
      const rows=readFileSync(join(d,'expected',f),'utf8').trim().split('\n').map(l=>l.split('\t'));
      const want=rows.map(r=>[r[0],+r[1],+r[2]]),refs1=rs.filter(r=>r.c==='chr1'&&!(r.flag&(4|0x200|0x400)));
      const cnt=rows.map(([,c])=>{let n=0;for(const r of refs1){if(r.start>+c-1||r.end<=+c-1)continue;const a=at(r,+c);if(a&&a!=='-')n++}return n});
      expect(want.map(w=>w[0]).every(x=>x==='chr1'),f).toBe(true);expect(want[0][1],f).toBe(from);expect(want.at(-1)![1],f).toBe(to);
      expect(want.map(w=>w[2]),f).toEqual(cnt);
    }
  },60000);
  it('compares gzip fixtures by member count and content, plain files by bytes',()=>{
    const p=Buffer.from('a\tb\n'.repeat(500)),one=gzipSync(p,{level:9}),two=Buffer.concat([gzipSync(p.subarray(0,10)),gzipSync(p.subarray(10))]),other=gzipSync(p,{level:1});
    expect(members(one)).toBe(1);expect(members(two)).toBe(2);expect(members(Buffer.concat([two,one]))).toBe(3);
    const stamped=Buffer.from(one);stamped[8]=stamped[8]===2?4:2;stamped[9]=3;
    expect(same('a.gz',one,stamped)).toBe(true);expect(same('a.gz',one,other)).toBe(true);
    expect(same('a.gz',one,two)).toBe(false);expect(same('a.gz',one,gzipSync(Buffer.from('x')))).toBe(false);
    expect(same('a.txt',p,Buffer.from(p))).toBe(true);expect(same('a.txt',p,Buffer.concat([p,Buffer.from('\n')]))).toBe(false);
  });
  it('keeps the fixture set under 3 MB',()=>{
    const fs=walk(fx).filter(f=>!f.endsWith('.sam'));
    expect(fs.reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(3*1024*1024);
  });
});
