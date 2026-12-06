import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import {BigWig} from '../src/formats/bigwig';
import {BigBed} from '../src/formats/bigbed';
import {parseBedFields} from '../src/formats/bed';
import {budget} from '../src/formats/limits';
const fx='tests/fixtures/browser/',bin=(f:string)=>new Uint8Array(readFileSync(fx+f));
const lines=(f:string)=>readFileSync(fx+'expected/'+f,'utf8').trim().split('\n').map(l=>l.split('\t'));
/** bigWigToBedGraph joins touching intervals of equal value; the reader keeps the stored intervals, so compare after the same join. */
const joined=(b:{start:Int32Array;end:Int32Array;mean:Float32Array})=>{const o:[number,number,number][]=[];b.start.forEach((s,i)=>{const l=o[o.length-1];if(l&&l[1]===s&&l[2]===b.mean[i])l[1]=b.end[i];else o.push([s,b.end[i],b.mean[i]]);});return o;};
/** Builds a tiny uncompressed bigWig: one chromosome chr1 (1000 bp), one bedGraph block, an R-tree of the given shape. */
function tiny(be:boolean,tree:'ok'|'self'|'deep'|'magic'|'depthok'='ok',kind:'bw'|'bb'='bw'){
  const buf=new Uint8Array(4096),v=new DataView(buf.buffer),le=!be,u16=(p:number,x:number)=>v.setUint16(p,x,le),u32=(p:number,x:number)=>v.setUint32(p,x,le),u64=(p:number,x:number)=>{v.setUint32(p+(le?0:4),x,le);v.setUint32(p+(le?4:0),0,le);};
  const ct=64,data=ct+32+4+12,idx=data+8+48;
  u32(0,kind==='bw'?0x888FFC26:0x8789F2EB);u16(4,4);u16(6,0);u64(8,ct);u64(16,data);u64(24,idx);u16(32,3);u16(34,3);u32(52,0);
  u32(ct,0x78CA8C91);u32(ct+4,1);u32(ct+8,4);u32(ct+12,8);u64(ct+16,1);buf.set([1,0],ct+32);u16(ct+34,1);buf.set(new TextEncoder().encode('chr1'),ct+36);u32(ct+40,0);u32(ct+44,1000);
  u64(data,1);u32(data+8,0);u32(data+12,10);u32(data+16,20);u32(data+20,0);u32(data+24,0);buf[data+28]=1;u16(data+30,1);u32(data+32,10);u32(data+36,20);v.setFloat32(data+40,2.5,le);
  u32(idx,tree==='magic'?1:0x2468ACE0);u32(idx+4,1);u64(idx+8,1);
  const root=idx+48,item=(p:number,child:number)=>{u32(p,0);u32(p+4,0);u32(p+8,0);u32(p+12,1000);u64(p+16,child);};
  if(tree==='ok'||tree==='magic'){buf[root]=1;u16(root+2,1);item(root+4,data+8);u64(root+4+24,48);}
  else if(tree==='self'){buf[root]=0;u16(root+2,1);item(root+4,root);}
  else{const n=tree==='deep'?70:60;for(let i=0;i<n;i++){const p=root+i*28;buf[p]=i===n-1?1:0;u16(p+2,1);item(p+4,i===n-1?data+8:p+28);if(i===n-1)u64(p+4+24,48);}}
  return buf.slice(0,idx+48+80*28);
}
describe('BigWig',()=>{
  const bw=new BigWig(bin('signal.bw'));
  it('reads contigs',async()=>{expect(await bw.contigs()).toEqual([{name:'chr1',length:40000},{name:'chr2',length:12000}]);});
  it('raw values match bigWigToBedGraph',async()=>{
    const want=lines('signal.bw.txt').filter(l=>l[0]==='chr1'),b=await bw.values('chr1',0,40000,0.5);
    const j=joined(b);expect(b.zoom).toBe(-1);expect(j.length).toBe(want.length);
    want.forEach((l,i)=>{expect([j[i][0],j[i][1]]).toEqual([+l[1],+l[2]]);expect(j[i][2]).toBeCloseTo(+l[3],3);});
    expect(b.min).toEqual(b.max);
    const c=await bw.values('chr2',0,12000,0.5);expect(joined(c).length).toBe(lines('signal.bw.txt').filter(l=>l[0]==='chr2').length);
  });
  it('picks the coarsest zoom no wider than one pixel',async()=>{
    const z=await bw.zooms();expect(z.length).toBeGreaterThan(1);expect(z).toEqual([...z].sort((a,b)=>a-b));
    expect((await bw.values('chr1',0,40000,z[0]-1)).zoom).toBe(-1);
    expect((await bw.values('chr1',0,40000,z[0])).zoom).toBe(z[0]);
    expect((await bw.values('chr1',0,40000,(z[0]+z[1])/2)).zoom).toBe(z[0]);
    expect((await bw.values('chr1',0,40000,z[1])).zoom).toBe(z[1]);
    expect((await bw.values('chr1',0,40000,(z[1]+z[2])/2)).zoom).toBe(z[1]);
    expect((await bw.values('chr1',0,40000,z[2])).zoom).toBe(z[2]);
    expect((await bw.values('chr1',0,40000,1e9)).zoom).toBe(z[z.length-1]);
  });
  it('zoom bins bound the raw data they cover',async()=>{
    const z=(await bw.zooms())[0],raw=await bw.values('chr1',0,40000,0.5),zb=await bw.values('chr1',0,40000,z);
    expect(zb.start.length).toBeGreaterThan(0);
    for(let i=0;i<zb.start.length;i++){
      const v=Array.from(raw.start,(s,k)=>k).filter(k=>raw.start[k]<zb.end[i]&&raw.end[k]>zb.start[i]).map(k=>raw.mean[k]);
      expect(v.length).toBeGreaterThan(0);expect(zb.min[i]).toBeCloseTo(Math.min(...v),4);expect(zb.max[i]).toBeCloseTo(Math.max(...v),4);
      expect(zb.mean[i]).toBeGreaterThanOrEqual(zb.min[i]-1e-4);expect(zb.mean[i]).toBeLessThanOrEqual(zb.max[i]+1e-4);
    }
  });
  it('limits to the window, clamps to the contig and reports unknown contigs',async()=>{
    const b=await bw.values('chr1',150,260,0.5);expect([...b.start]).toEqual([100,200]);
    expect(joined(await bw.values('chr1',-50,40000+500,0.5)).length).toBe(lines('signal.bw.txt').filter(l=>l[0]==='chr1').length);
    expect((await bw.values('chr1',500,500,0.5)).start.length).toBe(0);
    await expect(bw.values('chrZ',0,10,1)).rejects.toMatchObject({code:'contig'});
  });
  it('stops at the record budget',async()=>{const bd=budget();bd.records=3;const b=await bw.values('chr1',0,40000,0.5,{budget:bd});expect(b.start.length).toBe(3);expect(bd.truncated).toBe(true);});
  it('stops at the byte budget',async()=>{const bd=budget();bd.bytes=10;const b=await bw.values('chr1',0,40000,0.5,{budget:bd});expect(b.start.length).toBe(0);expect(bd.truncated).toBe(true);});
  it('aborts',async()=>{const c=new AbortController();c.abort();await expect(bw.values('chr1',0,10,1,{signal:c.signal})).rejects.toMatchObject({name:'AbortError'});});
  it('reads variable-step and fixed-step sections',async()=>{
    const mk=(ty:number)=>{const b=tiny(false);const v=new DataView(b.buffer);const d=64+32+4+12+8;v.setUint32(d+12,5,true);v.setUint32(d+16,4,true);b[d+20]=ty;v.setUint16(d+22,2,true);
      if(ty===2){v.setUint32(d+24,10,true);v.setFloat32(d+28,1.5,true);v.setUint32(d+32,30,true);v.setFloat32(d+36,2.5,true);}else{v.setFloat32(d+24,1.5,true);v.setFloat32(d+28,2.5,true);}return b;};
    const vs=await new BigWig(mk(2)).values('chr1',0,1000,1),fs=await new BigWig(mk(3)).values('chr1',0,1000,1);
    expect([...vs.start,...vs.end]).toEqual([10,30,14,34]);expect([...fs.start,...fs.end]).toEqual([10,15,14,19]);expect([...fs.mean]).toEqual([1.5,2.5]);
    const b=mk(9);await expect(new BigWig(b).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
  });
  it('rejects blocks that lie about their size',async()=>{
    const b=tiny(false);new DataView(b.buffer).setUint16(64+32+4+12+8+22,999,true);
    await expect(new BigWig(b).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
  });
});
describe('bbi structure',()=>{
  it('detects byte order from the magic',async()=>{
    for(const be of [false,true]){const w=new BigWig(tiny(be));expect(await w.contigs()).toEqual([{name:'chr1',length:1000}]);const b=await w.values('chr1',0,1000,1);expect([...b.start,...b.end,...b.mean]).toEqual([10,20,2.5]);}
  });
  it('rejects a wrong magic, a bigBed read as bigWig and a short file',async()=>{
    await expect(new BigWig(tiny(false,'ok','bb')).contigs()).rejects.toMatchObject({code:'format'});
    await expect(new BigWig(new Uint8Array(10)).contigs()).rejects.toMatchObject({code:'format'});
    await expect(new BigWig(bin('extra.bb')).contigs()).rejects.toMatchObject({code:'format'});
    await expect(new BigBed(bin('signal.bw')).contigs()).rejects.toMatchObject({code:'format'});
  });
  it('rejects an R-tree that points at itself',async()=>{await expect(new BigWig(tiny(false,'self')).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});});
  it('rejects a tree deeper than 64 and accepts one of 60',async()=>{
    await expect(new BigWig(tiny(false,'deep')).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
    expect((await new BigWig(tiny(false,'depthok')).values('chr1',0,1000,1)).start.length).toBe(1);
  });
  it('keeps a live query alive when the first caller aborts mid-load',async()=>{
    const w=new BigWig(tiny(false)),c=new AbortController(),p1=w.values('chr1',0,1000,1,{signal:c.signal}),p2=w.values('chr1',0,1000,1);
    c.abort();await expect(p1).rejects.toMatchObject({name:'AbortError'});expect((await p2).start.length).toBe(1);
    await expect(w.values('chr1',0,1000,1,{signal:c.signal})).rejects.toMatchObject({name:'AbortError'});
  });
  it('rejects node counts that exceed the file before reading them',async()=>{
    const b=tiny(false);new DataView(b.buffer).setUint16(64+32+2,65535,true);await expect(new BigWig(b).contigs()).rejects.toMatchObject({code:'format'});
    const r=tiny(false);new DataView(r.buffer).setUint16(64+32+4+12+8+48+2,65535,true);await expect(new BigWig(r).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
  });
  it('rejects a chromosome id at or above the chromosome count without walking to it',async()=>{
    for(const id of [1,0x7fffffff]){const b=tiny(false);new DataView(b.buffer).setUint32(64+40,id,true);const t=performance.now();
      await expect(new BigWig(b).contigs()).rejects.toMatchObject({code:'format'});expect(performance.now()-t).toBeLessThan(5000);}
  });
  it('rejects a bad R-tree magic',async()=>{await expect(new BigWig(tiny(false,'magic')).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});});
  it('rejects offsets past the end and a chromosome count larger than the file',async()=>{
    const b=tiny(false);new DataView(b.buffer).setUint32(8,1e6,true);await expect(new BigWig(b).contigs()).rejects.toMatchObject({code:'format'});
    const c=tiny(false);new DataView(c.buffer).setUint32(64+16,1e9,true);await expect(new BigWig(c).contigs()).rejects.toMatchObject({code:'format'});
    const d=tiny(false);new DataView(d.buffer).setUint32(64,0,true);await expect(new BigWig(d).contigs()).rejects.toMatchObject({code:'format'});
  });
});
describe('bbi compression',()=>{
  const zbw=(payload:Uint8Array,buf:number)=>{const b=tiny(false);const v=new DataView(b.buffer);v.setUint32(52,buf,true);b.set(payload.subarray(0,48),64+32+4+12+8);v.setUint32(64+32+4+12+8+48+48+4+24,payload.length,true);return b;};
  it('inflates zlib blocks and rejects corrupt or oversized ones',async()=>{
    const raw=new Uint8Array(36);new DataView(raw.buffer).setUint32(0,0,true);new DataView(raw.buffer).setUint32(12,0,true);raw[20]=1;new DataView(raw.buffer).setUint16(22,1,true);new DataView(raw.buffer).setUint32(8,1000,true);new DataView(raw.buffer).setUint32(24,10,true);new DataView(raw.buffer).setUint32(28,20,true);
    const z=new Uint8Array(deflateSync(raw));expect(z.length).toBeLessThanOrEqual(48);
    expect((await new BigWig(zbw(z,64)).values('chr1',0,1000,1)).start.length).toBe(1);
    await expect(new BigWig(zbw(z,10)).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
    await expect(new BigWig(zbw(new Uint8Array(40).fill(7),64)).values('chr1',0,1000,1)).rejects.toMatchObject({code:'format'});
    const h=tiny(false);new DataView(h.buffer).setUint32(52,0xFFFFFFFF,true);await expect(new BigWig(h).contigs()).rejects.toMatchObject({code:'format'});
  });
});
describe('BigBed',()=>{
  const bb=new BigBed(bin('extra.bb'));
  it('features match bigBedToBed, with the 2 extra autoSql fields',async()=>{
    const want=lines('extra.bb.txt'),got=await bb.features('chr1',0,40000),w=want.filter(l=>l[0]==='chr1');
    expect(got.length).toBe(w.length);
    w.forEach((l,i)=>{
      const r=got[i];expect([r.contig,r.start,r.end,r.name,r.score,r.strand]).toEqual([l[0],+l[1],+l[2],l[3],+l[4],l[5]==='+'?1:-1]);
      expect(r.thick).toEqual([+l[6],+l[7]]);expect(r.extra).toEqual({geneName:l[12],note:l[13]});
      const sz=l[10].split(',').filter(Boolean).map(Number),st=l[11].split(',').filter(Boolean).map(Number);
      expect(r.blocks).toEqual(st.map((s,k)=>[+l[1]+s,+l[1]+s+sz[k]]));
      expect(r.color).toBe(`rgb(${l[8]})`);
    });
    const rest=want.filter(l=>l[0]!=='chr1');
    expect(rest.length).toBeGreaterThan(0);
    expect((await bb.features('chr2',0,12000)).map(r=>r.name)).toEqual(rest.map(l=>l[3]));
  });
  it('reads the autoSql and contigs',async()=>{expect(await bb.autoSql()).toContain('table extraBed');expect((await bb.contigs()).map(c=>c.name)).toEqual(['chr1','chr2']);});
  it('limits to the window',async()=>{
    const all=await bb.features('chr1',0,40000),f=all[1],g=await bb.features('chr1',f.start+1,f.start+2);
    expect(g.map(r=>r.name)).toEqual([f.name]);expect(await bb.features('chr1',10,10)).toEqual([]);
    const bd=budget();bd.records=1;expect((await bb.features('chr1',0,40000,{budget:bd})).length).toBe(1);expect(bd.truncated).toBe(true);
    const b2=budget();b2.bytes=1;expect(await bb.features('chr1',0,40000,{budget:b2})).toEqual([]);
    await expect(bb.features('nope',0,10)).rejects.toMatchObject({code:'contig'});
  });
  it('returns undefined autoSql when absent',async()=>{const t=new BigBed(tiny(false,'ok','bb'));expect(await t.autoSql()).toBeUndefined();});
});
describe('BigBed hand-built blocks',()=>{
  /** A bigBed with `defined` BED columns whose single block holds one record per entry of `recs` (the text after the 12 header bytes). */
  const mk=(recs:string[],defined=4,as?:string)=>{
    const b=tiny(false,'ok','bb'),v=new DataView(b.buffer),d=64+32+4+12+8,te=new TextEncoder();let p=d;
    for(const r of recs){v.setUint32(p,0,true);v.setUint32(p+4,10,true);v.setUint32(p+8,20,true);const t=te.encode(r);b.set(t,p+12);p+=12+t.length+1;}
    v.setUint32(d+48+48+4+24,p-d,true);v.setUint16(34,defined,true);
    if(!as)return b;
    const t=new Uint8Array(b.length+as.length);t.set(b);t.set(te.encode(as),b.length);new DataView(t.buffer).setUint32(36,b.length,true);return t;
  };
  it('keeps the last record of a block when it is shorter than 16 bytes',async()=>{
    for(const rs of [[''],['a'],['abc','x'],['','','q'],['xy','']]){
      const got=await new BigBed(mk(rs)).features('chr1',0,1000);expect(got.map(r=>r.name)).toEqual(rs.map(r=>r||undefined));
    }
    expect((await new BigBed(mk([''],3)).features('chr1',0,1000)).length).toBe(1);
  });
  it('reads field names after the description and caches them',async()=>{
    const as='table x "desc (a)"\n(\n  string chrom; "c"\n  uint chromStart; "s"\n  uint chromEnd; "e"\n  string name; "n"\n  string geneName; "g"\n  string note; "t"\n)';
    const bb=new BigBed(mk(['n\tg\tz'],4,as)),spy=vi.spyOn(bb,'autoSql');
    expect((await bb.features('chr1',0,1000))[0].extra).toEqual({geneName:'g',note:'z'});await bb.features('chr1',0,1000);expect(spy).toHaveBeenCalledTimes(1);
    expect((await new BigBed(mk(['n\tg\tz'],4,'table x\n(\n  string a; "q"\n)')).features('chr1',0,1000))[0].extra).toEqual({field5:'g',field6:'z'});
  });
  it('sorts the records it returns when the record budget stops the read',async()=>{
    const b=mk(['a','b','c']),v=new DataView(b.buffer),d=64+32+4+12+8;[30,10,20].forEach((x,i)=>{v.setUint32(d+i*14+4,x,true);v.setUint32(d+i*14+8,40,true);});
    const bd={...budget(),records:2},r=await new BigBed(b).features('chr1',0,1000,{budget:bd});
    expect(r.map(x=>[x.name,x.start])).toEqual([['b',10],['a',30]]);expect(bd.truncated).toBe(true);
  });
  it('splits defined columns from extra fields',async()=>{
    const r=(await new BigBed(mk(['n\t5\t+\tx'],6)).features('chr1',0,1000))[0];expect([r.name,r.score,r.strand,r.extra]).toEqual(['n',5,1,{field7:'x'}]);
  });
});
describe('parseBedFields',()=>{
  it('reads BED3 and BED12 with thick fields',()=>{
    expect(parseBedFields(['chr1','10','20'])).toEqual({contig:'chr1',start:10,end:20,strand:0,extra:{}});
    const r=parseBedFields(['chr1','100','400','g','500','-','120','380','1,2,3','2','50,60,','0,240,']);
    expect(r).toMatchObject({name:'g',score:500,strand:-1,thick:[120,380],color:'rgb(1,2,3)',blocks:[[100,150],[340,400]]});
  });
  it('puts extra fields under their names and ignores bad colors and blocks',()=>{
    const r=parseBedFields(['c','0','9','n','1','+','0','9','0','2','5,5,','0,2,','x','y'],['a']);
    expect(r.extra).toEqual({a:'x',field14:'y'});expect(r.color).toBeUndefined();expect(r.blocks).toBeUndefined();
  });
});
