// @vitest-environment jsdom
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync} from 'node:fs';
import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Blob as NodeBlob,File as NodeFile} from 'node:buffer';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {createBrowser,type BrowserConfig} from '../src/genome-browser';
import {OPTS as CHECK} from '../src/browser-cli/check';
import {OPTS as IMPORT} from '../src/browser-cli/import';
import {OPTS as PREP} from '../src/browser-cli/prep';
import {run} from '../src/browser-cli/main';
vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);
const root=process.cwd()+'/',FX=root+'tests/fixtures/browser/',read=(p:string)=>readFileSync(root+p,'utf8');
const guide=read('docs/reference/genome-browser-guide.md');
const SECTIONS=['What you need','Install','Prepare files with prep','Host the files','Check the host with check','Write the config','Gene-name search','Highlights','Regions side by side','Translation','Read display options','Share a view','Move from JBrowse 2 with import','Troubleshooting'];
interface Fence{info:string;body:string;end:number;at:number}
const fences=(t:string):Fence[]=>[...t.matchAll(/^```([^\n]*)\n([\s\S]*?)^```[ \t]*$/gm)].map(m=>({info:m[1].trim(),body:m[2],at:m.index!,end:m.index!+m[0].length}));
const FS=fences(guide),h2=[...guide.matchAll(/^## (.+)$/gm)];
const section=(i:number)=>guide.slice(h2[i].index!,h2[i+1]?.index??guide.length);
const split=(s:string)=>{const o:string[]=[];let c='',q='';for(const ch of s.trim()){if(q){if(ch===q)q='';else c+=ch;}else if(ch==="'"||ch==='"')q=ch;else if(/\s/.test(ch)){if(c){o.push(c);c='';}}else c+=ch;}if(c)o.push(c);return o;};
let dir='',srv:http.Server,port=0;
const norm=(s:string)=>s.replaceAll(dir,'/home/ana').replace(/\d[\d,]*(?= (?:records?|bytes|names?)\b)/g,'N').replace(/bytes \d+-\d+\/\d+/g,'bytes N').trimEnd();
const BAD='Access-Control-Expose-Headers';
// /hg38/ answers as the guide's host settings do; /staging/ is the same files without the expose header.
const serve=(q:http.IncomingMessage,s:http.ServerResponse)=>{
  const m=/^\/(hg38|staging)\/([^/?]+)/.exec(q.url??''),f=m&&join(dir,'out',m[2]);
  if(!m||!f||!existsSync(f)){s.writeHead(404);s.end();return;}
  const h:Record<string,string>={'Access-Control-Allow-Origin':'*'};if(m[1]==='hg38')h[BAD]='Content-Range, Content-Length';
  if(q.method==='OPTIONS'){s.writeHead(204,{...h,'Access-Control-Allow-Headers':'Range'});s.end();return;}
  const b=readFileSync(f),r=/bytes=(\d+)-(\d+)/.exec(q.headers.range??'');
  if(!r){s.writeHead(200,{...h,'Content-Length':b.length});s.end(b);return;}
  const a=+r[1],e=Math.min(+r[2]+1,b.length);s.writeHead(206,{...h,'Content-Range':`bytes ${a}-${e-1}/${b.length}`,'Content-Length':e-a});s.end(b.subarray(a,e));
};
const results=new Map<number,{code:number;out:string;want:number}>();
beforeAll(async()=>{
  dir=realpathSync(mkdtempSync(join(tmpdir(),'gbguide-')));mkdirSync(join(dir,'out'));
  for(const n of ['genes.gff3','variants.vcf'])copyFileSync(FX+n,join(dir,n));copyFileSync(FX+'jbrowse/full.json',join(dir,'config.json'));copyFileSync(FX+'jbrowse/skips.json',join(dir,'skips.json'));
  srv=http.createServer(serve);await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));port=(srv.address() as AddressInfo).port;
  for(const [i,f] of FS.entries()){
    if(f.info!=='sh')continue;
    const lines=f.body.split('\n'),want=/^# exits (\d+)/.exec(lines[0])?.[1],cmds=lines.filter(l=>l.startsWith('genome-browser'));if(!cmds.length)continue;
    const out:string[]=[];let code=0;
    for(const l of cmds){code=await run(split(l).slice(1),{out:s=>out.push(s),err:s=>out.push(s),cwd:dir,connect:u=>u.hostname==='data.example.org'?{host:'127.0.0.1',port,tls:false}:{host:u.hostname,port:+u.port,tls:false}});}
    results.set(i,{code,out:out.join(''),want:want?+want:0});
  }
},60000);
afterAll(()=>{srv?.close();if(dir)rmSync(dir,{recursive:true,force:true});});

