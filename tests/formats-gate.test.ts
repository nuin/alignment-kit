// @vitest-environment node
import {afterEach,describe,expect,it,vi} from 'vitest';
import {Gate} from '../src/formats/gate';
import {open,type FetchGate} from '../src/formats/source';
const P=65536,A='https://a.test/f.bw',B='https://b.test/f.bw';
function stub(){
  const urls:string[]=[],ranges:string[]=[],res:((r:Response)=>void)[]=[];
  vi.stubGlobal('fetch',vi.fn((u:unknown,init:RequestInit={})=>{
    urls.push(String(u));const rg=new Headers(init.headers).get('Range')||'';ranges.push(rg);
    return new Promise<Response>((ok,bad)=>{res.push(ok);init.signal?.addEventListener('abort',()=>bad(new DOMException('x','AbortError')));});
  }));
  const ok=(i:number)=>{const m=/bytes=(\d+)-(\d+)/.exec(ranges[i])!,s=+m[1],e=+m[2];res[i](new Response(new Uint8Array(e-s+1),{status:206,headers:{'Content-Range':`bytes ${s}-${e}/${100*P}`}}));};
  return {urls,ranges,ok,no:(i:number)=>res[i](new Response(null,{status:404}))};
}
const tick=()=>new Promise(r=>setTimeout(r,0));
const page=(i:number)=>`bytes=${i*P}-${(i+1)*P-1}`;
const reads=(url:string,n:number,o:{gate?:FetchGate}={})=>Array.from({length:n},(_,i)=>open(url,o).read(i*P,i*P+10).catch(e=>e));
afterEach(()=>vi.unstubAllGlobals());
describe('fetch gate',()=>{
  it('holds at most 6 requests in flight per origin and serves the queue in order',async()=>{
    const s=stub(),g=new Gate(),rs=reads(A,8,{gate:g});await tick();
    expect(s.urls.length).toBe(6);s.ok(0);await tick();
    expect(s.urls.length).toBe(7);expect(s.ranges[6]).toBe(page(6));
    s.ok(1);await tick();expect(s.ranges[7]).toBe(page(7));
    for(let i=2;i<8;i++)s.ok(i);await Promise.all(rs);
  });
  it('2 origins run 6 each',async()=>{
    const s=stub(),g=new Gate();reads(A,7,{gate:g});reads(B,7,{gate:g});await tick();
    expect(s.urls.length).toBe(12);expect(s.urls.filter(u=>u.startsWith('https://a.test')).length).toBe(6);
  });
  it('an aborted waiter leaves the queue and rejects as an abort',async()=>{
    const s=stub(),g=new Gate(),ctl=new AbortController();
    reads(A,6,{gate:g});await tick();
    const w7=open(A,{gate:g}).read(6*P,6*P+10,ctl.signal).catch(e=>e),w8=open(A,{gate:g}).read(7*P,7*P+10).catch(e=>e);
    await tick();expect(s.urls.length).toBe(6);ctl.abort();
    expect((await w7).name).toBe('AbortError');
    s.ok(0);await tick();expect(s.urls.length).toBe(7);expect(s.ranges[6]).toBe(page(7));
    for(let i=1;i<7;i++)s.ok(i);await w8;
  });
  it('2 reads of one page on one reader take 1 slot',async()=>{
    const s=stub(),g=new Gate(),taken:string[]=[],spy:FetchGate={take:(o,sg)=>{taken.push(o);return g.take(o,sg);}};
    const r=open(A,{gate:spy}),p=[r.read(0,10),r.read(5,20)];await tick();
    expect(s.urls.length).toBe(1);expect(taken).toEqual(['https://a.test']);s.ok(0);await Promise.all(p);
  });
  it('the slot frees after the body is read or fails',async()=>{
    const s=stub(),g=new Gate(),rs=reads(A,7,{gate:g});await tick();
    expect(s.urls.length).toBe(6);s.no(0);await tick();
    expect(s.urls.length).toBe(7);expect((await rs[0]).code).toBe('http');
    for(let i=1;i<7;i++)s.ok(i);await Promise.all(rs);
  });
  it('an open without a gate takes no slot',async()=>{
    const s=stub(),rs=reads(A,8);await tick();expect(s.urls.length).toBe(8);for(let i=0;i<8;i++)s.ok(i);await Promise.all(rs);
  });
  it('a File or text input with a gate makes no request and takes no slot',async()=>{
    const s=stub(),g=new Gate(1),rel=await g.take('https://a.test');
    expect((await open(new File(['abc'],'a.bed'),{gate:g}).read(0,3)).length).toBe(3);
    expect((await open(new TextEncoder().encode('abc'),{gate:g}).read(0,3)).length).toBe(3);
    expect(s.urls.length).toBe(0);rel();
  });
  it('Gate frees a slot once when its release runs twice',async()=>{const g=new Gate(1),r=await g.take('o');r();r();await g.take('o');let n=0;void g.take('o').then(()=>n++);await Promise.resolve();expect(n).toBe(0);});
});
