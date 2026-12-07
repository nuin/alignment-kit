import {describe,expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const fx='tests/fixtures/browser',gen=(d:string)=>execFileSync('node',['scripts/browser-fixtures.mjs',d],{stdio:'pipe'});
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
      for(const f of names)expect(readFileSync(join(t,f)).equals(readFileSync(join(d,f))),f).toBe(true);
      const ex=readdirSync(join(d,'expected'));
      for(const f of names.filter(f=>f!=='multi.gff3.gz'))expect(ex,f).toContain(`sorted-${f}.txt`);
      expect(ex.filter(f=>f.startsWith('tabix-')).length).toBeGreaterThan(15);
      expect(walk(d).reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(600*1024);
      expect(readdirSync(join(fx,'jbrowse')).sort()).toEqual(['baseuri.json','full.json','session.json','shorthand.json','skips.json','suffix.json','two-assemblies.json']);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('keeps the fixture set under 3 MB',()=>{
    const fs=walk(fx).filter(f=>!f.endsWith('.sam'));
    expect(fs.reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(3*1024*1024);
  });
});
