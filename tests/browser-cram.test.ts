import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {TrackHost} from '../src/browser/host';
import {indexCandidates,pairFiles,resolveTrack} from '../src/browser/config';
import {readKey} from '../src/browser/host-util';
const dir='tests/fixtures/browser/',file=(name:string)=>new File([new Uint8Array(readFileSync(dir+name))],name.split('/').at(-1)!);
const name='cram/reads3.1.cram';
it('pairs a local CRAI and preserves signed queries without retrying the data URL',()=>{
  expect(indexCandidates('https://x/a.CRAM?s=1','cram')).toEqual(['https://x/a.CRAM.crai?s=1','https://x/a.crai?s=1']);
  expect(indexCandidates('https://x/a?s=1','cram')).toEqual(['https://x/a.crai?s=1']);
  const i=file(name+'.crai'),f=file(name);
  expect(pairFiles([i,f])).toEqual([{file:f,index:i}]);
});
it('shares the BAM rendering path and always rechecks the current reference',async()=>{
  const host=new TrackHost(),signal=new AbortController().signal;
  const get=()=>host.fetch({track:'r',contig:'chr1',start:50,end:1200,bpPerPx:1,options:{}},signal);
  const info=await host.open(resolveTrack({id:'r',file:file(name),index:file(name+'.crai')}),{});
  expect(info.index).toBe('CRAI');
  await expect(get()).rejects.toThrow(/reference/i);
  await host.open(resolveTrack({id:'seq',file:file('ref.fa'),index:file('ref.fa.fai')}),{});
  host.assembly({ref:'seq',aliases:[]});
  const data=await get();
  if(data.type!=='alignment')throw Error('expected reads');
  expect(data.batch.n).toBeGreaterThan(1);
  const b=data.batch,it={start:b.start[0],end:b.end[0],key:readKey(b,0),contig:'chr1'};
  expect(await host.detail('r',it,signal)).toMatchObject({kind:'alignment',start:it.start,end:it.end});
  host.assembly({aliases:[]});
  await expect(host.detail('r',it,signal)).rejects.toThrow(/reference/i);
  await host.open(resolveTrack({id:'other',file:new File(['>chr1\n'+'N'.repeat(40000)+'\n'],'other.fa'),index:new File(['chr1\t40000\t6\t40000\t40001\n'],'other.fa.fai')}),{});
  host.assembly({ref:'other',aliases:[]});
  await expect(get()).rejects.toThrow(/differ/);
});

it('rejects missing indexes locally and distinguishes unreadable signed locations without printing the query',async()=>{
  const host=new TrackHost();
  await expect(host.open(resolveTrack({id:'m',file:file(name)}),{})).rejects.toMatchObject({code:'no-index',fix:expect.stringContaining('samtools index')});
  const fetch0=globalThis.fetch,seen:string[]=[];
  try{
    globalThis.fetch=async url=>{seen.push(String(url));return new Response('',{status:403});};
    const url='https://example.invalid/data.cram?sig=hidden';
    const e=await host.open(resolveTrack({id:'s',url,index:url+'.crai'}),{}).catch(err=>err);
    expect(e.code).toBe('http');
    expect(e.message+e.fix).not.toContain('hidden');
    expect(seen).toEqual([url]);
  }finally{globalThis.fetch=fetch0;}
});
it('uses a single reference alias and rejects a different length before decoding',async()=>{
  const host=new TrackHost(),signal=new AbortController().signal;
  await host.open(resolveTrack({id:'r',file:file(name),index:file(name+'.crai')}),{});
  const fasta=readFileSync(dir+'ref.fa','utf8').replace('>chr1','>refA');
  const run=()=>host.fetch({track:'r',contig:'chr1',start:100,end:200,bpPerPx:2,options:{},share:2},signal);
  for(const len of [40000,39999]){
    const id='f'+len;
    await host.open(resolveTrack({id,file:new File([fasta],'ref.fa'),index:new File(['refA\t'+len+'\t6\t60\t61\n'],'ref.fa.fai')}),{});
    host.assembly({ref:id,aliases:[['chr1','refA']]});
    if(len===40000)expect((await run()).type).toBe('alignment');
    else await expect(run()).rejects.toThrow(/differ/);
  }
});
