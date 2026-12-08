// @vitest-environment node
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {bgzf} from '../src/browser-cli/bgzf-write';
import {CMDS,run} from '../src/browser-cli/main';
const BG=bgzf(new TextEncoder().encode('hello\n'.repeat(100))),CORS={'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Content-Range, Content-Length','Access-Control-Allow-Headers':'Range, Authorization'};
let dir='';const io=()=>{const o:string[]=[],e:string[]=[];return {o,e,io:{out:(s:string)=>{o.push(s);},err:(s:string)=>{e.push(s);},cwd:dir}};};
const CTL=/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
const serve=(log:http.IncomingHttpHeaders[],extra?:(q:http.IncomingMessage,s:http.ServerResponse)=>boolean)=>http.createServer((q,s)=>{
  if(extra?.(q,s))return;log.push(q.headers);
  if(q.method==='OPTIONS'){s.writeHead(204,CORS);s.end();return;}
  if(q.url!.endsWith('.tbi')||q.url!.endsWith('.bed.gz')){s.writeHead(206,{...CORS,'Content-Range':`bytes 0-${BG.length-1}/${BG.length}`,'Content-Length':BG.length});s.end(BG);return;}
  if(q.url==='/cfg.json'){const b=JSON.stringify({tracks:[`${(s.req.socket as unknown as {server:{other:string}}).server.other}/t.bed.gz`]});s.writeHead(200,{'Content-Length':Buffer.byteLength(b)});s.end(b);return;}
  s.writeHead(404);s.end();
});
const listen=async(s:http.Server)=>{await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;};
describe('check sends -H headers only to the origins the user named',()=>{
  const la:http.IncomingHttpHeaders[]=[],lb:http.IncomingHttpHeaders[]=[];let a:http.Server,b:http.Server,A='',B='';
  beforeAll(async()=>{a=serve(la);b=serve(lb);A=await listen(a);B=await listen(b);(a as unknown as {other:string}).other=B;});
  afterAll(()=>{a.closeAllConnections();b.closeAllConnections();a.close();b.close();});
  it('a --config URL on server A listing a URL on server B: B never gets the header and the report names B',async()=>{
    la.length=0;lb.length=0;const t=io();await run(['check','-H','Authorization: Bearer secret','--config',`${A}/cfg.json`],t.io);
    expect(la.length).toBeGreaterThan(0);expect(la.some(h=>h.authorization==='Bearer secret')).toBe(true);
    expect(lb.length).toBeGreaterThan(0);expect(lb.some(h=>h.authorization!==undefined)).toBe(false);
    const out=t.o.join('');expect(out).toContain('warn');expect(out).toContain(B);expect(out).toContain(`genome-browser check -H "Authorization: Bearer <token>" '${B}/t.bed.gz'`);expect(out).not.toContain('secret');
  });
  it('a positional URL is named, so its server gets the header and no warn row is added',async()=>{
    la.length=0;const t=io();expect(await run(['check','-H','Authorization: Bearer secret',`${A}/t.bed.gz`],t.io)).toBe(0);
    expect(la.every(h=>h.authorization==='Bearer secret'||h.authorization===undefined)).toBe(true);expect(la.some(h=>h.authorization==='Bearer secret')).toBe(true);expect(t.o.join('')).not.toContain('warn');
  });
  it('--base names its origin',async()=>{
    lb.length=0;const f=join(dir,'c.json');writeFileSync(f,JSON.stringify({tracks:['t.bed.gz']}));
    const t=io();await run(['check','-H','Authorization: Bearer secret','--config',f,'--base',`${B}/`],t.io);expect(lb.some(h=>h.authorization==='Bearer secret')).toBe(true);expect(t.o.join('')).not.toContain('warn  ');
  });
});
describe('control characters never reach the terminal',()=>{
  it('run() escapes C0 and C1 characters in out and err, keeps tab and newline',async()=>{
    CMDS.zz=async(_a,x)=>{x.out('a\u001b[31mb\r\u007f\u009bc\td\n');x.err('e\u001bf\n');return 0;};
    try{const t=io();await run(['zz'],t.io);expect(t.o.join('')).toBe('a\\u001b[31mb\\u000d\\u007f\\u009bc\td\n');expect(t.e.join('')).toBe('e\\u001bf\n');}finally{delete CMDS.zz;}
  });
  it('check: a Location header with C1 and escape bytes comes out clean',async()=>{
    const s=http.createServer((q,r)=>{r.writeHead(302,{Location:Buffer.from('/a\u009b[31mb','latin1').toString('latin1')});r.end();});const u=await listen(s);
    try{const t=io();await run(['check',`${u}/x.bed.gz`],t.io);const all=t.o.join('')+t.e.join('');expect(all).toContain('redirects to');expect(CTL.test(all.replace(/[\t\n]/g,''))).toBe(false);}finally{s.closeAllConnections();s.close();}
  });
  it('import: an escape in a config track id does not reach stderr',async()=>{
    writeFileSync(join(dir,'ctl.json'),JSON.stringify({tracks:[{trackId:'a\u001b[31mb',type:'HicTrack'},{trackId:'ok',uri:'https://h.org/a.bw'}]}));
    const t=io();expect(await run(['import','ctl.json'],t.io)).toBe(0);expect(t.e.join('')).not.toContain('\u001b');
  });
  it('prep: an escape in a file line does not reach stderr',async()=>{
    writeFileSync(join(dir,'a.bed'),'chr1\t\u001b[31mx\t5\tn\n');
    const t=io();expect(await run(['prep','-o','out','a.bed'],t.io)).toBe(1);expect(t.e.join('')).not.toContain('\u001b');expect(t.e.join('')).toContain('BED start');
  });
});
describe('import fetch',()=>{
  let s:http.Server,u='';
  beforeAll(async()=>{s=http.createServer((q,r)=>{if(q.url==='/redir.json'){r.writeHead(302,{Location:'http://127.0.0.1:1/xé.json'});r.end();}});u=await listen(s);});
  afterAll(()=>{s.closeAllConnections();s.close();});
  it('a 3xx stops with a message that names the Location',async()=>{
    const t=io();expect(await run(['import',`${u}/redir.json`],t.io)).toBe(1);const e=t.e.join('');expect(e).toContain('answers 302 and redirects to http://127.0.0.1:1/x');expect(e).toContain('\n  Pass the final URL of the config:\n  curl ');
  });
  it('a server that never answers ends in a timeout message',async()=>{
    const real=AbortSignal.timeout.bind(AbortSignal),sp=vi.spyOn(AbortSignal,'timeout').mockImplementation(()=>real(100)),h=http.createServer(()=>{}),hu=await listen(h);
    try{const t=io();expect(await run(['import',`${hu}/c.json`],t.io)).toBe(1);expect(sp).toHaveBeenCalledWith(30000);expect(t.e.join('')).toContain('no answer within 30 seconds');}finally{sp.mockRestore();h.closeAllConnections();h.close();}
  });
});
beforeAll(()=>{dir=mkdtempSync(join(tmpdir(),'gbsec-'));});afterAll(()=>{rmSync(dir,{recursive:true,force:true});});
