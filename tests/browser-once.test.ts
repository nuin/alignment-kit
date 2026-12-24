// @vitest-environment node
import {it,expect,vi} from 'vitest';
import {once} from '../src/browser/lazy';
it('once calls the loader once for calls made while it is pending and after it resolved',async()=>{
  const f=vi.fn(()=>Promise.resolve(7)),g=once(f);const a=g(),b=g();expect(b).toBe(a);expect(await a).toBe(7);expect(await g()).toBe(7);expect(f).toHaveBeenCalledOnce();
});
it('once keeps a rejection: later calls get the same rejected promise and the loader is not called again',async()=>{
  let n=0;const g=once(()=>(n++,Promise.reject(new Error('Failed to fetch'))));const a=g(),b=g();expect(b).toBe(a);
  await expect(a).rejects.toThrow('Failed to fetch');await expect(g()).rejects.toThrow('Failed to fetch');expect(g()).toBe(a);expect(n).toBe(1);
});
