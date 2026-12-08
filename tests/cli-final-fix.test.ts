// @vitest-environment node
import {existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {run} from '../src/browser-cli/main';
import {resolveTrack} from '../src/browser/config';
import {badKey} from '../src/browser/msg';
const tmp=mkdtempSync(join(tmpdir(),'cli-final-'));let k=0;
const dir=()=>{const d=join(tmp,`t${k++}`);mkdirSync(d);return d;};
const go=async(cwd:string,a:string[],hook?:(s:string)=>void)=>{const o:string[]=[],e:string[]=[],c=await run(a,{out:s=>{o.push(s);},err:s=>{e.push(s);hook?.(s);},cwd});return {c,o:o.join(''),e:e.join('')};};
const GFF='##gff-version 3\nchr1\tsrc\tgene\t10\t90\t.\t+\t.\tID=g1;Name=GeneA\n';
afterEach(()=>{vi.restoreAllMocks();});
describe('prep format and names (finding 3, 7, 36)',()=>{
  it('--format bedgraph on coverage.bed lists {url, format} in browser.json',async()=>{
    const d=dir();writeFileSync(join(d,'coverage.bed'),'chr1\t0\t10\t1.5\n');const r=await go(d,['prep','-o','out','--format','bedgraph','coverage.bed']);
    expect(r.c).toBe(0);const j=JSON.parse(readFileSync(join(d,'out/browser.json'),'utf8'));expect(j.tracks).toEqual([{url:'coverage.bed.gz',format:'bedgraph'}]);
    expect(resolveTrack({...j.tracks[0],url:'https://h.org/'+j.tracks[0].url},new Set()).format).toBe('bedgraph');expect(existsSync(join(d,'out/coverage.bed.gz'))).toBe(true);
  });
  it('--format gtf on genes.gff lists {url, format}, and a matching suffix stays a string',async()=>{
    const d=dir();writeFileSync(join(d,'genes.gff'),'chr1\ts\tgene\t1\t100\t.\t+\t.\tgene_id "g1";\n');writeFileSync(join(d,'ok.gff3'),GFF);
    const r=await go(d,['prep','-o','out','--format','gtf','genes.gff']);expect(r.c).toBe(0);expect(JSON.parse(r.o).tracks).toEqual([{url:'genes.gff.gz',format:'gtf'}]);
    const s=await go(d,['prep','-o','out2','ok.gff3']);expect(JSON.parse(s.o).tracks).toEqual(['ok.gff3.gz']);
  });
  it('a name with #, ? or % is percent-encoded in browser.json and in column 7, and its format is found',async()=>{
    const d=dir();for(const n of ['a#b.bed','x?y.bed','p%q.bed'])writeFileSync(join(d,n),`chr1\t0\t10\tgene${n[0]}\n`);
    const r=await go(d,['prep','-o','out','a#b.bed','x?y.bed','p%q.bed']);expect(r.c,r.e).toBe(0);
    expect(JSON.parse(r.o).tracks).toEqual(['a%23b.bed.gz','x%3Fy.bed.gz','p%25q.bed.gz']);expect(readdirSync(join(d,'out'))).toContain('a#b.bed.gz');
    const t=gunzipSync(readFileSync(join(d,'out/names.tsv.bgz'))).toString();expect(t).toContain('\ta%23b.bed.gz\n');expect(t).toContain('\tx%3Fy.bed.gz\n');expect(t).toContain('\tp%25q.bed.gz\n');
    expect(new URL('a%23b.bed.gz','https://h/d/').pathname).toBe('/d/a%23b.bed.gz');
  });
  it('a tab or line break in an output name stops prep with an mv command and writes nothing',async()=>{
    const d=dir();writeFileSync(join(d,'a\tb.bed'),'chr1\t0\t10\tg\n');writeFileSync(join(d,'c\nd.bed'),'chr1\t0\t10\tg\n');
    for(const n of ['a\tb.bed','c\nd.bed']){
      const r=await go(d,['prep','-o','out',n]);expect(r.c).toBe(1);expect(existsSync(join(d,'out'))).toBe(false);
      expect(r.e).toContain(`mv $'${n.replace('\t','\\x09').replace('\n','\\x0a')}' ${n[0]}_${n[2]}.bed`);expect(r.e.split('\n')[0]).not.toMatch(/[\t]/);expect(r.e).toContain(`\\u${n[1]==='\t'?'0009':'000a'}`);
    }
  });
});
describe('prep messages (finding 8, 35, 37)',()=>{
  it('a gzip input gets gzip -dc commands for the line and the dropped lines',async()=>{
    const d=dir();writeFileSync(join(d,'bad.gff3.gz'),gzipSync('##gff-version 3\n###\nchr1\ts\tgene\tabc\t9\t.\t+\t.\tID=a\n'));
    let r=await go(d,['prep','-o','out','bad.gff3.gz']);expect(r.c).toBe(1);expect(r.e).toContain("gzip -dc 'bad.gff3.gz' | sed -n '3p'");expect(r.e).not.toContain("sed -n '3p' 'bad");
    writeFileSync(join(d,'ok.gff3.gz'),gzipSync(GFF+'###\n'));r=await go(d,['prep','-o','out','ok.gff3.gz']);expect(r.c).toBe(0);expect(r.e).toContain("gzip -dc ok.gff3.gz | grep -c '^###$'");
    writeFileSync(join(d,'plain.gff3'),GFF+'###\n');r=await go(d,['prep','-o','out2','plain.gff3']);expect(r.e).toContain("grep -c '^###$' plain.gff3");expect(r.e).not.toContain('gzip -dc');
  });
  it('a read error other than ENOENT or EACCES gets a message with an ls fix',async()=>{
    const d=dir();writeFileSync(join(d,'g.gff3'),GFF);const r=await go(d,['prep','-o','out','g.gff3/x.gff3']);
    expect(r.c).toBe(1);expect(r.e).toContain('g.gff3/x.gff3: cannot read it (ENOTDIR)');expect(r.e).toContain('ls -l g.gff3/x.gff3');expect(r.e).not.toContain('open ');
  });
  it('a bad column quotes at most 40 characters',async()=>{
    const d=dir();writeFileSync(join(d,'big.gff3'),`##gff-version 3\nchr1\ts\tgene\t${'x'.repeat(2000000)}\t9\t.\t+\t.\tID=a\n`);
    const r=await go(d,['prep','-o','out','big.gff3']);expect(r.c).toBe(1);expect(r.e.length).toBeLessThan(600);expect(r.e).toContain(`column 4 is "${'x'.repeat(40)}...";`);
    writeFileSync(join(d,'big2.bed'),`chr1\t${'y'.repeat(100000)}\t9\n`);const s=await go(d,['prep','-o','out','big2.bed']);expect(s.e.length).toBeLessThan(600);
  });
  it('a config string in a message is cut at 60 characters, like an object',()=>{
    const m=badKey('names',`${'z'.repeat(5000)}`,'a name','names: x');expect(m.cause.length).toBeLessThan(200);expect(m.cause).toContain('z'.repeat(60)+'...');
  });
});
describe('prep interrupt (finding 9)',()=>{
  it('SIGINT removes the temporary files and exits 130; the handlers go away after the run',async()=>{
    const d=dir();writeFileSync(join(d,'a.bed'),'chr1\t0\t10\tg\n');writeFileSync(join(d,'b.bed'),'track name=x\nchr1\t0\t10\th\n');
    const ex=vi.spyOn(process,'exit').mockImplementation((() => undefined) as never);const before=process.listenerCount('SIGINT');let seen:string[]|undefined;
    const r=await go(d,['prep','-o','out','a.bed','b.bed'],s=>{if(seen||!s.includes('dropped'))return;seen=readdirSync(join(d,'out')).filter(f=>f.includes('.tmp-'));process.emit('SIGINT');});
    expect(r.c).toBe(1);expect(seen?.length).toBeGreaterThan(0);expect(ex).toHaveBeenCalledWith(130);expect(process.listenerCount('SIGINT')).toBe(before);
  });
  it('the handler itself deletes the files before it exits',async()=>{
    const d=dir();writeFileSync(join(d,'a.bed'),'chr1\t0\t10\tg\n');writeFileSync(join(d,'b.bed'),'track name=x\nchr1\t0\t10\th\n');let left:string[]|undefined;
    vi.spyOn(process,'exit').mockImplementation((() => {left=readdirSync(join(d,'out')).filter(f=>f.includes('.tmp-'));return undefined;}) as never);let done=false;
    await go(d,['prep','-o','out','a.bed','b.bed'],s=>{if(done||!s.includes('dropped'))return;done=true;process.emit('SIGINT');});
    expect(left).toEqual([]);
  });
});
describe('import (finding 6, 26, 28, 33)',()=>{
  const serve=async(h:http.RequestListener)=>{const s=http.createServer(h);await new Promise<void>(r=>s.listen(0,'127.0.0.1',r));return {s,port:(s.address() as AddressInfo).port};};
  it('a URL with a password stops before any request and prints no password',async()=>{
    let hits=0;const {s,port}=await serve((_q,r)=>{hits++;r.end('{}');});
    try{const d=dir(),r=await go(d,['import',`http://user:secret@127.0.0.1:${port}/x.json`]);expect(r.c).toBe(1);expect(hits).toBe(0);expect(r.e).not.toContain('secret');expect(r.e).toContain(`http://127.0.0.1:${port}/x.json`);expect(r.e).toContain('has a user name or password');expect(r.e).not.toContain('no response');
      const b=await go(d,['import','--base',`http://user:secret@127.0.0.1:${port}/jb/`,'x.json']);expect(b.c).toBe(1);expect(b.e).not.toContain('secret');}
    finally{s.close();}
  });
  it('a redirect Location with a password prints without it',async()=>{
    const {s,port}=await serve((_q,r)=>{r.writeHead(302,{Location:'http://u:secret@other.example.org/c.json'});r.end();});
    try{const r=await go(dir(),['import',`http://127.0.0.1:${port}/x.json`]);expect(r.c).toBe(1);expect(r.e).toContain('http://other.example.org/c.json');expect(r.e).not.toContain('secret');}finally{s.close();}
  });
  it('control characters in a skipped name are written as \\u escapes by run()',async()=>{
    const d=dir();writeFileSync(join(d,'c.json'),JSON.stringify({tracks:[{trackId:'a\u001bb',type:'HicTrack'},{trackId:'ok',uri:'https://h.org/a.bw'}]}));
    const r=await go(d,['import','c.json']);expect(r.c).toBe(0);expect(r.e).toContain('skipped track a\\u001bb (HicTrack)');expect(r.e).not.toContain('\u001b');
  });
  it('a --base folder without a trailing slash prints a note naming the dropped part; a slash or a file name does not',async()=>{
    const d=dir();writeFileSync(join(d,'r.json'),JSON.stringify({tracks:[{trackId:'t',uri:'a/b.bw'}]}));
    let r=await go(d,['import','r.json','--base','https://cdn.example.org/jb']);expect(r.c).toBe(0);expect(r.e).toContain('does not end in a slash');expect(r.e).toContain('(jb)');expect(r.e).toContain("--base 'https://cdn.example.org/jb/'");
    r=await go(d,['import','r.json','--base','https://cdn.example.org/jb/']);expect(r.e).not.toContain('slash');
    r=await go(d,['import','r.json','--base','https://cdn.example.org/jb/config.json']);expect(r.e).not.toContain('slash');
  });
});
