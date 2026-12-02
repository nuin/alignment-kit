// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {byteSource} from '../src/genome/source';
import {loadCohort} from '../src/genome/load';
import {workerSources} from '../src/genome/worker-client';
const text=(b:Uint8Array)=>new TextDecoder().decode(b);
const seen:{url:string;h:string|null}[]=[],reds:(string|undefined)[]=[];
const stub=()=>{seen.length=0;reds.length=0;vi.stubGlobal('fetch',vi.fn(async(u:string,init:RequestInit)=>{reds.push(init?.redirect);seen.push({url:String(u),h:new Headers(init?.headers).get('x-a')});return new Response('chr1\t0\t10\tx\t5\n');}));};
const init={headers:{'x-a':'1'}};
afterEach(()=>{vi.unstubAllGlobals();});
it('rejects a protocol-relative string and never fetches it',async()=>{
  stub();expect(()=>byteSource('//other.test/x',init)).toThrow(/Protocol-relative/);
  await expect(loadCohort({coverage:'//other.test/x'})).rejects.toThrow(/Protocol-relative/);expect(seen).toEqual([]);
});
it('sends fetchInit to the page origin only',async()=>{
  stub();await byteSource('/a.bed',init).all();await byteSource({url:'./b.bed'},init).all();
  expect(seen.map(s=>s.h)).toEqual(['1','1']);expect(seen[0].url).toBe(new URL('/a.bed',document.baseURI).href);
  stub();await byteSource('https://other.test/x',init).all();await byteSource({url:'//other.test/y'},init).all();
  expect(seen.map(s=>[s.url,s.h])).toEqual([['https://other.test/x',null],['http://other.test/y',null]]);
});
it('sends fetchInit to an allowed origin',async()=>{
  stub();const t={allow:['https://ok.test']};
  await byteSource('https://ok.test/x',init,t).all();await byteSource('https://ok.test:8443/x',init,t).all();await byteSource('https://sub.ok.test/x',init,t).all();
  expect(seen.map(s=>s.h)).toEqual(['1',null,null]);
});
it('never fetches {text}, even when it looks like a URL',async()=>{
  stub();expect(text(await byteSource({text:'https://other.test/x'},init).all())).toBe('https://other.test/x');
  const c=await loadCohort({coverage:{text:'chrom\tstart\tend\tname\tS1\nchr1\t0\t10\tx\t5\n'}});
  expect(c.samples).toEqual(['S1']);expect(seen).toEqual([]);
});
it('resolves {url} for the worker and passes allowOrigins and the page origin',()=>{
  const s=workerSources({coverage:{url:'./c.tsv'},genes:'//h/g.gtf',allowOrigins:['https://ok.test'],fetchInit:{headers:{a:'b'}}}) as any;
  expect(s.coverage).toEqual({url:new URL('./c.tsv',document.baseURI).href});expect(s.genes).toBe('//h/g.gtf');
  expect(s.allowOrigins).toEqual(['https://ok.test']);expect(s.pageOrigin).toBe(location.origin);
});
it('does not send fetchInit with a cross-origin URL loaded through the cohort path',async()=>{
  stub();await loadCohort({coverage:{url:'https://other.test/c.tsv'},fetchInit:init}).catch(()=>{});
  expect(seen[0]).toEqual({url:'https://other.test/c.tsv',h:null});
  stub();await loadCohort({coverage:{url:'https://ok.test/c.tsv'},fetchInit:init,allowOrigins:['https://ok.test']}).catch(()=>{});
  expect(seen[0].h).toBe('1');
});
it('refuses redirects when fetchInit is attached and keeps the default without it',async()=>{
  stub();await byteSource('/a.bed',{...init,redirect:'follow'}).all();await byteSource('https://other.test/x',init).all();await byteSource('/b.bed').all();
  expect(reds).toEqual(['error',undefined,undefined]);
});
