// @vitest-environment node
import {readFileSync,chmodSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {hicFile} from './hic-fixture';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateRawSync,gzipSync} from 'node:zlib';
import https from 'node:https';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {bgzf} from '../src/browser-cli/bgzf-write';
import {OPTS,check,checkUrl,headText,type CheckResult} from '../src/browser-cli/check';
import {run} from '../src/browser-cli/main';
const BG=bgzf(new TextEncoder().encode('hello\n'.repeat(100))),TXT=new TextEncoder().encode('chr1\t1\t2\n'),GZ=gzipSync(TXT),MB70=70e6;
const IDX=new TextEncoder().encode('#gb-names\t1\t1\t3\nchr\n'),FAI=new TextEncoder().encode('chr1\t10\t6\t60\t61\n'),BAI=Uint8Array.of(66,65,73,1,0,0,0,0),HTML=new TextEncoder().encode('<!doctype html><html><body>app</body></html>');
const ixb=(x:string)=>/\.idx$/.test(x)?IDX:/\.fai$/.test(x)?FAI:/\.bai$/.test(x)?BAI:BG;
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Content-Range, Content-Length'};
type Fn=(q:http.IncomingMessage,s:http.ServerResponse)=>void;
interface O{range?:boolean;cors?:Record<string,string>;h?:Record<string,string>;total?:number;pre?:number;status?:number;whole?:number}
const R=new Map<string,Fn>(),LOG:{m:string;url:string;h:http.IncomingHttpHeaders}[]=[];
const file=(b:Uint8Array,o:O={}):Fn=>(q,s)=>{
  LOG.push({m:q.method!,url:q.url!,h:q.headers});
  if(q.method==='OPTIONS'){s.writeHead(o.pre??204,o.pre?{}:{...CORS,'Access-Control-Allow-Headers':'Range, Authorization'});s.end();return;}
  const h={...(o.cors??CORS),...o.h};
  if(o.whole){s.writeHead(200,{...h,'Content-Length':o.whole});s.write(Buffer.alloc(100000));return;}
  if(o.status){s.writeHead(o.status,h);s.end();return;}
  if(o.range===false||!q.headers.range){s.writeHead(200,{...h,'Content-Length':b.length});s.end(b);return;}
  s.writeHead(206,{...h,'Content-Range':`bytes 0-${b.length-1}/${o.total??b.length}`,'Content-Length':b.length});s.end(b);
};
const add=(p:string,b:Uint8Array,o:O={},idx:string[]=[])=>{R.set(p,file(b,o));for(const x of idx)R.set(p+x,file(ixb(x),o));};
let srv:http.Server,port=0,base='',dir='';
const row=(r:CheckResult,n:string)=>r.checks.find(c=>c.name===n)!,U=(p:string)=>base+p,one=(p:string,h:Record<string,string>={},origin='https://example.com')=>checkUrl(U(p),{origin,headers:h});
const io=()=>{const o:string[]=[],e:string[]=[];return {o,e,io:{out:(s:string)=>{o.push(s);},err:(s:string)=>{e.push(s);},cwd:dir}};};
beforeAll(async()=>{
  dir=mkdtempSync(join(tmpdir(),'gbcheck-'));
  srv=http.createServer((q,s)=>{const f=R.get(q.url!.replace(/\?.*$/,''));if(f)f(q,s);else{s.writeHead(404);s.end();}});
  await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));port=(srv.address() as AddressInfo).port;base=`http://127.0.0.1:${port}`;
  add('/good.bed.gz',BG,{},['.tbi']);add('/whole.bed.gz',BG,{range:false},['.tbi']);add('/bigwhole.bed.gz',BG,{whole:MB70},['.tbi']);
  R.set('/r.bed.gz',(q,s)=>{s.writeHead(302,{Location:'/elsewhere.bed.gz'});s.end();});
  add('/noorigin.bed.gz',BG,{cors:{'Access-Control-Expose-Headers':'Content-Range'}},['.tbi']);
  add('/other.bed.gz',BG,{cors:{'Access-Control-Allow-Origin':'https://other.org','Access-Control-Expose-Headers':'Content-Range'}},['.tbi']);
  add('/noexpose.bed.gz',BG,{cors:{'Access-Control-Allow-Origin':'*'}},['.tbi']);
  add('/star.bed.gz',BG,{cors:{'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'*'}},['.tbi']);
  add('/enc.bed.gz',BG,{h:{'Content-Encoding':'gzip'}},['.tbi']);
  add('/pgz.bed.gz',GZ,{},['.tbi']);add('/pgzbig.bed.gz',GZ,{total:MB70},['.tbi']);add('/n.bam',GZ,{},['.bai']);
  add('/pre.bed.gz',BG,{pre:403},['.tbi']);
  add('/hidx.bed.gz',BG);for(const x of ['.tbi','.csi'])R.set('/hidx.bed.gz'+x,file(BG,{cors:{'Access-Control-Allow-Origin':'*'}}));
  add('/noidx.bed.gz',BG);add('/f403.bed.gz',BG,{},[]);for(const x of ['.tbi','.csi'])R.set('/f403.bed.gz'+x,file(BG,{status:403}));add('/noidxbig.bed.gz',BG,{total:MB70});
  add('/g.fa',TXT);add('/names.tsv.bgz',BG);add('/p.bed',TXT);add('/tiny.bed.gz',new Uint8Array(1000).fill(1),{},[]);
  add('/thing.xyz',TXT);add('/a.bw',Uint8Array.of(0x26,0xfc,0x8f,0x88,0,0,0,0));add('/a.bb',Uint8Array.of(0xeb,0xf2,0x89,0x87,0,0));add('/a.2bit',Uint8Array.of(0x43,0x27,0x41,0x1a,0,0));
  add('/bad.bw',TXT);
  add('/h/genome.fa',TXT,{},['.fai']);add('/h/sizes.txt',TXT);add('/h/aliases.txt',TXT);add('/h/cyto.txt',TXT);add('/h/names.tsv.bgz',BG,{},['.idx']);add('/h/t.bed.gz',BG,{},['.tbi']);
  R.set('/h/browser.json',file(new TextEncoder().encode(JSON.stringify({assembly:{sequence:'genome.fa',chromSizes:'sizes.txt',aliases:'aliases.txt',cytobands:'cyto.txt'},names:'names.tsv.bgz',tracks:['t.bed.gz']})),{}));
  add('/h/tracks.tsv',TXT);R.set('/h/meta.json',file(new TextEncoder().encode(JSON.stringify({trackMeta:'tracks.tsv',tracks:['s1.bw']})),{}));
  add('/h/s1.bw',Uint8Array.of(0x26,0xfc,0x8f,0x88,0,0,0,0));add('/h/s2.bw',Uint8Array.of(0x26,0xfc,0x8f,0x88,0,0,0,0));
  R.set('/h/multi.json',file(new TextEncoder().encode(JSON.stringify({tracks:[{sources:[{url:'s1.bw'},{url:'s2.bw'}]}]})),{}));
  add('/err500.bed.gz',BG,{status:500});
  R.set('/off.bed.gz',(q,s)=>{s.writeHead(206,{...CORS,'Content-Range':'bytes 10-19/100','Content-Length':10});s.end(Buffer.alloc(10));});
  R.set('/chunk.bed.gz',(q,s)=>{s.writeHead(200,CORS);s.write(Buffer.alloc(100000));});
  R.set('/chunksmall.bed.gz',(q,s)=>{s.writeHead(200,CORS);s.write(BG.subarray(0,10));setTimeout(()=>s.end(BG.subarray(10)),20);});
  R.set('/cut.bed.gz',(q,s)=>{s.writeHead(200,{...CORS,'Content-Length':1000});s.write(Buffer.alloc(100));setTimeout(()=>s.destroy(),20);});
  add('/gz.fa.gz',BG,{},['.fai']);
  add('/h/g2.fa',TXT);add('/h/g2.custom.fai',FAI);add('/h/g2.gzi',TXT);add('/h/n2.tsv.bgz',BG);add('/h/n2.custom.idx',IDX);add('/h/t2.bed.gz',BG);add('/h/t2.custom.tbi',BG);add('/h/x.dat',TXT,{},['.bai']);add('/h/miss.bed.gz',BG);
  R.set('/h/forms.json',file(new TextEncoder().encode(JSON.stringify({assembly:{sequence:{url:'g2.fa',index:'g2.custom.fai',gzi:'g2.gzi'}},names:{url:'n2.tsv.bgz',index:'n2.custom.idx'},tracks:[{url:'t2.bed.gz',index:'t2.custom.tbi'},{url:'x.dat',format:'bam'},{url:'miss.bed.gz',index:'miss.custom.tbi'}]})),{}));
  add('/sg/m.bed.gz',BG);for(const x of ['.tbi','.csi','.idx'])R.set('/sg/m.bed.gz'+x,file(BG,{status:403}));add('/sg/names.tsv.bgz',BG);R.set('/sg/names.tsv.bgz.idx',file(BG,{status:403}));
  add('/big.bed',TXT,{total:MB70});add('/sv.bedpe.gz',BG,{},['.tbi']);add('/big.bedpe',TXT,{total:MB70});add('/nb.bam',BG);add('/ok.bam',BG,{},['.bai']);add('/nc.bed.gz',BG,{cors:{}},['.tbi']);
  R.set('/pre2.bed.gz',(q,s)=>{if(q.method==='OPTIONS'){s.writeHead(204,{'Access-Control-Allow-Headers':'Range, Authorization'});s.end();return;}file(BG,{})(q,s);});
  add('/h/abs.json',new TextEncoder().encode(JSON.stringify({tracks:[`${base}/good.bed.gz`,`${base}/a.bw`]})));
});
afterAll(async()=>{srv.closeAllConnections();await new Promise(r=>srv.close(r));rmSync(dir,{recursive:true,force:true});});
describe('check',()=>{
  it('passes a good host',async()=>{
    const r=await one('/good.bed.gz');expect(r.checks.map(c=>c.name)).toEqual(['ranges','origin','expose','encoding','format','preflight','index']);
    expect(r.checks.map(c=>c.status)).toEqual(Array(7).fill('ok'));
    const t=io();expect(await check([U('/good.bed.gz')],t.io)).toBe(0);expect(t.o.join('')).toContain('ok   ');
  });
  it('200 under 64 MiB warns, above 64 MiB fails',async()=>{
    let r=await one('/whole.bed.gz');expect(row(r,'ranges').status).toBe('warn');expect(row(r,'ranges').fix).toContain('curl');
    r=await one('/bigwhole.bed.gz');expect(row(r,'ranges').status).toBe('fail');expect(r.checks).toHaveLength(1);
  });
  it('302 fails and shows Location; 404 fails',async()=>{
    let r=await one('/r.bed.gz');expect(row(r,'ranges').status).toBe('fail');expect(row(r,'ranges').detail).toContain('/elsewhere.bed.gz');expect(row(r,'ranges').fix).toContain('curl');
    r=await one('/nope.bed.gz');expect(row(r,'ranges').status).toBe('fail');expect(row(r,'ranges').detail).toContain('404');
  });
  it('a refused connection fails with the error code and no CORS text',async()=>{
    const s=http.createServer();await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));const p=(s.address() as AddressInfo).port;await new Promise(r=>s.close(r));
    const r=await checkUrl(`http://127.0.0.1:${p}/x.bed.gz`,{origin:'https://example.com',headers:{}}),c=row(r,'ranges');
    expect(c.status).toBe('fail');expect(c.detail).toContain('ECONNREFUSED');expect(c.fix).not.toMatch(/Access-Control/);expect(r.checks).toHaveLength(1);
  });
  it('a missing or other allow-origin fails and the fix names --origin',async()=>{
    let c=row(await one('/noorigin.bed.gz'),'origin');expect(c.status).toBe('fail');expect(c.fix).toContain('--origin <page origin>');
    c=row(await one('/other.bed.gz'),'origin');expect(c.status).toBe('fail');expect(c.detail).toContain('https://other.org');
    expect(row(await one('/other.bed.gz',{},'https://other.org'),'origin').status).toBe('ok');
  });
  it('a missing expose header fails; * warns when -H sends credentials',async()=>{
    expect(row(await one('/noexpose.bed.gz'),'expose').status).toBe('fail');
    expect(row(await one('/star.bed.gz',{Authorization:'Bearer x'}),'expose').status).toBe('warn');expect(row(await one('/star.bed.gz'),'expose').status).toBe('ok');
  });
  it('Content-Encoding gzip fails',async()=>{const c=row(await one('/enc.bed.gz'),'encoding');expect(c.status).toBe('fail');expect(c.detail).toContain('gzip');});
  it('plain gzip warns up to 64 MiB and fails above; a BAM that is not BGZF fails',async()=>{
    let c=row(await one('/pgz.bed.gz'),'format');expect(c.status).toBe('warn');expect(c.fix).toContain('genome-browser prep');
    expect(row(await one('/pgzbig.bed.gz'),'format').status).toBe('fail');
    expect(row(await one('/n.bam'),'format').status).toBe('fail');
  });
  it('a refused preflight warns without -H and fails with -H',async()=>{
    expect(row(await one('/pre.bed.gz'),'preflight').status).toBe('warn');
    const c=row(await one('/pre.bed.gz',{Authorization:'x'}),'preflight');expect(c.status).toBe('fail');expect(c.fix).toContain('Access-Control-Allow-Headers: range, authorization');
  });
  it('a missing index warns up to 64 MiB and fails above, with the tabix command',async()=>{
    let c=row(await one('/noidx.bed.gz'),'index');expect(c.status).toBe('warn');
    c=row(await one('/noidxbig.bed.gz'),'index');expect(c.status).toBe('fail');expect(c.fix).toContain('tabix -p bed');
  });
  it('an index that exists but hides Content-Range gives the header fix, not the tabix command',async()=>{
    let c=row(await one('/hidx.bed.gz'),'index');expect(c.status).toBe('warn');expect(c.detail).toContain('Access-Control-Expose-Headers does not list Content-Range');
    expect(c.fix).toContain('Access-Control-Expose-Headers: Content-Range, Content-Length');expect(c.fix).not.toContain('tabix');
    c=row(await one('/noidx.bed.gz'),'index');expect(c.fix).toContain('tabix -p bed');
  });
  it('403 on both index candidates keeps the tabix fix',async()=>{
    const c=row(await one('/f403.bed.gz'),'index');expect(c.detail).toContain('403');expect(c.fix).toContain('tabix -p bed');expect(c.fix).not.toContain('curl');
  });
  it('a missing .fai and a names file without .idx fail',async()=>{
    let c=row(await one('/g.fa'),'index');expect(c.status).toBe('fail');expect(c.fix).toContain('samtools faidx');
    c=row(await one('/names.tsv.bgz'),'index');expect(c.status).toBe('fail');expect(c.detail).toContain('names.tsv.bgz.idx');expect(c.fix).toContain('genome-browser prep');
  });
  it('a plain .bed has no index to find',async()=>{const r=await one('/p.bed');expect(row(r,'format').status).toBe('ok');expect(row(r,'index').status).toBe('ok');expect(row(r,'index').detail).toContain('no index');});
  it('a file smaller than the range passes',async()=>{const c=row(await one('/tiny.bed.gz'),'ranges');expect(c.status).toBe('ok');expect(c.detail).toContain('0-999/1000');});
  it('format is ok for BGZF, bbi, 2bit and plain text',async()=>{
    for(const p of ['/good.bed.gz','/a.bw','/a.bb','/a.2bit','/p.bed'])expect(row(await one(p),'format').status,p).toBe('ok');
    expect(row(await one('/bad.bw'),'format').status).toBe('fail');
  });
  it('an unknown format warns and skips the index check',async()=>{const r=await one('/thing.xyz');expect(row(r,'format').status).toBe('warn');expect(row(r,'format').fix).toContain('"format"');expect(r.checks.some(c=>c.name==='index')).toBe(false);});
  it('sends Origin and -H headers and Accept-Encoding, follows no redirect, and never prints header values',async()=>{
    LOG.length=0;const t=io();const code=await check(['--origin','https://page.example','-H','Authorization: Bearer s3cret',U('/r.bed.gz'),U('/good.bed.gz')],t.io);
    const g=LOG.find(l=>l.url==='/good.bed.gz'&&l.m==='GET')!;expect(g.h.origin).toBe('https://page.example');expect(g.h.authorization).toBe('Bearer s3cret');expect(g.h['accept-encoding']).toBe('gzip, deflate, br');expect(g.h.range).toBe('bytes=0-65535');
    expect(LOG.some(l=>l.url==='/elsewhere.bed.gz')).toBe(false);expect(code).toBe(1);expect(t.o.join('')+t.e.join('')).not.toContain('s3cret');
  });
  it('checks the embedded Hi-C signature without guessing a companion index',async()=>{
    const path=join(dir,'contacts.hic');
    for(const version of [8,9,7]){
      writeFileSync(path,hicFile(version));
      const r=await checkUrl(path,{origin:'https://example.com',headers:{}});
      expect(row(r,'index')).toMatchObject({status:'ok',detail:'no index file needed'});
      expect(r.checks[0].status).toBe(version===7?'fail':'ok');
    }
  });
  it('checks a local path for format and index only',async()=>{
    writeFileSync(join(dir,'a.bed.gz'),BG);writeFileSync(join(dir,'a.bed.gz.tbi'),BG);writeFileSync(join(dir,'b.bed.gz'),BG);
    let r=await checkUrl(join(dir,'a.bed.gz'),{origin:'https://example.com',headers:{}});expect(r.checks.map(c=>c.name)).toEqual(['format','index']);expect(r.checks.every(c=>c.status==='ok')).toBe(true);
    r=await checkUrl(join(dir,'b.bed.gz'),{origin:'https://example.com',headers:{}});expect(row(r,'index').status).toBe('warn');
    r=await checkUrl(join(dir,'none.bed.gz'),{origin:'https://example.com',headers:{}});expect(row(r,'format').status).toBe('fail');
  });
  it('recognizes supported CRAM versions and requires a CRAI even for small files',async()=>{
    for(const v of [0,1]){
      const path='tests/fixtures/browser/cram/reads3.'+v+'.cram';
      const r=await checkUrl(path,{origin:'',headers:{}});
      expect(row(r,'format')).toMatchObject({status:'ok',detail:expect.stringContaining('3.'+v)});
      expect(row(r,'index').status).toBe('ok');
    }
    const b=readFileSync('tests/fixtures/browser/cram/reads3.1.cram').subarray(0,128);
    add('/missing.cram',b);expect(row(await one('/missing.cram'),'index').status).toBe('fail');
    add('/bad.cram',b);add('/bad.cram.crai',gzipSync('garbage'));
    expect(row(await one('/bad.cram'),'index').status).toBe('fail');
    const unsupported=Buffer.from(b);unsupported[5]=2;add('/version.cram',unsupported);
    expect(row(await one('/version.cram'),'format').status).toBe('fail');
  });
  it('checks inferred and explicit CRAM sources for a reference, including explicit index URLs',async()=>{
    const b=readFileSync('tests/fixtures/browser/cram/reads3.1.cram').subarray(0,128);
    const idx=readFileSync('tests/fixtures/browser/cram/reads3.1.cram.crai');
    add('/a.cram',b);add('/a.crai',idx);add('/opaque',b);add('/idx',idx);
    for(const track of ['a.cram',{url:'opaque',format:'cram',index:'idx'}]){
      for(const sequence of [undefined,'a.2bit',{url:'h/genome.fa',format:'fasta'}]){
        const cfg=join(dir,'cram.json'),t=io();
        writeFileSync(cfg,JSON.stringify({assembly:{sequence,chromSizes:'h/sizes.txt'},tracks:[track]}));
        expect(await check(['--config',cfg,'--base',base+'/','--json'],t.io)).toBe(sequence?0:1);
        const r=JSON.parse(t.o.join('')) as CheckResult[];
        expect(r.find(x=>x.url===base+(typeof track==='string'?'/a.cram':'/opaque'))?.checks.find(c=>c.name==='index')?.status).toBe('ok');
        if(!sequence)expect(row(r.at(-1)!,'assembly').fix).toContain('assembly.sequence');
      }
    }
  });
  it('accepts saved contigs and warns when the probe cuts off a VCF header',async()=>{
    const cfg=join(dir,'session.json');
    writeFileSync(cfg,JSON.stringify({assembly:{contigs:[{name:'chr1',length:100}]}}));
    expect(await check(['--config',cfg],io().io)).toBe(0);
    add('/long.vcf',Buffer.from('##fileformat=VCFv4.3\n##note='+'A'.repeat(65536)+'\n##contig=<ID=chr1,length=100>\n'));
    writeFileSync(cfg,JSON.stringify({tracks:[U('/long.vcf')]}));
    const t=io();expect(await check(['--config',cfg,'--json'],t.io)).toBe(0);
    expect(row(JSON.parse(t.o.join('')).at(-1),'assembly').status).toBe('warn');
  });
  it('separates successful file probes from missing assembly lengths',async()=>{
    for(const tracks of [[],['t.bed.gz'],['no-length.vcf'],[{url:'s1.bw',visible:false}]]){
      add('/h/no-length.vcf',Buffer.from('##contig=<ID=chr1>\n#CHROM\tPOS\n'));
      writeFileSync(join(dir,'missing-lengths.json'),JSON.stringify({tracks}));
      const t=io();expect(await check(['--config','missing-lengths.json','--base',base+'/h/','--json'],t.io)).toBe(1);
      const r=JSON.parse(t.o.join('')) as CheckResult[];
      expect(r.at(-1)?.checks[0]).toMatchObject({name:'assembly',status:'fail',fix:expect.stringContaining('assembly.chromSizes')});
      expect(r.slice(0,-1).flatMap(x=>x.checks).some(c=>c.status==='fail')).toBe(false);
    }
  });
  it('--config probes a trackMeta URL as plain text',async()=>{
    const t=io();expect(await check(['--config',U('/h/meta.json'),'--base',`${base}/h/`,'--json'],t.io)).toBe(0);
    const r=JSON.parse(t.o.join('')) as CheckResult[];expect(r.map(x=>x.url)).toEqual(['tracks.tsv','s1.bw'].map(x=>`${base}/h/${x}`));
    for(const x of r)expect(x.checks.every(c=>c.status!=='fail'),x.url).toBe(true);
  });
  it('--config checks every URL of a browser config',async()=>{
    const t=io();expect(await check(['--config',U('/h/browser.json'),'--base',`${base}/h/`,'--json'],t.io)).toBe(0);
    const r=JSON.parse(t.o.join('')) as CheckResult[],u=r.map(x=>x.url);
    expect(u).toEqual(['genome.fa','sizes.txt','aliases.txt','cyto.txt','names.tsv.bgz','t.bed.gz'].map(x=>`${base}/h/${x}`));
    for(const x of r)expect(x.checks.every(c=>c.status!=='fail'),x.url).toBe(true);
  });
  it('--config probes the url of each source',async()=>{
    const t=io();await check(['--config',U('/h/multi.json'),'--base',`${base}/h/`,'--json'],t.io);
    expect((JSON.parse(t.o.join('')) as CheckResult[]).map(x=>x.url)).toEqual([`${base}/h/s1.bw`,`${base}/h/s2.bw`]);
  });
  it('--config names the status of a config URL that answers 404 in words the message audit accepts',async()=>{
    const t=io();await expect(check(['--config',U('/h/missing.json')],t.io)).rejects.toMatchObject({m:{cause:'answers with status 404'}});
  });
  it('--config reports a relative URL as fail without --base',async()=>{
    writeFileSync(join(dir,'browser.json'),JSON.stringify({tracks:['t.bed.gz','s1.bw']}));
    const t=io();expect(await check(['--config','browser.json'],t.io)).toBe(1);const o=t.o.join('');
    expect(o).toContain('Pass the folder URL the files were uploaded to:');expect(o).toContain('genome-browser check --config browser.json --base https://data.example.org/hg38/');
    const t2=io();expect(await check(['--config','browser.json','--base',`${base}/h/`],t2.io)).toBe(0);expect(t2.o.join('')).toContain(`${base}/h/t.bed.gz`);
  });
  it('names values the browser rejects fail with the badKey fix and are not probed',async()=>{
    const cases:[string,unknown][]=[['a number',5],['an array',['names.tsv.bgz']],['url with local',{url:'n.tsv.bgz',local:'n.tsv.bgz'}],['index alone',{index:'n.idx'}],['empty string',''],['empty index',{url:'n.tsv.bgz',index:''}]];
    for(const [w,v] of cases){
      writeFileSync(join(dir,'bad.json'),JSON.stringify({names:v,assembly:{chromSizes:'sizes.txt'}}));LOG.length=0;
      const t=io();expect(await check(['--config','bad.json','--base',`${base}/h/`,'--json'],t.io),w).toBe(1);
      const r=JSON.parse(t.o.join('')) as CheckResult[];expect(r.length,w).toBe(2);expect(r[1].checks[0].status,w).toBe('fail');expect(r[1].checks[0].fix,w).toContain('Set names like this:');
      expect(LOG.filter(x=>x.url.includes('n.tsv')||x.url==='/h/'||x.url==='/h').length,w).toBe(0);
    }
    for(const v of ['names.tsv.bgz',{url:'names.tsv.bgz'},{local:'names.tsv.bgz'}]){
      writeFileSync(join(dir,'ok.json'),JSON.stringify({names:v,assembly:{chromSizes:'sizes.txt'}}));const t=io();expect(await check(['--config','ok.json','--base',`${base}/h/`,'--json'],t.io),JSON.stringify(v)).toBe(0);
    }
  });
  it('an index url that answers an HTML page for every path fails',async()=>{
    const h=http.createServer((q,s)=>{if(q.method==='OPTIONS'){s.writeHead(204,{...CORS,'Access-Control-Allow-Headers':'Range'});s.end();return;}s.writeHead(200,{...CORS,'Content-Type':'text/html'});s.end(q.url==='/names.tsv.bgz'||q.url==='/t.bed.gz'?BG:q.url==='/g.fa'?TXT:q.url==='/a.bam'?BG:HTML);});
    await new Promise<void>(r=>h.listen(0,'127.0.0.1',r));const b=`http://127.0.0.1:${(h.address() as AddressInfo).port}`;
    try{
      for(const [p,w] of [['/names.tsv.bgz','names.tsv.bgz.idx'],['/t.bed.gz','t.bed.gz.tbi'],['/g.fa','g.fa.fai'],['/a.bam','a.bam.bai']]){
        const c=row(await checkUrl(b+p,{origin:'https://example.com',headers:{}}),'index');
        expect(c.status,p).not.toBe('ok');expect(c.detail,p).toContain(w);expect(c.detail,p).toContain('HTML or other bytes');
      }
      const t=io();expect(await check([b+'/names.tsv.bgz'],t.io)).toBe(1);
    }finally{h.closeAllConnections();await new Promise(r=>h.close(r));}
  });
  it('a local index file with the wrong bytes fails',async()=>{
    writeFileSync(join(dir,'n.tsv.bgz'),BG);writeFileSync(join(dir,'n.tsv.bgz.idx'),HTML);
    const c=row(await checkUrl(join(dir,'n.tsv.bgz'),{origin:'https://example.com',headers:{}}),'index');expect(c.status).toBe('fail');expect(c.detail).toContain('HTML or other bytes');
    writeFileSync(join(dir,'n.tsv.bgz.idx'),IDX);expect(row(await checkUrl(join(dir,'n.tsv.bgz'),{origin:'https://example.com',headers:{}}),'index').status).toBe('ok');
  });
  it('the report header names the origin',async()=>{
    let t=io();await check([U('/noorigin.bed.gz')],t.io);expect(t.o.join('')).toContain('https://example.com');expect(t.o.join('')).toContain('--origin <page origin>');
    t=io();await check(['--origin','https://page.example/x',U('/good.bed.gz')],t.io);expect(t.o.join('')).toContain('https://page.example\n');
  });
  it('connect sends the request to the mapped host and port, keeps Host and prints the original URL',async()=>{
    LOG.length=0;const t=io();const code=await check(['http://files.example.test/good.bed.gz'],{...t.io,connect:()=>({host:'127.0.0.1',port,tls:false})});
    expect(code).toBe(0);expect(LOG[0].h.host).toBe('files.example.test');expect(t.o.join('')).toContain('http://files.example.test/good.bed.gz');
  });
  it('--json prints the CheckResult list and exit is 1 when any row fails',async()=>{
    const t=io();expect(await check(['--json',U('/good.bed.gz'),U('/noorigin.bed.gz')],t.io)).toBe(1);
    const r=JSON.parse(t.o.join(''));expect(r).toHaveLength(2);expect(r[0].url).toBe(U('/good.bed.gz'));expect(r[1].checks.find((c:any)=>c.name==='origin').status).toBe('fail');
  });
  it('--help, bad options and missing input are CLI messages',async()=>{
    let t=io();expect(await run(['check','--help'],t.io)).toBe(0);const h=t.o.join('');for(const k of Object.keys(OPTS))expect(h).toContain(`--${k}`);
    t=io();expect(await run(['check'],t.io)).toBe(1);expect(t.e.join('')).toContain('genome-browser: check: ');
    t=io();expect(await run(['check','-H','nocolon','x'],t.io)).toBe(1);expect(t.e.join('')).toContain('needs a header as name: value');
    t=io();expect(await run(['check','--zz'],t.io)).toBe(1);t=io();expect(await run(['check','--origin','ftp','x'],t.io)).toBe(1);
    t=io();expect(await run(['check','--config',join(dir,'missing.json')],t.io)).toBe(1);
    writeFileSync(join(dir,'bad.json'),'{');t=io();expect(await run(['check','--config',join(dir,'bad.json')],t.io)).toBe(1);
    t=io();expect(await run(['check','--config',U('/nope.json')],t.io)).toBe(1);
  });
  it('a 5xx fails with the status',async()=>{const c=row(await one('/err500.bed.gz'),'ranges');expect(c.status).toBe('fail');expect(c.detail).toContain('500');});
  it('a 206 whose Content-Range does not start at byte 0 fails',async()=>{const r=await one('/off.bed.gz'),c=row(r,'ranges');expect(c.status).toBe('fail');expect(c.detail).toContain('byte 0');expect(r.checks).toHaveLength(1);});
  it('a 200 with no Content-Length fails when more than the cap is pending and warns with the size when the body ends',async()=>{
    const r=await one('/chunk.bed.gz');let c=row(r,'ranges');expect(c.status).toBe('fail');expect(c.detail).toContain('size is unknown');expect(r.checks).toHaveLength(1);
    c=row(await one('/chunksmall.bed.gz'),'ranges');expect(c.status).toBe('warn');expect(c.detail).toContain(`all ${BG.length} bytes`);
  });
  it('a body that closes before it ends is a connection error, not a result',async()=>{const c=row(await one('/cut.bed.gz'),'ranges');expect(c.status).toBe('fail');expect(c.detail).toContain('ECONNRESET');});
  it('a missing small .fai says why; a fasta needs its .gzi too',async()=>{
    let c=row(await one('/g.fa'),'index');expect(c.detail).toContain('no index found');expect(c.detail).toContain('g.fa.fai: ');expect(c.detail).not.toContain('64 MiB');
    c=row(await one('/gz.fa.gz'),'index');expect(c.status).toBe('fail');expect(c.detail).toContain('gz.fa.gz.gzi');expect(c.detail).not.toContain('gz.fa.gz.fai');
    c=row(await one('/noidxbig.bed.gz'),'index');expect(c.detail).toContain('64 MiB');
  });
  it('config object forms use their own index, gzi and explicit format',async()=>{
    LOG.length=0;const t=io();expect(await check(['--config',U('/h/forms.json'),'--base',`${base}/h/`,'--json'],t.io)).toBe(1);
    const r=JSON.parse(t.o.join('')) as CheckResult[],by=(n:string)=>r.find(x=>x.url===`${base}/h/${n}`)!;
    expect(r.map(x=>x.url)).toEqual(['g2.fa','g2.gzi','n2.tsv.bgz','t2.bed.gz','x.dat','miss.bed.gz'].map(x=>`${base}/h/${x}`));
    for(const n of ['g2.fa','g2.gzi','n2.tsv.bgz','t2.bed.gz'])expect(by(n).checks.every(c=>c.status!=='fail'),n).toBe(true);
    expect(by('g2.fa').checks.find(c=>c.name==='index')!.detail).toContain('g2.custom.fai');
    expect(by('x.dat').checks.find(c=>c.name==='format')!.status).toBe('fail');expect(LOG.some(l=>l.url==='/h/x.dat.bai')).toBe(true);
    const m=by('miss.bed.gz').checks.find(c=>c.name==='index')!;expect(m.status).toBe('fail');expect(m.detail).toContain('miss.custom.tbi');
    expect(LOG.some(l=>l.url==='/h/t2.custom.tbi')).toBe(true);expect(LOG.some(l=>l.url==='/h/t2.bed.gz.tbi')).toBe(false);
  });
  it('connect decides tls from the mapping',async()=>{
    const t=io();expect(await check(['https://files.example.test/good.bed.gz'],{...t.io,connect:()=>({host:'127.0.0.1',port,tls:false})})).toBe(0);
    const r=await checkUrl('http://files.example.test/good.bed.gz',{origin:'https://example.com',headers:{},connect:()=>({host:'127.0.0.1',port,tls:true})});
    expect(row(r,'ranges').status).toBe('fail');expect(row(r,'ranges').detail).toContain('no response');
  });
  it('a local folder, an unreadable file and a name with ? or # report their own cause',async()=>{
    mkdirSync(join(dir,'fold.bed.gz'),{recursive:true});
    let c=row(await checkUrl(join(dir,'fold.bed.gz'),{origin:'https://example.com',headers:{}}),'format');expect(c.status).toBe('fail');expect(c.detail).toContain('EISDIR');expect(c.detail).not.toContain('no such file');
    if(process.getuid?.()!==0){writeFileSync(join(dir,'lock.bed.gz'),BG);chmodSync(join(dir,'lock.bed.gz'),0);c=row(await checkUrl(join(dir,'lock.bed.gz'),{origin:'https://example.com',headers:{}}),'format');expect(c.detail).toContain('EACCES');expect(c.fix).toContain('chmod u+r');}
    c=row(await checkUrl(join(dir,'none.bed.gz'),{origin:'https://example.com',headers:{}}),'format');expect(c.detail).toContain('ENOENT');
    writeFileSync(join(dir,'q?x#1.bed.gz'),BG);writeFileSync(join(dir,'q?x#1.bed.gz.tbi'),BG);
    const r=await checkUrl(join(dir,'q?x#1.bed.gz'),{origin:'https://example.com',headers:{}});expect(r.checks.every(x=>x.status==='ok')).toBe(true);expect(row(r,'index').detail).toBe('q?x#1.bed.gz.tbi');
  });
  it('--header and -H are the same option and --H is not an option',async()=>{
    LOG.length=0;let t=io();expect(await run(['check','--header','Authorization: Bearer k',U('/good.bed.gz')],t.io)).toBe(0);expect(LOG.find(l=>l.m==='GET')!.h.authorization).toBe('Bearer k');
    t=io();expect(await run(['check','--H','a: b','x'],t.io)).toBe(1);expect(t.e.join('')).toContain('--H');
    t=io();await run(['check','--help'],t.io);expect(t.o.join('')).toContain('-H, --header <header>');expect(t.o.join('')).not.toContain('--H ');
  });
  it('an absolute URL in a config needs no --base',async()=>{const t=io();expect(await check(['--config',U('/h/abs.json')],t.io)).toBe(0);expect(t.o.join('')).toContain(U('/good.bed.gz'));});
  it('sets no TLS servername for an IP host and sets it for a name',async()=>{
    const sp=vi.spyOn(https,'request');
    try{
      for(const [u,sn] of [['https://127.0.0.1:1/a.bed.gz',undefined],['https://[::1]:1/a.bed.gz',undefined],['https://files.example.test:1/a.bed.gz','files.example.test']] as [string,string|undefined][]){
        sp.mockClear();await checkUrl(u,{origin:'https://example.com',headers:{},connect:()=>({host:'127.0.0.1',port:1,tls:true})});
        const o=sp.mock.calls[0][0] as https.RequestOptions;expect(o.servername,u).toBe(sn);expect('servername' in o,u).toBe(sn!==undefined);
      }
    }finally{sp.mockRestore();}
  });
  it('--base must be an http or https URL',async()=>{
    writeFileSync(join(dir,'rel.json'),JSON.stringify({tracks:['t.bed.gz','s1.bw']}));
    for(const b of ['out/','ftp://h.org/x/','']){const t=io();expect(await run(['check','--config','rel.json','--base',b],t.io)).toBe(1);const e=t.e.join('');expect(e).toContain('--base needs an http or https URL');expect(e).toContain('--base https://data.example.org/hg38/');expect(e).not.toContain('Invalid URL');}
  });
  it('a 3xx with no Location says another URL',async()=>{
    R.set('/nol.bed.gz',(q,s)=>{s.writeHead(302);s.end();});
    const c=row(await one('/nol.bed.gz'),'ranges');expect(c.status).toBe('fail');expect(c.detail).toContain('redirects to another URL');expect(c.detail).not.toContain('/nol.bed.gz');
  });
  it('a path with a drive letter, file: or ftp: scheme fails as not loadable by a web page',async()=>{
    const t=io();expect(await check(['C:\\x\\a.bw','file:///etc/hosts','ftp://h.org/a.bw','--json'],t.io)).toBe(1);
    const r=JSON.parse(t.o.join('')) as CheckResult[];expect(r.map(x=>x.url)).toEqual(['C:\\x\\a.bw','file:///etc/hosts','ftp://h.org/a.bw']);
    for(const x of r){expect(x.checks).toHaveLength(1);expect(x.checks[0].detail).toContain('a web page cannot load');expect(x.checks[0].fix).toContain('Upload the file');expect(x.checks[0].detail).not.toContain('ENOENT');}
    writeFileSync(join(dir,'sch.json'),JSON.stringify({tracks:['C:\\x\\a.bw','ftp://h.org/a.bw']}));
    const t2=io();expect(await check(['--config','sch.json'],t2.io)).toBe(1);expect(t2.o.join('')).toContain('a web page cannot load');expect(t2.o.join('')).not.toContain('ENOENT');
  });
  it('an empty --base names the flag in the message',async()=>{
    const t=io();expect(await run(['check','--config','rel.json','--base',''],t.io)).toBe(1);const e=t.e.join('');expect(e).toContain("genome-browser: --base '': --base needs an http or https URL");expect(e).not.toContain('genome-browser: : ');
  });
  it('a drive-letter path in a config keeps its case',async()=>{
    writeFileSync(join(dir,'drv.json'),JSON.stringify({tracks:['C:\\x\\a.bw']}));
    const t=io();expect(await check(['--config','drv.json','--json'],t.io)).toBe(1);expect((JSON.parse(t.o.join('')) as CheckResult[]).map(x=>x.url)).toEqual(['C:\\x\\a.bw']);
  });
  it('a local path like a:b.bed.gz is a file, not a URL scheme',async()=>{
    const t=io();expect(await check(['a:b.bed.gz','--json'],t.io)).toBe(1);const r=JSON.parse(t.o.join('')) as CheckResult[];expect(r[0].url).toBe(join(dir,'a:b.bed.gz'));expect(r[0].checks[0].detail).not.toContain('a web page cannot load');expect(r[0].checks[0].detail).toContain('ENOENT');
  });
  it('--base and a Location do not echo user:password',async()=>{
    const t=io();expect(await run(['check','--config','rel.json','--base','ftp://us:pw@h.org/x/'],t.io)).toBe(1);expect(t.e.join('')).not.toContain('pw');
    R.set('/ru.bed.gz',(q,s)=>{s.writeHead(302,{Location:'http://us:pw@h.org/a.bed.gz'});s.end();});
    const c=row(await one('/ru.bed.gz'),'ranges');expect(c.detail).toContain('http://h.org/a.bed.gz');expect(JSON.stringify(c)).not.toContain('pw');
  });
  it('a names index answered with HTML says to upload the .idx and gives its curl',async()=>{
    add('/h3/nm.tsv.bgz',BG);R.set('/h3/nm.tsv.bgz.idx',file(HTML));
    const c=row(await one('/h3/nm.tsv.bgz'),'index');expect(c.status).toBe('fail');expect(c.detail).toContain('HTML page');expect(c.fix).toContain('Upload the .idx file next to the names file');expect(c.fix).toContain(`curl -s -r 0-99 '${base}/h3/nm.tsv.bgz.idx'`);expect(c.fix).not.toContain('Write the index again');
  });
  it('a config above 16 MiB fails with a size message, remote and local',async()=>{
    R.set('/h/big.json',(q,s)=>{s.writeHead(200,{'Content-Length':17*1048576});s.write(Buffer.alloc(17*1048576,32));});
    let t=io();expect(await run(['check','--config',U('/h/big.json')],t.io)).toBe(1);let e=t.e.join('');expect(e).toContain('is above 16 MiB');expect(e).toContain('curl -sI');expect(e).not.toContain('not a JSON object');
    writeFileSync(join(dir,'big.json'),Buffer.alloc(17*1048576,32));
    t=io();expect(await run(['check','--config','big.json'],t.io)).toBe(1);e=t.e.join('');expect(e).toContain('is above 16 MiB');expect(e).toContain('ls -l big.json');
  });
  it('a total deadline ends a host that keeps sending slowly',async()=>{
    const s2=http.createServer((q,s)=>{s.writeHead(200,CORS);const i=setInterval(()=>s.write('x'),20);s.on('close',()=>clearInterval(i));});
    await new Promise<void>(r=>s2.listen(0,'127.0.0.1',r));const u=`http://127.0.0.1:${(s2.address() as AddressInfo).port}/slow.bed.gz`;
    try{const t0=Date.now(),r=await checkUrl(u,{origin:'https://example.com',headers:{},ms:300});expect(row(r,'ranges').status).toBe('fail');expect(row(r,'ranges').detail).toContain('ETIMEDOUT');expect(Date.now()-t0).toBeLessThan(3000);}
    finally{s2.closeAllConnections();s2.close();}
  });
  it('a URL with a user name or password fails and no output prints them',async()=>{
    const u=`http://alice:s3cret@127.0.0.1:${port}/good.bed.gz`;LOG.length=0;
    let t=io();expect(await check([u,'--json'],t.io)).toBe(1);let o=t.o.join('');expect(o).toContain('browsers refuse such URLs');expect(o).toContain(U('/good.bed.gz'));expect(o).not.toContain('s3cret');expect(o).not.toContain('alice');expect(LOG).toHaveLength(0);
    t=io();expect(await check([u],t.io)).toBe(1);o=t.o.join('');expect(o).not.toContain('s3cret');expect(o).not.toContain('alice');
    t=io();expect(await run(['check','--config',`http://alice:s3cret@127.0.0.1:${port}/h/browser.json`],t.io)).toBe(1);expect(t.e.join('')+t.o.join('')).not.toContain('s3cret');
  });
  it('a same-origin URL needs no CORS headers: origin, expose and preflight are ok and the index is found',async()=>{
    const r=await one('/nc.bed.gz',{},base);expect(r.checks.map(c=>c.status)).toEqual(Array(7).fill('ok'));
    expect(row(r,'origin').detail).toContain('same origin');expect(row(r,'index').detail).toContain('.tbi');
    expect(row(await one('/nc.bed.gz',{Authorization:'x'},base),'preflight').status).toBe('ok');
    expect(row(await one('/nc.bed.gz'),'origin').status).toBe('fail');
  });
  it('a BAM with no index fails, one with an index passes',async()=>{
    const c=row(await one('/nb.bam'),'index');expect(c.status).toBe('fail');expect(c.detail).toContain('needs the index');expect(c.fix).toContain('samtools index');
    expect(row(await one('/ok.bam'),'index').status).toBe('ok');
  });
  it('plain text above 64 MiB fails on the format row with the compress command, plain text below passes',async()=>{
    const c=row(await one('/big.bed'),'format');expect(c.status).toBe('fail');expect(c.detail).toContain('64 MiB');expect(c.fix).toContain('bgzip');
    const t=io();expect(await check([U('/big.bed')],t.io)).toBe(1);
    expect(row(await one('/p.bed'),'format').status).toBe('ok');
  });
  it('a bedpe.gz with its tbi passes every check, and a plain bedpe above 64 MiB fails with the ckPlain text',async()=>{
    const r=await one('/sv.bedpe.gz');expect(r.checks.map(c=>c.name)).toEqual(['ranges','origin','expose','encoding','format','preflight','index']);expect(r.checks.every(c=>c.status==='ok')).toBe(true);
    const c=row(await one('/big.bedpe'),'format');expect(c.status).toBe('fail');expect(c.detail).toContain('plain text of');expect(c.detail).toContain('above the 64 MiB the browser reads whole');expect(c.fix).toContain('bgzip');
  });
  it('a local plain text file above 64 MiB fails and a small one passes',async()=>{
    const f=join(dir,'big.bed');writeFileSync(f,'chr1\t1\t2\n');(await import('node:fs')).truncateSync(f,70*1048576);
    const r=await checkUrl(f,{origin:'https://example.com',headers:{}});expect(row(r,'format').status).toBe('fail');
    const s=join(dir,'ok.bed');writeFileSync(s,'chr1\t1\t2\n');expect(row(await checkUrl(s,{origin:'https://example.com',headers:{}}),'format').status).toBe('ok');
  });
  it('an OPTIONS answer with no Access-Control-Allow-Origin fails the preflight with -H',async()=>{
    const c=row(await one('/pre2.bed.gz',{Authorization:'x'}),'preflight');expect(c.status).toBe('fail');expect(c.detail).toContain('Access-Control-Allow-Origin');expect(c.fix).toContain('Access-Control-Allow-Origin: *');
    expect(row(await one('/pre2.bed.gz'),'preflight').status).toBe('warn');
    expect(row(await one('/good.bed.gz',{Authorization:'x'}),'preflight').status).toBe('ok');
  });
  it('a config URL that cannot be resolved against --base is a row with a message and the other URLs still run',async()=>{
    const f=join(dir,'bad.json');writeFileSync(f,JSON.stringify({tracks:['//[bad/a.bam','good.bed.gz']}));
    const t=io();expect(await check(['--config',f,'--base',`${base}/`,'--json'],t.io)).toBe(1);
    const r=JSON.parse(t.o.join('')) as CheckResult[];expect(t.e.join('')).toBe('');
    expect(r.some(x=>x.url===`${base}/good.bed.gz`)).toBe(true);
    const b=r.find(x=>x.url==='//[bad/a.bam')!;expect(b.checks[0].detail).toContain('not a URL');expect(b.checks[0].detail).not.toContain('no response');expect(b.checks[0].fix).toContain('"url"');
  });
  it('an absolute URL that does not parse says so and sends no request',async()=>{
    LOG.length=0;const r=await checkUrl('http://[bad/a.bam',{origin:'https://example.com',headers:{}});
    expect(r.checks).toHaveLength(1);expect(r.checks[0].detail).toContain('not a URL');expect(r.checks[0].detail).not.toContain('no response');expect(LOG).toHaveLength(0);
  });
  it('an absolute index, gzi or names URL that does not parse says so and sends no request',async()=>{
    const f=join(dir,'badabs.json');writeFileSync(f,JSON.stringify({tracks:[{url:`${base}/good.bed.gz`,index:'http://[bad/a.tbi'},{url:`${base}/good.bed.gz`,gzi:'http://[bad/a.gzi'}]}));
    LOG.length=0;const t=io();await check(['--config',f,'--json'],t.io);const r=JSON.parse(t.o.join('')) as CheckResult[];
    const ix=r[0].checks.find(c=>c.name==='index')!;expect(ix.status).toBe('fail');expect(ix.detail).toContain('not a URL');expect(ix.detail).not.toContain('no response');
    const gz=r.find(y=>y.url==='http://[bad/a.gzi')!;expect(gz.checks[0].status).toBe('fail');expect(gz.checks[0].detail).toContain('not a URL');expect(gz.checks[0].detail).not.toContain('no response');
    const nm=await checkUrl(`${base}/names.tsv.bgz`,{origin:'https://example.com',headers:{},kind:'names',index:'http://[bad/n.idx'});
    const nx=nm.checks.find(c=>c.name==='index')!;expect(nx.status).toBe('fail');expect(nx.detail).toContain('not a URL');expect(nx.detail).not.toContain('no response');
    expect(LOG.some(l=>l.url.includes('[bad'))).toBe(false);
  });
  it('a signed URL whose index answers 403 says the signature covers one file',async()=>{
    let c=row(await one('/sg/m.bed.gz?X-Amz-Signature=a'),'index');expect(c.status).toBe('warn');expect(c.detail).toContain('signature');expect(c.fix).toContain('"index"');expect(c.fix).not.toContain('tabix');
    c=row(await one('/sg/names.tsv.bgz?X-Amz-Signature=a'),'index');expect(c.detail).toContain('signature');expect(c.fix).toContain('"names"');
    c=row(await one('/f403.bed.gz'),'index');expect(c.fix).toContain('tabix -p bed');
  });
});
describe('genotype samples',()=>{
  const fx=(n:string)=>readFileSync(join('tests/fixtures/browser/gt',n)),NAMES=['check'];
  it('counts samples and never prints an ID',async()=>{
    const gz=readFileSync('tests/fixtures/browser/gt/gt.vcf.gz');add('/gt.vcf.gz',new Uint8Array(gz),{},['.tbi']);add('/dup.vcf',new Uint8Array(fx('dup.vcf')));
    const n=String(fx('gt.vcf').toString().split('\n').find(l=>l.startsWith('#CHROM'))!.split('\t').length-9);
    const r=await checkUrl(U('/gt.vcf.gz'),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never);
    expect(row(r,'format').detail).toBe(`BGZF, ${n} samples, GT`);expect(row(r,'format').status).toBe('ok');expect(n).toBe('12');
    const d=await checkUrl(U('/dup.vcf'),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never);
    expect(row(d,'format').detail).toBe('plain text, 2 samples, GT, 1 duplicate sample name, first repeat at sample column 2');
    const cfg=join(dir,'g.json');writeFileSync(cfg,JSON.stringify({tracks:[{url:U('/gt.vcf.gz'),genotypes:true},{url:U('/dup.vcf'),format:'vcf',genotypes:true}]}));
    for(const json of [false,true]){const t=io();await check(['--config',cfg,...json?['--json']:[]],t.io);const all=t.o.join('')+t.e.join('');expect(all).not.toContain('ZZ_SENTINEL');expect(all).toContain('12 samples');expect(all).toContain('column 2');
      if(json){const rs=JSON.parse(t.o.join('')) as CheckResult[];expect(new Set(rs.flatMap(x=>x.checks.map(c=>c.name)))).toEqual(new Set(['ranges','origin','expose','encoding','format','preflight','index']));}}
    const t=io();await check([U('/gt.vcf.gz')],t.io);expect(t.o.join('')).not.toContain('samples');
    expect(NAMES.length).toBe(1);
  });
  it('warns on a file without samples or GT',async()=>{
    add('/none.vcf.gz',new Uint8Array(bgzf(new Uint8Array(fx('none.vcf')))),{},['.tbi']);
    const r=await checkUrl(U('/none.vcf.gz'),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never);
    expect(row(r,'format').status).toBe('warn');expect(row(r,'format').fix).toBeTruthy();
    add('/nogt.vcf',new TextEncoder().encode('##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n'));
    const g=await checkUrl(U('/nogt.vcf'),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never);expect(row(g,'format').status).toBe('warn');
  });
  const HD='##fileformat=VCFv4.3\n##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">\n',CH='#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT',enc=(t:string)=>new TextEncoder().encode(t);
  const det=async(p:string,b:Uint8Array)=>{add(p,b,{},['.tbi']);return row(await checkUrl(U(p),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never),'format').detail;};
  it('says 1 sample and counts a #CHROM line that ends the file',async()=>{
    expect(await det('/one.vcf',enc(HD+CH+'\tS1\nchr1\t5\t.\tA\tC\t.\t.\t.\tGT\t0/1\n'))).toBe('plain text, 1 sample, GT');
    expect(await det('/end.vcf',enc(HD+CH+'\tS1\tS2\r'))).toBe('plain text, 2 samples, GT');
    expect(await det('/end.vcf.gz',bgzf(enc(HD+CH+'\tS1\tS2\tS3')))).toBe('BGZF, 3 samples, GT');
  });
  it('does not count a #CHROM line cut at 64 KiB',async()=>{
    const pad='##x='+'a'.repeat(65536-HD.length-60)+'\n',names=Array.from({length:4000},(_,i)=>'\tS'+i).join('');
    expect(await det('/cut.vcf',enc(HD+pad+CH+names+'\n'))).toContain('samples not counted');
    let x=7;const rnd=Array.from({length:40000},()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return '\t'+x.toString(16);}).join('');
    const gz=bgzf(enc(HD+CH+rnd+'\n'));expect(gz.length).toBeGreaterThan(65536);
    expect(await det('/cut.vcf.gz',gz)).toContain('samples not counted');
  });
  it('stops inflating after the #CHROM line, past 64 KiB of one block and at about 1 MiB',()=>{
    const recs='chr1\t5\t.\tA\tC\t.\t.\t.\tGT\t0/1\t0/1\t0/1\n'.repeat(8000);
    for(const d of [0,1,3,7,8]){
      const pre=HD+'##x='+'a'.repeat(65280-d-HD.length-5)+'\n';expect(pre.length).toBe(65280-d);
      const {t}=headText(bgzf(enc(pre+CH+'\tS1\tS2\tS3\n'+recs)));
      expect(t.length,`#CHROM at ${65280-d}`).toBe(2*65280);expect(t).toContain(CH+'\tS1\tS2\tS3\n');
    }
    // about 650 blocks of 64 KiB of zeros fit in the 64 KiB head and would inflate 42 MB
    const z=bgzf(new Uint8Array(65280)),blk=z.subarray(0,z.length-28),many=new Uint8Array(blk.length*650);for(let i=0;i<650;i++)many.set(blk,i*blk.length);
    const h=headText(many.subarray(0,65536));expect(h.t.length).toBeGreaterThanOrEqual(1048576);expect(h.t.length).toBeLessThanOrEqual(1048576+65536);expect(h.all).toBe(false);
    // one block that inflates to 1 MiB stops at 64 KiB
    const c=deflateRawSync(new Uint8Array(1<<20)),one=new Uint8Array(c.length+26),v=new DataView(one.buffer);one.set([31,139,8,4,0,0,0,0,0,255,6,0,66,67,2,0]);v.setUint16(16,one.length-1,true);one.set(c,18);
    expect(headText(one)).toEqual({t:'',all:false});
    expect(headText(enc('#CHROM\tx'))).toEqual({t:'#CHROM\tx',all:true});
  });
  it('says the samples were not counted when the header passes 64 KiB',async()=>{
    add('/big.vcf',new TextEncoder().encode('##fileformat=VCFv4.3\n'+'##x=1\n'.repeat(12000)+'#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\n'));
    const r=await checkUrl(U('/big.vcf'),{origin:'https://example.com',headers:{},format:'vcf',genotypes:true} as never);expect(row(r,'format').detail).toContain('not counted');
  });
});
