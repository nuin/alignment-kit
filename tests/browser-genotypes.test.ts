import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {decodeGT,gtIndex} from '../src/formats/gt';
import {parseVcfLine,VcfReader} from '../src/formats/vcf';
import {GT_CELLS} from '../src/formats/limits';

const T:[string,number][]=[['0/0',1],['0|0',9],['0',17],['0/0/0',1],['0/1',2],['1|0',10],['0/2',2],['0/0/1',2],['0/1/2',2],['1/1',3],['2|2',11],['1',19],['1/1/1',3],['1/2',4],['1|2',12],['1/2/2',4],['./1',5],['0/.',5],['.|1',13],['0/*',5],['./.',0],['.',16],['.|.',8],['',0],['A/B',0],['0/1|2',2],['|0|1',10],['/0|1',2],['0/7',2]];

describe('decodeGT',()=>{
  it('decodes every line of the spec table',()=>{for(const [s,b] of T)expect(decodeGT(s),s).toBe(b);});
  it('keeps bits 5 to 7 at 0',()=>{for(const [s] of T)expect(decodeGT(s)&0xe0).toBe(0);});
  it('finds GT by index',()=>{expect([gtIndex('GT'),gtIndex('GT:AD'),gtIndex('AD:GT'),gtIndex('AD:DP'),gtIndex('')]).toEqual([0,0,1,-1,-1]);});
  it('decodes the odd.vcf texts by the hand table',()=>{
    const p=JSON.parse(readFileSync('tests/fixtures/browser/gt/planted.json','utf8')) as {odd:{id:string;gt:string}[]};
    const by=new Map(T.concat([['0|1',10]])); // 0|1 is in odd.vcf, not in the spec table: a leading 0 and a 1, every separator |
    expect(p.odd.length).toBeGreaterThan(0);
    for(const {gt} of p.odd){expect(by.has(gt),gt).toBe(true);expect(decodeGT(gt),gt).toBe(by.get(gt));}
  });
});

const D='tests/fixtures/browser/',lines=(f:string)=>readFileSync(D+f,'utf8').split('\n').map(l=>l.replace(/\r$/,'')).filter(l=>l&&!l.startsWith('#'));
describe('VCF reader for genotypes',()=>{
  it('keeps the text after the 8th tab as samples',()=>{
    for(const f of ['gt/gt.vcf','gt/odd.vcf','variants.vcf'])for(const l of lines(f))expect(parseVcfLine(l)?.samples,l).toBe(l.split('\t').slice(8).join('\t'));
    expect(parseVcfLine('chr1\t5\t.\tA\tC\t.\tPASS\t.')?.samples).toBe('');
    expect(parseVcfLine('chr1\t5\t.\tA')).toBeUndefined();
  });
  it('reads records through parseVcfLine',async()=>{
    const r=new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf.gz')),new Uint8Array(readFileSync(D+'gt/gt.vcf.gz.tbi')));
    const want=lines('gt/gt.vcf').map(parseVcfLine).filter(Boolean);
    expect(want.length).toBeGreaterThan(0);expect(await r.records('chr1',0,40000)).toEqual(want);
  });
  it('maps the FORMAT lines',async()=>{
    const h=await new VcfReader(new Uint8Array(readFileSync(D+'gt/gt.vcf'))).header();
    expect(h.format.get('GT')).toEqual({number:'1',type:'String',description:'Genotype'});
    expect((await new VcfReader(new Uint8Array(readFileSync(D+'variants.vcf'))).header()).format.size).toBe(0);
  });
  it('keeps both names out of formats.js',async()=>{const m=await import('../src/formats');expect('parseVcfLine' in m).toBe(false);expect('tabixOf' in m).toBe(false);});
  it('sets GT_CELLS to 16 MiB',()=>{expect(GT_CELLS).toBe(16777216);});
});
