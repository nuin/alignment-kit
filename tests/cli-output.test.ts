// @vitest-environment node
import {copyFileSync,linkSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {run} from '../src/browser-cli/main';

let cwd:string;
const path=(f:string)=>join(cwd,f),read=(f:string)=>readFileSync(path(f),'utf8');
const cli=async(...args:string[])=>{
  let out='',err='';
  const code=await run(args,{out:s=>out+=s,err:s=>err+=s,cwd});
  return {out,err,code};
};
beforeEach(()=>{cwd=mkdtempSync(join(tmpdir(),'gb-output-'));});
afterEach(()=>rmSync(cwd,{force:true,recursive:true}));

describe('import file safety',()=>{
  const src='config.json';
  beforeEach(()=>copyFileSync('tests/fixtures/browser/jbrowse/full.json',path(src)));
  it.each(['./config.json','sym.json','hard.json'])('refuses even forced writes to an input alias %s',async dest=>{
    if(dest==='sym.json')symlinkSync(src,path(dest));
    if(dest==='hard.json')linkSync(path(src),path(dest));
    const before=read(src),r=await cli('import',src,'--force','-o',dest);
    expect(r.code).toBe(1);expect(r.err).toContain('input file');
    expect(read(src)).toBe(before);expect(read(dest)).toBe(before);
  });
  it('requires --force for an existing output and never writes through a hard link',async()=>{
    writeFileSync(path('dest.json'),'previous');linkSync(path('dest.json'),path('other.json'));
    const r=await cli('import',src,'-o','dest.json');
    expect(r.code).toBe(1);expect(r.err).toContain('--force');expect(read('dest.json')).toBe('previous');
    expect((await cli('import',src,'-o','dest.json','--force')).code).toBe(0);
    expect(JSON.parse(read('dest.json')).assembly).toBeDefined();expect(read('other.json')).toBe('previous');
    expect(readdirSync(cwd).sort()).toEqual([src,'dest.json','other.json']);
  });
});

describe('prep outputs',()=>{
  beforeEach(()=>copyFileSync('tests/fixtures/browser/genes.gff3',path('genes.gff3')));
  it('preflights the last destination before replacing any output',async()=>{
    mkdirSync(path('out/browser.json'),{recursive:true});writeFileSync(path('out/genes.gff3.gz'),'previous');
    const r=await cli('prep','--force','-o','out','genes.gff3');
    expect(r.code).toBe(1);expect(r.err).toContain('browser.json');
    expect(readdirSync(path('out')).sort()).toEqual(['browser.json','genes.gff3.gz']);
    expect(read('out/genes.gff3.gz')).toBe('previous');
  });
  it('explains missing lengths without changing the track-only config',async()=>{
    const r=await cli('prep','-o','out','genes.gff3');
    expect(r.code).toBe(0);expect(r.err).toContain('assembly.chromSizes');expect(r.err).toContain('--chrom-sizes');
    expect(JSON.parse(r.out).assembly).toBeUndefined();
  });
  it('includes the supplied lengths in the upload folder',async()=>{
    writeFileSync(path('ref.sizes'),'chr1\t40000\n');
    const r=await cli('prep','--chrom-sizes','ref.sizes','-o','out','genes.gff3');
    expect(r.code,r.err).toBe(0);expect(JSON.parse(r.out).assembly).toEqual({chromSizes:'chrom.sizes'});
    expect(read('out/chrom.sizes')).toBe(read('ref.sizes'));expect(read('out/browser.json')).toBe(r.out);
  });
  it('rejects an invalid size table before installing any output',async()=>{
    writeFileSync(path('ref.sizes'),'chr1\tNaN\n');mkdirSync(path('out'));
    const r=await cli('prep','--chrom-sizes','ref.sizes','-o','out','genes.gff3');
    expect(r.code).toBe(1);expect(r.err).toContain('ref.sizes');expect(readdirSync(path('out'))).toEqual([]);
  });
});
