// @vitest-environment node
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,readdirSync,copyFileSync} from 'node:fs';
import * as real from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe,expect,it,vi} from 'vitest';
const st={fail:false,failConfig:false};
vi.mock('node:fs/promises',async()=>{
  const m=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {...m,rename:async(...a:Parameters<typeof m.rename>)=>{
    if(st.failConfig&&String(a[1]).endsWith('/browser.json')){
      st.failConfig=false;throw Object.assign(new Error('busy'),{code:'EBUSY'});
    }
    return m.rename(...a);
  },open:async(...a:Parameters<typeof m.open>)=>{
    const h=await m.open(...a);if(!st.fail||!String(a[0]).includes('.tmp-'))return h;
    const w=h.writeFile.bind(h);h.writeFile=(async(d:any)=>{await w(d.subarray(0,10));throw Object.assign(new Error('full'),{code:'ENOSPC'});}) as typeof h.writeFile;return h;
  }};
});
const {run}=await import('../src/browser-cli/main');
void real;
describe('prep write failure',()=>{
  it('restores overwritten and stale files and removes newly installed files on a late rename failure',async()=>{
    const d=mkdtempSync(join(tmpdir(),'cli-w-')),out=join(d,'out');mkdirSync(out);
    copyFileSync('tests/fixtures/browser/r2a/unsorted.vcf',join(d,'unsorted.vcf'));
    const old=['browser.json','unsorted.vcf.gz','unsorted.vcf.gz.tbi'];
    for(const f of old)writeFileSync(join(out,f),'prior '+f);
    const e:string[]=[];st.failConfig=true;
    const c=await run(['prep','--csi','--force','-o','out','unsorted.vcf'],{out:()=>{},err:s=>{e.push(s);},cwd:d});
    expect(c).toBe(1);expect(e.join('')).toContain('EBUSY');expect(readdirSync(out).sort()).toEqual(old);
    for(const f of old)expect(readFileSync(join(out,f),'utf8')).toBe('prior '+f);
  });
  it('removes the partial temp file when a write fails',async()=>{
    const d=mkdtempSync(join(tmpdir(),'cli-w-'));copyFileSync('tests/fixtures/browser/r2a/unsorted.vcf',join(d,'unsorted.vcf'));mkdirSync(join(d,'out'));
    const e:string[]=[];st.fail=true;const c=await run(['prep','-o','out','unsorted.vcf'],{out:()=>{},err:s=>{e.push(s);},cwd:d});st.fail=false;
    expect(c).toBe(1);expect(e.join('')).toContain('ENOSPC');expect(readdirSync(join(d,'out'))).toEqual([]);
  });
});
