// @vitest-environment node
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {describe,expect,it} from 'vitest';
import {BgzfWriter,EOF,bgzf,crc32} from '../src/browser-cli/bgzf-write';
import {IndexBuilder,depthFor,metaBin,reg2bin,type Preset} from '../src/browser-cli/index-write';
import {blockSize,inflate,type BlockSource} from '../src/genome/bgzf';
import {queryLines,readIndex,vcfSpan} from '../src/genome/tabix';

const fx=join(__dirname,'fixtures/browser/r2a/expected'),utf8=(s:string)=>new TextEncoder().encode(s),txt=(b:Uint8Array)=>new TextDecoder().decode(b);
const cat=(p:Uint8Array[])=>{const o=new Uint8Array(p.reduce((n,x)=>n+x.length,0));let q=0;for(const x of p){o.set(x,q);q+=x.length;}return o;};
// mulberry32: the seeded generator of the random tests.
const rng=(a:number)=>()=>{a=a+0x6d2b79f5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
const src=(b:Uint8Array):BlockSource=>({read:async(s,e)=>b.subarray(s,Math.min(e,b.length))});
const blocks=(b:Uint8Array)=>{const o:[number,number][]=[];for(let p=0;p<b.length;){const sz=blockSize(b,p);if(!sz)throw new Error(`no BGZF block at ${p}`);o.push([p,sz]);p+=sz;}return o;};
const write=(lines:Uint8Array[])=>{const p:Uint8Array[]=[],seen:[number,number,Uint8Array][]=[],v:[number,number][]=[],w=new BgzfWriter(b=>{p.push(b);},(o,s,f)=>{seen.push([o,s,f]);});for(const l of lines){const a=w.line(l);v.push([a,w.voff()]);}w.end();return {out:cat(p),seen,v};};
const presetOf=(name:string):Preset=>/\.vcf$/.test(name)?'vcf':/\.(bed|bedgraph)$/.test(name)?'bed':'gff';
const span=(p:Preset,f:string[]):[number,number]=>{if(p==='vcf')return vcfSpan(f);const s=p==='bed'?+f[1]:+f[3]-1,e=p==='bed'?+f[2]:+f[4];return [s,Math.max(e,s+1)];};
interface Built{name:string;preset:Preset;gz:Uint8Array;ib:IndexBuilder;contigs:string[];recs:{line:string;contig:string;s:number;e:number}[]}
function build(name:string,text:string):Built {
  const preset=presetOf(name),lines=text.split('\n');if(lines[lines.length-1]==='')lines.pop();
  const contigs:string[]=[];for(const l of lines)if(l[0]!=='#'){const c=l.slice(0,l.indexOf('\t'));if(!contigs.includes(c))contigs.push(c);}
  const p:Uint8Array[]=[],w=new BgzfWriter(b=>{p.push(b);}),ib=new IndexBuilder(preset,contigs),recs:Built['recs']=[];
  for(const l of lines){const v=w.line(utf8(l));if(l[0]==='#')continue;const f=l.split('\t'),[s,e]=span(preset,f);ib.add(contigs.indexOf(f[0]),s,e,v,w.voff());recs.push({line:l,contig:f[0],s,e});}
  w.end();return {name,preset,gz:cat(p),ib,contigs,recs};
}
const inputs=readdirSync(fx).filter(f=>f.startsWith('sorted-')).map(f=>f.slice(7,-4)).sort();
const regions=readdirSync(fx).filter(f=>f.startsWith('tabix-')).sort().map(f=>{const m=/^tabix-(.+)-([^-_]+)_(\d+)-(\d+)\.txt$/.exec(f)!;return {file:f,name:m[1],contig:m[2],start:+m[3],end:+m[4],text:readFileSync(join(fx,f),'utf8')};});
const fixture=(name:string)=>build(name,readFileSync(join(fx,`sorted-${name}.txt`),'utf8'));
const isLong=(name:string)=>name.startsWith('long.');
const ask=async(b:Built,idx:Uint8Array,contig:string,s:number,e:number)=>queryLines(src(b.gz),await readIndex(bgzf(idx)),contig,s,e);
const joined=(l:string[])=>l.map(x=>`${x}\n`).join('');
// A synthetic BED above one BGZF block: 3 contigs, short and multi-megabase records, sorted by start.
function synthetic(seed:number,n:number):Built {
  const r=rng(seed),rows:string[]=[];
  for(const [c,len] of [['chrA',5e6],['chrB',3e7],['chrC',2e5]] as [string,number][]){
    const a:[number,number][]=[];for(let i=0;i<n;i++){const s=Math.floor(r()*len),k=r(),w=k<0.9?1+Math.floor(r()*2000):k<0.99?Math.floor(r()*200000):Math.floor(r()*4e6);a.push([s,s+w]);}
    a.sort((x,y)=>x[0]-y[0]);a.forEach(([s,e],i)=>rows.push(`${c}\t${s}\t${e}\tr${i}`));
  }
  return build('synthetic.bed',rows.join('\n')+'\n');
}
const brute=(b:Built,contig:string,s:number,e:number)=>b.recs.filter(x=>x.contig===contig&&x.s<e&&x.e>s).map(x=>x.line);
async function windows(b:Built,idx:Uint8Array,seed:number,n=200) {
  const index=await readIndex(bgzf(idx)),r=rng(seed),top=Math.max(...b.recs.map(x=>x.e)),lo=Math.min(...b.recs.map(x=>x.s));
  for(let i=0;i<n;i++){
    const contig=b.contigs[Math.floor(r()*b.contigs.length)],k=r(),s=k<0.2?Math.floor(r()*(top+20000)):Math.max(0,lo-20000+Math.floor(r()*(top-lo+40000))),e=s+1+Math.floor(r()*(k<0.6?2000:top-lo+40000));
    expect(await queryLines(src(b.gz),index,contig,s,e),`${b.name} ${contig}:${s}-${e}`).toEqual(brute(b,contig,s,e));
  }
}
const tabix=['tabix','/opt/homebrew/bin/tabix'].find(t=>{try{execFileSync(t,['--version'],{stdio:'pipe'});return true;}catch{return false;}}),hasTabix=!!tabix;
const u64=(v:DataView,p:number)=>v.getUint32(p+4,true)*4294967296+v.getUint32(p,true);
/** The linear index and the bins of each reference of raw TBI bytes. */
function tbiRefs(b:Uint8Array) {
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),n=v.getInt32(4,true),out:{bins:Map<number,[number,number][]>;lin:number[]}[]=[];let p=36+v.getInt32(32,true);
  for(let i=0;i<n;i++){
    const bins=new Map<number,[number,number][]>(),nb=v.getInt32(p,true);p+=4;
    for(let j=0;j<nb;j++){const k=v.getUint32(p,true),nc=v.getInt32(p+4,true);p+=8;const c:[number,number][]=[];for(let x=0;x<nc;x++){c.push([u64(v,p),u64(v,p+8)]);p+=16;}bins.set(k,c);}
    const ni=v.getInt32(p,true),lin:number[]=[];p+=4;for(let j=0;j<ni;j++){lin.push(u64(v,p));p+=8;}
    out.push({bins,lin});
  }
  return {refs:out,rest:b.length-p};
}
function csiRefs(b:Uint8Array) {
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),laux=v.getInt32(12,true),n=v.getInt32(16+laux,true),out:Map<number,{loff:number;chunks:[number,number][]}>[]=[];let p=20+laux;
  for(let i=0;i<n;i++){
    const bins=new Map<number,{loff:number;chunks:[number,number][]}>(),nb=v.getInt32(p,true);p+=4;
    for(let j=0;j<nb;j++){const k=v.getUint32(p,true),loff=u64(v,p+4),nc=v.getInt32(p+12,true);p+=16;const chunks:[number,number][]=[];for(let x=0;x<nc;x++){chunks.push([u64(v,p),u64(v,p+8)]);p+=16;}bins.set(k,{loff,chunks});}
    out.push(bins);
  }
  return {refs:out,rest:b.length-p};
}

