import {afterEach,describe,expect,it,vi} from 'vitest';
import {BrowserTrackError,isAbort} from '../src/formats/errors';
import {Lru} from '../src/formats/lru';
import {budget} from '../src/formats/limits';
import {open,PageCache,BlockCache} from '../src/formats/source';
const P=65536,CAP=64*1048576;
const data=(n:number)=>Uint8Array.from({length:n},(_,i)=>(i*7+(i>>8))&255);
function rangeHost(file:Uint8Array){
  return vi.fn(async(_u:unknown,init:RequestInit={})=>{
    const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init.headers).get('Range')||'');
    if(!m)return new Response(file as BodyInit,{status:200});
    const s=+m[1],e=Math.min(+m[2],file.length-1);
    if(s>=file.length)return new Response(null,{status:416});
    return new Response(file.slice(s,e+1) as BodyInit,{status:206,headers:{'Content-Range':`bytes ${s}-${e}/${file.length}`}});
  });
}
const rangeOf=(f:ReturnType<typeof vi.fn>,i=0)=>new Headers((f.mock.calls[i][1] as RequestInit).headers).get('Range');
afterEach(()=>vi.unstubAllGlobals());
describe('byte source',()=>{
  it('coalesces missing adjacent pages into one Range request',async()=>{
    const f=data(4*P),fx=rangeHost(f);vi.stubGlobal('fetch',fx);
    const r=open('https://h.test/a.bin');
    expect(await r.read(0,3*P)).toEqual(f.subarray(0,3*P));
    expect(fx).toHaveBeenCalledTimes(1);expect(rangeOf(fx)).toBe('bytes=0-196607');
  });
  it('shares an in-flight page',async()=>{
    const fx=rangeHost(data(P));vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin');
    const [a,b]=await Promise.all([r.read(10,20),r.read(10,20)]);
    expect(fx).toHaveBeenCalledTimes(1);expect(a).toEqual(b);expect(a.length).toBe(10);
  });
  it('serves cached pages without fetching',async()=>{
    const fx=rangeHost(data(2*P));vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin');
    await r.read(0,P);await r.read(5,100);expect(fx).toHaveBeenCalledTimes(1);
    await r.read(P-5,P+5);expect(fx).toHaveBeenCalledTimes(2);expect(rangeOf(fx,1)).toBe(`bytes=${P}-${2*P-1}`);
  });
  it('fetches only the missing run around cached pages',async()=>{
    const f=data(5*P),fx=rangeHost(f);vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin');
    await r.read(P,P+1);await r.read(3*P,3*P+1);
    expect(await r.read(0,5*P)).toEqual(f);
    expect(rangeOf(fx,2)).toBe(`bytes=0-${P-1}`);expect(rangeOf(fx,3)).toBe(`bytes=${2*P}-${3*P-1}`);expect(rangeOf(fx,4)).toBe(`bytes=${4*P}-${5*P-1}`);
  });
  it('aborts a read',async()=>{
    const sigs:AbortSignal[]=[];
    vi.stubGlobal('fetch',vi.fn((_u:unknown,init:RequestInit)=>new Promise((_,rej)=>{sigs.push(init.signal!);init.signal!.addEventListener('abort',()=>rej(new DOMException('x','AbortError')));})));
    const r=open('https://h.test/a.bin'),c1=new AbortController(),c2=new AbortController();
    const p1=r.read(0,10,c1.signal),p2=r.read(0,10,c2.signal);p1.catch(()=>{});p2.catch(()=>{});
    expect(sigs.length).toBe(1);c1.abort();
    const e=await p1.catch(x=>x);expect(isAbort(e)).toBe(true);expect(sigs[0].aborted).toBe(false);
    c2.abort();expect(isAbort(await p2.catch(x=>x))).toBe(true);expect(sigs[0].aborted).toBe(true);
    const done=new AbortController();done.abort();
    expect(isAbort(await r.read(0,5,done.signal).catch(x=>x))).toBe(true);
  });
  it('loads a 200 answer under the cap once',async()=>{
    const f=data(1000),fx=vi.fn(async()=>new Response(f as BodyInit,{status:200}));vi.stubGlobal('fetch',fx);
    const r=open('https://h.test/a.bin');
    expect(await r.read(0,10)).toEqual(f.subarray(0,10));
    expect(await r.read(300,310)).toEqual(f.subarray(300,310));
    expect(await r.read(900,1100)).toEqual(f.subarray(900));
    expect(await r.size()).toBe(1000);expect(fx).toHaveBeenCalledTimes(1);
  });
  it('rejects a 200 answer above the cap',async()=>{
    const cancel=vi.fn(async()=>{});
    vi.stubGlobal('fetch',vi.fn(async()=>({status:200,ok:true,type:'basic',headers:new Headers({'content-length':String(CAP+1)}),body:{cancel}})));
    const e=await open('https://h.test/a.bin').read(0,10).catch(x=>x);
    expect(e).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('no-range');expect(cancel).toHaveBeenCalled();
  });
  it('counts a 200 body without Content-Length and cancels past the cap',async()=>{
    const cancel=vi.fn();let sent=0;
    const body=new ReadableStream<Uint8Array>({pull(c){sent++;c.enqueue(new Uint8Array(CAP/4+1));},cancel});
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(body,{status:200})));
    const e=await open('https://h.test/a.bin').read(0,10).catch(x=>x);
    expect(e.code).toBe('no-range');expect(cancel).toHaveBeenCalled();expect(sent).toBeLessThanOrEqual(6);
  });
  it('accepts a 200 body without Content-Length under the cap',async()=>{
    const f=data(500);
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ReadableStream({start(c){c.enqueue(f.subarray(0,200));c.enqueue(f.subarray(200));c.close();}}),{status:200})));
    expect(await open('https://h.test/a.bin').read(0,500)).toEqual(f);
  });
  it('maps fetch failures',async()=>{
    const code=async(res:()=>unknown)=>{vi.stubGlobal('fetch',vi.fn(async()=>{const v=res();if(v instanceof Error)throw v;return v;}));return (await open('https://h.test/'+Math.random()).read(0,5).catch(x=>x)) as BrowserTrackError;};
    const c=await code(()=>new TypeError('Failed to fetch'));expect(c.code).toBe('cors');
    expect(c.fix).toContain('Access-Control-Allow-Origin');expect(c.fix).toContain('Access-Control-Allow-Headers: Range');expect(c.fix).toContain('Access-Control-Expose-Headers: Content-Range, Content-Length');
    expect((await code(()=>({type:'opaqueredirect',status:0,ok:false,headers:new Headers()}))).code).toBe('redirect');
    expect((await code(()=>({type:'basic',status:302,ok:false,headers:new Headers()}))).code).toBe('redirect');
    const h=await code(()=>new Response('no',{status:404}));expect(h.code).toBe('http');expect(h.message).toContain('404');expect(h.fix).toMatch(/^Check that the URL is public and that its signature has not expired\. This must print 206:\ncurl -s -o \/dev\/null -w '%\{http_code\}\\n' -r 0-99 'https:\/\/h\.test\/0\.\d+'$/);
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:416})));
    const r=open('https://h.test/empty');expect(await r.size()).toBe(0);expect((await r.read(0,5)).length).toBe(0);
  });
  it('sends redirect manual on every fetch',async()=>{
    const fx=rangeHost(data(3*P));vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin',{policy:{fetchInit:{redirect:'follow'}}});
    await r.read(0,5);await r.read(2*P,2*P+5);
    for(const c of fx.mock.calls)expect((c[1] as RequestInit).redirect).toBe('manual');
  });
  it('sends fetchInit only to the page origin and allowOrigins',async()=>{
    const fx=rangeHost(data(10));vi.stubGlobal('fetch',fx);
    const policy={fetchInit:{credentials:'include' as const,headers:{'X-K':'1'}},allowOrigins:['https://ok.test'],pageOrigin:'https://page.test'};
    for(const u of ['https://page.test/a','https://ok.test/a','https://evil.test/a'])await open(u,{policy}).read(0,5);
    const cr=(i:number)=>(fx.mock.calls[i][1] as RequestInit).credentials;const xk=(i:number)=>new Headers((fx.mock.calls[i][1] as RequestInit).headers).get('X-K');
    expect([cr(0),cr(1),cr(2)]).toEqual(['include','include',undefined]);expect([xk(0),xk(1),xk(2)]).toEqual(['1','1',null]);
  });
  it('evicts least recently used pages past the byte limit',async()=>{
    const fx=rangeHost(data(4*P));vi.stubGlobal('fetch',fx);const pages=new PageCache(2*P);const r=open('https://h.test/a.bin',{pages});
    await r.read(0,1);await r.read(P,P+1);await r.read(0,1);await r.read(2*P,2*P+1);
    expect(fx).toHaveBeenCalledTimes(3);expect(pages.bytes).toBe(2*P);
    await r.read(0,1);expect(fx).toHaveBeenCalledTimes(3);await r.read(P,P+1);expect(fx).toHaveBeenCalledTimes(4);
  });
  it('learns the size from a short page',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(data(70) as BodyInit,{status:206})));
    expect(await open('https://h.test/n').size()).toBe(70);
  });
  it('reads Blob, ArrayBuffer and Uint8Array inputs',async()=>{
    const f=data(300);
    for(const inp of [new Blob([f as BlobPart]),f.buffer.slice(0) as ArrayBuffer,f]){
      const r=open(inp);expect(await r.size()).toBe(300);
      expect(await r.read(10,20)).toEqual(f.subarray(10,20));expect(await r.read(290,400)).toEqual(f.subarray(290));expect((await r.read(400,500)).length).toBe(0);
      const c=new AbortController();c.abort();expect(isAbort(await r.read(0,5,c.signal).catch(x=>x))).toBe(true);
    }
    expect(open(new Uint8Array(1)).key).not.toBe(open(new Uint8Array(1)).key);
  });
  it('readers with different fetchInit on one shared PageCache do not share pages',async()=>{
    const fx=rangeHost(data(2*P));vi.stubGlobal('fetch',fx);const pages=new PageCache(),u='https://page.test/a.bin';
    const cred={fetchInit:{credentials:'include' as const},pageOrigin:'https://page.test'};
    const a=open(u,{pages,policy:cred}),b=open(u,{pages}),c=open(u,{pages,policy:cred});
    await a.read(0,10);await b.read(0,10);expect(fx).toHaveBeenCalledTimes(2);
    await c.read(0,10);expect(fx).toHaveBeenCalledTimes(2);
    expect(b.key).toBe(u);expect(a.key).not.toBe(u);expect(c.key).toBe(a.key);expect(open('https://other.test/a.bin',{policy:cred}).key).toBe('https://other.test/a.bin');
  });
  it('opens URL objects',async()=>{
    const fx=rangeHost(data(10));vi.stubGlobal('fetch',fx);const r=open(new URL('https://h.test/a.bin?sig=1'));
    expect(r.key).toBe('https://h.test/a.bin?sig=1');await r.read(0,3);expect(fx.mock.calls[0][0]).toBe('https://h.test/a.bin?sig=1');
  });
});
describe('hostile and broken hosts',()=>{
  it('rejects a 206 whose Content-Range starts at the wrong offset',async()=>{
    const f=data(3*P);vi.stubGlobal('fetch',vi.fn(async()=>new Response(f.slice(P,2*P) as BodyInit,{status:206,headers:{'Content-Range':`bytes ${P}-${2*P-1}/${3*P}`}})));
    const r=open('https://h.test/a.bin'),e=await r.read(0,10).catch(x=>x);
    expect(e).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('no-range');
  });
  it('rejects a 206 body larger than the requested range',async()=>{
    const cancel=vi.fn();
    vi.stubGlobal('fetch',vi.fn(async()=>({status:206,ok:true,type:'basic',headers:new Headers({'content-length':String(3*P)}),body:{cancel}})));
    const a=await open('https://h.test/a.bin').read(0,10).catch(x=>x);expect(a.code).toBe('no-range');expect(cancel).toHaveBeenCalled();
    const c2=vi.fn();let sent=0;
    const body=new ReadableStream<Uint8Array>({pull(c){sent++;c.enqueue(new Uint8Array(P));},cancel:c2});
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(body,{status:206})));
    const b=await open('https://h.test/b.bin').read(0,10).catch(x=>x);expect(b.code).toBe('no-range');expect(c2).toHaveBeenCalled();expect(sent).toBeLessThanOrEqual(3);
  });
  it('rejects a read above the per-query cap before fetching',async()=>{
    const fx=rangeHost(data(100));vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin');
    const e=await r.read(0,2**40).catch(x=>x);expect(e).toBeInstanceOf(BrowserTrackError);expect(e.code).toBe('too-large');expect(fx).not.toHaveBeenCalled();
  });
  it('clamps a long read on an unknown-size source to the file length',async()=>{
    const f=data(100),fx=rangeHost(f);vi.stubGlobal('fetch',fx);const r=open('https://h.test/a.bin');
    const out=await r.read(0,200*1048576);
    expect(out).toEqual(f);expect(out.buffer.byteLength).toBe(100);expect(fx).toHaveBeenCalledTimes(1);
  });
  it('does not let cached pages share one buffer',async()=>{
    const pages=new PageCache(),fx=rangeHost(data(3*P));vi.stubGlobal('fetch',fx);
    await open('https://h.test/a.bin',{pages}).read(0,3*P);
    const bs=[0,1,2].map(i=>pages.get('https://h.test/a.bin\0'+i)!.buffer);
    expect(new Set(bs).size).toBe(3);for(const b of bs)expect(b.byteLength).toBe(P);
  });
  it('keeps the first full 200 body when two runs both get a 200',async()=>{
    const A=data(3*P),B=A.map(v=>v^255);let n=0;
    vi.stubGlobal('fetch',vi.fn(async()=>new Response((n++?B:A) as BodyInit,{status:200})));
    const r=open('https://h.test/a.bin');
    const [x,y]=await Promise.all([r.read(0,1),r.read(2*P,2*P+1)]);
    expect(x[0]).toBe(A[0]);expect(y[0]).toBe(A[2*P]);
  });
});
describe('caches and limits',()=>{
  it('Lru drops oversize values and tracks bytes',()=>{
    const l=new Lru<Uint8Array>(10,v=>v.length);l.set('a',new Uint8Array(6));l.set('b',new Uint8Array(6));
    expect(l.get('a')).toBeUndefined();expect(l.bytes).toBe(6);l.set('c',new Uint8Array(11));expect(l.get('c')).toBeUndefined();
    l.set('b',new Uint8Array(3));expect(l.bytes).toBe(3);l.delete('b');l.delete('zz');expect(l.bytes).toBe(0);
    expect(new BlockCache().max).toBe(32*1048576);expect(new PageCache().max).toBe(64*1048576);
  });
  it('budget gives fresh caps',()=>{
    const b=budget();expect(b).toEqual({bytes:256*1048576,records:1_000_000,truncated:false});b.bytes=0;expect(budget().bytes).toBe(256*1048576);
  });
});