describe('genome browser guide',()=>{
  it('has the 14 sections in order',()=>{
    expect(guide.startsWith('# From files to a shared browser\n')).toBe(true);
    expect(h2.map(m=>m[1])).toEqual(SECTIONS);
  });
  it('names every prep flag',()=>{
    const s=section(2);for(const k of Object.keys(PREP))expect(s,k).toContain('`--'+k);
    expect(s).toContain('`-o`');
  });
  it('states the same --header scope as the CLI page, and the fixture demo mode builds first',()=>{
    const cli=read('docs/reference/genome-browser-cli.md'),row=(t:string)=>t.split('\n').find(l=>l.startsWith('| `--header'))!;
    for(const r of [row(guide),row(cli)]){expect(r).toContain('`--base` and `--config`');expect(r).toContain('origins (scheme, host and port)');}
    const sh=read('scripts/browser-fixtures.sh'),demo=sh.slice(sh.indexOf('if [ "$mode" = demo ]'));
    expect(demo.indexOf('npm run build:packages')).toBeGreaterThan(-1);
    expect(demo.indexOf('npm run build:packages')).toBeLessThan(demo.indexOf('genome-browser.mjs'));
  });
  it('quotes the benchmark numbers of the results file in the changelog',()=>{
    const j=JSON.parse(read('docs/genome-browser-benchmark-results-0.7.0.json')),line=read('CHANGELOG.md').split('\n').find(l=>l.includes('Release 2a gates'))!;
    const g=(n:string)=>j.gates.find((x:{name:string})=>x.name===n).value as number;
    expect(line).toContain(`(${g('prep 1,000,000-line GFF3 s').toFixed(1)} s,`);
    expect(line).toContain(`rows ${j.names.typeahead.ms.toFixed(1)} ms`);
    expect(line).toContain(`p95 ${j.headed.frames6['20pxPerBase'].pan.p95FrameMs.toFixed(1)} and ${j.headed.frames6['0.5pxPerBase'].pan.p95FrameMs.toFixed(1)} ms`);
    expect(read('docs/superpowers/specs/2026-12-06-genome-browser-ui.md')).toContain('highlight popover named `Highlight`');
    expect(read('docs/performance.md')).toContain('has no gate');
  });
  it('names every check and import flag',()=>{
    for(const k of Object.keys(CHECK))expect(section(4),k).toContain('`--'+k);
    for(const k of Object.keys(IMPORT))expect(section(12),k).toContain('`--'+k);
  });
  it('shows a read display config',()=>{
    const s=section(10),b=fences(s).find(f=>f.info==='json config')?.body??'';
    for(const t of ['sample-b.bam',"colorBy: 'tag'","colorTag: 'HP'",'pairs: true','quality: false',"junctions: 'on'","filterTag: 'RG:sample1'"])expect(b,t).toContain(t);
    for(const t of ['click','`g`','Lower','Height in px','Taller','Display','Color by','Group by','Sort at center','View as pairs','Shade by base quality','Show junctions','Hide secondary reads','Hide supplementary reads','Show soft clips','Minimum MAPQ'])expect(s,t).toContain(t);
    const rows=s.slice(s.indexOf('The menu of an alignment track holds these rows')).split('\n\n')[1]??'';
    for(const t of ['Color tag','Group tag','Allele at a position','Filters','Display','Lower','Taller'])expect(rows,t).toMatch(new RegExp('^- .*\\b'+t+'\\b','m'));
    expect(rows).toMatch(/^- Tag: the tag filter/m);
    expect(s).toContain('Grouping cleared');
  });
  it('shows the ideogram and the regions config, and the hg38 download command',()=>{
    const s=section(5),r=section(8),cy=fences(s).find(f=>f.body.includes("cytobands: 'https://data.example.org/cytoBand.txt'"));
    expect(cy?.info).toBe('json config');expect(s).toContain('curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz');
    const b=fences(r).find(f=>f.info==='json config')?.body??'';const loc=/locus: '([^']+)'/.exec(b)?.[1]??'';
    expect(loc.split(' ')).toHaveLength(3);
    for(const t of ['`browser.getLoci()`','`browser.setLoci(list)`','`loci`','`onLoci`','`browser-loci`','`,` and `.`','`Open beside`','100 px','8 regions','`groupContig`'])expect(r,t).toContain(t);
  });
  it('troubleshoots every code',()=>{
    const s=section(13),at=s.indexOf('### '),mid=s.indexOf('### ',at+4);
    expect(at).toBeGreaterThan(-1);expect(mid).toBeGreaterThan(at);
    const pages=s.slice(at,mid),checks=s.slice(mid);
    const codes=/export type ErrorCode=([^;]+);/.exec(read('src/formats/errors.ts'))![1].split('|').map(x=>x.trim().replace(/'/g,'')),names=/export type CheckName=([^;]+);/.exec(read('src/browser-cli/check.ts'))![1].split('|').map(x=>x.trim().replace(/'/g,''));
    expect(codes.length).toBe(8);expect(names.length).toBe(8);
    const row=(t:string,c:string)=>t.split('\n').find(l=>l.startsWith('| `'+c+'` |'));
    for(const [t,l] of [[pages,codes],[checks,names]] as [string,string[]][])for(const c of l){
      const r=row(t,c);expect(r,c).toBeDefined();const cells=r!.split('|').slice(1,-1).map(x=>x.trim());
      expect(cells.length,c).toBe(4);for(const x of cells)expect(x,c).not.toBe('');
    }
  });
  it('runs every sh block',()=>{
    const sh=FS.map((f,i)=>[f,i] as const).filter(([f])=>f.info==='sh'&&f.body.split('\n').some(l=>l.startsWith('genome-browser')));
    expect(sh.length).toBeGreaterThanOrEqual(8);
    for(const [,i] of sh){const r=results.get(i)!;expect(r.code,r.out).toBe(r.want);}
    expect([...results.values()].some(r=>r.want===1)).toBe(true);
  });
  it('matches every text block after an sh block',()=>{
    let n=0;
    for(const [i,f] of FS.entries()){
      const r=results.get(i);if(!r)continue;
      const nx=FS[i+1];expect(nx?.info,'a text block follows each run block').toBe('text');
      expect(guide.slice(f.end,nx.at).trim(),'only the text block sits between').toBe('');
      expect(norm(nx.body)).toBe(norm(r.out));n++;
    }
    expect(n).toBeGreaterThanOrEqual(8);
  });
  it('shows a BEDPE and SV example with arcs inside Write the config',()=>{
    const s=section(SECTIONS.indexOf('Write the config')),c=fences(s).filter(f=>f.info==='json config').map(f=>f.body).join('\n');
    for(const k of ['svs.vcf.gz','svs.mirror.bedpe.gz','arcs:'])expect(c,k).toContain(k);expect(s).toContain('`arcs`');expect(h2.length).toBe(SECTIONS.length);
  });
  it('shows a split-view example inside Regions side by side',()=>{
    const s=section(SECTIONS.indexOf('Regions side by side')),c=fences(s).filter(f=>f.info==='json config').map(f=>f.body).find(b=>b.includes('split-svs.vcf.gz'));
    expect(c).toBeDefined();expect(c).toContain('split-reads.bam');
    const loc=/locus:\s*'([^']*)'/.exec(c!)?.[1].split(' ')??[];expect(loc).toHaveLength(2);expect(loc[0]).toMatch(/^chrA:/);expect(loc[1]).toMatch(/^chrB:/);
  });
  it('shows a genotype track example inside Write the config',()=>{
    const s=section(SECTIONS.indexOf('Write the config')),c=fences(s).filter(f=>f.info==='json config').map(f=>f.body).join('\n');
    for(const k of ['cohort.vcf.gz','genotypes: true','sampleHeight: 4'])expect(c,k).toContain(k);
    expect(s).toContain('### Sample genotypes');for(const t of ['`genotypes`','`sampleHeight`','`genotypeView`','`Sort samples`','`Filter samples`'])expect(s,t).toContain(t);
  });
  it('loads every config block',async()=>{
    const cfgs=FS.filter(f=>f.info==='json config');expect(cfgs.length).toBeGreaterThanOrEqual(8);
    const bytes=(n:string)=>{for(const p of [join(dir,'out',n),FX+n,FX+'svs/'+n,FX+'gt/'+n])if(existsSync(p))return new Uint8Array(readFileSync(p));};
    let hits=0;
    vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
      hits++;let n=decodeURIComponent(String(url).replace(/\?.*$/,'').replace(/^.*\//,''));if(/^(liver|lung|brain)\.bw$/.test(n))n='signal.bw';
      if(!String(url).startsWith('https://data.example.org/'))return new Response('',{status:404});
      const SP:Record<string,string>={'split-reads.bam':'split/reads.bam','split-reads.bam.bai':'split/reads.bam.bai','split-svs.vcf.gz':'split/bnd.vcf.gz','split-svs.vcf.gz.tbi':'split/bnd.vcf.gz.tbi'},b=String(url).startsWith('https://data.example.org/table/')?new Uint8Array(readFileSync(join(dir,'table',n))):n==='sample-b.bam'?new Uint8Array(readFileSync(FX+'reads/reads.bam')):n==='sample-b.bam.bai'?new Uint8Array(readFileSync(FX+'reads/reads.bam.bai')):SP[n]?new Uint8Array(readFileSync(FX+SP[n])):bytes(n);
      if(!b)return new Response('',{status:404});
      const m=/bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('Range')||'');if(!m)return new Response(b as BlobPart,{status:200});
      const s=+m[1],e=Math.min(+m[2]+1,b.length);if(s>=b.length)return new Response('',{status:416});
      return new Response(b.subarray(s,e) as BlobPart,{status:206,headers:{'content-range':`bytes ${s}-${e-1}/${b.length}`}});
    });
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>new Proxy({} as Record<string,unknown>,{get:(t,k:string)=>k in t?t[k]:k==='measureText'?(s:string)=>({width:s.length*6}):()=>{},set:(t,k:string,v)=>{t[k]=v;return true;}}) as never);
    vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockImplementation(()=>870);
    // Mount a generated config with no VCF, BAM or sequence to supply fallback lengths.
    copyFileSync(FX+'chrom.sizes',join(dir,'ref.sizes'));
    const cwd=dir,err:string[]=[];
    expect(await run(['prep','--chrom-sizes','ref.sizes','-o','table','genes.gff3'],{cwd,out:()=>{},err:s=>err.push(s)}),err.join('')).toBe(0);
    const generated=JSON.parse(readFileSync(join(dir,'table/browser.json'),'utf8'));
    const base='https://data.example.org/table/';
    generated.assembly.chromSizes=base+generated.assembly.chromSizes;
    generated.names=base+generated.names;
    generated.tracks=generated.tracks.map((t:string)=>base+t);
    cfgs.push({info:'json config',at:0,end:0,body:JSON.stringify(generated)});
    for(const f of cfgs){
      const cfg=new Function('return ('+f.body+')')() as BrowserConfig,el=document.createElement('div');document.body.append(el);
      const errs:string[]=[];hits=0;
      const b=await createBrowser(el,{worker:false,...cfg});b.on('error',e=>errs.push(`${e.trackId??''}: ${e.message}`));
      let last=-1,idle=0;for(let t=0;t<200&&idle<6;t++){await new Promise(r=>setTimeout(r,25));if(hits===last)idle++;else{idle=0;last=hits;}}
      expect(errs,f.body).toEqual([]);b.destroy();el.remove();
    }
    vi.unstubAllGlobals();vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('File',NodeFile);vi.restoreAllMocks();
  },120000);
  it('follows the writing rules',()=>{
    expect(guide).not.toMatch(/[–—]/);
    expect(guide).not.toMatch(/\b(?:significant|robust|comprehensive|leverage|scoped|precisely|buildable|seamless|simply|just|easy|powerful)\b/i);
    expect(guide).not.toMatch(/\b(?:not|never|rather than)\b[^\n.]*\bbut\b|, not [a-z]/i);
    let text=guide;for(const f of [...FS].reverse())text=text.slice(0,f.at)+text.slice(f.end);
    const long:string[]=[];
    for(const line of text.split('\n')){
      if(/^\s*\|?[\s:|-]+\|?\s*$/.test(line)||/^#/.test(line))continue;
      for(const cell of line.startsWith('|')?line.split('|'):[line])for(const s of cell.replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').split(/(?<=[.!?:])\s+/))if(s.trim().split(/\s+/).filter(Boolean).length>30)long.push(s.trim());
    }
    expect(long).toEqual([]);
  });
  it('cites each host block',()=>{
    const hosts=FS.filter(f=>/^(nginx|caddy|apache|json s3)$/.test(f.info));
    expect(hosts.map(f=>f.info).sort()).toEqual(['apache','caddy','json s3','nginx']);
    const urls:Record<string,RegExp>={nginx:/nginx\.org/,caddy:/caddyserver\.com/,apache:/httpd\.apache\.org/,'json s3':/docs\.aws\.amazon\.com/};
    for(const f of hosts){const next=guide.slice(f.end).split('\n').find(l=>l.trim())??'';expect(next,f.info).toMatch(/\]\(https:\/\//);expect(next,f.info).toMatch(urls[f.info]);}
  });
  it('says that relative URLs resolve against the page and shows how to resolve them against the data folder',()=>{
    expect(guide).not.toContain('resolve against that folder');
    expect(guide).toContain('resolves against the URL of the page that calls `createBrowser`');
    const js=FS.find(f=>f.info==='js'&&f.body.includes('browser.json'));expect(js?.body).toContain('new URL(u, base)');expect(js?.body).toContain('t.url &&');expect(js?.body).toContain('createBrowser(el,');
    const ref=read('docs/reference/genome-browser.md');expect(ref).toContain('A string is always a URL, resolved against the page URL, as are the relative URLs of a `browser.json`');
    expect(read('README.md')).toMatch(/\| `@nuin\/genome-browser` \|[^\n]*`\/jbrowse`[^\n]*`genome-browser` command/);
    expect(ref).toContain('`genome-browser.global.js` carries the host inline and loads no extra file');
  });
  it('has a README row',()=>{
    expect(read('README.md')).toContain('| [Genome browser guide](docs/reference/genome-browser-guide.md) |');
  });
});