describe('BGZF writer',()=>{
  it('writes the EOF block of SAMv1 4.1.2',()=>{
    expect([...EOF].map(x=>x.toString(16).padStart(2,'0')).join(' ')).toBe('1f 8b 08 04 00 00 00 00 00 ff 06 00 42 43 02 00 1b 00 03 00 00 00 00 00 00 00 00 00');
    expect(gunzipSync(EOF).length).toBe(0);
  });
  it('crc32 matches zlib',()=>{
    expect(crc32(utf8('123456789'))).toBe(0xcbf43926);expect(crc32(new Uint8Array(0))).toBe(0);
    expect(crc32(utf8('6789'),crc32(utf8('12345')))).toBe(0xcbf43926);
  });
  it('BgzfWriter round-trips 1 MB of random lines',()=>{
    const r=rng(7),lines:Uint8Array[]=[];let n=0;
    while(n<1<<20){const l=new Uint8Array(Math.floor(r()*400));for(let i=0;i<l.length;i++)l[i]=32+Math.floor(r()*95);lines.push(l);n+=l.length+1;}
    const input=cat(lines.map(l=>cat([l,utf8('\n')]))),a=write(lines),b=write(lines);
    expect(Buffer.compare(gunzipSync(a.out),input)).toBe(0);expect(Buffer.compare(a.out,b.out)).toBe(0);
    const bl=blocks(a.out);expect(bl.length).toBeGreaterThan(16);
    for(const [p,sz] of bl){expect(sz).toBeLessThanOrEqual(65536);expect([...a.out.subarray(p+4,p+8)]).toEqual([0,0,0,0]);expect(a.out[p+9]).toBe(255);expect(a.out[p+8]).toBe(0);}
    expect(Buffer.compare(a.out.subarray(a.out.length-28),EOF)).toBe(0);
    // onBlock reports every block but EOF: offset, compressed size and first line.
    expect(a.seen.map(x=>[x[0],x[1]])).toEqual(bl.slice(0,-1));
    // Each line's virtual offsets address its bytes.
    let li=0;
    for(const [o,,first] of a.seen){while(Math.floor(a.v[li][0]/65536)<o)li++;expect(a.v[li][0]).toBe(o*65536);expect(first).toBe(lines[li]);}
    expect(a.v[0][0]).toBe(0);for(let i=1;i<a.v.length;i++)expect(a.v[i][0]).toBeGreaterThanOrEqual(a.v[i-1][1]);
  });
  it('keeps lines whole inside blocks when they fit',async()=>{
    const r=rng(11),lines:Uint8Array[]=[];
    for(let i=0;i<300;i++)lines.push(utf8(`L${i}\t${'x'.repeat(Math.floor(r()*3000))}`));
    lines.push(utf8('y'.repeat(65279)),utf8('tail'));
    const a=write(lines),want=new Set(lines.map(txt));
    for(const [p,sz] of blocks(a.out).slice(0,-1)){
      const t=txt(await inflate(a.out.subarray(p,p+sz)));expect(t.length).toBeLessThanOrEqual(65280);expect(t.endsWith('\n')).toBe(true);
      for(const l of t.slice(0,-1).split('\n'))expect(want.has(l)).toBe(true);
    }
    // A line of 65,279 bytes fills one block with its newline; 65,280 bytes do not fit.
    const one=write([utf8('ab'),utf8('y'.repeat(65279)),utf8('cd')]);expect(blocks(one.out).length).toBe(4);
    expect(one.v).toEqual([[0,3],[one.seen[1][0]*65536,one.seen[2][0]*65536],[one.seen[2][0]*65536,one.seen[2][0]*65536+3]]);
    const two=write([utf8('y'.repeat(65280))]);expect(blocks(two.out).length).toBe(3);expect(two.v[0]).toEqual([0,two.seen[1][0]*65536+1]);
    // A 200,000-byte line spans blocks and starts its own block.
    const big=utf8('z'.repeat(200000)),c=write([utf8('head'),big,utf8('after')]),bl=blocks(c.out);
    expect(bl.length).toBe(6);expect(txt(gunzipSync(c.out))).toBe(`head\n${'z'.repeat(200000)}\nafter\n`);
    expect(c.v[1][0]).toBe(bl[1][0]*65536);expect(c.v[1][1]).toBe(bl[4][0]*65536+200001-3*65280);expect(c.v[2][0]).toBe(c.v[1][1]);
    // A block that holds only the tail of a line reports that line as its first.
    expect(c.seen.map(x=>txt(x[2]).slice(0,5))).toEqual(['head','zzzzz','zzzzz','zzzzz','zzzzz']);
  });
  it('bgzf compresses a whole buffer in 65,280-byte blocks with EOF last',async()=>{
    const r=rng(3),b=new Uint8Array(200000);for(let i=0;i<b.length;i++)b[i]=Math.floor(r()*256);
    const z=bgzf(b),bl=blocks(z);expect(bl.length).toBe(5);expect(Buffer.compare(gunzipSync(z),b)).toBe(0);
    expect((await inflate(z.subarray(0,bl[0][1]))).length).toBe(65280);for(const [,sz] of bl)expect(sz).toBeLessThanOrEqual(65536);
    expect(Buffer.compare(z.subarray(z.length-28),EOF)).toBe(0);expect(Buffer.compare(bgzf(new Uint8Array(0)),EOF)).toBe(0);
  });
  it('writes only EOF for no lines and counts the offset of the next byte',()=>{
    const p:Uint8Array[]=[],w=new BgzfWriter(b=>{p.push(b);});expect(w.voff()).toBe(0);expect(w.line(utf8('abc'))).toBe(0);expect(w.voff()).toBe(4);
    expect(w.line(new Uint8Array(0))).toBe(4);expect(w.voff()).toBe(5);w.end();expect(txt(gunzipSync(cat(p)))).toBe('abc\n\n');
    expect(Buffer.compare(write([]).out,EOF)).toBe(0);
  });
});

