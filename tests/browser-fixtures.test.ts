import {describe,expect,it} from 'vitest';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync,inflateRawSync} from 'node:zlib';
import {BamFile} from '../src/formats/bam';
const fx='tests/fixtures/browser',gen=(d:string)=>execFileSync('node',['scripts/browser-fixtures.mjs',d],{stdio:'pipe'});
/** Number of gzip members: each header is skipped, the deflate stream length comes from the inflater, then the 8-byte trailer. */
const members=(b:Buffer):number=>{let n=0,o=0;while(o<b.length){let e=o+10;const fl=b[o+3];if(fl&4)e+=2+b.readUInt16LE(e);for(const m of [8,16])if(fl&m)while(b[e++]!==0);if(fl&2)e+=2;const r=inflateRawSync(b.subarray(e),{info:true}) as unknown as {engine:{bytesWritten:number}};o=e+r.engine.bytesWritten+8;n++;}return n;};
/** Gzip bytes differ between zlib builds: compare the member count and the content, and plain files byte for byte. */
const same=(f:string,a:Buffer,b:Buffer):boolean=>f.endsWith('.gz')?members(a)===members(b)&&gunzipSync(a).equals(gunzipSync(b)):a.equals(b);
const walk=(d:string):string[]=>readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(d,e.name)):[join(d,e.name)]);
describe('browser fixtures',()=>{
  it('regenerates byte-identical text inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-'));
    try{
      gen(t);
      const names=readdirSync(t).filter(f=>!f.endsWith('.sam'));
      expect(names.length).toBeGreaterThan(10);
      for(const f of names)expect(readFileSync(join(t,f)).equals(readFileSync(join(fx,f))),f).toBe(true);
      const want=readFileSync(join(fx,'expected/sam.sha256'),'utf8').trim().split('\n').map(l=>l.split(/\s+/));
      expect(want.map(w=>w[1]).sort()).toEqual(['amp.sam','reads.sam']);
      for(const[h,f]of want)expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex'),f).toBe(h);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the r2a inputs byte for byte',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-r2a-')),d=join(fx,'r2a');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--r2a'],{stdio:'pipe'});
      const names=readdirSync(t).sort();
      expect(names).toEqual(['long.bed','long.vcf','multi.gff3.gz','noheader.txt','unsorted.bed','unsorted.bedgraph','unsorted.gff3','unsorted.gtf','unsorted.vcf']);
      for(const f of names)expect(same(f,readFileSync(join(t,f)),readFileSync(join(d,f))),f).toBe(true);
      const ex=readdirSync(join(d,'expected'));
      for(const f of names.filter(f=>f!=='multi.gff3.gz'))expect(ex,f).toContain(`sorted-${f}.txt`);
      expect(ex.filter(f=>f.startsWith('tabix-')).length).toBeGreaterThan(15);
      expect(walk(d).reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(600*1024);
      expect(readdirSync(join(fx,'jbrowse')).sort()).toEqual(['baseuri.json','folders.json','full.json','multi.json','session.json','shorthand.json','skips.json','suffix.json','two-assemblies.json']);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the reads inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-reads-')),d=join(fx,'reads');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--reads',join(fx,'ref.fa')],{stdio:'pipe'});
      expect(readdirSync(t).sort()).toEqual(['expected','reads.sam']);
      expect(readdirSync(join(t,'expected'))).toEqual(['planted.json']);
      expect(readFileSync(join(t,'expected/planted.json')).equals(readFileSync(join(d,'expected/planted.json')))).toBe(true);
      const[h,f]=readFileSync(join(d,'expected/sam.sha256'),'utf8').trim().split(/\s+/);
      expect(f).toBe('reads.sam');
      expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex')).toBe(h);
      expect(readdirSync(d).sort()).toEqual(['expected','reads.bam','reads.bam.bai']);
      expect(readdirSync(join(d,'expected')).sort()).toEqual(['depth-del.txt','depth-ins.txt','depth-snv.txt','planted.json','sam.sha256']);
      expect(walk(d).reduce((a,x)=>a+statSync(x).size,0)).toBeLessThan(400*1024);
      const p=JSON.parse(readFileSync(join(d,'expected/planted.json'),'utf8'));
      expect(p.seed).toBe(20261207);
      expect(p.junctions.map((j:{count:number})=>j.count)).toEqual([41,12,5]);
      expect(p.zfzb.reads).toHaveLength(20);expect(p.qualStar.reads).toHaveLength(5);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('takes the --reads value out of the positional search',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-args-')),ref=join(fx,'ref.fa'),before=readFileSync(ref);
    try{
      for(const[i,a]of[[0,['--reads',ref,join(t,'a')]],[1,[join(t,'b'),'--reads',ref]]] as [number,string[]][]){
        execFileSync('node',['scripts/browser-fixtures.mjs',...a],{stdio:'pipe'});
        expect(readdirSync(join(t,i?'b':'a')).sort(),String(i)).toEqual(['expected','reads.sam']);
      }
      expect(readFileSync(ref).equals(before)).toBe(true);
      expect(()=>execFileSync('node',['scripts/browser-fixtures.mjs','--reads',ref],{stdio:'pipe'})).toThrow();
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('regenerates the mods inputs',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-mods-')),d=join(fx,'mods');
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--mods',join(fx,'ref.fa')],{stdio:'pipe'});
      expect(readdirSync(t).sort()).toEqual(['mods-other.sam','mods.sam']);
      const sums=readFileSync(join(d,'expected/sam.sha256'),'utf8').trim().split('\n').map(l=>l.split(/\s+/));
      expect(sums.map(x=>x[1])).toEqual(['mods.sam','mods-other.sam']);
      for(const [h,f] of sums)expect(createHash('sha256').update(readFileSync(join(t,f))).digest('hex'),f).toBe(h);
      expect(readdirSync(d).sort()).toEqual(['expected','mods-other.bam','mods-other.bam.bai','mods.bam','mods.bam.bai']);
      expect(readdirSync(join(d,'expected')).sort()).toEqual(['columns.json','mpileup.txt','sam.sha256']);
      const mp=readFileSync(join(d,'expected/mpileup.txt'),'utf8').trim().split('\n');expect(mp).toHaveLength(110);
      expect(mp.flatMap(l=>[...l.split('\t')[4].matchAll(/\[[^\]]*\]/g)].flatMap(m=>[...m[0].matchAll(/([+-])(\(\d+\)|[A-Za-z])(\d+)/g)]))).toHaveLength(27);
      expect(JSON.parse(readFileSync(join(d,'expected/columns.json'),'utf8')).columns).toHaveLength(6);
      expect(walk(d).reduce((a,x)=>a+statSync(x).size,0)).toBeLessThan(64*1024);
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('takes the --mods value out of the positional search',()=>{
    const t=mkdtempSync(join(tmpdir(),'bf-args-')),ref=join(fx,'ref.fa'),before=readFileSync(ref);
    try{
      for(const[i,a]of[[0,['--mods',ref,join(t,'a')]],[1,[join(t,'b'),'--mods',ref]]] as [number,string[]][]){
        execFileSync('node',['scripts/browser-fixtures.mjs',...a],{stdio:'pipe'});
        expect(readdirSync(join(t,i?'b':'a')).sort(),String(i)).toEqual(['mods-other.sam','mods.sam']);
      }
      expect(readFileSync(ref).equals(before)).toBe(true);
      expect(()=>execFileSync('node',['scripts/browser-fixtures.mjs','--mods',ref],{stdio:'pipe'})).toThrow();
    }finally{rmSync(t,{recursive:true,force:true})}
  },60000);
  it('keeps reads.bam and the depth tables in step with planted.json',async()=>{
    const d=join(fx,'reads'),p=JSON.parse(readFileSync(join(d,'expected/planted.json'),'utf8')),td=new TextDecoder();
    expect([p.pairs.count,p.pairs.mapq0,p.snv.carriers,p.snv.readsOver,p.deletion.carriers,p.deletion.readsOver]).toEqual([1200,24,12,31,12,26]);
    expect(Object.values(p.pairClasses).map((c:any)=>c.pairs)).toEqual([10,10,10,10,10,10,10]);
    expect(Object.keys(p.pairClasses)).toHaveLength(7);
    expect(p.deletion.ref).toMatch(/^[ACGT]{14}$/);expect(p.deletion.ref).toHaveLength(p.deletion.length);
    expect(p.insertions.len3.seqs.map((x:string)=>x.length)).toEqual(Array(9).fill(3));expect(p.insertions.len2.seqs.map((x:string)=>x.length)).toEqual(Array(3).fill(2));
    const bam=new BamFile(new Uint8Array(readFileSync(join(d,'reads.bam'))),new Uint8Array(readFileSync(join(d,'reads.bam.bai'))));
    const refs=await bam.contigs(),rs:{c:string;name:string;start:number;end:number;flag:number;mapq:number;ops:[number,number][];seq:string}[]=[];
    for(const c of refs){
      const b=await bam.read(c.name,0,c.length);
      for(let i=0;i<b.n;i++){
        const ops:[number,number][]=[];for(let k=b.cigarOff[i];k<b.cigarOff[i+1];k++)ops.push([b.cigar[k]>>>4,b.cigar[k]&15]);
        rs.push({c:c.name,name:td.decode(b.names.subarray(b.nameOff[i],b.nameOff[i+1])).replace(/\0$/,''),start:b.start[i],end:b.end[i],flag:b.flag[i],mapq:b.mapq[i],ops,seq:td.decode(b.seq.subarray(b.seqOff[i],b.seqOff[i+1]))});
      }
    }
    expect(rs.length).toBe(p.reads);
    const pr=rs.filter(r=>r.c==='chr1'&&/^p\d{4}$/.test(r.name));
    expect(pr).toHaveLength(2*p.pairs.count);expect(new Set(pr.map(r=>r.name)).size).toBe(p.pairs.count);expect(pr.filter(r=>r.mapq===0)).toHaveLength(2*p.pairs.mapq0);
    // base at a 1-based column and whether a read holds an insertion or deletion
    const at=(r:typeof rs[0],col:number)=>{let q=0,x=r.start;for(const[l,o]of r.ops){if(o===0||o===7||o===8){if(col-1<x+l)return col-1>=x?r.seq[q+col-1-x]:'';x+=l;q+=l}else if(o===1||o===4)q+=l;else if(o===2||o===3){if(col-1<x+l&&col-1>=x)return '-';x+=l}}return ''};
    const snv=pr.filter(r=>r.start<=p.snv.pos-1&&r.end>p.snv.pos-1);
    expect(snv).toHaveLength(p.snv.readsOver);expect(snv.filter(r=>at(r,p.snv.pos)===p.snv.alt)).toHaveLength(p.snv.carriers);
    const del=pr.filter(r=>r.start<p.deletion.start-1&&r.end>p.deletion.end&&!r.ops.some(x=>x[1]===1));
    expect(del).toHaveLength(p.deletion.readsOver);
    const dc=del.filter(r=>r.ops.some(x=>x[1]===2&&x[0]===p.deletion.length));expect(dc).toHaveLength(p.deletion.carriers);expect(dc.map(r=>r.name).length).toBe(p.deletion.carriers);
    const ins=pr.filter(r=>r.ops.some(x=>x[1]===1)),ls=(n:number)=>ins.filter(r=>r.ops.find(x=>x[1]===1)![0]===n);
    expect([ls(3).length,ls(2).length]).toEqual([p.insertions.len3.count,p.insertions.len2.count]);
    const got=(n:number)=>ls(n).map(r=>{let q=0;for(const[l,o]of r.ops){if(o===1)return r.seq.slice(q,q+l);if(o===0||o===4)q+=l}return ''}).sort(),want=(a:string[])=>[...a].sort();
    expect(got(3)).toEqual(want(p.insertions.len3.seqs));expect(got(2)).toEqual(want(p.insertions.len2.seqs));
    for(const[k,c]of Object.entries<any>(p.pairClasses))expect(new Set(rs.filter(r=>c.names.includes(r.name)).map(r=>r.name)).size,k).toBe(10);
    for(const[f,from,to]of[['depth-snv.txt',2951,3050],['depth-ins.txt',5951,6050],['depth-del.txt',8951,9064]] as [string,number,number][]){
      const rows=readFileSync(join(d,'expected',f),'utf8').trim().split('\n').map(l=>l.split('\t'));
      const want=rows.map(r=>[r[0],+r[1],+r[2]]),refs1=rs.filter(r=>r.c==='chr1'&&!(r.flag&(4|0x200|0x400)));
      const cnt=rows.map(([,c])=>{let n=0;for(const r of refs1){if(r.start>+c-1||r.end<=+c-1)continue;const a=at(r,+c);if(a&&a!=='-')n++}return n});
      expect(want.map(w=>w[0]).every(x=>x==='chr1'),f).toBe(true);expect(want[0][1],f).toBe(from);expect(want.at(-1)![1],f).toBe(to);
      expect(want.map(w=>w[2]),f).toEqual(cnt);
    }
  },60000);
  it('compares gzip fixtures by member count and content, plain files by bytes',()=>{
    const p=Buffer.from('a\tb\n'.repeat(500)),one=gzipSync(p,{level:9}),two=Buffer.concat([gzipSync(p.subarray(0,10)),gzipSync(p.subarray(10))]),other=gzipSync(p,{level:1});
    expect(members(one)).toBe(1);expect(members(two)).toBe(2);expect(members(Buffer.concat([two,one]))).toBe(3);
    const stamped=Buffer.from(one);stamped[8]=stamped[8]===2?4:2;stamped[9]=3;
    expect(same('a.gz',one,stamped)).toBe(true);expect(same('a.gz',one,other)).toBe(true);
    expect(same('a.gz',one,two)).toBe(false);expect(same('a.gz',one,gzipSync(Buffer.from('x')))).toBe(false);
    expect(same('a.txt',p,Buffer.from(p))).toBe(true);expect(same('a.txt',p,Buffer.concat([p,Buffer.from('\n')]))).toBe(false);
  });
  it('keeps the fixture set under 3 MB',()=>{
    const fs=walk(fx).filter(f=>!f.endsWith('.sam'));
    expect(fs.reduce((a,f)=>a+statSync(f).size,0)).toBeLessThan(3*1024*1024);
  });
});
describe('svs fixtures',()=>{
  const D=join(fx,'svs'),P=()=>JSON.parse(readFileSync(join(D,'planted.json'),'utf8')),txt=(f:string)=>readFileSync(join(D,f),'utf8'),sha=(f:string)=>createHash('sha256').update(readFileSync(join(D,f))).digest('hex');
  it('holds 11 files under 64 KiB in all, with the planted sha256 of both text inputs',()=>{
    const p=P(),names=readdirSync(D).sort();
    expect(names).toEqual(['planted.json','svs.bedpe','svs.bedpe.gz','svs.bedpe.gz.tbi','svs.mirror.bedpe.gz','svs.mirror.bedpe.gz.tbi','svs.query.txt','svs.vcf','svs.vcf.gz','svs.vcf.gz.tbi','svs.windows.txt']);
    expect(names.reduce((a,f)=>a+statSync(join(D,f)).size,0)).toBeLessThan(65536);
    expect(p.sha256).toEqual({'svs.vcf':sha('svs.vcf'),'svs.bedpe':sha('svs.bedpe')});
    expect(p.contigs).toEqual({chr1:40000,chr2:12000});
  });
  it('ties every planted VCF record to a line of the bcftools text',()=>{
    const p=P(),q=txt('svs.query.txt').trim().split('\n').map(l=>l.split('\t')),data=txt('svs.vcf').split('\n').filter(l=>l&&l[0]!=='#');
    expect(p.vcf.length).toBe(data.length);expect(q.length).toBe(data.length);expect(data.length).toBeGreaterThanOrEqual(30);
    for(const r of p.vcf)expect(q.some(l=>l[0]===r.contig&&+l[1]===r.pos&&l[2]===r.id),r.id).toBe(true);
    for(const id of ['del1','del2imp','dup1','inv1','ins1','ins2','fA1','fA2','fB1','fB2','fC1','fC2','fD1','fD2','far1','far2','x1','x2','nomate','orphan','two','impbnd','sR1','sL1','sL2','sR2','delneg','delboth','alias','unplaced','tel','ctg','twoalt','lenpos','lenneg','multi','dl1','dl2'])expect(p.vcf.some((r:any)=>r.id===id),id).toBe(true);
  });
  it('lists 6 windows and a tabix output of each of the 3 indexed files for each window',()=>{
    const p=P(),w=txt('svs.windows.txt').split('\n').filter(l=>l.startsWith('## '));
    expect(p.windows).toHaveLength(6);
    for(const f of ['svs.vcf.gz','svs.bedpe.gz','svs.mirror.bedpe.gz'])for(const x of p.windows)expect(w,`${f} ${x}`).toContain(`## ${f} ${x}`);
    expect(w).toHaveLength(18);
  });
  it('window (d): the plain BEDPE prints nothing and the mirror prints row p2',()=>{
    const p=P(),sec=(f:string,x:string)=>{const L=txt('svs.windows.txt').split('\n'),i=L.indexOf(`## ${f} ${x}`);let j=i+1;while(j<L.length&&!L[j].startsWith('## '))j++;return L.slice(i+1,j).filter(Boolean)};
    expect(sec('svs.bedpe.gz',p.windows[3])).toEqual([]);
    const m=sec('svs.mirror.bedpe.gz',p.windows[3]);expect(m).toHaveLength(1);expect(m[0].split('\t')[6]).toBe('p2');
  });
  it('plants the deletion-like pair and its BEDPE row with equal feet 1000 and 5000',()=>{
    const p=P(),f=(id:string)=>[...p.vcf.find((r:any)=>r.id===id).feet].sort((a:number,b:number)=>a-b);
    expect(f('dl1')).toEqual([1000,5000]);expect(f('dl2')).toEqual([1000,5000]);
    const line=txt('svs.bedpe').split('\n').findIndex(l=>l.startsWith('chr1\t999\t1000\tchr1\t5000\t5001'))+1,row=p.bedpe.find((r:any)=>r.line===line);
    expect(line).toBeGreaterThan(0);expect(row.feet).toEqual([1000,5000]);
  });
});
describe('gt fixtures',()=>{
  const D=join(fx,'gt'),P=()=>JSON.parse(readFileSync(join(D,'planted.json'),'utf8')),txt=(f:string)=>readFileSync(join(D,f),'utf8'),sha=(f:string)=>createHash('sha256').update(readFileSync(join(D,f))).digest('hex');
  const dataLines=(s:string)=>s.split('\n').map(l=>l.replace(/\r$/,'')).filter(l=>l&&l[0]!=='#');
  it('holds 12 files under 512 KiB in all, with the planted sha256 of the 4 text files',()=>{
    const p=P(),names=readdirSync(D).sort();
    expect(names).toEqual(['classes.txt','cohort.query.txt','cohort.vcf.gz','cohort.vcf.gz.tbi','dup.vcf','gt.query.txt','gt.vcf','gt.vcf.gz','gt.vcf.gz.tbi','none.vcf','odd.vcf','planted.json']);
    expect(names.reduce((a,f)=>a+statSync(join(D,f)).size,0)).toBeLessThan(524288);
    expect(p.sha256).toEqual({'gt.vcf':sha('gt.vcf'),'odd.vcf':sha('odd.vcf'),'none.vcf':sha('none.vcf'),'dup.vcf':sha('dup.vcf')});
  });
  it('ties every planted record of gt.vcf to its bcftools text',()=>{
    const p=P(),q=txt('gt.query.txt').trim().split('\n').map(l=>l.split('\t')),data=dataLines(txt('gt.vcf'));
    expect(p.records.length).toBe(data.length);expect(data.length).toBeGreaterThanOrEqual(30);
    expect(p.samples.length).toBeGreaterThanOrEqual(10);
    for(const[i,r]of p.records.entries()){
      expect(data[i].split('\t').slice(0,3).join(' ')).toBe(`chr1 ${r.pos} ${r.id}`);
      const rows=q.filter(l=>+l[0]===r.pos);expect(rows.length,r.id).toBe(p.samples.length);
      expect(rows.map(l=>l[1]),r.id).toEqual(p.samples);
    }
    for(const id of['gtnot1st','nogt','star','del1','bnd1','bnd2','tri','short'])expect(p.records.some((r:{id:string})=>r.id===id)||p.moved.includes(id),id).toBe(true);
  });
  it('names the sentinels and the moved rows',()=>{
    const p=P(),g=dataLines(txt('gt.vcf')).map(l=>l.split('\t')[2]),o=dataLines(txt('odd.vcf')).map(l=>l.split('\t')[2]);
    expect(p.samples).toContain('ZZ_SENTINEL_A');expect(p.samples).toContain('ZZ_SENTINEL_B');
    expect(txt('odd.vcf').startsWith('##fileformat=VCFv4.4\n')).toBe(true);expect(txt('gt.vcf').startsWith('##fileformat=VCFv4.3\n')).toBe(true);
    expect(p.moved.length).toBeGreaterThan(0);
    for(const id of p.moved){expect(o,id).toContain(id);expect(g,id).not.toContain(id)}
    expect(o.length).toBeGreaterThanOrEqual(p.moved.length);
    expect(p.odd.length).toBeGreaterThan(0);for(const c of p.odd){expect(o).toContain(c.id);expect(typeof c.gt).toBe('string')}
    expect(dataLines(txt('none.vcf')).length).toBe(3);expect(dataLines(txt('none.vcf'))[0].split('\t').length).toBe(8);
    const dh=txt('dup.vcf').split('\n').find(l=>l.startsWith('#CHROM'))!.split('\t');
    expect(dh.slice(9)).toEqual(['ZZ_SENTINEL_A','ZZ_SENTINEL_A']);expect(dataLines(txt('dup.vcf')).length).toBe(3);
  });
  it('plants a cohort record past one BGZF block',()=>{
    const p=P(),t=gunzipSync(readFileSync(join(D,'cohort.vcf.gz'))).toString('latin1'),lines=t.split('\n'),data=lines.filter(l=>l&&l[0]!=='#');
    expect(data.length).toBe(200);expect(p.cohort.samples).toBe(1000);expect(p.cohort.records).toBe(200);
    expect(lines.find(l=>l.startsWith('#CHROM'))!.split('\t').length).toBe(9+1000);
    const sp=data.find(l=>l.split('\t')[2]===p.cohort.spanning)!;expect(sp.length+1).toBeGreaterThan(65280);
    expect(data.filter(l=>l.split('\t')[8]==='GT').length).toBeGreaterThan(100);expect(data.some(l=>l.split('\t')[8]==='GT:AD:DP:GQ:PL')).toBe(true);
    expect(members(readFileSync(join(D,'cohort.vcf.gz')))).toBeGreaterThan(2);
    const q=txt('cohort.query.txt').trim().split('\n');expect(q.length).toBe(1000*p.cohort.queried.length);
  });
  it('lists a section per GT keyword in classes.txt',()=>{
    const p=P(),L=txt('classes.txt').split('\n').filter(Boolean),heads=L.filter(l=>l.startsWith('## '));
    expect(heads.length).toBeGreaterThanOrEqual(4);
    for(const l of L)if(!l.startsWith('## '))expect(p.samples,l).toContain(l);
    expect(L[0].startsWith('## ')).toBe(true);
  });
});
describe('split fixtures',()=>{
  const D=join(fx,'split'),P=()=>JSON.parse(readFileSync(join(D,'planted.json'),'utf8')),txt=(f:string)=>readFileSync(join(D,f),'utf8'),sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
  const bam=async(f:string)=>{const b=new BamFile(new Uint8Array(readFileSync(join(D,f))),new Uint8Array(readFileSync(join(D,f+'.bai')))),cs=await b.contigs(),td=new TextDecoder(),rs:{name:string;flag:number;mate:string;pos:number;tags:string[]}[]=[];
    for(const c of cs){const r=await b.read(c.name,0,c.length);for(let i=0;i<r.n;i++)rs.push({name:td.decode(r.names.subarray(r.nameOff[i],r.nameOff[i+1])).replace(/\0$/,''),flag:r.flag[i],mate:r.mateRef[i]<0?'*':cs[r.mateRef[i]].name,pos:r.matePos[i]+1,tags:b.tagsText(r,i)})}
    return {names:cs.map(c=>c.name),rs}};
  const vcf=(f:string)=>gunzipSync(readFileSync(join(D,f))).toString('utf8'),data=(t:string)=>t.split('\n').filter(l=>l&&l[0]!=='#').map(l=>l.split('\t'));
  const info=(s:string)=>Object.fromEntries(s.split(';').map(x=>{const i=x.indexOf('=');return i<0?[x,'']:[x.slice(0,i),x.slice(i+1)]}));
  const view=()=>txt('reads.view.txt').trim().split('\n').map(l=>l.split('\t')),by=(n:string)=>view().filter(v=>v[0]===n),num=(n:number)=>n.toLocaleString('en-US');
  it('holds the 17 files with the planted sha256 values',()=>{
    const p=P(),names=readdirSync(D).sort(),t=mkdtempSync(join(tmpdir(),'bfs-'));
    expect(names).toEqual(['bnd.query.txt','bnd.vcf.gz','bnd.vcf.gz.tbi','pairs.bedpe.gz','pairs.bedpe.gz.tbi','planted.json','reads.bam','reads.bam.bai','reads.view.txt','ref.fa','ref.fa.fai','rev.bam','rev.bam.bai','svs.query.txt','svs.vcf.gz','svs.vcf.gz.tbi','windows.txt']);
    expect(names.reduce((a,f)=>a+statSync(join(D,f)).size,0)).toBeLessThan(100*1024);
    try{
      execFileSync('node',['scripts/browser-fixtures.mjs',t,'--split'],{stdio:'pipe'});
      expect(Object.keys(p.sha256).sort()).toEqual(['bnd.vcf','pairs.bedpe','reads.sam','ref.fa','rev.sam','svs.vcf']);
      for(const k of Object.keys(p.sha256))expect(p.sha256[k],k).toBe(sha(readFileSync(join(t,k))));
      expect(readFileSync(join(D,'ref.fa')).equals(readFileSync(join(t,'ref.fa')))).toBe(true);
      for(const [g,f] of [['bnd.vcf.gz','bnd.vcf'],['svs.vcf.gz','svs.vcf'],['pairs.bedpe.gz','pairs.bedpe']])expect(gunzipSync(readFileSync(join(D,g))).toString('utf8'),g).toBe(readFileSync(join(t,f),'utf8'));
    }finally{rmSync(t,{recursive:true,force:true})}
  });
  it('ties each planted read to its samtools view line: FLAG, RNEXT, PNEXT and SA:Z',async()=>{
    const p=P(),v=view(),{rs}=await bam('reads.bam');
    expect(v.length).toBe(34);expect(rs.length).toBe(34);
    v.forEach((l,i)=>{expect(rs[i].name).toBe(l[0]);expect(rs[i].flag).toBe(+l[1]);expect(rs[i].mate).toBe(l[6]==='='?l[2]:l[6]);expect(rs[i].pos).toBe(+l[7])});
    const F=[[97,145],[97,145],[97,145],[65,129],[81,161],[113,177]],tg=(n:string)=>rs.filter(r=>r.name===n);
    expect(p.reads.cross.length).toBe(6);
    p.reads.cross.forEach((n:string,k:number)=>{
      const a=by(n),t=tg(n);expect(a.length,n).toBe(2);expect(a[0][2]).not.toBe(a[1][2]);
      expect(a.map(l=>+l[1]),n).toEqual(F[k]);
      expect((F[k][0]&32),n).toBe((F[k][1]&16)*2);expect(F[k][1]&32).toBe((F[k][0]&16)*2);
      for(const r of t)expect(r.tags.some(x=>x.startsWith('MC:Z:')),n).toBe(k<3);
    });
    expect(p.reads.split.length).toBe(6);
    for(const n of p.reads.split){
      const a=by(n),t=tg(n);expect(a.length,n).toBe(2);
      expect(a.filter(l=>+l[1]&2048).length,n).toBe(1);
      const sa=t.map(r=>r.tags.find(x=>x.startsWith('SA:Z:')));
      for(let i=0;i<2;i++){const f=sa[i]!.slice(5).split(',');expect(f[0]).toBe(a[1-i][2]);expect(+f[1]).toBe(+a[1-i][3])}
    }
    expect(p.reads.far.length).toBe(4);
    for(const n of p.reads.far){const a=by(n);expect(a.length,n).toBe(2);for(const l of a){expect(l[6]).toBe('=');expect(Math.abs(+l[8])).toBeGreaterThan(11000)}}
    const [x,y]=p.reads.shared.map((n:string)=>by(n).map(l=>l[2]+':'+l[3]).join(' '));
    expect(p.reads.shared.length).toBe(2);expect(x).toBe(y);
  });
  it('ties each planted record to its bcftools query line: SVTYPE, END, SVLEN, CIPOS, CIEND, MATEID, EVENT',()=>{
    const p=P(),K=['SVTYPE','END','SVLEN','MATEID','EVENT','CIPOS','CIEND'],mates:Record<string,string>={};
    for(const [f,q,n] of [['bnd.vcf.gz','bnd.query.txt',8],['svs.vcf.gz','svs.query.txt',9]] as [string,string,number][]){
      const d=data(vcf(f)),Q=txt(q).trim().split('\n').map(l=>l.split('\t'));
      expect(d.length).toBe(n);expect(Q.length).toBe(n);
      d.forEach((r,i)=>{
        expect(Q[i].slice(0,3)).toEqual(r.slice(0,3));const kv=info(r[7]);
        K.forEach((k,j)=>expect(Q[i][5+j],r[2]+k).toBe(kv[k]??'.'));
        const m=/[[\]]([^:[\]]+):(\d+)[[\]]/.exec(r[4]);
        if(m&&!m[1].startsWith('<')){
          const [a,b]=(kv.CIPOS??'0,0').split(',').map(Number),half=Math.max(500,Math.max(Math.abs(a),Math.abs(b))+100),at=Math.max(1,+m[2]);
          mates[r[2]==='.'?r[0]+':'+num(+r[1]):r[2]]=m[1]+':'+num(Math.max(1,at-half+1))+'-'+num(at+half);
        }
      });
    }
    const b=data(vcf('bnd.vcf.gz')),kv=b.map(r=>info(r[7]));
    expect(p.bnd.length).toBe(8);
    expect(p.bnd.map((e:{id:string})=>e.id)).toEqual(b.map(r=>r[2]));
    p.bnd.forEach((e:{id:string;mate:string;form:string;imprecise:boolean},i:number)=>{
      const a=b[i][4],form=/^[^[\]]/.test(a)?(a.includes('[')?'t[p[':'t]p]'):(a[0]==='['?'[p[t':']p]t');
      expect(e.form,e.id).toBe(form);expect(e.mate).toBe(kv[i].MATEID);expect(e.imprecise).toBe('IMPRECISE' in kv[i]);
    });
    expect(p.bnd.filter((e:{imprecise:boolean})=>e.imprecise).length).toBe(2);
    const ev=new Map<string,string[]>();b.forEach((r,i)=>ev.set(kv[i].EVENT,[...(ev.get(kv[i].EVENT)??[]),r[2]]));
    expect(ev.size).toBe(4);for(const ids of ev.values())expect(ids.length).toBe(2);
    expect(Object.keys(p.mates).length).toBe(10);expect(Object.keys(p.mates).sort()).toEqual(['bndA1','bndA2','bndA3','bndA4','bndB1','bndB2','bndB3','bndB4','bnd1','chrA:16,000'].sort());
    for(const k of Object.keys(p.mates))expect(p.mates[k],k).toBe(mates[k]);
    expect(p.mates.bndA1).toBe('chrB:11,501-12,500');expect(p.mates.bnd1).toBe('chrB:2,501-3,500');expect(p.mates['chrA:16,000']).toBe('chrB:4,501-5,500');
  });
  it('lists in windows.txt the rows tabix returns for each planted window',()=>{
    const p=P(),L=txt('windows.txt').split('\n').filter(Boolean),secs:{h:string;ids:string[]}[]=[];
    for(const l of L){if(l.startsWith('## '))secs.push({h:l.slice(3),ids:[]});else secs[secs.length-1].ids.push(l.split('\t')[secs[secs.length-1].h.startsWith('pairs')?6:2])}
    expect(p.windows.length).toBe(13);expect(secs.length).toBe(13);
    p.windows.forEach((w:{file:string;locus:string;ids:string[]},i:number)=>{expect(secs[i].h).toBe(w.file+' '+w.locus);expect(secs[i].ids,w.locus).toEqual(w.ids)});
  });
  it('orders the @SQ lines of rev.bam chrB then chrA and keeps the read names of reads.bam',async()=>{
    const a=await bam('reads.bam'),b=await bam('rev.bam');
    expect(a.names).toEqual(['chrA','chrB']);expect(b.names).toEqual(['chrB','chrA']);
    expect(b.rs.map(r=>r.name).sort()).toEqual(a.rs.map(r=>r.name).sort());
  });
  it('puts every record of svs.vcf.gz on chrA',()=>{
    const d=data(vcf('svs.vcf.gz')),t=gunzipSync(readFileSync(join(D,'svs.vcf.gz.tbi')));
    expect(d.length).toBe(9);for(const r of d)expect(r[0]).toBe('chrA');
    expect(t.readInt32LE(4)).toBe(1);expect(t.readInt32LE(32)).toBe(5);expect(t.subarray(36,41).toString('latin1')).toBe('chrA\0');
    expect(d.find(r=>r[2]==='bnd1')![4]).toContain('chrB');
  });
  it('names both sentinels as reads of reads.bam',async()=>{
    const p=P(),{rs}=await bam('reads.bam');
    expect(p.sentinels).toEqual(['ZZ_READ_A','ZZ_READ_B']);
    expect(p.reads.cross).toContain('ZZ_READ_A');expect(p.reads.split).toContain('ZZ_READ_B');
    expect(rs.filter(r=>r.name==='ZZ_READ_A').length).toBe(2);expect(rs.filter(r=>r.name==='ZZ_READ_B').length).toBe(2);
    expect(by('ZZ_READ_A').map(l=>l[2]).sort()).toEqual(['chrA','chrB']);
  });
});
