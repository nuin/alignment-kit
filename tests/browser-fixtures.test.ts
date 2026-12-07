import {describe,expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync,inflateRawSync} from 'node:zlib';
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
      expect(readdirSync(join(fx,'jbrowse')).sort()).toEqual(['baseuri.json','full.json','session.json','shorthand.json','skips.json','suffix.json','two-assemblies.json']);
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
