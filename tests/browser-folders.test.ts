// @vitest-environment jsdom
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {mergeMeta,okMeta,okPath,parseTrackMeta} from '../src/browser/trackmeta';
import {keys,match,tree,under,type SelRow,type SelView} from '../src/browser/folders';
describe('trackmeta rules',()=>{
  it('okPath takes 1 to 8 names of 1 to 64 characters without a slash',()=>{
    expect(okPath(['Reads','Tumor'])).toBe(true);expect(okPath(Array(8).fill('a'))).toBe(true);expect(okPath(['x'.repeat(64)])).toBe(true);
    for(const x of [[],Array(9).fill('a'),['x'.repeat(65)],['a/b'],[''],['  '],['a',1],'Reads',undefined])expect(okPath(x),JSON.stringify(x)).toBe(false);
  });
  it('okMeta keeps text values and names the first dropped entry',()=>{
    expect(okMeta({tissue:'liver',empty:''})).toEqual({meta:{tissue:'liver'}});
    expect(okMeta({a:'x',n:5,b:'y'})).toEqual({meta:{a:'x',b:'y'},bad:['.n',5,'a text of at most 200 characters']});
    expect(okMeta({a:'v'.repeat(201)}).bad).toEqual(['.a','v'.repeat(201),'a text of at most 200 characters']);
    expect(okMeta({['k'.repeat(65)]:'x'}).bad).toEqual(['','k'.repeat(65),'a key of 1 to 64 characters']);
    expect(okMeta('x').bad).toEqual(['','x','an object of text values']);expect(okMeta([1]).bad?.[2]).toBe('an object of text values');
    const many=Object.fromEntries(Array.from({length:33},(_,i)=>['k'+i,'v']));const r=okMeta(many);
    expect(Object.keys(r.meta)).toHaveLength(32);expect(r.bad).toEqual(['.k32','v','one of the first 32 keys']);
  });
  it('okMeta keeps __proto__ and constructor as plain keys',()=>{       // Review Focus 2
    const r=okMeta(JSON.parse('{"__proto__":"x","constructor":"y"}'));
    expect(Object.keys(r.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(r.meta)).toBe(Object.prototype);expect(({} as Record<string,unknown>).x).toBeUndefined();
  });
  it('mergeMeta: inline wins per key, an empty or dropped inline value shows the table value, 32 keys in all',()=>{
    const row={path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}};
    expect(mergeMeta({category:['Mine'],metadata:{tissue:'lung',assay:''}},row)).toEqual({path:['Mine'],meta:{tissue:'lung',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({category:['a/b'],metadata:{donor:5 as never}},row)).toEqual({path:['Reads','Tumor'],meta:{tissue:'liver',assay:'WGS',donor:'D1'}});
    expect(mergeMeta({},undefined)).toEqual({path:[],meta:{}});
    const in32=Object.fromEntries(Array.from({length:32},(_,i)=>['k'+i,'v']));expect(Object.keys(mergeMeta({metadata:in32},row).meta)).toHaveLength(32);
  });
});
describe('parseTrackMeta',()=>{
  const FX=readFileSync('tests/fixtures/browser/trackmeta.tsv','utf8');
  it('reads the fixture: paths, metadata, and one warning per kind',()=>{
    const {rows,warn}=parseTrackMeta(FX,'trackmeta.tsv');
    expect([...rows.keys()]).toEqual(['t01','t02','t03','t04','t05','t06','t07','unknown-9','t08']);
    expect(rows.get('t01')).toEqual({path:['Reads','Tumor'],meta:{assay:'WGS',tissue:'liver'}});
    expect(rows.get('t02')!.path).toEqual(['Reads','Normal']);expect(rows.get('t03')!.path).toEqual(['Signal','ChIP','H3K27ac']);
    expect(rows.get('t04')).toEqual({path:['Reads'],meta:{assay:'RNA-seq',tissue:'brain'}});
    expect(rows.get('t05')!.meta).toEqual({assay:'WGS'});expect(rows.get('t06')!.path).toBeUndefined();
    expect(rows.get('t07')).toEqual({meta:{assay:'RNA-seq'}});
    expect(warn.map(m=>m.what)).toEqual([6,7,8,9,10].map(n=>`trackmeta.tsv line ${n}`));
  });
  it('drops a byte order mark and reads CRLF',()=>{
    const a=parseTrackMeta('\uFEFF'+FX.replace(/\n/g,'\r\n'),'trackmeta.tsv'),b=parseTrackMeta(FX,'trackmeta.tsv');
    expect([...a.rows]).toEqual([...b.rows]);expect(a.warn).toEqual(b.warn);
  });
  it('takes a category column in any case and skips bad header columns with one warning',()=>{
    const head=['id','Category','','x','x','k'.repeat(65),...Array.from({length:33},(_,i)=>'m'+i)].join('\t');
    const {rows,warn}=parseTrackMeta(head+'\nr1\tA/B\t1\t2\t3\t4\t'+Array(33).fill('v').join('\t')+'\n','h.tsv');
    expect(rows.get('r1')!.path).toEqual(['A','B']);expect(Object.keys(rows.get('r1')!.meta)).toEqual(['x',...Array.from({length:31},(_,i)=>'m'+i)]);
    expect(warn.map(m=>m.what)).toEqual(['h.tsv line 1']);expect(warn[0].cause).toMatch(/column 3.*4 more columns/);
  });
  it('keeps __proto__ and constructor headers as plain keys',()=>{        // Review Focus 2
    const {rows}=parseTrackMeta('id\t__proto__\tconstructor\nr1\tx\ty\n','p.tsv');
    expect(Object.keys(rows.get('r1')!.meta)).toEqual(['__proto__','constructor']);expect(Object.getPrototypeOf(rows.get('r1')!.meta)).toBe(Object.prototype);
  });
  it('reads 10,000 data rows and warns once at the 10,001st',()=>{
    const t='id\tx\n'+Array.from({length:10001},(_,i)=>`r${i}\tv`).join('\n');const {rows,warn}=parseTrackMeta(t,'big.tsv');
    expect(rows.size).toBe(10000);expect(warn.map(m=>m.what)).toEqual(['big.tsv line 10002']);expect(warn[0].cause).toContain('10,000');
  });
  it('throws metaRead for a file with no header line',()=>{
    for(const t of ['','\n\n','## a\n## b\n'])expect(()=>parseTrackMeta(t,'e.tsv')).toThrow('Track metadata unavailable for e.tsv: the file has no header line');
  });
});
const P=[['Reads','Tumor'],['Reads','Normal'],['Variants','Somatic'],['Signal','ChIP','H3K27ac']];
const gen=(n:number):SelRow[]=>Array.from({length:n},(_,i)=>({id:'t'+String(i).padStart(4,'0'),name:`Track ${i}`,kind:'BigWig',swatch:'#888',shown:false,path:i%20?P[i%4]:[],meta:{assay:`assay${i%6}`,tissue:`tissue${i%12}`,donor:`donor${i%40}`,status:`status${i%3}`}}));
const R=(id:string,meta:Record<string,string>,path:string[]=[],name=id):SelRow=>({id,name,kind:'BigWig',swatch:'#888',shown:false,path,meta});
describe('folder functions',()=>{
  it('tree: loose tracks at the root, folders in order of first use, counts at every depth',()=>{
    const t=tree(gen(500));
    expect(t.rows).toHaveLength(25);expect(t.subs.map(f=>f.name)).toEqual(['Reads','Variants','Signal']);
    expect(t.subs[0].subs.map(f=>[f.key,f.n])).toEqual([['Reads/Normal',125],['Reads/Tumor',100]]);expect(t.subs.map(f=>f.n)).toEqual([225,125,125]);
    expect(t.subs[2].subs[0].subs[0].key).toBe('Signal/ChIP/H3K27ac');
  });
  it('a fresh view is an empty object',()=>{const v:SelView={};expect(Object.keys(v)).toEqual([]);});
  it('under lists every depth in list order',()=>{expect(under(gen(500),['Reads']).slice(0,3).map(r=>r.id)).toEqual(['t0001','t0004','t0005']);expect(under(gen(500),['Reads'])).toHaveLength(225);});
  it('keys: most held first, ties by first use; values most held first, ties in text order',()=>{
    expect(keys([R('a',{tissue:'lung',assay:'WGS'}),R('b',{assay:'RNA',tissue:'liver'}),R('c',{tissue:'liver',donor:'D1'})])).toEqual([{key:'tissue',values:['liver','lung']},{key:'assay',values:['RNA','WGS']},{key:'donor',values:['D1']}]);
    expect(keys(gen(500)).map(f=>[f.key,f.values.length])).toEqual([['assay',6],['tissue',12],['donor',24],['status',3]]);
    expect(keys([R('a',{Tissue:'x'}),R('b',{tissue:'x'})]).map(f=>f.key)).toEqual(['Tissue','tissue']);
    const nine=Array.from({length:9},(_,j)=>Array.from({length:9-j},(_,k)=>R(`k${j}-${k}`,{['k'+j]:'v'}))).flat();expect(keys(nine).map(f=>f.key)).toEqual(['k0','k1','k2','k3','k4','k5','k6','k7']);
  });
  it('match: every word in the name, the path or a value; keys are not searched',()=>{
    const rs=[R('a',{tissue:'liver',assay:'WGS'},['Reads','Tumor'],'Tumor reads'),R('b',{tissue:'lung',assay:'WGS'},['Reads','Normal'],'Normal reads'),R('c',{tissue:'liver',assay:'ChIP-seq'},['Signal','ChIP'],'H3K27ac'),R('d',{},[],'Loose')],no=new Map<string,Set<string>>();
    const ids=(q:string,p=no)=>match(rs,q,p,keys(rs)).hits.map(r=>r.id);
    expect(ids('reads TUMOR')).toEqual(['a']);expect(ids('reads/tumor')).toEqual(['a']);expect(ids('liver chip')).toEqual(['c']);expect(ids('tissue')).toEqual([]);expect(ids('')).toEqual(['a','b','c','d']);
    expect(ids('',new Map([['tissue',new Set(['liver','lung'])]]))).toEqual(['a','b','c']);
    expect(ids('',new Map([['tissue',new Set(['liver','lung'])],['assay',new Set(['WGS'])]]))).toEqual(['a','b']);
  });
  it('match: a chip count ignores the picks of its own key',()=>{
    const rs=gen(500),fs=keys(rs),p=new Map([['tissue',new Set(['tissue4','tissue5'])],['assay',new Set(['assay4'])]]),m=match(rs,'',p,fs);
    expect(m.hits).toHaveLength(42);expect(m.counts.get('tissue')!.get('tissue4')).toBe(42);expect(m.counts.get('assay')!.get('assay5')).toBe(42);
    expect(match(rs,'tissue4 tumor',new Map(),fs).hits).toHaveLength(34);
  });
});