describe('index writer',()=>{
  it('reg2bin follows tabix.pdf',()=>{
    expect(reg2bin(0,1)).toBe(4681);expect(reg2bin(0,1<<14)).toBe(4681);expect(reg2bin(0,(1<<14)+1)).toBe(585);expect(reg2bin(0,1<<29)).toBe(0);
    expect(reg2bin(16384,16385)).toBe(4682);expect(reg2bin(2**29-1,2**29)).toBe(37448);expect(reg2bin(131072,131073)).toBe(4689);expect(reg2bin(131071,131073)).toBe(73);
  });
  it('metaBin gives 37450 at depth 5 and 299594 at depth 6',()=>{expect(metaBin(5)).toBe(37450);expect(metaBin(6)).toBe(299594);});
  it('depthFor(536870911)===5, depthFor(600100010)===6',()=>{
    expect(depthFor(536870911)).toBe(5);expect(depthFor(600100010)).toBe(6);expect(depthFor(0)).toBe(5);expect(depthFor(536870912)).toBe(6);expect(depthFor(2**32-1)).toBe(6);expect(depthFor(2**32)).toBe(7);
  });
  it('reg2bin handles positions past 2^31',()=>{
    const big=(beg:bigint,end:bigint,ms:bigint,depth:bigint)=>{let s=ms,t=((1n<<depth*3n)-1n)/7n;end--;for(let l=depth;l>0n;s+=3n){if(beg>>s===end>>s)return Number(t+(beg>>s));l--;t-=1n<<l*3n;}return 0;};
    expect(reg2bin(2200000000,2200000001,14,6)).toBe(big(2200000000n,2200000001n,14n,6n));expect(reg2bin(2200000000,2200000001,14,6)).toBe(37449+134277);
    expect(reg2bin(2200000000,2300000000,14,6)).toBe(big(2200000000n,2300000000n,14n,6n));expect(reg2bin(4294967295,4294967296,14,6)).toBe(metaBin(6)-2);
    expect(reg2bin(0,1,14,5)).toBe(big(0n,1n,14n,5n));
  });
  it('a TBI from IndexBuilder answers like htslib',async()=>{
    expect(inputs).toEqual(['long.bed','long.vcf','noheader.txt','unsorted.bed','unsorted.bedgraph','unsorted.gff3','unsorted.gtf','unsorted.vcf']);
    const short=regions.filter(r=>!isLong(r.name));expect(short.length).toBe(18);
    for(const name of inputs.filter(n=>!isLong(n))){
      const b=fixture(name),raw=b.ib.tbi(),idx=await readIndex(bgzf(raw));
      expect(idx.contigs).toEqual(b.contigs);expect(idx.format).toBe(b.preset==='vcf'?'vcf':b.preset==='bed'?'bed':'generic');expect(idx.cols).toEqual(b.preset==='vcf'?[1,2,0]:b.preset==='bed'?[1,2,3]:[1,4,5]);expect(idx.meta).toBe(35);expect(idx.zero).toBe(b.preset==='bed');
      const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);expect(txt(raw.subarray(0,3))).toBe('TBI');expect(v.getInt32(8,true)).toBe(b.preset==='vcf'?2:b.preset==='bed'?0x10000:0);expect(v.getInt32(28,true)).toBe(0);
      for(const r of short.filter(x=>x.name===name))expect(joined(await queryLines(src(b.gz),idx,r.contig,r.start-1,r.end)),r.file).toBe(r.text);
    }
  });
  it('a CSI at depth 6 answers like htslib',async()=>{
    const long=regions.filter(r=>isLong(r.name));expect(long.map(r=>r.name)).toEqual(['long.bed','long.vcf']);
    for(const r of long){
      const b=fixture(r.name);expect(b.ib.maxEnd).toBeGreaterThan(536870911);
      const raw=b.ib.csi(),v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);expect(txt(raw.subarray(0,3))).toBe('CSI');expect(raw[3]).toBe(1);
      expect(v.getInt32(4,true)).toBe(14);expect(v.getInt32(8,true)).toBe(6);expect(Buffer.compare(raw,b.ib.csi(6))).toBe(0);
      expect(r.text.length).toBeGreaterThan(0);expect(joined(await ask(b,raw,r.contig,r.start-1,r.end)),r.file).toBe(r.text);
      // The metadata pseudo-bin is 299594 at depth 6 and holds the first and last offsets, the record count and 0.
      const m=csiRefs(raw).refs[0].get(299594)!;expect(m.chunks.length).toBe(2);expect(m.chunks[1]).toEqual([b.recs.length,0]);expect(m.chunks[0][0]).toBeLessThan(m.chunks[0][1]);
      expect(()=>b.ib.tbi()).toThrow(/Write a CSI index of depth 6/);expect(()=>b.ib.csi(5)).toThrow(/depth 5 holds ends up to 536870911/);expect(()=>b.ib.csi(11)).toThrow(/depth of 10 or less/);
      expect(joined(await ask(b,b.ib.csi(7),r.contig,r.start-1,r.end))).toBe(r.text);
    }
  });
  it('matches a brute-force filter on 200 seeded random windows per fixture',async()=>{
    let seed=100;
    for(const name of inputs){
      const b=fixture(name);
      if(isLong(name)){await windows(b,b.ib.csi(6),seed++);await windows(b,b.ib.csi(),seed++);}
      else{await windows(b,b.ib.tbi(),seed++);await windows(b,b.ib.csi(),seed++);}
    }
    // A file of several BGZF blocks, so virtual offsets carry a block address.
    const s=synthetic(42,4000);expect(blocks(s.gz).length).toBeGreaterThan(4);
    await windows(s,s.ib.tbi(),seed++);await windows(s,s.ib.csi(),seed++);await windows(s,s.ib.csi(8),seed++,100);
  },60000);
  it('writes merged chunks, a pseudo-bin per contig and no bins for an empty contig',()=>{
    const s=synthetic(5,3000),t=tbiRefs(s.ib.tbi()),c=csiRefs(s.ib.csi());expect(t.rest).toBe(8);expect(c.rest).toBe(8);expect(t.refs.length).toBe(3);
    s.contigs.forEach((contig,i)=>{
      const rs=s.recs.filter(x=>x.contig===contig),m=t.refs[i].bins.get(37450)!;expect(m[1]).toEqual([rs.length,0]);expect(c.refs[i].get(37450)!.chunks).toEqual(m);expect(c.refs[i].get(37450)!.loff).toBe(0);
      const want=new Set(rs.map(x=>reg2bin(x.s,x.e)));want.add(37450);expect(new Set(t.refs[i].bins.keys())).toEqual(want);expect(new Set(c.refs[i].keys())).toEqual(want);
      for(const [k,ch] of t.refs[i].bins){if(k===37450)continue;for(let j=0;j<ch.length;j++){expect(ch[j][0]).toBeLessThan(ch[j][1]);if(j)expect(ch[j][0]).toBeGreaterThan(ch[j-1][1]);}expect(c.refs[i].get(k)!.chunks).toEqual(ch);}
      // Adjacent records of one bin share a chunk.
      expect([...t.refs[i].bins.values()].reduce((n,x)=>n+x.length,0)).toBeLessThan(rs.length);
      expect(t.refs[i].lin.length).toBe(Math.floor((Math.max(...rs.map(x=>x.e))-1)/16384)+1);
    });
    const e=new IndexBuilder('gff',['a','b','c']);e.add(1,5,10,0,6);const r=tbiRefs(e.tbi()).refs;
    expect(r.map(x=>x.bins.size)).toEqual([0,2,0]);expect(r.map(x=>x.lin.length)).toEqual([0,1,0]);expect(csiRefs(e.csi()).refs.map(x=>x.size)).toEqual([0,2,0]);expect(e.maxEnd).toBe(10);
    expect(new IndexBuilder('bed',[]).maxEnd).toBe(0);expect(tbiRefs(new IndexBuilder('bed',[]).tbi()).refs).toEqual([]);
  });
  it('finds a long feature filed in an ancestor bin from a later leaf bin',async()=>{
    const rows=['chr1\t100\t2000100\tlong','chr1\t500000\t500100\tmid'];for(let i=0;i<3000;i++)rows.push(`chr1\t${1000000+i*20}\t${1000050+i*20}\ts${i}\t${'p'.repeat(40)}`);
    const b=build('anc.bed',rows.join('\n')+'\n');expect(blocks(b.gz).length).toBeGreaterThan(2);
    for(const raw of [b.ib.csi(),b.ib.csi(6),b.ib.tbi()]){
      const got=await ask(b,raw,'chr1',1050000,1050010);expect(got[0]).toBe(rows[0]);expect(got).toEqual(brute(b,'chr1',1050000,1050010));
      expect(await ask(b,raw,'chr1',1999000,1999001)).toEqual([rows[0]]);expect(await ask(b,raw,'chr1',2000100,2000200)).toEqual([]);
    }
    // loffset of the leaf bin at 1,048,576 is the offset of the long record, the first record ending above the bin start.
    const bins=csiRefs(b.ib.csi()).refs[0],leaf=reg2bin(1048576,1048577);expect(bins.get(leaf)!.loff).toBe(0);expect(bins.get(leaf)!.chunks[0][0]).toBeGreaterThan(0);
    expect(bins.get(reg2bin(500000,500100))!.loff).toBe(0);expect(bins.get(reg2bin(100,2000100))!.loff).toBe(0);
  });
  it('windows before a contig\'s first record take that record\'s offset',async()=>{
    const p:Uint8Array[]=[],w=new BgzfWriter(x=>{p.push(x);}),ib=new IndexBuilder('bed',['chr1','chr2']),rows=['chr1\t10\t20\ta','chr2\t50000\t50010\tb','chr2\t100000\t100010\tc'],v:number[]=[];
    rows.forEach((l,i)=>{const a=w.line(utf8(l));v.push(a);ib.add(i?1:0,+l.split('\t')[1],+l.split('\t')[2],a,w.voff());});w.end();
    const t=tbiRefs(ib.tbi()).refs;expect(t[0].lin).toEqual([v[0]]);
    // chr2: windows 0 to 3 hold the first record, 4 and 5 are filled from window 6.
    expect(t[1].lin).toEqual([v[1],v[1],v[1],v[1],v[2],v[2],v[2]]);expect(v[1]).toBeGreaterThan(0);
    const c=csiRefs(ib.csi()).refs[1];expect(c.get(reg2bin(50000,50010))!.loff).toBe(v[1]);expect(c.get(reg2bin(100000,100010))!.loff).toBe(v[2]);
    const b={gz:cat(p)} as Built;expect(await ask(b,ib.tbi(),'chr2',0,60000)).toEqual([rows[1]]);expect(await ask(b,ib.tbi(),'chr2',70000,200000)).toEqual([rows[2]]);expect(await ask(b,ib.tbi(),'chr2',0,100)).toEqual([]);
  });
  it('an end at or below its start spans one base',()=>{
    const a=new IndexBuilder('bed',['c']),b=new IndexBuilder('bed',['c']);
    a.add(0,16383,16383,0,5);a.add(0,40000,10,5,9);b.add(0,16383,16384,0,5);b.add(0,40000,40001,5,9);
    expect(a.maxEnd).toBe(40001);expect(Buffer.compare(a.tbi(),b.tbi())).toBe(0);expect(Buffer.compare(a.csi(),b.csi())).toBe(0);
    expect([...tbiRefs(a.tbi()).refs[0].bins.keys()].sort((x,y)=>x-y)).toEqual([4681,4683,37450]);expect(tbiRefs(a.tbi()).refs[0].lin).toEqual([0,5,5]);
  });
  it('rejects a record out of order or with a contig number outside the list',()=>{
    const a=new IndexBuilder('bed',['c','d']);a.add(0,100,200,0,5);
    expect(()=>a.add(0,99,200,5,9)).toThrow(/sorted/);expect(()=>a.add(2,0,1,5,9)).toThrow(/contig/);a.add(1,0,1,5,9);expect(()=>a.add(0,300,400,9,12)).toThrow(/sorted/);
  });
  it.skipIf(!hasTabix)('htslib reads our indexes',()=>{
    const d=mkdtempSync(join(tmpdir(),'gb-idx-'));
    try{
      let n=0;
      for(const name of inputs){
        const b=fixture(name),rs=regions.filter(r=>r.name===name);
        for(const [ext,raw] of isLong(name)?[['csi',b.ib.csi(6)]] as const:[['tbi',b.ib.tbi()],['csi',b.ib.csi()]] as const){
          const f=join(d,`${ext}-${name}.gz`);writeFileSync(f,b.gz);writeFileSync(`${f}.${ext}`,bgzf(raw));
          expect(execFileSync(tabix!,['-l',f],{encoding:'utf8',stdio:['ignore','pipe','pipe']})).toBe(joined(b.contigs));
          for(const r of rs){expect(execFileSync(tabix!,[f,`${r.contig}:${r.start}-${r.end}`],{encoding:'utf8',stdio:['ignore','pipe','pipe']}),`${ext} ${r.file}`).toBe(r.text);n++;}
        }
      }
      expect(n).toBe(18*2+2);
      // A file of several blocks: htslib returns the brute-force lines through both index kinds.
      const s=synthetic(42,4000),r=rng(9);
      for(const [ext,raw] of [['tbi',s.ib.tbi()],['csi',s.ib.csi()]] as const){
        const f=join(d,`${ext}-synthetic.bed.gz`);writeFileSync(f,s.gz);writeFileSync(`${f}.${ext}`,bgzf(raw));
        for(let i=0;i<40;i++){const c=s.contigs[i%3],a=Math.floor(r()*5e6),z=a+1+Math.floor(r()*(i%4?3000:2e6));expect(execFileSync(tabix!,[f,`${c}:${a+1}-${z}`],{encoding:'utf8',maxBuffer:1<<28,stdio:['ignore','pipe','pipe']}),`${ext} ${c}:${a+1}-${z}`).toBe(joined(brute(s,c,a,z)));}
      }
    }finally{rmSync(d,{recursive:true,force:true});}
  },60000);
});
