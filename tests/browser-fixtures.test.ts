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
  it('keeps the fixture set under 3 MB',()=>{
    const fs=walk(fx).filter(f=>!f.endsWith('.sam'));
    expect(fs.reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(3*1024*1024);
  });
});
