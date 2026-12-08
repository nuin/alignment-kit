// @vitest-environment node
import {mkdirSync,mkdtempSync,readdirSync,copyFileSync} from 'node:fs';
import * as real from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {describe,expect,it,vi} from 'vitest';
const st={fail:false};
vi.mock('node:fs/promises',async()=>{
  const m=await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {...m,open:async(...a:Parameters<typeof m.open>)=>{
    const h=await m.open(...a);if(!st.fail||!String(a[0]).includes('.tmp-'))return h;
    const w=h.writeFile.bind(h);h.writeFile=(async(d:any)=>{await w(d.subarray(0,10));throw Object.assign(new Error('full'),{code:'ENOSPC'});}) as typeof h.writeFile;return h;
  }};
});
const {run}=await import('../src/browser-cli/main');
void real;
describe('prep write failure',()=>{
  it('removes the partial temp file when a write fails',async()=>{
    const d=mkdtempSync(join(tmpdir(),'cli-w-'));copyFileSync('tests/fixtures/browser/r2a/unsorted.vcf',join(d,'unsorted.vcf'));mkdirSync(join(d,'out'));
    const e:string[]=[];st.fail=true;const c=await run(['prep','-o','out','unsorted.vcf'],{out:()=>{},err:s=>{e.push(s);},cwd:d});st.fail=false;
    expect(c).toBe(1);expect(e.join('')).toContain('ENOSPC');expect(readdirSync(join(d,'out'))).toEqual([]);
  });
});
